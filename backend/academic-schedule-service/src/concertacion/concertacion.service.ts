import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { nivelDeProgramaTipo, type NivelAcademico } from '../catalogo/nivel-academico.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import {
  PERMISO_APROBAR,
  PERMISO_APROBAR_TERRITORIAL,
  PTA_APPROVE_ALL,
  PTA_REVIEW_ALL,
  REVISIONES_REQUERIDAS,
  corteVigente,
  firmaSimulada,
  leerInteroperabilidadPta,
  periodoEnCorte,
} from './configuracion.js';
import { ContratoPtaClient } from './contrato-pta.client.js';
import { contextoFirma, huellaDe, verificarCodigo, type RolFirma } from './firma.js';
import { decide, normalizarSeccional, PermisosPtaService, type ContextoTerritorial, type PermisoPta } from './permisos-pta.service.js';
import { TerritorialService } from '../acceso/territorial.service.js';
import { SQL_MODALIDADES_SIN_AULA } from '../grupos/grupo.entity.js';
import { modoDelPuente } from '../asignaciones/area-docente.js';
import { sqlCodigoPeriodoDeRef, sqlOrdenPerfilRund } from '../asignaciones/perfil-rund.js';
import { duracionHoras, repartirHoras } from './reparto-horas.js';
import { sinDatoAsignable } from '../asignaciones/situacion-docente.js';
import { tomaDeFranjasHabilitada } from '../portal-docente/flujo-docente.js';

/** APROBADA: solo filas del orden anterior. Diagrama: INTEGRACION-claude.md §23.1. */
export type EstadoConcertacion = 'ENVIADA' | 'REVISADA' | 'POR_ACEPTAR' | 'ACEPTADA' | 'NOVEDAD' | 'DEVUELTA' | 'APROBADA';

/** Tipos de novedad que puede reportar el docente (EFDS-2374). */
export const TIPOS_NOVEDAD = ['investigacion', 'movilidad', 'perfil', 'otra'] as const;

/** Estados en los que la foto está en manos de otros: sus franjas no se reasignan. */
export const ESTADOS_EN_CURSO: readonly EstadoConcertacion[] = ['ENVIADA', 'REVISADA', 'POR_ACEPTAR'];

/** Estados que el docente ve en «Mi programación»: lo anterior es interno. */
const ESTADOS_DEL_DOCENTE: readonly EstadoConcertacion[] = ['POR_ACEPTAR', 'ACEPTADA', 'NOVEDAD', 'APROBADA'];

/** Registro de firmas de la concertación `c`: rol, quién (QA-18), cuándo y modo del código. */
const SQL_FIRMAS = `(SELECT COALESCE(json_agg(json_build_object('rol', f.rol, 'nombre', pf.nom_largo, 'firmadoEn', f.firmado_en,
                        'modoOtp', f.modo_otp) ORDER BY f.firmado_en), '[]'::json)
                 FROM "academic-schedule".concertacion_firma f
                 LEFT JOIN auth."user" uf ON uf.id_user = f.id_user
                 LEFT JOIN auth.personas pf ON pf.id_person = uf.id_person
                WHERE f.id_concertacion = c.id_concertacion)`;

/** Dictada en una Dirección Territorial (seccional que no es Sede Central), como la clasifica el PTA. */
const esTerritorial = (t: string | null, ctx: ContextoTerritorial): boolean =>
  !!t && normalizarSeccional(ctx.nombres.get(t)) !== 'sedecentral';

interface FilaConcertacion {
  id_concertacion: string;
  id_docente: string;
  periodo_ref: string;
  nivel: NivelAcademico;
  estado: EstadoConcertacion;
  horas: string;
  franjas: Array<{ idFranja: string; idGrupo: string; codigoAsignatura: string; asignatura: string; horas: number }>;
  huella: string;
}

/**
 * Concertación de la docencia — EFDS-2315, en el ORDEN NUEVO de EFDS-2374 (HU EFDS-2371).
 *
 *   1. el PROGRAMADOR envía lo asignado al docente            → ENVIADA
 *   2. los REVISORES requeridos revisan y firman             → REVISADA
 *   3. el APROBADOR aprueba y firma                           → POR_ACEPTAR
 *   4. el DOCENTE acepta y firma                              → ACEPTADA → franjas APROBADA → PTA
 *      o reporta una NOVEDAD (tipo + justificación)           → NOVEDAD (vuelve al programador)
 *   (2 o 3) revisor o aprobador pueden DEVOLVER con comentario → DEVUELTA (vuelve al programador)
 * El docente no modifica nada: acepta o reporta. Diagrama: INTEGRACION-claude.md §23.1.
 * Una concertación EN TRÁMITE por (docente, periodo, nivel): pregrado y posgrado se
 * deciden por separado, como `academica_pregrado`/`academica_posgrado` del PTA.
 *
 * Programación ADICIONAL (EFDS-2371): lo que se asigna después de que el docente aceptó va en
 * otra concertación del mismo periodo y nivel, con todas sus etapas. La aceptada no se toca
 * (franjas, firmas e historial). Al PTA viaja el acumulado de lo aceptado: `notificarPta`.
 *
 * Lo firmado es la FOTO de la docencia al enviar (franjas y horas, con su
 * huella). Si las franjas cambian antes de aprobar o aceptar, se rechaza y hay
 * que volver a enviar: nadie aprueba ni acepta algo distinto de lo enviado.
 *
 * ⚠️ Apagada por defecto (configuracion.ts): toda escritura se rechaza.
 */
@Injectable()
export class ConcertacionService implements OnModuleInit {
  private readonly logger = new Logger(ConcertacionService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly docencia: DocenciaService,
    private readonly contratoPta: ContratoPtaClient,
    private readonly territorial: TerritorialService,
    private readonly permisosPta: PermisosPtaService,
  ) {}

