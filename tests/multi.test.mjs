/**
 * Enlace corto de VARIAS boletas (?b=), formato de VendedoresGit (docs/ENLACE-VARIAS-BOLETAS.md):
 * 3 caracteres base62 por boleta + firma de 8 (HMAC con el código H actual de cada boleta). Todo o nada.
 * La referencia independiente es variasB (dev/fixtures.mjs, Node puro, como _buildVariasUrl_ de VendedoresGit).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGas } from '../dev/gas-runtime.mjs';
import { book, TEST_SECRET, variasB } from '../dev/fixtures.mjs';

const NOW = '2026-12-01T15:00:00Z';
const SHEET_ID = '1_qy_ID_DE_PRUEBA_QUE_NO_DEBE_SALIR';
const VECTOR_KEY = 'clave-de-prueba-123';

const gas = (sheets = book(), props = {}) => createGas({ sheets, props: { SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: SHEET_ID, ...props }, now: NOW });
/** Libro con la numeración habitual: boleta n en la fila n + 2 (0000…count-1), código H propio y abonos variados. */
function bigBook(count = 10000) {
  const b = book();
  const rows = [b.Numero_De_Rifas[0]];
  for (let n = 0; n < count; n++) {
    const id = String(n).padStart(4, '0');
    rows.push([id, '', n % 7 ? '80011111' : '', `Cliente ${id}`, '300 000 ' + id, 'Calle ' + n, '', 'H' + (n * 7919 % 100000), '', '', '', n % 3 ? 20000 : 50000, n % 3 ? 30000 : 0]);
  }
  b.Numero_De_Rifas = rows;
  return b;
}
const codeOf = (sheets, n) => sheets.Numero_De_Rifas.find((r) => Number(r[0]) === n)[7];
const ticketReads = (g) => g.stats.sheet.Numero_De_Rifas || 0;
const linkFor = (sheets, nums, key = TEST_SECRET) => variasB(nums.map((n) => [n, codeOf(sheets, n)]), key);

test('?b=: vector de prueba de la especificación (firma, números y orden)', () => {
  const g = gas(book(), { SECRET_KEY: VECTOR_KEY });
  const lista = [[12, 'AB12CD34'], [345, '0007'], [9999, '']];
  assert.equal(variasB(lista, VECTOR_KEY), '00C05Z2bHqekt9eux', 'la referencia reproduce el vector');
  assert.equal(variasB([[0, 'X Y'], [1, 'ñ|,']], VECTOR_KEY), '000001Zejm6uXb');
  const d = g.ctx.bdgMultiDecode_('00C05Z2bHqekt9eux');
  assert.deepEqual([...d.nums], [12, 345, 9999]);
  assert.equal(d.sig, 'qekt9eux');
  assert.equal(g.ctx.bdgMultiSig_(d.nums, ['AB12CD34', '0007', '']), 'qekt9eux');
  const d2 = g.ctx.bdgMultiDecode_('000001Zejm6uXb');
  assert.deepEqual([...d2.nums], [0, 1]);
  assert.equal(g.ctx.bdgMultiSig_(d2.nums, ['X Y', 'ñ|,']), 'Zejm6uXb');
  assert.equal(g.ctx.bdgMultiSig_([12, 345, 9999], [' AB12CD34 ', 7, null]), 'qekt9eux', 'H con espacios, número o vacía: como bdgCodeNorm_');
});

test('?b=: formato inválido → enlace inválido sin leer el libro (no base62, corto, largo que no cuadra, más del tope)', () => {
  const g = gas();
  const bad = ['00C05Z2bHqekt9e', '00C05Z2bHqekt9eu', '00C05Z2bHqekt9euxx', '000001Zejm6uX', '00C-5Z2bHqekt9eux', '00C 5Z2bHqekt9eux',
    '00C05Z2bHqékt9eux', '0'.repeat(3 * 501 + 8)];
  for (const b of bad) {
    g.newExecution();
    const res = g.request({ api: '1', b });
    assert.equal(res.status, 'invalid', b);
    assert.equal(res.tickets, undefined);
  }
  assert.equal(ticketReads(g) + g.stats.finds, 0, 'ningún enlace mal formado lee la hoja de boletas');
  assert.equal(g.ctx.bdgMultiDecode_('0'.repeat(3 * 500 + 8)).nums.length, 500, 'tope: 500 boletas por enlace');
  assert.equal(g.ctx.bdgMultiDecode_('0'.repeat(3 * 501 + 8)), null);
});

