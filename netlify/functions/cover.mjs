// The generated cover picture of a live article without a photo, as a PNG,
// for its Telegram channel post: /api/cover?p=<article id>. The same picture
// the site draws; `v` in the address changes with the title and section
// colour, so Telegram fetches a new one when either changes.
import { coverPng } from '../shared/raster.js';
import { rest } from '../shared/db.js';

export default async req => {
  const id = new URL(req.url).searchParams.get('p') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  // The public key only sees live articles, so drafts give nothing away.
  const [post] = (await rest(`posts?id=eq.${id}&select=title,section_id`)) || [];
  if (!post) return new Response('Not found', { status: 404 });
  const [section] = post.section_id ? (await rest(`sections?id=eq.${post.section_id}&select=color`)) || [] : [];
  return new Response(coverPng(post.title || id, section?.color), {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' },
  });
};

export const config = { path: '/api/cover' };
