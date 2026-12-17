-- ============================================================================
-- MIGRACIÓN 042: Parametrización UMI v1 - Ola 4 (Usuarios base UMI, 16 DTs,
--                Regla Eléctrica P3 y Parámetros de Alertas / Escalamiento)
-- Fuente: Plantilla de parametrización – Módulo Gestión de Infraestructura v1
-- Alcance (100% no destructivo e idempotente para Local / DEV / QA):
--   1. Hoja 1 (1_Usuarios_Roles - 3 personas reales completas):
--      - Jimmy Nicolás Restrepo Marín (CC 1023018452, jimmy.restrepo@esap.edu.co):
--          Roles P1 (SOLICITANTE_INFRA), P2 (ANALISTA_ASIGNADOR_UMI),
--                P4 (TECNICO_UMI_MULTIPROPOSITO), P6 (ADMINISTRADOR_MODULO_INFRA)
--      - Yimmy Orlando Riaño Ruiz (CC 79759468, yimmy.riano@esap.edu.co):
--          Rol P3 (TECNICO_ELECTRICO_ESPECIALIZADO)
--      - Iván David Céspedes Roa (CC 1014271394, ivan.cespedes@esap.edu.co):
--          Rol P5 (ADMINISTRADOR_FUNCIONAL_INFRA)
--      * Respeta uq_auth_personas_cedula_normalizada y prevent_rund_document_change().
--      * Si un usuario ya existe en DEV/QA, NO sobrescribe su password_hash ni
--        remueve roles de otros módulos.
--      * NO elimina ni desactiva ninguna cuenta de prueba ni cuenta genérica (037).
--   2. Hoja 5 (Regla de especialización eléctrica CS_002):
--      - Vincula REG_001_CATEGORIA_*_ELECTRICAS dinámicamente al código
--        TEC-AUTH-P3-<UUID8> de Yimmy Orlando Riaño Ruiz.
--   3. Hoja 2 (2_Sedes - 16 Direcciones Territoriales + limpieza UTF-8 Central):
--      - Normaliza tildes en nombre/departamento/municipio de SEDE-CENTRAL,
--        SEDE-ROSALES y SEDE-TEUSAQUILLO sin cambiar códigos ni UUIDs.
--      - UPSERT de las 16 Direcciones Territoriales con tipo='TERRITORIAL' y
--        alcance_umi=FALSE (no duplica el combo de Nivel Central).
--   4. Hoja 6 (6_Parametros_Generales - ítems 1, 2, 15, 16, 17):
--      - PARAM_ALERTAS_ESCALAMIENTO_CONFIG (prealerta 70%, escalamiento 72h
--        post-vencimiento al Coordinador GIM, confirmación emergencias 2h).
--      - PARAM_CRITERIOS_CLASIFICACION_MANTENIMIENTO (criterios menor/mayor).
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", auth, public;

-- ============================================================================
-- BLOQUE 1 Y 2: HOJA 1 (3 USUARIOS REALES UMI) + REGLA ELÉCTRICA P3
-- ============================================================================
DO $$
DECLARE
  -- Hash estándar institucional de entornos no productivos (Esap2026*) - SOLO se usa al CREAR usuario nuevo
  v_hash_default VARCHAR := '$2b$10$QW1WKkucfvXNAtl/ppEf/OLx9IH/ieKD/tmkG84f7DPsz5CFoGUdW';

  v_role_p1 UUID;
  v_role_p2 UUID;
  v_role_p3 UUID;
  v_role_p4 UUID;
  v_role_p5 UUID;
  v_role_p6 UUID;

  v_cargo_coord_gim BIGINT;
  v_cargo_asig_umi  BIGINT;
  v_cargo_tec_elec  BIGINT;
  v_dep_gim_id      NUMERIC(11,0);
  v_seccional_1     BIGINT;

  v_person_id UUID;
  v_user_id   UUID;
  v_yimmy_uid UUID;
  v_yimmy_cod TEXT;
