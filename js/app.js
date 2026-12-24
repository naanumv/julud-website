// Shared state for the whole site: the data store, settings, sections,
// pages, the signed-in person, and small helpers every view uses.
import { lang, t } from './i18n.js';
import { coverArt } from './art.js';
import { esc } from './ui.js';
import { url } from './router.js';

export const app = {
  store: null,
  settings: null,
  sections: [],
  pages: [],
  owner: null,
};

export const session = () => app.store.session();
export const profile = () => session()?.profile || null;
export const role = () => profile()?.role || null;
export const isStaff = () => ['owner', 'editor'].includes(role());
export const isOwner = () => role() === 'owner';
export const canPublish = () => isStaff() || !!profile()?.can_publish;

export const sectionById = id => app.sections.find(s => s.id === id) || null;
export const sectionBySlug = slug => app.sections.find(s => s.slug === slug) || null;

// Bilingual fields fall back to English when the Dhivehi text is empty.
export const pick = (obj, field) => (lang() === 'dv' && obj?.[field + '_dv']) || obj?.[field + '_en'] || '';
export const sectionName = s => (s ? pick(s, 'name') : t('uncategorised'));
export const pageTitle = p => (lang() === 'dv' && p.title_dv) || p.title;
export const siteName = () => app.settings?.site_name || 'Juloodh';

// The name visitors see for a person. Never any part of an email address:
// with no name set, the owner shows as the site name and anyone else as "Writer".
export function nameOf(person) {
  const name = (person?.display_name || '').trim();
  if (name && !name.includes('@')) return name;
  return person?.is_owner || person?.role === 'owner' ? siteName() : t('writer');
}

export const coverOf = post => post.cover_url || coverArt(post.title || post.id, sectionById(post.section_id)?.color);

export async function reloadStructure() {
  [app.settings, app.sections, app.pages, app.owner] = await Promise.all([
    app.store.getSettings(), app.store.listSections(), app.store.listPages(), app.store.getOwner(),
  ]);
}

// A person's round photo, or their first letter when they have none.
// Decorative by default (the name is always written beside it). Where a
// photo is described (alt given), the writer's own description is used.
export function avatar(person, cls = '', alt = '') {
  const name = nameOf(person);
  if (person?.avatar_url) return `<img class="avatar ${cls}" src="${esc(person.avatar_url)}" alt="${esc(alt && (person.avatar_alt || alt))}" loading="lazy">`;
  return `<span class="avatar ${cls}" ${alt ? `role="img" aria-label="${esc(alt)}"` : 'aria-hidden="true"'}>${esc(name.slice(0, 1))}</span>`;
}

// Page title and description for the browser tab and for sharing.
export function setMeta(title, description = '') {
  document.title = title ? `${title} · ${siteName()}` : `${siteName()} · ${pick(app.settings, 'tagline')}`;
  let meta = document.querySelector('meta[name="description"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.append(meta); }
  meta.content = description || pick(app.settings, 'tagline');
}

// The absolute address of an article, for sharing.
export const shareUrl = path => (app.store.mode === 'live' ? location.origin + path : location.href.split('#')[0] + url(path));

// A coloured section label used on cards and article pages.
export function sectionChip(s) {
  if (!s) return '';
  return `<a class="chip" href="${url('/section/' + s.slug)}" style="--c:${esc(s.color)}">${esc(sectionName(s))}</a>`;
}
