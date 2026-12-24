// The writing box: a simple rich text editor with a small toolbar,
// keyboard shortcuts, clean paste (also from AI tools and Word), images with
// required descriptions, and a built-in phonetic Thaana keyboard.
import { esc, icon, modal, toast, announce, local, resizeImage } from '../ui.js';
import { t } from '../i18n.js';
import { sanitizeHtml, looksLikeMarkdown, markdownToHtml, textToHtml } from '../sanitize.js';

// ----- Phonetic Thaana keyboard (the common Dhivehi phonetic layout) -----
const THAANA_KEYS = {
  q: 'ް', w: 'އ', e: 'ެ', r: 'ރ', t: 'ތ', y: 'ޔ', u: 'ު', i: 'ި', o: 'ޮ', p: 'ޕ',
  a: 'ަ', s: 'ސ', d: 'ދ', f: 'ފ', g: 'ގ', h: 'ހ', j: 'ޖ', k: 'ކ', l: 'ލ',
  z: 'ޒ', x: '×', c: 'ޗ', v: 'ވ', b: 'ބ', n: 'ނ', m: 'މ',
  Q: 'ޤ', W: 'ޢ', E: 'ޭ', R: 'ޜ', T: 'ޓ', Y: 'ޠ', U: 'ޫ', I: 'ީ', O: 'ޯ', P: '÷',
  A: 'ާ', S: 'ށ', D: 'ޑ', F: 'ﷲ', G: 'ޣ', H: 'ޙ', J: 'ޛ', K: 'ޚ', L: 'ޅ',
  Z: 'ޡ', X: 'ޘ', C: 'ޝ', V: 'ޥ', B: 'ޞ', N: 'ޏ', M: 'ޟ',
  ',': '،', ';': '؛', '?': '؟',
};

let thaanaOn = local.get('thaana-kb', false);
const thaanaListeners = new Set();
export const thaanaEnabled = () => thaanaOn;
export function setThaana(on) {
  thaanaOn = on;
  local.set('thaana-kb', on);
  thaanaListeners.forEach(fn => fn(on));
  announce(t(on ? 'thaana_on' : 'thaana_off'));
}

