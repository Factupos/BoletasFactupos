/** Pruebas de apps-script/BoletaApi.gs ejecutado en el simulador de Apps Script. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createGas } from '../dev/gas-runtime.mjs';
import { book, TEST_SECRET } from '../dev/fixtures.mjs';

const SHEET_ID = '1_qy_ID_DE_PRUEBA_QUE_NO_DEBE_SALIR';
const NOW = '2026-12-01T15:00:00Z'; // 10:00 en Bogotá

function gas(opts = {}) {
  return createGas({ sheets: book(), props: { SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: SHEET_ID, BDG_PAGES_URL: 'https://demo.github.io/boletas/' }, now: NOW, ...opts });
}
const hmacHex = (msg, key = TEST_SECRET) => crypto.createHmac('sha256', key).update(msg).digest('hex');

test('token: ida y vuelta, 22 caracteres, número no legible', () => {
  const g = gas();
  for (const [n, f] of [['1', '31/12/2026'], ['0427', '2027-01-15'], [9999, ''], ['27', '1/2/2030']]) {
    const t = g.ctx.BOLETA_TOKEN(n, f);
    assert.match(t, /^[A-Za-z0-9_-]{22}$/);
    const d = g.ctx.bdgTokenDecode_(t);
    assert.equal(d.numero, Number(n));
    if (f) assert.equal(g.ctx.bdgIso_(d.until), g.ctx.bdgIso_(g.ctx.bdgParseDate_(f, false, true)));
    else assert.equal(d.until, null);
  }
  // fecha día/mes (Colombia) en el generador
  assert.equal(g.ctx.bdgIso_(g.ctx.bdgTokenDecode_(g.ctx.BOLETA_TOKEN('1', '1/2/2030')).until), '2030-02-01');
  // mismos datos → mismo token; número distinto → token sin parecido
  assert.equal(g.ctx.BOLETA_TOKEN('1', '31/12/2026'), g.ctx.BOLETA_TOKEN(1, '2026-12-31'));
  assert.notEqual(g.ctx.BOLETA_TOKEN('1', '31/12/2026').slice(0, 8), g.ctx.BOLETA_TOKEN('2', '31/12/2026').slice(0, 8));
});

test('token: cualquier alteración se rechaza', () => {
  const g = gas();
  const t = g.ctx.BOLETA_TOKEN('27', '31/12/2026');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (let i = 0; i < 21; i++) {           // el último carácter tiene bits de relleno
    const c = alphabet[(alphabet.indexOf(t[i]) + 1) % 64];
    const bad = t.slice(0, i) + c + t.slice(i + 1);
    assert.equal(g.ctx.bdgTokenDecode_(bad), null, 'posición ' + i);
  }
  assert.equal(g.ctx.bdgTokenDecode_(t + 'A'), null);
  assert.equal(g.ctx.bdgTokenDecode_(''), null);
  // otra clave no puede leerlo
  const other = createGas({ sheets: book(), props: { SECRET_KEY: 'otra-clave' }, now: NOW });
  assert.equal(other.ctx.bdgTokenDecode_(t), null);
});

test('API ?t=: boleta válida con datos y sello, sin ID del libro ni clave', () => {
  const g = gas();
  const res = g.request({ api: '1', t: g.ctx.BOLETA_TOKEN('27', '31/12/2026') });
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.ticket, { number: '0027', found: true, name: 'Juan Pérez', phone: '311 555 0000', address: 'Calle 10 # 5-20', paid: 20000, due: 30000 });
  assert.equal(res.until, '2026-12-31');
  assert.equal(res.today, '2026-12-01');
  assert.equal(res.brand.company, 'Gran Rifa DG');
  assert.equal(res.brand.theme, 'neon');
  assert.equal(res.security.verified, true);
  assert.match(res.security.fingerprint, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  const raw = JSON.stringify(res);
  assert.ok(!raw.includes(SHEET_ID), 'no expone el ID del libro');
  assert.ok(!raw.includes(TEST_SECRET), 'no expone la clave');
  assert.ok(!raw.includes('777'), 'no expone el código de la columna H');
});

test('API: vencida el día siguiente, válida el mismo día (hora Bogotá)', () => {
  const g = gas();
  assert.equal(g.request({ t: g.ctx.BOLETA_TOKEN('1', '30/11/2026') }).status, 'expired');
  assert.equal(g.request({ t: g.ctx.BOLETA_TOKEN('1', '01/12/2026') }).status, 'ok');
  // 23:30 del 1-dic en Bogotá = 04:30Z del 2-dic: sigue siendo 1-dic
  const late = createGas({ sheets: book(), props: { SECRET_KEY: TEST_SECRET }, now: '2026-12-02T04:30:00Z' });
  assert.equal(late.request({ t: late.ctx.BOLETA_TOKEN('1', '01/12/2026') }).status, 'ok');
  const exp = g.request({ t: g.ctx.BOLETA_TOKEN('1', '30/11/2026') });
  assert.equal(exp.until, '2026-11-30');
  assert.equal(exp.ticket, undefined, 'una boleta vencida no devuelve datos personales');
});

test('API: token inválido / sin parámetros', () => {
  const g = gas();
  assert.equal(g.request({ t: 'AAAAAAAAAAAAAAAAAAAAAA' }).status, 'invalid');
  assert.equal(g.request({}).status, 'invalid');
  assert.equal(g.request({ n: '0027', fe: '31122030' }).status, 'invalid', 'número plano + fe es falsificable: no se acepta');
});

test('API: boleta no registrada en el libro', () => {
  const g = gas();
  const res = g.request({ t: g.ctx.BOLETA_TOKEN('5555', '') });
  assert.equal(res.status, 'ok');
  assert.equal(res.ticket.found, false);
  assert.equal(res.ticket.number, '5555');
  assert.equal(res.until, null);
});

test('enlaces heredados: ?k= con fe firmada, fe simple y cd', () => {
  const g = gas();
  const k = hmacHex('0027');
  const payload = Buffer.from('31122026').toString('base64url');
  const feSigned = payload + '.' + hmacHex(payload);
  assert.equal(g.request({ k, fe: feSigned }).status, 'ok');
  assert.equal(g.request({ k, fe: payload + '.' + 'f'.repeat(64) }).status, 'invalid');
  assert.equal(g.request({ k, fe: '30112026' }).status, 'expired');
  assert.equal(g.request({ k, fe: '2026-12-01' }).status, 'ok');
  assert.equal(g.request({ k, cd: '0777' }).status, 'ok', 'cd ignora ceros a la izquierda');
  assert.equal(g.request({ k, cd: '778' }).status, 'invalid');
  assert.equal(g.request({ n: '1', cd: '123' }).status, 'ok');
  assert.equal(g.request({ k: hmacHex('0027', 'otra') , fe: '2026-12-01' }).status, 'invalid');
  assert.equal(g.request({ k }).status, 'invalid', 'sin cd ni fe');
});

test('control del servidor AQ2', () => {
  const b = book();
  b.Notificaciones[1][42] = '30/11/2026';
  let g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  let r = g.request({ t: g.ctx.BOLETA_TOKEN('1', '') });
  assert.equal(r.status, 'paused');
  assert.equal(r.ticket, undefined);
  b.Notificaciones[1][42] = new Date(Date.UTC(2026, 11, 1, 17));
  g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  assert.equal(g.request({ t: g.ctx.BOLETA_TOKEN('1', '') }).status, 'ok');
  b.Notificaciones[1][42] = 'basura';
  g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  assert.equal(g.request({ t: g.ctx.BOLETA_TOKEN('1', '') }).status, 'paused');
});

test('importes: misma semántica que el sistema actual', () => {
  const { bdgAmount_ } = gas().ctx;
  assert.equal(bdgAmount_(null), null);
  assert.equal(bdgAmount_(''), null);
  assert.equal(bdgAmount_(0), 0);
  assert.equal(bdgAmount_(20000.4), 20000);
  assert.equal(bdgAmount_(-1), -1);
  assert.equal(bdgAmount_('-5.000'), -1);
  assert.equal(bdgAmount_('15.000'), 15000);
  assert.equal(bdgAmount_('$ 20.000,50'), 20000);
  assert.equal(bdgAmount_('abc'), null);
});

test('tema, términos y mensaje desde Notificaciones', () => {
  const b = book();
  b.Notificaciones[6][1] = 4; b.Notificaciones[7][1] = 'No'; b.Notificaciones[8][1] = 'Hola {nombre}';
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  g.ctx.BDG_CFG.DEV_LOCALHOST = true;
  const r = g.request({ t: g.ctx.BOLETA_TOKEN('1', '') });
  assert.equal(r.brand.theme, 'aurora');
  assert.equal(r.brand.terms, '');
  assert.equal(r.brand.shareText, 'Hola {nombre}');
});

test('enlaces de Drive se convierten en imagen directa', () => {
  const { bdgImgUrl_ } = gas().ctx;
  assert.equal(bdgImgUrl_('https://drive.google.com/file/d/AbC_12-x/view?usp=sharing'), 'https://drive.google.com/thumbnail?id=AbC_12-x&sz=w1600');
  assert.equal(bdgImgUrl_('https://drive.google.com/open?id=XYZ'), 'https://drive.google.com/thumbnail?id=XYZ&sz=w1600');
  assert.equal(bdgImgUrl_('javascript:alert(1)'), '');
  assert.equal(bdgImgUrl_('http://x.com/a.png', true), '');
});

test('rendimiento: configuración cacheada y fila indexada', () => {
  const b = book();
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  const t = g.ctx.BOLETA_TOKEN('27', '');
  g.request({ t });
  g.newExecution();
  assert.ok(g.cacheStore.has('bdg:cfg:v1'));
  assert.equal(g.cacheStore.get('bdg:row:0027'), '3');
  assert.equal(g.request({ t }).ticket.name, 'Juan Pérez');
  // si las filas se reordenan, el índice se verifica y se corrige solo
  const rows = b.Numero_De_Rifas;
  [rows[1], rows[2]] = [rows[2], rows[1]];
  g.newExecution();
  assert.equal(g.request({ t }).ticket.name, 'Juan Pérez');
  assert.equal(g.cacheStore.get('bdg:row:0027'), '2');
});

test('proxy de imágenes: solo nombres permitidos, URL siempre del libro', () => {
  const g = gas();
  assert.equal(g.request({ img: 'https://evil.example/x.png' }).status, 'invalid');
  assert.equal(g.request({ img: 'otra' }).status, 'invalid');
});

test('BOLETA_ENLACE con rangos', () => {
  const g = gas();
  const out = g.ctx.BOLETA_ENLACE([['1'], ['27'], ['']], [['31/12/2026'], [''], ['']]);
  assert.equal(out.length, 3);
  assert.match(out[0][0], /^https:\/\/demo\.github\.io\/boletas\/\?t=[A-Za-z0-9_-]{22}$/);
  assert.match(out[1][0], /\?t=/);
  assert.equal(out[2][0], '');
  assert.equal(g.ctx.BOLETA_TOKEN('abc', ''), 'Número inválido');
  assert.equal(g.ctx.BOLETA_TOKEN('1', '32/13/2026'), 'Fecha inválida');
});
