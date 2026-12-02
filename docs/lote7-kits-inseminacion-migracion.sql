-- Lote 7: kits completos de semen e historial de inseminación.
-- Aplicada en Supabase de producción (proyecto cpowajkkhjyfiyqtutrk) el 2026-12-02, con autorización del usuario.

CREATE TABLE IF NOT EXISTS public.kits_semen_lote7 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raza text NOT NULL CHECK (raza IN ('Pietrain', 'Duroc', 'Belga blanco', 'Large White')),
  proveedor text NOT NULL CHECK (length(btrim(proveedor)) > 0),
  fecha_compra_recepcion date NOT NULL,
  lote_producto text NOT NULL CHECK (length(btrim(lote_producto)) > 0),
  fecha_vencimiento date NOT NULL CHECK (fecha_vencimiento >= fecha_compra_recepcion),
  dosis_recibidas integer NOT NULL CHECK (dosis_recibidas > 0),
  condiciones_conservacion text NOT NULL CHECK (length(btrim(condiciones_conservacion)) > 0 AND char_length(condiciones_conservacion) <= 1000),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.kits_semen_lote7 IS
  'Registro de kits completos de semen por raza para el Lote 7. La existencia se calcula por dosis recibidas menos dosis utilizadas; no hay inventario separado de materiales físicos.';

ALTER TABLE public.kits_semen_lote7 ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ver kits semen lote7"
  ON public.kits_semen_lote7 FOR SELECT TO authenticated
  USING (public.es_usuario_activo());

CREATE POLICY "registrar kits semen lote7"
  ON public.kits_semen_lote7 FOR INSERT TO authenticated
  WITH CHECK (public.es_usuario_activo() AND created_by = auth.uid());

GRANT SELECT, INSERT ON public.kits_semen_lote7 TO authenticated;

CREATE TABLE IF NOT EXISTS public.inseminaciones_lote7 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ciclo_id uuid NOT NULL REFERENCES public.ciclos_reproductivos_lote7(id) ON DELETE RESTRICT,
  kit_id uuid NOT NULL REFERENCES public.kits_semen_lote7(id) ON DELETE RESTRICT,
  fecha date NOT NULL,
  hora time NOT NULL,
  dosis_utilizadas integer NOT NULL CHECK (dosis_utilizadas > 0),
  observaciones text CHECK (observaciones IS NULL OR char_length(observaciones) <= 1000),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.inseminaciones_lote7 IS
  'Cada aplicación de una o más dosis de un kit de semen a una cerda dentro de un ciclo reproductivo del Lote 7.';

ALTER TABLE public.inseminaciones_lote7 ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ver inseminaciones lote7"
  ON public.inseminaciones_lote7 FOR SELECT TO authenticated
  USING (
    public.es_usuario_activo()
    AND EXISTS (
      SELECT 1
      FROM public.ciclos_reproductivos_lote7 cy
      JOIN public.cerdas_lote7 c ON c.id = cy.cerda_id
      WHERE cy.id = inseminaciones_lote7.ciclo_id AND c.lote_id = 7
    )
  );

GRANT SELECT ON public.inseminaciones_lote7 TO authenticated;

ALTER TABLE public.ciclos_reproductivos_lote7
  ADD COLUMN IF NOT EXISTS fecha_diagnostico_gestacion date,
  ADD COLUMN IF NOT EXISTS resultado_gestacion text,
  ADD COLUMN IF NOT EXISTS lechones_vivos integer,
  ADD COLUMN IF NOT EXISTS lechones_muertos integer,
  ADD COLUMN IF NOT EXISTS lechones_momificados integer,
  ADD COLUMN IF NOT EXISTS lechones_destetados integer;

