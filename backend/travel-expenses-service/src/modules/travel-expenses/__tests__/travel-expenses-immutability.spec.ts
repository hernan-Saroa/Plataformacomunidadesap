import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { TravelExpensesService } from '../travel-expenses.service';
import { ComisionadoEntity } from '../../../entities/comisionado.entity';
import { SolicitudComisionEntity } from '../../../entities/solicitud-comision.entity';
import { DocumentoSoporteEntity } from '../../../entities/documento-soporte.entity';
import { ConfigService } from '../../config/config.service';
import { TicketsService } from '../../tickets/tickets.service';
import { NotificationClientService } from '../../../common/notification-client.service';

/**
 * Pruebas de inmutabilidad del expediente (RF-LIQ-004).
 *
 * Verifica que una vez el expediente queda en estado SOLICITADO (consolidado),
 * el rol Enlace de Dependencia NO puede subir ni eliminar documentos de
 * soporte (modo "Solo Lectura").
 */
describe('TravelExpensesService — Inmutabilidad del expediente consolidado', () => {
  let service: TravelExpensesService;

  const createModule = (
    overrides: {
      solicitudRepo?: any;
      documentoRepo?: any;
      dataSource?: any;
      configService?: any;
      notificationClient?: any;
      ticketsService?: any;
    } = {},
  ) => {
    const {
      solicitudRepo = { findOne: jest.fn().mockResolvedValue(null) },
      documentoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        save: jest.fn(),
        delete: jest.fn(),
      },
      dataSource = { transaction: jest.fn() },
      configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue(null),
      },
      notificationClient = {
        archiveNotificacionesPorSolicitud: jest
          .fn()
          .mockResolvedValue(undefined),
        deleteNotificacionesPorSolicitud: jest
          .fn()
          .mockResolvedValue(undefined),
        send: jest.fn().mockResolvedValue(undefined),
      },
    } = overrides;

    return Test.createTestingModule({
      providers: [
        TravelExpensesService,
        {
          provide: getRepositoryToken(ComisionadoEntity),
          useValue: { findOne: jest.fn().mockResolvedValue(null) },
        },
        {
          provide: getRepositoryToken(SolicitudComisionEntity),
          useValue: solicitudRepo,
        },
        {
          provide: getRepositoryToken(DocumentoSoporteEntity),
          useValue: documentoRepo,
        },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: ConfigService, useValue: configService },
        {
          provide: NotificationClientService,
          useValue: notificationClient,
        },
        ...(overrides.ticketsService
          ? [{ provide: TicketsService, useValue: overrides.ticketsService }]
          : []),
      ],
    }).compile();
  };

  beforeEach(async () => {
    const module = await createModule();
    service = module.get<TravelExpensesService>(TravelExpensesService);
  });

  it('debe estar definido', () => {
    expect(service).toBeDefined();
  });

  it('debe bloquear la subida de documentos cuando el expediente está SOLICITADO (solo lectura)', async () => {
    const solicitudRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: 'SOLICITADO',
      }),
    };
    const module = await createModule({ solicitudRepo });
    const svc = module.get<TravelExpensesService>(TravelExpensesService);

    await expect(
      svc.subirDocumento('sol-001', {
        tipoDocumento: 'RUT',
        file: {
          originalname: 'rut.pdf',
          mimetype: 'application/pdf',
          filename: 'rut-123.pdf',
        } as any,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('debe permitir la subida de documentos mientras el expediente está RADICADA (antes de consolidar)', async () => {
    const solicitudRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: 'RADICADA',
      }),
    };
    const documentoRepo = {
      create: jest.fn().mockImplementation((ent) => ent),
      save: jest.fn().mockImplementation(async (ent) => ent),
    };
    const module = await createModule({ solicitudRepo, documentoRepo });
    const svc = module.get<TravelExpensesService>(TravelExpensesService);

    const result = await svc.subirDocumento('sol-001', {
      tipoDocumento: 'RUT',
      file: {
        originalname: 'rut.pdf',
        mimetype: 'application/pdf',
        filename: 'rut-123.pdf',
      } as any,
    });

    expect(result.tipoDocumento).toBe('RUT');
    expect(documentoRepo.save).toHaveBeenCalled();
  });

  it('debe bloquear la eliminación de documentos cuando el expediente está SOLICITADO', async () => {
    const solicitudRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: 'SOLICITADO',
      }),
    };
    const documentoRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'doc-1',
        solicitudId: 'sol-001',
        tipoDocumento: 'RUT',
        nombreArchivoSeguro: 'rut-123.pdf',
      }),
    };
    const module = await createModule({ solicitudRepo, documentoRepo });
    const svc = module.get<TravelExpensesService>(TravelExpensesService);

    await expect(svc.eliminarDocumento('sol-001', 'doc-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('debe permitir al analista subir FACTURA (Factura Electrónica) cuando el expediente está SOLICITADO o EN_VERIFICACION (EFDS-1298)', async () => {
    const solicitudRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0007',
        estadoSolicitud: 'SOLICITADO',
      }),
    };
    const documentoRepo = {
      create: jest.fn().mockImplementation((ent) => ent),
      save: jest.fn().mockImplementation(async (ent) => ({ id: 'doc-fac-1', ...ent })),
    };
    const module = await createModule({ solicitudRepo, documentoRepo });
    const svc = module.get<TravelExpensesService>(TravelExpensesService);

    const result = await svc.subirDocumento('sol-001', {
      tipoDocumento: 'FACTURA',
      file: {
        originalname: 'factura_electronica_prueba.pdf',
        mimetype: 'application/pdf',
        filename: 'factura-123.pdf',
      } as any,
    });

    expect(result.tipoDocumento).toBe('FACTURA');
    expect(documentoRepo.save).toHaveBeenCalled();
  });

  it('debe eliminar el CHECK heredado en documentos_soporte.tipo_documento y reintentar al subir FACTURA si Postgres retorna error 23514', async () => {
    const solicitudRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0008',
        estadoSolicitud: 'PENDIENTE',
      }),
    };
    const checkError: any = new Error(
      'new row for relation "documentos_soporte" violates check constraint "documentos_soporte_tipo_documento_check"',
    );
    checkError.code = '23514';

    const documentoRepo = {
      create: jest.fn().mockImplementation((ent) => ent),
      save: jest
        .fn()
        .mockRejectedValueOnce(checkError)
        .mockImplementationOnce(async (ent) => ({ id: 'doc-fac-2', ...ent })),
    };
    const dataSource = {
      query: jest.fn().mockResolvedValue([]),
    };
    const module = await createModule({ solicitudRepo, documentoRepo, dataSource });
    const svc = module.get<TravelExpensesService>(TravelExpensesService);

    const result = await svc.subirDocumento('sol-001', {
      tipoDocumento: 'FACTURA',
      file: {
        originalname: 'factura_electronica_contratista.pdf',
        mimetype: 'application/pdf',
        filename: 'factura-456.pdf',
      } as any,
    });

    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('DROP CONSTRAINT IF EXISTS'),
    );
    expect(documentoRepo.save).toHaveBeenCalledTimes(2);
    expect(result.tipoDocumento).toBe('FACTURA');
  });

  it('debe atribuir tipo y responsable a Subdirección de Gestión Corporativa en obtenerSolicitudesAsignadasAnalista cuando la devolución proviene de Subdirección (EFDS-1298)', async () => {
    const solicitudRepo = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'sol-dev-subdir',
          consecutivoUnico: 'COM-2026-0010',
          estadoSolicitud: 'EN_VERIFICACION',
          revisorControlId: 'usr-control',
          revisorControl: { id: 'usr-control', username: 'control.qa.viaticos@esap.edu.co' },
          fechaSegundaRevision: new Date('2026-11-30T10:00:00Z'),
          autorizadorId: 'usr-subdir',
          fechaAutorizacion: new Date('2026-12-01T14:00:00Z'),
          observacionesAutorizacion: 'Prueba QA Subdirección: corregir ruta',
          motivoDevolucion: 'Prueba QA Subdirección: corregir ruta',
        },
      ]),
    };
    const dataSource = {
      query: jest.fn().mockResolvedValue([
        {
          solicitud_id: 'sol-dev-subdir',
          estado_anterior: 'EN_AUTORIZACION',
          estado_nuevo: 'EN_VERIFICACION',
          comentarios: 'Devuelta por Subdirección de Gestión Corporativa: Prueba QA Subdirección: corregir ruta',
          creado_en: '2026-12-01T14:00:00.000Z',
          usuario_id: 'usr-subdir',
          usuario_nombre: 'Subdirección Gestión Corporativa',
          usuario_email: 'subdireccion.qa@esap.edu.co',
          usuario_username: 'subdireccion.qa@esap.edu.co',
        },
      ]),
    };

    const module = await createModule({ solicitudRepo, dataSource });
    const svc = module.get<TravelExpensesService>(TravelExpensesService);

    const res: any[] = await svc.obtenerSolicitudesAsignadasAnalista('usr-analista');
    expect(res).toHaveLength(1);
    expect(res[0].origenDevolucion).toBe('SUBDIRECCION');
    expect(res[0].tipoDevolucion).toBe('Devuelta por Subdirección de Gestión Corporativa');
    expect(res[0].responsableDevolucionNombre).toBe('Subdirección Gestión Corporativa');
  });

  it('NO exige FACTURA en validarChecklistCompleto cuando el contratista tiene obligacion_tributaria=false (EFDS-1298 CP-01)', async () => {
    const configService = {
      obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
        documentos: [
          { tipoRequisito: 'OBLIGATORIO', tipoDocumentoSoporte: { codigo: 'RUT' } },
          { tipoRequisito: 'OBLIGATORIO', tipoDocumentoSoporte: { codigo: 'FACTURA' } },
        ],
      }),
    };
    const module = await createModule({ configService });
    const svc = module.get<TravelExpensesService>(TravelExpensesService) as any;

    const docsSinFactura = [
      { tipoDocumento: 'RUT', tipoMime: 'application/pdf' },
    ];

    // Sin obligación de facturación electrónica -> NO exige FACTURA
    const resNoFact = await svc.validarChecklistCompleto('CONTRATISTA', docsSinFactura, false);
    expect(resNoFact.faltantes).toEqual([]);

    // Con obligación de facturación electrónica -> SÍ exige FACTURA
    const resSiFact = await svc.validarChecklistCompleto('CONTRATISTA', docsSinFactura, true);
    expect(resSiFact.faltantes).toEqual(['FACTURA']);

    // Resuelve correctamente esSolicitudFacturadorElectronico dando prioridad a obligacion_tributaria=false sobre comisionado.esFacturadorElectronico=true
    expect(
      svc.esSolicitudFacturadorElectronico(
        { consultaRutFacturador: false, camposAdicionales: { obligacion_tributaria: false } },
        { esFacturadorElectronico: true },
      ),
    ).toBe(false);
    expect(
      svc.esSolicitudFacturadorElectronico(
        { consultaRutFacturador: false, camposAdicionales: { obligacion_tributaria: true } },
        { esFacturadorElectronico: false },
      ),
    ).toBe(true);
  });

  it('bloquea envío a firmas si un tramo aéreo del itinerario es ruta corta restringida sin excepción RUTA_CORTA registrada (EFDS-1289)', async () => {
    const ticketsService = {
      validarTiquete: jest.fn(async (dto: any) => ({
        is_valid: !(dto.origenCiudad === 'Ibagué' && dto.destinoCiudad === 'Bogotá D.C.'),
        requires_route_exception: dto.origenCiudad === 'Ibagué' && dto.destinoCiudad === 'Bogotá D.C.',
        requires_budget_exception: false,
        force_land_transport: false,
      })),
      obtenerExcepcionesPorSolicitud: jest.fn(),
    };
    const module = await createModule({ ticketsService });
    const svc = module.get<TravelExpensesService>(TravelExpensesService) as any;

    const solicitudMultiruta = {
      id: 'sol-1289-srv',
      idDependencia: 1,
      tipoComision: 'MIXTO',
      requiereTiquetes: false,
      itinerario: [
        { orden: 1, origenCiudad: 'Bogotá D.C.', destinoCiudad: 'Villavicencio', tipoTransporte: 'TERRESTRE' },
        { orden: 2, origenCiudad: 'Villavicencio', destinoCiudad: 'Ibagué', tipoTransporte: 'TERRESTRE' },
        { orden: 3, origenCiudad: 'Ibagué', destinoCiudad: 'Bogotá D.C.', tipoTransporte: 'AEREO' },
      ],
    };

    // Sin excepción registrada -> bloquea con BadRequestException
    ticketsService.obtenerExcepcionesPorSolicitud.mockResolvedValueOnce([]);
    await expect(svc.validarExcepcionRutaRestringida(solicitudMultiruta)).rejects.toThrow(
      /ruta corta restringida y no cuenta con una excepción registrada/i,
    );

    // Con excepción RUTA_CORTA válida -> permite continuar
    ticketsService.obtenerExcepcionesPorSolicitud.mockResolvedValueOnce([
      {
        tipoExcepcion: 'RUTA_CORTA',
        numeroDocumentoSoporte: 'RESOLUCION QA 1289-2026',
        documentoSoporteUrl: '/uploads/sol-1289-srv/Excepcion_ruta_QA_1289.pdf',
      },
    ]);
    await expect(svc.validarExcepcionRutaRestringida(solicitudMultiruta)).resolves.toBeUndefined();
  });
});
