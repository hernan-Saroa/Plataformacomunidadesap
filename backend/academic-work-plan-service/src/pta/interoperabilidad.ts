/**
 * Interoperabilidad PTA ↔ Programación Académica — EFDS-2435.
 *
 * UNA SOLA FUENTE: la fila `interoperabilidad_programacion` de
 * `academic_work_plan."ConfiguracionSistema"`. Los dos servicios leen ESA fila;
 * no hay réplica ni caché que se pueda desalinear.
 *
 *   valor = { habilitada, desdePeriodo, motivo, cambiadoPor, cambiadoEn, origenInicial }
 *
 * · ENCENDIDA: la Docencia Directa llega de Programación Académica (solo lectura).
 * · APAGADA (modo manual): el docente la registra a mano y el PTA no consulta a
 *   Programación Académica.
 *
 * La variable PROG_CONCERTACION_HABILITADA solo SIEMBRA el valor inicial la primera
 * vez (INSERT … ON CONFLICT DO NOTHING). Después manda la base. Sin variable: APAGADA.
 */
export const CLAVE_INTEROPERABILIDAD = 'interoperabilidad_programacion';
export const CORTE_INICIAL_POR_DEFECTO = '2026-1';

export interface Queryable { query(sql: string, params?: any[]): Promise<any> }

export type OrigenConfig = 'base' | 'variable_entorno' | 'por_defecto';

export interface ConfigInteroperabilidad {
  habilitada: boolean;
  desdePeriodo: string;
  origen: OrigenConfig;
  motivo: string | null;
  cambiadoPor: string | null;
  cambiadoEn: string | null;
}

let fuente: Queryable | null = null;

/** El módulo registra la conexión al arrancar. Sin fuente (pruebas unitarias) se usa la variable. */
export function registrarFuenteInteroperabilidad(q: Queryable | null): void { fuente = q; }

export const CORTE_VALIDO = /^\d{4}-[12]$/;

/**
 * ¿El periodo de un PTA (su código) cae en el corte? Sin corte, sin código o fuera del catálogo: no.
 *
 * EFDS-2519 — La regla de orden de la activación de periodos (EFDS-2346, `periodo-activacion.ts`): dos
 * semestrales se ordenan por año y semestre; un periodo PERSONALIZADO (p. ej. un interperiodo) por su
 * fecha de inicio frente a la del periodo de corte, ambas de `periodo_academico`. Nunca por su nombre:
 * antes solo se aceptaba AAAA-1/AAAA-2 y un interperiodo quedaba siempre fuera del corte. Es la MISMA
 * regla de Programación Académica (`academic-schedule-service/src/concertacion/configuracion.ts`).
 */
export async function periodoEnCorte(periodo: unknown, desde: string | null, q: Queryable | null = fuente): Promise<boolean> {
  const p = String(periodo ?? '').trim();
  if (!desde || !p) return false;
  if (CORTE_VALIDO.test(p)) return p >= desde;
  if (!q) return false;
  const filas: any[] = await q.query(
    // Si el periodo de corte no está en el catálogo se usa el inicio de su semestre (misma regla en Programación).
    `SELECT p.fecha_inicio >= COALESCE(c.fecha_inicio, to_date(replace(replace($2, '-1', '-01'), '-2', '-07'), 'YYYY-MM')) AS "enCorte"
       FROM academic_work_plan.periodo_academico p
       LEFT JOIN academic_work_plan.periodo_academico c ON c.codigo = $2
      WHERE p.codigo = $1 AND p.tipo = 'personalizado'`, [p, desde]);
  return filas[0]?.enCorte === true;
}

/**
 * ¿Es un código de periodo que el PTA reconoce? AAAA-1/AAAA-2 se aceptan como siempre (sin consultar);
 * cualquier otro código solo si es un periodo PERSONALIZADO del catálogo (p. ej. un interperiodo).
 * Misma fuente que `periodoEnCorte`, para que ambos servicios lean igual un periodo.
 */
export async function periodoReconocido(periodo: unknown, q: Queryable | null = fuente): Promise<boolean> {
  const p = String(periodo ?? '').trim();
  if (CORTE_VALIDO.test(p)) return true;
  if (!p || !q) return false;
  const filas: any[] = await q.query(
    `SELECT 1 FROM academic_work_plan.periodo_academico WHERE codigo = $1 AND tipo = 'personalizado'`, [p]);
  return filas.length > 0;
}

