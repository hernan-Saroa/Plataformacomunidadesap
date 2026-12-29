import { apiClient } from '../../../../shell/src/services/api';
import { getAppOnlineStatus } from '../../../../shell/src/utils/connectivity';
import { rundBulkOperationId } from '../../utils/rundBulkOperationId';

type ApiResult<T> = { success: boolean; data: T };

const SERVICE_BASE = '/pta/api/v1';
const PTA_BASE = SERVICE_BASE;
const liveAccessOptions = { onlineOnly: true, cache: 'no-store', retries: 0, skipErrorToast: true } as const;

export interface PTADecisionPermissions {
  allowedComponents: string[];
  allowedReviewSubsecciones: string[];
  /** Motivos por los que un permiso vigente queda bloqueado para este PTA. */
  componentReasons?: Record<string, Partial<Record<'aprobar' | 'revisar', string>>>;
  /** Alcance territorial para decisiones de Docencia; no restringe los demás componentes. */
  personalTerritoriales?: string[] | null;
  territorial: Record<'aprobar' | 'revisar', {
    pairs: Array<{ territorialId: string; nivel: 'pregrado' | 'posgrado' }>;
    reason: string | null;
  }>;
}

export interface PTADecisionListScope {
  configured: boolean;
  territoriales: string[] | null;
  programas: string[] | null;
  cetaps: string[] | null;
}

export interface PTARoleAccess {
  userId: string;
  roles: string[];
  permissions: string[];
  isSuperUser: boolean;
}

export async function getPTACurrentRoleAccess(): Promise<ApiResult<PTARoleAccess | null> & { transient?: boolean }> {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/permisos-vigentes`, undefined, liveAccessOptions);
    const result = normalizeResult<PTARoleAccess | null>(raw, null);
    const value = result.data;
    if (!result.success || !value?.userId || !Array.isArray(value.roles)
      || !Array.isArray(value.permissions) || typeof value.isSuperUser !== 'boolean') {
      return { success: false, data: null };
    }
    return result;
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    return { success: false, data: null, transient: !status || status >= 500 };
  }
}

export async function getPTADecisionListScope() {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/permisos-alcance`, undefined, { cache: 'no-store', skipErrorToast: true, retries: 0 });
    return normalizeResult<PTADecisionListScope | null>(raw, null);
  } catch {
    return { success: false, data: null };
  }
}

export async function getPTADecisionPermissions(ptaId: string) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/permisos-decision`, undefined, { cache: 'no-store', skipErrorToast: true, retries: 0 });
    return normalizeResult<PTADecisionPermissions | null>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible verificar sus permisos.') };
  }
}

function requireConnectionForDecision() {
  if (!getAppOnlineStatus()) throw new Error('Se necesita conexión para verificar los permisos y guardar la decisión. Intente nuevamente cuando se restablezca.');
}

function normalizeResult<T>(raw: any, fallback: T): ApiResult<T> {
  if (raw !== undefined && raw !== null) {
    // Si raw es un array, o si no tiene las props de wrapper, apiClient ya lo desenvolvió
    const success = raw.success !== false && raw.exito !== false && raw.ok !== false;
    const data = (raw.data !== undefined ? raw.data : (raw.datos !== undefined ? raw.datos : (raw.result !== undefined ? raw.result : raw))) as T;
    return { success, data: (data ?? fallback) as T };
  }
  return { success: false, data: fallback };
}

function asObject(raw: any): Record<string, any> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function getApiErrorMessage(error: any, fallback: string): string {
  const responseMessage = error?.response?.data?.message;
  if (Array.isArray(responseMessage)) return responseMessage.join(', ');
  if (responseMessage && typeof responseMessage === 'object') {
    return responseMessage.message || fallback;
  }
  return responseMessage || error?.message || fallback;
}


export async function getActivePeriodoAcademico() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/periodos-academicos`);
    const normalized = normalizeResult<any[]>(raw, []);
    if (normalized.success && Array.isArray(normalized.data)) {
      const active = normalized.data.find(p => p.estado === 'en_curso' && !p.extraordinario);
      if (active) return active;
      if (normalized.data.length > 0) return normalized.data[0];
    }
    const year = new Date().getFullYear();
    const sem = new Date().getMonth() < 6 ? 1 : 2;
    return { codigo: `${year}-${sem}` };
  } catch (error) {
    console.error('Error fetching active periodo:', error);
    const year = new Date().getFullYear();
    const sem = new Date().getMonth() < 6 ? 1 : 2;
    return { codigo: `${year}-${sem}` };
  }
}

export async function getPeriodosAcademicos() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/periodos-academicos`);
    return normalizeResult<any[]>(raw, []);
  } catch (error) {
    console.error('Error fetching academic periods:', error);
    return { success: false, data: [] };
  }
}

/** Periodos del docente autenticado: su PTA en cada uno y si puede crear uno (la regla la aplica el servidor). */
export async function getMisPeriodosPTA() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/mis-periodos`, undefined, { cache: 'no-store', skipErrorToast: true } as any);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success && Array.isArray(normalized.data), data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getMisPeriodosPTA] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getAllPTAs(filters?: {
  estado?: string;
  periodo?: string;
  programa?: string;
  nivelAprobacion?: number;
  isSuperUser?: boolean;
}, gestion = false) {
  try {
    const raw = gestion
      ? await apiClient.get<any>(`${PTA_BASE}/gestion`, filters, { cache: 'no-store', skipErrorToast: true, retries: 0 })
      : await apiClient.get<any>(`${PTA_BASE}/todos`, filters);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getAllPTAs] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getPTAsByDocente(docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/mis-ptas/${docenteId}`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getPTAsByDocente] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getPTAById(id: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/id/${id}`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getPTAById] Error:', error);
    return { success: false, data: null };
  }
}

export async function savePTA(data: any) {
  try {
    // Collect any File objects from investigation resoluciones
    const files: { key: string; file: File }[] = [];

    // Check project-level resolution file
    if (data.investigacion_proyecto?.resolucion_archivo instanceof File) {
      files.push({ key: 'inv_proyecto_resolucion', file: data.investigacion_proyecto.resolucion_archivo });
      data = {
        ...data,
        investigacion_proyecto: {
          ...data.investigacion_proyecto,
          resolucion_archivo: undefined,
          _tiene_archivo_resolucion: true,
        },
      };
    }

    // Check activity-level resolution files
    if (Array.isArray(data.investigacion_actividades)) {
      const cleanedActividades = data.investigacion_actividades.map((act: any, idx: number) => {
        if (act.resolucion_archivo instanceof File) {
          files.push({ key: `inv_actividad_${idx}_resolucion`, file: act.resolucion_archivo });
          return { ...act, resolucion_archivo: undefined, _tiene_archivo_resolucion: true };
        }
        return act;
      });
      data = { ...data, investigacion_actividades: cleanedActividades };
    }

    let raw: any;
    if (files.length > 0) {
      // Use FormData to send both JSON payload + files
      const formData = new FormData();
      formData.append('payload', JSON.stringify(data));
      files.forEach(f => formData.append(f.key, f.file, f.file.name));
      raw = await (apiClient as any).upload<any>(`${PTA_BASE}/save`, formData);
    } else {
      // Guardar es una mutación: un 4xx no se corrige repitiendo el mismo POST y
      // antes generaba cuatro solicitudes idénticas por cada auto-guardado fallido.
      // El siguiente ciclo de auto-guardado o la acción manual ya permiten reintentar.
      raw = await apiClient.post<any>(`${PTA_BASE}/save`, data, {
        retries: 0,
        skipErrorToast: true,
      });
    }

    const normalized = normalizeResult<any>(raw, null);
    return { ...asObject(raw), success: normalized.success, data: normalized.data };
  } catch (error: any) {
    console.error('[mfe-pta][savePTA] Error:', error);
    return { success: false, data: null, message: error?.message || 'Error al guardar el PTA', status: error?.status ?? error?.response?.status ?? error?.statusCode };
  }
}

export async function getConfiguracionPTAGlobal() {
  try {
    // Lectura operativa para formularios/docentes; no concede administración.
    const raw = await apiClient.get<any>(`${PTA_BASE}/reglas`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getConfiguracionPTAGlobal] Error:', error);
    return { success: false, data: null };
  }
}

export async function getConfiguracionPTAAdministracion() {
  const raw = await apiClient.get<any>(`${PTA_BASE}/configuracion`, undefined, liveAccessOptions);
  const normalized = normalizeResult<any>(raw, null);
  return { success: normalized.success, data: normalized.data };
}

export async function updateConfiguracionPTAGlobal(rules: any) {
  // El editor necesita distinguir un rechazo de permisos de un error de guardado.
  const raw = await apiClient.post<any>(`${PTA_BASE}/configuracion`, { rules }, liveAccessOptions);
  return { ...asObject(raw), ...normalizeResult<any>(raw, null) };
}

