-- ============================================================================
-- 170 · Fecha de finalización de la ejecución en el acta de inicio (EFDS-1167)
--
-- MEJ-016 del lote QA #6 (07/12/2026). La reunión de inicio (9.1) fijaba el
-- primer día de ejecución, pero el último solo se deducía del plazo pactado.
-- Ahora se registra junto al inicio: la pantalla la propone (inicio + plazo de
-- la 8.1) y quien registra la corrige si la minuta dice otra cosa. Desde ella
-- se recalcula plazo_dias, del que salen las alertas, la liquidación y las
-- estadísticas; las prórrogas lo siguen moviendo como antes.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.actas_inicio
  ADD COLUMN IF NOT EXISTS fecha_fin_ejecucion date;

COMMENT ON COLUMN hiring.actas_inicio.fecha_fin_ejecucion IS
  'Último día de ejecución registrado con la reunión de inicio (170). Las prórrogas posteriores van en contratos.plazo_dias.';

COMMIT;
