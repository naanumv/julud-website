// Keeps article HTML safe: only known-good tags and attributes survive,
// links must be web or mail links, images must be web, uploaded or inline
// pictures. Also turns Markdown (as AI tools often produce) into clean HTML.
import { esc, langOf } from './ui.js';

const KEEP = new Set(['P', 'BR', 'H2', 'H3', 'H4', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'A',
  'FIGURE', 'FIGCAPTION', 'IMG', 'HR', 'CODE', 'PRE', 'MARK', 'SUB', 'SUP', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'SPAN']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA',
  'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH', 'LINK', 'META', 'HEAD', 'TITLE', 'VIDEO', 'AUDIO', 'CANVAS']);
const RENAME = { H1: 'H2', H5: 'H4', H6: 'H4', DIV: 'P', SECTION: 'P', ARTICLE: 'P' };
const ATTRS = { A: ['href', 'title'], IMG: ['src', 'alt', 'width', 'height'], TD: ['colspan', 'rowspan'], TH: ['colspan', 'rowspan', 'scope'] };
const SAFE_HREF = /^(https?:|mailto:|tel:|\/)/i;
const SAFE_SRC = /^(https:|blob:|data:image\/(png|jpe?g|webp|gif);base64,)/i;
const BLOCKS = 'p,div,section,article,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,figure,table,pre,hr';
const BLOCK_TAGS = new Set(['P', 'H2', 'H3', 'H4', 'UL', 'OL', 'BLOCKQUOTE', 'FIGURE', 'TABLE', 'PRE', 'HR']);

export function sanitizeHtml(dirty) {
  const doc = new DOMParser().parseFromString(`<body>${dirty || ''}</body>`, 'text/html');
  clean(doc.body, doc);
  paragraphs(doc.body, doc);
  // Remove empty paragraphs left behind by pasted layouts.
  doc.body.querySelectorAll('p').forEach(p => { if (!p.textContent.trim() && !p.querySelector('img')) p.remove(); });
  return doc.body.innerHTML.trim();
}

// Screen readers move paragraph by paragraph, so every paragraph must be its
// own <p>: loose text is wrapped, and every line break inside a paragraph
// (<br>, as some phone keyboards type for Enter) starts a new paragraph.
function paragraphs(body, doc) {
  let run = [];
  const flush = before => {
    if (run.some(n => n.nodeType === Node.ELEMENT_NODE || n.textContent.trim())) {
      const p = doc.createElement('p');
      before ? before.before(p) : body.append(p);
      p.append(...run);
    } else run.forEach(n => n.remove());
    run = [];
  };
  [...body.childNodes].forEach(n => {
    if (n.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has(n.tagName)) flush(n); else run.push(n);
  });
  flush(null);
  body.querySelectorAll('p').forEach(p => {
    if (!p.querySelector(':scope > br')) return;
    p.innerHTML.split(/<br>/).forEach(part => {
      const q = doc.createElement('p');
      q.innerHTML = part;
      for (const attr of p.attributes) q.setAttribute(attr.name, attr.value);
      p.before(q);
    });
    p.remove();
  });
}

