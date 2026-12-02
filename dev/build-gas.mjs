/**
 * Arma los archivos listos para pegar en Apps Script desde apps-script/src:
 *   dist/BoletaAPI.gs     → proyecto independiente BoletaAPI (Web App)
 *   dist/EnlacesLibro.gs  → proyecto vinculado al libro (fórmulas =BOLETA_ENLACE)
 * Uso: npm run build:gas      ·  --check: falla si dist/ no está actualizado (CI)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps-script');
const read = (f) => fs.readFileSync(path.join(root, 'src', f), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const banner = (name, files, where) => `// ${name} — GENERADO desde apps-script/src (${files.join(' + ')}). No editar aquí: npm run build:gas\n// Destino: ${where}\n\n`;

export const BUNDLES = {
  'BoletaAPI.gs': { files: ['Main.gs', 'Token.gs', 'Api.gs', 'Enlaces.gs'], where: 'proyecto Apps Script independiente "BoletaAPI"' },
  'EnlacesLibro.gs': { files: ['Token.gs', 'Enlaces.gs'], where: 'proyecto Apps Script del libro (Extensiones → Apps Script)' }
};

export function build() {
  const out = {};
  for (const [name, b] of Object.entries(BUNDLES)) out[name] = banner(name, b.files, b.where) + b.files.map(read).join('\n\n') + '\n';
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = build();
  const dist = path.join(root, 'dist');
  if (process.argv.includes('--check')) {
    const stale = Object.keys(out).filter((n) => !fs.existsSync(path.join(dist, n)) || fs.readFileSync(path.join(dist, n), 'utf8').replace(/\r\n/g, '\n') !== out[n]);
    if (stale.length) { console.error('dist/ desactualizado: ' + stale.join(', ') + ' → npm run build:gas'); process.exit(1); }
    console.log('dist/ al día');
  } else {
    fs.mkdirSync(dist, { recursive: true });
    for (const [n, s] of Object.entries(out)) fs.writeFileSync(path.join(dist, n), s);
    fs.copyFileSync(path.join(root, 'src', 'appsscript.json'), path.join(dist, 'appsscript.json'));
    console.log('Generado:', Object.keys(out).map((n) => `${n} (${out[n].split('\n').length} líneas)`).join(', '));
  }
}
