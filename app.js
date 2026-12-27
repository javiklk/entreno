import * as R from './reglas.js';
import * as D from './datos.js';
import * as I from './imagenes.js';
import * as C from './cuentas.js';
import * as G from './graficas.js';
import { juntar } from './juntar.js';
import { tabla } from './exportar.js';
import { NOVEDADES } from './novedades.js';

const { VERSION, PREFIJO, ARCHIVOS } = self.APP;
const $ = (s, en = document) => en.querySelector(s);
const pantalla = $('#pantalla');
let base = []; // ejercicios que trae la app
let catalogo = []; // esos y los propios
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
const recargar = async () => { datos = await D.leerTodo(); catalogo = [...base, ...(datos.ajustes.propios ?? [])]; };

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
  const padre = desde.startsWith('cuerpo') ? 'perfil' : desde.startsWith('repetir/') ? 'historial' : /^(ejercicio|grupo)/.test(desde) ? 'gimnasio' : desde === 'gimnasio' || desde.startsWith('deporte/') ? 'actividades' : '';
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

// Cada sección lleva el color de su casilla, y cada deporte el de su foto.
const CABEZAS = { actividades: '#12633f', running: '#2f6690', cycling: '#666a1a', swimming: '#0c7189', historial: '#1f4f86', progreso: '#96480f', perfil: '#8f2a77' };
function colorear(esInicio) {
  const [p, id] = ruta().split('/'); const clave = p === 'deporte' ? id : p === 'cuerpo' ? 'perfil' : p;
  const seccion = esInicio ? 'inicio' : Object.hasOwn(CABEZAS, clave ?? '') ? clave : 'actividades';
  raiz.dataset.seccion = seccion;
  $('meta[name=theme-color]').content = CABEZAS[seccion] ?? (datos.ajustes.tema === 'oscuro' ? '#121815' : '#ffffff');
}
function pintar(y = 0) {
  actual = { ruta: ruta(), n: nivel() };
  const [p, id] = ruta().split('/');
  const e = p === 'ejercicio' ? ejercicio(id) : null; const dep = p === 'deporte' && Object.hasOwn(C.DEPORTES, id ?? '') ? id : null;
  const vistas = {
    '': [null, inicio], actividades: ['Actividades', actividades], gimnasio: ['Gimnasio', gimnasio], 'ejercicio-nuevo': ['Nuevo ejercicio', () => formEjercicio()], 'grupo-nuevo': ['Nuevo grupo', () => formGrupo()],
    historial: ['Historial', historial], progreso: ['Progreso', progreso], perfil: ['Perfil', perfil], cuerpo: ['Peso y medidas', cuerpo],
  };
  const deDia = p === 'repetir' && delDia(id ?? '').length ? id : null;
  const propio = p === 'ejercicio-editar' && ejercicio(id)?.propio ? ejercicio(id) : null; const grupo = p === 'grupo' ? misGrupos().find((g) => g.id === id) : null;
  const [titulo, vista] = propio ? ['Editar ejercicio', () => formEjercicio(propio)] : grupo ? ['Editar grupo', () => formGrupo(grupo)] : deDia ? ['Repetir entrenamiento', () => repetir(deDia)] : e ? [e.name_es, () => ficha(e)] : dep ? [C.DEPORTES[dep].nombre, () => deporte(dep)] : vistas[p] ?? vistas[''];
  colorear(titulo === null);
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
const actividadesDe = (dep) => datos.actividades.filter((a) => a.deporte === dep);
const actividades = () => h('nav', { class: 'tarjetas dos', 'aria-label': 'Actividades' }, tarjeta('gimnasio', 'Gimnasio', 'actividades'),
  Object.entries(C.DEPORTES).map(([k, c]) => { const u = R.ultimo(actividadesDe(k));
    return h('button', { type: 'button', class: 'tarjeta t-' + k, onclick: () => ir('deporte/' + k) }, h('img', { src: `img/inicio-${k}.webp`, alt: '' }), h('span', {}, c.nombre, u ? h('small', {}, `${fechaCorta(u.dia)}: ${C.textoDistancia(k, u.distancia)}`) : null)); }), tarjetaPeso());
function tarjetaPeso() {
  const u = medidasDe('peso')[0];
  return h('button', { type: 'button', class: 'tarjeta t-peso', onclick: () => irACuerpo('peso') }, h('span', {}, 'Tu peso', h('small', {}, u ? `${fechaCorta(u.dia)}: ${R.numero(u.peso)} kg` : 'Peso y otras medidas')), h('b', { 'aria-hidden': 'true' }, '+'));
}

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
    lista.length ? cajaProgreso(null, lista.length > 1 ? G.linea({ nombre: `Evolución de ${c.nombre}`, unidad: c.metros ? 'Metros' : 'Kilómetros', tabla: false, puntos: [...lista].reverse().map((a) => ({ x: Date.parse(a.fecha), valor: c.metros ? a.distancia : a.distancia / 1000, eje: diaMes(a.dia), titulo: C.textoDistancia(dep, a.distancia), detalle: `${diaMes(a.dia)} · ${C.textoRitmo(dep, a.distancia, a.segundos)}` })) }) : null) : '',
    lista.length ? h('section', {}, h('h2', {}, 'Tus datos'), listaCorta(lista.map((a) => h('li', {}, h('button', { type: 'button', class: 'fila registro', 'aria-haspopup': 'dialog', onclick: () => editarActividad(a) },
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

/* ---------- Peso y medidas ---------- */
let medidaVista = 'peso';
const medidasDe = (tipo) => datos.medidas.filter((m) => C.tipoMedida(m) === tipo).sort((a, b) => b.dia.localeCompare(a.dia));
const textoMedida = (m) => { const t = C.tipoMedida(m); return `${R.numero(C.valorMedida(m))} ${C.MEDIDAS[t][1]}`; };
const irACuerpo = (tipo) => { medidaVista = tipo; ir('cuerpo'); };
// Una de cada tipo por día: si ese día ya tenía, se corrige. Devuelve cómo deshacerlo.
async function guardarMedida(tipo, valor, f = new Date()) {
  const dia = R.diaDe(f); const previa = datos.medidas.find((m) => C.tipoMedida(m) === tipo && m.dia === dia); const ahora = new Date().toISOString();
  const m = { ...(previa ?? { id: crypto.randomUUID(), creado: ahora }), ...(tipo === 'peso' ? { peso: valor } : { tipo, valor }), fecha: f.toISOString(), dia, modificado: ahora };
  await D.guardar('medidas', m); await recargar();
  navigator.storage?.persist?.().catch(() => {});
  return { previa, deshacer: async () => { if (previa) await D.guardar('medidas', previa); else await D.borrar('medidas', m.id); await recargar(); pintar(scrollY); } };
}
const graficaMedida = (tipo, lista, conTabla) => G.linea({ nombre: `Evolución: ${C.MEDIDAS[tipo][0]}`, unidad: { kg: 'Kilos', cm: 'Centímetros', '%': 'Tanto por ciento' }[C.MEDIDAS[tipo][1]], tabla: conTabla,
  puntos: [...lista].reverse().map((m) => ({ x: C.enMs(m.dia), valor: C.valorMedida(m), eje: diaMes(m.dia), titulo: textoMedida(m), detalle: diaMes(m.dia, true) })) });
function mediaPeso() {
  const media = C.mediaSemana(medidasDe('peso'), hoy());
  return media === null ? null : h('p', { class: 'suave' }, `Media de los últimos 7 días: ${R.numero(Math.round(media * 10) / 10)} kg.`);
}
function cuerpo() {
  const tipo = medidaVista; const [nombre, unidad] = C.MEDIDAS[tipo]; const lista = medidasDe(tipo);
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Qué quieres apuntar' }, Object.entries(C.MEDIDAS).map(([k, [t]]) => h('button', { type: 'button', 'aria-pressed': String(k === tipo), onclick: () => { medidaVista = k; pintar(); } }, t)));
  const campo = h('input', { id: 'c-valor', type: 'text', inputMode: 'decimal', autocomplete: 'off', maxLength: 6 }); const inicial = new Date(); const fecha = campoFecha('c-fecha', inicial); const error = h('p', { class: 'error', role: 'alert' });
  let guardando = false;
  const form = h('form', { noValidate: true, onsubmit: async (ev) => {
    ev.preventDefault(); if (guardando) return;
    const { valor, error: fallo } = C.leerMedida(tipo, campo.value); if (fallo) { error.textContent = fallo; campo.focus(); return; }
    const { fecha: f, error: mal } = leerFecha(fecha, inicial); if (mal) { error.textContent = mal; return; }
    guardando = true;
    await intentar(async () => { const { previa, deshacer } = await guardarMedida(tipo, valor, f === inicial ? new Date() : f); pintar();
      avisar(previa ? `Ese día ya tenías ${textoMedida(previa)}. Ahora pone ${R.numero(valor)} ${unidad}.` : `Apuntado: ${R.numero(valor)} ${unidad}.`, { deshacer }); });
    guardando = false;
  } }, h('label', { htmlFor: 'c-valor', class: 'primero' }, `${nombre} (${unidad})`), campo,
  h('p', { class: 'suave pista' }, lista[0] ? `Último: ${textoMedida(lista[0])}, ${fechaCorta(lista[0].dia).toLowerCase()}.` : 'Es voluntario. Apúntalo cuando quieras.'),
  h('details', { class: 'mas' }, h('summary', {}, 'Es de otro día'), h('label', { htmlFor: 'c-fecha' }, 'Fecha y hora'), fecha), error, h('button', { type: 'submit' }, 'Guardar'));
  return [chips, form, lista.length ? h('div', { class: 'datos' }, bloque('peso', '📈', nombre, tipo === 'peso' ? mediaPeso() : null, lista.length > 1 ? graficaMedida(tipo, lista, false) : h('p', { class: 'suave' }, 'Cuando lo apuntes otro día, aquí verás la gráfica.')),
    h('h2', {}, 'Tus datos'), listaCorta(lista.map((m) => h('li', {}, h('button', { type: 'button', class: 'fila registro', 'aria-haspopup': 'dialog', onclick: () => editarMedida(m) }, h('strong', { class: 'textos' }, textoMedida(m)), h('small', {}, fechaCorta(m.dia)))))),
    h('p', { class: 'suave pista' }, 'Para comparar bien, mídete siempre en condiciones parecidas.')) : ''];
}

/* ---------- Progreso ---------- */
let periodo = 'tres'; let grupoVisto = null; let serieVista = null;
const diaMes = (dia, conAnio) => new Date(dia + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: conAnio ? 'numeric' : undefined });
const nombreMes = (dia, forma = 'long') => new Date(dia + 'T12:00').toLocaleDateString('es-ES', { month: forma });
const veces = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function progreso() {
  if (!datos.registros.length && !datos.actividades.length && !datos.medidas.length) return h('div', { class: 'proximo' }, h('h2', {}, 'Aún no hay nada que mostrar'),
    h('p', {}, 'Cuando apuntes ejercicios, deportes o tu peso, aquí verás cómo evolucionas.'), h('button', { type: 'button', onclick: () => ir('actividades') }, 'Ir a Actividades'));
  const caja = h('div', {});
  const llenar = () => caja.replaceChildren(...contenidoProgreso());
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' }, Object.entries(C.PERIODOS).map(([k, [t]]) => h('button', { type: 'button', 'aria-pressed': String(k === periodo), onclick: (ev) => {
    periodo = k; for (const b of chips.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget)); llenar(); } }, t)));
  llenar();
  return [chips, caja];
}
// Cada bloque de Progreso tiene su color, su icono y su título, para distinguirlos de un vistazo.
const bloque = (clase, icono, titulo, ...x) => h('section', { class: 'bloque b-' + clase }, h('h2', {}, h('span', { 'aria-hidden': 'true' }, icono), titulo), h('div', { class: 'dentro' }, ...x));
const unidadDe = (e) => (R.esNivel(e) ? 'Nivel de la polea' : R.esAsistida(e) ? 'Kilos de ayuda: cuanto más abajo, mejor' : R.conBarra(e) ? 'Kilos de discos, sin la barra' : 'Kilos');
// Se elige el grupo muscular y se pasa de un ejercicio a otro deslizando.
function evolucion(series) {
  const grupos = R.GRUPOS.filter((g) => series.some((s) => R.gruposDe(s.e).includes(g)));
  if (!grupos.includes(grupoVisto)) { grupoVisto = grupos.find((g) => g === series[0].e.primary_group) ?? grupos[0]; serieVista = null; }
  const caja = h('div', {});
  const hoja = (s) => {
    return h('div', { class: 'hoja' }, h('button', { type: 'button', class: 'cual', 'aria-label': `Abrir ${s.nombre}`, onclick: () => ir('ejercicio/' + s.e.id) }, mini(s.e), h('span', { class: 'textos' }, h('strong', {}, s.e.name_es), s.modo ? h('small', {}, R.MODOS[s.modo]) : null), h('span', { class: 'flecha', 'aria-hidden': 'true' }, '›')),
      G.linea({ nombre: `Evolución de ${s.nombre}`, unidad: unidadDe(s.e), arrastrar: false,
        puntos: puntosDe(s.e, s.dias) }));
  };
  const llenar = () => {
    const lista = series.filter((s) => R.gruposDe(s.e).includes(grupoVisto)); let i = Math.max(0, lista.findIndex((s) => s.clave === serieVista));
    const tira = h('div', { class: 'tira' }, lista.map(hoja));
    const cuenta = h('span', { 'aria-live': 'polite' }); const mover = (k) => tira.scrollTo({ left: k * tira.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const antes = h('button', { type: 'button', 'aria-label': 'Ejercicio anterior', onclick: () => mover(i - 1) }, '‹'); const despues = h('button', { type: 'button', 'aria-label': 'Ejercicio siguiente', onclick: () => mover(i + 1) }, '›');
    const marcar = () => { cuenta.textContent = `${i + 1} de ${lista.length}`; antes.disabled = i === 0; despues.disabled = i === lista.length - 1; serieVista = lista[i].clave; };
    tira.addEventListener('scroll', () => { if (!tira.clientWidth) return; const k = Math.min(lista.length - 1, Math.max(0, Math.round(tira.scrollLeft / tira.clientWidth))); if (k !== i) { i = k; marcar(); } }, { passive: true });
    caja.dataset.g = R.GRUPOS.indexOf(grupoVisto);
    marcar();
    caja.replaceChildren(...[lista.length > 1 ? h('div', { class: 'pasar' }, antes, cuenta, despues) : null, tira].filter(Boolean));
    if (i) queueMicrotask(() => { tira.scrollLeft = i * tira.clientWidth; }); // al volver de un ejercicio, sigue en el mismo
  };
  const chips = h('div', { class: 'grupos', role: 'group', 'aria-label': 'Grupo muscular' }, grupos.map((g) => h('button', { type: 'button', 'data-g': R.GRUPOS.indexOf(g), 'aria-pressed': String(g === grupoVisto), onclick: (ev) => {
    grupoVisto = g; serieVista = null; for (const b of chips.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget)); llenar(); } }, g)));
  llenar();
  return [chips, caja];
}
function contenidoProgreso() {
  const desde = C.desdeDia(periodo, hoy()); const regs = datos.registros.filter((r) => r.dia >= desde);
  const f = C.frecuencia(datos, periodo, hoy()); const series = C.series(catalogo, datos.registros, desde); const cambios = C.cambios(series); const dep = C.totalesDeporte(datos.actividades, desde);
  const cifra = (n, t) => h('div', {}, h('dd', {}, String(n)), h('dt', {}, t));
  const salida = [h('dl', { class: 'cifras grandes' }, cifra(C.diasActivos(datos, desde).size, 'días con actividad'), cifra(regs.length, regs.length === 1 ? 'registro de gimnasio' : 'registros de gimnasio'))];
  if (f.tramos.length) salida.push(bloque('dias', '⚡', `Días activos por ${f.por}`, G.barras({ nombre: `Días activos por ${f.por}`, puntos: f.tramos.map((t, i) => ({ x: i, valor: t.valor, eje: f.por === 'mes' ? nombreMes(t.dia, 'short') : diaMes(t.dia),
    titulo: veces(t.valor, 'día', 'días'), detalle: f.por === 'mes' ? `${nombreMes(t.dia)} de ${t.dia.slice(0, 4)}` : `Semana del ${diaMes(t.dia)}` })) })));
  if (series.length) {
    salida.push(bloque('evolucion', '📈', 'Evolución por ejercicio', evolucion(series)));
    const top = series.slice(0, 5); const max = top[0].dias.length;
    salida.push(bloque('top', '💪', 'Lo que más haces', h('ul', { class: 'ranking fotos' }, top.map((x) => h('li', {}, mini(x.e), h('span', {}, x.nombre), h('strong', {}, veces(x.dias.length, 'día', 'días')), h('meter', { min: 0, max, value: x.dias.length, 'aria-hidden': 'true' }))))));
    const fila = (x) => { const como = Math.sign(x.mejora);
      return h('li', {}, h('span', {}, x.nombre), h('strong', { class: 'cambio ' + (como > 0 ? 'mejor' : como < 0 ? 'peor' : '') }, `${x.dif > 0 ? '+' : x.dif < 0 ? '−' : ''}${R.numero(Math.abs(x.dif))} ${R.esNivel(x.e) ? (Math.abs(x.dif) === 1 ? 'nivel' : 'niveles') : 'kg'}`),
        h('small', {}, `${como > 0 ? 'Mejor' : como < 0 ? 'Peor' : 'Igual'}: de ${R.textoValor(x.e, x.de)} a ${R.textoValor(x.e, x.a)}`)); };
    salida.push(bloque('cambios', '🏆', 'Cuánto has cambiado', h('p', { class: 'suave' }, 'Del primer al último día de este periodo, en los ejercicios que has hecho al menos 3 días. Arriba, los que más han mejorado.'),
      cambios.length ? h('ul', { class: 'ranking' }, (cambios.length > 6 ? [...cambios.slice(0, 3), null, ...cambios.slice(-3)] : cambios).map((x) => (x ? fila(x) : h('li', { class: 'corte suave' }, 'Los que menos')))) : h('p', {}, 'Todavía no hay ninguno con 3 días en este periodo.')));
  }
  const pesos = medidasDe('peso').filter((m) => m.dia >= desde); const otras = Object.keys(C.MEDIDAS).filter((t) => t !== 'peso' && medidasDe(t).length);
  salida.push(bloque('peso', '⚖️', 'Tu peso', mediaPeso(), pesos.length ? graficaMedida('peso', pesos, true) : h('p', { class: 'suave' }, medidasDe('peso').length ? 'No hay ninguno en este periodo.' : 'Todavía no has apuntado ninguno.'),
    otras.length ? h('ul', { class: 'ranking' }, otras.map((t) => h('li', {}, h('span', {}, C.MEDIDAS[t][0]), h('strong', {}, textoMedida(medidasDe(t)[0])), h('small', {}, fechaCorta(medidasDe(t)[0].dia))))) : null,
    h('button', { type: 'button', class: 'sec', onclick: () => irACuerpo('peso') }, 'Apuntar peso o medidas')));
  if (dep.length) salida.push(bloque('deportes', '🏅', 'Otros deportes', h('ul', { class: 'ranking deportes' }, dep.map((t) => h('li', { class: 'c-' + t.dep }, h('span', {}, `${C.DEPORTES[t.dep].emoji} ${C.DEPORTES[t.dep].nombre}`), h('strong', {}, C.textoDistancia(t.dep, t.distancia)), h('small', {}, `${veces(t.veces, 'vez', 'veces')} · ${C.textoTiempo(t.segundos)}`))))));
  const [antes, ahora] = C.meses(datos, hoy()); const deps = Object.keys(C.DEPORTES).filter((k) => [antes, ahora].some((m) => m.deportes.some((t) => t.dep === k)));
  const linea = (t, v) => h('tr', {}, h('th', { scope: 'row' }, t), h('td', {}, v(antes)), h('td', {}, v(ahora)));
  salida.push(bloque('meses', '🗓️', 'Este mes y el anterior', h('p', { class: 'suave' }, 'El mes actual cuenta solo hasta hoy.'), h('table', { class: 'compara' }, h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, nombreMes(antes.dia, 'short')), h('th', { scope: 'col' }, nombreMes(ahora.dia, 'short')))),
    h('tbody', {}, linea('Días con actividad', (m) => String(m.dias)), linea('Ejercicios de gimnasio', (m) => String(m.ejercicios)), deps.map((k) => linea(C.DEPORTES[k].nombre, (m) => { const t = m.deportes.find((x) => x.dep === k); return t ? C.textoDistancia(k, t.distancia) : '–'; }))))));
  return salida;
}

