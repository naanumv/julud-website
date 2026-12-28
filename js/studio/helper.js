// Writing helper in the Studio, for signed-in writers only: they type, or
// record a voice message with the microphone button, and say what to write.
// The helper writes a title and article and saves it as a draft; each further
// message changes that draft. It publishes only when the writer asks it to
// post, or publishes from the editor. The answer is made on the server
// (netlify/functions/helper.mjs), and the page checks for it every 2 seconds.
import { app, setMeta, canPublish } from '../app.js';
import { esc, icon, announce } from '../ui.js';
import { t, lang } from '../i18n.js';
import { url } from '../router.js';

const MAX_S = 90;            // longest voice message, in seconds
const RATE = 16000;          // samples per second sent to the helper
const POLL_MS = 2000;
const POLL_LIMIT = 150;      // five minutes

// Records the microphone as a small WAV file, which the helper can hear
// whatever the phone or browser (some record only formats it can't read).
async function startRecorder() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  node.onaudioprocess = e => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  source.connect(node);
  node.connect(ctx.destination);
  const stop = async () => {
    node.disconnect(); source.disconnect();
    stream.getTracks().forEach(tr => tr.stop());
    const inRate = ctx.sampleRate;
    await ctx.close();
    return toWav(chunks, inRate);
  };
  return { stop };
}

function toWav(chunks, inRate) {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const step = inRate / RATE;
  const count = Math.floor(total / step);
  const buf = new DataView(new ArrayBuffer(44 + count * 2));
  const str = (o, s) => [...s].forEach((ch, i) => buf.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); buf.setUint32(4, 36 + count * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, RATE, true); buf.setUint32(28, RATE * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true);
  str(36, 'data'); buf.setUint32(40, count * 2, true);
  const all = new Float32Array(total);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  for (let i = 0; i < count; i++) {
    const v = Math.max(-1, Math.min(1, all[Math.floor(i * step)] || 0));
    buf.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return { bytes: new Uint8Array(buf.buffer), seconds: count / RATE };
}

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return window.btoa(s);
}

