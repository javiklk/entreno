import * as R from './reglas.js';
import * as D from './datos.js';
import * as I from './imagenes.js';
import * as C from './cuentas.js';
import * as G from './graficas.js';

const { VERSION, PREFIJO, ARCHIVOS } = self.APP;
const $ = (s, en = document) => en.querySelector(s);
const pantalla = $('#pantalla');
let catalogo = [];
let datos = { registros: [], actividades: [], medidas: [], borrados: [], ajustes: {} };
let filtro = 'Todos';
const scrolls = new Map();

/* ---------- Ayudas ---------- */
function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const ejercicio = (id) => catalogo.find((e) => e.id === id);
const registrosDe = (id, modo) => datos.registros.filter((r) => r.ejercicio === id && (modo === undefined || r.modo === modo));
const hoy = () => R.diaDe(new Date());
function fechaCorta(dia) {
  const [a, m, d] = dia.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  if (dia === hoy()) return 'Hoy';
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  if (dia === R.diaDe(ayer)) return 'Ayer';
  return f.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: a === new Date().getFullYear() ? undefined : 'numeric' });
}
const hora = (iso) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const valoracion = (v) => h('span', { class: 'val' }, h('span', { 'aria-hidden': 'true' }, R.VALORACIONES[v][0]), ' ' + R.VALORACIONES[v][1]);
const total = (d) => d.registros.length + d.actividades.length + d.medidas.length;
const cuantos = (n) => n === 1 ? '1 registro' : `${n} registros`;

let relojAviso;
function avisar(texto, { mal = false, deshacer = null } = {}) {
  const a = $('#aviso'); const b = $('button', a);
  clearTimeout(relojAviso);
  a.hidden = false; a.classList.toggle('mal', mal);
  $('span', a).textContent = texto;
  b.hidden = !deshacer;
  b.onclick = deshacer ? async () => { a.hidden = true; await intentar(deshacer); } : null;
  relojAviso = setTimeout(() => { a.hidden = true; }, deshacer ? 8000 : mal ? 7000 : 4000);
}
async function intentar(accion) {
  try { return await accion(); } catch (e) { avisar('No se ha podido completar: ' + e.message, { mal: true }); return undefined; }
}
const recargar = async () => { datos = await D.leerTodo(); };

function abrirDialogo(contenido, clase = '') {
  const d = $('#dialogo');
  d.className = clase;
  d.replaceChildren(contenido);
  d.returnValue = '';
  d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue), { once: true }));
}
async function confirmar(titulo, texto, boton, peligro = false) {
  const d = $('#dialogo');
  return await abrirDialogo(h('div', {}, h('h2', {}, titulo), h('p', { class: 'parrafos' }, texto),
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'sec', onclick: () => d.close('no') }, 'Cancelar'),
      h('button', { type: 'button', class: peligro ? 'peligro' : '', onclick: () => d.close('si') }, boton)))) === 'si';
}

/* ---------- Navegación ---------- */
const ruta = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));
const nivel = () => history.state?.n ?? 0;
const raiz = document.documentElement;
let actual = { ruta: '', n: 0 };
let animacion;
// Cambia de pantalla deslizando, como cualquier app. Si el móvil no puede o la persona prefiere menos movimiento, cambia sin más.
async function animar(tipo, cambio) {
  if (!tipo || !document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { cambio(); return; }
  raiz.dataset.paso = tipo;
  const t = document.startViewTransition(cambio);
  animacion = t;
  t.ready.catch(() => {}); // si otra animación la corta, no pasa nada
  try { await t.finished; } catch { /* otra animación la ha sustituido */ }
  if (animacion === t) delete raiz.dataset.paso;
}
function ir(destino) {
  scrolls.set(ruta(), scrollY);
  $('#aviso').hidden = true; // que no tape los botones de la pantalla nueva
  history.pushState({ n: nivel() + 1 }, '', '#/' + destino);
  animar('avanza', () => pintar());
}
function volver() {
  if (nivel() > 0) { history.back(); return; }
  const desde = ruta();
  const padre = desde.startsWith('ejercicio/') ? 'gimnasio' : desde === 'gimnasio' || desde.startsWith('deporte/') ? 'actividades' : '';
  history.replaceState({ n: 0 }, '', '#/' + padre);
  animar('atras', () => pintar());
}
history.scrollRestoration = 'manual';
addEventListener('popstate', (ev) => {
  if ($('#dialogo').open) $('#dialogo').close('no');
  // En iPhone, el gesto de deslizar desde el borde ya trae su propia animación.
  const tipo = nivel() <= actual.n ? 'atras' : 'avanza'; const y = scrolls.get(ruta());
  animar(ev.hasUAVisualTransition ? null : tipo, () => pintar(y));
});
$('#volver').addEventListener('click', volver);

// Cada sección lleva el color de su casilla.
const CABEZAS = { actividades: '#12633f', historial: '#1f4f86', progreso: '#96480f', perfil: '#8f2a77' };
function colorear(p) {
  const seccion = p === '' ? 'inicio' : Object.hasOwn(CABEZAS, p) ? p : 'actividades';
  raiz.dataset.seccion = seccion;
  $('meta[name=theme-color]').content = CABEZAS[seccion] ?? (datos.ajustes.tema === 'oscuro' ? '#121815' : '#ffffff');
}
function pintar(y = 0) {
  actual = { ruta: ruta(), n: nivel() };
  const [p, id] = ruta().split('/');
  const e = p === 'ejercicio' ? ejercicio(id) : null; const dep = p === 'deporte' && Object.hasOwn(C.DEPORTES, id ?? '') ? id : null;
  const vistas = {
    '': [null, inicio], actividades: ['Actividades', actividades], gimnasio: ['Gimnasio', gimnasio],
    historial: ['Historial', historial], progreso: ['Progreso', progreso], perfil: ['Perfil', perfil],
  };
  const [titulo, vista] = e ? [e.name_es, () => ficha(e)] : dep ? [C.DEPORTES[dep].nombre, () => deporte(dep)] : vistas[p] ?? vistas[''];
  colorear(titulo === null ? '' : p);
  $('#barra').hidden = titulo === null;
  $('#titulo').textContent = titulo ?? '';
  document.title = titulo ? `${titulo} · Entreno` : 'Entreno';
  pantalla.className = 'p-' + (titulo === null ? 'inicio' : p);
  pantalla.replaceChildren(...[vista()].flat());
  scrollTo(0, y);
}

/* ---------- Inicio ---------- */
const tarjeta = (destino, texto, fondo) => h('button', { type: 'button', class: 'tarjeta t-' + fondo, 'data-destino': destino, onclick: () => ir(destino) },
  h('img', { src: `img/inicio-${fondo}.webp`, alt: '' }), h('span', {}, texto));
const inicio = () => [
  R.tocaCopia(datos, new Date()) ? h('section', { class: 'recuerda', 'aria-label': 'Copia de seguridad' },
    h('p', {}, h('strong', {}, 'Guarda tu copia. '), 'Llevas una semana o más sin hacerla.'),
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'sec', onclick: () => intentar(async () => { await ajustar('avisoCopia', hoy()); pintar(); }) }, 'Hoy no'),
      h('button', { type: 'button', onclick: () => intentar(() => sacarCopia(puedeEnviar)) }, puedeEnviar ? 'Enviar copia' : 'Guardar copia'))) : '',
  h('nav', { class: 'tarjetas', 'aria-label': 'Secciones' },
    [['actividades', 'Actividades'], ['historial', 'Historial'], ['progreso', 'Progreso'], ['perfil', 'Perfil']].map(([d, t]) => tarjeta(d, t, d)))];