export async function getPTAEstadisticas(periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/estadisticas`, periodo ? { periodo } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getPTAEstadisticas] Error:', error);
    return { success: false, data: null };
  }
}

export async function getCatalogoProgramas() {
  try {
    // Cache-busting: _t evita HTTP 304, garantiza datos frescos del origen
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/programas`, { _t: Date.now().toString() });
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoProgramas] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoProgramasCascada(cetapId: string, periodo?: string) {
  try {
    // Primary: use programas-por-sede endpoint (handles auth.sedes.id_sede correctly)
    const params: Record<string, string> = { cetap_id: cetapId, _t: Date.now().toString() };
    if (periodo) params.periodo = periodo;
    
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/programas-por-sede`, params);
    const normalized = normalizeResult<any[]>(raw, []);
    const data = Array.isArray(normalized.data) ? normalized.data : [];
    if (data.length > 0) {
      return { success: true, data };
    }
    // Fallback: try cascada endpoint (uses academic_work_plan.cetap.id)
    const raw2 = await apiClient.get<any>(`${PTA_BASE}/cascada/programas`, params);
    const normalized2 = normalizeResult<any[]>(raw2, []);
    const data2 = Array.isArray(normalized2.data) ? normalized2.data : [];
    return { success: data2.length > 0 || normalized2.success, data: data2 };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoProgramasCascada] Error:', error);
    return { success: false, data: [] };
  }
}

/** Asignaturas con horas_pta calculadas por el backend (HorasPtaCalculator) - CASCADA DINÁMICA */
export async function getCatalogoAsignaturasCascada(programaId: string) {
  try {
    const params: Record<string, string> = { programa_id: programaId, _t: Date.now().toString() };
    const raw = await apiClient.get<any>(`${PTA_BASE}/cascada/asignaturas`, params);
    const normalized = normalizeResult<any[]>(raw, []);
    const data = Array.isArray(normalized.data) ? normalized.data : [];
    return { success: data.length > 0 || normalized.success, data };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoAsignaturasCascada] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoAsignaturas(programaId?: string) {
  try {
    const params: Record<string, string> = { _t: Date.now().toString() };
    if (programaId) params.programa_id = programaId;
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/asignaturas`, params);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoAsignaturas] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoAsignaturasCompleto() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/asignaturas`, { completo: 'true' });
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoAsignaturasCompleto] Error:', error);
    return { success: false, data: [] };
  }
}

/** CETAPs filtrados por programa (vía oferta_cetap_programa) - DINÁMICO */
export async function getCetapsPorPrograma(programaId: string, territorialId?: string) {
  try {
    const params: Record<string, string> = { programa_id: programaId };
    if (territorialId) params.territorial_id = territorialId;
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/cetaps-por-programa`, params);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCetapsPorPrograma] Error:', error);
    return { success: false, data: [] };
  }
}

/** Cupos estimados para CETAP + Programa - DINÁMICO */
export async function getOfertaCetap(cetapId: string, programaId: string, periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/oferta-cetap`, {
      cetap_id: cetapId,
      programa_id: programaId,
      ...(periodo ? { periodo } : {}),
    });
    const normalized = normalizeResult<any>(raw, { cupos_estimados: null });
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getOfertaCetap] Error:', error);
    return { success: false, data: { cupos_estimados: null } };
  }
}

export async function getCatalogoTerritoriales(periodo?: string) {
  try {
    const params = periodo ? { periodo } : undefined;
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/territoriales`, params);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoTerritoriales] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoCetaps(territorialId: string, periodo?: string) {
  try {
    const params: Record<string, string> = {};
    if (territorialId) params.territorial_id = territorialId;
    if (periodo) params.periodo = periodo;
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/cetaps`, params);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoCetaps] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoActividadesInvestigacion() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/actividades/investigacion`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoActividadesInvestigacion] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoActividadesExtension() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/actividades/extension`);
    const normalized = normalizeResult<Record<string, any[]>>(raw, {});
    const data = normalized.data && typeof normalized.data === 'object' && !Array.isArray(normalized.data) ? normalized.data : {};
    return { success: normalized.success, data };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoActividadesExtension] Error:', error);
    return { success: false, data: {} };
  }
}

export async function getCatalogoSeccionesExtension() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/secciones/extension`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoSeccionesExtension] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoActividadesComplementarias() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/actividades/complementarias`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoActividadesComplementarias] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoActividadesAcademicoAdmin() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/actividades/academico-admin`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoActividadesAcademicoAdmin] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoRolesInvestigacion() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/roles-investigacion`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getCatalogoRolesInvestigacion] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getDocentesDisponibles(periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/docentes-disponibles`, periodo ? { periodo } : undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getDocentesDisponibles] Error:', error);
    return { success: false, data: [] };
  }
}

export async function crearPTAPreCarga(_data: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/precarga`, _data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][crearPTAPreCarga] Error:', error);
    return { success: false, data: null };
  }
}

export async function notificarDocentePTA(_ptaId: string, _data: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${_ptaId}/notificar`, _data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][notificarDocentePTA] Error:', error);
    return { success: false, data: null };
  }
}

export async function responderPropuestaPTA(_ptaId: string, _data: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${_ptaId}/respuesta-docente`, _data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][responderPropuestaPTA] Error:', error);
    return { success: false, data: null };
  }
}

export async function getPTAsConcertacion() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/concertacion`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getPTAsConcertacion] Error:', error);
    return { success: false, data: [] };
  }
}

export async function seedPTAs() {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/seed`, undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][seedPTAs] Error:', error);
    return { success: false };
  }
}

export async function validarReenvioPTA(ptaId: string) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/validar-reenvio`, {});
    const normalized = normalizeResult<any>(raw, null);
    return {
      success: normalized.success && normalized.data?.valido === true,
      message: asObject(raw).message as string | undefined,
    };
  } catch (error: any) {
    return { success: false, message: error?.message || 'No se pudo validar el PTA antes del reenvío.' };
  }
}

export async function updatePTAStatus(
  ptaId: string,
  data: {
    accion?: 'aprobar' | 'devolver' | 'avanzar_sin_cambios' | 'reenviar_corregido';
    estado?: string;
    observaciones?: string;
    motivo_devolucion?: string;
    actorId?: string;
    actorRol?: string;
    nivelAprobacion?: number;
    actorTerritorialId?: string;
    isSuperUser?: boolean;
    aprobarTodas?: boolean;
    aprobador_id?: string;
    aprobador_nombre?: string;
    comentario_docente?: string;
    respuestas_docente_componentes?: Record<string, string>;
  },
) {
  try {
    const body = {
      ...data,
      actorId: data.actorId || data.aprobador_id,
    };
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/estado`, body);
    const normalized = normalizeResult<any>(raw, null);
    const flattened =
      normalized.data && typeof normalized.data === 'object' && !Array.isArray(normalized.data) ? normalized.data : {};
    return {
      ...asObject(raw),
      ...flattened,
      success: normalized.success,
      data: normalized.data,
    };
  } catch (error: any) {
    console.error('[mfe-pta][updatePTAStatus] Error:', error);
    return { success: false, data: null, message: error?.message || 'Error al cambiar el estado del PTA' };
  }
}

export async function getComponentesAprobacion(ptaId: string) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/componentes-aprobacion`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any[] | null>(raw, null);
    const valid = normalized.success && Array.isArray(normalized.data);
    return { success: valid, data: valid ? normalized.data! : [] };
  } catch (error) {
    console.warn('[mfe-pta][getComponentesAprobacion] No disponible:', error instanceof Error ? error.message : error);
    return { success: false, data: [] };
  }
}

export type TerritorialApprovalRow = {
  territorialId: string;
  territorialNombre: string;
  // Nivel de la asignatura dentro de la territorial (pregrado/posgrado, ver
  // migración 397/398): cada combinación (territorial, nivel) es una unidad de
  // aprobación independiente.
  nivel: 'pregrado' | 'posgrado';
  estado: 'pendiente' | 'aprobado' | 'devuelto';
  actorNombre: string | null;
  actorRol?: string | null;
  comentarios: string | null;
  fechaDecision: string | null;
};

/** Estado por (territorial, nivel) del componente "academica_territorial" (aprobación parcial). */
export async function getAprobacionTerritorial(ptaId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/aprobacion-territorial`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<TerritorialApprovalRow[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.warn('[mfe-pta][getAprobacionTerritorial] No disponible:', error instanceof Error ? error.message : error);
    return { success: false, data: [] as TerritorialApprovalRow[] };
  }
}

export type TerritorialReviewRow = {
  territorialId: string;
  territorialNombre: string;
  nivel: 'pregrado' | 'posgrado';
  estado: 'pendiente' | 'revisado' | 'devuelto';
  revisorNombre: string | null;
  revisorRol?: string | null;
  comentarios: string | null;
  fechaRevision: string | null;
};

/** Estado por (territorial, nivel) del componente "academica_territorial" en la etapa de Revisión (revisión parcial). */
export async function getRevisionTerritorial(ptaId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/revision-territorial`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<TerritorialReviewRow[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.warn('[mfe-pta][getRevisionTerritorial] No disponible:', error instanceof Error ? error.message : error);
    return { success: false, data: [] as TerritorialReviewRow[] };
  }
}

