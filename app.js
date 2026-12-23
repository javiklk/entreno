import * as R from './reglas.js';
import * as D from './datos.js';

const { VERSION, PREFIJO, ARCHIVOS } = self.APP;
const $ = (s, en = document) => en.querySelector(s);
const pantalla = $('#pantalla');
let catalogo = [];
let datos = { registros: [], borrados: [], ajustes: {} };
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

function abrirDialogo(contenido) {
  const d = $('#dialogo');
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
function ir(destino) {
  scrolls.set(ruta(), scrollY);
  $('#aviso').hidden = true; // que no tape los botones de la pantalla nueva
  history.pushState({ n: nivel() + 1 }, '', '#/' + destino);
  pintar();
}
function volver() {
  if (nivel() > 0) { history.back(); return; }
  const padre = ruta().startsWith('ejercicio/') ? 'gimnasio' : ruta() === 'gimnasio' ? 'actividades' : '';
  history.replaceState({ n: 0 }, '', '#/' + padre);
  pintar();
}
history.scrollRestoration = 'manual';
addEventListener('popstate', () => { $('#dialogo').open && $('#dialogo').close('no'); pintar(scrolls.get(ruta())); });
$('#volver').addEventListener('click', volver);

function pintar(y = 0) {
  const [p, id] = ruta().split('/');
  const e = p === 'ejercicio' ? ejercicio(id) : null;
  const vistas = {
    '': [null, inicio], actividades: ['Actividades', actividades], gimnasio: ['Gimnasio', gimnasio],
    historial: ['Historial', historial], progreso: ['Progreso', progreso], perfil: ['Perfil', perfil],
  };
  const [titulo, vista] = e ? [e.name_es, () => ficha(e)] : vistas[p] ?? vistas[''];
  $('#barra').hidden = titulo === null;
  $('#titulo').textContent = titulo ?? '';
  document.title = titulo ? `${titulo} · Entreno` : 'Entreno';
  pantalla.className = 'p-' + (e ? 'ejercicio' : p || 'inicio');
  pantalla.replaceChildren(...[vista()].flat());
  scrollTo(0, y);
}

/* ---------- Inicio ---------- */
const DIBUJOS = {
  historial: '<rect x="8" y="14" width="84" height="78" rx="8"/><path d="M8 36h84M30 6v16M70 6v16M26 54h8M46 54h8M66 54h8M26 73h8M46 73h8"/>',
  progreso: '<path d="M8 8v84h84M22 72l20-22 16 12 30-40M70 20h20v20"/>',
  perfil: '<circle cx="50" cy="32" r="22"/><path d="M8 94c2-28 20-38 42-38s40 10 42 38"/>',
};
function dibujo(nombre) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = DIBUJOS[nombre];
  return s;
}
function inicio() {
  const tarjeta = (destino, texto, fondo) => h('button', { type: 'button', class: 'tarjeta t-' + destino, onclick: () => ir(destino) }, fondo, h('span', {}, texto));
  return h('nav', { class: 'tarjetas', 'aria-label': 'Secciones' },
    tarjeta('actividades', 'Actividades', h('img', { src: 'img/portada.webp', alt: '' })),
    tarjeta('historial', 'Historial', dibujo('historial')),
    tarjeta('progreso', 'Progreso', dibujo('progreso')),
    tarjeta('perfil', 'Perfil', dibujo('perfil')));
}
function actividades() {
  return h('div', { class: 'tarjetas dos' },
    h('button', { type: 'button', class: 'tarjeta t-actividades', onclick: () => ir('gimnasio') }, h('img', { src: 'img/portada.webp', alt: '' }), h('span', {}, 'Gimnasio')),
    h('div', { class: 'proximo' }, h('h2', {}, 'Otros deportes'), h('p', {}, 'Carrera, bicicleta y natación llegarán en una próxima versión.')));
}
const progreso = () => h('div', { class: 'proximo' }, h('h2', {}, 'Todavía no hay gráficas'),
  h('p', {}, 'Llegarán en una próxima versión, con todo lo que hayas apuntado hasta entonces. De momento puedes ver los registros en Historial y en cada ejercicio.'));

