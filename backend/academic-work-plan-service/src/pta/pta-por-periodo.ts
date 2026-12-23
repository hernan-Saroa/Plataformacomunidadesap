import { createHash } from 'crypto';

/**
 * Un PTA por docente y periodo: convivencia de los PTA de periodos distintos.
 *
 * Antes se admitía un solo PTA activo por docente sin mirar el periodo: guardar el de
 * un interperiodo podía escribir encima del borrador de otro. Ahora cada periodo tiene
 * el suyo, y aquí viven las reglas que comparten el guardado y la lista de periodos:
 *   · quién es «el mismo docente» (la persona: hay una fila Docente por periodo);
 *   · en qué periodos se puede CREAR un PTA nuevo (los existentes no dependen de esto);
 *   · la clave de creación, que distingue un reintento de un segundo formulario.
 */
export interface Consultable { query(sql: string, params?: any[]): Promise<any> }

export interface PeriodoCatalogo {
  codigo: string;
  nombre: string | null;
  tipo: string | null;
  estado: string;
  extraordinario: boolean;
  fechaInicio: string | null;
  fechaFin: string | null;
}

const COLUMNAS_PERIODO = `codigo, nombre, tipo, estado, extraordinario,
  to_char(fecha_inicio, 'YYYY-MM-DD') AS "fechaInicio", to_char(fecha_fin, 'YYYY-MM-DD') AS "fechaFin"`;

export async function periodoDelCatalogo(q: Consultable, codigo: string): Promise<PeriodoCatalogo | null> {
  const filas = await q.query(
    `SELECT ${COLUMNAS_PERIODO} FROM academic_work_plan.periodo_academico WHERE codigo = $1`, [codigo]);
  return filas?.[0] ?? null;
}

export async function periodosDelCatalogo(q: Consultable): Promise<PeriodoCatalogo[]> {
  return q.query(`SELECT ${COLUMNAS_PERIODO} FROM academic_work_plan.periodo_academico ORDER BY fecha_inicio`);
}

/** Periodos en los que Programación Académica ya registró docencia de estas vinculaciones. */
export async function periodosConDocencia(q: Consultable, docenteIds: readonly string[]): Promise<Set<string>> {
  if (!docenteIds.length) return new Set();
  const filas: Array<{ periodo: string }> = await q.query(
    `SELECT DISTINCT dc.periodo
       FROM academic_work_plan.docencia_concertada dc
       JOIN auth.personas per ON per.num_identificacion = dc.documento_docente
       JOIN academic_work_plan."Docente" doc ON doc."personaId"::text = per.id_person::text
      WHERE doc.id::text = ANY($1::text[]) AND dc.periodo IS NOT NULL`, [docenteIds]);
  return new Set(filas.map((f) => f.periodo));
}

/**
 * Por qué NO se puede crear un PTA nuevo en el periodo, o null si se puede. Es solo la
 * parte del periodo: el perfil RUND del docente en ese periodo se exige aparte.
 *   · en curso (principal o extraordinario) o en concertación: sí;
 *   · en planeación: solo si el docente ya tiene docencia concertada en él. Que el
 *     periodo exista en planeación no abre la creación a todos;
 *   · cerrado: no;
 *   · fuera del catálogo: como siempre, lo decide el perfil RUND.
 */
export function motivoPeriodoNoHabilitado(periodo: PeriodoCatalogo | null, tieneDocencia: boolean): string | null {
  if (!periodo || periodo.estado === 'en_curso' || periodo.estado === 'concertacion') return null;
  if (periodo.estado === 'cerrado') {
    return `El periodo ${periodo.codigo} está cerrado: no se crean Planes de Trabajo nuevos en él.`;
  }
  if (tieneDocencia) return null;
  return `El periodo ${periodo.codigo} todavía está en planeación. Podrá crear su Plan de Trabajo cuando el periodo se active o cuando se apruebe su docencia en él.`;
}

export function etiquetaPeriodo(p: Pick<PeriodoCatalogo, 'codigo' | 'nombre'>): string {
  return p.nombre ? `${p.codigo} (${p.nombre})` : p.codigo;
}

/** Clave que envía el formulario al crear: la misma en cada reintento, otra en cada formulario. */
export function claveDeCreacion(valor: unknown): string | null {
  const clave = typeof valor === 'string' ? valor.trim() : '';
  return /^[A-Za-z0-9-]{8,64}$/.test(clave) ? clave : null;
}

/**
 * Bloqueo de la creación por persona y periodo, hasta el fin de la transacción: de dos
 * solicitudes simultáneas, la segunda espera y encuentra el PTA que creó la primera.
 */
export async function bloquearCreacion(q: Consultable, persona: string, periodo: string): Promise<void> {
  const h = createHash('sha256').update(`pta|${persona}|${periodo}`).digest();
  await q.query('SELECT pg_advisory_xact_lock($1::int, $2::int)', [h.readInt32BE(0), h.readInt32BE(4)]);
}

const normalizar = (estado: unknown) => String(estado ?? '').trim().toUpperCase().replace(/\s+/g, '_');
export const esBorrador = (estado: unknown) => normalizar(estado) === 'BORRADOR';
/** Un PTA rechazado no ocupa el periodo: el docente puede presentar otro. */
export const ocupaElPeriodo = (estado: unknown) => normalizar(estado) !== 'RECHAZADO';
