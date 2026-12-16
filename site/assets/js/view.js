/**
 * Pintado del DOM. Todo dato del libro entra con textContent (nunca innerHTML).
 */
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setText(id, v) { const el = $(id); if (el) el.textContent = v; }

function setImg(img, url, onFail) {
  if (!img) return;
  if (!url) { img.hidden = true; img.removeAttribute('src'); return; }
  img.onerror = () => { img.hidden = true; onFail && onFail(); };
  img.onload = () => { img.hidden = false; };
  if (img.getAttribute('src') !== url) img.src = url;
  else img.hidden = !img.complete || !img.naturalWidth;
}

/* Afiche: primero la URL del libro; en cuanto llega el archivo original, se muestra ese (más nítido). */
let posterOrig = null;   // { url, displayUrl, width, height }

function sizePoster(w, h) {
  const img = $('posterImg');
  if (!w || !h) return;
  img.width = w; img.height = h;                      // reserva el espacio exacto: sin saltos de diseño
  $('posterBtn').style.setProperty('--poster-ar', `${w} / ${h}`);
}

export function setPosterOriginal(url, f) {
  posterOrig = { url, displayUrl: f.displayUrl, width: f.width, height: f.height };
  const img = $('posterImg');
  // Llegó tarde y B2 ya cambió o quedó vacío: no es el afiche de la página (si B2 vuelve a él, renderPoster lo usa).
  if (img.dataset.src !== url) return;
  sizePoster(f.width, f.height);
  if (!$('ticket').hidden) { img.src = f.displayUrl; img.hidden = false; $('poster').hidden = false; }
}

function renderDigits(el, number) {
  el.textContent = '';
  for (const ch of number) {
    const s = document.createElement('span');
    s.className = 'dg';
    s.textContent = ch;
    el.appendChild(s);
  }
  el.setAttribute('aria-label', 'Número de boleta ' + number);
  el.dataset.len = String(number.length);
}

function renderBrand(b) {
  setText('company', b.company);
  setText('logoFb', b.initial);
  const box = $('logoBox');
  box.classList.toggle('has-img', !!b.logo);
  setImg($('logo'), b.logo, () => box.classList.remove('has-img'));
  const top = $('tkTop');
  top.classList.toggle('has-hero', !!b.hero);
  setImg($('hero'), b.hero, () => top.classList.remove('has-hero'));
}

/** Pinta la boleta (o varias, con ?b=). Con `prev` (actualización en vivo) resalta los datos que cambiaron. */
export function renderTicket(m, prev = null) {
  if (m.kind === 'multi') { renderMulti(m, prev && prev.kind === 'multi' ? prev : null); return; }
  root.dataset.state = 'ok';
  $('notice').hidden = true;
  const tk = $('ticket');
  tk.hidden = false;
  tk.removeAttribute('aria-busy');
  tk.dataset.pay = m.ticket.state;
  document.title = `Boleta ${m.ticket.number} · ${m.brand.company}`;
  setSingle(true);

  renderBrand(m.brand);
  const t = m.ticket;
  renderDigits($('number'), t.number);
  const chip = $('chip');
  chip.hidden = !t.chip;
  chip.textContent = t.chip;
  chip.dataset.state = t.state;

  setText('name', t.name);
  setText('phone', t.phone);
  setText('address', t.address);
  setText('paid', t.paidText);
  setText('dueLabel', t.state === 'paid' ? 'Estado' : 'Saldo pendiente');
  setText('due', t.state === 'paid' ? 'Cancelada' : t.dueText);
  $('dueTile').dataset.state = t.state;

  renderProgress(t.progress);
  renderPoster(m);

  renderSeal(m);
  if (prev && prev.ticket) flashChanges(prev.ticket, t);
  $('termsBtn').hidden = !m.brand.terms;
  renderShop(m.shop);
  $('actions').hidden = false;
  if (!reduceMotion) tk.classList.add('is-in');
}

function renderProgress(p) {
  const pg = $('progress');
  if (p) {
    pg.hidden = false;
    pg.setAttribute('aria-valuenow', String(p.pct));
    $('pgFill').style.transform = `scaleX(${p.pct / 100})`;
    setText('pgPct', `${p.pct} % pagado`);
    setText('pgDetail', p.complete ? 'Saldo $ 0' : `${moneyShort(p.paid)} de ${moneyShort(p.total)}`);
  } else pg.hidden = true;
}

