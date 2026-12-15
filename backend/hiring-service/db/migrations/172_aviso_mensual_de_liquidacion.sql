-- ============================================================================
-- 172 · Aviso mensual de liquidación al supervisor (EFDS-1185)
--
-- AJUSTE-007 de QA (30/11/2026): el recordatorio al supervisor para iniciar la
-- liquidación era semestral (158) y se corría el riesgo de perder la
-- competencia para liquidar. Ahora:
--
-- · El primer aviso sale el día de la terminación del contrato (número 0 en
--   hiring.avisos_liquidacion_supervisor): que radique los soportes.
-- · Después, uno cada mes, hasta `meses_fin_aviso_liquidacion` (30) o hasta
--   que se radique la liquidación o el cierre.
--
-- Solo se cambia la periodicidad si sigue en el valor que dejó la 158: si la
-- Dirección ya la había ajustado en Alertas, se respeta.
--
-- Idempotente.
-- ============================================================================

BEGIN;

UPDATE hiring.parametros_alerta
   SET valor = 1,
       updated_by = 'migracion-172'
 WHERE clave = 'meses_aviso_liquidacion'
   AND valor = 6
   AND updated_by = 'migracion-158';

UPDATE hiring.parametros_alerta
   SET descripcion = 'Cada cuántos meses, desde la terminación del contrato, se le recuerda al supervisor que inicie la liquidación (el primer aviso sale el día de la terminación)'
 WHERE clave = 'meses_aviso_liquidacion';

COMMENT ON COLUMN hiring.avisos_liquidacion_supervisor.numero IS
  'El 0 es el del día de la terminación (172); el n, el de los n periodos de meses_aviso_liquidacion.';

COMMIT;
