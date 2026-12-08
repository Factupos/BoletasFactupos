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
import { stubData } from './model.js';
import { rr, contain, spaced, drawQr } from './ticket-image.js';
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

function amountBox(ctx, x, y, w, h, item, pill, s) {
  if (C.hard) { rr(ctx, x + 7 * s, y + 7 * s, w, h, 20 * s); ctx.fillStyle = C.boxLine; ctx.fill(); }
  rr(ctx, x, y, w, h, 20 * s);
  ctx.fillStyle = C.box; ctx.fill();
  ctx.lineWidth = (C.hard ? 4 : 2) * s; ctx.strokeStyle = C.boxLine; ctx.stroke();
  const tone = item.tone === 'ok' ? C.ok : item.tone === 'due' ? C.due : C.muted;
  rr(ctx, x, y + 22 * s, 7 * s, h - 44 * s, 3.5 * s); ctx.fillStyle = tone; ctx.fill();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.label; ctx.font = `800 ${Math.round(22 * s)}px ${FONT}`;
  spaced(ctx, item.label, x + 32 * s, y + 20 * s, 3.4 * s);
  ctx.fillStyle = item.tone === 'muted' ? C.muted : tone;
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

/** Papel entre `top` y `bottom` (franja del tema en su borde superior); marcos y esquinas entre `frameTop` y `frameBottom`. */
function deco(ctx, { W, top, bottom, frameTop, frameBottom, s, rand }) {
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
 * @param poster  afiche descargado (loadPoster): blob original + medidas
 * @param m       modelo (toModel)
 * @param opts.logo imagen apta para canvas (o null)   @param opts.theme id del tema (B7)
 */
export async function buildPosterTicket(poster, m, { logo = null, quality = 0.95, theme = m.brand.theme } = {}) {
  const d = stubData(m);
  const th = palette(theme);
  C = th.stub;
  const DISPLAY = `"${th.font.family}", ${FONT}`;
  const { im, url } = await decode(poster.blob);
  const W = poster.width, P = poster.height, s = W / 1440;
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

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });

  // ---- afiche 1:1 (debajo del talón; encima con «Inferior») ----
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, 0, below ? 0 : SH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  URL.revokeObjectURL(url);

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
  deco(ctx, { W, top: Y, bottom: Y + SH, frameTop: below ? perfY + 14 * s : Y + 12 * s, frameBottom: below ? H - 14 * s : perfY - 22 * s, s, rand });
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
  const cx = xv + RP / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillStyle = C.label; ctx.font = `800 ${sz(22)}px ${FONT}`;
  spaced(ctx, 'BOLETA N.º', cx, top + 2 * s, 5 * s, 'center');
  const nw = th.font.canvasNum || th.font.num, NB = 96 * s;
  const ns = fit(ctx, d.number, nw, sz(96), sz(56), RP - 72 * s, DISPLAY);
  drawNumber(ctx, d.number, cx, top + 34 * s + (NB - ns) / 2, ns, 6 * s, DISPLAY, nw);
  const nRule = top + 34 * s + NB + 10 * s;
  ctx.fillStyle = C.accent; ctx.fillRect(cx - 28 * s, nRule, 56 * s, 4 * s);
  const QR = 200 * s, qBlock = QR + 88 * s;       // marco + QR + leyenda + huella
  const qTop = nRule + 4 * s;
  const qy = qTop + Math.max(8 * s, (boxY + boxH - qTop - qBlock) / 2) + 10 * s;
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