export async function aprobarComponente(ptaId: string, data: {
  componente: string;
  estado: 'aprobado' | 'devuelto';
  aprobadorId: string;
  aprobadorNombre: string;
  aprobadorRol: string;
  comentarios?: string;
  scope?: string;
  scopeId?: string;
  // Solo aplica a 'academica_territorial' cuando el PTA tiene 2+ pares
  // (territorial, nivel) distintos: identifica sobre cuál territorial decide
  // esta acción (aprobación parcial). Si se omite, el backend decide sobre
  // la(s) territorial(es) propia(s) del aprobador autenticado.
  territorialId?: string;
  // Igual que territorialId, pero para el nivel (pregrado/posgrado): permite
  // que el panel indique explícitamente cuál de las dos cards territoriales
  // (Territorial - Pregrado / Territorial - Posgrado) originó la decisión.
  nivel?: 'pregrado' | 'posgrado';
}) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/aprobar-componente`, data, { retries: 0 });
    const normalized = normalizeResult<any>(raw, null);
    const approval = normalized.data?.approval;
    // Una confirmación sin la decisión devuelta no acredita la aprobación,
    // aunque la firma haya terminado o el cliente haya encolado la petición.
    // En territoriales puede devolverse la fila del par aprobado sin que el
    // componente consolidado o el PTA completo estén aprobados todavía.
    if (normalized.success && (!approval
      || approval.componente !== data.componente
      || approval.estado !== data.estado)) {
      return {
        success: false,
        data: null,
        message: 'El servidor no confirmó el registro de la aprobación. Recarga el PTA y verifica su estado antes de intentar nuevamente.',
      };
    }
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][aprobarComponente] Error:', error);
    return {
      success: false,
      data: null,
      message: (error as any)?.message || 'Error al actualizar el estado del componente',
      code: (error as any)?.code || (error as any)?.response?.data?.code || null,
    };
  }
}

export type AprobarComponentesLoteResultado = {
  ptaId: string;
  componente: string;
  estado: 'aprobado' | 'devuelto' | 'omitido' | 'fallido';
  motivo?: string;
};

export async function aprobarComponentesLote(data: {
  ptaIds: string[];
  componentes: string[];
  // Decisión a aplicar en lote sobre cada (ptaId, componente): por defecto 'aprobado'.
  // 'devuelto' reutiliza la misma autorización/validación por componente que la
  // devolución individual (ejecutarAprobacionComponente en PTADetallePanelBackoffice.tsx).
  estado?: 'aprobado' | 'devuelto';
  comentarios?: string;
  // Mismos campos que aprobarComponente(): el backend prioriza la identidad del
  // token (auth.userId/name) para aprobadorId/aprobadorNombre, pero aprobadorRol
  // sí se respeta desde el body — se envía para que la trazabilidad (historial,
  // panel de detalle) muestre el mismo rótulo de rol que dejaría la aprobación
  // individual, en vez de caer al fallback genérico de roles del token.
  aprobadorId?: string;
  aprobadorNombre?: string;
  aprobadorRol?: string;
}) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.post<any>(`${PTA_BASE}/aprobar-componentes-lote`, data, { retries: 0 });
    const normalized = normalizeResult<{
      resumen: { total: number; aprobados: number; devueltos: number; omitidos: number; fallidos: number };
      resultados: AprobarComponentesLoteResultado[];
      ptasActualizados?: any[];
    }>(raw, { resumen: { total: 0, aprobados: 0, devueltos: 0, omitidos: 0, fallidos: 0 }, resultados: [], ptasActualizados: [] });
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][aprobarComponentesLote] Error:', error);
    return {
      success: false,
      data: { resumen: { total: 0, aprobados: 0, devueltos: 0, omitidos: 0, fallidos: 0 }, resultados: [], ptasActualizados: [] as any[] },
      message: (error as any)?.message || 'Error al aprobar los componentes seleccionados',
    };
  }
}

export type RevisarComponentesLoteResultado = {
  ptaId: string;
  componente: string;
  subseccion: string;
  estado: 'revisado' | 'devuelto' | 'omitido' | 'fallido';
  motivo?: string;
};

export async function revisarComponentesLote(data: {
  ptaIds: string[];
  revisiones: string[];
  estado?: 'revisado' | 'devuelto';
  comentarios?: string;
  revisorId?: string;
  revisorNombre?: string;
  revisorRol?: string;
}) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.post<any>(`${PTA_BASE}/revisar-componentes-lote`, data, { retries: 0 });
    const normalized = normalizeResult<{
      resumen: { total: number; revisados: number; devueltos: number; omitidos: number; fallidos: number };
      resultados: RevisarComponentesLoteResultado[];
      ptasActualizados?: any[];
    }>(raw, { resumen: { total: 0, revisados: 0, devueltos: 0, omitidos: 0, fallidos: 0 }, resultados: [], ptasActualizados: [] });
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][revisarComponentesLote] Error:', error);
    return {
      success: false,
      data: { resumen: { total: 0, revisados: 0, devueltos: 0, omitidos: 0, fallidos: 0 }, resultados: [], ptasActualizados: [] as any[] },
      message: (error as any)?.message || 'Error al revisar los componentes seleccionados',
    };
  }
}

export async function getComponentesRevision(ptaId: string) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/componentes-revision`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any[] | null>(raw, null);
    const valid = normalized.success && Array.isArray(normalized.data);
    return { success: valid, data: valid ? normalized.data! : [] };
  } catch (error) {
    console.warn('[mfe-pta][getComponentesRevision] No disponible:', error instanceof Error ? error.message : error);
    return { success: false, data: [] };
  }
}

export async function revisarComponente(ptaId: string, data: {
  componente: string;
  subseccion: string;
  estado: 'revisado' | 'devuelto';
  revisorId: string;
  revisorNombre: string;
  revisorRol: string;
  comentarios?: string;
  // Igual que en aprobarComponente: solo aplica a 'academica_territorial' con
  // 2+ pares (territorial, nivel); indican sobre cuál par decide esta acción
  // (revisión parcial). Si se omiten, el backend decide sobre los propios del
  // revisor autenticado.
  territorialId?: string;
  nivel?: 'pregrado' | 'posgrado';
}) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/revisar-componente`, data, { retries: 0 });
    const normalized = normalizeResult<any>(raw, null);
    const review = normalized.data?.review;
    // La confirmación de la firma exige la decisión devuelta por el backend.
    // Un éxito encolado sin conexión o una respuesta de otro componente no
    // acredita la revisión. Las decisiones territoriales devuelven una fila
    // por territorial/nivel en lugar de una subsección consolidada.
    const territorialReview = data.componente === 'academica_territorial' && review?.territorialId;
    if (normalized.success && (!review
      || review.componente !== data.componente
      || review.estado !== data.estado
      || (!territorialReview && review.subseccion !== data.subseccion))) {
      return {
        success: false,
        data: null,
        message: 'El servidor no confirmó el registro de la revisión. Recarga el PTA y verifica su estado antes de intentar nuevamente.',
      };
    }
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][revisarComponente] Error:', error);
    return {
      success: false,
      data: null,
      message: (error as any)?.message || 'Error al actualizar la revisión del componente',
    };
  }
}

export async function deletePTA(ptaId: string) {
  try {
    if (!getAppOnlineStatus()) throw new Error('Se necesita conexión para eliminar el PTA. Intente nuevamente cuando se restablezca.');
    const raw = await apiClient.delete<any>(`${PTA_BASE}/${ptaId}`, { retries: 0, skipErrorToast: true });
    const normalized = normalizeResult<any>(raw, null);
    const success = normalized.success && normalized.data?.deleted === true;
    return {
      success,
      data: normalized.data,
      message: success ? undefined : getApiErrorMessage(raw, 'No se pudo confirmar la eliminación del PTA. Intente nuevamente.'),
    };
  } catch (error) {
    console.error('[mfe-pta][deletePTA] Error:', error);
    return { success: false, data: null, message: getApiErrorMessage(error, 'Error al eliminar el PTA') };
  }
}

export async function guardarFirmaDigitalPTA(
  ptaId: string,
  firmaData: {
    hash: string;
    firmado_por: string;
    firmado_por_nombre: string;
    firmado_por_rol: string;
    certificado?: string;
    metadata?: any;
  },
) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/firma-digital`, firmaData);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][guardarFirmaDigitalPTA] Error:', error);
    return { success: false };
  }
}

export async function requestPTAFirmaDocenteCode(data: {
  ptaId?: string;
  docenteId: string;
  periodo?: string;
  etapaLabel?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/firma-docente/request-code`, data);
    const normalized = normalizeResult<any>(raw, null);
    return {
      ...asObject(raw),
      success: normalized.success,
      data: normalized.data,
    };
  } catch (error) {
    console.error('[mfe-pta][requestPTAFirmaDocenteCode] Error:', error);
    return { success: false, data: null };
  }
}

export async function requestPTAFirmaAprobadorCode(data: {
  ptaId?: string;
  userId: string;
  periodo?: string;
  etapaLabel?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/firma-aprobador/request-code`, data);
    const normalized = normalizeResult<any>(raw, null);
    return {
      ...asObject(raw),
      success: normalized.success,
      data: normalized.data,
    };
  } catch (error) {
    console.error('[mfe-pta][requestPTAFirmaAprobadorCode] Error:', error);
    return { success: false, data: null };
  }
}

export async function verifyPTAFirmaDocenteCode(data: {
  verificationId: string;
  code: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/firma-docente/verify-code`, data);
    const normalized = normalizeResult<any>(raw, null);
    return {
      ...asObject(raw),
      success: normalized.success,
      data: normalized.data,
    };
  } catch (error) {
    console.error('[mfe-pta][verifyPTAFirmaDocenteCode] Error:', error);
    return { success: false, data: null };
  }
}

export async function getAprobacionesJefatura(ptaId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/aprobaciones-jefatura`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getAprobacionesJefatura] Error:', error);
    return { success: false, data: null };
  }
}

export async function getPTAUserData(userId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/user-data/${encodeURIComponent(userId)}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getPTAUserData] Error:', error);
    return { success: false, data: null };
  }
}

export async function savePTAUserData(
  userId: string,
  data: {
    tags?: Record<string, Array<{ label: string; color: string }>>;
    notes?: Record<string, string>;
    pinned?: string[];
    priorityOrder?: string[];
  },
) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/user-data/${encodeURIComponent(userId)}`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][savePTAUserData] Error:', error);
    return { success: false };
  }
}

export async function getAllPtasConEvidencias(periodo?: string) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/evidencias/ptas`, periodo ? { periodo } : undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getAllPtasConEvidencias] Error:', error);
    return { success: false, data: [] };
  }
}

