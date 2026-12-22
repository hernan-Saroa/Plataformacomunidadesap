import { DataSource, type QueryRunner } from 'typeorm';

import { paso, serviciosEnTransaccion } from '../carga-programacion/transaccion.js';
import { AsignaturaCatalogoEntity } from '../catalogo/entities/asignatura.readonly.entity.js';
import { GrupoEntity } from '../grupos/grupo.entity.js';
import { HorarioDocenteService } from '../portal-docente/horario-docente.service.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import { dataSourceDe } from '../comun/en-transaccion.js';
import { FranjaHorariaEntity } from './franja-horaria.entity.js';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, crearOferta, crearPeriodo, darArea, unico } = require('../../test/catalogo-qa.cjs');

/**
 * Ronda de QA del 22-dic: lo que el grupo YA tiene (aulas, docentes, aprobaciones) cuando le cambian las fechas
 * o el horario. Con los servicios y el SQL reales, en una transacción que se revierte y con datos propios.
 *
 *   · QA-01: cambiar el ciclo no revalidaba nada.
 *   · QA-03: el horario de un grupo virtual con docente nacía sin docente.
 *   · QA-05: el ciclo podía salirse del periodo.
 *
 * Periodo 2061-1: 2061-02-01 a 2061-06-15. 2061-02-07 es lunes.
 */
const S = '"academic-schedule"';
const AW = 'academic_work_plan';
const PRIMERA = { fechaInicio: '2061-02-01', fechaFin: '2061-03-31' };
const SEGUNDA = { fechaInicio: '2061-04-11', fechaFin: '2061-06-10' };

