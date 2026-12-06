// Centro de control (docs/PANEL.md): funciones puras, flujos con un entorno simulado (sin Google ni GitHub),
// lista cerrada de acciones y seguridad del servidor local.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as L from '../tools/lib.js';
import * as D from '../tools/desplegar.js';
import * as A from '../tools/panel/acciones.js';
import { crearPanel } from '../tools/panel/servidor.js';

const DEP = 'AKfycbx' + 'A'.repeat(40);
const API = 'https://script.google.com/macros/s/' + DEP + '/exec';
const PAG = 'https://factupos.github.io/BoletasFactupos/';
const CODIGO = 'function doGet(e) { return 1; }\n';
const MANIF = JSON.stringify({ timeZone: 'America/Bogota', oauthScopes: ['https://www.googleapis.com/auth/spreadsheets'] });
const CORREO = 'perezrifas8@gmail.com';

// ---------- Funciones puras ----------
test('validarNombre: formato, reservados, repetidos y mayúsculas', () => {
  assert.equal(L.validarNombre('toyo2', ['toyo'], PAG).ok, true);
  assert.equal(L.validarNombre('toyo2', [], PAG).url, PAG + 'toyo2/');
  assert.equal(L.validarNombre('toyo2', [], PAG).propiedad, 'CLIENTE_toyo2');
  for (const malo of ['', 'Toyo', '-toyo', 'toyo-', 'to yo', 'toyo_2', 'a'.repeat(33), 'assets', 'dev', '../x', 'toyo"']) {
    assert.equal(L.validarNombre(malo, [], PAG).ok, false, malo);
  }
  const r = L.validarNombre('toyo', ['toyo'], PAG);
  assert.equal(r.ok, false); assert.equal(r.existe, true);
});

test('API_URL, deploymentId, URL de Pages y versión del service worker', () => {
  assert.equal(L.apiUrlDe("  API_URL: '" + API + "',"), API);
  assert.equal(L.deploymentIdDe(API), DEP);
  assert.equal(L.deploymentIdDe('https://evil.example/macros/s/' + DEP + '/exec'), '');
  assert.equal(L.deploymentIdDe(API + '?x=1'), '');
  assert.equal(L.paginasUrl('https://github.com/Factupos/BoletasFactupos.git'), PAG);
  assert.equal(L.paginasUrl('git@github.com:Factupos/BoletasFactupos.git'), PAG);
  assert.equal(L.versionSw("const VERSION = 'bdg-f559ecea';"), 'f559ecea');
  // la URL real de la API está en config.js y es una implementación válida
  assert.ok(L.deploymentIdDe(L.apiUrlDe(fs.readFileSync(path.join(L.ROOT, 'site/assets/config.js'), 'utf8'))));
});

test('clasificarSonda: lista, pausada, sin propiedad, sin libro, sin respuesta', () => {
  assert.equal(L.clasificarSonda({ status: 'invalid', brand: { company: 'TOYO', theme: 'neon' } }).estado, 'lista');
  assert.equal(L.clasificarSonda({ status: 'invalid', brand: { company: 'TOYO' } }).negocio, 'TOYO');
  assert.equal(L.clasificarSonda({ status: 'paused', brand: { company: 'X' } }).estado, 'pausada');
  assert.equal(L.clasificarSonda({ status: 'invalid', message: 'x' }).estado, 'sin-propiedad');
  assert.equal(L.clasificarSonda({ status: 'error', message: 'x' }).estado, 'sin-libro');
  assert.equal(L.clasificarSonda(null).estado, 'sin-respuesta');
  assert.equal(L.clasificarSonda({ status: 'ok' }).estado, 'sin-respuesta');
});

test('agregarCliente conserva comentarios y valida', () => {
  const t = '# comentario\ntoyo\nquerendona\n';
  assert.equal(L.agregarCliente(t, 'nueva'), '# comentario\ntoyo\nquerendona\nnueva\n');
  assert.equal(L.agregarCliente('toyo', 'nueva'), 'toyo\nnueva\n');
  assert.throws(() => L.agregarCliente(t, 'toyo'), /ya está/);
  assert.throws(() => L.agregarCliente(t, 'Mala'), /no es válido/);
});

