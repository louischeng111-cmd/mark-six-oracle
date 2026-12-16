const CACHE_NAME = 'tianjisuan-v8';
const ASSETS = [
  './',
  './index.html',
  './src/css/styles.css',
  './src/js/constants.js',
  './src/js/data.js',
  './src/js/stats.js',
  './src/js/metaphysics.js',
  './src/js/qimen.js',
  './src/js/predictor.js',
  './src/js/strategy.js',
  './src/js/fund.js',
  './src/js/charts.js',
  './src/js/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // API 與 manifest 永遠直連伺服器，絕不回傳舊主題色快取
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('manifest.webmanifest')) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
