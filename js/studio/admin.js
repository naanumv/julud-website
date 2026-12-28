// Owner tools: people and permissions, sections and pages, site settings.
import { app, avatar, session, setMeta, reloadStructure, sectionName, pageTitle, isOwner } from '../app.js';
import { esc, icon, toast, modal, confirmDialog, slugify, fmtDate, copyText, announce, squarePhoto, $ } from '../ui.js';
import { t } from '../i18n.js';
import { url, go } from '../router.js';
import { coverArt } from '../art.js';
import { createEditor, attachThaana } from './editor.js';
import { profileFieldsHtml, wireProfileFields, readProfileFields, photoWaits } from './profile-form.js';

const COLORS = ['#d8342c', '#2c8a57', '#3b46a8', '#8b3a78', '#1a6fa8', '#c46a12', '#0e7c7b', '#b8326f', '#5b4bc4', '#7a6a12', '#2f5d8a', '#a14a2a'];

const refresh = async () => { await reloadStructure(); app.refreshChrome(); };
const errorText = e => t({ email_taken: 'email_taken', not_self: 'not_self', duplicate: 'duplicate_link' }[e.message] || 'something_wrong');

// ----- People -----
export async function peopleView(box) {
  setMeta(t('people'));
  const paint = async () => {
    const people = await app.store.listPeople();
    box.innerHTML = `
    <header class="studio-head row">
      <div><h1 tabindex="-1">${esc(t('people'))}</h1><p class="hint">${esc(t('people_intro'))}</p></div>
      <button type="button" class="btn primary" data-act="add">${icon('plus')}<span>${esc(t('add_person'))}</span></button>
    </header>
    <dl class="role-help">
      <div><dt>${esc(t('role_owner'))}</dt><dd>${esc(t('role_owner_text'))}</dd></div>
      <div><dt>${esc(t('role_editor'))}</dt><dd>${esc(t('role_editor_text'))}</dd></div>
      <div><dt>${esc(t('role_writer'))}</dt><dd>${esc(t('role_writer_text'))}</dd></div>
    </dl>
    <ul class="people">${people.map(p => `
      <li class="person">
        ${avatar(p, 'big')}
        <div class="person-info">
          <h2>${esc(p.display_name)}${p.id === session().user.id ? ` <small>(${esc(t('you'))})</small>` : ''}</h2>
          <p class="meta">${p.title ? `<span dir="auto">${esc(p.title)}</span><span class="dot" aria-hidden="true">·</span>` : ''}<span dir="ltr">${esc(p.email)}</span></p>
          <p><span class="status role-${esc(p.role)}">${esc(t('role_' + p.role))}</span>
            ${p.role === 'writer' ? `<span class="hint">${esc(t(p.can_publish ? 'can_publish_yes' : 'can_publish_no'))}</span>` : ''}</p>
        </div>
        ${p.id === session().user.id ? `<a class="btn small" href="${url('/studio/profile')}">${icon('edit')}<span>${esc(t('edit_my_profile'))}</span></a>` : p.role === 'owner' ? '' : `
        <div class="row-btns">
          <button type="button" class="btn small" data-act="edit" data-id="${esc(p.id)}">${icon('edit')}<span>${esc(t('change'))}</span></button>
          ${app.store.mode === 'live' ? `<button type="button" class="btn small ghost" data-act="password" data-id="${esc(p.id)}">${icon('keyboard')}<span>${esc(t('new_password'))}</span></button>` : ''}
          <button type="button" class="btn small ghost danger" data-act="remove" data-id="${esc(p.id)}">${icon('trash')}<span>${esc(t('remove'))}</span></button>
        </div>`}
      </li>`).join('')}</ul>`;
    return people;
  };
  let people = await paint();

  const roleFields = (p = {}) => `
    <fieldset class="opts"><legend>${esc(t('role'))}</legend>
      <label class="opt"><input type="radio" name="role" value="writer" ${p.role !== 'editor' ? 'checked' : ''}><span><strong>${esc(t('role_writer'))}</strong> · ${esc(t('role_writer_text'))}</span></label>
      <label class="opt"><input type="radio" name="role" value="editor" ${p.role === 'editor' ? 'checked' : ''}><span><strong>${esc(t('role_editor'))}</strong> · ${esc(t('role_editor_text'))}</span></label>
    </fieldset>
    <label class="switch"><input type="checkbox" name="can_publish" ${p.can_publish ? 'checked' : ''}><span>${esc(t('writer_can_publish'))}</span></label>`;
  const newPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');

  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const person = people.find(p => p.id === b.dataset.id);
    try {
      if (b.dataset.act === 'add') {
        const pw = newPassword();
        let photo;
        const data = await modal({
          title: t('add_person'), wide: true,
          body: `
            <label class="field"><span>${esc(t('email'))}</span><input id="np-email" type="email" required dir="ltr"></label>
            ${app.store.mode === 'live' ? `<label class="field"><span>${esc(t('first_password'))}</span><input id="np-pass" value="${pw}" required minlength="8" dir="ltr"><small>${esc(t('first_password_hint'))}</small></label>` : ''}
            ${roleFields()}
            <h3>${esc(t('public_profile'))}</h3>
            <p class="hint">${esc(t('public_profile_hint'))}</p>
            ${profileFieldsHtml({}, 'np')}`,
          actions: [{ label: t('cancel'), value: null }, {
            label: t('add_person'), kind: 'primary',
            validate: d => {
              const ok = /\S+@\S+\.\S+/.test(d.querySelector('#np-email').value) && (!d.querySelector('#np-pass') || d.querySelector('#np-pass').value.length >= 8);
              if (!ok) { toast(t('fill_person'), 'error'); return false; }
              d.profile = readProfileFields(d, photo);
              return !!d.profile;
            },
            value: d => ({
              ...d.profile, email: d.querySelector('#np-email').value.trim(), password: d.querySelector('#np-pass')?.value,
              role: d.querySelector('[name=role]:checked').value, can_publish: d.querySelector('[name=can_publish]').checked,
            }),
          }],
          onOpen: d => { photo = wireProfileFields(d, blob => app.store.uploadImage(blob)); },
        });
        if (!data) return;
        await app.store.people('create', data);
        people = await paint();
        if (data.password) {
          await modal({
            title: t('person_added'),
            body: `<p>${esc(t('person_added_text', { name: data.display_name }))}</p>
              <dl class="keys"><div><dt>${esc(t('email'))}</dt><dd dir="ltr">${esc(data.email)}</dd></div><div><dt>${esc(t('first_password'))}</dt><dd dir="ltr"><code>${esc(data.password)}</code></dd></div></dl>
              <button type="button" class="btn" data-copy>${icon('copy')}<span>${esc(t('copy_details'))}</span></button>`,
            onOpen: d => d.querySelector('[data-copy]').addEventListener('click', () => copyText(`${location.origin}/login\n${data.email}\n${data.password}`)),
          });
        } else toast(t('person_added'));
      }
      if (b.dataset.act === 'edit') {
        let photo;
        const data = await modal({
          title: t('change_person', { name: person.display_name }), wide: true,
          body: `${roleFields(person)}<h3>${esc(t('public_profile'))}</h3>${profileFieldsHtml(person, 'ep')}`,
          actions: [{ label: t('cancel'), value: null }, {
            label: t('save'), kind: 'primary',
            validate: d => { d.profile = readProfileFields(d, photo); return !!d.profile; },
            value: d => ({ ...d.profile, id: person.id, role: d.querySelector('[name=role]:checked').value, can_publish: d.querySelector('[name=can_publish]').checked, waits: photoWaits(d) }),
          }],
          onOpen: d => { photo = wireProfileFields(d, blob => app.store.uploadImage(blob)); },
        });
        if (!data) return;
        const { waits, ...changes } = data;
        await app.store.people('update', changes);
        people = await paint();
        toast(t(waits ? 'photo_waits_description' : 'saved_changes'));
      }
      if (b.dataset.act === 'password') {
        const pw = newPassword();
        const ok = await confirmDialog(t('confirm_new_password', { name: person.display_name }), t('new_password'));
        if (!ok) return;
        await app.store.people('password', { id: person.id, password: pw });
        await modal({
          title: t('new_password'),
          body: `<p>${esc(t('new_password_text', { name: person.display_name }))}</p><p dir="ltr"><code class="big-code">${esc(pw)}</code></p>`,
          actions: [{ label: t('copy'), value: () => copyText(pw) }, { label: t('done'), value: null, kind: 'primary' }],
        });
      }
      if (b.dataset.act === 'remove') {
        if (!(await confirmDialog(t('confirm_remove_person', { name: person.display_name }), t('remove'), true))) return;
        await app.store.people('remove', { id: person.id });
        people = await paint();
        toast(t('person_removed'));
      }
    } catch (err) { toast(errorText(err), 'error'); }
  });
}

