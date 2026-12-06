'use strict';
/* Interfaz del centro de control. Todo lo que llega del servidor se pinta con textContent (nunca como HTML). */
(() => {
  const clave = new URLSearchParams(location.hash.slice(1)).get('k') || '';
  const $ = (id) => document.getElementById(id);
  function el(tag, props, ...hijos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'texto') e.textContent = v;
      else if (k === 'clase') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h instanceof Node ? h : document.createTextNode(String(h)));
    return e;
  }
  async function api(ruta, cuerpo) {
    const r = await fetch(ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'x-bdg-clave': clave, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: 'no-store' });
    let j = {}; try { j = await r.json(); } catch (e) { /* vacío */ }
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j;
  }
  function aviso(m) { const a = $('aviso'); a.textContent = m; a.hidden = false; clearTimeout(aviso.t); aviso.t = setTimeout(() => { a.hidden = true; }, 2600); }
  async function copiar(txt) { try { await navigator.clipboard.writeText(txt); aviso('Copiado: ' + txt); } catch (e) { aviso('No se pudo copiar'); } }
  const fecha = (iso) => { try { return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };

  const S = { demo: false, nombres: [], repo: null, api: null, empresas: {}, trabajo: null, fuente: null };

  // ---------- Mantener presionado (1,3 s) ----------
  function botonMantener(texto, accion) {
    const relleno = el('span', { clase: 'relleno' });
    const b = el('button', { clase: 'mantener', type: 'button', title: 'Mantenga presionado 1,3 s' }, relleno, el('span', { texto }));
    let t = null;
    const soltar = () => { clearTimeout(t); t = null; b.classList.remove('presionado'); };
    const presionar = (ev) => {
      if (b.disabled || t) return;
      if (ev && ev.type === 'keydown' && ev.repeat) return;
      b.classList.add('presionado');
      t = setTimeout(() => { soltar(); b.disabled = true; accion(); }, 1300);
    };
    b.addEventListener('pointerdown', presionar);
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((e) => b.addEventListener(e, soltar));
    b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); presionar(e); } });
    b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') soltar(); });
    b.addEventListener('click', (e) => e.preventDefault());
    return b;
  }

  // ---------- Estado ----------
  function tarjeta(id, valor, clase, detalle) {
    const t = $(id);
    const v = t.querySelector('.valor'); v.textContent = valor; v.className = 'valor ' + (clase || '');
    t.querySelector('.detalle').textContent = detalle || '';
  }
  function pintarRepo() {
    const r = S.repo;
    if (!r) return;
    if (r.error) { tarjeta('t-codigo', 'Sin datos', 'mal', r.error); return; }
    const pend = [];
    if (r.cambios.length) pend.push(r.cambios.length + ' cambio(s) sin guardar');
    if (r.porSubir) pend.push(r.porSubir + ' commit(s) por subir');
    if (r.porTraer) pend.push(r.porTraer + ' en GitHub por traer');
    if (!r.conRed) pend.push('sin conexión con GitHub');
    tarjeta('t-codigo', r.corto + ' · ' + r.mensaje, pend.length ? 'av' : 'ok', pend.length ? pend.join(' · ') : 'Todo guardado y en GitHub.');
    const pr = { ok: 'pruebas en verde', fallo: 'pruebas FALLARON', 'en-curso': 'pruebas en curso', 'sin-subir': 'aún no está en GitHub', 'sin-datos': 'pruebas: sin datos' }[r.pruebas] || '';
    tarjeta('t-pagina', r.enLinea ? 'En línea: ' + r.enLinea : 'Sin respuesta', r.paginaAlDia ? 'ok' : 'av',
      (r.paginaAlDia ? 'Al día con el código. ' : 'Distinta del código de este equipo. ') + pr);
    $('b-traer').hidden = !r.porTraer;
    bloqueo();
  }
  function pintarApi() {
    const a = S.api;
    if (!a) return;
    $('b-conectar').hidden = !!a.conectada || !!a.error;
    if (a.error) return tarjeta('t-api', 'Sin datos', 'mal', a.error);
    if (!a.conectada) return tarjeta('t-api', 'Sin conexión desde aquí', 'av', a.motivo + ' «Actualizar todas» solo hará la parte de GitHub.');
    const extra = [];
    if (a.editorCambiado) extra.push('⚠ el editor tiene cambios sin publicar');
    if (a.permisos && !a.alDia) extra.push('⚠ el código nuevo pide permisos nuevos (autorización manual)');
    tarjeta('t-api', 'v' + a.version + (a.alDia ? ' · al día' : ' · actualización disponible'), a.editorCambiado ? 'mal' : a.alDia ? 'ok' : 'av',
      extra.length ? extra.join(' · ') : 'Misma URL para todas las empresas.');
  }
  function bloqueo() {
    const r = S.repo, corriendo = S.trabajo && S.trabajo.estado === 'corriendo';
    let m = '';
    if (corriendo) m = 'Hay un trabajo en curso: espere a que termine.';
    else if (r && !r.error && r.cambios.length) m = 'Hay cambios sin guardar (' + r.cambios.slice(0, 4).join(', ') + '): haga commit antes de publicar.';
    else if (r && r.porTraer) m = 'GitHub tiene cambios que este equipo no tiene: pulse «Traer cambios».';
    $('bloqueo').textContent = m; $('bloqueo').hidden = !m;
    const no = !!m;
    ['b-todas', 'b-alta'].forEach((id) => { $(id).disabled = no; });
    ['b-traer', 'b-conectar'].forEach((id) => { $(id).disabled = !!corriendo; });
  }
  const API_TXT = { lista: ['Lista', 'ok'], pausada: ['Pausada (AQ2)', 'av'], 'sin-propiedad': ['Falta CLIENTE_', 'mal'], 'sin-libro': ['No abre el libro', 'mal'], 'sin-respuesta': ['Sin respuesta', 'av'] };
  function pintarEmpresa(nombre) {
    const viejo = document.querySelector('[data-empresa="' + CSS.escape(nombre) + '"]');
    const e = S.empresas[nombre];
    let card;
    if (!e) {
      card = el('article', { clase: 'empresa', 'data-empresa': nombre }, el('h3', {}, el('span', { texto: nombre }), el('span', { clase: 'insignia', texto: 'consultando…' })));
    } else if (e.error) {
      card = el('article', { clase: 'empresa mal', 'data-empresa': nombre }, el('h3', {}, el('span', { texto: nombre })), el('p', { clase: 'negocio', texto: e.error }));
    } else {
      const [txt, cl] = API_TXT[e.api.estado] || ['¿?', 'av'];
      const global = cl === 'ok' && e.pagina ? 'ok' : cl === 'mal' ? 'mal' : 'av';
      card = el('article', { clase: 'empresa ' + global, 'data-empresa': nombre },
        el('h3', {}, el('span', { texto: nombre }), el('span', { clase: 'insignia ' + cl, texto: txt })),
        el('p', { clase: 'negocio', texto: e.api.negocio ? e.api.negocio + (e.api.tema ? ' · tema ' + e.api.tema : '') : e.api.texto }),
        el('dl', {},
          el('dt', { texto: 'Página' }), el('dd', { texto: e.pagina ? 'en línea' : 'sin publicar' }),
          el('dt', { texto: 'API' }), el('dd', { texto: e.api.texto }),
          el('dt', { texto: 'AppSheet' }), el('dd', { texto: e.appsheet })),
        el('div', { clase: 'botones' },
          el('button', { type: 'button', texto: 'Copiar URL para AppSheet', onclick: () => copiar(e.appsheet) }),
          el('a', { href: e.url, target: '_blank', rel: 'noopener noreferrer', texto: 'Abrir' }),
          el('button', { type: 'button', texto: 'Comprobar', onclick: () => cargarEmpresa(nombre, true) })));
    }
    if (viejo) viejo.replaceWith(card); else $('empresas').append(card);
  }
  async function cargarEmpresa(nombre, fresco) {
    delete S.empresas[nombre]; pintarEmpresa(nombre);
    try { S.empresas[nombre] = await api('/api/empresa?nombre=' + encodeURIComponent(nombre) + (fresco ? '&fresco=1' : '')); }
    catch (e) { S.empresas[nombre] = { error: e.message }; }
    pintarEmpresa(nombre);
  }
  async function cargar(fresco) {
    const q = fresco ? '?fresco=1' : '';
    try {
      const ini = await api('/api/inicio');
      S.demo = ini.demo; $('demo').hidden = !ini.demo;
      if (ini.demo) document.title = 'MODO PRÁCTICA · ' + document.title.replace(/^MODO PRÁCTICA · /, '');
      S.nombres = ini.empresas; $('n-empresas').textContent = '(' + ini.empresas.length + ')';
      $('empresas').replaceChildren(); S.empresas = {};
      ini.empresas.forEach(pintarEmpresa);
      if (ini.trabajo && (!S.trabajo || S.trabajo.id !== ini.trabajo.id)) mostrarTrabajo(ini.trabajo);
    } catch (e) { $('bloqueo').textContent = e.message; $('bloqueo').hidden = false; return; }
    tarjeta('t-codigo', 'consultando…'); tarjeta('t-pagina', 'consultando…'); tarjeta('t-api', 'consultando… (clasp tarda unos segundos)');
    api('/api/repo' + q).then((r) => { S.repo = r; }, (e) => { S.repo = { error: e.message }; }).then(pintarRepo);
    api('/api/boletaapi' + q).then((r) => { S.api = r; }, (e) => { S.api = { error: e.message }; }).then(pintarApi);
    S.nombres.forEach((n) => cargarEmpresa(n, fresco));
  }

  // ---------- Trabajos ----------
  const FASES = { todas: ['Comprobaciones', 'GitHub', 'BoletaAPI', 'Empresas', 'Listo'], alta: ['Comprobaciones', 'BoletaAPI', 'GitHub', 'Listo'],
    revertir: ['Comprobaciones', 'BoletaAPI', 'Listo'], configurar: ['Comprobaciones', 'BoletaAPI', 'Listo'], traer: ['GitHub', 'Listo'] };
  async function iniciar(pedido) {
    try { const r = await api('/api/trabajos', pedido); mostrarTrabajo(r.trabajo); }
    catch (e) { aviso(e.message); }
  }
  function mostrarTrabajo(t) {
    S.trabajo = Object.assign({}, t, { datos: {}, fase: '', reemplazo: '' });
    $('trabajo').hidden = false;
    $('tr-titulo').textContent = t.titulo + (t.simular ? ' · ENSAYO' : '');
    $('tr-log').replaceChildren(); $('tr-datos').replaceChildren(); $('tr-pie').replaceChildren();
    $('tr-fases').replaceChildren(...(FASES[t.accion] || ['Listo']).map((f) => el('li', { 'data-fase': f, texto: f })));
    estadoTrabajo(t.estado);
    if (S.fuente) S.fuente.close();
    const fuente = new EventSource('/api/trabajos/eventos?id=' + encodeURIComponent(t.id) + '&k=' + encodeURIComponent(clave));
    S.fuente = fuente;
    fuente.addEventListener('linea', (ev) => { const d = JSON.parse(ev.data); lineaTrabajo(d.t, d.m); });
    fuente.addEventListener('fin', (ev) => { fuente.close(); finTrabajo(JSON.parse(ev.data)); });
    bloqueo();
  }
  function estadoTrabajo(estado) {
    const b = $('tr-estado');
    b.textContent = { corriendo: 'en curso', ok: 'terminó bien', error: 'se detuvo' }[estado] || estado;
    b.className = 'insignia ' + (estado === 'ok' ? 'ok' : estado === 'error' ? 'mal' : '');
    $('tr-cerrar').disabled = estado === 'corriendo';
  }
  function marcarFase(nombre) {
    const lis = [...$('tr-fases').children];
    let li = lis.find((x) => x.dataset.fase === nombre);
    if (!li) { li = el('li', { 'data-fase': nombre, texto: nombre }); $('tr-fases').append(li); }
    let antes = true;
    for (const x of $('tr-fases').children) { if (x === li) { antes = false; x.className = 'activa'; } else x.className = antes ? 'hecha' : ''; }
    S.trabajo.fase = nombre;
  }
  function dato(clave2, valor) {
    S.trabajo.datos[clave2] = valor;
    const cont = $('tr-datos');
    const viejo = cont.querySelector('[data-dato="' + clave2 + '"]');
    let d;
    if (clave2 === 'propiedad') d = el('div', { clase: 'dato', 'data-dato': clave2 }, el('span', { clase: 'et', texto: 'En BoletaAPI añada la propiedad' }), el('code', { texto: valor }),
      el('button', { type: 'button', texto: 'Copiar', onclick: () => copiar(valor) }), el('span', { clase: 'et', texto: 'con el valor ID_DEL_LIBRO|CLAVE y pulse Guardar. Esto sigue solo.' }));
    else if (clave2 === 'ajustes') d = el('div', { clase: 'dato', 'data-dato': clave2 }, el('span', { clase: 'et', texto: 'BoletaAPI:' }),
      el('a', { href: /^https:\/\/script\.google\.com\//.test(valor) ? valor : 'https://script.google.com/home', target: '_blank', rel: 'noopener noreferrer', texto: 'Abrir Configuración del proyecto' }));
    else if (clave2 === 'negocio') d = el('div', { clase: 'dato', 'data-dato': clave2 }, el('span', { clase: 'et', texto: 'Empresa conectada:' }), el('code', { texto: valor }));
    else if (clave2 === 'appsheet') d = el('div', { clase: 'dato', 'data-dato': clave2 }, el('span', { clase: 'et', texto: 'AppSheet · Script_Boleta =' }), el('code', { texto: valor }),
      el('button', { type: 'button', texto: 'Copiar', onclick: () => copiar(valor) }));
    else return;
    if (viejo) viejo.replaceWith(d); else cont.append(d);
  }
  function lineaTrabajo(tipo, m) {
    const log = $('tr-log');
    const abajo = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
    let m2;
    if ((m2 = /^» (.+)$/.exec(m))) marcarFase(m2[1]);
    if ((m2 = /^◆ (\w+): (.*)$/.exec(m))) { dato(m2[1], m2[2]); return; }
    if (/Hay que confirmarlo al publicar/.test(m)) S.trabajo.reemplazo = m.replace(/^\s*⚠\s*/, '');
    const cl = tipo === 'e' || /^⛔/.test(m) ? 'e' : /^» /.test(m) ? 'f' : /✔/.test(m) ? 'k' : /⚠/.test(m) ? 'w' : '';
    log.append(el('span', { clase: cl, texto: m + '\n' }));
    if (abajo) log.scrollTop = log.scrollHeight;
  }
  function finTrabajo(f) {
    const t = S.trabajo;
    Object.assign(t, f);
    estadoTrabajo(f.estado);
    const li = [...$('tr-fases').children].find((x) => x.dataset.fase === t.fase);
    if (f.estado === 'ok') [...$('tr-fases').children].forEach((x) => { x.className = 'hecha'; });
    else if (li) li.className = 'fallo';
    const pie = $('tr-pie');
    pie.replaceChildren();
    if (f.estado === 'error') pie.append(el('span', { clase: 'nota', texto: 'Se detuvo en «' + (t.fase || '¿?') + '». Lo de arriba explica qué pasó y qué ya quedó hecho. Repetir sigue desde ese punto.' }));
    if (f.estado === 'ok' && t.simular) ofrecerPublicar(t);
    bloqueo();
    setTimeout(() => cargar(true), 400);
  }
  function ofrecerPublicar(t) {
    const pie = $('tr-pie');
    if (S.demo) pie.append(el('span', { clase: 'nota', texto: 'MODO PRÁCTICA: «publicar» solo simula.' }));
    if (t.accion === 'todas') {
      let check = null;
      if (t.reemplazo) {
        check = el('input', { type: 'checkbox', id: 'chk-reemplazo' });
        pie.append(el('label', {}, check, t.reemplazo));
      }
      const b = botonMantener('Mantener presionado para publicar', () => iniciar({ accion: 'todas', reemplazar: !!(check && check.checked) }));
      if (check) { b.disabled = true; check.addEventListener('change', () => { b.disabled = !check.checked; }); }
      pie.append(b);
    } else if (t.accion === 'alta' && t.datos.negocio) {
      pie.append(el('span', { clase: 'nota', texto: 'Si «' + t.datos.negocio + '» no es la empresa, no publique: corrija CLIENTE_' + t.pedido.nombre + ' en BoletaAPI y repita el ensayo.' }));
      pie.append(botonMantener('Publicar «' + t.pedido.nombre + '»', () => iniciar({ accion: 'alta', nombre: t.pedido.nombre, negocio: t.datos.negocio })));
    } else if (t.accion === 'revertir') {
      pie.append(botonMantener('Mantener presionado para volver a v' + t.pedido.version, () => iniciar({ accion: 'revertir', version: t.pedido.version })));
    }
  }

  // ---------- Diálogos ----------
  let validarT = null;
  const altaBoton = botonMantener('Mantener presionado para dar de alta', () => {
    const nombre = $('alta-nombre').value.trim();
    $('d-alta').close();
    iniciar({ accion: 'alta', nombre });
  });
  altaBoton.id = 'alta-ensayo';
  $('alta-botones').append(altaBoton);
  $('alta-nombre').addEventListener('input', () => {
    clearTimeout(validarT);
    $('alta-ensayo').disabled = true;
    const n = $('alta-nombre').value;
    validarT = setTimeout(async () => {
      try {
        const v = await api('/api/validar', { nombre: n });
        $('alta-msg').textContent = v.ok ? 'Disponible. Su página: ' + v.url + ' · propiedad: ' + v.propiedad : v.existe ? 'Ya está dada de alta (' + v.url + ').' : v.msg;
        $('alta-msg').className = 'msg ' + (v.ok ? 'ok' : 'mal');
        $('alta-ensayo').disabled = !v.ok;
      } catch (e) { $('alta-msg').textContent = e.message; $('alta-msg').className = 'msg mal'; }
    }, 250);
  });
  async function abrirHistorial() {
    const lista = $('hist-lista');
    lista.replaceChildren(el('p', { clase: 'tenue', texto: 'Cargando…' }));
    $('d-historial').showModal();
    try {
      const { eventos } = await api('/api/historial');
      if (!eventos.length) return lista.replaceChildren(el('p', { clase: 'tenue', texto: 'Aún no hay publicaciones desde este equipo.' }));
      const actual = S.api && S.api.conectada ? S.api.version : '';
      lista.replaceChildren(...eventos.map((e) => {
        const que = e.accion === 'publicar' ? 'Actualizar todas · ' + String(e.commit || '').slice(0, 8) + (e.versionAnterior !== e.versionNueva ? ' · BoletaAPI v' + e.versionAnterior + ' → v' + e.versionNueva : ' · BoletaAPI sin cambios')
          : e.accion === 'alta' ? 'Alta de «' + e.empresa + '»' : e.accion === 'revertir' ? 'Volver atrás · BoletaAPI v' + e.versionAnterior + ' → v' + e.versionNueva : e.accion;
        const puede = e.accion === 'publicar' && /^\d+$/.test(String(e.versionAnterior)) && e.versionAnterior !== e.versionNueva && e.versionAnterior !== actual;
        return el('div', { clase: 'evento' }, el('span', { clase: 'cuando', texto: fecha(e.fecha) }), el('span', { clase: 'que', texto: que }),
          puede ? botonMantener('Volver a v' + e.versionAnterior, () => { $('d-historial').close(); iniciar({ accion: 'revertir', version: e.versionAnterior }); }) : null);
      }));
    } catch (e) { lista.replaceChildren(el('p', { clase: 'msg mal', texto: e.message })); }
  }

  // ---------- Botones ----------
  $('b-todas').addEventListener('click', () => iniciar({ accion: 'todas', simular: true }));
  $('b-alta').addEventListener('click', () => { $('alta-nombre').value = ''; $('alta-msg').textContent = ''; $('alta-ensayo').disabled = true; $('d-alta').showModal(); $('alta-nombre').focus(); });
  $('b-historial').addEventListener('click', abrirHistorial);
  $('hist-cerrar').addEventListener('click', () => $('d-historial').close());
  $('b-traer').addEventListener('click', () => iniciar({ accion: 'traer' }));
  $('b-conectar').addEventListener('click', () => iniciar({ accion: 'configurar' }));
  $('b-refrescar').addEventListener('click', () => cargar(true));
  $('tr-cerrar').addEventListener('click', () => { $('trabajo').hidden = true; });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !document.querySelector('dialog[open]')) cargar(true);
  });
  setInterval(() => { api('/api/latido', {}).catch(() => {}); }, 60000);
  if (!clave) { $('bloqueo').textContent = 'Abra el panel con PANEL-FACTUPOS.cmd.'; $('bloqueo').hidden = false; return; }
  cargar(false);
})();
