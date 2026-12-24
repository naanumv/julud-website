// Small shared helpers: escaping, announcements, dialogs, icons, dates,
// language detection, slugs and safe local storage.
import { t, lang } from './i18n.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

// ----- Safe local storage (some browsers block it) -----
export const local = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem('julud.' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('julud.' + key, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
  remove(key) {
    try { localStorage.removeItem('julud.' + key); } catch { /* storage unavailable */ }
  },
};

// ----- Screen reader announcements and toasts -----
export function announce(message, urgent = false) {
  const region = document.getElementById(urgent ? 'sr-alert' : 'sr-status');
  if (!region) return;
  region.textContent = '';
  setTimeout(() => { region.textContent = message; }, 120);
}

// A toast that is only shown; the caller has the words read out itself.
export const showToast = message => toast(message, 'ok', false);

export function toast(message, kind = 'ok', speak = true) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = icon(kind === 'error' ? 'alert' : 'check') + '<span></span>';
  el.querySelector('span').textContent = message;
  box.append(el);
  // Read out at once (the assertive region), so the answer to a button press
  // is not lost behind the screen reader's own words. Stays on screen 6 seconds.
  if (speak) announce(message, true);
  setTimeout(() => el.classList.add('out'), 6000);
  setTimeout(() => el.remove(), 6600);
}

// ----- Dialogs (native <dialog>: traps focus, closes with Escape) -----
// actions: [{ label, value, kind: 'primary' | 'danger' | '' }]
// Returns a promise with the chosen value (or null when closed).
export function modal({ title, body = '', actions = [{ label: t('close'), value: null }], wide = false, onOpen }) {
  return new Promise(resolve => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal' + (wide ? ' wide' : '');
    dlg.setAttribute('aria-labelledby', 'dlg-title');
    dlg.innerHTML = `
      <form method="dialog" class="modal-inner">
        <header class="modal-head">
          <h2 id="dlg-title" tabindex="-1">${esc(title)}</h2>
          <button class="icon-btn" value="" aria-label="${esc(t('close'))}">${icon('x')}</button>
        </header>
        <div class="modal-body"></div>
        <footer class="modal-actions">
          ${actions.map((a, i) => `<button class="btn ${a.kind || ''}" value="${i}">${esc(a.label)}</button>`).join('')}
        </footer>
      </form>`;
    const bodyBox = dlg.querySelector('.modal-body');
    if (typeof body === 'string') bodyBox.innerHTML = body; else bodyBox.append(body);
    document.body.append(dlg);
    const opener = document.activeElement;
    dlg.addEventListener('close', () => {
      const index = dlg.returnValue === '' ? -1 : Number(dlg.returnValue);
      const action = actions[index];
      const result = action ? (typeof action.value === 'function' ? action.value(dlg) : action.value) : null;
      dlg.remove();
      if (opener && document.contains(opener)) opener.focus();
      resolve(result);
    });
    dlg.querySelector('form').addEventListener('submit', e => {
      const btn = e.submitter;
      const action = btn && actions[Number(btn.value)];
      if (action && action.validate && !action.validate(dlg)) e.preventDefault();
    });
    dlg.showModal();
    const first = dlg.querySelector('.modal-body input, .modal-body textarea, .modal-body select');
    (first || dlg.querySelector('#dlg-title')).focus();
    if (onOpen) onOpen(dlg);
  });
}

export function confirmDialog(text, okLabel, danger = false) {
  return modal({
    title: t('please_confirm'),
    body: `<p>${esc(text)}</p>`,
    actions: [{ label: t('cancel'), value: false }, { label: okLabel, value: true, kind: danger ? 'danger' : 'primary' }],
  });
}

// Copies a link (or, with kind 'code', a code) and says so.
export async function copyText(text, kind = 'link') {
  try {
    await navigator.clipboard.writeText(text);
    toast(t(kind === 'code' ? 'code_copied' : 'link_copied'));
  } catch {
    modal({ title: t(kind === 'code' ? 'copy_code' : 'copy_link'), body: `<label class="field"><span>${esc(t(kind === 'code' ? 'copy_this_code' : 'copy_this_link'))}</span><input readonly value="${esc(text)}"></label>` });
  }
}

