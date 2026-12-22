-- ============================================================================
-- MIGRACIÓN 045: Parametrización exclusiva de Notificaciones UMI y umbral ANS
-- Alcance (100% idempotente y acotado a "infrastructure-management"):
--   1. Siembra PARAM_NOTIFICACIONES_UMI_CONFIG con canal por defecto AMBOS
--      (Correo y campana) para los 8 grupos funcionales de eventos de
--      Infraestructura, sin modificar configuraciones ya guardadas por el
--      administrador (preserva metadata existente).
--   2. Garantiza la existencia de alertaPrealertaActiva=true en
--      PARAM_ALERTAS_ESCALAMIENTO_CONFIG sin sobrescribir porcentajes ni
--      tiempos ya personalizados.
--   3. NO toca el esquema global "notifications" ni otros módulos ESAP.
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", public;

INSERT INTO "infrastructure-management".catalogo_item (
  catalogo, codigo, nombre, descripcion, orden, is_activo, metadata
) VALUES (
  'PARAMETRO_UMI',
  'PARAM_NOTIFICACIONES_UMI_CONFIG',
  'Configuración de Canales de Notificación de Infraestructura (UMI)',
  'Controla los canales (Correo y campana por defecto, Solo correo o Solo campana) y activación de los avisos exclusivos del módulo de Gestión de Infraestructura.',
  127,
  TRUE,
  jsonb_build_object(
    'activo', TRUE,
    'canalPorDefecto', 'AMBOS',
    'eventos', jsonb_build_object(
      'RADICACION',         jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'REMISION_TI',        jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'ASIGNACION_TECNICO', jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'VALORACION_INSUMOS', jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'CONTRATACION_VOBO',  jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'CIERRE_CONFORMIDAD', jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'ALERTA_ANS',         jsonb_build_object('activo', TRUE, 'canal', 'AMBOS'),
      'EMERGENCIA_CRITICA', jsonb_build_object('activo', TRUE, 'canal', 'AMBOS')
    ),
    'modificadoPor', 'MIGRACION_045_PARAM_NOTIFICACIONES_UMI',
    'fechaModificacion', NOW()::text
  )
)
ON CONFLICT (catalogo, codigo) DO UPDATE
  SET is_activo = TRUE,
      metadata  = EXCLUDED.metadata || COALESCE("infrastructure-management".catalogo_item.metadata, '{}'::jsonb);

INSERT INTO "infrastructure-management".catalogo_item (
  catalogo, codigo, nombre, descripcion, orden, is_activo, metadata
) VALUES (
  'PARAMETRO_UMI',
  'PARAM_ALERTAS_ESCALAMIENTO_CONFIG',
  'Configuración de Alertas SLA, Escalamiento por Vencimiento y Emergencias Críticas',
  'Parámetros oficiales de prealerta SLA (70% por defecto), escalamiento post-vencimiento y confirmación de emergencias críticas.',
  125,
  TRUE,
  jsonb_build_object(
    'porcentajePrealertaSla', 70,
    'alertaPrealertaActiva', TRUE,
    'horasEscalamientoPostVencimiento', 72,
    'rolEscalamientoVencimiento', 'ADMINISTRADOR_FUNCIONAL_INFRA',
    'horasConfirmacionEmergencia', 2,
    'rolConfirmacionEmergencia', 'ADMINISTRADOR_FUNCIONAL_INFRA',
    'responsableMantenimientoMayorEmail', 'ivan.cespedes@esap.edu.co',
    'modificadoPor', 'MIGRACION_045_PARAM_NOTIFICACIONES_UMI',
    'fechaModificacion', NOW()::text
  )
)
ON CONFLICT (catalogo, codigo) DO UPDATE
  SET is_activo = TRUE,
      metadata  = jsonb_build_object('alertaPrealertaActiva', TRUE) || COALESCE("infrastructure-management".catalogo_item.metadata, '{}'::jsonb);

COMMIT;
