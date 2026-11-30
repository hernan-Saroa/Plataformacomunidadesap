-- ============================================================================
-- 156 · Modificaciones y liquidaciones de contratos pasados (EFDS-1176, EFDS-1172)
--
-- Pedido de Juan (30/11/2026), a raíz de las devoluciones de QA del 30/11
-- (AJUSTE-004 y AJUSTE-005): los contratos firmados antes de la plataforma
-- tienen que poder pasar por Modificaciones y por Liquidaciones.
--
-- · Al radicar se elige si el contrato es de la plataforma o es un contrato
--   pasado; ya no se deduce de que el número no aparezca.
-- · Lo que se pide de un contrato pasado se configura: los datos en
--   `campos_contrato_pasado` y los documentos en el catálogo único (085), con
--   la marca `contrato_pasado` (a cuáles contratos se pide cada documento).
-- · Un contrato pasado no tiene proceso en la plataforma: su modificación o su
--   liquidación es una notificación. Contratación la da por recibida y tramita
--   por fuera, o la rechaza como «proceso no válido» con el motivo.
-- · Su cierre (PSPAG) sí lleva el flujo completo, porque no toca el contrato en
--   la plataforma: el asignador asigna al abogado, devuelve o lo rechaza como
--   proceso no válido; el abogado devuelve o cierra en SECOP II con la
--   evidencia.
-- · La liquidación o el cierre de un contrato pasado se radica desde la bandeja
--   de Liquidaciones, con su número y la clase (liquidación o cierre PSPAG).
--
-- Idempotente.
-- ============================================================================

BEGIN;

-- ------------------------------------------------ los datos que se piden --

CREATE TABLE IF NOT EXISTS hiring.campos_contrato_pasado (
  codigo           varchar(60)  PRIMARY KEY,
  etiqueta         varchar(200) NOT NULL,
  ayuda            text,
  tipo             varchar(12)  NOT NULL DEFAULT 'TEXTO',
  obligatorio      boolean      NOT NULL DEFAULT false,
  en_modificacion  boolean      NOT NULL DEFAULT true,
  en_liquidacion   boolean      NOT NULL DEFAULT true,
  activo           boolean      NOT NULL DEFAULT true,
  orden            int          NOT NULL DEFAULT 100,
  confirmado       boolean      NOT NULL DEFAULT false,
  CONSTRAINT ck_campo_pasado_tipo CHECK (tipo IN ('TEXTO', 'PARRAFO', 'NUMERO', 'MONEDA', 'FECHA', 'ENLACE')),
  CONSTRAINT ck_campo_pasado_alguno CHECK (en_modificacion OR en_liquidacion)
);

COMMENT ON TABLE hiring.campos_contrato_pasado IS
  'Datos que se piden de un contrato anterior a la plataforma al radicar su modificación o su liquidación (156). Se administran en Configuración › Contratos pasados.';
COMMENT ON COLUMN hiring.campos_contrato_pasado.codigo IS
  'Clave con la que el valor queda en datos_contrato del trámite. No cambia: los trámites radicados la nombran.';

-- Los códigos de los seis primeros son los que ya usaba la notificación de
-- modificaciones (150), para que lo radicado antes se siga leyendo.
INSERT INTO hiring.campos_contrato_pasado
  (codigo, etiqueta, ayuda, tipo, obligatorio, en_modificacion, en_liquidacion, orden)
VALUES
  ('contratista', 'Contratista', 'Nombre o razón social.', 'TEXTO', true, true, true, 10),
  ('documento_contratista', 'Documento del contratista', 'Cédula o NIT.', 'TEXTO', false, true, true, 20),
  ('objeto', 'Objeto del contrato', NULL, 'PARRAFO', true, true, true, 30),
  ('valor', 'Valor del contrato', 'El valor total, con las adiciones que haya tenido.', 'MONEDA', true, true, true, 40),
  ('plazo', 'Plazo', 'Como lo dice el contrato, p. ej. «6 meses».', 'TEXTO', false, true, true, 50),
  ('fecha_suscripcion', 'Fecha de suscripción', NULL, 'FECHA', false, true, true, 60),
  ('fecha_terminacion', 'Fecha de terminación', NULL, 'FECHA', false, false, true, 70),
  ('supervisor', 'Supervisor', NULL, 'TEXTO', false, true, true, 80),
  ('secopUrl', 'Enlace en SECOP', NULL, 'ENLACE', false, true, true, 90)
ON CONFLICT (codigo) DO NOTHING;

