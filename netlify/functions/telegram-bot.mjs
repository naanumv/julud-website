// The Telegram writing bot. Writers link their Telegram account in the Studio
// (My profile), then send articles to the bot in a private chat:
//   1. "New article" (or just start sending): the bot collects every text and
//      photo in order, so long texts that Telegram splits are joined again.
//   2. "Done": the article is saved as a draft. The bot answers with a link
//      to it and, for writers allowed to publish, a Publish button (others get
//      Send for review). Publishing posts it to the channel as usual.
// Telegram proves each call with a secret made from the bot token, so only
// Telegram can talk to this address. People who are not linked writers only
// get a polite note. Only the owner can switch the bot on or off, with the
// "Writing bot" switch in Site settings.
// The writing helper (netlify/shared/assistant.js) starts only from its own
// button (/write) or a voice message, so plain text stays the article itself.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { keyHeaders } from '../shared/db.js';
import { db, tg } from '../shared/telegram.js';
import { buildArticle, joinParts } from '../shared/bot-article.js';
import { B, bt } from '../shared/bot-text.js';
import { PROFILE, SECTIONS, keyboard, menu, say, sectionLabel, openRow, sessionFor, draftButtons, savedText, publishDraft } from '../shared/bot-draft.js';
import { helperReady, startHelper, toHelper, isHelper, endHelper } from '../shared/assistant.js';

const env = name => process.env[name] || '';
const ok = () => new Response('ok');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const site = req => (env('URL') || new URL(req.url).origin).replace(/\/$/, '');
const secret = () => createHash('sha256').update('juloodh-telegram-bot:' + env('TELEGRAM_BOT_TOKEN')).digest('hex').slice(0, 48);
const ready = () => !!(env('TELEGRAM_BOT_TOKEN') && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));
const isLabel = (text, key) => B[key].includes(text);

function sameSecret(given) {
  const a = Buffer.from(given || ''), b = Buffer.from(secret());
  return a.length === b.length && timingSafeEqual(a, b);
}


const MAX_ACCOUNTS = 5;
// The Telegram account's own name and @username, as saved for the writer.
const details = from => ({ first_name: from.first_name || '', last_name: from.last_name || '', username: from.username || '' });

// The writer this Telegram account is linked to. Keeps the saved name and
// @username up to date when they change in Telegram.
async function writerFor(from) {
  const rows = await db(`telegram_accounts?telegram_user_id=eq.${from.id}&select=first_name,last_name,username,profile:profiles(${PROFILE})`);
  const row = rows?.[0];
  if (!row?.profile) return null;
  const now = details(from);
  if (Object.keys(now).some(k => now[k] !== row[k])) {
    await db(`telegram_accounts?telegram_user_id=eq.${from.id}`, { method: 'PATCH', body: { ...now, last_seen_at: new Date().toISOString() } });
  }
  return row.profile;
}

// ----- Linking: the writer sends the one-time code from My profile -----
async function link(msg, code) {
  const rows = await db(`profiles?telegram_code=eq.${encodeURIComponent(code.toUpperCase())}&telegram_code_expires=gt.${new Date().toISOString()}&select=${PROFILE}`);
  const writer = rows?.[0];
  const lang = writer?.telegram_lang || (msg.from.language_code === 'dv' ? 'dv' : 'en');
  if (!writer) return say(msg.chat.id, bt(lang, 'bad_code'));
  const mine = (await db(`telegram_accounts?profile_id=eq.${writer.id}&select=telegram_user_id`)) || [];
  if (mine.length >= MAX_ACCOUNTS && !mine.some(a => a.telegram_user_id === msg.from.id)) return say(msg.chat.id, bt(lang, 'too_many', { n: MAX_ACCOUNTS }));
  // A Telegram account belongs to one writer: linking it here moves it.
  await db('telegram_accounts?on_conflict=telegram_user_id', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: { telegram_user_id: msg.from.id, profile_id: writer.id, ...details(msg.from), linked_at: new Date().toISOString(), last_seen_at: new Date().toISOString() },
  });
  await db(`profiles?id=eq.${writer.id}`, { method: 'PATCH', body: { telegram_code: null, telegram_code_expires: null } });
  return say(msg.chat.id, bt(lang, 'linked', { name: writer.display_name }), keyboard(lang));
}

