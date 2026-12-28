import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { BancoDocentesService } from './banco-docentes.service';
import { RundBulkJobsService } from './rund-bulk-jobs.service';

const csv = Buffer.from('DOCUMENTO_IDENTIDAD,NOMBRE_COMPLETO,VINCULACION\n1111111,Docente Uno,OCASIONAL\n2222222,Docente Dos,OCASIONAL');
const file = { buffer: csv, originalname: 'docentes.csv', mimetype: 'text/csv' } as Express.Multer.File;
const opts = { actorId: 'usuario', periodoCarga: '2026-1', dryRun: false, omitErrors: true };

function fixture(dryRun = false) {
  const id = randomUUID();
  const events: string[] = [];
  const job = { opciones: { ...opts, dryRun, fileName: file.originalname, mimeType: file.mimetype }, id, archivo: csv };
  let receipt: any;
  const manager = {
    query: jest.fn(async (sql: string, values?: any[]) => {
      events.push(sql);
      if (sql.includes('pg_try_advisory')) return [{ acquired: true }];
      if (sql.includes('WHERE terminado IS NULL')) return [job];
      if (sql.includes('terminado=clock_timestamp()')) receipt = JSON.parse(values![1]);
      return [];
    }),
  };
  const db = {
    transaction: jest.fn(async callback => {
      const value = await callback(manager);
      events.push('COMMIT');
      return value;
    }),
    query: jest.fn().mockResolvedValue([]),
  };
  const banco = Object.create(BancoDocentesService.prototype) as BancoDocentesService;
  const upsert = jest.spyOn(banco, 'upsertDocente').mockImplementation(async (row: any) =>
    ({ action: 'insert', authUserCreated: true, sourceRowNumber: row.__sourceRowNumber, email: 'test@example.invalid' }) as any);
  const mail = jest.spyOn(banco, 'notifyBulkAccounts').mockImplementation(async () => { events.push('MAIL'); });
  const nucleos = { reinterpretarRund: jest.fn().mockResolvedValue({}) };
  const jobs = new RundBulkJobsService(db as any, banco, nucleos as any);
  return { id, jobs, db, manager, events, mail, upsert, nucleos, receipt: () => receipt };
}

it('confirma filas válidas, soporte y recibo juntos antes de enviar correos', async () => {
  const t = fixture();
  t.upsert.mockRejectedValueOnce(new BadRequestException({ message: 'Falta el nombre', columna: 'NOMBRE_COMPLETO' }));
  await t.jobs.tick();
  expect(t.receipt()).toMatchObject({ total: 2, created: 1, errors: 1, errorDetails: [{ fila: 2, columna: 'NOMBRE_COMPLETO' }] });
  expect(t.receipt().results[0]).not.toHaveProperty('email');
  expect(t.receipt().errorDetails[0]).not.toHaveProperty('data');
  expect(t.upsert.mock.calls[0][0].PERIODO_CARGA).toBe('2026-1');
  expect(t.events).toContain('ROLLBACK TO SAVEPOINT banco_docentes_row_0');
  expect(t.events.some(sql => sql.includes('UPDATE academic_work_plan."RundCargaMasiva"'))).toBe(true);
  expect(t.events.slice(-2)).toEqual(['COMMIT', 'MAIL']);
  expect(t.nucleos.reinterpretarRund).toHaveBeenCalledTimes(1);
});

it('revierte la simulación sin soporte, correo ni recálculo', async () => {
  const t = fixture(true);
  await t.jobs.tick();
  expect(t.events).toContain('ROLLBACK TO SAVEPOINT rund_import');
  expect(t.receipt()).toMatchObject({ total: 2, created: 2, soporteCargaMasivaId: null });
  expect(t.mail).not.toHaveBeenCalled();
  expect(t.nucleos.reinterpretarRund).not.toHaveBeenCalled();
});

