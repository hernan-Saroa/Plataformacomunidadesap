import 'reflect-metadata';
import { readFileSync } from 'fs';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource, QueryRunner } from 'typeorm';

import { PtaPermissionsService } from './auth/pta-permissions.service';
import { PeriodoAcademicoEntity } from './entities/periodo-academico.entity';
import { PeriodoAcademicoController, PERMISO_ACTIVAR_EXTRAORDINARIO, PERMISOS_CREAR_PERIODO } from './periodo-academico.controller';
import { efectoDeActivar } from './periodo-activacion';
import { SOPORTE_MAX_BYTES } from './periodo-reactivacion';
import { PtaService } from './pta.service';

/**
 * EFDS-2370 :: reactivar un periodo cerrado, por HTTP (guard de roles, multipart y filtros
 * reales) y sobre la base real, en una transacción que se revierte. La migración 697 se
 * aplica dentro de esa transacción, dos veces: así se prueba también que es idempotente.
 */
const CONFIG = {
  type: 'postgres' as const,
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 55432),
  username: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASS || process.env.DB_PASSWORD || 'esap_secure_password_2024',
  database: process.env.DB_NAME || 'esap_db',
  entities: [PeriodoAcademicoEntity],
  synchronize: false,
  logging: false,
};
const MIGRACION = readFileSync(join(__dirname, '../../../../db/migrations/697_periodo_reactivacion.sql'), 'utf8');
const USUARIO = '00000000-0000-4000-8000-000000002370';
const PDF = Buffer.from('%PDF-1.4\nsoporte de prueba EFDS-2370\n%%EOF');
const JUSTIFICACION = 'Corrección de la programación aprobada por el Consejo';

