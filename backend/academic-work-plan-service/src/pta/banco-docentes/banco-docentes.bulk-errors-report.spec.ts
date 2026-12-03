import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BancoDocentesService, normalizeBancoDocentePayload, validateBulkDocumentFormat } from './banco-docentes.service';
import { bulkRegistrationTrace } from './rund-registration-history';
import { protectRundBulkResponse } from './banco-docentes-sensitive-data';
import { BancoDocentesController } from './banco-docentes.controller';
import * as xlsx from 'xlsx';

// HU 1355 — migración masiva desde el Excel maestro: cédula inválida y log de errores descargable.
const payloadWith = (doc: string, type?: string) =>
  normalizeBancoDocentePayload({ DOCUMENTO_IDENTIDAD: doc, ...(type ? { TIPO_DOCUMENTO: type } : {}) });

function motivoDe(fn: () => void) {
  try { fn(); } catch (error: any) {
    expect(error).toBeInstanceOf(BadRequestException);
    return error.getResponse();
  }
  return null;
}

describe('HU 1355 - formato de la cédula en la carga masiva', () => {
  it.each(['1020304050', '12345', '12345678901234567890'])('acepta la cédula %s', (doc) => {
    expect(motivoDe(() => validateBulkDocumentFormat(payloadWith(doc)))).toBeNull();
  });

  it('los puntos se ignoran: 1.020.304 es la cédula 1020304', () => {
    const payload = payloadWith('1.020.304');
    expect(payload.documentNumber).toBe('1020304');
    expect(motivoDe(() => validateBulkDocumentFormat(payload))).toBeNull();
  });

  it.each([
    ['1234', 'menos de 5 caracteres'],
    ['123456789012345678901', 'más de 20 caracteres'],
    ['ABC12345', 'letras en una cédula'],
    ['1020 304050', 'espacio intermedio'],
    ['1020-304050', 'guion'],
  ])('rechaza %s (%s) con columna, dato errado y valor esperado', (doc) => {
    const response = motivoDe(() => validateBulkDocumentFormat(payloadWith(doc)));
    expect(response).toEqual(expect.objectContaining({
      columna: 'DOCUMENTO_IDENTIDAD', datoErrado: doc.replace(/\./g, ''), valorEsperado: expect.any(String), message: expect.any(String),
    }));
  });

  it('el pasaporte sí admite letras y números, pero no símbolos', () => {
    expect(motivoDe(() => validateBulkDocumentFormat(payloadWith('AB123456', 'PA')))).toBeNull();
    expect(motivoDe(() => validateBulkDocumentFormat(payloadWith('AB-123456', 'PA')))).not.toBeNull();
  });
});

describe('HU 1355 - la fila inválida se rechaza y el resto sigue', () => {
  it('reporta la fila con cédula inválida como error y procesa las demás', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn(async (callback: any) => callback({ query: jest.fn().mockResolvedValue([]) })),
    };
    const service = Object.create(BancoDocentesService.prototype) as BancoDocentesService;
    (service as any).dataSource = dataSource;
    jest.spyOn(service, 'upsertDocente').mockImplementation(async (row: any) => {
      validateBulkDocumentFormat(normalizeBancoDocentePayload(row));
      return { action: 'insert', docenteId: 'a', sourceRowNumber: row.__sourceRowNumber, fullName: 'Docente' } as any;
    });

    const result = await service.bulkUpsert([
      { DOCUMENTO_IDENTIDAD: '1020304050', __sourceRowNumber: 2 },
      { DOCUMENTO_IDENTIDAD: '12', __sourceRowNumber: 3 },
      { DOCUMENTO_IDENTIDAD: '1.020.304.051', __sourceRowNumber: 4 },
    ], { dryRun: true, periodoCarga: '2026-2' });

    expect(result.created).toBe(2);
    expect(result.errors).toBe(1);
    expect(result.errorDetails[0]).toEqual(expect.objectContaining({
      fila: 3, columna: 'DOCUMENTO_IDENTIDAD', datoErrado: '12', blocking: true,
    }));
  });
});

