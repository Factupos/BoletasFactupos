/**
 * Service worker: la "carcasa" de la página (HTML/CSS/JS) se sirve al instante desde caché
 * y se actualiza en segundo plano. Los datos de la boleta (API) NUNCA se cachean aquí.
 */
const VERSION = 'bdg-v1';
const SHELL = [
  './', 'index.html', 'assets/app.css', 'assets/config.js', 'assets/boot.js',
  'assets/js/main.js', 'assets/js/api.js', 'assets/js/model.js', 'assets/js/view.js',
  'assets/js/themes.js', 'assets/js/share.js', 'assets/js/ticket-image.js', 'assets/js/vendor/qrcode.js',
  'assets/img/icon.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // API, fuentes, imágenes externas: red directa
  const isPage = req.mode === 'navigate';
  const key = isPage ? 'index.html' : req;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(key, { ignoreSearch: isPage });
    const net = fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }).catch(() => hit);
    return hit || net; // stale-while-revalidate
  }));
});
