import { PtaService } from './pta.service';
import * as interoperabilidad from './interoperabilidad';

describe('PtaService - estado RUND por periodo', () => {
  afterEach(() => jest.restoreAllMocks());

  it('impide crear un PTA cuando el perfil RUND del mismo periodo esta inactivo', async () => {
    const service = Object.create(PtaService.prototype) as any;
    service.resolveDocenteIdCached = jest.fn().mockResolvedValue({
      personId: 'docente-1',
      email: 'docente@esap.edu.co',
      fullName: 'Docente ESAP',
    });
    service.docenteRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'docente-1',
        periodoCarga: '2026-2',
        estado: 'INACTIVO',
      }),
    };

    await expect(service.savePTA({
      docente_id: 'docente-1',
      periodo: '2026-2',
    })).rejects.toThrow(/inactivo.*2026-2/i);
  });

  it.each([
    ['perfil oficial del periodo', 'RUND-PRUEBA', '2026-2', false, 'Hora Cátedra'],
    ['perfil de otro periodo', 'RUND-PRUEBA', '2026-1', false, 'Tiempo Completo'],
    ['registro legado', null, '2026-2', false, 'Tiempo Completo'],
    ['borrador existente', 'RUND-PRUEBA', '2026-2', true, 'Tiempo Completo'],
  ])('persiste la dedicación correcta aun si el navegador envía un valor desactualizado: %s',
    async (_caso, idRund, periodoCarga, tieneBorrador, dedicacionEsperada) => {
      jest.spyOn(interoperabilidad, 'habilitadaLocal').mockResolvedValue(false);
      const service = Object.create(PtaService.prototype) as any;
      service.resolveDocenteIdCached = jest.fn().mockResolvedValue({ personId: 'docente-1', fullName: 'Docente de prueba' });
      service.resolveDocenteId = jest.fn().mockResolvedValue('docente-1');
      service.docenteRepo = { findOne: jest.fn().mockResolvedValue({
        periodoCarga, idRund, estado: 'ACTIVO', dedicacion: 'HC', dedicacionDisplay: 'Tiempo Completo', horasAsignables: 0,
      }) };
      const borrador = tieneBorrador ? { id: 'pta-existente', estado: 'Borrador', version: 1, datosEstructurados: {} } : null;
      service.ptaRepo = {
        findOne: jest.fn().mockResolvedValue(borrador),
        create: jest.fn(value => value),
        save: jest.fn(async value => value),
      };
      service.historialRepo = { create: jest.fn(value => value), save: jest.fn() };
      service.logEvento = jest.fn();
      service.getExtMultiplicadores = jest.fn();
      service.getConfiguracionPTAGlobal = jest.fn().mockResolvedValue({});
      service.computeHorasTotales = jest.fn().mockReturnValue({ total: 0 });
      service.annotateDocenciaDateOverlaps = jest.fn().mockReturnValue({});
      service.filasComplementariasTrasCorreccion = jest.fn();
      service.toPtaDto = jest.fn(value => value);
      await service.savePTA({
        docente_id: 'docente-1', periodo: '2026-2', dedicacion: 'Tiempo Completo', horas_a_programar: 800,
      }, { userId: 'docente-1' });

      expect(service.ptaRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        dedicacion: dedicacionEsperada,
        horasAsignables: 0,
        datosEstructurados: expect.objectContaining({ dedicacion: dedicacionEsperada, horas_a_programar: 0 }),
      }));
    },
  );

  it('persiste la aprobación y su historial aunque la consulta documental de RUND siga pendiente y luego falle', async () => {
    const service = Object.create(PtaService.prototype) as any;
    const pta = { id: 'pta-1', docenteId: 'docente-1', estado: 'Pendiente Gestión Profesoral', periodo: '2026-2', version: 1 };
    let rechazarRund!: (reason: Error) => void;
    const consultaRund = new Promise((_, reject) => { rechazarRund = reject; });
    service.ptaRepo = {
      findOne: jest.fn().mockResolvedValue(pta),
      save: jest.fn(async value => value),
      manager: { query: jest.fn(() => consultaRund) },
    };
    service.solicitudRepo = { findOne: jest.fn().mockResolvedValue(null) };
    service.historialRepo = { create: jest.fn(value => value), save: jest.fn() };
    service.logEvento = jest.fn();
    service.getExtMultiplicadores = jest.fn();
    service.toPtaDto = jest.fn(value => value);
    service.enrichHorasDesdeBanco = jest.fn();
    service.logger = { warn: jest.fn() };

    await expect(service.updatePTAStatus('pta-1', { estado: 'Aprobado' }, { userId: 'aprobador', approvesAll: true }))
      .resolves.toMatchObject({ nuevoEstado: 'Aprobado', version: 2 });
    expect(service.historialRepo.save).toHaveBeenCalledWith(expect.objectContaining({ estadoNuevo: 'Aprobado', actorId: 'aprobador' }));
    expect(service.ptaRepo.manager.query).toHaveBeenCalledWith(expect.stringContaining('SELECT campo_rund'), expect.arrayContaining(['docente-1']));
    rechazarRund(new Error('RUND no disponible'));
    await expect(consultaRund).rejects.toThrow('RUND no disponible');
    expect(service.logger.warn).toHaveBeenCalledWith(expect.stringContaining('informativa no disponible'));
  });
});
