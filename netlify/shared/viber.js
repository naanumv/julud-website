// The owner's Viber channel. A newly published article is posted there once,
// as the cover photo with the title and link, or as the title and link alone
// (Viber takes only JPEG photos). Viber's Channels Post API can only send:
// a post can't be changed or removed by the site afterwards, so an article
// is never posted twice, and edits and deletions stay on the website.
// Posts are sent as one of the channel's superadmins, the one chosen in Site
// settings (or the first, if none is chosen or the chosen one is no longer a
// superadmin). Needs VIBER_AUTH_TOKEN on Netlify (Viber channel info >
// Developer Tools); without it, or with the switch off in Site settings, it does nothing.
import { db } from './telegram.js';

const env = name => process.env[name] || '';
const DAY = 864e5;

export const viberReady = () => !!(env('VIBER_AUTH_TOKEN') && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));

// Calls Viber's Channels Post API. Returns Viber's answer ({ status: 0, … } on success).
export async function vb(method, body = {}) {
  const res = await fetch(`https://chatapi.viber.com/pa/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Viber-Auth-Token': env('VIBER_AUTH_TOKEN') },
    body: JSON.stringify({ auth_token: env('VIBER_AUTH_TOKEN'), ...body }),
  }).catch(() => null);
  return res ? await res.json().catch(() => ({ status: -1 })) : { status: -1 };
}

// The channel, its superadmins and the one posts are sent as.
// null when Viber did not accept the token.
export async function viberAccount() {
  const info = await vb('get_account_info');
  if (info.status !== 0) return null;
  const admins = (info.members || []).filter(m => m.role === 'superadmin').map(m => ({ id: m.id, name: m.name || '' }));
  const [row] = (await db('viber_settings?id=eq.1&select=sender')) || [];
  const sender = admins.find(a => a.id === row?.sender) || admins[0] || null;
  return { name: info.chat_hostname || '', admins, sender: sender?.id || null };
}

// Viber posts only after the channel has a webhook. It sends a check there
// (netlify/functions/viber.mjs answers it); posts don't send anything there.
export const setWebhook = siteUrl => vb('set_webhook', { url: `${siteUrl.replace(/\/$/, '')}/api/viber` });

const isJpeg = url => { try { return /\.jpe?g$/i.test(new URL(url).pathname); } catch { return false; } };

async function send(body, siteUrl) {
  let out = await vb('post', body);
  if (out.status === 10) {  // webhookNotSet: set it once, then try again
    await setWebhook(siteUrl);
    out = await vb('post', body);
  }
  return out;
}

// Posts one article. Returns 'sent', 'skipped' or 'failed'.
export async function announceViber(postId, siteUrl) {
  if (!viberReady()) return 'skipped';
  const [settings] = (await db('site_settings?id=eq.1&select=viber_on')) || [];
  if (!settings?.viber_on) return 'skipped';
  const account = await viberAccount();
  if (!account?.sender) return 'failed';
  // Claim the post first, so two calls can never post it twice. Only articles
  // that are live and went live within the last day are sent.
  const now = new Date();
  const claimed = await db(
    `posts?id=eq.${encodeURIComponent(postId)}&status=eq.published&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&viber_sent_at=is.null&select=id,slug,title,cover_url`,
    { method: 'PATCH', body: { viber_sent_at: now.toISOString() } },
  );
  const post = claimed?.[0];
  if (!post) return 'skipped';
  const link = `${siteUrl.replace(/\/$/, '')}/article/${post.slug}`;
  const text = `${post.title}\n\n${link}`;
  let out = { status: -1 };
  if (post.cover_url && isJpeg(post.cover_url)) out = await send({ from: account.sender, type: 'picture', text: text.slice(0, 768), media: post.cover_url }, siteUrl);
  // No JPEG photo, or Viber did not take it: the title and link alone.
  if (out.status !== 0) out = await send({ from: account.sender, type: 'text', text }, siteUrl);
  if (out.status === 0) return 'sent';
  // Not posted: tried again next time (within the day).
  await db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: { viber_sent_at: null } });
  return 'failed';
}

// Articles whose time has come and that are not on Viber yet.
export async function dueViber() {
  if (!viberReady()) return [];
  const now = new Date();
  const rows = await db(`posts?status=eq.published&viber_sent_at=is.null&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&select=id&limit=20`);
  return (rows || []).map(r => r.id);
}
