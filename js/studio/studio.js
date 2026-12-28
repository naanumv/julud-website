// Studio: the private area for writing and managing the site.
// Overview, articles, comments and "my profile" live here; the writer and
// the owner's tools are in write.js and admin.js.
import { app, avatar, nameOf, reloadStructure, session, profile, role, isStaff, isOwner, canPublish, sectionById, sectionName, setMeta } from '../app.js';
import { esc, icon, fmtDate, relTime, toast, showToast, confirmDialog, $, $$ } from '../ui.js';
import { t } from '../i18n.js';
import { url, go } from '../router.js';
import { writeView } from './write.js';
import { peopleView, structureView, siteView, pageEditView } from './admin.js';
import { profileFieldsHtml, wireProfileFields, readProfileFields, photoWaits } from './profile-form.js';
import { telegramPanel } from './telegram-link.js';
import { voicePanel } from './my-voice.js';
import { helperView } from './helper.js';

// The everyday tabs first; the owner's set-up tabs sit in their own group.
const TABS = [
  ['', 'home', 'studio_overview', () => true],
  ['write', 'edit', 'write_new', () => true],
  ['helper', 'mic', 'helper_title', () => true],
  ['posts', 'file', 'articles', () => true],
  ['comments', 'comment', 'comments', isStaff],
  ['profile', 'user', 'my_profile', () => true],
  ['people', 'users', 'people', isOwner, 'setup'],
  ['structure', 'layout', 'sections_pages', isOwner, 'setup'],
  ['site', 'gear', 'site_settings', isOwner, 'setup'],
];

export async function studioView(main, { tab = '', id }, query) {
  if (!session()) { go('/login?next=' + encodeURIComponent(location.pathname === '/' ? '/studio' : location.pathname), true); return; }
  const def = TABS.find(x => x[0] === tab) || (tab === 'page' ? ['structure'] : null);
  if (!def || (def[3] && !def[3]())) {
    main.innerHTML = shell('', `<h1 tabindex="-1">${esc(t('not_allowed'))}</h1><p>${esc(t('not_allowed_text'))}</p>`);
    return;
  }
  main.innerHTML = shell(def[0], '<div data-studio></div>');
  const box = $('[data-studio]', main);
  const views = { '': overview, write: writeView, posts: postsView, comments: commentsView, people: peopleView, structure: structureView, site: siteView, profile: profileView, page: pageEditView, helper: helperView };
  await views[tab](box, id, query);
}

function shell(active, content) {
  return `
  <div class="studio">
    <nav class="studio-nav" aria-label="${esc(t('studio'))}">
      <p class="studio-who">${avatar(profile())}
        <span><strong>${esc(nameOf(profile()))}</strong><small>${esc(t('role_' + role()))}</small></span></p>
      <ul>${TABS.filter(x => !x[4] && x[3]()).map(tabLink(active)).join('')}</ul>
      ${isOwner() ? `<h2 class="studio-group" id="setup-h">${esc(t('site_setup'))}</h2>
      <ul aria-labelledby="setup-h">${TABS.filter(x => x[4]).map(tabLink(active)).join('')}</ul>` : ''}
    </nav>
    <section class="studio-main">${content}</section>
  </div>`;
}

const tabLink = active => ([id, ic, key]) =>
  `<li><a href="${url('/studio' + (id ? '/' + id : ''))}" ${id === active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${esc(t(key))}</span></a></li>`;

// True when the owner has not yet given the name visitors see.
const ownerNameMissing = () => {
  const p = profile();
  const name = (p?.display_name || '').trim().toLowerCase();
  return isOwner() && (!name || name.includes('@') || name === (p.email || '').split('@')[0].toLowerCase());
};

// Tells the site an article changed so its Telegram channel post follows
// (see store.announce). It never holds up the work; if Telegram refuses,
// a note says the channel post could not be changed.
export async function syncChannel(id, action) {
  const result = await app.store.announce(id, action);
  if (result === 'failed') toast(t('tg_channel_failed'), 'error');
  return result;
}

export function statusBadge(p) {
  const scheduled = p.status === 'published' && new Date(p.published_at) > new Date();
  const key = scheduled ? 'status_scheduled' : 'status_' + p.status;
  const cls = scheduled ? 'sched' : p.status;
  return `<span class="status ${cls}">${esc(t(key))}${scheduled ? ` · ${esc(fmtDate(p.published_at, true))}` : ''}</span>`;
}

