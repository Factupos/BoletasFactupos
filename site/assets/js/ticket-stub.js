/**
 * Imagen compartida = talón de papel + afiche B2 a tamaño real (1:1, sin escalar), separados por una
 * perforación. Notificaciones!C7 elige dónde va el talón: arriba (vacío o «Superior») o debajo del afiche
 * («Inferior»). El talón conserva el alto de siempre (stubHeight): la imagen mide lo mismo que antes.
 * Datos (participante, teléfono, dirección y abonos/saldo) a la izquierda, en casillas fijas con la letra
 * más grande que cabe; número y QR en un talón desprendible a la derecha (perforación vertical);
 * con saldo 0, sello CANCELADO entintado.
 * Cada tema (Notificaciones!B7) viste el talón con su materia, tipografía y número propios (themes.js → stub).
 * Determinista: la textura usa una semilla fija por número de boleta.
 */
import { stubData, multiStubData } from './model.js';
import { rr, contain, spaced, drawQr, exportImage } from './ticket-image.js';
import { decode } from './poster.js';
import { palette } from './themes.js';

const FONT = 'Inter, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
let C = palette('neon').stub;   // paleta del tema activo (se fija en cada composición)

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

function ellipsis(ctx, text, maxW, force = false) {
  if (!force && ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.replace(/[\s,;:.·\-–—]+$/, '') + '…';
}

/** Reparte el texto en líneas de ancho máximo sin cortar palabras. */
function splitLines(ctx, text, maxW) {
  const out = [];
  let cur = '';
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || ctx.measureText(t).width <= maxW) cur = t; else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Texto legible en una casilla de alto fijo: una línea grande (de `max` hasta `one` px); si no cabe,
 * hasta `lines` líneas (de `two` hasta `min` px); como último recurso, `min` px con puntos suspensivos.
 * Devuelve { font, size, lines } para pintar con la misma medida.
 */
function textBlock(ctx, text, { weight, max, one, two = one, min, width, lines = 2, family = FONT }) {
  const set = (px) => { ctx.font = `${weight} ${px}px ${family}`; return { font: ctx.font, size: px }; };
  for (let px = max; px >= one; px--) {
    const f = set(px);
    if (ctx.measureText(text).width <= width) return { ...f, lines: [text] };
  }
  for (let px = two; px >= min; px--) {
    const f = set(px), ls = splitLines(ctx, text, width);
    if (ls.length <= lines && ls.every((l) => ctx.measureText(l).width <= width)) return { ...f, lines: ls };
  }
  const f = set(min), all = splitLines(ctx, text, width), cut = all.length > lines;
  return { ...f, lines: all.slice(0, lines).map((l, i) => ellipsis(ctx, l, width, cut && i === lines - 1)) };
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
  spaced(x, d.stampLine || `N.º ${d.number}`, 0, R * 0.47, R * 0.03, 'center');   // varias boletas: «3 BOLETAS»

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

function amountBox(ctx, x, y, w, h, item, pill, s) {
  if (C.hard) { rr(ctx, x + 7 * s, y + 7 * s, w, h, 20 * s); ctx.fillStyle = C.boxLine; ctx.fill(); }
  rr(ctx, x, y, w, h, 20 * s);
  ctx.fillStyle = C.box; ctx.fill();
  ctx.lineWidth = (C.hard ? 4 : 2) * s; ctx.strokeStyle = C.boxLine; ctx.stroke();
  const tone = item.tone === 'ok' ? C.ok : item.tone === 'due' ? C.due : item.tone === 'ink' ? C.accent : C.muted;   // ink: valor total (varias)
  rr(ctx, x, y + 22 * s, 7 * s, h - 44 * s, 3.5 * s); ctx.fillStyle = tone; ctx.fill();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.label; ctx.font = `800 ${Math.round(22 * s)}px ${FONT}`;
  spaced(ctx, item.label, x + 32 * s, y + 20 * s, 3.4 * s);
  ctx.fillStyle = item.tone === 'muted' ? C.muted : item.tone === 'ink' ? C.ink : tone;
  const vmax = Math.round(70 * s);
  const vs = fit(ctx, item.value, 800, vmax, Math.round(36 * s), w - 64 * s);
  ctx.fillText(item.value, x + 32 * s, y + 56 * s + (vmax - vs) * 0.55);   // si encoge, queda centrado
  if (pill) {
    ctx.font = `800 ${Math.round(18 * s)}px ${FONT}`;
    const pw = ctx.measureText(pill).width + pill.length * 1.6 * s + 30 * s, ph = 36 * s;
    const px = x + w - pw - 16 * s, py = y + 14 * s;
    rr(ctx, px, py, pw, ph, ph / 2); ctx.fillStyle = C.pillBg; ctx.fill();
    if (C.hard) { ctx.lineWidth = 2.5 * s; ctx.strokeStyle = C.boxLine; ctx.stroke(); }
    ctx.fillStyle = C.pill; ctx.textBaseline = 'middle';
    spaced(ctx, pill, px + pw / 2, py + ph / 2 + 1 * s, 1.6 * s, 'center');
    ctx.textBaseline = 'top';
  }
}

function dashed(ctx, x1, y1, x2, y2, s) {
  ctx.save();
  ctx.setLineDash([18 * s, 12 * s]); ctx.lineWidth = 3.5 * s; ctx.lineCap = 'round'; ctx.strokeStyle = C.dash;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}

/* ---------- decoración por tema (sobre el papel, bajo el contenido) ---------- */

function corners(ctx, x1, y1, x2, y2, len, lw, colors) {
  const k = [[x1, y1, 1, 1], [x2, y1, -1, 1], [x1, y2, 1, -1], [x2, y2, -1, -1]];
  k.forEach(([x, y, dx, dy], i) => {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(dx > 0 ? x : x - len, dy > 0 ? y : y - lw, len, lw);
    ctx.fillRect(dx > 0 ? x : x - lw, dy > 0 ? y : y - len, lw, len);
  });
}

function glowBlob(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function band(ctx, y, W, h, stops) {
  const g = ctx.createLinearGradient(0, 0, W, 0);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  ctx.fillStyle = g; ctx.fillRect(0, y, W, h);
}

function glint(ctx, x, y, r, color) {            // destello de cuatro puntas
  ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}

function octagon(ctx, x1, y1, x2, y2, k) {       // rectángulo con las esquinas biseladas (talla esmeralda)
  ctx.beginPath();
  ctx.moveTo(x1 + k, y1); ctx.lineTo(x2 - k, y1); ctx.lineTo(x2, y1 + k); ctx.lineTo(x2, y2 - k);
  ctx.lineTo(x2 - k, y2); ctx.lineTo(x1 + k, y2); ctx.lineTo(x1, y2 - k); ctx.lineTo(x1, y1 + k); ctx.closePath();
}

function star8(ctx, x, y, r) {                   // estrella de ocho puntas (dos cuadrados cruzados) de la celosía
  ctx.moveTo(x + r, y);
  for (let k = 1; k <= 16; k++) { const a = k * Math.PI / 8, q = k % 2 ? r * 0.765 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  ctx.closePath();
}

/** Arco de herradura apuntado: lados en cx ± hw desde `yb` hasta el arranque `ys`, clave en `ya`. */
function archPath(ctx, cx, hw, ya, ys, yb) {
  const rise = ys - ya;
  ctx.beginPath();
  ctx.moveTo(cx - hw, yb); ctx.lineTo(cx - hw, ys);
  ctx.bezierCurveTo(cx - hw, ys - rise * 0.62, cx - hw * 0.36, ya + rise * 0.16, cx, ya);
  ctx.bezierCurveTo(cx + hw * 0.36, ya + rise * 0.16, cx + hw, ys - rise * 0.62, cx + hw, ys);
  ctx.lineTo(cx + hw, yb);
}

/** Rama de laurel sobre un arco (ángulos a0 → a1, las hojas miran hacia la punta). */
function laurelBranch(ctx, cx, cy, R, a0, a1, s, fill, berry) {
  const n = 12, dir = Math.sign(a1 - a0);
  ctx.strokeStyle = fill; ctx.lineWidth = 2.6 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1, dir < 0); ctx.stroke();
  ctx.fillStyle = fill;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), a = a0 + (a1 - a0) * t, k = 1 - 0.4 * t;
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R, tang = a + dir * Math.PI / 2;
    for (const side of [1, -1]) {
      const ang = tang + side * 0.62, L = 15 * s * k;
      ctx.beginPath(); ctx.ellipse(x + Math.cos(ang) * L * 0.95, y + Math.sin(ang) * L * 0.95, L, 5.4 * s * k, ang, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tx = cx + Math.cos(a1) * R, ty = cy + Math.sin(a1) * R, ta = a1 + dir * Math.PI / 2;
  ctx.beginPath(); ctx.ellipse(tx + Math.cos(ta) * 9 * s, ty + Math.sin(ta) * 9 * s, 10 * s, 3.8 * s, ta, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = berry;
  for (const t of [0.22, 0.5, 0.74]) {
    const a = a0 + (a1 - a0) * t + dir * 0.05, r = R - 17 * s;
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3.6 * s * (1 - 0.3 * t), 0, Math.PI * 2); ctx.fill();
  }
}

/** Ensō: trazo de pincel que nace grueso, adelgaza y deja el círculo abierto; cerdas secas al final. */
function enso(ctx, cx, cy, r, w, a0, span, color, dry, rand) {
  const n = 140, outer = [], inner = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + span * t;
    const ww = w * (t < 0.06 ? 0.6 + t / 0.06 * 0.4 : 1 - 0.72 * Math.pow((t - 0.06) / 0.94, 1.8)) * (0.94 + rand() * 0.12);
    const q = r + Math.sin(t * 7 + 0.5) * w * 0.12;
    outer.push([cx + Math.cos(a) * (q + ww / 2), cy + Math.sin(a) * (q + ww / 2)]);
    inner.push([cx + Math.cos(a) * (q - ww / 2), cy + Math.sin(a) * (q - ww / 2)]);
  }
  ctx.fillStyle = color; ctx.beginPath();
  outer.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  inner.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = dry; ctx.lineCap = 'round';
  for (let j = 0; j < 7; j++) {
    const off = (rand() - 0.5) * w * 0.6, from = 0.45 + rand() * 0.3;
    ctx.lineWidth = (0.8 + rand() * 1.4) * w / 22;
    ctx.beginPath(); ctx.arc(cx, cy, r + off, a0 + span * from, a0 + span * (from + 0.12 + rand() * 0.25)); ctx.stroke();
  }
}

/** Olas seigaiha: cada abanico tapa al de atrás (capa aparte para no borrar el papel). */
function seigaiha(ctx, y0, W, h, r, color, lw) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(W); c.height = Math.ceil(h);
  const g = c.getContext('2d');
  g.lineWidth = lw; g.strokeStyle = color;
  for (let row = 0, y = r * 0.6; y < h + r; row++, y += r / 2) {
    for (let x = (row % 2) * r; x < W + r; x += r * 2) {
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'source-over';
      for (const k of [1, 0.7, 0.4]) { g.beginPath(); g.arc(x, y, r * k - lw, Math.PI, 0); g.stroke(); }
    }
  }
  g.globalCompositeOperation = 'destination-in';  // se desvanece hacia arriba
  const f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(0.6, 'rgba(0,0,0,1)');
  g.fillStyle = f; g.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(c, 0, y0);
}

/** Greca griega entre x1 y x2 (módulo 24×16 escalado a `hb` de alto), centrada. */
function meander(ctx, x1, x2, y, hb, color, lw) {
  const k = hb / 16, u = 24 * k, n = Math.floor((x2 - x1) / u), x0 = (x1 + x2) / 2 - n * u / 2;
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(x0, y + 1.2 * k); ctx.lineTo(x0 + n * u, y + 1.2 * k);
  ctx.moveTo(x0, y + 14.8 * k); ctx.lineTo(x0 + n * u, y + 14.8 * k);
  for (let i = 0, x = x0; i < n; i++, x += u) {
    ctx.moveTo(x + 3 * k, y + 14.8 * k); ctx.lineTo(x + 3 * k, y + 4.2 * k); ctx.lineTo(x + 17 * k, y + 4.2 * k);
    ctx.lineTo(x + 17 * k, y + 11.5 * k); ctx.lineTo(x + 8.5 * k, y + 11.5 * k); ctx.lineTo(x + 8.5 * k, y + 7.6 * k); ctx.lineTo(x + 13 * k, y + 7.6 * k);
  }
  ctx.stroke();
}

/** Veta de mármol: recorrido que serpentea en diagonal. */
function vein(ctx, x, y, ang, steps, step, w, color, rand) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  for (let i = 0; i < steps; i++) { ang += (rand() - 0.5) * 0.55; x += Math.cos(ang) * step; y += Math.sin(ang) * step; ctx.lineTo(x, y); }
  ctx.stroke();
}

/**
 * Papel entre `top` y `bottom` (franja del tema en su borde superior); marcos y esquinas entre `frameTop` y `frameBottom`.
 * `below`: talón debajo del afiche (su borde libre es el inferior). `slot`: centro del número (cx, numY, numH) y del QR (qx, qy, QR).
 */
function deco(ctx, { W, top, bottom, frameTop, frameBottom, s, rand, below, slot }) {
  const h = bottom - top;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, top, W, h); ctx.clip();
  switch (C.deco) {
    case 'neon': {                                   // rejilla tenue + línea de neón + esquinas HUD
      ctx.fillStyle = 'rgba(0,240,255,.05)';
      for (let x = 0; x < W; x += 48 * s) ctx.fillRect(x, top, 1.5 * s, h);
      for (let y = top; y < bottom; y += 48 * s) ctx.fillRect(0, y, W, 1.5 * s);
      glowBlob(ctx, W * 0.15, bottom, 420 * s, 'rgba(255,43,214,.16)');
      glowBlob(ctx, W * 0.9, top, 380 * s, 'rgba(0,240,255,.12)');
      ctx.shadowColor = '#ff2bd6'; ctx.shadowBlur = 18 * s;
      band(ctx, top, W, 5 * s, ['#ff2bd6', '#00f0ff', '#ff2bd6']);
      ctx.shadowBlur = 10 * s; ctx.shadowColor = '#00f0ff';
      corners(ctx, 18 * s, frameTop, W - 18 * s, frameBottom, 44 * s, 4 * s, ['#ff2bd6', '#00f0ff', '#00f0ff', '#ff2bd6']);
      break;
    }
    case 'royal': {                                  // marco doble de oro + esquinas déco
      glowBlob(ctx, W / 2, top, 700 * s, 'rgba(247,215,116,.10)');
      band(ctx, top, W, 6 * s, ['#8a6420', '#f7d774', '#fff6d0', '#d4a437', '#8a6420']);
      const fy = frameTop, fb = frameBottom;
      ctx.strokeStyle = 'rgba(212,164,55,.75)'; ctx.lineWidth = 2.5 * s;
      ctx.strokeRect(16 * s, fy, W - 32 * s, fb - fy);
      ctx.strokeStyle = 'rgba(212,164,55,.35)'; ctx.lineWidth = 1.2 * s;
      ctx.strokeRect(24 * s, fy + 8 * s, W - 48 * s, fb - fy - 16 * s);
      ctx.strokeStyle = '#d4a437'; ctx.lineWidth = 2.5 * s;
      for (const [x, y, a] of [[16 * s, fy, 0], [W - 16 * s, fy, 0.5], [W - 16 * s, fb, 1], [16 * s, fb, 1.5]]) {
        ctx.beginPath(); ctx.arc(x, y, 20 * s, a * Math.PI, (a + 0.5) * Math.PI); ctx.stroke();
      }
      break;
    }
    case 'candy': {                                  // medios tonos + franja de carnaval
      ctx.fillStyle = 'rgba(255,46,136,.10)';
      for (let y = top + 20 * s, r = 0; y < bottom; y += 22 * s, r++) {
        for (let x = (r % 2) * 11 * s; x < W; x += 22 * s) { ctx.beginPath(); ctx.arc(x, y, 3.2 * s, 0, Math.PI * 2); ctx.fill(); }
      }
      const cols = ['#ff2e88', '#ffd000', '#00c2ff', '#00d26a', '#7c4dff', '#ff7a00'];
      const sw = 48 * s;
      for (let x = -sw, i = 0; x < W + sw; x += sw, i++) {
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + sw, top); ctx.lineTo(x + sw - 14 * s, top + 9 * s); ctx.lineTo(x - 14 * s, top + 9 * s); ctx.fill();
      }
      ctx.fillStyle = '#141414'; ctx.fillRect(0, top + 9 * s, W, 4 * s);
      break;
    }
    case 'aurora': {                                 // velos de aurora + estrellas
      glowBlob(ctx, W * 0.18, top + 40 * s, 520 * s, 'rgba(94,255,196,.20)');
      glowBlob(ctx, W * 0.55, top - 40 * s, 420 * s, 'rgba(122,168,255,.16)');
      glowBlob(ctx, W * 0.92, bottom, 520 * s, 'rgba(193,139,255,.20)');
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.15 + rand() * 0.55})`;
        ctx.beginPath(); ctx.arc(rand() * W, top + rand() * h, (0.6 + rand() * 1.6) * s, 0, Math.PI * 2); ctx.fill();
      }
      band(ctx, top, W, 4 * s, ['rgba(94,255,196,0)', '#5effc4', '#7aa8ff', '#c18bff', 'rgba(193,139,255,0)']);
      break;
    }
    case 'fire': {                                   // resplandor de lava + veta incandescente + brasas
      glowBlob(ctx, W / 2, bottom + 60 * s, 760 * s, 'rgba(255,90,0,.30)');
      glowBlob(ctx, W * 0.08, bottom, 380 * s, 'rgba(255,30,0,.22)');
      ctx.shadowColor = '#ff6a00'; ctx.shadowBlur = 20 * s;
      band(ctx, top, W, 5 * s, ['#ff1e00', '#ffc400', '#fff8d6', '#ffc400', '#ff1e00']);
      ctx.shadowBlur = 8 * s;
      for (let i = 0; i < 46; i++) {
        const y = top + h * (0.35 + rand() * 0.65);
        ctx.fillStyle = rand() < 0.5 ? 'rgba(255,196,0,.75)' : 'rgba(255,106,0,.65)';
        ctx.beginPath(); ctx.arc(rand() * W, y, (1 + rand() * 2.6) * s, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'chrome': {                                 // acero cepillado + reflejo + franja holográfica
      for (let y = top; y < bottom; y += 2 * s) {
        const v = rand() < 0.5 ? 255 : 0;
        ctx.fillStyle = `rgba(${v},${v},${v},${0.03 + rand() * 0.07})`;
        ctx.fillRect(0, y, W, 1 * s);
      }
      const g = ctx.createLinearGradient(W * 0.2, top, W * 0.6, bottom);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(0.55, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, top, W, h);
      band(ctx, top, W, 7 * s, ['#ff9ad5', '#9be7ff', '#b6ffb0', '#fff3a1', '#c7a6ff', '#ff9ad5']);
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(0, top + 7 * s, W, 1.5 * s);
      break;
    }
    case 'emerald': {                                // talla esmeralda: marco octogonal, talla alrededor del QR, luciérnagas
      glowBlob(ctx, W * 0.1, top, 620 * s, 'rgba(22,185,129,.22)');
      glowBlob(ctx, slot.qx, slot.qy, 340 * s, 'rgba(63,215,155,.16)');
      glowBlob(ctx, W * 0.55, bottom + 90 * s, 700 * s, 'rgba(4,120,87,.32)');
      for (let i = 0; i < 38; i++) {
        const x = rand() * W, y = top + rand() * h, r = (1.2 + rand() * 2) * s;
        glowBlob(ctx, x, y, r * 7, 'rgba(217,255,122,.13)');
        ctx.fillStyle = `rgba(244,255,194,${0.4 + rand() * 0.45})`;
        ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
      }
      band(ctx, top, W, 6 * s, ['#046c4a', '#3fd79b', '#f3fff9', '#16b981', '#046c4a']);
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = 'rgba(124,233,191,.72)'; ctx.lineWidth = 2.5 * s;
      octagon(ctx, 16 * s, frameTop, W - 16 * s, frameBottom, 30 * s); ctx.stroke();
      ctx.strokeStyle = 'rgba(124,233,191,.26)'; ctx.lineWidth = 1.2 * s;
      octagon(ctx, 25 * s, frameTop + 9 * s, W - 25 * s, frameBottom - 9 * s, 26 * s); ctx.stroke();
      const hw = slot.QR / 2 + 50 * s, qt = slot.qy - slot.QR / 2 - 28 * s, qb = slot.qy + slot.QR / 2 + 92 * s;
      ctx.strokeStyle = 'rgba(124,233,191,.55)'; ctx.lineWidth = 2 * s;
      octagon(ctx, slot.qx - hw, qt, slot.qx + hw, qb, 40 * s); ctx.stroke();
      ctx.strokeStyle = 'rgba(124,233,191,.2)'; ctx.lineWidth = 1.2 * s;
      octagon(ctx, slot.qx - hw + 8 * s, qt + 8 * s, slot.qx + hw - 8 * s, qb - 8 * s, 36 * s); ctx.stroke();
      for (const [x, y, r] of [[slot.qx - hw + 40 * s, qt, 16], [slot.qx + hw, qt + 40 * s, 11], [W - 16 * s - 30 * s, frameTop, 18], [16 * s, frameBottom - 30 * s, 13]]) {
        glowBlob(ctx, x, y, r * 2.4 * s, 'rgba(181,245,214,.35)'); glint(ctx, x, y, r * s, 'rgba(240,255,248,.95)');
      }
      break;
    }
    case 'atlantis': {                               // rayos de sol bajo el agua, luz cáustica, anillos de la Atlántida, burbujas
      glowBlob(ctx, W * 0.5, top - 80 * s, 1000 * s, 'rgba(170,232,255,.16)');
      for (let i = 0; i < 10; i++) {
        const x = W * (i / 10) + rand() * 80 * s, w0 = (18 + rand() * 34) * s, sk = (150 + rand() * 90) * s;
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, `rgba(190,236,255,${0.07 + rand() * 0.07})`); g.addColorStop(1, 'rgba(190,236,255,0)');
        ctx.fillStyle = g; ctx.beginPath();
        ctx.moveTo(x, top); ctx.lineTo(x + w0, top); ctx.lineTo(x + w0 * 2.4 + sk, bottom); ctx.lineTo(x + sk, bottom); ctx.fill();
      }
      const cell = 66 * s, cols = Math.ceil(W / cell) + 2, rows = Math.ceil(h / cell) + 2, P = [], Q = [];
      for (let r = 0; r < rows; r++) { P.push([]); for (let c = 0; c < cols; c++) P[r].push([(c - 0.5 + rand() * 0.7) * cell, top + (r - 0.5 + rand() * 0.7) * cell]); }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (const [r2, c2] of [[r, c + 1], [r + 1, c]]) {
        if (r2 < rows && c2 < cols) Q.push([P[r][c], P[r2][c2], (rand() - 0.5) * cell * 0.55, (rand() - 0.5) * cell * 0.55]);
      }
      ctx.lineCap = 'round';
      for (const [lw, al] of [[5 * s, 0.035], [1.6 * s, 0.085]]) {   // más viva arriba, cerca de la superficie
        const cg = ctx.createLinearGradient(0, top, 0, bottom);
        cg.addColorStop(0, `rgba(201,241,255,${al})`); cg.addColorStop(1, `rgba(201,241,255,${al * 0.35})`);
        ctx.lineWidth = lw; ctx.strokeStyle = cg; ctx.beginPath();
        for (const [[x1, y1], [x2, y2], jx, jy] of Q) { ctx.moveTo(x1, y1); ctx.quadraticCurveTo((x1 + x2) / 2 + jx, (y1 + y2) / 2 + jy, x2, y2); }
        ctx.stroke();
      }
      for (let i = 0; i < 26; i++) {
        const x = rand() * W, y = top + h * (0.25 + rand() * 0.75), r = (3 + rand() * 9) * s;
        if (Math.abs(x - slot.qx) < 190 * s && y > slot.qy - 130 * s) continue;   // sin burbujas sobre el QR ni su leyenda
        ctx.strokeStyle = 'rgba(201,241,255,.3)'; ctx.lineWidth = 1.3 * s;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fill();
      }
      band(ctx, top, W, 5 * s, ['#1d4fd8', '#6fd6ff', '#ffffff', '#6fd6ff', '#1d4fd8']);
      ctx.strokeStyle = 'rgba(111,214,255,.5)'; ctx.lineWidth = 2.2 * s;
      rr(ctx, 16 * s, frameTop, W - 32 * s, frameBottom - frameTop, 22 * s); ctx.stroke();
      ctx.strokeStyle = 'rgba(111,214,255,.18)'; ctx.lineWidth = 1.2 * s;
      rr(ctx, 24 * s, frameTop + 8 * s, W - 48 * s, frameBottom - frameTop - 16 * s, 16 * s); ctx.stroke();
      const R0 = slot.QR / 2 + 50 * s;                // anillos concéntricos que se desvanecen antes de la leyenda
      for (const [r, lw, al] of [[R0, 2.6, 0.6], [R0 + 13 * s, 1.4, 0.3], [R0 + 22 * s, 1, 0.16]]) {
        const g = ctx.createLinearGradient(0, slot.qy - r, 0, slot.qy + r);
        g.addColorStop(0, `rgba(111,214,255,${al})`); g.addColorStop(0.72, `rgba(111,214,255,${al})`); g.addColorStop(0.86, 'rgba(111,214,255,0)');
        ctx.strokeStyle = g; ctx.lineWidth = lw * s; ctx.beginPath(); ctx.arc(slot.qx, slot.qy, r, 0, Math.PI * 2); ctx.stroke();
      }
      break;
    }
    case 'arabia': {                                 // atardecer, celosía de estrellas, arco de herradura que enmarca el QR
      glowBlob(ctx, slot.qx, bottom + 30 * s, 560 * s, 'rgba(255,150,40,.30)');
      glowBlob(ctx, W * 0.3, bottom + 160 * s, 820 * s, 'rgba(255,122,26,.20)');
      glowBlob(ctx, W * 0.06, top, 440 * s, 'rgba(156,43,52,.28)');
      const g = 70 * s, r = 20 * s;
      ctx.strokeStyle = 'rgba(255,179,71,.09)'; ctx.lineWidth = 1.4 * s; ctx.beginPath();
      for (let y = top + g / 2; y < bottom + g; y += g) for (let x = g / 2; x < W + g; x += g) {
        star8(ctx, x, y, r);
        ctx.moveTo(x + r, y); ctx.lineTo(x + g - r, y); ctx.moveTo(x, y + r); ctx.lineTo(x, y + g - r);
      }
      ctx.stroke();
      band(ctx, top, W, 6 * s, ['#9c3a0a', '#ff7a1a', '#ffe6b8', '#ff7a1a', '#9c3a0a']);
      ctx.strokeStyle = 'rgba(255,179,71,.62)'; ctx.lineWidth = 2.2 * s; ctx.strokeRect(16 * s, frameTop, W - 32 * s, frameBottom - frameTop);
      ctx.strokeStyle = 'rgba(255,179,71,.24)'; ctx.lineWidth = 1.2 * s; ctx.strokeRect(24 * s, frameTop + 8 * s, W - 48 * s, frameBottom - frameTop - 16 * s);
      ctx.fillStyle = '#ffc46b';
      for (const [x, y] of [[16 * s, frameTop], [W - 16 * s, frameTop], [16 * s, frameBottom], [W - 16 * s, frameBottom]]) { ctx.beginPath(); star8(ctx, x, y, 13 * s); ctx.fill(); }
      const qt = slot.qy - slot.QR / 2, hw = slot.QR / 2 + 62 * s, ya = qt - 46 * s, ys = qt + 26 * s, yb = slot.qy + slot.QR / 2 + 100 * s;
      glowBlob(ctx, slot.qx, ya + 60 * s, 230 * s, 'rgba(255,190,90,.16)');
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,196,107,.62)'; ctx.lineWidth = 2.4 * s; archPath(ctx, slot.qx, hw, ya, ys, yb); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,196,107,.26)'; ctx.lineWidth = 1.2 * s; archPath(ctx, slot.qx, hw - 9 * s, ya + 11 * s, ys + 4 * s, yb); ctx.stroke();
      ctx.fillStyle = '#ffc46b'; ctx.beginPath(); star8(ctx, slot.qx, ya - 2 * s, 7 * s); ctx.fill();
      break;
    }
    case 'granpremio': {                             // pintura amarilla con barniz, bandera a cuadros, chevrones hacia el QR
      const gl = ctx.createLinearGradient(W * 0.4, top, W * 0.7, bottom);
      gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(0.42, 'rgba(255,255,255,.5)'); gl.addColorStop(0.5, 'rgba(255,255,255,.1)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; ctx.fillRect(0, top, W, h);
      ctx.fillStyle = 'rgba(0,0,0,.06)';
      for (let i = 0; i < 9; i++) {
        const y = top + h * (0.1 + rand() * 0.8), x = W * (0.2 + rand() * 0.4), L = (160 + rand() * 320) * s, t = (2 + rand() * 4) * s;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + L, y - L * 0.16); ctx.lineTo(x + L, y - L * 0.16 + t); ctx.lineTo(x, y + t); ctx.fill();
      }
      const q = 11 * s, y0 = below ? bottom - 2 * q : top;
      for (let r = 0; r < 2; r++) for (let x = 0, c = 0; x < W; x += q, c++) {
        ctx.fillStyle = (c + r) % 2 ? '#ffffff' : '#111111'; ctx.fillRect(x, y0 + r * q, q + 0.5, q + 0.5);
      }
      ctx.fillStyle = '#111111'; ctx.fillRect(0, below ? y0 - 2 * s : y0 + 2 * q, W, 2 * s);
      const ft = below ? frameTop : frameTop + 18 * s, fb = below ? frameBottom - 18 * s : frameBottom;
      corners(ctx, 18 * s, ft, W - 18 * s, fb, 46 * s, 5 * s, ['#111111']);
      ctx.lineWidth = 7 * s; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const x = slot.qx + side * (slot.QR / 2 + 22 * s + (2 - i) * 20 * s), w = -side * 14 * s;
          ctx.strokeStyle = `rgba(17,17,17,${[0.9, 0.55, 0.28][2 - i]})`;
          ctx.beginPath(); ctx.moveTo(x, slot.qy - 22 * s); ctx.lineTo(x + w, slot.qy); ctx.lineTo(x, slot.qy + 22 * s); ctx.stroke();
        }
      }
      break;
    }
    case 'samurai': {                                // washi: laca roja, olas seigaiha, ensō de tinta alrededor del QR, pétalos
      glowBlob(ctx, W * 0.92, top, 520 * s, 'rgba(193,18,31,.10)');
      seigaiha(ctx, bottom - 150 * s, W, 150 * s, 30 * s, 'rgba(176,18,29,.17)', 1.6 * s);
      for (let i = 0; i < 14; i++) {
        const x = rand() * W, y = top + rand() * h, r = (7 + rand() * 7) * s, a = rand() * Math.PI * 2;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        ctx.fillStyle = `rgba(255,${150 + Math.round(rand() * 40)},${172 + Math.round(rand() * 28)},${0.45 + rand() * 0.35})`;
        ctx.beginPath(); ctx.moveTo(0, -r);
        ctx.bezierCurveTo(r * 0.95, -r * 0.55, r * 0.7, r * 0.85, 0, r); ctx.bezierCurveTo(-r * 0.7, r * 0.85, -r * 0.95, -r * 0.55, 0, -r);
        ctx.fill(); ctx.restore();
      }
      band(ctx, top, W, 7 * s, ['#6a040f', '#c1121f', '#e3262f', '#c1121f', '#6a040f']);
      ctx.fillStyle = '#1a0d0a'; ctx.fillRect(0, top + 7 * s, W, 2 * s);
      ctx.strokeStyle = 'rgba(176,18,29,.62)'; ctx.lineWidth = 2.2 * s; ctx.strokeRect(16 * s, frameTop, W - 32 * s, frameBottom - frameTop);
      ctx.strokeStyle = 'rgba(26,13,10,.18)'; ctx.lineWidth = 1 * s; ctx.strokeRect(23 * s, frameTop + 7 * s, W - 46 * s, frameBottom - frameTop - 14 * s);
      enso(ctx, slot.qx, slot.qy, slot.QR / 2 + 30 * s, 26 * s, Math.PI * 0.71, Math.PI * 1.58, 'rgba(26,13,10,.88)', 'rgba(250,240,228,.55)', rand);
      break;
    }
    case 'olympus': {                                // mármol, greca en el borde libre, marco de oro, laurel alrededor del QR
      ctx.shadowColor = 'rgba(110,98,80,.25)'; ctx.shadowBlur = 10 * s;
      for (let i = 0; i < 7; i++) vein(ctx, -40 * s, top + rand() * h, -0.4 + rand() * 0.8, 72, 22 * s, (2 + rand() * 6) * s, `rgba(110,98,80,${0.04 + rand() * 0.05})`, rand);
      ctx.shadowBlur = 0;
      for (let i = 0; i < 9; i++) vein(ctx, rand() * W, top + rand() * h, -0.5 + rand(), 18 + Math.round(rand() * 24), 14 * s, (0.8 + rand() * 0.8) * s, `rgba(110,98,80,${0.1 + rand() * 0.08})`, rand);
      for (let i = 0; i < 3; i++) vein(ctx, rand() * W * 0.6, top + rand() * h, -0.3 + rand() * 0.6, 40, 16 * s, 1.3 * s, 'rgba(201,162,63,.42)', rand);
      glowBlob(ctx, slot.cx, slot.numY + slot.numH / 2, 380 * s, 'rgba(255,226,140,.32)');
      band(ctx, top, W, 5 * s, ['#8c6a1c', '#e8c766', '#fff2c2', '#c9a23f', '#8c6a1c']);
      const hb = 14 * s, my = below ? frameBottom - hb + 2 * s : frameTop - 2 * s;
      meander(ctx, 16 * s, W - 16 * s, my, hb, '#b8902f', 1.6 * s);
      const fy1 = below ? frameTop : my + hb / 2, fy2 = below ? my + hb / 2 : frameBottom;
      ctx.strokeStyle = 'rgba(184,144,47,.8)'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(16 * s, fy1); ctx.lineTo(16 * s, fy2); ctx.moveTo(W - 16 * s, fy1); ctx.lineTo(W - 16 * s, fy2);
      if (below) { ctx.moveTo(16 * s, fy1); ctx.lineTo(W - 16 * s, fy1); } else { ctx.moveTo(16 * s, fy2); ctx.lineTo(W - 16 * s, fy2); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(184,144,47,.38)'; ctx.lineWidth = 1 * s;
      ctx.strokeRect(24 * s, (below ? fy1 : my + hb) + 8 * s, W - 48 * s, (below ? my : fy2) - (below ? fy1 : my + hb) - 16 * s);
      const gg = ctx.createLinearGradient(0, slot.qy - 170 * s, 0, slot.qy + 170 * s);
      gg.addColorStop(0, '#f7e3a1'); gg.addColorStop(0.45, '#d4a437'); gg.addColorStop(1, '#8c6a1c');
      ctx.shadowColor = 'rgba(110,81,18,.3)'; ctx.shadowBlur = 3 * s; ctx.shadowOffsetY = 1.5 * s;
      const R = slot.QR / 2 + 58 * s, d2r = Math.PI / 180;
      laurelBranch(ctx, slot.qx, slot.qy, R, 142 * d2r, 228 * d2r, s, gg, '#b8862b');
      laurelBranch(ctx, slot.qx, slot.qy, R, 38 * d2r, -48 * d2r, s, gg, '#b8862b');
      break;
    }
  }
  ctx.restore();
}

/** Número protagonista con el acabado del tema: degradado, brillo, trazo, sombra dura o relieve. */
function drawNumber(ctx, text, cx, y, size, sp, family, weight) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  const chars = [...text], ws = chars.map((c) => ctx.measureText(c).width);
  const x0 = cx - (ws.reduce((a, b) => a + b, 0) + sp * (chars.length - 1)) / 2;
  const each = (fn) => { let x = x0; chars.forEach((c, i) => { fn(c, x, i); x += ws[i] + sp; }); };
  const g = ctx.createLinearGradient(0, y, 0, y + size);
  C.num.forEach((c, i) => g.addColorStop(C.num.length === 1 ? 0 : i / (C.num.length - 1), c));
  const fill = (c, x, i) => { ctx.fillStyle = C.digits ? C.digits[i % C.digits.length] : g; ctx.fillText(c, x, y); };

  if (C.shadow) { ctx.fillStyle = C.shadow; each((c, x) => ctx.fillText(c, x + size * 0.075, y + size * 0.075)); }
  if (C.emboss) { ctx.fillStyle = 'rgba(255,255,255,.95)'; each((c, x) => ctx.fillText(c, x, y + size * 0.03)); }
  if (C.stroke) {
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.07; ctx.strokeStyle = C.stroke;
    each((c, x) => ctx.strokeText(c, x, y));
  }
  if (C.glow) {
    for (const color of C.glow) { ctx.shadowColor = color; ctx.shadowBlur = size * 0.32; each(fill); }
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  }
  each(fill);
  ctx.restore();
}

/* ---------- composición ---------- */

/**
 * Alto del talón: el MISMO de la versión anterior (544 px por cada 1440 de ancho; 568 con sello),
 * así la imagen compartida conserva su tamaño exacto (comprobado en tests/model.test.mjs).
 */
export const stubHeight = (width, stamped) => Math.ceil((stamped ? 568 : 544) * width / 1440);

/**
 * Tope de la imagen compartida: solo actúa con afiches enormes (los de 1440 px salen 1:1, del mismo tamaño de siempre).
 * Más ancho no se ve mejor en WhatsApp (reduce a 1600 o 4096 px) y un canvas así falla en celulares modestos;
 * el área queda bajo el límite de canvas de Safari (16,7 M px).
 */
export const SHARE_MAX_W = 2048;
const MAX_AREA = 15.5e6;
export function posterScale(width, height, stamped) {
  const area = (k) => Math.round(width * k) * (Math.round(height * k) + stubHeight(Math.round(width * k), stamped));
  let k = Math.min(1, SHARE_MAX_W / width);
  if (area(k) > MAX_AREA) k *= Math.sqrt(MAX_AREA / area(k));
  return k;
}

/** Afiche ya decodificado por loadPoster (se reutiliza: una decodificación menos por imagen) o se decodifica aquí. */
async function posterImage(poster) {
  if (poster.im && poster.im.naturalWidth) return { im: poster.im, url: null };
  return decode(poster.blob);
}

/**
 * @param poster  afiche descargado (loadPoster): blob original + medidas
 * @param m       modelo (toModel)
 * @param opts.logo imagen apta para canvas (o null)   @param opts.theme id del tema (B7)
 */
export async function buildPosterTicket(poster, m, { logo = null, quality = 0.95, theme = m.brand.theme } = {}) {
  const d = stubData(m);
  const th = palette(theme);
  C = th.stub;
  const DISPLAY = `"${th.font.family}", ${FONT}`;
  const { im, url } = await posterImage(poster);
  const k = posterScale(poster.width, poster.height, d.stamp);
  const W = Math.round(poster.width * k), P = Math.round(poster.height * k), s = W / 1440;
  const rand = rng(Number(d.number) * 7919 + 17 || 1);

  let qr = null;
  if (d.url) {
    try {
      const { default: qrcode } = await import('./vendor/qrcode.js');
      qr = qrcode(0, 'M'); qr.addData(d.url); qr.make();
    } catch { qr = null; }
  }

  // ---- medidas: el talón conserva el alto de la versión anterior → la imagen mide exactamente lo mismo ----
  // Notificaciones!C7 «Inferior» (brand.stubPos 'bottom'): talón debajo del afiche; si no, arriba. La franja de la
  // perforación (26 px) queda siempre del lado del afiche. Contenido (px a 1440, desde su origen O): encabezado 30–92
  // · PARTICIPANTE 120 · nombre 147 (casilla de 66) · DIRECCIÓN/TELÉFONO 233, valores 260 (casilla de 50)
  // · abonos/saldo 322–470. Con sello, +24 de aire al final.
  const sz = (n) => Math.round(n * s);
  const SH = stubHeight(W, d.stamp);              // alto del papel
  const H = SH + P;
  const below = m.brand.stubPos === 'bottom';
  const Y = below ? P : 0;                        // borde superior del papel
  const edgeY = below ? Y : Y + SH;               // borde del papel que toca el afiche
  const perfY = below ? Y + 26 * s : Y + SH - 26 * s;   // perforación horizontal
  const O = below ? perfY : Y;                    // origen del contenido
  const PAD = 56 * s;
  const RP = 372 * s, xv = W - RP;                // talón desprendible (número + QR), perforación vertical
  const LX = PAD, LW = xv - PAD - 44 * s;         // columna de datos
  const top = O + 30 * s, LOGO = 62 * s, ruleY = O + 106 * s;
  const fY = O + 120 * s, nameY = O + 147 * s;    // participante
  const aY = O + 233 * s, vY = O + 260 * s;       // dirección / teléfono
  const boxY = O + 322 * s, boxH = 148 * s;       // abonos / saldo

  // talón derecho: número arriba; QR centrado en lo que queda hasta el pie de los recuadros (se mide antes de decorar
  // para que el adorno del tema rodee el QR)
  const cx = xv + RP / 2, NB = 96 * s;
  const nRule = top + 34 * s + NB + 10 * s;
  const QR = 200 * s, qBlock = QR + 88 * s;       // marco + QR + leyenda + huella
  const qTop = nRule + 4 * s;
  const qy = qTop + Math.max(8 * s, (boxY + boxH - qTop - qBlock) / 2) + 10 * s;

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });

  // ---- afiche 1:1 (debajo del talón; encima con «Inferior»); reducido solo si es enorme ----
  if (k === 1) { ctx.imageSmoothingEnabled = false; ctx.drawImage(im, 0, below ? 0 : SH); }
  else { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, 0, below ? 0 : SH, W, P); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (url) URL.revokeObjectURL(url);

  // muescas: tono del borde del afiche que toca el talón, oscurecido (armoniza con el arte)
  let notch = '#121318';
  try {
    const px = ctx.getImageData(0, below ? P - 6 : SH, W, 6).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < px.length; i += 16) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
    notch = `rgb(${Math.round(r / n * 0.28)},${Math.round(g / n * 0.28)},${Math.round(b / n * 0.28)})`;
  } catch { /* tono por defecto */ }

  // ---- papel ----
  const pg = ctx.createLinearGradient(0, Y, 0, Y + SH);
  pg.addColorStop(0, C.paper[0]); pg.addColorStop(1, C.paper[1]);
  ctx.fillStyle = pg; ctx.fillRect(0, Y, W, SH);
  ctx.fillStyle = C.panel;                        // talón desprendible, un tono distinto (del lado contrario al afiche)
  if (below) ctx.fillRect(xv, perfY, RP, H - perfY); else ctx.fillRect(xv, Y, RP, perfY - Y);
  paperTexture(ctx, 0, Y, W, SH, rand);
  deco(ctx, { W, top: Y, bottom: Y + SH, frameTop: below ? perfY + 14 * s : Y + 12 * s, frameBottom: below ? H - 14 * s : perfY - 22 * s, s, rand,
    below, slot: { cx, numY: top + 34 * s, numH: NB, qx: cx, qy: qy + QR / 2, QR } });
  const sh = ctx.createLinearGradient(0, edgeY, 0, edgeY + (below ? 14 : -14) * s);   // sombra del afiche en la unión
  sh.addColorStop(0, 'rgba(0,0,0,.12)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh; ctx.fillRect(0, below ? edgeY : edgeY - 14 * s, W, 14 * s);
  microLine(ctx, `${d.company.toUpperCase()}   •   BOLETA N.º ${d.number}   •   ORIGINAL VERIFICABLE EN LÍNEA`, (edgeY + perfY) / 2, W, sz(11), C.micro);

  // ---- perforaciones ----
  const NR = 24 * s;
  ctx.fillStyle = notch;
  for (const [cx, cy] of [[0, perfY], [W, perfY], [xv, below ? H : 0]]) { ctx.beginPath(); ctx.arc(cx, cy, NR, 0, Math.PI * 2); ctx.fill(); }
  dashed(ctx, NR + 16 * s, perfY, W - NR - 16 * s, perfY, s);
  if (below) dashed(ctx, xv, perfY + 30 * s, xv, H - NR - 16 * s, s);
  else dashed(ctx, xv, NR + 16 * s, xv, perfY - 30 * s, s);

  // ---- encabezado compacto: logo + empresa ----
  ctx.save();
  rr(ctx, LX, top, LOGO, LOGO, 16 * s); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
  ctx.clip();
  if (logo) contain(ctx, logo, LX + 7 * s, top + 7 * s, LOGO - 14 * s, LOGO - 14 * s);
  ctx.restore();
  if (!logo) monogram(ctx, d.company.charAt(0).toUpperCase(), LX + LOGO / 2, top + LOGO / 2, LOGO * 0.32, C.accent);
  const tx = LX + LOGO + 22 * s, tw = LW - LOGO - 22 * s;
  const kicker = 'COMPROBANTE OFICIAL DE PARTICIPACIÓN';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.accent; fit(ctx, kicker, 800, sz(16), sz(12), tw - kicker.length * 3 * s);
  spaced(ctx, kicker, tx, top + 3 * s, 3 * s);
  ctx.fillStyle = C.ink;
  fit(ctx, d.company, th.font.title, sz(40), sz(24), tw, DISPLAY);
  ctx.fillText(ellipsis(ctx, d.company, tw), tx, top + 24 * s);

  ctx.fillStyle = C.rule;
  ctx.fillRect(LX, ruleY, LW, 2 * s);

  // ---- datos del participante: casillas fijas con la letra más grande que quepa ----
  const aw = LW * 0.64, phX = LX + LW * 0.68, phW = LX + LW - phX;
  const name = textBlock(ctx, d.participant, { weight: 800, max: sz(64), one: sz(44), two: sz(31), min: sz(26), width: LW });
  const addr = textBlock(ctx, d.address, { weight: 600, max: sz(42), one: sz(30), two: sz(24), min: sz(20), width: aw });
  const phone = textBlock(ctx, d.phone, { weight: 700, max: sz(42), one: sz(28), min: sz(28), width: phW, lines: 1 });
  const label = (t, x, y) => { ctx.fillStyle = C.label; ctx.font = `800 ${sz(22)}px ${FONT}`; ctx.textAlign = 'left'; spaced(ctx, t, x, y, 3.6 * s); };
  const write = (b, x, y, lh) => { ctx.fillStyle = C.ink; ctx.font = b.font; b.lines.forEach((l, i) => ctx.fillText(l, x, y + i * b.size * lh)); };
  label('PARTICIPANTE', LX, fY);
  write(name, LX, nameY, 1.06);
  label('DIRECCIÓN', LX, aY);
  write(addr, LX, vY, 1.08);
  label('TELÉFONO', phX, aY);
  write(phone, phX, vY, 1.08);

  // ---- abonos / saldo ----
  const gap = 24 * s, bw = (LW - gap) / 2;
  const pill = d.progress && !d.stamp ? `${d.progress.pct} % PAGADO` : '';
  amountBox(ctx, LX, boxY, bw, boxH, d.paid, pill, s);
  amountBox(ctx, LX + bw + gap, boxY, bw, boxH, d.stamp ? { ...d.due, label: 'SALDO' } : d.due, '', s);   // con sello: etiqueta corta que el sello no tapa

  // ---- talón derecho: número arriba; QR centrado en lo que queda hasta el pie de los recuadros ----
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.label; ctx.font = `800 ${sz(22)}px ${FONT}`;
  spaced(ctx, 'BOLETA N.º', cx, top + 2 * s, 5 * s, 'center');
  const nw = th.font.canvasNum || th.font.num;
  const ns = fit(ctx, d.number, nw, sz(96), sz(56), (RP - 72 * s) * (C.numFit || 1), DISPLAY);   // numFit: fuentes anchas o en cursiva
  drawNumber(ctx, d.number, cx, top + 34 * s + (NB - ns) / 2, ns, 6 * s, DISPLAY, nw);
  ctx.fillStyle = C.accent; ctx.fillRect(cx - 28 * s, nRule, 56 * s, 4 * s);
  if (qr) {
    rr(ctx, cx - QR / 2 - 10 * s, qy - 10 * s, QR + 20 * s, QR + 20 * s, 14 * s);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
    drawQr(ctx, qr, cx - QR / 2, qy, QR);
  }
  const scan = 'ESCANEA PARA VERIFICAR';
  ctx.fillStyle = C.accent; fit(ctx, scan, 800, sz(17), sz(12), RP - 44 * s - scan.length * 2.2 * s);
  spaced(ctx, scan, cx, qy + QR + 30 * s, 2.2 * s, 'center');
  if (d.fingerprint) {
    ctx.fillStyle = C.text; ctx.textAlign = 'center';
    fit(ctx, d.fingerprint, 600, sz(20), sz(13), RP - 44 * s, MONO);
    ctx.fillText(d.fingerprint, cx, qy + QR + 58 * s);
  }

  // ---- sello CANCELADO (saldo 0), sobre el recuadro del saldo ----
  if (d.stamp) {
    const R = 104 * s, st = stamp(d, logo, R, rand);
    ctx.save();
    ctx.translate(LX + bw + gap + bw * 0.74, boxY + boxH * 0.62);
    ctx.rotate(-0.2);
    ctx.globalAlpha = C.dark ? 0.92 : 0.88;
    ctx.globalCompositeOperation = C.dark ? 'source-over' : 'multiply';
    ctx.drawImage(st, -st.width / 2, -st.height / 2);
    ctx.restore();
    st.width = st.height = 0;
  }

  // ---- exportar: JPEG de alta calidad (igual en todos los celulares) ----
  return exportImage(canvas, m.share.basename, 'poster-ticket', quality);
}

/* ---------- varias boletas (?b=) ---------- */

/**
 * Reparto de las boletas en el talón según cuántas son (medidas a 1440 px de ancho). Con pocas (2–6), casillas grandes
 * en dos columnas, cada una con su QR (abre esa boleta sola, ?t=), como el talón de una boleta. Con más, casillas
 * compactas sin QR (no se podría escanear a ese tamaño) y un solo QR con el enlace de todas junto al participante.
 */
export function multiLayout(n) {
  if (n <= 6) return { cols: 2, gap: 22, qr: 176, label: 20, num: 118, code: 16, status: 18, name: 20 };
  if (n <= 12) return { cols: 3, gap: 18, qr: 0, label: 17, num: 92, code: 15, status: 16, name: 17 };
  if (n <= 30) return { cols: 4, gap: 16, qr: 0, label: 15, num: 74, code: 14, status: 15, name: 15 };
  if (n <= 80) return { cols: 5, gap: 14, qr: 0, label: 0, num: 60, code: 13, status: 14, name: 0 };
  if (n <= 200) return { cols: 6, gap: 12, qr: 0, label: 0, num: 50, code: 0, status: 14, name: 0 };
  return { cols: 8, gap: 10, qr: 0, label: 0, num: 40, code: 0, status: 13, name: 0 };
}

/** Alto de una casilla (px a 1440): el QR manda en las grandes; en las compactas, la pila de textos. */
export function multiCardHeight(L, named) {
  if (L.qr) return 284;
  return 16 + (L.label ? L.label + 8 : 0) + L.num + 8 + (L.code ? L.code + 8 : 0) + L.status + 16 + (named && L.name ? L.name + 10 : 0) + 14;
}

const MULTI_MAX_AREA = 15.5e6;   // px²: por debajo del límite de canvas de Safari (16,7 M); más grande, se reduce todo

function statusPill(ctx, text, cx, y, size, tone, s) {
  if (!text) return;
  ctx.font = `800 ${Math.round(size * s)}px ${FONT}`;
  const pw = ctx.measureText(text).width + text.length * 1.2 * s + 26 * s, ph = (size + 16) * s;
  rr(ctx, cx - pw / 2, y, pw, ph, ph / 2);
  ctx.save(); ctx.globalAlpha = C.dark ? 0.2 : 0.13; ctx.fillStyle = tone; ctx.fill(); ctx.restore();
  ctx.lineWidth = 1.5 * s; ctx.strokeStyle = tone; ctx.globalAlpha = 0.55; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = tone; ctx.textBaseline = 'middle';
  spaced(ctx, text, cx, y + ph / 2 + 1 * s, 1.2 * s, 'center');
  ctx.textBaseline = 'top';
}

/** Una casilla: número del tema, estado (franja y pastilla), código corto y, con pocas boletas, su QR. */
function multiCell(ctx, x, y, w, h, t, L, qr, named, s, DISPLAY, nw) {
  if (C.hard) { rr(ctx, x + 6 * s, y + 6 * s, w, h, 18 * s); ctx.fillStyle = C.boxLine; ctx.fill(); }
  rr(ctx, x, y, w, h, 18 * s);
  ctx.fillStyle = C.box; ctx.fill();
  ctx.lineWidth = (C.hard ? 3.5 : 2) * s; ctx.strokeStyle = C.boxLine; ctx.stroke();
  const tone = t.state === 'paid' ? C.ok : t.state === 'due' ? C.due : C.muted;
  rr(ctx, x, y + 18 * s, 6 * s, h - 36 * s, 3 * s); ctx.fillStyle = tone; ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const QB = L.qr ? (L.qr + 20) * s : 0;
  const bx = x + w - 18 * s - QB, by = y + 18 * s;
  const lx = x + 22 * s, lr = L.qr ? bx - 14 * s : x + w - 16 * s, lw = lr - lx, cx = (lx + lr) / 2;
  if (L.qr) {
    rr(ctx, bx, by, QB, QB, 12 * s); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
    if (qr) drawQr(ctx, qr, bx + 10 * s, by + 10 * s, L.qr * s);
    const qcx = bx + QB / 2, cap = 'ESCANEA PARA VERIFICAR';
    ctx.fillStyle = C.accent; fit(ctx, cap, 800, Math.round(13 * s), Math.round(10 * s), QB);
    spaced(ctx, cap, qcx, by + QB + 13 * s, 1.6 * s, 'center');
    if (t.code) {
      ctx.fillStyle = C.text; fit(ctx, t.code, 700, Math.round(L.code * s), Math.round(11 * s), QB, MONO);
      spaced(ctx, t.code, qcx, by + QB + 34 * s, 1.5 * s, 'center');
    }
  }
  let yy = y + (L.qr ? 26 : 16) * s;
  if (L.label) {
    ctx.fillStyle = C.label; ctx.font = `800 ${Math.round(L.label * s)}px ${FONT}`;
    spaced(ctx, 'BOLETA N.º', cx, yy, L.label * 0.2 * s, 'center');
    yy += (L.label + (L.qr ? 12 : 8)) * s;
  }
  const NS = Math.round(L.num * s);
  const ns = fit(ctx, t.number, nw, NS, Math.round(NS * 0.5), (lw - 24 * s) * (C.numFit || 1), DISPLAY);
  drawNumber(ctx, t.number, cx, yy + (NS - ns) / 2, ns, Math.max(2, L.num * 0.05) * s, DISPLAY, nw);
  yy += NS + (L.qr ? 16 : 8) * s;
  if (!L.qr && L.code && t.code) {
    ctx.fillStyle = C.text; fit(ctx, t.code, 700, Math.round(L.code * s), Math.round(10 * s), lw, MONO);
    spaced(ctx, t.code, cx, yy, 1.2 * s, 'center');
  }
  if (!L.qr && L.code) yy += (L.code + 8) * s;
  const tn = t.state === 'paid' ? C.ok : t.state === 'due' ? C.due : C.muted;
  ctx.font = `800 ${Math.round(L.status * s)}px ${FONT}`;
  statusPill(ctx, t.status && ctx.measureText(t.status).width < lw - 30 * s ? t.status : t.state === 'paid' ? '✓' : t.status ? t.status.split(' ')[0] : '', cx, yy, L.status, tn, s);
  yy += (L.status + 16 + 10) * s;
  if (named && L.name) {
    ctx.fillStyle = C.ink; ctx.font = `700 ${Math.round(L.name * s)}px ${FONT}`;
    ctx.fillText(ellipsis(ctx, t.name, lw - 8 * s), cx, yy);
  }
}

/**
 * Imagen compartida de VARIAS boletas (?b=): un talón con todas (casillas pequeñas con número, estado y código; con
 * pocas, también su QR) + el afiche B2 a tamaño real, separados por la perforación. C7 decide arriba o abajo, como con
 * una boleta. Sin afiche, solo el talón. El ancho es el del afiche y el alto crece con las boletas (la imagen de UNA
 * boleta no cambia). Si fuera más grande de lo que un celular puede dibujar, se reduce entera.
 */
export async function buildPosterTickets(poster, m, { logo = null, quality = 0.95, theme = m.brand.theme } = {}) {
  const d = multiStubData(m);
  const th = palette(theme);
  C = th.stub;
  const DISPLAY = `"${th.font.family}", ${FONT}`;
  const nw = th.font.canvasNum || th.font.num;
  const L = multiLayout(d.count), named = !d.holder;
  const dec = poster ? await posterImage(poster) : null;
  let qrcode = null;
  try { ({ default: qrcode } = await import('./vendor/qrcode.js')); } catch { qrcode = null; }
  const mkQr = (url, level) => { if (!qrcode || !url) return null; try { const q = qrcode(0, level); q.addData(url); q.make(); return q; } catch { return null; } };
  const cellQr = L.qr ? d.tickets.map((t) => mkQr(t.url, 'M')) : [];
  const master = !L.qr && d.url.length <= 420 ? mkQr(d.url, 'L') : null;   // muy largo: no se podría escanear

  // ---- medidas (a 1440 px; × s) ----
  const geo = (W) => {
    const s = W / 1440, P = dec ? Math.round(poster.height * W / poster.width) : 0;
    const CW = W - 112 * s, ch = multiCardHeight(L, named) * s, gap = L.gap * s;
    const cw = (CW - (L.cols - 1) * gap) / L.cols, rows = Math.ceil(d.count / L.cols);
    const hy = 120 * s, MQ = 170 * s, MB = MQ + 24 * s;
    const block = Math.max(d.holder ? 198 * s : 80 * s, master ? MB + 58 * s : 0);
    const gy = hy + block + 30 * s, gridH = rows * ch + (rows - 1) * gap;
    const ty = gy + gridH + 30 * s, boxH = 148 * s;
    const content = ty + boxH + (d.fingerprint ? 34 : 0) * s + (d.stamp ? 68 : 44) * s;   // huella: renglón propio dentro del marco
    const SH = Math.ceil(content + (dec ? 26 * s : 0));
    return { W, s, P, CW, ch, cw, gap, rows, hy, MQ, MB, gy, ty, boxH, SH, H: SH + P };
  };
  let g = geo(dec ? poster.width : 1440);
  if (g.W * g.H > MULTI_MAX_AREA) g = geo(Math.floor(g.W * Math.sqrt(MULTI_MAX_AREA / (g.W * g.H))));
  const { W, s, P, CW, ch, cw, gap, hy, MQ, MB, gy, ty, boxH, SH, H } = g;
  const sz = (n) => Math.round(n * s);
  const below = !!dec && m.brand.stubPos === 'bottom';
  const Y = below ? P : 0;
  const edgeY = below ? Y : Y + SH;
  const perfY = below ? Y + 26 * s : Y + SH - 26 * s;
  const O = below ? perfY : Y;
  const LX = 56 * s;
  const rand = rng(d.tickets.reduce((a, t) => a + Number(t.number), 0) * 7919 + d.count * 131 + 17);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });

  // ---- afiche (1:1 salvo que haya hecho falta reducir) ----
  let notch = '#121318';
  if (dec) {
    const py = below ? 0 : SH;
    if (W === poster.width) { ctx.imageSmoothingEnabled = false; ctx.drawImage(dec.im, 0, py); }
    else { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(dec.im, 0, py, W, P); }
    if (dec.url) URL.revokeObjectURL(dec.url);
    try {
      const px = ctx.getImageData(0, below ? P - 6 : SH, W, 6).data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < px.length; i += 16) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
      notch = `rgb(${Math.round(r / n * 0.28)},${Math.round(gg / n * 0.28)},${Math.round(b / n * 0.28)})`;
    } catch { /* tono por defecto */ }
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // ---- papel ----
  const pg = ctx.createLinearGradient(0, Y, 0, Y + SH);
  pg.addColorStop(0, C.paper[0]); pg.addColorStop(1, C.paper[1]);
  ctx.fillStyle = pg; ctx.fillRect(0, Y, W, SH);
  paperTexture(ctx, 0, Y, W, SH, rand);
  const OFF = { cx: -1e5, numY: -1e5, numH: 0, qx: -1e5, qy: -1e5, QR: 0 };   // sin talón desprendible: sin adorno del QR
  deco(ctx, { W, top: Y, bottom: Y + SH, frameTop: below ? perfY + 14 * s : Y + 12 * s, frameBottom: below ? H - 14 * s : (dec ? perfY - 22 * s : Y + SH - 12 * s), s, rand, below, slot: OFF });
  if (dec) {
    const sh = ctx.createLinearGradient(0, edgeY, 0, edgeY + (below ? 14 : -14) * s);
    sh.addColorStop(0, 'rgba(0,0,0,.12)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh; ctx.fillRect(0, below ? edgeY : edgeY - 14 * s, W, 14 * s);
    microLine(ctx, `${d.company.toUpperCase()}   •   ${d.count} BOLETAS   •   ORIGINALES VERIFICABLES EN LÍNEA`, (edgeY + perfY) / 2, W, sz(11), C.micro);
    const NR = 24 * s;
    ctx.fillStyle = notch;
    for (const cx of [0, W]) { ctx.beginPath(); ctx.arc(cx, perfY, NR, 0, Math.PI * 2); ctx.fill(); }
    dashed(ctx, NR + 16 * s, perfY, W - NR - 16 * s, perfY, s);
  }

  // ---- encabezado: logo + empresa · «3 BOLETAS» ----
  const top = O + 30 * s, LOGO = 62 * s;
  ctx.save();
  rr(ctx, LX, top, LOGO, LOGO, 16 * s); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
  ctx.clip();
  if (logo) contain(ctx, logo, LX + 7 * s, top + 7 * s, LOGO - 14 * s, LOGO - 14 * s);
  ctx.restore();
  if (!logo) monogram(ctx, d.company.charAt(0).toUpperCase(), LX + LOGO / 2, top + LOGO / 2, LOGO * 0.32, C.accent);
  const pill = `${d.count} BOLETAS`;
  ctx.font = `800 ${sz(20)}px ${FONT}`;
  const pw = ctx.measureText(pill).width + pill.length * 2.4 * s + 40 * s, ph = 46 * s, px = LX + CW - pw;
  rr(ctx, px, top + (LOGO - ph) / 2, pw, ph, ph / 2); ctx.fillStyle = C.pillBg; ctx.fill();
  ctx.lineWidth = (C.hard ? 2.5 : 1.5) * s; ctx.strokeStyle = C.hard ? C.boxLine : C.rule; ctx.stroke();
  ctx.fillStyle = C.pill; ctx.textBaseline = 'middle';
  spaced(ctx, pill, px + pw / 2, top + LOGO / 2 + 1 * s, 2.4 * s, 'center');
  ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  const tx = LX + LOGO + 22 * s, tw = px - 24 * s - tx;
  const kicker = 'COMPROBANTE OFICIAL DE PARTICIPACIÓN';
  ctx.fillStyle = C.accent; fit(ctx, kicker, 800, sz(16), sz(11), tw - kicker.length * 3 * s);
  spaced(ctx, kicker, tx, top + 3 * s, 3 * s);
  ctx.fillStyle = C.ink;
  fit(ctx, d.company, th.font.title, sz(40), sz(22), tw, DISPLAY);
  ctx.fillText(ellipsis(ctx, d.company, tw), tx, top + 24 * s);
  ctx.fillStyle = C.rule;
  ctx.fillRect(LX, O + 106 * s, CW, 2 * s);

  // ---- participante (uno para todas) · QR de todas a la derecha cuando las casillas no llevan el suyo ----
  const LW = master ? CW - MB - 40 * s : CW;
  const label = (t, x, y) => { ctx.fillStyle = C.label; ctx.font = `800 ${sz(22)}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; spaced(ctx, t, x, y, 3.6 * s); };
  const write = (b, x, y, lh) => { ctx.fillStyle = C.ink; ctx.font = b.font; ctx.textAlign = 'left'; b.lines.forEach((l, i) => ctx.fillText(l, x, y + i * b.size * lh)); };
  if (d.holder) {
    const aw = LW * 0.6, phX = LX + LW * 0.64, phW = LX + LW - phX;
    const name = textBlock(ctx, d.holder.participant, { weight: 800, max: sz(60), one: sz(42), two: sz(30), min: sz(26), width: LW });
    const addr = textBlock(ctx, d.holder.address, { weight: 600, max: sz(40), one: sz(30), two: sz(24), min: sz(20), width: aw });
    const phone = textBlock(ctx, d.holder.phone, { weight: 700, max: sz(40), one: sz(28), min: sz(26), width: phW, lines: 1 });
    label('PARTICIPANTE', LX, O + hy);
    write(name, LX, O + hy + 27 * s, 1.06);
    label('DIRECCIÓN', LX, O + hy + 113 * s);
    write(addr, LX, O + hy + 140 * s, 1.08);
    label('CELULAR', phX, O + hy + 113 * s);
    write(phone, phX, O + hy + 140 * s, 1.08);
  } else {
    label('PARTICIPANTES', LX, O + hy);
    ctx.fillStyle = C.ink; fit(ctx, 'Varios · el nombre va en cada boleta', 700, sz(32), sz(22), LW);
    ctx.fillText('Varios · el nombre va en cada boleta', LX, O + hy + 30 * s);
  }
  if (master) {
    const bx = LX + CW - MB, by = O + hy;
    rr(ctx, bx, by, MB, MB, 14 * s); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 2 * s; ctx.strokeStyle = C.rule; ctx.stroke();
    drawQr(ctx, master, bx + 12 * s, by + 12 * s, MQ);
    const cap = 'ESCANEA PARA VERIFICAR', cap2 = `LAS ${d.count} BOLETAS`;   // dos renglones, al ancho del QR
    ctx.fillStyle = C.accent; ctx.textBaseline = 'top';
    fit(ctx, cap, 800, sz(14), sz(10), MB - cap.length * 1.6 * s);
    spaced(ctx, cap, bx + MB / 2, by + MB + 12 * s, 1.6 * s, 'center');
    ctx.fillStyle = C.ink; fit(ctx, cap2, 800, sz(15), sz(10), MB - cap2.length * 1.6 * s);
    spaced(ctx, cap2, bx + MB / 2, by + MB + 32 * s, 1.6 * s, 'center');
  }

  // ---- boletas ----
  for (let i = 0; i < d.count; i++) {
    const r = Math.floor(i / L.cols), c = i % L.cols;
    const inRow = Math.min(L.cols, d.count - r * L.cols);
    const x = LX + (L.cols - inRow) * (cw + gap) / 2 + c * (cw + gap);   // fila incompleta: centrada
    multiCell(ctx, x, O + gy + r * (ch + gap), cw, ch, d.tickets[i], L, cellQr[i] || null, named, s, DISPLAY, nw);
  }

  // ---- valor total / saldo de todas ----
  const bgap = 24 * s, bw = (CW - bgap) / 2;
  amountBox(ctx, LX, O + ty, bw, boxH, d.total, d.total.pill, s);
  amountBox(ctx, LX + bw + bgap, O + ty, bw, boxH, d.stamp ? { ...d.due, label: 'SALDO' } : d.due, d.due.pill, s);
  if (d.fingerprint) {                            // huella de esta emisión (como bajo el QR del talón de una boleta)
    ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `600 ${sz(15)}px ${MONO}`;
    spaced(ctx, `HUELLA ${d.fingerprint}`, W / 2, O + ty + boxH + (d.stamp ? 40 : 18) * s, 1.5 * s, 'center');
  }
  if (d.stamp) {
    const R = 104 * s, st = stamp({ company: d.company, number: '', stampLine: `${d.count} BOLETAS` }, logo, R, rand);
    ctx.save();
    ctx.translate(LX + bw + bgap + bw * 0.74, O + ty + boxH * 0.62);
    ctx.rotate(-0.2);
    ctx.globalAlpha = C.dark ? 0.92 : 0.88;
    ctx.globalCompositeOperation = C.dark ? 'source-over' : 'multiply';
    ctx.drawImage(st, -st.width / 2, -st.height / 2);
    ctx.restore();
    st.width = st.height = 0;
  }

  // ---- exportar: JPEG de alta calidad (igual en todos los celulares) ----
  return exportImage(canvas, m.share.basename, 'poster-tickets', quality);
}
