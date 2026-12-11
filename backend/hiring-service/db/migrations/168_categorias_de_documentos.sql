-- ============================================================================
-- 168 · Categorías de documentos y descarga del expediente en .ZIP (EFDS-1186)
--
-- MEJ-014 del lote QA #6 (07/12/2026). Quien revisa o audita un proceso
-- descargaba sus documentos uno por uno. Desde aquí:
--
--   · Configuración › Documentos que pide cada actividad administra las
--     categorías (crear, renombrar, ordenar, retirar) y asigna una a cada
--     documento requerido.
--   · El expediente y la revisión ofrecen «Descargar todo (.ZIP)»: un archivo
--     con la versión vigente de cada documento, en una carpeta por categoría
--     («1. ANTECEDENTES», «2. CONFIDENCIALES»…). Lo que no tiene categoría va a
--     «Sin categoría», por actividad.
--
-- Se siembran las cuatro carpetas que mostró QA. Ningún documento queda con
-- categoría: la asigna el área, que es quien sabe qué es confidencial.
--
-- Idempotente.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS hiring.categorias_documento (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      varchar(120) NOT NULL,
  orden       int          NOT NULL DEFAULT 0,
  activa      boolean      NOT NULL DEFAULT true,
  updated_by  varchar(200),
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categoria_documento_nombre
  ON hiring.categorias_documento (lower(nombre));

COMMENT ON TABLE hiring.categorias_documento IS
  'Categorías de los documentos requeridos: cada una es una carpeta del .ZIP del expediente, numerada por su orden.';

INSERT INTO hiring.categorias_documento (nombre, orden, updated_by)
VALUES
  ('ANTECEDENTES',      1, 'migracion-168'),
  ('CONFIDENCIALES',    2, 'migracion-168'),
  ('NO CONFIDENCIALES', 3, 'migracion-168'),
  ('DE LA ENTIDAD',     4, 'migracion-168')
ON CONFLICT DO NOTHING;

ALTER TABLE hiring.documentos_requeridos
  ADD COLUMN IF NOT EXISTS categoria_id uuid
    REFERENCES hiring.categorias_documento(id) ON DELETE SET NULL;

COMMENT ON COLUMN hiring.documentos_requeridos.categoria_id IS
  'Carpeta en la que va el documento en el .ZIP del expediente; NULL, «Sin categoría».';

COMMIT;
