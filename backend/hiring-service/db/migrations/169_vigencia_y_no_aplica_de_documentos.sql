-- ============================================================================
-- 169 · Vigencia de los documentos y «No aplica» en los opcionales (EFDS-1187)
--
-- MEJ-015 del lote QA #6 (07/12/2026), con lo que decidió Juan (09/12):
--
-- a) Vigencia. Certificados como los antecedentes disciplinarios, fiscales o
--    judiciales valen un tiempo desde que se expiden, y se cargaban sin fecha:
--    uno de 25 días podía vencerse mientras el proceso estaba en revisión.
--    Al configurar el documento se activa «Controla vigencia» y se dice
--    cuántos días vale y si son hábiles o calendario. Al cargarlo se pide la
--    fecha de expedición: si ya venció no se acepta, y si vence después de
--    cargado cuenta como pendiente hasta que se sustituya.
--
-- b) «No aplica». Un documento opcional ya no se puede dejar en blanco: o se
--    carga, o se marca «No aplica» con una justificación escrita. Hasta que se
--    resuelva de una de las dos maneras, la actividad no avanza. Es lo que pedía
--    QA para documentos como la «Autorización de Objetos Iguales» sin crear un
--    cuarto tipo de exigencia.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.documentos_requeridos
  ADD COLUMN IF NOT EXISTS controla_vigencia  boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vigencia_dias      int,
  ADD COLUMN IF NOT EXISTS vigencia_tipo_dias varchar(10);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_documento_requerido_vigencia') THEN
    ALTER TABLE hiring.documentos_requeridos
      ADD CONSTRAINT ck_documento_requerido_vigencia CHECK (
        NOT controla_vigencia
        OR (vigencia_dias > 0 AND vigencia_tipo_dias IN ('HABILES', 'CALENDARIO'))
      );
  END IF;
END $$;

COMMENT ON COLUMN hiring.documentos_requeridos.controla_vigencia IS
  'Si al cargarlo se pide la fecha de expedición y se valida que siga vigente (169).';
COMMENT ON COLUMN hiring.documentos_requeridos.vigencia_dias IS
  'Cuántos días vale desde su expedición.';
COMMENT ON COLUMN hiring.documentos_requeridos.vigencia_tipo_dias IS
  'HABILES o CALENDARIO: cómo se cuentan los días de vigencia.';

ALTER TABLE hiring.documentos_proceso
  ADD COLUMN IF NOT EXISTS fecha_expedicion date;

COMMENT ON COLUMN hiring.documentos_proceso.fecha_expedicion IS
  'Fecha de expedición del documento, cuando el requisito controla vigencia (169).';

CREATE TABLE IF NOT EXISTS hiring.documentos_no_aplica (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proceso_id     uuid         NOT NULL REFERENCES hiring.procesos(id) ON DELETE CASCADE,
  numeral        varchar(20)  NOT NULL,
  codigo         varchar(60)  NOT NULL,
  justificacion  text         NOT NULL,
  marcado_por    varchar(200),
  created_at     timestamptz  NOT NULL DEFAULT now(),
  anulado_at     timestamptz,
  anulado_por    varchar(200)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_documento_no_aplica_vigente
  ON hiring.documentos_no_aplica (proceso_id, numeral, codigo)
  WHERE anulado_at IS NULL;

COMMENT ON TABLE hiring.documentos_no_aplica IS
  'Documentos opcionales que el proceso marcó «No aplica», con su justificación (169). Deshacerlo anula la marca, no la borra.';

COMMIT;
