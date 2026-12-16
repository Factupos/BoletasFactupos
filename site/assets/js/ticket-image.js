/**
 * Imagen compartible de la boleta, dibujada directamente en Canvas 2D.
 *  - Determinista: igual en todos los teléfonos (no depende del DOM ni de capturas).
 *  - 1080 px de ancho, JPEG ~0.9: nítida en WhatsApp y liviana (≈150–350 KB).
 *  - Las imágenes del negocio se cargan con CORS o, si el origen no lo permite,
 *    por el proxy del servidor (así el canvas nunca queda "contaminado").
 */
const FONT = 'Inter, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/* ------------------------------ Recursos ------------------------------ */

function imgFromUrl(url) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('img'));
    im.src = url;
  });
}

/** Imagen apta para canvas: fetch CORS → blob (no contamina); si falla, proxy del servidor. */
export async function loadCanvasImage(url, name, proxy) {
  if (!url) return null;
  if (url.startsWith('data:image/')) return imgFromUrl(url).catch(() => null);
  try {
    const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('http');
    const blob = await r.blob();
    if (!/^image\//.test(blob.type)) throw new Error('type');
    const obj = URL.createObjectURL(blob);
    try { return await imgFromUrl(obj); } finally { setTimeout(() => URL.revokeObjectURL(obj), 0); }
  } catch { /* sin CORS: probar proxy */ }
  if (!proxy) return null;
  try { return await imgFromUrl(await proxy(name)); } catch { return null; }
}

/**
 * Espera a que llegue la hoja de estilos de una fuente de Google (si aún está cargando). Sin ella,
 * document.fonts.load no conoce la fuente, responde al instante y el canvas dibujaba con la letra del
 * sistema: pasaba en redes móviles lentas.
 */
export function sheetReady(match) {
  const l = [...document.querySelectorAll('link[rel="stylesheet"]')].find((x) => x.href.includes(match));
  if (!l || l.sheet) return Promise.resolve();
  return new Promise((r) => { l.addEventListener('load', r, { once: true }); l.addEventListener('error', r, { once: true }); });
}

/** Inter lista para el canvas (con los caracteres de `text`, p. ej. el nombre). Nunca falla: tras `timeout` se dibuja igual. */
export function fontsReady(timeout = 3500, text = '') {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const chars = '0123456789AÑ' + String(text).slice(0, 200);
  const job = sheetReady('family=Inter').then(() =>
    Promise.all(['500 30px Inter', '700 30px Inter', '800 30px Inter', '900 120px Inter'].map((f) => document.fonts.load(f, chars))));
  return Promise.race([job, new Promise((r) => setTimeout(r, timeout))]).catch(() => {});
}

/**
 * Canvas → imagen para compartir. Siempre JPEG: la abre cualquier celular y cualquier app (WhatsApp, galería…),
 * y es lo que ya salía en iPhone (Safari no genera WebP). Libera la memoria del canvas en el acto: si se acumulan,
 * Safari y los Android modestos se quedan sin memoria de canvas y la imagen sale en blanco. El PNG para copiar
 * al portapapeles se rehace solo cuando se pide.
 */
export async function exportImage(canvas, basename, kind, quality = 0.92) {
  const W = canvas.width, H = canvas.height;
  const jpeg = () => new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
  let blob = await jpeg();
  if (!blob || !blob.size) { await new Promise((r) => setTimeout(r, 150)); blob = await jpeg(); }   // memoria justa: un reintento
  canvas.width = canvas.height = 0;
  if (!blob || !blob.size) throw new Error('No se pudo generar la imagen');
  const file = new File([blob], `${basename}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  return {
    kind, type: 'image/jpeg', blob, file, original: false,
    objectUrl: URL.createObjectURL(blob), width: W, height: H, bytes: blob.size, png: () => blobPng(blob)
  };
}

/** PNG con los mismos píxeles (copiar al portapapeles: los navegadores solo aceptan PNG). */
export async function blobPng(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const im = await imgFromUrl(url);
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    c.getContext('2d').drawImage(im, 0, 0);
    const png = await new Promise((r) => c.toBlob(r, 'image/png'));
    c.width = c.height = 0;
    return png;
  } finally { URL.revokeObjectURL(url); }
}

/* ------------------------------ Utilidades ------------------------------ */

export function rr(ctx, x, y, w, h, r) {
  const t = typeof r === 'number' ? [r, r, r, r] : r;
  ctx.beginPath();
  ctx.moveTo(x + t[0], y);
  ctx.arcTo(x + w, y, x + w, y + h, t[1]);
  ctx.arcTo(x + w, y + h, x, y + h, t[2]);
  ctx.arcTo(x, y + h, x, y, t[3]);
  ctx.arcTo(x, y, x + w, y, t[0]);
  ctx.closePath();
}

export function wrap(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const test = cur ? cur + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
    if (cur) lines.push(cur);
    cur = words[i];
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const used = lines.join(' ').split(/\s+/).length;
  if (used < words.length || ctx.measureText(lines[lines.length - 1] || '').width > maxW) {
    let last = lines[maxLines - 1] || lines[lines.length - 1] || '';
    while (last && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    lines[Math.min(lines.length, maxLines) - 1] = last.trimEnd() + '…';
  }
  return lines.slice(0, maxLines);
}

function cover(ctx, im, x, y, w, h) {
  const s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const iw = im.naturalWidth * s, ih = im.naturalHeight * s;
  ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

export function contain(ctx, im, x, y, w, h) {
  const s = Math.min(w / im.naturalWidth, h / im.naturalHeight);
  const iw = im.naturalWidth * s, ih = im.naturalHeight * s;
  ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function alpha(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ------------------------------ Dibujo ------------------------------ */

/**
 * Dibuja la boleta. Se llama dos veces: primero en modo medición (sin pintar) para
 * conocer la altura exacta y luego para pintar en un canvas de ese tamaño.
 */
function paint(ctx, W, m, pal, res, measureOnly) {
  const draw = !measureOnly;
  const M = 44, X = M, CW = W - M * 2, P = 56;
  const t = m.ticket, b = m.brand;
  let y = M;

  // ---------- zona superior ----------
  const topY = y;
  y += P;
  const LOGO = 132;
  ctx.font = `800 52px ${FONT}`;
  const compLines = wrap(ctx, b.company.toUpperCase(), CW - P * 2 - LOGO - 32, 2);
  const headH = Math.max(LOGO, 40 + compLines.length * 60);
  const headY = y;
  y += headH + 52;

  const numLabelY = y;
  y += 40;
  let numSize = 250;
  ctx.font = `900 ${numSize}px ${FONT}`;
  const maxNumW = CW - P * 2;
  const nw = ctx.measureText(t.number).width + (t.number.length - 1) * 14;
  if (nw > maxNumW) numSize = Math.floor(numSize * maxNumW / nw);
  const numY = y;
  y += numSize * 0.96;
  const chipY = y + 24;
  if (t.chip) y += 24 + 68;
  y += P;
  const topH = y - topY;

  if (draw) {
    // fondo de la zona superior (imagen de encabezado E2 o luz del tema)
    ctx.save();
    rr(ctx, X, topY, CW, topH, [48, 48, 0, 0]);
    ctx.clip();
    const g = ctx.createLinearGradient(X, topY, X + CW, topY + topH);
    g.addColorStop(0, alpha(pal.a2, 0.28)); g.addColorStop(0.55, alpha(pal.card, 1)); g.addColorStop(1, alpha(pal.a3, 0.22));
    ctx.fillStyle = g; ctx.fillRect(X, topY, CW, topH);
    if (res.hero) {
      cover(ctx, res.hero, X, topY, CW, topH);
      const ov = ctx.createLinearGradient(0, topY, 0, topY + topH);
      ov.addColorStop(0, alpha(pal.card, 0.35)); ov.addColorStop(0.5, alpha(pal.card, 0.62)); ov.addColorStop(1, alpha(pal.card, 0.92));
      ctx.fillStyle = ov; ctx.fillRect(X, topY, CW, topH);
    }
    ctx.restore();

    // logo
    const lx = X + P, ly = headY;
    ctx.save();
    rr(ctx, lx, ly, LOGO, LOGO, 34);
    ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.fill();
    ctx.clip();
    if (res.logo) contain(ctx, res.logo, lx + 10, ly + 10, LOGO - 20, LOGO - 20);
    else {
      const lg = ctx.createLinearGradient(lx, ly, lx + LOGO, ly + LOGO);
      lg.addColorStop(0, pal.a1); lg.addColorStop(1, pal.a2);
      ctx.fillStyle = lg; ctx.fillRect(lx, ly, LOGO, LOGO);
      ctx.fillStyle = '#0b0f1e'; ctx.font = `900 70px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(b.initial, lx + LOGO / 2, ly + LOGO / 2 + 4);
    }
    ctx.restore();

    // empresa
    const tx = lx + LOGO + 32;
    const blockH = 40 + compLines.length * 60;
    let ty = headY + (headH - blockH) / 2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = pal.a1; ctx.font = `800 26px ${FONT}`;
    spaced(ctx, 'BOLETA OFICIAL', tx, ty, 5);
    ty += 40;
    ctx.fillStyle = pal.ink; ctx.font = `800 52px ${FONT}`;
    compLines.forEach((l, i) => ctx.fillText(l, tx, ty + i * 60));

    // número
    ctx.textAlign = 'center'; ctx.fillStyle = pal.muted; ctx.font = `700 28px ${FONT}`;
    spaced(ctx, 'NÚMERO DE BOLETA', W / 2, numLabelY, 6, 'center');
    ctx.font = `900 ${numSize}px ${FONT}`;
    ctx.textBaseline = 'top';
    const ng = ctx.createLinearGradient(W / 2 - nw / 2, 0, W / 2 + nw / 2, 0);
    ng.addColorStop(0, pal.a1); ng.addColorStop(0.5, pal.a2); ng.addColorStop(1, pal.a3);
    ctx.save();
    ctx.shadowColor = alpha(pal.a2, 0.55); ctx.shadowBlur = 48;
    ctx.fillStyle = ng;
    spaced(ctx, t.number, W / 2, numY - numSize * 0.06, 14, 'center');
    ctx.restore();

    if (t.chip) chip(ctx, t.chip, W / 2, chipY, t.state, pal);
  }

  // ---------- datos del participante ----------
  y += 8;
  const fields = [['PARTICIPANTE', t.name], ['TELÉFONO', t.phone], ['DIRECCIÓN', t.address]];
  ctx.font = `700 44px ${FONT}`;
  for (let i = 0; i < fields.length; i++) {
    const [k, v] = fields[i];
    const lines = wrap(ctx, v, CW - P * 2, 2);
    y += 36;
    if (draw) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = pal.muted; ctx.font = `700 25px ${FONT}`;
      spaced(ctx, k, X + P, y, 4);
      ctx.fillStyle = pal.ink; ctx.font = `700 44px ${FONT}`;
      lines.forEach((l, j) => ctx.fillText(l, X + P, y + 40 + j * 54));
    }
    ctx.font = `700 44px ${FONT}`;
    y += 40 + lines.length * 54;
    if (i < fields.length - 1) {
      y += 14;
      if (draw) { ctx.fillStyle = pal.line; ctx.fillRect(X + P, y, CW - P * 2, 2); }
    }
  }

  // ---------- pagos ----------
  y += 44;
  const tileW = (CW - P * 2 - 24) / 2, tileH = 156;
  if (draw) {
    tile(ctx, X + P, y, tileW, tileH, 'ABONOS', t.paidText, pal, t.paid > 0 ? pal.ink : pal.muted);
    const dueLabel = t.state === 'paid' ? 'ESTADO' : 'SALDO PENDIENTE';
    const dueVal = t.state === 'paid' ? 'CANCELADA' : t.dueText;
    tile(ctx, X + P + tileW + 24, y, tileW, tileH, dueLabel, dueVal, pal, t.state === 'paid' ? '#34e08a' : t.state === 'due' ? '#ffb547' : pal.muted);
  }
  y += tileH;
  if (t.progress) {
    y += 34;
    if (draw) {
      const bw = CW - P * 2;
      rr(ctx, X + P, y, bw, 22, 11); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fill();
      const fw = Math.max(22, bw * t.progress.pct / 100);
      const pg = ctx.createLinearGradient(X + P, 0, X + P + bw, 0);
      pg.addColorStop(0, pal.a1); pg.addColorStop(1, pal.a2);
      rr(ctx, X + P, y, fw, 22, 11); ctx.fillStyle = pg; ctx.fill();
      ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillStyle = pal.ink; ctx.font = `800 28px ${FONT}`;
      ctx.fillText(`${t.progress.pct} % pagado`, X + P, y + 40);
      ctx.textAlign = 'right'; ctx.fillStyle = pal.muted; ctx.font = `600 26px ${FONT}`;
      ctx.fillText(t.progress.complete ? 'Saldo $ 0' : `${money(t.progress.paid)} de ${money(t.progress.total)}`, X + CW - P, y + 42);
    }
    y += 22 + 40 + 32;
  }
  y += 48;

  // ---------- perforación ----------
  const perfY = y;
  y += 8;

  // ---------- talón de verificación ----------
  const stubY = y;
  const QR = res.qr ? 236 : 0;
  y += 44;
  const leftW = CW - P * 2 - (QR ? QR + 36 : 0);
  const stubTextY = y;
  const rows = [
    ['Huella', m.security.fingerprint || '—'],
    ['Emitida', m.security.issuedAt ? m.security.issuedAt.slice(0, 16) : '—'],
    ['Vence', m.until || 'Sin vencimiento']
  ];
  const stubTextH = 48 + 22 + rows.length * 46;
  y += Math.max(stubTextH, QR ? QR + 40 : 0) + 44;
  const cardBottom = y;

  // ---------- pie ----------
  y += 30;
  const footY = y;
  y += 30 + M;
  const H = Math.ceil(y);

  if (draw) {
    // talón
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    seal(ctx, X + P, stubTextY, pal);
    ctx.fillStyle = pal.ink; ctx.font = `800 32px ${FONT}`;
    ctx.fillText('Original · enlace verificado', X + P + 60, stubTextY + 4);
    rows.forEach(([k, v], i) => {
      const ry = stubTextY + 48 + 22 + i * 46;
      ctx.fillStyle = pal.muted; ctx.font = `700 24px ${FONT}`;
      spaced(ctx, k.toUpperCase(), X + P, ry + 4, 3);
      ctx.fillStyle = pal.ink; ctx.font = k === 'Huella' ? `700 27px ${MONO}` : `700 28px ${FONT}`;
      const vx = X + P + 150;
      let val = v;
      while (val.length > 4 && ctx.measureText(val).width > leftW - 150) val = val.slice(0, -1);
      ctx.fillText(val, vx, ry);
    });
    if (QR) {
      const qx = X + CW - P - QR, qy = stubY + 44;
      rr(ctx, qx, qy, QR, QR, 26); ctx.fillStyle = '#fff'; ctx.fill();
      drawQr(ctx, res.qr, qx + 16, qy + 16, QR - 32);
      ctx.textAlign = 'center'; ctx.fillStyle = pal.muted; ctx.font = `700 21px ${FONT}`;
      ctx.fillText('ESCANEA PARA VERIFICAR', qx + QR / 2, qy + QR + 12);
    }
    ctx.textAlign = 'center'; ctx.fillStyle = alpha(pal.muted, 0.85); ctx.font = `600 22px ${FONT}`;
    ctx.fillText('Imagen informativa · la boleta válida es la verificada en línea', W / 2, footY);
  }

  return { H, cardTop: M, cardBottom, perfY, topH };
}

