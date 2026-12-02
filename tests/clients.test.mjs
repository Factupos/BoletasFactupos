/** Varias empresas en una sola BoletaAPI: cada una con su libro y su clave, sin cruces. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createGas } from '../dev/gas-runtime.mjs';
import { book, TEST_SECRET } from '../dev/fixtures.mjs';

const NOW = '2026-12-01T15:00:00Z';
const MAIN_ID = '1_libro_principal_de_prueba_xx';
const A_ID = '1_libro_alfa_de_prueba_xxxxxxx', A_KEY = 'clave-alfa-solo-pruebas';
const B_ID = '1_libro_beta_de_prueba_xxxxxxx', B_KEY = 'clave-beta-solo-pruebas';
const hmac = (key, msg) => crypto.createHmac('sha256', key).update(msg).digest('hex');

/** Libro de prueba con otro nombre, tema y código H de la 0027. */
function variant(company, theme, code27, name27) {
  const b = book();
  b.Configuracion[1][1] = company;
  b.Notificaciones[6][1] = theme;
  const r = b.Numero_De_Rifas.find((x) => x[0] === '0027');
  r[7] = code27; r[3] = name27;
  return b;
}

function gas(extraProps = {}) {
  return createGas({
    sheets: book(),
    books: { [A_ID]: variant('Rifas Alfa', 5, 'ZA27', 'Cliente de Alfa'), [B_ID]: variant('Rifas Beta', 4, 'ZB27', 'Cliente de Beta') },
    props: {
      SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: MAIN_ID, BDG_PAGES_URL: 'https://factupos.github.io/BoletasFactupos/',
      CLIENTE_alfa: `${A_ID}|${A_KEY}`, CLIENTE_beta: `${B_ID}|${B_KEY}`, ...extraProps
    },
    now: NOW
  });
}

test('cada cliente lee SU libro con SU clave: nombre, tema y datos propios', () => {
  const g = gas();
  const a = g.request({ cliente: 'alfa', k: hmac(A_KEY, '0027'), CD: 'ZA27' });
  assert.equal(a.status, 'ok');
  assert.equal(a.brand.company, 'Rifas Alfa');
  assert.equal(a.brand.theme, 'tropical');
  assert.equal(a.ticket.name, 'Cliente de Alfa');
  const b = g.request({ cliente: 'beta', k: hmac(B_KEY, '0027'), CD: 'ZB27' });   // misma ejecución: sin arrastrar nada de alfa
  assert.equal(b.status, 'ok');
  assert.equal(b.brand.company, 'Rifas Beta');
  assert.equal(b.brand.theme, 'aurora');
  assert.equal(b.ticket.name, 'Cliente de Beta');
  const main = g.request({ k: hmac(TEST_SECRET, '0027'), CD: '777' });     // sin cliente: libro principal de siempre
  assert.equal(main.status, 'ok');
  assert.equal(main.brand.company, 'Gran Rifa DG');
  assert.equal(main.ticket.name, 'Juan Pérez');
});

test('el enlace de un cliente no abre el libro de otro (ni del principal)', () => {
  const g = gas();
  const kA = hmac(A_KEY, '0027');
  for (const c of ['beta', '']) {
    const r = g.request({ cliente: c, k: kA, CD: 'ZA27' });
    assert.notEqual(r.status, 'ok', 'cliente ' + (c || 'principal'));
    assert.ok(!JSON.stringify(r).includes('Cliente de Alfa'));
  }
  // con el código H de beta pero la firma de alfa: tampoco
  assert.notEqual(g.request({ cliente: 'beta', k: kA, CD: 'ZB27' }).status, 'ok');
  // token ?t= firmado con la clave de alfa
  g.ctx.bdgUseClient_('alfa');
  const t = g.ctx.BOLETA_TOKEN('27', '', 'ZA27');
  g.ctx.bdgUseClient_('');
  g.newExecution();
  assert.equal(g.request({ cliente: 'alfa', t }).status, 'ok');
  assert.equal(g.request({ cliente: 'beta', t }).status, 'invalid');
  assert.equal(g.request({ t }).status, 'invalid');
  // y un token del libro principal no sirve en un cliente
  const tMain = g.ctx.BOLETA_TOKEN('27', '', '777');
  assert.equal(g.request({ cliente: 'alfa', t: tMain }).status, 'invalid');
});