test('mismoCodigo ignora el nombre del archivo y los finales de línea; detecta permisos y archivos a reemplazar', () => {
  const dist = { 'BoletaAPI.gs': CODIGO, 'appsscript.json': MANIF };
  assert.equal(L.mismoCodigo({ 'Código.js': CODIGO.replace(/\n/g, '\r\n') + '\n\n', 'appsscript.json': MANIF }, dist), true);
  assert.equal(L.mismoCodigo({ 'Código.js': CODIGO + '//x', 'appsscript.json': MANIF }, dist), false);
  const otro = JSON.stringify({ timeZone: 'America/Bogota', oauthScopes: ['https://www.googleapis.com/auth/drive'] });
  assert.equal(L.permisosCambiados({ 'appsscript.json': MANIF }, dist), false);
  assert.equal(L.permisosCambiados({ 'appsscript.json': otro }, dist), true);
  assert.deepEqual(L.archivosReemplazados({ 'Código.js': '', 'appsscript.json': '' }), ['Código.js']);
  assert.deepEqual(L.archivosReemplazados({ 'BoletaAPI.js': '', 'appsscript.json': '' }), []);
  assert.deepEqual(L.archivosReemplazados({ 'BoletaApi.js': '', 'appsscript.json': '' }), [], 'así se llama hoy en el editor');
});

test('identidad de git: la configurada, o la del último commit', () => {
  assert.deepEqual(L.identidadDe('a@b.co', ''), []);
  assert.deepEqual(L.identidadDe('', 'yensramos\nyensramos@gmail.com'), ['-c', 'user.name=yensramos', '-c', 'user.email=yensramos@gmail.com']);
  assert.throws(() => L.identidadDe('', 'x\nno-es-correo'), /autor/);
});

test('cambios que bloquean: se ignoran .claude/ y los .md', () => {
  assert.deepEqual(L.cambiosQueImportan(' M .claude/handoff.md\n M docs/PANEL.md\n M site/index.html\n?? tools/x.js\n'), ['site/index.html', 'tools/x.js']);
});

test('filtrar quita líneas con apariencia de credencial; huella y cuenta', () => {
  assert.equal(L.filtrar('ok\naccess_token: abc\nrefresh_token x\nfin'), 'ok\nfin');
  assert.equal(L.cuentaDeClasp('You are logged in as ' + CORREO + '.'), CORREO);
  assert.equal(L.esCuentaApi(CORREO), true);
  assert.equal(L.esCuentaApi('otra@gmail.com'), false);
  assert.equal(L.huella(CORREO), L.huella(' PEREZRIFAS8@gmail.com '));
  assert.equal(L.versionImplementacion('- ' + DEP + ' @17 - BoletasDG abc', DEP).version, '17');
  assert.equal(L.versionConfirmada('Deployed ' + DEP + ' @18'), '18');
});

