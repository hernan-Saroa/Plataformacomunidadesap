SET client_encoding = 'UTF8';

-- ============================================================================
-- Migration: 513_umbral_avance_rp_2_dias_habiles.sql
-- Created: 2026-12-09
-- Description: EFDS-1304 / RF-PRE-003 — Ajusta el umbral de días hábiles
--              previos para expedir RP en modalidad AVANCE de 5 a 2 días
--              hábiles según especificación de la HU.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'travel_expenses'
      AND table_name = 'config_jornada_laboral'
  ) THEN
    ALTER TABLE travel_expenses.config_jornada_laboral
      ALTER COLUMN dias_umbral_avance SET DEFAULT 2;

    UPDATE travel_expenses.config_jornada_laboral
    SET dias_umbral_avance = 2,
        actualizado_en = NOW()
    WHERE dias_umbral_avance = 5;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'travel_expenses'
      AND table_name = 'configuraciones_globales'
  ) THEN
    UPDATE travel_expenses.configuraciones_globales
    SET valor = '2'
    WHERE clave = 'DIAS_HABILES_UMBRAL_AVANCE_RP'
      AND valor = '5';
  END IF;
END $$;
