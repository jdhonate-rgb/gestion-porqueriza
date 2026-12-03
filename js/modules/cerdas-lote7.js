/* Manejo reproductivo del Lote 7: kits completos de semen, inseminaciones y resultados. */
import { db, q, num, esc, fdate, addDays, today, modal, toast, errMsg, withBusy, showError } from '../lib.js';

export const RAZAS = ['Pietrain', 'Duroc', 'Belga blanco', 'Large White'];
const ESTADOS = { pendiente: 'Pendiente de diagnóstico', gestante: 'Gestante', no_gestante: 'No gestante', perdida: 'Pérdida gestacional' };
const horaColombia = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

export async function render({ root }) {
  const cerdas = await q(db.from('cerdas_lote7').select('id,nombre,lote_id').eq('lote_id', 7).order('nombre'));
  const ids = cerdas.map((c) => c.id);
  const [kits, ciclos, inseminaciones] = await Promise.all([
    q(db.from('v_kits_semen_disponibles_lote7').select('*').order('fecha_vencimiento').order('raza')),
    ids.length ? q(db.from('ciclos_reproductivos_lote7').select('id,cerda_id,numero_ciclo,fecha_inseminacion,fecha_diagnostico_gestacion,resultado_gestacion,fecha_parto,lechones_vivos,lechones_muertos,lechones_momificados,fecha_destete,lechones_destetados,observaciones').in('cerda_id', ids).order('numero_ciclo', { ascending: false })) : [],
    q(db.from('inseminaciones_lote7').select('id,ciclo_id,kit_id,fecha,hora,dosis_utilizadas,observaciones').order('fecha', { ascending: false }).order('hora', { ascending: false }))
  ]);

  const kitPorId = new Map(kits.map((k) => [k.id, k]));
  const ciclosDe = (id) => ciclos.filter((c) => c.cerda_id === id);
  const aplicacionesDe = (id) => inseminaciones.filter((i) => i.ciclo_id === id).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const disponibles = kits.filter((k) => k.estado === 'disponible').reduce((s, k) => s + Math.max(0, Number(k.dosis_disponibles)), 0);
  const kitsActivos = kits.filter((k) => k.estado === 'disponible' && Number(k.dosis_disponibles) > 0).length;
  const vencidos = kits.filter((k) => k.estado === 'vencido' && Number(k.dosis_disponibles) > 0).length;
  const pendientes = ciclos.filter((c) => ['pendiente', 'gestante'].includes(c.resultado_gestacion || 'pendiente') && !c.fecha_destete).length;
  root.__reproLote7 = { cerdas, kits, ciclos, inseminaciones, kitPorId };

  const kitsHtml = kits.length ? '<div class="repro7-kits">' + kits.map((k) => {
    const estado = k.estado === 'vencido' ? 'Vencido' : k.estado === 'agotado' ? 'Agotado' : 'Disponible';
    return '<article class="repro7-kit"><div class="repro7-kit-cab"><strong>' + esc(k.raza) + '</strong><span class="repro7-estado ' + esc(k.estado) + '">' + estado + '</span></div>' +
      '<p class="repro7-kit-lote">Lote ' + esc(k.lote_producto) + '</p><dl>' +
      '<div><dt>Proveedor</dt><dd>' + esc(k.proveedor) + '</dd></div>' +
      '<div><dt>Recepción</dt><dd>' + fdate(k.fecha_compra_recepcion) + '</dd></div>' +
      '<div><dt>Vencimiento</dt><dd>' + fdate(k.fecha_vencimiento) + '</dd></div>' +
      '<div><dt>Dosis recibidas</dt><dd>' + num(k.dosis_recibidas) + '</dd></div>' +
      '<div><dt>Dosis disponibles</dt><dd>' + num(k.dosis_disponibles) + '</dd></div></dl>' +
      '<p class="repro7-conservacion"><strong>Conservación:</strong> ' + esc(k.condiciones_conservacion) + '</p></article>';
  }).join('') + '</div>' : '<p class="repro7-vacio">Todavía no hay kits registrados. Las compras se registran desde «Compra de alimento». Aquí puedes registrar una entrada de kit que ya fue recibida.</p>';

  const cerdasHtml = cerdas.map((cerda) => {
    const historial = ciclosDe(cerda.id);
    const ciclosHtml = historial.length ? historial.map((cy) => {
      const apps = aplicacionesDe(cy.id);
      const resultado = cy.resultado_gestacion || 'pendiente';
      const estado = ESTADOS[resultado] || ESTADOS.pendiente;
      const total = Number(cy.lechones_vivos || 0) + Number(cy.lechones_muertos || 0) + Number(cy.lechones_momificados || 0);
      const estimado = resultado === 'no_gestante' || resultado === 'perdida' ? 'No aplica' : (cy.fecha_inseminacion ? fdate(addDays(cy.fecha_inseminacion, 114)) : 'Se calcula al inseminar');
      let acciones = '';
      if ((resultado === 'pendiente' || resultado === 'gestante') && !cy.fecha_parto) acciones += '<button type="button" class="btn-texto" data-diagnostico="' + esc(cy.id) + '">' + (resultado === 'gestante' ? 'Actualizar resultado' : 'Registrar diagnóstico') + '</button>';
      if (resultado === 'gestante' && !cy.fecha_parto) acciones += '<button type="button" class="btn-texto" data-parto="' + esc(cy.id) + '">Registrar parto</button>';
      if (cy.fecha_parto) acciones += '<button type="button" class="btn-texto" data-parto="' + esc(cy.id) + '">Editar parto</button>';
      if (cy.fecha_parto && !cy.fecha_destete) acciones += '<button type="button" class="btn-texto" data-destete="' + esc(cy.id) + '">Registrar destete</button>';
      if (cy.fecha_destete) acciones += '<button type="button" class="btn-texto" data-destete="' + esc(cy.id) + '">Editar destete</button>';
      const aplicacionesHtml = apps.length ? '<div class="repro7-aplicaciones"><strong>Aplicaciones registradas</strong>' + apps.map((a) => {
        const k = kitPorId.get(a.kit_id);
        return '<div><span>' + fdate(a.fecha) + ' · ' + String(a.hora).slice(0, 5) + '</span><span>' +
          (k ? esc(k.raza) + ' · lote ' + esc(k.lote_producto) : 'Kit no disponible') + '</span><b>' +
          num(a.dosis_utilizadas) + ' dosis</b>' + (a.observaciones ? '<small>' + esc(a.observaciones) + '</small>' : '') + '</div>';
      }).join('') + '</div>' : (cy.fecha_inseminacion ? '<p class="repro7-historico">Registro anterior: se conserva la fecha de inseminación, pero no se asigna un kit porque esa información no estaba registrada.</p>' : '');
      return '<section class="repro7-ciclo"><div class="repro7-ciclo-cab"><div><strong>Ciclo ' + num(cy.numero_ciclo) +
        '</strong><span class="repro7-estado ' + (resultado === 'gestante' ? 'disponible' : (resultado === 'no_gestante' || resultado === 'perdida' ? 'agotado' : '')) + '">' + esc(estado) +
        '</span></div>' + acciones + '</div><dl class="repro7-datos"><div><dt>Primera inseminación</dt><dd>' + (fdate(cy.fecha_inseminacion) || 'Pendiente') +
        '</dd></div><div><dt>Parto estimado</dt><dd>' + estimado + '</dd></div>' +
        (cy.fecha_diagnostico_gestacion ? '<div><dt>Resultado</dt><dd>' + fdate(cy.fecha_diagnostico_gestacion) + '</dd></div>' : '') +
        (cy.fecha_parto ? '<div><dt>Parto real</dt><dd>' + fdate(cy.fecha_parto) + '</dd></div><div><dt>Nacidos</dt><dd>' + num(total) + ' · ' + num(cy.lechones_vivos) + ' vivos, ' + num(cy.lechones_muertos) + ' muertos, ' + num(cy.lechones_momificados) + ' momificados</dd></div>' : '') +
        (cy.fecha_destete ? '<div><dt>Destete</dt><dd>' + fdate(cy.fecha_destete) + ' · ' + num(cy.lechones_destetados) + ' lechones</dd></div>' : '') +
        '</dl>' + aplicacionesHtml + (cy.observaciones ? '<p class="repro7-nota">' + esc(cy.observaciones) + '</p>' : '') + '</section>';
    }).join('') : '<p class="repro7-vacio">Sin ciclos registrados. La primera inseminación iniciará el ciclo 1.</p>';
    const ultimo = historial[0];
    const enSeguimiento = ultimo && (ultimo.resultado_gestacion || 'pendiente') === 'gestante' && !ultimo.fecha_destete;
    const accionInseminar = enSeguimiento
      ? '<button type="button" class="btn btn-suave" disabled>' + (ultimo.fecha_parto ? 'Registrar destete para continuar' : 'Gestación en seguimiento') + '</button>'
      : '<button type="button" class="btn btn-suave" data-inseminar="' + esc(cerda.id) + '">+ Registrar inseminación</button>';
    return '<article class="repro7-cerda"><header class="repro7-cerda-cab"><div><span class="repro7-etiqueta">Lote 7</span><h4>' +
      esc(cerda.nombre) + '</h4></div>' + accionInseminar + '</header>' + ciclosHtml + '</article>';
  }).join('');

  root.innerHTML = '<section class="repro7"><header class="repro7-cab"><div><h3>Manejo reproductivo</h3><p class="ayuda">Lote 7 · Kits completos de semen e historial por cerda.</p></div>' +
    '<button type="button" class="btn btn-primario" data-kit-nuevo>+ Registrar entrada de kit</button></header>' +
    '<div class="repro7-kpis"><article><span>Dosis disponibles</span><strong>' + num(disponibles) + '</strong></article>' +
    '<article><span>Kits con existencias</span><strong>' + num(kitsActivos) + '</strong></article>' +
    '<article><span>Ciclos en seguimiento</span><strong>' + num(pendientes) + '</strong></article>' +
    '<article class="' + (vencidos ? 'alerta' : '') + '"><span>Kits vencidos con saldo</span><strong>' + num(vencidos) + '</strong></article></div>' +
    '<section class="repro7-seccion"><div class="repro7-seccion-cab"><div><h4>Kits de semen registrados</h4><p class="ayuda">Cada kit se carga completo. La disponibilidad se calcula descontando las dosis utilizadas.</p></div></div>' +
    kitsHtml + '</section><section class="repro7-seccion"><div class="repro7-seccion-cab"><div><h4>Registro reproductivo de las cerdas</h4>' +
    '<p class="ayuda">Una cerda puede tener varias aplicaciones dentro del mismo ciclo. Al cerrar un ciclo, la siguiente inseminación abre el siguiente automáticamente.</p></div></div>' +
    '<div class="repro7-cerdas">' + cerdasHtml + '</div></section></section>';

  if (!root.dataset.repro7Bound) {
    root.dataset.repro7Bound = '1';
    root.addEventListener('click', (e) => {
      const el = e.target.closest('[data-kit-nuevo],[data-inseminar],[data-diagnostico],[data-parto],[data-destete]');
      if (!el) return;
      if (el.hasAttribute('data-kit-nuevo')) abrirKit(root);
      else if (el.hasAttribute('data-inseminar')) abrirInseminacion(el.dataset.inseminar, root);
      else if (el.hasAttribute('data-diagnostico')) abrirDiagnostico(el.dataset.diagnostico, root);
      else if (el.hasAttribute('data-parto')) abrirParto(el.dataset.parto, root);
      else if (el.hasAttribute('data-destete')) abrirDestete(el.dataset.destete, root);
    });
  }
}