// ---------- Entorno simulado ----------
function entorno(o) {
  o = o || {};
  const ev = { log: [], push: 0, subir: 0, implementar: [], commits: [], anotado: [], clientes: o.clientes || 'toyo\nquerendona\n' };
  let commit = o.commit || 'c0ffee1234567890';
  const runsOk = [{ status: 'completed', conclusion: o.conclusion || 'success', url: 'u' }];
  let enLinea = o.enLinea || '';
  const editor = o.editor || { 'BoletaAPI.js': CODIGO, 'appsscript.json': MANIF };
  const publicado = o.publicado || { 'BoletaAPI.js': CODIGO, 'appsscript.json': MANIF };
  let sondas = (o.sondas || [{ status: 'invalid', brand: { company: 'TOYO', theme: 'neon' } }]).slice();
  const ent = {
    ev,
    log: (m) => ev.log.push(m),
    esperar: async () => {},
    ahora: () => new Date('2026-12-06T12:00:00Z'),
    commit: () => commit,
    mensaje: () => 'msg',
    cambios: () => o.cambios || [],
    traerOrigen: () => true,
    porTraer: () => o.porTraer || 0,
    porSubir: () => (ev.push ? 0 : o.porSubir || 0),
    tocados: () => ['clientes.txt'],
    pull: () => {},
    push: () => { ev.push++; enLinea = commit.slice(0, 8); },
    commitClientes: (m) => { ev.commits.push(m); commit = 'a11a' + commit.slice(4); },
    leerClientes: () => ev.clientes,
    escribirClientes: (t) => { ev.clientes = t; },
    npm: (s) => ({ ok: !(o.npmFalla === s), salida: 'salida de ' + s }),
    repo: () => 'Factupos/BoletasFactupos',
    paginas: () => PAG,
    runs: () => runsOk,
    traer: async (url) => {
      if (url.includes('sw.js')) return { status: 200, texto: "const VERSION = 'bdg-" + (enLinea || o.enLinea || commit.slice(0, 8)) + "';" };
      const n = /BoletasFactupos\/([^/]+)\//.exec(url)[1];
      return { status: 200, texto: '<meta name="bdg-client" content="' + n + '">' };
    },
    apiUrl: () => API,
    config: () => (o.sinConfig ? null : { perfil: 'boletas', scriptId: 'S'.repeat(30), deploymentId: o.otroDep ? 'X'.repeat(30) : DEP, huellaCuenta: L.huella(CORREO) }),
    guardarConfig: (c) => { ev.config = c; },
    cuentaClasp: () => o.cuenta === undefined ? CORREO : o.cuenta,
    listarProyectos: () => 'Otro - https://script.google.com/d/' + 'O'.repeat(30) + '/edit\nBoletaAPI - https://script.google.com/d/' + 'B'.repeat(30) + '/edit',
    implementaciones: () => '- ' + DEP + ' @' + (o.version || '14') + ' - BoletasDG',
    implementacionesDe: (id) => (id[0] === 'B' ? '- ' + DEP + ' @14 - x' : ''),
    descargar: (c, v) => (v ? publicado : editor),
    dist: () => ({ 'BoletaAPI.gs': o.distCodigo || CODIGO, 'appsscript.json': o.distManif || MANIF }),
    subir: () => { ev.subir++; },
    implementar: (c, d, v) => { ev.implementar.push({ d, v }); return 'Deployed ' + DEP + ' @' + (v || '15'); },
    sonda: async () => L.clasificarSonda(sondas.length > 1 ? sondas.shift() : sondas[0]),
    historial: () => ev.anotado,
    anotar: (e) => ev.anotado.push(e)
  };
  return ent;
}
const texto = (ent) => ent.ev.log.join('\n');

test('publicar --simular no sube, no hace push ni implementa', async () => {
  const ent = entorno({ porSubir: 2, distCodigo: CODIGO + '//nuevo' });
  await D.publicar(ent, { simular: true });
  assert.equal(ent.ev.push, 0); assert.equal(ent.ev.subir, 0); assert.equal(ent.ev.implementar.length, 0); assert.equal(ent.ev.anotado.length, 0);
  assert.match(texto(ent), /Ensayo correcto/);
});

test('publicar: push, espera pruebas y página, luego BoletaAPI en la MISMA implementación', async () => {
  const ent = entorno({ porSubir: 1, distCodigo: CODIGO + '//nuevo' });
  const r = await D.publicar(ent, {});
  assert.equal(ent.ev.push, 1); assert.equal(ent.ev.subir, 1);
  assert.equal(ent.ev.implementar.length, 1); assert.equal(ent.ev.implementar[0].v, '');
  assert.equal(r.versionNueva, '15');
  assert.deepEqual(ent.ev.anotado.map((e) => [e.accion, e.versionAnterior, e.versionNueva]), [['publicar', '14', '15']]);
  const t = texto(ent);
  assert.ok(t.indexOf('» GitHub') < t.indexOf('» BoletaAPI'), 'la página va antes que la API');
});

test('publicar: si la API ya tiene el código, no la toca', async () => {
  const ent = entorno({});
  await D.publicar(ent, {});
  assert.equal(ent.ev.subir, 0); assert.equal(ent.ev.implementar.length, 0);
});

