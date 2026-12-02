/**
 * BoletasDG · BoletaAPI — Web App independiente.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades de la secuencia de comandos):
 *   SPREADSHEET_ID  ID del libro (queda solo en el servidor)
 *   SECRET_KEY      la misma clave del proyecto actual del libro
 *   BDG_PAGES_URL   https://factupos.github.io/Boletatoyoclasicos/
 *
 * Implementar → Nueva implementación → Aplicación web · Ejecutar como: Yo · Acceso: Cualquier usuario.
 */
function doGet(e) {
  return bdgHandleApi(e);
}

/** Ejecutar una vez desde el editor: verifica propiedades y acceso al libro, y muestra un enlace de prueba. */
function bdgVerificarInstalacion() {
  var faltan = ['SPREADSHEET_ID', 'SECRET_KEY', 'BDG_PAGES_URL'].filter(function (k) { return !bdgProp_(k); });
  if (faltan.length) throw new Error('Faltan propiedades del script: ' + faltan.join(', '));
  var cfg = bdgConfig_();
  Logger.log('Libro OK · negocio: ' + (cfg.company || '(Configuracion!B2 vacío)') + ' · tema: ' + cfg.theme);
  var hoja = bdgSs_().getSheetByName(BDG_CFG.SHEET_TICKETS);
  if (!hoja) throw new Error('No existe la hoja ' + BDG_CFG.SHEET_TICKETS);
  var fila = hoja.getRange('A2:H2').getValues()[0];
  var primera = bdgNorm_(fila[0]), codigo = fila[7];
  Logger.log('Hoja de boletas OK · primera boleta: ' + (primera || '(A2 vacío)') + ' · código H: ' + (bdgCodeNorm_(codigo) ? 'sí' : 'VACÍO'));
  if (primera && bdgCodeNorm_(codigo)) {
    Logger.log('Enlace de prueba (vence en 30 días): ' + BOLETA_ENLACE(primera, bdgIso_(bdgToday_() + 30), codigo));
    Logger.log('Respuesta con código correcto: ' + bdgResolve_({ t: BOLETA_TOKEN(primera, '', codigo) }).status + ' (esperado: ok)');
    Logger.log('Respuesta con código distinto: ' + bdgResolve_({ t: BOLETA_TOKEN(primera, '', String(codigo) + 'X') }).status + ' (esperado: revoked)');
  }
}
