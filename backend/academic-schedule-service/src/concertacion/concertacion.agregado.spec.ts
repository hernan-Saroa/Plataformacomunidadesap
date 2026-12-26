import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Client } from 'pg';

import { AsignacionesService } from '../asignaciones/asignaciones.service.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import { TerritorialService } from '../acceso/territorial.service.js';
import { ConcertacionService } from './concertacion.service.js';
import { concertacionHabilitada, desdePeriodo } from './configuracion.js';
import { PermisosPtaService, type PermisoPta } from './permisos-pta.service.js';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearAsignatura, darArea, unico } = require('../../test/catalogo-qa.cjs');

/**
 * EFDS-2315 / EFDS-2374 :: concertación de la docencia en el ORDEN NUEVO
 * (INTEGRACION-claude.md §23): el programador envía → revisión y aprobación
 * internas (firma del aprobador) → el docente acepta (firma) o reporta novedad.
 *
 * Agregado sobre la base real, cada caso en una transacción que se revierte, con
 * personas y cuentas QA PROPIAS (docente, programador, revisor, aprobador y cuentas
 * con seccional). De la base solo se toman catálogos de referencia: CETAP, direcciones
 * territoriales y seccionales. El contrato de horas y la entrega al PTA se simulan.
 */
const conexion = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 55432),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASS || process.env.DB_PASSWORD || 'esap_secure_password_2024',
  database: process.env.DB_NAME || 'esap_db',
};
const S = 'academic-schedule';
const REVISOR: PermisoPta[] = [{ codigo: 'pta.review.academica.pregrado' }];
const APROBADOR: PermisoPta[] = [{ codigo: 'pta.approve.academica.pregrado' }];
const APROBADOR_POSGRADO: PermisoPta[] = [{ codigo: 'pta.approve.academica.posgrado' }];
// Docencia de una Dirección Territorial: permisos del componente academica_territorial del PTA.
const REVISOR_TERRITORIAL: PermisoPta[] = [{ codigo: 'pta.review.academica.territorial.pregrado' }];
const APROBADOR_TERRITORIAL: PermisoPta[] = [{ codigo: 'pta.approve.academica.territorial.pregrado' }];
const OTP = '123456';

interface Cuenta { idUser: string; idPerson: string; documento: string }
interface Fixture {
  docente: Cuenta; otroDocente: Cuenta; periodo: string; franjas: string[]; grupo: string;
  ofertas: { sedeCentral: string; neiva: string };
  programador: { idUser: string; niveles: Array<'pregrado' | 'posgrado'> };
  revisor: string; aprobador: string; sedeCentral: string; tolima: string; huila: string;
}

