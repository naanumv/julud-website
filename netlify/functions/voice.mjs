// Called by My profile after a writer saves or removes their voice, so their
// articles are read aloud in the new voice (or lose the old one). Only for
// signed-in writers.
import { keyHeaders } from '../shared/db.js';
import { startReadAloud } from '../shared/voice.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async req => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const url = process.env.SUPABASE_URL;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!url || !token) return json({ result: 'skipped' });
  const who = await fetch(`${url}/auth/v1/user`, { headers: { ...keyHeaders(process.env.SUPABASE_ANON_KEY || ''), Authorization: `Bearer ${token}` } });
  if (!who.ok) return json({ error: 'not_allowed' }, 403);
  return json({ result: await startReadAloud(process.env.URL || new URL(req.url).origin) });
};

export const config = { path: '/api/voice' };
