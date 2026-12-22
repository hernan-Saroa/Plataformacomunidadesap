import { createHash } from 'crypto';
import { extname } from 'path';
import {
  ArgumentsHost, BadRequestException, Catch, ConflictException, ExceptionFilter, NotFoundException, PayloadTooLargeException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { normalizeRundUpload } from './banco-docentes/rund-text-encoding';

/**
 * Reactivar un periodo CERRADO — EFDS-2370.
 *
 * Es una acción aparte de crear, editar, planear, activar o cerrar. Lo único que hace es
 * devolver el periodo de «cerrado» a «planeación» y dejar constancia: justificación,
 * soporte en PDF, quién, cuándo y los dos estados. A propósito NO:
 *   · lo vuelve el periodo activo (eso sigue siendo «Activar», con su vista de impacto);
 *   · cierra ni mueve otro periodo, ni el principal ni el extraordinario;
 *   · termina, restaura o abre ningún PTA ni concertación;
 *   · reabre la programación si se cerró aparte (EFDS-1941).
 *
 * El cambio de estado y su registro van en una sola transacción, con el periodo
 * bloqueado: si falla el soporte o el registro no se reactiva, y de dos solicitudes
 * simultáneas solo entra una.
 */
export const ESTADO_TRAS_REACTIVAR = 'planeacion';
export const JUSTIFICACION_MIN = 10;
export const JUSTIFICACION_MAX = 2000;
export const SOPORTE_MAX_BYTES = 10 * 1024 * 1024;
const TABLA = 'academic_work_plan.periodo_reactivacion';

export interface Reactivacion {
  id: string;
  idPeriodo: string | null;
  codigo: string;
  estadoAnterior: string;
  estadoResultante: string;
  justificacion: string;
  soporteNombre: string;
  soporteBytes: number;
  usuarioId: string;
  usuarioNombre: string | null;
  creadoEn: Date;
}

/** Sin el contenido del soporte: ese solo sale por su descarga, que exige permiso. */
const COLUMNAS = `id, id_periodo_academico AS "idPeriodo", codigo_periodo AS codigo, estado_anterior AS "estadoAnterior",
  estado_resultante AS "estadoResultante", justificacion, soporte_nombre AS "soporteNombre",
  octet_length(soporte_contenido) AS "soporteBytes", usuario_id AS "usuarioId", usuario_nombre AS "usuarioNombre", creado_en AS "creadoEn"`;

const SOPORTE_GRANDE = `El soporte supera el tamaño máximo de ${SOPORTE_MAX_BYTES / 1024 / 1024} MB.`;

/** El corte de Multer por tamaño llega en inglés («File too large»): se dice como lo dice esta pantalla. */
@Catch(PayloadTooLargeException)
export class SoporteDemasiadoGrandeFilter implements ExceptionFilter {
  catch(_: PayloadTooLargeException, host: ArgumentsHost) {
    host.switchToHttp().getResponse().status(413).json({ statusCode: 413, error: 'Payload Too Large', message: SOPORTE_GRANDE });
  }
}

export function validarJustificacion(valor: unknown): string {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (texto.length < JUSTIFICACION_MIN) {
    throw new BadRequestException(`Escriba la justificación de la reactivación (mínimo ${JUSTIFICACION_MIN} caracteres).`);
  }
  if (texto.length > JUSTIFICACION_MAX) {
    throw new BadRequestException(`La justificación admite hasta ${JUSTIFICACION_MAX} caracteres.`);
  }
  return texto;
}

export function validarSoporte(archivo?: Express.Multer.File): { nombre: string; contenido: Buffer } {
  if (!archivo?.buffer?.length) throw new BadRequestException('Adjunte el soporte de la reactivación en PDF.');
  normalizeRundUpload(archivo);
  const esPdf = extname(archivo.originalname).toLowerCase() === '.pdf'
    && archivo.mimetype === 'application/pdf'
    && archivo.buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  if (!esPdf) throw new BadRequestException('Archivo no permitido: el soporte debe ser un PDF válido.');
  if (archivo.buffer.length > SOPORTE_MAX_BYTES) throw new BadRequestException(SOPORTE_GRANDE);
  return { nombre: archivo.originalname.slice(-255), contenido: archivo.buffer };
}

export async function reactivarPeriodo(
  manager: EntityManager,
  datos: { id: string; idUser: string; justificacion: string; soporte: { nombre: string; contenido: Buffer } },
): Promise<Reactivacion> {
  return manager.transaction(async (m) => {
    const [periodo] = await m.query(
      `SELECT codigo, estado FROM academic_work_plan.periodo_academico WHERE id = $1::bigint FOR UPDATE`, [datos.id]);
    if (!periodo) throw new NotFoundException('Periodo académico no encontrado.');
    if (periodo.estado !== 'cerrado') {
      throw new ConflictException(`El periodo ${periodo.codigo} no está cerrado: no hay nada que reactivar.`);
    }
    const [usuario] = await m.query(
      `SELECT COALESCE(p.nom_largo, u.username) AS nombre
         FROM auth."user" u LEFT JOIN auth.personas p ON p.id_person = u.id_person WHERE u.id_user::text = $1`, [datos.idUser]);
    const [fila] = await m.query(
      `INSERT INTO ${TABLA} (id_periodo_academico, codigo_periodo, estado_anterior, estado_resultante, justificacion,
                             soporte_nombre, soporte_mime, soporte_sha256, soporte_contenido, usuario_id, usuario_nombre)
       VALUES ($1::bigint, $2, $3, $4, $5, $6, 'application/pdf', $7, $8, $9, $10) RETURNING ${COLUMNAS}`,
      [datos.id, periodo.codigo, periodo.estado, ESTADO_TRAS_REACTIVAR, datos.justificacion, datos.soporte.nombre,
        createHash('sha256').update(datos.soporte.contenido).digest('hex'), datos.soporte.contenido,
        datos.idUser, usuario?.nombre?.slice(0, 300) ?? null]);
    await m.query(
      `UPDATE academic_work_plan.periodo_academico SET estado = $2, updated_at = now() WHERE id = $1::bigint`,
      [datos.id, ESTADO_TRAS_REACTIVAR]);
    return fila;
  });
}

/** Historial, de la más reciente a la más antigua; de un periodo o de todos. */
export const listarReactivaciones = (m: EntityManager, idPeriodo?: string): Promise<Reactivacion[]> =>
  m.query(`SELECT ${COLUMNAS} FROM ${TABLA} WHERE $1::bigint IS NULL OR id_periodo_academico = $1::bigint
            ORDER BY creado_en DESC, id`, [idPeriodo ?? null]);

export async function soporteDeReactivacion(m: EntityManager, id: string): Promise<{ nombre: string; contenido: Buffer }> {
  const [fila] = await m.query(`SELECT soporte_nombre AS nombre, soporte_contenido AS contenido FROM ${TABLA} WHERE id = $1::uuid`, [id]);
  if (!fila) throw new NotFoundException('Soporte no encontrado.');
  return fila;
}
