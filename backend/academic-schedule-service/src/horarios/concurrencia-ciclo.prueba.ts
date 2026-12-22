/**
 * QA-01 — Cambiar las fechas de un grupo a la vez que otra operación, con PostgreSQL REAL y pool de 10.
 *
 * No es parte de la suite normal: CONFIRMA datos, así que exige una base aislada `pa_concurrencia_*`:
 *
 *   createdb -T esap_db pa_concurrencia_ciclo
 *   DB_NAME=pa_concurrencia_ciclo npx jest -c test/concurrencia.jest.cjs --runInBand
 */
import { DataSource } from 'typeorm';

import { AsignacionesService } from '../asignaciones/asignaciones.service';
import { DocenciaService } from '../docencia/docencia.service';
import { GrupoEntity } from '../grupos/grupo.entity';
import { AsignaturaCatalogoEntity } from '../catalogo/entities/asignatura.readonly.entity';
import { GruposService } from '../grupos/grupos.service';
import { FranjaHorariaEntity } from './franja-horaria.entity';
import { HorariosService } from './horarios.service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, crearPeriodo, darArea } = require('../../test/catalogo-qa.cjs');

const BASE = process.env.DB_NAME ?? '';
if (!BASE.startsWith('pa_concurrencia_')) throw new Error('Esta prueba confirma datos: use una base pa_concurrencia_*.');
jest.setTimeout(60_000);

const S = '"academic-schedule"';
const AW = 'academic_work_plan';
const A = { fechaInicio: '2094-02-01', fechaFin: '2094-03-15' };
const B = { fechaInicio: '2094-03-20', fechaFin: '2094-04-30' };
const DESTINO = { fechaInicio: '2094-05-05', fechaFin: '2094-06-10' };

let ds: DataSource;
let horarios: HorariosService;
let asignaciones: AsignacionesService;
let grupos: GruposService;
let periodo = '';
let asig: any;
let numero = 0;
let cedula = 9950000000 + Math.floor(Math.random() * 60000) * 100;

beforeAll(async () => {
  (global as any).fetch = jest.fn(async () => ({ ok: true }));
  ds = new DataSource({ type: 'postgres', host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? 55432),
    username: process.env.DB_USER ?? 'postgres', password: process.env.DB_PASS ?? 'postgres', database: BASE, synchronize: false,
    entities: [FranjaHorariaEntity, GrupoEntity, AsignaturaCatalogoEntity] });
  await ds.initialize();
  const contrato: any = { calcularImpacto: async () => ({ horasImpacto: 32, factorVinculacion: 1 }) };
  asignaciones = new AsignacionesService(ds, contrato, new DocenciaService(ds, contrato));
  horarios = new HorariosService(ds.getRepository(FranjaHorariaEntity), ds.getRepository(GrupoEntity), asignaciones);
  grupos = new GruposService(ds.getRepository(GrupoEntity), ds.getRepository(AsignaturaCatalogoEntity));
  const cliente = { query: async (sql: string, p?: any[]) => ({ rows: await ds.query(sql, p) }) };
  await ds.query(`DELETE FROM ${S}.grupo WHERE id_periodo_academico IN (SELECT id FROM ${AW}.periodo_academico WHERE codigo = '2094-1')`);
  await ds.query(`DELETE FROM ${AW}.periodo_academico WHERE codigo = '2094-1'`);
  periodo = (await crearPeriodo(cliente, { anio: 2094, semestre: 1 })).idPeriodo;
  asig = await crearAsignatura(cliente, { horasClase: 32 });
  asig.idArea = (await darArea(cliente, { idNucleo: asig.idNucleo })).idArea;
});
afterAll(async () => { await ds?.destroy(); });

