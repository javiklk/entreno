// Junta los datos de este móvil con los de una copia, sin duplicar nada. Sin pantalla: se prueba por separado.
// Reglas: cada registro se reconoce por su identificador; si está en los dos sitios, vale el que se cambió más tarde;
// lo borrado no vuelve, salvo que se haya cambiado después de borrarlo; en los ajustes manda este móvil.
import { tipoMedida } from './cuentas.js';
const igual = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const mismaMedicion = (a, b) => JSON.stringify([a.measurement_type, a.kg_per_level ?? null, a.assistance_levels_kg ?? null]) === JSON.stringify([b.measurement_type, b.kg_per_level ?? null, b.assistance_levels_kg ?? null]);

export function juntar(mia, copia, base) {
  // Ejercicios propios. El mismo ejercicio creado en los dos móviles se une en uno.
  const propios = [...(mia.ajustes.propios ?? [])]; const cambio = new Map();
  for (const x of copia.ajustes.propios ?? []) {
    if (propios.some((p) => p.id === x.id)) continue;
    const mismo = propios.find((p) => igual(p.name_es, x.name_es) && mismaMedicion(p, x));
    if (mismo) { cambio.set(x.id, mismo.id); continue; }
    let nombre = x.name_es; for (let n = 2; [...base, ...propios].some((p) => igual(p.name_es, nombre)); n += 1) nombre = `${x.name_es} (${n})`;
    propios.push({ ...x, name_es: nombre });
  }
  const suId = (id) => cambio.get(id) ?? id;
  const suya = { ...copia, registros: copia.registros.map((r) => (cambio.has(r.ejercicio) ? { ...r, ejercicio: suId(r.ejercicio) } : r)) };

  const marcas = new Map();
  for (const b of [...mia.borrados, ...copia.borrados]) if (!(marcas.get(b.id) >= b.fecha)) marcas.set(b.id, b.fecha);
  const unir = (clave) => {
    const todos = new Map(mia[clave].map((r) => [r.id, r]));
    for (const r of suya[clave]) { const m = todos.get(r.id); if (!m || r.modificado > m.modificado) todos.set(r.id, r); }
    return [...todos.values()].filter((r) => { const b = marcas.get(r.id); if (!b) return true; if (r.modificado > b) { marcas.delete(r.id); return true; } return false; });
  };
  const registros = unir('registros'); const actividades = unir('actividades');
  // De peso y medidas solo hay una de cada tipo por día: la última que se apuntó.
  const porDia = new Map();
  for (const m of unir('medidas')) { const k = `${m.dia}|${tipoMedida(m)}`; const o = porDia.get(k); if (!o || m.modificado > o.modificado || (m.modificado === o.modificado && m.id > o.id)) porDia.set(k, m); }
  const medidas = [...porDia.values()];

  const quedan = propios.filter((e) => { if (!marcas.has(e.id)) return true; if (registros.some((r) => r.ejercicio === e.id)) { marcas.delete(e.id); return true; } return false; });
  const hay = new Set([...base, ...quedan].map((e) => e.id));
  const grupos = (mia.ajustes.grupos ?? []).map((g) => ({ ...g }));
  for (const x of copia.ajustes.grupos ?? []) {
    if (grupos.some((g) => g.id === x.id)) continue;
    const suyos = x.ejercicios.map(suId); const mismo = grupos.find((g) => igual(g.nombre, x.nombre));
    if (mismo) mismo.ejercicios = [...new Set([...mismo.ejercicios, ...suyos])]; else grupos.push({ ...x, ejercicios: suyos });
  }
  const perfil = { ...copia.ajustes.perfil }; for (const [k, v] of Object.entries(mia.ajustes.perfil ?? {})) if (v !== '') perfil[k] = v;
  const { ultimaCopia, avisoCopia, repetir, ...suyos } = copia.ajustes;
  const ajustes = { ...suyos, ...mia.ajustes, perfil, nombres: { ...copia.ajustes.nombres, ...mia.ajustes.nombres }, propios: quedan,
    grupos: grupos.filter((g) => !marcas.has(g.id)).map((g) => ({ ...g, ejercicios: g.ejercicios.filter((id) => hay.has(id)) })) };
  const datos = { registros, actividades, medidas, borrados: [...marcas].map(([id, fecha]) => ({ id, fecha })), ajustes };

  const lista = (d) => [...d.registros, ...d.actividades, ...d.medidas]; const mios = new Map(lista(mia).map((r) => [r.id, r])); const final = lista(datos); const ids = new Set(final.map((r) => r.id));
  const nuevosDe = (clave) => ajustes[clave].filter((x) => !(mia.ajustes[clave] ?? []).some((y) => y.id === x.id)).length;
  return { datos, resumen: { nuevos: final.filter((r) => !mios.has(r.id)).length, cambiados: final.filter((r) => mios.has(r.id) && mios.get(r.id).modificado !== r.modificado).length,
    quitados: [...mios.keys()].filter((id) => !ids.has(id)).length, ejercicios: nuevosDe('propios'), grupos: nuevosDe('grupos') } };
}