// Fondos sencillos para los deportes sin foto: calles de una pista, una bici y olas.
const FONDOS = {
  running: [0, 1, 2, 3, 4].map((i) => `<rect x="${118 + i * 15}" y="${-60 + i * 15}" width="${330 - i * 30}" height="${210 - i * 30}" rx="${105 - i * 15}"/>`).join(''),
  cycling: `<g transform="translate(60 12) scale(.84)">${[190, 292].map((x) => `<circle cx="${x}" cy="78" r="36"/>${[0, 30, 60, 90, 120, 150].map((g) => `<path d="M${x - 36} 78h72" stroke-width="1" transform="rotate(${g} ${x} 78)"/>`).join('')}`).join('')}<path stroke-width="4" d="M190 78l28-46h52l22 46M218 32l20 46h-48M238 78l32-46M264 20h16l-10 12M210 28h18"/></g>`,
  swimming: [0, 1, 2, 3, 4].map((i) => `<path stroke-width="3" d="M${120 + i * 14} ${22 + i * 20}${'q12 -14 24 0t24 0'.repeat(5)}"/>`).join(''),
};
function fondoDeporte(dep) {
  const f = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  f.setAttribute('viewBox', '0 0 350 120'); f.setAttribute('preserveAspectRatio', 'xMaxYMid slice'); f.setAttribute('aria-hidden', 'true');
  f.innerHTML = FONDOS[dep];
  return f;
}
const actividadesDe = (dep) => datos.actividades.filter((a) => a.deporte === dep);
const actividades = () => h('nav', { class: 'tarjetas dos', 'aria-label': 'Actividades' }, tarjeta('gimnasio', 'Gimnasio', 'actividades'),
  Object.entries(C.DEPORTES).map(([k, c]) => { const u = R.ultimo(actividadesDe(k));
    return h('button', { type: 'button', class: 'tarjeta t-' + k, onclick: () => ir('deporte/' + k) }, fondoDeporte(k), h('span', {}, c.nombre, u ? h('small', {}, `${fechaCorta(u.dia)}: ${C.textoDistancia(k, u.distancia)}`) : null)); }));

/* ---------- Carrera, bicicleta y natación ---------- */
const localDe = (f) => `${R.diaDe(f)}T${String(f.getHours()).padStart(2, '0')}:${String(f.getMinutes()).padStart(2, '0')}`;
const campoFecha = (id, f) => h('input', { id, type: 'datetime-local', value: localDe(f), max: localDe(new Date()) });
// Devuelve { fecha } o { error }. Si no se ha tocado, conserva los segundos originales.
function leerFecha(campo, original) {
  const f = campo.value === localDe(original) ? original : new Date(campo.value);
  if (Number.isNaN(f.getTime())) return { error: 'Revisa la fecha.' };
  return f > new Date() ? { error: 'La fecha no puede ser futura.' } : { fecha: f };
}
function formActividad(dep, a) {
  const c = C.DEPORTES[dep]; const inicial = a ? new Date(a.fecha) : new Date();
  const num = (id, valor, props = {}) => h('input', { id: 'a-' + id, type: 'text', inputMode: 'numeric', autocomplete: 'off', maxLength: 6, value: valor ?? '', ...props });
  const t = a?.segundos;
  const campos = {
    distancia: num('distancia', a ? (c.metros ? String(a.distancia) : String(a.distancia / 1000).replace('.', ',')) : '', { inputMode: c.metros ? 'numeric' : 'decimal' }),
    h: num('h', t ? Math.floor(t / 3600) || '' : '', { maxLength: 2, placeholder: '0' }), m: num('m', t ? Math.floor((t % 3600) / 60) : '', { maxLength: 3, placeholder: '0' }), s: num('s', t ? t % 60 || '' : '', { maxLength: 2, placeholder: '0' }),
    terreno: c.terrenos && h('select', { id: 'a-terreno' }, h('option', { value: '' }, 'Sin indicar'), c.terrenos.map((x) => h('option', { value: x, selected: a?.terreno === x }, x))),
    desnivel: c.desnivel && num('desnivel', a?.desnivel ?? ''),
    notas: h('textarea', { id: 'a-notas', rows: 2, maxLength: 500, value: a?.notas ?? '' }),
  };
  const fecha = campoFecha('a-fecha', inicial); const error = h('p', { class: 'error', role: 'alert' });
  const parte = (id, texto) => h('div', {}, campos[id], h('label', { class: 'bajo', htmlFor: 'a-' + id }, texto));
  const extra = [c.terrenos && [h('label', { htmlFor: 'a-terreno' }, 'Terreno'), campos.terreno], c.desnivel && [h('label', { htmlFor: 'a-desnivel' }, 'Desnivel de subida (m)'), campos.desnivel],
    h('label', { htmlFor: 'a-notas' }, 'Notas'), campos.notas, h('label', { htmlFor: 'a-fecha' }, 'Fecha y hora'), fecha].flat();
  const nodo = h('div', {}, h('label', { htmlFor: 'a-distancia' }, `Distancia (${c.metros ? 'metros' : 'km'})`), campos.distancia,
    h('fieldset', { class: 'tiempo' }, h('legend', {}, 'Tiempo'), parte('h', 'horas'), parte('m', 'minutos'), parte('s', 'segundos')),
    a ? extra : h('details', { class: 'mas' }, h('summary', {}, 'Añadir más: ' + [c.terrenos && 'terreno', c.desnivel && 'desnivel', 'notas', 'otra fecha'].filter(Boolean).join(', ')), extra), error);
  const leer = () => {
    const { valores, error: fallo, campo } = C.leerActividad(dep, Object.fromEntries(Object.entries(campos).map(([k, x]) => [k, x ? x.value : ''])));
    if (fallo) { error.textContent = fallo; campos[campo].closest('details')?.setAttribute('open', ''); campos[campo].focus(); return null; }
    // Al apuntar, la hora es la del momento de guardar, salvo que se haya cambiado.
    const { fecha: f, error: mal } = leerFecha(fecha, inicial);
    if (mal) { error.textContent = mal; fecha.closest('details')?.setAttribute('open', ''); return null; }
    error.textContent = '';
    const ahora = new Date(); const cuando = !a && f === inicial ? ahora : f;
    return { ...(a ?? { id: crypto.randomUUID(), deporte: dep, creado: ahora.toISOString() }), ...valores, fecha: cuando.toISOString(), dia: R.diaDe(cuando), modificado: ahora.toISOString() };
  };
  return { nodo, leer };
}
const resumenActividad = (a) => [C.textoTiempo(a.segundos), C.textoRitmo(a.deporte, a.distancia, a.segundos), a.terreno].filter(Boolean).join(' · ');
function deporte(dep) {
  const c = C.DEPORTES[dep]; const lista = [...actividadesDe(dep)].sort(R.recientesPrimero);
  const larga = [...lista].sort((a, b) => b.distancia - a.distancia || a.fecha.localeCompare(b.fecha))[0];
  const dato = (titulo, a, oro) => h('div', { class: oro && a ? 'oro' : '' }, oro && a ? laurel() : null, h('dt', {}, titulo), h('dd', {}, a ? C.textoDistancia(dep, a.distancia) : '–'), h('dd', { class: 'suave' }, a ? fechaCorta(a.dia) : 'Sin registros'));
  const { nodo, leer } = formActividad(dep);
  let guardando = false;
  const guardar = async () => {
    if (guardando) return; const a = leer(); if (!a) return;
    guardando = true;
    const ok = await intentar(async () => { await D.guardar('actividades', a); await recargar(); return true; });
    guardando = false; if (!ok) return;
    navigator.storage?.persist?.().catch(() => {});
    const d = $('#dialogo'); const desde = ruta(); const mejora = larga && a.distancia > larga.distancia;
    const q = await abrirDialogo(h('div', {}, h('p', { class: 'marca', 'aria-hidden': 'true' }, c.emoji), h('h2', {}, '¡Apuntado!'), h('p', { class: 'suave' }, c.nombre),
      h('div', { class: mejora ? 'peso oro' : 'peso' }, mejora ? laurel() : null, h('strong', {}, C.textoDistancia(dep, a.distancia)), h('span', {}, mejora ? '¡Tu distancia más larga!' : C.textoTiempo(a.segundos))),
      h('p', { class: 'ritmo' }, `${mejora ? C.textoTiempo(a.segundos) + ' · ' : ''}${C.textoRitmo(dep, a.distancia, a.segundos)}`),
      h('button', { type: 'button', autofocus: true, onclick: () => d.close('seguir') }, 'Hecho'), h('button', { type: 'button', class: 'sec', onclick: () => d.close('deshacer') }, 'Me he equivocado, deshacer')), 'celebra');
    if (q === 'deshacer') await intentar(async () => { await D.borrar('actividades', a.id); await recargar(); pintar(); avisar('Registro deshecho.'); });
    else if (ruta() === desde) pintar();
  };
  return [h('dl', { class: 'cifras' }, dato('Última vez', lista[0]), dato('La más larga', larga, true)), h('section', {}, nodo, h('button', { type: 'button', onclick: guardar }, 'Guardar')),
    lista.length ? h('section', {}, h('h2', {}, 'Anteriores'), h('ul', { class: 'lista' }, lista.map((a) => h('li', {}, h('button', { type: 'button', class: 'fila registro', 'aria-haspopup': 'dialog', onclick: () => editarActividad(a) },
      h('span', { class: 'textos' }, h('strong', {}, C.textoDistancia(dep, a.distancia)), h('small', {}, resumenActividad(a)), a.notas ? h('small', {}, a.notas) : null), h('small', {}, fechaCorta(a.dia))))))) : ''];
}
// Diálogo común para corregir o borrar. leer() devuelve el registro corregido o null si hay algún error.
async function dialogoEditar({ almacen, original, titulo, nodo, leer, descripcion }) {
  const d = $('#dialogo'); let nuevo;
  const que = await abrirDialogo(h('div', {}, h('h2', {}, titulo), nodo,
    h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'sec', onclick: () => d.close('no') }, 'Cancelar'), h('button', { type: 'button', onclick: () => { nuevo = leer(); if (nuevo) d.close('guardar'); } }, 'Guardar')),
    h('button', { type: 'button', class: 'sec peligro', onclick: () => d.close('borrar') }, 'Borrar registro')));
  const y = scrollY;
  if (que === 'guardar') await intentar(async () => { await D.guardar(almacen, nuevo); await recargar(); pintar(y); avisar('Cambios guardados.'); });
  if (que === 'borrar' && await confirmar('¿Borrar este registro?', descripcion, 'Borrar', true)) {
    await intentar(async () => { await D.borrar(almacen, original.id); await recargar(); pintar(y);
      avisar('Registro borrado.', { deshacer: async () => { await D.guardar(almacen, original); await recargar(); pintar(scrollY); } }); });
  }
}
function editarActividad(a) {
  const c = C.DEPORTES[a.deporte];
  return dialogoEditar({ almacen: 'actividades', original: a, titulo: c.nombre, ...formActividad(a.deporte, a), descripcion: `${c.nombre}: ${C.textoDistancia(a.deporte, a.distancia)}, ${fechaCorta(a.dia).toLowerCase()}.` });
}

