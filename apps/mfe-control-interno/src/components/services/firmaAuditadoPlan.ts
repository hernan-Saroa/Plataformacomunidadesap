/**
 * Firma del auditado en el plan de mejoramiento (EFDS-1638).
 * La usan el detalle del plan (OCI), el portal del auditado y el PDF.
 */
export interface FirmaAuditadoPlan {
  nombre: string;
  cargo?: string | null;
  correo: string;
  fechaFirma: string;
  metodo: string;
  codigoVerificacion: string;
  huella: string;
}

export interface DatosFormalizacion {
  aprobadoPor?: string;
  fechaAprobacion?: string;
  firmaAuditado?: FirmaAuditadoPlan | null;
  pendienteFirmaAuditado?: boolean;
  responsableArea?: string;
}

/** Fecha y hora de Colombia, p. ej. 16/12/2026, 10:30 a. m. */
export function fechaHoraFirma(fecha: string): string {
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Una fecha sin hora (AAAA-MM-DD) se muestra tal cual, sin correrla por zona horaria. */
function soloFecha(fecha?: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha || '');
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : '';
}

/** Filas del bloque «Formalización del plan». Vacío si la OCI aún no lo aprueba. */
export function filasFormalizacion(plan: DatosFormalizacion): string[][] {
  const { firmaAuditado: firma } = plan;
  if (!firma && !plan.pendienteFirmaAuditado) return [];

  const aprobacion = [plan.aprobadoPor, soloFecha(plan.fechaAprobacion)].filter(Boolean).join(' · ');
  const filas = [['Aprobado por la OCI', aprobacion || 'Aprobado']];

  if (!firma) {
    const quien = plan.responsableArea ? ` (${plan.responsableArea})` : '';
    return [...filas, ['Firma del auditado', `Pendiente de firma${quien}`]];
  }
  return [
    ...filas,
    ['Firmado por el auditado', [firma.nombre, firma.cargo].filter(Boolean).join(' · ')],
    ['Correo', firma.correo],
    ['Fecha y hora de la firma', `${fechaHoraFirma(firma.fechaFirma)} (hora de Colombia)`],
    ['Método', 'Firma electrónica con código enviado al correo'],
    ['Código de verificación', firma.codigoVerificacion],
    ['Huella del contenido', firma.huella],
  ];
}