// ----- Collecting an article -----
const promptText = (lang, session) => {
  const parts = session?.parts || [];
  if (!parts.length) return bt(lang, 'new_prompt');
  const words = joinParts(parts).split(/\s+/).filter(Boolean).length;
  return `${bt(lang, 'new_prompt')}\n\n${bt(lang, 'received', { n: parts.length, w: words })}`;
};
const promptButtons = lang => ({ inline_keyboard: [[{ text: bt(lang, 'btn_done'), callback_data: 'done' }, { text: bt(lang, 'btn_cancel'), callback_data: 'cancel' }]] });

async function startSession(msg, writer) {
  await closePrompt(await sessionFor(msg.from.id));
  await db(`telegram_sessions?telegram_user_id=eq.${msg.from.id}`, { method: 'DELETE' });
  const sent = await say(msg.chat.id, bt(writer.telegram_lang, 'new_prompt'), promptButtons(writer.telegram_lang));
  const rows = await db('telegram_sessions', { method: 'POST', body: { telegram_user_id: msg.from.id, profile_id: writer.id, chat_id: msg.chat.id, prompt_message_id: sent?.message_id ?? null } });
  return rows?.[0] || null;
}

// Takes the Done and Cancel buttons off the old instructions.
async function closePrompt(session) {
  if (session?.prompt_message_id) await tg('editMessageReplyMarkup', { chat_id: session.chat_id, message_id: session.prompt_message_id, reply_markup: { inline_keyboard: [] } });
}

async function addPart(msg, writer) {
  const lang = writer.telegram_lang;
  let session = await sessionFor(msg.from.id);
  if (!session) session = await startSession(msg, writer);
  if (!session) return say(msg.chat.id, bt(lang, 'error'));
  let photo = null;
  if (msg.photo?.length) {
    if (session.parts.some(p => p.photo)) await say(msg.chat.id, bt(lang, 'one_photo'));
    else photo = [...msg.photo].filter(p => !p.file_size || p.file_size <= 5e6).pop()?.file_id || null;
  }
  const count = await db('rpc/telegram_add_part', { method: 'POST', body: { p_user: msg.from.id, p_part: { id: msg.message_id, text: msg.text ?? msg.caption ?? '', photo } } });
  if (!count) return say(msg.chat.id, bt(lang, 'error'));
  await tg('setMessageReaction', { chat_id: msg.chat.id, message_id: msg.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] });
  const fresh = await sessionFor(msg.from.id);
  if (fresh?.prompt_message_id) await tg('editMessageText', { chat_id: fresh.chat_id, message_id: fresh.prompt_message_id, text: promptText(lang, fresh), reply_markup: promptButtons(lang) });
}

// Copies the cover photo from Telegram into the site's image storage.
async function storePhoto(fileId) {
  const file = await tg('getFile', { file_id: fileId });
  if (!file?.file_path) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${env('TELEGRAM_BOT_TOKEN')}/${file.file_path}`).catch(() => null);
  if (!res?.ok) return null;
  const path = `telegram/${randomUUID()}.jpg`;
  const up = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/media/${path}`, {
    method: 'POST', headers: { ...keyHeaders(env('SUPABASE_SERVICE_ROLE_KEY')), 'Content-Type': 'image/jpeg' }, body: await res.arrayBuffer(),
  }).catch(() => null);
  return up?.ok ? `${env('SUPABASE_URL')}/storage/v1/object/public/media/${path}` : null;
}


async function finish(from, chatId, writer, base) {
  const lang = writer.telegram_lang;
  const session = await sessionFor(from.id);
  if (!session?.parts?.length) return bt(lang, 'nothing_yet');
  const sections = await db(SECTIONS) || [];
  const a = buildArticle(session.parts, sections);
  if (!a.title || !a.body_text) return bt(lang, 'need_text');
  const cover_url = a.photo ? await storePhoto(a.photo) : null;
  const fields = {
    title: a.title, body: a.body, body_text: a.body_text, excerpt: a.excerpt, lang: a.lang,
    reading_minutes: a.reading_minutes, section_id: a.section?.id || null, is_breaking: a.is_breaking,
    cover_url, cover_alt: cover_url ? a.cover_alt : '', author_id: writer.id, status: 'draft',
  };
  let post = null;
  for (let i = 0; i < 5 && !post; i++) {
    const rows = await db('posts?select=id,slug', { method: 'POST', body: { ...fields, slug: i ? `${a.slug}-${Math.random().toString(36).slice(2, 6)}` : a.slug } });
    post = rows?.[0];
  }
  if (!post) return bt(lang, 'error');
  await closePrompt(session);
  await db(`telegram_sessions?telegram_user_id=eq.${from.id}`, { method: 'DELETE' });
  const sectionName = a.section ? sectionLabel(lang, a.section) : '';
  await say(chatId, savedText(lang, { ...a, cover_url, cover_alt: a.cover_alt }, sectionName) + (a.title_made ? bt(lang, 'title_made') : ''), draftButtons(lang, base, post, writer, sections, a.section?.id));
  // A photo with no description: the writer's next message becomes it.
  if (cover_url && !a.cover_alt) {
    await db('telegram_sessions', { method: 'POST', body: { telegram_user_id: from.id, profile_id: writer.id, chat_id: chatId, parts: [{ alt_for: post.id }] } });
    await say(chatId, bt(lang, 'ask_alt'));
  }
  return null;
}

