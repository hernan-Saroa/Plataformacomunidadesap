import { Client } from 'pg';

import { AcumuladoService } from './acumulado.service.js';
import { AsignacionesService, impedimentosDelCambio } from './asignaciones.service.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import { VistaService } from '../vista/vista.service.js';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, crearPeriodo, darArea, unico } = require('../../test/catalogo-qa.cjs');

/**
 * QA-13 y QA-16 :: qué registro del RUND vale para programar (`perfil-rund.ts`), sobre la base real
 * y en una transacción que se revierte. El grupo es de 2093-1 (ciclo 02-feb a 24-may).
 * En cada docente, el registro que NO vale es siempre el modificado más recientemente: era el que ganaba.
 */
const conexion = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 55432),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASS || process.env.DB_PASSWORD || 'esap_secure_password_2024',
  database: process.env.DB_NAME || 'esap_db',
};
const AW = 'academic_work_plan';
const S = 'academic-schedule';

interface Registro { periodo: string | null; horas?: number; hasta?: string | null; estado?: string; eliminado?: boolean; editado?: string }

describe('QA-13 / QA-16 :: registro del RUND que vale para programar (agregado real)', () => {
  let client: Client | null = null;
  let hayBase = false;
  const doc: Record<string, string> = {};
  const id: Record<string, string> = {};
  const ds: any = {
    query: (sql: string, p?: any[]) => client!.query(sql, p).then((r) => r.rows),
    transaction: (fn: (m: any) => Promise<any>) => fn(ds),
  };
  const contrato: any = { calcularImpacto: async () => ({ horasImpacto: 64, factorVinculacion: 1 }) };
  const svc = () => new AsignacionesService(ds, contrato, new DocenciaService(ds, contrato));

  const DOCENTES: Record<string, Registro[]> = {
    dosPeriodos: [
      { periodo: '2093-1', horas: 721, hasta: '2093-12-16', editado: '2093-01-01' },
      { periodo: '2092-2', horas: 800, hasta: '2092-12-17', editado: '2093-01-20' }],
    vencido: [
      { periodo: '2093-1', hasta: '2093-03-01', editado: '2093-01-01' },
      { periodo: '2092-2', hasta: null, editado: '2093-01-20' }],
    eliminadoDeTodo: [
      { periodo: '2093-1', eliminado: true, editado: '2093-01-01' },
      { periodo: '2092-2', eliminado: true, editado: '2093-01-20' }],
    eliminadoDelPeriodo: [
      { periodo: '2093-1', eliminado: true, editado: '2093-01-01' },
      { periodo: '2092-2', editado: '2093-01-20' }],
    eliminadoDeOtro: [
      { periodo: '2093-1', horas: 700, editado: '2093-01-01' },
      { periodo: '2092-2', eliminado: true, editado: '2093-01-20' }],
    // Eliminado y vuelto a cargar en el mismo periodo: dos filas, vale la viva.
    recargado: [
      { periodo: '2093-1', horas: 600, editado: '2093-01-01' },
      { periodo: '2093-1', eliminado: true, editado: '2093-01-20' }],
    inactivo: [
      { periodo: '2093-1', estado: 'Inactivo', editado: '2093-01-01' },
      { periodo: '2092-2', editado: '2093-01-20' }],
    respaldo: [
      { periodo: '2092-2', horas: 650, editado: '2093-01-01' },
      { periodo: '2094-1', horas: 500, editado: '2093-01-02' },
      { periodo: '2091-1', horas: 400, editado: '2093-01-20' }],
    respaldoVencido: [{ periodo: '2092-2', hasta: '2092-12-17', editado: '2093-01-01' }],
    sinPeriodo: [{ periodo: null, editado: '2093-01-01' }],
    sinRund: [],
  };

  beforeAll(async () => {
    client = new Client(conexion);
    try { await client.connect(); } catch (e) { client = null; console.warn('  (sin base: omitido)', (e as Error).message); return; }
    await client.query('BEGIN');
    // Las bases locales viejas conservan el índice de un solo registro por persona (se revierte con la prueba).
    await client.query(`DROP INDEX IF EXISTS ${AW}."Docente_personaId_key"`);
    const q = async (sql: string, p: any[] = []) => (await client!.query(sql, p)).rows;
    id.periodo = (await crearPeriodo(client, { anio: 2093, semestre: 1 })).idPeriodo;
    id.previo = (await crearPeriodo(client, { anio: 2092, semestre: 2 })).idPeriodo;
    const a = await crearAsignatura(client, { horasClase: 64 });
    const grupo = async (idPeriodo: string, num: number, desde: string, hasta: string, dia: string) => {
      const g = (await q(`INSERT INTO "${S}".grupo (id_asignatura, id_periodo_academico, tipo_oferta, numero_grupo, estado, fecha_inicio, fecha_fin, modalidad)
        VALUES ($1, $2, 'periodo_regular', $3, 'PROGRAMADO', $4, $5, 'presencial') RETURNING id_grupo::text AS id`, [a.idAsignatura, idPeriodo, num, desde, hasta]))[0].id;
      await q(`INSERT INTO "${S}".franja_horaria (id_grupo, dia_semana, hora_inicio, hora_fin, tipo_sesion) VALUES ($1, $2, '08:00', '10:00', 'presencial')`, [g, dia]);
      return g;
    };
    id.grupo = await grupo(id.periodo, 1, '2093-02-02', '2093-05-24', 'LUNES');
    id.grupoPrevio = await grupo(id.previo, 1, '2092-08-04', '2092-11-22', 'MARTES');
    id.grupoHistorico = await grupo(id.periodo, 2, '2093-02-02', '2093-05-24', 'VIERNES');
    let n = 0;
    for (const [clave, registros] of Object.entries(DOCENTES)) {
      doc[clave] = `99000007${String(++n).padStart(2, '0')}`;
      id[clave] = (await q(`INSERT INTO auth.personas (num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero)
        VALUES ($1, 'CC', $2, $2, 'N') RETURNING id_person::text AS id`, [doc[clave], `Docente RUND QA ${clave} ${unico()}`]))[0].id;
      for (const r of registros) {
        await q(`INSERT INTO ${AW}."Docente" ("personaId", "territorialId", "tipoVinculacion", dedicacion, "updatedAt", "horasAsignables",
                   "situacionCategoria", "periodoCarga", "fechaFinVinculacion", estado, "eliminadoRund")
                 VALUES ($1, 'QA', 'Carrera', 'TC', $2, $3, 'Servicio activo', $4, $5, $6, $7)`,
        [id[clave], r.editado, r.horas ?? 800, r.periodo, r.hasta ?? null, r.estado ?? 'ACTIVO', r.eliminado ?? false]);
      }
    }
    await darArea(client, { idNucleo: a.idNucleo, idPersonas: Object.keys(DOCENTES).map((k) => id[k]) });
    hayBase = true;
  });
  afterAll(async () => {
    if (client) { await client.query('ROLLBACK').catch(() => {}); await client.end().catch(() => {}); }
  });

  /** Cada caso deshace lo suyo: ninguno depende del orden. */
  const caso = (nombre: string, fn: () => Promise<void>) => it(nombre, async () => {
    if (!hayBase || !client) { console.warn('  (sin base: omitido)'); return; }
    await client.query('SAVEPOINT caso');
    try { await fn(); } finally { await client.query('ROLLBACK TO SAVEPOINT caso'); }
  });
  const candidato = async (clave: string, grupo = id.grupo) =>
    (await svc().candidatos(grupo, undefined, null)).candidatos.find((c) => c.documento === doc[clave]);
  const asignadosA = async (clave: string) => (await client!.query(
    `SELECT count(*)::int AS n FROM "${S}".asignacion_docente WHERE id_docente = $1`, [id[clave]])).rows[0].n;

  caso('canario: el fixture tiene docentes con registro en varios periodos y el del área los trae a todos', async () => {
    const r = await client!.query(`SELECT count(*)::int AS n FROM ${AW}."Docente" WHERE "personaId" = ANY($1::uuid[])`, [Object.keys(DOCENTES).map((k) => id[k])]);
    expect(r.rows[0].n).toBe(19);
  });

  caso('QA-16: con registros en dos periodos manda el del periodo del grupo, no el último editado', async () => {
    expect(await candidato('dosPeriodos')).toMatchObject({ asignable: true, tope: 721, motivos: [], avisos: [] });
    expect((await svc().asignar({ idGrupo: id.grupo, documento: doc.dosPeriodos })).asignado).toBe(true);
  });

  caso('QA-16: y en un grupo del periodo anterior, el mismo docente se evalúa con los datos de ese periodo', async () => {
    expect(await candidato('dosPeriodos', id.grupoPrevio)).toMatchObject({ asignable: true, tope: 800 });
  });

  caso('QA-16: vinculación vencida en el periodo que se programa: bloqueado aunque otro registro sea indefinido', async () => {
    const c = await candidato('vencido');
    expect(c).toMatchObject({ asignable: false });
    expect(c!.motivos.map((m) => m.regla)).toEqual(['RN-10']);
    expect((await svc().asignar({ idGrupo: id.grupo, documento: doc.vencido })).asignado).toBe(false);
  });

  for (const clave of ['eliminadoDeTodo', 'eliminadoDelPeriodo']) {
    caso(`QA-13: ${clave} no es candidato y el servidor rechaza la asignación`, async () => {
      expect(await candidato(clave)).toBeUndefined();
      const r = await svc().asignar({ idGrupo: id.grupo, documento: doc[clave] });
      expect(r.asignado).toBe(false);
      expect(r.motivos![0]).toMatchObject({ regla: 'RUND', mensaje: expect.stringMatching(/eliminado del RUND/) });
      const franja = (await client!.query(`SELECT id_franja::text AS id FROM "${S}".franja_horaria WHERE id_grupo = $1`, [id.grupo])).rows[0].id;
      expect((await svc().asignarMultiple({ idGrupo: id.grupo, asignaciones: [{ documento: doc[clave], franjas: [franja] }] })).asignado).toBe(false);
      expect(await svc().consultarDocente(doc[clave], id.grupo)).toMatchObject({ asignableAlGrupo: false, situacion: { asignable: false } });
      expect(await asignadosA(clave)).toBe(0);
    });
  }

  caso('QA-13: eliminado solo de OTRO periodo sigue siendo un docente legítimo', async () => {
    expect(await candidato('eliminadoDeOtro')).toMatchObject({ asignable: true, tope: 700 });
  });

  caso('QA-13: eliminado y vuelto a cargar en el RUND: es candidato con su registro vigente', async () => {
    expect(await candidato('recargado')).toMatchObject({ asignable: true, tope: 600 });
    expect((await svc().asignar({ idGrupo: id.grupo, documento: doc.recargado })).asignado).toBe(true);
  });

  caso('QA-13: eliminado del periodo nuevo, sigue siendo candidato en el anterior, donde está vigente', async () => {
    expect(await candidato('eliminadoDelPeriodo', id.grupoPrevio)).toMatchObject({ asignable: true });
  });

  caso('inactivo en el registro del periodo: aparece bloqueado con el motivo', async () => {
    const c = await candidato('inactivo');
    expect(c).toMatchObject({ asignable: false });
    expect(c!.motivos[0].mensaje).toMatch(/inactivo en el RUND para 2093-1/);
  });

  caso('respaldo: sin RUND del periodo se planea con el anterior más reciente, y se avisa', async () => {
    const c = await candidato('respaldo');
    expect(c).toMatchObject({ asignable: true, tope: 650 });
    expect(c!.avisos).toEqual(['Sin registro en el RUND para 2093-1: se usan los datos de 2092-2.']);
    const r = await svc().asignar({ idGrupo: id.grupo, documento: doc.respaldo });
    expect(r).toMatchObject({ asignado: true, avisos: c!.avisos });
  });

  caso('respaldo: la vinculación del otro periodo no se inventa, si venció bloquea', async () => {
    expect((await candidato('respaldoVencido'))!.motivos.map((m) => m.regla)).toEqual(['RN-10']);
  });

  caso('respaldo: un registro sin periodo de carga también sirve', async () => {
    const c = await candidato('sinPeriodo');
    expect(c!.asignable).toBe(true);
    expect(c!.avisos[0]).toMatch(/se usa su registro sin periodo/);
  });

  caso('sin ningún registro en el RUND: no es candidato ni se puede asignar', async () => {
    expect(await candidato('sinRund')).toBeUndefined();
    await expect(svc().asignar({ idGrupo: id.grupo, documento: doc.sinRund })).rejects.toThrow(/No existe un docente/);
  });

  caso('historial: lo asignado antes de la eliminación se conserva y se sigue viendo con su nombre', async () => {
    expect((await svc().asignar({ idGrupo: id.grupoHistorico, documento: doc.dosPeriodos })).asignado).toBe(true);
    await client!.query(`UPDATE ${AW}."Docente" SET "eliminadoRund" = true, "updatedAt" = NOW() WHERE "personaId" = $1`, [id.dosPeriodos]);
    expect(await asignadosA('dosPeriodos')).toBe(1);
    const vista = new VistaService(ds, new DocenciaService(ds, contrato));
    const docente = await vista.docentePor({ documento: doc.dosPeriodos }, id.periodo);
    expect(docente).toMatchObject({ documento: doc.dosPeriodos, horasAsignables: 721 });
    expect(JSON.stringify(await vista.calendario(docente, id.periodo, 'todos', null))).toContain('VIERNES');
    // Mover las fechas del grupo sí lo vuelve a evaluar: hay que cambiar de docente.
    const antes = await svc().evaluarDocentesDelGrupo(id.grupoHistorico, null);
    expect(impedimentosDelCambio(antes, antes)[0].motivos[0].mensaje).toMatch(/eliminado del RUND/);
  });

  caso('consumo: cada periodo se compara con el tope de su propio registro', async () => {
    await svc().asignar({ idGrupo: id.grupo, documento: doc.dosPeriodos });
    await svc().asignar({ idGrupo: id.grupoPrevio, documento: doc.dosPeriodos });
    const r = await new AcumuladoService(ds, new DocenciaService(ds, contrato)).consumo(doc.dosPeriodos, null);
    expect(r.porPeriodo.map((p) => [p.periodo, p.tope])).toEqual([['2092-2', 800], ['2093-1', 721]]);
  });
});
