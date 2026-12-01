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
    </div>`;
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
