// Phone numbers and email addresses become tap-to-call and tap-to-email
// links: the site's contact details, and any written inside articles, pages
// and profiles. Only the page shown changes; the stored text stays as written.
import { esc, icon } from './ui.js';
import { t } from './i18n.js';

// +960 numbers, Maldivian 7-digit numbers (starting 3, 4, 6, 7 or 9) and other
// international numbers written with +. Separators: space, dash or dot.
const PHONE = /(?:\+960[\s.-]?\d{3}[\s.-]?\d{4}|\+(?!960)\d{1,3}(?:[\s.-]?\(?\d{1,4}\)?){2,5}|(?<![\d+])[34679]\d{2}[\s-]?\d{4})(?![\d])/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// Words that mean the number is money, not a phone number.
const MONEY_BEFORE = /(?:mvr|rf|rs|usd|\$|€|£|ރ\.?|ރުފިޔާ|price|cost|amount)\s*[:.]?\s*$/i;

const digits = s => s.replace(/[^\d+]/g, '');

// The tel: address: local 7-digit numbers get the Maldives code.
export function telHref(number) {
  const d = digits(number);
  return 'tel:' + (d.startsWith('+') ? d : /^[34679]\d{6}$/.test(d) ? '+960' + d : d);
}

export function isPhone(text) {
  const d = digits(text);
  const n = d.replace('+', '').length;
  return n >= 7 && n <= 15;
}

export const phoneLink = (number, cls = '') =>
  `<a class="tel-link ${cls}" href="${esc(telHref(number))}" dir="ltr" aria-label="${esc(t('call_number', { n: number }))}">${icon('phone')}<span>${esc(number)}</span></a>`;
export const mailLink = (email, cls = '') =>
  `<a class="mail-link ${cls}" href="mailto:${esc(email)}" dir="ltr" aria-label="${esc(t('email_address', { e: email }))}">${icon('mail')}<span>${esc(email)}</span></a>`;

// Finds phone numbers and emails in one piece of text: [{ start, end, kind }].
export function findContacts(text) {
  const hits = [];
  for (const m of text.matchAll(EMAIL)) hits.push({ start: m.index, end: m.index + m[0].length, kind: 'mail' });
  for (const m of text.matchAll(PHONE)) {
    const start = m.index, end = start + m[0].length;
    if (hits.some(h => start < h.end && end > h.start)) continue; // inside an email
    const before = text.slice(Math.max(0, start - 12), start);
    const after = text.slice(end, end + 2);
    if (!isPhone(m[0]) || MONEY_BEFORE.test(before) || /[.,]\d|^\s*%/.test(after) || /[\d.,/:]$/.test(before)) continue;
    hits.push({ start, end, kind: 'tel' });
  }
  return hits.sort((a, b) => a.start - b.start);
}

// Turns numbers and emails inside an element into links, skipping existing
// links, code and form fields.
export function linkifyContacts(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.parentElement.closest('a, code, pre, button, textarea, input, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue;
    const hits = findContacts(text);
    if (!hits.length) continue;
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const h of hits) {
      frag.append(text.slice(at, h.start));
      const value = text.slice(h.start, h.end);
      const tpl = document.createElement('template');
      tpl.innerHTML = h.kind === 'tel' ? phoneLink(value, 'inline') : mailLink(value, 'inline');
      frag.append(tpl.content);
      at = h.end;
    }
    frag.append(text.slice(at));
    node.replaceWith(frag);
  }
}
