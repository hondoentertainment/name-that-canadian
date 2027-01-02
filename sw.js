const CACHE_NAME = 'name-that-canadian-v6';
const ASSETS = [
  '/',
  '/index.html',
  '/host.html',
  '/solo.html',
  '/admin.html',
  '/style.css',
  '/app.js',
  '/js/config.js',
  '/js/game-logic.js',
  '/js/solo.js',
  '/js/room-logic.js',
  '/js/room.js',
  '/js/join.js',
  '/join.html',
  '/vendor/peerjs.min.js',
  '/vendor/qrcode.js',
  '/audio.js',
  '/sync.js',
  '/data/categories.json',
  '/manifest.json',
  '/icons/icon.svg',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network first, so a new release never mixes with old files. The cache is the offline copy.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
      }
      return response;
    }).catch(async () =>
      (await caches.match(request, { ignoreSearch: true })) || Response.error()
    )
  );
});