async function grupo(ciclo: typeof A, aula: string | null) {
  const id = (await ds.query(`INSERT INTO ${S}.grupo (id_asignatura,id_periodo_academico,tipo_oferta,numero_grupo,estado,fecha_inicio,fecha_fin,modalidad)
    VALUES ($1,$2,'periodo_regular',$3,'PROGRAMADO',$4::date,$5::date,'presencial') RETURNING id_grupo::text AS id`, [asig.idAsignatura, periodo, ++numero, ciclo.fechaInicio, ciclo.fechaFin]))[0].id;
  await ds.query(`INSERT INTO ${S}.franja_horaria (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,aula_codigo,estado)
    VALUES ($1,'LUNES','08:00','10:00','presencial',$2,'PROGRAMADO')`, [id, aula]);
  return id as string;
}
async function docente() {
  const documento = String(++cedula);
  const id = (await ds.query(`INSERT INTO auth.personas (num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero)
    VALUES ($1, 'CC', $2, $2, 'N') RETURNING id_person::text AS id`, [documento, `Docente QA ciclo ${documento}`]))[0].id;
  await ds.query(`INSERT INTO ${AW}."Docente" ("personaId","territorialId","tipoVinculacion",dedicacion,"updatedAt","horasAsignables","situacionCategoria")
    VALUES ($1,'DT-009','Carrera','Tiempo completo',NOW(),800,'Servicio activo')`, [id]);
  await ds.query(`INSERT INTO ${AW}.docente_nucleo (id_persona,id_area,origen,texto_origen) VALUES ($1,$2::bigint,'rund','QA')`, [id, asig.idArea]);
  return { id: id as string, documento };
}
/** Pares de franjas que chocan por aula o docente: nunca debe quedar ninguno. */
const cruces = async (ids: string[]) => Number((await ds.query(
  `SELECT COUNT(*)::int AS n FROM ${S}.franja_horaria x JOIN ${S}.grupo gx ON gx.id_grupo = x.id_grupo,
          ${S}.franja_horaria y JOIN ${S}.grupo gy ON gy.id_grupo = y.id_grupo
    WHERE x.id_grupo = ANY($1::uuid[]) AND y.id_grupo = ANY($1::uuid[]) AND x.id_franja < y.id_franja
      AND (x.aula_codigo = y.aula_codigo OR x.id_docente = y.id_docente) AND x.dia_semana = y.dia_semana
      AND x.hora_inicio < y.hora_fin AND y.hora_inicio < x.hora_fin
      AND gx.fecha_inicio <= gy.fecha_fin AND gy.fecha_inicio <= gx.fecha_fin`, [ids]))[0].n);
/** Todas terminan (sin agotar el pool) y se devuelve quién pasó. */
async function aLaVez(ops: Array<() => Promise<any>>) {
  const fin: any = await Promise.race([Promise.allSettled(ops.map((f) => f())), new Promise((r) => setTimeout(() => r('BLOQUEADO'), 20_000))]);
  if (fin === 'BLOQUEADO') throw new Error('Las operaciones se bloquearon entre sí.');
  for (const r of fin) if (r.status === 'rejected') expect([404, 409]).toContain(r.reason?.getStatus?.());
  return fin.map((r: any) => r.status === 'fulfilled' && r.value?.asignado !== false) as boolean[];
}

it('20 grupos con la misma aula se mueven a la vez al mismo ciclo: entra uno', async () => {
  const ids: string[] = [];
  for (let i = 0; i < 20; i++) ids.push(await grupo(i % 2 ? A : B, 'QA-CICLO-CONC'));
  const r = await aLaVez(ids.map((id) => () => horarios.guardarPeriodoDelGrupo(id, DESTINO)));
  expect(r.filter(Boolean)).toHaveLength(1);
  const enDestino = await ds.query(`SELECT id_grupo::text AS id FROM ${S}.grupo WHERE id_grupo = ANY($1::uuid[]) AND fecha_inicio = $2::date`, [ids, DESTINO.fechaInicio]);
  expect(enDestino).toHaveLength(1);
});

it('dos grupos del mismo docente se mueven a la vez al mismo ciclo: entra uno (15 rondas)', async () => {
  for (let i = 0; i < 15; i++) {
    const d = await docente();
    const [x, y] = [await grupo(A, null), await grupo(B, null)];
    for (const g of [x, y]) expect(await asignaciones.asignar({ idGrupo: g, documento: d.documento })).toMatchObject({ asignado: true });
    const r = await aLaVez([x, y].map((id) => () => horarios.guardarPeriodoDelGrupo(id, DESTINO)));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(await cruces([x, y])).toBe(0);
  }
});

it('asignar un docente mientras el grupo se mueve encima de otra clase suya: nunca quedan las dos cosas (25 rondas)', async () => {
  for (let i = 0; i < 25; i++) {
    const d = await docente();
    const suyo = await grupo(DESTINO, null);
    expect(await asignaciones.asignar({ idGrupo: suyo, documento: d.documento })).toMatchObject({ asignado: true });
    const g = await grupo(A, null);
    await aLaVez([() => horarios.guardarPeriodoDelGrupo(g, DESTINO), () => asignaciones.asignar({ idGrupo: g, documento: d.documento })]);
    expect(await cruces([suyo, g])).toBe(0);
  }
});

it('eliminar un grupo dos veces a la vez: una lo elimina y la otra responde 404', async () => {
  const d = await docente();
  const g = await grupo(A, null);
  await asignaciones.asignar({ idGrupo: g, documento: d.documento });
  const r = await aLaVez([1, 2, 3].map(() => () => grupos.eliminar(g, { confirmar: true })));
  expect(r.filter(Boolean)).toHaveLength(1);
});
