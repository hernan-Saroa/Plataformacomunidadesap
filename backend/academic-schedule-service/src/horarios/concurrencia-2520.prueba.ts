/**
 * EFDS-2520 — Doble reserva de aula con operaciones simultáneas, con PostgreSQL REAL y pool de 10.
 *
 * No es parte de la suite normal (no termina en `.spec.ts`): CONFIRMA datos, así que exige una base
 * aislada cuyo nombre empiece por `pa_concurrencia_`. Para correrla:
 *
 *   createdb -T esap_db pa_concurrencia_2520
 *   DB_NAME=pa_concurrencia_2520 npx jest -c test/concurrencia.jest.cjs --runInBand
 *
 * Cada escenario usa aulas propias (`QA-2520-*`), así no depende de lo que ya haya en la base.
 */
import { createServer, type Server } from 'http';
import { DataSource } from 'typeorm';

import { ContratoClient } from '../asignaciones/contrato-client';
import { enTransaccion, paso, serviciosEnTransaccion } from '../carga-programacion/transaccion';
import { GrupoEntity } from '../grupos/grupo.entity';
import { FranjaHorariaEntity } from './franja-horaria.entity';
import { HorariosService } from './horarios.service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, crearPeriodo } = require('../../test/catalogo-qa.cjs');

const BASE = process.env.DB_NAME ?? '';
if (!BASE.startsWith('pa_concurrencia_')) throw new Error('Esta prueba confirma datos: use una base pa_concurrencia_*.');
jest.setTimeout(120_000);

const S = '"academic-schedule"';
const AW = 'academic_work_plan';
const LIMITE_MS = 20_000;

let auditoria: Server;
let ds: DataSource;
let svc: HorariosService;
let periodo = { a: '', b: '', lejano: '' };
let asig: { pregrado: any; maestria: any };
let numero = 0;
let aulas = 0;
const resultados: any[] = [];

const poolDe = (d: DataSource) => (d.driver as any).master;
const aula = () => `QA-2520-${Date.now().toString(36)}-${++aulas}`;

