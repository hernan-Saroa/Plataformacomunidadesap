-- ============================================================================
-- 162 · Documentos del estudio previo en el pliego definitivo (AJU-007 de QA,
--       01/12/2026)
--
-- En la 5.6.1 el pliego definitivo ya versionaba los documentos de la 5.1
-- (aviso, pliego, minuta). QA pide además poder llevarle los del estudio previo
-- (3.1: estudio previo, anexo técnico, matriz de riesgos…) sin cargarlos otra
-- vez desde cero:
--
--   · incorporarlo tal cual: la fila apunta al mismo documento de la 3.1;
--   · o cargarle una versión nueva: un documento nuevo, enlazado al original
--     (`documento_origen_id`), con quién, cuándo y por qué cambió.
--
-- El estudio previo aprobado no se toca: sus documentos siguen siendo los que
-- se aprobaron en la 3.1. Lo que cambia es lo que el pliego definitivo lleva.
--
-- Una sola fila vigente por documento y proceso; quitarlo o sustituirlo la
-- retira (`retirado_at`) en vez de borrarla, y así queda el historial.
--
-- Idempotente.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS hiring.documentos_pliego_definitivo (
  id                   uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  proceso_id           uuid         NOT NULL REFERENCES hiring.procesos(id) ON DELETE CASCADE,
  -- El requisito de la 3.1 del que sale (documentos_requeridos.codigo).
  codigo               varchar(60)  NOT NULL,
  -- El documento de la 3.1 que se reutiliza o del que esta es versión nueva.
  documento_origen_id  uuid         NOT NULL REFERENCES hiring.documentos(id) ON DELETE CASCADE,
  -- El que lleva el pliego: el mismo de origen, o la versión nueva.
  documento_id         uuid         NOT NULL REFERENCES hiring.documentos(id) ON DELETE CASCADE,
  nueva_version        boolean      NOT NULL DEFAULT false,
  observacion          text,
  registrado_por       varchar(200),
  registrado_por_id    uuid,
  created_at           timestamptz  NOT NULL DEFAULT now(),
  retirado_at          timestamptz,
  retirado_por         varchar(200),
  CONSTRAINT ck_doc_pliego_reutilizado CHECK (nueva_version OR documento_id = documento_origen_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_doc_pliego_definitivo_vigente
  ON hiring.documentos_pliego_definitivo (proceso_id, codigo)
  WHERE retirado_at IS NULL;

COMMENT ON TABLE hiring.documentos_pliego_definitivo IS
  'Documentos del estudio previo (3.1) que lleva el pliego definitivo (5.6.1): reutilizados o en versión nueva enlazada al original (162, AJU-007)';

COMMIT;
