// Starts the site: picks the data store, draws the header, news ticker and
// footer, wires the routes, search, shortcuts and language switch.
import { SUPABASE_URL } from './config.js';
import { app, reloadStructure, session, profile, avatar, sectionName, pageTitle, pick, siteName, isStaff } from './app.js';
import { t, lang, setLang } from './i18n.js';
import { route, setRouting, current, url, go, interceptLinks } from './router.js';
import { phoneLink, mailLink } from './contact.js';
import { mountPushControl } from './push.js';
import { startInstall, setupInstall, install, refresh as refreshInstall } from './install.js';
import { esc, icon, $, $$, announce, modal, debounce, fmtDate, local, toast, labelChoices } from './ui.js';
import { applyPrefs, openReadingSettings, stopListening, stopTracking } from './reader.js';
import { homeView } from './views/home.js';
import { articleView } from './views/article.js';
import { sectionView, authorView, searchView, savedView } from './views/listing.js';
import { pageView, loginView, notFoundView } from './views/misc.js';
import { studioView } from './studio/studio.js';

const main = document.getElementById('main');
let firstRender = true;

// ---------- Routes ----------
route('/', homeView);
route('/article/:slug', articleView);
route('/section/:slug', sectionView);
route('/author/:id', authorView);
route('/page/:slug', pageView);
route('/search', searchView);
route('/saved', savedView);
route('/login', loginView);
// Other ways people may type the sign-in address.
for (const alias of ['/signin', '/sign-in', '/log-in', '/admin']) route(alias, loginView);
route('/studio', studioView);
route('/studio/:tab', studioView);
route('/studio/:tab/:id', studioView);

async function render(r) {
  // Remember where the visitor was, so a form can take them back there.
  if (app.currentPath !== r.path) [app.previousPath, app.currentPath] = [app.currentPath, r.path];
  stopListening();
  stopTracking();
  app.articleActions = null;
  main.setAttribute('aria-busy', 'true');
  try {
    if (r.view) await r.view(main, r.params, r.query);
    else notFoundView(main);
  } catch (e) {
    console.error(e);
    // Without internet: a calm note and the way to what is kept on this device.
    main.innerHTML = navigator.onLine === false
      ? `<div class="band center-page offline-page"><span class="offline-art" aria-hidden="true">${icon('cloud')}</span><h1 tabindex="-1">${esc(t('offline_title'))}</h1><p>${esc(t('offline_text'))}</p>
        <div class="row-btns"><a class="btn primary" href="${url('/saved')}">${icon('bookmark')}<span>${esc(t('saved_articles'))}</span></a>
        <button type="button" class="btn ghost" data-tool="reload">${esc(t('try_again'))}</button></div></div>`
      : `<div class="band center-page"><h1 tabindex="-1">${esc(t('something_wrong'))}</h1><p>${esc(t('try_again_text'))}</p>
      <button type="button" class="btn primary" data-tool="reload">${esc(t('try_again'))}</button></div>`;
  }
  main.removeAttribute('aria-busy');
  markCurrentNav(r.path);
  // The sign-in page and the Studio are private: keep them out of search engines.
  $('meta[name="robots"]')?.remove();
  if (r.view === loginView || /^\/studio/.test(r.path)) document.head.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex, nofollow">');
  if (!firstRender) {
    scrollTo({ top: 0 });
    const h1 = main.querySelector('h1');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    // A message carried over from the page before (such as "Your profile is
    // saved") is read out first, together with the new page's name.
    const flash = app.flash ? app.flash + ' ' : '';
    app.flash = '';
    announce(flash + t('page_loaded', { title: document.title }));
  }
  firstRender = false;
}

