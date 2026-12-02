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
