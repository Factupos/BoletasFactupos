/** Pruebas del modelo del cliente (site/assets/js/model.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toModel, buildTicket, money, progressOf, fillTemplate, safeUrl, canonicalUrl, isoToText, slug, totalsOf, numbersText, maskPhone, multiStubData, noticeModel, SHARE_TEXT_MULTI } from '../site/assets/js/model.js';

test('dinero es-CO con espacio irrompible', () => {
  assert.equal(money(1250000), '$ 1.250.000');
  assert.equal(money(0), '$ 0');
});

test('estado de pago', () => {
  assert.equal(buildTicket({ number: '0001', paid: 50000, due: 0 }).state, 'paid');
  assert.equal(buildTicket({ number: '0027', paid: 20000, due: 30000 }).state, 'due');
  assert.equal(buildTicket({ number: '0427', paid: 15000, due: null }).state, 'none');
  assert.equal(buildTicket({ number: '9999', paid: 1, due: -1 }).state, 'none');
  assert.equal(buildTicket({ number: '0027', paid: 20000, due: 30000 }).chip, 'Debe $ 30.000');
  assert.equal(buildTicket({ number: '<b>', name: '' }).number, '----');
  assert.equal(buildTicket({ number: '0100' }).name, 'Sin datos');
});

test('progreso', () => {
  assert.deepEqual(progressOf(20000, 30000), { pct: 40, paid: 20000, total: 50000, complete: false });
  assert.equal(progressOf(15000, null), null);
  assert.equal(progressOf(15000, -1), null);
  assert.equal(progressOf(0, 0).pct, 100);
});

test('plantilla: elimina líneas con variables vacías', () => {
  const tpl = 'Boleta {numero}\n👤 {nombre}\n{estado}\nVer: {enlace}';
  assert.equal(fillTemplate(tpl, { numero: '0027', nombre: '', estado: 'Pagada', enlace: 'https://x' }), 'Boleta 0027\nPagada\nVer: https://x');
  assert.equal(fillTemplate('Hola {desconocida}', {}), 'Hola {desconocida}');
});

test('URLs seguras', () => {
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('data:image/svg+xml;base64,AAA'), '', 'svg data no permitido');
  assert.equal(safeUrl('data:image/png;base64,AAA'), 'data:image/png;base64,AAA');
  assert.equal(safeUrl('http://a.com/x.png', true), '');
  assert.equal(canonicalUrl('https://u.github.io/b/?t=abc&utm_source=x#h', 't=abc'), 'https://u.github.io/b/?t=abc');
});

test('modelo completo y mensaje para compartir', () => {
  const m = toModel({
    status: 'ok', until: '2026-12-31', today: '2026-12-01',
    brand: { company: 'Gran Rifa DG', theme: 'royal', logo: 'https://x/logo.png', terms: 'http://inseguro' },
    ticket: { number: '0027', found: true, name: 'Juan Pérez', phone: '311', address: 'Calle', paid: 20000, due: 30000 },
    security: { verified: true, fingerprint: 'AAAA-BBBB-CCCC-DDDD', issuedAt: '2026-12-01 10:00:00' }
  }, { pageUrl: 'https://u.github.io/b/?t=abc', shareTemplate: '🎟️ {numero} · {empresa}\n{nombre}\n{estado}\n{enlace}' });
  assert.equal(m.status, 'ok');
  assert.equal(m.until, '31/12/2026');
  assert.equal(m.brand.terms, '');
  assert.equal(m.brand.shop, '', 'sin AY2 no hay botón');
  assert.equal(toModel({ status: 'ok', brand: { shop: 'https://factupos.github.io/Toyoclasicos/' }, ticket: { number: '0001' } }, {}).brand.shop, 'https://factupos.github.io/Toyoclasicos/');
  assert.equal(toModel({ status: 'ok', brand: { shop: 'http://x.com' }, ticket: { number: '0001' } }, {}).brand.shop, '');
  // B10 = Si: la página del vendedor de la boleta manda; sin ella (o insegura) → AY2
  const AY2 = 'https://factupos.github.io/Toyoclasicos/', SELLER = AY2 + '?view=public&pv=0123456789abcdef&p=573001234567';
  assert.equal(toModel({ status: 'ok', brand: { shop: AY2 }, ticket: { number: '0001', shop: SELLER } }, {}).shop, SELLER);
  assert.equal(toModel({ status: 'ok', brand: { shop: AY2 }, ticket: { number: '0001' } }, {}).shop, AY2);
  assert.equal(toModel({ status: 'ok', brand: { shop: AY2 }, ticket: { number: '0001', shop: 'javascript:alert(1)' } }, {}).shop, AY2);
  assert.equal(m.share.filename, 'Boleta-0027-Gran-Rifa-DG.jpg');
  assert.equal(m.share.basename, 'Boleta-0027-Gran-Rifa-DG');
  assert.equal(m.share.text, '🎟️ 0027 · Gran Rifa DG\nJuan Pérez\n💳 *Saldo pendiente:* $ 30.000\nhttps://u.github.io/b/?t=abc');
});

test('el mensaje es siempre el automático (B9 ignorado)', () => {
  const m = toModel({ status: 'ok', brand: { shareText: 'Hola {nombre}' }, ticket: { number: '1', name: 'Ana', found: true } }, { shareTemplate: 'Boleta {numero} {enlace}', pageUrl: 'https://u.github.io/b/?t=x' });
  assert.equal(m.share.text, 'Boleta 1 https://u.github.io/b/?t=x');
});

test('estados sin boleta', () => {
  const m = toModel({ status: 'expired', until: '2026-11-30', today: '2026-12-01', brand: { company: 'X' }, message: 'm' });
  assert.equal(m.notice.title, 'Boleta vencida');
  assert.equal(m.until, '30/11/2026');
  assert.equal(toModel({ status: 'raro' }).status, 'error');
  const r = toModel({ status: 'revoked', brand: { company: 'X' }, message: 'La boleta ya ha finalizado' });
  assert.equal(r.status, 'revoked');
  assert.equal(r.notice.title, 'Boleta no válida');
  assert.equal(r.ticket, undefined, 'una boleta anulada no tiene datos que pintar');
  assert.equal(isoToText('mal'), '');
  assert.equal(slug('Rifas Ñandú & Cía'), 'Rifas-Nandu-Cia');
});

test('mensaje al compartir (config.js): formal, corto y sin líneas vacías sobrantes', async () => {
  globalThis.window = {};
  await import('../site/assets/config.js');
  const tpl = globalThis.window.BDG_CONFIG.SHARE_TEXT;
  const base = { status: 'ok', brand: { company: 'TOYOCLASICOS' } };
  const url = 'https://factupos.github.io/Boletatoyoclasicos/?k=x&CD=y';
  const msg = (ticket) => toModel({ ...base, ticket: { number: '0027', found: true, name: 'Juan Pérez', ...ticket } }, { pageUrl: url, shareTemplate: tpl }).share.text;

  assert.equal(msg({ paid: 20000, due: 30000 }),
    '🎟️ *Boleta N.º 0027* · TOYOCLASICOS\n👤 Juan Pérez\n💳 *Saldo pendiente:* $ 30.000\n\n' +
    'Puedes comprobar que es original en este enlace:\n' + url + '\n\n¡Gracias por participar y mucha suerte! 🍀');
  // el saldo solo aparece si debe algo: pagada o solo abonos → sin línea de estado
  for (const t of [{ paid: 50000, due: 0 }, { paid: 15000, due: null }]) {
    const m = msg(t);
    assert.doesNotMatch(m, /Saldo|Pagada|Abonado/);
    assert.match(m, /👤 Juan Pérez\n\nPuedes comprobar/);
  }
  // sin abonos ni saldo: la línea de estado desaparece, sin dejar huecos dobles
  const none = msg({ paid: null, due: null });
  assert.doesNotMatch(none, /\n\n\n/);
  assert.match(none, /👤 Juan Pérez\n\nPuedes comprobar/);
});

test('talón de la imagen: datos y sello CANCELADO solo con saldo 0', async () => {
  const { stubData } = await import('../site/assets/js/model.js');
  const mk = (ticket) => stubData(toModel({ status: 'ok', brand: { company: 'TOYOCLASICOS' },
    ticket: { number: '0027', found: true, name: 'Juan Pérez', phone: '311', address: 'Calle 10', ...ticket },
    security: { fingerprint: 'AAAA-BBBB', issuedAt: '2026-12-01 10:00:00' } }, { pageUrl: 'https://x/?t=1' }));
  const paid = mk({ paid: 50000, due: 0 });
  assert.equal(paid.stamp, true);
  assert.equal(paid.due.tone, 'ok');
  assert.equal(paid.due.note, 'Pagada en su totalidad');
  assert.equal(paid.paid.value, money(50000));
  assert.equal(paid.url, 'https://x/?t=1');
  const due = mk({ paid: 20000, due: 30000 });
  assert.equal(due.stamp, false);
  assert.equal(due.due.tone, 'due');
  assert.equal(due.due.value, money(30000));
  assert.equal(due.progress.pct, 40);
  const none = mk({ paid: null, due: null, name: '', phone: '', address: '' });
  assert.equal(none.stamp, false);
  assert.equal(none.paid.value, 'Sin abonos');
  assert.equal(none.due.value, '—');
  assert.equal(none.participant, 'Sin datos');
  assert.equal(mk({ paid: 1, due: -5 }).stamp, false, 'saldo negativo no es cancelado');
});

test('imagen: el talón conserva el alto de la versión anterior (la imagen mide lo mismo)', async () => {
  const { stubHeight } = await import('../site/assets/js/ticket-stub.js');
  // alto total como lo calculaba la versión con el talón debajo del afiche (misma secuencia de sumas)
  const antes = (W, P, sello) => {
    const s = W / 1440, perfY = P + 26 * s, top = perfY + 44 * s, ruleY = top + 76 * s + 24 * s;
    const boxY = ruleY + 28 * s + 100 * s + 90 * s;
    return Math.ceil(boxY + 112 * s + (sello ? 68 : 44) * s);
  };
  for (let W = 320; W <= 4096; W += 7) {
    for (const P of [W, Math.round(W * 1.25), Math.round(W * 1.778), 1429]) {
      for (const sello of [false, true]) assert.equal(P + stubHeight(W, sello), antes(W, P, sello), `${W}×${P} sello=${sello}`);
    }
  }
  assert.equal(stubHeight(1440, false), 544);
  assert.equal(stubHeight(1440, true), 568);
});

test('C7: posición del talón (brand.stubPos): solo «bottom» lo baja; cualquier otro valor → arriba', async () => {
  const { buildBrand } = await import('../site/assets/js/model.js');
  assert.equal(buildBrand({}).stubPos, 'top', 'API anterior sin el campo → arriba');
  assert.equal(buildBrand({ stubPos: 'bottom' }).stubPos, 'bottom');
  assert.equal(buildBrand({ stubPos: 'top' }).stubPos, 'top');
  assert.equal(buildBrand({ stubPos: 'Inferior' }).stubPos, 'top', 'la API ya lo normaliza: aquí solo vale bottom');
});

/* ---------- Varias boletas (?b=) ---------- */

