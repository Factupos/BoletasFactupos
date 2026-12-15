/** Temas (Notificaciones!B7 = 1..12): la API y la página deben conocer los mismos, y cada uno trae paleta, CSS y talón. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGas } from '../dev/gas-runtime.mjs';
import { book, TEST_SECRET } from '../dev/fixtures.mjs';
import { THEMES, THEME_IDS, themeId } from '../site/assets/js/themes.js';

const NOW = '2026-12-01T15:00:00Z';
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../site/assets/themes.css');
const stubJs = read('../site/assets/js/ticket-stub.js');
const api = createGas({ sheets: book(), props: { SECRET_KEY: TEST_SECRET }, now: NOW }).ctx.BDG_CFG.THEMES;

test('la API y la página tienen los mismos 12 temas, en el mismo orden de B7', () => {
  assert.equal(api.length, 12);
  assert.deepEqual([...api], THEME_IDS, 'Token.gs BDG_CFG.THEMES = claves de THEMES en themes.js');
  for (const id of api) assert.match(id, /^[a-z]{3,12}$/, `${id}: model.js y boot.js solo aceptan ids de 3 a 12 letras`);
});

test('B7 elige el tema por número (1..12); fuera de rango o vacío → el primero', () => {
  const theme = (b7) => {
    const b = book();
    b.Notificaciones[6][1] = b7;
    const g = createGas({ sheets: b, props: { SECRET_KEY: TEST_SECRET }, now: NOW });
    g.ctx.BDG_CFG.DEV_LOCALHOST = true;
    const r = b.Numero_De_Rifas.find((x) => x[0] === '0027');
    return g.request({ t: g.ctx.BOLETA_TOKEN('27', '', r[7]) }).brand.theme;
  };
  assert.equal(theme(7), 'emerald');
  assert.equal(theme(8), 'atlantis');
  assert.equal(theme('9'), 'arabia');
  assert.equal(theme(10), 'granpremio');
  assert.equal(theme(' 11 '), 'samurai');
  assert.equal(theme(12), 'olympus');
  assert.equal(theme(13), 'neon');
  assert.equal(theme(0), 'neon');
  assert.equal(theme(''), 'neon');
  assert.equal(themeId('olympus'), 'olympus');
  assert.equal(themeId('desconocido'), 'neon');
});

test('cada tema trae paleta completa, estilos propios y adorno del talón', () => {
  const stubKeys = Object.keys(THEMES.neon.stub).filter((k) => !['glow', 'stroke', 'shadow', 'emboss', 'digits', 'hard'].includes(k));
  for (const id of THEME_IDS) {
    const t = THEMES[id];
    assert.ok(t.name && t.font && t.font.family && t.font.css, `${id}: nombre y fuente`);
    for (const k of ['bg', 'card', 'a1', 'a2', 'a3', 'ink', 'muted', 'line']) assert.ok(t[k], `${id}: falta ${k}`);
    for (const k of stubKeys) assert.ok(t.stub[k] !== undefined, `${id}: falta stub.${k}`);
    assert.ok(Array.isArray(t.stub.num) && t.stub.num.length, `${id}: degradado del número`);
    for (const sel of ['.bg', '.tk', '.dg', '.btn-primary', '.shop']) {
      assert.ok(css.includes(`[data-theme="${id}"] ${sel}`), `${id}: themes.css sin ${sel}`);
    }
    assert.ok(stubJs.includes(`case '${t.stub.deco}':`), `${id}: ticket-stub.js sin adorno '${t.stub.deco}'`);
  }
});

test('los adornos SVG del CSS son data URI válidos (sin comillas dobles sueltas que rompan la regla)', () => {
  const uris = css.match(/url\("data:image\/svg\+xml,[^"]*"\)/g) || [];
  assert.ok(uris.length >= 15, 'esperaba los adornos de los temas 7–12');
  for (const u of uris) assert.ok(!/[<>#]/.test(u.slice(5, -2)), 'el SVG debe ir codificado (<, > y # escapados)');
});