/* ---------- Catálogo ---------- */
const mini = (e) => I.miniatura(e)
  ? h('img', { class: 'mini', src: I.miniatura(e), alt: '', width: 104, height: 104 })
  : h('span', { class: 'mini vacia', 'aria-hidden': 'true' }, e.primary_group.slice(0, 2));
function filaEjercicio(e) {
  const u = R.ultimo(registrosDe(e.id)); const hecho = u?.dia === hoy();
  return h('li', {}, h('button', { type: 'button', class: hecho ? 'fila hecho' : 'fila', 'data-ejercicio': e.id, onclick: () => ir('ejercicio/' + e.id) }, mini(e),
    h('span', { class: 'textos' }, h('strong', {}, e.name_es),
      hecho ? h('small', { class: 'sello' }, `✓ Hecho hoy: ${R.textoValor(e, u.valor)}`)
        : h('small', {}, u ? `${fechaCorta(u.dia)}: ${R.textoValor(e, u.valor)}` : 'Sin registros'))));
}
function gimnasio() {
  const lista = h('div', {}); const g = datos.ajustes.repetir;
  const plan = g?.dia === hoy() && typeof g.de === 'string' ? planDe(g.de) : []; const hechos = plan.filter((x) => x.hecho).length;
  const seguir = hechos < plan.length ? h('button', { type: 'button', class: 'sec seguir', onclick: () => ir('repetir/' + g.de) }, `Sigue con tu entrenamiento: ${hechos} de ${plan.length} ›`) : '';
  const llenar = () => {
    const mio = misGrupos().find((x) => 'g:' + x.id === filtro);
    if (mio) {
      const suyos = catalogo.filter((e) => mio.ejercicios.includes(e.id));
      lista.replaceChildren(...R.GRUPOS.filter((m) => suyos.some((e) => e.primary_group === m)).map((m) => h('section', {}, h('h2', { class: 'grupo', 'data-g': R.GRUPOS.indexOf(m) }, m), h('ul', { class: 'lista' }, suyos.filter((e) => e.primary_group === m).map(filaEjercicio)))),
        h('button', { type: 'button', class: 'sec', onclick: () => ir('grupo/' + mio.id) }, 'Editar este grupo'));
      return;
    }
    if (filtro.startsWith('g:')) filtro = 'Todos'; // el grupo ya no existe
    const grupos = filtro === 'Todos' ? R.GRUPOS : [filtro];
    lista.replaceChildren(...grupos.map((g) => h('section', {}, h('h2', { class: 'grupo', 'data-g': R.GRUPOS.indexOf(g) }, g),
      // Con «Todos», cada ejercicio sale una vez, en su grupo principal.
      h('ul', { class: 'lista' }, catalogo.filter((e) => filtro === 'Todos' ? e.primary_group === g : R.gruposDe(e).includes(g)).map(filaEjercicio)))));
  };
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Grupo muscular' }, [['Todos', 'Todos'], ...misGrupos().map((x) => ['g:' + x.id, '★ ' + x.nombre]), ...R.GRUPOS.map((x) => [x, x])].map(([g, texto]) =>
    h('button', { type: 'button', 'data-g': R.GRUPOS.indexOf(g), 'aria-pressed': String(filtro === g), onclick: (ev) => {
      filtro = g;
      for (const b of chips.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget));
      llenar(); scrollTo(0, 0);
    } }, texto)));
  const crear = h('div', { class: 'crear' }, h('button', { type: 'button', class: 'sec', onclick: () => ir('ejercicio-nuevo') }, '+ Ejercicio'), h('button', { type: 'button', class: 'sec', onclick: () => ir('grupo-nuevo') }, '+ Grupo'));
  if (filtro.startsWith('g:') && !misGrupos().some((x) => 'g:' + x.id === filtro)) { filtro = 'Todos'; chips.firstChild.setAttribute('aria-pressed', 'true'); }
  llenar();
  return [chips, seguir, crear, lista];
}

