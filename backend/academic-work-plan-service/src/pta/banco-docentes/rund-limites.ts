/**
 * Límites de la carga documental del RUND. Un expediente real trae decenas de archivos por carpeta (por ejemplo,
 * más de 70 en productividad académica) y algunos PDF escaneados superan los 10 MB.
 * El frontend repite estos valores en `apps/mfe-pta/src/utils/rundEvidenceRules.ts`: si se cambian aquí, cámbielos allá.
 */
/** Máximo de archivos vigentes por punto de control (soporte). */
export const RUND_MAX_EVIDENCES_PER_TYPE = 200;
/** Tamaño máximo por archivo RUND. */
export const RUND_MAX_ARCHIVO_MB = 25;
export const RUND_MAX_ARCHIVO_BYTES = RUND_MAX_ARCHIVO_MB * 1024 * 1024;
// Busboy marks a file as truncated at equality. The business limit is inclusive.
export const RUND_MULTIPART_FILE_SIZE = RUND_MAX_ARCHIVO_BYTES + 1;

export function rundDocumentMaxBytes(categoryMax?: number | string) {
  return Math.min(RUND_MAX_ARCHIVO_BYTES,
    Number(categoryMax || RUND_MAX_ARCHIVO_BYTES),
    Number(process.env.RUND_DOCUMENT_MAX_SIZE_BYTES || RUND_MAX_ARCHIVO_BYTES));
}
