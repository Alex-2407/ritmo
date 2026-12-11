// Cache dell'app per l'uso offline. I dati non passano mai da qui: stanno in IndexedDB, cifrati.
const VERSION = 'ritmo-v5-4';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/app.css', './fonts/archivo.woff2',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/util.js', './js/crypto.js', './js/db.js', './js/vault.js', './js/sync.js', './js/algo.js',
  './js/charts.js', './js/icons.js', './js/ring.js', './js/cues.js', './js/metronome.js', './js/bio.js', './js/v-glow.js', './js/v-recap.js', './js/illus.js', './js/haptics.js', './js/techniques.js', './js/v-collections.js', './js/v-today.js', './js/v-log.js', './js/v-guide.js', './js/v-stats.js', './js/v-more.js',
];
self.addEventListener('install', e => {
  // cache: 'reload' scavalca la cache HTTP del browser (GitHub Pages la tiene 10 minuti): così una versione
  // nuova non si mescola con file vecchi.
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Prima la rete, chiedendo sempre a GitHub se il file è cambiato (così gli aggiornamenti arrivano subito),
  // poi la cache se sei offline.
  e.respondWith(
    fetch(new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
