import { readFileSync } from 'fs';
import { join } from 'path';
import { DataSource, QueryRunner } from 'typeorm';
import { conexionDePrueba, montarDocente, servicioPta, USUARIO } from '../../test/pta-periodos.fixture';
import { aplicarDecision } from './docencia-programacion';
import { exigirProgramacionDentro } from './periodo-fechas';
import * as interoperabilidad from './interoperabilidad';

/**
 * Un PTA por docente y periodo, con el servicio y la base REALES, en una transacción que
 * se revierte. Lo que importa: guardar, crear o activar en un periodo nunca toca el PTA
 * de otro.
 */
describe('PTA por periodo (agregado real, en transacción)', () => {
  let ds: DataSource | null = null;
  beforeAll(async () => {
    try { ds = await new DataSource(conexionDePrueba()).initialize(); } catch { ds = null; }
    jest.spyOn(interoperabilidad, 'habilitadaLocal').mockResolvedValue(false);
  }, 60000);
  afterAll(async () => { if (ds?.isInitialized) await ds.destroy(); jest.restoreAllMocks(); });

  const caso = (nombre: string, fn: (qr: QueryRunner, svc: ReturnType<typeof servicioPta>) => Promise<void>) =>
    it(nombre, async () => {
      if (!ds) { console.warn('  (sin base: omitido)'); return; }
      const qr = ds.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await montarDocente(qr);
        await fn(qr, servicioPta(qr.manager));
      } finally { await qr.rollbackTransaction(); await qr.release(); }
    }, 30000);

  const yo = { userId: USUARIO, allowedComponents: [], permissions: new Set() } as any;
  const datos = (periodo: string, extra: any = {}) => ({ docente_id: USUARIO, periodo, observaciones_docente: `plan ${periodo}`, ...extra });
  const guardar = (svc: any, d: any) => svc.savePTA(d, yo);
  const filas = (qr: QueryRunner) => qr.query(
    `SELECT id::text, periodo, estado, version, observaciones, "datosEstructurados" AS ds, "updatedAt" FROM academic_work_plan."PlanTrabajoAcademico"
      WHERE "docenteId" LIKE 'docente-qa-%' ORDER BY periodo, id`);
  const sembrar = async (qr: QueryRunner, periodo: string, estado: string, ds: any = {}, creado = 'NOW()') => (await qr.query(
    `INSERT INTO academic_work_plan."PlanTrabajoAcademico" (id, "docenteId", periodo, estado, observaciones, "datosEstructurados", "createdAt", "updatedAt")
     VALUES (gen_random_uuid()::text, $1, $2, $3, 'original', $4::jsonb, ${creado}, NOW()) RETURNING id::text`,
    [`docente-qa-${periodo}`, periodo, estado, JSON.stringify(ds)]))[0].id;

  caso('con un borrador de un periodo futuro, abre el del interperiodo sin tocar el futuro', async (qr, svc) => {
    const futuro = await sembrar(qr, '2049-2', 'Borrador', { complementarias: [{ nombre: 'Comité', horas: 40 }] });
    const [antes] = await filas(qr);
    const nuevo = await guardar(svc, datos('2049-INT', { _clave_creacion: 'formulario-uno' }));
    expect(nuevo.id).not.toBe(futuro);
    const todos = await filas(qr);
    expect(todos.map((p: any) => p.periodo).sort()).toEqual(['2049-2', '2049-INT']);
    expect(todos.find((p: any) => p.id === futuro)).toEqual(antes); // idéntico, fecha incluida
    // Modificar el del interperiodo tampoco lo toca; y al revés, cada id conserva su periodo.
    await guardar(svc, datos('2049-2', { id: nuevo.id, observaciones_docente: 'cambio' }));
    const despues = await filas(qr);
    expect(despues.find((p: any) => p.id === futuro)).toEqual(antes);
    expect(despues.find((p: any) => p.id === nuevo.id)).toMatchObject({ periodo: '2049-INT', observaciones: 'cambio' });
  });

  caso('reintentar el mismo formulario no duplica; otro formulario del mismo periodo recibe conflicto y no escribe', async (qr, svc) => {
    const uno = await guardar(svc, datos('2049-1', { _clave_creacion: 'formulario-uno' }));
    const otraVez = await guardar(svc, datos('2049-1', { _clave_creacion: 'formulario-uno', observaciones_docente: 'reintento' }));
    expect(otraVez.id).toBe(uno.id);
    await expect(guardar(svc, datos('2049-1', { _clave_creacion: 'formulario-dos', observaciones_docente: 'pisado' })))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining('2049-1') });
    // Un cliente anterior, que no envía clave, sigue con su borrador.
    expect((await guardar(svc, datos('2049-1'))).id).toBe(uno.id);
    const todos = await filas(qr);
    expect(todos).toHaveLength(1);
    expect(todos[0].observaciones).toBe('plan 2049-1');
  });

  caso('continuar el borrador sin id conserva la docencia que ya llegó de la concertación', async (qr, svc) => {
    (interoperabilidad.habilitadaLocal as jest.Mock).mockResolvedValue(true);
    const cfg = jest.spyOn(interoperabilidad, 'leerInteroperabilidad').mockResolvedValue({ habilitada: true, desdePeriodo: '2049-1' } as any);
    try {
      const asignatura = { origen: 'programacion', id_concertacion: 'c1', asignatura_id: '1', asignatura_nombre: 'Concertada', total_horas: 48, horas_base: 48 };
      const id = await sembrar(qr, '2049-1', 'Borrador', { asignaturas: [asignatura] });
      await guardar(svc, datos('2049-1', { asignaturas: [] }));
      const [p] = await filas(qr);
      expect(p.id).toBe(id);
      expect(p.ds.asignaturas).toEqual([expect.objectContaining({ id_concertacion: 'c1', total_horas: 48 })]);
    } finally { cfg.mockRestore(); (interoperabilidad.habilitadaLocal as jest.Mock).mockResolvedValue(false); }
  });

  caso('un segundo PTA del mismo periodo exige solicitud aprobada, que vale una sola vez', async (qr, svc) => {
    await sembrar(qr, '2049-1', 'Aprobado');
    await expect(guardar(svc, datos('2049-1', { _clave_creacion: 'formulario-uno' }))).rejects.toThrow(/2049-1 \(Aprobado\).*solicitud de creación aprobada/);
    // El aprobado de un periodo no estorba al de otro, ni gasta la solicitud.
    await qr.query(`INSERT INTO academic_work_plan."SolicitudPTA" ("docenteId", "docenteNombre", caso, razon, justificacion, estado, "tipoSolicitud")
      VALUES ('docente-qa-2049-1', 'QA', 'otro', 'QA', 'QA', 'aprobado', 'creacion')`);
    const solicitud = async () => (await qr.query(`SELECT estado FROM academic_work_plan."SolicitudPTA" WHERE "docenteNombre" = 'QA'`))[0].estado;
    await guardar(svc, datos('2049-INT', { _clave_creacion: 'formulario-int' }));
    expect(await solicitud()).toBe('aprobado');
    const segundo = await guardar(svc, datos('2049-1', { _clave_creacion: 'formulario-uno' }));
    expect(segundo.id).toBeTruthy();
    expect(await solicitud()).toBe('gestionada');
  });

  caso('un periodo cerrado no admite planes nuevos; uno en planeación, solo con docencia concertada', async (qr, svc) => {
    await expect(guardar(svc, datos('2048-2'))).rejects.toThrow(/2048-2 está cerrado/);
    await expect(guardar(svc, datos('2049-2'))).rejects.toThrow(/planeación/);
    await qr.query(`INSERT INTO academic_work_plan.docencia_concertada (id_concertacion, documento_docente, periodo, nivel, horas, huella, asignaturas, firmas)
      VALUES (gen_random_uuid(), '9990000001', '2049-2', 'pregrado', 48, $1, '[]', '[]')`, ['a'.repeat(64)]);
    expect((await guardar(svc, datos('2049-2'))).periodo).toBe('2049-2');
  });

  caso('mis periodos: PTA de cada uno y dónde puede crear, con la misma regla del guardado', async (qr, svc) => {
    await sembrar(qr, '2049-2', 'Borrador');
    await sembrar(qr, '2048-2', 'Terminado');
    await qr.query(`UPDATE academic_work_plan."Docente" SET dedicacion = 'HC' WHERE id = 'docente-qa-2049-1'`);
    const lista = (await svc.getMisPeriodosPTA(yo)).filter((p) => /^204[89]-/.test(p.codigo));
    expect(lista.map((p) => [p.codigo, p.ptas.map((x) => x.estado), p.puede_crear])).toEqual([
      ['2048-2', ['Terminado'], false], ['2049-1', [], false], ['2049-INT', [], true], ['2049-2', ['Borrador'], false]]);
    expect(lista[1].motivo_no_crear).toMatch(/docentes de planta/);
    expect(lista[2]).toMatchObject({ nombre: 'Interperiodo QA', extraordinario: true, fechaInicio: '2049-06-15', fechaFin: '2049-07-20' });
  });

  caso('activar el semestre siguiente termina solo lo que queda atrás, y reactivar lo devuelve', async (qr, svc) => {
    const atras = await sembrar(qr, '2049-1', 'Pendiente Jefatura');
    const inter = await sembrar(qr, '2049-INT', 'Borrador');
    const siguiente = await sembrar(qr, '2049-2', 'Borrador');
    const estados = async () => Object.fromEntries((await filas(qr)).map((p: any) => [p.id, p.estado]));
    expect(await svc.contarPtasAFinalizarPorNuevoPeriodo('2049-INT')).toEqual([]);
    expect(await svc.finalizarPtasPorNuevoPeriodo('2049-INT')).toEqual({ finalizados: 0 });
    const previa = (await svc.contarPtasAFinalizarPorNuevoPeriodo('2049-2')).filter((x) => /^2049/.test(x.codigo!));
    expect(previa).toEqual([{ codigo: '2049-1', ptas: 1 }]);
    await svc.finalizarPtasPorNuevoPeriodo('2049-2');
    expect(await estados()).toEqual({ [atras]: 'Terminado', [inter]: 'Borrador', [siguiente]: 'Borrador' });
    expect(await svc.restaurarPtasPorReactivacionPeriodo('2049-1')).toEqual({ restaurados: 1 });
    expect(await estados()).toMatchObject({ [atras]: 'Pendiente Jefatura' });
  });

  caso('la purga por plazo no cuenta el tiempo antes de que empiece el periodo', async (qr, svc) => {
    await qr.query(`DELETE FROM academic_work_plan."PlanTrabajoAcademico" WHERE "docenteId" NOT LIKE 'docente-qa-%'`);
    await qr.query(`UPDATE academic_work_plan.periodo_academico SET fecha_inicio = CURRENT_DATE - 200, fecha_fin = CURRENT_DATE - 100 WHERE codigo = '2048-2'`);
    await qr.query(readFileSync(join(__dirname, '../../../../db/migrations/697_periodo_reactivacion.sql'), 'utf8'));
    const futuro = await sembrar(qr, '2049-2', 'Borrador', {}, `NOW() - interval '90 days'`);
    await sembrar(qr, '2048-2', 'Borrador', {}, `NOW() - interval '90 days'`);
    expect(await svc.purgarPtasVencidos()).toMatchObject({ eliminados: 1 });
    expect((await filas(qr)).map((p: any) => p.id)).toEqual([futuro]);
  });

  caso('mover las fechas de un periodo con programación: se rechaza y dice qué grupos quedan fuera', async (qr) => {
    const [per] = await qr.query(`SELECT id, codigo FROM academic_work_plan.periodo_academico WHERE codigo = '2049-1'`);
    const [asig] = await qr.query(`SELECT id, codigo FROM academic_work_plan.asignatura LIMIT 1`);
    for (const [n, modalidad, ini, fin] of [[1, 'presencial', '2049-02-01', '2049-06-10'], [2, 'virtual', '2049-03-01', '2049-05-30'], [3, 'distancia', null, null]]) {
      await qr.query(`INSERT INTO "academic-schedule".grupo (id_asignatura, id_periodo_academico, tipo_oferta, numero_grupo, modalidad, fecha_inicio, fecha_fin)
        VALUES ($1, $2, 'periodo_regular', $3, $4, $5, $6)`, [asig.id, per.id, n, modalidad, ini, fin]);
    }
    await qr.query(`INSERT INTO "academic-schedule".franja_horaria (id_grupo, dia_semana, hora_inicio, hora_fin)
      SELECT id_grupo, 'LUNES', '08:00', '10:00' FROM "academic-schedule".grupo WHERE id_periodo_academico = $1 AND numero_grupo = 1`, [per.id]);
    const antes = { inicio: '2049-02-01', fin: '2049-06-10' };
    const mover = (inicio: string, fin: string) => exigirProgramacionDentro(qr, per, antes, { inicio, fin });
    await expect(mover('2049-01-20', '2049-06-14')).resolves.toBeUndefined(); // ampliar siempre cabe
    const error = await mover('2049-02-10', '2049-06-10').catch((e) => e);
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse().grupos).toEqual([expect.objectContaining({ numero: 1, modalidad: 'presencial', sesiones: 1 })]);
    expect(error.message).toContain(`grupo 1 de ${asig.codigo}`);
    expect(error.message).toContain('1 grupo quedaría por fuera, con 1 sesión de clase');
    expect((await mover('2049-04-01', '2049-05-01').catch((e) => e)).getResponse().grupos).toHaveLength(2); // el virtual también; el que no tiene fechas propias, no
  });

  caso('la docencia concertada llega al PTA de su periodo aunque la persona tenga varios', async (qr) => {
    (interoperabilidad.habilitadaLocal as jest.Mock).mockResolvedValue(true);
    const cfg = jest.spyOn(interoperabilidad, 'leerInteroperabilidad').mockResolvedValue({ habilitada: true, desdePeriodo: '2049-1' } as any);
    // El corte se consulta por otra conexión, que no ve el periodo de esta transacción (se prueba en corte-personalizado).
    const corte = jest.spyOn(interoperabilidad, 'periodoEnCorte').mockResolvedValue(true);
    try {
      const ids: Record<string, string> = {};
      for (const p of ['2049-1', '2049-INT', '2049-2']) ids[p] = await sembrar(qr, p, 'Borrador');
      const c = '00000000-0000-4000-8000-0000000d0c0c';
      await qr.query(`INSERT INTO academic_work_plan.docencia_concertada (id_concertacion, documento_docente, periodo, nivel, horas, huella, asignaturas, firmas)
        VALUES ($1, '9990000001', '2049-INT', 'pregrado', 32, $2, $3::jsonb, '[]')`, [c, 'b'.repeat(64),
        JSON.stringify([{ idGrupo: 'g', asignaturaId: '1', programaId: '1', codigo: 'X', nombre: 'Inter', horas: 32, fechaInicio: '2049-06-15', fechaFin: '2049-07-15' }])]);
      expect(await aplicarDecision(qr as any, c)).toBe('aplicada');
      const conDocencia = (await filas(qr)).filter((p: any) => p.ds?.asignaturas?.length).map((p: any) => p.id);
      expect(conDocencia).toEqual([ids['2049-INT']]);
    } finally { corte.mockRestore(); cfg.mockRestore(); (interoperabilidad.habilitadaLocal as jest.Mock).mockResolvedValue(false); }
  });
});
