/**
 * Compartir la boleta: el afiche ORIGINAL de Notificaciones!B2 + el mensaje de texto.
 * (Si no hay afiche o no se pudo descargar, la imagen dibujada de la boleta como respaldo.)
 *  Móvil: hoja nativa del sistema (WhatsApp, etc.) con imagen + mensaje.
 *  Escritorio / respaldo: hoja propia con vista previa, compartir, WhatsApp, descargar y copiar.
 *
 * La imagen se genera ANTES del toque: Safari exige que navigator.share()
 * se llame dentro del gesto del usuario, sin esperas largas.
 */
import { openDialog, closeOnBackdrop, setText, toast } from './view.js';
import { typeLabel } from './poster.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches;

let current = null;      // { image, model }
let pending = null;      // Promise de la imagen en preparación

const canShareFile = (file) => {
  try { return !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch { return false; }
};

function setBusy(busy, label) {
  const btn = $('shareBtn');
  btn.disabled = busy;
  btn.classList.toggle('is-busy', busy);
  $('moreBtn').disabled = busy;
  setText('shareLabel', label);
}

/** Registra la imagen en preparación (se puede llamar varias veces si llegan datos nuevos). */
export function prepare(promise, model) {
  pending = promise;
  setBusy(true, 'Preparando imagen…');
  promise.then((image) => {
    if (pending !== promise) return;
    if (current && current.image.objectUrl) URL.revokeObjectURL(current.image.objectUrl);
    current = { image, model };
    setBusy(false, (model.share && model.share.label) || 'Compartir boleta');
  }).catch(() => {
    if (pending !== promise) return;
    setBusy(false, 'Reintentar imagen');
    $('shareBtn').dataset.failed = '1';
  });
}

async function nativeShare(withText = true) {
  const { image, model } = current;
  const data = { files: [image.file], title: model.share.title };
  if (withText && model.share.text) data.text = model.share.text;
  await navigator.share(data);
}

function download() {
  const { image, model } = current;
  const a = document.createElement('a');
  a.href = image.objectUrl;
  a.download = image.file.name;
  document.body.appendChild(a); a.click(); a.remove();
  toast('Imagen descargada');
}

async function copyText() {
  try { await navigator.clipboard.writeText(current.model.share.text); toast('Mensaje copiado'); }
  catch { toast('No se pudo copiar el mensaje'); }
}

async function copyImage() {
  try {
    // ClipboardItem acepta una promesa: conserva el gesto del usuario en Safari.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': current.image.png() })]);
    toast('Imagen copiada · pégala en el chat');
  } catch { toast('Tu navegador no permite copiar imágenes'); }
}

function whatsapp() {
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
  setText('shareMeta', `${image.width} × ${image.height} px · ${typeLabel(image.type)} · ${kb} KB${image.original ? ' · archivo original' : ''}`);
  setText('shareText', model.share.text);
  $('sNative').hidden = !canShareFile(image.file);
  $('sCopyImg').hidden = !(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
  openDialog($('shareSheet'));
}

async function onShare() {
  if (!current) {
    if ($('shareBtn').dataset.failed) { delete $('shareBtn').dataset.failed; document.dispatchEvent(new CustomEvent('bdg:rebuild')); }
    return;
  }
  if (navigator.vibrate) { try { navigator.vibrate(8); } catch { /* sin vibración */ } }
  // Escritorio: vista previa primero (más claro). Móvil: hoja nativa directa.
  if (!coarse || !canShareFile(current.image.file)) { openSheet(); return; }
  try {
    await nativeShare(true);
  } catch (e) {
    if (e && e.name === 'AbortError') return;          // el usuario canceló
    openSheet();                                         // gesto perdido o destino no compatible
  }
}

export function initShare() {
  $('shareBtn').addEventListener('click', onShare);
  $('moreBtn').addEventListener('click', () => current && openSheet());
  const sheet = $('shareSheet');
  closeOnBackdrop(sheet);
  $('sNative').addEventListener('click', async () => {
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
}
