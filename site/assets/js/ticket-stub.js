/**
 * Imagen compartida = afiche B2 a tamaño real (1:1, sin escalar) + talón de papel debajo,
 * separado por una perforación: datos de la boleta, abonos/saldo, marca de agua del logo,
 * líneas de grabado tipo billete, microtexto y, con saldo 0, sello CANCELADO entintado.
 * Determinista: la textura usa una semilla fija por número de boleta.
 */
import { stubData } from './model.js';
import { rr, wrap, contain, spaced, drawQr } from './ticket-image.js';
import { decode } from './poster.js';

const FONT = 'Inter, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const C = {
  paper: '#fcfbf7', paper2: '#f6f3ea', ink: '#16181d', text: '#2c2f37', muted: '#8a8577',
  rule: '#e3ddcf', dash: '#c9c1ae', gold: '#a8863a', gold2: '#c9a75a', box: 'rgba(240,234,219,.55)',
  ok: '#1d6b45', due: '#a3271f', stamp: '#b0221b', micro: '#bdb5a2'
};

/* ---------- utilidades ---------- */

function rng(seed) {             // mulberry32: textura idéntica en todos los teléfonos
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function fit(ctx, text, weight, size, min, maxW, family = FONT) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxW) { s -= 1; ctx.font = `${weight} ${s}px ${family}`; }
  return s;
}

function ellipsis(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

/** Logo → máscara de un solo color (alfa según la tinta del logo). Sirve para logos PNG con
 *  transparencia y para JPEG con fondo blanco; si el logo es claro, se invierte. */
function inkMask(img, size, color) {
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  contain(x, img, 0, 0, size, size);
  let data;
  try { data = x.getImageData(0, 0, size, size); } catch { return null; }   // canvas contaminado
  const d = data.data;
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 40) { sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; n++; }
  }
  const light = n && sum / n > 0.72;
  const hex = color.replace('#', ''), r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    const ink = light ? lum : 1 - lum;
    d[i + 3] = Math.round(Math.min(1, ink * 1.35) * d[i + 3]);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  x.putImageData(data, 0, 0);
  return c;
}

function monogram(ctx, letter, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.06);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(r * 1.05)}px ${FONT}`;
  ctx.fillText(letter, cx, cy + r * 0.04);
  ctx.restore();
}

function microLine(ctx, text, y, W, size, color) {
  ctx.save();
  ctx.font = `600 ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const unit = text + '   •   ';
  let line = '';
  while (ctx.measureText(line).width < W * 1.2) line += unit;
  spaced(ctx, line, -size * 2, y, size * 0.18);
  ctx.restore();
}

