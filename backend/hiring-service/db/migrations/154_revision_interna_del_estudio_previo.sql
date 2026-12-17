-- ============================================================================
-- 154 · Quién devuelve y quién corrige en la revisión del estudio previo
--       (EFDS-1146, AJUSTE-002 de QA, 30/11)
--
-- QA pidió dos cosas sobre la cadena «Revisión del estudio previo»:
--
--   · El abogado revisor y el revisor de estudios de sector y de mercado no
--     devuelven al área: dejan sus observaciones (texto y adjuntos, que
--     aprobar ya admite desde la 113) y el abogado estructurador las
--     consolida. Solo él —y la Directora— devuelven al área.
--   · Cuando la Directora pide ajustes de forma o de redacción, el proceso
--     vuelve al abogado estructurador (o al revisor), que corrige los
--     documentos con traza, sin regresarle el expediente al área.
--
-- Las dos se configuran con lo de la 149 (a quién devuelve cada escalón y
-- si corrige mientras revisa). Esta migración deja la cadena por defecto así:
--
--   1 · Estructurador y revisor de sector y mercado (todos) · solo aprueban
--   2 · Abogado revisor                                     · solo aprueba
--   3 · Abogado estructurador · aprueba o devuelve al área; corrige documentos
--   4 · Jefe (Directora)      · aprueba, niega o devuelve al área o a los
--                               escalones 2 y 3
--
-- Conserva quién decide cada escalón (puestos, roles, personas) y su regla.
-- Solo toca la cadena si tiene sus cuatro escalones, para no pisar una que la
-- Dirección ya rehízo. Las rondas abiertas reciben lo que puede hacer cada
-- escalón que aún no decide, igual que al guardar la cadena desde la pantalla.
--
-- Idempotente.
-- ============================================================================

BEGIN;

UPDATE hiring.cadenas_aprobacion c
   SET escalones = jsonb_build_array(
         (c.escalones -> 0) - 'devuelveAEscalones'
           || '{"acciones": ["APROBAR"], "edicion": "NO", "devuelveAlArea": true}'::jsonb,
         (c.escalones -> 1) - 'devuelveAEscalones'
           || '{"acciones": ["APROBAR"], "edicion": "NO", "devuelveAlArea": true}'::jsonb,
         (c.escalones -> 2)
           || '{"acciones": ["APROBAR", "DEVOLVER"], "edicion": "DOCUMENTOS",
                "devuelveAlArea": true, "devuelveAEscalones": []}'::jsonb,
         (c.escalones -> 3)
           || '{"acciones": ["APROBAR", "DEVOLVER", "NEGAR"], "edicion": "NO",
                "devuelveAlArea": true, "devuelveAEscalones": [2, 3]}'::jsonb
       ),
       al_corregir = 'DIRECTO',
       updated_by = 'migración 154',
       updated_at = now()
 WHERE c.nombre = 'Revisión del estudio previo'
   AND c.activa
   AND jsonb_array_length(c.escalones) = 4;

UPDATE hiring.aprobacion_escalones e
   SET acciones = ARRAY(SELECT jsonb_array_elements_text(c.escalones -> (e.orden - 1) -> 'acciones')),
       edicion = COALESCE(c.escalones -> (e.orden - 1) ->> 'edicion', 'NO'),
       devuelve_al_area = COALESCE((c.escalones -> (e.orden - 1) ->> 'devuelveAlArea')::boolean, true),
       devuelve_a_escalones = COALESCE(
         ARRAY(SELECT jsonb_array_elements_text(c.escalones -> (e.orden - 1) -> 'devuelveAEscalones')::int),
         '{}'
       )
  FROM hiring.aprobaciones r, hiring.cadenas_aprobacion c
 WHERE e.aprobacion_id = r.id
   AND r.cadena_id = c.id
   AND c.nombre = 'Revisión del estudio previo'
   AND r.estado = 'EN_CURSO'
   AND e.estado IN ('PENDIENTE', 'BLOQUEADO')
   AND e.orden <= jsonb_array_length(c.escalones);

COMMIT;
