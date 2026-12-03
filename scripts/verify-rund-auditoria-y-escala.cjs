// EFDS-1365. Solo PostgreSQL local, tablas temporales y datos sintéticos.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { root, serviceRoot, clientForLocal, reportError } = require('./rund-documental/local-context.cjs');
require(path.join(serviceRoot, 'node_modules/ts-node')).register({ transpileOnly:true, project:path.join(serviceRoot,'tsconfig.json') });
const { paginarHistorialPeriodo, opcionesHistorialPeriodo } = require(path.join(serviceRoot,'src/pta/macro-docente/macro-docente-historial.ts'));
const { leerAuditoriaRund } = require(path.join(serviceRoot,'src/pta/banco-docentes/rund-auditoria-lectura.ts'));
(async () => {
  assert.equal(process.argv.length, 2, 'La verificación no acepta parámetros.');
  const client = clientForLocal();
  try {
    await client.connect();
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'America/Bogota'");
    await client.query('SET LOCAL search_path TO pg_temp, pg_catalog');
    const db = { query: async (sql, params) => {
      const scoped = sql.replaceAll('academic_work_plan.', 'pg_temp.');
      assert(!/academic_work_plan\./.test(scoped));
      return (await client.query(scoped, params)).rows;
    } };
    await db.query(`CREATE TEMP TABLE "PlanTrabajoAcademico" (id uuid PRIMARY KEY, "docenteId" text, periodo text, estado text, "datosEstructurados" jsonb);
      CREATE INDEX ON "PlanTrabajoAcademico" (estado, periodo);
      CREATE TEMP TABLE "Docente" (id uuid PRIMARY KEY, "nucleoTematico" text);
      CREATE TEMP TABLE programa (id bigint PRIMARY KEY, nombre text, deleted_at timestamp);
      INSERT INTO programa VALUES (1,'Gestión Pública',NULL),(2,'Retirado',now());
      INSERT INTO "Docente" SELECT md5(i::text)::uuid, CASE WHEN i <= 300 THEN 'Gobierno' ELSE 'Planeación' END FROM generate_series(1,2001) i;
      INSERT INTO "PlanTrabajoAcademico"
      SELECT md5(('pta'||i)::text)::uuid, md5(((i-1)%2001+1)::text)::uuid::text, '2042-1',
        CASE WHEN i <= 24001 THEN 'Aprobado' ELSE 'BORRADOR' END,
        jsonb_build_object('asignaturas', jsonb_build_array(
          jsonb_build_object('codigo','A-1','horas',0,'territorial_nombre','Bogotá','sede',jsonb_build_object('nombre','Sede Bogotá'),'programa_id','1'),
          jsonb_build_object('asignatura_codigo','A-2','horasClase','5','territorial',jsonb_build_object('nombre','Antioquia'),'cetap_nombre','Medellín','programa',jsonb_build_object('nombre','Gestión Territorial')),
          jsonb_build_object('codigoAsignatura','A-3','territorial_nombre','Santander','programaId','2')))
      FROM generate_series(1,24002) i;
      INSERT INTO "PlanTrabajoAcademico" VALUES (gen_random_uuid(),'x','2042-1','Aprobado','{"asignaturas":{}}');
      ANALYZE "PlanTrabajoAcademico"; ANALYZE "Docente"; ANALYZE programa;`);
    const states = ['Aprobado','EN_FIRME'];
    const full = { periodo: '2042-1' };
    const first = await paginarHistorialPeriodo(db,states,full,50,0);
    assert.equal(first.filas.length,50);
    assert.equal(first.total,72003);
    assert.deepEqual(first, await paginarHistorialPeriodo(db,states,full,50,0));
    const adjacent = await paginarHistorialPeriodo(db,states,full,50,50);
    assert.notDeepEqual(adjacent.filas,first.filas);
    const withFilters = await paginarHistorialPeriodo(db,states,{ ...full, territorial:'bogota', cetap:'SEDE BOGOTA', programa:'gestion publica', nucleoTematico:'planeacion' },70,0);
    assert(withFilters.total > 20000);
    assert(withFilters.filas.every(row => row.asignatura_codigo === 'A-1' && row.horas_original === 0 && row.programa === 'Gestión Pública'));
    const last = await paginarHistorialPeriodo(db,states,full,50,72000);
    assert.equal(last.filas.length,3);
    assert.deepEqual(await paginarHistorialPeriodo(db,states,full,50,73000),{ filas:[],total:72003 });
    const options = await opcionesHistorialPeriodo(db,states,full.periodo);
    assert(options.programas.includes('Gestión Pública') && options.programas.includes('Gestión Territorial') && !options.programas.includes('Retirado'));
    const times = [];
    for (let page=0;page<8;page++) {
      const start = performance.now();
      const result = await paginarHistorialPeriodo(db,states,full,50,page*50);
      assert.equal(result.total,72003);
      times.push(Math.round(performance.now()-start));
    }
    times.sort((a, b) => a - b);

    await db.query(`CREATE TEMP TABLE "RundAprobacionLog" (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), docente_id uuid, bloque text, accion text,
      actor_id text, canal_origen text, campo_afectado text, dato_previo text, dato_nuevo text, observacion text, soporte_id uuid, ip text,
      metadata jsonb, "createdAt" timestamp NOT NULL DEFAULT now());
      CREATE TEMP TABLE "RundMacroDocenteConsultaLog" (id integer);
      CREATE TEMP TABLE "RundCargaMasiva" (id integer);
      INSERT INTO "RundAprobacionLog" (docente_id, accion, "createdAt", actor_id, campo_afectado, dato_previo, dato_nuevo)
      VALUES ('11111111-1111-4111-8111-111111111111','EDITAR','2026-11-19 14:07:10','actor-fixture','dedicacion','TC','HC');`);
    const migration426 = fs.readFileSync(path.join(root,'db/migrations/426_complete_req_rund_f001_profile_crud.sql'),'utf8');
    const start426 = migration426.indexOf('CREATE OR REPLACE FUNCTION academic_work_plan.prevent_rund_audit_mutation()');
    const end426 = migration426.indexOf('FOR EACH ROW EXECUTE FUNCTION academic_work_plan.prevent_rund_audit_mutation();',start426);
    assert(start426 >= 0 && end426 >= start426);
    const endLine = migration426.indexOf(';',end426)+1;
    await db.query(migration426.slice(start426,endLine));
    const migration680 = fs.readFileSync(path.join(root,'db/migrations/680_rund_trazabilidad_inmutable_escala.sql'),'utf8');
    await db.query(migration680.replace(/^BEGIN;\s*$/m,'').replace(/^COMMIT;\s*$/m,''));
    for (const operation of ['UPDATE "RundAprobacionLog" SET actor_id=\'cambiar\'', 'DELETE FROM "RundAprobacionLog"', 'TRUNCATE "RundAprobacionLog"']) {
      await db.query('SAVEPOINT test_inmutabilidad');
      await assert.rejects(db.query(operation), /inmutables/);
      await db.query('ROLLBACK TO SAVEPOINT test_inmutabilidad');
      await db.query('RELEASE SAVEPOINT test_inmutabilidad');
    }
    const [audit] = await leerAuditoriaRund(db,'11111111-1111-4111-8111-111111111111',{ consultasSensibles:false,limit:1 });
    assert.equal(audit.createdAt.toISOString(),'2026-11-19T19:07:10.000Z');
    assert.equal(audit.actorId,'actor-fixture');
    assert.equal(audit.datoPrevio,'TC');
    assert.equal(audit.datoNuevo,'HC');
    await client.query('ROLLBACK');
    console.log(JSON.stringify({ historicalRows:72003,syntheticTeachers:2001,responsePageRows:50,periodQueryMs:times,
      temporaryAuditMutationsRejected:3,utcAuditTimestamp:audit.createdAt,transactionRolledBack:true }));
  } finally {
    await client.end();
  }
})().catch(reportError);
