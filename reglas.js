// Reglas del catálogo y de las copias. Sin pantalla ni base de datos: se prueban por separado.
export const GRUPOS = ['Pecho', 'Espalda', 'Bíceps', 'Tríceps', 'Hombros', 'Piernas', 'Core'];
export const VALORACIONES = { facil: ['😄', 'Fácil'], normal: ['🙂', 'Normal'], jodido: ['😤', 'Jodido'] };
export const MODOS = { una: 'Una mano', dos: 'Dos manos' };

export const gruposDe = (e) => [e.primary_group, ...e.secondary_groups];
export const tieneModos = (e) => e.execution_mode_separate_sequence === true;
export const sinDefinir = (e) => e.measurement_type === 'pending_definition';
export const esNivel = (e) => e.measurement_type === 'cable_stack_level';
export const conBarra = (e) => e.measurement_type === 'weight_added_excluding_bar';
export const esAsistida = (e) => e.assisted === true;
export const niveles = (e) => e.assistance_levels_kg ?? null;

export const numero = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

export function explicacion(e) {
  const lado = e.laterality === 'unilateral_per_side' || tieneModos(e) ? ` Apunta ${esNivel(e) ? 'el nivel' : 'el peso'} de un lado, sin sumar los dos.` : '';
  switch (e.measurement_type) {
    case 'weight_added_excluding_bar': return 'Escribe solo los kilos de los discos, sumando los dos lados.';
    case 'dumbbell_each': return 'Kilos de una mancuerna, no la suma de las dos.';
    case 'cable_stack_level': return `Número de nivel de la polea. Cada nivel son ${numero(e.kg_per_level)} kg.${lado}`;
    case 'assistance_level': return 'Kilos de ayuda que marca la máquina. Menos ayuda es mejor.';
    default: return `Kilos que marca la máquina.${lado}`;
  }
}
export const etiqueta = (e) => esNivel(e) ? 'Nivel' : esAsistida(e) ? 'Ayuda (kg)' : conBarra(e) ? 'Discos' : 'Peso (kg)';

export function textoValor(e, valor) {
  if (esNivel(e)) return `Nivel ${numero(valor)} (${numero(valor * e.kg_per_level)} kg)`;
  if (esAsistida(e)) return `${numero(valor)} kg de ayuda`;
  if (conBarra(e)) return valor === 0 ? 'Solo la barra' : `Barra + ${numero(valor)} kg`;
  return `${numero(valor)} kg`;
}

// Devuelve { valor } o { error }.
export function leerValor(e, texto) {
  const t = String(texto).trim().replace(',', '.');
  if (!t) return { error: esNivel(e) ? 'Escribe el nivel.' : esAsistida(e) ? 'Elige la ayuda.' : 'Escribe el peso.' };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { error: 'Escribe solo un número, por ejemplo 42,5.' };
  const valor = Number(t);
  if (esNivel(e) && (!Number.isInteger(valor) || valor < 1 || valor > 100)) return { error: 'El nivel tiene que ser un número entero, desde 1.' };
  if (niveles(e) && !niveles(e).includes(valor)) return { error: 'Ese nivel de ayuda no existe en la máquina.' };
  // Con barra, 0 significa la barra sola.
  if (valor === 0 && !conBarra(e)) return { error: 'El peso tiene que ser mayor que 0.' };
  if (valor > 1000) return { error: 'Ese peso es demasiado alto. Revísalo.' };
  return { valor };
}

const p2 = (n) => String(n).padStart(2, '0');
export const diaDe = (f) => `${f.getFullYear()}-${p2(f.getMonth() + 1)}-${p2(f.getDate())}`;
export const recientesPrimero = (a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado);

export function ultimo(registros) { return [...registros].sort(recientesPrimero)[0] ?? null; }
// Récord: la mayor carga o, en máquinas asistidas, la menor ayuda. Si se repite, la primera vez.
export function record(e, registros) {
  const s = esAsistida(e) ? -1 : 1;
  return [...registros].sort((a, b) => s * (b.valor - a.valor) || a.fecha.localeCompare(b.fecha))[0] ?? null;
}
export function porDias(registros) {
  const dias = new Map();
  for (const r of [...registros].sort(recientesPrimero)) {
    if (!dias.has(r.dia)) dias.set(r.dia, []);
    dias.get(r.dia).push(r);
  }
  return [...dias].sort((a, b) => b[0].localeCompare(a[0]));
}

// Toca recordar la copia: hay algo sin copiar y ha pasado al menos una semana.
export function tocaCopia({ registros, actividades = [], medidas = [], ajustes }, ahora) {
  const copia = ajustes.ultimaCopia ?? '';
  const nuevos = [...registros, ...actividades, ...medidas].filter((r) => r.modificado > copia).map((r) => r.modificado).sort();
  if (!nuevos.length || (ajustes.avisoCopia ?? '') === diaDe(ahora)) return false;
  return ahora - new Date(copia || nuevos[0]) >= 7 * 864e5;
}

/* ---------- Asistente: reglas fijas acordadas, sin tocar nunca lo apuntado ---------- */
export const MODALIDADES = {
  exigente: ['Exigente', 1, 'Te propone subir en cuanto te salga Normal una vez.'],
  equilibrado: ['Equilibrado', 2, 'Te propone subir cuando te salga Normal dos veces seguidas.'],
  conservador: ['Conservador', 3, 'Te propone subir cuando te salga Normal tres veces seguidas.'],
};
const DUREZA = { facil: 0, normal: 1, jodido: 2 };
const PAUSA = 21;
const diasEntre = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5);

