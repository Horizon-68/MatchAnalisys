/* Service worker: l'app funziona anche senza rete. Contiene solo il codice, nessun dato. */
const V = 'rilevatore-v2';
const FILES = ['index.html', 'rilevatore.css?v=2', 'rilevatore.js?v=2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, {ignoreSearch: false}).then(r => r || fetch(e.request).catch(() => caches.match('index.html'))));
});
