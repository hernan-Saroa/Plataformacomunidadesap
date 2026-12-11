-- ============================================================================
-- MIGRACIÓN 040: Parametrización UMI v1 - Ola 2 (Hoja 4: Áreas Solicitantes)
-- Fuente: Plantilla de parametrización – Módulo Gestión de Infraestructura v1
-- Tabla destino: auth.dependencias (tabla transversal compartida por la plataforma)
-- Alcance (100% no destructivo e idempotente para Local / DEV / QA):
--   - Garantiza la presencia de las 32 dependencias oficiales de Nivel Central
--     reportadas por la UMI en la Hoja 4 (4_Areas_Solicitantes), con nombre
--     normalizado, correo institucional en minúsculas, responsable en
--     descripcion y enlace a SEDE-CENTRAL en sede_umi_id.
--   - NO elimina ni inactiva ninguna dependencia existente (protege Viáticos,
--     Contratación, Personas y solicitudes históricas en Local / DEV / QA).
--   - Empareja primero por cod_dependencia exacto y en segundo lugar por
--     nombre normalizado (sin tildes ni mayúsculas) para evitar duplicados si
--     DEV o QA ya tenía creada alguna dependencia bajo otro código.
--   - Calcula id_dependencia dinámicamente (MAX + 1) ya que auth.dependencias
--     no utiliza secuencia SERIAL.
-- ============================================================================

BEGIN;

SET LOCAL search_path TO "infrastructure-management", auth, public;

-- Asegurar existencia de la columna de enlace cross-schema con sedes UMI
ALTER TABLE auth.dependencias
  ADD COLUMN IF NOT EXISTS sede_umi_id UUID NULL;

CREATE INDEX IF NOT EXISTS idx_auth_dependencias_sede_umi_id
  ON auth.dependencias (sede_umi_id)
  WHERE activo = TRUE;

DO $$
DECLARE
  v_sede_central_id UUID;
  v_existing_id     NUMERIC(11,0);
  v_next_id         NUMERIC(11,0);
  v_actualizadas    INT := 0;
  v_insertadas      INT := 0;
  rec               RECORD;