/* ---------- Progreso ---------- */
let periodo = 'tres'; let serieElegida = null;
const diaMes = (dia, conAnio) => new Date(dia + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: conAnio ? 'numeric' : undefined });
const nombreMes = (dia, forma = 'long') => new Date(dia + 'T12:00').toLocaleDateString('es-ES', { month: forma });
const veces = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function progreso() {
  if (!datos.registros.length && !datos.actividades.length && !datos.medidas.length) return h('div', { class: 'proximo' }, h('h2', {}, 'Aún no hay nada que mostrar'),
    h('p', {}, 'Cuando apuntes ejercicios, deportes o tu peso, aquí verás cómo evolucionas.'), h('button', { type: 'button', onclick: () => ir('actividades') }, 'Ir a Actividades'));
  const caja = h('div', {});
  const llenar = () => caja.replaceChildren(...contenidoProgreso(llenar));
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' }, Object.entries(C.PERIODOS).map(([k, [t]]) => h('button', { type: 'button', 'aria-pressed': String(k === periodo), onclick: (ev) => {
    periodo = k; for (const b of chips.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget)); llenar(); } }, t)));
  llenar();
  return [chips, caja];
}
function contenidoProgreso(repintar) {
  const desde = C.desdeDia(periodo, hoy()); const regs = datos.registros.filter((r) => r.dia >= desde);
  const seccion = (titulo, ...x) => h('section', {}, h('h2', {}, titulo), ...x);
  const f = C.frecuencia(datos, periodo, hoy()); const series = C.series(catalogo, datos.registros, desde); const cambios = C.cambios(series); const dep = C.totalesDeporte(datos.actividades, desde);
  const cifra = (n, t) => h('div', {}, h('dd', {}, String(n)), h('dt', {}, t));
  const salida = [h('dl', { class: 'cifras grandes' }, cifra(C.diasActivos(datos, desde).size, 'días con actividad'), cifra(regs.length, regs.length === 1 ? 'registro de gimnasio' : 'registros de gimnasio'))];
  if (f.tramos.length) salida.push(seccion(`Días activos por ${f.por}`, G.barras({ nombre: `Días activos por ${f.por}`, puntos: f.tramos.map((t, i) => ({ x: i, valor: t.valor, eje: f.por === 'mes' ? nombreMes(t.dia, 'short') : diaMes(t.dia),
    titulo: veces(t.valor, 'día', 'días'), detalle: f.por === 'mes' ? `${nombreMes(t.dia)} de ${t.dia.slice(0, 4)}` : `Semana del ${diaMes(t.dia)}` })) })));
  if (series.length) {
    const s = series.find((x) => x.clave === serieElegida) ?? series[0]; const anios = s.dias[0].dia.slice(0, 4) !== s.dias.at(-1).dia.slice(0, 4);
    const elegir = h('select', { id: 'serie', 'aria-label': 'Ejercicio', onchange: () => { serieElegida = elegir.value; const y = scrollY; repintar(); scrollTo(0, y); } }, series.map((x) => h('option', { value: x.clave, selected: x === s }, x.nombre)));
    salida.push(seccion('Evolución por ejercicio', elegir, G.linea({ nombre: `Evolución de ${s.nombre}`, unidad: R.esNivel(s.e) ? 'Nivel de la polea' : R.esAsistida(s.e) ? 'Kilos de ayuda: cuanto más abajo, mejor' : R.conBarra(s.e) ? 'Kilos de discos, sin la barra' : 'Kilos',
      puntos: s.dias.map((d) => ({ x: C.enMs(d.dia), valor: d.valor, eje: diaMes(d.dia), titulo: R.textoValor(s.e, d.valor), detalle: `${diaMes(d.dia, anios)} · ${R.VALORACIONES[d.valoracion][1]}` })) }),
    h('button', { type: 'button', class: 'sec', onclick: () => ir('ejercicio/' + s.e.id) }, 'Ver este ejercicio')));
    const top = series.slice(0, 5); const max = top[0].dias.length;
    salida.push(seccion('Lo que más haces', h('ul', { class: 'ranking' }, top.map((x) => h('li', {}, h('span', {}, x.nombre), h('strong', {}, veces(x.dias.length, 'día', 'días')), h('meter', { min: 0, max, value: x.dias.length, 'aria-hidden': 'true' }))))));
    const fila = (x) => h('li', {}, h('span', {}, x.nombre), h('strong', {}, `${x.dif > 0 ? '+' : x.dif < 0 ? '−' : ''}${R.numero(Math.abs(x.dif))} ${R.esNivel(x.e) ? (Math.abs(x.dif) === 1 ? 'nivel' : 'niveles') : 'kg'}`), h('small', {}, `De ${R.textoValor(x.e, x.de)} a ${R.textoValor(x.e, x.a)}`));
    salida.push(seccion('Cuánto has cambiado', h('p', { class: 'suave' }, 'Del primer al último día de este periodo, en los ejercicios que has hecho al menos 3 días. Los de arriba son los que más han mejorado.'),
      cambios.length ? h('ul', { class: 'ranking' }, (cambios.length > 6 ? [...cambios.slice(0, 3), null, ...cambios.slice(-3)] : cambios).map((x) => (x ? fila(x) : h('li', { class: 'corte suave' }, 'Los que menos')))) : h('p', {}, 'Todavía no hay ninguno con 3 días en este periodo.')));
  }
  const pesos = [...datos.medidas].filter((m) => m.dia >= desde).sort((a, b) => a.dia.localeCompare(b.dia));
  if (pesos.length) { const media = C.mediaSemana(datos.medidas, hoy());
    salida.push(seccion('Tu peso', media === null ? null : h('p', { class: 'suave' }, `Media de los últimos 7 días: ${R.numero(Math.round(media * 10) / 10)} kg.`),
      G.linea({ nombre: 'Evolución de tu peso', unidad: 'Kilos', puntos: pesos.map((m) => ({ x: C.enMs(m.dia), valor: m.peso, eje: diaMes(m.dia), titulo: `${R.numero(m.peso)} kg`, detalle: diaMes(m.dia, true) })) }))); }
  if (dep.length) salida.push(seccion('Otros deportes', h('ul', { class: 'ranking' }, dep.map((t) => h('li', {}, h('span', {}, `${C.DEPORTES[t.dep].emoji} ${C.DEPORTES[t.dep].nombre}`), h('strong', {}, C.textoDistancia(t.dep, t.distancia)), h('small', {}, `${veces(t.veces, 'vez', 'veces')} · ${C.textoTiempo(t.segundos)}`))))));
  const [antes, ahora] = C.meses(datos, hoy()); const deps = Object.keys(C.DEPORTES).filter((k) => [antes, ahora].some((m) => m.deportes.some((t) => t.dep === k)));
  const linea = (t, v) => h('tr', {}, h('th', { scope: 'row' }, t), h('td', {}, v(antes)), h('td', {}, v(ahora)));
  salida.push(seccion('Este mes y el anterior', h('p', { class: 'suave' }, 'El mes actual cuenta solo hasta hoy.'), h('table', { class: 'compara' }, h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, nombreMes(antes.dia, 'short')), h('th', { scope: 'col' }, nombreMes(ahora.dia, 'short')))),
    h('tbody', {}, linea('Días con actividad', (m) => String(m.dias)), linea('Ejercicios de gimnasio', (m) => String(m.ejercicios)), deps.map((k) => linea(C.DEPORTES[k].nombre, (m) => { const t = m.deportes.find((x) => x.dep === k); return t ? C.textoDistancia(k, t.distancia) : '–'; }))))));
  return salida;
}