// Language detection, slugs, reading time and summaries live in text.js,
// so the server (the Telegram bot) uses exactly the same rules.
export { langOf, slugify, readingMinutes, makeExcerpt } from './text.js';

// ----- Text helpers -----
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  doc.querySelectorAll('p,h2,h3,h4,li,blockquote,figcaption,br').forEach(el => el.after('\n'));
  return doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim();
}

// ----- Dates -----
const DV_MONTHS = ['ޖަނަވަރީ', 'ފެބުރުއަރީ', 'މާރިޗު', 'އޭޕްރީލް', 'މެއި', 'ޖޫން', 'ޖުލައި', 'އޮގަސްޓު', 'ސެޕްޓެމްބަރު', 'އޮކްޓޫބަރު', 'ނޮވެމްބަރު', 'ޑިސެމްބަރު'];

const DV_DAYS = ['އާދިއްތަ', 'ހޯމަ', 'އަންގާރަ', 'ބުދަ', 'ބުރާސްފަތި', 'ހުކުރު', 'ހޮނިހިރު'];

// Dates are always written out: "December 23, 2026" or, with the weekday and
// time, "Wednesday, December 23, 2026, 1:05 PM". Dhivehi uses its own names.
export function fmtDate(iso, withTime = false, withDay = false) {
  if (!iso) return '';
  const d = new Date(iso);
  if (lang() === 'dv') {
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return `${withDay ? DV_DAYS[d.getDay()] + '، ' : ''}${d.getDate()} ${DV_MONTHS[d.getMonth()]} ${d.getFullYear()}${withTime ? '، ' + time : ''}`;
  }
  const date = d.toLocaleDateString('en-US', { ...(withDay ? { weekday: 'long' } : {}), month: 'long', day: 'numeric', year: 'numeric' });
  return withTime ? `${date}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : date;
}

// When an article was posted: the full date and time, plus "5 min ago"
// during its first 24 hours.
// One more item on a meta line, with its dot, kept together so a line never
// starts with a dot.
export const metaBit = html => `<span class="mbit"><span class="dot" aria-hidden="true">·</span>${html}</span>`;

export function postedHtml(iso) {
  if (!iso) return '';
  const age = Date.now() - new Date(iso).getTime();
  const recent = age >= 0 && age < 864e5 ? metaBit(`<span>${esc(relTime(iso))}</span>`) : '';
  return `<time datetime="${esc(iso)}">${esc(fmtDate(iso, true, true))}</time>${recent}`;
}

export function relTime(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return t('just_now');
  if (diff < 3600) return t('minutes_ago', { n: Math.floor(diff / 60) });
  if (diff < 86400) return t('hours_ago', { n: Math.floor(diff / 3600) });
  if (diff < 86400 * 7) return t('days_ago', { n: Math.floor(diff / 86400) });
  return fmtDate(iso);
}

// Value for <input type="datetime-local"> in the viewer's own time zone.
export function toLocalInput(date) {
  const d = new Date(date);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ----- Images: shrink before upload so pages stay fast -----
export function resizeImage(file, max = 1600) {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/gif') { resolve(file); return; }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('resize'))), 'image/webp', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

// Profile photos: cut to a centred square so they sit well in a circle.
export function squarePhoto(file, size = 640) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const out = Math.min(size, side);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = out;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
      URL.revokeObjectURL(src);
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('resize'))), 'image/webp', 0.88);
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('image')); };
    img.src = src;
  });
}

// ----- Icons (inline SVG, hidden from screen readers) -----
const P = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/>',
  back: '<path d="M11 5v14l-8-7zM20 5v14l-8-7z" fill="currentColor"/>',
  ahead: '<path d="M13 5v14l8-7zM4 5v14l8-7z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>',
  share: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 13.3 7.4 4.4M15.7 6.3 8.3 10.7"/>',
  bookmark: '<path d="M6 3.5h12v17l-6-4-6 4z"/>',
  bookmarked: '<path d="M6 3.5h12v17l-6-4-6 4z" fill="currentColor"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  hearted: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" fill="currentColor"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  comment: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" stroke-width="2.4"/>',
  italic: '<path d="M14 5h-4M14 19h-4M14.5 5l-5 14"/>',
  heading: '<path d="M5 5v14M15 5v14M5 12h10M18.5 19v-6l-2 1.2"/>',
  quote: '<path d="M7 7h4v5H6.5V10A3 3 0 0 1 9.5 7M15 7h4v5h-4.5V10a3 3 0 0 1 3-3M6 17h12"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  olist: '<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5a1.5 1.5 0 1 1 2.6 1L3.5 19H6.5"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  rss: '<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="6" cy="18" r="1.5" fill="currentColor"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 7 8.5-7"/>',
  phone: '<path d="M5 3.5h3.2l1.6 4.2-2 1.3a11 11 0 0 0 7.2 7.2l1.3-2 4.2 1.6V19a1.6 1.6 0 0 1-1.7 1.6A16.5 16.5 0 0 1 3.4 5.2 1.6 1.6 0 0 1 5 3.5z"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  belloff: '<path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l1.5 2H8"/><path d="M10 20.5a2 2 0 0 0 4 0M4 4l16 16"/>',
  type: '<path d="M4 7V5h11v2M9.5 5v14M7.5 19h4M14 12v-1.5h7V12M17.5 10.5V19M16 19h3"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  home: '<path d="M3 11 12 4l9 7M5 9.5V20h5v-6h4v6h5V9.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
  file: '<path d="M14 3H6v18h12V7zM14 3v4h4"/>',
  flame: '<path d="M12 21c4 0 7-2.8 7-6.8 0-3.7-2.6-6-4-9.2-.6 2-1.8 3.3-3 4-.3-2.6-1.5-4.8-3.5-6 .3 3.2-3.5 5.8-3.5 11.2C5 18.2 8 21 12 21z"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5z"/><path d="M4 4l16 16"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  speed: '<path d="M12 14l4-5M4.5 18a9 9 0 1 1 15 0"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  motion: '<path d="M4 12h3l2-5 4 10 2-5h5"/>',
  facebook: '<path d="M14 8.5V7c0-.8.5-1.2 1.2-1.2H17V2.5h-2.6C11.6 2.5 10.3 4.3 10.3 7v1.5H8V12h2.3v9.5H14V12h2.6l.4-3.5z" fill="currentColor" stroke="none"/>',
  xsocial: '<path d="M4 4h4.5l11.5 16h-4.5zM19.5 4 13.6 10.6M4.5 20l5.9-6.6"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor"/>',
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>',
  telegram: '<path d="M21 4 3 11.2l5.7 2 2 6.3 3.2-3.8 4.8 3.5zM8.7 13.2 18 7"/>',
  whatsapp: '<path d="M4 20l1.3-4.2A8.5 8.5 0 1 1 8.4 19z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .8c-1.2-.5-2.2-1.5-2.7-2.7l.8-1-1-2z" fill="currentColor" stroke="none"/>',
  tiktok: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.4 2.6 2.2 4.4 5 4.6"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
}

// Ties every field, tick box and round choice to its own words, so screen
// readers (TalkBack on Android especially) read "Environment, radio button,
// checked" or "Title, edit box" and never just "checked" or "edit box".
// The hint under a field is read after it. Runs on everything the site
// draws: pages, forms and dialogs.
let fieldSeq = 0;
export function labelChoices(root = document) {
  root.querySelectorAll('label > :is(input, select, textarea):not([type=hidden]):not([type=file]):not([data-labelled])').forEach(input => {
    const label = input.parentElement;
    if (!input.id) input.id = 'field-' + ++fieldSeq;
    label.htmlFor = input.id;
    const words = label.querySelector(':scope > span, :scope > strong');
    if (words && !input.hasAttribute('aria-label') && !input.hasAttribute('aria-labelledby')) {
      if (!words.id) words.id = input.id + '-words';
      input.setAttribute('aria-labelledby', words.id);
    }
    const hint = label.querySelector(':scope > small') || (label.nextElementSibling?.matches('small.hint') ? label.nextElementSibling : null);
    if (hint && !input.hasAttribute('aria-describedby')) {
      if (!hint.id) hint.id = input.id + '-hint';
      input.setAttribute('aria-describedby', hint.id);
    }
    input.dataset.labelled = '';
  });
}
