import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { comoLiberarla, estadoEnPalabras, YA_EN_EL_PTA } from '../concertacion/mensajes';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository, type EntityManager } from 'typeorm';

import { esSinAula, GrupoEntity, MODALIDADES_GRUPO, TIPOS_OFERTA, type ModalidadGrupo, type TipoOferta } from './grupo.entity.js';
import { parsearPeriodo, type RefPeriodo } from '../periodos/periodo-ref.js';
import { siguienteNumeroGrupo } from './numeracion-grupo.js';
import { AsignaturaCatalogoEntity } from '../catalogo/entities/asignatura.readonly.entity.js';
import {
  aulasQueNoCoinciden, estadoOfertasCetap, ofertasCetapDe, validarOfertaDelGrupo,
  type EstadoOfertasCetap, type OfertaCetap,
} from './oferta-cetap.js';
import { tomarTurnoDeDocentes } from '../comun/en-transaccion.js';
import { cicloDelPeriodo } from '../horarios/choque.js';

export interface CrearGrupoDto {
  idAsignatura: string;
  /** `idPeriodo` de GET /periodos: de plataforma (número) o legado (UUID). */
  idPeriodo?: string | null;
  /** Solo en periodos de plataforma: la oferta es del grupo (EFDS-2328). */
  tipoOferta?: TipoOferta;
  idDocente?: string | null;
  cupoMaximo?: number;
  observaciones?: string | null;
  /** Cantidad de grupos a crear de una vez (AC-01). Por defecto 1. */
  cantidad?: number;
  /** Oferta CETAP donde se dicta (EFDS-2315). Opcional al crear; sin ella no se concerta. */
  idOfertaCetap?: string | number | null;
  /** Presencial (por defecto) o virtual: horario opcional, lo define el docente (063). */
  modalidad?: ModalidadGrupo;
  /**
   * Número explícito del grupo (carga por plantilla y copia de otro periodo). Solo con
   * cantidad 1; si ya existe en (asignatura, periodo, oferta) se rechaza: no se renumera.
   */
  numeroGrupo?: number;
}

function validarModalidad(m: unknown): ModalidadGrupo {
  if (m === undefined || m === null) return 'presencial';
  if (!MODALIDADES_GRUPO.includes(m as ModalidadGrupo)) {
    throw new BadRequestException("La modalidad del grupo debe ser 'presencial', 'virtual' o 'distancia'.");
  }
  return m as ModalidadGrupo;
}

/** Dónde vive el grupo según su periodo; `null` = sin periodo. */
function ubicacion(ref: RefPeriodo | null, tipoOferta?: TipoOferta) {
  if (!ref) return { idPeriodo: null, idPeriodoAcademico: null, tipoOferta: null };
  if (ref.modelo === 'legado') return { idPeriodo: ref.id, idPeriodoAcademico: null, tipoOferta: null };
  return { idPeriodo: null, idPeriodoAcademico: ref.id, tipoOferta: tipoOferta ?? 'periodo_regular' };
}

export interface ActualizarGrupoDto {
  /** Oferta CETAP donde se dicta (EFDS-2315); null la quita. */
  idOfertaCetap?: string | number | null;
  /** Cambiar a virtual exige que ninguna sesión sea presencial ni tenga aula. */
  modalidad?: ModalidadGrupo;
  idDocente?: string | null;
  cupoMaximo?: number;
  estado?: string;
  observaciones?: string | null;
}

/** Docente del grupo, visto desde sus sesiones (QA-06): `grupo.id_docente` es un campo antiguo que ya no se llena. */
export interface DocentesDelGrupo {
  docentes: string[];
  sesiones: number;
  sesionesSinDocente: number;
}

/** Qué se pierde al eliminar un grupo, y si se puede (QA-02). */
export interface ImpactoEliminacionGrupo {
  idGrupo: string;
  numeroGrupo: number;
  asignatura: string;
  codigoAsignatura: string | null;
  periodo: string | null;
  modalidad: string;
  sesiones: number;
  docentes: string[];
  publicadas: number;
  eliminable: boolean;
  motivo: string | null;
  requiereConfirmacion: boolean;
}

@Injectable()
export class GruposService {
  private readonly logger = new Logger(GruposService.name);

  constructor(
    @InjectRepository(GrupoEntity)
    private readonly grupoRepo: Repository<GrupoEntity>,
    @InjectRepository(AsignaturaCatalogoEntity)
    private readonly asignaturaRepo: Repository<AsignaturaCatalogoEntity>,
  ) {}

