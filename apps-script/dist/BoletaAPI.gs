// BoletaAPI.gs — GENERADO desde apps-script/src (Main.gs + Token.gs + Api.gs + Enlaces.gs). No editar aquí: npm run build:gas
// Destino: proyecto Apps Script independiente "BoletaAPI"

/**
 * BoletasDG · BoletaAPI — Web App independiente, una sola para todas las empresas.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades de la secuencia de comandos):
 *   BDG_PAGES_URL       https://factupos.github.io/BoletasFactupos/
 *   CLIENTE_<nombre>    ID_DEL_LIBRO|CLAVE   (una por empresa; nombre en minúsculas, ej. CLIENTE_toyoclasicos)
 *                       CLAVE = la SECRET_KEY del script de ese libro (así valen sus enlaces ?k=&CD=).
 *   SPREADSHEET_ID + SECRET_KEY   opcional: libro principal para enlaces sin cliente (formato anterior).
 *
 * Alta de una empresa: añadir CLIENTE_<nombre>, ejecutar bdgVerificarInstalacion y poner en AppSheet
 * Notificaciones[Script_Boleta] = BDG_PAGES_URL + <nombre>/  (y añadir <nombre> a clientes.txt del repositorio).
 *
 * Implementar → Nueva implementación → Aplicación web · Ejecutar como: Yo · Acceso: Cualquier usuario.
 * Actualizar: Gestionar implementaciones → editar → Nueva versión (todas las empresas a la vez).
 */
function doGet(e) {
  return bdgHandleApi(e);
}

/** Ejecutar desde el editor: comprueba cada libro (principal y clientes) y muestra un enlace de prueba. */
function bdgVerificarInstalacion() {
  if (!bdgProp_('BDG_PAGES_URL')) throw new Error('Falta la propiedad del script BDG_PAGES_URL');
  var clientes = bdgClientes_(), fallos = [];
  var mal = Object.keys(bdgProp_.c).filter(function (k) {
    return k.indexOf(BDG_CLIENT_PREFIX) === 0 && (clientes.indexOf(k.slice(BDG_CLIENT_PREFIX.length)) < 0 || !bdgParseClient_(bdgProp_.c[k]));
  });
  mal.forEach(function (k) { fallos.push(k + ': nombre (minúsculas, números, guiones) o valor "ID_DEL_LIBRO|CLAVE" incorrecto'); });
  var lista = [];
  if (bdgProp_('SPREADSHEET_ID')) lista.push('');
  clientes.forEach(function (id) { if (bdgParseClient_(bdgProp_(BDG_CLIENT_PREFIX + id))) lista.push(id); });
  if (!lista.length) throw new Error('No hay ningún libro: añade CLIENTE_<nombre> = ID_DEL_LIBRO|CLAVE');
  lista.forEach(function (id) {
    var nombre = id || '(libro principal)';
    try {
      bdgUseClient_(id);
      try { bdgSs_(); } catch (e) {
        // el mensaje de Google repite el valor (si está al revés, sería la clave): nunca se muestra
        throw new Error('no se pudo abrir el libro. El valor debe ser ID_DEL_LIBRO|CLAVE (en ese orden; el ID está en la dirección del Sheet entre /d/ y /edit) y esta cuenta debe tener acceso');
      }
      bdgVerificarLibro_(nombre);
    } catch (err) {
      fallos.push(nombre + ': ' + (err && err.message || err));
    }
  });
  bdgUseClient_('');
  Logger.log(lista.length + ' libro(s) revisados · ' + (fallos.length ? fallos.length + ' con problemas' : 'todo OK'));
  if (fallos.length) throw new Error('Revisar:\n- ' + fallos.join('\n- '));
}

