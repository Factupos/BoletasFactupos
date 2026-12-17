/**
 * Compartir la boleta: la imagen (talón con los datos del cliente + afiche de Notificaciones!B2) y el mensaje.
 *  Móvil: hoja nativa del sistema (WhatsApp, etc.) con imagen + mensaje.
 *  Escritorio / respaldo: hoja propia con vista previa, compartir, WhatsApp, descargar y copiar.
 *
 * Solo se comparte lo que el servidor acaba de confirmar (main.js → setGate):
 *  - 'sync'  la página muestra la copia guardada o vuelve de segundo plano: se espera a los datos frescos;
 *  - 'stale' sin respuesta del servidor: el botón reintenta, no comparte datos que podrían estar viejos;
 *  - 'ok'    datos confirmados; al tocar, si pasó demasiado tiempo (isFresh), primero se reconfirman.
 * Cuando llegan datos nuevos, la imagen anterior deja de poder compartirse en ese mismo instante (prepare).
 *
 * La imagen se genera ANTES del toque: Safari exige que navigator.share() se llame dentro del gesto del usuario.
 */
import { openDialog, closeOnBackdrop, setText, toast } from './view.js';
import { typeLabel } from './poster.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches;

let current = null;      // { image, model } lista para compartir
let pending = null;      // Promise de la imagen en preparación
let failed = false;      // la última imagen no se pudo generar
let gate = 'sync';
let hooks = { isFresh: () => true, refresh: () => {}, rebuild: () => {} };

const canShareFile = (file) => {
  try { return !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch { return false; }
};

function closeSheet() {
  const s = $('shareSheet');
  if (s && s.open) s.close();
}

/** Estado del botón según los datos (gate) y la imagen. */
function paint() {
  const btn = $('shareBtn');
  let label, busy = false;
  if (gate === 'sync') { label = 'Actualizando datos…'; busy = true; }
  else if (gate === 'stale') label = 'Sin conexión · Reintentar';
  else if (pending || (!current && !failed)) { label = 'Preparando imagen…'; busy = true; }
  else if (failed) label = 'Reintentar imagen';
  else label = (current.model.share && current.model.share.label) || 'Compartir boleta';
  btn.disabled = busy;
  btn.classList.toggle('is-busy', busy);
  $('moreBtn').disabled = !(gate === 'ok' && current && !pending);
  setText('shareLabel', label);
}

/** main.js: 'ok' datos del servidor · 'sync' esperando datos frescos · 'stale' sin conexión. */
export function setGate(state) {
  if (gate === state) return;
  gate = state;
  if (state !== 'ok') closeSheet();
  paint();
}

/** Registra la imagen en preparación (se puede llamar varias veces si llegan datos nuevos). */
export function prepare(promise, model) {
  pending = promise;
  failed = false;
  if (current && current.image.objectUrl) URL.revokeObjectURL(current.image.objectUrl);
  current = null;                                  // nada de la imagen anterior se puede compartir desde ya
  closeSheet();
  paint();
  promise.then((image) => {
    if (pending !== promise) { if (image && image.objectUrl) URL.revokeObjectURL(image.objectUrl); return; }
    pending = null;
    current = { image, model };
    paint();
  }).catch(() => {
    if (pending !== promise) return;
    pending = null;
    failed = true;
    paint();
  });
}

/**
 * Imagen mejor que llegó después (la del afiche, si tardó en bajar): reemplaza a la que ya se puede compartir sin
 * bloquear el botón. Solo si sigue siendo de estos mismos datos, no hay otra en preparación y la hoja está cerrada.
 */
export function upgrade(image, model) {
  const sheet = $('shareSheet');
  if (pending || !current || current.model !== model || (sheet && sheet.open)) {
    if (image && image.objectUrl) URL.revokeObjectURL(image.objectUrl);
    return false;
  }
  if (current.image.objectUrl) URL.revokeObjectURL(current.image.objectUrl);
  current = { image, model };
  paint();
  return true;
}

/**
 * Trabajo de imagen resistente: `primary` con tiempo máximo y `retries` reintentos (p. ej. si la red móvil cortó la
 * descarga del afiche); si sigue fallando, `fallback`. Ningún intento queda colgado más de `limit` ms.
 */
export function withFallback(primary, fallback, { retries = 1, delay = 700, limit = 25000 } = {}) {
  const attempt = (fn) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('tiempo agotado')), limit);
    Promise.resolve().then(fn).then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
  let job = attempt(primary);
  for (let i = 0; i < retries; i++) job = job.catch(() => new Promise((r) => setTimeout(r, delay)).then(() => attempt(primary)));
  return job.catch(() => attempt(fallback));
}

