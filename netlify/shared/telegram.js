// The owner's Telegram channels (Site settings > Telegram channels). A newly
// published article is posted once to every channel that is on: the cover
// photo first (when there is one), the title and link, and a "Read the
// article" button; a Listen button is added once the article is read aloud in
// its writer's voice (scripts/voice/make_audio.py). Later edits change those
// posts to match, and an article that is deleted or taken off the site has its
// posts removed. Needs TELEGRAM_BOT_TOKEN on Netlify and the bot as an admin of
// each channel; without the token, or with the switch off in Site settings, it
// does nothing.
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

// The address of a message in a channel: t.me/name/… for a public channel,
// t.me/c/… (members only) for a private one.
function messageLink(channel, messageId) {
  if (channel.username) return `https://t.me/${channel.username}/${messageId}`;
  if (/^-100\d+$/.test(channel.chat_id)) return `https://t.me/c/${channel.chat_id.slice(4)}/${messageId}`;
  return null;
}

const POST_FIELDS = 'id,slug,title,section_id,cover_url,lang,status,published_at,telegram_sent_at';
const CHANNEL_FIELDS = 'id,chat_id,username,title,active';

const telegramReady = () => !!(env('TELEGRAM_BOT_TOKEN') && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));
const channelOn = async () => !!((await db('site_settings?id=eq.1&select=telegram_on')) || [])[0]?.telegram_on;
const isLive = post => post.status === 'published' && new Date(post.published_at) <= new Date();

// The channels the site posts to, in the owner's order (Site settings >
// Telegram channels), or null until the database setup that adds them has run.
export async function channels() {
  const rows = await db(`telegram_channels?select=${CHANNEL_FIELDS}&order=position.asc,created_at.asc`);
  if (!rows) return null;
  if (rows.length || !env('TELEGRAM_CHANNEL_ID')) return rows;
  const [settings] = (await db('site_settings?id=eq.1&select=channels_moved')) || [];
  return settings && !settings.channels_moved ? moveFirstChannel() : rows;
}

// Before there was a list, the one channel was the TELEGRAM_CHANNEL_ID setting
// and each article kept its post on itself. Moves both into the list, once
// (after that the owner's list is all there is, even if they empty it).
async function moveFirstChannel() {
  const chat = await tg('getChat', { chat_id: env('TELEGRAM_CHANNEL_ID') });
  const body = { chat_id: chat ? String(chat.id) : env('TELEGRAM_CHANNEL_ID'), username: chat?.username || null, title: chat?.title || env('TELEGRAM_CHANNEL_ID') };
  await db('telegram_channels?on_conflict=chat_id', { method: 'POST', prefer: 'resolution=ignore-duplicates', body });
  const rows = (await db(`telegram_channels?select=${CHANNEL_FIELDS}&order=position.asc,created_at.asc`)) || [];
  const first = rows.find(c => c.chat_id === body.chat_id);
  const old = first && await db('posts?telegram_message_id=not.is.null&select=id,telegram_message_id,telegram_photo,telegram_hash,telegram_audio_id,telegram_sent_at');
  if (old?.length) {
    await db('channel_posts?on_conflict=post_id,channel_id', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: old.map(p => ({
      post_id: p.id, channel_id: first.id, message_id: p.telegram_message_id, photo: p.telegram_photo, hash: p.telegram_hash, audio_id: p.telegram_audio_id, sent_at: p.telegram_sent_at || new Date().toISOString(),
    })) });
  }
  await db('site_settings?id=eq.1', { method: 'PATCH', body: { channels_moved: true } });
  return rows;
}

// The article's posts, one for each channel it was posted to.
const postsOf = async postId => (await db(`channel_posts?post_id=eq.${encodeURIComponent(postId)}&select=channel_id,message_id,photo,hash,audio_id,channel:telegram_channels(${CHANNEL_FIELDS})`)) || [];
const where = row => `channel_posts?post_id=eq.${encodeURIComponent(row.post_id)}&channel_id=eq.${row.channel_id}`;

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
// caption, its Read button, and Listen when its audio is in that channel. No summary.
function channelPost(post, siteUrl, photo, channel, audioId) {
  const link = `${siteUrl.replace(/\/$/, '')}/article/${post.slug}`;
  const text = `<b>${html(post.title)}</b>\n\n${html(link)}`;
  const i = post.lang === 'dv' ? 1 : 0;
  const row = [{ text: READ_BUTTON[i], url: link }];
  const listen = audioId && messageLink(channel, audioId);
  if (listen) row.push({ text: LISTEN_BUTTON[i], url: listen });
  const reply_markup = { inline_keyboard: [row] };
  // What the channel post depends on: the title, the photo and the link. Edits
  // to the article text alone leave the channel post as it is.
  const hash = ['v2', post.title, photo || '', post.slug].join('\u0001');
  return { link, text, reply_markup, hash };
}

// Sends the article's post to one channel. Returns { message_id, photo, hash }, or null.
async function sendPost(channel, post, siteUrl, audioId = null) {
  const chat_id = channel.chat_id;
  const wanted = await photoFor(post, siteUrl);
  const { link, text, reply_markup, hash } = channelPost(post, siteUrl, wanted, channel, audioId);
  let photo = null;
  let sent = await tg('sendPhoto', { chat_id, photo: wanted, caption: text, parse_mode: 'HTML', reply_markup });
  if (sent) photo = wanted;
  // If Telegram can't take the photo, the post still goes out as text.
  else sent = await tg('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { url: link, prefer_large_media: true }, reply_markup });
  return sent?.message_id ? { message_id: sent.message_id, photo, hash: photo ? hash : null } : null;
}

const loadPost = async postId => ((await db(`posts?id=eq.${encodeURIComponent(postId)}&select=${POST_FIELDS}`)) || [])[0] || null;
const unsend = postId => db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: { telegram_sent_at: null } });

