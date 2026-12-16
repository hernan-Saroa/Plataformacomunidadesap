import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual, ILike, DataSource } from 'typeorm';
import { Auditoria, TipoAuditoria, FaseAuditoria, PrioridadAuditoria, RiesgoKanban, EstadoKanban, TipoKanban } from './entities/auditoria.entity';
import { CreateAuditoriaDto } from './dto/create-auditoria.dto';
import { UpdateAuditoriaDto } from './dto/update-auditoria.dto';
import { CreateNotaDto } from './dto/create-nota.dto';
import { UpdateNotaDto } from './dto/update-nota.dto';
import { SolicitarAmpliacionPlazoDto } from './dto/solicitar-ampliacion-plazo.dto';
import { ActualizarResultadosAuditoriaDto } from './dto/actualizar-resultados-auditoria.dto';
import { AprobarAmpliacionPlazoDto } from './dto/aprobar-ampliacion-plazo.dto';
import { RechazarAmpliacionPlazoDto } from './dto/rechazar-ampliacion-plazo.dto';
import { ObjetivoAuditoria } from './entities/objetivo-auditoria.entity';
import { EquipoAuditor } from './entities/equipo-auditor.entity';
import { NotaAuditoria } from './entities/nota-auditoria.entity';
import { HistorialAuditoria, TipoEvento } from './entities/historial-auditoria.entity';
import { AuditoriaTerritorialInfo } from './entities/auditoria-territorial-info.entity';
import { AuditoriaEspecialInfo } from './entities/auditoria-especial-info.entity';
import { CriterioAuditoria } from './entities/criterio-auditoria.entity';
import { Documento } from '../documentos/entities/documento.entity';
import { AuditoriaKanbanDto, PersonaDto, ObjetivoDto } from './dto/auditoria-kanban.dto';
import { NotificacionesService, AdjuntoCorreo } from '../notificaciones/notificaciones.service';
import { TipoNotificacion, PrioridadNotificacion, CanalNotificacion } from '../notificaciones/entities/notificacion.entity';
import { ConfiguracionesProfesionalesOCIGService } from '../configuraciones/configuraciones-profesionales-ocig.service';
import { ROL_OCIG_JEFE, variantesRolOcigOperativo } from '../configuraciones/roles-ocig-operativos.constants';
import { PLAZO_PLAN_POR_DEFECTO, fechaLimitePlanMejoramiento } from './plazo-plan-mejoramiento';

const COLOMBIA_TIME_ZONE = 'America/Bogota';

