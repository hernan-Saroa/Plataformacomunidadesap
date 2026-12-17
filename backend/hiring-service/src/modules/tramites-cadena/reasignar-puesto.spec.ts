import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { TramitesCadenaService } from './tramites-cadena.service';

/** BUG-017 (lote QA #7): cambiar a quien ocupa un puesto de un trámite ya asignado. */
describe('TramitesCadenaService.reasignarPuesto', () => {
  const acceso = { userId: 'lider', userName: 'lider@esap.edu.co', roles: [] } as any;
  const ocupante = (puestoId: string, usuarioId: string, nombre: string) => ({
    id: `fila-${puestoId}`,
    tramiteModificacionId: 't-1',
    puestoId,
    puestoNombre: puestoId === 'p-abogado' ? 'Abogado estructurador' : 'Abogado revisor',
    usuarioId,
    usuarioNombre: nombre,
    asignadoPor: 'otro',
    asignadoAt: new Date('2026-12-01'),
  });

  const montar = () => {
    const filas = [ocupante('p-abogado', 'u-ana', 'Ana'), ocupante('p-revisor', 'u-beto', 'Beto')];
    const save = jest.fn(async (f) => f);
    const em = { getRepository: () => ({ find: jest.fn().mockResolvedValue(filas), save }) } as any;
    const dataSource = {
      query: jest.fn().mockResolvedValue([
        { id: 'u-ana', nombre: 'Ana' },
        { id: 'u-beto', nombre: 'Beto' },
        { id: 'u-carla', nombre: 'Carla' },
      ]),
    } as any;
    return { service: new TramitesCadenaService(dataSource), em, save };
  };

  it('pasa el puesto a la nueva persona y dice quién lo tenía', async () => {
    const { service, em, save } = montar();
    const { puesto, antes } = await service.reasignarPuesto(em, { modificacionId: 't-1' }, 'MOD', 'p-abogado', 'u-carla', acceso);
    expect(antes).toEqual({ id: 'u-ana', nombre: 'Ana' });
    expect(puesto).toMatchObject({ puestoId: 'p-abogado', usuarioId: 'u-carla', usuarioNombre: 'Carla', asignadoPor: 'lider@esap.edu.co' });
    expect(save).toHaveBeenCalled();
  });

  it('no deja a una persona en dos puestos del mismo trámite', async () => {
    const { service, em } = montar();
    await expect(
      service.reasignarPuesto(em, { modificacionId: 't-1' }, 'MOD', 'p-abogado', 'u-beto', acceso),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza a quien ya lo ocupa, un puesto sin asignar y a quien no puede ocuparlo', async () => {
    const { service, em } = montar();
    await expect(
      service.reasignarPuesto(em, { modificacionId: 't-1' }, 'MOD', 'p-abogado', 'u-ana', acceso),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.reasignarPuesto(em, { modificacionId: 't-1' }, 'MOD', 'p-otro', 'u-carla', acceso),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.reasignarPuesto(em, { modificacionId: 't-1' }, 'MOD', 'p-abogado', 'u-nadie', acceso),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