// ----- Sections and pages -----
export async function structureView(box) {
  setMeta(t('sections_pages'));
  const paint = async () => {
    const pages = await app.store.listPages({ all: true });
    box.innerHTML = `
    <header class="studio-head"><h1 tabindex="-1">${esc(t('sections_pages'))}</h1><p class="hint">${esc(t('structure_intro'))}</p></header>
    <section class="panel" aria-labelledby="sx-h">
      <div class="panel-head"><h2 id="sx-h">${esc(t('sections'))}</h2>
        <button type="button" class="btn primary small" data-act="add-section">${icon('plus')}<span>${esc(t('add_section'))}</span></button></div>
      <ul class="struct-list">${app.sections.map((s, i) => `
        <li style="--c:${esc(s.color)}">
          <span class="sw big" aria-hidden="true"></span>
          <div class="grow"><h3>${esc(sectionName(s))}</h3><p class="meta">${esc(s.name_en)}${s.name_dv ? ` · <span lang="dv">${esc(s.name_dv)}</span>` : ''} · ${esc(t(s.in_menu ? 'in_menu' : 'not_in_menu'))}</p></div>
          <div class="row-btns">
            <button type="button" class="btn small ghost icon-only" data-act="up" data-id="${esc(s.id)}" ${i === 0 ? 'disabled' : ''} aria-label="${esc(t('move_up', { name: sectionName(s) }))}">${icon('up')}</button>
            <button type="button" class="btn small ghost icon-only" data-act="down" data-id="${esc(s.id)}" ${i === app.sections.length - 1 ? 'disabled' : ''} aria-label="${esc(t('move_down', { name: sectionName(s) }))}">${icon('down')}</button>
            <button type="button" class="btn small" data-act="edit-section" data-id="${esc(s.id)}">${icon('edit')}<span>${esc(t('change'))}</span></button>
            <button type="button" class="btn small ghost danger" data-act="delete-section" data-id="${esc(s.id)}">${icon('trash')}<span>${esc(t('delete'))}</span></button>
          </div>
        </li>`).join('')}</ul>
    </section>
    <section class="panel" aria-labelledby="pg-h">
      <div class="panel-head"><h2 id="pg-h">${esc(t('pages'))}</h2>
        <a class="btn primary small" href="${url('/studio/page/new')}">${icon('plus')}<span>${esc(t('add_page'))}</span></a></div>
      ${pages.length ? `<ul class="struct-list">${pages.map(p => `
        <li>
          <span class="sw big" style="--c:#a10103" aria-hidden="true"></span>
          <div class="grow"><h3 dir="auto">${esc(pageTitle(p))}</h3><p class="meta">${esc(t(p.published ? 'status_published' : 'status_draft'))}${p.in_menu ? ' · ' + esc(t('in_menu')) : ''}${p.in_footer ? ' · ' + esc(t('in_footer')) : ''}</p></div>
          <div class="row-btns">
            <a class="btn small" href="${url('/studio/page/' + p.id)}">${icon('edit')}<span>${esc(t('edit'))}</span></a>
            <a class="btn small ghost" href="${url('/page/' + p.slug)}">${icon('eye')}<span>${esc(t('view'))}</span></a>
            <button type="button" class="btn small ghost danger" data-act="delete-page" data-id="${esc(p.id)}" data-title="${esc(pageTitle(p))}">${icon('trash')}<span>${esc(t('delete'))}</span></button>
          </div>
        </li>`).join('')}</ul>` : `<p class="empty-line">${esc(t('no_pages'))}</p>`}
    </section>`;
  };
  await paint();

  const sectionForm = (s = {}) => `
    <div class="two">
      <label class="field"><span>${esc(t('name_english'))}</span><input id="sf-en" value="${esc(s.name_en || '')}" required dir="ltr"></label>
      <label class="field"><span>${esc(t('name_dhivehi'))}</span><input id="sf-dv" value="${esc(s.name_dv || '')}" dir="rtl" lang="dv"></label>
    </div>
    <div class="two">
      <label class="field"><span>${esc(t('description_english'))}</span><textarea id="sf-den" rows="2" dir="ltr">${esc(s.description_en || '')}</textarea></label>
      <label class="field"><span>${esc(t('description_dhivehi'))}</span><textarea id="sf-ddv" rows="2" dir="rtl" lang="dv">${esc(s.description_dv || '')}</textarea></label>
    </div>
    <fieldset class="opts swatches"><legend>${esc(t('colour'))}</legend>
      ${COLORS.map((c, i) => `<label class="swatch" style="--c:${c}"><input type="radio" name="color" value="${c}" ${(s.color || COLORS[app.sections.length % COLORS.length]) === c ? 'checked' : ''} aria-label="${esc(t('colour_n', { n: i + 1 }))}"><span></span></label>`).join('')}
    </fieldset>
    <label class="switch"><input type="checkbox" id="sf-menu" ${s.in_menu === false ? '' : 'checked'}><span>${esc(t('show_in_menu'))}</span></label>
    <img class="dlg-preview" data-prev src="${esc(coverArt('section-preview', s.color || COLORS[0]))}" alt="">
    <p class="hint">${esc(t('auto_layout_hint'))}</p>`;
  const readSection = d => ({
    name_en: d.querySelector('#sf-en').value.trim(), name_dv: d.querySelector('#sf-dv').value.trim(),
    description_en: d.querySelector('#sf-den').value.trim(), description_dv: d.querySelector('#sf-ddv').value.trim(),
    color: d.querySelector('[name=color]:checked').value, in_menu: d.querySelector('#sf-menu').checked,
  });
  const sectionDialog = s => modal({
    title: t(s ? 'change_section' : 'add_section'), body: sectionForm(s), wide: true,
    actions: [{ label: t('cancel'), value: null }, {
      label: t('save'), kind: 'primary',
      validate: d => { const ok = !!d.querySelector('#sf-en').value.trim(); if (!ok) { toast(t('name_needed'), 'error'); d.querySelector('#sf-en').focus(); } return ok; },
      value: readSection,
    }],
    onOpen: d => {
      attachThaana(d.querySelector('#sf-dv'));
      attachThaana(d.querySelector('#sf-ddv'));
      d.addEventListener('change', () => { d.querySelector('[data-prev]').src = coverArt('section-preview', d.querySelector('[name=color]:checked').value); });
    },
  });

  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const s = app.sections.find(x => x.id === b.dataset.id);
    try {
      if (b.dataset.act === 'add-section') {
        const data = await sectionDialog();
        if (!data) return;
        await app.store.saveSection({ ...data, slug: slugify(data.name_en), position: app.sections.length });
        await refresh(); await paint(); toast(t('section_added'));
      }
      if (b.dataset.act === 'edit-section') {
        const data = await sectionDialog(s);
        if (!data) return;
        await app.store.saveSection({ id: s.id, ...data });
        await refresh(); await paint(); toast(t('saved_changes'));
      }
      if (b.dataset.act === 'delete-section') {
        if (!(await confirmDialog(t('confirm_delete_section', { name: sectionName(s) }), t('delete'), true))) return;
        await app.store.deleteSection(s.id);
        await refresh(); await paint(); toast(t('section_deleted'));
      }
      if (b.dataset.act === 'up' || b.dataset.act === 'down') {
        const i = app.sections.indexOf(s);
        const other = app.sections[i + (b.dataset.act === 'up' ? -1 : 1)];
        await Promise.all([app.store.saveSection({ id: s.id, position: other.position }), app.store.saveSection({ id: other.id, position: s.position })]);
        await refresh(); await paint();
        box.querySelector(`[data-act="${b.dataset.act}"][data-id="${s.id}"]`)?.focus();
        toast(t('moved'));
      }
      if (b.dataset.act === 'delete-page') {
        if (!(await confirmDialog(t('confirm_delete_page', { title: b.dataset.title }), t('delete'), true))) return;
        await app.store.deletePage(b.dataset.id);
        await refresh(); await paint(); toast(t('page_deleted'));
      }
    } catch (err) { toast(errorText(err), 'error'); }
  });
}

