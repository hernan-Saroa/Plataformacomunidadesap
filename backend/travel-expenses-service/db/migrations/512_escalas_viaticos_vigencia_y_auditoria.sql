SET client_encoding = 'UTF8';

-- ============================================================================
-- Migration: 512_escalas_viaticos_vigencia_y_auditoria.sql
-- Created: 2026-12-09
-- Description: EFDS-1313 — Parametrización de escalas de viáticos:
--   1. Agrega fechas de vigencia (vigencia_desde, vigencia_hasta) a
--      travel_expenses.escalas_viaticos y completa registros existentes.
--   2. Agrega trazabilidad de usuario y fecha (creado_por, actualizado_por,
--      actualizado_en) en travel_expenses.escalas_viaticos.
--   3. Crea tabla inmutable travel_expenses.escalas_viaticos_auditoria para
--      registrar historial completo de cambios (quién, cuándo y qué cambió).
-- ============================================================================

ALTER TABLE travel_expenses.escalas_viaticos
  ADD COLUMN IF NOT EXISTS vigencia_desde DATE NULL,
  ADD COLUMN IF NOT EXISTS vigencia_hasta DATE NULL,
  ADD COLUMN IF NOT EXISTS creado_por VARCHAR(150) NULL,
  ADD COLUMN IF NOT EXISTS actualizado_por VARCHAR(150) NULL,
  ADD COLUMN IF NOT EXISTS actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

-- Backfill idempotente para escalas existentes sin rango de fechas o trazabilidad
UPDATE travel_expenses.escalas_viaticos
SET
  vigencia_desde = COALESCE(vigencia_desde, make_date(ano_vigencia, 1, 1)),
  vigencia_hasta = COALESCE(vigencia_hasta, make_date(ano_vigencia, 12, 31)),
  creado_por = COALESCE(creado_por, 'Sistema'),
  actualizado_en = COALESCE(actualizado_en, creado_en, CURRENT_TIMESTAMP)
WHERE vigencia_desde IS NULL
   OR creado_por IS NULL
   OR actualizado_en IS NULL;

CREATE INDEX IF NOT EXISTS idx_escalas_vigencia_fechas
  ON travel_expenses.escalas_viaticos (vigencia_desde, vigencia_hasta);

-- Tabla de auditoría histórica de cambios sobre escalas de viáticos
CREATE TABLE IF NOT EXISTS travel_expenses.escalas_viaticos_auditoria (
  id SERIAL PRIMARY KEY,
  escala_id INT NOT NULL REFERENCES travel_expenses.escalas_viaticos(id) ON DELETE CASCADE,
  accion VARCHAR(30) NOT NULL,
  usuario_modificador VARCHAR(150) NOT NULL,
  fecha_cambio TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  datos_anteriores JSONB NULL,
  datos_nuevos JSONB NULL,
  descripcion TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_escalas_auditoria_escala_fecha
  ON travel_expenses.escalas_viaticos_auditoria (escala_id, fecha_cambio DESC);

CREATE INDEX IF NOT EXISTS idx_escalas_auditoria_fecha
  ON travel_expenses.escalas_viaticos_auditoria (fecha_cambio DESC);