ALTER TABLE public.ciclos_reproductivos_lote7
  ADD CONSTRAINT ciclos_lote7_resultado_gestacion_check
    CHECK (resultado_gestacion IS NULL OR resultado_gestacion IN ('pendiente', 'gestante', 'no_gestante', 'perdida')),
  ADD CONSTRAINT ciclos_lote7_diagnostico_requerido_check
    CHECK (resultado_gestacion IS NULL OR resultado_gestacion = 'pendiente' OR fecha_diagnostico_gestacion IS NOT NULL),
  ADD CONSTRAINT ciclos_lote7_diagnostico_despues_inseminacion_check
    CHECK (fecha_diagnostico_gestacion IS NULL OR fecha_inseminacion IS NULL OR fecha_diagnostico_gestacion >= fecha_inseminacion),
  ADD CONSTRAINT ciclos_lote7_conteos_no_negativos_check
    CHECK ((lechones_vivos IS NULL OR lechones_vivos >= 0) AND (lechones_muertos IS NULL OR lechones_muertos >= 0) AND (lechones_momificados IS NULL OR lechones_momificados >= 0) AND (lechones_destetados IS NULL OR lechones_destetados >= 0)),
  ADD CONSTRAINT ciclos_lote7_destetados_no_superan_vivos_check
    CHECK (lechones_vivos IS NULL OR lechones_destetados IS NULL OR lechones_destetados <= lechones_vivos),
  ADD CONSTRAINT ciclos_lote7_parto_requiere_gestacion_check
    CHECK (fecha_parto IS NULL OR resultado_gestacion = 'gestante'),
  ADD CONSTRAINT ciclos_lote7_parto_despues_diagnostico_check
    CHECK (fecha_parto IS NULL OR fecha_diagnostico_gestacion IS NULL OR fecha_parto >= fecha_diagnostico_gestacion),
  ADD CONSTRAINT ciclos_lote7_conteos_requieren_parto_check
    CHECK (fecha_parto IS NULL OR (lechones_vivos IS NOT NULL AND lechones_muertos IS NOT NULL AND lechones_momificados IS NOT NULL)),
  ADD CONSTRAINT ciclos_lote7_destete_requiere_fecha_check
    CHECK (fecha_destete IS NULL OR lechones_destetados IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_inseminaciones_lote7_ciclo_fecha
  ON public.inseminaciones_lote7 (ciclo_id, fecha, hora);

CREATE INDEX IF NOT EXISTS idx_inseminaciones_lote7_kit
  ON public.inseminaciones_lote7 (kit_id);

CREATE OR REPLACE VIEW public.v_kits_semen_disponibles_lote7
WITH (security_invoker = true)
AS
SELECT
  k.id,
  k.raza,
  k.proveedor,
  k.fecha_compra_recepcion,
  k.lote_producto,
  k.fecha_vencimiento,
  k.dosis_recibidas,
  k.condiciones_conservacion,
  k.created_at,
  k.created_by,
  k.dosis_recibidas - COALESCE(SUM(i.dosis_utilizadas), 0)::integer AS dosis_disponibles,
  CASE
    WHEN k.fecha_vencimiento < public.hoy_co() THEN 'vencido'
    WHEN k.dosis_recibidas - COALESCE(SUM(i.dosis_utilizadas), 0)::integer <= 0 THEN 'agotado'
    ELSE 'disponible'
  END AS estado
FROM public.kits_semen_lote7 k
LEFT JOIN public.inseminaciones_lote7 i ON i.kit_id = k.id
GROUP BY k.id;

GRANT SELECT ON public.v_kits_semen_disponibles_lote7 TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_inseminacion_lote7(
  p_cerda_id uuid,
  p_kit_id uuid,
  p_fecha date,
  p_hora time,
  p_dosis_utilizadas integer,
  p_observaciones text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_cerda public.cerdas_lote7%ROWTYPE;
  v_kit public.kits_semen_lote7%ROWTYPE;
  v_ciclo public.ciclos_reproductivos_lote7%ROWTYPE;
  v_numero_ciclo smallint;
  v_disponibles integer;
  v_inseminacion_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.es_usuario_activo() THEN
    RAISE EXCEPTION 'Usuario no autorizado para registrar inseminaciones.';
  END IF;

  IF p_cerda_id IS NULL OR p_kit_id IS NULL OR p_fecha IS NULL OR p_hora IS NULL
     OR p_dosis_utilizadas IS NULL OR p_dosis_utilizadas <= 0 THEN
    RAISE EXCEPTION 'Completa la cerda, el kit, la fecha, la hora y una cantidad válida de dosis.';
  END IF;

  IF p_observaciones IS NOT NULL AND char_length(p_observaciones) > 1000 THEN
    RAISE EXCEPTION 'Las observaciones no pueden superar 1000 caracteres.';
  END IF;

  IF p_fecha > public.hoy_co() THEN
    RAISE EXCEPTION 'La fecha de inseminación no puede ser futura.';
  END IF;

  SELECT * INTO v_cerda
  FROM public.cerdas_lote7
  WHERE id = p_cerda_id AND lote_id = 7
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La cerda seleccionada no pertenece al Lote 7.';
  END IF;

  SELECT * INTO v_kit
  FROM public.kits_semen_lote7
  WHERE id = p_kit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el kit de semen seleccionado.';
  END IF;

  IF p_fecha < v_kit.fecha_compra_recepcion THEN
    RAISE EXCEPTION 'La fecha de inseminación no puede ser anterior a la recepción del kit.';
  END IF;

  IF p_fecha > v_kit.fecha_vencimiento THEN
    RAISE EXCEPTION 'El kit seleccionado ya estaba vencido en la fecha de inseminación.';
  END IF;

  SELECT v_kit.dosis_recibidas - COALESCE(SUM(i.dosis_utilizadas), 0)::integer
  INTO v_disponibles
  FROM public.inseminaciones_lote7 i
  WHERE i.kit_id = p_kit_id;

  IF v_disponibles < p_dosis_utilizadas THEN
    RAISE EXCEPTION 'Dosis insuficientes. Disponibles: %, solicitadas: %.', v_disponibles, p_dosis_utilizadas;
  END IF;

  SELECT * INTO v_ciclo
  FROM public.ciclos_reproductivos_lote7
  WHERE cerda_id = p_cerda_id
  ORDER BY numero_ciclo DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND
     OR v_ciclo.resultado_gestacion IN ('no_gestante', 'perdida')
     OR (v_ciclo.fecha_parto IS NOT NULL AND v_ciclo.fecha_destete IS NOT NULL) THEN
    SELECT COALESCE(MAX(numero_ciclo), 0) + 1
    INTO v_numero_ciclo
    FROM public.ciclos_reproductivos_lote7
    WHERE cerda_id = p_cerda_id;

    INSERT INTO public.ciclos_reproductivos_lote7 (
      cerda_id, numero_ciclo, fecha_inseminacion, resultado_gestacion, created_by
    )
    VALUES (
      p_cerda_id, v_numero_ciclo, p_fecha, 'pendiente', auth.uid()
    )
    RETURNING * INTO v_ciclo;
  ELSIF v_ciclo.fecha_parto IS NOT NULL AND v_ciclo.fecha_destete IS NULL THEN
    RAISE EXCEPTION 'Registra primero el destete de esta camada antes de iniciar un nuevo ciclo.';
  ELSIF v_ciclo.resultado_gestacion = 'gestante' THEN
    RAISE EXCEPTION 'Esta cerda tiene una gestación en seguimiento. Registra el parto y el destete antes de iniciar otro ciclo.';
  ELSE
    UPDATE public.ciclos_reproductivos_lote7
    SET fecha_inseminacion = COALESCE(fecha_inseminacion, p_fecha)
    WHERE id = v_ciclo.id;
  END IF;

  INSERT INTO public.inseminaciones_lote7 (
    ciclo_id, kit_id, fecha, hora, dosis_utilizadas, observaciones, created_by
  )
  VALUES (
    v_ciclo.id, p_kit_id, p_fecha, p_hora, p_dosis_utilizadas, NULLIF(btrim(p_observaciones), ''), auth.uid()
  )
  RETURNING id INTO v_inseminacion_id;

  RETURN v_inseminacion_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_inseminacion_lote7(uuid, uuid, date, time, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_inseminacion_lote7(uuid, uuid, date, time, integer, text) TO authenticated;

COMMENT ON FUNCTION public.registrar_inseminacion_lote7(uuid, uuid, date, time, integer, text) IS
  'Registra una inseminación del Lote 7, valida usuario activo, cerda, vencimiento y disponibilidad, y crea o reutiliza el ciclo reproductivo dentro de una transacción.';
