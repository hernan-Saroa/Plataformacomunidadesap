import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AuthModule } from '../../auth/auth.module';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PtaController } from '../pta.controller';
import { PtaService } from '../pta.service';
import { PtaRundSensitiveInterceptor } from './pta-rund-sensitive.interceptor';
import { PtaPermissionsService } from '../auth/pta-permissions.service';
import { RUND_PERMISSIONS as P } from './rund-permissions';

describe('PTA: protección transversal con JWT real', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const db = { query: jest.fn().mockResolvedValue([]) };
  const teachers = [{ id: 'docente-1', puntajeSalarial: 145.5, persona: { identificacion: '1020304050', nombre: 'Prueba' } }];
  const validation = { campo_rund: 'DOCUMENTO_IDENTIDAD', estado_documento: 'Aceptado', observacion: 'Cédula 1020304050' };
  const readValidation = jest.fn().mockResolvedValue([validation]);
  const service = Object.assign(Object.create(PtaService.prototype), {
    getDocentesDisponibles: jest.fn().mockResolvedValue(teachers),
    getCatalogoProgramas: jest.fn().mockResolvedValue([{ id: 'programa-1' }]),
    syncRUNDDocuments: jest.fn().mockResolvedValue({ docenteId: 'docente-1', validaciones: [validation] }),
    hasColumn: jest.fn().mockResolvedValue(true),
    docenteRepo: { findOne: jest.fn(async ({ where }) => {
      const id = where[0].id;
      return id === 'docente-1' || id === 'persona-1' ? { id: 'docente-1', personaId: 'persona-1' }
        : { id: 'docente-2', personaId: 'persona-2' };
    }) },
    ptaRepo: { manager: { query: readValidation }, query: jest.fn(async (sql: string, params: string[]) => {
      if (sql.includes('RundAccesoDatosLog')) return db.query(sql, params);
      const id = params[0];
      return sql.includes('WHERE u.id_user::text = $1') && id === 'cuenta-docente' ? [{ person_id: 'persona-1' }] : [];
    }) },
  });
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AuthModule], controllers: [PtaController], providers: [
      { provide: PtaService, useValue: service }, { provide: DataSource, useValue: db }, PtaRundSensitiveInterceptor,
      { provide: PtaPermissionsService, useValue: {} },
      { provide: APP_GUARD, useClass: JwtAuthGuard },
    ] }).compile();
    jwt = module.get(JwtService);
    app = module.createNestApplication();
    app.useLogger(false);
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => { jest.clearAllMocks(); db.query.mockResolvedValue([]); });

  it('rechaza anónimos antes de leer docentes y mantiene el catálogo público', async () => {
    await request(app.getHttpServer()).get('/docentes-disponibles').expect(401);
    expect(service.getDocentesDisponibles).not.toHaveBeenCalled();
    await request(app.getHttpServer()).get('/catalogos/programas').expect(200);
    expect(db.query).not.toHaveBeenCalled();
  });

  it.each(['DOCENTE', 'ADMIN', 'CONSULTOR', 'GESTION_PROFESORAL', 'SUPER_ADMIN'])('aplica la matriz a %s sin perder identificadores ni información PTA', async (role) => {
    const token = jwt.sign({ sub: 'user-1', roles: [role] });
    const full = ['GESTION_PROFESORAL', 'SUPER_ADMIN'].includes(role);
    if (full) db.query.mockResolvedValueOnce([{ role_code: role, permission_code: P.VIEW }]);
    const response = await request(app.getHttpServer()).get('/docentes-disponibles').set('Cookie', `esap_access_token=${token}`).expect(200);
    expect(response.body.data[0].persona.identificacion).toBe(full ? '1020304050' : '******4050');
    expect(response.body.data[0].puntajeSalarial).toBe(full ? 145.5 : null);
    expect(response.body.data[0].id).toBe('docente-1');
    expect(db.query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO'))).toHaveLength(1);
    expect(JSON.stringify(db.query.mock.calls)).not.toContain('1020304050');
  });

  it('enmascara el resultado cuando el permiso de revelar datos se retiró durante la sesión', async () => {
    db.query.mockResolvedValueOnce([{ role_code: 'DOCENTE', permission_code: null }]);
    const response = await request(app.getHttpServer()).get('/docentes-disponibles')
      .auth(jwt.sign({ sub: 'user-1', roles: ['GESTION_PROFESORAL'] }), { type: 'bearer' }).expect(200);
    expect(response.body.data[0]).toMatchObject({ puntajeSalarial: null, persona: { identificacion: '******4050' } });
    expect(db.query.mock.calls[1][1]).toContain('ENMASCARADO');
  });

  it('no expone datos si el token es falso o no puede auditar', async () => {
    await request(app.getHttpServer()).get('/docentes-disponibles').set('Authorization', 'Bearer falso').expect(401);
    db.query.mockRejectedValue(new Error('auditoría caída'));
    const response = await request(app.getHttpServer()).get('/docentes-disponibles')
      .set('Authorization', `Bearer ${jwt.sign({ sub: 'user-1', roles: ['SUPER_ADMIN'] })}`).expect(503);
    expect(response.text).not.toContain('1020304050');
  });

  describe('rutas históricas RUND del PTA', () => {
    const base = '/rund/docente/docente-1';
    const sync = `${base}/sync-documents`;

    it('exige JWT y rechaza roles administrativos generales sin permiso antes de leer o escribir', async () => {
      await request(app.getHttpServer()).get(base).expect(401);
      await request(app.getHttpServer()).get('/rund/resumen').expect(401);
      await request(app.getHttpServer()).post(sync).expect(401);
      db.query.mockImplementation(async () => [{ role_code: 'ADMIN', permission_code: null }]);
      const token = jwt.sign({ sub: 'cuenta-admin', roles: ['SUPER_ADMIN'] });
      await request(app.getHttpServer()).get(base).auth(token, { type: 'bearer' }).expect(403);
      await request(app.getHttpServer()).get('/rund/resumen').auth(token, { type: 'bearer' }).expect(403);
      await request(app.getHttpServer()).post(sync).auth(token, { type: 'bearer' }).expect(403);
      expect(readValidation).not.toHaveBeenCalled();
      expect(service.syncRUNDDocuments).not.toHaveBeenCalled();
    });

    it('conserva los estados del propio docente, protege notas y rechaza otro perfil', async () => {
      const token = jwt.sign({ sub: 'cuenta-docente', roles: ['DOCENTE'] });
      db.query.mockResolvedValueOnce([{ role_code: 'DOCENTE', permission_code: null }]);
      const own = await request(app.getHttpServer()).get('/rund/docente/persona-1').auth(token, { type: 'bearer' })
        .expect('Cache-Control', 'private, no-store').expect(200);
      expect(own.body.data.validaciones[0]).toMatchObject({ estado_documento: 'Aceptado', observacion: null });
      expect(db.query.mock.calls[1][1]).toEqual(expect.arrayContaining([
        'cuenta-docente', 'RUND_VALIDACION_PTA', ['DOCUMENTO_IDENTIDAD', 'PUNTAJE_SALARIAL'], 'ENMASCARADO',
      ]));
      db.query.mockResolvedValueOnce([{ role_code: 'DOCENTE', permission_code: null }]);
      await request(app.getHttpServer()).get('/rund/docente/docente-2').auth(token, { type: 'bearer' }).expect(403);
      expect(readValidation).toHaveBeenCalledTimes(1);
    });

    it('audita la consulta completa y exige permiso de validación para sincronizar', async () => {
      const token = jwt.sign({ sub: 'cuenta-ggp', roles: ['GESTION_PROFESORAL'] });
      db.query.mockResolvedValueOnce([{ role_code: 'GESTION_PROFESORAL', permission_code: P.VIEW }]);
      const full = await request(app.getHttpServer()).get(base).auth(token, { type: 'bearer' }).expect(200);
      expect(full.body.data.validaciones[0].observacion).toBe(validation.observacion);
      expect(db.query.mock.calls[1][1]).toContain('COMPLETO');
      db.query.mockResolvedValueOnce([{ role_code: 'CONSULTOR', permission_code: P.CONSULTA }]);
      await request(app.getHttpServer()).post(sync).auth(token, { type: 'bearer' }).expect(403);
      db.query.mockResolvedValueOnce([{ role_code: 'REVISOR', permission_code: P.REVISOR }]);
      await request(app.getHttpServer()).post(sync).auth(token, { type: 'bearer' }).send({ documentos: [] }).expect(201);
      expect(service.syncRUNDDocuments).toHaveBeenCalledTimes(1);
    });
  });
});
