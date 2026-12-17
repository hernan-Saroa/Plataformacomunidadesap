-- =============================================================================
-- 176 · Correos de la 8.3: solicitud del RP y aviso de inicio al publicador
-- Lote QA #8 (EFDS-1163), MEJ-021 y MEJ-022.
--
-- Dos buzones nuevos en Configuración › Correos institucionales, sin correo
-- hasta que Contratación los llene:
--   · PRESUPUESTO_RP      — el grupo de Presupuesto, que recibe la solicitud del
--                           RP. La 8.3 lo propone y se puede cambiar al enviar.
--   · PUBLICADOR_CONTRATOS — quien publica el contrato, que recibe con el
--                           contratista el aviso de la fecha de inicio (solo
--                           Contratación Directa – Persona Natural), en un
--                           correo aparte del de Presupuesto.
--
-- Idempotente.
-- =============================================================================

BEGIN;

INSERT INTO hiring.correos_institucionales (clave, correo, descripcion)
VALUES
  ('PRESUPUESTO_RP', NULL,
   'Grupo de Presupuesto: recibe la solicitud del registro presupuestal desde la 8.3. Al enviar se puede cambiar o agregar otros'),
  ('PUBLICADOR_CONTRATOS', NULL,
   'Publicador de contratos: recibe con el contratista el aviso de la fecha de inicio desde la 8.3 (solo Contratación Directa - Persona Natural)')
ON CONFLICT (clave) DO NOTHING;

COMMIT;
