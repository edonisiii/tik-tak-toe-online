// Service Worker për PWA — mundëson instalim + hapje të shpejtë
const CACHE = 'ttt-cache-v1';
const ASSETS = ['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png'];

// Në instalim, ruaj skedarët bazë në cache
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

// Kur aktivizohet, fshi cache-t e vjetra
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// Për çdo kërkesë: provo cache-n fillimisht, pastaj rrjetin (dhe e përditëson cache-n)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // mos prek WebSocket / burime të jashtme

  e.respondWith(
    caches.match(e.request).then((cached) => {
      const network = fetch(e.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return response;
        })
        .catch(() => cached); // nëse s'ka rrjet, kthe cache-n
      return cached || network;
    })
  );
});
