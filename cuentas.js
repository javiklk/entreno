// Cuentas de deportes, peso corporal y Progreso. Sin pantalla: se prueban por separado.
import { numero, porDias, resultadosPorDia, esAsistida, tieneModos, MODOS, diaDe } from './reglas.js';

export const DEPORTES = {
  running: { nombre: 'Carrera', emoji: '🏃', terrenos: ['Asfalto', 'Parque', 'Cinta', 'Pista', 'Montaña'], desnivel: true, ejemplo: '5,2' },
  cycling: { nombre: 'Bicicleta', emoji: '🚴', terrenos: ['Carretera', 'Carril bici', 'Montaña', 'Bici estática'], desnivel: true, ejemplo: '20' },
  swimming: { nombre: 'Natación', emoji: '🏊', terrenos: null, desnivel: false, ejemplo: '1000', metros: true },
};
const p2 = (n) => String(n).padStart(2, '0');
const reloj = (s) => { const t = Math.round(s); return `${Math.floor(t / 60)}:${p2(t % 60)}`; };
export const textoDistancia = (dep, m) => (DEPORTES[dep].metros ? `${Math.round(m).toLocaleString('es-ES')} m` : `${numero(m / 1000)} km`);
export function textoTiempo(seg) {
  const h = Math.floor(seg / 3600); const m = Math.floor((seg % 3600) / 60); const s = seg % 60;
  return [h && `${h} h`, (m || (!h && !s)) && `${m} min`, s && !h && `${s} s`].filter(Boolean).join(' ');
}
export function textoRitmo(dep, m, seg) {
  if (dep === 'cycling') return `${numero(Math.round(m / 1000 / (seg / 3600) * 10) / 10)} km/h`;
  return dep === 'swimming' ? `${reloj(seg / (m / 100))} por 100 m` : `${reloj(seg / (m / 1000))} por km`;
}
const decimal = (t) => (/^\d+([.,]\d{1,3})?$/.test(t) ? Number(t.replace(',', '.')) : NaN);
const entero = (t) => (t === '' ? 0 : /^\d+$/.test(t) ? Number(t) : NaN);
// Recibe los textos del formulario. Devuelve { valores } o { error, campo }.
export function leerActividad(dep, t) {
  const c = DEPORTES[dep]; const x = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, String(v ?? '').trim()]));
  const d = decimal(x.distancia); const metros = Math.round(c.metros ? d : d * 1000);
  if (!(metros > 0) || metros > (c.metros ? 50000 : 1000000) || (c.metros && !Number.isInteger(d))) return { error: `Escribe la distancia en ${c.metros ? 'metros' : 'kilómetros'}, por ejemplo ${c.ejemplo}.`, campo: 'distancia' };
  const [h, m, s] = [entero(x.h), entero(x.m), entero(x.s)]; const segundos = h * 3600 + m * 60 + s;
  if (!(segundos > 0) || segundos > 48 * 3600 || s > 59 || (h > 0 && m > 59)) return { error: 'Revisa el tiempo: horas, minutos y segundos.', campo: 'm' };
  const des = c.desnivel && x.desnivel ? entero(x.desnivel) : null;
  if (des !== null && !(des >= 0 && des <= 20000)) return { error: 'Escribe el desnivel en metros, sin decimales.', campo: 'desnivel' };
  return { valores: { distancia: metros, segundos, terreno: c.terrenos?.includes(x.terreno) ? x.terreno : null, desnivel: des, notas: x.notas.slice(0, 500) } };
}
// Peso y medidas del cuerpo: nombre, unidad, mínimo, máximo y ejemplo. Los pesos se guardan en «peso»; el resto, en «tipo» y «valor».
export const MEDIDAS = { peso: ['Peso', 'kg', 20, 400, '72,5'], cintura: ['Cintura', 'cm', 30, 250, '82'], pecho: ['Pecho', 'cm', 40, 250, '98'], brazo: ['Brazo', 'cm', 10, 100, '33'], pierna: ['Pierna', 'cm', 20, 150, '55'], grasa: ['Grasa', '%', 2, 75, '20'] };
export const tipoMedida = (m) => m.tipo ?? 'peso';
export const valorMedida = (m) => (m.tipo ? m.valor : m.peso);
export const esMedida = (r) => r.tipo !== undefined || r.peso !== undefined;
export function leerMedida(tipo, texto) {
  const [nombre, unidad, min, max, ejemplo] = MEDIDAS[tipo]; const v = decimal(String(texto).trim());
  return v >= min && v <= max ? { valor: Math.round(v * 10) / 10 } : { error: `${nombre}: escribe un número en ${unidad === 'kg' ? 'kilos' : unidad === 'cm' ? 'centímetros' : 'tanto por ciento'}, por ejemplo ${ejemplo}.` };
}

