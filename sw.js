// Service worker: shows notifications for new articles and opens the article
// when the notification is tapped, and keeps what the reader has opened so it
// still opens without internet.
//   - Pages, scripts and styles: always asked fresh from the site first (so a
//     new version shows at once); the kept copy is used only when offline.
//   - Public article data and pictures: the same, kept for offline reading.
//     Nothing from a signed-in writer's Studio is kept.
const SHELL = 'juloodh-shell', DATA = 'juloodh-data', IMG = 'juloodh-img';
const SHELL_PAGE = '/__app-page';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

async function networkFirst(request, name, { key = request, max = 0 } = {}) {
  try {
    const res = await fetch(request);
    if (res.ok && (res.type === 'basic' || res.type === 'cors')) {
      const copy = res.clone();
      caches.open(name).then(c => c.put(key, copy)).then(() => max && trim(name, max)).catch(() => {});
    }
    return res;
  } catch (err) {
    const kept = await caches.match(key);
    if (kept) return kept;
    throw err;
  }
}

async function cacheFirst(request, name, max = 0) {
  const kept = await caches.match(request);
  if (kept) return kept;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') {
    const copy = res.clone();
    caches.open(name).then(c => c.put(request, copy)).then(() => max && trim(name, max)).catch(() => {});
  }
  return res;
}

// Only data any visitor may see: no signed-in writer's key.
const isPublic = req => { const auth = req.headers.get('Authorization'); return !auth || auth === 'Bearer ' + req.headers.get('apikey'); };

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (/^\/(api|\.netlify)\//.test(url.pathname)) return;
    if (req.mode === 'navigate') { event.respondWith(networkFirst(req, SHELL, { key: SHELL_PAGE })); return; }
    if (/^\/(js|css)\/|\.(png|svg|webmanifest)$/.test(url.pathname)) event.respondWith(networkFirst(req, SHELL));
    return;
  }
  if (url.pathname.startsWith('/rest/v1/') && isPublic(req)) { event.respondWith(networkFirst(req, DATA, { max: 150 })); return; }
  if (url.pathname.startsWith('/storage/v1/object/public/')) { event.respondWith(cacheFirst(req, IMG, 150)); return; }
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') event.respondWith(cacheFirst(req, SHELL));
});

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  if (!data.title) return;
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body || '',
    image: data.image,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    lang: data.lang === 'dv' ? 'dv' : 'en',
    dir: data.lang === 'dv' ? 'rtl' : 'ltr',
    tag: data.url,
    data: { url: data.url },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = event.notification.data?.url;
  if (!target || new URL(target).origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = tabs.find(c => c.url === target);
    if (open) return open.focus();
    return self.clients.openWindow(target);
  })());
});

// If the browser renews the subscription, tell the site the new address.
self.addEventListener('pushsubscriptionchange', event => {
  const sub = event.newSubscription;
  if (!sub) return;
  event.waitUntil(fetch('/api/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'subscribe', subscription: sub.toJSON() }),
  }).catch(() => {}));
});
