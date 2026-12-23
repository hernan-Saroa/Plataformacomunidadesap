import { PtaService } from './pta.service';

describe('PtaService - cierre reversible por periodo académico', () => {
  it('guarda el estado anterior al marcar como terminados los PTA de otros periodos', async () => {
    // TypeORM entrega un UPDATE … RETURNING como [filas, cantidad].
    const query = jest.fn(async (sql: string, _params?: any[]) => (/^\s*SELECT id, codigo/.test(sql)
      ? [{ id: 1, codigo: '2026-1', anio: 2026, semestre: 1 }, { id: 2, codigo: '2026-2', anio: 2026, semestre: 2 },
        { id: 3, codigo: '2027-1', anio: 2027, semestre: 1 }]
      : [[{ id: 'pta-1' }, { id: 'pta-2' }, { id: 'pta-3' }], 3]));
    const service = Object.create(PtaService.prototype) as any;
    service.ptaRepo = { manager: { query } };
    service.logger = { log: jest.fn() };

    const result = await service.finalizarPtasPorNuevoPeriodo('2026-2');

    expect(result).toEqual({ finalizados: 3 });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('"estadoAntesCierrePeriodo" = estado'),
      [
        ['2026-1'],
        ['Terminado', 'TERMINADO', 'Finalizado', 'FINALIZADO', 'Rechazado', 'RECHAZADO'],
        '2026-2',
      ],
    );
    const cierre = query.mock.calls[1][0];
    expect(cierre).not.toContain('updatedAt');
    expect(cierre).toContain('s."tipoSolicitud" = \'edicion_componentes\'');
    expect(cierre).toContain("s.estado IN ('aprobado', 'en_aprobacion')");
    expect(cierre).not.toContain("s.estado IN ('pendiente'");
  });

  it('no termina nada si el periodo activado no está en el catálogo o no hay anteriores', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 3, codigo: '2027-1', anio: 2027, semestre: 1 }]);
    const service = Object.create(PtaService.prototype) as any;
    service.ptaRepo = { manager: { query } };
    await expect(service.finalizarPtasPorNuevoPeriodo('2020-9')).resolves.toEqual({ finalizados: 0 });
    await expect(service.finalizarPtasPorNuevoPeriodo('2027-1')).resolves.toEqual({ finalizados: 0 });
    expect(query.mock.calls.every(([sql]: [string]) => !/UPDATE/.test(sql))).toBe(true);
  });

  it('restaura el estado guardado o el estado legacy del JSON al reactivar el periodo', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'pta-borrador' }]);
    const service = Object.create(PtaService.prototype) as any;
    service.ptaRepo = { manager: { query } };
    service.logger = { log: jest.fn() };

    const result = await service.restaurarPtasPorReactivacionPeriodo('2025-2');

    expect(result).toEqual({ restaurados: 1 });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('NULLIF(p."datosEstructurados"->>\'estado\', \'\')'),
      [
        '2025-2',
        ['Terminado', 'TERMINADO', 'Finalizado', 'FINALIZADO', 'Rechazado', 'RECHAZADO'],
      ],
    );
    expect(query.mock.calls[0][0]).toContain('FROM academic_work_plan."HistorialEstadoPTA"');
    expect(query.mock.calls[0][0]).toContain('"estadoAntesCierrePeriodo" = NULL');
  });

  it('no modifica nada si no se recibe un código de periodo', async () => {
    const query = jest.fn();
    const service = Object.create(PtaService.prototype) as any;
    service.ptaRepo = { manager: { query } };

    await expect(service.restaurarPtasPorReactivacionPeriodo()).resolves.toEqual({ restaurados: 0 });
    expect(query).not.toHaveBeenCalled();
  });
});
