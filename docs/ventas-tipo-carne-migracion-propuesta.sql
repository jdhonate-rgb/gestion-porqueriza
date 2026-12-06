-- Migración aplicada: clasificación de cortes en Ventas.
-- Proyecto Supabase: cpowajkkhjyfiyqtutrk
-- Estado: APLICADA en producción el 2026-12-06 y verificada.
--
-- Alcance:
-- 1. Agrega venta_items.tipo_corte (nullable para conservar ventas históricas).
-- 2. Limita los valores a la lista solicitada por el cliente.
-- 3. Actualiza crear_venta y editar_venta para guardar el tipo de carne en cada ítem.
-- 4. No cambia las vistas ni los triggers de inventario: cada origen sigue siendo
--    un registro independiente y la distribución se envía como varios ítems.
--
-- Seguridad y compatibilidad:
-- - CREATE OR REPLACE conserva la identidad y los permisos actuales de las RPC.
-- - Se conserva LANGUAGE plpgsql y search_path = public, pg_temp.
-- - No se usa SECURITY DEFINER ni se elevan privilegios.
-- - Las ventas históricas quedan con tipo_corte NULL y se muestran como
--   "Sin clasificar". Las nuevas ventas exigen clasificación desde la interfaz.
-- - En editar_venta se permite NULL para no obligar a reclasificar registros
--   históricos durante una edición.
--
-- Registro de aplicación:
-- - Se verificó la firma real de ambas RPC antes de aplicar.
-- - Se conservó SECURITY INVOKER, search_path y permisos EXECUTE existentes.
-- - Tras aplicar, se verificó la columna, CHECK, RLS y permisos de RPC.
-- - crear_venta y editar_venta: SECURITY INVOKER; anon sin EXECUTE;
--   authenticated con EXECUTE.
-- - 20 ítems históricos permanecen NULL (Sin clasificar); no se alteraron datos.
-- - No se modificaron triggers ni vistas de inventario.
-- La interfaz aún no está desplegada; fusionar y desplegar requiere autorización.

begin;

do $preflight$
begin
  if to_regclass('public.venta_items') is null then
    raise exception 'No existe public.venta_items; se cancela la migración';
  end if;
  if to_regprocedure('public.crear_venta(date,uuid,text,jsonb,public.metodo_pago,text,date,numeric)') is null then
    raise exception 'No existe la función crear_venta esperada; se cancela la migración';
  end if;
  if to_regprocedure('public.editar_venta(uuid,date,uuid,jsonb,date,text,public.metodo_pago)') is null then
    raise exception 'No existe la función editar_venta esperada; se cancela la migración';
  end if;
end
$preflight$;

alter table public.venta_items
  add column if not exists tipo_corte text;

do $constraint$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.venta_items'::regclass
      and conname = 'venta_items_tipo_corte_check'
  ) then
    alter table public.venta_items
      add constraint venta_items_tipo_corte_check
      check (
        tipo_corte is null
        or tipo_corte in (
          'Costilla', 'Lomo', 'Pancetas', 'Paticas', 'Hueso', 'Cabeza',
          'Pulpa', 'Lomito fino', 'Chuleta', 'Cachetes',
          'Cuello "espinazo"', 'Tóxico', 'Codillo'
        )
      );
  end if;
end
$constraint$;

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
  if p_tipo_venta not in ('contado', 'credito') then
    raise exception 'El tipo de venta debe ser de contado o a crédito';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene ítems';
  end if;
  if p_tipo_venta = 'contado' and p_metodo is null then
    raise exception 'Una venta de contado necesita método de pago';
  end if;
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
      'Cuello "espinazo"', 'Tóxico', 'Codillo'
    ) then
      raise exception 'Selecciona un tipo de carne válido para cada ítem';
    end if;

    insert into public.venta_items(
      venta_id, sacrificio_id, canal_id, presentacion, cantidad_cerdos,
      kilos, precio_kilo, tipo_corte
    )
    values (
      v_id,
      nullif(it ->> 'sacrificio_id', '')::uuid,
      nullif(it ->> 'canal_id', '')::uuid,
      it ->> 'presentacion',
      nullif(it ->> 'cantidad_cerdos', '')::integer,
      (it ->> 'kilos')::numeric,
      (it ->> 'precio_kilo')::numeric,
      v_tipo_corte
    );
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
    if v_total - v_abono > 0 and p_fecha_cobro is null then
      raise exception 'Escribe la fecha en que acordaron el cobro del saldo';
    end if;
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
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene ítems';
  end if;

  perform set_config('granja.editando_venta', '1', true);
  update public.ventas set fecha = p_fecha, cliente_id = p_cliente_id,
    observacion = p_observacion, fecha_cobro = p_fecha_cobro
  where id = p_venta_id;
  perform public.borrar_items_venta(p_venta_id);

  for it in select value from jsonb_array_elements(p_items) loop
    v_tipo_corte := nullif(btrim(it ->> 'tipo_corte'), '');
    if v_tipo_corte is not null and v_tipo_corte not in (
      'Costilla', 'Lomo', 'Pancetas', 'Paticas', 'Hueso', 'Cabeza',
      'Pulpa', 'Lomito fino', 'Chuleta', 'Cachetes',
      'Cuello "espinazo"', 'Tóxico', 'Codillo'
    ) then
      raise exception 'El tipo de carne seleccionado no es válido';
    end if;

    insert into public.venta_items(
      venta_id, sacrificio_id, canal_id, presentacion, cantidad_cerdos,
      kilos, precio_kilo, tipo_corte
    )
    values (
      p_venta_id,
      nullif(it ->> 'sacrificio_id', '')::uuid,
      nullif(it ->> 'canal_id', '')::uuid,
      it ->> 'presentacion',
      nullif(it ->> 'cantidad_cerdos', '')::integer,
      (it ->> 'kilos')::numeric,
      (it ->> 'precio_kilo')::numeric,
      v_tipo_corte
    );
  end loop;
  perform set_config('granja.editando_venta', '0', true);

  select * into v from public.ventas where id = p_venta_id;
  select coalesce(sum(monto), 0), count(*) into v_pagado, v_npagos
    from public.pagos_venta where venta_id = p_venta_id;

  if v.tipo_venta = 'contado' then
    if v_npagos = 1 then
      update public.pagos_venta set monto = v.total, metodo = coalesce(p_metodo, metodo), fecha = p_fecha
      where venta_id = p_venta_id;
    elsif v_pagado <> v.total then
      raise exception 'Esta venta de contado tiene pagos distintos al total; anula los pagos y vuelve a editarla';
    end if;
  else
    if v.total < v_pagado then raise exception 'La venta no puede quedar por debajo de lo ya pagado (%)', v_pagado; end if;
    if v.total - v_pagado > 0 and p_fecha_cobro is null then
      raise exception 'Escribe la fecha en que acordaron el cobro del saldo';
    end if;
  end if;
end
$function$;

commit;

-- REVERSIÓN (solo si la nueva interfaz no se ha usado):
-- La reversión debe coordinarse con el código de la aplicación.
-- Primero se deben restaurar las definiciones anteriores de crear_venta y
-- editar_venta; después:
--
-- begin;
-- alter table public.venta_items drop constraint if exists venta_items_tipo_corte_check;
-- alter table public.venta_items drop column if exists tipo_corte;
-- commit;
--
-- No ejecutar la reversión si existen ventas nuevas clasificadas, salvo que
-- se haya exportado previamente esa información.
