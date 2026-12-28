// The writing helper, for writers only. In the Telegram bot a writer taps
// "Writing helper" (or sends /write, or just sends a voice message); in the
// Studio they open Writing helper (js/studio/helper.js). They say what to
// write, by text or voice. The helper writes a title and article and saves it
// as a draft; each further message changes that draft ("make it shorter",
// "change the title"). Nothing goes live until the writer taps Publish, or
// asks the helper to post it. Plain text sent to the bot outside the helper is
// still the article itself, as before (netlify/functions/telegram-bot.mjs).
// The helper has its own name (Site settings > Writing helper) and never names
// the AI behind it. Gemini writes, from Google AI Studio (GEMINI_API_KEY on
// Netlify). Answers can take a while, so the work runs in the background
// (netlify/functions/assistant.mjs) while the bot or the page answers at once.
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { db, tg } from './telegram.js';
import { buildArticle } from './bot-article.js';
import { bt } from './bot-text.js';
import { SECTIONS, keyboard, say, sectionLabel, sessionFor, draftButtons, savedText, publishDraft, canPublish } from './bot-draft.js';

const env = name => process.env[name] || '';
const HOUR = 36e5;
const HISTORY = 8;          // turns the helper remembers in one conversation
const MAX_VOICE = 5e6;      // bytes; about 10 minutes of a Telegram voice message

export const helperReady = () => !!env('GEMINI_API_KEY');
export const isHelper = session => !!session?.parts?.[0]?.helper;
// Proves to the background function that a job came from the site itself.
export const jobSecret = () => createHash('sha256').update('juloodh-writing-helper:' + env('SUPABASE_SERVICE_ROLE_KEY')).digest('hex').slice(0, 48);

async function helperName() {
  const [s] = (await db('site_settings?id=eq.1&select=assistant_name')) || [];
  return (s?.assistant_name || '').trim();
}
const nameOr = (lang, name) => name || bt(lang, 'helper_default_name');

const finishButton = lang => ({ inline_keyboard: [[{ text: bt(lang, 'btn_helper_done'), callback_data: 'hfin' }]] });

async function saveSession(telegramId, writer, chatId, helper) {
  await db(`telegram_sessions?telegram_user_id=eq.${telegramId}`, { method: 'DELETE' });
  await db('telegram_sessions', { method: 'POST', body: {
    telegram_user_id: telegramId, profile_id: writer.id, chat_id: chatId, parts: [{ helper }], expires_at: new Date(Date.now() + HOUR).toISOString(),
  } });
}

// "Writing helper" or /write: says hello and waits for the request.
export async function startHelper(msg, writer) {
  const lang = writer.telegram_lang;
  if (!helperReady()) return say(msg.chat.id, bt(lang, 'helper_not_set_up'));
  await saveSession(msg.from.id, writer, msg.chat.id, { post_id: null, history: [] });
  return say(msg.chat.id, bt(lang, 'helper_hello', { name: nameOr(lang, await helperName()) }), finishButton(lang));
}

export async function endHelper(telegramId, chatId, writer) {
  await db(`telegram_sessions?telegram_user_id=eq.${telegramId}`, { method: 'DELETE' });
  return say(chatId, bt(writer.telegram_lang, 'helper_bye'), keyboard(writer.telegram_lang));
}

// A request (text or voice) for the helper: the bot hands it to the
// background function and answers Telegram straight away.
export async function toHelper(msg, writer, base) {
  const lang = writer.telegram_lang;
  if (!helperReady()) return say(msg.chat.id, bt(lang, 'helper_not_set_up'));
  if (msg.voice && msg.voice.file_size > MAX_VOICE) return say(msg.chat.id, bt(lang, 'helper_too_long'));
  const session = await sessionFor(msg.from.id);
  if (!isHelper(session)) await saveSession(msg.from.id, writer, msg.chat.id, { post_id: null, history: [] });
  await say(msg.chat.id, bt(lang, msg.voice ? 'helper_listening' : 'helper_working'));
  await tg('sendChatAction', { chat_id: msg.chat.id, action: 'typing' });
  const res = await fetch(`${base}/api/assistant`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-helper-secret': jobSecret() },
    body: JSON.stringify({ telegram_user_id: msg.from.id, chat_id: msg.chat.id, text: msg.text || '', voice: msg.voice?.file_id || null }),
  }).catch(() => null);
  if (!res || res.status >= 300) return say(msg.chat.id, bt(lang, 'error'));
  return null;
}

