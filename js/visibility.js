// Where each profile detail shows: 'articles' (profile page and every
// article), 'profile' (profile page only) or 'private' (nowhere).
export const VIS_DETAILS = ['photo', 'bio', 'title', 'location', 'website'];
export const VIS_CHOICES = ['articles', 'profile', 'private'];
export const VIS_DEFAULTS = { photo: 'articles', bio: 'articles', title: 'articles', location: 'private', website: 'profile' };

const field = key => (key === 'photo' ? 'avatar_url' : key);

// A person as seen on the profile page: private details left out.
export function forProfile(p) {
  const out = { ...p };
  for (const k of VIS_DETAILS) if ((p['vis_' + k] || VIS_DEFAULTS[k]) === 'private') out[field(k)] = k === 'photo' ? null : '';
  if (!out.avatar_url) out.avatar_alt = '';
  return out;
}

// A person as seen beside an article: only details chosen for articles.
export function forArticles(p) {
  if (!p) return p;
  const out = { ...p };
  for (const k of VIS_DETAILS) if ((p['vis_' + k] || VIS_DEFAULTS[k]) !== 'articles') out[field(k)] = k === 'photo' ? null : '';
  if (!out.avatar_url) out.avatar_alt = '';
  return out;
}