// ----- The cover photo's description, sent after Done -----
async function saveAlt(msg, writer, base, postId) {
  const lang = writer.telegram_lang;
  await db(`telegram_sessions?telegram_user_id=eq.${msg.from.id}`, { method: 'DELETE' });
  const alt = msg.text.trim().slice(0, 300);
  const [post] = await db(`posts?id=eq.${postId}&select=id,slug,title,body_text,reading_minutes,cover_url,cover_alt,status,author_id,section_id`) || [];
  if (!post || post.author_id !== writer.id) return say(msg.chat.id, bt(lang, 'gone'));
  const done = await db(`posts?id=eq.${post.id}&status=in.(draft,review)`, { method: 'PATCH', body: { cover_alt: alt } });
  if (!done?.length) return say(msg.chat.id, bt(lang, 'error'));
  const sections = await db(SECTIONS) || [];
  const sec = sections.find(s => s.id === post.section_id);
  const words = (post.body_text || '').split(/\s+/).filter(Boolean).length;
  return say(msg.chat.id, bt(lang, 'alt_saved', { alt }) + '\n\n' + savedText(lang, { ...post, cover_alt: alt, words }, sec ? sectionLabel(lang, sec) : ''), draftButtons(lang, base, post, writer, sections, post.section_id));
}

// ----- Choosing the section under a draft -----
async function chooseSection(cb, writer, base, postId, index) {
  const lang = writer.telegram_lang;
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return bt(lang, 'gone');
  const sections = await db(SECTIONS) || [];
  const sec = sections[Number(index)];
  const [post] = await db(`posts?id=eq.${postId}&select=id,slug,title,body_text,reading_minutes,cover_url,cover_alt,status,author_id`) || [];
  if (!post || !sec) return bt(lang, 'gone');
  const staff = writer.role === 'owner' || writer.role === 'editor';
  if (post.author_id !== writer.id && !staff) return bt(lang, 'not_allowed');
  if (post.status === 'published') return bt(lang, 'already_live');
  const done = await db(`posts?id=eq.${post.id}&status=in.(draft,review)`, { method: 'PATCH', body: { section_id: sec.id, is_breaking: sec.slug === 'breaking-news' } });
  if (!done?.length) return bt(lang, 'error');
  const words = (post.body_text || '').split(/\s+/).filter(Boolean).length;
  await tg('editMessageText', {
    chat_id: cb.message.chat.id, message_id: cb.message.message_id, link_preview_options: { is_disabled: true },
    text: savedText(lang, { ...post, words }, sectionLabel(lang, sec)),
    reply_markup: draftButtons(lang, base, post, writer, sections, sec.id),
  });
  return { toast: bt(lang, 'section_set', { section: sectionLabel(lang, sec) }) };
}

// ----- Publish or send for review from the bot -----
async function decide(cb, writer, base, action, postId) {
  const lang = writer.telegram_lang;
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return bt(lang, 'gone');
  const [post] = await db(`posts?id=eq.${postId}&select=id,slug,title,body_text,section_id,cover_url,cover_alt,status,author_id,published_at`) || [];
  if (!post) return bt(lang, 'gone');
  const staff = writer.role === 'owner' || writer.role === 'editor';
  if (post.author_id !== writer.id && !staff) return bt(lang, 'not_allowed');
  const where = { chat_id: cb.message.chat.id, message_id: cb.message.message_id, link_preview_options: { is_disabled: true } };
  const viewButton = { inline_keyboard: [[{ text: bt(lang, 'btn_view'), url: `${base}/article/${post.slug}` }]] };
  if (post.status === 'published') {
    await tg('editMessageReplyMarkup', { ...where, reply_markup: viewButton });
    return bt(lang, 'already_live');
  }
  if (action === 'rev') {
    await db(`posts?id=eq.${post.id}&status=eq.draft`, { method: 'PATCH', body: { status: 'review' } });
    await tg('editMessageText', { ...where, text: bt(lang, 'sent_review', { title: post.title }), reply_markup: { inline_keyboard: [openRow(lang, base, post)] } });
    return null;
  }
  const why = await publishDraft(writer, post.id, base);
  if (why === 'no_alt_alert') {
    // The writer's next line becomes the photo's description.
    await db(`telegram_sessions?telegram_user_id=eq.${cb.from.id}`, { method: 'DELETE' });
    await db('telegram_sessions', { method: 'POST', body: { telegram_user_id: cb.from.id, profile_id: writer.id, chat_id: cb.message.chat.id, parts: [{ alt_for: post.id }] } });
  }
  if (why) return bt(lang, why);
  await tg('editMessageText', { ...where, text: bt(lang, 'published', { title: post.title }), reply_markup: viewButton });
  return null;
}

