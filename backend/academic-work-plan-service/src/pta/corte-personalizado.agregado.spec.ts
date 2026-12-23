import { Client } from 'pg';

import { aplicarDecision, periodoEnCorte, regimenDocencia } from './docencia-programacion';
import { CLAVE_INTEROPERABILIDAD, periodoReconocido, registrarFuenteInteroperabilidad } from './interoperabilidad';
import { DocenciaDecisionesService } from '../contrato-programacion/v1/docencia-decisiones.service';

/**
 * EFDS-2519 :: el corte de la interoperabilidad con periodos PERSONALIZADOS (agregado real, en una
 * transacción que se revierte). Antes solo entraban códigos AAAA-1/AAAA-2: un interperiodo posterior al
 * corte quedaba siempre en el flujo anterior. Ahora un personalizado se ordena por su fecha de inicio
 * (catálogo `periodo_academico`), como en la activación de periodos (EFDS-2346); nunca por su nombre.
 *
 * Periodos sintéticos de los años 2088-2091; personas y docentes propios (documento 99251900xx).
 */
const conexion = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 55432),
  user: process.env.DB_USER || 'postgres',
  // Sin clave por defecto en el código: la da el entorno (DB_PASS o DB_PASSWORD).
  password: process.env.DB_PASS || process.env.DB_PASSWORD || undefined,
  database: process.env.DB_NAME || 'esap_db',
};
const AW = 'academic_work_plan';
const CORTE = '2090-1';

