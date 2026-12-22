/* Ventas: por kilo, de contado o a crédito, con abonos. Alimenta la cartera, la ruta de cobro y las cuentas. */
import {
  db, q, money, num, fdate, today, addDays, esc, errMsg, toast, modal, errorHtml, loading,
  bindMoney, readMoney, setMoney, withBusy, showError, getLotes, confirmar, cambiarFechaPago,
} from '../lib.js';
import { rangoRapido, filtroFechasHtml, enRango, descargarCSV } from '../filtros.js';

const ESTADO = {
  pendiente: { txt: 'Sin pago', cls: 'chip-rojo' },
  parcial: { txt: 'Abonada', cls: 'chip-ocre' },
  pagada: { txt: 'Pagada', cls: 'chip-verde' },
};
const METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia' };
const PRESENT = { entero: 'Entero', desprezado: 'Desprezado', canal_entera: 'Canal entera', media_canal: 'Media canal', cortes: 'Cortes' };
const TIPOS_CARNE = ['Costilla', 'Lomo', 'Pancetas', 'Paticas', 'Hueso', 'Cabeza', 'Pulpa', 'Lomito fino', 'Chuleta', 'Cachetes', 'Cuello "espinazo"', 'Tóxico', 'Codillo', 'Pernil'];

const radiosMetodo = (name = 'metodo') => `
  <fieldset class="segmento campo"><legend>Método de pago</legend>
    <div class="opciones">
      <label><input type="radio" name="${name}" value="efectivo" checked><span>Efectivo</span></label>
      <label><input type="radio" name="${name}" value="transferencia"><span>Transferencia</span></label>
    </div></fieldset>`;

const atajosFecha = (idCampo) => `<div class="atajos" data-atajos="${idCampo}" role="group" aria-label="Fechas rápidas">
  ${[['Hoy', 0], ['En 8 días', 8], ['En 15 días', 15], ['En 30 días', 30]]
    .map(([t, d]) => `<button type="button" class="btn btn-suave btn-chico" data-dias="${d}">${t}</button>`).join('')}</div>`;
function enlazarAtajos(el) {
  el.querySelectorAll('[data-atajos]').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dias]');
    if (!b) return;
    el.querySelector(`#${g.dataset.atajos}`).value = addDays(today(), Number(b.dataset.dias));
  }));
}