function paperTexture(ctx, x, y, w, h, rand) {
  const t = document.createElement('canvas');
  t.width = t.height = 160;
  const g = t.getContext('2d');
  for (let i = 0; i < 2600; i++) {
    const v = rand() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${0.018 + rand() * 0.03})`;
    g.fillRect(rand() * 160, rand() * 160, 1 + rand() * 1.4, 1 + rand() * 1.4);
  }
  ctx.save();
  ctx.fillStyle = ctx.createPattern(t, 'repeat');
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function guilloche(ctx, x, y, w, h, s) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.lineWidth = 1.1 * s;
  const cy = y + h / 2, amp = h * 0.22;
  for (let k = 0; k < 16; k++) {
    ctx.strokeStyle = k % 2 ? 'rgba(168,134,58,.075)' : 'rgba(22,24,29,.04)';
    ctx.beginPath();
    for (let px = x; px <= x + w; px += 6 * s) {
      const t = (px - x) / w;
      const yy = cy + amp * Math.sin(t * Math.PI * 3 + k * 0.42) * Math.cos(t * Math.PI * 1.3 + k * 0.17) + (k - 7.5) * 7 * s;
      px === x ? ctx.moveTo(px, yy) : ctx.lineTo(px, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function arcText(ctx, text, r, sp, top) {
  const chars = [...text];
  const ws = chars.map((c) => ctx.measureText(c).width);
  const total = (ws.reduce((a, b) => a + b, 0) + sp * (chars.length - 1)) / r;
  let a = top ? -Math.PI / 2 - total / 2 : Math.PI / 2 + total / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  chars.forEach((c, i) => {
    const half = ws[i] / 2 / r;
    a += top ? half : -half;
    ctx.save();
    ctx.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2);
    ctx.fillText(c, 0, top ? -r : r);
    ctx.restore();
    a += top ? half + sp / r : -(half + sp / r);
  });
  return total;
}

/** Sello de goma "CANCELADO" con el logo, tinta irregular y bordes gastados. */
function stamp(d, logo, R, rand) {
  const size = Math.ceil(R * 2 + 60), c = size / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const x = cv.getContext('2d');
  x.translate(c, c);
  x.strokeStyle = C.stamp; x.fillStyle = C.stamp;

  x.lineWidth = R * 0.05; x.beginPath(); x.arc(0, 0, R - R * 0.03, 0, Math.PI * 2); x.stroke();
  x.lineWidth = R * 0.016; x.beginPath(); x.arc(0, 0, R * 0.86, 0, Math.PI * 2); x.stroke();
  x.lineWidth = R * 0.012; x.beginPath(); x.arc(0, 0, R * 0.6, 0, Math.PI * 2); x.stroke();

  const tr = R * 0.73;
  x.font = `800 ${Math.round(R * 0.14)}px ${FONT}`;
  let company = d.company.toUpperCase();
  while (company.length > 4 && x.measureText(company).width + company.length * R * 0.04 > tr * 2.4) company = company.slice(0, -1);
  arcText(x, company.trim(), tr, R * 0.04, true);
  x.font = `800 ${Math.round(R * 0.13)}px ${FONT}`;
  arcText(x, 'PAGO TOTAL', tr, R * 0.06, false);
  x.font = `700 ${Math.round(R * 0.12)}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('★', -tr, 0); x.fillText('★', tr, 0);

  // logo arriba de la franja
  const ls = Math.round(R * 0.5), mask = inkMask(logo, ls * 2, C.stamp);
  if (mask) x.drawImage(mask, -ls / 2, -R * 0.56, ls, ls);
  else monogram(x, d.company.charAt(0).toUpperCase(), 0, -R * 0.32, R * 0.2, C.stamp);

  // franja CANCELADO que sobresale del círculo (anillos interrumpidos como en un sello real)
  const bw = R * 2.1, bh = R * 0.42, by = -R * 0.04;
  x.save(); x.globalCompositeOperation = 'destination-out';
  x.fillRect(-bw / 2, by, bw, bh); x.restore();
  x.lineWidth = R * 0.03; x.strokeRect(-bw / 2, by, bw, bh);
  x.lineWidth = R * 0.012; x.strokeRect(-bw / 2 + R * 0.05, by + R * 0.05, bw - R * 0.1, bh - R * 0.1);
  x.font = `900 ${Math.round(R * 0.27)}px ${FONT}`; x.textBaseline = 'middle';
  spaced(x, 'CANCELADO', 0, by + bh / 2 + R * 0.01, R * 0.05, 'center');
  x.font = `700 ${Math.round(R * 0.095)}px ${FONT}`;
  spaced(x, `N.º ${d.number}`, 0, R * 0.47, R * 0.03, 'center');

  // desgaste: poros sin tinta, rayas y presión desigual
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1500; i++) {
    const a = rand() * Math.PI * 2, rr2 = Math.sqrt(rand()) * R * 1.12;
    x.fillStyle = `rgba(0,0,0,${0.35 + rand() * 0.65})`;
    x.beginPath(); x.arc(Math.cos(a) * rr2, Math.sin(a) * rr2, 0.5 + rand() * 1.9 * (R / 180), 0, Math.PI * 2); x.fill();
  }
  x.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2, rr2 = rand() * R, len = R * (0.08 + rand() * 0.25), ang = rand() * Math.PI;
    x.strokeStyle = `rgba(0,0,0,${0.25 + rand() * 0.4})`; x.lineWidth = 0.8 + rand() * 1.8;
    const px = Math.cos(a) * rr2, py = Math.sin(a) * rr2;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len); x.stroke();
  }
  const g = x.createRadialGradient(R * 0.55, R * 0.45, 0, R * 0.55, R * 0.45, R * 1.5);
  g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(0.55, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(-c, -c, size, size);
  return cv;
}

