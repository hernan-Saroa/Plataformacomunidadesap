BEGIN;

-- La casilla puede eliminar la relación. El registro de migraciones conserva
-- esa decisión si este archivo se vuelve a ejecutar.
WITH initial_grant AS (
  INSERT INTO auth.migrations_db_log (filename)
  VALUES ('005_grant_message_edit_to_super_admin.sql')
  ON CONFLICT (filename) DO NOTHING
  RETURNING filename
)
INSERT INTO auth.role_permissions (id_rol, id_permission, is_active, created_at, updated_at)
SELECT r.id, p.id_permission, true, NOW(), NOW()
  FROM initial_grant
  CROSS JOIN auth.role r
  JOIN auth.permission p ON p.code = 'chatbot.mensajes.edit' AND p.is_active = true
 WHERE UPPER(r.code) = 'SUPER_ADMIN' AND r.is_active = true
ON CONFLICT (id_rol, id_permission) DO NOTHING;

COMMIT;
