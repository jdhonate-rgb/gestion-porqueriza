/* Compra y venta en canal · inventario comercial conectado a Ventas. */
import { db, q, money, num, fdate, today, esc, errMsg, toast, modal, errorHtml, loading, bindMoney, readMoney, setMoney, withBusy, showError } from '../lib.js';

const TIPOS = { canal_entera: 'Canal entera', media_canal: 'Media canal', cortes: 'Cortes' };
const ESTADOS = {
  disponible: { texto: 'Disponible', clase: 'chip-verde' },
  parcial: { texto: 'Parcial', clase: 'chip-ocre' },
  agotado: { texto: 'Agotado', clase: 'chip-neutro' },
};

export async function render({ root }) {
  let compras = [], canales = [], pagos = [], movimientos = [], itemsCanal = [], ventasSaldo = [], tab = 'compras', carga = 0;
  let filtro = { periodo: 'mes', proveedor: '', estado: '', desde: '', hasta: '' };
  let umbral = Number(localStorage.getItem('porqueriza_umbral_merma_canal') || 5);

  root.innerHTML = '<header class="page-head canal-head"><div><h1 tabindex="-1">Compra y venta en canal</h1><p class="sub">Controla las canales compradas, sus existencias, pagos y pérdidas. Las ventas se registran únicamente desde Ventas.</p></div><div class="canal-head-acciones"><button type="button" class="btn btn-suave" id="btn-ir-ventas">Ir a Ventas</button><button type="button" class="btn btn-primario" id="btn-compra">Registrar compra</button></div></header><div id="canal-panel">' + loading() + '</div>';
  const panel = root.querySelector('#canal-panel');
  root.querySelector('#btn-compra').addEventListener('click', abrirCompra);
  root.querySelector('#btn-ir-ventas').addEventListener('click', () => { location.hash = '#/ventas'; });

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-reintentar')) return cargar();
    if (b.dataset.tab) { tab = b.dataset.tab; pintar(); if (b.hasAttribute('data-ir-tabs')) panel.querySelector('.canal-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (b.dataset.aplicar !== undefined) { leerFiltros(); return pintar(); }
    if (b.dataset.umbral !== undefined) return guardarUmbral();
    if (b.dataset.detalle) { const c = compras.find(x => x.compra_id === b.dataset.detalle); if (c) verDetalle(c); return; }
    if (b.dataset.pago) { const c = compras.find(x => x.compra_id === b.dataset.pago); if (c) abrirPago(c); return; }
    if (b.dataset.op) { const c = canales.find(x => x.canal_id === b.dataset.id); if (c) abrirMovimiento(c, b.dataset.op); }
  });
  panel.addEventListener('change', (e) => {
    if (e.target.matches('[data-periodo]')) panel.querySelector('[data-rango]').hidden = e.target.value !== 'rango';
  });

  async function cargar() {
    const id = ++carga; panel.innerHTML = loading();
    try {
      const r = await Promise.all([
        q(db.from('v_compras_canal_resumen').select('*').order('fecha', { ascending: false })),
        q(db.from('v_canal_comercial_disponible').select('*').order('fecha', { ascending: false }).order('canal_id')),
        q(db.from('pagos_compra_canal').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false })),
        q(db.from('movimientos_canal').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false })),
        q(db.from('compras_canal').select('id,tipo_producto')),
        q(db.from('venta_items').select('venta_id,canal_id,tipo_corte,presentacion,kilos,subtotal').not('canal_id', 'is', null)).catch(() => []),
        q(db.from('v_ventas_saldo').select('venta_id,fecha,cliente,total,pagado,saldo')).catch(() => []),
      ]);
      if (id !== carga) return;
      compras = r[0] || []; canales = r[1] || []; pagos = r[2] || []; movimientos = r[3] || [];
      itemsCanal = r[5] || []; ventasSaldo = r[6] || [];
      const tipos = r[4] || [];
      const map = new Map(tipos.map(x => [x.id, x.tipo_producto]));
      compras.forEach(c => { c.tipo_producto = map.get(c.compra_id) ?? null; });
      pagos.forEach(p => { p.compra = compras.find(c => c.compra_id === p.compra_id); });
      movimientos.forEach(m => { m.canal = canales.find(c => c.canal_id === m.canal_id); });
      pintar();
    } catch (e) {
      if (id === carga) panel.innerHTML = errorHtml(e) + '<button class="btn btn-suave" data-reintentar>Reintentar</button>';
    }
  }

  function fechas() {
    const hoy = new Date(), fin = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    if (filtro.periodo === 'todo') return { desde: '', hasta: '' };
    if (filtro.periodo === 'rango') return { desde: filtro.desde, hasta: filtro.hasta };
    let ini = new Date(fin);
    if (filtro.periodo === 'semana') ini.setDate(fin.getDate() - ((fin.getDay() + 6) % 7));
    else if (filtro.periodo === 'mes') ini = new Date(fin.getFullYear(), fin.getMonth(), 1);
    return { desde: ini.toISOString().slice(0, 10), hasta: fin.toISOString().slice(0, 10) };
  }
  function leerFiltros() {
    filtro = { periodo: panel.querySelector('[data-periodo]').value, proveedor: panel.querySelector('[data-proveedor]').value,
      estado: panel.querySelector('[data-estado]').value, desde: panel.querySelector('[data-desde]')?.value || '',
      hasta: panel.querySelector('[data-hasta]')?.value || '' };
  }
  function estado(c) {
    const cs = canales.filter(x => x.compra_id === c.compra_id);
    const disp = cs.reduce((a, x) => a + Number(x.kilos_disponibles || 0), 0);
    const parcial = Number(c.kilos_vendidos || 0) > 0 || Number(c.kilos_merma || 0) > 0 || Number(c.kilos_baja || 0) > 0;
    const key = disp <= 0.001 ? 'agotado' : parcial ? 'parcial' : 'disponible';
    return { ...ESTADOS[key], key, disponible: disp, deuda: Number(c.saldo_pendiente || 0) > 0 };
  }
  function filtradas() {
    const r = fechas();
    return compras.filter(c => {
      if (r.desde && c.fecha < r.desde) return false;
      if (r.hasta && c.fecha > r.hasta) return false;
      if (filtro.proveedor && c.proveedor !== filtro.proveedor) return false;
      const st = estado(c);
      return !filtro.estado || (filtro.estado === 'deuda' ? st.deuda : st.key === filtro.estado);
    });
  }
  /* Por cliente: lo que compró de estas compras y la parte proporcional pagada y pendiente de cada venta
     (si una venta mezcla carne de otro lote o compra, solo cuenta lo que corresponde a estas compras). */
  function clientesDeben(lista) {
    const canalDe = new Set(canales.filter((k) => lista.some((c) => c.compra_id === k.compra_id)).map((k) => k.canal_id));
    const por = new Map();
    const subPorVenta = new Map();
    itemsCanal.filter((x) => canalDe.has(x.canal_id)).forEach((x) => {
      const v = ventasSaldo.find((y) => y.venta_id === x.venta_id); if (!v) return;
      const d = por.get(v.cliente) || { kg: 0, val: 0, pagado: 0, saldo: 0 };
      d.kg += Number(x.kilos || 0); d.val += Number(x.subtotal || 0); por.set(v.cliente, d);
      subPorVenta.set(x.venta_id, (subPorVenta.get(x.venta_id) || 0) + Number(x.subtotal || 0));
    });
    subPorVenta.forEach((sub, id) => {
      const v = ventasSaldo.find((y) => y.venta_id === id); const tot = Number(v.total);
      const r = tot > 0 ? Math.min(1, sub / tot) : 0;
      const d = por.get(v.cliente); d.pagado += Number(v.pagado || 0) * r; d.saldo += Number(v.saldo || 0) * r;
    });
    return [...por.entries()].map(([n, d]) => ({ n, kg: d.kg, val: d.val, pagado: Math.round(d.pagado), saldo: Math.round(d.saldo) })).sort((x, y) => y.saldo - x.saldo || y.val - x.val);
  }
  function resumenBanner(lista) {
    if (!lista.length) return '';
    const sum = (k) => lista.reduce((t, c) => t + Number(c[k] || 0), 0);
    const filas = clientesDeben(lista), deben = filas.filter((x) => x.saldo > 0), totDeben = deben.reduce((t, x) => t + x.saldo, 0);
    const titulo = filtro.proveedor ? esc(filtro.proveedor) : 'Todas las compras mostradas';
    const li = (t, v, cls) => '<div><span>' + t + '</span><strong class="' + (cls || '') + '">' + v + '</strong></div>';
    return '<section class="canal-banner"><h2>Resumen · ' + titulo + ' <small>' + lista.length + ' compras</small></h2><div class="canal-banner-grid">' +
      li('Comprado', num(sum('kilos_comprados')) + ' kg · ' + money(sum('costo_total'))) + li('Vendido', num(sum('kilos_vendidos')) + ' kg · ' + money(sum('ingreso_ventas'))) +
      li('Pagado al proveedor', money(sum('pagado'))) + li('Falta pagar al proveedor', money(sum('saldo_pendiente')), sum('saldo_pendiente') > 0 ? 'deuda' : '') +
      li('Ganancia de lo vendido', money(sum('utilidad_ventas')), sum('utilidad_ventas') < 0 ? 'deuda' : '') +
      li('Clientes que me deben', deben.length + ' · ' + money(totDeben), totDeben > 0 ? 'deuda' : '') + '</div>' +
      '<button type="button" class="btn btn-primario" data-tab="clientes" data-ir-tabs>Ver quién me debe</button></section>';
  }
  function pintar() {
    const lista = filtradas();
    const sum = k => lista.reduce((a, c) => a + Number(c[k] || 0), 0);
    const kgDisp = lista.reduce((a, c) => a + estado(c).disponible, 0);
    const kgComprados = sum('kilos_comprados');
    const pctMerma = kgComprados ? sum('kilos_merma') / kgComprados * 100 : 0;
    const proveedores = [...new Set(compras.map(c => c.proveedor).filter(Boolean))].sort();
    const filas = lista.map(c => {
      const st = estado(c), pct = Number(c.kilos_comprados) > 0 ? Math.min(100, st.disponible / Number(c.kilos_comprados) * 100) : 0;
      return '<tr><td data-label="Fecha">' + fdate(c.fecha) + '</td><td data-label="Proveedor"><strong>' + esc(c.proveedor) + '</strong><span class="obs">' + (TIPOS[c.tipo_producto] || 'Histórico sin clasificar') + '</span></td><td data-label="Canal / lote">' + num(c.cantidad_canales) + ' canales</td><td class="der" data-label="Kg comprados">' + num(c.kilos_comprados) + ' kg</td><td class="der" data-label="Precio por kg">' + money(c.precio_compra_kilo) + '</td><td class="der" data-label="Total compra">' + money(c.costo_total) + '</td><td class="der" data-label="Pagado">' + money(c.pagado) + '</td><td class="der ' + (st.deuda ? 'deuda' : '') + '" data-label="Saldo pendiente">' + money(c.saldo_pendiente) + '</td><td data-label="Kg disponibles"><strong>' + num(st.disponible) + ' kg</strong><div class="canal-progress"><i style="width:' + pct + '%"></i></div></td><td data-label="Estado"><span class="chip ' + st.clase + '">' + st.texto + '</span>' + (st.deuda ? '<span class="chip chip-rojo">Con deuda</span>' : '') + '</td><td class="acc"><button class="btn-texto" data-detalle="' + esc(c.compra_id) + '">Ver detalle</button>' + (st.deuda ? '<button class="btn-texto" data-pago="' + esc(c.compra_id) + '">Registrar pago</button>' : '') + '</td></tr>';
    }).join('');
    panel.innerHTML =
      '<section class="canal-filtros"><div class="campo"><label>Periodo</label><select data-periodo>' +
      ['hoy|Hoy','semana|Esta semana','mes|Este mes','rango|Rango personalizado','todo|Todo'].map(x => { const a=x.split('|'); return '<option value="' + a[0] + '" ' + (filtro.periodo===a[0]?'selected':'') + '>' + a[1] + '</option>'; }).join('') +
      '</select></div><div class="campo"><label>Proveedor</label><select data-proveedor><option value="">Todos</option>' + proveedores.map(p => '<option value="' + esc(p) + '" ' + (filtro.proveedor===p?'selected':'') + '>' + esc(p) + '</option>').join('') +
      '</select></div><div class="campo"><label>Estado</label><select data-estado>' +
      ['|Todos','disponible|Disponible','parcial|Parcial','agotado|Agotado','deuda|Con deuda'].map(x => { const a=x.split('|'); return '<option value="' + a[0] + '" ' + (filtro.estado===a[0]?'selected':'') + '>' + a[1] + '</option>'; }).join('') +
      '</select></div><div class="canal-rango" data-rango ' + (filtro.periodo!=='rango'?'hidden':'') + '><div class="campo"><label>Desde</label><input type="date" data-desde value="' + esc(filtro.desde) + '"></div><div class="campo"><label>Hasta</label><input type="date" data-hasta value="' + esc(filtro.hasta) + '"></div></div><button class="btn btn-suave" data-aplicar type="button">Aplicar filtros</button></section>' +
      '<section class="canal-kpis"><article class="canal-kpi"><strong>' + num(kgDisp) + ' kg</strong><span>Kg disponibles</span></article><article class="canal-kpi"><strong>' + num(sum('kilos_vendidos')) + ' kg</strong><span>Kg vendidos</span></article><article class="canal-kpi"><strong>' + money(sum('costo_total')) + '</strong><span>Inversión en compras</span></article><article class="canal-kpi"><strong class="' + (sum('resultado_despues_perdidas')>=0?'ok':'deuda') + '">' + money(sum('resultado_despues_perdidas')) + '</strong><span>Resultado · ventas menos pérdidas</span></article></section>' +
      resumenBanner(lista) +
      '<section class="canal-resumen"><article class="canal-bloque"><h2>Inventario</h2><dl><div><dt>Comprados</dt><dd>' + num(kgComprados) + ' kg</dd></div><div><dt>Vendidos</dt><dd>' + num(sum('kilos_vendidos')) + ' kg</dd></div><div><dt>Mermas</dt><dd>' + num(sum('kilos_merma')) + ' kg</dd></div><div><dt>Dados de baja</dt><dd>' + num(sum('kilos_baja')) + ' kg</dd></div><div><dt>Disponibles</dt><dd>' + num(kgDisp) + ' kg</dd></div></dl></article>' +
      '<article class="canal-bloque"><h2>Pagos a proveedores</h2><dl><div><dt>Pagado</dt><dd>' + money(sum('pagado')) + '</dd></div><div><dt>Pendiente por pagar</dt><dd class="' + (sum('saldo_pendiente')>0?'deuda':'') + '">' + money(sum('saldo_pendiente')) + '</dd></div><div><dt>Compras con deuda</dt><dd>' + lista.filter(c=>Number(c.saldo_pendiente)>0).length + '</dd></div></dl></article>' +
      '<article class="canal-bloque"><h2>Rentabilidad</h2><dl><div><dt>Ingresos por ventas</dt><dd>' + money(sum('ingreso_ventas')) + '</dd></div><div><dt>Margen de kilos vendidos</dt><dd>' + money(sum('utilidad_ventas')) + '</dd></div><div><dt>Costo de mermas y bajas</dt><dd class="deuda">' + money(sum('costo_perdidas')) + '</dd></div><div><dt>Merma sobre comprado</dt><dd>' + num(pctMerma) + '%</dd></div></dl>' +
      (pctMerma>umbral?'<p class="canal-alerta">Alerta: la merma supera el ' + num(umbral) + '% configurado.</p>':'') +
      '<div class="canal-config"><label for="canal-umbral">Alerta de merma (%)</label><input id="canal-umbral" type="number" min="0" max="100" step="0.5" value="' + umbral + '"><button type="button" class="btn btn-suave btn-chico" data-umbral>Guardar</button></div></article></section>' +
      '<section class="canal-tabla-seccion"><div class="canal-tabla-cab"><h2>Compras registradas</h2><span>' + lista.length + ' compras</span></div><div class="tabla-wrap"><table class="tabla ancha canal-tabla"><thead><tr><th>Fecha</th><th>Proveedor</th><th>Canal / lote</th><th>Kg comprados</th><th>Precio/kg</th><th>Total</th><th>Pagado</th><th>Saldo</th><th>Kg disponibles</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>' + (filas || '<tr><td colspan="11">No hay compras para estos filtros.</td></tr>') + '</tbody></table></div></section>' +
      '<nav class="canal-tabs"><button data-tab="compras" class="' + (tab==='compras'?'activa':'') + '">Compras</button><button data-tab="movimientos" class="' + (tab==='movimientos'?'activa':'') + '">Mermas y bajas</button><button data-tab="pagos" class="' + (tab==='pagos'?'activa':'') + '">Pagos a proveedores</button><button data-tab="clientes" class="' + (tab==='clientes'?'activa':'') + '">Quién me debe</button><button data-tab="existencias" class="' + (tab==='existencias'?'activa':'') + '">Existencias</button></nav><section class="canal-tab-contenido">' + contenidoTab() + '</section><p class="ayuda">Las ventas se registran desde Ventas. Cada venta descuenta kilos de su canal de origen; el inventario disponible se calcula en Supabase.</p>';
  }
  function contenidoTab() {
    if (tab === 'compras') return '<p class="ayuda">Selecciona “Ver detalle” en una compra para consultar canales, pagos y movimientos.</p>';
    if (tab === 'clientes') {
      const lista = filtradas();
      const filas = clientesDeben(lista);
      const quien = filtro.proveedor ? 'de ' + esc(filtro.proveedor) : 'de las compras filtradas';
      const deben = filas.filter((x) => x.saldo > 0);
      const totDeben = deben.reduce((a, x) => a + x.saldo, 0);
      return '<h2>Quién me debe ' + quien + '</h2><p class="ayuda">Arriba elige el Proveedor y, en Periodo, «Todo» para ver todas sus compras. ' +
        (deben.length ? '<strong>' + deben.length + ' clientes deben ' + money(totDeben) + '</strong>.' : 'Nadie debe por estas compras.') + ' «Pagó» y «Debe» cuentan solo la parte de estas compras: si el cliente llevó carne de otro lote en la misma venta, esa parte no se suma.</p>' +
        (filas.length ? '<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Cliente</th><th class="der">Kilos</th><th class="der">Compró</th><th class="der">Pagó</th><th class="der">Debe</th></tr></thead><tbody>' +
          filas.map((x) => '<tr><td data-label="Cliente" class="ancho"><strong>' + esc(x.n) + '</strong></td><td data-label="Kilos" class="der">' + num(x.kg) + ' kg</td><td data-label="Compró" class="der">' + money(x.val) + '</td><td data-label="Pagó" class="der">' + money(x.pagado) + '</td><td data-label="Debe" class="der ' + (x.saldo > 0 ? 'deuda' : '') + '"><strong>' + money(x.saldo) + '</strong></td></tr>').join('') + '</tbody></table></div>'
          : '<p class="ayuda">Todavía no hay ventas de estas compras.</p>');
    }
    if (tab === 'movimientos') {
      const rows = movimientos.map(m => '<tr><td>' + fdate(m.fecha) + '</td><td>' + esc(m.canal?.proveedor || 'Compra') + '</td><td>' + (m.tipo==='merma'?'Merma':'Baja') + '</td><td class="der">' + num(m.kilos) + ' kg</td><td>' + esc(m.motivo || m.observacion || '—') + '</td></tr>').join('');
      return '<h2>Mermas y bajas registradas</h2><div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Proveedor</th><th>Tipo</th><th>Kilos</th><th>Motivo / observación</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5">No hay movimientos registrados.</td></tr>') + '</tbody></table></div>';
    }
    if (tab === 'pagos') {
      const rows = pagos.map(p => '<tr><td>' + fdate(p.fecha) + '</td><td>' + esc(p.compra?.proveedor || 'Compra') + '</td><td>' + esc(p.metodo || '—') + '</td><td class="der">' + money(p.monto) + '</td><td>' + esc(p.observacion || '—') + '</td></tr>').join('');
      return '<h2>Pagos a proveedores</h2><div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Proveedor</th><th>Método</th><th>Valor</th><th>Observación</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5">No hay pagos registrados.</td></tr>') + '</tbody></table></div>';
    }
    const rows = canales.map(c => {
      const pct = Number(c.peso_inicial_kg)>0 ? Math.min(100,Number(c.kilos_disponibles)/Number(c.peso_inicial_kg)*100) : 0;
      const key = Number(c.kilos_disponibles)<=0.001?'agotado':(Number(c.kilos_vendidos)>0||Number(c.merma_kg)>0||Number(c.baja_kg)>0?'parcial':'disponible');
      return '<tr><td>' + fdate(c.fecha) + '</td><td>' + esc(c.proveedor) + '</td><td>Canal ' + num(c.numero_canal) + '</td><td class="der">' + num(c.peso_inicial_kg) + ' kg</td><td class="der">' + num(c.kilos_vendidos) + ' kg</td><td class="der">' + num(c.merma_kg) + ' kg</td><td class="der">' + num(c.baja_kg) + ' kg</td><td><strong>' + num(c.kilos_disponibles) + ' kg</strong><div class="canal-progress"><i style="width:' + pct + '%"></i></div></td><td><span class="chip ' + ESTADOS[key].clase + '">' + ESTADOS[key].texto + '</span></td><td class="acc">' + (Number(c.kilos_disponibles)>0?'<button class="btn-texto" data-op="merma" data-id="' + esc(c.canal_id) + '">Merma</button><button class="btn-texto peligro" data-op="baja" data-id="' + esc(c.canal_id) + '">Dar de baja</button>':'—') + '</td></tr>';
    }).join('');
    return '<h2>Existencias por canal</h2><div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Proveedor</th><th>Canal</th><th>Comprado</th><th>Vendido</th><th>Merma</th><th>Baja</th><th>Disponible</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>' + (rows || '<tr><td colspan="10">No hay existencias registradas.</td></tr>') + '</tbody></table></div>';
  }
  function guardarUmbral() {
    const n = Number(panel.querySelector('#canal-umbral').value);
    if (!Number.isFinite(n)||n<0||n>100) return toast('El porcentaje debe estar entre 0 y 100.','mal');
    umbral=n; localStorage.setItem('porqueriza_umbral_merma_canal',String(n)); toast('Umbral guardado'); pintar();
  }
  async function verDetalle(c) {
    const cs = canales.filter((x) => x.compra_id === c.compra_id), ps = pagos.filter((x) => x.compra_id === c.compra_id);
    const ms = movimientos.filter((x) => cs.some((k) => k.canal_id === x.canal_id));
    const disp = cs.reduce((a, x) => a + Number(x.kilos_disponibles || 0), 0), kg = Number(c.kilos_comprados || 0);
    const pct = kg ? Math.min(100, disp / kg * 100) : 0;
    const m = modal({ title: 'Detalle de compra · ' + c.proveedor, wide: true, html: loading() });
    try {
      const ids = cs.map((x) => x.canal_id);
      const items = ids.length ? await q(db.from('venta_items').select('venta_id,canal_id,tipo_corte,presentacion,kilos,precio_kilo,subtotal').in('canal_id', ids)) : [];
      const vids = [...new Set(items.map((x) => x.venta_id))];
      const ventas = vids.length ? await q(db.from('v_ventas_saldo').select('venta_id,fecha,cliente,total,pagado,saldo,estado').in('venta_id', vids).order('fecha', { ascending: false })) : [];
      const kpi = (t, v, cls) => '<div><span>' + t + '</span><strong class="' + (cls || '') + '">' + v + '</strong></div>';
      const ESTV = { pagada: 'Pagada', parcial: 'Abonada', pendiente: 'Debe', credito: 'Debe' };
      const chipV = (e, saldo) => '<span class="chip ' + (Number(saldo) <= 0 ? 'chip-verde' : 'chip-ocre') + '">' + (Number(saldo) <= 0 ? 'Pagada' : (ESTV[e] || 'Debe')) + '</span>';
      const kgVend = items.reduce((a, x) => a + Number(x.kilos || 0), 0);
      const vendidoVal = items.reduce((a, x) => a + Number(x.subtotal || 0), 0);
      const resumen = '<div class="detalle-lote-resumen">' +
        kpi('Proveedor', esc(c.proveedor)) + kpi('Fecha de compra', fdate(c.fecha)) + kpi('Producto', TIPOS[c.tipo_producto] || 'Histórico sin clasificar') +
        kpi('Kilos comprados', num(kg) + ' kg') + kpi('Precio por kilo', money(c.precio_compra_kilo)) + kpi('Costo total', money(c.costo_total)) +
        kpi('Kilos vendidos', num(c.kilos_vendidos) + ' kg') + kpi('Vendido en dinero', money(c.ingreso_ventas)) + kpi('Margen de lo vendido', money(c.utilidad_ventas), Number(c.utilidad_ventas) < 0 ? 'deuda' : '') +
        kpi('Kilos disponibles', num(disp) + ' kg') + kpi('Merma y bajas', num(Number(c.kilos_merma || 0) + Number(c.kilos_baja || 0)) + ' kg') + kpi('Pendiente por pagar al proveedor', money(c.saldo_pendiente), Number(c.saldo_pendiente) > 0 ? 'deuda' : '') +
        '</div><div class="canal-progress grande"><i style="width:' + pct + '%"></i></div><p class="ayuda">Disponible: <strong>' + num(disp) + ' kg de ' + num(kg) + ' kg</strong></p>' +
        '<h3>Canales de esta compra</h3><div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Canal</th><th class="der">Inicial</th><th class="der">Vendido</th><th class="der">Merma</th><th class="der">Baja</th><th class="der">Disponible</th></tr></thead><tbody>' +
        cs.map((x) => '<tr><td data-label="Canal">Canal ' + num(x.numero_canal) + '</td><td data-label="Inicial" class="der">' + num(x.peso_inicial_kg) + ' kg</td><td data-label="Vendido" class="der">' + num(x.kilos_vendidos) + ' kg</td><td data-label="Merma" class="der">' + num(x.merma_kg) + ' kg</td><td data-label="Baja" class="der">' + num(x.baja_kg) + ' kg</td><td data-label="Disponible" class="der">' + num(x.kilos_disponibles) + ' kg</td></tr>').join('') + '</tbody></table></div>';
      const filasVenta = ventas.map((v) => {
        const its = items.filter((x) => x.venta_id === v.venta_id);
        return '<tr><td data-label="Fecha">' + fdate(v.fecha) + '</td><td data-label="Cliente" class="ancho"><strong>' + esc(v.cliente) + '</strong><ul class="items-deuda">' +
          its.map((x) => '<li><span>' + esc(x.tipo_corte || x.presentacion || 'Carne') + '</span><span>' + num(x.kilos) + ' kg × ' + money(x.precio_kilo) + '</span><b>' + money(x.subtotal) + '</b></li>').join('') + '</ul></td>' +
          '<td data-label="Total" class="der">' + money(v.total) + '</td><td data-label="Pagado" class="der">' + money(v.pagado) + '</td><td data-label="Saldo" class="der">' + money(v.saldo) + '</td><td data-label="Estado">' + chipV(v.estado, v.saldo) + '</td></tr>';
      }).join('');
      const ventasTab = ventas.length ? '<p class="ayuda">' + ventas.length + (ventas.length === 1 ? ' venta · ' : ' ventas · ') + num(kgVend) + ' kg · ' + money(vendidoVal) + '</p><div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Cliente y kilos</th><th class="der">Total</th><th class="der">Pagado</th><th class="der">Saldo</th><th>Estado</th></tr></thead><tbody>' + filasVenta + '</tbody></table></div>'
        : '<p class="ayuda">Todavía no hay ventas de esta compra.</p>';
      const porCli = {};
      items.forEach((x) => { const v = ventas.find((y) => y.venta_id === x.venta_id); if (!v) return; const k = v.cliente; (porCli[k] = porCli[k] || { kg: 0, val: 0, ids: new Set() }); porCli[k].kg += Number(x.kilos || 0); porCli[k].val += Number(x.subtotal || 0); porCli[k].ids.add(v.venta_id); });
      const filasCli = Object.entries(porCli).map(([n, d]) => {
        const vs = ventas.filter((v) => d.ids.has(v.venta_id));
        const frac = (v) => { const sub = items.filter((x) => x.venta_id === v.venta_id).reduce((t, x) => t + Number(x.subtotal || 0), 0); return Number(v.total) > 0 ? Math.min(1, sub / Number(v.total)) : 0; };
        const pagado = Math.round(vs.reduce((a, v) => a + Number(v.pagado || 0) * frac(v), 0)), saldo = Math.round(vs.reduce((a, v) => a + Number(v.saldo || 0) * frac(v), 0));
        return { n, kg: d.kg, val: d.val, pagado, saldo };
      }).sort((a, b) => b.val - a.val).map((x) => '<tr><td data-label="Cliente" class="ancho"><strong>' + esc(x.n) + '</strong></td><td data-label="Kilos" class="der">' + num(x.kg) + ' kg</td><td data-label="Comprado" class="der">' + money(x.val) + '</td><td data-label="Pagó" class="der">' + money(x.pagado) + '</td><td data-label="Debe" class="der ' + (x.saldo > 0 ? 'deuda' : '') + '">' + money(x.saldo) + '</td></tr>').join('');
      const clientesTab = filasCli ? '<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Cliente</th><th class="der">Kilos</th><th class="der">Compró</th><th class="der">Pagó</th><th class="der">Debe</th></tr></thead><tbody>' + filasCli + '</tbody></table></div><p class="ayuda">Pagó y Debe cuentan solo la parte de esta compra.</p>' : '<p class="ayuda">Todavía no hay clientes con ventas de esta compra.</p>';
      const pagosTab = '<h3>Pagos al proveedor</h3>' + (ps.length ? '<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Método</th><th class="der">Valor</th><th>Observación</th></tr></thead><tbody>' + ps.map((p) => '<tr><td data-label="Fecha">' + fdate(p.fecha) + '</td><td data-label="Método">' + esc(p.metodo || '—') + '</td><td data-label="Valor" class="der">' + money(p.monto) + '</td><td data-label="Observación">' + esc(p.observacion || '—') + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="ayuda">Todavía no hay pagos.</p>') +
        '<h3>Mermas y bajas</h3>' + (ms.length ? '<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Tipo</th><th class="der">Kilos</th><th>Motivo</th></tr></thead><tbody>' + ms.map((x) => '<tr><td data-label="Fecha">' + fdate(x.fecha) + '</td><td data-label="Tipo">' + (x.tipo === 'merma' ? 'Merma' : 'Baja') + '</td><td data-label="Kilos" class="der">' + num(x.kilos) + ' kg</td><td data-label="Motivo">' + esc(x.motivo || x.observacion || '—') + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="ayuda">No hay mermas ni bajas.</p>');
      const TABS = [['resumen', 'Resumen', resumen], ['ventas', 'Ventas (' + ventas.length + ')', ventasTab], ['clientes', 'Clientes', clientesTab], ['pagos', 'Pagos y pérdidas', pagosTab]];
      m.setBody('<div class="canal-detalle"><div class="tabs" role="tablist">' + TABS.map(([k, t], n) => '<button type="button" role="tab" class="pestana-lote' + (n === 0 ? ' on' : '') + '" data-tab="' + k + '" aria-selected="' + (n === 0) + '">' + t + '</button>').join('') + '</div>' +
        TABS.map(([k, , h], n) => '<div class="lote-panel" data-panel="' + k + '"' + (n === 0 ? '' : ' hidden') + '>' + h + '</div>').join('') +
        '<div class="acciones-form">' + (Number(c.saldo_pendiente) > 0 ? '<button class="btn btn-primario" id="detalle-pago">Registrar pago al proveedor</button>' : '') + '<button class="btn btn-suave" data-cerrar>Cerrar</button></div></div>');
      m.el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
        m.el.querySelectorAll('[data-tab]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
        m.el.querySelectorAll('[data-panel]').forEach((pn) => { pn.hidden = pn.dataset.panel !== b.dataset.tab; });
      }));
      m.el.querySelector('#detalle-pago')?.addEventListener('click', () => { m.close(); abrirPago(c); });
    } catch (e) { m.setBody(errorHtml(e)); }
  }

  function abrirCompra() {
    const m=modal({title:'Registrar compra de carne en canal',wide:true,html:'<form id="f-compra" novalidate><h3 class="sub-titulo">Proveedor y fecha</h3><div class="rejilla"><div class="campo"><label>Proveedor</label><input id="cc-proveedor" maxlength="120" required></div><div class="campo"><label>Fecha</label><input id="cc-fecha" type="date" value="'+today()+'" required></div></div><h3 class="sub-titulo">Producto</h3><div class="rejilla"><div class="campo"><label>Tipo</label><select id="cc-tipo" required><option value="">Selecciona</option><option value="canal_entera">Canal entera</option><option value="media_canal">Media canal</option><option value="cortes">Cortes</option></select></div><div class="campo"><label>Precio por kg</label><input id="cc-precio" inputmode="numeric" placeholder="$ 0" required></div><div class="campo"><label>Gastos adicionales</label><input id="cc-gastos" inputmode="numeric" placeholder="$ 0"></div></div><p class="ayuda">Registra cada canal por separado para controlar sus mermas y bajas.</p><div id="cc-pesos"></div><button type="button" class="btn btn-suave btn-chico" id="cc-agregar">＋ Agregar otra canal</button><h3 class="sub-titulo">Pago</h3><div class="rejilla"><div class="campo"><label>Condición</label><select id="cc-condicion"><option value="contado">Contado</option><option value="credito">Crédito</option></select></div><div class="campo"><label>Valor abonado</label><input id="cc-pago" inputmode="numeric" placeholder="$ 0"></div><div class="campo"><label>Método</label><select id="cc-metodo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></div></div><div class="campo"><label>Observaciones</label><textarea id="cc-obs" rows="2"></textarea></div><div class="canal-form-resumen"><div>Peso total <strong id="cc-total">0 kg</strong></div><div>Total compra <strong id="cc-costo">$ 0</strong></div><div>Saldo pendiente <strong id="cc-saldo">$ 0</strong></div></div><p class="error" id="cc-error" role="alert" hidden></p><div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Guardar compra</button></div></form>'});
    const f=m.el.querySelector('#f-compra'), pesos=f.querySelector('#cc-pesos'), err=f.querySelector('#cc-error');
    ['#cc-precio','#cc-gastos','#cc-pago'].forEach(s=>bindMoney(f.querySelector(s)));
    const total=()=>{const kg=[...pesos.querySelectorAll('[data-peso]')].reduce((a,x)=>a+(Number(x.value)||0),0), val=kg*readMoney(f.querySelector('#cc-precio'))+readMoney(f.querySelector('#cc-gastos')), pago=f.querySelector('#cc-pago'), contado=f.querySelector('#cc-condicion').value==='contado';if(contado)setMoney(pago,val);pago.disabled=contado;const ab=readMoney(pago);f.querySelector('#cc-total').textContent=num(kg)+' kg';f.querySelector('#cc-costo').textContent=money(val);f.querySelector('#cc-saldo').textContent=money(Math.max(0,val-ab));};
    const agregar=()=>{const d=document.createElement('div');d.className='rejilla item-venta';d.innerHTML='<div class="campo"><label>Peso de canal (kg)</label><input type="number" min="0.01" step="0.01" data-peso required></div><div class="campo item-pie"><span class="obs">Una fila por canal</span><button type="button" class="btn-texto peligro" data-quitar>Quitar</button></div>';d.querySelector('[data-peso]').addEventListener('input',total);d.querySelector('[data-quitar]').addEventListener('click',()=>{if(pesos.children.length>1){d.remove();total();}else showError(err,'La compra necesita al menos una canal.');});pesos.appendChild(d);total();};
    agregar();['#cc-precio','#cc-gastos','#cc-pago'].forEach(s=>f.querySelector(s).addEventListener('input',total));f.querySelector('#cc-agregar').addEventListener('click',agregar);
    f.querySelector('#cc-condicion').addEventListener('change',()=>{if(f.querySelector('#cc-condicion').value==='contado'){const p=f.querySelector('#cc-pago');p.value='';}total();});
    f.addEventListener('submit',async e=>{e.preventDefault();err.hidden=true;const proveedor=f.querySelector('#cc-proveedor').value.trim(),tipo=f.querySelector('#cc-tipo').value,precio=readMoney(f.querySelector('#cc-precio')),gastos=readMoney(f.querySelector('#cc-gastos')),abono=readMoney(f.querySelector('#cc-pago')),lista=[...pesos.querySelectorAll('[data-peso]')].map(x=>Number(x.value)),importe=lista.reduce((a,x)=>a+x,0)*precio+gastos,cond=f.querySelector('#cc-condicion').value;
      if(!f.querySelector('#cc-fecha').value)return showError(err,'Elige la fecha de compra.');if(!proveedor)return showError(err,'Escribe el proveedor.');if(!TIPOS[tipo])return showError(err,'Selecciona un tipo de producto válido.');if(!(precio>0))return showError(err,'El precio por kg debe ser mayor que cero.');if(!lista.length||lista.some(x=>!(x>0)||!Number.isFinite(x)))return showError(err,'Revisa los kilos de cada canal.');if(abono<0||abono>importe)return showError(err,'El abono no puede superar el total.');if(cond==='contado'&&Math.abs(abono-importe)>0.01)return showError(err,'En una compra de contado registra el pago completo.');if(cond==='credito'&&abono>=importe)return showError(err,'En una compra a crédito debe quedar saldo pendiente.');
      await withBusy(f.querySelector('[type=submit]'),async()=>{try{await q(db.rpc('registrar_compra_canal',{p_fecha:f.querySelector('#cc-fecha').value,p_proveedor:proveedor,p_precio_compra_kilo:precio,p_pesos:lista,p_gastos_adicionales:gastos,p_observacion:f.querySelector('#cc-obs').value.trim()||null,p_pago_inicial:abono,p_metodo:abono>0?f.querySelector('#cc-metodo').value:null,p_tipo_producto:tipo}));m.close();toast('Compra registrada y enviada al inventario comercial');await cargar();}catch(ex){const msg=errMsg(ex);showError(err,/function .*registrar_compra_canal.*not found|schema cache|tipo_producto/i.test(msg)?'La migración de tipo de producto aún no está aplicada. No se registró la compra.':msg);}});
    });
  }
  function abrirPago(c) {
    const saldo=Number(c.saldo_pendiente),m=modal({title:'Registrar pago al proveedor',html:'<form id="f-pago-canal" novalidate><p class="ayuda">Proveedor: <strong>'+esc(c.proveedor)+'</strong><br>Saldo pendiente: <strong>'+money(saldo)+'</strong></p><div class="rejilla"><div class="campo"><label>Fecha</label><input id="pc-fecha" type="date" value="'+today()+'"></div><div class="campo"><label>Valor del pago</label><input id="pc-monto" inputmode="numeric" required></div><div class="campo"><label>Método</label><select id="pc-metodo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></div></div><div class="campo"><label>Observación</label><textarea id="pc-obs"></textarea></div><p class="error" id="pc-error" hidden></p><div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Guardar pago</button></div></form>'});
    const f=m.el.querySelector('#f-pago-canal'),campo=f.querySelector('#pc-monto'),err=f.querySelector('#pc-error');bindMoney(campo);
    f.addEventListener('submit',async e=>{e.preventDefault();const v=readMoney(campo);if(!(v>0))return showError(err,'Escribe el valor del pago.');if(v>saldo)return showError(err,'El pago supera el saldo pendiente.');await withBusy(f.querySelector('[type=submit]'),async()=>{try{await q(db.rpc('registrar_pago_compra_canal',{p_compra_id:c.compra_id,p_monto:v,p_metodo:f.querySelector('#pc-metodo').value,p_fecha:f.querySelector('#pc-fecha').value||today(),p_observacion:f.querySelector('#pc-obs').value.trim()||null}));m.close();toast('Pago registrado');await cargar();}catch(ex){showError(err,errMsg(ex));}});});
  }
  function abrirMovimiento(c,tipo) {
    const baja=tipo==='baja',m=modal({title:baja?'Dar de baja kilos':'Registrar merma',html:'<form id="f-mov-canal" novalidate><p class="ayuda">Proveedor: <strong>'+esc(c.proveedor)+'</strong><br>Canal: <strong>'+num(c.numero_canal)+'</strong><br>Disponible: <strong>'+num(c.kilos_disponibles)+' kg</strong></p><div class="rejilla"><div class="campo"><label>Fecha</label><input id="mc-fecha" type="date" value="'+today()+'"></div><div class="campo"><label>Kilos</label><input id="mc-kg" type="number" min="0.01" max="'+Number(c.kilos_disponibles)+'" step="0.01" required></div></div>'+(baja?'<div class="campo"><label>Motivo de la baja</label><input id="mc-motivo" maxlength="160" required></div>':'')+'<div class="campo"><label>Observación</label><textarea id="mc-obs"></textarea></div><p class="error" id="mc-error" hidden></p><div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">'+(baja?'Confirmar baja':'Guardar merma')+'</button></div></form>'});
    const f=m.el.querySelector('#f-mov-canal'),err=f.querySelector('#mc-error');
    f.addEventListener('submit',async e=>{e.preventDefault();const kg=Number(f.querySelector('#mc-kg').value),motivo=baja?f.querySelector('#mc-motivo').value.trim():null;if(!(kg>0)||kg>Number(c.kilos_disponibles)+0.001)return showError(err,'Los kilos no pueden superar el disponible.');if(baja&&!motivo)return showError(err,'Escribe el motivo de la baja.');await withBusy(f.querySelector('[type=submit]'),async()=>{try{await q(db.rpc('registrar_movimiento_canal',{p_canal_id:c.canal_id,p_tipo:tipo,p_kilos:kg,p_fecha:f.querySelector('#mc-fecha').value,p_motivo:motivo,p_observacion:f.querySelector('#mc-obs').value.trim()||null}));m.close();toast(baja?'Baja registrada':'Merma registrada');await cargar();}catch(ex){showError(err,errMsg(ex));}});});
  }
  cargar();
}
