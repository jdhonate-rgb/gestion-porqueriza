/* Ayudas de consulta compartidas (Ventas, Gastos): períodos rápidos, rango de fechas y descarga a Excel. */
import { today, addDays, esc } from './lib.js';

const ymd = (d) => d.toISOString().slice(0, 10);

/** Rango [desde, hasta] para un período rápido; vacío = todo el tiempo */
export function rangoRapido(clave) {
  const hoy = today();
  const d = new Date(`${hoy}T12:00:00`);
  if (clave === 'hoy') return { desde: hoy, hasta: hoy };
  if (clave === 'ayer') { const a = addDays(hoy, -1); return { desde: a, hasta: a }; }
  if (clave === '7') return { desde: addDays(hoy, -6), hasta: hoy };
  if (clave === 'mes') return { desde: ymd(new Date(d.getFullYear(), d.getMonth(), 1)), hasta: hoy };
  if (clave === 'mes-pasado') return { desde: ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), hasta: ymd(new Date(d.getFullYear(), d.getMonth(), 0)) };
  return { desde: '', hasta: '' };
}

const RAPIDOS = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', 'Últimos 7 días'], ['mes', 'Este mes'], ['mes-pasado', 'Mes pasado'], ['todo', 'Todo']];

/** Botones de período rápido y campos Desde / Hasta */
export function filtroFechasHtml(st) {
  const activo = RAPIDOS.find(([k]) => { const r = rangoRapido(k); return r.desde === (st.desde || '') && r.hasta === (st.hasta || '') && !st.mes; });
  return `<div class="rapidos" role="group" aria-label="Período">${RAPIDOS.map(([k, t]) => `<button type="button" class="chip-filtro${activo && activo[0] === k ? ' on' : ''}" data-rapido="${k}">${t}</button>`).join('')}</div>
    <div class="campo"><label for="f-desde">Desde</label><input id="f-desde" type="date" value="${esc(st.desde || '')}"></div>
    <div class="campo"><label for="f-hasta">Hasta</label><input id="f-hasta" type="date" value="${esc(st.hasta || '')}"></div>`;
}

/** true si la fecha ISO cae dentro del rango elegido */
export const enRango = (fecha, st) => {
  const f = String(fecha).slice(0, 10);
  return (!st.desde || f >= st.desde) && (!st.hasta || f <= st.hasta);
};

/** Descarga un CSV que Excel abre bien (UTF-8 con marca BOM y separador ;) */
export function descargarCSV(nombre, columnas, filas) {
  const cel = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const txt = [columnas.map((c) => cel(c.t)).join(';'), ...filas.map((f) => columnas.map((c) => cel(c.v(f))).join(';'))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', txt], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${nombre}-${today()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
