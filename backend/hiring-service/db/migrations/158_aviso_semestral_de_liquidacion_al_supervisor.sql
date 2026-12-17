-- ============================================================================
-- 158 · Aviso preventivo al supervisor para iniciar la liquidación (EFDS-XXXX)
--
-- Nota 2 del documento «FLUJO MODIFICACIONES Y LIQUIDACIONES» (pedido de Juan,
-- 01/12/2026): «Implementar alertas semestrales dirigidas al supervisor, a partir
-- de la fecha de terminación del contrato, con el fin de recordar y promover el
-- inicio oportuno de las gestiones de liquidación contractual, cuando esta
-- proceda».
--
-- · Cada `meses_aviso_liquidacion` meses (6) desde la terminación —anticipada o
--   por fin del plazo—, un correo al supervisor vigente del contrato.
-- · Solo cuando la liquidación procede: no a los PSPAG, que se cierran (151),
--   ni a los que ya tienen un trámite de liquidación radicado, ni a los
--   liquidados o cerrados.
-- · Hasta `meses_fin_aviso_liquidacion` meses (30): los cuatro para liquidar de
--   común acuerdo, los dos de la unilateral y los dos años del control
--   judicial (art. 11 de la Ley 1150 de 2007). Después ya no hay qué promover.
-- · Cada aviso sale una sola vez: hiring.avisos_liquidacion_supervisor.
--
-- Los valores quedan como propuesta; la Dirección los cambia en Alertas.
-- Idempotente.
-- ============================================================================

BEGIN;

INSERT INTO hiring.parametros_alerta (clave, valor, minimo, maximo, descripcion, updated_by)
VALUES
  ('meses_aviso_liquidacion', 6, 1, 24,
   'Cada cuántos meses, desde la terminación del contrato, se le recuerda al supervisor que inicie la liquidación',
   'migracion-158'),
  ('meses_fin_aviso_liquidacion', 30, 1, 60,
   'Hasta cuántos meses después de la terminación se le sigue recordando al supervisor la liquidación',
   'migracion-158')
ON CONFLICT (clave) DO NOTHING;

CREATE TABLE IF NOT EXISTS hiring.avisos_liquidacion_supervisor (
  id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id  uuid          NOT NULL REFERENCES hiring.contratos(id) ON DELETE CASCADE,
  -- El primero, el segundo…: el de los seis meses es el 1 con el valor por defecto.
  numero       int           NOT NULL,
  termino      date          NOT NULL,
  para         varchar(200)  NOT NULL,
  enviado_at   timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_aviso_liquidacion_supervisor UNIQUE (contrato_id, numero)
);

COMMENT ON TABLE hiring.avisos_liquidacion_supervisor IS
  'Los recordatorios al supervisor para iniciar la liquidación, uno por periodo desde la terminación (158).';

COMMIT;
