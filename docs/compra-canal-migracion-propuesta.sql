-- Migración: Compra y venta en canal
-- Proyecto Supabase: cpowajkkhjyfiyqtutrk
-- Rama: feat/redisen-compra-venta-canal
-- PREPARADA PARA APLICACIÓN CONTROLADA.
--
-- Alcance:
-- 1. Agrega tipo_producto nullable; los registros históricos quedan NULL.
-- 2. Agrega una sobrecarga nueva de 9 parámetros; conserva la función original
--    de 8 parámetros y su comportamiento.
-- 3. La nueva función usa SECURITY INVOKER. La clasificación se permite mediante
--    una política UPDATE RLS limitada al GUC transaccional de esta operación.
-- 4. Se valida usuario activo y el acceso EXECUTE queda limitado a authenticated.
--
-- Seguridad:
-- - La función valida public.es_usuario_activo() usando el JWT de la sesión.
-- - La política UPDATE exige usuario activo y el GUC transaccional
--   granja.registrando_compra_canal = '1'. La función lo activa solo alrededor
--   del UPDATE y lo restablece inmediatamente.
-- - La tabla ya tiene política SELECT para usuarios activos; requisito de RLS
--   para que UPDATE pueda localizar la fila.
-- - La función original realiza las validaciones de proveedor, precio, pesos,
--   gastos y pago, y crea compra/canales/pago dentro de la misma transacción.
-- - La función nueva no eleva privilegios ni sustituye la firma original.
--
-- Ejecutar como una única transacción después de revisar esta migración.
-- No modifica ni borra datos históricos.

begin;

-- Precondiciones: no continuar si falta la tabla o la función original exacta.
do $preflight$
begin
  if to_regclass('public.compras_canal') is null then
    raise exception 'No existe public.compras_canal; se cancela la migración';
  end if;

  if to_regprocedure(
    'public.registrar_compra_canal(date,text,numeric,jsonb,numeric,text,numeric,public.metodo_pago)'
  ) is null then
    raise exception 'No existe la función original registrar_compra_canal de 8 parámetros; se cancela la migración';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'compras_canal'
      and policyname = 'usuarios_activos_clasifican_compra_canal'
  ) then
    -- Se crea más adelante. Esta comprobación solo evita confundir una política
    -- existente con la política específica que introduce esta migración.
    null;
  end if;
end
$preflight$;

alter table public.compras_canal
  add column if not exists tipo_producto text;

-- PostgreSQL no admite ADD CONSTRAINT IF NOT EXISTS.
do $constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.compras_canal'::regclass
      and conname = 'compras_canal_tipo_producto_check'
  ) then
    alter table public.compras_canal
      add constraint compras_canal_tipo_producto_check
      check (
        tipo_producto is null
        or tipo_producto in ('canal_entera', 'media_canal', 'cortes')
      );
  end if;
end
$constraint$;

-- La tabla ya tiene SELECT para authenticated; esta política limita UPDATE
-- al breve tramo en que la RPC activa el GUC transaccional.
do $policy$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'compras_canal'
      and policyname = 'usuarios_activos_clasifican_compra_canal'
  ) then
    create policy usuarios_activos_clasifican_compra_canal
      on public.compras_canal
      for update
      to authenticated
      using (
        public.es_usuario_activo()
        and current_setting('granja.registrando_compra_canal', true) = '1'
      )
      with check (
        public.es_usuario_activo()
        and current_setting('granja.registrando_compra_canal', true) = '1'
      );
  end if;
end
$policy$;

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
security invoker
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_compra uuid;
begin
  if not coalesce(public.es_usuario_activo(), false) then
    raise exception 'Usuario no autorizado o inactivo';
  end if;

  if p_tipo_producto is null
     or pg_catalog.btrim(p_tipo_producto) = ''
     or p_tipo_producto not in ('canal_entera', 'media_canal', 'cortes') then
    raise exception 'Selecciona un tipo de producto válido';
  end if;

  -- Llama a la firma original con sus 8 argumentos explícitos.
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

  -- La función original deja el GUC en 0 al terminar sus INSERT.
  -- Se habilita solo para clasificar esta compra mediante la política RLS.
  perform pg_catalog.set_config('granja.registrando_compra_canal', '1', true);

  update public.compras_canal
     set tipo_producto = p_tipo_producto
   where id = v_compra;

  if not found then
    raise exception 'No se pudo actualizar el tipo de producto de la compra %', v_compra;
  end if;

  perform pg_catalog.set_config('granja.registrando_compra_canal', '0', true);

  return v_compra;
end
$function$;

-- La nueva sobrecarga no hereda permisos amplios de PUBLIC.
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

-- REVERSIÓN (solo si la nueva aplicación no se ha usado para crear compras):
-- Ejecutar manualmente como transacción independiente.
-- No elimina compras, canales ni pagos históricos.
--
-- begin;
-- drop function if exists public.registrar_compra_canal(
--   date, text, numeric, jsonb, numeric, text, numeric, public.metodo_pago, text
-- );
-- drop policy if exists usuarios_activos_clasifican_compra_canal on public.compras_canal;
-- alter table public.compras_canal
--   drop constraint if exists compras_canal_tipo_producto_check;
-- alter table public.compras_canal
--   drop column if exists tipo_producto;
-- commit;
