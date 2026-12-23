// Search engines and share previews: fills in the page title, description,
// picture and article details before the page is sent, so Google, WhatsApp,
// Facebook and others see each article properly.
import { rest, esc, nowIso } from '../shared/db.js';

export default async (request, context) => {
  const res = await context.next();
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;
  const url = new URL(request.url);
  const [, kind, rawSlug] = url.pathname.split('/');
  const slug = encodeURIComponent(decodeURIComponent(rawSlug || ''));
  const [settings] = (await rest('site_settings?id=eq.1&select=site_name,tagline_en,about_en')) || [{}];
  const site = settings?.site_name || 'Juloodh';

  const [owner] = (await rest('authors?is_owner=eq.true&select=display_name,avatar_url&limit=1')) || [];
  let meta = {
    title: `${site} · ${settings?.tagline_en || ''}`, description: settings?.tagline_en || '', type: 'website',
    ...(owner?.avatar_url ? { image: owner.avatar_url, imageAlt: owner.display_name || site } : {}),
  };
  let ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: site, url: url.origin, description: settings?.about_en || '' };
  let text = '';

  if (kind === 'article' && slug) {
    const [post] = (await rest(`posts?slug=eq.${slug}&status=eq.published&published_at=lte.${nowIso()}&select=title,excerpt,body_text,cover_url,cover_alt,published_at,updated_at,lang,author_id,tags`)) || [];
    if (post) {
      const [author] = post.author_id ? (await rest(`authors?id=eq.${post.author_id}&select=display_name,avatar_url,vis_photo`)) || [] : [];
      const image = post.cover_url ? { image: post.cover_url, imageAlt: post.cover_alt } : author?.avatar_url && author.vis_photo === 'articles' ? { image: author.avatar_url, imageAlt: author.display_name || site } : {};
      meta = { title: `${post.title} · ${site}`, description: post.excerpt, type: 'article', ...image, published: post.published_at, modified: post.updated_at, lang: post.lang };
      ld = {
        '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.excerpt,
        datePublished: post.published_at, dateModified: post.updated_at, inLanguage: post.lang === 'dv' ? 'dv' : 'en',
        author: { '@type': 'Person', name: author?.display_name || site }, publisher: { '@type': 'Organization', name: site },
        mainEntityOfPage: url.href, keywords: (post.tags || []).join(', '), ...(post.cover_url ? { image: [post.cover_url] } : {}),
      };
      text = `<article lang="${esc(post.lang)}"><h1>${esc(post.title)}</h1>${String(post.body_text || '').split(/\n+/).map(p => `<p>${esc(p)}</p>`).join('')}</article>`;
    }
  } else if (kind === 'section' && slug) {
    const [s] = (await rest(`sections?slug=eq.${slug}&select=name_en,description_en`)) || [];
    if (s) meta = { ...meta, title: `${s.name_en} · ${site}`, description: s.description_en };
  } else if (kind === 'page' && slug) {
    const [p] = (await rest(`pages?slug=eq.${slug}&published=eq.true&select=title,body,cover_url,cover_alt`)) || [];
    if (p) {
      const plain = String(p.body).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      meta = { ...meta, title: `${p.title} · ${site}`, description: plain.slice(0, 180), ...(p.cover_url ? { image: p.cover_url, imageAlt: p.cover_alt } : {}) };
    }
  }

  const tags = [
    `<link rel="canonical" href="${esc(url.origin + url.pathname)}">`,
    `<meta property="og:site_name" content="${esc(site)}">`,
    `<meta property="og:type" content="${meta.type}">`,
    `<meta property="og:title" content="${esc(meta.title)}">`,
    `<meta property="og:description" content="${esc(meta.description)}">`,
    `<meta property="og:url" content="${esc(url.origin + url.pathname)}">`,
    meta.image ? `<meta property="og:image" content="${esc(meta.image)}"><meta property="og:image:alt" content="${esc(meta.imageAlt || '')}">` : '',
    `<meta name="twitter:card" content="${meta.image ? 'summary_large_image' : 'summary'}">`,
    meta.published ? `<meta property="article:published_time" content="${esc(meta.published)}"><meta property="article:modified_time" content="${esc(meta.modified)}">` : '',
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');

  const html = (await res.text())
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(meta.description)}">`)
    .replace('<!--seo-->', tags)
    .replace('</main>', text ? `<noscript>${text}</noscript></main>` : '</main>');
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  return new Response(html, { status: res.status, headers });
};

export const config = { path: ['/', '/article/*', '/section/*', '/page/*'] };
