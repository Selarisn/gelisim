// =============================================================
// sw.js (service worker)
// Uygulamanın dosyalarını telefona kaydeder, internetsiz de açılır.
//
// Bir dosyayı değiştirince VERSION da değişmeli, yoksa telefon eski
// hâli göstermeye devam eder. Unutursan "npm test" hata verir ve
// yazman gereken değeri söyler.
// =============================================================

const VERSION = '6a7c81098a';
const CACHE = `gelisim-${VERSION}`;

const FILES = [
  './',
  'style.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/counter.js',
  'js/dates.js',
  'js/levels.js',
  'js/merge.js',
  'js/store.js',
  'js/sync.js',
  'js/ui.js',
  'js/ui-chart.js',
  'js/ui-counter.js',
  'js/ui-data.js',
  'js/ui-levels.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' → tarayıcının eski kopyasını değil, sunucudakini al
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names.filter((n) => n.startsWith('gelisim-') && n !== CACHE).map((n) => caches.delete(n)),
      ),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  // Eşitleme istekleri GitHub'a doğrudan gider
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(event.request, { ignoreSearch: true }))
      .then((saved) => saved ?? fetch(event.request)),
  );
});
