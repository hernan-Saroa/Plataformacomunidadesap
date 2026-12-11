/**
 * EFDS-2515 — Prueba de carga de la asignación con PostgreSQL REAL y un pool de 10 conexiones.
 *
 * No es parte de la suite normal (no termina en `.spec.ts`): CONFIRMA datos, así que exige una base
 * aislada cuyo nombre empiece por `pa_concurrencia_`. Para correrla:
 *
 *   createdb -T esap_db pa_concurrencia_2515
 *   DB_NAME=pa_concurrencia_2515 npx jest --rootDir=. --testRegex 'concurrencia-2515\.prueba\.ts$' --runInBand
 *
 * El contrato PROG↔PTA se sirve con un HTTP local que tarda 40 ms, como el servicio real.
 */
import { createServer, type Server } from 'http';
import { DataSource } from 'typeorm';

import { AsignacionesService } from '../src/asignaciones/asignaciones.service';
import { ContratoClient } from '../src/asignaciones/contrato-client';
import { DocenciaService } from '../src/docencia/docencia.service';
import { HorarioDocenteService } from '../src/portal-docente/horario-docente.service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, crearPeriodo, darArea, unico } = require('./catalogo-qa.cjs');

const BASE = process.env.DB_NAME ?? '';
if (!BASE.startsWith('pa_concurrencia_')) throw new Error('Esta prueba confirma datos: use una base pa_concurrencia_*.');
jest.setTimeout(120_000);

const S = '"academic-schedule"';
const AW = 'academic_work_plan';
const LIMITE_MS = 15_000;
const DIAS = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
let HORAS = 20;
let falla: string | null = null;

let pta: Server;
let ds: DataSource;
let idPeriodo = '';
let asig: any;
let area = '';
let numero = 0;
let cedula = 9930000000 + Math.floor(Math.random() * 60000) * 100;
const resultados: any[] = [];
let picoUso = 0;
let picoEspera = 0;

const poolDe = (d: DataSource) => (d.driver as any).master;