function clean(node, doc) {
  [...node.childNodes].forEach(child => {
    if (child.nodeType === Node.COMMENT_NODE) { child.remove(); return; }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    let el = child;
    if (DROP.has(el.tagName)) { el.remove(); return; }
    // A wrapper that holds whole paragraphs (as Google Docs and Word paste do)
    // is removed, so its paragraphs stay separate paragraphs.
    if (!/^H[1-6]$/.test(el.tagName) && !['UL', 'OL', 'LI', 'BLOCKQUOTE', 'FIGURE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH'].includes(el.tagName) && el.querySelector(BLOCKS)) {
      clean(el, doc);
      el.replaceWith(...el.childNodes);
      return;
    }
    // Google Docs marks bold and italic with styles; keep them as real emphasis.
    if (el.tagName === 'SPAN') {
      const style = el.getAttribute('style') || '';
      const tag = /font-weight:\s*(bold|[6-9]00)/i.test(style) ? 'STRONG' : /font-style:\s*italic/i.test(style) ? 'EM' : '';
      if (tag) { const r = doc.createElement(tag); r.append(...el.childNodes); el.replaceWith(r); el = r; }
    }
    if (RENAME[el.tagName]) {
      const renamed = doc.createElement(RENAME[el.tagName]);
      renamed.append(...el.childNodes);
      el.replaceWith(renamed);
      el = renamed;
    }
    if (!KEEP.has(el.tagName)) {
      clean(el, doc);
      el.replaceWith(...el.childNodes);
      return;
    }
    const allowed = ATTRS[el.tagName] || [];
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      if (name === 'dir' && ['rtl', 'ltr', 'auto'].includes(attr.value)) return;
      if (name === 'lang' && /^[a-z]{2}$/i.test(attr.value)) return;
      if (!allowed.includes(name)) el.removeAttribute(attr.name);
    });
    if (el.tagName === 'A') {
      if (!SAFE_HREF.test(el.getAttribute('href') || '')) el.removeAttribute('href');
      else if (/^https?:/i.test(el.getAttribute('href'))) el.setAttribute('rel', 'noopener noreferrer');
    }
    if (el.tagName === 'IMG') {
      if (!SAFE_SRC.test(el.getAttribute('src') || '')) { el.remove(); return; }
      el.setAttribute('loading', 'lazy');
      el.setAttribute('decoding', 'async');
      if (!el.hasAttribute('alt')) el.setAttribute('alt', '');
    }
    if (el.tagName === 'SPAN' && !el.attributes.length) { clean(el, doc); el.replaceWith(...el.childNodes); return; }
    clean(el, doc);
  });
}

// Mark each block with its own language and direction, so mixed English and
// Dhivehi text reads correctly and screen readers pick the right voice.
export function markBlockLanguage(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  doc.body.querySelectorAll('p,h2,h3,h4,li,blockquote,figcaption,td,th').forEach(el => {
    if (el.closest('[lang]') && el.closest('[lang]') !== el) return;
    const l = langOf(el.textContent);
    el.setAttribute('lang', l);
    el.setAttribute('dir', l === 'dv' ? 'rtl' : 'ltr');
  });
  return doc.body.innerHTML;
}

// ----- Markdown -> HTML (for text pasted from AI tools and notes apps) -----
export function looksLikeMarkdown(text) {
  return /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s)|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)/.test(text);
}

function inline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a || b}</strong>`)
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => (SAFE_HREF.test(href.replace(/&amp;/g, '&')) ? `<a href="${href}">${label}</a>` : label));
}

export function markdownToHtml(md) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null;
  const flushPara = () => { if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`); para = []; };
  const flushList = () => { if (list) out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/))) {
      flushPara(); flushList();
      const level = Math.min(4, Math.max(2, m[1].length + (m[1].length === 1 ? 1 : 0)));
      out.push(`<h${level}>${inline(m[2].replace(/\s#+$/, ''))}</h${level}>`);
    } else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flushPara(); flushList(); out.push('<hr>');
    } else if ((m = line.match(/^\s*[-*+•]\s+(.*)$/))) {
      flushPara();
      if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
      list.items.push(m[1]);
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara();
      if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
      list.items.push(m[1]);
    } else if ((m = line.match(/^\s*>\s?(.*)$/))) {
      flushPara(); flushList(); out.push(`<blockquote><p>${inline(m[1])}</p></blockquote>`);
    } else {
      // Each line is its own paragraph, so screen readers can move line by line.
      flushList(); para.push(line.trim()); flushPara();
    }
  }
  flushPara(); flushList();
  return out.join('').replace(/<\/blockquote><blockquote>/g, '');
}

// Plain text without Markdown (notes, WhatsApp, emails): every line becomes
// its own paragraph.
export function textToHtml(text) {
  return String(text).replace(/\r\n?/g, '\n').split(/\n+/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${esc(p)}</p>`).join('');
}