test('?b=: varias boletas válidas, en el orden del enlace, con datos, enlace propio ?t= y código corto', () => {
  const sheets = book(), g = gas(sheets);
  const b = linkFor(sheets, [427, 1, 27]);
  const res = g.request({ api: '1', b });
  assert.equal(res.status, 'ok');
  assert.equal(res.multi, true);
  assert.deepEqual(res.tickets.map((t) => t.number), ['0427', '0001', '0027']);
  const t27 = res.tickets[2];
  assert.deepEqual({ ...t27, token: undefined, code: undefined }, { number: '0027', found: true, name: 'Juan Pérez', phone: '311 555 0000', address: 'Calle 10 # 5-20', paid: 20000, due: 30000, token: undefined, code: undefined });
  assert.match(t27.code, /^[2-9A-HJ-NP-Z]{8}$/);
  for (const t of res.tickets) {
    const d = g.ctx.bdgTokenDecode_(t.token);
    assert.equal(String(d.numero).padStart(4, '0'), t.number, 'el ?t= de cada boleta abre esa boleta');
    assert.equal(d.until, null, 'sin vencimiento, como el enlace de VendedoresGit');
    g.newExecution();
    assert.equal(g.request({ api: '1', t: t.token }).status, 'ok');
  }
  assert.equal(res.security.verified, true);
  assert.match(res.security.fingerprint, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  assert.equal(res.until, null);
  const raw = JSON.stringify({ ...res, security: {} });
  assert.ok(!raw.includes(SHEET_ID) && !raw.includes(TEST_SECRET), 'sin ID del libro ni clave');
  for (const h of ['000123', '4271', '"777"']) assert.ok(!raw.includes(h), 'no expone el código H ' + h);
});

test('?b=: todo o nada — otra clave, número cambiado, CD cambiado, boleta inexistente → ninguna boleta, mismo error', () => {
  const sheets = bigBook(500), g = gas(sheets);
  const b = linkFor(sheets, [1, 27, 427]);
  assert.equal(g.request({ api: '1', b }).status, 'ok');
  const fails = [];
  const fail = (label, req) => { g.newExecution(); const r = g.request({ api: '1', ...req }); assert.equal(r.status, 'revoked', label); assert.equal(r.tickets, undefined, label); assert.equal(r.ticket, undefined, label); fails.push(r.message); };
  fail('otra clave', { b: linkFor(sheets, [1, 27, 427], 'otra-clave') });
  assert.equal(b.slice(3, 6), '00R', '27 en base62');
  fail('número cambiado (la 0028 existe y tiene su H)', { b: b.slice(0, 3) + '00S' + b.slice(6) });
  fail('orden cambiado', { b: b.slice(3, 6) + b.slice(0, 3) + b.slice(6) });
  fail('firma alterada', { b: b.slice(0, -1) + (b.slice(-1) === 'A' ? 'B' : 'A') });
  fail('boleta que no existe en el libro', { b: variasB([[1, codeOf(sheets, 1)], [5555, 'X']], TEST_SECRET) });
  fail('número fuera de 0–9999', { b: variasB([[1, codeOf(sheets, 1)], [12345, 'X']], TEST_SECRET) });
  sheets.Numero_De_Rifas[27 + 1][7] = 'CDNUEVO1';        // la 0027 cambió de dueño (CD nuevo)
  g.ctx.bdgLimpiarCache();
  fail('CD cambiado', { b });
  assert.equal(new Set(fails).size, 1, 'el mensaje no dice cuál falló');
  assert.doesNotMatch(fails[0], /0027|0001|0427|firma|clave/i);
});

test('?b=: H vacía → solo con BDG_LEGACY = si (la misma regla que ?k= sin CD)', () => {
  const sheets = book();
  const b = variasB([[1, '000123'], [100, '']], TEST_SECRET);   // 0100 no tiene código H
  assert.equal(gas(sheets).request({ api: '1', b }).status, 'revoked');
  const res = gas(sheets, { BDG_LEGACY: 'si' }).request({ api: '1', b });
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.tickets.map((t) => [t.number, !!t.token, t.code]), [['0001', true, res.tickets[0].code], ['0100', false, '']]);
  // aun con BDG_LEGACY, la firma tiene que cubrir la H vacía
  assert.equal(gas(sheets, { BDG_LEGACY: 'si' }).request({ api: '1', b: variasB([[1, '000123'], [100, 'X']], TEST_SECRET) }).status, 'revoked');
});

