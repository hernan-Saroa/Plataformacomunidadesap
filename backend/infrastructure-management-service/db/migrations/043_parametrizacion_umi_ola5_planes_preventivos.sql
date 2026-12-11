-- ============================================================================
-- MIGRACIÓN 043: Parametrización UMI v1 - Hoja 8 (Planes de Mantenimiento
--                Preventivo Recurrente / RF-INF-011)
-- Fuente: Plantilla de parametrización – Módulo Gestión de Infraestructura v1
-- Alcance (100% aditivo, no destructivo e idempotente para Local / DEV / QA):
--   1. Crea la tabla "infrastructure-management".plan_mantenimiento_preventivo
--      para gestionar el cronograma recurrente de rutinas preventivas UMI.
--   2. Carga mediante UPSERT las 11 rutinas reales reportadas en la Hoja 8
--      (9 semanales y 2 quincenales), aplicando las correcciones necesarias:
--        * Reubica el título de rutina que venía desplazado en la columna Sede.
--        * Asigna sede sugerida SEDE-CENTRAL y categoría técnica sugerida
--          (CS_001, CS_004, CS_005, CS_006, CS_008).
--        * Corrige errores ortográficos de origen (ej. "eclectrica",
--          "verificarion", "posoble", "deterior", "parquedaero", "Veerificar").
--        * Deja fecha_inicio = NULL y requiere_confirmacion_umi = TRUE para
--          no disparar órdenes automáticas sin aprobación previa de la UMI.
--   3. NO altera ni elimina ninguna tabla, solicitud ni dato existente.
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", public;

