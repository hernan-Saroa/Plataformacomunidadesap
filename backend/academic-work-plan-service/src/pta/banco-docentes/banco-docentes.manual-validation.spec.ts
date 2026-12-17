import { BadRequestException } from '@nestjs/common';
import { BancoDocentesController } from './banco-docentes.controller';
import {
  BancoDocentesService,
  normalizeBancoDocentePayload,
  validateManualBancoDocentePayload,
} from './banco-docentes.service';

const validManualPayload = {
  documentNumber: '1020304050',
  documentType: 'CC',
  nombreCompleto: 'MARIA FERNANDA LOPEZ GARCIA',
  genero: 'Femenino',
  sexoBiologico: 'Mujer',
  fechaNacimiento: '1985-06-15',
  correoInstitucional: 'maria.lopez@esap.edu.co',
  correoAlternativo: 'maria.lopez@example.com',
  telefono: '3001234567',
  tipoVinculacion: 'OCASIONAL',
  regimenNormativo: 'Circular Dispositiva 003/2025',
  horasPta: 800,
  territorialNombre: 'Sede Central',
  dedicacion: 'TC',
  dedicacionHorasSemana: 40,
  escalafon: 'Asistente',
  fechaInicioVinculacion: '2026-01-15',
  fechaFinVinculacion: '2026-12-15',
  estado: 'ACTIVO',
  actoAdministrativoVinculacion: 'Resolucion 001 de 2026',
  origenVinculacion: 'Convocatoria docente',
  puntajeSalarial: 145.5,
  situacionAdministrativa: 'Servicio activo',
  situacionCategoria: 'Servicio Activo',
  nivelFormacion: 'Maestria',
  pregrado: 'Administradora Publica',
  nucleoTematico: 'Administracion Publica',
  perfilAcademico: 'Administradora publica con experiencia docente',
  periodoCarga: '2026-2',
};

function validate(raw: Record<string, unknown>) {
  return validateManualBancoDocentePayload(normalizeBancoDocentePayload(raw), raw);
}

describe('BancoDocentesService - validacion del Canal 2 manual', () => {
  it('normaliza sin mutar el objeto que tambien usa la carga masiva', () => {
    const raw = { ...validManualPayload };
    const snapshot = { ...raw };
    normalizeBancoDocentePayload(raw);
    expect(raw).toEqual(snapshot);
    expect(raw).not.toHaveProperty('DOCUMENTNUMBER');
  });

  it('acepta un perfil completo alineado con los campos RUND', () => {
    expect(() => validate(validManualPayload)).not.toThrow();
  });

  it('rechaza letras en una cedula numerica', () => {
    expect(() => validate({ ...validManualPayload, documentNumber: '1020ABC050' }))
      .toThrow(BadRequestException);
  });

  it('permite un pasaporte alfanumerico pero no simbolos', () => {
    expect(() => validate({ ...validManualPayload, documentType: 'PA', documentNumber: 'AB123456' }))
      .not.toThrow();
    expect(() => validate({ ...validManualPayload, documentType: 'PA', documentNumber: 'AB-123456' }))
      .toThrow(BadRequestException);
  });

  it.each(['3106791787 - 6723168', '3106791787 - 3001234567', '+573106791787 / 6723168'])('acepta varios contactos: %s', telefono => {
    expect(() => validate({ ...validManualPayload, telefono })).not.toThrow();
  });

  it('rechaza letras en telefono o celular', () => {
    expect(() => validate({ ...validManualPayload, telefono: '300ABC4567' }))
      .toThrow(BadRequestException);
  });

  it('exige correo institucional ESAP y correo personal diferente', () => {
    expect(() => validate({ ...validManualPayload, correoInstitucional: 'maria@example.com' }))
      .toThrow(BadRequestException);
    expect(() => validate({
      ...validManualPayload,
      correoAlternativo: validManualPayload.correoInstitucional,
    })).toThrow(BadRequestException);
  });

  it('rechaza rangos de fechas y periodos inconsistentes', () => {
    expect(() => validate({
      ...validManualPayload,
      fechaInicioVinculacion: '2026-12-15',
      fechaFinVinculacion: '2026-01-15',
    })).toThrow(BadRequestException);
    expect(() => validate({ ...validManualPayload, periodoCarga: '2026-3' }))
      .toThrow(BadRequestException);
  });

  it('rechaza genero o estado fuera de los catalogos del perfil', () => {
    expect(() => validate({ ...validManualPayload, genero: 'valor libre' }))
      .toThrow(BadRequestException);
    expect(() => validate({ ...validManualPayload, estado: 'ELIMINADO' }))
      .toThrow(BadRequestException);
  });

  it.each([
    ['horasPta', 'ochocientas'],
    ['dedicacionHorasSemana', 'cuarenta'],
    ['puntajeSalarial', 'ciento cuarenta'],
    ['fechaFinVinculacion', 'fecha desconocida'],
  ])('rechaza texto en el campo tipado %s', (field, value) => {
    expect(() => validate({ ...validManualPayload, [field]: value }))
      .toThrow(BadRequestException);
  });

  it.each([
    ['horas_pta', '-5'],
    ['Horas Programables (PTA)', '720h'],
  ])('valida el mismo valor usado para guardar las horas con el encabezado %s', (field, value) => {
    expect(() => validate({ ...validManualPayload, horasPta: undefined, [field]: value }))
      .toThrow('Las horas PTA deben ser un numero entero.');
  });
});

