-- ============================================================================
-- MIGRACIÓN 039: Parametrización UMI v1 - Ola 1 (Cambios de bajo riesgo)
-- Fuente: Plantilla de parametrización – Módulo Gestión de Infraestructura v1
-- Alcance (100% no destructivo e idempotente para Local / DEV / QA):
--   1. Hoja 5 (5_Categorias_SLA):
--      - Actualiza SLA de 2 días (48h) a 3 días (72h) en los parámetros
--        TIEMPO_RESP_DIAS_CAT_* y TIEMPO_RESPUESTA_DIAS sin modificar las
--        solicitudes existentes ni sus fechas límite ya calculadas.
--      - Asegura existencia dinámica de TIEMPO_RESP_DIAS_CAT_<id> para las
--        8 categorías oficiales CS_001..CS_008 según los IDs reales del entorno.
--   2. Hoja 6 (6_Parametros_Generales - bloque listo):
--      - PARAM_VOBO_VALORACION_CONFIG:
--          * requiereVoBoGlobal = false
--          * requiereVoBoMantenimientoMayor = false (UMI: NO)
--          * requiereVoBoContratacion = true (UMI: SI)
--          * requiereVoBoInsumos = true
--          * montoMinimoInsumosVoBoCop = 0 (UMI: CUALQUIER VALOR)
--          * modalidadVoBo = 'UN_ACTOR' (UMI: COORDINADOR GIM)
--          * categoriasCodigosVoBoObligatorio = ['CS_002', 'CS_008']
--      - PARAM_CONFORMIDAD_CIERRE_AUTOMATICO:
--          * plazoValor = 5, plazoUnidad = 'DIAS_HABILES'
--          * cierreAutomaticoActivo = false (UMI: NO)
--          * estadoDestino = 'CERRADA_SIN_RESPUESTA'
--          * intervaloVerificacionSegundos = 60
--      - PRIORIDAD: actualiza únicamente la descripción institucional oficial
--        de URGENTE, ALTA, MEDIA y BAJA sin alterar códigos, orden ni metadata.
--   3. Hoja 2 (2_Sedes - Nivel Central):
--      - Actualiza dirección y correo de contacto (jimmy.restrepo@esap.edu.co)
--        en SEDE-CENTRAL, SEDE-TEUSAQUILLO y SEDE-ROSALES conservando sus
--        códigos únicos, UUIDs, bloques, espacios y demás sedes intactas.
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", public;

-- ============================================================================
-- BLOQUE 1: HOJA 5 - CATEGORÍAS Y SLA (72 HORAS / 3 DÍAS NATURALES)
-- ============================================================================

-- 1.1 Actualizar todos los parámetros de tiempo de respuesta existentes en el
-- entorno (independiente de los IDs secuenciales de cada BD: 24..31, 32..39, 47..54)
UPDATE "infrastructure-management".catalogo_item
   SET is_activo = TRUE,
       metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'min', 1,
           'max', 3,
           'default', 3,
           'actual', 3,
           'unidad', 'DIAS_NATURALES',
           'modificadoPor', 'MIGRACION_039_PARAMETRIZACION_UMI_OLA1',
           'fechaModificacion', NOW()::text
       )
 WHERE catalogo = 'PARAMETRO_UMI'
   AND (
         codigo LIKE 'TIEMPO_RESP_DIAS_CAT_%'
      OR codigo = 'TIEMPO_RESPUESTA_DIAS'
   );

-- 1.2 Insertar parámetros faltantes dinámicamente para las 8 categorías
-- principales CS_001..CS_008 según su id_catalogo real en este entorno
INSERT INTO "infrastructure-management".catalogo_item (
    catalogo,
    codigo,
    nombre,
    descripcion,
    orden,
    is_activo,
    metadata
)
SELECT
    'PARAMETRO_UMI' AS catalogo,
    'TIEMPO_RESP_DIAS_CAT_' || LPAD(c.id_catalogo::text, 2, '0') AS codigo,
    'Tiempo respuesta ' || c.nombre || ' (días naturales 1..3)' AS nombre,
    'RF-INF-004: SLA categoría ' || c.codigo || '. Rango 1..3 días naturales (24-72h). Default 3 días (72h) según Plantilla Parametrización UMI v1.' AS descripcion,
    100 + COALESCE(c.orden, 1) AS orden,
    TRUE AS is_activo,
    jsonb_build_object(
        'idCategoria', c.id_catalogo,
        'codCategoriaCS', c.codigo,
        'nombreCategoriaCS', c.nombre,
        'min', 1,
        'max', 3,
        'default', 3,
        'actual', 3,
        'unidad', 'DIAS_NATURALES',
        'modificadoPor', 'MIGRACION_039_PARAMETRIZACION_UMI_OLA1',
        'fechaModificacion', NOW()::text
    ) AS metadata
FROM "infrastructure-management".catalogo_item c
WHERE c.catalogo = 'CATEGORIA_SERVICIO'
  AND c.codigo IN ('CS_001', 'CS_002', 'CS_003', 'CS_004', 'CS_005', 'CS_006', 'CS_007', 'CS_008')
  AND c.is_activo = TRUE
ON CONFLICT (catalogo, codigo) DO NOTHING;

-- ============================================================================
-- BLOQUE 2: HOJA 6 - PARÁMETROS GENERALES (VoBo, CONFORMIDAD, PRIORIDADES)
-- ============================================================================