BEGIN
  -- Resolver roles UMI existentes en auth.role
  SELECT id INTO v_role_p1 FROM auth.role WHERE code = 'SOLICITANTE_INFRA'               LIMIT 1;
  SELECT id INTO v_role_p2 FROM auth.role WHERE code = 'ANALISTA_ASIGNADOR_UMI'          LIMIT 1;
  SELECT id INTO v_role_p3 FROM auth.role WHERE code = 'TECNICO_ELECTRICO_ESPECIALIZADO' LIMIT 1;
  SELECT id INTO v_role_p4 FROM auth.role WHERE code = 'TECNICO_UMI_MULTIPROPOSITO'      LIMIT 1;
  SELECT id INTO v_role_p5 FROM auth.role WHERE code = 'ADMINISTRADOR_FUNCIONAL_INFRA'   LIMIT 1;
  SELECT id INTO v_role_p6 FROM auth.role WHERE code = 'ADMINISTRADOR_MODULO_INFRA'      LIMIT 1;

  -- Resolver cargos y dependencia GIM si existen en este entorno
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'cargos') THEN
    SELECT id_cargo INTO v_cargo_coord_gim FROM auth.cargos WHERE cod_cargo = 'COORD-GIM'     LIMIT 1;
    SELECT id_cargo INTO v_cargo_asig_umi  FROM auth.cargos WHERE cod_cargo = 'ANAL-ASIG-UMI' LIMIT 1;
    SELECT id_cargo INTO v_cargo_tec_elec  FROM auth.cargos WHERE cod_cargo = 'TEC-ELEC-UMI'  LIMIT 1;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'dependencias') THEN
    SELECT id_dependencia INTO v_dep_gim_id FROM auth.dependencias WHERE cod_dependencia = 'DEP-GIM-01' LIMIT 1;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'seccionales') THEN
    SELECT id_seccional INTO v_seccional_1 FROM auth.seccionales WHERE id_seccional = 1 LIMIT 1;
  END IF;

  -- --------------------------------------------------------------------------
  -- 1.1 Jimmy Nicolás Restrepo Marín (CC 1023018452) -> P1, P2, P4, P6
  -- --------------------------------------------------------------------------
  v_person_id := NULL;
  v_user_id   := NULL;

  SELECT p.id_person INTO v_person_id
    FROM auth.personas p
   WHERE UPPER(REGEXP_REPLACE(BTRIM(p.num_identificacion), '\.', '', 'g')) = '1023018452'
      OR LOWER(BTRIM(COALESCE(p.dir_email, ''))) = 'jimmy.restrepo@esap.edu.co'
   ORDER BY CASE WHEN UPPER(REGEXP_REPLACE(BTRIM(p.num_identificacion), '\.', '', 'g')) = '1023018452' THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_person_id IS NULL THEN
    v_person_id := gen_random_uuid();
    INSERT INTO auth.personas (
      id_person, num_identificacion, tip_identificacion, nom_largo, nom_tercero, pri_apellido, seg_apellido,
      gen_tercero, dir_email, id_cargo, id_dependencia, id_seccional, fec_creacion, fec_modificacion
    ) VALUES (
      v_person_id, '1023018452', 'CC', 'Jimmy Nicolás Restrepo Marín', 'Jimmy Nicolás', 'Restrepo', 'Marín',
      'M', 'jimmy.restrepo@esap.edu.co', v_cargo_asig_umi, v_dep_gim_id, v_seccional_1, NOW(), NOW()
    );
  ELSE
    -- No modificar num_identificacion (protege trigger prevent_rund_document_change)
    UPDATE auth.personas
       SET dir_email        = COALESCE(NULLIF(BTRIM(dir_email), ''), 'jimmy.restrepo@esap.edu.co'),
           id_cargo         = COALESCE(id_cargo, v_cargo_asig_umi),
           id_dependencia   = COALESCE(id_dependencia, v_dep_gim_id),
           id_seccional     = COALESCE(id_seccional, v_seccional_1),
           fec_modificacion = NOW()
     WHERE id_person = v_person_id;
  END IF;

  SELECT u.id_user INTO v_user_id
    FROM auth."user" u
   WHERE u.id_person = v_person_id
      OR LOWER(BTRIM(u.username)) = 'jimmy.restrepo@esap.edu.co'
   ORDER BY CASE WHEN u.id_person = v_person_id THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_user_id IS NULL THEN
    v_user_id := gen_random_uuid();
    INSERT INTO auth."user" (
      id_user, public_id, username, password_hash, is_active, password_temp, password_changed_at, id_person, created_at, updated_at
    ) VALUES (
      v_user_id, gen_random_uuid(), 'jimmy.restrepo@esap.edu.co', v_hash_default, TRUE, FALSE, NOW(), v_person_id, NOW(), NOW()
    );
  ELSE
    -- Proteger password_hash existente en DEV/QA
    UPDATE auth."user"
       SET is_active  = TRUE,
           id_person  = COALESCE(id_person, v_person_id),
           updated_at = NOW()
     WHERE id_user = v_user_id;
  END IF;

  IF v_role_p1 IS NOT NULL THEN
    INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
    VALUES (v_user_id, v_role_p1, TRUE, NOW(), NOW())
    ON CONFLICT (id_user, id_rol) DO UPDATE SET is_active = TRUE, updated_at = NOW();
  END IF;
  IF v_role_p2 IS NOT NULL THEN
    INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
    VALUES (v_user_id, v_role_p2, TRUE, NOW(), NOW())
    ON CONFLICT (id_user, id_rol) DO UPDATE SET is_active = TRUE, updated_at = NOW();
  END IF;
  IF v_role_p4 IS NOT NULL THEN
    INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
    VALUES (v_user_id, v_role_p4, TRUE, NOW(), NOW())
    ON CONFLICT (id_user, id_rol) DO UPDATE SET is_active = TRUE, updated_at = NOW();
  END IF;
  IF v_role_p6 IS NOT NULL THEN
    INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
    VALUES (v_user_id, v_role_p6, TRUE, NOW(), NOW())
    ON CONFLICT (id_user, id_rol) DO UPDATE SET is_active = TRUE, updated_at = NOW();
  END IF;

  -- --------------------------------------------------------------------------
  -- 1.2 Yimmy Orlando Riaño Ruiz (CC 79759468) -> P3 (Técnico Eléctrico)
  -- --------------------------------------------------------------------------
  v_person_id := NULL;
  v_user_id   := NULL;

  SELECT p.id_person INTO v_person_id
    FROM auth.personas p
   WHERE UPPER(REGEXP_REPLACE(BTRIM(p.num_identificacion), '\.', '', 'g')) = '79759468'
      OR LOWER(BTRIM(COALESCE(p.dir_email, ''))) = 'yimmy.riano@esap.edu.co'
   ORDER BY CASE WHEN UPPER(REGEXP_REPLACE(BTRIM(p.num_identificacion), '\.', '', 'g')) = '79759468' THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_person_id IS NULL THEN
    v_person_id := gen_random_uuid();
    INSERT INTO auth.personas (
      id_person, num_identificacion, tip_identificacion, nom_largo, nom_tercero, pri_apellido, seg_apellido,
      gen_tercero, dir_email, id_cargo, id_dependencia, id_seccional, fec_creacion, fec_modificacion
    ) VALUES (
      v_person_id, '79759468', 'CC', 'Yimmy Orlando Riaño Ruiz', 'Yimmy Orlando', 'Riaño', 'Ruiz',
      'M', 'yimmy.riano@esap.edu.co', v_cargo_tec_elec, v_dep_gim_id, v_seccional_1, NOW(), NOW()
    );
  ELSE
    UPDATE auth.personas
       SET dir_email        = COALESCE(NULLIF(BTRIM(dir_email), ''), 'yimmy.riano@esap.edu.co'),
           id_cargo         = COALESCE(id_cargo, v_cargo_tec_elec),
           id_dependencia   = COALESCE(id_dependencia, v_dep_gim_id),
           id_seccional     = COALESCE(id_seccional, v_seccional_1),
           fec_modificacion = NOW()
     WHERE id_person = v_person_id;
  END IF;

  SELECT u.id_user INTO v_user_id
    FROM auth."user" u
   WHERE u.id_person = v_person_id
      OR LOWER(BTRIM(u.username)) = 'yimmy.riano@esap.edu.co'
   ORDER BY CASE WHEN u.id_person = v_person_id THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_user_id IS NULL THEN
    v_user_id := gen_random_uuid();
    INSERT INTO auth."user" (
      id_user, public_id, username, password_hash, is_active, password_temp, password_changed_at, id_person, created_at, updated_at
    ) VALUES (
      v_user_id, gen_random_uuid(), 'yimmy.riano@esap.edu.co', v_hash_default, TRUE, FALSE, NOW(), v_person_id, NOW(), NOW()
    );
  ELSE
    UPDATE auth."user"
       SET is_active  = TRUE,
           id_person  = COALESCE(id_person, v_person_id),
           updated_at = NOW()
     WHERE id_user = v_user_id;
  END IF;

  IF v_role_p3 IS NOT NULL THEN
    INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
    VALUES (v_user_id, v_role_p3, TRUE, NOW(), NOW())
    ON CONFLICT (id_user, id_rol) DO UPDATE SET is_active = TRUE, updated_at = NOW();
  END IF;

  v_yimmy_uid := v_user_id;

  -- --------------------------------------------------------------------------
  -- 1.3 Iván David Céspedes Roa (CC 1014271394) -> P5 (Coordinador GIM)
  -- --------------------------------------------------------------------------
  v_person_id := NULL;
  v_user_id   := NULL;

  SELECT p.id_person INTO v_person_id
    FROM auth.personas p
   WHERE UPPER(REGEXP_REPLACE(BTRIM(p.num_identificacion), '\.', '', 'g')) = '1014271394'
      OR LOWER(BTRIM(COALESCE(p.dir_email, ''))) = 'ivan.cespedes@esap.edu.co'
   ORDER BY CASE WHEN UPPER(REGEXP_REPLACE(BTRIM(p.num_identificacion), '\.', '', 'g')) = '1014271394' THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_person_id IS NULL THEN
    v_person_id := gen_random_uuid();
    INSERT INTO auth.personas (
      id_person, num_identificacion, tip_identificacion, nom_largo, nom_tercero, pri_apellido, seg_apellido,
      gen_tercero, dir_email, id_cargo, id_dependencia, id_seccional, fec_creacion, fec_modificacion
    ) VALUES (
      v_person_id, '1014271394', 'CC', 'Iván David Céspedes Roa', 'Iván David', 'Céspedes', 'Roa',
      'M', 'ivan.cespedes@esap.edu.co', v_cargo_coord_gim, v_dep_gim_id, v_seccional_1, NOW(), NOW()
    );
  ELSE
    UPDATE auth.personas
       SET dir_email        = COALESCE(NULLIF(BTRIM(dir_email), ''), 'ivan.cespedes@esap.edu.co'),
           id_cargo         = COALESCE(id_cargo, v_cargo_coord_gim),
           id_dependencia   = COALESCE(id_dependencia, v_dep_gim_id),
           id_seccional     = COALESCE(id_seccional, v_seccional_1),
           fec_modificacion = NOW()
     WHERE id_person = v_person_id;
  END IF;

  SELECT u.id_user INTO v_user_id
    FROM auth."user" u
   WHERE u.id_person = v_person_id
      OR LOWER(BTRIM(u.username)) = 'ivan.cespedes@esap.edu.co'
   ORDER BY CASE WHEN u.id_person = v_person_id THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_user_id IS NULL THEN
    v_user_id := gen_random_uuid();
    INSERT INTO auth."user" (
      id_user, public_id, username, password_hash, is_active, password_temp, password_changed_at, id_person, created_at, updated_at
    ) VALUES (
      v_user_id, gen_random_uuid(), 'ivan.cespedes@esap.edu.co', v_hash_default, TRUE, FALSE, NOW(), v_person_id, NOW(), NOW()
    );
  ELSE
    UPDATE auth."user"
       SET is_active  = TRUE,
           id_person  = COALESCE(id_person, v_person_id),
           updated_at = NOW()
     WHERE id_user = v_user_id;
  END IF;

  IF v_role_p5 IS NOT NULL THEN
    INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
    VALUES (v_user_id, v_role_p5, TRUE, NOW(), NOW())
    ON CONFLICT (id_user, id_rol) DO UPDATE SET is_active = TRUE, updated_at = NOW();
  END IF;

  -- --------------------------------------------------------------------------
  -- BLOQUE 2: Vincular regla de especialización eléctrica (CS_002) a Yimmy Riaño
  -- --------------------------------------------------------------------------
  IF v_yimmy_uid IS NOT NULL THEN
    v_yimmy_cod := 'TEC-AUTH-P3-' || UPPER(LEFT(v_yimmy_uid::text, 8));

    UPDATE "infrastructure-management".catalogo_item
       SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'tecnicoCodigo', v_yimmy_cod,
           'tecnicoNombreDisplay', 'Yimmy Orlando Riaño Ruiz · Técnico Eléctrico (P3)',
           'modificadoPor', 'MIGRACION_042_PARAMETRIZACION_UMI_OLA4',
           'fechaModificacion', NOW()::text
       )
     WHERE catalogo = 'REGLA_ESCALAMIENTO'
       AND codigo LIKE 'REG_001_CATEGORIA_%_ELECTRICAS';
  END IF;

  RAISE NOTICE '[042_ola4] Usuarios UMI aprovisionados (Jimmy P1/P2/P4/P6, Yimmy P3 [%], Iván P5).', COALESCE(v_yimmy_cod, 'N/A');
