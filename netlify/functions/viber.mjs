// Viber channels.
//   /api/viber        the channels' webhook: Viber checks it once when it is
//                     set, and it only has to answer. Nothing else arrives here.
//   /api/viber/admin  the owner's list in Site settings. GET: each channel's
//                     name, whether it is on, whether its token works, its
//                     superadmins and who posts are sent as (never the token).
//                     POST: add { token }, rename { id, title }, switch
//                     { id, active }, sender { id, sender }, remove { id }.
import { db } from '../shared/telegram.js';
import { viberReady, viberChannels, viberAccount, setWebhook } from '../shared/viber.js';

const env = name => process.env[name] || '';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function isOwner(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const who = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${token}` } });
  if (!who.ok) return false;
  const [me] = (await db(`profiles?id=eq.${(await who.json()).id}&select=role`)) || [];
  return me?.role === 'owner';
}

export default async req => {
  if (!new URL(req.url).pathname.endsWith('/admin')) return json({ ok: true });
  if (!viberReady()) return json({ error: 'not_set_up' }, 503);
  if (!(await isOwner(req))) return json({ error: 'not_allowed' }, 403);
  const site = env('URL') || new URL(req.url).origin;
  const list = await viberChannels();
  if (!list) return json({ error: 'no_table' }, 503);

  if (req.method === 'GET') {
    const out = [];
    for (const c of list) {
      const a = await viberAccount(c);
      out.push({ id: c.id, title: c.title, active: c.active, state: a.state, admins: a.admins, sender: a.sender });
    }
    return json({ channels: out });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const body = await req.json().catch(() => ({}));
  if (body.action === 'add') {
    const token = String(body.token || '').trim();
    if (!/^[A-Za-z0-9_-]{10,200}$/.test(token)) return json({ error: 'bad_token' }, 400);
    if (list.some(c => c.token === token)) return json({ error: 'already' }, 400);
    const a = await viberAccount({ token });
    if (a.state === 'token_refused') return json({ error: 'token_refused' }, 400);
    if (a.state === 'no_admin') return json({ error: 'no_admin' }, 400);
    // The webhook is set now, so the first post goes straight out.
    await setWebhook(token, site);
    const [last] = (await db('viber_channels?select=position&order=position.desc&limit=1')) || [];
    const added = await db('viber_channels?on_conflict=token', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: {
      token, title: (a.name || 'Viber').slice(0, 80), sender: a.sender, position: (last?.position ?? -1) + 1,
    } });
    if (!added) return json({ error: 'save' }, 500);
    if (!added.length) return json({ error: 'already' }, 400);
    return json({ ok: true, title: added[0].title });
  }

  const channel = list.find(c => c.id === body.id);
  if (!channel) return json({ error: 'bad_id' }, 400);
  const row = `viber_channels?id=eq.${channel.id}`;
  const save = async fields => ((await db(row, { method: 'PATCH', body: fields })) ? json({ ok: true }) : json({ error: 'save' }, 500));
  if (body.action === 'rename') {
    const title = String(body.title || '').trim().slice(0, 80);
    return title ? save({ title }) : json({ error: 'bad_title' }, 400);
  }
  if (body.action === 'switch') return save({ active: !!body.active });
  if (body.action === 'sender') {
    const a = await viberAccount(channel);
    return a.admins.some(x => x.id === body.sender) ? save({ sender: body.sender }) : json({ error: 'bad_sender' }, 400);
  }
  if (body.action === 'remove') return (await db(row, { method: 'DELETE' })) ? json({ ok: true }) : json({ error: 'save' }, 500);
  return json({ error: 'bad_action' }, 400);
};

export const config = { path: ['/api/viber', '/api/viber/admin'] };
