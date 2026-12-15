/** Pruebas de apps-script/src/*.gs ejecutados en el simulador de Apps Script. */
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
/** Códigos de la columna H del libro de prueba (dev/fixtures.mjs). */
const CODES = { 1: '000123', 27: '777', 427: '4271', 9999: '1', 5555: 'X' };
const T = (g, n, f = '', c = CODES[Number(n)]) => g.ctx.BOLETA_TOKEN(n, f, c);
const hmacHex = (msg, key = TEST_SECRET) => crypto.createHmac('sha256', key).update(msg).digest('hex');

test('token: ida y vuelta, 27 caracteres, número y código H no legibles', () => {
  const g = gas();
  for (const [n, f] of [['1', '31/12/2026'], ['0427', '2027-01-15'], [9999, ''], ['27', '1/2/2030']]) {
    const t = T(g, n, f);
    assert.match(t, /^[A-Za-z0-9_-]{27}$/);
    const d = g.ctx.bdgTokenDecode_(t);
    assert.equal(d.numero, Number(n));
    if (f) assert.equal(g.ctx.bdgIso_(d.until), g.ctx.bdgIso_(g.ctx.bdgParseDate_(f, false, true)));
    else assert.equal(d.until, null);
  }
  // fecha día/mes (Colombia) en el generador
  assert.equal(g.ctx.bdgIso_(g.ctx.bdgTokenDecode_(T(g, '1', '1/2/2030')).until), '2030-02-01');
  // mismos datos → mismo token; número distinto → token sin parecido
  assert.equal(T(g, '1', '31/12/2026'), T(g, 1, '2026-12-31'));
  assert.notEqual(T(g, '1', '31/12/2026').slice(0, 8), T(g, '2', '31/12/2026', '777').slice(0, 8));
});

