// Qué foto de máquina lleva cada ejercicio. Varios pueden compartir la misma.
const POR_FOTO = {
  m1033: ['PEC-001', 'PEC-002', 'ESP-007', 'HMB-004'], m2040: ['PEC-004'], m2084: ['PEC-005'], m2085: ['PEC-006', 'ESP-002'],
  m2088: ['PEC-007', 'ESP-001'], m2041: ['ESP-003'], 'm2095-remo': ['ESP-004'], 'm2095-jalon': ['ESP-005'], m2098: ['ESP-006'],
  m2049: ['ESP-008'], f1070: ['BIC-001'], m2076: ['HMB-001'], m2048: ['CORE-001'], m2083: ['PIE-001', 'PIE-002'],
  m2025: ['PIE-003'], m2026: ['PIE-004'], m2027: ['PIE-005'], m2087: ['PIE-006', 'PIE-007'],
};
const FOTOS = Object.fromEntries(Object.entries(POR_FOTO).flatMap(([f, ids]) => ids.map((id) => [id, `foto-${f}`])));
const existe = (n) => self.APP.ARCHIVOS.includes(`img/${n}.webp`);
export const foto = (id) => FOTOS[id] && existe(FOTOS[id]) ? `img/${FOTOS[id]}.webp` : null;
export const dibujo = (id) => existe(id) ? `img/${id}.webp` : null;
export const miniatura = (id) => (foto(id) ?? dibujo(id))?.replace('.webp', '-mini.webp') ?? null;
