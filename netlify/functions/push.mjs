// Readers turn notifications for new articles on or off here, and choose the
// sections and writers they want. Only real browser push addresses and
// well-formed keys are accepted; nothing about the reader is stored except
// what their browser needs to receive a message and those choices. Reading or
// changing the choices needs the browser's own secret (auth), so nobody else
// can see or change them.
import { Buffer } from 'node:buffer';
import { db } from '../shared/telegram.js';
import { validEndpoint, pushReady, siteKeys } from '../shared/push.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// null (all) or a short list of ids.
const idList = v => v === null || (Array.isArray(v) && v.length <= 300 && v.every(x => typeof x === 'string' && UUID.test(x)));
const keyLength = (s, n) => typeof s === 'string' && /^[A-Za-z0-9_-]+={0,2}$/.test(s) && Buffer.from(s, 'base64url').length === n;

export default async req => {
  // The site asks first for the public key, which also shows it is set up.
  if (req.method === 'GET') {
    const key = pushReady() ? await siteKeys() : null;
    return json(key ? { ready: true, key: key.publicKey } : { ready: false });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!pushReady()) return json({ error: 'not_set_up' }, 503);
  const body = await req.json().catch(() => ({}));
  const endpoint = body.subscription?.endpoint || body.endpoint;
  if (!validEndpoint(endpoint)) return json({ error: 'bad_endpoint' }, 400);
  if (body.action === 'unsubscribe') {
    await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
    return json({ ok: true });
  }
  const mine = `push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&auth=eq.${encodeURIComponent(String(body.auth || ''))}`;
  if (body.action === 'get') {
    const [row] = (await db(`${mine}&select=sections,writers,follows`)) || [];
    return row ? json(row) : json({ error: 'not_found' }, 404);
  }
  if (body.action === 'prefs') {
    const { sections, writers, follows } = body;
    if (!idList(sections) || !idList(writers) || !Array.isArray(follows) || !idList(follows)) return json({ error: 'bad_request' }, 400);
    const saved = await db(mine, { method: 'PATCH', body: { sections, writers, follows } });
    return saved?.length ? json({ ok: true }) : json({ error: 'not_found' }, 404);
  }
  const { p256dh, auth } = body.subscription?.keys || {};
  if (body.action !== 'subscribe' || !keyLength(p256dh, 65) || !keyLength(auth, 16)) return json({ error: 'bad_request' }, 400);
  const saved = await db('push_subscriptions?on_conflict=endpoint', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: { endpoint, p256dh, auth },
  });
  return saved ? json({ ok: true }) : json({ error: 'failed' }, 500);
};

export const config = { path: '/api/push' };