// ----- Page editor (English and Dhivehi versions of the same page) -----
export async function pageEditView(box, id) {
  const pages = await app.store.listPages({ all: true });
  const page = id && id !== 'new' ? pages.find(p => p.id === id) : null;
  const versions = { en: { title: page?.title || '', body: page?.body || '' }, dv: { title: page?.title_dv || '', body: page?.body_dv || '' } };
  let editing = 'en';
  setMeta(page ? page.title : t('add_page'));
  box.innerHTML = `
  <form class="writer page-writer" novalidate>
    <div class="writer-top"><a class="btn ghost small" href="${url('/studio/structure')}">${icon('arrow', 'flip back')}<span>${esc(t('sections_pages'))}</span></a></div>
    <h1 tabindex="-1">${esc(page ? t('edit_page') : t('add_page'))}</h1>
    <div class="seg" role="group" aria-label="${esc(t('page_version'))}">
      <button type="button" data-v="en" aria-pressed="true">${esc(t('english_version'))}</button>
      <button type="button" data-v="dv" aria-pressed="false" lang="dv">${esc(t('dhivehi_version'))}</button>
    </div>
    <p class="hint" data-vhint>${esc(t('page_version_hint'))}</p>
    <label class="sr-only" for="pg-title">${esc(t('title'))}</label>
    <input id="pg-title" class="title-input" value="${esc(versions.en.title)}" placeholder="${esc(t('page_title_placeholder'))}" dir="auto" maxlength="120">
    <div class="editor-wrap" data-editor></div>
    <div class="side-group inline">
      <label class="switch"><input type="checkbox" name="published" ${page?.published === false ? '' : 'checked'}><span>${esc(t('page_visible'))}</span></label>
      <label class="switch"><input type="checkbox" name="in_menu" ${page?.in_menu ? 'checked' : ''}><span>${esc(t('show_in_menu'))}</span></label>
      <label class="switch"><input type="checkbox" name="in_footer" ${page?.in_footer === false ? '' : 'checked'}><span>${esc(t('show_in_footer'))}</span></label>
    </div>
    <div class="writer-bar"><p class="hint">${page ? esc(t('updated_on', { date: fmtDate(page.updated_at) })) : ''}</p>
      <button class="btn primary">${icon('check')}<span>${esc(t('save_page'))}</span></button></div>
  </form>`;
  const form = $('form', box);
  const titleEl = $('#pg-title', box);
  attachThaana(titleEl);
  const editor = createEditor($('[data-editor]', box), { html: versions.en.body, label: t('page_text'), placeholder: t('body_placeholder'), upload: b => app.store.uploadImage(b) });
  const keep = () => { versions[editing] = { title: titleEl.value.trim(), body: editor.getHTML() }; };
  box.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.v === editing) return;
    keep();
    editing = b.dataset.v;
    box.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b));
    titleEl.value = versions[editing].title;
    editor.setHTML(versions[editing].body);
    titleEl.focus();
    announce(t(editing === 'dv' ? 'editing_dhivehi' : 'editing_english'));
  }));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    keep();
    if (!versions.en.title) {
      toast(t('english_title_needed'), 'error');
      if (editing !== 'en') box.querySelector('[data-v="en"]').click();
      titleEl.focus();
      return;
    }
    // A visible page needs every picture described; a hidden one can wait.
    const bare = html => [...new DOMParser().parseFromString(html || '', 'text/html').querySelectorAll('img')].some(i => (i.getAttribute('alt') || '').trim().length < 3);
    if (form.elements.published.checked && (bare(versions.en.body) || bare(versions.dv.body))) {
      toast(t('page_pictures_need_description'), 'error');
      editor.el.focus();
      return;
    }
    try {
      await app.store.savePage({
        ...(page ? { id: page.id } : { slug: slugify(versions.en.title), position: pages.length }),
        title: versions.en.title, body: versions.en.body, title_dv: versions.dv.title, body_dv: versions.dv.body,
        published: form.elements.published.checked, in_menu: form.elements.in_menu.checked, in_footer: form.elements.in_footer.checked,
      });
      await refresh();
      toast(t('page_saved'));
      go('/studio/structure');
    } catch (err) { toast(errorText(err), 'error'); }
  });
  titleEl.focus();
}