// ----- Overview -----
async function overview(box) {
  setMeta(t('studio'));
  const data = await app.store.stats();
  const now = new Date();
  const mine = data.posts.filter(p => p.author_id === session().user.id);
  const scope = isStaff() ? data.posts : mine;
  const live = scope.filter(p => p.status === 'published' && new Date(p.published_at) <= now);
  const count = st => scope.filter(p => p.status === st).length;
  const scheduled = scope.filter(p => p.status === 'published' && new Date(p.published_at) > now).length;
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now.getTime() - (13 - i) * 864e5).toISOString().slice(0, 10);
    return { day: d, views: data.daily.filter(x => x.day === d).reduce((n, x) => n + x.views, 0) };
  });
  const maxDay = Math.max(1, ...days.map(d => d.views));
  const total14 = days.reduce((n, d) => n + d.views, 0);
  const top = [...live].sort((a, b) => b.views - a.views).slice(0, 5);
  const maxTop = Math.max(1, ...top.map(p => p.views));
  const drafts = mine.filter(p => p.status === 'draft').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const review = isStaff() ? data.posts.filter(p => p.status === 'review') : [];
  const hour = now.getHours();
  const hello = t(hour < 12 ? 'good_morning' : hour < 18 ? 'good_afternoon' : 'good_evening', { name: ownerNameMissing() ? '' : nameOf(profile()).split(' ')[0] });

  box.innerHTML = `
  <header class="studio-head">
    <h1 tabindex="-1">${esc(hello.replace(/[ ,،]+$/, ''))}</h1>
    <p class="hint">${esc(t('overview_intro'))}</p>
  </header>
  ${ownerNameMissing() ? `
  <div class="notice name-notice" role="note">${icon('user')}
    <span><strong>${esc(t('name_missing'))}</strong> ${esc(t('name_missing_text', { site: app.settings.site_name || 'Juloodh' }))}</span>
    <a class="btn small primary" href="${url('/studio/profile')}">${esc(t('add_my_name'))}</a></div>` : ''}
  <ul class="big-actions" aria-label="${esc(t('what_to_do'))}">
    <li><a class="write-cta" href="${url('/studio/write')}">
      <span class="cta-ico" aria-hidden="true">${icon('edit')}</span>
      <span><strong>${esc(t('write_new'))}</strong><small>${esc(t('write_cta_text'))}</small></span>
      ${icon('arrow', 'flip')}</a></li>
    <li><a class="write-cta quiet" href="${url('/studio/posts')}">
      <span class="cta-ico" aria-hidden="true">${icon('file')}</span>
      <span><strong>${esc(t('articles'))}</strong><small>${esc(t('articles_cta_text'))}</small></span>
      ${icon('arrow', 'flip')}</a></li>
  </ul>
  ${review.length ? `
  <section class="panel" aria-labelledby="rv-h">
    <h2 id="rv-h">${esc(t('waiting_review'))}</h2>
    <ul class="rows">${review.map(p => `<li class="row-item">
      <div><a href="${url('/studio/write/' + p.id)}" dir="auto">${esc(p.title || t('untitled'))}</a><p class="meta">${esc(sectionName(sectionById(p.section_id)))} · ${esc(relTime(p.updated_at))}</p></div>
      <a class="btn small" href="${url('/studio/write/' + p.id)}">${esc(t('review_and_publish'))}</a></li>`).join('')}</ul>
  </section>` : ''}
  ${isStaff() && data.pendingComments ? `
  <p class="notice">${icon('comment')}<span>${esc(t('comments_to_check'))}: <strong>${data.pendingComments}</strong></span>
    <a class="btn small" href="${url('/studio/comments')}">${esc(t('comments'))}</a></p>` : ''}
  <section class="panel" aria-labelledby="dr-h">
    <h2 id="dr-h">${esc(t('your_drafts'))}</h2>
    ${drafts.length ? `<ul class="rows">${drafts.map(p => `<li class="row-item"><div><a href="${url('/studio/write/' + p.id)}" dir="auto">${esc(p.title || t('untitled'))}</a>
      <p class="meta">${esc(t('edited_ago', { time: relTime(p.updated_at) }))}</p></div>
      <a class="btn small" href="${url('/studio/write/' + p.id)}">${esc(t('continue'))}<span class="sr-only">: ${esc(p.title || t('untitled'))}</span></a></li>`).join('')}</ul>`
      : `<p class="hint">${esc(t('no_drafts'))}</p>`}
  </section>
  <section class="panel" aria-labelledby="num-h">
    <h2 id="num-h">${esc(t('reading_numbers'))}</h2>
    <details class="numbers"><summary>${esc(t('show_numbers'))}</summary>
    <ul class="stat-tiles" aria-label="${esc(t('numbers'))}">
      <li><strong>${live.length}</strong><span>${esc(t('published_count'))}</span></li>
      <li><strong>${count('draft')}</strong><span>${esc(t('drafts'))}</span></li>
      <li><strong>${scheduled}</strong><span>${esc(t('scheduled'))}</span></li>
      ${isStaff() ? `<li><strong>${count('review')}</strong><span>${esc(t('waiting_review'))}</span></li>` : ''}
      <li><strong>${live.reduce((n, p) => n + p.views, 0).toLocaleString('en')}</strong><span>${esc(t('total_reads'))}</span></li>
    </ul>
    ${isStaff() ? `
    <h3>${esc(t('reads_14_days'))} <span class="pill">${total14.toLocaleString('en')}</span></h3>
    <div class="chart" aria-hidden="true">${days.map(d => `<div class="col" title="${esc(fmtDate(d.day))}: ${d.views}"><span style="height:${Math.round((d.views / maxDay) * 100)}%"></span><small>${new Date(d.day).getDate()}</small></div>`).join('')}</div>
    <details class="sr-table"><summary>${esc(t('show_as_list'))}</summary>
      <ul>${days.map(d => `<li>${esc(fmtDate(d.day))}: ${d.views}</li>`).join('')}</ul></details>` : ''}
    <h3>${esc(t('most_read'))}</h3>
    ${top.length ? `<ol class="bars">${top.map(p => `<li><a href="${url('/article/' + p.slug)}" dir="auto">${esc(p.title)}</a>
      <span class="bar" aria-hidden="true"><span style="width:${Math.round((p.views / maxTop) * 100)}%"></span></span><span class="num">${esc(t('n_reads', { n: p.views.toLocaleString('en') }))}</span></li>`).join('')}</ol>`
      : `<p class="hint">${esc(t('no_reads_yet'))}</p>`}
    </details>
  </section>`;
}