/* ---------- Catálogo ---------- */
const mini = (e) => I.miniatura(e.id)
  ? h('img', { class: 'mini', src: I.miniatura(e.id), alt: '', width: 104, height: 104 })
  : h('span', { class: 'mini vacia', 'aria-hidden': 'true' }, e.primary_group.slice(0, 2));
function gimnasio() {
  const lista = h('div', {});
  const fila = (e) => {
    const u = R.ultimo(registrosDe(e.id)); const hecho = u?.dia === hoy();
    return h('li', {}, h('button', { type: 'button', class: hecho ? 'fila hecho' : 'fila', 'data-ejercicio': e.id, onclick: () => ir('ejercicio/' + e.id) }, mini(e),
      h('span', { class: 'textos' }, h('strong', {}, e.name_es),
        hecho ? h('small', { class: 'sello' }, `✓ Hecho hoy: ${R.textoValor(e, u.valor)}`)
          : h('small', {}, u ? `${fechaCorta(u.dia)}: ${R.textoValor(e, u.valor)}` : 'Sin registros'))));
  };
  const llenar = () => {
    const grupos = filtro === 'Todos' ? R.GRUPOS : [filtro];
    lista.replaceChildren(...grupos.map((g) => h('section', {}, h('h2', {}, g),
      // Con «Todos», cada ejercicio sale una vez, en su grupo principal.
      h('ul', { class: 'lista' }, catalogo.filter((e) => filtro === 'Todos' ? e.primary_group === g : R.gruposDe(e).includes(g)).map(fila)))));
  };
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Grupo muscular' }, ['Todos', ...R.GRUPOS].map((g) =>
    h('button', { type: 'button', 'aria-pressed': String(filtro === g), onclick: (ev) => {
      filtro = g;
      for (const b of chips.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget));
      llenar(); scrollTo(0, 0);
    } }, g)));
  llenar();
  return [chips, lista];
}

