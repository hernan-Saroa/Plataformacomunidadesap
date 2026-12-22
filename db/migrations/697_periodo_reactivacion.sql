-- ============================================================================
-- 697 · EFDS-2370 — Reactivar un periodo académico cerrado, con justificación y soporte.
--
-- Una fila por reactivación: quién, cuándo, por qué, con qué soporte y de qué estado a
-- qué estado. La escribe el servicio del PTA en la MISMA transacción que cambia el
-- estado: no hay reactivación sin su registro. El soporte (PDF) se guarda en la fila,
-- como las fotos de perfil (migración 674): así no queda un cambio sin archivo ni un
-- archivo sin cambio, y no depende de un disco compartido.
--
-- El histórico se conserva aunque el periodo se elimine (la llave queda en NULL y
-- permanece el código). No cambia ningún periodo ni PTA existente. No crea permisos:
-- reactivar usa el de gestionar periodos. Forward-only e idempotente.
-- ============================================================================
CREATE TABLE IF NOT EXISTS academic_work_plan.periodo_reactivacion (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_periodo_academico  BIGINT REFERENCES academic_work_plan.periodo_academico(id) ON DELETE SET NULL,
  codigo_periodo        VARCHAR(10)  NOT NULL,
  estado_anterior       VARCHAR(20)  NOT NULL,
  estado_resultante     VARCHAR(20)  NOT NULL,
  justificacion         TEXT         NOT NULL,
  soporte_nombre        VARCHAR(255) NOT NULL,
  soporte_mime          VARCHAR(60)  NOT NULL,
  soporte_sha256        CHAR(64)     NOT NULL,
  soporte_contenido     BYTEA        NOT NULL,
  usuario_id            VARCHAR(120) NOT NULL,
  usuario_nombre        VARCHAR(300),
  creado_en             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT chk_reactivacion_justificacion CHECK (length(btrim(justificacion)) BETWEEN 10 AND 2000),
  CONSTRAINT chk_reactivacion_soporte CHECK (soporte_mime = 'application/pdf' AND octet_length(soporte_contenido) BETWEEN 1 AND 10485760),
  CONSTRAINT chk_reactivacion_estados CHECK (estado_anterior = 'cerrado' AND estado_resultante <> 'cerrado')
);

CREATE INDEX IF NOT EXISTS ix_periodo_reactivacion_periodo
  ON academic_work_plan.periodo_reactivacion (id_periodo_academico, creado_en DESC);

COMMENT ON TABLE academic_work_plan.periodo_reactivacion IS
  'EFDS-2370: historial de reactivaciones de periodos cerrados, con justificación y soporte. Solo se agregan filas.';
