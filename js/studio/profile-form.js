// Profile details, each with a choice of where it shows (profile and
// articles, profile only, or private), used on My profile and in the owner's
// People tool. Problems are shown right at the field that needs fixing.
import { esc, icon, toast, announce, squarePhoto } from '../ui.js';
import { avatar } from '../app.js';
import { t } from '../i18n.js';
import { attachThaana } from './editor.js';
import { VIS_CHOICES, VIS_DEFAULTS } from '../visibility.js';

const TEXT = [
  ['title', 'profile_title', 'profile_title_hint', 80],
  ['location', 'profile_location', 'profile_location_hint', 80],
  ['website', 'profile_website', 'profile_website_hint', 200],
];

// "Where to show it" for one detail.
const show = (p, key, id, what) => {
  const now = p['vis_' + key] || VIS_DEFAULTS[key];
  return `<div class="field vis-field"><label for="${id}-vis-${key}">${esc(t('vis_where', { what }))}</label>
    <select id="${id}-vis-${key}" name="vis_${key}">${VIS_CHOICES.map(v => `<option value="${v}" ${v === now ? 'selected' : ''}>${esc(t('vis_' + v))}</option>`).join('')}</select></div>`;
};

// The fields, with a unique id prefix so two forms never clash.
export function profileFieldsHtml(p = {}, id = 'pf') {
  const defaults = { ...p };
  return `
  <div class="photo-row profile-photo">
    <div data-photo-preview>${avatar(defaults, 'hero-photo', defaults.avatar_url ? t('photo_of', { name: defaults.display_name || '' }) : '')}</div>
    <div>
      <div class="row-btns">
        <button type="button" class="btn" data-pick-photo>${icon('image')}<span>${esc(t(defaults.avatar_url ? 'change_photo' : 'upload_photo'))}</span></button>
        <button type="button" class="btn ghost danger" data-clear-photo ${defaults.avatar_url ? '' : 'hidden'}>${icon('trash')}<span>${esc(t('remove_photo'))}</span></button>
      </div>
      <label class="field" data-photo-alt-field ${defaults.avatar_url ? '' : 'hidden'}><span>${esc(t('photo_description'))}</span><textarea id="${id}-photo-alt" name="avatar_alt" rows="2" maxlength="300" dir="auto" aria-describedby="${id}-photo-alt-hint">${esc(defaults.avatar_alt || '')}</textarea><small id="${id}-photo-alt-hint">${esc(t('photo_description_hint'))}</small></label>
      ${show(defaults, 'photo', id, t('profile_photo'))}
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-photo-file>
    </div>
  </div>
  <label class="field"><span>${esc(t('display_name'))}</span><input id="${id}-name" name="display_name" value="${esc(defaults.display_name || '')}" required maxlength="80" dir="auto"><small>${esc(t('name_always_public'))}</small></label>
  <div class="field-with-vis">
    <label class="field"><span>${esc(t('short_bio'))}</span><textarea id="${id}-bio" name="bio" rows="3" maxlength="300" dir="auto">${esc(defaults.bio || '')}</textarea><small>${esc(t('short_bio_hint'))}</small></label>
    ${show(defaults, 'bio', id, t('short_bio'))}
  </div>
  ${TEXT.map(([key, label, hint, max]) => `
  <div class="field-with-vis">
    <label class="field"><span>${esc(t(label))}</span><input id="${id}-${key}" name="${key}" value="${esc(defaults[key] || '')}" maxlength="${max}" ${key === 'website' ? 'type="url" placeholder="https://" dir="ltr"' : 'dir="auto"'}><small>${esc(t(hint))}</small></label>
    ${show(defaults, key, id, t(label))}
  </div>`).join('')}`;
}

// Wires the photo buttons and Thaana typing. upload(blob) returns a picture address.
export function wireProfileFields(root, upload) {
  const state = { avatar_url: undefined };
  const file = root.querySelector('[data-photo-file]');
  const preview = root.querySelector('[data-photo-preview]');
  const clear = root.querySelector('[data-clear-photo]');
  const nameInput = root.querySelector('[name="display_name"]');
  const altField = root.querySelector('[data-photo-alt-field]');
  root.querySelectorAll('input[dir="auto"], textarea').forEach(attachThaana);
  root.querySelector('[data-pick-photo]').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) { toast(t('image_type_error'), 'error'); return; }
    announce(t('uploading_image'));
    try {
      state.avatar_url = await upload(await squarePhoto(f));
      preview.innerHTML = avatar({ avatar_url: state.avatar_url }, 'hero-photo', t('photo_of', { name: nameInput.value }));
      clear.hidden = false;
      altField.hidden = false;
      announce(t('photo_ready_describe'));
    } catch { toast(t('upload_failed'), 'error'); }
  });
  clear.addEventListener('click', () => {
    state.avatar_url = null;
    preview.innerHTML = avatar({ display_name: nameInput.value || '?' }, 'hero-photo');
    clear.hidden = true;
    altField.hidden = true;
    altField.querySelector('textarea').value = '';
    announce(t('photo_removed'));
  });
  return state;
}

// Marks one field as needing a fix: the message sits right under the field,
// is linked to it for screen readers, is read out, and the field gets focus.
function fieldError(input, message) {
  const err = document.createElement('p');
  err.className = 'field-error';
  err.id = input.id + '-err';
  err.textContent = message;
  input.closest('.field').after(err);
  input.setAttribute('aria-invalid', 'true');
  input.dataset.hintIds = input.getAttribute('aria-describedby') || '';
  input.setAttribute('aria-describedby', [err.id, input.dataset.hintIds].filter(Boolean).join(' '));
  input.focus();
  announce(message, true);
}

// True when there is a photo but no description yet, so it won't show on the site.
export const photoWaits = root => {
  const f = root.querySelector('[data-photo-alt-field]');
  return !!f && !f.hidden && !f.querySelector('textarea').value.trim();
};

// Reads the fields back. Returns null (and points at the problem) when invalid.
export function readProfileFields(root, state) {
  const get = n => root.querySelector(`[name="${n}"]`);
  root.querySelectorAll('.field-error').forEach(e => e.remove());
  root.querySelectorAll('[aria-invalid]').forEach(e => {
    e.removeAttribute('aria-invalid');
    if (e.dataset.hintIds) e.setAttribute('aria-describedby', e.dataset.hintIds); else e.removeAttribute('aria-describedby');
  });
  const out = { display_name: get('display_name').value.trim(), bio: get('bio').value.trim() };
  if (!out.display_name) { fieldError(get('display_name'), t('name_needed')); return null; }
  for (const [key] of TEXT) out[key] = get(key).value.trim();
  if (out.website && !/^https:\/\/\S+$/.test(out.website)) { fieldError(get('website'), t('website_invalid')); return null; }
  for (const key of ['photo', 'bio', ...TEXT.map(x => x[0])]) out['vis_' + key] = get('vis_' + key).value;
  if (state.avatar_url !== undefined) out.avatar_url = state.avatar_url;
  // Sent when there is one (or there was), so older databases keep saving.
  const alt = get('avatar_alt').value.trim();
  if (alt || get('avatar_alt').defaultValue) out.avatar_alt = alt;
  return out;
}
