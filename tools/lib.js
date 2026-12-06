/*
 * Núcleo del centro de control (docs/PANEL.md): funciones puras (probadas en tests/panel.test.mjs) y el entorno real
 * (git, gh, clasp, red). La herramienta y el panel nunca ven ni guardan el ID de un libro ni una clave: lo único que
 * se consulta de BoletaAPI es su código (clasp) y la respuesta pública ?api=1&cliente=<nombre> (estado y marca).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CLIENT_RE, RESERVED, parseClients } from '../dev/build-clients.mjs';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PRODUCCION = path.join(ROOT, '_produccion');                         // fuera de Git
export const CONFIG = path.join(PRODUCCION, 'boletaapi.json');                     // scriptId, deploymentId, perfil, huella
export const BITACORA = path.join(PRODUCCION, 'registro-despliegues.json');
export const LOTE = path.join(PRODUCCION, 'lote');                                  // carpetas temporales de clasp
export const CLIENTES = path.join(ROOT, 'clientes.txt');
export const CUENTA_API = 'perezrifas8';            // parte local del correo dueño de BoletaAPI (ya es pública en el README)
export const PERFIL_CLASP = 'boletas';              // clasp login --user boletas
export const WORKFLOW = 'pages.yml';                // «Publicar en GitHub Pages»: pruebas + publicación
export const ARCHIVOS_API = ['BoletaAPI.gs', 'appsscript.json'];
export { CLIENT_RE, parseClients };

// ---------- Funciones puras ----------
/** Nombre de una empresa nueva: formato, reservado y no repetido. */
export function validarNombre(nombre, existentes, base) {
  const n = String(nombre || '').trim();
  if (!n) return { ok: false, msg: 'Escriba el nombre de la empresa.' };
  if (n !== n.toLowerCase()) return { ok: false, msg: 'Solo minúsculas.' };
  if (!CLIENT_RE.test(n)) return { ok: false, msg: 'Solo minúsculas, números y guiones (sin guion al inicio ni al final), máx. 32.' };
  if (RESERVED.has(n)) return { ok: false, msg: '«' + n + '» está reservado.' };
  const url = (base || '') + n + '/';
  if ((existentes || []).includes(n)) return { ok: false, existe: true, nombre: n, url, msg: 'Ya está dada de alta.' };
  return { ok: true, nombre: n, url, propiedad: 'CLIENTE_' + n, msg: 'Disponible.' };
}

export function apiUrlDe(configJs) {
  const m = /API_URL:\s*'([^']+)'/.exec(String(configJs));
  return m ? m[1] : '';
}
export function deploymentIdDe(url) {
  const m = /^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{20,})\/exec$/.exec(String(url));
  return m ? m[1] : '';
}
/** https://github.com/Factupos/BoletasFactupos(.git) → https://factupos.github.io/BoletasFactupos/ */
export function paginasUrl(remoto) {
  const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(String(remoto).trim());
  return m ? 'https://' + m[1].toLowerCase() + '.github.io/' + m[2] + '/' : '';
}
export function repoDe(remoto) {
  const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(String(remoto).trim());
  return m ? m[1] + '/' + m[2] : '';
}
export function versionSw(texto) {
  const m = /const VERSION = 'bdg-([0-9a-f]{8}|v1)'/.exec(String(texto));
  return m ? m[1] : '';
}
/**
 * Respuesta pública de ?api=1&cliente=<nombre> sin enlace de boleta → estado de la empresa en la API.
 * invalid CON marca = propiedad bien y libro legible; SIN marca = falta CLIENTE_<nombre>; error = no abre el libro.
 */
