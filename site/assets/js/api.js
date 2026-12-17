/**
 * Cliente de la API de Apps Script. La página solo conoce la URL /exec:
 * el libro y la clave nunca llegan al navegador.
 */
const cfg = window.BDG_CONFIG || {};
const boot = window.__bdg || {};
const CACHE_PREFIX = 'bdg:v1:';
const CACHE_MAX_AGE = 7 * 24 * 3600 * 1000;   // última versión conocida: se pinta al instante y se refresca en vivo
const IMG_TIMEOUT_MS = 60000;                 // logo / encabezado / afiche por el proxy (ver proxiedImageRaw)
const store = (() => { try { return window.localStorage; } catch { return null; } })();
const client = boot.client || '';                                   // empresa de esta página ('' = libro principal)
const CACHE_KEY = CACHE_PREFIX + (client ? client + '|' : '') + (boot.query || '');

function apiUrl(params) {
  const sep = cfg.API_URL.includes('?') ? '&' : '?';
  return cfg.API_URL + sep + new URLSearchParams({ api: '1', ...(client ? { cliente: client } : {}), ...params }).toString();
}

async function getJson(url, timeout = cfg.API_TIMEOUT_MS || 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: ctrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

/** Última respuesta válida de este enlace (este dispositivo): pintado instantáneo; los datos frescos llegan enseguida. */
export function cached() {
  if (!boot.query || !store) return null;
  try {
    const raw = store.getItem(CACHE_KEY);
    if (!raw) return null;
    const { at, data } = JSON.parse(raw);
    return Date.now() - at < CACHE_MAX_AGE ? data : null;
  } catch { return null; }
}

/** Guarda solo respuestas válidas; una boleta anulada, vencida o pausada borra la copia. Limpia copias viejas. */
function remember(data) {
  if (!data || !data.status || !store) return;
  try {
    if (data.status === 'ok') store.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
    else if (data.status !== 'error') store.removeItem(CACHE_KEY);
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (!key || !key.startsWith(CACHE_PREFIX) || key === CACHE_KEY) continue;
      try { if (Date.now() - JSON.parse(store.getItem(key)).at > CACHE_MAX_AGE) store.removeItem(key); } catch { store.removeItem(key); }
    }
  } catch { /* lleno o bloqueado */ }
}

/** Datos de la boleta: usa la petición ya lanzada por boot.js; un reintento ante fallo de red. */
export async function loadTicket() {
  if (!boot.query) return { status: 'missing' };
  if (!cfg.API_URL || /REEMPLAZAR/.test(cfg.API_URL)) return { status: 'error', message: 'La página aún no está conectada al servidor (API_URL).' };
  const url = boot.url || apiUrl(Object.fromEntries(new URLSearchParams(boot.query)));
  const pending = boot.req;
  boot.req = null; // un "Reintentar" posterior debe ir a la red
  let data;
  try {
    data = await (pending || getJson(url));
  } catch {
    if (!navigator.onLine) return { status: 'offline' };
    try { data = await getJson(url); } catch { return { status: navigator.onLine ? 'error' : 'offline' }; }
  }
  remember(data);
  return data;
}

/** Imagen del negocio vía servidor (cuando el origen no permite CORS para el canvas). */
export async function proxiedImage(name) {
  return (await proxiedImageRaw(name)).dataUrl;
}

/** Igual, con la marca `original` (el afiche B2 llega sin recomprimir cuando es posible). */
export async function proxiedImageRaw(name) {
  // 60 s: en red móvil débil un afiche de ~1,4 MB puede pasar de 20 s; cortarlo antes tiraba lo descargado y se
  // volvía a empezar de cero. No bloquea el botón: la boleta se comparte sin esperar al afiche (main.js, BUDGET_MS).
  const r = await getJson(apiUrl({ img: name }), IMG_TIMEOUT_MS);
  if (r && r.status === 'ok' && /^data:image\//.test(r.dataUrl)) return r;
  throw new Error('proxy ' + (r && r.status));
}

export const linkQuery = () => boot.query || '';