test('token: cualquier alteración se rechaza', () => {
  const g = gas();
  const t = T(g, '27', '31/12/2026');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (let i = 0; i < 26; i++) {           // el último carácter tiene bits de relleno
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
  const res = g.request({ api: '1', t: T(g, '27', '31/12/2026') });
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
  // nonce, huella y visualKey son hexadecimal aleatorio (HMAC con nonce): «777» sale ahí por azar ~0,6 % de las veces.
  const sinAzar = JSON.stringify({ ...res, security: { ...res.security, nonce: '', fingerprint: '', visualKey: '' } });
  assert.ok(!sinAzar.includes('777'), 'no expone el código de la columna H');
  assert.ok(!T(g, '27', '31/12/2026').includes('777'), 'el código H no viaja legible en la URL');
});

test('API: vencida el día siguiente, válida el mismo día (hora Bogotá)', () => {
  const g = gas();
  assert.equal(g.request({ t: T(g, '1', '30/11/2026') }).status, 'expired');
  assert.equal(g.request({ t: T(g, '1', '01/12/2026') }).status, 'ok');
  // 23:30 del 1-dic en Bogotá = 04:30Z del 2-dic: sigue siendo 1-dic
  const late = createGas({ sheets: book(), props: { SECRET_KEY: TEST_SECRET }, now: '2026-12-02T04:30:00Z' });
  assert.equal(late.request({ t: T(late, '1', '01/12/2026') }).status, 'ok');
  const exp = g.request({ t: T(g, '1', '30/11/2026') });
  assert.equal(exp.until, '2026-11-30');
  assert.equal(exp.ticket, undefined, 'una boleta vencida no devuelve datos personales');
});

test('API: token inválido / sin parámetros', () => {
  const g = gas();
  assert.equal(g.request({ t: 'AAAAAAAAAAAAAAAAAAAAAA' }).status, 'invalid');
  assert.equal(g.request({}).status, 'invalid');
  assert.equal(g.request({ n: '0027', fe: '31122030' }).status, 'invalid', 'número plano + fe es falsificable: no se acepta');
});

test('API: boleta no registrada en el libro → anulada (no hay código H con qué comparar)', () => {
  const g = gas();
  const res = g.request({ t: T(g, '5555', '') });
  assert.equal(res.status, 'revoked');
  assert.equal(res.ticket, undefined);
});

test('columna H: debe coincidir; si cambia o está vacía, se alerta y no se muestra nada', () => {
  const b = book();
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  const t = T(g, '27', '31/12/2026');
  assert.equal(g.request({ t }).status, 'ok');
  // ceros a la izquierda y espacios no cuentan (igual que el original)
  assert.equal(g.request({ t: T(g, '27', '31/12/2026', ' 0777 ') }).status, 'ok');
  assert.equal(g.request({ t: T(g, '27', '31/12/2026', '778') }).status, 'revoked');
  // se reasigna la boleta: cambia H → el enlace anterior queda anulado
  b.Numero_De_Rifas[2][7] = '888';
  g.newExecution();
  const r = g.request({ t });
  assert.equal(r.status, 'revoked');
  assert.equal(r.ticket, undefined, 'no devuelve datos personales');
  assert.equal(r.security, undefined);
  assert.match(r.message, /finalizado/);
  // H vacía → anulada
  b.Numero_De_Rifas[2][7] = '';
  g.newExecution();
  assert.equal(g.request({ t }).status, 'revoked');
  // nuevo enlace con el código nuevo → válido
  b.Numero_De_Rifas[2][7] = '888';
  g.newExecution();
  assert.equal(g.request({ t: T(g, '27', '31/12/2026', '888') }).status, 'ok');
});

test('enlace de AppSheet ?k=[HMAC]&CD=[Token]: activo por defecto, CD debe coincidir con la columna H', () => {
  const b = book();
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  const k = hmacHex('0027');
  // exactamente como lo arma AppSheet (CD en mayúsculas)
  const ok = g.request({ api: '1', k, CD: '777' });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.ticket.name, 'Juan Pérez');
  assert.equal(ok.until, null, 'como el original: sin vencimiento');
  assert.equal(g.request({ k: k.toUpperCase(), CD: '0777' }).status, 'ok', 'ceros a la izquierda y mayúsculas en k');
  assert.equal(g.cacheStore.has('bdg:k:' + k), false, 'búsqueda rápida por columna H: sin recorrer todo el libro');
  // Token distinto o vacío → alerta sin datos
  const bad = g.request({ k, CD: '778' });
  assert.equal(bad.status, 'revoked');
  assert.equal(bad.ticket, undefined);
  // k de otra boleta con el Token de la 0027 → no se mezclan
  assert.equal(g.request({ k: hmacHex('0001'), CD: '777' }).status, 'revoked');
  // k inventado → finalizada
  assert.equal(g.request({ k: 'f'.repeat(64), CD: '777' }).status, 'invalid');
  // la boleta se reasigna (cambia el Token): el enlace viejo deja de servir
  b.Numero_De_Rifas[2][7] = 'NUEVO9';
  g.newExecution();
  assert.equal(g.request({ k, CD: '777' }).status, 'revoked');
  assert.equal(g.request({ k, CD: 'NUEVO9' }).status, 'ok');
});

test('AppSheet ?k=&CD=: fila recordada acelera la reapertura y se verifica siempre contra el libro', () => {
  const b = book();
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  const k = hmacHex('0027');
  assert.equal(g.request({ k, CD: '777' }).status, 'ok');
  const r = Number(g.cacheStore.get('bdg:kr:' + k));
  assert.ok(r >= 2, 'se recuerda la fila del enlace');
  // abonos cambiados en el libro: la reapertura ve el dato nuevo (la fila se lee siempre)
  b.Numero_De_Rifas[r - 1][11] = 45000;
  g.newExecution();
  assert.equal(g.request({ k, CD: '777' }).ticket.paid, 45000);
  // se inserta una fila arriba: la fila recordada ya es otra boleta → se busca de nuevo, sin mezclar datos
  b.Numero_De_Rifas.splice(1, 0, ['0777', '', '', 'Otra Persona', '', '', '', '777', '', '', '', 1, 1]);
  g.newExecution();
  const moved = g.request({ k, CD: '777' });
  assert.equal(moved.status, 'ok');
  assert.equal(moved.ticket.number, '0027');
  assert.equal(moved.ticket.name, 'Juan Pérez');
  assert.equal(Number(g.cacheStore.get('bdg:kr:' + k)), r + 1, 'la fila recordada se corrige');
  // Token cambiado: la fila recordada no sirve para validar un CD viejo
  b.Numero_De_Rifas[r][7] = 'NUEVO9';
  g.newExecution();
  assert.equal(g.request({ k, CD: '777' }).status, 'revoked');
});

