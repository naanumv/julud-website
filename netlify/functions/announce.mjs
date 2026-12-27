// Called by the Studio when an article changes:
//   { id }                    it was just published: post it to the Telegram
//                             channels and notify readers (each only once);
//   { id, action: 'update' }  it was saved again: bring its channel posts in
//                             step (new title or photo, or removed when the
//                             article is no longer live);
//   { id, action: 'remove' }  it is about to be deleted: remove its channel posts.
// Only signed-in people who may edit that article can call it.
import { keyHeaders } from '../shared/db.js';
import { announceAll } from '../shared/announce.js';
import { db, syncPost, removePost } from '../shared/telegram.js';
import { readAloud } from '../shared/voice.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// The owner and editors may change any article; writers only their own.
async function mayEdit(userId, postId) {
  const [me] = (await db(`profiles?id=eq.${userId}&select=role`)) || [];
  if (me?.role === 'owner' || me?.role === 'editor') return true;
  const [post] = (await db(`posts?id=eq.${postId}&select=author_id`)) || [];
  return !!me && post?.author_id === userId;
}

export default async req => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const url = process.env.SUPABASE_URL;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!url || !token) return json({ result: 'skipped' });
  const who = await fetch(`${url}/auth/v1/user`, { headers: { ...keyHeaders(process.env.SUPABASE_ANON_KEY || ''), Authorization: `Bearer ${token}` } });
  if (!who.ok) return json({ error: 'not_allowed' }, 403);
  const { id, action } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return json({ error: 'bad_id' }, 400);
  const site = process.env.URL || new URL(req.url).origin;
  if (action === 'update' || action === 'remove') {
    if (!(await mayEdit((await who.json()).id, id))) return json({ error: 'not_allowed' }, 403);
    if (action === 'remove') return json({ telegram: await removePost(id) });
    const [telegram, voice] = await Promise.all([syncPost(id, site), readAloud(id, site)]);
    return json({ telegram, voice });
  }
  return json(await announceAll(id, site));
};

export const config = { path: '/api/announce' };