function bdgVerificarLibro_(nombre) {
  if (!bdgClient_() && !bdgProp_('SECRET_KEY')) throw new Error('falta SECRET_KEY');
  var cfg = bdgConfig_();
  var hoja = bdgSs_().getSheetByName(BDG_CFG.SHEET_TICKETS);
  if (!hoja) throw new Error('no existe la hoja ' + BDG_CFG.SHEET_TICKETS);
  var fila = hoja.getRange('A2:H2').getValues()[0];
  var primera = bdgNorm_(fila[0]), codigo = fila[7];
  var cli = bdgClient_();
  Logger.log('— ' + nombre + ' · negocio: ' + (cfg.company || '(Configuracion!B2 vacío)') + ' · tema: ' + cfg.theme +
    ' · primera boleta: ' + (primera || '(A2 vacío)') + ' · código H: ' + (bdgCodeNorm_(codigo) ? 'sí' : 'VACÍO'));
  if (cli) Logger.log('  AppSheet Notificaciones[Script_Boleta] = ' + bdgProp_('BDG_PAGES_URL').replace(/[?#].*$/, '').replace(/\/?$/, '/') + cli.id + '/');
  if (primera && bdgCodeNorm_(codigo)) {
    Logger.log('  Enlace de prueba (vence en 30 días): ' + BOLETA_ENLACE(primera, bdgIso_(bdgToday_() + 30), codigo));
    var ok = bdgResolve_({ t: BOLETA_TOKEN(primera, '', codigo) }).status;
    var no = bdgResolve_({ t: BOLETA_TOKEN(primera, '', String(codigo) + 'X') }).status;
    Logger.log('  Código correcto: ' + ok + ' (esperado: ok) · código distinto: ' + no + ' (esperado: revoked)');
    if (ok !== 'ok' && ok !== 'paused') throw new Error('el enlace de prueba no abre (' + ok + ')');
  }
}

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
 * BoletasDG · Api.gs — API JSON de solo lectura para la página pública.
 *  ?api=1&t=TOKEN  |  ?api=1&b=VARIAS  |  ?api=1&k=…&fe=…  |  ?api=1&k=…&cd=…  |  ?api=1&n=…&cd=…  |  ?api=1&img=logo|hero|poster|terms
 *  &cliente=nombre → libro de esa empresa (Script Property CLIENTE_<cliente> = "ID_DEL_LIBRO|CLAVE").
 *  (no usar ?c=: Apps Script responde 400 a ese parámetro)  ·  Sin cliente → libro principal (SPREADSHEET_ID + SECRET_KEY).
 * El ID del libro y la clave nunca se incluyen en la respuesta.
 */

/** Punto de entrada: devuelve JSON. Nunca expone detalles internos. */
function bdgHandleApi(e) {
  var params = (e && e.parameter) || {};
  var out;
  try {
    if (!bdgUseClient_(params.cliente)) out = { status: 'invalid', message: 'Enlace inválido o incompleto. Solicita un enlace actualizado.' };
    else out = params.img ? bdgImageProxy_(String(params.img)) : bdgResolve_(params);
  } catch (err) {
    try { Logger.log('bdgHandleApi: ' + (err && err.stack || err)); } catch (_) {}
    out = { status: 'error', message: 'No pudimos mostrar la boleta. Intenta de nuevo en unos minutos.' };
  }
  out.v = 1;
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function bdgResolve_(params) {
  var cfg = bdgConfig_();
  var brand = bdgBrand_(cfg);
  var today = bdgToday_();

  // 0) Control general del servidor (Notificaciones!AQ2)
  var gate = bdgGate_(cfg, today);
  if (!gate.allow) {
    return { status: 'paused', brand: brand, message: gate.reason, today: bdgIso_(today), until: gate.until === null ? null : bdgIso_(gate.until) };
  }

  // 1) Identificar boleta y vencimiento según el tipo de enlace
  var id = bdgIdentify_(params);
  if (id.error) return { status: 'invalid', brand: brand, message: id.error };
  if (id.multi) return bdgResolveMulti_(id.multi, cfg, brand, today);   // ?b=: varias boletas, todo o nada

  // 2) Vencimiento (si el enlace lo trae)
  if (id.until !== null && id.until !== undefined && today > id.until) {
    return {
      status: 'expired', brand: brand,
      message: 'Esta boleta ya no está disponible',
      today: bdgIso_(today), until: bdgIso_(id.until)
    };
  }

  // 3) Datos de la boleta + verificación contra la columna H (igual que el sistema original:
  //    H vacía o distinta ⇒ "La boleta ya ha finalizado", sin mostrar ningún dato)
  var row = id.row || bdgFindTicket_(id.numero);
  var codeH = row ? bdgCodeNorm_(row[7]) : '';
  var codeOk = id.codeHash !== undefined
    ? !!codeH && bdgCtEq_(bdgCodeHash_(codeH), id.codeHash)                 // token v2: huella cifrada
    : id.cd !== undefined ? !!codeH && bdgCodeNorm_(id.cd) === codeH         // heredado ?cd=
    : true;                                                                   // heredado ?k=&fe= (sin H, como el original)
  if (!codeOk) {
    return { status: 'revoked', brand: brand, message: 'La boleta ya ha finalizado o este enlace fue reemplazado. Solicita un enlace actualizado.' };
  }

  var ticket = bdgTicketFromRow_(id.numero, row);
  var sellerShop = cfg.seller ? bdgSellerShop_(cfg.seller, row) : '';     // B10 = Si + AX2 → página del vendedor de esta boleta
  if (sellerShop) ticket.shop = sellerShop;
  return {
    status: 'ok',
    brand: brand,
    ticket: ticket,
    until: id.until === null || id.until === undefined ? null : bdgIso_(id.until),
    today: bdgIso_(today),
    security: bdgProof_(ticket.number, row ? String(row[7] || '') : '')
  };
}

/**
 * Determina número (normalizado a 4 dígitos), vencimiento (días desde 2000-01-01 | null) y prueba del código H.
 *  - ?k=HMAC&CD=TOKEN_H  → enlace de AppSheet (igual que el sistema original): k = HMAC del número
 *                          (no falsificable) y CD = Token de la columna H, que debe coincidir. Siempre activo.
 *  - ?t=TOKEN            → formato compacto: número + vencimiento + huella de H, cifrados y firmados.
 *  - ?b=VARIAS           → varias boletas en un enlace corto de VendedoresGit (bdgMultiDecode_); se resuelve en
 *                          bdgResolveMulti_ (firma con el H actual de cada boleta, todo o nada).
 *  - ?k=…&fe= | ?n=…&cd= → DESACTIVADOS salvo Script Property BDG_LEGACY = si
 *                          (fe sin firma permite alargar el vencimiento; n+cd admite adivinar códigos cortos).
 */
function bdgIdentify_(params) {
  var t = String(params.t || '').trim();
  if (t) {
    var dec = bdgTokenDecode_(t);
    if (!dec) return { error: 'Enlace inválido o alterado.' };
    var norm = bdgNorm_(dec.numero);
    if (!norm) return { error: 'Enlace inválido.' };
    return { numero: norm, until: dec.until, codeHash: dec.codeHash };
  }

  var b = String(params.b || '').trim();
  if (b) {
    var multi = bdgMultiDecode_(b);
    if (!multi) return { error: 'Enlace inválido o incompleto. Solicita un enlace actualizado.' };
    return { multi: multi, until: null };
  }

  var k = String(params.k || params.code || '').trim();
  var nRaw = params.boleta || params.numeroDeBoleta || params.n || '';
  var cd = String(params.CD || params.cd || params.Cd || '').trim();
  var fe = String(params.fe || params.FE || params.exp || params.v || '').trim();
  var numero = '';

  // Enlace de AppSheet: ?k=&CD= (la verificación de CD contra la columna H se hace en bdgResolve_)
  if (k && cd) {
    var hit = bdgRowFromKCd_(k, cd);
    if (hit) return { numero: hit.numero, row: hit.row, until: null, cd: cd };
    numero = bdgLegacyNumberFromK_(k);
    if (!numero) return { error: 'La boleta ya ha finalizado' };
    return { numero: numero, until: null, cd: cd };
  }

  if (String(bdgProp_('BDG_LEGACY')).toLowerCase() !== 'si') {
    return { error: 'Enlace inválido o incompleto. Solicita un enlace actualizado.' };
  }

  if (k) {
    numero = bdgLegacyNumberFromK_(k);
    if (!numero) return { error: 'La boleta ya ha finalizado' };
  } else if (nRaw) {
    numero = bdgNorm_(nRaw);
    if (!numero) return { error: 'Enlace inválido.' };
    if (!cd) return { error: 'Enlace inválido o incompleto: falta código de verificación.' };
  } else {
    return { error: 'Enlace inválido o incompleto.' };
  }

  if (cd) return { numero: numero, until: null, cd: cd };
  if (fe) {
    var until = bdgLegacyParseFe_(fe);
    if (until === null) return { error: 'Enlace inválido (vencimiento no reconocido).' };
    return { numero: numero, until: until };
  }
  return { error: 'Enlace inválido o incompleto: falta código de verificación.' };
}

function bdgTicketFromRow_(numero, row) {
  if (!row) {
    return { number: numero, found: false, name: '', phone: '', address: '', paid: null, due: null };
  }
  return {
    number: bdgNorm_(row[0]) || numero,
    found: true,
    name: bdgStr_(row[3]),
    phone: bdgStr_(row[4]),
    address: bdgStr_(row[5]),
    paid: bdgAmount_(row[11]),
    due: bdgAmount_(row[12])
  };
}

/* ---- Varias boletas en un enlace corto (?b=) — formato de VendedoresGit: docs/ENLACE-VARIAS-BOLETAS.md ---- */

var BDG_B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
var BDG_MULTI_MAX = 500;    // tope de boletas por enlace (el máximo por operación de VendedoresGit)
var BDG_MULTI_GAP = 300;    // filas a esta distancia o menos se leen juntas, en un solo bloque

/**
 * ?b= = 3 caracteres base62 por boleta (0–238 327, cifra más significativa primero) + firma de 8.
 * → { nums: [enteros en el orden del enlace], sig, link } | null si no es base62, mide menos de 14,
 *   (largo − 8) no es múltiplo de 3 o trae más de BDG_MULTI_MAX boletas.
 */
function bdgMultiDecode_(b) {
  b = String(b === null || b === undefined ? '' : b);
  if (!/^[0-9A-Za-z]+$/.test(b) || b.length < 14 || (b.length - 8) % 3 !== 0) return null;
  if ((b.length - 8) / 3 > BDG_MULTI_MAX) return null;
  var nums = [];
  for (var i = 0; i < b.length - 8; i += 3) {
    nums.push((BDG_B62.indexOf(b.charAt(i)) * 62 + BDG_B62.indexOf(b.charAt(i + 1))) * 62 + BDG_B62.indexOf(b.charAt(i + 2)));
  }
  return { nums: nums, sig: b.slice(-8), link: b };
}

/**
 * Firma del enlace (8 caracteres base62): HMAC-SHA256, con la clave de boletas de la empresa (la misma de ?k=), de
 * "BV1|" + números en decimal separados por coma + "|" + CD de cada boleta separados por coma, con
 * CD = encodeURIComponent(bdgCodeNorm_(columna H)). Los 6 primeros bytes (big-endian, 48 bits) mod 62^8.
 */
function bdgMultiSig_(nums, codes) {
  var cds = codes.map(function (c) { return encodeURIComponent(bdgCodeNorm_(c)); });
  var msg = 'BV1|' + nums.map(function (n) { return String(Number(n)); }).join(',') + '|' + cds.join(',');
  var f = parseInt(bdgHmacHex_(bdgSecret_(), msg).slice(0, 12), 16) % 218340105584896;   // 62^8: cabe exacto en un double
  var s = '';
  for (var i = 0; i < 8; i++) { s = BDG_B62.charAt(f % 62) + s; f = Math.floor(f / 62); }
  return s;
}

/**
 * Varias boletas, TODO O NADA: se leen sus filas en lote, se firma con la columna H ACTUAL de cada una y se compara en
 * tiempo constante. Firma distinta, una boleta que ya no está o una H vacía (salvo BDG_LEGACY = si, como ?k= sin CD)
 * → ninguna boleta y un mensaje genérico (no dice cuál falló). Un CD nuevo (la boleta cambió de dueño) anula el enlace.
 * Cada boleta trae su enlace propio ?t= (token: número + huella de H, sin vencimiento) para abrirla o verificarla sola,
 * y un código corto para el talón que no revela la columna H.
 */
function bdgResolveMulti_(multi, cfg, brand, today) {
  var fail = { status: 'revoked', brand: brand, multi: true,
    message: 'Estas boletas ya no están disponibles o el enlace fue reemplazado. Solicita un enlace actualizado.' };
  var norms = multi.nums.map(function (n) { return bdgNorm_(n); });   // 0–9999 → "0427"; fuera de rango → '' (no existe)
  var found = bdgFindTickets_(norms, multi.link);
  var rows = found.rows, codes = rows.map(function (r) { return r ? r[7] : ''; });
  var sigOk = bdgCtEq_(bdgMultiSig_(multi.nums, codes), multi.sig);   // siempre se calcula (mismo trabajo en todo rechazo)
  var complete = rows.every(function (r) { return !!r; });
  var emptyH = codes.some(function (c) { return !bdgCodeNorm_(c); });
  var legacy = String(bdgProp_('BDG_LEGACY')).toLowerCase() === 'si';
  if (!sigOk || !complete || (emptyH && !legacy)) return fail;

  var cache = bdgCache_();
  if (cache && found.key) { try { cache.put(found.key, found.at.join(','), BDG_CFG.TTL_ROW); } catch (e) {} }   // como kr:

  var tickets = [], seen = {}, ced = '', sameSeller = true, sellerRow = null;
  rows.forEach(function (row, i) {
    var c = bdgStr_(row[2]);
    if (c) { if (!ced) { ced = c; sellerRow = row; } else if (c !== ced) sameSeller = false; }
    if (seen[norms[i]]) return;                               // número repetido en el enlace: se muestra una vez
    seen[norms[i]] = true;
    var t = bdgTicketFromRow_(norms[i], row), h = bdgCodeNorm_(row[7]);
    t.token = h ? bdgTokenEncode_(Number(norms[i]), null, row[7]) : '';
    t.code = h ? bdgCardCode_(norms[i], h) : '';
    tickets.push(t);
  });
  var out = {
    status: 'ok', brand: brand, multi: true, tickets: tickets, until: null, today: bdgIso_(today),
    security: bdgProof_(tickets.map(function (t) { return t.number; }).join(','), codes.join(','))
  };
  // B10 = Si: «Elige más números» abre la página del vendedor si todas las boletas son del mismo vendedor
  var shop = cfg.seller && sellerRow && sameSeller ? bdgSellerShop_(cfg.seller, sellerRow) : '';
  if (shop) out.shop = shop;
  return out;
}

/** Código corto de la boleta para el talón: 8 caracteres sin 0/O/1/I, HMAC del número y su código H (no revela H). */
function bdgCardCode_(norm, codeH) {
  var A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', h = bdgHmacHex_(bdgSecret_() + '|bdg-card-v1', norm + '|' + bdgCodeNorm_(codeH)), s = '';
  for (var i = 0; i < 8; i++) s += A.charAt(parseInt(h.substr(i * 2, 2), 16) & 31);
  return s;
}

/**
 * Filas A..M de varias boletas en pocas lecturas → { rows: [fila | null], at: [nº de fila | 0], key }.
 * Fila candidata de cada número: la recordada para este enlace (br:, como kr:), la del índice por número (row:, el
 * mismo de ?t=) o, sin índice, la de la numeración habitual (número + 2). Las candidatas cercanas se leen juntas en
 * bloques y TODA fila leída se indexa por su columna A: un libro corrido unas filas también se resuelve sin más lecturas.
 * Lo que falte: TextFinder si son pocas; si son muchas, una sola lectura de la columna A.
 * La columna A de cada fila devuelta es ese número, comprobado en esta lectura (la caché solo dice dónde mirar).
 */
function bdgFindTickets_(norms, link) {
  var out = { rows: norms.map(function () { return null; }), at: norms.map(function () { return 0; }), key: '' };
  var sheet = bdgSs_().getSheetByName(BDG_CFG.SHEET_TICKETS);
  var last = sheet ? sheet.getLastRow() : 0;
  if (last < 2) return out;
  var want = {}, hint = {}, found = {}, cache = bdgCache_();
  norms.forEach(function (n) { if (n) want[n] = true; });
  var list = Object.keys(want);
  out.key = link ? bdgCk_('br:' + bdgHmacHex_('bdg-br', link).slice(0, 32)) : '';
  if (cache) {
    try {
      var mem = out.key ? cache.get(out.key) : null;
      if (mem) mem.split(',').forEach(function (r, i) { if (norms[i] && Number(r) >= 2) hint[norms[i]] = Number(r); });
      var keys = list.filter(function (n) { return !hint[n]; }).map(function (n) { return bdgCk_('row:' + n); });
      var got = keys.length ? cache.getAll(keys) || {} : {};
      list.forEach(function (n) { var r = Number(got[bdgCk_('row:' + n)]); if (!hint[n] && r >= 2) hint[n] = r; });
    } catch (e) {}
  }
  var take = function (blocks) {
    blocks.forEach(function (b) {
      for (var i = 0; i < b.rows.length; i++) {
        var n = bdgNorm_(b.rows[i][0]);
        if (n && want[n] && !found[n]) found[n] = { r: b.r0 + i, row: b.rows[i] };
      }
    });
  };
  take(bdgReadRows_(sheet, list.map(function (n) { return hint[n] || Number(n) + 2; }), last, 2));
  var miss = list.filter(function (n) { return !found[n]; }), at = [];
  if (miss.length && miss.length <= 3) {
    var colA = sheet.getRange('A2:A');
    miss.forEach(function (n) { var c = colA.createTextFinder(n).matchEntireCell(true).findNext(); if (c) at.push(c.getRow()); });
  } else if (miss.length) {
    var need = {}, col = sheet.getRange(2, 1, last - 1, 1).getValues();
    miss.forEach(function (n) { need[n] = true; });
    for (var i = 0; i < col.length; i++) { var n = bdgNorm_(col[i][0]); if (n && need[n]) { at.push(i + 2); delete need[n]; } }
  }
  if (at.length) take(bdgReadRows_(sheet, at, last, 0));
  if (cache) {
    var put = {};
    list.forEach(function (n) { if (found[n] && hint[n] !== found[n].r) put[bdgCk_('row:' + n)] = String(found[n].r); });
    try { if (Object.keys(put).length) cache.putAll(put, BDG_CFG.TTL_ROW); } catch (e) {}
  }
  norms.forEach(function (n, i) { if (n && found[n]) { out.rows[i] = found[n].row; out.at[i] = found[n].r; } });
  return out;
}

/** Lee las filas pedidas (A..M) en bloques: filas a ≤ BDG_MULTI_GAP de distancia, en una sola lectura. → [{ r0, rows }] */
function bdgReadRows_(sheet, list, last, margin) {
  var rs = bdgAsc_(list.filter(function (r) { return r >= 2 && r <= last; }));
  var out = [], i = 0;
  while (i < rs.length) {
    var a = rs[i], z = rs[i];
    while (i + 1 < rs.length && rs[i + 1] - z <= BDG_MULTI_GAP) z = rs[++i];
    i++;
    var r0 = Math.max(2, a - margin), r1 = Math.min(last, z + margin);
    out.push({ r0: r0, rows: sheet.getRange(r0, 1, r1 - r0 + 1, 13).getValues() });
  }
  return out;
}

/** Números en orden ascendente (inserción; sin el sort de los arreglos, que el control «nunca escribe» confunde con Range.sort). */
function bdgAsc_(a) {
  var out = [];
  for (var i = 0; i < a.length; i++) {
    var j = out.length;
    while (j > 0 && out[j - 1] > a[i]) j--;
    out.splice(j, 0, a[i]);
  }
  return out;
}

/* ---- Varios clientes (un libro por empresa) en una sola BoletaAPI ---- */

var BDG_CLIENT_RE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
var BDG_CLIENT_PREFIX = 'CLIENTE_';

/**
 * Activa el cliente de la petición (?cliente=). '' = libro principal. → false si el cliente no existe.
 * Las memorias por ejecución (libro, configuración) se descartan al cambiar de cliente.
 */
function bdgUseClient_(raw) {
  var id = bdgStr_(raw).toLowerCase();
  var prev = bdgClient_.v ? bdgClient_.v.id : '';
  if (id !== prev) { delete bdgSs_.v; delete bdgConfig_.v; }
  bdgClient_.v = null;
  if (!id) return true;
  if (!BDG_CLIENT_RE.test(id)) return false;
  var c = bdgParseClient_(bdgProp_(BDG_CLIENT_PREFIX + id));
  if (!c) return false;
  c.id = id;
  // espacio de caché propio: nombre + huella del libro (si se cambia el libro, no se reutiliza nada)
  c.ns = 'c:' + id + ':' + bdgHmacHex_('bdg-ns', c.sheetId).slice(0, 8) + ':';
  bdgClient_.v = c;
  return true;
}

/** "ID_DEL_LIBRO|CLAVE" → { sheetId, key } | null */
function bdgParseClient_(raw) {
  var s = bdgStr_(raw), bar = s.indexOf('|');
  if (bar < 1) return null;
  var sheetId = s.slice(0, bar).trim(), key = s.slice(bar + 1).trim();
  if (!/^[A-Za-z0-9_-]{20,}$/.test(sheetId) || !key) return null;
  return { sheetId: sheetId, key: key };
}

/** Nombres de los clientes registrados (propiedades CLIENTE_*). */
function bdgClientes_() {
  bdgProp_('');
  return Object.keys(bdgProp_.c).filter(function (k) { return k.indexOf(BDG_CLIENT_PREFIX) === 0; })
    .map(function (k) { return k.slice(BDG_CLIENT_PREFIX.length); })
    .filter(function (id) { return BDG_CLIENT_RE.test(id); });
}

/** Clave de caché del cliente activo (el libro principal conserva las claves de siempre). */
function bdgCk_(s) {
  var c = bdgClient_();
  return 'bdg:' + (c ? c.ns : '') + s;
}

function bdgSs_() {
  if (bdgSs_.v) return bdgSs_.v;
  var c = bdgClient_();
  if (c) { bdgSs_.v = SpreadsheetApp.openById(c.sheetId); return bdgSs_.v; }   // cliente: nunca el libro principal
  var id = bdgProp_('SPREADSHEET_ID') || (typeof SPREADSHEET_ID !== 'undefined' ? SPREADSHEET_ID : '');
  bdgSs_.v = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  return bdgSs_.v;
}

function bdgCache_() {
  if (bdgCache_.v !== undefined) return bdgCache_.v;
  try { bdgCache_.v = CacheService.getScriptCache(); } catch (e) { bdgCache_.v = null; }
  return bdgCache_.v;
}

/** Configuración del negocio, cacheada TTL_CONFIG segundos (una sola ida al libro). */
function bdgConfig_() {
  if (bdgConfig_.v) return bdgConfig_.v;
  var cache = bdgCache_(), key = bdgCk_('cfg:v1');
  if (cache) {
    var hit = cache.get(key);
    if (hit) { try { bdgConfig_.v = JSON.parse(hit); return bdgConfig_.v; } catch (e) {} }
  }
  var ss = bdgSs_();
  var cfg = { company: '', poster: '', logo: '', hero: '', terms: '', theme: BDG_CFG.THEMES[0], stubPos: 'top', gate: '', shop: '', seller: '' };

  var conf = ss.getSheetByName(BDG_CFG.SHEET_CONF);
  if (conf) cfg.company = bdgStr_(conf.getRange('B2').getValue());

  var notif = ss.getSheetByName(BDG_CFG.SHEET_NOTIF);
  if (notif) {
    var v = notif.getRange('B2:F10').getValues();     // una lectura: fila 2 (imágenes) + filas 7 a 10 (opciones)
    cfg.poster = bdgImgUrl_(v[0][0]);                 // B2 afiche / premios
    cfg.logo = bdgImgUrl_(v[0][2]);                   // D2 logo
    cfg.hero = bdgImgUrl_(v[0][3]);                   // E2 encabezado
    var n = parseInt(String(v[5][0]).replace(/[^\d]/g, ''), 10);         // B7 tema 1..12
    if (n >= 1 && n <= BDG_CFG.THEMES.length) cfg.theme = BDG_CFG.THEMES[n - 1];
    cfg.stubPos = bdgStubPos_(v[5][1]);                                 // C7 posición del talón en la imagen
    var termsOn = String(v[6][0] || '').trim().toLowerCase() !== 'no'; // B8 "No" desactiva términos
    var sellerOn = !!(v[8] && bdgYes_(v[8][0]));                       // B10 «Si» → «Elige más números» abre la página del vendedor
    if (termsOn) {
      var f2 = bdgStr_(v[0][4]);
      if (!/^https?:\/\//i.test(f2)) {
        try { var rich = notif.getRange('F2').getRichTextValue(); if (rich && rich.getLinkUrl()) f2 = String(rich.getLinkUrl()).trim(); } catch (e) {}
      }
      cfg.terms = bdgImgUrl_(f2, true);
    }
    var ctl = notif.getRange('AQ2:AY2').getValues()[0];   // una lectura: AQ2 control · AX2 página de vendedores · AY2 página para elegir más números
    cfg.shop = bdgWebUrl_(ctl[8]);
    if (!cfg.shop) {
      try { var rl = notif.getRange('AY2').getRichTextValue(); if (rl && rl.getLinkUrl()) cfg.shop = bdgWebUrl_(rl.getLinkUrl()); } catch (e) {}
    }
    if (sellerOn) {
      cfg.seller = bdgWebUrl_(ctl[7]);                                  // AX2 página de vendedores de la empresa (VendedoresGit; no es AY2)
      if (!cfg.seller && bdgStr_(ctl[7])) {
        try { var rs = notif.getRange('AX2').getRichTextValue(); if (rs && rs.getLinkUrl()) cfg.seller = bdgWebUrl_(rs.getLinkUrl()); } catch (e) {}
      }
    }
    var aq2 = ctl[0];
    if (aq2 !== '' && aq2 !== null && aq2 !== undefined) {
      var d = bdgParseDate_(aq2, true);
      cfg.gate = d === null ? 'invalid' : d;
    }
  }
  if (cache) { try { cache.put(key, JSON.stringify(cfg), BDG_CFG.TTL_CONFIG); } catch (e) {} }
  bdgConfig_.v = cfg;
  return cfg;
}

/** C7: dónde va el talón del cliente en la imagen compartida. «Inferior» → debajo del afiche; vacío, «Superior» u otro → arriba. */
function bdgStubPos_(v) {
  return String(v === null || v === undefined ? '' : v).trim().toLowerCase() === 'inferior' ? 'bottom' : 'top';
}

/** Solo lo que la página necesita mostrar. */
function bdgBrand_(cfg) {
  return {
    company: cfg.company || 'RIFAS',
    logo: cfg.logo, hero: cfg.hero, poster: cfg.poster, terms: cfg.terms,
    theme: cfg.theme, stubPos: cfg.stubPos === 'bottom' ? 'bottom' : 'top',
    shop: cfg.shop || ''
  };
}

/** «Si» / «Sí» (mayúsculas y espacios dan igual). */
function bdgYes_(v) {
  return /^s[ií]$/.test(String(v === null || v === undefined ? '' : v).trim().toLowerCase());
}

/**
 * Página del vendedor de la boleta (Notificaciones!B10 = Si): la misma URL que genera VendedoresGit
 * (api_makePublicLink) → base AX2 (página de vendedores de la empresa) + ?view=public&pv=<id público opaco>&p=<celular>.
 * AY2 no sirve de base: suele ser otra página (catálogo principal) que no entiende view/pv.
 * pv = HMAC-SHA256('PUB|' + cédula, clave de boletas) en hex, 16 caracteres (_publicIdFor_ de VendedoresGit;
 * la clave es la misma: la del visor de boletas). La cédula nunca sale en el enlace.
 * Sin AX2, sin vendedor en la columna C o vendedor que no está en la hoja Vendedores → '' (botón a AY2, como siempre).
 */
function bdgSellerShop_(base, row) {
  var ced = row ? bdgStr_(row[2]) : '';
  if (!base || !ced) return '';
  var phone = bdgVendors_()[ced];
  if (phone === undefined) return '';
  var pid = bdgHmacHex_(bdgSecret_(), 'PUB|' + ced).slice(0, 16);
  var hash = base.indexOf('#'), url = hash < 0 ? base : base.slice(0, hash);
  var q = url.indexOf('?'), path = q < 0 ? url : url.slice(0, q);
  var keep = q < 0 ? [] : url.slice(q + 1).split('&').filter(function (kv) {
    var k = kv.split('=')[0].toLowerCase();
    return kv && k !== 'view' && k !== 'pv' && k !== 'p' && k !== 'v';
  });
  keep.push('view=public', 'pv=' + pid);
  if (phone) keep.push('p=' + phone);
  return path + '?' + keep.join('&');
}

/** Hoja Vendedores → { cédula: celular (solo dígitos) }; la primera fila de cada cédula manda (igual que VendedoresGit). Caché TTL_VENDORS. */
function bdgVendors_() {
  if (bdgVendors_.v && bdgVendors_.ck === bdgCk_('vend:v1')) return bdgVendors_.v;
  var cache = bdgCache_(), key = bdgCk_('vend:v1'), map = null;
  if (cache) { var hit = cache.get(key); if (hit) { try { map = JSON.parse(hit); } catch (e) { map = null; } } }
  if (!map) {
    map = {};
    var sh = bdgSs_().getSheetByName(BDG_CFG.SHEET_VENDORS), last = sh ? sh.getLastRow() : 0;
    if (last >= 2) {
      var data = sh.getRange(2, 1, last - 1, 3).getValues();       // A cédula · B nombre · C celular
      for (var i = 0; i < data.length; i++) {
        var c = bdgStr_(data[i][0]);
        if (c && !Object.prototype.hasOwnProperty.call(map, c)) map[c] = String(data[i][2] || '').replace(/[^\d]/g, '');
      }
    }
    if (cache) { try { var s = JSON.stringify(map); if (s.length < 95000) cache.put(key, s, BDG_CFG.TTL_VENDORS); } catch (e) {} }
  }
  bdgVendors_.v = map; bdgVendors_.ck = key;
  return map;
}

/** Enlace web público (AY2): solo https, sin espacios; si falta el esquema se asume https://. */
function bdgWebUrl_(v) {
  var s = bdgStr_(v);
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s)) s = 'https://' + s;
  return /^https:\/\/[^\s<>"']+$/i.test(s) && s.length <= 500 ? s : '';
}

function bdgGate_(cfg, today) {
  if (cfg.gate === '' || cfg.gate === null || cfg.gate === undefined) return { allow: true, until: null };
  if (cfg.gate === 'invalid') return { allow: false, until: null, reason: 'Servidor pausado temporalmente' };
  return cfg.gate >= today ? { allow: true, until: cfg.gate } : { allow: false, until: cfg.gate, reason: 'Servidor pausado' };
}

/** Fila A..M de la boleta, o null. Índice número→fila cacheado y verificado en cada lectura. */
function bdgFindTicket_(norm) {
  if (!norm) return null;
  var sheet = bdgSs_().getSheetByName(BDG_CFG.SHEET_TICKETS);
  if (!sheet) return null;
  var cache = bdgCache_(), key = bdgCk_('row:' + norm);
  var r = cache ? Number(cache.get(key)) : 0;
  if (r >= 2) {
    var row = sheet.getRange(r, 1, 1, 13).getValues()[0];
    if (bdgNorm_(row[0]) === norm) return row;       // el índice sigue siendo válido
  }
  var cell = sheet.getRange('A2:A').createTextFinder(norm).matchEntireCell(true).findNext();
  if (!cell) return null;
  r = cell.getRow();
  if (cache) { try { cache.put(key, String(r), BDG_CFG.TTL_ROW); } catch (e) {} }
  return sheet.getRange(r, 1, 1, 13).getValues()[0];
}

/**
 * Búsqueda rápida para ?k=&CD=: localiza la fila por el Token en la columna H (TextFinder) y la
 * acepta solo si el HMAC de su número es k. Evita recorrer todo el libro calculando HMAC.
 * → { numero, row } o null (entonces se usa la búsqueda completa por k).
 */
function bdgRowFromKCd_(k, cd) {
  k = String(k).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(k)) return null;
  var sheet = bdgSs_().getSheetByName(BDG_CFG.SHEET_TICKETS);
  if (!sheet) return null;
  var key = bdgSecret_(), want = bdgCodeNorm_(cd);
  if (!want) return null;
  var ok = function (row) { var n = bdgNorm_(row[0]); return n && bdgCodeNorm_(row[7]) === want && bdgCtEq_(bdgHmacHex_(key, n), k) ? n : ''; };
  // Atajo: fila recordada para este enlace (se verifica contra el libro en cada lectura: número, H y HMAC)
  var cache = bdgCache_(), ck = bdgCk_('kr:' + k), r = cache ? Number(cache.get(ck)) : 0;
  if (r >= 2) {
    var fast = sheet.getRange(r, 1, 1, 13).getValues()[0], fn = ok(fast);
    if (fn) return { numero: fn, row: fast };
  }
  var variants = [String(cd).trim(), want].filter(function (v, i, a) { return v && a.indexOf(v) === i; });
  var colH = sheet.getRange('H2:H');
  for (var v = 0; v < variants.length; v++) {
    var cells = colH.createTextFinder(variants[v]).matchEntireCell(true).findAll();
    for (var i = 0; i < cells.length && i < 25; i++) {
      var rn = cells[i].getRow(), row = sheet.getRange(rn, 1, 1, 13).getValues()[0], norm = ok(row);
      if (norm) {
        if (cache) { try { cache.put(ck, String(rn), BDG_CFG.TTL_ROW); } catch (e) {} }
        return { numero: norm, row: row };
      }
    }
  }
  return null;
}

/** ?k= (HMAC hex del número de 4 dígitos) → número. Caché verificada con HMAC. */
function bdgLegacyNumberFromK_(k) {
  k = String(k).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(k)) return '';
  var key = bdgSecret_(), cache = bdgCache_(), ck = bdgCk_('k:' + k);
  var hit = cache ? cache.get(ck) : null;
  if (hit && bdgCtEq_(bdgHmacHex_(key, hit), k)) return hit;
  var sheet = bdgSs_().getSheetByName(BDG_CFG.SHEET_TICKETS);
  if (!sheet || sheet.getLastRow() < 2) return '';
  var col = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < col.length; i++) {
    var norm = bdgNorm_(col[i][0]);
    if (norm && bdgHmacHex_(key, norm) === k) {
      if (cache) { try { cache.put(ck, norm, BDG_CFG.TTL_ROW); } catch (e) {} }
      return norm;
    }
  }
  return '';
}

