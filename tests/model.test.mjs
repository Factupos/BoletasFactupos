/** Pruebas del modelo del cliente (site/assets/js/model.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toModel, buildTicket, money, progressOf, fillTemplate, safeUrl, canonicalUrl, isoToText, slug } from '../site/assets/js/model.js';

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
