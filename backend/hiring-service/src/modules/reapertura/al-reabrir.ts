import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { Oferente } from '../../entities/oferente.entity';
import { RecepcionOfertas } from '../../entities/recepcion-ofertas.entity';

/**
 * Lo que una actividad guarda fuera de `proceso_actividades` y que hay que
 * abrir con ella.
 *
 * Reabrir devolvía la actividad a DEVUELTO, pero hay paneles que no se cierran
 * por el estado de la actividad sino por el suyo propio: la 6.1 deja de
 * admitir ofertas porque la recepción quedó CERRADA, y eso nadie lo
 * reabría. El proceso volvía a la etapa y la pantalla seguía bloqueada
 * (BUG-008 de QA, 03/12).
 *
 * `reabrir` devuelve lo que hace falta para deshacerlo, que se guarda con la
 * reapertura; `deshacer` lo restituye.
 */
export interface AlReabrir {
  reabrir(em: EntityManager, procesoId: string): Promise<Record<string, unknown> | null>;
  deshacer(em: EntityManager, procesoId: string, previo: Record<string, unknown>): Promise<void>;
}

/**
 * 6.1 · La recepción de ofertas vuelve a ABIERTA, con las ofertas que tenía.
 *
 * Así se pueden transcribir las que llegaron en término y no se registraron
 * —la radicación sigue validándose contra el vencimiento—, y si hace falta,
 * mover el cierre con una adenda de cronograma, que solo actúa sobre una
 * recepción abierta. Volver a cerrar publica la lista otra vez y aprueba la 6.1.
 */
export const recepcionDeOfertas: AlReabrir = {
  async reabrir(em, procesoId) {
    const recepcion = await em
      .getRepository(RecepcionOfertas)
      .findOne({ where: { procesoId }, lock: { mode: 'pessimistic_write' } });
    if (!recepcion || recepcion.estado !== 'CERRADA') return null;

    const oferentes = await em.getRepository(Oferente).count({ where: { recepcionId: recepcion.id } });
    const previo = {
      cerradaAt: recepcion.cerradaAt ? recepcion.cerradaAt.toISOString() : null,
      cerradaPor: recepcion.cerradaPor,
      oferentes,
    };
    recepcion.estado = 'ABIERTA';
    recepcion.cerradaAt = null;
    recepcion.cerradaPor = null;
    await em.save(RecepcionOfertas, recepcion);
    return previo;
  },

  async deshacer(em, procesoId, previo) {
    const recepcion = await em
      .getRepository(RecepcionOfertas)
      .findOne({ where: { procesoId }, lock: { mode: 'pessimistic_write' } });
    if (!recepcion || recepcion.estado === 'CERRADA') return;

    // Si entre tanto se registró o retiró una oferta, volver a la lista
    // cerrada de antes la publicaría con algo que ya no es cierto.
    const oferentes = await em.getRepository(Oferente).count({ where: { recepcionId: recepcion.id } });
    if (oferentes !== previo.oferentes) {
      throw new ConflictException(
        'Desde que se reabrió cambió la lista de ofertas: ya no se puede deshacer. Cierra la recepción de nuevo en la 6.1',
      );
    }
    recepcion.estado = 'CERRADA';
    recepcion.cerradaAt = typeof previo.cerradaAt === 'string' ? new Date(previo.cerradaAt) : new Date();
    recepcion.cerradaPor = (previo.cerradaPor as string | null) ?? null;
    await em.save(RecepcionOfertas, recepcion);
  },
};

/** Las actividades con estado propio que se abre al reabrirlas. */
export const AL_REABRIR: Record<string, AlReabrir> = {
  '6.1': recepcionDeOfertas,
};
