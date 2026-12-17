-- Solo lectura. Ejecutar con psql y -v grupo=<uuid> -v documento=<documento>
-- -v modo_puente=suma (o solo_sin_rund / apagado según el contenedor).
BEGIN READ ONLY;

-- Identidad, fechas y texto ORIGINAL del RUND. Una fila reciente por persona.
SELECT DISTINCT ON (p.id_person)
       p.id_person, p.num_identificacion, p.nom_largo,
       d."tipoVinculacion", d."escalafon", d."horasAsignables",
       d."fechaInicioVinculacion", d."fechaFinVinculacion",
       d."situacionCategoria", d."situacionAdministrativa", d."updatedAt"
  FROM academic_work_plan."Docente" d
  JOIN auth.personas p ON p.id_person = d."personaId"
 WHERE p.num_identificacion = :'documento'
 ORDER BY p.id_person, d."updatedAt" DESC NULLS LAST;

-- Diagnóstico por identificadores, con la MISMA función de área de la aplicación.
-- La pertenencia al área es solo un requisito. Consultar candidatos para ver
-- vinculación, situación, escalafón, horas y cruces con el cálculo del servicio.
WITH grupo AS (
  SELECT g.id_grupo, a.codigo, pr.tipo, g.fecha_inicio, g.fecha_fin,
         academic_work_plan.area_de_asignatura(a.id) AS id_area
    FROM "academic-schedule".grupo g
    JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
    JOIN academic_work_plan.programa pr ON pr.id = a.id_programa
   WHERE g.id_grupo = :'grupo'::uuid
), docentes AS (
  SELECT dn.* FROM academic_work_plan.docente_nucleo dn
   WHERE dn.origen = 'rund'
      OR (dn.origen = 'puente' AND (
           :'modo_puente' = 'suma'
           OR (:'modo_puente' = 'solo_sin_rund' AND NOT EXISTS (
             SELECT 1 FROM academic_work_plan.docente_nucleo r
              WHERE r.id_persona = dn.id_persona AND r.origen = 'rund'))))
)
SELECT g.*, af.codigo AS codigo_area, af.nombre AS nombre_area,
       p.num_identificacion, p.nom_largo,
       dn.id_area AS area_docente, dn.origen, dn.texto_origen,
       CASE WHEN g.id_area IS NULL THEN 'ASIGNATURA_SIN_AREA'
            WHEN dn.id_area IS NULL THEN 'DOCENTE_FUERA_DEL_AREA'
            ELSE 'PERTENECE_AL_AREA_CONSULTAR_BLOQUEOS' END AS diagnostico
  FROM grupo g
  LEFT JOIN academic_work_plan.area_formacion af ON af.id = g.id_area
  CROSS JOIN auth.personas p
  LEFT JOIN docentes dn ON dn.id_persona = p.id_person AND dn.id_area = g.id_area
 WHERE p.num_identificacion = :'documento'
 ORDER BY dn.origen;

-- Programas sin área activa, o con área pero sin docentes registrados.
-- Los programas nuevos requieren la misma parametrización por id_programa.
SELECT pr.id, pr.codigo, pr.nombre, pr.tipo, af.id AS id_area,
       count(DISTINCT dn.id_persona) AS docentes_registrados
  FROM academic_work_plan.programa pr
  LEFT JOIN academic_work_plan.area_formacion af ON af.id_programa = pr.id AND af.activa
  LEFT JOIN academic_work_plan.docente_nucleo dn ON dn.id_area = af.id
 WHERE lower(coalesce(pr.tipo, '')) IN ('especializacion', 'maestria', 'doctorado')
 GROUP BY pr.id, pr.codigo, pr.nombre, pr.tipo, af.id
 ORDER BY pr.id;
ROLLBACK;