function abrirKit(root) {
  const m = modal({ title: 'Registrar entrada de kit completo', html:
    '<form id="f-kit" novalidate><div class="campo"><label for="k-raza">Raza</label><select id="k-raza" required><option value="">Selecciona la raza</option>' +
    RAZAS.map((r) => '<option value="' + esc(r) + '">' + esc(r) + '</option>').join('') + '</select></div>' +
    '<div class="campo"><label for="k-proveedor">Proveedor</label><input id="k-proveedor" maxlength="160" value="Granja la Española" required></div>' +
    '<div class="rejilla"><div class="campo"><label for="k-fecha">Fecha de compra o recepción</label><input id="k-fecha" type="date" value="' + today() + '" required></div>' +
    '<div class="campo"><label for="k-vencimiento">Fecha de vencimiento</label><input id="k-vencimiento" type="date" required></div></div>' +
    '<div class="campo"><label for="k-lote">Lote del producto</label><input id="k-lote" maxlength="120" required></div>' +
    '<div class="campo"><label for="k-dosis">Cantidad de dosis recibidas</label><input id="k-dosis" type="number" inputmode="numeric" min="1" step="1" required></div>' +
    '<div class="campo"><label for="k-conservacion">Condiciones de conservación</label><textarea id="k-conservacion" rows="3" maxlength="1000" placeholder="Indicaciones del proveedor" required></textarea></div>' +
    '<p class="ayuda">El kit se registra completo. No se crean registros separados para sus componentes.</p><p class="error" id="k-error" role="alert" hidden></p>' +
    '<div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Registrar entrada al inventario</button></div></form>' });
  const f = m.el.querySelector('#f-kit'), $ = (s) => f.querySelector(s), err = $('#k-error');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const dosis = Number($('#k-dosis').value);
    if (!$('#k-raza').value) return showError(err, 'Selecciona la raza del kit.');
    if (!$('#k-proveedor').value.trim()) return showError(err, 'Escribe el proveedor.');
    if (!$('#k-fecha').value || !$('#k-vencimiento').value) return showError(err, 'Completa las fechas de recepción y vencimiento.');
    if ($('#k-vencimiento').value < $('#k-fecha').value) return showError(err, 'El vencimiento no puede ser anterior a la recepción.');
    if (!$('#k-lote').value.trim()) return showError(err, 'Escribe el lote del producto.');
    if (!Number.isInteger(dosis) || dosis <= 0) return showError(err, 'La cantidad de dosis debe ser un entero mayor que cero.');
    if (!$('#k-conservacion').value.trim()) return showError(err, 'Escribe las condiciones de conservación indicadas por el proveedor.');
    await withBusy(f.querySelector('[type=submit]'), async () => {
      try {
        await q(db.from('kits_semen_lote7').insert({ raza: $('#k-raza').value, proveedor: $('#k-proveedor').value.trim(),
          fecha_compra_recepcion: $('#k-fecha').value, lote_producto: $('#k-lote').value.trim(),
          fecha_vencimiento: $('#k-vencimiento').value, dosis_recibidas: dosis, condiciones_conservacion: $('#k-conservacion').value.trim() }));
        m.close(); toast('Kit recibido en inventario'); await render({ root });
      } catch (ex) { showError(err, errMsg(ex)); }
    });
  });
}

