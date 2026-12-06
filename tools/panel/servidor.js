/*
 * CENTRO DE CONTROL de BoletasDG (docs/PANEL.md). Doble clic en PANEL-FACTUPOS.cmd, o en una terminal:
 *
 *   node tools/panel/servidor.js                 abre el panel en su propia ventana (Chrome o Edge, modo aplicación)
 *   node tools/panel/servidor.js --demo          MODO PRÁCTICA: datos y trabajos de muestra (no toca Google ni GitHub)
 *                    [--puerto=N] [--sin-ventana]
 *
 * Cada botón lo hace tools/desplegar.js, con TODAS sus comprobaciones: el panel la ejecuta con una lista cerrada de
 * argumentos (acciones.js) y muestra su avance en vivo. El estado sale de consultas de solo lectura (estado.js).
 *
 * Seguridad (es un servidor en este equipo que puede publicar):
 *   - escucha SOLO en 127.0.0.1; cada apertura genera una clave nueva que la ventana recibe en #k=… (el navegador no
 *     la envía) y manda en cada pedido; sin ella no responde nada;
 *   - acepta solo el Host del propio panel (contra "DNS rebinding") y, para cambiar algo, su mismo Origin;
 *   - un solo trabajo a la vez y una sola copia del panel (si ya está abierto, trae su ventana);
 *   - la salida de cada trabajo queda en _produccion/panel-registros/ (fuera de Git).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import * as Acciones from './acciones.js';
import * as Demo from './demo.js';
import { ROOT, PRODUCCION, BITACORA, CLIENTES, parseClients, validarNombre } from '../lib.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(AQUI, 'web');
const DESPLEGAR = path.join(ROOT, 'tools', 'desplegar.js');
const ESTADO = path.join(AQUI, 'estado.js');
const LOCAL = path.join(PRODUCCION, 'panel.json');
const REGISTROS = path.join(PRODUCCION, 'panel-registros');
export const PUERTO = 4884, PUERTO_DEMO = 4885;
export const APP = 'boletasdg-panel';
const ESTATICOS = { '/': 'index.html', '/app.css': 'app.css', '/app.js': 'app.js', '/icono.svg': 'icono.svg' };
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const VIGENCIA = { repo: 15000, api: 60000, empresa: 45000 };
const MAX_LINEAS = 6000, MAX_CUERPO = 16 * 1024;
const SIN_VENTANA_MS = 150000;

const sinColor = (s) => String(s).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\s+$/, '');
const sse = (evento, datos, id) => (id !== undefined ? 'id: ' + id + '\n' : '') + 'event: ' + evento + '\ndata: ' + JSON.stringify(datos) + '\n\n';
const leerJson = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return def; } };

// op: { demo, clave, clientes(), consultar(tipo, nombre), ejecutar(args), historial(), ahora(), velocidadDemo, autoCierre, alCerrar, registros }
export function crearPanel(op) {
  op = op || {};
  const demo = !!op.demo;
  const clave = op.clave || crypto.randomBytes(24).toString('base64url');
  const ahora = op.ahora || Date.now;
  const est = demo ? Demo.nuevoEstado() : null;
  const vel = op.velocidadDemo === undefined ? 1 : op.velocidadDemo;
  let puerto = 0, ultimoLatido = ahora(), trabajo = null, siguienteId = 1;
  const cache = new Map();

  // ---------- Dependencias (reales, de muestra o de las pruebas) ----------
  const clientes = op.clientes || (demo ? () => Demo.clientesTxt(est) : () => fs.readFileSync(CLIENTES, 'utf8'));
  const historial = op.historial || (demo ? () => Demo.HISTORIAL.slice() : () => (leerJson(BITACORA, {}).eventos || []));
  const consultar = op.consultar || (demo ? (tipo, nombre) => new Promise((ok) => setTimeout(() => {
    if (tipo === 'repo') return ok(JSON.parse(JSON.stringify(est.repo)));
    if (tipo === 'api') return ok(JSON.parse(JSON.stringify(est.api)));
    ok(Demo.empresa(est, nombre));
  }, (tipo === 'repo' ? 250 : 400 + Math.random() * 900) * vel)) : (tipo, nombre) => new Promise((ok) => {
    execFile(process.execPath, [ESTADO, tipo === 'empresa' ? '--empresa=' + nombre : '--' + tipo],
      { cwd: ROOT, timeout: 180000, maxBuffer: 1 << 20, windowsHide: true }, (err, stdout) => {
        try { ok(JSON.parse(String(stdout || ''))); } catch (e) { ok({ error: err && err.killed ? 'La consulta tardó demasiado.' : 'La consulta no respondió.' }); }
      });
  }));
  const ejecutar = op.ejecutar || (demo ? (args) => {
    const hijo = new EventEmitter(); hijo.stdout = new PassThrough(); hijo.stderr = new PassThrough();
    const g = Demo.guion(args, est); let i = 0;
    const paso = () => {
      if (i >= g.lineas.length) { if (g.efecto) g.efecto(); hijo.stdout.end(); hijo.stderr.end(); setTimeout(() => hijo.emit('close', g.codigo), 30); return; }
      const [ms, m] = g.lineas[i++];
      setTimeout(() => { (/^⛔/.test(m) ? hijo.stderr : hijo.stdout).write(m + '\n'); paso(); }, ms * vel);
    };
    setImmediate(paso);
    return hijo;
  } : (args) => spawn(process.execPath, [DESPLEGAR].concat(args), { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { BDG_PANEL: '1', FORCE_COLOR: '0' }) }));
  const nombres = () => parseClients(clientes());

  // ---------- Estado (vigencia corta, sin consultas repetidas en paralelo) ----------
  function estado(tipo, nombre, fresco) {
    const k = tipo + ':' + (nombre || '');
    const c = cache.get(k);
    if (c && !fresco && (c.pendiente || ahora() - c.t < VIGENCIA[tipo])) return c.promesa;
    const promesa = consultar(tipo, nombre).then((v) => { cache.set(k, { t: ahora(), promesa: Promise.resolve(v) }); return v; });
    cache.set(k, { t: ahora(), promesa, pendiente: true });
    return promesa;
  }

  // ---------- Trabajos ----------
  const publicoDe = (t) => t && { id: t.id, accion: t.accion, titulo: t.titulo, simular: t.simular, produccion: t.produccion, pedido: t.pedido,
    inicio: t.inicio, fin: t.fin, codigo: t.codigo, estado: t.estado, lineas: t.lineas.length };
  function difundir(t, txt) { for (const res of t.clientes) { try { res.write(txt); } catch (e) { t.clientes.delete(res); } } }
  function linea(t, tipo, txt) {
    const l = { i: t.n++, t: tipo, m: sinColor(txt) };
    t.lineas.push(l); if (t.lineas.length > MAX_LINEAS) t.lineas.shift();
    if (t.archivo) { try { fs.appendFileSync(t.archivo, (tipo === 'e' ? '! ' : '  ') + l.m + '\n'); } catch (e) { t.archivo = null; } }
    difundir(t, sse('linea', { t: l.t, m: l.m }, l.i));
  }
  function terminar(t, codigo) {
    if (t.estado !== 'corriendo') return;
    t.codigo = codigo; t.estado = codigo === 0 ? 'ok' : 'error'; t.fin = new Date(ahora()).toISOString();
    if (t.archivo) { try { fs.appendFileSync(t.archivo, '\n== ' + (codigo === 0 ? 'TERMINÓ BIEN' : 'SE DETUVO (código ' + codigo + ')') + ' · ' + t.fin + '\n'); } catch (e) {} }
    difundir(t, sse('fin', { codigo: t.codigo, estado: t.estado, fin: t.fin }));
    for (const res of t.clientes) { try { res.end(); } catch (e) {} }
    t.clientes.clear(); cache.clear();
  }
  function iniciar(pedido) {
    const plan = Acciones.argumentos(clientes(), pedido);
    if (trabajo && trabajo.estado === 'corriendo') {
      const e = new Error('Ya hay un trabajo en curso («' + trabajo.titulo + '»): espere a que termine.'); e.status = 409; throw e;
    }
    const t = { id: String(siguienteId++), accion: plan.accion, titulo: plan.titulo, simular: plan.simular, produccion: plan.produccion,
      pedido: { accion: plan.accion, nombre: String(pedido.nombre || ''), version: String(pedido.version || ''), simular: plan.simular },
      inicio: new Date(ahora()).toISOString(), fin: null, codigo: null, estado: 'corriendo', lineas: [], n: 0, clientes: new Set(), archivo: null };
    if (!demo && op.registros !== false) {
      try {
        fs.mkdirSync(REGISTROS, { recursive: true });
        t.archivo = path.join(REGISTROS, t.inicio.replace(/[:.]/g, '-').slice(0, 19) + '-' + plan.accion + (plan.simular ? '-ensayo' : '') + '.log');
        fs.writeFileSync(t.archivo, 'BOLETAS · ' + t.titulo + (plan.simular ? ' (ENSAYO)' : '') + '\nInicio: ' + t.inicio + '\nComando: node tools/desplegar.js ' + plan.args.join(' ') + '\n\n');
      } catch (e) { t.archivo = null; }
    }
    trabajo = t;
    let hijo;
    try { hijo = ejecutar(plan.args); } catch (err) { linea(t, 'e', '⛔ No se pudo iniciar la herramienta: ' + err.message); terminar(t, 1); return t; }
    const leer = (flujo, tipo) => {
      if (!flujo) return;
      let resto = '';
      flujo.setEncoding('utf8');
      flujo.on('data', (c) => { resto += c; const partes = resto.split(/\r?\n/); resto = partes.pop(); partes.forEach((l) => linea(t, tipo, l)); });
      flujo.on('end', () => { if (resto) linea(t, tipo, resto); resto = ''; });
    };
    leer(hijo.stdout, 'o'); leer(hijo.stderr, 'e');
    hijo.on('error', (err) => { linea(t, 'e', '⛔ No se pudo iniciar la herramienta: ' + err.message); terminar(t, 1); });
    hijo.on('close', (codigo) => setImmediate(() => terminar(t, typeof codigo === 'number' ? codigo : 1)));
    return t;
  }

  // ---------- HTTP ----------
  const hostValido = (h) => h === '127.0.0.1:' + puerto || h === 'localhost:' + puerto;
  const origenValido = (o) => o === 'http://127.0.0.1:' + puerto || o === 'http://localhost:' + puerto;
  const claveValida = (k) => typeof k === 'string' && k.length === clave.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(clave));
  function json(res, status, datos) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(datos));
  }
  function cuerpo(req) {
    return new Promise((ok, mal) => {
      let n = 0; const partes = [];
      req.on('data', (c) => { n += c.length; if (n <= MAX_CUERPO) partes.push(c); });
      req.on('end', () => {
        if (n > MAX_CUERPO) return mal(Object.assign(new Error('Pedido demasiado grande.'), { status: 413 }));
        try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch (e) { mal(Object.assign(new Error('Pedido no válido.'), { status: 400 })); }
      });
      req.on('error', mal);
    });
  }
  function eventos(req, res, id) {
    const t = trabajo && trabajo.id === id ? trabajo : null;
    if (!t) return json(res, 404, { error: 'Ese trabajo ya no está disponible.' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
    res.write('retry: 2000\n\n');
    const desde = Number(req.headers['last-event-id']); const inicio = Number.isFinite(desde) ? desde + 1 : 0;
    for (const l of t.lineas) if (l.i >= inicio) res.write(sse('linea', { t: l.t, m: l.m }, l.i));
    if (t.estado !== 'corriendo') { res.write(sse('fin', { codigo: t.codigo, estado: t.estado, fin: t.fin })); return res.end(); }
    t.clientes.add(res);
    req.on('close', () => t.clientes.delete(res));
  }
  const latidos = setInterval(() => { if (trabajo && trabajo.estado === 'corriendo') difundir(trabajo, ': latido\n\n'); }, 15000);
  latidos.unref();

  async function manejar(req, res) {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (!hostValido(req.headers.host)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Host no permitido.'); }
    if (req.method === 'GET' && Object.prototype.hasOwnProperty.call(ESTATICOS, u.pathname)) {
      const f = path.join(WEB, ESTATICOS[u.pathname]);
      return fs.readFile(f, (err, datos) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY' });
        res.end(datos);
      });
    }
    if (req.method === 'GET' && u.pathname === '/api/salud') return json(res, 200, { app: APP, demo });
    if (!u.pathname.startsWith('/api/')) { res.writeHead(404); return res.end(); }
    const k = u.pathname === '/api/trabajos/eventos' ? u.searchParams.get('k') : req.headers['x-bdg-clave'];
    if (!claveValida(k)) return json(res, 401, { error: 'Abra el panel con PANEL-FACTUPOS.cmd.' });
    if (req.method === 'POST' && !origenValido(req.headers.origin)) return json(res, 403, { error: 'Origen no permitido.' });
    ultimoLatido = ahora();
    try {
      const ruta = req.method + ' ' + u.pathname;
      const fresco = u.searchParams.get('fresco') === '1';
      if (ruta === 'GET /api/inicio') return json(res, 200, { demo, empresas: nombres(), trabajo: publicoDe(trabajo) });
      if (ruta === 'GET /api/repo') return json(res, 200, await estado('repo', '', fresco));
      if (ruta === 'GET /api/boletaapi') return json(res, 200, await estado('api', '', fresco));
      if (ruta === 'GET /api/empresa') {
        const nombre = u.searchParams.get('nombre') || '';
        if (!nombres().includes(nombre)) return json(res, 404, { error: 'Empresa no registrada.' });
        return json(res, 200, await estado('empresa', nombre, fresco));
      }
      if (ruta === 'GET /api/historial') {
        const ev = historial().slice(-400).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
          .map((e) => ({ fecha: e.fecha, accion: e.accion, empresa: e.empresa, commit: e.commit, versionAnterior: e.versionAnterior, versionNueva: e.versionNueva }));
        return json(res, 200, { eventos: ev });
      }
      if (ruta === 'GET /api/trabajos/actual') return json(res, 200, { trabajo: publicoDe(trabajo) });
      if (ruta === 'GET /api/trabajos/eventos') return eventos(req, res, u.searchParams.get('id') || '');
      if (ruta === 'POST /api/latido') return json(res, 200, { ok: true });
      if (ruta === 'POST /api/validar') { const b = await cuerpo(req); return json(res, 200, validarNombre(String(b.nombre || ''), nombres(), 'https://factupos.github.io/BoletasFactupos/')); }
      if (ruta === 'POST /api/trabajos') return json(res, 200, { trabajo: publicoDe(iniciar(await cuerpo(req))) });
      return json(res, 404, { error: 'No existe.' });
    } catch (err) {
      return json(res, err.status || 400, { error: err.message || String(err) });
    }
  }

  const servidor = http.createServer((req, res) => { manejar(req, res).catch((err) => { try { json(res, 500, { error: err.message }); } catch (e) {} }); });
  let vigilante = null;
  function escuchar(p) {
    return new Promise((ok, mal) => {
      servidor.once('error', mal);
      servidor.listen(p, '127.0.0.1', () => {
        servidor.off('error', mal);
        puerto = servidor.address().port;
        if (op.autoCierre) {
          vigilante = setInterval(() => {
            if (trabajo && trabajo.estado === 'corriendo') return;
            if (ahora() - ultimoLatido > SIN_VENTANA_MS) { clearInterval(vigilante); cerrar().then(() => op.alCerrar && op.alCerrar()); }
          }, 30000);
        }
        ok(puerto);
      });
    });
  }
  function cerrar() {
    clearInterval(latidos); if (vigilante) clearInterval(vigilante);
    if (trabajo) for (const res of trabajo.clientes) { try { res.end(); } catch (e) {} }
    return new Promise((ok) => servidor.close(() => ok()));
  }
  return { servidor, clave, escuchar, cerrar, get puerto() { return puerto; }, get trabajo() { return trabajo; } };
}

// ---------- Ventana: Chrome o Edge en modo aplicación; si no hay, el navegador de siempre ----------
function navegadorApp() {
  const e = process.env;
  return [
    e.PROGRAMFILES && path.join(e.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    e['PROGRAMFILES(X86)'] && path.join(e['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    e['PROGRAMFILES(X86)'] && path.join(e['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    e.PROGRAMFILES && path.join(e.PROGRAMFILES, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ].filter(Boolean).find((f) => { try { return fs.existsSync(f); } catch (err) { return false; } }) || '';
}
function abrirVentana(url) {
  try {
    const exe = navegadorApp();
    if (exe) return spawn(exe, ['--app=' + url, '--window-size=1280,880', '--new-window'], { detached: true, stdio: 'ignore' }).unref();
    if (process.platform === 'win32') return spawn('cmd', ['/c', 'start', '""', '"' + url + '"'], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  } catch (e) { /* la dirección ya está en pantalla */ }
}
function pedirSalud(p) {
  return new Promise((ok) => {
    const r = http.get({ host: '127.0.0.1', port: p, path: '/api/salud', headers: { host: '127.0.0.1:' + p }, timeout: 2000 }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { try { ok(JSON.parse(t).app === APP); } catch (e) { ok(false); } });
    });
    r.on('error', () => ok(false)); r.on('timeout', () => { r.destroy(); ok(false); });
  });
}

