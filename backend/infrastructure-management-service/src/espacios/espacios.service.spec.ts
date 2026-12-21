import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EspaciosService } from './espacios.service.js';

describe('[FASE-2] EspaciosService.deleteEspacio (solo SUPER_ADMIN y protección historial)', () => {
  const crearServicio = (opts: { espacio?: any; totalSolicitudes?: number } = {}) => {
    const espacioRepo = {
      findOne: jest.fn().mockResolvedValue(opts.espacio ?? null),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    } as any;
    const bloqueRepo = {} as any;
    const dataSource = {
      query: jest.fn().mockResolvedValue([{ total: opts.totalSolicitudes ?? 0 }]),
    } as any;
    return {
      service: new EspaciosService(espacioRepo, bloqueRepo, dataSource),
      espacioRepo,
      dataSource,
    };
  };

  it('rechaza con ForbiddenException si el usuario NO es SUPER_ADMIN', async () => {
    const { service, espacioRepo } = crearServicio({
      espacio: { idEspacio: 'esp-1', codigo: 'AULA-101', nombre: 'Aula 101' },
    });

    await expect(
      service.deleteEspacio('esp-1', {
        userId: 'u-1',
        email: 'jimmy.restrepo@esap.edu.co',
        roles: ['ADMINISTRADOR_MODULO_INFRA', 'ANALISTA_ASIGNADOR_UMI'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(espacioRepo.delete).not.toHaveBeenCalled();
  });

  it('rechaza con ConflictException si el espacio tiene solicitudes históricas asociadas', async () => {
    const { service, espacioRepo } = crearServicio({
      espacio: { idEspacio: 'esp-2', codigo: 'AUD-001', nombre: 'Auditorio Principal' },
      totalSolicitudes: 4,
    });

    await expect(
      service.deleteEspacio('esp-2', {
        userId: 'super-1',
        email: 'superuser@esap.edu.co',
        roles: ['SUPER_ADMIN'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(espacioRepo.delete).not.toHaveBeenCalled();
  });

  it('elimina físicamente el espacio cuando es SUPER_ADMIN y tiene 0 solicitudes ligadas', async () => {
    const { service, espacioRepo } = crearServicio({
      espacio: { idEspacio: 'esp-3', codigo: 'TEST-99', nombre: 'Espacio Temporal' },
      totalSolicitudes: 0,
    });

    const res = await service.deleteEspacio('esp-3', {
      userId: 'super-1',
      email: 'superuser@esap.edu.co',
      roles: ['SUPER_ADMIN'],
    });

    expect(res).toEqual({ idEspacio: 'esp-3', eliminado: true });
    expect(espacioRepo.delete).toHaveBeenCalledWith('esp-3');
  });

  it('lanza NotFoundException si el espacio no existe', async () => {
    const { service } = crearServicio({ espacio: null });

    await expect(
      service.deleteEspacio('esp-inexistente', {
        userId: 'super-1',
        email: 'superuser@esap.edu.co',
        roles: ['SUPER_ADMIN'],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