/* ---------- Catálogo ---------- */
const conImagen = (id) => ARCHIVOS.includes(`img/${id}.webp`);
const mini = (e) => conImagen(e.id)
  ? h('img', { class: 'mini', src: `img/${e.id}-mini.webp`, alt: '', width: 64, height: 64 })
  : h('span', { class: 'mini vacia', 'aria-hidden': 'true' }, e.primary_group.slice(0, 2));
function gimnasio() {
  const lista = h('div', {});
  const fila = (e) => {
    const u = R.ultimo(registrosDe(e.id));
    return h('li', {}, h('button', { type: 'button', class: 'fila', onclick: () => ir('ejercicio/' + e.id) }, mini(e),
      h('span', { class: 'textos' }, h('strong', {}, e.name_es),
        h('small', {}, u ? `${fechaCorta(u.dia)}: ${R.textoValor(e, u.valor)}` : 'Sin registros'))));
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
function ficha(e) {
  const caja = h('div', {});
  let modo = R.tieneModos(e) ? R.ultimo(registrosDe(e.id))?.modo ?? 'dos' : null;
  const modelo = e.equipment_model ? `${e.equipment_model}${e.equipment_model_status === 'probable' ? ' (modelo por confirmar)' : ''}` : e.equipment;
  const cabecera = h('div', { class: 'cabecera' },
    conImagen(e.id) ? h('img', { src: `img/${e.id}.webp`, alt: `Dibujo del ejercicio: ${e.name_es}`, width: 800, height: 440 }) : null,
    h('p', { class: 'suave' }, `${R.gruposDe(e).join(' y ')} · ${modelo}`));

  if (R.sinDefinir(e)) return [cabecera, h('div', { class: 'proximo' }, h('h2', {}, 'Todavía no se puede apuntar'),
    h('p', {}, 'Falta decidir si en este ejercicio se cuenta el peso de la barra.'))];

  let guardando = false;
  const llenar = () => {
    const rs = registrosDe(e.id, modo);
    const u = R.ultimo(rs); const m = R.record(e, rs);
    const dato = (titulo, r) => h('div', {}, h('dt', {}, titulo), h('dd', {}, r ? R.textoValor(e, r.valor) : '–'),
      h('dd', { class: 'suave' }, r ? fechaCorta(r.dia) : 'Sin registros'));
    const error = h('p', { class: 'error', id: 'error', role: 'alert' });
    const campo = R.niveles(e)
      ? h('select', { id: 'valor' }, h('option', { value: '' }, 'Elige la ayuda'), [...R.niveles(e)].reverse().map((n) => h('option', { value: String(n) }, `${R.numero(n)} kg`)))
      : h('input', { id: 'valor', type: 'text', inputMode: R.esNivel(e) ? 'numeric' : 'decimal', autocomplete: 'off', maxLength: 7 });
    campo.setAttribute('aria-describedby', 'explica error');
    const guardar = async (v) => {
      if (guardando) return;
      const { valor, error: fallo } = R.leerValor(e, campo.value);
      if (fallo) { error.textContent = fallo; campo.focus(); return; }
      guardando = true;
      const ahora = new Date();
      const r = { id: crypto.randomUUID(), ejercicio: e.id, modo, valor, valoracion: v, fecha: ahora.toISOString(), dia: R.diaDe(ahora), creado: ahora.toISOString(), modificado: ahora.toISOString() };
      if (R.esNivel(e)) r.kgPorNivel = e.kg_per_level;
      const ok = await intentar(async () => { await D.guardarRegistro(r); await recargar(); return true; });
      guardando = false;
      if (!ok) return;
      navigator.storage?.persist?.().catch(() => {});
      avisar(`Guardado: ${R.textoValor(e, valor)}, ${R.VALORACIONES[v][1]}`, { deshacer: async () => {
        await D.borrarRegistro(r.id); await recargar(); pintar(scrollY); avisar('Registro deshecho.');
      } });
      volver();
    };
    const selector = modo === null ? null : h('fieldset', { class: 'modos' }, h('legend', {}, '¿Cómo lo haces?'),
      Object.entries(R.MODOS).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === modo), onclick: () => { modo = k; llenar(); } }, t)));
    caja.replaceChildren(...[h('dl', { class: 'cifras' }, dato('Última vez', u), dato(R.esAsistida(e) ? 'Récord (menos ayuda)' : 'Récord', m)),
      selector,
      h('label', { htmlFor: 'valor' }, R.etiqueta(e)), h('p', { class: 'suave', id: 'explica' }, R.explicacion(e)), campo, error,
      h('p', { class: 'pregunta', id: 'pregunta' }, '¿Cómo te ha resultado? Al pulsar se guarda.'),
      h('div', { class: 'valorar', role: 'group', 'aria-labelledby': 'pregunta' }, Object.entries(R.VALORACIONES).map(([k, [emoji, t]]) =>
        h('button', { type: 'button', onclick: () => guardar(k) }, h('span', { 'aria-hidden': 'true' }, emoji), t))),
      rs.length ? h('details', {}, h('summary', {}, `Ver datos (${cuantos(rs.length)})`),
        h('ul', { class: 'lista' }, [...rs].sort(R.recientesPrimero).map((r) => filaRegistro(r, false)))) : null].filter(Boolean));
  };
  llenar();
  return [cabecera, caja];
}

