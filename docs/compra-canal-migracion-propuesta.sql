-- PROPUESTA: Compra y venta en canal
-- Proyecto: cpowajkkhjyfiyqtutrk
-- Estado: NO EJECUTAR hasta aprobación expresa del usuario.
-- Objetivo: clasificar nuevas compras sin alterar compras históricas ni tablas de inventario.

begin;

alter table public.compras_canal
  add column if not exists tipo_producto text;

alter table public.compras_canal
  add constraint compras_canal_tipo_producto_check
  check (
    tipo_producto is null
    or tipo_producto in ('canal_entera', 'media_canal', 'cortes')
  );

create or replace function public.registrar_compra_canal(
  p_fecha date,
  p_proveedor text,
  p_precio_compra_kilo numeric,
  p_pesos jsonb,
  p_gastos_adicionales numeric,
  p_observacion text,
  p_pago_inicial numeric,
  p_metodo public.metodo_pago,
  p_tipo_producto text
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_compra uuid;
begin
  if p_tipo_producto not in ('canal_entera', 'media_canal', 'cortes') then
    raise exception 'Selecciona un tipo de producto válido';
  end if;

  -- Reutiliza la función actual: conserva validaciones, pagos iniciales,
  -- creación de canales y cálculo de costo unitario.
  v_compra := public.registrar_compra_canal(
    p_fecha,
    p_proveedor,
    p_precio_compra_kilo,
    p_pesos,
    coalesce(p_gastos_adicionales, 0),
    p_observacion,
    coalesce(p_pago_inicial, 0),
    p_metodo
  );

  update public.compras_canal
     set tipo_producto = p_tipo_producto
   where id = v_compra;

  return v_compra;
end
$function$;

revoke all on function public.registrar_compra_canal(
  date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
) from public;

grant execute on function public.registrar_compra_canal(
  date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
) to authenticated;

commit;

-- REVERSIÓN (ejecutar solo si se decide volver atrás):
-- begin;
-- drop function if exists public.registrar_compra_canal(
--   date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
-- );
-- alter table public.compras_canal
--   drop constraint if exists compras_canal_tipo_producto_check;
-- alter table public.compras_canal
--   drop column if exists tipo_producto;
-- commit;