/* ---------- Ejercicios y grupos propios ---------- */
const misGrupos = () => datos.ajustes.grupos ?? [];
const nuevoId = (prefijo) => prefijo + crypto.randomUUID().slice(0, 12);
function formEjercicio(e) {
  const rs = e ? registrosDe(e.id) : []; const niv = e?.assistance_levels_kg; const n = (x) => (x ? R.numero(x) : '');
  let tipo = e?.measurement_type ?? 'machine_weight'; let imagen = e?.imagen ?? null;
  const texto = (id, valor, props = {}) => h('input', { id: 'p-' + id, type: 'text', autocomplete: 'off', inputMode: 'decimal', maxLength: 6, value: valor, ...props });
  const campos = { nombre: texto('nombre', e?.name_es ?? '', { inputMode: 'text', maxLength: 60, placeholder: 'Sentadilla con barra' }), paso: texto('paso', ''), min: texto('min', niv ? n(niv[0]) : ''), max: texto('max', niv ? n(niv.at(-1)) : '') };
  campos.paso.value = e ? (niv ? n(niv.length > 1 ? niv[1] - niv[0] : 1) : R.esNivel(e) ? n(e.kg_per_level) : n(e.increment)) : R.TIPOS_PESO[tipo][2];
  const grupo = h('select', { id: 'p-grupo' }, R.GRUPOS.map((g) => h('option', { value: g, selected: g === (e?.primary_group ?? filtro) }, g)));
  const como = h('select', { id: 'p-tipo', disabled: rs.length > 0, onchange: () => { tipo = como.value; campos.paso.value = R.TIPOS_PESO[tipo][2]; ajustarTipo(); } }, Object.entries(R.TIPOS_PESO).map(([k, [t]]) => h('option', { value: k, selected: k === tipo }, t)));
  const ayuda = h('p', { class: 'suave pista' }); const nombrePaso = h('label', { htmlFor: 'p-paso' }); const pistaPaso = h('p', { class: 'suave pista' });
  const extremos = h('div', { class: 'pareja' }, h('div', {}, h('label', { htmlFor: 'p-min' }, 'Ayuda más baja'), campos.min), h('div', {}, h('label', { htmlFor: 'p-max' }, 'Ayuda más alta'), campos.max));
  const ajustarTipo = () => {
    const asistida = tipo === 'assistance_level'; const polea = tipo === 'cable_stack_level';
    ayuda.textContent = R.TIPOS_PESO[tipo][1] + (rs.length ? ' No se puede cambiar porque ya has apuntado algo.' : '');
    extremos.hidden = !asistida; nombrePaso.textContent = polea ? 'Kilos de cada nivel' : 'De cuánto en cuánto va (kg)';
    const escala = asistida ? R.escalaAyuda(campos.min.value, campos.max.value, campos.paso.value) : null;
    pistaPaso.textContent = asistida ? (escala ? `Podrás elegir: ${escala.map(R.numero).join(' · ')}` : 'Mira los números de la máquina.') : polea ? 'Lo pone en las placas de la polea.' : 'El asistente lo usa para decirte cuánto subir. Si no lo sabes, déjalo vacío.';
  };
  for (const c of [campos.min, campos.max, campos.paso]) c.addEventListener('input', ajustarTipo);
  ajustarTipo();
  const nombreImagen = (x) => I.usos(x).map((id) => ejercicio(id)?.name_es).filter(Boolean).join(', ');
  const tira = h('div', { class: 'galeria', role: 'group', 'aria-label': 'Imagen' }, [null, ...I.galeria()].map((x) => h('button', { type: 'button', 'aria-pressed': String(x === imagen), 'aria-label': x ? `Imagen de ${nombreImagen(x)}` : 'Sin imagen', onclick: (ev) => {
    imagen = x; for (const b of tira.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget)); } }, x ? h('img', { src: `img/${x}-mini.webp`, alt: '', loading: 'lazy', width: 96, height: 96 }) : 'Sin imagen')));
  const error = h('p', { class: 'error', role: 'alert' });
  for (const c of Object.values(campos)) c.addEventListener('input', () => { error.textContent = ''; });
  const guardar = async () => {
    const { ejercicio: nuevo, error: fallo, campo } = R.crearPropio({ nombre: campos.nombre.value, grupo: grupo.value, tipo, paso: campos.paso.value, min: campos.min.value, max: campos.max.value, imagen }, e?.id ?? nuevoId('MIO-'),
      { nombres: catalogo.filter((x) => x.id !== e?.id).map((x) => x.name_es), usados: rs.map((r) => r.valor) });
    error.textContent = fallo ?? '';
    if (fallo) { campos[campo].focus(); return; }
    const propios = datos.ajustes.propios ?? [];
    if (await intentar(async () => { await ajustar('propios', e ? propios.map((x) => (x.id === e.id ? nuevo : x)) : [...propios, nuevo]); return true; }) !== true) return;
    if (e) volver(); else { history.replaceState({ n: nivel() }, '', '#/ejercicio/' + nuevo.id); animar('avanza', () => pintar()); }
    if (e) avisar('Cambios guardados.');
  };
  const borrar = async () => {
    if (!await confirmar('¿Borrar este ejercicio?', rs.length ? `Se borrará «${e.name_es}» y todo lo que has apuntado en él: ${cuantos(rs.length)}.` : `Se borrará «${e.name_es}».`, 'Borrar', true)) return;
    const antes = datos; const fecha = new Date().toISOString();
    const despues = { ...datos, registros: datos.registros.filter((r) => r.ejercicio !== e.id), borrados: [...datos.borrados, ...rs.map((r) => ({ id: r.id, fecha })), { id: e.id, fecha }],
      ajustes: { ...datos.ajustes, propios: datos.ajustes.propios.filter((x) => x.id !== e.id), grupos: misGrupos().map((g) => ({ ...g, ejercicios: g.ejercicios.filter((x) => x !== e.id) })) } };
    await intentar(async () => {
      await D.sustituirTodo(despues); await recargar();
      if (nivel() >= 2) history.go(-2); else { history.replaceState({ n: 0 }, '', '#/gimnasio'); pintar(); }
      avisar('Ejercicio borrado.', { deshacer: async () => { await D.sustituirTodo(antes); await recargar(); pintar(scrollY); } });
    });
  };
  return [h('label', { htmlFor: 'p-nombre', class: 'primero' }, 'Nombre'), campos.nombre, h('label', { htmlFor: 'p-grupo' }, 'Grupo muscular'), grupo, h('label', { htmlFor: 'p-tipo' }, 'Con qué se hace'), como, ayuda, extremos, nombrePaso, campos.paso, pistaPaso,
    h('p', { class: 'pregunta' }, 'Imagen'), h('p', { class: 'suave pista' }, 'Elige la que más se parezca.'), tira, error,
    h('button', { type: 'button', onclick: guardar }, e ? 'Guardar cambios' : 'Crear ejercicio'), e ? h('button', { type: 'button', class: 'sec peligro', onclick: borrar }, 'Borrar ejercicio') : ''];
}
function formGrupo(g) {
  const elegidos = new Set(g?.ejercicios ?? []); const nombre = h('input', { id: 'g-nombre', type: 'text', autocomplete: 'off', maxLength: 30, value: g?.nombre ?? '', placeholder: 'Pecho y tríceps' });
  const error = h('p', { class: 'error', role: 'alert' }); const guardarBoton = h('button', { type: 'button', onclick: () => guardar() });
  const contar = () => { guardarBoton.textContent = elegidos.size ? `Guardar grupo (${elegidos.size})` : 'Guardar grupo'; };
  const bloqueGrupo = (m) => {
    const suyos = catalogo.filter((e) => R.gruposDe(e)[0] === m); const casillas = suyos.map((e) => h('input', { type: 'checkbox', checked: elegidos.has(e.id), onchange: (ev) => { if (ev.target.checked) elegidos.add(e.id); else elegidos.delete(e.id); poner(); } }));
    const todos = h('button', { type: 'button', onclick: () => { const marcar = !casillas.every((c) => c.checked); casillas.forEach((c, i) => { c.checked = marcar; if (marcar) elegidos.add(suyos[i].id); else elegidos.delete(suyos[i].id); }); poner(); } });
    const poner = () => { todos.textContent = casillas.every((c) => c.checked) ? 'Quitar todos' : 'Marcar todos'; todos.setAttribute('aria-label', `${todos.textContent}: ${m}`); contar(); error.textContent = ''; };
    poner();
    return h('section', { 'data-g': R.GRUPOS.indexOf(m) }, h('div', { class: 'cabeza' }, h('h2', { class: 'grupo' }, m), todos), h('ul', { class: 'lista' }, suyos.map((e, i) => h('li', {}, h('label', { class: 'fila marcable' }, mini(e), h('span', { class: 'textos' }, e.name_es), casillas[i])))));
  };
  const guardar = async () => {
    const t = nombre.value.trim().replace(/\s+/g, ' '); const otros = misGrupos().filter((x) => x.id !== g?.id);
    const fallo = !t ? 'Escribe un nombre para el grupo.' : [...R.GRUPOS, 'Todos', ...otros.map((x) => x.nombre)].some((x) => x.toLowerCase() === t.toLowerCase()) ? 'Ya hay un grupo con ese nombre.' : !elegidos.size ? 'Marca al menos un ejercicio.' : '';
    error.textContent = fallo; if (fallo) { (elegidos.size || !t ? nombre : error).scrollIntoView({ block: 'center' }); if (!t) nombre.focus(); return; }
    const nuevo = { id: g?.id ?? nuevoId('g-'), nombre: t, ejercicios: [...elegidos] };
    if (await intentar(async () => { await ajustar('grupos', g ? misGrupos().map((x) => (x.id === g.id ? nuevo : x)) : [...misGrupos(), nuevo]); return true; }) !== true) return;
    filtro = 'g:' + nuevo.id; volver(); avisar('Grupo guardado.');
  };
  const borrar = async () => {
    if (!await confirmar('¿Borrar este grupo?', `Se borrará el grupo «${g.nombre}». Los ejercicios y lo que has apuntado se quedan como están.`, 'Borrar', true)) return;
    const antes = datos;
    await intentar(async () => {
      await D.sustituirTodo({ ...datos, borrados: [...datos.borrados, { id: g.id, fecha: new Date().toISOString() }], ajustes: { ...datos.ajustes, grupos: misGrupos().filter((x) => x.id !== g.id) } }); await recargar();
      filtro = 'Todos'; volver(); avisar('Grupo borrado.', { deshacer: async () => { await D.sustituirTodo(antes); await recargar(); pintar(scrollY); } });
    });
  };
  contar();
  return [h('label', { htmlFor: 'g-nombre', class: 'primero' }, 'Nombre del grupo'), nombre, h('p', { class: 'suave pista' }, 'Marca los ejercicios que quieres tener juntos.'), h('div', { class: 'grupos-lista' }, R.GRUPOS.map(bloqueGrupo)),
    g ? h('button', { type: 'button', class: 'sec peligro', onclick: borrar }, 'Borrar grupo') : '', h('div', { class: 'fijo' }, error, guardarBoton)];
}