function booleanoDeVariable(): { valor: boolean; definida: boolean } {
  const v = String(process.env.PROG_CONCERTACION_HABILITADA ?? '').trim().toLowerCase();
  return { valor: v === 'true', definida: v !== '' };
}

export function corteInicial(): string {
  const v = String(process.env.PROG_CONCERTACION_DESDE_PERIODO ?? '').trim();
  return CORTE_VALIDO.test(v) ? v : CORTE_INICIAL_POR_DEFECTO;
}

/** Lo que valdría sin fila en la base: la variable (apagada si no está definida). */
export function configDeVariable(): ConfigInteroperabilidad {
  const { valor, definida } = booleanoDeVariable();
  return {
    habilitada: valor, desdePeriodo: corteInicial(),
    origen: definida ? 'variable_entorno' : 'por_defecto',
    motivo: null, cambiadoPor: null, cambiadoEn: null,
  };
}

function deFila(v: any): ConfigInteroperabilidad {
  const corte = typeof v?.desdePeriodo === 'string' && CORTE_VALIDO.test(v.desdePeriodo) ? v.desdePeriodo : corteInicial();
  return {
    habilitada: v?.habilitada === true, desdePeriodo: corte, origen: 'base',
    motivo: typeof v?.motivo === 'string' ? v.motivo : null,
    cambiadoPor: typeof v?.cambiadoPor === 'string' ? v.cambiadoPor : null,
    cambiadoEn: typeof v?.cambiadoEn === 'string' ? v.cambiadoEn : null,
  };
}

/** Lee la configuración efectiva. Sin lectura posible a la base: la variable (apagada por defecto). */
export async function leerInteroperabilidad(q: Queryable | null = fuente): Promise<ConfigInteroperabilidad> {
  if (!q) return configDeVariable();
  const filas: any[] = await q.query(
    `SELECT valor FROM academic_work_plan."ConfiguracionSistema" WHERE clave = $1`, [CLAVE_INTEROPERABILIDAD]);
  return filas.length ? deFila(filas[0].valor) : configDeVariable();
}

/** ¿Está encendida la integración? Se lee de la base en cada llamada (una fila por clave primaria). */
export async function habilitadaLocal(): Promise<boolean> {
  return (await leerInteroperabilidad()).habilitada;
}

/**
 * Siembra el valor inicial si no hay fila. Seguro con varias réplicas arrancando a la vez.
 * Devuelve la configuración efectiva y si la sembró esta réplica.
 */
export async function sembrarInteroperabilidad(q: Queryable): Promise<{ config: ConfigInteroperabilidad; sembrada: boolean; difiereDeVariable: boolean }> {
  const inicial = configDeVariable();
  const valor = {
    habilitada: inicial.habilitada, desdePeriodo: inicial.desdePeriodo,
    motivo: 'Valor inicial sembrado al arrancar desde PROG_CONCERTACION_HABILITADA', cambiadoPor: null,
    cambiadoEn: new Date().toISOString(), origenInicial: inicial.origen,
  };
  // Sin ON CONFLICT: algunos ambientes restaurados no tienen la llave primaria (la migración 691 la repone).
  // Con ella, la réplica que llega segunda choca (23505) y se ignora: nadie pisa lo ya guardado.
  let r: any[] = [];
  try {
    r = await q.query(
      `INSERT INTO academic_work_plan.\"ConfiguracionSistema\" (clave, valor, "updatedAt")
       SELECT $1, $2::jsonb, NOW() WHERE NOT EXISTS (SELECT 1 FROM academic_work_plan.\"ConfiguracionSistema\" WHERE clave = $1) RETURNING clave`,
      [CLAVE_INTEROPERABILIDAD, JSON.stringify(valor)]);
  } catch (e: any) {
    if (e?.code !== '23505' && e?.driverError?.code !== '23505') throw e;
  }
  if (r.length > 0) {
    // Dos réplicas arrancando a la vez en una base sin la llave única (ver 691) pueden dejar la fila doble:
    // se conserva una sola (la más antigua físicamente), la misma para todas.
    await q.query(
      `DELETE FROM academic_work_plan."ConfiguracionSistema" WHERE clave = $1
          AND ctid <> (SELECT MIN(ctid) FROM academic_work_plan."ConfiguracionSistema" WHERE clave = $1)`, [CLAVE_INTEROPERABILIDAD]);
  }
  const config = await leerInteroperabilidad(q);
  const sembrada = r.length > 0;
  return { config, sembrada, difiereDeVariable: !sembrada && inicial.origen !== 'por_defecto' && inicial.habilitada !== config.habilitada };
}
