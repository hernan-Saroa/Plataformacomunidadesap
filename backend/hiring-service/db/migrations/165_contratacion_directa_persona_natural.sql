-- ============================================================================
-- 165 · Contratación Directa – Persona Natural, modalidad propia (EFDS-1187)
--
-- MEJ-011 del lote QA #6 (07/12/2026). Toda la contratación directa iba en una
-- sola modalidad, y por eso no se podían configurar aparte los contratos de
-- prestación de servicios profesionales y de apoyo a la gestión con persona
-- natural (PSPAG): su CDP obligatorio en el estudio previo, sus revisores y
-- sus etapas. Desde aquí son dos modalidades:
--
--   · CONTRATACION_DIRECTA     — la general: interadministrativos,
--                                arrendamientos, urgencia, etc.
--   · CONTRATACION_DIRECTA_PN  — Contratación Directa – Persona Natural.
--
-- Etapas de la nueva, como las fija el documento de QA:
--
--   · Etapa 3: solo la 3.1, la 3.3 y la 3.4. No van la causal (3.6) ni el
--     comité (3.7); la 3.2 y la 3.5 ya viven dentro de la 3.1.
--   · Etapas 4 a 7: no aplican. El CDP se carga en la 3.1 (166-167) y no hay
--     convocatoria, evaluación ni acto de adjudicación: la 8.1 parte del
--     estudio previo.
--   · Etapas 8, 9 y 10: todas sus actividades.
--
-- El resto de la configuración de la directa se copia a la nueva para que
-- arranque igual y se ajuste desde Configuración: documentos requeridos y
-- formatos, reglas de la 3.1, CDP antes de radicar y lo que la versión activa
-- y el borrador del flujo digan propio de la directa. Los documentos que son
-- de una sola de las dos se separan por su formato del SIG:
--
--   · BS-FO-046 (estudio previo de PSPAG)        → solo Persona Natural.
--   · BS-FO-048 (estudio previo de directa
--     diferente a PSPAG con persona natural)    → solo la general.
--
-- Los procesos que ya existen siguen en la modalidad general: cambiarlos de
-- modalidad a mitad de camino les cambiaría las etapas que ya recorrieron.
--
-- El PAA reconoce «Contratación directa – persona natural» y sus variantes.
--
-- Idempotente.
-- ============================================================================

BEGIN;

-- ============================================================ modalidad --

INSERT INTO hiring.modalidades (codigo, nombre, orden, activa, determinada_por_cuantia)
VALUES ('CONTRATACION_DIRECTA_PN', 'Contratación Directa – Persona Natural', 115, true, false)
ON CONFLICT (codigo) DO NOTHING;

-- ================================================== etapas que no aplican --

INSERT INTO hiring.actividades_excluidas (numeral, modalidad, motivo)
SELECT a.numeral,
       'CONTRATACION_DIRECTA_PN',
       CASE
         WHEN a.etapa = 3 THEN
           'En Contratación Directa – Persona Natural la etapa 3 solo recorre la 3.1, la 3.3 y la 3.4 (lote QA #6, MEJ-011)'
         WHEN a.etapa = 4 THEN
           'En Contratación Directa – Persona Natural el CDP se carga en el estudio previo (3.1): no hay etapa 4'
         ELSE
           'Contratación Directa – Persona Natural pasa del estudio previo al contrato: no recorre las etapas 4 a 7 (lote QA #6, MEJ-011)'
       END
  FROM hiring.actividades a
 WHERE (a.etapa = 3 AND a.numeral NOT IN ('3.1', '3.3', '3.4'))
    OR a.etapa BETWEEN 4 AND 7
ON CONFLICT (numeral, modalidad) DO NOTHING;

-- Lo que la directa excluye fuera de esas etapas, si algo, también.
INSERT INTO hiring.actividades_excluidas (numeral, modalidad, motivo)
SELECT e.numeral, 'CONTRATACION_DIRECTA_PN', e.motivo
  FROM hiring.actividades_excluidas e
  JOIN hiring.actividades a ON a.numeral = e.numeral
 WHERE e.modalidad = 'CONTRATACION_DIRECTA'
   AND a.etapa NOT BETWEEN 3 AND 7
ON CONFLICT (numeral, modalidad) DO NOTHING;

-- ================================================ configuración copiada --

-- Salvedades de la matriz en las actividades que sí recorre.
INSERT INTO hiring.actividades_salvedad (numeral, modalidad, variante, nota)
SELECT s.numeral, 'CONTRATACION_DIRECTA_PN', s.variante, s.nota
  FROM hiring.actividades_salvedad s
 WHERE s.modalidad = 'CONTRATACION_DIRECTA'
   AND NOT EXISTS (SELECT 1 FROM hiring.actividades_excluidas e
                    WHERE e.modalidad = 'CONTRATACION_DIRECTA_PN' AND e.numeral = s.numeral)
   AND NOT EXISTS (SELECT 1 FROM hiring.actividades_salvedad x
                    WHERE x.modalidad = 'CONTRATACION_DIRECTA_PN' AND x.numeral = s.numeral);

