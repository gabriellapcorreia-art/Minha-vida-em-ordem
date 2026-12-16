const offlineCache = 'mvo-shell-offline-1';
const offlineAssets = ['/offline.html','/src/styles.css','/src/planner/offline-screen.js','/src/planner/offline-vault.js',
  '/src/planner/encrypted-queue.js','/src/planner/encrypted-backup.js','/src/errors.js','/public/fonts/playfairdisplay.woff2','/public/fonts/plusjakartasans.woff2'];
const packagedAssets = null;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(offlineCache);
    if (!packagedAssets) {
      await cache.addAll(offlineAssets);
      return;
    }
    await Promise.all(packagedAssets.map(({path,type,body,base64}) =>
      cache.put(path,new Response(base64 ? Uint8Array.from(atob(base64),char => char.charCodeAt(0)) : body,{headers:{'Content-Type':type}}))));
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('mvo-shell-offline-') && name !== offlineCache) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === self.location.origin && offlineAssets.includes(url.pathname)) {
    event.respondWith(fetch(event.request).catch(async () =>
      (await caches.match(url.pathname,{cacheName:offlineCache})) ?? Response.error()));
    return;
  }
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin || !['/', '/index.html'].includes(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match('/offline.html', { cacheName: offlineCache })) ?? Response.error()));
});
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Minha Vida em Ordem', {
    body: 'Você tem um aviso disponível no aplicativo.', tag: 'mvo-aviso-privado', data: { path: '/#aurora-config' },
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#aurora-config'));
});
