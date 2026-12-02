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
