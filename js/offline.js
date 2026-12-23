// Reading without internet. Saved articles are kept whole on this device
// (with their picture); pages the reader opened are kept by the site's
// service worker. Clearing removes all of these copies.
const SAVED = 'juloodh-saved';
const ALL = [SAVED, 'juloodh-data', 'juloodh-img'];
const has = () => typeof caches !== 'undefined';
const keyFor = slug => `/__saved/${encodeURIComponent(slug)}`;

export async function keepOffline(post) {
  if (!has()) return;
  try {
    const cache = await caches.open(SAVED);
    await cache.put(keyFor(post.slug), new Response(JSON.stringify(post), { headers: { 'content-type': 'application/json' } }));
    if (post.cover_url) await cache.add(post.cover_url).catch(() => {});
  } catch { /* storage full or not allowed */ }
}

export async function dropOffline(post) {
  if (!has()) return;
  try {
    const cache = await caches.open(SAVED);
    await cache.delete(keyFor(post.slug));
    if (post.cover_url) await cache.delete(post.cover_url);
  } catch { /* nothing kept */ }
}

export async function offlineCopy(slug) {
  if (!has()) return null;
  try { return (await (await caches.open(SAVED)).match(keyFor(slug)))?.json() ?? null; } catch { return null; }
}

export async function clearOffline() {
  if (!has()) return;
  await Promise.all(ALL.map(name => caches.delete(name)));
}