// ----- Articles -----
async function postsView(box, _id, query) {
  setMeta(t('articles'));
  let filter = query.get('show') || '';
  const filters = [['', 'all'], ['published', 'status_published'], ['draft', 'drafts'], ['scheduled', 'scheduled'], ['review', 'status_review']];
  box.innerHTML = `
  <header class="studio-head row">
    <div><h1 tabindex="-1">${esc(t('articles'))}</h1><p class="hint">${esc(t(isStaff() ? 'articles_intro_staff' : 'articles_intro'))}</p></div>
    <a class="btn primary" href="${url('/studio/write')}">${icon('plus')}<span>${esc(t('write_new'))}</span></a>
  </header>
  <div class="filter-bar">
    <div class="seg" role="group" aria-label="${esc(t('show'))}">${filters.map(([v, k]) => `<button type="button" data-f="${v}" aria-pressed="${v === filter}">${esc(t(k))}</button>`).join('')}</div>
    <label class="search-small"><span class="sr-only">${esc(t('search_articles'))}</span>${icon('search')}<input type="search" placeholder="${esc(t('search_articles'))}" dir="auto"></label>
  </div>
  <div data-rows></div>`;
  const rowsBox = $('[data-rows]', box);
  const input = $('input', box);
  async function load() {
    const { items } = await app.store.listPosts({ scope: 'studio', status: filter || undefined, q: input.value, limit: 100, mine: !isStaff() });
    if (!items.length) { rowsBox.innerHTML = `<p class="empty-line">${esc(t('no_articles_here'))}</p>`; return; }
    rowsBox.innerHTML = `<ul class="post-rows">${items.map(p => {
      const live = p.status === 'published' && new Date(p.published_at) <= new Date();
      const mine = p.author_id === session().user.id;
      const canDelete = isStaff() || (mine && p.status !== 'published');
      const s = sectionById(p.section_id);
      return `<li class="post-row" style="--c:${esc(s?.color || 'var(--brand)')}">
        <div class="pr-main">
          <h2 dir="auto"><a href="${url('/studio/write/' + p.id)}">${esc(p.title || t('untitled'))}</a></h2>
          <p class="meta">${statusBadge(p)} <span>${esc(sectionName(s))}</span>
            ${isStaff() && p.author ? `<span>· ${esc(p.author.display_name)}</span>` : ''}
            <span>· ${esc(t('edited_ago', { time: relTime(p.updated_at) }))}</span>
            ${live ? `<span>· ${esc(t('n_reads', { n: p.views }))}</span>` : ''}</p>
        </div>
        <div class="pr-actions">
          <a class="btn small" href="${url('/studio/write/' + p.id)}">${icon('edit')}<span>${esc(t('edit'))}</span></a>
          ${live || p.status === 'published' ? `<a class="btn small ghost" href="${url('/article/' + p.slug)}">${icon('eye')}<span>${esc(t(live ? 'view' : 'preview'))}</span></a>` : ''}
          ${canPublish() && p.status === 'published' ? `<button type="button" class="btn small ghost" data-act="unpublish" data-id="${esc(p.id)}">${icon('eyeoff')}<span>${esc(t('unpublish'))}</span></button>` : ''}
          ${canPublish() && p.status !== 'published' && p.title ? `<button type="button" class="btn small ghost" data-act="publish" data-id="${esc(p.id)}">${icon('send')}<span>${esc(t('publish_now'))}</span></button>` : ''}
          ${canDelete ? `<button type="button" class="btn small ghost danger" data-act="delete" data-id="${esc(p.id)}" data-title="${esc(p.title || t('untitled'))}">${icon('trash')}<span>${esc(t('delete'))}</span></button>` : ''}
        </div>
      </li>`;
    }).join('')}</ul>`;
  }
  box.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]');
    if (f) {
      filter = f.dataset.f;
      $$('[data-f]', box).forEach(b => b.setAttribute('aria-pressed', b === f));
      await load();
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const { act, id } = btn.dataset;
    try {
      if (act === 'delete') {
        if (!(await confirmDialog(t('confirm_delete_post', { title: btn.dataset.title }), t('delete'), true))) return;
        await syncChannel(id, 'remove');
        await app.store.deletePost(id);
        toast(t('post_deleted'));
      }
      if (act === 'unpublish') { await app.store.savePost({ id, status: 'draft' }); toast(t('post_unpublished')); syncChannel(id, 'update'); }
      if (act === 'publish') {
        await app.store.savePost({ id, status: 'published', published_at: new Date().toISOString() });
        syncChannel(id);
        toast(t('post_published'));
      }
      await load();
    } catch { toast(t('something_wrong'), 'error'); }
  });
  input.addEventListener('input', () => { clearTimeout(input._t); input._t = setTimeout(load, 250); });
  await load();
}

