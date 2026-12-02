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
  assert.equal(m.share.filename, 'Boleta-0027-Gran-Rifa-DG.jpg');
  assert.equal(m.share.basename, 'Boleta-0027-Gran-Rifa-DG');
  assert.equal(m.share.text, '🎟️ 0027 · Gran Rifa DG\nJuan Pérez\n💳 Saldo pendiente: $ 30.000\nhttps://u.github.io/b/?t=abc');
});

test('mensaje del libro (B9) tiene prioridad', () => {
  const m = toModel({ status: 'ok', brand: { shareText: 'Hola {nombre}' }, ticket: { number: '1', name: 'Ana', found: true } }, { shareTemplate: 'otro' });
  assert.equal(m.share.text, 'Hola Ana');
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
    '🎟️ *Boleta N.º 0027* · TOYOCLASICOS\n👤 Juan Pérez\n💳 Saldo pendiente: $ 30.000\n\n' +
    'Puedes comprobar que es original en este enlace:\n' + url + '\n\n¡Gracias por participar y mucha suerte! 🍀');
  assert.match(msg({ paid: 50000, due: 0 }), /\n✅ Pagada en su totalidad\n/);
  assert.match(msg({ paid: 15000, due: null }), /\n💵 Abonado: \$ 15\.000\n/);
  // sin abonos ni saldo: la línea de estado desaparece, sin dejar huecos dobles
  const none = msg({ paid: null, due: null });
  assert.doesNotMatch(none, /\n\n\n/);
  assert.match(none, /👤 Juan Pérez\n\nPuedes comprobar/);
});
