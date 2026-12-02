-- ============================================================================
-- 157 · Las modificaciones y la liquidación usan las cadenas de aprobación (EFDS-XXXX)
--
-- Pedido de Juan (01/12/2026), tras revisar el documento «FLUJO MODIFICACIONES
-- Y LIQUIDACIONES»: que la revisión y el visto bueno de los dos trámites vayan
-- por el sistema de cadenas, para que si el área cambia algo se configure sin
-- código.
--
-- · La revisión y el visto bueno de cada trámite son plantillas del catálogo
--   de Configuración › Cadenas de aprobación (101/149): quién decide, si deben
--   aprobar todos, si el escalón corrige mientras revisa y a quién devuelve.
--   Se eligen en hiring.configuracion_tramites. Sin cadena, la fase no se hace.
-- · Abogado, revisor y líder dejan de ser papeles fijos: son puestos (109) que
--   el asignador ocupa al asignar el trámite (hiring.puestos_tramite). Un
--   puesto se ofrece en los trámites si tiene `en_tramites`, y en la 3.3 si
--   tiene `en_procesos`.
-- · También se configura qué puesto elabora la minuta o el acta y carga en
--   SECOP; en el cierre, quién lo revisa y lo cierra.
-- · Las cadenas que se siembran siguen el documento:
--     Modificación, revisión: Abogado (corrige, devuelve al área, niega) →
--       Revisor (corrige, devuelve al abogado para que unifique, niega).
--     Modificación, visto bueno: Revisor (incorpora los últimos ajustes) →
--       Jefe (devuelve al abogado o al revisor, niega).
--     Liquidación, revisión: Abogado (corrige, devuelve al área) → Líder
--       (corrige, devuelve al abogado, que incorpora o devuelve al área).
--     Liquidación, visto bueno: Líder → Jefe (devuelve al abogado o a la líder).
--   Quedan como propuesta sin confirmar.
-- · Las rondas en curso pasan a la forma nueva: el papel ABOGADO/REVISOR/LIDER
--   se vuelve el puesto, y quien lo ocupaba queda asignado al trámite.
-- · Se retiran hiring.cadenas_modificacion y hiring.cadenas_liquidacion.
--
-- Idempotente.
-- ============================================================================

BEGIN;

-- ------------------------------------------------------------ los puestos --

ALTER TABLE hiring.puestos_proceso ADD COLUMN IF NOT EXISTS en_procesos boolean NOT NULL DEFAULT true;
ALTER TABLE hiring.puestos_proceso ADD COLUMN IF NOT EXISTS en_tramites boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN hiring.puestos_proceso.en_procesos IS 'Se ocupa en los procesos, en la 3.3 (157).';
COMMENT ON COLUMN hiring.puestos_proceso.en_tramites IS
  'Se ocupa en los trámites de modificación, liquidación y cierre: lo asigna el asignador (157).';

-- Los dos abogados ya existen (110); si en algún ambiente no, se crean.
INSERT INTO hiring.puestos_proceso (nombre, descripcion, obligatorio, orden, rol_id, created_by)
SELECT v.nombre, v.descripcion, false, v.orden, (SELECT id FROM auth.role WHERE code = v.rol), 'migracion-157'
  FROM (VALUES
    ('Abogado estructurador', 'Hace las actividades del proceso; en los trámites, elabora la minuta o el acta.', 10, 'ABOGADO_ESTRUCTURADOR'),
    ('Abogado revisor', 'Revisa el estudio previo; en las modificaciones, revisa después del abogado.', 20, 'ABOGADO_REVISOR')
  ) AS v(nombre, descripcion, orden, rol)
 WHERE NOT EXISTS (SELECT 1 FROM hiring.puestos_proceso p WHERE p.activo AND lower(p.nombre) = lower(v.nombre));

UPDATE hiring.puestos_proceso
   SET en_tramites = true
 WHERE activo AND lower(nombre) IN ('abogado estructurador', 'abogado revisor')
   AND NOT en_tramites;

-- La líder de la liquidación (Helena): solo en los trámites.
INSERT INTO hiring.puestos_proceso (nombre, descripcion, obligatorio, orden, en_procesos, en_tramites, created_by)
SELECT 'Líder de liquidaciones',
       'Revisa la liquidación después del abogado y da el primer visto bueno. La propone el asignador: suele ser él mismo.',
       false, 90, false, true, 'migracion-157'
 WHERE NOT EXISTS (SELECT 1 FROM hiring.puestos_proceso p WHERE p.activo AND lower(p.nombre) = lower('Líder de liquidaciones'));

-- ---------------------------------------------- quién ocupa qué en un trámite --