/** ?fe= heredado: "base64url.firmaHex" (verificada) o fecha simple/base64. → días | null */
function bdgLegacyParseFe_(raw) {
  var s = String(raw || '').trim();
  var dot = s.indexOf('.');
  if (dot > 0 && dot < s.length - 1) {
    var payload = s.slice(0, dot), sig = s.slice(dot + 1).toLowerCase().replace(/[^0-9a-f]/g, '');
    if (sig.length < 32) return null;
    var expected = bdgHmacHex_(bdgSecret_(), payload);
    if (expected.length !== sig.length || !bdgCtEq_(expected, sig)) return null;
    return bdgParseDate_(bdgB64urlDecodeText_(payload), false);
  }
  if (!/^\d+$/.test(s) && /^[A-Za-z0-9\-_]+={0,2}$/.test(s)) {
    var d2 = bdgParseDate_(bdgB64urlDecodeText_(s), false);
    if (d2 !== null) return d2;
  }
  return bdgParseDate_(s, false);
}

function bdgProof_(numero, codigo) {
  var now = new Date();
  var nonce = Utilities.getUuid().replace(/-/g, '').slice(0, 16).toUpperCase();
  var sig = bdgHmacHex_(bdgSecret_(), [numero, codigo, String(now.getTime()), nonce].join('|')).toUpperCase();
  return {
    verified: true,
    issuedAt: Utilities.formatDate(now, BDG_CFG.TZ, 'yyyy-MM-dd HH:mm:ss'),
    issuedEpoch: now.getTime(),
    nonce: nonce.slice(0, 8),
    fingerprint: sig.slice(0, 16).match(/.{1,4}/g).join('-'),
    visualKey: sig.slice(16, 28)
  };
}