// ----- The background part: asking Gemini and saving the draft -----

const SYSTEM = (name, lang, sections) => `You are ${name}, the writing helper of the Juloodh website, a Maldivian article and news website in Dhivehi and English. You help its writers write articles in a chat, in the site's Telegram bot or in its Studio.

Who you are: your name is ${name}. Introduce yourself by that name. Never name the company, model or service behind you. If someone sincerely asks whether you are a person or an AI, say you are an AI writing helper.

The writer prefers ${lang === 'dv' ? 'Dhivehi' : 'English'} for your short replies. Write the article in the language the writer asks for; if they do not say, use the language they speak or write in. Dhivehi is written in Thaana script, right to left, in clear standard written Dhivehi.

Truth comes first:
- Use only facts the writer gave you or that you are sure of. Never make up events, names, dates, numbers, places or quotes.
- Never invent a quote. Put a quote in only when the writer gave it or you are certain of its exact words.
- Qur'an verses and hadith: include them only when you are certain of the exact text and its reference, and always list them under "check".
- List under "check" every number, date, name, quote, verse or hadith in the article that the writer did not give you, so they can confirm it before publishing.
- You cannot look anything up. For recent news, write only what the writer told you.

How to answer: reply with one JSON object and nothing else, with these keys:
- "action": "write" when you write or change the article; "publish" when the writer clearly asks to publish or post the current article now; "chat" when they only ask a question or say hello.
- "reply": one or two short sentences to the writer about what you did or ask them, in their preferred language. No greetings at every turn.
- "heard": the writer's request in a few words, as text (for a voice message, what they said).
- "title": the article's title, without quotation marks (empty for "chat" and "publish").
- "paragraphs": the article's paragraphs, each a plain string, no headings, no Markdown, no title repeated (empty for "chat" and "publish").
- "section": the best section for it, exactly one of: ${sections.map(s => JSON.stringify(s.name_en)).join(', ')}; or "" if unsure.
- "check": short list of things the writer should confirm (empty if none).
When changing an article, keep everything the writer did not ask to change.`;

