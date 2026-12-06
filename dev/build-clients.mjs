/**
 * Páginas por empresa: clientes.txt (un nombre por línea) → site/<nombre>/index.html
 * Cada página es la misma boleta con <meta name="bdg-client"> y rutas a ../assets/.
 * Así una actualización del sitio llega a todas las empresas a la vez.
 * Uso: node dev/build-clients.mjs   (lo ejecuta el workflow antes de publicar; no se versiona la salida)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = path.join(root, 'site');
export const LIST = path.join(root, 'clientes.txt');
export const CLIENT_RE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;   // igual que BDG_CLIENT_RE en Api.gs
export const RESERVED = new Set(['assets', 'dev', 'api', 'fixtures', 'fixtures-nocors', 'index', 'sw']);

/** Lee la lista (admite comentarios con #). Lanza error con la línea si un nombre no es válido o se repite. */
export function parseClients(text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    const id = line.replace(/#.*/, '').trim();
    if (!id) return;
    if (!CLIENT_RE.test(id) || RESERVED.has(id)) throw new Error(`clientes.txt línea ${i + 1}: "${id}" no es válido (minúsculas, números y guiones; máx. 32)`);
    if (out.includes(id)) throw new Error(`clientes.txt línea ${i + 1}: "${id}" repetido`);
    out.push(id);
  });
  return out;
}

/** HTML de la página de una empresa a partir de site/index.html. */
export function clientPage(html, id) {
  if (!CLIENT_RE.test(id)) throw new Error('Nombre de cliente inválido: ' + id);
  let out = html.replace(/(\s(?:src|href))="assets\//g, '$1="../assets/');
  if (/\s(?:src|href)="(?!\.\.\/|https:|#)/.test(out)) throw new Error('index.html tiene una ruta relativa que el generador no conoce');
  const meta = `<meta name="bdg-client" content="${id}">\n`;
  if (!out.includes('<title>')) throw new Error('index.html sin <title>');
  out = out.replace('<title>', meta + '<title>');
  return out;
}

export function buildClients({ site = SITE, list = LIST } = {}) {
  const ids = fs.existsSync(list) ? parseClients(fs.readFileSync(list, 'utf8')) : [];
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  for (const id of ids) {
    fs.mkdirSync(path.join(site, id), { recursive: true });
    fs.writeFileSync(path.join(site, id, 'index.html'), clientPage(html, id));
  }
  return ids;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const ids = buildClients();
  console.log(ids.length ? `Páginas de empresa: ${ids.map((i) => i + '/').join(' ')}` : 'clientes.txt vacío: solo la página principal');
}
