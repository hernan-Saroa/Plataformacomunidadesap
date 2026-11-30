-- ============================================================================
-- 155 · Los ajustes a los que el Comité sujeta su recomendación
--       (EFDS-1146, AJUSTE-003 de QA, 30/11)
--
-- El Comité de Contratación es asesor: no aprueba, recomienda. Cuando
-- recomienda contratar «sujeto a los ajustes solicitados» el proceso sigue
-- —no se devuelve ni se rechaza—, pero los documentos de la 3.1 tienen que
-- poder ajustarse, por el área o por el equipo jurídico, con traza.
--
-- Hasta ahora la 3.1 quedaba aprobada y cerrada, así que no había dónde
-- cargar las versiones ajustadas. Desde aquí, mientras los ajustes de la
-- última sesión estén pendientes, los documentos de la 3.1 se pueden
-- sustituir; el abogado del proceso los da por atendidos y ahí se cierran.
--
-- Solo se añaden columnas. Las sesiones ya registradas «con condiciones»
-- quedan pendientes, que es lo que dicen: nadie dejó constancia de que se
-- atendieran.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.sesiones_comite_contratacion
  ADD COLUMN IF NOT EXISTS ajustes_atendidos_at  timestamptz,
  ADD COLUMN IF NOT EXISTS ajustes_atendidos_por varchar(200),
  ADD COLUMN IF NOT EXISTS ajustes_nota          text;

COMMENT ON COLUMN hiring.sesiones_comite_contratacion.ajustes_atendidos_at IS
  'Cuándo se dieron por atendidos los ajustes a los que el Comité sujetó su recomendación (155). NULL: pendientes, o la sesión no los pidió.';
COMMENT ON COLUMN hiring.sesiones_comite_contratacion.ajustes_nota IS
  'Cómo se atendieron los ajustes, en palabras de quien los dio por atendidos (155).';

COMMIT;
