-- ============================================================================
-- 149 · Corregir mientras se revisa y devolver dentro de la cadena (EFDS-XXXX)
--
-- Hasta aquí (101) solo corregía quien envió la actividad, y toda devolución,
-- la hiciera el escalón que la hiciera, cerraba la ronda y la regresaba a él.
-- El área pidió dos cosas (2026-11-25), sobre todo para la 3.1:
--
--   · Que quien revisa pueda arreglar lo pequeño —una tilde, el formato— sin
--     devolverle todo al área. Se configura por escalón: «Puede corregir
--     mientras revisa»: no, solo los documentos, o documentos y datos.
--   · Que un escalón le devuelva a otro anterior de la misma cadena —la jefa
--     al estructurador— sin cerrar la ronda. Se configura por escalón: a quién
--     puede devolver (el área y/o escalones anteriores). Y por cadena: cuando
--     el devuelto corrige y aprueba, si vuelve directo a quien se lo devolvió
--     o pasa otra vez por los escalones de en medio.
--
-- Decisiones de Juan (2026-11-25): corregir vale en todas las actividades con
-- cadena; una corrección no anula las aprobaciones que ya se dieron; la
-- corrección pide una nota y se le avisa al área; al corregir lo devuelto se
-- vuelve directo a quien lo devolvió, salvo que la cadena diga otra cosa.
--
-- Lo que se guarda:
--
--   · aprobacion_escalones · la copia de lo nuevo del escalón (edición, a quién
--                            devuelve) y en qué vuelta va: cada vez que una
--                            devolución interna lo reactiva suma una, y solo
--                            cuentan las decisiones de la vuelta en curso.
--   · aprobaciones         · cómo se vuelve tras corregir, y la pila de
--                            escalones que esperan a que se les regrese.
--   · revisiones           · a qué escalón se devolvió (NULL: al área) y en qué
--                            vuelta del escalón se decidió.
--   · correcciones_en_revision · cada corrección: quién, en qué escalón, la
--                            nota y lo que cambió.
--
-- Compatibilidad: una cadena sin estos datos se lee como antes —no corrige,
-- devuelve al área—, y las rondas abiertas quedan igual.
--
-- Idempotente.
-- ============================================================================

BEGIN;

-- ------------------------------------------------------------ la plantilla --
ALTER TABLE hiring.cadenas_aprobacion
  ADD COLUMN IF NOT EXISTS al_corregir varchar(10) NOT NULL DEFAULT 'DIRECTO';

ALTER TABLE hiring.cadenas_aprobacion DROP CONSTRAINT IF EXISTS ck_cadena_al_corregir;
ALTER TABLE hiring.cadenas_aprobacion ADD CONSTRAINT ck_cadena_al_corregir
  CHECK (al_corregir IN ('DIRECTO', 'EN_ORDEN'));

COMMENT ON COLUMN hiring.cadenas_aprobacion.al_corregir IS
  'Cuando un escalón aprueba lo que otro le devolvió dentro de la cadena: DIRECTO vuelve a quien lo devolvió; EN_ORDEN pasa otra vez por los de en medio.';

-- --------------------------------------------------------------- la ronda --
ALTER TABLE hiring.aprobaciones
  ADD COLUMN IF NOT EXISTS al_corregir varchar(10) NOT NULL DEFAULT 'DIRECTO',
  -- Los escalones que devolvieron y esperan que se les regrese, el último
  -- arriba: la jefa devuelve al estructurador y él al revisor; al aprobar el
  -- revisor vuelve al estructurador, y al aprobar este, a la jefa.
  ADD COLUMN IF NOT EXISTS vuelve_a int[] NOT NULL DEFAULT '{}';

ALTER TABLE hiring.aprobaciones DROP CONSTRAINT IF EXISTS ck_aprobacion_al_corregir;
ALTER TABLE hiring.aprobaciones ADD CONSTRAINT ck_aprobacion_al_corregir
  CHECK (al_corregir IN ('DIRECTO', 'EN_ORDEN'));