export async function revisarEvidenciaPTA(
  ptaId: string,
  evidenciaId: string,
  data: { decision: 'aprobado' | 'rechazado' | 'aprobada' | 'rechazada'; observaciones?: string; revisado_por?: string; comentario?: string },
) {
  try {
    const raw = await apiClient.patch<any>(`${PTA_BASE}/${ptaId}/evidencias/${evidenciaId}`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][revisarEvidenciaPTA] Error:', error);
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible guardar la decisión sobre el soporte.') };
  }
}

export async function getEvidenciasPTA(ptaId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/evidencias`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getEvidenciasPTA] Error:', error);
    return { success: false, data: [] };
  }
}

export async function uploadEvidenciaFile(ptaId: string, file: File) {
  try {
    const formData = new FormData();
    formData.append('file', file);
    const raw = await (apiClient as any).upload<any>(`${PTA_BASE}/${ptaId}/evidencias/upload`, formData);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][uploadEvidenciaFile] Error:', error);
    return { success: false, data: null };
  }
}

export async function registrarEvidenciaPTA(ptaId: string, payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/evidencias`, payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][registrarEvidenciaPTA] Error:', error);
    return { success: false, data: null };
  }
}

export async function eliminarEvidenciaPTA(ptaId: string, evidenciaId: string) {
  try {
    const raw = await apiClient.delete<any>(`${PTA_BASE}/${ptaId}/evidencias/${evidenciaId}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][eliminarEvidenciaPTA] Error:', error);
    return { success: false };
  }
}

export async function getSolicitudesPTA(estado?: string) {
  try {
    if (!getAppOnlineStatus()) throw new Error('Se necesita conexión para consultar las solicitudes y verificar su alcance.');
    const raw = await apiClient.get<any>(`${PTA_BASE}/solicitudes`, estado ? { estado } : undefined,
      { cache: 'no-store', skipErrorToast: true, retries: 0 });
    const normalized = normalizeResult<any[] | null>(raw, null);
    return { success: normalized.success && Array.isArray(normalized.data), data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getSolicitudesPTA] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getSolicitudesSNI(_filters?: any) {
  return getSolicitudesPTA('PENDIENTE_SNI');
}

export async function getSolicitudesSNPI(_filters?: any) {
  return getSolicitudesPTA('PENDIENTE_SNPI');
}

export async function resolverSolicitudSNI(_solicitudId: string, _data: any) {
  return resolverSolicitudPTA(_solicitudId, { ...(typeof _data === 'object' ? _data : {}), actorRol: 'SNI' });
}

export async function resolverSolicitudSNPI(_solicitudId: string, _data: any) {
  return resolverSolicitudPTA(_solicitudId, { ...(typeof _data === 'object' ? _data : {}), actorRol: 'SNPI' });
}

export async function resolverSolicitudPTA(
  solicitudId: string,
  data: {
    decision: 'aprobado' | 'denegado';
    motivo?: string;
    accion?: string;
    territorialNueva?: string;
    horasPtaOriginal?: number;
    horasPtaNuevo?: number;
    resueltoPor?: string;
    componentes?: string[];
  },
) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.patch<any>(`${PTA_BASE}/solicitudes/${solicitudId}/resolver`, data, { retries: 0 });
    const normalized = normalizeResult<any>(raw, null);
    if (normalized.success && (normalized.data?.id !== solicitudId || !normalized.data?.estado)) {
      return { success: false, message: 'El servidor no confirmó la resolución de la solicitud. Actualiza su estado antes de reintentar.' };
    }
    return { success: normalized.success, data: normalized.data };
  } catch (error: any) {
    console.error('[mfe-pta][resolverSolicitudPTA] Error:', error);
    return {
      success: false,
      message: error?.response?.data?.message || error?.message || 'No se pudo resolver la solicitud',
    };
  }
}

export async function getAuditoriaPTA(filters?: { periodo?: string; accion?: string }) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/auditoria`, filters || undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getAuditoriaPTA] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getDashboardKPIs(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/dashboard/kpis`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getDashboardKPIs] Error:', error);
    return { success: false, data: null };
  }
}

export async function getWorkflowAnalytics(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/workflow/analytics`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getWorkflowAnalytics] Error:', error);
    return { success: false, data: null };
  }
}

export async function getReporteNacional(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/reportes/nacional`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getReporteNacional] Error:', error);
    return { success: false, data: null };
  }
}

export async function getTerritorialDetalle(_territorialNombre: string, _periodo?: string) {
  try {
    const raw = await apiClient.get<any>(
      `${PTA_BASE}/territorial/${encodeURIComponent(_territorialNombre)}`,
      _periodo ? { periodo: _periodo } : undefined,
    );
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getTerritorialDetalle] Error:', error);
    return { success: false, data: null };
  }
}

export async function getDashboardDirectivo(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/dashboard/directivo`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getDashboardDirectivo] Error:', error);
    return { success: false, data: null };
  }
}

export async function getReporteSeguimiento(_filters?: any) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/reportes/seguimiento`, _filters || undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getReporteSeguimiento] Error:', error);
    return { success: false, data: null };
  }
}

export async function getRUNDDocente(_docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/rund/docente/${encodeURIComponent(_docenteId)}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.warn('[mfe-pta][getRUNDDocente] RUND no disponible (no crítico):', error instanceof Error ? error.message : error);
    return { success: false, data: null };
  }
}

export async function getRUNDResumen(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/rund/resumen`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getRUNDResumen] Error:', error);
    return { success: false, data: null };
  }
}

export async function calcularHorasPTA(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/catalogos/calcular-horas-programables`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.warn('[mfe-pta][calcularHorasPTA] Error:', error);
    return { success: false, data: null };
  }
}

export async function getOfertaAcademica(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/oferta-academica`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getOfertaAcademica] Error:', error);
    return { success: false, data: [] };
  }
}

export async function saveOfertaAcademica(_payload: any, _data?: any) {
  try {
    const body = _data === undefined ? _payload : { periodo: _payload, data: _data };
    const raw = await apiClient.post<any>(`${PTA_BASE}/oferta-academica`, body);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][saveOfertaAcademica] Error:', error);
    return { success: false, data: null };
  }
}

export async function getAsignacionesDocentes(_periodo?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/asignaciones-docentes`, _periodo ? { periodo: _periodo } : undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getAsignacionesDocentes] Error:', error);
    return { success: false, data: [] };
  }
}

export async function saveAsignacionDocente(_periodo: string, _data: any) {
  try {
    const body = typeof _data === 'object' && _data !== null ? { periodo: _periodo, ..._data } : { periodo: _periodo, data: _data };
    const raw = await apiClient.post<any>(`${PTA_BASE}/asignaciones-docentes`, body);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][saveAsignacionDocente] Error:', error);
    return { success: false, data: null };
  }
}

export async function generarPTAsMasivos(_periodo: string, _data: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/masivo/generar-ptas`, { periodo: _periodo, ...(_data || {}) });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][generarPTAsMasivos] Error:', error);
    return { success: false, data: null };
  }
}

export async function notificarDocentesMasivo(_periodo: string, _data: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/masivo/notificar-docentes`, { periodo: _periodo, ...(_data || {}) });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][notificarDocentesMasivo] Error:', error);
    return { success: false, data: null };
  }
}

export async function getSyncProgramasStatus() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/status`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getSyncProgramasStatus] Error:', error);
    return { success: false, data: null };
  }
}

export async function getSyncMappings() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/mappings`);
    const normalized = normalizeResult<any>(raw, {});
    return { success: normalized.success, data: normalized.data || {} };
  } catch (error) {
    console.error('[mfe-pta][getSyncMappings] Error:', error);
    return { success: false, data: {} };
  }
}

export async function saveSyncMapping(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/mappings`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][saveSyncMapping] Error:', error);
    return { success: false, data: null };
  }
}

export async function bulkImportAsignaturas(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/asignaturas/import`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][bulkImportAsignaturas] Error:', error);
    return { success: false, data: null };
  }
}

export async function getExportAsignaturasUrl() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/asignaturas/export-url`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getExportAsignaturasUrl] Error:', error);
    return { success: false, data: null };
  }
}

export async function getSyncAuditLog(_filters?: any) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/audit-log`, _filters || undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getSyncAuditLog] Error:', error);
    return { success: false, data: [] };
  }
}

export async function logSyncAuditEvent(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/audit-log`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][logSyncAuditEvent] Error:', error);
    return { success: false, data: null };
  }
}

export async function saveCustomAsignaturas(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/asignaturas/custom`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][saveCustomAsignaturas] Error:', error);
    return { success: false, data: null };
  }
}

export async function deleteCustomAsignatura(_id: string) {
  try {
    const raw = await apiClient.delete<any>(`${PTA_BASE}/sync/asignaturas/custom/${encodeURIComponent(_id)}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][deleteCustomAsignatura] Error:', error);
    return { success: false, data: null };
  }
}

export async function getSyncHealth() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/health`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getSyncHealth] Error:', error);
    return { success: false, data: null };
  }
}

export async function autoResolveSync() {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/auto-resolve`, undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][autoResolveSync] Error:', error);
    return { success: false, data: null };
  }
}

export async function validateSync() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/validate`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][validateSync] Error:', error);
    return { success: false, data: null };
  }
}

export async function getChangeAlerts() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/change-alerts`);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getChangeAlerts] Error:', error);
    return { success: false, data: [] };
  }
}

export async function dismissChangeAlerts(_ids: string[] | any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/change-alerts/dismiss`, { ids: _ids });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][dismissChangeAlerts] Error:', error);
    return { success: false, data: null };
  }
}

export async function getHealthHistory(_filters?: any) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/health/history`, _filters || undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getHealthHistory] Error:', error);
    return { success: false, data: [] };
  }
}

