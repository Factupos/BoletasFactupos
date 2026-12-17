/**
 * Pruebas de share.js con un DOM mínimo: lo que se comparte debe ser SIEMPRE lo que el servidor acaba de confirmar,
 * y la imagen siempre con los datos del cliente.
 *  - Con la copia guardada en pantalla (antes de que respondan los datos frescos) no se comparte, aunque haya imagen.
 *  - Datos nuevos: la imagen anterior deja de compartirse en el acto (antes se podía compartir mientras se rehacía).
 *  - Sin conexión: el botón reintenta; datos confirmados hace demasiado: primero se reconfirman.
 *  - withFallback: si el afiche falla, un reintento y luego la boleta dibujada (nunca el afiche solo).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

class El {
  constructor(id) { this.id = id; this.disabled = false; this.hidden = false; this.textContent = ''; this.open = false; this.src = ''; this.dataset = {}; this.handlers = {}; this.cls = new Set(); }
  get classList() { const c = this.cls; return { toggle: (k, on) => (on ? c.add(k) : c.delete(k)), add: (k) => c.add(k), remove: (k) => c.delete(k), contains: (k) => c.has(k) }; }
  addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); }
  async click() { for (const fn of this.handlers.click || []) await fn({ target: this }); }
  showModal() { this.open = true; }
  close() { this.open = false; for (const fn of this.handlers.close || []) fn(); this.handlers.close = []; }
}
const ids = ['shareBtn', 'moreBtn', 'shareLabel', 'shareSheet', 'sharePreview', 'shareMeta', 'shareText', 'sNative', 'sCopyImg', 'sDownload', 'sCopyTxt', 'sWhats', 'toast'];
const dom = Object.fromEntries(ids.map((id) => [id, new El(id)]));
const root = new El('html');
globalThis.document = { getElementById: (id) => dom[id] || null, documentElement: root };
globalThis.matchMedia = (q) => ({ matches: q === '(pointer: coarse)' });   // celular
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
globalThis.window = globalThis;
const shared = [];
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { canShare: (d) => !!(d && d.files), share: async (d) => { shared.push(d); } }
});

const { initShare, prepare, upgrade, setGate, withFallback } = await import('../site/assets/js/share.js');

const calls = { refresh: 0, rebuild: 0 };
let fresh = true;
initShare({ isFresh: () => fresh, refresh: () => { calls.refresh++; setGate('sync'); }, rebuild: () => { calls.rebuild++; } });

const tick = () => new Promise((r) => setTimeout(r, 0));
const image = (name) => ({ file: new File(['x'], name + '.jpg', { type: 'image/jpeg' }), objectUrl: 'blob:' + name, width: 1440, height: 1997, bytes: 1, type: 'image/jpeg', png: async () => null });
const model = (n) => ({ share: { title: 'Boleta ' + n, text: 'Boleta N.º ' + n } });
const label = () => dom.shareLabel.textContent;
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }

test('copia guardada en pantalla: aunque la imagen esté lista, no se comparte hasta que confirme el servidor', async () => {
  shared.length = 0;
  setGate('sync');
  prepare(Promise.resolve(image('vieja')), model('0027'));
  await tick();
  assert.equal(dom.shareBtn.disabled, true);
  assert.equal(label(), 'Actualizando datos…');
  await dom.shareBtn.click();
  await dom.moreBtn.click();
  assert.equal(shared.length, 0);
  assert.equal(dom.shareSheet.open, false);
});

test('datos del servidor: se comparte la imagen de esos datos', async () => {
  shared.length = 0;
  prepare(Promise.resolve(image('fresca')), model('0027'));
  setGate('ok');
  await tick();
  assert.equal(dom.shareBtn.disabled, false);
  assert.equal(label(), 'Compartir boleta');
  await dom.shareBtn.click();
  assert.equal(shared.length, 1);
  assert.equal(shared[0].files[0].name, 'fresca.jpg');
  assert.equal(shared[0].text, 'Boleta N.º 0027');
});

test('llegan datos nuevos: la imagen anterior deja de compartirse en el acto, y se comparte la nueva', async () => {
  shared.length = 0;
  setGate('ok');
  prepare(Promise.resolve(image('antes')), model('0027'));
  await tick();
  const next = deferred();
  prepare(next.promise, model('0027 pagada'));                // abono registrado: la imagen nueva tarda
  assert.equal(dom.shareBtn.disabled, true);
  assert.equal(label(), 'Preparando imagen…');
  await dom.shareBtn.click();
  assert.equal(shared.length, 0, 'no debe salir la imagen sin el abono');
  next.resolve(image('pagada'));
  await tick();
  await dom.shareBtn.click();
  assert.equal(shared.length, 1);
  assert.equal(shared[0].files[0].name, 'pagada.jpg');
});

test('una imagen que llega tarde (de datos ya reemplazados) no se usa', async () => {
  shared.length = 0;
  setGate('ok');
  const old = deferred();
  prepare(old.promise, model('vieja'));
  prepare(Promise.resolve(image('nueva')), model('nueva'));
  old.resolve(image('vieja'));
  await tick(); await tick();
  await dom.shareBtn.click();
  assert.equal(shared.at(-1).files[0].name, 'nueva.jpg');
});

test('afiche lento: se comparte ya la boleta y la imagen con afiche la reemplaza al llegar, sin bloquear el botón', async () => {
  shared.length = 0;
  setGate('ok');
  const m = model('0027');
  prepare(Promise.resolve(image('rapida')), m);
  await tick();
  assert.equal(dom.shareBtn.disabled, false);
  await dom.shareBtn.click();
  assert.equal(shared.at(-1).files[0].name, 'rapida.jpg');
  assert.equal(upgrade(image('con-afiche'), m), true);
  assert.equal(dom.shareBtn.disabled, false, 'el cambio no vuelve a bloquear el botón');
  assert.equal(label(), 'Compartir boleta');
  await dom.shareBtn.click();
  assert.equal(shared.at(-1).files[0].name, 'con-afiche.jpg');
});

test('imagen con afiche de datos ya reemplazados o con otra en preparación: no se usa', async () => {
  shared.length = 0;
  setGate('ok');
  const viejo = model('0027'), nuevo = model('0027 pagada');
  prepare(Promise.resolve(image('pagada')), nuevo);
  await tick();
  assert.equal(upgrade(image('afiche-viejo'), viejo), false);
  const next = deferred();
  prepare(next.promise, nuevo);
  assert.equal(upgrade(image('afiche-a-medias'), nuevo), false, 'hay otra imagen en preparación');
  next.resolve(image('pagada-2'));
  await tick();
  await dom.shareBtn.click();
  assert.equal(shared.at(-1).files[0].name, 'pagada-2.jpg');
});

test('sin conexión con el servidor: el botón reintenta y no comparte', async () => {
  shared.length = 0;
  calls.refresh = 0;
  setGate('ok');
  prepare(Promise.resolve(image('x')), model('0027'));
  await tick();
  setGate('stale');
  assert.equal(label(), 'Sin conexión · Reintentar');
  assert.equal(dom.shareBtn.disabled, false);
  await dom.shareBtn.click();
  assert.equal(calls.refresh, 1);
  assert.equal(shared.length, 0);
  assert.equal(label(), 'Actualizando datos…');
});

test('datos confirmados hace demasiado al tocar: primero se reconfirman', async () => {
  shared.length = 0;
  calls.refresh = 0;
  setGate('ok');
  prepare(Promise.resolve(image('x')), model('0027'));
  await tick();
  fresh = false;
  await dom.shareBtn.click();
  fresh = true;
  assert.equal(calls.refresh, 1);
  assert.equal(shared.length, 0);
  setGate('ok');                                               // el servidor confirmó (mismo contenido)
  await dom.shareBtn.click();
  assert.equal(shared.length, 1);
});

test('la hoja de opciones abierta se cierra si los datos dejan de estar confirmados o cambian', async () => {
  setGate('ok');
  prepare(Promise.resolve(image('x')), model('0027'));
  await tick();
  await dom.moreBtn.click();
  assert.equal(dom.shareSheet.open, true);
  setGate('sync');
  assert.equal(dom.shareSheet.open, false);
  setGate('ok');
  await dom.moreBtn.click();
  assert.equal(dom.shareSheet.open, true);
  prepare(deferred().promise, model('0027'));
  assert.equal(dom.shareSheet.open, false);
});

test('imagen fallida: el botón la rehace', async () => {
  calls.rebuild = 0;
  setGate('ok');
  prepare(Promise.reject(new Error('canvas')), model('0027'));
  await tick();
  assert.equal(label(), 'Reintentar imagen');
  await dom.shareBtn.click();
  assert.equal(calls.rebuild, 1);
});

test('withFallback: la descarga del afiche falla una vez → se reintenta y sale la imagen con afiche', async () => {
  let n = 0;
  const out = await withFallback(async () => { if (++n === 1) throw new Error('red'); return 'talón + afiche'; }, async () => 'boleta dibujada', { delay: 1 });
  assert.equal(out, 'talón + afiche');
  assert.equal(n, 2);
});

test('withFallback: falla también el reintento → la boleta dibujada (con todos los datos), nunca el afiche solo', async () => {
  let n = 0;
  const out = await withFallback(async () => { n++; throw new Error('red'); }, async () => 'boleta dibujada', { delay: 1 });
  assert.equal(out, 'boleta dibujada');
  assert.equal(n, 2);
});

test('withFallback: un intento colgado no deja el botón esperando para siempre', async () => {
  const out = await withFallback(() => new Promise(() => {}), async () => 'boleta dibujada', { delay: 1, limit: 30 });
  assert.equal(out, 'boleta dibujada');
});
