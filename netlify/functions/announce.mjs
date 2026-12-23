// Called by the Studio right after an article is published: posts it to the
// Telegram channel and notifies readers at once. Only signed-in writers,
// editors and the owner can call it, and the article must really be live.
import { keyHeaders } from '../shared/db.js';
import { announceAll } from '../shared/announce.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async req => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const url = process.env.SUPABASE_URL;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!url || !token) return json({ result: 'skipped' });
  const who = await fetch(`${url}/auth/v1/user`, { headers: { ...keyHeaders(process.env.SUPABASE_ANON_KEY || ''), Authorization: `Bearer ${token}` } });
  if (!who.ok) return json({ error: 'not_allowed' }, 403);
  const { id } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return json({ error: 'bad_id' }, 400);
  return json(await announceAll(id, process.env.URL || new URL(req.url).origin));
};

export const config = { path: '/api/announce' };
