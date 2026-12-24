// Turns what a writer sent to the Telegram bot into an article: the first
// line is the title, every other line its own paragraph. A first line that
// is too long to be a title stays in the text, and the title is made from it. Parts that Telegram
// split from one long text are joined back in order. Same rules as the site.
import { langOf, slugify, readingMinutes, makeExcerpt, titleFrom } from '../../js/text.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PHOTO_LINE = /^(photo|ފޮޓޯ)\s*[:：]\s*(.+)$/i;
const SECTION_PREFIX = /^([^:：]{2,40})[:：]\s*(.+)$/;
const HAS_WORDS = /[\p{L}\p{N}]/u;
const ENDS_BLOCK = /[.!?؟:;"”'’»)\]…]$/;

// Joins the text parts in the order they were sent. Telegram cuts a long
// text at a space or a line break; when a part does not end a sentence, the
// next part carries on the same paragraph.
export function joinParts(parts) {
  return [...parts].sort((a, b) => a.id - b.id).reduce((all, p) => {
    const text = String(p.text || '').trim();
    if (!text) return all;
    if (!all) return text;
    return all + (ENDS_BLOCK.test(all) ? '\n' : ' ') + text;
  }, '');
}

const norm = s => String(s).trim().toLowerCase();

export function buildArticle(parts, sections) {
  const ordered = [...parts].sort((a, b) => a.id - b.id);
  let coverAlt = '';
  const lines = joinParts(ordered).split('\n').map(l => l.trim()).filter(l => {
    const m = l.match(PHOTO_LINE);
    if (m && !coverAlt) { coverAlt = m[2].trim().slice(0, 300); return false; }
    return l !== '';
  });
  // Lines with no letters or numbers at the start (". .", "…", "***") are not
  // a title: the first line with words is.
  while (lines.length && !HAS_WORDS.test(lines[0])) lines.shift();
  let title = lines.shift() || '';
  const sorted = [...sections].sort((a, b) => a.position - b.position);
  let section = null;
  const prefix = title.match(SECTION_PREFIX);
  if (prefix) {
    section = sorted.find(s => [s.name_en, s.name_dv].some(n => n && norm(n) === norm(prefix[1])));
    if (section) title = prefix[2].trim();
  }
  section ||= sorted.find(s => s.slug === 'general-knowledge') || sorted[0] || null;
  // A first line too long for a title is the article's opening: it stays in
  // the text, whole, and the title is made from its first sentence.
  const made = titleFrom(title);
  if (made.long) lines.unshift(title);
  title = made.title;
  const bodyText = lines.join('\n\n');
  const photo = ordered.find(p => p.photo);
  return {
    title,
    title_made: made.long,
    section,
    slug: slugify(title || 'draft'),
    body: lines.map(l => `<p>${esc(l)}</p>`).join(''),
    body_text: bodyText,
    excerpt: makeExcerpt(bodyText),
    lang: langOf(title + ' ' + bodyText),
    words: bodyText.split(/\s+/).filter(Boolean).length,
    reading_minutes: readingMinutes(bodyText),
    is_breaking: section?.slug === 'breaking-news',
    photo: photo?.photo || null,
    cover_alt: photo ? coverAlt : '',
  };
}