export function spaced(ctx, text, x, y, sp, align = 'left') {
  const chars = [...text];
  const w = chars.reduce((s, c) => s + ctx.measureText(c).width, 0) + sp * (chars.length - 1);
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  for (const c of chars) { ctx.fillText(c, cx, y); cx += ctx.measureText(c).width + sp; }
  ctx.textAlign = prev;
}

function chip(ctx, text, cx, y, state, pal) {
  ctx.font = `800 32px ${FONT}`;
  const w = ctx.measureText(text).width + 64, h = 68;
  const color = state === 'paid' ? '#34e08a' : state === 'due' ? '#ffb547' : pal.a2;
  rr(ctx, cx - w / 2, y, w, h, 34);
  ctx.fillStyle = alpha(color, 0.16); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = alpha(color, 0.75); ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, y + h / 2 + 1);
  ctx.textBaseline = 'top';
}

function tile(ctx, x, y, w, h, label, value, pal, color) {
  rr(ctx, x, y, w, h, 30);
  ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = pal.line; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = pal.muted; ctx.font = `700 23px ${FONT}`;
  spaced(ctx, label, x + 30, y + 30, 3);
  ctx.fillStyle = color;
  let size = 50;
  ctx.font = `800 ${size}px ${FONT}`;
  while (size > 30 && ctx.measureText(value).width > w - 60) { size -= 2; ctx.font = `800 ${size}px ${FONT}`; }
  ctx.fillText(value, x + 30, y + 74);
}