// ----- Comments -----
async function commentsView(box) {
  setMeta(t('comments'));
  let show = 'pending';
  box.innerHTML = `
  <header class="studio-head"><h1 tabindex="-1">${esc(t('comments'))}</h1><p class="hint">${esc(t('comments_intro'))}</p></header>
  <div class="seg" role="group" aria-label="${esc(t('show'))}">
    ${[['pending', 'waiting'], ['approved', 'approved'], ['hidden', 'hidden']].map(([v, k]) => `<button type="button" data-f="${v}" aria-pressed="${v === show}">${esc(t(k))}</button>`).join('')}
  </div>
  <div data-rows></div>`;
  const rows = $('[data-rows]', box);
  async function load() {
    const list = await app.store.listAllComments(show);
    rows.innerHTML = list.length ? `<ul class="comment-admin">${list.map(c => `
      <li>
        <p class="c-head"><strong>${esc(c.author_name)}</strong> <time datetime="${esc(c.created_at)}">${esc(relTime(c.created_at))}</time>
          ${c.post ? `<span>· ${esc(t('on_article'))} <a href="${url('/article/' + c.post.slug)}" dir="auto">${esc(c.post.title)}</a></span>` : ''}</p>
        <p dir="auto" class="c-body">${esc(c.body)}</p>
        <div class="row-btns">
          ${show !== 'approved' ? `<button type="button" class="btn small primary" data-act="approved" data-id="${esc(c.id)}">${icon('check')}<span>${esc(t('approve'))}</span></button>` : ''}
          ${show !== 'hidden' ? `<button type="button" class="btn small" data-act="hidden" data-id="${esc(c.id)}">${icon('eyeoff')}<span>${esc(t('hide'))}</span></button>` : ''}
          <button type="button" class="btn small ghost danger" data-act="delete" data-id="${esc(c.id)}">${icon('trash')}<span>${esc(t('delete'))}</span></button>
        </div>
      </li>`).join('')}</ul>` : `<p class="empty-line">${esc(t('no_comments_here'))}</p>`;
  }
  box.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]');
    if (f) { show = f.dataset.f; $$('[data-f]', box).forEach(b => b.setAttribute('aria-pressed', b === f)); await load(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    try {
      if (b.dataset.act === 'delete') {
        if (!(await confirmDialog(t('confirm_delete_comment'), t('delete'), true))) return;
        await app.store.deleteComment(b.dataset.id);
        toast(t('comment_deleted'));
      } else {
        await app.store.setCommentStatus(b.dataset.id, b.dataset.act);
        toast(t(b.dataset.act === 'approved' ? 'comment_approved' : 'comment_hidden'));
      }
      await load();
      rows.querySelector('button')?.focus();
    } catch { toast(t('something_wrong'), 'error'); }
  });
  await load();
}

