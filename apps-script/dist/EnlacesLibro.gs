// EnlacesLibro.gs — GENERADO desde apps-script/src (Token.gs + Enlaces.gs). No editar aquí: npm run build:gas
// Destino: proyecto Apps Script del libro (Extensiones → Apps Script)

/**
 * BoletasDG · Token.gs — núcleo compartido (proyecto BoletaAPI y libro).
 * Token ?t= (22 car.): número + vencimiento cifrados y firmados con HMAC-SHA256 (construcción SIV).
 * Clave: Script Property SECRET_KEY, o la constante global SECRET_KEY si existe en el proyecto.
 * Fechas como días enteros desde 2000-01-01 (sin problemas de zona horaria).
 */

var BDG_CFG = {
  TZ: 'America/Bogota',
  SHEET_TICKETS: 'Numero_De_Rifas',
  SHEET_NOTIF: 'Notificaciones',
  SHEET_CONF: 'Configuracion',
  SHEET_VENDORS: 'Vendedores',   // solo con Notificaciones!B10 = Si (página del vendedor)
  // URL pública de la página. Preferible definirla en Script Property BDG_PAGES_URL.
  PAGES_URL: '',
  THEMES: ['neon', 'royal', 'candy', 'aurora', 'tropical', 'chrome', 'emerald', 'atlantis', 'arabia', 'granpremio', 'samurai', 'olympus'],
  TTL_CONFIG: 60,       // s · configuración del negocio (logo, nombre, tema, AQ2, AY2…)
  TTL_VENDORS: 600,     // s · hoja Vendedores (cédula → celular) para el enlace del vendedor
  TTL_ROW: 21600,       // s · índice número → fila (se verifica en cada lectura)
  TTL_IMG: 21600,       // s · imágenes del proxy
  IMG_MAX_BYTES: 4 * 1024 * 1024,
  TOKEN_VERSION: 2,     // v2: incluye la huella del código de la columna H
  TAG_BYTES: 10,        // 80 bits de firma: imposible de adivinar por fuerza bruta en línea
  CODE_BYTES: 4,        // huella del código H (cifrada dentro del token)
  DAY0: Date.UTC(2000, 0, 1),
  DEV_LOCALHOST: false  // solo pruebas locales: permite imágenes http://localhost
};

function bdgProp_(name) {
  if (!bdgProp_.c) {                       // una sola llamada al servicio por ejecución (antes: una por propiedad)
    bdgProp_.c = {};
    try { bdgProp_.c = PropertiesService.getScriptProperties().getProperties() || {}; } catch (e) {}
  }
  var v = bdgProp_.c[name];
  return v === null || v === undefined ? '' : String(v);
}

/**
 * Cliente activo en esta ejecución (solo BoletaAPI con varios libros): { id, sheetId, key, ns }.
 * null = libro principal (SPREADSHEET_ID + SECRET_KEY). En el libro (EnlacesLibro.gs) siempre es null.
 */
function bdgClient_() { return bdgClient_.v || null; }

function bdgSecret_() {
  var c = bdgClient_();
  if (c) {                                 // cliente: SOLO su propia clave, nunca la del libro principal
    if (!c.key) throw new Error('Cliente sin clave');
    return c.key;
  }
  var k = bdgProp_('SECRET_KEY') || (typeof SECRET_KEY !== 'undefined' ? SECRET_KEY : '');
  if (!k) throw new Error('SECRET_KEY no configurada');
  return k;
}

/** Código de la columna H normalizado como en el sistema original (sin espacios ni ceros a la izquierda). */
function bdgCodeNorm_(raw) {
  return bdgStr_(raw).replace(/^0+/, '');
}

/** Huella del código H (4 bytes, hex). Va cifrada dentro del token: el código nunca aparece en la URL. */
function bdgCodeHash_(code) {
  return bdgHmacHex_(bdgSecret_() + '|bdg-h-v1', bdgCodeNorm_(code)).slice(0, BDG_CFG.CODE_BYTES * 2);
}