// ---------- Header, ticker, footer ----------
const builtInLogo = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="13" fill="var(--brand)"/><circle cx="24" cy="18" r="7.5" fill="var(--sun)"/><path d="M5 31c4.5-3.5 8.5-3.5 13 0s8.5 3.5 13 0 8.5-3.5 12 0v11H5z" fill="#fff" opacity=".95"/><path d="M5 37c4.5-3.5 8.5-3.5 13 0s8.5 3.5 13 0 8.5-3.5 12 0" fill="none" stroke="var(--brand)" stroke-width="2.2"/></svg>`;

// The owner's own logo once it is uploaded and described, otherwise the
// built-in sun and waves. The site name is always written beside it.
const logo = () => (app.settings.logo_url && app.settings.logo_alt?.trim() ? `<img class="logo" src="${esc(app.settings.logo_url)}" alt="">` : builtInLogo);

// A header button: icon always, its words shown on wider screens (and always read out).
const toolBtn = (tool, ic, label, extra = '') =>
  `<button type="button" class="tool" data-tool="${tool}" ${extra}>${icon(ic)}<span class="tool-label">${label}</span></button>`;

function renderHeader() {
  const s = session();
  const menuSections = app.sections.filter(x => x.in_menu);
  const menuPages = app.pages.filter(p => p.in_menu);
  const other = lang() === 'en' ? 'dv' : 'en';
  const tagline = pick(app.settings, 'tagline');
  $('#site-header').innerHTML = `
  <div class="masthead">
    <div class="mast-in">
      <div class="brand-block">
        <a class="brand" href="${url('/')}" aria-label="${esc(siteName())}, ${esc(t('home'))}">${logo()}<span class="brand-name">${esc(siteName())}</span></a>
        ${tagline ? `<p class="tagline">${esc(tagline)}</p>` : ''}
      </div>
      <div class="tools">
        ${toolBtn('search', 'search', esc(t('search')), 'aria-keyshortcuts="/"')}
        ${toolBtn('reading', 'type', esc(t('reading_settings')), 'aria-keyshortcuts="R"')}
        <button type="button" class="tool lang-btn" data-tool="lang" lang="${other}" aria-keyshortcuts="L">${icon('globe')}<span>${other === 'dv' ? 'ދިވެހި' : 'English'}</span></button>
        ${s ? `<a class="tool account" href="${url('/studio')}" data-path="/studio">${avatar(profile(), 'sm')}<span class="tool-label">${esc(t('studio'))}</span></a>` : ''}
      </div>
    </div>
  </div>
  <div class="navbar">
    <nav class="mainnav" aria-label="${esc(t('main_menu'))}">
      <ul class="scroll">
        <li><a href="${url('/')}" data-path="/">${icon('home')}<span>${esc(t('home'))}</span></a></li>
        ${menuSections.map(x => `<li><a href="${url('/section/' + x.slug)}" data-path="/section/${esc(x.slug)}" style="--c:${esc(x.color)}">${esc(sectionName(x))}</a></li>`).join('')}
        ${menuPages.map(p => `<li><a href="${url('/page/' + p.slug)}" data-path="/page/${esc(p.slug)}">${esc(pageTitle(p))}</a></li>`).join('')}
        <li data-install-item hidden><button type="button" class="nav-install" data-install>${icon('download')}<span>${esc(t('install_app', { name: siteName() }))}</span></button></li>
      </ul>
    </nav>
  </div>`;
  refreshInstall();
}

let tickerPaused = local.get('ticker-paused', false);
async function renderTicker() {
  const box = $('#ticker');
  const since = new Date(Date.now() - 72 * 36e5).toISOString();
  const { items } = await app.store.listPosts({ breaking: true, since, limit: 8 });
  if (!items.length) { box.innerHTML = ''; return; }
  const links = items.map(p => `<li lang="${p.lang}" dir="${p.lang === 'dv' ? 'rtl' : 'ltr'}"><a href="${url('/article/' + p.slug)}">${esc(p.title)}</a></li>`).join('');
  box.innerHTML = `
  <section class="ticker ${tickerPaused ? 'paused' : ''}" aria-label="${esc(t('ticker_label'))}">
    <h2 id="tk-label" class="tk-label">${icon('flame')}<span>${esc(t('breaking'))}</span></h2>
    <div class="tk-window"><ul class="tk-track">${links}</ul><ul class="tk-track" aria-hidden="true">${links.replace(/<a /g, '<a tabindex="-1" ')}</ul></div>
    <button type="button" class="tk-btn" aria-pressed="${tickerPaused}" aria-label="${esc(t(tickerPaused ? 'play_ticker' : 'pause_ticker'))}">${icon(tickerPaused ? 'play' : 'pause')}</button>
  </section>`;
  box.querySelector('.tk-btn').onclick = () => {
    tickerPaused = !tickerPaused;
    local.set('ticker-paused', tickerPaused);
    renderTicker();
    announce(t(tickerPaused ? 'ticker_paused' : 'ticker_playing'));
  };
}

function renderFooter() {
  const soc = app.settings.social || {};
  const socials = [['facebook', 'Facebook'], ['x', 'X'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['telegram', 'Telegram'], ['whatsapp', 'WhatsApp'], ['tiktok', 'TikTok']]
    .filter(([k]) => /^https:\/\//.test(soc[k] || ''));
  const footPages = app.pages.filter(p => p.in_footer);
  $('#site-footer').innerHTML = `
  <div class="foot-in">
    <div class="foot-brand">
      <a class="brand" href="${url('/')}">${logo()}<span class="brand-name">${esc(siteName())}</span></a>
      ${pick(app.settings, 'about') ? `<p>${esc(pick(app.settings, 'about'))}</p>` : ''}
      ${app.settings.contact_phone || app.settings.contact_email ? `<p class="contact-links">${app.settings.contact_phone ? phoneLink(app.settings.contact_phone) : ''}${app.settings.contact_email ? mailLink(app.settings.contact_email) : ''}</p>` : ''}
      ${socials.length ? `<ul class="socials" aria-label="${esc(t('follow'))}">${socials.map(([k, label]) => `<li><a href="${esc(soc[k])}" target="_blank" rel="noopener noreferrer" aria-label="${label}">${icon(k === 'x' ? 'xsocial' : k)}</a></li>`).join('')}</ul>` : ''}
    </div>
    <nav aria-labelledby="f-sec"><h2 id="f-sec">${esc(t('sections'))}</h2><ul>
      ${app.sections.map(x => `<li><a href="${url('/section/' + x.slug)}"><span class="sw" style="--c:${esc(x.color)}" aria-hidden="true"></span>${esc(sectionName(x))}</a></li>`).join('')}
    </ul></nav>
    <nav aria-labelledby="f-more"><h2 id="f-more">${esc(t('more'))}</h2><ul>
      ${footPages.map(p => `<li><a href="${url('/page/' + p.slug)}">${esc(pageTitle(p))}</a></li>`).join('')}
      <li><a href="${url('/saved')}">${esc(t('saved_articles'))}</a></li>
      <li><a href="${url('/search')}">${esc(t('search'))}</a></li>
      ${app.store.mode === 'live' ? `<li><a href="/rss.xml">${esc(t('rss_feed'))}</a></li>` : ''}
    </ul></nav>
    <div class="foot-tools">
      <h2>${esc(t('your_reading'))}</h2>
      <button type="button" class="btn ghost" data-tool="reading">${icon('type')}<span>${esc(t('reading_settings'))}</span></button>
      <button type="button" class="btn ghost" data-tool="lang" lang="${lang() === 'en' ? 'dv' : 'en'}">${icon('globe')}<span>${lang() === 'en' ? 'ދިވެހި' : 'English'}</span></button>
      <button type="button" class="btn ghost" data-tool="keys">${icon('keyboard')}<span>${esc(t('shortcuts'))}</span></button>
      <div class="push-control" data-push-control></div>
    </div>
  </div>
  <div class="foot-bottom">
    <p>© ${new Date().getFullYear()} ${esc(siteName())}. ${esc(t('rights'))}</p>
    <button type="button" class="linkish" data-tool="top">${icon('up')}<span>${esc(t('back_to_top'))}</span></button>
  </div>`;
  mountPushControl($('[data-push-control]'));
}

function renderChrome() {
  renderHeader();
  renderFooter();
  renderTicker().catch(() => {});
  $('.skip').textContent = t('skip_to_content');
  if (app.store.mode === 'demo') {
    $('#demo-bar')?.remove();
    const bar = document.createElement('div');
    bar.id = 'demo-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', t('preview_mode'));
    bar.className = 'demo-bar';
    bar.innerHTML = `<p>${icon('eye')}<span>${esc(t('preview_banner'))}</span></p><a class="linkish" href="${url('/login')}">${esc(t('try_studio'))}</a><button type="button" class="linkish" data-tool="reset">${esc(t('reset_preview'))}</button>`;
    document.body.prepend(bar);
  }
}

function markCurrentNav(path) {
  $$('[data-path]').forEach(a => {
    const p = a.dataset.path;
    const on = p === '/' ? path === '/' : path === p || path.startsWith(p + '/');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// ---------- Language ----------
function applyLang() {
  const l = lang();
  document.documentElement.lang = l;
  document.documentElement.dir = l === 'dv' ? 'rtl' : 'ltr';
}

async function switchLang() {
  setLang(lang() === 'en' ? 'dv' : 'en');
  local.set('lang', lang());
  applyLang();
  renderChrome();
  firstRender = true;
  await render(current());
  $('.lang-btn')?.focus();
  announce(t('language_changed'));
}

// ---------- Instant search ----------
function openSearch() {
  modal({
    title: t('search'), wide: true,
    body: `
      <form class="search-big" role="search">
        <label for="qs" class="sr-only">${esc(t('search_label'))}</label>
        ${icon('search')}
        <input id="qs" type="search" placeholder="${esc(t('search_placeholder'))}" autocomplete="off" dir="auto">
      </form>
      <p class="sr-only" role="status" data-status></p>
      <ul class="quick-results" data-results></ul>
      <p class="hint">${esc(t('search_tip'))}</p>`,
    onOpen(dlg) {
      const input = $('#qs', dlg);
      const out = $('[data-results]', dlg);
      const status = $('[data-status]', dlg);
      const run = debounce(async () => {
        const q = input.value.trim();
        if (!q) { out.innerHTML = ''; status.textContent = ''; return; }
        const { items, total } = await app.store.listPosts({ q, limit: 8 });
        out.innerHTML = items.map(p => `<li><a href="${url('/article/' + p.slug)}" lang="${p.lang}" dir="${p.lang === 'dv' ? 'rtl' : 'ltr'}">
          <span class="qr-title">${esc(p.title)}</span><span class="qr-meta">${esc(sectionName(app.sections.find(s => s.id === p.section_id)))} · ${esc(fmtDate(p.published_at))}</span></a></li>`).join('')
          + (total > items.length ? `<li><a href="${url('/search?q=' + encodeURIComponent(q))}" class="qr-all">${esc(t('see_all_results', { n: total }))}</a></li>` : '');
        status.textContent = items.length ? t('n_results', { n: total, q }) : t('no_results');
      }, 180);
      input.addEventListener('input', run);
      $('form', dlg).addEventListener('submit', e => {
        e.preventDefault();
        dlg.close();
        go('/search?q=' + encodeURIComponent(input.value.trim()));
      });
      dlg.addEventListener('keydown', e => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        const links = $$('a', out);
        if (!links.length) return;
        e.preventDefault();
        const i = links.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % links.length : (i <= 0 ? links.length - 1 : i - 1);
        links[next].focus();
      });
      out.addEventListener('click', e => { if (e.target.closest('a')) dlg.close(); });
    },
  });
}

function openShortcuts() {
  const rows = [['/', t('key_search')], ['L', t('key_language')], ['R', t('key_reading')], ['H', t('key_home')], ['P', t('key_listen')], ['S', t('key_save')], ['?', t('key_help')]];
  modal({
    title: t('shortcuts'),
    body: `<p class="hint">${esc(t('shortcuts_intro'))}</p><dl class="keys">${rows.map(([k, d]) => `<div><dt><kbd>${k}</kbd></dt><dd>${esc(d)}</dd></div>`).join('')}</dl>`,
  });
}

// ---------- Global clicks and keys ----------
document.addEventListener('click', async e => {
  const tool = e.target.closest('[data-tool]')?.dataset.tool;
  if (!tool) return;
  if (tool === 'search') openSearch();
  if (tool === 'lang') switchLang();
  if (tool === 'reading') openReadingSettings();
  if (tool === 'keys') openShortcuts();
  if (tool === 'top') { scrollTo({ top: 0 }); $('.brand')?.focus(); }
  if (tool === 'reload') location.reload();
  if (tool === 'reset') { await app.store.resetDemo(); local.remove('saved'); local.remove('reading'); location.reload(); }
});

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  const el = e.target;
  if (el.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
  const k = e.key.toLowerCase();
  const a = app.articleActions;
  if (e.key === '/') { e.preventDefault(); openSearch(); }
  else if (e.key === '?') openShortcuts();
  else if (k === 'l') switchLang();
  else if (k === 'r') openReadingSettings();
  else if (k === 'h') go('/');
  else if (k === 'p' && a) a.listen();
  else if (k === 's' && a) a.save();
});

$('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); main.scrollIntoView(); });

// ---------- Start ----------
async function boot() {
  applyPrefs();
  try {
    const mod = SUPABASE_URL ? await import('./store/supabase.js') : await import('./store/demo.js');
    app.store = mod.store;
    await app.store.init();
    await reloadStructure();
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="band center-page"><h1>${esc(t('cannot_connect'))}</h1><p>${esc(t('cannot_connect_text'))}</p></div>`;
    return;
  }
  labelChoices();
  new MutationObserver(() => labelChoices()).observe(document.body, { childList: true, subtree: true });
  setLang(local.get('lang') || app.settings.default_lang || 'en');
  applyLang();
  renderChrome();
  app.store.onAuthChange(() => renderHeader());
  app.refreshChrome = renderChrome;
  setRouting(app.store.mode === 'live' ? 'path' : 'hash', render);
  interceptLinks();
  await render(current());
  setupInstall();
  document.addEventListener('click', e => { if (e.target.closest('[data-install]')) install(); });
  if (session() && isStaff()) {
    // Owners and editors: a gentle hint when comments are waiting.
    app.store.stats().then(s => { if (s.pendingComments) toast(t('comments_waiting', { n: s.pendingComments })); }).catch(() => {});
  }
}

startInstall();
boot();
