-- ============================================================================
-- 164 · Opción de desarrollo: liquidar sin que haya terminado el plazo (EFDS-XXXX)
--
-- Pedido de Juan (04/12/2026): poder activar o desactivar que el contrato
-- tenga que haber terminado para radicar su liquidación o su cierre.
--
-- · La regla es la del AJUSTE-005 de QA (30/11): con el contrato en ejecución
--   y el plazo corriendo, la 10 no se radica. Recorrer la etapa 10 en QA exigía
--   esperar a que venciera un contrato de verdad.
-- · Valor 1 (por defecto, lo de producción): se exige. Valor 0: se radica con
--   el contrato en curso. Lo demás —etapa 9 cerrada, contrato no suspendido ni
--   ya liquidado— se sigue exigiendo igual.
-- · Vive en parametros_alerta, como la cuantía del comité (126): ya tiene quién
--   la lea y quién la guarde. La cambia en Configuración › Desarrollo solo quien
--   tiene la llave de pruebas (`contratacion.plazo.terminar`).
--
-- Idempotente.
-- ============================================================================

BEGIN;

INSERT INTO hiring.parametros_alerta (clave, valor, minimo, maximo, descripcion, updated_by)
VALUES
  ('exigir_fin_plazo_para_liquidar', 1, 0, 1,
   'Opción de desarrollo: 1 exige que el plazo de ejecución haya terminado para radicar la liquidación o el cierre; 0 deja radicarla con el contrato en curso',
   'migracion-164')
ON CONFLICT (clave) DO NOTHING;

COMMIT;
