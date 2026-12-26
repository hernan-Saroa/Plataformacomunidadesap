import { readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';

/** Migración 083 con el SQL REAL, en una transacción que se revierte. */
const MIGRACION = readFileSync(join(__dirname, '../../db/migrations/083_permisos_territoriales_y_extraordinario.sql'), 'utf8');
const DISPONIBILIDAD = 'programacion-academica.docentes.disponibilidad';
const EXTRAORDINARIO = 'programacion-academica.periodos.activar_extraordinario';

describe('083 :: roles territoriales y periodo extraordinario (agregado real)', () => {
  let c: Client | null = null;
  beforeAll(async () => {
    try {
      const nuevo = new Client({
        host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 55432), user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASS || process.env.DB_PASSWORD || undefined, database: process.env.DB_NAME || 'esap_db',
      });
      await nuevo.connect();
      c = nuevo;
    } catch { c = null; }
  }, 20000);
  afterAll(async () => { await c?.end().catch(() => undefined); });

  it('cada rol recibe solo lo que le faltaba, y repetirla no cambia nada', async () => {
    if (!c) { console.warn('  (sin base: prueba omitida)'); return; }
    const q = c;
    const rol = async (code: string, permisos: string[], activo = true) => {
      await q.query(`INSERT INTO auth.role (id, code, name, description, category, type, is_active) VALUES (gen_random_uuid(), $1::text, $1::text, 'QA', 'ACADEMICO', 'FUNCIONAL', $2)`, [code, activo]);
      const r = await q.query(`INSERT INTO auth.role_permissions (id_rol, id_permission, is_active)
        SELECT r.id, p.id_permission, TRUE FROM auth.role r, auth.permission p WHERE r.code = $1 AND p.code = ANY($2)`, [code, permisos]);
      expect(r.rowCount).toBe(permisos.length);
    };
    const foto = async () => {
      const m: Record<string, string[]> = {};
      for (const f of (await q.query(`SELECT r.code AS rol, p.code AS permiso, rp.is_active AS activo FROM auth.role_permissions rp
        JOIN auth.role r ON r.id = rp.id_rol JOIN auth.permission p ON p.id_permission = rp.id_permission ORDER BY 1, 2`)).rows) {
        (m[f.rol] ??= []).push(f.permiso + (f.activo ? '' : ' (inactivo)'));
      }
      return m;
    };
    await q.query('BEGIN');
    try {
      await rol('QA083_REVISA', ['pta.review.academica.territorial.pregrado']);
      await rol('QA083_APRUEBA', ['pta.approve.academica.territorial.posgrado']);
      await rol('QA083_AJENO', ['pta.review.investigacion']);
      await rol('QA083_INACTIVO', ['pta.approve.academica.territorial.pregrado'], false);
      await rol('QA083_RETIRADO', ['pta.approve.academica.territorial.pregrado', DISPONIBILIDAD]);
      await q.query(`UPDATE auth.role_permissions SET is_active = FALSE WHERE id_rol = (SELECT id FROM auth.role WHERE code = 'QA083_RETIRADO')
        AND id_permission = (SELECT id_permission FROM auth.permission WHERE code = $1)`, [DISPONIBILIDAD]);
      await q.query(`DELETE FROM auth.role_permissions WHERE id_permission = (SELECT id_permission FROM auth.permission WHERE code = $1)`, [EXTRAORDINARIO]);
      await q.query(`DELETE FROM auth.permission WHERE code = $1`, [EXTRAORDINARIO]);

      const antes = await foto();
      await q.query(MIGRACION);
      const despues = await foto();

      const nuevos = Object.fromEntries(Object.keys(despues)
        .map((r) => [r, despues[r].filter((p) => !(antes[r] ?? []).includes(p))]).filter(([, p]) => p.length));
      expect(nuevos).toMatchObject({ QA083_REVISA: [DISPONIBILIDAD], QA083_APRUEBA: [DISPONIBILIDAD], ADMIN_PROGRAMACION: [EXTRAORDINARIO], SUPER_ADMIN: [EXTRAORDINARIO] });
      // Un permiso `pta.*` le abriría el módulo del PTA, al que no tiene acceso.
      expect(despues.ADMIN_PROGRAMACION.filter((p) => p.startsWith('pta.'))).toEqual(antes.ADMIN_PROGRAMACION.filter((p) => p.startsWith('pta.')));
      for (const r of ['QA083_AJENO', 'QA083_INACTIVO', 'QA083_RETIRADO']) expect(nuevos).not.toHaveProperty(r);
      for (const r of Object.keys(antes)) expect(despues[r]).toEqual(expect.arrayContaining(antes[r])); // no quita nada

      await q.query(MIGRACION);
      expect(await foto()).toEqual(despues);
    } finally { await q.query('ROLLBACK'); }
  }, 60000);
});
