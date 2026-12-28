// What the Telegram writing bot (netlify/functions/telegram-bot.mjs) and its
// writing helper (netlify/functions/assistant.mjs) share: the Menu button,
// the buttons under a saved draft, and publishing a draft.
import { db, tg } from './telegram.js';
import { announceAll } from './announce.js';
import { bt } from './bot-text.js';

export const PROFILE = 'id,display_name,role,can_publish,telegram_lang';
export const SECTIONS = 'sections?select=id,slug,name_en,name_dv,position&order=position';

// One Menu button stays at the bottom; it opens the choices as buttons under
// a message (see menu below).
export const keyboard = lang => ({ keyboard: [[{ text: bt(lang, 'btn_menu') }]], resize_keyboard: true, is_persistent: true });
export const menu = lang => ({ inline_keyboard: [
  [{ text: bt(lang, 'btn_new'), callback_data: 'm:new' }],
  [{ text: bt(lang, 'btn_helper'), callback_data: 'm:help' }],
  [{ text: bt(lang, 'btn_lang_menu'), callback_data: 'm:lang' }],
] });
export const say = (chat_id, text, reply_markup) => tg('sendMessage', { chat_id, text, ...(reply_markup ? { reply_markup } : {}), link_preview_options: { is_disabled: true } });

export const canPublish = w => w.role === 'owner' || w.role === 'editor' || w.can_publish;
export const sectionLabel = (lang, sec) => (lang === 'dv' && sec.name_dv) || sec.name_en;
export const openRow = (lang, base, post) => [{ text: bt(lang, 'btn_open'), url: `${base}/article/${post.slug}` }, { text: bt(lang, 'btn_edit'), url: `${base}/studio/write/${post.id}` }];

// The bot's open session for a Telegram account (collecting an article,
// waiting for a photo description, or talking to the writing helper).
export async function sessionFor(telegramId) {
  const rows = await db(`telegram_sessions?telegram_user_id=eq.${telegramId}&expires_at=gt.${new Date().toISOString()}&select=*`);
  return rows?.[0] || null;
}

// Under a saved draft: one button per section, the chosen one ticked (it
// starts on the section the article was saved in, General knowledge unless
// the first line named another), then Publish, then Open and Edit.
export function draftButtons(lang, base, post, writer, sections, sectionId) {
  return { inline_keyboard: [
    ...sections.map((sec, i) => [{ text: `${sec.id === sectionId ? '✅' : '⬜'} ${sectionLabel(lang, sec)}`, callback_data: `sec:${post.id}:${i}` }]),
    [canPublish(writer) ? { text: bt(lang, 'btn_publish'), callback_data: 'pub:' + post.id } : { text: bt(lang, 'btn_review'), callback_data: 'rev:' + post.id }],
    openRow(lang, base, post),
  ] };
}

export const savedText = (lang, a, sectionName) => bt(lang, 'saved', {
  title: a.title, section: sectionName, w: a.words, m: a.reading_minutes,
  cover: a.cover_url ? bt(lang, a.cover_alt ? 'cover_ok' : 'cover_no_alt') : '',
});

// Publishes a draft for a writer who may publish, and posts it to the
// channels and readers as usual. Returns null when it went live, or the key
// of the message that says why not.
export async function publishDraft(writer, postId, base) {
  const [post] = await db(`posts?id=eq.${postId}&select=id,slug,title,body_text,section_id,cover_url,cover_alt,status,author_id`) || [];
  if (!post) return 'gone';
  const staff = writer.role === 'owner' || writer.role === 'editor';
  if (post.author_id !== writer.id && !staff) return 'not_allowed';
  if (post.status === 'published') return 'already_live';
  if (!canPublish(writer)) return 'not_allowed';
  if (!post.title || (post.body_text || '').length < 20 || !post.section_id) return 'need_text';
  if (post.cover_url && !post.cover_alt.trim()) return 'no_alt_alert';
  const live = await db(`posts?id=eq.${post.id}&status=in.(draft,review)`, { method: 'PATCH', body: { status: 'published', published_at: new Date().toISOString() } });
  if (!live?.length) return 'error';
  await announceAll(post.id, base);
  return null;
}
