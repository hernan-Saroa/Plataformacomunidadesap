-- ============================================================
-- Migración 700: firma del auditado en el plan de mejoramiento (EFDS-1638)
-- ============================================================
-- Cuando la OCI aprueba el plan, el responsable del área auditada lo firma
-- con el código que llega a su correo. Aquí queda la evidencia: nombre,
-- cargo, correo, fecha, método, código de verificación y huella del
-- contenido firmado. NULL = todavía no está firmado.
-- ============================================================

ALTER TABLE control_interno.plan_mejoramiento
  ADD COLUMN IF NOT EXISTS firma_auditado jsonb;

COMMENT ON COLUMN control_interno.plan_mejoramiento.firma_auditado IS
  'Evidencia de la firma del auditado: nombre, cargo, correo, fechaFirma, metodo, codigoVerificacion y huella (EFDS-1638)';
