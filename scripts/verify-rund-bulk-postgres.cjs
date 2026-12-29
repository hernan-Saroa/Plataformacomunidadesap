// node scripts/verify-rund-bulk-postgres.cjs <plantilla.xlsx|--sintetico> [2026-1]
// Tablas y secuencia temporales, sin envíos de correo ni cambios de datos reales.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { root, serviceRoot, localConfig, reportError } = require('./rund-documental/local-context.cjs');
require(path.join(serviceRoot, 'node_modules/ts-node')).register({
  transpileOnly: true, project: path.join(serviceRoot, 'tsconfig.json'),
  compilerOptions: { module: 'CommonJS', moduleResolution: 'node', resolvePackageJsonExports: false },
  moduleTypes: { 'apps/mfe-pta/src/utils/**/*.ts': 'cjs' },
});
const { DataSource } = require(path.join(serviceRoot, 'node_modules/typeorm'));
const { DocenteEntity } = require(path.join(serviceRoot, 'src/pta/entities/docente.entity'));
const { BancoDocentesService } = require(path.join(serviceRoot, 'src/pta/banco-docentes/banco-docentes.service'));
const { RundBulkJobsService } = require(path.join(serviceRoot, 'src/pta/banco-docentes/rund-bulk-jobs.service'));

(async () => {
  const synthetic = process.argv[2] === '--sintetico';
  const template = () => {
    const xlsx = require(path.join(serviceRoot, 'node_modules/xlsx'));
    const workbook = xlsx.utils.book_new();
    const rows = Array.from({ length: 1881 }, (_, i) => ({
      DOCUMENTO_IDENTIDAD: String(990100000 + i), TIPO_DOCUMENTO: 'CC', NOMBRE_COMPLETO: 'Docente Prueba ' + i,
      GENERO: i % 2 ? 'Masculino' : 'Femenino', FECHA_NACIMIENTO: '1980-01-01', INICIO_VINCULACION: '2026-01-01',
      CATEGORIA_ESCALAFON: 'Asistente', ACTO_ADMINISTRATIVO: 'Acta', NIVEL_FORMACION: 'Profesional',
      TITULO_PREGRADO: 'Derecho', NUCLEO_TEMATICO: 'Derecho', PERFIL_ACADEMICO: 'Derecho',
      CORREO_INSTITUCIONAL: 'docente' + i + '@example.invalid', VINCULACION: 'OCASIONAL', TERRITORIAL: 'Meta', DEDICACION: 'TC',
    }));
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(rows), 'CARGA_DOCENTES');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  };
  const file = { buffer: synthetic ? template() : fs.readFileSync(process.argv[2]), originalname: 'prueba.xlsx',
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  const { user, ...database } = localConfig().database;
  const ds = new DataSource({ type: 'postgres', ...database, username: user, entities: [DocenteEntity],
    synchronize: false, installExtensions: false });
  await ds.initialize();
  const runner = ds.createQueryRunner();
  await runner.connect();
  const query = runner.query.bind(runner);
  try {
    await runner.startTransaction();
    for (const name of ['auth.personas', 'auth."user"', 'auth.user_roles', 'auth.seccionales',
      'academic_work_plan.periodo_academico', 'academic_work_plan."Docente"', 'academic_work_plan."RundCargaMasiva"',
      'academic_work_plan."RundAprobacionLog"', 'academic_work_plan."RundCampoEstado"', 'academic_work_plan."RundSoporteCampo"',
      'academic_work_plan.validacion_documental']) {
      await query('CREATE TEMP TABLE ' + name.split('.')[1] + ' (LIKE ' + name + ' INCLUDING ALL) ON COMMIT DROP');
    }
    await query('CREATE TEMP SEQUENCE docente_id_rund_seq');
    await query("CREATE TEMP TABLE role AS SELECT gen_random_uuid() id, 'DOCENTE' code, 'DOCENTE' name");
    await query('INSERT INTO pg_temp.seccionales SELECT * FROM auth.seccionales');
    const isolated = sql => sql.replaceAll('"academic_work_plan".', 'pg_temp.').replaceAll('academic_work_plan.', 'pg_temp.')
      .replaceAll('auth.', 'pg_temp.');
    const migration = fs.readFileSync(path.join(root, 'db/migrations/699_rund_carga_asincrona.sql'), 'utf8');
    await query(isolated(migration).replace('CREATE TABLE IF NOT EXISTS pg_temp.', 'CREATE TEMP TABLE IF NOT EXISTS '));
    runner.query = async (sql, ...args) => {
      try { return await query(isolated(sql), ...args); }
      catch (error) {
        console.error({ code: error.code, operation: sql.trim().split('(')[0].slice(0, 70),
          lengths: (args[0] || []).map(value => typeof value === 'string' ? value.length : null) });
        throw error;
      }
    };
    const db = { query: (...args) => runner.query(...args), transaction: fn => runner.manager.transaction(fn) };
    const banco = new BancoDocentesService(null, null, null, null, null, db);
    banco.notifyBulkAccounts = async () => {};
    const jobs = new RundBulkJobsService(db, banco, { reinterpretarRund: async () => {} });
    const count = async () => Number((await query('SELECT count(*) n FROM pg_temp."Docente"'))[0].n);
    const actorId = randomUUID();
    const verifyCorrections = process.argv.includes('--verificar-correcciones');
    const steps = verifyCorrections ? ['original', 'preview', 'import', 'reimport'] : ['preview', 'import', 'reimport'];
    for (const step of steps) {
      const dryRun = step === 'preview' || step === 'original';
      const id = randomUUID();
      const params = { actorId, dryRun, omitErrors: !dryRun, periodoCarga: process.argv[3] || '2026-1' };
      const start = Date.now();
      await jobs.enqueue(id, file, params);
      const acceptedMs = Date.now() - start;
      await jobs.tick();
      const job = await jobs.status(id, actorId);
      assert.equal(job.estado, 'COMPLETADA');
      const { total, created, updated, unchanged, errors } = job.resultado;
      const genderErrors = job.resultado.errorDetails.filter(error => error.columna === 'GENERO').length;
      console.log({ step, acceptedMs, elapsedMs: Date.now() - start, total, created, updated, unchanged, errors, genderErrors });
      if (step === 'original') {
        assert.equal(await count(), 0);
        // Simula la aceptación explícita en pantalla sin escribir archivos en disco.
        const { genderSuggestions, correctedWorkbook } = require(path.join(root, 'apps/mfe-pta/src/utils/rundBulkCorrections.ts'));
        const { changes, counts } = genderSuggestions(job.resultado.errorDetails);
        console.log({ sugerencias: counts });
        assert.ok(Object.keys(changes).length > 0);
        file.buffer = Buffer.from(correctedWorkbook(file.buffer, file.originalname, changes));
        continue;
      }
      if (verifyCorrections) assert.equal(genderErrors, 0);
      if (synthetic) {
        assert.equal(total, 1881);
        assert.equal(errors, 0);
        if (step === 'reimport') assert.equal(unchanged, total);
      }
      assert.equal(created + updated + unchanged + errors, total);
      if (step === 'reimport') assert.equal(created, 0);
      else assert.ok(created > 0);
      const expected = dryRun ? 0 : total - errors;
      assert.equal(await count(), expected);
      await jobs.enqueue(id, file, params);
      await jobs.tick();
      assert.equal((await jobs.status(id, actorId)).estado, 'COMPLETADA');
      assert.equal(await count(), expected);
      assert.equal(Number((await query('SELECT count(*) n FROM pg_temp."RundCargaMasiva"'))[0].n), dryRun ? 0 : step === 'import' ? 1 : 2);
    }
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    await ds.destroy();
  }
})().catch(reportError);
