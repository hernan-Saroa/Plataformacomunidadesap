import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException, InternalServerErrorException, HttpException, HttpStatus, OnModuleInit, OnModuleDestroy, Optional, Inject, forwardRef, Logger, GoneException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, Between, In, IsNull, Not } from 'typeorm';
import { PassThrough, Readable } from 'node:stream';
import { SolicitudMantenimiento } from './mantenimiento.entity.js';
import { CreateMantenimientoDto, CreateMantenimientoPublicoDto, UpdateMantenimientoEstadoDto, RemitirATIDto, IniciarValoracionDto, GuardarValoracionCompletaDto, ConfirmarRecepcionInsumosDto, NotaRecepcionInsumosTecnicoDto, TecnicoUmiFromAuthDto, AsignarTecnicoPayload, MarcarRequiereContratacionDto, ConfirmarEmergenciaDto, RegistrarVoBoCierreDtDto } from './dto/create-mantenimiento.dto.js';
import { CerrarTecnicamenteDto, CierreTecnicoResponse } from './dto/cerrar-tecnicamente.dto.js';
import { ConfirmarConformidadDto } from './dto/confirmar-conformidad.dto.js';
import { RechazarConformidadDto } from './dto/rechazar-conformidad.dto.js';
import { CalificarSolicitudPublicaDto } from './dto/calificacion-publica.dto.js';
import { Sede } from '../sedes/sede.entity.js';
import { CatalogoItem } from './catalogo-item.entity.js';
import { SolicitudEvidencia } from './solicitud-evidencia.entity.js';
import { SolicitudValoracion } from './solicitud-valoracion.entity.js';
import { SolicitudValoracionInsumo } from './solicitud-valoracion-insumo.entity.js';
import { SolicitudEjecucionTerritorial } from './solicitud-ejecucion-territorial.entity.js';
import { MantenimientoHistorico } from './mantenimiento-historico.entity.js';
import { PlanMantenimientoPreventivo, PeriodicidadPreventivo } from './plan-preventivo.entity.js';
import { StorageService } from './storage.service.js';
import { NotificationClientService, SendNotificationDto } from '../common/notification-client.service.js';
import { buildSolicitudInfraestructuraUrl } from '../common/url-resolver.util.js';
import { buildEmailTemplateAvisoESAP, envolverEmailEnPlantillaESAP } from '../common/umi-email-template.util.js';
import { buildCalificacionPublicaUrl, verificarTokenCalificacionPublica } from '../common/public-rating-token.util.js';
import { AuthUser } from '../auth/types.js';
import { requirePermission, userHasPermission } from '../auth/permissions.helper.js';
import {
  AlertasAnsConfigData,
  CATALOGO_EVENTOS_NOTIFICACION_UMI,
  COD_PARAM_ALERTAS_ESCALAMIENTO,
  COD_PARAM_NOTIFICACIONES_UMI,
  DEFAULT_ALERTAS_ANS_CONFIG,
  DEFAULT_NOTIFICACIONES_UMI_CONFIG,
  NotificacionesUmiConfigData,
  PoliticaNotificacionResuelta,
  normalizarAlertasAnsConfig,
  normalizarNotificacionesUmiConfig,
  resolverPoliticaNotificacionUmi,
} from './umi-notificaciones-ans.config.js';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}
function userIdUuidOrNull(userId: unknown): string | null {
  return isUuid(userId) ? userId : null;
}

const PLAZO_CONFORMIDAD_HORAS_DEFAULT = 72;
const REAPERTURA_NUEVO_SLA_HORAS = 24;

export interface ConformidadConfigData {
  plazoValor: number;
  plazoUnidad: 'DIAS_HABILES' | 'DIAS_CALENDARIO' | 'HORAS' | 'MINUTOS';
  cierreAutomaticoActivo: boolean;
  estadoDestino: 'CERRADA_SIN_RESPUESTA' | 'CERRADA_SIN_ATENCION';
  intervaloVerificacionSegundos?: number;
}

export const DEFAULT_CONFORMIDAD_CONFIG: ConformidadConfigData = {
  plazoValor: 5,
  plazoUnidad: 'DIAS_HABILES',
  cierreAutomaticoActivo: false,
  estadoDestino: 'CERRADA_SIN_RESPUESTA',
  intervaloVerificacionSegundos: 60,
};

const COD_PARAM_CONFORMIDAD_CONFIG = 'PARAM_CONFORMIDAD_CIERRE_AUTOMATICO';

// ===== EFDS-1738 RF-INF-009 Calificación del Servicio Recibido =====
// OQ-1 default: true (OPCIONAL). Si mañana se aprueba OBLIGATORIA, cambiar a false.
const CALIFICACION_SERVICIO_OPCIONAL_DEFAULT = true as const;
const CALIFICACIONES_VALIDAS: readonly (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5] as const;
type CalificacionServicioValida = (typeof CALIFICACIONES_VALIDAS)[number];
function esCalificacionValida(v: unknown): v is CalificacionServicioValida {
  return typeof v === 'number' && Number.isInteger(v) && CALIFICACIONES_VALIDAS.includes(v as CalificacionServicioValida);
}

// Tipos públicos para el endpoint consolidados calificaciones (EFDS-1738)
export type AgrupacionCalificacion = 'tecnico' | 'categoria' | 'area' | 'global';
export interface DistribucionCalificacion {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}
export interface ConsolidadoCalificacionItem {
  tipoGrupo: AgrupacionCalificacion;
  idGrupo: number | string | null;
  nombreGrupo: string;
  numeroCalificaciones: number;
  sumaCalificaciones: number;
  promedio: number;
  distribucion: DistribucionCalificacion;
}
export interface FiltrosConsolidadoCalificacion {
  por?: AgrupacionCalificacion;
  fechaDesde?: string | Date | null;
  fechaHasta?: string | Date | null;
  idCategoria?: number | string | null;
  codigoTecnico?: string | null;
  idAreaSolicitante?: string | null;
}

// ===== EFDS-1739 RF-INF-010 Reportes e Indicadores de Gestión =====
export type AreaFiltroReporte = 'UMI' | 'TI' | 'TODAS';
export interface FiltrosReporteGestionParams {
  fechaDesde?: string | Date | null;
  fechaHasta?: string | Date | null;
  idSede?: string | null;
  idCategoria?: number | string | null;
  areaResponsable?: AreaFiltroReporte | string | null;
  codigoTecnico?: string | null;
  estado?: string | null;
}
export interface ReportePeriodoDelta {
  valorActual: number;
  valorAnterior: number;
  variacionAbsoluta: number;
  variacionPorcentual: number;
}
export interface ReporteGestionTotalCasos {
  totalRadicados: ReportePeriodoDelta;
  porEstado: Array<{ estado: string; cantidad: number; porcentaje: number }>;
  porTipoAtencion: Array<{ tipoAtencion: string; cantidad: number; porcentaje: number }>;
}
export interface ReporteGestionPorCategoriaItem {
  idCategoria: number | null;
  codigoCategoria?: string | null;
  nombreCategoria: string;
  radicados: number;
  porcentaje: number;
  completados: number;
  enCurso: number;
  vencidos: number;
  promedioCalificacion: number;
  color?: string | null;
}
export interface ReporteGestionPorTecnicoItem {
  codigoTecnico: string | null;
  nombreTecnico: string;
  asignados: number;
  completados: number;
  enCurso: number;
  promedioCalificacion: number;
  cargaVigente: number;
}
export interface ReporteGestionTiemposAtencionItem {
  idCategoria: number | null;
  nombreCategoria: string;
  metaSlaDias: number;
  casosCumplenSLA: number;
  casosExcedenSLA: number;
  porcentajeCumplimiento: number;
  promedioRealDias: number;
}
export interface ReporteGestionPercepcionServicio {
  promedioGlobal: number;
  totalCalificaciones: number;
  porDistribucion: DistribucionCalificacion;
  porCategoria: ConsolidadoCalificacionItem[];
  porTecnico: ConsolidadoCalificacionItem[];
  porArea: ConsolidadoCalificacionItem[];
}
export interface ReporteGestionRollupGeograficoItem {
  idSede: string | null;
  nombreSede: string;
  radicados: number;
  completados: number;
  enCurso: number;
  porPiso?: Array<{ piso: string; cantidad: number }>;
}
export interface ReporteGestionDto {
  periodo: {
    fechaDesdeISO: string | null;
    fechaHastaISO: string | null;
    fechaDesdeAnteriorISO: string | null;
    fechaHastaAnteriorISO: string | null;
  };
  totalCasos: ReporteGestionTotalCasos;
  porCategoria: ReporteGestionPorCategoriaItem[];
  porTecnico: ReporteGestionPorTecnicoItem[];
  tiemposAtencionVsMeta: ReporteGestionTiemposAtencionItem[];
  percepcionServicio: ReporteGestionPercepcionServicio;
  rollupGeografico: ReporteGestionRollupGeograficoItem[];
}

export interface FiltrosExportarOperacionalDto {
  estado?: string;
  prioridad?: string;
  idCategoria?: number;
  idSede?: string;
  areaResponsable?: string;
  codigoTecnico?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  ids?: string[];
}

function usuarioEsBypassConsolidados(user?: AuthUser | null): boolean {
  if (!user || !Array.isArray(user.roles) || user.roles.length === 0) return false;
  const fallbackLegacy = (user.roles || []).map((r) => String(r).toUpperCase())
    .some((r) => [
      'SUPER_ADMIN',
      'GESTOR_MANTENIMIENTO',
      'ADMINISTRADOR_FUNCIONAL',
      'ADMINISTRADOR_FUNCIONAL_INFRA',
      'COORDINADOR_INFRAESTRUCTURA',
      'CONSULTA_CALIDAD_INFRA',
    ].includes(r));
  return fallbackLegacy || userHasPermission('infraestructura.reportes.consolidados', user) || userHasPermission('infraestructura.reportes.gestion', user);
}
function parsearFechaUTCNullable(val: unknown): Date | null {
  if (val == null || val === '') return null;
  try {
    const d = new Date(val as string);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  } catch {
    return null;
  }
}
function distribucionVacia(): DistribucionCalificacion {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}
const SEPARADOR_TECNICO = ' · ';

function calcularSemanaDeposito(fecha?: Date | string | null): string {
  if (!fecha) return 'Sin clasificar';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return 'Sin clasificar';

  // Lunes de la semana (1 = lunes, ..., 0 = domingo)
  const day = d.getDay();
  const diffLunes = day === 0 ? -6 : 1 - day;
  const lunes = new Date(d);
  lunes.setDate(d.getDate() + diffLunes);

  const viernes = new Date(lunes);
  viernes.setDate(lunes.getDate() + 4);

  const meses = [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ];

  const dLunes = String(lunes.getDate()).padStart(2, '0');
  const dViernes = String(viernes.getDate()).padStart(2, '0');
  const mLunes = meses[lunes.getMonth()];
  const mViernes = meses[viernes.getMonth()];

  if (mLunes === mViernes) {
    return `Semana ${dLunes} al ${dViernes} de ${mLunes}`;
  } else {
    return `Semana ${dLunes} de ${mLunes} al ${dViernes} de ${mViernes}`;
  }
}

function homologarEstadoPlanner(estado?: string | null): string {
  const e = (estado || '').toUpperCase();
  if (['COMPLETADA', 'CERRADA', 'CERRADA_SIN_ATENCION'].includes(e)) return 'Completado';
  if (['EN_PROGRESO', 'EN_EJECUCION', 'EN_VALORACION', 'EN_CAMPO_VALORACION', 'EN_ANALISIS'].includes(e)) return 'En curso';
  if (['EN_ESPERA_DE_INSUMOS', 'PENDIENTE_COTIZACION', 'PENDIENTE_APROBACION', 'PENDIENTE_RECURSO'].includes(e)) return 'En espera';
  if (e === 'RECHAZADA') return 'Rechazado';
  return 'No iniciado';
}

function limpiarNombrePersona(texto?: string | null): string {
  if (!texto) return 'Sin asignar';
  if (texto.includes('·')) {
    const parts = texto.split('·');
    return parts[parts.length - 1].trim();
  }
  return texto.trim();
}

function nuevoItemRemision(args: {
  usuarioId?: string;
  usuarioEmail?: string;
  usuarioNombre?: string;
  origenArea: 'UMI' | 'FORMULARIO' | 'PORTAL_PUBLICO' | 'TI' | 'PENDIENTE_CLASIFICACION';
  destinoArea: 'UMI' | 'TI';
  motivo: string;
  canalRemision?: string;
  destinatarioEmail?: string;
  eventoNotificacion?: string;
  consecutivoCruzadoTi?: string;
  estadoRemision?: string;
}): Record<string, any> {
  const ahora = new Date().toISOString();
  return {
    fecha: ahora,
    fechaRemision: ahora,
    fecha_remision: ahora,
    usuario_id: args.usuarioId ?? null,
    usuarioId: args.usuarioId ?? null,
    usuario_email: args.usuarioEmail ?? null,
    usuarioEmail: args.usuarioEmail ?? null,
    usuario_nombre: args.usuarioNombre ?? null,
    usuarioNombre: args.usuarioNombre ?? null,
    origen_area: args.origenArea,
    origenArea: args.origenArea,
    destino_area: args.destinoArea,
    destinoArea: args.destinoArea,
    motivo: args.motivo,
    canal_remision: args.canalRemision ?? 'CORREO_ELECTRONICO_OTIC',
    canalRemision: args.canalRemision ?? 'CORREO_ELECTRONICO_OTIC',
    destinatario_email: args.destinatarioEmail ?? null,
    destinatarioEmail: args.destinatarioEmail ?? null,
    evento_notificacion: args.eventoNotificacion ?? null,
    eventoNotificacion: args.eventoNotificacion ?? null,
    consecutivo_cruzado_ti: args.consecutivoCruzadoTi ?? null,
    consecutivoCruzadoTi: args.consecutivoCruzadoTi ?? null,
    estado_remision: args.estadoRemision ?? 'PENDIENTE_CONFIRMACION_TI',
    estadoRemision: args.estadoRemision ?? 'PENDIENTE_CONFIRMACION_TI',
  };
}

const ESTADOS_CARGA_VIGENTE: readonly string[] = ['RECIBIDA','ASIGNADA','EN_PROGRESO','EN_ANALISIS'] as const;

const TECNICO_MANTENIMIENTO = 'TECNICO_MANTENIMIENTO';
const REGLA_ESCALAMIENTO = 'REGLA_ESCALAMIENTO';
const PARAMETRO_UMI = 'PARAMETRO_UMI';
const COD_TIEMPO_GLOBAL = 'TIEMPO_RESPUESTA_DIAS';
const PREFIX_TIEMPO_CAT = 'TIEMPO_RESP_DIAS_CAT_';
const COD_PARAM_VOBO_CONFIG = 'PARAM_VOBO_VALORACION_CONFIG';
const PERMISO_ASIGNAR_SOLICITUD = 'infraestructura.solicitud.assign';
const PERMISO_VER_BANDEJA_GENERAL = 'infraestructura.view_all';
const PERMISO_VER_INCLUIDO_TI = 'infraestructura.view_all_ti';

export interface VoBoConfigData {
  requiereVoBoGlobal: boolean;
  requiereVoBoMantenimientoMayor: boolean;
  requiereVoBoInsumos: boolean;
  montoMinimoInsumosVoBoCop: number;
  categoriasVoBoObligatorio: number[];
  categoriasCodigosVoBoObligatorio?: string[];
  requiereVoBoContratacion: boolean;
  modalidadVoBo?: 'UN_ACTOR' | 'DOS_ACTORES';
}

const DEFAULT_VOBO_CONFIG: VoBoConfigData = {
  requiereVoBoGlobal: false,
  requiereVoBoMantenimientoMayor: false,
  requiereVoBoInsumos: true,
  montoMinimoInsumosVoBoCop: 0,
  categoriasVoBoObligatorio: [25, 31, 48, 54],
  categoriasCodigosVoBoObligatorio: ['CS_002', 'CS_008'],
  requiereVoBoContratacion: true,
  modalidadVoBo: 'UN_ACTOR',
};

export interface AmbitoTerritorialUsuario {
  esCentral: boolean;
  idDireccionTerritorial: number | null;
  nombreTerritorial: string | null;
  codigoTerritorial: string | null;
  rolPrincipal?: string;
  esJefaturaTerritorial: boolean;
  puedeAsignarEnTerritorial: boolean;
}

@Injectable()
export class MantenimientoService implements OnModuleInit, OnModuleDestroy {
  private readonly notifLogger = new Logger(`${MantenimientoService.name}.notificaciones`);
  private timerCierreAutomatico?: NodeJS.Timeout;
  // Control anti-abuso en memoria para radicaciones públicas (ventana deslizante de 1 hora)
  private readonly publicRateLimitByIp = new Map<string, number[]>();
  private readonly publicRateLimitByEmail = new Map<string, number[]>();
  private readonly publicRatingRateLimitByIp = new Map<string, number[]>();
  private static readonly PUBLIC_RATE_WINDOW_MS = 60 * 60 * 1000;
  private static readonly PUBLIC_RATE_MAX_IP = 15;
  private static readonly PUBLIC_RATE_MAX_EMAIL = 8;
  private static readonly PUBLIC_RATING_RATE_MAX_IP = 25;
  private static readonly PUBLIC_EMAIL_ESAP_RE = /^[a-zA-Z0-9._%+-]+@esap\.edu\.co$/i;

  constructor(
    @InjectRepository(SolicitudMantenimiento)
    private readonly mantenimientoRepo: Repository<SolicitudMantenimiento>,
    @InjectRepository(Sede)
    private readonly sedeRepo: Repository<Sede>,
    @InjectRepository(CatalogoItem)
    private readonly catalogoRepo: Repository<CatalogoItem>,
    @InjectRepository(SolicitudEvidencia)
    private readonly evidenciaRepo: Repository<SolicitudEvidencia>,
    @InjectRepository(SolicitudValoracion)
    private readonly valoracionRepo: Repository<SolicitudValoracion>,
    @InjectRepository(SolicitudValoracionInsumo)
    private readonly valoracionInsumoRepo: Repository<SolicitudValoracionInsumo>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    @Optional() @Inject(forwardRef(() => NotificationClientService))
    private readonly notificaciones?: NotificationClientService,
    @Optional() @InjectRepository(MantenimientoHistorico)
    private readonly historicoRepo?: Repository<MantenimientoHistorico>,
    @Optional() @InjectRepository(SolicitudEjecucionTerritorial)
    private readonly ejecucionTerritorialRepo?: Repository<SolicitudEjecucionTerritorial>,
    @Optional() @InjectRepository(PlanMantenimientoPreventivo)
    private readonly planPreventivoRepo?: Repository<PlanMantenimientoPreventivo>,
  ) {}

  private getHistoricoRepo(): Repository<MantenimientoHistorico> {
    return this.historicoRepo || this.dataSource.getRepository(MantenimientoHistorico);
  }

  private getEjecucionTerritorialRepo(): Repository<SolicitudEjecucionTerritorial> {
    return this.ejecucionTerritorialRepo || this.dataSource.getRepository(SolicitudEjecucionTerritorial);
  }

  private getPlanPreventivoRepo(): Repository<PlanMantenimientoPreventivo> {
    return this.planPreventivoRepo || this.dataSource.getRepository(PlanMantenimientoPreventivo);
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.asegurarEsquemaValoracionYDescentralizacion();
      await this.asegurarSeedTiemposPorCategoria();
      await this.cargarParametroCache();
    } catch {}
    this.iniciarWorkerCierreAutomatico();
  }

  private async asegurarEsquemaValoracionYDescentralizacion(): Promise<void> {
    try {
      await this.dataSource.query(`
        DO $$
        BEGIN
          -- 1. Permitir nulos al iniciar visita de valoración técnica en campo
          IF EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'infrastructure-management' 
              AND table_name = 'solicitud_valoracion' 
              AND column_name = 'estado_al_finalizar' 
              AND is_nullable = 'NO'
          ) THEN
            ALTER TABLE "infrastructure-management".solicitud_valoracion
              ALTER COLUMN estado_al_finalizar DROP NOT NULL;
          END IF;

          IF EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'infrastructure-management' 
              AND table_name = 'solicitud_valoracion' 
              AND column_name = 'diagnostico' 
              AND is_nullable = 'NO'
          ) THEN
            ALTER TABLE "infrastructure-management".solicitud_valoracion
              ALTER COLUMN diagnostico DROP NOT NULL;
          END IF;

          IF EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'infrastructure-management' 
              AND table_name = 'solicitud_valoracion' 
              AND column_name = 'alcance_identificado' 
              AND is_nullable = 'NO'
          ) THEN
            ALTER TABLE "infrastructure-management".solicitud_valoracion
              ALTER COLUMN alcance_identificado DROP NOT NULL;
          END IF;

          IF EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'infrastructure-management' 
              AND table_name = 'solicitud_valoracion' 
              AND column_name = 'fecha_fin_valoracion' 
              AND is_nullable = 'NO'
          ) THEN
            ALTER TABLE "infrastructure-management".solicitud_valoracion
              ALTER COLUMN fecha_fin_valoracion DROP NOT NULL;
          END IF;

          -- 2. Asegurar existencia de tabla satélite de ejecución territorial (RF-INF-013)
          CREATE TABLE IF NOT EXISTS "infrastructure-management".solicitud_ejecucion_territorial (
            id_ejecucion_territorial UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            id_solicitud UUID NOT NULL UNIQUE REFERENCES "infrastructure-management".solicitud_mantenimiento(id_solicitud) ON DELETE CASCADE,
            modalidad_ejecutor_territorial VARCHAR(40) NOT NULL DEFAULT 'CUADRILLA_CENTRAL_COMISION',
            proveedor_local_nombre VARCHAR(200) NULL,
            proveedor_local_nit VARCHAR(50) NULL,
            orden_compra_contrato_local VARCHAR(100) NULL,
            vobo_cierre_dt_aprobado BOOLEAN NULL,
            vobo_cierre_dt_usuario_id UUID NULL,
            vobo_cierre_dt_usuario VARCHAR(150) NULL,
            vobo_cierre_dt_fecha TIMESTAMPTZ NULL,
            vobo_cierre_dt_observaciones TEXT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
          );
          CREATE INDEX IF NOT EXISTS idx_solicitud_ejecucion_territorial_solicitud ON "infrastructure-management".solicitud_ejecucion_territorial(id_solicitud);

          -- 2b. Asegurar columnas de trazabilidad de radicación pública (Migración 038)
          ALTER TABLE "infrastructure-management".solicitud_mantenimiento
            ADD COLUMN IF NOT EXISTS origen_radicacion VARCHAR(30) NOT NULL DEFAULT 'INTERNO',
            ADD COLUMN IF NOT EXISTS ip_origen_radicacion VARCHAR(45) NULL;
          CREATE INDEX IF NOT EXISTS idx_solicitud_origen_radicacion
            ON "infrastructure-management".solicitud_mantenimiento (origen_radicacion);

          -- 3. Asegurar roles explícitos 5.2 (Radicador, Coordinador DT, Responsable CETAP)
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'role') THEN
            INSERT INTO auth.role (id, code, name, description, category, icon, color, "type", is_active, requires_2fa, created_by, updated_by, created_at, updated_at)
            VALUES
              (gen_random_uuid(), 'RADICADOR_INFRA', 'Radicador', 'Radica solicitudes en nombre de su área a través del formulario de la Super App y consulta su estado (ERS v0.2 Numeral 5.2).', 'funcional', 'file-plus', 'sky', 'funcional', true, false, 'EFDS-seed-5.2', 'EFDS-seed-5.2', now(), now()),
              (gen_random_uuid(), 'COORDINADOR_ADMINISTRATIVO_DT', 'Coordinador Administrativo DT', 'Enlace territorial / Asignador territorial: recibe, asigna, valida cierre y escala solicitudes de su Dirección Territorial (ERS v0.2 Numeral 5.2).', 'funcional', 'map-pin', 'amber', 'funcional', true, false, 'EFDS-seed-5.2', 'EFDS-seed-5.2', now(), now()),
              (gen_random_uuid(), 'RESPONSABLE_CETAP', 'Responsable CETAP', 'Radica y hace seguimiento a las solicitudes de infraestructura del CETAP municipal (ERS v0.2 Numeral 5.2).', 'funcional', 'building', 'emerald', 'funcional', true, false, 'EFDS-seed-5.2', 'EFDS-seed-5.2', now(), now())
            ON CONFLICT (code) DO NOTHING;
          END IF;
        END $$;
      `);
      this.notifLogger.log('Esquema de valoración y ejecución territorial asegurado automáticamente.');
    } catch (err: any) {
      this.notifLogger.warn(`Aseguramiento automático de esquema omitido: ${err?.message || err}`);
    }
  }

  onModuleDestroy(): void {
    if (this.timerCierreAutomatico) {
      clearInterval(this.timerCierreAutomatico);
      this.timerCierreAutomatico = undefined;
    }
  }

  private iniciarWorkerCierreAutomatico(): void {
    const INTERVALO_MS = 60 * 1000;
    this.timerCierreAutomatico = setInterval(async () => {
      try {
        await this.ejecutarCierresSinRespuestaVencidos(null, false);
      } catch (err: any) {
        this.notifLogger.warn(`[CierreAutomaticoWorker] Fallo en barrido periódico: ${err?.message ?? err}`);
      }
      try {
        await this.evaluarAlertas70ANS();
      } catch (err: any) {
        this.notifLogger.warn(`[Alerta70Worker] Fallo en barrido de alertas 70% ANS: ${err?.message ?? err}`);
      }
    }, INTERVALO_MS);
    this.notifLogger.log('[CierreAutomaticoWorker] Worker de cierre automático de conformidad y evaluación 70% ANS inicializado (intervalo: 60s).');
  }

  private normalizarNombreTecnico(value: unknown): string {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  private aplicarFiltroTecnicoPorCodigos(
    qb: any,
    columnaSql: string,
    codigosTecnicoFiltro: string[],
  ): void {
    const codigos = Array.from(
      new Set(
        (codigosTecnicoFiltro || [])
          .map((x) => String(x || '').trim())
          .filter((x) => x.length > 0),
      ),
    );
    if (codigos.length === 0) return;
    const params: Record<string, string> = {};
    const condiciones = codigos.map((codigo, idx) => {
      const key = `prefTec${idx}`;
      params[key] = codigo + SEPARADOR_TECNICO + '%';
      return `${columnaSql} ILIKE :${key}`;
    });
    qb.andWhere(`(${condiciones.join(' OR ')})`, params);
  }

  private async resolverCodigosTecnicoFiltro(
    codigoTecnico: string | null,
  ): Promise<string[]> {
    const codigoBase = String(codigoTecnico || '').trim();
    if (!codigoBase) return [];

    const aliases = new Set<string>([codigoBase]);
    let nombreBase = '';

    try {
      const tecnicos = await this.listarTecnicos(false);
      const match = tecnicos.find(
        (t) => String(t.codigo || '').trim().toUpperCase() === codigoBase.toUpperCase(),
      );
      if (match?.nombre) {
        nombreBase = this.normalizarNombreTecnico(match.nombre);
      }
    } catch {
      // No bloquea el reporte: si falla la resolución del catálogo, se filtra por el código recibido.
    }

    if (!nombreBase) {
      try {
        const rows = await this.dataSource.query(
          `
            SELECT TRIM(SPLIT_PART(s.responsable_asignado, $2, 2)) AS nombre
              FROM "infrastructure-management".solicitud_mantenimiento s
             WHERE s.responsable_asignado ILIKE $1
               AND POSITION($2 IN s.responsable_asignado) > 0
             ORDER BY s.fecha_radicacion DESC NULLS LAST
             LIMIT 1
          `,
          [codigoBase + SEPARADOR_TECNICO + '%', SEPARADOR_TECNICO],
        );
        if (Array.isArray(rows) && rows[0]?.nombre) {
          nombreBase = this.normalizarNombreTecnico(rows[0].nombre);
        }
      } catch {
        // Fallback silencioso: si tampoco sale de histórico, se usa solo el código recibido.
      }
    }

    if (!nombreBase) return Array.from(aliases);

    try {
      const rows = await this.dataSource.query(
        `
          SELECT DISTINCT
                 TRIM(SPLIT_PART(s.responsable_asignado, $1, 1)) AS codigo,
                 TRIM(SPLIT_PART(s.responsable_asignado, $1, 2)) AS nombre
            FROM "infrastructure-management".solicitud_mantenimiento s
           WHERE s.responsable_asignado IS NOT NULL
             AND POSITION($1 IN s.responsable_asignado) > 0
             AND (
               LOWER(REGEXP_REPLACE(TRIM(SPLIT_PART(s.responsable_asignado, $1, 2)), '\\s+', ' ', 'g')) LIKE $2
               OR $3 LIKE LOWER(REGEXP_REPLACE(TRIM(SPLIT_PART(s.responsable_asignado, $1, 2)), '\\s+', ' ', 'g')) || '%'
             )
        `,
        [SEPARADOR_TECNICO, nombreBase + '%', nombreBase],
      );
      for (const row of Array.isArray(rows) ? rows : []) {
        const codigo = String(row?.codigo || '').trim();
        if (codigo) aliases.add(codigo);
      }
    } catch {
      // Si el enriquecimiento histórico falla, se conserva el código base sin romper el endpoint.
    }

    return Array.from(aliases);
  }

  // Caches en memoria para resolución dinámica de categorías y SLAs (EFDS-1733)
  private categoriaCachePorId = new Map<number, CatalogoItem>();
  private categoriaCachePorCodigo = new Map<string, CatalogoItem>();
  private paramCacheTiempoPorCodigo = new Map<string, number>();

  private async resolverCategoria(idCategoria: number | null | undefined): Promise<CatalogoItem | null> {
    if (!Number.isInteger(idCategoria as any) || Number(idCategoria) <= 0) return null;
    const idCat = Math.trunc(Number(idCategoria));
    if (this.categoriaCachePorId.has(idCat)) {
      return this.categoriaCachePorId.get(idCat)!;
    }
    try {
      const cat = await this.catalogoRepo.findOne({
        where: { catalogo: 'CATEGORIA_SERVICIO', idCatalogo: idCat },
      });
      if (cat) {
        this.categoriaCachePorId.set(idCat, cat);
        if (cat.codigo) this.categoriaCachePorCodigo.set(cat.codigo.toUpperCase(), cat);
        return cat;
      }
    } catch {}
    return null;
  }

  private async esCategoriaElectrica(idCategoria: number | null | undefined): Promise<boolean> {
    if (!idCategoria) return false;
    const idCat = Math.trunc(Number(idCategoria));
    if (idCat === 48) return true; // Retrocompatibilidad con seeds dev históricos
    const cat = await this.resolverCategoria(idCat);
    if (!cat) return false;
    const cod = String(cat.codigo || '').toUpperCase();
    const nom = String(cat.nombre || '').toLowerCase();
    return cod === 'CS_002' || nom.includes('eléctric');
  }

  private async asegurarSeedTiemposPorCategoria(): Promise<void> {
    try {
      const categoriasReales = await this.catalogoRepo.find({
        where: { catalogo: 'CATEGORIA_SERVICIO', isActivo: true },
        order: { orden: 'ASC', idCatalogo: 'ASC' },
      });
      if (categoriasReales && categoriasReales.length > 0) {
        for (const c of categoriasReales) {
          const cod = this.codigoParamTiempoCat(c.idCatalogo);
          const exists = await this.catalogoRepo.findOne({
            where: { catalogo: PARAMETRO_UMI, codigo: cod },
          });
          if (exists) continue;
          try {
            const seed = this.catalogoRepo.create({
              catalogo: PARAMETRO_UMI,
              codigo: cod,
              nombre: `Tiempo respuesta ${c.nombre} (días naturales 1..3)`,
              descripcion: `Seed automático dinámico para categoría ${c.codigo} (${c.nombre}).`,
              orden: 100 + (c.orden || 1),
              isActivo: true,
              metadata: {
                idCategoria: c.idCatalogo,
                codCategoriaCS: c.codigo,
                nombreCategoriaCS: c.nombre,
                min: 1,
                max: 3,
                default: 3,
                actual: 3,
                unidad: 'DIAS_NATURALES',
                modificadoPor: 'DYNAMIC_SEED_EFDS_1733',
                fechaModificacion: new Date().toISOString(),
              },
            });
            await this.catalogoRepo.save(seed as any);
          } catch {}
        }
        return;
      }
    } catch {}

    const catalogo8: Array<{ id_cat: number; cod_cs: string; nombre: string; orden: number }> = [
      { id_cat: 47, cod_cs: 'CS_001', nombre: 'Cerrajería y Carpintería', orden: 1 },
      { id_cat: 48, cod_cs: 'CS_002', nombre: 'Eléctricas y Electrónicas', orden: 2 },
      { id_cat: 49, cod_cs: 'CS_003', nombre: 'Adecuación de Espacios y Apoyo a Eventos', orden: 3 },
      { id_cat: 50, cod_cs: 'CS_004', nombre: 'Plomería y Fontanería', orden: 4 },
      { id_cat: 51, cod_cs: 'CS_005', nombre: 'Mantenimiento Infraestructura Física y Obras Menores', orden: 5 },
      { id_cat: 52, cod_cs: 'CS_006', nombre: 'Mantenimiento Zonas Exteriores y Jardinería', orden: 6 },
      { id_cat: 53, cod_cs: 'CS_007', nombre: 'Traslados de Mobiliario y Bienes', orden: 7 },
      { id_cat: 54, cod_cs: 'CS_008', nombre: 'Revisión y Mantenimiento Preventivo Equipos Críticos', orden: 8 },
    ];
    for (const c of catalogo8) {
      const cod = this.codigoParamTiempoCat(c.id_cat);
      const exists = await this.catalogoRepo.findOne({
        where: { catalogo: PARAMETRO_UMI, codigo: cod },
      });
      if (exists) continue;
      try {
        const seed = this.catalogoRepo.create({
          catalogo: PARAMETRO_UMI,
          codigo: cod,
          nombre: `Tiempo respuesta ${c.nombre} (días naturales 1..3)`,
          descripcion: 'Seed automático módulo init EFDS-1733-bis RF-INF-004. Modificable desde panel parámetros UMI.',
          orden: 100 + c.orden,
          isActivo: true,
          metadata: this.metadataTiempoDefaults(c.id_cat),
        });
        await this.catalogoRepo.save(seed as any);
      } catch {}
    }
  }

  private usuarioTieneRolUMI(user?: AuthUser | null): boolean {
    if (!user || !Array.isArray(user.roles)) return false;
    const fallbackLegacy = (user.roles || []).map((r) => String(r).toLowerCase())
      .some((r) => ['super_admin', 'admin', 'umi', 'infraestructura', 'coordinador_infraestructura', 'gestor_mantenimiento'].includes(r));
    return fallbackLegacy || userHasPermission(PERMISO_VER_BANDEJA_GENERAL, user);
  }

  async resolverAmbitoTerritorial(user?: AuthUser | null): Promise<AmbitoTerritorialUsuario> {
    const fallback: AmbitoTerritorialUsuario = {
      esCentral: true,
      idDireccionTerritorial: null,
      nombreTerritorial: null,
      codigoTerritorial: null,
      esJefaturaTerritorial: false,
      puedeAsignarEnTerritorial: false,
    };

    if (!user || !user.userId) {
      return fallback;
    }

    const normRole = (s: any) => {
      if (s === null || s === undefined) return '';
      if (typeof s === 'string') return s.trim().toUpperCase();
      if (typeof s === 'object') {
        const cands = [s.code, s.codigo, s.role, s.rol, s.name, s.nombre, s.key];
        for (const c of cands) if (typeof c === 'string') { const n = c.trim().toUpperCase(); if (n) return n; }
      }
      return '';
    };

    const rolesSet = new Set((user.roles || []).map(normRole).filter(Boolean));
    const esJefatura = rolesSet.has('COORDINADOR_ADMINISTRATIVO_DT');

    const ROLES_CENTRALES = [
      'SUPER_ADMIN',
      'ADMIN',
      'GESTOR_MANTENIMIENTO',
      'ADMINISTRADOR_FUNCIONAL',
      'ADMINISTRADOR_FUNCIONAL_INFRA',
      'COORDINADOR_INFRAESTRUCTURA',
      'ANALISTA_ASIGNADOR_UMI',
      'UMI',
      'INFRAESTRUCTURA',
      'CONSULTA_CALIDAD_INFRA',
    ];
    const tieneRolCentral = ROLES_CENTRALES.some((r) => rolesSet.has(r));

    let dtId: number | null = null;
    let dtCodigo: string | null = null;
    let dtNombre: string | null = null;

    try {
      const qJefatura = `
        SELECT jt.id_direccion_territorial AS id, dt.codigo, dt.nombre
          FROM "academic-schedule".jefatura_territorial jt
          JOIN academic_work_plan.direccion_territorial dt ON dt.id = jt.id_direccion_territorial
         WHERE jt.id_user = $1::uuid
         LIMIT 1
      `;
      const resJef = await this.dataSource.query(qJefatura, [user.userId]);
      if (resJef && resJef.length > 0 && resJef[0].id) {
        dtId = Number(resJef[0].id);
        dtCodigo = resJef[0].codigo ? String(resJef[0].codigo) : null;
        dtNombre = resJef[0].nombre ? String(resJef[0].nombre) : null;
      }
    } catch {
      // Fallback
    }

    if (!dtId) {
      try {
        const qPersona = `
          SELECT p.id_seccional, s.cod_seccional, s.nom_seccional,
                 dt.id AS dt_id, dt.codigo AS dt_codigo, dt.nombre AS dt_nombre
            FROM auth."user" u
            JOIN auth.personas p ON p.id_person = u.id_person
            LEFT JOIN auth.seccionales s ON s.id_seccional = p.id_seccional
            LEFT JOIN academic_work_plan.direccion_territorial dt
              ON (dt.id = p.id_seccional OR UPPER(dt.codigo) = UPPER(s.cod_seccional))
           WHERE u.id_user = $1::uuid
           LIMIT 1
        `;
        const resPer = await this.dataSource.query(qPersona, [user.userId]);
        if (resPer && resPer.length > 0) {
          const r = resPer[0];
          if (r.dt_id) {
            dtId = Number(r.dt_id);
            dtCodigo = r.dt_codigo ? String(r.dt_codigo) : (r.cod_seccional ? String(r.cod_seccional) : null);
            dtNombre = r.dt_nombre ? String(r.dt_nombre) : (r.nom_seccional ? String(r.nom_seccional) : null);
          } else if (r.id_seccional) {
            dtId = Number(r.id_seccional);
            dtCodigo = r.cod_seccional ? String(r.cod_seccional) : null;
            dtNombre = r.nom_seccional ? String(r.nom_seccional) : null;
          }
        }
      } catch {
        // Fallback
      }
    }

    const esSedeCentral = dtId === 1 || dtCodigo === 'SC' || dtCodigo === 'SCENT';
    const esCentral = (tieneRolCentral && !esJefatura) || esSedeCentral || !dtId;

    return {
      esCentral,
      idDireccionTerritorial: dtId,
      nombreTerritorial: dtNombre,
      codigoTerritorial: dtCodigo,
      rolPrincipal: Array.from(rolesSet)[0] || undefined,
      esJefaturaTerritorial: esJefatura,
      puedeAsignarEnTerritorial: esJefatura || tieneRolCentral || userHasPermission(PERMISO_ASIGNAR_SOLICITUD, user),
    };
  }

  private readonly loggerFindAll = new Logger('MantenimientoFindAll');
  async findAll(
    estado?: string,
    prioridad?: string,
    incluirTI: boolean = false,
    idCategoria?: number,
    user?: AuthUser | null,
    filtrosTerritoriales?: { idDireccionTerritorial?: number; idCetap?: number },
  ): Promise<SolicitudMantenimiento[]> {
    this.loggerFindAll.log(`==== INICIO findAll ====`);
    this.loggerFindAll.log(`  incluirTI=${String(incluirTI)}, estado=${String(estado || 'undef')}, idCategoria=${String(idCategoria || 'undef')}`);
    this.loggerFindAll.log(`  user.userId=${String(user?.userId || 'UNDEF')}, user.email=${String(user?.email || '')}`);
    this.loggerFindAll.log(`  user.roles RAW=${JSON.stringify(user?.roles || [])}`);
    this.loggerFindAll.log(`  user.permissions size=${String((user?.permissions as Set<string> | undefined)?.size || 0)}`);

    const query = this.mantenimientoRepo.createQueryBuilder('solicitud')
      .leftJoinAndSelect('solicitud.sede', 'sede')
      .leftJoinAndSelect('solicitud.espacio', 'espacio')
      .leftJoinAndSelect('espacio.bloque', 'bloque')
      .leftJoinAndSelect('solicitud.evidencias', 'evidencias')
      .leftJoinAndSelect('solicitud.ejecucionTerritorial', 'ejecucionTerritorial');

    if (estado) {
      query.andWhere('solicitud.estado = :estado', { estado });
    }
    if (prioridad) {
      query.andWhere('solicitud.prioridad = :prioridad', { prioridad });
    }
    if (Number.isInteger(idCategoria) && (idCategoria as number) > 0) {
      query.andWhere('solicitud.idCategoria = :idCategoria', { idCategoria });
    }

    const normRole = (s: any) => {
      if (s === null || s === undefined) return '';
      if (typeof s === 'string') return s.trim().toUpperCase();
      if (typeof s === 'object') {
        const cands = [s.code, s.codigo, s.role, s.rol, s.name, s.nombre, s.key];
        for (const c of cands) if (typeof c === 'string') { const n = c.trim().toUpperCase(); if (n) return n; }
      }
      return '';
    };
    const userRolesNorm = new Set((user?.roles || []).map(normRole).filter(Boolean));
    this.loggerFindAll.log(`  userRolesNorm=${JSON.stringify([...userRolesNorm])}`);

    const ambito = await this.resolverAmbitoTerritorial(user);
    this.loggerFindAll.log(`  ambitoTerritorial=${JSON.stringify(ambito)}`);

    const esSUPER_ADMIN = userRolesNorm.has('SUPER_ADMIN');
    const esRolTerritorial = userRolesNorm.has('COORDINADOR_ADMINISTRATIVO_DT');
    const bypassBandejaGeneralPorRol =
      esSUPER_ADMIN ||
      userRolesNorm.has('ADMIN') ||
      userRolesNorm.has('GESTOR_MANTENIMIENTO') ||
      userRolesNorm.has('ADMINISTRADOR_FUNCIONAL') ||
      userRolesNorm.has('ADMINISTRADOR_FUNCIONAL_INFRA') ||
      userRolesNorm.has('COORDINADOR_INFRAESTRUCTURA') ||
      userRolesNorm.has('UMI') ||
      userRolesNorm.has('INFRAESTRUCTURA') ||
      userRolesNorm.has('ANALISTA_ASIGNADOR_UMI') ||
      esRolTerritorial;
    const bypassRemitidasTIPorRol =
      esSUPER_ADMIN ||
      userRolesNorm.has('ADMIN') ||
      userRolesNorm.has('GESTOR_MANTENIMIENTO') ||
      userRolesNorm.has('ADMINISTRADOR_FUNCIONAL') ||
      userRolesNorm.has('ADMINISTRADOR_FUNCIONAL_INFRA') ||
      userRolesNorm.has('COORDINADOR_INFRAESTRUCTURA') ||
      userRolesNorm.has('UMI') ||
      userRolesNorm.has('INFRAESTRUCTURA') ||
      userRolesNorm.has('ANALISTA_ASIGNADOR_UMI') ||
      userRolesNorm.has('CONSULTA_CALIDAD_INFRA') ||
      userRolesNorm.has('JEFATURA_TERRITORIAL') ||
      esRolTerritorial;
    this.loggerFindAll.log(`  bypassBandejaGeneralPorRol=${String(bypassBandejaGeneralPorRol)}, bypassRemitidasTIPorRol=${String(bypassRemitidasTIPorRol)}`);

    const puedeVerTodo =
      bypassBandejaGeneralPorRol ||
      userHasPermission(PERMISO_VER_BANDEJA_GENERAL, user) ||
      userHasPermission('infraestructura.solicitud.read_all', user) ||
      userHasPermission('infraestructura.reportes.gestion', user) ||
      userHasPermission('infraestructura.reportes.consolidados', user);
    const puedeVerIncluidoTI =
      bypassRemitidasTIPorRol ||
      userHasPermission(PERMISO_VER_INCLUIDO_TI, user) ||
      userHasPermission('infraestructura.solicitud.read_ti', user) ||
      userHasPermission('infraestructura.solicitud.ti_tracing_full', user) ||
      userHasPermission('infraestructura.solicitud.read_all', user);
    this.loggerFindAll.log(`  puedeVerTodo=${String(puedeVerTodo)}, puedeVerIncluidoTI=${String(puedeVerIncluidoTI)}`);

    if (incluirTI === true) {
      if (puedeVerIncluidoTI) {
        query.andWhere('solicitud.areaResponsableActual = :areaTI', { areaTI: 'TI' });
        this.loggerFindAll.log(`  APLICADO FILTRO: areaResponsableActual = TI`);
      } else {
        query.andWhere('FALSE');
        this.loggerFindAll.log(`  APLICADO FALSE (sin permiso para ver TI)`);
      }
    } else {
      query.andWhere("solicitud.areaResponsableActual IN (:...areasUMI)", { areasUMI: ['UMI', 'PENDIENTE'] });
      this.loggerFindAll.log(`  APLICADO FILTRO: areaResponsableActual IN (UMI, PENDIENTE)`);
    }

    // Segregacion Territorial (RF-INF-013 / RF-INF-005):
    if (!ambito.esCentral && ambito.idDireccionTerritorial) {
      query.andWhere('solicitud.idDireccionTerritorial = :dtUsuario', {
        dtUsuario: ambito.idDireccionTerritorial,
      });
      this.loggerFindAll.log(`  SEGREGACION TERRITORIAL APLICADA: dtUsuario=${ambito.idDireccionTerritorial} (${ambito.nombreTerritorial})`);
    } else if (ambito.esCentral) {
      if (filtrosTerritoriales?.idDireccionTerritorial) {
        query.andWhere('solicitud.idDireccionTerritorial = :dtFiltro', {
          dtFiltro: Number(filtrosTerritoriales.idDireccionTerritorial),
        });
        this.loggerFindAll.log(`  FILTRO CENTRAL DT APLICADO: idDt=${filtrosTerritoriales.idDireccionTerritorial}`);
      }
      if (filtrosTerritoriales?.idCetap) {
        query.andWhere('solicitud.idCetap = :cetapFiltro', {
          cetapFiltro: Number(filtrosTerritoriales.idCetap),
        });
        this.loggerFindAll.log(`  FILTRO CENTRAL CETAP APLICADO: idCetap=${filtrosTerritoriales.idCetap}`);
      }
    }

    if (!puedeVerTodo) {
      if (!user?.userId) {
        query.andWhere('FALSE');
        this.loggerFindAll.log(`  APLICADO FALSE (sin puedeVerTodo ni userId)`);
      } else {
        const needlesRaw: string[] = [];
        const emailLower = String(user.email || '').trim().toLowerCase();
        if (emailLower) needlesRaw.push(emailLower);
        if (user.userId) needlesRaw.push(String(user.userId).trim().toLowerCase());
        const usernameRaw = typeof (user as any).username === 'string' ? String((user as any).username).trim().toLowerCase() : '';
        if (usernameRaw) needlesRaw.push(usernameRaw);
        const nameRaw = typeof (user as any).name === 'string' ? String((user as any).name).trim().toLowerCase() : '';
        if (nameRaw) needlesRaw.push(nameRaw);
        const codTec = typeof (user as any).codigoTecnico === 'string' ? String((user as any).codigoTecnico).trim().toUpperCase() : '';
        if (codTec) needlesRaw.push(codTec);

        if (emailLower || user.userId) {
          try {
            const qCat = this.catalogoRepo.createQueryBuilder('c')
              .select(['c.codigo', 'c.nombre'])
              .where("c.catalogo = 'TECNICO_MANTENIMIENTO'")
              .andWhere('c.isActivo = :act', { act: true });
            const orsCat: string[] = [];
            const parsCat: any = {};
            if (emailLower) {
              parsCat.e = emailLower;
              orsCat.push("LOWER(c.metadata->>'email') = :e");
              orsCat.push("c.metadata->'correos' @> to_jsonb(CAST(ARRAY[:e] AS text[]))::jsonb");
              orsCat.push("LOWER(c.metadata->>'correo') = :e");
            }
            if (user.userId) {
              parsCat.uid = String(user.userId);
              orsCat.push("c.metadata->>'usuarioIdAutorizado' = :uid");
              orsCat.push("c.metadata->'usuarioIdsAutorizados' @> to_jsonb(CAST(ARRAY[:uid] AS text[]))::jsonb");
            }
            if (orsCat.length) qCat.andWhere(`(${orsCat.join(' OR ')})`, parsCat);
            const tecnicosVinc = await qCat.getMany();
            for (const t of tecnicosVinc) {
              if (t?.codigo) needlesRaw.push(String(t.codigo).trim().toUpperCase());
              if (t?.nombre) needlesRaw.push(String(t.nombre).trim().toLowerCase());
            }
            this.loggerFindAll.log(`  CATALOGO tecnicos vinculados al usuario encontrados: ${tecnicosVinc.length}`);
          } catch (errCat: any) {
            this.loggerFindAll.warn(`  Fallo busqueda catalogo tecnicos: ${errCat?.message || String(errCat)}`);
          }
        }

        let esTecnicoUMIPorAuth = false;
        let roleCodTecnicoAuth: string | null = null;
        const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
        const uidEsUuidValido = UUID_RE.test(String(user.userId || ''));
        if (uidEsUuidValido) {
          try {
            const ds: any = (this as any).dataSource || (this as any).mantenimientoRepo?.manager?.connection;
            if (ds && typeof ds.query === 'function') {
              const sqlAuth = `
                SELECT MAX(CASE WHEN r.code='TECNICO_ELECTRICO_ESPECIALIZADO' THEN 'P3'
                                WHEN r.code='TECNICO_UMI_MULTIPROPOSITO' THEN 'P4'
                                ELSE NULL END) AS "roleCod",
                       MAX(p.nom_largo) AS "nomLargo"
                  FROM auth."user" u
                  JOIN auth.personas p ON p.id_person = u.id_person
                  JOIN auth.user_roles ur ON ur.id_user = u.id_user
                  JOIN auth.role r ON r.id = ur.id_rol
                 WHERE u.id_user = $1::uuid
                   AND r.code IN ('TECNICO_ELECTRICO_ESPECIALIZADO','TECNICO_UMI_MULTIPROPOSITO')
                 GROUP BY u.id_user
                 LIMIT 1;
              `;
              const rows = await ds.query(sqlAuth, [user.userId]);
              if (rows && rows.length === 1 && rows[0].roleCod) {
                esTecnicoUMIPorAuth = true;
                roleCodTecnicoAuth = String(rows[0].roleCod);
                if (rows[0].nomLargo) {
                  needlesRaw.push(String(rows[0].nomLargo).trim().toLowerCase());
                }
                this.loggerFindAll.log(`  AUTH cross-schema: usuario ES TÉCNICO UMI rol=${roleCodTecnicoAuth}`);
              } else {
                this.loggerFindAll.log(`  AUTH cross-schema: usuario NO TIENE roles P3/P4`);
              }
            }
          } catch (errAuth: any) {
            this.loggerFindAll.warn(`  Fallo busqueda auth cross-schema P3/P4: ${errAuth?.message || String(errAuth)}`);
          }
        }

        const params: any = {};
        if (uidEsUuidValido) params.usuarioId = user.userId;
        let pIdx = 0;
        const likeParts: string[] = [];
        for (const n of needlesRaw) {
          if (!n || n.length < 3) continue;
          const k = `needle_${pIdx}`;
          params[k] = `%${n}%`;
          likeParts.push(`LOWER(solicitud.responsableAsignado) LIKE :${k}`);
          pIdx++;
        }
        const partesOr: string[] = [];
        if (uidEsUuidValido) partesOr.push(`solicitud.usuarioSolicitanteId = :usuarioId`);
        if (esTecnicoUMIPorAuth && uidEsUuidValido) {
          partesOr.push(`solicitud.idTecnicoAsignado = :usuarioId`);
        }
        if (likeParts.length > 0) partesOr.push(`(${likeParts.join(' OR ')})`);
        const orClause = partesOr.length > 0
          ? `(${partesOr.join(' OR ')})`
          : `FALSE`;
        query.andWhere(orClause, params);
        this.loggerFindAll.log(`  APLICADO FILTRO TECNICO/SOLICITANTE OR: uidValido=${String(uidEsUuidValido)}; esTecnicoAuth=${String(esTecnicoUMIPorAuth)} rol=${roleCodTecnicoAuth || 'n/a'}; needles=${JSON.stringify(needlesRaw)}; cond=${orClause}`);
      }
    }

    const sqlPreview = query.getSql();
    this.loggerFindAll.log(`  SQL PREVIEW (primeros 600 chars): ${sqlPreview.slice(0, 600)}`);

    try {
      const rows = await query.orderBy('solicitud.fechaRadicacion', 'DESC').getMany();
      this.loggerFindAll.log(`==== FIN findAll: ${rows.length} filas ====`);
      return this.enriquecerSolicitudesConTerritoriales(rows);
    } catch (err: any) {
      this.loggerFindAll.error(`==== ERROR findAll: ${err?.message || String(err)} ====`);
      throw err;
    }
  }

  async enriquecerSolicitudesConTerritoriales(solicitudes: SolicitudMantenimiento[]): Promise<any[]> {
    if (!solicitudes || solicitudes.length === 0) return [];

    const dtIds = Array.from(new Set(solicitudes.map((s) => s.idDireccionTerritorial).filter(Boolean)));
    const cetapIds = Array.from(new Set(solicitudes.map((s) => s.idCetap).filter(Boolean)));

    const dtMap = new Map<number, string>();
    const cetapMap = new Map<number, string>();

    if (dtIds.length > 0) {
      try {
        const dtRows = await this.dataSource.query(
          `SELECT id, nombre FROM academic_work_plan.direccion_territorial WHERE id = ANY($1)`,
          [dtIds],
        );
        for (const row of dtRows || []) {
          dtMap.set(Number(row.id), row.nombre);
        }
      } catch {
        // Fallback silencioso
      }
    }

    if (cetapIds.length > 0) {
      try {
        const cRows = await this.dataSource.query(
          `SELECT id, nombre FROM academic_work_plan.cetap WHERE id = ANY($1)`,
          [cetapIds],
        );
        for (const row of cRows || []) {
          cetapMap.set(Number(row.id), row.nombre);
        }
      } catch {
        // Fallback silencioso
      }
    }

    return solicitudes.map((s) => {
      const dtNom = s.idDireccionTerritorial ? dtMap.get(Number(s.idDireccionTerritorial)) || null : null;
      const cetapNom = s.idCetap ? cetapMap.get(Number(s.idCetap)) || null : null;
      const display = s.sede?.nombre
        ? s.sede.nombre
        : (cetapNom
            ? `CETAP ${cetapNom}${dtNom ? ` (${dtNom})` : ''}`
            : (dtNom ? `Territorial ${dtNom}` : (s.espacio?.bloque?.nombre || null)));

      return {
        ...s,
        direccionTerritorialNombre: dtNom,
        cetapNombre: cetapNom,
        nombreUbicacionDisplay: display,
      };
    });
  }

  async findByUsuario(usuarioId: string | undefined): Promise<SolicitudMantenimiento[]> {
    if (!usuarioId) {
      return [];
    }
    const rows = await this.mantenimientoRepo.createQueryBuilder('solicitud')
      .leftJoinAndSelect('solicitud.sede', 'sede')
      .leftJoinAndSelect('solicitud.espacio', 'espacio')
      .leftJoinAndSelect('espacio.bloque', 'bloque')
      .leftJoinAndSelect('solicitud.evidencias', 'evidencias')
      .where('solicitud.usuarioSolicitanteId = :usuarioId', { usuarioId })
      .orderBy('solicitud.fechaRadicacion', 'DESC')
      .getMany();
    return this.enriquecerSolicitudesConTerritoriales(rows);
  }

  async findById(id: string): Promise<any> {
    const solicitud = await this.mantenimientoRepo.findOne({
      where: { idSolicitud: id },
      relations: ['sede', 'espacio', 'espacio.bloque', 'evidencias', 'ejecucionTerritorial'],
    });
    if (!solicitud) {
      throw new NotFoundException(`Solicitud de mantenimiento ${id} no encontrada`);
    }
    const [enriquecida] = await this.enriquecerSolicitudesConTerritoriales([solicitud]);
    return enriquecida || solicitud;
  }

  private verificarYRegistrarRateLimitPublico(
    mapa: Map<string, number[]>,
    clave: string,
    maximo: number,
    mensajeError: string,
  ): number | null {
    const key = clave.trim().toLowerCase();
    if (!key) return null;
    const ahora = Date.now();
    const limiteTiempo = ahora - MantenimientoService.PUBLIC_RATE_WINDOW_MS;
    const historial = (mapa.get(key) || []).filter((ts) => ts > limiteTiempo);
    if (historial.length >= maximo) {
      mapa.set(key, historial);
      throw new HttpException(mensajeError, HttpStatus.TOO_MANY_REQUESTS);
    }
    historial.push(ahora);
    mapa.set(key, historial);

    // Limpieza preventiva si el mapa crece demasiado
    if (mapa.size > 2000) {
      for (const [k, vals] of mapa.entries()) {
        const vigentes = vals.filter((ts) => ts > limiteTiempo);
        if (vigentes.length === 0) mapa.delete(k);
        else mapa.set(k, vigentes);
      }
    }
    return ahora;
  }

  private revertirIntentoRateLimitPublico(
    mapa: Map<string, number[]>,
    clave: string | undefined,
    timestamp: number | null,
  ): void {
    if (!clave || timestamp === null) return;
    const key = clave.trim().toLowerCase();
    const historial = mapa.get(key);
    if (!historial || historial.length === 0) return;
    const idx = historial.lastIndexOf(timestamp);
    if (idx !== -1) {
      historial.splice(idx, 1);
      if (historial.length === 0) mapa.delete(key);
      else mapa.set(key, historial);
    }
  }

  private async resolverDtSedeCentralId(): Promise<number | null> {
    try {
      if (!this.dataSource || typeof this.dataSource.query !== 'function') {
        return null;
      }
      const rows = await this.dataSource.query(
        `SELECT id
           FROM academic_work_plan.direccion_territorial
          WHERE UPPER(TRIM(COALESCE(codigo, ''))) IN ('SC', 'SCENT', 'SEDE-CENTRAL', 'CENTRAL')
             OR LOWER(COALESCE(nombre, '')) LIKE '%sede central%'
          ORDER BY CASE
            WHEN UPPER(TRIM(COALESCE(codigo, ''))) IN ('SC', 'SCENT', 'SEDE-CENTRAL', 'CENTRAL') THEN 0
            ELSE 1
          END, id ASC
          LIMIT 1`,
      );
      if (Array.isArray(rows) && rows.length > 0 && rows[0]?.id != null) {
        const parsed = Number(rows[0].id);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      }
    } catch (err: any) {
      Logger.warn(
        `[resolverDtSedeCentralId] No se pudo consultar academic_work_plan.direccion_territorial: ${err?.message || err}. Se usará NULL para Nivel Central.`,
        'MantenimientoService.create',
      );
    }
    return null;
  }

  private async generarSiguienteConsecutivo(anioActual: number): Promise<string> {
    let maxSeq = 0;
    try {
      if (this.dataSource && typeof this.dataSource.query === 'function') {
        const regexAnio = `^MNT-${anioActual}-[0-9]+$`;
        const rows = await this.dataSource.query(
          `SELECT COALESCE(MAX(CAST(SUBSTRING(consecutivo FROM '[0-9]+$') AS INTEGER)), 0) AS max_seq
             FROM "infrastructure-management".solicitud_mantenimiento
            WHERE consecutivo ~ $1`,
          [regexAnio],
        );
        const val = Array.isArray(rows) && rows.length > 0 ? Number(rows[0]?.max_seq ?? 0) : 0;
        if (Number.isFinite(val) && val > 0) {
          maxSeq = val;
        }
      }
    } catch {
      // Fallback al conteo del año si el query nativo falla o está mockeado en pruebas
    }

    if (maxSeq === 0 && typeof this.mantenimientoRepo?.count === 'function') {
      const inicioAnio = new Date(anioActual, 0, 1);
      const finAnio = new Date(anioActual, 11, 31, 23, 59, 59, 999);
      const countAnio = await this.mantenimientoRepo.count({
        where: {
          fechaRadicacion: Between(inicioAnio, finAnio),
        },
      });
      if (Number.isFinite(countAnio) && countAnio > 0) {
        maxSeq = countAnio;
      }
    }

    return `MNT-${anioActual}-${String(maxSeq + 1).padStart(4, '0')}`;
  }

  async createPublico(
    dto: CreateMantenimientoPublicoDto,
    ipOrigen?: string,
  ): Promise<SolicitudMantenimiento> {
    if (dto.website && String(dto.website).trim().length > 0) {
      throw new BadRequestException('Solicitud rechazada por validación anti-spam.');
    }

    const solicitanteNombre = String(dto.solicitanteNombre || '').trim().replace(/\s+/g, ' ');
    const solicitanteEmail = String(dto.solicitanteEmail || '').trim().toLowerCase();

    if (solicitanteNombre.length < 5) {
      throw new BadRequestException('El nombre completo del solicitante debe tener mínimo 5 caracteres.');
    }
    if (!MantenimientoService.PUBLIC_EMAIL_ESAP_RE.test(solicitanteEmail)) {
      throw new BadRequestException(
        'Debe ingresar un correo institucional ESAP válido (@esap.edu.co).',
      );
    }

    if (Array.isArray(dto.uploadedEvidenciaIds) && dto.uploadedEvidenciaIds.length > 5) {
      throw new BadRequestException(
        'Para radicaciones públicas se permite un máximo de 5 archivos de evidencia.',
      );
    }

    let tsRateIp: number | null = null;
    let tsRateEmail: number | null = null;
    if (ipOrigen) {
      tsRateIp = this.verificarYRegistrarRateLimitPublico(
        this.publicRateLimitByIp,
        ipOrigen,
        MantenimientoService.PUBLIC_RATE_MAX_IP,
        'Has superado el límite temporal de radicaciones desde esta conexión. Intenta nuevamente más tarde.',
      );
    }
    try {
      tsRateEmail = this.verificarYRegistrarRateLimitPublico(
        this.publicRateLimitByEmail,
        solicitanteEmail,
        MantenimientoService.PUBLIC_RATE_MAX_EMAIL,
        'Este correo ha superado el límite temporal de radicaciones en la última hora. Intenta nuevamente más tarde.',
      );
    } catch (errRateEmail) {
      this.revertirIntentoRateLimitPublico(this.publicRateLimitByIp, ipOrigen, tsRateIp);
      throw errRateEmail;
    }

    // Enlace transparente opcional: si el correo corresponde a un usuario registrado en auth."user",
    // se asocia su id_user para que pueda consultar la solicitud en "Mis Solicitudes" al iniciar sesión.
    let usuarioEnlazado: AuthUser | undefined;
    try {
      const userRows = await this.dataSource.query(
        `SELECT u.id_user AS "userId",
                u.email AS "email",
                u.username AS "username",
                p.nom_largo AS "nomLargo"
           FROM auth."user" u
           LEFT JOIN auth.personas p ON p.id_person = u.id_person
          WHERE LOWER(u.email) = $1
          LIMIT 1`,
        [solicitanteEmail],
      );
      if (Array.isArray(userRows) && userRows.length > 0 && userRows[0]?.userId) {
        usuarioEnlazado = {
          userId: String(userRows[0].userId),
          email: String(userRows[0].email || solicitanteEmail),
          username: userRows[0].username ? String(userRows[0].username) : undefined,
          name: userRows[0].nomLargo ? String(userRows[0].nomLargo) : solicitanteNombre,
          roles: [],
        };
      }
    } catch (errLookup: any) {
      Logger.warn(
        `[createPublico] No se pudo consultar auth.user para enlace transparente (${solicitanteEmail}): ${errLookup?.message || errLookup}`,
        'MantenimientoService.createPublico',
      );
    }

    try {
      return await this.crearSolicitudInterna(dto, {
        user: usuarioEnlazado,
        origenRadicacion: 'PORTAL_PUBLICO',
        ipOrigen: ipOrigen || null,
        solicitanteNombrePublico: solicitanteNombre,
        solicitanteEmailPublico: solicitanteEmail,
      });
    } catch (errCreate) {
      // No descontar cuota de rate limit ante errores de validación o fallos transitorios del servidor
      this.revertirIntentoRateLimitPublico(this.publicRateLimitByEmail, solicitanteEmail, tsRateEmail);
      this.revertirIntentoRateLimitPublico(this.publicRateLimitByIp, ipOrigen, tsRateIp);
      throw errCreate;
    }
  }

  async create(dto: CreateMantenimientoDto, user: AuthUser): Promise<SolicitudMantenimiento> {
    if (!user || !user.userId) {
      throw new ForbiddenException('Usuario autenticado requerido para radicar solicitud');
    }

    return this.crearSolicitudInterna(dto, {
      user,
      origenRadicacion: 'INTERNO',
      ipOrigen: null,
    });
  }

  private async crearSolicitudInterna(
    dto: CreateMantenimientoDto,
    contexto: {
      user?: AuthUser;
      origenRadicacion: 'INTERNO' | 'PORTAL_PUBLICO';
      ipOrigen?: string | null;
      solicitanteNombrePublico?: string;
      solicitanteEmailPublico?: string;
    },
  ): Promise<SolicitudMantenimiento> {
    const user = contexto.user;
    const esPublico = contexto.origenRadicacion === 'PORTAL_PUBLICO';

    let sede: any = null;
    let resolvedDtId: number | null = dto.idDireccionTerritorial ? Number(dto.idDireccionTerritorial) : null;

    const esCentral = !!dto.idSede;
    const esTerritorial = !!dto.idDireccionTerritorial || !!dto.idCetap;

    if (!esCentral && !esTerritorial) {
      throw new BadRequestException(
        'Debe especificar la ubicación de la solicitud: seleccione una Sede de Nivel Central o una Dirección Territorial / CETAP.',
      );
    }

    if (esCentral && dto.idCetap) {
      throw new BadRequestException(
        'Conflicto de ámbito: una solicitud no puede enviar simultáneamente una Sede de Nivel Central y un CETAP municipal.',
      );
    }

    if (esCentral) {
      sede = await this.sedeRepo.findOne({
        where: { idSede: dto.idSede },
      });
      if (!sede) {
        throw new BadRequestException(`Sede ${dto.idSede} no existe o no está registrada`);
      }
      if (!sede.isActivo) {
        throw new BadRequestException(`La sede ${sede.nombre} está inactiva y no permite radicación`);
      }
      if (!resolvedDtId && (sede.codigo?.startsWith('SEDE-') || sede.tipo === 'SEDE_CENTRAL' || sede.tipo === 'SEDE_ALTERNA')) {
        resolvedDtId = await this.resolverDtSedeCentralId();
      }
    } else {
      // Flujo Territorial
      if (dto.idCetap) {
        const cetapRows = await this.dataSource.query(
          `SELECT id, nombre, id_direccion_territorial, activo FROM academic_work_plan.cetap WHERE id = $1 LIMIT 1`,
          [dto.idCetap],
        );
        if (!cetapRows || cetapRows.length === 0) {
          throw new BadRequestException(`El CETAP con ID ${dto.idCetap} no existe.`);
        }
        if (!cetapRows[0].activo) {
          throw new BadRequestException(`El CETAP ${cetapRows[0].nombre} está inactivo.`);
        }
        if (!resolvedDtId) {
          resolvedDtId = Number(cetapRows[0].id_direccion_territorial);
        }
      }
      if (dto.idDireccionTerritorial) {
        const dtRows = await this.dataSource.query(
          `SELECT id, nombre, activo FROM academic_work_plan.direccion_territorial WHERE id = $1 LIMIT 1`,
          [dto.idDireccionTerritorial],
        );
        if (!dtRows || dtRows.length === 0) {
          throw new BadRequestException(`La Dirección Territorial con ID ${dto.idDireccionTerritorial} no existe.`);
        }
        if (!dtRows[0].activo) {
          throw new BadRequestException(`La Dirección Territorial ${dtRows[0].nombre} está inactiva.`);
        }
        resolvedDtId = Number(dto.idDireccionTerritorial);
      }
    }

    const areaResp: 'UMI' | 'TI' = dto.tipoAtencion === 'TECNOLOGICA' ? 'TI' : 'UMI';

    if (dto.tipoAtencion === 'TECNOLOGICA' && areaResp !== 'TI') {
      throw new BadRequestException(
        'Clasificación TECNOLÓGICA NO puede quedar radicada como responsabilidad de UMI. Area debe ser TI.',
      );
    }

    // EFDS-2436 / RF-INF-011: Validación de mantenimiento preventivo y ventana máxima de 15 días a futuro
    const esPreventivo = String(dto.tipoMantenimiento || '').toUpperCase() === 'PREVENTIVO';
    let fechaProgramadaResuelta: string | null = null;
    if (esPreventivo) {
      if (!dto.fechaProgramada || !String(dto.fechaProgramada).trim()) {
        throw new BadRequestException(
          'Para solicitudes de mantenimiento preventivo, la fecha programada de atención es obligatoria (máximo 15 días hacia el futuro).',
        );
      }
      const rawFecha = String(dto.fechaProgramada).trim();
      const datePart = rawFecha.split('T')[0];
      const parts = datePart.split('-');
      if (parts.length !== 3) {
        throw new BadRequestException('La fecha programada debe tener un formato válido (YYYY-MM-DD).');
      }
      const [year, month, day] = parts.map(Number);
      const fechaProg = new Date(year, month - 1, day, 12, 0, 0);
      if (isNaN(fechaProg.getTime())) {
        throw new BadRequestException('La fecha programada proporcionada no es una fecha válida.');
      }

      const hoyInicio = new Date();
      hoyInicio.setHours(0, 0, 0, 0);

      const maxFuturo15Dias = new Date(hoyInicio);
      maxFuturo15Dias.setDate(maxFuturo15Dias.getDate() + 15);
      maxFuturo15Dias.setHours(23, 59, 59, 999);

      const progDateOnly = new Date(year, month - 1, day, 0, 0, 0);

      if (progDateOnly < hoyInicio) {
        throw new BadRequestException(
          'La fecha programada de mantenimiento preventivo no puede ser anterior a la fecha actual.',
        );
      }
      if (progDateOnly > maxFuturo15Dias) {
        throw new BadRequestException(
          'La fecha programada de mantenimiento preventivo no puede superar el límite máximo de 15 días calendario a futuro.',
        );
      }
      fechaProgramadaResuelta = datePart;

      // Si no se especificó categoría y es preventivo, asociar por defecto a CS_008 (Revisión y Mantenimiento Preventivo Equipos Críticos)
      if (!dto.idCategoria) {
        dto.idCategoria = 54;
      }
    }

    if (dto.tipoAtencion !== 'TECNOLOGICA' && !Number.isInteger(Number(dto.idCategoria))) {
      throw new BadRequestException(
        'La categoría de servicio es obligatoria para radicar solicitudes de atención física.',
      );
    }

    const anioActual = new Date().getFullYear();
    const consecutivo = await this.generarSiguienteConsecutivo(anioActual);

    const ahora = new Date();

    // Obtener nombre completo del solicitante:
    // - En canal público: se respeta el nombre y correo institucional ingresados en el formulario.
    // - En canal interno: se consulta auth.personas como fuente de verdad.
    let solicitanteNombreResuelto: string =
      (esPublico && contexto.solicitanteNombrePublico) ||
      user?.name ||
      user?.username ||
      dto.nombreAreaSolicitante ||
      'Solicitante';
    if (!esPublico && user?.userId) {
      try {
        const personaRows = await this.dataSource.query(
          `SELECT p.nom_largo AS "nomLargo"
             FROM auth."user" u
             JOIN auth.personas p ON p.id_person = u.id_person
            WHERE u.id_user = $1
            LIMIT 1`,
          [user.userId],
        );
        if (Array.isArray(personaRows) && personaRows.length > 0 && personaRows[0]?.nomLargo) {
          solicitanteNombreResuelto = String(personaRows[0].nomLargo);
        }
      } catch (errPersona: any) {
        Logger.warn(
          `No se pudo resolver nombre de solicitante desde auth.personas (userId=${user.userId}): ${errPersona?.message || errPersona}. Usando fallback.`,
          'MantenimientoService.create',
        );
      }
    }

    const solicitanteEmailResuelto =
      (esPublico && contexto.solicitanteEmailPublico) ||
      user?.email ||
      (user?.username ? `${user.username}@esap.edu.co` : 'solicitante@esap.edu.co');

    const remisionesIniciales: Record<string, any>[] = [];
    if (dto.tipoAtencion === 'TECNOLOGICA') {
      remisionesIniciales.push(
        nuevoItemRemision({
          usuarioId: userIdUuidOrNull(user?.userId) ?? undefined,
          usuarioEmail: solicitanteEmailResuelto,
          usuarioNombre: solicitanteNombreResuelto,
          origenArea: esPublico ? 'PORTAL_PUBLICO' : 'FORMULARIO',
          destinoArea: 'TI',
          motivo: esPublico
            ? 'Clasificación TECNOLÓGICA seleccionada por el solicitante en el formulario público de radicación'
            : 'Clasificación TECNOLÓGICA seleccionada por el solicitante en el formulario de radicación (EFDS-1731)',
          canalRemision: 'CORREO_ELECTRONICO_OTIC',
          destinatarioEmail: this.CORREO_OTIC_DESTINO,
          eventoNotificacion: 'UMI OTIC SOLICITUD RADICADA',
          estadoRemision: 'PENDIENTE_CONFIRMACION_TI',
        }),
      );
    }

    const solicitudData: Partial<SolicitudMantenimiento> = {
      idSede: dto.idSede ?? null,
      idDireccionTerritorial: resolvedDtId,
      idCetap: dto.idCetap ? Number(dto.idCetap) : null,
      ubicacionAdicionalTexto: dto.ubicacionAdicionalTexto ?? null,
      idEspacio: dto.idEspacio,
      idAreaSolicitante: dto.idAreaSolicitante,
      nombreAreaSolicitante: dto.nombreAreaSolicitante,
      piso: dto.piso,
      salon: dto.salon,
      ubicacionDetalle: dto.ubicacionDetalle,
      tipoMantenimiento: dto.tipoMantenimiento,
      fechaProgramada: fechaProgramadaResuelta as any,
      tipoAtencion: dto.tipoAtencion,
      areaResponsableActual: areaResp,
      remisiones: remisionesIniciales,
      prioridad: dto.prioridad ?? 'MEDIA',
      idCategoria: dto.idCategoria,
      idSubcategoria: dto.idSubcategoria,
      descripcion: dto.descripcion,
      consecutivo: consecutivo,
      estado: 'RECIBIDA',
      fechaRadicacion: ahora,
      fechaLimiteAtencion: this.aplicarFechaLimite(ahora, dto.idCategoria ?? null),
      asignaciones: [],
      usuarioSolicitanteId: userIdUuidOrNull(user?.userId) ?? undefined,
      usuarioSolicitanteEmail: user?.email || (esPublico ? solicitanteEmailResuelto : undefined),
      solicitanteNombre: solicitanteNombreResuelto,
      solicitanteEmail: solicitanteEmailResuelto,
      origenRadicacion: contexto.origenRadicacion,
      ipOrigenRadicacion: contexto.ipOrigen ?? null,
      evidenciaInicialUrl: dto.evidenciaInicialUrl,
      clasificacionMantenimiento: 'MENOR',
      requiereContratacion: false,
      esBienAsignadoFuncionario: dto.esBienAsignadoFuncionario ?? false,
      nombreFuncionarioBienAsignado: dto.nombreFuncionarioBienAsignado ?? null,
      placaInventarioBien: dto.placaInventarioBien ?? null,
      soporteBienAsignadoUrl: dto.soporteBienAsignadoUrl ?? null,
      requiereVoBo: await this.evaluarSiRequiereVoBo({
        idCategoria: dto.idCategoria,
        clasificacionMantenimiento: 'MENOR',
        requiereContratacion: false,
      }),
      alerta70Emitida: false,
      fechaAlerta70: null,
      // EFDS-2437 / RF-INF-012 / RF-INF-014: Prioridad Urgente / Emergencia activa automáticamente alarma crítica
      esEmergenciaCritica: Boolean(
        dto.esEmergenciaCritica ||
        ['EMERGENCIA', 'URGENTE'].includes(String(dto.prioridad || '').toUpperCase()),
      ),
      emergenciaConfirmada: false,
      emergenciaConfirmadaPor: null,
      fechaConfirmacionEmergencia: null,
      notasConfirmacionEmergencia: null,
    };

    const saved = await this.mantenimientoRepo.save(solicitudData as any);

    if (dto.uploadedEvidenciaIds && dto.uploadedEvidenciaIds.length > 0) {
      const pendientes = await this.evidenciaRepo.findBy({
        idEvidencia: In(dto.uploadedEvidenciaIds),
      });
      const actualizados = pendientes
        .filter((e) => !e.idSolicitud || e.idSolicitud === saved.idSolicitud)
        .map((e, i) => ({
          ...e,
          idSolicitud: saved.idSolicitud,
          orden: e.orden || i + 1,
          usuarioQueSubioId: e.usuarioQueSubioId || userIdUuidOrNull(user?.userId) || undefined,
          usuarioQueSubioEmail: e.usuarioQueSubioEmail || solicitanteEmailResuelto,
        }));
      if (actualizados.length > 0) {
        await this.evidenciaRepo.save(actualizados as any);
      }
      saved.evidencias = await this.evidenciaRepo.findBy({ idSolicitud: saved.idSolicitud });
    } else {
      saved.evidencias = [];
    }

    // EFDS-1731 / Rendimiento Radicación: Despacho asíncrono en segundo plano
    // para evitar que reintentos de red o envíos de correo bloqueen la respuesta HTTP (TTFB < 250ms).
    setImmediate(async () => {
      try {
        if (saved.tipoAtencion === 'TECNOLOGICA' || saved.areaResponsableActual === 'TI') {
          await this.notificarOTIC(saved, { evento: 'RADICACIÓN DE SOLICITUD TECNOLÓGICA', clave: 'UMI_OTIC_SOLICITUD_RADICADA' });
        }
        await this.notificarAlSolicitante(saved, {
          tipo: 'SOLICITUD_RADICADA',
          titulo: `Solicitud #${saved.consecutivo} radicada`,
          mensaje: `Tu solicitud de mantenimiento ha sido radicada correctamente con tipo de atención ${saved.tipoAtencion}.`,
          icono: 'Inbox',
          color: '#2563eb',
          prioridad: 'Media',
          textoAccion: 'Ver solicitud',
          emailSubject: `[UMI] Solicitud #${saved.consecutivo} radicada exitosamente`,
          emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#1e40af">Solicitud Radicada con Éxito</h3>
<p style="margin:0 0 8px">Tu solicitud <strong>#${saved.consecutivo}</strong> ha sido radicada en el sistema.</p>
<p style="margin:0 0 8px"><strong>Tipo de atención:</strong> ${saved.tipoAtencion}</p>
<p style="margin:0 0 8px"><strong>Descripción:</strong> ${saved.descripcion}</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(saved)}" style="display:inline-block;padding:6px 14px;background:#1e40af;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud</a></p>
</div>`,
        });

        await this.notificarEncargadosUMI(saved, {
          tipo: 'SOLICITUD_RADICADA_ENCARGADO',
          titulo: `Nueva solicitud #${saved.consecutivo} pendiente por asignar`,
          mensaje: `Se ha radicado una nueva solicitud de mantenimiento en ${saved.sede?.nombre ?? saved.idSede ?? 'la sede'}. Tipo: ${saved.tipoAtencion}.`,
          icono: 'Inbox',
          color: '#2563eb',
          prioridad: 'Media',
          textoAccion: 'Clasificar y Asignar',
          emailSubject: `[UMI] Nueva solicitud #${saved.consecutivo} para asignar - ${saved.sede?.nombre ?? ''}`,
          emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#1e40af">Nueva Solicitud Pendiente de Asignación</h3>
<p style="margin:0 0 8px">Se ha radicado la solicitud <strong>#${saved.consecutivo}</strong> en estado <strong>RECIBIDA</strong>.</p>
<p style="margin:0 0 8px"><strong>Solicitante:</strong> ${saved.solicitanteNombre ?? 'N/A'}</p>
<p style="margin:0 0 8px"><strong>Tipo de atención:</strong> ${saved.tipoAtencion}</p>
<p style="margin:0 0 8px"><strong>Descripción:</strong> ${saved.descripcion}</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(saved)}" style="display:inline-block;padding:6px 14px;background:#1e40af;color:#fff;border-radius:6px;text-decoration:none">Clasificar y Asignar Técnico</a></p>
</div>`,
        });

        if (saved.esEmergenciaCritica) {
          try {
            await this.notificarEmergenciaCritica(saved);
          } catch (errCritica: any) {
            this.notifLogger.warn(`[EmergenciaCritica] Error enviando notificaciones para #${saved.consecutivo}: ${errCritica?.message || errCritica}`);
          }
        }
      } catch (errNotifs: any) {
        this.notifLogger.warn(
          `[Radicación Background] Error despachando notificaciones para #${saved.consecutivo}: ${errNotifs?.message || errNotifs}`,
        );
      }
    });

    const [enriquecida] = await this.enriquecerSolicitudesConTerritoriales([saved]);
    return enriquecida || saved;
  }

  async updateEstado(id: string, dto: UpdateMantenimientoEstadoDto): Promise<SolicitudMantenimiento> {
    const solicitud = await this.findById(id);
    solicitud.estado = dto.estado;
    if (dto.observaciones) solicitud.observaciones = dto.observaciones;
    if (dto.fechaEjecucion) solicitud.fechaEjecucion = dto.fechaEjecucion;
    if (dto.idTecnicoAsignado && this.UUID_RE.test(String(dto.idTecnicoAsignado).trim())) {
      const idUserTec = String(dto.idTecnicoAsignado).trim();
      try {
        const tecResuelto = await this.resolverTecnicoActivo(idUserTec);
        solicitud.idTecnicoAsignado = tecResuelto.idTecnicoAsignado || idUserTec;
        solicitud.responsableAsignado = `${tecResuelto.codigo} · ${tecResuelto.nombre}`;
      } catch (_err) {
        solicitud.idTecnicoAsignado = idUserTec;
        if (dto.responsableAsignado) solicitud.responsableAsignado = dto.responsableAsignado;
      }
    } else if (dto.responsableAsignado) {
      solicitud.responsableAsignado = dto.responsableAsignado;
    }
    return this.mantenimientoRepo.save(solicitud);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1731: Remisión formal a TI + trazabilidad
  // ---------------------------------------------------------------------------
  async remitirATI(
    id: string,
    dto: RemitirATIDto,
    user: AuthUser,
  ): Promise<SolicitudMantenimiento> {
    if (!user?.userId) {
      throw new ForbiddenException('Usuario autenticado requerido para remitir a TI');
    }
    const solicitud = await this.findById(id);

    if (!['RECIBIDA', 'EN_ANALISIS'].includes(solicitud.estado)) {
      throw new BadRequestException(
        'Solo se puede remitir a TI solicitudes en estado RECIBIDA o EN_ANALISIS. Estado actual: ' + String(solicitud.estado),
      );
    }
    if (solicitud.areaResponsableActual === 'TI') {
      throw new BadRequestException('La solicitud ya tiene área responsable TI. No es necesario reenviar.');
    }

    const item = nuevoItemRemision({
      usuarioId: user.userId,
      usuarioEmail: user.email || (user.username ? `${user.username}@esap.edu.co` : undefined),
      usuarioNombre: user.name || (user as any).nombreCompleto || user.username || undefined,
      origenArea: 'UMI',
      destinoArea: 'TI',
      motivo: dto.motivo,
      canalRemision: dto.canalRemision || 'CORREO_ELECTRONICO_OTIC',
      destinatarioEmail: this.CORREO_OTIC_DESTINO,
      eventoNotificacion: 'UMI_OTIC_REMITIDA_TI',
      consecutivoCruzadoTi: dto.consecutivoCruzadoTi,
      estadoRemision: 'PENDIENTE_CONFIRMACION_TI',
    });

    solicitud.tipoAtencion = 'TECNOLOGICA';
    solicitud.areaResponsableActual = 'TI';
    solicitud.remisiones = [...(Array.isArray(solicitud.remisiones) ? solicitud.remisiones : []), item];

    const savedRemision = await this.mantenimientoRepo.save(solicitud);
    await this.notificarOTIC(savedRemision, { evento: 'REMITIDA A TECNOLOGÍAS (TI)', motivo: dto.motivo, clave: 'UMI_OTIC_REMITIDA_TI' });
    await this.notificarAlSolicitante(savedRemision, {
      tipo: 'SOLICITUD_REMITIDA_TI',
      titulo: `Solicitud #${savedRemision.consecutivo} remitida a TI`,
      mensaje: `Tu solicitud ha sido canalizada a la Oficina de Tecnologías (TI). Motivo: ${dto.motivo}`,
      icono: 'Monitor',
      color: '#0284c7',
      prioridad: 'Media',
      textoAccion: 'Ver seguimiento',
      emailSubject: `[UMI] Solicitud #${savedRemision.consecutivo} canalizada a Atención Tecnológica`,
      emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#0284c7">Solicitud remitida a Soporte TI</h3>
<p style="margin:0 0 8px">La solicitud <strong>#${savedRemision.consecutivo}</strong> fue canalizada a la Oficina de Tecnologías (TI).</p>
<p style="margin:0 0 8px"><strong>Motivo:</strong> ${dto.motivo}</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedRemision)}" style="display:inline-block;padding:6px 14px;background:#0284c7;color:#fff;border-radius:6px;text-decoration:none">Ver seguimiento</a></p>
</div>`,
    });

    return savedRemision;
  }

  async getRemisionesById(id: string): Promise<Array<Record<string, any>>> {
    const solicitud = await this.findById(id);
    const lista = Array.isArray(solicitud.remisiones) ? solicitud.remisiones : [];
    return lista
      .slice()
      .sort(
        (a, b) =>
          new Date(b.fecha || b.fechaRemision || b.fecha_remision || 0).getTime() -
          new Date(a.fecha || a.fechaRemision || a.fecha_remision || 0).getTime(),
      )
      .map((item) => {
        const fecha =
          item.fechaRemision ||
          item.fecha ||
          item.fecha_remision ||
          solicitud.fechaRadicacion ||
          solicitud.creadoEn ||
          new Date().toISOString();
        const esOrigenFormulario =
          (item.origenArea || item.origen_area) === 'FORMULARIO' ||
          (!item.origenArea && !item.origen_area && solicitud.tipoAtencion === 'TECNOLOGICA');
        const usuarioNombre =
          item.usuarioNombre ||
          item.usuario_nombre ||
          (esOrigenFormulario ? (solicitud.solicitanteNombre || 'Solicitante') : null);
        const usuarioEmail =
          item.usuarioEmail ||
          item.usuario_email ||
          (esOrigenFormulario ? (solicitud.usuarioSolicitanteEmail || solicitud.solicitanteEmail) : null);
        const usuarioId =
          item.usuarioId ||
          item.usuario_id ||
          (esOrigenFormulario ? (solicitud.idUsuarioSolicitante || (solicitud as any).solicitanteId) : null);
        const origenArea =
          item.origenArea || item.origen_area || (solicitud.tipoAtencion === 'TECNOLOGICA' ? 'FORMULARIO' : 'UMI');
        const destinoArea = item.destinoArea || item.destino_area || 'TI';
        const canalRemision = item.canalRemision || item.canal_remision || 'CORREO_ELECTRONICO_OTIC';
        const destinatarioEmail =
          item.destinatarioEmail || item.destinatario_email || (item as any).correoDestinatario || this.CORREO_OTIC_DESTINO;
        const eventoNotificacion =
          item.eventoNotificacion || item.evento_notificacion || 'UMI OTIC SOLICITUD RADICADA';
        const consecutivoCruzadoTi = item.consecutivoCruzadoTi || item.consecutivo_cruzado_ti || null;
        const estadoRemision = item.estadoRemision || item.estado_remision || 'PENDIENTE_CONFIRMACION_TI';

        return {
          ...item,
          fecha,
          fechaRemision: fecha,
          fecha_remision: fecha,
          usuarioId,
          usuario_id: usuarioId,
          usuarioEmail,
          usuario_email: usuarioEmail,
          usuarioNombre,
          usuario_nombre: usuarioNombre,
          origenArea,
          origen_area: origenArea,
          destinoArea,
          destino_area: destinoArea,
          motivo: item.motivo,
          canalRemision,
          canal_remision: canalRemision,
          destinatarioEmail,
          destinatario_email: destinatarioEmail,
          eventoNotificacion,
          evento_notificacion: eventoNotificacion,
          consecutivoCruzadoTi,
          consecutivo_cruzado_ti: consecutivoCruzadoTi,
          estadoRemision,
          estado_remision: estadoRemision,
        };
      });
  }

  // ---------------------------------------------------------------------------
  // Catálogos
  // ---------------------------------------------------------------------------
  async getCatalogo(catalogo: string, soloActivos = true): Promise<CatalogoItem[]> {
    if (catalogo === 'ESTADO_SOLICITUD') {
      try {
        const existeEscalada = await this.catalogoRepo.findOne({
          where: { catalogo: 'ESTADO_SOLICITUD', codigo: 'ESCALADA_GIM' },
        });
        if (!existeEscalada) {
          const itemEscalada = this.catalogoRepo.create({
            catalogo: 'ESTADO_SOLICITUD',
            codigo: 'ESCALADA_GIM',
            nombre: 'Escalada Coordinación GIM',
            descripcion: 'Requerimiento de gran envergadura escalado al Coordinador GIM para diagnóstico y trámite (RF-INF-012).',
            orden: 17,
            isActivo: true,
            metadata: {
              icon: 'siren',
              color: 'bg-purple-100 text-purple-900 border border-purple-300',
              grupo: 'ESCALAMIENTO',
              permiteRevisionGIM: true,
            },
          });
          await this.catalogoRepo.save(itemEscalada as any);
        }
      } catch (e: any) {
        // En tests o mocks sin save no bloquea la consulta
      }
    }
    const where: any = { catalogo };
    if (soloActivos) where.isActivo = true;
    return this.catalogoRepo.find({ where, order: { orden: 'ASC', idCatalogo: 'ASC' } });
  }

  // ---------------------------------------------------------------------------
  // CRUD MINI categorías de servicio (EFDS-1732 mini)
  // Operaciones simples sin blindaje: listar/crear/editar/eliminar/toggle.
  // Usa la misma tabla catalogo_item schema infrastructure-management.
  // ---------------------------------------------------------------------------

  async listarCategoriasServicio(soloActivos?: boolean): Promise<CatalogoItem[]> {
    const where: any = { catalogo: 'CATEGORIA_SERVICIO' };
    if (soloActivos === true) where.isActivo = true;
    return this.catalogoRepo.find({ where, order: { orden: 'ASC', idCatalogo: 'ASC' } });
  }

  // ---------------------------------------------------------------------------
  // Catálogo cross-schema dependencias (auth.dependencias)
  // Se usa para seleccionar el Área/Dependencia solicitante al radicar mantenimiento.
  // No hay entity en UMI porque pertenece al dominio auth; ejecuta query raw seguro.
  // ---------------------------------------------------------------------------
  async listarDependenciasCatalogo(): Promise<Array<{
    idDependencia: number;
    codDependencia: string;
    nomDependencia: string;
    idSede: number | null;
    sedeUmiId: string | null;
    sedeCodigo: string | null;
    sedeNombre: string | null;
  }>> {
    try {
      const rows = await this.dataSource.query<Array<{
        id_dependencia: string | number;
        cod_dependencia: string;
        nom_dependencia: string;
        id_sede: string | number | null;
        sede_umi_id: string | null;
        sede_codigo: string | null;
        sede_nombre: string | null;
      }>>(`
        SELECT d.id_dependencia,
               d.cod_dependencia,
               d.nom_dependencia,
               d.id_sede,
               d.sede_umi_id,
               s.codigo  AS sede_codigo,
               s.nombre  AS sede_nombre
        FROM auth.dependencias d
        LEFT JOIN "infrastructure-management".sede s
               ON s.id_sede = d.sede_umi_id
        WHERE d.activo = TRUE
        ORDER BY d.nom_dependencia ASC
      `);
      return (rows || []).map((r) => ({
        idDependencia: typeof r.id_dependencia === 'number' ? r.id_dependencia : parseInt(String(r.id_dependencia), 10),
        codDependencia: String(r.cod_dependencia || '').trim(),
        nomDependencia: String(r.nom_dependencia || '').trim(),
        idSede: r.id_sede === null || r.id_sede === undefined ? null : (typeof r.id_sede === 'number' ? r.id_sede : parseInt(String(r.id_sede), 10)),
        sedeUmiId: r.sede_umi_id ? String(r.sede_umi_id).trim() : null,
        sedeCodigo: r.sede_codigo ? String(r.sede_codigo).trim() : null,
        sedeNombre: r.sede_nombre ? String(r.sede_nombre).trim() : null,
      })).filter((r) => r.nomDependencia.length > 0);
    } catch (err: any) {
      this.notifLogger.warn(`[catalogos.dependencias] Falló consulta auth.dependencias: ${err?.message || String(err)}`);
      return [];
    }
  }

  async crearCategoriaServicio(data: {
    codigo: string;
    nombre: string;
    descripcion?: string;
    orden?: number;
    isActivo?: boolean;
    color?: string;
    parentCodigo?: string;
    idCategoriaPadre?: number;
  }): Promise<CatalogoItem> {
    const cod = (data.codigo || '').trim();
    const nom = (data.nombre || '').trim();
    if (cod.length < 2) throw new BadRequestException('Código debe tener mínimo 2 caracteres.');
    if (nom.length < 3) throw new BadRequestException('Nombre debe tener mínimo 3 caracteres.');

    const existe = await this.catalogoRepo.findOne({
      where: { catalogo: 'CATEGORIA_SERVICIO', codigo: cod },
    });
    if (existe) {
      throw new ConflictException(
        `Código ${cod} ya existe en categoría #${existe.idCatalogo} "${existe.nombre}"`,
      );
    }

    let catPadre: CatalogoItem | null = null;
    if (data.idCategoriaPadre) {
      catPadre = await this.catalogoRepo.findOne({
        where: { idCatalogo: data.idCategoriaPadre, catalogo: 'CATEGORIA_SERVICIO' },
      });
    } else if (data.parentCodigo && data.parentCodigo.trim()) {
      catPadre = await this.catalogoRepo.findOne({
        where: { codigo: data.parentCodigo.trim(), catalogo: 'CATEGORIA_SERVICIO' },
      });
    }

    if (data.idCategoriaPadre || (data.parentCodigo && data.parentCodigo.trim())) {
      if (!catPadre) {
        throw new NotFoundException(`La categoría padre especificada no existe.`);
      }
    }

    const esSubcategoria = !!catPadre;

    const maxOrden = await this.catalogoRepo
      .createQueryBuilder('c')
      .where("c.catalogo = 'CATEGORIA_SERVICIO'")
      .select('COALESCE(MAX(c.orden), 0)', 'max')
      .getRawOne<{ max: string }>();
    const orden =
      data.orden && Number.isInteger(data.orden) && data.orden > 0
        ? data.orden
        : (Number(maxOrden?.max || 0) + 1);

    const desc = data.descripcion?.trim();
    const metadata: Record<string, any> = {
      tipo: esSubcategoria ? 'SUBCATEGORIA' : 'CATEGORIA_PRINCIPAL',
      fase2: true,
      color: data.color || (esSubcategoria ? (catPadre!.metadata?.color || 'bg-slate-100 text-slate-800 border border-slate-200') : 'bg-slate-100 text-slate-800 border border-slate-200'),
    };
    if (esSubcategoria && catPadre) {
      metadata.parentCodigo = catPadre.codigo;
      metadata.parentId = catPadre.idCatalogo;
      metadata.parentNombre = catPadre.nombre;
    }

    const nuevo = this.catalogoRepo.create({
      catalogo: 'CATEGORIA_SERVICIO',
      codigo: cod,
      nombre: nom,
      descripcion: desc ? desc : undefined,
      orden,
      isActivo: data.isActivo ?? true,
      metadata,
    });
    const [guardado] = await this.catalogoRepo.save([nuevo as any]);
    return guardado as CatalogoItem;
  }

  async actualizarCategoriaServicio(
    idCatalogo: number,
    data: {
      nombre?: string;
      descripcion?: string;
      orden?: number;
      codigo?: string;
      isActivo?: boolean;
      color?: string;
      parentCodigo?: string | null;
      idCategoriaPadre?: number | null;
    },
  ): Promise<CatalogoItem> {
    const it = await this.catalogoRepo.findOne({ where: { idCatalogo, catalogo: 'CATEGORIA_SERVICIO' } });
    if (!it) throw new NotFoundException(`Categoría #${idCatalogo} no existe.`);

    if (data.codigo !== undefined) {
      const cod = data.codigo.trim();
      if (cod.length < 2) throw new BadRequestException('Código mínimo 2 caracteres.');
      const dup = await this.catalogoRepo.findOne({
        where: { catalogo: 'CATEGORIA_SERVICIO', codigo: cod },
      });
      if (dup && dup.idCatalogo !== idCatalogo) {
        throw new ConflictException(`Código ${cod} ya existe en #${dup.idCatalogo}.`);
      }
      it.codigo = cod;
    }

    if (data.nombre !== undefined) {
      const nom = data.nombre.trim();
      if (nom.length < 3) throw new BadRequestException('Nombre mínimo 3 caracteres.');
      it.nombre = nom;
    }

    if (data.descripcion !== undefined) {
      const d = data.descripcion.trim();
      it.descripcion = d.length > 0 ? d : undefined;
    }

    if (data.orden !== undefined) it.orden = data.orden;
    if (data.isActivo !== undefined) it.isActivo = !!data.isActivo;

    if (!it.metadata || typeof it.metadata !== 'object') {
      it.metadata = {};
    }

    if (data.color !== undefined) {
      (it.metadata as any).color = data.color;
    }

    if (data.parentCodigo !== undefined || data.idCategoriaPadre !== undefined) {
      if (data.parentCodigo === null || data.idCategoriaPadre === null || data.parentCodigo === '' || data.idCategoriaPadre === 0) {
        (it.metadata as any).tipo = 'CATEGORIA_PRINCIPAL';
        delete (it.metadata as any).parentCodigo;
        delete (it.metadata as any).parentId;
        delete (it.metadata as any).parentNombre;
      } else {
        let catPadre: CatalogoItem | null = null;
        if (data.idCategoriaPadre) {
          catPadre = await this.catalogoRepo.findOne({
            where: { idCatalogo: data.idCategoriaPadre, catalogo: 'CATEGORIA_SERVICIO' },
          });
        } else if (data.parentCodigo) {
          catPadre = await this.catalogoRepo.findOne({
            where: { codigo: data.parentCodigo.trim(), catalogo: 'CATEGORIA_SERVICIO' },
          });
        }
        if (!catPadre) throw new NotFoundException('Categoría padre especificada no existe.');
        (it.metadata as any).tipo = 'SUBCATEGORIA';
        (it.metadata as any).parentCodigo = catPadre.codigo;
        (it.metadata as any).parentId = catPadre.idCatalogo;
        (it.metadata as any).parentNombre = catPadre.nombre;
      }
    }

    return this.catalogoRepo.save(it);
  }

  async toggleCategoriaServicio(idCatalogo: number): Promise<CatalogoItem> {
    const it = await this.catalogoRepo.findOne({ where: { idCatalogo, catalogo: 'CATEGORIA_SERVICIO' } });
    if (!it) throw new NotFoundException(`Categoría #${idCatalogo} no existe.`);
    it.isActivo = !it.isActivo;
    return this.catalogoRepo.save(it);
  }

  async eliminarCategoriaServicio(idCatalogo: number): Promise<{ idCatalogo: number; eliminado: boolean }> {
    const it = await this.catalogoRepo.findOne({ where: { idCatalogo, catalogo: 'CATEGORIA_SERVICIO' } });
    if (!it) throw new NotFoundException(`Categoría #${idCatalogo} no existe.`);

    // 1. Bloqueo de categorías oficiales del sistema (CS_001 a CS_008)
    const CODIGOS_OFICIALES = new Set(['CS_001', 'CS_002', 'CS_003', 'CS_004', 'CS_005', 'CS_006', 'CS_007', 'CS_008']);
    const esOficial = CODIGOS_OFICIALES.has(it.codigo) || it.metadata?.esOficial === true || it.metadata?.lineaBase745 === true;
    if (esOficial) {
      throw new BadRequestException(
        `La categoría ${it.codigo} (${it.nombre}) es una de las 8 categorías oficiales del sistema y está protegida contra eliminación.`,
      );
    }

    // 2. Bloqueo de integridad referencial si tiene solicitudes de mantenimiento asociadas
    const totalSolicitudes =
      typeof this.mantenimientoRepo?.count === 'function'
        ? await this.mantenimientoRepo.count({
            where: [{ idCategoria: idCatalogo }, { idSubcategoria: idCatalogo }],
          })
        : 0;
    if (totalSolicitudes > 0) {
      throw new ConflictException(
        `No es posible eliminar la categoría "${it.nombre}" porque tiene ${totalSolicitudes} solicitud(es) de mantenimiento asociadas. Desactívela en su lugar.`,
      );
    }

    // 3. Bloqueo si es una categoría principal con subcategorías hijas asociadas
    const subcategorias =
      typeof this.catalogoRepo?.find === 'function'
        ? await this.catalogoRepo.find({
            where: { catalogo: 'CATEGORIA_SERVICIO' },
          })
        : [];
    const hijas = subcategorias.filter(
      (sub) => sub.metadata?.parentCodigo === it.codigo || sub.metadata?.parentId === it.idCatalogo,
    );
    if (hijas.length > 0) {
      throw new ConflictException(
        `No es posible eliminar la categoría "${it.nombre}" porque tiene ${hijas.length} subcategoría(s) asociada(s). Elimine o reasigne las subcategorías primero.`,
      );
    }

    await this.catalogoRepo.delete({ idCatalogo });
    return { idCatalogo, eliminado: true };
  }

  // ---------------------------------------------------------------------------
  // EFDS-1733 BIS (HUECO 1 RF-INF-004): Tiempo de respuesta POR CATEGORÍA
  // Antes: 1 global único. Ahora: 8 filas TIEMPO_RESP_DIAS_CAT_47..CAT_54.
  // ---------------------------------------------------------------------------
  private clampDias(d: number): number {
    if (!Number.isFinite(d)) return 3;
    return Math.max(1, Math.min(3, Math.trunc(d)));
  }

  private codigoParamTiempoCat(idCategoria: number | null | undefined): string {
    if (!Number.isInteger(idCategoria as any)) return '';
    return PREFIX_TIEMPO_CAT + String(Math.trunc(Number(idCategoria))).padStart(2, '0');
  }

  private metadataTiempoDefaults(idCategoria: number): Record<string, any> {
    const MAPA_CS: Record<number, { cod: string; nombre: string }> = {
      47: { cod: 'CS_001', nombre: 'Cerrajería y Carpintería' },
      48: { cod: 'CS_002', nombre: 'Eléctricas y Electrónicas' },
      49: { cod: 'CS_003', nombre: 'Adecuación de Espacios y Apoyo a Eventos' },
      50: { cod: 'CS_004', nombre: 'Plomería y Fontanería' },
      51: { cod: 'CS_005', nombre: 'Mantenimiento Infraestructura Física y Obras Menores' },
      52: { cod: 'CS_006', nombre: 'Mantenimiento Zonas Exteriores y Jardinería' },
      53: { cod: 'CS_007', nombre: 'Traslados de Mobiliario y Bienes' },
      54: { cod: 'CS_008', nombre: 'Revisión y Mantenimiento Preventivo Equipos Críticos' },
    };
    const info = MAPA_CS[idCategoria] || { cod: 'CS_' + String(idCategoria).padStart(3, '0'), nombre: 'Categoría ' + idCategoria };
    return {
      idCategoria: Math.trunc(Number(idCategoria)),
      codCategoriaCS: info.cod,
      nombreCategoriaCS: info.nombre,
      min: 1,
      max: 3,
      default: 3,
      actual: 3,
      unidad: 'DIAS_NATURALES',
      modificadoPor: 'FALLBACK_SERVICE_EFDS_1733_BIS',
      fechaModificacion: new Date().toISOString(),
    };
  }

  private paramCacheTiempoPorCategoria = new Map<number, number>();
  private paramCacheGlobalFallback: number = 3;

  private aplicarCacheConDefaults(row: CatalogoItem | undefined | null, idCategoria: number): number {
    let actual = 3;
    let codCS: string | undefined;
    if (row && row.metadata && typeof row.metadata === 'object') {
      const metaActual = Number((row.metadata as any).actual);
      actual = this.clampDias(isFinite(metaActual) ? metaActual : 3);
      codCS = (row.metadata as any).codCategoriaCS;
    }
    this.paramCacheTiempoPorCategoria.set(Math.trunc(Number(idCategoria)), actual);
    if (codCS) {
      this.paramCacheTiempoPorCodigo.set(String(codCS).toUpperCase(), actual);
    }
    return actual;
  }

  async listarParametrosTiempoPorCategoria(): Promise<CatalogoItem[]> {
    // 1. Intentar cargar las categorías de servicio reales del ambiente
    let categoriasServicio: CatalogoItem[] = [];
    try {
      categoriasServicio = await this.catalogoRepo.find({
        where: { catalogo: 'CATEGORIA_SERVICIO' },
        order: { orden: 'ASC', idCatalogo: 'ASC' },
      });
    } catch {}

    // Si no existen categorías de servicio (ej. unit tests sin mock completo de catálogo)
    if (!categoriasServicio || categoriasServicio.length === 0) {
      const rows = await this.catalogoRepo
        .createQueryBuilder('c')
        .where('c.catalogo = :cat', { cat: PARAMETRO_UMI })
        .andWhere('c.codigo LIKE :pref', { pref: PREFIX_TIEMPO_CAT + '%' })
        .orderBy('c.orden', 'ASC')
        .addOrderBy('c.idCatalogo', 'ASC')
        .getMany();

      if (rows && rows.length > 0) {
        for (const r of rows) {
          const idCat = Number(r.metadata && typeof r.metadata === 'object' ? (r.metadata as any).idCategoria : null);
          if (Number.isInteger(idCat)) this.aplicarCacheConDefaults(r, idCat);
        }
        return rows;
      }
      // Fallback: 8 por defecto dev
      const catalogo8: Array<{ id_cat: number; cod_cs: string; nombre: string; orden: number }> = [
        { id_cat: 47, cod_cs: 'CS_001', nombre: 'Cerrajería y Carpintería', orden: 1 },
        { id_cat: 48, cod_cs: 'CS_002', nombre: 'Eléctricas y Electrónicas', orden: 2 },
        { id_cat: 49, cod_cs: 'CS_003', nombre: 'Adecuación de Espacios y Apoyo a Eventos', orden: 3 },
        { id_cat: 50, cod_cs: 'CS_004', nombre: 'Plomería y Fontanería', orden: 4 },
        { id_cat: 51, cod_cs: 'CS_005', nombre: 'Mantenimiento Infraestructura Física y Obras Menores', orden: 5 },
        { id_cat: 52, cod_cs: 'CS_006', nombre: 'Mantenimiento Zonas Exteriores y Jardinería', orden: 6 },
        { id_cat: 53, cod_cs: 'CS_007', nombre: 'Traslados de Mobiliario y Bienes', orden: 7 },
        { id_cat: 54, cod_cs: 'CS_008', nombre: 'Revisión y Mantenimiento Preventivo Equipos Críticos', orden: 8 },
      ];
      const creados: CatalogoItem[] = [];
      for (const c of catalogo8) {
        const seed = this.catalogoRepo.create({
          catalogo: PARAMETRO_UMI,
          codigo: this.codigoParamTiempoCat(c.id_cat),
          nombre: `Tiempo respuesta ${c.nombre} (días naturales 1..3)`,
          orden: 100 + c.orden,
          isActivo: true,
          metadata: this.metadataTiempoDefaults(c.id_cat),
        });
        try {
          const saved = await this.catalogoRepo.save(seed as any);
          creados.push(saved as CatalogoItem);
          this.aplicarCacheConDefaults(saved as any, c.id_cat);
        } catch {
          const found = await this.catalogoRepo.findOne({
            where: { catalogo: PARAMETRO_UMI, codigo: this.codigoParamTiempoCat(c.id_cat) },
          });
          if (found) {
            creados.push(found as CatalogoItem);
            this.aplicarCacheConDefaults(found as any, c.id_cat);
          }
        }
      }
      return creados;
    }

    // 2. Sincronización dinámica con las categorías de servicio reales del ambiente (QA: 32..39, Local: 24..31, etc.)
    const paramsExistentes = await this.catalogoRepo.find({
      where: { catalogo: PARAMETRO_UMI },
    });

    const resultado: CatalogoItem[] = [];

    for (const cat of categoriasServicio) {
      const idCat = cat.idCatalogo;
      const codCS = String(cat.codigo || '').toUpperCase();
      const nomCS = cat.nombre;

      // Buscar si ya existe parámetro para esta categoría (por código CS o por id o código legacy)
      let param = paramsExistentes.find((p) => {
        const md = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as any;
        return (
          md.codCategoriaCS === codCS ||
          md.idCategoria === idCat ||
          p.codigo === this.codigoParamTiempoCat(idCat) ||
          p.codigo === `TIEMPO_RESP_DIAS_${codCS}` ||
          (codCS === 'CS_001' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_47') ||
          (codCS === 'CS_002' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_48') ||
          (codCS === 'CS_003' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_49') ||
          (codCS === 'CS_004' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_50') ||
          (codCS === 'CS_005' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_51') ||
          (codCS === 'CS_006' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_52') ||
          (codCS === 'CS_007' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_53') ||
          (codCS === 'CS_008' && p.codigo === 'TIEMPO_RESP_DIAS_CAT_54')
        );
      });

      if (!param) {
        param = this.catalogoRepo.create({
          catalogo: PARAMETRO_UMI,
          codigo: this.codigoParamTiempoCat(idCat),
          nombre: `Tiempo respuesta ${nomCS} (días naturales 1..3)`,
          descripcion: `Tiempo de respuesta SLA para la categoría ${codCS} (${nomCS}).`,
          orden: 100 + (cat.orden || 1),
          isActivo: true,
          metadata: {
            idCategoria: idCat,
            codCategoriaCS: codCS,
            nombreCategoriaCS: nomCS,
            min: 1,
            max: 3,
            default: 3,
            actual: 3,
            unidad: 'DIAS_NATURALES',
            modificadoPor: 'DYNAMIC_SYNC_EFDS_1733',
            fechaModificacion: new Date().toISOString(),
          },
        }) as CatalogoItem;
        try {
          param = await this.catalogoRepo.save(param as any);
        } catch {}
      } else {
        // Sincronizar metadata con el ID y datos reales de esta BD
        const md = (param.metadata && typeof param.metadata === 'object' ? param.metadata : {}) as any;
        let modificado = false;
        if (md.idCategoria !== idCat) {
          md.idCategoria = idCat;
          modificado = true;
        }
        if (md.codCategoriaCS !== codCS) {
          md.codCategoriaCS = codCS;
          modificado = true;
        }
        if (md.nombreCategoriaCS !== nomCS) {
          md.nombreCategoriaCS = nomCS;
          modificado = true;
        }
        if (modificado) {
          param.metadata = md;
          try {
            await this.catalogoRepo.save(param as any);
          } catch {}
        }
      }

      if (param) {
        const diasActual = this.aplicarCacheConDefaults(param, idCat);
        if (codCS) {
          this.paramCacheTiempoPorCodigo.set(codCS, diasActual);
        }
        resultado.push(param);
      }
    }

    resultado.sort((a, b) => {
      const ia = Number((a.metadata as any)?.idCategoria ?? (a.idCatalogo ?? 99));
      const ib = Number((b.metadata as any)?.idCategoria ?? (b.idCatalogo ?? 99));
      return ia - ib;
    });

    return resultado;
  }

  async obtenerParametroTiempoRespuesta(idCategoria?: number): Promise<CatalogoItem> {
    const idCat = Number(idCategoria);
    if (Number.isInteger(idCat) && idCat > 0) {
      const allParams = await this.catalogoRepo.find({
        where: { catalogo: PARAMETRO_UMI },
      });
      let row = allParams.find((p) => {
        const md = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as any;
        return (
          md.idCategoria === idCat ||
          p.codigo === this.codigoParamTiempoCat(idCat) ||
          (idCat === 48 && p.codigo === 'TIEMPO_RESP_DIAS_CAT_48')
        );
      });
      if (!row) {
        const cat = await this.resolverCategoria(idCat);
        const cod = this.codigoParamTiempoCat(idCat);
        const seed = this.catalogoRepo.create({
          catalogo: PARAMETRO_UMI,
          codigo: cod,
          nombre: `Tiempo respuesta (${cat?.nombre || 'CATEGORÍA ' + idCat})`,
          descripcion: 'Creado on-demand por obtenerParametroTiempoRespuesta.',
          orden: 100 + idCat,
          isActivo: true,
          metadata: {
            ...this.metadataTiempoDefaults(idCat),
            idCategoria: idCat,
            codCategoriaCS: cat?.codigo || `CS_${String(idCat).padStart(3, '0')}`,
            nombreCategoriaCS: cat?.nombre || `Categoría ${idCat}`,
          },
        });
        row = (await this.catalogoRepo.save(seed as any)) as unknown as CatalogoItem;
      }
      this.aplicarCacheConDefaults(row as any, idCat);
      return row as CatalogoItem;
    }

    // Fallback si NO se envía idCategoria (legacy): leemos el param global
    const globalRow = await this.catalogoRepo.findOne({
      where: { catalogo: PARAMETRO_UMI, codigo: COD_TIEMPO_GLOBAL },
    });
    if (globalRow) return globalRow;
    const temp = this.catalogoRepo.create({
      catalogo: PARAMETRO_UMI,
      codigo: COD_TIEMPO_GLOBAL,
      nombre: 'Tiempo máximo respuesta (días naturales) · FALLBACK GLOBAL LEGACY',
      orden: 99,
      isActivo: true,
      metadata: {
        tipo: 'FALLBACK_LEGACY',
        nota: 'Use listarParametrosTiempoPorCategoria para consultar los parámetros por categoría.',
        min: 1, max: 3, default: 3, actual: this.paramCacheGlobalFallback, unidad: 'DIAS_NATURALES',
      },
    });
    return temp;
  }

  async actualizarParametroTiempoRespuesta(idCategoria: number | undefined, dias: number): Promise<CatalogoItem> {
    const idCat = Math.trunc(Number(idCategoria));
    if (!Number.isInteger(idCat) || idCat <= 0) {
      throw new BadRequestException('Indique un idCategoria numérico válido.');
    }
    if (!Number.isInteger(dias)) {
      throw new BadRequestException('Los días del tiempo de respuesta deben ser un número entero.');
    }
    if (dias < 1 || dias > 3) {
      throw new BadRequestException('Tiempo de respuesta: fuera de rango. Rango permitido 1 a 3 días naturales.');
    }

    // Validar que idCategoria pertenezca a una categoría existente o al conjunto oficial de categorías
    const categoriasServicio = await this.catalogoRepo.find({
      where: { catalogo: 'CATEGORIA_SERVICIO' },
    });
    const idsValidos = new Set<number>([47, 48, 49, 50, 51, 52, 53, 54]);
    for (const c of categoriasServicio) {
      if (Number.isInteger(c.idCatalogo)) idsValidos.add(c.idCatalogo);
    }
    if (!idsValidos.has(idCat)) {
      throw new BadRequestException(
        `Parámetro tiempo-respuesta: idCategoria #${idCat} no corresponde a ninguna categoría de servicio válida (fuera de rango).`,
      );
    }

    const allParams = await this.catalogoRepo.find({
      where: { catalogo: PARAMETRO_UMI },
    });

    let row = allParams.find((p) => {
      const md = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as any;
      return (
        md.idCategoria === idCat ||
        p.codigo === this.codigoParamTiempoCat(idCat) ||
        (idCat === 48 && p.codigo === 'TIEMPO_RESP_DIAS_CAT_48')
      );
    });

    if (!row) {
      const cat = await this.resolverCategoria(idCat);
      const cod = this.codigoParamTiempoCat(idCat);
      const seed = this.catalogoRepo.create({
        catalogo: PARAMETRO_UMI,
        codigo: cod,
        nombre: `Tiempo respuesta (${cat?.nombre || 'CATEGORÍA ' + idCat})`,
        descripcion: 'Creado on-demand por PATCH actualizarParametroTiempoRespuesta (EFDS-1733).',
        orden: 100 + idCat,
        isActivo: true,
        metadata: {
          ...this.metadataTiempoDefaults(idCat),
          idCategoria: idCat,
          codCategoriaCS: cat?.codigo || `CS_${String(idCat).padStart(3, '0')}`,
          nombreCategoriaCS: cat?.nombre || `Categoría ${idCat}`,
        },
      });
      row = (await this.catalogoRepo.save(seed as any)) as unknown as CatalogoItem;
    }

    const itemRow = row as CatalogoItem;
    const codCS = (itemRow.metadata as any)?.codCategoriaCS;
    itemRow.metadata = {
      ...((itemRow.metadata && typeof itemRow.metadata === 'object') ? itemRow.metadata : {}),
      idCategoria: idCat,
      actual: Math.trunc(Number(dias)),
      fechaModificacion: new Date().toISOString(),
      modificadoPor: 'PATCH_PANEL_ADMIN_PARAMETROS_UMI',
      marcaAgua: 'EFDS_1733__FIX_DYNAMIC_CAT_' + Date.now(),
    };
    const saved = (await this.catalogoRepo.save(itemRow as any)) as unknown as CatalogoItem;
    this.aplicarCacheConDefaults(saved, idCat);
    if (codCS) {
      this.paramCacheTiempoPorCodigo.set(String(codCS).toUpperCase(), Math.trunc(Number(dias)));
    }
    return saved;
  }

  private obtenerDiasPorCategoria(idCategoria: number | null | undefined): number {
    if (Number.isInteger(idCategoria as any)) {
      const idCat = Math.trunc(Number(idCategoria));
      const cached = this.paramCacheTiempoPorCategoria.get(idCat);
      if (Number.isInteger(cached as any)) return this.clampDias(Number(cached));

      const catCached = this.categoriaCachePorId.get(idCat);
      if (catCached && catCached.codigo) {
        const cachedByCode = this.paramCacheTiempoPorCodigo.get(String(catCached.codigo).toUpperCase());
        if (Number.isInteger(cachedByCode as any)) return this.clampDias(Number(cachedByCode));
      }
    }
    return this.clampDias(this.paramCacheGlobalFallback);
  }

  aplicarFechaLimite(fechaRadicacion: Date | null | undefined, idCategoria?: number | null): Date | undefined {
    if (!fechaRadicacion) return undefined;
    const dias = this.obtenerDiasPorCategoria(idCategoria ?? null);
    const f = new Date(fechaRadicacion.getTime());
    f.setDate(f.getDate() + dias);
    return f;
  }

  async cargarParametroCache(): Promise<void> {
    try {
      const lista = await this.listarParametrosTiempoPorCategoria();
      for (const p of lista) {
        const idCat = Number(p.metadata && typeof p.metadata === 'object' ? (p.metadata as any).idCategoria : null);
        if (Number.isInteger(idCat)) this.aplicarCacheConDefaults(p, idCat);
      }
    } catch {
      this.paramCacheTiempoPorCategoria.clear();
      this.paramCacheGlobalFallback = 3;
    }
  }

  // ---------------------------------------------------------------------------
  // EFDS-174X OPCION A. Técnicos UMI = auth.role P3/P4 + auth.user + auth.personas.
  // Retiramos catalog_item TECNICO_MANTENIMIENTO en migracion 025.
  // Este service mantiene un modo HIBRIDO durante la transicion FE:
  //   a) SI existen filas legacy en catalog_item (antes de aplicar 025, o en QA):
  //      se devuelven igual que hoy (backward compat 100%).
  //   b) SI catalogo se vacio tras 025: se hace RAW QUERY cross-schema auth para
  //      listar tecnicos desde roles P3/P4 y se mapea a CatalogoItem con shape
  //      igual que antes para NO ROMPER EL CONTRATO DEL ENDPOINT. El FE NO nota el
  //      cambio y puede migrar el combo selector en F3 sin prisa.
  // CRUD legacy crear/actualizar/toggle/eliminar devuelven 410 Gone con mensaje.
  // ---------------------------------------------------------------------------
  private readonly DEPRECATED_MSG_TECNICOS =
    '[EFDS-174X Opción A] Endpoint de catálogo TECNICO_MANTENIMIENTO RETIRADO. Source of Truth de técnicos = auth.service roles P3/P4. Para designar una persona como técnico UMI, cree la persona en MFE Gestión-Personas y asígnele rol P3 (TECNICO_ELECTRICO_ESPECIALIZADO) o P4 (TECNICO_UMI_MULTIPROPOSITO). El listado GET /tecnicos sigue funcionando en modo lectura cross-schema auth con shape identica legacy.';

  /**
   * Listar tecnicos UMI con SHAPE CatalogoItem legacy durante la transición.
   * - 1) Intenta cargar filas catalogo_item TECNICO_MANTENIMIENTO (legacy sin 025).
   * - 2) Si viene vacio el catalogo (aplicada 025), consulta cross-schema auth.
   * - Raw falla safe: si permisos de lectura auth.public.user fallan o no existen
   *   tablas, devuelve array techos sin romper el response.
   */
  async listarTecnicos(soloActivos: boolean = true): Promise<CatalogoItem[]> {
    // (a) Legacy catalogo_item TECNICO_MANTENIMIENTO (pre 025)
    let listaLegacy: CatalogoItem[] = [];
    try {
      if (soloActivos) {
        listaLegacy = await this.catalogoRepo.find({
          where: { catalogo: TECNICO_MANTENIMIENTO, isActivo: true },
          order: { orden: 'ASC', idCatalogo: 'ASC' },
        });
      } else {
        const qb = this.catalogoRepo
          .createQueryBuilder('c')
          .where('(c.catalogo = :catExacto OR upper(c.catalogo) LIKE :catFlex)', {
            catExacto: TECNICO_MANTENIMIENTO,
            catFlex: '%TECNICO%',
          })
          .orderBy('c.orden', 'ASC')
          .addOrderBy('c.idCatalogo', 'ASC');
        listaLegacy = await qb.getMany();
      }
    } catch (e) {
      Logger.warn('listarTecnicos: consulta catalog_item falló (esperable post 025). Usando cross-schema auth.', 'MantenimientoService.listarTecnicos');
    }
    if (listaLegacy && listaLegacy.length > 0) return listaLegacy;

    // (b) Catalog vacio -> cross-schema auth roles P3/P4 -> shape CatalogoItem legacy
    try {
      const rows = await this.dataSource.query(`
        SELECT
          u.id_user AS "idUser",
          p.id_person AS "idPerson",
          u.username AS email,
          p.nom_largo AS "nomLargo",
          p.tel_celular AS "telCelular",
          MAX(CASE WHEN r.code = 'TECNICO_ELECTRICO_ESPECIALIZADO' THEN 'P3'
                   WHEN r.code = 'TECNICO_UMI_MULTIPROPOSITO'   THEN 'P4'
                   WHEN r.code = 'ADMINISTRADOR_FUNCIONAL_INFRA' THEN 'P5' END) AS "roleCod",
          u.is_active AS "isActive",
          ARRAY_AGG(DISTINCT r.code) FILTER (WHERE r.code LIKE 'TECNICO_%' OR r.code LIKE '%INFRA%') AS "rolesTec"
        FROM auth."user" u
        INNER JOIN auth.personas p
                ON p.id_person = u.id_person
        INNER JOIN auth.user_roles ur
                ON ur.id_user = u.id_user
        INNER JOIN auth.role r
                ON r.id = ur.id_rol
       WHERE r.code IN ('TECNICO_ELECTRICO_ESPECIALIZADO', 'TECNICO_UMI_MULTIPROPOSITO', 'ADMINISTRADOR_FUNCIONAL_INFRA')
         AND ($1::boolean = TRUE OR u.is_active = TRUE)
       GROUP BY u.id_user, p.id_person, p.nom_largo, u.username, u.is_active, p.tel_celular
       ORDER BY "nomLargo" ASC;
      `, [!soloActivos]);

      if (!Array.isArray(rows) || rows.length === 0) return [];

      const out: CatalogoItem[] = [];
      let ordenSeed = 1;
      for (const r of rows) {
        const isP3 = r.roleCod === 'P3';
        const isP5 = r.roleCod === 'P5';
        const cod = isP3
          ? `TEC-AUTH-P3-${r.idUser.substring(0, 8).toUpperCase()}`
          : isP5
          ? `TEC-AUTH-P5-${r.idUser.substring(0, 8).toUpperCase()}`
          : `TEC-AUTH-P4-${r.idUser.substring(0, 8).toUpperCase()}`;
        const esp = isP3 ? ['CS_002', 'OBRAS_MAYORES'] : isP5 ? ['COORDINACION_GIM', 'DIAGNOSTICO_MAYOR'] : [];
        const meta: Record<string, any> = {
          email: r.email,
          telefono: r.telCelular ?? null,
          especialidades: esp,
          // Enriquecimiento extra (no rompe CatalogoItem shape al ser metadata JSONB):
          idUserAuth: r.idUser,
          idPersonAuth: r.idPerson,
          roleCod: r.roleCod,
          rolesTecnicos: r.rolesTec || [],
        };
        out.push({
          idCatalogo: -1 * (ordenSeed), // id negativo para indicar "auth virtual" (PK catalogo es positive autoincremental)
          catalogo: TECNICO_MANTENIMIENTO,
          codigo: cod,
          nombre: r.nomLargo,
          descripcion: isP5
            ? 'Coordinador Infraestructura GIM (Auth P5 - Diagnóstico Obras Mayores)'
            : isP3
            ? 'Técnico Especializado (Auth P3 - Grupo Obras / Eléctrico)'
            : 'Técnico UMI Multipropósito (Auth P4)',
          orden: ordenSeed++,
          isActivo: !!r.isActive,
          metadata: meta,
        } as any);
      }
      return out;
    } catch (err) {
      Logger.error(
        `listarTecnicos: cross-schema auth falló. ${(err as any)?.message ?? err}`,
        (err as any)?.stack,
        'MantenimientoService.listarTecnicos',
      );
      return [];
    }
  }

  /**
   * Carga vigente de un técnico. DUAL compatibilidad:
   *   - Si primer parametro es UUID v4 (36 chars) => id_tecnico_asignado.
   *   - Sino => codigo legacy TEC-xxx (responsable_asignado LIKE).
   * Prioridad siempre al nuevo UUID.
   */
  async calcularCargaVigenteTecnico(
    tecnicoCodigoOIdTecnicoAsignado: string,
    fechaReferencia: Date = new Date(),
  ): Promise<number> {
    const codigoOrId = (tecnicoCodigoOIdTecnicoAsignado || '').trim();
    if (!codigoOrId) return 0;

    const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[4-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const esUUID = UUID_V4_RE.test(codigoOrId);

    const qb = this.mantenimientoRepo.createQueryBuilder('s');
    qb.where('s.estado IN (:...estados)', { estados: ESTADOS_CARGA_VIGENTE as any })
      .andWhere("s.area_responsable_actual IN ('UMI','PENDIENTE_CLASIFICACION')")
      .andWhere(
        "(s.fecha_programada IS NULL OR DATE(s.fecha_programada) >= DATE(:ref) OR s.estado IN ('RECIBIDA','ASIGNADA','EN_ANALISIS'))",
        { ref: fechaReferencia.toISOString() },
      );

    if (esUUID) {
      // Nueva columna FK id_tecnico_asignado = auth.user.id_user
      qb.andWhere('s.id_tecnico_asignado = :idTec', { idTec: codigoOrId });
    } else {
      // Codigo legacy TEC-xxx => LIKE sobre responsable_asignado.
      const likePat = '%' + codigoOrId + '%';
      qb.andWhere('s.responsable_asignado LIKE :pat', { pat: likePat });
    }

    return qb.getCount();
  }

  /**
   * Devuelve catalogos (o auths) + carga vigente.
   * Modo dual: carga primero catalog_item legacy; si viene vacio, listarTecnicos()
   * ya trae los desde auth. El for-loop espera objeto con propiedad "codigo" que
   * el mapeo de auth devuelve.
   */
  async listarTecnicosConCargaVigente(incluirInactivos: boolean = false): Promise<Array<CatalogoItem & { cargaVigente: number }>> {
    const tecnicos = await this.listarTecnicos(!incluirInactivos);
    const out = [] as Array<CatalogoItem & { cargaVigente: number }>;
    for (const t of tecnicos) {
      // Preferir calcular carga vigente por idUser (desde metadata auth virtual) si existe.
      const idUserAuth = (t.metadata as any)?.idUserAuth ?? null;
      const carga = t.isActivo
        ? idUserAuth
          ? await this.calcularCargaVigenteTecnico(String(idUserAuth))
          : await this.calcularCargaVigenteTecnico(t.codigo)
        : 0;
      out.push({ ...t, cargaVigente: carga });
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // CRUD legacy catalogo tecnicos -> 410 GONE (nunca mas se edita catalogo)
  // ---------------------------------------------------------------------------

  async crearTecnico(_data: {
    codigo: string;
    nombre: string;
    email?: string;
    telefono?: string;
    especialidades?: string[];
    orden?: number;
    isActivo?: boolean;
  }): Promise<CatalogoItem> {
    throw new GoneException(this.DEPRECATED_MSG_TECNICOS);
  }

  async actualizarTecnico(
    _idCatalogo: number,
    _data: {
      codigo?: string;
      nombre?: string;
      email?: string;
      telefono?: string;
      especialidades?: string[];
      orden?: number;
      isActivo?: boolean;
    },
  ): Promise<CatalogoItem> {
    throw new GoneException(this.DEPRECATED_MSG_TECNICOS);
  }

  async toggleTecnico(_idCatalogo: number): Promise<CatalogoItem> {
    throw new GoneException(this.DEPRECATED_MSG_TECNICOS);
  }

  async eliminarTecnico(_idCatalogo: number): Promise<{ idCatalogo: number; eliminado: boolean }> {
    throw new GoneException(this.DEPRECATED_MSG_TECNICOS);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1733: Reglas escalamiento
  // ---------------------------------------------------------------------------
  async listarReglasEscalamiento(): Promise<CatalogoItem[]> {
    const reglas = await this.catalogoRepo.find({
      where: { catalogo: REGLA_ESCALAMIENTO },
      order: { orden: 'ASC', idCatalogo: 'ASC' },
    });

    try {
      const categorias = await this.catalogoRepo.find({
        where: { catalogo: 'CATEGORIA_SERVICIO' },
        order: { orden: 'ASC', idCatalogo: 'ASC' },
      });
      if (categorias && categorias.length > 0) {
        const catElec = categorias.find((c) => String(c.codigo).toUpperCase() === 'CS_002');
        const otrasCats = categorias.filter((c) => String(c.codigo).toUpperCase() !== 'CS_002');

        for (const r of reglas) {
          const md = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as any;
          let changed = false;

          if (
            r.codigo.startsWith('REG_001_CATEGORIA_') ||
            r.codigo.includes('ELECTRICAS') ||
            md.regla === 'ESPECIALIZACION'
          ) {
            if (catElec) {
              const nuevoCodigo = `REG_001_CATEGORIA_${catElec.idCatalogo}_ELECTRICAS`;
              if (r.codigo !== nuevoCodigo) {
                r.codigo = nuevoCodigo;
                changed = true;
              }
              if (md.idCategoria !== catElec.idCatalogo) {
                md.idCategoria = catElec.idCatalogo;
                md.codCategoriaCS = 'CS_002';
                changed = true;
              }
            }
          } else if (
            r.codigo === 'REG_002_EQUIDAD_OTRAS_7_CATEGORIAS' ||
            md.regla === 'EQUIDAD_DISPONIBILIDAD_CARGA_MENOR'
          ) {
            const idsEsperados = otrasCats.map((c) => c.idCatalogo);
            if (JSON.stringify(md.idsCategorias) !== JSON.stringify(idsEsperados)) {
              md.idsCategorias = idsEsperados;
              changed = true;
            }
          }

          if (changed) {
            r.metadata = md;
            try {
              await this.catalogoRepo.save(r as any);
            } catch {}
          }
        }
      }
    } catch {}

    return reglas;
  }

  async actualizarReglaEscalamiento(
    idCatalogo: number,
    data: { tecnicoCodigo?: string | null; isActivo?: boolean; metadata?: Record<string, any> },
  ): Promise<CatalogoItem> {
    const it = await this.catalogoRepo.findOne({ where: { idCatalogo, catalogo: REGLA_ESCALAMIENTO } });
    if (!it) throw new NotFoundException(`Regla #${idCatalogo} no existe.`);
    if (!it.metadata || typeof it.metadata !== 'object') it.metadata = {};
    if (data.tecnicoCodigo !== undefined) {
      if (data.tecnicoCodigo === null || data.tecnicoCodigo === '') {
        (it.metadata as any).tecnicoCodigo = null;
        (it.metadata as any).tecnicoNombreDisplay = null;
      } else {
        const codigoBuscado = String(data.tecnicoCodigo).trim();
        // 1. Buscar en lista completa de técnicos (catalogo_item + auth virtual P3/P4)
        const todosTecnicos = await this.listarTecnicos(false);
        let tec = todosTecnicos.find(
          (t) => String(t.codigo).trim().toUpperCase() === codigoBuscado.toUpperCase(),
        );
        // 2. Fallback en catalogoRepo directo
        if (!tec) {
          tec = (await this.catalogoRepo.findOne({
            where: { catalogo: TECNICO_MANTENIMIENTO, codigo: codigoBuscado },
          })) as any;
        }
        if (!tec) {
          tec = (await this.catalogoRepo
            .createQueryBuilder('c')
            .where('c.catalogo = :cat AND UPPER(TRIM(c.codigo)) = :cod', {
              cat: TECNICO_MANTENIMIENTO,
              cod: codigoBuscado.toUpperCase(),
            })
            .getOne()) as any;
        }
        if (!tec) throw new BadRequestException(`Técnico ${data.tecnicoCodigo} no existe.`);
        (it.metadata as any).tecnicoCodigo = tec.codigo;
        (it.metadata as any).tecnicoNombreDisplay = tec.nombre;
      }
    }
    if (data.metadata !== undefined && typeof data.metadata === 'object') {
      it.metadata = { ...(it.metadata as any), ...(data.metadata as any) };
    }
    if (data.isActivo !== undefined) it.isActivo = !!data.isActivo;
    (it.metadata as any).fechaModificacion = new Date().toISOString();
    return this.catalogoRepo.save(it);
  }

  // ---------------------------------------------------------------------------
  // Fase 3 Req. #3: Parametrización Visto Bueno (VoBo)
  // ---------------------------------------------------------------------------
  async evaluarSiRequiereVoBo(
    solicitud: {
      idCategoria?: number | null;
      clasificacionMantenimiento?: string | null;
      requiereContratacion?: boolean | null;
      totalEstimadoInsumosCop?: number | null;
      esperaInsumosFlag?: boolean | null;
    },
    contexto?: { totalEstimadoInsumos?: number; hayInsumosNoDisponibles?: boolean },
  ): Promise<boolean> {
    try {
      const voboConfig = await this.getVoBoConfig();
      if (voboConfig.requiereVoBoGlobal) return true;
      if (
        voboConfig.requiereVoBoMantenimientoMayor &&
        String(solicitud.clasificacionMantenimiento || '').toUpperCase() === 'MAYOR'
      ) {
        return true;
      }
      if (voboConfig.requiereVoBoContratacion && Boolean(solicitud.requiereContratacion)) {
        return true;
      }

      // Categorías con VoBo obligatorio (por id o por código)
      const idCat = Number(solicitud.idCategoria);
      if (Number.isInteger(idCat) && idCat > 0) {
        if (
          Array.isArray(voboConfig.categoriasVoBoObligatorio) &&
          voboConfig.categoriasVoBoObligatorio.includes(idCat)
        ) {
          return true;
        }
        try {
          const catItem = await this.catalogoRepo.findOne({
            where: { idCatalogo: idCat, catalogo: 'CATEGORIA_SERVICIO' },
          });
          if (catItem) {
            const cod = (catItem.codigo || '').toUpperCase();
            const codigosVoBo = voboConfig.categoriasCodigosVoBoObligatorio || ['CS_002', 'CS_008'];
            if (codigosVoBo.includes(cod) || cod === 'CS_002' || cod === 'CS_008') {
              return true;
            }
          }
        } catch {}
      }

      // Insumos
      const totalInsumos = contexto?.totalEstimadoInsumos ?? Number(solicitud.totalEstimadoInsumosCop || 0);
      const hayNoDisponibles = contexto?.hayInsumosNoDisponibles ?? Boolean(solicitud.esperaInsumosFlag);
      const montoMinimoRaw = Number(voboConfig.montoMinimoInsumosVoBoCop ?? 0);
      const montoMinimo = Number.isFinite(montoMinimoRaw) ? Math.max(0, montoMinimoRaw) : 0;
      const superaMontoInsumos =
        montoMinimo === 0 ? totalInsumos > 0 : totalInsumos >= montoMinimo;
      if (
        voboConfig.requiereVoBoInsumos &&
        (hayNoDisponibles || superaMontoInsumos)
      ) {
        return true;
      }
    } catch (err: any) {
      console.warn('Error al evaluar si requiere VoBo:', err?.message || err);
    }
    return false;
  }

  async registrarRevisionVoBoTecnico(
    idSolicitud: string,
    body: { concepto: 'FAVORABLE' | 'CON_OBSERVACIONES'; observaciones: string },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const solicitud = await this.findById(idSolicitud);
    if (!solicitud) throw new NotFoundException('Solicitud no encontrada.');

    const vr = await this.validarRolesAsignador(user, solicitud);
    const per = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!vr.permitido && !per.puede) {
      throw new ForbiddenException('No tiene permisos para registrar la revisión técnica de la valoración.');
    }

    const obs = (body.observaciones || '').trim();
    if (!obs || obs.length < 5) {
      throw new BadRequestException('Las observaciones del concepto técnico deben contener al menos 5 caracteres.');
    }
    const concepto = body.concepto === 'CON_OBSERVACIONES' ? 'CON_OBSERVACIONES' : 'FAVORABLE';

    solicitud.requiereVoBo = true;
    const notaConcepto = `[Revisión Técnica - ${concepto}]: ${obs}`;
    solicitud.voboObservaciones = solicitud.voboObservaciones
      ? `${solicitud.voboObservaciones}\n${notaConcepto}`
      : notaConcepto;

    this.pushAsignacion(solicitud, {
      accion: concepto === 'FAVORABLE' ? 'VOBO_REVISION_TECNICA_FAVORABLE' : 'VOBO_REVISION_TECNICA_OBSERVADA',
      motivo: `Concepto técnico previo (${concepto}): ${obs}`,
      clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
      requiereContratacion: solicitud.requiereContratacion,
      user: user as AuthUser,
    });

    return this.mantenimientoRepo.save(solicitud);
  }

  async getVoBoConfig(): Promise<VoBoConfigData> {
    const row = await this.catalogoRepo.findOne({
      where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_VOBO_CONFIG },
    });
    if (!row || !row.metadata || typeof row.metadata !== 'object') {
      return { ...DEFAULT_VOBO_CONFIG };
    }
    return { ...DEFAULT_VOBO_CONFIG, ...(row.metadata as any) };
  }

  async updateVoBoConfig(data: Partial<VoBoConfigData>): Promise<VoBoConfigData> {
    let row = await this.catalogoRepo.findOne({
      where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_VOBO_CONFIG },
    });
    const current = row?.metadata && typeof row.metadata === 'object' ? (row.metadata as any) : DEFAULT_VOBO_CONFIG;
    const merged: VoBoConfigData = {
      ...DEFAULT_VOBO_CONFIG,
      ...current,
      ...data,
      requiereVoBoGlobal: data.requiereVoBoGlobal !== undefined ? Boolean(data.requiereVoBoGlobal) : current.requiereVoBoGlobal,
      requiereVoBoMantenimientoMayor: data.requiereVoBoMantenimientoMayor !== undefined ? Boolean(data.requiereVoBoMantenimientoMayor) : current.requiereVoBoMantenimientoMayor,
      requiereVoBoInsumos: data.requiereVoBoInsumos !== undefined ? Boolean(data.requiereVoBoInsumos) : current.requiereVoBoInsumos,
      requiereVoBoContratacion: data.requiereVoBoContratacion !== undefined ? Boolean(data.requiereVoBoContratacion) : current.requiereVoBoContratacion,
      categoriasVoBoObligatorio: Array.isArray(data.categoriasVoBoObligatorio)
        ? data.categoriasVoBoObligatorio.map(Number).filter(Number.isInteger)
        : (current.categoriasVoBoObligatorio || [48, 54]),
      montoMinimoInsumosVoBoCop: Math.max(0, Number(data.montoMinimoInsumosVoBoCop ?? current.montoMinimoInsumosVoBoCop ?? 0)),
    };

    if (!row) {
      row = this.catalogoRepo.create({
        catalogo: PARAMETRO_UMI,
        codigo: COD_PARAM_VOBO_CONFIG,
        nombre: 'Configuración Parametrizable de Visto Bueno (VoBo) sobre Valoración',
        descripcion: 'Reglas institucionales de exigencia de VoBo previo a ejecución (Fase 3 Req. #3).',
        orden: 120,
        isActivo: true,
        metadata: merged,
      });
    } else {
      row.metadata = merged;
      row.isActivo = true;
    }
    await this.catalogoRepo.save(row);
    return merged;
  }

  // ---------------------------------------------------------------------------
  // EFDS-1737 / RF-INF-008: Configuración de Conformidad y Cierre Automático
  // ---------------------------------------------------------------------------
  async getConformidadConfig(): Promise<ConformidadConfigData> {
    const row = await this.catalogoRepo.findOne({
      where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_CONFORMIDAD_CONFIG },
    });
    if (!row || !row.metadata || typeof row.metadata !== 'object') {
      return { ...DEFAULT_CONFORMIDAD_CONFIG };
    }
    const meta = row.metadata as any;
    return {
      ...DEFAULT_CONFORMIDAD_CONFIG,
      ...meta,
      plazoValor: Math.max(1, Number(meta.plazoValor ?? DEFAULT_CONFORMIDAD_CONFIG.plazoValor)),
      plazoUnidad: meta.plazoUnidad ?? DEFAULT_CONFORMIDAD_CONFIG.plazoUnidad,
      cierreAutomaticoActivo:
        meta.cierreAutomaticoActivo !== undefined
          ? Boolean(meta.cierreAutomaticoActivo)
          : DEFAULT_CONFORMIDAD_CONFIG.cierreAutomaticoActivo,
      estadoDestino: meta.estadoDestino ?? DEFAULT_CONFORMIDAD_CONFIG.estadoDestino,
      intervaloVerificacionSegundos: Math.max(
        10,
        Number(meta.intervaloVerificacionSegundos ?? DEFAULT_CONFORMIDAD_CONFIG.intervaloVerificacionSegundos ?? 60),
      ),
    };
  }

  async updateConformidadConfig(
    data: Partial<ConformidadConfigData>,
    user?: AuthUser,
  ): Promise<ConformidadConfigData> {
    let row = await this.catalogoRepo.findOne({
      where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_CONFORMIDAD_CONFIG },
    });
    const current = await this.getConformidadConfig();
    const merged: ConformidadConfigData = {
      ...current,
      ...data,
      plazoValor: data.plazoValor !== undefined ? Math.max(1, Number(data.plazoValor)) : current.plazoValor,
      plazoUnidad: data.plazoUnidad ?? current.plazoUnidad,
      cierreAutomaticoActivo:
        data.cierreAutomaticoActivo !== undefined
          ? Boolean(data.cierreAutomaticoActivo)
          : current.cierreAutomaticoActivo,
      estadoDestino: data.estadoDestino ?? current.estadoDestino,
      intervaloVerificacionSegundos:
        data.intervaloVerificacionSegundos !== undefined
          ? Math.max(10, Number(data.intervaloVerificacionSegundos))
          : current.intervaloVerificacionSegundos || 60,
    };

    if (!row) {
      row = this.catalogoRepo.create({
        catalogo: PARAMETRO_UMI,
        codigo: COD_PARAM_CONFORMIDAD_CONFIG,
        nombre: 'Configuración de Plazo y Cierre Automático de Conformidad (EFDS-1737 / RF-INF-008)',
        descripcion:
          'Parámetros institucionales del plazo de confirmación del solicitante (días hábiles / horas / minutos para pruebas en vivo) y automatización del cierre tras vencimiento.',
        orden: 60,
        isActivo: true,
        metadata: merged,
      });
    } else {
      row.metadata = merged;
      row.isActivo = true;
    }
    await this.catalogoRepo.save(row);
    this.notifLogger.log(
      `[ConformidadConfig] Parámetros actualizados por ${user?.username || 'admin'}: ${JSON.stringify(merged)}`,
    );
    return merged;
  }

  // ---------------------------------------------------------------------------
  // Fase 3: Parametrización exclusiva de Infraestructura (Umbral ANS + Canales)
  // ---------------------------------------------------------------------------
  async getAlertasAnsConfig(): Promise<AlertasAnsConfigData> {
    try {
      if (!this.catalogoRepo || typeof this.catalogoRepo.findOne !== 'function') {
        return { ...DEFAULT_ALERTAS_ANS_CONFIG };
      }
      const row = await this.catalogoRepo.findOne({
        where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_ALERTAS_ESCALAMIENTO },
      });
      if (
        !row ||
        (row.codigo && row.codigo !== COD_PARAM_ALERTAS_ESCALAMIENTO) ||
        !row.metadata ||
        typeof row.metadata !== 'object'
      ) {
        return { ...DEFAULT_ALERTAS_ANS_CONFIG };
      }
      return normalizarAlertasAnsConfig(row.metadata);
    } catch {
      return { ...DEFAULT_ALERTAS_ANS_CONFIG };
    }
  }

  async getNotificacionesUmiConfig(): Promise<NotificacionesUmiConfigData> {
    try {
      if (!this.catalogoRepo || typeof this.catalogoRepo.findOne !== 'function') {
        return normalizarNotificacionesUmiConfig(DEFAULT_NOTIFICACIONES_UMI_CONFIG);
      }
      const row = await this.catalogoRepo.findOne({
        where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_NOTIFICACIONES_UMI },
      });
      if (
        !row ||
        (row.codigo && row.codigo !== COD_PARAM_NOTIFICACIONES_UMI) ||
        !row.metadata ||
        typeof row.metadata !== 'object'
      ) {
        return normalizarNotificacionesUmiConfig(DEFAULT_NOTIFICACIONES_UMI_CONFIG);
      }
      return normalizarNotificacionesUmiConfig(row.metadata);
    } catch {
      return normalizarNotificacionesUmiConfig(DEFAULT_NOTIFICACIONES_UMI_CONFIG);
    }
  }

  async getNotificacionesYAnsConfig(): Promise<{
    alertasAns: AlertasAnsConfigData;
    notificaciones: NotificacionesUmiConfigData;
    catalogoEventos: typeof CATALOGO_EVENTOS_NOTIFICACION_UMI;
  }> {
    const [alertasAns, notificaciones] = await Promise.all([
      this.getAlertasAnsConfig(),
      this.getNotificacionesUmiConfig(),
    ]);
    return {
      alertasAns,
      notificaciones,
      catalogoEventos: CATALOGO_EVENTOS_NOTIFICACION_UMI,
    };
  }

  async updateNotificacionesYAnsConfig(
    body: {
      alertasAns?: Partial<AlertasAnsConfigData>;
      notificaciones?: Partial<NotificacionesUmiConfigData>;
    },
    user?: AuthUser,
  ): Promise<{
    alertasAns: AlertasAnsConfigData;
    notificaciones: NotificacionesUmiConfigData;
    catalogoEventos: typeof CATALOGO_EVENTOS_NOTIFICACION_UMI;
  }> {
    const actor = user?.email || user?.username || 'admin';
    const ahoraIso = new Date().toISOString();

    let alertasGuardadas = await this.getAlertasAnsConfig();
    if (body?.alertasAns && typeof body.alertasAns === 'object') {
      const mergedAlertas = normalizarAlertasAnsConfig({
        ...alertasGuardadas,
        ...body.alertasAns,
        modificadoPor: actor,
        fechaModificacion: ahoraIso,
      });

      let rowAlertas = await this.catalogoRepo.findOne({
        where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_ALERTAS_ESCALAMIENTO },
      });
      if (!rowAlertas) {
        rowAlertas = this.catalogoRepo.create({
          catalogo: PARAMETRO_UMI,
          codigo: COD_PARAM_ALERTAS_ESCALAMIENTO,
          nombre: 'Configuración de Alertas SLA, Escalamiento por Vencimiento y Emergencias Críticas',
          descripcion: 'Parámetros de prealerta de consumo ANS, escalamiento post-vencimiento y confirmación de emergencias.',
          orden: 125,
          isActivo: true,
          metadata: mergedAlertas,
        });
      } else {
        rowAlertas.metadata = mergedAlertas;
        rowAlertas.isActivo = true;
      }
      await this.catalogoRepo.save(rowAlertas);
      alertasGuardadas = mergedAlertas;
    }

    let notifGuardadas = await this.getNotificacionesUmiConfig();
    if (body?.notificaciones && typeof body.notificaciones === 'object') {
      const mergedEventos = {
        ...notifGuardadas.eventos,
        ...(body.notificaciones.eventos && typeof body.notificaciones.eventos === 'object'
          ? body.notificaciones.eventos
          : {}),
      };
      const mergedNotif = normalizarNotificacionesUmiConfig({
        ...notifGuardadas,
        ...body.notificaciones,
        eventos: mergedEventos,
        modificadoPor: actor,
        fechaModificacion: ahoraIso,
      });

      let rowNotif = await this.catalogoRepo.findOne({
        where: { catalogo: PARAMETRO_UMI, codigo: COD_PARAM_NOTIFICACIONES_UMI },
      });
      if (!rowNotif) {
        rowNotif = this.catalogoRepo.create({
          catalogo: PARAMETRO_UMI,
          codigo: COD_PARAM_NOTIFICACIONES_UMI,
          nombre: 'Configuración de Canales de Notificación de Infraestructura (UMI)',
          descripcion: 'Controla los canales (Correo y campana por defecto, Solo correo o Solo campana) exclusivos de Infraestructura.',
          orden: 127,
          isActivo: true,
          metadata: mergedNotif,
        });
      } else {
        rowNotif.metadata = mergedNotif;
        rowNotif.isActivo = true;
      }
      await this.catalogoRepo.save(rowNotif);
      notifGuardadas = mergedNotif;
    }

    this.notifLogger.log(
      `[NotificacionesYAnsConfig] Parámetros actualizados por ${actor} | umbralANS=${alertasGuardadas.porcentajePrealertaSla}% | notifActivas=${notifGuardadas.activo} | canalDefault=${notifGuardadas.canalPorDefecto}`,
    );

    return {
      alertasAns: alertasGuardadas,
      notificaciones: notifGuardadas,
      catalogoEventos: CATALOGO_EVENTOS_NOTIFICACION_UMI,
    };
  }

  private async resolverPoliticaNotificacion(tipoEvento: string): Promise<PoliticaNotificacionResuelta> {
    const cfg = await this.getNotificacionesUmiConfig();
    return resolverPoliticaNotificacionUmi(cfg, tipoEvento);
  }

  async calcularFechaLimiteConformidad(fechaInicio: Date): Promise<Date> {
    const config = await this.getConformidadConfig();
    const unidad = config.plazoUnidad || 'DIAS_HABILES';
    const valor = Math.max(1, Number(config.plazoValor || 5));

    if (unidad === 'MINUTOS') {
      return new Date(fechaInicio.getTime() + valor * 60 * 1000);
    }
    if (unidad === 'HORAS') {
      return new Date(fechaInicio.getTime() + valor * 3600 * 1000);
    }
    if (unidad === 'DIAS_CALENDARIO') {
      return new Date(fechaInicio.getTime() + valor * 24 * 3600 * 1000);
    }

    // Default: DIAS_HABILES (Lunes a Viernes, saltando fines de semana)
    let diasAgregados = 0;
    const cur = new Date(fechaInicio.getTime());
    while (diasAgregados < valor) {
      cur.setDate(cur.getDate() + 1);
      const diaSemana = cur.getDay(); // 0 = Domingo, 6 = Sábado
      if (diaSemana !== 0 && diaSemana !== 6) {
        diasAgregados++;
      }
    }
    return cur;
  }

  async listarSolicitudesPendientesConformidad(): Promise<any[]> {
    const rows = await this.mantenimientoRepo.find({
      where: { estado: 'COMPLETADA' },
      order: { fechaCierreTecnico: 'DESC' },
    });
    const ahora = new Date();

    return Promise.all(
      rows.map(async (s) => {
        let limite = s.fechaLimiteConformidad ? new Date(s.fechaLimiteConformidad) : null;
        if (!limite && s.fechaCierreTecnico) {
          limite = await this.calcularFechaLimiteConformidad(new Date(s.fechaCierreTecnico));
        }
        const limiteMs = limite ? limite.getTime() : null;
        const ahoraMs = ahora.getTime();
        const vencida = limiteMs !== null ? ahoraMs >= limiteMs : false;
        const diffMs = limiteMs !== null ? limiteMs - ahoraMs : null;

        let tiempoRestanteTexto = 'Sin fecha límite';
        let segundosRestantes = 0;
        let minutosRestantes = 0;
        let horasRestantes = 0;
        let diasRestantes = 0;

        if (diffMs !== null) {
          const totalSeg = Math.floor(Math.abs(diffMs) / 1000);
          segundosRestantes = totalSeg % 60;
          minutosRestantes = Math.floor((totalSeg % 3600) / 60);
          horasRestantes = Math.floor((totalSeg % 86400) / 3600);
          diasRestantes = Math.floor(totalSeg / 86400);

          if (vencida) {
            if (diasRestantes > 0) {
              tiempoRestanteTexto = `Vencida hace ${diasRestantes} d y ${horasRestantes} h`;
            } else if (horasRestantes > 0) {
              tiempoRestanteTexto = `Vencida hace ${horasRestantes} h y ${minutosRestantes} min`;
            } else if (minutosRestantes > 0) {
              tiempoRestanteTexto = `Vencida hace ${minutosRestantes} min y ${segundosRestantes} s`;
            } else {
              tiempoRestanteTexto = `Vencida hace ${segundosRestantes} s`;
            }
          } else {
            if (diasRestantes > 0) {
              tiempoRestanteTexto = `${diasRestantes} d y ${horasRestantes} h restantes`;
            } else if (horasRestantes > 0) {
              tiempoRestanteTexto = `${horasRestantes} h y ${minutosRestantes} min restantes`;
            } else if (minutosRestantes > 0) {
              tiempoRestanteTexto = `${minutosRestantes} min y ${segundosRestantes} s restantes`;
            } else {
              tiempoRestanteTexto = `${segundosRestantes} s restantes`;
            }
          }
        }

        return {
          idSolicitud: s.idSolicitud,
          consecutivo: s.consecutivo,
          solicitanteNombre: s.solicitanteNombre,
          solicitanteEmail: s.solicitanteEmail,
          descripcion: s.descripcion,
          prioridad: s.prioridad,
          responsableCierreDisplay: s.responsableCierreDisplay,
          fechaCierreTecnico: s.fechaCierreTecnico,
          fechaLimiteConformidad: limite,
          vencida,
          segundosRestantes,
          minutosRestantes,
          horasRestantes,
          diasRestantes,
          tiempoRestanteMs: diffMs,
          tiempoRestanteTexto,
        };
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // EFDS-1733: Motor sugerir asignación
  //   AC-01 Eléctricas (48) => regla ESPECIALIZACION obligatoria
  //   AC-02 Resto 7 categorías => EQUIDAD_DISPONIBILIDAD_CARGA_MENOR
  // ---------------------------------------------------------------------------
  async sugerirAsignacion(
    idSolicitud: string,
  ): Promise<{
    regla: 'ESPECIALIZACION' | 'EQUIDAD_DISPONIBILIDAD_CARGA_MENOR' | 'SIN_REGLA';
    idCategoria: number | null;
    sugerido: (CatalogoItem & { cargaVigente: number }) | null;
    obligatorio: boolean;
    opciones: Array<CatalogoItem & { cargaVigente: number }>;
    advertencia?: string;
  }> {
    const solicitud = await this.findById(idSolicitud);
    const idCategoria = solicitud.idCategoria ?? null;
    let regla: 'ESPECIALIZACION' | 'EQUIDAD_DISPONIBILIDAD_CARGA_MENOR' | 'SIN_REGLA' = 'SIN_REGLA';
    let sugerido: (CatalogoItem & { cargaVigente: number }) | null = null;
    let obligatorio = false;
    let advertencia: string | undefined = undefined;

    const opciones = await this.listarTecnicosConCargaVigente();

    if (solicitud.areaResponsableActual === 'TI') {
      return {
        regla: 'SIN_REGLA',
        idCategoria,
        sugerido: null,
        obligatorio: false,
        opciones: [],
        advertencia: 'Las solicitudes de responsabilidad TI se gestionan por remisión a Coordinación TIC, no por este motor de asignación UMI.',
      };
    }

    const esElectrica = await this.esCategoriaElectrica(idCategoria);
    if (esElectrica) {
      // CS_002 Eléctricas y Electrónicas → regla 001 ESPECIALIZACION OBLIGATORIA
      regla = 'ESPECIALIZACION';
      obligatorio = true;
      // Opción A post EFDS-174X: sugerir P3 auth con MENOR carga vigente.
      // Se permite todavía fallback a la regla legacy REG_001 si existe en catalog_item
      // y tiene un tecnicoCodigo que aún matchea con opciones (para data antigua).
      let sugeridoP3: (CatalogoItem & { cargaVigente: number }) | null = null;
      const p3Activos = opciones.filter((t) => {
        const roleCod = String((t.metadata as any)?.roleCod ?? (t as any).roleCod ?? '').toUpperCase();
        const codUpper = String(t.codigo || '').toUpperCase();
        const espList = (t.metadata as any)?.especialidades || (t as any).especialidades || [];
        const esP3 = roleCod === 'P3' || codUpper.includes('P3');
        const esLegacyP3 = espList.includes('CS_002') || codUpper.startsWith('TEC-ELEC') || codUpper.startsWith('TEC-ELC');
        return esP3 || esLegacyP3;
      });
      if (p3Activos.length > 0) {
        const sorted = [...p3Activos].sort((a, b) => {
          if (a.cargaVigente !== b.cargaVigente) return a.cargaVigente - b.cargaVigente;
          return (a.nombre || '').localeCompare(b.nombre || '');
        });
        sugeridoP3 = sorted[0];
      } else {
        const regla001 = await this.catalogoRepo.findOne({
          where: { catalogo: REGLA_ESCALAMIENTO, codigo: 'REG_001_CATEGORIA_48_ELECTRICAS' },
        });
        const codigoTec = regla001 && regla001.metadata ? (regla001.metadata as any).tecnicoCodigo : null;
        if (codigoTec) {
          const encontrado = opciones.find((t) => t.codigo === codigoTec);
          if (encontrado) sugeridoP3 = encontrado;
        }
      }

      if (!sugeridoP3) {
        if (opciones.length === 0) {
          advertencia = 'No hay usuarios con rol P3 (Técnico Eléctrico Especializado) en auth-service. Designa al menos uno desde Gestión Personas > Asignar Roles.';
        } else {
          advertencia = 'Aún no hay técnicos eléctricos P3 activos. Esta categoría requiere obligatoriamente perfil P3.';
        }
      } else {
        sugerido = sugeridoP3;
      }
      return { regla, idCategoria, sugerido, obligatorio, opciones: p3Activos.length > 0 ? p3Activos : opciones, advertencia };
    }

    // AC-02 Resto 7 categorías o idCategoria sin configurar: EQUIDAD
    regla = 'EQUIDAD_DISPONIBILIDAD_CARGA_MENOR';
    obligatorio = false;
    if (opciones.length === 0) {
      advertencia = 'No hay técnicos UMI activos. Designa personas con roles P3 y/o P4 en el módulo Gestión Personas (no en Parámetros UMI).';
    } else {
      const sorted = [...opciones].sort((a, b) => {
        if (a.cargaVigente !== b.cargaVigente) return a.cargaVigente - b.cargaVigente;
        return (a.nombre || '').localeCompare(b.nombre || '');
      });
      sugerido = sorted[0] || null;
    }
    return { regla, idCategoria, sugerido, obligatorio, opciones, advertencia };
  }

  // ---------------------------------------------------------------------------
  // EFDS-1734 RF-INF-005: Asignación (aprobar / rechazar / redistribuir)
  // Guard clause D6: solo SUPER_ADMIN o GESTOR_MANTENIMIENTO pueden ejecutar.
  // Histórico: pushAsignacion añade entry al JSONB asignaciones[] sin overw.
  // ---------------------------------------------------------------------------
  private async validarRolesAsignador(
    user: AuthUser | null | undefined,
    solicitud?: SolicitudMantenimiento | null,
  ): Promise<{ permitido: boolean; errorMsg?: string; ambito: AmbitoTerritorialUsuario }> {
    const ambito = await this.resolverAmbitoTerritorial(user);
    if (!user || !Array.isArray(user.roles) || user.roles.length === 0) {
      return {
        permitido: false,
        errorMsg: 'Usuario autenticado requerido para aprobar/rechazar/redistribuir solicitudes UMI.',
        ambito,
      };
    }

    const normRole = (s: any) => {
      if (s === null || s === undefined) return '';
      if (typeof s === 'string') return s.trim().toUpperCase();
      if (typeof s === 'object') {
        const cands = [s.code, s.codigo, s.role, s.rol, s.name, s.nombre, s.key];
        for (const c of cands) if (typeof c === 'string') { const n = c.trim().toUpperCase(); if (n) return n; }
      }
      return '';
    };
    const userRolesNorm = new Set((user.roles || []).map(normRole).filter(Boolean));

    const tienePermisoCentral =
      userHasPermission(PERMISO_ASIGNAR_SOLICITUD, user) ||
      userRolesNorm.has('SUPER_ADMIN') ||
      userRolesNorm.has('GESTOR_MANTENIMIENTO') ||
      userRolesNorm.has('ADMINISTRADOR_FUNCIONAL') ||
      userRolesNorm.has('ADMINISTRADOR_FUNCIONAL_INFRA') ||
      userRolesNorm.has('ANALISTA_ASIGNADOR_UMI');

    if (tienePermisoCentral) {
      return { permitido: true, ambito };
    }

    // Delegacion territorial (RF-INF-013):
    // Coordinador Administrativo DT o Jefatura Territorial puede gestionar solicitudes de su propia territorial
    if (ambito.esJefaturaTerritorial && ambito.idDireccionTerritorial) {
      if (solicitud && solicitud.idDireccionTerritorial) {
        if (Number(solicitud.idDireccionTerritorial) === Number(ambito.idDireccionTerritorial)) {
          return { permitido: true, ambito };
        } else {
          return {
            permitido: false,
            errorMsg: `No tiene autorización para gestionar solicitudes de otra Dirección Territorial (solicitud DT: ${solicitud.idDireccionTerritorial}, usuario DT: ${ambito.idDireccionTerritorial}).`,
            ambito,
          };
        }
      }
      return { permitido: true, ambito };
    }

    return {
      permitido: false,
      errorMsg: 'Permiso insuficiente. Requiere rol de gestión central UMI o Jefatura Territorial autorizada para su sede regional.',
      ambito,
    };
  }

  private pushAsignacion(
    solicitud: SolicitudMantenimiento,
    args: {
      accion:
        | 'APROBADA_Y_ASIGNADA'
        | 'ESCALAMIENTO_GRAN_ENVERGADURA_GIM'
        | 'APROBADA_REMISION_TI'
        | 'RECHAZADA'
        | 'REDISTRIBUIDA'
        | 'INICIO_VALORACION'
        | 'FINALIZA_VALORACION_CON_DISPONIBLES'
        | 'FINALIZA_VALORACION_EN_ESPERA'
        | 'EXTENSION_SLA_POR_INSUMOS'
        | 'RECEPCION_MATERIALES_Y_PASO_A_EJECUCION'
        | 'RECEPCION_INSUMOS_TECNICO'
        | 'EDICION_VALORACION_POR_ENCARGADO'
        | 'INICIO_EJECUCION_DIRECTA'
        | 'CIERRE_TECNICO'
        | 'CONFORMIDAD_CONFIRMADA'
        | 'CONFORMIDAD_SIN_RESPUESTA'
        | 'CONFORMIDAD_RECHAZADA_Y_REABIERTA'
        | 'VOBO_VALORACION_APROBADO'
        | 'VOBO_VALORACION_OBSERVADO'
        | 'VOBO_REVISION_TECNICA_FAVORABLE'
        | 'VOBO_REVISION_TECNICA_OBSERVADA'
        | 'VINCULACION_TRAMITE_CONTRACTUAL'
        | 'CIERRE_POR_FALTA_DE_INSUMOS'
        | 'CIERRE_TECNICO_CONTRATACION_VALIDADO';
      tecnicoCodigo?: string | null;
      tecnicoNombreDisplay?: string | null;
      idTecnicoAsignado?: string | null;
      motivo?: string | null;
      observaciones?: string | null;
      clasificacionMantenimiento?: 'MENOR' | 'MAYOR';
      requiereContratacion?: boolean;
      anexoNombre?: string | null;
      anexoUrl?: string | null;
      user: AuthUser;
    },
  ): void {
    const historial = Array.isArray(solicitud.asignaciones) ? solicitud.asignaciones : [];
    const entry: Record<string, any> = {
      id:
        typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID === 'function'
          ? (crypto as any).randomUUID()
          : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
      fecha: new Date().toISOString(),
      accion: args.accion,
      tecnico_codigo: args.tecnicoCodigo ?? null,
      tecnico_nombre_display: args.tecnicoNombreDisplay ?? null,
      id_tecnico_asignado: args.idTecnicoAsignado ?? null,
      motivo: args.motivo ?? null,
      observaciones: args.observaciones ?? null,
      usuario_id: args.user.userId ?? null,
      usuario_nombre: args.user.name ?? null,
      usuario_email: args.user.email ?? null,
      usuario_cargo: args.user.cargo ?? null,
      usuario_roles: Array.isArray(args.user.roles) ? args.user.roles.join(',') : null,
    };
    if (args.clasificacionMantenimiento !== undefined) {
      entry.clasificacion_mantenimiento = args.clasificacionMantenimiento;
    }
    if (args.requiereContratacion !== undefined) {
      entry.requiere_contratacion = args.requiereContratacion;
    }
    if (args.anexoNombre) {
      entry.anexo_nombre = args.anexoNombre;
    }
    if (args.anexoUrl) {
      entry.anexo_url = args.anexoUrl;
    }
    historial.push(entry);
    solicitud.asignaciones = historial;
  }

  private readonly UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  private readonly TEC_AUTH_VIRTUAL_RE = /^TEC-AUTH-(P3|P4|P5)-([0-9A-F]{8})$/i;

  private async resolverTecnicoActivo(
    identificador: string,
  ): Promise<CatalogoItem & { idTecnicoAsignado?: string | null; roleCod?: string | null }> {
    const id = (identificador || '').trim();
    if (!id) {
      throw new BadRequestException('Identificador técnico es obligatorio para asignar / redistribuir (UUID id_user auth o código legacy TEC-xxx).');
    }
    const esUuid = this.UUID_RE.test(id);

    // (a) Código virtual TEC-AUTH-Px-UUID8 generado por listarTecnicos() cross-schema auth virtual.
    //     Extraemos prefijo 8 hex y buscamos auth.user id_user LIKE 'prefijo%'. Coincidencia única asegurada
    //     por UUID entropía 2^32 suficiente; si hay colisión (improbable) escogemos el Px correcto.
    const virtualMatch = this.TEC_AUTH_VIRTUAL_RE.exec(id);
    if (virtualMatch && !esUuid) {
      try {
        const esperadoRole = virtualMatch[1].toUpperCase(); // P3, P4 o P5
        const prefijoHex = virtualMatch[2].toLowerCase();   // 8 hex de uuid
        const sqlAuth = `
          SELECT u.id_user  AS "idUser",
                 u.is_active AS "isActive",
                 u.username  AS email,
                 p.id_person AS "idPerson",
                 p.nom_largo AS "nomLargo",
                 MAX(CASE WHEN r.code='TECNICO_ELECTRICO_ESPECIALIZADO' THEN 'P3'
                          WHEN r.code='TECNICO_UMI_MULTIPROPOSITO' THEN 'P4'
                          WHEN r.code='ADMINISTRADOR_FUNCIONAL_INFRA' THEN 'P5'
                          ELSE NULL END) AS "roleCod"
            FROM auth."user" u
            JOIN auth.personas p ON p.id_person = u.id_person
            JOIN auth.user_roles ur ON ur.id_user = u.id_user
            JOIN auth.role r ON r.id = ur.id_rol
           WHERE LOWER(substring(u.id_user::text from 1 for 8)) = $1
             AND r.code IN ('TECNICO_ELECTRICO_ESPECIALIZADO','TECNICO_UMI_MULTIPROPOSITO','ADMINISTRADOR_FUNCIONAL_INFRA')
           GROUP BY u.id_user, u.is_active, u.username, p.id_person, p.nom_largo
           ORDER BY (CASE WHEN MAX(CASE WHEN r.code='TECNICO_ELECTRICO_ESPECIALIZADO' THEN 'P3'
                                        WHEN r.code='TECNICO_UMI_MULTIPROPOSITO' THEN 'P4'
                                        WHEN r.code='ADMINISTRADOR_FUNCIONAL_INFRA' THEN 'P5' END) = $2 THEN 0 ELSE 1 END)
           LIMIT 2;
        `;
        const rows = await this.dataSource.query(sqlAuth, [prefijoHex, esperadoRole]);
        if (!Array.isArray(rows) || rows.length === 0) {
          throw new BadRequestException(
            `Código virtual ${id} no coincide con ningún usuario auth-service con roles P3/P4/P5. Prefijo UUID ${prefijoHex} sin match.`
          );
        }
        const r = rows.find((x: any) => String(x.roleCod).toUpperCase() === esperadoRole) || rows[0];
        if (!r.isActive) {
          throw new BadRequestException(
            `Técnico virtual ${id} (${String(r.nomLargo || r.email || 's/n')}) está INACTIVO en auth-service.`
          );
        }
        const roleCod = String(r.roleCod).toUpperCase();
        const nombreDisplay = String(r.nomLargo || r.email || 'Sin nombre');
        const virtual: any = {
          idCatalogo: -Math.floor(Math.random() * 999999) - 1,
          catalogo: TECNICO_MANTENIMIENTO,
          codigo: id,
          nombre: nombreDisplay,
          orden: 0,
          isActivo: true,
          descripcion: `Técnico UMI desde auth-service. Perfil ${roleCod}.`,
          metadata: {
            idUserAuth: String(r.idUser),
            idPersonAuth: String(r.idPerson),
            email: String(r.email || ''),
            roleCod,
            desdeAuth: true,
            codigoVirtualOriginal: id,
          },
        };
        virtual.idTecnicoAsignado = String(r.idUser);
        virtual.roleCod = roleCod;
        return virtual;
      } catch (errV: any) {
        if (errV instanceof BadRequestException) throw errV;
        throw new BadRequestException(
          `No se pudo resolver técnico virtual ${id} desde auth-service. ${errV?.message || ''}`
        );
      }
    }

    if (esUuid) {
      try {
        const sqlAuth = `
          SELECT u.id_user  AS "idUser",
                 u.is_active AS "isActive",
                 u.username  AS email,
                 p.id_person AS "idPerson",
                 p.nom_largo AS "nomLargo",
                 MAX(CASE WHEN r.code='TECNICO_ELECTRICO_ESPECIALIZADO' THEN 'P3'
                          WHEN r.code='TECNICO_UMI_MULTIPROPOSITO' THEN 'P4'
                          WHEN r.code='ADMINISTRADOR_FUNCIONAL_INFRA' THEN 'P5'
                          ELSE NULL END) AS "roleCod"
            FROM auth."user" u
            JOIN auth.personas p ON p.id_person = u.id_person
            JOIN auth.user_roles ur ON ur.id_user = u.id_user
            JOIN auth.role r ON r.id = ur.id_rol
           WHERE u.id_user = $1::uuid
             AND r.code IN ('TECNICO_ELECTRICO_ESPECIALIZADO','TECNICO_UMI_MULTIPROPOSITO','ADMINISTRADOR_FUNCIONAL_INFRA')
           GROUP BY u.id_user, u.is_active, u.username, p.id_person, p.nom_largo
           LIMIT 1;
        `;
        const rows = await this.dataSource.query(sqlAuth, [id]);
        if (!rows || rows.length !== 1 || !rows[0].roleCod) {
          throw new BadRequestException(
            `Usuario UUID ${id} no existe o no tiene roles P3/P4/P5 UMI válidos para ser técnico o responsable asignable.`,
          );
        }
        const r = rows[0];
        if (!r.isActive) {
          throw new BadRequestException(
            `Usuario UUID ${id} (${String(r.nomLargo || r.email || 's/n')}) está INACTIVO en auth-service. No se puede asignar.`,
          );
        }
        const roleCod = String(r.roleCod);
        const codigoVirtual = roleCod === 'P3' ? 'P3-ELECTRICO' : roleCod === 'P5' ? 'P5-COORDINADOR' : 'P4-MULTIPROPOSITO';
        const nombreDisplay = String(r.nomLargo || r.email || 'Sin nombre');
        const virtual: any = {
          idCatalogo: -Math.floor(Math.random() * 999999) - 1,
          catalogo: TECNICO_MANTENIMIENTO,
          codigo: codigoVirtual,
          nombre: nombreDisplay,
          orden: 0,
          isActivo: true,
          descripcion: `Técnico UMI desde auth-service. Perfil ${roleCod}.`,
          metadata: {
            idUserAuth: String(r.idUser),
            idPersonAuth: String(r.idPerson),
            email: String(r.email || ''),
            roleCod,
            desdeAuth: true,
          },
        };
        virtual.idTecnicoAsignado = String(r.idUser);
        virtual.roleCod = roleCod;
        return virtual;
      } catch (errAuth: any) {
        if (errAuth instanceof BadRequestException) throw errAuth;
        throw new BadRequestException(
          `No se pudo resolver técnico UUID ${id} desde auth-service. ${errAuth?.message || ''}`,
        );
      }
    }

    const tec = await this.catalogoRepo.findOne({
      where: { catalogo: TECNICO_MANTENIMIENTO, codigo: id },
    });
    if (!tec) {
      throw new BadRequestException(`Técnico código ${id} no existe en catálogo legacy ni es UUID auth válido.`);
    }
    if (!tec.isActivo) {
      throw new BadRequestException(`Técnico ${id} está inactivo. No se puede asignar o redistribuir a un técnico inactivo.`);
    }
    const md = (tec.metadata && typeof tec.metadata === 'object') ? (tec.metadata as any) : {};
    (tec as any).idTecnicoAsignado = md.idUserAuth || (Array.isArray(md.usuarioIdsAutorizados) ? md.usuarioIdsAutorizados[0] : null) || null;
    (tec as any).roleCod = md.roleCod || null;
    return tec as any;
  }

  async aprobarYAsignar(
    idSolicitud: string,
    args: {
      tecnicoCodigo?: string | null;
      idTecnicoAsignado?: string | null;
      observaciones?: string | null;
      clasificacionMantenimiento?: 'MENOR' | 'MAYOR';
      requiereContratacion?: boolean;
      modalidadEjecutorTerritorial?: 'CUADRILLA_CENTRAL_COMISION' | 'PROVEEDOR_LOCAL_CONTRATADO' | 'PERSONAL_PLANTA_TERRITORIAL';
      proveedorLocalNombre?: string | null;
      proveedorLocalNit?: string | null;
      ordenCompraContratoLocal?: string | null;
      fechaProgramada?: string | null;
    },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento & { __meta?: { warning?: string } }> {
    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) throw new ForbiddenException(vrUser.errorMsg);
    const solicitud = await this.findById(idSolicitud);
    const vr = await this.validarRolesAsignador(user, solicitud);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);

    const esTI = (solicitud.areaResponsableActual || '').toUpperCase() === 'TI';
    const esProveedorLocal = args.modalidadEjecutorTerritorial === 'PROVEEDOR_LOCAL_CONTRATADO';
    const idTecnicoIdent = String(
      (args.idTecnicoAsignado && String(args.idTecnicoAsignado).trim()) || (args.tecnicoCodigo || '').trim() || '',
    ).trim();

    if (args.clasificacionMantenimiento) {
      solicitud.clasificacionMantenimiento = args.clasificacionMantenimiento;
    }
    if (args.requiereContratacion !== undefined) {
      solicitud.requiereContratacion = Boolean(args.requiereContratacion);
    }
    if (solicitud.clasificacionMantenimiento === 'MAYOR' || solicitud.requiereContratacion) {
      solicitud.requiereVoBo = true;
    }

    // EFDS-2437 / RF-INF-012: Si es Gran Envergadura (MAYOR), se escala al Coordinador GIM
    const esEscalamientoMayor = solicitud.clasificacionMantenimiento === 'MAYOR';
    // RF-INF-012 Criterio 3: Gran envergadura con riesgo (o prioridad URGENTE/EMERGENCIA) = emergencia con alarma crítica
    const implicaRiesgoEmergencia =
      Boolean(solicitud.esEmergenciaCritica) ||
      ['EMERGENCIA', 'URGENTE', 'ALTA'].includes(String(solicitud.prioridad || '').toUpperCase());

    if (esEscalamientoMayor && implicaRiesgoEmergencia) {
      solicitud.esEmergenciaCritica = true;
    }

    // EFDS-1734: Validar estado permitido para primera aprobación (no permite N veces sobre ASIGNADA).
    // Si la solicitud ya fue aprobada y asignada, para cambiar técnico usar REDISTRIBUIR.
    const ESTADOS_PERMITIDOS_APROBAR = esTI
      ? ['RECIBIDA', 'PENDIENTE_APROBACION', 'EN_ANALISIS']
      : ['RECIBIDA', 'EN_ANALISIS', 'PENDIENTE_CLASIFICACION', 'PENDIENTE_APROBACION'];
    if (!ESTADOS_PERMITIDOS_APROBAR.includes(solicitud.estado || '')) {
      throw new ConflictException(
        esTI
          ? `Solo se puede aprobar la remisión a TI en estados RECIBIDA, PENDIENTE_APROBACION o EN_ANALISIS. Estado actual: ${solicitud.estado}. Para reasignar técnico utilice Redistribuir.`
          : `Solo se puede aprobar y asignar la primera vez en estados: ${ESTADOS_PERMITIDOS_APROBAR.join(', ')}. Estado actual: ${solicitud.estado}. Para cambiar técnico responsable utilice Redistribuir (acción permitida).`,
      );
    }

    if (!esTI && !esProveedorLocal && !idTecnicoIdent) {
      throw new BadRequestException('Identificador técnico obligatorio para asignar. Enviar idTecnicoAsignado (UUID auth P3/P4) o tecnicoCodigo legacy.');
    }

    let warning: string | undefined = undefined;
    let tec: (CatalogoItem & { idTecnicoAsignado?: string | null; roleCod?: string | null }) | null = null;

    if (esTI) {
      solicitud.estado = 'REMITIDA_TI';
      solicitud.responsableAsignado = 'Oficina de Tecnologías de la Información (TI)';
      solicitud.idTecnicoAsignado = undefined;
      solicitud.motivoRechazo = undefined;
      if (Array.isArray(solicitud.remisiones) && solicitud.remisiones.length > 0) {
        const ultima = solicitud.remisiones[solicitud.remisiones.length - 1];
        if (ultima && typeof ultima === 'object') {
          ultima.estado_remision = 'CONFIRMADA_RECEPCION_TI';
          ultima.fecha_confirmacion_recepcion = new Date().toISOString();
          ultima.usuario_confirma_recepcion_id = (user as AuthUser)?.userId ?? null;
          ultima.usuario_confirma_recepcion_email = (user as AuthUser)?.email ?? null;
        }
      }
      this.pushAsignacion(solicitud, {
        accion: 'APROBADA_REMISION_TI',
        tecnicoCodigo: null,
        tecnicoNombreDisplay: null,
        idTecnicoAsignado: null,
        motivo: 'Confirmación de recepción de la remisión por la Oficina TI. Flujo interno TIC a partir de este punto.',
        observaciones: args.observaciones ?? null,
        clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
        requiereContratacion: solicitud.requiereContratacion,
        user: user as AuthUser,
      });
    } else if (esProveedorLocal) {
      solicitud.estado = 'ASIGNADA';
      solicitud.responsableAsignado = args.proveedorLocalNombre
        ? `Proveedor Local · ${args.proveedorLocalNombre}`
        : 'Proveedor Local Contratado';
      solicitud.idTecnicoAsignado = undefined;
      solicitud.motivoRechazo = undefined;

      this.pushAsignacion(solicitud, {
        accion: 'APROBADA_Y_ASIGNADA',
        tecnicoCodigo: null,
        tecnicoNombreDisplay: args.proveedorLocalNombre || 'Proveedor Local',
        idTecnicoAsignado: null,
        motivo: `Asignación a proveedor local contratado (RF-INF-013): ${args.proveedorLocalNombre || 'S/N'}${args.ordenCompraContratoLocal ? ` - Contrato/OC: ${args.ordenCompraContratoLocal}` : ''}`,
        observaciones: args.observaciones ?? null,
        clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
        requiereContratacion: solicitud.requiereContratacion,
        user: user as AuthUser,
      });
    } else {
      tec = await this.resolverTecnicoActivo(idTecnicoIdent);
      // EFDS-2437 Criterio 4: El escalamiento al Coordinador GIM queda registrado como estado del flujo (ESCALADA_GIM)
      solicitud.estado = esEscalamientoMayor ? 'ESCALADA_GIM' : 'ASIGNADA';
      solicitud.responsableAsignado = `${tec.codigo} · ${tec.nombre}`;
      if (tec.idTecnicoAsignado) solicitud.idTecnicoAsignado = tec.idTecnicoAsignado;
      solicitud.motivoRechazo = undefined;

      if (await this.esCategoriaElectrica(solicitud.idCategoria)) {
        const roleCod = String(tec.roleCod || '').toUpperCase();
        const codUpper = String(tec.codigo || '').toUpperCase();
        const espList = Array.isArray((tec as any).metadata?.especialidades) ? (tec as any).metadata.especialidades : [];
        const esP3 =
          roleCod === 'P3' ||
          codUpper.includes('P3') ||
          espList.includes('CS_002') ||
          codUpper.startsWith('TEC-ELEC') ||
          codUpper.startsWith('TEC-ELC');
        if (!esP3) {
          const regla001 = await this.catalogoRepo.findOne({
            where: { catalogo: REGLA_ESCALAMIENTO, codigo: 'REG_001_CATEGORIA_48_ELECTRICAS' },
          });
          const esperadoCodigo =
            regla001?.metadata && typeof regla001.metadata === 'object' ? (regla001.metadata as any).tecnicoCodigo : null;
          warning =
            '⚠️ Aprobación manual: categoría CS_002 Eléctricas requiere perfil P3. Técnico asignado: ' +
            (tec.roleCod ? `rol=${tec.roleCod} · ` : '') +
            tec.codigo +
            (esperadoCodigo ? ` (sugerencia regla REG_001: ${String(esperadoCodigo).trim()})` : '') +
            '. Queda registrado en auditoría.';
        }
      }

      this.pushAsignacion(solicitud, {
        accion: esEscalamientoMayor ? 'ESCALAMIENTO_GRAN_ENVERGADURA_GIM' : 'APROBADA_Y_ASIGNADA',
        tecnicoCodigo: tec.codigo,
        tecnicoNombreDisplay: tec.nombre,
        idTecnicoAsignado: tec.idTecnicoAsignado ?? null,
        motivo: esEscalamientoMayor
          ? `Requerimiento clasificado como Gran Envergadura (Mantenimiento Mayor). Escalado a Coordinación GIM y asignado técnico para diagnóstico previo.`
          : null,
        observaciones: args.observaciones ?? null,
        clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
        requiereContratacion: solicitud.requiereContratacion,
        user: user as AuthUser,
      });
    }

    if (args.fechaProgramada && String(args.fechaProgramada).trim()) {
      const rawFecha = String(args.fechaProgramada).trim();
      const datePart = rawFecha.split('T')[0];
      const parts = datePart.split('-');
      if (parts.length === 3) {
        const [year, month, day] = parts.map(Number);
        const hoyInicio = new Date();
        hoyInicio.setHours(0, 0, 0, 0);
        const max15Dias = new Date(hoyInicio);
        max15Dias.setDate(max15Dias.getDate() + 15);
        max15Dias.setHours(23, 59, 59, 999);
        const progDate = new Date(year, month - 1, day, 0, 0, 0);
        if (progDate < hoyInicio) {
          throw new BadRequestException('La fecha programada no puede ser anterior a la fecha actual.');
        }
        if (progDate > max15Dias) {
          throw new BadRequestException('La fecha programada no puede superar el límite máximo de 15 días calendario a futuro.');
        }
        solicitud.fechaProgramada = datePart;
      }
    }

    // Persistir modalidad de ejecución territorial si aplica (RF-INF-013)
    if (solicitud.idDireccionTerritorial || args.modalidadEjecutorTerritorial) {
      try {
        const ejecRepo = this.getEjecucionTerritorialRepo();
        let ejec = await ejecRepo.findOne({ where: { idSolicitud: solicitud.idSolicitud } });
        if (!ejec) {
          ejec = ejecRepo.create({
            idSolicitud: solicitud.idSolicitud,
            modalidadEjecutorTerritorial: args.modalidadEjecutorTerritorial || 'CUADRILLA_CENTRAL_COMISION',
            proveedorLocalNombre: args.proveedorLocalNombre || null,
            proveedorLocalNit: args.proveedorLocalNit || null,
            ordenCompraContratoLocal: args.ordenCompraContratoLocal || null,
          });
        } else {
          if (args.modalidadEjecutorTerritorial) ejec.modalidadEjecutorTerritorial = args.modalidadEjecutorTerritorial;
          if (args.proveedorLocalNombre !== undefined) ejec.proveedorLocalNombre = args.proveedorLocalNombre;
          if (args.proveedorLocalNit !== undefined) ejec.proveedorLocalNit = args.proveedorLocalNit;
          if (args.ordenCompraContratoLocal !== undefined) ejec.ordenCompraContratoLocal = args.ordenCompraContratoLocal;
        }
        await ejecRepo.save(ejec);
        solicitud.ejecucionTerritorial = ejec;
      } catch (errEjec: any) {
        this.loggerFindAll.warn(`No se pudo persistir ejecucion territorial: ${errEjec?.message || errEjec}`);
      }
    }

    const saved = await this.mantenimientoRepo.save(solicitud);
    await this.notificarAlSolicitante(saved, {
      tipo: 'SOLICITUD_ASIGNADA',
      titulo: `Solicitud #${saved.consecutivo} asignada`,
      mensaje: `Se ha asignado el técnico ${saved.responsableAsignado ?? 'responsable'} para atender tu solicitud.`,
      icono: 'UserCheck',
      color: '#4338ca',
      prioridad: 'Media',
      textoAccion: 'Ver solicitud',
      emailSubject: `[UMI] Solicitud #${saved.consecutivo} asignada a técnico`,
      emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#4338ca">Solicitud Asignada</h3>
<p style="margin:0 0 8px">Tu solicitud <strong>#${saved.consecutivo}</strong> ha sido aprobada y asignada a <strong>${saved.responsableAsignado ?? 'un técnico'}</strong>.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(saved)}" style="display:inline-block;padding:6px 14px;background:#4338ca;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud</a></p>
</div>`,
    });
    if (saved.areaResponsableActual !== 'TI' && saved.responsableAsignado) {
      const esMayor = saved.clasificacionMantenimiento === 'MAYOR';
      await this.notificarTecnicoAsignado(saved, {
        tipo: 'SOLICITUD_ASIGNADA_TECNICO',
        titulo: esMayor
          ? `Mantenimiento Mayor asignado para Diagnóstico #${saved.consecutivo}`
          : `Nueva solicitud asignada #${saved.consecutivo}`,
        mensaje: esMayor
          ? `Se te ha asignado la solicitud de Mantenimiento Mayor #${saved.consecutivo} para realizar el diagnóstico técnico y trámite precontractual. Descripción: ${saved.descripcion}`
          : `Se te ha asignado la solicitud de mantenimiento #${saved.consecutivo}. Descripción: ${saved.descripcion}`,
        icono: esMayor ? 'FileText' : 'Wrench',
        color: esMayor ? '#7c3aed' : '#4338ca',
        prioridad: esMayor ? 'Alta' : 'Media',
        textoAccion: esMayor ? 'Diagnóstico técnico' : 'Gestionar solicitud',
        emailSubject: esMayor
          ? `[UMI] Mantenimiento Mayor asignado para Diagnóstico: Solicitud #${saved.consecutivo}`
          : `[UMI] Tarea asignada: Solicitud #${saved.consecutivo}`,
        emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:${esMayor ? '#7c3aed' : '#4338ca'}">${esMayor ? 'Mantenimiento Mayor - Diagnóstico Requerido' : 'Nueva solicitud asignada'}</h3>
<p style="margin:0 0 8px">Has sido asignado a la solicitud <strong>#${saved.consecutivo}</strong>${esMayor ? ' clasificada como <strong>Mantenimiento Mayor</strong> (requiere diagnóstico para proceso de contratación).' : '.'}</p>
<p style="margin:0 0 8px"><strong>Descripción:</strong> ${saved.descripcion}</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(saved)}" style="display:inline-block;padding:6px 14px;background:${esMayor ? '#7c3aed' : '#4338ca'};color:#fff;border-radius:6px;text-decoration:none">${esMayor ? 'Abrir para diagnóstico técnico' : 'Abrir para valoración'}</a></p>
</div>`,
      });
    }
    if (saved.esEmergenciaCritica && !saved.emergenciaConfirmada) {
      try {
        await this.notificarEmergenciaCritica(saved);
      } catch (errCritica: any) {
        this.notifLogger.warn(`[EmergenciaCritica] Error enviando notificaciones para #${saved.consecutivo}: ${errCritica?.message || errCritica}`);
      }
    }
    if (warning) (saved as any).__meta = { warning };
    return saved as any;
  }

  async registrarVoBo(
    idSolicitud: string,
    body: {
      aprobado?: boolean;
      voboAprobado?: boolean;
      observaciones?: string | null;
      voboObservaciones?: string | null;
      anexoNombre?: string | null;
      anexoUrl?: string | null;
    },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) throw new ForbiddenException(vrUser.errorMsg);
    const solicitud = await this.findById(idSolicitud);
    const vr = await this.validarRolesAsignador(user, solicitud);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);

    const aprobadoFinal = body.aprobado !== undefined ? Boolean(body.aprobado) : (body.voboAprobado !== undefined ? Boolean(body.voboAprobado) : true);
    const observacionesFinal = body.observaciones ?? body.voboObservaciones ?? null;
    const anexoNombreFinal = body.anexoNombre ? String(body.anexoNombre).trim() || null : null;
    const anexoUrlFinal = body.anexoUrl ? String(body.anexoUrl).trim() || null : null;

    solicitud.requiereVoBo = true;
    solicitud.voboAprobado = aprobadoFinal;
    solicitud.voboObservaciones = observacionesFinal;
    solicitud.voboUsuarioId = userIdUuidOrNull((user as any)?.userId) ?? undefined;
    solicitud.voboFecha = new Date();

    this.pushAsignacion(solicitud, {
      accion: aprobadoFinal ? 'VOBO_VALORACION_APROBADO' : 'VOBO_VALORACION_OBSERVADO',
      motivo: observacionesFinal ?? (aprobadoFinal ? 'Visto Bueno aprobado por coordinación / encargado UMI' : 'Valoración técnica observada'),
      observaciones: anexoNombreFinal ? `Soporte adjunto: ${anexoNombreFinal}` : null,
      clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
      requiereContratacion: solicitud.requiereContratacion,
      anexoNombre: anexoNombreFinal,
      anexoUrl: anexoUrlFinal,
      user: user as AuthUser,
    });

    const saved = await this.mantenimientoRepo.save(solicitud);

    if (saved.idTecnicoAsignado) {
      await this.notificarTecnicoAsignado(saved, {
        tipo: aprobadoFinal ? 'VOBO_VALORACION_APROBADO' : 'VOBO_VALORACION_OBSERVADO',
        titulo: aprobadoFinal ? `VoBo Aprobado #${saved.consecutivo}` : `VoBo Observado #${saved.consecutivo}`,
        mensaje: aprobadoFinal
          ? `La valoración técnica para la solicitud #${saved.consecutivo} ha recibido el visto bueno.`
          : `La valoración para la solicitud #${saved.consecutivo} ha sido observada: ${observacionesFinal || 'Favor verificar'}.`,
        icono: aprobadoFinal ? 'CheckCircle2' : 'AlertTriangle',
        color: aprobadoFinal ? '#059669' : '#d97706',
        prioridad: 'Media',
        emailSubject: `[UMI] Visto Bueno ${aprobadoFinal ? 'Aprobado' : 'Observado'} - Solicitud #${saved.consecutivo}`,
        emailHtml: `<div style="font-family:Segoe UI,sans-serif;max-width:600px">
<h3>Visto Bueno ${aprobadoFinal ? 'Aprobado' : 'Observado'}</h3>
<p>La valoración técnica de la solicitud <strong>#${saved.consecutivo}</strong> ha sido ${aprobadoFinal ? 'aprobada con visto bueno' : 'observada por la coordinación'}.</p>
${observacionesFinal ? `<p><strong>Observaciones:</strong> ${observacionesFinal}</p>` : ''}
${anexoNombreFinal ? `<p><strong>Soporte documental adjunto:</strong> ${anexoNombreFinal}</p>` : ''}
</div>`,
      });
    }

    return saved;
  }

  async registrarVoBoCierreDt(
    idSolicitud: string,
    dto: RegistrarVoBoCierreDtDto,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const solicitud = await this.findById(idSolicitud);
    if (!solicitud) throw new NotFoundException('Solicitud no encontrada.');

    const ambito = await this.resolverAmbitoTerritorial(user);
    if (!ambito.esCentral) {
      if (!ambito.idDireccionTerritorial || Number(ambito.idDireccionTerritorial) !== Number(solicitud.idDireccionTerritorial)) {
        throw new ForbiddenException('Solo la Dirección Territorial correspondiente puede registrar el VoBo de cierre.');
      }
    }

    const ejecRepo = this.getEjecucionTerritorialRepo();
    let ejec = await ejecRepo.findOne({ where: { idSolicitud: solicitud.idSolicitud } });
    if (!ejec) {
      ejec = ejecRepo.create({
        idSolicitud: solicitud.idSolicitud,
        modalidadEjecutorTerritorial: 'CUADRILLA_CENTRAL_COMISION',
      });
    }

    const aprobadoVal = dto.aprobado !== undefined ? Boolean(dto.aprobado) : Boolean(dto.voboCierreDtAprobado);
    const observacionesVal = (dto.observaciones || dto.voboCierreDtObservaciones || '').trim() || null;

    ejec.voboCierreDtAprobado = aprobadoVal;
    ejec.voboCierreDtUsuarioId = user?.userId || null;
    ejec.voboCierreDtUsuario = (user?.name || user?.email || 'Usuario DT').trim();
    ejec.voboCierreDtFecha = new Date();
    ejec.voboCierreDtObservaciones = observacionesVal;

    await ejecRepo.save(ejec);
    solicitud.ejecucionTerritorial = ejec;

    this.pushAsignacion(solicitud, {
      accion: aprobadoVal ? 'VOBO_VALORACION_APROBADO' : 'VOBO_VALORACION_OBSERVADO',
      motivo: `VoBo de Cierre Técnico DT (${dto.aprobado ? 'CONFORME' : 'CON OBSERVACIONES'}): ${dto.observaciones || 'Sin observaciones'}`,
      tecnicoNombreDisplay: ejec.voboCierreDtUsuario,
      user: user as AuthUser,
    });

    await this.mantenimientoRepo.save(solicitud);
    return solicitud;
  }

  async rechazar(
    idSolicitud: string,
    args: { motivo: string; observaciones?: string | null },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const motivo = (args.motivo || '').trim();
    if (motivo.length === 0) {
      throw new BadRequestException('Motivo de rechazo es obligatorio y no puede estar vacío.');
    }
    if (motivo.length < 10) {
      throw new BadRequestException('Motivo de rechazo requiere al menos 10 caracteres.');
    }

    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) throw new ForbiddenException(vrUser.errorMsg);
    const solicitud = await this.findById(idSolicitud);
    const vr = await this.validarRolesAsignador(user, solicitud);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);
    const esTI = (solicitud.areaResponsableActual || '').toUpperCase() === 'TI';

    // EFDS-1734: Rechazo solo tiene sentido pre-aprobación.
    const ESTADOS_PERMITIDOS_RECHAZAR = esTI
      ? ['PENDIENTE_APROBACION', 'EN_ANALISIS']
      : ['RECIBIDA', 'EN_ANALISIS', 'PENDIENTE_CLASIFICACION', 'PENDIENTE_APROBACION'];
    if (!ESTADOS_PERMITIDOS_RECHAZAR.includes(solicitud.estado || '')) {
      throw new ConflictException(
        `Solo se puede rechazar en estados previos a la aprobación: ${ESTADOS_PERMITIDOS_RECHAZAR.join(', ')}. Estado actual: ${solicitud.estado}. La solicitud ya fue aprobada y asignada; no se puede rechazar retroactivamente.`,
      );
    }

    solicitud.estado = 'RECHAZADA';
    solicitud.motivoRechazo = motivo;
    solicitud.responsableAsignado = null as any;

    if (esTI) {
      solicitud.areaResponsableActual = 'UMI';
      solicitud.tipoAtencion = 'FISICA';
      if (Array.isArray(solicitud.remisiones) && solicitud.remisiones.length > 0) {
        const ultima = solicitud.remisiones[solicitud.remisiones.length - 1];
        if (ultima && typeof ultima === 'object') {
          ultima.estado_remision = 'RECHAZADA_POR_UMI';
          ultima.fecha_rechazo_recepcion = new Date().toISOString();
          ultima.usuario_rechaza_recepcion_id = (user as AuthUser)?.userId ?? null;
          ultima.usuario_rechaza_recepcion_email = (user as AuthUser)?.email ?? null;
        }
      }
    }

    this.pushAsignacion(solicitud, {
      accion: 'RECHAZADA',
      tecnicoCodigo: null,
      tecnicoNombreDisplay: null,
      motivo: motivo,
      observaciones: args.observaciones ?? null,
      user: user as AuthUser,
    });

    return this.mantenimientoRepo.save(solicitud);
  }

  async redistribuir(
    idSolicitud: string,
    args: { tecnicoCodigo?: string; idTecnicoAsignado?: string; motivoRedistribucion?: string | null; observaciones?: string | null },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) throw new ForbiddenException(vrUser.errorMsg);
    const solicitud = await this.findById(idSolicitud);
    const vr = await this.validarRolesAsignador(user, solicitud);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);

    // EFDS-1734: Redistribuir se permite solo cuando la solicitud no está cerrada/rechazada/remitida.
    const ESTADOS_NO_PERMITIDOS = [
      'COMPLETADA',
      'CERRADA',
      'CERRADA_SIN_ATENCION',
      'RECHAZADA',
      'REMITIDA_TI',
    ];
    if (ESTADOS_NO_PERMITIDOS.includes(solicitud.estado || '')) {
      throw new ConflictException(
        `No se puede redistribuir una solicitud en estado ${solicitud.estado}. Estados no permitidos: ${ESTADOS_NO_PERMITIDOS.join(', ')}.`,
      );
    }

    const idTecnicoIdent = String(
      (args.idTecnicoAsignado && String(args.idTecnicoAsignado).trim()) || (args.tecnicoCodigo || '').trim() || '',
    ).trim();
    if (!idTecnicoIdent) {
      throw new BadRequestException('Identificador técnico obligatorio para redistribuir. Enviar idTecnicoAsignado (UUID auth P3/P4) o tecnicoCodigo legacy.');
    }
    const tec = await this.resolverTecnicoActivo(idTecnicoIdent);
    // D10: si estaba RECIBIDA pasa a ASIGNADA. Si ASIGNADA/EN_ANALISIS/EN_PROGRESO se mantiene el estado actual.
    if (solicitud.estado === 'RECIBIDA' || !solicitud.estado) {
      solicitud.estado = 'ASIGNADA';
    }
    solicitud.responsableAsignado = `${tec.codigo} · ${tec.nombre}`;
    if (tec.idTecnicoAsignado) solicitud.idTecnicoAsignado = tec.idTecnicoAsignado;
    if (solicitud.estado !== 'RECHAZADA') solicitud.motivoRechazo = undefined;

    this.pushAsignacion(solicitud, {
      accion: 'REDISTRIBUIDA',
      tecnicoCodigo: tec.codigo,
      tecnicoNombreDisplay: tec.nombre,
      idTecnicoAsignado: tec.idTecnicoAsignado ?? null,
      motivo: (args.motivoRedistribucion || '').trim() || null,
      observaciones: args.observaciones ?? null,
      user: user as AuthUser,
    });

    return this.mantenimientoRepo.save(solicitud);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1735 RF-INF-006. Valoración en campo y registro de insumos requeridos
  // ---------------------------------------------------------------------------

  private usuarioEsSuperAdminOAsignador(user: AuthUser | null | undefined): boolean {
    if (!user || !Array.isArray(user.roles)) return false;
    const roles = user.roles.map((r) => String(r || '').toUpperCase());
    return (
      roles.includes('SUPER_ADMIN') ||
      roles.includes('GESTOR_MANTENIMIENTO') ||
      roles.includes('ADMINISTRADOR_FUNCIONAL') ||
      roles.includes('ADMINISTRADOR_FUNCIONAL_INFRA') ||
      roles.includes('COORDINADOR_INFRAESTRUCTURA') ||
      roles.includes('P5')
    );
  }

  // EFDS-1737 L17: bypass conformidad/devolver = SUPER_ADMIN + ADMINISTRADOR_FUNCIONAL + ADMINISTRADOR_FUNCIONAL_INFRA + COORDINADOR_INFRAESTRUCTURA + P5.
  // NUNCA pasa P2 (ANALISTA_ASIGNADOR_UMI), NUNCA pasa P3/P4 TECNICOS, NUNCA pasa P7 CALIDAD.
  // Alineado 1:1 al frontend DetalleSolicitudModal.tsx esBypassConformidadValido.
  private bypassConformidadAutorizado(user: AuthUser | null | undefined): boolean {
    if (!user || !Array.isArray(user.roles)) return false;
    const roles = user.roles.map((r) => String(r || '').toUpperCase());
    return (
      roles.includes('SUPER_ADMIN') ||
      roles.includes('GESTOR_MANTENIMIENTO') ||
      roles.includes('ADMINISTRADOR_FUNCIONAL') ||
      roles.includes('ADMINISTRADOR_FUNCIONAL_INFRA') ||
      roles.includes('COORDINADOR_INFRAESTRUCTURA') ||
      roles.includes('P5')
    );
  }

  private extraerTecnicoCodigoDesdeResponsable(
    solicitud: SolicitudMantenimiento,
  ): { codigo: string | null; nombre: string | null } {
    const s = String(solicitud.responsableAsignado || '').trim();
    if (!s || s.indexOf(' · ') < 0) return { codigo: null, nombre: s || null };
    const [cod, ...rest] = s.split(' · ');
    return { codigo: (cod || '').trim() || null, nombre: rest.join(' · ').trim() || null };
  }

  private async roleCodUsuarioDesdeAuth(userId: string): Promise<string | null> {
    if (!this.UUID_RE.test(String(userId || ''))) return null;
    try {
      const sql = `
        SELECT MAX(CASE WHEN r.code='TECNICO_ELECTRICO_ESPECIALIZADO' THEN 'P3'
                        WHEN r.code='TECNICO_UMI_MULTIPROPOSITO' THEN 'P4'
                        ELSE NULL END) AS "roleCod"
          FROM auth."user" u
          JOIN auth.user_roles ur ON ur.id_user = u.id_user
          JOIN auth.role r ON r.id = ur.id_rol
         WHERE u.id_user = $1::uuid
           AND r.code IN ('TECNICO_ELECTRICO_ESPECIALIZADO','TECNICO_UMI_MULTIPROPOSITO')
         GROUP BY u.id_user
         LIMIT 1;
      `;
      const rows = await this.dataSource.query(sql, [userId]);
      if (rows && rows.length === 1 && rows[0].roleCod) return String(rows[0].roleCod);
      return null;
    } catch (_err) {
      return null;
    }
  }

  private async usuarioPuedeOperarComoTecnicoAsignado(
    solicitud: SolicitudMantenimiento,
    user: AuthUser | null | undefined,
  ): Promise<{ puede: boolean; tecnicoCodigo?: string | null; tecnicoNombre?: string | null }> {
    if (!user) return { puede: false };
    const roles = (user.roles || []).map((r) => String(r).toUpperCase());
    if (this.usuarioEsSuperAdminOAsignador(user)) {
      const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
      return { puede: true, tecnicoCodigo: t.codigo, tecnicoNombre: t.nombre };
    }

    // RF-INF-013: Coordinador Administrativo DT puede operar y supervisar solicitudes de su propia Dirección Territorial
    if (roles.includes('COORDINADOR_ADMINISTRATIVO_DT')) {
      const ambito = await this.resolverAmbitoTerritorial(user);
      if (
        ambito.idDireccionTerritorial &&
        solicitud.idDireccionTerritorial &&
        Number(ambito.idDireccionTerritorial) === Number(solicitud.idDireccionTerritorial)
      ) {
        const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
        return { puede: true, tecnicoCodigo: t.codigo, tecnicoNombre: t.nombre || 'Proveedor Local / DT' };
      }
    }

    const idTecnicoAsignado = String(solicitud.idTecnicoAsignado || '').trim();
    if (idTecnicoAsignado && this.UUID_RE.test(idTecnicoAsignado)) {
      if (String(user.userId || '').toLowerCase() === idTecnicoAsignado.toLowerCase()) {
        const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
        return { puede: true, tecnicoCodigo: t.codigo, tecnicoNombre: t.nombre };
      }
    }

    const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
    if (!t.codigo) return { puede: false };
    const tecnico = await this.catalogoRepo.findOne({
      where: { catalogo: TECNICO_MANTENIMIENTO, codigo: t.codigo, isActivo: true },
    });
    if (!tecnico || !tecnico.metadata || typeof tecnico.metadata !== 'object') {
      return { puede: false };
    }
    const md = tecnico.metadata as any;
    const correos = Array.isArray(md.correos) ? md.correos : [];
    const ids = Array.isArray(md.usuarioIdsAutorizados) ? md.usuarioIdsAutorizados : [];
    const coincide =
      correos.some((c: string) => String(c).toLowerCase() === String(user.email || '').toLowerCase()) ||
      ids.some((id: string) => String(id) === String(user.userId || ''));
    if (coincide) {
      return { puede: true, tecnicoCodigo: t.codigo, tecnicoNombre: t.nombre };
    }
    return { puede: false };
  }

  private async validarEspecializacionCS002(
    solicitud: SolicitudMantenimiento,
    per: { puede: boolean; tecnicoCodigo?: string | null; tecnicoNombre?: string | null },
    user: AuthUser | null | undefined,
  ): Promise<void> {
    if (!(await this.esCategoriaElectrica(solicitud.idCategoria))) return;
    if (this.usuarioEsSuperAdminOAsignador(user)) return;
    const roles = (user?.roles || []).map((r) => String(r).toUpperCase());
    if (roles.includes('COORDINADOR_ADMINISTRATIVO_DT')) return;

    const idTecnicoAsignado = String(solicitud.idTecnicoAsignado || '').trim();
    if (idTecnicoAsignado && this.UUID_RE.test(idTecnicoAsignado)) {
      const roleCod = await this.roleCodUsuarioDesdeAuth(idTecnicoAsignado);
      if (roleCod === 'P3') return;
      throw new ForbiddenException(
        `CS_002 Eléctricas: solicitud requiere perfil P3 (Técnico eléctrico especializado). Técnico asignado tiene rol=${roleCod || 'NINGUNO'}.`,
      );
    }

    const tecnicoAsignadoCodigo = per.tecnicoCodigo;
    if (!tecnicoAsignadoCodigo) return;
    const catElec = await this.catalogoRepo.findOne({
      where: { catalogo: 'CATEGORIA_SERVICIO', codigo: 'CS_002' },
    });
    const ID_CS_002 = catElec?.idCatalogo ?? 48;
    const tecnico = await this.catalogoRepo.findOne({
      where: { catalogo: TECNICO_MANTENIMIENTO, codigo: tecnicoAsignadoCodigo, isActivo: true },
    });
    let tecnicoEsElectricoValido = false;
    if (tecnico && tecnico.metadata && typeof tecnico.metadata === 'object') {
      const md = tecnico.metadata as any;
      const categoriasPermitidasIds = Array.isArray(md.categoriasPermitidasIds)
        ? (md.categoriasPermitidasIds as any[]).map((x) => Number(x))
        : [];
      const especialidadesIds = Array.isArray(md.especialidadesIds)
        ? (md.especialidadesIds as any[]).map((x) => Number(x))
        : [];
      const categoriasExcluidasIds = Array.isArray(md.categoriasExcluidasIds)
        ? (md.categoriasExcluidasIds as any[]).map((x) => Number(x))
        : [];
      if (categoriasExcluidasIds.includes(ID_CS_002) || categoriasExcluidasIds.includes(48)) {
        tecnicoEsElectricoValido = false;
      } else if (
        categoriasPermitidasIds.includes(ID_CS_002) ||
        categoriasPermitidasIds.includes(48) ||
        especialidadesIds.includes(ID_CS_002) ||
        especialidadesIds.includes(48) ||
        tecnico.codigo.toUpperCase().startsWith('TEC-ELEC') ||
        tecnico.codigo.toUpperCase().startsWith('TEC-ELC')
      ) {
        tecnicoEsElectricoValido = true;
      }
    }
    if (tecnicoEsElectricoValido) return;

    let regla001: any = null;
    if (typeof this.catalogoRepo?.find === 'function') {
      const reglas = await this.catalogoRepo.find({ where: { catalogo: REGLA_ESCALAMIENTO } });
      regla001 = (reglas || []).find(
        (r) =>
          r.codigo.startsWith('REG_001') ||
          r.codigo.includes('ELECTRICAS') ||
          (r.metadata as any)?.regla === 'ESPECIALIZACION',
      );
    }
    if (!regla001 && typeof this.catalogoRepo?.findOne === 'function') {
      regla001 = await this.catalogoRepo.findOne({
        where: { catalogo: REGLA_ESCALAMIENTO, codigo: 'REG_001_CATEGORIA_48_ELECTRICAS' },
      });
      if (!regla001) {
        regla001 = await this.catalogoRepo.findOne({
          where: { catalogo: REGLA_ESCALAMIENTO },
        });
      }
    }
    const esp =
      regla001?.metadata && typeof regla001.metadata === 'object'
        ? String((regla001.metadata as any).tecnicoCodigo || '').trim()
        : '';
    if (esp && tecnicoAsignadoCodigo === esp) return;
    throw new ForbiddenException(
      'La categoría CS_002 Eléctricas requiere obligatoriamente un técnico especializado (Perfil P3).',
    );
  }

  async iniciarEjecucionDirecta(
    idSolicitud: string,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const solicitud = await this.findById(idSolicitud);
    const esTI = (solicitud.areaResponsableActual || '').toUpperCase() === 'TI';
    if (esTI) {
      throw new BadRequestException('Las solicitudes TI no pasan por valoración o ejecución física UMI.');
    }
    const per = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!per.puede) {
      throw new ForbiddenException('No está autorizado para iniciar la ejecución de esta solicitud.');
    }
    await this.validarEspecializacionCS002(solicitud, per, user);
    if (solicitud.requiereVoBo && solicitud.voboAprobado !== true) {
      throw new BadRequestException(
        'Esta solicitud requiere Visto Bueno institucional (VoBo) sobre la valoración técnica. No se puede iniciar ejecución hasta contar con la aprobación de Coordinación.',
      );
    }
    if (solicitud.estado !== 'ASIGNADA') {
      throw new ConflictException(
        `La solicitud debe estar en estado ASIGNADA para iniciar ejecución directa. Estado actual: ${solicitud.estado}`,
      );
    }
    solicitud.estadoValoracion = 'NO_APLICA';
    solicitud.estado = 'EN_PROGRESO';
    solicitud.fechaInicioValoracion = undefined;
    solicitud.fechaFinValoracion = undefined;

    this.pushAsignacion(solicitud, {
      accion: 'INICIO_EJECUCION_DIRECTA',
      tecnicoCodigo: per.tecnicoCodigo ?? null,
      tecnicoNombreDisplay: per.tecnicoNombre ?? null,
      motivo: 'Inicio de ejecución sin valoración previa (alcance evidente).',
      observaciones: null,
      user: user as AuthUser,
    });

    return this.mantenimientoRepo.save(solicitud);
  }

  async iniciarValoracion(
    idSolicitud: string,
    _dto: IniciarValoracionDto | null | undefined,
    user: AuthUser | null | undefined,
  ): Promise<{ solicitud: SolicitudMantenimiento; valoracion: SolicitudValoracion }> {
    const solicitud = await this.findById(idSolicitud);
    const esTI = (solicitud.areaResponsableActual || '').toUpperCase() === 'TI';
    if (esTI) {
      throw new BadRequestException('Las solicitudes TI no pasan por valoración física UMI.');
    }
    const per = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!per.puede) {
      throw new ForbiddenException('No está autorizado para registrar la valoración de esta solicitud.');
    }
    await this.validarEspecializacionCS002(solicitud, per, user);
    if (!['ASIGNADA', 'ESCALADA_GIM', 'EN_CAMPO_VALORACION'].includes(solicitud.estado || '')) {
      throw new ConflictException(
        `La solicitud debe estar ASIGNADA, ESCALADA_GIM o EN_CAMPO_VALORACION para registrar valoración. Estado actual: ${solicitud.estado}`,
      );
    }

    const ahora = new Date();
    solicitud.estado = 'EN_CAMPO_VALORACION';
    solicitud.estadoValoracion = 'EN_CURSO';
    solicitud.fechaInicioValoracion = solicitud.fechaInicioValoracion ?? ahora;

    let valoracion = await this.valoracionRepo.findOne({
      where: {
        idSolicitudMantenimiento: solicitud.idSolicitud,
        fechaFinValoracion: IsNull(),
      },
      order: { createdAt: 'DESC' },
    });
    if (!valoracion) {
      valoracion = this.valoracionRepo.create({
        idSolicitudMantenimiento: solicitud.idSolicitud,
        idTecnicoValorador: user?.userId ?? undefined,
        tecnicoCodigo: per.tecnicoCodigo ?? undefined,
        tecnicoNombre: per.tecnicoNombre || (user?.username || 'Usuario sin nombre'),
        diagnostico: undefined,
        alcanceIdentificado: undefined,
        tiempoEstimadoHoras: 1,
        nivelRiesgo: 'BAJO',
        requiereApagadoElectrico: false,
        evidencias: [],
        estadoAlFinalizar: undefined,
        fechaInicioValoracion: solicitud.fechaInicioValoracion ?? ahora,
        fechaFinValoracion: undefined,
      });
      valoracion = await this.valoracionRepo.save(valoracion as any);
    }

    const valoracionNonNull = valoracion!;
    this.pushAsignacion(solicitud, {
      accion: 'INICIO_VALORACION',
      tecnicoCodigo: per.tecnicoCodigo ?? null,
      tecnicoNombreDisplay: per.tecnicoNombre ?? null,
      motivo: 'Inicio de visita de valoración en campo.',
      observaciones: null,
      user: user as AuthUser,
    });

    const savedSol = await this.mantenimientoRepo.save(solicitud);
    return { solicitud: savedSol, valoracion: valoracionNonNull };
  }

  async guardarValoracionCompleta(
    idValoracion: string,
    dto: GuardarValoracionCompletaDto,
    user: AuthUser | null | undefined,
  ): Promise<{ solicitud: SolicitudMantenimiento; valoracion: SolicitudValoracion }> {
    const valoracion = await this.valoracionRepo.findOne({
      where: { idValoracion },
      relations: ['solicitud'],
    });
    if (!valoracion) {
      throw new NotFoundException(`Valoración ${idValoracion} no encontrada.`);
    }
    const solicitud = valoracion.solicitud;
    if (!solicitud) throw new NotFoundException('Solicitud no encontrada para la valoración.');

    const per = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!per.puede) {
      throw new ForbiddenException('No está autorizado para guardar la valoración.');
    }
    await this.validarEspecializacionCS002(solicitud, per, user);
    if (solicitud.estado !== 'EN_CAMPO_VALORACION' && solicitud.estado !== 'ASIGNADA') {
      throw new ConflictException(
        `No se puede editar la valoración con la solicitud en estado ${solicitud.estado}.`,
      );
    }

    const diagnostico = (dto.diagnostico || '').trim();
    const alcance = (dto.alcanceIdentificado || '').trim();
    if (diagnostico.length < 10) {
      throw new BadRequestException('El diagnóstico debe contener al menos 10 caracteres.');
    }
    if (alcance.length < 10) {
      throw new BadRequestException('El alcance identificado debe contener al menos 10 caracteres.');
    }
    if (!dto.tiempoEstimadoHoras || Number(dto.tiempoEstimadoHoras) < 0.25) {
      throw new BadRequestException('El tiempo estimado de ejecución debe ser >= 0.25 horas.');
    }
    if (!['BAJO', 'MEDIO', 'ALTO'].includes(dto.nivelRiesgo || '')) {
      throw new BadRequestException("Nivel de riesgo inválido. Use 'BAJO', 'MEDIO' o 'ALTO'.");
    }
    const esElectrico = await this.esCategoriaElectrica(solicitud.idCategoria);
    if (esElectrico && (dto.requiereApagadoElectrico === null || dto.requiereApagadoElectrico === undefined)) {
      throw new BadRequestException(
        'Para CS_002 Eléctricas debe marcar si requiere apagado/aislamiento eléctrico.',
      );
    }

    const insumos = Array.isArray(dto.insumos) ? dto.insumos : [];
    let totalEstimado = 0;
    let maxDiasAdquisicion = 0;
    let hayNoDisponible = false;
    for (const it of insumos) {
      const nombre = (it.nombre || '').trim();
      if (nombre.length < 2) throw new BadRequestException('Cada insumo debe tener un nombre de al menos 2 caracteres.');
      if (!it.cantidad || Number(it.cantidad) <= 0) {
        throw new BadRequestException(`Cantidad inválida para el insumo ${nombre}.`);
      }
      const disp = (it.disponibilidad || '').toUpperCase();
      if (!['DISPONIBLE_EN_BODEGA', 'NO_DISPONIBLE_A_SOLICITAR'].includes(disp)) {
        throw new BadRequestException(
          `Disponibilidad inválida para el insumo ${nombre}. Valores permitidos: DISPONIBLE_EN_BODEGA, NO_DISPONIBLE_A_SOLICITAR.`,
        );
      }
      if (disp === 'NO_DISPONIBLE_A_SOLICITAR') {
        if (it.tiempoAdquisicionDias === undefined || it.tiempoAdquisicionDias === null) {
          throw new BadRequestException(
            `Insumo ${nombre}: para disponibilidad NO_DISPONIBLE_A_SOLICITAR, indique tiempo de adquisición en días.`,
          );
        }
        const d = Number(it.tiempoAdquisicionDias);
        if (!Number.isFinite(d) || d < 0 || d > 90) {
          throw new BadRequestException(`Insumo ${nombre}: tiempo de adquisición inválido (0-90 días).`);
        }
        hayNoDisponible = true;
        if (d > maxDiasAdquisicion) maxDiasAdquisicion = d;
      }
      totalEstimado += Number(it.cantidad) * Number(it.costoUnitarioCop || 0);
    }

    // Actualizar valoración
    valoracion.diagnostico = diagnostico;
    valoracion.alcanceIdentificado = alcance;
    valoracion.tiempoEstimadoHoras = Number(dto.tiempoEstimadoHoras);
    valoracion.nivelRiesgo = dto.nivelRiesgo as any;
    valoracion.requiereApagadoElectrico = esElectrico ? Boolean(dto.requiereApagadoElectrico) : false;
    valoracion.observaciones = (dto.observaciones || '').trim() || undefined;
    valoracion.evidencias = Array.isArray(dto.evidencias) ? dto.evidencias : [];
    valoracion.fechaFinValoracion = new Date();

    const cerrarPorInsumos = Boolean(dto.cerrarPorFaltaInsumos && hayNoDisponible);
    const estadoFinal: 'EN_PROGRESO' | 'EN_ESPERA_DE_INSUMOS' | 'CERRADA_SIN_ATENCION' = cerrarPorInsumos
      ? 'CERRADA_SIN_ATENCION'
      : hayNoDisponible
      ? 'EN_ESPERA_DE_INSUMOS'
      : 'EN_PROGRESO';
    valoracion.estadoAlFinalizar = estadoFinal;

    const savedValoracion = await this.valoracionRepo.save(valoracion as any);

    // Reemplazar insumos
    await this.valoracionInsumoRepo.delete({ idValoracion });
    if (insumos.length > 0) {
      const rows = insumos.map((it, idx) =>
        this.valoracionInsumoRepo.create({
          idValoracion: savedValoracion.idValoracion,
          codigoInsumo: (it.codigoInsumo || '').trim() || undefined,
          nombre: (it.nombre || '').trim(),
          cantidad: Number(it.cantidad),
          unidadMedida: it.unidadMedida || 'un',
          costoUnitarioCop: Number(it.costoUnitarioCop || 0),
          disponibilidad: (it.disponibilidad || '').toUpperCase() as any,
          tiempoAdquisicionDias:
            it.disponibilidad &&
            String(it.disponibilidad).toUpperCase() === 'NO_DISPONIBLE_A_SOLICITAR'
              ? Number(it.tiempoAdquisicionDias)
              : undefined,
          ordenItem: idx + 1,
        } as any),
      );
      await this.valoracionInsumoRepo.save(rows as any);
    }

    // Actualizar solicitud
    solicitud.estadoValoracion = 'FINALIZADA';
    solicitud.fechaFinValoracion = savedValoracion.fechaFinValoracion;
    solicitud.riesgoValoracion = savedValoracion.nivelRiesgo;
    solicitud.requiereApagadoElectrico = savedValoracion.requiereApagadoElectrico;
    solicitud.totalEstimadoInsumosCop = totalEstimado;

    // [EFDS-1735] Cierre directo por falta de disponibilidad de insumos
    if (cerrarPorInsumos) {
      solicitud.estado = 'CERRADA_SIN_ATENCION';
      solicitud.esperaInsumosFlag = false;
      const motivoCierre = (dto.motivoCierreFaltaInsumos || '').trim() || 'Cierre técnico por falta de disponibilidad de insumos sin alternativa viable de abastecimiento (EFDS-1735)';
      solicitud.motivoRechazo = motivoCierre;
      solicitud.fechaCierreTecnico = new Date();

      this.pushAsignacion(solicitud, {
        accion: 'CIERRE_POR_FALTA_DE_INSUMOS',
        tecnicoCodigo: per.tecnicoCodigo ?? null,
        tecnicoNombreDisplay: per.tecnicoNombre ?? null,
        motivo: `Solicitud CERRADA por falta de disponibilidad de insumos (EFDS-1735). Motivo: ${motivoCierre}`,
        observaciones: 'Insumos requeridos no disponibles en bodega ni en presupuesto inmediato. Registro formal para análisis de necesidades de compra institucional.',
        user: user as AuthUser,
      });

      const savedSol = await this.mantenimientoRepo.save(solicitud);

      await this.notificarAlSolicitante(savedSol, {
        tipo: 'SOLICITUD_CERRADA_SIN_INSUMOS',
        titulo: `Solicitud #${savedSol.consecutivo} cerrada por falta de insumos`,
        mensaje: `La solicitud fue valorada pero no fue posible ejecutarla debido a que los insumos requeridos no se encuentran disponibles ni existe alternativa oportuna de compra. Su necesidad quedó registrada en el consolidado institucional.`,
        icono: 'PackageX',
        color: '#be123c',
        prioridad: 'Media',
        textoAccion: 'Ver detalle',
        emailSubject: `[UMI - ESAP] Solicitud #${savedSol.consecutivo}: Cerrada por no disponibilidad de insumos`,
        emailHtml: `<div style="font-family:Segoe UI,sans-serif;max-width:700px">
<h3>Solicitud Cerrada por Falta de Insumos (EFDS-1735)</h3>
<p>Estimado(a) solicitante, la solicitud <strong>#${savedSol.consecutivo}</strong> fue valorada técnicamente, pero no es viable su atención inmediata por no disponibilidad de los materiales requeridos en sede ni disponibilidad presupuestal para compra oportuna.</p>
<p><strong>Causa registrada:</strong> ${motivoCierre}</p>
<p>Esta necesidad ha sido consolidada en el reporte de requerimientos de abastecimiento de la Unidad de Mantenimiento e Infraestructura.</p>
</div>`,
      });

      return { solicitud: savedSol, valoracion: savedValoracion };
    }

    solicitud.estado = estadoFinal;
    solicitud.esperaInsumosFlag = hayNoDisponible;

    // [EFDS-2354] Si el técnico marcó requiereContratacion o si hay insumos no disponibles:
    if (dto.requiereContratacion || hayNoDisponible) {
      solicitud.requiereContratacion = true;
      solicitud.requiereVoBo = true;
    }

    // Verificar si requiere VoBo según parametrización institucional (EFDS-2355)
    const reqVoBoValoracion = await this.evaluarSiRequiereVoBo(solicitud, {
      totalEstimadoInsumos: totalEstimado,
      hayInsumosNoDisponibles: hayNoDisponible,
    });
    if (reqVoBoValoracion) {
      solicitud.requiereVoBo = true;
    }

    if (hayNoDisponible && maxDiasAdquisicion > 0) {
      if (solicitud.fechaLimiteAtencion) {
        solicitud.fechaLimiteOriginalAntesExtension =
          solicitud.fechaLimiteOriginalAntesExtension ?? solicitud.fechaLimiteAtencion;
        const original = new Date(solicitud.fechaLimiteOriginalAntesExtension).getTime();
        const nueva = new Date(original + maxDiasAdquisicion * 24 * 60 * 60 * 1000);
        solicitud.fechaLimiteAtencion = nueva;
        const diffMs = nueva.getTime() - new Date(solicitud.fechaLimiteOriginalAntesExtension).getTime();
        solicitud.diasExtendidosPorInsumos = Math.max(
          solicitud.diasExtendidosPorInsumos || 0,
          Math.round(diffMs / (24 * 60 * 60 * 1000)),
        );
        this.pushAsignacion(solicitud, {
          accion: 'EXTENSION_SLA_POR_INSUMOS',
          tecnicoCodigo: null,
          tecnicoNombreDisplay: null,
          motivo: `Se extiende la fecha límite en ${solicitud.diasExtendidosPorInsumos} días por materiales pendientes.`,
          observaciones: `Nueva fecha límite: ${nueva.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}.`,
          user: user as AuthUser,
        });
      }
    }

    this.pushAsignacion(solicitud, {
      accion: hayNoDisponible
        ? 'FINALIZA_VALORACION_EN_ESPERA'
        : 'FINALIZA_VALORACION_CON_DISPONIBLES',
      tecnicoCodigo: per.tecnicoCodigo ?? null,
      tecnicoNombreDisplay: per.tecnicoNombre ?? null,
      motivo: hayNoDisponible
        ? 'Valoración finalizada con insumos pendientes por solicitar.'
        : 'Valoración finalizada; todos los insumos están en bodega. Inicia ejecución.',
      observaciones: `Costo estimado de materiales: $${Math.round(totalEstimado).toLocaleString('es-CO')} COP`,
      user: user as AuthUser,
    });

    const savedSol = await this.mantenimientoRepo.save(solicitud);
    if (hayNoDisponible) {
      await this.notificarAlSolicitante(savedSol, {
        tipo: 'SOLICITUD_EN_ESPERA_INSUMOS',
        titulo: `Solicitud #${savedSol.consecutivo} en espera de insumos`,
        mensaje: `La valoración técnica fue completada. Se requiere abastecimiento de insumos antes de ejecutar.`,
        icono: 'Clock',
        color: '#d97706',
        prioridad: 'Media',
        textoAccion: 'Ver detalle',
        emailSubject: `[UMI] Solicitud #${savedSol.consecutivo} en espera de insumos`,
        emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#d97706">Solicitud en Espera de Insumos</h3>
<p style="margin:0 0 8px">La solicitud <strong>#${savedSol.consecutivo}</strong> fue valorada por el técnico.</p>
<p style="margin:0 0 8px">Se identificaron materiales pendientes por abastecer para iniciar la ejecución.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedSol)}" style="display:inline-block;padding:6px 14px;background:#d97706;color:#fff;border-radius:6px;text-decoration:none">Ver detalle</a></p>
</div>`,
      });
      await this.notificarEncargadosUMI(savedSol, {
        tipo: 'UMI_VALORACION_REQUIERE_INSUMOS',
        titulo: `Insumos requeridos para solicitud #${savedSol.consecutivo}`,
        mensaje: `El técnico completó la valoración. Se requiere gestión de abastecimiento de insumos por valor estimado de $${Math.round(totalEstimado).toLocaleString('es-CO')} COP.`,
        icono: 'Package',
        color: '#d97706',
        prioridad: 'Alta',
        textoAccion: 'Gestionar insumos',
        emailSubject: `[UMI] Insumos requeridos: Solicitud #${savedSol.consecutivo}`,
        emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#d97706">Valoración en Campo: Insumos Requeridos</h3>
<p style="margin:0 0 8px">La solicitud <strong>#${savedSol.consecutivo}</strong> requiere adquisición de insumos para continuar.</p>
<p style="margin:0 0 8px"><strong>Total insumos estimado:</strong> ${Math.round(totalEstimado).toLocaleString('es-CO')} COP</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedSol)}" style="display:inline-block;padding:6px 14px;background:#d97706;color:#fff;border-radius:6px;text-decoration:none">Ver detalle y gestionar</a></p>
</div>`,
      });

      if (dto.requiereContratacion) {
        await this.notificarEncargadosUMI(savedSol, {
          tipo: 'UMI_VALORACION_REQUIERE_CONTRATACION',
          titulo: `Atención requiere Contratación: Solicitud #${savedSol.consecutivo}`,
          mensaje: `El técnico identificó que la atención de la solicitud #${savedSol.consecutivo} depende de un proceso de contratación o compra externa.`,
          icono: 'ShoppingCart',
          color: '#7e22ce',
          prioridad: 'Alta',
          textoAccion: 'Revisar requerimiento',
          emailSubject: `[UMI - ESAP] Solicitud #${savedSol.consecutivo} requiere Contratación / Compra Externa`,
          emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#7e22ce">Identificación de Necesidad de Contratación / Compra Externa (EFDS-2354)</h3>
<p style="margin:0 0 8px">El técnico asignado ha registrado la valoración para la solicitud <strong>#${savedSol.consecutivo}</strong> e identificó que la solución depende de contratación externa o compra de insumos fuera de inventario.</p>
<p style="margin:0 0 4px"><strong>Sede ESAP:</strong> ${savedSol.sede || 'Sede Central'}</p>
<p style="margin:0 0 4px"><strong>Diagnóstico Técnico:</strong> ${dto.diagnostico}</p>
<p style="margin:0 0 4px"><strong>Alcance Previsto:</strong> ${dto.alcanceIdentificado}</p>
<p style="margin:0 0 8px"><strong>Costo Estimado Insumos:</strong> ${Math.round(totalEstimado).toLocaleString('es-CO')} COP</p>
<p style="margin:0 0 8px">La solicitud permanecerá en seguimiento y requerirá el cargue de evidencias contractuales y recepción de insumos para su posterior validación y cierre por Coordinación.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedSol)}" style="display:inline-block;padding:6px 14px;background:#7e22ce;color:#fff;border-radius:6px;text-decoration:none">Ver Solicitud en Plataforma</a></p>
</div>`,
        });
      }
    } else {
      await this.notificarAlSolicitante(savedSol, {
        tipo: 'UMI_SOLICITUD_EN_PROGRESO',
        titulo: `Solicitud #${savedSol.consecutivo} en ejecución`,
        mensaje: `La valoración concluyó con insumos disponibles en bodega. El técnico inició la ejecución de los trabajos.`,
        icono: 'Play',
        color: '#15803d',
        prioridad: 'Media',
        textoAccion: 'Ver seguimiento',
        emailSubject: `[UMI] Solicitud #${savedSol.consecutivo} en ejecución`,
        emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#15803d">Trabajos en Ejecución</h3>
<p style="margin:0 0 8px">El técnico ha completado la valoración y dispone de insumos. La solicitud <strong>#${savedSol.consecutivo}</strong> se encuentra en ejecución.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedSol)}" style="display:inline-block;padding:6px 14px;background:#15803d;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud</a></p>
</div>`,
      });
      await this.notificarEncargadosUMI(savedSol, {
        tipo: 'UMI_VALORACION_INICIO_EJECUCION',
        titulo: `Solicitud #${savedSol.consecutivo} inició ejecución en campo`,
        mensaje: `La valoración técnica concluyó favorablemente y los trabajos están en marcha (EN_PROGRESO).`,
        icono: 'Play',
        color: '#15803d',
        prioridad: 'Media',
        textoAccion: 'Ver seguimiento',
        emailSubject: `[UMI] En ejecución: Solicitud #${savedSol.consecutivo}`,
        emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#15803d">Inicio de Ejecución en Campo</h3>
<p style="margin:0 0 8px">La solicitud <strong>#${savedSol.consecutivo}</strong> pasó a estado <strong>EN_PROGRESO</strong> tras la valoración técnica.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedSol)}" style="display:inline-block;padding:6px 14px;background:#15803d;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud</a></p>
</div>`,
      });
    }
    return { solicitud: savedSol, valoracion: savedValoracion };
  }

  async cerrarPorFaltaDeInsumosDirecto(
    idSolicitud: string,
    dto: { insumosFaltantes?: string; motivo: string },
    user?: AuthUser,
  ): Promise<SolicitudMantenimiento> {
    const solicitud = await this.mantenimientoRepo.findOne({
      where: { idSolicitud },
      relations: ['sede'],
    });
    if (!solicitud) {
      throw new NotFoundException(`Solicitud no encontrada: ${idSolicitud}`);
    }

    const esAdmin = this.usuarioEsSuperAdminOAsignador(user);
    const per = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!per.puede && !esAdmin) {
      throw new ForbiddenException('No tiene permisos para cerrar la solicitud.');
    }

    if (solicitud.estado === 'CERRADA' || solicitud.estado === 'CERRADA_SIN_ATENCION') {
      throw new ConflictException(`La solicitud ya se encuentra en estado ${solicitud.estado}.`);
    }

    const motivoCierre = (dto.motivo || '').trim();
    if (motivoCierre.length < 5) {
      throw new BadRequestException('El motivo de cierre por falta de insumos requiere al menos 5 caracteres.');
    }

    solicitud.estado = 'CERRADA_SIN_ATENCION';
    solicitud.esperaInsumosFlag = false;
    solicitud.motivoRechazo = motivoCierre;
    solicitud.fechaCierreTecnico = new Date();

    const insumosDesc = (dto.insumosFaltantes || '').trim();
    this.pushAsignacion(solicitud, {
      accion: 'CIERRE_POR_FALTA_DE_INSUMOS',
      tecnicoCodigo: per.tecnicoCodigo ?? null,
      tecnicoNombreDisplay: per.tecnicoNombre ?? null,
      motivo: `Solicitud CERRADA por falta de disponibilidad de insumos (EFDS-1735). Motivo: ${motivoCierre}`,
      observaciones: insumosDesc
        ? `Insumos requeridos no disponibles: ${insumosDesc}. Sin viabilidad de abastecimiento inmediato.`
        : 'Insumos requeridos no disponibles en bodega ni en presupuesto inmediato. Registro formal para consolidado institucional de compras.',
      user: user as AuthUser,
    });

    const savedSol = await this.mantenimientoRepo.save(solicitud);

    await this.notificarAlSolicitante(savedSol, {
      tipo: 'SOLICITUD_CERRADA_SIN_INSUMOS',
      titulo: `Solicitud #${savedSol.consecutivo} cerrada por falta de insumos`,
      mensaje: `La solicitud fue valorada pero no fue posible ejecutarla debido a que los insumos requeridos no se encuentran disponibles ni existe alternativa oportuna de compra. Su necesidad quedó registrada en el consolidado institucional.`,
      icono: 'PackageX',
      color: '#be123c',
      prioridad: 'Media',
      textoAccion: 'Ver detalle',
      emailSubject: `[UMI - ESAP] Solicitud #${savedSol.consecutivo}: Cerrada por no disponibilidad de insumos`,
      emailHtml: `<div style="font-family:Segoe UI,sans-serif;max-width:700px">
<h3>Solicitud Cerrada por Falta de Insumos (EFDS-1735)</h3>
<p>Estimado(a) solicitante, la solicitud <strong>#${savedSol.consecutivo}</strong> fue valorada técnicamente, pero no es viable su atención inmediata por no disponibilidad de los materiales requeridos en sede ni disponibilidad presupuestal para compra oportuna.</p>
<p><strong>Causa registrada:</strong> ${motivoCierre}</p>
${insumosDesc ? `<p><strong>Materiales relacionados:</strong> ${insumosDesc}</p>` : ''}
<p>Esta necesidad ha sido consolidada en el reporte de requerimientos de abastecimiento de la Unidad de Mantenimiento e Infraestructura.</p>
</div>`,
    });

    return savedSol;
  }

  async confirmarRecepcionInsumos(
    idSolicitud: string,
    dto: ConfirmarRecepcionInsumosDto,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) throw new ForbiddenException(vrUser.errorMsg);
    const solicitud = await this.findById(idSolicitud);
    const vr = await this.validarRolesAsignador(user, solicitud);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);
    if (solicitud.estado !== 'EN_ESPERA_DE_INSUMOS') {
      throw new ConflictException(
        `Solo se puede confirmar recepción de insumos en estado EN_ESPERA_DE_INSUMOS. Estado actual: ${solicitud.estado}`,
      );
    }
    solicitud.estado = 'EN_PROGRESO';
    solicitud.esperaInsumosFlag = false;
    const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
    this.pushAsignacion(solicitud, {
      accion: 'RECEPCION_MATERIALES_Y_PASO_A_EJECUCION',
      tecnicoCodigo: t.codigo ?? null,
      tecnicoNombreDisplay: t.nombre ?? null,
      motivo: (dto?.observaciones || '').trim() || 'Materiales recibidos. Inicia ejecución del trabajo.',
      observaciones: null,
      user: user as AuthUser,
    });
    const savedRecepcion = await this.mantenimientoRepo.save(solicitud);
    await this.notificarAlSolicitante(savedRecepcion, {
      tipo: 'RECEPCION_INSUMOS_CONFIRMADA',
      titulo: `Insumos recibidos para solicitud #${savedRecepcion.consecutivo}`,
      mensaje: `Se ha confirmado la recepción de insumos. La solicitud avanza a ejecución.`,
      icono: 'PackageCheck',
      color: '#15803d',
      prioridad: 'Media',
      textoAccion: 'Ver solicitud',
      emailSubject: `[UMI] Solicitud #${savedRecepcion.consecutivo}: Insumos recibidos, inicia ejecución`,
      emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#15803d">Insumos Recibidos</h3>
<p style="margin:0 0 8px">Se confirmó la recepción de materiales para la solicitud <strong>#${savedRecepcion.consecutivo}</strong>.</p>
<p style="margin:0 0 8px">El trabajo continúa en estado <strong>EN_PROGRESO</strong>.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedRecepcion)}" style="display:inline-block;padding:6px 14px;background:#15803d;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud</a></p>
</div>`,
    });
    await this.notificarTecnicoAsignado(savedRecepcion, {
      tipo: 'RECEPCION_INSUMOS_CONFIRMADA_TECNICO',
      titulo: `Insumos disponibles para solicitud #${savedRecepcion.consecutivo}`,
      mensaje: `Se confirmó la recepción de materiales. Puedes continuar con la ejecución del trabajo.`,
      icono: 'Wrench',
      color: '#15803d',
      prioridad: 'Media',
      textoAccion: 'Ejecutar trabajo',
      emailSubject: `[UMI] Insumos disponibles: Solicitud #${savedRecepcion.consecutivo}`,
      emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#15803d">Insumos Disponibles</h3>
<p style="margin:0 0 8px">Los materiales para la solicitud <strong>#${savedRecepcion.consecutivo}</strong> ya están disponibles.</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedRecepcion)}" style="display:inline-block;padding:6px 14px;background:#15803d;color:#fff;border-radius:6px;text-decoration:none">Proceder con la ejecución</a></p>
</div>`,
    });
    return savedRecepcion;
  }

  /**
   * Fase 2 / Req #4 / Sección 5 del Plan:
   * Micro-registro del técnico al verificar insumos recibidos (COMPLETA | PARCIAL | OBSERVADA).
   * No bloquea la ejecución. Registra trazabilidad inmutable en asignaciones.
   */
  async registrarRecepcionInsumosTecnico(
    idSolicitud: string,
    dto: NotaRecepcionInsumosTecnicoDto,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    if (!user || (!user.userId && !user.email)) {
      throw new ForbiddenException('Usuario no autenticado.');
    }
    const solicitud = await this.findById(idSolicitud);

    const check = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!check.puede) {
      throw new ForbiddenException(
        'Solo el técnico asignado a la solicitud o un gestor autorizado puede registrar la verificación de insumos.',
      );
    }

    const asignacionesPrevias = Array.isArray(solicitud.asignaciones) ? solicitud.asignaciones : [];
    const yaRegistrado = asignacionesPrevias.some(
      (a: any) => String(a?.accion) === 'RECEPCION_INSUMOS_TECNICO',
    );
    if (yaRegistrado) {
      throw new ConflictException(
        'La verificación técnica de insumos ya fue registrada previamente para esta solicitud.',
      );
    }

    const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
    const motivoTexto = `Verificación de entrega de insumos por técnico: ${dto.resultado}`;
    const obsJson = JSON.stringify({
      resultado: dto.resultado,
      observaciones: (dto.observaciones || '').trim(),
      fecha: new Date().toISOString(),
    });

    this.pushAsignacion(solicitud, {
      accion: 'RECEPCION_INSUMOS_TECNICO',
      tecnicoCodigo: check.tecnicoCodigo || t.codigo || null,
      tecnicoNombreDisplay: check.tecnicoNombre || t.nombre || null,
      motivo: motivoTexto,
      observaciones: obsJson,
      user: user as AuthUser,
    });

    const savedVerif = await this.mantenimientoRepo.save(solicitud);

    if (dto.resultado === 'OBSERVADA' || dto.resultado === 'PARCIAL') {
      await this.notificarEncargadosUMI(savedVerif, {
        tipo: 'UMI_INSUMOS_VERIFICACION_NOVEDAD',
        titulo: `Novedad en insumos: Solicitud #${savedVerif.consecutivo} (${dto.resultado})`,
        mensaje: `El técnico registró verificación técnica de insumos con estado ${dto.resultado}. Obs: ${dto.observaciones || 'Sin detalles'}.`,
        icono: 'AlertTriangle',
        color: '#e11d48',
        prioridad: 'Alta',
        textoAccion: 'Ver solicitud',
        emailSubject: `[UMI] Novedad insumos (${dto.resultado}): Solicitud #${savedVerif.consecutivo}`,
        emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#e11d48">Novedad en Verificación de Insumos</h3>
<p style="margin:0 0 8px">El técnico asignado reportó novedad con estado <strong>${dto.resultado}</strong> para la solicitud <strong>#${savedVerif.consecutivo}</strong>.</p>
<p style="margin:0 0 8px"><strong>Observaciones:</strong> ${dto.observaciones || 'Sin observaciones registradas'}</p>
<p style="margin:0 0 16px"><a href="${this.solicitudAccionUrl(savedVerif)}" style="display:inline-block;padding:6px 14px;background:#e11d48;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud</a></p>
</div>`,
      });
    }

    return savedVerif;
  }

  async obtenerCierreTecnico(
    idSolicitud: string,
    _user: AuthUser | null | undefined,
  ): Promise<CierreTecnicoResponse> {
    const solicitud = await this.findById(idSolicitud);
    return {
      cerrado: !!solicitud.fechaCierreTecnico,
      idSolicitud: solicitud.idSolicitud,
      consecutivo: solicitud.consecutivo,
      fechaCierreTecnico: solicitud.fechaCierreTecnico,
      usuarioCierreTecnicoId: solicitud.usuarioCierreTecnicoId,
      responsableCierreDisplay: solicitud.responsableCierreDisplay,
      trabajoRealizado: solicitud.trabajoRealizado,
      observacionesCierre: solicitud.observacionesCierre,
      costoFinalEfectivoCop: Number(solicitud.costoFinalEfectivoCop || 0),
      evidenciasCierre: Array.isArray(solicitud.evidenciasCierre) ? solicitud.evidenciasCierre : [],
      requiereSeguimiento: !!solicitud.requiereSeguimiento,
    };
  }

  // ---------------------------------------------------------------------------
  // Notificaciones EFDS-1737 RF-INF-008 — módulo campanita + correo electrónico
  // Patrón singleton fire-and-forget; si NotificationClientService no está
  // inyectado (entorno Jest/spec) se convierte en no-op sin romper nada.
  // ---------------------------------------------------------------------------

  private readonly CORREO_OTIC_DESTINO: string = process.env.OTIC_NOTIFICATION_EMAIL ?? 'desarrollo.ccd@esap.edu.co';

  private solicitudAccionUrl(solicitud: SolicitudMantenimiento): string {
    return buildSolicitudInfraestructuraUrl(solicitud.idSolicitud, solicitud.consecutivo);
  }

  private async notificarOTIC(
    solicitud: SolicitudMantenimiento,
    args: { evento: string; motivo?: string; observaciones?: string; clave: string },
  ): Promise<void> {
    if (!this.notificaciones) return;
    try {
      const politica = await this.resolverPoliticaNotificacion(args.clave);
      if (!politica.enviarCorreo) {
        this.notifLogger.log(
          `[NOTIF_UMI_CONFIG] Correo OTIC "${args.clave}" omitido (${politica.motivoOmision || `canal=${politica.canalAplicado}`}) para solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud}`,
        );
        return;
      }
      const url = this.solicitudAccionUrl(solicitud);
      const rad = solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8);
      const subject = `[OTIC][Atención Tecnológica] Solicitud #${rad} - ${args.evento}`;
      const html = buildEmailTemplateAvisoESAP({
        titulo: `Solicitud remitida a TI (OTIC) - #${rad}`,
        etiqueta: 'Remisión TI',
        mensajeHtml: `<p style="margin:0;">Se ha registrado un evento de gesti&oacute;n tecnol&oacute;gica para la solicitud <strong>#${rad}</strong> que requiere atenci&oacute;n de la Oficina de Tecnolog&iacute;as de la Informaci&oacute;n y las Comunicaciones (OTIC).</p>`,
        detalles: [
          { label: 'Solicitud', value: `#${solicitud.consecutivo ?? solicitud.idSolicitud}` },
          { label: 'Evento', value: args.evento },
          {
            label: 'Solicitante',
            value: `${solicitud.solicitanteNombre ?? 'N/A'} (${solicitud.usuarioSolicitanteEmail ?? solicitud.solicitanteEmail ?? 'N/A'})`,
          },
          { label: 'Sede / Ubicación', value: solicitud.sede?.nombre ?? solicitud.ubicacionAdicionalTexto ?? solicitud.idSede ?? 'N/A' },
          { label: 'Descripción', value: solicitud.descripcion ?? 'N/A' },
          ...(args.motivo ? [{ label: 'Motivo de remisión', value: args.motivo }] : []),
          ...(args.observaciones ? [{ label: 'Observaciones', value: args.observaciones }] : []),
        ],
        urlAcceso: url,
        textoBoton: 'Ingresar a la Solicitud',
      });
      this.notifLogger.log(
        `[EMAIL_DISPATCH][OTIC] Despachando notificación a OTIC (${this.CORREO_OTIC_DESTINO}) | Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud} | Evento: ${args.evento}`,
      );
      const ok = await this.notificaciones.sendEmail(this.CORREO_OTIC_DESTINO, subject, html, false, args.clave);
      if (ok) {
        this.notifLogger.log(
          `[EMAIL_DISPATCH][OTIC][OK] Correo entregado exitosamente a OTIC (${this.CORREO_OTIC_DESTINO}) para evento ${args.evento}`,
        );
      } else {
        this.notifLogger.warn(
          `[EMAIL_DISPATCH][OTIC][WARN] Despacho de correo a OTIC (${this.CORREO_OTIC_DESTINO}) no se completó. Verifique logs [EMAIL_DISPATCH].`,
        );
      }
    } catch (err: any) {
      this.notifLogger.error(
        `[EMAIL_DISPATCH][OTIC] Error en notificación OTIC para solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud}: ${err?.message ?? err}`,
      );
    }
  }

  private esSolicitudRadicadaExternamente(solicitud: SolicitudMantenimiento): boolean {
    return (
      String(solicitud.origenRadicacion || '').trim().toUpperCase() === 'PORTAL_PUBLICO' ||
      !String(solicitud.usuarioSolicitanteId || '').trim()
    );
  }

  private urlCalificacionPublicaSiAplica(solicitud: SolicitudMantenimiento): string | null {
    if (!this.esSolicitudRadicadaExternamente(solicitud)) return null;
    const email = String(solicitud.solicitanteEmail || solicitud.usuarioSolicitanteEmail || '').trim().toLowerCase();
    if (!email) return null;
    return buildCalificacionPublicaUrl(solicitud.idSolicitud, email);
  }

  private async notificarAlSolicitante(
    solicitud: SolicitudMantenimiento,
    payload: {
      tipo: string;
      titulo: string;
      mensaje: string;
      icono?: string;
      color?: string;
      prioridad?: SendNotificationDto['prioridad'];
      textoAccion?: string;
      urlAccionOverride?: string;
      emailHtml: string;
      emailSubject: string;
    },
  ): Promise<void> {
    if (!this.notificaciones) return;
    try {
      const politica = await this.resolverPoliticaNotificacion(payload.tipo);
      if (!politica.enviarCampana && !politica.enviarCorreo) {
        this.notifLogger.verbose(
          `[NOTIF_UMI_CONFIG] [${solicitud.idSolicitud}] evento "${payload.tipo}" omitido (${politica.motivoOmision || 'desactivado'})`,
        );
        return;
      }
      const destinatarioId = String(solicitud.usuarioSolicitanteId || '').trim();
      let destinatarioEmail = String(solicitud.usuarioSolicitanteEmail ?? solicitud.solicitanteEmail ?? '').trim();
      if (!destinatarioId && !destinatarioEmail) {
        this.notifLogger.debug(`[${solicitud.idSolicitud}] sin solicitante para notificar evento ${payload.tipo}`);
        return;
      }
      const descripcion = `Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} · Radicada: ${String(solicitud.createdAt ?? '').slice(0, 10) || 'N/A'}`;
      const url = payload.urlAccionOverride || this.solicitudAccionUrl(solicitud);
      const emailHtmlInstitucional = envolverEmailEnPlantillaESAP({
        titulo: payload.titulo,
        contenidoHtml: payload.emailHtml,
        urlAcceso: url,
        textoBoton: payload.textoAccion ?? 'Ingresar a la Solicitud',
      });
      if (destinatarioId && politica.enviarCampana) {
        const dtoApp: Omit<SendNotificationDto, 'id_usuario_destinatario'> = {
          tipo_notificacion: payload.tipo,
          titulo: payload.titulo,
          mensaje: payload.mensaje,
          descripcion_corta: descripcion,
          icono: payload.icono ?? 'ClipboardCheck',
          color: payload.color ?? '#0f766e',
          prioridad: payload.prioridad ?? 'Media',
          categoria: 'UMI-MANTENIMIENTO',
          tiene_accion: true,
          texto_boton_accion: payload.textoAccion ?? 'Ver solicitud',
          url_accion: url,
          datos_adicionales: {
            modulo: 'UMI',
            idSolicitud: solicitud.idSolicitud,
            radicado: solicitud.consecutivo,
            estado: solicitud.estado,
            tipo: payload.tipo,
          },
        };
        const emailOpts = politica.enviarCorreo && destinatarioEmail
          ? { subject: payload.emailSubject, html: emailHtmlInstitucional }
          : undefined;
        await this.notificaciones.notifyUserById(destinatarioId, dtoApp, emailOpts);
        this.notifLogger.verbose(`[${solicitud.idSolicitud}] notificación "${payload.tipo}" enviada a solicitante ${destinatarioId} (canal=${politica.canalAplicado})`);
      } else if (politica.enviarCorreo) {
        if (!destinatarioEmail && destinatarioId && typeof (this.notificaciones as any)?.getUserDetailsById === 'function') {
          try {
            const detail = await this.notificaciones.getUserDetailsById(destinatarioId);
            if (detail?.email) destinatarioEmail = detail.email;
          } catch {}
        }
        if (destinatarioEmail) {
          await this.notificaciones.sendEmail(destinatarioEmail, payload.emailSubject, emailHtmlInstitucional, false, payload.tipo);
          this.notifLogger.verbose(`[${solicitud.idSolicitud}] correo "${payload.tipo}" enviado a ${destinatarioEmail} (canal=${politica.canalAplicado})`);
        }
      }
    } catch (err: any) {
      this.notifLogger.warn(`[${solicitud.idSolicitud}] notificación "${payload.tipo}" falló: ${err?.message ?? err}`);
    }
  }

  private async notificarTecnicoAsignado(
    solicitud: SolicitudMantenimiento,
    args: {
      tipo: string;
      titulo: string;
      mensaje: string;
      color?: string;
      icono?: string;
      prioridad?: SendNotificationDto['prioridad'];
      textoAccion?: string;
      emailSubject: string;
      emailHtml: string;
    },
  ): Promise<void> {
    if (!this.notificaciones) return;
    try {
      const politica = await this.resolverPoliticaNotificacion(args.tipo);
      if (!politica.enviarCampana && !politica.enviarCorreo) {
        this.notifLogger.verbose(
          `[NOTIF_UMI_CONFIG] [${solicitud.idSolicitud}] evento técnico "${args.tipo}" omitido (${politica.motivoOmision || 'desactivado'})`,
        );
        return;
      }
      let tecUserId: string | undefined = solicitud.idTecnicoAsignado;
      let tecEmail: string | undefined;

      if (tecUserId) {
        if (typeof (this.notificaciones as any)?.getUserDetailsById === 'function') {
          try {
            const detail = await this.notificaciones.getUserDetailsById(tecUserId);
            if (detail?.email) tecEmail = detail.email;
          } catch {}
        }
      }

      if (!tecUserId) {
        const t = this.extraerTecnicoCodigoDesdeResponsable(solicitud);
        const codigoTec = (t.codigo || '').toString().trim();
        if (codigoTec) {
          try {
            const tec = await this.resolverTecnicoActivo(codigoTec);
            if (tec?.idTecnicoAsignado) {
              tecUserId = tec.idTecnicoAsignado;
              const md = (tec.metadata && typeof tec.metadata === 'object') ? (tec.metadata as any) : {};
              if (!tecEmail && Array.isArray(md.correos) && md.correos[0]) {
                tecEmail = md.correos[0];
              }
              if (typeof (this.notificaciones as any)?.getUserDetailsById === 'function') {
                try {
                  const detail = await this.notificaciones.getUserDetailsById(tecUserId);
                  if (detail?.email) tecEmail = detail.email;
                } catch {}
              }
            }
          } catch (_e) {
            // fallback
          }
        }
      }

      if (!tecUserId && solicitud.responsableAsignado) {
        try {
          const rows = await this.dataSource.query(
            `SELECT u.id_user::text AS id_user, COALESCE(p.dir_email, u.username) AS email
               FROM auth."user" u
               JOIN auth.personas p ON p.id_person = u.id_person
               JOIN auth.user_roles ur ON ur.id_user = u.id_user
               JOIN auth.role r ON r.id = ur.id_rol
              WHERE r.code IN ('TECNICO_ELECTRICO_ESPECIALIZADO', 'TECNICO_UMI_MULTIPROPOSITO')
                AND ($1 ILIKE '%' || p.nom_largo || '%' OR $1 ILIKE '%' || u.username || '%')
              LIMIT 1`,
            [solicitud.responsableAsignado],
          );
          if (rows && rows.length > 0) {
            tecUserId = rows[0].id_user;
            tecEmail = rows[0].email;
          }
        } catch (_e) {
          // fallback
        }
      }

      this.notifLogger.log(
        `[NOTIFICACION_DEBUG][TECNICO] Solicitud #${solicitud.consecutivo} | Evento: ${args.tipo} | tecUserId: ${tecUserId || 'N/A'} | Email: ${tecEmail || 'N/A'} | Canal: ${politica.canalAplicado}`,
      );

      if (!tecUserId && !tecEmail) {
        this.notifLogger.warn(`[NOTIFICACION_DEBUG] No se pudo identificar técnico para solicitud #${solicitud.consecutivo}`);
        return;
      }

      const url = this.solicitudAccionUrl(solicitud);
      const descripcion = `#${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} · ${solicitud.estado ?? 'N/A'}`;
      const emailHtmlInstitucional = envolverEmailEnPlantillaESAP({
        titulo: args.titulo,
        contenidoHtml: args.emailHtml,
        urlAcceso: url,
        textoBoton: args.textoAccion ?? 'Ingresar a la Solicitud',
      });
      if (tecUserId && politica.enviarCampana) {
        const dto: Omit<SendNotificationDto, 'id_usuario_destinatario'> = {
          tipo_notificacion: args.tipo,
          titulo: args.titulo,
          mensaje: args.mensaje,
          descripcion_corta: descripcion,
          icono: args.icono ?? 'Wrench',
          color: args.color ?? '#0369a1',
          prioridad: args.prioridad ?? 'Media',
          categoria: 'UMI-MANTENIMIENTO',
          tiene_accion: true,
          texto_boton_accion: args.textoAccion ?? 'Ver solicitud',
          url_accion: url,
          datos_adicionales: {
            modulo: 'UMI',
            idSolicitud: solicitud.idSolicitud,
            radicado: solicitud.consecutivo,
            estado: solicitud.estado,
          },
        };
        const emailOpts = politica.enviarCorreo && tecEmail
          ? { subject: args.emailSubject, html: emailHtmlInstitucional }
          : undefined;
        await this.notificaciones.notifyUserById(tecUserId, dto, emailOpts);
      } else if (politica.enviarCorreo && tecEmail) {
        await this.notificaciones.sendEmail(tecEmail, args.emailSubject, emailHtmlInstitucional, false, args.tipo);
      }
    } catch (err: any) {
      this.notifLogger.warn(`[${solicitud.idSolicitud}] notificación técnico falló: ${err?.message ?? err}`);
    }
  }

  private async notificarEncargadosUMI(
    solicitud: SolicitudMantenimiento,
    payload: {
      tipo: string;
      titulo: string;
      mensaje: string;
      icono?: string;
      color?: string;
      prioridad?: SendNotificationDto['prioridad'];
      textoAccion?: string;
      emailHtml: string;
      emailSubject: string;
    },
  ): Promise<void> {
    if (!this.notificaciones) return;
    try {
      const politica = await this.resolverPoliticaNotificacion(payload.tipo);
      if (!politica.enviarCampana && !politica.enviarCorreo) {
        this.notifLogger.verbose(
          `[NOTIF_UMI_CONFIG] [${solicitud.idSolicitud}] evento Encargados UMI "${payload.tipo}" omitido (${politica.motivoOmision || 'desactivado'})`,
        );
        return;
      }
      this.notifLogger.log(
        `[NOTIFICACION_DEBUG][EVENTO] Notificando a Encargados UMI (P2) | Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud} | Tipo: ${payload.tipo} | Canal: ${politica.canalAplicado}`,
      );
      const encargados = await this.notificaciones.getEncargadosUmi();
      const url = this.solicitudAccionUrl(solicitud);
      const descripcion = `Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} · ${solicitud.estado ?? 'N/A'}`;

      if (encargados.length === 0) {
        this.notifLogger.warn(`[NOTIFICACION_DEBUG] No hay encargados UMI con rol P2/P5 en auth.user_roles.`);
        return;
      }

      const emailHtmlInstitucional = envolverEmailEnPlantillaESAP({
        titulo: payload.titulo,
        contenidoHtml: payload.emailHtml,
        urlAcceso: url,
        textoBoton: payload.textoAccion ?? 'Ingresar a la Solicitud',
      });

      for (const enc of encargados) {
        if (politica.enviarCampana) {
          const dtoApp: Omit<SendNotificationDto, 'id_usuario_destinatario'> = {
            tipo_notificacion: payload.tipo,
            titulo: payload.titulo,
            mensaje: payload.mensaje,
            descripcion_corta: descripcion,
            icono: payload.icono ?? 'Bell',
            color: payload.color ?? '#2563eb',
            prioridad: payload.prioridad ?? 'Media',
            categoria: 'UMI-MANTENIMIENTO',
            tiene_accion: true,
            texto_boton_accion: payload.textoAccion ?? 'Ver solicitud',
            url_accion: url,
            datos_adicionales: {
              modulo: 'UMI',
              idSolicitud: solicitud.idSolicitud,
              radicado: solicitud.consecutivo,
              estado: solicitud.estado,
              tipo: payload.tipo,
            },
          };
          const emailOpts = politica.enviarCorreo && enc.email
            ? { subject: payload.emailSubject, html: emailHtmlInstitucional }
            : undefined;
          await this.notificaciones.notifyUserById(enc.id_user, dtoApp, emailOpts);
        } else if (politica.enviarCorreo && enc.email) {
          await this.notificaciones.sendEmail(enc.email, payload.emailSubject, emailHtmlInstitucional, false, payload.tipo);
        }
      }
    } catch (err: any) {
      this.notifLogger.warn(`[${solicitud.idSolicitud}] notificación Encargados UMI falló: ${err?.message ?? err}`);
    }
  }

  private async notificarTecnicoAsignadoReapertura(
    solicitud: SolicitudMantenimiento,
    args: { obs: string; conteo: number; slaHoras: number },
  ): Promise<void> {
    if (!this.notificaciones) return;
    const url = this.solicitudAccionUrl(solicitud);
    const html = `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px">Solicitud UMI reabierta tras rechazo de conformidad</h3>
<p style="margin:0 0 8px"><strong>Solicitud:</strong> #${solicitud.consecutivo ?? solicitud.idSolicitud}</p>
<p style="margin:0 0 8px"><strong>Motivo rechazo conformidad:</strong> ${args.obs}</p>
<p style="margin:0 0 8px"><strong>Nuevo SLA:</strong> ${args.slaHoras} horas a partir de ahora.</p>
<p style="margin:0 0 16px"><a href="${url}" style="display:inline-block;padding:6px 14px;background:#b45309;color:#fff;border-radius:6px;text-decoration:none">Ir a la solicitud</a></p>
</div>`;
    await this.notificarTecnicoAsignado(solicitud, {
      tipo: 'UMI_CONFORMIDAD_RECHAZADA_Y_REABIERTA_TECNICO',
      titulo: 'Solicitud UMI reabierta tras rechazo de conformidad',
      mensaje: `El área solicitante rechazó el cierre técnico y la solicitud ha vuelto a EN_PROGRESO. Motivo del rechazo: ${args.obs}`,
      icono: 'RotateCcw',
      color: '#b45309',
      prioridad: 'Alta',
      textoAccion: 'Gestionar reapertura',
      emailSubject: `[UMI] Reapertura solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} (rechazo #${args.conteo})`,
      emailHtml: html,
    });
  }

  private plantillaEmailCierreTecnico(solicitud: SolicitudMantenimiento, args: { displayTecnico: string; resumen: string; plazoH: number }): { subject: string; html: string } {
    const url = this.solicitudAccionUrl(solicitud);
    const subject = `[UMI] Cierre técnico de solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} — Plazo para conformidad ${args.plazoH}h`;
    const html = `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#0f766e">Cierre técnico registrado</h3>
<p style="margin:0 0 8px"><strong>Solicitud:</strong> #${solicitud.consecutivo ?? solicitud.idSolicitud}</p>
<p style="margin:0 0 8px"><strong>Categoría:</strong> ${(solicitud as any).categoriaNombre ?? 'Categoría UMI'} · <strong>Técnico responsable:</strong> ${args.displayTecnico}</p>
<p style="margin:0 0 8px"><strong>Resumen:</strong> ${args.resumen}</p>
<p style="margin:0 0 16px">Tienes <strong>${args.plazoH} horas hábiles</strong> para revisar el trabajo realizado y dar conformidad o rechazar indicando las observaciones. Vencido el plazo la solicitud se cerrará automáticamente como <em>sin respuesta del área</em>.</p>
<p style="margin:0 0 16px"><a href="${url}" style="display:inline-block;padding:6px 14px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none">Revisar conformidad</a></p>
</div>`;
    return { subject, html };
  }

  private plantillaEmailConfirmacion(solicitud: SolicitudMantenimiento, args: { usuario: string }): { subject: string; html: string } {
    const url = this.solicitudAccionUrl(solicitud);
    const subject = `[UMI] Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} cerrada a satisfacción`;
    const html = `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#115e59">Solicitud cerrada</h3>
<p style="margin:0 0 8px">El área solicitante (<strong>${args.usuario}</strong>) confirmó conformidad con el trabajo realizado.</p>
<p style="margin:0 0 16px"><a href="${url}" style="display:inline-block;padding:6px 14px;background:#115e59;color:#fff;border-radius:6px;text-decoration:none">Ver solicitud cerrada</a></p>
</div>`;
    return { subject, html };
  }

  private plantillaEmailRechazoYReapertura(solicitud: SolicitudMantenimiento, args: { usuario: string; obs: string; slaH: number; conteo: number }): { subject: string; html: string } {
    const url = this.solicitudAccionUrl(solicitud);
    const subject = `[UMI] Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} reabierta (rechazo #${args.conteo})`;
    const html = `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#b45309">Conformidad rechazada — solicitud reabierta</h3>
<p style="margin:0 0 8px"><strong>Usuario:</strong> ${args.usuario}</p>
<p style="margin:0 0 8px"><strong>Observaciones del rechazo:</strong> ${args.obs}</p>
<p style="margin:0 0 8px">La solicitud ha regresado al estado <strong>EN_PROGRESO</strong> con un nuevo SLA de <strong>${args.slaH} horas</strong>.</p>
<p style="margin:0 0 16px"><a href="${url}" style="display:inline-block;padding:6px 14px;background:#b45309;color:#fff;border-radius:6px;text-decoration:none">Gestionar reapertura</a></p>
</div>`;
    return { subject, html };
  }

  private plantillaEmailSinRespuesta(solicitud: SolicitudMantenimiento): { subject: string; html: string } {
    const url = this.solicitudAccionUrl(solicitud);
    const subject = `[UMI] Solicitud #${solicitud.consecutivo ?? solicitud.idSolicitud.slice(0, 8)} cerrada automáticamente (sin respuesta)`;
    const html = `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<h3 style="margin:0 0 8px;color:#475569">Cierre por vencimiento del plazo de conformidad</h3>
<p style="margin:0 0 8px">No se recibió respuesta del área solicitante dentro del plazo establecido. La solicitud ha sido cerrada automáticamente con el resultado <strong>Sin respuesta</strong>.</p>
<p style="margin:0 0 16px"><a href="${url}" style="display:inline-block;padding:6px 14px;background:#475569;color:#fff;border-radius:6px;text-decoration:none">Consultar solicitud cerrada</a></p>
</div>`;
    return { subject, html };
  }

  async cerrarTecnicamente(
    idSolicitud: string,
    dto: CerrarTecnicamenteDto,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const solicitud = await this.findById(idSolicitud);
    const esTI = (solicitud.areaResponsableActual || '').toUpperCase() === 'TI';
    if (esTI) {
      throw new BadRequestException('Las solicitudes TI no pasan por cierre técnico físico UMI.');
    }
    const per = await this.usuarioPuedeOperarComoTecnicoAsignado(solicitud, user);
    if (!per.puede) {
      throw new ForbiddenException('No está autorizado para cerrar técnicamente esta solicitud.');
    }
    await this.validarEspecializacionCS002(solicitud, per, user);
    if (solicitud.estado !== 'EN_PROGRESO') {
      throw new ConflictException(
        `La solicitud debe estar en estado EN_PROGRESO para cerrar técnicamente. Estado actual: ${solicitud.estado}`,
      );
    }

    // [EFDS-2355] Regla de negocio bloqueante: Si la solicitud requiere Visto Bueno (VoBo),
    // no se puede formalizar el cierre técnico hasta que Coordinación haya emitido su aprobación.
    if (solicitud.requiereVoBo && solicitud.voboAprobado !== true) {
      throw new BadRequestException(
        'Esta solicitud requiere Visto Bueno institucional (VoBo) sobre la valoración técnica. No se puede formalizar el cierre técnico hasta contar con la aprobación de Coordinación.',
      );
    }


    // [EFDS-2354] Regla de negocio bloqueante: Si requiere contratación / compra externa,
    // es obligatorio contar con soporte auditable (orden de compra, contrato, remisión o factura)
    // y constancia de recepción conforme de insumos antes de autorizar el cierre.
    if (solicitud.requiereContratacion) {
      const evidenciasDto: any[] = Array.isArray(dto.evidencias) ? dto.evidencias : [];
      const tieneSoporteContratacion = evidenciasDto.some(
        (e) =>
          e.categoria === 'SOPORTE_CONTRATACION' ||
          e.categoria === 'ACTA_RECEPCION_INSUMOS' ||
          e.categoria === 'ACTA_RECIBO_SATISFACCION',
      );

      const asignacionesPrevias = Array.isArray(solicitud.asignaciones) ? (solicitud.asignaciones as any[]) : [];
      const tieneRecepcionInsumosConforme =
        asignacionesPrevias.some((a: any) => {
          if (a.accion === 'RECEPCION_MATERIALES_Y_PASO_A_EJECUCION') return true;
          if (a.accion === 'RECEPCION_INSUMOS_TECNICO') {
            try {
              const parsed = typeof a.observaciones === 'string' ? JSON.parse(a.observaciones) : a.observaciones;
              return parsed?.resultado === 'COMPLETA';
            } catch {
              return String(a.motivo || '').includes('COMPLETA');
            }
          }
          return false;
        }) ||
        evidenciasDto.some(
          (e) => e.categoria === 'ACTA_RECEPCION_INSUMOS' || e.categoria === 'ACTA_RECIBO_SATISFACCION',
        );

      if (!tieneSoporteContratacion) {
        throw new BadRequestException(
          'Esta solicitud requiere contratación: Es obligatorio adjuntar el soporte de contratación/compra (orden de compra, contrato, remisión o factura) o acta de recepción de insumos antes de proceder al cierre técnico.',
        );
      }

      if (!tieneRecepcionInsumosConforme) {
        throw new BadRequestException(
          'Esta solicitud requiere contratación: Se debe registrar la verificación técnica conforme de recepción de insumos (o adjuntar el acta de recepción de insumos) antes de proceder al cierre técnico.',
        );
      }
    }

    const ahora = new Date();
    const costo = Number(dto.costoFinalEfectivoCop || 0);
    const nEvidencias = Array.isArray(dto.evidencias) ? dto.evidencias.length : 0;
    const displayTecnico =
      per.tecnicoCodigo && per.tecnicoNombre
        ? `${per.tecnicoCodigo} · ${per.tecnicoNombre}`
        : per.tecnicoNombre || user?.username || 'Usuario sin nombre';

    solicitud.estado = 'COMPLETADA';
    solicitud.fechaCierreTecnico = ahora;
    solicitud.usuarioCierreTecnicoId = user?.userId || undefined;
    solicitud.responsableCierreDisplay = displayTecnico;
    solicitud.trabajoRealizado = dto.trabajoRealizado;
    solicitud.observacionesCierre = dto.observaciones ?? undefined;
    solicitud.costoFinalEfectivoCop = costo;
    solicitud.evidenciasCierre = Array.isArray(dto.evidencias) ? dto.evidencias.map((e: any) => ({ ...e })) : [];
    solicitud.requiereSeguimiento = !!dto.requiereSeguimiento;
    solicitud.fechaEjecucion = solicitud.fechaEjecucion ?? ahora.toISOString().slice(0, 10);

    solicitud.fechaLimiteConformidad = await this.calcularFechaLimiteConformidad(ahora);
    solicitud.conteoReaperturasConformidad = 0;
    solicitud.resultadoConformidad = undefined;
    solicitud.fechaConformidad = undefined;
    solicitud.observacionesConformidad = undefined;
    solicitud.usuarioConformidadId = undefined;
    solicitud.responsableConformidadDisplay = undefined;

    const costoTxt = `$${Math.round(costo).toLocaleString('es-CO')} COP`;
    const motivoResumen = `Cierre técnico registrado. ${nEvidencias} evidencia(s) adjunta(s). Costo final ${costoTxt}.`;
    const obsTxt = [
      dto.observaciones ? `Obs: ${dto.observaciones}` : null,
      dto.requiereSeguimiento ? 'Marcado con requerimiento de seguimiento futuro.' : null,
    ]
      .filter(Boolean)
      .join(' · ');

    const esCierreMayorOContractual = Boolean(
      solicitud.clasificacionMantenimiento === 'MAYOR' || solicitud.requiereContratacion
    );

    this.pushAsignacion(solicitud, {
      accion: (esCierreMayorOContractual ? 'CIERRE_TECNICO_CONTRATACION_VALIDADO' : 'CIERRE_TECNICO') as any,
      tecnicoCodigo: per.tecnicoCodigo ?? null,
      tecnicoNombreDisplay: per.tecnicoNombre ?? null,
      motivo: motivoResumen,
      observaciones: obsTxt || null,
      user: user as AuthUser,
    });

    await this.mantenimientoRepo.save(solicitud);
    const recienCerrada = await this.findById(idSolicitud);

    // [NOTIFICACION EFDS-1737] Inicio plazo de conformidad: notificación campanita + correo al solicitante.
    void (async () => {
      try {
        const email = this.plantillaEmailCierreTecnico(recienCerrada, {
          displayTecnico,
          resumen: motivoResumen,
          plazoH: PLAZO_CONFORMIDAD_HORAS_DEFAULT,
        });
        const urlCalifPublica = this.urlCalificacionPublicaSiAplica(recienCerrada);
        const rad = recienCerrada.consecutivo ?? recienCerrada.idSolicitud.slice(0, 8);
        const htmlSolicitante = urlCalifPublica
          ? `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px">
<p style="margin:0 0 8px"><strong>Solicitud:</strong> #${rad}</p>
<p style="margin:0 0 8px"><strong>Técnico responsable:</strong> ${displayTecnico}</p>
<p style="margin:0 0 8px"><strong>Resumen del cierre:</strong> ${motivoResumen}</p>
${recienCerrada.trabajoRealizado ? `<p style="margin:0 0 8px"><strong>Trabajo realizado:</strong> ${recienCerrada.trabajoRealizado}</p>` : ''}
<p style="margin:0 0 12px">Tu solicitud ha sido atendida. Puedes <strong>calificar el servicio recibido (1 a 5 estrellas)</strong> y confirmar el cierre directamente desde el siguiente botón, sin necesidad de iniciar sesión.</p>
</div>`
          : email.html;
        await this.notificarAlSolicitante(recienCerrada, {
          tipo: 'UMI_CONFORMIDAD_CIERRE_TECNICO_PENDIENTE',
          titulo: urlCalifPublica
            ? `Cierre técnico registrado — Califica el servicio (#${rad})`
            : 'Cierre técnico registrado — Revisa y da conformidad',
          mensaje: urlCalifPublica
            ? `La solicitud #${rad} fue atendida por ${displayTecnico}. Califica el servicio recibido sin iniciar sesión.`
            : `La solicitud #${rad} fue marcada como COMPLETADA por ${displayTecnico}. Dispones de ${PLAZO_CONFORMIDAD_HORAS_DEFAULT}h para confirmar o rechazar la conformidad.`,
          icono: 'ClipboardCheck',
          color: '#0f766e',
          prioridad: 'Alta',
          textoAccion: urlCalifPublica ? 'Calificar servicio' : 'Dar conformidad / Rechazar',
          urlAccionOverride: urlCalifPublica || undefined,
          emailHtml: htmlSolicitante,
          emailSubject: urlCalifPublica
            ? `[UMI] Solicitud #${rad} atendida — Califica el servicio recibido`
            : email.subject,
        });
        await this.notificarEncargadosUMI(recienCerrada, {
          tipo: 'UMI_CIERRE_TECNICO_REGISTRADO_ENCARGADO',
          titulo: `Cierre técnico registrado para solicitud #${rad}`,
          mensaje: `El técnico ${displayTecnico} completó los trabajos. Solicitud avanza a PENDIENTE_CONFORMIDAD del usuario solicitante.`,
          icono: 'ClipboardCheck',
          color: '#0f766e',
          prioridad: 'Media',
          textoAccion: 'Ver cierre técnico',
          emailSubject: `[UMI] Cierre técnico registrado: Solicitud #${rad}`,
          emailHtml: email.html,
        });
      } catch (err: any) {
        this.notifLogger.warn(`[${recienCerrada.idSolicitud}] notificación cierre técnico falló: ${err?.message ?? err}`);
      }
    })();

    return recienCerrada;
  }

  // ---------------------------------------------------------------------------
  // EFDS-1737 RF-INF-008. Conformidad del Área Solicitante
  // ---------------------------------------------------------------------------

  private usuarioEsSolicitanteConforme(
    solicitud: SolicitudMantenimiento,
    user: AuthUser | null | undefined,
  ): boolean {
    // EFDS-1737 L17: actor conformidad/devolver = (a) solicitante original match, OR (b) bypass SUPER_ADMIN / ADMIN_FUNCIONAL / ADMIN_FUNCIONAL_INFRA.
    // NOTA: NO usar usuarioEsSuperAdminOAsignador (aquí incluye P2 Analista Asignador por GESTOR_MANTENIMIENTO → no queremos P2 acceda conformidad/devolver).
    if (this.bypassConformidadAutorizado(user)) return true;
    if (!user) return false;
    const userEmail = String(user.email || '').toLowerCase().trim();
    const solEmail = String(solicitud.usuarioSolicitanteEmail || solicitud.solicitanteEmail || '').toLowerCase().trim();
    const solUserId = String(solicitud.usuarioSolicitanteId || '').toLowerCase().trim();
    const currentUserId = String(user.userId || '').toLowerCase().trim();
    if (currentUserId && solUserId && currentUserId === solUserId) return true;
    if (userEmail && solEmail && userEmail === solEmail) return true;
    return false;
  }

  private estadoEsValidoParaConformidad(solicitud: SolicitudMantenimiento): boolean {
    return (solicitud.estado || '').toUpperCase() === 'COMPLETADA';
  }

  async confirmarConformidad(
    idSolicitud: string,
    dto: ConfirmarConformidadDto,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    if (!user || !Array.isArray(user.roles) || user.roles.length === 0) {
      throw new ForbiddenException('Usuario autenticado requerido para confirmar conformidad.');
    }
    const solicitud = await this.findById(idSolicitud);
    if (!this.estadoEsValidoParaConformidad(solicitud)) {
      throw new ConflictException(
        `Sólo se puede confirmar conformidad sobre solicitudes en COMPLETADA. Estado actual: ${solicitud.estado}`,
      );
    }
    if (!this.usuarioEsSolicitanteConforme(solicitud, user)) {
      throw new ForbiddenException(
        'No está autorizado para confirmar conformidad de esta solicitud: debe ser el área solicitante o administrador.',
      );
    }

    const ahora = new Date();
    solicitud.estado = 'CERRADA';
    solicitud.fechaConformidad = ahora;
    solicitud.usuarioConformidadId = user.userId;
    solicitud.responsableConformidadDisplay = user.username;
    solicitud.resultadoConformidad = 'CONFIRMADA';
    solicitud.observacionesConformidad = dto.observacionesConformidad?.trim() || undefined;

    // ===== EFDS-1738 RF-INF-009 Calificación del Servicio Recibido 1-5 =====
    if (esCalificacionValida(dto.calificacionServicio)) {
      solicitud.calificacionServicio = dto.calificacionServicio;
      solicitud.fechaCalificacion = ahora;
      solicitud.usuarioCalificacionId = user.userId;
      solicitud.responsableCalificacionDisplay = user.username;
    } else if (!CALIFICACION_SERVICIO_OPCIONAL_DEFAULT) {
      throw new BadRequestException(
        'Calificación del servicio (1-5) es obligatoria para confirmar conformidad EFDS-1738.',
      );
    } else {
      // OPCIONAL y no vino rating válido: guardar NULL para no contaminar promedios
      solicitud.calificacionServicio = undefined;
      solicitud.fechaCalificacion = undefined;
      solicitud.usuarioCalificacionId = undefined;
      solicitud.responsableCalificacionDisplay = undefined;
    }
    const obsPush = [
      dto.observacionesConformidad?.trim(),
      solicitud.calificacionServicio ? `Calificación ${solicitud.calificacionServicio}/5` : null,
    ]
      .filter((x): x is string => Boolean(x))
      .join(' | ');

    this.pushAsignacion(solicitud, {
      accion: 'CONFORMIDAD_CONFIRMADA',
      tecnicoCodigo: null,
      tecnicoNombreDisplay: null,
      motivo: 'Solicitud cerrada a satisfacción del área solicitante.',
      observaciones: obsPush || null,
      user,
    });

    await this.mantenimientoRepo.save(solicitud);
    const final = await this.findById(idSolicitud);

    // [NOTIFICACION EFDS-1737] Confirmación: se notifica al técnico asignado + solicitante acuse recibido.
    void (async () => {
      try {
        const emailSol = this.plantillaEmailConfirmacion(final, { usuario: user?.username ?? 'Solicitante' });
        await this.notificarAlSolicitante(final, {
          tipo: 'UMI_CONFORMIDAD_CONFIRMADA_SOLICITANTE',
          titulo: 'Conformidad registrada — solicitud cerrada',
          mensaje: `Confirmaste conformidad satisfactoria para la solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)}.`,
          icono: 'CheckCircle2',
          color: '#115e59',
          prioridad: 'Media',
          textoAccion: 'Ver confirmación',
          emailHtml: emailSol.html,
          emailSubject: emailSol.subject,
        });
        await this.notificarTecnicoAsignado(final, {
          tipo: 'UMI_CONFORMIDAD_CONFIRMADA_TECNICO',
          titulo: 'Solicitud cerrada — conformidad aprobada',
          mensaje: `El área solicitante confirmó conformidad sobre #${final.consecutivo ?? final.idSolicitud.slice(0, 8)}. ${dto.observacionesConformidad?.trim() ? `Observaciones: ${dto.observacionesConformidad.trim()}` : 'Sin observaciones adicionales.'}`,
          icono: 'CircleCheckBig',
          color: '#115e59',
          prioridad: 'Media',
          textoAccion: 'Ver solicitud cerrada',
          emailSubject: `[UMI] Conformidad OK solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)}`,
          emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px"><h3 style="margin:0 0 8px;color:#115e59">Conformidad confirmada</h3><p style="margin:0 0 8px">El área solicitante (<strong>${user?.username ?? 'Solicitante'}</strong>) aprobó el cierre técnico.</p><p style="margin:0 0 8px">${dto.observacionesConformidad?.trim() ? `Observaciones: ${dto.observacionesConformidad.trim()}` : 'Sin observaciones adicionales.'}</p></div>`,
        });
        await this.notificarEncargadosUMI(final, {
          tipo: 'UMI_CONFORMIDAD_CONFIRMADA_ENCARGADO',
          titulo: `Conformidad aprobada para solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)}`,
          mensaje: `El solicitante dio su visto bueno de conformidad. Calificación del servicio registrada. Estado: COMPLETADA.`,
          icono: 'CheckCircle2',
          color: '#115e59',
          prioridad: 'Baja',
          textoAccion: 'Ver solicitud',
          emailSubject: `[UMI] Solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)} finalizada satisfactoriamente`,
          emailHtml: emailSol.html,
        });
      } catch (err: any) {
        this.notifLogger.warn(`[${final.idSolicitud}] notificación confirmación falló: ${err?.message ?? err}`);
      }
    })();

    return final;
  }

  async rechazarConformidadYReabrir(
    idSolicitud: string,
    dto: RechazarConformidadDto,
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    if (!user || !Array.isArray(user.roles) || user.roles.length === 0) {
      throw new ForbiddenException('Usuario autenticado requerido para devolver conformidad.');
    }
    const solicitud = await this.findById(idSolicitud);
    if (!this.estadoEsValidoParaConformidad(solicitud)) {
      throw new ConflictException(
        `Sólo se puede devolver conformidad sobre solicitudes en COMPLETADA. Estado actual: ${solicitud.estado}`,
      );
    }
    if (!this.usuarioEsSolicitanteConforme(solicitud, user)) {
      throw new ForbiddenException(
        'No está autorizado para devolver conformidad de esta solicitud: debe ser el área solicitante o administrador.',
      );
    }
    const ahora = new Date();
    const obs = dto.observacionesConformidad.trim();

    solicitud.estado = 'EN_PROGRESO';
    solicitud.fechaConformidad = ahora;
    solicitud.usuarioConformidadId = user.userId;
    solicitud.responsableConformidadDisplay = user.username;
    solicitud.resultadoConformidad = 'RECHAZADA_Y_REABIERTA';
    solicitud.observacionesConformidad = obs;
    solicitud.conteoReaperturasConformidad = Number(solicitud.conteoReaperturasConformidad || 0) + 1;

    // Preservar la fecha límite institucional original antes de asignar el nuevo SLA operativo de 24h
    solicitud.fechaLimiteOriginalAntesExtension =
      solicitud.fechaLimiteOriginalAntesExtension ?? solicitud.fechaLimiteAtencion;
    // RELOJ NUEVO SLA 24H (project memory EFDS-1737)
    solicitud.fechaLimiteAtencion = new Date(ahora.getTime() + REAPERTURA_NUEVO_SLA_HORAS * 3600 * 1000);
    // NUNCA nulear cols de cierre técnico: fecha_cierre_tecnico, evidencias, trabajo_realizado etc.
    // La reapertura no invalida el trabajo ejecutado.

    this.pushAsignacion(solicitud, {
      accion: 'CONFORMIDAD_RECHAZADA_Y_REABIERTA',
      tecnicoCodigo: null,
      tecnicoNombreDisplay: null,
      motivo: `Solicitud devuelta por observaciones del área (reapertura #${solicitud.conteoReaperturasConformidad}). SLA reiniciado a ${REAPERTURA_NUEVO_SLA_HORAS}h.`,
      observaciones: obs,
      user,
    });

    await this.mantenimientoRepo.save(solicitud);
    const final = await this.findById(idSolicitud);

    // [NOTIFICACION EFDS-1737] Rechazo + reapertura: notifica solicitante (acuse) + técnico asignado (trabajo nuevo)
    void (async () => {
      try {
        const emailSol = this.plantillaEmailRechazoYReapertura(final, {
          usuario: user?.username ?? 'Solicitante',
          obs,
          slaH: REAPERTURA_NUEVO_SLA_HORAS,
          conteo: Number(final.conteoReaperturasConformidad ?? 1),
        });
        await this.notificarAlSolicitante(final, {
          tipo: 'UMI_CONFORMIDAD_RECHAZADA_Y_REABIERTA_SOLICITANTE',
          titulo: 'Rechazo de conformidad registrado — solicitud reabierta',
          mensaje: `Registraste el rechazo y reapertura #${final.conteoReaperturasConformidad} de la solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)}. El equipo UMI ha sido notificado con el nuevo SLA de ${REAPERTURA_NUEVO_SLA_HORAS}h.`,
          icono: 'AlertTriangle',
          color: '#b45309',
          prioridad: 'Alta',
          textoAccion: 'Seguimiento reapertura',
          emailHtml: emailSol.html,
          emailSubject: emailSol.subject,
        });
        await this.notificarTecnicoAsignadoReapertura(final, {
          obs,
          conteo: Number(final.conteoReaperturasConformidad ?? 1),
          slaHoras: REAPERTURA_NUEVO_SLA_HORAS,
        });
        await this.notificarEncargadosUMI(final, {
          tipo: 'UMI_CONFORMIDAD_RECHAZADA_ENCARGADO',
          titulo: `Conformidad rechazada — Solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)} reabierta`,
          mensaje: `El solicitante rechazó la conformidad (Reapertura #${final.conteoReaperturasConformidad}). Motivo: ${obs}. Vuelve a EN_PROGRESO con nuevo SLA de ${REAPERTURA_NUEVO_SLA_HORAS}h.`,
          icono: 'AlertTriangle',
          color: '#b45309',
          prioridad: 'Alta',
          textoAccion: 'Ver solicitud reabierta',
          emailSubject: `[UMI][URGENTE] Reapertura #${final.conteoReaperturasConformidad}: Solicitud #${final.consecutivo ?? final.idSolicitud.slice(0, 8)}`,
          emailHtml: emailSol.html,
        });
      } catch (err: any) {
        this.notifLogger.warn(`[${final.idSolicitud}] notificación rechazo/reapertura falló: ${err?.message ?? err}`);
      }
    })();

    return final;
  }

  async ejecutarCierresSinRespuestaVencidos(
    user?: AuthUser | null,
    forceBatch = false,
  ): Promise<{ actualizadas: number; ids: string[]; consecutivos: string[]; configUsada: ConformidadConfigData }> {
    if (user) {
      const vr = await this.validarRolesAsignador(user);
      if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);
    }
    const config = await this.getConformidadConfig();
    if (!config.cierreAutomaticoActivo && !forceBatch) {
      return { actualizadas: 0, ids: [], consecutivos: [], configUsada: config };
    }

    const ahora = new Date();
    const repo = this.mantenimientoRepo;
    const rows = await repo.find({
      where: { estado: 'COMPLETADA' },
    });

    const ids: string[] = [];
    const consecutivos: string[] = [];

    for (const s of rows) {
      let limite = s.fechaLimiteConformidad ? new Date(s.fechaLimiteConformidad) : null;
      if (!limite && s.fechaCierreTecnico) {
        limite = await this.calcularFechaLimiteConformidad(new Date(s.fechaCierreTecnico));
      }
      if (!limite || ahora.getTime() < limite.getTime()) {
        continue;
      }

      const estadoFinal = config.estadoDestino || 'CERRADA_SIN_RESPUESTA';
      s.estado = estadoFinal;
      s.fechaConformidad = ahora;
      s.resultadoConformidad = 'SIN_RESPUESTA';
      s.usuarioConformidadId = user?.userId || undefined;
      s.responsableConformidadDisplay = user?.username
        ? `Cierre automático batch ejecutado por ${user.username}`
        : 'Cierre automático institucional (Sin respuesta)';

      ids.push(s.idSolicitud);
      consecutivos.push(s.consecutivo || s.idSolicitud.slice(0, 8));

      const sysUser: AuthUser = user || {
        userId: '00000000-0000-0000-0000-000000000000',
        username: 'SISTEMA_CIERRE_AUTOMATICO',
        name: 'Sistema Automático UMI',
        email: 'gestion.infraestructura@esap.edu.co',
        roles: ['SUPER_ADMIN'],
      };

      try {
        this.pushAsignacion(s, {
          accion: 'CONFORMIDAD_SIN_RESPUESTA',
          tecnicoCodigo: null,
          tecnicoNombreDisplay: null,
          motivo: `Plazo de conformidad vencido (${config.plazoValor} ${config.plazoUnidad}) sin respuesta del área solicitante. Cierre automático formal a ${estadoFinal}.`,
          observaciones: 'Transición ejecutada por motor de conformidad automática (EFDS-1737 / RF-INF-008).',
          user: sysUser,
        });
      } catch (err: any) {
        this.notifLogger.warn(`[pushAsignacion] error registrando asignacion cierre automatico: ${err?.message}`);
      }

      await repo.save(s);
      this.notifLogger.log(`[CierreAutomatico] Solicitud #${s.consecutivo} (${s.idSolicitud}) pasada a ${estadoFinal}.`);

      // [NOTIFICACION EFDS-1737] Cierre automático sin respuesta: notificación al solicitante.
      void (async () => {
        try {
          const cerrada = await this.findById(s.idSolicitud);
          const email = this.plantillaEmailSinRespuesta(cerrada);
          const urlCalifPublica = !cerrada.calificacionServicio
            ? this.urlCalificacionPublicaSiAplica(cerrada)
            : null;
          await this.notificarAlSolicitante(cerrada, {
            tipo: 'UMI_CONFORMIDAD_SIN_RESPUESTA_SOLICITANTE',
            titulo: 'Solicitud cerrada automáticamente (sin respuesta)',
            mensaje: `La solicitud #${cerrada.consecutivo ?? cerrada.idSolicitud.slice(0, 8)} alcanzó el límite de ${config.plazoValor} ${config.plazoUnidad.toLowerCase().replace('_', ' ')} sin respuesta del área y fue cerrada automáticamente.`,
            icono: 'Clock',
            color: '#475569',
            prioridad: 'Media',
            textoAccion: urlCalifPublica ? 'Calificar atención recibida' : 'Consultar solicitud cerrada',
            urlAccionOverride: urlCalifPublica || undefined,
            emailHtml: urlCalifPublica
              ? `${email.html}<p style="margin:8px 0 0">Aún puedes compartir tu calificación del servicio (1 a 5 estrellas) desde el botón inferior, sin necesidad de iniciar sesión.</p>`
              : email.html,
            emailSubject: email.subject,
          });
        } catch (err: any) {
          this.notifLogger.warn(`[${s.idSolicitud}] notificación sin respuesta falló: ${err?.message ?? err}`);
        }
      })();
    }
    return { actualizadas: ids.length, ids, consecutivos, configUsada: config };
  }

  // ---------------------------------------------------------------------------
  // Calificación pública sin inicio de sesión (solicitudes radicadas desde portal público)
  // ---------------------------------------------------------------------------

  private construirResumenPublicoCalificacion(solicitud: any) {
    const estadoUpper = String(solicitud.estado || '').toUpperCase();
    const yaCalificada = esCalificacionValida(solicitud.calificacionServicio);
    const estadosCalificables = new Set(['COMPLETADA', 'CERRADA', 'CERRADA_SIN_RESPUESTA']);
    const estadoFormulario: 'DISPONIBLE' | 'YA_CALIFICADA' | 'NO_DISPONIBLE' = yaCalificada
      ? 'YA_CALIFICADA'
      : estadosCalificables.has(estadoUpper)
        ? 'DISPONIBLE'
        : 'NO_DISPONIBLE';

    return {
      estadoFormulario,
      puedeCalificar: estadoFormulario === 'DISPONIBLE',
      solicitud: {
        consecutivo: solicitud.consecutivo || solicitud.idSolicitud?.slice(0, 8),
        estado: solicitud.estado,
        fechaRadicacion: solicitud.fechaRadicacion ?? null,
        fechaCierreTecnico: solicitud.fechaCierreTecnico ?? null,
        ubicacion:
          solicitud.nombreUbicacionDisplay ||
          solicitud.sede?.nombre ||
          solicitud.ubicacionAdicionalTexto ||
          'Sede ESAP',
        espacio: solicitud.espacio?.nombre || solicitud.salon || null,
        piso: solicitud.piso || null,
        descripcion: solicitud.descripcion || '',
        trabajoRealizado: solicitud.trabajoRealizado || null,
        responsableCierre: solicitud.responsableCierreDisplay || null,
        solicitanteNombre: solicitud.solicitanteNombre || 'Solicitante',
        calificacionServicio: solicitud.calificacionServicio ?? null,
        fechaCalificacion: solicitud.fechaCalificacion ?? null,
        observacionesConformidad: solicitud.observacionesConformidad ?? null,
        resultadoConformidad: solicitud.resultadoConformidad ?? null,
      },
    };
  }

  private async validarTokenYSolicitudCalificacionPublica(token: string): Promise<{
    solicitud: SolicitudMantenimiento;
    emailSolicitante: string;
  }> {
    const verif = verificarTokenCalificacionPublica(token);
    if (!verif.valid) {
      if (verif.motivo === 'EXPIRADO') {
        throw new GoneException(
          'El enlace de calificación ha expirado. Si necesitas soporte adicional, comunícate con la Unidad de Mantenimiento e Infraestructura (UMI).',
        );
      }
      throw new BadRequestException(
        'El enlace de calificación no es válido o está incompleto. Verifica el vínculo recibido en tu correo institucional.',
      );
    }

    const solicitud = await this.findById(verif.payload.sub);
    const emailSolicitud = String(
      solicitud.solicitanteEmail || solicitud.usuarioSolicitanteEmail || '',
    )
      .trim()
      .toLowerCase();

    if (!emailSolicitud || emailSolicitud !== verif.payload.email) {
      throw new ForbiddenException(
        'El enlace de calificación no corresponde al solicitante registrado en esta solicitud.',
      );
    }

    return { solicitud, emailSolicitante: emailSolicitud };
  }

  async obtenerResumenCalificacionPublica(token: string) {
    const { solicitud } = await this.validarTokenYSolicitudCalificacionPublica(token);
    return this.construirResumenPublicoCalificacion(solicitud);
  }

  async registrarCalificacionPublica(
    dto: CalificarSolicitudPublicaDto,
    ipOrigen?: string,
  ) {
    let tsRateIp: number | null = null;
    if (ipOrigen) {
      tsRateIp = this.verificarYRegistrarRateLimitPublico(
        this.publicRatingRateLimitByIp,
        ipOrigen,
        MantenimientoService.PUBLIC_RATING_RATE_MAX_IP,
        'Has superado el límite temporal de envíos de calificación desde esta conexión. Intenta nuevamente más tarde.',
      );
    }

    try {
      const { solicitud, emailSolicitante } = await this.validarTokenYSolicitudCalificacionPublica(
        dto.token,
      );

      if (!esCalificacionValida(dto.calificacionServicio)) {
        throw new BadRequestException('La calificación debe ser un número entero entre 1 y 5.');
      }

      if (esCalificacionValida(solicitud.calificacionServicio)) {
        throw new ConflictException(
          `Esta solicitud ya fue calificada anteriormente con ${solicitud.calificacionServicio}/5 estrellas.`,
        );
      }

      const estadoActual = String(solicitud.estado || '').toUpperCase();
      if (!['COMPLETADA', 'CERRADA', 'CERRADA_SIN_RESPUESTA'].includes(estadoActual)) {
        throw new ConflictException(
          `La solicitud aún no se encuentra cerrada técnicamente para ser calificada (estado actual: ${solicitud.estado}).`,
        );
      }

      const ahora = new Date();
      const eraCompletada = estadoActual === 'COMPLETADA';
      const obsLimpia = dto.observacionesConformidad?.trim() || undefined;
      const actorDisplay = `${solicitud.solicitanteNombre || 'Solicitante'} (${emailSolicitante}) · Portal Público`.slice(0, 200);
      const userAuditoria: AuthUser = {
        userId: userIdUuidOrNull(solicitud.usuarioSolicitanteId) || '00000000-0000-0000-0000-000000000000',
        username: actorDisplay,
        name: solicitud.solicitanteNombre || 'Solicitante',
        email: emailSolicitante,
        roles: ['PORTAL_PUBLICO'],
      };

      if (eraCompletada) {
        solicitud.estado = 'CERRADA';
        solicitud.fechaConformidad = ahora;
        solicitud.usuarioConformidadId = userIdUuidOrNull(solicitud.usuarioSolicitanteId) || undefined;
        solicitud.responsableConformidadDisplay = actorDisplay;
        solicitud.resultadoConformidad = 'CONFIRMADA';
        solicitud.observacionesConformidad = obsLimpia;
      } else if (obsLimpia && !solicitud.observacionesConformidad) {
        solicitud.observacionesConformidad = obsLimpia;
      }

      solicitud.calificacionServicio = dto.calificacionServicio;
      solicitud.fechaCalificacion = ahora;
      solicitud.usuarioCalificacionId = userIdUuidOrNull(solicitud.usuarioSolicitanteId) || undefined;
      solicitud.responsableCalificacionDisplay = actorDisplay;

      const obsTraza = [
        obsLimpia,
        `Calificación ${dto.calificacionServicio}/5 (Portal Público sin login)`,
      ]
        .filter((x): x is string => Boolean(x))
        .join(' | ');

      this.pushAsignacion(solicitud, {
        accion: (eraCompletada ? 'CONFORMIDAD_CONFIRMADA' : 'CALIFICACION_SERVICIO_PUBLICA') as any,
        tecnicoCodigo: null,
        tecnicoNombreDisplay: null,
        motivo: eraCompletada
          ? 'Conformidad y calificación registradas desde el enlace público de correo.'
          : 'Calificación del servicio registrada desde el enlace público de correo.',
        observaciones: obsTraza,
        user: userAuditoria,
      });

      await this.mantenimientoRepo.save(solicitud);
      const final = await this.findById(solicitud.idSolicitud);

      if (eraCompletada) {
        void (async () => {
          try {
            const rad = final.consecutivo ?? final.idSolicitud.slice(0, 8);
            await this.notificarTecnicoAsignado(final, {
              tipo: 'UMI_CONFORMIDAD_CONFIRMADA_TECNICO',
              titulo: 'Solicitud cerrada — conformidad y calificación registradas',
              mensaje: `El solicitante (${solicitud.solicitanteNombre || emailSolicitante}) confirmó el cierre de #${rad} con calificación ${dto.calificacionServicio}/5.`,
              icono: 'CircleCheckBig',
              color: '#115e59',
              prioridad: 'Media',
              textoAccion: 'Ver solicitud cerrada',
              emailSubject: `[UMI] Conformidad y calificación (${dto.calificacionServicio}/5) - Solicitud #${rad}`,
              emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px"><p style="margin:0 0 8px">El solicitante (<strong>${solicitud.solicitanteNombre || emailSolicitante}</strong>) confirmó el cierre técnico con una calificación de <strong>${dto.calificacionServicio}/5 estrellas</strong>.</p>${obsLimpia ? `<p style="margin:0 0 8px"><strong>Observaciones:</strong> ${obsLimpia}</p>` : ''}</div>`,
            });
            await this.notificarEncargadosUMI(final, {
              tipo: 'UMI_CONFORMIDAD_CONFIRMADA_ENCARGADO',
              titulo: `Conformidad y calificación (${dto.calificacionServicio}/5) - #${rad}`,
              mensaje: `El solicitante externo cerró y calificó la solicitud #${rad} con ${dto.calificacionServicio}/5 estrellas.`,
              icono: 'CheckCircle2',
              color: '#115e59',
              prioridad: 'Baja',
              textoAccion: 'Ver solicitud',
              emailSubject: `[UMI] Solicitud #${rad} calificada (${dto.calificacionServicio}/5) y cerrada`,
              emailHtml: `<div style="font-family:Segoe UI,Segoe,sans-serif;max-width:720px"><p style="margin:0 0 8px">La solicitud <strong>#${rad}</strong> fue cerrada a satisfacción desde el enlace público con calificación <strong>${dto.calificacionServicio}/5 estrellas</strong>.</p>${obsLimpia ? `<p style="margin:0 0 8px"><strong>Observaciones:</strong> ${obsLimpia}</p>` : ''}</div>`,
            });
          } catch (err: any) {
            this.notifLogger.warn(`[${final.idSolicitud}] notificación calificación pública falló: ${err?.message ?? err}`);
          }
        })();
      }

      return {
        ok: true,
        ...this.construirResumenPublicoCalificacion(final),
      };
    } catch (err) {
      this.revertirIntentoRateLimitPublico(this.publicRatingRateLimitByIp, ipOrigen, tsRateIp);
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // EFDS-1738 RF-INF-009: Consolidados promedio calificación de servicio
  // 4 casos de agrupación + 5 filtros opcionales.
  // ---------------------------------------------------------------------------
  async calificacionesConsolidadas(
    filtros: FiltrosConsolidadoCalificacion,
    user: AuthUser | null | undefined,
  ): Promise<ConsolidadoCalificacionItem[]> {
    // OQ-2 default: solo perfiles bypass. Técnico USER retorna 403 Forbidden.
    if (!usuarioEsBypassConsolidados(user)) {
      throw new ForbiddenException(
        'No está autorizado para ver consolidados de calificación servicio EFDS-1738. Requiere rol SUPER_ADMIN, GESTOR_MANTENIMIENTO o ADMINISTRADOR_FUNCIONAL.',
      );
    }
    const por: AgrupacionCalificacion = ['tecnico', 'categoria', 'area', 'global'].includes(
      (filtros.por || '').toLowerCase() as AgrupacionCalificacion,
    )
      ? (filtros.por!.toLowerCase() as AgrupacionCalificacion)
      : 'tecnico';
    const fechaDesde = parsearFechaUTCNullable(filtros.fechaDesde);
    const fechaHasta = parsearFechaUTCNullable(filtros.fechaHasta);
    const idCategoria =
      filtros.idCategoria == null || filtros.idCategoria === ''
        ? null
        : Number.isInteger(Number(filtros.idCategoria)) && Number(filtros.idCategoria) > 0
        ? Number(filtros.idCategoria)
        : null;
    const codigoTecnico =
      typeof filtros.codigoTecnico === 'string' && filtros.codigoTecnico.trim().length > 0
        ? filtros.codigoTecnico.trim()
        : null;
    const codigosTecnicoFiltro = await this.resolverCodigosTecnicoFiltro(codigoTecnico);
    const idAreaSolicitante =
      typeof filtros.idAreaSolicitante === 'string' && filtros.idAreaSolicitante.trim().length > 0
        ? filtros.idAreaSolicitante.trim()
        : null;

    const qb = this.mantenimientoRepo.createQueryBuilder('s');
    // Evita que TypeORM agregue todas las columnas de la entidad (incluida la PK)
    // al SELECT; sin esto el GROUP BY de agregación falla con "must appear in the GROUP BY clause".
    qb.select([]);

    // ============ JOINS ESPECÍFICOS SEGÚN AGRUPACIÓN ============
    if (por === 'categoria') {
      qb.leftJoin(CatalogoItem, 'ci', 'ci.idCatalogo = s.idCategoria AND ci.catalogo = :catCatalogo', {
        catCatalogo: 'CATEGORIA_SERVICIO',
      });
    }

    // ============ WHERE FIJOS (siempre filtran) ============
    qb.andWhere("s.estado IN (:...estadosCierre)", {
      estadosCierre: ['CERRADA', 'CERRADA_SIN_ATENCION'],
    });
    qb.andWhere("s.resultado_conformidad = :resuConform", {
      resuConform: 'CONFIRMADA',
    });
    qb.andWhere('s.calificacion_servicio IS NOT NULL');

    // ============ WHERE DINÁMICOS 5 FILTROS OPCIONALES ============
    if (fechaDesde) {
      qb.andWhere('s.fecha_calificacion >= :fDesde', { fDesde: fechaDesde });
    }
    if (fechaHasta) {
      qb.andWhere('s.fecha_calificacion <= :fHasta', { fHasta: fechaHasta });
    }
    if (idCategoria != null) {
      qb.andWhere('s.id_categoria = :idCat', { idCat: idCategoria });
    }
    if (codigosTecnicoFiltro.length > 0) {
      this.aplicarFiltroTecnicoPorCodigos(qb, 's.responsable_asignado', codigosTecnicoFiltro);
    }
    if (idAreaSolicitante) {
      qb.andWhere('s.id_area_solicitante = :idArea', {
        idArea: idAreaSolicitante,
      });
    }

    // ============ GROUP BY + SELECT agregados comunes
    qb
      .addSelect('COUNT(*)::bigint', 'numeroCalificaciones')
      .addSelect('COALESCE(SUM(s.calificacion_servicio), 0)::bigint', 'sumaCalificaciones')
      .addSelect(
        'ROUND(COALESCE(AVG(CASE WHEN s.calificacion_servicio IS NOT NULL THEN CAST(s.calificacion_servicio AS NUMERIC) END), 0), 2)',
        'promedio',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN s.calificacion_servicio = 1 THEN 1 ELSE 0 END), 0)::bigint",
        'd1',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN s.calificacion_servicio = 2 THEN 1 ELSE 0 END), 0)::bigint",
        'd2',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN s.calificacion_servicio = 3 THEN 1 ELSE 0 END), 0)::bigint",
        'd3',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN s.calificacion_servicio = 4 THEN 1 ELSE 0 END), 0)::bigint",
        'd4',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN s.calificacion_servicio = 5 THEN 1 ELSE 0 END), 0)::bigint",
        'd5',
      );

    // ============ AGRUPACIÓN ESPECÍFICA Y CAMPOS GRUPO ============
    switch (por) {
      case 'tecnico': {
        // Split prefix "COD · Nombre" = SPLIT_PART (Postgres). Fallback old data = '(sin técnico asignado)'.
        qb.addSelect(
          `COALESCE(NULLIF(SPLIT_PART(s.responsable_asignado, :sepTec, 1), ''), '')`,
          'idGrupo',
        ).addSelect(
          `CASE WHEN s.responsable_asignado IS NULL OR TRIM(s.responsable_asignado) = '' THEN :fallbackSinTec ELSE COALESCE(NULLIF(SPLIT_PART(s.responsable_asignado, :sepTec, 2), ''), s.responsable_asignado) END`,
          'nombreGrupo',
        ).setParameter('sepTec', SEPARADOR_TECNICO).setParameter('fallbackSinTec', '(sin técnico asignado)');
        // Agrupar por la columna (no por el ordinal 1, que es COUNT(*) y PostgreSQL rechaza).
        // Ambas expresiones del SELECT derivan únicamente de s.responsable_asignado.
        qb.groupBy('s.responsable_asignado');
        break;
      }
      case 'categoria': {
        qb.addSelect('CAST(s.id_categoria AS TEXT)', 'idGrupo').addSelect(
          `COALESCE(NULLIF(TRIM(ci.nombre), ''), '') || CASE WHEN s.id_categoria IS NULL THEN :fallbackSinCat ELSE '' END`,
          'nombreGrupo',
        ).setParameter('fallbackSinCat', '(sin categoría)');
        qb.groupBy('s.id_categoria').addGroupBy('ci.nombre');
        break;
      }
      case 'area': {
        qb.addSelect(
          `COALESCE(NULLIF(TRIM(s.nombre_area_solicitante), ''), CAST(s.id_area_solicitante AS TEXT), :fallbackSinArea)`,
          'idGrupo',
        ).addSelect(
          `COALESCE(NULLIF(TRIM(s.nombre_area_solicitante), ''), CAST(s.id_area_solicitante AS TEXT), :fallbackSinArea)`,
          'nombreGrupo',
        ).setParameter('fallbackSinArea', '(sin área solicitante)');
        qb.groupBy('s.nombre_area_solicitante').addGroupBy('s.id_area_solicitante');
        break;
      }
      case 'global': {
        qb.addSelect(':constGlobal', 'idGrupo')
          .addSelect(':nombreGlobal', 'nombreGrupo')
          .setParameter('constGlobal', 'GLOBAL')
          .setParameter('nombreGlobal', 'Global consolidado total');
        break;
      }
    }

    qb.orderBy('"promedio"', 'DESC').addOrderBy('"numeroCalificaciones"', 'DESC');

    const rawRows = await qb.getRawMany();

    const resultado: ConsolidadoCalificacionItem[] = [];
    for (const r of rawRows || []) {
      const n = Number(r.numeroCalificaciones);
      if (!Number.isFinite(n) || n <= 0) continue;
      const d = distribucionVacia();
      d[1] = Number(r.d1) || 0;
      d[2] = Number(r.d2) || 0;
      d[3] = Number(r.d3) || 0;
      d[4] = Number(r.d4) || 0;
      d[5] = Number(r.d5) || 0;
      const suma = Number(r.sumaCalificaciones) || 0;
      const promRaw = Number(r.promedio);
      const promedio = Number.isFinite(promRaw) ? Math.round(promRaw * 100) / 100 : 0;
      let idGrupo: number | string | null = r.idGrupo ?? null;
      if (por === 'categoria' && idGrupo != null && idGrupo !== '' && Number.isInteger(Number(idGrupo))) {
        idGrupo = Number(idGrupo);
      }
      const nombreGrupo =
        typeof r.nombreGrupo === 'string' && r.nombreGrupo.trim().length > 0
          ? r.nombreGrupo.trim()
          : por === 'global'
          ? 'Global consolidado total'
          : '(sin dato)';
      resultado.push({
        tipoGrupo: por,
        idGrupo: idGrupo === '' ? null : idGrupo,
        nombreGrupo,
        numeroCalificaciones: n,
        sumaCalificaciones: suma,
        promedio,
        distribucion: d,
      });
    }
    return resultado;
  }

  // ---------------------------------------------------------------------------
  // EFDS-1739 RF-INF-010: Reportes e Indicadores de Gestión (6 métricas)
  // Filtro default día actual. Rango máximo 12 meses → 400 si excede.
  // Guardia permiso infraestructura.reportes.gestion o bypass legacy admin.
  // ---------------------------------------------------------------------------
  async obtenerReporteGestion(
    filtros: FiltrosReporteGestionParams,
    user: AuthUser | null | undefined,
  ): Promise<ReporteGestionDto> {
    requirePermission('infraestructura.reportes.gestion', user);

    const now = new Date();
    const desdeDefault = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const hastaDefault = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let fDesde = parsearFechaUTCNullable(filtros.fechaDesde) ?? desdeDefault;
    let fHasta = parsearFechaUTCNullable(filtros.fechaHasta) ?? hastaDefault;
    if (fDesde.getTime() > fHasta.getTime()) {
      const swap = fDesde; fDesde = fHasta; fHasta = swap;
    }
    const diasRango = Math.max(1, Math.ceil((fHasta.getTime() - fDesde.getTime()) / (24 * 60 * 60 * 1000)));
    if (diasRango > 366) {
      throw new BadRequestException('Rango de fechas excede el máximo permitido (12 meses).');
    }
    const duracionMs = fHasta.getTime() - fDesde.getTime();
    const fDesdeAnt = new Date(fDesde.getTime() - duracionMs);
    const fHastaAnt = new Date(fDesde.getTime() - 1);

    const idSede = (typeof filtros.idSede === 'string' && filtros.idSede.trim() && isUuid(filtros.idSede)) ? filtros.idSede.trim() : null;
    const idCategoria = filtros.idCategoria == null || String(filtros.idCategoria).trim() === ''
      ? null
      : Number.isInteger(Number(filtros.idCategoria)) && Number(filtros.idCategoria) > 0
      ? Number(filtros.idCategoria)
      : null;
    const areaRaw = String(filtros.areaResponsable || '').trim().toUpperCase();
    const areaResponsable: AreaFiltroReporte = areaRaw === 'TI' || areaRaw === 'TODAS' ? areaRaw as AreaFiltroReporte : 'UMI';
    const codigoTecnico = typeof filtros.codigoTecnico === 'string' && filtros.codigoTecnico.trim() ? filtros.codigoTecnico.trim() : null;
    const codigosTecnicoFiltro = await this.resolverCodigosTecnicoFiltro(codigoTecnico);
    const estado = typeof filtros.estado === 'string' && filtros.estado.trim() ? filtros.estado.trim().toUpperCase() : null;

    const aplicarFiltrosComunes = (qb: any, campoFecha: string, desde: Date, hasta: Date) => {
      qb.andWhere(`${campoFecha} >= :desde`, { desde });
      qb.andWhere(`${campoFecha} <= :hasta`, { hasta });
      if (idSede) qb.andWhere('s.idSede = :idSede', { idSede });
      if (idCategoria != null) qb.andWhere('s.idCategoria = :idCat', { idCat: idCategoria });
      if (areaResponsable === 'UMI') {
        qb.andWhere("s.areaResponsableActual IN (:...areasUMI)", { areasUMI: ['UMI', 'PENDIENTE'] });
      } else if (areaResponsable === 'TI') {
        qb.andWhere("s.areaResponsableActual = :areaTI", { areaTI: 'TI' });
      }
      if (codigosTecnicoFiltro.length > 0) {
        this.aplicarFiltroTecnicoPorCodigos(qb, 's.responsableAsignado', codigosTecnicoFiltro);
      }
      if (estado) qb.andWhere('s.estado = :est', { est: estado });
    };

    const ESTADOS_EN_CURSO = ['RECIBIDA', 'ASIGNADA', 'EN_ANALISIS', 'EN_CAMPO_VALORACION', 'EN_ESPERA_DE_INSUMOS', 'EN_PROGRESO', 'PENDIENTE_CONFORMIDAD'];
    const ESTADOS_COMPLETADOS = ['CERRADA', 'CERRADA_SIN_ATENCION', 'COMPLETADA'];

    // ---- A. totalCasos ----
    const buildTotalQ = (campoFecha: string, desde: Date, hasta: Date) => {
      const qb = this.mantenimientoRepo.createQueryBuilder('s');
      qb.select([]);
      aplicarFiltrosComunes(qb, campoFecha, desde, hasta);
      return qb
        .addSelect('COUNT(*)::bigint', 'total')
        .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estCompletados) THEN 1 ELSE 0 END), 0)::bigint", 'completados')
        .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estCurso) THEN 1 ELSE 0 END), 0)::bigint", 'encurso')
        .setParameter('estCompletados', ESTADOS_COMPLETADOS)
        .setParameter('estCurso', ESTADOS_EN_CURSO);
    };
    const totalActualRaw = await buildTotalQ('s.fechaRadicacion', fDesde, fHasta).getRawOne();
    const totalAnteriorRaw = await buildTotalQ('s.fechaRadicacion', fDesdeAnt, fHastaAnt).getRawOne();
    const totalActual = Number(totalActualRaw?.total ?? 0);
    const totalAnterior = Number(totalAnteriorRaw?.total ?? 0);

    const porEstadoQb = this.mantenimientoRepo.createQueryBuilder('s');
    porEstadoQb.select([]);
    aplicarFiltrosComunes(porEstadoQb, 's.fechaRadicacion', fDesde, fHasta);
    const porEstadoRaw = await porEstadoQb
      .addSelect('s.estado', 'estado')
      .addSelect('COUNT(*)::bigint', 'cantidad')
      .groupBy('s.estado')
      .orderBy('"cantidad"', 'DESC')
      .getRawMany();
    const porEstado = (porEstadoRaw || []).map((r: any) => {
      const c = Number(r.cantidad);
      return { estado: String(r.estado || ''), cantidad: c, porcentaje: totalActual ? (c / totalActual) * 100 : 0 };
    });

    const porTipoQb = this.mantenimientoRepo.createQueryBuilder('s');
    porTipoQb.select([]);
    aplicarFiltrosComunes(porTipoQb, 's.fechaRadicacion', fDesde, fHasta);
    const porTipoRaw = await porTipoQb
      .addSelect('s.tipoAtencion', 'tipo')
      .addSelect('COUNT(*)::bigint', 'cantidad')
      .groupBy('s.tipoAtencion')
      .orderBy('"cantidad"', 'DESC')
      .getRawMany();
    const porTipoAtencion = (porTipoRaw || []).map((r: any) => {
      const c = Number(r.cantidad);
      return { tipoAtencion: String(r.tipo || ''), cantidad: c, porcentaje: totalActual ? (c / totalActual) * 100 : 0 };
    });

    const totalCasos: ReporteGestionTotalCasos = {
      totalRadicados: {
        valorActual: totalActual,
        valorAnterior: totalAnterior,
        variacionAbsoluta: totalActual - totalAnterior,
        variacionPorcentual: totalAnterior === 0 ? (totalActual > 0 ? 100 : 0) : ((totalActual - totalAnterior) / totalAnterior) * 100,
      },
      porEstado,
      porTipoAtencion,
    };

    // ---- B. porCategoria ----
    const catQb = this.mantenimientoRepo.createQueryBuilder('s');
    catQb.select([]);
    catQb.leftJoin(CatalogoItem, 'ci', 'ci.idCatalogo = s.idCategoria AND ci.catalogo = :catCatalogo', { catCatalogo: 'CATEGORIA_SERVICIO' });
    aplicarFiltrosComunes(catQb, 's.fechaRadicacion', fDesde, fHasta);
    const catRaw = await catQb
      .addSelect('CAST(s.idCategoria AS TEXT)', 'idCategoria')
      .addSelect('COALESCE(ci.codigo, :sinCod)', 'codigoCategoria')
      .addSelect('COALESCE(ci.nombre, :fallbackSinCat)', 'nombreCategoria')
      .addSelect('COALESCE(ci.metadata::jsonb->>\'color\', NULL)', 'color')
      .addSelect('COUNT(*)::bigint', 'radicados')
      .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estComp) THEN 1 ELSE 0 END), 0)::bigint", 'completados')
      .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estCur) THEN 1 ELSE 0 END), 0)::bigint", 'encurso')
      .addSelect("COALESCE(SUM(CASE WHEN s.fechaLimiteAtencion IS NOT NULL AND s.fechaLimiteAtencion < NOW() AND s.estado IN (:...estCurNoCierra) THEN 1 ELSE 0 END), 0)::bigint", 'vencidos')
      .addSelect('ROUND(COALESCE(AVG(CASE WHEN s.calificacionServicio IS NOT NULL THEN CAST(s.calificacionServicio AS NUMERIC) END), 0), 2)', 'promCalif')
      .setParameter('sinCod', '')
      .setParameter('fallbackSinCat', '(sin categoría)')
      .setParameter('estComp', ESTADOS_COMPLETADOS)
      .setParameter('estCur', ESTADOS_EN_CURSO)
      .setParameter('estCurNoCierra', ESTADOS_EN_CURSO.concat(['COMPLETADA']))
      .groupBy('s.idCategoria').addGroupBy('ci.codigo').addGroupBy('ci.nombre').addGroupBy('ci.metadata')
      .orderBy('"radicados"', 'DESC')
      .getRawMany();
    const porCategoria: ReporteGestionPorCategoriaItem[] = (catRaw || []).map((r: any) => {
      const id = r.idCategoria && r.idCategoria !== '' ? Number(r.idCategoria) : null;
      const rads = Number(r.radicados || 0);
      const pct = totalActual > 0 ? Number(((rads / totalActual) * 100).toFixed(2)) : 0;
      return {
        idCategoria: Number.isInteger(id) ? id! : null,
        codigoCategoria: r.codigoCategoria || null,
        nombreCategoria: String(r.nombreCategoria || ''),
        radicados: rads,
        porcentaje: pct,
        completados: Number(r.completados || 0),
        enCurso: Number(r.encurso || 0),
        vencidos: Number(r.vencidos || 0),
        promedioCalificacion: Number(r.promCalif || 0),
        color: r.color || null,
      };
    });

    // ---- C. porTecnico ----
    const tecQb = this.mantenimientoRepo.createQueryBuilder('s');
    tecQb.select([]);
    aplicarFiltrosComunes(tecQb, 's.fechaRadicacion', fDesde, fHasta);
    tecQb.andWhere("s.responsableAsignado IS NOT NULL AND TRIM(s.responsableAsignado) <> ''");
    const tecRaw = await tecQb
      .addSelect(`COALESCE(NULLIF(SPLIT_PART(s.responsableAsignado, :sepTec, 1), ''), '')`, 'codigoTecnico')
      .addSelect(`CASE WHEN COALESCE(NULLIF(SPLIT_PART(s.responsableAsignado, :sepTec, 2), ''), '') = '' THEN COALESCE(NULLIF(s.responsableAsignado, ''), :fallback) ELSE NULLIF(SPLIT_PART(s.responsableAsignado, :sepTec, 2), '') END`, 'nombreTecnico')
      .addSelect('COUNT(*)::bigint', 'asignados')
      .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estComp) THEN 1 ELSE 0 END), 0)::bigint", 'completados')
      .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estCur) THEN 1 ELSE 0 END), 0)::bigint", 'encurso')
      .addSelect('ROUND(COALESCE(AVG(CASE WHEN s.calificacionServicio IS NOT NULL THEN CAST(s.calificacionServicio AS NUMERIC) END), 0), 2)', 'promCalif')
      .setParameter('sepTec', SEPARADOR_TECNICO)
      .setParameter('fallback', '(sin nombre)')
      .setParameter('estComp', ESTADOS_COMPLETADOS)
      .setParameter('estCur', ESTADOS_EN_CURSO)
      .groupBy('1').addGroupBy('s.responsableAsignado')
      .orderBy('"asignados"', 'DESC')
      .getRawMany();
    const porTecnico: ReporteGestionPorTecnicoItem[] = await Promise.all((tecRaw || []).map(async (r: any) => {
      const cod = r.codigoTecnico || null;
      let carga = 0;
      if (cod) { try { carga = await this.calcularCargaVigenteTecnico(cod); } catch { /* ignore */ } }
      return {
        codigoTecnico: cod,
        nombreTecnico: String(r.nombreTecnico || ''),
        asignados: Number(r.asignados || 0),
        completados: Number(r.completados || 0),
        enCurso: Number(r.encurso || 0),
        promedioCalificacion: Number(r.promCalif || 0),
        cargaVigente: Number.isFinite(carga) ? carga : 0,
      };
    }));

    // ---- D. tiemposAtencionVsMeta (vs SLA por categoría) ----
    const slaQb = this.mantenimientoRepo.createQueryBuilder('s');
    slaQb.select([]);
    slaQb.leftJoin(CatalogoItem, 'ci', 'ci.idCatalogo = s.idCategoria AND ci.catalogo = :catCatalogo', { catCatalogo: 'CATEGORIA_SERVICIO' });
    aplicarFiltrosComunes(slaQb, 's.fechaRadicacion', fDesde, fHasta);
    slaQb.andWhere('s.fechaCierreTecnico IS NOT NULL AND s.fechaRadicacion IS NOT NULL');
    slaQb.andWhere('s.estado IN (:...estCompSla)', { estCompSla: ESTADOS_COMPLETADOS });
    const slaRaw = await slaQb
      .addSelect('CAST(s.idCategoria AS TEXT)', 'idCategoria')
      .addSelect('COALESCE(ci.nombre, :fallbackSinCat)', 'nombreCategoria')
      .addSelect('s.fechaRadicacion', 'fechaRadicacion')
      .addSelect('s.fechaCierreTecnico', 'fechaCierreTecnico')
      .addSelect('s.fechaLimiteAtencion', 'fechaLimiteAtencion')
      .addSelect('s.fechaLimiteOriginalAntesExtension', 'fechaLimiteOriginal')
      .addSelect('s.diasExtendidosPorInsumos', 'diasExtendidosPorInsumos')
      .addSelect('s.conteoReaperturasConformidad', 'conteoReaperturasConformidad')
      .addSelect('s.resultadoConformidad', 'resultadoConformidad')
      .setParameter('fallbackSinCat', '(sin categoría)')
      .getRawMany();

    const gruposPorCat = new Map<string, { idCategoria: number | null; nombreCategoria: string; items: any[] }>();
    for (const r of slaRaw || []) {
      const key = String(r.idCategoria ?? r.nombreCategoria);
      if (!gruposPorCat.has(key)) {
        const idStr = r.idCategoria && String(r.idCategoria).trim() !== '' ? String(r.idCategoria).trim() : null;
        const idNum = (idStr && Number.isInteger(Number(idStr))) ? Number(idStr) : null;
        gruposPorCat.set(key, {
          idCategoria: idNum,
          nombreCategoria: String(r.nombreCategoria || ''),
          items: [],
        });
      }
      gruposPorCat.get(key)!.items.push(r);
    }

    const tiemposAtencionVsMeta: ReporteGestionTiemposAtencionItem[] = await Promise.all(
      Array.from(gruposPorCat.values()).map(async (grupo) => {
        let metaDias = 2;
        if (grupo.idCategoria != null) {
          try {
            const p = await this.obtenerParametroTiempoRespuesta(grupo.idCategoria);
            if (p && Number.isInteger(Number((p as any)?.dias ?? NaN))) metaDias = Number((p as any).dias);
          } catch { /* ignore */ }
        }

        let cumplen = 0;
        let exceden = 0;
        let sumaDias = 0;

        for (const item of grupo.items) {
          const radMs = new Date(item.fechaRadicacion).getTime();
          const finMs = new Date(item.fechaCierreTecnico).getTime();
          const duracionDias = Math.max(0, (finMs - radMs) / (86400 * 1000));
          sumaDias += duracionDias;

          const diasInsumos = Math.max(0, Number(item.diasExtendidosPorInsumos || 0));
          const diasPermitidos = metaDias + diasInsumos;

          // Si duró más que la meta permitida institucional o fue reabierta excediendo la meta, excede SLA
          let cumplioSla = duracionDias <= diasPermitidos;

          // Verificación de fecha límite original antes de prórroga o reapertura
          if (cumplioSla && item.fechaLimiteOriginal) {
            const limOriginalMs = new Date(item.fechaLimiteOriginal).getTime() + (diasInsumos * 86400 * 1000);
            if (finMs > limOriginalMs) {
              cumplioSla = false;
            }
          }

          if (cumplioSla) {
            cumplen++;
          } else {
            exceden++;
          }
        }

        const total = grupo.items.length;
        const promDias = total > 0 ? Number((sumaDias / total).toFixed(2)) : 0;
        const pctCumpl = total > 0 ? Number(((cumplen / total) * 100).toFixed(1)) : 0;

        return {
          idCategoria: grupo.idCategoria,
          nombreCategoria: grupo.nombreCategoria,
          metaSlaDias: metaDias,
          casosCumplenSLA: cumplen,
          casosExcedenSLA: exceden,
          porcentajeCumplimiento: pctCumpl,
          promedioRealDias: promDias,
        };
      }),
    );
    tiemposAtencionVsMeta.sort((a, b) => (b.casosCumplenSLA + b.casosExcedenSLA) - (a.casosCumplenSLA + a.casosExcedenSLA));

    // ---- E. percepcionServicio (reutiliza endpoint consolidados 1738) ----
    const filtrosComunesPercepcion: FiltrosConsolidadoCalificacion = {
      fechaDesde: fDesde, fechaHasta: fHasta,
      idCategoria, codigoTecnico,
    };
    let global: ConsolidadoCalificacionItem[] = [];
    let porCategoriaCons: ConsolidadoCalificacionItem[] = [];
    let porTecnicoCons: ConsolidadoCalificacionItem[] = [];
    let porAreaCons: ConsolidadoCalificacionItem[] = [];
    try {
      global = await this.calificacionesConsolidadas({ ...filtrosComunesPercepcion, por: 'global' }, { userId: '__reporte_bypass__' as any, email: '', roles: ['SUPER_ADMIN'] as any, permissions: new Set<string>(['__ALL__']) });
      porCategoriaCons = await this.calificacionesConsolidadas({ ...filtrosComunesPercepcion, por: 'categoria' }, { userId: '__reporte_bypass__' as any, email: '', roles: ['SUPER_ADMIN'] as any, permissions: new Set<string>(['__ALL__']) });
      porTecnicoCons = await this.calificacionesConsolidadas({ ...filtrosComunesPercepcion, por: 'tecnico' }, { userId: '__reporte_bypass__' as any, email: '', roles: ['SUPER_ADMIN'] as any, permissions: new Set<string>(['__ALL__']) });
      porAreaCons = await this.calificacionesConsolidadas({ ...filtrosComunesPercepcion, por: 'area' }, { userId: '__reporte_bypass__' as any, email: '', roles: ['SUPER_ADMIN'] as any, permissions: new Set<string>(['__ALL__']) });
    } catch (err) {
      console.error('[reporte-gestion] Error al cargar percepcionServicio:', err?.message || err);
    }
    const primerGlobal = global?.[0];
    const dist: DistribucionCalificacion = primerGlobal?.distribucion ? { ...distribucionVacia(), ...primerGlobal.distribucion } : distribucionVacia();
    const sumaDist = (dist[1] + dist[2] + dist[3] + dist[4] + dist[5]) || 0;
    const percepcionServicio: ReporteGestionPercepcionServicio = {
      promedioGlobal: primerGlobal?.promedio ?? 0,
      totalCalificaciones: primerGlobal?.numeroCalificaciones ?? sumaDist,
      porDistribucion: dist,
      porCategoria: porCategoriaCons || [],
      porTecnico: porTecnicoCons || [],
      porArea: porAreaCons || [],
    };

    // ---- F. rollupGeografico por sede + piso ----
    const sedeQb = this.mantenimientoRepo.createQueryBuilder('s');
    sedeQb.select([]);
    sedeQb.leftJoin(Sede, 'sede', 'sede.idSede = s.idSede');
    aplicarFiltrosComunes(sedeQb, 's.fechaRadicacion', fDesde, fHasta);
    const sedeRaw = await sedeQb
      .addSelect('CAST(s.idSede AS TEXT)', 'idSede')
      .addSelect('COALESCE(sede.nombre, :fallbackSinSede)', 'nombreSede')
      .addSelect('COUNT(*)::bigint', 'radicados')
      .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estComp) THEN 1 ELSE 0 END), 0)::bigint", 'completados')
      .addSelect("COALESCE(SUM(CASE WHEN s.estado IN (:...estCur) THEN 1 ELSE 0 END), 0)::bigint", 'encurso')
      .setParameter('fallbackSinSede', '(sin sede)')
      .setParameter('estComp', ESTADOS_COMPLETADOS)
      .setParameter('estCur', ESTADOS_EN_CURSO)
      .groupBy('s.idSede').addGroupBy('sede.nombre')
      .orderBy('"radicados"', 'DESC')
      .getRawMany();
    const rollupGeografico: ReporteGestionRollupGeograficoItem[] = await Promise.all((sedeRaw || []).map(async (r: any) => {
      const idSedeActual = r.idSede || null;
      const pisos: Array<{ piso: string; cantidad: number }> = [];
      if (idSedeActual) {
        try {
          const pisoQb = this.mantenimientoRepo.createQueryBuilder('s');
          pisoQb.select([]);
          pisoQb.andWhere('s.idSede = :idSedeActualParam', { idSedeActualParam: idSedeActual });
          aplicarFiltrosComunes(pisoQb, 's.fechaRadicacion', fDesde, fHasta);
          pisoQb.andWhere("s.piso IS NOT NULL AND TRIM(s.piso) <> ''");
          const rows = await pisoQb
            .addSelect('s.piso', 'piso')
            .addSelect('COUNT(*)::bigint', 'cantidad')
            .groupBy('s.piso')
            .orderBy('"cantidad"', 'DESC')
            .getRawMany();
          for (const p of rows || []) pisos.push({ piso: String(p.piso || ''), cantidad: Number(p.cantidad || 0) });
        } catch { /* ignore */ }
      }
      return {
        idSede: idSedeActual,
        nombreSede: String(r.nombreSede || ''),
        radicados: Number(r.radicados || 0),
        completados: Number(r.completados || 0),
        enCurso: Number(r.encurso || 0),
        porPiso: pisos.length ? pisos : undefined,
      };
    }));

    return {
      periodo: {
        fechaDesdeISO: fDesde.toISOString(),
        fechaHastaISO: fHasta.toISOString(),
        fechaDesdeAnteriorISO: fDesdeAnt.toISOString(),
        fechaHastaAnteriorISO: fHastaAnt.toISOString(),
      },
      totalCasos,
      porCategoria,
      porTecnico,
      tiemposAtencionVsMeta,
      percepcionServicio,
      rollupGeografico,
    };
  }

  private formatearFechaReporteLocal(
    valor: string | Date | null | undefined,
    opts?: { incluirHora?: boolean },
  ): string {
    if (!valor) return '';
    const incluirHora = opts?.incluirHora !== false;
    const raw = typeof valor === 'string' ? valor.trim() : valor;
    let fecha: Date;
    if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [yyyy, mm, dd] = raw.split('-').map(Number);
      fecha = new Date(yyyy, (mm || 1) - 1, dd || 1);
    } else {
      fecha = raw instanceof Date ? raw : new Date(raw);
    }
    if (Number.isNaN(fecha.getTime())) return '';
    if (!incluirHora) {
      return fecha.toLocaleDateString('es-CO', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    }
    return fecha.toLocaleString('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // ---- ST2 EFDS-1739: Exportador Excel 6 hojas ----
  async generarExcelReporteGestion(
    filtros: FiltrosReporteGestionParams,
    user: AuthUser | null | undefined,
  ): Promise<{ buffer: Buffer; filename: string }> {
    requirePermission('infraestructura.reportes.gestion', user);
    const reporte = await this.obtenerReporteGestion(filtros, user);
    const hoy = new Date();
    const fechaYYYYMMDD = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    const filename = `Reporte_Gestion_Infraestructura_UMI_${fechaYYYYMMDD}.xlsx`;
    const ExcelJSMod: any = await import('exceljs');
    const ExcelJS = ExcelJSMod.Workbook ? ExcelJSMod : (ExcelJSMod.default?.Workbook ? ExcelJSMod.default : (ExcelJSMod.default ?? ExcelJSMod));
    const workbook = new ExcelJS.Workbook();
    workbook.creator = user?.email || 'UMI-ESAP';
    workbook.created = hoy;
    workbook.lastPrinted = hoy;
    workbook.modified = hoy;
    workbook.calcProperties.fullCalcOnLoad = true;

    // ================== HOJA 1: Resumen_KPI ==================
    const wsKpi = workbook.addWorksheet('Resumen_KPI', { properties: { tabColor: { argb: 'FF1E40AF' } } });
    wsKpi.getRow(1).values = ['REPORTE DE GESTIÓN DE INFRAESTRUCTURA UMI'];
    wsKpi.getRow(1).font = { bold: true, size: 16, color: { argb: 'FF1E3A8A' } };
    wsKpi.mergeCells('A1:F1');
    wsKpi.getRow(2).values = ['Fecha generación', this.formatearFechaReporteLocal(hoy), 'Usuario que genera', user?.email || 'N/A', '', ''];
    wsKpi.getRow(3).values = [
      'Periodo desde',
      this.formatearFechaReporteLocal(reporte.periodo.fechaDesdeISO, { incluirHora: false }),
      'Periodo hasta',
      this.formatearFechaReporteLocal(reporte.periodo.fechaHastaISO, { incluirHora: false }),
      '',
      '',
    ];
    wsKpi.getRow(4).values = ['', '', '', '', '', ''];
    wsKpi.getRow(5).values = ['', '', '', '', '', ''];
    const casosCompletadosAcum = reporte.tiemposAtencionVsMeta.reduce((s, r) => s + r.casosCumplenSLA, 0);
    const casosExcedenAcum = reporte.tiemposAtencionVsMeta.reduce((s, r) => s + r.casosExcedenSLA, 0);
    const totalSlaEval = casosCompletadosAcum + casosExcedenAcum;
    const pctSla = totalSlaEval === 0 ? 0 : (casosCompletadosAcum / totalSlaEval) * 100;
    const horasPromedioTodas = (reporte.tiemposAtencionVsMeta.reduce((s, r) => s + r.promedioRealDias * (r.casosCumplenSLA + r.casosExcedenSLA), 0) / Math.max(1, totalSlaEval)) * 24;
    wsKpi.getRow(6).values = ['KPI', 'Valor Actual', 'Valor Anterior', 'Variación Absoluta', 'Variación %', 'Notas'];
    for (const c of ['A', 'B', 'C', 'D', 'E', 'F']) wsKpi.getColumn(c).width = 24;
    wsKpi.getRow(6).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wsKpi.getRow(6).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    const kpisRows = [
      ['1. Total radicados en periodo', reporte.totalCasos.totalRadicados.valorActual, reporte.totalCasos.totalRadicados.valorAnterior, reporte.totalCasos.totalRadicados.variacionAbsoluta, reporte.totalCasos.totalRadicados.variacionPorcentual.toFixed(2) + '%', 'Solicitudes recibidas'],
      ['2. Tiempo promedio atención (horas)', horasPromedioTodas.toFixed(2), '-', '-', '-', 'Estimado desde tiempos vs meta por categoría'],
      ['3. % SLA Cumplido', pctSla.toFixed(2) + '%', '-', '-', '-', `${casosCompletadosAcum}/${totalSlaEval} casos evaluados`],
      ['4. Promedio Calificación Servicio', reporte.percepcionServicio.promedioGlobal.toFixed(2) + '/5', '-', '-', '-', `${reporte.percepcionServicio.totalCalificaciones} calificaciones`],
    ];
    for (const row of kpisRows) wsKpi.addRow(row);

    // ================== HOJA 2: Distribucion_Categoria ==================
    const wsCat = workbook.addWorksheet('Distribucion_Categoria', { properties: { tabColor: { argb: 'FF059669' } } });
    wsCat.columns = [
      { header: 'ID Categoría', key: 'idCategoria', width: 12 },
      { header: 'Código', key: 'codigoCategoria', width: 12 },
      { header: 'Nombre', key: 'nombreCategoria', width: 48 },
      { header: 'Radicados', key: 'radicados', width: 12 },
      { header: '% del Total', key: 'porcentaje', width: 14 },
      { header: 'Completados', key: 'completados', width: 12 },
      { header: 'En curso', key: 'enCurso', width: 12 },
      { header: 'Vencidos SLA', key: 'vencidos', width: 14 },
      { header: 'Promedio Calificación', key: 'promCalif', width: 18 },
    ];
    wsCat.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wsCat.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
    for (const c of reporte.porCategoria) {
      wsCat.addRow({
        idCategoria: c.idCategoria,
        codigoCategoria: c.codigoCategoria,
        nombreCategoria: c.nombreCategoria,
        radicados: c.radicados,
        porcentaje: (c.porcentaje != null ? c.porcentaje.toFixed(2) + '%' : '0.00%'),
        completados: c.completados,
        enCurso: c.enCurso,
        vencidos: c.vencidos,
        promCalif: c.promedioCalificacion,
      });
    }

    // ================== HOJA 3: Rendimiento_Tecnicos ==================
    const wsTec = workbook.addWorksheet('Atencion_Por_Tecnico', { properties: { tabColor: { argb: 'FFD97706' } } });
    wsTec.columns = [
      { header: 'Código Técnico', key: 'codigoTecnico', width: 22 },
      { header: 'Nombre', key: 'nombreTecnico', width: 38 },
      { header: 'Asignados periodo', key: 'asignados', width: 18 },
      { header: 'Completados', key: 'completados', width: 14 },
      { header: 'En curso', key: 'enCurso', width: 12 },
      { header: 'Carga vigente HOY', key: 'cargaVigente', width: 18 },
      { header: 'Satisfacción del Servicio', key: 'promCalif', width: 22 },
    ];
    wsTec.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wsTec.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD97706' } };
    for (const t of reporte.porTecnico) {
      wsTec.addRow({
        codigoTecnico: t.codigoTecnico,
        nombreTecnico: t.nombreTecnico,
        asignados: t.asignados,
        completados: t.completados,
        enCurso: t.enCurso,
        cargaVigente: t.cargaVigente,
        promCalif: t.promedioCalificacion,
      });
    }

    // ================== HOJA 4: Tiempos_Atencion_SLA ==================
    const wsSla = workbook.addWorksheet('Tiempos_Atencion_SLA', { properties: { tabColor: { argb: 'FF7C3AED' } } });
    wsSla.columns = [
      { header: 'ID Categoría', key: 'id', width: 12 },
      { header: 'Categoría', key: 'nombre', width: 46 },
      { header: 'Meta SLA (días)', key: 'meta', width: 14 },
      { header: 'Casos cumplen SLA', key: 'cumplen', width: 18 },
      { header: 'Casos exceden SLA', key: 'exceden', width: 18 },
      { header: '% Cumplimiento', key: 'pct', width: 16 },
      { header: 'Promedio real (días)', key: 'promDias', width: 18 },
    ];
    wsSla.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wsSla.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7C3AED' } };
    for (const s of reporte.tiemposAtencionVsMeta) {
      wsSla.addRow({
        id: s.idCategoria,
        nombre: s.nombreCategoria,
        meta: s.metaSlaDias,
        cumplen: s.casosCumplenSLA,
        exceden: s.casosExcedenSLA,
        pct: s.porcentajeCumplimiento.toFixed(2) + '%',
        promDias: s.promedioRealDias,
      });
    }

    // ================== HOJA 5: Percepcion_Calificacion ==================
    const wsPer = workbook.addWorksheet('Percepcion_Calificacion', { properties: { tabColor: { argb: 'FFDC2626' } } });
    wsPer.columns = [
      { header: 'Sección', key: 'seccion', width: 24 },
      { header: 'Grupo / Bucket', key: 'grupo', width: 38 },
      { header: 'Cantidad', key: 'cant', width: 12 },
      { header: 'Promedio', key: 'prom', width: 14 },
      { header: 'Notas', key: 'notas', width: 40 },
    ];
    wsPer.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wsPer.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDC2626' } };
    wsPer.addRow({ seccion: 'Global', grupo: 'Total calificaciones', cant: reporte.percepcionServicio.totalCalificaciones, prom: reporte.percepcionServicio.promedioGlobal, notas: 'Todas las calificaciones del periodo' });
    for (let i = 1; i <= 5; i++) {
      wsPer.addRow({
        seccion: 'Distribución buckets', grupo: `${i} estrellas`,
        cant: reporte.percepcionServicio.porDistribucion[i as 1 | 2 | 3 | 4 | 5],
        prom: '',
        notas: i === 5 ? 'Excelente' : i === 4 ? 'Bueno' : i === 3 ? 'Regular' : i === 2 ? 'Malo' : 'Pésimo',
      });
    }
    wsPer.addRow({ seccion: '---', grupo: 'Por Categoría', cant: '', prom: '', notas: 'Detalle consolidado por categoría' });
    for (const c of reporte.percepcionServicio.porCategoria) {
      wsPer.addRow({ seccion: 'Por categoría', grupo: c.nombreGrupo, cant: c.numeroCalificaciones, prom: c.promedio, notas: `Suma ${c.sumaCalificaciones} - ID ${String(c.idGrupo)}` });
    }
    wsPer.addRow({ seccion: '---', grupo: 'Por Técnico', cant: '', prom: '', notas: 'Detalle consolidado por técnico' });
    for (const t of reporte.percepcionServicio.porTecnico) {
      wsPer.addRow({ seccion: 'Por técnico', grupo: t.nombreGrupo, cant: t.numeroCalificaciones, prom: t.promedio, notas: `Código ${String(t.idGrupo)}` });
    }
    wsPer.addRow({ seccion: '---', grupo: 'Por Área Solicitante', cant: '', prom: '', notas: 'Detalle consolidado por área solicitante' });
    for (const a of reporte.percepcionServicio.porArea || []) {
      wsPer.addRow({ seccion: 'Por área solicitante', grupo: a.nombreGrupo, cant: a.numeroCalificaciones, prom: a.promedio, notas: `Área: ${String(a.idGrupo || a.nombreGrupo)}` });
    }

    // ================== HOJA 6: Detalle_Casos_Atendidos ==================
    const wsDet = workbook.addWorksheet('Detalle_Casos_Atendidos', { properties: { tabColor: { argb: 'FF0F172A' } } });
    wsDet.columns = [
      { header: 'Consecutivo', key: 'consecutivo', width: 22 },
      { header: 'Fecha radicación', key: 'fechaRad', width: 24 },
      { header: 'Sede', key: 'sede', width: 28 },
      { header: 'Piso / Salón', key: 'ubicacion', width: 18 },
      { header: 'ID Categoría', key: 'idCat', width: 12 },
      { header: 'Técnico asignado', key: 'tecnico', width: 34 },
      { header: 'Estado', key: 'estado', width: 22 },
      { header: 'Área responsable', key: 'area', width: 16 },
      { header: 'Fecha cierre técnico', key: 'fechaCierre', width: 24 },
      { header: 'Calificación 1-5', key: 'calif', width: 14 },
      { header: 'Costo final COP', key: 'costo', width: 16 },
    ];
    wsDet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wsDet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };

    // Query detalle solicitudes del periodo
    const qbDet = this.mantenimientoRepo.createQueryBuilder('s');
    qbDet.leftJoinAndSelect('s.sede', 'sede');
    const fd = new Date(reporte.periodo.fechaDesdeISO as string);
    const fh = new Date(reporte.periodo.fechaHastaISO as string);
    qbDet.andWhere('s.fechaRadicacion >= :fDesde', { fDesde: fd });
    qbDet.andWhere('s.fechaRadicacion <= :fHasta', { fHasta: fh });
    if (reporte.porCategoria.length === 1 && reporte.porCategoria[0]?.idCategoria != null) {
      qbDet.andWhere('s.idCategoria = :idCat', { idCat: reporte.porCategoria[0].idCategoria });
    }
    qbDet.orderBy('s.fechaRadicacion', 'DESC');
    qbDet.limit(5000);
    const detalleSols = await qbDet.getMany();
    for (const sol of detalleSols) {
      const ubicTxt = [sol.piso, sol.salon].filter(Boolean).join(' / ') || (sol.espacio ? (sol.espacio as any).codigo || '' : '');
      wsDet.addRow({
        consecutivo: sol.consecutivo || sol.idSolicitud,
        fechaRad: this.formatearFechaReporteLocal(sol.fechaRadicacion),
        sede: (sol.sede as any)?.nombre || '',
        ubicacion: String(ubicTxt || sol.ubicacionDetalle || ''),
        idCat: sol.idCategoria ?? '',
        tecnico: sol.responsableAsignado || '',
        estado: sol.estado || '',
        area: sol.areaResponsableActual || '',
        fechaCierre: this.formatearFechaReporteLocal(sol.fechaCierreTecnico),
        calif: sol.calificacionServicio ?? '',
        costo: sol.costoFinalEfectivoCop ?? 0,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return { buffer: Buffer.from(buffer), filename };
  }

  // ---- Fase 4 Req. #9: Exportar Consolidado Operacional Detallado en Excel (.xlsx) ----
  async generarExcelConsolidadoOperacional(
    filtros: FiltrosExportarOperacionalDto,
    user: AuthUser | null | undefined,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const esBypass = usuarioEsBypassConsolidados(user);
    const tienePermiso =
      esBypass ||
      userHasPermission('infraestructura.reportes.gestion', user) ||
      userHasPermission('infraestructura.reporting.export_excel', user) ||
      userHasPermission('infraestructura.reportes.consolidados', user) ||
      userHasPermission('infraestructura.audit.trazabilidad', user) ||
      userHasPermission('infraestructura.view_all', user);
    if (!tienePermiso) {
      requirePermission('infraestructura.reporting.export_excel', user);
    }

    const hoy = new Date();
    const fechaYYYYMMDD =
      hoy.getFullYear() +
      '-' +
      String(hoy.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(hoy.getDate()).padStart(2, '0');
    const filename = `Consolidado_Operacional_Mantenimiento_ESAP_${fechaYYYYMMDD}.xlsx`;

    const ExcelJSMod: any = await import('exceljs');
    const ExcelJS = ExcelJSMod.Workbook
      ? ExcelJSMod
      : ExcelJSMod.default?.Workbook
        ? ExcelJSMod.default
        : (ExcelJSMod.default ?? ExcelJSMod);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = user?.email || 'UMI-ESAP';
    workbook.created = hoy;
    workbook.modified = hoy;
    workbook.calcProperties.fullCalcOnLoad = true;

    // Consulta de solicitudes con joins
    const qb = this.mantenimientoRepo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.sede', 'sede')
      .leftJoinAndSelect('s.espacio', 'espacio')
      .leftJoinAndSelect('espacio.bloque', 'bloque')
      .leftJoinAndSelect('s.valoraciones', 'valoraciones');

    if (Array.isArray(filtros.ids) && filtros.ids.length > 0) {
      qb.andWhere('s.idSolicitud IN (:...ids)', { ids: filtros.ids });
    } else {
      if (filtros.estado && filtros.estado !== 'TODOS') {
        qb.andWhere('s.estado = :estado', { estado: filtros.estado });
      }
      if (filtros.prioridad && filtros.prioridad !== 'TODAS') {
        qb.andWhere('s.prioridad = :prioridad', { prioridad: filtros.prioridad });
      }
      if (filtros.idCategoria) {
        qb.andWhere('s.idCategoria = :idCat', { idCat: Number(filtros.idCategoria) });
      }
      if (filtros.idSede) {
        qb.andWhere('s.sedeId = :idSede', { idSede: filtros.idSede });
      }
      if (filtros.areaResponsable) {
        qb.andWhere('s.areaResponsableActual = :area', { area: filtros.areaResponsable });
      }
      if (filtros.codigoTecnico && filtros.codigoTecnico !== 'TODOS') {
        if (filtros.codigoTecnico === 'SIN_ASIGNAR') {
          qb.andWhere('(s.responsableAsignado IS NULL OR s.responsableAsignado = \'\')');
        } else {
          qb.andWhere('s.responsableAsignado ILIKE :tec', { tec: `%${filtros.codigoTecnico}%` });
        }
      }
      if (filtros.fechaDesde) {
        qb.andWhere('s.fechaRadicacion >= :fDesde', { fDesde: new Date(filtros.fechaDesde) });
      }
      if (filtros.fechaHasta) {
        qb.andWhere('s.fechaRadicacion <= :fHasta', { fHasta: new Date(filtros.fechaHasta) });
      }
    }

    qb.orderBy('s.fechaRadicacion', 'DESC').limit(10000);
    const solicitudes = await qb.getMany();

    const catMap: Record<number, { codigo: string; nombre: string }> = {
      47: { codigo: 'CS_001', nombre: 'Cerrajería y Carpintería' },
      48: { codigo: 'CS_002', nombre: 'Eléctricas y Electrónicas' },
      49: { codigo: 'CS_003', nombre: 'Adecuación de Espacios y Apoyo a Eventos' },
      50: { codigo: 'CS_004', nombre: 'Plomería y Fontanería' },
      51: { codigo: 'CS_005', nombre: 'Mantenimiento Infraestructura Física y Obras Menores' },
      52: { codigo: 'CS_006', nombre: 'Mantenimiento Zonas Exteriores y Jardinería' },
      53: { codigo: 'CS_007', nombre: 'Traslados de Mobiliario y Bienes' },
      54: { codigo: 'CS_008', nombre: 'Revisión y Mantenimiento Preventivo Equipos Críticos' },
    };
    try {
      const catsDb = await this.catalogoRepo.find({ where: { catalogo: 'CATEGORIA_SERVICIO' } });
      for (const c of catsDb) {
        catMap[c.idCatalogo] = { codigo: c.codigo, nombre: c.nombre };
      }
    } catch {}

    // =========================================================================
    // HOJA 1: Datos consolidados (Estructura Planner + Campos Enriquecidos ESAP)
    // =========================================================================
    const ws = workbook.addWorksheet('Datos consolidados', {
      properties: { tabColor: { argb: 'FF1F3864' } },
      views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }],
    });

    ws.columns = [
      // === COLUMNAS 1 A 12: ESTRUCTURA EXACTA MICROSOFT PLANNER UMI ===
      { header: 'Nombre de la tarea', key: 'nombreTarea', width: 58 },
      { header: 'Depósito', key: 'deposito', width: 34 },
      { header: 'Estado', key: 'estadoPlanner', width: 14 },
      { header: 'Asignado a', key: 'asignadoA', width: 48 },
      { header: 'Creado por', key: 'creadoPor', width: 28 },
      { header: 'Fecha de creación', key: 'fechaCreacion', width: 16 },
      { header: 'Fecha de vencimiento', key: 'fechaVencimiento', width: 16 },
      { header: 'Fecha de inicio', key: 'fechaInicio', width: 16 },
      { header: 'Fecha de finalización', key: 'fechaFinalizacion', width: 16 },
      { header: 'Completado por', key: 'completadoPor', width: 28 },
      { header: 'Semana (normalizada)', key: 'semanaNormalizada', width: 34 },
      { header: 'Cantidad de asignados', key: 'cantidadAsignados', width: 18 },

      // === COLUMNAS 13 A 39: CAMPOS INSTITUCIONALES ENRIQUECIDOS ESAP ===
      { header: 'Consecutivo ESAP', key: 'consecutivo', width: 18 },
      { header: 'Estado ESAP (Detallado)', key: 'estadoDetallado', width: 22 },
      { header: 'Prioridad', key: 'prioridad', width: 14 },
      { header: 'Tipo Atención', key: 'tipoAtencion', width: 16 },
      { header: 'Área Responsable', key: 'area', width: 18 },
      { header: 'Clasificación (Req. #1)', key: 'clasificacion', width: 22 },
      { header: 'Requiere Contratación (Req. #2)', key: 'contratacion', width: 28 },
      { header: 'Bien Funcionario (Req. #5)', key: 'esBien', width: 24 },
      { header: 'Custodio del Bien', key: 'custodio', width: 26 },
      { header: 'Placa Inventario / Serial', key: 'placa', width: 22 },
      { header: 'Código CS', key: 'codigoCS', width: 12 },
      { header: 'Categoría de Servicio', key: 'categoria', width: 44 },
      { header: 'Sede Territorial', key: 'sede', width: 28 },
      { header: 'Bloque / Espacio', key: 'ubicacion', width: 32 },
      { header: 'Solicitante Email', key: 'solicitanteEmail', width: 30 },
      { header: 'Estado Cumplimiento SLA', key: 'estadoSla', width: 24 },
      { header: 'Días Extensión Insumos', key: 'diasExt', width: 20 },
      { header: 'Estado Valoración', key: 'estadoVal', width: 20 },
      { header: 'Diagnóstico Técnico', key: 'diagnostico', width: 45 },
      { header: 'Requiere VoBo (Req. #3)', key: 'requiereVoBo', width: 22 },
      { header: 'Decisión VoBo', key: 'voboDecision', width: 18 },
      { header: 'Observaciones VoBo', key: 'voboObs', width: 35 },
      { header: 'Costo Insumos Estimado (COP)', key: 'costoEstimado', width: 26 },
      { header: 'Fecha Cierre Técnico', key: 'fechaCierre', width: 20 },
      { header: 'Costo Final Efectivo (COP)', key: 'costoFinal', width: 24 },
      { header: 'Calificación (1-5)', key: 'calificacion', width: 18 },
      { header: 'Observaciones Solicitante', key: 'obsConformidad', width: 40 },
      { header: 'Resumen Traza Histórica', key: 'trazaResumen', width: 60 },
    ];

    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10, name: 'Arial' };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
    ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    ws.getRow(1).height = 30;

    const ahoraMs = Date.now();

    for (const sol of solicitudes) {
      const idCat = sol.idCategoria ?? 0;
      const catInfo = catMap[idCat] || {
        codigo: `CS_${String(idCat).padStart(3, '0')}`,
        nombre: `Categoría ${idCat}`,
      };
      const blq = (sol.espacio as any)?.bloque?.codigo || (sol.espacio as any)?.bloque?.nombre || '';
      const esp = sol.espacio?.nombre || (sol.espacio as any)?.codigo || '';
      const pisoSalon = [sol.piso, sol.salon].filter(Boolean).join(' - ');
      const ubicacionTxt = [blq, esp, pisoSalon, sol.ubicacionDetalle].filter(Boolean).join(' · ');

      // SLA
      let estadoSlaTxt = 'N/A';
      if (sol.fechaLimiteAtencion) {
        const limMs = new Date(sol.fechaLimiteAtencion).getTime();
        if (['COMPLETADA', 'CERRADA', 'CERRADA_SIN_ATENCION'].includes(sol.estado)) {
          const finMs = sol.fechaCierreTecnico ? new Date(sol.fechaCierreTecnico).getTime() : ahoraMs;
          estadoSlaTxt = finMs <= limMs ? 'CUMPLIDO EN SLA' : 'EXCEDIDO DE SLA';
        } else {
          if (ahoraMs > limMs) estadoSlaTxt = 'VENCIDO';
          else if (limMs - ahoraMs < 24 * 3600 * 1000) estadoSlaTxt = 'ALERTA (Próximo a vencer)';
          else estadoSlaTxt = 'EN TIEMPO';
        }
      }

      // VoBo
      const voboDecTxt =
        sol.voboAprobado === true
          ? 'APROBADO'
          : sol.voboAprobado === false
            ? 'OBSERVADO'
            : sol.requiereVoBo
              ? 'PENDIENTE'
              : 'NO APLICA';

      // Traza resumen
      const trazaStr = Array.isArray(sol.asignaciones)
        ? sol.asignaciones
            .map((a: any) => {
              const f = a.fecha ? this.formatearFechaReporteLocal(a.fecha) : '';
              return `[${f}] ${a.accion || ''}: ${a.motivo || a.observaciones || ''}`.trim();
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const ultimaVal = Array.isArray(sol.valoraciones) && sol.valoraciones.length > 0
        ? sol.valoraciones[sol.valoraciones.length - 1]
        : null;
      const diagnosticoTxt = (ultimaVal?.diagnostico || sol.trabajoRealizado || '—').trim();

      // Campos específicos homologados con Planner
      const semanaStr = calcularSemanaDeposito(sol.fechaRadicacion || sol.createdAt);
      const estPlanner = homologarEstadoPlanner(sol.estado);
      const nombreAsignado = limpiarNombrePersona(sol.responsableAsignado);
      const cantAsig = sol.responsableAsignado
        ? (sol.responsableAsignado.includes(';') ? sol.responsableAsignado.split(';').length : 1)
        : 0;
      const completadoPor = ['COMPLETADA', 'CERRADA', 'CERRADA_SIN_ATENCION'].includes(sol.estado)
        ? limpiarNombrePersona(sol.responsableCierreDisplay || sol.responsableAsignado || sol.solicitanteNombre)
        : '—';

      const dCreacion = sol.fechaRadicacion
        ? new Date(sol.fechaRadicacion)
        : (sol.createdAt ? new Date(sol.createdAt) : null);
      const dVencimiento = sol.fechaLimiteAtencion
        ? new Date(sol.fechaLimiteAtencion)
        : null;
      const dInicio = sol.fechaInicioValoracion || sol.fechaProgramada || sol.fechaRadicacion
        ? new Date(sol.fechaInicioValoracion || sol.fechaProgramada || sol.fechaRadicacion)
        : null;
      const dFin = sol.fechaCierreTecnico || sol.fechaEjecucion
        ? new Date(sol.fechaCierreTecnico || sol.fechaEjecucion)
        : null;

      const row = ws.addRow({
        // 1..12 Planner exactos
        nombreTarea: sol.descripcion || 'Sin descripción',
        deposito: semanaStr,
        estadoPlanner: estPlanner,
        asignadoA: nombreAsignado,
        creadoPor: sol.solicitanteNombre || sol.usuarioSolicitanteEmail || 'Sistema',
        fechaCreacion: dCreacion,
        fechaVencimiento: dVencimiento,
        fechaInicio: dInicio,
        fechaFinalizacion: dFin,
        completadoPor,
        semanaNormalizada: semanaStr,
        cantidadAsignados: cantAsig,

        // 13.. ESAP enriquecidos
        consecutivo: sol.consecutivo || sol.idSolicitud,
        estadoDetallado: sol.estado || 'RECIBIDA',
        prioridad: sol.prioridad || 'MEDIA',
        tipoAtencion: sol.tipoAtencion || 'FISICA',
        area: sol.areaResponsableActual || 'UMI',
        clasificacion: sol.clasificacionMantenimiento || 'MENOR',
        contratacion: sol.requiereContratacion
          ? 'SÍ (Requiere Contratación Externa)'
          : 'No (Capacidad Interna)',
        esBien: sol.esBienAsignadoFuncionario ? 'SÍ (Bien Custodio)' : 'No (Común/General)',
        custodio: sol.nombreFuncionarioBienAsignado || '—',
        placa: sol.placaInventarioBien || '—',
        codigoCS: catInfo.codigo,
        categoria: catInfo.nombre,
        sede: (sol.sede as any)?.nombre || '—',
        ubicacion: ubicacionTxt || '—',
        solicitanteEmail: sol.solicitanteEmail || sol.usuarioSolicitanteEmail || '—',
        estadoSla: estadoSlaTxt,
        diasExt: sol.diasExtendidosPorInsumos || 0,
        estadoVal: sol.estadoValoracion || 'PENDIENTE',
        diagnostico: diagnosticoTxt,
        requiereVoBo: sol.requiereVoBo ? 'SÍ' : 'No',
        voboDecision: voboDecTxt,
        voboObs: sol.voboObservaciones || '',
        costoEstimado: Number(sol.totalEstimadoInsumosCop || 0),
        fechaCierre: this.formatearFechaReporteLocal(sol.fechaCierreTecnico),
        costoFinal: Number(sol.costoFinalEfectivoCop || 0),
        calificacion: sol.calificacionServicio ? `${sol.calificacionServicio} / 5` : 'Pendiente',
        obsConformidad: sol.observacionesConformidad || '',
        trazaResumen: trazaStr,
      });

      if (dCreacion) row.getCell('fechaCreacion').numFmt = 'dd/mm/yyyy';
      if (dVencimiento) row.getCell('fechaVencimiento').numFmt = 'dd/mm/yyyy';
      if (dInicio) row.getCell('fechaInicio').numFmt = 'dd/mm/yyyy';
      if (dFin) row.getCell('fechaFinalizacion').numFmt = 'dd/mm/yyyy';
      row.getCell('costoEstimado').numFmt = '"$"#,##0';
      row.getCell('costoFinal').numFmt = '"$"#,##0';
    }

    // =========================================================================
    // HOJA 2: Traza Detallada de Eventos
    // =========================================================================
    const wsTraza = workbook.addWorksheet('Traza_Detallada_Eventos', {
      properties: { tabColor: { argb: 'FF059669' } },
      views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }],
    });

    wsTraza.columns = [
      { header: 'Consecutivo Solicitud', key: 'consecutivo', width: 22 },
      { header: 'Fecha y Hora Evento', key: 'fecha', width: 22 },
      { header: 'Acción Ejecutada', key: 'accion', width: 34 },
      { header: 'Técnico / Responsable', key: 'tecnico', width: 34 },
      { header: 'Motivo / Detalle', key: 'motivo', width: 50 },
      { header: 'Observaciones', key: 'observaciones', width: 45 },
      { header: 'Registrado Por', key: 'usuario', width: 30 },
    ];

    wsTraza.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    wsTraza.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    wsTraza.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
    wsTraza.getRow(1).height = 26;

    for (const sol of solicitudes) {
      const consecutivo = sol.consecutivo || sol.idSolicitud;
      if (Array.isArray(sol.asignaciones) && sol.asignaciones.length > 0) {
        for (const ev of sol.asignaciones) {
          wsTraza.addRow({
            consecutivo,
            fecha: ev.fecha ? this.formatearFechaReporteLocal(ev.fecha) : '',
            accion: ev.accion || 'ACCION',
            tecnico: ev.tecnicoNombreDisplay || ev.tecnicoCodigo || '—',
            motivo: ev.motivo || '—',
            observaciones: ev.observaciones || '—',
            usuario: ev.user?.email || ev.user?.nombre || 'Sistema',
          });
        }
      } else {
        wsTraza.addRow({
          consecutivo,
          fecha: this.formatearFechaReporteLocal(sol.fechaRadicacion),
          accion: 'RADICACION_INICIAL',
          tecnico: '—',
          motivo: 'Solicitud radicada en plataforma',
          observaciones: 'Sin eventos adicionales registrados',
          usuario: sol.solicitanteEmail || 'Solicitante',
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return { buffer: Buffer.from(buffer), filename };
  }

  // ---- ST3 EFDS-1739: Exportador PDF 5 secciones ----
  async generarPdfReporteGestion(
    filtros: FiltrosReporteGestionParams,
    user: AuthUser | null | undefined,
  ): Promise<{ buffer: Buffer; filename: string }> {
    requirePermission('infraestructura.reportes.gestion', user);
    const reporte = await this.obtenerReporteGestion(filtros, user);
    const hoy = new Date();
    const fechaYYYYMMDD = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    const filename = `Reporte_Gestion_Infraestructura_UMI_${fechaYYYYMMDD}.pdf`;
    const PdfPrinterMod: any = require('pdfmake');
    const PdfPrinter = PdfPrinterMod.default ?? PdfPrinterMod;

    const printer = new PdfPrinter({
      Helvetica: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    });

    const catSlaComp = reporte.tiemposAtencionVsMeta.reduce((s, r) => s + r.casosCumplenSLA, 0);
    const catSlaExc = reporte.tiemposAtencionVsMeta.reduce((s, r) => s + r.casosExcedenSLA, 0);
    const totalSla = catSlaComp + catSlaExc;
    const pctSla = totalSla === 0 ? 0 : (catSlaComp / totalSla) * 100;
    const horasProm = (reporte.tiemposAtencionVsMeta.reduce((s, r) => s + r.promedioRealDias * (r.casosCumplenSLA + r.casosExcedenSLA), 0) / Math.max(1, totalSla)) * 24;

    const delta = reporte.totalCasos.totalRadicados;

    const filaHeaderTabla = (arr: string[]) => arr.map((t) => ({ text: t, style: 'tableHeader' }));

    const catTable: any[][] = [
      filaHeaderTabla(['Categoría', 'Rad', '% Total', 'Comp', 'Cur', 'Venc', 'Prom ★']),
      ...reporte.porCategoria.map((c) => [
        String(c.nombreCategoria || ''),
        String(c.radicados),
        (c.porcentaje != null ? c.porcentaje.toFixed(1) + '%' : '0.0%'),
        String(c.completados),
        String(c.enCurso),
        String(c.vencidos),
        String(c.promedioCalificacion),
      ]),
    ];
    const tecTable: any[][] = [
      filaHeaderTabla(['Técnico', 'Asig', 'Comp', 'Cur', 'Carga', 'Satisfacción Servicio ★']),
      ...reporte.porTecnico.map((t) => [
        String(t.codigoTecnico || '') + '  ' + String(t.nombreTecnico || ''),
        String(t.asignados),
        String(t.completados),
        String(t.enCurso),
        String(t.cargaVigente),
        String(t.promedioCalificacion),
      ]),
    ];
    const slaTable: any[][] = [
      filaHeaderTabla(['Categoría', 'Meta (d)', 'Cumplen', 'Exceden', '% Cumpl', 'Prom Real']),
      ...reporte.tiemposAtencionVsMeta.map((s) => [
        String(s.nombreCategoria || ''),
        String(s.metaSlaDias),
        String(s.casosCumplenSLA),
        String(s.casosExcedenSLA),
        s.porcentajeCumplimiento.toFixed(2) + '%',
        s.promedioRealDias + ' d',
      ]),
    ];
    const geoTable: any[][] = [
      filaHeaderTabla(['Sede', 'Radicados', 'Completados', 'En curso']),
      ...reporte.rollupGeografico.map((g) => [
        String(g.nombreSede || ''),
        String(g.radicados),
        String(g.completados),
        String(g.enCurso),
      ]),
    ];

    const dd: any = {
      pageSize: 'LETTER',
      pageMargins: [40, 50, 40, 60],
      footer: (currentPage: number, pageCount: number) => ({
        text: `Página ${currentPage} / ${pageCount}  ·  Generado: ${this.formatearFechaReporteLocal(hoy)}  ·  UMI ESAP`,
        style: 'footer',
        alignment: 'right',
        margin: [0, 20, 30, 0],
      }),
      content: [
        // ===== SECCIÓN 1: PORTADA =====
        { text: 'REPORTE DE GESTIÓN', style: 'h1', alignment: 'center', margin: [0, 40, 0, 10] },
        { text: 'Módulo de Infraestructura UMI', style: 'h2', alignment: 'center', margin: [0, 0, 0, 60] },
        {
          style: 'tableExample',
          margin: [80, 0, 80, 0],
          table: {
            widths: ['35%', '65%'],
            body: [
              [{
                text: 'Periodo reporte',
                style: 'k',
              }, {
                text: `Desde ${this.formatearFechaReporteLocal(reporte.periodo.fechaDesdeISO, { incluirHora: false })} · Hasta ${this.formatearFechaReporteLocal(reporte.periodo.fechaHastaISO, { incluirHora: false })}`,
              }],
              [{ text: 'Usuario', style: 'k' }, { text: user?.email || 'Consulta consolidada' }],
              [{ text: 'Fecha emisión', style: 'k' }, { text: this.formatearFechaReporteLocal(hoy) }],
              [{ text: 'Versión plan', style: 'k' }, { text: 'EFDS-1739 RF-INF-010 v1.0' }],
            ],
          },
          layout: 'lightHorizontalLines',
        },
        { text: ' ', pageBreak: 'after' },

        // ===== SECCIÓN 2: KPIs Cards =====
        { text: '1. Indicadores clave (KPI)', style: 'h2', margin: [0, 0, 0, 20] },
        {
          style: 'tableKpi',
          table: {
            widths: ['*', '*', '*', '*'],
            body: [
              filaHeaderTabla(['Total radicados', 'Tiempo prom (h)', '% SLA cumplido', 'Calif promedio']),
              [
                { text: String(delta.valorActual), style: 'kpiValue', alignment: 'center' },
                { text: horasProm.toFixed(2), style: 'kpiValue', alignment: 'center' },
                { text: pctSla.toFixed(2) + '%', style: 'kpiValue', alignment: 'center' },
                { text: reporte.percepcionServicio.promedioGlobal.toFixed(2) + ' / 5', style: 'kpiValue', alignment: 'center' },
              ],
              [
                { text: 'Solicitudes dentro del rango consultado', style: 'kpiSub', alignment: 'center' },
                { text: 'Promedio del periodo consultado', style: 'kpiSub', alignment: 'center' },
                { text: `${catSlaComp}/${totalSla} casos evaluados`, style: 'kpiSub', alignment: 'center' },
                { text: `${reporte.percepcionServicio.totalCalificaciones} calificaciones`, style: 'kpiSub', alignment: 'center' },
              ],
            ],
          },
          layout: 'headerLineOnly',
        },
        { text: ' ', pageBreak: 'after' },

        // ===== SECCIÓN 3: Distribución Categoría =====
        { text: '2. Distribución por Categoría de Servicio', style: 'h2', margin: [0, 0, 0, 15] },
        { table: { headerRows: 1, body: catTable, widths: ['*', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto'] }, layout: 'lightHorizontalLines' },
        { text: ' ', pageBreak: 'after' },

        // ===== SECCIÓN 4: Rendimiento Técnicos =====
        { text: '3. Atención Operativa de Solicitudes por Técnico', style: 'h2', margin: [0, 0, 0, 15] },
        { table: { headerRows: 1, body: tecTable, widths: ['*', 'auto', 'auto', 'auto', 'auto', 'auto'] }, layout: 'lightHorizontalLines' },
        { text: ' ', pageBreak: 'after' },

        // ===== SECCIÓN 5: ANEXOS =====
        { text: '4. Anexos', style: 'h2', margin: [0, 0, 0, 15] },
        { text: '4.1 Tiempos de atención VS Meta SLA', style: 'h3', margin: [0, 0, 0, 10] },
        { table: { headerRows: 1, body: slaTable, widths: ['*', 'auto', 'auto', 'auto', 'auto', 'auto'] }, layout: 'lightHorizontalLines' },
        { text: ' ', margin: [0, 20] },
        { text: '4.2 Rollup geográfico por sede', style: 'h3', margin: [0, 0, 0, 10] },
        { table: { headerRows: 1, body: geoTable, widths: ['*', 'auto', 'auto', 'auto'] }, layout: 'lightHorizontalLines' },
        { text: ' ', margin: [0, 20] },
        { text: `4.3 Percepción servicio — promedio global: ${reporte.percepcionServicio.promedioGlobal.toFixed(2)}/5 en ${reporte.percepcionServicio.totalCalificaciones} calificaciones. Distribución 1★${reporte.percepcionServicio.porDistribucion[1]} · 2★${reporte.percepcionServicio.porDistribucion[2]} · 3★${reporte.percepcionServicio.porDistribucion[3]} · 4★${reporte.percepcionServicio.porDistribucion[4]} · 5★${reporte.percepcionServicio.porDistribucion[5]}.`, margin: [0, 0, 0, 20] },
      ],
      styles: {
        h1: { fontSize: 26, bold: true, color: '#1E3A8A' },
        h2: { fontSize: 16, bold: true, color: '#1E40AF', margin: [0, 10, 0, 8] },
        h3: { fontSize: 13, bold: true, color: '#334155' },
        k: { bold: true, color: '#334155' },
        footer: { fontSize: 8, color: '#64748B' },
        tableHeader: { bold: true, fontSize: 10, color: 'white', fillColor: '#1E3A8A' },
        kpiValue: { fontSize: 22, bold: true, color: '#0F172A' },
        kpiSub: { fontSize: 9, color: '#64748B' },
      },
      defaultStyle: {
        font: 'Helvetica',
        fontSize: 10,
      },
    };

    return new Promise((resolve, reject) => {
      try {
        const pdfDoc = printer.createPdfKitDocument(dd);
        const chunks: any[] = [];
        pdfDoc.on('data', (chunk: any) => chunks.push(chunk));
        pdfDoc.on('end', () => resolve({ buffer: Buffer.concat(chunks), filename }));
        pdfDoc.on('error', (e: any) => reject(e));
        pdfDoc.end();
      } catch (e) { reject(e); }
    });
  }

  async listarValoraciones(
    idSolicitud: string | null,
    user: AuthUser | null | undefined,
    estado: string | null | undefined,
  ): Promise<SolicitudValoracion[]> {
    if (idSolicitud) {
      const solicitud = await this.findById(idSolicitud);
      const rows = await this.valoracionRepo.find({
        where: { idSolicitudMantenimiento: solicitud.idSolicitud },
        relations: ['insumos'],
        order: { createdAt: 'ASC' },
      });
      return rows;
    }
    const where: any = {};
    if (user?.userId) {
      where.idTecnicoValorador = user.userId;
    }
    const rows = await this.valoracionRepo.find({
      where,
      relations: ['insumos'],
      order: { createdAt: 'DESC' },
      take: 200,
    });
    if (estado) {
      const estUp = String(estado).toUpperCase();
      return rows.filter((r) => {
        const estadoSol = (r as any).solicitud?.estado || '';
        return !estadoSol || estadoSol.includes(estUp) || (r as any).estadoAlFinalizar === estUp;
      });
    }
    return rows;
  }

  // ---------------------------------------------------------------------------
  // Evidencias / Upload
  // ---------------------------------------------------------------------------
  async subirEvidencia(params: {
    nombreOriginal: string;
    buffer: Buffer;
    mimeType?: string;
    tamanoBytes: number;
    user?: AuthUser;
    idSolicitud?: string;
    orden?: number;
    notas?: string;
  }): Promise<SolicitudEvidencia> {
    if (params.idSolicitud) {
      const solicitud = await this.findById(params.idSolicitud);
      const userIdActual = String(params.user?.userId || '').trim().toLowerCase();
      const emailActual = String(params.user?.email || params.user?.username || '').trim().toLowerCase();
      if (!params.user || (!userIdActual && !emailActual)) {
        throw new ForbiddenException(
          'Usuario autenticado requerido para adjuntar evidencia a una solicitud existente.',
        );
      }
      const solicitanteUserId = String(solicitud.usuarioSolicitanteId || '').trim().toLowerCase();
      const solicitanteEmail = String(
        solicitud.usuarioSolicitanteEmail || solicitud.solicitanteEmail || '',
      )
        .trim()
        .toLowerCase();
      const esSolicitanteOriginal =
        (!!userIdActual && !!solicitanteUserId && userIdActual === solicitanteUserId) ||
        (!!emailActual && !!solicitanteEmail && emailActual === solicitanteEmail);
      const puedeOperarComoTecnicoAsignado = (await this.usuarioPuedeOperarComoTecnicoAsignado(
        solicitud,
        params.user,
      )).puede;
      const puedeGestionarSolicitud =
        userHasPermission(PERMISO_ASIGNAR_SOLICITUD, params.user) ||
        userHasPermission(PERMISO_VER_BANDEJA_GENERAL, params.user) ||
        userHasPermission(PERMISO_VER_INCLUIDO_TI, params.user);
      if (!esSolicitanteOriginal && !puedeOperarComoTecnicoAsignado && !puedeGestionarSolicitud) {
        throw new ForbiddenException(
          'No está autorizado para adjuntar evidencias adicionales a esta solicitud.',
        );
      }
    }
    const anio = new Date().getFullYear();
    const mes = String(new Date().getMonth() + 1).padStart(2, '0');
    const radix = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const ext = (params.nombreOriginal.split('.').pop() || 'bin').toLowerCase();
    const ruta = 'mantenimiento/' + anio + '/' + mes + '/' + radix + '.' + ext;
    const nombreLimpio = params.nombreOriginal.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uploaded = await this.storage.subirArchivo({
      rutaObjeto: ruta,
      buffer: params.buffer,
      mimeType: params.mimeType,
      nombrePublico: nombreLimpio,
    });
    const row = this.evidenciaRepo.create({
      idSolicitud: params.idSolicitud || undefined,
      nombreOriginal: params.nombreOriginal,
      nombreAlmacenado: radix + '.' + ext,
      rutaObjeto: uploaded.rutaObjeto,
      bucket: uploaded.bucket,
      urlPublica: uploaded.urlPublica,
      urlPresigned: uploaded.urlPresigned,
      vencimientoPresigned: uploaded.vencimientoPresigned,
      mimeType: params.mimeType,
      tamanoBytes: params.tamanoBytes,
      usuarioQueSubioId: userIdUuidOrNull(params.user?.userId) ?? undefined,
      usuarioQueSubioEmail: params.user?.email ?? params.user?.username,
      orden: params.orden ?? 1,
      notas: params.notas,
    } as any);
    const [saved] = await this.evidenciaRepo.save([row] as any);
    return saved;
  }

  async getEvidenciasBySolicitud(idSolicitud: string, regenerarSiVenceEnHoras = 48): Promise<SolicitudEvidencia[]> {
    const rows = await this.evidenciaRepo.find({ where: { idSolicitud }, order: { orden: 'ASC', fechaSubida: 'ASC' } });
    const ahora = Date.now();
    const limite = regenerarSiVenceEnHoras * 60 * 60 * 1000;
    const actualizables: SolicitudEvidencia[] = [];
    for (const r of rows) {
      const vence = r.vencimientoPresigned ? new Date(r.vencimientoPresigned).getTime() : Number.NEGATIVE_INFINITY;
      const debeRegenerar = !r.urlPresigned || !r.vencimientoPresigned || !isFinite(vence) || (vence - ahora) < limite;
      if (debeRegenerar) {
        try {
          const reSigned = await this.storage.regenerarUrlPresigned(r.rutaObjeto, r.bucket);
          r.urlPresigned = reSigned.urlPresigned;
          r.vencimientoPresigned = reSigned.vencimientoPresigned;
          actualizables.push(r);
        } catch {
          // ignore: si falla MinIO mantenemos la urlPublica sin presigned como fallback.
        }
      }
    }
    if (actualizables.length) {
      await this.evidenciaRepo.save(actualizables as any);
    }
    return rows;
  }

  // ---- ST4 EFDS-1739: Descarga de evidencias individual + ZIP ----
  async obtenerUrlDescargaEvidencia(
    idEvidencia: string,
    user: AuthUser | null | undefined,
  ): Promise<{ redirectUrl: string; nombreOriginal: string; mimeType: string }> {
    if (!isUuid(idEvidencia)) throw new BadRequestException('ID evidencia no tiene formato UUID válido.');
    requirePermission('infraestructura.reportes.gestion', user);
    const ev = await this.evidenciaRepo.findOne({ where: { idEvidencia } });
    if (!ev) throw new NotFoundException('Evidencia no existe o fue eliminada.');
    const expire = 60 * 60 * 24 * 180;
    const firmada = await this.storage.regenerarUrlPresigned(ev.rutaObjeto, ev.bucket, expire);
    ev.urlPresigned = firmada.urlPresigned;
    ev.vencimientoPresigned = firmada.vencimientoPresigned;
    try { await this.evidenciaRepo.save(ev as any); } catch { /* ignore */ }
    return { redirectUrl: firmada.urlPresigned, nombreOriginal: ev.nombreOriginal || `evidencia-${idEvidencia}.bin`, mimeType: ev.mimeType || 'application/octet-stream' };
  }

  async descargarZipEvidenciasSolicitud(
    idSolicitud: string,
    user: AuthUser | null | undefined,
  ): Promise<{ stream: PassThrough; filename: string; totalBytes: number }> {
    if (!isUuid(idSolicitud)) throw new BadRequestException('ID solicitud no tiene formato UUID válido.');
    const sol = await this.findById(idSolicitud);
    const esBypass = usuarioEsBypassConsolidados(user);
    const tienePermiso = esBypass ||
      userHasPermission('infraestructura.reportes.gestion', user) ||
      userHasPermission('infraestructura.view_all', user) ||
      userHasPermission('infraestructura.solicitud.view', user) ||
      (user?.email && sol.solicitanteEmail && user.email.toLowerCase() === sol.solicitanteEmail.toLowerCase());
    if (!tienePermiso) {
      requirePermission('infraestructura.reportes.gestion', user);
    }
    const evs = await this.getEvidenciasBySolicitud(sol.idSolicitud, 180);
    const archiverMod: any = require('archiver');
    const output = new PassThrough();
    const zipOptions = { zlib: { level: 6 }, highWaterMark: 1024 * 1024 };
    let zip: any;
    if (archiverMod && typeof archiverMod.ZipArchive === 'function') {
      zip = new archiverMod.ZipArchive(zipOptions);
    } else if (archiverMod && archiverMod.default && typeof archiverMod.default.ZipArchive === 'function') {
      zip = new archiverMod.default.ZipArchive(zipOptions);
    } else if (typeof archiverMod === 'function') {
      zip = archiverMod('zip', zipOptions);
    } else if (archiverMod && typeof archiverMod.default === 'function') {
      zip = archiverMod.default('zip', zipOptions);
    } else if (archiverMod && typeof archiverMod.create === 'function') {
      zip = archiverMod.create('zip', zipOptions);
    } else {
      throw new InternalServerErrorException('No se pudo inicializar la librería archiver para empaquetado ZIP.');
    }
    zip.on('error', (err: any) => { try { output.destroy(err); } catch { /* ignore */ } });
    zip.pipe(output);
    let totalBytes = 0;
    const vistos = new Set<string>();
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (!e || !e.rutaObjeto) continue;
      const key = `${e.bucket}:${e.rutaObjeto}`;
      if (vistos.has(key)) continue;
      vistos.add(key);
      let baseName = String(e.nombreOriginal || `evidencia_${i + 1}`).replace(/[\\/:*?"<>|]/g, '_');
      if (!/\.[a-z0-9]{1,10}$/i.test(baseName)) baseName = baseName + '.bin';
      let nombreZip = `${String(i + 1).padStart(3, '0')}_${baseName}`;
      let sufijo = 2;
      const nombresEnZip = new Set<string>();
      while (nombresEnZip.has(nombreZip)) { nombreZip = `${String(i + 1).padStart(3, '0')}_(${sufijo})_${baseName}`; sufijo++; }
      nombresEnZip.add(nombreZip);
      try {
        if (this.storage.existeArchivo(e.rutaObjeto)) {
          const stream = this.storage.obtenerStream(e.rutaObjeto);
          zip.append(stream, { name: nombreZip, date: e.fechaSubida || new Date() });
          totalBytes += Number(e.tamanoBytes || 0);
        } else {
          zip.append(`NO SE PUDO DESCARGAR ESTA EVIDENCIA (${nombreZip}). Error: Archivo no encontrado en disco local\n`, { name: nombreZip + '__FALLO.txt' });
        }
      } catch (err: any) {
        zip.append(`NO SE PUDO DESCARGAR ESTA EVIDENCIA (${nombreZip}). Error: ${String(err?.message || err).slice(0, 500)}\n`, { name: nombreZip + '__FALLO.txt' });
      }
    }
    if (evs.length === 0) {
      zip.append(`Solicitud: ${sol.consecutivo || sol.idSolicitud}\nNo registra evidencias adjuntas.\n`, { name: 'LEAME.txt' });
    }
    zip.finalize().catch(() => { try { output.end(); } catch { /* ignore */ } });
    const consecutivo = sol.consecutivo || sol.idSolicitud.slice(0, 10);
    const filename = `Evidencias_${consecutivo.replace(/[^A-Za-z0-9_-]/g, '_')}.zip`;
    return { stream: output, filename, totalBytes };
  }

  // ===========================================================================
  // FASE 4 · REQUERIMIENTO #10: Ingesta y Consulta Histórica (Planner / GLPI)
  // Segregado completamente de la tabla viva solicitud_mantenimiento
  // ===========================================================================

  async importarHistoricoExcel(
    buffer: Buffer,
    originalname: string,
    user: AuthUser | null | undefined,
  ): Promise<{
    totalFilas: number;
    insertados: number;
    actualizados: number;
    omitidos: number;
    tiempoMs: number;
    archivo: string;
  }> {
    const inicioMs = Date.now();
    const ExcelJSMod: any = await import('exceljs');
    const ExcelJS = ExcelJSMod.Workbook ? ExcelJSMod : (ExcelJSMod.default?.Workbook ? ExcelJSMod.default : (ExcelJSMod.default ?? ExcelJSMod));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    const sheet = workbook.getWorksheet('Datos consolidados') || workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw new BadRequestException('El archivo Excel no contiene filas de datos para importar.');
    }

    const parseExcelDate = (val: any): Date | null => {
      if (!val) return null;
      if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
      if (typeof val === 'number') {
        const utcDays = Math.floor(val - 25569);
        const utcValue = utcDays * 86400;
        const dateInfo = new Date(utcValue * 1000);
        const fractionalDay = val - Math.floor(val) + 0.0000001;
        let totalSeconds = Math.floor(86400 * fractionalDay);
        const seconds = totalSeconds % 60;
        totalSeconds -= seconds;
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor(totalSeconds / 60) % 60;
        return new Date(dateInfo.getFullYear(), dateInfo.getMonth(), dateInfo.getDate(), hours, minutes, seconds);
      }
      if (typeof val === 'string') {
        const s = val.trim();
        if (!s) return null;
        const d = new Date(s);
        return isNaN(d.getTime()) ? null : d;
      }
      return null;
    };

    const getCleanCell = (cell: any): string => {
      if (!cell) return '';
      if (cell.text !== undefined && cell.text !== null) return String(cell.text).trim();
      if (cell.value !== undefined && cell.value !== null) {
        if (typeof cell.value === 'object' && cell.value.result !== undefined) {
          return String(cell.value.result).trim();
        }
        return String(cell.value).trim();
      }
      return '';
    };

    const fnLower = (originalname || '').toLowerCase();
    let origenDetectado = 'MICROSOFT_PLANNER';
    if (
      fnLower.includes('glpi') ||
      fnLower.includes('ticket') ||
      fnLower.includes('incidencia') ||
      fnLower.includes('mesa_ayuda')
    ) {
      origenDetectado = 'GLPI';
    }

    // Detectar dinámicamente columnas de encabezado
    const colIndexes: Record<string, number> = {};
    const headerRow = sheet.getRow(1);
    headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const headerRaw = getCleanCell(cell);
      const headerNorm = headerRaw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (
        headerNorm.includes('glpi') ||
        headerNorm.includes('urgencia') ||
        headerNorm.includes('impacto') ||
        headerNorm === 'id de la incidencia' ||
        headerNorm === 'id incidencia' ||
        headerNorm.includes('tecnico encargado')
      ) {
        origenDetectado = 'GLPI';
      }

      const isIdCol =
        headerNorm === 'id' ||
        headerNorm === 'id.' ||
        headerNorm === 'id de la tarea' ||
        headerNorm === 'id tarea' ||
        headerNorm === 'task id' ||
        headerNorm === 'taskid' ||
        headerNorm === 'identificador' ||
        headerNorm === 'identificador de la tarea' ||
        headerNorm === 'id caso' ||
        headerNorm === 'id ticket' ||
        headerNorm === 'ticket id' ||
        headerNorm === 'id de la incidencia' ||
        headerNorm === 'id incidencia' ||
        headerNorm === 'numero' ||
        headerNorm === 'no' ||
        headerNorm.startsWith('id ') ||
        headerNorm.endsWith(' id') ||
        (headerNorm.includes('id') && (headerNorm.includes('tarea') || headerNorm.includes('task') || headerNorm.includes('ticket') || headerNorm.includes('incidencia') || headerNorm.includes('caso')));

      if (isIdCol && !colIndexes['idTarea']) {
        colIndexes['idTarea'] = colNumber;
      } else if (headerNorm.includes('nombre de la tarea') || headerNorm === 'tarea' || headerNorm === 'titulo' || headerNorm === 'asunto' || headerNorm.includes('titulo de la tarea') || headerNorm.includes('descripcion de la tarea')) {
        if (!colIndexes['titulo']) colIndexes['titulo'] = colNumber;
      } else if (headerNorm.includes('semana normalizada')) {
        colIndexes['semanaNormalizada'] = colNumber;
      } else if (headerNorm.includes('deposito') || headerNorm.includes('semana') || headerNorm.includes('bucket') || headerNorm.includes('grupo')) {
        if (!colIndexes['deposito']) colIndexes['deposito'] = colNumber;
      } else if (headerNorm.includes('estado') || headerNorm.includes('progreso') || headerNorm.includes('estatus')) {
        if (!colIndexes['estado']) colIndexes['estado'] = colNumber;
      } else if (headerNorm.includes('asignado a') || headerNorm.includes('responsable') || headerNorm.includes('tecnico encargado') || headerNorm.includes('tecnico')) {
        if (!colIndexes['asignado']) colIndexes['asignado'] = colNumber;
      } else if (headerNorm.includes('creado por') || headerNorm.includes('solicitante') || headerNorm.includes('autor')) {
        if (!colIndexes['creadoPor']) colIndexes['creadoPor'] = colNumber;
      } else if (headerNorm.includes('completado por') || headerNorm.includes('resuelto por') || headerNorm.includes('cerrado por')) {
        if (!colIndexes['completadoPor']) colIndexes['completadoPor'] = colNumber;
      } else if (headerNorm.includes('fecha de creacion') || headerNorm.includes('fecha de apertura') || headerNorm.includes('fecha creacion') || headerNorm.includes('fecha apertura')) {
        colIndexes['fechaCreacion'] = colNumber;
      } else if (headerNorm.includes('fecha de vencimiento') || headerNorm.includes('fecha limite')) {
        colIndexes['fechaVencimiento'] = colNumber;
      } else if (headerNorm.includes('fecha de inicio') || headerNorm.includes('fecha inicio')) {
        colIndexes['fechaInicio'] = colNumber;
      } else if (headerNorm.includes('fecha de finalizacion') || headerNorm.includes('fecha de resolucion') || headerNorm.includes('completada en') || headerNorm.includes('fecha cierre') || headerNorm.includes('fecha finalizacion')) {
        colIndexes['fechaFinalizacion'] = colNumber;
      } else if (headerNorm.includes('cantidad de asignados')) {
        colIndexes['cantidadAsignados'] = colNumber;
      }
    });

    if (!colIndexes['titulo']) colIndexes['titulo'] = 1;

    const filasAIngresar: any[] = [];
    const totalRows = sheet.rowCount;

    for (let r = 2; r <= totalRows; r++) {
      const row = sheet.getRow(r);
      const titulo = getCleanCell(row.getCell(colIndexes['titulo'] || 1));
      if (!titulo) continue;

      const deposito = colIndexes['deposito'] ? getCleanCell(row.getCell(colIndexes['deposito'])) : '';
      const semanaNorm = colIndexes['semanaNormalizada'] ? getCleanCell(row.getCell(colIndexes['semanaNormalizada'])) : (deposito || '');
      const estadoOrig = colIndexes['estado'] ? getCleanCell(row.getCell(colIndexes['estado'])) : 'Completado';
      const asignado = colIndexes['asignado'] ? getCleanCell(row.getCell(colIndexes['asignado'])) : '';
      const creadoPor = colIndexes['creadoPor'] ? getCleanCell(row.getCell(colIndexes['creadoPor'])) : '';
      const completadoPor = colIndexes['completadoPor'] ? getCleanCell(row.getCell(colIndexes['completadoPor'])) : '';

      const fCreacion = colIndexes['fechaCreacion'] ? parseExcelDate(row.getCell(colIndexes['fechaCreacion']).value) : null;
      const fInicio = colIndexes['fechaInicio'] ? parseExcelDate(row.getCell(colIndexes['fechaInicio']).value) : null;
      const fVenc = colIndexes['fechaVencimiento'] ? parseExcelDate(row.getCell(colIndexes['fechaVencimiento']).value) : null;
      const fFin = colIndexes['fechaFinalizacion'] ? parseExcelDate(row.getCell(colIndexes['fechaFinalizacion']).value) : null;

      let cantAsignados = 0;
      if (colIndexes['cantidadAsignados']) {
        const val = row.getCell(colIndexes['cantidadAsignados']).value;
        cantAsignados = typeof val === 'object' && (val as any)?.result ? Number((val as any).result) : Number(val || 0);
      }
      if (!cantAsignados && asignado) {
        cantAsignados = asignado.split(';').filter((s) => s.trim().length > 0).length;
      }

      let idTareaExterna = colIndexes['idTarea'] ? getCleanCell(row.getCell(colIndexes['idTarea'])) : '';
      if (!idTareaExterna) {
        const baseNameClean = (originalname || 'EXCEL')
          .replace(/\.[^/.]+$/, '')
          .replace(/[^a-zA-Z0-9]/g, '_')
          .toUpperCase()
          .slice(0, 30);
        idTareaExterna = `${origenDetectado}_${baseNameClean}_ROW_${String(r).padStart(5, '0')}`;
      }

      let estadoHomologado = 'COMPLETADO';
      const estLower = estadoOrig.toLowerCase();
      if (estLower.includes('en curso') || estLower.includes('progreso') || estLower.includes('ejecucion')) {
        estadoHomologado = 'EN_PROCESO';
      } else if (estLower.includes('no iniciada') || estLower.includes('pendiente')) {
        estadoHomologado = 'PENDIENTE';
      }

      filasAIngresar.push({
        origenSistema: origenDetectado,
        idTareaExterna,
        tituloTarea: titulo,
        depositoSemana: deposito || semanaNorm,
        semanaNormalizada: semanaNorm || deposito,
        estadoOriginal: estadoOrig,
        estadoHomologado,
        prioridadOriginal: 'Media',
        fechaCreacion: fCreacion,
        fechaInicio: fInicio,
        fechaVencimiento: fVenc,
        fechaFinalizacion: fFin,
        creadoPorTexto: creadoPor,
        completadoPorTexto: completadoPor,
        asignadoATexto: asignado,
        cantidadAsignados: cantAsignados,
        nombreArchivoOrigen: originalname,
        numeroFilaOrigen: r,
        cargadoPorUsuarioId: user?.userId || null,
        cargadoPorNombre: user?.name || user?.email || 'Administrador',
        metadata: {
          hoja: sheet.name,
          importadoEn: new Date().toISOString(),
        },
      });
    }

    const batchSize = 200;
    let insertados = 0;

    for (let i = 0; i < filasAIngresar.length; i += batchSize) {
      const chunk = filasAIngresar.slice(i, i + batchSize);
      await this.dataSource
        .createQueryBuilder()
        .insert()
        .into(MantenimientoHistorico)
        .values(chunk)
        .orUpdate(
          [
            'titulo_tarea',
            'deposito_semana',
            'semana_normalizada',
            'estado_original',
            'estado_homologado',
            'fecha_creacion',
            'fecha_inicio',
            'fecha_vencimiento',
            'fecha_finalizacion',
            'creado_por_texto',
            'completado_por_texto',
            'asignado_a_texto',
            'cantidad_asignados',
            'nombre_archivo_origen',
            'numero_fila_origen',
            'cargado_por_usuario_id',
            'cargado_por_nombre',
            'metadata',
          ],
          ['origen_sistema', 'id_tarea_externa'],
        )
        .execute();
      insertados += chunk.length;
    }

    return {
      totalFilas: filasAIngresar.length,
      insertados,
      actualizados: 0,
      omitidos: Math.max(0, totalRows - 1 - filasAIngresar.length),
      tiempoMs: Date.now() - inicioMs,
      archivo: originalname,
    };
  }

  async importarHistoricoDesdeServidor(user: AuthUser | null | undefined) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const candidatePaths = [
      process.env.HISTORICO_PLANTILLA_PATH,
      path.join(process.cwd(), 'assets', 'Mantenimientos_Infraestructura_2026.xlsx'),
      path.join(process.cwd(), 'dist', 'assets', 'Mantenimientos_Infraestructura_2026.xlsx'),
      path.join(process.cwd(), 'templates', 'Mantenimientos_Infraestructura_2026.xlsx'),
      path.join(__dirname, '..', '..', 'assets', 'Mantenimientos_Infraestructura_2026.xlsx'),
      path.join(__dirname, 'assets', 'Mantenimientos_Infraestructura_2026.xlsx'),
      '/app/assets/Mantenimientos_Infraestructura_2026.xlsx',
      'c:/Users/Alexander/Desktop/Dev/ESAP/Mantenimientos_Infraestructura_2026.xlsx',
    ].filter(Boolean) as string[];

    let targetPath = '';
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        targetPath = p;
        break;
      }
    }
    if (!targetPath) {
      throw new NotFoundException(
        'No se encontró el archivo de referencia institucional Mantenimientos_Infraestructura_2026.xlsx en el servidor. Puede cargarlo manualmente con el botón "Seleccionar archivo Excel".',
      );
    }
    const buffer = fs.readFileSync(targetPath);
    return this.importarHistoricoExcel(buffer, 'Mantenimientos_Infraestructura_2026.xlsx', user);
  }

  async listarHistorico(
    filtros: {
      page?: number;
      limit?: number;
      search?: string;
      semana?: string;
      estado?: string;
      tecnico?: string;
      solicitante?: string;
      fechaDesde?: string;
      fechaHasta?: string;
      origen?: string;
    },
    user?: AuthUser | null,
  ) {
    const page = Math.max(1, Number(filtros.page || 1));
    const limit = Math.min(100, Math.max(1, Number(filtros.limit || 20)));
    const skip = (page - 1) * limit;

    const qb = this.getHistoricoRepo().createQueryBuilder('h');

    if (filtros.search && filtros.search.trim().length > 0) {
      const s = `%${filtros.search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(h.tituloTarea) ILIKE :s OR LOWER(h.asignadoATexto) ILIKE :s OR LOWER(h.creadoPorTexto) ILIKE :s OR LOWER(h.completadoPorTexto) ILIKE :s OR LOWER(h.depositoSemana) ILIKE :s OR LOWER(h.idTareaExterna) ILIKE :s)',
        { s },
      );
    }

    if (filtros.origen && filtros.origen !== 'TODOS') {
      qb.andWhere('h.origenSistema = :orig', { orig: filtros.origen });
    }

    if (filtros.semana && filtros.semana !== 'TODAS') {
      qb.andWhere('(h.semanaNormalizada = :sem OR h.depositoSemana = :sem)', { sem: filtros.semana });
    }

    if (filtros.estado && filtros.estado !== 'TODOS') {
      qb.andWhere('(h.estadoHomologado = :est OR h.estadoOriginal = :est)', { est: filtros.estado });
    }

    if (filtros.tecnico && filtros.tecnico !== 'TODOS') {
      const t = `%${filtros.tecnico.trim().toLowerCase()}%`;
      qb.andWhere('LOWER(h.asignadoATexto) ILIKE :t', { t });
    }

    if (filtros.solicitante && filtros.solicitante !== 'TODOS') {
      const sol = `%${filtros.solicitante.trim().toLowerCase()}%`;
      qb.andWhere('LOWER(h.creadoPorTexto) ILIKE :sol', { sol });
    }

    if (filtros.fechaDesde) {
      qb.andWhere('(h.fechaCreacion >= :fDesde OR h.fechaFinalizacion >= :fDesde)', {
        fDesde: new Date(filtros.fechaDesde),
      });
    }

    if (filtros.fechaHasta) {
      const fH = new Date(filtros.fechaHasta);
      fH.setHours(23, 59, 59, 999);
      qb.andWhere('(h.fechaCreacion <= :fHasta OR h.fechaFinalizacion <= :fHasta)', {
        fHasta: fH,
      });
    }

    qb.orderBy('h.numeroFilaOrigen', 'ASC');
    qb.addOrderBy('h.fechaCreacion', 'DESC', 'NULLS LAST');

    const [data, total] = await qb.skip(skip).take(limit).getManyAndCount();

    const semanasRaw = await this.dataSource.query(`
      SELECT DISTINCT COALESCE(semana_normalizada, deposito_semana) as semana, COUNT(*)::int as cantidad
      FROM "infrastructure-management".mantenimiento_historico_externo
      WHERE COALESCE(semana_normalizada, deposito_semana) IS NOT NULL
      GROUP BY COALESCE(semana_normalizada, deposito_semana)
      ORDER BY semana ASC
    `);

    const tecnicosRaw = await this.dataSource.query(`
      SELECT DISTINCT TRIM(item) as tecnico, COUNT(*)::int as cantidad
      FROM "infrastructure-management".mantenimiento_historico_externo,
      LATERAL unnest(string_to_array(asignado_a_texto, ';')) as item
      WHERE asignado_a_texto IS NOT NULL AND TRIM(item) <> ''
      GROUP BY TRIM(item)
      ORDER BY cantidad DESC, tecnico ASC
    `);

    const solicitantesRaw = await this.dataSource.query(`
      SELECT DISTINCT creado_por_texto as solicitante, COUNT(*)::int as cantidad
      FROM "infrastructure-management".mantenimiento_historico_externo
      WHERE creado_por_texto IS NOT NULL AND TRIM(creado_por_texto) <> ''
      GROUP BY creado_por_texto
      ORDER BY cantidad DESC, solicitante ASC
    `);

    const origenesRaw = await this.dataSource.query(`
      SELECT DISTINCT origen_sistema as origen, COUNT(*)::int as cantidad
      FROM "infrastructure-management".mantenimiento_historico_externo
      WHERE origen_sistema IS NOT NULL
      GROUP BY origen_sistema
      ORDER BY origen ASC
    `);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      semanasDisponibles: semanasRaw,
      tecnicosDisponibles: tecnicosRaw,
      solicitantesDisponibles: solicitantesRaw,
      origenesDisponibles: origenesRaw,
    };
  }

  async obtenerEstadisticasHistorico(user?: AuthUser | null) {
    const total = await this.getHistoricoRepo().count();
    const completados = await this.getHistoricoRepo().count({ where: { estadoHomologado: 'COMPLETADO' } });

    const semanasResult = await this.dataSource.query(`
      SELECT COUNT(DISTINCT COALESCE(semana_normalizada, deposito_semana))::int as "totalSemanas"
      FROM "infrastructure-management".mantenimiento_historico_externo
    `);

    const tecnicosResult = await this.dataSource.query(`
      SELECT COUNT(DISTINCT TRIM(item))::int as "totalTecnicos"
      FROM "infrastructure-management".mantenimiento_historico_externo,
      LATERAL unnest(string_to_array(asignado_a_texto, ';')) as item
      WHERE asignado_a_texto IS NOT NULL AND TRIM(item) <> ''
    `);

    const fechasResult = await this.dataSource.query(`
      SELECT MIN(fecha_creacion) as "fechaMin", MAX(fecha_finalizacion) as "fechaMax"
      FROM "infrastructure-management".mantenimiento_historico_externo
    `);

    return {
      totalRegistros: total,
      totalCompletados: completados,
      totalSemanas: parseInt(semanasResult[0]?.totalSemanas || '0', 10),
      totalTecnicos: parseInt(tecnicosResult[0]?.totalTecnicos || '0', 10),
      rangoFechas: {
        desde: fechasResult[0]?.fechaMin || null,
        hasta: fechasResult[0]?.fechaMax || null,
      },
      tasaCumplimiento: total > 0 ? Math.round((completados / total) * 100) : 0,
    };
  }

  async exportarHistoricoExcel(
    filtros: any,
    user: AuthUser | null | undefined,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const ExcelJSMod: any = await import('exceljs');
    const ExcelJS = ExcelJSMod.Workbook ? ExcelJSMod : (ExcelJSMod.default?.Workbook ? ExcelJSMod.default : (ExcelJSMod.default ?? ExcelJSMod));
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet('Histórico Planner 2026');

    ws.columns = [
      { header: 'Fila', key: 'fila', width: 8 },
      { header: 'Origen', key: 'origen', width: 18 },
      { header: 'Id. Tarea', key: 'idTarea', width: 25 },
      { header: 'Nombre de la tarea', key: 'titulo', width: 45 },
      { header: 'Depósito / Semana', key: 'deposito', width: 28 },
      { header: 'Estado', key: 'estado', width: 15 },
      { header: 'Asignado a', key: 'asignado', width: 38 },
      { header: 'Cant.', key: 'cant', width: 8 },
      { header: 'Creado por', key: 'creadoPor', width: 28 },
      { header: 'Fecha de creación', key: 'fCreacion', width: 18 },
      { header: 'Fecha de inicio', key: 'fInicio', width: 18 },
      { header: 'Fecha de vencimiento', key: 'fVenc', width: 18 },
      { header: 'Fecha de finalización', key: 'fFin', width: 18 },
      { header: 'Completado por', key: 'completadoPor', width: 28 },
    ];

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0284C7' } };

    const qb = this.getHistoricoRepo().createQueryBuilder('h');

    if (filtros?.search && String(filtros.search).trim().length > 0) {
      const s = `%${String(filtros.search).trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(h.tituloTarea) ILIKE :s OR LOWER(h.asignadoATexto) ILIKE :s OR LOWER(h.creadoPorTexto) ILIKE :s OR LOWER(h.completadoPorTexto) ILIKE :s OR LOWER(h.depositoSemana) ILIKE :s OR LOWER(h.idTareaExterna) ILIKE :s)',
        { s },
      );
    }
    if (filtros?.origen && filtros.origen !== 'TODOS') {
      qb.andWhere('h.origenSistema = :orig', { orig: filtros.origen });
    }
    if (filtros?.semana && filtros.semana !== 'TODAS') {
      qb.andWhere('(h.semanaNormalizada = :sem OR h.depositoSemana = :sem)', { sem: filtros.semana });
    }
    if (filtros?.estado && filtros.estado !== 'TODOS') {
      qb.andWhere('(h.estadoHomologado = :est OR h.estadoOriginal = :est)', { est: filtros.estado });
    }
    if (filtros?.tecnico && filtros.tecnico !== 'TODOS') {
      const t = `%${String(filtros.tecnico).trim().toLowerCase()}%`;
      qb.andWhere('LOWER(h.asignadoATexto) ILIKE :t', { t });
    }
    if (filtros?.solicitante && filtros.solicitante !== 'TODOS') {
      const sol = `%${String(filtros.solicitante).trim().toLowerCase()}%`;
      qb.andWhere('LOWER(h.creadoPorTexto) ILIKE :sol', { sol });
    }
    if (filtros?.fechaDesde) {
      qb.andWhere('(h.fechaCreacion >= :fDesde OR h.fechaFinalizacion >= :fDesde)', {
        fDesde: new Date(filtros.fechaDesde),
      });
    }
    if (filtros?.fechaHasta) {
      const fH = new Date(filtros.fechaHasta);
      fH.setHours(23, 59, 59, 999);
      qb.andWhere('(h.fechaCreacion <= :fHasta OR h.fechaFinalizacion <= :fHasta)', {
        fHasta: fH,
      });
    }

    qb.orderBy('h.numeroFilaOrigen', 'ASC');
    qb.addOrderBy('h.fechaCreacion', 'DESC', 'NULLS LAST');

    const items = await qb.getMany();

    for (const it of items) {
      ws.addRow({
        fila: it.numeroFilaOrigen || '',
        origen: it.origenSistema === 'GLPI' ? 'GLPI' : 'Microsoft Planner',
        idTarea: it.idTareaExterna,
        titulo: it.tituloTarea,
        deposito: it.semanaNormalizada || it.depositoSemana,
        estado: it.estadoHomologado,
        asignado: it.asignadoATexto,
        cant: it.cantidadAsignados || 0,
        creadoPor: it.creadoPorTexto,
        fCreacion: it.fechaCreacion ? it.fechaCreacion.toISOString().slice(0, 10) : '',
        fInicio: it.fechaInicio ? it.fechaInicio.toISOString().slice(0, 10) : '',
        fVenc: it.fechaVencimiento ? it.fechaVencimiento.toISOString().slice(0, 10) : '',
        fFin: it.fechaFinalizacion ? it.fechaFinalizacion.toISOString().slice(0, 10) : '',
        completadoPor: it.completadoPorTexto,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(buffer),
      filename: `Historico_Mantenimientos_Planner_2026_${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }

  async vaciarHistorico(user?: AuthUser | null): Promise<{ eliminados: number }> {
    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) {
      throw new ForbiddenException(
        vrUser.errorMsg || 'Solo un rol administrador o coordinador de mantenimiento puede vaciar el repositorio histórico.',
      );
    }
    const count = await this.getHistoricoRepo().count();
    await this.dataSource.query(`TRUNCATE TABLE "infrastructure-management".mantenimiento_historico_externo RESTART IDENTITY CASCADE;`);
    return { eliminados: count };
  }


  async vincularTramiteContractual(
    idSolicitud: string,
    body: {
      procesoContractual?: string;
      radicadoOrfeo?: string;
      presupuestoEstimadoCop?: number;
      observaciones?: string;
      anexoNombre?: string;
      anexoUrl?: string;
    },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    const vrUser = await this.validarRolesAsignador(user);
    if (!vrUser.permitido) throw new ForbiddenException(vrUser.errorMsg);
    const solicitud = await this.findById(idSolicitud);
    const vr = await this.validarRolesAsignador(user, solicitud);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);

    const proceso = String(body.procesoContractual || '').trim() || 'Gestión / Avance Contractual';

    const radicado = body.radicadoOrfeo ? String(body.radicadoOrfeo).trim() : null;
    const presupuesto = body.presupuestoEstimadoCop != null ? Number(body.presupuestoEstimadoCop) : null;
    const obs = body.observaciones ? String(body.observaciones).trim() : null;
    const anexoNombre = (body as any)?.anexoNombre ? String((body as any).anexoNombre).trim() : null;
    const anexoUrl = (body as any)?.anexoUrl ? String((body as any).anexoUrl).trim() : null;

    if (presupuesto != null && !isNaN(presupuesto) && presupuesto > 0) {
      solicitud.costoEstimado = presupuesto;
    }

    const payloadAudit = {
      procesoContractual: proceso,
      radicadoOrfeo: radicado,
      presupuestoEstimadoCop: presupuesto,
      observaciones: obs,
      anexoNombre,
      anexoUrl,
      registradoPor: (user as any)?.email ?? 'Coordinación GIM',
      fechaRegistro: new Date().toISOString(),
    };

    this.pushAsignacion(solicitud, {
      accion: 'VINCULACION_TRAMITE_CONTRACTUAL' as any,
      motivo: `Registro contractual: ${proceso}${radicado ? ` · Radicado: ${radicado}` : ''}`,
      observaciones: JSON.stringify(payloadAudit),
      clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
      requiereContratacion: true,
      user: user as AuthUser,
    });

    const saved = await this.mantenimientoRepo.save(solicitud);

    await this.notificarAlSolicitante(saved, {
      tipo: 'SOLICITUD_TRAMITE_CONTRACTUAL',
      titulo: `Trámite Contractual #${saved.consecutivo}`,
      mensaje: `Tu solicitud #${saved.consecutivo} de Mantenimiento Mayor ha sido trasladada a proceso contractual (${proceso}).`,
      icono: 'FileText',
      color: '#7e22ce',
      prioridad: 'Media',
      textoAccion: 'Ver solicitud',
      emailSubject: `[UMI] Solicitud #${saved.consecutivo} en Trámite Contractual (${proceso})`,
      emailHtml: `<div style="font-family:Segoe UI,sans-serif;max-width:600px">
<h3>Trámite Contractual Iniciado</h3>
<p>La solicitud <strong>#${saved.consecutivo}</strong> ha sido radicada formalmente ante el área de Contratación / Compras de la ESAP.</p>
<p><strong>Proceso:</strong> ${proceso}</p>
${radicado ? `<p><strong>Radicado Orfeo:</strong> ${radicado}</p>` : ''}
${presupuesto ? `<p><strong>Presupuesto Oficial Estimado:</strong> $${presupuesto.toLocaleString('es-CO')} COP</p>` : ''}
${obs ? `<p><strong>Observaciones:</strong> ${obs}</p>` : ''}
</div>`,
    });

    const [enriquecida] = await this.enriquecerSolicitudesConTerritoriales([saved]);
    return enriquecida || saved;
  }

  async marcarRequiereContratacion(
    idSolicitud: string,
    body: {
      motivo: string;
      insumosRequeridos?: string;
    },
    user: AuthUser | null | undefined,
  ): Promise<SolicitudMantenimiento> {
    if (!user) throw new ForbiddenException('Usuario no autenticado.');

    const solicitud = await this.findById(idSolicitud);
    const motivo = String(body?.motivo || '').trim();
    if (!motivo || motivo.length < 5) {
      throw new BadRequestException('El motivo o justificación técnica debe contener al menos 5 caracteres.');
    }

    solicitud.requiereContratacion = true;
    solicitud.requiereVoBo = true;

    const insumos = body?.insumosRequeridos ? String(body.insumosRequeridos).trim() : null;
    const auditoria = {
      marcadoPor: (user as any)?.email ?? 'Técnico Operativo',
      motivo,
      insumosRequeridos: insumos,
      fecha: new Date().toISOString(),
    };

    this.pushAsignacion(solicitud, {
      accion: 'VALORACION_TECNICA' as any,
      motivo: `Técnico marcó la solicitud como REQUIERE CONTRATACIÓN / COMPRA EXTERNA. Motivo: ${motivo}${insumos ? ` · Insumos: ${insumos}` : ''}`,
      observaciones: JSON.stringify(auditoria),
      clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
      requiereContratacion: true,
      user: user as AuthUser,
    });

    const saved = await this.mantenimientoRepo.save(solicitud);

    await this.notificarEncargadosUMI(saved, {
      tipo: 'UMI_VALORACION_REQUIERE_CONTRATACION',
      titulo: `Atención requiere Contratación: Solicitud #${saved.consecutivo}`,
      mensaje: `El técnico identificó que la atención de la solicitud #${saved.consecutivo} depende de un proceso de contratación o compra externa.`,
      icono: 'ShoppingCart',
      color: '#7e22ce',
      prioridad: 'Alta',
      textoAccion: 'Revisar requerimiento',
      emailSubject: `[UMI - ESAP] Solicitud #${saved.consecutivo} requiere Contratación / Compra Externa`,
      emailHtml: `<div style="font-family:Segoe UI,sans-serif;max-width:700px">
<h3>Identificación de Necesidad de Contratación / Compra (EFDS-2354)</h3>
<p>El técnico ha registrado que la solicitud <strong>#${saved.consecutivo}</strong> requiere contratación de servicio o adquisición de insumos.</p>
<p><strong>Motivo / Diagnóstico:</strong> ${motivo}</p>
${insumos ? `<p><strong>Insumos / Servicios requeridos:</strong> ${insumos}</p>` : ''}
<p><a href="${this.solicitudAccionUrl(saved)}" style="display:inline-block;padding:6px 14px;background:#7e22ce;color:#fff;border-radius:6px;text-decoration:none">Ver Solicitud en Plataforma</a></p>
</div>`,
    });

    const [enriquecida] = await this.enriquecerSolicitudesConTerritoriales([saved]);
    return enriquecida || saved;
  }

  // =========================================================================
  // RF-INF-014: Alarmas y Notificaciones Multicanal (Umbral 70% ANS y Emergencias)
  // =========================================================================

  async evaluarAlertas70ANS(): Promise<{
    evaluadas: number;
    alertasEmitidas: number;
    ids: string[];
    umbralPorcentaje: number;
    pausada?: boolean;
  }> {
    const alertasCfg = await this.getAlertasAnsConfig();
    const umbral = alertasCfg.porcentajePrealertaSla;

    if (!alertasCfg.alertaPrealertaActiva) {
      return {
        evaluadas: 0,
        alertasEmitidas: 0,
        ids: [],
        umbralPorcentaje: umbral,
        pausada: true,
      };
    }

    const ahora = new Date();
    const estadosCerrados = [
      'COMPLETADA',
      'RESUELTO',
      'CERRADA',
      'CERRADA_SIN_RESPUESTA',
      'CERRADA_POR_USUARIO',
      'CERRADA_SIN_ATENCION',
      'ANULADA',
      'CANCELADA',
    ];

    const solicitudes = await this.mantenimientoRepo.createQueryBuilder('solicitud')
      .leftJoinAndSelect('solicitud.sede', 'sede')
      .where('solicitud.estado NOT IN (:...estadosCerrados)', { estadosCerrados })
      .andWhere('solicitud.alerta70Emitida = false')
      .andWhere('solicitud.fechaLimiteAtencion IS NOT NULL')
      .andWhere('solicitud.fechaLimiteAtencion > :ahora', { ahora })
      .getMany();

    const idsEmitidos: string[] = [];
    let alertasEmitidas = 0;

    for (const sol of solicitudes) {
      const fechaInicio = sol.fechaRadicacion;
      const fechaLimite = sol.fechaLimiteAtencion;
      if (!fechaInicio || !fechaLimite) continue;

      const inicioMs = new Date(fechaInicio).getTime();
      const limiteMs = new Date(fechaLimite).getTime();
      const ahoraMs = ahora.getTime();

      const totalSlaMs = limiteMs - inicioMs;
      if (totalSlaMs <= 0) continue;

      const transcurridoMs = ahoraMs - inicioMs;
      const porcentaje = Math.round((transcurridoMs / totalSlaMs) * 100);

      // Si ha consumido >= umbral configurado del tiempo total del SLA y aún no ha vencido (< 100%)
      if (porcentaje >= umbral && ahoraMs < limiteMs) {
        sol.alerta70Emitida = true;
        sol.fechaAlerta70 = ahora;

        this.pushAsignacion(sol, {
          accion: 'ALERTA_PREVENTIVA_70_ANS' as any,
          motivo: `Se alcanzó el ${porcentaje}% del tiempo límite de atención SLA establecido (umbral parametrizado: ${umbral}%).`,
          observaciones: `Alerta automática preventiva de vencimiento próximo de SLA (RF-INF-014). Porcentaje consumido: ${porcentaje}% (umbral: ${umbral}%). Fecha límite: ${new Date(fechaLimite).toISOString()}`,
          clasificacionMantenimiento: sol.clasificacionMantenimiento,
          requiereContratacion: sol.requiereContratacion,
          user: { userId: '00000000-0000-0000-0000-000000000000', email: 'sistema@esap.edu.co', roles: ['SISTEMA'] } as any,
        });

        await this.mantenimientoRepo.save(sol);
        idsEmitidos.push(sol.idSolicitud);
        alertasEmitidas++;

        try {
          await this.notificarAlerta70ANS(sol, porcentaje, umbral);
        } catch (notifErr: any) {
          this.notifLogger.warn(`[AlertaANS] Error al emitir notificación para #${sol.consecutivo}: ${notifErr?.message || notifErr}`);
        }
      }
    }

    return {
      evaluadas: solicitudes.length,
      alertasEmitidas,
      ids: idsEmitidos,
      umbralPorcentaje: umbral,
    };
  }

  private async notificarAlerta70ANS(
    solicitud: SolicitudMantenimiento,
    porcentaje: number,
    umbral: number = 70,
  ): Promise<void> {
    const url = this.solicitudAccionUrl(solicitud);
    const rad = solicitud.consecutivo || solicitud.idSolicitud.slice(0, 8);
    const sedeUbicacion = `${solicitud.sede?.nombre || solicitud.ubicacionAdicionalTexto || 'N/A'}${solicitud.ubicacionDetalle ? ` - ${solicitud.ubicacionDetalle}` : ''}`;

    await this.notificarEncargadosUMI(solicitud, {
      tipo: 'UMI_ALERTA_70_ANS',
      titulo: `Alerta Preventiva ${umbral}% ANS - Solicitud #${rad}`,
      mensaje: `La solicitud #${rad} ha consumido el ${porcentaje}% de su ventana de atención ANS (${solicitud.prioridad}, umbral ${umbral}%). Requiere seguimiento para evitar vencimiento.`,
      icono: 'Clock',
      color: '#d97706',
      prioridad: 'Alta',
      textoAccion: 'Revisar Solicitud',
      emailSubject: `[ALERTA ${umbral}% ANS] Solicitud #${rad} próxima a vencer SLA (${porcentaje}%)`,
      emailHtml: buildEmailTemplateAvisoESAP({
        titulo: `Alerta Preventiva de Tiempo de Atención (${umbral}% ANS) - #${rad}`,
        etiqueta: 'Alerta ANS',
        mensajeHtml: `<p style="margin:0;">La solicitud de mantenimiento <strong>#${rad}</strong> ha consumido el <strong>${porcentaje}%</strong> del tiempo acordado en su ANS (umbral parametrizado: ${umbral}%). Requiere seguimiento para evitar vencimiento.</p>`,
        detalles: [
          { label: 'Sede / Ubicación', value: sedeUbicacion },
          { label: 'Prioridad', value: solicitud.prioridad },
          { label: 'Estado actual', value: solicitud.estado },
          { label: 'Técnico asignado', value: solicitud.responsableAsignado || 'No asignado' },
          { label: 'Descripción', value: solicitud.descripcion },
        ],
        urlAcceso: url,
        textoBoton: 'Revisar Solicitud',
      }),
    });

    if (solicitud.idTecnicoAsignado) {
      await this.notificarTecnicoAsignado(solicitud, {
        tipo: 'UMI_ALERTA_70_ANS_TECNICO',
        titulo: `Atención: Solicitud #${rad} al ${umbral}% de ANS`,
        mensaje: `Has consumido el ${porcentaje}% del tiempo límite para atender la solicitud #${rad} (umbral configurado: ${umbral}%). Por favor agiliza la intervención o el cierre técnico.`,
        icono: 'Clock',
        color: '#d97706',
        prioridad: 'Alta',
        textoAccion: 'Gestionar Solicitud',
        emailSubject: `[UMI] Solicitud #${rad} ha consumido el ${porcentaje}% del ANS`,
        emailHtml: buildEmailTemplateAvisoESAP({
          titulo: `Alerta Preventiva de ANS (${umbral}%) - Solicitud #${rad}`,
          etiqueta: 'Alerta ANS',
          mensajeHtml: `<p style="margin:0;">Estimado t&eacute;cnico, la solicitud <strong>#${rad}</strong> asignada a usted ha alcanzado el <strong>${porcentaje}%</strong> de su tiempo l&iacute;mite de atenci&oacute;n (umbral configurado: ${umbral}%). Por favor agilice la intervenci&oacute;n o el cierre t&eacute;cnico.</p>`,
          detalles: [
            { label: 'Ubicación', value: sedeUbicacion },
            { label: 'Prioridad', value: solicitud.prioridad },
            { label: 'Descripción', value: solicitud.descripcion },
          ],
          urlAcceso: url,
          textoBoton: 'Continuar Atención',
        }),
      });
    }
  }

  private async notificarEmergenciaCritica(solicitud: SolicitudMantenimiento): Promise<void> {
    const url = this.solicitudAccionUrl(solicitud);
    const rad = solicitud.consecutivo || solicitud.idSolicitud.slice(0, 8);
    const sedeUbicacion = `${solicitud.sede?.nombre || solicitud.ubicacionAdicionalTexto || 'N/A'}${solicitud.ubicacionDetalle ? ` - ${solicitud.ubicacionDetalle}` : ''}`;

    await this.notificarEncargadosUMI(solicitud, {
      tipo: 'UMI_EMERGENCIA_CRITICA',
      titulo: `EMERGENCIA CRÍTICA REPORTADA - #${rad}`,
      mensaje: `Se ha registrado una solicitud con prioridad URGENTE / EMERGENCIA CRÍTICA en ${solicitud.sede?.nombre || 'la institución'}. Requiere confirmación inmediata del Coordinador GIM.`,
      icono: 'AlertTriangle',
      color: '#dc2626',
      prioridad: 'Crítica',
      textoAccion: 'Confirmar y Atender Emergencia',
      emailSubject: `[EMERGENCIA CRÍTICA UMI] Solicitud #${rad} requiere atención inmediata`,
      emailHtml: buildEmailTemplateAvisoESAP({
        titulo: `Emergencia Crítica Reportada - #${rad}`,
        etiqueta: 'Emergencia',
        mensajeHtml: `<p style="margin:0;">Se ha radicado un caso catalogado como de <strong>m&aacute;xima prioridad operativa o estructural</strong> que requiere confirmaci&oacute;n y atenci&oacute;n inmediata.</p>`,
        detalles: [
          { label: 'Consecutivo', value: `#${rad}` },
          { label: 'Sede / Espacio', value: sedeUbicacion },
          { label: 'Solicitante', value: `${solicitud.solicitanteNombre || 'N/A'} (${solicitud.usuarioSolicitanteEmail || solicitud.solicitanteEmail || 'N/A'})` },
          { label: 'Descripción de la novedad', value: solicitud.descripcion },
        ],
        urlAcceso: url,
        textoBoton: 'Confirmar Emergencia',
      }),
    });
  }

  async confirmarEmergenciaCritica(
    idSolicitud: string,
    dto: ConfirmarEmergenciaDto,
    user?: AuthUser | null,
  ): Promise<SolicitudMantenimiento> {
    const solicitud = await this.findById(idSolicitud);
    if (!solicitud.esEmergenciaCritica) {
      throw new BadRequestException('Esta solicitud no está clasificada como emergencia crítica.');
    }
    if (solicitud.emergenciaConfirmada) {
      throw new BadRequestException('La emergencia crítica ya ha sido confirmada previamente.');
    }

    const ahora = new Date();
    const nombreUsuario = user?.name || user?.username || user?.email || 'Coordinador GIM';

    solicitud.emergenciaConfirmada = true;
    solicitud.emergenciaConfirmadaPor = nombreUsuario;
    solicitud.fechaConfirmacionEmergencia = ahora;
    solicitud.notasConfirmacionEmergencia = dto?.notas || null;

    this.pushAsignacion(solicitud, {
      accion: 'CONFIRMACION_EMERGENCIA_CRITICA' as any,
      motivo: `Emergencia crítica confirmada formalmente por ${nombreUsuario}.`,
      observaciones: dto?.notas ? `Notas de confirmación: ${dto.notas}` : 'Confirmación formal de atención prioritaria inmediata (RF-INF-014).',
      clasificacionMantenimiento: solicitud.clasificacionMantenimiento,
      requiereContratacion: solicitud.requiereContratacion,
      user: (user || { userId: '00000000-0000-0000-0000-000000000000', email: 'coordinador@esap.edu.co', roles: ['COORDINADOR_INFRAESTRUCTURA'] }) as any,
    });

    const saved = await this.mantenimientoRepo.save(solicitud);

    try {
      const url = this.solicitudAccionUrl(saved);
      const rad = saved.consecutivo || saved.idSolicitud.slice(0, 8);
      await this.notificarAlSolicitante(saved, {
        tipo: 'EMERGENCIA_CONFIRMADA_SOLICITANTE',
        titulo: `Emergencia #${rad} confirmada por Coordinación`,
        mensaje: `La Coordinación de Infraestructura ha confirmado y priorizado tu solicitud de emergencia #${rad}.`,
        icono: 'CheckCircle',
        color: '#dc2626',
        prioridad: 'Crítica',
        textoAccion: 'Ver Solicitud',
        emailSubject: `[UMI] Emergencia #${rad} confirmada - Protocolo activado`,
        emailHtml: `<div style="font-family:Segoe UI,sans-serif;max-width:700px">
<h3 style="color:#dc2626;margin:0 0 8px">Emergencia Confirmada por Coordinación GIM</h3>
<p>Tu reporte de emergencia <strong>#${rad}</strong> ha sido confirmado formalmente por <strong>${nombreUsuario}</strong>.</p>
<p>Se ha desplegado el protocolo de atención inmediata para la novedad reportada.</p>
${dto.notas ? `<p><strong>Instrucciones / Observaciones:</strong> ${dto.notas}</p>` : ''}
<p><a href="${url}" style="display:inline-block;padding:8px 16px;background:#dc2626;color:#fff;border-radius:6px;text-decoration:none">Ver Estado del Caso</a></p>
</div>`,
      });
    } catch (e: any) {
      this.notifLogger.warn(`Error enviando notificación de confirmación de emergencia: ${e?.message || e}`);
    }

    const [enriquecida] = await this.enriquecerSolicitudesConTerritoriales([saved]);
    return enriquecida || saved;
  }

  async obtenerEmergenciasPendientes(): Promise<SolicitudMantenimiento[]> {
    const estadosCerrados = [
      'COMPLETADA',
      'RESUELTO',
      'CERRADA',
      'CERRADA_SIN_RESPUESTA',
      'CERRADA_POR_USUARIO',
      'CERRADA_SIN_ATENCION',
      'ANULADA',
      'CANCELADA',
    ];

    const solicitudes = await this.mantenimientoRepo.createQueryBuilder('solicitud')
      .leftJoinAndSelect('solicitud.sede', 'sede')
      .where('solicitud.esEmergenciaCritica = true')
      .andWhere('solicitud.emergenciaConfirmada = false')
      .andWhere('solicitud.estado NOT IN (:...estadosCerrados)', { estadosCerrados })
      .orderBy('solicitud.fechaRadicacion', 'DESC')
      .getMany();

    return this.enriquecerSolicitudesConTerritoriales(solicitudes);
  }

  // ---------------------------------------------------------------------------
  // Planes de Mantenimiento Preventivo Recurrente (Hoja 8 Plantilla UMI v1)
  // ---------------------------------------------------------------------------
  private static readonly PERIODICIDADES_PREVENTIVO: readonly PeriodicidadPreventivo[] = [
    'SEMANAL',
    'QUINCENAL',
    'MENSUAL',
    'TRIMESTRAL',
    'SEMESTRAL',
    'ANUAL',
  ];

  private normalizarPeriodicidad(valor?: string | null): PeriodicidadPreventivo {
    const raw = String(valor || 'SEMANAL').trim().toUpperCase();
    if ((MantenimientoService.PERIODICIDADES_PREVENTIVO as readonly string[]).includes(raw)) {
      return raw as PeriodicidadPreventivo;
    }
    throw new BadRequestException(
      `Periodicidad inválida "${valor}". Valores permitidos: ${MantenimientoService.PERIODICIDADES_PREVENTIVO.join(', ')}.`,
    );
  }

  calcularSiguienteFechaPreventivo(fechaBaseIso: string, periodicidad: PeriodicidadPreventivo): string {
    const parts = String(fechaBaseIso || '').slice(0, 10).split('-').map(Number);
    const base =
      parts.length === 3 && parts.every((n) => Number.isFinite(n))
        ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
        : new Date();
    switch (periodicidad) {
      case 'SEMANAL':
        base.setUTCDate(base.getUTCDate() + 7);
        break;
      case 'QUINCENAL':
        base.setUTCDate(base.getUTCDate() + 15);
        break;
      case 'MENSUAL':
        base.setUTCMonth(base.getUTCMonth() + 1);
        break;
      case 'TRIMESTRAL':
        base.setUTCMonth(base.getUTCMonth() + 3);
        break;
      case 'SEMESTRAL':
        base.setUTCMonth(base.getUTCMonth() + 6);
        break;
      case 'ANUAL':
        base.setUTCFullYear(base.getUTCFullYear() + 1);
        break;
    }
    return base.toISOString().slice(0, 10);
  }

  async listarPlanesPreventivos(incluirInactivos = true): Promise<PlanMantenimientoPreventivo[]> {
    try {
      const repo = this.getPlanPreventivoRepo();
      const where = incluirInactivos ? {} : { isActivo: true };
      return await repo.find({
        where,
        relations: ['sede'],
        order: { codigo: 'ASC' },
      });
    } catch (err: any) {
      this.notifLogger.warn(`[planes-preventivos] Error listando planes (¿migración 043 pendiente?): ${err?.message || err}`);
      return [];
    }
  }

  async crearPlanPreventivo(
    body: {
      codigo?: string;
      nombre: string;
      idSede?: string | null;
      ubicacionEquipo: string;
      codigoCategoria?: string;
      actividad: string;
      periodicidad?: string;
      responsablePerfil?: string | null;
      responsableNombre?: string | null;
      fechaInicio?: string | null;
      proximaEjecucion?: string | null;
      observaciones?: string | null;
      requiereConfirmacionUmi?: boolean;
      isActivo?: boolean;
    },
    user?: AuthUser | null,
  ): Promise<PlanMantenimientoPreventivo> {
    if (user) {
      const vr = await this.validarRolesAsignador(user);
      if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);
    }

    const nombre = String(body.nombre || '').trim();
    const ubicacionEquipo = String(body.ubicacionEquipo || '').trim();
    const actividad = String(body.actividad || '').trim();
    if (nombre.length < 3) throw new BadRequestException('El nombre de la rutina preventiva debe tener al menos 3 caracteres.');
    if (ubicacionEquipo.length < 3) throw new BadRequestException('Debe indicar el espacio o equipo objeto del mantenimiento.');
    if (actividad.length < 5) throw new BadRequestException('Debe describir la actividad preventiva (mínimo 5 caracteres).');

    const periodicidad = this.normalizarPeriodicidad(body.periodicidad || 'SEMANAL');
    const repo = this.getPlanPreventivoRepo();

    let codigo = String(body.codigo || '').trim().toUpperCase();
    if (!codigo) {
      const existentes = await repo.find({ select: ['codigo'] });
      let maxNum = 0;
      for (const e of existentes) {
        const m = /^PRV-UMI-(\d+)$/i.exec(String(e.codigo || ''));
        if (m) maxNum = Math.max(maxNum, Number(m[1]));
      }
      codigo = `PRV-UMI-${String(maxNum + 1).padStart(3, '0')}`;
    }

    let sedeRef: Sede | null = null;
    if (body.idSede && isUuid(body.idSede)) {
      sedeRef = await this.sedeRepo.findOne({ where: { idSede: body.idSede } });
    } else {
      sedeRef = await this.sedeRepo.findOne({ where: { codigo: 'SEDE-CENTRAL' } });
    }

    const fechaInicio = body.fechaInicio ? String(body.fechaInicio).slice(0, 10) : null;
    const proximaEjecucion = body.proximaEjecucion
      ? String(body.proximaEjecucion).slice(0, 10)
      : fechaInicio;

    const nuevo = repo.create({
      codigo,
      nombre,
      idSede: sedeRef?.idSede ?? null,
      sedeNombreReferencia: sedeRef?.nombre ?? 'Sede Central - Bogotá D.C.',
      ubicacionEquipo,
      codigoCategoria: String(body.codigoCategoria || 'CS_008').trim().toUpperCase(),
      actividad,
      periodicidad,
      responsablePerfil: body.responsablePerfil ? String(body.responsablePerfil).trim().toUpperCase() : 'TECNICO_UMI_MULTIPROPOSITO',
      responsableNombre: body.responsableNombre ? String(body.responsableNombre).trim() : null,
      fechaInicio,
      proximaEjecucion,
      observaciones: body.observaciones ? String(body.observaciones).trim() : null,
      requiereConfirmacionUmi:
        body.requiereConfirmacionUmi !== undefined
          ? Boolean(body.requiereConfirmacionUmi)
          : !fechaInicio,
      isActivo: body.isActivo !== undefined ? Boolean(body.isActivo) : true,
    });

    const saved = await repo.save(nuevo);
    return (await repo.findOne({ where: { idPlan: saved.idPlan }, relations: ['sede'] })) || saved;
  }

  async actualizarPlanPreventivo(
    idPlan: string,
    body: Partial<{
      nombre: string;
      idSede: string | null;
      ubicacionEquipo: string;
      codigoCategoria: string;
      actividad: string;
      periodicidad: string;
      responsablePerfil: string | null;
      responsableNombre: string | null;
      fechaInicio: string | null;
      proximaEjecucion: string | null;
      observaciones: string | null;
      requiereConfirmacionUmi: boolean;
      isActivo: boolean;
    }>,
    user?: AuthUser | null,
  ): Promise<PlanMantenimientoPreventivo> {
    if (user) {
      const vr = await this.validarRolesAsignador(user);
      if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);
    }

    const repo = this.getPlanPreventivoRepo();
    const plan = await repo.findOne({ where: { idPlan }, relations: ['sede'] });
    if (!plan) throw new NotFoundException('Plan de mantenimiento preventivo no encontrado.');

    if (body.nombre !== undefined) {
      const nom = String(body.nombre || '').trim();
      if (nom.length < 3) throw new BadRequestException('El nombre debe tener al menos 3 caracteres.');
      plan.nombre = nom;
    }
    if (body.ubicacionEquipo !== undefined) {
      const ub = String(body.ubicacionEquipo || '').trim();
      if (ub.length < 3) throw new BadRequestException('La ubicación o equipo debe tener al menos 3 caracteres.');
      plan.ubicacionEquipo = ub;
    }
    if (body.actividad !== undefined) {
      const act = String(body.actividad || '').trim();
      if (act.length < 5) throw new BadRequestException('La actividad debe tener al menos 5 caracteres.');
      plan.actividad = act;
    }
    if (body.codigoCategoria !== undefined) {
      plan.codigoCategoria = String(body.codigoCategoria || 'CS_008').trim().toUpperCase();
    }
    if (body.periodicidad !== undefined) {
      plan.periodicidad = this.normalizarPeriodicidad(body.periodicidad);
    }
    if (body.idSede !== undefined) {
      if (body.idSede && isUuid(body.idSede)) {
        const sede = await this.sedeRepo.findOne({ where: { idSede: body.idSede } });
        if (!sede) throw new BadRequestException('La sede indicada no existe.');
        plan.idSede = sede.idSede;
        plan.sede = sede;
        plan.sedeNombreReferencia = sede.nombre;
      } else {
        plan.idSede = null;
        plan.sede = null;
      }
    }
    if (body.responsablePerfil !== undefined) {
      plan.responsablePerfil = body.responsablePerfil ? String(body.responsablePerfil).trim().toUpperCase() : null;
    }
    if (body.responsableNombre !== undefined) {
      plan.responsableNombre = body.responsableNombre ? String(body.responsableNombre).trim() : null;
    }
    if (body.fechaInicio !== undefined) {
      plan.fechaInicio = body.fechaInicio ? String(body.fechaInicio).slice(0, 10) : null;
      if (plan.fechaInicio && !plan.proximaEjecucion && body.proximaEjecucion === undefined) {
        plan.proximaEjecucion = plan.fechaInicio;
      }
    }
    if (body.proximaEjecucion !== undefined) {
      plan.proximaEjecucion = body.proximaEjecucion ? String(body.proximaEjecucion).slice(0, 10) : null;
    }
    if (body.observaciones !== undefined) {
      plan.observaciones = body.observaciones ? String(body.observaciones).trim() : null;
    }
    if (body.isActivo !== undefined) {
      plan.isActivo = Boolean(body.isActivo);
    }
    if (body.requiereConfirmacionUmi !== undefined) {
      plan.requiereConfirmacionUmi = Boolean(body.requiereConfirmacionUmi);
    } else if (
      plan.fechaInicio &&
      plan.responsableNombre &&
      !plan.responsableNombre.toLowerCase().includes('por confirmar')
    ) {
      plan.requiereConfirmacionUmi = false;
    }

    const saved = await repo.save(plan);
    return (await repo.findOne({ where: { idPlan: saved.idPlan }, relations: ['sede'] })) || saved;
  }

  async generarSolicitudDesdePlanPreventivo(
    idPlan: string,
    body: { fechaProgramada?: string; observaciones?: string } = {},
    user?: AuthUser | null,
  ): Promise<{ plan: PlanMantenimientoPreventivo; solicitud: SolicitudMantenimiento }> {
    if (!user) {
      throw new ForbiddenException('Debe iniciar sesión con permisos de gestión UMI para programar órdenes preventivas.');
    }
    const vr = await this.validarRolesAsignador(user);
    if (!vr.permitido) throw new ForbiddenException(vr.errorMsg);

    const repo = this.getPlanPreventivoRepo();
    const plan = await repo.findOne({ where: { idPlan }, relations: ['sede'] });
    if (!plan) throw new NotFoundException('Plan de mantenimiento preventivo no encontrado.');
    if (!plan.isActivo) throw new ConflictException('El plan preventivo está inactivo; actívelo antes de generar una orden.');

    let idSede = plan.idSede;
    if (!idSede) {
      const central = await this.sedeRepo.findOne({ where: { codigo: 'SEDE-CENTRAL' } });
      if (!central) throw new BadRequestException('El plan no tiene una sede asignada y no se encontró SEDE-CENTRAL.');
      idSede = central.idSede;
    }

    const catRow = await this.catalogoRepo.findOne({
      where: { catalogo: 'CATEGORIA_SERVICIO', codigo: plan.codigoCategoria },
    });

    const hoy = new Date();
    const hoyIso = hoy.toISOString().slice(0, 10);
    const manana = new Date(hoy.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    let fechaProgramada = body.fechaProgramada ? String(body.fechaProgramada).slice(0, 10) : '';
    if (!fechaProgramada) {
      if (plan.proximaEjecucion && plan.proximaEjecucion >= hoyIso) {
        const diffDias = Math.floor(
          (new Date(`${plan.proximaEjecucion}T00:00:00Z`).getTime() - new Date(`${hoyIso}T00:00:00Z`).getTime()) /
            (24 * 60 * 60 * 1000),
        );
        fechaProgramada = diffDias <= 15 ? plan.proximaEjecucion : manana;
      } else {
        fechaProgramada = manana;
      }
    }

    const obsExtra = body.observaciones ? ` Observaciones programación: ${String(body.observaciones).trim()}` : '';
    const descripcion = `[Plan Preventivo ${plan.codigo} · ${plan.periodicidad}] ${plan.nombre}. Actividad: ${plan.actividad}${
      plan.responsableNombre ? ` Responsable sugerido: ${plan.responsableNombre}.` : ''
    }${obsExtra}`;

    const solicitud = await this.create(
      {
        idSede,
        tipoMantenimiento: 'PREVENTIVO',
        tipoAtencion: 'FISICA',
        prioridad: plan.codigoCategoria === 'CS_008' ? 'ALTA' : 'MEDIA',
        idCategoria: catRow?.idCatalogo,
        nombreAreaSolicitante: 'Grupo de Infraestructura y Mantenimiento',
        piso: 'General',
        salon: plan.ubicacionEquipo.slice(0, 100),
        descripcion,
        fechaProgramada,
      } as CreateMantenimientoDto,
      user,
    );

    plan.ultimaEjecucion = new Date();
    plan.ultimaSolicitudId = solicitud.idSolicitud;
    if (!plan.fechaInicio) plan.fechaInicio = fechaProgramada;
    plan.proximaEjecucion = this.calcularSiguienteFechaPreventivo(fechaProgramada, plan.periodicidad);
    plan.requiereConfirmacionUmi = false;
    const planGuardado = await repo.save(plan);

    const planFinal =
      (await repo.findOne({ where: { idPlan: planGuardado.idPlan }, relations: ['sede'] })) || planGuardado;

    return { plan: planFinal, solicitud };
  }
}
