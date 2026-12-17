/**
 * Disciplinary Service
 * Servicio para gestion de control disciplinario interno
 *
 * Nota: Todos los endpoints van al servicio 'control-disciplinario' del API Gateway
 * URL: /control-disciplinario/api/v1/* -> internal-disciplinary-control-service:3005/*
 */

import { apiClient, type UploadRequestOptions } from './apiClient';
import { authService } from './authService';
import { API_MODE, MICROSERVICE_URLS, buildApiUrl, getServiceUrl } from '../../config/environment';

// Prefijo del servicio en el API Gateway
// Nueva estructura: /{service}/api/v{version}/{path}
const SERVICE_PREFIX = '/control-disciplinario/api/v1';

// ============================================================================
// TIPOS Y DTOs
// ============================================================================

export interface DisciplinaryNews {
    id: string;
    radicado: string;
    origen: 'ANONIMO' | 'QUEJOSO' | 'OFICIO' | 'REMISION';
    fechaQueja?: string;
    fechaRecepcion?: string;
    fechaHechos?: string;
    territorial: string;
    dependenciaDenunciado: string;
    hechos: string;
    conductas?: string[];
    adjuntos?: string[];
    denunciante?: {
        nombre: string;
        email?: string;
        telefono?: string;
        direccion?: string;
        cargo?: string;
        cedula?: string;
        documento?: string;
        dependencia?: string;
        entidad?: string;
    };
    disciplinable?: {
        nombre: string;
        cargo: string;
        cedula?: string;
        documento?: string;
        email?: string;
        telefono?: string;
        dependencia?: string;
    };
    estado: 'RADICADA' | 'EN_VALORACION' | 'ASIGNADA' | 'DEVUELTA';
    kanbanStage?: string;
    createdAt: string;
    updatedAt: string;
    historialAuditoria?: {
        id: string;
        tipo: string;
        usuario: string;
        fecha: string;
        observaciones?: string;
    }[];
}

// ... (other interfaces remain similar, can refine DisciplinaryProcess if needed)

// export interface CreateNewsDto {
//     origen: string; // Must be: 'ANONIMO' | 'QUEJOSO' | 'OFICIO' | 'REMISION'
//     territorial: string;
//     dependenciaDenunciado: string;
//     hechos: string;
//     denunciante: string; // JSON Stringified single object
//     disciplinable: string; // JSON Stringified single object
//     // Backend generates these automatically, don't send:
//     // radicado, fechaRecepcion, estado, observaciones
// }

export interface DisciplinaryNewsProcess {
     id: string;
     newsId: string;
     processId: string;
     fechaAsociacion: string;
     justificacion?: string;
     createdAt: string;
     updatedAt: string;
     news?: DisciplinaryNews;
     process?: DisciplinaryProcess;
}

// ==================== SOLICITUDES DE REASIGNACIÓN ====================

export interface CreateReassignmentRequestDto {
  processId: string;
  newProfessionalId: string;
  justification: string;
  priority?: 'NORMAL' | 'URGENTE';
  requestedBy: string;
  requestedById?: string;
}

export interface ApproveReassignmentRequestDto {
  approved: boolean;
  jefeObservations?: string;
  rejectionReason?: string;
  resolvedBy: string;
  resolvedById?: string;
}

export interface DisciplinaryProcessReassignmentRequest {
  id: string;
  processId: string;
  currentProfessionalId: string;
  newProfessionalId: string;
  justification: string;
  priority: 'NORMAL' | 'URGENTE';
  status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  jefeObservations?: string;
  rejectionReason?: string;
  resolvedAt?: string;
  requestedBy: string;
  requestedById?: string;
  createdAt: string;
  updatedAt: string;
  process?: DisciplinaryProcess;
  currentProfessional?: any;
  newProfessional?: any;
}

export interface DisciplinaryProcess {
      id: string;
      radicadoProceso: string;
      etapaActual: string; // Now stores the stage name from configuration
      kanbanStage?: string;
      kanbanNotice?: string;
      estado: 'ACTIVO' | 'SUSPENDIDO' | 'ARCHIVADO' | 'PRESCRITO';
      abogadoAsignadoId: string;
      abogadoAsignadoNombre: string;
      fechaPrescripcion: string;
      fechaVencimientoEtapa: string;
      news: DisciplinaryNews;
      createdAt: string;
      updatedAt: string;
      evidence?: any[];
      // Estadísticas dinámicas
      draftsCount?: number;
      documentsCount?: number;
      timePercentage?: number;
      diasHabilesRestantes?: number | null;
      actuacionesCount?: number;
      ultimaActuacion?: string | null;
      ultimaActuacionFecha?: string | null;
      tasksCount?: number;
      completedTasksCount?: number;
      pendingTasksCount?: number;
      notesCount?: number;
}

export interface ProcessStatistics {
    draftsCount: number;
    documentsCount: number;
    timePercentage: number;
}

