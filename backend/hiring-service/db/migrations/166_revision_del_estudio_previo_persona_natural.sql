-- ============================================================================
-- 166 · Revisión del estudio previo sin revisor de mercado en Persona Natural
--       (EFDS-1925, MEJ-012 del lote QA #6)
--
-- En Contratación Directa – Persona Natural (165) no hay estudio de sector y
-- de mercado que revisar. La cadena «Revisión del estudio previo» pone en su
-- primer escalón al abogado estructurador junto con el revisor de estudios de
-- sector y de mercado, así que la 3.1 de Persona Natural se quedaba esperando
-- a alguien que no tiene nada que decir.
--
-- Los revisores por modalidad ya se configuran con lo que existe: en cada
-- versión del flujo, una actividad puede tener una cadena propia por
-- modalidad (111). Esta migración deja eso como lo por defecto:
--
--   1. Crea la cadena «Revisión del estudio previo – Persona Natural» a partir
--      de la general: le quita el puesto de revisor de mercado y descarta el
--      escalón que queda vacío o que solo repite a quien vuelve a decidir más
--      adelante. Con la general de hoy queda:
--
--        1 · Abogado revisor        · aprueba (deja observaciones)
--        2 · Abogado estructurador  · aprueba o devuelve al área; corrige
--        3 · Jefe (Directora)       · aprueba, niega o devuelve al área o a
--                                     los escalones 1 y 2
--
--      Las devoluciones a escalones se renumeran con los que quedan.
--   2. Asigna esa cadena a la 3.1 de Persona Natural en la versión activa del
--      flujo y en el borrador, si lo hay. Las versiones que vengan después la
--      heredan como cualquier otra fila.
--
-- Como el revisor de mercado ya no aprueba nada en Persona Natural, la 3.3 no
-- pide designarlo (la 165 hace que la 3.3 solo enseñe los puestos que la
-- modalidad usa).
--
-- No toca una cadena con ese nombre si ya existe, ni la 3.1 de Persona Natural
-- si alguien ya le puso su propia aprobación.
--
-- Idempotente.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  general      hiring.cadenas_aprobacion%ROWTYPE;
  mercado      text;
  escalones    jsonb := '[]'::jsonb;
  quedan       int[] := '{}';
  e            jsonb;
  i            int;
  j            int;
  puestos      jsonb;
  despues      jsonb;
  nueva_id     uuid;
  renumerados  jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM hiring.cadenas_aprobacion
              WHERE nombre = 'Revisión del estudio previo – Persona Natural') THEN
    RETURN;
  END IF;

  SELECT * INTO general FROM hiring.cadenas_aprobacion
   WHERE nombre = 'Revisión del estudio previo' AND activa
   ORDER BY created_at LIMIT 1;
  IF NOT FOUND THEN
    RAISE NOTICE '166: no hay cadena «Revisión del estudio previo»; nada que copiar';
    RETURN;
  END IF;

  SELECT id::text INTO mercado FROM hiring.puestos_proceso
   WHERE lower(nombre) = lower('Revisor estudios de sector y de mercado')
   ORDER BY activo DESC LIMIT 1;

  -- Qué escalones quedan: sin el revisor de mercado, ni vacíos, ni los que
  -- solo repiten puestos que deciden otra vez más adelante.
  FOR i IN 1 .. jsonb_array_length(general.escalones) LOOP
    e := general.escalones -> (i - 1);
    puestos := COALESCE((SELECT jsonb_agg(p) FROM jsonb_array_elements(e -> 'puestos') p
                          WHERE p #>> '{}' IS DISTINCT FROM mercado), '[]'::jsonb);

    IF jsonb_array_length(puestos) = 0
       AND COALESCE(jsonb_array_length(e -> 'roles'), 0) = 0
       AND COALESCE(jsonb_array_length(e -> 'personas'), 0) = 0
       AND COALESCE(jsonb_array_length(e -> 'papeles'), 0) = 0 THEN
      CONTINUE;
    END IF;

    IF jsonb_array_length(puestos) > 0
       AND COALESCE(jsonb_array_length(e -> 'roles'), 0) = 0
       AND COALESCE(jsonb_array_length(e -> 'personas'), 0) = 0 THEN
      SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO despues
        FROM jsonb_array_elements(general.escalones) WITH ORDINALITY t(x, n)
       WHERE n > i;
      IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(puestos) p
         WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(despues) d,
                                         jsonb_array_elements(d -> 'puestos') q
                            WHERE q = p)
      ) THEN
        CONTINUE;
      END IF;
    END IF;

    quedan := quedan || i;
    escalones := escalones || jsonb_build_array(
      CASE WHEN e ? 'puestos' THEN jsonb_set(e, '{puestos}', puestos) ELSE e END);
  END LOOP;

  IF jsonb_array_length(escalones) = 0 THEN
    RAISE NOTICE '166: la cadena general quedaría sin escalones; no se crea';
    RETURN;
  END IF;

  -- Las devoluciones a escalones, con la numeración nueva (1 = el primero).
  FOR j IN 1 .. jsonb_array_length(escalones) LOOP
    e := escalones -> (j - 1);
    IF e ? 'devuelveAEscalones' THEN
      SELECT COALESCE(jsonb_agg(array_position(quedan, d::int) ORDER BY d::int), '[]'::jsonb)
        INTO renumerados
        FROM jsonb_array_elements_text(e -> 'devuelveAEscalones') d
       WHERE array_position(quedan, d::int) IS NOT NULL
         AND array_position(quedan, d::int) < j;
      escalones := jsonb_set(escalones, ARRAY[(j - 1)::text, 'devuelveAEscalones'], renumerados);
    END IF;
  END LOOP;

  INSERT INTO hiring.cadenas_aprobacion
    (nombre, descripcion, escalones, permite_mismo_aprobador, activa, al_corregir, created_by, updated_by)
  VALUES (
    'Revisión del estudio previo – Persona Natural',
    'La revisión del estudio previo sin revisor de estudios de sector y de mercado: en Contratación Directa – Persona Natural no hay estudio de mercado que revisar (lote QA #6, MEJ-012).',
    escalones, general.permite_mismo_aprobador, true, general.al_corregir, 'migracion-166', 'migracion-166')
  RETURNING id INTO nueva_id;

  INSERT INTO hiring.flujo_asignaciones (version_id, numeral, modalidad, aprobacion, updated_by)
  SELECT v.id, '3.1', 'CONTRATACION_DIRECTA_PN',
         jsonb_build_object('tipo', 'CADENA', 'cadenaId', nueva_id::text), 'migracion-166'
    FROM hiring.flujo_versiones v
   WHERE v.estado IN ('ACTIVA', 'BORRADOR')
  ON CONFLICT (version_id, numeral, COALESCE(modalidad, ''::character varying))
  DO UPDATE SET aprobacion = EXCLUDED.aprobacion, updated_by = EXCLUDED.updated_by, updated_at = now()
   WHERE hiring.flujo_asignaciones.aprobacion IS NULL;
END $$;

COMMIT;