/* ---------- Ficha y registro rápido ---------- */
// Visor a pantalla completa: dos dedos para ampliar, uno para mover y doble toque para acercar o alejar.
function ampliar(src, alt) {
  const img = h('img', { src, alt, draggable: false });
  const lienzo = h('div', { class: 'lienzo' }, img);
  const dedos = new Map();
  let z = 1; let x = 0; let y = 0; let toque = { t: 0, x: 0, y: 0 }; let movido = false;
  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  const aplicar = (suave = false) => {
    const mx = Math.max(0, (img.offsetWidth * z - lienzo.clientWidth) / 2); const my = Math.max(0, (img.offsetHeight * z - lienzo.clientHeight) / 2);
    x = limitar(x, -mx, mx); y = limitar(y, -my, my);
    img.classList.toggle('suave-zoom', suave);
    img.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  };
  // Cambia el aumento dejando quieto el punto que hay bajo los dedos.
  const acercar = (nuevo, px, py, suave) => {
    const c = lienzo.getBoundingClientRect(); const dx = px - c.left - c.width / 2; const dy = py - c.top - c.height / 2;
    nuevo = limitar(nuevo, 1, 6); x = dx - (dx - x) * (nuevo / z); y = dy - (dy - y) * (nuevo / z); z = nuevo; aplicar(suave);
  };
  const medir = () => { const [a, b] = [...dedos.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  lienzo.addEventListener('pointerdown', (ev) => { lienzo.setPointerCapture?.(ev.pointerId); dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); movido = dedos.size > 1; });
  lienzo.addEventListener('pointermove', (ev) => {
    const antes = dedos.get(ev.pointerId); if (!antes) return;
    const m0 = dedos.size === 2 ? medir() : null;
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (Math.hypot(ev.clientX - antes.x, ev.clientY - antes.y) > 3) movido = true;
    if (m0) { const m = medir(); x += m.x - m0.x; y += m.y - m0.y; acercar(z * m.d / m0.d, m.x, m.y); } else if (dedos.size === 1 && z > 1) { x += ev.clientX - antes.x; y += ev.clientY - antes.y; aplicar(); }
  });
  const soltar = (ev) => {
    if (!dedos.delete(ev.pointerId) || dedos.size || movido || ev.type === 'pointercancel') return;
    if (ev.timeStamp - toque.t < 350 && Math.hypot(ev.clientX - toque.x, ev.clientY - toque.y) < 40) { acercar(z > 1.2 ? 1 : 2.5, ev.clientX, ev.clientY, true); toque.t = 0; } else toque = { t: ev.timeStamp, x: ev.clientX, y: ev.clientY };
  };
  lienzo.addEventListener('pointerup', soltar); lienzo.addEventListener('pointercancel', soltar);
  lienzo.addEventListener('wheel', (ev) => { ev.preventDefault(); acercar(z * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), ev.clientX, ev.clientY); }, { passive: false });
  return abrirDialogo(h('div', {}, lienzo, h('p', {}, 'Abre dos dedos para ampliar'),
    h('button', { type: 'button', onclick: () => $('#dialogo').close('no') }, 'Cerrar')), 'visor');
}
// Dos ramas de laurel, dibujadas hoja a hoja.
function laurel() {
  const rama = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (100 + i * 27) * Math.PI / 180; const x = 34 + 26 * Math.cos(a); const y = 32 + 27 * Math.sin(a); const g = 100 + i * 27 + 90;
    return `<ellipse cx="${x + 4 * Math.cos(a)}" cy="${y + 4 * Math.sin(a)}" rx="7" ry="2.7" transform="rotate(${g + 28} ${x + 4 * Math.cos(a)} ${y + 4 * Math.sin(a)})"/><ellipse cx="${x - 3 * Math.cos(a)}" cy="${y - 3 * Math.sin(a)}" rx="6" ry="2.4" transform="rotate(${g - 24} ${x - 3 * Math.cos(a)} ${y - 3 * Math.sin(a)})"/>`;
  }).join('');
  return ['izq', 'der'].map((lado) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 40 64'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'laurel ' + lado);
    s.innerHTML = rama;
    return s;
  });
}
const modalidad = () => (Object.hasOwn(R.MODALIDADES, datos.ajustes.modalidad ?? '') ? datos.ajustes.modalidad : 'equilibrado');
const huecoBarra = (campo) => h('div', { class: 'barra' }, h('span', {}, 'Barra +'), campo, h('span', {}, 'kg'));
const cajaSugerencia = (e, s, titulo = 'Asistente') => h('div', { class: s.subir ? 'sugerencia sube' : 'sugerencia' }, h('span', { class: 'rotulo' }, titulo),
  s.valor === null ? null : h('strong', {}, `${s.subir ? (R.esAsistida(e) ? 'Baja la ayuda: ' : 'Sube: ') : 'Repite: '}${R.textoValor(e, s.valor)}`), h('span', {}, s.motivo));
function celebrar(e, r, recordAnterior) {
  const d = $('#dialogo'); const [emoji, texto] = R.VALORACIONES[r.valoracion];
  const mejora = recordAnterior && (R.esAsistida(e) ? r.valor < recordAnterior.valor : r.valor > recordAnterior.valor);
  const s = R.sugerencia(e, registrosDe(e.id, r.modo), modalidad(), hoy());
  return abrirDialogo(h('div', {},
    h('p', { class: 'marca', 'aria-hidden': 'true' }, emoji), h('h2', {}, '¡Apuntado!'), h('p', { class: 'suave' }, e.name_es + (r.modo ? `, ${R.MODOS[r.modo].toLowerCase()}` : '')),
    h('div', { class: mejora ? 'peso oro' : 'peso' }, mejora ? laurel() : null, h('strong', {}, R.textoValor(e, r.valor)), h('span', {}, mejora ? `${texto} · ¡Nuevo récord!` : texto)),
    s && cajaSugerencia(e, s, 'La próxima vez'),
    h('button', { type: 'button', autofocus: true, onclick: () => d.close('seguir') }, 'Vamos al siguiente ejercicio'),
    h('button', { type: 'button', class: 'sec', onclick: () => d.close('deshacer') }, 'Me he equivocado, deshacer')), 'celebra');
}
function ficha(e) {
  const caja = h('div', {});
  let modo = R.tieneModos(e) ? R.ultimo(registrosDe(e.id))?.modo ?? 'dos' : null;
  const modelo = e.equipment_model ? `${e.equipment_model}${e.equipment_model_status === 'probable' ? ' (modelo por confirmar)' : ''}` : e.equipment;
  const vistas = [[I.foto(e.id), `Foto de la máquina: ${e.equipment}`, 'Máquina'], [I.dibujo(e.id), `Dibujo del movimiento: ${e.name_es}`, 'Movimiento']].filter(([src]) => src);
  const carrusel = h('div', { class: 'carrusel' }, vistas.map(([src, alt]) =>
    h('button', { type: 'button', 'aria-label': `Ampliar. ${alt}`, onclick: () => ampliar(src, alt) }, h('img', { src, alt: '' }))));
  const pestanas = vistas.length < 2 ? null : h('div', { class: 'pestanas', role: 'group', 'aria-label': 'Imagen' }, vistas.map(([, , t], i) =>
    h('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: () => carrusel.scrollTo({ left: i * carrusel.clientWidth, behavior: 'smooth' }) }, t)));
  carrusel.addEventListener('scroll', () => {
    const i = Math.round(carrusel.scrollLeft / carrusel.clientWidth);
    [...pestanas?.children ?? []].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  }, { passive: true });
  const cabecera = h('div', { class: 'cabecera' }, h('div', { class: 'marco' }, carrusel, pestanas), h('p', { class: 'suave' }, `${R.gruposDe(e).join(' y ')} · ${modelo}`));

  if (R.sinDefinir(e)) return [cabecera, h('div', { class: 'proximo' }, h('h2', {}, 'Todavía no se puede apuntar'),
    h('p', {}, 'Falta decidir si en este ejercicio se cuenta el peso de la barra.'))];

  let guardando = false;
  const llenar = () => {
    const rs = registrosDe(e.id, modo);
    const u = R.ultimo(rs); const m = R.record(e, rs);
    const dato = (titulo, r, oro) => h('div', { class: oro && r ? 'oro' : '' }, oro && r ? laurel() : null, h('dt', {}, titulo), h('dd', {}, r ? R.textoValor(e, r.valor) : '–'),
      h('dd', { class: 'suave' }, r ? fechaCorta(r.dia) : 'Sin registros'));
    const s = R.sugerencia(e, rs, modalidad(), hoy());
    const error = h('p', { class: 'error', id: 'error', role: 'alert' });
    const esLista = Boolean(R.niveles(e));
    const campo = esLista
      ? h('select', { id: 'valor', onchange: () => { if (campo.value) siguiente(); } }, h('option', { value: '' }, 'Elige la ayuda'), [...R.niveles(e)].reverse().map((n) => h('option', { value: String(n) }, `${R.numero(n)} kg`)))
      : h('input', { id: 'valor', type: 'text', inputMode: R.esNivel(e) ? 'numeric' : 'decimal', autocomplete: 'off', maxLength: 7, enterKeyHint: 'next', onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); siguiente(); } } });
    campo.setAttribute('aria-describedby', 'explica error');
    const nombreValor = R.esNivel(e) ? 'nivel' : R.esAsistida(e) ? 'ayuda' : 'peso';
    const boton = h('button', { type: 'button', class: 'siguiente', onclick: () => (paso === 1 ? siguiente() : cambiar()) });
    const caras = h('div', { class: 'valorar', role: 'group', 'aria-labelledby': 'pregunta' }, Object.entries(R.VALORACIONES).map(([k, [emoji, t]]) =>
      h('button', { type: 'button', onclick: () => guardar(k) }, h('span', { 'aria-hidden': 'true' }, emoji), t)));
    const uno = h('div', { class: 'paso' }, h('label', { htmlFor: 'valor' }, h('span', { class: 'num', 'aria-hidden': 'true' }, '1'), R.etiqueta(e)), h('p', { class: 'suave', id: 'explica' }, R.explicacion(e)),
      R.conBarra(e) ? huecoBarra(campo) : campo, error, boton);
    const dos = h('div', { class: 'paso' }, h('p', { class: 'pregunta', id: 'pregunta' }, h('span', { class: 'num', 'aria-hidden': 'true' }, '2'), '¿Cómo te ha resultado?'), caras);

    // Primero el peso y después la cara: cada paso se bloquea cuando no toca.
    let paso;
    const ponerPaso = (n) => {
      paso = n;
      if (esLista) campo.disabled = n === 2; else campo.readOnly = n === 2;
      uno.classList.toggle('cerrado', n === 2); dos.classList.toggle('espera', n === 1);
      for (const b of caras.children) b.disabled = n === 1;
      boton.textContent = n === 1 ? 'Siguiente' : `Cambiar ${nombreValor}`;
      boton.classList.toggle('sec', n === 2);
    };
    const siguiente = () => {
      const { error: fallo } = R.leerValor(e, campo.value);
      error.textContent = fallo ?? '';
      if (fallo) { campo.focus(); return; }
      campo.blur(); ponerPaso(2);
      dos.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const cambiar = () => { ponerPaso(1); campo.focus(); if (!esLista) campo.select(); };
    let toque = 0;
    uno.addEventListener('pointerup', (ev) => {
      if (paso !== 2 || ev.target === boton) return;
      if (ev.timeStamp - toque < 450) { toque = 0; cambiar(); } else toque = ev.timeStamp;
    });
    ponerPaso(1);

    const guardar = async (v) => {
      if (guardando || paso !== 2) return;
      const { valor } = R.leerValor(e, campo.value);
      guardando = true;
      const ahora = new Date();
      const r = { id: crypto.randomUUID(), ejercicio: e.id, modo, valor, valoracion: v, fecha: ahora.toISOString(), dia: R.diaDe(ahora), creado: ahora.toISOString(), modificado: ahora.toISOString() };
      if (R.esNivel(e)) r.kgPorNivel = e.kg_per_level;
      const ok = await intentar(async () => { await D.guardar('registros', r); await recargar(); return true; });
      guardando = false;
      if (!ok) return;
      navigator.storage?.persist?.().catch(() => {});
      const desde = ruta();
      const respuesta = await celebrar(e, r, m);
      if (respuesta === 'deshacer') {
        await intentar(async () => { await D.borrar('registros', r.id); await recargar(); llenar(); avisar('Registro deshecho.'); });
      } else if (ruta() === desde) volver();
    };
    const selector = modo === null ? null : h('fieldset', { class: 'modos' }, h('legend', {}, '¿Cómo lo haces?'),
      Object.entries(R.MODOS).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === modo), onclick: () => { modo = k; llenar(); } }, t)));
    caja.replaceChildren(...[h('dl', { class: 'cifras' }, dato('Última vez', u), dato(R.esAsistida(e) ? 'Récord (menos ayuda)' : 'Récord', m, true)),
      selector, s && cajaSugerencia(e, s), uno, dos,
      rs.length ? h('details', {}, h('summary', {}, `Ver datos (${cuantos(rs.length)})`),
        h('ul', { class: 'lista' }, [...rs].sort(R.recientesPrimero).map((r) => filaRegistro(r, false)))) : null].filter(Boolean));
  };
  llenar();
  return [cabecera, caja];
}

