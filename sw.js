// Service worker: shows notifications for new articles and opens the article
// when the notification is tapped. Nothing else is cached or changed.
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