/** Afiche B2 bajo la boleta: primero la URL del libro; en cuanto llega el archivo original, ese. */
export function renderPoster(m) {
  const poster = $('poster');
  if (m.brand.poster) {
    poster.hidden = false;
    const img = $('posterImg');
    img.dataset.src = m.brand.poster;
    const orig = posterOrig && posterOrig.url === m.brand.poster ? posterOrig : null;
    if (orig) sizePoster(orig.width, orig.height);
    setImg(img, orig ? orig.displayUrl : m.brand.poster, () => { if (!(posterOrig && posterOrig.url === m.brand.poster)) poster.hidden = true; });
  } else {
    poster.hidden = true;
    delete $('posterImg').dataset.src;   // B2 vacío: el original que siga descargándose ya no se muestra
  }
}

/* ---------- Varias boletas (?b=) ---------- */

/** Una boleta o varias: alterna el número grande y la cuadrícula, y los textos que cambian de singular a plural. */
function setSingle(single) {
  $('tkNum').hidden = !single;
  $('multi').hidden = single;
  $('ticket').classList.toggle('is-multi', !single);
  $('ticket').setAttribute('aria-label', single ? 'Boleta' : 'Boletas');
  setText('kicker', single ? 'Boleta oficial' : 'Boletas oficiales');
  setText('shareTitle', single ? 'Compartir boleta' : 'Compartir boletas');
  for (const id of ['phone', 'address']) $(id).closest('.fld').hidden = false;
  setText('nameLabel', 'Participante');
}

/** Tamaño de las casillas según cuántas son: grandes (2–4), medianas (5–12) o compactas (13 o más). */
const gridSize = (n) => (n <= 4 ? 'l' : n <= 12 ? 'm' : 's');

/** Mientras llegan los datos de un enlace ?b=: casillas de espera en lugar del número grande. */
export function renderMultiSkeleton() {
  setSingle(false);
  const box = $('multi'), grid = $('multiGrid');
  box.dataset.size = 'l';
  grid.textContent = '';
  for (let i = 0; i < 4; i++) {
    const li = document.createElement('li');
    li.className = 'mt mt-sk';
    for (const w of ['sk-w60', 'sk-w40']) { const sk = document.createElement('span'); sk.className = 'sk ' + w; li.appendChild(sk); }
    grid.appendChild(li);
  }
}

function multiCard(t, showName) {
  const li = document.createElement('li');
  const el = document.createElement(t.url ? 'a' : 'div');
  el.className = 'mt';
  el.dataset.state = t.state;
  el.dataset.num = t.number;
  const n = document.createElement('span');
  n.className = 'mt-n';
  renderDigits(n, t.number);
  const st = document.createElement('span');
  st.className = 'mt-s';
  st.textContent = t.state === 'paid' ? '✓ Pagada' : t.state === 'due' ? `Debe ${t.dueText}` : t.paid > 0 ? `Abonos ${t.paidText}` : 'Sin abonos';
  el.append(n, st);
  if (showName) {
    const p = document.createElement('span');
    p.className = 'mt-p';
    p.textContent = t.name;
    el.appendChild(p);
  }
  if (t.url) {
    el.href = t.url;
    el.setAttribute('aria-label', `Boleta ${t.number}: ${st.textContent}${showName ? ', ' + t.name : ''}. Abrir sola`);
    const go = document.createElement('span');
    go.className = 'mt-go';
    go.setAttribute('aria-hidden', 'true');
    go.textContent = '↗';
    el.appendChild(go);
  }
  li.appendChild(el);
  return li;
}