async function main(argv) {
  const opt = (k) => { const a = argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : ''; };
  const demo = argv.includes('--demo'), ventana = !argv.includes('--sin-ventana');
  const pedido = Number(opt('puerto')) || (demo ? PUERTO_DEMO : PUERTO);
  const panel = crearPanel({ demo, autoCierre: ventana, alCerrar: () => process.exit(0) });
  try { await panel.escuchar(pedido); } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    const previo = leerJson(LOCAL, null);
    if (!demo && previo && previo.puerto === pedido && await pedirSalud(pedido)) {
      if (ventana) abrirVentana('http://127.0.0.1:' + pedido + '/#k=' + previo.clave);
      console.log('El panel ya estaba abierto: se mostró su ventana.');
      return;
    }
    console.error('⛔ El puerto ' + pedido + ' lo está usando otro programa. Ciérrelo, o abra el panel con --puerto=<otro>.');
    process.exitCode = 1; return;
  }
  const direccion = 'http://127.0.0.1:' + panel.puerto + '/#k=' + panel.clave;
  if (!demo) {
    try { fs.mkdirSync(PRODUCCION, { recursive: true }); fs.writeFileSync(LOCAL, JSON.stringify({ puerto: panel.puerto, clave: panel.clave, pid: process.pid })); } catch (e) {}
    process.on('exit', () => { try { const l = leerJson(LOCAL, {}); if (l.pid === process.pid) fs.unlinkSync(LOCAL); } catch (e) {} });
  }
  process.on('SIGINT', () => process.exit(0));
  console.log('\n  BOLETAS · Centro de control' + (demo ? '  (MODO PRÁCTICA: datos de muestra, no cambia nada)' : ''));
  console.log((ventana ? '  El panel se abrió en su propia ventana. Si no la ve, copie esta dirección en Chrome:' : '  Panel listo. Ábralo con esta dirección en Chrome:') + '\n  ' + direccion);
  console.log('\n  No cierre esta ventana negra mientras el panel publica. Al cerrar el panel, esta se cierra sola en unos minutos.\n');
  if (ventana) abrirVentana(direccion);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => { console.error('⛔ ' + ((err && err.message) || err)); process.exitCode = 1; });
}