export async function render({ root }) {
  const st = { ventas: [], buscar: '', estado: '', mes: '', lote: '', desde: '', hasta: '', lotesVenta: {}, lotes: [] };
  let carga = 0;

  root.innerHTML = `
    <header class="page-head">
      <div>
        <h1 tabindex="-1">Ventas</h1>
        <p class="sub">Todas las ventas son por kilo. Si queda saldo, la venta pasa sola a la Ruta de cobro en la fecha pactada.</p>
      </div>
      <button type="button" class="btn btn-primario" id="btn-nueva">Nueva venta</button>
    </header>
    <div id="panel"></div>`;
  const panel = root.querySelector('#panel');
  root.querySelector('#btn-nueva').addEventListener('click', () => abrirVenta());

  panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-reintentar]')) { cargar(); return; }
    const fila = e.target.closest('tr[data-id]');
    if (fila) verVenta(fila.dataset.id);
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'f-buscar') { st.buscar = e.target.value; pintarLista(); }
  });
  panel.addEventListener('change', (e) => {
    if (e.target.id === 'f-estado') { st.estado = e.target.value; pintarLista(); }
    if (e.target.id === 'f-lote') { st.lote = e.target.value; pintarLista(); }
    if (e.target.id === 'f-mes') { st.mes = e.target.value; if (st.mes) { st.desde = ''; st.hasta = ''; } pintar(); }
    if (e.target.id === 'f-desde' || e.target.id === 'f-hasta') { st.desde = panel.querySelector('#f-desde').value; st.hasta = panel.querySelector('#f-hasta').value; st.mes = ''; pintar(); }
  });
  panel.addEventListener('click', (e) => {
    const r = e.target.closest('[data-rapido]');
    if (r) { Object.assign(st, rangoRapido(r.dataset.rapido), { mes: '' }); pintar(); return; }
    if (e.target.closest('[data-limpiar]')) { Object.assign(st, { buscar: '', estado: '', mes: '', lote: '', desde: '', hasta: '' }); pintar(); return; }
    if (e.target.closest('[data-excel]')) exportar();
  });

  async function cargar() {
    const mi = ++carga;
    panel.innerHTML = loading();
    try {
      const [filas, vl, lotes] = await Promise.all([
        q(db.from('v_ventas_detalle').select('*').eq('origen', 'normal').order('fecha', { ascending: false }).order('venta_id')),
        q(db.from('v_venta_lote').select('venta_id,lote_id')).catch(() => []),
        getLotes().catch(() => []),
      ]);
      if (mi !== carga) return;
      st.lotes = lotes; st.lotesVenta = {};
      vl.forEach((r) => { (st.lotesVenta[r.venta_id] ||= []).push(String(r.lote_id)); });
      st.ventas = filas;
      pintar();
    } catch (e) { if (mi === carga) panel.innerHTML = errorHtml(e); }
  }

  function pintar() {
    if (!st.ventas.length) {
      panel.innerHTML = `<div class="vacio"><h2>Aún no hay ventas</h2>
        <p>Registra la primera venta: elige el cliente, los kilos y el precio por kilo. Puede ser de contado o a crédito.</p></div>`;
      return;
    }
    const meses = [...new Set(st.ventas.map((v) => String(v.fecha).slice(0, 7)))].sort().reverse();
    const mesTxt = (ym) => { const [y, m] = ym.split('-'); return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }); };
    panel.innerHTML = `
      <div class="filtros">
        <div class="campo"><label for="f-buscar">Cliente</label><input id="f-buscar" type="search" placeholder="Buscar por nombre" value="${esc(st.buscar)}" autocomplete="off"></div>
        <div class="campo"><label for="f-estado">Estado</label>
          <select id="f-estado"><option value="">Todas</option>
            <option value="pendiente"${st.estado === 'pendiente' ? ' selected' : ''}>Sin pago</option>
            <option value="parcial"${st.estado === 'parcial' ? ' selected' : ''}>Abonadas</option>
            <option value="debe"${st.estado === 'debe' ? ' selected' : ''}>Con saldo (sin pago o abonadas)</option>
            <option value="pagada"${st.estado === 'pagada' ? ' selected' : ''}>Pagadas</option></select></div>
        <div class="campo"><label for="f-mes">Mes</label>
          <select id="f-mes"><option value="">Todo el tiempo</option>${meses.map((ym) => `<option value="${ym}"${st.mes === ym ? ' selected' : ''}>${esc(mesTxt(ym))}</option>`).join('')}</select></div>
        <div class="campo"><label for="f-lote">Lote</label>
          <select id="f-lote"><option value="">Todos</option>${st.lotes.map((l) => `<option value="${l.id}"${st.lote === String(l.id) ? ' selected' : ''}>${esc(l.nombre)}</option>`).join('')}<option value="canal"${st.lote === 'canal' ? ' selected' : ''}>Compras en canal (sin lote)</option></select></div>
        ${filtroFechasHtml(st)}
        <div class="acciones-filtro"><button type="button" class="btn btn-suave btn-chico" data-limpiar>Limpiar filtros</button>
          <button type="button" class="btn btn-suave btn-chico" data-excel>Descargar Excel</button></div>
      </div>
      <div id="lista"></div>`;
    pintarLista();
  }

  const nombresLote = (id) => [...new Set(st.lotesVenta[id] || [])].map((x) => (st.lotes.find((l) => String(l.id) === x) || {}).nombre || `Lote ${x}`).join(', ');
  function filtradas() {
    const b = st.buscar.trim().toLowerCase();
    return st.ventas.filter((v) => (!b || v.cliente.toLowerCase().includes(b))
      && (!st.estado || (st.estado === 'debe' ? Number(v.saldo) > 0 : v.estado === st.estado))
      && (!st.mes || String(v.fecha).startsWith(st.mes)) && enRango(v.fecha, st)
      && (!st.lote || (st.lote === 'canal' ? !(st.lotesVenta[v.venta_id] || []).length : (st.lotesVenta[v.venta_id] || []).includes(st.lote))));
  }
  function exportar() {
    const f = filtradas();
    if (!f.length) { toast('No hay ventas con esos filtros para descargar', 'mal'); return; }
    descargarCSV('ventas', [
      { t: 'Fecha', v: (v) => v.fecha }, { t: 'Cliente', v: (v) => v.cliente },
      { t: 'Tipo', v: (v) => (v.tipo_venta === 'contado' ? 'De contado' : 'A crédito') },
      { t: 'Lote', v: (v) => nombresLote(v.venta_id) },
      { t: 'Kilos', v: (v) => Number(v.kilos) }, { t: 'Total', v: (v) => Number(v.total) },
      { t: 'Pagado', v: (v) => Number(v.pagado) }, { t: 'Saldo', v: (v) => Number(v.saldo) },
      { t: 'Estado', v: (v) => (ESTADO[v.estado] || ESTADO.pendiente).txt },
    ], f);
  }

  function pintarLista() {
    const cont = panel.querySelector('#lista');
    if (!cont) return;
    const b = st.buscar.trim().toLowerCase();
    const f = filtradas();
    if (!f.length) { cont.innerHTML = '<div class="vacio"><p>No hay ventas con esos filtros.</p></div>'; return; }
    const suma = (k) => f.reduce((a, v) => a + Number(v[k]), 0);
    cont.innerHTML = `
      <div class="tiles">
        <div class="tile"><strong>${money(suma('total'))}</strong><span>Vendido · ${num(suma('kilos'))} kg</span></div>
        <div class="tile"><strong class="ok">${money(suma('pagado'))}</strong><span>Cobrado</span></div>
        <div class="tile"><strong class="${suma('saldo') > 0 ? 'deuda' : ''}">${money(suma('saldo'))}</strong><span>Por cobrar</span></div>
      </div>
      <div class="tabla-wrap"><table class="tabla ancha">
        <thead><tr><th>Fecha</th><th>Cliente</th><th class="der">Kilos</th><th class="der">Total</th><th class="der">Pagado</th><th class="der">Saldo</th><th>Estado</th></tr></thead>
        <tbody>${f.map((v) => {
          const e = ESTADO[v.estado] || ESTADO.pendiente;
          return `<tr data-id="${esc(v.venta_id)}" class="fila-click" tabindex="0">
            <td data-label="Fecha">${fdate(v.fecha)}</td>
            <td data-label="Cliente" class="ancho"><strong>${esc(v.cliente)}</strong>
              <span class="obs">${v.tipo_venta === 'contado' ? 'De contado' : 'A crédito'}${nombresLote(v.venta_id) ? ` · ${esc(nombresLote(v.venta_id))}` : ''}${Number(v.saldo) > 0 && v.fecha_cobro ? ` · cobro ${fdate(v.fecha_cobro)}` : ''}</span></td>
            <td data-label="Kilos" class="der">${num(v.kilos)}</td>
            <td data-label="Total" class="der">${money(v.total)}</td>
            <td data-label="Pagado" class="der">${money(v.pagado)}</td>
            <td data-label="Saldo" class="der ${Number(v.saldo) > 0 ? 'deuda' : ''}">${money(v.saldo)}</td>
            <td data-label="Estado"><span class="chip ${e.cls}">${e.txt}</span></td>
          </tr>`;
        }).join('')}</tbody></table></div>`;
    cont.querySelectorAll('tr.fila-click').forEach((tr) => tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') verVenta(tr.dataset.id); }));
  }

  /* ---------- Detalle ---------- */
  async function verVenta(id) {
    const m = modal({ title: 'Venta', html: loading(), wide: true });
    const refrescar = async () => {
      try {
        const [v, items, pagos] = await Promise.all([
          q(db.from('v_ventas_detalle').select('*').eq('venta_id', id).single()),
          q(db.from('venta_items').select('*').eq('venta_id', id).order('id')),
          q(db.from('pagos_venta').select('*').eq('venta_id', id).order('fecha').order('created_at')),
        ]);
        const ids = [...new Set(items.map((i) => i.sacrificio_id).filter(Boolean))];
        const idsCanal = [...new Set(items.map((i) => i.canal_id).filter(Boolean))];
        const [sacs, canales] = await Promise.all([
          ids.length ? q(db.from('sacrificios').select('id,fecha,lote_id').in('id', ids)) : [],
          idsCanal.length ? q(db.from('canales_canal').select('id,compra_id').in('id', idsCanal)) : [],
        ]);
        const comprasIds = [...new Set(canales.map((c) => c.compra_id))];
        const comprasCanal = comprasIds.length ? await q(db.from('compras_canal').select('id,fecha,proveedor').in('id', comprasIds)) : [];
        items.forEach((i) => {
          i.sacrificios = sacs.find((x) => x.id === i.sacrificio_id);
          i.canales = canales.find((x) => x.id === i.canal_id);
          i.compraCanal = comprasCanal.find((x) => x.id === i.canales?.compra_id);
        });
        const lotes = await getLotes();
        const nombreLote = (lid) => (lotes.find((l) => l.id === lid) || {}).nombre || `Lote ${lid}`;
        const e = ESTADO[v.estado] || ESTADO.pendiente;
        const pct = Number(v.total) > 0 ? Math.min(100, Math.round((Number(v.pagado) / Number(v.total)) * 100)) : 100;
        m.setBody(`
          <div class="detalle-venta">
            <div class="det-cab"><div>
              <h3>${esc(v.cliente)}</h3>
              <p class="sub">${fdate(v.fecha)} · ${v.tipo_venta === 'contado' ? 'De contado' : 'A crédito'}</p></div>
              <span class="chip ${e.cls}">${e.txt}</span></div>
            <div class="tiles">
              <div class="tile"><strong>${money(v.total)}</strong><span>Total · ${num(v.kilos)} kg</span></div>
              <div class="tile"><strong class="ok">${money(v.pagado)}</strong><span>Pagado</span></div>
              <div class="tile"><strong class="${Number(v.saldo) > 0 ? 'deuda' : ''}">${money(v.saldo)}</strong><span>Saldo</span></div>
            </div>
            <div class="progreso" aria-hidden="true"><div class="barra"><i style="width:${pct}%"></i></div></div>
            ${Number(v.saldo) > 0 ? `<p class="ayuda">Cobro pactado: <strong>${v.fecha_cobro ? fdate(v.fecha_cobro) : 'sin fecha'}</strong>${v.dias_para_cobro != null && v.dias_para_cobro < 0 ? ` · <span class="deuda">atrasada ${-v.dias_para_cobro} días</span>` : ''}</p>` : ''}
            ${v.observacion ? `<p class="ayuda">${esc(v.observacion)}</p>` : ''}
            <h4>Lo que se vendió</h4>
            <div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Tipo de carne</th><th>Origen</th><th>Presentación</th><th class="der">Cerdos</th><th class="der">Kilos</th><th class="der">Precio/kg</th><th class="der">Subtotal</th></tr></thead>
              <tbody>${items.map((i) => `<tr>
                <td data-label="Tipo de carne">${esc(i.tipo_corte || 'Sin clasificar')}</td>
                <td data-label="Origen">${i.canal_id ? ('Compra en canal · ' + esc(i.compraCanal?.proveedor || 'Proveedor') + ' · ' + fdate(i.compraCanal?.fecha)) : (esc(nombreLote(i.sacrificios?.lote_id)) + ' · sacrificio ' + fdate(i.sacrificios?.fecha))}</td>
                <td data-label="Presentación">${PRESENT[i.presentacion]}</td>
                <td data-label="Cerdos" class="der">${i.cantidad_cerdos ?? '—'}</td>
                <td data-label="Kilos" class="der">${num(i.kilos)}</td>
                <td data-label="Precio/kg" class="der">${money(i.precio_kilo)}</td>
                <td data-label="Subtotal" class="der">${money(i.subtotal)}</td></tr>`).join('')}</tbody></table></div>
            <h4>Pagos recibidos</h4>
            ${pagos.length ? `<div class="tabla-wrap"><table class="tabla ancha"><thead><tr><th>Fecha</th><th>Método</th><th class="der">Valor</th><th></th></tr></thead>
              <tbody>${pagos.map((p) => `<tr>
                <td data-label="Fecha">${fdate(p.fecha)}</td>
                <td data-label="Método">${esc(METODO[p.metodo] || p.metodo)}${p.cobro_id ? ' <span class="chip chip-neutro">Ruta de cobro</span>' : ''}</td>
                <td data-label="Valor" class="der">${money(p.monto)}</td>
                <td class="acc"><button type="button" class="btn-texto" data-fecha-pago="${esc(p.id)}" data-fecha="${esc(p.fecha)}">Cambiar fecha</button> <button type="button" class="btn-texto peligro" data-pago="${esc(p.id)}" data-monto="${esc(p.monto)}">Anular pago</button></td></tr>`).join('')}</tbody></table></div>`
              : '<p class="ayuda">Todavía no hay pagos.</p>'}
            <div class="acciones-form separado">
              ${Number(v.saldo) > 0 ? '<button type="button" class="btn btn-primario" data-d="pagar">Registrar pago</button>' : ''}
              <button type="button" class="btn btn-suave" data-d="editar">Editar venta</button>
              <button type="button" class="btn-texto peligro" data-d="borrar">Eliminar venta</button>
            </div>
          </div>`);
        enlazar(v);
      } catch (e) { m.setBody(errorHtml(e)); }
    };
    const enlazar = (v) => {
      m.el.querySelector('[data-d=pagar]')?.addEventListener('click', () => abrirPago(v, refrescar));
      m.el.querySelector('[data-d=editar]')?.addEventListener('click', () => abrirVenta(v, async () => { await refrescar(); await cargar(); }));
      m.el.querySelector('[data-d=borrar]')?.addEventListener('click', async () => {
        const ok = await confirmar({ titulo: 'Eliminar venta', texto: `Se borra la venta de <strong>${esc(v.cliente)}</strong> por <strong>${money(v.total)}</strong> y los kilos vuelven a estar disponibles. Esto no se puede deshacer.`, boton: 'Eliminar' });
        if (!ok) return;
        try { await q(db.rpc('eliminar_venta', { p_venta_id: v.venta_id })); m.close(); toast('Venta eliminada'); await cargar(); }
        catch (ex) { toast(errMsg(ex), 'mal'); }
      });
      m.el.querySelectorAll('[data-fecha-pago]').forEach((b) => b.addEventListener('click', () => cambiarFechaPago(b.dataset.fechaPago, b.dataset.fecha, async () => { await refrescar(); await cargar(); })));
      m.el.querySelectorAll('[data-pago]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await confirmar({ titulo: 'Anular pago', texto: `Se anula el pago de <strong>${money(b.dataset.monto)}</strong> y ese valor vuelve a quedar como saldo.`, boton: 'Anular pago' });
        if (!ok) return;
        try { await q(db.rpc('anular_cobro', { p_pago_id: b.dataset.pago })); toast('Pago anulado'); await refrescar(); await cargar(); }
        catch (ex) { toast(errMsg(ex), 'mal'); }
      }));
    };
    await refrescar();
  }

  /* ---------- Registrar pago ---------- */
  function abrirPago(v, alTerminar) {
    const m = modal({
      title: `Pago de ${v.cliente}`,
      html: `<form id="f-pago" novalidate>
        <p class="ayuda">Saldo de esta venta: <strong>${money(v.saldo)}</strong></p>
        <div class="rejilla">
          <div class="campo"><label for="p-monto">Valor recibido</label><input id="p-monto" type="text" inputmode="numeric" autocomplete="off" placeholder="$ 0" required></div>
          <div class="campo"><label for="p-fecha">Fecha</label><input id="p-fecha" type="date" value="${today()}"></div>
        </div>
        <button type="button" class="btn btn-suave btn-chico" id="p-todo">Pagó todo el saldo</button>
        ${radiosMetodo()}
        <p class="error" id="p-error" role="alert" hidden></p>
        <div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button>
          <button type="submit" class="btn btn-primario">Guardar pago</button></div></form>`,
    });
    const f = m.el.querySelector('#f-pago');
    const campo = f.querySelector('#p-monto');
    bindMoney(campo);
    f.querySelector('#p-todo').addEventListener('click', () => setMoney(campo, Number(v.saldo)));
    const err = f.querySelector('#p-error');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const monto = readMoney(campo);
      if (monto <= 0) return showError(err, 'Escribe el valor recibido.');
      if (monto > Number(v.saldo)) return showError(err, `El pago no puede ser mayor que el saldo (${money(v.saldo)}).`);
      await withBusy(f.querySelector('[type=submit]'), async () => {
        try {
          await q(db.rpc('registrar_pago_venta', {
            p_venta_id: v.venta_id, p_monto: monto,
            p_metodo: f.querySelector('input[name=metodo]:checked').value, p_fecha: f.querySelector('#p-fecha').value || today(),
          }));
          m.close(); toast('Pago guardado'); await alTerminar(); await cargar();
        } catch (ex) { showError(err, errMsg(ex)); }
      });
    });
  }

  /* ---------- Crear / editar venta ---------- */
  async function abrirVenta(venta, alTerminar) {
    const edita = !!venta;
    const m = modal({ title: edita ? 'Editar venta' : 'Nueva venta', html: loading(), wide: true });
    let clientes; let canal; let canalComprado; let comprasCanalTipo = {}; let cartera; let itemsPrev = []; let pagosPrev = [];
    try {
      // Todo en una sola tanda (antes eran 3 pasos encadenados): menos esperas al abrir el formulario
      const tiposP = q(db.from('compras_canal').select('id,tipo_producto')).then((r) => ({ r }), (e) => ({ e }));
      const previoP = edita
        ? Promise.all([
          q(db.from('venta_items').select('*').eq('venta_id', venta.venta_id).order('id')),
          q(db.from('pagos_venta').select('metodo').eq('venta_id', venta.venta_id)),
        ])
        : Promise.resolve([[], []]);
      let tiposRes; let previo;
      [clientes, canal, canalComprado, cartera, tiposRes, previo] = await Promise.all([
        q(db.from('clientes').select('id,nombre,telefono').eq('activo', true).order('nombre')),
        q(db.from('v_canal_disponible').select('*').order('fecha', { ascending: false })),
        q(db.from('v_canal_comercial_disponible').select('*').order('fecha', { ascending: false })),
        q(db.from('v_cartera_clientes').select('cliente_id,saldo_total,dias_deuda_mas_antigua')),
        tiposP,
        previoP,
      ]);
      [itemsPrev, pagosPrev] = previo;
      const comprasIds = [...new Set(canalComprado.map((c) => c.compra_id).filter(Boolean))];
      if (comprasIds.length) {
        if (tiposRes.e) {
          const e = tiposRes.e;
          // La columna llega con la migración de clasificación de compras en canal.
          // Si aún no existe, Ventas debe seguir abriendo y usar la presentación histórica.
          const faltaTipoProducto = ['42703', 'PGRST204'].includes(e?.code)
            || (/tipo_producto/i.test(e?.message || '') && /(column|schema cache|does not exist|no existe)/i.test(e?.message || ''));
          if (!faltaTipoProducto) throw e;
          console.warn('Compras en canal aún no tienen tipo_producto; se conserva la presentación histórica hasta aplicar su migración.');
        } else {
          comprasCanalTipo = Object.fromEntries(tiposRes.r.filter((c) => comprasIds.includes(c.id)).map((c) => [c.id, c.tipo_producto]));
        }
      }
    } catch (e) { m.setBody(errorHtml(e)); return; }
    const lotes = await getLotes();
    const nombreLote = (id) => (lotes.find((l) => l.id === id) || {}).nombre || `Lote ${id}`;
    // en edición, los kilos de esta misma venta cuentan como disponibles
    const propios = {};
    itemsPrev.forEach((i) => {
      const key = i.canal_id ? 'c:' + i.canal_id : 's:' + i.sacrificio_id;
      propios[key] = (propios[key] || 0) + Number(i.kilos);
    });
    const opciones = [
      ...canal.map((c) => ({ ...c, tipo_origen: 'sacrificio', key: 's:' + c.sacrificio_id, origen_id: c.sacrificio_id,
        disp: Number(c.kilos_disponibles) + (propios['s:' + c.sacrificio_id] || 0),
        etiqueta: nombreLote(c.lote_id) + ' · sacrificio ' + fdate(c.fecha) })),
      ...canalComprado.map((c) => ({ ...c, tipo_origen: 'compra_canal', key: 'c:' + c.canal_id, origen_id: c.canal_id,
        presentacion: comprasCanalTipo[c.compra_id] || null,
        disp: Number(c.kilos_disponibles) + (propios['c:' + c.canal_id] || 0),
        etiqueta: 'Compra en canal · ' + c.proveedor + ' · ' + fdate(c.fecha) })),
    ].filter((c) => c.disp > 0);
    if (!opciones.length) {
      m.setBody(`<div class="vacio"><h2>No hay carne disponible para vender</h2>
        <p>Registra un sacrificio propio o una compra de carne en canal para ingresar mercancía al inventario.</p>
        <div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Entendido</button></div></div>`);
      return;
    }
    const optOrigen = (sel) => opciones.map((c) => {
      const grupo = c.tipo_origen === 'compra_canal'
        ? opciones.filter((o) => o.tipo_origen === 'compra_canal' && String(o.proveedor || '').trim().toLocaleLowerCase() === String(c.proveedor || '').trim().toLocaleLowerCase())
        : opciones.filter((o) => o.tipo_origen === 'sacrificio' && String(o.lote_id) === String(c.lote_id));
      const totalGrupo = grupo.reduce((a, o) => a + Number(o.disp), 0);
      const nombreGrupo = c.tipo_origen === 'compra_canal' ? 'total del proveedor' : 'total del lote';
      return `<option value="${esc(c.key)}"${c.key === sel ? ' selected' : ''}>${esc(c.etiqueta)} · este registro ${num(c.disp)} kg · ${nombreGrupo} ${num(totalGrupo)} kg</option>`;
    }).join('');

    const metodoPrev = pagosPrev[0]?.metodo || 'efectivo';
    m.setBody(`<form id="f-venta" novalidate>
      <div class="rejilla">
        <div class="campo"><label for="v-cliente">Cliente</label>
          <select id="v-cliente"><option value="">Elige un cliente…</option>
            ${clientes.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}
            ${edita ? '' : '<option value="__nuevo__">＋ Cliente nuevo…</option>'}</select></div>
        <div class="campo"><label for="v-fecha">Fecha de la venta</label><input id="v-fecha" type="date" value="${esc(edita ? venta.fecha : today())}"></div>
      </div>
      <div id="v-nuevo" class="rejilla" hidden>
        <div class="campo"><label for="vn-nombre">Nombre del cliente nuevo</label><input id="vn-nombre" type="text" autocomplete="off"></div>
        <div class="campo"><label for="vn-tel">Teléfono (opcional)</label><input id="vn-tel" type="tel" inputmode="tel" autocomplete="off"></div>
      </div>
      <p class="aviso-cartera" id="v-aviso" hidden></p>
      <fieldset class="segmento campo"><legend>Forma de pago</legend>
        <div class="opciones">
          <label><input type="radio" name="v-tipo" value="contado"${edita && venta.tipo_venta === 'credito' ? '' : ' checked'}${edita ? ' disabled' : ''}><span>De contado</span></label>
          <label><input type="radio" name="v-tipo" value="credito"${edita && venta.tipo_venta === 'credito' ? ' checked' : ''}${edita ? ' disabled' : ''}><span>A crédito</span></label>
        </div></fieldset>

      <h3 class="sub-titulo">Qué se vende</h3>
      <div id="v-items"></div>
      <button type="button" class="btn btn-suave btn-chico" id="v-mas">＋ Agregar otro corte</button>
      <p class="total-linea">Total de la venta <strong id="v-total">$ 0</strong></p>
      <div class="tiles" id="v-cartera-preview" hidden>
        <div class="tile"><strong id="v-deuda-anterior">$ 0</strong><span>Deuda anterior del cliente</span></div>
        <div class="tile"><strong id="v-nueva-deuda">$ 0</strong><span>Saldo de esta venta</span></div>
        <div class="tile"><strong id="v-deuda-acumulada">$ 0</strong><span>Deuda total después de esta venta</span></div>
      </div>

      <div id="v-bloque-contado">${radiosMetodo('v-metodo')}</div>
      <div id="v-bloque-credito" hidden>
        <div class="rejilla">
          <div class="campo"><label for="v-abono">Abono al vender (opcional)</label><input id="v-abono" type="text" inputmode="numeric" autocomplete="off" placeholder="$ 0"${edita ? ' disabled' : ''}></div>
          <div class="campo"><label for="v-cobro">Fecha pactada de cobro del saldo</label><input id="v-cobro" type="date" value="${esc(edita && venta.fecha_cobro ? venta.fecha_cobro : '')}"></div>
        </div>
        ${atajosFecha('v-cobro')}
        <div id="v-metodo-abono">${edita ? '' : `<div class="campo"><label for="v-fecha-abono">Fecha del abono</label><input id="v-fecha-abono" type="date" value="${today()}"></div>${radiosMetodo('v-metodo2')}`}</div>
        <p class="ayuda" id="v-saldo-txt"></p>
      </div>
      <div class="campo"><label for="v-obs">Observación (opcional)</label><textarea id="v-obs" rows="2">${esc(edita ? venta.observacion || '' : '')}</textarea></div>
      <p class="error" id="v-error" role="alert" hidden></p>
      <div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">${edita ? 'Guardar cambios' : 'Guardar venta'}</button></div>
    </form>`);

    const f = m.el.querySelector('#f-venta');
    const $ = (s) => f.querySelector(s);
    const err = $('#v-error');
    enlazarAtajos(f);
    bindMoney($('#v-abono'));
    if (edita) { $('#v-cliente').value = venta.cliente_id; }

    /* ítems */
    const itemsEl = $('#v-items');
    let n = 0;
    const filaItem = (it) => {
      const id = ++n;
      const sel = it ? (it.canal_id ? 'c:' + it.canal_id : 's:' + it.sacrificio_id) : opciones[0].key;
      const origenInicial = opciones.find((o) => o.key === sel) || opciones[0];
      const presentacionInicial = origenInicial.tipo_origen === 'compra_canal'
        ? (origenInicial.presentacion || it?.presentacion || 'desprezado') : (it?.presentacion || 'desprezado');
      const esCompraCanal = origenInicial.tipo_origen === 'compra_canal';
      const div = document.createElement('div');
      div.className = 'item-venta';
      div.dataset.existente = it ? '1' : '0';
      div.innerHTML = `
        <div class="rejilla">
          <div class="campo"><label for="i-tipo-${id}">Tipo de carne</label><select id="i-tipo-${id}" data-k="tipo_corte"><option value="">Elige el tipo de carne…</option>${TIPOS_CARNE.map((tipo) => `<option value="${esc(tipo)}"${it?.tipo_corte === tipo ? ' selected' : ''}>${esc(tipo)}</option>`).join('')}</select></div>
          <div class="campo"><label for="i-sac-${id}">Origen de la carne</label><select id="i-sac-${id}" data-k="origen">${optOrigen(sel)}</select></div>
          <div class="campo"><label for="i-pre-${id}">Presentación</label>
            <select id="i-pre-${id}" data-k="pre">${esCompraCanal
              ? `<option value="${esc(presentacionInicial)}" selected>${esc(PRESENT[presentacionInicial] || 'Sin clasificar')}</option>`
              : `<option value="desprezado"${presentacionInicial === 'desprezado' ? ' selected' : ''}>Desprezado</option><option value="entero"${presentacionInicial === 'entero' ? ' selected' : ''}>Entero</option>`}</select></div>
          <div class="campo" data-c="cerdos" hidden><label for="i-cer-${id}">Cerdos</label><input id="i-cer-${id}" data-k="cer" type="number" min="1" step="1" inputmode="numeric" value="${esc(it?.cantidad_cerdos ?? '')}"></div>
          <div class="campo"><label for="i-valor-${id}">Valor que pagará el cliente</label><input id="i-valor-${id}" data-k="valor" type="text" inputmode="numeric" autocomplete="off" placeholder="$ 0"></div>
          <div class="campo"><label for="i-pre2-${id}">Precio por kilo</label><input id="i-pre2-${id}" data-k="precio" type="text" inputmode="numeric" autocomplete="off" placeholder="$ 0"></div>
          <div class="campo"><label for="i-kg-${id}">Kilos calculados</label><input id="i-kg-${id}" data-k="kg" type="text" value="0" readonly aria-readonly="true"></div>
        </div>
        <div class="item-pie"><span class="item-sub" data-k="sub">$ 0</span>
          <button type="button" class="btn-texto peligro" data-k="quitar">Quitar</button></div>`;
      itemsEl.appendChild(div);
      bindMoney(div.querySelector('[data-k=valor]'));
      bindMoney(div.querySelector('[data-k=precio]'));
      if (it) {
        setMoney(div.querySelector('[data-k=precio]'), Number(it.precio_kilo));
        setMoney(div.querySelector('[data-k=valor]'), Math.round(Number(it.kilos) * Number(it.precio_kilo)));
      }
      div.querySelector('[data-k=quitar]').addEventListener('click', () => { if (itemsEl.children.length > 1) { div.remove(); recalc(); } else toast('La venta necesita al menos un corte', 'mal'); });
      div.addEventListener('input', recalc);
      div.addEventListener('change', (e) => {
        if (e.target.matches('[data-k=origen]')) {
          const origen = opciones.find((o) => o.key === e.target.value) || opciones[0];
          const campo = div.querySelector('[data-k=pre]');
          if (origen.tipo_origen === 'compra_canal') {
            const valor = origen.presentacion || 'desprezado';
            campo.innerHTML = `<option value="${esc(valor)}" selected>${esc(PRESENT[valor] || 'Sin clasificar')}</option>`;
          } else {
            campo.innerHTML = `<option value="desprezado">Desprezado</option><option value="entero">Entero</option>`;
            campo.value = 'desprezado';
          }
        }
        recalc();
      });
      recalc();
    };
    const leerItems = () => [...itemsEl.children].map((d) => {
      const g = (k) => d.querySelector(`[data-k=${k}]`);
      const origen = opciones.find((o) => o.key === g('origen').value) || opciones[0];
      const pre = origen.tipo_origen === 'compra_canal'
        ? (origen.presentacion || g('pre').value || 'desprezado') : g('pre').value;
      return { sacrificio_id: origen.tipo_origen === 'sacrificio' ? origen.sacrificio_id : null,
        canal_id: origen.tipo_origen === 'compra_canal' ? origen.canal_id : null,
        _origenKey: origen.key, tipo_corte: g('tipo_corte').value || null, presentacion: pre,
        cantidad_cerdos: pre === 'entero' ? Number(g('cer').value || 0) : null,
        valor_pagar: readMoney(g('valor')), precio_kilo: readMoney(g('precio')),
        kilos: readMoney(g('precio')) > 0 ? readMoney(g('valor')) / readMoney(g('precio')) : 0, _d: d };
    });
    function recalc() {
      let total = 0;
      leerItems().forEach((it) => {
        const sub = it.valor_pagar;
        const origen = opciones.find((o) => o.key === it._origenKey);
        it._d.querySelector('[data-k=kg]').value = it.precio_kilo > 0 ? num(it.kilos) : '0';
        const soloKilos = origen?.tipo_origen === 'compra_canal';
        const presentacion = it._d.querySelector('[data-k=pre]');
        presentacion.disabled = soloKilos;
        it._d.querySelector('[data-c=cerdos]').hidden = soloKilos || it.presentacion !== 'entero';
        it._d.querySelector('[data-k=sub]').textContent = money(sub);
        total += sub;
      });
      $('#v-total').textContent = money(total);
      const tipo = f.querySelector('input[name=v-tipo]:checked').value;
      const clienteActual = $('#v-cliente').value;
      const carteraActual = cartera.find((x) => x.cliente_id === clienteActual);
      const saldoVentaEditada = edita && clienteActual === venta.cliente_id ? Number(venta.saldo || 0) : 0;
      const deudaAnterior = Math.max(0, Number(carteraActual?.saldo_total || 0) - saldoVentaEditada);
      const abonoActual = tipo === 'credito' ? readMoney($('#v-abono')) : 0;
      const pagadoVentaEditada = edita ? Number(venta.pagado || 0) : abonoActual;
      const saldoNuevaVenta = tipo === 'credito' ? Math.max(0, total - pagadoVentaEditada) : 0;
      $('#v-cartera-preview').hidden = !clienteActual || clienteActual === '__nuevo__';
      $('#v-deuda-anterior').textContent = money(deudaAnterior);
      $('#v-nueva-deuda').textContent = money(saldoNuevaVenta);
      $('#v-deuda-acumulada').textContent = money(deudaAnterior + saldoNuevaVenta);
      $('#v-bloque-contado').hidden = tipo !== 'contado';
      $('#v-bloque-credito').hidden = tipo !== 'credito';
      if (tipo === 'credito') {
        const abono = readMoney($('#v-abono'));
        $('#v-saldo-txt').innerHTML = `Quedará debiendo <strong>${money(Math.max(0, total - abono))}</strong>.`;
        $('#v-metodo-abono').hidden = abono <= 0;
      }
    }
    (edita && itemsPrev.length ? itemsPrev : [null]).forEach(filaItem);
    $('#v-mas').addEventListener('click', () => filaItem());
    f.querySelectorAll('input[name=v-tipo]').forEach((r) => r.addEventListener('change', recalc));
    $('#v-abono').addEventListener('input', recalc);
    const fAb = $('#v-fecha-abono');
    if (fAb) {
      fAb.addEventListener('input', () => { fAb.dataset.manual = '1'; });
      $('#v-fecha').addEventListener('input', () => { if (!fAb.dataset.manual) fAb.value = $('#v-fecha').value; });
    }
    if (edita) f.querySelector(`input[name=v-metodo][value=${metodoPrev}]`)?.click();

    /* cliente nuevo y aviso de cartera */
    const aviso = () => {
      const val = $('#v-cliente').value;
      $('#v-nuevo').hidden = val !== '__nuevo__';
      const c = cartera.find((x) => x.cliente_id === val);
      const el = $('#v-aviso');
      if (c && Number(c.saldo_total) > 0) {
        el.hidden = false;
        el.innerHTML = `Ojo: este cliente ya debe <strong>${money(c.saldo_total)}</strong>${c.dias_deuda_mas_antigua != null ? ` desde hace ${c.dias_deuda_mas_antigua} días` : ''}. Puedes venderle igual.`;
      } else el.hidden = true;
      recalc();
    };
    $('#v-cliente').addEventListener('change', aviso);
    aviso();

    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const tipo = f.querySelector('input[name=v-tipo]:checked').value;
      let clienteId = $('#v-cliente').value;
      if (!clienteId) return showError(err, 'Elige el cliente.');
      if (clienteId === '__nuevo__' && !$('#vn-nombre').value.trim()) return showError(err, 'Escribe el nombre del cliente nuevo.');
      if (!$('#v-fecha').value) return showError(err, 'Elige la fecha de la venta.');
      const items = leerItems();
      for (const [i, it] of items.entries()) {
        const x = items.length > 1 ? ` (corte ${i + 1})` : '';
        const filaDom = itemsEl.children[i];
        if (!it.tipo_corte && filaDom?.dataset.existente !== '1') return showError(err, `Selecciona el tipo de carne${x}.`);
        if (!(it.valor_pagar > 0)) return showError(err, `Escribe el valor que pagará el cliente${x}.`);
        if (!(it.precio_kilo > 0)) return showError(err, `Escribe el precio por kilo${x}.`);
        if (!(it.kilos > 0)) return showError(err, `No se pudieron calcular los kilos. Revisa el valor y el precio por kilo${x}.`);
        if (it.presentacion === 'entero' && !(it.cantidad_cerdos > 0)) return showError(err, `Escribe cuántos cerdos son${x}.`);
      }
      const total = items.reduce((a, it) => a + it.valor_pagar, 0);
      const abono = tipo === 'credito' && !edita ? readMoney($('#v-abono')) : 0;
      const fcobro = $('#v-cobro').value || null;
      if (tipo === 'credito' && abono > total) return showError(err, 'El abono no puede ser mayor que el total de la venta.');
      if (tipo === 'credito' && total - abono > 0 && !fcobro) return showError(err, 'Escribe la fecha pactada de cobro del saldo, así sabrás quién está atrasado.');
      // Distribuye cada renglón entre registros disponibles, conservando un ítem por origen.
      // Primero agrupa por proveedor (compras en canal) o por lote (sacrificios); si no alcanza,
      // completa con los demás orígenes disponibles, siempre por fecha más antigua.
      const restante = new Map(opciones.map((o) => [o.key, Number(o.disp)]));
      const payloadItems = [];
      const distribuciones = [];
      for (const [i, it] of items.entries()) {
        const elegido = opciones.find((o) => o.key === it._origenKey);
        if (!elegido) return showError(err, `Selecciona un origen válido para el corte ${i + 1}.`);
        const fechaAsc = (a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')) || String(a.key).localeCompare(String(b.key));
        const mismoGrupo = elegido.tipo_origen === 'compra_canal'
          ? opciones.filter((o) => o.tipo_origen === 'compra_canal' && String(o.proveedor || '').trim().toLocaleLowerCase() === String(elegido.proveedor || '').trim().toLocaleLowerCase())
          : opciones.filter((o) => o.tipo_origen === 'sacrificio' && String(o.lote_id) === String(elegido.lote_id));
        const otros = opciones.filter((o) => !mismoGrupo.some((g) => g.key === o.key));
        const ordenados = [...mismoGrupo].sort(fechaAsc).concat([...otros].sort(fechaAsc));
        let faltan = it.kilos;
        const asignados = [];
        for (const origen of ordenados) {
          const disponible = Math.max(0, Number(restante.get(origen.key) || 0));
          if (disponible <= 0.0001 || faltan <= 0.0001) continue;
          const kg = Math.min(disponible, faltan);
          const presentacion = origen.tipo_origen === 'compra_canal'
            ? (origen.presentacion || it.presentacion || 'desprezado')
            : (origen.key === it._origenKey ? it.presentacion : 'desprezado');
          payloadItems.push({
            sacrificio_id: origen.tipo_origen === 'sacrificio' ? origen.sacrificio_id : null,
            canal_id: origen.tipo_origen === 'compra_canal' ? origen.canal_id : null,
            presentacion,
            cantidad_cerdos: presentacion === 'entero' && origen.key === it._origenKey ? it.cantidad_cerdos : null,
            kilos: kg,
            precio_kilo: it.precio_kilo,
            tipo_corte: it.tipo_corte,
          });
          restante.set(origen.key, disponible - kg);
          faltan -= kg;
          asignados.push({ origen, kilos: kg });
        }
        if (faltan > 0.001) {
          const totalDisponible = opciones.reduce((a, o) => a + Math.max(0, Number(restante.get(o.key) || 0)), 0);
          return showError(err, `No hay suficiente inventario para ${num(it.kilos)} kg de ${it.tipo_corte || 'carne'}. Faltan ${num(faltan)} kg; disponibles en los demás registros: ${num(totalDisponible)} kg.`);
        }
        if (asignados.length > 1) distribuciones.push({ tipo: it.tipo_corte || `Corte ${i + 1}`, asignados });
      }
      if (distribuciones.length) {
        const detalle = distribuciones.map((d) => `<p><strong>${esc(d.tipo)}</strong><br>${d.asignados.map((a) => `${esc(a.origen.etiqueta)}: <strong>${num(a.kilos)} kg</strong>`).join('<br>')}</p>`).join('');
        const ok = await confirmar({ titulo: 'Completar la venta con varios registros', texto: `Para completar los kilos solicitados se utilizarán estos registros, conservando cada compra y sacrificio por separado:<div class="ayuda">${detalle}</div>`, boton: 'Usar esta distribución' });
        if (!ok) return;
      }
      await withBusy(f.querySelector('[type=submit]'), async () => {
        try {
          if (clienteId === '__nuevo__') {
            clienteId = await q(db.rpc('crear_cliente', { p_nombre: $('#vn-nombre').value.trim(), p_telefono: $('#vn-tel').value.trim() || null }));
          }
          const obs = $('#v-obs').value.trim() || null;
          if (edita) {
            await q(db.rpc('editar_venta', {
              p_venta_id: venta.venta_id, p_fecha: $('#v-fecha').value, p_cliente_id: clienteId, p_items: payloadItems,
              p_fecha_cobro: tipo === 'credito' ? fcobro : null, p_observacion: obs,
              p_metodo: tipo === 'contado' ? f.querySelector('input[name=v-metodo]:checked').value : null,
            }));
          } else {
            await q(db.rpc('crear_venta', {
              p_fecha: $('#v-fecha').value, p_cliente_id: clienteId, p_tipo_venta: tipo, p_items: payloadItems,
              p_metodo: tipo === 'contado' ? f.querySelector('input[name=v-metodo]:checked').value
                : (abono > 0 ? f.querySelector('input[name=v-metodo2]:checked').value : null),
              p_observacion: obs, p_fecha_cobro: tipo === 'credito' ? fcobro : null, p_abono: abono,
              p_fecha_abono: abono > 0 ? ($('#v-fecha-abono').value || $('#v-fecha').value) : null,
            }));
          }
          m.close(); toast(edita ? 'Venta actualizada' : 'Venta guardada');
          if (alTerminar) await alTerminar(); else await cargar();
        } catch (ex) { showError(err, errMsg(ex)); }
      });
    });
  }

  cargar();
}
