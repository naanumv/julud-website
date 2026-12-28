// Live data: Supabase (sign-in, database, image storage).
// Every read and write here is also checked by the security rules in
// supabase/schema.sql, so the site cannot do more than a person's role allows.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
import { forArticles } from '../visibility.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

// persistSession + autoRefreshToken keep people signed in on this device
// until they choose Sign out.
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'julud-auth' },
});

const POST_FIELDS = 'id,slug,title,excerpt,body,body_text,cover_url,cover_alt,section_id,author_id,status,published_at,lang,tags,is_breaking,is_featured,reading_minutes,views,likes,created_at,updated_at';
const LIST_FIELDS = POST_FIELDS.replace('body,body_text,', '');

let session = null;
const listeners = new Set();

function must({ data, error, count }) {
  if (error) throw new Error(error.message);
  return count === undefined || count === null ? data : { data, count };
}

async function loadProfile(user) {
  if (!user) return null;
  const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  return data;
}

async function withAuthors(posts) {
  const ids = [...new Set(posts.map(p => p.author_id).filter(Boolean))];
  if (!ids.length) return posts;
  const authors = must(await sb.from('authors').select('*').in('id', ids));
  const byId = Object.fromEntries(authors.map(a => [a.id, a]));
  return posts.map(p => ({ ...p, author: forArticles(byId[p.author_id]) || null }));
}

