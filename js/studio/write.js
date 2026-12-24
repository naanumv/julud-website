// The one-screen writer: title, cover photo, text, section, Publish.
// Drafts save by themselves; publishing can be now or at a set time.
import { app, session, profile, nameOf, isStaff, canPublish, sectionName, setMeta, shareUrl } from '../app.js';
import { esc, icon, toast, showToast, modal, confirmDialog, announce, local, fmtDate, postedHtml, slugify, langOf, htmlToText, readingMinutes, makeExcerpt, toLocalInput, copyText, $ } from '../ui.js';
import { t } from '../i18n.js';
import { url, go } from '../router.js';
import { coverArt } from '../art.js';
import { titleFrom, TITLE_MAX } from '../text.js';
import { sanitizeHtml, markBlockLanguage } from '../sanitize.js';
import { createEditor, attachThaana, askImageDetails, uploadPicked } from './editor.js';
import { statusBadge, syncChannel } from './studio.js';

export async function writeView(box, id) {
  let post = id ? await app.store.getPostById(id) : null;
  if (id && !post) { box.innerHTML = `<h1 tabindex="-1">${esc(t('not_found'))}</h1>`; return; }
  const mine = !post || post.author_id === session().user.id;
  if (post && !mine && !isStaff()) { box.innerHTML = `<h1 tabindex="-1">${esc(t('not_allowed'))}</h1>`; return; }
  const isLiveNow = () => post?.status === 'published';
  const lockedForWriter = isLiveNow() && !canPublish();
  setMeta(post ? t('editing', { title: post.title || t('untitled') }) : t('write_new'));

  const backupKey = 'backup-' + (post?.id || 'new');
  const lastSection = local.get('last-section');
  const state = {
    title: post?.title || '', cover_url: post?.cover_url || null, cover_alt: post?.cover_alt || '',
    // A new article starts in the section used last time, or else the first
    // section, so Publish never stops at "choose a section".
    section_id: post?.section_id || (app.sections.some(s => s.id === lastSection) ? lastSection : app.sections[0]?.id || null),
    tags: (post?.tags || []).join(', '), excerpt: post?.excerpt || '',
    is_breaking: !!post?.is_breaking, is_featured: !!post?.is_featured,
    when: post?.status === 'published' && new Date(post.published_at) > new Date() ? 'later' : 'now',
    at: post?.published_at && new Date(post.published_at) > new Date() ? toLocalInput(post.published_at) : toLocalInput(Date.now() + 36e5),
  };
  const backup = local.get(backupKey);
  const offerRestore = backup && backup.saved_at > new Date(post?.updated_at || 0).getTime() + 2000 && (backup.title || backup.body);

  const primaryLabel = () => {
    if (!canPublish()) return post?.status === 'review' ? t('update_review') : t('send_for_review');
    if (isLiveNow() && state.when === 'now') return t('update_article');
    return state.when === 'later' ? t('schedule') : t('publish');
  };

  box.innerHTML = `
  <form class="writer" novalidate>
    <div class="writer-top">
      <a class="btn ghost small" href="${url('/studio/posts')}">${icon('arrow', 'flip back')}<span>${esc(t('all_articles'))}</span></a>
      <p class="save-state" data-state aria-live="off">${post ? statusBadge(post) : esc(t('new_article'))}</p>
    </div>
    <h1 class="sr-only" tabindex="-1">${esc(post ? t('editing', { title: post.title || t('untitled') }) : t('write_new'))}</h1>
    ${offerRestore ? `<div class="notice restore" role="status"><span>${esc(t('restore_offer'))}</span>
      <button type="button" class="btn small primary" data-act="restore">${esc(t('restore'))}</button>
      <button type="button" class="btn small ghost" data-act="discard">${esc(t('discard'))}</button></div>` : ''}
    ${lockedForWriter ? `<p class="notice">${icon('alert')}<span>${esc(t('writer_locked'))}</span></p>` : ''}
    <div class="writer-grid">
      <div class="writer-main">
        <label class="writer-label" for="w-title">${esc(t('title'))}</label>
        <textarea id="w-title" class="title-input" rows="1" placeholder="${esc(t('title_placeholder'))}" dir="auto" aria-describedby="w-title-hint">${esc(state.title)}</textarea>
        <div class="title-hint" id="w-title-hint" role="status"></div>
        <div class="cover-box" data-cover></div>
        <p class="writer-label" aria-hidden="true">${esc(t('article_text'))}</p>
        <div class="editor-wrap" data-editor></div>
        <p class="hint">${icon('check')} ${esc(t('editor_tip'))}</p>
      </div>
      <aside class="writer-side" aria-label="${esc(t('article_settings'))}">
        <fieldset class="side-group">
          <legend>${esc(t('section'))}</legend>
          <div class="chips" data-sections>
            ${app.sections.map(s => `<label class="chip-radio" style="--c:${esc(s.color)}"><input type="radio" name="section" value="${esc(s.id)}" ${state.section_id === s.id ? 'checked' : ''}><span>${esc(sectionName(s))}</span></label>`).join('')}
          </div>
        </fieldset>
        <details class="side-group more-opts" ${state.when === 'later' || state.is_breaking || state.is_featured ? 'open' : ''}>
          <summary>${esc(t('more_options'))}</summary>
          <p class="hint">${esc(t('more_options_hint'))}</p>
          <fieldset class="opts">
            <legend>${esc(t('when_to_publish'))}</legend>
            <label class="opt"><input type="radio" name="when" value="now" ${state.when === 'now' ? 'checked' : ''}><span>${esc(t(isLiveNow() ? 'keep_live' : 'right_away'))}</span></label>
            <label class="opt"><input type="radio" name="when" value="later" ${state.when === 'later' ? 'checked' : ''}><span>${esc(t('at_a_set_time'))}</span></label>
            <label class="field" data-at ${state.when === 'later' ? '' : 'hidden'}><span>${esc(t('date_and_time'))}</span><input type="datetime-local" name="at" value="${esc(state.at)}"></label>
          </fieldset>
          <div class="more-group">
            <label class="switch"><input type="checkbox" name="breaking" ${state.is_breaking ? 'checked' : ''}><span>${esc(t('breaking_toggle'))}</span></label>
            <small class="hint">${esc(t('breaking_hint'))}</small>
            ${isStaff() ? `<label class="switch"><input type="checkbox" name="featured" ${state.is_featured ? 'checked' : ''}><span>${esc(t('feature_toggle'))}</span></label><small class="hint">${esc(t('feature_hint'))}</small>` : ''}
          </div>
          <label class="field"><span>${esc(t('summary'))}</span><textarea name="excerpt" rows="3" maxlength="300" dir="auto">${esc(state.excerpt)}</textarea><small>${esc(t('summary_hint'))}</small></label>
          <label class="field"><span>${esc(t('tags'))}</span><input name="tags" value="${esc(state.tags)}" dir="auto"><small>${esc(t('tags_hint'))}</small></label>
        </details>
      </aside>
    </div>
    <div class="writer-bar">
      <p class="counts" data-counts></p>
      <button type="button" class="btn ghost danger" data-act="delete" hidden>${icon('trash')}<span>${esc(t('delete_article'))}</span></button>
      <div class="row-btns">
        <button type="button" class="btn ghost" data-act="preview">${icon('eye')}<span>${esc(t('preview'))}</span></button>
        <button type="button" class="btn" data-act="save" aria-keyshortcuts="Control+S">${icon('check')}<span>${esc(t(isLiveNow() ? 'save_changes' : 'save_draft'))}</span></button>
        <button type="submit" class="btn primary" data-primary ${lockedForWriter ? 'disabled' : ''}>${icon('send')}<span>${esc(primaryLabel())}</span></button>
      </div>
    </div>
  </form>`;

  const form = $('form', box);
  const titleEl = $('#w-title', box);
  const stateEl = $('[data-state]', box);
  let dirty = false;
  let saving = null;
  let timer;

  // Title grows with its text.
  const grow = () => { titleEl.style.height = 'auto'; titleEl.style.height = titleEl.scrollHeight + 'px'; };
  attachThaana(titleEl);
  form.querySelectorAll('textarea[name], input[name="tags"]').forEach(attachThaana);

  const editor = createEditor($('[data-editor]', box), {
    html: post?.body || '', label: t('article_text'), placeholder: t('body_placeholder'),
    upload: blob => app.store.uploadImage(blob), onChange: changed,
  });

  // ----- Cover photo -----
  const coverBox = $('[data-cover]', box);
  const coverInput = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  coverBox.after(coverInput);
  function paintCover() {
    const color = app.sections.find(s => s.id === state.section_id)?.color;
    coverBox.innerHTML = state.cover_url ? `
      <figure class="cover-set">
        <img src="${esc(state.cover_url)}" alt="">
        <figcaption>
          <label class="field"><span>${esc(t('cover_description'))}</span><input id="w-alt" value="${esc(state.cover_alt)}" dir="auto" required><small>${esc(t('image_description_hint'))}</small></label>
          <div class="row-btns"><button type="button" class="btn small" data-act="cover">${icon('image')}<span>${esc(t('change_photo'))}</span></button>
          <button type="button" class="btn small ghost" data-act="uncover">${icon('trash')}<span>${esc(t('remove_photo'))}</span></button></div>
        </figcaption>
      </figure>` : `
      <div class="cover-empty">
        <img src="${esc(coverArt(state.title || 'new', color))}" alt="">
        <div><button type="button" class="btn" data-act="cover">${icon('image')}<span>${esc(t('add_cover'))}</span></button>
        <p class="hint">${esc(t('auto_cover_hint'))}</p></div>
      </div>`;
    $('#w-alt', coverBox)?.addEventListener('input', e => { state.cover_alt = e.target.value; changed(); });
    if ($('#w-alt', coverBox)) attachThaana($('#w-alt', coverBox));
  }
  paintCover();
  coverInput.addEventListener('change', async () => {
    const f = coverInput.files[0];
    coverInput.value = '';
    const src = await uploadPicked(f, blob => app.store.uploadImage(blob));
    if (!src) return;
    const details = await askImageDetails(src, { caption: false });
    state.cover_url = src;
    state.cover_alt = details?.alt || '';
    paintCover();
    changed();
    $('#w-alt', coverBox)?.focus();
  });

  // ----- Words, reading time, saving -----
  function counts() {
    const text = htmlToText(editor.getHTML());
    const words = text.split(/\s+/).filter(Boolean).length;
    $('[data-counts]', box).textContent = t('word_count', { n: words, m: readingMinutes(text) });
  }
  counts();

  function collect() {
    const body = editor.getHTML();
    const text = htmlToText(body);
    const title = titleEl.value.trim();
    return {
      title, body, body_text: text,
      excerpt: form.elements.excerpt.value.trim() || makeExcerpt(text),
      cover_url: state.cover_url, cover_alt: state.cover_alt.trim(),
      section_id: form.querySelector('[name="section"]:checked')?.value || null,
      lang: langOf(title + ' ' + text),
      tags: form.elements.tags.value.split(/[,،]/).map(s => s.trim().replace(/^#/, '')).filter(Boolean).slice(0, 10),
      is_breaking: form.elements.breaking.checked,
      is_featured: isStaff() ? form.elements.featured.checked : !!post?.is_featured,
      reading_minutes: readingMinutes(text),
    };
  }

  // Delete shows once the article is saved, for those who may delete it: the
  // owner and editors, or the writer while their own article is not live.
  const deleteBtn = $('[data-act="delete"]', box);
  const paintDelete = () => { deleteBtn.hidden = !(post && (isStaff() || (mine && post.status !== 'published'))); };
  paintDelete();

  function changed() {
    dirty = true;
    counts();
    const d = collect();
    local.set(backupKey, { title: d.title, body: d.body, saved_at: Date.now() });
    // Drafts save by themselves; a live article waits for "Save changes".
    if (!isLiveNow()) {
      stateEl.textContent = t('unsaved');
      clearTimeout(timer);
      timer = setTimeout(() => save({ quiet: true }), 1500);
    } else stateEl.textContent = t('unsaved_live');
  }

  async function save({ quiet = false, extra = {} } = {}) {
    clearTimeout(timer);
    const d = { ...collect(), ...extra };
    if (!post && !d.title && !d.body_text) return post;
    if (saving) await saving;
    stateEl.textContent = t('saving');
    saving = (async () => {
      const fields = { ...d };
      if (!post) { fields.slug = slugify(d.title || 'draft'); fields.status = fields.status || 'draft'; }
      else {
        fields.id = post.id;
        // The link follows the title until the article first goes live, then never changes.
        const fresh = slugify(d.title || 'draft');
        if (post.status !== 'published' && !post.slug.startsWith(fresh)) fields.slug = fresh;
      }
      const savedPost = await app.store.savePost(fields);
      const isNew = !post;
      post = savedPost;
      paintDelete();
      dirty = false;
      local.remove(backupKey);
      if (isNew) history.replaceState(null, '', url('/studio/write/' + post.id));
      stateEl.innerHTML = `${statusBadge(post)} <span class="hint">${esc(t('saved_at', { time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }))}</span>`;
      if (!quiet) announce(t('saved_changes'));
      return post;
    })();
    try { return await saving; } catch (e) {
      stateEl.textContent = t('not_saved');
      toast(t('save_failed'), 'error');
      throw e;
    } finally { saving = null; }
  }

  // ----- Checks before publishing -----
  function problems(d) {
    const list = [];
    if (!d.title) list.push(['title_needed', titleEl]);
    else if (titleFrom(d.title).long) list.push(['title_too_long', titleEl]);
    if (d.body_text.length < 20) list.push(['text_needed', editor.el]);
    if (!d.section_id) list.push(['section_needed', form.querySelector('[name="section"]')]);
    if (d.cover_url && d.cover_alt.length < 3) list.push(['cover_alt_needed', $('#w-alt', coverBox)]);
    if (editor.undescribed().length) list.push(['pictures_need_description', editor.el]);
    if (form.elements.when.value === 'later' && !(new Date(form.elements.at.value) > new Date())) list.push(['time_in_past', form.elements.at]);
    return list;
  }

  async function publish() {
    const d = collect();
    const found = problems(d);
    if (found.length) {
      await modal({
        title: t('almost_ready'),
        body: `<p>${esc(t('fix_these'))}</p><ul class="checklist">${found.map(([k]) => `<li>${icon('alert')}<span>${esc(t(k))}</span></li>`).join('')}</ul>`,
        actions: [{ label: t('ok_fix'), value: null, kind: 'primary' }],
      });
      found[0][1]?.focus();
      return;
    }
    const later = form.elements.when.value === 'later';
    let extra;
    if (!canPublish()) extra = { status: 'review' };
    else if (later) extra = { status: 'published', published_at: new Date(form.elements.at.value).toISOString() };
    else extra = { status: 'published', published_at: isLiveNow() && new Date(post.published_at) <= new Date() ? post.published_at : new Date().toISOString() };
    const wasLive = isLiveNow();
    try { await save({ quiet: true, extra }); } catch { return; }
    local.set('last-section', d.section_id);
    // A new article goes to the channel; an article that was live already has
    // its channel post follow a new title or photo (or go, if it moved later).
    const channel = wasLive ? syncChannel(post.id, 'update') : extra.status === 'published' && !later ? syncChannel(post.id) : null;
    // Published now: open the article itself, and say what happened there
    // (shown, and read out with the page). Sharing is on the article.
    if (extra.status === 'published' && !later) {
      const result = wasLive ? null : await Promise.race([channel, new Promise(r => setTimeout(r, 6000))]);
      const done = wasLive ? t('updated_done') : t(result === 'sent' ? 'published_to_channel' : 'published_done');
      celebrate();
      showToast(done);
      app.flash = done;
      go('/article/' + post.slug, true); // Back goes where they came from, not to the editor
      return;
    }
    const link = shareUrl('/article/' + post.slug);
    const headline = extra.status === 'review' ? t('sent_for_review') : later ? t('scheduled_done', { time: fmtDate(new Date(form.elements.at.value).toISOString(), true) }) : wasLive ? t('updated_done') : t('published_done');
    celebrate();
    const choice = await modal({
      title: headline,
      body: `<div class="done-box"><span class="done-ico" aria-hidden="true">${icon('check')}</span>
        <p dir="auto"><strong>${esc(post.title)}</strong></p>
        ${extra.status === 'published' ? `<p class="share-url" dir="ltr">${esc(link)}</p>` : `<p>${esc(t('review_explain'))}</p>`}</div>`,
      actions: extra.status === 'published'
        ? [{ label: t('copy_link'), value: 'copy' }, { label: t('write_another'), value: 'new' }, { label: t(later ? 'preview' : 'view_article'), value: 'view', kind: 'primary' }]
        : [{ label: t('write_another'), value: 'new' }, { label: t('all_articles'), value: 'list', kind: 'primary' }],
    });
    if (choice === 'copy') { await copyText(link); go('/studio/posts', true); }
    else if (choice === 'new') go('/studio/write', true);
    else if (choice === 'view') go('/article/' + post.slug, true);
    else if (choice === 'list') go('/studio/posts', true);
    else box.querySelector('[data-primary] span').textContent = primaryLabel();
  }

  function celebrate() {
    if (document.documentElement.hasAttribute('data-reduce-motion')) return;
    const burst = document.createElement('div');
    burst.className = 'burst';
    burst.setAttribute('aria-hidden', 'true');
    burst.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--a:${(i * 360) / 28}deg;--d:${120 + (i % 5) * 40}px;--h:${(i * 47) % 360}"></i>`).join('');
    document.body.append(burst);
    setTimeout(() => burst.remove(), 1400);
  }

  function preview() {
    const d = collect();
    const color = app.sections.find(s => s.id === d.section_id)?.color;
    modal({
      title: t('preview'), wide: true,
      body: `<article class="article preview-article" lang="${d.lang}" dir="${d.lang === 'dv' ? 'rtl' : 'ltr'}">
        <figure class="art-cover"><img src="${esc(d.cover_url || coverArt(d.title || 'new', color))}" alt="${esc(d.cover_url ? d.cover_alt : '')}"></figure>
        <header class="art-head"><h1>${esc(d.title || t('untitled'))}</h1>
          <p class="meta art-date">${postedHtml(post?.published_at || new Date().toISOString())}</p>
          <div class="byline"><div><p class="by">${esc(nameOf(post?.author || profile()))}</p></div></div></header>
        <div class="prose">${markBlockLanguage(sanitizeHtml(d.body))}</div></article>`,
    });
  }

  // ----- Events -----
  // A title that reads like article text (very long, or more than one
  // sentence) gets a spoken warning and a button that moves it into the text.
  const hintEl = $('#w-title-hint', box);
  const looksLikeText = v => titleFrom(v).long || /[.!?؟]\s+\S/.test(v.trim());
  function checkTitle() {
    const show = looksLikeText(titleEl.value);
    if (show === !!hintEl.firstChild) return;
    hintEl.innerHTML = show ? `<p>${icon('alert')}<span>${esc(t('title_looks_long'))}</span></p>
      <button type="button" class="btn small" data-act="title-to-text">${icon('arrow', 'flip')}<span>${esc(t('move_to_text'))}</span></button>` : '';
  }
  titleEl.addEventListener('input', () => { grow(); changed(); checkTitle(); if (!state.cover_url) paintCover(); });
  checkTitle();
  // A paragraph pasted into the title is never cut short: the whole text goes
  // to the top of the article, and the title becomes its first sentence.
  titleEl.addEventListener('paste', e => {
    const lines = (e.clipboardData?.getData('text/plain') || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length || (lines.length === 1 && titleEl.value.length + lines[0].length <= TITLE_MAX)) return;
    e.preventDefault();
    const made = titleFrom(lines[0]);
    const rest = made.long ? lines : lines.slice(1);
    titleEl.setRangeText(made.title, titleEl.selectionStart, titleEl.selectionEnd, 'end');
    const moved = rest.map(l => `<p>${esc(l)}</p>`).join('');
    editor.setHTML(moved + (editor.el.textContent.trim() ? editor.getHTML() : ''));
    titleEl.dispatchEvent(new Event('input', { bubbles: true }));
    if (rest.length) announce(t('title_moved'));
  });
  requestAnimationFrame(grow);
  form.addEventListener('input', e => { if (e.target.name && e.target.name !== 'at') changed(); });
  form.addEventListener('change', e => {
    if (e.target.name === 'section') { state.section_id = e.target.value; if (!state.cover_url) paintCover(); changed(); }
    if (e.target.name === 'when') {
      state.when = e.target.value;
      $('[data-at]', box).hidden = state.when !== 'later';
      box.querySelector('[data-primary] span').textContent = primaryLabel();
      if (state.when === 'later') form.elements.at.focus();
    }
    if (['breaking', 'featured'].includes(e.target.name)) changed();
  });
  form.addEventListener('submit', e => { e.preventDefault(); publish(); });
  box.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'title-to-text') {
      const text = titleEl.value.trim();
      editor.setHTML(`<p>${esc(text)}</p>` + (editor.el.textContent.trim() ? editor.getHTML() : ''));
      titleEl.value = '';
      titleEl.dispatchEvent(new Event('input', { bubbles: true }));
      titleEl.focus();
      announce(t('title_moved_back'));
      return;
    }
    if (act === 'cover') coverInput.click();
    if (act === 'uncover') { state.cover_url = null; state.cover_alt = ''; paintCover(); changed(); }
    if (act === 'preview') preview();
    if (act === 'save') {
      try { await save(); toast(t('saved_changes')); } catch { return; /* shown already */ }
      if (isLiveNow()) syncChannel(post.id, 'update');
    }
    if (act === 'delete' && post) {
      if (!(await confirmDialog(t('confirm_delete_post', { title: post.title || t('untitled') }), t('delete'), true))) return;
      clearTimeout(timer);
      try {
        await syncChannel(post.id, 'remove');
        await app.store.deletePost(post.id);
      } catch { toast(t('delete_failed'), 'error'); return; }
      dirty = false;
      local.remove(backupKey);
      showToast(t('post_deleted'));
      app.flash = t('post_deleted');
      go('/studio/posts', true);
    }
    if (act === 'restore') {
      titleEl.value = backup.title || '';
      editor.setHTML(backup.body);
      box.querySelector('.restore').remove();
      grow(); changed();
      toast(t('restored'));
    }
    if (act === 'discard') { local.remove(backupKey); box.querySelector('.restore').remove(); }
  });
  form.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save().then(() => toast(t('saved_changes'))).catch(() => {}); }
  });

  // Warn before leaving with unsaved changes to a live article.
  const beforeUnload = e => { if (dirty && isLiveNow()) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', beforeUnload);
  const observer = new MutationObserver(() => {
    if (!document.contains(form)) {
      removeEventListener('beforeunload', beforeUnload);
      observer.disconnect();
      if (dirty && !isLiveNow()) save({ quiet: true }).catch(() => {});
    }
  });
  observer.observe(document.getElementById('main'), { childList: true });

  (post ? editor : titleEl).focus();
}
