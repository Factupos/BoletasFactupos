/**
 * Service worker: red primero para la "carcasa" (HTML/CSS/JS) → tras cada publicación todos
 * ven la versión nueva al instante; la caché solo responde sin conexión o si la red tarda.
 * Los datos de la boleta (API) NUNCA se cachean aquí.
 */
const NET_TIMEOUT_MS = 3000;
const VERSION = 'bdg-v1';
const SHELL = [
  './', 'index.html', 'assets/app.css', 'assets/themes.css', 'assets/config.js', 'assets/boot.js',
  'assets/js/main.js', 'assets/js/api.js', 'assets/js/model.js', 'assets/js/view.js',
  'assets/js/themes.js', 'assets/js/share.js', 'assets/js/poster.js', 'assets/js/ticket-stub.js', 'assets/js/ticket-image.js', 'assets/js/vendor/qrcode.js',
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
  const key = isPage ? url.origin + url.pathname : req;   // una copia por página: raíz o /<cliente>/
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const net = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    });
    const slow = new Promise((resolve) => setTimeout(resolve, NET_TIMEOUT_MS));
    try {
      const res = await Promise.race([net, slow.then(() => null)]);
      if (res) return res;                                   // red a tiempo: siempre lo más nuevo
    } catch { /* sin conexión */ }
    const hit = await cache.match(key, { ignoreSearch: isPage });
    return hit || net;                                       // respaldo: caché, o esperar a la red
  }));
});
