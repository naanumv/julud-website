// The sitemap (for Google), the RSS feed (for news readers) and robots.txt,
// always up to date with what is published.
import { rest, esc, nowIso } from '../shared/db.js';

export default async request => {
  const url = new URL(request.url);
  const origin = url.origin;

  if (url.pathname === '/robots.txt') {
    return new Response(`User-agent: *\nAllow: /\nDisallow: /studio\nDisallow: /login\n\nSitemap: ${origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  const live = `status=eq.published&published_at=lte.${nowIso()}`;

  if (url.pathname === '/sitemap.xml') {
    const [posts, sections, pages] = await Promise.all([
      rest(`posts?${live}&select=slug,updated_at&order=published_at.desc&limit=5000`),
      rest('sections?select=slug'),
      rest('pages?published=eq.true&select=slug,updated_at'),
    ]);
    const item = (loc, mod) => `<url><loc>${esc(origin + loc)}</loc>${mod ? `<lastmod>${esc(mod.slice(0, 10))}</lastmod>` : ''}</url>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${item('/')}`
      + (sections || []).map(s => item('/section/' + s.slug)).join('')
      + (pages || []).map(p => item('/page/' + p.slug, p.updated_at)).join('')
      + (posts || []).map(p => item('/article/' + p.slug, p.updated_at)).join('')
      + '</urlset>';
    return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
  }

  // RSS
  const [settingsRows, posts] = await Promise.all([
    rest('site_settings?id=eq.1&select=site_name,tagline_en'),
    rest(`posts?${live}&select=slug,title,excerpt,published_at,cover_url&order=published_at.desc&limit=30`),
  ]);
  const settings = settingsRows?.[0] || {};
  const site = settings?.site_name || 'Juloodh';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(site)}</title><link>${esc(origin)}</link><description>${esc(settings?.tagline_en || '')}</description>`
    + (posts || []).map(p => `<item><title>${esc(p.title)}</title><link>${esc(origin + '/article/' + p.slug)}</link><guid>${esc(origin + '/article/' + p.slug)}</guid><pubDate>${new Date(p.published_at).toUTCString()}</pubDate><description>${esc(p.excerpt)}</description>${p.cover_url ? `<enclosure url="${esc(p.cover_url)}" type="image/webp" length="0"/>` : ''}</item>`).join('')
    + '</channel></rss>';
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
};

export const config = { path: ['/sitemap.xml', '/rss.xml', '/robots.txt'] };
