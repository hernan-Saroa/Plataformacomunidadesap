import { BadRequestException, ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, In, Repository } from 'typeorm';
import { PlanTrabajoAcademicoEntity } from '../entities/plan-trabajo-academico.entity';
import { DocenteEntity } from '../entities/docente.entity';
import { PersonaEntity } from '../entities/persona.entity';
import { ProgramaEntity } from '../entities/programa.entity';
import { RundAccesoExternoEntity } from '../entities/rund-acceso-externo.entity';
import { RundMacroDocenteConsultaLogEntity } from '../entities/rund-macro-docente-consulta-log.entity';
import { PtaNotificationsService } from '../notifications/pta-notifications.service';
import { cargarPersonasDocentes } from './macro-docente-personas';
import {
  claveHistorial, leerHistorialRund, normalizarFiltroMacroDocente, opcionesHistorialPeriodo, paginarHistorialPeriodo,
  periodosHistorialRund,
} from './macro-docente-historial';

/** Ruta pública (a través del API Gateway) del endpoint de consulta externa. */
const RUTA_PUBLICA_MACRO_DOCENTE = '/pta/api/v1/pta/macro-docente';

/**
 * REQ-RUND-F020 — Estados de PTA que se consideran "escritura firme": un
 * borrador aún puede cambiar, así que el Macro Docente (historial oficial)
 * solo debe reflejar asignaturas de PTAs que ya pasaron el flujo de
 * aprobación. Misma lista que ESTADOS_PTA_RESTAURABLES_EDICION en
 * pta.service.ts (no se reexporta desde ahí para no acoplar los módulos).
 */
const ESTADOS_PTA_FIRMES_BASE = [
  'APROBADO',
  'APROBADO_DEF',
  'EN_FIRME',
  'RADICADO',
  'EN_EJECUCION',
  'EN_EJECUCIÓN',
  'FINALIZADO',
  'TERMINADO',
];

/**
 * pta.estado se escribe en varias grafías según el flujo ('Aprobado',
 * 'Finalizado', 'Terminado', 'En Firme', 'EN_FIRME'…) y el IN de Postgres
 * distingue mayúsculas. Se expande cada estado a sus grafías (MAYÚSCULA_GUION,
 * MAYÚSCULA con espacio y Título con espacio) para no perder PTAs firmes y
 * conservar el uso del índice idx_pta_estado_periodo.
 */
function expandirEstados(bases: string[]): string[] {
  const variantes = new Set<string>();
  for (const base of bases) {
    const conEspacio = base.replace(/_/g, ' ');
    variantes.add(base);
    variantes.add(conEspacio);
    variantes.add(
      conEspacio
        .toLowerCase()
        .split(' ')
        .map((palabra) => palabra.charAt(0).toUpperCase() + palabra.slice(1))
        .join(' '),
    );
  }
  return [...variantes];
}

const ESTADOS_PTA_FIRMES = expandirEstados(ESTADOS_PTA_FIRMES_BASE);

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export interface MacroDocenteFilters {
  docenteId?: string;
  periodo?: string;
  territorial?: string;
  cetap?: string;
  programa?: string;
  nucleoTematico?: string;
  page?: number;
  limit?: number;
}

export interface HistorialAsignaturaRow {
  docente_id: string;
  docente_nombre: string | null;
  documento_identidad: string | null;
  periodo: string;
  territorial: string | null;
  cetap: string | null;
  programa: string | null;
  nucleo_tematico: string | null;
  asignatura_codigo: string | null;
  asignatura_nombre: string | null;
  horas: number | null;
}

function coalesceString(...values: Array<unknown>): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

@Injectable()
export class MacroDocenteService {
  private readonly logger = new Logger(MacroDocenteService.name);

