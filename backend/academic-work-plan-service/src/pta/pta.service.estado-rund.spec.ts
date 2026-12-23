import { PtaService } from './pta.service';
import * as interoperabilidad from './interoperabilidad';
import { DocenteEntity } from './entities/docente.entity';
import { SolicitudPtaEntity } from './entities/solicitud-pta.entity';

const periodo = '2026-2';
const docenteId = 'docente-1';
const planta = { id: docenteId, periodoCarga: periodo, estado: 'ACTIVO', dedicacion: 'TC', horasAsignables: 800 };

function prepararGuardado(perfil: any, borrador: any = null, perfilAlGuardar = perfil) {
  jest.spyOn(interoperabilidad, 'habilitadaLocal').mockResolvedValue(false);
  const service = Object.create(PtaService.prototype) as any;
  service.resolveDocenteIdCached = jest.fn().mockResolvedValue({ personId: docenteId, fullName: 'Docente de prueba' });
  service.resolveDocenteId = jest.fn().mockResolvedValue(docenteId);
  service.docenteRepo = { findOne: jest.fn().mockResolvedValue(perfil) };
  service.ptaRepo = {
    findOne: jest.fn().mockResolvedValue(borrador),
    find: jest.fn().mockResolvedValue(borrador ? [borrador] : []),
    create: jest.fn(value => value),
    save: jest.fn(async value => value),
  };
  const perfilBloqueado = { findOne: jest.fn().mockResolvedValue(perfilAlGuardar) };
  service.solicitudRepo = { findOne: jest.fn().mockResolvedValue(null), save: jest.fn() };
  const query = jest.fn().mockResolvedValue([]); // periodo fuera del catálogo; bloqueo de creación
  service.ptaRepo.manager = { query, transaction: jest.fn(async callback => callback({
    query,
    getRepository: (entity: any) => entity === DocenteEntity ? perfilBloqueado
      : entity === SolicitudPtaEntity ? service.solicitudRepo : service.ptaRepo,
  })) };
  service.historialRepo = { create: jest.fn(value => value), save: jest.fn() };
  service.logEvento = jest.fn();
  service.getExtMultiplicadores = jest.fn();
  service.getConfiguracionPTAGlobal = jest.fn().mockResolvedValue({});
  service.computeHorasTotales = jest.fn().mockReturnValue({ total: 0 });
  service.annotateDocenciaDateOverlaps = jest.fn().mockReturnValue({});
  service.filasComplementariasTrasCorreccion = jest.fn();
  service.toPtaDto = jest.fn(value => value);
  return { service, perfilBloqueado };
}