-- ------------------------------------------- los documentos que se piden --

-- En la 9.5 (modificaciones) y la 10.2 (liquidación y cierre): a qué
-- contratos se pide cada documento.
ALTER TABLE hiring.documentos_requeridos
  ADD COLUMN IF NOT EXISTS contrato_pasado varchar(12) NOT NULL DEFAULT 'AMBOS';

ALTER TABLE hiring.documentos_requeridos
  DROP CONSTRAINT IF EXISTS ck_doc_req_contrato_pasado;
ALTER TABLE hiring.documentos_requeridos
  ADD CONSTRAINT ck_doc_req_contrato_pasado
  CHECK (contrato_pasado IN ('AMBOS', 'PLATAFORMA', 'PASADO'));

COMMENT ON COLUMN hiring.documentos_requeridos.contrato_pasado IS
  'Solo en la 9.5 y la 10.2: AMBOS, PLATAFORMA (contratos con proceso en la plataforma) o PASADO (contratos anteriores a ella).';

-- Lo de la 10.2 se armó para el trámite dentro del proceso: no se le pide a
-- un contrato pasado hasta que alguien lo diga en Configuración. Solo la
-- primera vez: lo que ya se haya tocado no se pisa.
UPDATE hiring.documentos_requeridos
   SET contrato_pasado = 'PLATAFORMA'
 WHERE numeral = '10.2' AND contrato_pasado = 'AMBOS'
   AND codigo NOT IN ('COPIA_CONTRATO', 'MEMORANDO_SOLICITUD_CIERRE')
   AND NOT EXISTS (SELECT 1 FROM hiring.documentos_requeridos d
                    WHERE d.numeral = '10.2' AND d.codigo = 'COPIA_CONTRATO');

INSERT INTO hiring.documentos_requeridos
  (numeral, codigo, nombre, descripcion, obligatorio, orden, confirmado, nota_fuente, contrato_pasado)
VALUES
  ('9.5', 'COPIA_CONTRATO', 'Copia del contrato firmado',
   'El contrato y las modificaciones que haya tenido, para ubicarlo.', true, 1, false,
   'Propuesta del equipo (156): un contrato pasado no tiene expediente en la plataforma.', 'PASADO'),
  ('10.2', 'COPIA_CONTRATO', 'Copia del contrato firmado',
   'El contrato y las modificaciones que haya tenido, para ubicarlo.', true, 1, false,
   'Propuesta del equipo (156): un contrato pasado no tiene expediente en la plataforma.', 'PASADO')
ON CONFLICT (numeral, codigo) DO NOTHING;

-- ------------------------------------------------- modificaciones (150) --

ALTER TABLE hiring.tramites_modificacion
  DROP CONSTRAINT IF EXISTS ck_tramite_mod_estado,
  DROP CONSTRAINT IF EXISTS ck_tramite_mod_vinculo,
  DROP CONSTRAINT IF EXISTS ck_tramite_mod_asignada,
  DROP CONSTRAINT IF EXISTS ck_tramite_mod_cerrada;

ALTER TABLE hiring.tramites_modificacion
  ADD CONSTRAINT ck_tramite_mod_estado CHECK (estado IN (
    'RADICADA', 'RECIBIDA', 'NO_VALIDA',                        -- notificación
    'EN_REVISION', 'DEVUELTA', 'MINUTA', 'EN_VISTO_BUENO',      -- flujo completo
    'EN_FIRMA', 'PERFECCIONADA', 'PUBLICADA',
    'DESISTIDA', 'NEGADA')),
  ADD CONSTRAINT ck_tramite_mod_vinculo CHECK (
    contrato_id IS NOT NULL OR estado IN ('RADICADA', 'RECIBIDA', 'NO_VALIDA', 'DESISTIDA')),
  ADD CONSTRAINT ck_tramite_mod_asignada CHECK (
    estado IN ('RADICADA', 'RECIBIDA', 'NO_VALIDA', 'DESISTIDA', 'NEGADA')
    OR (abogado_id IS NOT NULL AND revisor_id IS NOT NULL)),
  ADD CONSTRAINT ck_tramite_mod_cerrada CHECK (
    estado NOT IN ('DESISTIDA', 'NEGADA', 'NO_VALIDA') OR (cerrada_at IS NOT NULL AND motivo_cierre IS NOT NULL));

-- ------------------------------------------------- liquidaciones (151) --