const TOK = (n) => ('T' + n).padEnd(22, 'x');   // token con forma válida (?t=)
const tkt = (number, paid, due, who = ['Laura Gómez', '310 555 8508', 'Laureles']) =>
  ({ number, found: true, name: who[0], phone: who[1], address: who[2], paid, due, token: TOK(number), code: 'C' + number + 'XY' });
const multiRes = (tickets, extra = {}) => ({ status: 'ok', multi: true, brand: { company: 'Gran Rifa DG' }, tickets, until: null, security: { verified: true, fingerprint: 'AB12-CD34' }, ...extra });
const PAGE = 'https://rifas.example/?b=00B00K00QxBppVfF6';

test('varias: modelo con una casilla por boleta y su enlace propio ?t=', () => {
  const m = toModel(multiRes([tkt('0011', 0, 100000), tkt('0020', 0, 100000), tkt('0026', 0, 100000)]), { pageUrl: PAGE });
  assert.equal(m.kind, 'multi');
  assert.equal(m.tickets.length, 3);
  assert.equal(m.tickets[0].url, 'https://rifas.example/?t=' + TOK('0011'));
  assert.equal(m.tickets[1].code, 'C0020XY');
  assert.deepEqual(m.holder, { name: 'Laura Gómez', phone: '310 555 8508', address: 'Laureles' });
  assert.equal(m.share.label, 'Compartir boletas');
  assert.equal(m.share.filename, 'Boletas-3-Gran-Rifa-DG.jpg');
  assert.equal(m.share.url, PAGE);
});