// ----- Telegram and Viber channel lists (owner only) -----
// The channels new articles are posted to. Each change is saved at once and
// its answer appears (and is read out) under the list; the Save settings
// button is not needed. Telegram channels are added by name once the bot is an
// admin there; Viber channels by the channel's own token, which never comes back.
const CHANNEL_ERRORS = {
  bad_name: 'channel_err_name', missing: 'channel_err_missing', not_admin: 'channel_err_not_admin', not_channel: 'channel_err_not_channel',
  already: 'channel_err_already', no_table: 'channel_err_setup', bad_title: 'channel_err_title', not_set_up: 'bot_err_not_set_up', telegram: 'bot_err_telegram',
  not_allowed: 'bot_err_not_allowed', bad_token: 'viber_err_token', token_refused: 'viber_err_refused', no_admin: 'viber_err_no_admin',
};
const channelError = e => t(CHANNEL_ERRORS[e.message] || 'bot_connect_failed');

const CHANNEL_KINDS = {
  telegram: {
    title: 'channels_title', how: 'channel_how', addLabel: 'channel_add_label', addHint: 'channel_add_hint', placeholder: '@', field: 'chat',
    load: async () => { const out = await app.store.telegramChannels(); return { list: out.channels, bot: out.bot }; },
    act: (action, fields) => app.store.channelAction(action, fields),
    where: c => c.username ? '@' + c.username : t('channel_private'),
    problem: { missing: 'channel_state_missing', not_admin: 'channel_state_not_admin' },
  },
  viber: {
    title: 'viber_channels_title', how: 'viber_how', addLabel: 'viber_add_label', addHint: 'viber_add_hint', placeholder: '', field: 'token',
    load: async () => ({ list: (await app.store.viberChannels()).channels }),
    act: (action, fields) => app.store.viberAction(action, fields),
    where: () => '',
    problem: { token_refused: 'viber_state_refused', no_admin: 'viber_state_no_admin' },
    // Which superadmin the channel's posts are sent as.
    extra: c => c.admins.length ? `<label class="field channel-sender"><span>${esc(t('viber_sender_one', { name: c.title }))}</span>
      <select data-act="sender">${c.admins.map(a => `<option value="${esc(a.id)}" ${a.id === c.sender ? 'selected' : ''}>${esc(a.name || a.id)}</option>`).join('')}</select></label>` : '',
  },
};

