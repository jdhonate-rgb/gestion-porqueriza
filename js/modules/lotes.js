/* Lotes: stock, inversión e historial reproductivo exclusivo del Lote 7 */
import { db, q, money, num, esc, fdate, modal, toast, errMsg, withBusy, showError } from '../lib.js';

export async function render({ root }) {
  const [stock, costos] = await Promise.all([
    q(db.from('v_stock_cerdos_lote').select('*').order('lote_id')),
    q(db.from('v_costos_lote').select('*').order('lote_id')),
  ]);

  const loteCerdas = stock.find((l) => Number(l.lote_id) === 7 && l.tipo === 'cerdas');
  const cerdas = loteCerdas
    ? await q(db.from('cerdas_lote7').select('id,nombre').eq('lote_id', 7).order('nombre'))
    : [];
  const ciclos = cerdas.length
    ? await q(db.from('ciclos_reproductivos_lote7')
      .select('id,cerda_id,numero_ciclo,fecha_inseminacion,fecha_parto,fecha_destete,observaciones')
      .in('cerda_id', cerdas.map((c) => c.id))
      .order('numero_ciclo', { ascending: false }))
    : [];

  root.__cerdasLote7 = cerdas;
  root.__ciclosLote7 = ciclos;

  if (!root.dataset.ciclosLote7Bound) {
    root.dataset.ciclosLote7Bound = '1';
    root.addEventListener('click', (e) => {
      const add = e.target.closest('[data-agregar-ciclo]');
      if (add) {
        const cerda = root.__cerdasLote7?.find((x) => x.id === add.dataset.agregarCiclo);
        if (cerda) abrirEdicionCiclo(cerda, null, root);
        return;
      }
      const canal = e.target.closest('[data-abrir-canal]');
      if (canal) { location.hash = '#/compra-canal'; return; }
      const detalle = e.target.closest('[data-ver-detalle]');
      if (detalle) {
        const lote = stock.find((x) => Number(x.lote_id) === Number(detalle.dataset.verDetalle));
        if (lote) abrirDetalleLote(lote);
        return;
      }
      const edit = e.target.closest('[data-editar-ciclo]');
      if (edit) {
        const ciclo = root.__ciclosLote7?.find((x) => x.id === edit.dataset.editarCiclo);
        const cerda = root.__cerdasLote7?.find((x) => x.id === ciclo?.cerda_id);
        if (cerda && ciclo) abrirEdicionCiclo(cerda, ciclo, root);
      }
    });
  }

  const costoDe = (id) => {
    const c = costos.find((x) => x.lote_id === id);
    return c ? Number(c.costo_cerdos) + Number(c.costo_alimento) + Number(c.costo_gastos) : 0;
  };
  const ciclosDe = (cerdaId) => ciclos.filter((c) => c.cerda_id === cerdaId);

  root.innerHTML = `
    <header class="page-head"><div>
      <h1 tabindex="-1">Lotes</h1>
      <p class="sub">Los cerdos de cada lote y lo invertido hasta hoy en cerdos, alimento y gastos.</p>
    </div></header>
    <div class="lotes">
      ${stock.map((l) => `
        <article class="lote${l.tipo === 'cerdas' ? ' cerdas' : ''}">
          <h2>${esc(l.nombre)}</h2>
          <p class="tipo">${l.tipo === 'cerdas' ? 'Cerdas de cría' : 'Ceba'}</p>
          <p class="cant"><strong>${num(l.en_lote)}</strong><span>${Number(l.en_lote) === 1 ? 'cerdo en el lote' : 'cerdos en el lote'}</span></p>
          <dl>
            <div><dt>Han entrado</dt><dd>${num(l.ingresados)}</dd></div>
            <div><dt>Bajas</dt><dd>${num(l.bajas)}</dd></div>
            <div><dt>Sacrificados</dt><dd>${num(l.sacrificados)}</dd></div>
            <div><dt>Invertido</dt><dd>${money(costoDe(l.lote_id))}</dd></div>
          </dl>
          <button type="button" class="btn btn-suave btn-detalle-lote" data-ver-detalle="${l.lote_id}">Ver detalle completo</button>
          ${Number(l.lote_id) === 7 && l.tipo === 'cerdas' ? `
            <details class="repro-panel">
              <summary>Historial reproductivo · ${cerdas.length} cerdas</summary>
              ${cerdas.length ? `
                <div class="repro-grid">
                  ${cerdas.map((c) => {
                    const historial = ciclosDe(c.id);
                    return `
                      <article class="repro-cerda">
                        <div class="repro-cerda-cab">
                          <h3>${esc(c.nombre)}</h3>
                          <button type="button" class="btn-texto" data-agregar-ciclo="${esc(c.id)}">+ Nuevo ciclo</button>
                        </div>
                        ${historial.length ? historial.map((cy) => `
                          <section class="repro-ciclo">
                            <div class="repro-ciclo-cab">
                              <strong>Ciclo ${num(cy.numero_ciclo)}</strong>
                              <button type="button" class="btn-texto" data-editar-ciclo="${esc(cy.id)}">Editar</button>
                            </div>
                            <dl class="repro-fechas">
                              <div><dt>Inseminación</dt><dd>${fdate(cy.fecha_inseminacion) || 'Pendiente'}</dd></div>
                              <div><dt>Parto</dt><dd>${fdate(cy.fecha_parto) || 'Pendiente'}</dd></div>
                              <div><dt>Destete</dt><dd>${fdate(cy.fecha_destete) || 'Pendiente'}</dd></div>
                            </dl>
                            ${cy.observaciones ? `<p class="repro-obs">${esc(cy.observaciones)}</p>` : ''}
                          </section>`).join('') : '<p class="repro-vacio">Sin ciclos registrados.</p>'}
                      </article>`;
                  }).join('')}
                </div>` : '<p class="repro-vacio">No hay fichas reproductivas disponibles.</p>'}
            </details>` : ''}
        </article>`).join('')}
      <article class="lote lote-canal">
        <h2>Lote 8</h2>
        <p class="tipo">Compra y venta en canal</p>
        <p class="cant"><strong>Kg</strong><span>Inventario comercial independiente</span></p>
        <dl>
          <div><dt>Control</dt><dd>Por canal</dd></div>
          <div><dt>Operación</dt><dd>Compras y ventas</dd></div>
        </dl>
        <button type="button" class="btn btn-suave btn-detalle-lote" data-abrir-canal>Entrar al Lote 8</button>
      </article>
    </div>`;
}

