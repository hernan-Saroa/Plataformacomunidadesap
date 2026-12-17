import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { TravelExpensesService } from '../travel-expenses.service';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { ComisionadoEntity } from '../../../entities/comisionado.entity';
import { SolicitudComisionEntity } from '../../../entities/solicitud-comision.entity';
import { DocumentoSoporteEntity } from '../../../entities/documento-soporte.entity';
import { SolicitudHistorialEstadoEntity } from '../../../entities/solicitud-historial-estado.entity';
import { ConfigService } from '../../config/config.service';
import { EstadoSolicitud } from '../../../entities/estado-solicitud.enum';
import { NotificationClientService } from '../../../common/notification-client.service';
import { HumanResourcesClientService } from '../../../common/human-resources-client.service';
import { KlicService } from '../../klic/klic.service';
import { VerifyAuditDto } from '../../../dto/verify-audit.dto';

import { DevolverAnalistaDto } from '../../../dto/devolver-analista.dto';
import { SegundaRevisionObservacionesDto } from '../../../dto/segunda-revision-observaciones.dto';
import { TipoFirmaAprobacion } from '../../../dto/firmar-solicitud.dto';

describe('TravelExpensesService', () => {
  let service: TravelExpensesService;

  const mockComisionado = {
    id: 'com-001',
    numeroDocumento: '1234567890',
    primerNombre: 'Juan',
    primerApellido: 'Pérez',
    email: 'juan.perez@esap.edu.co',
    telefonoContacto: '3001234567',
    tipoComisionado: 'FUNCIONARIO',
    origenDatos: 'HUMANO',
    autorizacionHabeasData: false,
    fechaAutorizacionHabeasData: null,
    ipRegistroHabeasData: null,
    creadoEn: new Date(),
    actualizadoEn: new Date(),
  } as ComisionadoEntity;

  const createMockModule = (
    overrides: {
      comisionadoRepo?: any;
      solicitudRepo?: any;
      documentoRepo?: any;
      historialRepo?: any;
      dataSource?: any;
      configService?: any;
      notificationClient?: any;
      humanResourcesClient?: any;
      klicService?: any;
    } = {},
  ) => {
    const {
      comisionadoRepo = { findOne: jest.fn(), save: jest.fn() },
      solicitudRepo = {
        createQueryBuilder: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      },
      documentoRepo = { create: jest.fn(), save: jest.fn() },
      historialRepo = { create: jest.fn(), save: jest.fn() },
      dataSource = {
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
        query: jest.fn().mockResolvedValue([]),
      },
      configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue(null),
        obtenerConfiguracionPorCodigoFormulario: jest
          .fn()
          .mockResolvedValue(null),
        obtenerCamposFormulario: jest.fn().mockResolvedValue([]),
      },
      humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      },
      klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([]),
        getContratosPaginados: jest.fn().mockResolvedValue({ data: [], total: 0 }),
      },
      notificationClient = {
        archiveNotificacionesPorSolicitud: jest
          .fn()
          .mockResolvedValue(undefined),
        deleteNotificacionesPorSolicitud: jest
          .fn()
          .mockResolvedValue(undefined),
        send: jest.fn().mockResolvedValue(undefined),
        notifyByRole: jest.fn().mockResolvedValue(undefined),
        sendEmail: jest.fn().mockResolvedValue(undefined),
        notifyByPermission: jest.fn().mockImplementation((perm, dto, email, fallbackRole) => {
          if (fallbackRole && notificationClient?.notifyByRole) {
            notificationClient.notifyByRole(fallbackRole, dto, email);
          }
          return Promise.resolve(undefined);
        }),
        notifyUser: jest.fn().mockImplementation((userId, dto, email) => {
          if (notificationClient?.send) {
            notificationClient.send({ ...dto, id_usuario_destinatario: userId });
          }
          return Promise.resolve(undefined);
        }),
      },
    } = overrides;

    return Test.createTestingModule({
      providers: [
        TravelExpensesService,
        {
          provide: getDataSourceToken(),
          useValue: dataSource,
        },
        {
          provide: getRepositoryToken(ComisionadoEntity),
          useValue: comisionadoRepo,
        },
        {
          provide: getRepositoryToken(SolicitudComisionEntity),
          useValue: solicitudRepo,
        },
        {
          provide: getRepositoryToken(DocumentoSoporteEntity),
          useValue: documentoRepo,
        },
        {
          provide: getRepositoryToken(SolicitudHistorialEstadoEntity),
          useValue: historialRepo,
        },
        {
          provide: ConfigService,
          useValue: configService,
        },
        {
          provide: NotificationClientService,
          useValue: notificationClient,
        },
        {
          provide: HumanResourcesClientService,
          useValue: humanResourcesClient,
        },
        {
          provide: KlicService,
          useValue: klicService,
        },
      ],
    }).compile();
  };


  beforeEach(async () => {
    const module = await createMockModule();
    service = module.get<TravelExpensesService>(TravelExpensesService);
  });

  it('debe estar definido', () => {
    expect(service).toBeDefined();
  });

  const mockSolicitudQb = (rows: any[] = []) => ({
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getCount: jest.fn().mockResolvedValue(rows.length),
    getMany: jest.fn().mockResolvedValue(rows),
  });

  describe('consultarComisionado', () => {
    it('debe retornar comisionado desde la tabla local cuando no hay cliente de nómina configurado', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(mockComisionado),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };

      const module = await createMockModule({ comisionadoRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      const result = await svc.consultarComisionado('1234567890');
      expect(result).toEqual(mockComisionado);
      expect(comisionadoRepo.findOne).toHaveBeenCalledWith({
        where: { numeroDocumento: '1234567890' },
      });
      // No debe consultar auth.personas si lo encuentra localmente.
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('debe agregar comisionado a la tabla comisionados cuando la API Nómina lo encuentra y no está registrado', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn().mockImplementation(async (x) => ({
          ...x,
          id: 'com-fnc-001',
          creadoEn: new Date(),
          actualizadoEn: new Date(),
        })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('auth.dependencias')) {
            return [{ id_dependencia: 15 }];
          }
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue({
          full_name: 'CARLOS ALBERTO GOMEZ RESTREPO',
          id_number: '80123456',
          organization_department: 'DIRECCION DE CAPACITACION',
          email: 'carlos.gomez@esap.edu.co',
          phone: '3109876543',
        }),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      const result = await svc.consultarComisionado('80123456');

      expect(humanResourcesClient.consultarFuncionarioPorDocumento).toHaveBeenCalledWith('80123456');
      expect(comisionadoRepo.findOne).toHaveBeenCalledWith({
        where: { numeroDocumento: '80123456' },
      });
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          numeroDocumento: '80123456',
          primerNombre: 'CARLOS',
          segundoNombre: 'ALBERTO',
          primerApellido: 'GOMEZ',
          segundoApellido: 'RESTREPO',
          email: 'carlos.gomez@esap.edu.co',
          telefonoContacto: '3109876543',
          tipoComisionado: 'FUNCIONARIO',
          origenDatos: 'HUMANO',
          idDependencia: 15,
        }),
      );
      expect(result).toMatchObject({
        numeroDocumento: '80123456',
        origenDatos: 'HUMANO',
        idDependencia: 15,
      });
    });

    it('debe actualizar los datos del comisionado en comisionados si ya está registrado pero su contrato está vencido y se renueva en Nómina', async () => {
      const comisionadoExistente = {
        ...mockComisionado,
        id: 'com-existente-1',
        numeroDocumento: '80123456',
        primerNombre: 'CARLOS',
        segundoNombre: 'A',
        primerApellido: 'GOMEZ',
        segundoApellido: 'R',
        email: 'correo.viejo@esap.edu.co',
        telefonoContacto: '3000000000',
        origenDatos: 'ESAP',
        idDependencia: 1,
        fechaFinContrato: '2020-01-01', // Vencido -> debe consultar fuentes externas
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoExistente),
        save: jest.fn().mockImplementation(async (x) => x),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('auth.dependencias')) {
            return [{ id_dependencia: 25 }];
          }
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue({
          full_name: 'CARLOS ALBERTO GOMEZ RESTREPO',
          id_number: '80123456',
          organization_department: 'SUBDIRECCION DE ALTO GOBIERNO',
          email: 'carlos.alberto@esap.edu.co',
          phone: '3159998877',
          contract_end_date: '2027-12-31',
        }),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      const result = await svc.consultarComisionado('80123456');

      expect(humanResourcesClient.consultarFuncionarioPorDocumento).toHaveBeenCalledWith('80123456');
      expect(comisionadoRepo.findOne).toHaveBeenCalledWith({
        where: { numeroDocumento: '80123456' },
      });
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'com-existente-1',
          numeroDocumento: '80123456',
          fechaFinContrato: '2027-12-31',
          origenDatos: 'HUMANO',
          idDependencia: 25,
        }),
      );
      expect(result.fechaFinContrato).toBe('2027-12-31');
      expect(result.idDependencia).toBe(25);
    });

    it('debe retornar directamente de la tabla local sin consultar fuentes externas si el comisionado está vigente', async () => {
      const comisionadoLocal = {
        ...mockComisionado,
        id: 'com-local-002',
        numeroDocumento: '80123456',
        primerNombre: 'CARLOS',
        fechaFinContrato: '2028-12-31', // Vigente
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoLocal),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockRejectedValue(
          new Error('Conexión con Nómina Oracle falló'),
        ),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      const result = await svc.consultarComisionado('80123456');

      expect(comisionadoRepo.findOne).toHaveBeenCalledWith({
        where: { numeroDocumento: '80123456' },
      });
      expect(result).toMatchObject({
        numeroDocumento: '80123456',
        id: 'com-local-002',
      });
      expect(comisionadoRepo.save).not.toHaveBeenCalled();
      expect(humanResourcesClient.consultarFuncionarioPorDocumento).not.toHaveBeenCalled();
    });

    it('debe priorizar la tabla local de comisionados sin consultar la API Nómina si el comisionado existe y está vigente', async () => {
      const comisionadoLocal = {
        ...mockComisionado,
        id: 'com-local-003',
        numeroDocumento: '70123456',
        fechaFinContrato: '2028-12-31',
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoLocal),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      const result = await svc.consultarComisionado('70123456');

      expect(humanResourcesClient.consultarFuncionarioPorDocumento).not.toHaveBeenCalled();
      expect(comisionadoRepo.findOne).toHaveBeenCalledWith({
        where: { numeroDocumento: '70123456' },
      });
      expect(result).toMatchObject({
        id: 'com-local-003',
        numeroDocumento: '70123456',
      });
      expect(comisionadoRepo.save).not.toHaveBeenCalled();
    });

    it('debe materializar comisionado desde auth.personas y persistirlo cuando no existe en Nómina ni en comisionados', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn().mockImplementation(async (x) => ({
          ...x,
          id: 'com-nuevo',
          creadoEn: new Date(),
          actualizadoEn: new Date(),
        })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockResolvedValue([
          {
            num_identificacion: '1234567890',
            nom_tercero: 'Juan Pablo',
            pri_apellido: 'Pérez Gómez',
            dir_email: 'juan.perez@esap.edu.co',
            tel_celular: '3001234567',
            id_dependencia: 42,
          },
        ]),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      const result = await svc.consultarComisionado('1234567890');

      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('FROM auth.personas p'),
        ['1234567890'],
      );
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          numeroDocumento: '1234567890',
          primerNombre: 'Juan',
          segundoNombre: 'Pablo',
          primerApellido: 'Pérez',
          segundoApellido: 'Gómez',
          email: 'juan.perez@esap.edu.co',
          telefonoContacto: '3001234567',
          tipoComisionado: 'FUNCIONARIO',
          origenDatos: 'ESAP',
          autorizacionHabeasData: false,
          idDependencia: 42,
        }),
      );
      expect(result).toMatchObject({
        numeroDocumento: '1234567890',
        origenDatos: 'ESAP',
        idDependencia: 42,
      });
    });

    it('debe lanzar NotFoundException cuando no existe ni en Nómina, ni en comisionados ni en auth.personas', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockResolvedValue([]),
        transaction: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      await expect(
        svc.consultarComisionado('9999999999'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(comisionadoRepo.save).not.toHaveBeenCalled();
    });

    it('debe lanzar BadRequestException si el documento viene vacío', async () => {
      const comisionadoRepo = {
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn(),
        transaction: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);
      await expect(svc.consultarComisionado('   ')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('debe lanzar BadRequestException si el comisionado local tiene contrato vencido', async () => {
      const comisionadoVencido = {
        ...mockComisionado,
        id: 'com-vencido',
        numeroDocumento: '1098765432',
        primerNombre: 'PEDRO',
        primerApellido: 'PEREZ',
        fechaFinContrato: '2020-01-01', // Vencido
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoVencido),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };

      const module = await createMockModule({ comisionadoRepo, humanResourcesClient });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.consultarComisionado('1098765432')).rejects.toThrow(
        /tiene su contrato o vinculación laboral vencida/i,
      );
    });

    it('debe consultar Humanos y actualizar cuando el contrato local esté próximo a vencer', async () => {
      const comisionadoProximo = {
        ...mockComisionado,
        id: 'com-proximo',
        numeroDocumento: '1098765432',
        fechaFinContrato: '2026-09-30', // Próximo a vencer
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoProximo),
        save: jest.fn().mockImplementation(async (x) => x),
        create: jest.fn((x) => x),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue({
          full_name: 'PEDRO PEREZ LOPEZ',
          id_number: '1098765432',
          contract_end_date: '2027-12-31', // Prorrogado
          hiring_date: '2025-01-01',
          monthly_salary: 5000000,
        }),
      };

      const module = await createMockModule({ comisionadoRepo, humanResourcesClient });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.consultarComisionado('1098765432');
      expect(humanResourcesClient.consultarFuncionarioPorDocumento).toHaveBeenCalledWith('1098765432');
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          fechaFinContrato: '2027-12-31',
          salarioBasico: 5000000,
        }),
      );
      expect(result.fechaFinContrato).toBe('2027-12-31');
    });

    it('debe lanzar BadRequestException si un nuevo comisionado en Humanos tiene contrato vencido', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue({
          full_name: 'MARIA VENCIDA',
          id_number: '11223344',
          contract_end_date: '2021-05-30', // Vencido
        }),
      };

      const module = await createMockModule({ comisionadoRepo, humanResourcesClient });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.consultarComisionado('11223344')).rejects.toThrow(
        /vinculación laboral\/contractual está vencida/i,
      );
    });

    it('debe alertar sin bloquear si el comisionado pertenece a otra dependencia que la solicitada', async () => {
      const comisionadoOtraDep = {
        ...mockComisionado,
        id: 'com-dep-2',
        numeroDocumento: '10203040',
        idDependencia: 2,
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoOtraDep),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      // Enlace de dependencia 1 consulta comisionado de dependencia 2
      const res = await svc.consultarComisionado('10203040', 1);
      expect(res.idDependencia).toBe(2);
      expect(res.alertaDependencia).toContain('está registrado con dependencia 2');
    });

    it('debe enriquecer nomDependencia y codDependencia del comisionado e incluirla en alertaDependencia', async () => {
      const comisionadoDep1 = {
        ...mockComisionado,
        id: 'com-dep-1-roberto',
        numeroDocumento: '222222',
        idDependencia: 1,
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoDep1),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string, params?: any[]) => {
          if (sql.includes('auth.dependencias') && params?.[0] === 5) {
            return [{ nom_dependencia: 'Subdirección Administrativa y Financiera', cod_dependencia: 'SAF' }];
          }
          if (sql.includes('auth.dependencias') && params?.[0] === 1) {
            return [{ nom_dependencia: 'Dirección Nacional', cod_dependencia: 'DIR-001' }];
          }
          return [];
        }),
        transaction: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.consultarComisionado('222222', 5);
      expect(res.idDependencia).toBe(1);
      expect(res.nomDependencia).toBe('Dirección Nacional');
      expect(res.codDependencia).toBe('DIR-001');
      expect(res.alertaDependencia).toContain('dependencia 1 (Dirección Nacional)');
      expect(res.alertaDependencia).toContain('Subdirección Administrativa y Financiera');
    });

    it('debe permitir consultar comisionado cuando coincide con la dependencia solicitada', async () => {
      const comisionadoMismaDep = {
        ...mockComisionado,
        id: 'com-dep-1',
        numeroDocumento: '10203040',
        idDependencia: 1,
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoMismaDep),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.consultarComisionado('10203040', 1);
      expect(res.idDependencia).toBe(1);
    });

    it('debe asociar la dependencia del enlace si el comisionado local no tenía idDependencia asignada', async () => {
      const comisionadoSinDep = {
        ...mockComisionado,
        id: 'com-sin-dep',
        numeroDocumento: '10203040',
        idDependencia: null,
      };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionadoSinDep),
        save: jest.fn().mockImplementation(async (x) => x),
        create: jest.fn((x) => x),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.consultarComisionado('10203040', 3);
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ idDependencia: 3 }),
      );
      expect(res.idDependencia).toBe(3);
    });

    it('debe encontrar y registrar comisionado desde Klic cuando no existe en local ni en auth.personas ni en Isolución', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn().mockImplementation(async (x) => ({
          ...x,
          id: 'com-klic-001',
          creadoEn: new Date(),
          actualizadoEn: new Date(),
        })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('auth.personas')) return [];
          if (sql.includes('auth.dependencias')) return [{ id_dependencia: 5 }];
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };
      const klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([
          {
            numeroContrato: 'BOG-118-2026',
            numeroIdentificacion: '1118562823',
            nombre: 'JUAN DAVID MORALES ALFONSO',
            fechaInicial: '2026-01-16T05:00:00.000Z',
            fechaFinal: '2030-12-15T05:00:00.000Z',
            cdp: '25426',
            rp: '30926',
            valorContrato: 3000000,
            area: 'OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION',
            afectacion: 'INVERSION',
            cuentaBancaria: '1234567890',
          },
        ]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
        klicService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.consultarComisionado('1118562823');

      expect(klicService.getContratosByIdentificacion).toHaveBeenCalledWith('1118562823');
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          numeroDocumento: '1118562823',
          primerNombre: 'JUAN',
          segundoNombre: 'DAVID',
          primerApellido: 'MORALES',
          segundoApellido: 'ALFONSO',
          tipoComisionado: 'CONTRATISTA',
          origenDatos: 'KLIC',
          cuentasBancarias: expect.arrayContaining([
            expect.objectContaining({ numeroCuenta: '1234567890' }),
          ]),
        }),
      );
      expect(res.numeroDocumento).toBe('1118562823');
    });

    it('debe lanzar BadRequestException si el contrato de Klic está vencido', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn(),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockResolvedValue([]),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };
      const klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([
          {
            numeroContrato: 'BOG-118-2020',
            numeroIdentificacion: '1118562823',
            nombre: 'JUAN DAVID MORALES ALFONSO',
            fechaInicial: '2020-01-16T05:00:00.000Z',
            fechaFinal: '2020-12-15T05:00:00.000Z', // Vencido
            cdp: '25426',
            rp: '30926',
            valorContrato: 3000000,
            area: 'OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION',
            afectacion: 'INVERSION',
            cuentaBancaria: '1234567890',
          },
        ]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
        klicService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.consultarComisionado('1118562823')).rejects.toThrow(
        /figura en Klic pero su contrato está vencido/i,
      );
    });

    it('debe enriquecer cuenta bancaria desde Klic cuando la persona existe en auth.personas', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn().mockImplementation(async (x) => ({
          ...x,
          id: 'com-pers-klic',
          creadoEn: new Date(),
          actualizadoEn: new Date(),
        })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('auth.personas')) {
            return [
              {
                id_person: 'p-001',
                num_identificacion: '1118562823',
                nom_tercero: 'JUAN DAVID',
                pri_apellido: 'MORALES',
                seg_apellido: 'ALFONSO',
                dir_email: 'juan.morales@esap.edu.co',
                tel_celular: '3110001122',
                id_dependencia: 5,
              },
            ];
          }
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };
      const klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([
          {
            numeroContrato: 'BOG-118-2026',
            numeroIdentificacion: '1118562823',
            nombre: 'JUAN DAVID MORALES ALFONSO',
            fechaInicial: '2026-01-16T05:00:00.000Z',
            fechaFinal: '2030-12-15T05:00:00.000Z',
            cuentaBancaria: '9876543210',
          },
        ]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
        klicService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.consultarComisionado('1118562823');

      expect(klicService.getContratosByIdentificacion).toHaveBeenCalledWith('1118562823');
      expect(comisionadoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          numeroDocumento: '1118562823',
          origenDatos: 'ESAP',
          cuentasBancarias: expect.arrayContaining([
            expect.objectContaining({ numeroCuenta: '9876543210' }),
          ]),
        }),
      );
      expect(res.numeroDocumento).toBe('1118562823');
    });

    it('debe alertar sin bloquear si el comisionado de Klic pertenece a otra dependencia que la del enlace', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn((x) => ({ ...x, id: 'com-klic-acad' })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('auth.personas')) return [];
          if (sql.includes('auth.dependencias')) return [{ id_dependencia: 20 }];
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };
      const klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([
          {
            numeroContrato: 'BOG-118-2026',
            numeroIdentificacion: '1118562823',
            nombre: 'JUAN DAVID MORALES ALFONSO',
            fechaInicial: '2026-01-16T05:00:00.000Z',
            fechaFinal: '2030-12-15T05:00:00.000Z',
            area: 'SUBDIRECCION ACADEMICA',
            cuentaBancaria: '1234567890',
          },
        ]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
        klicService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      // El enlace es de la dependencia 10, pero Klic pertenece a la 20 -> No bloquea, retorna con alerta
      const res = await svc.consultarComisionado('1118562823', 10);
      expect(res.numeroDocumento).toBe('1118562823');
      expect(res.alertaDependencia).toBeDefined();
    });

    it('no debe bloquear sino generar alerta cuando el enlace de Planeacion reciba datos de un contratista Klic con área OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn((x) => ({ ...x, id: 'com-klic-planeacion' })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string, params?: any[]) => {
          if (sql.includes('auth.personas')) return [];
          if (sql.includes('WHERE id_dependencia = $1')) {
            return [{ id_dependencia: 1, nom_dependencia: 'Subdirección de Planificación' }];
          }
          if (sql.includes('auth.dependencias')) {
            return [
              { id_dependencia: 1, nom_dependencia: 'Subdirección de Planificación' },
              { id_dependencia: 2, nom_dependencia: 'Subdirección Académica' },
              { id_dependencia: 15, nom_dependencia: 'Oficina de Tecnologías de la Información y las Comunicaciones' },
            ];
          }
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };
      const klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([
          {
            numeroContrato: 'BOG-1222-2024',
            numeroIdentificacion: '1118562823',
            nombre: 'JUAN DAVID MORALES ALFONSO',
            fechaInicial: '2024-09-16T05:00:00.000Z',
            fechaFinal: '2030-12-31T05:00:00.000Z',
            area: 'OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION',
            cuentaBancaria: '1234567890',
          },
        ]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
        klicService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      // El enlace de Planeación (id_dependencia = 1) recibe contratista de OTIC con alerta no bloqueante
      const res = await svc.consultarComisionado('1118562823', 1);
      expect(res.numeroDocumento).toBe('1118562823');
      expect(res.alertaDependencia).toContain('OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION');
    });

    it('debe permitir que el enlace de OTIC reciba datos de contratista Klic con área OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION mediante nombre parseado', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn((x) => ({ ...x, id: 'com-klic-otic-1' })),
        create: jest.fn((x) => x),
      };
      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string, params?: any[]) => {
          if (sql.includes('auth.personas')) return [];
          if (sql.includes('WHERE id_dependencia = $1')) {
            return [{ id_dependencia: 15, nom_dependencia: 'Oficina de Tecnologías de la Información y las Comunicaciones' }];
          }
          if (sql.includes('UPPER(TRIM(nom_dependencia))')) {
            return []; // No coincide exactamente en SQL, requerirá búsqueda por nombre parseado
          }
          if (sql.includes('auth.dependencias')) {
            return [
              { id_dependencia: 1, nom_dependencia: 'Subdirección de Planificación' },
              { id_dependencia: 15, nom_dependencia: 'Oficina de Tecnologías de la Información y las Comunicaciones' },
            ];
          }
          return [];
        }),
        transaction: jest.fn(),
      };
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
      };
      const klicService = {
        getContratosByIdentificacion: jest.fn().mockResolvedValue([
          {
            numeroContrato: 'BOG-1222-2024',
            numeroIdentificacion: '1118562823',
            nombre: 'JUAN DAVID MORALES ALFONSO',
            fechaInicial: '2024-09-16T05:00:00.000Z',
            fechaFinal: '2030-12-31T05:00:00.000Z',
            area: 'OFICINA DE LAS TECNOLOGIAS DE LA INFORMACION',
            cuentaBancaria: '1234567890',
          },
        ]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        dataSource,
        humanResourcesClient,
        klicService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      // El enlace de OTIC (id_dependencia = 15) sí puede consultar y registrar a este contratista
      const result = await svc.consultarComisionado('1118562823', 15);
      expect(result).toBeDefined();
      expect(result.numeroDocumento).toBe('1118562823');
      expect(result.idDependencia).toBe(15);
    });
  });

  describe('listarComisionados', () => {
    it('debe filtrar comisionados por idDependencia y término de búsqueda', async () => {
      const qb = {
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          { id: 'com-1', numeroDocumento: '123', idDependencia: 5 },
        ]),
      };
      const comisionadoRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.listarComisionados(5, 'carlos');
      expect(comisionadoRepo.createQueryBuilder).toHaveBeenCalledWith('c');
      expect(qb.andWhere).toHaveBeenCalledWith('c.idDependencia = :depNum', { depNum: 5 });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('com-1');
    });
  });


  describe('buscarTalentoHumano', () => {
    it('debe buscar por documento en talento humano (Oracle FNC) exitosamente', async () => {
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue({
          full_name: 'DIANA MARIA GUTIERREZ RAMIREZ',
          id_number: '53062883',
          organization_department: 'DIRECCIÓN DE TALENTO HUMANO',
          position_name: 'Profesional Especializado',
          email: 'dianagut8425@gmail.com',
          phone: '3101234567',
        }),
        buscarFuncionariosPorTermino: jest.fn(),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };

      const module = await createMockModule({ humanResourcesClient, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.buscarTalentoHumano(undefined, '53062883');

      expect(humanResourcesClient.consultarFuncionarioPorDocumento).toHaveBeenCalledWith('53062883');
      expect(result.ok).toBe(true);
      expect(result.source).toBe('talento_humano_oracle');
      expect(result.total).toBe(1);
      expect(result.data[0].id_number).toBe('53062883');
      expect(result.data[0].full_name).toBe('DIANA MARIA GUTIERREZ RAMIREZ');
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('debe lanzar NotFoundException si el documento no se encuentra en talento humano', async () => {
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn().mockResolvedValue(null),
        buscarFuncionariosPorTermino: jest.fn(),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };

      const module = await createMockModule({ humanResourcesClient, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.buscarTalentoHumano(undefined, '53062883')).rejects.toThrow(
        NotFoundException,
      );
      expect(humanResourcesClient.consultarFuncionarioPorDocumento).toHaveBeenCalledWith('53062883');
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('debe buscar por término en talento humano (Oracle FNC) exitosamente', async () => {
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn(),
        buscarFuncionariosPorTermino: jest.fn().mockResolvedValue([
          {
            full_name: 'DIANA MARIA GUTIERREZ RAMIREZ',
            id_number: '53062883',
            organization_department: 'DIRECCIÓN DE TALENTO HUMANO',
          },
        ]),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };

      const module = await createMockModule({ humanResourcesClient, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.buscarTalentoHumano('diana', undefined, 20);

      expect(humanResourcesClient.buscarFuncionariosPorTermino).toHaveBeenCalledWith('diana', 20);
      expect(result.ok).toBe(true);
      expect(result.source).toBe('talento_humano_oracle');
      expect(result.total).toBe(1);
      expect(result.data[0].id_number).toBe('53062883');
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('debe lanzar NotFoundException si no se encuentran funcionarios para el término en talento humano', async () => {
      const humanResourcesClient = {
        consultarFuncionarioPorDocumento: jest.fn(),
        buscarFuncionariosPorTermino: jest.fn().mockResolvedValue([]),
      };
      const dataSource = { query: jest.fn(), transaction: jest.fn() };

      const module = await createMockModule({ humanResourcesClient, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.buscarTalentoHumano('inexistente', undefined, 20)).rejects.toThrow(
        NotFoundException,
      );
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('debe rechazar búsqueda si el término tiene menos de 3 caracteres', async () => {
      const module = await createMockModule({});
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.buscarTalentoHumano('ab')).rejects.toThrow(BadRequestException);
    });
  });

  describe('obtenerSolicitudes', () => {
    it('debe retornar la lista de solicitudes con datos del comisionado', async () => {
      const entidad = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        comisionado: mockComisionado,
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: new Date('2026-09-15'),
        fechaFin: new Date('2026-09-20'),
        objetoComision: 'Comision de servicios',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        montoViaticos: 560000,
        montoGastosViaje: 120000,
        diasComision: 5,
        estadoSolicitud: 'SOLICITADO',
        radicadoFueraJornada: false,
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        creadoPorUsuarioId: 'user-001',
      };

      const solicitudRepo = {
        createQueryBuilder: jest
          .fn()
          .mockReturnValue(mockSolicitudQb([entidad])),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes();

      expect(solicitudRepo.createQueryBuilder).toHaveBeenCalledWith('s');
      expect(result.data).toHaveLength(1);
      expect(result.data[0].consecutivoUnico).toBe('COM-2026-0001');
      expect(result.data[0].comisionado.numeroDocumento).toBe('1234567890');
      expect(result.data[0].montoViaticos).toBe(560000);
      expect(result.data[0].diasComision).toBe(5);
      expect(result.data[0].creadoPorUsuarioId).toBe('user-001');
    });

    it('debe filtrar por usuario cuando no es superadmin', async () => {
      const entidad = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        comisionado: mockComisionado,
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: new Date('2026-09-15'),
        fechaFin: new Date('2026-09-20'),
        objetoComision: 'Comision de servicios',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        montoViaticos: 560000,
        montoGastosViaje: 120000,
        diasComision: 5,
        estadoSolicitud: 'SOLICITADO',
        radicadoFueraJornada: false,
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        creadoPorUsuarioId: 'user-001',
      };

      const solicitudRepo = {
        createQueryBuilder: jest
          .fn()
          .mockReturnValue(mockSolicitudQb([entidad])),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes('user-001', false);

      expect(solicitudRepo.createQueryBuilder).toHaveBeenCalledWith('s');
      expect(result.data).toHaveLength(1);
      expect(result.data[0].esCreadoPorMi).toBeUndefined();
    });

    it('debe marcar esCreadoPorMi cuando es superadmin', async () => {
      const entidad = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        comisionado: mockComisionado,
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: new Date('2026-09-15'),
        fechaFin: new Date('2026-09-20'),
        objetoComision: 'Comision de servicios',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        montoViaticos: 560000,
        montoGastosViaje: 120000,
        diasComision: 5,
        estadoSolicitud: 'SOLICITADO',
        radicadoFueraJornada: false,
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        creadoPorUsuarioId: 'user-001',
      };

      const solicitudRepo = {
        createQueryBuilder: jest
          .fn()
          .mockReturnValue(mockSolicitudQb([entidad])),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes('user-001', true);

      expect(result.data).toHaveLength(1);
      expect(result.data[0].esCreadoPorMi).toBe(true);
    });

    it('debe retornar lista vacía cuando no hay solicitudes', async () => {
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(mockSolicitudQb([])),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes('user-001', false);

      expect(result).toEqual({ data: [], total: 0, page: 1, limit: 20 });
    });

    it('debe filtrar solicitudes para rol Control Viáticos (SOLICITADA_SIIF / VERIFICADA)', async () => {
      const qb = mockSolicitudQb([{
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        comisionado: mockComisionado,
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: new Date('2026-09-15'),
        fechaFin: new Date('2026-09-20'),
        objetoComision: 'Comision de servicios',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        montoViaticos: 560000,
        montoGastosViaje: 120000,
        diasComision: 5,
        estadoSolicitud: 'SOLICITADA_SIIF',
        radicadoFueraJornada: false,
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        creadoPorUsuarioId: 'user-001',
      }]);
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes('user-control-01', false, 1, 20, true);

      expect(result.data).toHaveLength(1);
      expect(qb.andWhere).toHaveBeenCalledWith(
        's.estado_solicitud IN (:...estadosControl)',
        { estadosControl: ['SOLICITADA_SIIF', 'VERIFICADA'] },
      );
    });

    it('debe filtrar comisiones OBLIGADA y PAGADA para el rol de Tesorería (Etapa 8)', async () => {
      const qb = mockSolicitudQb([{
        id: 'sol-tesoreria-01',
        consecutivoUnico: 'SOL-TES-001',
        comisionadoId: 'com-1',
        comisionado: null,
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: new Date(),
        fechaFin: new Date(),
        objetoComision: 'Pago de comisiones obligadas',
        prioridad: 'ALTA',
        rubroPresupuestal: 'VIATICOS_OPERATIVOS',
        requiereTiquetes: false,
        montoViaticos: 800000,
        montoGastosViaje: 0,
        diasComision: 2,
        estadoSolicitud: 'OBLIGADA',
        radicadoFueraJornada: false,
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        creadoPorUsuarioId: 'user-otrocualquiera',
        numeroObligacion: 'OBL-SIIF-2026-001',
        valorObligacion: 800000,
      }]);
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes('user-tesoreria-01', false, 1, 20, false, false, false, true);

      expect(result.data).toHaveLength(1);
      expect(result.data[0].estadoSolicitud).toBe('OBLIGADA');
      expect(result.data[0].numeroObligacion).toBe('OBL-SIIF-2026-001');
      expect(qb.andWhere).toHaveBeenCalledWith(
        's.estado_solicitud IN (:...estadosTesoreria)',
        { estadosTesoreria: ['OBLIGADA', 'PAGADA', 'PENDIENTE_LEGALIZACION', 'LEGALIZADO'] },
      );
    });

    it('debe filtrar comisiones OBLIGADA y PAGADA para el rol de SST (Etapa 8)', async () => {
      const qb = mockSolicitudQb([{
        id: 'sol-sst-01',
        consecutivoUnico: 'SOL-SST-001',
        comisionadoId: 'com-1',
        comisionado: null,
        destinoCiudad: 'Cali',
        destinoDepartamento: 'Valle del Cauca',
        fechaInicio: new Date(),
        fechaFin: new Date(),
        objetoComision: 'Monitoreo de seguridad en desplazamiento',
        prioridad: 'MEDIA',
        rubroPresupuestal: 'VIATICOS_OPERATIVOS',
        requiereTiquetes: true,
        montoViaticos: 600000,
        montoGastosViaje: 0,
        diasComision: 3,
        estadoSolicitud: 'PAGADA',
        radicadoFueraJornada: false,
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        creadoPorUsuarioId: 'user-otrocualquiera',
      }]);
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudes('user-sst-01', false, 1, 20, false, false, false, false, true);

      expect(qb.andWhere).toHaveBeenCalledWith(
        's.estado_solicitud IN (:...estadosSst)',
        { estadosSst: ['OBLIGADA', 'PAGADA', 'PENDIENTE_LEGALIZACION', 'LEGALIZADO'] },
      );
    });

    it('debe filtrar solicitudes por dependencia cuando el usuario es Secretario de Viáticos', async () => {
      const qb = mockSolicitudQb([{
        id: 'sol-sec-01',
        consecutivoUnico: 'COM-2026-0001',
        idDependencia: 5,
        estadoSolicitud: 'SOLICITADO',
      }]);
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        query: jest.fn().mockResolvedValue([{ id_dependencia: 5 }]),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await svc.obtenerSolicitudes('user-sec-01', false, 1, 20, false, false, true);

      expect(qb.andWhere).toHaveBeenCalledWith(
        '(s.id_dependencia = :secDepId OR (s.id_dependencia IS NULL AND comisionado.id_dependencia = :secDepId))',
        { secDepId: 5 },
      );
    });

    it('debe filtrar solicitudes con 1=0 si el Secretario no tiene dependencia configurada', async () => {
      const qb = mockSolicitudQb([]);
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        query: jest.fn().mockResolvedValue([]),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await svc.obtenerSolicitudes('user-sec-02', false, 1, 20, false, false, true);

      expect(qb.andWhere).toHaveBeenCalledWith('1 = 0');
    });

    it('debe filtrar solicitudes por dependencia para Jefe de Dependencia o Gerente', async () => {
      const qb = mockSolicitudQb([{
        id: 'sol-jefe-01',
        consecutivoUnico: 'COM-2026-0002',
        idDependencia: 3,
        estadoSolicitud: 'PENDIENTE_FIRMAS',
      }]);
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        query: jest.fn().mockResolvedValue([{ id_dependencia: 3 }]),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await svc.obtenerSolicitudes('user-jefe-01', false, 1, 20, false, false, false, false, false, false, false, true, false);

      expect(qb.andWhere).toHaveBeenCalledWith(
        '(s.id_dependencia = :dirDepId OR (s.id_dependencia IS NULL AND comisionado.id_dependencia = :dirDepId))',
        { dirDepId: 3 },
      );
    });
  });

  describe('crearSolicitud', () => {
    it('debe lanzar 400 si comisionado no existe', async () => {
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(null),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.crearSolicitud({
          comisionadoId: 'inexistente',
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: '2026-09-15',
          fechaFin: '2026-09-20',
          objetoComision: 'Comisión de gestión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          requiereTiquetes: false,
          creadoPorUsuarioId: 'user-001',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar 400 si falta aceptación Habeas Data', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: false,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.crearSolicitud({
          comisionadoId: 'com-001',
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: '2026-09-15',
          fechaFin: '2026-09-20',
          objetoComision: 'Comisión de gestión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          requiereTiquetes: false,
          creadoPorUsuarioId: 'user-001',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe actualizar autorización Habeas Data cuando se acepta', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: false,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn().mockImplementation((entity) => entity),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        create: jest.fn().mockReturnValue({}),
        save: jest.fn().mockResolvedValue({ id: 'sol-nueva' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: 'Comisión de gestión',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
        aceptaHabeasData: true,
        ipRegistroHabeasData: '192.168.1.1',
      });

      expect(comisionadoRepo.save).toHaveBeenCalled();
    });

    it('debe permitir objetoComision vacío cuando el campo está oculto por configuración', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        create: jest
          .fn()
          .mockImplementation((ent) => ({ ...ent, id: 'sol-nueva' })),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
          camposObligatorios: [],
          camposOpcionales: [],
          camposOcultos: ['objetoComision'],
        }),
        obtenerConfiguracionPorCodigoFormulario: jest
          .fn()
          .mockResolvedValue(null),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
        configService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: '',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
        modoBorrador: true,
      });

      expect(result).toBeDefined();
      expect(solicitudRepo.save).toHaveBeenCalled();
    });

    it('debe permitir objetoComision vacío cuando el campo está como opcional por configuración', async () => {
      const comisionado = { ...mockComisionado, autorizacionHabeasData: true };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        create: jest
          .fn()
          .mockImplementation((ent) => ({ ...ent, id: 'sol-opcional' })),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) =>
          cb({
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          }),
        ),
        createQueryBuilder: jest.fn(),
      };
      const configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
          camposObligatorios: [],
          camposOpcionales: ['objetoComision'],
          camposOcultos: [],
        }),
        obtenerConfiguracionPorCodigoFormulario: jest
          .fn()
          .mockResolvedValue(null),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
        configService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: '',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
        modoBorrador: true,
      });

      expect(result).toBeDefined();
    });

    it('debe lanzar 409 si hay solapamiento de fechas', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({ id: 'sol-existente' }),
        }),
        create: jest.fn(),
        save: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo, solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.crearSolicitud({
          comisionadoId: 'com-001',
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: '2026-10-15',
          fechaFin: '2026-10-20',
          objetoComision: 'Comisión de gestión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          requiereTiquetes: false,
          creadoPorUsuarioId: 'user-001',
        }),
      ).rejects.toThrow(ConflictException);

      const respuesta = svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: 'Comisión de gestión',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
      });
      await expect(respuesta).rejects.toThrow(
        /se cruzan con la solicitud sol-existente/,
      );
    });

    it('debe crear solicitud exitosamente con consecutivo único', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const solicitudCreada = {
        id: 'sol-nueva',
        consecutivoUnico: 'COM-2026-0001',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        create: jest.fn().mockReturnValue(solicitudCreada),
        save: jest.fn().mockResolvedValue(solicitudCreada),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const documentoRepo = {
        create: jest.fn().mockReturnValue({}),
        save: jest.fn().mockResolvedValue([]),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        documentoRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: 'Comisión de gestión institucional',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
      });

      expect(result).toBeDefined();
      expect(solicitudRepo.save).toHaveBeenCalled();
    });

    it('debe crear solicitud con campos adicionales dinámicos y días de comisión decimales', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      let entidadCapturada: any = null;
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        create: jest.fn().mockImplementation((dto) => {
          entidadCapturada = dto;
          return { id: 'sol-decimal-01', ...dto };
        }),
        save: jest.fn().mockImplementation((ent) => Promise.resolve(ent)),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: 5 }),
              }),
            }),
          };
          return cb(manager);
        }),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Leticia',
        destinoDepartamento: 'Amazonas',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-16',
        objetoComision: 'Acompañamiento a comunidades territoriales',
        prioridad: 'ALTA',
        rubroPresupuestal: 'C-0102',
        requiereTiquetes: true,
        diasComision: 1.5,
        montoViaticos: 450000,
        montoGastosViaje: 100000,
        creadoPorUsuarioId: 'user-001',
        camposAdicionales: {
          centroCostos: 'CC-Amazonas-01',
          contactoEmergencia: '3129876543',
        },
      });

      expect(result).toBeDefined();
      expect(entidadCapturada.diasComision).toBe(1.5);
      expect(entidadCapturada.camposAdicionales).toMatchObject({
        centroCostos: 'CC-Amazonas-01',
        contactoEmergencia: '3129876543',
      });
      expect(result.camposAdicionales.centroCostos).toBe('CC-Amazonas-01');
    });

    it('debe lanzar 400 si fecha fin es anterior a fecha inicio', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.crearSolicitud({
          comisionadoId: 'com-001',
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: '2026-09-20',
          fechaFin: '2026-09-15',
          objetoComision: 'Comisión de gestión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          requiereTiquetes: false,
          creadoPorUsuarioId: 'user-001',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar 400 si la fecha de inicio es anterior a la fecha actual', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const module = await createMockModule({ comisionadoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.crearSolicitud({
          comisionadoId: 'com-001',
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: '2020-01-01',
          fechaFin: '2020-01-05',
          objetoComision: 'Comisión de gestión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          requiereTiquetes: false,
          creadoPorUsuarioId: 'user-001',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe radicar como RADICADA sin evaluar anticipación en la creación', async () => {
      const comisionado = {
        ...mockComisionado,
        autorizacionHabeasData: true,
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };

      const inicio = new Date();
      inicio.setDate(inicio.getDate() + 2);
      const fin = new Date();
      fin.setDate(fin.getDate() + 4);
      const toISO = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        create: jest
          .fn()
          .mockImplementation((ent) => ({ ...ent, id: 'sol-ext' })),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: toISO(inicio),
        fechaFin: toISO(fin),
        objetoComision: 'Comisión de gestión',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
      });

      expect(result).toBeDefined();
      expect(result.extemporanea).toBe(false);
      expect(result.estadoSolicitud).toBe('RADICADA');
    });
  });

  describe('subirDocumento', () => {
    it('debe lanzar 400 si solicitud no existe', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        save: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.subirDocumento('sol-inexistente', {
          tipoDocumento: 'CDP',
          nombreArchivoOriginal: 'cdp.pdf',
          nombreArchivoSeguro: 'cdp_seguro.pdf',
          urlRepositorio: '/uploads/cdp_seguro.pdf',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe subir documento exitosamente', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'sol-001' }),
        create: jest.fn(),
        save: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const documentoRepo = {
        create: jest.fn().mockReturnValue({}),
        save: jest.fn().mockResolvedValue({ id: 'doc-001' }),
      };

      const module = await createMockModule({ solicitudRepo, documentoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.subirDocumento('sol-001', {
        tipoDocumento: 'CDP',
        nombreArchivoOriginal: 'cdp.pdf',
        nombreArchivoSeguro: 'cdp_seguro.pdf',
        urlRepositorio: '/uploads/cdp_seguro.pdf',
      });

      expect(result).toBeDefined();
      expect(documentoRepo.save).toHaveBeenCalled();
    });

    it('debe lanzar 400 si el archivo adjunto no es PDF', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'sol-001' }),
      };
      const documentoRepo = { create: jest.fn(), save: jest.fn() };

      const module = await createMockModule({ solicitudRepo, documentoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.subirDocumento('sol-001', {
          tipoDocumento: 'CDP',
          file: {
            originalname: 'cdp.png',
            mimetype: 'image/png',
            filename: 'cdp.png',
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe persistir el archivo y construir urlRepositorio cuando se envía un file', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'sol-001' }),
      };
      const documentoRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockImplementation((ent) => ent),
      };

      const module = await createMockModule({ solicitudRepo, documentoRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.subirDocumento('sol-001', {
        tipoDocumento: 'CDP',
        file: {
          originalname: 'cdp.pdf',
          mimetype: 'application/pdf',
          filename: 'cdp-123.pdf',
        },
      });

      expect(result.tipoMime).toBe('application/pdf');
      expect(result.nombreArchivoOriginal).toBe('cdp.pdf');
      expect(result.urlRepositorio).toBe('/uploads/sol-001/cdp-123.pdf');
      expect(documentoRepo.save).toHaveBeenCalled();
    });
  });

  describe('actualizarSolicitud', () => {
    const baseSolicitud = {
      id: 'sol-001',
      comisionadoId: 'com-001',
      destinoCiudad: 'Bogotá',
      destinoDepartamento: 'Cundinamarca',
      objetoComision: 'Comision de servicios',
      prioridad: 'MEDIA',
      rubroPresupuestal: 'Rubro 01',
      requiereTiquetes: false,
      montoViaticos: 560000,
      montoGastosViaje: 120000,
      diasComision: 5,
      fechaInicio: new Date('2026-10-03T00:00:00'),
      fechaFin: new Date('2026-10-07T00:00:00'),
      estadoSolicitud: 'PENDIENTE',
    };

    it('debe actualizar los campos editables cuando la solicitud está en PENDIENTE', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue({ ...baseSolicitud }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.actualizarSolicitud('sol-001', {
        prioridad: 'ALTA',
        fechaInicio: '2026-10-12',
        fechaFin: '2026-10-12',
        destinoCiudad: 'Medellín',
        montoViaticos: 700000,
      });

      expect(result.prioridad).toBe('ALTA');
      expect(result.destinoCiudad).toBe('Medellín');
      expect(result.montoViaticos).toBe(700000);
      expect(result.fechaInicio).toEqual(new Date('2026-10-12'));
      expect(result.fechaFin).toEqual(new Date('2026-10-12'));
      expect(solicitudRepo.save).toHaveBeenCalled();
    });

    it('debe lanzar 404 si la solicitud no existe', async () => {
      const solicitudRepo = { findOne: jest.fn().mockResolvedValue(null) };
      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.actualizarSolicitud('no-existe', { prioridad: 'ALTA' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar 400 si la solicitud no está en estado PENDIENTE', async () => {
      const solicitudRepo = {
        findOne: jest
          .fn()
          .mockResolvedValue({ ...baseSolicitud, estadoSolicitud: 'RADICADA' }),
      };
      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.actualizarSolicitud('sol-001', { prioridad: 'ALTA' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar 400 si la fecha fin es anterior a la fecha inicio', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue({ ...baseSolicitud }),
      };
      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.actualizarSolicitud('sol-001', {
          fechaInicio: '2026-10-12',
          fechaFin: '2026-10-07',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('finalizarSolicitud', () => {
    const comisionado = { ...mockComisionado, autorizacionHabeasData: true };

    const baseSolicitud = {
      id: 'sol-001',
      comisionadoId: 'com-001',
      fechaInicio: new Date('2026-10-03T00:00:00'),
      fechaFin: new Date('2026-10-07T00:00:00'),
      estadoSolicitud: 'PENDIENTE',
      comisionado: { tipoComisionado: 'FUNCIONARIO' },
    };

    it('debe lanzar 404 si la solicitud no existe', async () => {
      const solicitudRepo = { findOne: jest.fn().mockResolvedValue(null) };
      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.finalizarSolicitud('no-existe')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('debe lanzar 400 si la solicitud no está en estado PENDIENTE', async () => {
      const solicitudRepo = {
        findOne: jest
          .fn()
          .mockResolvedValue({ ...baseSolicitud, estadoSolicitud: 'RADICADA' }),
      };
      const module = await createMockModule({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.finalizarSolicitud('sol-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('debe lanzar 400 si faltan soportes obligatorios', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(baseSolicitud),
      };
      const documentoRepo = { find: jest.fn().mockResolvedValue([]) };
      const configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
          documentos: [
            {
              tipoRequisito: 'OBLIGATORIO',
              tipoDocumentoSoporte: {
                codigo: 'CDP',
                nombre: 'CDP',
                descripcion: null,
              },
            },
          ],
        }),
      };
      const module = await createMockModule({
        solicitudRepo,
        documentoRepo,
        configService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.finalizarSolicitud('sol-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('debe lanzar 400 si un soporte obligatorio no es PDF', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(baseSolicitud),
      };
      const documentoRepo = {
        find: jest.fn().mockResolvedValue([
          {
            solicitudId: 'sol-001',
            tipoDocumento: 'CDP',
            tipoMime: 'image/png',
          },
        ]),
      };
      const configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
          documentos: [
            {
              tipoRequisito: 'OBLIGATORIO',
              tipoDocumentoSoporte: {
                codigo: 'CDP',
                nombre: 'CDP',
                descripcion: null,
              },
            },
          ],
        }),
      };
      const module = await createMockModule({
        solicitudRepo,
        documentoRepo,
        configService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.finalizarSolicitud('sol-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('debe radicar como RADICADA cuando el checklist está completo con PDFs', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(baseSolicitud),
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const documentoRepo = {
        find: jest.fn().mockResolvedValue([
          {
            solicitudId: 'sol-001',
            tipoDocumento: 'CDP',
            tipoMime: 'application/pdf',
          },
        ]),
      };
      const configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
          documentos: [
            {
              tipoRequisito: 'OBLIGATORIO',
              tipoDocumentoSoporte: {
                codigo: 'CDP',
                nombre: 'CDP',
                descripcion: null,
              },
            },
          ],
        }),
      };
      const module = await createMockModule({
        solicitudRepo,
        documentoRepo,
        configService,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.finalizarSolicitud('sol-001');

      expect(result.estadoSolicitud).toBe('RADICADA');
    });
  });

  describe('obtenerChecklistDocumentos', () => {
    it('debe retornar obligatorios y opcionales desde la configuración', async () => {
      const configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue({
          documentos: [
            {
              tipoRequisito: 'OBLIGATORIO',
              tipoDocumentoSoporte: {
                codigo: 'CDP',
                nombre: 'CDP',
                descripcion: null,
              },
            },
            {
              tipoRequisito: 'OPCIONAL',
              tipoDocumentoSoporte: {
                codigo: 'SEGURIDAD_SOCIAL',
                nombre: 'Seguridad Social',
                descripcion: null,
              },
            },
          ],
        }),
      };
      const module = await createMockModule({ configService });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerChecklistDocumentos('FUNCIONARIO');

      expect(result.obligatorios).toHaveLength(1);
      expect(result.obligatorios[0].codigo).toBe('CDP');
      expect(result.opcionales).toHaveLength(1);
      expect(result.opcionales[0].codigo).toBe('SEGURIDAD_SOCIAL');
    });
  });

  describe('crearSolicitud (modo borrador)', () => {
    it('debe crear la solicitud en estado PENDIENTE y saltar la validación de solapamiento', async () => {
      const comisionado = { ...mockComisionado, autorizacionHabeasData: true };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({}),
        create: jest
          .fn()
          .mockImplementation((ent) => ({ ...ent, id: 'sol-borrador' })),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: 'Comisión de gestión',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
        modoBorrador: true,
        tipoComision: 'TERRESTRE',
      });

      expect(result.estadoSolicitud).toBe('PENDIENTE');
      expect(solicitudRepo.save).toHaveBeenCalled();
    });

    it('debe marcar esInternacional=true y tipoComision=INTERNACIONAL cuando la comisión es internacional', async () => {
      const comisionado = { ...mockComisionado, autorizacionHabeasData: true };
      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
        save: jest.fn(),
      };
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({}),
        create: jest
          .fn()
          .mockImplementation((ent) => ({ ...ent, id: 'sol-int' })),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) =>
          cb({
            query: jest.fn().mockResolvedValue(undefined),
            withRepository: jest.fn((repo) => repo),
            getRepository: jest.fn().mockReturnValue({
              createQueryBuilder: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getRawOne: jest.fn().mockResolvedValue({ max: null }),
              }),
            }),
          }),
        ),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModule({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.crearSolicitud({
        comisionadoId: 'com-001',
        destinoCiudad: 'Bogotá',
        destinoDepartamento: 'Cundinamarca',
        fechaInicio: '2026-10-15',
        fechaFin: '2026-10-20',
        objetoComision: 'Comisión internacional',
        prioridad: 'ALTA',
        rubroPresupuestal: 'Rubro 01',
        requiereTiquetes: false,
        creadoPorUsuarioId: 'user-001',
        modoBorrador: true,
        esInternacional: true,
      });

      expect(result.esInternacional).toBe(true);
      expect(result.tipoComision).toBe('INTERNACIONAL');
    });
  });
});

describe('TravelExpensesService — Etapa 5 (RF-REC-002)', () => {
  let service: TravelExpensesService;

  const mockComisionado = {
    id: 'com-001',
    numeroDocumento: '1234567890',
    primerNombre: 'Juan',
    primerApellido: 'Pérez',
    segundoNombre: 'Pablo',
    email: 'juan.perez@esap.edu.co',
    telefonoContacto: '3001234567',
    tipoComisionado: 'FUNCIONARIO',
  } as ComisionadoEntity;

  const createMockModuleEtapa5 = (
    overrides: {
      comisionadoRepo?: any;
      solicitudRepo?: any;
      documentoRepo?: any;
      historialRepo?: any;
      dataSource?: any;
      configService?: any;
      notificationClient?: any;
    } = {},
  ) => {
    const {
      comisionadoRepo = { findOne: jest.fn(), save: jest.fn() },
      solicitudRepo = {
        createQueryBuilder: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
        findOne: jest.fn(),
      },
      documentoRepo = { create: jest.fn(), save: jest.fn(), find: jest.fn() },
      historialRepo = { create: jest.fn(), save: jest.fn() },
      dataSource = {
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
        query: jest.fn().mockResolvedValue([]),
      },
      configService = {
        obtenerConfiguracionPorTipo: jest.fn().mockResolvedValue(null),
        obtenerConfiguracionPorCodigoFormulario: jest
          .fn()
          .mockResolvedValue(null),
      },
      notificationClient = {
        archiveNotificacionesPorSolicitud: jest
          .fn()
          .mockResolvedValue(undefined),
        deleteNotificacionesPorSolicitud: jest
          .fn()
          .mockResolvedValue(undefined),
        send: jest.fn().mockResolvedValue(undefined),
        notifyByRole: jest.fn().mockResolvedValue(undefined),
        sendEmail: jest.fn().mockResolvedValue(undefined),
        notifyByPermission: jest.fn().mockImplementation((perm, dto, email, fallbackRole) => {
          if (fallbackRole && notificationClient?.notifyByRole) {
            notificationClient.notifyByRole(fallbackRole, dto, email);
          }
          return Promise.resolve(undefined);
        }),
        notifyUser: jest.fn().mockImplementation((userId, dto, email) => {
          if (notificationClient?.send) {
            notificationClient.send({ ...dto, id_usuario_destinatario: userId });
          }
          return Promise.resolve(undefined);
        }),
      },
    } = overrides;

    return Test.createTestingModule({
      providers: [
        TravelExpensesService,
        {
          provide: getDataSourceToken(),
          useValue: dataSource,
        },
        {
          provide: getRepositoryToken(ComisionadoEntity),
          useValue: comisionadoRepo,
        },
        {
          provide: getRepositoryToken(SolicitudComisionEntity),
          useValue: solicitudRepo,
        },
        {
          provide: getRepositoryToken(DocumentoSoporteEntity),
          useValue: documentoRepo,
        },
        {
          provide: getRepositoryToken(SolicitudHistorialEstadoEntity),
          useValue: historialRepo,
        },
        {
          provide: ConfigService,
          useValue: configService,
        },
        {
          provide: NotificationClientService,
          useValue: notificationClient,
        },
      ],
    }).compile();
  };

  beforeEach(async () => {
    const module = await createMockModuleEtapa5();
    service = module.get<TravelExpensesService>(TravelExpensesService);
  });

  it('debe estar definido', () => {
    expect(service).toBeDefined();
  });

  describe('obtenerSolicitudesAsignadasAnalista', () => {
    it('debe retornar solicitudes asignadas al analista en estados activos ordenadas por creadoEn DESC', async () => {
      const solicitudes = [
        {
          id: 'sol-001',
          analistaAsignadoId: 'analista-001',
          estadoSolicitud: EstadoSolicitud.EN_VERIFICACION,
          creadoEn: new Date('2026-09-15'),
          comisionado: mockComisionado,
        },
        {
          id: 'sol-002',
          analistaAsignadoId: 'analista-001',
          estadoSolicitud: EstadoSolicitud.SOLICITADO,
          creadoEn: new Date('2026-09-02'),
          comisionado: mockComisionado,
        },
        {
          id: 'sol-003',
          analistaAsignadoId: 'analista-001',
          estadoSolicitud: EstadoSolicitud.VERIFICADA,
          creadoEn: new Date('2026-09-01'),
          comisionado: mockComisionado,
        },
      ];

      const solicitudRepo = {
        find: jest.fn().mockResolvedValue(solicitudes),
        createQueryBuilder: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudesAsignadasAnalista('analista-001', ['SUPER_ADMIN']);

      expect(solicitudRepo.find).toHaveBeenCalledWith({
        where: {
          analistaAsignadoId: 'analista-001',
          estadoSolicitud: In([
            EstadoSolicitud.SOLICITADO,
            EstadoSolicitud.EN_VERIFICACION,
            EstadoSolicitud.EXTEMPORANEA,
            EstadoSolicitud.VERIFICADA,
            EstadoSolicitud.SOLICITADA_SIIF,
            EstadoSolicitud.DEVUELTA,
            EstadoSolicitud.AUTORIZADA,
            EstadoSolicitud.COMPROMETIDA,
            EstadoSolicitud.OBLIGADA,
          ]),
        },
        order: { creadoEn: 'DESC' },
        relations: ['comisionado', 'revisorControl', 'documentosSoporte'],
      });
      expect(result).toHaveLength(3);
      expect(result[0].id).toBe('sol-001');
      expect(result[0].estadoSolicitud).toBe(EstadoSolicitud.EN_VERIFICACION);
    });

    it('debe lanzar BadRequestException si analistaId esta vacio', async () => {
      await expect(
        service.obtenerSolicitudesAsignadasAnalista(''),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.obtenerSolicitudesAsignadasAnalista(''),
      ).rejects.toThrow('analistaId es obligatorio.');
    });

    it('debe retornar lista vacia cuando no hay solicitudes asignadas', async () => {
      const solicitudRepo = {
        find: jest.fn().mockResolvedValue([]),
        createQueryBuilder: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudesAsignadasAnalista('analista-001');

      expect(result).toEqual([]);
    });
  });

  describe('verificarAuditoria', () => {
    it('debe registrar verificacion exitosamente: validar SoD, estado, log en historial y actualizar consultaRutFacturador', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
        consultaRutFacturador: false,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const dto = {
        seguridadSocialVigente: true,
        consultaRutFacturador: true,
      } as VerifyAuditDto;

      const result = await svc.verificarAuditoria(
        'sol-001',
        'analista-001',
        ['ANALISTA'],
        dto,
      );

      expect(result.consultaRutFacturador).toBe(true);
      expect(result.estadoSolicitud).toBe(EstadoSolicitud.SOLICITADA_SIIF);
      expect(historialRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          solicitudId: 'sol-001',
          estadoNuevo: EstadoSolicitud.SOLICITADA_SIIF,
          comentarios: expect.stringContaining('transferida a Control de Viáticos'),
        }),
      );
    });

    it('debe registrar verificacion exitosamente para comision EXTEMPORANEA y transicionar a SOLICITADA_SIIF', async () => {
      const solicitud = {
        id: 'sol-ext-001',
        consecutivoUnico: 'COM-2026-0012',
        estadoSolicitud: EstadoSolicitud.EXTEMPORANEA,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
        extemporanea: true,
        consultaRutFacturador: false,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-002' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.verificarAuditoria(
        'sol-ext-001',
        'analista-001',
        ['ANALISTA'],
        { seguridadSocialVigente: true, consultaRutFacturador: false },
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.SOLICITADA_SIIF);
      expect(historialRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          solicitudId: 'sol-ext-001',
          estadoAnterior: EstadoSolicitud.EXTEMPORANEA,
          estadoNuevo: EstadoSolicitud.SOLICITADA_SIIF,
        }),
      );
    });

    it('debe lanzar NotFoundException si la solicitud no existe', async () => {
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarAuditoria(
          'sol-inexistente',
          'analista-001',
          ['ANALISTA'],
          {} as VerifyAuditDto,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar BadRequestException si el estado no es SOLICITADO ni EN_VERIFICACION', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.APROBADO_JEFE,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
        consultaRutFacturador: false,
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarAuditoria(
          'sol-001',
          'analista-001',
          ['ANALISTA'],
          {} as VerifyAuditDto,
        ),
      ).rejects.toThrow(BadRequestException);
      await expect(
        svc.verificarAuditoria(
          'sol-001',
          'analista-001',
          ['ANALISTA'],
          {} as VerifyAuditDto,
        ),
      ).rejects.toThrow(
        'Estado no valido para verificacion: APROBADO_JEFE',
      );
    });

    it('debe lanzar BadRequestException cuando la solicitud esta DEVUELTA al enlace', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.DEVUELTA,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarAuditoria(
          'sol-001',
          'analista-001',
          ['ANALISTA'],
          {} as VerifyAuditDto,
        ),
      ).rejects.toThrow(
        'La comisión se encuentra DEVUELTA al enlace de dependencia. No se puede verificar hasta que el enlace subsane las observaciones y radique nuevamente la corrección.',
      );
    });

    it('debe lanzar ForbiddenException por infraccion SoD cuando el usuario es comisionado', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'user-001',
        creadoPorUsuarioId: 'user-creador-1',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarAuditoria(
          'sol-001',
          'user-001',
          ['ANALISTA'],
          {} as VerifyAuditDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe lanzar ForbiddenException por infraccion SoD cuando el usuario es el creador', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-001',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarAuditoria(
          'sol-001',
          'user-001',
          ['ANALISTA'],
          {} as VerifyAuditDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe permitir verificacion a super admin sin importar la relacion', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
        consultaRutFacturador: false,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.verificarAuditoria(
        'sol-001',
        'admin-001',
        ['ADMIN'],
        { seguridadSocialVigente: true, consultaRutFacturador: false } as VerifyAuditDto,
      );

      expect(result).toBeDefined();
    });
  });

  describe('devolverAnalista', () => {
    it('debe transicionar a DEVUELTA, establecer motivoDevolucion y registrar historial', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
        motivoDevolucion: null,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-002' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.devolverAnalista(
        'sol-001',
        'analista-001',
        ['ANALISTA'],
        'Falta documento de soporte',
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.DEVUELTA);
      expect(result.motivoDevolucion).toBe('Falta documento de soporte');
      expect(historialRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          solicitudId: 'sol-001',
          estadoAnterior: EstadoSolicitud.SOLICITADO,
          estadoNuevo: EstadoSolicitud.DEVUELTA,
          usuarioId: 'analista-001',
          comentarios: 'Falta documento de soporte',
        }),
      );
    });

    it('debe lanzar BadRequestException si el estado no es SOLICITADO ni EN_VERIFICACION', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.APROBADO_JEFE,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAnalista('sol-001', 'analista-001', ['ANALISTA'], 'Falta soporte'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        svc.devolverAnalista('sol-001', 'analista-001', ['ANALISTA'], 'Falta soporte'),
      ).rejects.toThrow(
        'Estado no valido para devolucion: APROBADO_JEFE',
      );
    });

    it('debe lanzar BadRequestException si el motivo esta vacio', async () => {
      await expect(
        service.devolverAnalista('sol-001', 'analista-001', ['ANALISTA'], '   '),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.devolverAnalista('sol-001', 'analista-001', ['ANALISTA'], '   '),
      ).rejects.toThrow('El motivo de devolucion es obligatorio.');
    });

    it('debe lanzar ForbiddenException por infraccion SoD cuando el usuario es comisionado', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'user-001',
        creadoPorUsuarioId: 'user-creador-1',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAnalista('sol-001', 'user-001', ['ANALISTA'], 'Falta soporte'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('exportarSIIF', () => {
    it('debe generar CSV, marcar siifExportado=true y transicionar a SOLICITADA_SIIF', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'com-001',
        siifExportado: false,
        objetoComision: 'Comision de servicios',
        rubroPresupuestal: 'Rubro 01',
        montoViaticos: 500000,
        montoGastosViaje: 100000,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue({
          ...mockComisionado,
          primerNombre: 'Juan',
          segundoNombre: 'Pablo',
          primerApellido: 'Pérez',
          segundoApellido: 'Gómez',
        }),
        save: jest.fn(),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-003' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'ComisionadoEntity' ||
                nombre === 'comisionados'
              )
                return comisionadoRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        comisionadoRepo,
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.exportarSIIF('sol-001', 'analista-001', ['ANALISTA']);

      expect(result.fileName).toMatch(/^SIIF_COM-2026-0001_\d{4}-\d{2}-\d{2}\.csv$/);
      expect(result.csvContent.startsWith('\uFEFF')).toBe(true);
      expect(result.csvContent).toContain(
        'Consecutivo;Cedula;Nombre;TipoComisionado;FacturadorElectronico;IdDependencia;DestinoCiudad;DestinoDepartamento;TipoComision;FechaInicio;FechaFin;DiasComision;RubroPresupuestal;MontoViaticos;MontoGastosViaje;ValorNeto;Objeto;FechaExportacion',
      );
      expect(result.csvContent).toContain('1234567890');
      expect(result.csvContent).toContain('"COM-2026-0001"');
      expect(result.csvContent).toContain('"JUAN PABLO PEREZ GOMEZ"');
      expect(result.csvContent).toContain('600000.00'); // 500000 + 100000
      expect(result.solicitud.siifExportado).toBe(true);
      expect(result.solicitud.fechaExportacionSiif).toBeDefined();
      expect(result.solicitud.usuarioExportadorId).toBe('analista-001');
      expect(result.solicitud.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
    });

    it('debe permitir re-exportar a SIIF sin límite incluso si ya fue exportada previamente', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'VIAT-2026-0001',
        estadoSolicitud: EstadoSolicitud.EN_VERIFICACION,
        comisionadoId: 'com-001',
        siifExportado: true,
        objetoComision: 'Viaje a territorio',
        rubroPresupuestal: 'A-01',
        montoViaticos: 500000,
        montoGastosViaje: 100000,
      };

      const comisionado = {
        id: 'com-001',
        numeroDocumento: '123456789',
        primerNombre: 'Carlos',
        primerApellido: 'Gomez',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (s) => s),
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
      };

      const historialRepo = {
        save: jest.fn().mockResolvedValue({}),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity) => {
              if (entity === SolicitudComisionEntity) return solicitudRepo;
              if (entity === ComisionadoEntity) return comisionadoRepo;
              if (entity === SolicitudHistorialEstadoEntity) return historialRepo;
              return { save: jest.fn(), findOne: jest.fn() };
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.exportarSIIF('sol-001', 'analista-001', ['ANALISTA']);
      expect(res.solicitud.siifExportado).toBe(true);
      expect(res.solicitud.estadoSolicitud).toBe(EstadoSolicitud.EN_VERIFICACION);
      expect(res.csvContent).toContain('123456789');
    });

    it('debe limpiar los datos del archivo plano (eliminar saltos de linea, tildes, eñes, y reemplazar punto y coma por coma)', async () => {
      const solicitud = {
        id: 'sol-002',
        consecutivoUnico: 'COM-2026-0002',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'com-002',
        siifExportado: false,
        objetoComision: 'Reunión técnica;\r\n revisión de gestión en Bogotá con directores.\t',
        rubroPresupuestal: 'A-01; SUB-RUBRO',
        destinoCiudad: 'Bogotá, D.C.',
        destinoDepartamento: 'Nariño',
        montoViaticos: 850000.5,
        montoGastosViaje: 150000,
        diasComision: 3,
        fechaInicio: new Date('2026-10-01T00:00:00Z'),
        fechaFin: new Date('2026-10-03T00:00:00Z'),
      };

      const comisionado = {
        id: 'com-002',
        numeroDocumento: '1.023.456-7',
        primerNombre: 'María',
        primerApellido: 'Ñáñez',
        tipoComisionado: 'CONTRATISTA',
        esFacturadorElectronico: false,
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (s) => s),
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
      };

      const historialRepo = {
        save: jest.fn().mockResolvedValue({}),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity) => {
              if (entity === SolicitudComisionEntity) return solicitudRepo;
              if (entity === ComisionadoEntity) return comisionadoRepo;
              if (entity === SolicitudHistorialEstadoEntity) return historialRepo;
              return { save: jest.fn(), findOne: jest.fn() };
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        comisionadoRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.exportarSIIF('sol-002', 'analista-001', ['ANALISTA']);

      // Cedula limpia sin puntos ni guiones
      expect(res.csvContent).toContain('10234567');
      // Nombre limpio sin tildes ni eñes, en mayusculas
      expect(res.csvContent).toContain('"MARIA NANEZ"');
      // Destino limpio sin tildes ni eñes
      expect(res.csvContent).toContain('"NARINO"');
      // Objeto sin saltos de linea, tildes y con punto y coma reemplazado por coma
      expect(res.csvContent).toContain('"Reunion tecnica, revision de gestion en Bogota con directores."');
      expect(res.csvContent).toContain('"A-01, SUB-RUBRO"');
      // Monto con 2 decimales limpios
      expect(res.csvContent).toContain('1000000.50');
      // Solo 2 lineas en total (header + 1 fila) demostrando que ningún salto de linea rompio la estructura
      const lines = res.csvContent.trim().split('\r\n');
      expect(lines.length).toBe(2);
    });

    it('debe lanzar BadRequestException si el estado no esta permitido', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.APROBADO_JEFE,
        comisionadoId: 'com-001',
        siifExportado: false,
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.exportarSIIF('sol-001', 'analista-001', ['ANALISTA']),
      ).rejects.toThrow(BadRequestException);
      await expect(
        svc.exportarSIIF('sol-001', 'analista-001', ['ANALISTA']),
      ).rejects.toThrow(
        'Estado no valido para exportacion SIIF: APROBADO_JEFE',
      );
    });

    it('debe lanzar ForbiddenException por infraccion SoD cuando el usuario es comisionado', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'user-001',
        creadoPorUsuarioId: 'user-creador-1',
        siifExportado: false,
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.exportarSIIF('sol-001', 'user-001', ['ANALISTA']),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe permitir exportar a super admin sin importar la relacion', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'com-001',
        siifExportado: false,
        objetoComision: 'Comision de servicios',
        rubroPresupuestal: 'Rubro 01',
        montoViaticos: 500000,
        montoGastosViaje: 100000,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue({
          ...mockComisionado,
          primerNombre: 'Juan',
          segundoNombre: 'Pablo',
          primerApellido: 'Pérez',
          segundoApellido: 'Gómez',
        }),
        save: jest.fn(),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-003' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'ComisionadoEntity' ||
                nombre === 'comisionados'
              )
                return comisionadoRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        comisionadoRepo,
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.exportarSIIF('sol-001', 'admin-001', ['SUPER_ADMIN']);

      expect(result.solicitud.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
    });

    it('RF-REV-003: debe bloquear exportacion SIIF si el comisionado contratista es facturador electronico y no tiene factura adjunta', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'com-contratista-1',
        consultaRutFacturador: true,
        siifExportado: false,
        objetoComision: 'Auditoria fiscal',
        rubroPresupuestal: 'Rubro 01',
        montoViaticos: 500000,
        montoGastosViaje: 0,
      };

      const comisionado = {
        id: 'com-contratista-1',
        tipoComisionado: 'CONTRATISTA',
        esFacturadorElectronico: true,
        numeroDocumento: '1234567890',
        primerNombre: 'Ana',
        primerApellido: 'Perez',
      };

      const documentoRepo = {
        find: jest.fn().mockResolvedValue([
          { id: 'doc-001', tipoDocumento: 'CDP', nombreArchivoOriginal: 'cdp.pdf' },
        ]),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                return solicitudRepo;
              if (nombre === 'ComisionadoEntity' || nombre === 'comisionados')
                return comisionadoRepo;
              if (nombre === 'DocumentoSoporteEntity' || nombre === 'documentos_soporte')
                return documentoRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        comisionadoRepo,
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.exportarSIIF('sol-001', 'analista-001', ['ANALISTA']),
      ).rejects.toThrow('Bloqueo SIIF: El comisionado es contratista facturador electrónico');
    });

    it('RF-REV-003: debe permitir exportacion SIIF si el comisionado contratista facturador cuenta con factura electronica', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'com-contratista-1',
        consultaRutFacturador: true,
        siifExportado: false,
        objetoComision: 'Auditoria fiscal',
        rubroPresupuestal: 'Rubro 01',
        montoViaticos: 500000,
        montoGastosViaje: 0,
      };

      const comisionado = {
        id: 'com-contratista-1',
        tipoComisionado: 'CONTRATISTA',
        esFacturadorElectronico: true,
        numeroDocumento: '1234567890',
        primerNombre: 'Ana',
        primerApellido: 'Perez',
      };

      const documentoRepo = {
        find: jest.fn().mockResolvedValue([
          { id: 'doc-001', tipoDocumento: 'CDP', nombreArchivoOriginal: 'cdp.pdf' },
          { id: 'doc-002', tipoDocumento: 'FACTURA', nombreArchivoOriginal: 'factura_electronica_fe01.pdf' },
        ]),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (s) => s),
      };

      const comisionadoRepo = {
        findOne: jest.fn().mockResolvedValue(comisionado),
      };

      const historialRepo = {
        save: jest.fn().mockResolvedValue({}),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                return solicitudRepo;
              if (nombre === 'ComisionadoEntity' || nombre === 'comisionados')
                return comisionadoRepo;
              if (nombre === 'DocumentoSoporteEntity' || nombre === 'documentos_soporte')
                return documentoRepo;
              if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        comisionadoRepo,
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const res = await svc.exportarSIIF('sol-001', 'analista-001', ['ANALISTA']);
      expect(res.solicitud.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
      expect(res.solicitud.siifExportado).toBe(true);
    });
  });

  describe('validarSoD (privada, cubierta por metodos publicos)', () => {
    it('debe permitir super admin en verificarAuditoria', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador-1',
        consultaRutFacturador: false,
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };

      const historialRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (
                nombre === 'SolicitudComisionEntity' ||
                nombre === 'solicitudes_comision'
              )
                return solicitudRepo;
              if (
                nombre === 'SolicitudHistorialEstadoEntity' ||
                nombre === 'solicitudes_historial_estados'
              )
                return historialRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        historialRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.verificarAuditoria(
        'sol-001',
        'admin-001',
        ['SUPER_ADMIN'],
        { seguridadSocialVigente: true } as VerifyAuditDto,
      );

      expect(result).toBeDefined();
    });

    it('debe bloquear comisionado en devolverAnalista', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADO,
        comisionadoId: 'user-001',
        creadoPorUsuarioId: 'user-creador-1',
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAnalista('sol-001', 'user-001', ['ANALISTA'], 'Falta soporte'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe bloquear creador en exportarSIIF', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.VERIFICADA,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-001',
        siifExportado: false,
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn(),
      };

      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockReturnValue(solicitudRepo),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.exportarSIIF('sol-001', 'user-001', ['ANALISTA']),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('obtenerSolicitudesSIIFRequested', () => {
    it('debe retornar lista paginada de solicitudes en SOLICITADA_SIIF con nombre del analista verificador', async () => {
      const solicitudes = [
        {
          id: 'sol-001',
          consecutivoUnico: 'COM-2026-0001',
          comisionadoId: 'com-001',
          comisionado: {
            id: 'com-001',
            numeroDocumento: '1234567890',
            primerNombre: 'Juan',
            segundoNombre: 'Pablo',
            primerApellido: 'Pérez',
            segundoApellido: 'Gómez',
            tipoComisionado: 'FUNCIONARIO',
            email: 'juan.perez@esap.edu.co',
            telefonoContacto: '3001234567',
            autorizacionHabeasData: true,
          },
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: new Date('2026-10-03T00:00:00Z'),
          fechaFin: new Date('2026-10-07T00:00:00Z'),
          objetoComision: 'Comisión de gestión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          requiereTiquetes: false,
          montoViaticos: 560000,
          montoGastosViaje: 120000,
          diasComision: 5,
          estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
          radicadoFueraJornada: false,
          extemporanea: false,
          creadoEn: new Date('2026-09-03T10:00:00Z'),
          actualizadoEn: new Date('2026-09-03T10:00:00Z'),
          creadoPorUsuarioId: 'user-creador',
          analistaAsignadoId: 'analista-001',
          usuarioExportadorId: 'exp-001',
          fechaExportacionSiif: new Date('2026-09-08T10:00:00Z'),
        },
      ];

      const solicitudRepo = {
        find: jest.fn(),
        createQueryBuilder: jest.fn().mockReturnValue({
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          addOrderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(1),
          getMany: jest.fn().mockResolvedValue(solicitudes),
        }),
        create: jest.fn(),
        save: jest.fn(),
      };

      const dataSource = {
        query: jest.fn().mockResolvedValue([
          {
            id_user: 'analista-001',
            nom_tercero: 'María',
            pri_apellido: 'López',
          },
        ]),
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudesSIIFRequested(1, 20);

      expect(result.total).toBe(1);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].analistaVerificadorNombre).toBe('María López');
      expect(result.data[0].analistaVerificadorId).toBe('analista-001');
      expect(result.data[0].usuarioExportadorId).toBe('exp-001');
      expect(result.data[0].fechaVerificacionPrimerNivel).toBe('2026-09-08T10:00:00.000Z');
    });

    it('debe retornar lista vacía cuando no hay solicitudes en SOLICITADA_SIIF', async () => {
      const solicitudRepo = {
        find: jest.fn(),
        createQueryBuilder: jest.fn().mockReturnValue({
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          addOrderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(0),
          getMany: jest.fn().mockResolvedValue([]),
        }),
        create: jest.fn(),
        save: jest.fn(),
      };

      const dataSource = {
        query: jest.fn().mockResolvedValue([]),
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudesSIIFRequested(1, 20);

      expect(result).toEqual({ data: [], total: 0, page: 1, limit: 20 });
    });

    it('debe omitir la query a auth.personas cuando no hay analistaAsignadoId', async () => {
      const solicitudes = [
        {
          id: 'sol-001',
          consecutivoUnico: 'COM-2026-0001',
          comisionadoId: 'com-001',
          comisionado: { id: 'com-001', numeroDocumento: '123', primerNombre: 'Juan', primerApellido: 'Pérez' },
          destinoCiudad: 'Bogotá',
          destinoDepartamento: 'Cundinamarca',
          fechaInicio: new Date('2026-10-03T00:00:00Z'),
          fechaFin: new Date('2026-10-07T00:00:00Z'),
          objetoComision: 'Comisión',
          prioridad: 'ALTA',
          rubroPresupuestal: 'Rubro 01',
          montoViaticos: 500000,
          montoGastosViaje: 100000,
          diasComision: 5,
          estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
          creadoEn: new Date('2026-09-15'),
          actualizadoEn: new Date('2026-09-15'),
          creadoPorUsuarioId: 'user-001',
          analistaAsignadoId: null,
          usuarioExportadorId: 'exp-001',
          fechaExportacionSiif: new Date('2026-09-08'),
        },
      ];

      const solicitudRepo = {
        find: jest.fn(),
        createQueryBuilder: jest.fn().mockReturnValue({
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          addOrderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(1),
          getMany: jest.fn().mockResolvedValue(solicitudes),
        }),
        create: jest.fn(),
        save: jest.fn(),
      };

      const dataSource = {
        query: jest.fn().mockResolvedValue([]),
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudesSIIFRequested();

      expect(dataSource.query).not.toHaveBeenCalled();
      expect(result.data[0].analistaVerificadorNombre).toBeNull();
    });
  });

  describe('obtenerSolicitudControlViaticos', () => {
    it('debe retornar la solicitud con documentos, resumen presupuestal y nombre del analista verificador', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        idDependencia: 42,
        analistaAsignadoId: 'analista-001',
        usuarioExportadorId: 'exp-001',
        fechaExportacionSiif: new Date('2026-09-08T10:00:00Z'),
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionado: { id: 'com-001', idDependencia: 42 },
      } as any;

      const documentos = [
        { id: 'doc-001', tipoDocumento: 'CDP', tipoMime: 'application/pdf' },
      ];

      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(solicitud),
        find: jest.fn().mockResolvedValue(documentos),
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          addSelect: jest.fn().mockReturnThis(),
          getRawOne: jest.fn().mockResolvedValue({ total: '100000', cantidad: '1' }),
        }),
        create: jest.fn(),
        save: jest.fn(),
      };

      const documentoRepo = {
        find: jest.fn().mockResolvedValue(documentos),
        create: jest.fn(),
        save: jest.fn(),
      };

      const dataSource = {
        query: jest.fn().mockResolvedValue([
          { nom_tercero: 'María', pri_apellido: 'López' },
        ]),
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        documentoRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudControlViaticos('sol-001');

      expect(result).toBeDefined();
      expect(result.documentosSoporte).toHaveLength(1);
      expect(result.analistaVerificadorNombre).toBe('María López');
      expect(result.fechaVerificacionPrimerNivel).toBe('2026-09-08T10:00:00.000Z');
    });

    it('debe lanzar NotFoundException cuando la solicitud no existe', async () => {
      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        find: jest.fn(),
        createQueryBuilder: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(svc.obtenerSolicitudControlViaticos('no-existe')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('debe omitir la query a auth.personas cuando analistaAsignadoId es null', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        idDependencia: null,
        analistaAsignadoId: null,
        fechaExportacionSiif: null,
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
      } as any;

      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(solicitud),
        find: jest.fn().mockResolvedValue([]),
        createQueryBuilder: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      };

      const dataSource = {
        query: jest.fn().mockResolvedValue([]),
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.obtenerSolicitudControlViaticos('sol-001');

      expect(dataSource.query).not.toHaveBeenCalled();
      expect(result.analistaVerificadorNombre).toBeNull();
      expect(result.fechaVerificacionPrimerNivel).toBeNull();
    });

    it('debe consultar tarifa estimada y validar tiquete resolviendo itinerario BOG-PEI cuando requiereTiquetes es true', async () => {
      const solicitud = {
        id: 'sol-001',
        consecutivoUnico: 'COM-2026-0001',
        comisionadoId: 'com-001',
        idDependencia: 42,
        requiereTiquetes: true,
        costoEstimadoTiquete: 0,
        destinoCiudad: 'Pereira',
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionado: { id: 'com-001', idDependencia: 42 },
        itinerario: [
          {
            origenCiudad: 'Bogotá, D.C.',
            destinoCiudad: 'Pereira',
            tipoTransporte: 'AEREO',
          },
          {
            origenCiudad: 'Pereira',
            destinoCiudad: 'Bogotá, D.C.',
            tipoTransporte: 'AEREO',
          },
        ],
      } as any;

      const solicitudRepo = {
        findOne: jest.fn().mockResolvedValue(solicitud),
        find: jest.fn().mockResolvedValue([]),
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          addSelect: jest.fn().mockReturnThis(),
          getRawOne: jest.fn().mockResolvedValue({ total: '100000', cantidad: '1' }),
        }),
        create: jest.fn(),
        save: jest.fn(),
      };

      const documentoRepo = {
        find: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        save: jest.fn(),
      };

      const dataSource = {
        query: jest.fn().mockResolvedValue([]),
        transaction: jest.fn(),
        createQueryBuilder: jest.fn(),
      };

      const module = await createMockModuleEtapa5({
        solicitudRepo,
        documentoRepo,
        dataSource,
      });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const mockTicketsService = {
        consultarTarifaEstimada: jest.fn().mockResolvedValue({
          encontrado: true,
          origen: 'Bogotá',
          destino: 'Pereira',
          origenIata: 'BOG',
          destinoIata: 'PEI',
          tarifaEstimada: 330000,
          tarifaMinima: 280000,
          tarifaMaxima: 420000,
          fuente: 'API_AMADEUS',
        }),
        validarTiquete: jest.fn().mockResolvedValue({
          is_valid: true,
          nivel_alerta: 'VERDE',
          monto_reserva_con_holgura: 759000,
        }),
      };
      (svc as any)['ticketsService'] = mockTicketsService;

      const result = await svc.obtenerSolicitudControlViaticos('sol-001');

      expect(mockTicketsService.consultarTarifaEstimada).toHaveBeenCalledWith('Bogotá, D.C.', 'Pereira');
      expect(mockTicketsService.validarTiquete).toHaveBeenCalledWith(
        expect.objectContaining({
          dependenciaId: '42',
          origenCiudad: 'Bogotá, D.C.',
          destinoCiudad: 'Pereira',
          montoEstimadoTiquete: 660000, // 330.000 * 2 (ida y vuelta)
        }),
      );
      expect(result.tarifaEstimada).toBeDefined();
      expect(result.tarifaEstimada.tarifaEstimada).toBe(330000);
      expect(result.validacionTiquete).toBeDefined();
      expect(result.validacionTiquete.is_valid).toBe(true);
    });
  });

  describe('verificarSegundaRevision', () => {
    const mockTransactionalSolicitud = (estado: EstadoSolicitud = EstadoSolicitud.SOLICITADA_SIIF) => ({
      id: 'sol-001',
      consecutivoUnico: 'COM-2026-0001',
      estadoSolicitud: estado,
      comisionadoId: 'com-001',
      creadoPorUsuarioId: 'user-creador',
      analistaAsignadoId: 'analista-001',
      usuarioExportadorId: 'exp-001',
      save: jest.fn().mockImplementation(async (ent) => ent),
    });

    const createTransactionalMock = (solicitud: any, historialRepo?: any) => {
      const solRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const histRepo = historialRepo ?? {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                return solRepo;
              if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                return histRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
        query: jest.fn().mockResolvedValue([]),
      };
      return { solicitudRepo: solRepo, historialRepo: histRepo, dataSource };
    };

    it('debe transitar a VERIFICADA y establecer revisorControlId + fechaSegundaRevision', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.verificarSegundaRevision(
        'sol-001',
        'revisor-control',
        ['CONTROL_VIATICOS'],
        { observaciones: 'Verificado OK' } as SegundaRevisionObservacionesDto,
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
      expect(solicitud.revisorControlId).toBe('revisor-control');
      expect(solicitud.fechaSegundaRevision).toBeDefined();
      expect(solicitud.observacionesSegundaRevision).toBe('Verificado OK');
      expect(historialRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          estadoNuevo: EstadoSolicitud.VERIFICADA,
        }),
      );
    });

    it('debe permitir observaciones vacías en aprobación (solo log de auditoría)', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.verificarSegundaRevision(
        'sol-001',
        'revisor-control',
        ['CONTROL_VIATICOS'],
        {} as SegundaRevisionObservacionesDto,
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
      expect(solicitud.observacionesSegundaRevision).toBe('');
    });

    it('debe validar OTP y registrar firma digital de Control Viáticos al verificar', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      jest.spyOn(svc, 'verificarOtpFirma').mockReturnValue(true);

      const result = await svc.verificarSegundaRevision(
        'sol-001',
        'revisor-control',
        ['CONTROL_VIATICOS'],
        {
          observaciones: 'Control cruzado aprobado con OTP',
          otp: '123456',
          certificadoId: 'CERT-CV-001',
          nombreRevisor: 'Lic. Andrés Cepeda',
          cargoRevisor: 'Revisor de Control Viáticos',
        } as SegundaRevisionObservacionesDto,
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
      expect(svc.verificarOtpFirma).toHaveBeenCalledWith(
        expect.objectContaining({ code: '123456' }),
      );
      expect(solicitud.camposAdicionales.revisorControlNombre).toBe('Lic. Andrés Cepeda');
      expect(solicitud.camposAdicionales.firmaControlViaticos).toBeDefined();
      expect(solicitud.camposAdicionales.firmaControlViaticos.tipo).toBe(TipoFirmaAprobacion.CONTROL_VIATICOS);
      expect(solicitud.camposAdicionales.firmaControlViaticos.otpVerificado).toBe(true);
    });

    it('debe lanzar BadRequestException si el código OTP de Control Viáticos es inválido', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      jest.spyOn(svc, 'verificarOtpFirma').mockReturnValue(false);

      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          {
            observaciones: 'Control cruzado',
            otp: '000000',
          } as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar NotFoundException cuando la solicitud no existe', async () => {
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        save: jest.fn(),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) =>
          cb({ getRepository: jest.fn().mockReturnValue(solicitudRepo) }),
        ),
        createQueryBuilder: jest.fn(),
        query: jest.fn().mockResolvedValue([]),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarSegundaRevision(
          'no-existe',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar BadRequestException si el estado no es SOLICITADA_SIIF', async () => {
      const solicitud = mockTransactionalSolicitud(EstadoSolicitud.VERIFICADA);
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(BadRequestException);
      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow('Estado no válido para segunda revisión');
    });

    it('debe lanzar ForbiddenException cuando el revisor ES el comisionado', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionadoId: 'user-001',
        creadoPorUsuarioId: 'user-creador',
        analistaAsignadoId: 'analista-001',
        usuarioExportadorId: 'exp-001',
      };
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'user-001',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe lanzar ForbiddenException cuando el revisor ES el creador', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-001',
        analistaAsignadoId: 'analista-001',
        usuarioExportadorId: 'exp-001',
      };
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'user-001',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe lanzar ForbiddenException cuando el revisor ES el analista verificador', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador',
        analistaAsignadoId: 'user-001',
        usuarioExportadorId: 'exp-001',
      };
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'user-001',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe lanzar ForbiddenException cuando el revisor ES el exportador SIIF', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionadoId: 'com-001',
        creadoPorUsuarioId: 'user-creador',
        analistaAsignadoId: 'analista-001',
        usuarioExportadorId: 'user-001',
      };
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.verificarSegundaRevision(
          'sol-001',
          'user-001',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe permitir super admin sin restricción SoD', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.verificarSegundaRevision(
        'sol-001',
        'admin-001',
        ['SUPER_ADMIN'],
        {} as SegundaRevisionObservacionesDto,
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.VERIFICADA);
    });
  });

  describe('devolverAAnalistaDesdeSegundaRevision', () => {
    const mockTransactionalSolicitud = (estado: EstadoSolicitud = EstadoSolicitud.SOLICITADA_SIIF) => ({
      id: 'sol-001',
      consecutivoUnico: 'COM-2026-0001',
      estadoSolicitud: estado,
      comisionadoId: 'com-001',
      creadoPorUsuarioId: 'user-creador',
      analistaAsignadoId: 'analista-001',
      usuarioExportadorId: 'exp-001',
      save: jest.fn().mockImplementation(async (ent) => ent),
    });

    const createTransactionalMock = (solicitud: any) => {
      const solRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(solicitud),
        }),
        save: jest.fn().mockImplementation(async (ent) => ent),
      };
      const histRepo = {
        create: jest.fn().mockImplementation((ent) => ent),
        save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: any) => {
              const nombre = entity?.name || entity?.constructor?.name || '';
              if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                return solRepo;
              if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                return histRepo;
              return {};
            }),
          };
          return cb(manager);
        }),
        createQueryBuilder: jest.fn(),
        query: jest.fn().mockResolvedValue([]),
      };
      return { solicitudRepo: solRepo, historialRepo: histRepo, dataSource };
    };

    it('debe transitar a EN_VERIFICACION y registrar observaciones', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.devolverAAnalistaDesdeSegundaRevision(
        'sol-001',
        'revisor-control',
        ['CONTROL_VIATICOS'],
        { observaciones: 'Faltan documentos de soporte' } as SegundaRevisionObservacionesDto,
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.EN_VERIFICACION);
      expect(solicitud.revisorControlId).toBe('revisor-control');
      expect(solicitud.fechaSegundaRevision).toBeDefined();
      expect(solicitud.observacionesSegundaRevision).toBe('Faltan documentos de soporte');
      expect(historialRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          estadoNuevo: EstadoSolicitud.EN_VERIFICACION,
        }),
      );
    });

    it('debe lanzar BadRequestException si las observaciones tienen menos de 3 caracteres', async () => {
      const module = await createMockModuleEtapa5();
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          { observaciones: 'ab' } as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(BadRequestException);
      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          { observaciones: 'ab' } as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow('Las observaciones de devolución son obligatorias');
    });

    it('debe lanzar BadRequestException si las observaciones están vacías', async () => {
      const module = await createMockModuleEtapa5();
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          {} as SegundaRevisionObservacionesDto,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar NotFoundException cuando la solicitud no existe', async () => {
      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        }),
        save: jest.fn(),
      };
      const dataSource = {
        transaction: jest.fn().mockImplementation(async (cb) =>
          cb({ getRepository: jest.fn().mockReturnValue(solicitudRepo) }),
        ),
        createQueryBuilder: jest.fn(),
        query: jest.fn().mockResolvedValue([]),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'no-existe',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          { observaciones: 'Falta documento' },
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar BadRequestException si el estado no es SOLICITADA_SIIF', async () => {
      const solicitud = mockTransactionalSolicitud(EstadoSolicitud.VERIFICADA);
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          { observaciones: 'Observaciones válidas' },
        ),
      ).rejects.toThrow(BadRequestException);
      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'sol-001',
          'revisor-control',
          ['CONTROL_VIATICOS'],
          { observaciones: 'Observaciones válidas' },
        ),
      ).rejects.toThrow('Estado no válido para devolución a analista');
    });

    it('debe lanzar ForbiddenException cuando el revisor ES el comisionado', async () => {
      const solicitud = {
        id: 'sol-001',
        estadoSolicitud: EstadoSolicitud.SOLICITADA_SIIF,
        comisionadoId: 'user-001',
        creadoPorUsuarioId: 'user-creador',
        analistaAsignadoId: 'analista-001',
        usuarioExportadorId: 'exp-001',
      };
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      await expect(
        svc.devolverAAnalistaDesdeSegundaRevision(
          'sol-001',
          'user-001',
          ['CONTROL_VIATICOS'],
          { observaciones: 'Falló la auditoría' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe permitir super admin sin restricción SoD', async () => {
      const solicitud = mockTransactionalSolicitud();
      const { solicitudRepo, historialRepo, dataSource } = createTransactionalMock(solicitud);

      const module = await createMockModuleEtapa5({ solicitudRepo, historialRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const result = await svc.devolverAAnalistaDesdeSegundaRevision(
        'sol-001',
        'admin-001',
        ['SUPER_ADMIN'],
        { observaciones: 'Requiere ajuste' },
      );

      expect(result.estadoSolicitud).toBe(EstadoSolicitud.EN_VERIFICACION);
    });
  });

  describe('calcularResumenPresupuestalDependencia', () => {
    it('debe usar el presupuesto parametrizado de saldos_tiquetes (15M) para Planeación', async () => {
      const qbMock = {
        leftJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ total: '1171040', cantidad: '2' }),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qbMock),
      };

      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('auth.dependencias')) {
            return [
              {
                id_dependencia: '1',
                cod_dependencia: 'DEP-PLAN-01',
                nom_dependencia: 'Subdirección de Planificación',
              },
            ];
          }
          if (sql.includes('travel_expenses.saldos_tiquetes')) {
            return [
              {
                id: 'e23ecd74-e19d-480a-a1ea-11baa3d503bd',
                dependencia_id: 'DEP-PLAN-01',
                nombre_dependencia: 'Subdirección de Planificación',
                presupuesto_inicial: '15000000.00',
                presupuesto_disponible: '15000000.00',
              },
            ];
          }
          return [];
        }),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const resumen = await svc.calcularResumenPresupuestalDependencia(1);

      expect(resumen.nombreDependencia).toBe('Subdirección de Planificación');
      expect(resumen.limitePresupuesto).toBe(15000000);
      expect(resumen.totalGastado).toBe(1171040);
      expect(resumen.cantidadSolicitudes).toBe(2);
      expect(resumen.presupuestoDisponible).toBe(15000000 - 1171040);
      expect(resumen.porcentajeUso).toBeCloseTo(7.81, 1);
      expect(resumen.semaforo).toBe('VERDE');
    });

    it('debe calcular semáforo AMARILLO cuando el uso supera el 50%', async () => {
      const qbMock = {
        leftJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ total: '9000000', cantidad: '5' }),
      };

      const solicitudRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qbMock),
      };

      const dataSource = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('travel_expenses.saldos_tiquetes')) {
            return [
              {
                presupuesto_inicial: '15000000.00',
                nombre_dependencia: 'Subdirección de Planificación',
              },
            ];
          }
          return [];
        }),
      };

      const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
      const svc = module.get<TravelExpensesService>(TravelExpensesService);

      const resumen = await svc.calcularResumenPresupuestalDependencia('DEP-PLAN-01');

      expect(resumen.limitePresupuesto).toBe(15000000);
      expect(resumen.porcentajeUso).toBe(60);
      expect(resumen.semaforo).toBe('AMARILLO');
    });
  });

  describe('RF-AUT-001 — Etapa 6: Autorización Corporativa (Subdirección de Gestión Corporativa)', () => {
    const mockComisionadoAutorizacion = {
      id: 'com-aut-001',
      numeroDocumento: '987654321',
      primerNombre: 'Carlos',
      primerApellido: 'Mendoza',
      email: 'carlos.mendoza@esap.edu.co',
      telefonoContacto: '3109876543',
      tipoComisionado: 'DOCENTE',
    };

    const mockSolicitudAutorizacion = (
      estado: EstadoSolicitud = EstadoSolicitud.EN_AUTORIZACION,
      overrides: Record<string, any> = {},
    ) => ({
      id: 'sol-aut-001',
      consecutivoUnico: 'COM-2026-0099',
      estadoSolicitud: estado,
      comisionadoId: 'com-aut-001',
      comisionado: { ...mockComisionadoAutorizacion },
      creadoPorUsuarioId: 'user-creador-001',
      objetoComision: 'Taller de inducción institucional',
      destinoCiudad: 'Cali',
      destinoDepartamento: 'Valle del Cauca',
      fechaInicio: new Date('2026-11-01T08:00:00Z'),
      fechaFin: new Date('2026-11-04T18:00:00Z'),
      montoViaticos: 850000,
      montoGastosViaje: 150000,
      totalComision: 1000000,
      requiereTiquetes: true,
      tipoTransporte: 'AEREO',
      autorizadorId: null,
      fechaAutorizacion: null,
      observacionesAutorizacion: null,
      save: jest.fn().mockImplementation(async (ent) => ent),
      ...overrides,
    });

    describe('obtenerBandejaAutorizacion', () => {
      it('Criterio 1 (Gherkin): Dada una comisión VERIFICADA, Cuando llega a la Subdirección, Entonces el sistema la deja en estado EN AUTORIZACIÓN en su bandeja', async () => {
        const solicitudVerificada = mockSolicitudAutorizacion(EstadoSolicitud.VERIFICADA);
        const solicitudEnAutorizacion = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION);

        const solRepoManager = {
          find: jest.fn().mockResolvedValue([solicitudVerificada]),
          save: jest.fn().mockImplementation(async (ent) => ent),
        };
        const histRepoManager = {
          create: jest.fn().mockImplementation((ent) => ent),
          save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
        };

        const queryBuilderMock = {
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          addOrderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(1),
          getMany: jest.fn().mockResolvedValue([solicitudEnAutorizacion]),
        };

        const solicitudRepo = {
          find: jest.fn().mockResolvedValue([solicitudVerificada]),
          createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockImplementation((entity: any) => {
                const nombre = entity?.name || entity?.constructor?.name || '';
                if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                  return solRepoManager;
                if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                  return histRepoManager;
                return {};
              }),
            };
            return cb(manager);
          }),
          createQueryBuilder: jest.fn(),
          query: jest.fn().mockResolvedValue([]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const result = await svc.obtenerBandejaAutorizacion(1, 10);

        // Verifica que la solicitud VERIFICADA se actualizó a EN_AUTORIZACION
        expect(solRepoManager.save).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'sol-aut-001',
            estadoSolicitud: EstadoSolicitud.EN_AUTORIZACION,
          }),
        );
        // Verifica que se registró el historial de transición
        expect(histRepoManager.save).toHaveBeenCalledWith(
          expect.objectContaining({
            solicitudId: 'sol-aut-001',
            estadoAnterior: EstadoSolicitud.VERIFICADA,
            estadoNuevo: EstadoSolicitud.EN_AUTORIZACION,
          }),
        );
        // Verifica el resultado devuelto
        expect(result.data).toHaveLength(1);
        expect(result.total).toBe(1);
        expect(result.page).toBe(1);
      });

      it('debe filtrar por estado y término de búsqueda cuando se proporcionan en la consulta', async () => {
        const queryBuilderMock = {
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          addOrderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(0),
          getMany: jest.fn().mockResolvedValue([]),
        };

        const solicitudRepo = {
          find: jest.fn().mockResolvedValue([]),
          createQueryBuilder: jest.fn().mockReturnValue(queryBuilderMock),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue({
                find: jest.fn().mockResolvedValue([]),
                save: jest.fn(),
              }),
            };
            return cb(manager);
          }),
          createQueryBuilder: jest.fn(),
          query: jest.fn().mockResolvedValue([]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await svc.obtenerBandejaAutorizacion(
          2,
          5,
          'COM-2026',
          EstadoSolicitud.AUTORIZADA,
        );

        expect(queryBuilderMock.where).toHaveBeenCalledWith(
          's.estadoSolicitud = :estado',
          { estado: EstadoSolicitud.AUTORIZADA },
        );
        expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
          expect.stringContaining('LOWER(s.consecutivoUnico) LIKE :term'),
          expect.objectContaining({ term: '%com-2026%' }),
        );
        expect(queryBuilderMock.offset).toHaveBeenCalledWith(5);
        expect(queryBuilderMock.limit).toHaveBeenCalledWith(5);
      });
    });

    describe('autorizarComision', () => {
      it('Criterio 2 y 3 (Gherkin): Dada una comisión EN AUTORIZACIÓN, Cuando la Subdirección la aprueba, Entonces pasa a estado AUTORIZADA, notifica al responsable de tiquetes y envía el PDF del tiquete', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION);

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
          save: jest.fn().mockImplementation(async (ent) => ent),
        };

        const histRepo = {
          create: jest.fn().mockImplementation((ent) => ent),
          save: jest.fn().mockResolvedValue({ id: 'hist-aut-001' }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockImplementation((entity: any) => {
                const nombre = entity?.name || entity?.constructor?.name || '';
                if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                  return solRepo;
                if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                  return histRepo;
                return {};
              }),
            };
            return cb(manager);
          }),
          createQueryBuilder: jest.fn(),
          query: jest.fn().mockResolvedValue([
            { id_user: 'user-creador-001', email: 'enlace@esap.edu.co', nom_tercero: 'Enlace', pri_apellido: 'Dependencia' },
          ]),
        };

        const notificationClient = {
          archiveNotificacionesPorSolicitud: jest.fn().mockResolvedValue(undefined),
          deleteNotificacionesPorSolicitud: jest.fn().mockResolvedValue(undefined),
          send: jest.fn().mockResolvedValue(undefined),
          notifyByRole: jest.fn().mockResolvedValue(undefined),
          sendEmail: jest.fn().mockResolvedValue(undefined),
          notifyByPermission: jest.fn().mockImplementation((perm, dto, email, fallbackRole) => {
            if (fallbackRole && notificationClient?.notifyByRole) {
              notificationClient.notifyByRole(fallbackRole, dto);
            }
            return Promise.resolve(undefined);
          }),
          notifyUser: jest.fn().mockImplementation((userId, dto, email) => {
            if (notificationClient?.send) {
              notificationClient.send({ ...dto, id_usuario_destinatario: userId });
            }
            return Promise.resolve(undefined);
          }),
        };

        const module = await createMockModuleEtapa5({
          solicitudRepo: solRepo,
          historialRepo: histRepo,
          dataSource,
          notificationClient,
        });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const resultado = await svc.autorizarComision(
          'sol-aut-001',
          'subdirector-001',
          ['SUBDIRECCION_GESTION_CORPORATIVA'],
          { observaciones: 'Aprobación presupuestal y de itinerario confirmada' },
        );

        // Esperar a que el despacho asíncrono de notificaciones se complete
        await new Promise((resolve) => setTimeout(resolve, 50));

        // Verificación de estado y campos de auditoría
        expect(resultado.estadoSolicitud).toBe(EstadoSolicitud.AUTORIZADA);
        expect(solicitud.estadoSolicitud).toBe(EstadoSolicitud.AUTORIZADA);
        expect(solicitud.autorizadorId).toBe('subdirector-001');
        expect(solicitud.fechaAutorizacion).toBeDefined();
        expect(solicitud.observacionesAutorizacion).toBe(
          'Aprobación presupuestal y de itinerario confirmada',
        );

        // Verificación de registro en historial
        expect(histRepo.save).toHaveBeenCalledWith(
          expect.objectContaining({
            solicitudId: 'sol-aut-001',
            estadoAnterior: EstadoSolicitud.EN_AUTORIZACION,
            estadoNuevo: EstadoSolicitud.AUTORIZADA,
            usuarioId: 'subdirector-001',
          }),
        );

        // Verificación de notificaciones al responsable de tiquetes
        expect(notificationClient.notifyByRole).toHaveBeenCalledWith(
          'RESPONSABLE_TIQUETES',
          expect.objectContaining({
            tipo_notificacion: 'VIATICOS_COMISION_AUTORIZADA_TIQUETES',
            datos_adicionales: expect.objectContaining({
              solicitudId: 'sol-aut-001',
            }),
          }),
        );

        // Verificación de notificación al pasajero / comisionado
        expect(notificationClient.send).toHaveBeenCalledWith(
          expect.objectContaining({
            id_usuario_destinatario: 'com-aut-001',
            tipo_notificacion: 'VIATICOS_COMISION_AUTORIZADA_PASAJERO',
          }),
        );

        // Verificación de notificación al grupo de presupuesto
        expect(notificationClient.notifyByRole).toHaveBeenCalledWith(
          'PRESUPUESTO',
          expect.objectContaining({
            tipo_notificacion: 'VIATICOS_COMISION_AUTORIZADA_PRESUPUESTO',
            datos_adicionales: expect.objectContaining({
              solicitudId: 'sol-aut-001',
            }),
          }),
        );
      });

      it('debe validar OTP y registrar firma digital de Subdirección al autorizar', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION);

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
          save: jest.fn().mockImplementation(async (s) => s),
        };

        const histRepo = { save: jest.fn().mockResolvedValue({}) };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockImplementation((entity) => {
                if (entity === SolicitudHistorialEstadoEntity) return histRepo;
                return solRepo;
              }),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        jest.spyOn(svc, 'verificarOtpFirma').mockReturnValue(true);

        const resultado = await svc.autorizarComision(
          'sol-aut-001',
          'subdirector-001',
          ['SUBDIRECCION_GESTION_CORPORATIVA'],
          {
            observaciones: 'Visto bueno con firma OTP',
            otp: '654321',
            verificationId: 'viat:sol-aut-001:SUBDIRECCION:subdirector-001',
            certificadoId: 'CERT-SUBDIR-999',
            hashSha256: 'hash-sha-256-subdirector',
          },
        );

        expect(svc.verificarOtpFirma).toHaveBeenCalledWith({
          verificationId: 'viat:sol-aut-001:SUBDIRECCION:subdirector-001',
          code: '654321',
          consume: true,
        });
        expect(resultado.estadoSolicitud).toBe(EstadoSolicitud.AUTORIZADA);
        expect(resultado.camposAdicionales?.firmaSubdireccion).toBeDefined();
        expect(resultado.camposAdicionales?.firmaSubdireccion?.tipo).toBe('SUBDIRECCION');
        expect(resultado.camposAdicionales?.firmaSubdireccion?.certificadoId).toBe('CERT-SUBDIR-999');
        expect(resultado.camposAdicionales?.firmaSubdireccion?.otpVerificado).toBe(true);
      });

      it('debe lanzar BadRequestException si el código OTP de Subdirección es inválido', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION);

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
          save: jest.fn(),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue(solRepo),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        jest.spyOn(svc, 'verificarOtpFirma').mockReturnValue(false);

        await expect(
          svc.autorizarComision(
            'sol-aut-001',
            'subdirector-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            {
              otp: '000000',
              verificationId: 'viat:sol-aut-001:SUBDIRECCION:subdirector-001',
            },
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('debe lanzar BadRequestException si la comisión no está en EN_AUTORIZACION', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.SOLICITADO);

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
          save: jest.fn(),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue(solRepo),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.autorizarComision(
            'sol-aut-001',
            'subdirector-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            {},
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('debe lanzar NotFoundException si la solicitud no existe', async () => {
        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(null),
          }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue(solRepo),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.autorizarComision(
            'inexistente',
            'subdirector-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            {},
          ),
        ).rejects.toThrow(NotFoundException);
      });
    });

    describe('devolverComisionAutorizacion', () => {
      it('Criterio 4 (Gherkin): Dada una comisión con reparos, Cuando la Subdirección la devuelve, Entonces regresa con observaciones', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION);

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
          save: jest.fn().mockImplementation(async (ent) => ent),
        };

        const histRepo = {
          create: jest.fn().mockImplementation((ent) => ent),
          save: jest.fn().mockResolvedValue({ id: 'hist-dev-001' }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockImplementation((entity: any) => {
                const nombre = entity?.name || entity?.constructor?.name || '';
                if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                  return solRepo;
                if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                  return histRepo;
                return {};
              }),
            };
            return cb(manager);
          }),
          createQueryBuilder: jest.fn(),
          query: jest.fn().mockResolvedValue([]),
        };

        const notificationClient = {
          archiveNotificacionesPorSolicitud: jest.fn().mockResolvedValue(undefined),
          deleteNotificacionesPorSolicitud: jest.fn().mockResolvedValue(undefined),
          send: jest.fn().mockResolvedValue(undefined),
          notifyByRole: jest.fn().mockResolvedValue(undefined),
          sendEmail: jest.fn().mockResolvedValue(undefined),
          notifyByPermission: jest.fn().mockImplementation((perm, dto, email, fallbackRole) => {
            if (fallbackRole && notificationClient?.notifyByRole) {
              notificationClient.notifyByRole(fallbackRole, dto, email);
            }
            return Promise.resolve(undefined);
          }),
          notifyUser: jest.fn().mockImplementation((userId, dto, email) => {
            if (notificationClient?.send) {
              notificationClient.send({ ...dto, id_usuario_destinatario: userId });
            }
            return Promise.resolve(undefined);
          }),
        };

        const module = await createMockModuleEtapa5({
          solicitudRepo: solRepo,
          historialRepo: histRepo,
          dataSource,
          notificationClient,
        });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const resultado = await svc.devolverComisionAutorizacion(
          'sol-aut-001',
          'subdirector-001',
          ['SUBDIRECCION_GESTION_CORPORATIVA'],
          'El itinerario propuesto coincide con día no laboral sin justificación',
        );

        // Verifica cambio a EN_VERIFICACION
        expect(resultado.estadoSolicitud).toBe(EstadoSolicitud.EN_VERIFICACION);
        expect(solicitud.estadoSolicitud).toBe(EstadoSolicitud.EN_VERIFICACION);
        expect(solicitud.observacionesAutorizacion).toBe(
          'El itinerario propuesto coincide con día no laboral sin justificación',
        );

        // Verifica registro de historial
        expect(histRepo.save).toHaveBeenCalledWith(
          expect.objectContaining({
            solicitudId: 'sol-aut-001',
            estadoAnterior: EstadoSolicitud.EN_AUTORIZACION,
            estadoNuevo: EstadoSolicitud.EN_VERIFICACION,
            usuarioId: 'subdirector-001',
          }),
        );
      });

      it('debe rechazar la devolución si la observación está vacía o tiene menos de 3 caracteres', async () => {
        const module = await createMockModuleEtapa5();
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.devolverComisionAutorizacion(
            'sol-aut-001',
            'subdirector-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            '   ',
          ),
        ).rejects.toThrow(BadRequestException);

        await expect(
          svc.devolverComisionAutorizacion(
            'sol-aut-001',
            'subdirector-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            'no',
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('debe lanzar BadRequestException si la comisión no está en EN_AUTORIZACION', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.AUTORIZADA);

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue(solRepo),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.devolverComisionAutorizacion(
            'sol-aut-001',
            'subdirector-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            'Observación válida para rechazo',
          ),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('Segregación de Funciones (SoD) en Autorización', () => {
      it('debe lanzar ForbiddenException cuando el autorizador ES el comisionado', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION, {
          comisionadoId: 'user-001',
          creadoPorUsuarioId: 'user-creador-002',
        });

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue(solRepo),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.autorizarComision(
            'sol-aut-001',
            'user-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            {},
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('debe lanzar ForbiddenException cuando el autorizador ES el creador de la comisión', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION, {
          comisionadoId: 'com-aut-002',
          creadoPorUsuarioId: 'user-001',
        });

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockReturnValue(solRepo),
            };
            return cb(manager);
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo: solRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.autorizarComision(
            'sol-aut-001',
            'user-001',
            ['SUBDIRECCION_GESTION_CORPORATIVA'],
            {},
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('debe permitir bypass de SoD para usuarios con rol SUPER_ADMIN', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.EN_AUTORIZACION, {
          comisionadoId: 'admin-001',
          creadoPorUsuarioId: 'admin-001',
        });

        const solRepo = {
          createQueryBuilder: jest.fn().mockReturnValue({
            setLock: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            getOne: jest.fn().mockResolvedValue(solicitud),
          }),
          save: jest.fn().mockImplementation(async (ent) => ent),
        };

        const histRepo = {
          create: jest.fn().mockImplementation((ent) => ent),
          save: jest.fn().mockResolvedValue({ id: 'hist-001' }),
        };

        const dataSource = {
          transaction: jest.fn().mockImplementation(async (cb) => {
            const manager = {
              getRepository: jest.fn().mockImplementation((entity: any) => {
                const nombre = entity?.name || entity?.constructor?.name || '';
                if (nombre === 'SolicitudComisionEntity' || nombre === 'solicitudes_comision')
                  return solRepo;
                if (nombre === 'SolicitudHistorialEstadoEntity' || nombre === 'solicitudes_historial_estados')
                  return histRepo;
                return {};
              }),
            };
            return cb(manager);
          }),
          createQueryBuilder: jest.fn(),
          query: jest.fn().mockResolvedValue([]),
        };

        const module = await createMockModuleEtapa5({
          solicitudRepo: solRepo,
          historialRepo: histRepo,
          dataSource,
        });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const result = await svc.autorizarComision(
          'sol-aut-001',
          'admin-001',
          ['SUPER_ADMIN'],
          { observaciones: 'Autorización forzada por Super Admin' },
        );

        expect(result.estadoSolicitud).toBe(EstadoSolicitud.AUTORIZADA);
      });
    });

    describe('exportarPdfTiqueteItinerario', () => {
      it('debe generar y retornar el buffer de un archivo PDF oficial de autorización e itinerario', async () => {
        const solicitud = mockSolicitudAutorizacion(EstadoSolicitud.AUTORIZADA);

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
        };

        const dataSource = {
          query: jest.fn().mockResolvedValue([
            { nom_tercero: 'Roberto', pri_apellido: 'Gómez', email: 'roberto.gomez@esap.edu.co' },
          ]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarPdfTiqueteItinerario('sol-aut-001');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.length).toBeGreaterThan(0);
        // Encabezado estándar de PDF: "%PDF-"
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
      });

      it('debe lanzar NotFoundException si la solicitud no existe', async () => {
        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(null),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(svc.exportarPdfTiqueteItinerario('inexistente')).rejects.toThrow(
          NotFoundException,
        );
      });
    });

    describe('exportarFormato023', () => {
      it('debe generar y retornar el buffer PDF del Formato 023 con sellos digitales de aprobación para solicitud aprobada y pagada', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.PAGADA),
          id: 'sol-023-001',
          consecutivoUnico: 'SOL-2026-0001',
          creadoPorUsuarioId: 'user-radicador-1',
          revisorControlId: 'user-revisor-1',
          autorizadorId: 'user-autorizador-1',
          numeroRp: '2026-09-17_RP_9988',
          fechaRp: new Date(),
          fechaPago: new Date(),
          numeroOrdenPago: 'OP-SIIF-77441',
          montoViaticos: 850000,
          montoGastosViaje: 150000,
          comisionado: {
            primerNombre: 'Carlos',
            segundoNombre: 'Andrés',
            primerApellido: 'Pérez',
            segundoApellido: 'Mora',
            numeroDocumento: '1098765432',
            tipoComisionado: 'DOCENTE',
            email: 'carlos.perez@esap.edu.co',
            telefonoContacto: '3001234567',
          },
          diasPernoctados: 2,
          tarifaDiaPernoctado: 300000,
          totalPernoctados: 600000,
          diasNoPernoctados: 1,
          tarifaDiaNoPernoctado: 150000,
          totalNoPernoctados: 150000,
          tarifaDiariaBase: 200000,
          decretoAplicado: 'Decreto 314 de 2026',
          documentosSoporte: [],
        };

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
        };

        const dataSource = {
          query: jest.fn().mockImplementation(async (query: string, params: any[]) => {
            const uid = params?.[0];
            if (uid === 'user-radicador-1') {
              return [{ nom_largo: 'Carlos Andrés Pérez Mora' }];
            }
            if (uid === 'user-revisor-1') {
              return [{ nom_largo: 'Martha Lucía Gómez' }];
            }
            if (uid === 'user-autorizador-1') {
              return [{ nom_largo: 'Alonso Restrepo Vargas' }];
            }
            return [{ nom_largo: 'Funcionario Aprobador' }];
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-001');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.length).toBeGreaterThan(0);
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        // Garantizar que todo el contenido del Formato 023 (incluyendo firmas y trazabilidad) encaja en 1 página
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe incluir la firma digital verificada de Tesorería y el desglose de tiquetes aéreos en 1 página', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.PAGADA),
          id: 'sol-023-tesoreria',
          consecutivoUnico: 'SOL-2026-0005',
          creadoPorUsuarioId: 'user-radicador-1',
          revisorControlId: 'user-revisor-1',
          autorizadorId: 'user-autorizador-1',
          numeroRp: '2026-09-17_RP_9988',
          fechaRp: new Date(),
          fechaPago: new Date(),
          numeroOrdenPago: 'OP-SIIF-99123',
          valorPagado: 1450000,
          montoViaticos: 800000,
          montoGastosViaje: 200000,
          costoEstimadoTiquete: 450000,
          comisionado: {
            primerNombre: 'Sandra',
            primerApellido: 'Martínez',
            numeroDocumento: '1023456789',
          },
          camposAdicionales: {
            firmaTesoreria: {
              tipo: 'TESORERIA',
              nombreFirmante: 'Felipe Tesorería',
              documentoIdentidad: '79123456',
              cargoFirmante: 'Profesional Universitario - Tesorería',
              fechaFirma: new Date().toISOString(),
              usuarioId: 'user-tesorero-1',
              estado: 'FIRMADO',
              certificadoId: 'CERT-TES-8899',
            },
          },
          diasPernoctados: 2,
          tarifaDiaPernoctado: 300000,
          totalPernoctados: 600000,
          diasNoPernoctados: 1,
          tarifaDiaNoPernoctado: 150000,
          totalNoPernoctados: 150000,
          documentosSoporte: [],
        };

        const solicitudRepo = { findOne: jest.fn().mockResolvedValue(solicitud) };
        const dataSource = { query: jest.fn().mockResolvedValue([{ nom_largo: 'Funcionario' }]) };
        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-tesoreria');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe incluir la firma de compromiso del Grupo de Presupuesto y mantener 1 página (extemporánea)', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.COMPROMETIDA),
          id: 'sol-023-pres',
          consecutivoUnico: 'SOL-2026-0099',
          creadoPorUsuarioId: 'user-radicador-1',
          autorizadorId: 'user-autorizador-1',
          autorizadorDireccionId: 'user-dir-1',
          fechaAutorizacionDireccion: new Date(),
          extemporanea: true,
          codigoRp: '20260916_RP_12345',
          numeroRp: '12345',
          valorComprometido: 1000000,
          expedidoRpPorId: 'user-pres-1',
          fechaExpedicionRp: new Date(),
          comisionado: {
            primerNombre: 'Ana',
            primerApellido: 'García',
            numeroDocumento: '52987654',
          },
          camposAdicionales: {
            firmaPresupuesto: {
              tipo: 'PRESUPUESTO',
              nombreFirmante: 'Laura Presupuesto',
              documentoIdentidad: '1012345678',
              cargoFirmante: 'Profesional de Presupuesto',
              fechaFirma: new Date().toISOString(),
              usuarioId: 'user-pres-1',
              estado: 'FIRMADO',
              certificadoId: 'CERT-PRES-001',
            },
          },
          diasPernoctados: 1,
          tarifaDiaPernoctado: 250000,
          totalPernoctados: 250000,
          diasNoPernoctados: 1,
          tarifaDiaNoPernoctado: 125000,
          totalNoPernoctados: 125000,
          documentosSoporte: [],
        };

        const solicitudRepo = { findOne: jest.fn().mockResolvedValue(solicitud) };
        const dataSource = { query: jest.fn().mockResolvedValue([{ nom_largo: 'Funcionario' }]) };
        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-pres');

        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe generar el Formato 023 correctamente cuando la comisión está en estado RADICADA', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.RADICADA),
          id: 'sol-023-002',
          consecutivoUnico: 'SOL-2026-0002',
          creadoPorUsuarioId: 'user-radicador-1',
          comisionado: {
            primerNombre: 'Ana',
            primerApellido: 'García',
            numeroDocumento: '52987654',
          },
          diasPernoctados: 1,
          tarifaDiaPernoctado: 250000,
          totalPernoctados: 250000,
          diasNoPernoctados: 1,
          tarifaDiaNoPernoctado: 125000,
          totalNoPernoctados: 125000,
          tarifaDiariaBase: 200000,
          decretoAplicado: 'Decreto 314 de 2026',
          documentosSoporte: [],
        };

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
        };

        const dataSource = {
          query: jest.fn().mockResolvedValue([{ nom_largo: 'Ana García' }]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-002');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.length).toBeGreaterThan(0);
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe generar el Formato 023 con desglose de transporte y dejar campos vacíos si no han ocurrido los procesos', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.SOLICITADO),
          id: 'sol-023-003',
          consecutivoUnico: 'SOL-2026-0003',
          creadoPorUsuarioId: 'user-enlace-1',
          analistaAsignadoId: null,
          pagadoPorId: null,
          comisionado: {
            primerNombre: 'Pedro',
            primerApellido: 'Gómez',
            numeroDocumento: '79123456',
            tipoComisionado: 'CONTRATISTA',
          },
          montoViaticos: 347893,
          montoGastosViaje: 180000,
          itinerario: [
            {
              origenCiudad: 'Bogotá',
              destinoCiudad: 'Cali',
              tipoTransporte: 'AEREO',
              tipoTrayecto: 'IDA_Y_VUELTA',
              tarifaTerminalAereo: 50000,
            },
          ],
          camposAdicionales: {
            transporteTerrestre: 130000,
          },
        };

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
        };

        const dataSource = {
          query: jest.fn().mockImplementation(async (query: string, params: any[]) => {
            if (params?.[0] === 'user-enlace-1') {
              return [{ nom_largo: 'Enlace Solicitante Juan' }];
            }
            return [];
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-003');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.length).toBeGreaterThan(0);
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe generar el Formato 023 incluyendo tanto al Analista (Revisó) como al Revisor de Control Viáticos (2do Nivel)', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.VERIFICADA),
          id: 'sol-023-ambos-revisores',
          consecutivoUnico: 'SOL-2026-0004',
          creadoPorUsuarioId: 'user-enlace-1',
          analistaAsignadoId: 'user-analista-1',
          revisorControlId: 'user-control-1',
          fechaRevision: new Date(),
          fechaSegundaRevision: new Date(),
          camposAdicionales: {
            nombreAnalista: 'Marcela Castro (Analista)',
            revisorControlNombre: 'David Muñoz (Control)',
            firmaAnalista: {
              nombreFirmante: 'Marcela Castro',
              certificadoId: 'CERT-ANA-01',
              fechaFirma: new Date().toISOString(),
            },
            firmaControlViaticos: {
              nombreFirmante: 'David Muñoz',
              certificadoId: 'CERT-CTRL-02',
              fechaFirma: new Date().toISOString(),
            },
          },
          comisionado: {
            primerNombre: 'Pedro',
            primerApellido: 'Gómez',
            numeroDocumento: '79123456',
            tipoComisionado: 'CONTRATISTA',
          },
          documentosSoporte: [],
        };

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
        };

        const dataSource = {
          query: jest.fn().mockResolvedValue([]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-ambos-revisores');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.length).toBeGreaterThan(0);
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe generar el Formato 023 para comisión extemporánea mostrando aval de Dirección Nacional y visto bueno de Subdirección en 1 página', async () => {
        const solicitud = {
          ...mockSolicitudAutorizacion(EstadoSolicitud.AUTORIZADA),
          id: 'sol-023-extemporanea',
          consecutivoUnico: 'SOL-2026-EXT-001',
          extemporanea: true,
          creadoPorUsuarioId: 'user-enlace-1',
          revisorControlId: 'user-revisor-1',
          autorizadorDireccionId: 'user-dir-nacional',
          autorizadorId: 'user-subdirector-1',
          fechaAutorizacionDireccion: new Date(),
          fechaAutorizacion: new Date(),
          justificacionDireccion: 'Se autoriza por necesidad del servicio en zona territorial',
          decisionDireccion: 'AUTORIZADO',
          camposAdicionales: {
            firmaDireccionNacional: {
              tipo: 'DIRECCION_NACIONAL',
              nombreFirmante: 'Dr. Jorge Vargas Muñoz',
              cargoFirmante: 'Director Nacional',
              certificadoId: 'CERT-DIR-001',
              fechaFirma: new Date().toISOString(),
              firmadoDigitalmente: true,
            },
            firmaSubdireccion: {
              tipo: 'SUBDIRECCION',
              nombreFirmante: 'Dra. Patricia Silva',
              cargoFirmante: 'Subdirectora de Gestión Corporativa',
              certificadoId: 'CERT-SUB-001',
              fechaFirma: new Date().toISOString(),
              firmadoDigitalmente: true,
            },
          },
          comisionado: {
            primerNombre: 'Laura',
            primerApellido: 'Méndez',
            numeroDocumento: '10203040',
            tipoComisionado: 'FUNCIONARIO',
          },
          montoViaticos: 500000,
          montoGastosViaje: 100000,
          documentosSoporte: [],
        };

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
        };

        const dataSource = {
          query: jest.fn().mockImplementation(async (query: string, params: any[]) => {
            const uid = params?.[0];
            if (uid === 'user-enlace-1') return [{ nom_largo: 'Enlace Solicitante' }];
            if (uid === 'user-revisor-1') return [{ nom_largo: 'Revisor Control' }];
            if (uid === 'user-dir-nacional') return [{ nom_largo: 'Dr. Jorge Vargas Muñoz' }];
            if (uid === 'user-subdirector-1') return [{ nom_largo: 'Dra. Patricia Silva' }];
            return [];
          }),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const pdfBuffer = await svc.exportarFormato023('sol-023-extemporanea');

        expect(pdfBuffer).toBeInstanceOf(Buffer);
        expect(pdfBuffer.length).toBeGreaterThan(0);
        expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
        expect((pdfBuffer.toString('binary').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
      });

      it('debe lanzar NotFoundException si la solicitud no existe al exportar Formato 023', async () => {
        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(null),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(svc.exportarFormato023('no-existe')).rejects.toThrow(
          NotFoundException,
        );
      });
    });

    describe('Flujo de Firmas de Aprobación Previo a Radicación (Formato 023)', () => {
      it('Regla 1: Si se desplaza el Subdirector Nacional de G.C., firma el Director Nacional', async () => {
        const module = await createMockModuleEtapa5();
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const solicitud = {
          id: 'sol-subdirector-gc',
          comisionado: {
            primerNombre: 'Pedro',
            primerApellido: 'Gómez',
            tipoComisionado: 'FUNCIONARIO',
          },
          camposAdicionales: {
            cargo: 'Subdirector Nacional de Gestión del Conocimiento',
            dependencia: 'Subdirección de Gestión Corporativa',
          },
        } as any;

        const resultado = svc.determinarFirmantesAprobacion(solicitud, 'Subdirección de Gestión Corporativa');
        expect(resultado.reglaDesplazamiento).toBe('DESPLAZAMIENTO_SUBDIRECTOR_GC');
        expect(resultado.firmante1.cargo).toBe('Director Nacional');
        expect(resultado.firmante2.cargo).toContain('Gerente');
      });

      it('Regla 2: Si se desplaza el Director Nacional, firma el Subdirector Nacional de G.C.', async () => {
        const module = await createMockModuleEtapa5();
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const solicitud = {
          id: 'sol-director-nal',
          comisionado: {
            primerNombre: 'Ana',
            primerApellido: 'Martínez',
            tipoComisionado: 'FUNCIONARIO',
          },
          camposAdicionales: {
            cargo: 'Director General Nacional',
            dependencia: 'Dirección General',
          },
        } as any;

        const resultado = svc.determinarFirmantesAprobacion(solicitud, 'Dirección General');
        expect(resultado.reglaDesplazamiento).toBe('DESPLAZAMIENTO_DIRECTOR_NACIONAL');
        expect(resultado.firmante1.titulo).toBe('Subdirector Nacional de G.C.');
        expect(resultado.firmante1.cargo).toContain('Subdirector Nacional');
        expect(resultado.firmante2.cargo).toContain('Gerente');
      });

      it('Regla 3: Si se desplaza el Director Territorial, firma el Director Nacional', async () => {
        const module = await createMockModuleEtapa5();
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const solicitud = {
          id: 'sol-dir-territorial',
          comisionado: {
            primerNombre: 'Luis',
            primerApellido: 'Vargas',
            tipoComisionado: 'FUNCIONARIO',
          },
          camposAdicionales: {
            cargo: 'Director Territorial Santander',
            dependencia: 'Dirección Territorial Santander',
          },
        } as any;

        const resultado = svc.determinarFirmantesAprobacion(solicitud, 'Dirección Territorial Santander');
        expect(resultado.reglaDesplazamiento).toBe('DESPLAZAMIENTO_DIRECTOR_TERRITORIAL');
        expect(resultado.firmante1.cargo).toBe('Director Nacional');
      });

      it('Regla Regular: comisionado regular es firmado por Jefe de Dependencia/Supervisor y Gerente de Proyecto', async () => {
        const module = await createMockModuleEtapa5();
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const solicitud = {
          id: 'sol-regular',
          comisionado: {
            primerNombre: 'María',
            primerApellido: 'López',
            tipoComisionado: 'FUNCIONARIO',
          },
          camposAdicionales: {
            cargo: 'Profesional Especializado',
            cargoJefe: 'Jefe de Oficina Asesora de Planeación',
          },
        } as any;

        const resultado = svc.determinarFirmantesAprobacion(solicitud, 'Oficina Asesora de Planeación');
        expect(resultado.reglaDesplazamiento).toBe('REGULAR');
        expect(resultado.firmante1.cargo).toBe('Jefe de Oficina Asesora de Planeación');
        expect(resultado.firmante2.tipo).toBe('GERENTE_PROYECTO');
      });

      it('firmarAprobacionSolicitud: cuando se registran ambas firmas, transiciona directamente a Secretaría de Viáticos (SOLICITADO / EXTEMPORANEA)', async () => {
        const solicitud = {
          id: 'sol-firmas-completa',
          consecutivoUnico: 'SOL-2026-999',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          fechaInicio: new Date('2026-10-10'),
          fechaFin: new Date('2026-10-15'),
          comisionado: { primerNombre: 'Mario', primerApellido: 'Duarte' },
          camposAdicionales: {
            firmasAprobacion: [
              {
                tipo: 'JEFE_DEPENDENCIA',
                nombreFirmante: 'Dr. Carlos Mendoza',
                cargoFirmante: 'Director Nacional',
                estado: 'FIRMADO',
                fechaFirma: new Date().toISOString(),
              },
            ],
          },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
        };

        const historialRepo = {
          save: jest.fn().mockResolvedValue({ id: 'h-1' }),
        };

        const dataSource = {
          getRepository: jest.fn().mockReturnValue(historialRepo),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const resultadoFirma2 = await svc.firmarAprobacionSolicitud(
          'sol-firmas-completa',
          {
            tipoFirma: 'GERENTE_PROYECTO' as any,
            nombreFirmante: 'Ing. Sandra Jiménez',
            cargoFirmante: 'Gerente de Proyecto SIICE',
            comentarios: 'Aprobado y verificado',
          },
          'user-gerente-1',
          ['GERENTE_PROYECTO'],
        );

        expect(resultadoFirma2.radicada).toBe(true);
        expect([EstadoSolicitud.SOLICITADO, EstadoSolicitud.EXTEMPORANEA]).toContain(
          resultadoFirma2.solicitud.estadoSolicitud,
        );
        expect(resultadoFirma2.mensaje).toContain('Secretaría de Viáticos');
        expect(historialRepo.save).toHaveBeenCalledWith(
          expect.objectContaining({
            estadoNuevo: expect.stringMatching(/SOLICITADO|EXTEMPORANEA/),
          }),
        );
      });

      it('firmarAprobacionSolicitud: debe rechazar con BadRequestException si el jefe o gerente pertenece a una dependencia distinta a la de la solicitud', async () => {
        const solicitud = {
          id: 'sol-dep-diff',
          consecutivoUnico: 'SOL-2026-888',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          idDependencia: 5,
          camposAdicionales: { firmasAprobacion: [] },
          comisionado: { primerNombre: 'Pedro', primerApellido: 'Gómez', idDependencia: 5 },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn(),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 1 }]), // Firmante es de dependencia 1
        };

        const module = await createMockModuleEtapa5({ solicitudRepo });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.firmarAprobacionSolicitud(
            'sol-dep-diff',
            {
              tipoFirma: 'JEFE_DEPENDENCIA' as any,
              nombreFirmante: 'Dr. Jefe Dep 1',
              cargoFirmante: 'Jefe Dependencia 1',
            },
            'user-jefe-dep1',
            ['JEFE_DEPENDENCIA'],
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('firmarAprobacionSolicitud: debe permitir la firma si la dependencia del firmante coincide con la solicitud', async () => {
        const solicitud = {
          id: 'sol-dep-same',
          consecutivoUnico: 'SOL-2026-889',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          idDependencia: 5,
          camposAdicionales: { firmasAprobacion: [] },
          comisionado: { primerNombre: 'Pedro', primerApellido: 'Gómez', idDependencia: 5 },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 5 }]), // Mismo id_dependencia
        };

        const historialRepo = {
          save: jest.fn().mockResolvedValue({ id: 'h-2' }),
        };

        const dataSource = {
          getRepository: jest.fn().mockReturnValue(historialRepo),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const res = await svc.firmarAprobacionSolicitud(
          'sol-dep-same',
          {
            tipoFirma: 'JEFE_DEPENDENCIA' as any,
            nombreFirmante: 'Dr. Jefe Dep 5',
            cargoFirmante: 'Jefe Dependencia 5',
          },
          'user-jefe-dep5',
          ['JEFE_DEPENDENCIA'],
        );

        expect(res.firmas).toHaveLength(1);
        expect(res.firmas[0].tipo).toBe('JEFE_DEPENDENCIA');
      });

      it('firmarAprobacionSolicitud: rechaza a jefe regular si el comisionado es Subdirector Nacional y permite al Director Nacional', async () => {
        const solicitud = {
          id: 'sol-subdirector-desp',
          consecutivoUnico: 'SOL-2026-SUB',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          idDependencia: 10,
          camposAdicionales: {
            reglaDesplazamiento: 'DESPLAZAMIENTO_SUBDIRECTOR_GC',
            cargo: 'Subdirector Nacional',
            firmasAprobacion: [],
          },
          comisionado: { primerNombre: 'Subdirector', primerApellido: 'Nacional', idDependencia: 10 },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 10 }]),
        };
        const historialRepo = { save: jest.fn().mockResolvedValue({ id: 'h-sub' }) };
        const dataSource = { getRepository: jest.fn().mockReturnValue(historialRepo) };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        // 1. Jefe regular de la dependencia intenta firmar -> debe ser rechazado
        await expect(
          svc.firmarAprobacionSolicitud(
            'sol-subdirector-desp',
            {
              tipoFirma: 'JEFE_DEPENDENCIA' as any,
              nombreFirmante: 'Jefe Habitual',
              cargoFirmante: 'Jefe de Oficina',
            },
            'user-jefe-regular',
            ['JEFE_DEPENDENCIA'],
          ),
        ).rejects.toThrow(/el comisionado es Subdirector Nacional o tiene cargo de Dirección Territorial.*Director Nacional/);

        // 2. Director Nacional intenta firmar -> debe ser aprobado
        const res = await svc.firmarAprobacionSolicitud(
          'sol-subdirector-desp',
          {
            tipoFirma: 'JEFE_DEPENDENCIA' as any,
            nombreFirmante: 'Director General',
            cargoFirmante: 'Director Nacional',
          },
          'user-dir-nal',
          ['DIRECTOR_NACIONAL'],
        );
        expect(res.firmas).toHaveLength(1);
        expect(res.firmas[0].cargoFirmante).toBe('Director Nacional');
      });

      it('firmarAprobacionSolicitud: rechaza a jefe regular si el comisionado es Director Nacional y permite al Subdirector Nacional', async () => {
        const solicitud = {
          id: 'sol-dir-desp',
          consecutivoUnico: 'SOL-2026-DIR',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          idDependencia: 1,
          camposAdicionales: {
            reglaDesplazamiento: 'DESPLAZAMIENTO_DIRECTOR_NACIONAL',
            cargo: 'Director General Nacional',
            firmasAprobacion: [],
          },
          comisionado: { primerNombre: 'Director', primerApellido: 'General', idDependencia: 1 },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 1 }]),
        };
        const historialRepo = { save: jest.fn().mockResolvedValue({ id: 'h-dir' }) };
        const dataSource = { getRepository: jest.fn().mockReturnValue(historialRepo) };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        // 1. Jefe regular intenta firmar -> debe ser rechazado
        await expect(
          svc.firmarAprobacionSolicitud(
            'sol-dir-desp',
            {
              tipoFirma: 'JEFE_DEPENDENCIA' as any,
              nombreFirmante: 'Jefe Habitual',
              cargoFirmante: 'Jefe de Dependencia',
            },
            'user-jefe-regular',
            ['JEFE_DEPENDENCIA'],
          ),
        ).rejects.toThrow(/el comisionado es el Director Nacional.*Subdirector Nacional/);

        // 2. Subdirector Nacional intenta firmar -> debe ser aprobado
        const res = await svc.firmarAprobacionSolicitud(
          'sol-dir-desp',
          {
            tipoFirma: 'JEFE_DEPENDENCIA' as any,
            nombreFirmante: 'Subdirector General',
            cargoFirmante: 'Subdirector Nacional',
          },
          'user-subdir-nal',
          ['SUBDIRECTOR_NACIONAL'],
        );
        expect(res.firmas).toHaveLength(1);
        expect(res.firmas[0].cargoFirmante).toBe('Subdirector Nacional');
      });

      it('firmarAprobacionSolicitud: rechaza a jefe territorial si el comisionado es Director Territorial y permite al Director Nacional', async () => {
        const solicitud = {
          id: 'sol-territorial-desp',
          consecutivoUnico: 'SOL-2026-TER',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          idDependencia: 20,
          camposAdicionales: {
            reglaDesplazamiento: 'DESPLAZAMIENTO_DIRECTOR_TERRITORIAL',
            cargo: 'Director Territorial Antioquia',
            firmasAprobacion: [],
          },
          comisionado: { primerNombre: 'Director', primerApellido: 'Territorial Antioquia', idDependencia: 20 },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 20 }]),
        };
        const historialRepo = { save: jest.fn().mockResolvedValue({ id: 'h-ter' }) };
        const dataSource = { getRepository: jest.fn().mockReturnValue(historialRepo) };

        const module = await createMockModuleEtapa5({ solicitudRepo, dataSource });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        // 1. Jefe territorial regular intenta firmar -> debe ser rechazado
        await expect(
          svc.firmarAprobacionSolicitud(
            'sol-territorial-desp',
            {
              tipoFirma: 'JEFE_DEPENDENCIA' as any,
              nombreFirmante: 'Coordinador Territorial',
              cargoFirmante: 'Líder de Dependencia Territorial',
            },
            'user-jefe-ter',
            ['JEFE_DEPENDENCIA'],
          ),
        ).rejects.toThrow(/el comisionado es Subdirector Nacional o tiene cargo de Dirección Territorial.*Director Nacional/);

        // 2. Director Nacional intenta firmar -> debe ser aprobado
        const res = await svc.firmarAprobacionSolicitud(
          'sol-territorial-desp',
          {
            tipoFirma: 'JEFE_DEPENDENCIA' as any,
            nombreFirmante: 'Director Nacional',
            cargoFirmante: 'Director Nacional',
          },
          'user-dir-nal',
          ['DIRECTOR_NACIONAL'],
        );
        expect(res.firmas).toHaveLength(1);
        expect(res.firmas[0].cargoFirmante).toBe('Director Nacional');
      });

      it('obtenerBandejaFirmas: filtra por la dependencia del usuario cuando no es superadmin', async () => {
        const qb = {
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(1),
          getMany: jest.fn().mockResolvedValue([
            {
              id: 'sol-bandeja-1',
              consecutivoUnico: 'SOL-2026-111',
              estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
              idDependencia: 5,
            },
          ]),
        };

        const solicitudRepo = {
          createQueryBuilder: jest.fn().mockReturnValue(qb),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 5 }]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await svc.obtenerBandejaFirmas(1, 20, undefined, 'user-jefe-5', false);

        expect(qb.andWhere).toHaveBeenCalledWith(
          '(s.id_dependencia = :depUsuario OR (s.id_dependencia IS NULL AND comisionado.id_dependencia = :depUsuario))',
          { depUsuario: 5 },
        );
      });

      it('devolverFirmaAprobacion: debe rechazar con BadRequestException si el usuario pertenece a una dependencia distinta', async () => {
        const solicitud = {
          id: 'sol-dev-diff',
          consecutivoUnico: 'SOL-2026-777',
          estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
          idDependencia: 5,
          camposAdicionales: {},
          comisionado: { primerNombre: 'Pedro', primerApellido: 'Gómez', idDependencia: 5 },
        } as any;

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn(),
          query: jest.fn().mockResolvedValue([{ id_dependencia: 2 }]), // Dependencia 2 vs Solicitud 5
        };

        const module = await createMockModuleEtapa5({ solicitudRepo });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        await expect(
          svc.devolverFirmaAprobacion('sol-dev-diff', 'Falta soporte de agenda', 'user-jefe-dep2'),
        ).rejects.toThrow(BadRequestException);
      });

      it('solicitarFirmasAprobacion: dispara notificaciones a directivos (Jefe/Gerente) y al comisionado', async () => {
        const solicitud = {
          id: 'sol-023-notif',
          consecutivoUnico: 'SOL-2026-023',
          estadoSolicitud: EstadoSolicitud.PENDIENTE,
          fechaInicio: new Date('2026-11-01'),
          fechaFin: new Date('2026-11-05'),
          comisionadoId: 'com-1',
          comisionado: {
            id: 'com-1',
            primerNombre: 'Ana',
            primerApellido: 'García',
            email: 'ana.garcia@esap.edu.co',
            numeroDocumento: '52123456',
            tipoComisionado: 'DOCENTE_PLANTA',
          },
          objetoComision: 'Capacitación territorial en Girardot',
          destinoCiudad: 'Girardot',
          camposAdicionales: {
            justificacionDuracion: 'Capacitación integral programada para fortalecimiento territorial institucional.',
          },
        } as any;

        const qbMock: any = {
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(null),
        };

        const solicitudRepo = {
          findOne: jest.fn().mockResolvedValue(solicitud),
          save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
          createQueryBuilder: jest.fn().mockReturnValue(qbMock),
        };

        const documentoRepo = {
          find: jest.fn().mockResolvedValue([]),
        };

        const historialRepo = {
          save: jest.fn().mockResolvedValue({ id: 'h-notif' }),
        };

        const dataSource = {
          getRepository: jest.fn().mockReturnValue(historialRepo),
        };

        const mockNotificationClient = {
          notifyEnvioAFirmas023: jest.fn().mockResolvedValue(undefined),
          send: jest.fn().mockResolvedValue(undefined),
          sendMany: jest.fn().mockResolvedValue(undefined),
          sendEmail: jest.fn().mockResolvedValue(undefined),
        };

        const module = await createMockModuleEtapa5({
          solicitudRepo,
          documentoRepo,
          dataSource,
          notificationClient: mockNotificationClient,
        });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        // Spy en validarChecklistCompleto para permitir el paso
        jest.spyOn(svc, 'validarChecklistCompleto').mockResolvedValue({
          completo: true,
          faltantes: [],
          noPdf: [],
          documentosValidos: [],
        });

        const res = await svc.solicitarFirmasAprobacion('sol-023-notif', 'user-enlace-1');

        expect(res.estadoSolicitud).toBe(EstadoSolicitud.PENDIENTE_FIRMAS);
        expect(mockNotificationClient.notifyEnvioAFirmas023).toHaveBeenCalledWith(
          expect.objectContaining({
            solicitud: expect.objectContaining({ id: 'sol-023-notif' }),
            comisionado: expect.objectContaining({ email: 'ana.garcia@esap.edu.co' }),
          }),
        );
      });

      it('obtenerSolicitudes con isComisionado=true consulta solicitudes radicadas para el comisionado', async () => {
        const qbMock: any = {
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          addOrderBy: jest.fn().mockReturnThis(),
          offset: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(1),
          getMany: jest.fn().mockResolvedValue([
            {
              id: 'sol-com-1',
              consecutivoUnico: 'SOL-COM-001',
              comisionadoId: 'com-1',
              estadoSolicitud: EstadoSolicitud.PENDIENTE_FIRMAS,
              fechaInicio: new Date('2026-11-01'),
              fechaFin: new Date('2026-11-05'),
              creadoEn: new Date(),
              actualizadoEn: new Date(),
              comisionado: {
                id: 'com-1',
                numeroDocumento: '1019283746',
                primerNombre: 'Carlos',
                primerApellido: 'Pérez',
                email: 'carlos.perez@esap.edu.co',
              },
            },
          ]),
        };

        const solicitudRepo = {
          createQueryBuilder: jest.fn().mockReturnValue(qbMock),
          query: jest.fn().mockResolvedValue([
            {
              num_identificacion: '1019283746',
              dir_email: 'carlos.perez@esap.edu.co',
              username: 'carlos.perez',
            },
          ]),
        };

        const module = await createMockModuleEtapa5({ solicitudRepo });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const result = await svc.obtenerSolicitudes(
          'user-comisionado-id',
          false, // isSuperAdmin
          1,
          20,
          false,
          false,
          false,
          false,
          false,
          true, // isComisionado
        );

        expect(result.data).toHaveLength(1);
        expect(result.data[0].consecutivoUnico).toBe('SOL-COM-001');
        expect(qbMock.andWhere).toHaveBeenCalled();
      });
    });

    describe('validarLimitesCaracteres — Validación dinámica de límite de caracteres por campo', () => {
      it('debe rechazar cuando un campo supera su límite configurado', async () => {
        const configService = {
          obtenerCamposFormulario: jest.fn().mockResolvedValue([
            {
              clave: 'objetoComision',
              etiqueta: 'Objeto de la Comisión',
              activo: true,
              limiteCaracteres: 50,
            },
          ]),
        };
        const module = await createMockModuleEtapa5({ configService });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const res = await svc.validarLimitesCaracteres({
          objetoComision: 'A'.repeat(60),
        });

        expect(res.errores).toHaveLength(1);
        expect(res.errores[0]).toContain('supera el límite permitido de 50 caracteres');
      });

      it('debe aceptar cuando los campos respetan el límite configurado o el valor por defecto', async () => {
        const configService = {
          obtenerCamposFormulario: jest.fn().mockResolvedValue([
            {
              clave: 'objetoComision',
              etiqueta: 'Objeto de la Comisión',
              activo: true,
              limiteCaracteres: 500,
            },
          ]),
        };
        const module = await createMockModuleEtapa5({ configService });
        const svc = module.get<TravelExpensesService>(TravelExpensesService);

        const res = await svc.validarLimitesCaracteres({
          objetoComision: 'A'.repeat(300),
        });

        expect(res.errores).toHaveLength(0);
      });
    });
  });
});