/**
 * Devuelve logo/hero/poster/terms como data URL cuando el origen no permite CORS.
 * La URL sale SOLO del libro. El afiche (B2) se entrega ORIGINAL: si está en Drive se
 * descarga el archivo tal cual (sin la miniatura recomprimida); si falla, la miniatura.
 */
function bdgImageProxy_(name) {
  var map = { logo: 'logo', hero: 'hero', poster: 'poster', terms: 'terms' };
  if (!map[name]) return { status: 'invalid' };
  var url = bdgConfig_()[map[name]];
  if (!bdgHttpsOk_(url)) return { status: 'empty' };
  var cache = bdgCache_();
  var base = bdgCk_('img2:' + name) + ':' + bdgHmacHex_('img', url).slice(0, 16);
  if (cache) {
    var meta = cache.get(base);
    if (meta) {
      var head = meta.split('|'), count = Number(head[0]), keys = [];
      for (var i = 0; i < count; i++) keys.push(base + ':' + i);
      var parts = cache.getAll(keys), s = '';
      for (var j = 0; j < count; j++) { if (!parts[keys[j]]) { s = null; break; } s += parts[keys[j]]; }
      if (s) return { status: 'ok', dataUrl: s, original: head[1] === '1' };
    }
  }
  var orig = name === 'poster' ? bdgOriginalUrl_(url) : '';
  var got = (orig && bdgFetchImage_(orig)) || null;
  var isOriginal = !!(got && got.bytes);
  if (!isOriginal) { got = bdgFetchImage_(url); isOriginal = !orig; }
  if (!got) return { status: 'unavailable' };
  if (got.tooLarge) return { status: 'too-large' };
  var dataUrl = 'data:' + got.type + ';base64,' + Utilities.base64Encode(got.bytes);
  if (cache) {
    try {
      var CH = 90000, put = {}, n = Math.ceil(dataUrl.length / CH);
      if (n <= 60) {
        for (var p = 0; p < n; p++) put[base + ':' + p] = dataUrl.slice(p * CH, (p + 1) * CH);
        cache.putAll(put, BDG_CFG.TTL_IMG);
        cache.put(base, n + '|' + (isOriginal ? '1' : '0'), BDG_CFG.TTL_IMG);
      }
    } catch (e) {}
  }
  return { status: 'ok', dataUrl: dataUrl, original: isOriginal };
}

