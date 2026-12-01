/* Compra de cerdos en canal: inventario comercial independiente de los sacrificios propios. */
import {
  db, q, money, num, fdate, today, esc, errMsg, toast, modal, errorHtml, loading,
  bindMoney, readMoney, withBusy, showError,
} from '../lib.js';

export async function render({ root }) {
  let compras = [];
  let canales = [];
  let carga = 0;

  root.innerHTML = `
    <header class="page-head">
      <div>
        <h1 tabindex="-1">Compra y venta en canal</h1>
        <p class="sub">Controla las canales compradas, sus kilos disponibles, mermas y bajas. Las ventas se registran desde Ventas.</p>
      </div>
      <button type="button" class="btn btn-primario" id="btn-compra">Registrar compra</button>
    </header>
    <div id="panel"></div>`;
  const panel = root.querySelector('#panel');
  root.querySelector('#btn-compra').addEventListener('click', () => abrirCompra());
  panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-reintentar]')) { cargar(); return; }
    const pago = e.target.closest('[data-pago]');
    if (pago) { const compra = compras.find((x) => x.compra_id === pago.dataset.pago); if (compra) abrirPago(compra); return; }
    const b = e.target.closest('[data-op]');
    if (!b) return;
    const canal = canales.find((x) => x.canal_id === b.dataset.id);
    if (canal) abrirMovimiento(canal, b.dataset.op);
  });

  async function cargar() {
    const mi = ++carga;
    panel.innerHTML = loading();
    try {
      [compras, canales] = await Promise.all([
        q(db.from('v_compras_canal_resumen').select('*').order('fecha', { ascending: false })),
        q(db.from('v_canal_comercial_disponible').select('*').order('fecha', { ascending: false }).order('canal_id')),
      ]);
      if (mi !== carga) return;
      pintar();
    } catch (e) {
      if (mi === carga) panel.innerHTML = errorHtml(e);
    }
  }

  function pintar() {
    const suma = (campo) => compras.reduce((a, x) => a + Number(x[campo] || 0), 0);
    panel.innerHTML = `
      <div class="tiles">
        <div class="tile"><strong>${num(suma('kilos_comprados'))} kg</strong><span>Comprados</span></div>
        <div class="tile"><strong>${num(suma('kilos_vendidos'))} kg</strong><span>Vendidos</span></div>
        <div class="tile"><strong>${num(suma('kilos_merma'))} kg</strong><span>Mermas</span></div>
        <div class="tile"><strong>${num(suma('kilos_baja'))} kg</strong><span>Dados de baja</span></div>
        <div class="tile"><strong>${num(canales.reduce((a,c) => a + Number(c.kilos_disponibles || 0), 0))} kg</strong><span>Disponibles</span></div>
        <div class="tile"><strong>${money(suma('costo_total'))}</strong><span>Inversión en compras</span></div>
        <div class="tile"><strong>${money(suma('pagado'))}</strong><span>Pagado a proveedores</span></div>
        <div class="tile"><strong>${money(suma('saldo_pendiente'))}</strong><span>Pendiente por pagar</span></div>
        <div class="tile"><strong>${money(suma('ingreso_ventas'))}</strong><span>Ingresos por ventas</span></div>
        <div class="tile"><strong class="${suma('utilidad_ventas') >= 0 ? 'ok' : 'deuda'}">${money(suma('utilidad_ventas'))}</strong><span>Margen de kilos vendidos</span></div>
        <div class="tile"><strong class="deuda">${money(suma('costo_perdidas'))}</strong><span>Costo de mermas y bajas</span></div>
        <div class="tile"><strong class="${suma('resultado_despues_perdidas') >= 0 ? 'ok' : 'deuda'}">${money(suma('resultado_despues_perdidas'))}</strong><span>Resultado de ventas menos pérdidas</span></div>
      </div>
      <section class="seccion">
        <h2>Inventario por canal</h2>
        ${canales.length ? `<div class="tabla-wrap"><table class="tabla ancha">
          <thead><tr><th>Compra / proveedor</th><th class="der">Peso inicial</th><th class="der">Merma</th><th class="der">Baja</th><th class="der">Vendido</th><th class="der">Disponible</th><th></th></tr></thead>
          <tbody>${canales.map(c => `<tr>
            <td data-label="Compra / proveedor" class="ancho"><strong>${esc(c.proveedor)}</strong><span class="obs">${fdate(c.fecha)} · Canal ${num(c.numero_canal)}</span></td>
            <td data-label="Peso inicial" class="der">${num(c.peso_inicial_kg)} kg</td>
            <td data-label="Merma" class="der">${num(c.merma_kg)} kg</td>
            <td data-label="Baja" class="der">${num(c.baja_kg)} kg</td>
            <td data-label="Vendido" class="der">${num(c.kilos_vendidos)} kg</td>
            <td data-label="Disponible" class="der"><strong>${num(c.kilos_disponibles)} kg</strong></td>
            <td class="acc">
              ${Number(c.kilos_disponibles) > 0 ? `<button type="button" class="btn-texto" data-op="merma" data-id="${esc(c.canal_id)}">Merma</button>
              <button type="button" class="btn-texto peligro" data-op="baja" data-id="${esc(c.canal_id)}">Dar de baja</button>` : '<span class="obs">Sin saldo</span>'}
            </td>
          </tr>`).join('')}</tbody></table></div>` : '<div class="vacio"><p>Aún no hay canales compradas. Registra la primera compra para iniciar el inventario comercial.</p></div>'}
      </section>
      <section class="seccion">
        <h2>Compras registradas</h2>
        ${compras.length ? `<div class="tabla-wrap"><table class="tabla ancha">
          <thead><tr><th>Fecha</th><th>Proveedor</th><th class="der">Canales</th><th class="der">Kilos</th><th class="der">Inversión</th><th class="der">Pagado</th><th class="der">Pendiente</th><th class="der">Ventas</th><th></th></tr></thead>
          <tbody>${compras.map(c => `<tr>
            <td data-label="Fecha">${fdate(c.fecha)}</td>
            <td data-label="Proveedor" class="ancho"><strong>${esc(c.proveedor)}</strong></td>
            <td data-label="Canales" class="der">${num(c.cantidad_canales)}</td>
            <td data-label="Kilos" class="der">${num(c.kilos_comprados)} kg</td>
            <td data-label="Inversión" class="der">${money(c.costo_total)}</td>
            <td data-label="Pagado" class="der">${money(c.pagado)}</td>
            <td data-label="Pendiente" class="der ${Number(c.saldo_pendiente) > 0 ? 'deuda' : ''}">${money(c.saldo_pendiente)}</td>
            <td data-label="Ventas" class="der">${money(c.ingreso_ventas)}</td>
            <td class="acc">${Number(c.saldo_pendiente) > 0 ? `<button type="button" class="btn-texto" data-pago="${esc(c.compra_id)}">Registrar pago</button>` : '<span class="chip chip-verde">Pagada</span>'}</td>
          </tr>`).join('')}</tbody></table></div>` : '<p class="ayuda">No hay compras registradas.</p>'}
      </section>
      <p class="ayuda">Las ventas de estas canales se hacen por kilos desde el módulo Ventas. El inventario se descuenta automáticamente y los pagos siguen entrando a la cartera y a Cuentas.</p>`;
  }

  function abrirCompra() {
    const m = modal({ title: 'Registrar compra de carne en canal', wide: true, html: `
      <form id="f-compra" novalidate>
        <div class="rejilla">
          <div class="campo"><label for="cc-fecha">Fecha de compra</label><input id="cc-fecha" type="date" value="${today()}" required></div>
          <div class="campo"><label for="cc-proveedor">Proveedor</label><input id="cc-proveedor" type="text" maxlength="120" required></div>
          <div class="campo"><label for="cc-precio">Precio de compra por kilo</label><input id="cc-precio" type="text" inputmode="numeric" placeholder="$ 0" required></div>
          <div class="campo"><label for="cc-gastos">Gastos adicionales (opcional)</label><input id="cc-gastos" type="text" inputmode="numeric" placeholder="$ 0"></div>
          <div class="campo"><label for="cc-pago">Pago inicial (opcional)</label><input id="cc-pago" type="text" inputmode="numeric" placeholder="$ 0"></div>
          <div class="campo"><label for="cc-metodo">Método del pago inicial</label><select id="cc-metodo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></div>
        </div>
        <h3 class="sub-titulo">Peso de cada canal</h3>
        <p class="ayuda">Registra cada canal por separado. Así se puede controlar su merma y dar de baja solo lo que corresponda.</p>
        <div id="cc-pesos"></div>
        <button type="button" class="btn btn-suave btn-chico" id="cc-agregar">＋ Agregar otra canal</button>
        <div class="campo"><label for="cc-obs">Observación (opcional)</label><textarea id="cc-obs" rows="2"></textarea></div>
        <p class="total-linea">Peso total <strong id="cc-total">0 kg</strong></p>
        <p class="total-linea">Costo estimado <strong id="cc-costo">$ 0</strong></p>
        <p class="error" id="cc-error" role="alert" hidden></p>
        <div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Guardar compra</button></div>
      </form>` });
    const f = m.el.querySelector('#f-compra');
    const pesos = f.querySelector('#cc-pesos');
    const err = f.querySelector('#cc-error');
    bindMoney(f.querySelector('#cc-precio'));
    bindMoney(f.querySelector('#cc-gastos'));
    bindMoney(f.querySelector('#cc-pago'));
    const agregar = (valor = '') => {
      const fila = document.createElement('div');
      fila.className = 'rejilla item-venta';
      fila.innerHTML = `<div class="campo"><label>Peso canal (kg)</label><input type="number" min="0.01" step="0.01" inputmode="decimal" data-peso value="${esc(valor)}" required></div>
        <div class="campo item-pie"><span class="obs">Una fila por canal</span><button type="button" class="btn-texto peligro" data-quitar>Quitar</button></div>`;
      fila.querySelector('[data-quitar]').addEventListener('click', () => { if (pesos.children.length > 1) { fila.remove(); total(); } else showError(err, 'La compra necesita al menos una canal.'); });
      fila.querySelector('[data-peso]').addEventListener('input', total);
      pesos.appendChild(fila);
      total();
    };
    const total = () => {
      const kg = [...pesos.querySelectorAll('[data-peso]')].reduce((a,x) => a + (Number(x.value) || 0), 0);
      f.querySelector('#cc-total').textContent = num(kg) + ' kg';
      const costo = kg * readMoney(f.querySelector('#cc-precio')) + readMoney(f.querySelector('#cc-gastos'));
      f.querySelector('#cc-costo').textContent = money(costo);
    };
    agregar();
    f.querySelector('#cc-precio').addEventListener('input', total);
    f.querySelector('#cc-gastos').addEventListener('input', total);
    f.querySelector('#cc-agregar').addEventListener('click', () => agregar());
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const proveedor = f.querySelector('#cc-proveedor').value.trim();
      const precio = readMoney(f.querySelector('#cc-precio'));
      const gastos = readMoney(f.querySelector('#cc-gastos'));
      const pagoInicial = readMoney(f.querySelector('#cc-pago'));
      const lista = [...pesos.querySelectorAll('[data-peso]')].map(x => Number(x.value));
      if (!f.querySelector('#cc-fecha').value) return showError(err, 'Elige la fecha de compra.');
      if (!proveedor) return showError(err, 'Escribe el proveedor.');
      if (!(precio > 0)) return showError(err, 'Escribe el precio de compra por kilo.');
      if (!lista.length || lista.some(x => !(x > 0) || !Number.isFinite(x))) return showError(err, 'Revisa el peso de cada canal.');
      await withBusy(f.querySelector('[type=submit]'), async () => {
        try {
          await q(db.rpc('registrar_compra_canal', {
            p_fecha: f.querySelector('#cc-fecha').value, p_proveedor: proveedor,
            p_precio_compra_kilo: precio, p_pesos: lista,
            p_gastos_adicionales: gastos, p_observacion: f.querySelector('#cc-obs').value.trim() || null,
            p_pago_inicial: pagoInicial, p_metodo: pagoInicial > 0 ? f.querySelector('#cc-metodo').value : null,
          }));
          m.close(); toast('Compra de canales registrada'); await cargar();
        } catch (ex) { showError(err, errMsg(ex)); }
      });
    });
  }

  function abrirPago(compra) {
    const saldo = Number(compra.saldo_pendiente);
    const m = modal({ title: 'Registrar pago al proveedor', html: `
      <form id="f-pago-canal" novalidate>
        <p class="ayuda">Proveedor: <strong>${esc(compra.proveedor)}</strong><br>Saldo pendiente: <strong>${money(saldo)}</strong></p>
        <div class="rejilla">
          <div class="campo"><label for="pc-fecha">Fecha</label><input id="pc-fecha" type="date" value="${today()}" required></div>
          <div class="campo"><label for="pc-monto">Valor del pago</label><input id="pc-monto" type="text" inputmode="numeric" placeholder="$ 0" required></div>
          <div class="campo"><label for="pc-metodo">Método</label><select id="pc-metodo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></div>
        </div>
        <div class="campo"><label for="pc-obs">Observación (opcional)</label><textarea id="pc-obs" rows="2"></textarea></div>
        <p class="error" id="pc-error" role="alert" hidden></p>
        <div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">Guardar pago</button></div>
      </form>` });
    const f = m.el.querySelector('#f-pago-canal');
    const monto = f.querySelector('#pc-monto');
    const err = f.querySelector('#pc-error');
    bindMoney(monto);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const valor = readMoney(monto);
      if (!(valor > 0)) return showError(err, 'Escribe el valor del pago.');
      if (valor > saldo) return showError(err, 'El pago no puede superar el saldo pendiente.');
      await withBusy(f.querySelector('[type=submit]'), async () => {
        try {
          await q(db.rpc('registrar_pago_compra_canal', {
            p_compra_id: compra.compra_id, p_monto: valor,
            p_metodo: f.querySelector('#pc-metodo').value,
            p_fecha: f.querySelector('#pc-fecha').value || today(),
            p_observacion: f.querySelector('#pc-obs').value.trim() || null,
          }));
          m.close(); toast('Pago al proveedor registrado'); await cargar();
        } catch (ex) { showError(err, errMsg(ex)); }
      });
    });
  }

  function abrirMovimiento(canal, tipo) {
    const esBaja = tipo === 'baja';
    const m = modal({ title: esBaja ? 'Dar de baja kilos' : 'Registrar merma', html: `
      <form id="f-mov-canal" novalidate>
        <p class="ayuda">Proveedor: <strong>${esc(canal.proveedor)}</strong><br>Canal: <strong>${num(canal.numero_canal)}</strong><br>Disponible: <strong>${num(canal.kilos_disponibles)} kg</strong></p>
        <div class="rejilla">
          <div class="campo"><label for="mc-fecha">Fecha</label><input id="mc-fecha" type="date" value="${today()}" required></div>
          <div class="campo"><label for="mc-kg">Kilos</label><input id="mc-kg" type="number" min="0.01" max="${Number(canal.kilos_disponibles)}" step="0.01" inputmode="decimal" required></div>
        </div>
        ${esBaja ? '<div class="campo"><label for="mc-motivo">Motivo de la baja</label><input id="mc-motivo" type="text" maxlength="160" placeholder="Ej. Peso muy bajo" required></div>' : ''}
        <div class="campo"><label for="mc-obs">Observación (opcional)</label><textarea id="mc-obs" rows="2"></textarea></div>
        <p class="error" id="mc-error" role="alert" hidden></p>
        <div class="acciones-form"><button type="button" class="btn btn-suave" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primario">${esBaja ? 'Confirmar baja' : 'Guardar merma'}</button></div>
      </form>` });
    const f = m.el.querySelector('#f-mov-canal');
    const err = f.querySelector('#mc-error');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const kg = Number(f.querySelector('#mc-kg').value);
      if (!(kg > 0) || kg > Number(canal.kilos_disponibles) + 0.001) return showError(err, 'Los kilos deben ser mayores que cero y no superar el disponible.');
      const motivo = esBaja ? f.querySelector('#mc-motivo').value.trim() : null;
      if (esBaja && !motivo) return showError(err, 'Escribe el motivo de la baja.');
      await withBusy(f.querySelector('[type=submit]'), async () => {
        try {
          await q(db.rpc('registrar_movimiento_canal', {
            p_canal_id: canal.canal_id, p_tipo: tipo, p_kilos: kg,
            p_fecha: f.querySelector('#mc-fecha').value,
            p_motivo: motivo, p_observacion: f.querySelector('#mc-obs').value.trim() || null,
          }));
          m.close(); toast(esBaja ? 'Baja registrada' : 'Merma registrada'); await cargar();
        } catch (ex) { showError(err, errMsg(ex)); }
      });
    });
  }

  cargar();
}