/**
 * Formato v2 (20 bytes → 27 caracteres base64url):
 *   claro  = [versión, n2, n1, n0, d1, d0, h0, h1, h2, h3]
 *            n = número (24 bits) · d = días desde 2000-01-01 (0 = sin vencimiento) · h = huella del código H
 *   firma  = HMAC(clave|tag, hex(claro))[0..10]
 *   flujo  = HMAC(clave|enc, hex(firma))[0..10]
 *   token  = base64url( (claro XOR flujo) ‖ firma )
 * Si el código de la columna H cambia, la huella deja de coincidir y el enlace queda anulado.
 */
function bdgTokenEncode_(numero, untilDays, codigo) {
  var n = Number(numero), d = untilDays === null || untilDays === undefined ? 0 : Number(untilDays);
  if (!(n >= 0 && n <= 0xFFFFFF && n % 1 === 0)) throw new Error('Número fuera de rango');
  if (!(d >= 0 && d <= 0xFFFF && d % 1 === 0)) throw new Error('Fecha fuera de rango');
  if (!bdgCodeNorm_(codigo)) throw new Error('Falta el código de la columna H');
  var plain = [BDG_CFG.TOKEN_VERSION, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, (d >>> 8) & 255, d & 255]
    .concat(bdgHexToBytes_(bdgCodeHash_(codigo)));
  var key = bdgSecret_();
  var tag = bdgHexToBytes_(bdgHmacHex_(key + '|bdg-tag-v1', bdgBytesToHex_(plain))).slice(0, BDG_CFG.TAG_BYTES);
  var ks = bdgHexToBytes_(bdgHmacHex_(key + '|bdg-enc-v1', bdgBytesToHex_(tag)));
  var out = [];
  for (var i = 0; i < plain.length; i++) out.push(plain[i] ^ ks[i]);
  return bdgB64urlEncode_(out.concat(tag));
}

