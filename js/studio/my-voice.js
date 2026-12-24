// "My voice" in My profile: a writer records (or chooses) 10 to 15 seconds of
// their own voice, types the exact words, names the voice and agrees to its
// use. Their articles are then read aloud in it (made after publishing, see
// scripts/voice/make_audio.py). They can replace or remove it at any time.
import { app } from '../app.js';
import { esc, icon, toast, confirmDialog, announce } from '../ui.js';
import { t } from '../i18n.js';
import { attachThaana } from './editor.js';

const MIN_S = 5, MAX_S = 30;

export async function voicePanel(el) {
  if (!el) return;
  let saved = null;
  try { saved = await app.store.getMyVoice(); } catch { saved = null; }
  const savedUrl = saved?.clip_path ? await app.store.myVoiceUrl(saved.clip_path).catch(() => '') : '';
  const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  el.innerHTML = `
    <h2>${esc(t('my_voice'))}</h2>
    <p class="hint">${esc(t('my_voice_intro'))}</p>
    ${saved ? `<p class="voice-now">${icon('check')}<span>${esc(t('my_voice_set', { name: saved.name || t('my_voice') }))}</span></p>` : ''}
    <div class="stack-form">
      <label class="field"><span>${esc(t('voice_name'))}</span><input name="voice_name" maxlength="60" dir="auto" value="${esc(saved?.name || '')}"><small>${esc(t('voice_name_hint'))}</small></label>
      <fieldset class="opts">
        <legend>${esc(t('voice_recording'))}</legend>
        <p class="hint">${esc(t('voice_recording_hint'))}</p>
        <div class="row-btns">
          ${canRecord ? `<button type="button" class="btn" data-act="record" aria-pressed="false">${icon('mic')}<span>${esc(t('voice_record'))}</span></button>` : ''}
          <button type="button" class="btn ghost" data-act="pick">${icon('upload')}<span>${esc(t('voice_choose'))}</span></button>
        </div>
        <p class="voice-timer" role="status" data-timer></p>
        <audio controls preload="metadata" data-preview ${savedUrl ? `src="${esc(savedUrl)}"` : 'hidden'} aria-label="${esc(t('voice_listen_back'))}"></audio>
        <input type="file" accept="audio/*" hidden data-file>
      </fieldset>
      <label class="field"><span>${esc(t('voice_words'))}</span><textarea name="voice_words" rows="3" maxlength="600" dir="auto">${esc(saved?.ref_text || '')}</textarea><small>${esc(t('voice_words_hint'))}</small></label>
      <label class="opt"><input type="checkbox" name="voice_consent"><span>${esc(t('voice_consent'))}</span></label>
      <div class="row-btns">
        <button type="button" class="btn primary" data-act="save">${icon('check')}<span>${esc(t(saved ? 'voice_save_changes' : 'voice_save'))}</span></button>
        ${saved ? `<button type="button" class="btn ghost danger" data-act="remove">${icon('trash')}<span>${esc(t('voice_remove'))}</span></button>` : ''}
      </div>
      <p class="save-note" role="alert" data-voice-note></p>
    </div>`;

  const $ = s => el.querySelector(s);
  const note = $('[data-voice-note]');
  const timer = $('[data-timer]');
  const preview = $('[data-preview]');
  const words = $('[name="voice_words"]');
  attachThaana(words);
  attachThaana($('[name="voice_name"]'));
  let clip = null, seconds = 0, recorder = null, started = 0, tick = null;

  const useClip = (blob, secs) => {
    clip = blob;
    seconds = secs;
    preview.src = URL.createObjectURL(blob);
    preview.hidden = false;
  };

  async function startRecording(btn) {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { note.textContent = t('voice_mic_denied'); return; }
    const parts = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => e.data.size && parts.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach(tr => tr.stop());
      clearInterval(tick);
      const secs = Math.round((Date.now() - started) / 1000);
      useClip(new Blob(parts, { type: recorder.mimeType || 'audio/webm' }), secs);
      timer.textContent = t('voice_recorded', { n: secs });
      btn.setAttribute('aria-pressed', 'false');
      btn.querySelector('span').textContent = t('voice_record_again');
      recorder = null;
    };
    recorder.start();
    started = Date.now();
    btn.setAttribute('aria-pressed', 'true');
    btn.querySelector('span').textContent = t('voice_stop');
    announce(t('voice_recording_now'));
    tick = setInterval(() => {
      const s = Math.round((Date.now() - started) / 1000);
      timer.textContent = t('voice_seconds', { n: s });
      if (s >= MAX_S) recorder?.stop();
    }, 1000);
  }

  el.addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    note.textContent = '';
    const act = btn.dataset.act;
    if (act === 'record') {
      if (recorder) recorder.stop(); else startRecording(btn);
    } else if (act === 'pick') {
      $('[data-file]').click();
    } else if (act === 'save') {
      const name = $('[name="voice_name"]').value.trim();
      const text = words.value.trim();
      const problem = !name ? ['voice_name_needed', $('[name="voice_name"]')]
        : !clip && !saved ? ['voice_clip_needed', $('[data-act="record"]') || $('[data-act="pick"]')]
          : clip && (seconds < MIN_S || seconds > MAX_S) ? ['voice_length', $('[data-act="record"]') || $('[data-act="pick"]')]
            : text.length < 2 ? ['voice_words_needed', words]
              : !$('[name="voice_consent"]').checked ? ['voice_consent_needed', $('[name="voice_consent"]')] : null;
      if (problem) { note.textContent = t(problem[0], { min: MIN_S, max: MAX_S }); problem[1]?.focus(); return; }
      btn.disabled = true;
      announce(t('saving'));
      try {
        await app.store.saveMyVoice({ blob: clip, ref_text: text, name });
        // The panel is drawn again; focus its "Your voice is set up" line, so a
        // screen reader reads the result rather than losing it to the redraw.
        toast(t('voice_saved'), 'ok', false);
        await voicePanel(el);
        const done = el.querySelector('.voice-now');
        done.tabIndex = -1;
        done.focus();
      } catch { note.textContent = t('voice_not_saved'); btn.disabled = false; }
    } else if (act === 'remove') {
      if (!(await confirmDialog(t('voice_remove_confirm'), t('voice_remove'), true))) return;
      try {
        await app.store.deleteMyVoice();
        toast(t('voice_removed'));
        await voicePanel(el);
      } catch { note.textContent = t('something_wrong'); }
    }
  });

  $('[data-file]').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('audio/') || f.size > 10 * 1024 * 1024) { note.textContent = t('voice_file_bad'); return; }
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      const secs = Math.round(probe.duration);
      useClip(f, Number.isFinite(secs) ? secs : MIN_S);
      timer.textContent = t('voice_recorded', { n: Number.isFinite(secs) ? secs : '?' });
    };
    probe.onerror = () => { note.textContent = t('voice_file_bad'); };
    probe.src = URL.createObjectURL(f);
  });
}