export async function helperView(box) {
  setMeta(t('helper_title'));
  const canRecord = !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));
  box.innerHTML = `
  <header class="studio-head"><h1 tabindex="-1">${esc(t('helper_title'))}</h1><p class="hint">${esc(t('helper_intro'))}</p></header>
  <section class="panel helper" aria-labelledby="helper-log-h">
    <h2 class="sr-only" id="helper-log-h">${esc(t('helper_conversation'))}</h2>
    <ol class="helper-log" data-log role="log" aria-live="polite" aria-relevant="additions"><li class="helper-msg them"><p>${esc(t('helper_welcome'))}</p></li></ol>
    <div class="helper-compose">
      <label class="field"><span>${esc(t('helper_ask'))}</span><textarea data-ask rows="3" maxlength="4000" dir="auto" aria-describedby="helper-ask-hint"></textarea><small id="helper-ask-hint">${esc(t('helper_ask_hint'))}</small></label>
      <div class="row-btns">
        <button type="button" class="btn primary" data-act="send">${icon('arrow')}<span>${esc(t('helper_send'))}</span></button>
        ${canRecord ? `<button type="button" class="btn" data-act="record" aria-pressed="false">${icon('mic')}<span data-record-label>${esc(t('helper_record'))}</span></button>
        <button type="button" class="btn ghost" data-act="cancel-rec" hidden>${icon('x')}<span>${esc(t('helper_record_cancel'))}</span></button>` : ''}
        <button type="button" class="btn ghost" data-act="new">${icon('plus')}<span>${esc(t('helper_new'))}</span></button>
      </div>
      <p class="voice-timer" role="status" data-status></p>
    </div>
  </section>`;

  const $ = s => box.querySelector(s);
  const log = $('[data-log]');
  const ask = $('[data-ask]');
  const status = $('[data-status]');
  const sendBtn = $('[data-act="send"]');
  const recBtn = $('[data-act="record"]');
  const cancelBtn = $('[data-act="cancel-rec"]');
  let chat = sessionStorage.getItem('helper-chat') || null;
  let busy = false, recorder = null, tick = null, started = 0;

  const add = (who, html) => {
    const li = document.createElement('li');
    li.className = 'helper-msg ' + who;
    li.innerHTML = html;
    log.append(li);
    li.scrollIntoView({ block: 'nearest' });
    return li;
  };
  const setBusy = on => {
    busy = on;
    sendBtn.disabled = on;
    if (recBtn) recBtn.disabled = on && !recorder;
    log.setAttribute('aria-busy', on ? 'true' : 'false');
  };

  const draftCard = r => `
    <p>${esc(r.reply || t('helper_draft_saved'))}</p>
    <article class="helper-draft" aria-label="${esc(t('helper_draft_label', { title: r.title }))}">
      <h3 dir="auto">${esc(r.title)}</h3>
      <p class="meta">${esc(t('helper_draft_meta', { section: r.section || '', w: r.words, m: r.reading_minutes }))}</p>
      <details><summary>${esc(t('helper_read_draft'))}</summary>
        <div class="prose" dir="auto">${String(r.body_text || '').split('\n').filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('')}</div>
      </details>
      ${r.check?.length ? `<div class="helper-check"><p><strong>${esc(t('helper_check_title'))}</strong></p><ul>${r.check.map(c => `<li dir="auto">${esc(c)}</li>`).join('')}</ul></div>` : ''}
      <div class="row-btns">
        <a class="btn" href="${url('/studio/write/' + r.post.id)}">${icon('edit')}<span>${esc(t(canPublish() ? 'helper_open_publish' : 'helper_open_review'))}</span></a>
      </div>
      <p class="hint">${esc(t(canPublish() ? 'helper_more_web' : 'helper_more_web_review'))}</p>
    </article>`;

  // Why the helper could not do something, from the server's reason.
  const ERRORS = {
    helper_busy: 'helper_busy', helper_bad_key: 'helper_bad_key', helper_cant_publish: 'helper_cant_publish', helper_not_set_up: 'helper_not_set_up',
    helper_too_long: 'helper_too_long', helper_wait: 'helper_wait', need_text: 'helper_need_text', no_alt_alert: 'helper_need_alt', already_live: 'helper_already_live',
    gone: 'helper_gone', not_allowed: 'bot_err_not_allowed',
  };
  const show = r => {
    if (!r) return add('them', `<p>${esc(t('helper_failed'))}</p>`);
    if (r.kind === 'error') return add('them error', `<p>${esc(t(ERRORS[r.error] || 'helper_failed') + (r.detail && !ERRORS[r.error] ? ` (${r.detail})` : ''))}</p>`);
    if (r.kind === 'published') return add('them', `<p>${esc(t('helper_published', { title: r.post?.title || '' }))}</p><p><a href="${url('/article/' + r.post?.slug)}">${esc(t('view_article'))}</a></p>`);
    if (r.kind === 'draft') return add('them', draftCard(r));
    return add('them', `<p dir="auto">${esc(r.reply)}</p>`);
  };

  async function wait() {
    const waiting = add('them waiting', `<p>${esc(t('helper_writing'))}</p>`);
    for (let i = 0; i < POLL_LIMIT; i++) {
      await new Promise(r => setTimeout(r, POLL_MS));
      let out;
      try { out = await app.store.helperPoll(chat); } catch { out = { status: 'done', result: { kind: 'error', error: 'helper_failed' } }; }
      if (out.status === 'done') { waiting.remove(); show(out.result); status.textContent = ''; return; }
    }
    waiting.remove();
    show({ kind: 'error', error: 'helper_failed' });
  }

  async function send(request) {
    setBusy(true);
    try {
      const out = await app.store.helperSend({ chat, lang: lang(), ...request });
      chat = out.chat;
      sessionStorage.setItem('helper-chat', chat);
      await wait();
    } catch (e) {
      show({ kind: 'error', error: e.message === 'busy' ? 'helper_wait' : e.message });
    }
    setBusy(false);
    ask.focus();
  }

  sendBtn.addEventListener('click', () => {
    const text = ask.value.trim();
    if (!text) { status.textContent = t('helper_empty'); ask.focus(); return; }
    if (busy) return;
    add('me', `<p dir="auto">${esc(text)}</p>`);
    ask.value = '';
    send({ text });
  });
  // Ctrl+Enter sends; Enter alone makes a new line.
  ask.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendBtn.click(); } });

  const stopTimer = () => { clearInterval(tick); tick = null; };
  const resetRecordButton = () => {
    recBtn.setAttribute('aria-pressed', 'false');
    recBtn.querySelector('[data-record-label]').textContent = t('helper_record');
    cancelBtn.hidden = true;
  };
  recBtn?.addEventListener('click', async () => {
    if (!recorder) {
      if (busy) return;
      try { recorder = await startRecorder(); } catch { status.textContent = t('helper_mic_blocked'); return; }
      started = Date.now();
      recBtn.setAttribute('aria-pressed', 'true');
      recBtn.querySelector('[data-record-label]').textContent = t('helper_record_stop');
      cancelBtn.hidden = false;
      announce(t('helper_recording'));
      tick = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        status.textContent = t('helper_recording_time', { s, max: MAX_S });
        if (s >= MAX_S) recBtn.click();
      }, 1000);
      return;
    }
    stopTimer();
    const rec = recorder; recorder = null;
    resetRecordButton();
    const { bytes, seconds } = await rec.stop();
    if (seconds < 1) { status.textContent = t('helper_too_short'); recBtn.focus(); return; }
    status.textContent = '';
    add('me', `<p>${esc(t('helper_voice_sent', { s: Math.round(seconds) }))}</p>`);
    send({ audio: { mime: 'audio/wav', data: base64(bytes) } });
  });
  cancelBtn?.addEventListener('click', async () => {
    if (!recorder) return;
    stopTimer();
    const rec = recorder; recorder = null;
    await rec.stop();
    resetRecordButton();
    status.textContent = t('helper_record_cancelled');
    recBtn.focus();
  });

  $('[data-act="new"]').addEventListener('click', async () => {
    if (busy) return;
    if (chat) await app.store.helperSend({ chat, reset: true }).catch(() => null);
    chat = null;
    sessionStorage.removeItem('helper-chat');
    log.innerHTML = `<li class="helper-msg them"><p>${esc(t('helper_welcome'))}</p></li>`;
    status.textContent = t('helper_new_done');
    ask.focus();
  });
}