/* ---------- Historial y edición ---------- */
function filaRegistro(r, conNombre) {
  if (r.deporte) return h('li', {}, h('button', { type: 'button', class: 'linea', 'aria-haspopup': 'dialog', onclick: () => editarActividad(r) },
    h('span', { class: 'textos' }, h('span', {}, C.DEPORTES[r.deporte].nombre), h('small', {}, `${hora(r.fecha)} · ${resumenActividad(r)}`)), h('strong', {}, C.textoDistancia(r.deporte, r.distancia)), h('span', { 'aria-hidden': 'true' }, C.DEPORTES[r.deporte].emoji)));
  const e = ejercicio(r.ejercicio); const [emoji, texto] = R.VALORACIONES[r.valoracion];
  const modo = r.modo && R.MODOS[r.modo];
  if (conNombre) return h('li', {}, h('button', { type: 'button', class: 'linea', 'aria-haspopup': 'dialog', onclick: () => editar(r) },
    h('span', { class: 'textos' }, h('span', {}, e.name_es), h('small', {}, [hora(r.fecha), modo].filter(Boolean).join(' · '))),
    h('strong', {}, R.textoValor(e, r.valor)), h('span', { role: 'img', 'aria-label': texto }, emoji)));
  return h('li', {}, h('button', { type: 'button', class: 'fila registro', 'aria-haspopup': 'dialog', onclick: () => editar(r) },
    h('span', { class: 'textos' }, h('span', {}, R.textoValor(e, r.valor)), h('small', {}, [modo, `${fechaCorta(r.dia)}, ${hora(r.fecha)}`].filter(Boolean).join(' · '))), valoracion(r.valoracion)));
}
function ticket([dia, rs]) {
  const [a, m, d] = dia.split('-').map(Number); const f = new Date(a, m - 1, d); const corta = fechaCorta(dia);
  const semana = f.toLocaleDateString('es-ES', { weekday: 'long' });
  const mes = f.toLocaleDateString('es-ES', { month: 'long', year: a === new Date().getFullYear() ? undefined : 'numeric' });
  const n = new Set(rs.map((r) => r.ejercicio ?? r.id)).size; const cosa = rs.some((r) => r.deporte) ? 'actividad' : 'ejercicio';
  return h('section', { class: 'ticket' }, h('div', { class: 'papel' },
    h('h2', { class: 'dia' }, h('span', { class: 'numero' }, String(d)), h('span', {}, h('span', {}, ['Hoy', 'Ayer'].includes(corta) ? `${corta}, ${semana}` : semana), h('small', {}, mes)),
      h('small', { class: 'total' }, n === 1 ? `1 ${cosa}` : `${n} ${cosa}${cosa === 'actividad' ? 'es' : 's'}`)),
    h('ul', { class: 'lineas' }, rs.map((r) => filaRegistro(r, true)))));
}
function historial() {
  const dias = R.porDias([...datos.registros, ...datos.actividades]);
  if (!dias.length) return h('div', { class: 'proximo' }, h('h2', {}, 'Aún no has apuntado nada'),
    h('p', {}, 'Cuando apuntes algo, aparecerá aquí ordenado por días.'),
    h('button', { type: 'button', onclick: () => ir('actividades') }, 'Ir a Actividades'));
  return [h('p', { class: 'suave' }, 'Pulsa un registro para corregirlo o borrarlo.'), ...dias.map(ticket)];
}
function editar(r) {
  const e = ejercicio(r.ejercicio);
  const error = h('p', { class: 'error', role: 'alert' });
  const campo = R.niveles(e)
    ? h('select', { id: 'e-valor' }, [...R.niveles(e)].reverse().map((n) => h('option', { value: String(n), selected: n === r.valor }, `${R.numero(n)} kg`)))
    : h('input', { id: 'e-valor', type: 'text', inputMode: R.esNivel(e) ? 'numeric' : 'decimal', value: R.numero(r.valor), autocomplete: 'off', maxLength: 7 });
  const val = h('select', { id: 'e-val' }, Object.entries(R.VALORACIONES).map(([k, [m, t]]) => h('option', { value: k, selected: k === r.valoracion }, `${m} ${t}`)));
  const modo = r.modo === null ? null : h('select', { id: 'e-modo' }, Object.entries(R.MODOS).map(([k, t]) => h('option', { value: k, selected: k === r.modo }, t)));
  const original = new Date(r.fecha); const fecha = campoFecha('e-fecha', original);
  const leer = () => {
    const { valor, error: fallo } = R.leerValor(e, campo.value);
    if (fallo) { error.textContent = fallo; campo.focus(); return null; }
    const { fecha: f, error: mal } = leerFecha(fecha, original);
    if (mal) { error.textContent = mal; return null; }
    return { ...r, valor, valoracion: val.value, modo: modo ? modo.value : null, fecha: f.toISOString(), dia: R.diaDe(f), modificado: new Date().toISOString() };
  };
  const nodo = h('div', {}, h('label', { htmlFor: 'e-valor' }, R.etiqueta(e)), R.conBarra(e) ? huecoBarra(campo) : campo,
    modo && h('label', { htmlFor: 'e-modo' }, 'Cómo lo hiciste'), modo, h('label', { htmlFor: 'e-val' }, 'Valoración'), val, h('label', { htmlFor: 'e-fecha' }, 'Fecha y hora'), fecha, error);
  return dialogoEditar({ almacen: 'registros', original: r, titulo: e.name_es, nodo, leer, descripcion: `${e.name_es}: ${R.textoValor(e, r.valor)}, ${fechaCorta(r.dia).toLowerCase()}.` });
}
function editarMedida(m) {
  const error = h('p', { class: 'error', role: 'alert' }); const original = new Date(m.fecha);
  const campo = h('input', { id: 'm-peso', type: 'text', inputMode: 'decimal', autocomplete: 'off', maxLength: 6, value: R.numero(m.peso) }); const fecha = campoFecha('m-fecha', original);
  const leer = () => {
    const { valor, error: fallo } = C.leerPeso(campo.value); if (fallo) { error.textContent = fallo; campo.focus(); return null; }
    const { fecha: f, error: mal } = leerFecha(fecha, original); if (mal) { error.textContent = mal; return null; }
    if (datos.medidas.some((x) => x.id !== m.id && x.dia === R.diaDe(f))) { error.textContent = 'Ese día ya tiene un peso apuntado.'; return null; }
    return { ...m, peso: valor, fecha: f.toISOString(), dia: R.diaDe(f), modificado: new Date().toISOString() };
  };
  return dialogoEditar({ almacen: 'medidas', original: m, titulo: 'Tu peso', leer, descripcion: `Peso: ${R.numero(m.peso)} kg, ${fechaCorta(m.dia).toLowerCase()}.`,
    nodo: h('div', {}, h('label', { htmlFor: 'm-peso' }, 'Peso (kg)'), campo, h('label', { htmlFor: 'm-fecha' }, 'Fecha y hora'), fecha, error) });
}

