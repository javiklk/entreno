// Qué foto de máquina lleva cada ejercicio. Varios pueden compartir la misma.
const POR_FOTO = {
  m1033: ['PEC-001', 'PEC-002', 'ESP-007', 'HMB-004'], m2040: ['PEC-004'], m2084: ['PEC-005'], m2085: ['PEC-006', 'ESP-002'],
  m2088: ['PEC-007', 'ESP-001'], m2041: ['ESP-003'], 'm2095-remo': ['ESP-004'], 'm2095-jalon': ['ESP-005'], m2098: ['ESP-006'],
  m2049: ['ESP-008'], f1070: ['BIC-001'], m2076: ['HMB-001'], m2048: ['CORE-001'], m2083: ['PIE-001', 'PIE-002'],
  m2025: ['PIE-003'], m2026: ['PIE-004'], m2027: ['PIE-005'], m2087: ['PIE-006', 'PIE-007'],
};
const FOTOS = Object.fromEntries(Object.entries(POR_FOTO).flatMap(([f, ids]) => ids.map((id) => [id, `foto-${f}`])));
const existe = (n) => self.APP.ARCHIVOS.includes(`img/${n}.webp`);
const ruta = (n) => (n && existe(n) ? `img/${n}.webp` : null);
// Los ejercicios propios llevan una sola imagen, elegida entre las que ya trae la app.
export const foto = (e) => (e.propio ? ruta(e.imagen) : ruta(FOTOS[e.id]));
export const dibujo = (e) => (e.propio ? null : ruta(e.id));
export const miniatura = (e) => (foto(e) ?? dibujo(e))?.replace('.webp', '-mini.webp') ?? null;
export const galeria = () => self.APP.ARCHIVOS.map((a) => /^img\/(foto-.+|[A-Z]+-\d+)-mini\.webp$/.exec(a)?.[1]).filter(Boolean).sort((a, b) => b.startsWith('foto-') - a.startsWith('foto-'));
export const usos = (n) => POR_FOTO[n.replace('foto-', '')] ?? [n];