END $$;

-- ============================================================================
-- BLOQUE 3: HOJA 2 - NORMALIZACIÓN UTF-8 CENTRAL + 16 DIRECCIONES TERRITORIALES
-- Las 16 DTs se registran con tipo='TERRITORIAL' y alcance_umi=FALSE para NO
-- duplicar ni interferir con el combo de Nivel Central (SEDE-CENTRAL/ROSALES/TEUSAQUILLO).
-- ============================================================================

UPDATE "infrastructure-management".sede
   SET nombre       = 'Sede Central - Bogotá D.C.',
       departamento = 'Bogotá D.C.',
       municipio    = 'Bogotá',
       updated_at   = NOW()
 WHERE codigo = 'SEDE-CENTRAL';

UPDATE "infrastructure-management".sede
   SET nombre       = 'Sede Alterna Teusaquillo',
       departamento = 'Bogotá D.C.',
       municipio    = 'Bogotá',
       updated_at   = NOW()
 WHERE codigo = 'SEDE-TEUSAQUILLO';

UPDATE "infrastructure-management".sede
   SET nombre       = 'Sede Alterna Rosales',
       departamento = 'Bogotá D.C.',
       municipio    = 'Bogotá',
       updated_at   = NOW()
 WHERE codigo = 'SEDE-ROSALES';

