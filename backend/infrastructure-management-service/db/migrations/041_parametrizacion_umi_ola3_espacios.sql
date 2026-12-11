-- ============================================================================
-- MIGRACIÓN 041: Parametrización UMI v1 - Ola 3 (Hoja 3: Bloques y Espacios)
-- Fuente: Plantilla de parametrización – Módulo Gestión de Infraestructura v1
-- Tablas destino:
--   - "infrastructure-management".bloque_edificio
--   - "infrastructure-management".espacio_fisico
-- Alcance (100% no destructivo e idempotente para Local / DEV / QA):
--   - Crea/actualiza mediante UPSERT los 4 bloques reales del Nivel Central:
--       * SEDE-CENTRAL     -> BLQ-ACAD-01 (Bloque 1 Académico, 3 pisos)
--       * SEDE-CENTRAL     -> BLQ-ADM-01  (Bloque Administrativo, 3 pisos)
--       * SEDE-ROSALES     -> BLQ-ROS-ADM (Bloque Administrativo, 2 pisos)
--       * SEDE-TEUSAQUILLO -> BLQ-TEU-ADM (Bloque Administrativo, 3 pisos)
--   - Crea/actualiza mediante UPSERT los 64 espacios físicos reales reportados
--     en Hoja 3 (filas 6..69), con códigos limpios <= 50 chars, nombres
--     normalizados, tipo corregido (AULA / OFICINA / BIBLIOTECA), equipamiento
--     y estado (AULA-215 como INACTIVO / Fuera de servicio).
--   - NO elimina ni inactiva bloques ni espacios previos (seed/QA) para
--     mantener 100% intactas las solicitudes existentes y sus FKs en Local,
--     DEV y QA.
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", public;

DO $$
DECLARE
  v_sede_central     UUID;
  v_sede_rosales     UUID;
  v_sede_teusaquillo UUID;
  v_blq_acad_01      UUID;
  v_blq_adm_01       UUID;
  v_blq_ros_adm      UUID;
  v_blq_teu_adm      UUID;
  v_espacios_upsert  INT := 0;
