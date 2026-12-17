-- EFDS-2485 — Diagnóstico de SOLO LECTURA del rol registrado en las decisiones del PTA.
-- No modifica nada: corre dentro de BEGIN READ ONLY y termina en ROLLBACK.
--
-- Qué compara: el rol que quedó guardado (aprobador_rol / actor_rol) contra el rol o los roles
-- que HOY le otorgan a esa cuenta el permiso del componente (y del nivel, en lo territorial).
-- Es la misma regla que aplica el servidor desde EFDS-2485 (src/pta/auth/rol-autorizado.ts):
-- rol con el permiso específico → aprobador integral (pta.approve.all) → superusuario.
--
-- Advertencia: los roles se leen como están HOY. Si a la cuenta le cambiaron los roles después
-- de decidir, la fila puede salir como diferencia sin serlo. Es para revisar caso a caso, no
-- una lista para corregir en bloque. No se proponen UPDATE: el histórico no se modifica.
--
-- Uso: psql -f efds-2485-rol-aprobador.sql   (en QA o PRE, con un usuario de solo lectura)

BEGIN READ ONLY;

-- 1) Resumen por componente y rótulo guardado (incluye el caso del ticket: academica_territorial).
WITH permiso_componente(componente, nivel, permiso) AS (VALUES
  ('academica_pregrado',                 NULL,       'pta.approve.academica.pregrado'),
  ('academica_posgrado',                 NULL,       'pta.approve.academica.posgrado'),
  ('academica_territorial',              'pregrado', 'pta.approve.academica.territorial.pregrado'),
  ('academica_territorial',              'posgrado', 'pta.approve.academica.territorial.posgrado'),
  ('complementarias',                    NULL,       'pta.approve.complementarias'),
  ('complementarias_pregrado',           NULL,       'pta.approve.complementarias.pregrado'),
  ('complementarias_posgrado',           NULL,       'pta.approve.complementarias.posgrado'),
  ('complementarias_decanatura',         NULL,       'pta.approve.complementarias.decanatura'),
  ('complementarias_territorial',        NULL,       'pta.approve.complementarias.territorial'),
  ('complementarias_territorial',        'pregrado', 'pta.approve.complementarias.territorial.pregrado'),
  ('complementarias_territorial',        'posgrado', 'pta.approve.complementarias.territorial.posgrado'),
  ('complementarias_gestion_profesoral', NULL,       'pta.approve.complementarias.gestion_profesoral'),
  ('investigacion',                      NULL,       'pta.approve.investigacion'),
  ('ext_capacitacion',                   NULL,       'pta.approve.extension.capacitacion'),
  ('ext_procesos',                       NULL,       'pta.approve.extension.procesos_seleccion'),
  ('ext_fortalecimiento',                NULL,       'pta.approve.extension.fortalecimiento'),
  ('ext_gobierno',                       NULL,       'pta.approve.extension.alto_gobierno')
), rol_permiso AS (
  SELECT u.id_user::text AS id_user, r.code AS rol_codigo, COALESCE(NULLIF(trim(r.name), ''), r.code) AS rol_nombre, p.code AS permiso
    FROM auth."user" u
    JOIN auth.user_roles ur ON ur.id_user = u.id_user AND COALESCE(ur.is_active, true)
    JOIN auth.role r ON r.id = ur.id_rol AND COALESCE(r.is_active, true)
    LEFT JOIN auth.role_permissions rp ON rp.id_rol = r.id AND COALESCE(rp.is_active, true)
    LEFT JOIN auth.permission p ON p.id_permission = rp.id_permission AND COALESCE(p.is_active, true) AND p.code LIKE 'pta.%'
), decision AS (
  SELECT 'componente'::text AS origen, a.id::text AS id, a.pta_id::text AS pta_id, a.componente, NULL::text AS nivel,
         NULL::text AS territorial, a.estado, a.aprobador_id AS actor_id, a.aprobador_rol AS rol_registrado,
         a.fecha_aprobacion AS fecha
    FROM academic_work_plan."PtaComponentApproval" a
   WHERE a.estado IN ('aprobado', 'devuelto')
  UNION ALL
  SELECT 'par_territorial', t.id::text, t.pta_id::text, t.componente, t.nivel::text,
         COALESCE(t.territorial_nombre, t.territorial_id::text), t.estado, t.actor_id, t.actor_rol, t.fecha_decision
    FROM academic_work_plan."PtaTerritorialApproval" t
   WHERE t.estado IN ('aprobado', 'devuelto')
), candidatos AS (
  SELECT d.origen, d.id, rp.rol_nombre,
         CASE WHEN rp.rol_codigo IN ('SUPER_ADMIN', 'super_admin') THEN 3
              WHEN rp.permiso = 'pta.approve.all' THEN 2 ELSE 1 END AS prioridad
    FROM decision d
    JOIN rol_permiso rp ON rp.id_user = d.actor_id
   WHERE rp.rol_codigo IN ('SUPER_ADMIN', 'super_admin')
      OR rp.permiso = 'pta.approve.all'
      OR rp.permiso IN (SELECT pc.permiso FROM permiso_componente pc
                         WHERE pc.componente = d.componente AND (d.nivel IS NULL OR pc.nivel IS NULL OR pc.nivel = d.nivel))
), esperado AS (
  SELECT c.origen, c.id, string_agg(DISTINCT c.rol_nombre, ', ' ORDER BY c.rol_nombre) AS rol_esperado
    FROM candidatos c
   WHERE c.prioridad = (SELECT min(x.prioridad) FROM candidatos x WHERE x.origen = c.origen AND x.id = c.id)
   GROUP BY c.origen, c.id
), cruce AS (
  SELECT d.*, e.rol_esperado,
         CASE WHEN e.rol_esperado IS NULL THEN 'sin_rol_actual_que_autorice'
              WHEN d.rol_registrado = e.rol_esperado THEN 'coincide' ELSE 'difiere' END AS resultado
    FROM decision d LEFT JOIN esperado e USING (origen, id)
)
SELECT origen, componente, resultado, rol_registrado, rol_esperado, count(*) AS decisiones
  FROM cruce
 GROUP BY origen, componente, resultado, rol_registrado, rol_esperado
 ORDER BY (componente = 'academica_territorial') DESC, origen, componente, decisiones DESC;

