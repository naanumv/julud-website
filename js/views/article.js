// Article page: progress bar, listen, save, share, contents, like,
// related articles and comments.
import { app, avatar, sectionById, sectionChip, setMeta, shareUrl, coverOf, isStaff, session, nameOf } from '../app.js';
import { sanitizeHtml, markBlockLanguage } from '../sanitize.js';
import { esc, icon, fmtDate, postedHtml, toast, modal, copyText, local, announce, $, metaBit } from '../ui.js';
import { t } from '../i18n.js';
import { url } from '../router.js';
import { card } from './cards.js';
import { setupListen, trackProgress, isSaved, toggleSaved } from '../reader.js';
import { notFoundView } from './misc.js';
import { linkifyContacts } from '../contact.js';
import { mountPushCard } from '../push.js';
import { offlineCopy } from '../offline.js';

export async function articleView(main, { slug }) {
  // Without internet, a saved article opens from its copy on this device.
  let post;
  try { post = await app.store.getPost(slug); } catch (err) { post = await offlineCopy(slug); if (!post) throw err; }
  if (!post) return notFoundView(main);
  const s = sectionById(post.section_id);
  const live = post.status === 'published' && new Date(post.published_at) <= new Date();
  const dir = post.lang === 'dv' ? 'rtl' : 'ltr';
  setMeta(post.title, post.excerpt);

  // Body: cleaned, each block marked with its language, headings given ids.
  const body = document.createElement('div');
  body.innerHTML = markBlockLanguage(sanitizeHtml(post.body));
  const heads = [...body.querySelectorAll('h2, h3')];
  heads.forEach((h, i) => { h.id = 'part-' + (i + 1); });
  linkifyContacts(body);
  const canEdit = session() && (isStaff() || post.author_id === session().user.id);

  // The site's own words (date, reading time, buttons) follow the site's
  // language; only the title and the text take the article's language and
  // direction, so an English page never shows "min ago 36" for a Dhivehi article.
  // Read in this order: the title, the date and time with the reading time,
  // the writer's name (a link to their profile) and their position.
  // Then the Listen, Save, Share and Edit buttons (and, for long articles,
  // a folded list of its parts), and the text. The photo
  // sits above the title, and the summary is kept for cards, sharing and the
  // channel, so the opening is never read twice.
  main.innerHTML = `
  <div class="article-wrap" style="--c:${esc(s?.color || 'var(--brand)')}">
    ${live ? '' : `<p class="notice">${icon('eyeoff')}<span>${esc(post.status === 'published' ? t('scheduled_notice', { date: fmtDate(post.published_at, true) }) : t('not_public_notice'))}</span></p>`}
    <article class="article" aria-labelledby="art-title">
      <nav class="crumbs" aria-label="${esc(t('breadcrumb'))}"><a href="${url('/')}">${esc(t('home'))}</a>${icon('chevron', 'flip')}${s ? sectionChip(s) : ''}</nav>
      <figure class="art-cover">
        <img src="${esc(coverOf(post))}" alt="${esc(post.cover_url ? post.cover_alt : '')}">
      </figure>
      <header class="art-head">
        <h1 id="art-title" tabindex="-1" lang="${post.lang}" dir="${dir}">${esc(post.title)}</h1>
        <p class="meta art-date">${post.published_at ? postedHtml(post.published_at) : ''}${(post.published_at ? metaBit : x => x)(`<span>${esc(t('min_read', { n: post.reading_minutes }))}</span>`)}${post.updated_at && post.published_at && new Date(post.updated_at) - new Date(post.published_at) > 36e5 ? metaBit(`<span>${esc(t('updated_on', { date: fmtDate(post.updated_at) }))}</span>`) : ''}${post.is_breaking ? metaBit(`<span class="badge-live">${esc(t('breaking'))}</span>`) : ''}</p>
        <div class="byline">
          ${avatar(post.author)}
          <div>
            <p class="by">${post.author ? `<a href="${url('/author/' + post.author.id)}">${esc(nameOf(post.author))}</a>` : esc(app.settings.site_name)}</p>
            ${post.author?.title ? `<p class="by-title">${esc(post.author.title)}</p>` : ''}
          </div>
        </div>
        <div class="art-tools" role="group" aria-label="${esc(t('article_tools'))}">
          <div class="listen" data-listen></div>
          <button type="button" class="btn ghost" data-act="save" aria-pressed="${isSaved(post.slug)}"></button>
          <button type="button" class="btn ghost" data-act="share">${icon('share')}<span>${esc(t('share'))}</span></button>
          <button type="button" class="btn ghost" data-act="copy" aria-label="${esc(t('copy_article_label'))}">${icon('copy')}<span>${esc(t('copy_article'))}</span></button>
          ${canEdit ? `<a class="btn ghost" href="${url('/studio/write/' + post.id)}">${icon('edit')}<span>${esc(t('edit'))}</span></a>` : ''}
        </div>
      </header>
      ${heads.length >= 3 ? `
      <details class="toc">
        <summary>${icon('list')}<span>${esc(t('in_this_article'))}</span></summary>
        <ol>${heads.map(h => `<li class="${h.tagName === 'H3' ? 'sub' : ''}"><button type="button" class="linkish" data-goto="${h.id}" dir="auto">${esc(h.textContent)}</button></li>`).join('')}</ol>
      </details>` : ''}
      <div class="prose" lang="${post.lang}" dir="${dir}">${body.innerHTML}</div>
      ${post.tags?.length ? `<ul class="tags" aria-label="${esc(t('tags'))}">${post.tags.map(tag => `<li><a href="${url('/search?q=' + encodeURIComponent(tag))}" dir="auto">#${esc(tag)}</a></li>`).join('')}</ul>` : ''}
      <p class="read-count" data-reads hidden></p>
      <footer class="art-foot">
        <button type="button" class="like" data-act="like" aria-pressed="false"></button>
        <button type="button" class="btn ghost" data-act="share">${icon('share')}<span>${esc(t('share_this'))}</span></button>
      </footer>
    </article>
    ${post.author ? `
    <aside class="author-box" aria-label="${esc(t('about_the_author'))}">
      ${avatar(post.author, 'big ring', post.author.avatar_url ? t('photo_of', { name: nameOf(post.author) }) : '')}
      <div>
        <p class="eyebrow">${esc(post.author.title || t('written_by'))}</p>
        <h2><a href="${url('/author/' + post.author.id)}">${esc(nameOf(post.author))}</a></h2>
        ${post.author.bio ? `<p data-contacts>${esc(post.author.bio)}</p>` : ''}
      </div>
    </aside>` : ''}
    ${live ? '<div data-push-card></div>' : ''}
    <section class="related band" aria-labelledby="rel-h" hidden>
      <h2 id="rel-h">${esc(t('related'))}</h2>
      <div class="grid grid-medium" data-related></div>
    </section>
    ${live ? `
    <section class="comments" aria-labelledby="com-h">
      <h2 id="com-h">${esc(t('comments'))} <span data-count></span></h2>
      <ol class="comment-list" data-comments></ol>
      <form class="comment-form" novalidate>
        <h3>${esc(t('leave_comment'))}</h3>
        <label class="field"><span>${esc(t('your_name'))}</span><input id="c-name" name="author_name" required maxlength="60" autocomplete="name"></label>
        <label class="field"><span>${esc(t('your_comment'))}</span><textarea id="c-body" name="comment" required minlength="2" maxlength="2000" rows="4"></textarea></label>
        <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
        <p class="hint">${esc(t('comment_moderation_hint'))}</p>
        <button class="btn primary">${icon('send')}<span>${esc(t('send_comment'))}</span></button>
      </form>
    </section>` : ''}
  </div>`;

  const articleEl = $('.article', main);
  main.querySelectorAll('[data-contacts]').forEach(linkifyContacts);
  mountPushCard($('[data-push-card]', main));
  trackProgress(post, articleEl);
  const toggleListen = setupListen($('[data-listen]', main), articleEl);

  // Save button
  const saveBtns = main.querySelectorAll('[data-act="save"]');
  const paintSave = () => saveBtns.forEach(b => {
    const on = isSaved(post.slug);
    b.setAttribute('aria-pressed', on);
    b.innerHTML = `${icon(on ? 'bookmarked' : 'bookmark')}<span>${esc(t(on ? 'saved' : 'save'))}</span>`;
  });
  paintSave();
  const save = () => { const on = toggleSaved(post); paintSave(); toast(t(on ? 'saved_for_later' : 'removed_from_saved')); };

  // Like button
  const likeBtn = $('[data-act="like"]', main);
  const liked = () => local.get('liked', []).includes(post.id);
  let likes = post.likes;
  const paintLike = () => {
    likeBtn.setAttribute('aria-pressed', liked());
    likeBtn.innerHTML = `${icon(liked() ? 'hearted' : 'heart')}<span>${esc(t('like'))}</span><span class="count">${likes}</span>`;
    likeBtn.setAttribute('aria-label', t('like_label', { n: likes }));
  };
  paintLike();
  likeBtn.disabled = !live;

  async function share() {
    // Shared the same way as the Telegram channel post: the title, the
    // summary and the link, with the photo where the app can take one.
    const link = shareUrl('/article/' + post.slug);
    const summary = (post.excerpt || '').length > 600 ? post.excerpt.slice(0, 600).replace(/\s+\S*$/, '') + '…' : post.excerpt || '';
    const text = [post.title, summary].filter(Boolean).join('\n\n');
    const message = text + '\n\n' + link;
    if (navigator.share) {
      const data = { title: post.title, text, url: link };
      const photo = post.cover_url && navigator.canShare && await coverFile();
      if (photo && navigator.canShare({ files: [photo] })) Object.assign(data, { files: [photo], text: message, url: undefined });
      try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const enc = encodeURIComponent;
    const targets = [
      ['whatsapp', 'WhatsApp', `https://wa.me/?text=${enc(message)}`],
      ['facebook', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`],
      ['xsocial', 'X', `https://x.com/intent/post?text=${enc(post.title)}&url=${enc(link)}`],
      ['telegram', 'Telegram', `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}`],
      ['mail', t('email'), `mailto:?subject=${enc(post.title)}&body=${enc(summary ? summary + '\n\n' + link : link)}`],
    ];
    modal({
      title: t('share_this'),
      body: `<div class="share-grid">${targets.map(([ic, label, href]) => `<a class="share-btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${icon(ic)}<span>${esc(label)}</span></a>`).join('')}
        <button type="button" class="share-btn" data-copy>${icon('link')}<span>${esc(t('copy_link'))}</span></button></div>
        <p class="share-url" dir="ltr">${esc(link)}</p>`,
      onOpen: dlg => dlg.querySelector('[data-copy]').addEventListener('click', () => copyText(link)),
    });
  }

  // Copies the article as plain text: title, writer, date, then the text.
  async function copyArticle() {
    const parts = [...main.querySelectorAll('.prose p, .prose h2, .prose h3, .prose h4, .prose li, .prose blockquote')]
      .filter(b => !b.closest('li p, blockquote p') || b.matches('blockquote'))
      .map(b => (b.matches('li') ? '• ' : '') + b.textContent.trim()).filter(Boolean);
    const head = [post.title, post.author ? nameOf(post.author) : app.settings.site_name, post.published_at ? fmtDate(post.published_at, true, true) : ''].filter(Boolean);
    try {
      await navigator.clipboard.writeText(head.join('\n') + '\n\n' + parts.join('\n\n'));
      toast(t('article_copied'));
    } catch { toast(t('copy_failed'), 'error'); }
  }

  // The cover photo as a file, for sharing. It is already on screen, so it
  // usually comes from the browser's cache; give up after a moment.
  async function coverFile() {
    try {
      const res = await Promise.race([fetch(post.cover_url), new Promise((_, no) => setTimeout(no, 2500))]);
      const blob = await res.blob();
      if (!res.ok || !blob.type.startsWith('image/')) return null;
      return new window.File([blob], `${post.slug}.${blob.type.split('/')[1].replace('jpeg', 'jpg')}`, { type: blob.type });
    } catch { return null; }
  }

  main.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const goto = e.target.closest('[data-goto]')?.dataset.goto;
    if (goto) { const h = document.getElementById(goto); h.setAttribute('tabindex', '-1'); h.scrollIntoView(); h.focus(); }
    if (act === 'save') save();
    if (act === 'share') share();
    if (act === 'copy') copyArticle();
    if (act === 'like' && live) {
      const list = local.get('liked', []);
      const was = list.includes(post.id);
      local.set('liked', was ? list.filter(id => id !== post.id) : [...list, post.id]);
      likes = Math.max(0, likes + (was ? -1 : 1));
      paintLike();
      announce(t(was ? 'like_removed' : 'liked'));
      likes = await app.store.react(post.id, was ? -1 : 1);
      paintLike();
    }
  });

  app.articleActions = { listen: toggleListen, save, share };

  // Count one read per device for each article; the writer's own visits and
  // those of the owner and editors are not counted.
  let reads = post.views || 0;
  if (live && !canEdit) {
    const seen = local.get('seen', {});
    if (!seen[post.id]) {
      seen[post.id] = Date.now();
      local.set('seen', seen);
      reads++;
      app.store.trackView(post.id).catch(() => {});
    }
  }
  const readsEl = $('[data-reads]', main);
  if (live && reads > 0) {
    readsEl.innerHTML = `${icon('eye')}<span>${esc(t('read_times', { n: reads }))}</span>`;
    readsEl.hidden = false;
  }

  // Related: same section first, then the latest (none when offline).
  const none = { items: [] };
  const [same, latest] = await Promise.all([
    post.section_id ? app.store.listPosts({ section_id: post.section_id, limit: 4 }).catch(() => none) : none,
    app.store.listPosts({ limit: 4 }).catch(() => none),
  ]);
  const related = [...same.items, ...latest.items].filter((p, i, a) => p.id !== post.id && a.findIndex(x => x.id === p.id) === i).slice(0, 3);
  if (related.length && document.contains(articleEl)) {
    $('[data-related]', main).innerHTML = related.map(p => card(p, 'medium', { headingLevel: 3 })).join('');
    $('.related', main).hidden = false;
  }

  if (live) setupComments(main, post);
}

async function setupComments(main, post) {
  const list = $('[data-comments]', main);
  const count = $('[data-count]', main);
  const paint = items => {
    count.textContent = items.length ? `(${items.length})` : '';
    list.innerHTML = items.length ? items.map(c => `
      <li class="comment">
        <span class="avatar" aria-hidden="true">${esc(c.author_name.slice(0, 1))}</span>
        <div>
          <p class="c-head"><strong>${esc(c.author_name)}</strong> <time datetime="${esc(c.created_at)}">${esc(fmtDate(c.created_at))}</time></p>
          <p dir="auto">${esc(c.body)}</p>
        </div>
      </li>`).join('') : `<li class="hint">${esc(t('no_comments'))}</li>`;
  };
  paint(await app.store.listComments(post.id).catch(() => []));
  const form = $('.comment-form', main);
  const opened = Date.now();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fields = form.elements;
    const name = fields.author_name.value.trim();
    const body = fields.comment.value.trim();
    if (fields.website.value || Date.now() - opened < 3000) return; // likely a robot
    if (!name || body.length < 2) {
      toast(t('comment_fill_both'), 'error');
      (name ? fields.comment : fields.author_name).focus();
      return;
    }
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await app.store.addComment({ post_id: post.id, author_name: name.slice(0, 60), body: body.slice(0, 2000) });
      form.reset();
      toast(t('comment_sent'));
    } catch {
      toast(t('something_wrong'), 'error');
    } finally { btn.disabled = false; }
  });
}