function abrirInseminacion(cerdaId, root) {
  const disponibles = root.__reproLote7.kits.filter((k) => k.estado === 'disponible' && Number(k.dosis_disponibles) > 0);
  const cerda = root.__reproLote7.cerdas.find((c) => c.id === cerdaId);
  if (!disponibles.length) { toast('No hay dosis disponibles y vigentes. Primero registra la compra de un kit de semen.', 'mal'); return; }
  const m = modal({ title: 'Registrar inseminación · ' + (cerda?.nombre || 'Cerda'), html:
    '<form id="f-inseminacion" novalidate><div class="rejilla"><div class="campo"><label for="i-fecha">Fecha</label><input id="i-fecha" type="date" value="' + today() + '" required></div>' +
    '<div class="campo"><label for="i-hora">Hora</label><input id="i-hora" type="time" value="' + horaColombia() + '" required></div></div>' +
    '<div class="campo"><label for="i-kit">Kit de semen utilizado</label><select id="i-kit" required><option value="">Selecciona el kit</option>' +
    disponibles.map((k) => '<option value="' + esc(k.id) + '">' + esc(k.raza) + ' · Lote ' + esc(k.lote_producto) + ' · ' + num(k.dosis_disponibles) + ' dosis · vence ' + fdate(k.fecha_vencimiento) + '</option>').join('') +
    '</select></div><div class="campo"><label for="i-dosis">Dosis utilizadas</label><input id="i-dosis" type="number" inputmode="numeric" min="1" step="1" value="1" required><span class="ayuda" id="i-disponibles">Selecciona un kit para ver las dosis disponibles.</span></div>' +
    '<div class="campo"><label for="i-observaciones">Observaciones (opcional)</label><textarea id="i-observaciones" rows="2" maxlength="1000"></textarea></div>' +
    '<p class="ayuda">Si la cerda tiene un ciclo pendiente, esta aplicación se agrega a ese ciclo. Si el ciclo anterior terminó, se inicia uno nuevo automáticamente.</p>' +
    '<p class="error" id="i-error" role="alert" hidden></p><div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Guardar inseminación</button></div></form>' });
  const f = m.el.querySelector('#f-inseminacion'), $ = (s) => f.querySelector(s), err = $('#i-error');
  const seleccionado = () => disponibles.find((k) => k.id === $('#i-kit').value);
  function actualizar() {
    const k = seleccionado();
    $('#i-disponibles').textContent = k ? 'Disponibles: ' + num(k.dosis_disponibles) + ' dosis.' : 'Selecciona un kit para ver las dosis disponibles.';
    $('#i-dosis').max = k ? String(k.dosis_disponibles) : '';
  }
  $('#i-kit').addEventListener('change', actualizar); actualizar();
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const k = seleccionado(), dosis = Number($('#i-dosis').value);
    if (!$('#i-fecha').value || !$('#i-hora').value) return showError(err, 'Completa la fecha y la hora.');
    if (!k) return showError(err, 'Selecciona un kit de semen disponible.');
    if (!Number.isInteger(dosis) || dosis <= 0 || dosis > Number(k.dosis_disponibles)) return showError(err, 'La cantidad de dosis no es válida o supera las existencias.');
    await withBusy(f.querySelector('[type=submit]'), async () => {
      try {
        await q(db.rpc('registrar_inseminacion_lote7', { p_cerda_id: cerdaId, p_kit_id: k.id, p_fecha: $('#i-fecha').value,
          p_hora: $('#i-hora').value, p_dosis_utilizadas: dosis, p_observaciones: $('#i-observaciones').value.trim() || null }));
        m.close(); toast('Inseminación registrada y dosis descontadas'); await render({ root });
      } catch (ex) { showError(err, errMsg(ex)); }
    });
  });
}

