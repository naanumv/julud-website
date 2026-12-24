// Reader comforts: reading settings (theme, text size, contrast, motion),
// saved articles, reading progress and "Listen to this article".
import { local, esc, icon, modal, announce, confirmDialog, $ } from './ui.js';
import { t } from './i18n.js';
import { keepOffline, dropOffline, clearOffline } from './offline.js';

// ----- Reading settings -----
const root = document.documentElement;
const viewerTheme = root.dataset.theme || '';
const DEFAULTS = { theme: 'auto', text: 1, contrast: false, motion: 'auto' };

export const prefs = () => ({ ...DEFAULTS, ...local.get('prefs', {}) });

export function applyPrefs(p = prefs()) {
  if (p.theme === 'auto') { if (viewerTheme) root.dataset.theme = viewerTheme; else delete root.dataset.theme; } else root.dataset.theme = p.theme;
  root.dataset.text = String(p.text);
  root.toggleAttribute('data-contrast', !!p.contrast);
  root.toggleAttribute('data-reduce-motion', p.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export const reducedMotion = () => root.hasAttribute('data-reduce-motion');

export function openReadingSettings() {
  const p = prefs();
  const radio = (name, value, label, checked) =>
    `<label class="opt"><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  const body = `
    <fieldset class="opts"><legend>${esc(t('theme'))}</legend>
      ${radio('theme', 'auto', t('theme_auto'), p.theme === 'auto')}
      ${radio('theme', 'light', t('theme_light'), p.theme === 'light')}
      ${radio('theme', 'dark', t('theme_dark'), p.theme === 'dark')}
    </fieldset>
    <fieldset class="opts"><legend>${esc(t('text_size'))}</legend>
      ${[1, 2, 3, 4].map(n => radio('text', n, t('text_size_' + n), p.text === n)).join('')}
    </fieldset>
    <label class="switch"><input type="checkbox" name="contrast" ${p.contrast ? 'checked' : ''}><span>${esc(t('high_contrast'))}</span></label>
    <label class="switch"><input type="checkbox" name="motion" ${p.motion === 'reduce' ? 'checked' : ''}><span>${esc(t('reduce_motion'))}</span></label>
    <div class="offline-opt"><p class="hint">${esc(t('offline_hint'))}</p>
      <button type="button" class="btn ghost danger" data-clear-offline>${icon('trash')}<span>${esc(t('clear_offline'))}</span></button></div>
    ${synth ? `<fieldset class="opts listen-opts"><legend>${esc(t('listen_settings'))}</legend>${listenFields()}</fieldset>` : ''}
    <p class="hint">${esc(t('settings_saved_hint'))}</p>`;
  modal({
    title: t('reading_settings'), body,
    actions: [{ label: t('done'), value: null, kind: 'primary' }],
    onOpen(dlg) {
      wireListenFields(dlg);
      dlg.querySelector('[data-clear-offline]').addEventListener('click', async e => {
        e.preventDefault();
        if (!(await confirmDialog(t('clear_offline_confirm'), t('clear_offline'), true))) return;
        await clearOffline();
        announce(t('offline_cleared'), true);
        e.target.closest('button').querySelector('span').textContent = t('offline_cleared');
      });
      dlg.addEventListener('change', e => {
        if (e.target.closest('.listen-opts')) return;
        const f = dlg.querySelector('form');
        const next = {
          theme: f.elements.theme.value, text: Number(f.elements.text.value),
          contrast: f.elements.contrast.checked, motion: f.elements.motion.checked ? 'reduce' : 'auto',
        };
        local.set('prefs', next);
        applyPrefs(next);
        announce(t('settings_changed'));
      });
    },
  });
}

// ----- Saved articles (kept on this device) -----
export const savedList = () => local.get('saved', []);
export const isSaved = slug => savedList().some(s => s.slug === slug);
export function toggleSaved(post) {
  const list = savedList();
  const keep = list.filter(s => s.slug !== post.slug);
  const nowSaved = keep.length === list.length;
  if (nowSaved) {
    const { slug, title, excerpt, section_id, cover_url, cover_alt, lang, published_at, reading_minutes, id } = post;
    keep.unshift({ id, slug, title, excerpt, section_id, cover_url, cover_alt, lang, published_at, reading_minutes });
  }
  local.set('saved', keep.slice(0, 200));
  // A saved article is kept whole on this device, to read without internet.
  (nowSaved ? keepOffline : dropOffline)(post);
  return nowSaved;
}

// ----- Reading progress -----
let stopProgress = () => {};
export function trackProgress(post, articleEl) {
  stopProgress();
  const bar = document.getElementById('progress');
  bar.hidden = false;
  const update = () => {
    const rect = articleEl.getBoundingClientRect();
    const total = rect.height - innerHeight * 0.6;
    const pct = Math.min(100, Math.max(0, Math.round((-rect.top / Math.max(total, 1)) * 100)));
    bar.style.setProperty('--p', pct + '%');
    if (pct > 3) {
      const map = local.get('reading', {});
      map[post.slug] = { pct, title: post.title, lang: post.lang, section_id: post.section_id, at: Date.now() };
      local.set('reading', map);
    }
  };
  const onScroll = () => requestAnimationFrame(update);
  addEventListener('scroll', onScroll, { passive: true });
  update();
  stopProgress = () => { removeEventListener('scroll', onScroll); bar.hidden = true; };
  return stopProgress;
}
export const stopTracking = () => stopProgress();

export function continueReading() {
  const map = local.get('reading', {});
  return Object.entries(map).map(([slug, v]) => ({ slug, ...v }))
    .filter(v => v.pct > 5 && v.pct < 90).sort((a, b) => b.at - a.at)[0] || null;
}

// ----- Listen to this article (the browser's own speech) -----
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
synth?.getVoices(); // starts loading the voice list early
let listen = null;

// Speed and pitch (0.5 to 2) and the chosen voice, kept on this device.
const clamp = v => Math.min(2, Math.max(0.5, Math.round(Number(v) * 10) / 10 || 1));
const voiceSet = () => ({ speed: clamp(local.get('speed', 1)), pitch: clamp(local.get('pitch', 1)), voice: local.get('voice', '') });
const times = n => t('times_n', { n: n.toFixed(1) });

// The sliders and the voice list, used in Reading settings and in the
// player's small menu.
function listenFields({ voices = true } = {}) {
  const v = voiceSet();
  const slider = (name, value) => `<label class="field slider"><span>${esc(t('listen_' + name))} <output data-out="${name}">${esc(times(value))}</output></span>
    <input type="range" name="${name}" min="0.5" max="2" step="0.1" value="${value}" aria-valuetext="${esc(times(value))}"></label>`;
  const list = synth.getVoices();
  const byLang = {};
  list.forEach(x => { (byLang[x.lang.split('-')[0]] ||= []).push(x); });
  const options = Object.keys(byLang).sort().map(l => `<optgroup label="${esc(langName(l))}">${byLang[l].map(x => `<option value="${esc(x.voiceURI)}" ${x.voiceURI === v.voice ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('');
  return slider('speed', v.speed) + slider('pitch', v.pitch) + (voices ? `<label class="field"><span>${esc(t('listen_voice'))}</span>
    <select name="voice"><option value="">${esc(t('listen_voice_default'))}</option>${options}</select><small>${esc(t('listen_voice_hint'))}</small></label>` : '');
}
const langName = code => { try { return new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' }).of(code) || code; } catch { return code; } };

function wireListenFields(box) {
  box.addEventListener('input', e => {
    const name = e.target.name;
    if (!['speed', 'pitch'].includes(name)) return;
    const value = clamp(e.target.value);
    e.target.setAttribute('aria-valuetext', times(value));
    box.querySelector(`[data-out="${name}"]`).textContent = times(value);
    local.set(name, value);
    restartSpeech();
  });
  box.addEventListener('change', e => {
    if (e.target.name !== 'voice') return;
    local.set('voice', e.target.value);
    announce(t('settings_changed'));
    restartSpeech();
  });
}

// A new speed, pitch or voice starts again from the current part.
let restartTimer;
function restartSpeech() {
  if (listen?.mode === 'audio') { listen.audio.playbackRate = voiceSet().speed; return; }
  if (!listen || synth.paused) return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => { if (listen) { listen.token++; synth.cancel(); listen.speak(); } }, 250);
}

export function stopListening() {
  if (!listen) return;
  listen.stopped = true;
  if (listen.mode === 'audio') { listen.audio.pause(); listen.audio.removeAttribute('src'); } else synth.cancel();
  listen.blocks.forEach(b => b.classList.remove('speaking'));
  listen.render('idle');
  listen = null;
  playerBar('idle');
}

const chosenVoice = () => synth.getVoices().find(v => v.voiceURI === voiceSet().voice) || null;

function voiceFor(lang) {
  const voices = synth.getVoices();
  const chosen = chosenVoice();
  if (chosen && chosen.lang.toLowerCase().startsWith(lang)) return chosen;
  return voices.find(v => v.lang.toLowerCase().startsWith(lang)) || (lang === 'en' ? voices.find(v => /^en/i.test(v.lang)) : null);
}

// The small player at the bottom while an article is being read aloud.
function playerBar(state) {
  let bar = document.getElementById('listen-bar');
  if (state === 'idle') { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement('section');
    bar.id = 'listen-bar';
    bar.className = 'listen-bar';
    bar.setAttribute('aria-label', t('listen_player'));
    document.body.append(bar);
    bar.addEventListener('click', e => {
      const act = e.target.closest('[data-player]')?.dataset.player;
      if (act === 'toggle') listen?.toggle();
      if (act === 'stop') { stopListening(); announce(t('listen_stopped')); }
      if (act === 'back' || act === 'ahead') listen?.skip(act === 'back' ? -1 : 1);
      if (act === 'menu') {
        const menu = bar.querySelector('.player-menu');
        const open = menu.hidden;
        menu.hidden = !open;
        e.target.closest('[data-player]').setAttribute('aria-expanded', open);
        if (open) menu.querySelector('input').focus();
      }
    });
    bar.innerHTML = `<span class="player-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <p class="player-title"></p>
      <div class="player-btns">
        <button type="button" class="player-btn" data-player="back" aria-label="${esc(t('listen_back'))}">${icon('back')}</button>
        <button type="button" class="player-btn main" data-player="toggle"></button>
        <button type="button" class="player-btn" data-player="ahead" aria-label="${esc(t('listen_ahead'))}">${icon('ahead')}</button>
        <button type="button" class="player-btn" data-player="stop" aria-label="${esc(t('stop'))}">${icon('stop')}</button>
        <button type="button" class="player-btn" data-player="menu" aria-expanded="false" aria-controls="player-menu" aria-label="${esc(t('listen_speed_pitch'))}">${icon('speed')}</button>
      </div>
      <div class="player-menu" id="player-menu" hidden>${listenFields({ voices: false })}</div>`;
    wireListenFields(bar.querySelector('.player-menu'));
  }
  const playing = state === 'playing';
  bar.classList.toggle('paused', !playing);
  bar.querySelector('.player-title').textContent = t(playing ? 'listen_now' : 'listen_paused_now');
  const main = bar.querySelector('[data-player="toggle"]');
  main.innerHTML = icon(playing ? 'pause' : 'play');
  main.setAttribute('aria-label', t(playing ? 'pause' : 'resume'));
}

// Wires up the listen controls inside `box` for the article element `el`.
// `post` may carry the article read aloud in its writer's own voice
// (audio_url, audio_marks: when each part starts, audio_voice: its name).
export function setupListen(box, el, post = {}) {
  const audioUrl = /^https:\/\/[^/]+\/storage\/v1\/object\/public\/audio\//.test(post.audio_url || '') ? post.audio_url : '';
  const marks = Array.isArray(post.audio_marks) ? post.audio_marks.map(Number).filter(Number.isFinite) : [];
  const voiceName = post.audio_voice || t('listen_voice_writer');
  if (!synth && !audioUrl) { box.hidden = true; return; }
  // The reader's choice, kept on this device: the writer's voice when the
  // article has it, otherwise the phone's (system) voice.
  const withWriter = () => !!audioUrl && (local.get('listen_with', 'writer') !== 'system' || !synth);
  // The Listen button and the voice menu by the article; while it reads, the
  // small player at the bottom has back, pause, forward, stop, and speed.
  const render = state => {
    box.innerHTML = `
      <button type="button" class="btn ghost" data-act="toggle" aria-pressed="${state === 'playing'}">
        ${icon(state === 'playing' ? 'pause' : 'play')}<span>${esc(t(state === 'playing' ? 'pause' : state === 'paused' ? 'resume' : 'listen'))}</span>
      </button>
      <label class="listen-voice"><span class="sr-only">${esc(t('listen_voice_menu'))}</span>
        <select data-voice-pick>
          <option value="writer" ${audioUrl ? '' : 'disabled'} ${withWriter() ? 'selected' : ''}>${esc(audioUrl ? voiceName : t('listen_voice_not_ready', { name: voiceName }))}</option>
          <option value="system" ${synth ? '' : 'disabled'} ${withWriter() ? '' : 'selected'}>${esc(t('listen_voice_system'))}</option>
        </select></label>`;
    playerBar(state);
  };
  render('idle');
  box.onclick = e => {
    if (e.target.closest('[data-act]')?.dataset.act === 'toggle') toggle();
  };
  // A new voice carries on from the same part.
  box.onchange = e => {
    if (!e.target.matches('[data-voice-pick]')) return;
    local.set('listen_with', e.target.value);
    const at = listen && !listen.stopped ? listen.index : null;
    if (listen) stopListening();
    announce(t('settings_changed'));
    if (at !== null) start(at);
  };
  const blocks = () => [$('h1', el), ...el.querySelectorAll('.prose p, .prose h2, .prose h3, .prose h4, .prose li, .prose blockquote > p, .prose figcaption')].filter(b => b && b.textContent.trim());
  function speak() {
    if (!listen || listen.stopped) return;
    const block = listen.blocks[listen.index];
    if (!block) { stopListening(); announce(t('listen_finished')); return; }
    const l = block.closest('[lang]')?.getAttribute('lang') || 'en';
    const voice = voiceFor(l);
    listen.blocks.forEach(b => b.classList.toggle('speaking', b === block));
    // The page stays where the reader puts it, so they can scroll and read
    // on their own while it speaks; the paragraph being read is highlighted.
    // No voice says it reads Dhivehi: still try the phone's own voice, since
    // a Thaana engine such as MNS TTS reads it without listing a Dhivehi
    // voice. First the reader's chosen voice (or Dhivehi as the language),
    // then the phone's default as it is. Only if neither speaks are the
    // Dhivehi parts skipped, with a word on why.
    const tries = l === 'dv' && !voice ? [{ voice: chosenVoice(), lang: chosenVoice()?.lang || 'dv-MV' }, { voice: null, lang: '' }] : [{ voice, lang: voice?.lang || l }];
    if (listen.dvSkip && tries.length > 1) { listen.index++; speak(); return; }
    const pick = tries[Math.min(listen.dvTry || 0, tries.length - 1)];
    const u = new SpeechSynthesisUtterance(block.textContent.trim());
    if (pick.voice) u.voice = pick.voice;
    if (pick.lang) u.lang = pick.lang;
    const { speed, pitch } = voiceSet();
    u.rate = speed;
    u.pitch = pitch;
    const token = listen.token;
    const current = () => listen && !listen.stopped && token === listen.token;
    let started = false, settled = false;
    const failed = () => {
      if (settled || started || !current() || tries.length === 1) return;
      settled = true;
      synth.cancel();
      listen.dvTry = (listen.dvTry || 0) + 1;
      if (listen.dvTry >= tries.length) {
        listen.dvSkip = true;
        if (!listen.warned) { announce(t('no_dv_voice'), true); listen.warned = true; }
        listen.index++;
      }
      speak();
    };
    u.onstart = () => { started = true; if (tries.length > 1) listen.dvOk = true; };
    u.onerror = e => { if (!['interrupted', 'canceled'].includes(e.error)) failed(); };
    u.onend = () => { if (!settled && current()) { settled = true; listen.index++; speak(); } };
    if (tries.length > 1 && !listen.dvOk) setTimeout(() => { if (!synth.paused) failed(); }, 4000);
    synth.speak(u);
  }
  // Back or forward one paragraph, from wherever it is reading.
  function skip(step) {
    if (!listen) return;
    if (listen.mode === 'audio') {
      const { audio } = listen;
      const to = Math.max(0, Math.min(marks.length - 1, markAt(audio.currentTime) + step));
      audio.currentTime = marks[to] || 0;
      if (audio.paused) audio.play().catch(() => {});
      render('playing');
      return;
    }
    listen.index = Math.max(0, Math.min(listen.blocks.length - 1, listen.index + step));
    listen.token++;
    synth.cancel();
    if (synth.paused) synth.resume();
    render('playing');
    speak();
  }
  // ----- The writer's own voice: one recording, with where each part starts -----
  const markAt = time => { let i = 0; while (i + 1 < marks.length && marks[i + 1] <= time + 0.05) i++; return i; };
  function startAudio(index) {
    const audio = new Audio(audioUrl);
    audio.preload = 'auto';
    audio.preservesPitch = true;
    audio.playbackRate = voiceSet().speed;
    listen = { mode: 'audio', audio, blocks: blocks(), index, token: 0, render, speak: () => {}, toggle, skip, stopped: false };
    const aligned = listen.blocks.length === marks.length;
    audio.addEventListener('loadedmetadata', () => { if (index && marks[index]) audio.currentTime = marks[index]; }, { once: true });
    audio.ontimeupdate = () => {
      if (!listen || listen.audio !== audio) return;
      listen.index = markAt(audio.currentTime);
      if (aligned) listen.blocks.forEach((b, k) => b.classList.toggle('speaking', k === listen.index));
    };
    audio.onended = () => { if (listen?.audio === audio) { stopListening(); announce(t('listen_finished')); } };
    // If the recording can't load, the phone's voice carries on.
    const failed = () => {
      if (!listen || listen.audio !== audio) return;
      const at = listen.index;
      listen.blocks.forEach(b => b.classList.remove('speaking'));
      listen = null;
      announce(t('listen_audio_failed'), true);
      if (synth) startSpeech(at); else { render('idle'); playerBar('idle'); }
    };
    audio.onerror = failed;
    audio.play().catch(failed);
    render('playing');
  }
  function startSpeech(index) {
    listen = { mode: 'speech', blocks: blocks(), index, token: 0, render, speak, toggle, skip, stopped: false };
    render('playing'); speak();
  }
  const start = index => (withWriter() ? startAudio(index) : startSpeech(index));
  function toggle() {
    if (!listen) return start(0);
    if (listen.mode === 'audio') {
      const { audio } = listen;
      if (audio.paused) { audio.play().catch(() => {}); render('playing'); announce(t('resume')); } else { audio.pause(); render('paused'); announce(t('listen_paused_now')); }
      return;
    }
    if (synth.paused) { synth.resume(); render('playing'); announce(t('resume')); } else { synth.pause(); render('paused'); announce(t('listen_paused_now')); }
  }
  return toggle;
}
