-- ============================================================================
-- 167 · CDP obligatorio en el estudio previo de Persona Natural (EFDS-1148)
--
-- MEJ-013 del lote QA #6 (07/12/2026). En Contratación Directa – Persona
-- Natural (165) el área radica el CDP con el estudio previo, y los abogados lo
-- revisan como parte del expediente: sin él, el estudio previo no se envía a
-- revisión. La modalidad no tiene etapa 4, así que el CDP de la 3.1 es el que
-- queda para el registro presupuestal (8.3), sin volver a cargarlo.
--
-- La exigencia vive en `cdp_antes_de_radicar` desde la 100 y se cambia en
-- Configuración; esto la deja encendida por defecto para la nueva modalidad.
--
-- Idempotente.
-- ============================================================================

BEGIN;

INSERT INTO hiring.cdp_antes_de_radicar (modalidad, obligatorio, fundamento, confirmado, actualizado_por)
VALUES (
  'CONTRATACION_DIRECTA_PN',
  true,
  'Lote QA #6 (MEJ-013, 07/12/2026): en Contratación Directa – Persona Natural el área radica el CDP con el estudio previo y los abogados lo revisan.',
  true,
  'migracion-167'
)
ON CONFLICT (modalidad) DO UPDATE
   SET obligatorio = true,
       fundamento = EXCLUDED.fundamento,
       confirmado = true,
       actualizado_por = EXCLUDED.actualizado_por,
       updated_at = now()
 WHERE hiring.cdp_antes_de_radicar.actualizado_por IS DISTINCT FROM 'migracion-167'
   AND hiring.cdp_antes_de_radicar.obligatorio = false
   AND hiring.cdp_antes_de_radicar.actualizado_por IS NULL;

COMMIT;
