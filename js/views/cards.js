// Article cards used across the site. Each card has a single link (the
// title) that covers the whole card, so screen readers hear one clear link
// and sighted visitors can click anywhere on it.
import { esc, postedHtml } from '../ui.js';
import { t } from '../i18n.js';
import { url } from '../router.js';
import { avatar, sectionById, sectionChip, coverOf, nameOf } from '../app.js';

const dirOf = p => (p.lang === 'dv' ? 'rtl' : 'ltr');

export function meta(p, { author = true } = {}) {
  const bits = [];
  if (author && p.author) bits.push(`<a class="by-link" href="${url('/author/' + p.author.id)}">${avatar(p.author, 'xs')}<span>${esc(nameOf(p.author))}</span></a>`);
  if (p.published_at) bits.push(postedHtml(p.published_at));
  bits.push(`<span>${esc(t('min_read', { n: p.reading_minutes || 1 }))}</span>`);
  return `<p class="meta">${bits.join('<span class="dot" aria-hidden="true">·</span>')}</p>`;
}

export function card(p, size = 'medium', { headingLevel = 3, showSection = true, showExcerpt } = {}) {
  const s = sectionById(p.section_id);
  const h = `h${headingLevel}`;
  const excerpt = showExcerpt ?? size !== 'small';
  const img = size === 'mini' ? '' : `<div class="card-img"><img src="${esc(coverOf(p))}" alt="${esc(p.cover_alt || '')}" loading="lazy" decoding="async"></div>`;
  return `
  <article class="card card-${size}" style="--c:${esc(s?.color || 'var(--brand)')}">
    ${img}
    <div class="card-body">
      ${showSection && s ? sectionChip(s) : ''}
      ${p.is_breaking ? `<span class="badge-live">${esc(t('breaking'))}</span>` : ''}
      <${h} class="card-title" lang="${p.lang}" dir="${dirOf(p)}"><a href="${url('/article/' + p.slug)}" class="stretch">${esc(p.title)}</a></${h}>
      ${excerpt && p.excerpt ? `<p class="card-excerpt" lang="${p.lang}" dir="${dirOf(p)}">${esc(p.excerpt)}</p>` : ''}
      ${meta(p, { author: size !== 'mini' })}
    </div>
  </article>`;
}

export function grid(posts, size = 'medium', opts) {
  return `<div class="grid grid-${size}">${posts.map(p => card(p, size, opts)).join('')}</div>`;
}

// Automatic layout for a section or page of results: one big story, then
// the rest in a neat grid, whatever the number of articles.
export function autoLayout(posts, headingLevel = 3) {
  if (!posts.length) return '';
  if (posts.length === 1) return `<div class="lay-one">${card(posts[0], 'wide', { headingLevel })}</div>`;
  if (posts.length < 4) return grid(posts, 'medium', { headingLevel });
  const [lead, ...rest] = posts;
  return `<div class="lay-lead">${card(lead, 'large', { headingLevel })}<div class="lay-side">${rest.slice(0, 3).map(p => card(p, 'small', { headingLevel })).join('')}</div></div>`
    + (rest.length > 3 ? grid(rest.slice(3), 'medium', { headingLevel }) : '');
}

export function emptyState(title, text, action = '') {
  return `<div class="empty"><div class="empty-art" aria-hidden="true"></div><h2>${esc(title)}</h2><p>${esc(text)}</p>${action}</div>`;
}