function renderMulti(m, prev) {
  root.dataset.state = 'ok';
  $('notice').hidden = true;
  const tk = $('ticket');
  tk.hidden = false;
  tk.removeAttribute('aria-busy');
  const t = m.totals;
  tk.dataset.pay = t.state;
  document.title = `${t.count} boletas · ${m.brand.company}`;
  setSingle(false);
  renderBrand(m.brand);

  const box = $('multi'), grid = $('multiGrid');
  box.dataset.size = gridSize(t.count);
  setText('multiLabel', `${t.count} ${t.count === 1 ? 'boleta' : 'boletas'}`);
  const frag = document.createDocumentFragment();
  for (const x of m.tickets) frag.appendChild(multiCard(x, !m.holder));
  grid.textContent = '';
  grid.appendChild(frag);
  $('multiHint').hidden = !m.tickets.some((x) => x.url);
  const chip = $('multiChip');
  const summary = t.state === 'paid' ? (t.count === 2 ? '✓ Las dos pagadas' : '✓ Todas pagadas')
    : t.dueCount ? `${t.dueCount} con saldo${t.paidCount ? ` · ${t.paidCount} ${t.paidCount === 1 ? 'pagada' : 'pagadas'}` : ''}` : '';
  chip.hidden = !summary;
  chip.textContent = summary;
  chip.dataset.state = t.state;

  const h = m.holder;
  setText('nameLabel', h ? 'Participante' : 'Participantes');
  setText('name', h ? h.name : 'Varios · cada boleta muestra el suyo');
  setText('phone', h ? h.phone : '');
  setText('address', h ? h.address : '');
  for (const id of ['phone', 'address']) $(id).closest('.fld').hidden = !h;
  setText('paid', t.paidText);
  setText('dueLabel', t.state === 'paid' ? 'Estado' : 'Saldo pendiente');
  setText('due', t.state === 'paid' ? (t.count === 2 ? 'Las dos canceladas' : 'Canceladas') : t.dueText);
  $('dueTile').dataset.state = t.state;
  renderProgress(t.progress);
  renderPoster(m);

  renderSeal(m);
  if (prev) flashMulti(prev, m);
  $('termsBtn').hidden = !m.brand.terms;
  renderShop(m.shop);
  $('actions').hidden = false;
  if (!reduceMotion) tk.classList.add('is-in');
}

/** En vivo: resalta los totales y las casillas de las boletas que cambiaron. */
function flashMulti(a, b) {
  const was = new Map(a.tickets.map((x) => [x.number, x.state + x.dueText + x.paidText]));
  const flash = (el) => { el.classList.remove('is-updated'); void el.offsetWidth; el.classList.add('is-updated'); };
  for (const x of b.tickets) {
    if (was.get(x.number) === x.state + x.dueText + x.paidText) continue;
    const el = $('multiGrid').querySelector(`[data-num="${x.number}"]`);
    if (el) flash(el);
  }
  if (a.totals.paidText !== b.totals.paidText) flash($('paid'));
  if (a.totals.state + a.totals.dueText !== b.totals.state + b.totals.dueText) flash($('due'));
}

/** Botón "Elige más números" → página del vendedor (B10 = Si) o enlace de Notificaciones!AY2 (vacío = sin botón). */
function renderShop(url) {
  const a = $('shop');
  a.hidden = !url;
  if (url) a.href = url; else a.removeAttribute('href');
}

/** Sello de autenticidad (cambia en cada respuesta del servidor; no requiere repintar la boleta). */
export function renderSeal(m) {
  $('seal').disabled = !m.security.verified;
  setText('sealTitle', m.security.verified ? 'Original · enlace verificado' : 'Sin verificación');
  if (!root.classList.contains('is-syncing-label')) setText('sealSub', m.security.fingerprint ? 'Huella ' + m.security.fingerprint.slice(0, 9) : '');
  setText('sNum', m.kind === 'multi' ? `${m.totals.count} boletas` : m.ticket.number);
  setText('sFp', m.security.fingerprint || '----');
  setText('sIssued', m.security.issuedAt || '----');
  setText('sNonce', m.security.nonce || '----');
  setText('sUntil', m.until || 'Sin vencimiento');
}

/** Indicador "actualizando": punto del reloj en ámbar y texto bajo el sello mientras llegan datos frescos. */
export function setSyncing(on, label = 'Actualizando datos en vivo…') {
  root.classList.toggle('is-syncing', on);
  root.classList.toggle('is-syncing-label', on && !!label);
  if (on && label) setText('sealSub', label);
}

function flashChanges(a, b) {
  const pairs = [['name', a.name, b.name], ['phone', a.phone, b.phone], ['address', a.address, b.address],
    ['paid', a.paidText, b.paidText], ['due', a.state + a.dueText, b.state + b.dueText], ['number', a.number, b.number]];
  for (const [id, x, y] of pairs) {
    if (x === y) continue;
    const el = $(id);
    el.classList.remove('is-updated');
    void el.offsetWidth;                       // reinicia la animación
    el.classList.add('is-updated');
  }
}