export async function getReconciliationPreview(_payload?: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/reconciliation/preview`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getReconciliationPreview] Error:', error);
    return { success: false, data: null };
  }
}

export async function applyReconciliation(_payload?: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/reconciliation/apply`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][applyReconciliation] Error:', error);
    return { success: false, data: null };
  }
}

export async function recordHealthHistory() {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/health/history`, undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][recordHealthHistory] Error:', error);
    return { success: false, data: null };
  }
}

export async function getPTANotificationPreferences(_userId?: string, _rol?: string) {
  try {
    const params: Record<string, string> = {};
    if (_userId) params.user_id = _userId;
    if (_rol) params.rol = _rol;
    const raw = await apiClient.get<any>(`${PTA_BASE}/notifications/preferences`, Object.keys(params).length ? params : undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][getPTANotificationPreferences] Error:', error);
    return { success: false, data: null };
  }
}

export async function savePTANotificationPreferences(_payload: any) {
  try {
    const raw = await apiClient.put<any>(`${PTA_BASE}/notifications/preferences`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][savePTANotificationPreferences] Error:', error);
    return { success: false, data: null };
  }
}

export async function getPTAUnifiedNotificationHistory(_filters?: any) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/notifications/history/unified`, _filters || undefined);
    const normalized = normalizeResult<any>(raw, null);
    const data = normalized.data as any;
    return { success: normalized.success, data: data ?? { notifications: [], stats: {} } };
  } catch (error) {
    console.error('[mfe-pta][getPTAUnifiedNotificationHistory] Error:', error);
    return { success: false, data: { notifications: [], stats: {} } };
  }
}

export async function getDismissedAlerts(_userId?: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/reportes/alertas-dismissed`, _userId ? { user_id: _userId } : undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getDismissedAlerts] Error:', error);
    return { success: false, data: [] };
  }
}

export async function saveDismissedAlerts(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/reportes/alertas-dismissed`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][saveDismissedAlerts] Error:', error);
    return { success: false, data: null };
  }
}

export async function getReportSchedules(_filters?: any) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/reportes/schedules`, _filters || undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getReportSchedules] Error:', error);
    return { success: false, data: [] };
  }
}

export async function saveReportSchedule(_payload: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/reportes/schedules`, _payload);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][saveReportSchedule] Error:', error);
    return { success: false, data: null };
  }
}

export async function deleteReportSchedule(_scheduleId: string) {
  try {
    const raw = await apiClient.delete<any>(`${PTA_BASE}/reportes/schedules/${encodeURIComponent(_scheduleId)}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][deleteReportSchedule] Error:', error);
    return { success: false, data: null };
  }
}

export async function toggleReportSchedule(_scheduleId: string, _enabled: boolean) {
  try {
    const raw = await apiClient.patch<any>(`${PTA_BASE}/reportes/schedules/${encodeURIComponent(_scheduleId)}/toggle`, {
      enabled: _enabled,
    });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][toggleReportSchedule] Error:', error);
    return { success: false, data: null };
  }
}

export async function executeScheduler(_payload?: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/reportes/scheduler/execute`, _payload || {});
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][executeScheduler] Error:', error);
    return { success: false, data: null };
  }
}

export async function executeSingleSchedule(_scheduleId: string) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/reportes/scheduler/execute/${encodeURIComponent(_scheduleId)}`, undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][executeSingleSchedule] Error:', error);
    return { success: false, data: null };
  }
}

export async function getSchedulerHistory(_filters?: any) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/reportes/scheduler/history`, _filters || undefined);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getSchedulerHistory] Error:', error);
    return { success: false, data: [] };
  }
}

export async function clearSchedulerHistory() {
  try {
    const raw = await apiClient.delete<any>(`${PTA_BASE}/reportes/scheduler/history`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][clearSchedulerHistory] Error:', error);
    return { success: false, data: null };
  }
}

export async function getPTASyncStatus(signal?: AbortSignal) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/sync/status`, undefined, { signal });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error: any) {
    if (error?.name !== 'AbortError') {
      console.warn('[mfe-pta][getPTASyncStatus] Error:', error?.message || error);
    }
    return { success: false, data: null, _networkError: true };
  }
}

export async function getPTARecentEvents(since?: string, docenteId?: string, signal?: AbortSignal) {
  try {
    const params: Record<string, string> = {};
    if (since) params.since = since;
    if (docenteId) params.docente_id = docenteId;
    const raw = await apiClient.get<any>(`${PTA_BASE}/events/recent`, params, { signal });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error: any) {
    if (error?.name !== 'AbortError') {
      console.warn('[mfe-pta][getPTARecentEvents] Error:', error?.message || error);
    }
    return { success: false, data: null };
  }
}

export async function markPTAEventsRead(eventIds: string[], sistema: 'backoffice' | 'portal') {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/events/mark-read`, {
      event_ids: eventIds,
      sistema,
    });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][markPTAEventsRead] Error:', error);
    return { success: false };
  }
}

export async function agregarComentarioConcertacion(
  ptaId: string,
  data: { autor: string; autor_rol: string; mensaje: string },
) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/concertacion/comentario`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][agregarComentarioConcertacion] Error:', error);
    return { success: false };
  }
}

export async function cerrarConcertacion(ptaId: string, data: any) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/concertacion/cerrar`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][cerrarConcertacion] Error:', error);
    return { success: false };
  }
}

export async function escalarConcertacion(ptaId: string, data: { motivo: string; escalado_por?: string }) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/concertacion/escalar`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][escalarConcertacion] Error:', error);
    return { success: false };
  }
}

export async function enviarAprobacionPTA(ptaId: string, data?: { enviado_por?: string }) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/enviar-aprobacion`, data || {});
    const normalized = normalizeResult<any>(raw, null);
    const flattened =
      normalized.data && typeof normalized.data === 'object' && !Array.isArray(normalized.data)
        ? normalized.data
        : {};
    return {
      ...asObject(raw),
      ...flattened,
      success: normalized.success,
      data: normalized.data,
    };
  } catch (error: any) {
    console.error('[mfe-pta][enviarAprobacionPTA] Error:', error);
    return { success: false, data: null, message: error?.message || 'Error al enviar el PTA' };
  }
}

export async function getMisSolicitudesPTA(docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/solicitudes/docente/${docenteId}`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any[] | null>(raw, null);
    const valid = normalized.success && Array.isArray(normalized.data);
    return { success: valid, data: valid ? normalized.data! : [] };
  } catch (error) {
    console.error('[mfe-pta][getMisSolicitudesPTA] Error:', error);
    return { success: false, data: [] };
  }
}

export async function marcarSolicitudLeida(solicitudId: string) {
  try {
    const raw = await apiClient.patch<any>(`${PTA_BASE}/solicitudes/${solicitudId}/leida`, undefined);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('[mfe-pta][marcarSolicitudLeida] Error:', error);
    return { success: false };
  }
}

export async function crearSolicitudPTA(payload: any) {
  try {
    const esEdicion = payload?.tipoSolicitud === 'edicion_componentes'
      || payload?.tipo_solicitud === 'edicion_componentes' || payload?.caso === 'edicion_pta';
    if (esEdicion) requireConnectionForDecision();
    const raw = await apiClient.post<any>(`${PTA_BASE}/solicitudes`, payload, esEdicion ? { retries: 0 } : undefined);
    const normalized = normalizeResult<any>(raw, null);
    if (esEdicion && normalized.success && (!normalized.data?.id
      || normalized.data.ptaId !== (payload.ptaId || payload.pta_id) || normalized.data.estado !== 'pendiente')) {
      return { success: false, data: null, message: 'El servidor no confirmó la solicitud de edición sobre este PTA. Consulta tus solicitudes antes de reintentar.' };
    }
    return { success: normalized.success, data: normalized.data, message: (raw as any)?.message };
  } catch (error: any) {
    console.error('[mfe-pta][crearSolicitudPTA] Error:', error);
    return {
      success: false,
      message: error?.response?.data?.message || error?.message || 'No se pudo crear la solicitud',
    };
  }
}

export async function uploadSolicitudFiles(files: File[]) {
  try {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }

    // Usamos `upload` del ApiClient (XMLHttpRequest) para multipart/form-data.
    const raw = await (apiClient as any).upload<any>(`${PTA_BASE}/solicitudes/upload`, formData);
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][uploadSolicitudFiles] Error:', error);
    return { success: false, data: [] };
  }
}

// --- MIGRADOS DESDE EL REPO ANTERIOR ---
export async function getPTAsPendientes() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/pendientes`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error in getPTAsPendientes:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoTiposVinculacion() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/tipos-vinculacion`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching tipos vinculacion:', error);
    return { success: false, data: [] };
  }
}

export async function calcularHorasProgramablesTipoVinculacion(data: {
  tipo_vinculacion: string;
  dedicacion: string;
  semanas_vinculacion?: number;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/catalogos/calcular-horas-programables`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error calculating horas programables:', error);
    return { success: false, data: null };
  }
}

export async function getCatalogoAulas() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/aulas`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching aulas:', error);
    return { success: false, data: [] };
  }
}

export async function getCatalogoEstadosCircular() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/catalogos/estados-circular`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching estados circular:', error);
    return { success: false, data: {} };
  }
}

