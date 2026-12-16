/**
 * Arranque síncrono (se ejecuta antes de CSS y módulos):
 *  1. Lanza la petición a la API de inmediato (gana ~100–300 ms frente a esperar los módulos).
 *  2. Aplica el tema guardado de la última visita para evitar parpadeo.
 *  3. Carga la tipografía sin bloquear el pintado.
 */
(function (w, d) {
  'use strict';
  var cfg = w.BDG_CONFIG || {};
  // Empresa de esta página (/BoletasFactupos/<cliente>/): la escribe el generador en <meta name="bdg-client">.
  var cm = d.querySelector('meta[name="bdg-client"]');
  var client = cm && /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(cm.content) ? cm.content : '';
  // b = varias boletas en un enlace corto (VendedoresGit): 3 caracteres por boleta + 8 de firma, hasta 500 boletas.
  var LINK_KEYS = ['t', 'b', 'k', 'code', 'fe', 'FE', 'exp', 'v', 'cd', 'CD', 'Cd', 'n', 'boleta', 'numeroDeBoleta'];
  var q = new URLSearchParams(location.search), p = new URLSearchParams(), has = false;
  for (var i = 0; i < LINK_KEYS.length; i++) {
    var v = q.get(LINK_KEYS[i]);
    if (v) { p.set(LINK_KEYS[i], v.slice(0, LINK_KEYS[i] === 'b' ? 1508 : 300)); has = true; }
  }
  var multi = !!(p.get('b') && !p.get('t') && !p.get('k') && !p.get('code'));
  w.__bdg = { query: has ? p.toString() : '', client: client, multi: multi };
  // Varias boletas: página sin animaciones continuas (fluida en cualquier celular); se marca antes de pintar.
  if (multi) d.documentElement.setAttribute('data-mode', 'multi');

  if (has && cfg.API_URL) {
    if (client) p.set('cliente', client);   // no 'c': Apps Script lo rechaza (400)
    p.set('api', '1');
    var url = cfg.API_URL + (cfg.API_URL.indexOf('?') > -1 ? '&' : '?') + p.toString();
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, cfg.API_TIMEOUT_MS || 20000) : 0;
    w.__bdg.url = url;
    w.__bdg.req = fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .finally(function () { clearTimeout(timer); });
    w.__bdg.req.catch(function () { /* lo gestiona main.js */ });
  }

  try {
    var th = localStorage.getItem('bdg.theme' + (client ? '.' + client : ''));
    if (th && /^[a-z]{3,12}$/.test(th)) d.documentElement.setAttribute('data-theme', th);
  } catch (e) { /* almacenamiento no disponible */ }

  var f = d.createElement('link');
  f.rel = 'stylesheet';
  f.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..900&display=swap';
  d.head.appendChild(f);
})(window, document);