BEGIN
  -- 1. Resolver UUIDs reales de las 3 sedes de Nivel Central
  SELECT id_sede INTO v_sede_central     FROM "infrastructure-management".sede WHERE codigo = 'SEDE-CENTRAL'     LIMIT 1;
  SELECT id_sede INTO v_sede_rosales     FROM "infrastructure-management".sede WHERE codigo = 'SEDE-ROSALES'     LIMIT 1;
  SELECT id_sede INTO v_sede_teusaquillo FROM "infrastructure-management".sede WHERE codigo = 'SEDE-TEUSAQUILLO' LIMIT 1;

  IF v_sede_central IS NULL THEN
    RAISE EXCEPTION '[041_ola3_espacios] No se encontró SEDE-CENTRAL en "infrastructure-management".sede';
  END IF;

  -- 2. UPSERT de los 4 bloques reales (sin colisionar con BLQ-A..E / BLQ-ROS-1..3 / BLQ-TEUS-1..3)
  INSERT INTO "infrastructure-management".bloque_edificio
    (id_sede, codigo, nombre, pisos, descripcion, is_activo)
  VALUES
    (v_sede_central, 'BLQ-ACAD-01', 'Bloque 1 Académico', 3, 'Bloque académico oficial de Sede Central (Plantilla Parametrización UMI v1).', TRUE)
  ON CONFLICT (id_sede, codigo) DO UPDATE
    SET nombre      = EXCLUDED.nombre,
        pisos       = EXCLUDED.pisos,
        descripcion = EXCLUDED.descripcion,
        is_activo   = TRUE,
        updated_at  = NOW()
  RETURNING id_bloque INTO v_blq_acad_01;

  INSERT INTO "infrastructure-management".bloque_edificio
    (id_sede, codigo, nombre, pisos, descripcion, is_activo)
  VALUES
    (v_sede_central, 'BLQ-ADM-01', 'Bloque Administrativo', 3, 'Bloque administrativo oficial de Sede Central (Plantilla Parametrización UMI v1).', TRUE)
  ON CONFLICT (id_sede, codigo) DO UPDATE
    SET nombre      = EXCLUDED.nombre,
        pisos       = EXCLUDED.pisos,
        descripcion = EXCLUDED.descripcion,
        is_activo   = TRUE,
        updated_at  = NOW()
  RETURNING id_bloque INTO v_blq_adm_01;

  IF v_sede_rosales IS NOT NULL THEN
    INSERT INTO "infrastructure-management".bloque_edificio
      (id_sede, codigo, nombre, pisos, descripcion, is_activo)
    VALUES
      (v_sede_rosales, 'BLQ-ROS-ADM', 'Bloque Administrativo', 2, 'Bloque administrativo oficial de Sede Alterna Rosales (Plantilla Parametrización UMI v1).', TRUE)
    ON CONFLICT (id_sede, codigo) DO UPDATE
      SET nombre      = EXCLUDED.nombre,
          pisos       = EXCLUDED.pisos,
          descripcion = EXCLUDED.descripcion,
          is_activo   = TRUE,
          updated_at  = NOW()
    RETURNING id_bloque INTO v_blq_ros_adm;
  END IF;

  IF v_sede_teusaquillo IS NOT NULL THEN
    INSERT INTO "infrastructure-management".bloque_edificio
      (id_sede, codigo, nombre, pisos, descripcion, is_activo)
    VALUES
      (v_sede_teusaquillo, 'BLQ-TEU-ADM', 'Bloque Administrativo', 3, 'Bloque administrativo oficial de Sede Alterna Teusaquillo (Plantilla Parametrización UMI v1).', TRUE)
    ON CONFLICT (id_sede, codigo) DO UPDATE
      SET nombre      = EXCLUDED.nombre,
          pisos       = EXCLUDED.pisos,
          descripcion = EXCLUDED.descripcion,
          is_activo   = TRUE,
          updated_at  = NOW()
    RETURNING id_bloque INTO v_blq_teu_adm;
  END IF;

  -- 3. UPSERT de los 31 espacios del Bloque 1 Académico (SEDE-CENTRAL)
  INSERT INTO "infrastructure-management".espacio_fisico
    (id_bloque, codigo, nombre, tipo, piso, capacidad, tiene_aire_acondicionado, tiene_videobeam, tiene_computadores, estado, is_activo)
  VALUES
    -- Piso 1 (8 aulas)
    (v_blq_acad_01, 'AULA-101',      'Aula 101',                              'AULA', 1, 30, FALSE, TRUE,  TRUE,  'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-102',      'Aula 102',                              'AULA', 1, 30, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-103',      'Aula 103',                              'AULA', 1, 34, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-104',      'Aula 104',                              'AULA', 1, 35, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-105',      'Aula 105',                              'AULA', 1, 32, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-106',      'Aula 106',                              'AULA', 1, 36, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-107',      'Aula 107',                              'AULA', 1, 26, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-108',      'Aula 108',                              'AULA', 1, 32, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    -- Piso 2 (8 aulas + 2 aulas magnas + Aula 215 fuera de servicio)
    (v_blq_acad_01, 'AULA-201',      'Aula 201',                              'AULA', 2, 34, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-202',      'Aula 202',                              'AULA', 2, 31, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-203',      'Aula 203',                              'AULA', 2, 32, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-204',      'Aula 204',                              'AULA', 2, 35, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-205',      'Aula 205',                              'AULA', 2, 34, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-206',      'Aula 206',                              'AULA', 2, 38, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-207',      'Aula 207',                              'AULA', 2, 38, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-208',      'Aula 208',                              'AULA', 2, 34, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-MAGNA-01', 'Aula Magna Mauricio Betancourt García', 'AULA', 2, 26, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-MAGNA-02', 'Aula Magna Tito Huertas',               'AULA', 2, 26, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-215',      'Aula 215',                              'AULA', 2, 24, FALSE, TRUE,  FALSE, 'INACTIVO',   FALSE),
    -- Piso 3 (8 aulas + 4 aulas nombradas)
    (v_blq_acad_01, 'AULA-301',      'Aula 301',                              'AULA', 3, 25, FALSE, TRUE,  TRUE,  'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-302',      'Aula 302',                              'AULA', 3, 26, TRUE,  TRUE,  TRUE,  'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-303',      'Aula 303',                              'AULA', 3, 24, TRUE,  TRUE,  TRUE,  'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-304',      'Aula 304',                              'AULA', 3, 23, FALSE, TRUE,  TRUE,  'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-305',      'Aula 305',                              'AULA', 3, 38, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-306',      'Aula 306',                              'AULA', 3, 38, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-307',      'Aula 307',                              'AULA', 3, 36, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-308',      'Aula 308',                              'AULA', 3, 34, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-ALLR',     'Aula Alberto Lleras Restrepo',          'AULA', 3, 42, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-ALP',      'Aula Alfonso López Pumarejo',           'AULA', 3, 20, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-CLLR',     'Aula Carlos Lleras Restrepo',           'AULA', 3, 24, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE),
    (v_blq_acad_01, 'AULA-GN',       'Aula Guillermo Nannetti',               'AULA', 3, 26, FALSE, TRUE,  FALSE, 'DISPONIBLE', TRUE)
  ON CONFLICT (id_bloque, codigo) DO UPDATE
    SET nombre                   = EXCLUDED.nombre,
        tipo                     = EXCLUDED.tipo,
        piso                     = EXCLUDED.piso,
        capacidad                = EXCLUDED.capacidad,
        tiene_aire_acondicionado = EXCLUDED.tiene_aire_acondicionado,
        tiene_videobeam          = EXCLUDED.tiene_videobeam,
        tiene_computadores       = EXCLUDED.tiene_computadores,
        estado                   = EXCLUDED.estado,
        is_activo                = EXCLUDED.is_activo,
        updated_at               = NOW();
  v_espacios_upsert := v_espacios_upsert + 31;

  -- 4. UPSERT de los 31 espacios del Bloque Administrativo (SEDE-CENTRAL)
  INSERT INTO "infrastructure-management".espacio_fisico
    (id_bloque, codigo, nombre, tipo, piso, capacidad, tiene_aire_acondicionado, tiene_videobeam, tiene_computadores, estado, is_activo)
  VALUES
    (v_blq_adm_01, 'OF-OCI',     'Oficina de Control Interno',                                         'OFICINA',    2, 14, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-INT',     'Oficina de Internacionalización',                                    'OFICINA',    2, 16, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-PLAN',    'Oficina de Planeación',                                              'OFICINA',    3, 12, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-JUR',     'Oficina Asesora Jurídica',                                           'OFICINA',    2, 6,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-OTIC',    'Oficina de Tecnologías de la Información y las Comunicaciones',      'OFICINA',    3, 18, TRUE,  FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-OCID',    'Oficina de Control Interno Disciplinario',                           'OFICINA',    2, 6,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-COM',     'Equipo de Comunicaciones',                                           'OFICINA',    3, 13, TRUE,  FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DEC-PRE', 'Decanatura de Pregrados',                                            'OFICINA',    1, 13, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DEC-POS', 'Decanatura de Posgrados',                                            'OFICINA',    2, 24, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-GEA',     'Grupo de Evaluación Académica',                                      'OFICINA',    2, 6,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-CAP',     'Dirección de Capacitaciones',                                        'OFICINA',    1, 14, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-BIE',     'Dirección de Bienestar Universitario',                               'OFICINA',    1, 16, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-RYC',     'Dirección de Registro y Control',                                    'OFICINA',    1, 15, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-ESV',     'Dirección de Entornos y Servicios Virtuales',                        'OFICINA',    2, 9,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-GGP',     'Grupo de Gestión Profesoral',                                        'OFICINA',    2, 5,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-PUB',     'Grupo de Publicaciones',                                             'OFICINA',    2, 12, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'BIB-CDIM',   'Grupo de Biblioteca y CDIM',                                         'BIBLIOTECA', 2, 16, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-GDI',     'Grupo de Administración Documental y Gestión de la Información',     'OFICINA',    1, 18, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-SNI',     'Subdirección Nacional de Investigaciones',                           'OFICINA',    2, 16, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-SNSA',    'Subdirección Nacional de Servicios Académicos',                      'OFICINA',    2, 10, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-SNA',     'Subdirección Nacional Académica',                                    'OFICINA',    2, 8,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-SNPI',    'Subdirección Nacional de Proyección Institucional',                  'OFICINA',    1, 14, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DN',      'Dirección Nacional',                                                 'OFICINA',    3, 4,  TRUE,  FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-SNGC',    'Subdirección Nacional de Gestión Corporativa',                       'OFICINA',    3, 7,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DAC',     'Dirección de Atención al Ciudadano',                                 'OFICINA',    1, 11, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DTH',     'Dirección de Talento Humano',                                        'OFICINA',    2, 14, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DFIN',    'Dirección Financiera',                                               'OFICINA',    3, 8,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DCON',    'Dirección de Contratación',                                          'OFICINA',    3, 8,  FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-ALM',     'Grupo de Almacén e Inventarios',                                     'OFICINA',    2, 14, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-GIM',     'Grupo de Infraestructura y Mantenimiento',                           'OFICINA',    2, 19, TRUE,  TRUE,  TRUE, 'DISPONIBLE', TRUE),
    (v_blq_adm_01, 'OF-DFAGE',   'Dirección de Fortalecimiento y Apoyo a la Gestión Estatal',          'OFICINA',    1, 14, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE)
  ON CONFLICT (id_bloque, codigo) DO UPDATE
    SET nombre                   = EXCLUDED.nombre,
        tipo                     = EXCLUDED.tipo,
        piso                     = EXCLUDED.piso,
        capacidad                = EXCLUDED.capacidad,
        tiene_aire_acondicionado = EXCLUDED.tiene_aire_acondicionado,
        tiene_videobeam          = EXCLUDED.tiene_videobeam,
        tiene_computadores       = EXCLUDED.tiene_computadores,
        estado                   = EXCLUDED.estado,
        is_activo                = EXCLUDED.is_activo,
        updated_at               = NOW();
  v_espacios_upsert := v_espacios_upsert + 31;

  -- 5. UPSERT del espacio oficial de Sede Alterna Rosales (1 espacio)
  IF v_blq_ros_adm IS NOT NULL THEN
    INSERT INTO "infrastructure-management".espacio_fisico
      (id_bloque, codigo, nombre, tipo, piso, capacidad, tiene_aire_acondicionado, tiene_videobeam, tiene_computadores, estado, is_activo)
    VALUES
      (v_blq_ros_adm, 'OF-EAG', 'Escuela de Alto Gobierno', 'OFICINA', 2, 15, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE)
    ON CONFLICT (id_bloque, codigo) DO UPDATE
      SET nombre                   = EXCLUDED.nombre,
          tipo                     = EXCLUDED.tipo,
          piso                     = EXCLUDED.piso,
          capacidad                = EXCLUDED.capacidad,
          tiene_aire_acondicionado = EXCLUDED.tiene_aire_acondicionado,
          tiene_videobeam          = EXCLUDED.tiene_videobeam,
          tiene_computadores       = EXCLUDED.tiene_computadores,
          estado                   = EXCLUDED.estado,
          is_activo                = EXCLUDED.is_activo,
          updated_at               = NOW();
    v_espacios_upsert := v_espacios_upsert + 1;
  END IF;

  -- 6. UPSERT del espacio oficial de Sede Alterna Teusaquillo (1 espacio)
  IF v_blq_teu_adm IS NOT NULL THEN
    INSERT INTO "infrastructure-management".espacio_fisico
      (id_bloque, codigo, nombre, tipo, piso, capacidad, tiene_aire_acondicionado, tiene_videobeam, tiene_computadores, estado, is_activo)
    VALUES
      (v_blq_teu_adm, 'OF-DPS', 'Dirección de Procesos de Selección', 'OFICINA', 3, 15, FALSE, FALSE, TRUE, 'DISPONIBLE', TRUE)
    ON CONFLICT (id_bloque, codigo) DO UPDATE
      SET nombre                   = EXCLUDED.nombre,
          tipo                     = EXCLUDED.tipo,
          piso                     = EXCLUDED.piso,
          capacidad                = EXCLUDED.capacidad,
          tiene_aire_acondicionado = EXCLUDED.tiene_aire_acondicionado,
          tiene_videobeam          = EXCLUDED.tiene_videobeam,
          tiene_computadores       = EXCLUDED.tiene_computadores,
          estado                   = EXCLUDED.estado,
          is_activo                = EXCLUDED.is_activo,
          updated_at               = NOW();
    v_espacios_upsert := v_espacios_upsert + 1;
  END IF;

  RAISE NOTICE '[041_ola3_espacios] UPSERT completado: 4 bloques reales y % espacios físicos oficiales (sin afectar registros previos).', v_espacios_upsert;
END $$;

COMMIT;