export async function editarComponentesPorRevisor(ptaId: string, data: {
  actorId?: string;
  actorRol?: string;
  observaciones?: string;
  nuevos_totales?: {
    docencia?: number;
    investigacion?: number;
    extension?: number;
    complementarias?: number;
    academico_admin?: number;
  };
}) {
  try {
    const raw = await apiClient.patch<any>(`${PTA_BASE}/${ptaId}/componentes`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error in editarComponentesPorRevisor:', error);
    return { success: false };
  }
}

// ═══ Seed: Inicializar datos demo ═══════════════════════════════════

export async function sendPTAEmailNotification(data: {
  docente_id: string;
  docente_nombre?: string;
  evento: string;
  estado_nuevo: string;
  pta_id: string;
  actor?: string;
  mensaje?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/notifications/email`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error sending email notification:', error);
    return { success: false };
  }
}

export async function getPTABellNotifications(docenteId?: string, unreadOnly = false) {
  try {
    const params = new URLSearchParams();
    if (docenteId) params.set('docente_id', docenteId);
    if (unreadOnly) params.set('unread_only', 'true');
    const raw = await apiClient.get<any>(`${PTA_BASE}/notifications/bell?${params.toString()}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching bell notifications:', error);
    return { success: false, data: { notifications: [], total: 0, unread_count: 0 } };
  }
}

export async function markPTABellNotificationsRead(notificationIds: string[]) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/notifications/bell/mark-read`, { notification_ids: notificationIds });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error marking bell notifications read:', error);
    return { success: false };
  }
}

export async function getPTAEmailHistory(docenteId?: string) {
  try {
    const params = new URLSearchParams();
    if (docenteId) params.set('docente_id', docenteId);
    const raw = await apiClient.get<any>(`${PTA_BASE}/notifications/email/history?${params.toString()}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching email history:', error);
    return { success: false, data: { emails: [], total: 0 } };
  }
}

// ═══ Preferencias de Notificación ═══════════════════════════════════

export async function verificarFirmaDigitalPTA(certificadoId: string) {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/verificar/${encodeURIComponent(certificadoId)}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error verifying PTA firma digital:', error);
    return { success: false, data: null };
  }
}

export async function webhookProgramaChange(data: { event: string; programa_id?: string; programa_nombre?: string; actor?: string; periodo?: string }) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/sync/webhook/programa-change`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error in webhook:', error);
    return { success: false };
  }
}

export async function cargaMasivaDocentes(data: { registros: any[]; periodo: string }) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/carga-masiva/docentes`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error bulk loading docentes:', error);
    return { success: false };
  }
}

export async function getHistorialCargas() {
  try {
    const raw = await apiClient.get<any>(`${PTA_BASE}/carga-masiva/historial`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching carga historial:', error);
    return { success: false, data: [] };
  }
}

// ═══ Alertas: Persistencia de alertas descartadas ════════════════════

export async function solicitarAprobacionSNI(ptaId: string, data: {
  rol?: string; proyecto_nombre?: string; proyecto_codigo?: string;
  grupo?: string; horas_solicitadas: number; justificacion?: string;
  solicitado_por?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/solicitud-sni`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error creating SNI solicitud:', error);
    return { success: false };
  }
}

export async function solicitarAprobacionSNPI(ptaId: string, data: {
  direccion: string; actividades?: any[]; horas_solicitadas: number;
  justificacion?: string; solicitado_por?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/solicitud-snpi`, data);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error creating SNPI solicitud:', error);
    return { success: false };
  }
}

export async function getAlertasTemporalesPTA(periodo?: string) {
  try {
    const params = periodo ? `?periodo=${periodo}` : '';
    const raw = await apiClient.get<any>(`${PTA_BASE}/alertas-temporales${params}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching alertas temporales:', error);
    return { success: false, data: { alertas: [], total_alertas: 0 } };
  }
}

// ═══ Referencias Normativas — Tooltips (Circular 003) ════════════════

export async function getReferenciasNormativas(seccion?: string) {
  try {
    const params = seccion ? `?seccion=${seccion}` : '';
    const raw = await apiClient.get<any>(`${PTA_BASE}/referencias-normativas${params}`);
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error) {
    console.error('Error fetching referencias normativas:', error);
    return { success: false, data: {} };
  }
}

// ═══ Integración RUND ↔ PTA (Carpeta Digital, Obs. #5, §13.5) ═══════

export async function enviarPropuestaDocente(ptaId: string, observaciones: string) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/enviar-propuesta`, { observaciones });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function respuestaConcertacionDocente(ptaId: string, aceptaPropuesta: boolean, observaciones: string) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/${ptaId}/respuesta-docente`, { aceptaPropuesta, observaciones });
    const normalized = normalizeResult<any>(raw, null);
    return { success: normalized.success, data: normalized.data };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function syncRUNDDocuments(docenteId: string, documentos: any[]) {
  try {
    const raw = await apiClient.post<any>(`${PTA_BASE}/rund/docente/${docenteId}/sync-documents`, { documentos });
    return normalizeResult<any>(raw, null);
  } catch (error: any) {
    console.error('Error syncing RUND checklist with Carpeta Digital:', error);
    return { success: false };
  }
}

// ═══ Banco de Docentes ════════════════════════════════════════════════

const BD_BASE = `${SERVICE_BASE}/pta/banco-docentes`;

export type RundDeletionSelection = { ids: string[] } | { todosFiltrados: true; filters: Record<string, string>; excluirIds?: string[] };
export type RundDeletionPreview = { ids: string[]; fingerprint: string; total: number;
  registros: { id: string; nombre_completo: string; documento_identidad: string; periodo_carga: string | null }[] };
export async function previewRundDeletion(selection: RundDeletionSelection): Promise<RundDeletionPreview> {
  const raw = await apiClient.post<any>(`${BD_BASE}/eliminacion/previsualizar`, selection, { retries: 0, skipErrorToast: true });
  const result = normalizeResult<RundDeletionPreview | null>(raw, null);
  if (!result.success || !result.data) throw new Error('No fue posible revisar los registros seleccionados.');
  return result.data;
}
export async function confirmRundDeletion(preview: RundDeletionPreview, motivo: string): Promise<{ eliminados: number }> {
  const raw = await apiClient.post<any>(`${BD_BASE}/eliminacion/confirmar`, {
    ids: preview.ids, fingerprint: preview.fingerprint, motivo, confirmado: true,
  }, { retries: 0, skipErrorToast: true });
  const result = normalizeResult<{ eliminados: number } | null>(raw, null);
  if (!result.success || !result.data) throw new Error('No fue posible eliminar los registros.');
  return result.data;
}

export async function getBancoDocentes(filters?: {
  territorial?: string;
  dedicacion?: string;
  vinculacion?: string;
  estado?: string;
  search?: string;
  page?: number;
  limit?: number;
  periodoCarga?: string;
  convocatoria?: string;
  /** Planta o Cátedra. */
  clase?: string;
  /** HU 2424: EN_PRUEBA (vinculación Periodo de prueba) o PENDIENTE (año cumplido sin decisión del comité). */
  periodoPrueba?: string;
}) {
  try {
    // El backend devuelve { success, items:[...], total, pages } sin wrapper "data"
    // para que el apiClient no desenvuelva y descarte la paginación.
    const raw = await apiClient.get<any>(BD_BASE, filters);
    const r = raw && typeof raw === 'object' ? raw : {};
    const items = Array.isArray(r.items) ? r.items : (Array.isArray(r.data) ? r.data : (Array.isArray(raw) ? raw : []));
    return { success: true, data: { data: items, total: r.total ?? items.length, page: r.page ?? 1, pages: r.pages ?? 1 } };
  } catch (error) {
    console.error('[mfe-pta][getBancoDocentes] Error:', error);
    return { success: false, data: { data: [], total: 0, page: 1, limit: 50, pages: 1 } };
  }
}

export async function getBancoDocenteStats(filters?: { territorial?: string; dedicacion?: string; vinculacion?: string; estado?: string; periodoCarga?: string; convocatoria?: string; clase?: string; periodoPrueba?: string }) {
  try {
    const params = new URLSearchParams();
    if (filters?.territorial) params.set('territorial', filters.territorial);
    if (filters?.dedicacion) params.set('dedicacion', filters.dedicacion);
    if (filters?.vinculacion) params.set('vinculacion', filters.vinculacion);
    if (filters?.estado) params.set('estado', filters.estado);
    if (filters?.periodoCarga) params.set('periodoCarga', filters.periodoCarga);
    if (filters?.convocatoria) params.set('convocatoria', filters.convocatoria);
    if (filters?.clase) params.set('clase', filters.clase);
    if (filters?.periodoPrueba) params.set('periodoPrueba', filters.periodoPrueba);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const raw = await apiClient.get<any>(`${BD_BASE}/stats${qs}`, undefined, { cache: 'no-store' });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][getBancoDocenteStats] Error:', error);
    return { success: false, data: null };
  }
}

export async function getBancoDocenteById(id: string, periodoCarga?: string) {
  try {
    const raw = await apiClient.get<any>(
      `${BD_BASE}/${id}`,
      periodoCarga ? { periodoCarga } : undefined,
    );
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.warn('[mfe-pta][getBancoDocenteById] No encontrado o error al buscar docente:', error instanceof Error ? error.message : error);
    return { success: false, data: null };
  }
}

export async function getBancoDocenteCabezote(id: string, periodoCarga?: string) {
  try {
    const raw = await apiClient.get<any>(
      `${BD_BASE}/${encodeURIComponent(id)}/cabezote`,
      periodoCarga ? { periodoCarga } : undefined,
    );
    return normalizeResult<any>(raw, null);
  } catch {
    return { success: false, data: null };
  }
}

/** Consulta administrativa: el servidor aplica permiso funcional y alcance por componente. */
export async function getEvidenciasSeguimientoPTA(ptaId: string) {
  try {
    requireConnectionForDecision();
    const raw = await apiClient.get<any>(`${PTA_BASE}/${ptaId}/evidencias/seguimiento`, undefined, { cache: 'no-store' });
    const normalized = normalizeResult<any[]>(raw, []);
    return { success: normalized.success, data: Array.isArray(normalized.data) ? normalized.data : [] };
  } catch (error) {
    console.error('[mfe-pta][getEvidenciasSeguimientoPTA] Error:', error);
    return { success: false, data: [], message: getApiErrorMessage(error, 'No fue posible consultar los soportes autorizados.') };
  }
}

export async function createBancoDocente(body: any) {
  try {
    const raw = await apiClient.post<any>(BD_BASE, body);
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][createBancoDocente] Error:', error);
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible crear el docente.') };
  }
}

export async function updateBancoDocente(id: string, body: any) {
  try {
    const raw = await apiClient.put<any>(`${BD_BASE}/${id}`, body);
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][updateBancoDocente] Error:', error);
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible actualizar el docente.') };
  }
}

/** RUND-013 — Edita un solo dato de contacto desde el cabezote; el servidor valida y audita. */
export async function updateBancoDocenteContacto(id: string, body: {
  campo: 'CORREO_INSTITUCIONAL' | 'CORREO_ALTERNATIVO' | 'TELEFONO';
  valor: string;
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.patch<any>(`${BD_BASE}/${encodeURIComponent(id)}/contacto`, body, { retries: 0 });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible guardar el dato de contacto.') };
  }
}

export async function toggleBancoDocenteEstado(id: string, body: {
  estadoObjetivo: 'ACTIVO' | 'INACTIVO';
  justificacion: string;
  soporteId: string;
  actorId?: string;
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.put<any>(`${BD_BASE}/${id}/estado`, body);
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][toggleBancoDocenteEstado] Error:', error);
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible cambiar el estado del docente.') };
  }
}

/** HU 2424 — Decisión del Comité Docente sobre el periodo de prueba (solo GGP autorizado). */
export async function registrarDecisionPeriodoPrueba(id: string, body: {
  resultado: 'SUPERA' | 'NO_SUPERA';
  fechaComite: string;
  soporteId: string;
  motivo?: string;
  observacion?: string;
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${encodeURIComponent(id)}/periodo-prueba/decision`, body, { retries: 0 });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible registrar la decisión del comité.') };
  }
}