/* Detalle de lote: lectura de registros existentes, sin alterar contabilidad. */
async function abrirDetalleLote(lote) {
  const m = modal({ title: 'Detalle · ' + lote.nombre, wide: true, html: '<p class="cargando">Cargando detalle del lote…</p>' });
  m.el.closest('.modal')?.classList.add('modal-lote-detalle');
  try {
    const id = Number(lote.lote_id);
    const [compras, movimientos, gastos, bajas, sacrificios] = await Promise.all([
      q(db.from('compras_cerdos').select('id,fecha,tipo,cantidad,total,observacion').eq('lote_id', id).order('fecha', { ascending: false })),
      q(db.from('movimientos_bodega').select('id,fecha,alimento_id,cantidad,costo_unitario,costo_total,observacion').eq('lote_id', id).eq('tipo', 'salida').order('fecha', { ascending: false })),
      q(db.from('gastos').select('id,fecha,tipo,valor,observacion').eq('lote_id', id).neq('tipo', 'prestamo_operador').order('fecha', { ascending: false })),
      q(db.from('bajas').select('id,fecha,cantidad,causa,observacion').eq('lote_id', id).order('fecha', { ascending: false })),
      q(db.from('sacrificios').select('id,fecha,cantidad_cerdos,peso_canal_kg,observacion').eq('lote_id', id).order('fecha', { ascending: false }))
    ]);
    const compraIds = compras.map(x => x.id);
    const sacrificioIds = sacrificios.map(x => x.id);
    const [pagos, alimentos, items] = await Promise.all([
      compraIds.length ? q(db.from('pagos_compra_cerdos').select('id,compra_id,fecha,monto').in('compra_id', compraIds)) : [],
      movimientos.length ? q(db.from('alimentos').select('id,nombre,unidad').in('id', [...new Set(movimientos.map(x => x.alimento_id))])) : [],
      sacrificioIds.length ? q(db.from('venta_items').select('id,venta_id,sacrificio_id,presentacion,cantidad_cerdos,kilos,subtotal').in('sacrificio_id', sacrificioIds)) : []
    ]);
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
    m.setBody(
      '<div class="detalle-lote-resumen">' +
      '<div><span>Animales actuales</span><strong>' + num(lote.en_lote) + '</strong></div>' +
      '<div><span>Compra de animales</span><strong>' + money(costoCerdos) + '</strong></div>' +
      '<div><span>Alimento asignado</span><strong>' + money(costoAlimento) + '</strong></div>' +
      '<div><span>Otros gastos del lote</span><strong>' + money(costoGastos) + '</strong></div>' +
      '<div class="destacado"><span>Total invertido registrado</span><strong>' + money(totalInvertido) + '</strong></div></div>' +
      '<p class="detalle-lote-nota">Se incluyen únicamente compras de animales, salidas de alimento y gastos registrados para este lote. Las compras generales de bodega no se cargan hasta que el alimento sale hacia el lote.</p>' +
      section('Compra de animales', comprasHtml, 'No hay compras de animales registradas para este lote.') +
      section('Alimentación entregada', alimentoHtml, 'No hay salidas de alimento registradas para este lote.') +
      section('Otros gastos', gastosHtml, 'No hay otros gastos asociados al lote.') +
      section('Bajas', bajasHtml, 'No hay bajas registradas.') +
      section('Sacrificios y ventas', sacrificiosHtml, 'No hay sacrificios registrados para este lote.') +
      '<section class="detalle-lote-seccion detalle-lote-cierre"><h3>Resumen de pagos e ingresos</h3>' +
      '<div><span>Valor comprado de animales</span><strong>' + money(costoCerdos) + '</strong></div>' +
      '<div><span>Abonos registrados a compras</span><strong>' + money(totalPagado) + '</strong></div>' +
      '<div><span>Ingresos por ventas asociadas</span><strong>' + money(totalIngresos) + '</strong></div>' +
      '<small>Los abonos se muestran aparte y no se suman de nuevo a la inversión. Los sacrificios sin venta asociada no generan ingresos.</small></section>'
    );
  } catch (e) {
    m.setBody('<div class="vacio"><h3>No se pudo cargar el detalle</h3><p>' + esc(errMsg(e)) +
      '</p><button type="button" class="btn btn-suave" data-cerrar>Cerrar</button></div>');
  }
}


