// Convierte los datos en una tabla que se abre con Excel. No sirve para recuperar datos: para eso está la copia.
import { numero, porDias, VALORACIONES, MODOS, esNivel, esAsistida, conBarra } from './reglas.js';
import { DEPORTES, MEDIDAS, tipoMedida, valorMedida, textoRitmo } from './cuentas.js';
const COLUMNAS = ['Fecha', 'Hora', 'Tipo', 'Nombre', 'Grupo muscular', 'Valor', 'Unidad', 'Kilos', 'Cómo', 'Valoración', 'Distancia (km)', 'Tiempo (min)', 'Ritmo', 'Terreno', 'Desnivel (m)', 'Notas'];
// Un texto que empieza por = + - @ podría tomarse como una fórmula: se le pone un apóstrofo delante.
function celda(x) {
  const t = String(x ?? ''); const seguro = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return /[;"\n\r]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}
// partes: { gimnasio, deportes, cuerpo }. desde: primer día que entra.
export function tabla(datos, catalogo, desde, partes) {
  const ejercicios = new Map(catalogo.map((e) => [e.id, e]));
  const lista = [...(partes.gimnasio ? datos.registros : []), ...(partes.deportes ? datos.actividades : []), ...(partes.cuerpo ? datos.medidas : [])].filter((r) => r.dia >= desde);
  const filas = porDias(lista).reverse().flatMap(([, rs]) => [...rs].reverse()).map((r) => {
    const f = new Date(r.fecha); const p = (n) => String(n).padStart(2, '0'); const fila = { Fecha: r.dia.split('-').reverse().join('/'), Hora: `${p(f.getHours())}:${p(f.getMinutes())}` };
    if (r.ejercicio) { const e = ejercicios.get(r.ejercicio);
      return { ...fila, Tipo: 'Gimnasio', Nombre: e.name_es, 'Grupo muscular': e.primary_group, Valor: numero(r.valor), Unidad: esNivel(e) ? 'nivel' : esAsistida(e) ? 'kg de ayuda' : conBarra(e) ? 'kg de discos' : 'kg', Kilos: numero(esNivel(e) ? r.valor * e.kg_per_level : r.valor), Cómo: r.modo ? MODOS[r.modo] : '', Valoración: VALORACIONES[r.valoracion][1] }; }
    if (r.deporte) return { ...fila, Tipo: 'Deporte', Nombre: DEPORTES[r.deporte].nombre, 'Distancia (km)': String(r.distancia / 1000).replace('.', ','), 'Tiempo (min)': numero(r.segundos / 60), Ritmo: textoRitmo(r.deporte, r.distancia, r.segundos), Terreno: r.terreno, 'Desnivel (m)': r.desnivel, Notas: r.notas };
    const [nombre, unidad] = MEDIDAS[tipoMedida(r)];
    return { ...fila, Tipo: 'Cuerpo', Nombre: nombre, Valor: numero(valorMedida(r)), Unidad: unidad };
  });
  // La marca del principio hace que Excel lea bien las tildes.
  return { cuantas: filas.length, texto: '\ufeff' + [COLUMNAS, ...filas.map((f) => COLUMNAS.map((c) => f[c]))].map((l) => l.map(celda).join(';')).join('\r\n') + '\r\n' };
}
