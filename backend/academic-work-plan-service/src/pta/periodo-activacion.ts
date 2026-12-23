/**
 * Efecto de activar un periodo sobre los DEMÁS periodos — EFDS-2328.
 *
 * Regla única que usan la activación (`PATCH /periodos-academicos/:id`) y su
 * vista previa (`GET /periodos-academicos/:id/impacto-activacion`): los
 * anteriores quedan cerrados y los posteriores en planeación. Antes vivía
 * inline en el controlador; se extrajo para que la confirmación que ve el
 * administrador no pueda diferir de lo que hace la activación.
 */
export interface PeriodoOrdenable {
  id: number | string;
  anio: number;
  /** null en un periodo personalizado (EFDS-2346): se ordena por fecha. */
  semestre: number | null;
  fechaInicio?: Date | string | null;
  estado?: string;
  extraordinario?: boolean;
}

export type EfectoActivacion = 'cerrado' | 'planeacion' | null;

/**
 * EFDS-2346: un periodo personalizado sigue las mismas reglas que un semestral y se
 * ordena por su fecha de inicio (las fechas no se cruzan). El periodo EXTRAORDINARIO
 * en curso no se toca: activar el principal no lo cierra.
 */
export function efectoDeActivar(activado: PeriodoOrdenable, otro: PeriodoOrdenable): EfectoActivacion {
  if (String(otro.id) === String(activado.id)) return null;
  if (otro.extraordinario && otro.estado === 'en_curso') return null;
  const orden = compararPeriodos(otro, activado);
  if (orden < 0) return 'cerrado'; // Histórico
  // EFDS-2370: uno posterior ya cerrado sigue cerrado; solo «Reactivar» lo reabre, con justificación y soporte.
  if (orden > 0) return otro.estado === 'cerrado' ? null : 'planeacion'; // Planeación
  return null;
}

/**
 * De qué periodos se terminan los PTA al activar `activado` como principal: solo los
 * que quedan atrás («cerrado» según `efectoDeActivar`).
 *   · Nunca los de un periodo posterior, uno en planeación ni el extraordinario en curso:
 *     el borrador que un docente adelantó para el periodo siguiente se conserva.
 *   · Activar un periodo personalizado (un interperiodo) tampoco termina los PTA de un
 *     semestre: el ordinario sigue su trámite y se termina al activar el semestre siguiente.
 *   · Un código que no está en el catálogo no se toca: no se sabe si quedó atrás.
 */
export function periodosQueTermina<T extends PeriodoOrdenable & { codigo: string; tipo?: string | null }>(
  activado: T, todos: readonly T[],
): string[] {
  const personalizado = (p: T) => p.tipo === 'personalizado' || p.semestre == null;
  return todos
    .filter((p) => efectoDeActivar(activado, p) === 'cerrado')
    .filter((p) => !personalizado(activado) || personalizado(p))
    .map((p) => p.codigo);
}

function compararPeriodos(a: PeriodoOrdenable, b: PeriodoOrdenable): number {
  if (a.semestre != null && b.semestre != null) {
    return a.anio - b.anio || a.semestre - b.semestre;
  }
  const fa = a.fechaInicio ? new Date(a.fechaInicio).getTime() : NaN;
  const fb = b.fechaInicio ? new Date(b.fechaInicio).getTime() : NaN;
  if (Number.isNaN(fa) || Number.isNaN(fb)) return a.anio - b.anio;
  return fa - fb;
}