/* ---------- Repetir un entrenamiento ---------- */
const delDia = (dia) => [...datos.registros, ...datos.actividades].filter((r) => r.dia === dia).sort((a, b) => a.fecha.localeCompare(b.fecha));
// Solo recupera qué se hizo, en el mismo orden. Los pesos antiguos nunca se copian.
const planDe = (dia) => [...new Set(delDia(dia).map((r) => r.ejercicio ?? r.deporte))].map((id) => ({ id, deporte: Object.hasOwn(C.DEPORTES, id), hecho: delDia(hoy()).some((r) => (r.ejercicio ?? r.deporte) === id) }));
const diaLargo = (dia) => new Date(dia + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: dia.slice(0, 4) === hoy().slice(0, 4) ? undefined : 'numeric' });
const nombreDia = (dia) => { const n = datos.ajustes.nombres?.[dia]; return typeof n === 'string' ? n : ''; };
function repetir(dia) {
  const plan = planDe(dia); const hechos = plan.filter((x) => x.hecho).length; const fin = hechos === plan.length;
  return [h('div', { class: 'proximo plan' }, h('h2', {}, nombreDia(dia) || `Lo del ${diaLargo(dia)}`),
    h('p', { class: 'suave' }, fin ? '¡Entrenamiento completo! 🎉' : 'Pulsa cada uno y apunta el peso de hoy, en el orden que quieras.'),
    h('p', {}, h('strong', {}, `${hechos} de ${plan.length} hechos`)), h('meter', { min: 0, max: plan.length, value: hechos, 'aria-hidden': 'true' })),
  h('ul', { class: 'lista' }, plan.map((x) => { if (!x.deporte) return filaEjercicio(ejercicio(x.id));
    const c = C.DEPORTES[x.id]; const u = R.ultimo(actividadesDe(x.id));
    return h('li', {}, h('button', { type: 'button', class: x.hecho ? 'fila hecho' : 'fila', onclick: () => ir('deporte/' + x.id) }, h('span', { class: 'mini vacia emoji', 'aria-hidden': 'true' }, c.emoji),
      h('span', { class: 'textos' }, h('strong', {}, c.nombre), h('small', { class: x.hecho ? 'sello' : '' }, `${x.hecho ? '✓ Hecho hoy' : fechaCorta(u.dia)}: ${C.textoDistancia(x.id, u.distancia)}`)))); })),
  fin ? h('button', { type: 'button', onclick: () => ir('historial') }, 'Ver el ticket de hoy') : ''];
}
async function ponerNombre(dia) {
  const d = $('#dialogo'); const campo = h('input', { id: 'nombre-dia', type: 'text', maxLength: 40, autocomplete: 'off', value: nombreDia(dia), placeholder: 'Pecho y tríceps' });
  const que = await abrirDialogo(h('form', { noValidate: true, onsubmit: (ev) => { ev.preventDefault(); d.close('si'); } }, h('h2', {}, 'Nombre del entrenamiento'), h('p', { class: 'suave' }, diaLargo(dia)),
    h('label', { htmlFor: 'nombre-dia' }, 'Nombre'), campo, h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'sec', onclick: () => d.close('no') }, 'Cancelar'), h('button', { type: 'submit' }, 'Guardar'))));
  if (que !== 'si') return;
  const nombres = { ...datos.ajustes.nombres }; const nuevo = campo.value.trim();
  if (nuevo) nombres[dia] = nuevo; else delete nombres[dia];
  await intentar(async () => { await ajustar('nombres', nombres); pintar(scrollY); });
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
// Los más recientes a la vista y, si hay muchos, el resto se abre aparte.
const VISIBLES = 5;
function listaCorta(filas) {
  return [h('ul', { class: 'lista' }, filas.slice(0, VISIBLES)), filas.length > VISIBLES ? h('details', { class: 'mas' }, h('summary', {}, `Ver ${filas.length - VISIBLES} más`), h('ul', { class: 'lista' }, filas.slice(VISIBLES))) : null];
}
const puntosDe = (e, dias) => { const anios = dias[0].dia.slice(0, 4) !== dias.at(-1).dia.slice(0, 4);
  return dias.map((d) => ({ x: C.enMs(d.dia), valor: d.valor, eje: diaMes(d.dia), titulo: R.textoValor(e, d.valor), detalle: `${diaMes(d.dia, anios)} · ${R.VALORACIONES[d.valoracion][1]}` })); };
