/**
 * Orquestación: datos → vista → imagen compartible.
 * Se comparte el talón con los datos del cliente + el afiche de Notificaciones!B2 a tamaño real; sin afiche (o si no
 * se pudo descargar ni reintentando), la boleta dibujada. Nunca el afiche solo: la imagen siempre lleva los datos.
 * En vivo: pinta al instante la última versión guardada, la reemplaza con la del servidor y, mientras la página está
 * visible, vuelve a consultar cada ~20 s (y al regresar a la pestaña) resaltando lo que cambie.
 * Compartir solo con datos confirmados por el servidor (share.js → setGate): la copia guardada se muestra, pero no
 * se comparte; la imagen se genera con los datos frescos.
 */
import { loadTicket, cached, proxiedImage, proxiedImageRaw, linkQuery } from './api.js';
import { toModel, noticeModel, canonicalUrl } from './model.js';
import { renderTicket, renderNotice, renderSeal, setSyncing, toast, startClock, initViewer, openDialog, closeOnBackdrop, setPosterOriginal, renderMultiSkeleton } from './view.js';
import { applyTheme, palette, themeFontReady } from './themes.js';
import { initShare, prepare, upgrade, setGate, withFallback } from './share.js';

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
const FRESH_MS = 45000;               // se comparte solo lo confirmado por el servidor hace menos de 45 s
const RECHECK_MS = 8000;              // al volver a la página tras más de 8 s, se reconfirma antes de compartir
const BUDGET_MS = 4000;               // con los datos ya aquí, lo que el botón espera al afiche: si tarda más (red móvil
                                      // débil, primera visita), se comparte ya la boleta y la del afiche la reemplaza al llegar
let liveTimer = 0, liveUntil = 0, liveBusy = false;
let verifiedAt = 0;                   // última confirmación del servidor de lo que está en pantalla

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** `p` si llega en `ms`; si no (o si falla), null. */
const soon = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), wait(ms).then(() => null)]);
const idle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 600 }) : setTimeout(fn, 50));
const isFresh = () => verifiedAt > 0 && Date.now() - verifiedAt < FRESH_MS;

function confirmed() { verifiedAt = Date.now(); setGate('ok'); }

function modelFrom(res) {
  return toModel(res, { pageUrl: canonicalUrl(location.href, linkQuery()), shareTemplate: cfg.SHARE_TEXT || '', shareTemplateMulti: cfg.SHARE_TEXT_MULTI, plural: MULTI });
}

/** Clave de contenido (sin el sello, que cambia en cada apertura) para evitar repintados inútiles. */
const contentKey = (res) => JSON.stringify([res.status, res.brand, res.ticket || res.tickets, res.until]);

/** Texto que irá en la imagen (sus letras se cargan antes de dibujar: nombres con tildes, ñ, etc.). */
const imageText = (m) => (m.kind === 'multi' ? [m.brand.company, m.holder && m.holder.name] : [m.brand.company, m.ticket.name, m.ticket.address]).filter(Boolean).join(' ');

/**
 * Logo o encabezado para el canvas. Como el afiche, con copia local (poster.js): en la siguiente visita no se vuelven
 * a bajar (un logo puede pesar ~2 MB por el proxy). Nunca falla: null si no hay forma de tenerlo.
 */
function canvasImage(url, name) {
  const legacy = () => import('./ticket-image.js').then((t) => t.loadCanvasImage(url, name, proxiedImage));
  if (!url) return Promise.resolve(null);
  if (/^data:/i.test(url)) return legacy();
  return import('./poster.js').then((p) => p.loadPoster(url, proxiedImageRaw, name)).then((f) => f.im)
    .catch(legacy).catch(() => null);   // p. ej. SVG: lo carga el método de siempre
}

