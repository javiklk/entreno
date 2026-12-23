importScripts('version.js');
const { VERSION, PREFIJO, ARCHIVOS } = self.APP;
const CACHE = PREFIJO + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Solo se borran versiones antiguas de esta app, nunca las de otra web de la misma dirección.
    for (const k of await caches.keys()) if (k.startsWith(PREFIJO) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardado = await cache.match(e.request, { ignoreSearch: true });
    if (guardado) return guardado;
    if (e.request.mode === 'navigate') {
      const inicio = await cache.match('./');
      if (inicio) return inicio;
    }
    return fetch(e.request);
  })());
});
