SET client_encoding = 'UTF8';

-- ============================================================================
-- Migration: 511_drop_documentos_soporte_tipo_documento_check.sql
-- Created: 2026-12-09
-- Description: Elimina el CHECK constraint heredado sobre
--              travel_expenses.documentos_soporte.tipo_documento
--              (originalmente limitado a 'CDP','RUT','CERT_BANCARIA',
--              'SEGURIDAD_SOCIAL','CONTRATO_SECOP' en 002_schema.sql) para
--              permitir almacenar FACTURA (Factura Electrónica para contratistas
--              facturadores electrónicos), documentos internacionales, soportes
--              SIIF y cualquier tipo configurado en tipos_documento_soporte.
-- ============================================================================

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'travel_expenses'
      AND table_name = 'documentos_soporte'
  ) THEN
    FOR v_constraint_name IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'travel_expenses'
        AND t.relname = 'documentos_soporte'
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%tipo_documento%'
    LOOP
      EXECUTE format(
        'ALTER TABLE travel_expenses.documentos_soporte DROP CONSTRAINT IF EXISTS %I',
        v_constraint_name
      );
    END LOOP;
  END IF;
END $$;

-- Asegurar que el tipo de documento FACTURA exista en el catálogo dinámico
INSERT INTO travel_expenses.tipos_documento_soporte (codigo, nombre, descripcion, activo)
VALUES (
  'FACTURA',
  'Factura Electrónica',
  'Factura electrónica para comisionados contratistas facturadores electrónicos.',
  TRUE
)
ON CONFLICT (codigo) DO NOTHING;