async function abrir() {
  ds = new DataSource({ type: 'postgres', host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? 55432),
    username: process.env.DB_USER ?? 'postgres', password: process.env.DB_PASS ?? 'postgres', database: BASE, synchronize: false });
  await ds.initialize();
}
/** Si quedó bloqueado, se cortan los sockets: es la única forma de soltar el pool. */
async function cerrar() {
  const limpio = await Promise.race([ds.destroy().then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
  if (!limpio) for (const c of poolDe(ds)._clients) { try { c.connection.stream.destroy(); } catch { /* ya cerrado */ } }
}
const servicios = () => {
  const contrato = new ContratoClient();
  const docencia = new DocenciaService(ds, contrato);
  return { asignaciones: new AsignacionesService(ds, contrato, docencia), docencia, horario: new HorarioDocenteService(ds, docencia) };
};

async function docente(): Promise<{ id: string; documento: string }> {
  const documento = String(++cedula);
  const id = (await ds.query(
    `INSERT INTO auth.personas (id_tercero, num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero)
     VALUES ($1::bigint, $1::text, 'CC', $2, $2, 'N') RETURNING id_person::text AS id`, [documento, `Docente QA 2515 ${documento}`]))[0].id;
  await ds.query(`INSERT INTO ${AW}."Docente" ("personaId","territorialId","tipoVinculacion",dedicacion,"updatedAt","horasAsignables","situacionCategoria")
                  VALUES ($1,'DT-009','Cátedra','Cátedra',NOW(),0,'Servicio activo')`, [id]);
  await ds.query(`INSERT INTO ${AW}.docente_nucleo (id_persona,id_area,origen,texto_origen) VALUES ($1,$2::bigint,'rund','QA')`, [id, area]);
  return { id, documento };
}
/** Grupo con una franja por día pedido; cada grupo usa su propia hora para que no haya cruces. */
async function grupo(franjas = 1, modalidad = 'presencial'): Promise<{ id: string; franjas: string[] }> {
  const n = ++numero;
  const id = (await ds.query(
    `INSERT INTO ${S}.grupo (id_asignatura,id_periodo_academico,tipo_oferta,numero_grupo,estado,fecha_inicio,fecha_fin,modalidad)
     VALUES ($1,$2,'periodo_regular',$3,'PROGRAMADO','2097-02-04','2097-05-31',$4) RETURNING id_grupo::text AS id`,
    [asig.idAsignatura, idPeriodo, n, modalidad]))[0].id;
  const ids: string[] = [];
  if (modalidad === 'presencial') for (let i = 0; i < franjas; i++) {
    const ini = 360 + (n % 90) * 10; // 06:00 + 10 min por grupo, sesiones de 10 min
    const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    ids.push((await ds.query(
      `INSERT INTO ${S}.franja_horaria (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,estado)
       VALUES ($1,$2,$3::time,$4::time,'mediada_tecnologia','PROGRAMADO') RETURNING id_franja::text AS id`,
      [id, DIAS[i], hhmm(ini), hhmm(ini + 10)]))[0].id);
  }
  return { id, franjas: ids };
}
const varios = async <T>(n: number, fn: () => Promise<T>): Promise<T[]> => { const r: T[] = []; for (let i = 0; i < n; i++) r.push(await fn()); return r; };

/** Lanza las operaciones a la vez, con consultas ordinarias cada 25 ms, y mide todo. */
async function correr(nombre: string, ops: Array<() => Promise<any>>) {
  const pool = poolDe(ds);
  picoUso = 0; picoEspera = 0;
  const muestreo = setInterval(() => {
    picoUso = Math.max(picoUso, pool.totalCount - pool.idleCount); picoEspera = Math.max(picoEspera, pool.waitingCount);
  }, 2);
  const lecturas: number[] = [];
  let pendientes = 0;
  const lector = setInterval(() => {
    const t = Date.now(); pendientes++;
    ds.query(`SELECT count(*) FROM ${S}.franja_horaria`).then(() => { lecturas.push(Date.now() - t); pendientes--; }, () => { pendientes--; });
  }, 25);
  const t0 = Date.now();
  const todas = Promise.allSettled(ops.map((f) => f()));
  const fin: any = await Promise.race([todas, new Promise((r) => setTimeout(() => r('BLOQUEADO'), LIMITE_MS))]);
  const ms = Date.now() - t0;
  clearInterval(lector);
  if (fin !== 'BLOQUEADO') while (pendientes) await new Promise((r) => setTimeout(r, 5));
  clearInterval(muestreo);
  const bloqueado = fin === 'BLOQUEADO';
  const lista: any[] = bloqueado ? [] : fin;
  const r = {
    escenario: nombre, n: ops.length, estado: bloqueado ? 'BLOQUEADO' : 'terminó', ms,
    asignadas: lista.filter((x) => x.status === 'fulfilled' && x.value?.asignado !== false).length,
    rechazadas: lista.filter((x) => x.status === 'fulfilled' && x.value?.asignado === false).length,
    errores: lista.filter((x) => x.status === 'rejected').map((x) => x.reason?.message),
    picoConexiones: picoUso, picoEnEspera: picoEspera,
    lecturas: lecturas.length, lecturaMaxMs: lecturas.length ? Math.max(...lecturas) : null, lecturasSinResponder: bloqueado ? pendientes : 0,
    conexionesAlFinal: pool.totalCount - pool.idleCount,
  };
  resultados.push(r);
  if (bloqueado) { await cerrar(); await abrir(); }
  else {
    expect(r.conexionesAlFinal).toBe(0);
    expect((await ds.query(`SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory'
      AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`))[0].n).toBe(0);
  }
  expect(r.estado).toBe('terminó');
  return { ...r, lista };
}
const deDocente = async (id: string) => Number((await ds.query(
  `SELECT count(DISTINCT id_grupo)::int AS n FROM ${S}.franja_horaria WHERE id_docente = $1`, [id]))[0].n);

beforeAll(async () => {
  pta = createServer((req, res) => setTimeout(() => {
    if (falla) { res.statusCode = 503; return res.end('{}'); }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: { horasImpacto: HORAS, factorVinculacion: 1, tipoExcepcion: 'HORAS_FIJAS' } }));
  }, 40));
  await new Promise<void>((r) => pta.listen(0, '127.0.0.1', r));
  process.env.ACADEMIC_WORK_PLAN_SERVICE_URL = `http://127.0.0.1:${(pta.address() as any).port}`;
  await abrir();
  const cli = { query: async (sql: string, p?: any[]) => { const rows = await ds.query(sql, p); return { rows }; } };
  idPeriodo = (await ds.query(`SELECT id::text AS id FROM ${AW}.periodo_academico WHERE codigo='2097-1'`))[0]?.id
    ?? (await crearPeriodo(cli, { anio: 2097, semestre: 1 })).idPeriodo;
  asig = await crearAsignatura(cli);
  area = (await darArea(cli, { idNucleo: asig.idNucleo })).idArea;
  void unico;
});
afterAll(async () => {
  console.log(`RESULTADOS ${JSON.stringify(resultados, null, 1)}`);
  await cerrar();
  await new Promise((r) => pta.close(r));
});
beforeEach(() => { HORAS = 20; falla = null; });

