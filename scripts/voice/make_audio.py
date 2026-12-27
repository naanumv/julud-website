"""Reads Juloodh's articles aloud in each writer's own voice.

Runs on GitHub Actions (.github/workflows/voice.yml) after an article is
published or changed, or a writer's voice is saved or removed. For every live
article whose writer has set up "My voice" on the site, it makes an MP3 with
OmniVoice (k2-fsa/OmniVoice) from the writer's own recording and its words,
puts it in the site's public "audio" storage, and saves its address on the
article. The site plays it in Listen; until it exists, the phone's voice reads.

It reads the article in the same pieces as the site's Listen button (title,
then each paragraph, heading, list item and caption), and saves when each
piece starts, so Back and Forward in the player move one paragraph.

An article is made again only when its text or its writer's voice changed.
Articles of writers who removed their voice lose their audio.

When the article has posts in the Telegram channels, the audio is sent to each
too, as a reply to that post (changed when the audio is made again, removed
with it), and the post gets a Listen button next to Read that opens it.
The writing bot also tells the writer's linked Telegram accounts that the
article can now be heard in their voice.

Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and for Telegram
TELEGRAM_BOT_TOKEN and SITE_URL (the site's address,
for links). With MODAL_TOKEN_COMMAND (the "modal token set --token-id ak-...
--token-secret as-..." line that Modal's token page copies) it reads on a Modal
graphics card (scripts/voice/modal_reader.py), which is many times faster;
without them, on this machine. With TEST=1 it only times one sample paragraph
in the model's own voice, and saves nothing.
"""

import contextlib
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.error
import urllib.request
from html.parser import HTMLParser

MODEL = "k2-fsa/OmniVoice"
STEPS = 16  # the model's "faster" setting; 32 is its default
VERSION = f"omnivoice-1-{STEPS}"  # change to make every article again
BUDGET_MIN = float(os.environ.get("BUDGET_MIN", "300"))  # then stop and let the next run carry on
# Pieces already read are kept here (the workflow carries the folder from run
# to run), so a long article that needs more than one run is never started over.
WORK = os.path.expanduser(os.environ.get("VOICE_WORK", "~/voice-work"))
GAP_S = 0.45  # quiet between pieces

URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
START = time.time()


def log(*a):
    print(*a, flush=True)


def summary(line):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    log(line)


# ----- Supabase -----
def headers(extra=None):
    h = {"apikey": KEY}
    if KEY.startswith("eyJ"):
        h["Authorization"] = f"Bearer {KEY}"
    return {**h, **(extra or {})}