-- Reglas de actividad vigentes (p. ej. la causal obligatoria en la 3.1).
INSERT INTO hiring.reglas_actividad
  (numeral, modalidad, tipo, config, mensaje, orden, vigente_desde, vigente_hasta, condiciones, acciones, conector)
SELECT r.numeral, 'CONTRATACION_DIRECTA_PN', r.tipo, r.config, r.mensaje, r.orden, r.vigente_desde,
       r.vigente_hasta, r.condiciones, r.acciones, r.conector
  FROM hiring.reglas_actividad r
 WHERE r.modalidad = 'CONTRATACION_DIRECTA'
   AND (r.vigente_hasta IS NULL OR r.vigente_hasta > now())
   AND NOT EXISTS (SELECT 1 FROM hiring.actividades_excluidas e
                    WHERE e.modalidad = 'CONTRATACION_DIRECTA_PN' AND e.numeral = r.numeral)
   AND NOT EXISTS (SELECT 1 FROM hiring.reglas_actividad x
                    WHERE x.modalidad = 'CONTRATACION_DIRECTA_PN' AND x.numeral = r.numeral
                      AND x.tipo = r.tipo AND x.config = r.config);

-- CDP antes de radicar: lo mismo que la directa; la 167 lo vuelve obligatorio.
INSERT INTO hiring.cdp_antes_de_radicar (modalidad, obligatorio, fundamento, confirmado)
SELECT 'CONTRATACION_DIRECTA_PN', c.obligatorio, c.fundamento, c.confirmado
  FROM hiring.cdp_antes_de_radicar c
 WHERE c.modalidad = 'CONTRATACION_DIRECTA'
ON CONFLICT (modalidad) DO NOTHING;

-- Lo que el flujo dice propio de la directa, en la activa y en el borrador.
INSERT INTO hiring.flujo_asignaciones (version_id, numeral, modalidad, la_hace, aprobacion, secuencia, updated_by)
SELECT f.version_id, f.numeral, 'CONTRATACION_DIRECTA_PN', f.la_hace, f.aprobacion, f.secuencia, 'migracion-165'
  FROM hiring.flujo_asignaciones f
  JOIN hiring.flujo_versiones v ON v.id = f.version_id AND v.estado IN ('ACTIVA', 'BORRADOR')
 WHERE f.modalidad = 'CONTRATACION_DIRECTA'
   AND NOT EXISTS (SELECT 1 FROM hiring.actividades_excluidas e
                    WHERE e.modalidad = 'CONTRATACION_DIRECTA_PN' AND e.numeral = f.numeral)
   AND NOT EXISTS (SELECT 1 FROM hiring.flujo_asignaciones x
                    WHERE x.version_id = f.version_id AND x.numeral = f.numeral
                      AND x.modalidad = 'CONTRATACION_DIRECTA_PN');

-- Documentos requeridos y formatos: los de la directa valen también para la
-- nueva, salvo el estudio previo, que cada una tiene el suyo.
UPDATE hiring.documentos_requeridos
   SET modalidades = modalidades || '["CONTRATACION_DIRECTA_PN"]'::jsonb,
       updated_at = now()
 WHERE modalidades ? 'CONTRATACION_DIRECTA'
   AND NOT modalidades ? 'CONTRATACION_DIRECTA_PN'
   AND codigo <> 'BS-FO-048';

UPDATE hiring.documentos_requeridos
   SET modalidades = modalidades - 'CONTRATACION_DIRECTA',
       updated_at = now()
 WHERE codigo = 'BS-FO-046'
   AND modalidades ? 'CONTRATACION_DIRECTA'
   AND modalidades ? 'CONTRATACION_DIRECTA_PN';

UPDATE hiring.plantillas
   SET modalidades = modalidades || '["CONTRATACION_DIRECTA_PN"]'::jsonb
 WHERE modalidades ? 'CONTRATACION_DIRECTA'
   AND NOT modalidades ? 'CONTRATACION_DIRECTA_PN'
   AND codigo <> 'BS-FO-048';

UPDATE hiring.plantillas
   SET modalidades = modalidades - 'CONTRATACION_DIRECTA'
 WHERE codigo = 'BS-FO-046'
   AND modalidades ? 'CONTRATACION_DIRECTA'
   AND modalidades ? 'CONTRATACION_DIRECTA_PN';

-- ===================================================== textos del PAA --

INSERT INTO hiring.paa_equivalencias_modalidad (texto_normalizado, modalidad)
VALUES
  ('contratacion directa – persona natural', 'CONTRATACION_DIRECTA_PN'),
  ('contratacion directa - persona natural', 'CONTRATACION_DIRECTA_PN'),
  ('contratacion directa persona natural',   'CONTRATACION_DIRECTA_PN'),
  ('contratacion directa (persona natural)', 'CONTRATACION_DIRECTA_PN'),
  ('contratacion directa pn',                'CONTRATACION_DIRECTA_PN')
ON CONFLICT (texto_normalizado) DO NOTHING;

COMMIT;
