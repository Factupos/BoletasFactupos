/**
 * Orquestación: datos → vista → imagen compartible.
 * Se comparte el afiche de Notificaciones!B2 a tamaño real + talón de la boleta; sin afiche, la boleta dibujada.
 */
import { loadTicket, cached, proxiedImage, proxiedImageRaw, linkQuery } from './api.js';
import { toModel, noticeModel, canonicalUrl } from './model.js';
import { renderTicket, renderNotice, startClock, initViewer, openDialog, closeOnBackdrop, setPosterOriginal } from './view.js';
import { applyTheme, palette, themeFontReady } from './themes.js';
import { initShare, prepare } from './share.js';

const cfg = window.BDG_CONFIG || {};
const $ = (id) => document.getElementById(id);
let model = null;
let viewer = null;
let images = null;      // { logo, hero } promesas, cargadas una sola vez por URL
let poster = null;      // { url, job } afiche original, descargado una sola vez por URL
let posterFile = null;  // afiche ya descargado (para el visor)
let lastKey = '';

function modelFrom(res) {
  return toModel(res, { pageUrl: canonicalUrl(location.href, linkQuery()), shareTemplate: cfg.SHARE_TEXT || '' });
}

/** Clave de contenido (sin el sello, que cambia en cada apertura) para evitar repintados inútiles. */
const contentKey = (res) => JSON.stringify([res.status, res.brand, res.ticket, res.until]);

function loadImages(brand) {
  if (images && images.key === brand.logo + '|' + brand.hero) return images;
  const ticketImage = import('./ticket-image.js');
  const get = (url, name) => ticketImage.then((t) => t.loadCanvasImage(url, name, proxiedImage));
  images = { key: brand.logo + '|' + brand.hero, logo: get(brand.logo, 'logo'), hero: get(brand.hero, 'hero') };
  return images;
}

function loadPosterOnce(url) {
  if (poster && poster.url === url) return poster.job;
  const job = import('./poster.js').then((p) => p.loadPoster(url, proxiedImageRaw)).then((f) => {
    posterFile = f;
    setPosterOriginal(url, f);
    return f;
  });
  job.catch(() => { if (poster && poster.job === job) poster = null; });   // permite reintentar
  poster = { url, job };
  return job;
}

function ticketJob(m) {
  const imgs = loadImages(m.brand);
  return (async () => {
    const t = await import('./ticket-image.js');
    const [logo, hero] = await Promise.all([imgs.logo, imgs.hero, t.fontsReady()]);
    return t.buildTicketImage(m, palette(m.brand.theme), { ...(cfg.IMAGE || {}), images: { logo, hero } });
  })();
}

/** Afiche B2 a tamaño real + talón con los datos de la boleta (y sello si está cancelada). */
function posterTicketJob(m) {
  const imgs = loadImages(m.brand);
  return Promise.all([
    loadPosterOnce(m.brand.poster), import('./ticket-stub.js'), imgs.logo,
    import('./ticket-image.js').then((t) => t.fontsReady()), themeFontReady(m.brand.theme)
  ]).then(([f, st, logo]) => st.buildPosterTicket(f, m, { logo, theme: m.brand.theme }));
}

function buildImage(m) {
  const job = m.brand.poster
    ? posterTicketJob(m)
      .catch(() => Promise.all([loadPosterOnce(m.brand.poster), import('./poster.js')])
        .then(([f, p]) => p.posterShareImage(f, m.share.basename)))
      .catch(() => ticketJob(m))
    : ticketJob(m);
  prepare(job, m);
  return job;
}

function show(res, { fromCache = false } = {}) {
  const key = contentKey(res);
  if (key === lastKey && !fromCache) {
    // Mismo contenido: solo refrescar el sello emitido por el servidor.
    if (res.status === 'ok') { const m = modelFrom(res); model.security = m.security; renderTicket(model); scheduleImage(model); }
    return;
  }
  lastKey = key;
  if (res.status === 'missing' || res.status === 'offline') {
    renderNotice(noticeModel(res.status, res.status === 'offline'
      ? 'Revisa tu conexión a internet e inténtalo de nuevo.'
      : 'Abre el enlace completo que recibiste por WhatsApp.'), retry);
    return;
  }
  const m = modelFrom(res);
  applyTheme(m.brand.theme);
  if (m.status !== 'ok') { renderNotice(m, retry); return; }
  model = m;
  renderTicket(m);
  scheduleImage(m);
}

function scheduleImage(m) {
  // Prioriza el primer pintado; la imagen se prepara justo después (sin bloquear la interacción).
  const run = () => buildImage(m);
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 600 }); else setTimeout(run, 50);
}

async function retry() {
  const btn = $('nRetry');
  btn.disabled = true;
  btn.textContent = 'Cargando…';
  lastKey = '';
  try { show(await loadTicket()); } finally { btn.disabled = false; btn.textContent = 'Reintentar'; }
}

function initUi() {
  initShare();
  viewer = initViewer();
  const openPoster = () => model && viewer.open(posterFile && poster && poster.url === model.brand.poster ? posterFile.displayUrl : model.brand.poster,
    'Premios', () => proxiedImage('poster'));
  $('posterBtn').addEventListener('click', openPoster);
  $('termsBtn').addEventListener('click', () => model && viewer.open(model.brand.terms, 'Términos y condiciones', () => proxiedImage('terms')));
  const sec = $('secDialog');
  closeOnBackdrop(sec);
  $('seal').addEventListener('click', () => openDialog(sec));
  document.addEventListener('bdg:rebuild', () => model && buildImage(model));
  startClock();
}

async function main() {
  initUi();
  // Pintado instantáneo si este enlace ya se abrió en la sesión; luego se actualiza con datos frescos.
  const prev = cached();
  if (prev) show(prev, { fromCache: true });
  const fresh = await loadTicket();
  if (prev && (fresh.status === 'error' || fresh.status === 'offline')) {
    const { toast } = await import('./view.js');
    toast('Sin conexión con el servidor · mostrando la última versión', 4000);
    return;
  }
  show(fresh);
}

main();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
