// Only job: show offline.html when a page is opened without a connection.
// Nothing else is cached, so exams, answers and API calls always use the network.
const CACHE = 'akurat-offline-2';
const FILES = ['/offline.html', '/fonts/nunito-latin.woff2'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('akurat-offline') && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'GET' && request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
  } else if (new URL(request.url).pathname === FILES[1]) {
    event.respondWith(caches.match(FILES[1]).then((hit) => hit || fetch(request)));
  }
});