/* ---------- Perfil, ajustes y copia ---------- */
function aplicarAspecto() {
  const { tema = 'claro', letra = 'normal' } = datos.ajustes;
  document.documentElement.dataset.tema = tema;
  document.documentElement.dataset.letra = letra;
  colorear(ruta().split('/')[0]);
}
const eleccionModalidad = (alElegir) => h('div', { class: 'elige' }, Object.entries(R.MODALIDADES).map(([k, [t, , texto]]) =>
  h('button', { type: 'button', 'aria-pressed': String(datos.ajustes.modalidad === k), onclick: () => alElegir(k) }, h('strong', {}, t), h('span', {}, texto))));
// La primera vez se elige cómo quiere las sugerencias. Se puede cambiar en Perfil.
async function bienvenida() {
  const d = $('#dialogo');
  const k = await abrirDialogo(h('div', {}, h('h2', { tabIndex: -1, autofocus: true }, 'Tu asistente de entrenamiento'), h('p', {}, 'Mira cómo te ha resultado cada ejercicio y te propone el siguiente paso. Tú decides siempre. ¿Cómo lo quieres?'),
    eleccionModalidad((m) => d.close(m)), h('p', { class: 'suave' }, 'Podrás cambiarlo en Perfil.')), 'asistente');
  if (Object.hasOwn(R.MODALIDADES, k)) await intentar(() => ajustar('modalidad', k));
}
async function ajustar(clave, valor) { await D.guardarAjuste(clave, valor); await recargar(); aplicarAspecto(); }