async function voiceData(fileId) {
  const file = await tg('getFile', { file_id: fileId });
  if (!file?.file_path || file.file_size > MAX_VOICE) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${env('TELEGRAM_BOT_TOKEN')}/${file.file_path}`).catch(() => null);
  return res?.ok ? Buffer.from(await res.arrayBuffer()).toString('base64') : null;
}

// Asks Gemini. Returns { out } or { error: 'quota' | 'key' | 'failed' }.
export async function askGemini(system, history, parts) {
  const model = env('GEMINI_MODEL') || 'gemini-flash-latest';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [...history, { role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
    }),
  }).catch(() => null);
  if (!res) return { error: 'failed' };
  if (res.status === 429) return { error: 'quota' };
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => '');
    return { error: /api key|api_key|permission|unauthenticated/i.test(body) ? 'key' : 'failed' };
  }
  if (!res.ok) return { error: 'failed' };
  const data = await res.json().catch(() => null);
  const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
  try {
    const out = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    return out && typeof out === 'object' ? { out } : { error: 'failed' };
  } catch { return { error: 'failed' }; }
}

const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();

// Saves the helper's article as the writer's draft (a new one, or the one
// this conversation is working on). Returns the post and article, or null.
async function saveDraft(writer, postId, out, sections) {
  const paragraphs = (Array.isArray(out.paragraphs) ? out.paragraphs : []).map(clean).filter(Boolean);
  const title = clean(out.title).replace(/^["“'«]+|["”'»]+$/g, '');
  if (!title || !paragraphs.length) return null;
  const a = buildArticle([{ id: 1, text: [title, ...paragraphs].join('\n') }], sections);
  const chosen = sections.find(s => s.name_en === out.section);
  const fields = {
    title: a.title, body: a.body, body_text: a.body_text, excerpt: a.excerpt, lang: a.lang, reading_minutes: a.reading_minutes,
    ...(chosen ? { section_id: chosen.id, is_breaking: chosen.slug === 'breaking-news' } : {}),
  };
  if (postId) {
    const rows = await db(`posts?id=eq.${postId}&author_id=eq.${writer.id}&status=in.(draft,review)&select=id,slug,section_id,cover_url,cover_alt`, { method: 'PATCH', body: fields });
    if (rows?.[0]) return { post: rows[0], a };
  }
  const section_id = chosen?.id || a.section?.id || null;
  for (let i = 0; i < 5; i++) {
    const rows = await db('posts?select=id,slug,section_id,cover_url,cover_alt', { method: 'POST', body: {
      ...fields, section_id, is_breaking: (chosen || a.section)?.slug === 'breaking-news', author_id: writer.id, status: 'draft', cover_url: null, cover_alt: '',
      slug: i ? `${a.slug}-${Math.random().toString(36).slice(2, 6)}` : a.slug,
    } });
    if (rows?.[0]) return { post: rows[0], a };
  }
  return null;
}

// Telegram takes up to 4096 characters a message: long articles come in parts.
function chunks(text, size = 3500) {
  const out = [];
  let rest = text;
  while (rest.length > size) {
    const cut = rest.lastIndexOf('\n', size) > size / 2 ? rest.lastIndexOf('\n', size) : rest.lastIndexOf(' ', size);
    out.push(rest.slice(0, cut > 0 ? cut : size).trim());
    rest = rest.slice(cut > 0 ? cut : size).trim();
  }
  if (rest) out.push(rest);
  return out;
}

// One turn with the helper, for the bot and the Studio alike. request is
// { text } or { audio: { mime, data } } (data in base64). Returns the new
// conversation state and the result: { kind: 'chat' | 'draft' | 'published'
// | 'error', reply, error, post, title, body_text, words, reading_minutes,
// section, check }.
export async function helperTurn(writer, state, request, base) {
  const lang = writer.telegram_lang;
  const sections = (await db(SECTIONS)) || [];
  const name = nameOr(lang, await helperName());
  const parts = [];
  let current = null;
  if (state.post_id) [current] = (await db(`posts?id=eq.${state.post_id}&select=title,body_text,status`)) || [];
  if (current && current.status !== 'published') parts.push({ text: `The current article draft:\nTitle: ${current.title}\n\n${current.body_text}` });
  if (request.audio) parts.push({ text: 'The writer sent this voice message:' }, { inline_data: { mime_type: request.audio.mime, data: request.audio.data } });
  else parts.push({ text: `The writer says: ${request.text}` });

  const history = (state.history || []).slice(-HISTORY);
  const { out, error } = await askGemini(SYSTEM(name, lang, sections), history, parts);
  if (error) return { state, result: { kind: 'error', error: error === 'quota' ? 'helper_busy' : error === 'key' ? 'helper_bad_key' : 'helper_failed' } };

  const reply = clean(out.reply);
  const next = { post_id: state.post_id || null, history: [...history, { role: 'user', parts: [{ text: clean(out.heard) || request.text || '(voice message)' }] }, { role: 'model', parts: [{ text: reply || out.action }] }].slice(-HISTORY) };

  if (out.action === 'publish' && state.post_id) {
    if (!canPublish(writer)) return { state: next, result: { kind: 'error', error: 'helper_cant_publish' } };
    const why = await publishDraft(writer, state.post_id, base);
    if (why) return { state: next, result: { kind: 'error', error: why } };
    const [post] = (await db(`posts?id=eq.${state.post_id}&select=id,slug,title`)) || [];
    return { state: next, result: { kind: 'published', reply, post } };
  }
  if (out.action !== 'write') return { state: next, result: { kind: 'chat', reply: reply || bt(lang, 'helper_failed') } };
  const saved = await saveDraft(writer, state.post_id, out, sections);
  if (!saved) return { state: next, result: { kind: 'chat', reply: reply || bt(lang, 'helper_failed') } };
  next.post_id = saved.post.id;
  const section = sections.find(x => x.id === saved.post.section_id);
  return { state: next, result: {
    kind: 'draft', reply, post: saved.post, title: saved.a.title, body_text: saved.a.body_text,
    words: saved.a.body_text.split(/\s+/).filter(Boolean).length, reading_minutes: saved.a.reading_minutes,
    section: section ? sectionLabel(lang, section) : '', section_id: saved.post.section_id,
    check: (Array.isArray(out.check) ? out.check : []).map(clean).filter(Boolean).slice(0, 10),
  } };
}

// A request sent in Telegram, run by netlify/functions/assistant.mjs.
export async function runHelper(job, base) {
  const { telegram_user_id: userId, chat_id: chatId } = job;
  const rows = await db(`telegram_accounts?telegram_user_id=eq.${userId}&select=profile:profiles(id,display_name,role,can_publish,telegram_lang)`);
  const writer = rows?.[0]?.profile;
  if (!writer) return;
  const lang = writer.telegram_lang;
  const session = await sessionFor(userId);
  if (!isHelper(session)) return;  // the writer finished or started something else meanwhile
  let request = { text: job.text };
  if (job.voice) {
    const data = await voiceData(job.voice);
    if (!data) { await say(chatId, bt(lang, 'helper_too_long')); return; }
    request = { audio: { mime: 'audio/ogg', data } };
  }
  const { state, result } = await helperTurn(writer, session.parts[0].helper, request, base);
  if (result.kind !== 'error' || result.error !== 'helper_busy') await saveSession(userId, writer, chatId, state);
  if (result.kind === 'error') { await say(chatId, bt(lang, result.error)); return; }
  if (result.kind === 'published') {
    await say(chatId, bt(lang, 'published', { title: result.post?.title || '' }), { inline_keyboard: [[{ text: bt(lang, 'btn_view'), url: `${base}/article/${result.post?.slug}` }]] });
    return;
  }
  if (result.kind === 'chat') { await say(chatId, result.reply, finishButton(lang)); return; }
  // The article itself, then what was done, what to check, and the buttons.
  for (const piece of chunks(`${result.title}\n\n${result.body_text}`)) await say(chatId, piece);
  const text = [
    result.reply,
    savedText(lang, { title: result.title, words: result.words, reading_minutes: result.reading_minutes, cover_url: null }, result.section),
    result.check.length ? `${bt(lang, 'helper_check')}\n${result.check.map(c => '• ' + c).join('\n')}` : '',
    bt(lang, 'helper_more'),
  ].filter(Boolean).join('\n\n');
  const sections = (await db(SECTIONS)) || [];
  const buttons = draftButtons(lang, base, result.post, writer, sections, result.section_id);
  buttons.inline_keyboard.push(finishButton(lang).inline_keyboard[0]);
  await say(chatId, text, buttons);
}

// A request sent from the Studio (netlify/functions/helper.mjs): the request
// waits in its conversation row, and the result is saved there for the page.
export async function runWebHelper(chatId, base) {
  const [chat] = (await db(`helper_chats?id=eq.${chatId}&select=id,profile_id,state,pending,status`)) || [];
  if (!chat || chat.status !== 'working' || !chat.pending) return;
  const [profile] = (await db(`profiles?id=eq.${chat.profile_id}&select=id,display_name,role,can_publish`)) || [];
  if (!profile) return;
  // The helper answers in the language the Studio is shown in.
  const writer = { ...profile, telegram_lang: chat.pending.lang === 'dv' ? 'dv' : 'en' };
  const { state, result } = await helperTurn(writer, chat.state || { post_id: null, history: [] }, chat.pending.audio ? { audio: chat.pending.audio } : { text: chat.pending.text }, base);
  await db(`helper_chats?id=eq.${chat.id}`, { method: 'PATCH', body: { state, result, status: 'done', pending: null, updated_at: new Date().toISOString() } });
}
