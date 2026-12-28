// The owner's Viber channels (Site settings > Viber channels). A newly
// published article is posted once to every channel that is on, as the cover
// photo with the title and link, or as the title and link alone (Viber takes
// only JPEG photos). Viber's Channels Post API can only send: a post can't be
// changed or removed by the site afterwards, so an article is never posted
// twice, and edits and deletions stay on the website.
// Each channel is added with its own token (channel info > Developer Tools).
// Its posts are sent as the superadmin chosen for it in Site settings, or the
// first superadmin if none is chosen or the chosen one is no longer a superadmin.
// Tokens stay on the server; the owner's screen never gets them back.
import { db } from './telegram.js';

const env = name => process.env[name] || '';
const DAY = 864e5;

export const viberReady = () => !!(env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));

// Calls Viber's Channels Post API with one channel's token. Returns Viber's
// answer ({ status: 0, … } on success).
export async function vb(token, method, body = {}) {
  const res = await fetch(`https://chatapi.viber.com/pa/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Viber-Auth-Token': token },
    body: JSON.stringify({ auth_token: token, ...body }),
  }).catch(() => null);
  return res ? await res.json().catch(() => ({ status: -1 })) : { status: -1 };
}

const FIELDS = 'id,token,title,sender,active';

// The channels, in the owner's order, or null until the database setup that
// adds them has run. A channel given earlier as the VIBER_AUTH_TOKEN setting
// moves into the list by itself, once.
export async function viberChannels() {
  const rows = await db(`viber_channels?select=${FIELDS}&order=position.asc,created_at.asc`);
  if (!rows) return null;
  if (rows.length || !env('VIBER_AUTH_TOKEN')) return rows;
  const [settings] = (await db('site_settings?id=eq.1&select=viber_moved')) || [];
  if (!settings || settings.viber_moved) return rows;
  const info = await vb(env('VIBER_AUTH_TOKEN'), 'get_account_info');
  await db('viber_channels?on_conflict=token', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: { token: env('VIBER_AUTH_TOKEN'), title: info.chat_hostname || 'Viber' } });
  await db('site_settings?id=eq.1', { method: 'PATCH', body: { viber_moved: true } });
  return (await db(`viber_channels?select=${FIELDS}&order=position.asc,created_at.asc`)) || [];
}

// What Viber says of one channel now: { state: 'ok' | 'token_refused' |
// 'no_admin', name, admins: [{ id, name }], sender } (sender: the superadmin
// its posts are sent as).
export async function viberAccount(channel) {
  const info = await vb(channel.token, 'get_account_info');
  if (info.status !== 0) return { state: 'token_refused', name: '', admins: [], sender: null };
  const admins = (info.members || []).filter(m => m.role === 'superadmin').map(m => ({ id: m.id, name: m.name || '' }));
  const sender = admins.find(a => a.id === channel.sender) || admins[0] || null;
  return { state: sender ? 'ok' : 'no_admin', name: info.chat_hostname || '', admins, sender: sender?.id || null };
}

// Viber posts only after the channel has a webhook. It sends a check there
// (netlify/functions/viber.mjs answers it); posts don't send anything there.
export const setWebhook = (token, siteUrl) => vb(token, 'set_webhook', { url: `${siteUrl.replace(/\/$/, '')}/api/viber` });

const isJpeg = url => { try { return /\.jpe?g$/i.test(new URL(url).pathname); } catch { return false; } };

async function send(token, body, siteUrl) {
  let out = await vb(token, 'post', body);
  if (out.status === 10) {  // webhookNotSet: set it, then try again
    await setWebhook(token, siteUrl);
    out = await vb(token, 'post', body);
  }
  return out;
}

async function postTo(channel, post, siteUrl) {
  const { sender } = await viberAccount(channel);
  if (!sender) return false;
  const text = `${post.title}\n\n${siteUrl.replace(/\/$/, '')}/article/${post.slug}`;
  let out = { status: -1 };
  if (post.cover_url && isJpeg(post.cover_url)) out = await send(channel.token, { from: sender, type: 'picture', text: text.slice(0, 768), media: post.cover_url }, siteUrl);
  // No JPEG photo, or Viber did not take it: the title and link alone.
  if (out.status !== 0) out = await send(channel.token, { from: sender, type: 'text', text }, siteUrl);
  return out.status === 0;
}

const unsend = postId => db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: { viber_sent_at: null } });

// Posts one article to every Viber channel that is on. Returns 'sent',
// 'skipped', 'partly' (some channels failed; they are tried again later) or 'failed'.
export async function announceViber(postId, siteUrl) {
  if (!viberReady()) return 'skipped';
  const [settings] = (await db('site_settings?id=eq.1&select=viber_on')) || [];
  if (!settings?.viber_on) return 'skipped';
  const all = await viberChannels();
  if (!all?.length) return 'skipped';
  // Claim the post first, so two calls can never post it twice. Only articles
  // that are live and went live within the last day are sent.
  const now = new Date();
  const claimed = await db(
    `posts?id=eq.${encodeURIComponent(postId)}&status=eq.published&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&viber_sent_at=is.null&select=id,slug,title,cover_url`,
    { method: 'PATCH', body: { viber_sent_at: now.toISOString() } },
  );
  const post = claimed?.[0];
  if (!post) return 'skipped';
  let sent = 0, failed = 0;
  for (const channel of all.filter(c => c.active)) {
    // Each channel is claimed too: one already posted to is skipped.
    const where = `viber_posts?post_id=eq.${encodeURIComponent(post.id)}&channel_id=eq.${channel.id}`;
    const mine = await db('viber_posts?on_conflict=post_id,channel_id', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: { post_id: post.id, channel_id: channel.id } });
    if (!mine?.length) continue;
    if (await postTo(channel, post, siteUrl)) { await db(where, { method: 'PATCH', body: { sent: true } }); sent += 1; }
    else { await db(where, { method: 'DELETE' }); failed += 1; }
  }
  // A channel that failed is tried again next time (within the day).
  if (failed) await unsend(postId);
  return failed ? (sent ? 'partly' : 'failed') : sent ? 'sent' : 'skipped';
}

// Articles whose time has come and that are not on Viber yet, oldest first.
export async function dueViber() {
  if (!viberReady()) return [];
  const now = new Date();
  const rows = await db(`posts?status=eq.published&viber_sent_at=is.null&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&select=id,published_at&order=published_at.asc&limit=20`);
  return rows || [];
}
