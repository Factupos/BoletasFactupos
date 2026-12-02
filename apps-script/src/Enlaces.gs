/**
 * BoletasDG · Enlaces.gs — fórmulas de hoja para generar el enlace firmado.
 * Requiere Token.gs. En el libro: Script Property BDG_PAGES_URL = URL de la página.
 */

/**
 * Enlace público firmado de la boleta.
 * =BOLETA_ENLACE(A2; L2)      o con rangos: =BOLETA_ENLACE(A2:A100; L2:L100)
 * @param {number|string} numero Número de boleta (0–9999).
 * @param {Date|string} vence Fecha de vencimiento (vacía = sin vencimiento).
 * @return Enlace listo para enviar.
 * @customfunction
 */
function BOLETA_ENLACE(numero, vence) {
  var base = bdgProp_('BDG_PAGES_URL') || BDG_CFG.PAGES_URL;
  if (!base) return 'Configura BDG_PAGES_URL';
  base = base.replace(/[?#].*$/, '');
  return bdgMap2_(numero, vence, function (n, f) {
    var t = BOLETA_TOKEN(n, f);
    return /^[A-Za-z0-9_-]{22}$/.test(t) ? base + '?t=' + t : t;
  });
}

/**
 * Solo el token (?t=) de la boleta.
 * @param {number|string} numero Número de boleta.
 * @param {Date|string} vence Fecha de vencimiento (vacía = sin vencimiento).
 * @customfunction
 */
function BOLETA_TOKEN(numero, vence) {
  return bdgMap2_(numero, vence, function (n, f) {
    if (n === '' || n === null || n === undefined) return '';
    var norm = bdgNorm_(n);
    if (!norm) return 'Número inválido';
    var d = null;
    if (f !== '' && f !== null && f !== undefined) {
      d = bdgParseDate_(f, false, true);
      if (d === null) return 'Fecha inválida';
    }
    return bdgTokenEncode_(Number(norm), d);
  });
}

/** Aplica fn a valores sueltos o a rangos (columna) en paralelo. */
function bdgMap2_(a, b, fn) {
  if (Array.isArray(a)) {
    return a.map(function (row, i) {
      var bv = Array.isArray(b) ? (b[i] ? b[i][0] : '') : b;
      return [fn(Array.isArray(row) ? row[0] : row, bv)];
    });
  }
  return fn(a, Array.isArray(b) ? b[0][0] : b);
}