function abrirDiagnostico(id, root) {
  const c = root.__reproLote7.ciclos.find((x) => x.id === id); if (!c) return;
  const opcionesResultado = c.resultado_gestacion === 'gestante'
    ? '<option value="gestante" selected>Gestante</option><option value="perdida">Pérdida gestacional</option>'
    : '<option value="">Selecciona el resultado</option><option value="gestante">Gestante</option><option value="no_gestante">No gestante</option><option value="perdida">Pérdida gestacional</option>';
  const m = modal({ title: 'Registrar diagnóstico o resultado', html:
    '<form id="f-diagnostico" novalidate><div class="campo"><label for="d-fecha">Fecha del diagnóstico o resultado</label><input id="d-fecha" type="date" value="' + (c.fecha_diagnostico_gestacion || today()) + '" required></div>' +
    '<div class="campo"><label for="d-resultado">Resultado</label><select id="d-resultado" required>' + opcionesResultado + '</select></div>' +
    '<p class="ayuda">Si el resultado es «No gestante» o «Pérdida gestacional», la próxima inseminación iniciará un nuevo ciclo.</p><p class="error" id="d-error" role="alert" hidden></p>' +
    '<div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Guardar diagnóstico</button></div></form>' });
  const f = m.el.querySelector('#f-diagnostico'), err = f.querySelector('#d-error');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const fecha = f.querySelector('#d-fecha').value, resultado = f.querySelector('#d-resultado').value;
    if (!fecha || !resultado) return showError(err, 'Completa la fecha y el resultado.');
    if (c.fecha_inseminacion && fecha < c.fecha_inseminacion) return showError(err, 'El diagnóstico no puede ser anterior a la primera inseminación.');
    await withBusy(f.querySelector('[type=submit]'), async () => {
      try {
        await q(db.from('ciclos_reproductivos_lote7').update({ fecha_diagnostico_gestacion: fecha, resultado_gestacion: resultado }).eq('id', id));
        m.close(); toast('Diagnóstico guardado'); await render({ root });
      } catch (ex) { showError(err, errMsg(ex)); }
    });
  });
}