const cajaProgreso = (g, grafica) => h('section', { class: 'bloque b-evolucion', 'data-g': g }, h('h2', {}, h('span', { 'aria-hidden': 'true' }, '📈'), 'Tu progreso'), h('div', { class: 'dentro' }, grafica ?? h('p', { class: 'suave' }, 'Cuando lo hagas otro día, aquí verás la gráfica.')));
function progresoEjercicio(e, rs) {
  const dias = R.resultadosPorDia(e, rs);
  return h('div', { class: 'datos' }, cajaProgreso(R.GRUPOS.indexOf(e.primary_group), dias.length > 1 ? G.linea({ nombre: `Evolución de ${e.name_es}`, unidad: unidadDe(e), tabla: false, puntos: puntosDe(e, dias) }) : null),
    h('h2', {}, 'Tus datos'), listaCorta([...rs].sort(R.recientesPrimero).map((r) => filaRegistro(r, false))));
}
function ficha(e) {
  const caja = h('div', {});
  let modo = R.tieneModos(e) ? R.ultimo(registrosDe(e.id))?.modo ?? 'dos' : null;
  const modelo = e.equipment_model ? `${e.equipment_model}${e.equipment_model_status === 'probable' ? ' (modelo por confirmar)' : ''}` : e.equipment;
  const vistas = [[I.foto(e), e.propio ? `Imagen elegida para ${e.name_es}` : `Foto de la máquina: ${e.equipment}`, 'Máquina'], [I.dibujo(e), `Dibujo del movimiento: ${e.name_es}`, 'Movimiento']].filter(([src]) => src);
  const carrusel = h('div', { class: 'carrusel' }, vistas.map(([src, alt]) =>
    h('button', { type: 'button', 'aria-label': `Ampliar. ${alt}`, onclick: () => ampliar(src, alt) }, h('img', { src, alt: '' }))));
  const pestanas = vistas.length < 2 ? null : h('div', { class: 'pestanas', role: 'group', 'aria-label': 'Imagen' }, vistas.map(([, , t], i) =>
    h('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: () => carrusel.scrollTo({ left: i * carrusel.clientWidth, behavior: 'smooth' }) }, t)));
  carrusel.addEventListener('scroll', () => {
    const i = Math.round(carrusel.scrollLeft / carrusel.clientWidth);
    [...pestanas?.children ?? []].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  }, { passive: true });
  const cabecera = h('div', { class: 'cabecera' }, vistas.length ? h('div', { class: 'marco' }, carrusel, pestanas) : null, h('p', { class: 'suave' }, `${R.gruposDe(e).join(' y ')} · ${modelo}`), e.muscles_es ? h('p', { class: 'musculos' }, h('strong', {}, 'Trabaja: '), e.muscles_es + '.') : null);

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
      rs.length ? progresoEjercicio(e, rs) : null].filter(Boolean));
  };
  llenar();
  return [cabecera, caja, e.propio ? h('button', { type: 'button', class: 'sec', onclick: () => ir('ejercicio-editar/' + e.id) }, 'Editar este ejercicio') : ''];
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
  const cuerpoDia = datos.medidas.filter((x) => x.dia === dia); const n = new Set(rs.map((r) => r.ejercicio ?? r.id)).size; const cosa = rs.some((r) => r.deporte) ? 'actividad' : 'ejercicio';
  return h('section', { class: 'ticket' }, h('div', { class: 'papel' },
    h('h2', { class: 'dia' }, h('span', { class: 'numero' }, String(d)), h('span', {}, h('span', {}, ['Hoy', 'Ayer'].includes(corta) ? `${corta}, ${semana}` : semana), h('small', {}, mes)),
      h('small', { class: 'total' }, !n ? '' : n === 1 ? `1 ${cosa}` : `${n} ${cosa}${cosa === 'actividad' ? 'es' : 's'}`)),
    nombreDia(dia) ? h('h3', {}, nombreDia(dia)) : null,
    h('ul', { class: 'lineas' }, rs.map((r) => filaRegistro(r, true)), cuerpoDia.map((x) => h('li', {}, h('button', { type: 'button', class: 'linea', 'aria-haspopup': 'dialog', onclick: () => editarMedida(x) },
      h('span', { class: 'textos' }, h('span', {}, x.tipo ? C.MEDIDAS[x.tipo][0] : 'Tu peso'), h('small', {}, hora(x.fecha))), h('strong', {}, textoMedida(x)), h('span', { 'aria-hidden': 'true' }, x.tipo ? '📏' : '⚖️'))))),
    !n ? null : h('div', { class: 'pie' }, h('button', { type: 'button', onclick: () => ponerNombre(dia) }, nombreDia(dia) ? 'Cambiar nombre' : 'Poner nombre'),
      dia === hoy() ? null : h('button', { type: 'button', onclick: () => intentar(async () => { await ajustar('repetir', { dia: hoy(), de: dia }); ir('repetir/' + dia); }) }, 'Repetir'))));
}
let vistaHistorial = 'tickets'; let mesVisto = null; let diaVisto = null;
const TIPOS = { gimnasio: 'Gimnasio', running: 'Carrera', cycling: 'Bicicleta', swimming: 'Natación', cuerpo: 'Peso y medidas' };
function calendario(dias) {
  const porDia = new Map(dias); const caja = h('div', {}); const ultimoMes = hoy().slice(0, 7); const primerMes = [dias.at(-1)[0].slice(0, 7), ultimoMes].sort()[0];
  const tiposDe = (rs) => Object.keys(TIPOS).filter((t) => rs.some((r) => (C.esMedida(r) ? 'cuerpo' : r.deporte ?? 'gimnasio') === t));
  const llenar = () => {
    const mes = mesVisto ?? ultimoMes; const { hueco, dias: casillas } = C.diasDelMes(mes); const activos = casillas.filter((d) => porDia.has(d));
    if (!activos.includes(diaVisto)) diaVisto = activos.at(-1) ?? null;
    const pasar = (n) => { mesVisto = C.otroMes(mes, n); diaVisto = null; llenar(); };
    const casilla = (d) => { const n = String(Number(d.slice(8))); const rs = porDia.get(d); const clase = d === hoy() ? 'casilla hoy' : 'casilla';
      return rs ? h('button', { type: 'button', class: clase + ' activa', 'data-dia': d, 'aria-pressed': String(d === diaVisto), 'aria-label': `${diaLargo(d)}: ${tiposDe(rs).map((t) => TIPOS[t]).join(', ')}`, onclick: () => { diaVisto = d; llenar(); $(`[data-dia="${d}"]`, caja).focus({ preventScroll: true }); } }, n, h('span', { class: 'puntos' }, tiposDe(rs).map((t) => h('i', { class: 'c-' + t })))) : h('span', { class: clase }, n); };
    const cuenta = Object.keys(TIPOS).map((t) => [t, activos.filter((d) => tiposDe(porDia.get(d)).includes(t)).length]).filter(([, n]) => n);
    caja.replaceChildren(h('section', { class: 'calendario' }, h('div', { class: 'pasar' }, h('button', { type: 'button', 'aria-label': 'Mes anterior', disabled: mes <= primerMes, onclick: () => pasar(-1) }, '‹'),
      h('h2', { 'aria-live': 'polite' }, new Date(mes + '-01T12:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })), h('button', { type: 'button', 'aria-label': 'Mes siguiente', disabled: mes >= ultimoMes, onclick: () => pasar(1) }, '›')),
    h('div', { class: 'mes' }, ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => h('small', { 'aria-hidden': 'true' }, x)), Array.from({ length: hueco }, () => h('span', {})), casillas.map(casilla)),
    cuenta.length ? h('p', { class: 'leyenda' }, cuenta.map(([t, n]) => h('span', {}, h('i', { class: 'c-' + t }), `${TIPOS[t]}: ${veces(n, 'día', 'días')}`))) : h('p', { class: 'leyenda' }, 'Este mes no hay nada apuntado.')),
    ...(diaVisto ? [ticket([diaVisto, porDia.get(diaVisto).filter((r) => !C.esMedida(r))])] : []));
  };
  llenar();
  return caja;
}
function historial() {
  const dias = R.porDias([...datos.registros, ...datos.actividades]);
  if (!dias.length && !datos.medidas.length) return h('div', { class: 'proximo' }, h('h2', {}, 'Aún no has apuntado nada'),
    h('p', {}, 'Cuando apuntes algo, aparecerá aquí ordenado por días.'),
    h('button', { type: 'button', onclick: () => ir('actividades') }, 'Ir a Actividades'));
  const cambiar = h('div', { class: 'cambia', role: 'group', 'aria-label': 'Ver como' }, [['tickets', 'Tickets'], ['calendario', 'Calendario']].map(([k, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(k === vistaHistorial), onclick: () => { vistaHistorial = k; pintar(); } }, t)));
  return [cambiar, ...(vistaHistorial === 'calendario' ? [calendario(R.porDias([...datos.registros, ...datos.actividades, ...datos.medidas]))] : [h('p', { class: 'suave' }, dias.length ? 'Pulsa un registro para corregirlo o borrarlo.' : 'Aún no has apuntado ningún entrenamiento. Tu peso está en el calendario.'), ...dias.map(ticket)])];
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
  const tipo = C.tipoMedida(m); const [nombre, unidad] = C.MEDIDAS[tipo]; const titulo = tipo === 'peso' ? 'Tu peso' : nombre;
  const error = h('p', { class: 'error', role: 'alert' }); const original = new Date(m.fecha);
  const campo = h('input', { id: 'm-peso', type: 'text', inputMode: 'decimal', autocomplete: 'off', maxLength: 6, value: R.numero(C.valorMedida(m)) }); const fecha = campoFecha('m-fecha', original);
  const leer = () => {
    const { valor, error: fallo } = C.leerMedida(tipo, campo.value); if (fallo) { error.textContent = fallo; campo.focus(); return null; }
    const { fecha: f, error: mal } = leerFecha(fecha, original); if (mal) { error.textContent = mal; return null; }
    if (datos.medidas.some((x) => x.id !== m.id && C.tipoMedida(x) === tipo && x.dia === R.diaDe(f))) { error.textContent = 'Ese día ya tiene uno apuntado.'; return null; }
    return { ...m, ...(tipo === 'peso' ? { peso: valor } : { valor }), fecha: f.toISOString(), dia: R.diaDe(f), modificado: new Date().toISOString() };
  };
  return dialogoEditar({ almacen: 'medidas', original: m, titulo, leer, descripcion: `${titulo}: ${textoMedida(m)}, ${fechaCorta(m.dia).toLowerCase()}.`,
    nodo: h('div', {}, h('label', { htmlFor: 'm-peso' }, `${nombre} (${unidad})`), campo, h('label', { htmlFor: 'm-fecha' }, 'Fecha y hora'), fecha, error) });
}

/* ---------- Perfil, ajustes y copia ---------- */
function aplicarAspecto() {
  const { tema = 'claro', letra = 'normal' } = datos.ajustes;
  document.documentElement.dataset.tema = tema;
  document.documentElement.dataset.letra = letra;
  colorear(ruta() === '');
}
const eleccionModalidad = (alElegir) => h('div', { class: 'elige' }, Object.entries(R.MODALIDADES).map(([k, [t, , texto]]) =>
  h('button', { type: 'button', class: 'm-' + k, 'aria-pressed': String(datos.ajustes.modalidad === k), onclick: () => alElegir(k) }, h('strong', {}, t, h('span', { class: 'fuerza', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {}))), h('span', {}, texto))));
function errorPerfil(edad, altura) {
  const entre = (t, a, b) => !t || (/^\d+$/.test(t) && Number(t) >= a && Number(t) <= b);
  return !entre(edad, 1, 120) ? 'Escribe la edad en años, por ejemplo 35.' : !entre(altura, 50, 250) ? 'Escribe la altura en centímetros, por ejemplo 175.' : '';
}
// La primera vez: primero los datos, que son voluntarios, y luego cómo quiere las sugerencias. Todo se puede cambiar en Perfil.
async function bienvenida() {
  const d = $('#dialogo');
  const campo = (id, texto, props) => [h('label', { htmlFor: 'b-' + id }, texto), h('input', { id: 'b-' + id, type: 'text', autocomplete: 'off', inputMode: 'numeric', maxLength: 3, ...props })];
  const error = h('p', { class: 'error', role: 'alert' }); const leer = (id) => $('#b-' + id).value.trim();
  await abrirDialogo(h('form', { noValidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const edad = leer('edad'); const altura = leer('altura'); const peso = leer('peso') ? C.leerMedida('peso', leer('peso')) : null;
    error.textContent = errorPerfil(edad, altura) || peso?.error || ''; if (error.textContent) return;
    const nombre = leer('nombre');
    await intentar(async () => { if (peso) await guardarMedida('peso', peso.valor); if (nombre || edad || altura) await ajustar('perfil', { nombre, edad, altura, sexo: '' }); });
    d.close('si');
  } }, h('h2', { tabIndex: -1, autofocus: true }, 'Te damos la bienvenida'), h('p', {}, 'Si quieres, empieza por tus datos. Se quedan solo en este móvil.'),
  campo('nombre', 'Nombre', { inputMode: 'text', maxLength: 60 }), h('div', { class: 'pareja tres' }, h('div', {}, campo('edad', 'Edad')), h('div', {}, campo('altura', 'Altura (cm)')), h('div', {}, campo('peso', 'Peso (kg)', { inputMode: 'decimal', maxLength: 6 }))), error,
  h('button', { type: 'submit' }, 'Continuar'), h('button', { type: 'button', class: 'sec', onclick: () => d.close('no') }, 'Ahora no')));
  const k = await abrirDialogo(h('div', {}, h('h2', { tabIndex: -1, autofocus: true }, 'Tu asistente de entrenamiento'), h('p', {}, 'Mira cómo te ha resultado cada ejercicio y te propone el siguiente paso. Tú decides siempre. ¿Cómo lo quieres?'),
    eleccionModalidad((m) => d.close(m)), h('p', { class: 'suave' }, 'Podrás cambiarlo en Perfil.')), 'asistente');
  if (Object.hasOwn(R.MODALIDADES, k)) await intentar(() => ajustar('modalidad', k));
  pintar(scrollY);
}
async function ajustar(clave, valor) { await D.guardarAjuste(clave, valor); await recargar(); aplicarAspecto(); }

function perfil() {
  const p = datos.ajustes.perfil ?? {}; const ultima = medidasDe('peso')[0];
  let pesoTocado = false; // solo se apunta un peso nuevo si se ha escrito en la casilla
  const campo = (id, texto, props) => [h('label', { htmlFor: id }, texto), h('input', { id, autocomplete: 'off', value: p[id] ?? '', ...props })];
  const sexo = h('select', { id: 'sexo' }, [['', 'Prefiero no decirlo'], ['mujer', 'Mujer'], ['hombre', 'Hombre']].map(([v, t]) => h('option', { value: v, selected: (p.sexo ?? '') === v }, t)));
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { noValidate: true, onsubmit: (ev) => {
    ev.preventDefault();
    const edad = $('#edad').value.trim(); const altura = $('#altura').value.trim();
    const nuevoPeso = pesoTocado && $('#peso').value.trim() ? C.leerMedida('peso', $('#peso').value) : null;
    error.textContent = errorPerfil(edad, altura) || nuevoPeso?.error || '';
    if (error.textContent) return;
    intentar(async () => {
      if (nuevoPeso) await guardarMedida('peso', nuevoPeso.valor);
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
      h('button', { type: 'button', class: 'sec', onclick: () => irACuerpo('peso') }, 'Ver peso y medidas')),
    h('section', { class: 'asistente' }, h('h2', {}, 'Asistente de entrenamiento'), h('p', {}, 'Te propone cuándo subir de peso según cómo te resulta cada ejercicio. Es orientativo y nunca cambia lo que apuntas.'),
      eleccionModalidad((k) => intentar(async () => { await ajustar('modalidad', k); pintar(scrollY); }))),
    h('section', {}, h('h2', {}, 'Copia de seguridad'), h('p', {}, h('strong', {}, cuando)),
      h('p', { class: 'suave' }, 'Tus datos están solo en este móvil. Envíate la copia por correo o guárdala en otro sitio.'),
      puedeEnviar && !esIOS ? h('button', { type: 'button', onclick: () => intentar(() => sacarCopia(true)) }, 'Enviar la copia') : null,
      h('button', { type: 'button', class: puedeEnviar && !esIOS ? 'sec' : '', onclick: () => intentar(() => sacarCopia(esIOS)) }, 'Guardar una copia'),
      h('button', { type: 'button', class: 'sec', onclick: () => archivo.click() }, 'Recuperar o juntar una copia'), archivo),
    h('section', {}, h('h2', {}, 'Tus datos en Excel'), h('p', { class: 'suave' }, 'Crea una tabla con lo que has apuntado, para verla en el ordenador. No sustituye a la copia de seguridad.'), h('button', { type: 'button', class: 'sec', onclick: exportar }, 'Crear tabla para Excel')),
    h('section', {}, h('h2', {}, 'Aspecto'), opciones('tema', 'Colores', [['claro', 'Claro'], ['oscuro', 'Oscuro']], 'claro'),
      opciones('letra', 'Tamaño de letra', [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muy grande']], 'normal')),
    h('section', {}, h('h2', {}, 'Acerca de'), h('p', {}, `Entreno, versión ${VERSION}. `, h('span', { id: 'offline' }, '')),
      h('details', {}, h('summary', {}, 'Novedades de cada versión'), h('dl', { class: 'novedades' }, NOVEDADES.flatMap(([v, t]) => [h('dt', {}, v), h('dd', {}, t)]))),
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
// Envía el archivo o, si no se puede, lo descarga. Devuelve si se ha enviado, o null si la persona lo ha cancelado.
async function entregar(paraEnviar, paraGuardar) {
  if (paraEnviar) {
    try { await navigator.share({ files: [paraEnviar] }); return true; } catch (e) { if (e.name === 'AbortError') return null; }
  }
  const url = URL.createObjectURL(paraGuardar); const a = h('a', { href: url, download: paraGuardar.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return false;
}
function exportar() {
  const d = $('#dialogo'); const cuando = h('select', { id: 'x-periodo' }, Object.entries(C.PERIODOS).map(([k, [t]]) => h('option', { value: k, selected: k === 'todo' }, t)));
  const casilla = (texto) => { const c = h('input', { type: 'checkbox', checked: true }); return [c, h('label', { class: 'marca' }, c, texto)]; };
  const [gim, lGim] = casilla('Gimnasio'); const [dep, lDep] = casilla('Carrera, bicicleta y natación'); const [cue, lCue] = casilla('Peso y medidas'); const error = h('p', { class: 'error', role: 'alert' });
  const puede = Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.csv', { type: 'text/csv' })] }));
  const crear = (enviar) => intentar(async () => {
    const { texto, cuantas } = tabla(datos, catalogo, C.desdeDia(cuando.value, hoy()), { gimnasio: gim.checked, deportes: dep.checked, cuerpo: cue.checked });
    if (!cuantas) { error.textContent = 'No hay nada apuntado con lo que has elegido.'; return; }
    const f = new File([texto], `datos-entreno-${hoy()}.csv`, { type: 'text/csv' }); const enviada = await entregar(enviar ? f : null, f);
    if (enviada === null) return;
    d.close(); avisar(enviada ? `Tabla lista, con ${veces(cuantas, 'fila', 'filas')}.` : `Tabla creada, con ${veces(cuantas, 'fila', 'filas')}. Está en Descargas.`);
  });
  abrirDialogo(h('div', {}, h('h2', {}, 'Tabla para Excel'), h('label', { htmlFor: 'x-periodo' }, 'Desde cuándo'), cuando, h('p', { class: 'pregunta' }, 'Qué quieres incluir'), lGim, lDep, lCue, error,
    puede ? h('button', { type: 'button', onclick: () => crear(true) }, 'Enviar la tabla') : null, puede && esIOS ? null : h('button', { type: 'button', class: puede ? 'sec' : '', onclick: () => crear(false) }, 'Guardar en este dispositivo'),
    h('button', { type: 'button', class: 'sec', onclick: () => d.close() }, 'Cancelar')));
}
async function sacarCopia(enviar) {
  const ahora = new Date(); const p = (n) => String(n).padStart(2, '0');
  const texto = JSON.stringify(R.crearCopia({ ...datos, ajustes: { ...datos.ajustes, ultimaCopia: ahora.toISOString() } }, VERSION, ahora));
  const nombre = `copia-entreno-${R.diaDe(ahora)}-${p(ahora.getHours())}${p(ahora.getMinutes())}`;
  const enviada = await entregar(enviar && puedeEnviar ? archivoCopia(texto, nombre) : null, new File([texto], nombre + '.json', { type: 'application/json' }));
  if (enviada === null) { avisar('No se ha enviado la copia.', { mal: true }); return; }
  await ajustar('ultimaCopia', ahora.toISOString());
  if (['perfil', ''].includes(ruta())) pintar(scrollY);
  avisar(enviada ? 'Copia lista. Comprueba que ha llegado a donde la has enviado.' : 'Copia creada. Comprueba que está en Descargas.');
}
async function recuperar(entrada) {
  const archivo = entrada.files[0]; entrada.value = '';
  if (!archivo) return;
  let copia;
  try { copia = R.validarCopia(await archivo.text(), base); } catch (e) { avisar('No se ha cambiado nada: ' + e.message, { mal: true }); return; }
  const f = new Date(copia.creada); const cual = `Copia del ${f.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} a las ${hora(copia.creada)}, con ${cuantos(total(copia))}.`;
  if (!total(datos) && !datos.ajustes.propios?.length) {
    if (await confirmar('¿Recuperar esta copia?', cual, 'Recuperar')) await sustituir(copia, `Copia recuperada: ${cuantos(total(copia))}.`);
    return;
  }
  const { datos: juntos, resumen: x } = juntar(datos, copia, base); const d = $('#dialogo');
  const cambios = [x.nuevos && `se añaden ${cuantos(x.nuevos)}`, x.cambiados && `se actualizan ${x.cambiados}`, x.quitados && `${x.quitados === 1 ? 'se quita 1 registro que borraste en el otro móvil o que estaba repetido' : `se quitan ${x.quitados} registros que borraste en el otro móvil o que estaban repetidos`}`, x.ejercicios && `se añaden ${veces(x.ejercicios, 'ejercicio tuyo', 'ejercicios tuyos')}`, x.grupos && `se añaden ${veces(x.grupos, 'grupo', 'grupos')}`].filter(Boolean);
  const [suyo, mio] = [copia, datos].map((y) => (y.ajustes.perfil?.nombre ?? '').trim()); const otra = suyo && mio && suyo.toLowerCase() !== mio.toLowerCase();
  const que = await abrirDialogo(h('div', {}, h('h2', {}, '¿Qué hago con esta copia?'), h('p', {}, cual), otra ? h('p', { class: 'ojo' }, `Ojo: la copia es de «${suyo}» y este móvil es de «${mio}». Si las juntas, se mezclarán los datos de los dos.`) : null,
    h('h3', {}, 'Juntarla con lo que tengo'), h('p', { class: 'suave' }, cambios.length ? `${x.quitados ? 'Al juntarla' : 'No se pierde nada de este móvil'}: ${cambios.join(', ')}.` : 'Esta copia no trae nada nuevo: ya lo tienes todo.'), cambios.length ? h('button', { type: 'button', onclick: () => d.close('juntar') }, 'Juntar') : null,
    h('h3', {}, 'Cambiarlo todo por la copia'), h('p', { class: 'suave' }, `Se quita lo que hay ahora en este móvil (${cuantos(total(datos))}, tu perfil, tus ejercicios y grupos propios y tus ajustes) y se pone lo de la copia.`), h('button', { type: 'button', class: 'sec peligro', onclick: () => d.close('sustituir') }, 'Sustituir todo'),
    h('button', { type: 'button', class: 'sec', onclick: () => d.close('no') }, 'Cancelar')));
  if (que === 'juntar') await sustituir(juntos, `Datos juntados. Ahora tienes ${cuantos(total(juntos))}.`);
  if (que === 'sustituir') await sustituir(copia, `Copia recuperada: ${cuantos(total(copia))}.`);
}
async function sustituir(nuevos, mensaje) {
  const antes = datos;
  await intentar(async () => {
    await D.sustituirTodo(nuevos); await recargar(); aplicarAspecto(); pintar();
    avisar(mensaje, { deshacer: async () => { await D.sustituirTodo(antes); await recargar(); aplicarAspecto(); pintar(); avisar('Todo está como antes.'); } });
  });
}
async function reiniciar() {
  if (await confirmar('¿Borrar todos los datos?', `Se borrarán ${cuantos(total(datos))}, tu perfil, tus ejercicios y grupos propios y tus ajustes de este móvil.\n\nSolo podrás recuperarlos si has guardado una copia.`, 'Borrar todo', true)) {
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
    base = (await r.json()).strength_exercises.map((e) => ({ ...e, name_es: e.name_es.replace(' (denominación provisional)', '') }));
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