function channelSection(kind) {
  const k = CHANNEL_KINDS[kind];
  return `<section class="channels" data-channel-kind="${kind}" aria-labelledby="${kind}-channels-title">
    <h2 class="opts-sub" id="${kind}-channels-title">${esc(t(k.title))}</h2>
    <p class="hint" data-channel-how>${esc(t(k.how, { bot: t('channel_the_bot') }))}</p>
    <ul class="channel-list" data-channels aria-busy="true"><li class="hint">${esc(t('channel_loading'))}</li></ul>
    <div class="channel-add">
      <label class="field"><span>${esc(t(k.addLabel))}</span><input data-channel-new dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${k.placeholder}" aria-describedby="${kind}-add-hint"><small id="${kind}-add-hint">${esc(t(k.addHint))}</small></label>
      <button type="button" class="btn" data-channel-add>${icon('plus')}<span>${esc(t('channel_add'))}</span></button>
    </div>
    <p class="inline-result" role="status" data-channel-result></p>
  </section>`;
}

function wireChannels(section) {
  const k = CHANNEL_KINDS[section.dataset.channelKind];
  const list = section.querySelector('[data-channels]');
  const input = section.querySelector('[data-channel-new]');
  const addBtn = section.querySelector('[data-channel-add]');
  const result = section.querySelector('[data-channel-result]');
  const say = (cls, text) => { result.className = 'inline-result ' + cls; result.textContent = text; };
  const state = c => t(k.problem[c.state] || (c.active ? 'channel_state_on' : 'channel_state_off'));
  let channels = [];

  const draw = () => {
    list.removeAttribute('aria-busy');
    list.innerHTML = channels.length ? channels.map(c => `
      <li class="channel ${c.state !== 'ok' ? 'needs-bot' : ''}" data-id="${esc(c.id)}">
        <div class="channel-text">
          <strong dir="auto">${esc(c.title)}</strong>
          ${k.where(c) ? `<span class="channel-where" dir="ltr">${esc(k.where(c))}</span>` : ''}
          <span class="channel-state ${c.state !== 'ok' ? 'warn' : c.active ? 'on' : ''}">${esc(state(c))}</span>
        </div>
        <label class="switch"><input type="checkbox" role="switch" data-act="switch" ${c.active ? 'checked' : ''} aria-label="${esc(t('channel_switch_one', { name: c.title }))}"><span aria-hidden="true">${esc(t('channel_switch'))}</span></label>
        ${k.extra ? k.extra(c) : ''}
        <div class="row-btns">
          <button type="button" class="btn ghost" data-act="rename" aria-label="${esc(t('channel_rename_one', { name: c.title }))}">${icon('edit')}<span>${esc(t('channel_rename'))}</span></button>
          <button type="button" class="btn ghost danger" data-act="remove" aria-label="${esc(t('channel_remove_one', { name: c.title }))}">${icon('trash')}<span>${esc(t('remove'))}</span></button>
        </div>
      </li>`).join('') : `<li class="hint">${esc(t('channel_none'))}</li>`;
  };
  const load = async () => {
    const out = await k.load();
    channels = out.list;
    if (out.bot) section.querySelector('[data-channel-how]').textContent = t(k.how, { bot: '@' + out.bot });
    draw();
  };
  // After a change, focus goes back to the same control in the redrawn list.
  const refocus = (id, act) => ([...list.querySelectorAll('[data-id]')].find(li => li.dataset.id === id)?.querySelector(`[data-act="${act}"]`) || input).focus();
  const find = el => channels.find(x => x.id === el.closest('[data-id]').dataset.id);

  load().catch(e => { list.removeAttribute('aria-busy'); list.innerHTML = ''; say('error', channelError(e)); });

  const add = async () => {
    const value = input.value.trim();
    if (!value) { say('error', t(k.field === 'token' ? 'viber_err_token' : 'channel_err_name')); input.focus(); return; }
    addBtn.setAttribute('aria-busy', 'true');
    addBtn.disabled = true;
    say('', t('channel_adding'));
    try {
      const out = await k.act('add', { [k.field]: value });
      input.value = '';
      await load();
      say('ok', t('channel_added', { name: out.title || value }));
    } catch (e) { say('error', channelError(e)); }
    addBtn.disabled = false;
    addBtn.removeAttribute('aria-busy');
    input.focus();
  };
  addBtn.addEventListener('click', add);
  // Enter in this box adds the channel; it does not save the whole page.
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  list.addEventListener('change', async e => {
    const el = e.target.closest('[data-act="switch"], [data-act="sender"]');
    if (!el) return;
    const c = find(el);
    el.setAttribute('aria-busy', 'true');
    if (el.dataset.act === 'switch') {
      const active = el.checked;
      try {
        await k.act('switch', { id: c.id, active });
        c.active = active;
        draw();
        say('ok', t(active ? 'channel_now_on' : 'channel_now_off', { name: c.title }));
      } catch (err) { el.checked = !active; say('error', channelError(err)); }
    } else {
      try {
        await k.act('sender', { id: c.id, sender: el.value });
        c.sender = el.value;
        draw();
        say('ok', t('viber_sender_saved', { name: c.admins.find(a => a.id === c.sender)?.name || '', channel: c.title }));
      } catch (err) { el.value = c.sender; say('error', channelError(err)); }
    }
    el.removeAttribute('aria-busy');
    refocus(c.id, el.dataset.act);
  });

  list.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const c = find(btn);
    if (btn.dataset.act === 'rename') {
      const title = await modal({
        title: t('channel_rename_one', { name: c.title }),
        body: `<label class="field"><span>${esc(t('channel_name'))}</span><input name="channel_title" value="${esc(c.title)}" maxlength="80" dir="auto" required><small>${esc(t('channel_name_hint'))}</small></label>`,
        actions: [{ label: t('cancel'), value: null }, {
          label: t('save'), kind: 'primary', value: dlg => dlg.querySelector('[name="channel_title"]').value.trim(),
          validate: dlg => !!dlg.querySelector('[name="channel_title"]').value.trim(),
        }],
        onOpen: dlg => {
          const field = dlg.querySelector('[name="channel_title"]');
          field.select();
          // Enter saves the new name.
          field.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); dlg.querySelector('.modal-actions .primary').click(); } });
        },
      });
      if (!title || title === c.title) return;
      try {
        await k.act('rename', { id: c.id, title });
        c.title = title;
        draw();
        say('ok', t('channel_renamed', { name: title }));
      } catch (err) { say('error', channelError(err)); }
      refocus(c.id, 'rename');
    } else if (btn.dataset.act === 'remove') {
      if (!(await confirmDialog(t('channel_remove_confirm', { name: c.title }), t('remove'), true))) return;
      try {
        await k.act('remove', { id: c.id });
        channels = channels.filter(x => x !== c);
        draw();
        say('ok', t('channel_removed', { name: c.title }));
      } catch (err) { say('error', channelError(err)); }
      input.focus();
    }
  });
}