function abrirParto(id, root) {
  const c = root.__reproLote7.ciclos.find((x) => x.id === id); if (!c) return;
  const m = modal({ title: 'Registrar parto', html:
    '<form id="f-parto-repro" novalidate><div class="campo"><label for="p-fecha">Fecha real del parto</label><input id="p-fecha" type="date" value="' + (c.fecha_parto || today()) + '" required></div>' +
    '<div class="rejilla"><div class="campo"><label for="p-vivos">Nacidos vivos</label><input id="p-vivos" type="number" min="0" step="1" value="' + Number(c.lechones_vivos || 0) + '" required></div>' +
    '<div class="campo"><label for="p-muertos">Nacidos muertos</label><input id="p-muertos" type="number" min="0" step="1" value="' + Number(c.lechones_muertos || 0) + '" required></div>' +
    '<div class="campo"><label for="p-momificados">Momificados</label><input id="p-momificados" type="number" min="0" step="1" value="' + Number(c.lechones_momificados || 0) + '" required></div></div>' +
    '<p class="ayuda">El total se calcula con estas cantidades. Este registro reproductivo no crea compras ni movimientos contables de lechones.</p><p class="error" id="p-error" role="alert" hidden></p>' +
    '<div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">' + (c.fecha_parto ? 'Guardar cambios' : 'Guardar parto') + '</button></div></form>' });
  const f = m.el.querySelector('#f-parto-repro'), err = f.querySelector('#p-error');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const fecha = f.querySelector('#p-fecha').value, vivos = Number(f.querySelector('#p-vivos').value);
    const muertos = Number(f.querySelector('#p-muertos').value), momificados = Number(f.querySelector('#p-momificados').value);
    if (!fecha) return showError(err, 'Selecciona la fecha del parto.');
    if ([vivos, muertos, momificados].some((n) => !Number.isInteger(n) || n < 0)) return showError(err, 'Las cantidades deben ser números enteros iguales o mayores que cero.');
    if (vivos + muertos + momificados <= 0) return showError(err, 'Registra al menos un lechón nacido.');
    if (c.fecha_inseminacion && fecha < c.fecha_inseminacion) return showError(err, 'El parto no puede ser anterior a la primera inseminación.');
    await withBusy(f.querySelector('[type=submit]'), async () => {
      try {
        await q(db.from('ciclos_reproductivos_lote7').update({ fecha_parto: fecha, lechones_vivos: vivos, lechones_muertos: muertos, lechones_momificados: momificados }).eq('id', id));
        m.close(); toast('Parto registrado'); await render({ root });
      } catch (ex) { showError(err, errMsg(ex)); }
    });
  });
}

