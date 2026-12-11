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

/** Cuánto se espera, como máximo, el turno de un docente que otra operación está asignando. */
const ESPERA_TURNO = '15s';

/**
 * Turno por docente (RN-04): quien lo toma calcula el acumulado con lo ya confirmado, así dos
 * operaciones simultáneas no pasan el tope entre las dos. Es la llave `tope-docente:<id_person>`, que
 * comparten la asignación y el Portal Docente, y se suelta sola al terminar la transacción (también
 * al revertir o si se cae la conexión).
 *
 * Con varios docentes las llaves se toman SIEMPRE en el mismo orden, el del valor que bloquea
 * PostgreSQL (no el del id): dos operaciones con docentes compartidos no se bloquean entre sí.
 */
export async function tomarTurnoDeDocentes(q: EjecutorSql, idsDocente: readonly string[]): Promise<void> {
  const llaves = [...new Set(idsDocente.map((id) => `tope-docente:${id}`))];
  await q.query(`SET LOCAL lock_timeout = '${ESPERA_TURNO}'`);
  try {
    await q.query(
      `SELECT pg_advisory_xact_lock(s.llave)
         FROM (SELECT DISTINCT hashtext(x)::bigint AS llave FROM unnest($1::text[]) AS x ORDER BY 1 OFFSET 0) s`,
      [llaves]);
  } catch (e: any) {
    // 55P03: se agotó la espera. 40P01: PostgreSQL cortó un bloqueo mutuo (p. ej. con una carga masiva).
    const codigo = e?.code ?? e?.driverError?.code;
    if (codigo === '55P03' || codigo === '40P01') {
      throw new ConflictException('Otra operación está asignando a este docente. Intente de nuevo en un momento.');
    }
    throw e;
  }
  await q.query('SET LOCAL lock_timeout TO DEFAULT');
}