test('?b=: una sola llamada, lecturas en lote (100 boletas en ≤ 2 lecturas) y caché por enlace', () => {
  const sheets = bigBook(), g = gas(sheets);
  const nums = Array.from({ length: 100 }, (_, i) => (i * 7919 + 13) % 10000);
  const b = linkFor(sheets, nums);
  assert.equal(b.length, 3 * 100 + 8);
  g.newExecution();
  const res = g.request({ api: '1', b });
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.tickets.map((t) => Number(t.number)), nums, 'todas, en el orden del enlace');
  assert.ok(ticketReads(g) <= 2, 'lecturas de la hoja de boletas: ' + ticketReads(g));
  assert.equal(g.stats.finds, 0, 'sin TextFinder en la numeración habitual');
  // segunda apertura del mismo enlace: filas recordadas (br:), las mismas lecturas en bloque, sin buscar
  g.newExecution();
  const r1 = ticketReads(g);
  assert.equal(g.request({ api: '1', b }).status, 'ok');
  assert.ok(ticketReads(g) - r1 <= 2);
  assert.equal(g.stats.finds, 0);
  assert.ok([...g.cacheStore.keys()].some((k) => /^bdg:br:[0-9a-f]{32}$/.test(k)), 'caché por enlace');
  // pocas boletas cercanas: un solo bloque pequeño
  g.newExecution();
  const c0 = g.stats.cells, r2 = ticketReads(g);
  assert.equal(g.request({ api: '1', b: linkFor(sheets, [11, 20, 26]) }).status, 'ok');
  assert.equal(ticketReads(g) - r2, 1, 'tres boletas cercanas: una sola lectura');
  assert.ok(g.stats.cells - c0 <= 13 * 30, 'solo las filas cercanas: ' + (g.stats.cells - c0));
});

test('?b=: libro con otra numeración (filas corridas o desordenadas) también se resuelve y se verifica por la columna A', () => {
  const sheets = bigBook(400);
  sheets.Numero_De_Rifas.splice(1, 0, ['Subtítulo', '', '', '', '', '', '', '', '', '', '', '', '']);   // todo corrido una fila
  const g = gas(sheets);
  assert.equal(g.request({ api: '1', b: linkFor(sheets, [5, 6, 300]) }).status, 'ok');
  const mixed = book();                                   // libro de prueba: 0001, 0027, 0427, 0100, 9999 en filas 2–6
  const gm = gas(mixed);
  const res = gm.request({ api: '1', b: linkFor(mixed, [9999, 27, 1, 427]) });
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.tickets.map((t) => t.number), ['9999', '0027', '0001', '0427']);
});

test('?b=: número repetido en el enlace se muestra una vez; B10 = Si con un solo vendedor → su página', () => {
  const sheets = book();
  sheets.Notificaciones[9][1] = 'Si';
  const g = gas(sheets);
  const res = g.request({ api: '1', b: linkFor(sheets, [27, 27]) });
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.tickets.map((t) => t.number), ['0027']);
  const SELLER = /^https:\/\/factuposvt-demo\.github\.io\/\?view=public&pv=[0-9a-f]{16}&p=573001234567$/;
  assert.match(res.shop, SELLER);
  g.newExecution();
  assert.match(g.request({ api: '1', b: linkFor(sheets, [27, 427]) }).shop, SELLER, 'la 0427 no tiene vendedor: manda el de la 0027');
  sheets.Numero_De_Rifas[1][2] = '80022222';             // la 0001 es de otro vendedor
  g.newExecution();
  const two = g.request({ api: '1', b: linkFor(sheets, [27, 1]) });
  assert.equal(two.status, 'ok');
  assert.equal(two.shop, undefined, 'dos vendedores: botón a AY2 como siempre');
});

test('?b=: cada empresa con SU libro y SU clave (?cliente=); el enlace de otra empresa no abre', () => {
  const ID = '1_libro_cliente_solo_pruebas_xxx', KEY = 'clave-del-cliente';
  const cli = book();
  cli.Configuracion[1][1] = 'Rifas Cliente';
  const g = createGas({ sheets: book(), books: { [ID]: cli }, props: { SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: SHEET_ID, CLIENTE_demo: `${ID}|${KEY}` }, now: NOW });
  const ok = g.request({ api: '1', cliente: 'demo', b: linkFor(cli, [1, 27], KEY) });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.brand.company, 'Rifas Cliente');
  g.newExecution();
  assert.equal(g.request({ api: '1', cliente: 'demo', b: linkFor(cli, [1, 27], TEST_SECRET) }).status, 'revoked', 'firmado con la clave del libro principal');
  g.newExecution();
  assert.equal(g.request({ api: '1', b: linkFor(cli, [1, 27], KEY) }).status, 'revoked', 'sin cliente: libro principal y su clave');
  g.newExecution();
  assert.equal(g.request({ api: '1', cliente: 'otra', b: linkFor(cli, [1, 27], KEY) }).status, 'invalid');
});

test('?b= no cambia ?t= ni ?k=&CD=; con AQ2 pausado responde «paused» como siempre', () => {
  const sheets = book(), g = gas(sheets);
  const k = g.ctx.bdgHmacHex_(TEST_SECRET, '0027');
  assert.equal(g.request({ api: '1', k, CD: '777' }).status, 'ok');
  assert.equal(g.request({ api: '1', k, CD: '777' }).ticket.number, '0027');
  assert.equal(g.request({ api: '1', t: g.ctx.BOLETA_TOKEN('27', '', '777') }).ticket.number, '0027');
  sheets.Notificaciones[1][42] = '2020-01-01';
  g.ctx.bdgLimpiarCache();
  assert.equal(g.request({ api: '1', b: linkFor(sheets, [1, 27]) }).status, 'paused');
});