  /**
   * Crea uno o varios grupos para una asignatura (AC-01).
   *
   * Los números se calculan sobre los ya existentes en (asignatura, periodo)
   * usando la estrategia aislada, de modo que la regla de numeración pueda
   * cambiar sin tocar este método (B-4).
   */
  async crear(dto: CrearGrupoDto): Promise<GrupoEntity[]> {
    const cantidad = Number(dto.cantidad ?? 1);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) {
      throw new BadRequestException('La cantidad de grupos debe ser un entero entre 1 y 20.');
    }

    // La asignatura es del catálogo: se valida su existencia antes de crear, para
    // dar un error legible en vez de dejar que reviente la FK.
    const asignatura = await this.asignaturaRepo.findOne({
      where: { id: String(dto.idAsignatura) },
    });
    if (!asignatura) throw new NotFoundException('La asignatura no existe en el catálogo.');

    const ref = dto.idPeriodo ? parsearPeriodo(dto.idPeriodo) : null;
    if (dto.idPeriodo && !ref) throw new BadRequestException('El periodo no es válido.');
    if (dto.tipoOferta !== undefined && !TIPOS_OFERTA.includes(dto.tipoOferta)) {
      throw new BadRequestException(`La oferta debe ser una de: ${TIPOS_OFERTA.join(', ')}.`);
    }
    const modalidad = validarModalidad(dto.modalidad);
    const donde = ubicacion(ref, dto.tipoOferta);
    const oferta = dto.idOfertaCetap != null
      ? await validarOfertaDelGrupo(this.grupoRepo.manager, dto.idOfertaCetap,
        { idAsignatura: String(dto.idAsignatura), idPeriodoAcademico: donde.idPeriodoAcademico })
      : null;

    // Numeración por asignatura, periodo y oferta (índice de la migración 036).
    const existentes = await this.grupoRepo.find({
      where: {
        idAsignatura: String(dto.idAsignatura),
        idPeriodo: (donde.idPeriodo ?? IsNull()) as any,
        idPeriodoAcademico: (donde.idPeriodoAcademico ?? IsNull()) as any,
        ...(donde.tipoOferta ? { tipoOferta: donde.tipoOferta } : {}),
      },
      select: ['numeroGrupo'],
    });
    const numeros = existentes.map((g) => g.numeroGrupo);

    if (dto.numeroGrupo !== undefined && dto.numeroGrupo !== null) {
      const n = Number(dto.numeroGrupo);
      if (cantidad !== 1) throw new BadRequestException('Un número de grupo explícito solo se usa al crear un grupo.');
      if (!Number.isInteger(n) || n < 1 || n > 999) throw new BadRequestException('El número de grupo debe ser un entero entre 1 y 999.');
      if (numeros.includes(n)) throw new ConflictException(`El grupo ${n} ya existe para esta asignatura en el periodo.`);
    }