test('publicar se detiene antes de cambiar nada: cambios, GitHub por delante, pruebas, editor, permisos, implementación ajena', async () => {
  const casos = [
    [{ cambios: ['site/x.js'] }, /cambios sin guardar/],
    [{ porTraer: 1 }, /Traer cambios/],
    [{ npmFalla: 'test' }, /npm run test falló/],
    [{ npmFalla: 'check' }, /npm run check falló/],
    [{ editor: { 'BoletaAPI.js': '// editado', 'appsscript.json': MANIF }, distCodigo: CODIGO + '//n' }, /editor de BoletaAPI tiene cambios/],
    [{ distCodigo: CODIGO + '//n', distManif: JSON.stringify({ oauthScopes: ['https://www.googleapis.com/auth/drive'] }) }, /permisos distintos/],
    [{ version: 'HEAD' }, /@HEAD/],
    [{ editor: { 'Código.js': CODIGO, 'appsscript.json': MANIF }, publicado: { 'Código.js': CODIGO, 'appsscript.json': MANIF }, distCodigo: CODIGO + '//n' }, /reemplazar-archivos/]
  ];
  for (const [o, re] of casos) {
    const ent = entorno(Object.assign({ porSubir: 1 }, o));
    await assert.rejects(D.publicar(ent, {}), re);
    assert.equal(ent.ev.push, 0, String(re)); assert.equal(ent.ev.subir, 0, String(re));
  }
});

test('publicar: con «reemplazar» sí sustituye Código.gs', async () => {
  const ent = entorno({ editor: { 'Código.js': CODIGO, 'appsscript.json': MANIF }, publicado: { 'Código.js': CODIGO, 'appsscript.json': MANIF }, distCodigo: CODIGO + '//n' });
  await D.publicar(ent, { reemplazar: true });
  assert.equal(ent.ev.subir, 1);
});

test('publicar sin BoletaAPI conectada (o con otra cuenta / otra implementación) hace solo GitHub', async () => {
  for (const o of [{ sinConfig: true }, { cuenta: 'otra@gmail.com' }, { cuenta: '' }, { otroDep: true }]) {
    const ent = entorno(Object.assign({ porSubir: 1 }, o));
    await D.publicar(ent, {});
    assert.equal(ent.ev.push, 1); assert.equal(ent.ev.subir, 0); assert.equal(ent.ev.implementar.length, 0);
    assert.match(texto(ent), /BoletaAPI no se actualizará/);
  }
});

test('publicar: pruebas de GitHub fallidas o canceladas → BoletaAPI no se toca', async () => {
  for (const [c, re] of [['failure', /fallaron/], ['cancelled', /canceló/]]) {
    const ent = entorno({ porSubir: 1, conclusion: c, distCodigo: CODIGO + '//n' });
    await assert.rejects(D.publicar(ent, {}), re);
    assert.equal(ent.ev.subir, 0);
  }
});

test('alta --simular espera la propiedad y muestra el negocio, sin tocar clientes.txt', async () => {
  const ent = entorno({ sondas: [{ status: 'invalid' }, { status: 'error' }, { status: 'invalid', brand: { company: 'NUEVA SAS' } }] });
  const r = await D.alta(ent, { nombre: 'nueva', simular: true });
  assert.equal(r.negocio, 'NUEVA SAS');
  assert.equal(ent.ev.clientes, 'toyo\nquerendona\n'); assert.equal(ent.ev.push, 0);
  const t = texto(ent);
  assert.match(t, /◆ propiedad: CLIENTE_nueva/); assert.match(t, /◆ negocio: NUEVA SAS/);
  assert.doesNotMatch(t, /\|(?!SECRET_KEY_DE)[A-Za-z0-9_-]{20,}/, 'nunca muestra un ID|clave');
});

