-- ============================================================================
-- 084 · Programación adicional después de aceptar (EFDS-2371) y confirmación de
--       disponibilidad del catedrático (EFDS-1376).
--
-- 1) La concertación era UNA por (docente, periodo, nivel). Cuando el docente ya había
--    aceptado, lo que se le asignaba después no se podía enviar a revisión. Ahora puede
--    haber varias: las aceptadas quedan como están (fotos, firmas e historial) y lo nuevo
--    va en otra. Sigue habiendo UNA SOLA en trámite a la vez por docente, periodo y nivel.
--
-- 2) La confirmación de que se contactó al catedrático vivía en asignacion_docente, que
--    solo existe cuando todo el grupo es de un docente. Se registra por grupo y docente,
--    para que también valga cuando las franjas se reparten.
--
-- Forward-only e idempotente. SQL puro. No modifica ninguna fila existente.
-- ============================================================================
ALTER TABLE "academic-schedule".concertacion_docencia
    DROP CONSTRAINT IF EXISTS uq_concertacion_docente_periodo_nivel;

CREATE UNIQUE INDEX IF NOT EXISTS uq_concertacion_en_tramite
    ON "academic-schedule".concertacion_docencia (id_docente, periodo_ref, nivel)
    WHERE estado NOT IN ('ACEPTADA', 'APROBADA');

CREATE INDEX IF NOT EXISTS idx_concertacion_docente_periodo_nivel
    ON "academic-schedule".concertacion_docencia (id_docente, periodo_ref, nivel);

CREATE TABLE IF NOT EXISTS "academic-schedule".confirmacion_disponibilidad (
    id_grupo       UUID NOT NULL REFERENCES "academic-schedule".grupo(id_grupo) ON DELETE CASCADE,
    id_docente     UUID NOT NULL REFERENCES auth.personas(id_person) ON DELETE CASCADE,
    -- auth.user.id_user de quien confirmó en la decanatura.
    confirmada_por TEXT NOT NULL,
    confirmada_en  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id_grupo, id_docente)
);

COMMENT ON TABLE "academic-schedule".confirmacion_disponibilidad IS
  'Quién de la decanatura confirmó, y cuándo, que contactó al docente de cátedra y está disponible para el grupo (EFDS-1376, AC-03).';