test('varias: token o código con forma extraña no se usan', () => {
  const bad = { ...tkt('0011', 0, 1000), token: 'x"><script>', code: 'abc def' };
  const m = toModel(multiRes([bad, tkt('0020', 0, 1000)]), { pageUrl: PAGE });
  assert.equal(m.tickets[0].url, '');
  assert.equal(m.tickets[0].code, '');
  assert.notEqual(m.tickets[1].url, '');
});

test('varias: participantes distintos → sin ficha común (cada casilla lleva su nombre)', () => {
  const m = toModel(multiRes([tkt('0001', 0, 5), tkt('0002', 0, 5, ['Ana', '300 000 0000', 'Centro'])]), { pageUrl: PAGE });
  assert.equal(m.holder, null);
  assert.equal(multiStubData(m).holder, null);
});

test('varias: totales (valor por boleta, saldo, todas pagadas, saldo desconocido)', () => {
  const t = totalsOf([buildTicket({ number: '1', paid: 50000, due: 50000 }), buildTicket({ number: '2', paid: 100000, due: 0 }), buildTicket({ number: '3', paid: 0, due: 100000 })]);
  assert.equal(t.total, 300000);
  assert.equal(t.each, 100000);
  assert.equal(t.dueText, money(150000));
  assert.equal(t.state, 'due');
  assert.equal(t.paidCount, 1);
  assert.equal(t.dueCount, 2);
  const paid = totalsOf([buildTicket({ number: '1', paid: 10, due: 0 }), buildTicket({ number: '2', paid: 20, due: 0 })]);
  assert.equal(paid.state, 'paid');
  assert.equal(paid.dueText, money(0));
  assert.equal(paid.each, null);   // valores distintos: sin «2 × …»
  const unknown = totalsOf([buildTicket({ number: '1', paid: 10, due: null }), buildTicket({ number: '2', paid: 0, due: 5 })]);
  assert.equal(unknown.total, null);
  assert.equal(unknown.totalText, '');
  assert.equal(unknown.progress, null);
});