/* ---------- Historial y edición ---------- */
function filaRegistro(r, conNombre) {
  const e = ejercicio(r.ejercicio);
  const detalle = [r.modo && R.MODOS[r.modo], conNombre ? hora(r.fecha) : `${fechaCorta(r.dia)}, ${hora(r.fecha)}`].filter(Boolean).join(' · ');
  return h('li', {}, h('button', { type: 'button', class: 'fila registro', 'aria-haspopup': 'dialog', onclick: () => editar(r) },
    h('span', { class: 'textos' }, conNombre ? h('strong', {}, e.name_es) : null, h('span', {}, R.textoValor(e, r.valor)), h('small', {}, detalle)), valoracion(r.valoracion)));
}
function historial() {
  const dias = R.porDias(datos.registros);
  if (!dias.length) return h('div', { class: 'proximo' }, h('h2', {}, 'Aún no has apuntado nada'),
    h('p', {}, 'Cuando guardes un ejercicio, aparecerá aquí ordenado por días.'),
    h('button', { type: 'button', onclick: () => ir('gimnasio') }, 'Ir al gimnasio'));
  return [h('p', { class: 'suave' }, 'Pulsa un registro para corregirlo o borrarlo.'),
    ...dias.map(([dia, rs]) => h('section', {}, h('h2', { class: 'dia' }, fechaCorta(dia)), h('ul', { class: 'lista' }, rs.map((r) => filaRegistro(r, true)))))];
}
async function editar(r) {
  const e = ejercicio(r.ejercicio); const d = $('#dialogo');
  const local = (iso) => { const f = new Date(iso); return `${R.diaDe(f)}T${String(f.getHours()).padStart(2, '0')}:${String(f.getMinutes()).padStart(2, '0')}`; };
  const error = h('p', { class: 'error', role: 'alert' });
  const campo = R.niveles(e)
    ? h('select', { id: 'e-valor' }, [...R.niveles(e)].reverse().map((n) => h('option', { value: String(n), selected: n === r.valor }, `${R.numero(n)} kg`)))
    : h('input', { id: 'e-valor', type: 'text', inputMode: R.esNivel(e) ? 'numeric' : 'decimal', value: R.numero(r.valor), autocomplete: 'off', maxLength: 7 });
  const val = h('select', { id: 'e-val' }, Object.entries(R.VALORACIONES).map(([k, [m, t]]) => h('option', { value: k, selected: k === r.valoracion }, `${m} ${t}`)));
  const modo = r.modo === null ? null : h('select', { id: 'e-modo' }, Object.entries(R.MODOS).map(([k, t]) => h('option', { value: k, selected: k === r.modo }, t)));
  const fecha = h('input', { id: 'e-fecha', type: 'datetime-local', value: local(r.fecha), max: local(new Date().toISOString()) });
  let nuevo;
  const guardar = () => {
    const { valor, error: fallo } = R.leerValor(e, campo.value);
    if (fallo) { error.textContent = fallo; campo.focus(); return; }
    const f = fecha.value === local(r.fecha) ? new Date(r.fecha) : new Date(fecha.value);
    if (Number.isNaN(f.getTime())) { error.textContent = 'Revisa la fecha.'; return; }
    if (f > new Date()) { error.textContent = 'La fecha no puede ser futura.'; return; }
    nuevo = { ...r, valor, valoracion: val.value, modo: modo ? modo.value : null, fecha: f.toISOString(), dia: R.diaDe(f), modificado: new Date().toISOString() };
    d.close('guardar');
  };
  const que = await abrirDialogo(h('div', {}, h('h2', {}, e.name_es),
    h('label', { htmlFor: 'e-valor' }, R.etiqueta(e)), campo,
    modo && h('label', { htmlFor: 'e-modo' }, 'Cómo lo hiciste'), modo,
    h('label', { htmlFor: 'e-val' }, 'Valoración'), val,
    h('label', { htmlFor: 'e-fecha' }, 'Fecha y hora'), fecha, error,
    h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'sec', onclick: () => d.close('no') }, 'Cancelar'), h('button', { type: 'button', onclick: guardar }, 'Guardar')),
    h('button', { type: 'button', class: 'sec peligro', onclick: () => d.close('borrar') }, 'Borrar registro')));
  const y = scrollY;
  if (que === 'guardar') await intentar(async () => { await D.guardarRegistro(nuevo); await recargar(); pintar(y); avisar('Cambios guardados.'); });
  if (que === 'borrar' && await confirmar('¿Borrar este registro?', `${e.name_es}: ${R.textoValor(e, r.valor)}, ${fechaCorta(r.dia).toLowerCase()}.`, 'Borrar', true)) {
    await intentar(async () => { await D.borrarRegistro(r.id); await recargar(); pintar(y);
      avisar('Registro borrado.', { deshacer: async () => { await D.guardarRegistro(r); await recargar(); pintar(scrollY); } }); });
  }
}

