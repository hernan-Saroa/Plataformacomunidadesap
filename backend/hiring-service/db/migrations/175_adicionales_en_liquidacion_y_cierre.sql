-- ============================================================================
-- 175 · Documentos adicionales en la liquidación y el cierre (EFDS-1172)
--
-- BUG-018 del lote QA #7 (15/12/2026). La modificación ya admitía «Añadir
-- documentos adicionales» (MEJ-006, 163): lo que ninguna fila de la lista
-- pide. La liquidación y el cierre no: su tabla de documentos no tenía la
-- clase OTRO. Desde aquí la tienen, con la misma regla —no cuentan para
-- radicar, los retira quien los cargó y se conservan no vigentes—.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.documentos_tramite_liquidacion
  DROP CONSTRAINT IF EXISTS ck_doc_tramite_liq_clase;
ALTER TABLE hiring.documentos_tramite_liquidacion
  ADD CONSTRAINT ck_doc_tramite_liq_clase CHECK (clase IN (
    'REQUISITO', 'ACTA', 'ACTA_FIRMADA', 'PAZ_Y_SALVO', 'EVIDENCIA_SECOP', 'SOPORTE', 'OTRO'));

COMMIT;
