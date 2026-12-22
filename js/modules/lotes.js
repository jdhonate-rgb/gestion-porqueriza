/* Lotes: stock, inversión e historial reproductivo exclusivo del Lote 7 */
import { db, q, money, num, esc, fdate, modal, toast, errMsg } from '../lib.js';
import { render as renderCerdasLote7 } from './cerdas-lote7.js';

export async function render({ root }) {
  const [stock, rent] = await Promise.all([
    q(db.from('v_stock_cerdos_lote').select('*').order('lote_id')),
    q(db.from('v_rentabilidad_lote').select('*').order('lote_id')),
  ]);
  const rentDe = (id) => rent.find((x) => Number(x.lote_id) === Number(id)) || {};
  const N = (v) => Number(v) || 0;
  const invertido = (id) => N(rentDe(id).costo_total);
  const totCerdos = stock.reduce((t, l) => t + N(l.en_lote), 0);
  const totInv = stock.reduce((t, l) => t + invertido(l.lote_id), 0);
  const totVend = stock.reduce((t, l) => t + N(rentDe(l.lote_id).ingresos), 0);

  const tarjeta = (l) => {
    const inv = invertido(l.lote_id), ing = N(rentDe(l.lote_id).ingresos);
    const activo = N(l.en_lote) > 0;
    const pct = inv > 0 ? Math.min(100, Math.round((ing / inv) * 100)) : 0;
    const porAnimal = N(l.ingresados) > 0 ? inv / N(l.ingresados) : 0;
    return '<article class="lote' + (l.tipo === 'cerdas' ? ' cerdas' : '') + '">' +
      '<div class="lote-cab"><h2>' + esc(l.nombre) + '</h2><span class="chip ' + (activo ? 'chip-verde' : 'chip-gris') + '">' + (activo ? 'En curso' : 'Sin animales') + '</span></div>' +
      '<p class="tipo">' + (l.tipo === 'cerdas' ? 'Cerdas de cría' : 'Ceba') + '</p>' +
      '<p class="cant"><strong>' + num(l.en_lote) + '</strong><span>' + (N(l.en_lote) === 1 ? 'cerdo en el lote' : 'cerdos en el lote') + '</span></p>' +
      '<dl><div><dt>Han entrado</dt><dd>' + num(l.ingresados) + '</dd></div>' +
      '<div><dt>Bajas</dt><dd>' + num(l.bajas) + '</dd></div><div><dt>Sacrificados</dt><dd>' + num(l.sacrificados) + '</dd></div>' +
      '<div><dt>Invertido</dt><dd>' + money(inv) + '</dd></div>' +
      '<div><dt>Vendido</dt><dd>' + money(ing) + '</dd></div>' +
      '<div><dt>Costo por animal</dt><dd>' + money(porAnimal) + '</dd></div></dl>' +
      '<div class="lote-recup" aria-label="Plata recuperada con las ventas"><div class="lote-recup-barra"><span style="width:' + pct + '%"></span></div>' +
      '<small>' + (inv > 0 ? 'Ya se recuperó el ' + pct + '% de lo invertido' : 'Sin inversión registrada') + '</small></div>' +
      '<button type="button" class="btn btn-suave btn-detalle-lote" data-ver-detalle="' + l.lote_id + '">Abrir lote</button>' +
      '</article>';
  };

  root.innerHTML =
    '<header class="page-head"><div><h1 tabindex="-1">Lotes</h1><p class="sub">Cada lote con sus cerdos, lo invertido, lo vendido y a quién se vendió. Abre un lote para ver el detalle completo.</p></div></header>' +
    '<div class="tiles">' +
    '<div class="tile"><strong>' + num(totCerdos) + '</strong><span>Cerdos en la granja</span></div>' +
    '<div class="tile"><strong>' + money(totInv) + '</strong><span>Invertido en todos los lotes</span></div>' +
    '<div class="tile"><strong>' + money(totVend) + '</strong><span>Vendido en todos los lotes</span></div></div>' +
    '<div class="lotes">' + stock.map(tarjeta).join('') + '</div>';
  if (!root.dataset.detalleLoteBound) {
    root.dataset.detalleLoteBound = '1';
    root.addEventListener('click', (e) => {
      const boton = e.target.closest('[data-ver-detalle]');
      if (!boton) return;
      const lote = stock.find((x) => Number(x.lote_id) === Number(boton.dataset.verDetalle));
      if (lote) abrirDetalleLote(lote, Number(lote.lote_id) === 7 && lote.tipo === 'cerdas');
    });
  }
}

