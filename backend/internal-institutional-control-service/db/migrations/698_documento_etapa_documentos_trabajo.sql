-- ============================================================
-- Migración 698: etapa «Documentos de trabajo» en los documentos
-- del expediente (EFDS-2508)
-- ============================================================
-- La OCI entrega a Gestión Documental los soportes de cada auditoría en
-- un .zip («documentos de trabajo»). La pestaña Documentación del
-- expediente ahora los carga con la etapa 'documentos_trabajo', que el
-- check documento_etapa_check (migración 145) no admitía: la carga
-- respondía 500.
--
-- Se rehace el check con los valores de antes más el nuevo.
-- ============================================================

ALTER TABLE control_interno.documento
  DROP CONSTRAINT IF EXISTS documento_etapa_check;

ALTER TABLE control_interno.documento
  ADD CONSTRAINT documento_etapa_check CHECK (
    etapa IS NULL OR
    etapa IN (
      'planificacion',
      'planeacion',
      'ejecucion',
      'hallazgos',
      'comunicacion',
      'comunicacion_resultados',
      'seguimiento',
      'cierre',
      'documentos_trabajo'
    )
  );
