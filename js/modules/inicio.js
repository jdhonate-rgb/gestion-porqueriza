/* Inicio: panel gerencial. Una sola consulta (panel_gerencial) trae todo; aquí solo se dibuja. */
import { db, q, money, num, esc, today, errorHtml } from '../lib.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mesCorto = (iso) => MESES[Number(String(iso).slice(5, 7)) - 1] || '';
const mesLargo = (iso) => new Date(`${String(iso).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-CO', { month: 'long' });
const N = (v) => Number(v) || 0;

/* Cifras compactas para etiquetas de gráficas: $1,6 M · $350 mil */
function corto(n) {
  const v = N(n), a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e6) return `${s}$${(a / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3).toLocaleString('es-CO')} mil`;
  return `${s}$${Math.round(a)}`;
}

function saludo() {
  const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Bogota' }));
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}
function fechaLarga() {
  const t = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* Variación porcentual contra el mes anterior */
function delta(actual, previo) {
  if (!N(previo)) return N(actual) ? '<span class="pg-delta pg-sube">Primer mes con movimiento</span>' : '<span class="pg-delta">Sin movimiento aún</span>';
  const p = ((N(actual) - N(previo)) / N(previo)) * 100;
  const cls = p > 0.5 ? 'pg-sube' : p < -0.5 ? 'pg-baja' : '';
  const flecha = p > 0.5 ? '▲' : p < -0.5 ? '▼' : '■';
  return `<span class="pg-delta ${cls}">${flecha} ${Math.abs(p).toLocaleString('es-CO', { maximumFractionDigits: 0 })}% vs. ${mesLargo(MES_PREV)}</span>`;
}
let MES_PREV = '';

const kpi = ({ icono, etiqueta, valor, pie, tono = '', href = '' }) => {
  const tag = href ? `a href="${href}"` : 'div';
  const fin = href ? 'a' : 'div';
  return `<${tag} class="pg-kpi ${tono}"><span class="pg-kpi-ico" aria-hidden="true">${icono}</span>
    <span class="pg-kpi-et">${esc(etiqueta)}</span>
    <strong class="pg-kpi-val">${valor}</strong>
    <span class="pg-kpi-pie">${pie || ''}</span></${fin}>`;
};

const I = {
  ventas: '<svg viewBox="0 0 24 24"><path d="M4 19V9m6 10V5m6 14v-7m4 7H3"/></svg>',
  dinero: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
  cartera: '<svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5zM8 12h8M8 16h5"/></svg>',
  cerdo: '<svg viewBox="0 0 24 24"><path d="M5 10c0-3 3-5 7-5s7 2 7 5v4c0 2-2 4-4 4H9c-2 0-4-2-4-4zM9 11h.01M15 11h.01M10 15h4"/></svg>',
  capital: '<svg viewBox="0 0 24 24"><path d="M12 3v18M16 7.5C16 6 14.2 5 12 5S8 6 8 7.7 9.6 10 12 11s4 1.5 4 3.3S14.2 18 12 18s-4-1-4-2.5"/></svg>',
  banco: '<svg viewBox="0 0 24 24"><path d="M3 10l9-6 9 6M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18"/></svg>',
};

/* ---------- Columnas agrupadas (HTML/CSS: el texto siempre se lee bien en celular) ---------- */
function columnas({ meses, series, alt }) {
  const max = Math.max(1, ...meses.flatMap((m) => series.map((s) => Math.max(0, N(m[s.k])))));
  const cols = meses.map((m) => `
    <div class="pg-col">
      <div class="pg-barras">${series.map((s) => {
    const v = Math.max(0, N(m[s.k]));
    return `<span class="pg-barra ${s.cls}" style="height:${Math.max(v ? 3 : 0, (v / max) * 100)}%" title="${esc(s.n)}: ${esc(money(v))}"></span>`;
  }).join('')}</div>
      <span class="pg-mes">${mesCorto(m.mes)}</span>
    </div>`).join('');
  const leyenda = series.map((s) => `<li><i class="pg-punto ${s.cls}"></i>${esc(s.n)}</li>`).join('');
  const tabla = `<details class="pg-det"><summary>Ver cifras</summary><div class="tabla-wrap"><table class="tabla"><thead><tr><th>Mes</th>${series.map((s) => `<th class="der">${esc(s.n)}</th>`).join('')}</tr></thead><tbody>
    ${meses.map((m) => `<tr><td>${mesCorto(m.mes)}</td>${series.map((s) => `<td class="der">${money(m[s.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  return `<div class="pg-cols" role="img" aria-label="${esc(alt)}">${cols}</div><ul class="pg-ley">${leyenda}</ul>${tabla}`;
}

/* ---------- Barra apilada (cartera por antigüedad, costos) ---------- */
const apilada = (partes, total) => `<div class="pg-apilada" aria-hidden="true">${partes.filter((p) => N(p.v) > 0)
  .map((p) => `<span class="${p.cls}" style="flex:${N(p.v)} 1 0" title="${esc(p.n)}: ${esc(money(p.v))}"></span>`).join('') || '<span class="pg-vacia" style="flex:1"></span>'}</div>`;

function cardCartera(d) {
  const e = d.cartera_edad || {};
  const t = N(e.total);
  const tramos = [
    { n: '0 a 15 días', v: e.d0_15, cls: 'c-ok' },
    { n: '16 a 30 días', v: e.d16_30, cls: 'c-aten' },
    { n: '31 a 60 días', v: e.d31_60, cls: 'c-alto' },
    { n: 'Más de 60 días', v: e.d61_mas, cls: 'c-crit' },
  ];
  const deud = (d.deudores || []).map((x) => `
    <li><a href="#/ruta-cobro"><span class="pg-nom">${esc(x.nombre)}<small>${num(x.ventas_pendientes)} venta${N(x.ventas_pendientes) === 1 ? '' : 's'} · hace ${num(x.dias_deuda_mas_antigua)} días</small></span>
    <strong>${money(x.saldo_total)}</strong></a></li>`).join('');
  return `<section class="pg-card pg-cartera"><header><h2>Cartera por antigüedad</h2><p>${t ? `${money(t)} por cobrar a ${num(d.clientes_con_deuda)} cliente${N(d.clientes_con_deuda) === 1 ? '' : 's'}` : 'Nadie te debe plata'}</p></header>
    ${t ? `${apilada(tramos, t)}
    <ul class="pg-tramos">${tramos.map((x) => `<li><i class="pg-punto ${x.cls}"></i><span>${x.n}</span><strong>${money(x.v)}</strong><em>${t ? Math.round((N(x.v) / t) * 100) : 0}%</em></li>`).join('')}</ul>
    <h3 class="pg-sub">Quién más debe</h3><ul class="pg-lista">${deud}</ul>` : '<p class="pg-ok-msg">Toda la cartera está al día.</p>'}
  </section>`;
}

function cardLotes(d) {
  const lotes = (d.lotes || []).filter((l) => N(l.ingresados) > 0);
  if (!lotes.length) return '';
  const max = Math.max(1, ...lotes.map((l) => N(l.costo_total)));
  const total = lotes.reduce((t, l) => t + N(l.costo_total), 0);
  const filas = lotes.map((l) => {
    const porCerdo = N(l.ingresados) ? N(l.costo_total) / N(l.ingresados) : 0;
    return `<li class="pg-lote"><div class="pg-lote-cab"><strong>${esc(l.nombre)}</strong><span>${num(l.en_lote)} en granja${N(l.sacrificados) ? ` · ${num(l.sacrificados)} sacrificado${N(l.sacrificados) === 1 ? '' : 's'}` : ''}</span></div>
      <div class="pg-lote-barra" style="width:${Math.max(6, (N(l.costo_total) / max) * 100)}%">${apilada([
    { n: 'Cerdos', v: l.costo_cerdos, cls: 'k-cerdos' }, { n: 'Alimento', v: l.costo_alimento, cls: 'k-alim' }, { n: 'Otros gastos', v: l.costo_gastos, cls: 'k-gasto' },
  ], l.costo_total)}</div>
      <div class="pg-lote-pie"><span>${money(l.costo_total)} invertidos</span><span>${money(porCerdo)} por cerdo${N(l.ingresos) ? ` · vendido ${money(l.ingresos)}` : ''}</span></div></li>`;
  }).join('');
  return `<section class="pg-card pg-lotes"><header><h2>Capital invertido por lote</h2><p>${money(total)} entre cerdos, alimento y gastos</p></header>
    <ul class="pg-ley"><li><i class="pg-punto k-cerdos"></i>Cerdos</li><li><i class="pg-punto k-alim"></i>Alimento</li><li><i class="pg-punto k-gasto"></i>Otros gastos</li></ul>
    <ul class="pg-lista-lotes">${filas}</ul></section>`;
}

function cardBodega(d) {
  const b = d.bodega || [];
  if (!b.length) return '';
  const filas = b.map((x) => {
    const dias = x.dias_restantes === null || x.dias_restantes === undefined ? null : N(x.dias_restantes);
    const cant = N(x.cantidad);
    const estado = dias === null ? (cant > 0 ? 'ok' : 'sin') : dias < 7 ? 'crit' : dias < 15 ? 'aten' : 'ok';
    const pct = dias === null ? (cant > 0 ? 100 : 0) : Math.min(100, (dias / 30) * 100);
    const txt = dias === null ? (cant > 0 ? 'Sin consumo en 30 días' : 'Sin existencias') : dias <= 0 ? 'Se acabó' : `Alcanza ${num(dias)} días`;
    return `<li class="pg-bod"><div><strong>${esc(x.alimento)}</strong><span>${num(cant)} ${esc(x.unidad)} · ${money(x.valor)}</span></div>
      <div class="pg-medidor ${estado}" role="img" aria-label="${esc(txt)}"><span style="width:${pct}%"></span></div><em class="pg-est ${estado}">${txt}</em></li>`;
  }).join('');
  return `<section class="pg-card pg-bodega"><header><h2>Alimento en bodega</h2><p>${money((d.resumen || {}).valor_bodega)} en existencias · consumo de los últimos 30 días</p></header><ul class="pg-lista-bod">${filas}</ul>
    <a class="btn btn-suave btn-chico" href="#/alimentos">Comprar alimento</a></section>`;
}

function cardParaHoy(d) {
  const c = d.cobros || {};
  const alertas = [];
  (d.bodega || []).forEach((x) => {
    if (x.dias_restantes !== null && x.dias_restantes !== undefined && N(x.dias_restantes) < 7) alertas.push({ cls: 'crit', t: `${esc(x.alimento)}: ${N(x.dias_restantes) <= 0 ? 'se acabó' : `alcanza ${num(x.dias_restantes)} días`}`, href: '#/alimentos' });
  });
  (d.por_pagar || []).forEach((x) => alertas.push({ cls: 'aten', t: `Por pagar compra de cerdos (Lote ${esc(x.lote_id)}): ${money(x.saldo)}`, href: '#/compras-cerdos' }));
  (d.cuentas || []).filter((x) => !x.tiene_saldo_inicial).forEach((x) => alertas.push({ cls: 'aten', t: `Falta el saldo inicial de «${esc(x.nombre)}»: su saldo no es real todavía`, href: '#/cuentas' }));
  if (N(c.atrasados_n)) alertas.unshift({ cls: 'crit', t: `${num(c.atrasados_n)} cobro${N(c.atrasados_n) === 1 ? '' : 's'} atrasado${N(c.atrasados_n) === 1 ? '' : 's'} por ${money(c.atrasados_monto)}`, href: '#/ruta-cobro' });
  return `<section class="pg-card pg-hoy"><header><h2>Para hoy</h2><p>Lo que pide tu atención</p></header>
    <div class="pg-mini">
      <a href="#/ruta-cobro" class="${N(c.hoy_n) ? 'ok' : ''}"><strong>${num(c.hoy_n)}</strong><span>Cobros hoy${N(c.hoy_n) ? ` · ${corto(c.hoy_monto)}` : ''}</span></a>
      <a href="#/ruta-cobro" class="${N(c.atrasados_n) ? 'crit' : ''}"><strong>${num(c.atrasados_n)}</strong><span>Atrasados${N(c.atrasados_n) ? ` · ${corto(c.atrasados_monto)}` : ''}</span></a>
      <a href="#/ruta-cobro"><strong>${num(c.proximos_n)}</strong><span>Próx. 7 días${N(c.proximos_n) ? ` · ${corto(c.proximos_monto)}` : ''}</span></a>
    </div>
    ${alertas.length ? `<ul class="pg-alertas">${alertas.map((a) => `<li class="${a.cls}"><a href="${a.href}">${a.t}</a></li>`).join('')}</ul>` : '<p class="pg-ok-msg">Todo en orden: no hay alertas.</p>'}
  </section>`;
}

function cardFlujo(d) {
  if (!d.flujo) return '';
  const neto = d.flujo.reduce((t, m) => t + N(m.ingresos) - N(m.egresos), 0);
  return `<section class="pg-card pg-flujo"><header><h2>Flujo de caja</h2><p>Entradas y salidas reales de plata · neto 6 meses: <strong class="${neto < 0 ? 'deuda' : 'pg-pos'}">${money(neto)}</strong></p></header>
    ${columnas({ meses: d.flujo, series: [{ k: 'ingresos', n: 'Entró', cls: 's-entra' }, { k: 'egresos', n: 'Salió', cls: 's-sale' }], alt: 'Entradas y salidas de dinero de los últimos seis meses' })}</section>`;
}

export async function render({ root, perfil }) {
  const d = await q(db.rpc('panel_gerencial'));
  const dueno = !!d.es_dueno;
  const r = d.resumen || {};
  const meses = d.meses || [];
  const actual = meses[meses.length - 1] || {};
  const previo = meses[meses.length - 2] || {};
  MES_PREV = previo.mes || '';
  const lotesAct = (d.lotes || []).filter((l) => N(l.en_lote) > 0);
  const capital = lotesAct.reduce((t, l) => t + N(l.costo_total), 0);
  const saldoCuentas = (d.cuentas || []).reduce((t, c) => t + N(c.saldo), 0);
  const sinInicial = (d.cuentas || []).some((c) => !c.tiene_saldo_inicial);
  const vacio = Object.values(r).every((v) => Number(v) === 0) && !(d.lotes || []).some((l) => N(l.ingresados) > 0);
  const nombre = (perfil.nombre || '').split(' ')[0];

  const kpis = [
    kpi({ icono: I.ventas, etiqueta: 'Ventas del mes', valor: money(r.ventas_mes), pie: `${delta(actual.ventas, previo.ventas)}`, href: '#/ventas', tono: 'azul' }),
    kpi({ icono: I.dinero, etiqueta: 'Recaudo del mes', valor: money(r.recaudo_mes), pie: `<span class="pg-delta">Gastos del mes: ${money(r.gastos_mes)}</span>`, href: '#/ventas', tono: 'verde' }),
    kpi({ icono: I.cartera, etiqueta: 'Cartera en la calle', valor: money(r.cartera_en_calle), pie: `<span class="pg-delta">${num(d.clientes_con_deuda)} cliente${N(d.clientes_con_deuda) === 1 ? '' : 's'} con deuda</span>`, href: '#/ruta-cobro', tono: N(r.cartera_en_calle) > 0 ? 'ambar' : 'verde' }),
    kpi({ icono: I.cerdo, etiqueta: 'Cerdos en la granja', valor: num(r.cerdos_en_granja), pie: `<span class="pg-delta">En ${num(lotesAct.length)} lote${lotesAct.length === 1 ? '' : 's'}</span>`, href: '#/lotes', tono: 'rosa' }),
    dueno ? kpi({ icono: I.capital, etiqueta: 'Capital en lotes activos', valor: money(capital), pie: `<span class="pg-delta">${lotesAct.length ? `${money(capital / Math.max(1, N(r.cerdos_en_granja)))} por cerdo vivo` : 'Sin lotes activos'}</span>`, href: '#/reportes', tono: 'azul' }) : '',
    dueno ? kpi({ icono: I.banco, etiqueta: 'Saldo en cuentas', valor: money(saldoCuentas), pie: `<span class="pg-delta ${sinInicial ? 'pg-baja' : ''}">${sinInicial ? 'Falta registrar saldo inicial' : 'Efectivo y bancos'}</span>`, href: '#/cuentas', tono: saldoCuentas < 0 ? 'rojo' : 'verde' }) : '',
  ].join('');

  root.innerHTML = `
    <header class="pg-hero">
      <div><p class="pg-fecha">${esc(fechaLarga())}</p>
        <h1 tabindex="-1">${saludo()}, ${esc(nombre)}</h1>
        <p class="pg-resumen">${vacio ? 'Empieza registrando la compra de cerdos de un lote.' : `${num(r.cerdos_en_granja)} cerdos en ${num(lotesAct.length)} lote${lotesAct.length === 1 ? '' : 's'} · ${money(r.cartera_en_calle)} por cobrar${N(d.cobros && d.cobros.atrasados_n) ? ` · <strong>${num(d.cobros.atrasados_n)} cobros atrasados</strong>` : ''}`}</p></div>
      <nav class="pg-acciones" aria-label="Accesos rápidos">
        <a class="btn pg-btn-claro" href="#/ventas">Nueva venta</a>
        <a class="btn pg-btn-borde" href="#/gastos">Anotar gasto</a>
        <a class="btn pg-btn-borde" href="#/bodega">Salida de bodega</a>
        <a class="btn pg-btn-borde" href="#/ruta-cobro">Ruta de cobro</a>
      </nav>
    </header>

    ${vacio ? `<div class="vacio" style="margin-top:1.5rem"><h2>Todavía no hay movimientos</h2>
      <p>Empieza registrando la compra de cerdos de un lote. Puedes dejar un adelanto para apartarlo y abonar después.</p>
      <a class="btn btn-primario" href="#/compras-cerdos">Registrar compra de cerdos</a></div>` : ''}

    <div class="pg-kpis">${kpis}</div>

    <div class="pg-rejilla">
      <section class="pg-card pg-ventas"><header><h2>Ventas, recaudo y gastos</h2><p>Últimos 6 meses${N(actual.kilos) ? ` · ${num(actual.kilos)} kg vendidos este mes` : ''}</p></header>
        ${columnas({ meses, series: [{ k: 'ventas', n: 'Ventas', cls: 's-ventas' }, { k: 'recaudo', n: 'Recaudo', cls: 's-recaudo' }, { k: 'gastos', n: 'Gastos', cls: 's-gastos' }], alt: 'Ventas, recaudo y gastos de los últimos seis meses' })}
      </section>
      ${cardParaHoy(d)}
      ${cardCartera(d)}
      ${cardLotes(d)}
      ${dueno ? cardFlujo(d) : ''}
      ${cardBodega(d)}
      ${dueno && (N(r.inversion_por_recuperar) || N(r.prestamos_operador_pendientes)) ? `<section class="pg-card"><header><h2>Por recuperar</h2><p>Dinero que la granja aún debe descontar</p></header>
        <ul class="pg-lista"><li><span class="pg-nom">Inversión de la granja</span><strong>${money(r.inversion_por_recuperar)}</strong></li>
        <li><span class="pg-nom">Préstamos pendientes del operador</span><strong>${money(r.prestamos_operador_pendientes)}</strong></li></ul></section>` : ''}
    </div>`;
}