const moneyShort = (n) => '$ ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function renderNotice(m, onRetry) {
  root.dataset.state = m.status;
  $('ticket').hidden = true;
  $('poster').hidden = true;
  $('actions').hidden = true;
  renderShop(m.status === 'expired' || m.status === 'paused' ? m.brand.shop : '');   // vencida: invitar a una nueva
  const n = $('notice');
  n.hidden = false;
  n.setAttribute('role', m.status === 'revoked' || m.status === 'invalid' ? 'alert' : 'status');
  setText('nCompany', m.brand.company === 'RIFAS' && !m.brand.logo ? '' : m.brand.company);
  setText('nTitle', m.notice.title);
  setText('nMsg', m.notice.message);
  setText('nIco', m.notice.icon);
  setImg($('nLogo'), m.brand.logo);
  const dates = $('nDates');
  dates.textContent = '';
  const rows = [];
  if (m.today) rows.push(['Hoy', m.today]);
  if (m.until) rows.push([m.status === 'expired' ? 'Venció' : 'Activo hasta', m.until]);
  for (const [k, v] of rows) {
    const d = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    d.append(dt, dd); dates.appendChild(d);
  }
  dates.hidden = !rows.length;
  const retry = $('nRetry');
  retry.hidden = !(onRetry && (m.status === 'error' || m.status === 'offline'));
  retry.onclick = onRetry || null;
  document.title = m.notice.title;
}

/* ---------- Reloj vivo del sello (hora de Bogotá) ---------- */
let clockTimer = 0;
const fmt = (() => {
  try { return new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); }
  catch { return null; }
})();
function tick() {
  const s = fmt ? fmt.format(new Date()) : new Date().toTimeString().slice(0, 8);
  setText('clock', s); setText('sClock', s);
}
export function startClock() {
  tick(); clearInterval(clockTimer); clockTimer = setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => {
    clearInterval(clockTimer);
    if (!document.hidden) { tick(); clockTimer = setInterval(tick, 1000); }
  });
}

/* ---------- Diálogos ---------- */
export function openDialog(d) {
  if (d.open) return;
  d.showModal();
  root.classList.add('lock');
  d.addEventListener('close', () => root.classList.remove('lock'), { once: true });
}
/** Cierra al tocar el fondo del <dialog>. */
export function closeOnBackdrop(d) {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
}

/* ---------- Visor con zoom (pellizco, doble toque, rueda) ---------- */
export function initViewer() {
  const v = $('viewer'), body = $('viewerBody'), img = $('viewerImg');
  let scale = 1, startDist = 0, startScale = 1, lastTap = 0;
  const pts = new Map();
  function apply(next, cx, cy) {
    next = Math.max(1, Math.min(4, next));
    const r = body.getBoundingClientRect();
    const px = cx === undefined ? r.width / 2 : cx - r.left, py = cy === undefined ? r.height / 2 : cy - r.top;
    const ix = (body.scrollLeft + px) / scale, iy = (body.scrollTop + py) / scale;
    scale = next;
    img.style.width = Math.round(body.clientWidth * scale) + 'px';
    body.scrollLeft = ix * scale - px; body.scrollTop = iy * scale - py;
    body.classList.toggle('is-zoomed', scale > 1.01);
  }
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  body.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { startDist = dist(); startScale = scale; }
  });
  body.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && startDist) {
      const [a, b] = [...pts.values()];
      apply(startScale * dist() / startDist, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) startDist = 0; };
  body.addEventListener('pointerup', up); body.addEventListener('pointercancel', up);
  img.addEventListener('click', (e) => {
    const now = Date.now();
    if (now - lastTap < 320) { apply(scale > 1.01 ? 1 : 2.5, e.clientX, e.clientY); lastTap = 0; } else lastTap = now;
  });
  body.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); apply(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); } }, { passive: false });
  $('viewerClose').addEventListener('click', () => v.close());
  closeOnBackdrop(v);
  v.addEventListener('close', () => { scale = 1; img.style.width = ''; body.classList.remove('is-zoomed'); });
  return {
    /** fallback(): promesa con data URL (proxy del servidor) si la imagen no carga directo, como el original. */
    open(url, title, fallback) {
      setText('viewerTitle', title);
      img.alt = title;
      img.onerror = !fallback ? null : () => {
        img.onerror = null;
        fallback().then((dataUrl) => { img.src = dataUrl; })
          .catch(() => toast('No se pudo cargar la imagen. Intenta de nuevo en unos minutos.', 4000));
      };
      if (img.getAttribute('src') !== url) img.src = url;
      openDialog(v);
    }
  };
}

/* ---------- Aviso breve ---------- */
let toastTimer = 0;
export function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  requestAnimationFrame(() => t.classList.add('is-on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('is-on'); setTimeout(() => { t.hidden = true; }, 250); }, ms);
}