/* Detalle de lote: lectura de registros existentes, sin alterar contabilidad. */
async function abrirDetalleLote(lote, esLoteCerdas = false) {
  const m = modal({ title: 'Detalle · ' + lote.nombre, wide: true, html: '<p class="cargando">Cargando detalle del lote…</p>' });
  m.el.closest('.modal')?.classList.add('modal-lote-detalle');
  try {
    const id = Number(lote.lote_id);
    const [compras, movimientos, gastos, bajas, sacrificios, resumen] = await Promise.all([
      q(db.from('compras_cerdos').select('id,fecha,tipo,cantidad,total,observacion').eq('lote_id', id).order('fecha', { ascending: false })),
      q(db.from('movimientos_bodega').select('id,fecha,alimento_id,cantidad,costo_unitario,costo_total,observacion').eq('lote_id', id).eq('tipo', 'salida').order('fecha', { ascending: false })),
      q(db.from('gastos').select('id,fecha,tipo,valor,observacion').eq('lote_id', id).neq('tipo', 'prestamo_operador').order('fecha', { ascending: false })),
      q(db.from('bajas').select('id,fecha,cantidad,causa,observacion').eq('lote_id', id).order('fecha', { ascending: false })),
      q(db.from('sacrificios').select('id,fecha,cantidad_cerdos,peso_canal_kg,observacion').eq('lote_id', id).order('fecha', { ascending: false })),
      q(db.rpc('resumen_lote', { p_lote_id: id }))
    ]);
    const compraIds = compras.map(x => x.id);
    const sacrificioIds = sacrificios.map(x => x.id);
    const [pagos, alimentos, items] = await Promise.all([
      compraIds.length ? q(db.from('pagos_compra_cerdos').select('id,compra_id,fecha,monto').in('compra_id', compraIds)) : [],
      movimientos.length ? q(db.from('alimentos').select('id,nombre,unidad').in('id', [...new Set(movimientos.map(x => x.alimento_id))])) : [],
      sacrificioIds.length ? q(db.from('venta_items').select('id,venta_id,sacrificio_id,presentacion,cantidad_cerdos,kilos,subtotal').in('sacrificio_id', sacrificioIds)) : []
    ]);
    const partes = await q(db.from('v_venta_lote').select('venta_id,kilos,subtotal').eq('lote_id', id));
    const detalleVentas = partes.length ? await q(db.from('v_ventas_detalle').select('venta_id,fecha,cliente,tipo_venta,total,pagado,saldo,estado,fecha_cobro').in('venta_id', partes.map((x) => x.venta_id))) : [];
    const ventaIds = [...new Set(items.map(x => x.venta_id))];
    const ventas = ventaIds.length ? await q(db.from('ventas').select('id,fecha,tipo_venta,total').in('id', ventaIds)) : [];
    const suma = (arr, campo) => arr.reduce((s, x) => s + Number(x[campo] || 0), 0);
    const costoCerdos = suma(compras, 'total');
    const costoAlimento = suma(movimientos, 'costo_total');
    const costoGastos = suma(gastos, 'valor');
    const totalInvertido = costoCerdos + costoAlimento + costoGastos;
    const totalPagado = suma(pagos, 'monto');
    const totalIngresos = suma(items, 'subtotal');
    const alimento = idAli => alimentos.find(a => Number(a.id) === Number(idAli));
    const itemHtml = (fecha, titulo, detalle, valor) =>
      '<article class="detalle-lote-item"><div class="detalle-lote-item-cab"><strong>' + esc(titulo) +
      '</strong><span>' + (fdate(fecha) || 'Sin fecha') + '</span></div>' +
      (detalle ? '<p>' + esc(detalle) + '</p>' : '') +
      (valor === null || valor === undefined ? '' : '<b>' + money(valor) + '</b>') + '</article>';
    const section = (titulo, contenido, vacio) =>
      '<section class="detalle-lote-seccion"><h3>' + titulo + '</h3>' +
      (contenido || '<p class="detalle-lote-vacio">' + vacio + '</p>') + '</section>';
    const comprasHtml = compras.map(c => {
      const pagado = suma(pagos.filter(p => p.compra_id === c.id), 'monto');
      return itemHtml(c.fecha, num(c.cantidad) + ' animales · ' + (c.tipo || 'Compra'),
        'Pagado: ' + money(pagado) + ' · Pendiente: ' + money(Number(c.total || 0) - pagado) +
        (c.observacion ? ' · ' + c.observacion : ''), c.total);
    }).join('');
    const alimentoHtml = movimientos.map(x => {
      const a = alimento(x.alimento_id);
      return itemHtml(x.fecha, a ? a.nombre : 'Alimento',
        num(x.cantidad) + ' ' + (a ? a.unidad : 'unidades') + ' · Costo unitario: ' + money(x.costo_unitario) +
        (x.observacion ? ' · ' + x.observacion : ''), x.costo_total);
    }).join('');
    const gastosHtml = gastos.map(x => itemHtml(x.fecha, x.tipo || 'Gasto', x.observacion || '', x.valor)).join('');
    const bajasHtml = bajas.map(x => itemHtml(x.fecha, num(x.cantidad) + ' animales · ' + (x.causa || 'Baja'), x.observacion || '', null)).join('');
    const sacrificiosHtml = sacrificios.map(s => {
      const vinculados = items.filter(x => x.sacrificio_id === s.id);
      const venta = vinculados.length ? ventas.find(v => v.id === vinculados[0].venta_id) : null;
      const ingreso = suma(vinculados, 'subtotal');
      return itemHtml(s.fecha, 'Sacrificio',
        num(s.cantidad_cerdos) + ' animales · ' + num(s.peso_canal_kg) + ' kg canal' +
        (venta ? ' · Venta ' + fdate(venta.fecha) + ' · ' + (venta.tipo_venta || '') : ' · Sin venta asociada') +
        (s.observacion ? ' · ' + s.observacion : ''), venta ? ingreso : null);
    }).join('');
    const clientes = resumen.clientes || [];
    const canal = resumen.canal || {};
    const porCobrar = clientes.reduce((t, c) => t + Number(c.saldo || 0), 0);
    const pct = totalInvertido > 0 ? Math.min(100, Math.round((totalIngresos / totalInvertido) * 100)) : 0;
    const porAnimal = Number(lote.ingresados) > 0 ? totalInvertido / Number(lote.ingresados) : 0;
    const kpi = (t, v, cls, ir) => '<div' + (cls || ir ? ' class="' + (cls || '') + (ir ? ' kpi-link' : '') + '"' : '') + (ir ? ' role="button" tabindex="0" data-ir="' + ir + '" title="Ver el detalle de estas ventas"' : '') + '><span>' + t + '</span><strong>' + v + '</strong>' + (ir ? '<em>Ver detalle ›</em>' : '') + '</div>';
    const barra = (v, total, cls) => '<div class="lote-recup-barra ' + (cls || '') + '"><span style="width:' + (total > 0 ? Math.max(2, Math.round((v / total) * 100)) : 0) + '%"></span></div>';
    const resumenTab =
      (esLoteCerdas ? '<section class="detalle-lote-reproduccion"><div class="detalle-lote-repro-cab"><div><h3>Manejo reproductivo</h3><p>Control de kits de semen, inseminaciones y seguimiento de las seis cerdas.</p></div></div><div id="repro-lote7-detalle"></div></section>' : '') +
      '<div class="detalle-lote-resumen">' +
      kpi('Animales actuales', num(lote.en_lote)) + kpi('Han entrado', num(lote.ingresados)) +
      kpi('Total invertido', money(totalInvertido), 'destacado') + kpi('Vendido', money(totalIngresos), '', 'ventas') +
      kpi('Por cobrar de este lote', money(porCobrar)) + kpi('Costo por animal', money(porAnimal)) + '</div>' +
      '<section class="detalle-lote-seccion"><h3>¿Cuánto se ha recuperado?</h3>' + barra(totalIngresos, totalInvertido) +
      '<p class="detalle-lote-nota">' + (totalInvertido > 0 ? 'Con las ventas hechas hasta hoy se ha recuperado el ' + pct + '% de lo invertido. El lote aún tiene animales o carne por vender, por eso no es una pérdida.' : 'Todavía no hay inversión registrada para este lote.') + '</p></section>' +
      (Number(canal.kilos_canal) > 0 ? '<section class="detalle-lote-seccion"><h3>Carne de los sacrificios</h3><div class="detalle-lote-resumen">' +
        kpi('Kilos de canal', num(canal.kilos_canal) + ' kg') + kpi('Kilos vendidos', num(canal.kilos_vendidos) + ' kg', '', 'ventas') + kpi('Kilos disponibles', num(canal.kilos_disponibles) + ' kg', 'destacado') + '</div></section>' : '');
    const clientesTab = clientes.length
      ? '<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Cliente</th><th class="der">Ventas</th><th class="der">Kilos</th><th class="der">Valor</th><th class="der">Pagado</th><th class="der">Saldo</th></tr></thead><tbody>' +
        clientes.map((c) => '<tr><td data-label="Cliente" class="ancho"><strong>' + esc(c.nombre) + '</strong><span class="obs">Última compra: ' + (fdate(c.ultima_venta) || '') + '</span></td>' +
          '<td data-label="Ventas" class="der">' + num(c.ventas) + '</td><td data-label="Kilos" class="der">' + num(c.kilos) + '</td><td data-label="Valor" class="der">' + money(c.valor) + '</td>' +
          '<td data-label="Pagado" class="der">' + money(c.pagado) + '</td><td data-label="Saldo" class="der' + (Number(c.saldo) > 0 ? ' deuda' : '') + '">' + money(c.saldo) + '</td></tr>').join('') +
        '</tbody></table></div><p class="detalle-lote-nota">Aquí solo aparece la carne que salió de los sacrificios de este lote. Cuando una venta mezcla carne de varios lotes, se reparte según lo que salió de cada uno. Para ver cada venta completa, entra a <a href="#/ventas" data-cerrar>Ventas</a>.</p>'
      : '<p class="detalle-lote-vacio">Todavía no hay ventas de carne de este lote.</p>';
    const ESTADO_V = { pagada: ['Pagó', 'chip-verde'], parcial: ['Abonó, debe', 'chip-ocre'], pendiente: ['Debe todo', 'chip-rojo'] };
    const ventasLote = detalleVentas.filter((v) => partes.some((x) => x.venta_id === v.venta_id)).map((v) => {
      const parte = partes.filter((x) => x.venta_id === v.venta_id);
      const sub = suma(parte, 'subtotal'); const tot = Number(v.total) || 0;
      const f = tot > 0 ? sub / tot : 0;
      return { ...v, kilosLote: suma(parte, 'kilos'), valorLote: sub, pagadoLote: Math.round(Number(v.pagado) * f), saldoLote: Math.round(Number(v.saldo) * f) };
    }).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const sumV = (k) => ventasLote.reduce((t, x) => t + x[k], 0);
    const ventasTab = ventasLote.length
      ? '<div class="detalle-lote-resumen">' + kpi('Kilos vendidos', num(sumV('kilosLote')) + ' kg') + kpi('Valor vendido', money(sumV('valorLote'))) + kpi('Ya pagado', money(sumV('pagadoLote'))) + kpi('Por cobrar', money(sumV('saldoLote')), 'destacado') + '</div>' +
        '<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Cliente</th><th class="der">Kilos</th><th class="der">Valor</th><th class="der">Pagado</th><th class="der">Saldo</th><th>Estado</th></tr></thead><tbody>' +
        ventasLote.map((v) => { const e = ESTADO_V[v.estado] || ESTADO_V.pendiente; const debe = v.saldoLote > 0;
          return '<tr><td data-label="Fecha">' + (fdate(v.fecha) || '') + '</td><td data-label="Cliente" class="ancho"><strong>' + esc(v.cliente) + '</strong><span class="obs">' + (v.tipo_venta === 'contado' ? 'De contado' : 'A crédito') + (debe && v.fecha_cobro ? ' · cobro ' + fdate(v.fecha_cobro) : '') + '</span></td>' +
            '<td data-label="Kilos" class="der">' + num(v.kilosLote) + '</td><td data-label="Valor" class="der">' + money(v.valorLote) + '</td><td data-label="Pagado" class="der">' + money(v.pagadoLote) + '</td>' +
            '<td data-label="Saldo" class="der' + (debe ? ' deuda' : '') + '">' + money(v.saldoLote) + '</td><td data-label="Estado"><span class="chip ' + e[1] + '">' + e[0] + '</span></td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="detalle-lote-nota">Cada fila es una venta con carne de este lote. Si la venta incluyó carne de otros lotes, aquí se muestra solo la parte de este lote. Para ver o registrar pagos, entra a <a href="#/ventas" data-cerrar>Ventas</a>.</p>'
      : '<p class="detalle-lote-vacio">Todavía no hay ventas de carne de este lote.</p>';
    const filaCosto = (t, v, cls) => '<div class="costo-fila"><div><span>' + t + '</span><strong>' + money(v) + '</strong></div>' + barra(v, totalInvertido, cls) + '</div>';
    const costosTab =
      '<div class="detalle-lote-resumen"><div class="destacado"><span>Total invertido registrado</span><strong>' + money(totalInvertido) + '</strong></div></div>' +
      '<section class="detalle-lote-seccion">' + filaCosto('Compra de animales', costoCerdos, 'k-cerdos') + filaCosto('Alimento entregado al lote', costoAlimento, 'k-alim') + filaCosto('Otros gastos del lote', costoGastos, 'k-gasto') + '</section>' +
      '<p class="detalle-lote-nota">Se incluyen únicamente compras de animales, salidas de alimento y gastos registrados para este lote. Las compras generales de bodega no se cargan hasta que el alimento sale hacia el lote.</p>' +
      '<section class="detalle-lote-seccion detalle-lote-cierre"><h3>Pagos e ingresos</h3>' +
      '<div><span>Valor comprado de animales</span><strong>' + money(costoCerdos) + '</strong></div>' +
      '<div><span>Abonos registrados a compras</span><strong>' + money(totalPagado) + '</strong></div>' +
      '<div><span>Pendiente por pagar de animales</span><strong>' + money(Math.max(0, costoCerdos - totalPagado)) + '</strong></div>' +
      '<div><span>Ingresos por ventas asociadas</span><strong>' + money(totalIngresos) + '</strong></div>' +
      '<small>Los abonos se muestran aparte y no se suman de nuevo a la inversión. Los sacrificios sin venta asociada no generan ingresos.</small></section>' +
      (costoCerdos - totalPagado > 0 ? '<p class="acciones-costos"><a class="btn btn-suave" href="#/compras-cerdos" data-cerrar>Registrar un abono a la compra de animales</a><small>En Compra de cerdos, abre la compra de este lote y usa «Registrar abono». Puedes abonar el valor y la fecha que quieras.</small></p>' : '');
    const historialTab =
      section('Compra de animales', comprasHtml, 'No hay compras de animales registradas para este lote.') +
      section('Alimentación entregada', alimentoHtml, 'No hay salidas de alimento registradas para este lote.') +
      section('Otros gastos', gastosHtml, 'No hay otros gastos asociados al lote.') +
      section('Bajas', bajasHtml, 'No hay bajas registradas.') +
      section('Sacrificios y ventas', sacrificiosHtml, 'No hay sacrificios registrados para este lote.');
    const TABS = [['resumen', 'Resumen', resumenTab], ['ventas', 'Ventas', ventasTab], ['clientes', 'Clientes', clientesTab], ['costos', 'Costos', costosTab], ['historial', 'Historial', historialTab]];
    m.setBody(
      '<div class="tabs" role="tablist">' + TABS.map(([k, t], i2) => '<button type="button" role="tab" class="pestana-lote" data-tab="' + k + '" aria-selected="' + (i2 === 0) + '">' + t + '</button>').join('') + '</div>' +
      TABS.map(([k, , h], i2) => '<div class="lote-panel" data-panel="' + k + '"' + (i2 === 0 ? '' : ' hidden') + '>' + h + '</div>').join('')
    );
    const activar = (k) => {
      m.el.querySelectorAll('[data-tab]').forEach((x) => { const on = x.dataset.tab === k; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
      m.el.querySelectorAll('[data-panel]').forEach((pn) => { pn.hidden = pn.dataset.panel !== k; });
      (m.el.querySelector('.modal-cuerpo') || m.el).scrollTop = 0;
    };
    m.el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => activar(b.dataset.tab)));
    m.el.querySelectorAll('[data-ir]').forEach((el) => {
      el.addEventListener('click', () => activar(el.dataset.ir));
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activar(el.dataset.ir); } });
    });
    if (esLoteCerdas) {
      const panel = m.el.querySelector('#repro-lote7-detalle');
      try { await renderCerdasLote7({ root: panel }); }
      catch (e) { panel.innerHTML = '<p class="repro7-vacio">No se pudo cargar el manejo reproductivo: ' + esc(errMsg(e)) + '</p>'; }
    }
  } catch (e) {
    m.setBody('<div class="vacio"><h3>No se pudo cargar el detalle</h3><p>' + esc(errMsg(e)) +
      '</p><button type="button" class="btn btn-suave" data-cerrar>Cerrar</button></div>');
  }
}