export function clasificarSonda(r) {
  if (!r || typeof r !== 'object') return { estado: 'sin-respuesta', texto: 'La API no respondió.' };
  const marca = r.brand && typeof r.brand === 'object' ? r.brand : null;
  const negocio = marca ? String(marca.company || '').slice(0, 80) : '';
  const tema = marca ? String(marca.theme || '').slice(0, 30) : '';
  if (r.status === 'paused' && marca) return { estado: 'pausada', negocio, tema, texto: 'Configurada, pero pausada (Notificaciones!AQ2).' };
  if (marca) return { estado: 'lista', negocio, tema, texto: 'Lista: la API lee su libro.' };
  if (r.status === 'invalid') return { estado: 'sin-propiedad', texto: 'BoletaAPI no tiene CLIENTE_<nombre>, o su valor no es ID_DEL_LIBRO|CLAVE.' };
  if (r.status === 'error') return { estado: 'sin-libro', texto: 'La propiedad existe, pero BoletaAPI no puede abrir el libro (compártalo con ' + CUENTA_API + ').' };
  return { estado: 'sin-respuesta', texto: 'Respuesta inesperada de la API.' };
}
/** Añade un nombre al final de clientes.txt conservando todo lo demás. */
export function agregarCliente(texto, nombre) {
  const lista = parseClients(texto);
  if (lista.includes(nombre)) throw new Error('«' + nombre + '» ya está en clientes.txt');
  const base = String(texto).replace(/\s*$/, '');
  const salida = (base ? base + '\n' : '') + nombre + '\n';
  parseClients(salida); // valida
  return salida;
}
export function cuentaDeClasp(salida) {
  const m = /logged in as\s+(\S+?)\.?\s*$/im.exec(String(salida));
  return m ? m[1] : '';
}
export const huella = (correo) => crypto.createHash('sha256').update(String(correo).trim().toLowerCase()).digest('hex').slice(0, 16);
export const esCuentaApi = (correo) => String(correo).trim().toLowerCase().split('@')[0] === CUENTA_API;
/** Versión de UNA implementación en la salida de «clasp list-deployments» ("- AKfy… @17 - descripción"). */
export function versionImplementacion(salida, deploymentId) {
  const re = new RegExp('-\\s+' + deploymentId.replace(/[-]/g, '\\-') + '\\s+@(\\w+)(?:\\s+-\\s+(.*))?');
  const m = re.exec(String(salida));
  return m ? { version: m[1], descripcion: (m[2] || '').trim() } : null;
}
export const versionConfirmada = (salida) => (/@(\d+)/.exec(String(salida)) || [])[1] || '';
/** Nunca se reenvía una línea con apariencia de credencial. */
export const filtrar = (salida) => String(salida).split('\n').filter((l) => !/token|secret|refresh|access_?key/i.test(l)).join('\n');

const norm = (s) => String(s).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');
const codigoDe = (archivos) => Object.keys(archivos).filter((f) => /\.(gs|js)$/.test(f)).sort().map((f) => norm(archivos[f])).join('\n');
const manifiesto = (archivos) => { try { return JSON.parse(archivos['appsscript.json'] || '{}'); } catch (e) { return {}; } };
const ordenar = (v) => Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => (o[k] = ordenar(v[k]), o), {}) : v;
/** ¿Mismo código y mismo manifiesto? (el nombre del archivo no importa: Código.gs = BoletaAPI.gs) */
export function mismoCodigo(a, b) {
  return codigoDe(a) === codigoDe(b) && JSON.stringify(ordenar(manifiesto(a))) === JSON.stringify(ordenar(manifiesto(b)));
}
export function permisosCambiados(publicado, nuevo) {
  const s = (x) => JSON.stringify((manifiesto(x).oauthScopes || []).slice().sort());
  return s(publicado) !== s(nuevo);
}
/** Archivos del editor que el primer «clasp push» reemplazaría (todo lo que no sea BoletaAPI.gs / appsscript.json). */
export const archivosReemplazados = (editor) => Object.keys(editor)
  .filter((f) => !ARCHIVOS_API.some((a) => a.toLowerCase() === f.replace(/\.js$/, '.gs').toLowerCase())).sort();   // BoletaApi = BoletaAPI
