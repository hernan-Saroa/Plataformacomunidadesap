import { BadRequestException } from '@nestjs/common';

/**
 * Los dos correos de la 8.3 (lote QA #8, EFDS-1163).
 *
 * La solicitud del RP va al grupo de Presupuesto con los soportes que elija
 * quien la envía (MEJ-021). El aviso de inicio va al publicador y al
 * contratista, solo en la Directa de persona natural, y es otro correo: no se
 * mezcla con el de Presupuesto ni le va en copia (MEJ-022).
 */

/** La clave del evento con que cada correo llega a notifications-service (EFDS-2406). */
export const EVENTO_SOLICITUD_RP = 'contratacion_solicitud_rp';
export const EVENTO_AVISO_INICIO = 'contratacion_aviso_inicio_contrato';

/** Las filas de la traza: con ellas la 8.3 enseña su historial de envíos. */
export const ENTIDAD_CORREO_PRESUPUESTO = 'rp_correo_presupuesto';
export const ENTIDAD_CORREO_PUBLICADOR = 'rp_correo_publicador';

/** Los buzones de Configuración que la 8.3 propone (migración 176). */
export const CLAVE_CORREO_PRESUPUESTO = 'PRESUPUESTO_RP';
export const CLAVE_CORREO_PUBLICADOR = 'PUBLICADOR_CONTRATOS';

/** Cuántos destinatarios admite un campo: es un buzón y alguna copia, no una lista de difusión. */
export const MAX_DESTINATARIOS = 10;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Los correos escritos en un campo abierto, separados por coma, punto y coma
 * o espacios. Sin repetidos y en minúscula; si alguno no es un correo, se dice
 * cuál en vez de mandar a medias.
 */
export function separarCorreos(texto: string | null | undefined, campo: string): string[] {
  const partes = (texto ?? '')
    .split(/[,;\s]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const invalidos = partes.filter((p) => !CORREO.test(p));
  if (invalidos.length) {
    throw new BadRequestException(
      `${campo}: ${invalidos.length === 1 ? `«${invalidos[0]}» no es un correo válido` : `no son correos válidos: ${invalidos.join(', ')}`}`,
    );
  }
  const unicos = [...new Set(partes)];
  if (unicos.length > MAX_DESTINATARIOS) {
    throw new BadRequestException(`${campo}: como mucho ${MAX_DESTINATARIOS} correos`);
  }
  return unicos;
}

export interface DatosDelContrato {
  contrato: string | null;
  objeto: string | null;
  radicado: string | null;
  contratista: string | null;
  valor: number | null;
}

const pesos = (v: number) => `$ ${Math.round(v).toLocaleString('es-CO')}`;

function encabezado(d: DatosDelContrato): string[] {
  const partes: string[] = [];
  if (d.contrato) partes.push(`Contrato: ${d.contrato}${d.radicado ? ` (proceso ${d.radicado})` : ''}.`);
  else if (d.radicado) partes.push(`Proceso: ${d.radicado}.`);
  if (d.contratista) partes.push(`Contratista: ${d.contratista}.`);
  if (d.objeto) partes.push(`Objeto: ${d.objeto}.`);
  return partes;
}

/**
 * El texto que la 8.3 propone para la solicitud del RP. Quien envía lo puede
 * cambiar entero: es su correo.
 */
export function mensajeSugeridoSolicitudRp(d: DatosDelContrato): string {
  return [
    'Cordial saludo.',
    `Solicitamos la expedición del registro presupuestal del contrato${d.contrato ? ` ${d.contrato}` : ''}${
      d.valor != null ? ` por ${pesos(d.valor)}` : ''
    }. Adjuntamos los soportes.`,
    ...encabezado({ ...d, contrato: null }),
  ].join('\n');
}

/** El correo a Presupuesto: el mensaje de quien envía y la lista de lo adjunto o lo que no cupo. */
export function textoSolicitudRp(datos: {
  contrato: string | null;
  mensaje: string;
  adjuntos: string[];
  fuera: string[];
}): { titulo: string; mensaje: string } {
  const titulo = datos.contrato
    ? `Solicitud de registro presupuestal · contrato ${datos.contrato}`
    : 'Solicitud de registro presupuestal';
  const partes = [datos.mensaje.trim()];
  if (datos.adjuntos.length) partes.push(`Adjuntos: ${datos.adjuntos.join(', ')}.`);
  if (datos.fuera.length) {
    partes.push(`No cupieron en el correo y están en el expediente del proceso: ${datos.fuera.join(', ')}.`);
  }
  return { titulo, mensaje: partes.join('\n\n') };
}

/** El aviso al publicador y al contratista: lo que se va a publicar y desde cuándo empieza. */
export function textoAvisoInicio(
  d: DatosDelContrato & { fechaInicio: string; mensaje: string | null },
): { titulo: string; mensaje: string } {
  const titulo = d.contrato
    ? `Inicio del contrato ${d.contrato}`
    : 'Inicio de contrato';
  const partes = [
    `La fecha de inicio prevista del contrato${d.contrato ? ` ${d.contrato}` : ''} es el ${fechaLarga(d.fechaInicio)}.`,
    ...encabezado({ ...d, contrato: null }),
  ];
  if (d.valor != null) partes.push(`Valor: ${pesos(d.valor)}.`);
  if (d.mensaje?.trim()) partes.push(d.mensaje.trim());
  return { titulo, mensaje: partes.join('\n\n') };
}

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** `2026-12-21` → «21 de diciembre de 2026», sin pasar por la zona horaria. */
export function fechaLarga(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return fecha;
  return `${Number(m[3])} de ${MESES[Number(m[2]) - 1]} de ${m[1]}`;
}