INSERT INTO "infrastructure-management".sede
  (codigo, nombre, tipo, departamento, municipio, direccion, is_activo, alcance_umi)
VALUES
  ('TERR-ANTIOQUIA',    'Territorial Antioquia',                'TERRITORIAL', 'Antioquia',       'Medellín',      'Calle 56 # 45-34',                                                TRUE, FALSE),
  ('TERR-ATLANTICO',    'Territorial Atlántico',                'TERRITORIAL', 'Atlántico',       'Barranquilla',  'Carrera 54 # 59-248',                                             TRUE, FALSE),
  ('TERR-BOLIVAR',      'Territorial Bolívar',                  'TERRITORIAL', 'Bolívar',         'Cartagena',     'Avenida Pedro de Heredia, Sector El Espinal Calle 32 No. 18 C-192', TRUE, FALSE),
  ('TERR-BOYACA',       'Territorial Boyacá',                   'TERRITORIAL', 'Boyacá',          'Tunja',         'Avenida Oriental 9-12',                                           TRUE, FALSE),
  ('TERR-CALDAS',       'Territorial Caldas',                   'TERRITORIAL', 'Caldas',          'Manizales',     'Calle 64A # 30-29',                                               TRUE, FALSE),
  ('TERR-CAUCA',        'Territorial Cauca',                    'TERRITORIAL', 'Cauca',           'Popayán',       'Carrera 5 No. 53 N - 249',                                        TRUE, FALSE),
  ('TERR-CHOCO',        'Territorial Chocó',                    'TERRITORIAL', 'Chocó',           'Quibdó',        'Calle 24 # 6-20',                                                 TRUE, FALSE),
  ('TERR-CUNDINAMARCA', 'Territorial Cundinamarca',             'TERRITORIAL', 'Cundinamarca',    'Bogotá D.C.',   'Carrera 2 No. 20-02',                                             TRUE, FALSE),
  ('TERR-HUILA',        'Territorial Huila',                    'TERRITORIAL', 'Huila',           'Neiva',         'Carrera 10 # 6-27',                                               TRUE, FALSE),
  ('TERR-META',         'Territorial Meta',                     'TERRITORIAL', 'Meta',            'Villavicencio', 'Carrera 31 A # 34 A-23',                                          TRUE, FALSE),
  ('TERR-NARINO',       'Territorial Nariño',                   'TERRITORIAL', 'Nariño',          'Pasto',         'Calle 14 # 24-42',                                                TRUE, FALSE),
  ('TERR-ARAUCA',       'Territorial Arauca',                   'TERRITORIAL', 'Arauca',          'Arauca',        'Avenida 12E 0N - 08',                                             TRUE, FALSE),
  ('TERR-QUINDIO',      'Territorial Quindío',                  'TERRITORIAL', 'Quindío',         'Armenia',       'Carrera 7ª No. 9-64',                                             TRUE, FALSE),
  ('TERR-SANTANDER',    'Territorial Santander',                'TERRITORIAL', 'Santander',       'Bucaramanga',   'Carrera 28 No. 31-07',                                            TRUE, FALSE),
  ('TERR-TOLIMA',       'Territorial Tolima',                   'TERRITORIAL', 'Tolima',          'Ibagué',        'Calle 33 No. 8-142',                                              TRUE, FALSE),
  ('TERR-VALLE',        'Territorial Valle del Cauca',          'TERRITORIAL', 'Valle del Cauca', 'Cali',          'Avenida 2ª Bis No. 24N-25',                                       TRUE, FALSE)
