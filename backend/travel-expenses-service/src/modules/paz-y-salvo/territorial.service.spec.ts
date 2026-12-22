import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { PazYSalvoService, sha256 } from './paz-y-salvo.service';
import { TerritorialPazYSalvoService } from './territorial.service';

describe('EFDS-1311 :: resolución dinámica de Sede Central y respaldo PDF', () => {
  const originalEnv = process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;
    else process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID = originalEnv;
    jest.restoreAllMocks();
  });

  it('resuelve Sede Central automáticamente desde auth.seccionales (SCENT y SC) sin variable de entorno', async () => {
    delete process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('to_regclass')) return [{ nombre: 'travel_expenses.configuraciones_globales' }];
      if (sql.includes('configuraciones_globales')) return [];
      if (sql.includes("IN ('SCENT', 'SC')")) return [{ id: '1' }, { id: '900001' }];
      if (sql.includes('FROM auth."user"')) {
        return [{ territorial: '1', nombre: 'Coordinadora Central', permiso: 'travel_expenses:paz_y_salvo.central' }];
      }
      if (sql.includes('FROM travel_expenses.comisionados')) {
        return [{ territorial: '900001' }];
      }
      return [];
    });
    const service = new TerritorialPazYSalvoService();
    const ambito = await service.autorizar({ query } as any, 'user-coord', 'com-central-sc');

    expect(ambito).toEqual({
      territorialId: '1',
      territorialIds: ['1', '900001'],
      esCentral: true,
      nombreFirmante: 'Coordinadora Central',
      cargoFirmante: 'Coordinadora del Grupo de Comisiones y Viáticos',
    });
  });

  it('mantiene aislamiento territorial: emisor de Sede Central no accede a comisionado de otra territorial', async () => {
    delete process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('to_regclass')) return [{ nombre: null }];
      if (sql.includes("IN ('SCENT', 'SC')")) return [{ id: '1' }, { id: '900001' }];
      if (sql.includes('FROM auth."user"')) {
        return [{ territorial: '1', nombre: 'Coordinadora Central', permiso: 'travel_expenses:paz_y_salvo.central' }];
      }
      if (sql.includes('FROM travel_expenses.comisionados')) {
        return [{ territorial: '2' }]; // Antioquia
      }
      return [];
    });
    const service = new TerritorialPazYSalvoService();
    await expect(service.autorizar({ query } as any, 'user-coord', 'com-antioquia'))
      .rejects.toThrow(ForbiddenException);
  });

  it('respeta override en travel_expenses.configuraciones_globales antes de la detección automática', async () => {
    delete process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;
    const query = jest.fn(async (sql: string, params?: any[]) => {
      if (sql.includes('to_regclass')) return [{ nombre: 'travel_expenses.configuraciones_globales' }];
      if (sql.includes('configuraciones_globales')) return [{ valor: '77' }];
      if (sql.includes('id_seccional = ANY')) {
        expect(params).toEqual([['77']]);
        return [{ id: '77' }];
      }
      return [];
    });
    const service = new TerritorialPazYSalvoService();
    await expect(service.resolverSeccionalesCentrales({ query } as any)).resolves.toEqual(['77']);
  });

  it('respeta variable de entorno explícita y falla cerrado si es inválida', async () => {
    process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID = 'invalido';
    const service = new TerritorialPazYSalvoService();
    await expect(service.resolverSeccionalesCentrales({ query: jest.fn() } as any))
      .rejects.toThrow(ServiceUnavailableException);
  });

  it('falla cerrado (503) cuando no existe ninguna Sede Central en env, configuraciones_globales ni auth.seccionales', async () => {
    delete process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('to_regclass')) return [{ nombre: null }];
      return [];
    });
    const service = new TerritorialPazYSalvoService();
    await expect(service.resolverSeccionalesCentrales({ query } as any))
      .rejects.toThrow('Falta configurar la seccional de Sede Central para paz y salvo');
  });

  it('descargar recupera el PDF desde respaldo archivo_pdf en BD si el contenedor perdió el archivo en disco', async () => {
    const storageOrig = process.env.TRAVEL_EXPENSES_STORAGE_PATH;
    process.env.TRAVEL_EXPENSES_STORAGE_PATH = join(await mkdtemp(join(tmpdir(), 'efds1311-unit-')), 'uploads');
    try {
      const pdfBytes = Buffer.from('%PDF-1.4 respaldo-bd-efds1311');
      const hash = sha256(pdfBytes);
      const doc = {
        id: '11111111-1111-4111-8111-111111111111',
        comisionado_id: '22222222-2222-4222-8222-222222222222',
        solicitado_por_id: '33333333-3333-4333-8333-333333333333',
        contenido: { territorialId: '1' },
        contenido_sha256: 'a'.repeat(64),
        creado_en: new Date(),
        firma: { id: 'OTP-1' },
        firmado_en: new Date(),
        archivo_sha256: hash,
      };
      const query = jest.fn(async (sql: string) => {
        if (sql.includes('FROM travel_expenses.paz_y_salvos WHERE id=$1') && sql.includes('archivo_sha256')) return [doc];
        if (sql.includes('information_schema.columns')) return [{ '?column?': 1 }];
        if (sql.includes('SELECT archivo_pdf')) return [{ archivo_pdf: pdfBytes }];
        if (sql.includes('INSERT INTO travel_expenses.paz_y_salvo_eventos')) return [];
        return [];
      });
      const territorial = { autorizar: jest.fn(async () => ({ territorialId: '1', territorialIds: ['1'], esCentral: true })) };
      const service = new PazYSalvoService({ manager: { query } } as any, {} as any, {} as any, {} as any, territorial as any);

      const result = await service.descargar(doc.id, { userId: doc.solicitado_por_id });
      expect(result.equals(pdfBytes)).toBe(true);
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO travel_expenses.paz_y_salvo_eventos'),
        expect.arrayContaining([doc.id, doc.solicitado_por_id, 'DESCARGADO']),
      );
    } finally {
      if (storageOrig === undefined) delete process.env.TRAVEL_EXPENSES_STORAGE_PATH;
      else process.env.TRAVEL_EXPENSES_STORAGE_PATH = storageOrig;
    }
  });

  it('descargar rechaza el PDF de respaldo si no coincide el SHA-256', async () => {
    const storageOrig = process.env.TRAVEL_EXPENSES_STORAGE_PATH;
    process.env.TRAVEL_EXPENSES_STORAGE_PATH = join(await mkdtemp(join(tmpdir(), 'efds1311-unit-')), 'uploads');
    try {
      const doc = {
        id: '11111111-1111-4111-8111-111111111111',
        comisionado_id: '22222222-2222-4222-8222-222222222222',
        solicitado_por_id: '33333333-3333-4333-8333-333333333333',
        contenido: { territorialId: '1' },
        contenido_sha256: 'a'.repeat(64),
        creado_en: new Date(),
        firma: { id: 'OTP-1' },
        firmado_en: new Date(),
        archivo_sha256: 'f'.repeat(64),
      };
      const query = jest.fn(async (sql: string) => {
        if (sql.includes('FROM travel_expenses.paz_y_salvos WHERE id=$1') && sql.includes('archivo_sha256')) return [doc];
        if (sql.includes('information_schema.columns')) return [{ '?column?': 1 }];
        if (sql.includes('SELECT archivo_pdf')) return [{ archivo_pdf: Buffer.from('%PDF-1.4 alterado') }];
        return [];
      });
      const territorial = { autorizar: jest.fn(async () => ({ territorialId: '1', territorialIds: ['1'], esCentral: true })) };
      const service = new PazYSalvoService({ manager: { query } } as any, {} as any, {} as any, {} as any, territorial as any);

      await expect(service.descargar(doc.id, { userId: doc.solicitado_por_id }))
        .rejects.toThrow('integridad');
    } finally {
      if (storageOrig === undefined) delete process.env.TRAVEL_EXPENSES_STORAGE_PATH;
      else process.env.TRAVEL_EXPENSES_STORAGE_PATH = storageOrig;
    }
  });
});