function loadImages(brand) {
  const key = brand.logo + '|' + brand.hero;
  if (images && images.key === key) return images;
  let hero = null;   // solo la boleta dibujada (sin afiche) usa el encabezado: no se descarga si no hace falta
  images = { key, logo: canvasImage(brand.logo, 'logo'), get hero() { return hero || (hero = canvasImage(brand.hero, 'hero')); }, heroIfStarted: () => hero };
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

const fontsFor = (m) => Promise.all([import('./ticket-image.js').then((t) => t.fontsReady(undefined, imageText(m))), themeFontReady(m.brand.theme)]);

function ticketJob(m) {
  const imgs = loadImages(m.brand);
  return (async () => {
    const t = await import('./ticket-image.js');
    const [logo, hero] = await Promise.all([imgs.logo, imgs.hero, t.fontsReady(undefined, imageText(m))]);
    return t.buildTicketImage(m, palette(m.brand.theme), { ...(cfg.IMAGE || {}), images: { logo, hero } });
  })();
}

/** Talón con los datos de la boleta (y sello si está cancelada) + afiche B2 a tamaño real. */
function posterTicketJob(m) {
  const imgs = loadImages(m.brand);
  return Promise.all([loadPosterOnce(m.brand.poster), import('./ticket-stub.js'), imgs.logo, fontsFor(m)])
    .then(([f, st, logo]) => st.buildPosterTicket(f, m, { logo, theme: m.brand.theme }));
}

/** Varias boletas: talón con todas (casillas pequeñas) + afiche B2 a tamaño real; sin afiche o si falla, solo el talón. */
function posterTicketsJob(m) {
  const imgs = loadImages(m.brand);
  const fonts = fontsFor(m);
  const build = (f) => Promise.all([import('./ticket-stub.js'), imgs.logo, fonts])
    .then(([st, logo]) => st.buildPosterTickets(f, m, { logo, theme: m.brand.theme }));
  if (!m.brand.poster) return build(null);
  const url = m.brand.poster;
  return loadPosterOnce(url).catch(() => wait(700).then(() => loadPosterOnce(url)))   // red móvil: un reintento
    .then(build).catch(() => build(null));
}

function buildImage(m) {
  if (m.kind === 'multi') return posterTicketsJob(m);
  if (!m.brand.poster) return ticketJob(m);
  // Si falla (p. ej. la red cortó la descarga del afiche): un reintento; si vuelve a fallar, la boleta dibujada.
  return withFallback(() => posterTicketJob(m), () => ticketJob(m));
}

/**
 * Imagen compartible YA, sin esperar descargas: la boleta dibujada (o el talón de varias boletas sin afiche) con
 * todos los datos, pago y sello; logo y encabezado solo si ya llegaron.
 */
function quickJob(m) {
  const imgs = loadImages(m.brand);
  return (async () => {
    if (m.kind === 'multi') {
      const [st, logo] = await Promise.all([import('./ticket-stub.js'), soon(imgs.logo, 300), soon(fontsFor(m), 300)]);
      return st.buildPosterTickets(null, m, { logo, theme: m.brand.theme });
    }
    const t = await import('./ticket-image.js');
    const [logo, hero] = await Promise.all([soon(imgs.logo, 300), soon(imgs.heroIfStarted(), 300), soon(t.fontsReady(undefined, imageText(m)), 300)]);
    return t.buildTicketImage(m, palette(m.brand.theme), { ...(cfg.IMAGE || {}), images: { logo, hero } });
  })();
}

/**
 * La imagen se prepara justo después del pintado (sin bloquear la interacción), pero prepare() va YA: desde este
 * momento la imagen anterior (datos viejos) no se puede compartir aunque la nueva tarde.
 * El botón espera la imagen completa (con afiche) como mucho BUDGET_MS; si tarda más, se comparte ya la boleta con
 * sus datos y la completa la reemplaza en cuanto llega (share.js → upgrade), sin volver a bloquear el botón.
 */
function scheduleImage(m) {
  const job = new Promise((r) => idle(r)).then(() => {
    const best = buildImage(m);
    return soon(best, BUDGET_MS).then((img) => {
      if (img) return img;
      best.then((full) => job.then(() => upgrade(full, m), () => upgrade(full, m)), () => {});
      return quickJob(m);
    });
  });
  prepare(job, m);
}

/** Copia guardada en pantalla: se adelantan descargas y fuentes (la imagen saldrá enseguida con los datos frescos). */
function warmImage(m) {
  idle(() => {
    const imgs = loadImages(m.brand);
    imgs.logo.catch(() => {});
    if (m.brand.poster) loadPosterOnce(m.brand.poster).catch(() => {});
    import('./ticket-stub.js').catch(() => {});
    fontsFor(m).catch(() => {});
  });
}

function show(res, { fromCache = false, live = false } = {}) {
  const key = contentKey(res);
  if (key === lastKey && !fromCache) {
    // Mismo contenido: solo el sello emitido por el servidor (sin repintar ni regenerar la imagen).
    if (res.status === 'ok' && model) {
      model.security = modelFrom(res).security;
      renderSeal(model);
      if (!imageFresh) { imageFresh = true; scheduleImage(model); }
      confirmed();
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
  if (fromCache) { imageFresh = false; setGate('sync'); warmImage(m); }
  else { imageFresh = true; scheduleImage(m); confirmed(); }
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
  let answered = false;
  try {
    const res = await loadTicket();
    if (res.status !== 'error' && res.status !== 'offline' && res.status !== 'missing') { answered = true; setSyncing(false); show(res, { live: true }); }
  } catch { /* sin red */ } finally {
    setSyncing(false);
    liveBusy = false;
    // Sin respuesta: se puede compartir solo si lo último confirmado es reciente; si no, el botón reintenta.
    if (!answered && model) setGate(isFresh() ? 'ok' : 'stale');
    scheduleLive();
  }
}

/** Reconfirmar ya (botón «Reintentar» o datos viejos al tocar «Compartir»). */
function refreshNow() {
  if (!model) return;
  setGate('sync');
  liveUntil = Date.now() + LIVE_FOR_MS;
  refreshLive();
}

function onVisible() {
  liveUntil = Date.now() + LIVE_FOR_MS;
  // De vuelta a la página (p. ej. tras registrar un abono): no se comparte hasta confirmar los datos.
  if (model && document.documentElement.dataset.state === 'ok' && Date.now() - verifiedAt > RECHECK_MS) setGate('sync');
  refreshLive();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(liveTimer); return; }
  onVisible();
});
addEventListener('pageshow', (e) => { if (e.persisted) onVisible(); });   // vuelta atrás desde la caché del navegador
addEventListener('online', () => { if (model) refreshLive(); });           // volvió la conexión

async function retry() {
  const btn = $('nRetry');
  btn.disabled = true;
  btn.textContent = 'Cargando…';
  lastKey = '';
  try { show(await loadTicket()); } finally { btn.disabled = false; btn.textContent = 'Reintentar'; }
}

function initUi() {
  if (MULTI) renderMultiSkeleton();   // mientras llegan los datos: casillas de espera, no el número grande
  initShare({ isFresh, refresh: refreshNow, rebuild: () => model && scheduleImage(model) });
  viewer = initViewer();
  const openPoster = () => model && viewer.open(posterFile && poster && poster.url === model.brand.poster ? posterFile.displayUrl : model.brand.poster,
    'Premios', () => proxiedImage('poster'));
  $('posterBtn').addEventListener('click', openPoster);
  $('termsBtn').addEventListener('click', () => model && viewer.open(model.brand.terms, 'Términos y condiciones', () => proxiedImage('terms')));
  const sec = $('secDialog');
  closeOnBackdrop(sec);
  $('seal').addEventListener('click', () => openDialog(sec));
  startClock();
}

async function main() {
  initUi();
  // Mientras responde el servidor se traen los módulos de la imagen (sin retrasar el primer pintado):
  // la imagen sale apenas llegan los datos, también en la primera visita.
  idle(() => { import('./ticket-stub.js').catch(() => {}); import('./vendor/qrcode.js').catch(() => {}); });
  // Pintado instantáneo si este enlace ya se abrió en este dispositivo; luego se actualiza con datos frescos.
  const prev = cached();
  if (prev) { show(prev, { fromCache: true }); if (model) setSyncing(true); }
  liveBusy = true;
  const fresh = await loadTicket();
  liveBusy = false;
  setSyncing(false);
  if (prev && model && (fresh.status === 'error' || fresh.status === 'offline')) {
    renderSeal(model);
    setGate('stale');   // la copia guardada se ve, pero no se comparte sin confirmarla
    toast('Sin conexión con el servidor · mostrando la última versión', 4000);
  } else show(fresh, { live: !!prev });
  scheduleLive();
}

main();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url)).catch(() => {}));
}