ON CONFLICT (codigo) DO UPDATE
  SET nombre       = EXCLUDED.nombre,
      departamento = EXCLUDED.departamento,
      municipio    = EXCLUDED.municipio,
      direccion    = EXCLUDED.direccion,
      is_activo    = TRUE,
      updated_at   = NOW();

-- ============================================================================
-- BLOQUE 4: HOJA 6 - PARÁMETROS DE ALERTAS, ESCALAMIENTO Y CRITERIOS (Ítems 1, 2, 15, 16, 17)
-- ============================================================================

INSERT INTO "infrastructure-management".catalogo_item (
  catalogo, codigo, nombre, descripcion, orden, is_activo, metadata
) VALUES (
  'PARAMETRO_UMI',
  'PARAM_ALERTAS_ESCALAMIENTO_CONFIG',
  'Configuración de Alertas SLA, Escalamiento por Vencimiento y Emergencias Críticas',
  'Parámetros oficiales de prealerta SLA (70%), escalamiento al Coordinador GIM tras 72h de vencimiento y confirmación de emergencias críticas en máximo 2 horas (Plantilla UMI v1).',
  125,
  TRUE,
  jsonb_build_object(
    'porcentajePrealertaSla', 70,
    'horasEscalamientoPostVencimiento', 72,
    'rolEscalamientoVencimiento', 'ADMINISTRADOR_FUNCIONAL_INFRA',
    'horasConfirmacionEmergencia', 2,
    'rolConfirmacionEmergencia', 'ADMINISTRADOR_FUNCIONAL_INFRA',
    'responsableMantenimientoMayorEmail', 'ivan.cespedes@esap.edu.co',
    'modificadoPor', 'MIGRACION_042_PARAMETRIZACION_UMI_OLA4',
    'fechaModificacion', NOW()::text
  )
)
ON CONFLICT (catalogo, codigo) DO UPDATE
  SET is_activo = TRUE,
      metadata  = COALESCE("infrastructure-management".catalogo_item.metadata, '{}'::jsonb) || EXCLUDED.metadata;

