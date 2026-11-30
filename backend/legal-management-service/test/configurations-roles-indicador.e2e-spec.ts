import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigurationsController } from '../src/controllers/configurations.controller';
import {
    ConfigurationsService,
    CLAVE_ROLES_RESPONSABLES_INDICADOR,
} from '../src/services/configurations.service';
import { SystemConfiguration } from '../src/entities/system-configuration.entity';

describe('ConfigurationsController · Roles Responsables de Indicador (E2E HTTP)', () => {
    let app: INestApplication;
    let store: Map<string, SystemConfiguration>;

    beforeEach(async () => {
        store = new Map();

        const mockConfigRepo = {
            findOne: jest.fn(async ({ where: { key } }: any) => store.get(key) ?? null),
            find: jest.fn(async () => Array.from(store.values())),
            create: jest.fn((data: any) => ({ ...data })),
            save: jest.fn(async (entity: SystemConfiguration) => {
                store.set(entity.key, { ...entity });
                return store.get(entity.key);
            }),
        };

        const moduleFixture: TestingModule = await Test.createTestingModule({
            controllers: [ConfigurationsController],
            providers: [
                ConfigurationsService,
                {
                    provide: getRepositoryToken(SystemConfiguration),
                    useValue: mockConfigRepo,
                },
            ],
        }).compile();

        app = moduleFixture.createNestApplication();
        await app.init();
    });

    afterEach(async () => {
        await app.close();
    });

    it('guarda, normaliza y persiste los roles habilitados devolviendo previousValue para Auditoría', async () => {
        const resCrear = await request(app.getHttpServer())
            .put(`/configurations/${CLAVE_ROLES_RESPONSABLES_INDICADOR}`)
            .send({ value: ['JEFE_GESTION_LEGAL', ' RESUELVE_GESTION_LEGAL ', 'jefe_gestion_legal'] })
            .expect(200);

        expect(resCrear.body.previousValue).toBeNull();
        expect(resCrear.body.module).toBe('plan-accion');
        expect(resCrear.body.value).toEqual(['JEFE_GESTION_LEGAL', 'RESUELVE_GESTION_LEGAL']);

        const resActualizar = await request(app.getHttpServer())
            .put(`/configurations/${CLAVE_ROLES_RESPONSABLES_INDICADOR}`)
            .send({ value: ['RESUELVE_GESTION_LEGAL', 'SECRETARIADO_GESTION_LEGAL'] })
            .expect(200);

        expect(resActualizar.body.previousValue).toEqual(['JEFE_GESTION_LEGAL', 'RESUELVE_GESTION_LEGAL']);
        expect(resActualizar.body.value).toEqual(['RESUELVE_GESTION_LEGAL', 'SECRETARIADO_GESTION_LEGAL']);

        const resGet = await request(app.getHttpServer())
            .get(`/configurations/${CLAVE_ROLES_RESPONSABLES_INDICADOR}`)
            .expect(200);

        expect(resGet.body.value).toEqual(['RESUELVE_GESTION_LEGAL', 'SECRETARIADO_GESTION_LEGAL']);
    });

    it('rechaza con 400 cuando el payload no es un arreglo válido de claves de rol', async () => {
        await request(app.getHttpServer())
            .put(`/configurations/${CLAVE_ROLES_RESPONSABLES_INDICADOR}`)
            .send({ value: 'JEFE_GESTION_LEGAL' })
            .expect(400);

        await request(app.getHttpServer())
            .put(`/configurations/${CLAVE_ROLES_RESPONSABLES_INDICADOR}`)
            .send({ value: ['JEFE_GESTION_LEGAL', '   '] })
            .expect(400);
    });
});
