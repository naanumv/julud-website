// Owner-only account management: add a person, change their role, give a
// new password, or remove them. Runs on Netlify's server with the secret
// service key, which never reaches the browser. Every request is checked:
// only a signed-in owner may use it.

import { keyHeaders } from '../shared/db.js';

const URL_ = () => process.env.SUPABASE_URL;
const SERVICE = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
const ROLES = ['editor', 'writer'];

// Profile details the owner may fill in for someone. Strings are trimmed and
// cut to size; the website must be an https address.
function profileFields(b) {
  const out = {};
  for (const [k, max] of [['display_name', 80], ['bio', 300], ['title', 80], ['location', 80], ['avatar_alt', 300]]) if (typeof b[k] === 'string') out[k] = b[k].trim().slice(0, max);
  if (typeof b.website === 'string') out.website = /^https:\/\/\S+$/.test(b.website.trim()) ? b.website.trim().slice(0, 200) : '';
  if (b.avatar_url === null || (typeof b.avatar_url === 'string' && /^https:\/\//.test(b.avatar_url))) out.avatar_url = b.avatar_url;
  for (const k of ['photo', 'bio', 'title', 'location', 'website']) if (['articles', 'profile', 'private'].includes(b['vis_' + k])) out['vis_' + k] = b['vis_' + k];
  return out;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function api(path, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${URL_()}${path}`, {
    method,
    headers: { ...keyHeaders(SERVICE()), 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

async function callerIsOwner(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const who = await fetch(`${URL_()}/auth/v1/user`, { headers: { apikey: SERVICE(), Authorization: `Bearer ${token}` } });
  if (!who.ok) return null;
  const user = await who.json();
  const { data } = await api(`/rest/v1/profiles?id=eq.${user.id}&select=role`);
  return data?.[0]?.role === 'owner' ? user : null;
}

export default async req => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!URL_() || !SERVICE()) return json({ error: 'not_configured' }, 500);
  const owner = await callerIsOwner(req);
  if (!owner) return json({ error: 'not_allowed' }, 403);

  const body = await req.json().catch(() => ({}));
  const { action, id } = body;
  if (id && id === owner.id) return json({ error: 'not_self' }, 400);
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_id' }, 400);

  if (action === 'create') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const role = ROLES.includes(body.role) ? body.role : 'writer';
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return json({ error: 'bad_input' }, 400);
    const created = await api('/auth/v1/admin/users', {
      method: 'POST',
      body: { email, password, email_confirm: true, user_metadata: { display_name: String(body.display_name || '').slice(0, 80) } },
    });
    if (!created.ok) return json({ error: /already|exists|registered/i.test(JSON.stringify(created.data)) ? 'email_taken' : 'create_failed' }, 400);
    await api(`/rest/v1/profiles?id=eq.${created.data.id}`, {
      method: 'PATCH', prefer: 'return=minimal',
      body: { ...profileFields(body), role, can_publish: role === 'writer' ? !!body.can_publish : true, display_name: String(body.display_name || '').trim().slice(0, 80) },
    });
    return json({ ok: true, id: created.data.id });
  }

  if (action === 'update') {
    const role = ROLES.includes(body.role) ? body.role : 'writer';
    const r = await api(`/rest/v1/profiles?id=eq.${id}&role=neq.owner`, {
      method: 'PATCH', prefer: 'return=minimal',
      body: { ...profileFields(body), role, can_publish: role === 'writer' ? !!body.can_publish : true },
    });
    return r.ok ? json({ ok: true }) : json({ error: 'update_failed' }, 400);
  }

  if (action === 'password') {
    if (String(body.password || '').length < 8) return json({ error: 'bad_input' }, 400);
    const r = await api(`/auth/v1/admin/users/${id}`, { method: 'PUT', body: { password: body.password } });
    return r.ok ? json({ ok: true }) : json({ error: 'password_failed' }, 400);
  }

  if (action === 'remove') {
    const target = await api(`/rest/v1/profiles?id=eq.${id}&select=role`);
    if (target.data?.[0]?.role === 'owner') return json({ error: 'not_allowed' }, 403);
    const r = await api(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
    return r.ok ? json({ ok: true }) : json({ error: 'remove_failed' }, 400);
  }

  return json({ error: 'unknown_action' }, 400);
};

export const config = { path: '/api/users' };
