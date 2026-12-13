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
export function tomarTurnoDeDocentes(q: EjecutorSql, idsDocente: readonly string[]): Promise<void> {
  return tomarTurnos(q, idsDocente.map((id) => `tope-docente:${id}`),
    'Otra operación está asignando a este docente. Intente de nuevo en un momento.');
}

/**
 * EFDS-2520 — Turno para escribir franjas: el del GRUPO (su horario no se cruza consigo mismo) y el
 * de cada AULA en cada DÍA que se va a ocupar. Quien lo tiene valida el cruce y escribe en la misma
 * transacción, así dos operaciones simultáneas no reservan la misma aula a la misma hora. Un aula en
 * otro día, u otra aula, no espera.
 */
export function tomarTurnoDeFranjas(
  q: EjecutorSql, idGrupo: string, aulaCodigo: string | null | undefined, dias: readonly string[],
): Promise<void> {
  const llaves = [`franjas-grupo:${idGrupo}`, ...(aulaCodigo ? dias.map((d) => `aula:${aulaCodigo}:${d}`) : [])];
  return tomarTurnos(q, llaves, 'Otra operación está programando esta aula o este grupo. Intente de nuevo en un momento.');
}