BEGIN
  -- Resolver UUID real de SEDE-CENTRAL en este entorno
  SELECT s.id_sede
    INTO v_sede_central_id
    FROM "infrastructure-management".sede s
   WHERE s.codigo = 'SEDE-CENTRAL'
   LIMIT 1;

  FOR rec IN
    SELECT *
    FROM (VALUES
      ('DEP-EAG-01',         'Escuela de Alto Gobierno',                                           'jorge.moncada@esap.edu.co',     'Responsable: Jorge Arturo Moncada Rojas'),
      ('DEP-CONT-INT-01',    'Oficina de Control Interno',                                         'lorena.ruiz@esap.edu.co',       'Responsable: Lorena Andrea Ruiz Cano'),
      ('DEP-INT-01',         'Oficina de Internacionalización',                                    'alexandra.hurtado@esap.edu.co', 'Responsable: Alexandra Hurtado Aguirre (Encargo)'),
      ('DEP-PLAN-01',        'Oficina de Planeación',                                              'lady.nieto@esap.edu.co',        'Responsable: Lady Mayerly Nieto Bahamón'),
      ('DEP-OFI-JUR-01',     'Oficina Asesora Jurídica',                                           'maria.rubiano@esap.edu.co',     'Responsable: María Angélica Rubiano Velásquez'),
      ('DEP-TEC-INF-COM-26', 'Oficina de Tecnologías de la Información y las Comunicaciones',      'ivan.quintero@esap.edu.co',     'Responsable: Iván Quintero Rodríguez (Encargo)'),
      ('DEP-OCID-01',        'Oficina de Control Interno Disciplinario',                           'cristian.salazarc@esap.edu.co', 'Responsable: Cristian David Salazar Chavarro'),
      ('DEP-COM-01',         'Equipo de Comunicaciones',                                           'milton.medina@esap.edu.co',     'Responsable: Milton Ricardo Medina Ángel'),
      ('DEP-DEC-PRE-01',     'Decanatura de Pregrados',                                            'naidu.duque@esap.edu.co',       'Responsable: Naidú Duque Cante'),
      ('DEP-DEC-POS-01',     'Decanatura de Posgrados',                                            'martha.vives@esap.edu.co',      'Responsable: Martha Patricia Vives Hurtado'),
      ('DEP-GEA-01',         'Grupo de Evaluación Académica',                                      'july.menjura@esap.edu.co',      'Responsable: July Stefany Menjura Pinzón'),
      ('DEP-CAP-01',         'Dirección de Capacitaciones',                                        'helgpach@esap.edu.co',          'Responsable: Helga Paola Pacheco Ríos'),
      ('DEP-SEL-01',         'Dirección de Procesos de Selección',                                 'camiloa.ramos@esap.edu.co',     'Responsable: Camilo Alberto Ramos Lara'),
      ('DEP-BIE-01',         'Dirección de Bienestar Universitario',                               'clarsuar@esap.edu.co',          'Responsable: Clara Marcela Suárez Duarte'),
      ('DEP-RYC-01',         'Dirección de Registro y Control',                                    'nubiacontreras@esap.edu.co',    'Responsable: Nubia Amparo Contreras Guaca'),
      ('DEP-ESV-01',         'Dirección de Entornos y Servicios Virtuales',                        'luis.cabrera@esap.edu.co',      'Responsable: Luis Miguel Cabrera'),
      ('DEP-PUB-01',         'Grupo de Publicaciones',                                             'teregonz@esap.edu.co',          'Responsable: Teresa González Velásquez'),
      ('DEP-BIB-01',         'Grupo de Biblioteca y CDIM',                                         'javier.casas@esap.edu.co',      'Responsable: Javier Casas Ochoa'),
      ('DEP-GDI-01',         'Grupo de Administración Documental y Gestión de la Información',     'ivon.diaz@esap.edu.co',         'Responsable: Ivón Lizzeth Díaz Valbuena'),
      ('DEP-INV-01',         'Subdirección Nacional de Investigaciones',                           'johanna.hernandez@esap.edu.co', 'Responsable: Johana Hernández Moreno'),
      ('DEP-SSA-01',         'Subdirección Nacional de Servicios Académicos',                      'raul.gutierrez@esap.edu.co',    'Responsable: Raúl Adolfo Gutiérrez Maya'),
      ('DEP-ACAD-01',        'Subdirección Nacional Académica',                                    'julio.henriquez@esap.edu.co',   'Responsable: Julio César Henríquez Toro'),
      ('DEP-PROY-01',        'Subdirección Nacional de Proyección Institucional',                  'monica.abuchaibe@esap.edu.co',  'Responsable: Mónica Cecilia Abuchaibe Abuchaibe'),
      ('DEP-DN-01',          'Dirección Nacional',                                                 'nerio.alvis@esap.edu.co',       'Responsable: Nerio José Alvis Barranco'),
      ('DEP-ADM-01',         'Subdirección Nacional de Gestión Corporativa',                       'jaime.gonzalezm@esap.edu.co',   'Responsable: Jaime Andrés González Mejía'),
      ('DEP-DAC-01',         'Dirección de Atención al Ciudadano',                                 'jaime.gavilan@esap.edu.co',     'Responsable: Jaime Gavilán Vallejo'),
      ('DEP-TH-01',          'Dirección de Talento Humano',                                        'juan.castrom@esap.edu.co',      'Responsable: Juan Pablo Enrique Castro Morales (Encargo)'),
      ('DEP-FIN-01',         'Dirección Financiera',                                               'gina.chappe@esap.edu.co',       'Responsable: Gina Janneth Chappe Chappe'),
      ('DEP-CON-01',         'Dirección de Contratación',                                          'ana.osorios@esap.edu.co',       'Responsable: Ana Lucía Osorio Sepúlveda'),
      ('DEP-ALM-01',         'Grupo de Almacén e Inventarios',                                     'yaqueline.gil@esap.edu.co',     'Responsable: Yaqueline Gil'),
      ('DEP-GIM-01',         'Grupo de Infraestructura y Mantenimiento',                           'ivan.cespedes@esap.edu.co',     'Responsable: Iván David Céspedes Roa'),
      ('DEP-DFAGE-01',       'Dirección de Fortalecimiento y Apoyo a la Gestión Estatal',          'juan.castrom@esap.edu.co',      'Responsable: Juan Pablo Enrique Castro Morales')
    ) AS t(cod_dep, nom_dep, email_dep, desc_dep)
  LOOP
    v_existing_id := NULL;

    -- 1) Buscar coincidencia exacta por cod_dependencia
    SELECT d.id_dependencia
      INTO v_existing_id
      FROM auth.dependencias d
     WHERE d.cod_dependencia = rec.cod_dep
     LIMIT 1;

    -- 2) Fallback: buscar coincidencia por nombre normalizado (evita duplicados en DEV/QA)
    IF v_existing_id IS NULL THEN
      SELECT d.id_dependencia
        INTO v_existing_id
        FROM auth.dependencias d
       WHERE LOWER(TRANSLATE(TRIM(d.nom_dependencia), 'áéíóúÁÉÍÓÚñÑüÜ', 'aeiouAEIOUnNuU'))
           = LOWER(TRANSLATE(TRIM(rec.nom_dep),       'áéíóúÁÉÍÓÚñÑüÜ', 'aeiouAEIOUnNuU'))
       ORDER BY d.id_dependencia ASC
       LIMIT 1;
    END IF;

    IF v_existing_id IS NOT NULL THEN
      UPDATE auth.dependencias
         SET nom_dependencia = rec.nom_dep,
             dir_email       = rec.email_dep,
             descripcion     = rec.desc_dep,
             sede_umi_id     = COALESCE(sede_umi_id, v_sede_central_id),
             id_sede         = COALESCE(id_sede, 1),
             activo          = TRUE,
             actualizado_en  = NOW()
       WHERE id_dependencia  = v_existing_id;

      v_actualizadas := v_actualizadas + 1;
    ELSE
      SELECT COALESCE(MAX(id_dependencia), 0) + 1
        INTO v_next_id
        FROM auth.dependencias;

      INSERT INTO auth.dependencias (
        id_dependencia,
        id_empresa,
        cod_dependencia,
        nom_dependencia,
        dir_email,
        id_sede,
        gen_tip_unidad,
        descripcion,
        activo,
        creado_en,
        actualizado_en,
        sede_umi_id
      ) VALUES (
        v_next_id,
        1,
        rec.cod_dep,
        rec.nom_dep,
        rec.email_dep,
        1,
        'TIUORG',
        rec.desc_dep,
        TRUE,
        NOW(),
        NOW(),
        v_sede_central_id
      );

      v_insertadas := v_insertadas + 1;
    END IF;
  END LOOP;

  RAISE NOTICE '[040_ola2_dependencias] Actualizadas: %, Insertadas: %', v_actualizadas, v_insertadas;
END $$;

COMMIT;
