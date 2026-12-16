-- ============================================================================
-- 171 · Apoyos a la supervisión (EFDS-1161)
--
-- Validación de QA del 14/12/2026 sobre la 8.2: además del supervisor, el
-- ordenador del gasto puede asignar apoyos a la supervisión —jurídico, técnico
-- y financiero—, cada uno con la persona que lo presta. Son opcionales: no
-- todos los contratos los tienen.
--
-- Se guardan con la supervisión vigente, como una lista
-- [{ tipo, nombre, cargo, email }]. Al reasignar al supervisor pasan al nuevo:
-- los apoyos acompañan al contrato, no a la persona relevada. La supervisión
-- relevada conserva los que tenía, para el historial.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.supervisiones_contrato
  ADD COLUMN IF NOT EXISTS apoyos jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN hiring.supervisiones_contrato.apoyos IS
  'Apoyos a la supervisión (171): [{ tipo: JURIDICO|TECNICO|FINANCIERO, nombre, cargo, email }]. Opcionales.';

COMMIT;