async function abrir() {
  ds = new DataSource({ type: 'postgres', host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? 55432),
    username: process.env.DB_USER ?? 'postgres', password: process.env.DB_PASS ?? 'postgres', database: BASE, synchronize: false,
    entities: [FranjaHorariaEntity, GrupoEntity] });
  await ds.initialize();
  svc = new HorariosService(ds.getRepository(FranjaHorariaEntity), ds.getRepository(GrupoEntity));
}
async function cerrar() {
  const limpio = await Promise.race([ds.destroy().then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
  if (!limpio) for (const c of poolDe(ds)._clients) { try { c.connection.stream.destroy(); } catch { /* ya cerrado */ } }
}

/** Grupo presencial sin oferta CETAP (no se exige el CETAP del aula), con su ciclo de clases. */
async function grupo(op: { idPeriodo?: string; inicio?: string; fin?: string; nivel?: 'pregrado' | 'maestria' } = {}): Promise<string> {
  const a = asig[op.nivel ?? 'pregrado'];
  return (await ds.query(
    `INSERT INTO ${S}.grupo (id_asignatura,id_periodo_academico,tipo_oferta,numero_grupo,estado,fecha_inicio,fecha_fin,modalidad)
     VALUES ($1,$2,'periodo_regular',$3,'PROGRAMADO',$4::date,$5::date,'presencial') RETURNING id_grupo::text AS id`,
    [a.idAsignatura, op.idPeriodo ?? periodo.a, ++numero, op.inicio ?? '2096-02-04', op.fin ?? '2096-05-31']))[0].id;
}
const varios = async <T>(n: number, fn: () => Promise<T>): Promise<T[]> => { const r: T[] = []; for (let i = 0; i < n; i++) r.push(await fn()); return r; };
/** Franja creada directamente (sin pasar por la validación), para los escenarios de modificación. */
async function franja(idGrupo: string, dia: string, ini: string, fin: string, aulaCodigo: string | null): Promise<string> {
  return (await ds.query(
    `INSERT INTO ${S}.franja_horaria (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,aula_codigo,estado)
     VALUES ($1,$2,$3::time,$4::time,'presencial',$5,'PROGRAMADO') RETURNING id_franja::text AS id`, [idGrupo, dia, ini, fin, aulaCodigo]))[0].id;
}

/** Pares de franjas de la MISMA aula que chocan (día + horas + ciclo): lo que nunca debe quedar guardado. */
async function doblesReservas(aulaCodigo: string): Promise<number> {
  return Number((await ds.query(
    `SELECT count(*)::int AS n
       FROM ${S}.franja_horaria x JOIN ${S}.grupo gx ON gx.id_grupo = x.id_grupo,
            ${S}.franja_horaria y JOIN ${S}.grupo gy ON gy.id_grupo = y.id_grupo
      WHERE x.aula_codigo = $1 AND y.aula_codigo = $1 AND x.id_franja < y.id_franja
        AND x.dia_semana = y.dia_semana AND x.hora_inicio < y.hora_fin AND y.hora_inicio < x.hora_fin
        AND gx.fecha_inicio <= gy.fecha_fin AND gy.fecha_inicio <= gx.fecha_fin`, [aulaCodigo]))[0].n);
}
const enAula = async (aulaCodigo: string) => Number((await ds.query(
  `SELECT count(*)::int AS n FROM ${S}.franja_horaria WHERE aula_codigo = $1`, [aulaCodigo]))[0].n);

/** Lanza las operaciones a la vez y mide conexiones, espera, bloqueos sueltos y lecturas ordinarias. */
async function correr(nombre: string, ops: Array<() => Promise<any>>) {
  const pool = poolDe(ds);
  let picoUso = 0; let picoEspera = 0;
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
  const motivos: Record<string, number> = {};
  for (const x of lista) if (x.status === 'rejected') {
    const m = String(x.reason?.response?.code ?? x.reason?.response?.message ?? x.reason?.message).slice(0, 60);
    motivos[m] = (motivos[m] ?? 0) + 1;
  }
  const r = {
    escenario: nombre, n: ops.length, estado: bloqueado ? 'BLOQUEADO' : 'terminó', ms,
    exitosas: lista.filter((x) => x.status === 'fulfilled').length, rechazos: motivos,
    picoConexiones: picoUso, picoEnEspera: picoEspera, poolMax: pool.options.max,
    lecturas: lecturas.length, lecturaMaxMs: lecturas.length ? Math.max(...lecturas) : null,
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
  expect(r.poolMax).toBe(10);
  return r;
}
const sesion = (idGrupo: string, aulaCodigo: string, ini = '08:00', fin = '10:00', dia = 'LUNES') =>
  () => svc.crearSesion({ idGrupo, diaSemana: dia as any, horaInicio: ini, horaFin: fin, tipoSesion: 'presencial', aulaCodigo });

beforeAll(async () => {
  auditoria = createServer((_req, res) => { res.statusCode = 201; res.end('{}'); });
  await new Promise<void>((r) => auditoria.listen(0, '127.0.0.1', r));
  process.env.AUDIT_SERVICE_URL = `http://127.0.0.1:${(auditoria.address() as any).port}`;
  await abrir();
  const cli = { query: async (sql: string, p?: any[]) => ({ rows: await ds.query(sql, p) }) };
  const per = async (codigo: string, anio: number, semestre: number, inicio: string, fin: string) =>
    (await ds.query(`SELECT id::text AS id FROM ${AW}.periodo_academico WHERE codigo = $1`, [codigo]))[0]?.id
      ?? (await crearPeriodo(cli, { codigo, anio, semestre, inicio, fin })).idPeriodo;
  periodo = {
    a: await per('2096-1', 2096, 1, '2096-02-01', '2096-06-15'),
    // Interperiodo (personalizado): mismo año, sin semestre, con fechas que se solapan con 2096-1.
    b: (await ds.query(`SELECT id::text AS id FROM ${AW}.periodo_academico WHERE codigo = '2096-INT'`))[0]?.id
      ?? (await ds.query(`INSERT INTO ${AW}.periodo_academico (codigo, anio, semestre, tipo, nombre, fecha_inicio, fecha_fin, estado)
           VALUES ('2096-INT', 2096, NULL, 'personalizado', 'Interperiodo QA 2520', '2096-03-01', '2096-06-30', 'planeacion')
           RETURNING id::text AS id`))[0].id,
    lejano: await per('2096-2', 2096, 2, '2096-08-01', '2096-12-15'),
  };
  asig = { pregrado: await crearAsignatura(cli), maestria: await crearAsignatura(cli, { tipo: 'maestria' }) };
});
afterAll(async () => {
  console.log(`RESULTADOS ${JSON.stringify(resultados, null, 1)}`);
  await cerrar();
  await new Promise((r) => auditoria.close(r));
});

describe('EFDS-2520 :: un aula no queda reservada dos veces', () => {
  for (const n of [10, 20, 50]) {
    it(`${n} creaciones simultáneas incompatibles (misma aula, día y hora): se guarda UNA`, async () => {
      const au = aula(); const gs = await varios(n, () => grupo());
      const r = await correr(`${n} sesiones incompatibles`, gs.map((g) => sesion(g, au)));
      expect(r.exitosas).toBe(1);
      expect(await enAula(au)).toBe(1);
      expect(await doblesReservas(au)).toBe(0);
    });
  }
  for (const n of [10, 20, 50]) {
    it(`${n} lotes simultáneos incompatibles: entra UN lote completo`, async () => {
      const au = aula(); const gs = await varios(n, () => grupo());
      // Órdenes de días distintos: sin orden determinista de los bloqueos esto se traba.
      const r = await correr(`${n} lotes incompatibles`, gs.map((g, i) => () => svc.crearLote({
        idGrupo: g, dias: (i % 2 ? ['LUNES', 'MIERCOLES', 'VIERNES'] : ['VIERNES', 'LUNES', 'MIERCOLES']) as any,
        horaInicio: '14:00', horaFin: '16:00', tipoSesion: 'presencial', aulaCodigo: au })));
      expect(r.exitosas).toBe(1);
      expect(await enAula(au)).toBe(3); // el lote es todo o nada
      expect(await doblesReservas(au)).toBe(0);
    });
  }
  for (const n of [10, 20]) {
    it(`${n} modificaciones simultáneas hacia la misma aula y hora: queda UNA`, async () => {
      const destino = aula(); const gs = await varios(n, () => grupo());
      const fs: string[] = []; for (const g of gs) fs.push(await franja(g, 'MARTES', '06:00', '07:00', aula()));
      const r = await correr(`${n} modificaciones incompatibles`, fs.map((f) => () => svc.actualizarSesion(f,
        { diaSemana: 'JUEVES' as any, horaInicio: '18:00', horaFin: '20:00', aulaCodigo: destino })));
      expect(r.exitosas).toBe(1);
      expect(await enAula(destino)).toBe(1);
    });
  }
  it('modificaciones y creaciones mezcladas hacia el mismo tramo: queda UNA', async () => {
    const destino = aula(); const gs = await varios(20, () => grupo());
    const ops: Array<() => Promise<unknown>> = [];
    for (let i = 0; i < 20; i++) {
      if (i % 2) ops.push(sesion(gs[i], destino, '10:00', '12:00', 'SABADO'));
      else { const f = await franja(gs[i], 'MARTES', '06:00', '07:00', null); ops.push(() => svc.actualizarSesion(f, { diaSemana: 'SABADO' as any, horaInicio: '11:00', horaFin: '13:00', aulaCodigo: destino })); }
    }
    const r = await correr('10 modificaciones + 10 creaciones', ops);
    expect(r.exitosas).toBe(1);
    expect(await doblesReservas(destino)).toBe(0);
  });
  for (const n of [10, 20, 50]) {
    it(`${n} creaciones simultáneas en aulas DIFERENTES: entran todas`, async () => {
      const gs = await varios(n, () => grupo());
      const r = await correr(`${n} aulas diferentes`, gs.map((g) => sesion(g, aula())));
      expect(r.exitosas).toBe(n);
    });
  }
  it('horarios adyacentes en la misma aula (tocarse no es cruzarse): entran todos', async () => {
    const au = aula(); const gs = await varios(6, () => grupo());
    const r = await correr('6 adyacentes', gs.map((g, i) => sesion(g, au, `${String(7 + i * 2).padStart(2, '0')}:00`, `${String(9 + i * 2).padStart(2, '0')}:00`)));
    expect(r.exitosas).toBe(6);
    expect(await doblesReservas(au)).toBe(0);
  });
  it('ciclos con fechas que no se solapan (misma aula, día y hora): entran los dos', async () => {
    const au = aula();
    const g1 = await grupo({ inicio: '2096-02-04', fin: '2096-03-31' });
    const g2 = await grupo({ idPeriodo: periodo.lejano, inicio: '2096-08-03', fin: '2096-11-30' });
    const r = await correr('ciclos sin solape', [sesion(g1, au), sesion(g2, au)]);
    expect(r.exitosas).toBe(2);
  });
  it('cruce entre programas, niveles y periodos con fechas solapadas: se guarda UNA', async () => {
    const au = aula();
    const gs = [
      ...await varios(5, () => grupo({ nivel: 'pregrado' })),
      ...await varios(5, () => grupo({ nivel: 'maestria', idPeriodo: periodo.b, inicio: '2096-03-01', fin: '2096-06-20' })),
    ];
    const r = await correr('pregrado 2096-1 contra maestría 2096-INT', gs.map((g) => sesion(g, au)));
    expect(r.exitosas).toBe(1);
    expect(await doblesReservas(au)).toBe(0);
  });
  /**
   * La carga desde Excel y «reutilizar periodo» crean cada sesión con `crearSesion` dentro de SU transacción
   * (un punto de guardado por fila) y la confirman solo si no hubo errores. Se simula igual: varias cargas
   * a la vez, con sesiones interactivas en medio, hacia la misma aula y hora.
   */
  const carga = (filas: Array<{ idGrupo: string; aula: string; espera?: number }>) => () =>
    enTransaccion(ds, async (m) => {
      const svcTx = serviciosEnTransaccion(m, new ContratoClient()).horarios;
      const errores: string[] = [];
      for (const fl of filas) {
        try {
          await paso(m, () => svcTx.crearSesion({ idGrupo: fl.idGrupo, diaSemana: 'MIERCOLES' as any, horaInicio: '16:00', horaFin: '18:00', tipoSesion: 'presencial', aulaCodigo: fl.aula }));
        } catch (e: any) { errores.push(String(e?.response?.message ?? e?.message)); }
        if (fl.espera) await m.query(`SELECT pg_sleep(${fl.espera})`); // el archivo sigue procesándose
      }
      return { errores };
    }, (r) => !r.errores.length).then((r) => { if (r.errores.length) throw new Error(r.errores[0]); return r; });
  it('10 cargas masivas y 10 sesiones interactivas simultáneas hacia la misma aula y hora: queda UNA', async () => {
    const au = aula(); const gs = await varios(20, () => grupo());
    const r = await correr('10 cargas + 10 interactivas', gs.map((g, i) => (i % 2 ? sesion(g, au, '16:00', '18:00', 'MIERCOLES') : carga([{ idGrupo: g, aula: au, espera: 0.05 }]))));
    expect(r.exitosas).toBe(1);
    expect(await enAula(au)).toBe(1);
  });
  it('dos cargas con las mismas dos aulas en órdenes opuestos: no se traban y no reservan dos veces', async () => {
    const a1 = aula(); const a2 = aula(); const gs = await varios(4, () => grupo());
    const r = await correr('2 cargas en órdenes opuestos', [
      carga([{ idGrupo: gs[0], aula: a1, espera: 0.3 }, { idGrupo: gs[1], aula: a2 }]),
      carga([{ idGrupo: gs[2], aula: a2, espera: 0.3 }, { idGrupo: gs[3], aula: a1 }]),
    ]);
    expect(r.exitosas).toBeLessThanOrEqual(1);
    expect(await doblesReservas(a1)).toBe(0);
    expect(await doblesReservas(a2)).toBe(0);
  });

  it('un error al escribir revierte, suelta los bloqueos y la siguiente entra', async () => {
    const au = aula(); const gs = await varios(10, () => grupo());
    await ds.query(`CREATE OR REPLACE FUNCTION ${S}.qa_falla_2520() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.aula_codigo = '${au}' THEN RAISE EXCEPTION 'fallo QA 2520'; END IF; RETURN NEW; END $$`);
    await ds.query(`CREATE TRIGGER qa_falla_2520 BEFORE INSERT OR UPDATE ON ${S}.franja_horaria FOR EACH ROW EXECUTE FUNCTION ${S}.qa_falla_2520()`);
    try {
      const r = await correr('10 con fallo al escribir', gs.map((g) => sesion(g, au)));
      expect(r.exitosas).toBe(0);
      expect(await enAula(au)).toBe(0);
    } finally { await ds.query(`DROP TRIGGER qa_falla_2520 ON ${S}.franja_horaria`); }
    const r2 = await correr('después del fallo', [sesion(gs[0], au)]);
    expect(r2.exitosas).toBe(1);
  });
});
