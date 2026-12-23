// Read-only access to the public parts of the database, for the
// search-engine helpers. Uses the public key, so the database security
// rules apply exactly as they do for any visitor.
export const SUPABASE_URL = () => Netlify.env.get('SUPABASE_URL');

export async function rest(path) {
  const key = Netlify.env.get('SUPABASE_ANON_KEY');
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) return null;
  return res.json();
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const nowIso = () => new Date().toISOString();
