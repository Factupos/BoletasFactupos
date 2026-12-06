/*
 * Consultas de SOLO LECTURA para el panel, en un proceso aparte (así una consulta lenta de clasp no bloquea el panel).
 *   node tools/panel/estado.js --repo | --api | --empresa=<nombre>     → una línea JSON
 */
import { entornoReal, parseClients } from '../lib.js';
import { estadoRepo, estadoApi, estadoEmpresa } from '../desplegar.js';

const arg = process.argv[2] || '';
const ent = entornoReal();
ent.log = () => {};
try {
  let r;
  if (arg === '--repo') r = await estadoRepo(ent);
  else if (arg === '--api') r = await estadoApi(ent);
  else if (arg.startsWith('--empresa=')) {
    const nombre = arg.slice(10);
    if (!parseClients(ent.leerClientes()).includes(nombre)) throw new Error('Empresa no registrada.');
    r = await estadoEmpresa(ent, nombre);
  } else throw new Error('Consulta desconocida.');
  process.stdout.write(JSON.stringify(r));
} catch (e) {
  process.stdout.write(JSON.stringify({ error: String((e && e.message) || e) }));
}
