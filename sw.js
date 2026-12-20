/* Service worker: l'app funziona anche senza rete. Contiene solo il codice, nessun dato. */
const V = 'rilevatore-v9';
const FILES = ['index.html', 'rilevatore.css?v=4', 'rilevatore.js?v=5', 'rubrica.js?v=1', 'manifest.webmanifest', 'profili.html', 'AppuntiGara.html', 'appunti.css?v=1', 'appunti.js?v=1', 'manifest-appunti.webmanifest', 'profili.css?v=3', 'profili.js?v=3', 'manifest-profili.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const nav = e.request.mode === 'navigate';
  e.respondWith((nav ? fetch(e.request).catch(() => caches.match('index.html')) : caches.match(e.request).then(r => r || fetch(e.request))).catch(() => caches.match('index.html')));
});