  constructor(
    @InjectRepository(PlanTrabajoAcademicoEntity)
    private readonly ptaRepo: Repository<PlanTrabajoAcademicoEntity>,
    @InjectRepository(DocenteEntity)
    private readonly docenteRepo: Repository<DocenteEntity>,
    @InjectRepository(PersonaEntity)
    private readonly personaRepo: Repository<PersonaEntity>,
    @InjectRepository(ProgramaEntity)
    private readonly programaRepo: Repository<ProgramaEntity>,
    @InjectRepository(RundAccesoExternoEntity)
    private readonly accesoExternoRepo: Repository<RundAccesoExternoEntity>,
    @InjectRepository(RundMacroDocenteConsultaLogEntity)
    private readonly consultaLogRepo: Repository<RundMacroDocenteConsultaLogEntity>,
    private readonly notifications: PtaNotificationsService,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
  ) {}

  /**
   * REQ-RUND-F020 — Historial nacional de asignaturas dictadas por docente,
   * filtrable por período/territorial/CETAP/programa/núcleo temático.
   *
   * Requiere docenteId y/o periodo: son los únicos filtros que aprovechan
   * los índices existentes de PlanTrabajoAcademico (idx_pta_docente_periodo,
   * idx_pta_estado_periodo). Sin ninguno de los dos habría que recorrer el
   * histórico completo (>72.990 registros) en cada consulta.
   */
  async getHistorial(filters: MacroDocenteFilters): Promise<{
    items: HistorialAsignaturaRow[];
    total: number;
    page: number;
    limit: number;
    pages: number;
  }> {
    if (!filters.docenteId && !filters.periodo) {
      throw new BadRequestException(
        'Para consultar el Macro Docente indique al menos un docente o un período académico.',
      );
    }

    const page = Math.max(1, Number.isSafeInteger(filters.page) ? filters.page! : 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, Number.isSafeInteger(filters.limit) ? filters.limit || DEFAULT_LIMIT : DEFAULT_LIMIT));
    const offset = (page - 1) * limit;
    if (this.dataSource && filters.periodo && !filters.docenteId) {
      const { filas, total } = await paginarHistorialPeriodo(this.dataSource, ESTADOS_PTA_FIRMES, filters, limit, offset);
      const docentes = await this.resolveDocentes(filas.map(fila => fila.docente_id));
      const items = filas.map(({ horas_original, ...fila }) => {
        const docente = docentes.get(fila.docente_id);
        const horas = horas_original == null ? NaN : Number(horas_original);
        return {
          ...fila,
          docente_nombre: docente?.nombreCompleto ?? null,
          documento_identidad: docente?.documento ?? null,
          horas: Number.isFinite(horas) ? horas : null,
        };
      });
      return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
    }
    const rows = await this.buildHistorialRows(filters);
    return { items: rows.slice(offset, offset + limit), total: rows.length, page, limit,
      pages: Math.max(1, Math.ceil(rows.length / limit)) };
  }

  /**
   * REQ-RUND-F022 — Consulta puntual: "¿qué dictó el docente X en el
   * período Y?". Sin paginar: el universo (un docente, un período) es
   * naturalmente pequeño.
   */
  async getConsultaPuntual(docenteId: string, periodo: string): Promise<HistorialAsignaturaRow[]> {
    if (!docenteId || !periodo) {
      throw new BadRequestException('La consulta puntual requiere docenteId y período.');
    }
    return this.buildHistorialRows({ docenteId, periodo });
  }

  /**
   * Catálogo para los filtros de la pantalla: períodos que tienen historial
   * (PTAs firmes) y, acotado a un período y/o docente, los valores distintos
   * de territorial, CETAP, programa y núcleo temático. Sin período ni docente
   * solo devuelve períodos (evita recorrer todo el histórico).
   */
  async getOpciones(filters: { docenteId?: string; periodo?: string }): Promise<{
    periodos: string[];
    territoriales: string[];
    cetaps: string[];
    programas: string[];
    nucleosTematicos: string[];
  }> {
    const periodosRaw = await this.ptaRepo
      .createQueryBuilder('pta')
      .select('pta.periodo', 'periodo')
      .distinct(true)
      .where('pta.estado IN (:...estados)', { estados: ESTADOS_PTA_FIRMES })
      .getRawMany<{ periodo: string | null }>();
    const ordenar = (valores: Array<string | null | undefined>, descendente = false) =>
      [...new Set(valores.map((v) => String(v ?? '').trim()).filter(Boolean))].sort((a, b) =>
        descendente ? b.localeCompare(a, 'es') : a.localeCompare(b, 'es'),
      );
    const periodos = ordenar([...periodosRaw.map((r) => r.periodo), ...(await periodosHistorialRund(this.dataSource))], true);

    if (!filters.docenteId && !filters.periodo) {
      return { periodos, territoriales: [], cetaps: [], programas: [], nucleosTematicos: [] };
    }
    if (this.dataSource && filters.periodo && !filters.docenteId) {
      const opciones = await opcionesHistorialPeriodo(this.dataSource, ESTADOS_PTA_FIRMES, filters.periodo);
      return {
        periodos,
        territoriales: ordenar(opciones.territoriales ?? []),
        cetaps: ordenar(opciones.cetaps ?? []),
        programas: ordenar(opciones.programas ?? []),
        nucleosTematicos: ordenar(opciones.nucleosTematicos ?? []),
      };
    }
    const rows = await this.buildHistorialRows({ docenteId: filters.docenteId, periodo: filters.periodo });
    return {
      periodos,
      territoriales: ordenar(rows.map((r) => r.territorial)),
      cetaps: ordenar(rows.map((r) => r.cetap)),
      programas: ordenar(rows.map((r) => r.programa)),
      nucleosTematicos: ordenar(rows.map((r) => r.nucleo_tematico)),
    };
  }

  private async resolveDocentes(ids: string[]) {
    const docenteIds = [...new Set(ids.filter(Boolean))];
    const docentes = docenteIds.length
      ? await this.docenteRepo.find({ where: { id: In(docenteIds) } })
      : [];
    const personaIds = [...new Set(docentes.map((d) => d.personaId).filter(Boolean))];
    // Fuente vigente: auth.personas. La tabla antigua Persona queda solo como respaldo para registros previos.
    const personasAuth = await cargarPersonasDocentes(this.dataSource, personaIds);
    const personaIdsLegado = personaIds.filter((id) => !personasAuth.has(String(id)));
    const personas = personaIdsLegado.length
      ? await this.personaRepo.find({ where: { id: In(personaIdsLegado) } })
      : [];
    const personaMap = new Map(personas.map((p) => [p.id, p]));

    const docenteMap = new Map<
      string,
      { nombreCompleto: string | null; documento: string | null; nucleoTematico: string | null }
    >();
    for (const docente of docentes) {
      const persona = personaMap.get(docente.personaId);
      const personaAuth = personasAuth.get(String(docente.personaId));
      const nombreCompleto = coalesceString(
        personaAuth?.nombreCompleto,
        [persona?.primer_nombre, persona?.segundo_nombre, persona?.primer_apellido, persona?.segundo_apellido]
          .filter(Boolean)
          .join(' '),
      );
      docenteMap.set(docente.id, {
        nombreCompleto,
        documento: coalesceString(personaAuth?.documento, persona?.identificacion),
        nucleoTematico: coalesceString(docente.nucleoTematico),
      });
    }
    return docenteMap;
  }

  private async buildHistorialRows(filters: MacroDocenteFilters): Promise<HistorialAsignaturaRow[]> {
    const qb = this.ptaRepo
      .createQueryBuilder('pta')
      .where('pta.estado IN (:...estados)', { estados: ESTADOS_PTA_FIRMES });
    if (filters.periodo) qb.andWhere('pta.periodo = :periodo', { periodo: filters.periodo });
    if (filters.docenteId) qb.andWhere('pta.docenteId = :docenteId', { docenteId: filters.docenteId });
    qb.orderBy('pta.periodo', 'DESC');

    const ptas = await qb.getMany();
    // REQ-RUND-F016: también el historial que el PTA escribió en el RUND (sin repetir lo que ya sale de un PTA en firme).
    const delRund = await leerHistorialRund(this.dataSource, filters);
    if (ptas.length === 0 && delRund.length === 0) return [];
    const docenteMap = await this.resolveDocentes([...ptas.map(pta => pta.docenteId), ...delRund.map(fila => fila.docente_id)]);

    // Resolución de programa por id solo quedan como respaldo cuando el PTA
    // no trae el nombre embebido (PTAs legacy). Territorial/CETAP se toman
    // tal cual vienen en el JSON: sus catálogos de id no son unívocos entre
    // el módulo PTA y auth (ver auth.sedes vs academic_work_plan.cetap), así
    // que resolverlos aquí arriesgaría mostrar un nombre equivocado.
    const programaIdsPendientes = new Set<string>();
    for (const pta of ptas) {
      const asignaturas = Array.isArray(pta.datosEstructurados?.asignaturas)
        ? pta.datosEstructurados.asignaturas
        : [];
      for (const asig of asignaturas) {
        const tieneNombre = coalesceString(asig?.programa_nombre_completo, asig?.programa_nombre, asig?.programa?.nombre);
        const programaId = coalesceString(asig?.programa_id, asig?.programaId, asig?.programa?.id);
        if (!tieneNombre && programaId) programaIdsPendientes.add(programaId);
      }
    }
    const programaMap = new Map<string, string>();
    if (programaIdsPendientes.size > 0) {
      const programas = await this.programaRepo.find({ where: { id: In([...programaIdsPendientes]) } });
      for (const programa of programas) programaMap.set(String(programa.id), programa.nombre);
    }

    const rows: HistorialAsignaturaRow[] = [];
    for (const pta of ptas) {
      const docenteInfo = docenteMap.get(pta.docenteId);
      const asignaturas = Array.isArray(pta.datosEstructurados?.asignaturas)
        ? pta.datosEstructurados.asignaturas
        : [];
      for (const asig of asignaturas) {
        const programaId = coalesceString(asig?.programa_id, asig?.programaId, asig?.programa?.id);
        rows.push({
          docente_id: pta.docenteId,
          docente_nombre: docenteInfo?.nombreCompleto || null,
          documento_identidad: docenteInfo?.documento || null,
          periodo: pta.periodo,
          territorial: coalesceString(asig?.territorial_nombre, asig?.territorial?.nombre),
          cetap: coalesceString(asig?.cetap_nombre, asig?.sede_nombre, asig?.cetap?.nombre, asig?.sede?.nombre),
          programa: coalesceString(asig?.programa_nombre_completo, asig?.programa_nombre, asig?.programa?.nombre)
            || (programaId ? programaMap.get(programaId) || null : null),
          nucleo_tematico: docenteInfo?.nucleoTematico || null,
          asignatura_codigo: coalesceString(asig?.codigo, asig?.asignatura_codigo, asig?.codigoAsignatura),
          asignatura_nombre: coalesceString(asig?.nombre, asig?.asignatura_nombre, asig?.nombreAsignatura),
          horas: Number.isFinite(Number(asig?.horas ?? asig?.horasClase ?? asig?.horas_clase))
            ? Number(asig?.horas ?? asig?.horasClase ?? asig?.horas_clase)
            : null,
        });
      }
    }

    const yaListadas = new Set(rows.map(r => claveHistorial(r.docente_id, r.periodo, r.programa, r.asignatura_codigo, r.asignatura_nombre)));
    for (const fila of delRund) {
      const clave = claveHistorial(fila.docente_id, fila.periodo, fila.programa, fila.asignatura_codigo, fila.asignatura_nombre);
      if (yaListadas.has(clave)) continue;
      yaListadas.add(clave);
      const docenteInfo = docenteMap.get(fila.docente_id);
      rows.push({
        docente_id: fila.docente_id,
        docente_nombre: docenteInfo?.nombreCompleto || null,
        documento_identidad: docenteInfo?.documento || null,
        periodo: fila.periodo,
        territorial: fila.territorial,
        cetap: fila.cetap,
        programa: fila.programa,
        nucleo_tematico: fila.nucleo_tematico || docenteInfo?.nucleoTematico || null,
        asignatura_codigo: fila.asignatura_codigo,
        asignatura_nombre: fila.asignatura_nombre,
        horas: null,
      });
    }

    return this.applyPostFilters(rows, filters);
  }

  private applyPostFilters(rows: HistorialAsignaturaRow[], filters: MacroDocenteFilters): HistorialAsignaturaRow[] {
    const territorial = normalizarFiltroMacroDocente(filters.territorial);
    const cetap = normalizarFiltroMacroDocente(filters.cetap);
    const programa = normalizarFiltroMacroDocente(filters.programa);
    const nucleoTematico = normalizarFiltroMacroDocente(filters.nucleoTematico);

    return rows.filter((row) => {
      if (territorial && normalizarFiltroMacroDocente(row.territorial) !== territorial) return false;
      if (cetap && normalizarFiltroMacroDocente(row.cetap) !== cetap) return false;
      if (programa && normalizarFiltroMacroDocente(row.programa) !== programa) return false;
      if (nucleoTematico && normalizarFiltroMacroDocente(row.nucleo_tematico) !== nucleoTematico) return false;
      return true;
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // REQ-RUND-F022 — Acceso externo temporal y controlado
  // ═══════════════════════════════════════════════════════════════

  async crearAccesoExterno(dto: {
    enteNombre: string;
    enteContacto?: string;
    docenteId: string;
    motivo?: string;
    fechaInicio: string;
    fechaFin: string;
  }, otorgadoPor: string): Promise<RundAccesoExternoEntity> {
    if (!dto.enteNombre?.trim()) throw new BadRequestException('El nombre del ente externo es obligatorio.');
    // Cada acceso se limita siempre a un docente puntual (F022): si un ente
    // necesita consultar varios docentes, se le otorgan varios accesos. Evita
    // dejar abierto por accidente todo el histórico nacional a un tercero.
    if (!dto.docenteId?.trim()) {
      throw new BadRequestException('Debe seleccionar el docente al que aplica este acceso externo.');
    }
    const fechaInicio = new Date(dto.fechaInicio);
    const fechaFin = new Date(dto.fechaFin);
    if (Number.isNaN(fechaInicio.getTime()) || Number.isNaN(fechaFin.getTime())) {
      throw new BadRequestException('Fecha de inicio/fin inválida.');
    }
    if (fechaFin <= fechaInicio) {
      throw new BadRequestException('La fecha de fin debe ser posterior a la fecha de inicio.');
    }

    const acceso = this.accesoExternoRepo.create({
      enteNombre: dto.enteNombre.trim(),
      enteContacto: dto.enteContacto?.trim() || null,
      docenteId: dto.docenteId.trim(),
      motivo: dto.motivo?.trim() || null,
      fechaInicio,
      fechaFin,
      activo: true,
      otorgadoPor,
      token: randomUUID(),
    });
    const saved = await this.accesoExternoRepo.save(acceso);
    await this.logConsulta({
      tipoConsulta: 'OTORGAR_ACCESO_EXTERNO',
      actorId: otorgadoPor,
      accesoExternoId: saved.id,
      docenteId: saved.docenteId,
      filtros: { enteNombre: saved.enteNombre, fechaInicio: saved.fechaInicio, fechaFin: saved.fechaFin },
      failClosed: false,
    });

    // Best-effort: si no hay contacto con forma de correo, o notifications-service
    // no responde, esto nunca lanza — el enlace queda disponible para copiar
    // manualmente desde la UI de todos modos.
    this.notifications
      .notifyAccesoExternoOtorgado({
        enteNombre: saved.enteNombre,
        enteContacto: saved.enteContacto,
        path: `${RUTA_PUBLICA_MACRO_DOCENTE}/externo/${saved.token}`,
        fechaFin: saved.fechaFin,
      })
      .catch((error: any) => this.logger.warn(`No se pudo notificar el acceso externo por correo: ${error?.message}`));

    return saved;
  }

  async revocarAccesoExterno(id: string, actorId: string): Promise<RundAccesoExternoEntity> {
    const acceso = await this.accesoExternoRepo.findOne({ where: { id } });
    if (!acceso) throw new BadRequestException('El acceso externo indicado no existe.');
    acceso.activo = false;
    acceso.revokedAt = new Date();
    acceso.revokedBy = actorId;
    const saved = await this.accesoExternoRepo.save(acceso);
    await this.logConsulta({
      tipoConsulta: 'REVOCAR_ACCESO_EXTERNO',
      actorId,
      accesoExternoId: saved.id,
      docenteId: saved.docenteId,
      failClosed: false,
    });
    return saved;
  }

  async listarAccesosExternos(): Promise<RundAccesoExternoEntity[]> {
    return this.accesoExternoRepo.find({ order: { createdAt: 'DESC' } });
  }

  async listarBitacora(limit = 100): Promise<RundMacroDocenteConsultaLogEntity[]> {
    return this.consultaLogRepo.find({ order: { createdAt: 'DESC' }, take: Math.min(500, Math.max(1, limit)) });
  }

  /** Valida vigencia (activo + dentro de fecha_inicio/fecha_fin). Lanza si no es válido. */
  async validarAccesoExterno(token: string): Promise<RundAccesoExternoEntity> {
    const acceso = await this.accesoExternoRepo.findOne({ where: { token } });
    if (!acceso) throw new ForbiddenException('Enlace de acceso externo inválido.');
    if (!acceso.activo) throw new ForbiddenException('Este acceso externo fue revocado.');
    const now = new Date();
    if (now < acceso.fechaInicio || now > acceso.fechaFin) {
      throw new ForbiddenException('Este acceso externo está fuera de su período de vigencia.');
    }
    return acceso;
  }

  /** El acceso externo siempre está acotado a un único docente (ver crearAccesoExterno). */
  async getHistorialParaAccesoExterno(
    acceso: RundAccesoExternoEntity,
    filters: MacroDocenteFilters,
  ) {
    return this.getHistorial({ ...filters, docenteId: acceso.docenteId });
  }

  /**
   * Registra en RundMacroDocenteConsultaLog quién consultó el Macro Docente,
   * con qué filtros y cuántos resultados obtuvo (BR análoga a BR-056, pero
   * a nivel de reporte en lugar de a nivel de un solo docente).
   *
   * Las rutas de consulta internas y externas solicitan failClosed: si no
   * se puede auditar, no entregan datos. Otros eventos operativos pueden
   * seguir usando el modo tolerante sin revelar datos de una consulta.
   */
  async logConsulta(entry: {
    tipoConsulta: string;
    actorId: string;
    roles?: string[];
    accesoExternoId?: string | null;
    docenteId?: string | null;
    periodo?: string | null;
    filtros?: Record<string, any> | null;
    totalResultados?: number | null;
    ip?: string;
    failClosed: boolean;
  }): Promise<void> {
    try {
      const log = this.consultaLogRepo.create({
        tipoConsulta: entry.tipoConsulta,
        actorId: entry.actorId,
        roles: entry.roles || null,
        accesoExternoId: entry.accesoExternoId || null,
        docenteId: entry.docenteId || null,
        periodo: entry.periodo || null,
        filtros: entry.filtros || null,
        totalResultados: entry.totalResultados ?? null,
        ip: entry.ip || null,
      });
      await this.consultaLogRepo.save(log);
    } catch (e: any) {
      this.logger.warn(`[MACRO_DOCENTE_AUDIT] Failed to write log: ${e.message}`);
      if (entry.failClosed) {
        throw new ForbiddenException('No fue posible registrar la auditoría de esta consulta; inténtelo de nuevo.');
      }
    }
  }
}
