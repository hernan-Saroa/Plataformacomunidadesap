import { BadRequestException, ForbiddenException } from '@nestjs/common';

export const HISTORICAL_CONVOCATORIA_NAME = 'Docencia Histórico';
export const HISTORICAL_CONVOCATORIA_KEY = 'docencia historico';
const LEGACY_HISTORICAL_CONVOCATORIA_KEY = 'docencia hostorico';

export function convocatoriaName(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new BadRequestException('El nombre de la convocatoria no es válido.');
  }
  const name = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (name.length > 150) throw new BadRequestException('La convocatoria admite hasta 150 caracteres.');
  return name || null;
}

export function convocatoriaKey(value: unknown): string | null {
  const key = convocatoriaName(value)?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() || null;
  return key === LEGACY_HISTORICAL_CONVOCATORIA_KEY ? HISTORICAL_CONVOCATORIA_KEY : key;
}

export function convocatoriaPeriod(value: unknown): string {
  if (typeof value !== 'string' || !/^20\d{2}-[12]$/.test(value)) {
    throw new BadRequestException('Seleccione un período académico para asociar la convocatoria.');
  }
  return value;
}

// Normaliza la lectura de los recibos históricos sin modificar los registros originales.
const storedKey = "b.resumen->>'convocatoriaClave'";
export const CONVOCATORIA_KEY_SQL = `CASE WHEN ${storedKey} = '${LEGACY_HISTORICAL_CONVOCATORIA_KEY}'
  THEN '${HISTORICAL_CONVOCATORIA_KEY}' ELSE ${storedKey} END`;
export const CONVOCATORIA_NAME_SQL = `CASE WHEN ${storedKey} IN ('${LEGACY_HISTORICAL_CONVOCATORIA_KEY}', '${HISTORICAL_CONVOCATORIA_KEY}')
  THEN '${HISTORICAL_CONVOCATORIA_NAME}' ELSE b.resumen->>'convocatoria' END`;

// El recibo inmutable incluye también SIN_CAMBIOS. No inferir pertenencia a
// partir del último perfil ni de las auditorías, que solo registran cambios.
// DISTINCT evita contar dos veces al docente cuando se vuelve a cargar.
export const CONVOCATORIA_MEMBERS_SQL = `SELECT DISTINCT
  ${CONVOCATORIA_KEY_SQL} AS clave,
  ${CONVOCATORIA_NAME_SQL} AS nombre,
  b.resumen->>'convocatoriaPeriodo' AS periodo,
  r->>'docenteId' AS docente_id
  FROM academic_work_plan."RundCargaMasiva" b
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(b.resumen->'trazabilidad'->'registros','[]'::jsonb)) r
  WHERE b.resumen->>'convocatoriaClave' IS NOT NULL
    AND r->>'periodo'=b.resumen->>'convocatoriaPeriodo'
    AND r->>'resultado' IN ('CREADO','ACTUALIZADO','SIN_CAMBIOS')
    AND r->>'docenteId' IS NOT NULL`;

export async function hasHistoricalEnrollment(db: { query(sql: string, params: any[]): Promise<any[]> }, docenteId: string, periodo?: string | null) {
  if (!periodo) return false;
  const [row] = await db.query(`SELECT EXISTS (SELECT 1 FROM (${CONVOCATORIA_MEMBERS_SQL}) cm
    WHERE cm.clave=$1 AND cm.periodo=$2 AND cm.docente_id=$3) AS historico`, [HISTORICAL_CONVOCATORIA_KEY, periodo, docenteId]);
  return row?.historico === true;
}

export async function requireHistoricalEnrollment(db: { query(sql: string, params: any[]): Promise<any[]> }, docenteId: string, periodo?: string | null) {
  if (!await hasHistoricalEnrollment(db, docenteId, periodo)) {
    throw new ForbiddenException(`El perfil no pertenece a ${HISTORICAL_CONVOCATORIA_NAME} en este período.`);
  }
}