export interface DisciplinaryProcessActuacion {
    id: string;
    processId: string | null;
    newsId?: string | null;
    tipo: string;
    etapa?: string | null;
    descripcion: string;
    responsableNombre: string;
    fechaActuacion: string;
    observaciones?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CreateDisciplinaryProcessActuacionDto {
    tipo: string;
    etapa?: string;
    descripcion: string;
    responsableNombre: string;
    fechaActuacion: string;
    observaciones?: string;
}

export interface DisciplinaryProcessTask {
    id: string;
    processId: string;
    titulo: string;
    descripcion?: string | null;
    prioridad: 'alta' | 'media' | 'baja';
    etapa?: string | null;
    responsableNombre?: string | null;
    fechaVencimiento: string;
    completada: boolean;
    fechaCompletada?: string | null;
    observaciones?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CreateDisciplinaryProcessTaskDto {
    titulo: string;
    descripcion?: string;
    prioridad: 'alta' | 'media' | 'baja';
    etapa?: string;
    responsableNombre?: string;
    fechaVencimiento: string;
    observaciones?: string;
}

export interface DisciplinaryProcessNote {
    id: string;
    processId: string;
    texto: string;
    etapa?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CreateDisciplinaryProcessNoteDto {
    texto: string;
    etapa?: string;
}

export interface LegalAuto {
    id: string;
    tipo: string;
    contenido: string;
    estado: 'BORRADOR' | 'REVISION_JEFE' | 'APROBADO' | 'FIRMADO' | 'DEVUELTO' | 'NOTIFICADO';
    firmaUrl?: string;
    numero?: string;
    documentUrl?: string;
    documentName?: string;
    documentType?: string;
    documentSize?: number;
    comentarios?: string;
    currentVersion?: number;
    processId: string;
    process?: DisciplinaryProcess;
    createdAt: string;
}

// Tipo para configuración de autos
export interface AutoConfiguration {
    id: string;
    tipo: string;
    nombre: string;
    estado: string;
    plantilla?: string;
    stage: string | null;
    orden: number;
    createdAt: string;
    updatedAt: string;
    // Campos de plantilla
    nombre_plantilla?: string;
    descripcion_plantilla?: string;
    version_plantilla?: string;
    estado_plantilla?: string;
}

export interface AutoConfigurationUsageProcess {
    processId: string;
    radicadoProceso: string;
    estado: string;
    etapaActual: string;
    abogadoAsignadoNombre?: string | null;
    autosCount: number;
    ultimoAutoCreadoAt?: string | null;
    autoStates: AutoConfigurationUsageState[];
}

export interface AutoConfigurationUsageState {
    status: string;
    count: number;
}

export interface AutoConfigurationDeletionImpact {
    autoConfigurationId: string;
    autoTipo: string;
    autoNombre: string;
    canDelete: boolean;
    activeProcessesCount: number;
    historicalProcessesCount: number;
    activeProcesses: AutoConfigurationUsageProcess[];
}

// DTO para crear configuración de auto
export interface CreateAutoConfigurationDto {
    tipo: string;
    nombre: string;
    estado?: 'activo' | 'inactivo';
    plantilla?: string;
    stage?: string;
    orden?: number;
}

// DTO para actualizar configuración de auto
export interface UpdateAutoConfigurationDto {
    tipo?: string;
    nombre?: string;
    estado?: 'activo' | 'inactivo';
    plantilla?: string;
    stage?: string;
    orden?: number;
    // Campos de plantilla
    nombre_plantilla?: string;
    descripcion_plantilla?: string;
    version_plantilla?: string;
    estado_plantilla?: string;
}

// ==================== CONFIGURACIÓN DE OFICIOS ====================

// Tipo para configuración de oficios
export interface OficioConfiguration {
    id: string;
    tipo: string;
    nombre: string;
    codigo: string;
    descripcion: string;
    estado: string;
    plantilla?: string;
    stage: string | null;
    orden: number;
    createdAt: string;
    updatedAt: string;
    // Campos de plantilla
    nombre_plantilla?: string;
    descripcion_plantilla?: string;
    version_plantilla?: string;
    estado_plantilla?: string;
}

// DTO para crear configuración de oficio
export interface CreateOficioConfigurationDto {
    tipo: string;
    nombre: string;
    codigo: string;
    descripcion?: string;
    estado?: 'activo' | 'inactivo';
    plantilla?: string;
    stage?: string;
    orden?: number;
}

// DTO para actualizar configuración de oficio
export interface UpdateOficioConfigurationDto {
    tipo?: string;
    nombre?: string;
    codigo?: string;
    descripcion?: string;
    estado?: 'activo' | 'inactivo';
    plantilla?: string;
    stage?: string;
    orden?: number;
    // Campos de plantilla
    nombre_plantilla?: string;
    descripcion_plantilla?: string;
    version_plantilla?: string;
    estado_plantilla?: string;
}

// ==================== CONFIGURACIÓN DE ACTAS ====================

// Tipo para configuración de actas
export interface ActaConfiguration {
    id: string;
    tipo: string;
    nombre: string;
    codigo: string;
    descripcion: string;
    estado: string;
    plantilla?: string;
    stage: string | null;
    orden: number;
    createdAt: string;
    updatedAt: string;
    // Campos de plantilla
    nombre_plantilla?: string;
    descripcion_plantilla?: string;
    version_plantilla?: string;
    estado_plantilla?: string;
}

// DTO para crear configuración de acta
export interface CreateActaConfigurationDto {
    tipo: string;
    nombre: string;
    codigo?: string;
    descripcion?: string;
    estado?: 'activo' | 'inactivo';
    plantilla?: string;
    stage?: string;
    orden?: number;
}

// DTO para actualizar configuración de acta
export interface UpdateActaConfigurationDto {
    tipo?: string;
    nombre?: string;
    codigo?: string;
    descripcion?: string;
    estado?: 'activo' | 'inactivo';
    plantilla?: string;
    stage?: string;
    orden?: number;
    // Campos de plantilla
    nombre_plantilla?: string;
    descripcion_plantilla?: string;
    version_plantilla?: string;
    estado_plantilla?: string;
}

export interface CreateNewsDto {
    origen: string;
    fechaQueja?: string;
    fechaHechos?: string;
    territorial: string;
    dependenciaDenunciado: string;
    hechos: string;
    conducta: string;
    conductas?: string[];
    adjuntos?: string[];
    denunciante: any;
    disciplinable: any;
}

export interface AssignProcessDto {
    newsId: string;
    abogadoId: string;
    abogadoNombre: string;
}

export interface CreateAutoDto {
    processId: string;
    tipoAuto: string;
    autoConfigurationId?: string;
    contenidoHtml: string;
    comentarios?: string;
    numero?: string;
    documentUrl?: string;
    documentName?: string;
    documentType?: string;
    documentSize?: number;
    etapaDestino?: string;
    prorrogaMeses?: number;
}

export interface DocumentoExpediente {
    id: string;
    url: string;
    filename: string;
    description: string;
    fileType: string;
    fileSize: number;
    createdAt: string;
    processId: string;
}

// ============================================================================
// SERVICIO
// ============================================================================

class DisciplinaryService {
    private formatExpedienteFileSize(bytes: number): string {
        if (bytes >= 1024 * 1024) {
            return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
        }

        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    private mapAutoToExpedienteDocumento(auto: any, processId: string): any {
        const sizeBytes = auto.documentSize || new TextEncoder().encode(auto.contenido || '').length;
        const tamano = this.formatExpedienteFileSize(sizeBytes);

        return {
            id: auto.id,
            nombre: `${auto.tipo || 'Auto'} ${auto.numero || ''}`.trim(),
            archivoNombre: auto.documentName || `Auto-${auto.numero || 'borrador'}.${auto.documentUrl ? 'pdf' : 'html'}`,
            tipo: 'auto',
            etapa: auto.process?.etapaActual || auto.process?.currentKanbanStage || auto.etapaDestino || 'Sin etapa',
            version: auto.currentVersion || 1,
            tamano,
            tamaño: tamano,
            fechaCarga: auto.createdAt || new Date().toISOString(),
            usuarioCarga: auto.createdBy || 'Sistema',
            descripcion: auto.comentarios || '',
            url: auto.documentUrl || null,
            urlExterna: null,
            downloadUrl: auto.documentUrl || `/disciplinary-autos/${auto.id}/pdf`,
            processId,
            fileType: auto.documentUrl ? (auto.documentType || 'application/pdf') : 'text/html',
            fileSize: auto.documentSize || sizeBytes,
            versiones: [
                {
                    numero: auto.currentVersion || 1,
                    fecha: auto.updatedAt || auto.createdAt || new Date().toISOString(),
                    usuario: auto.createdBy || 'Sistema',
                    cambios: 'Versión actual',
                    tamaño: tamano,
                    downloadUrl: auto.documentUrl || `/disciplinary-autos/${auto.id}/pdf`,
                },
            ],
            metadatos: {
                firmado: auto.estado === 'FIRMADO' || auto.estado === 'NOTIFICADO',
                notificado: auto.estado === 'NOTIFICADO',
                esAutoDigital: true,
                estado: auto.estado,
                tipoAuto: auto.tipo,
                numero: auto.numero,
            },
        };
    }

    // --- NOTICIAS ---

    async radicarNoticia(data: CreateNewsDto, files?: File[]): Promise<DisciplinaryNews> {
        const formData = new FormData();
        // Solo enviar campos que acepta el DTO del backend
        formData.append('origen', data.origen);
        formData.append('territorial', data.territorial);
        formData.append('dependenciaDenunciado', data.dependenciaDenunciado);
        formData.append('hechos', data.hechos);
        formData.append('denunciante', JSON.stringify(data.denunciante));
        formData.append('disciplinable', JSON.stringify(data.disciplinable));
        formData.append('conducta', data.conducta);
        if (data.fechaHechos) {
            // Normalizar siempre a ISO 8601 completo para que el DTO del backend lo acepte
            const fh = data.fechaHechos;
            const isoValue = fh.includes('T') ? fh : new Date(fh + 'T00:00:00.000Z').toISOString();
            formData.append('fechaHechos', isoValue);
        }

// ✅ FIX CRÍTICO - fechaQueja (la que faltaba en esta copia local)
const fechaQuejaRaw = data.fechaQueja || (data as any).fechaRecepcion;
if (fechaQuejaRaw) {
    const dateOnly = typeof fechaQuejaRaw === 'string' && fechaQuejaRaw.includes('T')
        ? fechaQuejaRaw.split('T')[0]
        : fechaQuejaRaw;
    formData.append('fechaQueja', dateOnly as string);
    console.log('[MFE radicarNoticia] → Appending fechaQueja:', dateOnly);
} else {
    console.warn('[MFE radicarNoticia] → NO hay fechaQueja en el data');
}

        if (data.adjuntos && data.adjuntos.length > 0) {
            formData.append('adjuntos', JSON.stringify(data.adjuntos));
        }

        // Archivos con el campo correcto que espera el backend
        if (files && files.length > 0) {
            files.forEach((file) => {
                formData.append('files', file); // Backend usa 'files', no 'adjuntos'
            });
        }

        return apiClient.post<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news`, formData);
    }

    async updateNoticia(id: string, data: {
        origen?: string;
        territorial?: string;
        dependenciaDenunciado?: string;
        hechos?: string;
        conducta?: string;
        denunciante?: any;
        denunciantes?: any;
        disciplinable?: any;
        disciplinables?: any;
        conductas?: string[];
        fechaHechos?: string | null;
        fechaQueja?: string;
        usuario?: string;
        adjuntosParaEliminar?: string[];
        archivosAdjuntos?: File[];
    }): Promise<DisciplinaryNews> {
        const hasFileChanges =
            (data.archivosAdjuntos && data.archivosAdjuntos.length > 0) ||
            (data.adjuntosParaEliminar && data.adjuntosParaEliminar.length > 0);

        if (!hasFileChanges) {
            const { archivosAdjuntos, adjuntosParaEliminar, ...jsonData } = data;
            return apiClient.put<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}`, jsonData);
        }

        const formData = new FormData();

        if (data.origen) formData.append('origen', data.origen);
        if (data.territorial) formData.append('territorial', data.territorial);
        if (data.dependenciaDenunciado) formData.append('dependenciaDenunciado', data.dependenciaDenunciado);
        if (data.hechos) formData.append('hechos', data.hechos);
        if (data.conducta) formData.append('conducta', data.conducta);
        if (data.fechaHechos) formData.append('fechaHechos', data.fechaHechos);
        if (data.fechaQueja) formData.append('fechaQueja', data.fechaQueja);
        if (data.usuario) formData.append('usuario', data.usuario);
        if (data.conductas) formData.append('conductas', JSON.stringify(data.conductas));
        if (data.denunciante) formData.append('denunciante', JSON.stringify(data.denunciante));
        if (data.denunciantes) formData.append('denunciantes', JSON.stringify(data.denunciantes));
        if (data.disciplinable) formData.append('disciplinable', JSON.stringify(data.disciplinable));
        if (data.disciplinables) formData.append('disciplinables', JSON.stringify(data.disciplinables));
        if (data.adjuntosParaEliminar && data.adjuntosParaEliminar.length > 0) {
            formData.append('adjuntosParaEliminar', JSON.stringify(data.adjuntosParaEliminar));
        }
        if (data.archivosAdjuntos && data.archivosAdjuntos.length > 0) {
            data.archivosAdjuntos.forEach((file) => {
                formData.append('files', file);
            });
        }

