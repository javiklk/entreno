// Datos guardados en el móvil (IndexedDB). Nada sale de aquí salvo la copia que guarda el usuario.
const ALMACENES = ['registros', 'actividades', 'medidas', 'borrados', 'ajustes'];
let conexion;
function abrir() {
  conexion ??= new Promise((ok, mal) => {
    const r = indexedDB.open('entreno-app', 2);
    r.onupgradeneeded = (ev) => {
      // Cada cambio futuro de estructura añade aquí su paso, sin tocar los anteriores.
      if (ev.oldVersion < 1) {
        r.result.createObjectStore('registros', { keyPath: 'id' });
        r.result.createObjectStore('borrados', { keyPath: 'id' });
        r.result.createObjectStore('ajustes', { keyPath: 'clave' });
      }
      if (ev.oldVersion < 2) {
        r.result.createObjectStore('actividades', { keyPath: 'id' });
        r.result.createObjectStore('medidas', { keyPath: 'id' });
      }
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); conexion = undefined; };
      ok(r.result);
    };
    r.onerror = () => { conexion = undefined; mal(r.error); };
  });
  return conexion;
}
// Cada operación se aplica entera o no se aplica.
async function operar(modo, accion) {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const t = db.transaction(ALMACENES, modo);
    let salida;
    t.oncomplete = () => ok(typeof salida === 'function' ? salida() : undefined);
    t.onabort = t.onerror = () => mal(t.error ?? new Error('no se ha podido guardar'));
    salida = accion(Object.fromEntries(ALMACENES.map((a) => [a, t.objectStore(a)])));
  });
}
export const leerTodo = () => operar('readonly', (s) => {
  const p = Object.fromEntries(ALMACENES.map((a) => [a, s[a].getAll()]));
  return () => ({ registros: p.registros.result, actividades: p.actividades.result, medidas: p.medidas.result, borrados: p.borrados.result,
    ajustes: Object.fromEntries(p.ajustes.result.map((x) => [x.clave, x.valor])) });
});
// almacen: 'registros' (gimnasio), 'actividades' (otros deportes) o 'medidas' (peso corporal).
export const guardar = (almacen, x) => operar('readwrite', (s) => { s[almacen].put(x); s.borrados.delete(x.id); });
// Se recuerda lo borrado para que no reaparezca al juntar copias en el futuro.
export const borrar = (almacen, id) => operar('readwrite', (s) => { s[almacen].delete(id); s.borrados.put({ id, fecha: new Date().toISOString() }); });
export const guardarAjuste = (clave, valor) => operar('readwrite', (s) => { s.ajustes.put({ clave, valor }); });
export const sustituirTodo = (d) => operar('readwrite', (s) => {
  for (const a of ALMACENES) s[a].clear();
  for (const a of ['registros', 'actividades', 'medidas', 'borrados']) d[a].forEach((x) => s[a].put(x));
  Object.entries(d.ajustes).forEach(([clave, valor]) => s.ajustes.put({ clave, valor }));
});
