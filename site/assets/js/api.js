/**
 * Cliente de la API de Apps Script. La página solo conoce la URL /exec:
 * el libro y la clave nunca llegan al navegador.
 */
const cfg = window.BDG_CONFIG || {};
const boot = window.__bdg || {};
const CACHE_PREFIX = 'bdg:v1:';
const CACHE_MAX_AGE = 15 * 60 * 1000;

function apiUrl(params) {
  const sep = cfg.API_URL.includes('?') ? '&' : '?';
  return cfg.API_URL + sep + new URLSearchParams({ api: '1', ...params }).toString();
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

/** Última respuesta válida de este enlace (sesión actual): pintado instantáneo al volver. */
export function cached() {
  if (!boot.query) return null;
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + boot.query);
    if (!raw) return null;
    const { at, data } = JSON.parse(raw);
    return Date.now() - at < CACHE_MAX_AGE ? data : null;
  } catch { return null; }
}

/** Guarda solo respuestas válidas; una boleta anulada, vencida o pausada borra la copia de la sesión. */
function remember(data) {
  if (!data || !data.status) return;
  try {
    if (data.status === 'ok') sessionStorage.setItem(CACHE_PREFIX + boot.query, JSON.stringify({ at: Date.now(), data }));
    else if (data.status !== 'error') sessionStorage.removeItem(CACHE_PREFIX + boot.query);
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
  const r = await getJson(apiUrl({ img: name }), 20000);
  if (r && r.status === 'ok' && /^data:image\//.test(r.dataUrl)) return r;
  throw new Error('proxy ' + (r && r.status));
}

export const linkQuery = () => boot.query || '';