describe('EFDS-1334 - archivo, previsualización y confirmación de carga', () => {
  it('omite las dos filas guía del Excel en previsualización y en carga definitiva', async () => {
    const documentosEjemplo = ['990000001', '990000002'];
    for (const documento of documentosEjemplo) {
      expect(() => validateBulkDocumentFormat(payloadWith(documento, 'CC'))).not.toThrow();
    }
    const service = {
      bulkUpsert: jest.fn().mockResolvedValue({ total: 1, results: [], errorDetails: [] }),
      logSensitiveResourceAccess: jest.fn().mockResolvedValue(undefined),
    };
    const controller = Object.create(BancoDocentesController.prototype);
    controller.service = service;
    const upload = async (withTeacher: boolean, dryRun: boolean) => {
      const workbook = xlsx.utils.book_new();
      workbook.Props = { Subject: 'RUND - Período 2027-2' };
      const rows = [
        [],
        ['DOCUMENTO_IDENTIDAD', 'NOMBRE_COMPLETO', 'VINCULACION', 'CORREO_INSTITUCIONAL', 'OBSERVACIONES'],
        [documentosEjemplo[0], 'Ana Ejemplo', 'Ocasional', 'rund.plantilla.ejemplo.1@esap.edu.co', 'Ejemplo de plantilla RUND'],
        [documentosEjemplo[1], 'Luis Muestra', 'Carrera1', 'rund.plantilla.ejemplo.2@esap.edu.co', 'Ejemplo de plantilla RUND'],
      ];
      if (withTeacher) rows.push(['1020304050', 'Docente Uno', 'Ocasional', 'docente.uno@esap.edu.co', 'Ejemplo de plantilla RUND']);
      xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(rows), 'CARGA_DOCENTES');
      return controller.bulkUpload({
        buffer: xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
        originalname: 'plantilla.xlsx',
        mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }, {}, { user: { roles: ['SUPER_ADMIN'], userId: 'actor' }, headers: {} }, String(dryRun));
    };

    await expect(upload(false, true)).resolves.toMatchObject({ success: false });
    expect(service.bulkUpsert).not.toHaveBeenCalled();
    for (const dryRun of [true, false]) {
      await expect(upload(true, dryRun)).resolves.toMatchObject({ success: true, data: { total: 1 } });
      expect(service.bulkUpsert).toHaveBeenLastCalledWith([
        expect.objectContaining({ DOCUMENTO_IDENTIDAD: '1020304050', __sourceRowNumber: 5 }),
      ], expect.objectContaining({ dryRun, periodoCarga: '2027-2' }));
    }
  });

  function setup() {
    const service = Object.create(BancoDocentesService.prototype) as BancoDocentesService;
    const manager = { query: jest.fn().mockResolvedValue([]) };
    const committed: string[] = [];
    let pending: string[] = [];
    (service as any).dataSource = {
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn(async (callback) => {
        pending = [];
        const result = await callback(manager);
        committed.push(...pending);
        return result;
      }),
    };
    jest.spyOn(service, 'logSensitiveResourceAccess').mockResolvedValue(undefined);
    jest.spyOn(service, 'upsertDocente').mockImplementation(async (row, options) => {
      const normalized = normalizeBancoDocentePayload(row, options?.bulkImport);
      const documentNumber = normalized.documentNumber!;
      (options?.outerManager ? pending : committed).push(documentNumber);
      return {
        action: 'insert', documentNumber, sourceRowNumber: row.__sourceRowNumber,
        dedicacion: normalized.dedicacion, horasProgramables: normalized.horasAsignables, claseDocente: normalized.claseDocente,
      } as any;
    });

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([['Instrucciones']]), 'DATOS_AUXILIARES');
    const sheet: xlsx.WorkSheet = {};
    xlsx.utils.sheet_add_aoa(sheet, [
      ['RUND 2026-2'],
      ['Documento', 'Nombre', 'Tipo Vinculación', 'Tipo Dedicación', 'Horas Programables (PTA)'],
      ['1020304050', 'Docente Uno', 'Periodo de Prueba', '', 0],
      [],
      ['1020304051', 'Docente Dos', 'Ocasional', 'Tiempo Completo', 720.5],
      ['1020304052', 'Docente Tres', 'Visitante', '', 720],
      ['1020304053', 'Docente Cuatro', 'Ocasional', 'Tiempo Completo', 1200],
      ['1020304054', 'Docente Cinco', 'Ocasional', 'Tiempo Completo', 0],
    ], { origin: 'C5' });
    sheet['!ref'] = 'C5:G12';
    sheet.G9.z = '0';
    sheet.G11.z = '#,##0';
    sheet.G12 = { t: 'e', v: 7, f: '1/0' };
    xlsx.utils.book_append_sheet(workbook, sheet, 'CARGA_DOCENTES');
    const file = {
      buffer: xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
      originalname: 'prueba.xlsx',
      mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    } as Express.Multer.File;
    const controller = Object.create(BancoDocentesController.prototype) as BancoDocentesController;
    (controller as any).service = service;
    const upload = (dryRun: boolean, omit: boolean) => controller.bulkUpload(file, {},
      { user: { userId: 'actor', roles: ['SUPER_ADMIN'] }, headers: {} }, String(dryRun), String(omit));
    return { upload, committed, manager };
  }

  it('valida las horas sin redondear ni interpretar el formato de Excel y conserva las filas originales', async () => {
    const { upload, committed, manager } = setup();
    const result = await upload(true, false);
    expect(result).toMatchObject({ success: true, data: {
      created: 3, errors: 2, soporteCargaMasivaId: null,
      results: [
        { sourceRowNumber: 7, dedicacion: 'HC', horasProgramables: 0, claseDocente: 'CATEDRA' },
        { sourceRowNumber: 10, dedicacion: 'TC', horasProgramables: 720, claseDocente: 'PLANTA' },
        { sourceRowNumber: 11, dedicacion: 'TC', horasProgramables: 1200, claseDocente: 'CATEDRA' },
      ],
      errorDetails: [
        { fila: 9, hoja: 'CARGA_DOCENTES', columna: 'HORAS_PTA', datoErrado: '720.5' },
        { fila: 12, hoja: 'CARGA_DOCENTES', columna: 'HORAS_PTA', datoErrado: '#DIV/0!' },
      ],
    } });
    expect(manager.query).toHaveBeenCalledWith('ROLLBACK TO SAVEPOINT banco_docentes_row_1');
    expect(committed).toEqual([]);
  });

  it('revierte la carga definitiva con errores y solo importa las válidas cuando se solicita', async () => {
    const { upload, committed } = setup();
    await expect(upload(false, false)).resolves.toMatchObject({
      data: { created: 0, errors: 2, importacionBloqueada: true },
    });
    expect(committed).toEqual([]);
    await expect(upload(false, true)).resolves.toMatchObject({
      data: { created: 3, errors: 2, importacionBloqueada: false },
    });
    expect(committed).toEqual(['1020304050', '1020304052', '1020304053']);
  });
});