test('AppSheet: Token guardado como número o repetido en varias filas', () => {
  const b = book();
  b.Numero_De_Rifas[1][7] = 123;          // 0001 con H numérico (Sheets quita los ceros)
  b.Numero_De_Rifas[3][7] = 'REP';        // 0427 y 9999 con el mismo Token
  b.Numero_De_Rifas[5][7] = 'REP';
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  assert.equal(g.request({ k: hmacHex('0001'), CD: '000123' }).status, 'ok');
  const r = g.request({ k: hmacHex('9999'), CD: 'REP' });
  assert.equal(r.status, 'ok');
  assert.equal(r.ticket.number, '9999', 'el HMAC decide la fila correcta');
});

test('formatos débiles del sistema anterior: desactivados por defecto', () => {
  const g = gas();
  assert.equal(g.request({ n: '1', cd: '123' }).status, 'invalid', 'n+cd permitiría adivinar códigos cortos');
  assert.equal(g.request({ k: hmacHex('0027'), fe: '2026-12-01' }).status, 'invalid', 'fe sin firma permitiría alargar el vencimiento');
  assert.equal(g.request({ k: hmacHex('0027') }).status, 'invalid', 'k solo, sin CD');
});

test('enlaces heredados (BDG_LEGACY=si): ?k= con fe firmada, fe simple y cd', () => {
  const g = gas({ props: { SECRET_KEY: TEST_SECRET, BDG_LEGACY: 'si' } });
  const k = hmacHex('0027');
  const payload = Buffer.from('31122026').toString('base64url');
  const feSigned = payload + '.' + hmacHex(payload);
  assert.equal(g.request({ k, fe: feSigned }).status, 'ok');
  assert.equal(g.request({ k, fe: payload + '.' + 'f'.repeat(64) }).status, 'invalid');
  assert.equal(g.request({ k, fe: '30112026' }).status, 'expired');
  assert.equal(g.request({ k, fe: '2026-12-01' }).status, 'ok');
  assert.equal(g.request({ k, cd: '0777' }).status, 'ok', 'cd ignora ceros a la izquierda');
  assert.equal(g.request({ k, cd: '778' }).status, 'revoked');
  assert.equal(g.request({ n: '1', cd: '123' }).status, 'ok');
  assert.equal(g.request({ k: hmacHex('0027', 'otra') , fe: '2026-12-01' }).status, 'invalid');
  assert.equal(g.request({ k }).status, 'invalid', 'sin cd ni fe');
});

