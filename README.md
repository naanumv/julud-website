# Juloodh website

A personal article and news website in English and Dhivehi. Visitors read without signing in. The owner and the writers he adds sign in to the **Studio** to write, schedule and publish.

The sign-in page is not linked anywhere on the public site and is hidden from search engines. Writers open it by its direct address: the site's address followed by `/login`.

It is built to be inclusive: every page works fully with screen readers and keyboards, and sighted visitors get a magazine look with colour, artwork and gentle animation.

## What it does

**For readers**
- Home page with the main story, latest headlines, every section in its own automatic layout, most-read list and "continue reading".
- Breaking news bar at the top, with a pause button.
- Article pages with reading time, a progress bar, contents for long articles, related articles, likes and comments (shown after approval).
- **Listen** button that reads the article aloud with the device's own voices, highlighting each paragraph.
- **Save for later** (kept on the device), instant search as you type, share buttons (WhatsApp, Facebook, X, Telegram, email, copy link).
- Full **English and Dhivehi interface**: a language button on every page switches everything, with the layout mirrored for Dhivehi.
- **Reading settings** on every page: light or dark colours, four text sizes, high contrast, reduced motion.
- Keyboard shortcuts: `/` search, `L` language, `R` reading settings, `H` home, `P` listen, `S` save, `?` list of shortcuts.

**For writers (the Studio)**
- One-screen writer: title, cover photo, text, section, **Publish**. Drafts save by themselves every few seconds, with a backup on the device.
- Publish now or at a set date and time (scheduled posts go live by themselves).
- Paste from anywhere, including AI tools: headings, lists and links are kept.
- Pictures shrink automatically before upload, and each one needs a description for blind readers.
- Built-in **Thaana keyboard** (phonetic layout) for typing Dhivehi on any keyboard.
- Dhivehi or English is detected automatically for each article; links are made from the title (Dhivehi titles are romanised).
- Overview with reads over the last 14 days, most-read articles and drafts.

**For the owner**
- **People**: add writers and editors with a first password, change roles, give a new password, remove.
  - Owner: everything. Editor: writes, edits and publishes any article, checks comments. Writer: writes their own articles and sends them for review (or publishes directly, if the owner allows it).
- **Sections and pages**: add, rename, recolour and reorder sections; add pages such as About and Contact, each with an optional Dhivehi version. Each gets a polished layout and artwork automatically.
- **Comments**: approve, hide or delete.
- **Site settings**: name, tagline and about text in both languages, contact email, social links, default language.

**Telegram channel**: when an article goes live, the site posts its picture, title, summary and link to the owner's Telegram channel, once. Scheduled articles are posted within 15 minutes of their time. The owner can switch this off in Site settings.

**Notifications**: readers can turn on notifications for new articles (a button in the footer, and a short invitation under each article; the browser only asks after they press it). Each article is sent once when it goes live, like the Telegram post. Works on Android and computers; on iPhone and iPad only after the reader adds the site to the Home Screen. The owner can switch it off in Site settings. Free standard web push, no outside service; the site makes its own notification key the first time it is needed, so nothing extra is set up on Netlify.

**Tap to call and email**: the contact phone and email in Site settings show at the bottom of every page as call and email buttons. Phone numbers (Maldivian 7-digit, +960 and other + numbers) and email addresses written in articles, pages and profiles become tap-to-call and tap-to-email links when shown; the stored text is not changed.

**Telegram writing bot**: writers can send articles from Telegram. Each writer links their Telegram once in Studio > My profile (a one-time code). In a private chat with the bot they tap **New article** (or just start sending), send the text (the first line is the title; a long text that Telegram splits into several messages is joined back in order), optionally one photo with a line starting `Photo:` that describes it, then tap **Done**. The bot saves a draft and answers with a link to it and a **Publish** button (writers without publish rights get **Send for review**). Start the first line with a section name and a colon, like `Breaking news: Title`, to pick the section; otherwise the article goes to General knowledge. The bot speaks English or Dhivehi (language button). Anyone who is not a linked writer only gets a short note.

**For Google and sharing**: clean article links, page titles and descriptions, share previews (Open Graph), article details for Google (structured data), a sitemap, an RSS feed and robots.txt, all kept up to date automatically.

**Read in the writer's own voice**: in Studio > My profile > My voice, a writer records (or chooses) 10 to 15 seconds of their own voice, types the exact words, names the voice and agrees to its use; they can replace or remove it any time. After each article of theirs goes live or changes, a free GitHub workflow (`.github/workflows/voice.yml`, `scripts/voice/make_audio.py`) reads it aloud with OmniVoice in that voice and saves the MP3; it is also sent to the Telegram channel under the article's post. Next to Listen, readers choose the writer's voice or the System voice (the phone's own); until the audio is ready, System reads. Optional: without the GitHub settings below, Listen simply uses the System voice.

**Staying signed in**: after signing in, a person stays signed in on that device until they press Sign out.

## Try it first (preview mode)

With the two values in `js/config.js` empty, the site runs on sample articles in the browser. Open it with any static file server, for example `npx serve .`, then use "Try the Studio" in the preview bar and choose Owner, Editor or Writer.

## Putting it online (free)

Three free accounts are needed: GitHub (stores the code), Supabase (sign-in, database, pictures) and Netlify (hosting).

