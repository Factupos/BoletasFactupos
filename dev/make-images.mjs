/** Genera imágenes PNG de prueba (logo, encabezado, afiche) sin dependencias. */
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b) => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, fn) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = fn(x, y);
      const i = y * (w * 4 + 1) + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'logo.png'), png(256, 256, (x, y) => {
  const d = Math.hypot(x - 128, y - 128);
  if (d > 118) return [0, 0, 0, 0];
  const star = Math.abs(Math.sin(Math.atan2(y - 128, x - 128) * 5)) * 40 + 50;
  return d < star ? [255, 200, 40] : [200, 20, 60];
}));
fs.writeFileSync(path.join(out, 'hero.png'), png(800, 450, (x, y) => [clamp(40 + x / 5 + 60 * Math.sin(y / 30)), clamp(20 + y / 3), clamp(120 + 80 * Math.cos(x / 60))]));
fs.writeFileSync(path.join(out, 'poster.png'), png(1440, 1429, (x, y) => {
  const band = Math.floor(y / 120) % 2;
  return band ? [clamp(250 - y / 8), clamp(120 + x / 8), 60] : [30, clamp(60 + x / 6), clamp(140 + y / 10)];
}));
console.log('Imágenes de prueba en', out);
