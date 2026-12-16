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
