/* Lotes: cuántos cerdos hay en cada uno y cuánto se ha invertido */
import { db, q, money, num, esc, fdate, modal, toast, errMsg, withBusy, showError } from '../lib.js';

export async function render({ root }) {
  const [stock, costos] = await Promise.all([
    q(db.from('v_stock_cerdos_lote').select('*').order('lote_id')),
    q(db.from('v_costos_lote').select('*').order('lote_id')),
  ]);
  const loteCerdas = stock.find((l) => Number(l.lote_id) === 7 && l.tipo === 'cerdas');
  const cerdas = loteCerdas
    ? await q(db.from('cerdas_lote7').select('id,nombre,fecha_inseminacion,fecha_parto,fecha_destete').eq('lote_id', 7).order('nombre'))
    : [];
  root.__cerdasLote7 = cerdas;

  if (!root.dataset.cerdasLote7Bound) {
    root.dataset.cerdasLote7Bound = '1';
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-editar-cerda]');
      if (!btn) return;
      const cerda = root.__cerdasLote7?.find((x) => x.id === btn.dataset.editarCerda);
      if (cerda) abrirEdicionCerda(cerda, root);
    });
  }

  const costoDe = (id) => {
    const c = costos.find((x) => x.lote_id === id);
    return c ? Number(c.costo_cerdos) + Number(c.costo_alimento) + Number(c.costo_gastos) : 0;
  };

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
          ${Number(l.lote_id) === 7 && l.tipo === 'cerdas' ? `
            <details class="repro-panel">
              <summary>Ver fichas de las ${cerdas.length} cerdas</summary>
              ${cerdas.length ? `
                <div class="repro-grid">
                  ${cerdas.map((c) => `
                    <article class="repro-cerda">
                      <div class="repro-cerda-cab">
                        <h3>${esc(c.nombre)}</h3>
                        <button type="button" class="btn-texto" data-editar-cerda="${esc(c.id)}">Editar fechas</button>
                      </div>
                      <dl class="repro-fechas">
                        <div><dt>Inseminación</dt><dd>${fdate(c.fecha_inseminacion) || 'Pendiente'}</dd></div>
                        <div><dt>Parto</dt><dd>${fdate(c.fecha_parto) || 'Pendiente'}</dd></div>
                        <div><dt>Destete</dt><dd>${fdate(c.fecha_destete) || 'Pendiente'}</dd></div>
                      </dl>
                    </article>`).join('')}
                </div>` : '<p class="repro-vacio">No hay fichas reproductivas disponibles.</p>'}
            </details>` : ''}
        </article>`).join('')}
    </div>`;
}

function abrirEdicionCerda(cerda, root) {
  const m = modal({
    title: `Fechas reproductivas · ${cerda.nombre}`,
    html: `<form id="f-cerda" novalidate>
      <div class="campo">
        <label for="r-inseminacion">Fecha de inseminación</label>
        <input id="r-inseminacion" type="date" value="${cerda.fecha_inseminacion || ''}">
      </div>
      <div class="campo">
        <label for="r-parto">Fecha de parto</label>
        <input id="r-parto" type="date" value="${cerda.fecha_parto || ''}">
      </div>
      <div class="campo">
        <label for="r-destete">Fecha de destete</label>
        <input id="r-destete" type="date" value="${cerda.fecha_destete || ''}">
        <span class="ayuda">Para registrar el destete, primero debe estar registrada la fecha del parto.</span>
      </div>
      <p class="error" id="r-error" role="alert" hidden></p>
      <div class="acciones-form">
        <button type="button" class="btn btn-suave" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">Guardar fechas</button>
      </div>
    </form>`,
  });

  const form = m.el.querySelector('#f-cerda');
  const $ = (id) => form.querySelector(id);
  const err = $('#r-error');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const inseminacion = $('#r-inseminacion').value || null;
    const parto = $('#r-parto').value || null;
    const destete = $('#r-destete').value || null;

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
        await q(db.from('cerdas_lote7').update({
          fecha_inseminacion: inseminacion,
          fecha_parto: parto,
          fecha_destete: destete,
        }).eq('id', cerda.id));
        m.close();
        toast('Fechas reproductivas guardadas');
        await render({ root });
      } catch (ex) {
        showError(err, errMsg(ex));
      }
    });
  });
}
