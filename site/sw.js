/**
 * Service worker: red primero para la "carcasa" (HTML/CSS/JS) → tras cada publicación todos
 * ven la versión nueva al instante; la caché solo responde sin conexión o si la red tarda.
 * Una visita es de UNA sola versión: si la página salió de la caché (red lenta o sin conexión), sus
 * archivos también; si salió de la red, sus archivos también (nunca HTML nuevo con JS viejo, o al revés).
 * Los datos de la boleta (API) NUNCA se cachean aquí. 'bdg-img-*' = afiches guardados por la página (poster.js).
 */
const NET_TIMEOUT_MS = 3000;     // página: si la red tarda más, la copia (y toda la visita sale de la copia)
const FILE_TIMEOUT_MS = 8000;    // archivos de una página que llegó por red: se espera a la red (misma versión)
const VERSION = 'bdg-v1';
const SHELL = [
  './', 'index.html', 'assets/app.css', 'assets/themes.css', 'assets/config.js', 'assets/boot.js',
  'assets/js/main.js', 'assets/js/api.js', 'assets/js/model.js', 'assets/js/view.js',
  'assets/js/themes.js', 'assets/js/share.js', 'assets/js/poster.js', 'assets/js/ticket-stub.js', 'assets/js/ticket-image.js', 'assets/js/vendor/qrcode.js',
  'assets/img/icon.svg', 'assets/img/factupos.png'
];
const fromCopy = new Set();      // visitas (clientId) cuya página salió de la caché

self.addEventListener('install', (e) => {
  // 'reload': la versión nueva se guarda desde el servidor, no desde la caché HTTP del navegador (podría ser la vieja)
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && !k.startsWith('bdg-img')).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms)).then(() => null)]);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // API, fuentes, imágenes externas: red directa
  const isPage = req.mode === 'navigate';
  const key = isPage ? url.origin + url.pathname : req;   // una copia por página: raíz o /<cliente>/
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const copy = () => cache.match(key, { ignoreSearch: isPage });
    if (!isPage && fromCopy.has(e.clientId)) return (await copy()) || fetch(req);
    const net = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    });
    try {
      const res = await within(net, isPage ? NET_TIMEOUT_MS : FILE_TIMEOUT_MS);
      if (res) { if (isPage) fromCopy.delete(e.resultingClientId); return res; }   // red a tiempo: siempre lo más nuevo
    } catch { /* sin conexión */ }
    const hit = await copy();
    if (hit && isPage && e.resultingClientId) fromCopy.add(e.resultingClientId);
    return hit || net;                                       // respaldo: caché, o esperar a la red
  }));
});
