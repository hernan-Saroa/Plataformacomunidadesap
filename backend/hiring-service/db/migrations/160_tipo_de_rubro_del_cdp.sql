-- ============================================================================
-- 160 · Tipo de rubro del CDP (AJU-004 de QA, 01/12/2026)
--
-- El tipo de rubro sale del primer carácter del código: «C» es proyecto de
-- inversión y «A» rubro de funcionamiento. Se guarda con el CDP para que el
-- expediente diga qué se certificó sin volver a interpretar el código.
--
-- Con otro prefijo no hay tipo por omisión: quien carga el CDP elige uno y lo
-- justifica (`tipo_rubro_justificacion`).
--
-- Los CDP que ya existen toman el tipo de su prefijo cuando es C o A; los demás
-- quedan sin tipo, porque nadie lo eligió ni lo justificó.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.cdp
  ADD COLUMN IF NOT EXISTS tipo_rubro varchar(20),
  ADD COLUMN IF NOT EXISTS tipo_rubro_justificacion text;

ALTER TABLE hiring.cdp DROP CONSTRAINT IF EXISTS ck_cdp_tipo_rubro;
ALTER TABLE hiring.cdp
  ADD CONSTRAINT ck_cdp_tipo_rubro CHECK (
    tipo_rubro IS NULL
    OR tipo_rubro IN ('INVERSION', 'FUNCIONAMIENTO', 'SERVICIO_DEUDA', 'OTRO')
  );

COMMENT ON COLUMN hiring.cdp.tipo_rubro IS
  'Tipo del rubro: por el prefijo (C inversión, A funcionamiento) o elegido y justificado si el prefijo es otro (160)';
COMMENT ON COLUMN hiring.cdp.tipo_rubro_justificacion IS
  'Por qué se eligió el tipo cuando el prefijo del rubro no es C ni A (160)';

UPDATE hiring.cdp
   SET tipo_rubro = CASE upper(left(btrim(rubro), 1))
                      WHEN 'C' THEN 'INVERSION'
                      WHEN 'A' THEN 'FUNCIONAMIENTO'
                    END
 WHERE tipo_rubro IS NULL
   AND upper(left(btrim(rubro), 1)) IN ('C', 'A');

COMMIT;
