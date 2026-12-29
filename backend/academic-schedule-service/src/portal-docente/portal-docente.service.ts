import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AcumuladoService, type AcumuladoDocente } from '../asignaciones/acumulado.service.js';
import { superaElTope, topeDeDocencia } from '../asignaciones/tope.js';
import { consumoComprometido, horasComprometidas } from '../asignaciones/horas-comprometidas.js';
import { sqlCodigoPeriodoDeGrupo, sqlOrdenPerfilRund } from '../asignaciones/perfil-rund.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import { buscarChoque, cargarFranjasCruceables, type EjecutorSql } from '../horarios/choque.js';
import { sqlPeriodoNoCerrado } from '../periodos/periodo-ref.js';
import { tomarTurnoDeDocentes } from '../comun/en-transaccion.js';
import { MENSAJE_TOMA_DESHABILITADA, tomaDeFranjasHabilitada } from './flujo-docente.js';

/**
 * Portal del docente — EFDS-1938.
 *
 * El docente ve las franjas PUBLICADAS que puede tomar, toma las que le sirven y
 * suelta las que no —siempre que no estén aprobadas—, y ve su acumulado contra el
 * tope del RUND en tiempo real.
 *
 * ⚠️ IDENTIDAD EN EL SERVIDOR. Quién es el docente NO lo dice el cliente: se
 * resuelve desde `x-user-id` (el `id_user` del token) contra auth."user". Un
 * docente no puede tomar franjas «como» otro; el id_docente que se graba es el
 * del token, nunca un parámetro del request.
 *
 * ⚠️ CONCURRENCIA (criterio de aceptación, no detalle). Tomar una franja corre en
 * una TRANSACCIÓN con `SELECT … FOR UPDATE` sobre la fila: dos docentes que
 * pulsan a la vez se serializan en la base, no en el cliente. Exactamente uno
 * gana; el otro recibe conflicto.
 *
 * ⚠️ RN-09: el RUND es de solo lectura. El acumulado se consulta, no se escribe.
 * No se toca el calculador del PTA: se reusa el AcumuladoService (EFDS-1373).
 */

export interface DocenteIdentidad {
  idPerson: string;
  documento: string;
  nombre: string;
}

export interface FranjaPortal {
  idFranja: string;
  diaSemana: string;
  horaInicio: string;
  horaFin: string;
  tipoSesion: string;
  aulaCodigo: string | null;
  estado: string;
  numeroGrupo: number | null;
  asignatura: string | null;
  programa: string | null;
  /** Motivo de la devolución de la jefatura, si la franja fue devuelta (EFDS-1939). */
  comentarioJefatura: string | null;
  /** Periodo del grupo: el id que usan las rutas (plataforma o legado) y su código. */
  idPeriodo: string | null;
  periodoCodigo: string | null;
}