describe('EFDS-2515 :: el pool no se agota al asignar', () => {
  for (const n of [1, 9, 10, 20, 50]) {
    it(`${n} asignaciones simultáneas a docentes DIFERENTES`, async () => {
      const s = servicios().asignaciones;
      const ds_ = await varios(n, docente); const gs = await varios(n, () => grupo());
      const r = await correr(`${n} a docentes diferentes`, gs.map((g, i) => () => s.asignar({ idGrupo: g.id, documento: ds_[i].documento })));
      expect(r.asignadas).toBe(n);
    });
  }
  for (const n of [10, 50]) {
    it(`${n} simultáneas al MISMO docente: solo entra lo que cabe en el tope (304 h / 20 h = 15)`, async () => {
      const s = servicios().asignaciones;
      const d = await docente(); const gs = await varios(n, () => grupo());
      const r = await correr(`${n} al mismo docente`, gs.map((g) => () => s.asignar({ idGrupo: g.id, documento: d.documento })));
      expect(r.errores).toEqual([]);
      expect(r.asignadas).toBe(Math.min(n, 15));
      expect(await deDocente(d.id)).toBe(Math.min(n, 15));
    });
  }
  it('dos que por separado caben y juntas se pasan (200 + 200 > 304): entra una', async () => {
    HORAS = 200;
    const s = servicios().asignaciones; const d = await docente(); const gs = await varios(2, () => grupo());
    const r = await correr('2 que juntas exceden el tope', gs.map((g) => () => s.asignar({ idGrupo: g.id, documento: d.documento })));
    expect([r.asignadas, r.rechazadas]).toEqual([1, 1]);
    expect(await deDocente(d.id)).toBe(1);
  });
  it('20 asignaciones MÚLTIPLES con docentes compartidos, en órdenes opuestos: ni bloqueo ni deadlock', async () => {
    const s = servicios().asignaciones;
    const [a, b] = await varios(2, docente); const gs = await varios(20, () => grupo(2));
    const r = await correr('20 múltiples, docentes compartidos', gs.map((g, i) => () => s.asignarMultiple({
      idGrupo: g.id, asignaciones: i % 2
        ? [{ documento: a.documento, franjas: [g.franjas[0]] }, { documento: b.documento, franjas: [g.franjas[1]] }]
        : [{ documento: b.documento, franjas: [g.franjas[1]] }, { documento: a.documento, franjas: [g.franjas[0]] }] })));
    expect(r.errores).toEqual([]);
    const na = await deDocente(a.id); const nb = await deDocente(b.id);
    expect([na, nb]).toEqual([r.asignadas, r.asignadas]); // atómica: las dos franjas o ninguna
  });
  it('fallo intermedio: se revierte todo y se libera la conexión', async () => {
    const s = servicios().asignaciones;
    const d = await docente(); const gs = await varios(12, () => grupo(2));
    await ds.query(`CREATE OR REPLACE FUNCTION ${S}.qa_falla() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fallo QA'; END $$`);
    await ds.query(`CREATE TRIGGER qa_falla BEFORE INSERT ON ${S}.asignacion_docente FOR EACH ROW EXECUTE FUNCTION ${S}.qa_falla()`);
    try {
      const r = await correr('12 con fallo al escribir', gs.map((g) => () => s.asignar({ idGrupo: g.id, documento: d.documento })));
      expect(r.errores).toHaveLength(12);
      expect(await deDocente(d.id)).toBe(0);
      expect((await ds.query(`SELECT count(*)::int AS n FROM ${S}.franja_horaria WHERE id_grupo = ANY($1::uuid[]) AND estado <> 'PROGRAMADO'`, [gs.map((g) => g.id)]))[0].n).toBe(0);
    } finally { await ds.query(`DROP TRIGGER qa_falla ON ${S}.asignacion_docente`); }
  });
  it('el PTA caído (503): todas fallan cerrado y el servicio sigue', async () => {
    falla = 'pta';
    const s = servicios().asignaciones; const d = await docente(); const gs = await varios(12, () => grupo());
    const r = await correr('12 con el PTA caído', gs.map((g) => () => s.asignar({ idGrupo: g.id, documento: d.documento })));
    expect(r.errores).toHaveLength(12);
    expect(await deDocente(d.id)).toBe(0);
  });
  it('20 docentes definen a la vez el horario de su grupo virtual', async () => {
    const { asignaciones, horario } = servicios();
    const ds_ = await varios(20, docente); const gs = await varios(20, () => grupo(0, 'virtual'));
    for (let i = 0; i < 20; i++) await asignaciones.asignar({ idGrupo: gs[i].id, documento: ds_[i].documento });
    const r = await correr('20 horarios virtuales', gs.map((g, i) => () => horario.crearFranja(ds_[i].id, g.id, { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' } as any, null)));
    expect(r.errores).toEqual([]);
  });
});
