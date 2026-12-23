/* Service worker: l'app funziona anche senza rete. Contiene solo il codice, nessun dato. */
const V = 'rilevatore-v16';
const FILES = ['index.html', 'rilevatore.css?v=7', 'rilevatore.js?v=8', 'manifest.webmanifest', 'profili.html', 'AppuntiGara.html', 'appunti.css?v=1', 'appunti.js?v=1', 'manifest-appunti.webmanifest', 'profili.css?v=3', 'profili.js?v=4', 'manifest-profili.webmanifest', 'vice.html', 'gruppi.html', 'seduta.html', 'seduta.css?v=2', 'seduta.js?v=2', 'manifest-seduta.webmanifest', 'gruppi.css?v=2', 'campo.js?v=1', 'gruppi.js?v=2', 'manifest-gruppi.webmanifest', 'manifest-vice.webmanifest', 'analisi.html', 'analisi.css?v=2', 'analisi.js?v=2', 'manifest-analisi.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const nav = e.request.mode === 'navigate';
  e.respondWith((nav ? fetch(e.request).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))) : caches.match(e.request).then(r => r || fetch(e.request))).catch(() => caches.match('index.html')));
});