CREATE TABLE IF NOT EXISTS "infrastructure-management".plan_mantenimiento_preventivo (
    id_plan                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo                   VARCHAR(30) NOT NULL UNIQUE,
    nombre                   VARCHAR(200) NOT NULL,
    id_sede                  UUID NULL REFERENCES "infrastructure-management".sede(id_sede) ON DELETE SET NULL,
    sede_nombre_referencia   VARCHAR(150) NULL,
    ubicacion_equipo         VARCHAR(250) NOT NULL,
    codigo_categoria         VARCHAR(20) NOT NULL DEFAULT 'CS_008',
    actividad                TEXT NOT NULL,
    periodicidad             VARCHAR(20) NOT NULL DEFAULT 'SEMANAL',
    responsable_perfil       VARCHAR(40) NULL,
    responsable_nombre       VARCHAR(150) NULL,
    fecha_inicio             DATE NULL,
    proxima_ejecucion        DATE NULL,
    ultima_ejecucion         TIMESTAMPTZ NULL,
    ultima_solicitud_id      UUID NULL REFERENCES "infrastructure-management".solicitud_mantenimiento(id_solicitud) ON DELETE SET NULL,
    requiere_confirmacion_umi BOOLEAN NOT NULL DEFAULT TRUE,
    observaciones            TEXT NULL,
    is_activo                BOOLEAN NOT NULL DEFAULT TRUE,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plan_preventivo_activo
  ON "infrastructure-management".plan_mantenimiento_preventivo (is_activo, periodicidad);

CREATE INDEX IF NOT EXISTS idx_plan_preventivo_sede
  ON "infrastructure-management".plan_mantenimiento_preventivo (id_sede);

COMMENT ON TABLE "infrastructure-management".plan_mantenimiento_preventivo IS
  'Catálogo parametrizable de rutinas recurrentes de mantenimiento preventivo UMI (RF-INF-011 / Hoja 8 Plantilla UMI v1).';

DO $$
DECLARE
  v_sede_central UUID;
BEGIN
  SELECT s.id_sede
    INTO v_sede_central
    FROM "infrastructure-management".sede s
   WHERE s.codigo = 'SEDE-CENTRAL'
   LIMIT 1;

  INSERT INTO "infrastructure-management".plan_mantenimiento_preventivo (
    codigo,
    nombre,
    id_sede,
    sede_nombre_referencia,
    ubicacion_equipo,
    codigo_categoria,
    actividad,
    periodicidad,
    responsable_perfil,
    responsable_nombre,
    fecha_inicio,
    proxima_ejecucion,
    requiere_confirmacion_umi,
    observaciones,
    is_activo
  ) VALUES
    (
      'PRV-UMI-001',
      'Recolección de hojas en terrazas',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Entrada peatonal, terraza de Dirección Nacional y escalera metálica',
      'CS_006',
      'Recolección de hojas y lavado general de bajantes.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Confirmar sede, categoría sugerida CS_006, técnico responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-002',
      'Revisión de planta eléctrica',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Sótano - Planta eléctrica',
      'CS_008',
      'Revisión del nivel de aceite, verificación de temperatura y verificación de su funcionamiento.',
      'SEMANAL',
      'TECNICO_ELECTRICO_ESPECIALIZADO',
      'Yimmy Orlando Riaño Ruiz (Sugerido P3)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Equipo crítico sugerido en CS_008 con perfil eléctrico P3; confirmar fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-003',
      'Revisión de UPS',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'OTIC y planta eléctrica',
      'CS_008',
      'Verificación de las variables técnicas de los sistemas UPS.',
      'SEMANAL',
      'TECNICO_ELECTRICO_ESPECIALIZADO',
      'Yimmy Orlando Riaño Ruiz (Sugerido P3)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Equipo crítico sugerido en CS_008 con perfil eléctrico P3; confirmar fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-004',
      'Lavado de marquesinas',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Entrada peatonal, ingreso hall e ingreso Alto Gobierno',
      'CS_006',
      'Recolección de hojas y lavado general de los vidrios.',
      'QUINCENAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Validar si el ingreso Alto Gobierno corresponde a Sede Central o Sede Alterna Rosales y confirmar fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-005',
      'Revisión de chapas de puertas de salones',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Pisos 1, 2 y 3 del Bloque 1 Académico',
      'CS_001',
      'Verificar funcionamiento de chapas; posible arreglo o cambio de las mismas.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_001 (Cerrajería y Carpintería); confirmar responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-006',
      'Revisión de sillas de salones',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Pisos 1, 2 y 3 del Bloque 1 Académico',
      'CS_001',
      'Verificar deterioro de mobiliario (sillas) y posible intervención.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_001; confirmar responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-007',
      'Revisión de pintura en salones',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Pisos 1, 2 y 3 del Bloque 1 Académico',
      'CS_005',
      'Verificar deterioro en la pintura y posible intervención.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_005 (Infraestructura Física y Obras Menores); confirmar responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-008',
      'Revisión de sensores de inodoros',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Bloque 1 Académico y Bloque Administrativo',
      'CS_004',
      'Verificar el normal funcionamiento de los sensores de inodoros.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_004 (Plomería y Fontanería); confirmar responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-009',
      'Revisión de sensores de lavamanos',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Bloque 1 Académico y Bloque Administrativo',
      'CS_004',
      'Verificar el normal funcionamiento de los sensores de lavamanos.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_004 (Plomería y Fontanería); confirmar responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-010',
      'Revisión de sensores de orinales',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Bloque 1 Académico y Bloque Administrativo',
      'CS_004',
      'Verificar el normal funcionamiento de los sensores de orinales.',
      'SEMANAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_004 (Plomería y Fontanería); confirmar responsable y fecha de inicio.',
      TRUE
    ),
    (
      'PRV-UMI-011',
      'Arreglo y organización de ferretería',
      v_sede_central,
      'Sede Central - Bogotá D.C.',
      'Parqueadero Sede Central',
      'CS_005',
      'Verificar cantidad de insumos y organizar los elementos que no se encuentren en el lugar correspondiente.',
      'QUINCENAL',
      'TECNICO_UMI_MULTIPROPOSITO',
      'Por confirmar (Técnico UMI Multipropósito)',
      NULL,
      NULL,
      TRUE,
      'Cargada desde Hoja 8 (Plantilla UMI v1). Categoría sugerida CS_005; confirmar responsable y fecha de inicio.',
      TRUE
    )
  ON CONFLICT (codigo) DO UPDATE
    SET nombre                 = EXCLUDED.nombre,
        id_sede                = COALESCE("infrastructure-management".plan_mantenimiento_preventivo.id_sede, EXCLUDED.id_sede),
        sede_nombre_referencia = COALESCE("infrastructure-management".plan_mantenimiento_preventivo.sede_nombre_referencia, EXCLUDED.sede_nombre_referencia),
        ubicacion_equipo       = EXCLUDED.ubicacion_equipo,
        actividad              = EXCLUDED.actividad,
        periodicidad           = EXCLUDED.periodicidad,
        updated_at             = NOW();

  RAISE NOTICE '[043_ola5_preventivos] Tabla plan_mantenimiento_preventivo lista con las 11 rutinas oficiales UMI.';
END $$;

COMMIT;
