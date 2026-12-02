import { EntityManager } from 'typeorm';

import { SesionComiteContratacion } from '../../entities/comite-contratacion.entity';

/**
 * Los ajustes a los que el Comité sujetó su recomendación, si siguen
 * pendientes (155, AJUSTE-003 de QA).
 *
 * Cuenta solo la última sesión de la primera sumisión (la 3.7): si después
 * hubo otra, lo que vale es lo que dijo esa. Y solo mientras nadie los dio
 * por atendidos. Mientras tanto, los documentos de la 3.1 se pueden sustituir
 * aunque la actividad esté aprobada: el proceso no retrocede por ello.
 *
 * Aparte del servicio del Comité para que el estudio previo pueda preguntarlo
 * sin importar ese módulo entero.
 */
export async function ajustesDelComitePendientes(
  em: EntityManager,
  procesoId: string,
): Promise<SesionComiteContratacion | null> {
  const ultima = await em.getRepository(SesionComiteContratacion).findOne({
    where: { procesoId, sumision: 1 },
    order: { fecha: 'DESC', createdAt: 'DESC' },
  });
  if (!ultima) return null;
  return quedanAjustesPendientes(ultima) ? ultima : null;
}

/** La regla, sin base de datos. */
export function quedanAjustesPendientes(
  sesion: Pick<SesionComiteContratacion, 'decision' | 'ajustesAtendidosAt'>,
): boolean {
  return sesion.decision === 'APROBADO_CON_CONDICIONES' && !sesion.ajustesAtendidosAt;
}