describe('HU 1355 - log de errores persistido en la trazabilidad', () => {
  const rows = [
    { DOCUMENTO_IDENTIDAD: '1020304050', NOMBRE_COMPLETO: 'Ana Pérez', __sourceRowNumber: 2, PERIODO_CARGA: '2026-2' },
    { DOCUMENTO_IDENTIDAD: '12', NOMBRE_COMPLETO: 'Luis Gómez', __sourceRowNumber: 3, PERIODO_CARGA: '2026-2' },
  ];
  const errors = [{
    fila: 3, row: 3, columna: 'DOCUMENTO_IDENTIDAD', datoErrado: '12', valorEsperado: 'Entre 5 y 20 caracteres',
    mensaje: 'La cédula debe tener entre 5 y 20 caracteres.', data: rows[1],
  }];

  it('guarda fila, cédula, nombre, columna, dato errado, valor esperado y motivo', () => {
    const trace: any = bulkRegistrationTrace(rows, [{ sourceRowNumber: 2, action: 'insert' }], errors);
    expect(trace.errores).toEqual([expect.objectContaining({
      fila: 3, documentoIdentidad: '12', nombre: 'Luis Gómez', columna: 'DOCUMENTO_IDENTIDAD',
      datoErrado: '12', valorEsperado: 'Entre 5 y 20 caracteres', mensaje: 'La cédula debe tener entre 5 y 20 caracteres.',
    })]);
    expect(trace.registros.find((r: any) => r.fila === 3).resultado).toBe('NO_CARGADO');
  });

  it('no guarda `errores` mientras la carga está en proceso (sin resultados todavía)', () => {
    expect((bulkRegistrationTrace(rows) as any).errores).toBeUndefined();
  });

  it('los registros del detalle no incluyen el dato errado (lo ven roles de solo lectura)', () => {
    const trace: any = bulkRegistrationTrace(rows, [], errors);
    expect(JSON.stringify(trace.registros)).not.toContain('datoErrado');
  });
});