// ----- My profile -----
async function profileView(box) {
  setMeta(t('my_profile'));
  const me = profile();
  box.innerHTML = `
  <header class="studio-head"><h1 tabindex="-1">${esc(t('my_profile'))}</h1><p class="hint">${esc(session().user.email)} · ${esc(t('role_' + me.role))}</p></header>
  <form class="panel stack-form" data-form="profile" novalidate>
    <h2>${esc(t('about_you'))}</h2>
    <p class="hint">${esc(t(me.role === 'owner' ? 'photo_hint_owner' : 'photo_hint'))}</p>
    ${profileFieldsHtml(me, 'me')}
    <div class="row-btns">
      <button class="btn primary">${icon('check')}<span>${esc(t('save'))}</span></button>
      <a class="btn ghost" href="${url('/author/' + me.id)}">${icon('eye')}<span>${esc(t('view_public_profile'))}</span></a>
    </div>
    <p class="save-note" role="alert" data-save-note></p>
  </form>
  ${app.store.mode === 'live' ? `
  <form class="panel stack-form" data-form="password">
    <h2>${esc(t('change_password'))}</h2>
    <label class="field"><span>${esc(t('new_password'))}</span><input name="password" type="password" minlength="8" autocomplete="new-password" required dir="ltr"><small>${esc(t('password_rule'))}</small></label>
    <button class="btn">${esc(t('change_password'))}</button>
  </form>` : ''}
  <div class="panel" data-telegram></div>
  <div class="panel" data-voice></div>
  <div class="panel">
    <h2>${esc(t('sign_out'))}</h2>
    <p class="hint">${esc(t('sign_out_hint'))}</p>
    <button type="button" class="btn danger" data-act="signout">${icon('logout')}<span>${esc(t('sign_out'))}</span></button>
  </div>`;
  telegramPanel(box.querySelector('[data-telegram]'));
  voicePanel(box.querySelector('[data-voice]'));
  const profileForm = box.querySelector('[data-form="profile"]');
  const photo = wireProfileFields(profileForm, blob => app.store.uploadImage(blob));
  box.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    try {
      if (f.dataset.form === 'profile') {
        const note = f.querySelector('[data-save-note]');
        note.textContent = '';
        const fields = readProfileFields(f, photo);
        if (!fields) return;
        try {
          await app.store.updateMyProfile(fields);
        } catch {
          note.textContent = t('profile_not_saved');
          return;
        }
        // Saved: say so (shown and read out), then go back to where they came from.
        await reloadStructure();
        app.refreshChrome();
        // Shown as a message, and read out with the page they land on.
        showToast(t(photoWaits(f) ? 'photo_waits_description' : 'profile_saved'));
        app.flash = t('profile_saved');
        const back = app.previousPath && !app.previousPath.startsWith('/studio/profile') && !app.previousPath.startsWith('/login') ? app.previousPath : '/studio';
        go(back);
      } else {
        if (f.elements.password.value.length < 8) { toast(t('password_rule'), 'error'); f.elements.password.focus(); return; }
        await app.store.changePassword(f.elements.password.value);
        f.reset();
        toast(t('password_changed'));
      }
    } catch { toast(t('something_wrong'), 'error'); }
  });
  box.querySelector('[data-act="signout"]').addEventListener('click', async () => {
    await app.store.signOut();
    toast(t('signed_out'));
    go('/');
  });
}
