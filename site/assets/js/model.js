/**
 * Modelo puro: respuesta de la API → datos listos para pintar (DOM y canvas).
 * Sin DOM, sin red: probado en tests/model.test.mjs.
 */

export const clean = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** Solo http(s) o data:image (una imagen nunca ejecuta código). httpsOnly para enlaces abribles. */
export function safeUrl(v, httpsOnly = false) {
  const s = clean(v);
  if (httpsOnly) return /^https:\/\//i.test(s) ? s : '';
  return /^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif)[;,])/i.test(s) ? s : '';
}

/** "$ 25.000" con espacio irrompible (es-CO). */
export function money(n) {
  return '$ ' + Math.round(Number(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "2026-12-31" → "31/12/2026" */
export function isoToText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Progreso: total = abonos + saldo. Sin saldo numérico no hay barra (no se inventa el total). */
export function progressOf(paid, due) {
  if (due === null || due === undefined || due < 0) return null;
  const p = paid > 0 ? paid : 0;
  if (due === 0) return { pct: 100, paid: p, total: p, complete: true };
  const total = p + due;
  return { pct: Math.floor((p / total) * 100), paid: p, total, complete: false };
}

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

export function buildTicket(t = {}) {
  const paid = num(t.paid), due = num(t.due);
  const number = /^\d{1,6}$/.test(clean(t.number)) ? clean(t.number) : '----';
  // Semántica original: saldo exactamente 0 → CANCELADO.
  const state = due === 0 ? 'paid' : due > 0 ? 'due' : 'none';
  const paidText = paid > 0 ? money(paid) : 'Sin abonos';
  const dueText = due > 0 ? money(due) : due === 0 ? money(0) : '—';
  const chip = state === 'paid' ? '✓ Cancelada · Pagada' : state === 'due' ? `Debe ${dueText}` : paid > 0 ? `Abonos ${paidText}` : '';
  const progress = progressOf(paid, due);
  return {
    number,
    found: t.found === true,
    name: clean(t.name) || 'Sin datos',
    phone: clean(t.phone) || 'Sin datos',
    address: clean(t.address) || 'Sin datos',
    paid, due, state, paidText, dueText, chip, progress,
    statusText: state === 'paid' ? 'Pagada en su totalidad' : state === 'due' ? `Saldo pendiente ${dueText}` : ''
  };
}

export function buildBrand(b = {}) {
  const company = clean(b.company) || 'RIFAS';
  return {
    company,
    initial: (company.replace(/[^A-Za-zÁÉÍÓÚÑ0-9]/g, '').charAt(0) || 'R').toUpperCase(),
    logo: safeUrl(b.logo), hero: safeUrl(b.hero), poster: safeUrl(b.poster), terms: safeUrl(b.terms, true),
    theme: /^[a-z]{3,12}$/.test(clean(b.theme)) ? clean(b.theme) : 'neon',
    stubPos: clean(b.stubPos) === 'bottom' ? 'bottom' : 'top',   // C7: talón del cliente debajo o encima del afiche
    shop: safeUrl(b.shop, true)          // AY2: página para elegir más números (solo https)
  };
}

const NOTICES = {
  expired: { title: 'Boleta vencida', icon: '⌛' },
  paused: { title: 'Servicio en pausa', icon: '⏸' },
  invalid: { title: 'Enlace no válido', icon: '!' },
  revoked: { title: 'Boleta no válida', icon: '⛔' },
  error: { title: 'No pudimos cargar la boleta', icon: '↻' },
  offline: { title: 'Sin conexión', icon: '↻' },
  missing: { title: 'Falta el enlace de la boleta', icon: '?' }
};
/** Enlace de varias boletas (?b=): los mismos avisos en plural. */
const NOTICES_MULTI = {
  revoked: { title: 'Boletas no válidas', icon: '⛔' },
  error: { title: 'No pudimos cargar las boletas', icon: '↻' },
  missing: { title: 'Falta el enlace de las boletas', icon: '?' }
};

/** Mensaje al compartir varias boletas si config.js no trae SHARE_TEXT_MULTI (mismas reglas que SHARE_TEXT). */
export const SHARE_TEXT_MULTI = [
  '🎟️ *{cantidad} boletas* · {empresa}',
  '🔢 N.º {numeros}',
  '👤 {nombre}',
  '{estado}',
  '',
  'Puedes comprobar que son originales en este enlace:',
  '{enlace}',
  '',
  '¡Gracias por participar y mucha suerte! 🍀'
].join('\n');

const securityOf = (s = {}) => ({
  verified: s.verified === true,
  fingerprint: clean(s.fingerprint),
  issuedAt: clean(s.issuedAt),
  nonce: clean(s.nonce),
  issuedEpoch: num(s.issuedEpoch)
});

/** Respuesta completa → modelo de vista (una boleta, o varias con ?b=: kind 'multi'). plural: el enlace es de varias
 *  boletas (los avisos van en plural aunque la respuesta no lo diga, p. ej. un error del servidor). */
export function toModel(res, { pageUrl = '', shareTemplate = '', shareTemplateMulti = SHARE_TEXT_MULTI, plural = false } = {}) {
  res = res || {};
  const brand = buildBrand(res.brand);
  const status = ['ok', 'expired', 'paused', 'invalid', 'revoked', 'error'].includes(res.status) ? res.status : 'error';
  const multi = res.multi === true;
  const base = { status, brand, until: isoToText(res.until), today: isoToText(res.today) };
  if (status !== 'ok') {
    const n = ((multi || plural) && NOTICES_MULTI[status]) || NOTICES[status];
    return { ...base, multi, notice: { ...n, message: clean(res.message) || (status === 'error' ? 'Intenta de nuevo en unos segundos.' : '') } };
  }
  if (multi) return multiModel(res, base, { pageUrl, template: shareTemplateMulti || SHARE_TEXT_MULTI });
  const ticket = buildTicket(res.ticket);
  const security = securityOf(res.security);
  const template = shareTemplate;   // siempre automático (config.js SHARE_TEXT)
  // B10 = Si: «Elige más números» abre la página del vendedor de esta boleta (si no, AY2).
  const shop = safeUrl(res.ticket && res.ticket.shop, true) || brand.shop;
  return {
    ...base, ticket, security, shop,
    share: {
      title: `Boleta ${ticket.number} · ${brand.company}`,
      basename: `Boleta-${ticket.number}-${slug(brand.company)}`,
      filename: `Boleta-${ticket.number}-${slug(brand.company)}.jpg`,
      text: fillTemplate(template, {
        numero: ticket.number, nombre: ticket.found ? ticket.name : '', empresa: brand.company,
        abonos: ticket.paid > 0 ? ticket.paidText : '', saldo: ticket.due > 0 ? ticket.dueText : '',
        // Solo si debe algo: pagada o sin saldo numérico → la línea desaparece del mensaje.
        estado: ticket.state === 'due' ? `💳 *Saldo pendiente:* ${ticket.dueText}` : '',
        vence: base.until, enlace: pageUrl
      }),
      url: pageUrl
    }
  };
}

/* ---------- Varias boletas (?b=) ---------- */

const SAME = (list, f) => list.length > 0 && list.every((x) => f(x) === f(list[0]));

/**
 * Totales del enlace: abonos, saldo y valor (abonos + saldo) sumados. Sin saldo numérico en alguna boleta no se
 * inventa el total (igual que progressOf). `each` = valor de cada boleta si todas valen lo mismo (pastilla «3 × $ …»).
 */
export function totalsOf(tickets) {
  const count = tickets.length;
  const paid = tickets.reduce((s, t) => s + (t.paid > 0 ? t.paid : 0), 0);
  const known = count > 0 && tickets.every((t) => t.due !== null && t.due >= 0);
  const due = tickets.reduce((s, t) => s + (t.due > 0 ? t.due : 0), 0);
  const paidCount = tickets.filter((t) => t.state === 'paid').length;
  const dueCount = tickets.filter((t) => t.state === 'due').length;
  const state = count && paidCount === count ? 'paid' : dueCount ? 'due' : 'none';
  const total = known ? paid + due : null;
  const each = known && SAME(tickets, (t) => (t.paid > 0 ? t.paid : 0) + t.due) ? total / count : null;
  return {
    count, paid, due: known || dueCount ? due : null, total, each, state, paidCount, dueCount,
    paidText: paid > 0 ? money(paid) : 'Sin abonos',
    dueText: state === 'paid' ? money(0) : dueCount ? money(due) : '—',
    totalText: total !== null && total > 0 ? money(total) : '',
    progress: known ? progressOf(paid, due) : null
  };
}

/** "0011 · 0020 · 0026" (como mucho `max`, luego «… y N más»). */
export function numbersText(tickets, max = 30) {
  const list = tickets.slice(0, max).map((t) => t.number).join(' · ');
  return tickets.length > max ? `${list} … y ${tickets.length - max} más` : list;
}

function multiModel(res, base, { pageUrl, template }) {
  const { brand } = base;
  const raw = Array.isArray(res.tickets) ? res.tickets : [];
  const pageBase = clean(pageUrl).split(/[?#]/)[0];
  const tickets = raw.map((r) => {
    const t = buildTicket(r);
    const token = /^[A-Za-z0-9_-]{20,40}$/.test(clean(r && r.token)) ? clean(r.token) : '';
    return {
      ...t,
      code: /^[A-Z0-9]{4,12}$/.test(clean(r && r.code)) ? clean(r.code) : '',
      url: token && pageBase ? `${pageBase}?t=${token}` : ''   // la boleta sola (como hoy): abrir, verificar o compartir
    };
  });
  // Mismo participante en todas → una sola ficha; si no, cada boleta muestra su nombre.
  const holder = tickets.length && tickets.every((t) => t.found) && SAME(raw, (r) => [clean(r.name), clean(r.phone), clean(r.address)].join('|'))
    ? { name: tickets[0].name, phone: tickets[0].phone, address: tickets[0].address } : null;
  const totals = totalsOf(tickets);
  const count = tickets.length;
  const word = count === 1 ? 'boleta' : 'boletas';
  return {
    ...base, kind: 'multi', multi: true, tickets, holder, totals,
    security: securityOf(res.security),
    shop: safeUrl(res.shop, true) || brand.shop,
    share: {
      title: `${count} ${word} · ${brand.company}`,
      basename: `Boletas-${count}-${slug(brand.company)}`,
      filename: `Boletas-${count}-${slug(brand.company)}.jpg`,
      label: 'Compartir boletas',
      text: fillTemplate(template, {
        cantidad: String(count), numeros: numbersText(tickets), nombre: holder ? holder.name : '', empresa: brand.company,
        abonos: totals.paid > 0 ? totals.paidText : '', saldo: totals.dueCount ? totals.dueText : '',
        estado: totals.dueCount ? `💳 *Saldo pendiente:* ${totals.dueText}` : '',
        vence: '', enlace: pageUrl
      }),
      url: pageUrl
    }
  };
}

/** Celular para la imagen compartida de varias boletas: solo los 4 últimos dígitos («•••• 8508»). */
export function maskPhone(v) {
  const d = clean(v).replace(/\D/g, '');
  return d.length >= 7 ? '•••• ' + d.slice(-4) : clean(v);
}

/**
 * Datos del talón de VARIAS boletas (imagen compartida, sin DOM). Cada boleta: número, código corto, estado y su
 * enlace propio (?t=, para su QR). stamp = sello CANCELADO cuando todas tienen saldo exactamente 0.
 */
export function multiStubData(m) {
  const t = m.totals, h = m.holder, s = m.security || {};
  return {
    company: m.brand.company,
    count: t.count,
    holder: h ? { participant: h.name, address: h.address, phone: maskPhone(h.phone) } : null,
    tickets: m.tickets.map((x) => ({
      number: x.number, code: x.code, url: x.url, state: x.state, name: x.name,
      status: x.state === 'paid' ? 'PAGADA' : x.state === 'due' ? `DEBE ${x.dueText}` : x.paid > 0 ? `ABONOS ${x.paidText}` : ''
    })),
    total: t.totalText ? { label: 'VALOR TOTAL', value: t.totalText, tone: 'ink', pill: t.each ? `${t.count} × ${money(t.each)}` : '' }
      : { label: 'ABONOS', value: t.paidText, tone: t.paid > 0 ? 'ok' : 'muted', pill: '' },
    due: {
      label: 'SALDO PENDIENTE', value: t.dueText,
      tone: t.state === 'paid' ? 'ok' : t.dueCount ? 'due' : 'muted',
      pill: t.state !== 'paid' && t.progress && t.progress.pct > 0 ? `${t.progress.pct} % PAGADO` : ''
    },
    stamp: t.state === 'paid',
    fingerprint: s.fingerprint || '',
    url: (m.share && m.share.url) || ''
  };
}

export function noticeModel(kind, message = '', multi = false) {
  return { status: kind, multi, brand: buildBrand({}), notice: { ...((multi && NOTICES_MULTI[kind]) || NOTICES[kind]), message } };
}

/** Rellena {variables}; una línea cuya variable resulte vacía se elimina. */
export function fillTemplate(tpl, vars) {
  return clean(tpl).split('\n').map((line) => {
    let empty = false;
    const out = line.replace(/\{(\w+)\}/g, (m, k) => {
      if (!(k in vars)) return m;
      const v = clean(vars[k]);
      if (!v) empty = true;
      return v;
    });
    return empty ? null : out;
  }).filter((l) => l !== null).join('\n').trim();
}

export function slug(s) {
  return clean(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'boleta';
}

/** URL canónica para compartir: solo los parámetros del enlace, sin basura de seguimiento. */
export function canonicalUrl(href, query) {
  const u = new URL(href);
  return u.origin + u.pathname + (query ? '?' + query : '');
}

/**
 * Datos del talón que va sobre el afiche en la imagen compartida (sin DOM).
 * stamp = sello CANCELADO: solo con saldo exactamente 0 (misma semántica que el original).
 */
export function stubData(m) {
  const t = m.ticket, s = m.security || {};
  return {
    number: t.number,
    company: m.brand.company,
    participant: t.name,
    address: t.address,
    phone: t.phone,
    paid: { label: 'ABONOS', value: t.paid > 0 ? t.paidText : 'Sin abonos', tone: t.paid > 0 ? 'ok' : 'muted' },
    due: {
      label: 'SALDO PENDIENTE',
      value: t.state === 'none' ? '—' : t.dueText,
      tone: t.state === 'paid' ? 'ok' : t.state === 'due' ? 'due' : 'muted',
      note: t.state === 'paid' ? 'Pagada en su totalidad' : ''
    },
    progress: t.progress,
    stamp: t.state === 'paid',
    fingerprint: s.fingerprint || '',
    issuedAt: s.issuedAt || '',
    url: (m.share && m.share.url) || ''
  };
}