test('alta real: commit solo de clientes.txt, push, pruebas, valor para AppSheet', async () => {
  const ent = entorno({ sondas: [{ status: 'invalid', brand: { company: 'NUEVA SAS' } }] });
  await D.alta(ent, { nombre: 'nueva', negocio: 'NUEVA SAS', esperar: 0 });
  assert.equal(ent.ev.clientes, 'toyo\nquerendona\nnueva\n');
  assert.deepEqual(ent.ev.commits, ['Alta de empresa nueva']); assert.equal(ent.ev.push, 1);
  assert.match(texto(ent), /◆ appsheet: https:\/\/factupos\.github\.io\/BoletasFactupos\/nueva\//);
  assert.equal(ent.ev.anotado[0].accion, 'alta');
});

test('alta se detiene: nombre malo, commits sin publicar, libro distinto al del ensayo, API sin la propiedad', async () => {
  await assert.rejects(D.alta(entorno({}), { nombre: 'Mala' }), /minúsculas/);
  const conApi = entorno({ porSubir: 1 }); conApi.tocados = () => ['apps-script/src/Api.gs'];
  await assert.rejects(D.alta(conApi, { nombre: 'nueva' }), /Actualizar todas/);
  const ent = entorno({ sondas: [{ status: 'invalid', brand: { company: 'OTRA' } }] });
  await assert.rejects(D.alta(ent, { nombre: 'nueva', negocio: 'NUEVA SAS', esperar: 0 }), /ya no es el del ensayo/);
  assert.equal(ent.ev.clientes, 'toyo\nquerendona\n'); assert.equal(ent.ev.push, 0);
  const sin = entorno({ sondas: [{ status: 'invalid' }] });
  await assert.rejects(D.alta(sin, { nombre: 'nueva', negocio: 'X', esperar: 0 }), /aún no reconoce/);
  assert.equal(sin.ev.push, 0);
});

test('alta de una empresa ya registrada solo informa', async () => {
  const ent = entorno({});
  const r = await D.alta(ent, { nombre: 'toyo', simular: true });
  assert.equal(r.yaEstaba, true); assert.equal(ent.ev.push, 0);
});

test('revertir: misma implementación, versión pedida; exige cuenta correcta', () => {
  const ent = entorno({});
  D.revertir(ent, { version: '12' });
  assert.deepEqual(ent.ev.implementar, [{ d: 'Reversión a v12', v: '12' }]);
  assert.deepEqual(ent.ev.anotado.map((e) => [e.versionAnterior, e.versionNueva]), [['14', '12']]);
  const sim = entorno({}); D.revertir(sim, { version: '12', simular: true }); assert.equal(sim.ev.implementar.length, 0);
  assert.throws(() => D.revertir(entorno({ cuenta: 'otra@gmail.com' }), { version: '12' }), /no es la dueña/);
  assert.throws(() => D.revertir(entorno({}), { version: 'x' }), /versión/);
});

test('configurar: encuentra BoletaAPI por su implementación y guarda solo la huella de la cuenta', () => {
  const ent = entorno({});
  D.configurar(ent);
  assert.equal(ent.ev.config.scriptId, 'B'.repeat(30));
  assert.equal(ent.ev.config.deploymentId, DEP);
  assert.equal(ent.ev.config.huellaCuenta, L.huella(CORREO));
  assert.ok(!JSON.stringify(ent.ev.config).includes('@'), 'no guarda el correo');
  assert.throws(() => D.configurar(entorno({ cuenta: 'otra@gmail.com' })), /no es de perezrifas8/);
  assert.throws(() => D.configurar(entorno({ cuenta: '' })), /clasp login/);
});

// ---------- Lista cerrada de acciones ----------
test('acciones: lista cerrada y argumentos fijos', () => {
  const cl = 'toyo\n';
  assert.throws(() => A.argumentos(cl, { accion: 'borrar' }), /desconocida/);
  assert.throws(() => A.argumentos(cl, { accion: 'toString' }), /desconocida/);
  assert.throws(() => A.argumentos(cl, null), /desconocida/);
  assert.deepEqual(A.argumentos(cl, { accion: 'todas', simular: true }).args, ['publicar', '--simular']);
  assert.deepEqual(A.argumentos(cl, { accion: 'todas', reemplazar: true }).args, ['publicar', '--reemplazar-archivos']);
  assert.equal(A.argumentos(cl, { accion: 'todas' }).produccion, true);
  assert.deepEqual(A.argumentos(cl, { accion: 'alta', nombre: 'nueva', simular: true }).args, ['alta', '--nombre=nueva', '--simular']);
  assert.deepEqual(A.argumentos(cl, { accion: 'alta', nombre: 'nueva' }).args, ['alta', '--nombre=nueva', '--esperar=600'], 'un solo paso: espera la propiedad');
  assert.equal(A.argumentos(cl, { accion: 'alta', nombre: 'nueva' }).produccion, true);
  assert.deepEqual(A.argumentos(cl, { accion: 'alta', nombre: 'nueva', negocio: 'NUEVA SAS' }).args, ['alta', '--nombre=nueva', '--negocio=NUEVA SAS', '--esperar=600']);
  assert.throws(() => A.argumentos(cl, { accion: 'alta', nombre: 'nueva', negocio: 'a\nb' }), /no válido/);
  assert.throws(() => A.argumentos(cl, { accion: 'alta', nombre: '--simular' }), /minúsculas|guiones/);
  assert.deepEqual(A.argumentos(cl, { accion: 'revertir', version: '12' }).args, ['revertir', '--version=12']);
  assert.throws(() => A.argumentos(cl, { accion: 'revertir', version: '12 --x' }), /Versión/);
  assert.deepEqual(A.argumentos(cl, { accion: 'configurar', simular: true }).args, ['configurar']);
});

// ---------- Servidor local ----------
async function conPanel(op, fn) {
  const panel = crearPanel(Object.assign({ demo: true, velocidadDemo: 0, clave: 'k'.repeat(32), registros: false }, op));
  const p = await panel.escuchar(0);
  const base = 'http://127.0.0.1:' + p;
  try { await fn(base, panel); } finally { await panel.cerrar(); }
}
const pedir = (url, op) => fetch(url, op).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null), headers: r.headers }));

