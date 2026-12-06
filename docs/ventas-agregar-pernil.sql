-- Migración para agregar Pernil al catálogo de tipos de carne de Ventas.
-- Proyecto: cpowajkkhjyfiyqtutrk
-- Aplicación prevista: producción, coordinada con la actualización de la interfaz.
-- No altera ventas históricas, inventario, pagos, vistas, triggers ni otros módulos.
--
-- Incluye:
-- - CHECK de venta_items.tipo_corte actualizado.
-- - crear_venta y editar_venta actualizadas con la misma lista ampliada.
-- - Conserva firmas, SECURITY INVOKER, search_path y permisos existentes.
--
-- Agrega Pernil a los tipos de carne permitidos en Ventas.
-- Mantiene los datos históricos y las opciones existentes.
begin;

alter table public.venta_items
  drop constraint if exists venta_items_tipo_corte_check;

alter table public.venta_items
  add constraint venta_items_tipo_corte_check
  check (
    tipo_corte is null
    or tipo_corte in (
      'Costilla', 'Lomo', 'Pancetas', 'Paticas', 'Hueso', 'Cabeza',
      'Pulpa', 'Lomito fino', 'Chuleta', 'Cachetes',
      'Cuello "espinazo"', 'Tóxico', 'Codillo', 'Pernil'
    )
  );

create or replace function public.crear_venta(
  p_fecha date,
  p_cliente_id uuid,
  p_tipo_venta text,
  p_items jsonb,
  p_metodo public.metodo_pago default null,
  p_observacion text default null,
  p_fecha_cobro date default null,
  p_abono numeric default 0
)
returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_id uuid;
  v_total numeric;
  it jsonb;
  v_abono numeric := coalesce(p_abono, 0);
  v_tipo_corte text;
begin
  if p_tipo_venta not in ('contado', 'credito') then raise exception 'El tipo de venta debe ser de contado o a crédito'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'La venta no tiene ítems'; end if;
  if p_tipo_venta = 'contado' and p_metodo is null then raise exception 'Una venta de contado necesita método de pago'; end if;
  if v_abono < 0 then raise exception 'El abono no puede ser negativo'; end if;
  if v_abono > 0 and p_metodo is null then raise exception 'El abono necesita método de pago'; end if;

  insert into public.ventas(fecha, cliente_id, tipo_venta, observacion, fecha_cobro)
  values (p_fecha, p_cliente_id, p_tipo_venta, p_observacion, p_fecha_cobro)
  returning id into v_id;

  for it in select value from jsonb_array_elements(p_items) loop
    v_tipo_corte := nullif(btrim(it ->> 'tipo_corte'), '');
    if v_tipo_corte is null or v_tipo_corte not in (
      'Costilla', 'Lomo', 'Pancetas', 'Paticas', 'Hueso', 'Cabeza',
      'Pulpa', 'Lomito fino', 'Chuleta', 'Cachetes',
      'Cuello "espinazo"', 'Tóxico', 'Codillo', 'Pernil'
    ) then raise exception 'Selecciona un tipo de carne válido para cada ítem'; end if;

    insert into public.venta_items(venta_id, sacrificio_id, canal_id, presentacion, cantidad_cerdos, kilos, precio_kilo, tipo_corte)
    values (v_id, nullif(it ->> 'sacrificio_id', '')::uuid, nullif(it ->> 'canal_id', '')::uuid,
      it ->> 'presentacion', nullif(it ->> 'cantidad_cerdos', '')::integer,
      (it ->> 'kilos')::numeric, (it ->> 'precio_kilo')::numeric, v_tipo_corte);
  end loop;

  select total into v_total from public.ventas where id = v_id;
  if p_tipo_venta = 'contado' then
    insert into public.pagos_venta(venta_id, fecha, concepto, monto, metodo)
    values (v_id, p_fecha, 'pago_total', v_total, p_metodo);
  else
    if v_abono > v_total then raise exception 'El abono (%) supera el total de la venta (%)', v_abono, v_total; end if;
    if v_abono > 0 then
      insert into public.pagos_venta(venta_id, fecha, concepto, monto, metodo)
      values (v_id, p_fecha, case when v_abono = v_total then 'pago_total' else 'abono_parcial' end, v_abono, p_metodo);
    end if;
    if v_total - v_abono > 0 and p_fecha_cobro is null then raise exception 'Escribe la fecha en que acordaron el cobro del saldo'; end if;
  end if;
  return v_id;
end
$function$;

create or replace function public.editar_venta(
  p_venta_id uuid,
  p_fecha date,
  p_cliente_id uuid,
  p_items jsonb,
  p_fecha_cobro date default null,
  p_observacion text default null,
  p_metodo public.metodo_pago default null
)
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v ventas%rowtype;
  it jsonb;
  v_pagado numeric;
  v_npagos integer;
  v_tipo_corte text;
begin
  select * into v from public.ventas where id = p_venta_id for update;
  if not found then raise exception 'La venta no existe'; end if;
  if v.origen <> 'normal' then raise exception 'Esta deuda anotada se edita desde la Ruta de cobro'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'La venta no tiene ítems'; end if;

  perform set_config('granja.editando_venta', '1', true);
  update public.ventas set fecha = p_fecha, cliente_id = p_cliente_id, observacion = p_observacion, fecha_cobro = p_fecha_cobro
  where id = p_venta_id;
  perform public.borrar_items_venta(p_venta_id);

  for it in select value from jsonb_array_elements(p_items) loop
    v_tipo_corte := nullif(btrim(it ->> 'tipo_corte'), '');
    if v_tipo_corte is not null and v_tipo_corte not in (
      'Costilla', 'Lomo', 'Pancetas', 'Paticas', 'Hueso', 'Cabeza',
      'Pulpa', 'Lomito fino', 'Chuleta', 'Cachetes',
      'Cuello "espinazo"', 'Tóxico', 'Codillo', 'Pernil'
    ) then raise exception 'El tipo de carne seleccionado no es válido'; end if;

    insert into public.venta_items(venta_id, sacrificio_id, canal_id, presentacion, cantidad_cerdos, kilos, precio_kilo, tipo_corte)
    values (p_venta_id, nullif(it ->> 'sacrificio_id', '')::uuid, nullif(it ->> 'canal_id', '')::uuid,
      it ->> 'presentacion', nullif(it ->> 'cantidad_cerdos', '')::integer,
      (it ->> 'kilos')::numeric, (it ->> 'precio_kilo')::numeric, v_tipo_corte);
  end loop;
  perform set_config('granja.editando_venta', '0', true);

  select * into v from public.ventas where id = p_venta_id;
  select coalesce(sum(monto), 0), count(*) into v_pagado, v_npagos from public.pagos_venta where venta_id = p_venta_id;

  if v.tipo_venta = 'contado' then
    if v_npagos = 1 then
      update public.pagos_venta set monto = v.total, metodo = coalesce(p_metodo, metodo), fecha = p_fecha where venta_id = p_venta_id;
    elsif v_pagado <> v.total then
      raise exception 'Esta venta de contado tiene pagos distintos al total; anula los pagos y vuelve a editarla';
    end if;
  else
    if v.total < v_pagado then raise exception 'La venta no puede quedar por debajo de lo ya pagado (%)', v_pagado; end if;
    if v.total - v_pagado > 0 and p_fecha_cobro is null then raise exception 'Escribe la fecha en que acordaron el cobro del saldo'; end if;
  end if;
end
$function$;

commit;
