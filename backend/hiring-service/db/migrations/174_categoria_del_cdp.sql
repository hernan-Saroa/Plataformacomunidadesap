-- ============================================================================
-- 174 · La categoría en la que va el CDP del expediente (EFDS-1186)
--
-- MEJ-017 del lote QA #7 (15/12/2026). El CDP no es un requisito de la lista
-- de chequeo: su soporte es un adjunto de la 4.2 (o de la 3.1 en directa –
-- persona natural, que lo carga en el estudio previo), así que no tenía
-- categoría y en el .ZIP caía en «Sin categoría/4.2 …».
--
-- Desde aquí una categoría puede marcarse como «guarda el CDP»: el soporte
-- vigente de cada CDP del proceso va en esa carpeta. A lo sumo una. Se siembra
-- en la 4 («4. DE LA ENTIDAD»), que es la que pidió QA; Contratación la cambia
-- en Configuración › Documentos que pide cada actividad › Categorías.
--
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE hiring.categorias_documento
  ADD COLUMN IF NOT EXISTS guarda_cdp boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN hiring.categorias_documento.guarda_cdp IS
  'La carpeta del .ZIP en la que va el soporte de cada CDP del proceso. A lo sumo una.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_categoria_documento_guarda_cdp
  ON hiring.categorias_documento (guarda_cdp) WHERE guarda_cdp;

UPDATE hiring.categorias_documento
   SET guarda_cdp = true, updated_by = 'migracion-174', updated_at = now()
 WHERE orden = 4
   AND activa
   AND NOT EXISTS (SELECT 1 FROM hiring.categorias_documento WHERE guarda_cdp)
   AND id = (SELECT id FROM hiring.categorias_documento WHERE orden = 4 AND activa ORDER BY created_at LIMIT 1);

COMMIT;
