// Read-only access to the public parts of the database, for the
// search-engine helpers. Uses the public key, so the database security
// rules apply exactly as they do for any visitor.
export const SUPABASE_URL = () => Netlify.env.get('SUPABASE_URL');

export async function rest(path) {
  const key = Netlify.env.get('SUPABASE_ANON_KEY');
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/${path}`, { headers: keyHeaders(key) });
  if (!res.ok) return null;
  return res.json();
}

// New Supabase keys (sb_publishable_..., sb_secret_...) go only in the apikey
// header; older keys (JWTs starting with eyJ) also go in Authorization.
export const keyHeaders = key => ({ apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) });

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const nowIso = () => new Date().toISOString();
