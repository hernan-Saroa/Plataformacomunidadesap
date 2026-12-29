-- Aplicar antes de desplegar PTA. Las cargas definitivas conservan el soporte
-- y su auditoría en RundCargaMasiva. Esta tabla solo guarda la cola y los recibos temporales.
CREATE TABLE IF NOT EXISTS academic_work_plan."RundCargaTrabajo" (
  id uuid PRIMARY KEY,
  actor_id text NOT NULL,
  huella text NOT NULL,
  opciones jsonb NOT NULL,
  archivo bytea,
  estado text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE','PROCESANDO','COMPLETADA','FALLIDA')),
  total integer NOT NULL DEFAULT 0,
  procesadas integer NOT NULL DEFAULT 0,
  resultado jsonb,
  creado timestamptz NOT NULL DEFAULT clock_timestamp(),
  terminado timestamptz
);
CREATE INDEX IF NOT EXISTS rund_carga_pendiente ON academic_work_plan."RundCargaTrabajo" (creado, id)
  WHERE terminado IS NULL;
CREATE INDEX IF NOT EXISTS rund_carga_caducidad ON academic_work_plan."RundCargaTrabajo" (terminado)
  WHERE terminado IS NOT NULL;

-- Las búsquedas de las tres claves se ejecutan por cada fila de la plantilla.
CREATE INDEX IF NOT EXISTS rund_persona_documento_busqueda
  ON auth.personas (upper(regexp_replace(btrim(num_identificacion::text), '\.', '', 'g')));
CREATE INDEX IF NOT EXISTS rund_persona_email_busqueda ON auth.personas (lower(dir_email));
CREATE INDEX IF NOT EXISTS rund_usuario_nombre_busqueda ON auth."user" (lower(username));
CREATE INDEX IF NOT EXISTS rund_usuario_persona_busqueda ON auth."user" (id_person);
