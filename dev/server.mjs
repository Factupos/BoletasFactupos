/**
 * Servidor local de desarrollo:  npm run dev  →  http://localhost:5173/dev
 *  - Sirve site/ tal cual se publicará.
 *  - /api ejecuta el código REAL de apps-script/src sobre el libro de prueba (dev/fixtures.mjs).
 *  - /assets/config.js se reemplaza para apuntar a /api local.
 *  - /fixtures (con CORS) y /fixtures-nocors (sin CORS: fuerza el proxy de imágenes).
 *  - /demo/ = página de una segunda empresa ficticia (otro libro y otra clave) · /<cliente>/ de clientes.txt.
 *  Opcional: DELAY=1500 npm run dev   (simula la latencia de Apps Script)
 *            IMG_DELAY=22000          (proxy de imágenes lento: red móvil débil bajando un afiche de 1,4 MB)
 *            NOCORS=1                 (afiche B2 y logo sin CORS: todo por el proxy, como con Drive; abrir la
 *                                      boleta en http://127.0.0.1:5173/?t=… para que las imágenes sean de otro origen)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGas } from './gas-runtime.mjs';
import { book, TEST_SECRET, variasB } from './fixtures.mjs';
import { clientPage, parseClients, LIST } from './build-clients.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, '..', 'site');
const FIX = path.join(here, 'fixtures');
const PORT = Number(process.env.PORT || 5173);
const BASE = `http://localhost:${PORT}`;
const DELAY = Number(process.env.DELAY || 0);
const IMG_DELAY = Number(process.env.IMG_DELAY || 0);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

const fetchMap = {};
for (const f of ['logo.png', 'hero.png', 'poster.png']) {
  fetchMap[`${BASE}/fixtures/${f}`] = { type: 'image/png', file: path.join(FIX, f) };
  fetchMap[`${BASE}/fixtures-nocors/${f}`] = { type: 'image/png', file: path.join(FIX, f) };
}
const sheets = book(BASE);
// Sin CORS: abrir la boleta en http://127.0.0.1:5173/?t=… (otro origen que localhost) para que la página no pueda
// leerlas y use el proxy, como con Drive.
if (process.env.NOCORS) for (const i of [1, 3, 4, 5]) sheets.Notificaciones[1][i] = sheets.Notificaciones[1][i].replace('/fixtures/', '/fixtures-nocors/');
// Varias boletas (?b=): participantes ficticios con boletas de 100.000 (abonadas, pagadas o sin abonos)
const P1 = ['Laura Gómez Arango', '310 555 8508', 'Barrio Laureles, Medellín'];
const P2 = ['Andrés Felipe Ruiz', '300 777 1234', 'Cra 70 # 45-12, Envigado'];
const fila = (n, [nombre, tel, dir], paid, due) => [String(n).padStart(4, '0'), '', '80011111', nombre, tel, dir, '', 'K' + (n * 7919 % 99991), '', '', '', paid, due];
function addVarias(b) {
  for (const n of [11, 20, 26]) b.Numero_De_Rifas.push(fila(n, P1, 0, 100000));
  for (let n = 1000; n < 1120; n++) b.Numero_De_Rifas.push(fila(n, P1, n % 3 ? 50000 : 100000, n % 3 ? 50000 : 0));
  for (let n = 2000; n < 2004; n++) b.Numero_De_Rifas.push(fila(n, P2, 100000, 0));
}
addVarias(sheets);
const codeIn = (b, n) => b.Numero_De_Rifas.find((r) => Number(r[0]) === n)[7];
const varias = (b, nums, key, cambia = {}) => variasB(nums.map((n) => [n, n in cambia ? cambia[n] : codeIn(b, n)]), key);
// Segunda empresa ficticia: otro libro, otra clave, otro tema (prueba de varias empresas en una sola API)
const DEMO_ID = '1_libro_demo_solo_local_xxxxxxx', DEMO_KEY = 'clave-demo-solo-local';
const demoBook = book(BASE);
addVarias(demoBook);
demoBook.Configuracion[1][1] = 'Rifas Demo';
demoBook.Notificaciones[6][1] = 4;
const props = { SECRET_KEY: TEST_SECRET, BDG_PAGES_URL: `${BASE}/`, CLIENTE_demo: `${DEMO_ID}|${DEMO_KEY}` };
const gas = createGas({ sheets, books: { [DEMO_ID]: demoBook }, props, fetchMap });
const pageClients = () => new Set(['demo', ...(fs.existsSync(LIST) ? parseClients(fs.readFileSync(LIST, 'utf8')) : [])]);
const devCsp = (html) => String(html).replace("connect-src 'self' https:", `connect-src 'self' https: ${BASE}`);
gas.ctx.BDG_CFG.DEV_LOCALHOST = true;

function devConfig() {
  const src = fs.readFileSync(path.join(SITE, 'assets', 'config.js'), 'utf8');
  return src.replace(/API_URL:\s*'[^']*'/, `API_URL: '${BASE}/api'`);
}

function devIndex() {
  const t = (n, f, c) => gas.ctx.BOLETA_TOKEN(n, f, c);
  const links = [
    ['Pagada (0001) · nombre y dirección largos', `?t=${t('1', '31/12/2027', '000123')}`],
    ['Con saldo (0027)', `?t=${t('27', '31/12/2027', '777')}`],
    ['Solo abonos (0427) · sin vencimiento', `?t=${t('427', '', '4271')}`],
    ['Textos extremos (9999)', `?t=${t('9999', '31/12/2027', '1')}`],
    ['Anulada: código H distinto (0027)', `?t=${t('27', '31/12/2027', '778')}`],
    ['Anulada: no registrada (5555)', `?t=${t('5555', '', 'X')}`],
    ['Vencida', `?t=${t('27', '01/01/2025', '777')}`],
    ['Token alterado', `?t=${t('27', '31/12/2027', '777').replace(/^./, (c) => (c === 'A' ? 'B' : 'A'))}`],
    ['Sin parámetros', ''],
    ['AppSheet ?k=&CD= (0027)', `?k=${gas.ctx.bdgHmacHex_(TEST_SECRET, '0027')}&CD=777`],
    ['AppSheet con Token H distinto (anulada)', `?k=${gas.ctx.bdgHmacHex_(TEST_SECRET, '0027')}&CD=778`],
    ['Heredado ?n=&cd= (desactivado)', '?n=1&cd=123'],
    ['Empresa "demo" (otro libro y clave) · 0027', `demo/?k=${gas.ctx.bdgHmacHex_(DEMO_KEY, '0027')}&CD=777`],
    ['Empresa "demo" con el enlace del libro principal (debe fallar)', `demo/?k=${gas.ctx.bdgHmacHex_(TEST_SECRET, '0027')}&CD=777`],
    ['Varias ?b=: 2 boletas (pagada y con saldo)', `?b=${varias(sheets, [1000, 1001], TEST_SECRET)}`],
    ['Varias ?b=: 3 boletas sin abonos (0011, 0020, 0026)', `?b=${varias(sheets, [11, 20, 26], TEST_SECRET)}`],
    ['Varias ?b=: 8 boletas', `?b=${varias(sheets, Array.from({ length: 8 }, (_, i) => 1000 + i), TEST_SECRET)}`],
    ['Varias ?b=: 15 boletas', `?b=${varias(sheets, Array.from({ length: 15 }, (_, i) => 1000 + i), TEST_SECRET)}`],
    ['Varias ?b=: 100 boletas', `?b=${varias(sheets, Array.from({ length: 100 }, (_, i) => 1000 + i), TEST_SECRET)}`],
    ['Varias ?b=: todas pagadas (sello)', `?b=${varias(sheets, [2000, 2001, 2002, 2003], TEST_SECRET)}`],
    ['Varias ?b=: dos participantes', `?b=${varias(sheets, [27, 1, 2000, 427], TEST_SECRET)}`],
    ['Varias ?b=: una cambió de dueño (CD nuevo → anulado)', `?b=${varias(sheets, [11, 20, 26], TEST_SECRET, { 20: 'OTRO' })}`],
    ['Varias ?b=: firma alterada', `?b=${varias(sheets, [11, 20, 26], TEST_SECRET).replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))}`],
    ['Varias ?b=: largo inválido', `?b=${varias(sheets, [11, 20, 26], TEST_SECRET).slice(1)}`],
    ['Varias ?b=: empresa "demo"', `demo/?b=${varias(demoBook, [11, 20, 26, 1000], DEMO_KEY)}`]
  ];
  const themes = ['Neón 2099', 'Imperio Dorado', 'Carnaval Pop', 'Aurora Boreal', 'Fuego Volcánico', 'Titanio Cromado',
    'Esmeralda Mística', 'Atlántida', 'Mil y Una Noches', 'Gran Premio', 'Samurái Carmesí', 'Olimpo'];
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BoletasDG · dev</title>
<style>body{font:15px system-ui;background:#0b0f1e;color:#e8ecff;max-width:720px;margin:auto;padding:24px}a{color:#7af0ff}li{margin:8px 0}code{color:#9aa3c7}</style>
<h1>BoletasDG · enlaces de prueba</h1><p>API local ejecutando <code>apps-script/src</code> con datos ficticios.</p>
<ul>${links.map(([l, q]) => `<li><a href="/${q}">${l}</a> <code>${q}</code></li>`).join('')}</ul>
<p>Tema (Notificaciones!B7): ${themes.map((x, i) => `<a href="/dev/theme?n=${i + 1}">${x}</a>`).join(' · ')}</p>
<p>Talón del cliente en la imagen (Notificaciones!C7): <a href="/dev/talon?p=Superior">Superior</a> · <a href="/dev/talon?p=Inferior">Inferior</a></p>
<p>«Elige más números» → página del vendedor (B10 = Si · AX2 = página de vendedores; la 0027 es del vendedor 80011111): <a href="/dev/vendedor?on=1">activar</a> · <a href="/dev/vendedor?on=0">quitar</a></p>
<p>En vivo: <a href="/dev/abonar">abonar $5.000 a la 0027</a></p>
<p>Imágenes de prueba (E2/B2): <a href="/dev/images?on=0">quitar</a> · <a href="/dev/images?on=1">poner</a></p>
<p>Control AQ2: <a href="/dev/gate?d=2020-01-01">pausar</a> · <a href="/dev/gate?d=">activar</a></p>`;
}

let devImages = null;
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const send = (code, body, type, extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra }); res.end(body); };
  try {
    if (url.pathname === '/api') {
      if (DELAY) await new Promise((r) => setTimeout(r, DELAY));
      if (IMG_DELAY && url.searchParams.has('img')) await new Promise((r) => setTimeout(r, IMG_DELAY));
      gas.newExecution();
      const out = gas.ctx.bdgHandleApi({ parameter: Object.fromEntries(url.searchParams) });
      return send(200, out.content, 'application/json', { 'Access-Control-Allow-Origin': '*' });
    }
    if (url.pathname === '/dev') { gas.newExecution(); return send(200, devIndex(), 'text/html; charset=utf-8'); }   // enlaces del libro principal
    if (url.pathname === '/dev/theme') { sheets.Notificaciones[6][1] = Number(url.searchParams.get('n')); gas.ctx.bdgLimpiarCache(); return send(302, '', 'text/plain', { Location: '/dev' }); }
    if (url.pathname === '/dev/talon') { sheets.Notificaciones[6][2] = url.searchParams.get('p') || ''; gas.ctx.bdgLimpiarCache(); return send(302, '', 'text/plain', { Location: '/dev' }); }
    if (url.pathname === '/dev/vendedor') {   // B10 = Si (AX2 ficticia ya está): el botón de la 0027 abre la página de su vendedor
      sheets.Notificaciones[9][1] = url.searchParams.get('on') !== '0' ? 'Si' : '';
      gas.ctx.bdgLimpiarCache(); return send(302, '', 'text/plain', { Location: '/dev' });
    }
    if (url.pathname === '/dev/abonar') {   // suma $5.000 a los abonos de la 0027 (probar la actualización en vivo)
      const row = sheets.Numero_De_Rifas.find((r) => String(r[0]).replace(/^0+/, '') === '27');
      if (row) { row[11] = Number(row[11] || 0) + 5000; row[12] = Math.max(0, Number(row[12] || 0) - 5000); }
      return send(302, '', 'text/plain', { Location: '/dev' });
    }
    if (url.pathname === '/dev/images') {   // ?on=0 quita encabezado E2 y afiche B2 de prueba (capturas limpias del catálogo de temas)
      const n = sheets.Notificaciones[1], on = url.searchParams.get('on') !== '0';
      if (!devImages) devImages = [n[1], n[4]];
      [n[1], n[4]] = on ? devImages : ['', ''];
      gas.ctx.bdgLimpiarCache(); return send(302, '', 'text/plain', { Location: '/dev' });
    }
    if (url.pathname === '/dev/gate') { sheets.Notificaciones[1][42] = url.searchParams.get('d') || ''; gas.ctx.bdgLimpiarCache(); return send(302, '', 'text/plain', { Location: '/dev' }); }
    if (url.pathname === '/assets/config.js') return send(200, devConfig(), TYPES['.js']);
    const fx = /^\/(fixtures|fixtures-nocors)\/([\w.-]+)$/.exec(url.pathname);
    if (fx) {
      const file = path.join(FIX, fx[2]);
      if (!fs.existsSync(file)) return send(404, 'no', 'text/plain');
      return send(200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream', fx[1] === 'fixtures' ? { 'Access-Control-Allow-Origin': '*' } : {});
    }
    const cli = /^\/([a-z0-9-]+)\/(?:index\.html)?$/.exec(url.pathname);
    if (cli && pageClients().has(cli[1])) return send(200, devCsp(clientPage(fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'), cli[1])), TYPES['.html']);
    let file = path.normalize(path.join(SITE, decodeURIComponent(url.pathname)));
    if (!file.startsWith(SITE)) return send(403, 'no', 'text/plain');
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) return send(404, 'No encontrado', 'text/plain');
    let body = fs.readFileSync(file);
    if (file.endsWith('index.html')) body = devCsp(body);
    return send(200, body, TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    console.error(e);
    send(500, 'Error', 'text/plain');
  }
});

server.listen(PORT, () => console.log(`BoletasDG dev → ${BASE}/dev`));