describe('EFDS-2374 :: concertación en el orden nuevo (agregado real, en transacción)', () => {
  let client: Client | null = null;
  let hayBase = false;
  const entregas: any[] = [];
  const envAntes = process.env.PROG_CONCERTACION_HABILITADA;
  const desdeAntes = process.env.PROG_CONCERTACION_DESDE_PERIODO;
  /** Lo que el PTA (simulado) responde al registrar: con la integración apagada, la decisión queda pendiente. */
  let ptaResponde = 'aplicada';

  beforeAll(async () => {
    try { client = new Client(conexion); await client.connect(); hayBase = true; } catch { hayBase = false; }
  });
  afterAll(async () => {
    if (envAntes === undefined) delete process.env.PROG_CONCERTACION_HABILITADA; else process.env.PROG_CONCERTACION_HABILITADA = envAntes;
    if (desdeAntes === undefined) delete process.env.PROG_CONCERTACION_DESDE_PERIODO; else process.env.PROG_CONCERTACION_DESDE_PERIODO = desdeAntes;
    if (client) await client.end().catch(() => {});
  });

  const ds = (): any => {
    const d: any = { query: (sql: string, p?: any[]) => client!.query(sql, p).then((r) => r.rows) };
    d.transaction = (cb: (m: any) => Promise<any>) => cb(d); // ya estamos dentro de BEGIN
    return d;
  };
  // Plan de 96 h y factor 1: las horas son las de las sesiones reales del ciclo (EFDS-2347).
  // Ciclo del grupo 2049-02-03 a 2049-05-30: 16 lunes + 17 jueves = 33 sesiones × 2 h = 66 h.
  const contrato: any = { calcularImpacto: async () => ({ horasImpacto: 96, factorVinculacion: 1 }) };
  const servicio = () => new ConcertacionService(ds(), new DocenciaService(ds(), contrato), {
    registrarDecision: async (d: any) => { entregas.push(d); return { estadoAplicacion: ptaResponde }; },
  } as any, new TerritorialService(ds()), new PermisosPtaService(ds()));
  const asignaciones = () => new AsignacionesService(ds(), contrato, new DocenciaService(ds(), contrato));

  /** `interop`: estado del interruptor del PTA (fila compartida en la base). La concertación aquí funciona siempre. */
  /** Fila de configuración compartida con el PTA (dentro de la transacción de la prueba: se deshace). */
  const configurar = async (habilitada: boolean, desdePeriodoFila: string) => {
    const valor = JSON.stringify({ habilitada, desdePeriodo: desdePeriodoFila });
    await client!.query(`DELETE FROM academic_work_plan."ConfiguracionSistema" WHERE clave = 'interoperabilidad_programacion'`);
    await client!.query(
      `INSERT INTO academic_work_plan."ConfiguracionSistema" (clave, valor, "updatedAt") VALUES ('interoperabilidad_programacion', $1::jsonb, NOW())`, [valor]);
  };

  const caso = (nombre: string, fn: (f: Fixture) => Promise<void>, interop = true) =>
    it(nombre, async () => {
      if (!hayBase || !client) { console.warn('  (sin base: omitido)'); return; }
      delete process.env.PROG_CONCERTACION_HABILITADA; // ya no se usa en Programación Académica
      ptaResponde = interop ? 'aplicada' : 'pendiente_interoperabilidad_apagada';
      entregas.length = 0;
      await client.query('BEGIN');
      await configurar(interop, '2049-1');
      try {
        const q = async (sql: string, p: any[] = []) => (await client!.query(sql, p)).rows;
        const u = unico();
        let n = 0;
        // Personas y cuentas QA propias, en un rango de cédulas que no usa nadie.
        const cuenta = async (seccional: number | null, docente = false): Promise<Cuenta> => {
          const documento = `99000003${String(++n).padStart(2, '0')}`;
          const idPerson = (await q(
            `INSERT INTO auth.personas (num_identificacion, tip_identificacion, nom_largo, nom_tercero, gen_tercero, id_seccional)
             VALUES ($1, 'CC', $2, $2, 'N', $3) RETURNING id_person::text AS id`,
            [documento, `Cuenta QA ${n} ${u}`, seccional]))[0].id;
          const idUser = (await q(
            `INSERT INTO auth."user" (id_user, username, password_hash, id_person) VALUES (gen_random_uuid(), $1, 'x', $2)
             RETURNING id_user::text AS id`, [`qa.concertacion.${n}.${u}`.toLowerCase(), idPerson]))[0].id;
          if (docente) {
            await q(`INSERT INTO academic_work_plan."Docente" ("personaId", "territorialId", "tipoVinculacion", dedicacion, "updatedAt",
                       "horasAsignables", "situacionCategoria")
                     VALUES ($1, 'QA', 'Cátedra', 'Cátedra', NOW(), 800, 'Servicio activo')`, [idPerson]);
          }
          return { idUser, idPerson, documento };
        };
        const docente = await cuenta(null, true);
        const otroDocente = await cuenta(null, true);
        const programador = await cuenta(null);
        const revisor = await cuenta(null);
        const aprobador = await cuenta(null);
        const sedeCentral = await cuenta(900001); // seccional SC
        const tolima = await cuenta(16);
        const huila = await cuenta(10);          // «Seccional Huila», catálogo heredado

        const asig = await crearAsignatura(client, { tipo: 'pregrado' });
        await darArea(client, { idNucleo: asig.idNucleo, idPersonas: [docente.idPerson, otroDocente.idPerson] });
        // Periodo de PLATAFORMA dentro del corte (2049-1 >= 2049-1), solo en esta transacción.
        const periodo = (await q(
          `INSERT INTO academic_work_plan.periodo_academico (codigo, anio, semestre, fecha_inicio, fecha_fin, estado)
           VALUES ('2049-1', 2049, 1, '2049-02-01', '2049-06-15', 'planeacion') RETURNING id::text AS id`))[0].id;
        // Ofertas CETAP del programa: Sede Central (CET-0288, SC) y Neiva (CET-0135, DT-009 Huila).
        const oferta = async (codigoCetap: string) => (await q(
          `INSERT INTO academic_work_plan.oferta_cetap_programa (id_cetap, id_programa, id_periodo_academico, activa)
           SELECT c.id, $2::bigint, $3::bigint, TRUE FROM academic_work_plan.cetap c WHERE c.codigo = $1 RETURNING id::text`,
          [codigoCetap, asig.idPrograma, periodo]))[0].id as string;
        const ofertas = { sedeCentral: await oferta('CET-0288'), neiva: await oferta('CET-0135') };
        const grupo = (await q(
          `INSERT INTO "${S}".grupo (id_asignatura,id_periodo_academico,tipo_oferta,numero_grupo,estado,fecha_inicio,fecha_fin,id_oferta_cetap)
           VALUES ($1,$2::bigint,'periodo_regular',981,'PROGRAMADO','2049-02-03','2049-05-30',$3::bigint) RETURNING id_grupo::text AS id`,
          [asig.idAsignatura, periodo, ofertas.sedeCentral]))[0].id;
        // Lo asignado por el programador: franjas TOMADA con el docente (flujo nuevo, EFDS-2348).
        const franjas: string[] = [];
        for (const dia of ['LUNES', 'JUEVES']) {
          franjas.push((await q(
            `INSERT INTO "${S}".franja_horaria (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,id_docente,estado)
             VALUES ($1,$2,'06:00','08:00','mediada_tecnologia',$3,'TOMADA') RETURNING id_franja::text AS id`,
            [grupo, dia, docente.idPerson]))[0].id);
        }
        await fn({
          docente, otroDocente, periodo, franjas, grupo, ofertas,
          programador: { idUser: programador.idUser, niveles: ['pregrado'] },
          revisor: revisor.idUser, aprobador: aprobador.idUser,
          sedeCentral: sedeCentral.idUser, tolima: tolima.idUser, huila: huila.idUser,
        });
      } finally {
        await client.query('ROLLBACK');
      }
    });

  const estados = async (ids: string[]) => (await client!.query(
    `SELECT estado FROM "${S}".franja_horaria WHERE id_franja = ANY($1::uuid[]) ORDER BY id_franja`, [ids])).rows.map((r) => r.estado);
  const sorted = (xs: string[]) => [...xs].sort();
  /** Envía y deja la concertación POR_ACEPTAR (revisada y aprobada por dentro). */
  const hastaPorAceptar = async (svc: ConcertacionService, f: Fixture) => {
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP);
    return c.idConcertacion as string;
  };

  caso('flujo completo: envía el programador, revisan y aprueba (firma) por dentro, acepta el docente (firma) y va al PTA', async (f) => {
    const svc = servicio();
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    expect(c).toMatchObject({ nivel: 'pregrado', estado: 'ENVIADA', horas: 66, documento: f.docente.documento });
    // Lo interno no se le muestra al docente.
    expect(await svc.delDocente(f.docente.idPerson, f.periodo)).toEqual([]);

    // Sin revisión no se aprueba; un revisor de otro nivel tampoco revisa.
    await expect(svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.revisar(c.idConcertacion, 'academica', f.revisor, APROBADOR_POSGRADO, OTP)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP)).estado).toBe('REVISADA');

    const aprobada = await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP);
    expect(aprobada.estado).toBe('POR_ACEPTAR');
    // Aprobada por dentro: las franjas siguen TOMADA y nada va al PTA todavía.
    expect(await estados(f.franjas)).toEqual(['TOMADA', 'TOMADA']);
    expect(entregas).toHaveLength(0);
    const [mia] = await svc.delDocente(f.docente.idPerson, f.periodo);
    expect(mia).toMatchObject({ idConcertacion: c.idConcertacion, estado: 'POR_ACEPTAR', novedad: null });
    expect(sorted(mia.franjas.map((x: any) => x.idFranja))).toEqual(sorted(f.franjas));

    const final = await svc.aceptar(c.idConcertacion, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    expect(final.estado).toBe('ACEPTADA');
    expect(await estados(f.franjas)).toEqual(['APROBADA', 'APROBADA']);
    expect(final.firmas.map((x: any) => [x.rol, x.idUser])).toEqual(
      [['revisor', f.revisor], ['aprobador', f.aprobador], ['docente', f.docente.idUser]]);
    expect(final.firmas[2].contexto).toBe(`prog-docencia:${c.idConcertacion}:${final.huella}:docente`);

    expect(entregas).toHaveLength(1);
    expect(entregas[0]).toMatchObject({ idConcertacion: c.idConcertacion, nivel: 'pregrado', horas: 66, huella: final.huella });
    expect(entregas[0].firmas.map((x: any) => x.rol)).toEqual(['revisor', 'aprobador', 'docente']);
    expect(entregas[0].asignaturas[0]).toMatchObject({ fechaInicio: '2049-02-03', fechaFin: '2049-05-30', horas: 66 });
    // La territorial sale de la oferta CETAP del grupo: Sede Central → auth.seccionales 900001 (SC).
    expect(entregas[0].asignaturas[0].territorialId).toBe('900001');
    expect(final.aplicacionPta).toBe('aplicada');
  });

  // ── EFDS-2371: programación adicional después de aceptar ──
  const aceptarPrimera = async (svc: ConcertacionService, f: Fixture) => {
    const id = await hastaPorAceptar(svc, f);
    const antes = await svc.aceptar(id, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    // En la prueba todo comparte instante (una sola transacción): la primera se envió antes.
    await client!.query(`UPDATE "${S}".concertacion_docencia SET created_at = created_at - interval '1 day' WHERE id_concertacion = $1`, [id]);
    entregas.length = 0;
    return { id, antes };
  };
  const agregarFranja = async (grupo: string, dia: string, idDocente: string) => (await client!.query(
    `INSERT INTO "${S}".franja_horaria (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,id_docente,estado)
     VALUES ($1,$2,'06:00','08:00','mediada_tecnologia',$3,'TOMADA') RETURNING id_franja::text AS id`, [grupo, dia, idDocente])).rows[0].id as string;
  const otroGrupo = async (f: Fixture, oferta: string, numero: number) => (await client!.query(
    `INSERT INTO "${S}".grupo (id_asignatura,id_periodo_academico,tipo_oferta,numero_grupo,estado,fecha_inicio,fecha_fin,id_oferta_cetap)
     SELECT id_asignatura,id_periodo_academico,tipo_oferta,$2,estado,fecha_inicio,fecha_fin,$3::bigint FROM "${S}".grupo WHERE id_grupo = $1
     RETURNING id_grupo::text AS id`, [f.grupo, numero, oferta])).rows[0].id as string;

  caso('EFDS-2371: lo asignado después de aceptar recorre sus etapas; lo aceptado, sus firmas e historial no cambian y el PTA recibe el acumulado', async (f) => {
    const svc = servicio();
    const yo = { idPerson: f.docente.idPerson, idUser: f.docente.idUser };
    const { id, antes } = await aceptarPrimera(svc, f);
    // Sin nada nuevo no hay qué enviar.
    await expect(svc.enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toBeInstanceOf(BadRequestException);

    const g2 = await otroGrupo(f, f.ofertas.sedeCentral, 982);
    const nueva = await agregarFranja(g2, 'MARTES', f.docente.idPerson);
    const lista = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    const adicional = lista.find((x: any) => x.idConcertacion !== id);
    expect(lista).toHaveLength(2);
    // Solo la franja nueva: 16 martes × 2 h.
    expect(adicional).toMatchObject({ estado: 'ENVIADA', nivel: 'pregrado', horas: 32, numFranjas: 1 });
    expect(await svc.detalle(id)).toEqual(antes);
    // Una sola en trámite a la vez.
    await expect(svc.enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/ya fue enviada/);

    // Cada etapa se exige otra vez; devolver o reportar novedad solo afecta lo nuevo.
    await expect(svc.aprobar(adicional.idConcertacion, f.aprobador, APROBADOR, OTP)).rejects.toBeInstanceOf(ConflictException);
    await svc.devolver(adicional.idConcertacion, f.revisor, REVISOR, 'Revise el horario del martes');
    expect(await estados(f.franjas)).toEqual(['APROBADA', 'APROBADA']);
    expect((await svc.enviar(f.programador, f.docente.documento, f.periodo, null)).map((x: any) => x.idConcertacion).sort())
      .toEqual([id, adicional.idConcertacion].sort());
    await svc.revisar(adicional.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(adicional.idConcertacion, f.aprobador, APROBADOR, OTP);
    expect((await svc.delDocente(yo.idPerson, f.periodo)).map((x: any) => x.estado)).toEqual(['ACEPTADA', 'POR_ACEPTAR']);
    expect(entregas).toHaveLength(0);
    const final = await svc.aceptar(adicional.idConcertacion, yo, OTP, null);
    expect(final).toMatchObject({ estado: 'ACEPTADA', horas: 32, aplicacionPta: 'aplicada' });
    expect(await estados([...f.franjas, nueva])).toEqual(['APROBADA', 'APROBADA', 'APROBADA']);
    expect(await svc.detalle(id)).toMatchObject({ estado: 'ACEPTADA', horas: 66, huella: antes.huella, firmas: antes.firmas, franjas: antes.franjas });

    // Al PTA: una sola decisión, con el id de la primera y las horas de las dos.
    expect(entregas).toHaveLength(1);
    expect(entregas[0]).toMatchObject({ idConcertacion: id, horas: 98 });
    expect(entregas[0].huella).toMatch(/^[0-9a-f]{64}$/);
    expect(entregas[0].huella).not.toBe(antes.huella);
    expect(entregas[0].asignaturas.map((a: any) => [a.idGrupo, a.horas]).sort()).toEqual([[f.grupo, 66], [g2, 32]].sort());
    expect(entregas[0].firmas.map((x: any) => x.idConcertacion).sort()).toEqual([id, id, id, ...Array(3).fill(adicional.idConcertacion)].sort());
    // Reintentar cualquiera de las dos entrega lo mismo.
    await svc.notificarPta(id, null);
    expect(entregas[1]).toEqual(entregas[0]);
  });

  caso('EFDS-2371: franja adicional del MISMO grupo: el grupo suma sus horas reales, no el doble', async (f) => {
    const svc = servicio();
    const { id } = await aceptarPrimera(svc, f);
    await agregarFranja(f.grupo, 'MARTES', f.docente.idPerson);
    const adicional = (await svc.enviar(f.programador, f.docente.documento, f.periodo, null)).find((x: any) => x.idConcertacion !== id);
    expect(adicional.horas).toBe(32); // 98 h del grupo menos las 66 ya firmadas
    await svc.revisar(adicional.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(adicional.idConcertacion, f.aprobador, APROBADOR, OTP);
    await svc.aceptar(adicional.idConcertacion, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    expect(entregas[0].horas).toBe(98);
    expect(entregas[0].asignaturas).toHaveLength(1);
    expect(entregas[0].asignaturas[0]).toMatchObject({ idGrupo: f.grupo, horas: 98 });
  });

  caso('EFDS-2371: si el PTA deja lo adicional en espera, lo primero sigue «en su PTA» y lo nuevo no', async (f) => {
    const svc = servicio();
    const { id } = await aceptarPrimera(svc, f);
    ptaResponde = 'pendiente_pta_en_aprobacion';
    // Territorial propia de la prueba: no depende de las que traiga cada base.
    await client!.query(`INSERT INTO auth.seccionales (id_seccional, nom_seccional, cod_seccional) VALUES (990871, 'Territorial QA', 'QA-T1')`);
    await client!.query(
      `WITH dt AS (INSERT INTO academic_work_plan.direccion_territorial (codigo, nombre, nombre_normalizado) VALUES ('QA-T1', 'Territorial QA T1', 'territorial qa t1') RETURNING id)
       UPDATE academic_work_plan.cetap SET id_direccion_territorial = (SELECT id FROM dt) WHERE codigo = 'CET-0135'`);
    await agregarFranja(await otroGrupo(f, f.ofertas.neiva, 982), 'MARTES', f.docente.idPerson);
    const nuevaId = (await svc.enviar(f.programador, f.docente.documento, f.periodo, null)).find((x: any) => x.idConcertacion !== id).idConcertacion;
    await svc.revisar(nuevaId, 'academica', f.revisor, REVISOR_TERRITORIAL, OTP);
    await svc.aprobar(nuevaId, f.revisor, APROBADOR_TERRITORIAL, OTP);
    // La firma territorial es anterior en el tiempo; aun así va después de la de Sede Central.
    await client!.query(`UPDATE "${S}".concertacion_docencia SET created_at = created_at - interval '9 day' WHERE id_concertacion = $1`, [nuevaId]);
    await svc.aceptar(nuevaId, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    const d = entregas[0];
    expect(d.firmas.find((x: any) => x.rol === 'aprobador')).toMatchObject({ idUser: f.aprobador, idConcertacion: id });
    await client!.query(
      `INSERT INTO academic_work_plan.docencia_concertada (id_concertacion, documento_docente, periodo, nivel, horas, huella, asignaturas, firmas, estado_aplicacion)
       VALUES ($1, $2, '2049-1', 'pregrado', $3, $4, '[]', $5::jsonb, 'pendiente_pta_en_aprobacion')`,
      [d.idConcertacion, d.documentoDocente, d.horas, d.huella, JSON.stringify(d.firmas)]);
    const enPta = async () => Object.fromEntries((await svc.delDocente(f.docente.idPerson, f.periodo)).map((x: any) => [x.idConcertacion, x.aplicadaPta]));
    expect(await enPta()).toEqual({ [id]: true, [nuevaId]: false });
    await client!.query(`UPDATE academic_work_plan.docencia_concertada SET estado_aplicacion = 'aplicada' WHERE id_concertacion = $1`, [d.idConcertacion]);
    expect(await enPta()).toEqual({ [id]: true, [nuevaId]: true });
  });

  caso('QA-19: las horas de cada sesión van por su duración y suman las del grupo', async (f) => {
    await client!.query(
      `INSERT INTO "${S}".franja_horaria (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,id_docente,estado)
       VALUES ($1,'MARTES','06:00','06:20','mediada_tecnologia',$2,'TOMADA')`, [f.grupo, f.docente.idPerson]);
    const svc = servicio();
    const id = await hastaPorAceptar(svc, f);
    const [mia] = await svc.delDocente(f.docente.idPerson, f.periodo);
    // 16 lunes × 2 h, 17 jueves × 2 h y 16 martes × 20 min.
    expect(mia.franjas.map((x: any) => x.horas).sort((a: number, b: number) => a - b)).toEqual([5.3, 32, 34]);
    expect(mia.horas).toBe(71.3);
    await svc.aceptar(id, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    expect(entregas[0]).toMatchObject({ horas: 71.3 });
    expect(entregas[0].asignaturas[0].horas).toBe(71.3);
  });

  caso('QA-17 / QA-18: el docente ve quién firmó, y «aplicada» solo si el PTA aplicó ESTA docencia', async (f) => {
    const svc = servicio();
    const id = await hastaPorAceptar(svc, f);
    await svc.aceptar(id, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    const mia = async () => (await svc.delDocente(f.docente.idPerson, f.periodo))[0];
    const firmas = (await mia()).firmas;
    // En la prueba las tres firmas comparten instante (una sola transacción): se compara sin orden.
    expect(firmas.map((x: any) => x.rol).sort()).toEqual(['aprobador', 'docente', 'revisor']);
    for (const x of firmas) expect(x.nombre).toMatch(/^Cuenta QA \d/);
    expect((await mia()).aplicadaPta).toBe(false);
    // Lo que deja el PTA con la integración apagada y, después, al encenderla.
    await client!.query(
      `INSERT INTO academic_work_plan.docencia_concertada (id_concertacion, documento_docente, periodo, nivel, horas, huella, asignaturas, firmas, estado_aplicacion)
       SELECT id_concertacion, $2, '2049-1', nivel, horas, huella, '[]', '[]', 'pendiente_interoperabilidad_apagada'
         FROM "${S}".concertacion_docencia WHERE id_concertacion = $1`, [id, f.docente.documento]);
    expect((await mia()).aplicadaPta).toBe(false);
    await client!.query(`UPDATE academic_work_plan.docencia_concertada SET estado_aplicacion = 'aplicada' WHERE id_concertacion = $1`, [id]);
    expect((await mia()).aplicadaPta).toBe(true);
  });

  caso('EFDS-2347: dos lunes festivos bajan las horas y eso es lo que llega al PTA', async (f) => {
    // Festivos de la prueba (en la transacción): dos lunes del ciclo del grupo.
    await client!.query(
      `INSERT INTO "${S}".festivo (fecha, nombre, fuente) VALUES ('2049-02-15', 'Festivo QA', 'prueba'), ('2049-03-15', 'Festivo QA', 'prueba')`);
    const svc = servicio();
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    // 14 lunes + 17 jueves = 31 sesiones × 2 h.
    expect(c.horas).toBe(62);
    await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP);
    await svc.aceptar(c.idConcertacion, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    expect(entregas[0]).toMatchObject({ horas: 62 });
    expect(entregas[0].asignaturas[0].horas).toBe(62);
  });

  caso('novedad: tipo y justificación obligatorios; vuelve al programador, que reenvía y la novedad queda atendida', async (f) => {
    const svc = servicio();
    const id = await hastaPorAceptar(svc, f);
    const yo = { idPerson: f.docente.idPerson, idUser: f.docente.idUser };
    await expect(svc.reportarNovedad(id, yo, 'vacaciones', 'Estaré fuera del país')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.reportarNovedad(id, yo, 'movilidad', 'corta')).rejects.toBeInstanceOf(BadRequestException);
    const r = await svc.reportarNovedad(id, yo, 'movilidad', 'Tengo movilidad internacional en marzo');
    expect(r.estado).toBe('NOVEDAD');
    // El docente no cambia nada: las franjas siguen TOMADA y con él.
    expect(await estados(f.franjas)).toEqual(['TOMADA', 'TOMADA']);
    const [mia] = await svc.delDocente(f.docente.idPerson, f.periodo);
    expect(mia.novedad).toMatchObject({ tipo: 'movilidad', justificacion: 'Tengo movilidad internacional en marzo' });
    const [prog] = await svc.delProgramador(['pregrado'], f.periodo);
    expect(prog).toMatchObject({ estado: 'NOVEDAD', novedad: { tipo: 'movilidad' } });

    // El programador reasigna el jueves a otro docente y reenvía: vuelve a revisión, novedad atendida.
    const asignado = await asignaciones().asignar({ idGrupo: f.grupo, documento: f.otroDocente.documento, franjas: [f.franjas[1]] });
    expect(asignado.asignado).toBe(true);
    const [reenviada] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    expect(reenviada).toMatchObject({ idConcertacion: id, estado: 'ENVIADA', novedad: null });
    expect(await svc.delDocente(f.docente.idPerson, f.periodo)).toEqual([]);
    const pendientes = await client!.query(
      `SELECT count(*)::int AS n FROM "${S}".concertacion_novedad WHERE id_concertacion = $1 AND atendida_en IS NULL`, [id]);
    expect(pendientes.rows[0].n).toBe(0);

    // Cierra el ciclo con la foto nueva: al PTA solo viajan las firmas de ESA foto
    // (las del primer ciclo firmaron otra docencia), con las horas de lo que le queda.
    await svc.revisar(id, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(id, f.aprobador, APROBADOR, OTP);
    await svc.aceptar(id, yo, OTP, null);
    expect(entregas).toHaveLength(1);
    expect(entregas[0].firmas.map((x: any) => x.rol)).toEqual(['revisor', 'aprobador', 'docente']);
    expect(entregas[0].horas).toBe(32); // le queda el lunes: 16 sesiones × 2 h
  });

  caso('novedad y reenvío SIN cambios: al PTA viaja una sola firma por rol, la del último ciclo', async (f) => {
    const svc = servicio();
    const id = await hastaPorAceptar(svc, f);
    const yo = { idPerson: f.docente.idPerson, idUser: f.docente.idUser };
    await svc.reportarNovedad(id, yo, 'otra', 'Necesito que el programador lo revise');
    // El programador no cambia nada y reenvía: la foto (huella) es la misma, y revisor y
    // aprobador vuelven a firmarla — sin esto viajaban 5 firmas en vez de 3.
    await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await svc.revisar(id, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(id, f.aprobador, APROBADOR, OTP);
    await svc.aceptar(id, yo, OTP, null);
    expect(entregas).toHaveLength(1);
    expect(entregas[0].firmas.map((x: any) => x.rol)).toEqual(['revisor', 'aprobador', 'docente']);
    const registro = await client!.query(`SELECT count(*)::int AS n FROM "${S}".concertacion_firma WHERE id_concertacion = $1`, [id]);
    expect(registro.rows[0].n).toBe(5); // el registro conserva las dos rondas
  });

  caso('solo el docente dueño decide, y solo cuando está por aceptar', async (f) => {
    const svc = servicio();
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    const yo = { idPerson: f.docente.idPerson, idUser: f.docente.idUser };
    await expect(svc.aceptar(c.idConcertacion, yo, OTP, null)).rejects.toThrow(/ENVIADA/);
    await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP);
    const otro = { idPerson: f.otroDocente.idPerson, idUser: f.otroDocente.idUser };
    await expect(svc.aceptar(c.idConcertacion, otro, OTP, null)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.reportarNovedad(c.idConcertacion, otro, 'otra', 'No es mía pero lo intento')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.aceptar(c.idConcertacion, yo, '12ab', null)).rejects.toBeInstanceOf(BadRequestException);
  });

  caso('en curso no se reasigna: 409 hasta que la devuelvan; devuelta, el programador cambia y reenvía', async (f) => {
    const svc = servicio();
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await expect(asignaciones().asignar({ idGrupo: f.grupo, documento: f.otroDocente.documento, franjas: [f.franjas[1]] }))
      .rejects.toThrow(/está en revisión\. .*«Devolver»/);
    await expect(asignaciones().retirar(f.grupo)).rejects.toThrow(/está en revisión/);

    await expect(svc.devolver(c.idConcertacion, f.revisor, REVISOR, '  ')).rejects.toBeInstanceOf(BadRequestException);
    const d = await svc.devolver(c.idConcertacion, f.revisor, REVISOR, 'El jueves debe ir con otro docente');
    expect(d).toMatchObject({ estado: 'DEVUELTA', comentario: 'El jueves debe ir con otro docente' });
    // Vuelve al programador, no al docente: las franjas siguen TOMADA con su docente.
    expect(await estados(f.franjas)).toEqual(['TOMADA', 'TOMADA']);
    expect((await svc.delProgramador(['pregrado'], f.periodo))[0]).toMatchObject({ estado: 'DEVUELTA' });

    expect((await asignaciones().asignar({ idGrupo: f.grupo, documento: f.otroDocente.documento, franjas: [f.franjas[1]] })).asignado).toBe(true);
    const [r] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    expect(r).toMatchObject({ idConcertacion: c.idConcertacion, estado: 'ENVIADA', horas: 32 });
  });

  caso('no se aprueba ni se acepta si la docencia cambió después de enviarla', async (f) => {
    const svc = servicio();
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await client!.query(`UPDATE "${S}".franja_horaria SET id_docente = NULL, estado = 'PUBLICADA' WHERE id_franja = $1`, [f.franjas[0]]);
    await expect(svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP)).rejects.toThrow(/cambió/);
    await client!.query(`UPDATE "${S}".franja_horaria SET id_docente = $2, estado = 'TOMADA' WHERE id_franja = $1`, [f.franjas[0], f.docente.idPerson]);
    await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP);
    await client!.query(`UPDATE "${S}".franja_horaria SET id_docente = NULL, estado = 'PUBLICADA' WHERE id_franja = $1`, [f.franjas[0]]);
    await expect(svc.aceptar(c.idConcertacion, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null)).rejects.toThrow(/cambió/);
  });

  caso('el programador envía solo los niveles que asigna, y un envío no se repite', async (f) => {
    const svc = servicio();
    await expect(svc.enviar({ idUser: f.programador.idUser, niveles: ['posgrado'] }, f.docente.documento, f.periodo, null))
      .rejects.toThrow(/niveles que usted asigna/);
    await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await expect(svc.enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/ya fue enviada/);
  });

  /** Asigna (o quita) la oferta CETAP del grupo (esquema propio). */
  const ofertaDelGrupo = (grupo: string, oferta: string | null) => client!.query(
    `UPDATE "${S}".grupo SET id_oferta_cetap = $2::bigint WHERE id_grupo = $1`, [grupo, oferta]);

  caso('alcance como el PTA: la seccional del revisor contra la territorial de la oferta (Sede Central sí, Tolima no)', async (f) => {
    const svc = servicio();
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await expect(svc.revisar(c.idConcertacion, 'academica', f.tolima, REVISOR, OTP)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await svc.bandeja(REVISOR, f.tolima, f.periodo)).toEqual([]);
    // EFDS-2433: el horario del docente lo ve quien puede decidir, y nadie más.
    await expect(svc.paraDecidir(c.idConcertacion, f.tolima, REVISOR)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await svc.paraDecidir(c.idConcertacion, f.sedeCentral, REVISOR)).toMatchObject({ periodoRef: f.periodo, nivel: 'pregrado' });
    const enBandeja = await svc.bandeja(REVISOR, f.sedeCentral, f.periodo);
    expect(enBandeja.map((x: any) => x.idConcertacion)).toEqual([c.idConcertacion]);
    expect(enBandeja[0].periodoCodigo).toBe('2049-1');
    // En el orden nuevo nadie firma al enviar: la bandeja llega sin firmas.
    expect(enBandeja[0].firmas).toEqual([]);
    expect((await svc.revisar(c.idConcertacion, 'academica', f.sedeCentral, REVISOR, OTP)).estado).toBe('REVISADA');
    // Sin seccional en Personas no hay restricción geográfica (así lo hace hoy el PTA).
    expect((await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP)).estado).toBe('POR_ACEPTAR');
  });

  caso('hueco reportado: la oferta de Neiva (DT-009) no cruza con la seccional heredada (Huila)', async (f) => {
    const svc = servicio();
    await ofertaDelGrupo(f.grupo, f.ofertas.neiva); // auth.seccionales 900022 "HUILA"
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    // Igual que en el PTA: ni el id ni el nombre normalizado coinciden → no decide.
    await expect(svc.revisar(c.idConcertacion, 'academica', f.huila, REVISOR_TERRITORIAL, OTP)).rejects.toBeInstanceOf(ForbiddenException);
  });

  caso('Docencia de una Dirección Territorial: la deciden los permisos territoriales del PTA', async (f) => {
    const svc = servicio();
    await ofertaDelGrupo(f.grupo, f.ofertas.neiva);
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await expect(svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR_TERRITORIAL, OTP)).estado).toBe('REVISADA');
    await expect(svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR_TERRITORIAL, OTP)).estado).toBe('POR_ACEPTAR');
    await svc.aceptar(c.idConcertacion, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    // La territorial viaja al PTA (900022, HUILA): allí se aplica por par.
    expect(entregas[0].asignaturas[0].territorialId).toBe('900022');
  });

  caso('sin oferta CETAP, con aula de otro CETAP o sin ciclo, no se envía (falla cerrado y dice por qué)', async (f) => {
    const svc = servicio();
    await ofertaDelGrupo(f.grupo, null);
    await expect(svc.enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/sin oferta CETAP/);
    await ofertaDelGrupo(f.grupo, f.ofertas.neiva);
    // El aula 101 es del CETAP de Sede Central (CET-0288); el grupo se dicta en Neiva.
    await client!.query(`UPDATE "${S}".franja_horaria SET tipo_sesion = 'presencial', aula_codigo = '101' WHERE id_franja = $1`, [f.franjas[0]]);
    await expect(svc.enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/aula de otro CETAP/);
    await client!.query(`UPDATE "${S}".grupo SET fecha_inicio = NULL, fecha_fin = NULL WHERE id_grupo = $1`, [f.grupo]);
    await expect(svc.enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/ciclo/);
  });

  caso('EFDS-2435: con la interoperabilidad APAGADA la concertación funciona igual y lo aceptado queda pendiente de aplicarse al PTA', async (f) => {
    const svc = servicio();
    expect(await svc.configuracion()).toMatchObject({ habilitada: true, interoperabilidadPta: { habilitada: false } });
    const [c] = await svc.enviar(f.programador, f.docente.documento, f.periodo, null);
    await svc.revisar(c.idConcertacion, 'academica', f.revisor, REVISOR, OTP);
    await svc.aprobar(c.idConcertacion, f.aprobador, APROBADOR, OTP);
    const final = await svc.aceptar(c.idConcertacion, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    expect(final.estado).toBe('ACEPTADA');
    expect(final.aplicacionPta).toBe('pendiente_interoperabilidad_apagada');
    expect(await estados(f.franjas)).toEqual(['APROBADA', 'APROBADA']);
  }, false);

  caso('EFDS-2435: con la interoperabilidad ENCENDIDA, lo aceptado se aplica', async (f) => {
    expect(await servicio().configuracion()).toMatchObject({ habilitada: true, interoperabilidadPta: { habilitada: true } });
  }, true);

  caso('corte por periodo (de la base): un periodo anterior al corte no se concierta (lo aprueba el PTA)', async (f) => {
    await configurar(true, '2049-2');
    await expect(servicio().enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/aplica desde el periodo 2049-2/);
  });

  /**
   * EFDS-2519: el periodo del fixture pasa a ser PERSONALIZADO (mismas fechas, 2049-02-01 a 2049-06-15). El corte
   * decide por la fecha de inicio frente a la del periodo de corte; el código no dice nada del orden.
   */
  const personalizar = async (f: Fixture, codigo: string) => client!.query(
    `UPDATE academic_work_plan.periodo_academico SET codigo = $2, tipo = 'personalizado', semestre = NULL, nombre = 'Interperiodo QA'
      WHERE id = $1::bigint`, [f.periodo, codigo]);
  const corteSemestral = async (codigo: string, inicio: string, fin: string) => client!.query(
    `INSERT INTO academic_work_plan.periodo_academico (codigo, anio, semestre, fecha_inicio, fecha_fin, estado)
     VALUES ($1, $2, $3, $4::date, $5::date, 'planeacion')`, [codigo, Number(codigo.slice(0, 4)), Number(codigo.slice(5)), inicio, fin]);

  caso('EFDS-2519: un interperiodo POSTERIOR al corte se concierta completo y llega al PTA con su código', async (f) => {
    await personalizar(f, '2049-INT');
    await corteSemestral('2048-2', '2048-08-01', '2048-12-15');
    await configurar(true, '2048-2');
    const svc = servicio();
    const id = await hastaPorAceptar(svc, f);
    const final = await svc.aceptar(id, { idPerson: f.docente.idPerson, idUser: f.docente.idUser }, OTP, null);
    expect(final.estado).toBe('ACEPTADA');
    expect(entregas).toHaveLength(1);
    expect(entregas[0]).toMatchObject({ periodo: '2049-INT', documentoDocente: f.docente.documento, horas: 66 });
  });

  caso('EFDS-2519: si el periodo de corte ya no está en el catálogo, el interperiodo posterior se concierta igual', async (f) => {
    await personalizar(f, '2049-INT');
    await configurar(true, '2047-2'); // ese semestre no existe en el catálogo
    const id = await hastaPorAceptar(servicio(), f);
    expect(id).toBeTruthy();
  });

  caso('EFDS-2519: un interperiodo ANTERIOR al corte no se concierta, aunque su nombre sea «posterior»', async (f) => {
    await personalizar(f, '2099-ZZ'); // el código dice 2099; las fechas, 2049-02
    await corteSemestral('2049-2', '2049-08-01', '2049-12-15');
    await configurar(true, '2049-2');
    await expect(servicio().enviar(f.programador, f.docente.documento, f.periodo, null)).rejects.toThrow(/aplica desde el periodo 2049-2\. En 2099-ZZ/);
    expect(entregas).toHaveLength(0);
  });

  caso('EFDS-2519: un personalizado de nombre «anterior» pero con fechas posteriores al corte sí se concierta', async (f) => {
    await personalizar(f, '2001-NV');
    await corteSemestral('2048-2', '2048-08-01', '2048-12-15');
    await configurar(true, '2048-2');
    const [c] = await servicio().enviar(f.programador, f.docente.documento, f.periodo, null);
    expect(c).toMatchObject({ estado: 'ENVIADA' });
  });

  it('EFDS-2435: la concertación no tiene interruptor en Programación Académica; sin fila el corte es el de la variable o 2026-1', () => {
    process.env.PROG_CONCERTACION_HABILITADA = 'false'; // aunque alguien la deje puesta: ya no se usa
    expect(concertacionHabilitada()).toBe(true);
    delete process.env.PROG_CONCERTACION_DESDE_PERIODO;
    expect(desdePeriodo()).toBe('2026-1');
    process.env.PROG_CONCERTACION_DESDE_PERIODO = '2027-2';
    expect(desdePeriodo()).toBe('2027-2');
  });
});