function seal(ctx, x, y, pal) {
  ctx.save();
  ctx.translate(x + 22, y + 22);
  ctx.fillStyle = '#34e08a';
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (Math.PI * 2 * i) / 24, r = i % 2 ? 19 : 23;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#06210f'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-3, 7); ctx.lineTo(10, -7); ctx.stroke();
  ctx.restore();
}

export function drawQr(ctx, qr, x, y, size) {
  const n = qr.getModuleCount(), cell = size / n;
  ctx.fillStyle = '#0b0f1e';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(Math.floor(x + c * cell), Math.floor(y + r * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

const money = (n) => '$ ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function background(ctx, W, H, layout, pal) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, pal.bg[0]); g.addColorStop(1, pal.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const [cx, cy, r, c, a] of [[0.1, 0.05, 0.7, pal.a2, 0.22], [0.95, 0.55, 0.6, pal.a3, 0.16], [0.1, 0.98, 0.6, pal.a1, 0.14]]) {
    const rg = ctx.createRadialGradient(W * cx, H * cy, 0, W * cx, H * cy, W * r);
    rg.addColorStop(0, alpha(c, a)); rg.addColorStop(1, alpha(c, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  }
  return g;
}

/**
 * Genera la imagen. Devuelve { blob, file (JPEG), objectUrl, width, height, bytes, png() }.
 * @param m modelo (toModel)   @param pal paleta del tema
 */
export async function buildTicketImage(m, pal, { width = 1080, quality = 0.9, qr = true, images = {} } = {}) {
  const res = { logo: images.logo || null, hero: images.hero || null, qr: null };
  if (qr && m.share.url) {
    try {
      const { default: qrcode } = await import('./vendor/qrcode.js');
      const q = qrcode(0, 'M');
      q.addData(m.share.url);
      q.make();
      res.qr = q;
    } catch { /* sin QR: la imagen sigue siendo válida */ }
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = width; canvas.height = 10;
  const W = width;
  const layout = paint(ctx, W, m, pal, res, true);
  canvas.width = W; canvas.height = layout.H;

  const bgFill = background(ctx, W, layout.H, layout, pal);
  // tarjeta
  const X = 44, CW = W - 88;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
  rr(ctx, X, layout.cardTop, CW, layout.cardBottom - layout.cardTop, 48);
  ctx.fillStyle = pal.card; ctx.fill();
  ctx.restore();

  paint(ctx, W, m, pal, res, false);

  const border = ctx.createLinearGradient(X, 0, X + CW, layout.H);
  border.addColorStop(0, alpha(pal.a1, 0.85)); border.addColorStop(0.5, alpha(pal.a2, 0.6)); border.addColorStop(1, alpha(pal.a3, 0.85));
  rr(ctx, X + 1.5, layout.cardTop + 1.5, CW - 3, layout.cardBottom - layout.cardTop - 3, 47);
  ctx.lineWidth = 3; ctx.strokeStyle = border; ctx.stroke();

  // perforación con muescas (rellenas con el mismo degradado del fondo)
  ctx.fillStyle = bgFill;
  for (const cx of [X, X + CW]) { ctx.beginPath(); ctx.arc(cx, layout.perfY, 30, 0, Math.PI * 2); ctx.fill(); }
  ctx.save();
  ctx.setLineDash([16, 14]); ctx.lineWidth = 3; ctx.strokeStyle = pal.line;
  ctx.beginPath(); ctx.moveTo(X + 48, layout.perfY); ctx.lineTo(X + CW - 48, layout.perfY); ctx.stroke();
  ctx.restore();

  return exportImage(canvas, m.share.basename, 'ticket', quality);
}