ALTER TABLE hiring.tramites_liquidacion
  ALTER COLUMN proceso_id DROP NOT NULL,
  ALTER COLUMN contrato_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS contrato_numero varchar(60),
  ADD COLUMN IF NOT EXISTS datos_contrato  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS nota_recibido   text,
  ADD COLUMN IF NOT EXISTS recibida_por    varchar(200),
  ADD COLUMN IF NOT EXISTS recibida_at     timestamptz;

COMMENT ON COLUMN hiring.tramites_liquidacion.contrato_numero IS
  'Solo en un contrato pasado (156): el número que dio el área. Los de la plataforma lo toman del contrato.';

ALTER TABLE hiring.tramites_liquidacion
  DROP CONSTRAINT IF EXISTS ck_tramite_liq_estado,
  DROP CONSTRAINT IF EXISTS ck_tramite_liq_estados_de_la_clase,
  DROP CONSTRAINT IF EXISTS ck_tramite_liq_desistida,
  DROP CONSTRAINT IF EXISTS ck_tramite_liq_asignada,
  DROP CONSTRAINT IF EXISTS ck_tramite_liq_vinculo;

ALTER TABLE hiring.tramites_liquidacion
  ADD CONSTRAINT ck_tramite_liq_estado CHECK (estado IN (
    'RADICADA', 'RECIBIDA', 'NO_VALIDA',
    'EN_REVISION', 'DEVUELTA', 'ACTA', 'EN_VISTO_BUENO',
    'EN_FIRMA', 'PERFECCIONADA', 'PUBLICADA', 'CERRADA', 'DESISTIDA')),
  ADD CONSTRAINT ck_tramite_liq_estados_de_la_clase CHECK (
    (clase = 'LIQUIDACION' AND estado <> 'CERRADA')
    OR (clase = 'CIERRE' AND estado IN ('RADICADA', 'RECIBIDA', 'NO_VALIDA', 'EN_REVISION', 'DEVUELTA', 'CERRADA', 'DESISTIDA'))),
  -- Con proceso y contrato, el flujo de siempre. Sin ellos, un contrato
  -- pasado: su liquidación es una notificación que se recibe, se rechaza o se
  -- desiste; su cierre lleva el flujo completo, sin recibirse.
  ADD CONSTRAINT ck_tramite_liq_vinculo CHECK (
    (proceso_id IS NOT NULL AND contrato_id IS NOT NULL AND estado NOT IN ('RECIBIDA', 'NO_VALIDA'))
    OR (proceso_id IS NULL AND contrato_id IS NULL AND contrato_numero IS NOT NULL AND (
         (clase = 'LIQUIDACION' AND estado IN ('RADICADA', 'RECIBIDA', 'NO_VALIDA', 'DESISTIDA'))
      OR (clase = 'CIERRE' AND estado IN ('RADICADA', 'EN_REVISION', 'DEVUELTA', 'CERRADA', 'NO_VALIDA', 'DESISTIDA'))))),
  ADD CONSTRAINT ck_tramite_liq_asignada CHECK (
    estado IN ('RADICADA', 'RECIBIDA', 'NO_VALIDA', 'DESISTIDA') OR (estado = 'DEVUELTA' AND clase = 'CIERRE')
    OR abogado_id IS NOT NULL),
  ADD CONSTRAINT ck_tramite_liq_desistida CHECK (
    estado NOT IN ('DESISTIDA', 'NO_VALIDA') OR (cerrada_at IS NOT NULL AND motivo_cierre IS NOT NULL));

-- Un solo trámite vivo por contrato: lo desistido y lo rechazado no cuentan.
DROP INDEX IF EXISTS hiring.uq_tramite_liq_vivo;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tramite_liq_vivo
  ON hiring.tramites_liquidacion (contrato_id)
  WHERE contrato_id IS NOT NULL AND estado NOT IN ('DESISTIDA', 'NO_VALIDA');
CREATE UNIQUE INDEX IF NOT EXISTS uq_tramite_liq_pasado_vivo
  ON hiring.tramites_liquidacion (upper(btrim(contrato_numero)))
  WHERE contrato_id IS NULL AND estado NOT IN ('DESISTIDA', 'NO_VALIDA');

-- Una base que ya corrió la primera versión de esta migración dejó el memorando
-- de cierre solo para la plataforma: el cierre de un contrato pasado lo pide.
UPDATE hiring.documentos_requeridos
   SET contrato_pasado = 'AMBOS'
 WHERE numeral = '10.2' AND codigo = 'MEMORANDO_SOLICITUD_CIERRE' AND contrato_pasado = 'PLATAFORMA' AND NOT confirmado;

COMMIT;
