// The owner's Telegram channel. A newly published article is posted once:
// the cover photo first (when there is one), the title and link, and a
// "Read the article" button; a Listen button is added once the article is read
// aloud in its writer's voice (scripts/voice/make_audio.py). Later edits change
// that post to match, and an article that is deleted or taken off the site has its post removed.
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

// The same labels and links are in scripts/voice/make_audio.py.
const READ_BUTTON = ['Read the article', 'ލިޔުން ކިޔާ'];
const LISTEN_BUTTON = ['Listen', 'އަޑުއަހާ'];

// The address of a message in the channel (@name, or a -100… id).
function messageLink(messageId) {
  const channel = env('TELEGRAM_CHANNEL_ID');
  if (channel.startsWith('@')) return `https://t.me/${channel.slice(1)}/${messageId}`;
  if (/^-100\d+$/.test(channel)) return `https://t.me/c/${channel.slice(4)}/${messageId}`;
  return null;
}

// The article's audio message under its channel post, if any. Read on its own,
// so the rest still works before the database setup that adds it.
const audioOf = async postId => ((await db(`posts?id=eq.${encodeURIComponent(postId)}&select=telegram_audio_id`)) || [])[0]?.telegram_audio_id || null;
const POST_FIELDS = 'id,slug,title,section_id,cover_url,lang,status,published_at,telegram_sent_at,telegram_message_id,telegram_photo,telegram_hash';

const telegramReady = () => !!(env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_CHANNEL_ID') && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));
const channelOn = async () => !!((await db('site_settings?id=eq.1&select=telegram_on')) || [])[0]?.telegram_on;
const isLive = post => post.status === 'published' && new Date(post.published_at) <= new Date();

// The photo for the channel post: the article's own, or else its generated
// cover picture as a PNG (netlify/functions/cover.mjs). `v` changes with the
// title and section colour, so a new title gets a new picture.
async function photoFor(post, siteUrl) {
  if (post.cover_url) return post.cover_url;
  const [section] = post.section_id ? (await db(`sections?id=eq.${encodeURIComponent(post.section_id)}&select=color`)) || [] : [];
  let v = 2166136261;
  for (const ch of `${post.title}|${section?.color || ''}`) { v ^= ch.codePointAt(0); v = Math.imul(v, 16777619); }
  return `${siteUrl.replace(/\/$/, '')}/api/cover?p=${post.id}&v=${(v >>> 0).toString(36)}`;
}

// The channel post for an article: the title and link as the photo's
// caption, its Read button, and Listen when its audio is in the channel. No summary.
function channelPost(post, siteUrl, photo, audioId) {
  const link = `${siteUrl.replace(/\/$/, '')}/article/${post.slug}`;
  const text = `<b>${html(post.title)}</b>\n\n${html(link)}`;
  const i = post.lang === 'dv' ? 1 : 0;
  const row = [{ text: READ_BUTTON[i], url: link }];
  const listen = audioId && messageLink(audioId);
  if (listen) row.push({ text: LISTEN_BUTTON[i], url: listen });
  const reply_markup = { inline_keyboard: [row] };
  // What the channel post depends on: the title, the photo and the link. Edits
  // to the article text alone leave the channel post as it is.
  const hash = ['v2', post.title, photo || '', post.slug].join('\u0001');
  return { link, text, reply_markup, hash };
}

// Sends the channel post. Returns its message id, or null.
async function sendPost(post, siteUrl, audioId = null) {
  const chat_id = env('TELEGRAM_CHANNEL_ID');
  const wanted = await photoFor(post, siteUrl);
  const { link, text, reply_markup, hash } = channelPost(post, siteUrl, wanted, audioId);
  let photo = null;
  let sent = await tg('sendPhoto', { chat_id, photo: wanted, caption: text, parse_mode: 'HTML', reply_markup });
  if (sent) photo = wanted;
  // If Telegram can't take the photo, the post still goes out as text.
  else sent = await tg('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { url: link, prefer_large_media: true }, reply_markup });
  return sent?.message_id ? { telegram_message_id: sent.message_id, telegram_photo: photo, telegram_hash: photo ? hash : null } : null;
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
// photo changes, the post is changed to match (an old text-only post is
// replaced by a photo post); edits to the text alone change nothing. When
// the article is no longer live it is removed. Returns 'updated', 'removed',
// 'unchanged', 'skipped' or 'failed'.
export async function syncPost(postId, siteUrl) {
  if (!telegramReady()) return 'skipped';
  const post = await loadPost(postId);
  if (!post?.telegram_message_id) return 'skipped';
  if (!isLive(post)) return removePost(postId);
  const chat_id = env('TELEGRAM_CHANNEL_ID');
  const message_id = post.telegram_message_id;
  const photo = await photoFor(post, siteUrl);
  const audioId = await audioOf(postId);
  const { text, reply_markup, hash } = channelPost(post, siteUrl, photo, audioId);
  if (hash === post.telegram_hash) return 'unchanged';
  const save = body => db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body });
  const unchanged = out => out.ok || /not modified/i.test(out.description || '');
  // Telegram cannot turn a text post into a photo post: replace it.
  if (!post.telegram_photo) {
    const sent = await sendPost(post, siteUrl, audioId);
    if (!sent) return 'failed';
    await tgCall('deleteMessage', { chat_id, message_id });
    await save(sent);
    return 'updated';
  }
  const out = photo !== post.telegram_photo
    ? await tgCall('editMessageMedia', { chat_id, message_id, media: { type: 'photo', media: photo, caption: text, parse_mode: 'HTML' }, reply_markup })
    : await tgCall('editMessageCaption', { chat_id, message_id, caption: text, parse_mode: 'HTML', reply_markup });
  if (!unchanged(out)) return 'failed';
  await save({ telegram_photo: photo, telegram_hash: hash });
  return 'updated';
}

// Removes an article's channel post (before the article is deleted, or when
// it stops being live). It can then be posted again if it goes live again.
export async function removePost(postId) {
  if (!telegramReady()) return 'skipped';
  const post = await loadPost(postId);
  if (!post?.telegram_message_id) return 'skipped';
  const out = await tgCall('deleteMessage', { chat_id: env('TELEGRAM_CHANNEL_ID'), message_id: post.telegram_message_id });
  // The article read aloud, sent under the post, goes with it.
  const audioId = await audioOf(postId);
  if (audioId) {
    await tgCall('deleteMessage', { chat_id: env('TELEGRAM_CHANNEL_ID'), message_id: audioId });
    await db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: { telegram_audio_id: null } });
  }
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