/** HU 2349 — Decisión del Comité Docente para la incorporación (Validado – Cumple → Apto para incorporación / Activo). */
export async function registrarDecisionComiteIncorporacion(id: string, body: {
  resultado: 'FAVORABLE' | 'NO_FAVORABLE';
  fechaComite: string;
  soporteId: string;
  motivo?: string;
  observacion?: string;
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${encodeURIComponent(id)}/ciclo/decision-comite`, body, { retries: 0 });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible registrar la decisión del comité.') };
  }
}

/** HU 2349 — Recategorización: solicitud, revisión de soportes y decisión del comité. */
export async function listarRecategorizacionesDocente(id: string, periodoCarga?: string) {
  try {
    const query = periodoCarga ? `?periodoCarga=${encodeURIComponent(periodoCarga)}` : '';
    const raw = await apiClient.get<any>(`${BD_BASE}/${encodeURIComponent(id)}/recategorizaciones${query}`, undefined, { cache: 'no-store' });
    return normalizeResult<any[]>(raw, []);
  } catch (error) {
    return { success: false, data: [], message: getApiErrorMessage(error, 'No fue posible consultar las recategorizaciones.') };
  }
}

export async function iniciarRecategorizacionDocente(id: string, body: {
  justificacion: string;
  propuesta: { escalafon: string; puntajeSalarial?: number | null };
  soporteIds: string[];
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${encodeURIComponent(id)}/recategorizaciones`, body, { retries: 0 });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible iniciar la recategorización.') };
  }
}

export async function revisarRecategorizacionDocente(id: string, recategorizacionId: string, body: {
  resultado: 'CUMPLE' | 'NO_CUMPLE';
  observacion?: string;
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${encodeURIComponent(id)}/recategorizaciones/${encodeURIComponent(recategorizacionId)}/revision`, body, { retries: 0 });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible registrar la revisión de los soportes.') };
  }
}

export async function decidirRecategorizacionDocente(id: string, recategorizacionId: string, body: {
  resultado: 'APROBADA' | 'RECHAZADA';
  fechaComite: string;
  soporteId: string;
  motivo?: string;
  periodoCarga?: string;
}) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${encodeURIComponent(id)}/recategorizaciones/${encodeURIComponent(recategorizacionId)}/decision`, body, { retries: 0 });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible registrar la decisión del comité.') };
  }
}

/** HU 2424 — Docentes con el año de prueba cumplido y sin decisión del comité (alerta del GGP). */
export async function getAlertasPeriodoPrueba(periodoCarga?: string) {
  try {
    const query = periodoCarga ? `?periodoCarga=${encodeURIComponent(periodoCarga)}` : '';
    const raw = await apiClient.get<any>(`${BD_BASE}/periodo-prueba/alertas${query}`, undefined, { cache: 'no-store' });
    return normalizeResult<{ total: number; items: Array<{ docente_id: string; nombre_completo: string; periodo_carga: string | null; inicio: string | null; cumplimiento: string | null; dias_vencido: number | null }> }>(raw, null);
  } catch (error) {
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible consultar las alertas de periodo de prueba.') };
  }
}

export type RundBulkWatch = {
  id: string;
  active: () => boolean;
  progress: (done: number, total: number, reconnecting: boolean) => void;
};

type BulkResponse = { success: boolean; data: any; tipo?: string; error?: string };
const bulkJobUrl = (id: string) => `${BD_BASE}/bulk/trabajos/${encodeURIComponent(id)}`;

export async function consultarCargaRund(watch: RundBulkWatch): Promise<BulkResponse> {
  let failures = 0;
  let done = 0;
  let total = 0;
  while (watch.active()) {
    try {
      const raw = await apiClient.get<any>(bulkJobUrl(watch.id), undefined,
        { cache: 'no-store', retries: 0, skipErrorToast: true });
      const job = normalizeResult<any>(raw, null).data;
      if (job?.id !== watch.id) throw new Error('Respuesta de carga incompleta.');
      if (job.estado === 'COMPLETADA' && job.resultado) return { success: true, data: job.resultado };
      if (job.estado === 'FALLIDA') return { success: false, data: null, error: job.message, tipo: job.tipo };
      if (!['PENDIENTE', 'PROCESANDO'].includes(job.estado)) throw new Error('Estado de carga desconocido.');
      failures = 0;
      done = job.procesadas;
      total = job.total;
    } catch (error: any) {
      const status = error?.status ?? error?.response?.status;
      if (++failures >= 4 || status === 401 || status === 403) {
        return { success: false, data: null, tipo: 'PENDIENTE',
          error: status === 401 || status === 403
            ? 'Revise su sesión y sus permisos para consultar la carga.'
            : 'No se pudo confirmar el resultado con PTA. Consulte el estado o la trazabilidad antes de volver a importar.' };
      }
    }
    if (!watch.active()) break;
    watch.progress(done, total, failures > 0);
    await new Promise(resolve => setTimeout(resolve, failures ? 1000 * 2 ** (failures - 1) : 1500));
  }
  return { success: false, data: null, tipo: 'CANCELADA', error: 'Consulta interrumpida.' };
}

export async function bulkUploadBancoDocentes(file: File, dryRun = false, omitErrors = false, periodoCarga?: string,
  convocatoria?: string, watch: RundBulkWatch = { id: rundBulkOperationId(), active: () => true, progress: () => {} }): Promise<BulkResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (convocatoria?.trim()) formData.append('convocatoria', convocatoria.trim());
  const query = new URLSearchParams();
  if (dryRun) query.append('dry_run', 'true');
  if (omitErrors) query.append('omit_errors', 'true');
  if (periodoCarga) query.append('periodo_carga', periodoCarga);
  try {
    const raw = await apiClient.upload<any>(`${bulkJobUrl(watch.id)}?${query}`, formData, { timeoutMs: 90000 });
    if (normalizeResult<any>(raw, null).data?.id !== watch.id) throw new Error('Sin confirmación de PTA.');
  } catch (error: any) {
    const status = error?.status ?? error?.response?.status;
    if ([400, 413, 422].includes(status)) {
      return { success: false, data: null, tipo: 'VALIDACION', error: status === 413
        ? 'El archivo supera el tamaño permitido por el servidor.' : getApiErrorMessage(error, 'Archivo inválido.') };
    }
    if ([401, 403, 409].includes(status)) {
      return { success: false, data: null, tipo: 'SERVICIO', error: getApiErrorMessage(error, 'No se pudo iniciar la carga.') };
    }
    // La respuesta pudo perderse después de guardar el archivo. No repetir el POST a ciegas.
    if (watch.active()) watch.progress(0, 0, true);
  }
  return consultarCargaRund(watch);
}

export async function getRundConvocatorias(periodoCarga: string): Promise<{ clave: string; nombre: string }[]> {
  const raw = await apiClient.get<any>(`${BD_BASE}/convocatorias`, { periodoCarga }, { cache: 'no-store', retries: 0, skipErrorToast: true });
  const response = normalizeResult<{ clave: string; nombre: string }[]>(raw, []);
  if (!response.success || !Array.isArray(response.data)) throw new Error('No fue posible consultar las convocatorias.');
  return response.data;
}

export async function getBancoDocentesBulkHistory(limit = 50) {
  try {
    const raw = await apiClient.get<any>(`${BD_BASE}/bulk/historial`, { limit });
    return normalizeResult<any[]>(raw, []);
  } catch (error) {
    console.error('[mfe-pta][getBancoDocentesBulkHistory] Error:', error);
    return { success: false, data: [], message: getApiErrorMessage(error, 'No fue posible consultar el historial de cargas.') };
  }
}