const nowIso = () => new Date().toISOString();
const cleanQuery = q => String(q).replace(/[,()%*\\'"]/g, ' ').trim();

export const store = {
  mode: 'live',

  async init() {
    const { data } = await sb.auth.getSession();
    session = data.session ? { user: data.session.user, profile: await loadProfile(data.session.user) } : null;
    sb.auth.onAuthStateChange(async (event, s) => {
      if (event === 'TOKEN_REFRESHED' && session) return;
      session = s ? { user: s.user, profile: await loadProfile(s.user) } : null;
      listeners.forEach(fn => fn(session));
    });
  },

  // ----- Accounts -----
  session: () => session,
  onAuthChange(fn) { listeners.add(fn); },
  async signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error('bad_login');
    session = { user: data.user, profile: await loadProfile(data.user) };
    listeners.forEach(fn => fn(session));
    return session;
  },
  async signOut() { await sb.auth.signOut(); session = null; listeners.forEach(fn => fn(null)); },
  async changePassword(password) { must(await sb.auth.updateUser({ password })); },
  async updateMyProfile(fields) {
    const row = must(await sb.from('profiles').update(fields).eq('id', session.user.id).select().single());
    session = { ...session, profile: row };
    listeners.forEach(fn => fn(session));
    return row;
  },

  // The owner's public card (name, bio, photo), shown across the site.
  async getAuthor(id) { return must(await sb.from('authors').select('*').eq('id', id).maybeSingle()); },
  async listWriters() { return must(await sb.from('authors').select('id,display_name,is_owner').order('display_name')); },
  async getOwner() { return must(await sb.from('authors').select('*').eq('is_owner', true).limit(1).maybeSingle()); },

  // ----- Site settings -----
  async getSettings() { return must(await sb.from('site_settings').select('*').eq('id', 1).single()); },
  async saveSettings(fields) { return must(await sb.from('site_settings').update(fields).eq('id', 1).select().single()); },

  // ----- Sections -----
  async listSections() { return must(await sb.from('sections').select('*').order('position')); },
  async saveSection(s) {
    const { id, ...fields } = s;
    if (id) return must(await sb.from('sections').update(fields).eq('id', id).select().single());
    return must(await sb.from('sections').insert(fields).select().single());
  },
  async deleteSection(id) { must(await sb.from('sections').delete().eq('id', id)); },

  // ----- Pages -----
  async listPages({ all = false } = {}) {
    let q = sb.from('pages').select('*').order('position');
    if (!all) q = q.eq('published', true);
    return must(await q);
  },
  async getPage(slug) { return must(await sb.from('pages').select('*').eq('slug', slug).maybeSingle()); },
  async savePage(p) {
    const { id, ...fields } = p;
    if (id) return must(await sb.from('pages').update(fields).eq('id', id).select().single());
    return must(await sb.from('pages').insert(fields).select().single());
  },
  async deletePage(id) { must(await sb.from('pages').delete().eq('id', id)); },

  // ----- Articles -----
  // scope 'public': what visitors see. scope 'studio': everything this person may manage.
  async listPosts({ scope = 'public', section_id, author_id, status, mine, breaking, featured, q, since, limit = 12, offset = 0, order } = {}) {
    let query = sb.from('posts').select(LIST_FIELDS, { count: 'exact' });
    if (scope === 'public') query = query.eq('status', 'published').lte('published_at', nowIso());
    if (status === 'scheduled') query = query.eq('status', 'published').gt('published_at', nowIso());
    else if (status === 'published') query = query.eq('status', 'published').lte('published_at', nowIso());
    else if (status) query = query.eq('status', status);
    if (mine) query = query.eq('author_id', session.user.id);
    if (section_id) query = query.eq('section_id', section_id);
    if (author_id) query = query.eq('author_id', author_id);
    if (breaking) query = query.eq('is_breaking', true);
    if (featured) query = query.eq('is_featured', true);
    if (since) query = query.gte('published_at', since);
    if (q && cleanQuery(q)) {
      const c = cleanQuery(q);
      query = query.or(`title.ilike.%${c}%,excerpt.ilike.%${c}%,body_text.ilike.%${c}%`);
    }
    const sort = order || (scope === 'public' ? 'published_at' : 'updated_at');
    query = query.order(sort, { ascending: false, nullsFirst: false }).range(offset, offset + limit - 1);
    const { data, count } = must(await query);
    return { items: await withAuthors(data), total: count };
  },
  async getPost(slug) {
    // With the article read aloud in its writer's voice, where the database has it.
    let res = await sb.from('posts').select(POST_FIELDS + ',audio_url,audio_marks,audio_voice').eq('slug', slug).maybeSingle();
    if (res.error) res = await sb.from('posts').select(POST_FIELDS).eq('slug', slug).maybeSingle();
    const row = must(res);
    return row ? (await withAuthors([row]))[0] : null;
  },
  async getPostById(id) { return must(await sb.from('posts').select(POST_FIELDS).eq('id', id).maybeSingle()); },
  // Saves an article. If its link (slug) is already taken, a short code is
  // added to keep every link unique.
  async savePost(p) {
    const { id, author, ...fields } = p;
    if (!id) fields.author_id = session.user.id;
    const base = fields.slug;
    for (let attempt = 0; attempt < 5; attempt++) {
      const q = id ? sb.from('posts').update(fields).eq('id', id) : sb.from('posts').insert(fields);
      const { data, error } = await q.select(POST_FIELDS).single();
      if (!error) return data;
      if (!base || !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
      fields.slug = base + '-' + Math.random().toString(36).slice(2, 6);
    }
    throw new Error('slug');
  },
  async deletePost(id) { must(await sb.from('posts').delete().eq('id', id)); },

  // Tells the server an article changed. No action: it was just published
  // (Telegram channel post and reader notifications). 'update': it was saved
  // again, so its channel post follows a new title or photo, or goes when the
  // article is no longer live. 'remove': it is about to be deleted.
  // Returns the channel result ('failed' when Telegram refused); never throws.
  async announce(id, action) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/announce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify(action ? { id, action } : { id }),
    }).catch(() => null);
    return (res?.ok && (await res.json().catch(() => ({}))).telegram) || 'skipped';
  },

  // ----- Telegram writing bot -----
  async telegramBot() { return (await this.botStatus()).username; },
  // { username, connected } of the writing bot, or empty when it is not set up.
  async botStatus() {
    const res = await fetch('/api/telegram-bot').catch(() => null);
    const out = res?.ok ? await res.json().catch(() => ({})) : {};
    return { username: out.username || '', connected: !!out.connected };
  },
  async telegramCode() { return must(await sb.rpc('telegram_new_code')); },
  async telegramAccounts() { return must(await sb.from('telegram_accounts').select('*').order('linked_at')); },
  async telegramUnlink(id) { must(await sb.rpc('telegram_unlink', { p_account: id })); },
  // Owner only (the server checks): switch the writing bot on or off.
  async setBot(on) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/telegram-bot', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || 'bot');
    return out.username;
  },

  // ----- Telegram channels (owner only; the server checks) -----
  // { bot, channels: [{ id, title, username, active, state }] }; state is
  // 'ok', 'not_admin' or 'missing' (whether the bot can post there now).
  async telegramChannels() {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/channels', { headers: { Authorization: `Bearer ${data.session?.access_token}` } }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) throw new Error(out.error || 'channels');
    return out;
  },
  // action: 'add' { chat }, 'rename' { id, title }, 'switch' { id, active }, 'remove' { id }.
  async channelAction(action, fields) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/channels', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...fields }) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !out.ok) throw new Error(out.error || 'channels');
    return out;
  },

  // ----- Writing helper (signed-in writers; the server checks) -----
  // Sends { chat?, text | audio, lang } or { chat, reset: true }; returns { chat }.
  async helperSend(fields) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/helper', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(fields) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) throw new Error(out.error || 'helper_failed');
    return out;
  },
  // { status: 'working' | 'done', result } of a conversation.
  async helperPoll(chat) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/helper?chat=' + encodeURIComponent(chat), { headers: { Authorization: `Bearer ${data.session?.access_token}` } }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) throw new Error(out.error || 'helper_failed');
    return out;
  },

  // ----- Viber channels (owner only; the server checks) -----
  // { channels: [{ id, title, active, state, admins: [{ id, name }], sender }] };
  // state is 'ok', 'token_refused' or 'no_admin'. Tokens never come back.
  async viberChannels() {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/viber/admin', { headers: { Authorization: `Bearer ${data.session?.access_token}` } }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) throw new Error(out.error || 'viber');
    return out;
  },
  // action: 'add' { token }, 'rename' { id, title }, 'switch' { id, active }, 'sender' { id, sender }, 'remove' { id }.
  async viberAction(action, fields) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/viber/admin', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...fields }) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !out.ok) throw new Error(out.error || 'viber');
    return out;
  },

  // ----- Reading activity -----
  // Most read this week: ids from top_week, then those articles in that order.
  async topWeek(limit = 5) {
    const ranks = must(await sb.rpc('top_week', { p_limit: limit })) || [];
    if (!ranks.length) return [];
    const { data } = await sb.from('posts').select(LIST_FIELDS).in('id', ranks.map(r => r.post_id));
    const byId = Object.fromEntries((await withAuthors(data || [])).map(p => [p.id, p]));
    return ranks.map(r => byId[r.post_id]).filter(Boolean);
  },
  async trackView(id) { await sb.rpc('track_view', { p_id: id }); },
  async react(id, delta) { return must(await sb.rpc('react_post', { p_id: id, p_delta: delta })); },

  // ----- Comments -----
  async listComments(postId) {
    return must(await sb.from('comments').select('id,author_name,body,created_at').eq('post_id', postId).eq('status', 'approved').order('created_at'));
  },
  async addComment({ post_id, author_name, body }) { must(await sb.from('comments').insert({ post_id, author_name, body })); },
  async listAllComments(status) {
    let q = sb.from('comments').select('*, post:posts(title,slug)').order('created_at', { ascending: false }).limit(200);
    if (status) q = q.eq('status', status);
    return must(await q);
  },
  async setCommentStatus(id, status) { must(await sb.from('comments').update({ status }).eq('id', id)); },
  async deleteComment(id) { must(await sb.from('comments').delete().eq('id', id)); },

  // ----- Images -----
  async uploadImage(blob) {
    const ext = blob.type === 'image/gif' ? 'gif' : 'webp';
    const path = `${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    must(await sb.storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' }));
    return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
  },

  // ----- My voice: the writer's own recording, to read their articles aloud -----
  async getMyVoice() {
    return must(await sb.from('voices').select('*').eq('profile_id', session.user.id).maybeSingle());
  },
  // A short-lived address to play back one's own recording (it is private).
  async myVoiceUrl(path) {
    return must(await sb.storage.from('voices').createSignedUrl(path, 600))?.signedUrl || '';
  },
  async saveMyVoice({ blob, ref_text, name }) {
    const old = await this.getMyVoice();
    const now = new Date().toISOString();
    const fields = { profile_id: session.user.id, ref_text, name, consent_at: now, updated_at: now, clip_path: old?.clip_path };
    if (blob) {
      const type = blob.type.split(';')[0] || 'audio/webm';
      const ext = { 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/aac': 'aac' }[type] || 'webm';
      fields.clip_path = `${session.user.id}/voice-${Date.now()}.${ext}`;
      must(await sb.storage.from('voices').upload(fields.clip_path, blob, { contentType: type }));
    }
    must(await sb.from('voices').upsert(fields));
    if (blob && old?.clip_path) await sb.storage.from('voices').remove([old.clip_path]);
    await this.voiceChanged();
  },
  async deleteMyVoice() {
    const old = await this.getMyVoice();
    must(await sb.from('voices').delete().eq('profile_id', session.user.id));
    if (old?.clip_path) await sb.storage.from('voices').remove([old.clip_path]);
    await this.voiceChanged();
  },
  // Tells the server, so articles are read again in the new voice (or lose the old one).
  async voiceChanged() {
    const { data } = await sb.auth.getSession();
    await fetch('/api/voice', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}` } }).catch(() => null);
  },

  // ----- People (owner only) -----
  async listPeople() { return must(await sb.from('profiles').select('*').order('created_at')); },
  async people(action, payload) {
    const { data } = await sb.auth.getSession();
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ action, ...payload }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'people');
    return out;
  },

  // ----- Owner statistics -----
  async stats() {
    const { data: posts } = await sb.from('posts').select('id,slug,title,status,published_at,views,likes,section_id');
    const since = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
    const { data: daily } = await sb.from('post_views_daily').select('day,views').gte('day', since);
    const { count: pending } = await sb.from('comments').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    return { posts: posts || [], daily: daily || [], pendingComments: pending || 0 };
  },
};
