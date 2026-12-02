/**
 * Afiche de Notificaciones!B2 tal cual: los BYTES ORIGINALES del archivo (p. ej. WebP 1440×1429 sRGB),
 * sin redibujar ni recomprimir, para verlo nítido en la página y compartirlo.
 *  - Origen con CORS → se descarga directo.
 *  - Drive u origen sin CORS → proxy del servidor (que descarga el original de Drive).
 * Solo si el navegador no acepta compartir ese formato se convierte a PNG (sin pérdida, mismos píxeles).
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

async function viaProxy(proxyRaw) {
  const r = await proxyRaw('poster');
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

/**
 * Descarga el afiche una vez. Devuelve { blob, type, width, height, bytes, original, displayUrl }.
 * displayUrl vive mientras la página esté abierta (se usa en la vista y el visor).
 */
export async function loadPoster(url, proxyRaw) {
  if (!url) throw new Error('sin afiche');
  const tries = isDrive(url) ? [() => viaProxy(proxyRaw)] : [() => fetchDirect(url), () => viaProxy(proxyRaw)];
  let got = null;
  for (const t of tries) { try { got = await t(); break; } catch { /* siguiente */ } }
  if (!got) throw new Error('afiche no disponible');
  const { im, url: displayUrl } = await decode(got.blob);
  return {
    blob: got.blob, type: got.blob.type, bytes: got.blob.size, original: got.original,
    width: im.naturalWidth, height: im.naturalHeight, displayUrl
  };
}

/** Copia sin pérdida en PNG (portapapeles y navegadores que no comparten WebP). */
export async function posterPng(p) {
  const { im, url } = await decode(p.blob);
  try {
    const c = document.createElement('canvas');
    c.width = p.width; c.height = p.height;
    const ctx = c.getContext('2d', { colorSpace: 'srgb' });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(im, 0, 0);
    return await new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('png'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

const canShare = (file) => {
  try { return !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch { return false; }
};

/** Imagen lista para compartir con la misma forma que la boleta dibujada (share.js). */
export async function posterShareImage(p, basename) {
  let blob = p.blob, type = p.type;
  let file = new File([blob], `${basename}.${EXT[type]}`, { type, lastModified: Date.now() });
  if (navigator.canShare && !canShare(file)) {
    const png = await posterPng(p);
    const pngFile = new File([png], `${basename}.png`, { type: 'image/png', lastModified: Date.now() });
    if (canShare(pngFile)) { blob = png; type = 'image/png'; file = pngFile; }
  }
  return {
    kind: 'poster', file, blob, type, original: p.original && type === p.type,
    objectUrl: URL.createObjectURL(blob), width: p.width, height: p.height, bytes: blob.size,
    png: () => (type === 'image/png' ? Promise.resolve(blob) : posterPng(p))
  };
}