/** Descarga una imagen: { type, bytes } | { tooLarge } | null (no es imagen, error o no pública). */
function bdgFetchImage_(url) {
  var res;
  try {
    res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*' } });
  } catch (e) { return null; }
  if (res.getResponseCode() !== 200) return null;
  var blob = res.getBlob();
  var type = String(blob.getContentType() || '').split(';')[0].toLowerCase();
  if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(type)) return null;
  var bytes = blob.getBytes();
  if (bytes.length > BDG_CFG.IMG_MAX_BYTES) return { tooLarge: true };
  return { type: type, bytes: bytes };
}

/** Miniatura de Drive (generada por bdgImgUrl_) → descarga del archivo original, sin recomprimir. */
function bdgOriginalUrl_(url) {
  var m = String(url || '').match(/^https:\/\/drive\.google\.com\/thumbnail\?id=([A-Za-z0-9_-]+)/);
  return m ? 'https://drive.google.com/uc?export=download&id=' + m[1] : '';
}

/** Ejecutar a mano tras cambiar logo, nombre, tema, AQ2… para verlo al instante (libro principal y todos los clientes). */
function bdgLimpiarCache() {
  var c = bdgCache_(), prev = bdgClient_.v ? bdgClient_.v.id : '';
  if (!c) return 'Caché no disponible';
  var keys = ['bdg:cfg:v1', 'bdg:vend:v1'];
  bdgClientes_().forEach(function (id) { if (bdgUseClient_(id)) keys.push(bdgCk_('cfg:v1'), bdgCk_('vend:v1')); });
  bdgUseClient_(prev);
  delete bdgConfig_.v; delete bdgVendors_.v;
  keys.forEach(function (k) { c.remove(k); });
  var libros = keys.length / 2;   // configuración + vendedores de cada libro
  return 'Caché de configuración limpiada (' + libros + (libros === 1 ? ' libro)' : ' libros)');
}

