// The writing helper in the Studio (js/studio/helper.js), for signed-in
// writers only, never readers.
//   POST { chat?, text | audio: { mime, data }, lang }  sends a request; the
//        answer is made in the background (netlify/functions/assistant.mjs).
//        Returns { chat } at once.
//   GET  ?chat=ID   the conversation's status ('working' or 'done') and its
//        latest result, for the page to show.
//   POST { chat, reset: true }  starts a new conversation (the draft stays saved).
import { db } from '../shared/telegram.js';
import { helperReady, jobSecret } from '../shared/assistant.js';

const env = name => process.env[name] || '';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const MAX_AUDIO = 4.5e6;  // base64 characters: about 90 seconds of the page's recording
const AUDIO_TYPES = ['audio/wav', 'audio/ogg', 'audio/mp3', 'audio/mpeg', 'audio/aac', 'audio/flac'];
const isId = id => /^[0-9a-f-]{36}$/i.test(id || '');

async function signedIn(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const who = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${token}` } });
  if (!who.ok) return null;
  const [me] = (await db(`profiles?id=eq.${(await who.json()).id}&select=id,role`)) || [];
  return me || null;
}

export default async req => {
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) return json({ error: 'not_set_up' }, 503);
  if (!helperReady()) return json({ error: 'helper_not_set_up' }, 503);
  const me = await signedIn(req);
  if (!me) return json({ error: 'not_allowed' }, 403);

  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('chat');
    if (!isId(id)) return json({ error: 'bad_id' }, 400);
    const [chat] = (await db(`helper_chats?id=eq.${id}&profile_id=eq.${me.id}&select=status,result,updated_at`)) || [];
    if (!chat) return json({ error: 'gone' }, 404);
    // A request left working for more than five minutes did not finish.
    if (chat.status === 'working' && Date.now() - new Date(chat.updated_at) > 3e5) return json({ status: 'done', result: { kind: 'error', error: 'helper_failed' } });
    return json({ status: chat.status, result: chat.result });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const body = await req.json().catch(() => ({}));
  const owned = isId(body.chat) ? ((await db(`helper_chats?id=eq.${body.chat}&profile_id=eq.${me.id}&select=id,status`)) || [])[0] : null;
  if (body.reset) {
    if (owned) await db(`helper_chats?id=eq.${owned.id}`, { method: 'DELETE' });
    return json({ ok: true });
  }
  const text = String(body.text || '').trim().slice(0, 4000);
  const audio = body.audio && AUDIO_TYPES.includes(body.audio.mime) && typeof body.audio.data === 'string' && body.audio.data.length <= MAX_AUDIO && /^[A-Za-z0-9+/=]+$/.test(body.audio.data) ? body.audio : null;
  if (body.audio && !audio) return json({ error: 'helper_too_long' }, 400);
  if (!text && !audio) return json({ error: 'empty' }, 400);
  if (owned?.status === 'working') return json({ error: 'busy' }, 409);
  const pending = { lang: body.lang === 'dv' ? 'dv' : 'en', ...(audio ? { audio: { mime: audio.mime, data: audio.data } } : { text }) };
  const now = new Date().toISOString();
  // Conversations left for a day are of no more use (their drafts stay saved).
  await db(`helper_chats?profile_id=eq.${me.id}&updated_at=lt.${new Date(Date.now() - 864e5).toISOString()}`, { method: 'DELETE' });
  const rows = owned
    ? await db(`helper_chats?id=eq.${owned.id}`, { method: 'PATCH', body: { status: 'working', pending, result: null, updated_at: now } })
    : await db('helper_chats', { method: 'POST', body: { profile_id: me.id, status: 'working', pending, updated_at: now } });
  const chat = rows?.[0];
  if (!chat) return json({ error: 'no_table' }, 503);
  const site = (env('URL') || new URL(req.url).origin).replace(/\/$/, '');
  const res = await fetch(`${site}/api/assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-helper-secret': jobSecret() }, body: JSON.stringify({ web: chat.id }) }).catch(() => null);
  if (!res || res.status >= 300) {
    await db(`helper_chats?id=eq.${chat.id}`, { method: 'PATCH', body: { status: 'done', pending: null } });
    return json({ error: 'helper_failed' }, 502);
  }
  return json({ chat: chat.id });
};

export const config = { path: '/api/helper' };
