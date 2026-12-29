/**
 * Qué registro del RUND vale para programar a un docente — QA-13 y QA-16.
 *
 * El banco (`academic_work_plan."Docente"`) tiene UN registro por persona y periodo de carga
 * (`periodoCarga`), y al eliminar a alguien del RUND no borra la fila: la marca
 * (`eliminadoRund`). Tomar «el último modificado» mezclaba periodos (tope y vinculación de otro
 * semestre) y seguía ofreciendo a docentes eliminados. Regla única, la misma del PTA:
 *
 *   1. El registro del PERIODO que se programa.
 *   2. Si no hay (periodo futuro, intersemestral o personalizado sin RUND cargado), el RESPALDO:
 *      un registro no eliminado de otro periodo — el más reciente que no sea posterior al que
 *      se programa —. No bloquea la planeación, pero se avisa de qué periodo salieron los datos.
 *   3. Eliminado en el RUND (en ese periodo, o en todos): no recibe docencia nueva.
 *   4. INACTIVO en el registro del periodo: tampoco; el PTA no le abre plan en ese periodo.
 *
 * Solo ordena y evalúa: lo ya asignado no se toca, y los nombres del historial no dependen de esto.
 */
import type { MotivoRechazo } from './reglas-asignacion.js';

/** Código del periodo del grupo `expr` (SQL uuid), de plataforma o legado. */
export const sqlCodigoPeriodoDeGrupo = (expr: string): string =>
  `(SELECT COALESCE(pa_r.codigo, pp_r.codigo)
      FROM "academic-schedule".grupo g_r
      LEFT JOIN academic_work_plan.periodo_academico pa_r ON pa_r.id = g_r.id_periodo_academico
      LEFT JOIN "academic-schedule".periodo_programacion pp_r ON pp_r.id_periodo = g_r.id_periodo
     WHERE g_r.id_grupo = ${expr})`;

/** Código del periodo de una referencia `expr` (SQL text): id de plataforma, id legado o el propio código. */
export const sqlCodigoPeriodoDeRef = (expr: string): string =>
  `COALESCE((SELECT pa_r.codigo FROM academic_work_plan.periodo_academico pa_r WHERE pa_r.id::text = ${expr}),
            (SELECT pp_r.codigo FROM "academic-schedule".periodo_programacion pp_r WHERE pp_r.id_periodo::text = ${expr}),
            ${expr})`;

/**
 * Términos de ORDER BY que ponen primero el registro que vale. `d` = alias de "Docente";
 * `codigo` = expresión SQL (text) con el código del periodo, o nulo si no hay periodo.
 */
export function sqlOrdenPerfilRund(d: string, codigo: string): string {
  const semestral = `${d}."periodoCarga" ~ '^[0-9]{4}-[0-9]$'`;
  return `COALESCE(${d}."periodoCarga" = ${codigo}, false) DESC,
          COALESCE(${d}."eliminadoRund", false) ASC,
          CASE WHEN ${semestral} AND ${d}."periodoCarga" COLLATE "C" <= COALESCE(${codigo}, '9999') COLLATE "C"
               THEN ${d}."periodoCarga" COLLATE "C" END DESC NULLS LAST,
          CASE WHEN ${semestral} THEN ${d}."periodoCarga" COLLATE "C" END ASC NULLS LAST,
          ${d}."updatedAt" DESC NULLS LAST`;
}

/** Vigencia del registro elegido frente al periodo que se programa. */
export interface VigenciaRund {
  /** Código del periodo que se programa; nulo si se consultó sin grupo. */
  periodoProgramado: string | null;
  /** `periodoCarga` del registro usado. */
  periodoRund: string | null;
  eliminadoRund: boolean;
  inactivoRund: boolean;
}

const esDelPeriodo = (v: VigenciaRund) => !!v.periodoProgramado && v.periodoRund === v.periodoProgramado;

/** Por qué el RUND no permite darle docencia nueva. Vacío si puede. */
export function motivosDelRund(v: VigenciaRund): MotivoRechazo[] {
  if (v.eliminadoRund) {
    return [{ regla: 'RUND', tipo: 'SITUACION', mensaje: 'El docente fue eliminado del RUND: no se le puede asignar docencia.' }];
  }
  if (v.inactivoRund && esDelPeriodo(v)) {
    return [{ regla: 'RUND', tipo: 'VINCULACION', mensaje: `El docente está inactivo en el RUND para ${v.periodoProgramado}.` }];
  }
  return [];
}

/** Aviso (no bloquea) cuando los datos salen de otro periodo. */
export function avisoDeRespaldo(v: VigenciaRund): string | null {
  if (!v.periodoProgramado || esDelPeriodo(v) || v.eliminadoRund) return null;
  const origen = v.periodoRund ? `se usan los datos de ${v.periodoRund}` : 'se usa su registro sin periodo';
  return `Sin registro en el RUND para ${v.periodoProgramado}: ${origen}${v.inactivoRund ? ', donde figura inactivo' : ''}.`;
}
