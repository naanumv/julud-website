// The app description phones use when the site is installed: the site's own
// name and tagline from Site settings, with the site's icons. If the database
// cannot be reached, the plain file is served instead.
import { rest } from '../shared/db.js';

export default async (_request, context) => {
  const res = await context.next();
  try {
    const base = await res.clone().json();
    const [settings] = (await rest('site_settings?id=eq.1&select=site_name,tagline_en')) || [];
    if (!settings?.site_name) return res;
    const name = settings.site_name.slice(0, 45);
    return new Response(JSON.stringify({ ...base, name, short_name: name.slice(0, 12), description: settings.tagline_en || base.description || '' }), {
      headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' },
    });
  } catch { return res; }
};

export const config = { path: '/manifest.webmanifest' };
