-- ============================================================================
-- 159 · Textos de fundamento sin claves de Jira (EFDS-XXXX)
--
-- La auditoría visual del módulo (01/12/2026) encontró claves internas del
-- equipo en textos que lee el usuario: «HU EFDS-1150 (RF-PUB-01) y Decreto…»,
-- «Por confirmar (EFDS-1385)», «Revisión de QA de EFDS-1151 (2026-10-15): …».
-- A quien configura plazos o la limitación MIPYME esas claves no le dicen nada;
-- lo que le sirve es la norma y la cifra.
--
-- Se quitan las referencias y se deja el resto del texto. Las notas que no eran
-- más que la referencia («EFDS-1149 (RF-DOC-01, RF-DOC-02).») quedan vacías.
-- El código que escribía estas notas ya no pone la clave.
--
-- Idempotente: lo ya limpio no vuelve a cambiar.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.sin_claves(t text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(
    btrim(
      (SELECT upper(left(x, 1)) || substr(x, 2)
         FROM (SELECT
           regexp_replace(
           regexp_replace(
           regexp_replace(
           regexp_replace(
           regexp_replace(t,
             -- «HU EFDS-1150 (RF-PUB-01) y Decreto…» → «Decreto…»
             '^HU EFDS-[0-9]+ \([^)]*\) y ', ''),
             -- «Revisión de QA de EFDS-1151 (2026-10-15): umbral…» → «umbral…»
             '^Revisi.n de QA de EFDS-[0-9]+( \([0-9-]+\))?(: |\.$)', ''),
             -- «RF-PUB-04: en licitación…» → «en licitación…»
             '^RF-[A-Z]+-[0-9]+: ', ''),
             -- Notas que solo eran la referencia: «EFDS-1149 (RF-DOC-01, RF-DOC-02).»
             '^EFDS-[0-9]+( \([^)]*\))?\.?$', ''),
             -- «… Por confirmar (EFDS-1385).», «(revisión de QA de EFDS-1147)»
             '\s*\((revisi.n de QA de )?EFDS-[0-9]+[^)]*\)', '', 'gi') AS x) limpio)
    ),
    '');
$$;

UPDATE hiring.plazos_publicacion
   SET fundamento = pg_temp.sin_claves(fundamento)
 WHERE fundamento ~ 'EFDS-|^RF-[A-Z]+-[0-9]+: ';

UPDATE hiring.parametros_mipyme
   SET fundamento = pg_temp.sin_claves(fundamento)
 WHERE fundamento ~ 'EFDS-|^RF-[A-Z]+-[0-9]+: ';

UPDATE hiring.audiencia_riesgos_config
   SET fundamento = pg_temp.sin_claves(fundamento)
 WHERE fundamento ~ 'EFDS-|^RF-[A-Z]+-[0-9]+: ';

UPDATE hiring.umbrales_comite_contratacion
   SET fundamento = pg_temp.sin_claves(fundamento)
 WHERE fundamento ~ 'EFDS-|^RF-[A-Z]+-[0-9]+: ';

UPDATE hiring.documentos_requeridos
   SET nota_fuente = pg_temp.sin_claves(nota_fuente)
 WHERE nota_fuente ~ 'EFDS-|^RF-[A-Z]+-[0-9]+: ';

COMMIT;