test('servidor: sin clave 401, Origin ajeno 403, interfaz con CSP', async () => {
  await conPanel({}, async (base, panel) => {
    assert.equal((await pedir(base + '/api/inicio')).status, 401);
    assert.equal((await pedir(base + '/api/inicio', { headers: { 'x-bdg-clave': 'mala' } })).status, 401);
    const ok = await pedir(base + '/api/inicio', { headers: { 'x-bdg-clave': panel.clave } });
    assert.equal(ok.status, 200); assert.equal(ok.json.demo, true); assert.ok(ok.json.empresas.length >= 3);
    const ajeno = await pedir(base + '/api/trabajos', { method: 'POST', headers: { 'x-bdg-clave': panel.clave, Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{"accion":"todas"}' });
    assert.equal(ajeno.status, 403);
    const r = await fetch(base + '/');
    assert.equal(r.status, 200); assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal((await pedir(base + '/../package.json')).status, 404);
  });
});

test('servidor: un trabajo a la vez, acción desconocida rechazada, validar nombre', async () => {
  await conPanel({ velocidadDemo: 1 }, async (base, panel) => {
    const h = { 'x-bdg-clave': panel.clave, Origin: base, 'Content-Type': 'application/json' };
    assert.equal((await pedir(base + '/api/trabajos', { method: 'POST', headers: h, body: '{"accion":"rm"}' })).status, 400);
    const v = await pedir(base + '/api/validar', { method: 'POST', headers: h, body: '{"nombre":"Mala"}' });
    assert.equal(v.json.ok, false);
    const t1 = await pedir(base + '/api/trabajos', { method: 'POST', headers: h, body: '{"accion":"todas","simular":true}' });
    assert.equal(t1.status, 200); assert.equal(t1.json.trabajo.simular, true);
    const t2 = await pedir(base + '/api/trabajos', { method: 'POST', headers: h, body: '{"accion":"todas","simular":true}' });
    assert.equal(t2.status, 409);
  });
});

test('servidor: el Host debe ser el del panel (DNS rebinding)', async () => {
  await conPanel({}, async (base) => {
    const http = await import('node:http');
    const port = new URL(base).port;
    const status = await new Promise((ok) => http.get({ host: '127.0.0.1', port, path: '/api/salud', headers: { host: 'evil.example:' + port } }, (r) => { r.resume(); ok(r.statusCode); }));
    assert.equal(status, 403);
  });
});

test('las herramientas del panel no contienen IDs de libro ni claves', () => {
  const dir = path.join(L.ROOT, 'tools');
  const archivos = [];
  const recorrer = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? recorrer(path.join(d, e.name)) : archivos.push(path.join(d, e.name))));
  recorrer(dir);
  for (const f of archivos) {
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /1[A-Za-z0-9_-]{43}/, f + ' parece contener un ID de libro');
    assert.doesNotMatch(t, /AKfycb[A-Za-z0-9_-]{30,}/, f + ' contiene un deploymentId');
  }
});