it('un error de infraestructura en la segunda fila revierte toda la importación y nunca se publica como validación', async () => {
  const t = fixture();
  t.upsert.mockResolvedValueOnce({ action: 'insert' } as any).mockRejectedValueOnce(new Error('dato privado'));
  await t.jobs.tick();
  expect(t.events).toContain('ROLLBACK TO SAVEPOINT rund_job');
  expect(t.receipt().tipo).toBe('SERVICIO');
  expect(t.receipt().message).not.toContain('dato privado');
  expect(t.mail).not.toHaveBeenCalled();
});

it('no procesa la cola de otra réplica ni comparte recibos entre usuarios', async () => {
  const t = fixture();
  t.manager.query.mockResolvedValueOnce([{ acquired: false }]);
  await t.jobs.tick();
  expect(t.upsert).not.toHaveBeenCalled();
  await expect(t.jobs.status(t.id, 'otro')).rejects.toThrow(NotFoundException);
  expect(t.db.query).toHaveBeenLastCalledWith(expect.stringContaining('actor_id=$2'), [t.id, 'otro']);
  await expect(t.jobs.enqueue(t.id, file, opts)).rejects.toThrow(ConflictException);
});

it('respeta el tamaño de la columna de Personas sin sustituir el género ni alterar el original', async () => {
  const calls: any[] = [];
  const manager = { query: jest.fn(async (sql, params) => {
    if (sql.includes('INSERT INTO auth.personas')) {
      calls.push(params);
      throw new BadRequestException('Fin de prueba');
    }
    return [];
  }) };
  const service = Object.create(BancoDocentesService.prototype);
  for (const GENERO of ['Ejemplo Masculino', 'Ejemplo Femenino']) {
    const row = { DOCUMENTO_IDENTIDAD: '1020304050', NOMBRE_COMPLETO: 'Docente Prueba', GENERO,
      TIPO_DOCUMENTO: 'CC', FECHA_NACIMIENTO: '1980-01-01', INICIO_VINCULACION: '2026-01-01',
      CATEGORIA_ESCALAFON: 'Asistente', ACTO_ADMINISTRATIVO: 'Acta', NIVEL_FORMACION: 'Profesional',
      TITULO_PREGRADO: 'Derecho', NUCLEO_TEMATICO: 'Derecho', PERFIL_ACADEMICO: 'Derecho', PERIODO_CARGA: '2026-1',
      CORREO_INSTITUCIONAL: 'test@esap.edu.co', VINCULACION: 'OCASIONAL', TERRITORIAL: 'Meta', DEDICACION: 'TC' };
    const options = { bulkImport: true, outerManager: manager, territoriales: [] };
    for (const gen_tercero of [6, 20]) {
      await expect(service.upsertDocente(row, { ...options, bulkPersonLimits: { gen_tercero } }))
        .rejects.toMatchObject({ response: expect.objectContaining({ columna: 'GENERO', datoErrado: GENERO }) });
    }
    const valid = { ...row, GENERO: GENERO.split(' ')[1] };
    await expect(service.upsertDocente({ ...row, GENERO: 'No Binario' }, { ...options, bulkPersonLimits: { gen_tercero: 6 } }))
      .rejects.toMatchObject({ response: expect.objectContaining({ columna: 'GENERO', datoErrado: 'No Binario' }) });
    await expect(service.upsertDocente(valid, { ...options, bulkPersonLimits: { dir_email: 8 } }))
      .rejects.toMatchObject({ response: expect.objectContaining({ columna: 'CORREO_INSTITUCIONAL', datoErrado: row.CORREO_INSTITUCIONAL }) });
    await expect(service.upsertDocente(valid, { ...options, bulkPersonLimits: { gen_tercero: 6 } }))
      .rejects.toThrow('Fin de prueba');
    expect(calls.at(-1)[7]).toBe(valid.GENERO[0]);
    expect(row.GENERO).toBe(GENERO);
  }
});