/** Cambios sin guardar que importan (el traspaso de Claude y los .md no se publican). */
export const cambiosQueImportan = (porcelana) => String(porcelana).split('\n').map((l) => l.slice(3).trim()).filter(Boolean)
  .filter((f) => !/^"?\.claude\//.test(f) && !/\.md"?$/i.test(f));

// ---------- Entorno real ----------
const git = (args, opts) => execFileSync('git', ['-C', ROOT].concat(args), Object.assign({ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, opts)).trim();
function clasp(dir, params, perfil) {
  const args = ['--user', perfil].concat(params);
  const opts = { cwd: fs.realpathSync.native(dir), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 };
  // En Windows clasp es un .cmd: una sola línea con los argumentos entre comillas.
  const out = process.platform === 'win32'
    ? execSync(['clasp.cmd'].concat(args.map((a) => (/[\s"&|<>^()]/.test(a) ? '"' + a.replace(/"/g, '') + '"' : a))).join(' '), opts)
    : execFileSync('clasp', args, opts);
  return filtrar(out);
}
/** Este equipo no tiene autor de git configurado: se usa el del último commit (sin tocar la configuración). */
export function identidadDe(configurado, ultimo) {
  if (configurado) return [];
  const [nombre, correo] = String(ultimo).split('\n');
  if (!nombre || !/^[^\s@]+@[^\s@]+$/.test(correo || '')) throw new Error('git no tiene autor configurado en este equipo: git config --global user.name / user.email');
  return ['-c', 'user.name=' + nombre.trim(), '-c', 'user.email=' + correo.trim()];
}
function identidad() {
  let correo = '';
  try { correo = git(['config', 'user.email']); } catch (e) { /* sin configurar */ }
  return identidadDe(correo, correo ? '' : git(['log', '-1', '--format=%an%n%ae']));
}
function leerJson(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return def; } }
function carpeta(nombre, scriptId) {
  const dir = path.join(LOTE, nombre);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.clasp.json'), JSON.stringify({ scriptId, rootDir: '.' }));
  return dir;
}
function leerCarpeta(dir) {
  const out = {};
  for (const f of fs.readdirSync(dir)) if (/\.(gs|js|html)$/.test(f) || f === 'appsscript.json') out[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  return out;
}
async function traer(url, ms) {
  const r = await fetch(url, { redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(ms || 30000) });
  return { status: r.status, texto: await r.text() };
}

export function entornoReal() {
  const config = () => leerJson(CONFIG, null);
  const remoto = () => git(['remote', 'get-url', 'origin']);
  const apiUrl = () => apiUrlDe(fs.readFileSync(path.join(ROOT, 'site', 'assets', 'config.js'), 'utf8'));
  return {
    log: (m) => console.log(m),
    esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
    ahora: () => new Date(),
    // Repositorio
    commit: () => git(['rev-parse', 'HEAD']),
    mensaje: () => git(['log', '-1', '--format=%s']),
    cambios: () => cambiosQueImportan(git(['status', '--porcelain'])),
    traerOrigen: () => { try { git(['fetch', '-q', 'origin']); return true; } catch (e) { return false; } },
    porTraer: () => Number(git(['rev-list', '--count', 'HEAD..@{u}'])),
    porSubir: () => Number(git(['rev-list', '--count', '@{u}..HEAD'])),
    tocados: (desde) => git(['diff', '--name-only', desde + '..HEAD']).split('\n').filter(Boolean),
    pull: () => git(['pull', '--ff-only', '-q']),
    push: () => git(['push', '-q', 'origin', 'HEAD']),
    commitClientes: (mensaje) => git(identidad().concat(['commit', '-q', '-m', mensaje, '--', 'clientes.txt'])),
    leerClientes: () => fs.readFileSync(CLIENTES, 'utf8'),
    escribirClientes: (t) => fs.writeFileSync(CLIENTES, t),
    npm: (script) => {
      if (!/^(test|check)$/.test(script)) throw new Error('script no permitido: ' + script);
      // Windows: npm es un .cmd y necesita shell; se pasa UNA cadena fija (sin argumentos sueltos: sin aviso DEP0190).
      const r = process.platform === 'win32'
        ? spawnSync('npm run ' + script, { cwd: ROOT, encoding: 'utf8', shell: true })
        : spawnSync('npm', ['run', script], { cwd: ROOT, encoding: 'utf8' });
      return { ok: r.status === 0, salida: filtrar((r.stdout || '') + (r.stderr || '')).split('\n').slice(-15).join('\n') };
    },
    // GitHub
    repo: () => repoDe(remoto()),
    paginas: () => paginasUrl(remoto()),
    runs: (commit) => {
      try {
        return JSON.parse(execFileSync('gh', ['run', 'list', '--repo', repoDe(remoto()), '--commit', commit, '--workflow', WORKFLOW,
          '--json', 'status,conclusion,databaseId,url', '--limit', '5'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '[]');
      } catch (e) { return null; }
    },
    traer,
    // BoletaAPI
    apiUrl,
    config,
    guardarConfig: (c) => { fs.mkdirSync(PRODUCCION, { recursive: true }); fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2)); },
    cuentaClasp: (perfil) => { try { fs.mkdirSync(LOTE, { recursive: true }); return cuentaDeClasp(clasp(LOTE, ['show-authorized-user'], perfil)); } catch (e) { return ''; } },
    listarProyectos: (perfil) => { fs.mkdirSync(LOTE, { recursive: true }); return clasp(LOTE, ['list-scripts', '--noShorten'], perfil); },
    implementaciones: (c) => clasp(carpeta('implementaciones', c.scriptId), ['list-deployments'], c.perfil),
    implementacionesDe: (scriptId, perfil) => clasp(carpeta('busqueda', scriptId), ['list-deployments'], perfil),
    descargar: (c, version) => {
      const dir = carpeta(version ? 'v' + version : 'editor', c.scriptId);
      clasp(dir, version ? ['pull', '--versionNumber', String(version)] : ['pull'], c.perfil);
      return leerCarpeta(dir);
    },
    dist: () => ARCHIVOS_API.reduce((o, f) => (o[f] = fs.readFileSync(path.join(ROOT, 'apps-script', 'dist', f), 'utf8'), o), {}),
    subir: (c) => {
      const dir = carpeta('subida', c.scriptId);
      for (const f of ARCHIVOS_API) fs.copyFileSync(path.join(ROOT, 'apps-script', 'dist', f), path.join(dir, f));
      fs.writeFileSync(path.join(dir, '.claspignore'), '**/**\n!BoletaAPI.gs\n!appsscript.json\n');
      return clasp(dir, ['push', '--force'], c.perfil);
    },
    implementar: (c, descripcion, version) => clasp(carpeta('implementar', c.scriptId), ['create-deployment', '--deploymentId', c.deploymentId]
      .concat(version ? ['--versionNumber', String(version)] : [], ['--description', descripcion]), c.perfil),
    sonda: async (nombre) => {
      try {
        const r = await traer(apiUrl() + '?api=1&cliente=' + encodeURIComponent(nombre), 40000);
        return clasificarSonda(JSON.parse(r.texto));
      } catch (e) { return clasificarSonda(null); }
    },
    // Registro de lo publicado desde este equipo
    historial: () => leerJson(BITACORA, { eventos: [] }).eventos || [],
    anotar: (evento) => {
      const r = leerJson(BITACORA, { eventos: [] });
      r.eventos.push(Object.assign({ fecha: new Date().toISOString() }, evento));
      fs.mkdirSync(PRODUCCION, { recursive: true });
      fs.writeFileSync(BITACORA, JSON.stringify(r, null, 2));
    }
  };
}