describe('EFDS-2519 :: corte de la interoperabilidad con periodos personalizados (agregado real)', () => {
  let client: Client | null = null;
  let hayBase = false;
  beforeAll(async () => {
    try { client = new Client(conexion); await client.connect(); hayBase = true; } catch { hayBase = false; }
  });
  afterAll(async () => { registrarFuenteInteroperabilidad(null); if (client) await client.end().catch(() => {}); });

  const q = { query: (sql: string, p?: any[]) => client!.query(sql, p).then((r) => r.rows) };
  const periodo = (codigo: string, inicio: string, fin: string, op: { semestre?: number; extraordinario?: boolean; estado?: string } = {}) =>
    client!.query(
      `INSERT INTO ${AW}.periodo_academico (codigo, anio, semestre, tipo, nombre, fecha_inicio, fecha_fin, estado, extraordinario, motivo_extraordinario)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10)`,
      [codigo, Number(codigo.slice(0, 4)), op.semestre ?? null, op.semestre ? 'semestral' : 'personalizado',
        op.semestre ? null : `Periodo QA ${codigo}`, inicio, fin, op.estado ?? 'planeacion', !!op.extraordinario,
        op.extraordinario ? 'Interperiodo de prueba EFDS-2519' : null]);
  const interop = (habilitada: boolean) => client!.query(
    `INSERT INTO ${AW}."ConfiguracionSistema" (clave, valor, "updatedAt") VALUES ($1, $2::jsonb, NOW())`,
    [CLAVE_INTEROPERABILIDAD, JSON.stringify({ habilitada, desdePeriodo: CORTE })]);

  const caso = (nombre: string, fn: () => Promise<void>) =>
    it(nombre, async () => {
      if (!hayBase || !client) { console.warn('  (sin base: omitido)'); return; }
      await client.query('BEGIN');
      registrarFuenteInteroperabilidad(q);
      try {
        await client.query(`DELETE FROM ${AW}."ConfiguracionSistema" WHERE clave = $1`, [CLAVE_INTEROPERABILIDAD]);
        // El catálogo de la prueba: semestrales alrededor del corte y personalizados con nombres engañosos.
        await periodo('2089-2', '2089-08-01', '2089-12-15', { semestre: 2 });
        await periodo(CORTE, '2090-02-01', '2090-06-15', { semestre: 1 });
        await periodo('2090-2', '2090-08-01', '2090-12-15', { semestre: 2 });
        await periodo('2089-INT', '2089-12-16', '2090-01-31');              // interperiodo ANTES del corte
        await periodo('2090-INT', '2090-06-16', '2090-07-31');              // interperiodo DESPUÉS del corte
        await periodo('2091-ANT', '2089-03-01', '2089-05-30');              // nombre «posterior», fechas anteriores
        await periodo('2088-NUE', '2090-09-01', '2090-11-30');              // nombre «anterior», fechas posteriores
        await periodo('2090-MIS', '2090-02-01', '2090-03-15');              // empieza el mismo día que el corte
        await fn();
      } finally { registrarFuenteInteroperabilidad(null); await client.query('ROLLBACK'); }
    });

  caso('el corte compara semestrales por año y semestre y personalizados por su fecha de inicio, no por su nombre', async () => {
    const en = (codigo: string) => periodoEnCorte(codigo, CORTE, q);
    expect(await en('2089-2')).toBe(false);   // semestral anterior
    expect(await en(CORTE)).toBe(true);       // exactamente el corte
    expect(await en('2090-2')).toBe(true);    // semestral posterior
    expect(await en('2089-INT')).toBe(false); // interperiodo anterior
    expect(await en('2090-INT')).toBe(true);  // interperiodo posterior (antes: siempre false)
    expect(await en('2091-ANT')).toBe(false); // el nombre dice 2091, las fechas 2089
    expect(await en('2088-NUE')).toBe(true);  // el nombre dice 2088, las fechas 2090
    expect(await en('2090-MIS')).toBe(true);  // misma fecha de inicio que el corte
    expect(await en('2090-XYZ')).toBe(false); // no está en el catálogo
    expect(await en('')).toBe(false);
    expect(await periodoEnCorte('2090-INT', null, q)).toBe(false); // sin corte
    // El periodo de corte no está en el catálogo: vale el inicio de su semestre.
    expect(await periodoEnCorte('2090-INT', '2088-2', q)).toBe(true);
    expect(await periodoEnCorte('2090-INT', '2092-1', q)).toBe(false);
  });

  caso('periodos extraordinarios activos a la vez que el principal: decide la fecha, no el estado', async () => {
    await client!.query(`UPDATE ${AW}.periodo_academico SET estado = 'planeacion' WHERE estado = 'en_curso'`);
    await client!.query(`UPDATE ${AW}.periodo_academico SET estado = 'en_curso' WHERE codigo = $1`, [CORTE]);
    await periodo('2090-EXT', '2090-03-01', '2090-04-30', { extraordinario: true, estado: 'en_curso' });
    await periodo('2089-EXT', '2089-09-01', '2089-10-30', { semestre: undefined });
    expect(await periodoEnCorte('2090-EXT', CORTE, q)).toBe(true);
    expect(await periodoEnCorte('2089-EXT', CORTE, q)).toBe(false);
  });

  caso('régimen de un PTA en borrador: encendida, interperiodo posterior → programación; anterior o apagada → actual', async () => {
    await interop(true);
    const borrador = (periodo: string) => ({ periodo, estado: 'BORRADOR', datosEstructurados: { asignaturas: [] } });
    expect(await regimenDocencia(borrador('2090-INT'))).toBe('programacion');
    expect(await regimenDocencia(borrador('2088-NUE'))).toBe('programacion');
    expect(await regimenDocencia(borrador('2089-INT'))).toBe('actual');
    expect(await regimenDocencia(borrador('2091-ANT'))).toBe('actual');
    expect(await regimenDocencia(borrador('2089-2'))).toBe('actual');
    await client!.query(`DELETE FROM ${AW}."ConfiguracionSistema" WHERE clave = $1`, [CLAVE_INTEROPERABILIDAD]);
    await interop(false);
    expect(await regimenDocencia(borrador('2090-INT'))).toBe('actual'); // apagada: flujo manual
  });

  /** Docente de planta sintético con un PTA en borrador por periodo pedido. */
  const docenteConPtas = async (documento: string, periodos: string[]) => {
    const persona = (await client!.query(
      // Sin id_tercero: es una columna antigua que una base creada desde las migraciones ya no tiene.
      `INSERT INTO auth.personas (num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero)
       VALUES ($1::text, 'CC', 'Docente QA 2519', 'Docente QA 2519', 'N') RETURNING id_person::text AS id`, [documento])).rows[0].id;
    const ptas: Record<string, string> = {};
    // Un solo perfil: la aplicación ubica el PTA por documento y periodo del PTA, no por el perfil.
    const docente = (await client!.query(
      `INSERT INTO ${AW}."Docente" ("personaId", dedicacion, "territorialId", "tipoVinculacion", "periodoCarga", "updatedAt")
       VALUES ($1::uuid, 'TIEMPO_COMPLETO', 'DT-009', 'PLANTA', $2, NOW()) RETURNING id`, [persona, periodos[0]])).rows[0].id;
    for (const p of periodos) {
      ptas[p] = (await client!.query(
        `INSERT INTO ${AW}."PlanTrabajoAcademico" (id, "docenteId", periodo, estado, "datosEstructurados", "updatedAt")
         VALUES (gen_random_uuid(), $1, $2, 'BORRADOR', '{"asignaturas": []}'::jsonb, NOW()) RETURNING id::text AS id`, [docente, p])).rows[0].id;
    }
    return ptas;
  };
  const decision = (id: string, documento: string, periodo: string, horas: number) => client!.query(
    `INSERT INTO ${AW}.docencia_concertada
       (id_concertacion, documento_docente, periodo, nivel, horas, huella, asignaturas, firmas, registrada_por)
     VALUES ($1, $2, $3, 'pregrado', $4, $5, $6::jsonb, '[]'::jsonb, 'prueba')`,
    [id, documento, periodo, horas, 'e'.repeat(64), JSON.stringify([{
      idGrupo: 'g', asignaturaId: '1', programaId: '1', codigo: 'ASIG-QA-2519', nombre: `Asignatura ${periodo}`, pensum: null,
      creditos: 3, semestre: 1, modalidad: 'Presencial', fechaInicio: '2090-06-16', fechaFin: '2090-07-31', horas }])]);
  const asignaturas = async (idPta: string) => (await client!.query(
    `SELECT "datosEstructurados"->'asignaturas' AS a FROM ${AW}."PlanTrabajoAcademico" WHERE id::text = $1`, [idPta])).rows[0].a as any[];

  caso('la decisión del interperiodo llega a SU PTA (no al del semestre), una sola vez, y cada periodo conserva sus horas', async () => {
    await interop(true);
    const ptas = await docenteConPtas('9925190001', [CORTE, '2090-INT']);
    const idInt = '00000000-0000-4000-8000-000000002519';
    const idSem = '00000000-0000-4000-8000-000000012519';
    await decision(idInt, '9925190001', '2090-INT', 48);
    await decision(idSem, '9925190001', CORTE, 96);

    expect(await aplicarDecision(q, idInt)).toBe('aplicada');                 // antes: pendiente_pta_flujo_anterior
    expect(await aplicarDecision(q, idInt)).toBe('aplicada');                 // reaplicar no duplica
    expect(await aplicarDecision(q, idSem)).toBe('aplicada');

    const enInt = await asignaturas(ptas['2090-INT']);
    const enSem = await asignaturas(ptas[CORTE]);
    expect(enInt.map((a) => [a.asignatura_nombre, a.total_horas, a.id_concertacion])).toEqual([['Asignatura 2090-INT', 48, idInt]]);
    expect(enSem.map((a) => [a.asignatura_nombre, a.total_horas, a.id_concertacion])).toEqual([[`Asignatura ${CORTE}`, 96, idSem]]);
    const fila = (await client!.query(
      `SELECT estado_aplicacion, id_pta FROM ${AW}.docencia_concertada WHERE id_concertacion = $1`, [idInt])).rows[0];
    expect(fila).toEqual({ estado_aplicacion: 'aplicada', id_pta: ptas['2090-INT'] });
    const aprobacion = (await client!.query(
      `SELECT estado, scope FROM ${AW}."PtaComponentApproval" WHERE pta_id::text = $1 AND componente = 'academica_pregrado'`, [ptas['2090-INT']])).rows;
    expect(aprobacion).toEqual([{ estado: 'aprobado', scope: 'programacion' }]);
  });

  caso('un interperiodo anterior al corte sigue en el flujo anterior; con la integración apagada, queda pendiente', async () => {
    await interop(true);
    const ptas = await docenteConPtas('9925190002', ['2089-INT', '2090-INT']);
    await decision('00000000-0000-4000-8000-000000022519', '9925190002', '2089-INT', 32);
    expect(await aplicarDecision(q, '00000000-0000-4000-8000-000000022519')).toBe('pendiente_pta_flujo_anterior');
    expect(await asignaturas(ptas['2089-INT'])).toEqual([]);

    await client!.query(`DELETE FROM ${AW}."ConfiguracionSistema" WHERE clave = $1`, [CLAVE_INTEROPERABILIDAD]);
    await interop(false);
    await decision('00000000-0000-4000-8000-000000032519', '9925190002', '2090-INT', 32);
    expect(await aplicarDecision(q, '00000000-0000-4000-8000-000000032519')).toBe('pendiente_interoperabilidad_apagada');
    expect(await asignaturas(ptas['2090-INT'])).toEqual([]);
  });
caso('la pantalla del PTA reconoce un interperiodo del catálogo (régimen y docencia aprobada) y sigue rechazando lo inválido', async () => {
    await interop(true);
    const svc = new DocenciaDecisionesService(q as any, null as any);
    // Semestrales: exactamente como antes, estén o no en el catálogo.
    expect(await periodoReconocido('2090-2', q)).toBe(true);
    expect(await periodoReconocido('2095-1', q)).toBe(true);
    expect(await periodoReconocido('2090-INT', q)).toBe(true);   // personalizado del catálogo
    expect(await periodoReconocido('2090-XYZ', q)).toBe(false);  // no existe
    expect(await periodoReconocido('', q)).toBe(false);
    expect(await periodoReconocido("2090-INT' OR '1'='1", q)).toBe(false);
    expect(await svc.regimen('2090-INT', undefined)).toEqual({ regimen: 'programacion' }); // antes: 400
    expect(await svc.regimen('2089-INT', undefined)).toEqual({ regimen: 'actual' });       // anterior al corte
    expect(await svc.regimen(CORTE, undefined)).toEqual({ regimen: 'programacion' });
    await expect(svc.regimen('2090-XYZ', undefined)).rejects.toThrow(/AAAA-S/);
    await expect(svc.regimen(undefined, undefined)).rejects.toThrow(/AAAA-S/);
    const vacio = { asignaturas: [], horas: 0, ptaVigente: null };
    expect(await svc.aprobadaDelUsuario(undefined, '2090-INT')).toEqual(vacio);           // antes: 400
    expect(await svc.aprobadaDelUsuario(undefined, '2090-2')).toEqual(vacio);
    await expect(svc.aprobadaDelUsuario(undefined, '2090-XYZ')).rejects.toThrow(/AAAA-S/);
  });
});
