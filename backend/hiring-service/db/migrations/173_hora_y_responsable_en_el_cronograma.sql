-- ============================================================================
-- 173 · Hora y responsable en las actividades del cronograma (EFDS-1150)
--
-- BUG-012 de QA (03/12/2026): la actividad personalizada del cronograma pide
-- nombre, fecha y hora de inicio, fecha y hora de fin, y responsable u
-- observación. La observación ya existía (`nota`); faltaban las horas y el
-- responsable. Sirven también para las actividades del flujo: una audiencia o
-- un cierre tienen hora.
--
-- Opcionales: sin hora, la actividad es de día completo, como hasta ahora. El
-- responsable es texto libre: puede ser alguien sin cuenta en la plataforma.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.cronograma_actividades
  ADD COLUMN IF NOT EXISTS hora_inicio  time,
  ADD COLUMN IF NOT EXISTS hora_fin     time,
  ADD COLUMN IF NOT EXISTS responsable  varchar(200);

COMMENT ON COLUMN hiring.cronograma_actividades.hora_inicio IS 'Hora de inicio, opcional (173).';
COMMENT ON COLUMN hiring.cronograma_actividades.hora_fin IS 'Hora de fin, opcional (173).';
COMMENT ON COLUMN hiring.cronograma_actividades.responsable IS 'Quién responde por la actividad, texto libre (173).';

COMMIT;
