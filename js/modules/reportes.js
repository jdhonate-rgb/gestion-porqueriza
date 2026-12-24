/* Reportes: rentabilidad por lote, ventas por mes, gastos por mes y cartera. Con descarga a CSV. */
import { db, q, money, num, fdate, esc, errorHtml, loading, toast } from '../lib.js';

const TIPOS = { operativo: 'Operativo', medicamento: 'Medicamento', gasolina: 'Gasolina', prestamo_operador: 'Préstamo al operador', otro: 'Otro' };
const mesTxt = (iso) => { const [y, m] = String(iso).split('-'); return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('es-CO', { month: 'short', year: 'numeric' }); };

function csv(nombre, cols, filas) {
  const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const txt = '﻿' + [cols.map((c) => cel(c.t)).join(';'), ...filas.map((f) => cols.map((c) => cel(c.v(f))).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nombre}.csv`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Descarga lista');
}

const barra = (v, max, clase = '') => `<span class="barra ${clase}" aria-hidden="true"><i style="width:${max > 0 ? Math.max(0, Math.min(100, (Math.abs(v) / max) * 100)) : 0}%"></i></span>`;

export async function render({ root, perfil }) {
  const esDueno = perfil && perfil.rol === 'dueno';
  const VISTAS = {
    rentabilidad: { t: 'Rentabilidad por lote', f: rentabilidad },
    comparativo: { t: 'Comparativo', f: comparativo },
    ventas: { t: 'Ventas por mes', f: ventas },
    gastos: { t: 'Gastos por mes', f: gastos },
    cartera: { t: 'Cartera', f: cartera },
    ...(esDueno ? { auditoria: { t: 'Auditoría', f: auditoria }, respaldo: { t: 'Respaldo', f: respaldo } } : {}),
  };
  let actual = 'rentabilidad'; let carga = 0;
  root.innerHTML = `
    <header class="page-head"><div>
      <h1 tabindex="-1">Reportes</h1>
      <p class="sub">Los números de la granja resumidos. Cada reporte se puede descargar para abrirlo en Excel.</p>
    </div></header>
    <div class="tabs" role="tablist" aria-label="Reportes">
      ${Object.entries(VISTAS).map(([k, v]) => `<button type="button" role="tab" id="tab-${k}" data-tab="${k}" aria-selected="${k === actual}">${v.t}</button>`).join('')}
    </div>
    <div id="panel" role="tabpanel"></div>`;
  const panel = root.querySelector('#panel');
  root.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    actual = b.dataset.tab;
    root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    cargar();
  });
  panel.addEventListener('click', (e) => { if (e.target.closest('[data-reintentar]')) cargar(); });

  async function cargar() {
    const mi = ++carga; panel.innerHTML = loading();
    try { const html = await VISTAS[actual].f(panel); if (mi === carga) { /* ya pintado por la vista */ void html; } }
    catch (e) { if (mi === carga) panel.innerHTML = errorHtml(e); }
  }
  const botonCsv = (id) => `<p class="der"><button type="button" class="btn btn-suave" id="${id}">Descargar CSV</button></p>`;

  async function rentabilidad(p) {
    const f = (await q(db.from('v_rentabilidad_lote').select('*').order('lote_id'))).filter((x) => Number(x.ingresos) || Number(x.costo_total));
    if (!f.length) { p.innerHTML = '<div class="vacio"><p>Todavía no hay compras ni ventas para calcular la rentabilidad.</p></div>'; return; }
    const max = Math.max(...f.map((x) => Math.abs(Number(x.utilidad))));
    const tot = f.filter((x) => x.tipo === 'ceba').reduce((a, x) => ({ i: a.i + Number(x.ingresos), c: a.c + Number(x.costo_total) }), { i: 0, c: 0 });
    p.innerHTML = `
      <div class="tiles"><div class="tile"><strong>${money(tot.i)}</strong><span>Ingresos de ceba</span></div>
        <div class="tile"><strong>${money(tot.c)}</strong><span>Costos de ceba</span></div>
        <div class="tile"><strong class="${tot.i - tot.c < 0 ? 'deuda' : 'ok'}">${money(tot.i - tot.c)}</strong><span>Utilidad de ceba</span></div></div>
      <p class="ayuda">Utilidad = ventas de cerdos sacrificados − compra de cerdos − alimento − gastos del lote. Un lote en curso aún muestra costos de cerdos que no se han vendido. En el lote de cerdas el ingreso es el valor de los nacimientos.</p>
      ${botonCsv('csv')}
      <div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Lote</th><th class="der">Ingresos</th><th class="der">Cerdos</th><th class="der">Alimento</th><th class="der">Gastos</th><th class="der">Utilidad</th><th class="der">Margen</th></tr></thead>
      <tbody>${f.map((x) => `<tr><td data-label="Lote" class="ancho"><strong>${esc(x.nombre)}</strong>${barra(Number(x.utilidad), max, Number(x.utilidad) < 0 ? 'neg' : '')}</td>
        <td data-label="Ingresos" class="der">${money(x.ingresos)}</td><td data-label="Cerdos" class="der">${money(x.costo_cerdos)}</td>
        <td data-label="Alimento" class="der">${money(x.costo_alimento)}</td><td data-label="Gastos" class="der">${money(x.costo_gastos)}</td>
        <td data-label="Utilidad" class="der"><strong>${money(x.utilidad)}</strong></td>
        <td data-label="Margen" class="der">${x.margen_pct == null ? '—' : `${num(x.margen_pct)} %`}</td></tr>`).join('')}</tbody></table></div>`;
    p.querySelector('#csv').addEventListener('click', () => csv('rentabilidad-por-lote', [
      { t: 'Lote', v: (x) => x.nombre }, { t: 'Ingresos', v: (x) => x.ingresos }, { t: 'Costo cerdos', v: (x) => x.costo_cerdos },
      { t: 'Costo alimento', v: (x) => x.costo_alimento }, { t: 'Gastos', v: (x) => x.costo_gastos }, { t: 'Utilidad', v: (x) => x.utilidad }, { t: 'Margen %', v: (x) => x.margen_pct }], f));
  }

  async function comparativo(p) {
    const [rent, stock, partes, vs, canales] = await Promise.all([
      q(db.from('v_rentabilidad_lote').select('*').order('lote_id')),
      q(db.from('v_stock_cerdos_lote').select('*')),
      q(db.from('v_venta_lote').select('venta_id,lote_id,kilos,subtotal')),
      q(db.from('v_ventas_saldo').select('venta_id,total,pagado,saldo')),
      q(db.from('v_compras_canal_resumen').select('*').order('fecha', { ascending: false })).catch(() => []),
    ]);
    const ventaPor = new Map(vs.map((v) => [v.venta_id, v]));
    const lotes = rent.filter((x) => x.tipo === 'ceba' && (Number(x.ingresos) || Number(x.costo_total))).map((x) => {
      const st = stock.find((y) => y.lote_id === x.lote_id) || {};
      const mias = partes.filter((y) => y.lote_id === x.lote_id);
      let cobrado = 0; let porCobrar = 0; let kilos = 0;
      mias.forEach((y) => {
        kilos += Number(y.kilos || 0);
        const v = ventaPor.get(y.venta_id); const tot = v ? Number(v.total) : 0;
        const r = tot > 0 ? Number(y.subtotal) / tot : 0;
        cobrado += v ? Number(v.pagado) * r : 0; porCobrar += v ? Number(v.saldo) * r : 0;
      });
      const cerdos = Number(st.ingresados || 0) - Number(st.bajas || 0);
      const ut = Number(x.utilidad);
      return { ...x, cerdos, enLote: Number(st.en_lote || 0), kilos, cobrado, porCobrar, utCerdo: cerdos > 0 ? ut / cerdos : null, costoCerdo: cerdos > 0 ? Number(x.costo_total) / cerdos : null };
    });
    const maxU = Math.max(1, ...lotes.map((x) => Math.abs(Number(x.utilidad))));
    const tl = lotes.reduce((a, x) => ({ i: a.i + Number(x.ingresos), c: a.c + Number(x.costo_total), u: a.u + Number(x.utilidad), co: a.co + x.cobrado, pc: a.pc + x.porCobrar }), { i: 0, c: 0, u: 0, co: 0, pc: 0 });
    const canalesHtml = canales.length ? `<h3>Compras en canal</h3><div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Compra</th><th class="der">Comprado</th><th class="der">Costo</th><th class="der">Vendido</th><th class="der">Margen</th><th class="der">Disponible</th><th class="der">Debe al proveedor</th></tr></thead>
      <tbody>${canales.map((c) => `<tr><td data-label="Compra" class="ancho"><strong>${esc(c.proveedor)}</strong><span class="obs">${fdate(c.fecha)}</span></td>
        <td data-label="Comprado" class="der">${num(c.kilos_comprados)} kg</td><td data-label="Costo" class="der">${money(c.costo_total)}</td>
        <td data-label="Vendido" class="der">${num(c.kilos_vendidos)} kg · ${money(c.ingreso_ventas)}</td>
        <td data-label="Margen" class="der"><strong class="${Number(c.utilidad_ventas) < 0 ? 'deuda' : ''}">${money(c.utilidad_ventas)}</strong></td>
        <td data-label="Disponible" class="der">${num(Number(c.kilos_comprados) - Number(c.kilos_vendidos) - Number(c.kilos_merma || 0) - Number(c.kilos_baja || 0))} kg</td>
        <td data-label="Debe al proveedor" class="der ${Number(c.saldo_pendiente) > 0 ? 'deuda' : ''}">${money(c.saldo_pendiente)}</td></tr>`).join('')}</tbody></table></div>` : '';
    p.innerHTML = `<p class="ayuda">Los lotes de ceba lado a lado. La utilidad es provisional mientras el lote tenga cerdos sin vender. Cobrado y por cobrar reparten cada venta según lo que aportó cada lote.</p>
      <div class="tiles"><div class="tile"><strong>${money(tl.i)}</strong><span>Vendido en lotes</span></div><div class="tile"><strong>${money(tl.co)}</strong><span>Ya cobrado</span></div>
      <div class="tile"><strong class="${tl.pc > 0 ? 'deuda' : ''}">${money(tl.pc)}</strong><span>Por cobrar</span></div><div class="tile"><strong class="${tl.u < 0 ? 'deuda' : 'ok'}">${money(tl.u)}</strong><span>Utilidad total</span></div></div>
      ${lotes.length ? `${botonCsv('csv')}<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Lote</th><th class="der">Cerdos</th><th class="der">Vendido</th><th class="der">Cobrado</th><th class="der">Por cobrar</th><th class="der">Costo por cerdo</th><th class="der">Utilidad</th><th class="der">Utilidad por cerdo</th></tr></thead>
      <tbody>${lotes.map((x) => `<tr><td data-label="Lote" class="ancho"><strong>${esc(x.nombre)}</strong>${barra(Number(x.utilidad), maxU, Number(x.utilidad) < 0 ? 'neg' : '')}</td>
        <td data-label="Cerdos" class="der">${num(x.cerdos)}<span class="obs">${num(x.enLote)} sin vender</span></td>
        <td data-label="Vendido" class="der">${money(x.ingresos)}</td><td data-label="Cobrado" class="der">${money(x.cobrado)}</td><td data-label="Por cobrar" class="der ${x.porCobrar > 0 ? 'deuda' : ''}">${money(x.porCobrar)}</td>
        <td data-label="Costo por cerdo" class="der">${x.costoCerdo == null ? '—' : money(x.costoCerdo)}</td><td data-label="Utilidad" class="der"><strong>${money(x.utilidad)}</strong></td>
        <td data-label="Utilidad por cerdo" class="der">${x.utCerdo == null ? '—' : money(x.utCerdo)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vacio"><p>Todavía no hay lotes con compras o ventas.</p></div>'}
      ${canalesHtml}`;
    p.querySelector('#csv')?.addEventListener('click', () => csv('comparativo-lotes', [
      { t: 'Lote', v: (x) => x.nombre }, { t: 'Cerdos', v: (x) => x.cerdos }, { t: 'Aún en lote', v: (x) => x.enLote }, { t: 'Kilos vendidos', v: (x) => x.kilos },
      { t: 'Vendido', v: (x) => x.ingresos }, { t: 'Cobrado', v: (x) => Math.round(x.cobrado) }, { t: 'Por cobrar', v: (x) => Math.round(x.porCobrar) },
      { t: 'Costo total', v: (x) => x.costo_total }, { t: 'Utilidad', v: (x) => x.utilidad }], lotes));
  }

  async function ventas(p) {
    const [v, r] = await Promise.all([
      q(db.from('v_ventas_mes').select('*').order('mes', { ascending: false })),
      q(db.from('v_recaudo_mes').select('*')),
    ]);
    if (!v.length) { p.innerHTML = '<div class="vacio"><p>Todavía no hay ventas.</p></div>'; return; }
    const rec = new Map(r.map((x) => [String(x.mes), Number(x.recaudado)]));
    const f = v.map((x) => ({ ...x, recaudado: rec.get(String(x.mes)) || 0 }));
    const max = Math.max(...f.map((x) => Number(x.total_vendido)));
    p.innerHTML = `<p class="ayuda">Vendido = lo facturado en el mes (sin la cartera migrada). Recaudado = lo que realmente se cobró en el mes, de ventas de cualquier fecha.</p>${botonCsv('csv')}
      <div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Mes</th><th class="der">Ventas</th><th class="der">Kilos</th><th class="der">Vendido</th><th class="der">A crédito</th><th class="der">Recaudado</th></tr></thead>
      <tbody>${f.map((x) => `<tr><td data-label="Mes" class="ancho"><strong>${esc(mesTxt(x.mes))}</strong>${barra(Number(x.total_vendido), max)}</td>
        <td data-label="Ventas" class="der">${num(x.num_ventas)}</td><td data-label="Kilos" class="der">${num(x.kilos)}</td>
        <td data-label="Vendido" class="der"><strong>${money(x.total_vendido)}</strong></td><td data-label="A crédito" class="der">${money(x.total_credito)}</td>
        <td data-label="Recaudado" class="der">${money(x.recaudado)}</td></tr>`).join('')}</tbody></table></div>`;
    p.querySelector('#csv').addEventListener('click', () => csv('ventas-por-mes', [
      { t: 'Mes', v: (x) => String(x.mes).slice(0, 7) }, { t: 'Ventas', v: (x) => x.num_ventas }, { t: 'Kilos', v: (x) => x.kilos },
      { t: 'Vendido', v: (x) => x.total_vendido }, { t: 'A crédito', v: (x) => x.total_credito || 0 }, { t: 'Recaudado', v: (x) => x.recaudado }], f));
  }

  async function gastos(p) {
    const g = await q(db.from('v_gastos_mes').select('*').order('mes', { ascending: false }));
    if (!g.length) { p.innerHTML = '<div class="vacio"><p>Todavía no hay gastos.</p></div>'; return; }
    const meses = [...new Set(g.map((x) => String(x.mes)))];
    const f = meses.map((m) => {
      const o = { mes: m, total: 0 };
      Object.keys(TIPOS).forEach((k) => { o[k] = g.filter((x) => String(x.mes) === m && x.tipo === k).reduce((a, x) => a + Number(x.total), 0); o.total += o[k]; });
      return o;
    });
    const max = Math.max(...f.map((x) => x.total));
    p.innerHTML = `${botonCsv('csv')}<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Mes</th>${Object.values(TIPOS).map((t) => `<th class="der">${t}</th>`).join('')}<th class="der">Total</th></tr></thead>
      <tbody>${f.map((x) => `<tr><td data-label="Mes" class="ancho"><strong>${esc(mesTxt(x.mes))}</strong>${barra(x.total, max)}</td>
        ${Object.entries(TIPOS).map(([k, t]) => `<td data-label="${t}" class="der">${money(x[k])}</td>`).join('')}
        <td data-label="Total" class="der"><strong>${money(x.total)}</strong></td></tr>`).join('')}</tbody></table></div>`;
    p.querySelector('#csv').addEventListener('click', () => csv('gastos-por-mes', [
      { t: 'Mes', v: (x) => x.mes.slice(0, 7) }, ...Object.entries(TIPOS).map(([k, t]) => ({ t, v: (x) => x[k] })), { t: 'Total', v: (x) => x.total }], f));
  }

  async function cartera(p) {
    const c = (await q(db.from('v_cartera_clientes').select('*').order('saldo_total', { ascending: false }))).filter((x) => Number(x.saldo_total) > 0);
    if (!c.length) { p.innerHTML = '<div class="vacio"><h2>Sin cartera pendiente</h2><p>Ningún cliente debe plata en este momento.</p></div>'; return; }
    const tot = c.reduce((a, x) => a + Number(x.saldo_total), 0); const max = Number(c[0].saldo_total);
    p.innerHTML = `<div class="tiles"><div class="tile"><strong class="deuda">${money(tot)}</strong><span>Cartera en la calle</span></div>
      <div class="tile"><strong>${num(c.length)}</strong><span>Clientes con deuda</span></div></div>${botonCsv('csv')}
      <div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Cliente</th><th class="der">Ventas pendientes</th><th>Deuda más antigua</th><th class="der">Saldo</th></tr></thead>
      <tbody>${c.map((x) => `<tr><td data-label="Cliente" class="ancho"><strong>${esc(x.nombre)}</strong>${barra(Number(x.saldo_total), max, 'neg')}</td>
        <td data-label="Ventas pendientes" class="der">${num(x.ventas_pendientes)}</td>
        <td data-label="Deuda más antigua">${x.deuda_mas_antigua ? `${fdate(x.deuda_mas_antigua)} (${num(x.dias_deuda_mas_antigua)} días)` : '—'}</td>
        <td data-label="Saldo" class="der"><strong>${money(x.saldo_total)}</strong></td></tr>`).join('')}</tbody></table></div>`;
    p.querySelector('#csv').addEventListener('click', () => csv('cartera-clientes', [
      { t: 'Cliente', v: (x) => x.nombre }, { t: 'Teléfono', v: (x) => x.telefono }, { t: 'Ventas pendientes', v: (x) => x.ventas_pendientes },
      { t: 'Deuda más antigua', v: (x) => x.deuda_mas_antigua }, { t: 'Saldo', v: (x) => x.saldo_total }], c));
  }

  const TABLAS = {
    auditoria: 'Auditoría', perfiles: 'Usuarios', lotes: 'Lotes', clientes: 'Clientes', compras_cerdos: 'Compra de cerdos', pagos_compra_cerdos: 'Pago de compra de cerdos',
    sacrificios: 'Sacrificio', bajas: 'Bajas', ventas: 'Ventas', venta_items: 'Ítem de venta', pagos_venta: 'Cobro / pago de venta',
    compras_alimento: 'Compra de alimento', movimientos_bodega: 'Bodega', gastos: 'Gastos', gastos_granja: 'Inversión de granja',
    cuentas: 'Cuentas', movimientos_cuenta: 'Movimiento de cuenta', liquidaciones: 'Liquidación', liquidacion_lotes: 'Liquidación por lote',
    liquidacion_descuentos: 'Descuento de liquidación',
  };
  const OPER = { INSERT: ['Creó', 'chip-verde'], UPDATE: ['Cambió', 'chip-ocre'], DELETE: ['Eliminó', 'chip-rojo'] };
  const SALTAR = new Set(['id', 'created_at', 'created_by', 'updated_at']);
  const dato = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const detalleAud = (a) => {
    const base = a.operacion === 'DELETE' ? a.antes : a.despues;
    if (a.operacion === 'UPDATE') {
      const ks = Object.keys(a.despues || {}).filter((k) => !SALTAR.has(k) && dato(a.antes?.[k]) !== dato(a.despues[k]));
      return ks.map((k) => `${esc(k)}: ${esc(dato(a.antes?.[k]))} → ${esc(dato(a.despues[k]))}`).join('<br>') || '—';
    }
    return Object.entries(base || {}).filter(([k, v]) => !SALTAR.has(k) && v !== null).slice(0, 6).map(([k, v]) => `${esc(k)}: ${esc(dato(v))}`).join('<br>');
  };

  async function auditoria(p) {
    const [f, perf] = await Promise.all([
      q(db.from('auditoria').select('id,momento,usuario,tabla,operacion,antes,despues').order('momento', { ascending: false }).limit(200)),
      q(db.from('perfiles').select('id,nombre')),
    ]);
    const nom = new Map(perf.map((x) => [x.id, x.nombre]));
    if (!f.length) { p.innerHTML = '<div class="vacio"><p>Todavía no hay movimientos registrados.</p></div>'; return; }
    p.innerHTML = `<p class="ayuda">Aquí queda anotado quién creó, cambió o eliminó información, y cómo era antes. Nadie puede modificar ni borrar este registro. Se muestran los últimos 200 movimientos.</p>
      <div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha y hora</th><th>Quién</th><th>Qué</th><th>Detalle</th></tr></thead>
      <tbody>${f.map((a) => `<tr>
        <td data-label="Fecha y hora">${esc(new Date(a.momento).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }))}</td>
        <td data-label="Quién">${esc(nom.get(a.usuario) || (a.usuario ? 'Usuario' : 'Sistema'))}</td>
        <td data-label="Qué" class="ancho"><span class="chip ${OPER[a.operacion][1]}">${OPER[a.operacion][0]}</span> <strong>${esc(TABLAS[a.tabla] || a.tabla)}</strong></td>
        <td data-label="Detalle" class="obs-aud">${detalleAud(a)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  async function respaldo(p) {
    const tablas = [
      ['lotes','Lotes'],['clientes','Clientes'],['compras_cerdos','Compra de cerdos'],['pagos_compra_cerdos','Pagos compra cerdos'],
      ['sacrificios','Sacrificios'],['bajas','Bajas'],['ventas','Ventas'],['venta_items','Ítems de venta'],['pagos_venta','Pagos de venta'],
      ['compras_alimento','Compras alimento'],['movimientos_bodega','Movimientos bodega'],['gastos','Gastos'],['gastos_granja','Gastos granja'],
      ['cuentas','Cuentas'],['movimientos_cuenta','Movimientos cuenta'],['liquidaciones','Liquidaciones'],['liquidacion_lotes','Liquidación lotes'],
      ['liquidacion_descuentos','Descuentos liquidación'],['alimentos','Alimentos'],['proveedores_alimento','Proveedores alimento'],
      ['bodega_stock','Existencias bodega'],['cobro_visitas','Visitas de cobro'],['cobro_ruta_dia','Cobros por ruta y día'],
    ];
    const xml = (v) => String(v ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
    const valor = (v) => v && typeof v === 'object' ? JSON.stringify(v) : v;
    const col = (n) => { let s=''; while(n){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s; };
    const hojaXml = (filas) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      filas.map((fila, ri) => '<row r="'+(ri+1)+'">'+fila.map((v, ci) => {
        if(v===null || v===undefined || v==='') return '';
        const ref=col(ci+1)+(ri+1), x=valor(v);
        if(typeof x==='number' && Number.isFinite(x)) return '<c r="'+ref+'"><v>'+x+'</v></c>';
        if(typeof x==='boolean') return '<c r="'+ref+'" t="b"><v>'+(x?1:0)+'</v></c>';
        return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(x)+'</t></is></c>';
      }).join('')+'</row>').join('')+'</sheetData></worksheet>';
    const crc32 = (b) => { let c=0xffffffff; for(const x of b){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^(c&1?0xedb88320:0);}return (c^0xffffffff)>>>0; };
    const zip = (files) => {
      const enc=new TextEncoder(), locals=[], centrals=[]; let offset=0;
      const u16=n=>[n&255,(n>>>8)&255], u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
      for(const [name,body] of files){
        const nb=enc.encode(name), data=enc.encode(body), crc=crc32(data);
        const local=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(nb.length),...u16(0),...nb,...data]);
        locals.push(local);
        centrals.push(new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(nb.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...nb]));
        offset+=local.length;
      }
      const size=centrals.reduce((n,x)=>n+x.length,0), end=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(size),...u32(offset),...u16(0)]);
      return new Blob([...locals,...centrals,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    };
    p.innerHTML='<p class="ayuda">Descarga un archivo Excel con las tablas operativas y todos sus registros. No incluye usuarios ni auditoría.</p><p><button type="button" class="btn btn-primario" id="bk">Descargar respaldo en Excel</button></p><p class="ayuda" id="bk-estado" role="status"></p>';
    p.querySelector('#bk').addEventListener('click',async(e)=>{
      const b=e.currentTarget, est=p.querySelector('#bk-estado'); b.disabled=true; est.textContent='Preparando el Excel. No cierres esta pantalla…';
      try {
        const hojas=[], resumen=[];
        for(const [tabla,nombre] of tablas){
          const registros=[]; let desde=0;
          for(;;){const lote=await q(db.from(tabla).select('*').range(desde,desde+999));registros.push(...lote);if(lote.length<1000)break;desde+=1000;}
          const columnas=[...new Set(registros.flatMap(r=>Object.keys(r)))];
          if(columnas.length>16384) throw new Error('La tabla '+nombre+' supera el límite de columnas de Excel.');
          const filas=[columnas,...registros.map(r=>columnas.map(c=>valor(r[c])))];
          if(filas.length>1048576) throw new Error('La tabla '+nombre+' supera el límite de filas de Excel.');
          for(let ri=0;ri<filas.length;ri++) for(let ci=0;ci<filas[ri].length;ci++) {
            const celda=filas[ri][ci];
            if(celda!==null && celda!==undefined && String(celda).length>32767)
              throw new Error('Un campo de la tabla '+nombre+' supera el límite de texto permitido por Excel (32.767 caracteres).');
          }
          hojas.push({nombre,filas}); resumen.push([nombre,registros.length,'Exportada']);
          est.textContent='Preparando '+nombre+': '+registros.length.toLocaleString('es-CO')+' registros…';
        }
        const total=resumen.reduce((n,r)=>n+r[1],0);
        const todas=[{nombre:'Resumen',filas:[['RESPALDO DE PORQUERIZA',''],['Generado',new Date().toLocaleString('es-CO')],['Tablas incluidas',tablas.length],['Total de registros',total],[],['Tabla','Registros','Estado'],...resumen,[],['Nota','Archivo para consulta y análisis en Excel; no sustituye un respaldo técnico restaurable.']]},...hojas];
        const nombres=todas.map(h=>h.nombre), archivos=[];
        archivos.push(['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+nombres.map((n,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>']);
        archivos.push(['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>']);
        archivos.push(['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+nombres.map((n,i)=>'<sheet name="'+xml(n.slice(0,31))+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>']);
        archivos.push(['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+nombres.map((n,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>']);
        todas.forEach((h,i)=>archivos.push(['xl/worksheets/sheet'+(i+1)+'.xml',hojaXml(h.filas)]));
        const url=URL.createObjectURL(zip(archivos)), a=document.createElement('a');a.href=url;a.download='respaldo-porqueriza-'+new Date().toISOString().slice(0,10)+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        est.textContent='Excel generado: '+resumen.length+' tablas y '+total.toLocaleString('es-CO')+' registros.';
      } catch(ex){est.textContent='No se generó el respaldo completo. '+(ex.message||ex);}
      finally{b.disabled=false;}
    });
  }
  cargar();
}
