/**
 * Arranque síncrono (se ejecuta antes de CSS y módulos):
 *  1. Lanza la petición a la API de inmediato (gana ~100–300 ms frente a esperar los módulos).
 *  2. Aplica el tema guardado de la última visita para evitar parpadeo.
 *  3. Carga la tipografía sin bloquear el pintado.
 */
(function (w, d) {
  'use strict';
  var cfg = w.BDG_CONFIG || {};
  var LINK_KEYS = ['t', 'k', 'code', 'fe', 'FE', 'exp', 'v', 'cd', 'CD', 'Cd', 'n', 'boleta', 'numeroDeBoleta'];
  var q = new URLSearchParams(location.search), p = new URLSearchParams(), has = false;
  for (var i = 0; i < LINK_KEYS.length; i++) {
    var v = q.get(LINK_KEYS[i]);
    if (v) { p.set(LINK_KEYS[i], v.slice(0, 300)); has = true; }
  }
  w.__bdg = { query: has ? p.toString() : '' };

  if (has && cfg.API_URL) {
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
    var th = localStorage.getItem('bdg.theme');
    if (th && /^[a-z]{3,12}$/.test(th)) d.documentElement.setAttribute('data-theme', th);
  } catch (e) { /* almacenamiento no disponible */ }

  var f = d.createElement('link');
  f.rel = 'stylesheet';
  f.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..900&display=swap';
  d.head.appendChild(f);
})(window, document);
