import { ConflictException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

import type { EjecutorSql } from '../horarios/choque.js';

/**
 * EFDS-2515 — UNA operación, UNA conexión.
 *
 * Con una transacción abierta, pedir otra conexión del mismo pool puede colgar el servicio: si todas
 * las conexiones están tomadas por transacciones que esperan una más, ninguna avanza. Lo que se hace
 * dentro de una transacción va por SU conexión. Con esto un servicio que trabaja con un `DataSource`
 * queda ligado a ella: consultas y transacciones anidadas usan la misma (si algo falla, se revierte todo).
 */
export function dataSourceDe(q: EjecutorSql): DataSource {
  const ds = {
    manager: q,
    query: (sql: string, params?: unknown[]) => q.query(sql, params as any[]),
    transaction: (a: unknown, b?: unknown) => (typeof a === 'function' ? (a as any)(q) : (b as any)(q)),
  };
  return ds as unknown as DataSource;
}

/** Cuánto se espera, como máximo, un turno que otra operación tiene tomado. */
const ESPERA_TURNO = '15s';

/**
 * Turnos de recursos: llaves `pg_advisory_xact_lock` que se sueltan solas al terminar la transacción
 * (también al revertir o si se cae la conexión). Se toman en UNA sentencia y SIEMPRE en el mismo orden
 * —el del valor que bloquea PostgreSQL, no el de la lista—: dos operaciones que comparten recursos no se
 * bloquean entre sí. Si no se consigue el turno en 15 s, o PostgreSQL corta un bloqueo mutuo, responde
 * 409 con `mensaje` en vez de colgar la conexión.
 */
export async function tomarTurnos(q: EjecutorSql, llaves: readonly string[], mensaje: string): Promise<void> {
  const unicas = [...new Set(llaves)];
  if (!unicas.length) return;
  await q.query(`SET LOCAL lock_timeout = '${ESPERA_TURNO}'`);
  try {
    await q.query(
      `SELECT pg_advisory_xact_lock(s.llave)
         FROM (SELECT DISTINCT hashtext(x)::bigint AS llave FROM unnest($1::text[]) AS x ORDER BY 1 OFFSET 0) s`,
      [unicas]);
  } catch (e: any) {
    // 55P03: se agotó la espera. 40P01: PostgreSQL cortó un bloqueo mutuo (p. ej. con una carga masiva).
    const codigo = e?.code ?? e?.driverError?.code;
    if (codigo === '55P03' || codigo === '40P01') throw new ConflictException(mensaje);
    throw e;
  }
  await q.query('SET LOCAL lock_timeout TO DEFAULT');
}

/**
 * Turno por docente (RN-04): quien lo toma calcula el acumulado con lo ya confirmado, así dos
 * operaciones simultáneas no pasan el tope entre las dos. Es la llave `tope-docente:<id_person>`, que
 * comparten la asignación y el Portal Docente.
 */
export function tomarTurnoDeDocentes(q: EjecutorSql, idsDocente: readonly string[], idGrupo?: string): Promise<void> {
  // Con `idGrupo` también el turno del grupo (QA-01): mientras se asigna un docente nadie le cambia al grupo
  // las fechas ni las franjas con las que se está validando.
  return tomarTurnos(q, [...llavesDeDocentes(idsDocente), ...(idGrupo ? [llaveDeGrupo(idGrupo)] : [])],
    'Otra operación está asignando a este docente. Intente de nuevo en un momento.');
}

/** Llaves de los turnos. Una operación que necesita varias las toma juntas, en UNA llamada a `tomarTurnos`. */
export const llavesDeDocentes = (ids: readonly string[]) => ids.map((id) => `tope-docente:${id}`);
export const llaveDeGrupo = (idGrupo: string) => `franjas-grupo:${idGrupo}`;
export const llaveDeAula = (aulaCodigo: string, dia: string) => `aula:${aulaCodigo}:${dia}`;

/**
 * EFDS-2520 — Turno para escribir franjas: el del GRUPO (su horario no se cruza consigo mismo) y el
 * de cada AULA en cada DÍA que se va a ocupar. Quien lo tiene valida el cruce y escribe en la misma
 * transacción, así dos operaciones simultáneas no reservan la misma aula a la misma hora. Un aula en
 * otro día, u otra aula, no espera.
 */
export function tomarTurnoDeFranjas(
  q: EjecutorSql, idGrupo: string, aulaCodigo: string | null | undefined, dias: readonly string[],
  idsDocente: readonly string[] = [],
): Promise<void> {
  const llaves = [llaveDeGrupo(idGrupo), ...(aulaCodigo ? dias.map((d) => llaveDeAula(aulaCodigo, d)) : []), ...llavesDeDocentes(idsDocente)];
  return tomarTurnos(q, llaves, 'Otra operación está programando esta aula o este grupo. Intente de nuevo en un momento.');
}
