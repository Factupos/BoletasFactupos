#!/usr/bin/env node
/*
 * Publicación de BoletasDG: una sola página (GitHub Pages) y una sola BoletaAPI para todas las empresas.
 * La usan PANEL-FACTUPOS.cmd (tools/panel/) y ALTA-EMPRESA.cmd (menú). Guía: docs/PANEL.md
 *
 *   node tools/desplegar.js estado                     página, BoletaAPI y cada empresa (solo lectura)
 *   node tools/desplegar.js publicar [--simular] [--reemplazar-archivos]
 *                                                      «Actualizar todas»: GitHub (push + pruebas + página) y BoletaAPI
 *                                                      en su MISMA implementación (la URL no cambia)
 *   node tools/desplegar.js alta --nombre=X [--simular] [--negocio="NOMBRE"] [--esperar=600]
 *                                                      espera a que BoletaAPI reconozca CLIENTE_X (la escribe usted)
 *                                                      y añade X a clientes.txt (commit + push + pruebas)
 *   node tools/desplegar.js revertir --version=N [--simular]   BoletaAPI a la versión N (misma URL, todas las empresas)
 *   node tools/desplegar.js configurar                 una vez: localiza BoletaAPI con clasp (perfil «boletas»)
 *   node tools/desplegar.js traer                      git pull --ff-only (cambios hechos en la web de GitHub)
 *   node tools/desplegar.js menu                       asistente de consola (ALTA-EMPRESA.cmd)
 *
 * Nunca pide, guarda ni muestra el ID de un libro ni una clave: esos solo están en Propiedades del script.
 * Se detiene en el primer problema; repetir sigue desde donde quedó.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lib.js';

export class Falla extends Error {}
const falla = (m) => { throw new Falla(m); };
const fase = (ent, nombre) => ent.log('» ' + nombre);
const ok = (ent, m) => ent.log('  ✔ ' + m);
const aviso = (ent, m) => ent.log('  ⚠ ' + m);
const ESPERA_PRUEBAS_MS = 20 * 60000, ESPERA_PAGINA_MS = 6 * 60000;

// ---------- Estado (solo lectura) ----------
export async function estadoRepo(ent) {
  const conRed = ent.traerOrigen();
  const commit = ent.commit();
  const out = { commit, corto: commit.slice(0, 8), mensaje: ent.mensaje(), cambios: ent.cambios(), conRed,
    porTraer: conRed ? ent.porTraer() : 0, porSubir: conRed ? ent.porSubir() : 0, paginas: ent.paginas() };
  const runs = ent.runs(commit);
  const r = runs && runs[0];
  out.pruebas = runs === null ? 'sin-datos' : !r ? (out.porSubir ? 'sin-subir' : 'sin-datos') :
    r.status !== 'completed' ? 'en-curso' : r.conclusion === 'success' ? 'ok' : 'fallo';
  try {
    const sw = await ent.traer(out.paginas + 'sw.js?v=' + Date.now(), 20000);
    out.enLinea = sw.status === 200 ? L.versionSw(sw.texto) : '';
  } catch (e) { out.enLinea = ''; }
  out.paginaAlDia = out.enLinea === out.corto;
  return out;
}

/** ¿Se puede publicar BoletaAPI desde aquí? Configuración local + implementación de API_URL + cuenta correcta. */
export function listoApi(ent) {
  const c = ent.config();
  const deploymentId = L.deploymentIdDe(ent.apiUrl());
  if (!deploymentId) return { ok: false, motivo: 'site/assets/config.js no tiene una API_URL de Apps Script válida.' };
  if (!c || !c.scriptId) return { ok: false, motivo: 'BoletaAPI aún no está conectada a este equipo: ejecute «Conectar BoletaAPI» (node tools/desplegar.js configurar).' };
  if (c.deploymentId !== deploymentId) return { ok: false, motivo: 'La implementación guardada no es la de API_URL (site/assets/config.js): ejecute «Conectar BoletaAPI» otra vez.' };
  const cuenta = ent.cuentaClasp(c.perfil);
  if (!cuenta) return { ok: false, motivo: 'clasp no tiene sesión con el perfil «' + c.perfil + '»: clasp login --user ' + c.perfil + ' (con ' + L.CUENTA_API + ').' };
  if (L.huella(cuenta) !== c.huellaCuenta) return { ok: false, motivo: 'La cuenta de clasp no es la dueña de BoletaAPI (' + L.CUENTA_API + '): no se toca nada.' };
  return { ok: true, c };
}