export interface RundRegistrationEvent {
  id: string; tipo: 'MASIVO' | 'INDIVIDUAL'; periodo: string | null; titulo: string; convocatoria?: string | null;
  responsable: string; estado: string; fecha: string; fechaFin: string;
  origen?: 'REGISTRO' | 'RECUPERACION_INFORMATIVA'; responsableRecuperacion?: string | null;
  resumen: { total?: number; creados?: number; actualizados?: number; sinCambios?: number; errores?: number; omitidos?: number; recuperados?: number };
  detalleCompleto: boolean;
}

export interface RundRegistrationHistoryPage {
  data: RundRegistrationEvent[]; total: number; page: number; limit: number; pages: number; accesoCompleto: boolean;
}

export interface RundRegistrationDetail {
  event: RundRegistrationEvent; registros: { nombre: string; documento_identidad: string | null; correo: string | null;
    periodo: string | null; resultado: string; fila: number | null; fecha?: string | null; observacion?: string | null }[];
  total: number; page: number; limit: number; pages: number; detalleCompleto: boolean; accesoCompleto: boolean;
}

export async function getRundRegistrationHistory(query: { periodoCarga?: string; convocatoria?: string; tipo?: string; search?: string; page?: number }) {
  const raw = await apiClient.get<any>(`${BD_BASE}/trazabilidad`, query, { cache: 'no-store', retries: 0, skipErrorToast: true });
  // A paginated page has its own `data` array; it must not be unwrapped again.
  const page = Array.isArray(raw?.data) ? raw : raw?.data;
  if (raw?.success === false || !page || !Array.isArray(page.data) || !Number.isFinite(page.total)) throw new Error('No fue posible consultar la trazabilidad.');
  return page as RundRegistrationHistoryPage;
}

export async function getRundRegistrationHistoryDetail(tipo: string, id: string, query: { periodoCarga?: string; sinPeriodo?: boolean; search?: string; page?: number }) {
  const raw = await apiClient.get<any>(`${BD_BASE}/trazabilidad/${encodeURIComponent(tipo)}/${encodeURIComponent(id)}`, query, { cache: 'no-store', retries: 0, skipErrorToast: true });
  const response = normalizeResult<RundRegistrationDetail | null>(raw, null);
  if (!response.success || !response.data?.event || !Array.isArray(response.data.registros)) throw new Error('No fue posible consultar las personas de esta operación.');
  return response.data;
}

/** REQ-RUND-F016 — fila del historial académico que el PTA escribe en el RUND (la cédula nunca viaja). */
export interface RundHistorialAcademicoItem {
  id: string; periodo: string; setup: string | null; territorial: string | null; programa: string;
  asignatura_codigo: string | null; asignatura: string; nucleo_tematico: string | null; actualizado: string;
}

export async function getRundHistorialAcademico(docenteId: string): Promise<RundHistorialAcademicoItem[]> {
  const raw = await apiClient.get<any>(`${BD_BASE}/${encodeURIComponent(docenteId)}/historial-academico`, undefined, { cache: 'no-store', retries: 0, skipErrorToast: true });
  const response = normalizeResult<RundHistorialAcademicoItem[] | null>(raw, null);
  if (!response.success || !Array.isArray(response.data)) throw new Error('No fue posible consultar el historial académico.');
  return response.data;
}

export async function downloadBancoDocentesBulkSupport(cargaId: string): Promise<Blob> {
  return apiClient.getBlob(`${BD_BASE}/bulk/${encodeURIComponent(cargaId)}/soporte`);
}

/** HU 1355 — filas rechazadas de una carga masiva ya guardada (para el reporte descargable del historial). */
export async function getBancoDocentesBulkErrors(cargaId: string): Promise<{ errores: any[]; disponible: boolean }> {
  const raw = await apiClient.get<any>(`${BD_BASE}/bulk/${encodeURIComponent(cargaId)}/errores`, undefined, { cache: 'no-store', retries: 0, skipErrorToast: true });
  const response = normalizeResult<any>(raw, null);
  if (!response.success || !response.data || !Array.isArray(response.data.errorDetails)) throw new Error('No fue posible consultar el reporte de errores.');
  return { errores: response.data.errorDetails, disponible: response.data.disponible !== false };
}

export async function exportBancoDocentes(): Promise<Blob> {
  const baseUrl = (apiClient as any).baseURL || '';
  const res = await fetch(`${baseUrl}${BD_BASE}/export`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Error al exportar');
  return res.blob();
}

export async function downloadBancoDocentesTemplate(): Promise<Blob> {
  const baseUrl = (apiClient as any).baseURL || '';
  const res = await fetch(`${baseUrl}${BD_BASE}/template`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Plantilla no disponible');
  return res.blob();
}

// ═══ RUND — Aprobación por bloques (BR-038..BR-061) ═══════════════════

/** BR-044 — Obtener estados de aprobación por bloque */
export async function getRundBloques(docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${BD_BASE}/${docenteId}/bloques`);
    return normalizeResult<any[]>(raw, []);
  } catch (error) {
    console.error('[mfe-pta][getRundBloques] Error:', error);
    return { success: false, data: [] };
  }
}

/** BR-059 — Obtener tarjeta RUND completa (bloques + soportes + semáforo) */
export async function getTarjetaRUND(docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${BD_BASE}/${docenteId}/tarjeta-rund`);
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][getTarjetaRUND] Error:', error);
    return { success: false, data: null };
  }
}

/** Aprobar un bloque con permiso de revisión o administración RUND. */
export async function aprobarRundBloque(docenteId: string, bloque: string, aprobadorId: string, blockVersion?: number) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${docenteId}/bloques/${bloque}/aprobar`, { aprobadorId, blockVersion });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][aprobarRundBloque] Error:', error);
    return { success: false, data: null };
  }
}

/** BR-045 — Devolver un bloque con observación obligatoria */
export async function devolverRundBloque(docenteId: string, bloque: string, aprobadorId: string, observacion: string, blockVersion?: number) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/${docenteId}/bloques/${bloque}/devolver`, { aprobadorId, observacion, blockVersion });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][devolverRundBloque] Error:', error);
    return { success: false, data: null };
  }
}

/** BR-039 — Vincular un soporte a un bloque */
export async function vincularRundSoporte(docenteId: string, bloque: string, data: {
  tipoSoporte: string;
  documentoCarpetaId?: string;
  nombreArchivo?: string;
  fechaVencimiento?: string;
  cargadoPor?: string;
  autogestionToken?: string;
}, file?: File) {
  try {
    if (file) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('tipoSoporte', data.tipoSoporte);
      if (data.documentoCarpetaId) formData.append('documentoCarpetaId', data.documentoCarpetaId);
      if (data.nombreArchivo) formData.append('nombreArchivo', data.nombreArchivo);
      if (data.fechaVencimiento) formData.append('fechaVencimiento', data.fechaVencimiento);
      if (data.cargadoPor) formData.append('cargadoPor', data.cargadoPor);
      if (data.autogestionToken) formData.append('autogestionToken', data.autogestionToken);
      
      const suffix = data.autogestionToken ? '/autogestion' : '';
      const raw = await (apiClient as any).upload<any>(`${BD_BASE}/${docenteId}/bloques/${bloque}/soportes${suffix}`, formData);
      return normalizeResult<any>(raw, null);
    } else {
      const raw = await apiClient.post<any>(`${BD_BASE}/${docenteId}/bloques/${bloque}/soportes`, data);
      return normalizeResult<any>(raw, null);
    }
  } catch (error) {
    console.error('[mfe-pta][vincularRundSoporte] Error:', error);
    return { success: false, data: null, message: getApiErrorMessage(error, 'No fue posible cargar el soporte documental.') };
  }
}

/** BR-052 — Validar unicidad de documento y correo */
export async function validarUnicidadRund(documentNumber: string, correoInstitucional: string, excludeDocenteId?: string) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/validar-unicidad`, { documentNumber, correoInstitucional, excludeDocenteId });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][validarUnicidadRund] Error:', error);
    return { success: false, data: null };
  }
}

/** BR-053 — Detectar posible duplicado */
export async function detectarDuplicadoRund(nombreCompleto: string, fechaNacimiento: string) {
  try {
    const raw = await apiClient.post<any>(`${BD_BASE}/detectar-duplicado`, { nombreCompleto, fechaNacimiento });
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][detectarDuplicadoRund] Error:', error);
    return { success: false, data: null };
  }
}

/** BR-047 — Verificar activación */
export async function verificarActivacionRund(docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${BD_BASE}/${docenteId}/activacion`);
    return normalizeResult<any>(raw, null);
  } catch (error) {
    console.error('[mfe-pta][verificarActivacionRund] Error:', error);
    return { success: false, data: null };
  }
}

/** BR-055 — Soportes próximos a vencer */
export async function getSoportesProximosVencer(dias = 30) {
  try {
    const raw = await apiClient.get<any>(`${BD_BASE}/soportes/proximos-vencer`, { dias: String(dias) });
    return normalizeResult<any[]>(raw, []);
  } catch (error) {
    console.error('[mfe-pta][getSoportesProximosVencer] Error:', error);
    return { success: false, data: [] };
  }
}



/**
 * BR-056 — Obtener historial de auditoría inmutable de un docente.
 */
export async function getAuditoriaRUND(docenteId: string) {
  try {
    const raw = await apiClient.get<any>(`${BD_BASE}/${docenteId}/auditoria`);
    return normalizeResult<any[]>(raw, []);
  } catch (error) {
    console.error('[mfe-pta][getAuditoriaRUND] Error:', error);
    return { success: false, data: [] };
  }
}

// ═══ Solicitudes PTA — Segundo PTA ═══════════════════════════════════