describe('Alta individual RUND desde el controlador', () => {
  it.each([
    ['HC', 0, 'Hora Cátedra', 'CATEDRA'],
    ['TC', 720, 'Tiempo Completo', 'PLANTA'],
    ['TC', 800, 'Tiempo Completo', 'PLANTA'],
    ['TC', 900, 'Tiempo Completo', 'CATEDRA'],
    ['MT', 800, 'Medio Tiempo', 'CATEDRA'],
  ])('persiste, audita y consulta %s con %i horas para el período informado', async (dedicacion, horasPta, etiqueta, claseDocente) => {
    const service = Object.create(BancoDocentesService.prototype) as BancoDocentesService;
    const personaId = '11111111-1111-4111-8111-111111111111';
    const docenteId = '22222222-2222-4222-8222-222222222222';
    let saved: any;
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM auth.seccionales')) return [{ id: '1', nombre: 'Sede Central' }];
        if (sql.includes('SELECT *') && sql.includes('FROM auth.personas')) return [{ id_person: personaId }];
        if (sql.includes('SELECT * FROM auth."user"')) return [{ id_user: 'usuario', username: validManualPayload.correoInstitucional }];
        if (sql.includes('FROM auth.role')) return [{ id: 'rol' }];
        if (sql.includes('nextval')) return [{ next_val: 1 }];
        return [];
      }),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((_entity, record) => record),
      save: jest.fn(async (_entity, record) => {
        saved = { ...record, id: docenteId };
        return saved;
      }),
    };
    const audit = jest.fn().mockResolvedValue(undefined);
    Object.assign(service, {
      writeAuditWithManager: audit,
      dataSource: {
        query: jest.fn(async (sql: string) => sql.includes('FROM auth_docentes') ? [{
          docente_id: saved.id, dedicacion_codigo: saved.dedicacion, dedicacion: saved.dedicacionDisplay,
          horas_programables: saved.horasAsignables, periodo_carga: saved.periodoCarga,
        }] : manager.query(sql)),
        transaction: async (work: (tx: typeof manager) => Promise<unknown>) => work(manager),
      },
    });
    const controller = Object.create(BancoDocentesController.prototype);
    controller.service = service;
    const response = await controller.create({
      ...validManualPayload, dedicacion, horasPta, tipoVinculacion: 'CARRERA1', periodoCarga: '2027-1',
      dedicacionHorasSemana: dedicacion === 'HC' ? 0 : dedicacion === 'MT' ? 20 : 40,
    }, { user: { userId: 'operador', roles: ['SUPER_ADMIN'] }, headers: {} });

    expect(saved).toMatchObject({
      dedicacion, dedicacionDisplay: etiqueta, horasAsignables: horasPta, claseDocente, periodoCarga: '2027-1', canalOrigen: 'MODAL',
    });
    expect(response.data).toMatchObject({ dedicacion: etiqueta, horasProgramables: horasPta, claseDocente });
    expect(audit).toHaveBeenCalledWith(manager, expect.objectContaining({
      accion: 'CREAR', canalOrigen: 'MODAL', metadata: expect.objectContaining({
        cambios: expect.objectContaining({
          horasAsignables: { anterior: null, nuevo: horasPta }, claseDocente: { anterior: null, nuevo: claseDocente },
        }),
      }),
    }));
    await expect(service.getById(validManualPayload.documentNumber, '2027-1')).resolves.toMatchObject({
      dedicacion: etiqueta, horas_programables: horasPta, clase_docente: claseDocente, periodo_carga: '2027-1',
    });
  });
});

