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

const filasPtaSql = `
  WITH asignaturas AS (
    SELECT p.id AS pta_id, p."docenteId" AS docente_id, p.periodo, a.dato, a.posicion
    FROM academic_work_plan."PlanTrabajoAcademico" p
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(p."datosEstructurados"->'asignaturas') = 'array'
           THEN p."datosEstructurados"->'asignaturas' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS a(dato, posicion)
    WHERE p.estado = ANY($1::text[]) AND p.periodo = $2
  ), filas_pta AS (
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

/** Misma clave que `claveHistorial`: docente + programa + (código o nombre de la asignatura), sin tildes ni mayúsculas. */
const claveSql = (docente: string, programa: string, codigo: string, nombre: string) =>
  `${docente} || '|' || ${normalizadoSql(`BTRIM(${programa})`)} || '|' || ${normalizadoSql(`BTRIM(COALESCE(${codigo}, ${nombre}))`)}`;

/**
 * REQ-RUND-F016: además de los PTA en firme, el Macro Docente muestra el historial que el PTA escribe en
 * `RundHistorialAcademico`. Las filas que ya salen de un PTA en firme no se repiten (misma clave).
 */
const filasRundSql = `
    UNION ALL
    SELECT h.id::text, 0::bigint, h."docenteId", h.periodo,
           NULLIF(BTRIM(h.territorial), ''), NULLIF(BTRIM(h.setup), ''), NULLIF(BTRIM(h.programa), ''),
           COALESCE(NULLIF(BTRIM(h."nucleoTematico"), ''), NULLIF(BTRIM(d."nucleoTematico"), '')),
           NULLIF(BTRIM(h."asignaturaCodigo"), ''), NULLIF(BTRIM(h.asignatura), ''), NULL::jsonb
    FROM academic_work_plan."RundHistorialAcademico" h
    LEFT JOIN academic_work_plan."Docente" d ON d.id::text = h."docenteId"
    WHERE h.periodo = $2 AND h."docenteId" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM filas_pta f
        WHERE ${claveSql('f.docente_id', 'f.programa', 'f.asignatura_codigo', 'f.asignatura_nombre')}
            = ${claveSql('h."docenteId"', 'h.programa', 'h."asignaturaCodigo"', 'h.asignatura')})`;

const filasPeriodo = (conRund: boolean) => `${filasPtaSql}, filas AS (
    SELECT pta_id::text AS pta_id, posicion, docente_id, periodo, territorial, cetap, programa, nucleo_tematico,
           asignatura_codigo, asignatura_nombre, horas_original
    FROM filas_pta${conRund ? filasRundSql : ''}
  )`;

/**
 * La tabla del historial vive en una migración del propio servicio: si todavía no está aplicada, el Macro Docente
 * debe seguir funcionando solo con los PTA en firme. Se detecta el error «tabla inexistente» (42P01) y se recuerda.
 */
const estadoRund = { disponible: true };
export const reiniciarDisponibilidadRund = () => { estadoRund.disponible = true; };
export const esTablaRundInexistente = (error: any) =>
  (error?.code ?? error?.driverError?.code) === '42P01' && /RundHistorialAcademico/.test(String(error?.message ?? ''));

export async function conRundOSinEl<T>(consultar: (conRund: boolean) => Promise<T>): Promise<T> {
  if (!estadoRund.disponible) return consultar(false);
  try {
    return await consultar(true);
  } catch (error) {
    if (!esTablaRundInexistente(error)) throw error;
    estadoRund.disponible = false;
    return consultar(false);
  }
}

/** Clave para no repetir una asignatura que llega por las dos fuentes (PTA en firme y historial del RUND). */
export const claveHistorial = (docenteId: unknown, periodo: unknown, programa: unknown, codigo: unknown, nombre: unknown) =>
  [docenteId, periodo, normalizarFiltroMacroDocente(String(programa ?? '')),
    normalizarFiltroMacroDocente(String(codigo || nombre || ''))].join('|');

export async function paginarHistorialPeriodo(
  db: Db, estados: string[], filters: MacroDocenteFilters, limit: number, offset: number,
): Promise<{ filas: Fila[]; total: number }> {
  const columnas = ['territorial', 'cetap', 'programa', 'nucleo_tematico'];
  const filtros = [filters.territorial, filters.cetap, filters.programa, filters.nucleoTematico].map(normalizarFiltroMacroDocente);
  const condiciones = columnas.map((columna, indice) =>
    `($${indice + 3}::text = '' OR ${normalizadoSql(columna)} = $${indice + 3})`).join(' AND ');
  const rows = await conRundOSinEl((conRund) => db.query(`${filasPeriodo(conRund)},
    filtradas AS (SELECT * FROM filas WHERE ${condiciones}),
    pagina AS (
      SELECT * FROM filtradas ORDER BY pta_id, posicion LIMIT $7 OFFSET $8
    )
    SELECT p.docente_id, p.periodo, p.territorial, p.cetap, p.programa, p.nucleo_tematico,
           p.asignatura_codigo, p.asignatura_nombre, p.horas_original, t.total
    FROM (SELECT count(*)::int AS total FROM filtradas) t
    LEFT JOIN pagina p ON TRUE ORDER BY p.pta_id, p.posicion`,
  [estados, filters.periodo, ...filtros, limit, offset])) as Array<Fila & { total: number }>;
  return {
    total: rows[0]?.total ?? 0,
    filas: rows.filter(row => row.periodo !== null).map(({ total, ...fila }) => fila),
  };
}

export async function opcionesHistorialPeriodo(db: Db, estados: string[], periodo: string) {
  const [row] = await conRundOSinEl((conRund) => db.query(`${filasPeriodo(conRund)}
    SELECT array_agg(DISTINCT territorial) AS territoriales, array_agg(DISTINCT cetap) AS cetaps,
           array_agg(DISTINCT programa) AS programas, array_agg(DISTINCT nucleo_tematico) AS "nucleosTematicos"
    FROM filas`, [estados, periodo]));
  return row as Record<'territoriales' | 'cetaps' | 'programas' | 'nucleosTematicos', Array<string | null> | null>;
}

/** Filas del historial escrito por el PTA para un docente y/o periodo (camino sin paginación en SQL). */
export async function leerHistorialRund(
  db: Db | undefined, filters: { docenteId?: string; periodo?: string },
): Promise<Array<Omit<Fila, 'pta_id' | 'horas_original'>>> {
  if (!db || !estadoRund.disponible) return [];
  try {
    const filas: any[] = await db.query(`
      SELECT h."docenteId" AS docente_id, h.periodo, NULLIF(BTRIM(h.territorial), '') AS territorial,
             NULLIF(BTRIM(h.setup), '') AS cetap, NULLIF(BTRIM(h.programa), '') AS programa,
             COALESCE(NULLIF(BTRIM(h."nucleoTematico"), ''), NULLIF(BTRIM(d."nucleoTematico"), '')) AS nucleo_tematico,
             NULLIF(BTRIM(h."asignaturaCodigo"), '') AS asignatura_codigo, NULLIF(BTRIM(h.asignatura), '') AS asignatura_nombre
      FROM academic_work_plan."RundHistorialAcademico" h
      LEFT JOIN academic_work_plan."Docente" d ON d.id::text = h."docenteId"
      WHERE h."docenteId" IS NOT NULL AND ($1::text IS NULL OR h."docenteId" = $1) AND ($2::text IS NULL OR h.periodo = $2)
      ORDER BY h.periodo DESC, h.programa, h.asignatura`,
    [filters.docenteId ?? null, filters.periodo ?? null]);
    return filas.filter(f => f?.docente_id && f.periodo && f.programa && f.asignatura_nombre);
  } catch (error) {
    if (!esTablaRundInexistente(error)) throw error;
    estadoRund.disponible = false;
    return [];
  }
}

/** Periodos que tienen historial escrito por el PTA (para el catálogo de filtros). */
export async function periodosHistorialRund(db: Db | undefined): Promise<string[]> {
  if (!db || !estadoRund.disponible) return [];
  try {
    const filas: Array<{ periodo: string | null }> = await db.query(
      `SELECT DISTINCT periodo FROM academic_work_plan."RundHistorialAcademico" WHERE periodo IS NOT NULL`);
    return filas.map(f => String(f?.periodo ?? '').trim()).filter(Boolean);
  } catch (error) {
    if (!esTablaRundInexistente(error)) throw error;
    estadoRund.disponible = false;
    return [];
  }
}
