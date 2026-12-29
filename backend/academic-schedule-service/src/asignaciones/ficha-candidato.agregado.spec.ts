import { BadRequestException } from '@nestjs/common';
import { Client } from 'pg';

import { AcumuladoService } from './acumulado.service.js';
import { AsignacionesService } from './asignaciones.service.js';
import { DocenciaService } from '../docencia/docencia.service.js';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, crearPeriodo, darArea, unico } = require('../../test/catalogo-qa.cjs');

/**
 * EFDS-1372 (ficha), EFDS-1373 (investigación y extensión en el consumo) y EFDS-1376 (disponibilidad
 * del catedrático), sobre la base real y en una transacción que se revierte. Grupo de 2093-1, 64 h.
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

describe('EFDS-1372 / 1373 / 1376 :: ficha del candidato, consumo y disponibilidad (agregado real)', () => {
  let client: Client | null = null;
  let hayBase = false;
  const id: Record<string, string> = {};
  const doc = { planta: '9900000801', catedra: '9900000802' };
  let franjas: string[] = [];
  const ds: any = {
    query: (sql: string, p?: any[]) => client!.query(sql, p).then((r) => r.rows),
    transaction: (fn: (m: any) => Promise<any>) => fn(ds),
  };
  const contrato: any = { calcularImpacto: async () => ({ horasImpacto: 64, factorVinculacion: 1 }) };
  const svc = () => new AsignacionesService(ds, contrato, new DocenciaService(ds, contrato));
  const q = async (sql: string, p: any[] = []) => (await client!.query(sql, p)).rows;

  beforeAll(async () => {
    client = new Client(conexion);
    try { await client.connect(); } catch (e) { client = null; console.warn('  (sin base: omitido)', (e as Error).message); return; }
    await client.query('BEGIN');
    await client.query(`DROP INDEX IF EXISTS ${AW}."Docente_personaId_key"`);
    // Multiplicadores normativos del PTA (capacitación × 2), sin la configuración propia de cada base.
    await q(`DELETE FROM ${AW}."ConfiguracionSistema" WHERE clave IN ('pta_rules_v2', 'global')`);
    id.periodo = (await crearPeriodo(client, { anio: 2093, semestre: 1 })).idPeriodo;
    const a = await crearAsignatura(client, { horasClase: 64 });
    id.grupo = (await q(`INSERT INTO "${S}".grupo (id_asignatura, id_periodo_academico, tipo_oferta, numero_grupo, estado, fecha_inicio, fecha_fin, modalidad)
      VALUES ($1, $2, 'periodo_regular', 1, 'PROGRAMADO', '2093-02-02', '2093-05-24', 'presencial') RETURNING id_grupo::text AS id`, [a.idAsignatura, id.periodo]))[0].id;
    franjas = [];
    for (const dia of ['LUNES', 'MARTES']) {
      franjas.push((await q(`INSERT INTO "${S}".franja_horaria (id_grupo, dia_semana, hora_inicio, hora_fin, tipo_sesion)
        VALUES ($1, $2, '08:00', '10:00', 'presencial') RETURNING id_franja::text AS id`, [id.grupo, dia]))[0].id);
    }
    for (const [clave, vinculacion] of [['planta', 'Carrera'], ['catedra', 'Cátedra']] as const) {
      id[clave] = (await q(`INSERT INTO auth.personas (num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero)
        VALUES ($1, 'CC', $2, $2, 'N') RETURNING id_person::text AS id`, [doc[clave], `Ficha QA ${clave} ${unico()}`]))[0].id;
      id[`rund_${clave}`] = (await q(`INSERT INTO ${AW}."Docente" ("personaId", "territorialId", "tipoVinculacion", dedicacion, "dedicacionDisplay", escalafon,
          "updatedAt", "horasAsignables", "situacionCategoria", "periodoCarga", investigacion)
        VALUES ($1, 'QA', $2, 'TC', 'Tiempo completo', 'Asociado', NOW(), 200, 'Servicio activo', '2093-1', 'Grupo QA 99') RETURNING id::text AS id`,
      [id[clave], vinculacion]))[0].id;
    }
    id.cuenta = (await q(`INSERT INTO auth."user" (id_user, username, password_hash, id_person)
      VALUES (gen_random_uuid(), $1, 'x', $2) RETURNING id_user::text AS id`, [`qa.ficha.${unico()}`.toLowerCase(), id.planta]))[0].id;
    await darArea(client, { idNucleo: a.idNucleo, idPersonas: [id.planta, id.catedra] });
    hayBase = true;
  });
  afterAll(async () => {
    if (client) { await client.query('ROLLBACK').catch(() => {}); await client.end().catch(() => {}); }
  });
  const caso = (nombre: string, fn: () => Promise<void>) => it(nombre, async () => {
    if (!hayBase || !client) { console.warn('  (sin base: omitido)'); return; }
    await client.query('SAVEPOINT caso');
    try { await fn(); } finally { await client.query('ROLLBACK TO SAVEPOINT caso'); }
  });
  const candidato = async (clave: 'planta' | 'catedra') =>
    (await svc().candidatos(id.grupo, undefined, null)).candidatos.find((c) => c.documento === doc[clave])!;
  /** PTA con 90 h de investigación y 30 h de extensión (capacitación: 15 × 2). */
  const pta = (periodo: string, estado: string, actualizado = '2093-02-01') => q(
    `INSERT INTO ${AW}."PlanTrabajoAcademico" (id, "docenteId", periodo, estado, "datosEstructurados", "updatedAt")
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4::jsonb, $5)`,
    [id.rund_planta, periodo, estado, JSON.stringify({
      investigacion_proyecto: { horas_solicitadas: 90 },
      extension_actividades: [{ seccion: 'capacitacion', horas: 15 }],
      asignaturas: [{ origen: 'programacion', total_horas: 64 }],
    }), actualizado]);

  caso('EFDS-1372: la ficha trae categoría, dedicación, tope, asignadas y disponibles; pensionado no lo tiene el RUND', async () => {
    expect(await candidato('planta')).toMatchObject({
      escalafon: 'Asociado', dedicacion: 'Tiempo completo', pensionado: null, catedra: false,
      tope: 200, horasProgramadas: 0, horasDisponibles: 200, asignable: true,
      horasComprometidas: { investigacion: 0, extension: 0, enTramite: 0 },
    });
  });

  caso('EFDS-1373: lo aprobado en el PTA del periodo consume el tope y bloquea lo que no cabe', async () => {
    await pta('2093-1', 'EN_FIRME');
    const c = await candidato('planta');
    expect(c).toMatchObject({ horasDisponibles: 80, horasComprometidas: { investigacion: 90, extension: 30, enTramite: 0 }, asignable: true });
    await q(`UPDATE ${AW}."Docente" SET "horasAsignables" = 183 WHERE id::text = $1`, [id.rund_planta]);
    const r = await svc().asignar({ idGrupo: id.grupo, documento: doc.planta });
    expect(r.asignado).toBe(false);
    expect(r.motivos!.map((m) => m.mensaje).join(' ')).toMatch(/120 h de investigación y extensión/);
  });

  caso('EFDS-1373: lo propuesto se informa sin consumir; otro periodo, un PTA rechazado o uno viejo no cuentan', async () => {
    await pta('2092-2', 'EN_FIRME');
    expect(await candidato('planta')).toMatchObject({ horasDisponibles: 200 });
    await pta('2093-1', 'BORRADOR');
    expect(await candidato('planta')).toMatchObject({ horasDisponibles: 200, horasComprometidas: { investigacion: 0, extension: 0, enTramite: 120 } });
    await pta('2093-1', 'RECHAZADO', '2093-03-01');
    expect(await candidato('planta')).toMatchObject({ horasComprometidas: { enTramite: 120 } });
  });

  caso('EFDS-1373: consumo por periodo: la docencia del PTA no se cuenta dos veces', async () => {
    await pta('2093-1', 'EN_FIRME');
    // Sin docencia todavía, lo aprobado ya aparece y consume.
    expect((await new AcumuladoService(ds, new DocenciaService(ds, contrato)).consumo(doc.planta, null)).porPeriodo)
      .toEqual([expect.objectContaining({ periodo: '2093-1', horas: 120, docencia: 0, tope: 200, disponible: 80, ofertas: [] })]);
    expect((await svc().asignar({ idGrupo: id.grupo, documento: doc.planta })).asignado).toBe(true);
    const c = await new AcumuladoService(ds, new DocenciaService(ds, contrato)).consumo(doc.planta, null);
    const [p] = c.porPeriodo;
    expect(c.porPeriodo).toHaveLength(1);
    expect(p).toMatchObject({ periodo: '2093-1', comprometidas: { investigacion: 90, extension: 30, enTramite: 0 } });
    expect(p.docencia).toBe(c.totalAsignado);
    expect(p.horas).toBeCloseTo(p.docencia + 120, 1);
    expect(p.disponible).toBeCloseTo(200 - p.horas, 1);
    expect(c.horasInvestigacion).toBe(120);
  });

  caso('EFDS-1376: en pantalla, al catedrático no se le asigna sin confirmar; al confirmar queda quién y cuándo', async () => {
    expect(await candidato('catedra')).toMatchObject({ catedra: true, disponibilidadConfirmada: null, asignable: true });
    const dto = { idGrupo: id.grupo, documento: doc.catedra, exigirConfirmacion: true };
    await expect(svc().asignar(dto)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc().asignarMultiple({ idGrupo: id.grupo, exigirConfirmacion: true, asignaciones: [{ documento: doc.catedra, franjas }] }))
      .rejects.toThrow(/docente de cátedra: confirme/);
    expect(await q(`SELECT 1 FROM "${S}".asignacion_docente WHERE id_grupo = $1`, [id.grupo])).toEqual([]);
    expect((await svc().asignar({ ...dto, asignadoPor: id.cuenta, disponibilidadConfirmadaPor: id.cuenta })).asignado).toBe(true);
    const c = await candidato('catedra');
    expect(c.disponibilidadConfirmada).toEqual({ por: expect.stringContaining('Ficha QA planta'), en: expect.any(String) });
  });

  caso('EFDS-1376: grupo repartido: solo se exige al catedrático y se registra solo para él; la planta no confirma', async () => {
    const reparto = (disponibilidadConfirmada?: boolean) => svc().asignarMultiple({
      idGrupo: id.grupo, asignadoPor: id.cuenta, exigirConfirmacion: true,
      asignaciones: [{ documento: doc.planta, franjas: [franjas[0]] }, { documento: doc.catedra, franjas: [franjas[1]], disponibilidadConfirmada }],
    });
    await expect(reparto()).rejects.toBeInstanceOf(BadRequestException);
    expect((await reparto(true)).asignado).toBe(true);
    expect(await q(`SELECT id_docente::text AS d, confirmada_por AS por FROM "${S}".confirmacion_disponibilidad WHERE id_grupo = $1`, [id.grupo]))
      .toEqual([{ d: id.catedra, por: id.cuenta }]);
  });

  caso('EFDS-1376: la carga masiva no pasa por la pantalla y sigue asignando', async () => {
    expect((await svc().asignar({ idGrupo: id.grupo, documento: doc.catedra })).asignado).toBe(true);
    expect(await q(`SELECT 1 FROM "${S}".confirmacion_disponibilidad WHERE id_grupo = $1`, [id.grupo])).toEqual([]);
  });
});