/** ¿Se puede compartir ya? Si no, hace lo que corresponde (reconfirmar o rehacer la imagen) y devuelve false. */
function ready() {
  if (gate === 'stale') { hooks.refresh(); return false; }
  if (gate !== 'ok' || pending) return false;
  if (!current) { if (failed) { failed = false; hooks.rebuild(); } return false; }
  if (!hooks.isFresh()) { hooks.refresh(); toast('Confirmando los datos con el servidor…', 2200); return false; }
  return true;
}

async function nativeShare(withText = true) {
  const { image, model } = current;
  const data = { files: [image.file], title: model.share.title };
  if (withText && model.share.text) data.text = model.share.text;
  await navigator.share(data);
}

function download() {
  if (!current) return;
  const { image } = current;
  const a = document.createElement('a');
  a.href = image.objectUrl;
  a.download = image.file.name;
  document.body.appendChild(a); a.click(); a.remove();
  toast('Imagen descargada');
}

async function copyText() {
  if (!current) return;
  try { await navigator.clipboard.writeText(current.model.share.text); toast('Mensaje copiado'); }
  catch { toast('No se pudo copiar el mensaje'); }
}

async function copyImage() {
  if (!current) return;
  try {
    // ClipboardItem acepta una promesa: conserva el gesto del usuario en Safari.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': current.image.png() })]);
    toast('Imagen copiada · pégala en el chat');
  } catch { toast('Tu navegador no permite copiar imágenes'); }
}

function whatsapp() {
  if (!current) return;
  const text = current.model.share.text;
  const url = (coarse ? 'whatsapp://send?text=' : 'https://web.whatsapp.com/send?text=') + encodeURIComponent(text);
  if (coarse) location.href = url;
  else window.open(url, '_blank', 'noopener');
  if (!coarse) toast('Adjunta la imagen descargada o pégala con Ctrl+V', 4200);
}

function openSheet() {
  const { image, model } = current;
  $('sharePreview').src = image.objectUrl;
  const kb = Math.round(image.bytes / 1024);
  setText('shareMeta', `${image.width} × ${image.height} px · ${typeLabel(image.type)} · ${kb} KB`);
  setText('shareText', model.share.text);
  $('sNative').hidden = !canShareFile(image.file);
  $('sCopyImg').hidden = !(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
  openDialog($('shareSheet'));
}

async function onShare() {
  if (!ready()) return;
  if (navigator.vibrate) { try { navigator.vibrate(8); } catch { /* sin vibración */ } }
  // Escritorio: vista previa primero (más claro). Móvil: hoja nativa directa.
  if (!coarse || !canShareFile(current.image.file)) { openSheet(); return; }
  try {
    await nativeShare(true);
  } catch (e) {
    if (e && e.name === 'AbortError') return;          // el usuario canceló
    if (current) openSheet();                            // gesto perdido o destino no compatible
  }
}

/** hooks: isFresh() datos confirmados hace poco · refresh() reconfirmar ya · rebuild() rehacer la imagen. */
export function initShare(h = {}) {
  hooks = { ...hooks, ...h };
  $('shareBtn').addEventListener('click', onShare);
  $('moreBtn').addEventListener('click', () => { if (ready()) openSheet(); });
  const sheet = $('shareSheet');
  closeOnBackdrop(sheet);
  $('sNative').addEventListener('click', async () => {
    if (!current) return;
    try { await nativeShare(true); sheet.close(); }
    catch (e) {
      if (e && e.name === 'AbortError') return;
      try { await nativeShare(false); sheet.close(); copyText(); } catch { toast('No se pudo abrir el menú de compartir'); }
    }
  });
  $('sDownload').addEventListener('click', download);
  $('sCopyTxt').addEventListener('click', copyText);
  $('sCopyImg').addEventListener('click', copyImage);
  $('sWhats').addEventListener('click', whatsapp);
  paint();
}