/* ---------- Perfil, ajustes y copia ---------- */
function aplicarAspecto() {
  const { tema = 'claro', letra = 'normal' } = datos.ajustes;
  document.documentElement.dataset.tema = tema;
  document.documentElement.dataset.letra = letra;
  $('meta[name=theme-color]').content = tema === 'oscuro' ? '#121815' : '#ffffff';
}
async function ajustar(clave, valor) { await D.guardarAjuste(clave, valor); await recargar(); aplicarAspecto(); }

function perfil() {
  const p = datos.ajustes.perfil ?? {};
  const campo = (id, texto, props) => [h('label', { htmlFor: id }, texto), h('input', { id, autocomplete: 'off', value: p[id] ?? '', ...props })];
  const sexo = h('select', { id: 'sexo' }, [['', 'Prefiero no decirlo'], ['mujer', 'Mujer'], ['hombre', 'Hombre']].map(([v, t]) => h('option', { value: v, selected: (p.sexo ?? '') === v }, t)));
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { noValidate: true, onsubmit: (ev) => {
    ev.preventDefault();
    const edad = $('#edad').value.trim(); const altura = $('#altura').value.trim();
    const entre = (t, a, b) => !t || (/^\d+$/.test(t) && Number(t) >= a && Number(t) <= b);
    if (!entre(edad, 1, 120)) { error.textContent = 'Escribe la edad en años, por ejemplo 35.'; return; }
    if (!entre(altura, 50, 250)) { error.textContent = 'Escribe la altura en centímetros, por ejemplo 175.'; return; }
    error.textContent = '';
    intentar(async () => { await ajustar('perfil', { nombre: $('#nombre').value.trim(), edad, altura, sexo: sexo.value }); avisar('Perfil guardado.'); });
  } }, campo('nombre', 'Nombre', { type: 'text', maxLength: 60 }), h('div', { class: 'pareja' },
    h('div', {}, campo('edad', 'Edad', { type: 'text', inputMode: 'numeric', maxLength: 3 })),
    h('div', {}, campo('altura', 'Altura (cm)', { type: 'text', inputMode: 'numeric', maxLength: 3 }))),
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
    h('section', {}, h('h2', {}, 'Copia de seguridad'), h('p', {}, h('strong', {}, cuando)),
      h('p', { class: 'suave' }, 'Tus datos están solo en este móvil. Guarda la copia y envíatela por correo o pásala a otro sitio.'),
      h('button', { type: 'button', onclick: () => intentar(guardarCopia) }, 'Guardar una copia'),
      h('button', { type: 'button', class: 'sec', onclick: () => archivo.click() }, 'Recuperar una copia'), archivo),
    h('section', {}, h('h2', {}, 'Aspecto'), opciones('tema', 'Colores', [['claro', 'Claro'], ['oscuro', 'Oscuro']], 'claro'),
      opciones('letra', 'Tamaño de letra', [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muy grande']], 'normal')),
    h('section', {}, h('h2', {}, 'Tus datos'), form),
    h('section', {}, h('h2', {}, 'Acerca de'), h('p', {}, `Entreno, versión ${VERSION}. `, h('span', { id: 'offline' }, '')),
      h('p', { class: 'suave' }, 'Dibujos de ejercicios: Everkinetic, adaptados. Licencia Creative Commons Atribución-CompartirIgual 4.0 (creativecommons.org/licenses/by-sa/4.0).'),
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
async function guardarCopia() {
  const ahora = new Date(); const p = (n) => String(n).padStart(2, '0');
  const contenido = R.crearCopia({ ...datos, ajustes: { ...datos.ajustes, ultimaCopia: ahora.toISOString() } }, VERSION, ahora);
  const nombre = `copia-entreno-${R.diaDe(ahora)}-${p(ahora.getHours())}${p(ahora.getMinutes())}.json`;
  const archivo = new File([JSON.stringify(contenido)], nombre, { type: 'application/json' });
  let donde = 'Descargas';
  let compartido = false;
  if (esIOS && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo] }); compartido = true; donde = 'el sitio que has elegido'; } catch (e) {
      if (e.name === 'AbortError') { avisar('No se ha guardado la copia.', { mal: true }); return; }
    }
  }
  if (!compartido) {
    const url = URL.createObjectURL(archivo);
    const a = h('a', { href: url, download: nombre });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  await ajustar('ultimaCopia', ahora.toISOString());
  if (ruta() === 'perfil') pintar(scrollY);
  avisar(`Copia creada. Comprueba que está en ${donde}.`);
}
async function recuperar(entrada) {
  const archivo = entrada.files[0]; entrada.value = '';
  if (!archivo) return;
  let copia;
  try { copia = R.validarCopia(await archivo.text(), catalogo); } catch (e) { avisar('No se ha cambiado nada: ' + e.message, { mal: true }); return; }
  const f = new Date(copia.creada);
  if (!await confirmar('¿Recuperar esta copia?', `Copia del ${f.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} a las ${hora(copia.creada)}, con ${cuantos(copia.registros.length)}.\n\nSustituirá todo lo que hay ahora en este móvil: ${cuantos(datos.registros.length)}, tu perfil y tus ajustes.`, 'Recuperar')) return;
  await sustituir(copia, `Copia recuperada: ${cuantos(copia.registros.length)}.`);
}
async function sustituir(nuevos, mensaje) {
  const antes = datos;
  await intentar(async () => {
    await D.sustituirTodo(nuevos); await recargar(); aplicarAspecto(); pintar();
    avisar(mensaje, { deshacer: async () => { await D.sustituirTodo(antes); await recargar(); aplicarAspecto(); pintar(); avisar('Todo está como antes.'); } });
  });
}
async function reiniciar() {
  if (await confirmar('¿Borrar todos los datos?', `Se borrarán ${cuantos(datos.registros.length)}, tu perfil y tus ajustes de este móvil.\n\nSolo podrás recuperarlos si has guardado una copia.`, 'Borrar todo', true)) {
    await sustituir({ registros: [], borrados: [], ajustes: {} }, 'Datos borrados.');
  }
}

/* ---------- Arranque ---------- */
async function iniciar() {
  navigator.serviceWorker?.addEventListener('controllerchange', comprobarOffline);
  // Busca una versión nueva en cada apertura; entra la próxima vez que se abra la app.
  navigator.serviceWorker?.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  try {
    const r = await fetch('catalogo.json');
    catalogo = (await r.json()).strength_exercises;
    await recargar();
  } catch (e) {
    pantalla.replaceChildren(h('div', { class: 'proximo' }, h('h2', {}, 'No se han podido abrir tus datos'),
      h('p', {}, 'No se ha borrado nada. Cierra la app del todo y vuelve a abrirla. ' + e.message)));
    return;
  }
  aplicarAspecto();
  pintar();
}
iniciar();
