const name = 'krikbuzz-live-v1';
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      const response = await fetch('/', { cache: 'reload' });
      const html = await response.clone().text();
      await cache.put('/', response);
      const assets = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
      await cache.addAll(['/stadium.webp', '/mark.svg', '/manifest.json', ...assets]);
      for (const css of assets.filter((a) => a.endsWith('.css'))) {
        const text = await (await cache.match(css)).text();
        await cache.addAll([...text.matchAll(/\/assets\/[\w.-]+\.woff2/g)].map((m) => m[0]));
      }
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/'))
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(name);
      const cached = await cache.match(request);
      if (cached && url.pathname.startsWith('/assets/')) return cached;
      try {
        const res = await fetch(request);
        if (res.ok) await cache.put(request, res.clone());
        return res;
      } catch {
        return cached || Response.error();
      }
    })(),
  );
});
self.addEventListener('push', (e) =>
  e.waitUntil(
    self.registration.showNotification('Krikbuzz · Wicket!', {
      body: e.data.json().body,
      icon: '/mark.svg',
    }),
  ),
);
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow('/'));
});