-- 2.1 Configuración de Visto Bueno (VoBo) sobre Valoración Técnica
-- Resuelve dinámicamente los id_catalogo reales de CS_002 y CS_008 en esta BD
INSERT INTO "infrastructure-management".catalogo_item (
    catalogo,
    codigo,
    nombre,
    descripcion,
    orden,
    is_activo,
    metadata
)
VALUES (
    'PARAMETRO_UMI',
    'PARAM_VOBO_VALORACION_CONFIG',
    'Configuración Parametrizable de Visto Bueno (VoBo) sobre Valoración',
    'Reglas institucionales de exigencia de VoBo previo a ejecución (Plantilla Parametrización UMI v1 - Ola 1).',
    120,
    TRUE,
    jsonb_build_object(
        'requiereVoBoGlobal', FALSE,
        'requiereVoBoMantenimientoMayor', FALSE,
        'requiereVoBoContratacion', TRUE,
        'requiereVoBoInsumos', TRUE,
        'montoMinimoInsumosVoBoCop', 0,
        'modalidadVoBo', 'UN_ACTOR',
        'categoriasVoBoObligatorio', COALESCE(
            (
                SELECT jsonb_agg(c.id_catalogo ORDER BY c.id_catalogo)
                FROM "infrastructure-management".catalogo_item c
                WHERE c.catalogo = 'CATEGORIA_SERVICIO'
                  AND c.codigo IN ('CS_002', 'CS_008')
            ),
            '[48, 54]'::jsonb
        ),
        'categoriasCodigosVoBoObligatorio', jsonb_build_array('CS_002', 'CS_008'),
        'modificadoPor', 'MIGRACION_039_PARAMETRIZACION_UMI_OLA1',
        'fechaModificacion', NOW()::text
    )
)
ON CONFLICT (catalogo, codigo) DO UPDATE
SET is_activo = TRUE,
    metadata = COALESCE("infrastructure-management".catalogo_item.metadata, '{}'::jsonb) || EXCLUDED.metadata;

-- 2.2 Configuración de Plazo de Conformidad y Cierre Automático (RF-INF-008)
INSERT INTO "infrastructure-management".catalogo_item (
    catalogo,
    codigo,
    nombre,
    descripcion,
    orden,
    is_activo,
    metadata
)
VALUES (
    'PARAMETRO_UMI',
    'PARAM_CONFORMIDAD_CIERRE_AUTOMATICO',
    'Configuración de Plazo y Cierre Automático de Conformidad (EFDS-1737 / RF-INF-008)',
    'Parámetros institucionales del plazo de confirmación del solicitante (5 días hábiles) y automatización del cierre tras vencimiento (desactivado según Plantilla UMI v1).',
    60,
    TRUE,
    jsonb_build_object(
        'plazoValor', 5,
        'plazoUnidad', 'DIAS_HABILES',
        'cierreAutomaticoActivo', FALSE,
        'estadoDestino', 'CERRADA_SIN_RESPUESTA',
        'intervaloVerificacionSegundos', 60,
        'modificadoPor', 'MIGRACION_039_PARAMETRIZACION_UMI_OLA1',
        'fechaModificacion', NOW()::text
    )
)
ON CONFLICT (catalogo, codigo) DO UPDATE
SET is_activo = TRUE,
    metadata = COALESCE("infrastructure-management".catalogo_item.metadata, '{}'::jsonb) || EXCLUDED.metadata;

-- 2.3 Criterios oficiales de los 4 niveles de prioridad (actualización no destructiva)
UPDATE "infrastructure-management".catalogo_item
   SET descripcion = CASE codigo
       WHEN 'URGENTE' THEN 'Riesgo para personas o suspensión de actividades de inmediato.'
       WHEN 'ALTA'    THEN 'Afecta un evento programado en menos de 0.5 días.'
       WHEN 'MEDIA'   THEN 'Importante realizar el agendamiento entre 1 y 2 días.'
       WHEN 'BAJA'    THEN 'Atención programable entre 2 y 5 días.'
       ELSE descripcion
   END
 WHERE catalogo = 'PRIORIDAD'
   AND codigo IN ('URGENTE', 'ALTA', 'MEDIA', 'BAJA');

-- ============================================================================
-- BLOQUE 3: HOJA 2 - SEDES NIVEL CENTRAL (ACTUALIZACIÓN NO DESTRUCTIVA)
-- Se conservan códigos únicos (SEDE-CENTRAL, SEDE-TEUSAQUILLO, SEDE-ROSALES),
-- UUIDs, bloques, espacios físicos y demás sedes territoriales sin cambios.
-- ============================================================================

UPDATE "infrastructure-management".sede
   SET direccion = 'Calle 44 # 53-37',
       email_contacto = 'jimmy.restrepo@esap.edu.co',
       is_activo = TRUE,
       alcance_umi = TRUE,
       updated_at = NOW()
 WHERE codigo = 'SEDE-CENTRAL';

UPDATE "infrastructure-management".sede
   SET direccion = 'Cl. 35 #14-30',
       email_contacto = 'jimmy.restrepo@esap.edu.co',
       is_activo = TRUE,
       alcance_umi = TRUE,
       updated_at = NOW()
 WHERE codigo = 'SEDE-TEUSAQUILLO';

UPDATE "infrastructure-management".sede
   SET direccion = 'Carrera 4 #75-55',
       email_contacto = 'jimmy.restrepo@esap.edu.co',
       is_activo = TRUE,
       alcance_umi = TRUE,
       updated_at = NOW()
 WHERE codigo = 'SEDE-ROSALES';

COMMIT;