describe('QA 22-dic :: cambios de fechas y horario de un grupo con recursos (agregado real)', () => {
  let ds: DataSource;
  let qr: QueryRunner;
  let hayBase = false;
  let periodo = '';
  let asig: any;
  let numero = 0;
  let cedula = 9940000000 + Math.floor(Math.random() * 60000) * 100;
  const fetchAntes = (global as any).fetch;
  let auditorias: any[] = [];

  const q = (sql: string, p?: any[]) => qr.query(sql, p);
  const contrato: any = { calcularImpacto: async () => ({ horasImpacto: 64, factorVinculacion: 1 }) };
  const svc = () => serviciosEnTransaccion(qr.manager, contrato);
  /** Como en producción: si la operación falla, su transacción se revierte entera. */
  const operar = <T>(fn: () => Promise<T>) => paso(qr.manager, fn);

  beforeAll(async () => {
    try {
      ds = new DataSource({ type: 'postgres', host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 55432),
        username: process.env.DB_USER || 'postgres', password: process.env.DB_PASS || process.env.DB_PASSWORD || undefined,
        database: process.env.DB_NAME || 'esap_db', synchronize: false, entities: [FranjaHorariaEntity, GrupoEntity, AsignaturaCatalogoEntity] });
      await ds.initialize();
    } catch (e) { console.warn('  (sin base: omitido)', (e as Error).message); return; }
    qr = ds.createQueryRunner();
    await qr.startTransaction();
    const cliente = { query: async (sql: string, p?: any[]) => ({ rows: await q(sql, p) }) };
    periodo = (await crearPeriodo(cliente, { anio: 2061, semestre: 1 })).idPeriodo;
    asig = await crearAsignatura(cliente, { horasClase: 64 });
    asig.idArea = (await darArea(cliente, { idNucleo: asig.idNucleo })).idArea;
    hayBase = true;
  });
  afterAll(async () => {
    (global as any).fetch = fetchAntes;
    if (qr?.isTransactionActive) await qr.rollbackTransaction();
    await qr?.release();
    if (ds?.isInitialized) await ds.destroy();
  });
  beforeEach(() => {
    auditorias = [];
    (global as any).fetch = jest.fn(async (_u: string, init: any) => { auditorias.push(JSON.parse(init.body)); return { ok: true } as any; });
  });
  const caso = (nombre: string, fn: () => Promise<void>) => it(nombre, async () => {
    if (!hayBase) { console.warn('  (sin base: omitido)'); return; }
    await q('SAVEPOINT caso');
    try { await fn(); } finally { await q('ROLLBACK TO SAVEPOINT caso'); }
  });

  const grupo = async (ciclo: { fechaInicio: string; fechaFin: string } | null, modalidad = 'presencial'): Promise<string> => (await q(
    `INSERT INTO ${S}.grupo (id_asignatura, id_periodo_academico, tipo_oferta, numero_grupo, estado, fecha_inicio, fecha_fin, modalidad)
     VALUES ($1, $2, 'periodo_regular', $3, 'PROGRAMADO', $4::date, $5::date, $6) RETURNING id_grupo::text AS id`,
    [asig.idAsignatura, periodo, ++numero, ciclo?.fechaInicio ?? null, ciclo?.fechaFin ?? null, modalidad]))[0].id;
  const franja = async (idGrupo: string, o: { dia?: string; ini?: string; fin?: string; aula?: string | null; estado?: string } = {}): Promise<string> => (await q(
    `INSERT INTO ${S}.franja_horaria (id_grupo, dia_semana, hora_inicio, hora_fin, tipo_sesion, aula_codigo, estado)
     VALUES ($1, $2, $3::time, $4::time, 'presencial', $5, $6) RETURNING id_franja::text AS id`,
    [idGrupo, o.dia ?? 'LUNES', o.ini ?? '08:00', o.fin ?? '10:00', o.aula ?? null, o.estado ?? 'PROGRAMADO']))[0].id;
  const docente = async (o: { horas?: number; hasta?: string | null; situacion?: string } = {}) => {
    const documento = String(++cedula);
    const id = (await q(
      `INSERT INTO auth.personas (num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero)
       VALUES ($1, 'CC', $2, $2, 'N') RETURNING id_person::text AS id`, [documento, `Docente QA ${unico()}`]))[0].id;
    await q(`INSERT INTO ${AW}."Docente" ("personaId", "territorialId", "tipoVinculacion", dedicacion, "updatedAt", "horasAsignables", "situacionCategoria", "fechaFinVinculacion")
             VALUES ($1, 'DT-009', 'Carrera', 'Tiempo completo', NOW(), $2, $3, $4::date)`, [id, o.horas ?? 800, o.situacion ?? 'Servicio activo', o.hasta ?? null]);
    await q(`INSERT INTO ${AW}.docente_nucleo (id_persona, id_area, origen, texto_origen) VALUES ($1, $2::bigint, 'rund', 'QA')`, [id, asig.idArea]);
    return { id, documento };
  };
  const asignar = async (idGrupo: string, documento: string) =>
    expect(await svc().asignaciones.asignar({ idGrupo, documento })).toMatchObject({ asignado: true });
  const concertar = async (idDocente: string, estado: string, franjas: string[]) => q(
    `INSERT INTO ${S}.concertacion_docencia (id_docente, periodo_ref, nivel, estado, horas, franjas, huella)
     VALUES ($1, $2, 'pregrado', $3, 32, $4::jsonb, $5)`, [idDocente, periodo, estado, JSON.stringify(franjas.map((idFranja) => ({ idFranja }))), 'a'.repeat(64)]);
  /** Todo lo que un cambio rechazado no puede tocar. */
  const foto = async (idGrupo: string) => ({
    grupo: await q(`SELECT fecha_inicio::text, fecha_fin::text, estado FROM ${S}.grupo WHERE id_grupo = $1`, [idGrupo]),
    franjas: await q(`SELECT id_franja, dia_semana, hora_inicio, aula_codigo, estado, id_docente FROM ${S}.franja_horaria WHERE id_grupo = $1 ORDER BY id_franja`, [idGrupo]),
    asignacion: await q(`SELECT id_docente, estado FROM ${S}.asignacion_docente WHERE id_grupo = $1`, [idGrupo]),
    concertaciones: await q(`SELECT id_concertacion, estado FROM ${S}.concertacion_docencia WHERE periodo_ref = $1 ORDER BY 1`, [periodo]),
  });
  const rechazado = async (idGrupo: string, fn: () => Promise<unknown>) => {
    const antes = await foto(idGrupo);
    const e: any = await operar(fn).then(() => null, (x) => x);
    if (!e) throw new Error('Se guardó un cambio que debía rechazarse.');
    expect(await foto(idGrupo)).toEqual(antes);
    expect(auditorias).toEqual([]);
    return { status: e.getStatus?.(), code: e.getResponse?.().code, message: String(e.getResponse?.().message ?? e.message) };
  };
  const mover = (idGrupo: string, ciclo: { fechaInicio: string; fechaFin: string }) =>
    svc().horarios.guardarPeriodoDelGrupo(idGrupo, ciclo, { idUser: 'u-1' });

  // ── QA-01 ───────────────────────────────────────────────────────────────────────────────────────

  caso('QA-01: mover el ciclo encima de otro grupo que usa la MISMA aula se rechaza y no cambia nada', async () => {
    await franja(await grupo(PRIMERA), { aula: 'QA-CICLO-1' });
    const b = await grupo(SEGUNDA);
    await franja(b, { aula: 'QA-CICLO-1', ini: '09:00', fin: '11:00' });
    const r = await rechazado(b, () => mover(b, PRIMERA));
    expect(r).toMatchObject({ status: 409, code: 'CICLO_CON_CONFLICTOS' });
    expect(r.message).toMatch(/aula QA-CICLO-1 ya está ocupada el lunes de 08:00 a 10:00/);
  });

  caso('QA-01: mover el ciclo encima de otra clase del MISMO docente se rechaza', async () => {
    const d = await docente();
    const a = await grupo(PRIMERA); await franja(a); await asignar(a, d.documento);
    const b = await grupo(SEGUNDA); await franja(b); await asignar(b, d.documento);
    const r = await rechazado(b, () => mover(b, PRIMERA));
    expect(r).toMatchObject({ status: 409, code: 'CICLO_CON_CONFLICTOS' });
    expect(r.message).toMatch(/ya tiene una franja ocupada el lunes de 08:00 a 10:00/);
  });

  caso('QA-01: alargar el ciclo por encima del tope del docente se rechaza; acortarlo, no', async () => {
    const d = await docente({ horas: 20 }); // 2 h/semana
    const g = await grupo({ fechaInicio: '2061-02-01', fechaFin: '2061-03-31' });
    await franja(g); await asignar(g, d.documento);
    expect((await rechazado(g, () => mover(g, { fechaInicio: '2061-02-01', fechaFin: '2061-06-10' }))).message).toMatch(/supera el tope/);
    await operar(() => mover(g, { fechaInicio: '2061-02-01', fechaFin: '2061-03-15' }));
    expect((await foto(g)).grupo[0]).toMatchObject({ fecha_fin: '2061-03-15' });
  });

  caso('QA-01: llevar el ciclo más allá de la vinculación del docente se rechaza', async () => {
    const d = await docente({ hasta: '2061-04-15' });
    const g = await grupo(PRIMERA); await franja(g); await asignar(g, d.documento);
    expect((await rechazado(g, () => mover(g, SEGUNDA))).message).toMatch(/después del fin de vinculación/);
  });

  caso('QA-01: un docente que ya no puede dictar (situación administrativa) impide mover el ciclo', async () => {
    const d = await docente();
    const g = await grupo(PRIMERA); await franja(g); await asignar(g, d.documento);
    await q(`UPDATE ${AW}."Docente" SET "situacionCategoria" = 'Período Sabático', "situacionAdministrativa" = 'Período Sabático' WHERE "personaId" = $1`, [d.id]);
    expect((await rechazado(g, () => mover(g, SEGUNDA))).status).toBe(409);
  });

  for (const estado of ['ENVIADA', 'REVISADA', 'POR_ACEPTAR', 'ACEPTADA', 'APROBADA']) {
    caso(`QA-01: con la concertación ${estado} no se cambian las fechas ni se devuelve sola`, async () => {
      const d = await docente();
      const g = await grupo(PRIMERA); const f = await franja(g); await asignar(g, d.documento);
      await concertar(d.id, estado, [f]);
      const r = await rechazado(g, () => mover(g, SEGUNDA));
      expect(r).toMatchObject({ status: 409, code: ['ACEPTADA', 'APROBADA'].includes(estado) ? 'CONCERTACION_ACEPTADA' : 'EN_CONCERTACION' });
    });
  }

  caso('QA-01: una sesión APROBADA también lo impide; una concertación DEVUELTA o NOVEDAD, no', async () => {
    const d = await docente();
    const g = await grupo(PRIMERA); const f = await franja(g); await asignar(g, d.documento);
    await concertar(d.id, 'DEVUELTA', [f]);
    await operar(() => mover(g, SEGUNDA));
    await q(`UPDATE ${S}.franja_horaria SET estado = 'APROBADA' WHERE id_franja = $1`, [f]);
    auditorias = [];
    expect((await rechazado(g, () => mover(g, PRIMERA))).code).toBe('CONCERTACION_ACEPTADA');
  });

  caso('QA-01: un cambio válido se guarda, conserva docente y horario, y queda auditado con las fechas anteriores', async () => {
    const d = await docente();
    const g = await grupo(PRIMERA); await franja(g, { aula: 'QA-CICLO-2' }); await asignar(g, d.documento);
    const antes = await foto(g);
    await operar(() => mover(g, SEGUNDA));
    const despues = await foto(g);
    expect(despues.grupo[0]).toMatchObject({ fecha_inicio: SEGUNDA.fechaInicio, fecha_fin: SEGUNDA.fechaFin });
    expect({ ...despues, grupo: null }).toEqual({ ...antes, grupo: null });
    expect(auditorias).toHaveLength(1);
    expect(auditorias[0]).toMatchObject({ entityName: 'grupo', entityId: g, action: 'actualizar_ciclo_grupo', previousData: PRIMERA, newData: { ...SEGUNDA, usuario: 'u-1' } });
  });

  caso('QA-01: guardar las MISMAS fechas no revalida ni audita (un grupo antiguo se puede abrir y guardar)', async () => {
    const d = await docente();
    const g = await grupo(PRIMERA); const f = await franja(g); await asignar(g, d.documento);
    await concertar(d.id, 'APROBADA', [f]);
    await expect(operar(() => mover(g, PRIMERA))).resolves.toBeDefined();
    expect(auditorias).toEqual([]);
  });

  // ── QA-05 ───────────────────────────────────────────────────────────────────────────────────────

  caso('QA-05: el ciclo no sale del periodo; los extremos del periodo sí valen', async () => {
    const g = await grupo(PRIMERA); await franja(g);
    for (const ciclo of [{ fechaInicio: '2061-01-31', fechaFin: '2061-03-01' }, { fechaInicio: '2061-03-01', fechaFin: '2061-06-16' }]) {
      const r = await rechazado(g, () => mover(g, ciclo));
      expect(r.status).toBe(400);
      expect(r.message).toBe('El ciclo del grupo debe estar dentro del periodo académico (2061-02-01 a 2061-06-15).');
    }
    expect((await rechazado(g, () => mover(g, { fechaInicio: '2061-05-01', fechaFin: '2061-04-01' }))).message).toMatch(/no puede ser anterior/);
    await expect(operar(() => mover(g, { fechaInicio: '2061-02-01', fechaFin: '2061-06-15' }))).resolves.toBeDefined();
  });

  caso('QA-05: la misma regla para la carga y «reutilizar periodo» (definirPeriodo) y para un periodo personalizado', async () => {
    const id = (await q(`INSERT INTO ${AW}.periodo_academico (codigo, anio, semestre, tipo, nombre, fecha_inicio, fecha_fin, estado)
      VALUES ('QA-INT-61', 2061, NULL, 'personalizado', 'Interperiodo QA', '2061-06-20', '2061-07-20', 'planeacion') RETURNING id::text AS id`))[0].id;
    const g = await grupo(null);
    await q(`UPDATE ${S}.grupo SET id_periodo_academico = $2::bigint, tipo_oferta = 'interperiodo' WHERE id_grupo = $1`, [g, id]);
    expect((await rechazado(g, () => svc().horarios.definirPeriodo(g, { fechaInicio: '2061-06-01', fechaFin: '2061-07-01' }))).message).toMatch(/2061-06-20 a 2061-07-20/);
    await expect(operar(() => svc().horarios.definirPeriodo(g, { fechaInicio: '2061-06-20', fechaFin: '2061-07-20' }))).resolves.toBeDefined();
  });

  // ── QA-02 y QA-06 ───────────────────────────────────────────────────────────────────────────────

  caso('QA-02: un grupo con docente u horario exige confirmación; confirmado, se va completo y queda auditado', async () => {
    const d = await docente();
    const g = await grupo(PRIMERA); await franja(g); await asignar(g, d.documento);
    const impacto = await svc().grupos.impactoEliminacion(g);
    expect(impacto).toMatchObject({ idGrupo: g, sesiones: 1, periodo: '2061-1', eliminable: true, requiereConfirmacion: true, motivo: null });
    expect(impacto.docentes).toHaveLength(1);
    expect(await rechazado(g, () => svc().grupos.eliminar(g))).toMatchObject({ status: 409, code: 'CONFIRMAR_ELIMINACION' });

    await operar(() => svc().grupos.eliminar(g, { confirmar: true }, { idUser: 'u-1' }));
    expect(await foto(g)).toMatchObject({ grupo: [], franjas: [], asignacion: [] });
    expect(auditorias).toEqual([expect.objectContaining({ method: 'DELETE', action: 'eliminar_grupo', entityId: g,
      previousData: expect.objectContaining({ sesiones: 1, docentes: impacto.docentes }), newData: { eliminado: true, usuario: 'u-1' } })]);
    // Un segundo clic no borra otra cosa ni repite la auditoría.
    const e: any = await operar(() => svc().grupos.eliminar(g, { confirmar: true })).catch((x) => x);
    expect(e.getStatus()).toBe(404);
    expect(auditorias).toHaveLength(1);
  });

  for (const estado of ['ENVIADA', 'REVISADA', 'POR_ACEPTAR', 'ACEPTADA', 'APROBADA']) {
    caso(`QA-02: en concertación ${estado} no se elimina ni confirmando`, async () => {
      const d = await docente();
      const g = await grupo(PRIMERA); const f = await franja(g); await asignar(g, d.documento);
      await concertar(d.id, estado, [f]);
      expect(await svc().grupos.impactoEliminacion(g)).toMatchObject({ eliminable: false, motivo: expect.stringMatching(/Para cambiarla,|hace parte de su PTA/) });
      expect(await rechazado(g, () => svc().grupos.eliminar(g, { confirmar: true }))).toMatchObject({ status: 409, code: 'GRUPO_EN_CONCERTACION' });
    });
  }

  caso('QA-02: un grupo vacío se elimina como siempre', async () => {
    const g = await grupo(PRIMERA);
    await expect(operar(() => svc().grupos.eliminar(g))).resolves.toEqual({ eliminado: true });
  });

  caso('QA-06: la lista dice quién dicta: ninguno, uno, varios por franja, virtual sin horario; y al reasignar y retirar', async () => {
    const [a, b] = [await docente(), await docente()];
    const nada = await grupo(PRIMERA); await franja(nada);
    const uno = await grupo(PRIMERA); await franja(uno, { dia: 'MARTES' }); await asignar(uno, a.documento);
    const varios = await grupo(PRIMERA);
    const f1 = await franja(varios, { dia: 'MIERCOLES' }); const f2 = await franja(varios, { dia: 'JUEVES' }); await franja(varios, { dia: 'VIERNES' });
    expect(await svc().asignaciones.asignarMultiple({ idGrupo: varios, asignaciones: [{ documento: a.documento, franjas: [f1] }, { documento: b.documento, franjas: [f2] }] })).toMatchObject({ asignado: true });
    const virtual = await grupo(PRIMERA, 'virtual'); await asignar(virtual, a.documento);
    const ver = async (id: string) => { const g = (await svc().grupos.listarConDocentes(asig.idAsignatura, periodo)).find((x) => x.idGrupo === id)!;
      return { docentes: g.docentes.length, sesiones: g.sesiones, sin: g.sesionesSinDocente }; };
    expect(await ver(nada)).toEqual({ docentes: 0, sesiones: 1, sin: 1 });
    expect(await ver(uno)).toEqual({ docentes: 1, sesiones: 1, sin: 0 });
    expect(await ver(varios)).toEqual({ docentes: 2, sesiones: 3, sin: 1 });
    expect(await ver(virtual)).toEqual({ docentes: 1, sesiones: 0, sin: 0 });
    await asignar(uno, b.documento);
    expect(await ver(uno)).toEqual({ docentes: 1, sesiones: 1, sin: 0 });
    await svc().asignaciones.retirar(uno);
    expect(await ver(uno)).toEqual({ docentes: 0, sesiones: 1, sin: 1 });
  });

  caso('QA-11: un aula que no existe se dice así, sin hablar del CETAP', async () => {
    const cliente = { query: async (sql: string, p?: any[]) => ({ rows: await q(sql, p) }) };
    const oferta = await crearOferta(cliente, { idPrograma: asig.idPrograma, idPeriodo: periodo });
    const g = await grupo(PRIMERA);
    await q(`UPDATE ${S}.grupo SET id_oferta_cetap = $2::bigint WHERE id_grupo = $1`, [g, oferta.idOferta]);
    const r = await rechazado(g, () => svc().horarios.crearSesion({ idGrupo: g, diaSemana: 'LUNES' as any, horaInicio: '08:00', horaFin: '10:00', aulaCodigo: 'NOEXISTE' }));
    expect(r).toMatchObject({ status: 400, message: 'El aula NOEXISTE no existe en el catálogo de aulas. Revise el código o créela en «Aulas».' });
  });

  // ── QA-03 ───────────────────────────────────────────────────────────────────────────────────────

  const lote = (idGrupo: string, dias: string[], ini = '18:00', fin = '20:00') =>
    svc().horarios.crearLote({ idGrupo, dias: dias as any, horaInicio: ini, horaFin: fin }, { idUser: 'u-1' });

  for (const modalidad of ['virtual', 'distancia']) {
    caso(`QA-03: definir el horario de un grupo ${modalidad} con docente lo conserva: la sesión nace con él y él la ve`, async () => {
      const d = await docente();
      const g = await grupo(PRIMERA, modalidad); await asignar(g, d.documento);
      await operar(() => lote(g, ['LUNES', 'MARTES']));
      await operar(() => svc().horarios.crearSesion({ idGrupo: g, diaSemana: 'VIERNES' as any, horaInicio: '18:00', horaFin: '20:00' }));
      const f = await foto(g);
      expect(f.franjas).toHaveLength(3);
      expect(f.franjas.every((x: any) => x.estado === 'TOMADA' && x.id_docente === d.id)).toBe(true);
      expect(f.asignacion).toEqual([{ id_docente: d.id, estado: 'ASIGNADO' }]);
      // Mi programación y las horas: las sesiones reales, una sola vez (no plan + sesiones).
      const enlazado = dataSourceDe(qr.manager);
      const [mio] = await new HorarioDocenteService(enlazado, new DocenciaService(enlazado, contrato)).grupos(d.id);
      expect(mio).toMatchObject({ idGrupo: g, editable: true });
      expect(mio.franjas).toHaveLength(3);
      const horas = await new DocenciaService(enlazado, contrato).porGrupo(d.id, 'Carrera', null);
      expect(horas).toHaveLength(1);
      expect(horas[0]).toMatchObject({ idGrupo: g, base: 'sesiones', fraccion: 1 });
    });
  }

  caso('QA-03: si el docente ya dicta a esa hora se informa el día, y no se crea NINGUNA sesión', async () => {
    const d = await docente();
    const a = await grupo(PRIMERA); await franja(a); await asignar(a, d.documento);
    const g = await grupo(PRIMERA, 'virtual'); await asignar(g, d.documento);
    const previa = await svc().horarios.validarLote({ idGrupo: g, dias: ['LUNES', 'MARTES'] as any, horaInicio: '09:00', horaFin: '11:00' });
    expect(previa.dias).toEqual([
      { diaSemana: 'LUNES', ok: false, conflictos: [{ tipo: 'DOCENTE', mensaje: 'El docente del grupo ya tiene una franja ocupada el lunes de 08:00 a 10:00.' }] },
      { diaSemana: 'MARTES', ok: true, conflictos: [] }]);
    expect((await rechazado(g, () => lote(g, ['LUNES', 'MARTES'], '09:00', '11:00'))).code).toBe('LOTE_CON_CONFLICTOS');
  });

  caso('QA-03: si el horario lo pasa de su tope, no se guarda y se dice por qué', async () => {
    const d = await docente({ horas: 70 }); // le caben las 64 h del plan
    const g = await grupo({ fechaInicio: '2061-02-01', fechaFin: '2061-06-10' }, 'virtual'); await asignar(g, d.documento);
    const r = await rechazado(g, () => lote(g, ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES'], '08:00', '12:00'));
    expect(r).toMatchObject({ status: 409, code: 'HORARIO_CON_CONFLICTOS' });
    expect(r.message).toMatch(/supera el tope/);
  });

  caso('QA-03: con el horario ya en concertación no se agregan sesiones', async () => {
    const d = await docente();
    const g = await grupo(PRIMERA, 'virtual'); await asignar(g, d.documento);
    await operar(() => lote(g, ['LUNES']));
    await concertar(d.id, 'REVISADA', (await foto(g)).franjas.map((f: any) => f.id_franja));
    auditorias = [];
    expect((await rechazado(g, () => lote(g, ['MARTES']))).code).toBe('EN_CONCERTACION');
  });

  caso('QA-03: sin docente, o en un grupo presencial, la sesión nace PROGRAMADO y sin docente, como siempre', async () => {
    const v = await grupo(PRIMERA, 'virtual');
    await operar(() => lote(v, ['LUNES']));
    const d = await docente();
    const p = await grupo(PRIMERA); await franja(p); await asignar(p, d.documento);
    await operar(() => lote(p, ['MARTES']));
    expect((await foto(v)).franjas).toEqual([expect.objectContaining({ estado: 'PROGRAMADO', id_docente: null })]);
    expect((await foto(p)).franjas.filter((f: any) => f.dia_semana === 'MARTES')).toEqual([expect.objectContaining({ estado: 'PROGRAMADO', id_docente: null })]);
  });
});
