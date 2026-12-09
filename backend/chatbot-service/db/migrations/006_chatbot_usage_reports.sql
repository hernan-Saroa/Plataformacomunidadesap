BEGIN;

CREATE TABLE IF NOT EXISTS chatbot.usage_daily (
  day DATE NOT NULL,
  topic TEXT NOT NULL,
  outcome TEXT NOT NULL,
  total BIGINT NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (day, topic, outcome)
);

CREATE TABLE IF NOT EXISTS chatbot.usage_vote (
  response_id UUID PRIMARY KEY,
  day DATE NOT NULL,
  correct BOOLEAN NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chatbot_usage_vote_day ON chatbot.usage_vote(day);

INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active, created_at, updated_at)
SELECT gen_random_uuid(), 'chatbot.metricas.read', 'Consultar métricas y reportes del chatbot',
       'Permite consultar y exportar estadísticas agregadas de uso y valoración del chatbot institucional.',
       m.id_module, true, NOW(), NOW()
  FROM auth.module m WHERE m.code = 'chatbot'
ON CONFLICT (code) DO NOTHING;

WITH initial_grant AS (
  INSERT INTO auth.migrations_db_log (filename)
  SELECT '006_chatbot_usage_reports.sql'
   WHERE EXISTS (SELECT 1 FROM auth.permission WHERE code = 'chatbot.metricas.read')
     AND EXISTS (SELECT 1 FROM auth.role WHERE UPPER(code) = 'SUPER_ADMIN' AND is_active = true)
  ON CONFLICT (filename) DO NOTHING
  RETURNING filename
)
INSERT INTO auth.role_permissions (id_rol, id_permission, is_active, created_at, updated_at)
SELECT r.id, p.id_permission, true, NOW(), NOW()
  FROM initial_grant
  CROSS JOIN auth.role r
  JOIN auth.permission p ON p.code = 'chatbot.metricas.read' AND p.is_active = true
 WHERE UPPER(r.code) = 'SUPER_ADMIN' AND r.is_active = true
ON CONFLICT (id_rol, id_permission) DO NOTHING;

COMMIT;