-- ---------------------------------------------- los escalones de la ronda --
ALTER TABLE hiring.aprobacion_escalones
  ADD COLUMN IF NOT EXISTS edicion varchar(20) NOT NULL DEFAULT 'NO',
  ADD COLUMN IF NOT EXISTS devuelve_al_area boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS devuelve_a_escalones int[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS vuelta int NOT NULL DEFAULT 1;

ALTER TABLE hiring.aprobacion_escalones DROP CONSTRAINT IF EXISTS ck_escalon_edicion;
ALTER TABLE hiring.aprobacion_escalones ADD CONSTRAINT ck_escalon_edicion
  CHECK (edicion IN ('NO', 'DOCUMENTOS', 'DOCUMENTOS_Y_DATOS'));

ALTER TABLE hiring.aprobacion_escalones DROP CONSTRAINT IF EXISTS ck_escalon_vuelta;
ALTER TABLE hiring.aprobacion_escalones ADD CONSTRAINT ck_escalon_vuelta CHECK (vuelta >= 1);

-- ------------------------------------------------------------ las decisiones --
-- Columnas nuevas con valor NULL: el disparador de 101 compara la fila entera
-- solo en UPDATE, así que añadirlas no reescribe ninguna decisión.
ALTER TABLE hiring.revisiones
  ADD COLUMN IF NOT EXISTS devuelto_a_escalon int,
  ADD COLUMN IF NOT EXISTS vuelta int;

COMMENT ON COLUMN hiring.revisiones.devuelto_a_escalon IS
  'A qué escalón de la ronda se devolvió (149). NULL en una devolución: volvió a quien envió.';
COMMENT ON COLUMN hiring.revisiones.vuelta IS
  'En qué vuelta del escalón se decidió (149). NULL antes: la primera.';

-- ------------------------------------------------------------ las correcciones --
CREATE TABLE IF NOT EXISTS hiring.correcciones_en_revision (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aprobacion_id         uuid NOT NULL REFERENCES hiring.aprobaciones(id) ON DELETE CASCADE,
  proceso_actividad_id  uuid NOT NULL REFERENCES hiring.proceso_actividades(id) ON DELETE CASCADE,
  escalon               int NOT NULL,
  vuelta                int NOT NULL DEFAULT 1,
  escalon_nombre        varchar(120) NOT NULL,
  -- Qué se va a corregir, en palabras de quien corrige: es lo que lee el área.
  nota                  text NOT NULL,
  abierta_por           varchar(200),
  abierta_por_id        varchar(120),
  /*
   * Lo que cambió, en orden: [{ "accion": "CARGAR" | "ANULAR" | "RETIRAR" |
   * "REEMPLAZAR" | "DATOS", "documento": "...", "archivo": "...", "at": "..." }].
   * Solo se añade: la traza del expediente sigue siendo la prueba de cada cambio.
   */
  cambios               jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  -- Se cierra cuando el escalón decide o la ronda termina.
  cerrada_at            timestamptz,
  CONSTRAINT ck_correccion_nota CHECK (length(btrim(nota)) >= 5),
  CONSTRAINT ck_correccion_cambios CHECK (jsonb_typeof(cambios) = 'array')
);

-- Una corrección abierta por escalón y vuelta: quien corrige la va llenando.
CREATE UNIQUE INDEX IF NOT EXISTS uq_correccion_abierta
  ON hiring.correcciones_en_revision (aprobacion_id, escalon, vuelta, abierta_por_id)
  WHERE cerrada_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_correcciones_actividad
  ON hiring.correcciones_en_revision (proceso_actividad_id, created_at);

COMMENT ON TABLE hiring.correcciones_en_revision IS
  'Correcciones hechas por un escalón mientras revisaba (149): quién, la nota y lo que cambió.';

COMMIT;
