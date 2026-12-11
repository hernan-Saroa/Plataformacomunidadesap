import { expandRundPermissions } from './rund-permission-policy';

/** Los permisos RUND se consultan para la cuenta activa en cada petición. */
export async function resolveCurrentRundAccess(db: { query: (sql: string, parameters: any[]) => Promise<any> }, userId: string) {
  const rows: { role_code: string; permission_code: string | null }[] = await db.query(
    `SELECT DISTINCT UPPER(r.code) AS role_code, p.code AS permission_code
       FROM auth."user" u
       JOIN auth.user_roles ur ON ur.id_user = u.id_user AND COALESCE(ur.is_active, TRUE)
       JOIN auth.role r ON r.id = ur.id_rol AND COALESCE(r.is_active, TRUE)
       LEFT JOIN auth.role_permissions rp ON rp.id_rol = r.id AND COALESCE(rp.is_active, TRUE)
       LEFT JOIN auth.permission p ON p.id_permission = rp.id_permission AND COALESCE(p.is_active, TRUE)
         AND p.code LIKE 'banco-docentes.rund.%'
      WHERE u.id_user = $1 AND COALESCE(u.is_active, TRUE)`,
    [userId],
  );
  const roles = [...new Set(rows.map(row => String(row.role_code || '').trim().toUpperCase()).filter(Boolean))];
  const permissions = expandRundPermissions(rows.flatMap(row => row.permission_code ? [row.permission_code] : []));
  return { roles, permissions };
}