describe('BancoDocentesService - protecciones de edicion manual', () => {
  const DOCENTE_ID = '11111111-1111-4111-8111-111111111111';

  function buildService(queryResults: any[] = []) {
    const docente = { id: DOCENTE_ID, personaId: 'persona-1', periodoCarga: '2026-2', estado: 'ACTIVO' };
    const docenteRepo = {
      findOne: jest.fn().mockResolvedValue(docente),
      save: jest.fn().mockImplementation(async (value) => value),
    };
    const dataSource = {
      query: jest.fn().mockImplementation(async () => queryResults.shift() || []),
    };
    const service = new BancoDocentesService(
      docenteRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      dataSource as any,
    );
    return { service, dataSource, docenteRepo, docente };
  }

  it('bloquea una edicion sin soporte y justificacion', async () => {
    const { service } = buildService();
    await expect(service.updateDocente(DOCENTE_ID, {})).rejects.toThrow(BadRequestException);
  });

  it('bloquea cualquier intento de modificar la cedula', async () => {
    const { service } = buildService([
      [{ id: 'soporte-1' }],
      [{ document_number: '1020304050' }],
    ]);
    await expect(service.updateDocente(DOCENTE_ID, {
      soporteEdicionId: 'soporte-1',
      justificacionEdicion: 'Correccion de datos',
      documentNumber: '9999999999',
    })).rejects.toThrow(BadRequestException);
  });

  it('acepta la misma cedula con formato visual y exige el soporte otra vez dentro de la transaccion', async () => {
    const { service } = buildService([
      [{ id: 'soporte-1' }],
      [{ document_number: '1020304050' }],
    ]);
    const upsertSpy = jest.spyOn(service, 'upsertDocente').mockResolvedValue({ action: 'update' } as any);

    await expect(service.updateDocente(DOCENTE_ID, {
      soporteEdicionId: 'soporte-1',
      justificacionEdicion: 'Correccion documentada del perfil',
      documentNumber: '1.020.304.050',
      periodoCarga: '2026-2',
    })).resolves.toMatchObject({ action: 'update' });

    expect(upsertSpy).toHaveBeenCalledWith(expect.objectContaining({
      documentNumber: '1020304050',
    }), expect.objectContaining({
      audit: expect.objectContaining({
        soporteId: 'soporte-1',
        requiredSupport: {
          id: 'soporte-1',
          type: 'soporte_edicion_perfil',
          docenteId: DOCENTE_ID,
        },
      }),
    }));
  });

  it('bloquea el cambio de periodo para conservar las relaciones PTA', async () => {
    const { service } = buildService([
      [{ id: 'soporte-1' }],
      [{ document_number: '1020304050' }],
    ]);
    await expect(service.updateDocente(DOCENTE_ID, {
      soporteEdicionId: 'soporte-1',
      justificacionEdicion: 'Correccion de datos',
      documentNumber: '1020304050',
      periodoCarga: '2027-1',
    })).rejects.toThrow(BadRequestException);
  });

  it('impide cambiar el estado mediante la edicion general', async () => {
    const { service } = buildService([
      [{ id: 'soporte-1' }],
      [{ document_number: '1020304050' }],
    ]);
    await expect(service.updateDocente(DOCENTE_ID, {
      soporteEdicionId: 'soporte-1',
      justificacionEdicion: 'Correccion de datos generales',
      documentNumber: '1020304050',
      periodoCarga: '2026-2',
      estado: 'INACTIVO',
    })).rejects.toThrow('Use la accion Activar/Inactivar');
  });

  it('exige soporte y justificacion para activar o inactivar', async () => {
    const { service } = buildService();
    await expect(service.cambiarEstado(DOCENTE_ID, {
      estadoObjetivo: 'INACTIVO',
      justificacion: 'Motivo valido del cambio',
    })).rejects.toThrow(BadRequestException);
  });

  it('cambia solo el perfil del periodo y registra actor, motivo y soporte', async () => {
    const { service, dataSource, docenteRepo, docente } = buildService([[{ id: 'soporte-estado-1' }]]);

    const result = await service.cambiarEstado(DOCENTE_ID, {
      estadoObjetivo: 'INACTIVO',
      justificacion: 'Terminacion de la vinculacion docente',
      soporteId: 'soporte-estado-1',
      actorId: 'usuario-ggp-1',
      periodoCarga: '2026-2',
    });

    expect(result).toMatchObject({ id: DOCENTE_ID, estado: 'INACTIVO', periodoCarga: '2026-2' });
    expect(docente.estado).toBe('INACTIVO');
    expect(docenteRepo.save).toHaveBeenCalledWith(docente);
    expect(dataSource.query).toHaveBeenCalledTimes(2);
    expect(String(dataSource.query.mock.calls[0][0])).not.toContain('UPDATE auth."user"');
    expect(String(dataSource.query.mock.calls[1][0])).toContain('RundAprobacionLog');
    expect(dataSource.query.mock.calls[1][1]).toEqual(expect.arrayContaining([
      'DESACTIVAR',
      'usuario-ggp-1',
      'soporte-estado-1',
      'ACTIVO',
      'INACTIVO',
    ]));
  });

});

describe('BancoDocentesService - consulta por cedula y periodo', () => {
  it('busca por documento y exige coincidencia exacta del periodo solicitado', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([{
        docente_id: 'docente-1',
        persona_id: 'persona-1',
        usuario_id: 'usuario-1',
        documento_identidad: '1020304050',
        nombre_completo: 'MARIA FERNANDA LOPEZ GARCIA',
        periodo_carga: '2026-2',
        estado: 'ACTIVO',
      }]),
    };
    const service = new BancoDocentesService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      dataSource as any,
    );

    const result = await service.getById('1020304050', '2026-2');
    const [sql, params] = dataSource.query.mock.calls[0];

    expect(result).toMatchObject({ documento_identidad: '1020304050', periodoCarga: '2026-2' });
    expect(sql).toContain('UPPER(regexp_replace(BTRIM(documento_identidad)');
    expect(sql).toContain('AND ($2::text IS NULL OR periodo_carga = $2::text)');
    expect(params).toEqual(['1020304050', '2026-2']);
  });

});