        return apiClient.put<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}`, formData);
    }

    async getNoticiasPendientes(): Promise<DisciplinaryNews[]> {
        return apiClient.get<DisciplinaryNews[]>(`${SERVICE_PREFIX}/disciplinary-news/pending-assignment`);
    }

    async getAllNoticias(): Promise<DisciplinaryNews[]> {
        return apiClient.get<DisciplinaryNews[]>(`${SERVICE_PREFIX}/disciplinary-news`);
    }

    async getNoticiaById(id: string): Promise<DisciplinaryNews> {
        return apiClient.get<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}`);
    }

    async getActuacionesNoticia(newsId: string): Promise<DisciplinaryProcessActuacion[]> {
        return apiClient.get<DisciplinaryProcessActuacion[]>(
            `${SERVICE_PREFIX}/disciplinary-news/${newsId}/actuaciones`
        );
    }

    async createActuacionNoticia(
        newsId: string,
        data: CreateDisciplinaryProcessActuacionDto
    ): Promise<DisciplinaryProcessActuacion> {
        return apiClient.post<DisciplinaryProcessActuacion>(
            `${SERVICE_PREFIX}/disciplinary-news/${newsId}/actuaciones`,
            data
        );
    }

    async archiveNews(id: string, reason: string): Promise<DisciplinaryNews> {
        return apiClient.patch<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}/archive`, { reason });
    }

    async restoreNews(id: string): Promise<DisciplinaryNews> {
        return apiClient.patch<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}/restore`, {});
    }

    async deleteNews(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-news/${id}`);
    }

    /**
     * Obtiene las noticias asociadas a los procesos de un profesional específico
     */
    async getMisNoticias(profesionalId: string): Promise<DisciplinaryNews[]> {
        return apiClient.get<DisciplinaryNews[]>(`${SERVICE_PREFIX}/disciplinary-news/my-news`, { profesionalId });
    }

    async returnNews(id: string, observaciones: string): Promise<DisciplinaryNews> {
        return apiClient.patch<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}/return`, { observaciones });
    }

    async resubmitNews(id: string, observaciones?: string): Promise<DisciplinaryNews> {
        return apiClient.patch<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}/resubmit`, { observaciones });
    }

    async updateNewsKanban(id: string, kanbanStage: string): Promise<DisciplinaryNews> {
        return apiClient.patch<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}/kanban`, { kanbanStage });
    }

    async changeNewsStatus(id: string, newStatus: string): Promise<DisciplinaryNews> {
        return apiClient.patch<DisciplinaryNews>(`${SERVICE_PREFIX}/disciplinary-news/${id}/status`, { status: newStatus });
    }

    /**
     * Remitir noticia por competencia a otra entidad
     * Envía un correo con la información de la noticia a la entidad destinataria
     */
    async remitirPorCompetencia(data: {
        newsId: string;
        radicado?: string;
        emailDestinatario: string;
        entidadDestino: string;
        justificacion: string;
        usuarioRemision?: string;
    }): Promise<{
        success: boolean;
        message: string;
        newsId: string;
        emailEnviado: string;
        fechaRemision: Date;
    }> {
        return apiClient.post<{
            success: boolean;
            message: string;
            newsId: string;
            emailEnviado: string;
            fechaRemision: Date;
        }>(`${SERVICE_PREFIX}/disciplinary-processes/remitir-competencia`, data);
    }



    // --- PROCESOS ---

    async getAllProcesos(): Promise<DisciplinaryProcess[]> {
        return apiClient.get<DisciplinaryProcess[]>(`${SERVICE_PREFIX}/disciplinary-processes`);
    }

    async getAutosByProceso(processId: string): Promise<any[]> {
        return apiClient.get<any[]>(`${SERVICE_PREFIX}/disciplinary-autos/by-process/${processId}`);
    }

    async getMisProcesos(abogadoId: string): Promise<DisciplinaryProcess[]> {
        return apiClient.get<DisciplinaryProcess[]>(`${SERVICE_PREFIX}/disciplinary-processes/my-processes`, { abogadoId });
    }

    async getActuacionesProceso(processId: string): Promise<DisciplinaryProcessActuacion[]> {
        return apiClient.get<DisciplinaryProcessActuacion[]>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/actuaciones`
        );
    }

    async createActuacionProceso(
        processId: string,
        data: CreateDisciplinaryProcessActuacionDto
    ): Promise<DisciplinaryProcessActuacion> {
        return apiClient.post<DisciplinaryProcessActuacion>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/actuaciones`,
            data
        );
    }

    async getTareasProceso(processId: string): Promise<DisciplinaryProcessTask[]> {
        return apiClient.get<DisciplinaryProcessTask[]>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/tasks`
        );
    }

    async createTareaProceso(
        processId: string,
        data: CreateDisciplinaryProcessTaskDto
    ): Promise<DisciplinaryProcessTask> {
        return apiClient.post<DisciplinaryProcessTask>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/tasks`,
            data
        );
    }

    async updateEstadoTareaProceso(
        processId: string,
        taskId: string,
        completada: boolean
    ): Promise<DisciplinaryProcessTask> {
        return apiClient.patch<DisciplinaryProcessTask>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/tasks/${taskId}/status`,
            { completada }
        );
    }

    async getNotasProceso(processId: string): Promise<DisciplinaryProcessNote[]> {
        return apiClient.get<DisciplinaryProcessNote[]>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/notes`
        );
    }

    async createNotaProceso(
        processId: string,
        data: CreateDisciplinaryProcessNoteDto
    ): Promise<DisciplinaryProcessNote> {
        return apiClient.post<DisciplinaryProcessNote>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/notes`,
            data
        );
    }

    async deleteNotaProceso(processId: string, noteId: string): Promise<void> {
        return apiClient.delete<void>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/notes/${noteId}`
        );
    }

    async asignarProceso(data: AssignProcessDto): Promise<DisciplinaryProcess> {
        return apiClient.post<DisciplinaryProcess>(`${SERVICE_PREFIX}/disciplinary-processes/assign`, data);
    }

    async cambiarEtapa(id: string, stageId: string, kanbanNotice?: string): Promise<DisciplinaryProcess> {
        return apiClient.patch<DisciplinaryProcess>(`${SERVICE_PREFIX}/disciplinary-processes/${id}/stage`, {
            stageId,
            kanbanNotice,
        });
    }

    async getStats(): Promise<{ procesosActivos: number; proximosAVencer: number; vencidos: number; profesionales: number }> {
        return apiClient.get<{ procesosActivos: number; proximosAVencer: number; vencidos: number; profesionales: number }>(`${SERVICE_PREFIX}/disciplinary-processes/stats`);
    }

    async deleteProceso(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-processes/${id}`);
    }

    async addEvidence(id: string, url: string, originalName: string): Promise<DisciplinaryProcess> {
        return apiClient.patch<DisciplinaryProcess>(`${SERVICE_PREFIX}/disciplinary-processes/${id}/evidence`, { url, originalName });
    }

    // --- DOCUMENTOS DEL EXPEDIENTE ---

    /**
     * Subir documento al expediente del proceso
     */
    async uploadDocumento(
        processId: string,
        file: File,
        tipo?: string,
        descripcion?: string,
        nombre?: string,
        etapa?: string,
        usuarioCarga?: string,
        categoria?: string,
        destinatario?: string,
        asunto?: string,
        participantes?: number,
        uploadOptions?: UploadRequestOptions,
    ): Promise<{ message: string; url: string; filename: string }> {
        const formData = new FormData();
        // Siempre enviar tipo, usar 'DOCUMENTO' como valor por defecto si no se proporciona
        formData.append('tipo', tipo || 'DOCUMENTO');
        if (descripcion) formData.append('descripcion', descripcion);
        if (nombre) formData.append('nombre', nombre);
        if (etapa) formData.append('etapa', etapa);
        if (usuarioCarga) formData.append('usuarioCarga', usuarioCarga);
        if (categoria) formData.append('categoria', categoria);
        if (destinatario) formData.append('destinatario', destinatario);
        if (asunto) formData.append('asunto', asunto);
        if (participantes !== undefined) {
            formData.append('participantes', String(participantes));
        }
        formData.append('file', file);

        return apiClient.post<{ message: string; url: string; filename: string }>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`,
            formData,
            uploadOptions,
        );
    }

    /**
     * Listar documentos del expediente del proceso
     */
    async getDocumentosExpediente(processId: string): Promise<{
        proceso: { id: string; radicadoProceso: string };
        documentos: any[]; // El backend devuelve el formato completo ya mapeado
    }> {
        const response = await apiClient.get<{
            proceso: { id: string; radicadoProceso: string };
            documentos: any[];
        }>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`);

        const documentosBase = Array.isArray(response?.documentos)
            ? response.documentos
            : [];

        try {
            const autos = await this.getAutosByProceso(processId);
            const documentosPorId = new Map<string, any>(
                documentosBase.map((documento: any) => [documento.id, documento]),
            );

            for (const auto of autos || []) {
                if (!documentosPorId.has(auto.id)) {
                    documentosPorId.set(
                        auto.id,
                        this.mapAutoToExpedienteDocumento(auto, processId),
                    );
                }
            }

            const documentos = Array.from(documentosPorId.values()).sort((a: any, b: any) => {
                const fechaA = new Date(a?.fechaCarga || 0).getTime();
                const fechaB = new Date(b?.fechaCarga || 0).getTime();
                return fechaB - fechaA;
            });

            return {
                ...response,
                documentos,
            };
        } catch (error) {
            console.warn('getDocumentosExpediente: no se pudieron complementar los autos reales', error);
            return response;
        }
    }

    /**
     * Descargar el Índice Electrónico del expediente en el formato oficial EI-FO-020 (Excel).
     * `documentos` debe ser exactamente el listado que ya se muestra en la pestaña Índice
     * Electrónico, para que el archivo generado corresponda a lo que el usuario está viendo.
     */
    async descargarIndiceElectronico(
        processId: string,
        expediente: {
            radicado: string;
            asunto?: string;
            responsable?: string;
            periodoResponsable?: string;
            numeroExpediente?: string;
            codigoIdentificacionExpediente?: string;
            codigoDependencia?: string;
            nombreDependencia?: string;
            codigoSerie?: string;
            nombreSerie?: string;
            serie?: string;
            codigoSubserie?: string;
            nombreSubserie?: string;
            subserie?: string;
            tieneSubserie?: boolean;
            esHibrido?: boolean;
            ubicacionSoporteFisico?: string;
            trdVersion?: string;
            fechaHechos?: string;
            fechaRadicacion?: string;
            estado?: string;
        },
        documentos: Array<{
            id?: string;
            descripcionPrincipal?: string;
            descripcionDetallada?: string;
            tipologiaDocumental?: string;
            anexos?: string;
            anexosLista?: string[];
            esAnexo?: boolean;
            esAdjuntoNoticia?: boolean;
            documentoPrincipalId?: string;
            documentoPrincipalNombre?: string;
            etapa?: string;
            fechaCreacion?: string;
            fechaIncorporacion?: string;
            paginaInicio?: number | string;
            paginaFinal?: number | string;
            formato?: string;
            tamanoKB?: string;
            fileSize?: number;
            archivoAcceso?: string;
            urlAcceso?: string;
            metadatos?: Record<string, any>;
        }>,
        filename: string,
    ): Promise<void> {
        const restPath = `/disciplinary-processes/${processId}/indice-electronico`;
        const endpoint = API_MODE === 'direct'
            ? restPath
            : `/api/v1${restPath}`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/octet-stream',
            },
            credentials: 'include',
            body: JSON.stringify({ expediente, documentos }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `Error ${response.status}: ${response.statusText}`;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.message || errorMessage;
            } catch {
                // Si no es JSON, usar el texto del error
            }
            throw new Error(errorMessage);
        }

        const blob = await response.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
    }

    /**
     * Descargar el FUID individual del expediente en el formato oficial EI-FO-003 (Excel).
     */
    async descargarFuidIndividual(
        processId: string,
        item: any,
        header?: any,
        filename?: string,
    ): Promise<void> {
        const restPath = `/disciplinary-processes/${processId}/fuid`;
        const endpoint = API_MODE === 'direct'
            ? restPath
            : `/api/v1${restPath}`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/octet-stream',
            },
            credentials: 'include',
            body: JSON.stringify({ item, header }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `Error ${response.status}: ${response.statusText}`;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.message || errorMessage;
            } catch {}
            throw new Error(errorMessage);
        }

        const blob = await response.blob();
        const hoy = new Date();
        const yyyy = hoy.getFullYear();
        const mm = String(hoy.getMonth() + 1).padStart(2, '0');
        const dd = String(hoy.getDate()).padStart(2, '0');
        const fallbackName = `${yyyy}${mm}${dd}_FUID_${item?.radicado || processId}.xlsx`;

        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename || fallbackName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
    }

    /**
     * Descargar el FUID en lote (múltiples expedientes o filtro activo) en el formato oficial EI-FO-003.
     */
    async descargarFuidLote(
        items: any[],
        header?: any,
        filename?: string,
    ): Promise<void> {
        const restPath = `/disciplinary-processes/fuid/batch`;
        const endpoint = API_MODE === 'direct'
            ? restPath
            : `/api/v1${restPath}`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/octet-stream',
            },
            credentials: 'include',
            body: JSON.stringify({ items, header }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `Error ${response.status}: ${response.statusText}`;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.message || errorMessage;
            } catch {}
            throw new Error(errorMessage);
        }

        const blob = await response.blob();
        const hoy = new Date();
        const yyyy = hoy.getFullYear();
        const mm = String(hoy.getMonth() + 1).padStart(2, '0');
        const dd = String(hoy.getDate()).padStart(2, '0');
        const fallbackName = `${yyyy}${mm}${dd}_FUID.xlsx`;

        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename || fallbackName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
    }

    /**
     * Compartir el FUID (EI-FO-003) por correo electrónico como archivo adjunto.
     */
    async compartirFuidPorCorreo(payload: {
        items: any[];
        header?: any;
        emailDestinatario: string;
        mensaje?: string;
        filename?: string;
    }): Promise<{ success: boolean; message: string; filename: string }> {
        const restPath = `/disciplinary-processes/fuid/share`;
        const endpoint = API_MODE === 'direct'
            ? restPath
            : `/api/v1${restPath}`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            credentials: 'include',
            body: JSON.stringify(payload),
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `Error ${response.status}: ${response.statusText}`;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.message || errorMessage;
            } catch {}
            throw new Error(errorMessage);
        }

        return response.json();
    }

    /**
     * Descargar documento del expediente
     */
    async downloadDocument(processId: string, documentId: string, filename: string): Promise<void> {
        const restPath = `/disciplinary-processes/${processId}/documents/${documentId}/download`;
        const endpoint = API_MODE === 'direct'
            ? restPath
            : `/api/v1${restPath}`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const headers: HeadersInit = {
            'Accept': 'application/octet-stream',
        };

        const response = await fetch(url, {
            method: 'GET',
            headers,
            credentials: 'include',
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `Error ${response.status}: ${response.statusText}`;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.message || errorMessage;
            } catch {
                // Si no es JSON, usar el texto del error
            }
            throw new Error(errorMessage);
        }

        const blob = await response.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
    }

    /**
     * Descargar archivo desde una URL directa (para Autos y otros)
     */
    async downloadFileFromUrl(url: string, filename: string): Promise<void> {
        // Verificar si la URL ya es absoluta (contiene protocolo)
        let fullUrl: string;

        if (/^https?:\/\//i.test(url)) {
            // URL ya es absoluta, usarla directamente
            fullUrl = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
        } else if (url.startsWith('/control-disciplinario/')) {
            // La URL ya contiene el prefijo del servicio, extraer la ruta relativa
            // /control-disciplinario/api/v1/... -> /api/v1/...
            const path = url.replace(/^\/control-disciplinario/, '/');
            fullUrl = buildApiUrl('control-disciplinario', path) + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
        } else if (url.startsWith('/files/')) {
            // La URL es para archivos estáticos, construir correctamente
            // /files/filename -> /files/filename
            fullUrl = buildApiUrl('control-disciplinario', url) + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
        } else {
            // URL relativa, construir URL completa
            fullUrl = buildApiUrl('control-disciplinario', url) + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
        }

        const headers: HeadersInit = {
            'Accept': '*/*', // Aceptar cualquier cosa (binarios)
        };

        const response = await fetch(fullUrl, {
            method: 'GET',
            headers,
            credentials: 'include',
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Error ${response.status}: ${errorText || response.statusText}`);
        }

        const blob = await response.blob();
        const objUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(objUrl);
    }

    /**
     * Eliminar documento del expediente
     */
    async deleteDocumento(processId: string, documentId: string): Promise<void> {
        return apiClient.delete<void>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents/${documentId}`
        );
    }

    /**
     * Obtener URL para descargar documento
     */
    getDocumentoUrl(urlRelativa: string): string {
        // La URL relativa viene del backend, necesitamos construir la URL completa
        // Por ahora asumimos que esta en el mismo dominio
        return `${window.location.origin}/control-disciplinario/api/v1/files/${urlRelativa}`;
    }

    /**
     * Obtener URL completa para archivos adjuntos
     * SIMPLIFICADO: Los archivos se guardan en ./uploads/{timestamp}_{nombre_original}
     * Siempre devuelve una ruta relativa para que downloadFileFromUrl funcione correctamente
     */
    getFileUrl(urlRelativa: string): string {
        if (!urlRelativa) return '';

        // Si ya es una URL completa, devolverla tal cual (para backward compatibility)
        if (/^https?:\/\//i.test(urlRelativa)) return urlRelativa;

        // Extraer solo el nombre del archivo (última parte del path)
        let filename = urlRelativa;
        if (urlRelativa.includes('/')) {
            filename = urlRelativa.split('/').pop() || urlRelativa;
        }
        // Limpiar prefijo /files/ si existe
        if (filename.startsWith('/files/')) {
            filename = filename.substring(7);
        } else if (filename.startsWith('files/')) {
            filename = filename.substring(6);
        }

        // Devolver solo la ruta relativa (sin el host)
        // Esto permite que downloadFileFromUrl construya la URL correctamente
        return `/files/${filename}`;
    }

    /**
     * Obtener URL absoluta para fetch/preview de archivos adjuntos (noticias, evidencias, etc.)
     * Construye la URL completa usando buildApiUrl para que funcione desde el MFE (puerto distinto)
     */
    getAbsoluteFileUrl(relativeUrl: string): string {
        const rel = this.getFileUrl(relativeUrl);
        if (/^https?:\/\//i.test(rel)) {
            return rel;
        }
        return buildApiUrl('control-disciplinario', rel.startsWith('/') ? rel : `/${rel}`);
    }

    // --- AUTOS ---

    async getAllAutos(): Promise<LegalAuto[]> {
        return apiClient.get<LegalAuto[]>(`${SERVICE_PREFIX}/disciplinary-autos`);
    }

    async getAutosPorProceso(processId: string): Promise<LegalAuto[]> {
        return apiClient.get<LegalAuto[]>(`${SERVICE_PREFIX}/disciplinary-autos/by-process/${processId}`);
    }

    async getAutoById(id: string): Promise<LegalAuto> {
        return apiClient.get<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}`);
    }

    async crearAuto(data: CreateAutoDto): Promise<LegalAuto> {
        return apiClient.post<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos`, data);
    }

    async deleteAuto(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-autos/${id}`);
    }

    async updateAuto(id: string, data: any): Promise<LegalAuto> {
        return apiClient.put<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}`, data);
    }

    async updateAutoContent(id: string, contenidoHtml: string): Promise<LegalAuto> {
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/content`, { contenidoHtml });
    }

    async updateProcess(id: string, data: Partial<DisciplinaryProcess> & { abogadoId?: string; hechos?: string; disciplinable?: any; denunciante?: any; conducta?: string }): Promise<DisciplinaryProcess> {
        return apiClient.patch<DisciplinaryProcess>(`${SERVICE_PREFIX}/disciplinary-processes/${id}`, data);
    }

    async restoreProcess(id: string): Promise<DisciplinaryProcess> {
        return apiClient.patch<DisciplinaryProcess>(`${SERVICE_PREFIX}/disciplinary-processes/${id}/restore`, {});
    }

    async getProcesoByRadicado(radicado: string): Promise<DisciplinaryProcess> {
        const safeRadicado = encodeURIComponent(radicado);
        return apiClient.get<DisciplinaryProcess>(`${SERVICE_PREFIX}/disciplinary-processes/by-radicado/${safeRadicado}`);
    }

    async sendToReview(id: string): Promise<LegalAuto> {
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/send-review`, {});
    }

    async aprobarAuto(id: string, aprobadoPorId: string, radicadorAsignadoId?: string): Promise<LegalAuto> {
        const body: any = { action: 'APPROVE' };
        if (radicadorAsignadoId) {
            body.radicadorAsignadoId = radicadorAsignadoId;
        }
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/approve?aprobadoPorId=${aprobadoPorId}`, body);
    }

    async firmarAuto(id: string, userId: string, data?: any): Promise<LegalAuto> {
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/sign?userId=${userId}`, data || {});
    }

    async devolverAuto(id: string, aprobadoPorId: string, observaciones: string): Promise<LegalAuto> {
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/approve?aprobadoPorId=${aprobadoPorId}`, {
            action: 'RETURN',
            observaciones
        });
    }

    async registrarNotificacion(id: string, fecha: string, evidencia?: string): Promise<LegalAuto> {
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/notify`, {
            notificationDate: fecha,
            notificationEvidence: evidencia
        });
    }

    async uploadRejectionDocument(id: string, file: File): Promise<LegalAuto> {
        const formData = new FormData();
        formData.append('file', file);
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/upload-rejection-document`, formData);
    }

    async getRadicadoresDisponibles(): Promise<
        Array<{
            id: string;
            nombre: string;
            email: string;
            autosAsignados: number;
            cargaPorcentaje: number;
        }>
    > {
        return apiClient.get<Array<{
            id: string;
            nombre: string;
            email: string;
            autosAsignados: number;
            cargaPorcentaje: number;
        }>>(`${SERVICE_PREFIX}/disciplinary-autos/radicadores-disponibles`);
    }

    async assignRadicadorToAuto(id: string, radicadorAsignadoId: string): Promise<LegalAuto> {
        return apiClient.patch<LegalAuto>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/assign-radicador`, {
            radicadorAsignadoId,
        });
    }

    async getHistorialVersiones(id: string): Promise<any[]> {
        return apiClient.get<any[]>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/versions`);
    }

    async uploadDocumentoRevision(id: string, file: File, comentario: string): Promise<any> {
        const formData = new FormData();
        formData.append('file', file);
        if (comentario) formData.append('comentario', comentario);
        
        // Agregar userId si está disponible para la trazabilidad en el backend
        const currentUser = authService.getCurrentUser();
        if (currentUser?.id) {
            formData.append('userId', currentUser.id);
        }
        
        return apiClient.post<any>(`${SERVICE_PREFIX}/disciplinary-autos/${id}/upload-document`, formData);
    }

    // --- TÉRMINOS PROCESALES ---

    async getTerminos(params?: { estado?: string; search?: string; page?: number; limit?: number }): Promise<{ terminos: any[]; stats: any }> {
        return apiClient.get<any>(`${SERVICE_PREFIX}/terminos-procesales`, params);
    }

    async createTermino(data: { procesoId: string; actuacion: string; responsableId: string; fechaInicio: string; diasHabiles: number }): Promise<any> {
        return apiClient.post<any>(`${SERVICE_PREFIX}/terminos-procesales`, data);
    }

    async marcarTerminoCumplido(id: string, data: { fechaCumplimiento: string; observaciones?: string }): Promise<any> {
        return apiClient.patch<any>(`${SERVICE_PREFIX}/terminos-procesales/${id}/marcar-cumplido`, data);
    }

    // --- PROFESIONALES ---

    async getProfesionales(): Promise<any[]> {
        return apiClient.get<any[]>(`${SERVICE_PREFIX}/professionals`);
    }

    async deleteProfessional(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/professionals/${id}`);
    }

    async crearProfesional(data: any): Promise<any> {
        return apiClient.post<any>(`${SERVICE_PREFIX}/professionals`, data);
    }

    async updateProfessional(id: string, data: any): Promise<any> {
        return apiClient.patch<any>(`${SERVICE_PREFIX}/professionals/${id}`, data);
    }

    async uploadSignature(professionalId: string, file: File): Promise<{ url: string }> {
        const formData = new FormData();
        formData.append('file', file);
        return apiClient.post<{ url: string }>(`${SERVICE_PREFIX}/professionals/${professionalId}/signature`, formData);
    }

    async getCandidates(): Promise<any[]> {
        return apiClient.get<any[]>(`${SERVICE_PREFIX}/professionals/candidates`);
    }

    async getProfessionalsWorkload(): Promise<Array<{ id: string; nombre: string; procesosAsignados: number; capacidadMaxima: number }>> {
        return apiClient.get<Array<{ id: string; nombre: string; procesosAsignados: number; capacidadMaxima: number }>>(`${SERVICE_PREFIX}/professionals/workload`);
    }

    // --- ARCHIVOS ---
    async uploadFile(file: File, tipo: string = 'default', radicadoProceso?: string): Promise<{ url: string; filename: string }> {
        const formData = new FormData();
        if (radicadoProceso) {
            formData.append('radicadoProceso', radicadoProceso);
        }
        // Enviar el tipo de documento para que el backend valide los formatos permitidos
        formData.append('tipo', tipo);
        formData.append('file', file);
        return apiClient.post<{ url: string; filename: string }>(`${SERVICE_PREFIX}/files/upload`, formData);
    }

    // ==================== CONFIGURACION ====================
    async getStageConfiguration(): Promise<Array<{ id: string; etapa: string; orden: number; activo: boolean; color?: string; descripcion?: string }>> {
        return apiClient.get<Array<{ id: string; etapa: string; orden: number; activo: boolean; color?: string; descripcion?: string }>>(`${SERVICE_PREFIX}/configuration/stages`);
    }

    async createStage(config: any) {
        return apiClient.post<any>(`${SERVICE_PREFIX}/configuration/stages`, config);
    }

    async deleteStage(id: string) {
        return apiClient.delete<any>(`${SERVICE_PREFIX}/configuration/stages/${id}`);
    }

    async updateStageConfiguration(configs: any[]) {
        return apiClient.put<any[]>(`${SERVICE_PREFIX}/configuration/stages`, configs);
    }

    async getGlobalConfig() {
        return apiClient.get<any>(`${SERVICE_PREFIX}/configuration/global`);
    }

    async updateGlobalConfig(config: any) {
        return apiClient.put<any>(`${SERVICE_PREFIX}/configuration/global`, config);
    }

    async getAvailableRoles(): Promise<string[]> {
        return apiClient.get<string[]>(`${SERVICE_PREFIX}/configuration/available-roles`);
    }

    /**
     * Descargar ZIP con todos los expedientes (exportación masiva)
     */
    async downloadAllExpedientesZip(): Promise<void> {
        // Usar buildApiUrl para respetar el modo de conexión
        const endpoint = `/api/v1/configuration/export/zip`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const headers: HeadersInit = {
            'Accept': 'application/zip',
        };

        const response = await fetch(url, {
            method: 'GET',
            headers,
            credentials: 'include',
        });

        if (!response.ok) {
            throw new Error(`Error ${response.status}: ${response.statusText}`);
        }

        const blob = await response.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = `Expedientes_Disciplinarios_${new Date().toISOString().split('T')[0]}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
    }

    /**
     * Descargar el informe de vencimientos de los procesos disciplinarios (Excel)
     * Disponible solo para el rol Radicador (SECRETARIA_RADICADOR)
     */
    async exportarInformeVencimientos(): Promise<void> {
        const endpoint = `/api/v1/disciplinary-processes/export`;
        const url = buildApiUrl('control-disciplinario', endpoint);

        const headers: HeadersInit = {
            'Accept': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        };

        const response = await fetch(url, {
            method: 'GET',
            headers,
            credentials: 'include',
        });

        if (!response.ok) {
            throw new Error(`Error ${response.status}: ${response.statusText}`);
        }

        const blob = await response.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = `Informe_Vencimientos_OCID_${new Date().toISOString().split('T')[0]}.xlsx`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
    }

    // ==================== ESTADÍSTICAS DEL PROCESO ====================

    /**
     * Obtener estadísticas dinámicas de un proceso específico
     */
    async getProcessStatistics(processId: string): Promise<ProcessStatistics> {
        return apiClient.get<ProcessStatistics>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/statistics`
        );
    }

    // --- PLANTILLAS DE AUTOS ---
    async getPlantillaAuto(tipoAuto: string): Promise<any> {
        return apiClient.get<any>(`${SERVICE_PREFIX}/auto-templates/${tipoAuto}`);
    }

    async getConfiguracionPlantillaAuto(): Promise<any> {
        return apiClient.get<any>(`${SERVICE_PREFIX}/auto-templates/config`);
    }

    async updateConfiguracionPlantillaAuto(config: any): Promise<any> {
        return apiClient.put<any>(`${SERVICE_PREFIX}/auto-templates/config`, config);
    }

    // --- EVIDENCIAS ---
    // ✅ Redirigido al servicio disciplinario (port 3005) en vez de legal-management (port 3008)
    // Los documentos de tipo EVIDENCIA se gestionan via los endpoints de documents del proceso
    async getEvidencias(processId: string): Promise<any[]> {
        try {
            const response = await apiClient.get<any>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`);
            const documentos = response.documentos || [];
            // Filtrar solo los documentos de tipo evidencia y mapear al formato esperado
            return documentos
                .filter((doc: any) => doc.tipo === 'evidencia' || doc.tipo === 'otro')
                .map((doc: any) => ({
                    id: doc.id,
                    archivoNombre: doc.archivoNombre || doc.nombre || 'Evidencia',
                    tipo: doc.tipo || 'evidencia',
                    categoria: doc.etapa || null,
                    fechaPresentacion: doc.fechaCarga,
                    archivoTamano: doc.fileSize || 0,
                    archivoUrl: doc.downloadUrl || doc.url || null,
                    tipoArchivo: doc.fileType || '',
                    descripcion: doc.descripcion || '',
                    estado: 'Pendiente',
                    processId: doc.processId || processId,
                }));
        } catch (error) {
            console.error('Error cargando evidencias:', error);
            return [];
        }
    }

    async createEvidencia(
        processId: string,
        data: any,
        file: File,
        uploadOptions?: UploadRequestOptions,
    ): Promise<any> {
        const formData = new FormData();
        formData.append('tipo', 'EVIDENCIA');
        formData.append('descripcion', data.descripcion || '');
        formData.append('nombre', file.name);
        formData.append('etapa', data.tipo || 'Evidencia');
        formData.append('usuarioCarga', data.aportadoPor || 'Sistema');
        formData.append('file', file);

        return apiClient.post<any>(
            `${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`,
            formData,
            uploadOptions,
        );
    }

    async updateEvidenciaEstado(id: string, estado: string): Promise<any> {
        // No hay endpoint directo para actualizar estado de evidencia en el servicio disciplinario
        // Se actualiza localmente en el frontend por ahora
        console.warn('updateEvidenciaEstado: no hay endpoint disponible en port 3005, operación local');
        return { id, estado };
    }

    async deleteEvidenciaReal(evidenciaId: string, processId?: string): Promise<void> {
        if (processId) {
            return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents/${evidenciaId}`);
        }
        // Fallback: intentar eliminar sin processId (puede fallar si la ruta lo requiere)
        console.warn('deleteEvidenciaReal: processId no proporcionado, intentando ruta alternativa');
        return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-processes/documents/${evidenciaId}`);
    }

    // --- OFICIOS ---
    async getOficios(processId: string): Promise<any[]> {
        try {
            const response = await apiClient.get<any>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`);
            const documentos = response.documentos || [];
            return documentos.filter((doc: any) => doc.tipo === 'oficio');
        } catch (error) {
            console.error('Error cargando oficios:', error);
            return [];
        }
    }

    async createOficio(processId: string, data: { nombre?: string; destinatario?: string; asunto?: string; descripcion?: string; etapa?: string; categoria?: string; usuarioCarga?: string }, file: File): Promise<any> {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('tipo', 'OFICIO');
        formData.append('nombre', data.nombre || file.name);
        if (data.destinatario) formData.append('destinatario', data.destinatario);
        if (data.asunto) formData.append('asunto', data.asunto);
        if (data.descripcion) formData.append('descripcion', data.descripcion);
        if (data.etapa) formData.append('etapa', data.etapa);
        if (data.categoria) formData.append('categoria', data.categoria);
        formData.append('usuarioCarga', data.usuarioCarga || 'Sistema');
        return apiClient.post<any>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`, formData);
    }

    async deleteOficio(processId: string, oficioId: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents/${oficioId}`);
    }

    // --- ACTAS ---
    async getActas(processId: string): Promise<any[]> {
        try {
            const response = await apiClient.get<any>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents`);
            const documentos = response.documentos || [];
            return documentos.filter((doc: any) => doc.tipo === 'acta');
        } catch (error) {
            console.error('Error cargando actas:', error);
            return [];
        }
    }

    async createActa(processId: string, data: any, file: File): Promise<any> {
        const participantesDetalle = Array.isArray(data.participantesDetalle)
            ? data.participantesDetalle
            : Array.isArray(data.participantes)
                ? data.participantes
                : [];

        const participantesTexto = typeof data.participantes === 'string'
            ? data.participantes.trim()
            : '';

        const participantesCount = typeof data.participantes === 'number'
            ? data.participantes
            : participantesDetalle.length > 0
                ? participantesDetalle.length
                : /^\d+$/.test(participantesTexto)
                    ? Number(participantesTexto)
                    : undefined;

        const asistentes = participantesDetalle.length > 0
            ? participantesDetalle
                .map((participante: any) => {
                    const nombre = participante?.nombre?.trim?.() || 'Sin nombre';
                    const rol = participante?.rol?.trim?.();
                    const identificacion = participante?.identificacion?.trim?.();
                    return [nombre, rol ? `(${rol})` : '', identificacion ? `- ${identificacion}` : '']
                        .filter(Boolean)
                        .join(' ')
                        .trim();
                })
                .filter(Boolean)
                .join('; ')
            : (participantesTexto && !/^\d+$/.test(participantesTexto) ? participantesTexto : '');

        const parts: string[] = [];
        if (data.tipo) parts.push(`Tipo: ${data.tipo}`);
        if (data.fecha) parts.push(`Fecha Acta: ${data.fecha}`);
        if (data.horario) parts.push(`Horario: ${data.horario}`);
        if (data.duracion) parts.push(`Duracion: ${data.duracion}`);
        if (data.lugar) parts.push(`Lugar: ${data.lugar}`);
        if (data.presidente) parts.push(`Presidente: ${data.presidente}`);
        if (participantesCount !== undefined) parts.push(`Participantes: ${participantesCount}`);
        if (asistentes) parts.push(`Asistentes: ${asistentes}`);
        if (data.observaciones) parts.push(`Observaciones: ${data.observaciones}`);
        if (data.resumen) parts.push(`Resumen: ${data.resumen}`);
        if (data.decisionesTomadas) parts.push(`Decisiones: ${data.decisionesTomadas}`);
        const descripcion = parts.join(' | ');

        const nombre = data.numeroActa || data.nombre || file.name;
        return this.uploadDocumento(
            processId,
            file,
            'ACTA',
            descripcion,
            nombre,
            data.etapa || undefined,
            data.usuarioCarga || 'Sistema',
            data.categoria || undefined,
            undefined,
            undefined,
            participantesCount,
        );
    }

    async deleteActa(processId: string, actaId: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/disciplinary-processes/${processId}/documents/${actaId}`);
    }

    // ==================== CONFIGURACIÓN DE AUTOS ====================

    /**
     * Obtener todas las configuraciones de autos
     */
    async getAutosConfiguration(): Promise<AutoConfiguration[]> {
        return apiClient.get<AutoConfiguration[]>(`${SERVICE_PREFIX}/autos-configuration`);
    }

    /**
     * Obtener solo las configuraciones de autos activas
     */
    async getAutosConfigurationActive(): Promise<AutoConfiguration[]> {
        return apiClient.get<AutoConfiguration[]>(`${SERVICE_PREFIX}/autos-configuration/active`);
    }

    /**
     * Obtener una configuración de auto por ID
     */
    async getAutosConfigurationById(id: string): Promise<AutoConfiguration> {
        return apiClient.get<AutoConfiguration>(`${SERVICE_PREFIX}/autos-configuration/${id}`);
    }

    /**
     * Obtener una configuración de auto por tipo
     */
    async getAutosConfigurationByTipo(tipo: string): Promise<AutoConfiguration> {
        return apiClient.get<AutoConfiguration>(`${SERVICE_PREFIX}/autos-configuration/tipo/${tipo}`);
    }

    /**
     * Consultar impacto de eliminación de una configuración de auto
     */
    async getAutosConfigurationDeletionImpact(id: string): Promise<AutoConfigurationDeletionImpact> {
        return apiClient.get<AutoConfigurationDeletionImpact>(`${SERVICE_PREFIX}/autos-configuration/${id}/deletion-impact`);
    }

    /**
     * Crear nueva configuración de auto
     */
    async createAutosConfiguration(data: CreateAutoConfigurationDto): Promise<AutoConfiguration> {
        return apiClient.post<AutoConfiguration>(`${SERVICE_PREFIX}/autos-configuration`, data);
    }

    /**
     * Actualizar configuración de auto
     */
    async updateAutosConfiguration(id: string, data: UpdateAutoConfigurationDto): Promise<AutoConfiguration> {
        return apiClient.put<AutoConfiguration>(`${SERVICE_PREFIX}/autos-configuration/${id}`, data);
    }

    /**
     * Eliminar configuración de auto
     */
    async deleteAutosConfiguration(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/autos-configuration/${id}`);
    }

    /**
     * Activar/desactivar configuración de auto
     */
    async toggleAutosConfigurationEstado(id: string): Promise<AutoConfiguration> {
        return apiClient.patch<AutoConfiguration>(`${SERVICE_PREFIX}/autos-configuration/${id}/toggle-estado`, {});
    }

    /**
     * Subir plantilla Word para un auto
     */
    async uploadAutoPlantilla(
        id: string,
        file: File,
        nombrePlantilla?: string,
        descripcionPlantilla?: string,
        versionPlantilla?: string,
        estadoPlantilla?: string
    ): Promise<AutoConfiguration> {
        const formData = new FormData();
        formData.append('file', file);
        if (nombrePlantilla) formData.append('nombre_plantilla', nombrePlantilla);
        if (descripcionPlantilla) formData.append('descripcion_plantilla', descripcionPlantilla);
        if (versionPlantilla) formData.append('version_plantilla', versionPlantilla);
        if (estadoPlantilla) formData.append('estado_plantilla', estadoPlantilla);
        return apiClient.post<AutoConfiguration>(`${SERVICE_PREFIX}/autos-configuration/${id}/upload-files`, formData);
    }

    // ==================== CONFIGURACIÓN DE OFICIOS ====================

    /**
     * Obtener todas las configuraciones de oficios
     */
    async getOficiosConfiguration(): Promise<OficioConfiguration[]> {
        return apiClient.get<OficioConfiguration[]>(`${SERVICE_PREFIX}/oficios-configuration`);
    }

    /**
     * Obtener solo las configuraciones de oficios activas
     */
    async getOficiosConfigurationActive(): Promise<OficioConfiguration[]> {
        return apiClient.get<OficioConfiguration[]>(`${SERVICE_PREFIX}/oficios-configuration/active`);
    }

    /**
     * Obtener una configuración de oficio por ID
     */
    async getOficiosConfigurationById(id: string): Promise<OficioConfiguration> {
        return apiClient.get<OficioConfiguration>(`${SERVICE_PREFIX}/oficios-configuration/${id}`);
    }

    /**
     * Obtener una configuración de oficio por tipo
     */
    async getOficiosConfigurationByTipo(tipo: string): Promise<OficioConfiguration> {
        return apiClient.get<OficioConfiguration>(`${SERVICE_PREFIX}/oficios-configuration/tipo/${tipo}`);
    }

    /**
     * Obtener configuraciones de oficio por stage
     */
    async getOficiosConfigurationByStage(stage: string): Promise<OficioConfiguration[]> {
        return apiClient.get<OficioConfiguration[]>(`${SERVICE_PREFIX}/oficios-configuration/stage/${stage}`);
    }

    /**
     * Crear nueva configuración de oficio
     */
    async createOficioConfiguration(data: CreateOficioConfigurationDto): Promise<OficioConfiguration> {
        return apiClient.post<OficioConfiguration>(`${SERVICE_PREFIX}/oficios-configuration`, data);
    }

    /**
     * Actualizar configuración de oficio
     */
    async updateOficioConfiguration(id: string, data: UpdateOficioConfigurationDto): Promise<OficioConfiguration> {
        return apiClient.put<OficioConfiguration>(`${SERVICE_PREFIX}/oficios-configuration/${id}`, data);
    }

    /**
     * Eliminar configuración de oficio
     */
    async deleteOficioConfiguration(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/oficios-configuration/${id}`);
    }

    /**
     * Reordenar comportamientos disciplinarios
     */
    async reorderDisciplinaryBehaviors(ids: string[]): Promise<void> {
        return apiClient.post(`${SERVICE_PREFIX}/disciplinary-behaviors/reorder`, { ids });
    }

    /**
     * Enviar correo electrónico
     */
    async sendEmail(emailData: { to: string; subject: string; body?: string; html?: string }): Promise<{ success: boolean; message: string }> {
        return apiClient.post<{ success: boolean; message: string }>(`${SERVICE_PREFIX}/disciplinary-processes/send-email`, emailData);
    }

    /**
     * Activar/desactivar configuración de oficio
     */
    async toggleOficioConfigurationEstado(id: string): Promise<OficioConfiguration> {
        return apiClient.patch<OficioConfiguration>(`${SERVICE_PREFIX}/oficios-configuration/${id}/toggle-estado`, {});
    }

    /**
     * Subir plantilla Word para un oficio
     */
    async uploadOficioPlantilla(
        id: string, 
        file: File,
        nombrePlantilla?: string,
        descripcionPlantilla?: string,
        versionPlantilla?: string,
        estadoPlantilla?: string
    ): Promise<OficioConfiguration> {
        const formData = new FormData();
        formData.append('file', file);
        // Enviar campos adicionales del plantilla
        if (nombrePlantilla) formData.append('nombre_plantilla', nombrePlantilla);
        if (descripcionPlantilla) formData.append('descripcion_plantilla', descripcionPlantilla);
        if (versionPlantilla) formData.append('version_plantilla', versionPlantilla);
        if (estadoPlantilla) formData.append('estado_plantilla', estadoPlantilla);
        return apiClient.post<OficioConfiguration>(`${SERVICE_PREFIX}/oficios-configuration/${id}/upload-files`, formData);
    }

    // ==================== CONFIGURACIÓN DE ACTAS ====================

    /**
     * Obtener todas las configuraciones de actas
     */
    async getActasConfiguration(): Promise<ActaConfiguration[]> {
        return apiClient.get<ActaConfiguration[]>(`${SERVICE_PREFIX}/actas-configuration`);
    }

    /**
     * Obtener solo las configuraciones de actas activas
     */
    async getActasConfigurationActive(): Promise<ActaConfiguration[]> {
        return apiClient.get<ActaConfiguration[]>(`${SERVICE_PREFIX}/actas-configuration/active`);
    }

    /**
     * Obtener una configuración de acta por ID
     */
    async getActasConfigurationById(id: string): Promise<ActaConfiguration> {
        return apiClient.get<ActaConfiguration>(`${SERVICE_PREFIX}/actas-configuration/${id}`);
    }

    /**
     * Obtener una configuración de acta por tipo
     */
    async getActasConfigurationByTipo(tipo: string): Promise<ActaConfiguration> {
        return apiClient.get<ActaConfiguration>(`${SERVICE_PREFIX}/actas-configuration/tipo/${tipo}`);
    }

    /**
     * Obtener configuraciones de acta por stage
     */
    async getActasConfigurationByStage(stage: string): Promise<ActaConfiguration[]> {
        return apiClient.get<ActaConfiguration[]>(`${SERVICE_PREFIX}/actas-configuration/stage/${stage}`);
    }

    /**
     * Crear nueva configuración de acta
     */
    async createActaConfiguration(data: CreateActaConfigurationDto): Promise<ActaConfiguration> {
        return apiClient.post<ActaConfiguration>(`${SERVICE_PREFIX}/actas-configuration`, data);
    }

    /**
     * Actualizar configuración de acta
     */
    async updateActaConfiguration(id: string, data: UpdateActaConfigurationDto): Promise<ActaConfiguration> {
        return apiClient.put<ActaConfiguration>(`${SERVICE_PREFIX}/actas-configuration/${id}`, data);
    }

    /**
     * Eliminar configuración de acta
     */
    async deleteActaConfiguration(id: string): Promise<void> {
        return apiClient.delete<void>(`${SERVICE_PREFIX}/actas-configuration/${id}`);
    }

    /**
     * Activar/desactivar configuración de acta
     */
    async toggleActaConfigurationEstado(id: string): Promise<ActaConfiguration> {
        return apiClient.patch<ActaConfiguration>(`${SERVICE_PREFIX}/actas-configuration/${id}/toggle-estado`, {});
    }

    /**
     * Subir plantilla Word para un acta
     */
    async uploadActaPlantilla(
        id: string, 
        file: File,
        nombrePlantilla?: string,
        descripcionPlantilla?: string,
        versionPlantilla?: string,
        estadoPlantilla?: string
    ): Promise<ActaConfiguration> {
        const formData = new FormData();
        formData.append('file', file);
        // Enviar campos adicionales del plantilla
        if (nombrePlantilla) formData.append('nombre_plantilla', nombrePlantilla);
        if (descripcionPlantilla) formData.append('descripcion_plantilla', descripcionPlantilla);
        if (versionPlantilla) formData.append('version_plantilla', versionPlantilla);
        if (estadoPlantilla) formData.append('estado_plantilla', estadoPlantilla);
        return apiClient.post<ActaConfiguration>(`${SERVICE_PREFIX}/actas-configuration/${id}/upload-files`, formData);
    }

    // ==================== GENERAR CONSECUTIVO DE ACTA DESDE BACKEND ====================

    /**
     * Genera un nuevo número de consecutivo para un acta desde el backend
     * El backend gestiona la secuencia en la base de datos
     */
    async generarConsecutivoActa(): Promise<{ consecutive: string }> {
        return apiClient.get<{ consecutive: string }>(`${SERVICE_PREFIX}/generate-acta-consecutivo`);
    }

    /**
     * Previsualiza el próximo número de consecutivo para un acta SIN incrementarlo
     * Útil para mostrar la nomenclatura antes de confirmar la creación
     */
    async previsualizarConsecutivoActa(): Promise<{ consecutive: string }> {
        return apiClient.get<{ consecutive: string }>(`${SERVICE_PREFIX}/preview-acta-consecutivo`);
    }

    // ==================== COMPARTIR EXPEDIENTE ====================

    /**
     * Crear un enlace compartido para un expediente
     */
    async crearEnlaceCompartido(
        procesoId: string,
        data: {
            tipoCompartido?: 'LINK' | 'QR' | 'EMAIL';
            requiereClave?: boolean;
            clave?: string;
            tiempoExpiracionHoras?: number;
            emailDestinatario?: string;
            mensajeAdicional?: string;
            esPublico?: boolean;
        }
    ): Promise<{
        id: string;
        token: string;
        url: string;
        urlQR: string;
        tipoCompartido: string;
        requiereClave: boolean;
        tiempoExpiracionHoras: number;
        fechaExpiracion: string;
        emailDestinatario: string;
        createdAt: string;
    }> {
        // Obtener la URL base del frontend para generar enlaces correctos
        // Esto asegura que la URL funcione en todos los ambientes (local, dev, qa, pre, prod)
        const frontendBaseUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
        console.log('[DEBUG] Frontend base URL:', frontendBaseUrl);

        return apiClient.post<any>(`${SERVICE_PREFIX}/compartir-expediente/${procesoId}`, {
            ...data,
            frontendBaseUrl
        });
    }

    /**
     * Listar enlaces compartidos de un proceso
     */
    async listarEnlacesCompartidos(procesoId: string): Promise<any[]> {
        return apiClient.get<any[]>(`${SERVICE_PREFIX}/compartir-expediente/proceso/${procesoId}`);
    }

    /**
     * Desactivar un enlace compartido
     */
    async desactivarEnlaceCompartido(id: string): Promise<{ message: string }> {
        return apiClient.post<any>(`${SERVICE_PREFIX}/compartir-expediente/${id}/desactivar`, {});
    }

    /**
     * Verificar acceso a un enlace compartido (público)
     * Cambiado a GET para evitar problemas con autenticación
     */
    async verificarAccesoCompartido(token: string, clave?: string): Promise<{
        tieneAcceso: boolean;
        requiereClave: boolean;
        expediente?: { id: string; radicado: string };
        mensaje?: string;
    }> {
        return apiClient.get<any>(`${SERVICE_PREFIX}/compartir-expediente/verificar/${token}`, { clave: clave || '' }, { skipAuth: true });
    }

    /**
     * Obtener datos públicos del expediente compartido (público)
     */
    async obtenerExpedientePublico(token: string): Promise<{
        token: string;
        requiereClave: boolean;
        proceso: {
            id: string;
            radicado: string;
            etapaActual: string;
            estado: string;
            fechaVencimientoEtapa: string;
        };
    }> {
        return apiClient.get<any>(`${SERVICE_PREFIX}/compartir-expediente/publico/${token}`, undefined, { skipAuth: true });
    }

    // --- ASOCIACIONES ---

    async asociarNoticiaAProceso(noticiaId: string, procesoId: string, justificacion: string): Promise<{ message: string; association?: any }> {
        return apiClient.patch<{ message: string; association?: any }>(`${SERVICE_PREFIX}/disciplinary-news/${noticiaId}/associate-process`, {
            procesoDestinoId: procesoId,
            justificacion,
        });
    }

    async asociarNoticiaANoticia(noticiaId: string, noticiaDestinoId: string, justificacion: string): Promise<any> {
        return apiClient.patch<any>(`${SERVICE_PREFIX}/disciplinary-news/${noticiaId}/associate-news`, {
            noticiaDestinoId,
            justificacion,
        });
    }

    async asociarProcesoAProceso(
        procesoOrigenId: string,
        procesoDestinoId: string,
        tipoAsociacion: 'conexo' | 'similar' | 'consolidado',
        justificacion: string,
    ): Promise<any> {
        return apiClient.post<any>(`${SERVICE_PREFIX}/disciplinary-processes/${procesoOrigenId}/associate-process`, {
            procesoDestinoId,
            tipoAsociacion,
            justificacion,
        });
    }

    /**
     * Obtener las noticias asociadas a un proceso específico
     */
    async getAssociatedNewsToProcess(processId: string): Promise<DisciplinaryNews[]> {
        return apiClient.get<DisciplinaryNews[]>(`${SERVICE_PREFIX}/disciplinary-news/associated-to-process/${processId}`);
    }

    // ==================== SOLICITUDES DE REASIGNACIÓN ====================

    /**
     * Crear una solicitud de reasignación de proceso
     */
    async createReassignmentRequest(data: CreateReassignmentRequestDto): Promise<DisciplinaryProcessReassignmentRequest> {
        return apiClient.post<DisciplinaryProcessReassignmentRequest>(`${SERVICE_PREFIX}/disciplinary-process-reassignment`, data);
    }

    /**
     * Aprobar o rechazar una solicitud de reasignación
     */
    async approveReassignmentRequest(requestId: string, data: ApproveReassignmentRequestDto): Promise<DisciplinaryProcessReassignmentRequest> {
        return apiClient.put<DisciplinaryProcessReassignmentRequest>(`${SERVICE_PREFIX}/disciplinary-process-reassignment/${requestId}/approve`, data);
    }

    /**
     * Obtener solicitudes pendientes de reasignación
     */
    async getPendingReassignmentRequests(): Promise<DisciplinaryProcessReassignmentRequest[]> {
        return apiClient.get<DisciplinaryProcessReassignmentRequest[]>(`${SERVICE_PREFIX}/disciplinary-process-reassignment/pending`);
    }

    /**
     * Obtener todas las solicitudes de reasignación
     */
    async getAllReassignmentRequests(): Promise<DisciplinaryProcessReassignmentRequest[]> {
        return apiClient.get<DisciplinaryProcessReassignmentRequest[]>(`${SERVICE_PREFIX}/disciplinary-process-reassignment`);
    }

    /**
     * Obtener una solicitud de reasignación por ID
     */
    async getReassignmentRequestById(id: string): Promise<DisciplinaryProcessReassignmentRequest> {
        return apiClient.get<DisciplinaryProcessReassignmentRequest>(`${SERVICE_PREFIX}/disciplinary-process-reassignment/${id}`);
    }

    /**
     * Obtener solicitudes de reasignación de un proceso
     */
    async getReassignmentRequestsByProcess(processId: string): Promise<DisciplinaryProcessReassignmentRequest[]> {
        return apiClient.get<DisciplinaryProcessReassignmentRequest[]>(`${SERVICE_PREFIX}/disciplinary-process-reassignment/process/${processId}`);
    }

    async uploadFirmaJefe(file: File): Promise<{ message: string; filename: string }> {
        const formData = new FormData();
        formData.append('file', file);
        return apiClient.post(`${SERVICE_PREFIX}/configuration/firma-jefe`, formData);
    }

    async firmaJefeExiste(): Promise<{ existe: boolean }> {
        return apiClient.get(`${SERVICE_PREFIX}/configuration/firma-jefe/existe`);
    }

    async getFirmaJefe(): Promise<string> {
        const url = buildApiUrl('control-disciplinario', '/configuration/firma-jefe');
        const response = await fetch(url, { method: 'GET', credentials: 'include' });
        if (!response.ok) throw new Error('No se pudo cargar la firma');
        const blob = await response.blob();
        return window.URL.createObjectURL(blob);
    }

}

const disciplinaryService = new DisciplinaryService();
export default disciplinaryService;
export { disciplinaryService };