/** Revisión de solo lectura: versión publicada, código publicado, editor y lo que cambiaría. */
export function revisarApi(ent, c) {
  const impl = L.versionImplementacion(ent.implementaciones(c), c.deploymentId);
  if (!impl) falla('No se encontró en BoletaAPI la implementación de API_URL. No se toca nada.');
  if (!/^\d+$/.test(impl.version)) falla('La implementación de API_URL apunta a @' + impl.version + ' (no a una versión): corríjalo en «Gestionar implementaciones».');
  const dist = ent.dist();
  const publicado = ent.descargar(c, impl.version);
  const editor = ent.descargar(c, '');
  return {
    version: impl.version,
    alDia: L.mismoCodigo(publicado, dist),
    editorCambiado: !L.mismoCodigo(editor, publicado) && !L.mismoCodigo(editor, dist),
    reemplazados: L.archivosReemplazados(editor),
    permisos: L.permisosCambiados(publicado, dist)
  };
}

export async function estadoApi(ent) {
  const l = listoApi(ent);
  if (!l.ok) return { conectada: false, motivo: l.motivo };
  try {
    const r = revisarApi(ent, l.c);
    return { conectada: true, version: r.version, alDia: r.alDia, editorCambiado: r.editorCambiado, permisos: r.permisos,
      ajustes: 'https://script.google.com/home/projects/' + l.c.scriptId + '/settings' };
  } catch (e) { return { conectada: false, motivo: e.message }; }
}

export async function estadoEmpresa(ent, nombre, paginas) {
  const url = (paginas || ent.paginas()) + nombre + '/';
  const [api, pagina] = await Promise.all([ent.sonda(nombre), paginaEnLinea(ent, url, nombre)]);
  return { nombre, url, appsheet: url, pagina, api };
}
async function paginaEnLinea(ent, url, nombre) {
  try {
    const r = await ent.traer(url + '?v=' + Date.now(), 20000);
    return r.status === 200 && r.texto.includes('<meta name="bdg-client" content="' + nombre + '">');
  } catch (e) { return false; }
}

