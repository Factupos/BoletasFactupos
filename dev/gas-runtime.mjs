/**
 * Simulador mínimo de Apps Script para ejecutar apps-script/src/*.gs en Node
 * (pruebas y servidor local). Reproduce los servicios que usa el archivo.
 */
import vm from 'node:vm';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'apps-script', 'src');
/** Archivos del proyecto BoletaAPI en el orden en que Apps Script los cargaría. */
export const API_FILES = ['Main.gs', 'Token.gs', 'Api.gs', 'Enlaces.gs'];
export const BOOK_FILES = ['Token.gs', 'Enlaces.gs'];

const toSigned = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const toBuf = (v) => (Array.isArray(v) ? Buffer.from(v.map((b) => b & 255)) : Buffer.from(String(v), 'utf8'));

function colToNum(s) { let n = 0; for (const c of s) n = n * 26 + (c.charCodeAt(0) - 64); return n; }

function makeSheet(name, grid, stats = {}) {
  const rich = {};
  const sheet = {
    getName: () => name,
    getLastRow: () => { for (let r = grid.length; r > 0; r--) if (grid[r - 1].some((v) => v !== '' && v !== null && v !== undefined)) return r; return 0; },
    getRange(a, b, c, d) {
      let r1, c1, nr, nc;
      if (typeof a === 'string') {
        const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d*))?$/.exec(a);
        c1 = colToNum(m[1]); r1 = +m[2];
        const c2 = m[3] ? colToNum(m[3]) : c1;
        const r2 = m[3] ? (m[4] ? +m[4] : Math.max(sheet.getLastRow(), r1)) : r1;
        nr = r2 - r1 + 1; nc = c2 - c1 + 1;
      } else { r1 = a; c1 = b; nr = c || 1; nc = d || 1; }
      const cell = (r, cc) => { const row = grid[r - 1]; const v = row ? row[cc - 1] : ''; return v === undefined || v === null ? '' : v; };
      const values = () => { stats.reads = (stats.reads || 0) + 1; stats.cells = (stats.cells || 0) + nr * nc; (stats.sheet = stats.sheet || {})[name] = (stats.sheet[name] || 0) + 1; return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r1 + i, c1 + j))); };
      return {
        getValues: values,
        getValue: () => cell(r1, c1),
        getDisplayValue: () => String(cell(r1, c1)),
        getRichTextValue: () => ({ getLinkUrl: () => rich[`${r1},${c1}`] || null }),
        createTextFinder(text) {
          let whole = false;
          const f = {
            matchEntireCell(v) { whole = v; return f; },
            findAll() {
              stats.finds = (stats.finds || 0) + 1;
              const out = [];
              for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
                const s = String(cell(r1 + i, c1 + j));
                if (whole ? s === text : s.includes(text)) out.push({ getRow: () => r1 + i, getColumn: () => c1 + j });
              }
              return out;
            },
            findNext() { return f.findAll()[0] || null; }
          };
          return f;
        }
      };
    },
    __setLink(r, c, url) { rich[`${r},${c}`] = url; }
  };
  return sheet;
}

/**
 * @param {object} o
 * @param {object} o.sheets  { nombre: matriz 2D (fila 1 = fila 1 de la hoja) }
 * @param {object} [o.books] { ID_DEL_LIBRO: sheets } libros adicionales para openById (varios clientes)
 * @param {object} o.props   Script Properties
 * @param {Date|string} [o.now]  fecha/hora simulada
 * @param {object} [o.fetchMap] url → { type, file } para UrlFetchApp
 */
export function createGas({ sheets = {}, books = {}, props = {}, now = null, fetchMap = {}, globals = {}, files = API_FILES } = {}) {
  const stats = { openById: 0, getRange: 0, reads: 0, cells: 0, finds: 0, sheet: {} };   // lecturas del libro: getValues, celdas, TextFinder, por hoja
  const sheetObjs = Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, makeSheet(k, v, stats)]));
  const ss = { getSheetByName: (n) => sheetObjs[n] || null };
  const extra = Object.fromEntries(Object.entries(books).map(([id, b]) => {
    const objs = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, makeSheet(k, v, stats)]));
    return [id, { getSheetByName: (n) => objs[n] || null }];
  }));
  const cacheStore = new Map();
  const RealDate = Date;
  const fixed = now ? new RealDate(now).getTime() : null;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length === 0 && fixed !== null) super(fixed); else super(...a); }
    static now() { return fixed !== null ? fixed : RealDate.now(); }
  }

  const fmtParts = (date, tz) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      .formatToParts(date).map((x) => [x.type, x.value]));
    if (p.hour === '24') p.hour = '00';
    return p;
  };

  const ctx = {
    Date: FakeDate,
    console,
    Logger: { log: () => {} },
    SpreadsheetApp: {
      openById: (id) => {
        stats.openById++;
        stats.lastOpened = id;
        if (extra[id]) return extra[id];
        if (Object.keys(extra).length && id !== props.SPREADSHEET_ID) throw new Error('Sin acceso al libro ' + id);
        return ss;
      },
      getActiveSpreadsheet: () => ss
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), getProperties: () => ({ ...props }) }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        getAll: (keys) => Object.fromEntries(keys.filter((k) => cacheStore.has(k)).map((k) => [k, cacheStore.get(k)])),
        put: (k, v) => { if (String(v).length > 100000) throw new Error('Argument too large'); cacheStore.set(k, String(v)); },
        putAll: (o) => { for (const [k, v] of Object.entries(o)) cacheStore.set(k, String(v)); },
        remove: (k) => cacheStore.delete(k)
      })
    },
    Utilities: {
      computeHmacSha256Signature: (value, key) => toSigned(crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest()),
      formatDate: (date, tz, fmt) => {
        const p = fmtParts(date, tz);
        return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
      },
      getUuid: () => crypto.randomUUID(),
      base64Encode: (bytes) => toBuf(bytes).toString('base64'),
      newBlob: (data) => ({ getDataAsString: () => toBuf(data).toString('utf8'), getBytes: () => toSigned(toBuf(data)) })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => { const o = { content: s, mime: 'text/plain', setMimeType(m) { o.mime = m; return o; }, getContent: () => s }; return o; }
    },
    UrlFetchApp: {
      fetch: (url) => {
        const hit = fetchMap[url];
        if (!hit) return { getResponseCode: () => 404 };
        const buf = fs.readFileSync(hit.file);
        return { getResponseCode: () => 200, getBlob: () => ({ getContentType: () => hit.type, getBytes: () => toSigned(buf) }) };
      }
    },
    ...globals
  };
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });

  return {
    ctx, stats, cacheStore, sheets: sheetObjs,
    /** Simula una petición GET a la Web App y devuelve el JSON parseado. */
    request(params) {
      const out = ctx.bdgHandleApi({ parameter: params });
      if (out.mime !== 'application/json') throw new Error('MIME incorrecto: ' + out.mime);
      return JSON.parse(out.content);
    },
    /** Reinicia las memorias por ejecución (cada petición real es un proceso nuevo). */
    newExecution() {
      for (const f of ['bdgSs_', 'bdgConfig_', 'bdgCache_', 'bdgProp_', 'bdgClient_']) {
        if (!ctx[f]) continue;
        delete ctx[f].v; delete ctx[f].c;
      }
    }
  };
}