// Lets any input, textarea or editor type Thaana when the keyboard is on.
export function attachThaana(el) {
  el.addEventListener('beforeinput', e => {
    if (!thaanaOn || e.inputType !== 'insertText' || !e.data || e.data.length !== 1) return;
    const mapped = THAANA_KEYS[e.data];
    if (!mapped) return;
    e.preventDefault();
    if (el.isContentEditable) {
      document.execCommand('insertText', false, mapped);
    } else {
      const { selectionStart: a, selectionEnd: b } = el;
      el.setRangeText(mapped, a, b, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
}

export function thaanaToggle() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tb thaana-toggle';
  const paint = on => {
    btn.setAttribute('aria-pressed', on);
    btn.innerHTML = `${icon('keyboard')}<span>${esc(t('thaana_keyboard'))}</span>`;
    btn.title = t('thaana_keyboard_hint');
  };
  paint(thaanaOn);
  thaanaListeners.add(paint);
  btn.addEventListener('click', () => setThaana(!thaanaOn));
  return btn;
}

// ----- Image with a required description -----
export async function askImageDetails(src, { caption = true, alt = '', captionText = '', saveLabel = t('add_image') } = {}) {
  return modal({
    title: t('describe_image'),
    body: `
      <img class="dlg-preview" src="${esc(src)}" alt="">
      <label class="field"><span>${esc(t('image_description'))}</span>
        <textarea id="img-alt" rows="2" required dir="auto">${esc(alt)}</textarea>
        <small>${esc(t('image_description_hint'))}</small></label>
      ${caption ? `<label class="field"><span>${esc(t('image_caption'))}</span><input id="img-cap" dir="auto" value="${esc(captionText)}"><small>${esc(t('image_caption_hint'))}</small></label>` : ''}`,
    actions: [
      { label: t('cancel'), value: null },
      {
        label: saveLabel, kind: 'primary',
        validate: dlg => { const ok = dlg.querySelector('#img-alt').value.trim().length > 2; if (!ok) { toast(t('image_description_needed'), 'error'); dlg.querySelector('#img-alt').focus(); } return ok; },
        value: dlg => ({ alt: dlg.querySelector('#img-alt').value.trim(), caption: dlg.querySelector('#img-cap')?.value.trim() || '' }),
      },
    ],
  });
}

export async function uploadPicked(file, upload) {
  if (!file || !/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) { toast(t('image_type_error'), 'error'); return null; }
  announce(t('uploading_image'));
  try {
    const blob = await resizeImage(file);
    return await upload(blob);
  } catch {
    toast(t('upload_failed'), 'error');
    return null;
  }
}

// ----- The editor -----
const TOOLS = [
  ['h2', 'heading', 'tb_heading', () => toggleBlock('h2')],
  ['h3', 'heading', 'tb_subheading', () => toggleBlock('h3'), 'small'],
  ['bold', 'bold', 'tb_bold', () => document.execCommand('bold'), '', 'Control+B'],
  ['italic', 'italic', 'tb_italic', () => document.execCommand('italic'), '', 'Control+I'],
  ['quote', 'quote', 'tb_quote', () => toggleBlock('blockquote')],
  ['ul', 'list', 'tb_bullets', () => document.execCommand('insertUnorderedList')],
  ['ol', 'olist', 'tb_numbers', () => document.execCommand('insertOrderedList')],
];

function currentBlock(root) {
  let n = getSelection().anchorNode;
  while (n && n !== root) {
    if (n.nodeType === 1 && /^(P|H2|H3|H4|BLOCKQUOTE|LI|FIGURE)$/.test(n.tagName)) return n;
    n = n.parentNode;
  }
  return null;
}

let activeRoot = null;
function toggleBlock(tag) {
  const block = currentBlock(activeRoot);
  const inside = block && (block.tagName.toLowerCase() === tag || block.closest?.(tag));
  document.execCommand('formatBlock', false, inside ? 'p' : tag);
}

export function createEditor(host, { html = '', label, onChange, upload, placeholder }) {
  host.innerHTML = `
    <div class="toolbar" role="toolbar" aria-label="${esc(t('formatting'))}" aria-controls="ed-body"></div>
    <div id="ed-body" class="editor prose" contenteditable="true" role="textbox" aria-multiline="true"
      aria-label="${esc(label)}" data-placeholder="${esc(placeholder)}" spellcheck="true"></div>
    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden data-file>`;
  const bar = host.querySelector('.toolbar');
  const ed = host.querySelector('.editor');
  const fileInput = host.querySelector('[data-file]');
  ed.innerHTML = sanitizeHtml(html) || '<p><br></p>';
  document.execCommand('defaultParagraphSeparator', false, 'p');

  const btn = (id, ic, key, extra = '', keys = '') =>
    `<button type="button" class="tb ${extra}" data-fmt="${id}" aria-pressed="false" ${keys ? `aria-keyshortcuts="${keys}"` : ''} title="${esc(t(key))}">${icon(ic)}<span class="sr-only">${esc(t(key))}</span></button>`;
  bar.innerHTML = TOOLS.map(([id, ic, key, , extra, keys]) => btn(id, ic, key, extra, keys)).join('')
    + `<span class="tb-sep" aria-hidden="true"></span>`
    + `<button type="button" class="tb" data-fmt="link" aria-keyshortcuts="Control+K" title="${esc(t('tb_link'))}">${icon('link')}<span class="sr-only">${esc(t('tb_link'))}</span></button>`
    + `<button type="button" class="tb" data-fmt="image" title="${esc(t('tb_image'))}">${icon('image')}<span class="sr-only">${esc(t('tb_image'))}</span></button>`
    + `<span class="tb-sep" aria-hidden="true"></span>`;
  bar.append(thaanaToggle());
  attachThaana(ed);

  const markEmpty = () => ed.classList.toggle('is-empty', !ed.textContent.trim() && !ed.querySelector('img'));
  markEmpty();
  const changed = () => { markEmpty(); onChange?.(); };
  let saved = null;
  const keepSelection = () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  const restoreSelection = () => { ed.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };

  function paintState() {
    if (!ed.contains(getSelection().anchorNode)) return;
    const block = currentBlock(ed);
    const tag = block?.tagName;
    const state = {
      h2: tag === 'H2', h3: tag === 'H3', quote: !!block?.closest('blockquote'),
      bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'),
      ul: !!block?.closest('ul'), ol: !!block?.closest('ol'),
    };
    bar.querySelectorAll('[data-fmt]').forEach(b => { if (b.dataset.fmt in state) b.setAttribute('aria-pressed', state[b.dataset.fmt]); });
  }

  async function insertLink() {
    keepSelection();
    const text = saved ? saved.toString() : '';
    const result = await modal({
      title: t('add_link'),
      body: `<label class="field"><span>${esc(t('link_address'))}</span><input id="lk-url" type="url" placeholder="https://" dir="ltr"></label>
        ${text ? '' : `<label class="field"><span>${esc(t('link_text'))}</span><input id="lk-text" dir="auto"></label>`}`,
      actions: [{ label: t('cancel'), value: null }, {
        label: t('add_link'), kind: 'primary',
        validate: dlg => { const ok = /^(https?:\/\/|mailto:)\S+$/i.test(dlg.querySelector('#lk-url').value.trim()); if (!ok) toast(t('link_invalid'), 'error'); return ok; },
        value: dlg => ({ href: dlg.querySelector('#lk-url').value.trim(), text: dlg.querySelector('#lk-text')?.value.trim() }),
      }],
    });
    if (!result) return;
    restoreSelection();
    if (text) document.execCommand('createLink', false, result.href);
    else document.execCommand('insertHTML', false, `<a href="${esc(result.href)}">${esc(result.text || result.href)}</a>&nbsp;`);
    changed();
  }

  async function insertImage(file) {
    keepSelection();
    const src = await uploadPicked(file, upload);
    if (!src) return;
    const details = await askImageDetails(src);
    if (!details) return;
    restoreSelection();
    document.execCommand('insertHTML', false,
      `<figure><img src="${esc(src)}" alt="${esc(details.alt)}">${details.caption ? `<figcaption>${esc(details.caption)}</figcaption>` : ''}</figure><p><br></p>`);
    toast(t('image_added'));
    changed();
  }

  // Tapping a picture in the text opens its description, to add or change it.
  ed.addEventListener('click', async e => {
    const img = e.target.closest('img');
    if (!img || !ed.contains(img)) return;
    const fig = img.closest('figure');
    const cap = fig?.querySelector('figcaption');
    const details = await askImageDetails(img.getAttribute('src'), { caption: !!fig, alt: img.getAttribute('alt') || '', captionText: cap?.textContent || '', saveLabel: t('save') });
    if (!details) return;
    img.setAttribute('alt', details.alt);
    if (fig) {
      if (details.caption) { const c = cap || fig.appendChild(document.createElement('figcaption')); c.textContent = details.caption; } else cap?.remove();
    }
    toast(t('image_described'));
    changed();
  });

  bar.addEventListener('mousedown', e => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });
  bar.addEventListener('click', e => {
    const id = e.target.closest('[data-fmt]')?.dataset.fmt;
    if (!id) return;
    activeRoot = ed;
    if (id === 'link') return insertLink();
    if (id === 'image') { keepSelection(); fileInput.click(); return; }
    ed.focus();
    TOOLS.find(x => x[0] === id)[3]();
    paintState();
    changed();
  });
  // Arrow keys move between toolbar buttons (one tab stop for the whole bar).
  bar.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const items = [...bar.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    const rtl = getComputedStyle(bar).direction === 'rtl';
    let n = i;
    if (e.key === 'Home') n = 0; else if (e.key === 'End') n = items.length - 1;
    else n = (i + ((e.key === 'ArrowRight') !== rtl ? 1 : -1) + items.length) % items.length;
    items.forEach((b, k) => b.tabIndex = k === n ? 0 : -1);
    items[n].focus();
    e.preventDefault();
  });
  [...bar.querySelectorAll('button')].forEach((b, k) => { b.tabIndex = k === 0 ? 0 : -1; });

  fileInput.addEventListener('change', () => { const f = fileInput.files[0]; fileInput.value = ''; if (f) insertImage(f); });

  ed.addEventListener('focus', () => { activeRoot = ed; });
  ed.addEventListener('input', () => { if (!ed.innerHTML.trim()) ed.innerHTML = '<p><br></p>'; changed(); });
  ed.addEventListener('keyup', paintState);
  ed.addEventListener('mouseup', paintState);
  ed.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); insertLink(); }
  });
  ed.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); insertImage(files[0]); return; }
    const htmlData = e.clipboardData?.getData('text/html');
    const text = e.clipboardData?.getData('text/plain') || '';
    e.preventDefault();
    let clean;
    if (looksLikeMarkdown(text)) clean = markdownToHtml(text);
    else if (htmlData) clean = sanitizeHtml(htmlData);
    else clean = text.includes('\n') ? textToHtml(text) : null;
    if (clean) document.execCommand('insertHTML', false, clean);
    else document.execCommand('insertText', false, text);
    changed();
  });
  ed.addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) e.preventDefault(); });
  ed.addEventListener('drop', e => {
    const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); insertImage(f); }
  });

  return {
    el: ed,
    getHTML: () => sanitizeHtml(ed.innerHTML),
    setHTML: value => { ed.innerHTML = sanitizeHtml(value) || '<p><br></p>'; markEmpty(); },
    focus: () => ed.focus(),
    // Pictures in the text that have no description yet.
    undescribed: () => [...ed.querySelectorAll('img')].filter(i => (i.getAttribute('alt') || '').trim().length < 3),
  };
}