describe('HU 1355 - endpoint de lectura del log', () => {
  const build = (queryResult: any[]) => {
    const service = Object.create(BancoDocentesService.prototype) as BancoDocentesService;
    (service as any).dataSource = { query: jest.fn().mockResolvedValue(queryResult) };
    return service;
  };

  it('rechaza un identificador que no es UUID sin consultar la base', async () => {
    const service = build([]);
    await expect(service.getBulkErrors('x')).rejects.toThrow(BadRequestException);
    expect((service as any).dataSource.query).not.toHaveBeenCalled();
  });

  it('404 si la carga no existe', async () => {
    await expect(build([]).getBulkErrors('11111111-1111-4111-8111-111111111111')).rejects.toThrow(NotFoundException);
  });

  it('devuelve null para una carga anterior que no guardó el detalle', async () => {
    expect(await build([{ errores: null }]).getBulkErrors('11111111-1111-4111-8111-111111111111')).toBeNull();
  });

  it('devuelve el arreglo guardado', async () => {
    expect(await build([{ errores: [{ fila: 3 }] }]).getBulkErrors('11111111-1111-4111-8111-111111111111')).toEqual([{ fila: 3 }]);
  });

  it('repara los textos de reportes anteriores al leerlos y conserva el Unicode válido', async () => {
    const stored = { fila: 54, valorEsperado: 'Correo Ãºnico', mensaje: 'José MuÃƒÂ±oz — el correo ya estÃ¡ asociado a GÃ“MEZ.' };
    const service = build([{ errores: [stored] }]);
    await expect(service.getBulkErrors('11111111-1111-4111-8111-111111111111')).resolves.toEqual([
      { fila: 54, valorEsperado: 'Correo único', mensaje: 'José Muñoz — el correo ya está asociado a GÓMEZ.' },
    ]);
    expect(stored.valorEsperado).toBe('Correo Ãºnico');
  });

  it('sin acceso completo enmascara la cédula; con acceso completo la entrega tal cual', () => {
    const detalle = { errorDetails: [{ fila: 3, documentoIdentidad: '1020304050', columna: 'DOCUMENTO_IDENTIDAD', datoErrado: '1020304050', mensaje: 'x 1020304050' }] };
    const parcial: any = protectRundBulkResponse(detalle, false);
    expect(JSON.stringify(parcial)).not.toContain('1020304050');
    const completo: any = protectRundBulkResponse(detalle, true);
    expect(completo.errorDetails[0].documentoIdentidad).toBe('1020304050');
  });
});

describe('HU 1355 - la validación está conectada en upsertDocente (sin mockearlo)', () => {
  // Fila oficial completa: pasa validatePayload y solo deja de pasar si la cédula es inválida.
  const fila = (doc: string) => ({
    DOCUMENTO_IDENTIDAD: doc, TIPO_DOCUMENTO: 'CC', NOMBRE_COMPLETO: 'QA-E2E CABLEADO', GENERO: 'Masculino', SEXO_BIOLOGICO: 'Hombre',
    FECHA_NACIMIENTO: '17/01/1966', CORREO_INSTITUCIONAL: 'qa.e2e.cableado@esap.edu.co', TELEFONO: '3105550100', VINCULACION: 'Ocasional',
    REGIMEN_NORMATIVO: 'Circular Dispositiva 003/2025', HORAS_PTA: '800', TERRITORIAL: 'META', DEDICACION: 'Tiempo Completo',
    DEDICACION_HORAS_SEMANA: '40', CATEGORIA_ESCALAFON: 'Asociado', INICIO_VINCULACION: '20/01/2025', ESTADO_DOCENTE: 'Activo',
    ACTO_ADMINISTRATIVO: 'Resolución DT-11-002 de 2025', NIVEL_FORMACION: 'Maestría', TITULO_PREGRADO: 'Administrador Publico',
    NUCLEO_TEMATICO: 'Labores de docencia', PERFIL_ACADEMICO: 'Administrador Publico', PERIODO_CARGA: '2026-2',
  });
  const SENTINELA = 'LLEGO_A_LA_BASE_DE_DATOS';
  const build = () => {
    const service = Object.create(BancoDocentesService.prototype) as BancoDocentesService;
    // Todo lo que está después de las validaciones toca la base: si se llega aquí, las validaciones pasaron.
    (service as any).getTerritoriales = jest.fn().mockRejectedValue(new Error(SENTINELA));
    return service;
  };

  it.each(['ABC12345', '1234', '99013550X', '123 456 78'])('en la carga masiva rechaza la cédula %s antes de tocar la base', async (doc) => {
    await expect(build().upsertDocente(fila(doc), { bulkImport: true })).rejects.toMatchObject({
      response: expect.objectContaining({ columna: 'DOCUMENTO_IDENTIDAD' }),
    });
  });

  it('en la carga masiva una cédula válida (con puntos) pasa las validaciones y sigue su camino', async () => {
    await expect(build().upsertDocente(fila('990.135.502'), { bulkImport: true })).rejects.toThrow(SENTINELA);
  });

  it('fuera de la carga masiva el formato NO se exige (el alcance es solo el masivo): llega a la base', async () => {
    await expect(build().upsertDocente(fila('ABC12345'), {})).rejects.toThrow(SENTINELA);
  });

  it('rechaza un correo asociado a otro registro y explica qué verificar con texto UTF-8', async () => {
    const service = build();
    jest.mocked(service.getTerritoriales).mockResolvedValue([{ id: '1', nombre: 'META' }] as any);
    const query = jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ owner_id: 'otro' }]);
    await expect(service.upsertDocente(fila('990135502'), { bulkImport: true, outerManager: { query } as any })).rejects.toMatchObject({
      response: expect.objectContaining({
        columna: 'CORREO_INSTITUCIONAL', valorEsperado: 'Correo único',
        message: expect.stringContaining('ya está asociado a otro registro de Personas o Usuarios'),
      }),
    });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('owner_id'), ['qa.e2e.cableado@esap.edu.co', null]);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