/** Importe a entero. null = ausente; -1 = negativo / no interpretable como deuda. */
function bdgAmount_(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return isFinite(v) ? (v < 0 ? -1 : Math.round(v)) : null;
  var s = String(v).trim();
  if (!s) return null;
  if (/^-/.test(s)) return -1;
  s = s.replace(/[.,]\d{1,2}$/, '');
  var d = s.replace(/[^\d]/g, '');
  return d ? Number(d) : null;
}

/** Imagen: https/http normal; enlaces de Drive → endpoint de miniatura (carga como imagen). */
function bdgImgUrl_(raw, httpsOnly) {
  var s = bdgStr_(raw);
  if (!/^https?:\/\//i.test(s)) return '';
  var drive = s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) ||
              (/drive\.google\.com/i.test(s) && s.match(/[?&]id=([A-Za-z0-9_-]+)/i));
  if (drive) return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(drive[1]) + '&sz=w1600';
  if (httpsOnly && !bdgHttpsOk_(s)) return '';
  return s;
}

function bdgHttpsOk_(u) {
  return /^https:\/\//i.test(u) || (BDG_CFG.DEV_LOCALHOST === true && /^http:\/\/localhost[:/]/i.test(u));
}

/* ---- Fechas como días enteros desde 2000-01-01 (sin problemas de zona horaria) ---- */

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
