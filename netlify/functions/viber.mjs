// Viber channel.
//   /api/viber        the channel's webhook: Viber checks it once when it is
//                     set, and it only has to answer. Nothing else arrives here.
//   /api/viber/admin  the owner's view in Site settings: GET shows whether the
//                     channel is connected, its name and superadmins, and who
//                     posts are sent as; POST { sender } chooses that superadmin.
import { db } from '../shared/telegram.js';
import { viberReady, viberAccount, setWebhook } from '../shared/viber.js';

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
  const account = await viberAccount();
  if (!account) return json({ error: 'viber' }, 502);
  if (req.method === 'GET') {
    // Opening the settings also sets the webhook, so the first post goes straight out.
    await setWebhook(env('URL') || new URL(req.url).origin);
    return json(account);
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const { sender } = await req.json().catch(() => ({}));
  if (!account.admins.some(a => a.id === sender)) return json({ error: 'bad_sender' }, 400);
  const saved = await db('viber_settings?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { id: 1, sender } });
  return saved ? json({ ok: true }) : json({ error: 'no_table' }, 503);
};

export const config = { path: ['/api/viber', '/api/viber/admin'] };
