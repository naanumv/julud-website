// The owner's list of Telegram channels (Site settings > Telegram channels):
// see each channel and whether the bot can post there, add one, rename it,
// switch it off or on, or remove it. A channel is added only when the bot is
// already an admin there with the right to post, edit and delete messages,
// since posts follow the articles' edits and removals.
// Only the signed-in owner may use it; it runs with the secret key.
import { db, tg, channels } from '../shared/telegram.js';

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

// What the owner may type: @name, name, a t.me link, or the channel's number.
function chatFrom(text) {
  const s = String(text || '').trim();
  const link = s.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{4,32})\/?$/i);
  if (link) return '@' + link[1];
  if (/^@?[A-Za-z][A-Za-z0-9_]{3,31}$/.test(s)) return '@' + s.replace(/^@/, '');
  if (/^-100\d{5,}$/.test(s)) return s;
  return null;
}

// 'ok', 'not_admin' (the bot is there without the rights it needs) or 'missing'
// (the bot can't see the channel: wrong name, or the bot isn't in it).
async function botCan(chatId, botId) {
  const member = await tg('getChatMember', { chat_id: chatId, user_id: botId });
  if (!member) return 'missing';
  const ok = member.status === 'creator' || (member.status === 'administrator' && member.can_post_messages && member.can_edit_messages && member.can_delete_messages);
  return ok ? 'ok' : 'not_admin';
}

export default async req => {
  if (!env('TELEGRAM_BOT_TOKEN') || !env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) return json({ error: 'not_set_up' }, 503);
  if (!(await isOwner(req))) return json({ error: 'not_allowed' }, 403);
  const bot = await tg('getMe', {});
  if (!bot) return json({ error: 'telegram' }, 502);

  if (req.method === 'GET') {
    const list = await channels();
    if (!list) return json({ error: 'no_table' }, 503);
    const out = [];
    for (const c of list) out.push({ id: c.id, title: c.title, username: c.username, active: c.active, state: await botCan(c.chat_id, bot.id) });
    return json({ bot: bot.username, channels: out });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const body = await req.json().catch(() => ({}));
  const id = String(body.id || '');
  if (body.action !== 'add' && !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_id' }, 400);
  const row = `telegram_channels?id=eq.${id}`;

  if (body.action === 'add') {
    const chatId = chatFrom(body.chat);
    if (!chatId) return json({ error: 'bad_name' }, 400);
    const chat = await tg('getChat', { chat_id: chatId });
    if (!chat) return json({ error: 'missing' }, 400);
    if (chat.type !== 'channel') return json({ error: 'not_channel' }, 400);
    const state = await botCan(chat.id, bot.id);
    if (state !== 'ok') return json({ error: state }, 400);
    if (!(await channels())) return json({ error: 'no_table' }, 503);  // also moves the first channel in, if that hasn't happened yet
    const [last] = (await db('telegram_channels?select=position&order=position.desc&limit=1')) || [];
    const added = await db('telegram_channels?on_conflict=chat_id', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: {
      chat_id: String(chat.id), username: chat.username || null, title: String(chat.title || chatId).slice(0, 80), position: (last?.position ?? -1) + 1,
    } });
    if (!added) return json({ error: 'save' }, 500);
    if (!added.length) return json({ error: 'already' }, 400);
    return json({ ok: true, title: added[0].title });
  }
  if (body.action === 'rename') {
    const title = String(body.title || '').trim().slice(0, 80);
    if (!title) return json({ error: 'bad_title' }, 400);
    return (await db(row, { method: 'PATCH', body: { title } })) ? json({ ok: true }) : json({ error: 'save' }, 500);
  }
  if (body.action === 'switch') {
    return (await db(row, { method: 'PATCH', body: { active: !!body.active } })) ? json({ ok: true }) : json({ error: 'save' }, 500);
  }
  if (body.action === 'remove') {
    return (await db(row, { method: 'DELETE' })) ? json({ ok: true }) : json({ error: 'save' }, 500);
  }
  return json({ error: 'bad_action' }, 400);
};

export const config = { path: '/api/channels' };
