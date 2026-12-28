// Preview mode: the same functions as store/supabase.js, kept in this
// browser only, filled with sample articles. Used when js/config.js has no
// Supabase address, so the site can be tried before it goes online.
import { sampleData } from './demo-data.js';
import { VIS_DETAILS, VIS_DEFAULTS, forProfile, forArticles } from '../visibility.js';
import { local } from '../ui.js';

const KEY = 'demo-db-v2';
let db = local.get(KEY) || sampleData();
let session = null;
const listeners = new Set();

const save = () => local.set(KEY, db);
const copy = v => structuredClone(v);
const now = () => Date.now();
const isLive = p => p.status === 'published' && p.published_at && new Date(p.published_at).getTime() <= now();
const me = () => session && db.people.find(u => u.id === session.user.id);
const role = () => me()?.role;
const staff = () => ['owner', 'editor'].includes(role());
const canPublish = () => staff() || !!me()?.can_publish;
// Same rule as the authors view in schema.sql: private details never reach visitors.
const publicCard = a => forProfile({
  id: a.id, display_name: a.display_name, bio: a.bio || '', avatar_url: (a.avatar_alt && a.avatar_url) || null, avatar_alt: a.avatar_url ? a.avatar_alt || '' : '',
  title: a.title || '', location: a.location || '', website: a.website || '', is_owner: a.role === 'owner',
  ...Object.fromEntries(VIS_DETAILS.map(k => ['vis_' + k, a['vis_' + k] || VIS_DEFAULTS[k]])),
});
const PROFILE_KEYS = ['display_name', 'bio', 'avatar_url', 'avatar_alt', 'title', 'location', 'website', ...VIS_DETAILS.map(k => 'vis_' + k)];
const profileFields = p => Object.fromEntries(PROFILE_KEYS.filter(k => k in p).map(k => [k, p[k]]));
const authorOf = p => {
  const a = db.people.find(u => u.id === p.author_id);
  return a ? forArticles(publicCard(a)) : null;
};
const visible = p => isLive(p) || (session && (p.author_id === session.user.id || staff()));
const fail = code => { throw new Error(code); };
const uid = () => Math.random().toString(36).slice(2, 10);

function setSession(user) {
  session = user ? { user: { id: user.id, email: user.email }, profile: copy(user) } : null;
  local.set('demo-session', user ? user.id : null);
  listeners.forEach(fn => fn(session));
}