// ---------- Pasos comunes ----------
function comprobarArbol(ent) {
  const c = ent.cambios();
  if (c.length) falla('Hay cambios sin guardar (commit) en: ' + c.slice(0, 6).join(', ') + (c.length > 6 ? '…' : '') + '. Se publica siempre un commit.');
  if (!ent.traerOrigen()) falla('No se pudo consultar GitHub (¿sin internet?).');
  const atras = ent.porTraer();
  if (atras) falla('GitHub tiene ' + atras + ' cambio(s) que este equipo no tiene (por ejemplo, clientes.txt editado en la web): use «Traer cambios».');
  ok(ent, 'sin cambios pendientes y al día con GitHub');
}
function pruebasLocales(ent, tambienCheck) {
  for (const s of tambienCheck ? ['test', 'check'] : ['test']) {
    const r = ent.npm(s);
    if (!r.ok) { ent.log(r.salida); falla('npm run ' + s + ' falló: no se publica nada.'); }
    ok(ent, 'npm run ' + s + ' en verde');
  }
}
async function esperarPruebas(ent, commit) {
  const fin = Date.now() + ESPERA_PRUEBAS_MS;
  let dicho = '';
  for (;;) {
    const runs = ent.runs(commit);
    if (runs === null) falla('No se pudo consultar GitHub Actions (gh). Revise «gh auth status».');
    const r = runs[0];
    if (r && r.status === 'completed') {
      if (r.conclusion === 'success') { ok(ent, 'pruebas de GitHub en verde y página publicada (' + commit.slice(0, 8) + ')'); return; }
      if (r.conclusion === 'cancelled') falla('GitHub canceló esta publicación (otra más nueva la reemplazó). Repita «Actualizar todas».');
      falla('Las pruebas de GitHub fallaron (' + r.conclusion + '): ' + (r.url || '') + '. BoletaAPI no se tocó.');
    }
    const estado = r ? 'en curso' : 'esperando a que empiecen';
    if (estado !== dicho) { ent.log('  … pruebas de GitHub ' + estado + ' (2 a 4 minutos)'); dicho = estado; }
    if (Date.now() > fin) falla('Las pruebas de GitHub tardan demasiado. Repita más tarde: sigue desde aquí.');
    await ent.esperar(15000);
  }
}
async function esperarPagina(ent, commit) {
  const url = ent.paginas() + 'sw.js';
  const fin = Date.now() + ESPERA_PAGINA_MS;
  for (;;) {
    try {
      const r = await ent.traer(url + '?v=' + Date.now(), 20000);
      if (r.status === 200 && L.versionSw(r.texto) === commit.slice(0, 8)) { ok(ent, 'la página en línea es ' + commit.slice(0, 8)); return; }
    } catch (e) { /* reintenta */ }
    if (Date.now() > fin) falla('GitHub dice que publicó, pero la página aún no muestra ' + commit.slice(0, 8) + '. Revise en unos minutos.');
    await ent.esperar(10000);
  }
}

// ---------- Actualizar todas ----------
export async function publicar(ent, op) {
  const simular = !!(op && op.simular), reemplazar = !!(op && op.reemplazar);
  if (simular) ent.log('ENSAYO: se revisa todo de verdad, pero no se sube ni se publica nada.');
  fase(ent, 'Comprobaciones');
  comprobarArbol(ent);
  pruebasLocales(ent, true);
  const api = listoApi(ent);
  let rev = null;
  if (!api.ok) aviso(ent, 'BoletaAPI no se actualizará: ' + api.motivo);
  else {
    ok(ent, 'cuenta de clasp = ' + L.CUENTA_API);
    rev = revisarApi(ent, api.c);
    if (rev.editorCambiado) falla('El editor de BoletaAPI tiene cambios que no están publicados ni en apps-script/dist. Revíselos (o descártelos) antes de seguir.');
    if (rev.alDia) ok(ent, 'BoletaAPI v' + rev.version + ' ya tiene este código');
    else {
      if (rev.permisos) falla('El código nuevo pide permisos distintos (appsscript.json). Google exige autorizarlos a mano: pegue apps-script/dist en el editor, ejecute bdgVerificarInstalacion → Permitir, y luego «Nueva versión» en la misma implementación.');
      if (rev.reemplazados.length) {
        const m = 'el editor tiene ' + rev.reemplazados.join(', ') + ': al publicar se reemplaza por BoletaAPI.gs + appsscript.json (mismo código, otro nombre de archivo)';
        if (!reemplazar) { if (simular) aviso(ent, m + '. Hay que confirmarlo al publicar.'); else falla(m + '. Confírmelo (--reemplazar-archivos) y repita.'); }
        else ok(ent, m);
      }
      ok(ent, 'BoletaAPI v' + rev.version + ' se actualizará en la misma URL');
    }
  }

  fase(ent, 'GitHub');
  const commit = ent.commit();
  const n = ent.porSubir();
  if (simular) {
    ent.log(n ? '  [ensayo] se subirían ' + n + ' commit(s) y se esperarían sus pruebas' : '  [ensayo] no hay nada que subir');
  } else {
    if (n) { ent.push(); ok(ent, n + ' commit(s) subidos a GitHub'); } else ok(ent, 'GitHub ya tiene ' + commit.slice(0, 8));
    await esperarPruebas(ent, commit);
    await esperarPagina(ent, commit);
  }

  fase(ent, 'BoletaAPI');
  let versionNueva = '';
  if (!rev) aviso(ent, 'sin actualizar (ver arriba)');
  else if (rev.alDia) ok(ent, 'sin cambios: v' + rev.version);
  else if (simular) ent.log('  [ensayo] clasp push + nueva versión en la implementación de API_URL (ahora v' + rev.version + ')');
  else {
    ent.subir(api.c);
    const dep = ent.implementar(api.c, 'BoletasDG ' + commit.slice(0, 8) + ' ' + ent.ahora().toISOString().slice(0, 10), '');
    versionNueva = L.versionConfirmada(dep);
    ent.anotar({ accion: 'publicar', commit, versionAnterior: rev.version, versionNueva: versionNueva || '?' });
    if (!versionNueva) falla('clasp no confirmó la versión nueva. Revise con «estado» antes de seguir.');
    ok(ent, 'BoletaAPI v' + rev.version + ' → v' + versionNueva + ' (misma URL)');
  }
  if (!simular && (!rev || rev.alDia)) ent.anotar({ accion: 'publicar', commit, versionAnterior: rev ? rev.version : '', versionNueva: rev ? rev.version : '' });

  fase(ent, 'Empresas');
  const lista = L.parseClients(ent.leerClientes());
  const paginas = ent.paginas();
  const estados = await Promise.all(lista.map((n2) => estadoEmpresa(ent, n2, paginas)));
  let mal = 0;
  for (const e of estados) {
    const bien = e.api.estado === 'lista' || e.api.estado === 'pausada';
    if (!bien || !e.pagina) mal++;
    ent.log('  ' + (bien && e.pagina ? '✔' : '⚠') + ' ' + e.nombre + ': ' + (e.api.negocio ? '«' + e.api.negocio + '» · ' : '') + e.api.texto + (e.pagina ? '' : ' · página sin publicar'));
  }

  fase(ent, 'Listo');
  if (simular) ent.log('✔ Ensayo correcto: ya se puede publicar de verdad.');
  else ent.log('✔ Publicado ' + commit.slice(0, 8) + (versionNueva ? ' · BoletaAPI v' + versionNueva + ' (volver atrás: v' + rev.version + ')' : '') + (mal ? ' · ' + mal + ' empresa(s) con aviso' : ''));
  return { commit, versionAnterior: rev && rev.version, versionNueva };
}