const datos = { docente_id: docenteId, periodo, dedicacion: 'Medio Tiempo', horas_a_programar: 999 };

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

  it.each([720, 800])('permite crear con tiempo completo y %i horas asignadas por RUND', async (horas) => {
      const { service, perfilBloqueado } = prepararGuardado({ ...planta, horasAsignables: horas });
      await service.savePTA(datos, { userId: docenteId });
      expect(perfilBloqueado.findOne).toHaveBeenCalledWith(expect.objectContaining({ lock: { mode: 'pessimistic_read' } }));
      expect(service.ptaRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        dedicacion: 'Tiempo Completo', horasAsignables: horas,
        datosEstructurados: expect.objectContaining({ dedicacion: 'Tiempo Completo', horas_a_programar: horas }),
      }));
  });

  it('conserva el prorrateo del PTA sin cambiar las horas RUND usadas para clasificar', async () => {
    const { service } = prepararGuardado(planta);
    await service.savePTA({ ...datos, semanas_prorrateo: 8 }, { userId: docenteId });
    expect(service.ptaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ horasAsignables: 400 }));
  });

  it.each([['TC', 600], ['MT', 800], ['HC', 720]])('impide crear con dedicación %s y %i horas aunque el cliente indique Planta', async (dedicacion, horasAsignables) => {
    const { service } = prepararGuardado({ ...planta, dedicacion, horasAsignables, claseDocente: 'PLANTA' });
    await expect(service.savePTA({ ...datos, dedicacion: 'TC', horas_a_programar: 800 }, { userId: docenteId }))
      .rejects.toThrow(/Solo los docentes de planta/);
    expect(service.ptaRepo.save).not.toHaveBeenCalled();
  });

  it.each([null, { ...planta, periodoCarga: '2026-1' }, { ...planta, eliminadoRund: true }])('exige un perfil vigente del período del PTA', async (perfil) => {
    const { service } = prepararGuardado(perfil);
    await expect(service.savePTA(datos, { userId: docenteId })).rejects.toThrow(/perfil RUND vigente/);
    expect(service.ptaRepo.save).not.toHaveBeenCalled();
  });

  it('valida también la creación administrativa con un identificador proporcionado', async () => {
    const { service } = prepararGuardado({ ...planta, dedicacion: 'HC' });
    await expect(service.savePTA({ ...datos, id: 'nuevo-id', _adminEdit: true }, { isSuperUser: true }))
      .rejects.toThrow(/Solo los docentes de planta/);
    expect(service.ptaRepo.save).not.toHaveBeenCalled();
  });

  it('una solicitud de creación aprobada no habilita a Cátedra', async () => {
    const { service } = prepararGuardado({ ...planta, dedicacion: 'HC' }, { id: 'pta-previo', estado: 'Aprobado' });
    service.solicitudRepo = { findOne: jest.fn().mockResolvedValue({ estado: 'aprobado' }) };
    await expect(service.savePTA(datos, { userId: docenteId })).rejects.toThrow(/Solo los docentes de planta/);
    expect(service.ptaRepo.save).not.toHaveBeenCalled();
  });

  it('permite editar un borrador existente aunque el docente sea de Cátedra', async () => {
    const borrador = { id: 'pta-existente', docenteId, periodo, estado: 'Borrador', version: 1, datosEstructurados: {} };
    const { service } = prepararGuardado({ ...planta, dedicacion: 'HC', horasAsignables: 0 }, borrador);
    await service.savePTA({ ...datos, id: borrador.id }, { userId: docenteId });
    expect(service.ptaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: borrador.id, horasAsignables: 0 }));
    expect(service.ptaRepo.manager.transaction).not.toHaveBeenCalled();
  });

  it('vuelve a validar la clase antes del insert si la vinculación cambia durante la creación', async () => {
    const { service } = prepararGuardado(planta, null, { ...planta, horasAsignables: 400 });
    await expect(service.savePTA(datos, { userId: docenteId })).rejects.toThrow(/Solo los docentes de planta/);
    expect(service.ptaRepo.save).not.toHaveBeenCalled();
  });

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

  describe('REQ-RUND-F016: el PTA escribe su historial en el RUND al quedar en firme', () => {
    function prepararAprobacion(estadoActual: string, historial: any) {
      const service = Object.create(PtaService.prototype) as any;
      const pta = { id: 'pta-1', docenteId: 'docente-1', estado: estadoActual, periodo: '2026-2', version: 1 };
      service.ptaRepo = {
        findOne: jest.fn().mockResolvedValue(pta),
        save: jest.fn(async value => value),
        manager: { query: jest.fn().mockResolvedValue([]) },
      };
      service.solicitudRepo = { findOne: jest.fn().mockResolvedValue(null) };
      service.historialRepo = { create: jest.fn(value => value), save: jest.fn() };
      service.logEvento = jest.fn();
      service.getExtMultiplicadores = jest.fn();
      service.toPtaDto = jest.fn(value => value);
      service.enrichHorasDesdeBanco = jest.fn();
      service.logger = { warn: jest.fn(), error: jest.fn() };
      service.rundHistorial = historial;
      return service;
    }
    const aprobador = { userId: 'aprobador', approvesAll: true };

    it('al aprobarse escribe el historial del PTA (con la aprobación ya guardada)', async () => {
      const historial = { sincronizarDesdePta: jest.fn().mockResolvedValue({ docente_id: 'docente-1', periodo: '2026-2', recibidos: 2, creados: 2, actualizados: 0 }) };
      const service = prepararAprobacion('Pendiente Gestión Profesoral', historial);
      await expect(service.updatePTAStatus('pta-1', { estado: 'Aprobado' }, aprobador)).resolves.toMatchObject({ nuevoEstado: 'Aprobado' });
      expect(historial.sincronizarDesdePta).toHaveBeenCalledTimes(1);
      expect(historial.sincronizarDesdePta).toHaveBeenCalledWith('pta-1');
      expect(service.ptaRepo.save.mock.invocationCallOrder[0]).toBeLessThan(historial.sincronizarDesdePta.mock.invocationCallOrder[0]);
    });

    it.each(['Borrador', 'Devuelto', 'Rechazado'])('no escribe mientras el PTA no está en firme (%s)', async (estado) => {
      const historial = { sincronizarDesdePta: jest.fn() };
      const service = prepararAprobacion('Pendiente Jefatura', historial);
      await service.updatePTAStatus('pta-1', { estado }, aprobador);
      expect(historial.sincronizarDesdePta).not.toHaveBeenCalled();
    });

    it('no reescribe cuando el PTA ya estaba en firme y solo cambia entre estados firmes', async () => {
      const historial = { sincronizarDesdePta: jest.fn() };
      const service = prepararAprobacion('Aprobado', historial);
      await service.updatePTAStatus('pta-1', { estado: 'Finalizado' }, aprobador);
      expect(historial.sincronizarDesdePta).not.toHaveBeenCalled();
    });

    it('si el RUND falla, la aprobación se mantiene y el error queda en el log', async () => {
      const historial = { sincronizarDesdePta: jest.fn().mockRejectedValue(new Error('RUND caído')) };
      const service = prepararAprobacion('Pendiente Gestión Profesoral', historial);
      await expect(service.updatePTAStatus('pta-1', { estado: 'Aprobado' }, aprobador)).resolves.toMatchObject({ nuevoEstado: 'Aprobado', version: 2 });
      expect(service.logger.error).toHaveBeenCalledWith(expect.stringContaining('RUND caído'));
    });

    it('un PTA sin historial por registrar solo deja una advertencia', async () => {
      const historial = { sincronizarDesdePta: jest.fn().mockResolvedValue(null) };
      const service = prepararAprobacion('Pendiente Gestión Profesoral', historial);
      await service.updatePTAStatus('pta-1', { estado: 'Aprobado' }, aprobador);
      expect(service.logger.warn).toHaveBeenCalledWith(expect.stringContaining('no tiene historial por registrar'));
    });
  });
});