@Injectable()
export class PortalDocenteService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly acumuladoSvc: AcumuladoService,
    private readonly docencia: DocenciaService,
  ) {}

  /** Resuelve al docente autenticado (id_person + documento) desde su id_user. */
  async resolverDocente(idUser: string | null | undefined): Promise<DocenteIdentidad> {
    const id = String(idUser ?? '').trim();
    if (!id) throw new ForbiddenException('No se pudo identificar al usuario autenticado.');

    const filas = await this.dataSource.query(
      `SELECT u.id_person AS "idPerson",
              p.num_identificacion AS "documento",
              p.nom_largo AS "nombre"
         FROM auth."user" u
         JOIN auth.personas p ON p.id_person = u.id_person
        WHERE u.id_user::text = $1`,
      [id],
    );
    if (!filas.length) {
      throw new ForbiddenException('El usuario autenticado no corresponde a un docente del RUND.');
    }
    return filas[0];
  }

  private readonly SELECT_CONTEXTO = `
    SELECT f.id_franja                        AS "idFranja",
           f.dia_semana                       AS "diaSemana",
           to_char(f.hora_inicio, 'HH24:MI')  AS "horaInicio",
           to_char(f.hora_fin, 'HH24:MI')     AS "horaFin",
           f.tipo_sesion                      AS "tipoSesion",
           f.aula_codigo                      AS "aulaCodigo",
           f.estado,
           f.comentario_jefatura              AS "comentarioJefatura",
           g.numero_grupo                     AS "numeroGrupo",
           a.nombre                           AS "asignatura",
           pr.nombre                          AS "programa",
           COALESCE(g.id_periodo_academico::text, g.id_periodo::text) AS "idPeriodo",
           COALESCE(pa.codigo, pp.codigo)     AS "periodoCodigo"
      FROM "academic-schedule".franja_horaria f
      LEFT JOIN "academic-schedule".grupo g     ON g.id_grupo = f.id_grupo
      LEFT JOIN academic_work_plan.asignatura a ON a.id       = g.id_asignatura
      LEFT JOIN academic_work_plan.programa pr  ON pr.id      = a.id_programa
      LEFT JOIN academic_work_plan.periodo_academico pa ON pa.id = g.id_periodo_academico
      LEFT JOIN "academic-schedule".periodo_programacion pp ON pp.id_periodo = g.id_periodo`;

  /**
   * Franjas PUBLICADAS que el docente puede tomar, EXCLUYENDO las que cruzan con
   * lo que ya tiene (TOMADA o APROBADA): mismo día y hora solapada. Al tomar una,
   * las que cruzan con ella desaparecen de este listado en la siguiente carga —
   * porque pasan a cruzar con una franja que el docente ya posee.
   */
  async disponibles(idPerson: string): Promise<FranjaPortal[]> {
    // Flujo nuevo (EFDS-2348): no hay nada que tomar; la programación llega asignada.
    if (!tomaDeFranjasHabilitada()) return [];
    // Dos clases: las PUBLICADA libres (por diseño sin id_docente) y las DEVUELTA
    // a ESTE docente (suyas para corregir, con el comentario de la jefatura). Una
    // devuelta a otro docente no aparece aquí.
    const candidatas: FranjaPortal[] = await this.dataSource.query(
      `${this.SELECT_CONTEXTO}
        WHERE (f.estado = 'PUBLICADA' OR (f.estado = 'DEVUELTA' AND f.id_docente = $1))
          AND ${sqlPeriodoNoCerrado()}
        ORDER BY f.dia_semana ASC, f.hora_inicio ASC`,
      [idPerson],
    );
    // Lo que ya tiene el docente en un ciclo que no se toca con el de la franja no la bloquea:
    // la regla de choque es la única (`horarios/choque.ts`): día, horas Y ciclo.
    const suyas = await cargarFranjasCruceables(
      this.dataSource, `f.id_docente = $1 AND f.estado IN ('TOMADA', 'APROBADA') AND ${sqlPeriodoNoCerrado()}`, [idPerson]);
    if (!suyas.length) return candidatas;
    const ciclos = new Map((await cargarFranjasCruceables(
      this.dataSource,
      `f.estado = 'PUBLICADA' OR (f.estado = 'DEVUELTA' AND f.id_docente = $1)`, [idPerson],
    )).map((f) => [f.idFranja, f]));
    return candidatas.filter((c) => {
      const f = ciclos.get(String(c.idFranja));
      return !f || !buscarChoque(f, suyas);
    });
  }

  /**
   * Franjas que el docente ya tomó (o le aprobaron) en periodos VIGENTES. Al cerrarse un periodo (se
   * activa el siguiente) lo suyo deja de mostrarse y de contar: el portal del periodo nuevo arranca en ceros.
   */
  async misFranjas(idPerson: string): Promise<FranjaPortal[]> {
    return this.dataSource.query(
      `${this.SELECT_CONTEXTO}
        WHERE f.id_docente = $1 AND f.estado IN ('TOMADA', 'APROBADA')
          AND ${sqlPeriodoNoCerrado()}
        ORDER BY f.dia_semana ASC, f.hora_inicio ASC`,
      [idPerson],
    );
  }

  /**
   * Toma una franja. Transacción + lock de fila: el segundo request sobre la
   * misma franja espera al primero y, al ver que ya no está PUBLICADA, recibe
   * conflicto. También se rechaza si la franja cruza con algo que el docente ya
   * posee (revalidado bajo el lock, no en el cliente).
   */
  async tomar(idPerson: string, idFranja: string, token: string | null): Promise<{ tomada: true }> {
    // EFDS-2348: con el flujo nuevo se rechaza AQUÍ, no en el cliente: llamar la API directo tampoco toma.
    if (!tomaDeFranjasHabilitada()) throw new ConflictException(MENSAJE_TOMA_DESHABILITADA);
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      // Un docente a la vez: dos tomas simultáneas del MISMO docente se serializan,
      // así la segunda ve lo que la primera ya confirmó y no se pasan del tope entre las dos.
      await tomarTurnoDeDocentes(qr, [idPerson]);
      const filas = await qr.query(
        `SELECT id_franja, estado, id_docente, dia_semana,
                hora_inicio, hora_fin
           FROM "academic-schedule".franja_horaria
          WHERE id_franja = $1
          FOR UPDATE`,
        [idFranja],
      );
      if (!filas.length) throw new NotFoundException('La franja no existe.');
      const f = filas[0];
      // Tomable en dos casos: PUBLICADA libre, o DEVUELTA al PROPIO docente (la
      // re-toma para corregir). Cualquier otra cosa es conflicto.
      const libre = f.estado === 'PUBLICADA';                     // por diseño sin id_docente
      const devueltaMia = f.estado === 'DEVUELTA' && String(f.id_docente) === String(idPerson);
      if (!libre && !devueltaMia) {
        if (f.estado === 'DEVUELTA') {
          throw new ConflictException('Esta franja fue devuelta a otro docente y no está disponible.');
        }
        throw new ConflictException('La franja ya no está disponible: alguien la tomó o se retiró de publicación.');
      }

      // Regla única de choque (`horarios/choque.ts`): día, horas Y ciclo de clases. Lo que el
      // docente tiene en otro periodo, con fechas que no se tocan, no se cruza con esta franja.
      // Nada de un periodo cerrado se toma: ya no hay docencia vigente que programar ahí.
      const cerrado = await qr.query(
        `SELECT 1 FROM "academic-schedule".franja_horaria f
           LEFT JOIN "academic-schedule".grupo g ON g.id_grupo = f.id_grupo
           LEFT JOIN academic_work_plan.periodo_academico pa ON pa.id = g.id_periodo_academico
           LEFT JOIN "academic-schedule".periodo_programacion pp ON pp.id_periodo = g.id_periodo
          WHERE f.id_franja = $1 AND NOT (${sqlPeriodoNoCerrado()})`, [idFranja]);
      if (cerrado.length) throw new ConflictException('El periodo de esta franja está cerrado: ya no se puede tomar.');

      const suyas = await cargarFranjasCruceables(
        qr, `f.id_docente = $1 AND f.estado IN ('TOMADA', 'APROBADA') AND ${sqlPeriodoNoCerrado()}`, [idPerson]);
      const [objetivo] = await cargarFranjasCruceables(qr, 'f.id_franja = $1', [idFranja]);
      if (objetivo && buscarChoque(objetivo, suyas, (m) => m.idFranja === objetivo.idFranja)) {
        throw new ConflictException('No puede tomar esta franja: se cruza con otra que usted ya tiene.');
      }

      // RN-04 — el tope se valida AQUÍ, en el servidor, con la misma regla y el mismo
      // cálculo único (contrato + reparto por días) que el backoffice y el acumulado.
      // Re-tomar una devuelta PROPIA no suma carga (ya la cuenta): no se bloquea.
      if (!devueltaMia) await this.exigirDentroDelTope(qr, idPerson, idFranja, token);

      // Tomarla (o re-tomar una devuelta) la deja TOMADA y limpia el comentario
      // de la jefatura: el motivo de la devolución ya fue atendido.
      await qr.query(
        `UPDATE "academic-schedule".franja_horaria
            SET estado = 'TOMADA', id_docente = $1, comentario_jefatura = NULL, updated_at = NOW()
          WHERE id_franja = $2`,
        [idPerson, idFranja],
      );
      await qr.commitTransaction();
      return { tomada: true };
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }

  /**
   * Rechaza (409) si, con esta franja, el docente quedaría por encima de su tope.
   * Falla cerrado: sin el registro del docente en el RUND no hay tope que
   * verificar, y sin el contrato (503) no hay horas que calcular; en ninguno de
   * los dos casos se deja tomar «a ciegas».
   */
  private async exigirDentroDelTope(q: EjecutorSql, idPerson: string, idFranja: string, token: string | null): Promise<void> {
    const filas: Array<{ vinculacion: string | null; horasAsignables: string | number | null; periodo: string | null }> = await q.query(
      `SELECT d."tipoVinculacion" AS vinculacion, d."horasAsignables" AS "horasAsignables", per.codigo AS periodo
         FROM academic_work_plan."Docente" d
        CROSS JOIN (SELECT ${sqlCodigoPeriodoDeGrupo('(SELECT f.id_grupo FROM "academic-schedule".franja_horaria f WHERE f.id_franja = $2::uuid)')}::text AS codigo) per
        WHERE d."personaId" = $1
        ORDER BY ${sqlOrdenPerfilRund('d', 'per.codigo')}
        LIMIT 1`,
      [idPerson, idFranja],
    );
    if (!filas.length) {
      throw new ForbiddenException('No se pudo verificar su tope de horas: su registro de docente no está en el RUND.');
    }
    const tope = topeDeDocencia(filas[0].vinculacion, filas[0].horasAsignables);
    if (tope <= 0) return; // tope no definido: no hay límite que exceder (igual que en el backoffice)

    const total = await this.docencia.en(q).total(idPerson, filas[0].vinculacion, token, undefined, idFranja);
    const comprometidas = consumoComprometido(await horasComprometidas(q, idPerson, filas[0].periodo));
    if (superaElTope(total + comprometidas, tope)) {
      throw new ConflictException(
        `No puede tomar esta franja: con ella tendría ${total} h de docencia${comprometidas > 0 ? `, más ${comprometidas} h de investigación y extensión,` : ''} y su tope es de ${tope} h.`);
    }
  }

  /**
   * Suelta una franja tomada: TOMADA → PUBLICADA, liberando el id_docente. Solo
   * la puede soltar quien la tomó, y solo si NO está aprobada: una vez la
   * jefatura la aprobó, deshacerla es decisión de la jefatura, no del docente.
   */
  async soltar(idPerson: string, idFranja: string): Promise<{ soltada: true }> {
    // Soltar una asignada sería deshacer la decisión de la decanatura desde el portal.
    if (!tomaDeFranjasHabilitada()) throw new ConflictException(MENSAJE_TOMA_DESHABILITADA);
    const filas = await this.dataSource.query(
      `SELECT estado, id_docente FROM "academic-schedule".franja_horaria WHERE id_franja = $1`,
      [idFranja],
    );
    if (!filas.length) throw new NotFoundException('La franja no existe.');
    const f = filas[0];
    if (f.estado === 'APROBADA') {
      throw new ConflictException('No puede soltar una franja ya aprobada por la jefatura.');
    }
    if (f.estado !== 'TOMADA' || String(f.id_docente) !== String(idPerson)) {
      throw new ConflictException('Solo puede soltar una franja que usted haya tomado.');
    }

    await this.dataSource.query(
      `UPDATE "academic-schedule".franja_horaria
          SET estado = 'PUBLICADA', id_docente = NULL, updated_at = NOW()
        WHERE id_franja = $1`,
      [idFranja],
    );
    return { soltada: true };
  }

  /** Acumulado del docente contra su tope (RN-04). Reusa EFDS-1373; no escribe RUND. */
  acumulado(documento: string, token: string | null): Promise<AcumuladoDocente> {
    return this.acumuladoSvc.consumo(documento, token);
  }
}
