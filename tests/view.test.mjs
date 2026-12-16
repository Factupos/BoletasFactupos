/**
 * Pruebas de view.js con un DOM mínimo: solo los elementos del afiche (#poster, #posterImg, #posterBtn, #ticket).
 * El afiche original (más nítido) se descarga en segundo plano y llega tarde con setPosterOriginal: si mientras tanto
 * B2 quedó vacío o cambió, ese original ya no es el de la página y no debe mostrarse ni cambiar el tamaño reservado.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

class FakeImg {
  constructor() { this.hidden = true; this.dataset = {}; this.attrs = {}; this.complete = false; this.naturalWidth = 0; this.width = 0; this.height = 0; }
  get src() { return this.attrs.src || ''; }
  set src(v) { this.attrs.src = String(v); this.complete = false; }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
}
const dom = {};
function reset() {
  dom.poster = { hidden: true };
  dom.posterImg = new FakeImg();
  dom.posterBtn = { style: { props: {}, setProperty(k, v) { this.props[k] = v; } } };
  dom.ticket = { hidden: false };
}
reset();
globalThis.document = { getElementById: (id) => dom[id] || null, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false });
const { renderPoster, setPosterOriginal } = await import('../site/assets/js/view.js');

const brand = (poster) => ({ brand: { poster } });
const original = (displayUrl, width, height) => ({ displayUrl, width, height });

test('afiche: B2 quedó vacío → el original que llega tarde no lo vuelve a mostrar', () => {
  reset();
  const A = 'https://img.example/a.png';
  renderPoster(brand(A));
  assert.equal(dom.poster.hidden, false);
  renderPoster(brand(''));                                    // datos nuevos: B2 vacío
  assert.equal(dom.poster.hidden, true);
  setPosterOriginal(A, original('blob:a', 1000, 1500));        // la descarga del afiche anterior termina después
  assert.equal(dom.poster.hidden, true);
  assert.notEqual(dom.posterImg.src, 'blob:a');
  assert.equal(dom.posterBtn.style.props['--poster-ar'], undefined);
});

test('afiche: B2 cambió → el original del afiche anterior no reemplaza al nuevo ni le cambia la proporción', () => {
  reset();
  const A = 'https://img.example/a2.png', B = 'https://img.example/b2.png';
  renderPoster(brand(A));
  renderPoster(brand(B));
  setPosterOriginal(A, original('blob:a2', 1000, 3000));
  assert.equal(dom.posterImg.src, B);
  assert.equal(dom.poster.hidden, false);
  assert.equal(dom.posterBtn.style.props['--poster-ar'], undefined);
});

test('afiche: mismo B2 → se cambia por el original con su tamaño; si B2 vuelve, se reutiliza', () => {
  reset();
  const C = 'https://img.example/c.png';
  renderPoster(brand(C));
  assert.equal(dom.posterImg.src, C);                          // primero la URL del libro
  setPosterOriginal(C, original('blob:c', 1200, 1800));
  assert.equal(dom.posterImg.src, 'blob:c');
  assert.equal(dom.posterImg.hidden, false);
  assert.equal(dom.poster.hidden, false);
  assert.equal(dom.posterBtn.style.props['--poster-ar'], '1200 / 1800');
  renderPoster(brand(''));
  assert.equal(dom.poster.hidden, true);
  renderPoster(brand(C));                                      // B2 vuelve a tener el mismo afiche
  assert.equal(dom.poster.hidden, false);
  assert.equal(dom.posterImg.src, 'blob:c');                   // el original ya descargado, sin volver a pedirlo
});
