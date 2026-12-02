-- =============================================================================
-- Migración 038: Radicación Pública de Solicitudes de Infraestructura UMI
-- Propósito:
--   Agregar columnas de auditoría de canal de origen (INTERNO vs PORTAL_PUBLICO)
--   e IP de origen en solicitud_mantenimiento para trazabilidad de radicaciones
--   realizadas desde el portal público sin inicio de sesión.
-- Idempotente: ADD COLUMN IF NOT EXISTS + CREATE INDEX IF NOT EXISTS.
-- =============================================================================

BEGIN;

ALTER TABLE "infrastructure-management".solicitud_mantenimiento
  ADD COLUMN IF NOT EXISTS origen_radicacion VARCHAR(30) NOT NULL DEFAULT 'INTERNO',
  ADD COLUMN IF NOT EXISTS ip_origen_radicacion VARCHAR(45) NULL;

COMMENT ON COLUMN "infrastructure-management".solicitud_mantenimiento.origen_radicacion IS
  'Canal de origen de la radicación: INTERNO (autenticado en plataforma) o PORTAL_PUBLICO (formulario abierto sin login).';

COMMENT ON COLUMN "infrastructure-management".solicitud_mantenimiento.ip_origen_radicacion IS
  'Dirección IP del cliente registrada en radicaciones desde el portal público para auditoría y control anti-abuso.';

CREATE INDEX IF NOT EXISTS idx_solicitud_origen_radicacion
  ON "infrastructure-management".solicitud_mantenimiento (origen_radicacion);

COMMIT;
