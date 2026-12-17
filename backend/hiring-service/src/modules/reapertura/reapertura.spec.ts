import { BadRequestException, ConflictException } from '@nestjs/common';

import { avisoAlReabrir, motivoParaNoReabrir, ReaperturaService } from './reapertura.service';

/**
 * Reabrir actividades ya cerradas (153).
 *
 * La regla es estrecha a propósito: solo lo aprobado de un proceso vivo, con
 * motivo, todo o nada; y deshacer solo lo que sigue devuelto por esta vía.
 */
describe('ReaperturaService', () => {
  const acceso = { userName: 'directora@esap.edu.co', userId: 'u-1', roles: [] } as never;

  const montar = (opciones: {
    proceso?: any;
    actividades?: Record<string, any>;
    recepcion?: any;
    ofertasNuevas?: number;
  }) => {
    const actividades = opciones.actividades ?? {};
    const guardados: any[] = [];
    const repo = (entidad: any) => ({
      findOne: jest.fn(async ({ where }: any) =>
        entidad.name === 'Proceso'
          ? (opciones.proceso === undefined ? { id: 'p-1', estado: 'EN_CURSO' } : opciones.proceso)
          : entidad.name === 'RecepcionOfertas'
            ? (opciones.recepcion ?? null)
            : (actividades[where.numeral] ?? null),
      ),
      createQueryBuilder: jest.fn(() => {
        const qb: any = {
          where: () => qb,
          andWhere: () => qb,
          getCount: async () => opciones.ofertasNuevas ?? 0,
        };
        return qb;
      }),
    });
    const em = {
      getRepository: jest.fn(repo),
      create: jest.fn((entidad: any, datos: any) => ({ __entidad: entidad.name, ...datos })),
      save: jest.fn(async (a: any, b?: any) => {
        guardados.push(b ?? a);
        return b ?? a;
      }),
    };
    const dataSource = { transaction: async (fn: any) => fn(em), manager: em };
    const cadenas = { cancelarRonda: jest.fn(async () => undefined) };
    const desierta = { revocarEn: jest.fn(async () => true) };
    const s = new ReaperturaService(dataSource as never, cadenas as never, desierta as never);
    return { s, guardados, cadenas, desierta };
  };

  it('solo reabre lo aprobado de un proceso vivo', () => {
    expect(motivoParaNoReabrir('EN_CURSO', 'APROBADO')).toBeNull();
    expect(motivoParaNoReabrir('ADJUDICADO', 'APROBADO')).toBeNull();
    expect(motivoParaNoReabrir('EN_CURSO', 'BORRADOR')).not.toBeNull();
    expect(motivoParaNoReabrir('EN_CURSO', 'EN_REVISION')).not.toBeNull();
    expect(motivoParaNoReabrir('EN_CURSO', 'NO_APLICA')).not.toBeNull();
    expect(motivoParaNoReabrir('CANCELADO', 'APROBADO')).not.toBeNull();
    expect(motivoParaNoReabrir('DESIERTO', 'APROBADO')).not.toBeNull();
  });

  // QA 04/12: la recepción se cerró sin ofertas por error y el proceso quedó
  // desierto sin forma de volver a cargar ofertas.
  it('en un proceso desierto solo deja reabrir la recepción de ofertas', () => {
    expect(motivoParaNoReabrir('DESIERTO', 'APROBADO', '6.1')).toBeNull();
    expect(motivoParaNoReabrir('DESIERTO', 'APROBADO', '6.2')).toMatch(/6\.1/);
    expect(motivoParaNoReabrir('CANCELADO', 'APROBADO', '6.1')).not.toBeNull();
    expect(avisoAlReabrir('6.1', 'EN_CURSO')).toMatch(/recepción/);
    expect(avisoAlReabrir('6.1', 'DESIERTO')).toMatch(/declaratoria desierta/);
    expect(avisoAlReabrir('3.1', 'EN_CURSO')).toBeNull();
  });

  it('reabrir la 6.1 reabre la recepción y revoca la declaratoria desierta', async () => {
    const cerradaAt = new Date('2026-11-27T16:15:00Z');
    const recepcion = { id: 'r-1', estado: 'CERRADA', cerradaAt, cerradaPor: 'simon' };
    const actividad = { id: 'a-61', estado: 'APROBADO', version: 1, datos: {} as any };
    const { s, desierta } = montar({
      proceso: { id: 'p-1', estado: 'DESIERTO' },
      actividades: { '6.1': actividad },
      recepcion,
    });

    await s.reabrir('p-1', ['6.1'], 'Se cerró sin ofertas por error', acceso);

    expect(recepcion).toMatchObject({ estado: 'ABIERTA', cerradaAt: null, cerradaPor: null });
    expect(desierta.revocarEn).toHaveBeenCalledWith(
      expect.anything(),
      'p-1',
      expect.stringContaining('Se cerró sin ofertas por error'),
      acceso,
    );
    expect(actividad.estado).toBe('DEVUELTO');
    expect(actividad.datos.reapertura).toMatchObject({
      recepcion: { cerradaAt: cerradaAt.toISOString(), cerradaPor: 'simon' },
      revocoDesierta: true,
    });
  });

  it('reabrir la 6.1 de un proceso en curso no toca la declaratoria', async () => {
    const recepcion = { id: 'r-1', estado: 'CERRADA', cerradaAt: new Date(), cerradaPor: 'x' };
    const { s, desierta } = montar({
      actividades: { '6.1': { id: 'a-61', estado: 'APROBADO', version: 1, datos: {} } },
      recepcion,
    });

    await s.reabrir('p-1', ['6.1'], 'Falta una oferta que llegó a tiempo', acceso);

    expect(recepcion.estado).toBe('ABIERTA');
    expect(desierta.revocarEn).not.toHaveBeenCalled();
  });

  it('sin motivo no reabre nada', async () => {
    const { s } = montar({});
    await expect(s.reabrir('p-1', ['3.1'], '  ', acceso)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('devuelve la actividad con su revisión, cancela la ronda y deja traza', async () => {
    const actividad = { id: 'a-1', numeral: '4.2', estado: 'APROBADO', version: 3, datos: { x: 1 } };
    const { s, guardados, cadenas } = montar({ actividades: { '4.2': actividad } });

    const r = await s.reabrir('p-1', ['4.2'], 'El número del CDP quedó mal', acceso);

    expect(r).toEqual({ reabiertas: ['4.2'] });
    expect(actividad.estado).toBe('DEVUELTO');
    expect(actividad.datos).toMatchObject({ x: 1, reapertura: { motivo: 'El número del CDP quedó mal' } });
    expect(guardados).toContainEqual(
      expect.objectContaining({ __entidad: 'Revision', decision: 'DEVUELTO', versionRevisada: 3 }),
    );
    expect(guardados).toContainEqual(
      expect.objectContaining({ __entidad: 'Trazabilidad', accion: 'REABRIR' }),
    );
    expect(cadenas.cancelarRonda).toHaveBeenCalledWith(expect.anything(), 'a-1', 'CANCELADA');
  });

  it('si una no se puede, no reabre ninguna', async () => {
    const { s } = montar({
      actividades: {
        '3.1': { id: 'a-1', estado: 'APROBADO', datos: {} },
        '5.2': { id: 'a-2', estado: 'EN_REVISION', datos: {} },
      },
    });
    // La transacción es la que deshace la primera; aquí basta con que falle.
    await expect(s.reabrir('p-1', ['3.1', '5.2'], 'Error', acceso)).rejects.toBeInstanceOf(ConflictException);
  });

  it('deshacer la devuelve a APROBADO y quita la marca', async () => {
    const actividad = {
      id: 'a-1',
      estado: 'DEVUELTO',
      version: 2,
      datos: { x: 1, reapertura: { motivo: 'm', por: 'd', porId: null, at: '' } },
    };
    const { s } = montar({ actividades: { '3.1': actividad } });

    await s.deshacer('p-1', '3.1', acceso);

    expect(actividad.estado).toBe('APROBADO');
    expect(actividad.datos).toEqual({ x: 1 });
  });

  it('deshacer la 6.1 vuelve a cerrar la recepción con la fecha del primer cierre', async () => {
    const recepcion = { id: 'r-1', estado: 'ABIERTA', cerradaAt: null as Date | null, cerradaPor: null as string | null };
    const marca = {
      motivo: 'm', por: 'd', porId: null, at: '2026-12-04T14:00:00Z',
      recepcion: { cerradaAt: '2026-11-27T16:15:00.000Z', cerradaPor: 'simon' },
    };
    const actividad = { id: 'a-61', estado: 'DEVUELTO', version: 1, datos: { reapertura: marca } };
    const { s } = montar({ actividades: { '6.1': actividad }, recepcion });

    await s.deshacer('p-1', '6.1', acceso);

    expect(recepcion.estado).toBe('CERRADA');
    expect(recepcion.cerradaAt?.toISOString()).toBe('2026-11-27T16:15:00.000Z');
    expect(recepcion.cerradaPor).toBe('simon');
    expect(actividad.estado).toBe('APROBADO');
  });

  it('no deshace la 6.1 si ya entraron ofertas después de reabrirla', async () => {
    const marca = {
      motivo: 'm', por: 'd', porId: null, at: '2026-12-04T14:00:00Z',
      recepcion: { cerradaAt: null, cerradaPor: null },
    };
    const { s } = montar({
      actividades: { '6.1': { id: 'a-61', estado: 'DEVUELTO', version: 1, datos: { reapertura: marca } } },
      recepcion: { id: 'r-1', estado: 'ABIERTA' },
      ofertasNuevas: 2,
    });

    await expect(s.deshacer('p-1', '6.1', acceso)).rejects.toThrow(/ciérrala desde la 6\.1/);
  });

  it('no deshace una devolución que no vino de una reapertura', async () => {
    const { s } = montar({ actividades: { '3.1': { id: 'a-1', estado: 'DEVUELTO', datos: {} } } });
    await expect(s.deshacer('p-1', '3.1', acceso)).rejects.toBeInstanceOf(ConflictException);
  });
});