test('control del servidor AQ2', () => {
  const b = book();
  b.Notificaciones[1][42] = '30/11/2026';
  let g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  let r = g.request({ t: T(g, '1', '') });
  assert.equal(r.status, 'paused');
  assert.equal(r.ticket, undefined);
  b.Notificaciones[1][42] = new Date(Date.UTC(2026, 11, 1, 17));
  g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  assert.equal(g.request({ t: T(g, '1', '') }).status, 'ok');
  b.Notificaciones[1][42] = 'basura';
  g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  assert.equal(g.request({ t: T(g, '1', '') }).status, 'paused');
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

test('tema y términos desde Notificaciones; B9 ya no cambia el mensaje', () => {
  const b = book();
  b.Notificaciones[6][1] = 4; b.Notificaciones[7][1] = 'No'; b.Notificaciones[8][1] = 'Hola {nombre}';
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  g.ctx.BDG_CFG.DEV_LOCALHOST = true;
  const r = g.request({ t: T(g, '1', '') });
  assert.equal(r.brand.theme, 'aurora');
  assert.equal(r.brand.terms, '');
  assert.equal(r.brand.shareText, undefined, 'B9 se ignora');
  assert.equal(r.brand.shop, 'https://factupos.github.io/Toyoclasicos/', 'AY2 llega a la página');
});

test('C7: posición del talón en la imagen («Inferior» → debajo del afiche; vacío, «Superior» u otro → arriba)', () => {
  const pos = (c7) => {
    const b = book();
    b.Notificaciones[6][2] = c7;
    const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
    g.ctx.BDG_CFG.DEV_LOCALHOST = true;
    return g.request({ t: T(g, '1', '') }).brand.stubPos;
  };
  assert.equal(pos(''), 'top', 'vacío → arriba');
  assert.equal(pos('Superior'), 'top');
  assert.equal(pos('Inferior'), 'bottom');
  assert.equal(pos('  INFERIOR '), 'bottom', 'sin importar mayúsculas ni espacios');
  assert.equal(pos('Abajo'), 'top', 'otro texto → arriba');
  assert.equal(pos(null), 'top');
});

test('AY2 (elegir más números): solo https; sin esquema se completa; vacío o inseguro → sin botón', () => {
  const { bdgWebUrl_ } = gas().ctx;
  assert.equal(bdgWebUrl_('https://factupos.github.io/Toyoclasicos/'), 'https://factupos.github.io/Toyoclasicos/');
  assert.equal(bdgWebUrl_('  factupos.github.io/Toyoclasicos/ '), 'https://factupos.github.io/Toyoclasicos/');
  assert.equal(bdgWebUrl_('http://inseguro.com'), '');
  assert.equal(bdgWebUrl_('javascript:alert(1)'), '');
  assert.equal(bdgWebUrl_('https://a.com/x y'), '');
  assert.equal(bdgWebUrl_(''), '');
  const b = book(); b.Notificaciones[1][50] = '';
  const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  g.ctx.BDG_CFG.DEV_LOCALHOST = true;
  assert.equal(g.request({ t: T(g, '1', '') }).brand.shop, '');
});

test('B10 = Si: «Elige más números» abre la página del vendedor de la boleta sobre AX2 (misma URL que VendedoresGit)', () => {
  const AY2 = 'https://factupos.github.io/Toyoclasicos/';      // página principal: otra aplicación, no entiende view/pv
  const VEND = 'https://factuposvt-demo.github.io/';           // AX2: página de vendedores (VendedoresGit)
  const pv = (ced) => hmacHex('PUB|' + ced).slice(0, 16);   // _publicIdFor_ de VendedoresGit con la clave de boletas
  const link = (ced, phone = '573001234567', base = VEND) => base + '?view=public&pv=' + pv(ced) + (phone ? '&p=' + phone : '');
  const run = (b10, ax2 = VEND, edit = () => {}, n = '27') => {
    const b = book(); b.Notificaciones[9][1] = b10; b.Notificaciones[1][49] = ax2; edit(b);
    const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
    g.ctx.BDG_CFG.DEV_LOCALHOST = true;
    return { g, r: g.request({ t: T(g, n, '') }) };
  };
  assert.equal(book().Notificaciones[1][49], VEND, 'el libro de prueba trae AX2, como los reales');
  const { g, r } = run('Si');
  assert.equal(r.ticket.shop, link('80011111'));
  assert.equal(r.brand.shop, AY2, 'AY2 sigue llegando (vencida/pausa)');
  assert.ok(!JSON.stringify(r).includes('80011111'), 'la cédula del vendedor nunca sale');
  assert.ok(!JSON.stringify(r.brand).includes('factuposvt'), 'AX2 no viaja suelto en la respuesta');
  assert.ok(g.cacheStore.has('bdg:vend:v1'), 'hoja Vendedores en caché');
  for (const yes of ['sí', ' SI ', 'Sí']) assert.equal(run(yes).r.ticket.shop, link('80011111'), yes);
  for (const no of ['', 'No', 'Siempre', null]) assert.equal(run(no).r.ticket.shop, undefined, String(no));
  // B10 = Si sin AX2 válida → AY2 como siempre (AY2 nunca se usa de base: no es la página de vendedores)
  for (const ax2 of ['', 'http://inseguro.com', 'pagina de vendedores', null]) assert.equal(run('Si', ax2).r.ticket.shop, undefined, String(ax2));
  // AX2 sin esquema se completa; sin AY2 también funciona (la base es AX2)
  assert.equal(run('Si', '  factuposvt-demo.github.io/ ').r.ticket.shop, link('80011111'));
  assert.equal(run('Si', VEND, (b) => { b.Notificaciones[1][50] = ''; }).r.ticket.shop, link('80011111'));
  // sin vendedor en C, vendedor que no está en Vendedores o sin hoja Vendedores → AY2
  assert.equal(run('Si', VEND, () => {}, '1').r.ticket.shop, undefined);
  assert.equal(run('Si', VEND, (b) => { b.Numero_De_Rifas[2][2] = '999'; }).r.ticket.shop, undefined);
  assert.equal(run('Si', VEND, (b) => { delete b.Vendedores; }).r.ticket.shop, undefined);
  // vendedor sin celular → sin &p; parámetros propios de AX2 se conservan, los del vendedor se reemplazan
  assert.equal(run('Si', VEND, (b) => { b.Numero_De_Rifas[2][2] = '80022222'; }).r.ticket.shop, link('80022222', ''));
  assert.equal(run('Si', 'https://x.github.io/?ui=v2&view=vendor&pv=viejo#top').r.ticket.shop,
    'https://x.github.io/?ui=v2&view=public&pv=' + pv('80011111') + '&p=573001234567');
  // vencida: el botón vuelve a la página principal (sin datos de la boleta)
  const b = book(); b.Notificaciones[9][1] = 'Si';
  const ge = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
  const ex = ge.request({ t: T(ge, '27', '30/11/2026') });
  assert.equal(ex.status, 'expired'); assert.equal(ex.ticket, undefined); assert.equal(ex.brand.shop, AY2);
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
  const t = T(g, '27', '');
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

test('afiche B2: se entrega el archivo ORIGINAL de Drive (sin miniatura recomprimida)', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdg-'));
  const orig = path.join(dir, 'orig.webp'), thumb = path.join(dir, 'thumb.jpg');
  fs.writeFileSync(orig, Buffer.from('RIFF....WEBPVP8 original'));
  fs.writeFileSync(thumb, Buffer.from('jpeg-miniatura'));
  const ORIG = 'https://drive.google.com/uc?export=download&id=AFICHE1';
  const THUMB = 'https://drive.google.com/thumbnail?id=AFICHE1&sz=w1600';
  const withPoster = (fetchMap) => {
    const sheets = book();
    sheets.Notificaciones[1][1] = 'https://drive.google.com/file/d/AFICHE1/view?usp=sharing';
    return createGas({ sheets, props: { SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: SHEET_ID }, now: NOW, fetchMap });
  };
  const g = withPoster({ [ORIG]: { type: 'image/webp', file: orig }, [THUMB]: { type: 'image/jpeg', file: thumb } });
  const r = g.request({ img: 'poster' });
  assert.equal(r.status, 'ok');
  assert.equal(r.original, true);
  assert.equal(r.dataUrl, 'data:image/webp;base64,' + fs.readFileSync(orig).toString('base64'));
  g.newExecution();
  const again = g.request({ img: 'poster' });               // desde la caché, conserva la marca
  assert.equal(again.dataUrl, r.dataUrl);
  assert.equal(again.original, true);
  // Archivo no público (Drive responde HTML): respaldo con la miniatura, marcado como no original
  const g2 = withPoster({ [THUMB]: { type: 'image/jpeg', file: thumb } });
  const r2 = g2.request({ img: 'poster' });
  assert.equal(r2.status, 'ok');
  assert.equal(r2.original, false);
  assert.match(r2.dataUrl, /^data:image\/jpeg;base64,/);
  // El original nunca se pide para otras imágenes
  assert.equal(g.ctx.bdgOriginalUrl_('https://x.com/a.png'), '');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('BOLETA_ENLACE con rangos', () => {
  const g = gas();
  const out = g.ctx.BOLETA_ENLACE([['1'], ['27'], [''], ['100']], [['31/12/2026'], [''], [''], ['']], [['000123'], ['777'], [''], ['']]);
  assert.equal(out.length, 4);
  assert.match(out[0][0], /^https:\/\/demo\.github\.io\/boletas\/\?t=[A-Za-z0-9_-]{27}$/);
  assert.match(out[1][0], /\?t=/);
  assert.equal(out[2][0], '');
  assert.equal(out[3][0], 'Sin código en columna H');
  assert.match(g.ctx.BOLETA_ENLACE('1', ''), /Falta el 3.er argumento/);
  assert.equal(g.ctx.BOLETA_TOKEN('abc', '', '1'), 'Número inválido');
  assert.equal(g.ctx.BOLETA_TOKEN('1', '32/13/2026', '1'), 'Fecha inválida');
});