test('varias: mensaje al compartir (cantidad, números, saldo solo si se debe)', () => {
  const due = toModel(multiRes([tkt('0011', 0, 100000), tkt('0020', 100000, 0)]), { pageUrl: PAGE });
  assert.match(due.share.text, /\*2 boletas\* · Gran Rifa DG/);
  assert.match(due.share.text, /N\.º 0011 · 0020/);
  assert.match(due.share.text, /Saldo pendiente:\* \$\s100\.000/);
  assert.ok(due.share.text.includes(PAGE));
  const paid = toModel(multiRes([tkt('0011', 5, 0), tkt('0020', 5, 0)]), { pageUrl: PAGE });
  assert.doesNotMatch(paid.share.text, /Saldo/);
  assert.equal(toModel(multiRes([tkt('0011', 5, 0)]), { pageUrl: PAGE, shareTemplateMulti: '' }).share.text.split('\n')[0],
    fillTemplate(SHARE_TEXT_MULTI, { cantidad: '1', empresa: 'Gran Rifa DG' }).split('\n')[0]);
});

test('varias: lista de números con tope', () => {
  const list = Array.from({ length: 33 }, (_, i) => ({ number: String(i).padStart(4, '0') }));
  assert.equal(numbersText(list.slice(0, 3)), '0000 · 0001 · 0002');
  assert.match(numbersText(list), / … y 3 más$/);
});

test('varias: celular enmascarado en la imagen («•••• 8508»)', () => {
  assert.equal(maskPhone('310 555 8508'), '•••• 8508');
  assert.equal(maskPhone('+57 (310) 555-8508'), '•••• 8508');
  assert.equal(maskPhone('12345'), '12345');
  assert.equal(maskPhone(''), '');
  const m = toModel(multiRes([tkt('0011', 0, 1), tkt('0020', 0, 1)]), { pageUrl: PAGE });
  assert.equal(multiStubData(m).holder.phone, '•••• 8508');
});

test('varias: datos del talón (valor total, sello, pastillas)', () => {
  const m = toModel(multiRes([tkt('0011', 0, 100000), tkt('0020', 50000, 50000), tkt('0026', 100000, 0)]), { pageUrl: PAGE });
  const d = multiStubData(m);
  assert.equal(d.count, 3);
  assert.equal(d.total.label, 'VALOR TOTAL');
  assert.equal(d.total.pill, '3 × ' + money(100000));
  assert.equal(d.due.pill, '50 % PAGADO');
  assert.equal(d.stamp, false);
  assert.deepEqual(d.tickets.map((t) => t.status), ['DEBE ' + money(100000), 'DEBE ' + money(50000), 'PAGADA']);
  assert.equal(d.fingerprint, 'AB12-CD34');
  assert.equal(d.url, PAGE);
  const none = multiStubData(toModel(multiRes([tkt('0011', 0, 100000), tkt('0020', 0, 100000)]), { pageUrl: PAGE }));
  assert.equal(none.due.pill, '');   // 0 % pagado: sin pastilla
  const all = multiStubData(toModel(multiRes([tkt('0011', 7, 0), tkt('0020', 7, 0)]), { pageUrl: PAGE }));
  assert.equal(all.stamp, true);
});

test('varias: avisos en plural; una boleta sigue igual', () => {
  assert.equal(toModel({ status: 'revoked', multi: true }).notice.title, 'Boletas no válidas');
  assert.equal(toModel({ status: 'revoked' }).notice.title, 'Boleta no válida');
  assert.equal(toModel({ status: 'error' }, { plural: true }).notice.title, 'No pudimos cargar las boletas');
  assert.equal(toModel({ status: 'error' }).notice.title, 'No pudimos cargar la boleta');
  assert.equal(noticeModel('revoked', '', true).notice.title, 'Boletas no válidas');
  assert.equal(noticeModel('revoked').notice.title, 'Boleta no válida');
  const one = toModel({ status: 'ok', brand: { company: 'X' }, ticket: { number: '0027', paid: 1, due: 2, found: true } }, { pageUrl: 'https://r.example/?t=abc' });
  assert.equal(one.kind, undefined);
  assert.equal(one.share.label, undefined);   // share.js usa «Compartir boleta»
  assert.equal(one.share.filename, 'Boleta-0027-X.jpg');
});

