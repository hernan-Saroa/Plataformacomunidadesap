import express from 'express';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { protectRundFolderDocument, rundFolderStaticAccess, rundDocumentActor } from './rund-document-access';
import { CarpetaDigitalService } from './carpeta-digital.service';

describe('Carpeta Digital: integración de la política RUND', () => {
  const jwt = new JwtService({ secret: 'rund-folder-test-secret' });
  const original = { id: 'doc-1', rund_soporte_id: 'support-1', nombre: 'cedula-1020304050.pdf', url_archivo: '/auth/api/v1/uploads/carpeta-digital/persona/file.pdf', comentarios: 'puntaje 145.5' };

  it.each(['DOCENTE', 'ADMIN', 'CONSULTOR', 'GESTION_PROFESORAL', 'SUPER_ADMIN'])('aplica la misma matriz a %s', (role) => {
    const full = ['GESTION_PROFESORAL', 'SUPER_ADMIN'].includes(role);
    const user = { userId: 'test-user', roles: [{ code: role }], permissions: ['banco-docentes.rund.manage'] };
    expect(rundDocumentActor(user).fullAccess).toBe(full);
    const result = protectRundFolderDocument(original, user);
    expect(result.url_archivo).toBe(full ? original.url_archivo : null);
    expect(result.contenido_restringido).toBe(!full);
    expect(original.nombre).toBe('cedula-1020304050.pdf');
  });

  it('no modifica la información de documentos ajenos a RUND', () => {
    const doc = { id: 'otro-1', nombre: 'Documento general.pdf', categoria: 'otros', url_archivo: '/uploads/otro.pdf' };
    expect(protectRundFolderDocument(doc, { roles: ['DOCENTE'] })).toBe(doc);
  });

  it('reconoce documentos RUND históricos con categoría en mayúsculas', () => {
    expect(protectRundFolderDocument({ categoria: 'RUND', nombre: '1020304050.pdf', url_archivo: '/original.pdf' }, { roles: ['ADMIN'] }).url_archivo).toBeNull();
  });

  it('retirar un soporte conserva la restricción de su URL antigua aunque ya no esté en la carpeta', async () => {
    const protectedIds = new Set<string>();
    const db = { query: jest.fn(async (sql: string, params: any[]) => {
      if (sql.startsWith('INSERT')) { protectedIds.add(params[4]); return []; }
      return protectedIds.has(params[1]) ? [{ id_documento: 'audit-entry' }] : [];
    }) };
    const repo = { findOne: jest.fn().mockResolvedValue({ id: 'doc-1', categoria: 'rund', urlArchivo: original.url_archivo }), delete: jest.fn().mockResolvedValue({ affected: 1 }) };
    const service = Object.create(CarpetaDigitalService.prototype) as any;
    Object.assign(service, { documentoRepo: repo, dataSource: db });
    await service.deleteDocumento('doc-1', { sub: 'admin', roles: ['ADMIN'] });
    expect(repo.delete).toHaveBeenCalledWith('doc-1');
    expect(db.query.mock.invocationCallOrder[0]).toBeLessThan(repo.delete.mock.invocationCallOrder[0]);
    const app = express(); app.use(rundFolderStaticAccess(db, jwt));
    app.get('/uploads/{*path}', (_req, res) => res.send('original sensible'));
    const response = await request(app).get(original.url_archivo.replace('/auth/api/v1', '')).expect(401);
    expect(response.text).not.toContain('original sensible');
    await request(app).get('/uploads/carpeta-digital/persona/general.pdf').expect(200, 'original sensible');
  });

  it('no retira el registro RUND si falla el registro permanente de su protección', async () => {
    const repo = { findOne: jest.fn().mockResolvedValue({ categoria: 'rund', urlArchivo: original.url_archivo }), delete: jest.fn() };
    const service = Object.create(CarpetaDigitalService.prototype) as any;
    Object.assign(service, { documentoRepo: repo, dataSource: { query: jest.fn().mockRejectedValue(new Error('sin DB')) } });
    await expect(service.deleteDocumento('doc-1')).rejects.toThrow('No fue posible registrar');
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('protege originales RUND cargados en auth y permite otros adjuntos', async () => {
    const db = { query: jest.fn(async (sql: string, params: string[]) => {
      if (sql.includes('auth.user_roles')) {
        if (params[0] === 'admin') return [{ role_code: 'SUPER_ADMIN' }];
        if (params[0] === 'consulta') return [{ role_code: 'GESTION_PROFESORAL', permission_code: 'banco-docentes.rund.consulta' }];
        return [];
      }
      return sql.startsWith('SELECT') && params[0].endsWith('/rund.pdf') ? [{ id_documento: 'doc-1' }] : [];
    }) };
    const app = express(); app.use(rundFolderStaticAccess(db, jwt));
    app.get('/uploads/{*path}', (_req, res) => res.send('original'));
    const path = '/uploads/carpeta-digital/persona/rund.pdf';
    await request(app).get(path).expect(401);
    await request(app).get(path).set('Cookie', `esap_access_token=${jwt.sign({ sub: 'user', roles: ['DOCENTE'] })}`).expect(403);
    await request(app).get(path).set('Authorization', `Bearer ${jwt.sign({ sub: 'user', roles: ['SUPER_ADMIN'] })}`).expect(403);
    await request(app).get(path).set('Authorization', `Bearer ${jwt.sign({ sub: 'consulta', roles: ['GESTION_PROFESORAL'] })}`).expect(403);
    await request(app).get(path).set('Authorization', `Bearer ${jwt.sign({ sub: 'admin', roles: ['SUPER_ADMIN'] })}`).expect(200, 'original');
    await request(app).get('/uploads/carpeta-digital/persona/general.pdf').expect(200, 'original');
    expect(db.query.mock.calls.filter(([sql]) => sql.startsWith('INSERT'))).toHaveLength(5);
  });

  it('el portal conserva acceso general y solo eleva visibilidad con JWT válido', async () => {
    const db = { query: jest.fn() };
    const app = express(); app.use(rundFolderStaticAccess(db, jwt));
    app.get('/portal/carpeta-digital/persona/documentos', (_req, res) => res.json({ id: 'general' }));
    const url = '/portal/carpeta-digital/persona/documentos';
    const anon = await request(app).get(url).expect(200);
    expect(anon.body).toEqual({ id: 'general' });
    const ggp = await request(app).get(url).set('Authorization', `Bearer ${jwt.sign({ sub: 'ggp', roles: ['GESTION_PROFESORAL'] })}`).expect(200);
    expect(ggp.body).toEqual({ id: 'general' });
    expect(db.query).not.toHaveBeenCalled();
  });

  it.each([false, true])('reclasificar conserva funcionalidad general y protección RUND (%s)', async (rund) => {
    const doc = { id: 'doc-1', categoria: rund ? 'rund' : 'otros', nombre: '1020304050.pdf', urlArchivo: '/original.pdf', rundSoporteId: null };
    const service = Object.create(CarpetaDigitalService.prototype) as any;
    const repo = { findOne: jest.fn().mockResolvedValue(doc), save: jest.fn(async (value) => value) };
    Object.assign(service, { documentoRepo: repo, dataSource: { query: jest.fn().mockResolvedValue([]) } });
    const result = await service.reclassifyDocumento('doc-1', { categoria: 'FORMACION', tipoDocumentoId: 'tipo-2' }, { sub: 'admin', roles: ['ADMIN'] });
    expect(doc.tipoDocumentoId).toBe('tipo-2');
    expect(result.categoria).toBe(rund ? 'rund' : 'FORMACION');
    expect(result.url_archivo).toBe(rund ? null : '/original.pdf');
    expect(service.dataSource.query).toHaveBeenCalledTimes(rund ? 2 : 0);
  });

  it('conserva adjuntos generales y limita documentos RUND al propio docente o al lector autorizado', async () => {
    const general = { id: 'general', categoria: 'otros' };
    const db = { query: jest.fn(async (sql: string, [userId]: string[]) => {
      if (!sql.includes('auth.user_roles')) return [];
      if (userId === 'docente') return [{ role_code: 'DOCENTE', persona_id: 'persona' }];
      if (userId === 'lector') return [{ role_code: 'CONSULTOR', permission_code: 'banco-docentes.rund.view' }];
      return [{ role_code: 'ADMIN', permission_code: null }];
    }) };
    const service = Object.assign(Object.create(CarpetaDigitalService.prototype), {
      ensureCarpetaForPersona: jest.fn().mockResolvedValue({ id: 'carpeta', personaId: 'persona' }),
      toDocumentoDto: (doc: object) => doc,
      documentoRepo: { find: jest.fn().mockResolvedValue([original, general]) },
      dataSource: db,
    });
    await expect(service.listDocumentosByPersona('persona')).resolves.toEqual([general]);
    await expect(service.listDocumentosByPersona('persona', { sub: 'admin', roles: ['SUPER_ADMIN'] })).resolves.toEqual([general]);
    await expect(service.listDocumentosByPersona('ajena', { sub: 'docente' })).resolves.toEqual([general]);
    for (const sub of ['docente', 'lector']) {
      const docs = await service.listDocumentosByPersona('persona', { sub });
      expect(docs).toEqual([expect.objectContaining({ id: 'doc-1', url_archivo: null, contenido_restringido: true }), general]);
    }
    expect(db.query.mock.calls.filter(([sql]) => sql.startsWith('INSERT'))).toHaveLength(2);
  });
});
