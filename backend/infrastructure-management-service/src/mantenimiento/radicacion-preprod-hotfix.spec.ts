import { HttpException, HttpStatus } from '@nestjs/common';
import { MantenimientoService } from './mantenimiento.service.js';

describe('MantenimientoService - Hotfix PREPROD (FK id_direccion_territorial, rate limit y consecutivo)', () => {
  const crearServicio = (opts?: {
    dtRows?: any[];
    maxSeq?: number;
    countAnio?: number;
    saveError?: Error;
  }) => {
    const savedPayloads: any[] = [];
    const mantenimientoRepo = {
      count: jest.fn().mockResolvedValue(opts?.countAnio ?? 0),
      save: jest.fn().mockImplementation(async (data: any) => {
        if (opts?.saveError) throw opts.saveError;
        savedPayloads.push(data);
        return {
          idSolicitud: '11111111-1111-4111-8111-111111111111',
          ...data,
        };
      }),
    };

    const sedeRepo = {
      findOne: jest.fn().mockResolvedValue({
        idSede: 'd5d194b9-7659-4ac1-92a3-8f782da04b31',
        codigo: 'SEDE-CENTRAL',
        nombre: 'Sede Central - Bogotá D.C.',
        tipo: 'SEDE_CENTRAL',
        isActivo: true,
      }),
    };

    const catalogoRepo = {
      findOne: jest.fn().mockResolvedValue(null),
    };

    const evidenciaRepo = {
      findBy: jest.fn().mockResolvedValue([]),
      save: jest.fn().mockResolvedValue([]),
    };

    const dataSource = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('academic_work_plan.direccion_territorial')) {
          return opts?.dtRows ?? [];
        }
        if (sql.includes('MAX(CAST(SUBSTRING(consecutivo')) {
          return [{ max_seq: opts?.maxSeq ?? 0 }];
        }
        return [];
      }),
    };

    const svc = new MantenimientoService(
      mantenimientoRepo as any,
      sedeRepo as any,
      catalogoRepo as any,
      evidenciaRepo as any,
      {} as any,
      {} as any,
      dataSource as any,
      {} as any,
      undefined,
    );

    return { svc, mantenimientoRepo, sedeRepo, dataSource, savedPayloads };
  };

  const dtoBaseCentral = {
    idSede: 'd5d194b9-7659-4ac1-92a3-8f782da04b31',
    idEspacio: '527aac1b-b646-491b-81fc-612a8b581a86',
    nombreAreaSolicitante: 'Decanatura de Posgrados',
    piso: '2',
    salon: 'Grupo de Biblioteca y CDIM',
    ubicacionDetalle: 'segundo piso chapa dañada',
    tipoAtencion: 'FISICA' as const,
    tipoMantenimiento: 'CORRECTIVO' as const,
    prioridad: 'MEDIA' as const,
    idCategoria: 24,
    descripcion: 'La chapa del aula se encuentra bloqueada',
  };

  const authUser = {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    email: 'soportesuperapp@esap.edu.co',
    name: 'Aura Leon',
    roles: ['SOLICITANTE_INFRA'],
  };

  it('deja idDireccionTerritorial en null cuando academic_work_plan.direccion_territorial no tiene Sede Central (caso PREPROD)', async () => {
    const { svc, savedPayloads } = crearServicio({ dtRows: [] });

    const res = await svc.create(dtoBaseCentral as any, authUser as any);

    expect(res.idDireccionTerritorial).toBeNull();
    expect(savedPayloads).toHaveLength(1);
    expect(savedPayloads[0].idDireccionTerritorial).toBeNull();
  });

  it('resuelve dinamicamente el id real de Sede Central cuando existe en academic_work_plan.direccion_territorial', async () => {
    const { svc, savedPayloads } = crearServicio({ dtRows: [{ id: 17 }] });

    const res = await svc.create(dtoBaseCentral as any, authUser as any);

    expect(res.idDireccionTerritorial).toBe(17);
    expect(savedPayloads[0].idDireccionTerritorial).toBe(17);
  });

  it('calcula consecutivo con MAX + 1 evitando colisiones cuando existen huecos por filas eliminadas', async () => {
    const anio = new Date().getFullYear();
    // 3 registros vivos en el anio, pero el consecutivo mas alto ya es 0007
    const { svc } = crearServicio({ dtRows: [], countAnio: 3, maxSeq: 7 });

    const res = await svc.create(dtoBaseCentral as any, authUser as any);

    expect(res.consecutivo).toBe(`MNT-${anio}-0008`);
  });

  it('revierte el rate limit en createPublico cuando la radicacion falla para no bloquear con falsos 429', async () => {
    const { svc } = crearServicio({
      dtRows: [],
      saveError: new Error('fallo transitorio simulado'),
    });

    const dtoPublico = {
      ...dtoBaseCentral,
      solicitanteNombre: 'AURA EJEMPLO',
      solicitanteEmail: 'soportesuperapp@esap.edu.co',
    };

    // 10 intentos fallidos seguidos NO deben disparar 429 Too Many Requests
    for (let i = 0; i < 10; i++) {
      await expect(svc.createPublico(dtoPublico as any, '10.0.0.5')).rejects.toThrow(
        'fallo transitorio simulado',
      );
    }
  });

  it('mantiene el limite de 8 radicaciones exitosas por hora por correo en createPublico', async () => {
    const { svc } = crearServicio({ dtRows: [] });
    const dtoPublico = {
      ...dtoBaseCentral,
      solicitanteNombre: 'AURA EJEMPLO',
      solicitanteEmail: 'soportesuperapp@esap.edu.co',
    };

    for (let i = 0; i < 8; i++) {
      await svc.createPublico(dtoPublico as any, `10.0.0.${i + 1}`);
    }

    try {
      await svc.createPublico(dtoPublico as any, '10.0.0.99');
      fail('Debio rechazar con 429 al noveno intento exitoso en la misma hora');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
  });
});
