/**
 * Orquestación: datos → vista → imagen compartible.
 * Se comparte el talón de la boleta (arriba) + el afiche de Notificaciones!B2 a tamaño real; sin afiche, la boleta dibujada.
 * En vivo: pinta al instante la última versión guardada, la reemplaza con la del servidor y, mientras la
 * página está visible, vuelve a consultar cada ~20 s (y al regresar a la pestaña) resaltando lo que cambie.
 */
import { loadTicket, cached, proxiedImage, proxiedImageRaw, linkQuery } from './api.js';
import { toModel, noticeModel, canonicalUrl } from './model.js';
import { renderTicket, renderNotice, renderSeal, setSyncing, toast, startClock, initViewer, openDialog, closeOnBackdrop, setPosterOriginal, renderMultiSkeleton } from './view.js';
import { applyTheme, palette, themeFontReady } from './themes.js';
import { initShare, prepare } from './share.js';

const cfg = window.BDG_CONFIG || {};
const MULTI = !!(window.__bdg && window.__bdg.multi);   // enlace de varias boletas (?b=)
const $ = (id) => document.getElementById(id);
let model = null;
let viewer = null;
let images = null;      // { logo, hero } promesas, cargadas una sola vez por URL
let poster = null;      // { url, job } afiche original, descargado una sola vez por URL
let posterFile = null;  // afiche ya descargado (para el visor)
let lastKey = '';
let imageFresh = false;  // la imagen compartible ya se generó con datos del servidor (no de la copia guardada)

const LIVE_EVERY_MS = 20000;          // consulta en vivo mientras la página está visible
const LIVE_FOR_MS = 30 * 60 * 1000;   // deja de consultar tras 30 min sin volver a la pestaña
let liveTimer = 0, liveUntil = 0, liveBusy = false;

function modelFrom(res) {
  return toModel(res, { pageUrl: canonicalUrl(location.href, linkQuery()), shareTemplate: cfg.SHARE_TEXT || '', shareTemplateMulti: cfg.SHARE_TEXT_MULTI, plural: MULTI });
}

/** Clave de contenido (sin el sello, que cambia en cada apertura) para evitar repintados inútiles. */
const contentKey = (res) => JSON.stringify([res.status, res.brand, res.ticket || res.tickets, res.until]);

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

/** Talón con los datos de la boleta arriba (y sello si está cancelada) + afiche B2 a tamaño real debajo. */
function posterTicketJob(m) {
  const imgs = loadImages(m.brand);
  return Promise.all([
    loadPosterOnce(m.brand.poster), import('./ticket-stub.js'), imgs.logo,
    import('./ticket-image.js').then((t) => t.fontsReady()), themeFontReady(m.brand.theme)
  ]).then(([f, st, logo]) => st.buildPosterTicket(f, m, { logo, theme: m.brand.theme }));
}

/** Varias boletas: talón con todas (casillas pequeñas) + afiche B2 a tamaño real; sin afiche o si falla, solo el talón. */
function posterTicketsJob(m) {
  const imgs = loadImages(m.brand);
  const fonts = Promise.all([import('./ticket-image.js').then((t) => t.fontsReady()), themeFontReady(m.brand.theme)]);
  const build = (f) => Promise.all([import('./ticket-stub.js'), imgs.logo, fonts])
    .then(([st, logo]) => st.buildPosterTickets(f, m, { logo, theme: m.brand.theme }));
  return m.brand.poster ? loadPosterOnce(m.brand.poster).then(build).catch(() => build(null)) : build(null);
}

function buildImage(m) {
  if (m.kind === 'multi') {
    const job = posterTicketsJob(m);
    prepare(job, m);
    return job;
  }
  const job = m.brand.poster
    ? posterTicketJob(m)
      .catch(() => Promise.all([loadPosterOnce(m.brand.poster), import('./poster.js')])
        .then(([f, p]) => p.posterShareImage(f, m.share.basename)))
      .catch(() => ticketJob(m))
    : ticketJob(m);
  prepare(job, m);
  return job;
}

function show(res, { fromCache = false, live = false } = {}) {
  const key = contentKey(res);
  if (key === lastKey && !fromCache) {
    // Mismo contenido: solo el sello emitido por el servidor (sin repintar ni regenerar la imagen).
    if (res.status === 'ok' && model) {
      model.security = modelFrom(res).security;
      renderSeal(model);
      if (!imageFresh) { imageFresh = true; scheduleImage(model); }
    }
    return;
  }
  lastKey = key;
  if (res.status === 'missing' || res.status === 'offline') {
    renderNotice(noticeModel(res.status, res.status === 'offline'
      ? 'Revisa tu conexión a internet e inténtalo de nuevo.'
      : 'Abre el enlace completo que recibiste por WhatsApp.', MULTI), retry);
    return;
  }
  const m = modelFrom(res);
  applyTheme(m.brand.theme);
  if (m.status !== 'ok') { renderNotice(m, retry); return; }
  const before = live && document.documentElement.dataset.state === 'ok' ? model : null;
  model = m;
  renderTicket(m, before);
  imageFresh = !fromCache;
  scheduleImage(m);
  if (before) toast(m.kind === 'multi' ? 'Boletas actualizadas con los datos más recientes' : 'Boleta actualizada con los datos más recientes', 2600);
}

/* ---------- En vivo ---------- */

function scheduleLive() {
  clearTimeout(liveTimer);
  if (!liveUntil) liveUntil = Date.now() + LIVE_FOR_MS;
  const state = document.documentElement.dataset.state;
  if (document.hidden || Date.now() > liveUntil || state === 'invalid' || state === 'missing') return;
  liveTimer = setTimeout(refreshLive, LIVE_EVERY_MS + Math.random() * 4000);   // sin sincronizar a todos los visitantes
}

async function refreshLive() {
  if (liveBusy || document.hidden) return;
  liveBusy = true;
  clearTimeout(liveTimer);
  setSyncing(true, null);
  try {
    const res = await loadTicket();
    setSyncing(false);
    if (res.status !== 'error' && res.status !== 'offline' && res.status !== 'missing') show(res, { live: true });
  } catch { setSyncing(false); } finally {
    liveBusy = false;
    scheduleLive();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(liveTimer); return; }
  liveUntil = Date.now() + LIVE_FOR_MS;
  refreshLive();                                   // al volver a la pestaña: datos al día de inmediato
});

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
  if (MULTI) renderMultiSkeleton();   // mientras llegan los datos: casillas de espera, no el número grande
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
  if (prev) { show(prev, { fromCache: true }); if (model) setSyncing(true); }
  liveBusy = true;
  const fresh = await loadTicket();
  liveBusy = false;
  setSyncing(false);
  if (prev && (fresh.status === 'error' || fresh.status === 'offline')) {
    if (model) renderSeal(model);
    toast('Sin conexión con el servidor · mostrando la última versión', 4000);
  } else show(fresh, { live: !!prev });
  scheduleLive();
}

main();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url)).catch(() => {}));
}
