-- ============================================================================
-- 083 · Roles territoriales en Programación Académica (EFDS-2315) y periodo
--       extraordinario para el administrador del módulo (EFDS-2346).
--
-- 1) Quien revisa o aprueba docencia TERRITORIAL firma en Programación Académica
--    (EFDS-2315), pero los roles creados a mano para eso en cada ambiente solo tienen
--    permisos `pta.*`: el módulo se muestra por el PREFIJO del permiso y no lo veían.
--    Reciben `programacion-academica.docentes.disponibilidad`, la misma lectura que la
--    064 dio a los demás revisores y aprobadores. Se eligen por el permiso que ya
--    tienen, no por su código, que cambia entre ambientes.
--    NO da aprobaciones nuevas ni cambia el alcance: sin seccional se decide sobre
--    cualquier territorial y con seccional solo sobre la suya, como en el PTA.
--
-- 2) Permiso `programacion-academica.periodos.activar_extraordinario` para
--    ADMIN_PROGRAMACION y SUPER_ADMIN. El que existía (`pta.periodos.activar_extraordinario`,
--    migración global 672) sigue valiendo, pero por su prefijo le abriría al administrador el
--    módulo del PTA, al que no tiene acceso. Siguen el motivo obligatorio, uno a la vez y el
--    registro de quién y cuándo. Para retirarlo, se quita el permiso al rol en Roles y Permisos.
--
-- Forward-only e idempotente. SQL puro. No quita nada a nadie y respeta un permiso que
-- alguien haya desactivado a propósito (la fila ya existe).
-- ============================================================================
INSERT INTO auth.role_permissions (id_rol, id_permission, is_active)
SELECT r.id, p.id_permission, TRUE
  FROM auth.role r
  JOIN auth.permission p ON p.code = 'programacion-academica.docentes.disponibilidad'
 WHERE COALESCE(r.is_active, TRUE)
   AND EXISTS (SELECT 1 FROM auth.role_permissions x JOIN auth.permission q ON q.id_permission = x.id_permission
                WHERE x.id_rol = r.id AND COALESCE(x.is_active, TRUE)
                  AND q.code IN ('pta.review.academica.territorial.pregrado', 'pta.review.academica.territorial.posgrado',
                                 'pta.approve.academica.territorial.pregrado', 'pta.approve.academica.territorial.posgrado'))
   AND NOT EXISTS (SELECT 1 FROM auth.role_permissions x WHERE x.id_rol = r.id AND x.id_permission = p.id_permission);

INSERT INTO auth.permission (id_permission, code, name, description, id_module, is_active)
SELECT gen_random_uuid(), 'programacion-academica.periodos.activar_extraordinario',
       'Programación — Activar periodo extraordinario',
       'Permite activar un periodo como segundo periodo en curso, con motivo. No cierra el periodo activo ni termina sus PTA',
       (SELECT id_module FROM auth.module WHERE code = 'programacion-academica'), TRUE
 WHERE NOT EXISTS (SELECT 1 FROM auth.permission WHERE code = 'programacion-academica.periodos.activar_extraordinario');

INSERT INTO auth.role_permissions (id_rol, id_permission, is_active)
SELECT r.id, p.id_permission, TRUE
  FROM auth.role r
  JOIN auth.permission p ON p.code = 'programacion-academica.periodos.activar_extraordinario'
 WHERE r.code IN ('ADMIN_PROGRAMACION', 'SUPER_ADMIN', 'super_admin')
   AND NOT EXISTS (SELECT 1 FROM auth.role_permissions x WHERE x.id_rol = r.id AND x.id_permission = p.id_permission);

-- Sin el permiso sembrado no habría nada que dar: mejor fallar (y reintentar) que quedar aplicada sin efecto.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.permission WHERE code = 'programacion-academica.docentes.disponibilidad') THEN
    RAISE EXCEPTION '083: falta el permiso de disponibilidad docente: aplique antes las migraciones 004 y 017 de este servicio';
  END IF;
END $$;
