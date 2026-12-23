// Profile details with a "show publicly" switch for each, used on My profile
// and in the owner's People tool. Only switched-on details reach visitors.
import { esc, icon, toast, announce, squarePhoto } from '../ui.js';
import { avatar } from '../app.js';
import { t } from '../i18n.js';
import { attachThaana } from './editor.js';

const TEXT = [
  ['title', 'profile_title', 'profile_title_hint', 80],
  ['location', 'profile_location', 'profile_location_hint', 80],
  ['website', 'profile_website', 'profile_website_hint', 200],
];

const show = (p, key) => `<label class="switch small"><input type="checkbox" name="show_${key}" ${p['show_' + key] !== false ? 'checked' : ''}><span>${esc(t('show_publicly'))}</span></label>`;

// The fields, with a unique id prefix so two forms never clash.
export function profileFieldsHtml(p = {}, id = 'pf') {
  const defaults = { show_location: false, ...p };
  return `
  <div class="photo-row profile-photo">
    <div data-photo-preview>${avatar(defaults, 'hero-photo', defaults.avatar_url ? t('photo_of', { name: defaults.display_name || '' }) : '')}</div>
    <div>
      <div class="row-btns">
        <button type="button" class="btn" data-pick-photo>${icon('image')}<span>${esc(t(defaults.avatar_url ? 'change_photo' : 'upload_photo'))}</span></button>
        <button type="button" class="btn ghost danger" data-clear-photo ${defaults.avatar_url ? '' : 'hidden'}>${icon('trash')}<span>${esc(t('remove_photo'))}</span></button>
      </div>
      ${show(defaults, 'photo')}
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-photo-file>
    </div>
  </div>
  <label class="field"><span>${esc(t('display_name'))}</span><input id="${id}-name" name="display_name" value="${esc(defaults.display_name || '')}" required maxlength="80" dir="auto"><small>${esc(t('name_always_public'))}</small></label>
  <div class="field-with-switch">
    <label class="field"><span>${esc(t('short_bio'))}</span><textarea id="${id}-bio" name="bio" rows="3" maxlength="300" dir="auto">${esc(defaults.bio || '')}</textarea><small>${esc(t('short_bio_hint'))}</small></label>
    ${show(defaults, 'bio')}
  </div>
  ${TEXT.map(([key, label, hint, max]) => `
  <div class="field-with-switch">
    <label class="field"><span>${esc(t(label))}</span><input id="${id}-${key}" name="${key}" value="${esc(defaults[key] || '')}" maxlength="${max}" ${key === 'website' ? 'type="url" placeholder="https://" dir="ltr"' : 'dir="auto"'}><small>${esc(t(hint))}</small></label>
    ${show(defaults, key)}
  </div>`).join('')}`;
}

// Wires the photo buttons and Thaana typing. upload(blob) returns a picture address.
export function wireProfileFields(root, upload) {
  const state = { avatar_url: undefined };
  const file = root.querySelector('[data-photo-file]');
  const preview = root.querySelector('[data-photo-preview]');
  const clear = root.querySelector('[data-clear-photo]');
  const nameInput = root.querySelector('[name="display_name"]');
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
      announce(t('photo_ready'));
    } catch { toast(t('upload_failed'), 'error'); }
  });
  clear.addEventListener('click', () => {
    state.avatar_url = null;
    preview.innerHTML = avatar({ display_name: nameInput.value || '?' }, 'hero-photo');
    clear.hidden = true;
    announce(t('photo_removed'));
  });
  return state;
}

// Reads the fields back. Returns null (and points at the problem) when invalid.
export function readProfileFields(root, state) {
  const get = n => root.querySelector(`[name="${n}"]`);
  const out = { display_name: get('display_name').value.trim(), bio: get('bio').value.trim() };
  if (!out.display_name) { toast(t('name_needed'), 'error'); get('display_name').focus(); return null; }
  for (const [key] of TEXT) out[key] = get(key).value.trim();
  if (out.website && !/^https:\/\/\S+$/.test(out.website)) { toast(t('website_invalid'), 'error'); get('website').focus(); return null; }
  for (const key of ['photo', 'bio', ...TEXT.map(x => x[0])]) out['show_' + key] = get('show_' + key).checked;
  if (state.avatar_url !== undefined) out.avatar_url = state.avatar_url;
  return out;
}