CREATE TABLE IF NOT EXISTS hiring.puestos_tramite (
  id                       uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  tramite_modificacion_id  uuid          REFERENCES hiring.tramites_modificacion(id) ON DELETE CASCADE,
  tramite_liquidacion_id   uuid          REFERENCES hiring.tramites_liquidacion(id) ON DELETE CASCADE,
  puesto_id                uuid          NOT NULL REFERENCES hiring.puestos_proceso(id),
  puesto_nombre            varchar(120)  NOT NULL,
  usuario_id               varchar(120)  NOT NULL,
  usuario_nombre           varchar(200)  NOT NULL,
  asignado_por             varchar(200),
  asignado_at              timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT ck_puesto_tramite_uno CHECK ((tramite_modificacion_id IS NULL) <> (tramite_liquidacion_id IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_puesto_tramite_mod
  ON hiring.puestos_tramite (tramite_modificacion_id, puesto_id) WHERE tramite_modificacion_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_puesto_tramite_liq
  ON hiring.puestos_tramite (tramite_liquidacion_id, puesto_id) WHERE tramite_liquidacion_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_puesto_tramite_usuario ON hiring.puestos_tramite (usuario_id);

COMMENT ON TABLE hiring.puestos_tramite IS
  'Quién ocupa cada puesto en un trámite de modificación o de liquidación/cierre; lo dice el asignador (157).';

-- Asignada ya no es «con abogado y revisor»: es con quien elabora la minuta
-- (abogado_id). Los demás puestos van en hiring.puestos_tramite.
ALTER TABLE hiring.tramites_modificacion DROP CONSTRAINT IF EXISTS ck_tramite_mod_asignada;
ALTER TABLE hiring.tramites_modificacion ADD CONSTRAINT ck_tramite_mod_asignada CHECK (
  estado IN ('RADICADA', 'RECIBIDA', 'NO_VALIDA', 'DESISTIDA', 'NEGADA') OR abogado_id IS NOT NULL);

-- -------------------------------------------------- las plantillas sembradas --

-- Los escalones se arman con los ids de los puestos de este ambiente.
CREATE TEMP TABLE _puestos_157 ON COMMIT DROP AS
SELECT
  (SELECT id::text FROM hiring.puestos_proceso WHERE activo AND lower(nombre) = 'abogado estructurador' LIMIT 1) AS abogado,
  (SELECT id::text FROM hiring.puestos_proceso WHERE activo AND lower(nombre) = 'abogado revisor' LIMIT 1) AS revisor,
  (SELECT id::text FROM hiring.puestos_proceso WHERE activo AND lower(nombre) = lower('Líder de liquidaciones') LIMIT 1) AS lider;

CREATE OR REPLACE FUNCTION pg_temp.escalon_157(
  nombre text, puestos text[], roles text[], acciones text[], edicion text, al_area boolean, a_escalones int[]
) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'nombre', nombre,
    'roles', to_jsonb(roles),
    'personas', '[]'::jsonb,
    'papeles', '[]'::jsonb,
    'puestos', to_jsonb(puestos),
    'reglaDecision', 'UNO',
    'acciones', to_jsonb(acciones),
    'edicion', edicion,
    'devuelveAlArea', al_area,
    'devuelveAEscalones', to_jsonb(a_escalones)
  )
$$;

INSERT INTO hiring.cadenas_aprobacion (nombre, descripcion, escalones, permite_mismo_aprobador, al_corregir, created_by, updated_by)
SELECT v.nombre, v.descripcion, v.escalones, false, 'DIRECTO', 'migracion-157', 'migracion-157'
  FROM _puestos_157 p,
  LATERAL (VALUES
    ('Revisión de la modificación',
     'Pasos 3 a 6 del flujo de modificaciones: el abogado revisa y, si hay que corregir, devuelve al área; el revisor le devuelve al abogado para que unifique.',
     jsonb_build_array(
       pg_temp.escalon_157('Abogado', ARRAY[p.abogado], ARRAY[]::text[], ARRAY['APROBAR','DEVOLVER','NEGAR'], 'DOCUMENTOS', true, ARRAY[]::int[]),
       pg_temp.escalon_157('Revisor', ARRAY[p.revisor], ARRAY[]::text[], ARRAY['APROBAR','DEVOLVER','NEGAR'], 'DOCUMENTOS', false, ARRAY[1])
     )),
    ('Visto bueno de la modificación',
     'Pasos 8 a 10: el revisor incorpora los últimos ajustes a la minuta y la jefe da el visto bueno. Devolver al que envió es devolverle la minuta al abogado.',
     jsonb_build_array(
       pg_temp.escalon_157('Revisor', ARRAY[p.revisor], ARRAY[]::text[], ARRAY['APROBAR','DEVOLVER'], 'DOCUMENTOS', true, ARRAY[]::int[]),
       pg_temp.escalon_157('Jefe', ARRAY[]::text[], ARRAY['DIRECTORA_DE_CONTRATACION','DIRECTOR_CONTRATACION'], ARRAY['APROBAR','DEVOLVER','NEGAR'], 'NO', true, ARRAY[1])
     )),
    ('Revisión de la liquidación',
     'Pasos 3 a 6 del flujo de liquidaciones: el abogado revisa y remite a la líder; la líder le devuelve al abogado, que incorpora los ajustes o devuelve al área.',
     jsonb_build_array(
       pg_temp.escalon_157('Abogado', ARRAY[p.abogado], ARRAY[]::text[], ARRAY['APROBAR','DEVOLVER'], 'DOCUMENTOS', true, ARRAY[]::int[]),
       pg_temp.escalon_157('Líder', ARRAY[p.lider], ARRAY[]::text[], ARRAY['APROBAR','DEVOLVER'], 'DOCUMENTOS', false, ARRAY[1])
     )),
    ('Visto bueno de la liquidación',
     'Pasos 8 a 10: la líder da el visto bueno y remite a la jefe. Devolver al que envió es devolverle el acta al abogado.',
     jsonb_build_array(
       pg_temp.escalon_157('Líder', ARRAY[p.lider], ARRAY[]::text[], ARRAY['APROBAR','DEVOLVER'], 'NO', true, ARRAY[]::int[]),
       pg_temp.escalon_157('Jefe', ARRAY[]::text[], ARRAY['DIRECTORA_DE_CONTRATACION','DIRECTOR_CONTRATACION'], ARRAY['APROBAR','DEVOLVER'], 'NO', true, ARRAY[1])
     ))
  ) AS v(nombre, descripcion, escalones)
 WHERE NOT EXISTS (SELECT 1 FROM hiring.cadenas_aprobacion c WHERE c.activa AND c.nombre = v.nombre);

-- --------------------------------------------------- la configuración --

CREATE TABLE IF NOT EXISTS hiring.configuracion_tramites (
  tramite                varchar(3)    PRIMARY KEY,
  cadena_revision_id     uuid          REFERENCES hiring.cadenas_aprobacion(id),
  cadena_visto_bueno_id  uuid          REFERENCES hiring.cadenas_aprobacion(id),
  puesto_elabora_id      uuid          REFERENCES hiring.puestos_proceso(id),
  confirmado             boolean       NOT NULL DEFAULT false,
  updated_by             varchar(200),
  updated_at             timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT ck_config_tramite CHECK (tramite IN ('MOD', 'LIQ', 'CIE')),
  -- El cierre no tiene revisión ni visto bueno: el abogado revisa y cierra.
  CONSTRAINT ck_config_tramite_cierre CHECK (
    tramite <> 'CIE' OR (cadena_revision_id IS NULL AND cadena_visto_bueno_id IS NULL))
);

COMMENT ON TABLE hiring.configuracion_tramites IS
  'Qué cadena revisa y cuál da el visto bueno en las modificaciones (MOD) y la liquidación (LIQ), y qué puesto elabora y carga en SECOP; en el cierre (CIE), quién lo hace (157).';

INSERT INTO hiring.configuracion_tramites (tramite, cadena_revision_id, cadena_visto_bueno_id, puesto_elabora_id, updated_by)
SELECT v.tramite,
       (SELECT id FROM hiring.cadenas_aprobacion WHERE activa AND nombre = v.revision),
       (SELECT id FROM hiring.cadenas_aprobacion WHERE activa AND nombre = v.visto_bueno),
       p.abogado::uuid,
       'migracion-157'
  FROM _puestos_157 p,
  LATERAL (VALUES
    ('MOD', 'Revisión de la modificación', 'Visto bueno de la modificación'),
    ('LIQ', 'Revisión de la liquidación', 'Visto bueno de la liquidación'),
    ('CIE', NULL, NULL)
  ) AS v(tramite, revision, visto_bueno)
ON CONFLICT (tramite) DO NOTHING;

-- ------------------------------------------------------------- las rondas --

ALTER TABLE hiring.rondas_modificacion ADD COLUMN IF NOT EXISTS cadena_id uuid REFERENCES hiring.cadenas_aprobacion(id);
ALTER TABLE hiring.rondas_modificacion ADD COLUMN IF NOT EXISTS cadena_nombre varchar(160);
ALTER TABLE hiring.rondas_modificacion ADD COLUMN IF NOT EXISTS permite_mismo_aprobador boolean NOT NULL DEFAULT false;
ALTER TABLE hiring.rondas_modificacion ADD COLUMN IF NOT EXISTS al_corregir varchar(10) NOT NULL DEFAULT 'DIRECTO';
ALTER TABLE hiring.rondas_modificacion ADD COLUMN IF NOT EXISTS vuelve_a int[] NOT NULL DEFAULT '{}';

ALTER TABLE hiring.rondas_liquidacion ADD COLUMN IF NOT EXISTS cadena_id uuid REFERENCES hiring.cadenas_aprobacion(id);
ALTER TABLE hiring.rondas_liquidacion ADD COLUMN IF NOT EXISTS cadena_nombre varchar(160);
ALTER TABLE hiring.rondas_liquidacion ADD COLUMN IF NOT EXISTS permite_mismo_aprobador boolean NOT NULL DEFAULT false;
ALTER TABLE hiring.rondas_liquidacion ADD COLUMN IF NOT EXISTS al_corregir varchar(10) NOT NULL DEFAULT 'DIRECTO';
ALTER TABLE hiring.rondas_liquidacion ADD COLUMN IF NOT EXISTS vuelve_a int[] NOT NULL DEFAULT '{}';

-- Quien ocupaba el papel queda en el puesto del trámite.
INSERT INTO hiring.puestos_tramite (tramite_modificacion_id, puesto_id, puesto_nombre, usuario_id, usuario_nombre, asignado_por, asignado_at)
SELECT t.id, pu.id, pu.nombre, v.usuario_id, v.usuario_nombre, t.asignada_por, COALESCE(t.asignada_at, now())
  FROM hiring.tramites_modificacion t, _puestos_157 p,
  LATERAL (VALUES (p.abogado, t.abogado_id, t.abogado_nombre), (p.revisor, t.revisor_id, t.revisor_nombre))
    AS v(puesto, usuario_id, usuario_nombre)
  JOIN hiring.puestos_proceso pu ON pu.id::text = v.puesto
 WHERE v.usuario_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO hiring.puestos_tramite (tramite_liquidacion_id, puesto_id, puesto_nombre, usuario_id, usuario_nombre, asignado_por, asignado_at)
SELECT t.id, pu.id, pu.nombre, v.usuario_id, v.usuario_nombre, t.lider_nombre, COALESCE(t.asignada_at, now())
  FROM hiring.tramites_liquidacion t, _puestos_157 p,
  LATERAL (VALUES (p.abogado, t.abogado_id, t.abogado_nombre),
                  (CASE WHEN t.clase = 'LIQUIDACION' THEN p.lider END, t.lider_id, t.lider_nombre))
    AS v(puesto, usuario_id, usuario_nombre)
  JOIN hiring.puestos_proceso pu ON pu.id::text = v.puesto
 WHERE v.usuario_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Los escalones guardados con la forma de la 150/151 pasan a la de las plantillas.
CREATE OR REPLACE FUNCTION pg_temp.escalones_157(escalones jsonb, abogado text, revisor text, lider text)
  RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_agg(
    (e - 'papel' - 'decididoPor' - 'decididoPorId' - 'decididoAt') || jsonb_build_object(
      'personas', '[]'::jsonb,
      'papeles', '[]'::jsonb,
      'puestos', CASE e ->> 'papel'
                   WHEN 'ABOGADO' THEN jsonb_build_array(abogado)
                   WHEN 'REVISOR' THEN jsonb_build_array(revisor)
                   WHEN 'LIDER' THEN jsonb_build_array(lider)
                   ELSE '[]'::jsonb END,
      'reglaDecision', 'UNO',
      'edicion', 'NO',
      'devuelveAlArea', true,
      'devuelveAEscalones', '[]'::jsonb,
      'orden', ord,
      'vuelta', 1,
      'decisiones', CASE WHEN e ->> 'decididoPor' IS NOT NULL AND e ->> 'estado' IN ('APROBADO', 'DEVUELTO', 'NEGADO')
                      THEN jsonb_build_array(jsonb_build_object(
                             'decision', e ->> 'estado', 'vuelta', 1, 'por', e ->> 'decididoPor',
                             'porId', e ->> 'decididoPorId', 'personaId', NULL, 'at', e ->> 'decididoAt'))
                      ELSE '[]'::jsonb END)
    ORDER BY ord), '[]'::jsonb)
  FROM jsonb_array_elements(escalones) WITH ORDINALITY AS x(e, ord)
$$;

UPDATE hiring.rondas_modificacion r
   SET escalones = pg_temp.escalones_157(r.escalones, p.abogado, p.revisor, p.lider)
  FROM _puestos_157 p
 WHERE jsonb_array_length(r.escalones) > 0 AND NOT (r.escalones -> 0 ? 'vuelta');

UPDATE hiring.rondas_liquidacion r
   SET escalones = pg_temp.escalones_157(r.escalones, p.abogado, p.revisor, p.lider)
  FROM _puestos_157 p
 WHERE jsonb_array_length(r.escalones) > 0 AND NOT (r.escalones -> 0 ? 'vuelta');

-- Las cadenas fijas de la 150 y la 151 ya no se usan.
DROP TABLE IF EXISTS hiring.cadenas_modificacion;
DROP TABLE IF EXISTS hiring.cadenas_liquidacion;

COMMIT;