INSERT INTO "infrastructure-management".catalogo_item (
  catalogo, codigo, nombre, descripcion, orden, is_activo, metadata
) VALUES (
  'PARAMETRO_UMI',
  'PARAM_CRITERIOS_CLASIF_MANTENIMIENTO',
  'Criterios Institucionales de Clasificación de Mantenimiento (Menor / Mayor)',
  'Criterios oficiales definidos por la UMI para distinguir mantenimiento menor (atención por cuadrilla en sede) y mantenimiento mayor (trámite contractual / Coordinador GIM).',
  126,
  TRUE,
  jsonb_build_object(
    'criterioMenor', 'Menor de 8 horas, sin contrataciones externas y contando con los insumos necesarios.',
    'criterioMayor', 'Obras estructurales que requieran pliegos, procesos contractuales y demás trámites externos.',
    'responsableMantenimientoMayor', 'Iván David Céspedes Roa (ivan.cespedes@esap.edu.co)',
    'modificadoPor', 'MIGRACION_042_PARAMETRIZACION_UMI_OLA4',
    'fechaModificacion', NOW()::text
  )
)
ON CONFLICT (catalogo, codigo) DO UPDATE
  SET is_activo = TRUE,
      metadata  = COALESCE("infrastructure-management".catalogo_item.metadata, '{}'::jsonb) || EXCLUDED.metadata;

COMMIT;