function perfil() {
  const p = datos.ajustes.perfil ?? {}; const medidas = [...datos.medidas].sort((a, b) => b.dia.localeCompare(a.dia)); const ultima = medidas[0];
  let pesoTocado = false; // solo se apunta un peso nuevo si se ha escrito en la casilla
  const campo = (id, texto, props) => [h('label', { htmlFor: id }, texto), h('input', { id, autocomplete: 'off', value: p[id] ?? '', ...props })];
  const sexo = h('select', { id: 'sexo' }, [['', 'Prefiero no decirlo'], ['mujer', 'Mujer'], ['hombre', 'Hombre']].map(([v, t]) => h('option', { value: v, selected: (p.sexo ?? '') === v }, t)));
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { noValidate: true, onsubmit: (ev) => {
    ev.preventDefault();
    const edad = $('#edad').value.trim(); const altura = $('#altura').value.trim();
    const entre = (t, a, b) => !t || (/^\d+$/.test(t) && Number(t) >= a && Number(t) <= b);
    if (!entre(edad, 1, 120)) { error.textContent = 'Escribe la edad en años, por ejemplo 35.'; return; }
    if (!entre(altura, 50, 250)) { error.textContent = 'Escribe la altura en centímetros, por ejemplo 175.'; return; }
    const nuevoPeso = pesoTocado && $('#peso').value.trim() ? C.leerPeso($('#peso').value) : null;
    if (nuevoPeso?.error) { error.textContent = nuevoPeso.error; return; }
    error.textContent = '';
    intentar(async () => {
      if (nuevoPeso) {
        const ahora = new Date(); const iso = ahora.toISOString(); const deHoy = datos.medidas.find((m) => m.dia === hoy());
        await D.guardar('medidas', { ...(deHoy ?? { id: crypto.randomUUID(), creado: iso }), peso: nuevoPeso.valor, fecha: iso, dia: hoy(), modificado: iso });
      }
      await ajustar('perfil', { nombre: $('#nombre').value.trim(), edad, altura, sexo: sexo.value });
      pintar(scrollY); avisar(nuevoPeso ? `Perfil guardado. Peso de hoy: ${R.numero(nuevoPeso.valor)} kg.` : 'Perfil guardado.');
    });
  } }, campo('nombre', 'Nombre', { type: 'text', maxLength: 60 }), h('div', { class: 'pareja tres' },
    h('div', {}, campo('edad', 'Edad', { type: 'text', inputMode: 'numeric', maxLength: 3 })),
    h('div', {}, campo('altura', 'Altura (cm)', { type: 'text', inputMode: 'numeric', maxLength: 3 })),
    h('div', {}, campo('peso', 'Peso (kg)', { type: 'text', inputMode: 'decimal', maxLength: 6, value: ultima ? R.numero(ultima.peso) : '', oninput: () => { pesoTocado = true; } }))),
  h('p', { class: 'suave pista' }, ultima ? `Último peso: ${fechaCorta(ultima.dia).toLowerCase()}. Para comparar bien, pésate siempre en condiciones parecidas.` : 'Cada vez que cambies el peso, se guarda con la fecha de hoy.'),
  h('label', { htmlFor: 'sexo' }, 'Sexo biológico (opcional)'), sexo, error, h('button', { type: 'submit' }, 'Guardar perfil'));

  const opciones = (clave, titulo, lista, defecto) => h('fieldset', { class: 'modos' }, h('legend', {}, titulo), lista.map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String((datos.ajustes[clave] ?? defecto) === v), onclick: (ev) => {
      for (const b of ev.currentTarget.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === ev.currentTarget));
      intentar(() => ajustar(clave, v));
    } }, t)));

  const c = datos.ajustes.ultimaCopia;
  const dias = c ? Math.round((new Date(hoy()) - new Date(R.diaDe(new Date(c)))) / 864e5) : null;
  const cuando = c === undefined ? 'Todavía no has guardado ninguna copia.' : `Última copia: ${dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`}.`;
  const archivo = h('input', { type: 'file', id: 'archivo', accept: 'application/json,.json,text/plain,application/octet-stream', hidden: true, onchange: (ev) => recuperar(ev.target) });
  return [
    h('section', {}, h('h2', {}, 'Tus datos'), form,
      medidas.length ? h('details', {}, h('summary', {}, `Historial de peso (${medidas.length})`), h('ul', { class: 'lista' }, medidas.map((m) => h('li', {}, h('button', { type: 'button', class: 'fila registro', 'aria-haspopup': 'dialog', onclick: () => editarMedida(m) },
        h('strong', { class: 'textos' }, `${R.numero(m.peso)} kg`), h('small', {}, fechaCorta(m.dia))))))) : null),
    h('section', { class: 'asistente' }, h('h2', {}, 'Asistente de entrenamiento'), h('p', {}, 'Te propone cuándo subir de peso según cómo te resulta cada ejercicio. Es orientativo y nunca cambia lo que apuntas.'),
      eleccionModalidad((k) => intentar(async () => { await ajustar('modalidad', k); pintar(scrollY); }))),
    h('section', {}, h('h2', {}, 'Copia de seguridad'), h('p', {}, h('strong', {}, cuando)),
      h('p', { class: 'suave' }, 'Tus datos están solo en este móvil. Envíate la copia por correo o guárdala en otro sitio.'),
      puedeEnviar && !esIOS ? h('button', { type: 'button', onclick: () => intentar(() => sacarCopia(true)) }, 'Enviar la copia') : null,
      h('button', { type: 'button', class: puedeEnviar && !esIOS ? 'sec' : '', onclick: () => intentar(() => sacarCopia(esIOS)) }, 'Guardar una copia'),
      h('button', { type: 'button', class: 'sec', onclick: () => archivo.click() }, 'Recuperar una copia'), archivo),
    h('section', {}, h('h2', {}, 'Aspecto'), opciones('tema', 'Colores', [['claro', 'Claro'], ['oscuro', 'Oscuro']], 'claro'),
      opciones('letra', 'Tamaño de letra', [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muy grande']], 'normal')),
    h('section', {}, h('h2', {}, 'Acerca de'), h('p', {}, `Entreno, versión ${VERSION}. `, h('span', { id: 'offline' }, '')),
      h('p', { class: 'suave' }, 'Fotos de máquinas: SALTER, usadas con permiso y con el tapizado cambiado a azul. Esta app no es de SALTER. Parte de los dibujos: Everkinetic, adaptados, con licencia Creative Commons Atribución-CompartirIgual 4.0 (creativecommons.org/licenses/by-sa/4.0).'),
      h('button', { type: 'button', class: 'sec peligro', onclick: reiniciar }, 'Borrar todos los datos')),
    (comprobarOffline(), ''),
  ];
}
async function comprobarOffline() {
  let bien = false;
  try {
    const c = await caches.open(PREFIJO + VERSION);
    bien = Boolean(navigator.serviceWorker?.controller) && (await Promise.all(ARCHIVOS.map((a) => c.match(a)))).every(Boolean);
  } catch { /* se muestra como no lista */ }
  const el = $('#offline');
  if (el) el.textContent = bien ? 'Lista para usarse sin internet.' : 'Aún no está lista para usarse sin internet. Déjala abierta un momento con conexión.';
}

const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Los Android solo dejan enviar ciertos tipos de archivo; el de texto sí, y la app lo recupera igual.
const archivoCopia = (texto, nombre) => (esIOS ? new File([texto], nombre + '.json', { type: 'application/json' }) : new File([texto], nombre + '.txt', { type: 'text/plain' }));
const puedeEnviar = Boolean(navigator.canShare?.({ files: [archivoCopia('x', 'x')] }));
async function sacarCopia(enviar) {
  const ahora = new Date(); const p = (n) => String(n).padStart(2, '0');
  const texto = JSON.stringify(R.crearCopia({ ...datos, ajustes: { ...datos.ajustes, ultimaCopia: ahora.toISOString() } }, VERSION, ahora));
  const nombre = `copia-entreno-${R.diaDe(ahora)}-${p(ahora.getHours())}${p(ahora.getMinutes())}`;
  let enviada = false;
  if (enviar && puedeEnviar) {
    try { await navigator.share({ files: [archivoCopia(texto, nombre)] }); enviada = true; } catch (e) {
      if (e.name === 'AbortError') { avisar('No se ha enviado la copia.', { mal: true }); return; }
    }
  }
  if (!enviada) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = h('a', { href: url, download: nombre + '.json' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  await ajustar('ultimaCopia', ahora.toISOString());
  if (['perfil', ''].includes(ruta())) pintar(scrollY);
  avisar(enviada ? 'Copia lista. Comprueba que ha llegado a donde la has enviado.' : 'Copia creada. Comprueba que está en Descargas.');
}
async function recuperar(entrada) {
  const archivo = entrada.files[0]; entrada.value = '';
  if (!archivo) return;
  let copia;
  try { copia = R.validarCopia(await archivo.text(), catalogo); } catch (e) { avisar('No se ha cambiado nada: ' + e.message, { mal: true }); return; }
  const f = new Date(copia.creada);
  if (!await confirmar('¿Recuperar esta copia?', `Copia del ${f.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} a las ${hora(copia.creada)}, con ${cuantos(total(copia))}.\n\nSustituirá todo lo que hay ahora en este móvil: ${cuantos(total(datos))}, tu perfil y tus ajustes.`, 'Recuperar')) return;
  await sustituir(copia, `Copia recuperada: ${cuantos(total(copia))}.`);
}
async function sustituir(nuevos, mensaje) {
  const antes = datos;
  await intentar(async () => {
    await D.sustituirTodo(nuevos); await recargar(); aplicarAspecto(); pintar();
    avisar(mensaje, { deshacer: async () => { await D.sustituirTodo(antes); await recargar(); aplicarAspecto(); pintar(); avisar('Todo está como antes.'); } });
  });
}
async function reiniciar() {
  if (await confirmar('¿Borrar todos los datos?', `Se borrarán ${cuantos(total(datos))}, tu perfil y tus ajustes de este móvil.\n\nSolo podrás recuperarlos si has guardado una copia.`, 'Borrar todo', true)) {
    await sustituir({ registros: [], actividades: [], medidas: [], borrados: [], ajustes: {} }, 'Datos borrados.');
  }
}

/* ---------- Arranque ---------- */
async function iniciar() {
  navigator.serviceWorker?.addEventListener('controllerchange', comprobarOffline);
  // Busca una versión nueva en cada apertura; entra la próxima vez que se abra la app.
  navigator.serviceWorker?.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  try {
    const r = await fetch('catalogo.json');
    catalogo = (await r.json()).strength_exercises.map((e) => ({ ...e, name_es: e.name_es.replace(' (denominación provisional)', '') }));
    await recargar();
  } catch (e) {
    pantalla.replaceChildren(h('div', { class: 'proximo' }, h('h2', {}, 'No se han podido abrir tus datos'),
      h('p', {}, 'No se ha borrado nada. Cierra la app del todo y vuelve a abrirla. ' + e.message)));
    return;
  }
  aplicarAspecto();
  pintar();
  if (!datos.ajustes.modalidad) await bienvenida();
}
iniciar();