-- 2) Detalle de las diferencias (sin nombres: id de la decisión, PTA y cuenta).
WITH permiso_componente(componente, nivel, permiso) AS (VALUES
  ('academica_pregrado',                 NULL,       'pta.approve.academica.pregrado'),
  ('academica_posgrado',                 NULL,       'pta.approve.academica.posgrado'),
  ('academica_territorial',              'pregrado', 'pta.approve.academica.territorial.pregrado'),
  ('academica_territorial',              'posgrado', 'pta.approve.academica.territorial.posgrado'),
  ('complementarias',                    NULL,       'pta.approve.complementarias'),
  ('complementarias_pregrado',           NULL,       'pta.approve.complementarias.pregrado'),
  ('complementarias_posgrado',           NULL,       'pta.approve.complementarias.posgrado'),
  ('complementarias_decanatura',         NULL,       'pta.approve.complementarias.decanatura'),
  ('complementarias_territorial',        NULL,       'pta.approve.complementarias.territorial'),
  ('complementarias_territorial',        'pregrado', 'pta.approve.complementarias.territorial.pregrado'),
  ('complementarias_territorial',        'posgrado', 'pta.approve.complementarias.territorial.posgrado'),
  ('complementarias_gestion_profesoral', NULL,       'pta.approve.complementarias.gestion_profesoral'),
  ('investigacion',                      NULL,       'pta.approve.investigacion'),
  ('ext_capacitacion',                   NULL,       'pta.approve.extension.capacitacion'),
  ('ext_procesos',                       NULL,       'pta.approve.extension.procesos_seleccion'),
  ('ext_fortalecimiento',                NULL,       'pta.approve.extension.fortalecimiento'),
  ('ext_gobierno',                       NULL,       'pta.approve.extension.alto_gobierno')
), rol_permiso AS (
  SELECT u.id_user::text AS id_user, r.code AS rol_codigo, COALESCE(NULLIF(trim(r.name), ''), r.code) AS rol_nombre, p.code AS permiso
    FROM auth."user" u
    JOIN auth.user_roles ur ON ur.id_user = u.id_user AND COALESCE(ur.is_active, true)
    JOIN auth.role r ON r.id = ur.id_rol AND COALESCE(r.is_active, true)
    LEFT JOIN auth.role_permissions rp ON rp.id_rol = r.id AND COALESCE(rp.is_active, true)
    LEFT JOIN auth.permission p ON p.id_permission = rp.id_permission AND COALESCE(p.is_active, true) AND p.code LIKE 'pta.%'
), decision AS (
  SELECT 'componente'::text AS origen, a.id::text AS id, a.pta_id::text AS pta_id, a.componente, NULL::text AS nivel,
         NULL::text AS territorial, a.estado, a.aprobador_id AS actor_id, a.aprobador_rol AS rol_registrado,
         a.fecha_aprobacion AS fecha
    FROM academic_work_plan."PtaComponentApproval" a
   WHERE a.estado IN ('aprobado', 'devuelto')
  UNION ALL
  SELECT 'par_territorial', t.id::text, t.pta_id::text, t.componente, t.nivel::text,
         COALESCE(t.territorial_nombre, t.territorial_id::text), t.estado, t.actor_id, t.actor_rol, t.fecha_decision
    FROM academic_work_plan."PtaTerritorialApproval" t
   WHERE t.estado IN ('aprobado', 'devuelto')
), candidatos AS (
  SELECT d.origen, d.id, rp.rol_nombre,
         CASE WHEN rp.rol_codigo IN ('SUPER_ADMIN', 'super_admin') THEN 3
              WHEN rp.permiso = 'pta.approve.all' THEN 2 ELSE 1 END AS prioridad
    FROM decision d
    JOIN rol_permiso rp ON rp.id_user = d.actor_id
   WHERE rp.rol_codigo IN ('SUPER_ADMIN', 'super_admin')
      OR rp.permiso = 'pta.approve.all'
      OR rp.permiso IN (SELECT pc.permiso FROM permiso_componente pc
                         WHERE pc.componente = d.componente AND (d.nivel IS NULL OR pc.nivel IS NULL OR pc.nivel = d.nivel))
), esperado AS (
  SELECT c.origen, c.id, string_agg(DISTINCT c.rol_nombre, ', ' ORDER BY c.rol_nombre) AS rol_esperado
    FROM candidatos c
   WHERE c.prioridad = (SELECT min(x.prioridad) FROM candidatos x WHERE x.origen = c.origen AND x.id = c.id)
   GROUP BY c.origen, c.id
), cruce AS (
  SELECT d.*, e.rol_esperado,
         CASE WHEN e.rol_esperado IS NULL THEN 'sin_rol_actual_que_autorice'
              WHEN d.rol_registrado = e.rol_esperado THEN 'coincide' ELSE 'difiere' END AS resultado
    FROM decision d LEFT JOIN esperado e USING (origen, id)
)
SELECT origen, id, pta_id, componente, nivel, territorial, estado, fecha, actor_id, rol_registrado, rol_esperado, resultado
  FROM cruce
 WHERE resultado <> 'coincide'
 ORDER BY fecha DESC NULLS LAST
 LIMIT 500;

ROLLBACK;