// ----- Telegram updates -----
async function onMessage(msg, base) {
  if (msg.chat?.type !== 'private' || !msg.from || msg.from.is_bot) return;
  const text = (msg.text || '').trim();
  // The code from My profile, sent by the Start button or typed (spaces allowed).
  const code = text.match(/^\/start\s+([A-Za-z0-9]{6})$/) || text.replace(/\s+/g, '').match(/^([A-Za-z0-9]{6})$/);
  const writer = await writerFor(msg.from);
  if (code && (!writer || text.startsWith('/start'))) return link(msg, code[1]);
  if (!writer) return say(msg.chat.id, `${B.welcome_stranger[0]}\n\n${B.welcome_stranger[1]}`, { remove_keyboard: true });
  const lang = writer.telegram_lang;
  if (text === '/start' || text === '/help') return say(msg.chat.id, bt(lang, 'hello', { name: writer.display_name }), keyboard(lang));
  if (text === '/menu' || isLabel(text, 'btn_menu')) return say(msg.chat.id, bt(lang, 'menu_title'), menu(lang));
  // The old bottom buttons still work until the writer's keyboard changes to Menu.
  if (text === '/new' || isLabel(text, 'btn_new')) return startSession(msg, writer);
  // The writing helper starts only from its own button or command, or from a
  // voice message; plain text is still the article itself.
  if (text === '/write' || isLabel(text, 'btn_helper')) return startHelper(msg, writer, base);
  if (msg.voice) return toHelper(msg, writer, base);
  if (text === '/language' || isLabel(text, 'btn_lang')) return switchLanguage(msg.chat.id, writer);
  if (text === '/cancel') {
    const session = await sessionFor(msg.from.id);
    if (isHelper(session)) return endHelper(msg.from.id, msg.chat.id, writer);
    await closePrompt(session);
    await db(`telegram_sessions?telegram_user_id=eq.${msg.from.id}`, { method: 'DELETE' });
    return say(msg.chat.id, bt(lang, 'cancelled'), keyboard(lang));
  }
  if (text === '/done') {
    const note = await finish(msg.from, msg.chat.id, writer, base);
    return note && say(msg.chat.id, note);
  }
  if (!msg.text && !msg.photo) return say(msg.chat.id, bt(lang, helperReady() ? 'only_text_helper' : 'only_text'));
  // Waiting for the cover photo's description: a plain text message is it.
  const waiting = await sessionFor(msg.from.id);
  // Talking to the writing helper: a text message is the next request.
  if (isHelper(waiting) && msg.text && !msg.text.startsWith('/')) return toHelper(msg, writer, base);
  if (isHelper(waiting)) await db(`telegram_sessions?telegram_user_id=eq.${msg.from.id}`, { method: 'DELETE' });
  if (waiting?.parts?.[0]?.alt_for) {
    if (msg.text && !msg.text.startsWith('/')) return saveAlt(msg, writer, base, waiting.parts[0].alt_for);
    await db(`telegram_sessions?telegram_user_id=eq.${msg.from.id}`, { method: 'DELETE' });
  }
  return addPart(msg, writer);
}

async function switchLanguage(chatId, writer) {
  const next = writer.telegram_lang === 'dv' ? 'en' : 'dv';
  await db(`profiles?id=eq.${writer.id}`, { method: 'PATCH', body: { telegram_lang: next } });
  await say(chatId, bt(next, 'lang_set'), keyboard(next));
  return next;
}