describe('EFDS-2370 :: reactivar un periodo cerrado (agregado real, en transacción)', () => {
  let ds: DataSource | null = null;
  let app: INestApplication;
  let qr: QueryRunner;
  let cerrado: string;
  let sesion: { roles: string[]; permisos: string[] };

  beforeAll(async () => {
    try { ds = await new DataSource(CONFIG).initialize(); } catch { ds = null; return; }
    // El repositorio y el PTA usan siempre la conexión de la prueba en curso.
    const pta = Object.create(PtaService.prototype) as PtaService;
    (pta as any).logger = { log: () => {}, warn: () => {} };
    Object.defineProperty(pta, 'ptaRepo', { get: () => ({ manager: qr.manager }) });
    const repo = new Proxy({}, { get: (_, k) => {
      if (k === 'then' || !qr) return undefined; // Nest mira sus ganchos antes de la primera prueba
      const r: any = qr.manager.getRepository(PeriodoAcademicoEntity);
      return typeof r[k] === 'function' ? r[k].bind(r) : r[k];
    } });
    const modulo = await Test.createTestingModule({
      controllers: [PeriodoAcademicoController],
      providers: [
        { provide: getRepositoryToken(PeriodoAcademicoEntity), useValue: repo },
        { provide: PtaService, useValue: pta },
        { provide: PtaPermissionsService, useValue: {
          resolveForUser: async () => ({ isSuperUser: false, permissions: new Set(sesion.permisos) }),
          userHasAnyPermission: async (_: string, p: string[]) => p.some((x) => sesion.permisos.includes(x)),
        } },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => { req.user = { userId: USUARIO, roles: sesion.roles }; next(); });
    await app.init();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  }, 60000);
  afterAll(async () => { await app?.close(); if (ds?.isInitialized) await ds.destroy(); jest.restoreAllMocks(); });

  const caso = (nombre: string, fn: () => Promise<void>) =>
    it(nombre, async () => {
      if (!ds) { console.warn('  (sin base: omitido)'); return; }
      sesion = { roles: ['ADMIN_PROGRAMACION'], permisos: [PERMISOS_CREAR_PERIODO[0], PERMISO_ACTIVAR_EXTRAORDINARIO] };
      qr = ds.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await qr.query(MIGRACION);
        await qr.query(MIGRACION);
        // Punto de partida propio: 2049-2 en curso y 2049-1 cerrado.
        await qr.query(`UPDATE academic_work_plan.periodo_academico SET estado = 'cerrado', extraordinario = FALSE WHERE estado = 'en_curso'`);
        const filas = await qr.query(
          `INSERT INTO academic_work_plan.periodo_academico (codigo, anio, semestre, fecha_inicio, fecha_fin, estado)
           VALUES ('2049-1', 2049, 1, '2049-02-01', '2049-06-15', 'cerrado'), ('2049-2', 2049, 2, '2049-08-01', '2049-12-10', 'en_curso')
           RETURNING id, codigo`);
        cerrado = String(filas.find((f: any) => f.codigo === '2049-1').id);
        await fn();
      } finally {
        await qr.rollbackTransaction();
        await qr.release();
      }
    }, 30000);

  interface Envio { id?: string; justificacion?: string | null; archivo?: Buffer | null; nombre?: string; tipo?: string; confirmar?: string; extra?: Record<string, string> }
  const reactivar = (e: Envio = {}) => {
    const r = request(app.getHttpServer()).post(`/periodos-academicos/${e.id ?? cerrado}/reactivar`).field('confirmar', e.confirmar ?? 'true');
    if (e.justificacion !== null) r.field('justificacion', e.justificacion ?? JUSTIFICACION);
    for (const [k, v] of Object.entries(e.extra ?? {})) r.field(k, v);
    if (e.archivo !== null) r.attach('soporte', e.archivo ?? PDF, { filename: e.nombre ?? 'Resolución 123.pdf', contentType: e.tipo ?? 'application/pdf' });
    return r;
  };
  const http = () => request(app.getHttpServer());
  const estado = async (id = cerrado) =>
    (await qr.query(`SELECT estado FROM academic_work_plan.periodo_academico WHERE id = $1::bigint`, [id]))[0].estado;
  const registros = async () => Number((await qr.query(`SELECT COUNT(*) AS n FROM academic_work_plan.periodo_reactivacion`))[0].n);
  const foto = async (tabla: string, condicion = 'TRUE') =>
    (await qr.query(`SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t::text), '')) AS h FROM ${tabla} t WHERE ${condicion}`))[0].h;
  const sinCambios = async () => { expect(await estado()).toBe('cerrado'); expect(await registros()).toBe(0); };
  const pta = async (periodo: string, est: string) => {
    const [docente] = await qr.query(`SELECT id FROM academic_work_plan."Docente" LIMIT 1`);
    return (await qr.query(
      `INSERT INTO academic_work_plan."PlanTrabajoAcademico" ("docenteId", periodo, estado, "updatedAt") VALUES ($1, $2, $3, NOW()) RETURNING id`,
      [docente.id, periodo, est]))[0].id;
  };

  caso('datos válidos: vuelve a planeación y registra quién, cuándo, por qué, soporte y estados', async () => {
    // El formulario intenta suplantar al usuario y el estado: el servidor los ignora.
    const r = await reactivar({ justificacion: `  ${JUSTIFICACION}  `, extra: { usuarioId: 'otro', estadoResultante: 'en_curso' } }).expect(201);
    expect(r.body).toMatchObject({
      idPeriodo: cerrado, codigo: '2049-1', estadoAnterior: 'cerrado', estadoResultante: 'planeacion',
      justificacion: JUSTIFICACION, soporteNombre: 'Resolución 123.pdf', soporteBytes: PDF.length, usuarioId: USUARIO,
    });
    expect(Date.now() - new Date(r.body.creadoEn).getTime()).toBeLessThan(60000);
    expect(await estado()).toBe('planeacion');
  });

  for (const [nombre, envio, mensaje] of [
    ['justificación vacía', { justificacion: '' }, /justificación/],
    ['sin justificación', { justificacion: null }, /justificación/],
    ['justificación solo con espacios', { justificacion: ' '.repeat(40) }, /justificación/],
    ['sin soporte', { archivo: null }, /soporte/],
    ['soporte vacío', { archivo: Buffer.alloc(0) }, /soporte/],
    ['soporte de otro tipo', { nombre: 'soporte.exe', tipo: 'application/octet-stream' }, /PDF/],
    ['soporte que solo dice ser PDF', { archivo: Buffer.from('MZ no soy un pdf') }, /PDF/],
    ['sin confirmar', { confirmar: 'false' }, /[Cc]onfirme/],
  ] as Array<[string, Envio, RegExp]>) {
    caso(`${nombre}: 400 y nada cambia`, async () => {
      const r = await reactivar(envio).expect(400);
      expect(r.body.message).toMatch(mensaje);
      await sinCambios();
    });
  }

  caso('soporte por encima del límite: 413 en español y nada cambia; justo en el límite sí entra', async () => {
    const grande = Buffer.concat([PDF, Buffer.alloc(SOPORTE_MAX_BYTES + 1 - PDF.length)]);
    const r = await reactivar({ archivo: grande }).expect(413);
    expect(r.body.message).toMatch(/10 MB/);
    await sinCambios();
    await reactivar({ archivo: grande.subarray(0, SOPORTE_MAX_BYTES) }).expect(201);
  });

  caso('sin rol o sin el permiso de gestionar periodos: 403 al reactivar, ver el historial y descargar', async () => {
    const { body } = await reactivar().expect(201);
    await qr.query(`UPDATE academic_work_plan.periodo_academico SET estado = 'cerrado' WHERE id = $1::bigint`, [cerrado]);
    for (const s of [{ roles: ['DOCENTE'], permisos: PERMISOS_CREAR_PERIODO }, { roles: ['ADMIN_PROGRAMACION'], permisos: [] }]) {
      sesion = s;
      await reactivar().expect(403);
      await http().get('/periodos-academicos/reactivaciones').expect(403);
      await http().get(`/periodos-academicos/reactivaciones/${body.id}/soporte`).expect(403);
    }
    expect(await estado()).toBe('cerrado');
    expect(await registros()).toBe(1);
  });

  caso('un periodo que no está cerrado: 409; uno que no existe: 404', async () => {
    const [activo] = await qr.query(`SELECT id FROM academic_work_plan.periodo_academico WHERE codigo = '2049-2'`);
    await reactivar({ id: String(activo.id) }).expect(409);
    expect(await estado(String(activo.id))).toBe('en_curso');
    await reactivar({ id: '999999999' }).expect(404);
    await reactivar({ id: 'abc' }).expect(404);
    await sinCambios();
  });

  caso('doble clic: la segunda solicitud recibe 409 y queda un solo registro', async () => {
    await reactivar().expect(201);
    await reactivar().expect(409);
    expect(await registros()).toBe(1);
  });

  // El soporte y la traza son la misma fila: un fallo al guardar cualquiera de los dos es este.
  caso('si falla guardar el soporte o la traza, el periodo sigue cerrado', async () => {
    await qr.query(`CREATE FUNCTION pg_temp.falla() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'disco lleno'; END $$`);
    await qr.query(`CREATE TRIGGER t_falla BEFORE INSERT ON academic_work_plan.periodo_reactivacion FOR EACH ROW EXECUTE FUNCTION pg_temp.falla()`);
    await reactivar().expect(500);
    await sinCambios();
  });

  caso('si falla el cambio de estado, no queda un registro de algo que no pasó', async () => {
    await qr.query(`CREATE FUNCTION pg_temp.falla() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falla'; END $$`);
    await qr.query(`CREATE TRIGGER t_falla BEFORE UPDATE ON academic_work_plan.periodo_academico FOR EACH ROW EXECUTE FUNCTION pg_temp.falla()`);
    await reactivar().expect(500);
    await sinCambios();
  });

  caso('varias reactivaciones: el historial las conserva todas, y el soporte se descarga igual', async () => {
    await reactivar({ justificacion: 'Primera reactivación' }).expect(201);
    await http().post(`/periodos-academicos/${cerrado}/cerrar`).expect(201);
    await reactivar({ justificacion: 'Segunda reactivación' }).expect(201);
    const { body } = await http().get(`/periodos-academicos/reactivaciones?periodo=${cerrado}`).expect(200);
    expect(body.map((x: any) => x.justificacion).sort()).toEqual(['Primera reactivación', 'Segunda reactivación']);
    expect(JSON.stringify(body)).not.toMatch(/contenido/);
    const d = await http().get(`/periodos-academicos/reactivaciones/${body[0].id}/soporte`).buffer().expect(200);
    expect(d.headers['content-disposition']).toContain(`attachment; filename*=UTF-8''${encodeURIComponent('Resolución 123.pdf')}`);
    expect(d.headers['cache-control']).toContain('no-store');
    expect(Buffer.compare(Buffer.from(d.body), PDF)).toBe(0);
    // Eliminar el periodo no borra su historial.
    await qr.query(`DELETE FROM academic_work_plan.periodo_academico WHERE id = $1::bigint`, [cerrado]);
    expect(await registros()).toBe(2);
  });

  caso('no toca los PTA, los demás periodos, la programación ni los topes; el activo sigue siendo el mismo', async () => {
    await pta('2049-1', 'Terminado');
    await pta('2049-2', 'Borrador');
    const fotos = () => Promise.all([
      foto('academic_work_plan."PlanTrabajoAcademico"'), foto('academic_work_plan."ConfiguracionSistema"'),
      foto('"academic-schedule".programacion_periodo'), foto('"academic-schedule".concertacion_docencia'),
      foto('academic_work_plan.periodo_academico', `t.id <> ${Number(cerrado)}`),
    ]);
    const antes = await fotos();
    await reactivar().expect(201);
    expect(await fotos()).toEqual(antes);
    const lista = (await http().get('/periodos-academicos').expect(200)).body;
    expect(lista.find((p: any) => p.estado === 'en_curso').codigo).toBe('2049-2');
  });

  caso('planear el siguiente periodo y crear un personalizado extraordinario sigue igual tras reactivar', async () => {
    await reactivar().expect(201);
    await http().post('/periodos-academicos').send({ anio: 2050, semestre: 1, fechaInicio: '2050-02-01', fechaFin: '2050-06-15' }).expect(201);
    const inter = (await http().post('/periodos-academicos').send({
      tipo: 'personalizado', anio: 2049, codigo: '2049-INT', nombre: 'Interperiodo', fechaInicio: '2049-12-14', fechaFin: '2050-01-25' }).expect(201)).body;
    await http().post(`/periodos-academicos/${inter.id}/activar-extraordinario`).send({ motivo: 'Cursos intersemestrales' }).expect(201);
    expect(await estado(inter.id)).toBe('en_curso');
    // Un personalizado cerrado también se reactiva; vuelve a planeación y no como extraordinario.
    await http().post(`/periodos-academicos/${inter.id}/cerrar`).expect(201);
    await reactivar({ id: inter.id }).expect(201);
    const [p] = await qr.query(`SELECT estado, extraordinario FROM academic_work_plan.periodo_academico WHERE id = $1::bigint`, [inter.id]);
    expect(p).toEqual({ estado: 'planeacion', extraordinario: false });
  });

  caso('un periodo cerrado no se reabre por otro camino: ni editando su estado, ni activando otro', async () => {
    for (const e of ['planeacion', 'concertacion', 'en_curso']) {
      const r = await http().patch(`/periodos-academicos/${cerrado}`).send({ estado: e }).expect(409);
      expect(r.body.message).toMatch(/Reactivar/);
    }
    await sinCambios();
    // Tras reactivarlo, «Activar» sigue siendo la acción de siempre. (El tipo se iguala como en
    // periodo-extraordinario.agregado.spec.ts: en esta base la sincronización de PTA falla, EFDS-2328.)
    await qr.query(`ALTER TABLE academic_work_plan."SolicitudPTA" ALTER COLUMN "ptaId" TYPE text USING "ptaId"::text`);
    await reactivar().expect(201);
    await http().patch(`/periodos-academicos/${cerrado}`).send({ estado: 'en_curso' }).expect(200);
    expect(await estado()).toBe('en_curso');
  });

  it('activar un periodo deja cerrados los posteriores ya cerrados y devuelve a planeación los demás', () => {
    const p = (id: number, anio: number, e: string) => ({ id, anio, semestre: 1, estado: e });
    expect(efectoDeActivar(p(1, 2049, 'planeacion'), p(2, 2050, 'cerrado'))).toBeNull();
    expect(efectoDeActivar(p(1, 2049, 'planeacion'), p(2, 2050, 'en_curso'))).toBe('planeacion');
  });
});
