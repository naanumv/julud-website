// Plain-text helpers shared by the site and its server functions: language
// detection, Thaana transliteration, slugs, reading time and summaries.
// No browser features here, so Netlify functions can import it too.

const THAANA = /[\u0780-\u07BF]/g;
const LATIN = /[A-Za-z]/g;

export function langOf(text) {
  const th = (String(text).match(THAANA) || []).length;
  const la = (String(text).match(LATIN) || []).length;
  return th > 0 && th >= la ? 'dv' : 'en';
}

const CONS = ['h', 'sh', 'n', 'r', 'b', 'lh', 'k', '', 'v', 'm', 'f', 'dh', 'th', 'l', 'g', 'gn', 's', 'd', 'z', 't', 'y', 'p', 'j', 'ch',
  'th', 'h', 'kh', 'dh', 'z', 'sh', 's', 'dh', 't', 'z', '', 'gh', 'q', 'w'];
const VOWELS = ['a', 'aa', 'i', 'ee', 'u', 'oo', 'e', 'ey', 'o', 'oa', '', ''];

function romanize(text) {
  return [...String(text)].map(ch => {
    const c = ch.codePointAt(0);
    if (c >= 0x0780 && c <= 0x07A5) return CONS[c - 0x0780];
    if (c >= 0x07A6 && c <= 0x07B1) return VOWELS[c - 0x07A6];
    return ch;
  }).join('');
}

export function slugify(text) {
  return romanize(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'post';
}

export function readingMinutes(text) {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

// The summary to show at the top of an article, or '' when it only repeats
// the article's own opening (as a summary made from the first lines does),
// so readers and screen readers never hear the start twice. Cards, lists and
// sharing keep using the summary as it is.
export function leadSummary(excerpt, bodyText) {
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const summary = norm(excerpt).replace(/…$/, '').trim();
  return summary && !norm(bodyText).startsWith(summary) ? norm(excerpt) : '';
}

export function makeExcerpt(text, max = 180) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

