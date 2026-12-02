-- PROPUESTA FINAL: Compra y venta en canal
-- Proyecto Supabase: cpowajkkhjyfiyqtutrk
-- Rama Git: feat/redisen-compra-venta-canal
-- ESTADO: NO EJECUTAR hasta que el usuario confirme que hizo el respaldo
-- y autorice expresamente ejecutar la migración.
--
-- Cambios:
-- 1. Agrega tipo_producto nullable (no altera compras históricas).
-- 2. Agrega una sobrecarga de 9 parámetros para registrar compras nuevas.
-- 3. La sobrecarga valida usuario activo y usa SECURITY DEFINER porque
--    compras_canal tiene RLS habilitado y no tiene política UPDATE.
-- 4. La función original de 8 parámetros se conserva intacta.
--
-- IMPORTANTE:
-- La función original tiene DEFAULT en los parámetros 5 a 8.
-- La llamada interna suministra los 8 argumentos posicionales, por lo que
-- resuelve la firma exacta de 8 parámetros. La nueva firma tiene 9 parámetros
-- y el noveno es obligatorio; el RPC de 9 argumentos no resulta ambiguo.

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
security definer
set search_path = public, pg_temp
as $function$
declare
  v_compra uuid;
begin
  if not coalesce(public.es_usuario_activo(), false) then
    raise exception 'Usuario no autorizado o inactivo';
  end if;

  if p_tipo_producto is null
     or btrim(p_tipo_producto) = ''
     or p_tipo_producto not in ('canal_entera', 'media_canal', 'cortes') then
    raise exception 'Selecciona un tipo de producto válido';
  end if;

  -- Reutiliza íntegramente la función existente de 8 parámetros.
  -- Sus valores DEFAULT no generan ambigüedad: se pasan los 8 argumentos.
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

  if not found then
    raise exception 'No se pudo actualizar el tipo de producto de la compra %', v_compra;
  end if;

  return v_compra;
end
$function$;

-- Elimina permisos heredados de PUBLIC y deniega explícitamente anon.
revoke all on function public.registrar_compra_canal(
  date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
) from public;

revoke all on function public.registrar_compra_canal(
  date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
) from anon;

grant execute on function public.registrar_compra_canal(
  date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
) to authenticated;

commit;

-- REVERSIÓN:
-- Esta reversión elimina únicamente la sobrecarga nueva, la restricción
-- y la columna agregadas por esta migración. No elimina compras ni canales.
--
-- begin;
-- drop function if exists public.registrar_compra_canal(
--   date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
-- );
-- alter table public.compras_canal
--   drop constraint if exists compras_canal_tipo_producto_check;
-- alter table public.compras_canal
--   drop column if exists tipo_producto;
-- commit;