function getFechaHoraColombia(): { fecha: Date; hora: string } {
  const ahora = new Date();
  const fechaString = new Intl.DateTimeFormat('en-CA', {
    timeZone: COLOMBIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
  const hora = new Intl.DateTimeFormat('en-GB', {
    timeZone: COLOMBIA_TIME_ZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(ahora);
  const [year, month, day] = fechaString.split('-').map(Number);

  return { fecha: new Date(year, month - 1, day, 12), hora };
}


export interface ConflictoDisponibilidadEquipoAuditor {
  personaId: string;
  personaNombre: string;
  auditoriaId: string;
  auditoriaCodigo: string;
  auditoriaNombre: string;
  fechaInicio: string;
  fechaFin: string;
}

export interface DisponibilidadEquipoAuditorResponse {
  disponible: boolean;
  conflictos: ConflictoDisponibilidadEquipoAuditor[];
  mensaje?: string;
}

@Injectable()
export class AuditoriasService {
  constructor(
    @InjectRepository(Auditoria)
    private readonly auditoriaRepository: Repository<Auditoria>,
    @InjectRepository(ObjetivoAuditoria)
    private readonly objetivoRepository: Repository<ObjetivoAuditoria>,
    @InjectRepository(EquipoAuditor)
    private readonly equipoRepository: Repository<EquipoAuditor>,
    @InjectRepository(NotaAuditoria)
    private readonly notaRepository: Repository<NotaAuditoria>,
    @InjectRepository(HistorialAuditoria)
    private readonly historialRepository: Repository<HistorialAuditoria>,
    @InjectRepository(AuditoriaTerritorialInfo)
    private readonly territorialInfoRepository: Repository<AuditoriaTerritorialInfo>,
    @InjectRepository(AuditoriaEspecialInfo)
    private readonly especialInfoRepository: Repository<AuditoriaEspecialInfo>,
    @InjectRepository(CriterioAuditoria)
    private readonly criterioRepository: Repository<CriterioAuditoria>,
    @InjectRepository(Documento)
    private readonly documentoRepository: Repository<Documento>,
    private readonly dataSource: DataSource,
    private readonly notificacionesService: NotificacionesService,
    private readonly profesionalesOCIGService: ConfiguracionesProfesionalesOCIGService,
  ) {}

  /**
   * Valida si un string es un UUID válido
   */
  private isValidUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  /**
   * Traduce el usuario autenticado (auth.user.id_user, que viaja en el token) a
   * su persona (auth.personas.id_person). Si ya es una persona, la devuelve; si
   * no se encuentra, devuelve null para no romper la llave foránea.
   */
  private async resolverPersonaDeUsuario(usuarioId?: string | null): Promise<string | null> {
    if (!usuarioId || !this.isValidUUID(String(usuarioId))) return null;
    try {
      const rows = await this.auditoriaRepository.query(
        `SELECT p.id_person
           FROM auth.personas p
          WHERE p.id_person = $1::uuid
         UNION ALL
         SELECT u.id_person
           FROM auth."user" u
          WHERE u.id_user = $1::uuid AND u.id_person IS NOT NULL
         LIMIT 1`,
        [usuarioId],
      );
      return rows?.[0]?.id_person ? String(rows[0].id_person) : null;
    } catch (error) {
      console.error('[AuditoriasService] No se pudo resolver la persona del usuario:', error);
      return null;
    }
  }

  /** Lo que el Programa Anual imprime de una auditoría (EFDS-1919). */
  private datosImpresosPrograma(a: Partial<Auditoria>) {
    const fecha = (valor?: Date | string | null) => (valor ? this.serializeDate(valor) : null);
    const tipo = `${a.tipo || ''} ${a.tipoKanban || ''}`.toLowerCase();
    return {
      vigencia: a.planAnualVigencia ?? (a.fechaInicio ? Number(this.serializeDate(a.fechaInicio).slice(0, 4)) : null),
      enPrograma: a.activa !== false && a.archivada !== true,
      nombre: String(a.nombre || '').replace(/\([^)]*\)/g, '').trim(),
      tipo: tipo.includes('especial') ? 'Especial' : tipo.includes('territorial') ? 'Territorial' : 'Regular',
      responsable: [a.responsableAreaNombre, a.responsable, a.responsableAreaEmail].map((v) => v || '').join('|'),
      fechaInicio: fecha(a.fechaInicio),
      fechaFinPlaneacion: fecha(a.fechaFinPlaneacion),
      fechaInicioEjecucion: fecha(a.fechaInicioEjecucion),
      fechaFinEjecucion: fecha(a.fechaFinEjecucion),
      fechaInicioComunicacion: fecha(a.fechaInicioComunicacion),
      fechaFin: fecha(a.fechaFin),
      semanasExcluidas: [...(a.semanasExcluidas || [])].sort().join(','),
      unidadesAuditables: (a.unidadesAuditables || []).join('; ') || null,
      dependenciasAuditadas: (a.dependenciasAuditadas || []).join('; ') || null,
    };
  }

  /**
   * Mapea id_tercero (bigint) a id_person (UUID) de auth.personas
   * Si ya viene id_person (UUID), se valida y se devuelve tal cual.
   * La migración 159 cambió las FKs de control_interno a usar id_person
   */
  private async mapIdTerceroToIdPerson(idTercero: number | string): Promise<string | null> {
    try {
      if (typeof idTercero === 'string' && this.isValidUUID(idTercero)) {
        const check = await this.auditoriaRepository.query(
          `SELECT id_person FROM auth.personas WHERE id_person = $1::uuid`,
          [idTercero],
        );
        if (check?.length > 0 && check[0].id_person) {
          return String(check[0].id_person);
        }

        // Buscar si es el ID de un registro en control_interno.configuracion_profesionales_ocig
        try {
          const cfg = await this.auditoriaRepository.query(
            `SELECT id_tercero FROM control_interno.configuracion_profesionales_ocig WHERE id = $1::uuid`,
            [idTercero],
          );
          if (cfg?.length > 0 && cfg[0].id_tercero) {
            return this.mapIdTerceroToIdPerson(cfg[0].id_tercero);
          }
        } catch (_) {}

        console.warn('[mapIdTerceroToIdPerson] UUID no encontrado en auth.personas ni en profesionales OCI:', idTercero);
        return null;
      }

      const idTerceroNum = typeof idTercero === 'string' ? parseInt(idTercero, 10) : idTercero;
      if (isNaN(idTerceroNum) || idTerceroNum <= 0) {
        console.warn('[mapIdTerceroToIdPerson] id_tercero inválido:', idTercero);
        return null;
      }
      
      const result = await this.auditoriaRepository.query(
        `SELECT id_person FROM auth.personas WHERE id_tercero = $1`,
        [idTerceroNum]
      );
      
      if (result && result.length > 0 && result[0].id_person) {
        console.log(`[mapIdTerceroToIdPerson] ${idTerceroNum} → ${result[0].id_person}`);
        return result[0].id_person;
      }
      
      console.warn(`[mapIdTerceroToIdPerson] No se encontró id_person para id_tercero=${idTerceroNum}`);
      return null;
    } catch (error) {
      console.error('[mapIdTerceroToIdPerson] Error:', error);
      return null;
    }
  }

  /**
   * Parsea una fecha string (YYYY-MM-DD) o Date a Date sin conversión de zona horaria
   * Esto evita que las fechas se desplacen por diferencias de zona horaria
   */
  private parseDateOnly(dateInput: string | Date): Date {
    // Si ya es un Date, retornarlo directamente
    if (dateInput instanceof Date) {
      return dateInput;
    }
    
    // Si la fecha viene en formato YYYY-MM-DD, parsearla manualmente
    // para evitar conversión de zona horaria
    const parts = dateInput.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1; // Los meses en JS son 0-indexed
      const day = parseInt(parts[2], 10);
      // Crear fecha en hora local (no UTC) para evitar desplazamientos
      return new Date(year, month, day);
    }
    // Fallback: usar new Date normal si el formato no es el esperado
    return new Date(dateInput);
  }

  /**
   * Genera un código único para la auditoría en formato AUD-YYYY-###
   */
  private async generarCodigo(yearParam?: number): Promise<string> {
    const year = yearParam || new Date().getFullYear();
    const prefix = `AUD-${year}-`;

    // Buscar el último código del año
    const ultimaAuditoria = await this.auditoriaRepository
      .createQueryBuilder('auditoria')
      .where('auditoria.codigo LIKE :prefix', { prefix: `${prefix}%` })
      .orderBy('auditoria.codigo', 'DESC')
      .getOne();

    let nextNumber = 1;
    if (ultimaAuditoria) {
      const lastNumber = parseInt(ultimaAuditoria.codigo.split('-')[2], 10);
      nextNumber = lastNumber + 1;
    }

    return `${prefix}${String(nextNumber).padStart(3, '0')}`;
  }

  /**
   * Obtiene el id_tercero (bigint) desde el UUID del usuario
   * El UUID está en auth.user.id_user y la referencia directa está en auth.user.id_tercero
   */
  private async getUserIdTerceroFromUUID(userUUID: string): Promise<number | null> {
    try {
      // auth.user tiene el UUID (columna 'id_user') e 'id_tercero' que referencia a auth.personas.id_tercero
      const result = await this.dataSource.query(
        'SELECT id_tercero FROM auth."user" WHERE id_user = $1',
        [userUUID]
      );
      
      if (result && result.length > 0) {
        return Number(result[0].id_tercero);
      }
      
      return null;
    } catch (error) {
      console.error('Error al obtener id_tercero desde UUID:', error);
      return null;
    }
  }

  /**
   * Serializa una fecha Date o string a string YYYY-MM-DD para evitar problemas de zona horaria
   */
  private serializeDate(date: Date | string): string {
    
    // Si ya es un string en formato YYYY-MM-DD, devolverlo directamente
    if (typeof date === 'string') {
      // Si viene como ISO string (ej: "2024-12-29T00:00:00.000Z"), extraer solo la fecha
      const dateOnly = date.split('T')[0];
      
      // Validar formato YYYY-MM-DD
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
        return dateOnly;
      }
      // Si no tiene el formato esperado, intentar parsearlo
      const parsed = new Date(date);
      if (!isNaN(parsed.getTime())) {
        const year = parsed.getUTCFullYear();
        const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
        const day = String(parsed.getUTCDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
      return date; // Fallback: devolver el string original
    }
    
    // Si es un objeto Date
    if (date instanceof Date && !isNaN(date.getTime())) {
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      const day = String(date.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    
    // Fallback: convertir a string y extraer fecha
    const dateStr = String(date);
    const dateOnly = dateStr.split('T')[0];
    return dateOnly || dateStr;
  }

  private async resolverEquipoAuditorIds(equipoAuditores?: Array<string | number>): Promise<string[]> {
    const ids = equipoAuditores || [];
    if (!Array.isArray(ids) || ids.length === 0) return [];

    const resueltos = await Promise.all(
      ids
        .filter((personaId) => personaId !== undefined && personaId !== null && String(personaId).trim().length > 0)
        .map((personaId) => this.mapIdTerceroToIdPerson(personaId)),
    );

    return Array.from(new Set(resueltos.filter((personaId): personaId is string => !!personaId)));
  }

  private construirMensajeConflictosEquipoAuditor(conflictos: ConflictoDisponibilidadEquipoAuditor[]): string {
    const nombres = Array.from(new Set(conflictos.map((conflicto) => conflicto.personaNombre)))
      .filter(Boolean)
      .join(', ');

    return `Cruce de auditores: ${nombres || 'uno o más auditores adicionales'} ya tiene asignación en otra auditoría durante las fechas seleccionadas. Puede continuar con la programación; revise si conviene ajustar las fechas o el Equipo Auditor Adicional.`;
  }

  private async consultarConflictosEquipoAuditor(
    personaIds: string[],
    fechaInicio: Date,
    fechaFin: Date,
    excludeAuditoriaId?: string,
  ): Promise<ConflictoDisponibilidadEquipoAuditor[]> {
    const idsValidos = Array.from(new Set(personaIds.filter((id) => id && this.isValidUUID(String(id)))));
    if (idsValidos.length === 0) return [];

    const params: any[] = [
      idsValidos,
      this.serializeDate(fechaInicio),
      this.serializeDate(fechaFin),
    ];

    let excludeClause = '';
    if (excludeAuditoriaId && this.isValidUUID(excludeAuditoriaId)) {
      params.push(excludeAuditoriaId);
      excludeClause = `AND a.id <> $${params.length}::uuid`;
    }

    const rows = await this.auditoriaRepository.query(
      `
        SELECT DISTINCT
          ea.persona_id::text AS "personaId",
          COALESCE(p.nom_largo, ea.persona_id::text) AS "personaNombre",
          a.id::text AS "auditoriaId",
          COALESCE(a.codigo, '') AS "auditoriaCodigo",
          COALESCE(a.nombre, '') AS "auditoriaNombre",
          a.fecha_inicio AS "fechaInicio",
          a.fecha_fin AS "fechaFin"
        FROM control_interno.equipo_auditor ea
        INNER JOIN control_interno.auditoria a ON a.id = ea.auditoria_id
        LEFT JOIN auth.personas p ON p.id_person = ea.persona_id
        WHERE ea.activo = true
          AND ea.persona_id = ANY($1::uuid[])
          AND LOWER(COALESCE(ea.rol, '')) NOT LIKE '%jefe%'
          AND LOWER(COALESCE(ea.rol, '')) NOT LIKE '%supervisor%'
          AND LOWER(COALESCE(ea.rol, '')) NOT LIKE '%lider%'
          AND LOWER(COALESCE(ea.rol, '')) NOT LIKE '%líder%'
          AND ea.persona_id IS DISTINCT FROM a.auditor_lider_id
          AND ea.persona_id IS DISTINCT FROM a.auditor_asignado_id
          AND ea.persona_id IS DISTINCT FROM a.supervisor_asignado_id
          AND COALESCE(a.activa, true) = true
          AND COALESCE(a.archivada, false) = false
          AND a.fecha_eliminacion IS NULL
          AND a.fecha_inicio <= $3::date
          AND a.fecha_fin >= $2::date
          ${excludeClause}
        ORDER BY "personaNombre", "fechaInicio"
      `,
      params,
    );

    return rows.map((row: any) => ({
      personaId: String(row.personaId),
      personaNombre: row.personaNombre || 'Auditor adicional',
      auditoriaId: String(row.auditoriaId),
      auditoriaCodigo: row.auditoriaCodigo || '',
      auditoriaNombre: row.auditoriaNombre || 'Auditoria sin nombre',
      fechaInicio: this.serializeDate(row.fechaInicio),
      fechaFin: this.serializeDate(row.fechaFin),
    }));
  }

  public async validarDisponibilidadEquipoAuditor(
    equipoAuditores: Array<string | number> = [],
    fechaInicioInput: string | Date,
    fechaFinInput: string | Date,
    excludeAuditoriaId?: string,
  ): Promise<DisponibilidadEquipoAuditorResponse> {
    const fechaInicio = this.parseDateOnly(fechaInicioInput);
    const fechaFin = this.parseDateOnly(fechaFinInput);

    if (fechaFin < fechaInicio) {
      throw new BadRequestException('La fecha de finalizacion debe ser posterior a la fecha de inicio');
    }

    const personaIds = await this.resolverEquipoAuditorIds(equipoAuditores);
    const conflictos = await this.consultarConflictosEquipoAuditor(
      personaIds,
      fechaInicio,
      fechaFin,
      excludeAuditoriaId,
    );

    return {
      disponible: conflictos.length === 0,
      conflictos,
      mensaje: conflictos.length > 0 ? this.construirMensajeConflictosEquipoAuditor(conflictos) : undefined,
    };
  }

  /**
   * Cruce del Equipo Auditor Adicional con otras auditorías: es una advertencia, no
   * impide programar (EFDS-2257). La pantalla la muestra con validar-disponibilidad-equipo;
   * aquí solo queda registrada en el log.
   */
  private async registrarCrucesEquipoAuditor(
    personaIds: string[],
    fechaInicio: Date,
    fechaFin: Date,
    excludeAuditoriaId?: string,
  ): Promise<void> {
    try {
      const conflictos = await this.consultarConflictosEquipoAuditor(
        personaIds,
        fechaInicio,
        fechaFin,
        excludeAuditoriaId,
      );
      if (conflictos.length > 0) {
        console.warn(`[Auditorias] Programada con cruce de auditores (advertencia): ${this.construirMensajeConflictosEquipoAuditor(conflictos)}`);
      }
    } catch (error) {
      console.warn('[Auditorias] No se pudo revisar el cruce del equipo auditor:', (error as Error).message);
    }
  }

  /**
   * Obtiene los nombres de personas desde sus UUIDs (auth.personas)
   */
  private async getPersonasNames(personaIds: string[]): Promise<Map<string, string>> {
    const validIds = personaIds.filter(id => id && this.isValidUUID(String(id)));
    if (validIds.length === 0) return new Map();

    try {
      const results = await this.auditoriaRepository.query(
        `SELECT id_person, nom_largo FROM auth.personas WHERE id_person = ANY($1::uuid[])`,
        [validIds]
      );

      const namesMap = new Map<string, string>();
      results.forEach(p => {
        namesMap.set(String(p.id_person).toLowerCase(), p.nom_largo || 'Usuario Desconocido');
      });
      return namesMap;
    } catch (error) {
      console.error('[AuditoriasService.getPersonasNames] Error:', error);
      return new Map();
    }
  }

  /**
   * Describe con nombres el cambio de auditores para la bitácora. Solo reporta
   * lo que realmente cambió; si no se pueden resolver los nombres, usa los IDs
   * para no impedir la actualización.
   */
  private async describirCambioAuditores(
    antes: { lider: string | null; asignado: string | null; equipo: string[] },
    despues: { lider?: string | null; asignado?: string | null; equipo?: string[] },
  ): Promise<string[]> {
    const ids = [antes.lider, antes.asignado, ...antes.equipo, despues.lider, despues.asignado, ...(despues.equipo || [])]
      .filter((x): x is string => Boolean(x));

    let nombres = new Map<string, { nombre: string; email: string; cargo: string }>();
    try {
      nombres = await this.getPersonasDetailsMap(Array.from(new Set(ids)));
    } catch (error) {
      console.error('[AuditoriasService] No se pudieron resolver nombres de auditores:', error);
    }

    const nombre = (id?: string | null) => (id ? nombres.get(id)?.nombre || id : 'Sin asignar');
    const lista = (xs: string[]) => (xs.length ? xs.map(nombre).join(', ') : 'Sin equipo');
    const descripciones: string[] = [];

    if (despues.lider !== undefined && despues.lider !== antes.lider) {
      descripciones.push(`Auditor líder: ${nombre(antes.lider)} -> ${nombre(despues.lider)}`);
    }
    if (despues.asignado !== undefined && despues.asignado !== antes.asignado) {
      descripciones.push(`Auditor asignado: ${nombre(antes.asignado)} -> ${nombre(despues.asignado)}`);
    }
    if (despues.equipo !== undefined) {
      const previo = [...antes.equipo].sort();
      const nuevo = [...despues.equipo].sort();
      if (previo.join('|') !== nuevo.join('|')) {
        descripciones.push(`Equipo auditor: ${lista(previo)} -> ${lista(nuevo)}`);
      }
    }

    return descripciones;
  }

  private async getPersonasDetailsMap(personaIds: string[]): Promise<Map<string, { nombre: string; email: string; cargo: string }>> {
    const detailsMap = new Map<string, { nombre: string; email: string; cargo: string }>();
    const validIds = personaIds.filter(id => id && this.isValidUUID(String(id)));
    if (validIds.length === 0) return detailsMap;

    try {
      const results = await this.auditoriaRepository.query(
        `SELECT p.id_person, p.nom_largo, p.dir_email,
                (
                  SELECT string_agg(DISTINCT r.name, ', ' ORDER BY r.name)
                  FROM auth."user" u
                  INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                  INNER JOIN auth.role r ON r.id = ur.id_rol
                  WHERE u.id_person = p.id_person
                ) as roles_text
           FROM auth.personas p
          WHERE p.id_person = ANY($1::uuid[])`,
        [validIds]
      );

      results.forEach((p: any) => {
        detailsMap.set(String(p.id_person).toLowerCase(), {
          nombre: p.nom_largo || 'Usuario Desconocido',
          email: p.dir_email || '',
          cargo: p.roles_text || 'Responsable de Área Auditada',
        });
      });
    } catch (error) {
      console.error('[AuditoriasService.getPersonasDetailsMap] Error:', error);
    }
    return detailsMap;
  }

  private async resolveAuditoriasResponsables(auditorias: Auditoria[]): Promise<void> {
    if (!auditorias || auditorias.length === 0) return;

    const responsableUuids = new Set<string>();
    const emailsToResolve = new Set<string>();

    auditorias.forEach(aud => {
      const isNameUuid = aud.responsableAreaNombre && this.isValidUUID(String(aud.responsableAreaNombre));
      const isRespUuid = aud.responsable && this.isValidUUID(String(aud.responsable));
      const areaEmail = aud.responsableAreaEmail?.trim();
      const hasAreaEmail = !!areaEmail && areaEmail.includes('@');
      if (isNameUuid) responsableUuids.add(String(aud.responsableAreaNombre));
      else if (isRespUuid && !hasAreaEmail) {
        responsableUuids.add(String(aud.responsable));
      }
      // Si tiene email de responsable de área, ese correo es la fuente autoritativa del nombre.
      if (hasAreaEmail) {
        emailsToResolve.add(areaEmail.toLowerCase());
      }
    });

    if (responsableUuids.size > 0) {
      const detailsMap = await this.getPersonasDetailsMap(Array.from(responsableUuids));
      auditorias.forEach(aud => {
        const isNameUuid = aud.responsableAreaNombre && this.isValidUUID(String(aud.responsableAreaNombre));
        const isRespUuid = aud.responsable && this.isValidUUID(String(aud.responsable));
        const areaEmail = aud.responsableAreaEmail?.trim();
        const hasAreaEmail = !!areaEmail && areaEmail.includes('@');
        const targetUuid = isNameUuid ? String(aud.responsableAreaNombre) : (isRespUuid && !hasAreaEmail ? String(aud.responsable) : null);
        if (targetUuid) {
          const details = detailsMap.get(targetUuid.toLowerCase());
          if (details) {
            aud.responsableAreaNombre = details.nombre;
            if (!aud.responsableAreaEmail || aud.responsableAreaEmail.trim() === '') {
              aud.responsableAreaEmail = details.email;
            }
            if (!aud.responsableAreaCargo || aud.responsableAreaCargo.trim() === '') {
              aud.responsableAreaCargo = details.cargo;
            }
          }
        }
      });
    }

    // Resolver nombres por email para auditorías que tienen email pero no nombre
    if (emailsToResolve.size > 0) {
      try {
        const personaRepo = this.auditoriaRepository.manager.getRepository('auth.personas');
        const emailArray = Array.from(emailsToResolve);
        const personas = await personaRepo
          .createQueryBuilder('p')
          .select(['p.email', 'p.nombre', 'p.cargo'])
          .where('LOWER(p.email) IN (:...emails)', { emails: emailArray })
          .getMany();

        const emailMap = new Map<string, { nombre: string; cargo: string }>();
        personas.forEach((p: any) => {
          if (p.email && p.nombre) {
            emailMap.set(p.email.toLowerCase(), { nombre: p.nombre, cargo: p.cargo || '' });
          }
        });

        auditorias.forEach(aud => {
          if ((!aud.responsableAreaNombre || aud.responsableAreaNombre.trim() === '') && aud.responsableAreaEmail) {
            const found = emailMap.get(aud.responsableAreaEmail.trim().toLowerCase());
            if (found) {
              aud.responsableAreaNombre = found.nombre;
              if (!aud.responsableAreaCargo || aud.responsableAreaCargo.trim() === '') {
                aud.responsableAreaCargo = found.cargo;
              }
            }
          }
        });
      } catch (err) {
        console.warn('[resolveAuditoriasResponsables] Error buscando por email:', err);
      }
    }
  }

  /**
   * Serializa una auditoría para la respuesta JSON
   */
  private serializeAuditoria(auditoria: Auditoria, namesMap?: Map<string, string>): any {
    const serialized: any = {
      ...auditoria,
      fechaInicio: this.serializeDate(auditoria.fechaInicio),
      fechaFin: this.serializeDate(auditoria.fechaFin),
      fechaFinPlaneacion: auditoria.fechaFinPlaneacion ? this.serializeDate(auditoria.fechaFinPlaneacion) : null,
      fechaInicioEjecucion: auditoria.fechaInicioEjecucion ? this.serializeDate(auditoria.fechaInicioEjecucion) : null,
      fechaFinEjecucion: auditoria.fechaFinEjecucion ? this.serializeDate(auditoria.fechaFinEjecucion) : null,
      fechaInicioComunicacion: auditoria.fechaInicioComunicacion ? this.serializeDate(auditoria.fechaInicioComunicacion) : null,
      // Asegurar que checklistCompletados se devuelva como objeto (no string)
      checklistCompletados: auditoria.checklistCompletados 
        ? (typeof auditoria.checklistCompletados === 'string' 
            ? JSON.parse(auditoria.checklistCompletados) 
            : auditoria.checklistCompletados)
        : {},
    };

    // Columnas UUID (id_person) — devolver string; compatibilidad numérica si legacy
    if (auditoria.auditorLiderId !== null && auditoria.auditorLiderId !== undefined) {
      const v = auditoria.auditorLiderId as string;
      serialized.auditorLiderId = this.isValidUUID(String(v)) ? String(v) : Number(v);
    }
    if (auditoria.auditorAsignadoId !== null && auditoria.auditorAsignadoId !== undefined) {
      const v = auditoria.auditorAsignadoId as string;
      serialized.auditorAsignadoId = this.isValidUUID(String(v)) ? String(v) : Number(v);
    }
    if (auditoria.supervisorAsignadoId !== null && auditoria.supervisorAsignadoId !== undefined) {
      const v = auditoria.supervisorAsignadoId as string;
      serialized.supervisorAsignadoId = this.isValidUUID(String(v)) ? String(v) : Number(v);
    }

    // Serializar objetivos, criterios y equipoAuditores con IDs numéricos
    if (auditoria.objetivos && Array.isArray(auditoria.objetivos)) {
      serialized.objetivos = auditoria.objetivos.map(obj => ({
        ...obj,
        id: Number(obj.id),
      }));
    }

    if (auditoria.criterios && Array.isArray(auditoria.criterios)) {
      serialized.criterios = auditoria.criterios.map(crit => ({
        ...crit,
        id: Number(crit.id),
      }));
    }

    if (auditoria.equipoAuditores && Array.isArray(auditoria.equipoAuditores)) {
      serialized.equipoAuditores = auditoria.equipoAuditores
        .filter(eq => eq.activo !== false)
        .map(eq => {
        const personaId = eq.personaId ? String(eq.personaId).toLowerCase() : null;
        const nombre = personaId ? namesMap?.get(personaId) : null;
        
        // Si tenemos el nombre resuelto, lo devolvemos como string para el DTO
        // if (nombre) return nombre;

        return {
          ...eq,
          // ✅ FIX: id y personaId son UUIDs en la DB — NO convertir con Number() (daría NaN→null)
          id: eq.id ? String(eq.id) : null,
          personaId: eq.personaId ? String(eq.personaId) : null,
          nombre: nombre || '',
        };
      });
    }

    // NOTA: NO copiar el campo 'responsable' a 'responsableAreaNombre'.
    // Son campos semánticamente distintos:
    //   - 'responsable': históricamente almacena datos del auditor líder
    //   - 'responsableAreaNombre': persona responsable del área auditada (el auditado)

    // ✅ TRADUCIR UUID a Nombres
    if (serialized.responsableAreaNombre && this.isValidUUID(serialized.responsableAreaNombre)) {
        const nombre = namesMap?.get(serialized.responsableAreaNombre.toLowerCase());
        if (nombre) {
            serialized.responsableAreaNombre = nombre;
        }
    }
    
    if (serialized.responsable && this.isValidUUID(serialized.responsable)) {
        const nombre = namesMap?.get(serialized.responsable.toLowerCase());
        if (nombre) {
            serialized.responsable = nombre;
        }
    }

    return serialized;
  }

  /**
   * Obtiene todas las auditorías con filtros opcionales
   */
  private readonly uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  private normalizeEstadoKanban(estadoInput: string | undefined | null): EstadoKanban {
    if (!estadoInput) {
      return EstadoKanban.PLAN_ANUAL;
    }

    const estadoNormalizado = estadoInput
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (
      estadoNormalizado.includes('plan anual') ||
      estadoNormalizado.includes('programa anual') ||
      estadoNormalizado === 'plan-anual' ||
      estadoNormalizado === 'programa-anual'
    ) {
      return EstadoKanban.PLAN_ANUAL;
    }
    if (estadoNormalizado === 'planeacion' || estadoNormalizado === 'planificacion') {
      return EstadoKanban.PLANEACION;
    }
    if (estadoNormalizado === 'ejecucion' || estadoNormalizado.includes('curso')) {
      return EstadoKanban.EJECUCION;
    }
    if (
      estadoNormalizado === 'comunicacion' ||
      estadoNormalizado.includes('informe') ||
      estadoNormalizado.includes('revision')
    ) {
      return EstadoKanban.COMUNICACION;
    }
    if (estadoNormalizado === 'seguimiento') {
      return EstadoKanban.SEGUIMIENTO;
    }
    if (
      estadoNormalizado === 'finalizada' ||
      estadoNormalizado.includes('completad') ||
      estadoNormalizado.includes('cerrad')
    ) {
      return EstadoKanban.FINALIZADA;
    }

    // Por defecto, intentar usar el valor tal como viene si coincide con el enum
    const estadoDirecto = Object.values(EstadoKanban).find(
      (e) => e.toLowerCase() === estadoNormalizado || e.toLowerCase() === estadoInput.toLowerCase(),
    );
    return estadoDirecto || EstadoKanban.PLANEACION;
  }

  private resolveTipoKanban(tipoKanban?: string, tipo?: string): TipoKanban {
    const valor = (tipoKanban || tipo || '').trim().toLowerCase();
    if (valor.includes('especial')) return TipoKanban.ESPECIAL;
    if (valor.includes('territorial')) return TipoKanban.TERRITORIAL;
    return TipoKanban.REGULAR;
  }

  private mapEstadoKanbanToFase(estadoKanban: EstadoKanban): FaseAuditoria {
    const estadoToFase: Record<EstadoKanban, FaseAuditoria> = {
      [EstadoKanban.PLAN_ANUAL]: FaseAuditoria.PLAN_ANUAL,
      [EstadoKanban.PLANEACION]: FaseAuditoria.PLANEACION,
      [EstadoKanban.EJECUCION]: FaseAuditoria.EN_CURSO,
      [EstadoKanban.COMUNICACION]: FaseAuditoria.REVISION,
      [EstadoKanban.SEGUIMIENTO]: FaseAuditoria.COMPLETADA,
      [EstadoKanban.FINALIZADA]: FaseAuditoria.COMPLETADA,
    };

    return estadoToFase[estadoKanban] || FaseAuditoria.PLAN_ANUAL;
  }

  /**
   * Aplica columnas plan_anual_* desde DTO y/o metadata JSON (compatibilidad).
   */
  private applyPlanAnualVinculacion(
    target: Partial<Auditoria>,
    source: {
      planAnualId?: string | null;
      planAnualVigencia?: number | null;
      vinculadaPlanAnual?: boolean;
      rolDecretoAsociado?: string | null;
      programaAnualMetadata?: any;
    },
  ): void {
    const meta = source.programaAnualMetadata;
    const vinculada =
      source.vinculadaPlanAnual ??
      meta?.vinculado ??
      meta?.vinculada ??
      false;
    target.vinculadaPlanAnual = !!vinculada;

    const vigenciaRaw =
      source.planAnualVigencia ??
      meta?.año ??
      meta?.ano ??
      meta?.vigencia;
    if (vigenciaRaw != null && !Number.isNaN(Number(vigenciaRaw))) {
      target.planAnualVigencia = Number(vigenciaRaw);
    }

    const planId = source.planAnualId ?? meta?.planAnualId;
    if (planId && typeof planId === 'string' && this.uuidRegex.test(planId)) {
      target.planAnualId = planId;
    }

    const rol = source.rolDecretoAsociado ?? meta?.rol;
    if (rol && String(rol).trim()) {
      target.rolDecretoAsociado = String(rol).trim();
    }
  }

  async findAll(filters?: {
    tipo?: string;
    fase?: string;
    prioridad?: string;
    territorial?: string;
    search?: string;
    fechaDesde?: string;
    fechaHasta?: string;
    planAnualId?: string;
    planAnualVigencia?: number;
    vinculadaPlanAnual?: boolean;
    year?: number;
    light?: boolean;
    activasOnly?: boolean;
  }): Promise<Auditoria[]> {
    const query = this.auditoriaRepository.createQueryBuilder('auditoria')
      .orderBy('auditoria.createdAt', 'DESC');

    if (filters?.activasOnly !== false) {
      query.andWhere('auditoria.activa = :activa', { activa: true });
      query.andWhere('auditoria.archivada = :archivada', { archivada: false });
    }

    if (filters?.tipo) {
      query.andWhere('auditoria.tipo = :tipo', { tipo: filters.tipo });
    }

    if (filters?.fase) {
      query.andWhere('auditoria.fase = :fase', { fase: filters.fase });
    }

    if (filters?.prioridad) {
      query.andWhere('auditoria.prioridad = :prioridad', { prioridad: filters.prioridad });
    }

    if (filters?.territorial) {
      query.andWhere('auditoria.territorial = :territorial', { territorial: filters.territorial });
    }

    if (filters?.search) {
      query.andWhere(
        '(auditoria.nombre ILIKE :search OR auditoria.codigo ILIKE :search OR auditoria.responsable ILIKE :search)',
        { search: `%${filters.search}%` }
      );
    }

    if (filters?.fechaDesde) {
      query.andWhere('auditoria.fechaInicio >= :fechaDesde', { fechaDesde: filters.fechaDesde });
    }

    if (filters?.fechaHasta) {
      query.andWhere('auditoria.fechaFin <= :fechaHasta', { fechaHasta: filters.fechaHasta });
    }

    if (filters?.planAnualId && this.uuidRegex.test(filters.planAnualId)) {
      query.andWhere('auditoria.planAnualId = :planAnualId', {
        planAnualId: filters.planAnualId,
      });
    }

    if (filters?.planAnualVigencia != null && !Number.isNaN(Number(filters.planAnualVigencia))) {
      const vigencia = Number(filters.planAnualVigencia);
      query.andWhere(
        `(auditoria.planAnualVigencia = :planAnualVigencia OR (
          auditoria.planAnualVigencia IS NULL
          AND auditoria.fechaInicio IS NOT NULL
          AND EXTRACT(YEAR FROM auditoria.fechaInicio) = :planAnualVigencia
        ))`,
        { planAnualVigencia: vigencia },
      );
    } else if (filters?.year != null && Number.isFinite(filters.year)) {
      query.andWhere('EXTRACT(YEAR FROM auditoria.fechaInicio) = :year', {
        year: filters.year,
      });
    }

    if (filters?.vinculadaPlanAnual === true) {
      query.andWhere('auditoria.vinculadaPlanAnual = :vinculadaPlanAnual', {
        vinculadaPlanAnual: true,
      });
    }

    query.leftJoinAndSelect('auditoria.objetivos', 'objetivos');
    if (filters?.light === false) {
      query.leftJoinAndSelect('auditoria.criterios', 'criterios');
    }
    query.leftJoinAndSelect('auditoria.equipoAuditores', 'equipoAuditores');

    const auditorias = await query.getMany();
    await this.resolveAuditoriasResponsables(auditorias);

    // ✅ RESOLVER NOMBRES: Recolectar IDs de personas para resolver nombres en lote
    const personaIds = new Set<string>();
    auditorias.forEach(aud => {
      if (aud.auditorLiderId) personaIds.add(String(aud.auditorLiderId));
      if (aud.auditorAsignadoId) personaIds.add(String(aud.auditorAsignadoId));
      aud.equipoAuditores?.forEach(eq => {
        if (eq.personaId) personaIds.add(String(eq.personaId));
      });
      if (aud.responsable && this.isValidUUID(aud.responsable)) personaIds.add(String(aud.responsable));
      if (aud.responsableAreaNombre && this.isValidUUID(aud.responsableAreaNombre)) personaIds.add(String(aud.responsableAreaNombre));
    });

    const namesMap = await this.getPersonasNames(Array.from(personaIds));

    // ✅ RESOLVER PROCESOS: Buscar datos técnicos de los procesos asociados
    const procesoIds = Array.from(new Set(auditorias.map(a => a.procesoAuditado).filter(id => id && this.isValidUUID(id))));
    const procesosMap = new Map<string, any>();
    
    if (procesoIds.length > 0) {
      try {
        const procesosData = await this.auditoriaRepository.query(
          `SELECT id, nombre, tipo, evaluacion_riesgo FROM control_interno.proceso_auditable WHERE id = ANY($1::uuid[])`,
          [procesoIds]
        );
        procesosData.forEach(p => procesosMap.set(String(p.id), p));
      } catch (error) {
        console.error('[AuditoriasService] Error al obtener procesos asociados:', error);
      }
    }

    // Mismo conteo de documentos que el expediente (EFDS-1614)
    await this.aplicarConteoDocumentosExpediente(auditorias);

    // Serializar fechas e inyectar nombres y datos de procesos
    return auditorias.map(aud => {
      const serialized = this.serializeAuditoria(aud, namesMap);
      
      // ✅ Inyectar datos del proceso (Tipo, Horas, Riesgo)
      const procesoData = procesosMap.get(String(aud.procesoAuditado));
      if (procesoData) {
        const ev = procesoData.evaluacion_riesgo || {};
        serialized.proceso = {
          id: procesoData.id,
          nombre: procesoData.nombre,
          codigo: procesoData.codigo || '',
          tipo: procesoData.tipo,
          evaluacionRiesgo: ev,
          // Mapear campos específicos para el frontend
          horasEstimadas: ev.horasEstimadas || 40,
          nivelRiesgo: ev.nivelRiesgo || 'medio',
          ponderacionFinalDafp: ev.ponderacionFinalDafp || 0
        };
        // Asegurar que las horas y el tipo se propaguen al nivel superior si faltan
        serialized.horasEstimadas = serialized.horasEstimadas || ev.horasEstimadas || 40;
        serialized.tipo = serialized.tipo || procesoData.tipo || 'CUMPLIMIENTO';
      } else {
        // Fallback si no hay proceso asociado
        serialized.proceso = { nombre: aud.procesoAuditado || 'Proceso no vinculado' };
      }

      // Inyectar objetos de persona para líder y asignado si están en el map
      if (aud.auditorLiderId) {
        const nombre = namesMap.get(String(aud.auditorLiderId).toLowerCase());
        if (nombre) {
          serialized.auditorLider = { nombre, cargo: 'Auditor Líder', iniciales: this.getIniciales(nombre) };
        }
      }
      if (aud.auditorAsignadoId) {
        const nombre = namesMap.get(String(aud.auditorAsignadoId).toLowerCase());
        if (nombre) {
          serialized.auditorAsignado = { nombre, cargo: 'Auditor', iniciales: this.getIniciales(nombre) };
        }
      }
      
      return serialized;
    });
  }

  /**
   * Obtiene las auditorías en las que el usuario autenticado figura como
   * responsable del área auditada (auditado). Solo retorna auditorías que
   * ya fueron notificadas al área (fase >= comunicación o estado kanban
   * Comunicación/Seguimiento/Finalizada), porque antes de eso el auditado
   * no tiene visibilidad por norma.
   *
   * Match por email (case-insensitive). Si email es vacío, intenta username.
   */
  async findMisAuditoriasByUsuario(opts: {
    email?: string | null;
    username?: string | null;
  }): Promise<Auditoria[]> {
    const claves = [opts?.email, opts?.username]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase());

    if (claves.length === 0) {
      return [];
    }

    const fasesVisibles = [
      FaseAuditoria.EN_CURSO,
      FaseAuditoria.REVISION,
      FaseAuditoria.COMPLETADA,
    ];

    const estadosVisibles = [
      EstadoKanban.COMUNICACION,
      EstadoKanban.SEGUIMIENTO,
      EstadoKanban.FINALIZADA,
    ];

    const auditorias = await this.auditoriaRepository
      .createQueryBuilder('auditoria')
      .leftJoinAndSelect('auditoria.objetivos', 'objetivos')
      .leftJoinAndSelect('auditoria.criterios', 'criterios')
      .leftJoinAndSelect('auditoria.equipoAuditores', 'equipoAuditores')
      .where('LOWER(auditoria.responsable_area_email) IN (:...claves)', { claves })
      .andWhere(
        '(auditoria.fase IN (:...fases) OR auditoria.estado_kanban IN (:...estados))',
        { fases: fasesVisibles, estados: estadosVisibles },
      )
      // Excluir auditorías archivadas o desactivadas (soft delete) para que
      // no aparezcan en el portal del auditado.
      .andWhere('COALESCE(auditoria.activa, TRUE) = TRUE')
      .andWhere('COALESCE(auditoria.archivada, FALSE) = FALSE')
      .orderBy('auditoria.createdAt', 'DESC')
      .getMany();

    const serializadas = auditorias.map((aud) => this.serializeAuditoria(aud)) as any[];

    // Resolver los nombres del auditor líder y asignado en una sola consulta
    // para evitar N+1.
    const personIds = Array.from(
      new Set(
        serializadas
          .flatMap((a) => [a.auditorLiderId, a.auditorAsignadoId])
          .filter((id) => !!id && this.isValidUUID(id)),
      ),
    );

    if (personIds.length > 0) {
      try {
        const rows = await this.auditoriaRepository.query(
          `SELECT id_person, nom_largo, tip_identificacion, num_identificacion
             FROM auth.personas
            WHERE id_person = ANY($1::uuid[])`,
          [personIds],
        );
        const byId = new Map<string, any>();
        for (const p of rows) byId.set(String(p.id_person), p);

        for (const a of serializadas) {
          if (a.auditorLiderId && byId.has(a.auditorLiderId)) {
            const p = byId.get(a.auditorLiderId);
            const nombre = p.nom_largo || 'Auditor Líder';
            a.auditorLider = {
              nombre,
              cargo: 'Auditor Líder',
              iniciales: this.getIniciales(nombre),
              tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
              numeroIdentificacion: p.num_identificacion || '',
            };
          }
          if (a.auditorAsignadoId && byId.has(a.auditorAsignadoId)) {
            const p = byId.get(a.auditorAsignadoId);
            const nombre = p.nom_largo || 'Auditor';
            a.auditorAsignado = {
              nombre,
              cargo: 'Auditor',
              iniciales: this.getIniciales(nombre),
              tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
              numeroIdentificacion: p.num_identificacion || '',
            };
          }
        }
      } catch (err) {
        console.warn('[findMisAuditoriasByUsuario] no se pudo enriquecer personas:', err);
      }
    }

    // Conteo de documentos y hallazgos para mostrarlos en la lista del portal.
    try {
      const ids = serializadas.map((a) => a.id);
      if (ids.length > 0) {
        const conteos = await this.auditoriaRepository.query(
          `
          SELECT a.id::text AS id,
                 COALESCE(d.total_documentos, 0)::int AS total_documentos,
                 COALESCE(h.total_hallazgos, 0)::int  AS total_hallazgos
            FROM control_interno.auditoria a
            LEFT JOIN (
              SELECT auditoria_id, COUNT(*) AS total_documentos
                FROM control_interno.documento
               WHERE auditoria_id = ANY($1::uuid[])
               GROUP BY auditoria_id
            ) d ON d.auditoria_id = a.id
            LEFT JOIN (
              SELECT auditoria_id, COUNT(*) AS total_hallazgos
                FROM control_interno.hallazgo
               WHERE auditoria_id = ANY($1::uuid[])
               GROUP BY auditoria_id
            ) h ON h.auditoria_id = a.id
           WHERE a.id = ANY($1::uuid[])
          `,
          [ids],
        );
        const conteosById = new Map<string, any>();
        for (const c of conteos) conteosById.set(String(c.id), c);
        const conteoDocumentos = await this.contarDocumentosExpediente(ids);
        for (const a of serializadas) {
          const c = conteosById.get(a.id);
          if (c) {
            a.totalDocumentos = conteoDocumentos.get(a.id) ?? c.total_documentos;
            a.totalHallazgos = c.total_hallazgos;
          }
        }
      }
    } catch (err) {
      console.warn('[findMisAuditoriasByUsuario] no se pudo enriquecer conteos:', err);
    }

    return serializadas;
  }

  /**
   * Verifica que la auditoría pertenezca al usuario autenticado
   * (es decir, que su email/username coincida con responsable_area_email).
   * Lanza ForbiddenException si no es así.
   */
  async assertAuditadoOwnership(
    auditoriaId: string,
    opts: { email?: string | null; username?: string | null },
  ): Promise<Auditoria> {
    if (!this.isValidUUID(auditoriaId)) {
      throw new NotFoundException(
        `Auditoría con ID ${auditoriaId} no encontrada (formato inválido)`,
      );
    }

    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(
        `Auditoría con ID ${auditoriaId} no encontrada`,
      );
    }

    const correoAuditado = (auditoria.responsableAreaEmail || '').toLowerCase();
    const claves = [opts?.email, opts?.username]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase());

    if (!correoAuditado || !claves.includes(correoAuditado)) {
      throw new ForbiddenException(
        'No tienes permiso para acceder a esta auditoría: el usuario autenticado no figura como responsable del área auditada.',
      );
    }

    // Coherencia con el listado: si la auditoría fue archivada o desactivada,
    // tampoco debe ser consultable por el auditado.
    if ((auditoria as any).archivada === true || (auditoria as any).activa === false) {
      throw new ForbiddenException(
        'Esta auditoría ya no está disponible (archivada o inactiva).',
      );
    }

    return auditoria;
  }

  /**
   * Obtiene una auditoría por ID
   */
  async findOne(id: string): Promise<Auditoria> {
    // Validar que el ID sea un UUID antes de consultar la BD
    if (!this.isValidUUID(id)) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada (formato inválido)`);
    }

    const auditoria = await this.auditoriaRepository.findOne({
      where: { id },
      relations: ['objetivos', 'criterios', 'equipoAuditores'],
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }

    await this.resolveAuditoriasResponsables([auditoria]);

    // Obtener información de personas desde auth.personas
    // Nota: auditorLiderId ahora es UUID (id_person) después de migración 159
    let auditorLider: any | undefined;
    let auditorAsignado: any | undefined;

    if (auditoria.auditorLiderId) {
      try {
        const lider = await this.auditoriaRepository.query(
          `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
           FROM auth.personas 
           WHERE id_person = $1`,
          [auditoria.auditorLiderId]
        );
        if (lider && lider.length > 0 && lider[0]) {
          const p = lider[0];
          const nombreCompleto = p.nom_largo || 'Usuario Desconocido';
          const iniciales = this.getIniciales(nombreCompleto);
          auditorLider = {
            nombre: nombreCompleto,
            cargo: 'Auditor Líder',
            iniciales,
            tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
            numeroIdentificacion: p.num_identificacion || '',
          };
        }
      } catch (error) {
        console.error(`Error al obtener auditor líder ${auditoria.auditorLiderId}:`, error);
        // Continuar sin auditor líder si hay error
      }
    }

    if (auditoria.auditorAsignadoId) {
      try {
        const asignado = await this.auditoriaRepository.query(
          `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
           FROM auth.personas 
           WHERE id_person = $1`,
          [auditoria.auditorAsignadoId]
        );
        if (asignado && asignado.length > 0 && asignado[0]) {
          const p = asignado[0];
          const nombreCompleto = p.nom_largo || 'Usuario Desconocido';
          const iniciales = this.getIniciales(nombreCompleto);
          auditorAsignado = {
            nombre: nombreCompleto,
            cargo: 'Auditor',
            iniciales,
            tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
            numeroIdentificacion: p.num_identificacion || '',
          };
        }
      } catch (error) {
        console.error(`Error al obtener auditor asignado ${auditoria.auditorAsignadoId}:`, error);
        // Continuar sin auditor asignado si hay error
      }
    }

    // ✅ RESOLVER NOMBRES DEL EQUIPO Y RESPONSABLE
    const teamPersonaIds = auditoria.equipoAuditores?.map(eq => String(eq.personaId)) || [];
    if (auditoria.responsable && this.isValidUUID(auditoria.responsable)) {
      teamPersonaIds.push(String(auditoria.responsable));
    }
    const teamNamesMap = await this.getPersonasNames(teamPersonaIds);

    // Serializar fechas para evitar problemas de zona horaria
    const serialized = this.serializeAuditoria(auditoria, teamNamesMap) as any;
    
    // Agregar objetos de personas si existen
    if (auditorLider) {
      serialized.auditorLider = auditorLider;
    }
    if (auditorAsignado) {
      serialized.auditorAsignado = auditorAsignado;
    }

    // Obtener fechas e información del Plan Anual si está vinculada
    let planAnualInicio: string | null = null;
    let planAnualFin: string | null = null;
    let planAnualAñoVal: number | null = null;

    if (auditoria.planAnualId) {
      try {
        const planAnual = await this.auditoriaRepository.query(
          `SELECT fecha_inicio, fecha_fin, ano FROM control_interno.plan_anual_5_roles WHERE id = $1`,
          [auditoria.planAnualId]
        );
        if (planAnual && planAnual.length > 0 && planAnual[0]) {
          const p = planAnual[0];
          planAnualInicio = p.fecha_inicio ? this.serializeDate(p.fecha_inicio) : null;
          planAnualFin = p.fecha_fin ? this.serializeDate(p.fecha_fin) : null;
          planAnualAñoVal = p.ano;
        }
      } catch (error) {
        console.error(`Error al obtener plan anual ${auditoria.planAnualId}:`, error);
      }
    }

    serialized.planAnualInicio = planAnualInicio;
    serialized.planAnualFin = planAnualFin;
    serialized.planAnualAñoVal = planAnualAñoVal;

    return serialized;
  }

  /**
   * Registra los resultados consolidados en Ejecución: fortalezas, recomendaciones generales
   * y conclusiones. Los hallazgos se gestionan en su propia sección (EFDS-1636).
   */
  async actualizarResultados(
    id: string,
    dto: ActualizarResultadosAuditoriaDto,
    usuarioId?: string,
  ): Promise<{ fortalezas: string[]; recomendacionesGenerales: string[]; conclusiones: string | null }> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    if (auditoria.estadoKanban === EstadoKanban.FINALIZADA || auditoria.archivada) {
      throw new BadRequestException('La auditoría está finalizada; sus resultados ya no se pueden modificar.');
    }

    const limpiarLista = (lista?: string[]) =>
      (Array.isArray(lista) ? lista : []).map((item) => String(item ?? '').trim()).filter(Boolean);
    const cambios: string[] = [];

    if (dto.fortalezas !== undefined) {
      auditoria.fortalezas = limpiarLista(dto.fortalezas);
      cambios.push('fortalezas');
    }
    if (dto.recomendacionesGenerales !== undefined) {
      auditoria.recomendacionesGenerales = limpiarLista(dto.recomendacionesGenerales);
      cambios.push('recomendaciones generales');
    }
    if (dto.conclusiones !== undefined) {
      auditoria.conclusiones = String(dto.conclusiones ?? '').trim() || null;
      cambios.push('conclusiones');
    }

    await this.auditoriaRepository.update(
      { id },
      {
        fortalezas: auditoria.fortalezas ?? [],
        recomendacionesGenerales: auditoria.recomendacionesGenerales ?? [],
        conclusiones: auditoria.conclusiones ?? null,
      } as any,
    );

    if (cambios.length > 0) {
      try {
        const { fecha, hora } = getFechaHoraColombia();
        const historial = new HistorialAuditoria();
        historial.auditoriaId = id;
        historial.tipoEvento = TipoEvento.ACTUALIZACION;
        historial.fecha = fecha;
        historial.hora = hora;
        historial.usuarioId = await this.resolverPersonaDeUsuario(usuarioId);
        historial.accion = 'Resultados de la auditoría actualizados';
        historial.descripcion = `Resultados registrados en Ejecución: ${cambios.join(', ')}`;
        historial.cambios = cambios.map((c) => ({ campo: c, valorAnterior: '', valorNuevo: '' }));
        await this.historialRepository.save(historial);
      } catch (histError) {
        console.error('[AuditoriasService.actualizarResultados] Error al registrar en historial:', histError);
      }
    }

    return {
      fortalezas: auditoria.fortalezas ?? [],
      recomendacionesGenerales: auditoria.recomendacionesGenerales ?? [],
      conclusiones: auditoria.conclusiones ?? null,
    };
  }

  /**
   * Busca una auditoría por código
   */
  async findByCodigo(codigo: string): Promise<Auditoria | null> {
    const auditoria = await this.auditoriaRepository.findOne({
      where: { codigo },
    });
    
    if (!auditoria) {
      return null;
    }
    
    await this.resolveAuditoriasResponsables([auditoria]);
    
    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(auditoria) as any;
  }

  /**
   * Crea una nueva auditoría
   */
  async create(createDto: CreateAuditoriaDto, usuarioId?: string): Promise<Auditoria> {
    // Parsear fechas sin conversión de zona horaria
    const fechaInicio = this.parseDateOnly(createDto.fechaInicio);
    const fechaFin = this.parseDateOnly(createDto.fechaFin);
    
    // Parsear fechas de las etapas si están presentes
    const fechaFinPlaneacion = createDto.fechaFinPlaneacion 
      ? this.parseDateOnly(createDto.fechaFinPlaneacion) 
      : undefined;
    // ✅ FIX: Parsear fechaInicioEjecucion y fechaInicioComunicacion
    const fechaInicioEjecucion = createDto.fechaInicioEjecucion
      ? this.parseDateOnly(createDto.fechaInicioEjecucion)
      : undefined;
    const fechaFinEjecucion = createDto.fechaFinEjecucion 
      ? this.parseDateOnly(createDto.fechaFinEjecucion) 
      : undefined;
    const fechaInicioComunicacion = createDto.fechaInicioComunicacion
      ? this.parseDateOnly(createDto.fechaInicioComunicacion)
      : undefined;

    const periodoInicio = createDto.periodoInicio
      ? this.parseDateOnly(createDto.periodoInicio)
      : undefined;
    const periodoFin = createDto.periodoFin
      ? this.parseDateOnly(createDto.periodoFin)
      : undefined;

    // Validar que fechaFin sea posterior a fechaInicio
    if (fechaFin < fechaInicio) {
      throw new BadRequestException('La fecha de finalización debe ser posterior a la fecha de inicio');
    }
    
    // Validar cronograma de 3 etapas si se proporcionan las fechas
    if (fechaFinPlaneacion) {
      if (fechaFinPlaneacion <= fechaInicio) {
        throw new BadRequestException('La fecha de fin de Planeación debe ser posterior al inicio de la auditoría');
      }
    }
    
    // Una auditoría Especial puede iniciar en Ejecución o Comunicación, así que
    // no se le exige haber programado Planeación (EFDS-1923).
    const esEspecialSinPlaneacion =
      this.resolveTipoKanban(createDto.tipoKanban, createDto.tipo) === TipoKanban.ESPECIAL &&
      !fechaFinPlaneacion;

    if (fechaFinEjecucion) {
      if (!fechaFinPlaneacion && !esEspecialSinPlaneacion) {
        throw new BadRequestException('Debe especificar la fecha de fin de Planeación antes de la fecha de fin de Ejecución');
      }
      if (fechaFinPlaneacion && fechaFinEjecucion <= fechaFinPlaneacion) {
        throw new BadRequestException('La fecha de fin de Ejecución debe ser posterior al fin de Planeación');
      }
    }

    // Si se proporciona fechaFinEjecucion, validar que fechaFin sea posterior
    if (fechaFinEjecucion && fechaFin <= fechaFinEjecucion) {
      throw new BadRequestException('La fecha de fin de la auditoría (fin de Comunicación) debe ser posterior al fin de Ejecución');
    }

    // Generar código automático
    const equipoAuditorPersonaIds = await this.resolverEquipoAuditorIds(createDto.equipoAuditores);
    await this.registrarCrucesEquipoAuditor(
      equipoAuditorPersonaIds,
      fechaInicio,
      fechaFin,
    );

    const yearForCode = createDto.planAnualVigencia || 
                        ((createDto as any).planAnualAño) || 
                        (fechaInicio ? fechaInicio.getFullYear() : new Date().getFullYear());
    const codigo = (createDto as any).codigo || await this.generarCodigo(yearForCode);

    // Verificar que no exista un código duplicado (por si acaso)
    const existente = await this.findByCodigo(codigo);
    if (existente) {
      throw new BadRequestException(`Ya existe una auditoría con el código ${codigo}`);
    }

    const estadoKanbanInicial = this.normalizeEstadoKanban(createDto.estadoKanban);
    const faseInicial = estadoKanbanInicial === EstadoKanban.PLAN_ANUAL
      ? FaseAuditoria.PLAN_ANUAL
      : (createDto.fase || this.mapEstadoKanbanToFase(estadoKanbanInicial));

    const auditoriaData: any = {
      nombre: createDto.nombre,
      tipo: createDto.tipo,
      territorial: createDto.territorial,
      sede: createDto.sede,
      responsable: createDto.responsable,
      codigo,
      fechaInicio: fechaInicio,
      fechaFin: fechaFin,
      fechaFinPlaneacion: fechaFinPlaneacion,
      // ✅ FIX: Guardar fechas de inicio/fin de las 3 etapas
      fechaInicioEjecucion: fechaInicioEjecucion,
      fechaFinEjecucion: fechaFinEjecucion,
      fechaInicioComunicacion: fechaInicioComunicacion,
      semanasExcluidas: createDto.semanasExcluidas ?? [],
      unidadesAuditables: createDto.unidadesAuditables ?? [],
      dependenciasAuditadas: createDto.dependenciasAuditadas ?? [],
      fase: faseInicial,
      prioridad: createDto.prioridad || PrioridadAuditoria.MEDIA,
      progreso: createDto.progreso ?? 0,
      hallazgos: 0,
      periodoInicio: periodoInicio,
      periodoFin: periodoFin,
      presupuestoEstimado: createDto.presupuestoEstimado,
      activa: true, // CRÍTICO: Asegurar que la auditoría esté activa para que aparezca en el Kanban
      estadoKanban: estadoKanbanInicial,
      // Tipo operativo del tablero. Si no viene explícito se deriva del tipo de
      // auditoría, para no guardar siempre 'regular' por defecto (EFDS-1923).
      tipoKanban: this.resolveTipoKanban(createDto.tipoKanban, createDto.tipo),
    };

    // Incluir campos opcionales si tienen valor
    if (createDto.descripcion) auditoriaData.descripcion = createDto.descripcion;
    if (createDto.areaObjetivo) auditoriaData.areaObjetivo = createDto.areaObjetivo;
    if (createDto.procesoAuditado) auditoriaData.procesoAuditado = createDto.procesoAuditado;
    if (createDto.alcance) auditoriaData.alcance = createDto.alcance;
    // La metodología tiene su columna: antes se pegaba a las observaciones y el editar no la encontraba
    if (createDto.metodologia) auditoriaData.metodologia = createDto.metodologia;
    if (createDto.observacionesAdicionales) {
      auditoriaData.observacionesAdicionales = createDto.observacionesAdicionales;
    }
    if (createDto.nivelRiesgo) auditoriaData.calificacionRiesgo = createDto.nivelRiesgo;
    if (createDto.calificacionRiesgo) auditoriaData.calificacionRiesgo = createDto.calificacionRiesgo;
    // Asignar IDs de auditores (convertir id_tercero → id_person UUID)
    // La migración 159 cambió las columnas a UUID referenciando auth.personas(id_person)
    console.log('[AuditoriasService.create] IDs recibidos:', {
      auditorLiderId: createDto.auditorLiderId,
      auditorAsignadoId: createDto.auditorAsignadoId,
      supervisorAsignadoId: createDto.supervisorAsignadoId
    });
    
    // Mapear id_tercero → id_person (UUID) para cada auditor
    if (createDto.auditorLiderId !== undefined && createDto.auditorLiderId !== null) {
      const idPerson = await this.mapIdTerceroToIdPerson(createDto.auditorLiderId);
      if (idPerson) {
        auditoriaData.auditorLiderId = idPerson;
        console.log('[AuditoriasService.create] auditorLiderId asignado (UUID):', idPerson);
      } else {
        console.warn('[AuditoriasService.create] auditorLiderId no mapeado:', createDto.auditorLiderId);
      }
    }
    if (createDto.auditorAsignadoId !== undefined && createDto.auditorAsignadoId !== null) {
      const idPerson = await this.mapIdTerceroToIdPerson(createDto.auditorAsignadoId);
      if (idPerson) {
        auditoriaData.auditorAsignadoId = idPerson;
        console.log('[AuditoriasService.create] auditorAsignadoId asignado (UUID):', idPerson);
      } else {
        console.warn('[AuditoriasService.create] auditorAsignadoId no mapeado:', createDto.auditorAsignadoId);
      }
    }
    if (createDto.supervisorAsignadoId !== undefined && createDto.supervisorAsignadoId !== null) {
      const idPerson = await this.mapIdTerceroToIdPerson(createDto.supervisorAsignadoId);
      if (idPerson) {
        auditoriaData.supervisorAsignadoId = idPerson;
        console.log('[AuditoriasService.create] supervisorAsignadoId asignado (UUID):', idPerson);
      } else {
        console.warn('[AuditoriasService.create] supervisorAsignadoId no mapeado:', createDto.supervisorAsignadoId);
      }
    }
    console.log('[AuditoriasService.create] IDs finales en auditoriaData:', {
      auditorLiderId: auditoriaData.auditorLiderId,
      auditorAsignadoId: auditoriaData.auditorAsignadoId,
      supervisorAsignadoId: auditoriaData.supervisorAsignadoId
    });
    if (createDto.responsableAreaNombre) auditoriaData.responsableAreaNombre = createDto.responsableAreaNombre;
    if (createDto.responsableAreaCargo) auditoriaData.responsableAreaCargo = createDto.responsableAreaCargo;
    if (createDto.responsableAreaEmail) auditoriaData.responsableAreaEmail = createDto.responsableAreaEmail;
    if (createDto.observacionesAdicionales) auditoriaData.observacionesAdicionales = createDto.observacionesAdicionales;
    if (createDto.programaAnualMetadata) auditoriaData.programaAnualMetadata = createDto.programaAnualMetadata;

    this.applyPlanAnualVinculacion(auditoriaData, createDto);

    // actividad_plan_anual_id es UUID. auditor_lider_id/auditor_asignado_id/supervisor son BIGINT (idTercero).
    // NUNCA asignar idTercero (100, 12, 24) a actividadPlanAnualId → "invalid input syntax for type uuid"
    const actividadIdRaw = (createDto as any).actividadPlanAnualId ?? createDto.programaAnualMetadata?.actividadPlanAnualId;
    if (actividadIdRaw && typeof actividadIdRaw === 'string' && this.uuidRegex.test(actividadIdRaw)) {
      auditoriaData.actividadPlanAnualId = actividadIdRaw;
    } else {
      auditoriaData.actividadPlanAnualId = null; // Explícito: evitar que TypeORM tome valores de otras props
    }

    const auditoria = this.auditoriaRepository.create(auditoriaData);

    let saved: any;
    try {
      saved = await this.auditoriaRepository.save(auditoria);
    } catch (error) {
      console.error('[AuditoriasService.create] Error al guardar auditoría:', error);
      if (error && (error.code === '23503' || error.message?.includes('foreign key constraint'))) {
        if (error.message?.includes('plan_anual') || error.detail?.includes('plan_anual')) {
          throw new BadRequestException('El Plan Anual especificado no existe o no es válido en el sistema');
        }
        if (error.message?.includes('auditor_lider') || error.detail?.includes('auditor_lider')) {
          throw new BadRequestException('El Auditor Líder seleccionado no es válido o no existe');
        }
        if (error.message?.includes('auditor_asignado') || error.detail?.includes('auditor_asignado')) {
          throw new BadRequestException('El Auditor Asignado seleccionado no es válido o no existe');
        }
        if (error.message?.includes('supervisor') || error.detail?.includes('supervisor')) {
          throw new BadRequestException('El Supervisor seleccionado no es válido o no existe');
        }
        throw new BadRequestException('No se pudo crear la auditoría debido a una referencia no válida (llave foránea)');
      }
      if (error && (error.code === '23505' || error.message?.includes('unique constraint'))) {
        throw new BadRequestException(`Ya existe una auditoría con datos duplicados: ${error.detail || error.message}`);
      }
      throw new BadRequestException(`Error al guardar la auditoría en la base de datos: ${error.message}`);
    }

    // Serializar fechas para evitar problemas de zona horaria
    // Asegurar que saved es un objeto, no un array
    const auditoriaGuardada = Array.isArray(saved) ? saved[0] : saved;

    // Guardar objetivos si se proporcionan
    if (createDto.objetivos && Array.isArray(createDto.objetivos) && createDto.objetivos.length > 0) {
      const objetivos = createDto.objetivos
        .filter(descripcion => descripcion && descripcion.trim().length > 0)
        .map((descripcion, index) => {
          return this.objetivoRepository.create({
            auditoriaId: auditoriaGuardada.id,
            descripcion: descripcion.trim(),
            orden: index + 1,
          });
        });

      if (objetivos.length > 0) {
        try {
          await this.objetivoRepository.save(objetivos);
        } catch (error) {
          console.error('[AuditoriasService.create] Error al guardar objetivos:', error);
          throw new BadRequestException('Error al guardar los objetivos de la auditoría');
        }
      }
    }

    // Guardar criterios si se proporcionan
    if (createDto.criteriosAuditoria && Array.isArray(createDto.criteriosAuditoria) && createDto.criteriosAuditoria.length > 0) {
      const criterios = createDto.criteriosAuditoria
        .filter(criterio => criterio && criterio.trim().length > 0)
        .map((criterio, index) => {
          return this.criterioRepository.create({
            auditoriaId: auditoriaGuardada.id,
            criterio: criterio.trim(),
            orden: index + 1,
          });
        });

      if (criterios.length > 0) {
        try {
          await this.criterioRepository.save(criterios);
        } catch (error) {
          console.error('[AuditoriasService.create] Error al guardar criterios:', error);
          throw new BadRequestException('Error al guardar los criterios de la auditoría');
        }
      }
    }

    // Guardar equipo de auditores si se proporciona
    if (equipoAuditorPersonaIds.length > 0) {
      const equipo = equipoAuditorPersonaIds.map((personaUUID) =>
        this.equipoRepository.create({
          auditoriaId: auditoriaGuardada.id,
          personaId: personaUUID,
          rol: 'Auditor',
          activo: true,
        }),
      );

      if (equipo.length > 0) {
        try {
          await this.equipoRepository.save(equipo);
        } catch (error) {
          console.error('[AuditoriasService.create] Error al guardar equipo de auditores:', error);
          throw new BadRequestException('Error al guardar el equipo de auditores');
        }
      }
    }

    // Recargar la auditoría con las relaciones
    const auditoriaCompleta = await this.auditoriaRepository.findOne({
      where: { id: auditoriaGuardada.id },
      relations: ['objetivos', 'criterios', 'equipoAuditores'],
    });

    // Crear notificaciones después de guardar la auditoría
    try {
      await this.crearNotificacionesAuditoriaCreada(auditoriaCompleta || auditoriaGuardada);
    } catch (notifError) {
      // No fallar la creación si las notificaciones fallan
      console.error('[AuditoriasService.create] Error al crear notificaciones:', notifError);
    }

    // Cada auditor del equipo se entera de que quedó vinculado (EFDS-873)
    try {
      await this.notificarAuditoresAsignados(
        auditoriaCompleta || auditoriaGuardada,
        equipoAuditorPersonaIds,
        auditoriaGuardada.auditorLiderId ? String(auditoriaGuardada.auditorLiderId) : null,
      );
    } catch (notifError) {
      console.error('[AuditoriasService.create] Error al notificar a los auditores:', notifError);
    }

    // ✅ Registrar evento de creación en el historial
    try {
      const { fecha, hora } = getFechaHoraColombia();
      const historialCreacion = new HistorialAuditoria();
      historialCreacion.auditoriaId = auditoriaGuardada.id;
      historialCreacion.tipoEvento = TipoEvento.CREACION;
      historialCreacion.fecha = fecha;
      historialCreacion.hora = hora;
      // El token trae auth.user.id_user y la columna apunta a auth.personas.
      historialCreacion.usuarioId = await this.resolverPersonaDeUsuario(usuarioId);
      historialCreacion.accion = 'Auditoría creada';
      historialCreacion.descripcion = `Se creó la auditoría ${auditoriaGuardada.codigo} - ${auditoriaGuardada.nombre}`;
      historialCreacion.estadoNuevo = auditoriaGuardada.estadoKanban || auditoriaGuardada.fase || 'Planeación';
      historialCreacion.cambios = [];
      
      await this.historialRepository.save(historialCreacion);
    } catch (histError) {
      console.error('[AuditoriasService.create] Error al registrar en historial:', histError);
    }

    const resultEntity = auditoriaCompleta || auditoriaGuardada;
    await this.resolveAuditoriasResponsables([resultEntity]);
    return this.serializeAuditoria(resultEntity) as any;
  }

  /**
   * Actualiza una auditoría existente
   */
  async update(id: string, updateDto: UpdateAuditoriaDto, usuarioId?: string): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ 
      where: { id },
      relations: ['objetivos', 'criterios', 'equipoAuditores']
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }

    // Auditores antes del cambio: la bitácora debe decir quién salió y quién
    // entró, porque ese cambio no genera versión del Programa Anual (EFDS-1919).
    const auditoresAntes = {
      lider: auditoria.auditorLiderId ? String(auditoria.auditorLiderId) : null,
      asignado: auditoria.auditorAsignadoId ? String(auditoria.auditorAsignadoId) : null,
      equipo: (auditoria.equipoAuditores || [])
        .filter((e) => e.activo && e.personaId)
        .map((e) => String(e.personaId)),
    };
    const impresoAntes = this.datosImpresosPrograma(auditoria);
    // Para avisar al responsable del área solo cuando se le asigna o cambia (EFDS-2325)
    const correoResponsableAntes = (auditoria.responsableAreaEmail || '').trim().toLowerCase();

    // Validar fechas si se actualizan
    if (updateDto.fechaInicio || updateDto.fechaFin || updateDto.fechaFinPlaneacion || updateDto.fechaFinEjecucion) {
      const fechaInicio = updateDto.fechaInicio 
        ? this.parseDateOnly(updateDto.fechaInicio) 
        : auditoria.fechaInicio;
      const fechaFin = updateDto.fechaFin 
        ? this.parseDateOnly(updateDto.fechaFin) 
        : auditoria.fechaFin;
      const fechaFinPlaneacion = updateDto.fechaFinPlaneacion 
        ? this.parseDateOnly(updateDto.fechaFinPlaneacion) 
        : auditoria.fechaFinPlaneacion;
      const fechaFinEjecucion = updateDto.fechaFinEjecucion 
        ? this.parseDateOnly(updateDto.fechaFinEjecucion) 
        : auditoria.fechaFinEjecucion;

      if (fechaFin < fechaInicio) {
        throw new BadRequestException('La fecha de finalización debe ser posterior a la fecha de inicio');
      }
      
      // Validar cronograma de 3 etapas
      if (fechaFinPlaneacion) {
        if (fechaFinPlaneacion <= fechaInicio) {
          throw new BadRequestException('La fecha de fin de Planeación debe ser posterior al inicio de la auditoría');
        }
      }
      
      // Igual que al crear: una Especial puede no tener Planeación (EFDS-1923)
      const esEspecialSinPlaneacion =
        this.resolveTipoKanban(updateDto.tipoKanban ?? auditoria.tipoKanban, updateDto.tipo ?? auditoria.tipo) === TipoKanban.ESPECIAL &&
        !fechaFinPlaneacion;

      if (fechaFinEjecucion) {
        if (!fechaFinPlaneacion && !esEspecialSinPlaneacion) {
          throw new BadRequestException('Debe especificar la fecha de fin de Planeación antes de la fecha de fin de Ejecución');
        }
        if (fechaFinPlaneacion && fechaFinEjecucion <= fechaFinPlaneacion) {
          throw new BadRequestException('La fecha de fin de Ejecución debe ser posterior al fin de Planeación');
        }
      }
      
      // Si se proporciona fechaFinEjecucion, validar que fechaFin sea posterior
      if (fechaFinEjecucion && fechaFin <= fechaFinEjecucion) {
        throw new BadRequestException('La fecha de fin de la auditoría (fin de Comunicación) debe ser posterior al fin de Ejecución');
      }
    }

    // Actualizar campos básicos
    let equipoAuditorPersonaIdsActualizados: string[] | undefined;
    if (updateDto.equipoAuditores !== undefined) {
      equipoAuditorPersonaIdsActualizados = await this.resolverEquipoAuditorIds(updateDto.equipoAuditores);
    }

    if (
      updateDto.equipoAuditores !== undefined ||
      updateDto.fechaInicio !== undefined ||
      updateDto.fechaFin !== undefined
    ) {
      const fechaInicioValidacion = updateDto.fechaInicio
        ? this.parseDateOnly(updateDto.fechaInicio)
        : auditoria.fechaInicio;
      const fechaFinValidacion = updateDto.fechaFin
        ? this.parseDateOnly(updateDto.fechaFin)
        : auditoria.fechaFin;
      const equipoValidacion = equipoAuditorPersonaIdsActualizados !== undefined
        ? equipoAuditorPersonaIdsActualizados
        : (auditoria.equipoAuditores || [])
          .filter((equipo) => equipo.activo && equipo.personaId)
          .map((equipo) => String(equipo.personaId));

      await this.registrarCrucesEquipoAuditor(
        equipoValidacion,
        fechaInicioValidacion,
        fechaFinValidacion,
        id,
      );
    }

    if (updateDto.nombre !== undefined) auditoria.nombre = updateDto.nombre;
    // Permitir actualizar descripción incluso si es string vacío
    if (updateDto.descripcion !== undefined) {
      auditoria.descripcion = updateDto.descripcion;
    }
    if (updateDto.tipo) auditoria.tipo = updateDto.tipo; // Acepta cualquier string
    if (updateDto.fase) auditoria.fase = updateDto.fase as FaseAuditoria;
    if (updateDto.territorial) auditoria.territorial = updateDto.territorial;
    if (updateDto.sede) auditoria.sede = updateDto.sede;
    if (updateDto.responsable) auditoria.responsable = updateDto.responsable;
    if (updateDto.fechaInicio) auditoria.fechaInicio = this.parseDateOnly(updateDto.fechaInicio);
    if (updateDto.fechaFin) auditoria.fechaFin = this.parseDateOnly(updateDto.fechaFin);
    if (updateDto.fechaFinPlaneacion !== undefined) {
      auditoria.fechaFinPlaneacion = updateDto.fechaFinPlaneacion 
        ? this.parseDateOnly(updateDto.fechaFinPlaneacion) 
        : undefined;
    }
    if (updateDto.fechaInicioEjecucion !== undefined) {
      auditoria.fechaInicioEjecucion = updateDto.fechaInicioEjecucion
        ? this.parseDateOnly(updateDto.fechaInicioEjecucion)
        : undefined;
    }
    if (updateDto.fechaFinEjecucion !== undefined) {
      auditoria.fechaFinEjecucion = updateDto.fechaFinEjecucion 
        ? this.parseDateOnly(updateDto.fechaFinEjecucion) 
        : undefined;
    }
    if (updateDto.fechaInicioComunicacion !== undefined) {
      auditoria.fechaInicioComunicacion = updateDto.fechaInicioComunicacion
        ? this.parseDateOnly(updateDto.fechaInicioComunicacion)
        : undefined;
    }
    if (updateDto.semanasExcluidas !== undefined) {
      auditoria.semanasExcluidas = updateDto.semanasExcluidas;
    }
    if (updateDto.unidadesAuditables !== undefined) {
      auditoria.unidadesAuditables = updateDto.unidadesAuditables;
    }
    if (updateDto.dependenciasAuditadas !== undefined) {
      auditoria.dependenciasAuditadas = updateDto.dependenciasAuditadas;
    }
    if (updateDto.metodologia !== undefined) {
      auditoria.metodologia = updateDto.metodologia.trim() || null;
    }
    if (updateDto.periodoInicio !== undefined) {
      auditoria.periodoInicio = updateDto.periodoInicio
        ? this.parseDateOnly(updateDto.periodoInicio)
        : undefined;
    }
    if (updateDto.periodoFin !== undefined) {
      auditoria.periodoFin = updateDto.periodoFin
        ? this.parseDateOnly(updateDto.periodoFin)
        : undefined;
    }
    if (updateDto.presupuestoEstimado !== undefined) {
      auditoria.presupuestoEstimado = updateDto.presupuestoEstimado;
    }
    if (updateDto.progreso !== undefined) auditoria.progreso = updateDto.progreso;
    if (updateDto.prioridad) auditoria.prioridad = updateDto.prioridad as PrioridadAuditoria;
    if (updateDto.hallazgos !== undefined) auditoria.hallazgos = updateDto.hallazgos;

    // Actualizar campos del Kanban
    if (updateDto.estadoKanban !== undefined) {
      auditoria.estadoKanban = this.normalizeEstadoKanban(updateDto.estadoKanban);
    }
    // Actualizar riesgoKanban - asegurar que se guarde incluso si viene como string
    if (updateDto.riesgoKanban !== undefined) {
      // Validar que el valor sea uno de los permitidos
      const riesgoValido = ['Alto', 'Medio', 'Bajo'].includes(updateDto.riesgoKanban as string);
      if (riesgoValido) {
        auditoria.riesgoKanban = updateDto.riesgoKanban as RiesgoKanban;
      } else {
        console.warn(`[AuditoriasService] Valor de riesgoKanban inválido: ${updateDto.riesgoKanban}`);
      }
    }
    if (updateDto.semaforo !== undefined) auditoria.semaforo = updateDto.semaforo;
    if (updateDto.tipoKanban !== undefined) auditoria.tipoKanban = updateDto.tipoKanban;
    if (updateDto.prioridadKanban !== undefined) auditoria.prioridadKanban = updateDto.prioridadKanban;
    if (updateDto.areaObjetivo !== undefined) auditoria.areaObjetivo = updateDto.areaObjetivo;
    if (updateDto.permiteCambiarObjetivos !== undefined) auditoria.permiteCambiarObjetivos = updateDto.permiteCambiarObjetivos;
    if (updateDto.calificacionRiesgo !== undefined) auditoria.calificacionRiesgo = updateDto.calificacionRiesgo;
    if (updateDto.ultimaActuacion !== undefined) auditoria.ultimaActuacion = updateDto.ultimaActuacion;
    if (updateDto.diasRestantes !== undefined) auditoria.diasRestantes = updateDto.diasRestantes;
    if (updateDto.porcentajeTiempo !== undefined) auditoria.porcentajeTiempo = updateDto.porcentajeTiempo;
    if (updateDto.totalDocumentos !== undefined) auditoria.totalDocumentos = updateDto.totalDocumentos;
    if (updateDto.totalInformes !== undefined) auditoria.totalInformes = updateDto.totalInformes;
    if (updateDto.totalTareas !== undefined) auditoria.totalTareas = updateDto.totalTareas;
    if (updateDto.actividadesCompletas !== undefined) auditoria.actividadesCompletas = updateDto.actividadesCompletas;
    if (updateDto.actividadesPendientes !== undefined) auditoria.actividadesPendientes = updateDto.actividadesPendientes;
    // Asignar IDs de auditores (convertir id_tercero → id_person UUID)
    if (updateDto.auditorLiderId !== undefined) {
      if (updateDto.auditorLiderId !== null) {
        const idPerson = await this.mapIdTerceroToIdPerson(updateDto.auditorLiderId);
        auditoria.auditorLiderId = idPerson;
      } else {
        auditoria.auditorLiderId = null;
      }
    }
    if (updateDto.auditorAsignadoId !== undefined) {
      if (updateDto.auditorAsignadoId !== null) {
        const idPerson = await this.mapIdTerceroToIdPerson(updateDto.auditorAsignadoId);
        auditoria.auditorAsignadoId = idPerson;
      } else {
        auditoria.auditorAsignadoId = null;
      }
    }
    if (updateDto.supervisorAsignadoId !== undefined) {
      if (updateDto.supervisorAsignadoId !== null) {
        const idPerson = await this.mapIdTerceroToIdPerson(updateDto.supervisorAsignadoId);
        auditoria.supervisorAsignadoId = idPerson;
      } else {
        auditoria.supervisorAsignadoId = null;
      }
    }
    // Actualizar alcance - asegurar que se guarde incluso si está vacío
    if (updateDto.alcance !== undefined) {
      auditoria.alcance = updateDto.alcance;
      console.log(`[AuditoriasService] Actualizando alcance: "${updateDto.alcance}"`);
    }
    if (updateDto.procesoAuditado !== undefined) auditoria.procesoAuditado = updateDto.procesoAuditado;
    if (updateDto.responsableAreaNombre !== undefined) auditoria.responsableAreaNombre = updateDto.responsableAreaNombre;
    if (updateDto.responsableAreaCargo !== undefined) auditoria.responsableAreaCargo = updateDto.responsableAreaCargo;
    if (updateDto.responsableAreaEmail !== undefined) auditoria.responsableAreaEmail = updateDto.responsableAreaEmail;
    if (updateDto.fechaReunionApertura) {
      auditoria.fechaReunionApertura = new Date(updateDto.fechaReunionApertura);
    }
    if (updateDto.observacionesAdicionales !== undefined) {
      auditoria.observacionesAdicionales = updateDto.observacionesAdicionales;
    }

    // Actualizar metadata del programa anual
    if (updateDto.programaAnualMetadata !== undefined) {
      console.log('[AuditoriasService] Actualizando programaAnualMetadata:', updateDto.programaAnualMetadata);
      auditoria.programaAnualMetadata = updateDto.programaAnualMetadata;
      console.log('[AuditoriasService] programaAnualMetadata asignado a auditoría:', auditoria.programaAnualMetadata);
    }

    if (
      updateDto.planAnualId !== undefined ||
      updateDto.planAnualVigencia !== undefined ||
      updateDto.vinculadaPlanAnual !== undefined ||
      updateDto.rolDecretoAsociado !== undefined ||
      updateDto.programaAnualMetadata !== undefined
    ) {
      this.applyPlanAnualVinculacion(auditoria, {
        planAnualId: updateDto.planAnualId,
        planAnualVigencia: updateDto.planAnualVigencia,
        vinculadaPlanAnual: updateDto.vinculadaPlanAnual,
        rolDecretoAsociado: updateDto.rolDecretoAsociado,
        programaAnualMetadata: updateDto.programaAnualMetadata ?? auditoria.programaAnualMetadata,
      });
    }

    // Actualizar estado de checkboxes de actividades
    if (updateDto.checklistCompletados !== undefined) {
      // Si ya existe, mergear con el existente, si no, crear nuevo
      const estadoActual = auditoria.checklistCompletados || {};
      auditoria.checklistCompletados = {
        ...estadoActual,
        ...updateDto.checklistCompletados,
      };
    }

    // Actualizar campos de archivo
    if (updateDto.archivada !== undefined) {
      auditoria.archivada = updateDto.archivada;
      // Si se archiva, también desactivar y establecer fecha de archivo
      if (updateDto.archivada) {
        auditoria.activa = false;
        auditoria.fechaArchivo = new Date();
      } else {
        // Si se desarchiva, reactivar
        auditoria.activa = true;
        auditoria.fechaArchivo = undefined;
      }
    }
    if (updateDto.fechaArchivo !== undefined && updateDto.fechaArchivo) {
      auditoria.fechaArchivo = new Date(updateDto.fechaArchivo);
    }
    if (updateDto.activa !== undefined) {
      auditoria.activa = updateDto.activa;
    }

    // Lo que cambia en el documento del Programa Anual queda detallado en el historial (EFDS-1919).
    const impresoDespues = this.datosImpresosPrograma(auditoria);
    const camposImpresosCambiados = (Object.keys(impresoAntes) as Array<keyof typeof impresoAntes>)
      .filter((campo) => impresoAntes[campo] !== impresoDespues[campo]);

    // Detectar cambios importantes antes de guardar
    const estadoAnterior = auditoria.estadoKanban || auditoria.fase;
    const cambios: string[] = [];

    // Guardar cambios en la auditoría
    let saved: any;
    try {
      saved = await this.auditoriaRepository.save(auditoria);
    } catch (error) {
      console.error('[AuditoriasService.update] Error al guardar auditoría:', error);
      if (error && (error.code === '23503' || error.message?.includes('foreign key constraint'))) {
        if (error.message?.includes('plan_anual') || error.detail?.includes('plan_anual')) {
          throw new BadRequestException('El Plan Anual especificado no existe o no es válido en el sistema');
        }
        if (error.message?.includes('auditor_lider') || error.detail?.includes('auditor_lider')) {
          throw new BadRequestException('El Auditor Líder seleccionado no es válido o no existe');
        }
        if (error.message?.includes('auditor_asignado') || error.detail?.includes('auditor_asignado')) {
          throw new BadRequestException('El Auditor Asignado seleccionado no es válido o no existe');
        }
        if (error.message?.includes('supervisor') || error.detail?.includes('supervisor')) {
          throw new BadRequestException('El Supervisor seleccionado no es válido o no existe');
        }
        throw new BadRequestException('No se pudo actualizar la auditoría debido a una referencia no válida (llave foránea)');
      }
      throw new BadRequestException(`Error al actualizar la auditoría en la base de datos: ${error.message}`);
    }

    // Detectar cambios después de guardar
    if (updateDto.estadoKanban && updateDto.estadoKanban !== estadoAnterior) {
      cambios.push(`Estado Kanban: ${estadoAnterior} -> ${updateDto.estadoKanban}`);
    }
    if (updateDto.fase && updateDto.fase !== auditoria.fase) {
      cambios.push(`Fase: ${auditoria.fase} -> ${updateDto.fase}`);
    }
    // Detalle de lo que cambió en la programación: lo muestra el log del programa.
    const etiquetasPrograma: Partial<Record<keyof typeof impresoAntes, string>> = {
      vigencia: 'Vigencia del Programa Anual',
      nombre: 'Nombre',
      tipo: 'Tipo',
      fechaInicio: 'Inicio de planeación',
      fechaFinPlaneacion: 'Fin de planeación',
      fechaInicioEjecucion: 'Inicio de ejecución',
      fechaFinEjecucion: 'Fin de ejecución',
      fechaInicioComunicacion: 'Inicio de comunicación',
      fechaFin: 'Fin de comunicación',
      unidadesAuditables: 'Unidades auditables',
      dependenciasAuditadas: 'Dependencias auditadas',
    };
    for (const campo of camposImpresosCambiados) {
      if (campo === 'enPrograma') {
        cambios.push(impresoDespues.enPrograma ? 'Reincorporada al Programa Anual' : 'Retirada del Programa Anual');
      } else if (campo === 'responsable') {
        cambios.push('Responsable del área actualizado');
      } else {
        cambios.push(`${etiquetasPrograma[campo]}: ${impresoAntes[campo] ?? 'sin dato'} -> ${impresoDespues[campo] ?? 'sin dato'}`);
      }
    }
    cambios.push(
      ...(await this.describirCambioAuditores(auditoresAntes, {
        lider: updateDto.auditorLiderId !== undefined
          ? (updateDto.auditorLiderId ? String(updateDto.auditorLiderId) : null)
          : undefined,
        asignado: updateDto.auditorAsignadoId !== undefined
          ? (updateDto.auditorAsignadoId ? String(updateDto.auditorAsignadoId) : null)
          : undefined,
        equipo: equipoAuditorPersonaIdsActualizados,
      })),
    );

    // Crear notificaciones si hay cambios importantes
    if (cambios.length > 0) {
      try {
        if (updateDto.estadoKanban && updateDto.estadoKanban !== estadoAnterior) {
          await this.crearNotificacionesCambioEstado(saved, estadoAnterior, updateDto.estadoKanban);
        } else {
          await this.crearNotificacionesAuditoriaEditada(saved, cambios);
        }
      } catch (notifError) {
        console.error('[AuditoriasService.update] Error al crear notificaciones:', notifError);
      }
    }

    // Actualizar objetivos si se proporcionan
    if (updateDto.objetivos && Array.isArray(updateDto.objetivos)) {
      // Eliminar objetivos existentes
      if (auditoria.objetivos && auditoria.objetivos.length > 0) {
        await this.objetivoRepository.remove(auditoria.objetivos);
      }

      // Crear nuevos objetivos
      const nuevosObjetivos = updateDto.objetivos
        .filter(descripcion => descripcion && descripcion.trim().length > 0)
        .map((descripcion, index) => {
          return this.objetivoRepository.create({
            auditoriaId: saved.id,
            descripcion: descripcion.trim(),
            orden: index + 1,
          });
        });

      if (nuevosObjetivos.length > 0) {
        try {
          await this.objetivoRepository.save(nuevosObjetivos);
        } catch (error) {
          console.error('[AuditoriasService.update] Error al guardar objetivos:', error);
          throw new BadRequestException('Error al guardar los objetivos de la auditoría');
        }
      }
    }

    // Actualizar criterios si se proporcionan
    if (updateDto.criterios && Array.isArray(updateDto.criterios)) {
      // Eliminar criterios existentes
      if (auditoria.criterios && auditoria.criterios.length > 0) {
        await this.criterioRepository.remove(auditoria.criterios);
      }

      // Crear nuevos criterios
      const nuevosCriterios = updateDto.criterios
        .filter(criterio => criterio && criterio.trim().length > 0)
        .map((criterio, index) => {
          return this.criterioRepository.create({
            auditoriaId: saved.id,
            criterio: criterio.trim(),
            orden: index + 1,
          });
        });

      if (nuevosCriterios.length > 0) {
        try {
          await this.criterioRepository.save(nuevosCriterios);
        } catch (error) {
          console.error('[AuditoriasService.update] Error al guardar criterios:', error);
          throw new BadRequestException('Error al guardar los criterios de la auditoría');
        }
      }
    }

    // Recargar la auditoría con relaciones actualizadas
    let auditoresQueEntran: string[] = [];
    if (updateDto.equipoAuditores !== undefined) {
      // Quiénes estaban antes, para avisarle solo a los que entran (EFDS-873)
      const equipoPrevio = await this.equipoRepository.find({
        where: { auditoriaId: saved.id, activo: true },
      });
      const yaEstaban = new Set(equipoPrevio.map((e) => String(e.personaId)));
      auditoresQueEntran = (equipoAuditorPersonaIdsActualizados || [])
        .map((id) => String(id))
        .filter((id) => !yaEstaban.has(id));

      await this.equipoRepository.update(
        { auditoriaId: saved.id, activo: true },
        { activo: false, fechaRetiro: new Date() },
      );

      const nuevoEquipo = (equipoAuditorPersonaIdsActualizados || []).map((personaUUID) =>
        this.equipoRepository.create({
          auditoriaId: saved.id,
          personaId: personaUUID,
          rol: 'Auditor',
          activo: true,
        }),
      );

      if (nuevoEquipo.length > 0) {
        try {
          await this.equipoRepository.save(nuevoEquipo);
        } catch (error) {
          console.error('[AuditoriasService.update] Error al actualizar equipo de auditores:', error);
          throw new BadRequestException('Error al actualizar el equipo de auditores');
        }
      }
    }

    const auditoriaActualizada = await this.auditoriaRepository.findOne({
      where: { id: saved.id },
      relations: ['objetivos', 'criterios', 'equipoAuditores', 'territorialInfo', 'especialInfo'],
    });

    // Avisar a los auditores que entran al equipo y al líder si cambió (EFDS-873)
    const liderActual = saved.auditorLiderId ? String(saved.auditorLiderId) : '';
    const liderNuevo = liderActual && liderActual !== String(auditoresAntes.lider || '') ? liderActual : null;
    if (auditoresQueEntran.length > 0 || liderNuevo) {
      try {
        await this.notificarAuditoresAsignados(
          auditoriaActualizada || saved,
          auditoresQueEntran,
          liderNuevo,
        );
      } catch (notifError) {
        console.error('[AuditoriasService.update] Error al notificar a los auditores:', notifError);
      }
    }

    // El responsable del área auditada que se asigna o cambia se entera de su designación (EFDS-2325)
    const correoResponsable = (saved.responsableAreaEmail || '').trim();
    if (correoResponsable && correoResponsable.toLowerCase() !== correoResponsableAntes) {
      await this.notificarResponsableAreaDesignado(auditoriaActualizada || saved);
    }

    // ✅ Registrar evento de actualización en el historial si hay cambios importantes
    if (cambios.length > 0) {
      try {
        const { fecha, hora } = getFechaHoraColombia();
        const historialActualizacion = new HistorialAuditoria();
        historialActualizacion.auditoriaId = saved.id;
        historialActualizacion.tipoEvento = TipoEvento.ACTUALIZACION;
        historialActualizacion.fecha = fecha;
        historialActualizacion.hora = hora;
        // historial_auditoria.usuario_id apunta a auth.personas, pero el token trae
        // auth.user.id_user: sin traducirlo la inserción fallaba por llave foránea
        // y la bitácora de actualizaciones nunca se guardaba.
        historialActualizacion.usuarioId = await this.resolverPersonaDeUsuario(usuarioId);
        historialActualizacion.accion = 'Auditoría actualizada';
        historialActualizacion.descripcion = `Cambios realizados: ${cambios.join(', ')}`;
        historialActualizacion.estadoAnterior = estadoAnterior || undefined;
        historialActualizacion.estadoNuevo = updateDto.estadoKanban || updateDto.fase || saved.estadoKanban || saved.fase || undefined;
        historialActualizacion.cambios = cambios.map(c => ({ campo: c, valorAnterior: '', valorNuevo: '' }));
        
        await this.historialRepository.save(historialActualizacion);
      } catch (histError) {
        console.error('[AuditoriasService.update] Error al registrar en historial:', histError);
      }
    }

    // Serializar fechas para evitar problemas de zona horaria
    const resultEntity = auditoriaActualizada || saved;
    await this.resolveAuditoriasResponsables([resultEntity]);
    return this.serializeAuditoria(resultEntity) as any;
  }

  /**
   * Elimina una auditoría
   */
  async delete(id: string): Promise<void> {
    const auditoria = await this.findOne(id);
    await this.auditoriaRepository.remove(auditoria);
  }

  /**
   * Obtiene estadísticas de auditorías
   */
  async getEstadisticas(): Promise<{
    totalAuditorias: number;
    enCurso: number;
    completadas: number;
    hallazgosTotal: number;
    porFase: { fase: string; cantidad: number }[];
    porTipo: { tipo: string; cantidad: number }[];
    porPrioridad: { prioridad: string; cantidad: number }[];
  }> {
    const totalAuditorias = await this.auditoriaRepository.count();
    const enCurso = await this.auditoriaRepository.count({ where: { fase: FaseAuditoria.EN_CURSO } });
    const completadas = await this.auditoriaRepository.count({ where: { fase: FaseAuditoria.COMPLETADA } });

    const auditorias = await this.auditoriaRepository.find();
    const hallazgosTotal = auditorias.reduce((sum, a) => sum + a.hallazgos, 0);

    // Estadísticas por fase
    const porFase = [
      { fase: FaseAuditoria.PLAN_ANUAL, cantidad: 0 },
      { fase: FaseAuditoria.PLANEACION, cantidad: 0 },
      { fase: FaseAuditoria.EN_CURSO, cantidad: 0 },
      { fase: FaseAuditoria.REVISION, cantidad: 0 },
      { fase: FaseAuditoria.COMPLETADA, cantidad: 0 },
    ];

    auditorias.forEach(a => {
      const fase = porFase.find(pf => pf.fase === a.fase);
      if (fase) fase.cantidad++;
    });

    // Estadísticas por tipo
    const tipos = Object.values(TipoAuditoria);
    const porTipo = tipos.map(tipo => ({
      tipo,
      cantidad: auditorias.filter(a => a.tipo === tipo).length,
    }));

    // Estadísticas por prioridad
    const prioridades = Object.values(PrioridadAuditoria);
    const porPrioridad = prioridades.map(prioridad => ({
      prioridad,
      cantidad: auditorias.filter(a => a.prioridad === prioridad).length,
    }));

    return {
      totalAuditorias,
      enCurso,
      completadas,
      hallazgosTotal,
      porFase,
      porTipo,
      porPrioridad,
    };
  }

  /**
   * Obtiene auditorías por fase (útil para el Kanban)
   */
  async findByFase(fase: FaseAuditoria): Promise<Auditoria[]> {
    const auditorias = await this.auditoriaRepository.find({
      where: { fase },
      order: { createdAt: 'DESC' },
    });
    // Serializar fechas para evitar problemas de zona horaria
    return auditorias.map(aud => this.serializeAuditoria(aud));
  }

  /**
   * Actualiza el progreso de una auditoría
   */
  async updateProgreso(id: string, progreso: number): Promise<Auditoria> {
    if (progreso < 0 || progreso > 100) {
      throw new BadRequestException('El progreso debe estar entre 0 y 100');
    }

    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    
    auditoria.progreso = progreso;

    // Si el progreso llega a 100, cambiar fase a completada
    if (progreso === 100 && auditoria.fase !== FaseAuditoria.COMPLETADA) {
      auditoria.fase = FaseAuditoria.COMPLETADA;
    }

    const saved = await this.auditoriaRepository.save(auditoria);
    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Actualiza la fase de una auditoría
   */
  async updateFase(id: string, fase: FaseAuditoria, usuarioId?: string): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    
    // Guardar estado anterior para el historial
    const estadoAnterior = auditoria.estadoKanban;
    const faseAnterior = auditoria.fase;
    
    auditoria.fase = fase;
    
    // ✅ Sincronizar estadoKanban con la fase
    // Mapeo de FaseAuditoria -> EstadoKanban
    const faseToEstadoKanban: Record<FaseAuditoria, EstadoKanban> = {
      [FaseAuditoria.PLAN_ANUAL]: EstadoKanban.PLAN_ANUAL,
      [FaseAuditoria.PLANEACION]: EstadoKanban.PLANEACION,
      [FaseAuditoria.EN_CURSO]: EstadoKanban.EJECUCION,
      [FaseAuditoria.REVISION]: EstadoKanban.COMUNICACION,
      [FaseAuditoria.COMPLETADA]: EstadoKanban.FINALIZADA,
    };
    const estadoNuevo = faseToEstadoKanban[fase] || EstadoKanban.PLAN_ANUAL;
    auditoria.estadoKanban = estadoNuevo;

    // Si se completa, asegurar progreso al 100%
    if (fase === FaseAuditoria.COMPLETADA) {
      auditoria.progreso = 100;
    }

    const saved = await this.auditoriaRepository.save(auditoria);
    
    // ✅ Registrar en el historial
    const { fecha, hora } = getFechaHoraColombia();
    const historial = new HistorialAuditoria();
    historial.auditoriaId = id;
    historial.tipoEvento = TipoEvento.CAMBIO_ESTADO;
    historial.fecha = fecha;
    historial.hora = hora;
    historial.usuarioId = (usuarioId && this.isValidUUID(String(usuarioId))) ? String(usuarioId) : null;
    historial.accion = 'Cambio de estado';
    historial.descripcion = `Auditoría ${auditoria.codigo} cambió de ${estadoAnterior || faseAnterior} a ${estadoNuevo}`;
    historial.estadoAnterior = estadoAnterior || faseAnterior || undefined;
    historial.estadoNuevo = estadoNuevo || undefined;

    await this.historialRepository.save(historial);
    
    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Actualiza el estado Kanban de una auditoría (para drag & drop del frontend)
   * Acepta tanto valores en español como normalizados
   */
  async updateEstadoKanban(id: string, estadoKanbanInput: string, usuarioId?: string, usuarioNombre?: string): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    
    // Guardar estado anterior para el historial
    const estadoAnterior = auditoria.estadoKanban;
    
    const nuevoEstadoKanban = this.normalizeEstadoKanban(estadoKanbanInput);
    
    // Actualizar el estado
    auditoria.estadoKanban = nuevoEstadoKanban;
    
    // Sincronizar la fase del backend (para compatibilidad)
    auditoria.fase = this.mapEstadoKanbanToFase(nuevoEstadoKanban);
    
    // NO PERMITIR cambiar a FINALIZADA sin usar el endpoint específico
    if (nuevoEstadoKanban === EstadoKanban.FINALIZADA) {
      throw new BadRequestException(
        'Para finalizar una auditoría debe usar el endpoint /finalizar y adjuntar el documento de cierre obligatorio'
      );
    }

    const saved = await this.auditoriaRepository.save(auditoria);
    
    try {
      // ✅ 1. Evento estándar predefinido (si está activo)
      await this.notificacionesService.dispararEvento('EVT-KANBAN-001', {
        auditoriaId: saved.id,
        // Los Jefes OCIG configurados en Profesionales OCI se enteran de cada cambio de etapa (EFDS-873).
        usuariosIds: await this.notificacionesService.obtenerJefesOcig(),
        auditoriaCodigo: saved.codigo,
        tituloCustom: `Auditoría movida: ${saved.codigo}`,
        mensajeCustom: `La auditoría "${saved.nombre}" ha sido movida a la etapa: ${nuevoEstadoKanban}.`,
        metadata: {
          auditoriaId: saved.id,
          nuevoEstado: nuevoEstadoKanban,
          accion: 'movimiento_kanban'
        },
        url_accion: `/control-interno/auditorias/${saved.id}`,
      });

      // ✅ 2. Nuevo Motor: Disparar notificaciones personalizadas configuradas con esta condición
      await this.notificacionesService.dispararPorCondicion('Al cambiar de estado Kanban', {
        auditoriaId: saved.id,
        auditoriaCodigo: saved.codigo,
        auditoriaNombre: saved.nombre,
        metadata: {
          etapa: nuevoEstadoKanban,
          accion: 'movimiento_kanban'
        },
        url_accion: `/control-interno/auditorias/${saved.id}`,
      });
    } catch (e) {
      console.error('Error al enviar notificaciones de movimiento Kanban:', e);
    }
    
    // ✅ Registrar en el historial (envuelto en try/catch para no bloquear el cambio de estado)
    try {
      const { fecha, hora } = getFechaHoraColombia();

      // ✅ FIX: Validar que usuarioId sea UUID válido antes de guardarlo en columna uuid
      const uuidSanitizado = (usuarioId && this.isValidUUID(String(usuarioId))) ? String(usuarioId) : null;

      const historial = new HistorialAuditoria();
      historial.auditoriaId = id;
      historial.tipoEvento = TipoEvento.CAMBIO_ESTADO;
      historial.fecha = fecha;
      historial.hora = hora;
      historial.usuarioId = uuidSanitizado;
      historial.nombreUsuario = usuarioNombre || null;
      historial.accion = 'Cambio de estado (Kanban)';
      historial.descripcion = `Auditoría ${auditoria.codigo} cambió de "${estadoAnterior}" a "${nuevoEstadoKanban}"`;
      historial.estadoAnterior = estadoAnterior || undefined;
      historial.estadoNuevo = nuevoEstadoKanban;

      await this.historialRepository.save(historial);
    } catch (historialError) {
      console.error('[updateEstadoKanban] Error al guardar historial (no bloquea cambio de estado):', historialError);
    }
    
    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Finaliza una auditoría con documento de cierre obligatorio (con archivo)
   * El documento debe ser una matriz o formato de cierre formal
   */
  async finalizarAuditoriaConArchivo(
    id: string,
    file: any,
    observaciones: string,
    finalizadaPor: string,
    finalizadaPorId: number | null,
    usuarioId?: string,
  ): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }

    // Validar que no esté ya finalizada
    if (auditoria.estadoKanban === EstadoKanban.FINALIZADA) {
      throw new BadRequestException('La auditoría ya está finalizada');
    }

    const estadoAnterior = auditoria.estadoKanban;

    // Construir URL del archivo (ajustar según configuración del servidor)
    const port = process.env.PORT || '3007';
    const baseUrl = process.env.BASE_URL || `http://localhost:${port}`;
    const fileUrl = `${baseUrl}/uploads/auditorias/cierre/${file.filename}`;

    // Actualizar estado a Finalizada
    auditoria.estadoKanban = EstadoKanban.FINALIZADA;
    auditoria.fase = FaseAuditoria.COMPLETADA;
    auditoria.progreso = 100;
    auditoria.fechaFinalizacion = new Date();
    auditoria.documentoCierre = {
      nombre: file.originalname,
      url: fileUrl,
      tipo: file.mimetype,
      tamano: file.size,
      fechaCarga: new Date().toISOString(),
      cargadoPor: finalizadaPor,
    };
    auditoria.observacionesCierre = observaciones;
    auditoria.finalizadaPor = finalizadaPor;
    auditoria.finalizadaPorId = finalizadaPorId || undefined;

    const saved = await this.auditoriaRepository.save(auditoria);

    // ✅ Registrar en el historial
    const { fecha, hora } = getFechaHoraColombia();
    const historial = new HistorialAuditoria();
    historial.auditoriaId = id;
    historial.tipoEvento = TipoEvento.CAMBIO_ESTADO;
    historial.fecha = fecha;
    historial.hora = hora;
    historial.usuarioId = (usuarioId && this.isValidUUID(String(usuarioId))) ? String(usuarioId) : null;
    historial.accion = 'Finalización de auditoría';
    historial.descripcion = `Auditoría ${auditoria.codigo} finalizada. Documento de cierre: ${file.originalname}`;
    historial.estadoAnterior = estadoAnterior || undefined;
    historial.estadoNuevo = EstadoKanban.FINALIZADA;

    await this.historialRepository.save(historial);

    try {
      // ✅ 1. Evento estándar predefinido
      await this.notificacionesService.dispararEvento('EVT-AUD-004', {
        auditoriaId: saved.id,
        auditoriaCodigo: saved.codigo,
        tituloCustom: `Auditoría finalizada: ${saved.codigo}`,
        mensajeCustom: `La auditoría "${saved.nombre}" ha sido marcada como FINALIZADA con documento de cierre.`,
        metadata: {
          auditoriaId: saved.id,
          accion: 'finalizacion_auditoria'
        },
        url_accion: `/control-interno/auditorias/${saved.id}`,
      });

      // ✅ 2. Nuevo Motor: Disparar notificaciones personalizadas configuradas con esta condición
      await this.notificacionesService.dispararPorCondicion('Al finalizar auditoría', {
        auditoriaId: saved.id,
        auditoriaCodigo: saved.codigo,
        auditoriaNombre: saved.nombre,
        metadata: {
          etapa: 'Finalizada',
          accion: 'finalizacion_auditoria'
        },
        url_accion: `/control-interno/auditorias/${saved.id}`,
      });
    } catch (e) {
      console.error('Error al enviar notificaciones de finalización (con archivo):', e);
    }

    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Finaliza una auditoría con documento de cierre obligatorio
   * El documento debe ser una matriz o formato de cierre formal
   */
  async finalizarAuditoria(id: string, finalizarDto: any, usuarioId?: string): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }

    // Validar que se haya proporcionado el documento de cierre
    if (!finalizarDto.documentoCierre || !finalizarDto.documentoCierre.url) {
      throw new BadRequestException(
        'El documento de cierre (matriz/formato) es obligatorio para finalizar la auditoría'
      );
    }

    // Validar que no esté ya finalizada
    if (auditoria.estadoKanban === EstadoKanban.FINALIZADA) {
      throw new BadRequestException('La auditoría ya está finalizada');
    }

    const estadoAnterior = auditoria.estadoKanban;

    // Actualizar estado a Finalizada
    auditoria.estadoKanban = EstadoKanban.FINALIZADA;
    auditoria.fase = FaseAuditoria.COMPLETADA;
    auditoria.progreso = 100;
    auditoria.fechaFinalizacion = new Date();
    auditoria.documentoCierre = finalizarDto.documentoCierre;
    auditoria.observacionesCierre = finalizarDto.observacionesCierre;
    auditoria.finalizadaPor = finalizarDto.finalizadaPor;
    auditoria.finalizadaPorId = finalizarDto.finalizadaPorId;

    const saved = await this.auditoriaRepository.save(auditoria);

    // ✅ Registrar en el historial
    const { fecha, hora } = getFechaHoraColombia();

    const historial = new HistorialAuditoria();
    historial.auditoriaId = id;
    historial.tipoEvento = TipoEvento.CAMBIO_ESTADO;
    historial.fecha = fecha;
    historial.hora = hora;
    historial.usuarioId = (usuarioId && this.isValidUUID(String(usuarioId))) ? String(usuarioId) : null;
    historial.accion = 'Finalización de auditoría';
    historial.descripcion = `Auditoría ${auditoria.codigo} finalizada. Documento de cierre: ${finalizarDto.documentoCierre.nombre}`;
    historial.estadoAnterior = estadoAnterior || undefined;
    historial.estadoNuevo = EstadoKanban.FINALIZADA;

    await this.historialRepository.save(historial);

    try {
      // ✅ 1. Evento estándar predefinido
      await this.notificacionesService.dispararEvento('EVT-AUD-004', {
        auditoriaId: saved.id,
        auditoriaCodigo: saved.codigo,
        tituloCustom: `Auditoría finalizada: ${saved.codigo}`,
        mensajeCustom: `La auditoría "${saved.nombre}" ha sido marcada como FINALIZADA con documento de cierre.`,
        metadata: {
          auditoriaId: saved.id,
          accion: 'finalizacion_auditoria'
        },
        url_accion: `/control-interno/auditorias/${saved.id}`,
      });

      // ✅ 2. Nuevo Motor: Disparar notificaciones personalizadas configuradas con esta condición
      await this.notificacionesService.dispararPorCondicion('Al finalizar auditoría', {
        auditoriaId: saved.id,
        auditoriaCodigo: saved.codigo,
        auditoriaNombre: saved.nombre,
        metadata: {
          etapa: 'Finalizada',
          accion: 'finalizacion_auditoria'
        },
        url_accion: `/control-interno/auditorias/${saved.id}`,
      });
    } catch (e) {
      console.error('Error al enviar notificaciones de finalización:', e);
    }

    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Resumen ejecutivo para el Informe de Cierre (Sección 2 - auto-compilado)
   */
  async getResumenEjecutivoCierre(id: string): Promise<any> {
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id },
      relations: ['objetivos', 'equipoAuditores'],
    });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    const fechaInicio = auditoria.fechaInicio instanceof Date
      ? auditoria.fechaInicio.toISOString().split('T')[0]
      : String(auditoria.fechaInicio).split('T')[0];
    const fechaFin = auditoria.fechaFin instanceof Date
      ? auditoria.fechaFin.toISOString().split('T')[0]
      : String(auditoria.fechaFin).split('T')[0];
    return {
      codigo: auditoria.codigo,
      nombre: auditoria.nombre,
      procesoAuditado: auditoria.nombre,
      fechaInicio,
      fechaFin,
      auditorLider: auditoria.auditorLiderId,
      totalHallazgos: auditoria.hallazgos ?? 0,
      observacionesCierre: auditoria.observacionesCierre,
      leccionesAprendidas: auditoria.leccionesAprendidas,
      recomendacionesFuturasAuditorias: auditoria.recomendacionesFuturasAuditorias,
      informeCierreAprobado: auditoria.informeCierreAprobado,
    };
  }

  /**
   * Actualiza borrador del Informe de Cierre (lecciones y recomendaciones)
   */
  async updateInformeCierre(
    id: string,
    dto: { leccionesAprendidas?: string; recomendacionesFuturasAuditorias?: string },
  ): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    if (auditoria.informeCierreAprobado) {
      throw new BadRequestException('El informe de cierre ya fue aprobado y no puede modificarse');
    }
    if (dto.leccionesAprendidas !== undefined) auditoria.leccionesAprendidas = dto.leccionesAprendidas;
    if (dto.recomendacionesFuturasAuditorias !== undefined) auditoria.recomendacionesFuturasAuditorias = dto.recomendacionesFuturasAuditorias;
    const saved = await this.auditoriaRepository.save(auditoria);
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Aprueba el Informe de Cierre (Jefe OCI). Pasa la auditoría a Finalizada.
   * Debe llamarse solo cuando todas las acciones estén verificadas (validación en controller).
   * aprobadoPorId puede ser number (id_tercero) o string (UUID) del token.
   */
  async aprobarInformeCierre(
    id: string,
    aprobadoPor: string,
    aprobadoPorId?: number | string,
  ): Promise<Auditoria> {
    // Resolver UUID a id_tercero (bigint). Las columnas finalizada_por_id e informe_cierre_aprobado_por_id son integer.
    let idTercero: number | null = null;
    if (typeof aprobadoPorId === 'string') {
      idTercero = await this.getUserIdTerceroFromUUID(aprobadoPorId);
    } else if (typeof aprobadoPorId === 'number') {
      idTercero = aprobadoPorId;
    }

    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    if (auditoria.informeCierreAprobado) {
      throw new BadRequestException('El informe de cierre ya fue aprobado');
    }
    if (auditoria.estadoKanban === EstadoKanban.FINALIZADA) {
      throw new BadRequestException('La auditoría ya está finalizada');
    }
    const estadoAnterior = auditoria.estadoKanban;
    auditoria.informeCierreAprobado = true;
    auditoria.informeCierreAprobadoPor = aprobadoPor;
    auditoria.informeCierreAprobadoPorId = idTercero ?? null;
    auditoria.informeCierreAprobadoAt = new Date();
    auditoria.estadoKanban = EstadoKanban.FINALIZADA;
    auditoria.fase = FaseAuditoria.COMPLETADA;
    auditoria.progreso = 100;
    if (!auditoria.fechaFinalizacion) auditoria.fechaFinalizacion = new Date();
    if (!auditoria.finalizadaPor) auditoria.finalizadaPor = aprobadoPor;
    if (auditoria.finalizadaPorId == null && idTercero != null) auditoria.finalizadaPorId = idTercero;
    const saved = await this.auditoriaRepository.save(auditoria);

    const { fecha, hora } = getFechaHoraColombia();
    const historial = new HistorialAuditoria();
    historial.auditoriaId = id;
    historial.tipoEvento = TipoEvento.CAMBIO_ESTADO;
    historial.fecha = fecha;
    historial.hora = hora;
    const uuidPersona = typeof aprobadoPorId === 'string' ? aprobadoPorId : (idTercero ? await this.mapIdTerceroToIdPerson(idTercero) : null);
    historial.usuarioId = uuidPersona;
    historial.accion = 'Aprobación Informe de Cierre';
    historial.descripcion = `Informe de cierre aprobado por Jefe OCI. Auditoría ${auditoria.codigo} cerrada.`;
    historial.estadoAnterior = estadoAnterior;
    historial.estadoNuevo = EstadoKanban.FINALIZADA;
    await this.historialRepository.save(historial);

    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Incrementa el contador de hallazgos
   */
  async incrementarHallazgos(id: string): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    
    auditoria.hallazgos += 1;
    const saved = await this.auditoriaRepository.save(auditoria);
    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Decrementa el contador de hallazgos
   */
  async decrementarHallazgos(id: string): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    }
    
    if (auditoria.hallazgos > 0) {
      auditoria.hallazgos -= 1;
    }
    const saved = await this.auditoriaRepository.save(auditoria);
    // Serializar fechas para evitar problemas de zona horaria
    return this.serializeAuditoria(saved) as any;
  }

  /**
   * Obtiene todas las auditorías para el Kanban con todas las relaciones
   */
  async findAllKanban(): Promise<AuditoriaKanbanDto[]> {
    try {
      const auditorias = await this.auditoriaRepository.find({
        where: { activa: true },
        relations: ['objetivos', 'equipoAuditores', 'territorialInfo', 'especialInfo'],
        order: { createdAt: 'DESC' },
      });

      // 🔍 LOG: Verificar si campos de aprobación están en la entidad
      console.log('🔍 [findAllKanban] Auditorías cargadas:', auditorias.length);
      if (auditorias.length > 0) {
        console.log('🔍 [findAllKanban] Primera auditoría - campos aprobación:', {
          aprobada: auditorias[0].aprobada,
          fechaAprobacion: auditorias[0].fechaAprobacion,
          aprobadaPor: auditorias[0].aprobadaPor,
          aprobadaPorId: auditorias[0].aprobadaPorId,
        });
      }

      await this.resolveAuditoriasResponsables(auditorias);
      await this.aplicarConteoDocumentosExpediente(auditorias);

      // Si no hay auditorías, retornar array vacío
      if (!auditorias || auditorias.length === 0) {
        return [];
      }

      // Obtener información de personas desde auth.personas usando query raw
      const auditoriasConPersonas = await Promise.all(
        auditorias.map(async (auditoria) => {
          try {
            // Obtener datos de personas desde auth.personas
            let auditorLider: PersonaDto | undefined;
            let auditorAsignado: PersonaDto | undefined;

            if (auditoria.auditorLiderId) {
              try {
                const lider = await this.auditoriaRepository.query(
                  `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
                   FROM auth.personas 
                   WHERE id_person = $1`,
                  [auditoria.auditorLiderId]
                );
                if (lider && lider.length > 0 && lider[0]) {
                  const p = lider[0];
                  const nombreCompleto = p.nom_largo || 'Usuario Desconocido';
                  const iniciales = this.getIniciales(nombreCompleto);
                  auditorLider = {
                    nombre: nombreCompleto,
                    cargo: 'Auditor Líder',
                    iniciales,
                    tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
                    numeroIdentificacion: p.num_identificacion || '',
                  };
                }
              } catch (error) {
                console.error(`Error al obtener auditor líder ${auditoria.auditorLiderId}:`, error);
                // Continuar sin auditor líder si hay error
              }
            }

            if (auditoria.auditorAsignadoId) {
              try {
                const asignado = await this.auditoriaRepository.query(
                  `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
                   FROM auth.personas 
                   WHERE id_person = $1`,
                  [auditoria.auditorAsignadoId]
                );
                if (asignado && asignado.length > 0 && asignado[0]) {
                  const p = asignado[0];
                  const nombreCompleto = p.nom_largo || 'Usuario Desconocido';
                  const iniciales = this.getIniciales(nombreCompleto);
                  auditorAsignado = {
                    nombre: nombreCompleto,
                    cargo: 'Auditor',
                    iniciales,
                    tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
                    numeroIdentificacion: p.num_identificacion || '',
                  };
                }
              } catch (error) {
                console.error(`Error al obtener auditor asignado ${auditoria.auditorAsignadoId}:`, error);
                // Continuar sin auditor asignado si hay error
              }
            }

            // Obtener nombres del equipo de auditores
            const equipoActivo = auditoria.equipoAuditores?.filter(e => e.activo) || [];
            
            // Si no hay auditorLider pero hay equipoAuditores, usar el primero como auditor líder
            if (!auditorLider && equipoActivo.length > 0) {
              try {
                const primerMiembro = equipoActivo[0];
                if (primerMiembro.personaId) {
                  const lider = await this.auditoriaRepository.query(
                    `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
                     FROM auth.personas 
                     WHERE id_tercero = $1`,
                    [primerMiembro.personaId]
                  );
                  if (lider && lider.length > 0 && lider[0]) {
                    const p = lider[0];
                    const nombreCompleto = p.nom_largo || 'Usuario Desconocido';
                    const iniciales = this.getIniciales(nombreCompleto);
                    auditorLider = {
                      nombre: nombreCompleto,
                      cargo: 'Auditor Líder',
                      iniciales,
                      tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
                      numeroIdentificacion: p.num_identificacion || '',
                    };
                  }
                }
              } catch (error) {
                console.error(`Error al obtener auditor líder del equipo ${equipoActivo[0]?.personaId}:`, error);
                // Continuar sin auditor líder si hay error
              }
            }
            
            const equipoNombres = await Promise.all(
              equipoActivo.map(async (equipo) => {
                try {
                  if (!equipo.personaId) return 'N/A';
                  const persona = await this.auditoriaRepository.query(
                    `SELECT nom_largo FROM auth.personas WHERE id_tercero = $1`,
                    [equipo.personaId]
                  );
                  return persona && persona.length > 0 && persona[0]?.nom_largo 
                    ? persona[0].nom_largo 
                    : 'N/A';
                } catch (error) {
                  console.error(`Error al obtener persona del equipo ${equipo.personaId}:`, error);
                  return 'N/A';
                }
              })
            );

            // Formatear fechas a DD/MM/YYYY con validación
            const fechaInicio = auditoria.fechaInicio 
              ? this.formatDateDDMMYYYY(auditoria.fechaInicio)
              : '';
            const fechaFin = auditoria.fechaFin 
              ? this.formatDateDDMMYYYY(auditoria.fechaFin)
              : '';

            // Mapear objetivos con validación
            const objetivos: ObjetivoDto[] = (auditoria.objetivos || [])
              .filter(obj => obj && obj.activo)
              .sort((a, b) => (a.orden || 0) - (b.orden || 0))
              .map(obj => ({
                id: obj.id,
                descripcion: obj.descripcion || '',
              }));

            return {
              id: auditoria.id,
              codigo: auditoria.codigo || '',
              titulo: auditoria.nombre || '',
              descripcion: auditoria.descripcion || '',
              estado: auditoria.estadoKanban || this.mapFaseToEstadoKanban(auditoria.fase),
              riesgo: auditoria.riesgoKanban || 'Medio',
              semaforo: auditoria.semaforo || 'verde',
              territorial: auditoria.territorial || '',
              auditorLider,
              auditorAsignado,
              fechaInicio,
              fechaFin,
              progreso: auditoria.progreso ?? 0,
              hallazgos: auditoria.hallazgos ?? 0,
              diasRestantes: auditoria.diasRestantes ?? (auditoria.fechaFin ? this.calcularDiasRestantes(auditoria.fechaFin) : 0),
              porcentajeTiempo: auditoria.porcentajeTiempo ?? (auditoria.fechaInicio && auditoria.fechaFin ? this.calcularPorcentajeTiempo(auditoria.fechaInicio, auditoria.fechaFin) : 0),
              ultimaActuacion: auditoria.ultimaActuacion,
              objetivos,
              calificacionRiesgo: auditoria.calificacionRiesgo,
              documentos: auditoria.totalDocumentos ?? 0,
              informes: auditoria.totalInformes ?? 0,
              tareas: auditoria.totalTareas ?? 0,
              tipo: auditoria.tipo || 'Gestión',
              tipoKanban: auditoria.tipoKanban || 'regular',
              prioridad: auditoria.prioridadKanban || 'media',
              areaObjetivo: auditoria.areaObjetivo,
              permiteCambiarObjetivos: auditoria.permiteCambiarObjetivos ?? true,
              equipoAuditores: equipoNombres,
              territorialInfo: auditoria.territorialInfo ? {
                nombre: auditoria.territorialInfo.nombre || '',
                ciudad: auditoria.territorialInfo.ciudad || '',
                departamento: auditoria.territorialInfo.departamento || '',
              } : undefined,
              especial: auditoria.especialInfo ? {
                tipoMotivo: auditoria.especialInfo.tipoMotivo || '',
                solicitante: auditoria.especialInfo.solicitante || '',
                justificacion: auditoria.especialInfo.justificacion || '',
              } : undefined,
              actividadesCompletas: auditoria.actividadesCompletas ?? false,
              actividadesPendientes: auditoria.actividadesPendientes ?? 0,
              alcance: auditoria.alcance || '',
              unidadesAuditables: auditoria.unidadesAuditables || [],
              dependenciasAuditadas: auditoria.dependenciasAuditadas || [],
              metodologia: auditoria.metodologia || '',
              observacionesAdicionales: auditoria.observacionesAdicionales || '', // ✅ CAMPO AGREGADO
              programaAnualMetadata: auditoria.programaAnualMetadata || undefined, // Incluir metadata del programa anual
              // ✅ RESPONSABLE DEL ÁREA AUDITADA — campos reales de la BD
              responsable: auditoria.responsable || undefined,
              // ✅ CAMPOS DE APROBACIÓN
              aprobada: auditoria.aprobada ?? false,
              fechaAprobacion: auditoria.fechaAprobacion ? this.serializeDate(auditoria.fechaAprobacion) : undefined,
              aprobadaPor: auditoria.aprobadaPor,
              aprobadaPorId: auditoria.aprobadaPorId ? Number(auditoria.aprobadaPorId) : undefined,
              // ✅ CAMPOS DE CRONOGRAMA PARA WIZARD
              fechaFinPlaneacion: auditoria.fechaFinPlaneacion ? this.serializeDate(auditoria.fechaFinPlaneacion) : undefined,
              fechaInicioEjecucion: auditoria.fechaInicioEjecucion ? this.serializeDate(auditoria.fechaInicioEjecucion) : undefined,
              fechaFinEjecucion: auditoria.fechaFinEjecucion ? this.serializeDate(auditoria.fechaFinEjecucion) : undefined,
              fechaInicioComunicacion: auditoria.fechaInicioComunicacion ? this.serializeDate(auditoria.fechaInicioComunicacion) : undefined,
              // ✅ RESPONSABLE DEL ÁREA AUDITADA
              responsableAreaNombre: auditoria.responsableAreaNombre || undefined,
              responsableAreaCargo: auditoria.responsableAreaCargo || undefined,
              responsableAreaEmail: auditoria.responsableAreaEmail || undefined,
            };
          } catch (error) {
            console.error(`Error al procesar auditoría ${auditoria.id}:`, error);
            // Retornar un objeto básico en caso de error
            return {
              id: auditoria.id,
              codigo: auditoria.codigo || '',
              titulo: auditoria.nombre || 'Auditoría sin nombre',
              descripcion: auditoria.descripcion || '',
              estado: auditoria.estadoKanban || this.mapFaseToEstadoKanban(auditoria.fase),
              riesgo: auditoria.riesgoKanban || 'Medio',
              semaforo: auditoria.semaforo || 'verde',
              territorial: auditoria.territorial || '',
              auditorLider: undefined,
              auditorAsignado: undefined,
              fechaInicio: auditoria.fechaInicio ? this.formatDateDDMMYYYY(auditoria.fechaInicio) : '',
              fechaFin: auditoria.fechaFin ? this.formatDateDDMMYYYY(auditoria.fechaFin) : '',
              progreso: auditoria.progreso ?? 0,
              hallazgos: auditoria.hallazgos ?? 0,
              diasRestantes: 0,
              porcentajeTiempo: 0,
              ultimaActuacion: undefined,
              objetivos: [],
              calificacionRiesgo: undefined,
              documentos: 0,
              informes: 0,
              tareas: 0,
              tipo: auditoria.tipo || 'Gestión',
              tipoKanban: auditoria.tipoKanban || 'regular',
              prioridad: auditoria.prioridadKanban || 'media',
              areaObjetivo: undefined,
              permiteCambiarObjetivos: true,
              equipoAuditores: [],
              territorialInfo: undefined,
              especial: undefined,
              actividadesCompletas: false,
              actividadesPendientes: 0,
              alcance: '',
              observacionesAdicionales: auditoria.observacionesAdicionales || '', // ✅ CAMPO AGREGADO EN FALLBACK
              // ✅ RESPONSABLE DEL ÁREA AUDITADA EN FALLBACK
              responsable: auditoria.responsable || undefined,
              // ✅ CAMPOS DE APROBACIÓN EN FALLBACK
              aprobada: auditoria.aprobada ?? false,
              fechaAprobacion: auditoria.fechaAprobacion ? this.serializeDate(auditoria.fechaAprobacion) : undefined,
              aprobadaPor: auditoria.aprobadaPor,
              aprobadaPorId: auditoria.aprobadaPorId ? Number(auditoria.aprobadaPorId) : undefined,
              // ✅ CAMPOS DE CRONOGRAMA EN FALLBACK
              fechaFinPlaneacion: auditoria.fechaFinPlaneacion ? this.serializeDate(auditoria.fechaFinPlaneacion) : undefined,
              fechaInicioEjecucion: auditoria.fechaInicioEjecucion ? this.serializeDate(auditoria.fechaInicioEjecucion) : undefined,
              fechaFinEjecucion: auditoria.fechaFinEjecucion ? this.serializeDate(auditoria.fechaFinEjecucion) : undefined,
              fechaInicioComunicacion: auditoria.fechaInicioComunicacion ? this.serializeDate(auditoria.fechaInicioComunicacion) : undefined,
              // ✅ RESPONSABLE DEL ÁREA AUDITADA EN FALLBACK
              responsableAreaNombre: auditoria.responsableAreaNombre || undefined,
              responsableAreaCargo: auditoria.responsableAreaCargo || undefined,
              responsableAreaEmail: auditoria.responsableAreaEmail || undefined,
            };
          }
        })
      );

      // 🔍 LOG: Verificar si campos llegaron al DTO
      console.log('🔍 [findAllKanban] DTO generado - primera auditoría:', {
        id: auditoriasConPersonas[0]?.id,
        aprobada: auditoriasConPersonas[0]?.['aprobada'],
        fechaAprobacion: auditoriasConPersonas[0]?.['fechaAprobacion'],
        aprobadaPor: auditoriasConPersonas[0]?.['aprobadaPor'],
        aprobadaPorId: auditoriasConPersonas[0]?.['aprobadaPorId'],
      });

      return auditoriasConPersonas;
    } catch (error) {
      console.error('Error en findAllKanban:', error);
      // Si hay un error crítico, retornar array vacío en lugar de lanzar excepción
      // Esto permite que el frontend muestre un estado vacío en lugar de un error
      return [];
    }
  }

  /**
   * Obtiene todas las auditorías archivadas para el Kanban
   */
  async findAllKanbanArchivadas(): Promise<AuditoriaKanbanDto[]> {
    const auditorias = await this.auditoriaRepository.find({
      where: { archivada: true },
      relations: ['objetivos', 'equipoAuditores', 'territorialInfo', 'especialInfo'],
      order: { fechaArchivo: 'DESC' },
    });

    await this.resolveAuditoriasResponsables(auditorias);
    await this.aplicarConteoDocumentosExpediente(auditorias);

    // Obtener información de personas desde auth.personas usando query raw
    const auditoriasConPersonas = await Promise.all(
      auditorias.map(async (auditoria) => {
        // Obtener datos de personas desde auth.personas
        let auditorLider: PersonaDto | undefined;
        let auditorAsignado: PersonaDto | undefined;

        if (auditoria.auditorLiderId) {
          const lider = await this.auditoriaRepository.query(
            `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
             FROM auth.personas 
             WHERE id_person = $1`,
            [auditoria.auditorLiderId]
          );
          if (lider && lider.length > 0) {
            const p = lider[0];
            const iniciales = this.getIniciales(p.nom_largo);
            auditorLider = {
              nombre: p.nom_largo,
              cargo: 'Auditor Líder',
              iniciales,
              tipoIdentificacion: p.tip_identificacion || 'CC',
              numeroIdentificacion: p.num_identificacion,
            };
          }
        }

        if (auditoria.auditorAsignadoId) {
          const asignado = await this.auditoriaRepository.query(
            `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
             FROM auth.personas 
             WHERE id_person = $1`,
            [auditoria.auditorAsignadoId]
          );
          if (asignado && asignado.length > 0) {
            const p = asignado[0];
            const iniciales = this.getIniciales(p.nom_largo);
            auditorAsignado = {
              nombre: p.nom_largo,
              cargo: 'Auditor',
              iniciales,
              tipoIdentificacion: p.tip_identificacion || 'CC',
              numeroIdentificacion: p.num_identificacion,
            };
          }
        }

        // Obtener nombres del equipo de auditores
        const equipoActivo = auditoria.equipoAuditores?.filter(e => e.activo) || [];
        
        // Si no hay auditorLider pero hay equipoAuditores, usar el primero como auditor líder
        if (!auditorLider && equipoActivo.length > 0) {
          try {
            const primerMiembro = equipoActivo[0];
            if (primerMiembro.personaId) {
              const lider = await this.auditoriaRepository.query(
                `SELECT nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
                 FROM auth.personas 
                 WHERE id_tercero = $1`,
                [primerMiembro.personaId]
              );
              if (lider && lider.length > 0 && lider[0]) {
                const p = lider[0];
                const nombreCompleto = p.nom_largo || 'Usuario Desconocido';
                const iniciales = this.getIniciales(nombreCompleto);
                auditorLider = {
                  nombre: nombreCompleto,
                  cargo: 'Auditor Líder',
                  iniciales,
                  tipoIdentificacion: (p.tip_identificacion || 'CC') as 'CC' | 'CE' | 'TI' | 'PA',
                  numeroIdentificacion: p.num_identificacion || '',
                };
              }
            }
          } catch (error) {
            console.error(`Error al obtener auditor líder del equipo ${equipoActivo[0]?.personaId}:`, error);
            // Continuar sin auditor líder si hay error
          }
        }
        
        const equipoNombres = await Promise.all(
          equipoActivo.map(async (equipo) => {
            try {
              if (!equipo.personaId) return 'N/A';
              const persona = await this.auditoriaRepository.query(
                `SELECT nom_largo FROM auth.personas WHERE id_tercero = $1`,
                [equipo.personaId]
              );
              return persona && persona.length > 0 ? persona[0].nom_largo : 'N/A';
            } catch (error) {
              console.error(`Error al obtener persona del equipo ${equipo.personaId}:`, error);
              return 'N/A';
            }
          })
        );

        // Formatear fechas a DD/MM/YYYY
        const fechaInicio = this.formatDateDDMMYYYY(auditoria.fechaInicio);
        const fechaFin = this.formatDateDDMMYYYY(auditoria.fechaFin);

        // Mapear objetivos
        const objetivos: ObjetivoDto[] = (auditoria.objetivos || [])
          .filter(obj => obj.activo)
          .sort((a, b) => a.orden - b.orden)
          .map(obj => ({
            id: obj.id,
            descripcion: obj.descripcion,
          }));

        return {
          id: auditoria.id,
          codigo: auditoria.codigo,
          titulo: auditoria.nombre,
          descripcion: auditoria.descripcion,
          estado: auditoria.estadoKanban || this.mapFaseToEstadoKanban(auditoria.fase),
          riesgo: auditoria.riesgoKanban || 'Medio',
          semaforo: auditoria.semaforo || 'verde',
          territorial: auditoria.territorial,
          auditorLider,
          auditorAsignado,
          fechaInicio,
          fechaFin,
          progreso: auditoria.progreso,
          hallazgos: auditoria.hallazgos,
          diasRestantes: auditoria.diasRestantes || this.calcularDiasRestantes(auditoria.fechaFin),
          porcentajeTiempo: auditoria.porcentajeTiempo || this.calcularPorcentajeTiempo(auditoria.fechaInicio, auditoria.fechaFin),
          ultimaActuacion: auditoria.ultimaActuacion,
          objetivos,
          calificacionRiesgo: auditoria.calificacionRiesgo,
          documentos: auditoria.totalDocumentos,
          informes: auditoria.totalInformes,
          tareas: auditoria.totalTareas,
          tipo: auditoria.tipo || 'Gestión',
          tipoKanban: auditoria.tipoKanban || 'regular',
          prioridad: auditoria.prioridadKanban || 'media',
          areaObjetivo: auditoria.areaObjetivo,
          permiteCambiarObjetivos: auditoria.permiteCambiarObjetivos,
          equipoAuditores: equipoNombres,
          territorialInfo: auditoria.territorialInfo ? {
            nombre: auditoria.territorialInfo.nombre,
            ciudad: auditoria.territorialInfo.ciudad,
            departamento: auditoria.territorialInfo.departamento,
          } : undefined,
          especial: auditoria.especialInfo ? {
            tipoMotivo: auditoria.especialInfo.tipoMotivo,
            solicitante: auditoria.especialInfo.solicitante,
            justificacion: auditoria.especialInfo.justificacion,
          } : undefined,
          actividadesCompletas: auditoria.actividadesCompletas,
          actividadesPendientes: auditoria.actividadesPendientes,
          alcance: auditoria.alcance || '',
          // ✅ CAMPOS DE APROBACIÓN
          aprobada: auditoria.aprobada ?? false,
          fechaAprobacion: auditoria.fechaAprobacion ? this.serializeDate(auditoria.fechaAprobacion) : undefined,
          aprobadaPor: auditoria.aprobadaPor,
          aprobadaPorId: auditoria.aprobadaPorId ? Number(auditoria.aprobadaPorId) : undefined,
        };
      })
    );

    return auditoriasConPersonas;
  }

  /**
   * Helper: Obtiene iniciales de un nombre
   */
  private getIniciales(nombre: string): string {
    const partes = nombre.split(' ');
    if (partes.length >= 2) {
      return (partes[0][0] + partes[1][0]).toUpperCase();
    }
    return nombre.substring(0, 2).toUpperCase();
  }

  /**
   * Helper: Formatea fecha a DD/MM/YYYY
   */
  private formatDateDDMMYYYY(date: Date | string): string {
    if (!date) return '';
    
    // Si es string en formato YYYY-MM-DD, parsearlo directamente sin timezone
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [year, month, day] = date.split('-');
      return `${day}/${month}/${year}`;
    }
    
    // Si es Date o string en otro formato
    const d = typeof date === 'string' ? new Date(date) : date;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  }

  /**
   * Helper: Mapea fase a estado Kanban
   */
  private mapFaseToEstadoKanban(fase: FaseAuditoria): string {
    const mapping = {
      [FaseAuditoria.PLAN_ANUAL]: 'Plan Anual',
      [FaseAuditoria.PLANEACION]: 'Planeación',
      [FaseAuditoria.EN_CURSO]: 'Ejecución',
      [FaseAuditoria.REVISION]: 'Comunicación',
      [FaseAuditoria.COMPLETADA]: 'Finalizada',
    };
    return mapping[fase] || 'Planeación';
  }

  /**
   * Helper: Calcula días restantes
   */
  private calcularDiasRestantes(fechaFin: Date | string): number {
    const fin = typeof fechaFin === 'string' ? new Date(fechaFin) : fechaFin;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    fin.setHours(0, 0, 0, 0);
    const diff = Math.ceil((fin.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(0, diff);
  }

  /**
   * Helper: Calcula porcentaje de tiempo transcurrido
   */
  private calcularPorcentajeTiempo(fechaInicio: Date | string, fechaFin: Date | string): number {
    const inicio = typeof fechaInicio === 'string' ? new Date(fechaInicio) : fechaInicio;
    const fin = typeof fechaFin === 'string' ? new Date(fechaFin) : fechaFin;
    const hoy = new Date();
    
    const total = fin.getTime() - inicio.getTime();
    const transcurrido = hoy.getTime() - inicio.getTime();
    
    if (total <= 0) return 100;
    const porcentaje = Math.round((transcurrido / total) * 100);
    return Math.max(0, Math.min(100, porcentaje));
  }

  /**
   * Cantidad de documentos del expediente por auditoría con el mismo criterio de
   * Expediente → Documentación: documentos + evidencias (sin duplicar) + documento de cierre (EFDS-1614).
   */
  async contarDocumentosExpediente(ids: string[]): Promise<Map<string, number>> {
    const conteo = new Map<string, number>();
    const idsValidos = (ids || []).filter(Boolean).map(String);
    if (idsValidos.length === 0) return conteo;
    try {
      const filas = await this.auditoriaRepository.query(
        `SELECT a.id::text AS id,
                (SELECT COUNT(*) FROM control_interno.documento d WHERE d.auditoria_id = a.id)
              + (SELECT COUNT(*)
                   FROM control_interno.evidencia_documento e
                   LEFT JOIN control_interno.hallazgo h ON h.id = e.hallazgo_id
                  WHERE (e.auditoria_id = a.id OR h.auditoria_id = a.id)
                    AND NOT EXISTS (
                      SELECT 1 FROM control_interno.documento d2 WHERE d2.id = e.id AND d2.auditoria_id = a.id
                    ))
              + CASE WHEN COALESCE(a.documento_cierre->>'url', '') <> '' THEN 1 ELSE 0 END AS total
           FROM control_interno.auditoria a
          WHERE a.id = ANY($1::uuid[])`,
        [idsValidos],
      );
      for (const fila of filas) conteo.set(String(fila.id), Number(fila.total) || 0);
    } catch (error) {
      console.warn('[AuditoriasService.contarDocumentosExpediente] No se pudo contar documentos:', error);
    }
    return conteo;
  }

  private async aplicarConteoDocumentosExpediente(auditorias: Auditoria[]): Promise<void> {
    const conteo = await this.contarDocumentosExpediente((auditorias || []).map((a) => a.id));
    for (const auditoria of auditorias || []) {
      const total = conteo.get(String(auditoria.id));
      if (total !== undefined) auditoria.totalDocumentos = total;
    }
  }

  /**
   * Calcula dinámicamente los contadores de documentos e informes para una auditoría
   */
  private async calcularContadoresDocumentos(auditoriaId: string): Promise<{ documentos: number; informes: number }> {
    try {
      // Contar documentos totales (solo versiones originales, no versiones anteriores)
      const totalDocumentos = await this.documentoRepository
        .createQueryBuilder('documento')
        .where('documento.auditoriaId = :auditoriaId', { auditoriaId })
        .andWhere('documento.versionAnteriorId IS NULL')
        .getCount();

      // Contar informes totales (solo versiones originales)
      const totalInformes = await this.documentoRepository
        .createQueryBuilder('documento')
        .where('documento.auditoriaId = :auditoriaId', { auditoriaId })
        .andWhere('documento.versionAnteriorId IS NULL')
        .andWhere('documento.tipoDocumento IN (:...tipos)', {
          tipos: ['informe_preliminar', 'informe_final', 'informe_ejecutivo'],
        })
        .getCount();

      return {
        documentos: totalDocumentos,
        informes: totalInformes,
      };
    } catch (error) {
      console.error(`Error al calcular contadores para auditoría ${auditoriaId}:`, error);
      return { documentos: 0, informes: 0 };
    }
  }

  // ============ MÉTODOS PARA NOTAS ============

  /**
   * Obtiene todas las notas de una auditoría
   */
  async getNotasByAuditoria(auditoriaId: string): Promise<NotaAuditoria[]> {
    // Verificar que la auditoría existe
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    const notas = await this.notaRepository.find({
      where: {
        auditoriaId,
        activo: true,
      },
      order: {
        fecha: 'DESC',
        hora: 'DESC',
        createdAt: 'DESC',
      },
    });

    // Obtener información de los autores desde auth.personas
    const notasConAutores = await Promise.all(
      notas.map(async (nota) => {
        let autorNombre = 'Usuario Desconocido';
        let autorCargo = 'N/A';

        if (nota.autorId) {
          const autor = await this.auditoriaRepository.query(
            `SELECT nom_largo, nom_tercero, pri_apellido FROM auth.personas WHERE id_tercero = $1`,
            [nota.autorId]
          );
          if (autor && autor.length > 0) {
            autorNombre = autor[0].nom_largo || `${autor[0].nom_tercero || ''} ${autor[0].pri_apellido || ''}`.trim() || 'Usuario Desconocido';
            autorCargo = 'Auditor'; // TODO: Obtener desde auditor_perfil
          }
        }

        return {
          ...nota,
          autorNombre,
          autorCargo,
        };
      })
    );

    return notasConAutores as any;
  }

  /**
   * Crea una nueva nota para una auditoría
   */
  async createNota(auditoriaId: string, createDto: CreateNotaDto, autorId?: number): Promise<NotaAuditoria> {
    // Verificar que la auditoría existe
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    const { fecha, hora } = getFechaHoraColombia();

    const nota = this.notaRepository.create({
      auditoriaId,
      contenido: createDto.contenido,
      categoria: createDto.categoria,
      importante: createDto.importante || false,
      autorId: autorId || createDto.autorId || 1, // TODO: Obtener del contexto de autenticación
      fecha,
      hora,
      editada: false,
      activo: true,
    });

    const saved = await this.notaRepository.save(nota);

    // Obtener información del autor
    let autorNombre = 'Usuario Desconocido';
    let autorCargo = 'N/A';
    if (saved.autorId) {
      const autor = await this.auditoriaRepository.query(
        `SELECT nom_largo, nom_tercero, pri_apellido FROM auth.personas WHERE id_tercero = $1`,
        [saved.autorId]
      );
      if (autor && autor.length > 0) {
        autorNombre = autor[0].nom_largo || 'Usuario Desconocido';
        autorCargo = 'Auditor'; // TODO: Obtener desde auditor_perfil
      }
    }

    return {
      ...saved,
      autorNombre,
      autorCargo,
    } as any;
  }

  /**
   * Actualiza una nota existente
   */
  async updateNota(auditoriaId: string, notaId: string, updateDto: UpdateNotaDto, editorId?: number): Promise<NotaAuditoria> {
    const nota = await this.notaRepository.findOne({
      where: {
        id: notaId,
        auditoriaId,
        activo: true,
      },
    });

    if (!nota) {
      throw new NotFoundException(`Nota con ID ${notaId} no encontrada para la auditoría ${auditoriaId}`);
    }

    if (updateDto.contenido !== undefined) {
      nota.contenido = updateDto.contenido;
    }
    if (updateDto.categoria !== undefined) {
      nota.categoria = updateDto.categoria;
    }
    if (updateDto.importante !== undefined) {
      nota.importante = updateDto.importante;
    }

    // Si se actualiza el contenido, marcar como editada
    if (updateDto.contenido !== undefined && updateDto.contenido !== nota.contenido) {
      nota.editada = true;
      nota.fechaEdicion = new Date();
      nota.editorId = editorId || nota.autorId; // TODO: Obtener del contexto de autenticación
    }

    const saved = await this.notaRepository.save(nota);

    // Obtener información del autor
    let autorNombre = 'Usuario Desconocido';
    let autorCargo = 'N/A';
    if (saved.autorId) {
      const autor = await this.auditoriaRepository.query(
        `SELECT nom_largo, nom_tercero, pri_apellido FROM auth.personas WHERE id_tercero = $1`,
        [saved.autorId]
      );
      if (autor && autor.length > 0) {
        autorNombre = autor[0].nom_largo || 'Usuario Desconocido';
        autorCargo = 'Auditor'; // TODO: Obtener desde auditor_perfil
      }
    }

    return {
      ...saved,
      autorNombre,
      autorCargo,
    } as any;
  }

  /**
   * Elimina una nota (soft delete)
   */
  async deleteNota(auditoriaId: string, notaId: string): Promise<void> {
    const nota = await this.notaRepository.findOne({
      where: {
        id: notaId,
        auditoriaId,
        activo: true,
      },
    });

    if (!nota) {
      throw new NotFoundException(`Nota con ID ${notaId} no encontrada para la auditoría ${auditoriaId}`);
    }

    nota.activo = false;
    await this.notaRepository.save(nota);
  }

  /**
   * Marca o desmarca una nota como importante
   */
  async toggleImportanteNota(auditoriaId: string, notaId: string): Promise<NotaAuditoria> {
    const nota = await this.notaRepository.findOne({
      where: {
        id: notaId,
        auditoriaId,
        activo: true,
      },
    });

    if (!nota) {
      throw new NotFoundException(`Nota con ID ${notaId} no encontrada para la auditoría ${auditoriaId}`);
    }

    nota.importante = !nota.importante;
    const saved = await this.notaRepository.save(nota);

    // Obtener información del autor
    let autorNombre = 'Usuario Desconocido';
    let autorCargo = 'N/A';
    if (saved.autorId) {
      const autor = await this.auditoriaRepository.query(
        `SELECT nom_largo, nom_tercero, pri_apellido FROM auth.personas WHERE id_tercero = $1`,
        [saved.autorId]
      );
      if (autor && autor.length > 0) {
        autorNombre = autor[0].nom_largo || 'Usuario Desconocido';
        autorCargo = 'Auditor'; // TODO: Obtener desde auditor_perfil
      }
    }

    return {
      ...saved,
      autorNombre,
      autorCargo,
    } as any;
  }

  /**
   * Aprueba una auditoría y registra el evento en el historial
   */
  async aprobarAuditoria(
    auditoriaId: string,
    comentarios?: string,
    usuarioId?: number,
    usuarioNombre?: string,
    usuarioUuid?: string,
  ): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    // Determinar el nuevo estado según el estado actual
    const estadoAnterior = auditoria.estadoKanban;
    let estadoNuevo: EstadoKanban | undefined = estadoAnterior;

    // Si está en Comunicación, avanza a Seguimiento
    if (estadoAnterior === EstadoKanban.COMUNICACION) {
      estadoNuevo = EstadoKanban.SEGUIMIENTO;
      auditoria.estadoKanban = EstadoKanban.SEGUIMIENTO;
    }
    // Si está en Seguimiento, avanza a Finalizada
    else if (estadoAnterior === EstadoKanban.SEGUIMIENTO) {
      estadoNuevo = EstadoKanban.FINALIZADA;
      auditoria.estadoKanban = EstadoKanban.FINALIZADA;
      auditoria.progreso = 100; // Marcar como completada
    }

    // ✅ MARCAR COMO APROBADA
    auditoria.aprobada = true;
    auditoria.fechaAprobacion = new Date();
    auditoria.aprobadaPor = usuarioNombre || `Usuario ${usuarioId || 'Sistema'}`;
    auditoria.aprobadaPorId = usuarioId || undefined;

    // Guardar cambios en la auditoría
    await this.auditoriaRepository.save(auditoria);

    // Registrar en el historial
    const { fecha, hora } = getFechaHoraColombia();

    const historial = new HistorialAuditoria();
    historial.auditoriaId = auditoriaId;
    historial.tipoEvento = TipoEvento.APROBACION;
    historial.fecha = fecha;
    historial.hora = hora;
    historial.usuarioId = usuarioUuid || null;
    historial.accion = 'Aprobación de auditoría';
    historial.descripcion = `Auditoría ${auditoria.codigo} aprobada${estadoNuevo !== estadoAnterior ? ` y avanzada a ${estadoNuevo}` : ''}`;
    historial.observaciones = comentarios || undefined;
    historial.estadoAnterior = estadoAnterior || undefined;
    historial.estadoNuevo = estadoNuevo || undefined;

    await this.historialRepository.save(historial);

    return this.serializeAuditoria(auditoria) as any;
  }

  /**
   * Rechaza una auditoría y registra el evento en el historial
   */
  async rechazarAuditoria(
    auditoriaId: string,
    justificacion: string,
    usuarioId?: number,
    usuarioUuid?: string,
  ): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    if (!justificacion || justificacion.trim().length < 20) {
      throw new BadRequestException('La justificación debe tener al menos 20 caracteres');
    }

    // Registrar en el historial
    const { fecha, hora } = getFechaHoraColombia();

    const historial = new HistorialAuditoria();
    historial.auditoriaId = auditoriaId;
    historial.tipoEvento = TipoEvento.ACTUALIZACION; // Usamos actualizacion para rechazo
    historial.fecha = fecha;
    historial.hora = hora;
    historial.usuarioId = usuarioUuid || null;
    historial.accion = 'Rechazo de auditoría';
    historial.descripcion = `Auditoría ${auditoria.codigo} rechazada`;
    historial.observaciones = justificacion;
    historial.estadoAnterior = auditoria.estadoKanban || undefined;
    historial.estadoNuevo = auditoria.estadoKanban || undefined;

    await this.historialRepository.save(historial);

    return auditoria;
  }

  /**
   * Solicita modificación de una auditoría y registra el evento en el historial
   */
  async solicitarModificacionAuditoria(
    auditoriaId: string,
    observaciones: string,
    usuarioId?: number,
    usuarioUuid?: string,
  ): Promise<Auditoria> {
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    if (!observaciones || observaciones.trim().length < 20) {
      throw new BadRequestException('Las observaciones deben tener al menos 20 caracteres');
    }

    // Registrar en el historial
    const { fecha, hora } = getFechaHoraColombia();

    const historial = new HistorialAuditoria();
    historial.auditoriaId = auditoriaId;
    historial.tipoEvento = TipoEvento.ACTUALIZACION;
    historial.fecha = fecha;
    historial.hora = hora;
    historial.usuarioId = usuarioUuid || null;
    historial.accion = 'Solicitud de modificación';
    historial.descripcion = `Solicitud de modificación para auditoría ${auditoria.codigo}`;
    historial.observaciones = observaciones;
    historial.estadoAnterior = auditoria.estadoKanban || undefined;
    historial.estadoNuevo = auditoria.estadoKanban || undefined;

    await this.historialRepository.save(historial);

    return auditoria;
  }

  /**
   * Solicita ampliación de plazo de una auditoría en curso
   * Valida que no exceda 1 año desde fecha inicio
   * Envía solicitud al Jefe OCI para aprobación
   * Registra justificación, usuario, fecha en historial
   * RN-031.2: Solo pueden solicitar auditores con rol "Auditor Líder" asignado a esa auditoría
   */
  async solicitarAmpliacionPlazo(
    auditoriaId: string,
    solicitarDto: SolicitarAmpliacionPlazoDto,
    usuarioIdOrUUID?: number | string,
    userRoles?: string[],
  ): Promise<Auditoria> {
    // Convertir UUID a id_tercero si es necesario
    let usuarioIdTercero: number | null = null;
    
    if (typeof usuarioIdOrUUID === 'string') {
      // Es un UUID, convertir a id_tercero
      usuarioIdTercero = await this.getUserIdTerceroFromUUID(usuarioIdOrUUID);
      if (!usuarioIdTercero) {
        throw new NotFoundException(`Usuario con UUID ${usuarioIdOrUUID} no encontrado en auth.personas`);
      }
    } else if (typeof usuarioIdOrUUID === 'number') {
      // Ya es un id_tercero
      usuarioIdTercero = usuarioIdOrUUID;
    } else {
      usuarioIdTercero = 1; // Fallback
    }
    
    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    // RN-031.2: Validar que el usuario tenga rol AUDITOR_LIDER, ADMIN o SUPER_ADMIN
    // Los roles pueden venir como strings o como objetos con propiedad 'code'
    const extractRoleCodes = (roles?: any[]): string[] => {
      if (!roles) return [];
      return roles.map(r => typeof r === 'string' ? r : r?.code).filter(Boolean);
    };
    
    const roleCodes = extractRoleCodes(userRoles);
    const esAuditorLider = roleCodes.includes('AUDITOR_LIDER');
    const esAdmin = roleCodes.includes('ADMIN');
    const esSuperAdmin = roleCodes.includes('SUPER_ADMIN');
    
    // SUPER_ADMIN y ADMIN tienen acceso total sin restricciones
    if (!esSuperAdmin && !esAdmin) {
      if (!esAuditorLider) {
        throw new ForbiddenException('Solo los usuarios con rol "Auditor Líder", "Administrador" o "Super Administrador" pueden solicitar ampliación de plazo');
      }
      
      // Verificar que el auditor líder esté asignado a esta auditoría
      // Comparar convirtiendo id_tercero a id_person (UUID)
      const usuarioIdPerson = await this.mapIdTerceroToIdPerson(usuarioIdTercero);
      if (auditoria.auditorLiderId !== usuarioIdPerson) {
        throw new ForbiddenException('Solo el Auditor Líder asignado a esta auditoría puede solicitar ampliación de plazo');
      }
    }

    // Validar que la auditoría esté en curso
    // Puede estar en curso según fase O según estadoKanban (para compatibilidad con Kanban)
    const estaEnCurso = 
      auditoria.fase === FaseAuditoria.EN_CURSO || 
      auditoria.estadoKanban === EstadoKanban.EJECUCION;
    
    if (!estaEnCurso) {
      throw new BadRequestException('Solo se pueden solicitar ampliaciones de plazo para auditorías en curso');
    }

    // Parsear fechas
    const nuevaFechaFin = this.parseDateOnly(solicitarDto.nuevaFechaFin);
    const fechaInicio = this.parseDateOnly(auditoria.fechaInicio);
    const fechaFinActual = this.parseDateOnly(auditoria.fechaFin);

    // Validar que la nueva fecha sea posterior a la actual
    if (nuevaFechaFin <= fechaFinActual) {
      throw new BadRequestException('La nueva fecha de finalización debe ser posterior a la fecha actual');
    }

    // Validar que no exceda 1 año (365 días) desde fecha inicio
    const diferenciaDias = Math.floor((nuevaFechaFin.getTime() - fechaInicio.getTime()) / (1000 * 60 * 60 * 24));
    if (diferenciaDias > 365) {
      throw new BadRequestException('El plazo ampliado no puede exceder 1 año desde la fecha de inicio');
    }

    // Validar que no haya una solicitud pendiente
    const solicitudPendiente = await this.historialRepository.findOne({
      where: {
        auditoriaId,
        tipoEvento: TipoEvento.AMPLIACION_PLAZO,
      },
      order: { createdAt: 'DESC' },
    });

    if (solicitudPendiente) {
      // Verificar si la solicitud está pendiente (en observaciones se guarda el estado)
      const estadoMatch = solicitudPendiente.observaciones?.match(/ESTADO:([^|]+)/);
      const estadoSolicitud = estadoMatch ? estadoMatch[1] : '';
      if (estadoSolicitud === 'pendiente') {
        throw new BadRequestException('Ya existe una solicitud de ampliación de plazo pendiente para esta auditoría');
      }
    }

    // Registrar en el historial como solicitud pendiente
    const { fecha, hora } = getFechaHoraColombia();

    const historial = new HistorialAuditoria();
    historial.auditoriaId = auditoriaId;
    historial.tipoEvento = TipoEvento.AMPLIACION_PLAZO;
    historial.fecha = fecha;
    historial.hora = hora;
    const uuidPersona = typeof usuarioIdOrUUID === 'string' ? usuarioIdOrUUID : (usuarioIdTercero ? await this.mapIdTerceroToIdPerson(usuarioIdTercero) : null);
    historial.usuarioId = uuidPersona;
    historial.accion = 'Solicitud de ampliación de plazo';
    historial.descripcion = `Solicitud de ampliación de plazo para auditoría ${auditoria.codigo}`;
    // Guardar estado y justificación en observaciones: "ESTADO:pendiente|JUSTIFICACION:..."
    // Usar formato estructurado para facilitar el parseo
    historial.observaciones = `ESTADO:pendiente|JUSTIFICACION:${solicitarDto.justificacion}`;
    historial.estadoAnterior = auditoria.estadoKanban || undefined;
    historial.estadoNuevo = auditoria.estadoKanban || undefined;
    
    // Guardar cambios en formato JSONB
    historial.cambios = [{
      campo: 'fechaFin',
      valorAnterior: this.serializeDate(auditoria.fechaFin),
      valorNuevo: this.serializeDate(nuevaFechaFin),
    }];

    // Save historial
    try {
      // Skip constraint validation - TypeORM will handle it
    } catch (err: any) {
      // Skip validation errors - continue with save
    }

    await this.historialRepository.save(historial);

    // Enviar notificación a Jefes de Control Interno
    try {
      await this.notificacionesService.notificarSolicitudAmpliacionPlazo(
        auditoriaId,
        auditoria.codigo,
        auditoria.nombre,
        `Usuario ${usuarioIdTercero}`,
        solicitarDto.justificacion,
      );
    } catch (error) {
      console.error('Error al enviar notificación de solicitud de ampliación:', error);
      // No fallar la operación por error en notificación
    }

    return this.serializeAuditoria(auditoria) as any;
  }

  /**
   * Aprueba una solicitud de ampliación de plazo
   * Actualiza la fecha fin de la auditoría
   * Notifica al área auditada
   * Registra en historial
   * RN-031.3: Solo roles "Administrador" o "Jefe de Control Interno" pueden aprobar
   */
  async aprobarAmpliacionPlazo(
    auditoriaId: string,
    aprobarDto: AprobarAmpliacionPlazoDto,
    usuarioIdOrUUID?: number | string,
    userRoles?: string[],
  ): Promise<Auditoria> {
    // Convertir UUID a id_tercero numérico si es necesario
    let usuarioIdTercero: number;
    if (typeof usuarioIdOrUUID === 'string') {
      // Es un UUID, buscar el id_tercero usando el método existente
      const idTercero = await this.getUserIdTerceroFromUUID(usuarioIdOrUUID);
      
      if (idTercero) {
        usuarioIdTercero = idTercero;
      } else {
        console.warn(`Usuario con UUID ${usuarioIdOrUUID} no encontrado, usando fallback`);
        usuarioIdTercero = 1; // Fallback
      }
    } else if (typeof usuarioIdOrUUID === 'number') {
      // Ya es un id_tercero
      usuarioIdTercero = usuarioIdOrUUID;
    } else {
      usuarioIdTercero = 1; // Fallback
    }

    /** UUID de persona (auth.personas) para historial_auditoria.usuario_id */
    const historialUsuarioUuid: string | null =
      typeof usuarioIdOrUUID === 'string'
        ? usuarioIdOrUUID
        : await this.mapIdTerceroToIdPerson(usuarioIdTercero);
    
    // RN-031.3: Validar que el usuario tenga rol SUPER_ADMIN o JEFE_CONTROL_INTERNO
    // Los roles pueden venir como strings o como objetos con propiedad 'code'
    const extractRoleCodes = (roles?: any[]): string[] => {
      if (!roles) return [];
      return roles.map(r => typeof r === 'string' ? r : r?.code).filter(Boolean);
    };
    
    const roleCodes = extractRoleCodes(userRoles);
    const puedeAprobar = roleCodes.includes('SUPER_ADMIN') || roleCodes.includes('JEFE_CONTROL_INTERNO');
    
    if (!puedeAprobar) {
      throw new ForbiddenException('Solo el Jefe de Control Interno o Administradores pueden aprobar ampliaciones de plazo');
    }

    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    // Buscar la solicitud pendiente más reciente
    const solicitudPendiente = await this.historialRepository.findOne({
      where: {
        auditoriaId,
        tipoEvento: TipoEvento.AMPLIACION_PLAZO,
      },
      order: { createdAt: 'DESC' },
    });

    if (!solicitudPendiente) {
      throw new NotFoundException('No se encontró una solicitud de ampliación de plazo pendiente para esta auditoría');
    }

    // Verificar que esté pendiente
    const estadoMatch = solicitudPendiente.observaciones?.match(/ESTADO:([^|]+)/);
    const estadoSolicitud = estadoMatch ? estadoMatch[1] : '';
    if (estadoSolicitud !== 'pendiente') {
      throw new BadRequestException('La solicitud de ampliación ya fue procesada');
    }

    // Obtener la nueva fecha fin de los cambios
    const cambioFechaFin = solicitudPendiente.cambios?.find(c => c.campo === 'fechaFin');
    if (!cambioFechaFin) {
      throw new BadRequestException('No se encontró información de la nueva fecha en la solicitud');
    }

    const nuevaFechaFin = this.parseDateOnly(cambioFechaFin.valorNuevo);
    const fechaFinAnterior = auditoria.fechaFin;

    // Actualizar la fecha fin de la auditoría
    auditoria.fechaFin = nuevaFechaFin;

    // Guardar cambios
    await this.auditoriaRepository.save(auditoria);

    // Actualizar el registro de solicitud pendiente a aprobada
    solicitudPendiente.observaciones = solicitudPendiente.observaciones?.replace(
      /ESTADO:pendiente/,
      'ESTADO:aprobada'
    );
    await this.historialRepository.save(solicitudPendiente);

    // Actualizar el historial de la solicitud a aprobada
    const { fecha, hora } = getFechaHoraColombia();

    // Crear nuevo registro de historial para la aprobación
    const historialAprobacion = new HistorialAuditoria();
    historialAprobacion.auditoriaId = auditoriaId;
    historialAprobacion.tipoEvento = TipoEvento.AMPLIACION_PLAZO;
    historialAprobacion.fecha = fecha;
    historialAprobacion.hora = hora;
    historialAprobacion.usuarioId = historialUsuarioUuid;
    historialAprobacion.accion = 'Aprobación de ampliación de plazo';
    historialAprobacion.descripcion = `Ampliación de plazo aprobada para auditoría ${auditoria.codigo}`;
    historialAprobacion.observaciones = `ESTADO:aprobada${aprobarDto.comentarios ? `|COMENTARIOS:${aprobarDto.comentarios}` : ''}`;
    historialAprobacion.estadoAnterior = auditoria.estadoKanban || undefined;
    historialAprobacion.estadoNuevo = auditoria.estadoKanban || undefined;
    historialAprobacion.cambios = [{
      campo: 'fechaFin',
      valorAnterior: this.serializeDate(fechaFinAnterior),
      valorNuevo: this.serializeDate(nuevaFechaFin),
    }];

    await this.historialRepository.save(historialAprobacion);

    // Notificar al auditor líder y área auditada
    try {
      if (auditoria.auditorLiderId) {
        await this.notificacionesService.notificarAmpliacionAprobada(
          auditoriaId,
          auditoria.codigo,
          auditoria.nombre,
          auditoria.auditorLiderId,
          this.serializeDate(nuevaFechaFin),
          aprobarDto.comentarios,
        );
      }
    } catch (error) {
      console.error('Error al enviar notificación de aprobación:', error);
      // No fallar la operación por error en notificación
    }

    return this.serializeAuditoria(auditoria) as any;
  }

  /**
   * Rechaza una solicitud de ampliación de plazo
   * Registra justificación en historial
   * RN-031.3: Solo roles "Administrador" o "Jefe de Control Interno" pueden rechazar
   */
  async rechazarAmpliacionPlazo(
    auditoriaId: string,
    rechazarDto: RechazarAmpliacionPlazoDto,
    usuarioIdOrUUID?: number | string,
    userRoles?: string[],
  ): Promise<Auditoria> {
    // Convertir UUID a id_tercero numérico si es necesario
    let usuarioIdTercero: number;
    if (typeof usuarioIdOrUUID === 'string') {
      // Es un UUID, buscar el id_tercero usando el método existente
      const idTercero = await this.getUserIdTerceroFromUUID(usuarioIdOrUUID);
      
      if (idTercero) {
        usuarioIdTercero = idTercero;
      } else {
        console.warn(`Usuario con UUID ${usuarioIdOrUUID} no encontrado, usando fallback`);
        usuarioIdTercero = 1; // Fallback
      }
    } else if (typeof usuarioIdOrUUID === 'number') {
      // Ya es un id_tercero
      usuarioIdTercero = usuarioIdOrUUID;
    } else {
      usuarioIdTercero = 1; // Fallback
    }

    const historialUsuarioUuidRechazo: string | null =
      typeof usuarioIdOrUUID === 'string'
        ? usuarioIdOrUUID
        : await this.mapIdTerceroToIdPerson(usuarioIdTercero);
    
    // RN-031.3: Validar que el usuario tenga rol SUPER_ADMIN o JEFE_CONTROL_INTERNO
    // Los roles pueden venir como strings o como objetos con propiedad 'code'
    const extractRoleCodes = (roles?: any[]): string[] => {
      if (!roles) return [];
      return roles.map(r => typeof r === 'string' ? r : r?.code).filter(Boolean);
    };
    
    const roleCodes = extractRoleCodes(userRoles);
    const puedeRechazar = roleCodes.includes('SUPER_ADMIN') || roleCodes.includes('JEFE_CONTROL_INTERNO');
    
    if (!puedeRechazar) {
      throw new ForbiddenException('Solo el Jefe de Control Interno o Administradores pueden rechazar ampliaciones de plazo');
    }

    const auditoria = await this.auditoriaRepository.findOne({
      where: { id: auditoriaId },
    });

    if (!auditoria) {
      throw new NotFoundException(`Auditoría con ID ${auditoriaId} no encontrada`);
    }

    // Buscar la solicitud pendiente más reciente
    const solicitudPendiente = await this.historialRepository.findOne({
      where: {
        auditoriaId,
        tipoEvento: TipoEvento.AMPLIACION_PLAZO,
      },
      order: { createdAt: 'DESC' },
    });

    if (!solicitudPendiente) {
      throw new NotFoundException('No se encontró una solicitud de ampliación de plazo pendiente para esta auditoría');
    }

    // Verificar que esté pendiente
    const estadoMatch = solicitudPendiente.observaciones?.match(/ESTADO:([^|]+)/);
    const estadoSolicitud = estadoMatch ? estadoMatch[1] : '';
    if (estadoSolicitud !== 'pendiente') {
      throw new BadRequestException('La solicitud de ampliación ya fue procesada');
    }

    // Actualizar el registro de solicitud pendiente a rechazada
    solicitudPendiente.observaciones = solicitudPendiente.observaciones?.replace(
      /ESTADO:pendiente/,
      'ESTADO:rechazada'
    );
    await this.historialRepository.save(solicitudPendiente);

    // Registrar rechazo en historial
    const { fecha, hora } = getFechaHoraColombia();

    const historialRechazo = new HistorialAuditoria();
    historialRechazo.auditoriaId = auditoriaId;
    historialRechazo.tipoEvento = TipoEvento.AMPLIACION_PLAZO;
    historialRechazo.fecha = fecha;
    historialRechazo.hora = hora;
    historialRechazo.usuarioId = historialUsuarioUuidRechazo;
    historialRechazo.accion = 'Rechazo de ampliación de plazo';
    historialRechazo.descripcion = `Ampliación de plazo rechazada para auditoría ${auditoria.codigo}`;
    historialRechazo.observaciones = `ESTADO:rechazada|JUSTIFICACION:${rechazarDto.justificacion}`;
    historialRechazo.estadoAnterior = auditoria.estadoKanban || undefined;
    historialRechazo.estadoNuevo = auditoria.estadoKanban || undefined;
    historialRechazo.cambios = solicitudPendiente.cambios || [];

    await this.historialRepository.save(historialRechazo);

    // Notificar al auditor líder del rechazo
    try {
      if (auditoria.auditorLiderId) {
        await this.notificacionesService.notificarAmpliacionRechazada(
          auditoriaId,
          auditoria.codigo,
          auditoria.nombre,
          auditoria.auditorLiderId,
          rechazarDto.justificacion,
        );
      }
    } catch (error) {
      console.error('Error al enviar notificación de rechazo:', error);
      // No fallar la operación por error en notificación
    }

    return this.serializeAuditoria(auditoria) as any;
  }

  /**
   * Obtiene las solicitudes de ampliación de plazo pendientes
   * Útil para que el Jefe OCI vea todas las solicitudes que requieren aprobación
   */
  async getSolicitudesAmpliacionPendientes(): Promise<Array<{
    id: string;
    auditoriaId: string;
    auditoriaCodigo: string;
    auditoriaNombre: string;
    fechaSolicitud: string;
    justificacion: string;
    fechaFinAnterior: string;
    fechaFinNueva: string;
    solicitanteId: string | null;
  }>> {
    // Buscar todos los registros de ampliación con estado pendiente
    const solicitudesPendientes = await this.historialRepository.find({
      where: {
        tipoEvento: TipoEvento.AMPLIACION_PLAZO,
      },
      order: { createdAt: 'DESC' },
      relations: ['auditoria'],
    });

    // Filtrar solo las pendientes y mapear los datos
    const solicitudes = solicitudesPendientes
      .filter(hist => {
        const estadoMatch = hist.observaciones?.match(/ESTADO:([^|]+)/);
        const estado = estadoMatch ? estadoMatch[1] : '';
        return estado === 'pendiente';
      })
      .map(hist => {
        // Extraer estado de las observaciones
        const estadoMatch = hist.observaciones?.match(/ESTADO:([^|]+)/);
        const estado = estadoMatch ? estadoMatch[1] : '';
        
        // Extraer justificación de las observaciones
        const justificacionMatch = hist.observaciones?.match(/JUSTIFICACION:(.+?)(?:\|ESTADO:|$)/s);
        const justificacion = justificacionMatch ? justificacionMatch[1].trim() : '';
        
        const cambioFechaFin = hist.cambios?.find(c => c.campo === 'fechaFin');

        return {
          id: hist.id,
          auditoriaId: hist.auditoriaId,
          auditoriaCodigo: hist.auditoria?.codigo || 'N/A',
          auditoriaNombre: hist.auditoria?.nombre || 'N/A',
          fechaSolicitud: `${hist.fecha}T${hist.hora}`,
          justificacion,
          fechaFinAnterior: cambioFechaFin?.valorAnterior || '',
          fechaFinNueva: cambioFechaFin?.valorNuevo || '',
          solicitanteId: hist.usuarioId,
        };
      });

    return solicitudes;
  }

  /**
   * Obtiene el historial completo de cambios de una auditoría
   */
  async getHistorialAuditoria(auditoriaId: string): Promise<any[]> {
    const historial = await this.historialRepository.find({
      where: { auditoriaId },
      order: { createdAt: 'DESC' },
    });

    // Enriquecer con datos de personas
    const historialEnriquecido = await Promise.all(
      historial.map(async (evento) => {
        let nombreUsuario = evento.nombreUsuario || 'Sistema';
        let cargoUsuario = '';

        if (evento.usuarioId) {
          try {
            const esUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(evento.usuarioId);

            if (esUUID) {
              // 1) Primary: Try auth.user by id_user (UUID stored from JWT payload.sub) → LEFT JOIN auth.personas
              const userResult = await this.dataSource.query(
                `SELECT u.username, p.nom_largo, p.nom_tercero, p.pri_apellido
                 FROM auth."user" u
                 LEFT JOIN auth.personas p ON p.id_person = u.id_person
                 WHERE u.id_user = $1`,
                [evento.usuarioId]
              );
              if (userResult && userResult.length > 0) {
                const u = userResult[0];
                const nombrePersona = (u.nom_largo || `${u.nom_tercero || ''} ${u.pri_apellido || ''}`.trim()).trim();
                nombreUsuario = nombrePersona || u.username || nombreUsuario;
              } else {
                // 2) Fallback: Try auth.personas directly by id_person UUID (legacy records)
                const personaResult = await this.dataSource.query(
                  'SELECT nom_largo, nom_tercero, pri_apellido FROM auth.personas WHERE id_person = $1',
                  [evento.usuarioId]
                );
                if (personaResult && personaResult.length > 0) {
                  const p = personaResult[0];
                  nombreUsuario = (p.nom_largo || `${p.nom_tercero || ''} ${p.pri_apellido || ''}`.trim()).trim() || nombreUsuario;
                }
              }
            } else if (!isNaN(Number(evento.usuarioId))) {
              // 3) Fallback para id numérico (id_tercero) proveniente del auth antiguo o migraciones
              const terceroResult = await this.dataSource.query(
                'SELECT nom_largo, nom_tercero, pri_apellido FROM auth.personas WHERE id_tercero = $1',
                [Number(evento.usuarioId)]
              );
              if (terceroResult && terceroResult.length > 0) {
                const t = terceroResult[0];
                nombreUsuario = (t.nom_largo || `${t.nom_tercero || ''} ${t.pri_apellido || ''}`.trim()).trim() || nombreUsuario;
              }
            }
          } catch (error) {
            console.error('Error obteniendo datos de persona para historial:', error);
          }
        }

        return {
          id: evento.id,
          auditoriaId: evento.auditoriaId,
          tipo: evento.tipoEvento,
          fecha: this.serializeDate(evento.fecha),
          hora: evento.hora,
          usuario: nombreUsuario,
          cargoUsuario,
          accion: evento.accion,
          descripcion: evento.descripcion,
          cambios: evento.cambios || [],
          documentoAdjunto: evento.documentoAdjunto,
          observaciones: evento.observaciones,
          ipAddress: evento.ipAddress,
          estadoAnterior: evento.estadoAnterior,
          estadoNuevo: evento.estadoNuevo,
          createdAt: evento.createdAt,
        };
      })
    );

    return historialEnriquecido;
  }

  /**
   * Busca una persona en auth.personas por número de identificación
   * Retorna el ID_TERCERO (BIGINT) que se usa como FK en las tablas
   */
  async buscarPersonaPorNumeroIdentificacion(numeroIdentificacion: string): Promise<{ id_tercero: number; nombre: string; } | null> {
    try {
      const resultado = await this.auditoriaRepository.query(
        `SELECT id_tercero, nom_largo, nom_tercero, pri_apellido, tip_identificacion, num_identificacion 
         FROM auth.personas 
         WHERE num_identificacion = $1 
         LIMIT 1`,
        [numeroIdentificacion]
      );

      if (resultado && resultado.length > 0) {
        return {
          id_tercero: Number(resultado[0].id_tercero),
          nombre: resultado[0].nom_largo || 'Usuario Desconocido'
        };
      }

      return null;
    } catch (error) {
      console.error(`Error al buscar persona con identificación ${numeroIdentificacion}:`, error);
      return null;
    }
  }

  /**
   * Búsqueda libre de personas en auth.personas por texto.
   * Útil para autocompletar selectores como "responsable del área auditada".
   * Busca por nombre, email o número de identificación (case-insensitive).
   */
  async searchPersonasByText(query: string): Promise<any[]> {
    const q = String(query || '').trim();
    if (q.length < 2) {
      return [];
    }
    try {
      const rows = await this.auditoriaRepository.query(
        `
        SELECT p.id_person, p.nom_largo, p.nom_tercero, p.pri_apellido,
               p.num_identificacion, p.tip_identificacion, p.dir_email,
               EXISTS (
                 SELECT 1 FROM auth."user" u
                 INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                 INNER JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_person = p.id_person
                   AND r.name IN ('Jefe OCI', 'Auditor Lider', 'Auditor', 'Auditor Júnior', 'Apoyo Técnico')
               ) as is_auditor,
               (
                 SELECT string_agg(DISTINCT r.name, ', ' ORDER BY r.name)
                 FROM auth."user" u
                 INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                 INNER JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_person = p.id_person
               ) as roles_text
          FROM auth.personas p
         WHERE p.nom_largo ILIKE $1
            OR p.dir_email ILIKE $1
            OR p.num_identificacion ILIKE $1
         ORDER BY p.nom_largo ASC
         LIMIT 20
        `,
        [`%${q}%`],
      );
      return rows.map((p: any) => ({
        idPersona: p.id_person,
        id: p.id_person,
        nombre: p.nom_largo || `${p.nom_tercero || ''} ${p.pri_apellido || ''}`.trim(),
        email: p.dir_email || '',
        numeroIdentificacion: p.num_identificacion || '',
        tipoIdentificacion: p.tip_identificacion || 'CC',
        iniciales: this.getIniciales(p.nom_largo || ''),
        isAuditor: p.is_auditor || false,
        roles: p.roles_text || null,
      }));
    } catch (err) {
      console.error('[searchPersonasByText] error:', err);
      return [];
    }
  }

  /**
   * Búsqueda específica para Responsable del Área Auditada.
   * Excluye a personas que tienen roles operativos de OCI en Gestión Personas (auth.role).
   */
  async searchAuditadosByText(query: string): Promise<any[]> {
    if (!query) return [];
    const q = query.trim().toLowerCase();
    try {
      const rows = await this.auditoriaRepository.query(
        `
        SELECT p.id_person, p.nom_largo, p.nom_tercero, p.pri_apellido,
               p.num_identificacion, p.tip_identificacion, p.dir_email,
               EXISTS (
                 SELECT 1 FROM auth."user" u
                 INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                 INNER JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_person = p.id_person
                   AND r.name IN ('Jefe OCI', 'Auditor Lider', 'Auditor', 'Auditor Júnior', 'Apoyo Técnico')
               ) as is_auditor
          FROM auth.personas p
         WHERE (p.nom_largo ILIKE $1
            OR p.dir_email ILIKE $1
            OR p.num_identificacion ILIKE $1)
         ORDER BY p.nom_largo ASC
         LIMIT 20
        `,
        [`%${q}%`],
      );
      return rows.map((p: any) => ({
        idPersona: p.id_person,
        id: p.id_person,
        nombre: p.nom_largo || `${p.nom_tercero || ''} ${p.pri_apellido || ''}`.trim(),
        email: p.dir_email || '',
        numeroIdentificacion: p.num_identificacion || '',
        tipoIdentificacion: p.tip_identificacion || 'CC',
        iniciales: this.getIniciales(p.nom_largo || ''),
        isAuditor: p.is_auditor || false,
      }));
    } catch (err) {
      console.error('[searchAuditadosByText] error:', err);
      return [];
    }
  }

  /**
   * Obtiene todas las personas de auth.personas (máx 50) para precargar selectores.
   * Usada por el formulario de auditoría para mostrar la lista completa
   * al hacer focus en el campo "Responsable del Área Auditada" sin escribir.
   */
  async getAllPersonas(limit = 50): Promise<any[]> {
    try {
      const rows = await this.auditoriaRepository.query(
        `
        SELECT p.id_person, p.nom_largo, p.nom_tercero, p.pri_apellido,
               p.num_identificacion, p.tip_identificacion, p.dir_email,
               EXISTS (
                 SELECT 1 FROM auth."user" u
                 INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                 INNER JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_person = p.id_person
                   AND r.name IN ('Jefe OCI', 'Auditor Lider', 'Auditor', 'Auditor Júnior', 'Apoyo Técnico')
               ) as is_auditor,
               (
                 SELECT string_agg(DISTINCT r.name, ', ' ORDER BY r.name)
                 FROM auth."user" u
                 INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                 INNER JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_person = p.id_person
               ) as roles_text
          FROM auth.personas p
         WHERE p.nom_largo IS NOT NULL AND p.nom_largo != ''
         ORDER BY p.nom_largo ASC
         LIMIT $1
        `,
        [limit],
      );
      return rows.map((p: any) => ({
        idPersona: p.id_person,
        id: p.id_person,
        nombre: p.nom_largo || `${p.nom_tercero || ''} ${p.pri_apellido || ''}`.trim(),
        email: p.dir_email || '',
        numeroIdentificacion: p.num_identificacion || '',
        tipoIdentificacion: p.tip_identificacion || 'CC',
        iniciales: this.getIniciales(p.nom_largo || ''),
        isAuditor: p.is_auditor || false,
        roles: p.roles_text || null,
      }));
    } catch (err) {
      console.error('[getAllPersonas] error:', err);
      return [];
    }
  }

  /**
   * Obtiene todas las personas para el campo Responsable del Área Auditada.
   * Excluye a los que tienen rol de Auditor.
   */
  async getAllAuditados(limit = 50): Promise<any[]> {
    try {
      const rows = await this.auditoriaRepository.query(
        `
        SELECT p.id_person, p.nom_largo, p.nom_tercero, p.pri_apellido,
               p.num_identificacion, p.tip_identificacion, p.dir_email,
               EXISTS (
                 SELECT 1 FROM auth."user" u
                 INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
                 INNER JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_person = p.id_person
                   AND r.name IN ('Jefe OCI', 'Auditor Lider', 'Auditor', 'Auditor Júnior', 'Apoyo Técnico')
               ) as is_auditor
          FROM auth.personas p
         WHERE p.nom_largo IS NOT NULL AND p.nom_largo != ''
         ORDER BY p.nom_largo ASC
         LIMIT $1
        `,
        [limit],
      );
      return rows.map((p: any) => ({
        idPersona: p.id_person,
        id: p.id_person,
        nombre: p.nom_largo || `${p.nom_tercero || ''} ${p.pri_apellido || ''}`.trim(),
        email: p.dir_email || '',
        numeroIdentificacion: p.num_identificacion || '',
        tipoIdentificacion: p.tip_identificacion || 'CC',
        iniciales: this.getIniciales(p.nom_largo || ''),
        isAuditor: p.is_auditor || false,
      }));
    } catch (err) {
      console.error('[getAllAuditados] error:', err);
      return [];
    }
  }

  /**
   * Obtiene personas configuradas como profesionales OCIG que pueden ser auditores
   * Los profesionales se configuran desde el módulo de Configuración OCIG
   */
  async obtenerPersonasDisponibles(): Promise<any[]> {
    try {
      // Obtener profesionales OCIG configurados (solo activos)
      const profesionalesOCIG = await this.profesionalesOCIGService.findAll(false);
      
      console.log(`[obtenerPersonasDisponibles] ${profesionalesOCIG.length} profesionales OCIG configurados`);
      
      if (profesionalesOCIG.length === 0) {
        console.warn('[obtenerPersonasDisponibles] No hay profesionales OCIG configurados. Configure profesionales en el módulo de Configuración.');
        return [];
      }

      // Filter out professionals whose name could not be resolved
      const conNombre = profesionalesOCIG.filter((p: any) => {
        const nombre = (p.nombre || '').trim();
        return nombre && nombre !== 'Sin Nombre' && nombre !== 'Usuario Sin Nombre';
      });

      if (conNombre.length < profesionalesOCIG.length) {
        console.warn(`[obtenerPersonasDisponibles] ${profesionalesOCIG.length - conNombre.length} profesional(es) OCIG sin nombre resuelto (se ocultan del dropdown)`);
      }

      return conNombre.map((p: any) => ({
        id: String(p.idTercero),
        idPersona: p.idTercero,
        nombre: p.nombre,
        iniciales: this.getIniciales(p.nombre || 'NN'),
        tipoIdentificacion: 'CC',
        numeroIdentificacion: p.identificacion || '',
        email: p.email || '',
        cargo: p.rolOcig || 'Auditor',
        rolCode: p.rolOcig || '',
        // El equipo auditor se filtra por cualquiera de sus roles, no solo el principal (EFDS-2452)
        rolesAdicionales: p.rolesAdicionales || [],
        especialidad: p.especialidades?.join(', ') || 'General',
        especialidades: p.especialidades || [],
        puedeSerLider: p.puedeSerLider || false,
        capacidadMaximaAuditorias: p.capacidadMaximaAuditorias || 4,
        horasMensualesDisponibles: p.horasMensualesDisponibles || 150,
        auditoriasConducto: 0,
        disponibilidad: p.activo ? 'Disponible' : 'No disponible'
      }));
    } catch (error) {
      console.error('Error al obtener profesionales OCIG:', error);
      return [];
    }
  }

  /**
   * Crea notificaciones cuando se crea una auditoría
   * 
   * NOTA: Este método crea una notificación INDIVIDUAL para cada usuario relacionado con la auditoría:
   * - Auditor líder (si está asignado)
   * - Auditor asignado (si está asignado)
   * - Supervisor (si está asignado)
   * - Todos los Jefes de Control Interno activos
   * 
   * Si hay 5 usuarios diferentes relacionados, se crearán 5 notificaciones (una por usuario).
   * Los duplicados se eliminan automáticamente usando Set.
   */
  /**
   * Notifica al auditado que debe presentar el plan de mejoramiento en el plazo fijado (días
   * calendario desde hoy), con el informe final que subió el auditor adjunto al correo.
   * Devuelve si se pudo notificar.
   */
  async notificarInformeFinalGenerado(
    auditoriaId: string,
    adjuntos?: AdjuntoCorreo[],
    plazo: { dias: number; fechaLimite: string } = {
      dias: PLAZO_PLAN_POR_DEFECTO,
      fechaLimite: fechaLimitePlanMejoramiento(PLAZO_PLAN_POR_DEFECTO),
    },
  ): Promise<boolean> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id: auditoriaId } });
    if (!auditoria?.responsableAreaEmail) {
      console.warn(
        `[AuditoriasService] Informe final: sin responsable del área en auditoría ${auditoriaId}`,
      );
      return false;
    }
    try {
      return await this.notificacionesService.notificarAuditadoPortal({
        responsableAreaEmail: auditoria.responsableAreaEmail,
        responsableAreaNombre: auditoria.responsableAreaNombre,
        auditoriaId: auditoria.id,
        auditoriaCodigo: auditoria.codigo,
        auditoriaNombre: auditoria.nombre,
        tipoNotificacion: TipoNotificacion.RECORDATORIO_PLAZO,
        titulo: `Informe final — formule su plan de mejoramiento (${auditoria.codigo})`,
        mensaje:
          `La OCI cerró la etapa de comunicación de la auditoría "${auditoria.nombre}" (${auditoria.codigo}). ` +
          `Tiene ${plazo.dias} días calendario, hasta el ${plazo.fechaLimite}, para formular y enviar el plan de mejoramiento en el portal transaccional.`,
        prioridad: PrioridadNotificacion.CRITICA,
        metadata: {
          dias: plazo.dias,
          plazoDiasCalendario: plazo.dias,
          fechaLimitePlan: plazo.fechaLimite,
          informeFinal: adjuntos?.length ? adjuntos.map((a) => a.filename) : true,
        },
        // El informe final que subió el auditor va adjunto al correo, como el preliminar
        adjuntos,
      });
    } catch (err) {
      console.error('[AuditoriasService] Error notificando informe final al auditado:', err.message);
      return false;
    }
  }

  /**
   * Deja un evento de los informes de la auditoría en el historial (EFDS-2518, EFDS-2521).
   * Si no se puede guardar no detiene la operación.
   */
  async registrarEventoInforme(
    auditoriaId: string,
    datos: {
      tipoEvento: TipoEvento;
      accion: string;
      descripcion: string;
      usuarioId?: string | null;
      nombreUsuario?: string | null;
      userEmail?: string | null;
      documentoAdjunto?: string;
    },
  ): Promise<void> {
    try {
      const { fecha, hora } = getFechaHoraColombia();
      const historial = new HistorialAuditoria();
      historial.auditoriaId = auditoriaId;
      historial.tipoEvento = datos.tipoEvento;
      historial.fecha = fecha;
      historial.hora = hora;
      historial.usuarioId = datos.usuarioId && this.isValidUUID(String(datos.usuarioId)) ? String(datos.usuarioId) : null;
      historial.nombreUsuario = datos.nombreUsuario ?? null;
      historial.userEmail = datos.userEmail ?? null;
      historial.accion = datos.accion;
      historial.descripcion = datos.descripcion;
      if (datos.documentoAdjunto) historial.documentoAdjunto = datos.documentoAdjunto.slice(0, 500);
      historial.cambios = [];
      await this.historialRepository.save(historial);
    } catch (err: any) {
      console.error(`[AuditoriasService] No se pudo registrar "${datos.accion}" en el historial:`, err?.message);
    }
  }

  /**
   * Avisa que el Jefe OCI aprobó el Informe Ejecutivo, con el archivo adjunto, a los Jefes OCIG
   * y a los roles configurados en el evento EVT-AUD-INF-EJECUTIVO (EFDS-2521). El aviso no
   * lleva nombres de personas. Devuelve cuántos destinatarios se notificaron.
   */
  async notificarInformeEjecutivoAprobado(
    auditoriaId: string,
    adjuntos: AdjuntoCorreo[],
  ): Promise<{ total: number; exitosos: number }> {
    const auditoria = await this.auditoriaRepository.findOne({ where: { id: auditoriaId } });
    if (!auditoria) return { total: 0, exitosos: 0 };
    const jefes = await this.notificacionesService.obtenerJefesOcig();
    return this.notificacionesService.dispararEvento('EVT-AUD-INF-EJECUTIVO', {
      auditoriaId: auditoria.id,
      auditoriaCodigo: auditoria.codigo,
      auditoriaNombre: auditoria.nombre,
      usuariosIds: jefes,
      tituloCustom: `Informe ejecutivo aprobado — ${auditoria.codigo}`,
      mensajeCustom:
        `El Jefe de la Oficina de Control Interno aprobó el Informe Ejecutivo de la auditoría ` +
        `"${auditoria.nombre}" (${auditoria.codigo}). El informe va adjunto y quedó en los documentos de la auditoría.`,
      metadata: { auditoriaCodigo: auditoria.codigo, informeEjecutivo: adjuntos.map((a) => a.filename) },
      url_accion: `/control-interno/auditorias/${auditoria.id}`,
      adjuntos,
    });
  }

  /** Deja en el historial de la auditoría la carga del informe final y su notificación (EFDS-2518). */
  async registrarInformeFinalEnHistorial(
    auditoriaId: string,
    datos: {
      usuarioId?: string | null;
      nombreUsuario?: string | null;
      userEmail?: string | null;
      nombreArchivo: string;
      dias: number;
      fechaLimite: string;
      areaNotificada: boolean;
    },
  ): Promise<void> {
    await this.registrarEventoInforme(auditoriaId, {
      tipoEvento: TipoEvento.DOCUMENTO,
      accion: 'Informe final cargado',
      descripcion: datos.areaNotificada
        ? `Se cargó el informe final "${datos.nombreArchivo}" y se notificó al área auditada. ` +
          `Plazo para presentar el plan de mejoramiento: ${datos.dias} días calendario, hasta el ${datos.fechaLimite}.`
        : `Se cargó el informe final "${datos.nombreArchivo}", pero el área auditada no fue notificada (sin responsable del área registrado).`,
      usuarioId: datos.usuarioId,
      nombreUsuario: datos.nombreUsuario,
      userEmail: datos.userEmail,
      documentoAdjunto: datos.nombreArchivo,
    });
  }

  private async crearNotificacionesAuditoriaCreada(auditoria: Auditoria): Promise<void> {
    console.log(`[AuditoriasService.crearNotificacionesAuditoriaCreada] 🚀 Disparando evento de creación para ${auditoria.codigo}`);
    
    // 1. Notificar al equipo OCI (Jefe, Líder, Supervisor, Admins)
    try {
      await this.notificacionesService.dispararEvento('EVT-AUD-001', {
        auditoriaId: auditoria.id,
        auditoriaCodigo: auditoria.codigo,
        tituloCustom: `Nueva Auditoría Creada: ${auditoria.codigo}`,
        mensajeCustom: `Se ha creado la auditoría "${auditoria.nombre}" (${auditoria.codigo}). Tipo: ${auditoria.tipo}, Territorial: ${auditoria.territorial}, Sede: ${auditoria.sede}.`,
        metadata: {
          auditoriaId: auditoria.id,
          codigoAuditoria: auditoria.codigo,
          nombreAuditoria: auditoria.nombre,
          tipo: auditoria.tipo,
        },
        url_accion: `/control-interno/auditorias/${auditoria.id}`,
      });
    } catch (error) {
      console.error(`[AuditoriasService.crearNotificacionesAuditoriaCreada] ❌ Error notificando equipo OCI:`, error.message);
    }

    // 2. Notificar directamente al Responsable del Área Auditada (AUDITADO)
    // Tablas usadas: auth.user + auth.personas → id_user para notificar
    // Se escribe en: control_interno.notificacion (vía notificacionesService)
    //               + notifications.notificacion (campanita global del Shell)
    if (auditoria.responsableAreaEmail) {
      try {
        console.log(`[AuditoriasService] 📧 Buscando usuario auditado por email: ${auditoria.responsableAreaEmail}`);

        // Buscar id_user del responsable por su email en auth.user y auth.personas
        const enviada = await this.notificacionesService.notificarAuditadoPortal({
          responsableAreaEmail: auditoria.responsableAreaEmail,
          responsableAreaNombre: auditoria.responsableAreaNombre,
          auditoriaId: auditoria.id,
          auditoriaCodigo: auditoria.codigo,
          auditoriaNombre: auditoria.nombre,
          tipoNotificacion: 'EVT-AUD-001',
          titulo: `Su área ha sido seleccionada para auditoría: ${auditoria.codigo}`,
          mensaje:
            `Estimado/a ${auditoria.responsableAreaNombre || 'Responsable'}, ` +
            `la OCI ha iniciado la auditoría "${auditoria.nombre}" (${auditoria.codigo}) sobre su dependencia. ` +
            `Acceda al portal transaccional — Control Interno de Gestión — para ver avances y plazos.`,
          prioridad: undefined,
          metadata: {
            nombreAuditoria: auditoria.nombre,
            responsable: auditoria.responsableAreaNombre,
          },
        });
        if (enviada) {
          console.log(`[AuditoriasService] ✅ Notificación al auditado enviada (${auditoria.responsableAreaEmail})`);
        } else {
          console.warn(
            `[AuditoriasService] ⚠️ No se encontró usuario activo con email "${auditoria.responsableAreaEmail}" ` +
            `(el responsable puede no tener cuenta en el sistema todavía).`,
          );
        }
      } catch (error) {
        // No fallar la creación de la auditoría si la notificación al auditado falla
        console.error(`[AuditoriasService] ❌ Error al notificar al auditado:`, error.message);
      }
    } else {
      console.warn(
        `[AuditoriasService] ⚠️ La auditoría ${auditoria.codigo} no tiene "Responsable del Área Auditada" configurado. ` +
        `No se enviará notificación al auditado.`
      );
    }
  }

  /**
   * Avisa al responsable del área auditada que fue designado para atender la
   * auditoría (EFDS-2325). Al crear la auditoría ya se le avisa; esto cubre la
   * asignación o el cambio posterior, para que se prepare antes de que inicie.
   * Va por campana y por correo, y no detiene la edición si el aviso falla.
   */
  private async notificarResponsableAreaDesignado(auditoria: Auditoria): Promise<void> {
    const inicio = auditoria.fechaInicio
      ? this.serializeDate(auditoria.fechaInicio).split('-').reverse().join('/')
      : null;
    try {
      const enviada = await this.notificacionesService.notificarAuditadoPortal({
        responsableAreaEmail: auditoria.responsableAreaEmail || '',
        responsableAreaNombre: auditoria.responsableAreaNombre,
        auditoriaId: auditoria.id,
        auditoriaCodigo: auditoria.codigo,
        auditoriaNombre: auditoria.nombre,
        tipoNotificacion: 'EVT-AUD-001',
        titulo: `Fue designado responsable del área auditada: ${auditoria.codigo}`,
        mensaje:
          `Estimado/a ${auditoria.responsableAreaNombre || 'Responsable'}, ` +
          `la Oficina de Control Interno lo designó como responsable del área auditada en la auditoría ` +
          `"${auditoria.nombre}" (${auditoria.codigo})` +
          (inicio ? `, programada para iniciar el ${inicio}` : '') +
          `. Acceda al portal transaccional — Control Interno de Gestión — para conocer el alcance, los plazos y prepararse para el inicio.`,
        metadata: {
          nombreAuditoria: auditoria.nombre,
          responsable: auditoria.responsableAreaNombre,
          motivo: 'responsable_designado',
        },
      });
      if (!enviada) {
        console.warn(
          `[AuditoriasService] Sin usuario activo para el responsable del área "${auditoria.responsableAreaEmail}" ` +
          `(${auditoria.codigo}); no se envió el aviso de designación.`,
        );
      }
    } catch (error) {
      console.error(`[AuditoriasService] Error al avisar al responsable del área (${auditoria.codigo}):`, error.message);
    }
  }

  /**
   * Avisa a cada auditor que quedó vinculado a la auditoría (EFDS-873).
   *
   * Va por campana y por correo: el auditor necesita enterarse aunque no esté
   * dentro de la plataforma. Solo se avisa a los que entran, no a los que ya
   * estaban en el equipo, para no repetirles el mismo aviso en cada edición.
   */
  private async notificarAuditoresAsignados(
    auditoria: Auditoria,
    personaIds: string[],
    liderPersonaId?: string | null,
  ): Promise<void> {
    const destinatarios = [...new Set([...(personaIds || []), ...(liderPersonaId ? [String(liderPersonaId)] : [])])]
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    if (destinatarios.length === 0) return;

    const vigencia = auditoria.fechaInicio ? new Date(auditoria.fechaInicio).getFullYear() : new Date().getFullYear();
    const proceso = auditoria.procesoAuditado || auditoria.areaObjetivo || auditoria.territorial || 'Sin proceso definido';
    const periodo = [auditoria.fechaInicio, auditoria.fechaFin]
      .map((f) => (f ? this.serializeDate(f) : null))
      .filter(Boolean)
      .join(' al ');

    for (const personaId of destinatarios) {
      try {
        const usuarioId = await this.notificacionesService.resolverIdUsuario({ id: personaId });
        if (!usuarioId) {
          console.warn(`[AuditoriasService.notificarAuditoresAsignados] Sin usuario activo para la persona ${personaId}`);
          continue;
        }
        const esLider = !!liderPersonaId && String(liderPersonaId) === personaId;
        await this.notificacionesService.create({
          usuarioId,
          tipoNotificacion: 'EVT-AUD-AUDITOR' as any,
          titulo: `Fue asignado a la auditoría ${auditoria.codigo}`,
          mensaje:
            `Quedó vinculado como ${esLider ? 'auditor líder' : 'auditor'} de la auditoría "${auditoria.nombre}" ` +
            `(${auditoria.codigo}) de la vigencia ${vigencia}. Proceso: ${proceso}.` +
            `${periodo ? ` Programada del ${periodo}.` : ''}` +
            ` Revise el expediente en Control Interno de Gestión para conocer el objetivo, el alcance y las tareas a su cargo.`,
          prioridad: PrioridadNotificacion.ALTA,
          canal: CanalNotificacion.AMBOS,
          metadata: {
            auditoriaId: auditoria.id,
            codigoAuditoria: auditoria.codigo,
            nombreAuditoria: auditoria.nombre,
            vigencia,
            esLider,
            accion: 'auditor_asignado',
          },
          accionUrl: `/control-interno/auditorias/${auditoria.id}`,
        });
      } catch (error) {
        console.error(`[AuditoriasService.notificarAuditoresAsignados] Error notificando a ${personaId}:`, error.message);
      }
    }
  }

  /**
   * Crea notificaciones cuando se cambia el estado de una auditoría
   */
  private async crearNotificacionesCambioEstado(auditoria: Auditoria, estadoAnterior: string, estadoNuevo: string): Promise<void> {
    console.log(`[AuditoriasService.crearNotificacionesCambioEstado] 🚀 Disparando evento de cambio de estado para ${auditoria.codigo}`);
    
    try {
      await this.notificacionesService.dispararEvento('EVT-KANBAN-001', {
        auditoriaId: auditoria.id,
        // Los Jefes OCIG configurados en Profesionales OCI se enteran de cada cambio de etapa (EFDS-873).
        usuariosIds: await this.notificacionesService.obtenerJefesOcig(),
        auditoriaCodigo: auditoria.codigo,
        tituloCustom: `Cambio de Estado - Auditoría ${auditoria.codigo}`,
        mensajeCustom: `El estado de la auditoría "${auditoria.nombre}" ha cambiado de "${estadoAnterior}" a "${estadoNuevo}".`,
        metadata: {
          auditoriaId: auditoria.id,
          codigoAuditoria: auditoria.codigo,
          estadoAnterior,
          estadoNuevo,
        },
        url_accion: `/control-interno/auditorias/${auditoria.id}`,
      });
    } catch (error) {
      console.error(`[AuditoriasService.crearNotificacionesCambioEstado] ❌ Error:`, error.message);
    }
  }

  /**
   * Crea notificaciones cuando se edita una auditoría
   */
  private async crearNotificacionesAuditoriaEditada(auditoria: Auditoria, cambios: string[]): Promise<void> {
    console.log(`[AuditoriasService.crearNotificacionesAuditoriaEditada] 🚀 Disparando evento de edición para ${auditoria.codigo}`);
    
    try {
      await this.notificacionesService.dispararEvento('EVT-AUD-EDITED', {
        auditoriaId: auditoria.id,
        auditoriaCodigo: auditoria.codigo,
        tituloCustom: `Auditoría Editada: ${auditoria.codigo}`,
        mensajeCustom: `La auditoría "${auditoria.nombre}" ha sido editada. Cambios: ${cambios.join(', ')}.`,
        metadata: {
          auditoriaId: auditoria.id,
          codigoAuditoria: auditoria.codigo,
          cambios,
        },
        url_accion: `/control-interno/auditorias/${auditoria.id}`,
      });
    } catch (error) {
      console.error(`[AuditoriasService.crearNotificacionesAuditoriaEditada] ❌ Error:`, error.message);
    }
  }

  /**
   * Datos del formato EM-FO-003 que la pantalla del auditor no puede consultar por sí misma
   * (EFDS-2455): quién firma como Jefe de la OCI, según Configuración de Profesionales OCI
   * (cuya consulta pide un permiso de configuración), y el nivel del proceso auditado, que
   * es el tipo del proceso auditable con el mismo nombre.
   */
  async datosInformePreliminar(id: string): Promise<{ jefeOci: string | null; nivelProceso: string | null }> {
    if (!this.isValidUUID(id)) throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);
    const auditoria = await this.auditoriaRepository.findOne({ where: { id } });
    if (!auditoria) throw new NotFoundException(`Auditoría con ID ${id} no encontrada`);

    let jefeOci: string | null = null;
    try {
      const filas = await this.auditoriaRepository.query(
        `SELECT TRIM(p.nom_largo) AS nombre
         FROM control_interno.configuracion_profesionales_ocig c
         INNER JOIN auth.personas p ON p.id_person::text = c.id_tercero::text
         WHERE c.activo = true
           AND c.rol_ocig = ANY($1::text[])
           AND COALESCE(TRIM(p.nom_largo), '') <> ''
         ORDER BY c.fecha_asignacion DESC, c.updated_at DESC
         LIMIT 1`,
        [variantesRolOcigOperativo(ROL_OCIG_JEFE)],
      );
      jefeOci = filas?.[0]?.nombre || null;
    } catch (error) {
      console.error('[AuditoriasService.datosInformePreliminar] Jefe OCI:', (error as Error).message);
    }

    let nivelProceso: string | null = null;
    const normalizar = (s: unknown) =>
      String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
    const proceso = normalizar(auditoria.procesoAuditado || auditoria.nombre);
    if (proceso) {
      try {
        const procesos: { nombre: string; tipo: string }[] = await this.auditoriaRepository.query(
          `SELECT nombre, tipo FROM control_interno.proceso_auditable WHERE activo = true`,
        );
        nivelProceso = procesos.find((p) => normalizar(p.nombre) === proceso)?.tipo || null;
      } catch (error) {
        console.error('[AuditoriasService.datosInformePreliminar] Nivel del proceso:', (error as Error).message);
      }
    }

    return { jefeOci, nivelProceso };
  }

  public async obtenerJefesControlInterno(): Promise<string[]> {
    try {
      // Búsqueda agresiva: cualquier usuario activo que tenga el string de rol o la relación
      const result = await this.dataSource.query(`
        SELECT DISTINCT u.id_user as id
        FROM auth."user" u
        LEFT JOIN auth.user_roles ur ON ur.id_user = u.id_user
        LEFT JOIN auth.role r ON r.id = ur.id_rol
        WHERE u.is_active = true
        AND (
          UPPER(r.code) IN ('JEFE_CONTROL_INTERNO', 'JEFE_OCIG', 'JEFE_OCI', 'ADMIN', 'SUPER_ADMIN', 'CONTROL_INTERNO_JEFE', 'OCI_JEFE')
          OR r.name ILIKE '%Jefe%Control%Interno%'
          OR r.name ILIKE '%Jefe%OCI%'
          OR r.name ILIKE '%Administrador%'
        )
      `);

      const uuids = result.map((row: any) => String(row.id)).filter(Boolean);
      console.log(`[AuditoriasService.obtenerJefesControlInterno] 🔍 Búsqueda finalizada. Encontrados: ${uuids.length} usuarios`);
      
      if (uuids.length === 0) {
        console.warn('[AuditoriasService.obtenerJefesControlInterno] ⚠️ No se encontraron usuarios con roles de Jefe OCI o Admin.');
      }

      return uuids;
    } catch (error) {
      console.error('Error al obtener Jefes de Control Interno:', error);
      return [];
    }
  }

  /**
   * Mapea IDs de personas (UUID id_person) a IDs de usuario (UUID id_user)
   */
  private async obtenerUserIdsDesdePersonas(personIds: string[]): Promise<string[]> {
    if (!personIds || personIds.length === 0) return [];
    try {
      const result = await this.dataSource.query(
        `SELECT id_user FROM auth."user" WHERE id_person = ANY($1::uuid[]) AND is_active = true`,
        [personIds]
      );
      return result.map((r: any) => String(r.id_user)).filter(Boolean);
    } catch (error) {
      console.error('[AuditoriasService.obtenerUserIdsDesdePersonas] Error:', error);
      return [];
    }
  }
}





