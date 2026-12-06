/*
 * MODO PRÁCTICA (node tools/panel/servidor.js --demo): empresas y trabajos de muestra. No llama a Google ni a GitHub
 * ni ejecuta tools/desplegar.js. Los nombres son ficticios.
 */
const PAGINAS = 'https://factupos.github.io/BoletasFactupos/';
const BASE = [
  ['toyoclasicos-demo', 'lista', 'TOYO DEMO', 'chrome', true],
  ['querendona-demo', 'lista', 'QUERENDONA DEMO', 'royal', true],
  ['rifas-norte-demo', 'pausada', 'RIFAS DEL NORTE', 'neon', true],
  ['sin-libro-demo', 'sin-libro', '', '', true],
  ['nueva-demo', 'sin-propiedad', '', '', false]
];
const TEXTOS = {
  lista: 'Lista: la API lee su libro.',
  pausada: 'Configurada, pero pausada (Notificaciones!AQ2).',
  'sin-libro': 'La propiedad existe, pero BoletaAPI no puede abrir el libro (compártalo con perezrifas8).',
  'sin-propiedad': 'Falta la propiedad CLIENTE_<nombre> en BoletaAPI (o está mal escrita).'
};

export function nuevoEstado() {
  const empresas = {};
  for (const [n, estado, negocio, tema, pagina] of BASE) empresas[n] = { estado, negocio, tema, pagina };
  return {
    clientes: BASE.map((b) => b[0]),
    repo: { commit: 'a1b2c3d4e5f6a7b8', corto: 'a1b2c3d4', mensaje: 'Mejoras de la boleta (muestra)', cambios: [], conRed: true,
      porTraer: 0, porSubir: 1, paginas: PAGINAS, pruebas: 'sin-subir', enLinea: '9f8e7d6c', paginaAlDia: false },
    api: { conectada: true, version: '14', alDia: false, editorCambiado: false, permisos: false, ajustes: 'https://script.google.com/home' },
    empresas
  };
}
export const HISTORIAL = [
  { fecha: '2026-12-05T15:10:00.000Z', accion: 'publicar', commit: '9f8e7d6c00000000', versionAnterior: '13', versionNueva: '14' },
  { fecha: '2026-12-03T12:00:00.000Z', accion: 'alta', empresa: 'querendona-demo', commit: '77aa11bb00000000' },
  { fecha: '2026-12-01T09:30:00.000Z', accion: 'publicar', commit: '55cc66dd00000000', versionAnterior: '12', versionNueva: '13' }
];
export function clientesTxt(est) { return est.clientes.join('\n') + '\n'; }
export function empresa(est, nombre) {
  const e = est.empresas[nombre];
  const url = PAGINAS + nombre + '/';
  return { nombre, url, appsheet: url, pagina: e.pagina, api: { estado: e.estado, negocio: e.negocio, tema: e.tema, texto: TEXTOS[e.estado] } };
}