def call(method, path, body=None, raw=None, content_type=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    h = headers({"Content-Type": content_type or "application/json", "Prefer": "return=representation"})
    req = urllib.request.Request(f"{URL}{path}", data=data, method=method, headers=h)
    with urllib.request.urlopen(req, timeout=120) as res:
        out = res.read()
    return json.loads(out) if out and (res.headers.get("content-type") or "").startswith("application/json") else out


def rest(path, method="GET", body=None):
    return call(method, f"/rest/v1/{path}", body)


# ----- Telegram channel -----
TG = os.environ.get("TELEGRAM_BOT_TOKEN", "")
SITE = os.environ.get("SITE_URL", "").rstrip("/")  # sent by the site when it starts this
# The same labels and links as netlify/shared/telegram.js.
READ_BUTTON = ("Read the article", "ލިޔުން ކިޔާ")
LISTEN_BUTTON = ("Listen", "އަޑުއަހާ")
READY_NOTE = ('Your article "{title}" can now be heard in your own voice.',
              'ތިބޭފުޅާގެ ލިޔުން "{title}" މިހާރު ތިބޭފުޅާގެ އަމިއްލަ އަޑުން އަޑުއެހޭނެ.')


def tg(method, payload):
    req = urllib.request.Request(f"https://api.telegram.org/bot{TG}/{method}", data=json.dumps(payload).encode(),
                                 method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            return json.loads(res.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read() or b"{}")
    except Exception as e:
        return {"ok": False, "description": str(e)}


def channel_on():
    if not TG:
        return False
    rows = rest("site_settings?id=eq.1&select=telegram_on")
    return bool(rows and rows[0].get("telegram_on"))


def channel_posts():
    """Each article's posts in the Telegram channels (Site settings > Telegram channels), by article."""
    if not TG:
        return {}
    try:
        rows = rest("channel_posts?message_id=not.is.null&select=post_id,channel_id,message_id,audio_id,channel:telegram_channels(chat_id,username)")
    except Exception as e:  # the database setup with channels has not run yet
        log(f"  channel posts not read: {e}")
        return {}
    out = {}
    for r in rows or []:
        out.setdefault(r["post_id"], []).append(r)
    return out


def message_link(channel, message_id):
    """The address of a message in a channel: t.me/name/… when public, t.me/c/… when private."""
    if channel.get("username"):
        return f"https://t.me/{channel['username']}/{message_id}"
    if re.fullmatch(r"-100\d+", channel["chat_id"]):
        return f"https://t.me/c/{channel['chat_id'][4:]}/{message_id}"
    return None


def save_audio_id(row, audio_id):
    rest(f"channel_posts?post_id=eq.{row['post_id']}&channel_id=eq.{row['channel_id']}", "PATCH", {"audio_id": audio_id})


def channel_buttons(post, row, audio_id):
    """The article's post in one channel gets Read and Listen (to its audio), or Read alone."""
    if not SITE:
        log("  no site address given, channel buttons left as they are")
        return
    i = 1 if post.get("lang") == "dv" else 0
    buttons = [{"text": READ_BUTTON[i], "url": f"{SITE}/article/{post['slug']}"}]
    listen = audio_id and message_link(row["channel"], audio_id)
    if listen:
        buttons.append({"text": LISTEN_BUTTON[i], "url": listen})
    out = tg("editMessageReplyMarkup", {"chat_id": row["channel"]["chat_id"], "message_id": row["message_id"], "reply_markup": {"inline_keyboard": [buttons]}})
    if not out.get("ok") and "not modified" not in (out.get("description") or ""):
        log(f"  channel buttons not changed: {out.get('description')}")


def tell_writer(post, accounts):
    """A note from the writing bot to each of the writer's linked Telegram accounts."""
    for chat_id, lang in accounts:
        text = READY_NOTE[1 if lang == "dv" else 0].format(title=post["title"])
        if SITE:
            text += f"\n\n{SITE}/article/{post['slug']}"
        out = tg("sendMessage", {"chat_id": chat_id, "text": text, "link_preview_options": {"is_disabled": True}})
        if not out.get("ok"):
            log(f"  writer not told: {out.get('description')}")


def writer_accounts(profile_id):
    """The writer's linked Telegram accounts, with the bot language they chose."""
    if not TG:
        return []
    try:
        rows = rest(f"telegram_accounts?profile_id=eq.{profile_id}&select=telegram_user_id,profile:profiles(telegram_lang)")
    except Exception as e:
        log(f"  linked accounts not read: {e}")
        return []
    return [(r["telegram_user_id"], (r.get("profile") or {}).get("telegram_lang")) for r in rows or []]


def channel_audio(post, row, url, voice_name):
    """Sends (or changes) the article's audio under its post in one channel. Returns the message id."""
    chat = row["channel"]["chat_id"]
    caption = post["title"][:1000]
    performer = voice_name or ""
    old = row.get("audio_id")
    if old:
        out = tg("editMessageMedia", {"chat_id": chat, "message_id": old,
                                      "media": {"type": "audio", "media": url, "caption": caption, "title": post["title"][:64], "performer": performer}})
        if out.get("ok") or "not modified" in (out.get("description") or ""):
            return old
        tg("deleteMessage", {"chat_id": chat, "message_id": old})
    out = tg("sendAudio", {"chat_id": chat, "audio": url, "caption": caption, "title": post["title"][:64], "performer": performer,
                           "reply_parameters": {"message_id": row["message_id"], "allow_sending_without_reply": True}})
    if not out.get("ok"):
        log(f"  channel audio not sent: {out.get('description')}")
        return None
    return out["result"]["message_id"]


# ----- The pieces Listen reads, in order -----
class Pieces(HTMLParser):
    """Text of each p, h2, h3, h4, li and figcaption; a line break starts a new piece."""

    BLOCKS = {"p", "h2", "h3", "h4", "li", "figcaption"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.buf, self.depth = [], [], 0

    def flush(self):
        text = " ".join("".join(self.buf).split())
        if text:
            self.out.append(text)
        self.buf = []

    def handle_starttag(self, tag, attrs):
        if tag in self.BLOCKS:
            if self.depth == 0:
                self.flush()
            self.depth += 1
        elif tag == "br" and self.depth:
            self.flush()

    def handle_endtag(self, tag):
        if tag in self.BLOCKS and self.depth:
            self.depth -= 1
            if self.depth == 0:
                self.flush()

    def handle_data(self, data):
        if self.depth:
            self.buf.append(data)


def pieces(post):
    p = Pieces()
    p.feed(post.get("body") or "")
    p.close()
    return [post["title"].strip()] + p.out


def lang_of(text):
    thaana = sum(1 for c in text if "\u0780" <= c <= "\u07bf")
    latin = sum(1 for c in text if c.isascii() and c.isalpha())
    return "dv" if thaana and thaana >= latin else "en"


# ----- Sound -----
def to_wav(src, dst):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", "24000", dst], check=True)


def to_mp3(samples, rate, dst):
    import numpy as np
    import soundfile as sf

    wav = dst + ".wav"
    sf.write(wav, np.asarray(samples, dtype="float32"), rate)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-ac", "1", "-b:a", "48k", dst], check=True)
    os.remove(wav)


class LocalVoice:
    """OmniVoice on this machine's processor."""

    def __init__(self):
        import torch
        from omnivoice import OmniVoice

        torch.set_num_threads(os.cpu_count() or 2)
        t = time.time()
        self.model = OmniVoice.from_pretrained(MODEL, device_map="cpu", dtype=torch.float32, attn_implementation="sdpa")
        self.sampling_rate = self.model.sampling_rate
        log(f"Model ready in {time.time() - t:.0f} s")
        self.where = f"this machine ({os.cpu_count()} processors)"

    def prompt(self, wav_path, ref_text):
        return self.model.create_voice_clone_prompt(ref_audio=wav_path, ref_text=ref_text)

    def say(self, text, prompt=None):
        import numpy as np

        kw = {"voice_clone_prompt": prompt} if prompt is not None else {}
        audio = self.model.generate(text=text, language=lang_of(text), num_step=STEPS, **kw)[0]
        return np.asarray(audio, dtype="float32").reshape(-1)


class ModalVoice:
    """OmniVoice on a Modal graphics card (scripts/voice/modal_reader.py)."""

    def __init__(self, reader, rate):
        self.reader = reader
        self.sampling_rate = rate
        self.where = "a Modal graphics card"

    def prompt(self, wav_path, ref_text):
        with open(wav_path, "rb") as f:
            return f.read(), ref_text

    def say(self, text, prompt=None):
        import numpy as np

        data, rate = self.reader.say.remote(text, lang_of(text), STEPS, *(prompt or (None, None)))
        if rate != self.sampling_rate:
            sys.exit(f"Modal read at {rate} Hz, expected {self.sampling_rate}")
        return np.frombuffer(data, dtype="float32")


def modal_keys(command):
    """The token ID and secret from Modal's "modal token set" line, kept out of the log."""
    token_id = re.search(r"\b(ak-[A-Za-z0-9]+)", command)
    secret = re.search(r"\b(as-[A-Za-z0-9]+)", command)
    if not (token_id and secret):
        sys.exit("MODAL_TOKEN_COMMAND should be the whole line from Modal's token page, "
                 "with the token ID (ak-...) and the token secret (as-...).")
    for value in (token_id[1], secret[1]):
        print(f"::add-mask::{value}", flush=True)  # GitHub hides these in the log
    return token_id[1], secret[1]


@contextlib.contextmanager
def voice():
    """The voice model: on Modal when its token is set, else on this machine."""
    command = os.environ.get("MODAL_TOKEN_COMMAND", "").strip()
    if not command:
        yield LocalVoice()
        return
    os.environ["MODAL_TOKEN_ID"], os.environ["MODAL_TOKEN_SECRET"] = modal_keys(command)
    import modal
    from modal_reader import RATE, Reader, app

    with modal.enable_output(), app.run():
        yield ModalVoice(Reader(), RATE)


class OutOfTime(Exception):
    pass


def speak(engine, texts, prompt=None, keep=None):
    """Returns the samples and when each piece starts, in seconds. With keep (a
    folder), each piece is saved there as it is made and taken from there when
    already made; it stops with OutOfTime when the run's time is used up."""
    import numpy as np

    rate = engine.sampling_rate
    gap = np.zeros(int(GAP_S * rate), dtype="float32")
    out, marks, at = [], [], 0.0
    for i, text in enumerate(texts):
        saved = keep and os.path.join(keep, f"{i}.npy")
        if saved and os.path.exists(saved):
            audio = np.load(saved)
        else:
            if keep and (time.time() - START) / 60 > BUDGET_MIN:
                raise OutOfTime()
            t = time.time()
            audio = engine.say(text, prompt)
            if saved:
                np.save(saved, audio)
            log(f"  {len(text.split())} words -> {len(audio) / rate:.1f} s of audio in {time.time() - t:.1f} s")
        marks.append(round(at, 2))
        out += [audio, gap]
        at += (len(audio) + len(gap)) / rate
    return np.concatenate(out) if out else np.zeros(0, dtype="float32"), rate, marks


SAMPLE = (
    "އެކުވެރިކަމަކީ އެއްވެސް ބާރަކަށް ފަސޭހައިން ބުރިކޮށްނުލެވޭނެ ފަދަ ވަރުގަދަ ވާފަށެކެވެ. "
    "އެހެންނަމަވެސް، އެއްބައިވަންތަކަމުގެ ރޫޙު ގެއްލި، ބައިބައިވެ ވަކިވެގަތުމަކީ ނިކަމެތިކަމާއި ބަލިކަށިކަމުގެ ފެށުމެވެ. "
    "އެކަކު އަނެކަކާ ވަކިވެ، ވަކިވަކި ފަރުދުންގެ ގޮތުގައި ތިބޭއިރު، އެންމެ އާދައިގެ ކުޑަ ރޯޅިއަކުން ވެސް ފަސޭހައިން ގުޑުވާލެވިދާނެއެވެ. "
    "ބައިބައިވުމުގެ ސަބަބުން ގެއްލިގެން ދަނީ ހަމައެކަނި ބާރެއް ނޫނެވެ؛ އެއާއެކު ޢިއްޒަތާއި، ޝަރަފާއި، މުޖުތަމަޢުގެ ރައްކާތެރިކަން ވެސް ފުނޑުފުނޑުވެގެން ދެއެވެ. "
    "އެހެންކަމުން، ބާރާއި ކާމިޔާބު ވަނީ އެކުވެރިކަމުގެ ވަރުގަދަ ގުޅުމުގައެވެ."
)


def test():
    with voice() as engine:
        speak(engine, ["ހެލޯ"])  # the first piece also starts the model
        t = time.time()
        samples, rate, _ = speak(engine, [SAMPLE])
        took = time.time() - t
    words = len(SAMPLE.split())
    secs = len(samples) / rate
    summary(f"**Timing test:** {words} Dhivehi words made {secs:.0f} s of audio in {took / 60:.1f} min "
            f"on {engine.where} (about {took / 60 * 300 / words:.0f} min for a 300-word article).")


# ----- The work -----
def main():
    if os.environ.get("TEST") == "1":
        return test()
    if not URL or not KEY:
        sys.exit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed")
    voices = {v["profile_id"]: v for v in rest("voices?select=profile_id,clip_path,ref_text,name,updated_at")}
    now = urllib.parse.quote(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    posts = rest(f"posts?status=eq.published&published_at=lte.{now}&select=id,slug,lang,title,body,author_id,audio_url,audio_hash,audio_voice&order=published_at.desc")
    public = f"{URL}/storage/v1/object/public/audio/"
    in_channels = channel_posts()

    def drop_audio(post):
        if (post.get("audio_url") or "").startswith(public):
            try:
                call("DELETE", f"/storage/v1/object/audio/{post['audio_url'][len(public):]}")
            except Exception as e:  # already gone
                log(f"  old audio not removed: {e}")

    # Writers who removed their voice: their articles lose the audio.
    for post in posts:
        if post.get("audio_url") and post["author_id"] not in voices:
            drop_audio(post)
            for row in in_channels.get(post["id"], []):
                if row.get("audio_id"):
                    tg("deleteMessage", {"chat_id": row["channel"]["chat_id"], "message_id": row["audio_id"]})
                    channel_buttons(post, row, None)
                    save_audio_id(row, None)
            rest(f"posts?id=eq.{post['id']}", "PATCH", {"audio_url": None, "audio_hash": None, "audio_marks": None, "audio_voice": None})
            log(f"Removed audio of {post['id']} (no voice)")

    todo = []
    for post in posts:
        v = voices.get(post["author_id"])
        if not v:
            continue
        texts = pieces(post)
        digest = hashlib.sha256(json.dumps([VERSION, texts, v["clip_path"], v["ref_text"], v["updated_at"]], ensure_ascii=False).encode()).hexdigest()[:16]
        if digest != post.get("audio_hash"):
            todo.append((post, v, texts, digest))
        elif (post.get("audio_voice") or "") != v["name"]:
            rest(f"posts?id=eq.{post['id']}", "PATCH", {"audio_voice": v["name"] or None})
    # Pieces kept for articles that are done or changed since are not needed.
    wanted = {f"{post['id']}-{digest}" for post, _, _, digest in todo}
    os.makedirs(WORK, exist_ok=True)
    for name in os.listdir(WORK):
        if name not in wanted:
            shutil.rmtree(os.path.join(WORK, name), ignore_errors=True)
    log(f"{len(todo)} article(s) to read aloud")
    if not todo:
        return
    # Shortest first, so most articles are ready soonest.
    todo.sort(key=lambda item: sum(len(x.split()) for x in item[2]))

    send_to_channel = channel_on()
    prompts = {}
    accounts = {}
    done = 0
    with voice() as engine, tempfile.TemporaryDirectory() as tmp:
        for post, v, texts, digest in todo:
            if v["profile_id"] not in prompts:
                clip = os.path.join(tmp, "clip")
                with open(clip, "wb") as f:
                    f.write(call("GET", f"/storage/v1/object/voices/{v['clip_path']}"))
                to_wav(clip, clip + ".wav")
                prompts[v["profile_id"]] = engine.prompt(clip + ".wav", v["ref_text"])
            t = time.time()
            log(f"Article {post['id']}: {len(texts)} pieces")
            keep = os.path.join(WORK, f"{post['id']}-{digest}")
            os.makedirs(keep, exist_ok=True)
            try:
                samples, rate, marks = speak(engine, texts, prompts[v["profile_id"]], keep)
            except OutOfTime:
                summary(f"Stopped for time; {len(todo) - done} article(s) left for the next run, which carries on where this one stopped.")
                with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
                    f.write("more=true\n")
                break
            mp3 = os.path.join(tmp, f"{post['id']}.mp3")
            to_mp3(samples, rate, mp3)
            path = f"{post['id']}-{digest}.mp3"
            with open(mp3, "rb") as f:
                call("POST", f"/storage/v1/object/audio/{path}", raw=f.read(), content_type="audio/mpeg")
            drop_audio(post)
            fields = {"audio_url": public + path, "audio_hash": digest, "audio_marks": marks, "audio_voice": v["name"] or None}
            for row in in_channels.get(post["id"], []) if send_to_channel else []:
                audio_id = channel_audio(post, row, public + path, v["name"])
                save_audio_id(row, audio_id)
                channel_buttons(post, row, audio_id)
            rest(f"posts?id=eq.{post['id']}", "PATCH", fields)
            shutil.rmtree(keep, ignore_errors=True)
            if post["author_id"] not in accounts:
                accounts[post["author_id"]] = writer_accounts(post["author_id"])
            tell_writer(post, accounts[post["author_id"]])
            words = sum(len(x.split()) for x in texts)
            summary(f"- {html.escape(post['title'][:60])}: {words} words, {len(samples) / rate / 60:.1f} min of audio, made in {(time.time() - t) / 60:.1f} min")
            done += 1


if __name__ == "__main__":
    main()
