// The owner's Telegram channel. A newly published article is posted once:
// the cover photo first (when there is one), the title, summary and link,
// and a "Read the article" button. Later edits change that post to match,
// and an article that is deleted or taken off the site has its post removed.
// Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID on Netlify; without them,
// or with the switch off in Site settings, it does nothing.
import { keyHeaders } from './db.js';

const env = name => process.env[name] || '';
const DAY = 864e5;

// prefer adds to Supabase's Prefer header, e.g. 'resolution=merge-duplicates'.
export async function db(path, { method = 'GET', body, prefer = '' } = {}) {
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    method,
    headers: { ...keyHeaders(env('SUPABASE_SERVICE_ROLE_KEY')), 'Content-Type': 'application/json', Prefer: ['return=representation', prefer].filter(Boolean).join(',') },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.ok ? res.json() : null;
}

const html = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// Calls the Telegram Bot API. Returns the result, or null if it failed.
export async function tg(method, payload) {
  const out = await tgCall(method, payload);
  return out.ok ? (out.result ?? true) : null;
}
// The same, with Telegram's whole answer (ok, result, description).
async function tgCall(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }).catch(() => null);
  return res ? await res.json().catch(() => ({})) : {};
}

const READ_BUTTON = ['Read the article', 'ލިޔުން ކިޔާ'];
const POST_FIELDS = 'id,slug,title,excerpt,cover_url,lang,status,published_at,telegram_sent_at,telegram_message_id,telegram_photo,telegram_hash';

const telegramReady = () => !!(env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_CHANNEL_ID') && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));
const channelOn = async () => !!((await db('site_settings?id=eq.1&select=telegram_on')) || [])[0]?.telegram_on;
const isLive = post => post.status === 'published' && new Date(post.published_at) <= new Date();

// The channel post for an article: text (or photo caption) and its button.
function channelPost(post, siteUrl) {
  const link = `${siteUrl.replace(/\/$/, '')}/article/${post.slug}`;
  const excerpt = (post.excerpt || '').length > 600 ? post.excerpt.slice(0, 600).replace(/\s+\S*$/, '') + '…' : post.excerpt || '';
  const text = [`<b>${html(post.title)}</b>`, html(excerpt), html(link)].filter(Boolean).join('\n\n');
  const reply_markup = { inline_keyboard: [[{ text: READ_BUTTON[post.lang === 'dv' ? 1 : 0], url: link }]] };
  // What the channel post depends on: the title, the photo and the link. Edits
  // to the article text alone leave the channel post as it is.
  const hash = [post.title, post.cover_url || '', post.slug].join('\u0001');
  return { link, text, reply_markup, hash };
}

// Sends the channel post. Returns its message id, or null.
async function sendPost(post, siteUrl) {
  const chat_id = env('TELEGRAM_CHANNEL_ID');
  const { link, text, reply_markup, hash } = channelPost(post, siteUrl);
  let sent = null, photo = null;
  if (post.cover_url) {
    sent = await tg('sendPhoto', { chat_id, photo: post.cover_url, caption: text, parse_mode: 'HTML', reply_markup });
    if (sent) photo = post.cover_url;
  }
  if (!sent) sent = await tg('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { url: link, prefer_large_media: true }, reply_markup });
  return sent?.message_id ? { telegram_message_id: sent.message_id, telegram_photo: photo, telegram_hash: hash } : null;
}

const loadPost = async postId => ((await db(`posts?id=eq.${encodeURIComponent(postId)}&select=${POST_FIELDS}`)) || [])[0] || null;
const forget = { telegram_sent_at: null, telegram_message_id: null, telegram_photo: null, telegram_hash: null };

// Sends one article. Returns 'sent', 'skipped' or 'failed'.
export async function announce(postId, siteUrl) {
  if (!telegramReady() || !(await channelOn())) return 'skipped';
  // Claim the post first, so two calls can never post it twice. Only articles
  // that are live and went live within the last day are sent.
  const now = new Date();
  const claimed = await db(
    `posts?id=eq.${encodeURIComponent(postId)}&status=eq.published&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&telegram_sent_at=is.null&select=${POST_FIELDS}`,
    { method: 'PATCH', body: { telegram_sent_at: now.toISOString() } },
  );
  const post = claimed?.[0];
  if (!post) return 'skipped';
  const sent = await sendPost(post, siteUrl);
  // Without a post, let it try again next time.
  await db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: sent || { telegram_sent_at: null } });
  return sent ? 'sent' : 'failed';
}

// Keeps an article's channel post in step with the website: when its title or
// photo changes, the post is changed to match (a photo added or removed means
// a fresh post); edits to the text alone change nothing. When
// the article is no longer live it is removed. Returns 'updated', 'removed',
// 'unchanged', 'skipped' or 'failed'.
export async function syncPost(postId, siteUrl) {
  if (!telegramReady()) return 'skipped';
  const post = await loadPost(postId);
  if (!post?.telegram_message_id) return 'skipped';
  if (!isLive(post)) return removePost(postId);
  const chat_id = env('TELEGRAM_CHANNEL_ID');
  const message_id = post.telegram_message_id;
  const { text, reply_markup, hash } = channelPost(post, siteUrl);
  if (hash === post.telegram_hash) return 'unchanged';
  const save = body => db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body });
  const unchanged = out => out.ok || /not modified/i.test(out.description || '');
  // Telegram cannot turn a text post into a photo post (or back): replace it.
  if (!!post.telegram_photo !== !!post.cover_url) {
    const sent = await sendPost(post, siteUrl);
    if (!sent) return 'failed';
    await tgCall('deleteMessage', { chat_id, message_id });
    await save(sent);
    return 'updated';
  }
  let out;
  if (post.cover_url && post.cover_url !== post.telegram_photo) {
    out = await tgCall('editMessageMedia', { chat_id, message_id, media: { type: 'photo', media: post.cover_url, caption: text, parse_mode: 'HTML' }, reply_markup });
  } else if (post.cover_url) {
    out = await tgCall('editMessageCaption', { chat_id, message_id, caption: text, parse_mode: 'HTML', reply_markup });
  } else {
    out = await tgCall('editMessageText', { chat_id, message_id, text, parse_mode: 'HTML', link_preview_options: { url: channelPost(post, siteUrl).link, prefer_large_media: true }, reply_markup });
  }
  if (!unchanged(out)) return 'failed';
  await save({ telegram_photo: post.cover_url || null, telegram_hash: hash });
  return 'updated';
}

// Removes an article's channel post (before the article is deleted, or when
// it stops being live). It can then be posted again if it goes live again.
export async function removePost(postId) {
  if (!telegramReady()) return 'skipped';
  const post = await loadPost(postId);
  if (!post?.telegram_message_id) return 'skipped';
  const out = await tgCall('deleteMessage', { chat_id: env('TELEGRAM_CHANNEL_ID'), message_id: post.telegram_message_id });
  // Already gone from the channel counts as removed.
  if (!out.ok && !/not found|can't be deleted/i.test(out.description || '')) return 'failed';
  await db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: forget });
  return 'removed';
}

// Articles whose scheduled time has come and that are not posted yet.
export async function dueArticles() {
  const now = new Date();
  const rows = await db(`posts?status=eq.published&telegram_sent_at=is.null&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&select=id&limit=20`);
  return (rows || []).map(r => r.id);
}