// ----- Site settings -----
export async function siteView(box) {
  setMeta(t('site_settings'));
  const s = app.settings;
  const soc = s.social || {};
  const SOCIAL = ['facebook', 'x', 'instagram', 'youtube', 'telegram', 'whatsapp', 'tiktok'];
  box.innerHTML = `
  <header class="studio-head"><h1 tabindex="-1">${esc(t('site_settings'))}</h1><p class="hint">${esc(t('site_intro'))}</p></header>
  <form class="panel stack-form" novalidate>
    <label class="field"><span>${esc(t('site_name'))}</span><input name="site_name" value="${esc(s.site_name)}" required maxlength="40" dir="auto"></label>
    <fieldset class="opts"><legend>${esc(t('site_logo'))}</legend>
      <div class="photo-row">
        <div class="logo-preview" data-logo>${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="${esc(s.logo_alt || t('current_logo'))}">` : `<span class="hint">${esc(t('built_in_logo'))}</span>`}</div>
        <div><p class="hint">${esc(t('logo_hint'))}</p>
          <div class="row-btns">
            <button type="button" class="btn" data-act="logo">${icon('image')}<span>${esc(t(s.logo_url ? 'change_logo' : 'upload_logo'))}</span></button>
            ${s.logo_url ? `<button type="button" class="btn ghost danger" data-act="unlogo">${icon('trash')}<span>${esc(t('remove_logo'))}</span></button>` : ''}
          </div></div>
      </div>
      ${s.logo_url ? `<label class="field"><span>${esc(t('logo_description'))}</span><input name="logo_alt" value="${esc(s.logo_alt || '')}" maxlength="200" dir="auto" aria-describedby="logo-alt-hint"><small id="logo-alt-hint">${esc(t(s.logo_alt ? 'logo_description_hint' : 'logo_waits_description'))}</small></label>` : ''}
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-logo-input>
    </fieldset>
    <div class="two">
      <label class="field"><span>${esc(t('tagline_english'))}</span><input name="tagline_en" value="${esc(s.tagline_en)}" maxlength="120" dir="ltr"></label>
      <label class="field"><span>${esc(t('tagline_dhivehi'))}</span><input name="tagline_dv" value="${esc(s.tagline_dv)}" maxlength="120" dir="rtl" lang="dv"></label>
    </div>
    <div class="two">
      <label class="field"><span>${esc(t('about_english'))}</span><textarea name="about_en" rows="4" maxlength="600" dir="ltr">${esc(s.about_en)}</textarea></label>
      <label class="field"><span>${esc(t('about_dhivehi'))}</span><textarea name="about_dv" rows="4" maxlength="600" dir="rtl" lang="dv">${esc(s.about_dv)}</textarea></label>
    </div>
    <label class="field"><span>${esc(t('contact_email'))}</span><input name="contact_email" type="email" value="${esc(s.contact_email)}" dir="ltr"></label>
    <label class="field"><span>${esc(t('contact_phone'))}</span><input name="contact_phone" type="tel" inputmode="tel" maxlength="25" value="${esc(s.contact_phone || '')}" dir="ltr" autocomplete="tel"><small>${esc(t('contact_phone_hint'))}</small></label>
    <fieldset class="opts"><legend>${esc(t('default_language'))}</legend>
      <label class="opt"><input type="radio" name="default_lang" value="en" ${s.default_lang !== 'dv' ? 'checked' : ''}><span>English</span></label>
      <label class="opt"><input type="radio" name="default_lang" value="dv" ${s.default_lang === 'dv' ? 'checked' : ''}><span lang="dv">ދިވެހި</span></label>
    </fieldset>
    <fieldset class="opts"><legend>${esc(t('push_setting'))}</legend>
      <label class="switch"><input type="checkbox" name="push_on" ${s.push_on !== false ? 'checked' : ''}><span>${esc(t('push_toggle'))}</span></label>
      <p class="hint">${esc(t('push_hint'))}</p>
    </fieldset>
    <fieldset class="opts"><legend>${esc(t('telegram_channel'))}</legend>
      <label class="switch"><input type="checkbox" name="telegram_on" ${s.telegram_on !== false ? 'checked' : ''}><span>${esc(t('telegram_toggle'))}</span></label>
      <p class="hint">${esc(t('telegram_hint'))}</p>
      ${isOwner() ? channelSection('telegram') : ''}
      <p class="opts-sub"><strong>${esc(t('tg_bot'))}</strong></p>
      ${isOwner() ? `<label class="switch"><input type="checkbox" role="switch" data-bot-switch disabled><span>${esc(t('bot_switch'))}</span></label>
      <small class="hint">${esc(t('connect_bot_hint'))}</small>
      <p class="inline-result" role="status" data-bot-result></p>` : ''}
    </fieldset>
    <fieldset class="opts"><legend>${esc(t('viber_channel'))}</legend>
      <label class="switch"><input type="checkbox" name="viber_on" ${s.viber_on !== false ? 'checked' : ''}><span>${esc(t('viber_toggle'))}</span></label>
      <p class="hint">${esc(t('viber_hint'))}</p>
      ${isOwner() ? channelSection('viber') : ''}
    </fieldset>
    <fieldset class="opts"><legend>${esc(t('helper_setting'))}</legend>
      <label class="field"><span>${esc(t('helper_name'))}</span><input name="assistant_name" value="${esc(s.assistant_name || '')}" maxlength="30" dir="auto" aria-describedby="helper-name-hint"><small id="helper-name-hint">${esc(t('helper_name_hint'))}</small></label>
    </fieldset>
    <fieldset class="opts"><legend>${esc(t('social_links'))}</legend>
      <p class="hint">${esc(t('social_hint'))}</p>
      <div class="two">${SOCIAL.map(k => `<label class="field"><span>${k === 'x' ? 'X' : k[0].toUpperCase() + k.slice(1)}</span><input name="soc_${k}" type="url" value="${esc(soc[k] || '')}" placeholder="https://" dir="ltr"></label>`).join('')}</div>
    </fieldset>
    <button class="btn primary">${icon('check')}<span>${esc(t('save_settings'))}</span></button>
  </form>`;
  const form = $('form', box);
  form.querySelectorAll('[lang="dv"]').forEach(attachThaana);
  const logoInput = $('[data-logo-input]', box);
  const saveLogo = async logo_url => {
    await app.store.saveSettings(app.settings.logo_alt ? { logo_url, logo_alt: '' } : { logo_url });
    await refresh();
    await siteView(box);
    $('[data-act="logo"]', box).focus();
  };
  $('[data-act="logo"]', box).addEventListener('click', () => logoInput.click());
  logoInput.addEventListener('change', async () => {
    const file = logoInput.files[0];
    logoInput.value = '';
    if (!file || !/^image\/(png|jpe?g|webp)$/.test(file.type)) { if (file) toast(t('image_type_error'), 'error'); return; }
    announce(t('uploading_image'));
    try { await saveLogo(await app.store.uploadImage(await squarePhoto(file, 256))); toast(t('logo_saved_describe')); box.querySelector('[name="logo_alt"]')?.focus(); } catch { toast(t('upload_failed'), 'error'); }
  });
  $('[data-act="unlogo"]', box)?.addEventListener('click', async () => {
    try { await saveLogo(null); toast(t('logo_removed')); } catch { toast(t('something_wrong'), 'error'); }
  });
  // The owner's writing bot switch: shows whether the bot is on now, and the
  // answer to each change appears right under it (and is read out).
  const botSwitch = form.querySelector('[data-bot-switch]');
  if (botSwitch) {
    const botResult = form.querySelector('[data-bot-result]');
    const say = (cls, text) => { botResult.className = 'inline-result ' + cls; botResult.textContent = text; };
    app.store.botStatus().then(st => {
      botSwitch.checked = st.connected;
      botSwitch.disabled = false;
      if (!st.username) say('error', t('bot_err_not_set_up'));
    });
    botSwitch.addEventListener('change', async () => {
      const on = botSwitch.checked;
      botSwitch.setAttribute('aria-busy', 'true');
      say('', t(on ? 'connecting_bot' : 'disconnecting_bot'));
      try {
        const bot = await app.store.setBot(on);
        say('ok', t(on ? 'bot_connected' : 'bot_disconnected', { bot }));
      } catch (e) {
        botSwitch.checked = !on;
        say('error', t({ not_set_up: 'bot_err_not_set_up', telegram: 'bot_err_telegram', not_allowed: 'bot_err_not_allowed' }[e.message] || 'bot_connect_failed'));
      }
      botSwitch.removeAttribute('aria-busy');
    });
  }
  form.querySelectorAll('[data-channel-kind]').forEach(wireChannels);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!form.elements.site_name.value.trim()) { toast(t('name_needed'), 'error'); form.elements.site_name.focus(); return; }
    const phone = form.elements.contact_phone.value.trim();
    if (!/^[+0-9 ()-]{0,25}$/.test(phone)) { toast(t('phone_invalid'), 'error'); form.elements.contact_phone.focus(); return; }
    const social = {};
    for (const k of SOCIAL) {
      const v = form.elements['soc_' + k].value.trim();
      if (v && !/^https:\/\/\S+$/.test(v)) { toast(t('social_invalid'), 'error'); form.elements['soc_' + k].focus(); return; }
      if (v) social[k] = v;
    }
    try {
      await app.store.saveSettings({
        ...(form.elements.logo_alt && (form.elements.logo_alt.value.trim() || form.elements.logo_alt.defaultValue) ? { logo_alt: form.elements.logo_alt.value.trim() } : {}),
        site_name: form.elements.site_name.value.trim(), tagline_en: form.elements.tagline_en.value.trim(), tagline_dv: form.elements.tagline_dv.value.trim(),
        about_en: form.elements.about_en.value.trim(), about_dv: form.elements.about_dv.value.trim(), contact_email: form.elements.contact_email.value.trim(), contact_phone: phone,
        default_lang: form.elements.default_lang.value, social, telegram_on: form.elements.telegram_on.checked, viber_on: form.elements.viber_on.checked, assistant_name: form.elements.assistant_name.value.trim(), push_on: form.elements.push_on.checked,
      });
      await refresh();
      toast(t('settings_saved'));
    } catch (err) { toast(errorText(err), 'error'); }
  });
}