/** Guion de un trabajo: [[ms, línea], …] + efecto al terminar bien. */
export function guion(args, est) {
  const sim = args.includes('--simular');
  const L = [];
  const add = (ms, m) => L.push([ms, m]);
  if (sim) add(200, 'ENSAYO: se revisa todo de verdad, pero no se sube ni se publica nada.');
  if (args[0] === 'publicar') {
    add(300, '» Comprobaciones'); add(500, '  ✔ sin cambios pendientes y al día con GitHub'); add(1500, '  ✔ npm run test en verde');
    add(700, '  ✔ npm run check en verde'); add(500, '  ✔ cuenta de clasp = perezrifas8'); add(1200, '  ✔ BoletaAPI v14 se actualizará en la misma URL');
    add(300, '» GitHub');
    if (sim) add(300, '  [ensayo] se subirían 1 commit(s) y se esperarían sus pruebas');
    else { add(800, '  ✔ 1 commit(s) subidos a GitHub'); add(500, '  … pruebas de GitHub en curso (2 a 4 minutos)'); add(3500, '  ✔ pruebas de GitHub en verde y página publicada (a1b2c3d4)'); add(1000, '  ✔ la página en línea es a1b2c3d4'); }
    add(300, '» BoletaAPI');
    add(sim ? 300 : 2000, sim ? '  [ensayo] clasp push + nueva versión en la implementación de API_URL (ahora v14)' : '  ✔ BoletaAPI v14 → v15 (misma URL)');
    add(300, '» Empresas');
    for (const n of est.clientes) {
      const e = empresa(est, n);
      const bien = (e.api.estado === 'lista' || e.api.estado === 'pausada') && e.pagina;
      add(250, '  ' + (bien ? '✔' : '⚠') + ' ' + n + ': ' + (e.api.negocio ? '«' + e.api.negocio + '» · ' : '') + e.api.texto + (e.pagina ? '' : ' · página sin publicar'));
    }
    add(200, '» Listo');
    add(200, sim ? '✔ Ensayo correcto: ya se puede publicar de verdad.' : '✔ Publicado a1b2c3d4 · BoletaAPI v15 (volver atrás: v14)');
    return { lineas: L, codigo: 0, efecto: sim ? null : () => {
      Object.assign(est.repo, { porSubir: 0, pruebas: 'ok', enLinea: est.repo.corto, paginaAlDia: true });
      Object.assign(est.api, { version: '15', alDia: true });
      HISTORIAL.unshift({ fecha: new Date().toISOString(), accion: 'publicar', commit: est.repo.commit, versionAnterior: '14', versionNueva: '15' });
    } };
  }
  if (args[0] === 'alta') {
    const nombre = (args.find((a) => a.startsWith('--nombre=')) || '').slice(9);
    add(300, '» Comprobaciones'); add(400, '  ✔ nombre válido: ' + PAGINAS + nombre + '/'); add(500, '  ✔ sin cambios pendientes y al día con GitHub'); add(1200, '  ✔ npm run test en verde');
    add(300, '» BoletaAPI');
    if (sim) {
      add(300, '  Haga esto (el panel no ve ni guarda el ID ni la clave):');
      add(100, '   1. Comparta el libro de la empresa con perezrifas8 como Lector.');
      add(100, '   2. BoletaAPI → Configuración del proyecto → Propiedades de la secuencia de comandos → Añadir:');
      add(100, '      nombre CLIENTE_' + nombre + '   valor  ID_DEL_LIBRO|SECRET_KEY_DE_ESE_LIBRO');
      add(100, '◆ ajustes: https://script.google.com/home');
      add(100, '◆ propiedad: CLIENTE_' + nombre);
      add(400, '  … Falta la propiedad CLIENTE_<nombre> en BoletaAPI (o está mal escrita).');
      add(4000, '  … La propiedad existe, pero BoletaAPI no puede abrir el libro (compártalo con perezrifas8).');
    }
    add(sim ? 3000 : 600, '  ✔ BoletaAPI lee el libro: «EMPRESA DE MUESTRA» (tema neon)');
    add(100, '◆ negocio: EMPRESA DE MUESTRA');
    add(300, '» GitHub');
    if (sim) { add(300, '  [ensayo] se añadiría «' + nombre + '» a clientes.txt, commit «Alta de empresa ' + nombre + '», push y espera de pruebas'); add(200, '» Listo'); add(200, '✔ Ensayo correcto. Confirme que «EMPRESA DE MUESTRA» es la empresa y publique.'); return { lineas: L, codigo: 0 }; }
    add(500, '  ✔ clientes.txt: «' + nombre + '» añadida (commit)'); add(700, '  ✔ subido a GitHub'); add(3000, '  ✔ pruebas de GitHub en verde y página publicada'); add(800, '  ✔ página en línea');
    add(200, '» Listo'); add(200, '✔ «' + nombre + '» dada de alta: ' + PAGINAS + nombre + '/'); add(100, '◆ appsheet: ' + PAGINAS + nombre + '/');
    return { lineas: L, codigo: 0, efecto: () => {
      if (!est.empresas[nombre]) { est.clientes.push(nombre); est.empresas[nombre] = { estado: 'lista', negocio: 'EMPRESA DE MUESTRA', tema: 'neon', pagina: true }; }
      HISTORIAL.unshift({ fecha: new Date().toISOString(), accion: 'alta', empresa: nombre, commit: 'demo0000' });
    } };
  }
  if (args[0] === 'revertir') {
    const v = (args.find((a) => a.startsWith('--version=')) || '').slice(10);
    add(300, '» Comprobaciones'); add(800, '  ✔ BoletaAPI está en v' + est.api.version); add(300, '» BoletaAPI');
    add(1200, sim ? '  [ensayo] la implementación de API_URL pasaría de v' + est.api.version + ' a v' + v + ' (todas las empresas)' : '  ✔ hecho'); add(200, '» Listo');
    add(200, sim ? '✔ Ensayo correcto.' : '✔ BoletaAPI v' + est.api.version + ' → v' + v + ' (misma URL). La página no cambia.');
    return { lineas: L, codigo: 0, efecto: sim ? null : () => {
      HISTORIAL.unshift({ fecha: new Date().toISOString(), accion: 'revertir', versionAnterior: est.api.version, versionNueva: v });
      Object.assign(est.api, { version: v, alDia: false });
    } };
  }
  add(300, '» Listo'); add(500, '✔ Hecho (muestra).');
  return { lineas: L, codigo: 0 };
}
