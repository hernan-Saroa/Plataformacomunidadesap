-- ============================================================================
-- MIGRACIÓN 044: Limpieza segura de data basura (bloques y espacios seed de
--                prueba) en Sedes Centrales (SEDE-CENTRAL, SEDE-ROSALES,
--                SEDE-TEUSAQUILLO)
-- Alcance (100% seguro e idempotente para Local / DEV / QA):
--   - Opera EXCLUSIVAMENTE sobre los 11 bloques semilla iniciales de Nivel
--     Central (migración 009) que NO provienen de la Plantilla UMI v1:
--       * SEDE-CENTRAL:     BLQ-A, BLQ-B, BLQ-C, BLQ-D, BLQ-E
--       * SEDE-ROSALES:     BLQ-ROS-1, BLQ-ROS-2, BLQ-ROS-3
--       * SEDE-TEUSAQUILLO: BLQ-TEUS-1, BLQ-TEUS-2, BLQ-TEUS-3
--   - NUNCA modifica ni elimina los 4 bloques oficiales del Excel (migración 041):
--       BLQ-ACAD-01, BLQ-ADM-01, BLQ-ROS-ADM, BLQ-TEU-ADM ni sus 64 espacios.
--   - NUNCA modifica bloques ni espacios de Direcciones Territoriales o CETAPs.
--   - Protección de integridad histórica:
--       1) Espacios seed SIN solicitudes asociadas -> DELETE limpio.
--       2) Espacios seed CON solicitudes históricas asociadas -> NO se borran;
--          se marcan is_activo = FALSE y estado = 'INACTIVO' para ocultarlos
--          de los formularios e inventario sin perder id_espacio histórico.
--       3) Bloques seed sin espacios restantes -> DELETE limpio; bloques seed
--          con espacios históricos -> is_activo = FALSE.
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", public;

DO $$
DECLARE
  v_espacios_eliminados  INT := 0;
  v_espacios_inactivados INT := 0;
  v_bloques_eliminados   INT := 0;
  v_bloques_inactivados  INT := 0;
BEGIN
  -- 1. Eliminar físicamente espacios de los 11 bloques seed de Nivel Central
  --    que NO tienen solicitudes de mantenimiento asociadas
  WITH bloques_seed AS (
    SELECT b.id_bloque
      FROM "infrastructure-management".bloque_edificio b
      JOIN "infrastructure-management".sede s ON s.id_sede = b.id_sede
     WHERE (s.codigo = 'SEDE-CENTRAL'     AND b.codigo IN ('BLQ-A', 'BLQ-B', 'BLQ-C', 'BLQ-D', 'BLQ-E'))
        OR (s.codigo = 'SEDE-ROSALES'     AND b.codigo IN ('BLQ-ROS-1', 'BLQ-ROS-2', 'BLQ-ROS-3'))
        OR (s.codigo = 'SEDE-TEUSAQUILLO' AND b.codigo IN ('BLQ-TEUS-1', 'BLQ-TEUS-2', 'BLQ-TEUS-3'))
  )
  DELETE FROM "infrastructure-management".espacio_fisico e
   WHERE e.id_bloque IN (SELECT id_bloque FROM bloques_seed)
     AND NOT EXISTS (
       SELECT 1
         FROM "infrastructure-management".solicitud_mantenimiento sm
        WHERE sm.id_espacio = e.id_espacio
     );
  GET DIAGNOSTICS v_espacios_eliminados = ROW_COUNT;

  -- 2. Inactivar (soft-delete) los espacios seed que SÍ tienen solicitudes históricas
  WITH bloques_seed AS (
    SELECT b.id_bloque
      FROM "infrastructure-management".bloque_edificio b
      JOIN "infrastructure-management".sede s ON s.id_sede = b.id_sede
     WHERE (s.codigo = 'SEDE-CENTRAL'     AND b.codigo IN ('BLQ-A', 'BLQ-B', 'BLQ-C', 'BLQ-D', 'BLQ-E'))
        OR (s.codigo = 'SEDE-ROSALES'     AND b.codigo IN ('BLQ-ROS-1', 'BLQ-ROS-2', 'BLQ-ROS-3'))
        OR (s.codigo = 'SEDE-TEUSAQUILLO' AND b.codigo IN ('BLQ-TEUS-1', 'BLQ-TEUS-2', 'BLQ-TEUS-3'))
  )
  UPDATE "infrastructure-management".espacio_fisico e
     SET is_activo  = FALSE,
         estado     = 'INACTIVO',
         updated_at = NOW()
   WHERE e.id_bloque IN (SELECT id_bloque FROM bloques_seed)
     AND (e.is_activo = TRUE OR e.estado <> 'INACTIVO');
  GET DIAGNOSTICS v_espacios_inactivados = ROW_COUNT;

  -- 3. Eliminar bloques seed que quedaron sin espacios
  DELETE FROM "infrastructure-management".bloque_edificio b
   USING "infrastructure-management".sede s
   WHERE s.id_sede = b.id_sede
     AND (
          (s.codigo = 'SEDE-CENTRAL'     AND b.codigo IN ('BLQ-A', 'BLQ-B', 'BLQ-C', 'BLQ-D', 'BLQ-E'))
       OR (s.codigo = 'SEDE-ROSALES'     AND b.codigo IN ('BLQ-ROS-1', 'BLQ-ROS-2', 'BLQ-ROS-3'))
       OR (s.codigo = 'SEDE-TEUSAQUILLO' AND b.codigo IN ('BLQ-TEUS-1', 'BLQ-TEUS-2', 'BLQ-TEUS-3'))
     )
     AND NOT EXISTS (
       SELECT 1
         FROM "infrastructure-management".espacio_fisico e
        WHERE e.id_bloque = b.id_bloque
     );
  GET DIAGNOSTICS v_bloques_eliminados = ROW_COUNT;

  -- 4. Inactivar bloques seed que conservan espacios históricos referenciados
  UPDATE "infrastructure-management".bloque_edificio b
     SET is_activo  = FALSE,
         updated_at = NOW()
    FROM "infrastructure-management".sede s
   WHERE s.id_sede = b.id_sede
     AND (
          (s.codigo = 'SEDE-CENTRAL'     AND b.codigo IN ('BLQ-A', 'BLQ-B', 'BLQ-C', 'BLQ-D', 'BLQ-E'))
       OR (s.codigo = 'SEDE-ROSALES'     AND b.codigo IN ('BLQ-ROS-1', 'BLQ-ROS-2', 'BLQ-ROS-3'))
       OR (s.codigo = 'SEDE-TEUSAQUILLO' AND b.codigo IN ('BLQ-TEUS-1', 'BLQ-TEUS-2', 'BLQ-TEUS-3'))
     )
     AND b.is_activo = TRUE;
  GET DIAGNOSTICS v_bloques_inactivados = ROW_COUNT;

  RAISE NOTICE '[044_limpieza_sedes_centrales] Espacios eliminados: %, inactivados (con historial): % | Bloques eliminados: %, inactivados: %',
    v_espacios_eliminados, v_espacios_inactivados, v_bloques_eliminados, v_bloques_inactivados;
END $$;

COMMIT;
