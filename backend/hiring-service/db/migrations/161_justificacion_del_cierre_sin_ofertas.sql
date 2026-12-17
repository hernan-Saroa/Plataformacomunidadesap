-- ============================================================================
-- 161 · Justificación del cierre sin ofertas (AJU-008 de QA, 01/12/2026)
--
-- Cerrar la recepción de ofertas (6.1) sin ninguna registrada publica una lista
-- vacía y lleva el proceso a declararse desierto. Desde ahora ese cierre exige
-- explicar por qué no hay ofertas —que no llegó ninguna, no que se olvidó
-- transcribirlas—, y la explicación queda con la recepción.
--
-- Con ofertas el cierre no pide nada más; la columna queda vacía.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.recepciones_ofertas
  ADD COLUMN IF NOT EXISTS justificacion_cierre text;

COMMENT ON COLUMN hiring.recepciones_ofertas.justificacion_cierre IS
  'Por qué se cerró la recepción sin ninguna oferta registrada (161, AJU-008)';

COMMIT;