function abrirEdicionCiclo(cerda, ciclo, root) {
  const numero = ciclo?.numero_ciclo ?? (Math.max(0, ...(root.__ciclosLote7 || [])
    .filter((x) => x.cerda_id === cerda.id).map((x) => Number(x.numero_ciclo))) + 1);
  const m = modal({
    title: `${ciclo ? 'Editar' : 'Nuevo'} ciclo · ${cerda.nombre}`,
    html: `<form id="f-ciclo" novalidate>
      <p class="ayuda">Ciclo ${num(numero)} · El historial anterior se conserva.</p>
      <div class="campo">
        <label for="c-inseminacion">Fecha de inseminación</label>
        <input id="c-inseminacion" type="date" value="${ciclo?.fecha_inseminacion || ''}">
      </div>
      <div class="campo">
        <label for="c-parto">Fecha de parto</label>
        <input id="c-parto" type="date" value="${ciclo?.fecha_parto || ''}">
      </div>
      <div class="campo">
        <label for="c-destete">Fecha de destete</label>
        <input id="c-destete" type="date" value="${ciclo?.fecha_destete || ''}">
        <span class="ayuda">Para registrar el destete, primero debe estar registrada la fecha del parto.</span>
      </div>
      <div class="campo">
        <label for="c-observaciones">Observaciones (opcional)</label>
        <textarea id="c-observaciones" rows="3" maxlength="2000">${esc(ciclo?.observaciones || '')}</textarea>
      </div>
      <p class="error" id="c-error" role="alert" hidden></p>
      <div class="acciones-form">
        <button type="button" class="btn btn-suave" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">Guardar ciclo</button>
      </div>
    </form>`,
  });

  const form = m.el.querySelector('#f-ciclo');
  const $ = (id) => form.querySelector(id);
  const err = $('#c-error');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const inseminacion = $('#c-inseminacion').value || null;
    const parto = $('#c-parto').value || null;
    const destete = $('#c-destete').value || null;
    const observaciones = $('#c-observaciones').value.trim() || null;

    if (inseminacion && parto && parto < inseminacion) {
      return showError(err, 'La fecha de parto no puede ser anterior a la inseminación.');
    }
    if (destete && !parto) {
      return showError(err, 'Registra primero la fecha de parto para guardar el destete.');
    }
    if (parto && destete && destete < parto) {
      return showError(err, 'La fecha de destete no puede ser anterior al parto.');
    }

    await withBusy(form.querySelector('[type="submit"]'), async () => {
      try {
        const payload = {
          fecha_inseminacion: inseminacion,
          fecha_parto: parto,
          fecha_destete: destete,
          observaciones,
        };
        if (ciclo) {
          await q(db.from('ciclos_reproductivos_lote7').update(payload).eq('id', ciclo.id));
        } else {
          await q(db.from('ciclos_reproductivos_lote7').insert({
            ...payload,
            cerda_id: cerda.id,
            numero_ciclo: numero,
          }));
        }
        m.close();
        toast(ciclo ? 'Ciclo actualizado' : 'Nuevo ciclo registrado');
        await render({ root });
      } catch (ex) {
        showError(err, errMsg(ex));
      }
    });
  });
}
