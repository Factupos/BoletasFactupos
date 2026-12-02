/** Archivos para pegar en Apps Script: coherencia entre el libro y BoletaAPI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGas, BOOK_FILES } from '../dev/gas-runtime.mjs';
import { build } from '../dev/build-gas.mjs';
import { book, TEST_SECRET } from '../dev/fixtures.mjs';

const NOW = '2026-12-01T15:00:00Z';

test('el libro (clave en constante global, como el proyecto actual) genera enlaces que BoletaAPI acepta', () => {
  const libro = createGas({ files: BOOK_FILES, props: { BDG_PAGES_URL: 'https://demo.github.io/Boletatoyoclasicos/' }, globals: { SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: 'x' }, now: NOW });
  const api = createGas({ sheets: book(), props: { SECRET_KEY: TEST_SECRET, SPREADSHEET_ID: 'x' }, now: NOW });
  const url = libro.ctx.BOLETA_ENLACE('27', '31/12/2026', '777');
  assert.match(url, /^https:\/\/demo\.github\.io\/Boletatoyoclasicos\/\?t=[A-Za-z0-9_-]{27}$/);
  const res = api.request({ api: '1', t: new URL(url).searchParams.get('t') });
  assert.equal(res.status, 'ok');
  assert.equal(res.ticket.number, '0027');
  // con otro código H el libro genera un enlace que la API anula
  const bad = libro.ctx.BOLETA_ENLACE('27', '31/12/2026', '999');
  assert.equal(api.request({ t: new URL(bad).searchParams.get('t') }).status, 'revoked');
});

test('archivos generados: sin declaraciones duplicadas y compilan', () => {
  for (const [name, code] of Object.entries(build())) {
    const names = [...code.matchAll(/^(?:function|var)\s+([\w$]+)/gm)].map((m) => m[1]);
    const dup = names.filter((n, i) => names.indexOf(n) !== i);
    assert.deepEqual(dup, [], name + ' duplica: ' + dup.join(', '));
    assert.doesNotThrow(() => new vm.Script(code, { filename: name }));
  }
});

test('BoletaAPI tiene doGet; el archivo del libro NO (no debe pisar el doGet de la app actual)', () => {
  const out = build();
  assert.match(out['BoletaAPI.gs'], /^function doGet\(e\)/m);
  assert.doesNotMatch(out['EnlacesLibro.gs'], /function doGet\b/);
  assert.doesNotMatch(out['EnlacesLibro.gs'], /SpreadsheetApp|UrlFetchApp/, 'el libro solo genera enlaces: no lee ni descarga');
});

test('ningún archivo publicado contiene el ID del libro ni la clave reales', (t) => {
  // Los valores reales se leen de _referencia/ (no versionado); nunca se escriben en el repositorio.
  const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '_referencia', 'gs.txt');
  if (!fs.existsSync(ref)) return t.skip('sin _referencia/ (CI)');
  const src = fs.readFileSync(ref, 'utf8');
  const secrets = [/var SPREADSHEET_ID = "([^"]+)"/, /var SECRET_KEY = "([^"]+)"/].map((r) => (r.exec(src) || [])[1]).filter(Boolean);
  assert.equal(secrets.length, 2);
  const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
  const files = [...Object.values(build()), ...fs.readdirSync(site, { recursive: true }).filter((f) => /\.(js|html|css|json)$/.test(f)).map((f) => fs.readFileSync(path.join(site, f), 'utf8'))];
  for (const code of files) for (const sec of secrets) assert.ok(!code.includes(sec), 'dato de producción en un archivo publicado');
});

test('BoletaAPI nunca escribe en el libro (el permiso spreadsheets lo permitiría)', () => {
  const code = build()['BoletaAPI.gs'];
  const writes = code.match(/\.(setValues?|setFormulas?|setNote|setBackground\w*|clear\w*|insert\w*|delete\w*|appendRow|copyTo|moveTo|sort|setName|protect|setSharing\w*|addEditor\w*)\s*\(/g) || [];
  assert.deepEqual(writes, [], 'escrituras encontradas: ' + writes.join(' '));
});
