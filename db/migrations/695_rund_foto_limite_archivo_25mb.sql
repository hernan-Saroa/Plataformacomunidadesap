BEGIN;

ALTER TABLE academic_work_plan.rund_foto_perfil
  DROP CONSTRAINT IF EXISTS rund_foto_perfil_contenido_check,
  ADD CONSTRAINT rund_foto_perfil_contenido_check CHECK (
    octet_length(contenido) BETWEEN 1 AND
      CASE WHEN origen IN ('RUND', 'MASIVA') THEN 26214400 ELSE 2097152 END
  );

COMMIT;
