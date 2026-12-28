// Web push: tells readers who turned notifications on that a new article is
// live, once per article. Standard VAPID web push, no paid service: the
// message is encrypted for each reader's browser (RFC 8291) and signed with
// the site's own key (RFC 8292), which the site makes and keeps in the
// database the first time it is needed. Nothing to set up on Netlify.
import { createECDH, createHmac, createCipheriv, createPrivateKey, randomBytes, sign } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { db } from './telegram.js';

const env = name => process.env[name] || '';
const DAY = 864e5;
const b64u = buf => Buffer.from(buf).toString('base64url');
const fromB64u = s => Buffer.from(s, 'base64url');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

// Only real browser push services, so the server never posts anywhere else.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(web\.push|[a-z0-9-]+\.push)\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
export function validEndpoint(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && PUSH_HOSTS.some(re => re.test(u.hostname)) && url.length < 1000;
  } catch { return false; }
}

export const pushReady = () => !!(env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));

// The site's key pair: read it, or make it once. If two requests make one at
// the same moment, the database keeps the first and both use that one.
let keys = null;
export async function siteKeys() {
  if (keys) return keys;
  let [row] = (await db('push_keys?id=eq.1&select=public_key,private_key')) || [];
  if (!row) {
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    await db('push_keys?on_conflict=id', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: { id: 1, public_key: b64u(ecdh.getPublicKey()), private_key: b64u(ecdh.getPrivateKey()) } });
    [row] = (await db('push_keys?id=eq.1&select=public_key,private_key')) || [];
  }
  if (row) keys = { publicKey: row.public_key, privateKey: row.private_key };
  return keys;
}

// RFC 8291 (aes128gcm) encryption of one message for one browser.
// salt and ecdh are only passed in by tests; normally both are fresh each time.
export function encrypt(payload, p256dhB64u, authB64u, salt = randomBytes(16), ecdh = null) {
  const uaPublic = fromB64u(p256dhB64u);
  const authSecret = fromB64u(authB64u);
  if (!ecdh) { ecdh = createECDH('prime256v1'); ecdh.generateKeys(); }
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, body]);
}

// RFC 8292: a short signed note proving the message comes from this site.
export function vapidHeader(endpoint, subject, { publicKey, privateKey }) {
  const pub = fromB64u(publicKey);
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const signature = sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(signature)}, k=${publicKey}`;
}

async function sendOne(sub, payload, siteUrl, siteKey) {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: vapidHeader(sub.endpoint, siteUrl, siteKey), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
    body: encrypt(payload, sub.p256dh, sub.auth),
  }).catch(() => null);
  if (res && (res.status === 404 || res.status === 410)) {
    // The reader turned notifications off or the browser dropped them.
    await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, { method: 'DELETE' });
    return false;
  }
  return !!res?.ok;
}

// A reader hears about an article when they follow its writer from the
// writer's profile, or when both its section and its writer are ticked in
// their choices (empty means all).
export const wants = (s, post) => (s.follows || []).includes(post.author_id)
  || ((s.sections == null || s.sections.includes(post.section_id)) && (s.writers == null || s.writers.includes(post.author_id)));

// Notifies the readers who want this article, once. Returns 'sent' or 'skipped'.
export async function notifyReaders(postId, siteUrl) {
  if (!pushReady()) return 'skipped';
  const [settings] = (await db('site_settings?id=eq.1&select=push_on,site_name')) || [];
  if (!settings?.push_on) return 'skipped';
  const now = new Date();
  const claimed = await db(
    `posts?id=eq.${encodeURIComponent(postId)}&status=eq.published&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&push_sent_at=is.null&select=slug,title,excerpt,cover_url,lang,section_id,author_id`,
    { method: 'PATCH', body: { push_sent_at: now.toISOString() } },
  );
  const post = claimed?.[0];
  if (!post) return 'skipped';
  const siteKey = await siteKeys();
  if (!siteKey) return 'skipped';
  const base = siteUrl.replace(/\/$/, '');
  const payload = JSON.stringify({
    title: post.title, body: post.excerpt.slice(0, 180), url: `${base}/article/${post.slug}`,
    image: post.cover_url || undefined, lang: post.lang, site: settings.site_name,
  });
  for (let from = 0; ; from += 500) {
    const page = (await db(`push_subscriptions?select=endpoint,p256dh,auth,sections,writers,follows&order=created_at&offset=${from}&limit=500`)) || [];
    const subs = page.filter(s => wants(s, post));
    for (let i = 0; i < subs.length; i += 25) await Promise.all(subs.slice(i, i + 25).map(s => sendOne(s, payload, base, siteKey)));
    if (page.length < 500) break;
  }
  return 'sent';
}

export async function duePushArticles() {
  const now = new Date();
  const rows = await db(`posts?status=eq.published&push_sent_at=is.null&published_at=lte.${now.toISOString()}&published_at=gte.${new Date(now - DAY).toISOString()}&select=id,published_at&order=published_at.asc&limit=20`);
  return rows || [];
}