// ---------- Alta de una empresa ----------
export async function alta(ent, op) {
  const simular = !!op.simular;
  const paginas = ent.paginas();
  if (simular) ent.log('ENSAYO: se revisa todo de verdad, pero no se cambia clientes.txt ni se sube nada.');
  fase(ent, 'Comprobaciones');
  const lista = L.parseClients(ent.leerClientes());
  const v = L.validarNombre(op.nombre, lista, paginas);
  if (v.existe) {
    ok(ent, '«' + v.nombre + '» ya está en clientes.txt');
    if (!simular && ent.traerOrigen() && ent.porSubir() && ent.tocados('@{u}').every((f) => f === 'clientes.txt')) {
      ent.push(); ok(ent, 'alta subida a GitHub'); await esperarPruebas(ent, ent.commit());
    }
    const e = await estadoEmpresa(ent, v.nombre, paginas);
    ent.log('  ' + e.api.texto + (e.api.negocio ? ' («' + e.api.negocio + '»)' : '') + ' · página ' + (e.pagina ? 'en línea' : 'sin publicar'));
    ent.log('◆ appsheet: ' + e.url);
    return { nombre: v.nombre, yaEstaba: true };
  }
  if (!v.ok) falla(v.msg);
  ok(ent, 'nombre válido: ' + v.url);
  comprobarArbol(ent);
  // Commits sin subir: se suben con el alta, salvo que cambien la API (eso es «Actualizar todas», que también publica BoletaAPI).
  if (ent.porSubir() && ent.tocados('@{u}').some((f) => /^apps-script\//.test(f))) falla('Este equipo tiene cambios de BoletaAPI sin publicar: use primero «Actualizar todas».');
  pruebasLocales(ent, false);

  fase(ent, 'BoletaAPI');
  let s = await ent.sonda(v.nombre);
  if (s.estado !== 'lista' && s.estado !== 'pausada') {
    const c = ent.config();
    ent.log('  Falta un paso suyo: en BoletaAPI añada la propiedad ' + v.propiedad + ' con el valor ID_DEL_LIBRO|CLAVE y pulse «Guardar».');
    ent.log('  En cuanto la guarde, esto sigue solo.');
    if (c && c.scriptId) ent.log('◆ ajustes: https://script.google.com/home/projects/' + c.scriptId + '/settings');
    ent.log('◆ propiedad: ' + v.propiedad);
    const limite = Date.now() + 1000 * (op.esperar === undefined ? 600 : Number(op.esperar));
    let ultimo = '';
    while (s.estado !== 'lista' && s.estado !== 'pausada') {
      if (s.estado !== ultimo) {
        ent.log(s.estado === 'sin-libro' ? '  … la propiedad ya está, pero BoletaAPI no puede abrir el libro: compártalo con ' + L.CUENTA_API + '@gmail.com (Lector).'
          : s.estado === 'sin-propiedad' ? '  … esperando ' + v.propiedad + ' con un valor válido: ID_DEL_LIBRO|CLAVE, sin espacios ni la dirección completa (se revisa cada 10 s)' : '  … ' + s.texto);
        ultimo = s.estado;
      }
      if (Date.now() >= limite) falla('BoletaAPI aún no reconoce «' + v.nombre + '». Cuando termine los pasos, repita: sigue desde aquí.');
      await ent.esperar(10000);
      s = await ent.sonda(v.nombre);
    }
  }
  ok(ent, 'BoletaAPI ya lee el libro de «' + s.negocio + '»' + (s.tema ? ' (tema ' + s.tema + ')' : '') + (s.estado === 'pausada' ? ' · está pausada (AQ2)' : ''));
  ent.log('◆ negocio: ' + s.negocio);
  if (!simular && op.negocio !== undefined && op.negocio !== s.negocio) falla('El libro ya no es el del ensayo («' + op.negocio + '» → «' + s.negocio + '»). Repita el ensayo.');

  fase(ent, 'GitHub');
  const nuevo = L.agregarCliente(ent.leerClientes(), v.nombre);
  if (simular) {
    ent.log('  [ensayo] se añadiría «' + v.nombre + '» a clientes.txt, commit «Alta de empresa ' + v.nombre + '», push y espera de pruebas');
    fase(ent, 'Listo');
    ent.log('✔ Ensayo correcto. Confirme que «' + s.negocio + '» es la empresa y publique.');
    return { nombre: v.nombre, negocio: s.negocio };
  }
  const antes = ent.leerClientes();
  ent.escribirClientes(nuevo);
  try { ent.commitClientes('Alta de empresa ' + v.nombre); } catch (e) { ent.escribirClientes(antes); falla('No se pudo hacer el commit de clientes.txt: ' + e.message); }
  ok(ent, 'clientes.txt: «' + v.nombre + '» añadida (commit)');
  ent.push();
  ok(ent, 'subido a GitHub');
  const commit = ent.commit();
  await esperarPruebas(ent, commit);
  if (!(await paginaEnLinea(ent, v.url, v.nombre))) {
    await ent.esperar(30000);
    if (await paginaEnLinea(ent, v.url, v.nombre)) ok(ent, 'página en línea'); else aviso(ent, 'GitHub publicó, pero la página aún no responde: revise en unos minutos.');
  } else ok(ent, 'página en línea');
  ent.anotar({ accion: 'alta', empresa: v.nombre, commit });

  fase(ent, 'Listo');
  ent.log('✔ «' + v.nombre + '» dada de alta: ' + v.url);
  ent.log('  Falta: en el AppSheet de la empresa, Notificaciones[Script_Boleta] = ' + v.url);
  ent.log('◆ appsheet: ' + v.url);
  return { nombre: v.nombre, negocio: s.negocio, commit };
}

// ---------- Volver atrás (solo BoletaAPI) ----------
export function revertir(ent, op) {
  const version = String(op.version || '');
  if (!/^\d+$/.test(version)) falla('Indique la versión: revertir --version=N');
  fase(ent, 'Comprobaciones');
  const api = listoApi(ent);
  if (!api.ok) falla(api.motivo);
  const impl = L.versionImplementacion(ent.implementaciones(api.c), api.c.deploymentId);
  if (!impl) falla('No se encontró la implementación de API_URL.');
  if (impl.version === version) { ok(ent, 'BoletaAPI ya está en v' + version); return { version }; }
  ok(ent, 'BoletaAPI está en v' + impl.version);
  fase(ent, 'BoletaAPI');
  if (op.simular) { ent.log('  [ensayo] la implementación de API_URL pasaría de v' + impl.version + ' a v' + version + ' (todas las empresas)'); fase(ent, 'Listo'); ent.log('✔ Ensayo correcto.'); return { version }; }
  const out = ent.implementar(api.c, 'Reversión a v' + version, version);
  const confirmada = L.versionConfirmada(out);
  ent.anotar({ accion: 'revertir', versionAnterior: impl.version, versionNueva: confirmada || '?' });
  if (confirmada !== version) falla('clasp no confirmó v' + version + '. Revise con «estado».');
  fase(ent, 'Listo');
  ent.log('✔ BoletaAPI v' + impl.version + ' → v' + version + ' (misma URL). La página no cambia.');
  return { version };
}

// ---------- Conectar BoletaAPI (una vez) ----------
export function configurar(ent) {
  fase(ent, 'Comprobaciones');
  const perfil = L.PERFIL_CLASP;
  const deploymentId = L.deploymentIdDe(ent.apiUrl());
  if (!deploymentId) falla('site/assets/config.js no tiene una API_URL de Apps Script válida.');
  const cuenta = ent.cuentaClasp(perfil);
  if (!cuenta) falla('Primero, una sola vez: 1) active la API de Apps Script en https://script.google.com/home/usersettings con ' + L.CUENTA_API + '; 2) en una terminal: clasp login --user ' + perfil);
  if (!L.esCuentaApi(cuenta)) falla('La sesión de clasp «' + perfil + '» no es de ' + L.CUENTA_API + '. Repita: clasp login --user ' + perfil);
  ok(ent, 'clasp «' + perfil + '» = ' + L.CUENTA_API);
  fase(ent, 'BoletaAPI');
  const ids = [];
  for (const l of ent.listarProyectos(perfil).split('\n')) {
    const m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(l);
    if (m) ids.push({ id: m[1], boleta: /boleta/i.test(l) });
  }
  ids.sort((a, b) => Number(b.boleta) - Number(a.boleta));
  const hallado = ids.slice(0, 40).find((p) => { try { return !!L.versionImplementacion(ent.implementacionesDe(p.id, perfil), deploymentId); } catch (e) { return false; } });
  if (!hallado) falla('Ningún proyecto de ' + L.CUENTA_API + ' tiene la implementación de API_URL.');
  ent.guardarConfig({ perfil, scriptId: hallado.id, deploymentId, huellaCuenta: L.huella(cuenta) });
  fase(ent, 'Listo');
  ent.log('✔ BoletaAPI conectada (configuración en _produccion/, fuera de Git).');
}

export function traerCambios(ent) {
  fase(ent, 'GitHub');
  if (ent.cambios().length) falla('Hay cambios sin guardar: no se traen cambios encima.');
  ent.pull();
  ok(ent, 'al día con GitHub: ' + ent.commit().slice(0, 8) + ' ' + ent.mensaje());
  fase(ent, 'Listo');
}

// ---------- Consola ----------
async function estadoConsola(ent) {
  const r = await estadoRepo(ent);
  ent.log('Código: ' + r.corto + ' ' + r.mensaje + (r.cambios.length ? ' · ' + r.cambios.length + ' cambio(s) sin guardar' : '') +
    (r.porSubir ? ' · ' + r.porSubir + ' por subir' : '') + (r.porTraer ? ' · ' + r.porTraer + ' en GitHub por traer' : ''));
  ent.log('Página: ' + (r.enLinea || '¿?') + (r.paginaAlDia ? ' (al día)' : ' (distinta de la local)') + ' · pruebas: ' + r.pruebas);
  const a = await estadoApi(ent);
  ent.log('BoletaAPI: ' + (a.conectada ? 'v' + a.version + (a.alDia ? ' (al día)' : ' (actualización disponible)') + (a.editorCambiado ? ' ⚠ editor con cambios' : '') : a.motivo));
  for (const n of L.parseClients(ent.leerClientes())) {
    const e = await estadoEmpresa(ent, n, r.paginas);
    ent.log('  ' + n.padEnd(20) + (e.api.negocio ? '«' + e.api.negocio + '» ' : '') + e.api.estado + ' · página ' + (e.pagina ? 'en línea' : 'sin publicar'));
  }
}

async function menu(ent) {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const si = async (q) => /^s/i.test((await rl.question(q + ' (s/N) ')).trim());
  try {
    ent.log('\nBOLETAS · alta de empresa y actualización (lo mismo, en ventana: PANEL-FACTUPOS.cmd)\n');
    ent.log('  1. Actualizar TODAS las empresas (página + BoletaAPI)');
    ent.log('  2. Dar de alta una empresa');
    ent.log('  3. Ver el estado');
    ent.log('  4. Volver atrás BoletaAPI a una versión anterior');
    ent.log('  5. Conectar BoletaAPI a este equipo (una vez)\n');
    const o = (await rl.question('Elija 1-5: ')).trim();
    if (o === '1') {
      await publicar(ent, { simular: true });
      if (!(await si('\n¿Publicar de verdad?'))) return;
      await publicar(ent, { reemplazar: await reemplazoAceptado(ent, si) });
    } else if (o === '2') {
      const nombre = (await rl.question('Nombre (minúsculas, números y guiones), p. ej. toyoclasicos2: ')).trim();
      if (!(await si('¿Dar de alta «' + nombre + '»?'))) return;
      await alta(ent, { nombre });
    } else if (o === '3') await estadoConsola(ent);
    else if (o === '4') {
      const version = (await rl.question('Versión a la que volver (número): ')).trim();
      revertir(ent, { version, simular: true });
      if (await si('¿Volver de verdad?')) revertir(ent, { version });
    } else if (o === '5') configurar(ent);
  } finally { rl.close(); }
}
async function reemplazoAceptado(ent, si) {
  const api = listoApi(ent);
  if (!api.ok) return false;
  const r = revisarApi(ent, api.c);
  return !r.alDia && r.reemplazados.length ? si('El editor tiene ' + r.reemplazados.join(', ') + ': ¿reemplazarlo por BoletaAPI.gs?') : false;
}

async function main(argv) {
  const opt = (k) => { const a = argv.find((x) => x.startsWith('--' + k + '=')); return a === undefined ? undefined : a.slice(k.length + 3); };
  const ent = L.entornoReal();
  const cmd = argv[0] || 'menu';
  if (cmd === 'estado') return estadoConsola(ent);
  if (cmd === 'publicar') return publicar(ent, { simular: argv.includes('--simular'), reemplazar: argv.includes('--reemplazar-archivos') });
  if (cmd === 'alta') return alta(ent, { nombre: opt('nombre') || '', negocio: opt('negocio'), simular: argv.includes('--simular'), esperar: opt('esperar') });
  if (cmd === 'revertir') return revertir(ent, { version: opt('version'), simular: argv.includes('--simular') });
  if (cmd === 'configurar') return configurar(ent);
  if (cmd === 'traer') return traerCambios(ent);
  if (cmd === 'menu') return menu(ent);
  falla('Comando desconocido: ' + cmd + ' (ver la cabecera de tools/desplegar.js)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error('⛔ ' + (e instanceof Falla ? e.message : (e && e.message) || e));
    process.exitCode = 1;
  });
}
