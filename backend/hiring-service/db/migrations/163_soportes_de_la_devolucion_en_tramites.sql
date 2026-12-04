-- ============================================================================
-- 163 · Soportes de la devolución en modificaciones y liquidación (04/12/2026)
--
-- En las actividades del proceso, quien devuelve puede adjuntar documentos
-- (el borrador con las marcas, la norma que se cita). En los trámites de
-- modificación y de liquidación y cierre solo se escribía el motivo. Se
-- igualan: devolver (y negar, en la modificación) lleva soportes opcionales.
--
-- Se guardan como documentos del trámite de clase SOPORTE. No son versiones de
-- nada —cada uno es suyo— y el evento de la decisión dice cuáles lleva.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.documentos_tramite_modificacion
  DROP CONSTRAINT IF EXISTS ck_doc_tramite_mod_clase;
ALTER TABLE hiring.documentos_tramite_modificacion
  ADD CONSTRAINT ck_doc_tramite_mod_clase CHECK (clase IN (
    'REQUISITO', 'MINUTA', 'MINUTA_FIRMADA', 'EVIDENCIA_SECOP', 'OTRO', 'SOPORTE'));

ALTER TABLE hiring.documentos_tramite_liquidacion
  DROP CONSTRAINT IF EXISTS ck_doc_tramite_liq_clase;
ALTER TABLE hiring.documentos_tramite_liquidacion
  ADD CONSTRAINT ck_doc_tramite_liq_clase CHECK (clase IN (
    'REQUISITO', 'ACTA', 'ACTA_FIRMADA', 'PAZ_Y_SALVO', 'EVIDENCIA_SECOP', 'SOPORTE'));

COMMIT;