/* ---------- Progreso ---------- */
export const PERIODOS = { mes: ['1 mes', 1], tres: ['3 meses', 3], seis: ['6 meses', 6], anio: ['1 año', 12], todo: ['Todo', null] };
const fecha = (dia) => { const [a, m, d] = dia.split('-').map(Number); return new Date(a, m - 1, d); };
export const enMs = (dia) => Date.parse(dia + 'T00:00Z');
export function desdeDia(periodo, hoy) {
  const n = PERIODOS[periodo][1]; if (n === null) return '0000-01-01';
  const f = fecha(hoy); const d = f.getDate(); f.setDate(1); f.setMonth(f.getMonth() - n);
  f.setDate(Math.min(d, new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate())); f.setDate(f.getDate() + 1);
  return diaDe(f);
}
export const diasActivos = (datos, desde = '', hasta = '9999') => new Set([...datos.registros, ...datos.actividades].map((r) => r.dia).filter((d) => d >= desde && d <= hasta));
const lunes = (dia) => { const f = fecha(dia); f.setDate(f.getDate() - (f.getDay() + 6) % 7); return diaDe(f); };

// Días con actividad por semana o, si el periodo es largo, por mes. Incluye las semanas vacías.
export function frecuencia(datos, periodo, hoy) {
  const dias = [...diasActivos(datos, desdeDia(periodo, hoy), hoy)].sort(); if (!dias.length) return { por: 'semana', tramos: [] };
  const inicio = periodo === 'todo' ? dias[0] : [desdeDia(periodo, hoy), [...diasActivos(datos)].sort()[0]].sort()[1];
  const porMes = (enMs(hoy) - enMs(inicio)) / 864e5 > 100;
  const clave = porMes ? (d) => d.slice(0, 7) + '-01' : lunes;
  const cuenta = new Map(); for (const d of dias) cuenta.set(clave(d), (cuenta.get(clave(d)) ?? 0) + 1);
  const tramos = []; const f = fecha(clave(inicio));
  while (diaDe(f) <= hoy) { const d = diaDe(f); tramos.push({ dia: d, valor: cuenta.get(d) ?? 0 }); if (porMes) f.setMonth(f.getMonth() + 1); else f.setDate(f.getDate() + 7); }
  return { por: porMes ? 'mes' : 'semana', tramos };
}
// Cada ejercicio (y cada forma de hacerlo) con sus resultados por día dentro del periodo.
export function series(catalogo, registros, desde) {
  return catalogo.flatMap((e) => (tieneModos(e) ? Object.keys(MODOS) : [null]).map((modo) => {
    const dias = resultadosPorDia(e, registros.filter((r) => r.ejercicio === e.id && r.modo === modo && r.dia >= desde));
    return { clave: e.id + (modo ? '|' + modo : ''), e, modo, nombre: e.name_es + (modo ? ` (${MODOS[modo].toLowerCase()})` : ''), dias };
  })).filter((s) => s.dias.length).sort((a, b) => b.dias.length - a.dias.length || a.nombre.localeCompare(b.nombre, 'es'));
}
// Del primer al último día del periodo, solo con 3 días o más. En las asistidas, mejorar es bajar la ayuda.
export function cambios(lista) {
  return lista.filter((s) => s.dias.length >= 3).map((s) => {
    const a = s.dias[0].valor; const b = s.dias.at(-1).valor; const dif = Math.round((b - a) * 100) / 100;
    const mejora = esAsistida(s.e) ? -dif : dif;
    return { ...s, de: a, a: b, dif, mejora, proporcion: a > 0 ? mejora / a : Math.sign(mejora) };
  }).sort((x, y) => y.proporcion - x.proporcion);
}
export function totalesDeporte(actividades, desde = '', hasta = '9999') {
  return Object.keys(DEPORTES).map((dep) => {
    const l = actividades.filter((a) => a.deporte === dep && a.dia >= desde && a.dia <= hasta);
    return { dep, veces: l.length, distancia: l.reduce((t, a) => t + a.distancia, 0), segundos: l.reduce((t, a) => t + a.segundos, 0) };
  }).filter((t) => t.veces);
}
export function meses(datos, hoy) {
  const f = fecha(hoy); const ini = diaDe(new Date(f.getFullYear(), f.getMonth(), 1));
  const antes = [diaDe(new Date(f.getFullYear(), f.getMonth() - 1, 1)), diaDe(new Date(f.getFullYear(), f.getMonth(), 0))];
  return [antes, [ini, hoy]].map(([a, b]) => ({ dia: a, dias: diasActivos(datos, a, b).size, ejercicios: porDias(datos.registros.filter((r) => r.dia >= a && r.dia <= b)).reduce((t, [, rs]) => t + new Set(rs.map((r) => r.ejercicio)).size, 0), deportes: totalesDeporte(datos.actividades, a, b) }));
}
export function mediaSemana(medidas, hoy) {
  const l = medidas.filter((m) => { const d = (enMs(hoy) - enMs(m.dia)) / 864e5; return d >= 0 && d < 7; });
  return l.length > 1 ? l.reduce((t, m) => t + m.peso, 0) / l.length : null;
}

/* ---------- Calendario ---------- */
// mes: 'AAAA-MM'. hueco = casillas vacías antes del día 1, con la semana empezando en lunes.
export function diasDelMes(mes) {
  const [a, m] = mes.split('-').map(Number); const n = new Date(a, m, 0).getDate();
  return { hueco: (new Date(a, m - 1, 1).getDay() + 6) % 7, dias: Array.from({ length: n }, (_, i) => `${mes}-${p2(i + 1)}`) };
}
export function otroMes(mes, n) { const [a, m] = mes.split('-').map(Number); return diaDe(new Date(a, m - 1 + n, 1)).slice(0, 7); }
