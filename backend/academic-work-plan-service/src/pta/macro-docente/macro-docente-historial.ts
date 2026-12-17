import type { DataSource } from 'typeorm';
import type { HistorialAsignaturaRow, MacroDocenteFilters } from './macro-docente.service';

type Db = Pick<DataSource, 'query'>;
type Fila = Omit<HistorialAsignaturaRow, 'docente_nombre' | 'documento_identidad' | 'horas'> & {
  horas_original: unknown;
};

const texto = (expresion: string) =>
  `CASE WHEN jsonb_typeof(${expresion}) = 'string' THEN NULLIF(BTRIM(${expresion} #>> '{}'), '') END`;
const primero = (...expresiones: string[]) => `COALESCE(${expresiones.map(texto).join(', ')})`;

export function normalizarFiltroMacroDocente(valor?: string | null): string {
  return String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
}

const filasPeriodo = `
  WITH asignaturas AS (
    SELECT p.id AS pta_id, p."docenteId" AS docente_id, p.periodo, a.dato, a.posicion
    FROM academic_work_plan."PlanTrabajoAcademico" p
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(p."datosEstructurados"->'asignaturas') = 'array'
           THEN p."datosEstructurados"->'asignaturas' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS a(dato, posicion)
    WHERE p.estado = ANY($1::text[]) AND p.periodo = $2
  ), filas AS (
    SELECT a.pta_id, a.posicion, a.docente_id, a.periodo,
           ${primero("a.dato->'territorial_nombre'", "a.dato#>'{territorial,nombre}'")} AS territorial,
           ${primero("a.dato->'cetap_nombre'", "a.dato->'sede_nombre'", "a.dato#>'{cetap,nombre}'", "a.dato#>'{sede,nombre}'")} AS cetap,
           COALESCE(embebido.programa, NULLIF(BTRIM(programa.nombre), '')) AS programa,
           NULLIF(BTRIM(d."nucleoTematico"), '') AS nucleo_tematico,
           ${primero("a.dato->'codigo'", "a.dato->'asignatura_codigo'", "a.dato->'codigoAsignatura'")} AS asignatura_codigo,
           ${primero("a.dato->'nombre'", "a.dato->'asignatura_nombre'", "a.dato->'nombreAsignatura'")} AS asignatura_nombre,
           COALESCE(NULLIF(a.dato->'horas', 'null'::jsonb), NULLIF(a.dato->'horasClase', 'null'::jsonb),
                    a.dato->'horas_clase') AS horas_original
    FROM asignaturas a
    LEFT JOIN academic_work_plan."Docente" d ON d.id::text = a.docente_id
    CROSS JOIN LATERAL (
      SELECT ${primero("a.dato->'programa_nombre_completo'", "a.dato->'programa_nombre'", "a.dato#>'{programa,nombre}'")} AS programa,
             ${primero("a.dato->'programa_id'", "a.dato->'programaId'", "a.dato#>'{programa,id}'")} AS programa_id
    ) embebido
    LEFT JOIN academic_work_plan.programa programa
      ON embebido.programa IS NULL AND programa.id::text = embebido.programa_id AND programa.deleted_at IS NULL
  )`;

const normalizadoSql = (campo: string) =>
  `UPPER(regexp_replace(normalize(COALESCE(${campo}, ''), NFD), U&'[\\0300-\\036f]', '', 'g'))`;

export async function paginarHistorialPeriodo(
  db: Db, estados: string[], filters: MacroDocenteFilters, limit: number, offset: number,
): Promise<{ filas: Fila[]; total: number }> {
  const columnas = ['territorial', 'cetap', 'programa', 'nucleo_tematico'];
  const filtros = [filters.territorial, filters.cetap, filters.programa, filters.nucleoTematico].map(normalizarFiltroMacroDocente);
  const condiciones = columnas.map((columna, indice) =>
    `($${indice + 3}::text = '' OR ${normalizadoSql(columna)} = $${indice + 3})`).join(' AND ');
  const rows: Array<Fila & { total: number }> = await db.query(`${filasPeriodo},
    filtradas AS (SELECT * FROM filas WHERE ${condiciones}),
    pagina AS (
      SELECT * FROM filtradas ORDER BY pta_id, posicion LIMIT $7 OFFSET $8
    )
    SELECT p.docente_id, p.periodo, p.territorial, p.cetap, p.programa, p.nucleo_tematico,
           p.asignatura_codigo, p.asignatura_nombre, p.horas_original, t.total
    FROM (SELECT count(*)::int AS total FROM filtradas) t
    LEFT JOIN pagina p ON TRUE ORDER BY p.pta_id, p.posicion`,
  [estados, filters.periodo, ...filtros, limit, offset]);
  return {
    total: rows[0]?.total ?? 0,
    filas: rows.filter(row => row.periodo !== null).map(({ total, ...fila }) => fila),
  };
}

export async function opcionesHistorialPeriodo(db: Db, estados: string[], periodo: string) {
  const [row] = await db.query(`${filasPeriodo}
    SELECT array_agg(DISTINCT territorial) AS territoriales, array_agg(DISTINCT cetap) AS cetaps,
           array_agg(DISTINCT programa) AS programas, array_agg(DISTINCT nucleo_tematico) AS "nucleosTematicos"
    FROM filas`, [estados, periodo]);
  return row as Record<'territoriales' | 'cetaps' | 'programas' | 'nucleosTematicos', Array<string | null> | null>;
}
