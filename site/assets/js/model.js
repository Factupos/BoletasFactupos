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
    shareText: clean(b.shareText),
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

/** Respuesta completa → modelo de vista. */
export function toModel(res, { pageUrl = '', shareTemplate = '' } = {}) {
  res = res || {};
  const brand = buildBrand(res.brand);
  const status = ['ok', 'expired', 'paused', 'invalid', 'revoked', 'error'].includes(res.status) ? res.status : 'error';
  const base = { status, brand, until: isoToText(res.until), today: isoToText(res.today) };
  if (status !== 'ok') {
    const n = NOTICES[status];
    return { ...base, notice: { ...n, message: clean(res.message) || (status === 'error' ? 'Intenta de nuevo en unos segundos.' : '') } };
  }
  const ticket = buildTicket(res.ticket);
  const s = res.security || {};
  const security = {
    verified: s.verified === true,
    fingerprint: clean(s.fingerprint),
    issuedAt: clean(s.issuedAt),
    nonce: clean(s.nonce),
    issuedEpoch: num(s.issuedEpoch)
  };
  const template = brand.shareText || shareTemplate;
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

export function noticeModel(kind, message = '') {
  return { status: kind, brand: buildBrand({}), notice: { ...NOTICES[kind], message } };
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
