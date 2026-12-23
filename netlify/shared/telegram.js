// Posts a newly published article to the owner's Telegram channel, once:
// the cover photo first (when there is one), the title, summary and link,
// and a "Read the article" button that opens it.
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
  const res = await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }).catch(() => null);
  const out = res ? await res.json().catch(() => ({})) : {};
  return out.ok ? (out.result ?? true) : null;
}
const telegram = async (method, payload) => !!(await tg(method, payload));

const READ_BUTTON = ['Read the article', 'ލިޔުން ކިޔާ'];

const telegramReady = () => !!(env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_CHANNEL_ID') && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));

// Sends one article. Returns 'sent', 'skipped' or 'failed'.
export async function announce(postId, siteUrl) {
  if (!telegramReady()) return 'skipped';
  const [settings] = (await db('site_settings?id=eq.1&select=telegram_on')) || [];
  if (!settings?.telegram_on) return 'skipped';
  // Claim the post first, so two calls can never post it twice. Only articles
  // that are live and went live within the last day are sent.
  const now = new Date();
  const claimed = await db(
    `posts?id=eq.${encodeURIComponent(postId)}&status=eq.published&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&telegram_sent_at=is.null&select=slug,title,excerpt,cover_url,lang`,
    { method: 'PATCH', body: { telegram_sent_at: now.toISOString() } },
  );
  const post = claimed?.[0];
  if (!post) return 'skipped';
  const link = `${siteUrl.replace(/\/$/, '')}/article/${post.slug}`;
  const excerpt = post.excerpt.length > 600 ? post.excerpt.slice(0, 600).replace(/\s+\S*$/, '') + '…' : post.excerpt;
  const text = [`<b>${html(post.title)}</b>`, html(excerpt), html(link)].filter(Boolean).join('\n\n');
  const chat_id = env('TELEGRAM_CHANNEL_ID');
  // A "Read the article" button under the post, in the article's language.
  const reply_markup = { inline_keyboard: [[{ text: READ_BUTTON[post.lang === 'dv' ? 1 : 0], url: link }]] };
  let ok = false;
  if (post.cover_url) ok = await telegram('sendPhoto', { chat_id, photo: post.cover_url, caption: text, parse_mode: 'HTML', reply_markup });
  if (!ok) ok = await telegram('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { url: link, prefer_large_media: true }, reply_markup });
  if (!ok) {
    // Let it try again next time.
    await db(`posts?id=eq.${encodeURIComponent(postId)}`, { method: 'PATCH', body: { telegram_sent_at: null } });
    return 'failed';
  }
  return 'sent';
}

// Articles whose scheduled time has come and that are not posted yet.
export async function dueArticles() {
  const now = new Date();
  const rows = await db(`posts?status=eq.published&telegram_sent_at=is.null&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&select=id&limit=20`);
  return (rows || []).map(r => r.id);
}