/** → { numero, until (días | null), codeHash (hex) } o null si el token es inválido o fue alterado. */
function bdgTokenDecode_(token) {
  var PL = 6 + BDG_CFG.CODE_BYTES;
  if (typeof token !== 'string' || token.length !== Math.ceil((PL + BDG_CFG.TAG_BYTES) * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  var b = bdgB64urlDecode_(token);
  if (!b || b.length !== PL + BDG_CFG.TAG_BYTES) return null;
  var key = bdgSecret_();
  var tag = b.slice(PL);
  var ks = bdgHexToBytes_(bdgHmacHex_(key + '|bdg-enc-v1', bdgBytesToHex_(tag)));
  var plain = [];
  for (var i = 0; i < PL; i++) plain.push(b[i] ^ ks[i]);
  if (plain[0] !== BDG_CFG.TOKEN_VERSION) return null;
  var expected = bdgHmacHex_(key + '|bdg-tag-v1', bdgBytesToHex_(plain)).slice(0, BDG_CFG.TAG_BYTES * 2);
  if (!bdgCtEq_(expected, bdgBytesToHex_(tag))) return null;
  var d = (plain[4] << 8) | plain[5];
  return {
    numero: (plain[1] << 16) | (plain[2] << 8) | plain[3],
    until: d === 0 ? null : d,
    codeHash: bdgBytesToHex_(plain.slice(6, PL))
  };
}

function bdgStr_(v) { return v === null || v === undefined ? '' : String(v).trim(); }

/** Número de boleta a 4 dígitos ("0427") o "" (igual que el sistema actual). */
function bdgNorm_(raw) {
  if (raw === null || raw === undefined) return '';
  var cleaned = String(raw).replace(/[^\d]/g, '');
  if (!cleaned) return '';
  var n = parseInt(cleaned, 10);
  if (isNaN(n) || n < 0 || n > 9999) return '';
  return ('0000' + n).slice(-4);
}

function bdgDays_(y, m, d) {
  if (!(y >= 2000 && y <= 2179 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  var t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return Math.round((t.getTime() - BDG_CFG.DAY0) / 864e5);
}

function bdgIso_(days) {
  var t = new Date(BDG_CFG.DAY0 + days * 864e5);
  return t.getUTCFullYear() + '-' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + t.getUTCDate()).slice(-2);
}

function bdgToday_() {
  var p = Utilities.formatDate(new Date(), BDG_CFG.TZ, 'yyyy-MM-dd').split('-');
  return bdgDays_(+p[0], +p[1], +p[2]);
}

/**
 * Fecha → días | null.
 * Acepta Date, número de serie de Sheets, "yyyy-mm-dd", "d/m/yyyy", "ddmmyyyy".
 * dayFirst: para "a/b/yyyy" ambiguo, true = día/mes (Colombia); false = regla histórica (mes/día).
 */
function bdgParseDate_(raw, legacySheet, dayFirst) {
  if (Object.prototype.toString.call(raw) === '[object Date]') {
    if (isNaN(raw.getTime())) return null;
    var p = Utilities.formatDate(raw, BDG_CFG.TZ, 'yyyy-MM-dd').split('-');
    return bdgDays_(+p[0], +p[1], +p[2]);
  }
  if (typeof raw === 'number' && raw > 20000 && raw < 120000) {           // serie de Sheets
    return bdgParseDate_(new Date(Date.UTC(1899, 11, 30) + Math.round(raw) * 864e5 + 12 * 36e5), legacySheet, dayFirst);
  }
  var s = bdgStr_(raw);
  if (!s) return null;
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return bdgDays_(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) {
    var a = +m[1], b = +m[2], y = +m[3];
    if (a > 12) return bdgDays_(y, b, a);
    if (b > 12) return bdgDays_(y, a, b);
    return dayFirst ? bdgDays_(y, b, a) : bdgDays_(y, a, b);
  }
  if (!legacySheet && /^\d{7,8}$/.test(s)) {                               // ddmmyyyy / dmmyyyy
    var year = +s.slice(-4), pre = s.slice(0, -4), day, month;
    if (pre.length === 4) { day = +pre.slice(0, 2); month = +pre.slice(2); }
    else {
      var dd = +pre.slice(0, 2), m1 = +pre.slice(2);
      if (dd >= 1 && dd <= 31 && m1 >= 1 && m1 <= 12) { day = dd; month = m1; }
      else { day = +pre.slice(0, 1); month = +pre.slice(1); }
    }
    return bdgDays_(year, month, day);
  }
  var dt = new Date(s);
  return isNaN(dt.getTime()) ? null : bdgParseDate_(dt, legacySheet, dayFirst);
}

/* ---- Criptografía y codificación (JS puro salvo el HMAC de Apps Script) ---- */

function bdgHmacHex_(key, message) {
  var sig = Utilities.computeHmacSha256Signature(String(message), String(key));
  var hex = '';
  for (var i = 0; i < sig.length; i++) { var v = sig[i] & 255; hex += (v < 16 ? '0' : '') + v.toString(16); }
  return hex;
}

function bdgCtEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function bdgBytesToHex_(b) {
  var s = '';
  for (var i = 0; i < b.length; i++) s += ((b[i] & 255) < 16 ? '0' : '') + (b[i] & 255).toString(16);
  return s;
}

function bdgHexToBytes_(h) {
  var out = [];
  for (var i = 0; i + 1 < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
  return out;
}

var BDG_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bdgB64urlEncode_(bytes) {
  var s = '', i;
  for (i = 0; i + 2 < bytes.length; i += 3) {
    var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    s += BDG_B64[n >> 18 & 63] + BDG_B64[n >> 12 & 63] + BDG_B64[n >> 6 & 63] + BDG_B64[n & 63];
  }
  var rest = bytes.length - i;
  if (rest === 1) { var a = bytes[i] << 16; s += BDG_B64[a >> 18 & 63] + BDG_B64[a >> 12 & 63]; }
  else if (rest === 2) { var c = (bytes[i] << 16) | (bytes[i + 1] << 8); s += BDG_B64[c >> 18 & 63] + BDG_B64[c >> 12 & 63] + BDG_B64[c >> 6 & 63]; }
  return s;
}

function bdgB64urlDecode_(str) {
  str = String(str).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (/[^A-Za-z0-9_-]/.test(str) || str.length % 4 === 1) return null;
  var out = [], buf = 0, bits = 0;
  for (var i = 0; i < str.length; i++) {
    buf = (buf << 6) | BDG_B64.indexOf(str[i]);
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}

function bdgB64urlDecodeText_(str) {
  var b = bdgB64urlDecode_(str);
  if (!b) return '';
  try { return Utilities.newBlob(b.map(function (x) { return x > 127 ? x - 256 : x; })).getDataAsString('UTF-8').trim(); }
  catch (e) { return ''; }
}

/**
 * BoletasDG · Enlaces.gs — fórmulas de hoja para generar el enlace firmado.
 * Requiere Token.gs. En el libro: Script Property BDG_PAGES_URL = URL de la página.
 */

/**
 * Enlace público firmado de la boleta (número + vencimiento + código de la columna H).
 * =BOLETA_ENLACE(A2; "31/12/2026"; H2)   o con una celda de fecha:  =BOLETA_ENLACE(A2; $Z$1; H2)
 * Con rangos:  =BOLETA_ENLACE(A2:A100; $Z$1; H2:H100)   (la fecha puede ser una sola celda para todas)
 * Si después cambia el código de la columna H, este enlace queda anulado.
 * @param {number|string} numero Número de boleta (0–9999).
 * @param {Date|string} vence Fecha de vencimiento (vacía = sin vencimiento).
 * @param {string} codigo Código de la boleta (columna H).
 * @return Enlace listo para enviar.
 * @customfunction
 */
function BOLETA_ENLACE(numero, vence, codigo) {
  var base = bdgProp_('BDG_PAGES_URL') || BDG_CFG.PAGES_URL;
  if (!base) return 'Configura BDG_PAGES_URL';
  base = base.replace(/[?#].*$/, '');
  var cli = bdgClient_();                  // BoletaAPI con varios clientes: página de ese cliente (…/cliente/)
  if (cli) base = base.replace(/\/?$/, '/') + cli.id + '/';
  return bdgMap3_(numero, vence, codigo, function (n, f, c) {
    var t = bdgTokenFor_(n, f, c);
    return /^[A-Za-z0-9_-]{27}$/.test(t) ? base + '?t=' + t : t;
  });
}

/**
 * Solo el token (?t=) de la boleta.
 * @param {number|string} numero Número de boleta.
 * @param {Date|string} vence Fecha de vencimiento (vacía = sin vencimiento).
 * @param {string} codigo Código de la boleta (columna H).
 * @customfunction
 */
function BOLETA_TOKEN(numero, vence, codigo) {
  return bdgMap3_(numero, vence, codigo, bdgTokenFor_);
}

function bdgTokenFor_(n, f, c) {
  if (n === '' || n === null || n === undefined) return '';
  var norm = bdgNorm_(n);
  if (!norm) return 'Número inválido';
  if (c === undefined) return 'Falta el 3.er argumento: código (columna H)';
  if (!bdgCodeNorm_(c)) return 'Sin código en columna H';
  var d = null;
  if (f !== '' && f !== null && f !== undefined) {
    d = bdgParseDate_(f, false, true);
    if (d === null) return 'Fecha inválida';
  }
  return bdgTokenEncode_(Number(norm), d, c);
}

/** Aplica fn a valores sueltos o a rangos (columnas) fila por fila. */
function bdgMap3_(a, b, c, fn) {
  var at = function (v, i) { return Array.isArray(v) ? (v[i] ? v[i][0] : '') : v; };
  if (Array.isArray(a)) {
    return a.map(function (row, i) { return [fn(Array.isArray(row) ? row[0] : row, at(b, i), at(c, i))]; });
  }
  return fn(a, at(b, 0), at(c, 0));
}
