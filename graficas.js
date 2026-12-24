// Gráficas de una sola serie. Al tocar, muestran el dato exacto; debajo hay siempre una tabla.
const NS = 'http://www.w3.org/2000/svg';
const AN = 340; const AL = 190; const IZQ = 42; const DER = 12; const ARR = 12; const ABA = 26;
const s = (tag, props = {}, ...hijos) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) el.setAttribute(k, v); el.append(...hijos); return el; };
const html = (tag, clase, ...hijos) => { const el = document.createElement(tag); if (clase) el.className = clase; el.append(...hijos); return el; };
function marcas(min, max, cuantas = 4, enteras = false) {
  const bruto = (max - min || 1) / cuantas; const pot = 10 ** Math.floor(Math.log10(bruto));
  let paso = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((k) => k >= bruto); if (enteras) paso = Math.max(1, Math.ceil(paso));
  const l = []; for (let v = Math.floor(min / paso) * paso; v < max + paso; v += paso) l.push(Math.round(v * 1000) / 1000);
  return l;
}
const corto = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

// puntos: [{ x (número), valor, eje (texto corto), titulo, detalle }]
function montar({ puntos, tipo, nombre, unidad = '', arrastrar = true, tabla: conTabla = true }) {
  const vals = puntos.map((p) => p.valor); const barras = tipo === 'barras';
  let min = barras ? 0 : Math.min(...vals); let max = Math.max(...vals);
  if (!barras && min === max) { min -= 5; max += 5; }
  const ejes = marcas(min, max, 4, barras).filter((v) => barras || v >= 0); min = ejes[0]; max = ejes.at(-1);
  const w = AN - IZQ - DER; const hh = AL - ARR - ABA; const n = puntos.length;
  const Y = (v) => ARR + hh * (1 - (v - min) / (max - min || 1));
  const x0 = puntos[0].x; const x1 = puntos.at(-1).x;
  const X = (p, i) => (barras ? IZQ + w * (i + 0.5) / n : x1 === x0 ? IZQ + w / 2 : IZQ + 8 + (w - 16) * (p.x - x0) / (x1 - x0));
  const xs = puntos.map(X);
  const svg = s('svg', { viewBox: `0 0 ${AN} ${AL}`, class: 'grafica', role: 'img', tabindex: 0, 'aria-label': `${nombre}. Usa las flechas para recorrer los datos.` });
  for (const v of ejes) svg.append(s('line', { class: 'reja', x1: IZQ, x2: AN - DER, y1: Y(v), y2: Y(v) }), s('text', { class: 'eje', x: IZQ - 6, y: Y(v) + 4, 'text-anchor': 'end' }, corto(v)));
  // Pocas etiquetas abajo, para que no se pisen.
  let hueco = -Infinity; const ultimaX = xs.at(-1);
  xs.forEach((x, i) => { const fin = i === n - 1; if (!fin && (x - hueco < 58 || ultimaX - x < 58)) return; hueco = x;
    svg.append(s('text', { class: 'eje', x: Math.min(Math.max(x, IZQ + 10), AN - DER - 14), y: AL - 8, 'text-anchor': 'middle' }, puntos[i].eje)); });
  const guia = s('line', { class: 'guia', y1: ARR, y2: AL - ABA }); const formas = [];
  if (barras) {
    const a = Math.min(24, w / n - 2);
    puntos.forEach((p, i) => { const y = Y(p.valor); const al = AL - ABA - y; const r = Math.min(4, a / 2, al);
      formas.push(s('path', { class: 'relleno', d: al <= 0 ? '' : `M${xs[i] - a / 2} ${AL - ABA}V${y + r}q0 ${-r} ${r} ${-r}h${a - 2 * r}q${r} 0 ${r} ${r}V${AL - ABA}z` })); });
  } else {
    svg.append(guia, s('path', { class: 'trazo', d: puntos.map((p, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)} ${Y(p.valor).toFixed(1)}`).join('') }));
    puntos.forEach((p, i) => formas.push(s('circle', { class: 'punto', cx: xs[i], cy: Y(p.valor), r: n > 40 ? 2.5 : 4.5 })));
  }
  svg.append(...formas);
  const lectura = html('p', 'lectura'); lectura.setAttribute('aria-live', 'polite');
  let sel;
  const elegir = (i) => { sel = Math.min(n - 1, Math.max(0, i)); const p = puntos[sel];
    lectura.replaceChildren(html('strong', '', p.titulo), html('span', '', p.detalle));
    formas.forEach((f, k) => f.classList.toggle('activo', k === sel)); guia.setAttribute('x1', xs[sel]); guia.setAttribute('x2', xs[sel]); };
  const cerca = (ev) => { const c = svg.getBoundingClientRect(); const x = (ev.clientX - c.left) * AN / c.width; elegir(xs.reduce((m, v, i) => (Math.abs(v - x) < Math.abs(xs[m] - x) ? i : m), 0)); };
  // Si la gráfica está en una tira que se desliza, el dedo mueve la tira y solo cuenta el toque.
  svg.addEventListener('click', cerca); svg.addEventListener('pointermove', (ev) => { if (arrastrar || ev.pointerType === 'mouse') cerca(ev); });
  svg.addEventListener('keydown', (ev) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); elegir(sel + d); } });
  elegir(n - 1);
  const tabla = html('table', '', html('tbody', '', ...[...puntos].reverse().map((p) => html('tr', '', html('th', '', p.detalle), html('td', '', p.titulo)))));
  return html('figure', 'figura', lectura, ...(unidad ? [html('small', 'unidad', unidad)] : []), svg, ...(conTabla ? [html('details', '', html('summary', '', 'Ver los datos'), tabla)] : []));
}
export const linea = (o) => montar({ ...o, tipo: 'linea' });
export const barras = (o) => montar({ ...o, tipo: 'barras' });