test('cliente desconocido o mal escrito: inválido, sin abrir ningún libro ni mostrar marca', () => {
  const g = gas();
  for (const c of ['zeta', 'Alfa B', '../x', '-alfa', 'a'.repeat(40), 'alfa|x']) {
    const before = g.stats.openById;
    const r = g.request({ cliente: c, k: hmac(A_KEY, '0027'), CD: 'ZA27' });
    assert.equal(r.status, 'invalid', c);
    assert.equal(r.brand, undefined);
    assert.equal(g.stats.openById, before, 'no abre libros: ' + c);
  }
  // nombre en mayúsculas = mismo cliente
  assert.equal(g.request({ cliente: 'ALFA', k: hmac(A_KEY, '0027'), CD: 'ZA27' }).status, 'ok');
  // valor de la propiedad mal formado → cliente inexistente
  const bad = gas({ CLIENTE_gama: 'sin-separador', CLIENTE_delta: `${A_ID}|` });
  assert.equal(bad.request({ cliente: 'gama', k: 'x', CD: 'y' }).status, 'invalid');
  assert.equal(bad.request({ cliente: 'delta', k: 'x', CD: 'y' }).status, 'invalid');
});

test('caché separada por cliente (y por libro); la del principal conserva sus claves', () => {
  const g = gas();
  g.request({ cliente: 'alfa', k: hmac(A_KEY, '0027'), CD: 'ZA27' });
  g.request({ cliente: 'beta', k: hmac(B_KEY, '0027'), CD: 'ZB27' });
  g.request({ k: hmac(TEST_SECRET, '0027'), CD: '777' });
  const keys = [...g.cacheStore.keys()];
  assert.ok(keys.includes('bdg:cfg:v1'), 'principal sin cambios');
  assert.equal(keys.filter((k) => /^bdg:c:alfa:[0-9a-f]{8}:cfg:v1$/.test(k)).length, 1);
  assert.equal(keys.filter((k) => /^bdg:c:beta:[0-9a-f]{8}:cfg:v1$/.test(k)).length, 1);
  assert.ok(keys.every((k) => k.length < 250), 'claves dentro del límite de CacheService');
  // la configuración cacheada de alfa no se usa para beta aunque cambie su libro
  g.newExecution();
  assert.equal(g.request({ cliente: 'beta', k: hmac(B_KEY, '0027'), CD: 'ZB27' }).brand.company, 'Rifas Beta');
  // si CLIENTE_alfa pasa a otro libro, no se reutiliza nada de la caché anterior
  const g2 = gas();
  g2.ctx.bdgUseClient_('alfa');
  const ns1 = g2.ctx.bdgClient_().ns;
  const g3 = gas({ CLIENTE_alfa: `${B_ID}|${A_KEY}` });
  g3.ctx.bdgUseClient_('alfa');
  assert.notEqual(g3.ctx.bdgClient_().ns, ns1);
});

test('bdgLimpiarCache borra la configuración de todos los libros', () => {
  const g = gas();
  g.request({ cliente: 'alfa', k: hmac(A_KEY, '0027'), CD: 'ZA27' });
  g.request({ cliente: 'beta', k: hmac(B_KEY, '0027'), CD: 'ZB27' });
  g.request({ k: hmac(TEST_SECRET, '0027'), CD: '777' });
  assert.match(g.ctx.bdgLimpiarCache(), /3 libros/);
  assert.equal([...g.cacheStore.keys()].filter((k) => /cfg:v1$/.test(k)).length, 0);
});