    const creados: GrupoEntity[] = [];
    for (let i = 0; i < cantidad; i += 1) {
      const numero = dto.numeroGrupo != null ? Number(dto.numeroGrupo) : siguienteNumeroGrupo(numeros);
      numeros.push(numero);
      creados.push(
        this.grupoRepo.create({
          idAsignatura: String(dto.idAsignatura),
          idPeriodo: donde.idPeriodo,
          idPeriodoAcademico: donde.idPeriodoAcademico,
          tipoOferta: donde.tipoOferta,
          numeroGrupo: numero,
          idDocente: dto.idDocente ?? null,
          cupoMaximo: dto.cupoMaximo ?? 30,
          // Explícito, no heredado del default de columna: así el estado inicial
          // no depende de la semántica de create() del ORM.
          estado: 'PROGRAMADO',
          observaciones: dto.observaciones ?? null,
          idOfertaCetap: oferta?.idOfertaCetap ?? null,
          modalidad,
        }),
      );
    }
    return this.grupoRepo.save(creados);
  }

  /** Grupos de una asignatura, en orden de numeración. */
  listarPorAsignatura(idAsignatura: string, idPeriodo?: string): Promise<GrupoEntity[]> {
    // Con periodo, solo los grupos de ESE periodo: un grupo creado en 2027-1 no
    // debe aparecer al programar 2026-1. Sin periodo, todos (compatibilidad).
    const where: any = { idAsignatura: String(idAsignatura) };
    if (idPeriodo) {
      const ref = parsearPeriodo(idPeriodo);
      if (!ref) return Promise.resolve([]);
      if (ref.modelo === 'plataforma') where.idPeriodoAcademico = ref.id;
      else { where.idPeriodo = ref.id; where.idPeriodoAcademico = IsNull(); }
    }
    return this.grupoRepo.find({ where, order: { numeroGrupo: 'ASC' } });
  }

  /**
   * Los grupos con sus docentes REALES (QA-06). El docente vive en la franja, y en `asignacion_docente` cuando
   * el grupo entero es de uno solo —incluido el virtual que aún no tiene horario—.
   */
  async listarConDocentes(idAsignatura: string, idPeriodo?: string): Promise<Array<GrupoEntity & DocentesDelGrupo>> {
    const grupos = await this.listarPorAsignatura(idAsignatura, idPeriodo);
    if (!grupos.length) return [];
    const filas: Array<{ idGrupo: string } & DocentesDelGrupo> = await this.grupoRepo.query(
      `SELECT g.id_grupo::text AS "idGrupo",
              (SELECT COUNT(*)::int FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo) AS sesiones,
              (SELECT COUNT(*)::int FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo AND f.id_docente IS NULL) AS "sesionesSinDocente",
              ARRAY(SELECT p.nom_largo FROM auth.personas p WHERE p.id_person IN (${SQL_DOCENTES_DEL_GRUPO}) ORDER BY p.nom_largo) AS docentes
         FROM "academic-schedule".grupo g WHERE g.id_grupo = ANY($1::uuid[])`, [grupos.map((g) => g.idGrupo)]);
    const porId = new Map(filas.map((f) => [f.idGrupo, f]));
    return grupos.map((g) => {
      const f = porId.get(g.idGrupo);
      return Object.assign(g, { docentes: f?.docentes ?? [], sesiones: f?.sesiones ?? 0, sesionesSinDocente: f?.sesionesSinDocente ?? 0 });
    });
  }

  async obtener(idGrupo: string): Promise<GrupoEntity> {
    const grupo = await this.grupoRepo.findOne({ where: { idGrupo } });
    if (!grupo) throw new NotFoundException('Grupo no encontrado.');
    return grupo;
  }

  /** El grupo con las fechas de su periodo: el horario limita el ciclo con ellas (QA-05). */
  async obtenerConPeriodo(idGrupo: string): Promise<GrupoEntity & { periodoInicio: string | null; periodoFin: string | null }> {
    const grupo = await this.obtener(idGrupo);
    const ref = parsearPeriodo(grupo.idPeriodoAcademico ?? grupo.idPeriodo);
    const p = ref ? await cicloDelPeriodo(this.grupoRepo.manager, ref) : null;
    return Object.assign(grupo, { periodoInicio: p?.cicloInicio ?? null, periodoFin: p?.cicloFin ?? null });
  }

  /**
   * Actualiza SOLO los campos propios del grupo (AC-02: aislamiento).
   *
   * No se permite mover un grupo de asignatura ni renumerarlo: eso cambiaría la
   * identidad de una oferta ya publicada. `id_asignatura` y `numero_grupo` no
   * son editables por diseño.
   */
  async actualizar(idGrupo: string, dto: ActualizarGrupoDto): Promise<GrupoEntity> {
    const grupo = await this.obtener(idGrupo);
    if (dto.idOfertaCetap !== undefined) {
      if (dto.idOfertaCetap === null) {
        grupo.idOfertaCetap = null;
      } else {
        const oferta = await validarOfertaDelGrupo(this.grupoRepo.manager, dto.idOfertaCetap, grupo);
        // Un grupo presencial ya tiene aulas: deben ser del CETAP de la oferta.
        const otras = await aulasQueNoCoinciden(this.grupoRepo.manager, idGrupo, oferta.cetap.codigo);
        if (otras.length) {
          throw new BadRequestException(
            `Las aulas ${otras.join(', ')} del grupo no son del CETAP ${oferta.cetap.codigo} (${oferta.cetap.nombre}).`);
        }
        grupo.idOfertaCetap = oferta.idOfertaCetap;
      }
    }
    if (dto.modalidad !== undefined) {
      const modalidad = validarModalidad(dto.modalidad);
      if (esSinAula(modalidad) && !esSinAula(grupo.modalidad)) {
        const presenciales = await this.grupoRepo.query(
          `SELECT 1 FROM "academic-schedule".franja_horaria
            WHERE id_grupo = $1 AND (tipo_sesion = 'presencial' OR aula_codigo IS NOT NULL) LIMIT 1`, [idGrupo]);
        if (presenciales.length) {
          throw new BadRequestException(
            `El grupo tiene sesiones presenciales o con aula: quítelas antes de volverlo ${modalidad === 'distancia' ? 'a distancia' : 'virtual'}.`);
        }
      }
      grupo.modalidad = modalidad;
    }
    if (dto.idDocente !== undefined) grupo.idDocente = dto.idDocente;
    if (dto.cupoMaximo !== undefined) {
      if (!Number.isInteger(dto.cupoMaximo) || dto.cupoMaximo < 1) {
        throw new BadRequestException('El cupo máximo debe ser un entero positivo.');
      }
      grupo.cupoMaximo = dto.cupoMaximo;
    }
    if (dto.estado !== undefined) grupo.estado = dto.estado;
    if (dto.observaciones !== undefined) grupo.observaciones = dto.observaciones;
    return this.grupoRepo.save(grupo);
  }

  /**
   * Ofertas CETAP elegibles para un grupo de la asignatura en un periodo de
   * plataforma: las del programa de la asignatura en ese periodo, activas.
   * Un periodo legado no tiene ofertas CETAP.
   */
  async ofertasCetap(idAsignatura: string, idPeriodo: string): Promise<OfertaCetap[]> {
    const ref = parsearPeriodo(idPeriodo);
    if (!ref) throw new BadRequestException('El periodo no es válido.');
    if (ref.modelo !== 'plataforma') return [];
    return ofertasCetapDe(this.grupoRepo.manager, String(idAsignatura), String(ref.id));
  }

  /**
   * Por qué el selector de ofertas CETAP está vacío (o incompleto) para esta asignatura y este
   * periodo. Un periodo legado no tiene ofertas por CETAP: se dice, no se deja un selector mudo.
   */
  async estadoOfertasCetap(idAsignatura: string, idPeriodo: string): Promise<EstadoOfertasCetap> {
    const ref = parsearPeriodo(idPeriodo);
    if (!ref) throw new BadRequestException('El periodo no es válido.');
    if (ref.modelo !== 'plataforma') {
      return {
        periodoModelo: 'legado', periodoCodigo: null, programa: null, ofertasDelPeriodo: 0, ofertasDelPrograma: 0,
        cetapsCatalogo: 0, sinTerritorial: 0, unicaSede: false,
        motivo: 'El periodo seleccionado es del modelo anterior (legado) y no tiene ofertas por CETAP. Seleccione un periodo de la plataforma.',
      };
    }
    return estadoOfertasCetap(this.grupoRepo.manager, String(idAsignatura), String(ref.id));
  }

  /** Lo que la pantalla muestra antes de confirmar. Es el MISMO cálculo que decide en `eliminar`. */
  impactoEliminacion(idGrupo: string): Promise<ImpactoEliminacionGrupo> {
    return this.calcularImpacto(this.grupoRepo.manager, idGrupo);
  }

  private async calcularImpacto(q: Pick<EntityManager, 'query'>, idGrupo: string): Promise<ImpactoEliminacionGrupo> {
    const [g] = await q.query(
      `SELECT g.id_grupo::text AS "idGrupo", g.numero_grupo AS "numeroGrupo", g.modalidad, a.nombre AS asignatura, a.codigo AS "codigoAsignatura",
              COALESCE(pa.codigo, pp.codigo) AS periodo,
              (SELECT COUNT(*)::int FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo) AS sesiones,
              (SELECT COUNT(*)::int FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo AND f.estado = 'PUBLICADA') AS publicadas,
              ARRAY(SELECT p.nom_largo FROM auth.personas p WHERE p.id_person IN (${SQL_DOCENTES_DEL_GRUPO}) ORDER BY p.nom_largo) AS docentes,
              EXISTS (SELECT 1 FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo AND f.estado = 'APROBADA') AS aprobada,
              (SELECT c.estado FROM "academic-schedule".concertacion_docencia c, jsonb_array_elements(c.franjas) e
                WHERE c.estado IN ('ENVIADA', 'REVISADA', 'POR_ACEPTAR', 'ACEPTADA', 'APROBADA')
                  AND e->>'idFranja' IN (SELECT f.id_franja::text FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo)
                ORDER BY c.estado IN ('ACEPTADA', 'APROBADA') DESC LIMIT 1) AS concertacion
         FROM "academic-schedule".grupo g
         LEFT JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
         LEFT JOIN academic_work_plan.periodo_academico pa ON pa.id = g.id_periodo_academico
         LEFT JOIN "academic-schedule".periodo_programacion pp ON pp.id_periodo = g.id_periodo
        WHERE g.id_grupo = $1`, [idGrupo]);
    if (!g) throw new NotFoundException('Grupo no encontrado.');
    const { aprobada, concertacion, ...datos } = g;
    const motivo = aprobada || ['ACEPTADA', 'APROBADA'].includes(concertacion)
      ? `El grupo ${g.numeroGrupo} no se puede eliminar. ${YA_EN_EL_PTA}`
      : concertacion
        ? `El grupo ${g.numeroGrupo} no se puede eliminar: su programación está ${estadoEnPalabras(concertacion)}. ${comoLiberarla(concertacion)}`
        : null;
    return { ...datos, eliminable: !motivo, motivo, requiereConfirmacion: datos.sesiones > 0 || datos.docentes.length > 0 };
  }

  /**
   * Elimina el grupo con sus sesiones y su asignación (ON DELETE CASCADE): son suyas. QA-02: se borraba con un
   * clic, con docente y todo. El servidor protege lo que está en concertación o aprobado y, si el grupo ya
   * tiene horario o docente, exige la confirmación explícita. Queda auditado con lo que había.
   */
  async eliminar(idGrupo: string, opciones: { confirmar?: boolean } = {}, actor: { idUser: string | null } = { idUser: null }): Promise<{ eliminado: true }> {
    const impacto = await this.grupoRepo.manager.transaction(async (m) => {
      const docentes: Array<{ id: string }> = await m.query(
        `SELECT p.id_person::text AS id FROM auth.personas p, "academic-schedule".grupo g WHERE g.id_grupo = $1 AND p.id_person IN (${SQL_DOCENTES_DEL_GRUPO})`, [idGrupo]);
      // Nadie asigna, programa ni mueve las fechas de este grupo mientras se decide.
      await tomarTurnoDeDocentes(m, docentes.map((d) => d.id), idGrupo);
      await m.query(`SELECT 1 FROM "academic-schedule".grupo WHERE id_grupo = $1 FOR UPDATE`, [idGrupo]);
      const actual = await this.calcularImpacto(m, idGrupo); // 404 si otro lo eliminó antes
      if (!actual.eliminable) {
        throw new ConflictException({ statusCode: 409, code: 'GRUPO_EN_CONCERTACION', message: actual.motivo, impacto: actual });
      }
      if (actual.requiereConfirmacion && opciones.confirmar !== true) {
        throw new ConflictException({ statusCode: 409, code: 'CONFIRMAR_ELIMINACION', impacto: actual,
          message: `El grupo ${actual.numeroGrupo} tiene ${actual.sesiones} sesión(es)${actual.docentes.length ? ` y docente asignado (${actual.docentes.join(', ')})` : ''}: confirme para eliminarlo.` });
      }
      await m.query(`DELETE FROM "academic-schedule".grupo WHERE id_grupo = $1`, [idGrupo]);
      return actual;
    });
    await this.auditarEliminacion(impacto, actor.idUser);
    return { eliminado: true };
  }

  /** Auditoría en el audit-service; si no responde, queda en el log (el grupo ya se eliminó). */
  private async auditarEliminacion(impacto: ImpactoEliminacionGrupo, idUser: string | null): Promise<void> {
    const ruta = '/programacion-academica/api/v1/grupos';
    try {
      const res = await fetch(`${process.env.AUDIT_SERVICE_URL || 'http://audit-service:3011'}/logs`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'DELETE', url: ruta, path: ruta, module: 'academic-schedule', submodule: 'grupos', action: 'eliminar_grupo',
          statusCode: 200, responseTimeMs: 0, entityName: 'grupo', entityId: impacto.idGrupo, previousData: impacto, newData: { eliminado: true, usuario: idUser } }),
      });
      if (!res.ok) throw new Error(`audit-service respondió ${res.status}`);
    } catch (e: any) {
      this.logger.error(`No se pudo registrar la auditoría de eliminar_grupo ${impacto.idGrupo}: ${e?.message ?? e}`);
    }
  }
}

/** Docentes del grupo `g`: los de sus franjas y el de su asignación. */
const SQL_DOCENTES_DEL_GRUPO = `SELECT f.id_docente FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo
  UNION SELECT ad.id_docente FROM "academic-schedule".asignacion_docente ad WHERE ad.id_grupo = g.id_grupo`;
