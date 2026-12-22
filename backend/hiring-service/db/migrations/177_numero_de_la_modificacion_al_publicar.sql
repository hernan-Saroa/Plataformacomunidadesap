-- ============================================================================
-- 177 · El número de la modificación se registra al publicar (EFDS-1176)
--
-- MEJ-024 del lote QA #9 (18/12/2026). El área ya no escribe el número ni la
-- fecha de suscripción al subir la minuta firmada: los registra el abogado
-- estructurador en el paso final, con la evidencia de SECOP. Una modificación
-- PERFECCIONADA puede no tenerlos todavía; una PUBLICADA, siempre.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.tramites_modificacion
  DROP CONSTRAINT IF EXISTS ck_tramite_mod_perfeccionada;
ALTER TABLE hiring.tramites_modificacion
  ADD CONSTRAINT ck_tramite_mod_perfeccionada CHECK (
    estado NOT IN ('PERFECCIONADA', 'PUBLICADA') OR perfeccionada_at IS NOT NULL);

ALTER TABLE hiring.tramites_modificacion
  DROP CONSTRAINT IF EXISTS ck_tramite_mod_publicada;
ALTER TABLE hiring.tramites_modificacion
  ADD CONSTRAINT ck_tramite_mod_publicada CHECK (
    estado <> 'PUBLICADA' OR (publicada_at IS NOT NULL AND fecha_publicacion IS NOT NULL
                              AND numero_modificacion IS NOT NULL AND fecha_suscripcion IS NOT NULL));

COMMIT;
