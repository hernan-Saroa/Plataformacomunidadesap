/**
 * Configuración de la concertación — EFDS-2315 / EFDS-2435.
 *
 * ⚠️ DOS FLUJOS QUE CONVIVEN, SIEMPRE:
 *   · AQUÍ (Programación Académica) la concertación funciona completa todo el tiempo, SIN interruptor:
 *     asignar, revisar, aprobar, aceptar o reportar novedad. Ya no depende de PROG_CONCERTACION_HABILITADA.
 *   · EL PTA tiene el interruptor «Interoperabilidad con Programación Académica», guardado en la base
 *     (academic_work_plan."ConfiguracionSistema", clave 'interoperabilidad_programacion'). Encendido: la
 *     docencia aceptada llega al PTA. Apagado: el PTA se llena a mano y la decisión aceptada queda
 *     pendiente (aplicacion_pta = 'pendiente_interoperabilidad_apagada') hasta que se encienda.
 *
 * ⚠️ CORTE POR PERIODO: vive en la MISMA fila de la base (campo desdePeriodo). Sin fila (ambiente
 * sin migrar) se usa PROG_CONCERTACION_DESDE_PERIODO y, sin ella, CORTE_POR_DEFECTO.
 *
 * ⚠️ FIRMA SIMULADA (decisión de Tomás, por ahora para pruebas): con
 * PROG_MOCK_FIRMA_OTP distinto de 'false' cualquier código de 6 dígitos pasa,
 * igual que en el PTA, pero la firma SÍ se registra en el servidor.
 */
export const CLAVE_INTEROPERABILIDAD = 'interoperabilidad_programacion';

/** La concertación está disponible siempre (ya no hay interruptor de este lado). */
export function concertacionHabilitada(): boolean {
  return true;
}

/** Corte cuando no hay fila en la base ni PROG_CONCERTACION_DESDE_PERIODO. */
export const CORTE_POR_DEFECTO = '2026-1';

interface Consultable { query(sql: string, params?: any[]): Promise<any> }

/** Corte inicial de la variable de entorno (solo si no hay fila en la base). */
export function desdePeriodo(): string {
  const v = String(process.env.PROG_CONCERTACION_DESDE_PERIODO ?? '').trim();
  return /^\d{4}-[12]$/.test(v) ? v : CORTE_POR_DEFECTO;
}

/** Fila de configuración compartida con el PTA (una sola fuente). null si no existe o no se puede leer. */
export async function leerInteroperabilidadPta(q: Consultable): Promise<{ habilitada: boolean; desdePeriodo: string } | null> {
  try {
    const f: any[] = await q.query(
      `SELECT valor FROM academic_work_plan."ConfiguracionSistema" WHERE clave = $1`, [CLAVE_INTEROPERABILIDAD]);
    const v = f[0]?.valor;
    if (!v) return null;
    return {
      habilitada: v.habilitada === true,
      desdePeriodo: typeof v.desdePeriodo === 'string' && /^\d{4}-[12]$/.test(v.desdePeriodo) ? v.desdePeriodo : desdePeriodo(),
    };
  } catch { return null; }
}

/** Periodo de corte vigente: la base manda; sin fila, la variable o el valor por defecto. */
export async function corteVigente(q: Consultable): Promise<string> {
  return (await leerInteroperabilidadPta(q))?.desdePeriodo ?? desdePeriodo();
}

/**
 * ¿El periodo (código de plataforma) cae en el corte? Legado, sin código o fuera del catálogo: no.
 *
 * EFDS-2519 — Misma regla de orden que la activación de periodos (EFDS-2346, `periodo-activacion.ts` del
 * PTA): dos semestrales se ordenan por año y semestre; un periodo PERSONALIZADO (p. ej. un interperiodo)
 * por su fecha de inicio frente a la del periodo de corte, ambas del catálogo. Nunca por su nombre: el
 * código de un personalizado no dice cuándo ocurre. Es la MISMA regla del PTA
 * (`academic-work-plan-service/src/pta/interoperabilidad.ts`): si cambia aquí, cambia allá.
 */
export async function periodoEnCorte(q: Consultable, codigo: string | null | undefined): Promise<boolean> {
  const desde = await corteVigente(q);
  const c = String(codigo ?? '').trim();
  if (!c) return false;
  if (/^\d{4}-[12]$/.test(c)) return c >= desde;
  const f: any[] = await q.query(SQL_PERSONALIZADO_EN_CORTE, [c, desde]);
  return f[0]?.enCorte === true;
}

/**
 * $1 = código del periodo personalizado, $2 = código del periodo de corte. Sin fila o sin fechas: no.
 * Si el periodo de corte no está en el catálogo se usa el inicio de su semestre: que falte no saca del
 * corte a todos los interperiodos.
 */
export const SQL_PERSONALIZADO_EN_CORTE = `
  SELECT p.fecha_inicio >= COALESCE(c.fecha_inicio, to_date(replace(replace($2, '-1', '-01'), '-2', '-07'), 'YYYY-MM')) AS "enCorte"
    FROM academic_work_plan.periodo_academico p
    LEFT JOIN academic_work_plan.periodo_academico c ON c.codigo = $2
   WHERE p.codigo = $1 AND p.tipo = 'personalizado'`;

export function firmaSimulada(): boolean {
  return String(process.env.PROG_MOCK_FIRMA_OTP ?? '').trim().toLowerCase() !== 'false';
}

/**
 * Revisiones que debe tener una concertación antes de poder aprobarse.
 *
 * ⚠️ PENDIENTE DEL NEGOCIO: qué aprueban los revisores de investigación y de
 * extensión. El esquema ya admite esos tipos (migración 037); incorporarlos es
 * agregarlos aquí con su permiso, sin cambiar el flujo.
 */
export interface RevisionRequerida {
  tipo: 'academica' | 'investigacion' | 'extension';
  /** Permiso del PTA que habilita la revisión, por nivel. */
  permiso: Record<'pregrado' | 'posgrado', string>;
  /** Igual, para la Docencia de una Dirección Territorial (componente academica_territorial). */
  permisoTerritorial: Record<'pregrado' | 'posgrado', string>;
}

export const REVISIONES_REQUERIDAS: readonly RevisionRequerida[] = [
  {
    tipo: 'academica',
    permiso: { pregrado: 'pta.review.academica.pregrado', posgrado: 'pta.review.academica.posgrado' },
    permisoTerritorial: { pregrado: 'pta.review.academica.territorial.pregrado', posgrado: 'pta.review.academica.territorial.posgrado' },
  },
];

/** Permiso del PTA que habilita aprobar la docencia, por nivel. */
export const PERMISO_APROBAR: Record<'pregrado' | 'posgrado', string> = {
  pregrado: 'pta.approve.academica.pregrado',
  posgrado: 'pta.approve.academica.posgrado',
};

/**
 * Docencia de una Dirección Territorial: en el PTA va al componente
 * academica_territorial, con su permiso por nivel (TERRITORIAL_NIVEL_APPROVE_PERMISSION).
 */
export const PERMISO_APROBAR_TERRITORIAL: Record<'pregrado' | 'posgrado', string> = {
  pregrado: 'pta.approve.academica.territorial.pregrado',
  posgrado: 'pta.approve.academica.territorial.posgrado',
};

export const PTA_REVIEW_ALL = 'pta.review.all';
export const PTA_APPROVE_ALL = 'pta.approve.all';
