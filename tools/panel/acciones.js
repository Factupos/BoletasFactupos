/*
 * Lista CERRADA de lo que el panel puede pedir a tools/desplegar.js. El panel nunca arma comandos: cada pedido se
 * valida aquí y se traduce a argumentos fijos. Nada de lo que llega se pasa a un intérprete de comandos.
 */
import { validarNombre, parseClients } from '../lib.js';

export const ACCIONES = {
  todas: { titulo: 'Actualizar todas', produccion: true, ensayo: true },
  alta: { titulo: 'Nueva empresa', produccion: true, ensayo: true },
  revertir: { titulo: 'Volver atrás BoletaAPI', produccion: true, ensayo: true },
  configurar: { titulo: 'Conectar BoletaAPI', produccion: false, ensayo: false },
  traer: { titulo: 'Traer cambios de GitHub', produccion: false, ensayo: false }
};
const texto = (v) => String(v === undefined || v === null ? '' : v).trim();
const NEGOCIO_RE = /^[^\r\n\0"]{1,80}$/;

/** pedido: { accion, simular, nombre, negocio, version, reemplazar } · clientes: texto de clientes.txt */
export function argumentos(clientesTxt, pedido) {
  const p = pedido && typeof pedido === 'object' ? pedido : {};
  if (typeof p.accion !== 'string' || !Object.prototype.hasOwnProperty.call(ACCIONES, p.accion)) throw new Error('Acción desconocida.');
  const def = ACCIONES[p.accion];
  const simular = def.ensayo && p.simular === true;
  let args, titulo = def.titulo;
  if (p.accion === 'todas') {
    args = ['publicar'].concat(simular ? ['--simular'] : [], !simular && p.reemplazar === true ? ['--reemplazar-archivos'] : []);
  } else if (p.accion === 'alta') {
    const v = validarNombre(texto(p.nombre), parseClients(clientesTxt), '');
    if (!v.ok && !v.existe) throw new Error(v.msg);
    args = ['alta', '--nombre=' + v.nombre];
    titulo += ': ' + v.nombre;
    if (simular) args.push('--simular');
    else if (!v.existe) {
      // Un solo paso: espera hasta 10 min a que usted guarde CLIENTE_<nombre> y termina solo.
      const negocio = texto(p.negocio);
      if (negocio && !NEGOCIO_RE.test(negocio)) throw new Error('Nombre del negocio no válido.');
      args.push(...(negocio ? ['--negocio=' + negocio] : []), '--esperar=600');
    }
  } else if (p.accion === 'revertir') {
    const version = texto(p.version);
    if (!/^\d{1,5}$/.test(version)) throw new Error('Versión no válida.');
    args = ['revertir', '--version=' + version].concat(simular ? ['--simular'] : []);
    titulo += ' a v' + version;
  } else {
    args = [p.accion];
  }
  return { accion: p.accion, args, titulo, simular, produccion: def.produccion && !simular };
}
