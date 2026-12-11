BEGIN;

CREATE TABLE IF NOT EXISTS chatbot.consultation_trace (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('publico', 'autenticado')),
  user_id UUID REFERENCES auth."user"(id_user) ON DELETE SET NULL,
  question TEXT,
  answer TEXT,
  consent_version TEXT,
  engine TEXT NOT NULL,
  outcome TEXT NOT NULL,
  sources JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sources) = 'array'),
  checks JSONB NOT NULL CHECK (jsonb_typeof(checks) = 'object'),
  review TEXT NOT NULL DEFAULT 'pendiente' CHECK (review IN ('pendiente', 'respaldada', 'inconsistente', 'no_verificable')),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES auth."user"(id_user) ON DELETE SET NULL,
  CHECK ((consent_version IS NOT NULL AND question IS NOT NULL AND answer IS NOT NULL)
      OR (consent_version IS NULL AND question IS NULL AND answer IS NULL)),
  CHECK (channel <> 'publico' OR user_id IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_trace_created ON chatbot.consultation_trace(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_chatbot_trace_expires ON chatbot.consultation_trace(expires_at);

CREATE TABLE IF NOT EXISTS chatbot.trace_access (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '90 days'),
  actor_id UUID REFERENCES auth."user"(id_user) ON DELETE SET NULL,
  trace_id UUID,
  action TEXT NOT NULL CHECK (action IN ('listar', 'detalle', 'revisar', 'accesos', 'denegado')),
  result TEXT
);
CREATE INDEX IF NOT EXISTS idx_chatbot_trace_access_created ON chatbot.trace_access(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_chatbot_trace_access_expires ON chatbot.trace_access(expires_at);

INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active, created_at, updated_at)
SELECT gen_random_uuid(), 'chatbot.trazabilidad.audit', 'Auditar trazabilidad del chatbot',
       'Permite consultar las fuentes, revisar el respaldo de las respuestas y consultar los accesos de auditoría del chatbot.',
       m.id_module, true, NOW(), NOW()
  FROM auth.module m WHERE m.code = 'chatbot'
ON CONFLICT (code) DO NOTHING;

WITH initial_grant AS (
  INSERT INTO auth.migrations_db_log (filename)
  SELECT '007_chatbot_consultation_trace.sql'
   WHERE EXISTS (SELECT 1 FROM auth.permission WHERE code = 'chatbot.trazabilidad.audit')
     AND EXISTS (SELECT 1 FROM auth.role WHERE UPPER(code) = 'SUPER_ADMIN' AND is_active = true)
  ON CONFLICT (filename) DO NOTHING
  RETURNING filename
)
INSERT INTO auth.role_permissions (id_rol, id_permission, is_active, created_at, updated_at)
SELECT r.id, p.id_permission, true, NOW(), NOW()
  FROM initial_grant
  CROSS JOIN auth.role r
  JOIN auth.permission p ON p.code = 'chatbot.trazabilidad.audit' AND p.is_active = true
 WHERE UPPER(r.code) = 'SUPER_ADMIN' AND r.is_active = true
ON CONFLICT (id_rol, id_permission) DO NOTHING;

COMMIT;
