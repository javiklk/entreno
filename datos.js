// Datos guardados en el móvil (IndexedDB). Nada sale de aquí salvo la copia que guarda el usuario.
const ALMACENES = ['registros', 'borrados', 'ajustes'];
let conexion;
function abrir() {
  conexion ??= new Promise((ok, mal) => {
    const r = indexedDB.open('entreno-app', 1);
    r.onupgradeneeded = (ev) => {
      // Cada cambio futuro de estructura añade aquí su paso, sin tocar los anteriores.
      if (ev.oldVersion < 1) {
        r.result.createObjectStore('registros', { keyPath: 'id' });
        r.result.createObjectStore('borrados', { keyPath: 'id' });
        r.result.createObjectStore('ajustes', { keyPath: 'clave' });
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
  return () => ({ registros: p.registros.result, borrados: p.borrados.result,
    ajustes: Object.fromEntries(p.ajustes.result.map((x) => [x.clave, x.valor])) });
});
export const guardarRegistro = (r) => operar('readwrite', (s) => { s.registros.put(r); s.borrados.delete(r.id); });
// Se recuerda lo borrado para que no reaparezca al juntar copias en el futuro.
export const borrarRegistro = (id) => operar('readwrite', (s) => { s.registros.delete(id); s.borrados.put({ id, fecha: new Date().toISOString() }); });
export const guardarAjuste = (clave, valor) => operar('readwrite', (s) => { s.ajustes.put({ clave, valor }); });
export const sustituirTodo = ({ registros, borrados, ajustes }) => operar('readwrite', (s) => {
  for (const a of ALMACENES) s[a].clear();
  registros.forEach((r) => s.registros.put(r));
  borrados.forEach((b) => s.borrados.put(b));
  Object.entries(ajustes).forEach(([clave, valor]) => s.ajustes.put({ clave, valor }));
});