function amountBox(ctx, x, y, w, h, item, s) {
  rr(ctx, x, y, w, h, 20 * s);
  ctx.fillStyle = C.box; ctx.fill();
  ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
  // filete de acento a la izquierda
  const tone = item.tone === 'ok' ? C.ok : item.tone === 'due' ? C.due : C.muted;
  rr(ctx, x, y + 22 * s, 5 * s, h - 44 * s, 3 * s); ctx.fillStyle = tone; ctx.fill();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.muted; ctx.font = `700 ${Math.round(16 * s)}px ${FONT}`;
  spaced(ctx, item.label, x + 34 * s, y + 28 * s, 4 * s);
  ctx.fillStyle = item.tone === 'muted' ? C.muted : tone;
  fit(ctx, item.value, 800, Math.round(58 * s), Math.round(30 * s), w - 68 * s);
  ctx.fillText(item.value, x + 34 * s, y + 60 * s);
  if (item.note) {
    ctx.fillStyle = C.ok; ctx.font = `600 ${Math.round(19 * s)}px ${FONT}`;
    ctx.fillText(item.note, x + 34 * s, y + h - 42 * s);
  }
}

/* ---------- composición ---------- */

/**
 * @param poster  afiche descargado (loadPoster): blob original + medidas
 * @param m       modelo (toModel)
 * @param opts.logo imagen apta para canvas (o null)
 */
