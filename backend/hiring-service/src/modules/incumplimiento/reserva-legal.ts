import { EntityManager } from 'typeorm';

import { AlcanceService } from '../../auth/alcance.service';

/**
 * La reserva legal fuera del módulo de incumplimiento (EFDS-1182, RF-INC-03).
 *
 * Los documentos del caso —el soporte del reporte, las citaciones, las actas y
 * las resoluciones— se guardan en el expediente del proceso como los demás,
 * anclados a la 9.2. Quien consulta el expediente no tiene por eso permiso
 * sobre el trámite sancionatorio, así que todo lo que liste o entregue
 * documentos del proceso pasa por aquí.
 *
 * Qué está reservado se pregunta a las tablas del trámite y no al nombre ni al
 * numeral del documento: el nombre lo puede escribir cualquiera.
 */

type Acceso = { roles?: string[] } | undefined;

/** Lo que el trámite escribe en la trazabilidad, también reservado. */
export const ENTIDADES_RESERVADAS: readonly string[] = ['caso_incumplimiento', 'tramite_sancionatorio'];

/** El numeral al que el trámite ancla sus documentos. */
export const NUMERAL_DE_LO_RESERVADO = '9.2';

/** Los documentos de los casos, con el proceso al que pertenecen. */
const DOCUMENTOS_RESERVADOS = `
  SELECT ci.documento_id AS id, ci.contrato_id FROM hiring.casos_incumplimiento ci
  UNION ALL
  SELECT au.citacion_documento_id, ci.contrato_id
    FROM hiring.audiencias_sancionatorias au JOIN hiring.casos_incumplimiento ci ON ci.id = au.caso_id
  UNION ALL
  SELECT au.acta_documento_id, ci.contrato_id
    FROM hiring.audiencias_sancionatorias au JOIN hiring.casos_incumplimiento ci ON ci.id = au.caso_id
  UNION ALL
  SELECT re.documento_id, ci.contrato_id
    FROM hiring.resoluciones_sancionatorias re JOIN hiring.casos_incumplimiento ci ON ci.id = re.caso_id`;

/** Si puede consultar lo reservado: el permiso expreso en alguno de los dos trámites. */
export async function puedeVerLoReservado(alcance: AlcanceService, acceso: Acceso): Promise<boolean> {
  return (await alcance.puedeEn(acceso, 'ver', 'INC.1')) || (await alcance.puedeEn(acceso, 'ver', 'INC.2'));
}

/** Los ids de los documentos reservados de un proceso. */
export async function documentosReservados(em: EntityManager, procesoId: string): Promise<Set<string>> {
  const filas: { id: string }[] = await em.query(
    `SELECT DISTINCT r.id FROM (${DOCUMENTOS_RESERVADOS}) r
       JOIN hiring.contratos c ON c.id = r.contrato_id
      WHERE c.proceso_id = $1 AND r.id IS NOT NULL`,
    [procesoId],
  );
  return new Set(filas.map((f) => f.id));
}

/** Los documentos del proceso que quien pregunta puede conocer. */
export async function sinLoReservado<T extends { id: string }>(
  em: EntityManager,
  alcance: AlcanceService,
  procesoId: string,
  acceso: Acceso,
  documentos: T[],
): Promise<T[]> {
  if (!documentos.length || (await puedeVerLoReservado(alcance, acceso))) return documentos;
  const reservados = await documentosReservados(em, procesoId);
  return reservados.size ? documentos.filter((d) => !reservados.has(d.id)) : documentos;
}

/** Si el archivo guardado en disco con ese nombre es de un caso. */
export async function esArchivoReservado(
  em: { query: (sql: string, parametros: unknown[]) => Promise<unknown[]> },
  enDisco: string,
): Promise<boolean> {
  const filas = await em.query(
    `SELECT 1 AS reservado FROM (${DOCUMENTOS_RESERVADOS}) r
       JOIN hiring.documentos d ON d.id = r.id
      WHERE d.archivo_url LIKE $1 LIMIT 1`,
    [`%/${enDisco}`],
  );
  return filas.length > 0;
}
