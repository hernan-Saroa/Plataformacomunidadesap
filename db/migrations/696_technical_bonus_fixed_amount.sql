-- Aplicar antes de actualizar certification-service. No modifica los registros existentes.
DO $$
BEGIN
  ALTER TABLE certification.technical_bonus_assignments
    ADD COLUMN IF NOT EXISTS amount numeric(12,2),
    ALTER COLUMN percentage DROP NOT NULL;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'certification.technical_bonus_assignments'::regclass
      AND conname = 'chk_technical_bonus_single_input'
  ) THEN
    ALTER TABLE certification.technical_bonus_assignments
      ADD CONSTRAINT chk_technical_bonus_single_input CHECK (
        (amount IS NULL AND percentage IS NOT NULL AND percentage > 0 AND percentage <= 100)
        OR (percentage IS NULL AND amount IS NOT NULL AND amount > 0 AND amount < 10000000000 AND amount = trunc(amount))
      );
  END IF;
END $$;

COMMENT ON COLUMN certification.technical_bonus_assignments.amount IS
  'Prima fija en pesos colombianos. Su porcentaje se calcula con el salario del certificado.';
