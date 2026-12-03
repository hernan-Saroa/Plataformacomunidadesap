import { ConflictException } from '@nestjs/common';

import { Oferente } from '../../entities/oferente.entity';
import { RecepcionOfertas } from '../../entities/recepcion-ofertas.entity';
import { recepcionDeOfertas } from './al-reabrir';
import { ReaperturaService } from './reapertura.service';

/** BUG-008 de QA (03/12): reabrir la 6.1 dejaba la recepción cerrada y el panel bloqueado. */
describe('reabrir la 6.1 · recepción de ofertas', () => {
  const cerradaAt = new Date('2026-11-27T16:15:00.000Z');

  const montar = (recepcion: any, oferentes: number) => {
    const em = {
      getRepository: (entidad: any) =>
        entidad === RecepcionOfertas
          ? { findOne: jest.fn(async () => recepcion) }
          : entidad === Oferente
            ? { count: jest.fn(async () => oferentes) }
            : null,
      save: jest.fn(async (_: any, x: any) => x),
    };
    return em as any;
  };

  it('vuelve a abrir la recepción y guarda cómo estaba', async () => {
    const recepcion = { id: 'r-1', estado: 'CERRADA', cerradaAt, cerradaPor: 'simon@esap.edu.co' };
    const previo = await recepcionDeOfertas.reabrir(montar(recepcion, 0), 'p-1');

    expect(recepcion).toMatchObject({ estado: 'ABIERTA', cerradaAt: null, cerradaPor: null });
    expect(previo).toEqual({ cerradaAt: cerradaAt.toISOString(), cerradaPor: 'simon@esap.edu.co', oferentes: 0 });
  });

  it('si la recepción no estaba cerrada no toca nada', async () => {
    const recepcion = { id: 'r-1', estado: 'ABIERTA', cerradaAt: null, cerradaPor: null };
    expect(await recepcionDeOfertas.reabrir(montar(recepcion, 0), 'p-1')).toBeNull();
    expect(await recepcionDeOfertas.reabrir(montar(null, 0), 'p-1')).toBeNull();
  });

  it('deshacer la vuelve a cerrar con su fecha y quien la cerró', async () => {
    const recepcion = { id: 'r-1', estado: 'ABIERTA', cerradaAt: null, cerradaPor: null };
    await recepcionDeOfertas.deshacer(montar(recepcion, 2), 'p-1', {
      cerradaAt: cerradaAt.toISOString(),
      cerradaPor: 'simon@esap.edu.co',
      oferentes: 2,
    });
    expect(recepcion).toMatchObject({ estado: 'CERRADA', cerradaAt, cerradaPor: 'simon@esap.edu.co' });
  });

  it('no deshace si la lista de ofertas cambió desde que se reabrió', async () => {
    const recepcion = { id: 'r-1', estado: 'ABIERTA', cerradaAt: null, cerradaPor: null };
    await expect(
      recepcionDeOfertas.deshacer(montar(recepcion, 1), 'p-1', { cerradaAt: null, cerradaPor: null, oferentes: 0 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(recepcion.estado).toBe('ABIERTA');
  });

  it('el servicio abre la recepción al reabrir la 6.1 y lo deja anotado', async () => {
    const actividad: any = { id: 'a-61', numeral: '6.1', estado: 'APROBADO', version: 1, datos: {} };
    const recepcion = { id: 'r-1', estado: 'CERRADA', cerradaAt, cerradaPor: 'simon@esap.edu.co' };
    const em: any = {
      getRepository: (entidad: any) => {
        if (entidad === RecepcionOfertas) return { findOne: async () => recepcion };
        if (entidad === Oferente) return { count: async () => 0 };
        return {
          findOne: async ({ where }: any) => (entidad.name === 'Proceso' ? { id: 'p-1', estado: 'EN_CURSO' } : where.numeral === '6.1' ? actividad : null),
        };
      },
      create: (_: any, d: any) => d,
      save: async (a: any, b?: any) => b ?? a,
    };
    const s = new ReaperturaService({ transaction: async (fn: any) => fn(em) } as never, { cancelarRonda: async () => undefined } as never);

    await s.reabrir('p-1', ['6.1'], 'Faltó subir las ofertas', { userName: 'super', userId: 'u', roles: [] } as never);

    expect(recepcion.estado).toBe('ABIERTA');
    expect(actividad.estado).toBe('DEVUELTO');
    expect(actividad.datos.reapertura.estadoPrevio).toEqual(expect.objectContaining({ oferentes: 0 }));

    await s.deshacer('p-1', '6.1', { userName: 'super', userId: 'u', roles: [] } as never);
    expect(recepcion.estado).toBe('CERRADA');
    expect(actividad.estado).toBe('APROBADO');
  });
});
