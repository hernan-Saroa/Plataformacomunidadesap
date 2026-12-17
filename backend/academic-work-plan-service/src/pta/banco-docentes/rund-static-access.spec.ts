import express from 'express';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { isProtectedRundUpload, normalizedUploadPath, rundStaticAccess } from './rund-static-access';

describe('Archivos estáticos RUND: URLs históricas, JWT y auditoría', () => {
  const jwt = new JwtService({ secret: 'secret-only-for-security-tests' });
  const token = (role: string) => jwt.sign({ sub: 'usuario-1', roles: [role] }, { expiresIn: '5m' });
  const binary = '%PDF-1.7 documento original 1020304050 puntaje 145.5';
  const db = { query: jest.fn().mockResolvedValue([]) };
  const app = express();
  app.use(rundStaticAccess(db, jwt));
  app.get('/uploads/{*path}', (_req, res) => res.type('text').send(binary));
  beforeEach(() => { db.query.mockClear(); db.query.mockResolvedValue([]); });

  it.each(['/uploads/rund-documentos/1020304050/IDENTIDAD/v1.pdf', '/uploads/carpeta-digital/DOCENTE/RUND/soporte.pdf'])(
    'deniega anónimos y docentes antes de entregar %s', async (path) => {
      await request(app).get(path).expect(401);
      const denied = await request(app).get(path).set('Cookie', `esap_access_token=${token('DOCENTE')}`).expect(403);
      expect(denied.text).not.toContain('1020304050');
      const audits = db.query.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO'));
      expect(audits).toHaveLength(2);
      expect(JSON.stringify(db.query.mock.calls)).not.toContain('1020304050');
      expect(audits[1][1]).toContain('DENEGADO');
    },
  );

  it.each(['GESTION_PROFESORAL', 'SUPER_ADMIN'])('mantiene la descarga original para %s y la audita', async (role) => {
    db.query.mockResolvedValueOnce([{ role_code: role, permission_code: 'banco-docentes.rund.view' }]);
    const response = await request(app).get('/uploads/rund-documentos/original.pdf')
      .set('Authorization', `Bearer ${token(role)}`).expect(200);
    expect(response.text).toBe(binary);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(db.query.mock.calls[1][1]).toContain('COMPLETO');
  });

  it.each(['RUND_CARGADOR', 'RUND_APROBADOR'])('autoriza el original histórico para %s solo con permiso explícito del servidor', async role => {
    db.query.mockResolvedValueOnce([{ role_code: role, permission_code: 'banco-docentes.rund.sensitive.view' }]);
    await request(app).get('/uploads/rund-documentos/original.pdf').set('Authorization', `Bearer ${token(role)}`).expect(200, binary);
    const audits = db.query.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO'));
    expect(audits[0][1]).toContain('COMPLETO');
  });

  it('conserva intactos los adjuntos ajenos al RUND', async () => {
    await request(app).get('/uploads/solicitudes-pta/adjunto.pdf').expect(200, binary);
    expect(db.query).not.toHaveBeenCalled();
  });

  it.each(['carga', 'revision', 'incorporacion'])('el permiso funcional %s autoriza originales sin depender del nombre del rol', async profile => {
    db.query.mockResolvedValueOnce([{ role_code: 'PERSONALIZADO', permission_code: `banco-docentes.rund.${profile}` }]);
    await request(app).get('/uploads/rund-documentos/original.pdf').set('Authorization', `Bearer ${token('PERSONALIZADO')}`).expect(200, binary);
  });

  it('bloquea originales históricos para Consulta RUND y para roles revocados', async () => {
    const url = '/uploads/rund-documentos/original.pdf';
    const bearer = `Bearer ${token('GESTION_PROFESORAL')}`;
    db.query.mockResolvedValueOnce([{ role_code: 'RUND_CONSULTA', permission_code: 'banco-docentes.rund.consulta' }]);
    await request(app).get(url).set('Authorization', bearer).expect(403);
    db.query.mockResolvedValueOnce([{ role_code: 'GESTION_PROFESORAL', permission_code: null }]);
    await request(app).get(url).set('Authorization', bearer).expect(403);
    await request(app).get(url).set('Authorization', bearer).expect(403);
    const audits = db.query.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO'));
    expect(audits.map(([, params]) => params[7])).toEqual(['DENEGADO', 'DENEGADO', 'DENEGADO']);
  });

  it('no entrega el archivo si falla la auditoría', async () => {
    db.query.mockRejectedValue(new Error('sin DB'));
    const response = await request(app).get('/uploads/rund-documentos/original.pdf')
      .set('Authorization', `Bearer ${token('SUPER_ADMIN')}`).expect(503);
    expect(response.text).not.toContain(binary);
  });

  it('reconoce mayúsculas, separadores codificados y segmentos normalizados', () => {
    for (const path of ['/uploads/RUND-DOCUMENTOS/v1.pdf', '/uploads/carpeta-digital/DOCENTE/%52UND/v1.pdf',
      '/uploads/carpeta-digital/DOCENTE/otro/../RUND/v1.pdf', '/uploads%2frund-documentos%2fv1.pdf']) {
      expect(isProtectedRundUpload(normalizedUploadPath(path))).toBe(true);
    }
  });
});