  /** Escribe la configuración efectiva al arrancar (sin secretos): qué manda y de dónde salió. */
  async onModuleInit(): Promise<void> {
    try {
      const interop = await leerInteroperabilidadPta(this.dataSource);
      this.logger.log(
        `Configuración efectiva: concertación SIEMPRE disponible; corte ${await corteVigente(this.dataSource)} (${interop ? 'base de datos' : 'variable/por defecto'}); ` +
        `interoperabilidad con el PTA ${interop ? (interop.habilitada ? 'ENCENDIDA' : 'APAGADA') : 'sin configurar (la siembra el PTA al arrancar)'} (base); ` +
        `PROG_NUCLEO_PUENTE=${modoDelPuente()}; PROG_SIN_DATO_ASIGNABLE=${sinDatoAsignable()}; ` +
        `PROG_PORTAL_TOMA_FRANJAS=${tomaDeFranjasHabilitada()}; PROG_MOCK_FIRMA_OTP(firma simulada)=${firmaSimulada()}`);
    } catch (e: any) {
      this.logger.warn(`No se pudo leer la configuración efectiva al arrancar: ${e?.message ?? e}`);
    }
    if (String(process.env.PROG_CONCERTACION_HABILITADA ?? '').trim() !== '') {
      this.logger.warn('PROG_CONCERTACION_HABILITADA ya no se usa en Programación Académica: el interruptor vive en el PTA (base de datos).');
    }
  }

  /** Configuración efectiva: la concertación está siempre disponible; el interruptor es del PTA (base). */
  async configuracion() {
    const interop = await leerInteroperabilidadPta(this.dataSource);
    return {
      habilitada: true,
      motivo: null as string | null,
      desdePeriodo: await corteVigente(this.dataSource),
      // Informativo: si está apagada, lo aceptado queda pendiente de aplicarse al PTA.
      interoperabilidadPta: { habilitada: interop?.habilitada ?? false, origen: interop ? 'base' : 'sin_configurar' },
      firmaSimulada: firmaSimulada(),
      revisionesRequeridas: REVISIONES_REQUERIDAS.map((r) => r.tipo),
    };
  }

  /** Código del periodo (plataforma); null si es legado o no existe. */
  private async codigoPeriodo(periodoRef: string): Promise<string | null> {
    if (!/^\d+$/.test(periodoRef)) return null;
    const f = await this.dataSource.query(
      `SELECT codigo FROM academic_work_plan.periodo_academico WHERE id = $1::bigint`, [periodoRef]);
    return f[0]?.codigo ?? null;
  }

  // ── Docente ────────────────────────────────────────────────────────────────

  /**
   * «Mi programación» (EFDS-2374): las concertaciones del docente desde que se
   * aprobaron por dentro. ENVIADA, REVISADA y DEVUELTA son internas y no aparecen.
   */
  async delDocente(idDocente: string, periodoRef: string) {
    return this.dataSource.query(
      `SELECT c.id_concertacion AS "idConcertacion", c.nivel, c.estado, c.horas::float AS horas,
              c.franjas, c.comentario, c.updated_at AS "actualizadaEn",
              (SELECT json_build_object('tipo', n.tipo, 'justificacion', n.justificacion, 'creadaEn', n.creada_en)
                 FROM "academic-schedule".concertacion_novedad n
                WHERE n.id_concertacion = c.id_concertacion AND n.huella = c.huella
                ORDER BY n.creada_en DESC LIMIT 1) AS novedad,
              -- QA-17: lo que el PTA hizo de verdad con ESTA docencia, no lo que se intentó.
              -- Con programación adicional la decisión es acumulada: vale si trae las firmas de esta
              -- concertación, o si esta ya se había aplicado y lo que espera es lo posterior.
              EXISTS (SELECT 1 FROM academic_work_plan.docencia_concertada dc
                       WHERE dc.documento_docente = (SELECT num_identificacion FROM auth.personas WHERE id_person = c.id_docente)
                         AND dc.nivel = c.nivel
                         AND ((dc.id_concertacion = c.id_concertacion AND dc.huella = c.huella AND dc.estado_aplicacion = 'aplicada')
                           OR (dc.firmas @> jsonb_build_array(jsonb_build_object('idConcertacion', c.id_concertacion::text))
                               AND (dc.estado_aplicacion = 'aplicada' OR c.aplicacion_pta = 'aplicada')))) AS "aplicadaPta",
              ${SQL_FIRMAS} AS firmas
         FROM "academic-schedule".concertacion_docencia c
        WHERE c.id_docente = $1 AND c.periodo_ref = $2 AND c.estado = ANY($3::text[])
        ORDER BY c.nivel, c.created_at`,
      [idDocente, periodoRef, ESTADOS_DEL_DOCENTE],
    );
  }

  /**
   * Concertaciones de los niveles que el programador asigna, con lo que le
   * devolvieron (comentario) o le reportó el docente (novedad).
   */
  async delProgramador(niveles: readonly NivelAcademico[], periodoRef: string) {
    return this.dataSource.query(
      `SELECT c.id_concertacion AS "idConcertacion", c.nivel, c.estado, c.horas::float AS horas,
              p.num_identificacion AS documento, p.nom_largo AS docente,
              jsonb_array_length(c.franjas) AS "numFranjas", c.comentario, c.updated_at AS "actualizadaEn",
              (SELECT json_build_object('tipo', n.tipo, 'justificacion', n.justificacion, 'creadaEn', n.creada_en)
                 FROM "academic-schedule".concertacion_novedad n
                WHERE n.id_concertacion = c.id_concertacion AND n.atendida_en IS NULL
                ORDER BY n.creada_en DESC LIMIT 1) AS novedad
         FROM "academic-schedule".concertacion_docencia c
         JOIN auth.personas p ON p.id_person = c.id_docente
        WHERE c.periodo_ref = $1 AND c.nivel = ANY($2::text[])
        ORDER BY (c.estado IN ('NOVEDAD', 'DEVUELTA')) DESC, c.updated_at DESC`,
      [periodoRef, niveles],
    );
  }