test('enlaces y verificación por cliente', () => {
  const g = gas();
  g.ctx.bdgUseClient_('alfa');
  assert.match(g.ctx.BOLETA_ENLACE('27', '', 'ZA27'), /^https:\/\/factupos\.github\.io\/BoletasFactupos\/alfa\/\?t=[A-Za-z0-9_-]{27}$/);
  g.ctx.bdgUseClient_('');
  assert.match(g.ctx.BOLETA_ENLACE('27', '', '777'), /^https:\/\/factupos\.github\.io\/BoletasFactupos\/\?t=/);
  assert.doesNotThrow(() => g.ctx.bdgVerificarInstalacion());
  // propiedad mal escrita o libro sin acceso → se informa con el nombre
  const bad = gas({ CLIENTE_Mal: `${A_ID}|x`, CLIENTE_sinacceso: '1_libro_que_no_existe_xxxxxxxx|x' });
  assert.throws(() => bad.ctx.bdgVerificarInstalacion(), (e) => /CLIENTE_Mal/.test(e.message) && /sinacceso/.test(e.message) && !/alfa:/.test(e.message));
  // valor al revés (CLAVE|ID): el aviso explica el orden y NO repite la clave
  const swapped = gas({ CLIENTE_alfa: `${A_KEY.replace(/-/g, '_')}_xxxx|${A_ID}` });
  assert.throws(() => swapped.ctx.bdgVerificarInstalacion(), (e) => /ID_DEL_LIBRO\|CLAVE/.test(e.message) && !e.message.includes(A_KEY.replace(/-/g, '_')) && !e.message.includes(A_ID));
});

test('la respuesta de un cliente no expone su libro ni su clave', () => {
  const g = gas();
  const raw = JSON.stringify(g.request({ cliente: 'alfa', k: hmac(A_KEY, '0027'), CD: 'ZA27' }));
  for (const s of [A_ID, A_KEY, B_ID, B_KEY, MAIN_ID, TEST_SECRET, 'ZA27']) assert.ok(!raw.includes(s), s);
});

/* ---- Páginas por empresa (dev/build-clients.mjs) ---- */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clientPage, parseClients, SITE, LIST } from '../dev/build-clients.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('página de empresa: meta del cliente antes de boot.js y todas las rutas a ../assets existentes', () => {
  const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  const page = clientPage(html, 'alfa');
  const meta = page.indexOf('<meta name="bdg-client" content="alfa">');
  assert.ok(meta > 0 && meta < page.indexOf('boot.js'), 'boot.js debe poder leer el cliente');
  const refs = [...page.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^(https:|#)/.test(u));
  assert.ok(refs.length >= 8);
  for (const u of refs) {
    assert.match(u, /^\.\.\/assets\//, u);
    assert.ok(fs.existsSync(path.join(SITE, u.slice(3))), 'no existe ' + u);
  }
  assert.throws(() => clientPage(html, '../x'));
});

test('clientes.txt: válido; nombres inválidos, reservados o repetidos se rechazan', () => {
  const ids = parseClients(fs.readFileSync(LIST, 'utf8'));
  assert.ok(ids.length >= 1);
  assert.deepEqual(parseClients('# c\n alfa \n\nbeta-2 # nota\n'), ['alfa', 'beta-2']);
  for (const bad of ['Alfa', 'a b', 'assets', 'alfa\nalfa', '-x', 'x_y']) assert.throws(() => parseClients(bad), bad);
});

test('redirección del repositorio antiguo apunta a una empresa de clientes.txt y conserva el enlace', () => {
  const ids = parseClients(fs.readFileSync(LIST, 'utf8'));
  for (const f of ['index.html', '404.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'migracion', 'Boletatoyoclasicos', f), 'utf8');
    const m = /location\.replace\('https:\/\/factupos\.github\.io\/BoletasFactupos\/([a-z0-9-]+)\/' \+ location\.search \+ location\.hash\)/.exec(html);
    assert.ok(m, f);
    assert.ok(ids.includes(m[1]), m[1] + ' no está en clientes.txt');
  }
});

test('parámetro de empresa = cliente (Apps Script responde 400 a ?c=, comprobado en producción)', () => {
  const api = fs.readFileSync(path.join(ROOT, 'apps-script', 'src', 'Api.gs'), 'utf8');
  assert.match(api, /bdgUseClient_\(params\.cliente\)/);
  assert.doesNotMatch(api, /params\.c\b/);
  const boot = fs.readFileSync(path.join(SITE, 'assets', 'boot.js'), 'utf8');
  const js = fs.readFileSync(path.join(SITE, 'assets', 'js', 'api.js'), 'utf8');
  assert.match(boot, /p\.set\('cliente', client\)/);
  assert.doesNotMatch(boot + js, /set\('c'|\{ c: client/);
});