### 1. Supabase
1. Create a new project. Choose a strong database password and keep it safe.
2. Open **SQL Editor > New query**, paste all of `supabase/schema.sql`, and press **Run**.
3. Open **Authentication > Sign In / Providers** and turn **off** "Allow new users to sign up". Only the owner adds people.
4. Open **Authentication > Users > Add user > Create new user**. Enter the owner's email and a password, and tick "Auto Confirm User". The first account becomes the **owner** automatically.
5. Open **Project Settings > API Keys** and copy the **Project URL**, the **publishable** key (`sb_publishable_...`) and the **secret** key (`sb_secret_...`, keep it private). Older projects call these the anon key and the service_role key; both kinds work.

### 2. The code
1. In `js/config.js`, paste the Project URL and the publishable key.
2. Put the whole folder in a new GitHub repository (for example `julud-website`).

### 3. Netlify
1. **Add new site > Import an existing project**, and pick the GitHub repository. Leave the build command empty; the publish folder is `.` (already set in `netlify.toml`).
2. In **Site configuration > Environment variables**, add:
   - `SUPABASE_URL`: the Project URL
   - `SUPABASE_ANON_KEY`: the publishable key
   - `SUPABASE_SERVICE_ROLE_KEY`: the secret key (used only on the server, by the owner's People tool and the Telegram poster)
   - `TELEGRAM_BOT_TOKEN` (optional): the bot's token from @BotFather. Without it, nothing is sent to Telegram. The channels articles go to are listed in Site settings > Telegram channels; make the bot an admin of each one first. (A site set up before that list existed had one channel in `TELEGRAM_CHANNEL_ID`; it moves into the list by itself, and the setting can then be removed.)
   - Viber channels are added in Site settings > Viber channels, each with its own token (channel info > Developer Tools, only superadmins see it). Tokens are kept in the database where only the site's server can read them. Viber does not let websites change or delete posts, so those stay manual. (A token put in the `VIBER_AUTH_TOKEN` setting moves into the list by itself, once.)
   - `GEMINI_API_KEY` (optional): a free key from Google AI Studio for the writing helper in the Telegram bot (writers tap Writing helper or send a voice message). Its name is set in Site settings. `GEMINI_MODEL` can pick another Gemini model (default `gemini-flash-latest`).

   For the writing bot, after the site is deployed with `TELEGRAM_BOT_TOKEN`, the owner signs in and turns on the **Writing bot on** switch in Studio > Site settings, once. That registers the site with Telegram (the address `/api/telegram-bot`, protected by a secret made from the bot token) and sets the bot's menu. Turn it off and on again if the bot token ever changes; turning it off makes the bot stop answering.
   - `GITHUB_TOKEN` (optional, for the writer's own voice): a fine-grained GitHub token for this repository only, with **Actions: Read and write**. It lets the site start the read-aloud workflow.

   For the writer's own voice, also add these **repository secrets** in GitHub (Settings > Secrets and variables > Actions): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and, to send the audio to the channels, `TELEGRAM_BOT_TOKEN`. To time it once, run **Read articles aloud** from the Actions tab with "test" ticked. GitHub's own machines are slow for this (up to an hour or more per long article). To read on a Modal graphics card instead (minutes per article, paid by the second from Modal's monthly free credit), add the repository secret `MODAL_TOKEN_COMMAND`: make a token on modal.com (Settings > API Tokens) and paste the whole `modal token set --token-id ak-... --token-secret as-...` line it shows; set a spending limit in Modal so it can never charge more than the free credit. The first Modal run takes longer, while Modal builds the voice model's image once.
3. Deploy. In **Domain management** you can rename the address, for example `juloodh.netlify.app`.
4. Back in Supabase, **Authentication > URL Configuration**, set **Site URL** to the Netlify address.

Then open the site's address followed by `/login` and sign in as the owner.

## How it is built

No build step: plain HTML, CSS and JavaScript modules, served as they are.

```
index.html               the page shell
css/style.css            all styles (light, dark, high contrast, Dhivehi)
js/config.js             Supabase address and public key
js/main.js               starts the site: header, ticker, footer, routes, search, shortcuts
js/i18n.js               every interface text in English and Dhivehi
js/app.js, router.js, ui.js, reader.js, sanitize.js, art.js   shared parts
js/views/                reader pages (home, article, lists, pages, sign in)
js/studio/               Studio (overview, writer, editor, owner tools)
js/store/supabase.js     live data
js/store/demo.js         preview data (with demo-data.js)
netlify/edge-functions/  share previews and Google details, sitemap, RSS, robots.txt
netlify/functions/       owner-only account tool (/api/users), Telegram posting (/api/telegram and a 15-minute check for scheduled articles), Telegram writing bot (/api/telegram-bot)
netlify/shared/          helpers for those functions, including the bot's English and Dhivehi texts
js/text.js               language, slug and summary rules shared by the site and the bot
supabase/schema.sql      tables, security rules, storage and starter sections
```

Security: every rule about who may read or change what is enforced in the database (row level security in `schema.sql`), not only in the page. Article text is cleaned before it is shown. The service key is only used on Netlify's server, and only after checking that the caller is the owner.

## Thaana keyboard (phonetic layout)

| Key | Letter | Key | Letter | Key | Letter |
|---|---|---|---|---|---|
| h | ހ | S | ށ | n | ނ |
| r | ރ | b | ބ | L | ޅ |
| k | ކ | w | އ | v | ވ |
| m | މ | f | ފ | d | ދ |
| t | ތ | l | ލ | g | ގ |
| N | ޏ | s | ސ | D | ޑ |
| z | ޒ | T | ޓ | y | ޔ |
| p | ޕ | j | ޖ | c | ޗ |
| a | ަ | A | ާ | i | ި |
| I | ީ | u | ު | U | ޫ |
| e | ެ | E | ޭ | o | ޮ |
| O | ޯ | q | ް | , | ، |

On phones, a Dhivehi keyboard app usually works better than this option.
