'use strict';
const CACHE = 'jp-memo-17f242ca';
const ASSETS = ["./","index.html","app.js","api-shim.js","styles.css","manifest.webmanifest","data/decks.json","assets/cat-design.png","assets/cat-hara.png","assets/cat-life.png","assets/cat-jlpt.png","assets/cat-book.png","assets/done.png","assets/empty.png","assets/welcome.png","assets/icon_256.png","assets/icon_ios_180.png","assets/icon_pwa_192.png","assets/icon_pwa_512.png"];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }))
  );
});