  /**
   * El PROGRAMADOR envía a revisión lo asignado al docente en el periodo (EFDS-2374):
   * una concertación por nivel con docencia, en los niveles que él asigna. Lo ya aceptado no
   * se toca: lo nuevo abre otra concertación (EFDS-2371). Se puede reenviar desde DEVUELTA o NOVEDAD (la novedad queda atendida). Sin firma: firman
   * el aprobador y, al final, el docente.
   */
  async enviar(
    programador: { idUser: string; niveles: readonly NivelAcademico[] },
    documento: string,
    periodoRef: string,
    token: string | null,
  ) {
    const filasDocente = await this.dataSource.query(
      `SELECT p.id_person::text AS "idPerson", d."tipoVinculacion" AS vinculacion
         FROM auth.personas p
         JOIN academic_work_plan."Docente" d ON d."personaId" = p.id_person
        CROSS JOIN (SELECT ${sqlCodigoPeriodoDeRef('$2::text')} AS codigo) per
        WHERE p.num_identificacion = $1
        ORDER BY ${sqlOrdenPerfilRund('d', 'per.codigo')} LIMIT 1`, [String(documento ?? '').trim(), periodoRef]);
    if (!filasDocente.length) throw new NotFoundException(`No existe un docente con documento ${documento} en el RUND.`);
    const docente = { idPerson: filasDocente[0].idPerson as string, vinculacion: (filasDocente[0].vinculacion ?? null) as string | null };

    // Solo en el corte: en un periodo anterior (o legado) la Docencia la sigue
    // aprobando el PTA, y concertarla aquí sería doble aprobación.
    const codigoPeriodo = await this.codigoPeriodo(periodoRef);
    if (!(await periodoEnCorte(this.dataSource, codigoPeriodo))) {
      throw new ConflictException(
        `La concertación aplica desde el periodo ${await corteVigente(this.dataSource)}. En ${codigoPeriodo ?? 'este periodo'} la Docencia la aprueba el PTA.`);
    }

    // Grupo virtual asignado sin horario (063): el docente aún no lo define en «Mi programación».
    // Sin franjas no hay foto que revisar: no se envía hasta que lo defina.
    const sinHorario: Array<{ nombre: string; numero: number }> = await this.dataSource.query(
      `SELECT a.nombre, g.numero_grupo AS numero
         FROM "academic-schedule".asignacion_docente ad
         JOIN "academic-schedule".grupo g ON g.id_grupo = ad.id_grupo
         JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
        WHERE ad.id_docente = $1 AND g.modalidad IN (${SQL_MODALIDADES_SIN_AULA})
          AND COALESCE(g.id_periodo_academico::text, g.id_periodo::text) = $2
          AND NOT EXISTS (SELECT 1 FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo)`,
      [docente.idPerson, periodoRef]);
    if (sinHorario.length) {
      throw new ConflictException(
        'El docente aún no define el horario de su grupo virtual: '
        + sinHorario.map((x) => `${x.nombre} grupo ${x.numero}`).join(', ')
        + '. Lo define en «Mi programación»; después se envía a revisión.');
    }

    // El PTA exige las fechas del ciclo de cada asignatura: sin ciclo no se envía.
    const sinCiclo = await this.dataSource.query(
      `SELECT DISTINCT a.nombre
         FROM "academic-schedule".franja_horaria f
         JOIN "academic-schedule".grupo g ON g.id_grupo = f.id_grupo
         JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
        WHERE f.id_docente = $1 AND f.estado = 'TOMADA'
          AND COALESCE(g.id_periodo_academico::text, g.id_periodo::text) = $2
          AND (g.fecha_inicio IS NULL OR g.fecha_fin IS NULL)`,
      [docente.idPerson, periodoRef]);
    if (sinCiclo.length) {
      throw new ConflictException(
        `Defina el ciclo (fechas) del grupo antes de enviar: ${sinCiclo.map((x: any) => x.nombre).join(', ')}.`);
    }

    // EFDS-2315: el PTA decide el aprobador por la territorial de cada asignatura,
    // que sale de la oferta CETAP del grupo. Sin oferta (o sin territorial que
    // cruce), o con un aula presencial de otro CETAP, no se concerta: falla cerrado.
    const sinDonde: Array<{ nombre: string; numero: number; motivo: string }> = await this.dataSource.query(
      `SELECT DISTINCT a.nombre, g.numero_grupo AS numero,
              CASE WHEN g.id_oferta_cetap IS NULL THEN 'sin oferta CETAP'
                   WHEN dt.codigo IS NULL
                     OR (SELECT COUNT(*) FROM auth.seccionales sc WHERE sc.cod_seccional = dt.codigo) <> 1
                     THEN 'su CETAP no tiene territorial'
                   ELSE 'aula de otro CETAP' END AS motivo
         FROM "academic-schedule".franja_horaria f
         JOIN "academic-schedule".grupo g ON g.id_grupo = f.id_grupo
         JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
         LEFT JOIN academic_work_plan.oferta_cetap_programa o ON o.id = g.id_oferta_cetap
         LEFT JOIN academic_work_plan.cetap c ON c.id = o.id_cetap
         LEFT JOIN academic_work_plan.direccion_territorial dt ON dt.id = c.id_direccion_territorial
        WHERE f.id_docente = $1 AND f.estado = 'TOMADA'
          AND COALESCE(g.id_periodo_academico::text, g.id_periodo::text) = $2
          AND (g.id_oferta_cetap IS NULL
               OR dt.codigo IS NULL
               OR (SELECT COUNT(*) FROM auth.seccionales sc WHERE sc.cod_seccional = dt.codigo) <> 1
               OR EXISTS (SELECT 1 FROM "academic-schedule".franja_horaria f2
                            JOIN "academic-schedule".aula au ON au.codigo = f2.aula_codigo
                           WHERE f2.id_grupo = g.id_grupo AND f2.tipo_sesion = 'presencial'
                             AND au.codigo_cetap IS DISTINCT FROM c.codigo))`,
      [docente.idPerson, periodoRef]);
    if (sinDonde.length) {
      throw new ConflictException(
        'No se puede concertar sin saber dónde se dicta cada grupo (de ahí sale quién aprueba): '
        + sinDonde.map((x) => `${x.nombre} grupo ${x.numero} (${x.motivo})`).join('; ') + '.');
    }

    const devueltas = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n
         FROM "academic-schedule".franja_horaria f
         JOIN "academic-schedule".grupo g ON g.id_grupo = f.id_grupo
        WHERE f.id_docente = $1 AND f.estado = 'DEVUELTA'
          AND COALESCE(g.id_periodo_academico::text, g.id_periodo::text) = $2`,
      [docente.idPerson, periodoRef]);
    if (devueltas[0].n > 0) {
      throw new ConflictException(
        `El docente tiene ${devueltas[0].n} franja(s) devuelta(s) del flujo anterior en este periodo: reasígnelas antes de enviar.`);
    }

    // Solo los niveles que el programador asigna (RN-08): pregrado no envía posgrado.
    const fotos = new Map([...(await this.fotoPorNivel(docente.idPerson, docente.vinculacion, periodoRef, token))]
      .filter(([nivel]) => programador.niveles.includes(nivel)));
    if (fotos.size === 0) {
      throw new BadRequestException('El docente no tiene docencia asignada en este periodo en los niveles que usted asigna.');
    }

    await this.dataSource.transaction(async (m) => {
      // Dos envíos a la vez del mismo docente: el segundo espera y ve lo que dejó el primero.
      await m.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [`concertacion:${docente.idPerson}:${periodoRef}`]);
      for (const [nivel, foto] of fotos) {
        const previa: FilaConcertacion[] = await m.query(
          `SELECT * FROM "academic-schedule".concertacion_docencia
            WHERE id_docente = $1 AND periodo_ref = $2 AND nivel = $3
              AND estado NOT IN ('ACEPTADA', 'APROBADA') FOR UPDATE`,
          [docente.idPerson, periodoRef, nivel]);
        if (previa.length && !['DEVUELTA', 'NOVEDAD'].includes(previa[0].estado)) {
          throw new ConflictException(
            `La docencia de ${nivel} de este periodo ya fue enviada (estado ${previa[0].estado}).`);
        }
        await this.exigirFotoVigente(m, { id_docente: docente.idPerson, franjas: foto.franjas });
        const huella = huellaDe({ docente: docente.idPerson, periodo: periodoRef, nivel, franjas: foto.franjas });
        let id: string;
        if (previa.length) {
          id = previa[0].id_concertacion;
          await m.query(
            `UPDATE "academic-schedule".concertacion_docencia
                SET estado = 'ENVIADA', horas = $2, franjas = $3::jsonb, huella = $4, comentario = NULL, enviada_por = $5,
                    notificada_pta_en = NULL, error_notificacion = NULL, updated_at = NOW()
              WHERE id_concertacion = $1`,
            [id, foto.horas, JSON.stringify(foto.franjas), huella, programador.idUser]);
          await m.query(`DELETE FROM "academic-schedule".concertacion_revision WHERE id_concertacion = $1`, [id]);
          // Reenviar es atender la novedad: vuelve a pasar por revisión con la foto nueva.
          await m.query(
            `UPDATE "academic-schedule".concertacion_novedad SET atendida_en = NOW(), atendida_por = $2
              WHERE id_concertacion = $1 AND atendida_en IS NULL`, [id, programador.idUser]);
        } else {
          const r = await m.query(
            `INSERT INTO "academic-schedule".concertacion_docencia (id_docente, periodo_ref, nivel, estado, horas, franjas, huella, enviada_por)
             VALUES ($1, $2, $3, 'ENVIADA', $4, $5::jsonb, $6, $7) RETURNING id_concertacion`,
            [docente.idPerson, periodoRef, nivel, foto.horas, JSON.stringify(foto.franjas), huella, programador.idUser]);
          id = r[0].id_concertacion;
        }
        await this.historial(m, id, 'ENVIAR', previa[0]?.estado ?? null, 'ENVIADA', programador.idUser, null);
      }
    });
    return this.delProgramador(programador.niveles, periodoRef);
  }

  /** Foto de la docencia TOMADA del docente en el periodo, separada por nivel. */
  private async fotoPorNivel(idDocente: string, vinculacion: string | null, periodoRef: string, token: string | null) {
    const grupos = (await this.docencia.porGrupo(idDocente, vinculacion, token))
      .filter((g) => g.idPeriodo === periodoRef);
    const fotos = new Map<NivelAcademico, { horas: number; franjas: FilaConcertacion['franjas'] }>();
    if (!grupos.length) return fotos;

    const franjas: Array<{ idFranja: string; idGrupo: string; tipo: string }> = await this.dataSource.query(
      `SELECT f.id_franja::text AS "idFranja", f.id_grupo::text AS "idGrupo", pr.tipo
         FROM "academic-schedule".franja_horaria f
         JOIN "academic-schedule".grupo g     ON g.id_grupo = f.id_grupo
         JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
         JOIN academic_work_plan.programa pr  ON pr.id = a.id_programa
        WHERE f.id_docente = $1 AND f.estado = 'TOMADA' AND f.id_grupo = ANY($2::uuid[])
        ORDER BY f.id_franja`,
      [idDocente, grupos.map((g) => g.idGrupo)]);

    // Cada sesión pesa por sus horas reales del ciclo; sin ciclo, por su duración (QA-19).
    const pesos = new Map((await this.docencia.franjasConSesiones(grupos.map((g) => g.idGrupo)))
      .map((f) => [f.idFranja, f.horasReales ?? duracionHoras(f.horaInicio, f.horaFin)]));
    // Lo ya aceptado del mismo grupo conserva las horas que se firmaron: a lo nuevo le toca el resto,
    // para que el total del grupo siga siendo el del docente y no se cuente dos veces (EFDS-2371).
    const firmadas = new Map<string, number>();
    for (const c of await this.dataSource.query(
      `SELECT franjas FROM "academic-schedule".concertacion_docencia
        WHERE id_docente = $1 AND periodo_ref = $2 AND estado IN ('ACEPTADA', 'APROBADA') ORDER BY created_at`,
      [idDocente, periodoRef])) for (const f of c.franjas) firmadas.set(f.idFranja, Number(f.horas));
    const otras: Array<{ idFranja: string; idGrupo: string }> = await this.dataSource.query(
      `SELECT id_franja::text AS "idFranja", id_grupo::text AS "idGrupo" FROM "academic-schedule".franja_horaria
        WHERE id_docente = $1 AND estado <> 'TOMADA' AND id_grupo = ANY($2::uuid[]) ORDER BY id_franja`,
      [idDocente, grupos.map((g) => g.idGrupo)]);
    for (const g of grupos) {
      const delGrupo = franjas.filter((f) => f.idGrupo === g.idGrupo);
      if (!delGrupo.length) continue; // ya aprobadas o sin tomar: no entran a esta foto
      const nivel = nivelDeProgramaTipo(delGrupo[0].tipo);
      const foto = fotos.get(nivel) ?? { horas: 0, franjas: [] };
      const peso = (f: { idFranja: string }) => pesos.get(f.idFranja) ?? 0;
      const previas = otras.filter((f) => f.idGrupo === g.idGrupo);
      const partes = repartirHoras(g.horas, [...previas, ...delGrupo].map(peso));
      const yaProgramadas = previas.reduce((s, f, i) => s + (firmadas.get(f.idFranja) ?? partes[i]), 0);
      const horasNuevas = Math.round(Math.max(0, g.horas - yaProgramadas) * 10) / 10;
      const horas = repartirHoras(horasNuevas, delGrupo.map(peso));
      for (const [i, f] of delGrupo.entries()) {
        foto.franjas.push({
          idFranja: f.idFranja, idGrupo: g.idGrupo, codigoAsignatura: g.codigoAsignatura,
          asignatura: g.asignatura, horas: horas[i],
        });
      }
      foto.horas = Math.round((foto.horas + horasNuevas) * 10) / 10;
      fotos.set(nivel, foto);
    }
    return fotos;
  }

  // ── Revisores y aprobadores (roles del PTA) ────────────────────────────────

  /**
   * Qué puede hacer el usuario con la docencia de un nivel: los permisos del PTA
   * y su alcance personal, con la misma regla del PTA (permisos-pta.service.ts).
   */
  private puede(permisos: readonly PermisoPta[], nivel: NivelAcademico, ctx: ContextoTerritorial) {
    // Como el PTA (clasificarAsignaturasDocencia): una asignatura de una Dirección
    // Territorial (seccional que no es Sede Central) va a academica_territorial,
    // con sus propios permisos; el resto, al componente de su nivel. Quien decide
    // debe poder decidir CADA parte que trae la concertación.
    const parte = (territorial: boolean): ContextoTerritorial => ({
      ...ctx, territorialesAsignaturas: ctx.territorialesAsignaturas.filter((t) => esTerritorial(t, ctx) === territorial),
    });
    const partes = [false, true].filter((territorial) => parte(territorial).territorialesAsignaturas.length > 0);
    if (!partes.length) partes.push(false);
    const decidePartes = (codigo: (territorial: boolean) => string, todos: string) =>
      partes.every((territorial) => decide(permisos, [codigo(territorial), todos], parte(territorial)));
    const revisar = REVISIONES_REQUERIDAS
      .filter((r) => decidePartes((t) => (t ? r.permisoTerritorial : r.permiso)[nivel], PTA_REVIEW_ALL))
      .map((r) => r.tipo);
    const aprobar = decidePartes((t) => (t ? PERMISO_APROBAR_TERRITORIAL : PERMISO_APROBAR)[nivel], PTA_APPROVE_ALL);
    return { revisar, aprobar, devolver: revisar.length > 0 || aprobar };
  }

  /** Territorial de cada asignatura (grupo) concertada y la del usuario, como en el PTA. */
  /** `q`: la conexión de la transacción abierta, si la hay (EFDS-2515). */
  private async contexto(franjas: FilaConcertacion['franjas'], seccionalesUsuario: readonly string[], q?: EntityManager): Promise<ContextoTerritorial> {
    const porGrupo = await this.territorial.territorialesDeGrupos([...new Set(franjas.map((f) => f.idGrupo))], q);
    const territorialesAsignaturas = [...porGrupo.values()];
    const nombres = await this.permisosPta.nombresDeSeccionales(
      [...seccionalesUsuario, ...territorialesAsignaturas.filter((t): t is string => !!t)], q);
    return { seccionalesUsuario, territorialesAsignaturas, nombres };
  }

  /** Bandeja: concertaciones por decidir en los niveles donde el usuario decide. */
  async bandeja(permisos: readonly PermisoPta[], idUser: string, periodoRef?: string) {
    const filas = await this.dataSource.query(
      `SELECT c.id_concertacion AS "idConcertacion", c.periodo_ref AS "idPeriodo", c.nivel, c.estado,
              (SELECT COALESCE(
                 (SELECT pa.codigo FROM academic_work_plan.periodo_academico pa WHERE pa.id::text = c.periodo_ref),
                 (SELECT pp.codigo FROM "academic-schedule".periodo_programacion pp WHERE pp.id_periodo::text = c.periodo_ref))
              ) AS "periodoCodigo",
              c.horas::float AS horas, jsonb_array_length(c.franjas) AS "numFranjas", c.franjas,
              p.nom_largo AS docente, p.num_identificacion AS documento, c.updated_at AS "actualizadaEn",
              (SELECT COALESCE(array_agg(r.tipo), '{}') FROM "academic-schedule".concertacion_revision r
                WHERE r.id_concertacion = c.id_concertacion) AS revisiones,
              -- Registro de firmas (rol, cuándo, modo del código): el revisor y el aprobador ven quién firmó antes.
              ${SQL_FIRMAS} AS firmas
         FROM "academic-schedule".concertacion_docencia c
         JOIN auth.personas p ON p.id_person = c.id_docente
        WHERE c.estado IN ('ENVIADA', 'REVISADA')
          AND ($1::text IS NULL OR c.periodo_ref = $1)
        ORDER BY c.updated_at`,
      [periodoRef ?? null]);
    const seccionales = await this.permisosPta.seccionalesDeUsuario(idUser);
    const visibles: any[] = [];
    for (const f of filas) {
      const puede = this.puede(permisos, f.nivel, await this.contexto(f.franjas, seccionales));
      if (puede.devolver) visibles.push({ ...f, puede });
    }
    return visibles;
  }

  /** De quién y de qué periodo es una concertación, solo para quien puede decidirla (misma regla de la bandeja). */
  async paraDecidir(id: string, idUser: string, permisos: readonly PermisoPta[]): Promise<{ idDocente: string; periodoRef: string; nivel: NivelAcademico }> {
    const [c] = await this.dataSource.query(
      `SELECT id_docente::text AS "idDocente", periodo_ref AS "periodoRef", nivel, franjas
         FROM "academic-schedule".concertacion_docencia WHERE id_concertacion = $1`, [id]);
    if (!c) throw new NotFoundException('La concertación no existe.');
    const ctx = await this.contexto(c.franjas, await this.permisosPta.seccionalesDeUsuario(idUser));
    if (!this.puede(permisos, c.nivel, ctx).devolver) throw new ForbiddenException('No puede decidir la docencia de este docente.');
    return { idDocente: c.idDocente, periodoRef: c.periodoRef, nivel: c.nivel };
  }

  private async cargar(m: EntityManager, id: string): Promise<FilaConcertacion> {
    const filas = await m.query(
      `SELECT * FROM "academic-schedule".concertacion_docencia WHERE id_concertacion = $1 FOR UPDATE`, [id]);
    if (!filas.length) throw new NotFoundException('La concertación no existe.');
    return filas[0];
  }

  async revisar(id: string, tipo: string, idUser: string, permisos: readonly PermisoPta[], codigo: unknown) {
    const modo = verificarCodigo(codigo);
    await this.dataSource.transaction(async (m) => {
      const c = await this.cargar(m, id);
      if (c.estado !== 'ENVIADA') throw new ConflictException(`No se puede revisar: la concertación está ${c.estado}.`);
      const ctx = await this.contexto(c.franjas, await this.permisosPta.seccionalesDeUsuario(idUser, m), m);
      if (!this.puede(permisos, c.nivel, ctx).revisar.includes(tipo as any)) {
        throw new ForbiddenException(`No tiene permiso para la revisión ${tipo} de ${c.nivel}.`);
      }
      const hecha = await m.query(
        `INSERT INTO "academic-schedule".concertacion_revision (id_concertacion, tipo, id_user)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING tipo`, [id, tipo, idUser]);
      if (!hecha.length) throw new ConflictException(`La revisión ${tipo} ya fue hecha.`);
      await this.firmar(m, id, 'revisor', idUser, c.huella, modo);

      const hechas: string[] = (await m.query(
        `SELECT tipo FROM "academic-schedule".concertacion_revision WHERE id_concertacion = $1`, [id])).map((r: any) => r.tipo);
      const completa = REVISIONES_REQUERIDAS.every((r) => hechas.includes(r.tipo));
      if (completa) {
        await m.query(`UPDATE "academic-schedule".concertacion_docencia SET estado = 'REVISADA', updated_at = NOW() WHERE id_concertacion = $1`, [id]);
      }
      await this.historial(m, id, `REVISAR_${tipo.toUpperCase()}`, c.estado, completa ? 'REVISADA' : c.estado, idUser, null);
    });
    return this.detalle(id);
  }

  async devolver(id: string, idUser: string, permisos: readonly PermisoPta[], comentario: unknown) {
    const texto = String(comentario ?? '').trim();
    if (!texto) throw new BadRequestException('Para devolver debe explicar el motivo.');
    await this.dataSource.transaction(async (m) => {
      const c = await this.cargar(m, id);
      if (!['ENVIADA', 'REVISADA'].includes(c.estado)) throw new ConflictException(`No se puede devolver: la concertación está ${c.estado}.`);
      const ctx = await this.contexto(c.franjas, await this.permisosPta.seccionalesDeUsuario(idUser, m), m);
      if (!this.puede(permisos, c.nivel, ctx).devolver) throw new ForbiddenException(`No tiene permiso para decidir la docencia de ${c.nivel}.`);
      // Vuelve al PROGRAMADOR (EFDS-2374), no al docente: las franjas siguen TOMADA con
      // su docente y el programador decide qué cambia antes de reenviar.
      await m.query(
        `UPDATE "academic-schedule".concertacion_docencia SET estado = 'DEVUELTA', comentario = $2, updated_at = NOW()
          WHERE id_concertacion = $1`, [id, texto]);
      await this.historial(m, id, 'DEVOLVER', c.estado, 'DEVUELTA', idUser, texto);
    });
    return this.detalle(id);
  }

  async aprobar(id: string, idUser: string, permisos: readonly PermisoPta[], codigo: unknown) {
    const modo = verificarCodigo(codigo);
    await this.dataSource.transaction(async (m) => {
      const c = await this.cargar(m, id);
      if (c.estado !== 'REVISADA') throw new ConflictException(`No se puede aprobar: la concertación está ${c.estado} (requiere las revisiones).`);
      const ctx = await this.contexto(c.franjas, await this.permisosPta.seccionalesDeUsuario(idUser, m), m);
      if (!this.puede(permisos, c.nivel, ctx).aprobar) throw new ForbiddenException(`No tiene permiso para aprobar la docencia de ${c.nivel}.`);

      // Lo que se aprueba es lo que envió el programador: si las franjas cambiaron, no.
      await this.exigirFotoVigente(m, c);
      // Aprobada por dentro: ahora la ve el docente para aceptarla (EFDS-2374). Las
      // franjas pasan a APROBADA y la decisión va al PTA solo cuando el docente acepta.
      await m.query(`UPDATE "academic-schedule".concertacion_docencia SET estado = 'POR_ACEPTAR', updated_at = NOW() WHERE id_concertacion = $1`, [id]);
      await this.firmar(m, id, 'aprobador', idUser, c.huella, modo);
      await this.historial(m, id, 'APROBAR', c.estado, 'POR_ACEPTAR', idUser, null);
    });
    return this.detalle(id);
  }

  /** Las franjas de la foto siguen con el mismo docente y TOMADA; si no, hay que reenviar. */
  private async exigirFotoVigente(m: EntityManager, c: Pick<FilaConcertacion, 'id_docente' | 'franjas'>): Promise<void> {
    const ids = c.franjas.map((f) => f.idFranja);
    const vigentes = await m.query(
      `SELECT COUNT(*)::int AS n FROM "academic-schedule".franja_horaria
        WHERE id_franja = ANY($1::uuid[]) AND id_docente = $2 AND estado = 'TOMADA'`, [ids, c.id_docente]);
    if (vigentes[0].n !== ids.length) {
      throw new ConflictException('La docencia cambió desde que se envió: el programador debe volver a enviarla.');
    }
  }

  // ── Docente: aceptar o reportar novedad (EFDS-2374) ────────────────────────

  /** Solo el docente dueño, y solo con la concertación por aceptar. */
  private async cargarDelDocente(m: EntityManager, id: string, idPerson: string): Promise<FilaConcertacion> {
    const c = await this.cargar(m, id);
    if (c.id_docente !== idPerson) throw new ForbiddenException('Esta programación no es suya.');
    if (c.estado !== 'POR_ACEPTAR') throw new ConflictException(`No se puede decidir: la programación está ${c.estado}.`);
    return c;
  }

  /**
   * El docente ACEPTA su programación aprobada y firma: las franjas pasan a APROBADA
   * y la decisión, con las firmas del aprobador y del docente, va al PTA.
   */
  async aceptar(id: string, docente: { idPerson: string; idUser: string }, codigo: unknown, token: string | null) {
    const modo = verificarCodigo(codigo);
    await this.dataSource.transaction(async (m) => {
      const c = await this.cargarDelDocente(m, id, docente.idPerson);
      await this.exigirFotoVigente(m, c);
      await m.query(
        `UPDATE "academic-schedule".franja_horaria SET estado = 'APROBADA', comentario_jefatura = NULL, updated_at = NOW()
          WHERE id_franja = ANY($1::uuid[])`, [c.franjas.map((f) => f.idFranja)]);
      await m.query(`UPDATE "academic-schedule".concertacion_docencia SET estado = 'ACEPTADA', updated_at = NOW() WHERE id_concertacion = $1`, [id]);
      await this.firmar(m, id, 'docente', docente.idUser, c.huella, modo);
      await this.historial(m, id, 'ACEPTAR', c.estado, 'ACEPTADA', docente.idUser, null);
    });
    await this.notificarPta(id, token);
    return this.detalle(id);
  }

  /**
   * El docente reporta una NOVEDAD (tipo + justificación obligatoria). No cambia
   * nada de la programación: vuelve al programador, que decide y reenvía.
   */
  async reportarNovedad(id: string, docente: { idPerson: string; idUser: string }, tipo: unknown, justificacion: unknown) {
    const t = String(tipo ?? '').trim().toLowerCase();
    if (!(TIPOS_NOVEDAD as readonly string[]).includes(t)) {
      throw new BadRequestException(`El tipo de novedad debe ser uno de: ${TIPOS_NOVEDAD.join(', ')}.`);
    }
    const texto = String(justificacion ?? '').trim();
    if (texto.length < 10) throw new BadRequestException('Explique la novedad (mínimo 10 caracteres).');
    await this.dataSource.transaction(async (m) => {
      const c = await this.cargarDelDocente(m, id, docente.idPerson);
      await m.query(
        `INSERT INTO "academic-schedule".concertacion_novedad (id_concertacion, tipo, justificacion, huella, id_user)
         VALUES ($1, $2, $3, $4, $5)`, [id, t, texto, c.huella, docente.idUser]);
      await m.query(`UPDATE "academic-schedule".concertacion_docencia SET estado = 'NOVEDAD', updated_at = NOW() WHERE id_concertacion = $1`, [id]);
      await this.historial(m, id, 'NOVEDAD', c.estado, 'NOVEDAD', docente.idUser, `${t}: ${texto}`);
    });
    return this.detalle(id);
  }

  /**
   * Entrega la decisión al PTA. Si falla, queda pendiente y se puede reintentar.
   *
   * El PTA REEMPLAZA la docencia del nivel con lo que recibe. Por eso, con programación adicional
   * (EFDS-2371), viaja el acumulado de todo lo aceptado en ese periodo y nivel, con el id de la
   * primera concertación: la misma fila del PTA se actualiza y las horas no se duplican.
   */
  async notificarPta(id: string, token: string | null): Promise<void> {
    const c = (await this.dataSource.query(
      `SELECT c.*, p.num_identificacion AS documento,
              COALESCE(pa.codigo, pp.codigo) AS periodo_codigo
         FROM "academic-schedule".concertacion_docencia c
         JOIN auth.personas p ON p.id_person = c.id_docente
         LEFT JOIN academic_work_plan.periodo_academico pa ON pa.id::text = c.periodo_ref
         LEFT JOIN "academic-schedule".periodo_programacion pp ON pp.id_periodo::text = c.periodo_ref
        WHERE c.id_concertacion = $1 AND c.estado IN ('ACEPTADA', 'APROBADA')`, [id]))[0];
    if (!c) return;
    const aceptadas: FilaConcertacion[] = await this.dataSource.query(
      `SELECT * FROM "academic-schedule".concertacion_docencia
        WHERE id_docente = $1 AND periodo_ref = $2 AND nivel = $3 AND estado IN ('ACEPTADA', 'APROBADA')
        ORDER BY created_at, id_concertacion`, [c.id_docente, c.periodo_ref, c.nivel]);
    const acumulada = aceptadas.length > 1;
    const franjas = [...new Map(aceptadas.flatMap((x) => x.franjas).map((f) => [f.idFranja, f])).values()];
    const firmas = await this.firmasDe(aceptadas);
    // Una asignatura por GRUPO, con lo que el PTA exige al validar el envío:
    // ids de catálogo, pensum, créditos, fechas del ciclo y horas > 0.
    const horasPorGrupo = new Map<string, number>();
    for (const f of franjas) {
      horasPorGrupo.set(f.idGrupo, Math.round(((horasPorGrupo.get(f.idGrupo) ?? 0) + f.horas) * 10) / 10);
    }
    const grupos: any[] = await this.dataSource.query(
      `SELECT g.id_grupo::text AS "idGrupo", a.id::text AS "asignaturaId", a.codigo, a.nombre,
              a.id_programa::text AS "programaId", a.pensum, a.creditos::float AS creditos,
              us.orden AS semestre, a.modalidad,
              to_char(g.fecha_inicio, 'YYYY-MM-DD') AS "fechaInicio", to_char(g.fecha_fin, 'YYYY-MM-DD') AS "fechaFin"
         FROM "academic-schedule".grupo g
         JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
         LEFT JOIN academic_work_plan.ubicacion_semestral us ON us.id = a.id_ubicacion_semestral
        WHERE g.id_grupo = ANY($1::uuid[])`, [[...horasPorGrupo.keys()]]);
    // territorialId: el mismo dato que el PTA guarda en asignaturas[].territorial_id.
    const territoriales = await this.territorial.territorialesDeGrupos([...horasPorGrupo.keys()]);
    const asignaturas = grupos.map((g) => ({
      ...g, territorialId: territoriales.get(g.idGrupo) ?? null, horas: horasPorGrupo.get(g.idGrupo) ?? 0,
    }));
    try {
      const r = await this.contratoPta.registrarDecision({
        idConcertacion: aceptadas[0].id_concertacion, documentoDocente: c.documento, periodo: c.periodo_codigo, nivel: c.nivel,
        horas: acumulada ? Math.round([...horasPorGrupo.values()].reduce((s, h) => s + h, 0) * 10) / 10 : Number(c.horas),
        huella: acumulada
          ? huellaDe({ docente: c.id_docente, periodo: c.periodo_ref, nivel: c.nivel, concertaciones: aceptadas.map((x) => x.huella) })
          : c.huella,
        asignaturas, firmas,
      }, token);
      await this.dataSource.query(
        `UPDATE "academic-schedule".concertacion_docencia
            SET notificada_pta_en = NOW(), error_notificacion = NULL,
                -- Lo que ya estaba en el PTA sigue estando aunque lo adicional quede en espera.
                aplicacion_pta = CASE WHEN id_concertacion <> $1 AND aplicacion_pta = 'aplicada' THEN aplicacion_pta ELSE $2::text END
          WHERE id_concertacion = ANY($3::uuid[])`,
        [id, r?.estadoAplicacion ?? null, aceptadas.map((x) => x.id_concertacion)]);
    } catch (e: any) {
      await this.dataSource.query(
        `UPDATE "academic-schedule".concertacion_docencia SET error_notificacion = $2 WHERE id_concertacion = $1`,
        [id, String(e?.message ?? e).slice(0, 500)]);
    }
  }

  /**
   * Firmas que respaldan la decisión que va al PTA: la última de cada rol en cada concertación, solo
   * las de su foto vigente (tras una novedad la foto cambia, y si se reenvía igual se firma otra vez
   * la MISMA docencia; las anteriores siguen en el registro, pero no viajan).
   *
   * Si son varias concertaciones, cada firma dice de cuál es, y van primero las que incluyen docencia
   * de Sede Central: el PTA autoriza con el primer aprobador, y el territorial solo cubre lo suyo.
   */
  private async firmasDe(aceptadas: readonly FilaConcertacion[]) {
    const tramos: Array<{ soloTerritorial: boolean; firmas: any[] }> = [];
    for (const x of aceptadas) {
      const filas: any[] = await this.dataSource.query(
        `SELECT rol, "idUser", "firmadoEn", "modoOtp" FROM (
           SELECT DISTINCT ON (rol) rol, id_user::text AS "idUser", firmado_en AS "firmadoEn", modo_otp AS "modoOtp"
             FROM "academic-schedule".concertacion_firma WHERE id_concertacion = $1 AND huella = $2
            ORDER BY rol, firmado_en DESC) ultimas
            ORDER BY "firmadoEn", CASE rol WHEN 'revisor' THEN 1 WHEN 'aprobador' THEN 2 ELSE 3 END`,
        [x.id_concertacion, x.huella]);
      const firmas = filas.map((f) => ({
        ...f, firmadoEn: new Date(f.firmadoEn).toISOString(), ...(aceptadas.length > 1 ? { idConcertacion: x.id_concertacion } : {}),
      }));
      const ctx = aceptadas.length > 1 ? await this.contexto(x.franjas, []) : null;
      tramos.push({ soloTerritorial: !!ctx && ctx.territorialesAsignaturas.every((t) => esTerritorial(t, ctx)), firmas });
    }
    return tramos.sort((p, q) => Number(p.soloTerritorial) - Number(q.soloTerritorial)).flatMap((t) => t.firmas);
  }

  async detalle(id: string) {
    const filas = await this.dataSource.query(
      `SELECT c.id_concertacion AS "idConcertacion", c.periodo_ref AS "idPeriodo", c.nivel, c.estado,
              c.horas::float AS horas, c.franjas, c.huella, c.comentario,
              c.notificada_pta_en AS "notificadaPtaEn", c.error_notificacion AS "errorNotificacion",
              c.aplicacion_pta AS "aplicacionPta",
              (SELECT COALESCE(json_agg(json_build_object('rol', f.rol, 'idUser', f.id_user, 'firmadoEn', f.firmado_en,
                        'modoOtp', f.modo_otp, 'contexto', f.contexto) ORDER BY f.firmado_en), '[]'::json)
                 FROM "academic-schedule".concertacion_firma f WHERE f.id_concertacion = c.id_concertacion) AS firmas,
              (SELECT COALESCE(array_agg(r.tipo), '{}') FROM "academic-schedule".concertacion_revision r
                WHERE r.id_concertacion = c.id_concertacion) AS revisiones
         FROM "academic-schedule".concertacion_docencia c WHERE c.id_concertacion = $1`, [id]);
    if (!filas.length) throw new NotFoundException('La concertación no existe.');
    return filas[0];
  }

  // ── Registro ───────────────────────────────────────────────────────────────

  private firmar(m: EntityManager, id: string, rol: RolFirma, idUser: string, huella: string, modo: 'simulado' | 'real') {
    return m.query(
      `INSERT INTO "academic-schedule".concertacion_firma (id_concertacion, rol, id_user, modo_otp, huella, contexto)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, rol, idUser, modo, huella, contextoFirma(id, huella, rol)]);
  }

  private historial(m: EntityManager, id: string, accion: string, antes: string | null, despues: string, idUser: string, comentario: string | null) {
    return m.query(
      `INSERT INTO "academic-schedule".concertacion_historial (id_concertacion, accion, estado_anterior, estado_nuevo, id_user, comentario)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, accion, antes, despues, idUser, comentario]);
  }
}