function abrirDestete(id, root) {
  const c = root.__reproLote7.ciclos.find((x) => x.id === id); if (!c) return;
  const m = modal({ title: 'Registrar destete', html:
    '<form id="f-destete-repro" novalidate><div class="campo"><label for="t-fecha">Fecha del destete</label><input id="t-fecha" type="date" value="' + (c.fecha_destete || today()) + '" required></div>' +
    '<div class="campo"><label for="t-cantidad">Cantidad de lechones destetados</label><input id="t-cantidad" type="number" min="0" step="1" value="' + (c.lechones_destetados == null ? Number(c.lechones_vivos || 0) : Number(c.lechones_destetados)) + '" required><span class="ayuda">No puede superar los nacidos vivos registrados (' + num(c.lechones_vivos) + ').</span></div>' +
    '<p class="error" id="t-error" role="alert" hidden></p><div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">' + (c.fecha_destete ? 'Guardar cambios' : 'Guardar destete') + '</button></div></form>' });
  const f = m.el.querySelector('#f-destete-repro'), err = f.querySelector('#t-error');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const fecha = f.querySelector('#t-fecha').value, cantidad = Number(f.querySelector('#t-cantidad').value);
    if (!fecha) return showError(err, 'Selecciona la fecha del destete.');
    if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > Number(c.lechones_vivos)) return showError(err, 'La cantidad destetada no es válida.');
    if (c.fecha_parto && fecha < c.fecha_parto) return showError(err, 'El destete no puede ser anterior al parto.');
    await withBusy(f.querySelector('[type=submit]'), async () => {
      try {
        await q(db.from('ciclos_reproductivos_lote7').update({ fecha_destete: fecha, lechones_destetados: cantidad }).eq('id', id));
        m.close(); toast('Destete registrado'); await render({ root });
      } catch (ex) { showError(err, errMsg(ex)); }
    });
  });
}