export const store = {
  mode: 'demo',

  async init() {
    const id = local.get('demo-session');
    const user = id && db.people.find(u => u.id === id);
    if (user) session = { user: { id: user.id, email: user.email }, profile: copy(user) };
  },

  // Preview only: start again with fresh sample content.
  async resetDemo() { db = sampleData(); save(); setSession(null); },

  session: () => session,
  onAuthChange(fn) { listeners.add(fn); },
  async signIn(email) {
    const user = db.people.find(u => u.email.toLowerCase() === String(email).trim().toLowerCase());
    if (!user) fail('bad_login');
    setSession(user);
    return session;
  },
  async signOut() { setSession(null); },
  async changePassword() {},
  async updateMyProfile(fields) {
    Object.assign(me(), profileFields(fields)); save(); setSession(me());
    return copy(me());
  },

  async getAuthor(id) {
    const p = db.people.find(u => u.id === id);
    return p ? publicCard(p) : null;
  },
  async listWriters() {
    return db.people.map(publicCard).map(({ id, display_name, is_owner }) => ({ id, display_name, is_owner }));
  },
  async getOwner() {
    const o = db.people.find(u => u.role === 'owner');
    return o ? publicCard(o) : null;
  },
  async getSettings() { return copy(db.settings); },
  async saveSettings(fields) {
    if (role() !== 'owner') fail('not_allowed');
    Object.assign(db.settings, fields); save(); return copy(db.settings);
  },

  async listSections() { return copy([...db.sections].sort((a, b) => a.position - b.position)); },
  async saveSection(s) {
    if (role() !== 'owner') fail('not_allowed');
    if (db.sections.some(x => x.slug === s.slug && x.id !== s.id)) fail('duplicate');
    let row = s.id && db.sections.find(x => x.id === s.id);
    if (row) Object.assign(row, s); else { row = { id: 's-' + uid(), in_menu: true, position: db.sections.length, ...s }; db.sections.push(row); }
    save(); return copy(row);
  },
  async deleteSection(id) {
    if (role() !== 'owner') fail('not_allowed');
    db.sections = db.sections.filter(s => s.id !== id);
    db.posts.forEach(p => { if (p.section_id === id) p.section_id = null; });
    save();
  },

  async listPages({ all = false } = {}) {
    return copy(db.pages.filter(p => all || p.published).sort((a, b) => a.position - b.position));
  },
  async getPage(slug) {
    const p = db.pages.find(x => x.slug === slug && (x.published || role() === 'owner'));
    return p ? copy(p) : null;
  },
  async savePage(p) {
    if (role() !== 'owner') fail('not_allowed');
    if (db.pages.some(x => x.slug === p.slug && x.id !== p.id)) fail('duplicate');
    let row = p.id && db.pages.find(x => x.id === p.id);
    if (row) Object.assign(row, p, { updated_at: new Date().toISOString() });
    else { row = { id: 'pg-' + uid(), position: db.pages.length, updated_at: new Date().toISOString(), ...p }; db.pages.push(row); }
    save(); return copy(row);
  },
  async deletePage(id) {
    if (role() !== 'owner') fail('not_allowed');
    db.pages = db.pages.filter(p => p.id !== id); save();
  },

  async listPosts({ scope = 'public', section_id, author_id, status, mine, breaking, featured, q, since, limit = 12, offset = 0, order } = {}) {
    let list = db.posts.filter(p => (scope === 'public' ? isLive(p) : visible(p)));
    if (status === 'scheduled') list = list.filter(p => p.status === 'published' && !isLive(p));
    else if (status === 'published') list = list.filter(isLive);
    else if (status) list = list.filter(p => p.status === status);
    if (mine) list = list.filter(p => p.author_id === session?.user.id);
    if (section_id) list = list.filter(p => p.section_id === section_id);
    if (author_id) list = list.filter(p => p.author_id === author_id);
    if (breaking) list = list.filter(p => p.is_breaking);
    if (featured) list = list.filter(p => p.is_featured);
    if (since) list = list.filter(p => p.published_at && p.published_at >= since);
    if (q && q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter(p => [p.title, p.excerpt, p.body_text].some(f => f.toLowerCase().includes(needle)));
    }
    const sort = order || (scope === 'public' ? 'published_at' : 'updated_at');
    list.sort((a, b) => (sort === 'views' ? b.views - a.views : String(b[sort] || '').localeCompare(String(a[sort] || ''))));
    return {
      items: copy(list.slice(offset, offset + limit)).map(p => { delete p.body; delete p.body_text; return { ...p, author: authorOf(p) }; }),
      total: list.length,
    };
  },
  async getPost(slug) {
    const p = db.posts.find(x => x.slug === slug && visible(x));
    return p ? { ...copy(p), author: authorOf(p) } : null;
  },
  async getPostById(id) {
    const p = db.posts.find(x => x.id === id && visible(x));
    return p ? copy(p) : null;
  },
  async savePost(data) {
    if (!session) fail('not_allowed');
    if (data.status === 'published' && !canPublish()) fail('not_allowed');
    const { author, ...fields } = data;
    let row = fields.id && db.posts.find(x => x.id === fields.id);
    if (row && row.author_id !== session.user.id && !staff()) fail('not_allowed');
    const stamp = new Date().toISOString();
    if (row && fields.slug) {
      const base = fields.slug;
      while (db.posts.some(x => x.slug === fields.slug && x.id !== row.id)) fields.slug = base + '-' + uid().slice(0, 4);
    }
    if (row) Object.assign(row, fields, { updated_at: stamp });
    else {
      let slug = fields.slug;
      while (db.posts.some(x => x.slug === slug)) slug = fields.slug + '-' + uid().slice(0, 4);
      row = { views: 0, likes: 0, tags: [], created_at: stamp, ...fields, id: 'p-' + uid(), slug, author_id: session.user.id, updated_at: stamp };
      db.posts.push(row);
    }
    save(); return copy(row);
  },
  async deletePost(id) {
    const p = db.posts.find(x => x.id === id);
    if (!p || !(staff() || (p.author_id === session?.user.id && p.status !== 'published'))) fail('not_allowed');
    db.posts = db.posts.filter(x => x.id !== id);
    db.comments = db.comments.filter(c => c.post_id !== id);
    save();
  },

  async announce() { return 'skipped'; /* The Telegram channel runs only on the live site. */ },
  // The Telegram bot runs only on the live site; the preview pretends to link.
  async telegramBot() { return 'JuloodhBot'; },
  async telegramCode() { me().telegram_pending = true; save(); return 'A7K2Q9'; },
  // The preview pretends the code was sent: the next look adds a sample account.
  async telegramAccounts() {
    const list = (db.telegram_accounts ||= []);
    if (me().telegram_pending) {
      const n = list.filter(a => a.profile_id === me().id).length;
      list.push({ telegram_user_id: 700100200 + n, profile_id: me().id, first_name: n ? '' : 'Muhammad', last_name: n ? '' : 'Juloodh', username: n ? '' : 'juloodh_mv', linked_at: new Date().toISOString() });
      me().telegram_pending = false;
      save();
    }
    return copy(list.filter(a => a.profile_id === me().id));
  },
  async telegramUnlink(id) {
    db.telegram_accounts = (db.telegram_accounts || []).filter(a => !(a.telegram_user_id === id && a.profile_id === me().id));
    save();
  },
  async botStatus() { return { username: 'JuloodhBot', connected: !!db.settings.bot_on }; },
  async setBot(on) {
    if (role() !== 'owner') throw new Error('not_allowed');
    db.settings.bot_on = !!on; save();
    return 'JuloodhBot';
  },

  // Writing helper: in the demo, a short sample draft for any request.
  async helperSend({ chat, reset, text, audio } = {}) {
    if (reset) return { ok: true };
    const id = chat || 'demo-chat';
    db.helper = { id, status: 'working', request: text || (audio ? 'voice' : '') };
    return { chat: id };
  },
  async helperPoll() {
    const req = db.helper?.request || '';
    const post = await this.savePost({ title: 'A day at the harbour', body: '<p>The harbour was busy this morning.</p><p>Boats came in with the day\'s catch.</p>', status: 'draft', lang: 'en', section_id: db.sections[0]?.id || null });
    return { status: 'done', result: { kind: 'draft', reply: req ? 'Here is a short draft.' : '', post: { id: post.id, slug: post.slug }, title: 'A day at the harbour', body_text: 'The harbour was busy this morning.\nBoats came in with the day\'s catch.', words: 12, reading_minutes: 1, section: 'Environment', check: ['The time the boats came in'] } };
  },

  // Viber channels: in the demo, any token of 10 or more letters and numbers
  // is taken as a channel with two superadmins.
  async viberChannels() {
    if (role() !== 'owner') throw new Error('not_allowed');
    const admins = [{ id: 'v-1', name: 'Naanu' }, { id: 'v-2', name: 'Juloodh' }];
    db.viber ||= [{ id: uid(), token: 'demo-token-1', title: "Juloodh's Articles", active: true, sender: 'v-1' }];
    return { channels: db.viber.map(({ token, ...c }) => ({ ...c, state: 'ok', admins })) };
  },
  async viberAction(action, { id, token, title, active, sender } = {}) {
    if (role() !== 'owner') throw new Error('not_allowed');
    db.viber ||= [];
    const c = db.viber.find(x => x.id === id);
    if (action === 'add') {
      const tok = String(token || '').trim();
      if (!/^[A-Za-z0-9_-]{10,200}$/.test(tok)) throw new Error('bad_token');
      if (db.viber.some(x => x.token === tok)) throw new Error('already');
      db.viber.push({ id: uid(), token: tok, title: 'Viber channel ' + (db.viber.length + 1), active: true, sender: 'v-1' });
    } else if (!c) throw new Error('bad_id');
    else if (action === 'rename') { if (!String(title || '').trim()) throw new Error('bad_title'); c.title = String(title).trim().slice(0, 80); }
    else if (action === 'switch') c.active = !!active;
    else if (action === 'sender') c.sender = sender;
    else if (action === 'remove') db.viber = db.viber.filter(x => x !== c);
    save();
    return { ok: true, title: db.viber.at(-1)?.title };
  },

  // Telegram channels: in the demo, any name is taken as a channel where the bot is an admin.
  async telegramChannels() {
    if (role() !== 'owner') throw new Error('not_allowed');
    db.channels ||= [{ id: uid(), title: "Juloodh's Articles", username: 'juloodh', active: true }];
    return { bot: 'JuloodhBot', channels: db.channels.map(c => ({ ...c, state: 'ok' })) };
  },
  async channelAction(action, { id, chat, title, active } = {}) {
    if (role() !== 'owner') throw new Error('not_allowed');
    db.channels ||= [];
    const c = db.channels.find(x => x.id === id);
    if (action === 'add') {
      const name = String(chat || '').trim().replace(/^(?:https?:\/\/)?t\.me\//i, '').replace(/^@/, '');
      if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(name) && !/^-100\d{5,}$/.test(name)) throw new Error('bad_name');
      if (db.channels.some(x => x.username === name)) throw new Error('already');
      db.channels.push({ id: uid(), title: name, username: /^-/.test(name) ? null : name, active: true });
    } else if (!c) throw new Error('bad_id');
    else if (action === 'rename') { if (!String(title || '').trim()) throw new Error('bad_title'); c.title = String(title).trim().slice(0, 80); }
    else if (action === 'switch') c.active = !!active;
    else if (action === 'remove') db.channels = db.channels.filter(x => x !== c);
    save();
    return { ok: true };
  },

  async topWeek(limit = 5) {
    return (await this.listPosts({ order: 'views', limit })).items.filter(p => p.views > 0);
  },
  async trackView(id) {
    const p = db.posts.find(x => x.id === id && isLive(x));
    if (!p) return;
    p.views += 1;
    const day = new Date().toISOString().slice(0, 10);
    const d = db.daily.find(x => x.day === day);
    if (d) d.views += 1; else db.daily.push({ day, views: 1 });
    save();
  },
  async react(id, delta) {
    const p = db.posts.find(x => x.id === id && isLive(x));
    if (!p) return 0;
    p.likes = Math.max(0, p.likes + delta); save(); return p.likes;
  },

  async listComments(postId) {
    return copy(db.comments.filter(c => c.post_id === postId && c.status === 'approved').sort((a, b) => a.created_at.localeCompare(b.created_at)));
  },
  async addComment({ post_id, author_name, body }) {
    db.comments.push({ id: 'c-' + uid(), post_id, author_name, body, status: 'pending', created_at: new Date().toISOString() }); save();
  },
  async listAllComments(status) {
    if (!staff()) fail('not_allowed');
    return copy(db.comments.filter(c => !status || c.status === status).sort((a, b) => b.created_at.localeCompare(a.created_at)))
      .map(c => { const p = db.posts.find(x => x.id === c.post_id); return { ...c, post: p ? { title: p.title, slug: p.slug } : null }; });
  },
  async setCommentStatus(id, status) {
    if (!staff()) fail('not_allowed');
    db.comments.find(c => c.id === id).status = status; save();
  },
  async deleteComment(id) {
    if (!staff()) fail('not_allowed');
    db.comments = db.comments.filter(c => c.id !== id); save();
  },

  uploadImage(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('upload'));
      reader.readAsDataURL(blob);
    });
  },

  // ----- My voice (kept only in this browser in the demo) -----
  async getMyVoice() { return copy((db.voices || {})[me()?.id] || null); },
  async myVoiceUrl(path) { return path; },
  async saveMyVoice({ blob, ref_text, name }) {
    if (!me()) fail('not_allowed');
    const old = (db.voices || {})[me().id];
    const clip_path = blob ? await this.uploadImage(blob) : old?.clip_path;
    db.voices = { ...(db.voices || {}), [me().id]: { profile_id: me().id, clip_path, ref_text, name, consent_at: new Date().toISOString(), updated_at: new Date().toISOString() } };
    save();
  },
  async deleteMyVoice() { if (db.voices) delete db.voices[me()?.id]; save(); },

  async listPeople() {
    if (role() !== 'owner') fail('not_allowed');
    return copy(db.people);
  },
  async people(action, p) {
    if (role() !== 'owner') fail('not_allowed');
    if (action === 'create') {
      if (db.people.some(u => u.email.toLowerCase() === p.email.toLowerCase())) fail('email_taken');
      db.people.push({ avatar_url: null, bio: '', ...profileFields(p), id: 'u-' + uid(), email: p.email, role: p.role, can_publish: !!p.can_publish, created_at: new Date().toISOString() });
    } else if (action === 'update') {
      if (p.id === session.user.id) fail('not_self');
      Object.assign(db.people.find(u => u.id === p.id), profileFields(p), { role: p.role, can_publish: !!p.can_publish });
    } else if (action === 'remove') {
      if (p.id === session.user.id) fail('not_self');
      db.people = db.people.filter(u => u.id !== p.id);
      db.posts.forEach(x => { if (x.author_id === p.id) x.author_id = null; });
    }
    save();
    return { ok: true };
  },

  async stats() {
    if (!session) fail('not_allowed');
    return {
      posts: copy(db.posts.filter(visible)).map(({ body, body_text, ...p }) => p),
      daily: copy(db.daily),
      pendingComments: staff() ? db.comments.filter(c => c.status === 'pending').length : 0,
    };
  },
};
