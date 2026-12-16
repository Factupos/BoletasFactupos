/**
 * Service worker (site/sw.js) en un entorno simulado: caché, red con demoras y eventos fetch.
 * Una visita debe ser de UNA sola versión: si la página salió de la copia (red lenta o sin conexión), sus archivos
 * también; si salió de la red, sus archivos también, aunque tarden un poco (antes: HTML viejo con JS nuevo o al revés
 * en redes móviles lentas → página rota o imagen mal compuesta justo después de publicar).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const SRC = fs.readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://factupos.github.io';
const BASE = ORIGIN + '/BoletasFactupos/';
const SCALE = 100;                 // 1 ms real = 100 ms del service worker (3 s → 30 ms)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms / SCALE));

function makeSw() {
  const stores = new Map();
  const keyOf = (r) => (typeof r === 'string' ? r : r.url);
  const open = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (r, o = {}) => { const k = keyOf(r); return m.get(o.ignoreSearch ? k.split('?')[0] : k); },
      put: async (r, res) => { m.set(keyOf(r), res); },
      addAll: async (reqs) => { for (const r of reqs) { const q = typeof r === 'string' ? new Request(r) : r; m.set(q.url, await env.net(q)); } }
    };
  };
  const handlers = {};
  const env = {
    version: 'v1', delay: () => 0, offline: false, requests: [],
    net: async (req) => {
      env.requests.push(req);
      if (env.offline) throw new TypeError('Failed to fetch');
      const v = env.version, ms = env.delay(req.url);
      if (ms) await sleep(ms);
      return { ok: true, type: 'basic', body: `${v}:${req.url.replace(ORIGIN, '')}`, clone() { return { ...this }; } };
    }
  };
  class Request {
    constructor(input, init = {}) { this.url = new URL(typeof input === 'string' ? input : input.url, BASE + 'sw.js').href; this.cache = init.cache; this.method = 'GET'; this.mode = 'cors'; }
  }
  const self = {
    addEventListener: (t, fn) => { handlers[t] = fn; },
    skipWaiting: async () => {}, clients: { claim: async () => {} }
  };
  const ctx = vm.createContext({
    self, Request, URL, console,
    location: new URL(BASE + 'sw.js'),
    caches: { open: async (n) => open(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n) },
    fetch: (req) => env.net(req),
    setTimeout: (fn, ms) => setTimeout(fn, ms / SCALE)
  });
  vm.runInContext(SRC, ctx, { filename: 'sw.js' });
  const run = async (type, extra = {}) => {
    let waited = null, response = null;
    const e = { ...extra, waitUntil: (p) => { waited = p; }, respondWith: (p) => { response = p; } };
    handlers[type](e);
    if (waited) await waited;
    return response ? (await response).body : null;
  };
  const page = (cid, path = 'toyoclasicos/?k=abc&CD=1') => run('fetch', { request: { url: BASE + path, method: 'GET', mode: 'navigate' }, clientId: '', resultingClientId: cid });
  const file = (cid, path) => run('fetch', { request: { url: BASE + path, method: 'GET', mode: 'cors' }, clientId: cid, resultingClientId: '' });
  return { env, stores, run, page, file };
}

async function installedV1() {
  const sw = makeSw();
  await sw.run('install');
  await sw.run('activate');
  assert.match(await sw.page('c0'), /^v1:/);                   // primera visita: queda la copia de la página
  sw.env.version = 'v2';                                       // se publica una versión nueva
  return sw;
}

test('sw: la precarga va al servidor (cache: reload), no a la caché HTTP que podría tener la versión anterior', async () => {
  const sw = makeSw();
  await sw.run('install');
  const shell = sw.env.requests.filter((r) => /\/assets\/js\/main\.js$/.test(r.url));
  assert.equal(shell.length, 1);
  assert.equal(shell[0].cache, 'reload');
});

test('sw: red lenta en la página → la visita entera sale de la copia (misma versión), aunque un archivo llegue rápido', async () => {
  const sw = await installedV1();
  sw.env.delay = (url) => (url.includes('toyoclasicos') ? 6000 : 0);   // la página tarda 6 s; los archivos, nada
  assert.match(await sw.page('c1'), /^v1:/);
  assert.match(await sw.file('c1', 'assets/js/main.js'), /^v1:/, 'JS de la misma versión que la página');
  assert.match(await sw.file('c1', 'assets/js/ticket-stub.js'), /^v1:/);
});

test('sw: página por red → sus archivos también por red aunque tarden más de 3 s (antes salía el JS viejo)', async () => {
  const sw = await installedV1();
  sw.env.delay = (url) => (url.endsWith('ticket-stub.js') ? 5000 : 0);
  assert.match(await sw.page('c2'), /^v2:/);
  assert.match(await sw.file('c2', 'assets/js/ticket-stub.js'), /^v2:/);
});

test('sw: sin conexión → página y archivos de la copia', async () => {
  const sw = await installedV1();
  sw.env.offline = true;
  assert.match(await sw.page('c3'), /^v1:/);
  assert.match(await sw.file('c3', 'assets/js/main.js'), /^v1:/);
});

test('sw: red caída del todo en un archivo de una página que llegó por red → la copia (mejor que nada)', async () => {
  const sw = await installedV1();
  sw.env.delay = (url) => (url.endsWith('view.js') ? 20000 : 0);
  assert.match(await sw.page('c4'), /^v2:/);
  assert.match(await sw.file('c4', 'assets/js/view.js'), /^v1:/);
});

test('sw: al publicar se borran las versiones viejas pero no los afiches guardados por la página', async () => {
  const sw = makeSw();
  sw.stores.set('bdg-old123', new Map());
  sw.stores.set('bdg-img-v1', new Map([['k', 1]]));
  await sw.run('install');
  await sw.run('activate');
  assert.deepEqual([...sw.stores.keys()].sort(), ['bdg-img-v1', 'bdg-v1']);
});