// Un solo resultado por día: la mayor carga (o la menor ayuda) y, si se repite, la valoración más dura.
export function resultadosPorDia(e, registros) {
  const s = esAsistida(e) ? -1 : 1;
  return porDias(registros).reverse().map(([dia, rs]) => {
    const valor = rs.map((r) => r.valor).reduce((a, b) => (s * (b - a) > 0 ? b : a));
    const valoracion = rs.filter((r) => r.valor === valor).map((r) => r.valoracion).reduce((a, b) => (DUREZA[b] > DUREZA[a] ? b : a));
    return { dia, valor, valoracion };
  });
}
export function siguienteValor(e, valor) {
  if (niveles(e)) return niveles(e).filter((n) => n < valor).sort((a, b) => b - a)[0] ?? null;
  return e.increment ? Math.round((valor + e.increment) * 100) / 100 : null;
}
// Devuelve null si aún no hay nada apuntado, o { subir, valor, motivo }. valor es null si no se puede sugerir.
export function sugerencia(e, registros, modalidad, hoy) {
  const dias = resultadosPorDia(e, registros);
  if (!dias.length) return null;
  if (!niveles(e) && !e.increment) return { subir: false, valor: null, motivo: 'Todavía no puedo sugerirte peso aquí: falta saber de cuánto en cuánto sube.' };
  const umbral = MODALIDADES[modalidad][1];
  let racha = 0; let vuelta = false; let previo = null;
  for (const d of dias) {
    vuelta = previo !== null && diasEntre(previo.dia, d.dia) > PAUSA;
    if (vuelta || (previo && previo.valor !== d.valor)) racha = 0;
    racha = d.valoracion === 'normal' ? racha + 1 : 0;
    previo = d;
  }
  const mantener = (motivo) => ({ subir: false, valor: previo.valor, motivo });
  if (diasEntre(previo.dia, hoy) > PAUSA) return mantener(`Llevas más de ${PAUSA} días sin hacerlo. Retómalo sin subir.`);
  if (previo.valoracion === 'jodido') return mantener('La última vez te resultó Jodido.');
  if (vuelta) return mantener('La última vez volvías de una pausa larga. Repite antes de subir.');
  if (previo.valoracion === 'normal' && racha < umbral) {
    const faltan = umbral - racha;
    return mantener(faltan === 1 ? 'Una vez más en Normal y toca subir.' : `${faltan} veces más en Normal y toca subir.`);
  }
  const valor = siguienteValor(e, previo.valor);
  if (valor === null) return mantener('Ya usas la menor ayuda de la máquina.');
  return { subir: true, valor, motivo: previo.valoracion === 'facil' ? 'La última vez te resultó Fácil.'
    : racha === 1 ? 'La última vez te resultó Normal.' : `Llevas ${racha} veces seguidas en Normal.` };
}

/* ---------- Copias ---------- */
export const FORMATO = 'entreno-copia';
export const VERSION_FORMATO = 2; // la 2 añade actividades y medidas; las copias de la 1 se siguen recuperando
const fechaOk = (t) => typeof t === 'string' && !Number.isNaN(Date.parse(t));
const objeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function crearCopia({ registros, actividades, medidas, borrados, ajustes }, version, ahora = new Date()) {
  return { formato: FORMATO, versionFormato: VERSION_FORMATO, versionApp: version, creada: ahora.toISOString(), registros, actividades, medidas, borrados, ajustes };
}
export function validarCopia(texto, catalogo) {
  let c;
  try { c = JSON.parse(texto); } catch { throw new Error('el archivo está dañado o no es una copia.'); }
  if (c?.formato !== FORMATO) throw new Error('este archivo no es una copia de Entreno.');
  if (!Number.isInteger(c.versionFormato) || c.versionFormato < 1) throw new Error('la copia está dañada.');
  if (c.versionFormato > VERSION_FORMATO) throw new Error('la copia es de una versión más nueva. Actualiza la app y vuelve a probar.');
  if (c.versionFormato === 1) { c.actividades = []; c.medidas = []; }
  const ejercicios = new Map(catalogo.map((e) => [e.id, e]));
  const ids = new Set();
  const comun = (r) => objeto(r) && typeof r.id === 'string' && r.id && !ids.has(r.id) && ids.add(r.id) && fechaOk(r.fecha) && fechaOk(r.creado) && /^\d{4}-\d{2}-\d{2}$/.test(r.dia);
  const positivo = (n) => typeof n === 'number' && n > 0 && Number.isFinite(n);
  const actividadOk = (a) => comun(a) && ['running', 'cycling', 'swimming'].includes(a.deporte) && positivo(a.distancia) && positivo(a.segundos) &&
    (a.terreno === null || typeof a.terreno === 'string') && (a.desnivel === null || (typeof a.desnivel === 'number' && a.desnivel >= 0)) && typeof a.notas === 'string';
  const registroOk = (r) => comun(r) &&
    ejercicios.has(r.ejercicio) && typeof r.valor === 'number' && r.valor >= 0 && r.valor <= 1000 &&
    Object.hasOwn(VALORACIONES, r.valoracion) && (tieneModos(ejercicios.get(r.ejercicio)) ? Object.hasOwn(MODOS, r.modo) : r.modo === null);
  const bien = fechaOk(c.creada) && Array.isArray(c.registros) && c.registros.every(registroOk) &&
    Array.isArray(c.actividades) && c.actividades.every(actividadOk) && Array.isArray(c.medidas) && c.medidas.every((m) => comun(m) && positivo(m.peso)) &&
    Array.isArray(c.borrados) && c.borrados.every((b) => objeto(b) && typeof b.id === 'string' && fechaOk(b.fecha)) && objeto(c.ajustes) &&
    (c.ajustes.nombres === undefined || (objeto(c.ajustes.nombres) && Object.values(c.ajustes.nombres).every((n) => typeof n === 'string')));
  if (!bien) throw new Error('la copia está incompleta o dañada.');
  return c;
}