// A choice from the Menu: the same as its command.
async function fromMenu(cb, writer, base) {
  const msg = { from: cb.from, chat: cb.message.chat };
  if (cb.data === 'm:new') return startSession(msg, writer);
  if (cb.data === 'm:help') return startHelper(msg, writer, base);
  if (cb.data === 'm:lang') {
    const next = await switchLanguage(msg.chat.id, writer);
    return tg('editMessageText', { chat_id: msg.chat.id, message_id: cb.message.message_id, text: bt(next, 'menu_title'), reply_markup: menu(next) });
  }
  return null;
}

async function onCallback(cb, base) {
  const writer = await writerFor(cb.from);
  let note = null;
  if (!writer) note = B.not_allowed[0];
  else if (String(cb.data).startsWith('m:')) await fromMenu(cb, writer, base);
  else if (cb.data === 'done') note = await finish(cb.from, cb.message.chat.id, writer, base);
  else if (cb.data === 'hfin') {
    await tg('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
    await endHelper(cb.from.id, cb.message.chat.id, writer);
  }
  else if (cb.data === 'cancel') {
    const session = await sessionFor(cb.from.id);
    await closePrompt(session);
    await db(`telegram_sessions?telegram_user_id=eq.${cb.from.id}`, { method: 'DELETE' });
    await say(cb.message.chat.id, bt(writer.telegram_lang, 'cancelled'), keyboard(writer.telegram_lang));
  } else {
    const [action, id, extra] = String(cb.data || '').split(':');
    if (action === 'pub' || action === 'rev') note = await decide(cb, writer, base, action, id || '');
    if (action === 'sec') note = await chooseSection(cb, writer, base, id || '', extra);
  }
  const answer = note?.toast ? { text: note.toast } : note ? { text: note, show_alert: true } : {};
  await tg('answerCallbackQuery', { callback_query_id: cb.id, ...answer });
}

// ----- The owner connects the bot once, from Site settings -----
// Is Telegram sending this bot's messages to this site right now?
const isConnected = async req => (await tg('getWebhookInfo', {}))?.url === `${site(req)}/api/telegram-bot`;

// The owner's switch: { on: true } connects the bot, { on: false } unhooks it
// so it stops answering. Anyone who is not the signed-in owner is refused.
async function setup(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const who = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${token}` } });
  if (!who.ok) return json({ error: 'not_allowed' }, 403);
  const user = await who.json();
  const [me] = await db(`profiles?id=eq.${user.id}&select=role`) || [];
  if (me?.role !== 'owner') return json({ error: 'not_allowed' }, 403);
  const { on = true } = await req.json().catch(() => ({}));
  const bot = await tg('getMe', {});
  if (!bot) return json({ error: 'telegram' }, 502);
  if (!on) {
    if (!(await tg('deleteWebhook', { drop_pending_updates: true }))) return json({ error: 'telegram' }, 502);
    return json({ ok: true, connected: false, username: bot.username || '' });
  }
  const hooked = await tg('setWebhook', { url: `${site(req)}/api/telegram-bot`, secret_token: secret(), max_connections: 1, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  if (!hooked) return json({ error: 'telegram' }, 502);
  for (const [lang, code] of [['en', undefined], ['dv', 'dv']]) {
    const i = lang === 'dv' ? 1 : 0;
    await tg('setMyCommands', { commands: [
      { command: 'menu', description: B.btn_menu[i] }, { command: 'new', description: B.btn_new[i] }, { command: 'write', description: B.btn_helper[i] }, { command: 'done', description: B.btn_done[i] },
      { command: 'cancel', description: B.btn_cancel[i] }, { command: 'language', description: B.btn_lang[i] },
    ], ...(code ? { language_code: code } : {}) });
  }
  return json({ ok: true, connected: true, username: bot.username || '' });
}

export default async req => {
  if (!ready()) return req.method === 'GET' ? json({}) : json({ error: 'not_set_up' }, 503);
  if (req.method === 'GET') {
    const bot = await tg('getMe', {});
    return json({ username: bot?.username || '', connected: await isConnected(req) });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const given = req.headers.get('x-telegram-bot-api-secret-token');
  if (given === null) return setup(req);
  if (!sameSecret(given)) return new Response('forbidden', { status: 403 });
  const update = await req.json().catch(() => ({}));
  try {
    if (update.message) await onMessage(update.message, site(req));
    else if (update.callback_query) await onCallback(update.callback_query, site(req));
  } catch (err) {
    console.error('telegram-bot', err);
    const chat = update.message?.chat?.id || update.callback_query?.message?.chat?.id;
    if (chat) await say(chat, `${B.error[0]}\n${B.error[1]}`);
  }
  return ok();
};

export const config = { path: '/api/telegram-bot' };
