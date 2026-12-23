// Lists of articles: a section, an author, search results and saved articles.
// Every section gets the same polished automatic layout, including ones the
// owner adds later.
import { app, avatar, sectionBySlug, sectionName, setMeta, pick } from '../app.js';
import { autoLayout, grid, emptyState } from './cards.js';
import { esc, icon, debounce, announce, $ } from '../ui.js';
import { t } from '../i18n.js';
import { url } from '../router.js';
import { coverArt } from '../art.js';
import { savedList } from '../reader.js';
import { notFoundView } from './misc.js';
import { linkifyContacts } from '../contact.js';

const PAGE = 12;

function banner({ title, text, color, art, label, photo = '', extra = '' }) {
  return `
  <header class="list-head" style="--c:${esc(color)}">
    <img class="list-art" src="${esc(art)}" alt="">
    <div class="list-head-in">
      ${photo}
      ${label ? `<p class="eyebrow">${esc(label)}</p>` : ''}
      <h1 tabindex="-1">${esc(title)}</h1>
      ${text ? `<p dir="auto" data-contacts>${esc(text)}</p>` : ''}
      ${extra}
    </div>
  </header>`;
}

// Shows the first page with the automatic layout, then "Show more" adds pages.
async function pagedList(main, query, emptyTitle, emptyText) {
  const box = $('[data-list]', main);
  const first = await app.store.listPosts({ ...query, limit: PAGE, offset: 0 });
  if (!first.items.length) { box.innerHTML = emptyState(emptyTitle, emptyText); return; }
  box.innerHTML = `<p class="count-line">${esc(t('n_articles', { n: first.total }))}</p>${autoLayout(first.items, 2)}<div data-more></div>`;
  let offset = first.items.length;
  const moreBox = $('[data-more]', box);
  const paintMore = () => {
    moreBox.innerHTML = offset < first.total ? `<div class="more-row"><button type="button" class="btn">${icon('down')}<span>${esc(t('show_more'))}</span></button></div>` : '';
    const btn = moreBox.querySelector('button');
    if (!btn) return;
    btn.onclick = async () => {
      btn.disabled = true;
      const next = await app.store.listPosts({ ...query, limit: PAGE, offset });
      const holder = document.createElement('div');
      holder.innerHTML = grid(next.items, 'medium', { headingLevel: 2 });
      moreBox.before(holder);
      offset += next.items.length;
      announce(t('loaded_more', { n: next.items.length }));
      holder.querySelector('a')?.focus();
      paintMore();
    };
  };
  paintMore();
}

export async function sectionView(main, { slug }) {
  const s = sectionBySlug(slug);
  if (!s) return notFoundView(main);
  setMeta(sectionName(s), pick(s, 'description'));
  main.innerHTML = banner({ title: sectionName(s), text: pick(s, 'description'), color: s.color, art: coverArt(s.slug + s.name_en, s.color), label: t('section') })
    + '<div class="band" data-list></div>';
  linkifyContacts(main.querySelector('[data-contacts]'));
  await pagedList(main, { section_id: s.id }, t('section_empty'), t('section_empty_text'));
}

export async function authorView(main, { id }) {
  const { items, total } = await app.store.listPosts({ author_id: id, limit: 1 });
  const author = items[0]?.author;
  if (!author) return notFoundView(main);
  setMeta(author.display_name, author.bio);
  const photo = avatar(author, 'hero-photo', author.avatar_url ? t('photo_of', { name: author.display_name }) : '');
  main.innerHTML = banner({ title: author.display_name, text: author.bio, color: '#0b4a5e', art: coverArt(author.id, '#0b4a5e'), label: [author.title || t('writer'), t('n_articles', { n: total })].join(' · '), photo,
    extra: author.location || author.website ? `<p class="profile-facts">${author.location ? `<span dir="auto">${esc(author.location)}</span>` : ''}${author.website ? `<a href="${esc(author.website)}" target="_blank" rel="noopener noreferrer" dir="ltr">${icon('link')}<span>${esc(author.website.replace(/^https:\/\//, '').replace(/\/$/, ''))}</span></a>` : ''}</p>` : '' })
    + '<div class="band" data-list></div>';
  await pagedList(main, { author_id: id }, t('section_empty'), '');
}

export async function searchView(main, _params, query) {
  const q = query.get('q') || '';
  setMeta(t('search'));
  main.innerHTML = `
  <div class="band search-page">
    <h1 tabindex="-1">${esc(t('search'))}</h1>
    <form class="search-big" role="search">
      <label for="sp-q" class="sr-only">${esc(t('search_label'))}</label>
      ${icon('search')}
      <input id="sp-q" type="search" value="${esc(q)}" placeholder="${esc(t('search_placeholder'))}" autocomplete="off" dir="auto">
    </form>
    <div data-list></div>
  </div>`;
  const input = $('#sp-q', main);
  const run = async value => {
    const box = $('[data-list]', main);
    if (!value.trim()) { box.innerHTML = `<p class="hint">${esc(t('search_hint'))}</p>`; return; }
    const { items, total } = await app.store.listPosts({ q: value, limit: 30 });
    box.innerHTML = items.length
      ? `<p class="count-line" role="status">${esc(t('n_results', { n: total, q: value }))}</p>${grid(items, 'medium', { headingLevel: 2 })}`
      : emptyState(t('no_results'), t('no_results_text', { q: value }));
    announce(items.length ? t('n_results', { n: total, q: value }) : t('no_results'));
  };
  input.addEventListener('input', debounce(() => run(input.value), 250));
  $('form', main).addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  await run(q);
}

export async function savedView(main) {
  setMeta(t('saved_articles'));
  const list = savedList();
  main.innerHTML = banner({ title: t('saved_articles'), text: t('saved_intro'), color: '#0b4a5e', art: coverArt('saved', '#0b4a5e') })
    + `<div class="band">${list.length ? `<p class="count-line">${esc(t('n_articles', { n: list.length }))}</p>${grid(list, 'medium', { headingLevel: 2 })}`
      : emptyState(t('nothing_saved'), t('nothing_saved_text'), `<a class="btn primary" href="${url('/')}">${esc(t('browse_articles'))}</a>`)}</div>`;
}