export async function buildPosterTicket(poster, m, { logo = null, quality = 0.95 } = {}) {
  const d = stubData(m);
  const { im, url } = await decode(poster.blob);
  const W = poster.width, P = poster.height, s = W / 1440;
  const PAD = 84 * s, CW = W - PAD * 2;
  const rand = rng(Number(d.number) * 7919 + 17 || 1);

  let qr = null;
  if (d.url) {
    try {
      const { default: qrcode } = await import('./vendor/qrcode.js');
      qr = qrcode(0, 'M'); qr.addData(d.url); qr.make();
    } catch { qr = null; }
  }

  // ---- medidas del talón ----
  const BAND = 48 * s, perfY = P + BAND;
  const top = perfY + 62 * s;
  const headH = 112 * s;
  const ruleY = top + headH + 26 * s;
  const fY = ruleY + 42 * s;                 // participante
  const aY = fY + 118 * s;                   // dirección / teléfono
  const meas = document.createElement('canvas').getContext('2d');
  meas.font = `500 ${Math.round(30 * s)}px ${FONT}`;
  const addrW = CW * 0.6;
  const addrLines = wrap(meas, d.address, addrW, 2);
  const boxY = aY + 34 * s + addrLines.length * 40 * s + 40 * s;
  const boxH = 168 * s;
  const showPg = d.progress && !d.stamp;
  const pgY = boxY + boxH + (showPg ? 36 * s : 0);
  const footY = pgY + (showPg ? 50 * s : d.stamp ? 100 * s : 40 * s);
  const QR = 176 * s;
  const H = Math.ceil(footY + QR + 30 * s + 64 * s);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });

  // ---- afiche 1:1 ----
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  URL.revokeObjectURL(url);

  // color de las muescas: tono del borde inferior del afiche, oscurecido (armoniza con el arte)
  let notch = '#121318';
  try {
    const px = ctx.getImageData(0, P - 6, W, 6).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < px.length; i += 16) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
    notch = `rgb(${Math.round(r / n * 0.28)},${Math.round(g / n * 0.28)},${Math.round(b / n * 0.28)})`;
  } catch { /* usa el tono por defecto */ }

  // ---- papel ----
  const pg = ctx.createLinearGradient(0, P, 0, H);
  pg.addColorStop(0, C.paper); pg.addColorStop(1, C.paper2);
  ctx.fillStyle = pg; ctx.fillRect(0, P, W, H - P);
  paperTexture(ctx, 0, P, W, H - P, rand);
  // sombra sutil bajo el afiche (profundidad)
  const sh = ctx.createLinearGradient(0, P, 0, P + 16 * s);
  sh.addColorStop(0, 'rgba(0,0,0,.10)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh; ctx.fillRect(0, P, W, 16 * s);

  // franja superior con microtexto (seguridad)
  microLine(ctx, `${d.company.toUpperCase()}   •   BOLETA N.º ${d.number}   •   COMPROBANTE VERIFICABLE EN LÍNEA`, P + BAND / 2 + 2 * s, W, Math.round(13 * s), C.micro);

  // ---- marca de agua y grabado ----
  const mainTop = perfY + 10 * s, mainH = H - mainTop - 60 * s;
  guilloche(ctx, 0, mainTop + mainH * 0.18, W, mainH * 0.64, s);
  const wm = Math.round(Math.min(CW * 0.5, mainH * 0.78));
  const wmMask = inkMask(logo, wm, C.ink);
  ctx.save(); ctx.globalAlpha = 0.04;
  if (wmMask) ctx.drawImage(wmMask, W / 2 - wm / 2, mainTop + mainH / 2 - wm / 2, wm, wm);
  else monogram(ctx, d.company.charAt(0).toUpperCase(), W / 2, mainTop + mainH / 2, wm * 0.4, C.ink);
  ctx.restore();

  // ---- perforación: muescas + línea discontinua ----
  const NR = 26 * s;
  ctx.fillStyle = notch;
  for (const cx of [0, W]) { ctx.beginPath(); ctx.arc(cx, perfY, NR, 0, Math.PI * 2); ctx.fill(); }
  ctx.save();
  ctx.setLineDash([16 * s, 11 * s]); ctx.lineWidth = 3 * s; ctx.lineCap = 'round'; ctx.strokeStyle = C.dash;
  ctx.beginPath(); ctx.moveTo(NR + 18 * s, perfY); ctx.lineTo(W - NR - 18 * s, perfY); ctx.stroke();
  ctx.restore();

  // ---- encabezado: logo + empresa | número ----
  const LG = headH;
  ctx.save();
  rr(ctx, PAD, top, LG, LG, 26 * s); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
  ctx.clip();
  if (logo) contain(ctx, logo, PAD + 12 * s, top + 12 * s, LG - 24 * s, LG - 24 * s);
  ctx.restore();
  if (!logo) monogram(ctx, d.company.charAt(0).toUpperCase(), PAD + LG / 2, top + LG / 2, LG * 0.32, C.gold);

  const tx = PAD + LG + 30 * s;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.gold; ctx.font = `700 ${Math.round(15 * s)}px ${FONT}`;
  spaced(ctx, 'COMPROBANTE OFICIAL DE PARTICIPACIÓN', tx, top + 10 * s, 4.2 * s);
  ctx.fillStyle = C.ink;
  fit(ctx, d.company, 800, Math.round(40 * s), Math.round(26 * s), CW * 0.5);
  ctx.fillText(ellipsis(ctx, d.company, CW * 0.5), tx, top + 38 * s);
  ctx.fillStyle = C.muted; ctx.font = `500 ${Math.round(19 * s)}px ${FONT}`;
  ctx.fillText('Sorteo · documento personal e intransferible', tx, top + 88 * s);

  ctx.textAlign = 'right';
  ctx.fillStyle = C.muted; ctx.font = `700 ${Math.round(16 * s)}px ${FONT}`;
  spaced(ctx, 'BOLETA N.º', W - PAD, top + 8 * s, 5 * s, 'right');
  ctx.fillStyle = C.ink; ctx.font = `900 ${Math.round(88 * s)}px ${FONT}`;
  spaced(ctx, d.number, W - PAD, top + 30 * s, 8 * s, 'right');
  ctx.fillStyle = C.gold;
  ctx.fillRect(W - PAD - 64 * s, top + 128 * s, 64 * s, 3 * s);

  // regla doble
  ctx.fillStyle = C.rule;
  ctx.fillRect(PAD, ruleY, CW, 2 * s);
  ctx.fillRect(PAD, ruleY + 6 * s, CW, 1 * s);

  // ---- datos del participante ----
  const label = (t, x, y) => { ctx.fillStyle = C.muted; ctx.font = `700 ${Math.round(15 * s)}px ${FONT}`; ctx.textAlign = 'left'; spaced(ctx, t, x, y, 4 * s); };
  label('PARTICIPANTE', PAD, fY);
  ctx.fillStyle = C.ink; fit(ctx, d.participant, 700, Math.round(46 * s), Math.round(32 * s), CW);
  ctx.fillText(ellipsis(ctx, d.participant, CW), PAD, fY + 30 * s);

  label('DIRECCIÓN', PAD, aY);
  ctx.fillStyle = C.text; ctx.font = `500 ${Math.round(30 * s)}px ${FONT}`;
  addrLines.forEach((l, i) => ctx.fillText(l, PAD, aY + 34 * s + i * 40 * s));
  const phX = PAD + CW * 0.66;
  label('TELÉFONO', phX, aY);
  ctx.fillStyle = C.text; fit(ctx, d.phone, 600, Math.round(32 * s), Math.round(22 * s), W - PAD - phX);
  ctx.fillText(ellipsis(ctx, d.phone, W - PAD - phX), phX, aY + 34 * s);

  // ---- abonos | saldo ----
  const gap = 28 * s, bw = (CW - gap) / 2;
  amountBox(ctx, PAD, boxY, bw, boxH, d.paid, s);
  amountBox(ctx, PAD + bw + gap, boxY, bw, boxH, d.due, s);

  if (showPg) {
    const barW = CW - 190 * s, bh = 10 * s;
    rr(ctx, PAD, pgY, barW, bh, bh / 2); ctx.fillStyle = '#ebe5d6'; ctx.fill();
    const gw = Math.max(bh, barW * d.progress.pct / 100);
    const gg = ctx.createLinearGradient(PAD, 0, PAD + gw, 0);
    gg.addColorStop(0, C.gold2); gg.addColorStop(1, C.gold);
    rr(ctx, PAD, pgY, gw, bh, bh / 2); ctx.fillStyle = gg; ctx.fill();
    ctx.fillStyle = C.text; ctx.font = `700 ${Math.round(19 * s)}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(`${d.progress.pct} % pagado`, W - PAD, pgY + bh / 2);
    ctx.textBaseline = 'top';
  }

  // ---- verificación + QR ----
  ctx.textAlign = 'left';
  ctx.fillStyle = C.gold; ctx.font = `700 ${Math.round(15 * s)}px ${FONT}`;
  spaced(ctx, 'VERIFICACIÓN DE AUTENTICIDAD', PAD, footY + 18 * s, 4 * s);
  ctx.fillStyle = C.text; ctx.font = `500 ${Math.round(22 * s)}px ${FONT}`;
  ctx.fillText('Escanea el código o abre el enlace del mensaje', PAD, footY + 50 * s);
  ctx.fillStyle = C.muted; ctx.font = `500 ${Math.round(19 * s)}px ${MONO}`;
  if (d.fingerprint) ctx.fillText(`Huella  ${d.fingerprint}`, PAD, footY + 92 * s);
  if (d.issuedAt) ctx.fillText(`Emitida ${d.issuedAt}`, PAD, footY + 122 * s);
  if (qr) {
    const qx = W - PAD - QR, qy = footY;
    rr(ctx, qx - 12 * s, qy - 12 * s, QR + 24 * s, QR + 24 * s, 16 * s);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
    drawQr(ctx, qr, qx, qy, QR);
  }

  // ---- pie: filete dorado + microtexto ----
  ctx.fillStyle = C.gold2; ctx.globalAlpha = 0.7;
  ctx.fillRect(PAD, H - 50 * s, CW, 1.5 * s);
  ctx.globalAlpha = 1;
  microLine(ctx, `${d.company.toUpperCase()}   •   ORIGINAL   •   ${d.fingerprint || 'VERIFICABLE EN LÍNEA'}`, H - 26 * s, W, Math.round(12 * s), C.micro);

  // ---- sello CANCELADO (saldo 0) ----
  if (d.stamp) {
    const R = 140 * s, st = stamp(d, logo, R, rand);
    ctx.save();
    ctx.translate(PAD + bw + gap + bw * 0.64, boxY + boxH * 0.58);
    ctx.rotate(-0.2);
    ctx.globalAlpha = 0.86;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(st, -st.width / 2, -st.height / 2);
    ctx.restore();
  }

  // ---- exportar: WebP si el navegador lo genera; si no, JPEG de alta calidad ----
  let blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', quality));
  if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('No se pudo generar la imagen');
  const type = blob.type, ext = type === 'image/webp' ? 'webp' : 'jpg';
  const file = new File([blob], `${m.share.basename}.${ext}`, { type, lastModified: Date.now() });
  return {
    kind: 'poster-ticket', type, canvas, blob, file, original: false,
    objectUrl: URL.createObjectURL(blob), width: W, height: H, bytes: blob.size,
    png: () => new Promise((r) => canvas.toBlob(r, 'image/png'))
  };
}