// Sends one article to every channel that is on. Returns 'sent', 'skipped',
// 'partly' (some channels failed; they are tried again later) or 'failed'.
export async function announce(postId, siteUrl) {
  if (!telegramReady() || !(await channelOn())) return 'skipped';
  const all = await channels();
  if (!all) return 'skipped';
  const list = all.filter(c => c.active);
  // Claim the post first, so two calls can never post it twice. Only articles
  // that are live and went live within the last day are sent.
  const now = new Date();
  const claimed = await db(
    `posts?id=eq.${encodeURIComponent(postId)}&status=eq.published&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&telegram_sent_at=is.null&select=${POST_FIELDS}`,
    { method: 'PATCH', body: { telegram_sent_at: now.toISOString() } },
  );
  const post = claimed?.[0];
  if (!post) return 'skipped';
  // With every channel off, the article is marked as handled and posted nowhere.
  let sent = 0, failed = 0;
  for (const channel of list) {
    // Each channel is claimed too: one already posted to is skipped.
    const row = { post_id: post.id, channel_id: channel.id };
    const mine = await db('channel_posts?on_conflict=post_id,channel_id', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: row });
    if (!mine?.length) continue;
    const out = await sendPost(channel, post, siteUrl);
    if (out) { await db(where(row), { method: 'PATCH', body: out }); sent += 1; }
    else { await db(where(row), { method: 'DELETE' }); failed += 1; }
  }
  // A channel that failed is tried again next time.
  if (failed) await unsend(postId);
  return failed ? (sent ? 'partly' : 'failed') : sent ? 'sent' : 'skipped';
}

// Keeps an article's channel posts in step with the website: when its title or
// photo changes, each post is changed to match (an old text-only post is
// replaced by a photo post); edits to the text alone change nothing. When
// the article is no longer live they are removed. Returns 'updated', 'removed',
// 'unchanged', 'skipped' or 'failed'.
export async function syncPost(postId, siteUrl) {
  if (!telegramReady()) return 'skipped';
  const post = await loadPost(postId);
  const rows = post ? await postsOf(postId) : [];
  if (!rows.length) return 'skipped';
  if (!isLive(post)) return removePost(postId);
  const photo = await photoFor(post, siteUrl);
  const results = [];
  for (const row of rows) results.push(await syncOne({ ...row, post_id: post.id }, post, siteUrl, photo));
  return results.includes('failed') ? 'failed' : results.includes('updated') ? 'updated' : 'unchanged';
}

async function syncOne(row, post, siteUrl, photo) {
  const { channel } = row;
  const { text, reply_markup, hash } = channelPost(post, siteUrl, photo, channel, row.audio_id);
  if (hash === row.hash) return 'unchanged';
  const chat_id = channel.chat_id, message_id = row.message_id;
  const save = body => db(where(row), { method: 'PATCH', body });
  const done = out => out.ok || /not modified/i.test(out.description || '');
  // Telegram cannot turn a text post into a photo post: replace it.
  if (!row.photo) {
    const sent = await sendPost(channel, post, siteUrl, row.audio_id);
    if (!sent) return 'failed';
    await tgCall('deleteMessage', { chat_id, message_id });
    await save(sent);
    return 'updated';
  }
  const out = photo !== row.photo
    ? await tgCall('editMessageMedia', { chat_id, message_id, media: { type: 'photo', media: photo, caption: text, parse_mode: 'HTML' }, reply_markup })
    : await tgCall('editMessageCaption', { chat_id, message_id, caption: text, parse_mode: 'HTML', reply_markup });
  if (!done(out)) return 'failed';
  await save({ photo, hash });
  return 'updated';
}

// Removes an article's posts from every channel (before the article is
// deleted, or when it stops being live), with the audio sent under them. It
// can then be posted again if it goes live again.
export async function removePost(postId) {
  if (!telegramReady()) return 'skipped';
  const rows = await postsOf(postId);
  if (!rows.length) return 'skipped';
  let failed = false;
  for (const row of rows) {
    const chat_id = row.channel.chat_id;
    const out = row.message_id ? await tgCall('deleteMessage', { chat_id, message_id: row.message_id }) : { ok: true };
    if (row.audio_id) await tgCall('deleteMessage', { chat_id, message_id: row.audio_id });
    // Already gone from the channel counts as removed.
    if (!out.ok && !/not found|can't be deleted/i.test(out.description || '')) { failed = true; continue; }
    await db(where({ ...row, post_id: postId }), { method: 'DELETE' });
  }
  if (failed) return 'failed';
  await unsend(postId);
  return 'removed';
}

// Articles whose scheduled time has come and that are not posted yet, oldest first.
export async function dueArticles() {
  const now = new Date();
  const rows = await db(`posts?status=eq.published&telegram_sent_at=is.null&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&select=id,published_at&order=published_at.asc&limit=20`);
  return rows || [];
}
