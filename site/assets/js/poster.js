/**
 * Afiche de Notificaciones!B2 tal cual: los BYTES ORIGINALES del archivo (p. ej. WebP 1440×1429 sRGB),
 * sin redibujar ni recomprimir, para verlo nítido en la página y componer la imagen compartida.
 *  - Origen con CORS → se descarga directo.
 *  - Drive u origen sin CORS → proxy del servidor (que descarga el original de Drive).
 *  - Copia local (Cache Storage): quien comparte muchas boletas de la misma rifa no lo vuelve a descargar
 *    en cada una (es lo más pesado de la página); se renueva sola en segundo plano.
 */
const EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/avif': 'avif' };
const LABEL = { 'image/webp': 'WebP', 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/gif': 'GIF', 'image/avif': 'AVIF' };
const isDrive = (u) => /^https:\/\/drive\.google\.com\//i.test(u);

export const typeLabel = (t) => LABEL[t] || 'Imagen';

function dataUrlToBlob(s) {
  const m = /^data:(image\/(?:png|jpeg|gif|webp|avif));base64,([A-Za-z0-9+/=]+)$/i.exec(s || '');
  if (!m) throw new Error('dataurl');
  const bin = atob(m[2]);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: m[1].toLowerCase() });
}

async function fetchDirect(url) {
  const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('http');
  const blob = await r.blob();
  if (!EXT[blob.type]) throw new Error('type');
  return { blob, original: true };
}

async function viaProxy(proxyRaw, name) {
  const r = await proxyRaw(name);
  return { blob: dataUrlToBlob(r.dataUrl), original: r.original !== false };
}

export function decode(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => resolve({ im, url });
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    im.src = url;
  });
}

async function download(url, proxyRaw, name) {
  const tries = isDrive(url) ? [() => viaProxy(proxyRaw, name)] : [() => fetchDirect(url), () => viaProxy(proxyRaw, name)];
  for (const t of tries) { try { return await t(); } catch { /* siguiente */ } }
  throw new Error('afiche no disponible');
}

/* ---------- copia local ---------- */

export const STORE = 'bdg-img-v1';          // el service worker no la borra al publicar (sw.js)
const KEEP_MS = 6 * 3600 * 1000;            // como la caché de imágenes del servidor (TTL_IMG)
const RENEW_MS = 30 * 60 * 1000;            // pasada media hora se usa igual y se renueva para la próxima vez
const keyOf = (url) => new URL('__afiche/' + encodeURIComponent(url), location.href).href;
const store = () => (typeof caches !== 'undefined' && window.isSecureContext ? caches.open(STORE) : Promise.reject(new Error('sin caché')));

async function fromStore(url) {
  try {
    const r = await (await store()).match(keyOf(url));
    if (!r) return null;
    const age = Date.now() - (Number(r.headers.get('x-bdg-at')) || 0);
    if (age > KEEP_MS) return null;
    const blob = await r.blob();
    return EXT[blob.type] ? { blob, original: r.headers.get('x-bdg-original') !== '0', age } : null;
  } catch { return null; }
}

function toStore(url, got) {
  store().then((c) => c.put(keyOf(url), new Response(got.blob, {
    headers: { 'content-type': got.blob.type, 'x-bdg-at': String(Date.now()), 'x-bdg-original': got.original ? '1' : '0' }
  }))).catch(() => { /* sin almacenamiento: se descarga cada vez */ });
}

const forget = (url) => store().then((c) => c.delete(keyOf(url))).catch(() => {});

/**
 * Afiche listo para la página y la imagen. Devuelve { blob, type, width, height, bytes, original, displayUrl, im }.
 * displayUrl vive mientras la página esté abierta (vista y visor); `im` ya decodificada se reutiliza al componer.
 * `name` = imagen del proxy ('poster', 'logo', 'hero'): el logo y el encabezado usan la misma copia local.
 */
export async function loadPoster(url, proxyRaw, name = 'poster') {
  if (!url) throw new Error('sin afiche');
  let got = await fromStore(url), dec = null;
  if (got) {
    dec = await decode(got.blob).catch(() => null);
    if (!dec) { forget(url); got = null; }                                   // copia dañada: se descarga
    else if (got.age > RENEW_MS) setTimeout(() => download(url, proxyRaw, name).then((g) => toStore(url, g)).catch(() => {}), 5000);
  }
  if (!got) {
    got = await download(url, proxyRaw, name);
    dec = await decode(got.blob);
    toStore(url, got);
  }
  return {
    blob: got.blob, type: got.blob.type, bytes: got.blob.size, original: got.original,
    width: dec.im.naturalWidth, height: dec.im.naturalHeight, displayUrl: dec.url, im: dec.im
  };
}
