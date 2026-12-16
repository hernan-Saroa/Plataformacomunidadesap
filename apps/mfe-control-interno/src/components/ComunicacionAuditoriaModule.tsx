import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FileText, 
  AlertTriangle, 
  CheckCircle2, 
  FileCheck, 
  Send, 
  Clock, 
  Users, 
  Calendar,
  Download,
  Eye,
  MessageSquare,
  ChevronRight,
  AlertCircle,
  TrendingUp,
  X,
  Upload,
  Trash2,
  Target,
  ClipboardCheck,
  BookOpen
} from 'lucide-react';
import { CardSIGL } from '../gestion-legal/design-system/CardSIGL';
import { ButtonSIGL } from '../gestion-legal/design-system/ButtonSIGL';
import { BadgeSIGL } from '../gestion-legal/design-system/BadgeSIGL';
import { Button } from '@esap-mfe/shared-ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@esap-mfe/shared-ui/dialog';
import { ModalFinalizarAuditoria } from './modales/ModalesGestion';
import { ModalSIGL } from '../gestion-legal/design-system/ModalSIGL';
import { InputSIGL, TextareaSIGL } from '../gestion-legal/design-system/InputSIGL';
import { toast } from 'sonner';
import controlInternoService from '../../../services/api/controlInternoService';
import { authService } from '../../../services/api/authService';
import { Permissions } from '@esap-mfe/shared-types/permissions';
import { useIntegracionAuditoriaPlanes, type AuditoriaParaPlan, type HallazgoAuditoria } from './IntegracionAuditoriasPlanesContext';
import { exportarPDFInformeCierre } from './services/exportarPDFInformeCierreEjecutivo';
import { configuracionesProfesionalesOCIApi } from './services/api';
import { API_MODE, getDefaultHeaders, getServiceUrl } from '../../../config/environment';
import { VisorOnlyOffice } from './VisorOnlyOffice';
import { onlyOfficePuedeAbrir } from './services/onlyofficeVisor';
import { esAuditoriaTerritorial, nombreDireccionTerritorial, nombreUnidadAuditada } from './services/unidadAuditada';
import { agruparNormasPorTipo, textoNorma } from './services/normatividad';
import { ModalVistaInformeWord, ModalConfirmarNotificacionInforme, descargarArchivo } from './InformePreliminarWord';
import { plazoPlanValido, PLAZO_PLAN_MINIMO, PLAZO_PLAN_MAXIMO } from './services/informeWordEM-FO-003';
import { nombreSoporteLegible } from './utils/nombreSoporte';


// ====================================
// TIPOS Y DATOS
// ====================================

/** URL del soporte del hallazgo para verlo o descargarlo (endpoints /documentos/:id/preview y /download). */
function urlDocumento(idOrUrl: string, accion: 'preview' | 'download'): string {
  if (/^https?:\/\//i.test(idOrUrl)) return idOrUrl;
  const base = API_MODE === 'gateway'
    ? `${getServiceUrl('control-institucional')}/control-institucional/api/v1/documentos`
    : `${getServiceUrl('control-institucional')}/documentos`;
  return `${base}/${encodeURIComponent(idOrUrl)}/${accion}`;
}

/** El informe que sube el auditor (preliminar o final) debe ser Word o PDF de hasta 50 MB. */
function informeSubidoValido(archivo: File | undefined): archivo is File {
  if (!archivo) return false;
  if (!/\.(docx|pdf)$/i.test(archivo.name)) {
    toast.error('El informe debe ser un archivo Word (.docx) o PDF.');
    return false;
  }
  if (archivo.size > 50 * 1024 * 1024) {
    toast.error('El informe supera el tamaño máximo de 50 MB.');
    return false;
  }
  return true;
}

/** Descarga el informe que se notificó al área auditada, guardado en los documentos. */
async function descargarInformeGuardado(doc: { id: string; nombre?: string } | null, tipo: 'preliminar' | 'final' | 'ejecutivo') {
  if (!doc) {
    toast.info(`No se encontró el informe ${tipo} entre los documentos de la auditoría.`);
    return;
  }
  try {
    const res = await fetch(urlDocumento(doc.id, 'download'), { headers: getDefaultHeaders() });
    if (!res.ok) throw new Error(`Error ${res.status} al descargar el informe`);
    descargarArchivo(await res.blob(), doc.nombre || `Informe_${{ preliminar: 'Preliminar', final: 'Final', ejecutivo: 'Ejecutivo' }[tipo]}`);
  } catch (err: any) {
    toast.error(err?.message || `No se pudo descargar el informe ${tipo}`);
  }
}

interface Auditoria {
  id: string;
  codigo: string;
  nombre: string;
  proceso: string;
  auditorLider: string;
  fechaInicio: string;
  fechaFin: string;
  esTerritoriales: boolean;
  hallazgos: Hallazgo[];
  focos?: string[];
  stage: 'EJECUCION' | 'COMUNICACION' | 'SEGUIMIENTO' | 'FINALIZADA';
}

interface Hallazgo {
  id: string;
  codigo?: string;
  titulo?: string;
  gravedad?: 'LEVE' | 'MODERADO' | 'GRAVE' | 'CRITICO';
  descripcion: string;
  criterioIncumplido?: string;
  causas?: string[];
  efectos?: string[];
  recomendaciones?: string[];
  /** Estado del flujo comunicación: notificado | aceptado | en-controversia | ratificado | modificado | retirado | cerrado */
  estado?: string;
  argumentosControversia?: string;
  observacionesControversia?: string;
  controversiaTurno?: 'auditor' | 'auditado' | null;
  documentoControversiaUrl?: string;
  documentoControversiaNombre?: string;
  decisionAuditor?: string;
  fundamentacionTecnica?: string;
  fechaDecision?: string;
}

interface Controversia {
  id: string;
  hallazgoId: string;
  hallazgoTitulo: string;
  fechaPresentacion: string;
  responsable: string;
  argumentos: string;
  evidencias: string[];
  estado: 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA';
  resolucion?: string;
  fechaResolucion?: string;
}

interface InformePreliminar {
  fecha: string;
  hallazgos: number;
  graves: number;
  moderados: number;
  leves: number;
  observaciones: string;
  generado: boolean;
}

interface InformeFinal {
  fecha: string;
  controversiasResueltas: number;
  hallazgosAjustados: number;
  plazosPlanMejora: string;
  observacionesFinales: string;
  generado: boolean;
}

// --- Helper para unificar el mapeo de datos a los servicios de PDF ---
const mapearAuditoriaParaPDF = (auditoria: Auditoria, informe?: any) => {
  const jefeOCIDefault = 'MARIO OSWALDO BERNAL RODRÍGUEZ';
  const auditorLiderNombre = typeof auditoria.auditorLider === 'string'
    ? auditoria.auditorLider
    : (auditoria as any).auditorLider?.nombre || (auditoria as any).auditorLiderNombre || 'No asignado';

  // Extraer fechas de reuniones si existen
  const reuniones = (auditoria as any).reuniones || [];
  const rApertura = reuniones.find((r: any) => r.tipo?.toLowerCase()?.includes('apertura'));
  const rCierre = reuniones.find((r: any) => r.tipo?.toLowerCase()?.includes('cierre'));

  // El oficio se dirige al Responsable del Área Auditada que se registra en el
  // paso 2 (EFDS-1090). El campo viejo "responsable" se sigue mirando de último
  // porque en las auditorías antiguas quedó con identificadores, textos de
  // relleno y hasta el propio auditor líder, que era lo que salía en el informe.
  const nombreDePersona = (valor?: unknown): string => {
    const texto = typeof valor === 'string' ? valor.trim() : '';
    if (!texto.includes(' ')) return '';
    if (/^(por|sin|no)\s+(asignar|asignado|asignada|registrado)$/i.test(texto)) return '';
    return texto;
  };
  const responsableDelArea =
    nombreDePersona((auditoria as any).responsableArea?.nombre) ||
    nombreDePersona((auditoria as any).responsableAreaNombre) ||
    nombreDePersona((auditoria as any).responsableUnidad);
  const responsableHeredado = nombreDePersona((auditoria as any).responsable);
  const responsableAuditado =
    responsableDelArea ||
    (responsableHeredado !== auditorLiderNombre ? responsableHeredado : '') ||
    undefined;

  return {
    codigo: auditoria.codigo,
    nombre: auditoria.nombre,
    proceso: auditoria.proceso,
    auditorLider: auditorLiderNombre,
    // Sin radicado ni fecha de radicación: los pone el aplicativo de correspondencia (EFDS-2455)
    destinatarioNombre: responsableAuditado,
    destinatarioCargo: (auditoria as any).cargo || (auditoria as any).responsableAreaCargo || (auditoria as any).responsableArea?.cargo || 'Director(a) Territorial',
    // A quién se audita: en las auditorías de una territorial el oficio la nombra
    // a ella, "Dirección Territorial Antioquia", y no el área genérica ni el
    // nombre de la auditoría, que era lo que salía antes (EFDS-1090).
    unidadAuditable: esAuditoriaTerritorial((auditoria as any).territorial)
      ? nombreDireccionTerritorial((auditoria as any).territorial)
      : nombreUnidadAuditada(
          (auditoria as any).areaAuditable || (auditoria as any).areaResponsable || (auditoria as any).areaAuditada || auditoria.nombre,
          (auditoria as any).territorial,
        ),
    territorial: (auditoria as any).territorial,
    fechaLimitePronunciamiento: (auditoria as any).fechaLimitePronunciamiento,
    jefeOCI: (auditoria as any).jefeOCI || (auditoria as any).reviso || jefeOCIDefault,
    // Elaboró: líder + resto del equipo
    elaboro: [
      auditorLiderNombre,
      ...((auditoria as any).equipoAuditores?.slice?.(1) || []).map((a: any) => typeof a === 'string' ? a : a?.nombreCompleto || a?.nombre || a?.persona?.nombre || a?.name).filter(Boolean),
    ].filter(Boolean).join(' / '),
    tituloAuditoria: auditoria.nombre,
    responsableUnidadAuditada: responsableAuditado,
    // Lugar de ejecución: campo explícito > sede > territorial
    lugarEjecucion: (auditoria as any).lugarEjecucion || (auditoria as any).sede || (auditoria as any).territorial,
    // Fechas de ejecución de la auditoría (cuándo se realizó)
    fechaEjecucionInicio: (auditoria as any).fechaInicioEjecucion || auditoria.fechaInicio,
    fechaEjecucionFin: (auditoria as any).fechaFinEjecucion || auditoria.fechaFin,
    // Período auditado (qué vigencia se evaluó)
    periodoAuditoria: (() => {
      const formatFechaSimple = (fechaStr: string) => {
        if (!fechaStr) return '';
        if (fechaStr.includes('/')) return fechaStr;
        const parts = fechaStr.split('-');
        if (parts.length === 3) {
          return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
        return fechaStr;
      };
      const planInicioFormato = (auditoria as any).planAnualInicio ? formatFechaSimple((auditoria as any).planAnualInicio) : null;
      const planFinFormato = (auditoria as any).planAnualFin ? formatFechaSimple((auditoria as any).planAnualFin) : null;
      const planPeriodoRango = (planInicioFormato && planFinFormato) ? `${planInicioFormato} al ${planFinFormato}` : null;
      return planPeriodoRango
        || (auditoria as any).periodoAuditoria
        || (auditoria as any).programaAnualMetadata?.periodoAuditado
        || (auditoria.fechaInicio && auditoria.fechaFin
            ? `${auditoria.fechaInicio} al ${auditoria.fechaFin}`
            : undefined);
    })(),
    periodoAuditadoTexto: (() => {
      const formatFechaSimple = (fechaStr: string) => {
        if (!fechaStr) return '';
        if (fechaStr.includes('/')) return fechaStr;
        const parts = fechaStr.split('-');
        if (parts.length === 3) {
          return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
        return fechaStr;
      };
      const planInicioFormato = (auditoria as any).planAnualInicio ? formatFechaSimple((auditoria as any).planAnualInicio) : null;
      const planFinFormato = (auditoria as any).planAnualFin ? formatFechaSimple((auditoria as any).planAnualFin) : null;
      const planPeriodoRango = (planInicioFormato && planFinFormato) ? `${planInicioFormato} al ${planFinFormato}` : null;
      return planPeriodoRango
        || (auditoria as any).periodoAuditadoTexto
        || (auditoria as any).programaAnualMetadata?.periodoAuditado
        || (auditoria as any).periodoAuditoria;
    })(),
    // Año del Plan Anual
    planAnualAño: (auditoria as any).planAnualAñoVal
      || (auditoria as any).planAnualAño
      || (auditoria as any).programaAnualMetadata?.año
      || (auditoria.fechaInicio
          ? new Date(auditoria.fechaInicio).getFullYear()
          : new Date().getFullYear()),
    planAnualInicio: (auditoria as any).planAnualInicio,
    planAnualFin: (auditoria as any).planAnualFin,
    equipoAuditor: (auditoria as any).equipoAuditores?.map((a: any) => ({ 
      nombre: a.nombreCompleto || a.nombre || a.persona?.nombre || a.name || a, 
      rol: a.rol || a.cargo || a.persona?.cargo || 'Auditor',
      email: a.email || a.correo || a.persona?.email || '—'
    })),
    // Campos opcionales del API
    objetivo: (auditoria as any).objetivo,
    alcance: (auditoria as any).alcance,
    // Solo las normas registradas en la auditoría, separadas por su tipo (EFDS-2455)
    marcoNormativo: (() => {
      const { generales, especificas } = agruparNormasPorTipo(
        (auditoria as any).normatividadAplicable ?? (auditoria as any).programaAnualMetadata?.normatividadAplicable,
      );
      return { generales: generales.map(textoNorma), especificas: especificas.map(textoNorma) };
    })(),
    contextoGeneral: (auditoria as any).contextoGeneral,
    descripcionUnidad: (auditoria as any).descripcionUnidad,
    reuniones: reuniones,
    fechaReunionApertura: rApertura?.fecha,
    fechaReunionCierre: rCierre?.fecha,
    cartaRepresentacionFecha: (auditoria as any).cartaRepresentacionFecha,
    procesosAuditados: (auditoria as any).procesosAuditados,
    planesMejoramiento: (auditoria as any).planesMejoramiento,
    aspectosRelevantes: (auditoria as any).aspectosRelevantes,
    evaluacionControlInterno: (auditoria as any).evaluacionControlInterno,
    fortalezas: (auditoria as any).fortalezas,
    conclusiones: (auditoria as any).conclusiones,
    recomendacionesPorCategoria: (auditoria as any).recomendacionesPorCategoria,
    riesgosIdentificados: (auditoria as any).riesgosIdentificados,
    riesgosAsociados: (auditoria as any).riesgosAsociados,
    focos: auditoria.focos,
    declaracion: (auditoria as any).declaracion,
    reviso: (auditoria as any).reviso || (auditoria as any).jefeOCI || jefeOCIDefault,
    aprobo: (auditoria as any).aprobo || (auditoria as any).jefeOCI || jefeOCIDefault,
    // Campos adicionales de contexto técnico
    tipo: (auditoria as any).tipo || (auditoria as any).tipoAuditoria,
    nivelRiesgo: (auditoria as any).nivelRiesgo || (auditoria as any).riesgoKanban || (auditoria as any).calificacionRiesgo,
  };
};

// ====================================
// COMPONENTE PRINCIPAL
// ====================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUUID = (s: string) => s && UUID_REGEX.test(s);

// Mock para cuando no hay auditoriaId válido
const AUDITORIA_MOCK: Auditoria = {
  id: 'aud-001',
  codigo: 'AUD-2025-005',
  nombre: 'Auditoría Gestión Financiera',
  proceso: 'Gestión Financiera',
  auditorLider: 'Fernando Ávila',
  fechaInicio: '2025-01-15',
  fechaFin: '2025-02-15',
  esTerritoriales: false,
  stage: 'COMUNICACION',
  hallazgos: [
    { id: 'h1', titulo: 'Falta de conciliaciones bancarias mensuales', gravedad: 'GRAVE', descripcion: 'No se realizan conciliaciones bancarias de manera mensual...', causas: [], efectos: [], recomendaciones: [] },
    { id: 'h2', titulo: 'Documentación de gastos incompleta', gravedad: 'MODERADO', descripcion: 'Algunos gastos no tienen toda la documentación soporte...', causas: [], efectos: [], recomendaciones: [] },
  ],
};

/** Documento en formato expediente (id, nombre, urlDownload, etc.) */
interface DocExpedienteSimple {
  id: string;
  nombre: string;
  urlDownload?: string;
  tipo?: string;
  fase?: string;
}


/**
 * El paso automático a Seguimiento se dispara desde un efecto. Al terminar se avisa al tablero, que
 * vuelve a montar este módulo con el estado anterior y lo repetía (varias llamadas y avisos). Se
 * recuerda aquí, fuera del componente, qué auditorías ya pasaron y cuáles están pasando.
 */
const comunicacionesFinalizadas = new Set<string>();
const finalizacionesEnCurso = new Set<string>();

export const ComunicacionAuditoriaModule: React.FC<{
  auditoriaId?: string;
  auditoriaInfo?: { codigo?: string; nombre?: string };
  /** Estado actual de la auditoría (Comunicación | Seguimiento) para mostrar secciones 5 y 6 de Cierre */
  estadoAuditoria?: string;
  /** true = solo mostrar contenido de Seguimiento (Verificación + Informe de Cierre), usado en tab Seguimiento del expediente */
  soloSeguimiento?: boolean;
  /** true = modo embebido dentro del expediente (sin header grande, sin fondo pantalla completa) */
  embedded?: boolean;
  /** Callback cuando se finaliza la comunicación y pasa a Seguimiento */
  onComunicacionCompletada?: () => void;
  /** true = auditoría finalizada, solo lectura (sin formularios ni botones de acción) */
  readOnly?: boolean;
  /** Documentos del expediente (para validar Documento de Cierre obligatorio antes de aprobar) */
  documentos?: DocExpedienteSimple[];
  /** Callback para subir Documento de Cierre (obligatorio antes de pasar a Finalizada) */
  onSubirDocumento?: (file: File, metadata: { nombre: string; tipoDocumento: string; etapa: string }) => Promise<boolean>;
  /** Recargar documentos tras subir */
  onRecargarDocumentos?: () => Promise<void>;
  /** Registra acciones callback en el padre */
  onRegisterActions?: (actions: { generarInforme: () => Promise<boolean> }) => void;
}> = ({ auditoriaId, auditoriaInfo, estadoAuditoria: estadoAuditoriaProp, soloSeguimiento = false, embedded = false, onComunicacionCompletada, readOnly = false, documentos = [], onSubirDocumento, onRecargarDocumentos, onRegisterActions }) => {
  const id = auditoriaId || 'aud-001';
  const useAPI = isValidUUID(id);

  const [auditoria, setAuditoria] = useState<Auditoria>({ ...AUDITORIA_MOCK, ...auditoriaInfo, id });
  const [hallazgos, setHallazgos] = useState<Hallazgo[]>(AUDITORIA_MOCK.hallazgos);
  const [estadoComunicacion, setEstadoComunicacion] = useState<{
    informePreliminarGenerado: boolean;
    hayControversiasPendientes: boolean;
    puedeGenerarInformeFinal: boolean;
    /** Hallazgos vigentes (sin los retirados); 0 = no se exige plan de mejoramiento */
    totalHallazgos?: number;
    conteo: { pendiente: number; aceptado: number; enControversia: number };
  } | null>(null);
  const [loading, setLoading] = useState(useAPI);
  const [seccionActual, setSeccionActual] = useState<number>(1);
  const [informePreliminar, setInformePreliminar] = useState<InformePreliminar>({
    fecha: '', hallazgos: 0, graves: 0, moderados: 0, leves: 0, observaciones: '', generado: false,
  });
  const [controversias, setControversias] = useState<Controversia[]>([]);
  const [informeFinal, setInformeFinal] = useState<InformeFinal>({
    fecha: '', controversiasResueltas: 0, hallazgosAjustados: 0, plazosPlanMejora: '30', observacionesFinales: '', generado: false,
  });
  const [informeEjecutivo, setInformeEjecutivo] = useState<InformeFinal>({
    fecha: '', controversiasResueltas: 0, hallazgosAjustados: 0, plazosPlanMejora: '30', observacionesFinales: '', generado: false,
  });
  const [planCreado, setPlanCreado] = useState<boolean>(false);
  const [planEstado, setPlanEstado] = useState<string | null>(null); // Estado del PM: borrador | revision | aprobado | en_ejecucion | completado
  const [planEstadisticas, setPlanEstadisticas] = useState<{
    totalAcciones: number;
    accionesCompletadas: number;
    porcentajeAvance: number;
  } | null>(null);
  const [modalControversia, setModalControversia] = useState(false);
  // El modal de controversia es del auditado (vive en el Portal Transaccional).
  // Aquí solo se conserva el modal de DECISIÓN, que sí es del auditor.
  const [modalDecisionHallazgoId, setModalDecisionHallazgoId] = useState<string | null>(null);
  const [modalPreview, setModalPreview] = useState<{ tipo: string; abierto: boolean }>({ tipo: '', abierto: false });
  // Informe preliminar en Word (EFDS-2455): se genera sin notificar; se notifica al subir el definitivo
  const [borradorWord, setBorradorWord] = useState<{ blob: Blob; nombreArchivo: string } | null>(null);
  const [vistaWordAbierta, setVistaWordAbierta] = useState(false);
  const [generandoWord, setGenerandoWord] = useState(false);
  const [archivoPorNotificar, setArchivoPorNotificar] = useState<File | null>(null);
  const [notificandoInforme, setNotificandoInforme] = useState(false);
  const [informeNotificado, setInformeNotificado] = useState<{ id: string; nombre?: string } | null>(null);
  // Informe final: el mismo formato EM-FO-003 y el mismo flujo que el preliminar
  const [borradorWordFinal, setBorradorWordFinal] = useState<{ blob: Blob; nombreArchivo: string } | null>(null);
  const [vistaWordFinalAbierta, setVistaWordFinalAbierta] = useState(false);
  const [generandoWordFinal, setGenerandoWordFinal] = useState(false);
  const [archivoFinalPorNotificar, setArchivoFinalPorNotificar] = useState<File | null>(null);
  const [notificandoFinal, setNotificandoFinal] = useState(false);
  const [informeFinalNotificado, setInformeFinalNotificado] = useState<{ id: string; nombre?: string } | null>(null);
  // Informe ejecutivo (EFDS-2521): el mismo formato y flujo; al subirlo lo aprueba el Jefe OCI
  const [borradorWordEjecutivo, setBorradorWordEjecutivo] = useState<{ blob: Blob; nombreArchivo: string } | null>(null);
  const [vistaWordEjecutivoAbierta, setVistaWordEjecutivoAbierta] = useState(false);
  const [generandoWordEjecutivo, setGenerandoWordEjecutivo] = useState(false);
  const [archivoEjecutivoPorAprobar, setArchivoEjecutivoPorAprobar] = useState<File | null>(null);
  const [aprobandoEjecutivo, setAprobandoEjecutivo] = useState(false);
  const [informeEjecutivoAprobado, setInformeEjecutivoAprobado] = useState<{ id: string; nombre?: string } | null>(null);
  // Aprobar el informe ejecutivo es del Jefe OCI: se decide por el permiso, no por el rol
  const puedeAprobarEjecutivo = authService.hasPermission(Permissions.CONTROL_INTERNO_AUDITORIA_APPROVE);
  /** Tras "Finalizar y Pasar a Seguimiento" se mantiene el mismo modal y se muestran secciones 5 y 6 */
  const [pasamosASeguimiento, setPasamosASeguimiento] = useState(false);
  /** Planes/acciones para verificación OCI (Sección 5). Se recargan al registrar verificación. */
  const [planesParaVerificacion, setPlanesParaVerificacion] = useState<any[]>([]);
  const [loadingVerificacion, setLoadingVerificacion] = useState(false);
  /** Informe de cierre (Sección 6) */
  const [resumenCierre, setResumenCierre] = useState<any>(null);
  const [leccionesAprendidas, setLeccionesAprendidas] = useState('');
  const [recomendacionesFuturas, setRecomendacionesFuturas] = useState('');
  const [loadingInformeCierre, setLoadingInformeCierre] = useState(false);
  const [informeCierreAprobado, setInformeCierreAprobado] = useState(false);
  // const enSeguimiento = soloSeguimiento || pasamosASeguimiento || (estadoAuditoriaProp && String(estadoAuditoriaProp).toLowerCase().includes('seguimiento'));
  const estadoAuditoriaNormalizado = String(estadoAuditoriaProp || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const auditoriaFinalizada =
    readOnly ||
    estadoAuditoriaNormalizado.includes('finalizada') ||
    estadoAuditoriaNormalizado.includes('completada');
  const enSeguimiento = soloSeguimiento || pasamosASeguimiento || estadoAuditoriaNormalizado.includes('seguimiento');
  const planCompleto = planCreado && (planEstadisticas?.porcentajeAvance ?? 0) >= 100;

  const { agregarAuditoriaConHallazgos, seleccionarAuditoria, navegarAVerPlan } = useIntegracionAuditoriaPlanes();

  const handleCrearPlanMejoramiento = useCallback(async () => {
    if (hallazgos.length === 0) {
      toast.error('No hay hallazgos para crear el plan de mejoramiento');
      return;
    }
    const hallazgosParaPlan: HallazgoAuditoria[] = hallazgos
      .filter(h => h.estado !== 'retirado')
      .map(h => ({
        id: h.id,
        titulo: h.titulo || h.descripcion?.substring(0, 80) || 'Sin título',
        gravedad: ((h.gravedad || 'MODERADO') === 'CRITICO' ? 'GRAVE' : (h.gravedad || 'MODERADO')) as 'LEVE' | 'MODERADO' | 'GRAVE',
        descripcion: h.descripcion || '',
        causas: h.causas || [],
        efectos: h.efectos || [],
        recomendaciones: h.recomendaciones || []
      }));
    const fechaFinRaw = auditoria.fechaFin || new Date().toISOString().split('T')[0];
    let fechaFin: string;
    if (fechaFinRaw.includes('/')) {
      const [d, m, a] = fechaFinRaw.split('/');
      fechaFin = `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    } else {
      fechaFin = fechaFinRaw.split('T')[0];
    }
    const fechaLimiteObj = new Date(fechaFin);
    if (!isNaN(fechaLimiteObj.getTime())) fechaLimiteObj.setDate(fechaLimiteObj.getDate() + 30);
    const fechaLimiteStr = !isNaN(fechaLimiteObj.getTime())
      ? fechaLimiteObj.toISOString().split('T')[0]
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const auditoriaParaPlan: AuditoriaParaPlan = {
      id,
      codigo: auditoria.codigo || 'AUD',
      nombre: auditoria.nombre || auditoria.proceso || 'Auditoría',
      areaResponsable: (auditoria as any).areaResponsable || (auditoria as any).areaObjetivo || auditoria.proceso || 'N/A',
      responsable: typeof auditoria.auditorLider === 'string' ? auditoria.auditorLider : (auditoria.auditorLider as any)?.nombre || 'N/A',
      cargo: typeof auditoria.auditorLider === 'object' && (auditoria.auditorLider as any)?.cargo ? (auditoria.auditorLider as any).cargo : '',
      fechaFinalizacion: fechaFin,
      estadoPlan: 'SIN_PLAN',
      fechaLimitePlan: fechaLimiteStr,
      plazoFormulacion: 30,
      hallazgos: hallazgosParaPlan
    };
    agregarAuditoriaConHallazgos(auditoriaParaPlan);
    seleccionarAuditoria(auditoriaParaPlan);
    toast.success('Ir a crear Plan de Mejoramiento', {
      description: `${hallazgosParaPlan.length} hallazgos vinculados. Complete las acciones correctivas para cada uno.`,
      duration: 5000
    });
  }, [id, auditoria, hallazgos, agregarAuditoriaConHallazgos, seleccionarAuditoria]);

  const handleIrAVerPlan = useCallback(() => {
    // Plan ya existe: navegar a ver plan sin abrir modal de crear
    navegarAVerPlan(id);
  }, [id, navegarAVerPlan]);

  const calcularFechaLimiteEstimada = () => {
    const dias = parseInt(informe.plazosPlanMejora || '30', 10) || 30;
    const vigenciaPlan = Number(
      (auditoria as any).vigencia ||
      (auditoria as any).año ||
      (auditoriaInfo as any)?.vigencia ||
      (auditoriaInfo as any)?.año
    );

    let fechaBase = new Date();
    if (!isNaN(vigenciaPlan) && vigenciaPlan >= 2020 && vigenciaPlan <= 2100) {
      fechaBase = new Date(`${vigenciaPlan}-12-31T00:00:00`);
    } else if (auditoria.fechaFin) {
      const fechaFinRaw = auditoria.fechaFin;
      if (fechaFinRaw.includes('/')) {
        const [d, m, a] = fechaFinRaw.split('/');
        fechaBase = new Date(`${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T00:00:00`);
      } else {
        fechaBase = new Date(`${fechaFinRaw.split('T')[0]}T00:00:00`);
      }
    }

    const fechaLimite = new Date(fechaBase);
    fechaLimite.setDate(fechaLimite.getDate() + dias);
    return fechaLimite.toLocaleDateString('es-CO');
  };

  // Sincronizar con info del padre (Expediente)
  useEffect(() => {
    if (auditoriaInfo && Object.keys(auditoriaInfo).length > 2) {
      setAuditoria(prev => ({ ...prev, ...auditoriaInfo }));
    }
  }, [auditoriaInfo]);

  const cargarDatos = useCallback(async () => {
    if (!useAPI) return;
    try {
      setLoading(true);
      const [hallazgosData, estadoData, audData, aperturaData, cierreData] = await Promise.all([
        controlInternoService.getHallazgosByAuditoria(id),
        controlInternoService.getEstadoComunicacion(id),
        controlInternoService.getAuditoriaById(id).catch(() => null),
        controlInternoService.getReunionApertura(id).catch(() => null),
        controlInternoService.getReunionCierre(id).catch(() => null),
      ]);
      const parseCausaEfecto = (obs: string | undefined) => {
        if (!obs) return { causas: [] as string[], efectos: [] as string[] };
        const causas: string[] = [];
        const efectos: string[] = [];
        const causaMatch = obs.match(/CAUSA:\s*([\s\S]*?)(?=EFECTO:|$)/i);
        const efectoMatch = obs.match(/EFECTO:\s*([\s\S]*?)$/i);
        if (causaMatch?.[1]) causas.push(causaMatch[1].trim());
        if (efectoMatch?.[1]) efectos.push(efectoMatch[1].trim());
        return { causas, efectos };
      };
      const h = (hallazgosData || []).map((x: any) => {
        // Causa y efecto se guardan en sus propias columnas; el texto de la controversia queda solo para los registros viejos (EFDS-2455)
        const anteriores = parseCausaEfecto(x.observacionesControversia);
        const causas = x.causa?.trim() ? [x.causa.trim()] : anteriores.causas;
        const efectos = x.efecto?.trim() ? [x.efecto.trim()] : anteriores.efectos;
        const recs = Array.isArray(x.recomendaciones) ? x.recomendaciones : (x.recomendaciones ? [x.recomendaciones] : []);
        return {
        id: x.id,
        codigo: x.codigo,
        titulo: x.titulo || x.descripcion?.substring(0, 80),
        gravedad: (x.categoria ? x.categoria.toUpperCase() : 'MODERADO') as any,
        descripcion: x.descripcion || '',
        criterioIncumplido: x.criterioIncumplido,
        causas, efectos, recomendaciones: recs,
        estado: x.estado,
        argumentosControversia: x.argumentosControversia,
        observacionesControversia: x.observacionesControversia,
        controversiaTurno: x.controversiaTurno,
        documentoControversiaNombre: x.documentoControversiaNombre,
        documentoControversiaUrl: x.documentoControversiaUrl,
        decisionAuditor: x.decisionAuditor,
        fundamentacionTecnica: x.fundamentacionTecnica,
        fechaDecision: x.fechaDecision,
      };
      });
      setHallazgos(h);
      setEstadoComunicacion(estadoData);
      setInformePreliminar(prev => ({
        ...prev,
        hallazgos: h.length,
        graves: h.filter((x: Hallazgo) => (x.gravedad || '').toUpperCase() === 'GRAVE' || (x.gravedad || '').toUpperCase() === 'CRITICO').length,
        moderados: h.filter((x: Hallazgo) => (x.gravedad || '').toUpperCase() === 'MODERADO').length,
        leves: h.filter((x: Hallazgo) => (x.gravedad || '').toUpperCase() === 'LEVE').length,
        generado: estadoData?.informePreliminarGenerado ?? false,
      }));
      setInformeFinal(prev => ({ ...prev, generado: estadoData?.informeFinalGenerado ?? false }));
      setInformeEjecutivo(prev => ({ ...prev, generado: estadoData?.informeEjecutivoGenerado ?? false }));
      try {
        const planes = await controlInternoService.getPlanesMejoramiento();
        const planesDeEstaAuditoria = Array.isArray(planes)
          ? planes.filter((p: any) =>
              (p.auditoriaId || p.auditoria_id || p.auditoria?.id || p.hallazgo?.auditoriaId || p.hallazgo?.auditoriaEntity?.id) === id
            )
          : [];
        setPlanesParaVerificacion(planesDeEstaAuditoria);
        setPlanCreado(planesDeEstaAuditoria.length > 0);
        if (planesDeEstaAuditoria.length > 0) {
          // ✅ Guardar el estado del plan más relevante (el último no rechazado)
          const planActivo = planesDeEstaAuditoria.find(
            (p: any) => !['rechazado', 'vencido'].includes(String(p.estado || '').toLowerCase())
          ) || planesDeEstaAuditoria[0];
          setPlanEstado(String(planActivo?.estado || 'borrador').toLowerCase());

          let totalAcciones = 0;
          let accionesCompletadas = 0;
          const esCompletada = (estado: string) => {
            const e = String(estado || '').toLowerCase();
            return e === 'completada' || e === 'implementada' || e === 'completado' || e === 'implementado';
          };
          for (const plan of planesDeEstaAuditoria) {
            const acciones = plan.acciones || [];
            if (acciones.length > 0) {
              totalAcciones += acciones.length;
              accionesCompletadas += acciones.filter((a: any) => esCompletada(a.estado)).length;
            } else {
              const t = plan.totalAcciones ?? plan.total_acciones ?? 0;
              const c = plan.accionesCompletadas ?? plan.acciones_completadas ?? 0;
              totalAcciones += t;
              accionesCompletadas += c;
            }
          }
          const porcentajeAvance = totalAcciones > 0
            ? Math.round((accionesCompletadas / totalAcciones) * 100)
            : 0;
          setPlanEstadisticas({ totalAcciones, accionesCompletadas, porcentajeAvance });
        } else {
          setPlanEstado(null);
          setPlanEstadisticas(null);
        }
      } catch {
        setPlanCreado(false);
        setPlanEstadisticas(null);
      }
      // Cargar documentos para contar si no vienen por prop
      try {
        const docs = await controlInternoService.getDocumentosByAuditoria(id);
        if (Array.isArray(docs)) {
          setAuditoria(prev => prev ? { ...prev, totalDocumentos: docs.length, documentosCargados: docs.length } : null);
          // El último informe subido de cada tipo es el que se notificó al área (EFDS-2455)
          const ultimoInforme = (tipo: string) => {
            const informes = docs
              .filter((d: any) => String(d.tipoDocumento || d.tipo || '').toLowerCase() === tipo)
              .sort((a: any, b: any) => String(b.createdAt || b.fechaSubida || '').localeCompare(String(a.createdAt || a.fechaSubida || '')));
            return informes[0] ? { id: informes[0].id, nombre: informes[0].nombre || informes[0].nombreArchivo } : null;
          };
          setInformeNotificado(ultimoInforme('informe_preliminar'));
          setInformeFinalNotificado(ultimoInforme('informe_final'));
          setInformeEjecutivoAprobado(ultimoInforme('informe_ejecutivo'));
        }
      } catch (err) {
        console.warn('Error al cargar documentos para conteo:', err);
      }

      if (audData) {
        const objTexto = (arr: { descripcion?: string; objetivo?: string }[] | undefined) =>
          Array.isArray(arr) && arr.length > 0
            ? arr.map((o) => o.descripcion || o.objetivo || '').filter(Boolean).join(' ')
            : undefined;

        const reunionesArr = [];
        if (aperturaData) reunionesArr.push({ ...aperturaData, tipo: 'Reunión de Apertura' });
        if (cierreData) reunionesArr.push({ ...cierreData, tipo: 'Reunión de Cierre' });
        if (audData.reuniones && Array.isArray(audData.reuniones)) {
          audData.reuniones.forEach((r: any) => {
            if (!reunionesArr.some(existing => existing.tipo === r.tipo)) {
              reunionesArr.push(r);
            }
          });
        }

        setAuditoria(prev => ({
          ...prev,
          id: audData.id,
          codigo: audData.codigo || prev.codigo,
          nombre: audData.nombre || audData.titulo || prev.nombre,
          proceso: audData.procesoAuditado || audData.proceso || prev.proceso,
          auditorLider: typeof audData.auditorLider === 'object' && audData.auditorLider?.nombre 
            ? audData.auditorLider.nombre 
            : (typeof audData.auditorLider === 'string' ? audData.auditorLider : (typeof prev.auditorLider === 'object' ? (prev.auditorLider as any)?.nombre : prev.auditorLider) || '—'),
          fechaInicio: audData.fechaInicio || prev.fechaInicio,
          fechaFin: audData.fechaFin || prev.fechaFin,
          hallazgos: h,
          planAnualInicio: audData.planAnualInicio,
          planAnualFin: audData.planAnualFin,
          planAnualAñoVal: audData.planAnualAñoVal,
          ...(audData.tipo && { tipo: audData.tipo }),
          ...((audData.estadoKanban || audData.fase) && { estado: audData.estadoKanban || audData.fase }),
          ...((audData.nivelRiesgo || audData.riesgoKanban || audData.calificacionRiesgo) && { nivelRiesgo: audData.nivelRiesgo || audData.riesgoKanban || audData.calificacionRiesgo }),
          auditorLiderEmail: audData.auditorLider?.email || audData.auditorLider?.correo || audData.auditorLider?.persona?.email || audData.auditorLiderEmail || audData.emailAuditorLider || (typeof prev.auditorLider === 'object' ? prev.auditorLider.email : prev.auditorLiderEmail) || '—',
          // Variables para PDF e informe (procedentes de BD)
          ...(audData.territorial && { territorial: audData.territorial }),
          ...(audData.alcance && { alcance: audData.alcance }),
          ...(objTexto(audData.objetivos) && { objetivo: objTexto(audData.objetivos) }),
          equipoAuditores: Array.isArray(audData.equipoAuditores) && audData.equipoAuditores.length > 0 
            ? audData.equipoAuditores.map((a: any) => {
                const existing = (prev.equipoAuditores || []).find((ea: any) => (ea.nombre === a || ea.nombre === a.nombre || ea.nombre === a.persona?.nombre));
                if (typeof a === 'string') return { nombre: a, rol: 'Auditor', email: existing?.email || '—' };
                return { 
                  nombre: a.nombreCompleto || a.nombre || a.persona?.nombre || a.nom_largo || a.name || 'Auditor', 
                  rol: a.rol || a.cargo || a.persona?.cargo || 'Auditor',
                  email: a.email || a.correo || a.persona?.email || existing?.email || '—'
                };
              })
            : prev.equipoAuditores,
          ...(audData.responsable && { responsable: audData.responsable }),
          ...(audData.responsableAreaNombre && { 
            responsableUnidadAuditada: audData.responsableAreaNombre,
            responsableUnidad: audData.responsableAreaNombre 
          }),
          ...(audData.responsableAreaCargo && { cargo: audData.responsableAreaCargo }),
          ...(audData.responsableAreaEmail && { responsableEmail: audData.responsableAreaEmail }),
          ...(audData.areaObjetivo && { areaResponsable: audData.areaObjetivo }),
          ...(audData.territorialInfo && {
            lugarEjecucion: audData.territorialInfo.ciudad
              ? `${audData.territorialInfo.ciudad}${audData.territorialInfo.departamento ? ' – ' + audData.territorialInfo.departamento : ''}`
              : audData.territorial,
          }),
          ...(audData.riesgosIdentificados && { riesgosIdentificados: audData.riesgosIdentificados }),
          // Normatividad registrada en el paso 5 de la auditoría, para el marco normativo (EFDS-2455)
          ...(Array.isArray(audData.programaAnualMetadata?.normatividadAplicable) && {
            normatividadAplicable: audData.programaAnualMetadata.normatividadAplicable,
          }),
          ...(audData.focos && { focos: audData.focos }),
          ...(audData.fortalezas && { fortalezas: audData.fortalezas }),
          ...(audData.recomendacionesPorCategoria && { recomendacionesPorCategoria: audData.recomendacionesPorCategoria }),
          // Recomendaciones generales y conclusiones registradas en Ejecución (EFDS-1636)
          ...(!audData.recomendacionesPorCategoria?.length && audData.recomendacionesGenerales?.length && {
            recomendacionesPorCategoria: [{ categoria: 'Recomendaciones generales', items: audData.recomendacionesGenerales }],
          }),
          ...(audData.conclusiones && { conclusiones: audData.conclusiones }),
          ...(audData.fechaReunionApertura && { fechaReunionApertura: audData.fechaReunionApertura }),
          ...(audData.fechaReunionCierre && { fechaReunionCierre: audData.fechaReunionCierre }),
          reuniones: reunionesArr,
        }));

        // Búsqueda de emails de profesionales por nombre si faltan
        try {
          const profsRes = await configuracionesProfesionalesOCIApi.getAll(true);
          console.log('🔍 Buscando emails para el equipo:', { leader: audData.auditorLider, team: audData.equipoAuditores?.length });
          const profs = Array.isArray(profsRes.data) ? profsRes.data : (Array.isArray(profsRes) ? profsRes : []);
          
          if (profs.length > 0) {
            setAuditoria(prev => {
              if (!prev) return null;
              
              // Email del líder
              let leaderEmail = prev.auditorLiderEmail;
              const leaderName = (typeof prev.auditorLider === 'string' ? prev.auditorLider : (prev.auditorLider as any)?.nombre || '').trim().toLowerCase();
              const leaderId = audData?.auditorLiderId || audData?.auditor_lider_id;

              if (!leaderEmail || leaderEmail === '—') {
                const found = profs.find(p => {
                  if (leaderId && (p.idTercero == leaderId || p.id == leaderId)) return true;
                  const pName = (p.nombre || p.persona?.nombre || p.nom_largo || p.nombreCompleto || '').trim().toLowerCase();
                  if (!pName || !leaderName) return false;
                  if (pName === leaderName || pName.includes(leaderName) || leaderName.includes(pName)) return true;
                  
                  // Token-based matching (at least 2 matching words of 3+ chars)
                  const tokensP = pName.split(/\s+/).filter(t => t.length > 2);
                  const tokensL = leaderName.split(/\s+/).filter(t => t.length > 2);
                  const comunes = tokensP.filter(t => tokensL.includes(t));
                  return comunes.length >= 2;
                });
                if (found) {
                  leaderEmail = found.email || (found as any).correo || found.persona?.email || found.persona?.correo;
                }
              }

              // Emails del equipo
              const equipoModificado = (prev.equipoAuditores || []).map(aud => {
                if (!aud.email || aud.email === '—') {
                  const audName = (aud.nombre || '').trim().toLowerCase();
                  const found = profs.find(p => {
                    const pName = (p.nombre || p.persona?.nombre || p.nom_largo || p.nombreCompleto || '').trim().toLowerCase();
                    if (!pName || !audName) return false;
                    if (pName === audName || pName.includes(audName) || audName.includes(pName)) return true;
                    
                    const tokensP = pName.split(/\s+/).filter(t => t.length > 2);
                    const tokensA = audName.split(/\s+/).filter(t => t.length > 2);
                    const comunes = tokensP.filter(t => tokensA.includes(t));
                    return comunes.length >= 2;
                  });
                  if (found) {
                    const e = found.email || (found as any).correo || found.persona?.email || found.persona?.correo;
                    if (e) return { ...aud, email: e };
                  }
                }
                return aud;
              });

              return {
                ...prev,
                auditorLiderEmail: leaderEmail || prev.auditorLiderEmail || '—',
                equipoAuditores: equipoModificado
              };
            });
            console.log('✅ Búsqueda de emails finalizada');
          } else {
            console.warn('⚠️ No se encontraron profesionales en la configuración para extraer emails');
          }
        } catch (err) {
          console.warn('Error al buscar emails de profesionales:', err);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error al cargar datos');
    } finally {
      setLoading(false);
    }
  }, [id, useAPI]);

  useEffect(() => { cargarDatos(); }, [cargarDatos]);

  // Informe preliminar (EFDS-2455): "Generar" llena el formato EM-FO-003 en Word para que el
  // auditor lo revise y lo termine; no notifica a nadie ni cambia el estado de los hallazgos.
  const handleGenerarInformeWord = useCallback(async () => {
    if (!useAPI) {
      toast.info('El informe en Word se genera con los datos de una auditoría registrada.');
      return;
    }
    setGenerandoWord(true);
    toast.loading('Generando el informe preliminar en Word...', { id: 'informe-word' });
    try {
      const { generarInformePreliminarWord } = await import('./services/informeWordEM-FO-003');
      const generado = await generarInformePreliminarWord(id);
      setBorradorWord(generado);
      setVistaWordAbierta(true);
      toast.success('Informe generado. Revíselo, descárguelo y complételo en Word; el área auditada aún no ha sido notificada.', { id: 'informe-word', duration: 7000 });
    } catch (err: any) {
      console.error('[Comunicación] Error generando el informe preliminar en Word:', err);
      toast.error(err?.message || 'No se pudo generar el informe preliminar', { id: 'informe-word' });
    } finally {
      setGenerandoWord(false);
    }
  }, [useAPI, id]);

  const handleDescargarWord = useCallback(() => {
    if (borradorWord) descargarArchivo(borradorWord.blob, borradorWord.nombreArchivo);
  }, [borradorWord]);

  /** Revisa el archivo elegido y pide confirmación antes de notificar. */
  const handleElegirInformeFinal = useCallback((archivo: File | undefined) => {
    if (informeSubidoValido(archivo)) setArchivoPorNotificar(archivo);
  }, []);

  // Solo al subir el informe que terminó el auditor se notifica al área auditada y empieza el plazo
  const handleNotificarInformePreliminar = useCallback(async () => {
    if (!archivoPorNotificar) return;
    setNotificandoInforme(true);
    try {
      const res = await controlInternoService.generarInformePreliminar(id, archivoPorNotificar);
      toast.success(res?.mensaje || 'Informe preliminar notificado');
      if (res?.areaNotificada === false) {
        // No se pudo avisar al área auditada: se dice por qué, para corregirlo y volver a notificar (EFDS-2350)
        toast.error(`No se notificó al área auditada: ${res.motivoNoNotificada || 'motivo desconocido'}.`, { duration: 12000 });
      }
      setArchivoPorNotificar(null);
      setBorradorWord(null);
      setInformePreliminar(prev => ({ ...prev, generado: true }));
      await cargarDatos();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo subir el informe preliminar');
    } finally {
      setNotificandoInforme(false);
    }
  }, [archivoPorNotificar, id, cargarDatos]);

  const handleDescargarInformeNotificado = useCallback(
    () => descargarInformeGuardado(informeNotificado, 'preliminar'),
    [informeNotificado],
  );

  // Informe final: igual que el preliminar. "Generar" llena el EM-FO-003 en Word con el resultado
  // de la controversia; solo al subir el que terminó el auditor se notifica al área auditada.
  const handleGenerarInformeFinalWord = useCallback(async () => {
    if (estadoComunicacion?.hayControversiasPendientes) {
      toast.error('No se puede generar el Informe Final mientras existan controversias pendientes de decisión');
      return;
    }
    if (!useAPI) {
      toast.info('El informe en Word se genera con los datos de una auditoría registrada.');
      return;
    }
    setGenerandoWordFinal(true);
    toast.loading('Generando el informe final en Word...', { id: 'informe-final-word' });
    try {
      const { generarInformeFinalWord } = await import('./services/informeWordEM-FO-003');
      const generado = await generarInformeFinalWord(id, plazoPlanValido(informeFinal.plazosPlanMejora));
      setBorradorWordFinal(generado);
      setVistaWordFinalAbierta(true);
      toast.success('Informe final generado. Revíselo, descárguelo y complételo en Word; el área auditada aún no ha sido notificada.', { id: 'informe-final-word', duration: 7000 });
    } catch (err: any) {
      console.error('[Comunicación] Error generando el informe final en Word:', err);
      toast.error(err?.message || 'No se pudo generar el informe final', { id: 'informe-final-word' });
    } finally {
      setGenerandoWordFinal(false);
    }
  }, [estadoComunicacion, useAPI, id, informeFinal.plazosPlanMejora]);

  const handleDescargarWordFinal = useCallback(() => {
    if (borradorWordFinal) descargarArchivo(borradorWordFinal.blob, borradorWordFinal.nombreArchivo);
  }, [borradorWordFinal]);

  const handleElegirInformeFinalDefinitivo = useCallback((archivo: File | undefined) => {
    if (informeSubidoValido(archivo)) setArchivoFinalPorNotificar(archivo);
  }, []);

  // Al subir el informe final terminado se guarda en el expediente y se avisa al área auditada
  // que tiene el plazo fijado (30 días calendario por defecto) para presentar el plan de mejoramiento
  const handleNotificarInformeFinal = useCallback(async () => {
    if (!archivoFinalPorNotificar) return;
    setNotificandoFinal(true);
    try {
      const res = await controlInternoService.generarInformeFinal(
        id,
        archivoFinalPorNotificar,
        plazoPlanValido(informeFinal.plazosPlanMejora),
      );
      toast.success(res?.mensaje || 'Informe final notificado');
      if (res?.areaNotificada === false) {
        toast.error('No se notificó al área auditada: revise el responsable del área registrado en la auditoría.', { duration: 12000 });
      }
      setArchivoFinalPorNotificar(null);
      setBorradorWordFinal(null);
      setInformeFinal(prev => ({ ...prev, fecha: new Date().toISOString(), generado: true }));
      await cargarDatos();
      setSeccionActual(4); // Pasar a Plan de Mejoramiento
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo subir el informe final');
    } finally {
      setNotificandoFinal(false);
    }
  }, [archivoFinalPorNotificar, id, cargarDatos, informeFinal.plazosPlanMejora]);

  const handleDescargarInformeFinalNotificado = useCallback(
    () => descargarInformeGuardado(informeFinalNotificado, 'final'),
    [informeFinalNotificado],
  );

  const handleDescargarPDFFinal = useCallback(async () => {
    if (!informeFinal.generado) return;
    const { exportarPDFInformeAuditoria } = await import('./services/exportarPDFInformeAuditoria');
    const hallazgosParaPDF = (hallazgos || []).map((h) => ({
      codigo: h.codigo,
      titulo: h.titulo,
      gravedad: h.gravedad,
      descripcion: h.descripcion || '',
      criterioIncumplido: h.criterioIncumplido,
      causas: h.causas,
      efectos: h.efectos,
      recomendaciones: h.recomendaciones,
      estadoFinal: h.estado,
      decisionAuditor: h.decisionAuditor,
      fundamentacionTecnica: (h as any).fundamentacionTecnica,
      respuestaAuditado: h.observacionesControversia || h.argumentosControversia,
      soporteAuditado: nombreSoporteLegible(h.documentoControversiaNombre),
      fechaDecision: h.fechaDecision,
    }));
    const { generarContenidoInformeIA, aplicarContenidoIA } = await import('./services/generarContenidoInformeIA');
    
    const auditoriaBase = mapearAuditoriaParaPDF(auditoria, informeFinal);
    let auditoriaFinal = { ...auditoriaBase };

    toast.loading('Generando contenido del informe...', { id: 'pdf-gen-final' });
    try {
      const contenidoIA = await generarContenidoInformeIA(
        auditoriaBase,
        hallazgosParaPDF,
        (msg) => toast.loading(msg, { id: 'pdf-gen-final' })
      );
      auditoriaFinal = aplicarContenidoIA(auditoriaBase, contenidoIA);
      
      let informeFinalMapeado = { ...informeFinal };
      if (!informeFinal.observacionesFinales && ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones)) {
        informeFinalMapeado = { ...informeFinalMapeado, observacionesFinales: ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones) };
      }

      toast.success('Contenido generado. Descargando PDF...', { id: 'pdf-gen-final' });
      await exportarPDFInformeAuditoria('final', auditoriaFinal, informeFinalMapeado, hallazgosParaPDF);
    } catch (err) {
      console.error('Error IA Final:', err);
      await exportarPDFInformeAuditoria('final', auditoriaBase, informeFinal, hallazgosParaPDF);
    } finally {
      toast.dismiss('pdf-gen-final');
    }
  }, [auditoria, hallazgos, informeFinal]);

  useEffect(() => {
    if (onRegisterActions) {
      onRegisterActions({
        generarInforme: async () => {
          if (seccionActual === 1) {
            // Antes de notificar solo se genera el Word; después se descarga el que se notificó (EFDS-2455)
            if (!informePreliminar.generado) {
              await handleGenerarInformeWord();
            } else {
              await handleDescargarInformeNotificado();
            }
            return true;
          } else if (seccionActual === 3) {
            // Igual que el preliminar: antes de notificar se genera el Word; después se descarga
            // el que se notificó (o el PDF de las auditorías cerradas antes de este cambio)
            if (!informeFinal.generado) {
              await handleGenerarInformeFinalWord();
            } else if (informeFinalNotificado) {
              await handleDescargarInformeFinalNotificado();
            } else {
              await handleDescargarPDFFinal();
            }
            return true;
          }
          return false;
        }
      });
    }
  }, [
    seccionActual,
    informePreliminar.generado,
    informeFinal.generado,
    informeFinalNotificado,
    handleGenerarInformeWord,
    handleDescargarInformeNotificado,
    handleGenerarInformeFinalWord,
    handleDescargarInformeFinalNotificado,
    handleDescargarPDFFinal,
    onRegisterActions
  ]);

  const cargarPlanesParaVerificacion = useCallback(async () => {
    if (!useAPI || !enSeguimiento) return;
    setLoadingVerificacion(true);
    try {
      const planes = await controlInternoService.getPlanesMejoramientoByAuditoria(id);
      setPlanesParaVerificacion(Array.isArray(planes) ? planes : []);
    } catch {
      setPlanesParaVerificacion([]);
    } finally {
      setLoadingVerificacion(false);
    }
  }, [id, useAPI, enSeguimiento]);

  const cargarResumenCierre = useCallback(async () => {
    if (!useAPI || !enSeguimiento) return;
    try {
      const res = await controlInternoService.getResumenEjecutivoCierre(id);
      setResumenCierre(res);
      setLeccionesAprendidas(res?.leccionesAprendidas ?? '');
      setRecomendacionesFuturas(res?.recomendacionesFuturasAuditorias ?? '');
      setInformeCierreAprobado(!!res?.informeCierreAprobado);
    } catch {
      setResumenCierre(null);
    }
  }, [id, useAPI, enSeguimiento]);

  useEffect(() => {
    if (enSeguimiento && seccionActual === 5) cargarPlanesParaVerificacion();
  }, [enSeguimiento, seccionActual, cargarPlanesParaVerificacion]);

  useEffect(() => {
    if (enSeguimiento && seccionActual === 6) cargarResumenCierre();
  }, [enSeguimiento, seccionActual, cargarResumenCierre]);

  // Si soloSeguimiento (tab Seguimiento del expediente), mostrar sección 5 por defecto (Informe Ejecutivo)
  useEffect(() => {
    if (soloSeguimiento && (seccionActual < 5 || seccionActual > 7)) {
      setSeccionActual(5);
    }
  }, [soloSeguimiento]);

  // ✅ El plan está "listo para avanzar" SOLO cuando fue aprobado por el Jefe OCI
  // Estados válidos: aprobado | en_ejecucion | completado
  // Estados que BLOQUEAN: borrador | revision | rechazado | vencido | null
  const ESTADOS_PLAN_APROBADOS = ['aprobado', 'en_ejecucion', 'completado'];
  const planAprobado = planCreado && planEstado !== null && ESTADOS_PLAN_APROBADOS.includes(planEstado);
  // Sin hallazgos no hay plan de mejoramiento que crear (EFDS-2503): no se exige para finalizar.
  // Si el servidor no manda el conteo, se sigue exigiendo el plan.
  const sinHallazgos = estadoComunicacion?.totalHallazgos === 0;
  const planListo = planAprobado || sinHallazgos;

  const progreso = useMemo(() => {
    let c = 0;
    if (estadoComunicacion?.informePreliminarGenerado) c++;
    if (!estadoComunicacion?.hayControversiasPendientes) c++;
    if (informeFinal.generado) c++;
    if (planListo) c++;  // ← exige aprobación, salvo que no haya hallazgos
    return Math.round((c / 4) * 100);
  }, [estadoComunicacion, informeFinal.generado, planListo]);

  const puedeAvanzar = useMemo(() => {
    return (estadoComunicacion?.informePreliminarGenerado ?? false) &&
           !estadoComunicacion?.hayControversiasPendientes &&
           informeFinal.generado &&
           planListo;  // ← bloquea si el plan está en borrador/revisión (sin hallazgos no se exige)
  }, [estadoComunicacion, informeFinal.generado, planListo]);

  // Texto de estado del plan para mostrar en UI
  const planEstadoTexto: Record<string, { label: string; color: string; descripcion: string }> = {
    borrador:     { label: 'Borrador',      color: 'text-gray-500',  descripcion: 'El plan aún no ha sido enviado a revisión.' },
    revision:     { label: 'En Revisión',   color: 'text-amber-600', descripcion: 'El Jefe OCI está revisando el plan. Espere la aprobación.' },
    aprobado:     { label: 'Aprobado',      color: 'text-green-600', descripcion: 'El plan fue aprobado. Puede avanzar a Seguimiento.' },
    en_ejecucion: { label: 'En Ejecución',  color: 'text-blue-600',  descripcion: 'El plan está en ejecución.' },
    completado:   { label: 'Completado',    color: 'text-green-700', descripcion: 'El plan fue completado.' },
    rechazado:    { label: 'Rechazado',     color: 'text-red-600',   descripcion: 'El plan fue rechazado. Debe ser corregido y reenviado.' },
    vencido:      { label: 'Vencido',       color: 'text-red-700',   descripcion: 'El plan ha vencido.' },
  };

  const todasAccionesVerificadas = useMemo(() => {
    let total = 0;
    let sinVerificar = 0;
    let incumplidas = 0;
    for (const plan of planesParaVerificacion) {
      const acciones = plan.acciones || [];
      for (const a of acciones) {
        total++;
        const e = String(a?.estadoVerificacionOci ?? '').trim().toLowerCase();
        if (!e || e === 'sin_verificar') {
          sinVerificar++;
        } else if (e === 'incumplida') {
          incumplidas++;
        }
        // 'cumplida' y 'parcial' se consideran verificadas (válidas para cerrar)
      }
    }
    // Puede cerrar si está 100% verificado y no existe ninguna incumplida.
    // Mantener el comportamiento de "si no hay acciones, permitir acceso" (total === 0).
    return total === 0 || (sinVerificar === 0 && incumplidas === 0);
  }, [planesParaVerificacion]);



  // NOTA: las acciones `aceptarHallazgo` y `presentarControversia` son del AUDITADO
  // y se invocan desde el Portal Transaccional (MisAuditoriasControlInterno.tsx).
  // El backoffice del auditor NO las expone — solo consume sus resultados (estado del
  // Función para descargar el documento de la controversia (si se subió con la controversia,
  // la lógica puede variar, asumiendo que el backend retorna la URL o el ID del documento en la data del 
  // hallazgo + argumentos + documento adjunto) para luego tomar la decisión.

  const fixEncoding = (str: string) => {
    if (!str) return str;
    try {
      return decodeURIComponent(escape(str));
    } catch (e) {
      return str;
    }
  };

  const handleDescargarDocumentoControversia = async (url: string, nombre: string) => {
    try {
      toast.loading('Descargando documento...', { id: 'descarga-doc' });
      // El servicio compartido de este microfrontend no tiene descarga de documentos:
      // se descarga directo del endpoint, igual que en el expediente.
      const res = await fetch(urlDocumento(url, 'download'), { headers: getDefaultHeaders() });
      if (!res.ok) throw new Error(res.status === 401 ? 'No autorizado' : `Error ${res.status} al descargar`);
      const blob = await res.blob();
      const windowUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = windowUrl;
      a.download = fixEncoding(nombre) || 'Documento_Controversia';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(windowUrl);
      toast.success('Documento descargado con éxito', { id: 'descarga-doc' });
    } catch (error) {
      console.error('Error descargando documento:', error);
      const detalle = error instanceof Error ? error.message : '';
      toast.error('No se pudo descargar el documento', { id: 'descarga-doc', description: detalle || undefined });
    }
  };

  const handleDecisionAuditor = async (hallazgoId: string, tipoDecision: 'ratificado' | 'modificado' | 'retirado' | 'devolver', fundamentacion: string) => {
    if (!fundamentacion?.trim()) {
      toast.error('La fundamentación técnica/observación es obligatoria');
      return;
    }
    if (!useAPI) {
      setHallazgos(prev => prev.map(h => h.id === hallazgoId ? { 
        ...h, 
        estado: tipoDecision === 'devolver' ? 'en-controversia' : tipoDecision, 
        controversiaTurno: tipoDecision === 'devolver' ? 'auditado' : null,
        decisionAuditor: tipoDecision === 'devolver' ? undefined : tipoDecision, 
        fundamentacionTecnica: fundamentacion 
      } : h));
      setModalDecisionHallazgoId(null);
      toast.success(tipoDecision === 'devolver' ? 'Controversia devuelta con observaciones' : `Decisión registrada: ${tipoDecision}`);
      return;
    }
    try {
      await controlInternoService.decisionAuditor(hallazgoId, { tipoDecision, fundamentacionTecnica: fundamentacion });
      toast.success(tipoDecision === 'devolver' ? 'Controversia devuelta con observaciones' : `Decisión registrada: ${tipoDecision}`);
      setModalDecisionHallazgoId(null);
      await cargarDatos();
    } catch (err: any) {
      toast.error(err?.message || 'Error al registrar decisión');
    }
  };



  // Informe ejecutivo (EFDS-2521): "Generar" llena el EM-FO-003 sin nombres de personas, con las
  // observaciones finales y el plazo del plan. No aprueba, no notifica ni cambia estados.
  const handleGenerarInformeEjecutivoWord = useCallback(async () => {
    const observaciones = informeEjecutivo.observacionesFinales?.trim();
    if (!observaciones) {
      toast.error('Escriba las Observaciones Finales / Conclusiones: van en el informe ejecutivo.');
      return;
    }
    if (!useAPI) {
      toast.info('El informe en Word se genera con los datos de una auditoría registrada.');
      return;
    }
    setGenerandoWordEjecutivo(true);
    toast.loading('Generando el informe ejecutivo en Word...', { id: 'informe-ejecutivo-word' });
    try {
      // Las observaciones quedan guardadas para el informe de cierre
      await controlInternoService.updateInformeCierre(id, { leccionesAprendidas: observaciones }).catch(() => null);
      const { generarInformeEjecutivoWord } = await import('./services/informeWordEM-FO-003');
      const generado = await generarInformeEjecutivoWord(id, {
        plazoDias: plazoPlanValido(informeEjecutivo.plazosPlanMejora),
        observacionesFinales: observaciones,
      });
      setBorradorWordEjecutivo(generado);
      setVistaWordEjecutivoAbierta(true);
      controlInternoService.registrarBorradorInformeEjecutivo(id).catch(() => null);
      toast.success('Informe ejecutivo generado. Revíselo, descárguelo y complételo en Word; todavía no está aprobado.', { id: 'informe-ejecutivo-word', duration: 7000 });
    } catch (err: any) {
      console.error('[Seguimiento] Error generando el informe ejecutivo en Word:', err);
      toast.error(err?.message || 'No se pudo generar el informe ejecutivo', { id: 'informe-ejecutivo-word' });
    } finally {
      setGenerandoWordEjecutivo(false);
    }
  }, [informeEjecutivo.observacionesFinales, informeEjecutivo.plazosPlanMejora, useAPI, id]);

  const handleDescargarWordEjecutivo = useCallback(() => {
    if (borradorWordEjecutivo) descargarArchivo(borradorWordEjecutivo.blob, borradorWordEjecutivo.nombreArchivo);
  }, [borradorWordEjecutivo]);

  const handleElegirInformeEjecutivo = useCallback((archivo: File | undefined) => {
    if (!puedeAprobarEjecutivo) {
      toast.error('Solo quien tiene el permiso de aprobar auditorías (Jefe OCI) puede subir y aprobar el informe ejecutivo.');
      return;
    }
    if (informeSubidoValido(archivo)) setArchivoEjecutivoPorAprobar(archivo);
  }, [puedeAprobarEjecutivo]);

  // Al subir el informe ejecutivo terminado queda la aprobación del Jefe OCI y se notifica con el archivo
  const handleAprobarInformeEjecutivo = useCallback(async () => {
    if (!archivoEjecutivoPorAprobar) return;
    setAprobandoEjecutivo(true);
    try {
      const res = await controlInternoService.generarInformeEjecutivo(id, archivoEjecutivoPorAprobar);
      if (res?.notificados) toast.success(res.mensaje || 'Informe ejecutivo aprobado');
      else toast.warning(res?.mensaje || 'Informe ejecutivo aprobado, sin destinatarios para el aviso.', { duration: 10000 });
      setArchivoEjecutivoPorAprobar(null);
      setBorradorWordEjecutivo(null);
      setInformeEjecutivo(prev => ({ ...prev, fecha: new Date().toISOString(), generado: true }));
      await cargarDatos();
      setSeccionActual(6); // Pasar a Verificación
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo aprobar el informe ejecutivo');
    } finally {
      setAprobandoEjecutivo(false);
    }
  }, [archivoEjecutivoPorAprobar, id, cargarDatos]);

  const handleDescargarInformeEjecutivoAprobado = useCallback(
    () => descargarInformeGuardado(informeEjecutivoAprobado, 'ejecutivo'),
    [informeEjecutivoAprobado],
  );

  const handleFinalizarComunicacion = useCallback(async () => {
    if (auditoriaFinalizada) {
      return;
    }

    if (!puedeAvanzar) {
      toast.error('Debe completar todas las secciones antes de finalizar');
      return;
    }

    if (finalizacionesEnCurso.has(id)) return;
    finalizacionesEnCurso.add(id);

    if (useAPI) {
      try {
        await controlInternoService.updateEstadoKanbanAuditoria(id, 'Seguimiento');
        comunicacionesFinalizadas.add(id);
        toast.success('Fase de Comunicación completada. Continúe con Verificación de Cumplimiento e Informe de Cierre.');
        setPasamosASeguimiento(true);
        setSeccionActual(5);
        onComunicacionCompletada?.();
      } catch (err: any) {
        toast.error(err?.message || 'Error al finalizar la comunicación');
      } finally {
        finalizacionesEnCurso.delete(id);
      }
    } else {
      toast.success('Fase de Comunicación completada. Continúe con Verificación e Informe de Cierre.');
      setPasamosASeguimiento(true);
      setSeccionActual(5);
      onComunicacionCompletada?.();
    }
  }, [auditoriaFinalizada, puedeAvanzar, useAPI, id, onComunicacionCompletada]);

  // Autoguardar el avance a Seguimiento cuando se cumplan las condiciones (Plan creado y finalizado)
  useEffect(() => {
    if (auditoriaFinalizada) return;
    if (comunicacionesFinalizadas.has(id)) return;
    if (puedeAvanzar && !enSeguimiento && !pasamosASeguimiento) {
      handleFinalizarComunicacion();
    }
  }, [auditoriaFinalizada, puedeAvanzar, enSeguimiento, pasamosASeguimiento, handleFinalizarComunicacion, id]);

  // ====================================
  // RENDER
  // ====================================

  const duracionDias = auditoria.esTerritoriales ? 2 : 10; // SEDE: 10-15d, TERRITORIAL: 2d
  return (
    <div className={embedded ? 'space-y-4' : 'min-h-screen bg-[#F8FAFC] pb-20'}>
      <div className={embedded ? 'space-y-4' : 'max-w-7xl mx-auto px-4 md:px-8 space-y-8 pt-6'}>
        
        {/* HEADER - oculto en modo embebido (el expediente ya tiene Card de fase) */}
        {!embedded && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-gradient-to-br from-[#003DA5] via-[#002B7A] to-[#001D52] text-white rounded-2xl shadow-2xl p-8 relative overflow-hidden"
        >
          {/* Elementos decorativos premium */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -mr-32 -mt-32 blur-3xl animate-pulse" />
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-blue-400/10 rounded-full -ml-24 -mb-24 blur-2xl" />

          <div className="flex flex-col md:flex-row items-center justify-between gap-8 relative z-10">
            <div className="flex flex-col xl:flex-row items-center gap-6 text-center md:text-left">
              <div className="flex flex-col md:flex-row items-center gap-6">
                <div className="w-16 h-16 bg-white/10 backdrop-blur-xl rounded-2xl flex items-center justify-center shadow-inner border border-white/20 shrink-0">
                  <FileText className="w-8 h-8 text-blue-200" />
                </div>
                <div>
                  <BadgeSIGL variant="info" className="bg-white/20 text-white border-white/30 backdrop-blur-sm mb-2 uppercase tracking-widest text-[10px] font-black">
                    PROCESO DE AUDITORÍA
                  </BadgeSIGL>
                  <h1 className="text-3xl md:text-4xl font-black tracking-tight leading-tight">Fase de Comunicación</h1>
                  <p className="text-blue-100/80 text-lg font-medium mt-1">
                    {auditoria.codigo} <span className="mx-2 opacity-30">|</span> {auditoria.nombre}
                  </p>
                </div>
              </div>
              
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 mt-2 md:mt-0">
                <BadgeSIGL variant="info" className="bg-white/10 text-white border-white/10">
                  <Users className="w-3 h-3 mr-1" />
                  {typeof auditoria.auditorLider === 'string' ? auditoria.auditorLider : auditoria.auditorLider?.nombre || 'No asignado'}
                </BadgeSIGL>
                <BadgeSIGL variant="default" className="bg-white/10 text-white border-white/10">
                  <Calendar className="w-3 h-3 mr-1" />
                  Duración: {duracionDias} días
                </BadgeSIGL>
                <BadgeSIGL variant="warning" className="bg-amber-400/20 text-amber-200 border-amber-400/30">
                  <AlertCircle className="w-3 h-3 mr-1" />
                  {auditoria.hallazgos.length} Hallazgos
                </BadgeSIGL>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/10 min-w-[200px]">
              <div className="text-xs text-blue-100/60 uppercase tracking-widest font-bold mb-2">Progreso General</div>
              <div className="flex items-center gap-4">
                <div className="text-4xl font-black text-white">{progreso}%</div>
                <div className="flex-1">
                  <div className="h-2 bg-white/10 rounded-full overflow-hidden shadow-inner">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${progreso}%` }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                      className="h-full bg-gradient-to-r from-blue-400 to-indigo-400 shadow-[0_0_10px_rgba(96,165,250,0.5)]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
        )}

        {/* NAVEGACIÓN DE SECCIONES: Comunicación (1-4) o Seguimiento (5-6). Solo el tab Seguimiento del expediente muestra 5-6 (soloSeguimiento). */}
        <div className={embedded ? 'bg-white border-2 border-green-200 rounded-lg p-4' : 'bg-white/80 backdrop-blur-md rounded-2xl shadow-xl p-2 ring-1 ring-black/5 sticky top-6 z-40'}>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth p-1">
            {soloSeguimiento ? (
              // Strip Seguimiento: Ejecutivo | Verificación | Informe de Cierre
              [
                { id: 5, nombre: 'Informe Ejecutivo', icono: TrendingUp, completado: informeEjecutivo.generado },
                { id: 6, nombre: 'Verificación Cumplimiento', icono: ClipboardCheck, completado: todasAccionesVerificadas },
                { id: 7, nombre: 'Informe de Cierre', icono: BookOpen, completado: informeCierreAprobado },
              ].map((seccion, index) => {
                const puedeAcceder = 
                  seccion.id === 5 || 
                  (seccion.id === 6 && informeEjecutivo.generado) ||
                  (seccion.id === 7 && todasAccionesVerificadas);
                return (
                  <React.Fragment key={seccion.id}>
                    <button
                      onClick={() => puedeAcceder && setSeccionActual(seccion.id)}
                      className={`flex flex-col items-center gap-2 p-2 rounded-lg transition-all min-w-[100px] ${
                        seccionActual === seccion.id ? 'bg-blue-50 text-blue-700 ring-2 ring-blue-500 shadow-sm' : 'text-gray-400 hover:text-gray-600'
                      } ${!puedeAcceder ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <div className={`p-2 rounded-full ${seccionActual === seccion.id ? 'bg-blue-100' : 'bg-gray-100'}`}>
                        <seccion.icono className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold text-center leading-tight uppercase tracking-wider">{seccion.nombre}</span>
                      {seccion.completado && (
                        <div className="absolute -top-1 -right-1 bg-green-500 rounded-full p-0.5">
                          <CheckCircle2 className="w-3 h-3 text-white" />
                        </div>
                      )}
                    </button>
                    {index < 2 && <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />}
                  </React.Fragment>
                );
              })
            ) : (
              // Strip Comunicación: 1, 2, 3, 4
              [
                { id: 1, nombre: 'Informe Preliminar', icono: FileText, completado: informePreliminar.generado },
                { id: 2, nombre: 'Respuesta y Análisis', icono: MessageSquare, completado: !estadoComunicacion?.hayControversiasPendientes },
                { id: 3, nombre: 'Informe Final', icono: FileCheck, completado: informeFinal.generado },
                { id: 4, nombre: 'Plan de Mejoramiento', icono: ClipboardCheck, completado: planCompleto || (sinHallazgos && !planCreado) },
              ].map((seccion, index) => {
                const seccion1Completa = informePreliminar.generado;
                const seccion2Completa = !estadoComunicacion?.hayControversiasPendientes;
                const seccion3Completa = informeFinal.generado;
                const puedeAcceder =
                  seccion.id === 1 ||
                  (seccion.id === 2 && seccion1Completa) ||
                  (seccion.id === 3 && seccion1Completa && seccion2Completa) ||
                  (seccion.id === 4 && seccion1Completa && seccion2Completa && seccion3Completa);
                return (
                  <React.Fragment key={seccion.id}>
                    <button
                      onClick={() => puedeAcceder && setSeccionActual(seccion.id)}
                      disabled={!puedeAcceder}
                      title={!puedeAcceder ? 'Complete la sección anterior primero' : undefined}
                      className={`flex flex-col items-center justify-center gap-1 px-3 py-4 rounded-xl transition-all flex-1 min-w-[140px] min-h-[90px] text-center relative ${
                        !puedeAcceder ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                          : seccionActual === seccion.id ? (embedded ? 'bg-green-600 text-white shadow-md' : 'bg-gradient-to-br from-purple-500 to-purple-700 text-white shadow-xl scale-105 z-10')
                          : seccion.completado ? 'bg-green-50 text-green-700 hover:bg-green-100 border border-green-200' : 'bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200'
                      }`}
                    >
                      <seccion.icono className={`w-6 h-6 ${seccionActual === seccion.id ? 'animate-pulse' : ''}`} />
                      <span className="text-xs sm:text-sm font-bold leading-tight max-w-[120px]">{seccion.nombre}</span>
                      {seccion.completado && (
                        <div className="absolute top-2 right-2">
                          <CheckCircle2 className="w-4 h-4 text-current" />
                        </div>
                      )}
                    </button>
                    {index < 3 && <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />}
                  </React.Fragment>
                );
              })
            )}
          </div>
        </div>

        {/* CONTENIDO DINÁMICO - wrapper con estilo expediente cuando embedded */}
        <div className={embedded ? 'bg-white border-2 border-green-200 rounded-lg p-4 mt-4' : ''}>
        <AnimatePresence mode="wait">
          <motion.div
            key={seccionActual}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.3 }}
          >
            {seccionActual === 1 && (
              <SeccionInformePreliminar
                auditoria={{ ...auditoria, hallazgos }}
                informe={informePreliminar}
                setInforme={setInformePreliminar}
                onGenerarWord={handleGenerarInformeWord}
                generandoWord={generandoWord}
                hayBorradorWord={!!borradorWord}
                onVerWord={() => setVistaWordAbierta(true)}
                onDescargarWord={handleDescargarWord}
                onElegirInformeFinal={handleElegirInformeFinal}
                notificando={notificandoInforme}
                informeNotificado={informeNotificado}
                onDescargarInformeNotificado={handleDescargarInformeNotificado}
                loading={loading}
                embedded={embedded}
              />
            )}

            {seccionActual === 2 && (
              <SeccionGestionHallazgos
                auditoria={{ ...auditoria, hallazgos }}
                hallazgos={hallazgos}
                estadoComunicacion={estadoComunicacion}
                onDecisionAuditor={(hid) => setModalDecisionHallazgoId(hid)}
                onDecisionConfirmar={handleDecisionAuditor}
                loading={loading}
              />
            )}

            {seccionActual === 3 && (
              <SeccionInformeFinal
                auditoria={{ ...auditoria, hallazgos }}
                hallazgos={hallazgos}
                estadoComunicacion={estadoComunicacion}
                informe={informeFinal}
                setInforme={setInformeFinal}
                onPreview={() => setModalPreview({ tipo: 'final', abierto: true })}
                onDescargarPDF={handleDescargarPDFFinal}
                onGenerarWord={handleGenerarInformeFinalWord}
                generandoWord={generandoWordFinal}
                hayBorradorWord={!!borradorWordFinal}
                onVerWord={() => setVistaWordFinalAbierta(true)}
                onDescargarWord={handleDescargarWordFinal}
                onElegirInformeFinal={handleElegirInformeFinalDefinitivo}
                notificando={notificandoFinal}
                informeNotificado={informeFinalNotificado}
                onDescargarInformeNotificado={handleDescargarInformeFinalNotificado}
                loading={!!loading}
              />
            )}

            {seccionActual === 4 && (
              <SeccionPlanMejoramiento
                auditoria={auditoria}
                planCreado={planCreado}
                planEstado={planEstado}
                planEstadisticas={planEstadisticas}
                planAprobado={planAprobado}
                onCrearPlanMejoramiento={handleCrearPlanMejoramiento}
                hallazgosCount={hallazgos.filter(h => h.estado !== 'retirado').length}
                sinHallazgos={sinHallazgos}
                onIrAPlan={handleIrAVerPlan}
              />
            )}

            {seccionActual === 5 && soloSeguimiento && (
              <SeccionInformeEjecutivo
                auditoria={{ ...auditoria, hallazgos }}
                hallazgos={hallazgos}
                informe={informeEjecutivo}
                setInforme={setInformeEjecutivo}
                onPreview={() => setModalPreview({ tipo: 'ejecutivo', abierto: true })}
                onGenerarWord={handleGenerarInformeEjecutivoWord}
                generandoWord={generandoWordEjecutivo}
                hayBorradorWord={!!borradorWordEjecutivo}
                onVerWord={() => setVistaWordEjecutivoAbierta(true)}
                onDescargarWord={handleDescargarWordEjecutivo}
                onElegirInforme={handleElegirInformeEjecutivo}
                aprobando={aprobandoEjecutivo}
                puedeAprobar={puedeAprobarEjecutivo}
                informeAprobado={informeEjecutivoAprobado}
                onDescargarInformeAprobado={handleDescargarInformeEjecutivoAprobado}
              />
            )}

            {seccionActual === 6 && soloSeguimiento && (
              <SeccionVerificacionCumplimiento
                auditoriaId={id}
                planes={planesParaVerificacion}
                loading={loadingVerificacion}
                onRefrescar={cargarPlanesParaVerificacion}
                useAPI={readOnly ? false : useAPI}
                embedded={embedded}
                readOnly={readOnly}
              />
            )}

            {seccionActual === 7 && soloSeguimiento && (() => {
              const tieneDocumentoCierre = documentos.some(d =>
                d.id?.startsWith('doc-cierre') || /cierre|informe\s*de\s*cierre/i.test(d.nombre || '')
              );
              return (
              <SeccionInformeCierre
                auditoriaId={id}
                auditoriaCodigo={auditoria.codigo}
                auditoriaNombre={auditoria.nombre}
                resumen={resumenCierre}
                leccionesAprendidas={leccionesAprendidas}
                recomendacionesFuturas={recomendacionesFuturas}
                informeCierreAprobado={informeCierreAprobado}
                loading={loadingInformeCierre}
                tieneDocumentoCierre={tieneDocumentoCierre}
                onLeccionesChange={setLeccionesAprendidas}
                onRecomendacionesChange={setRecomendacionesFuturas}
                onDescargarPDF={async () => {
                  try {
                    const totalHallazgos = hallazgos.length;
                    const hallazgosCriticos = hallazgos.filter((h) => String(h.gravedad || '').toUpperCase() === 'CRITICO').length;
                    const hallazgosMayores = hallazgos.filter((h) => String(h.gravedad || '').toUpperCase() === 'GRAVE').length;
                    const hallazgosMenores = hallazgos.filter((h) => {
                      const g = String(h.gravedad || '').toUpperCase();
                      return g === 'MODERADO' || g === 'LEVE';
                    }).length;

                    const datos: import('./services/exportarPDFInformeCierreEjecutivo').DatosInformeCierre = {
                      auditoria: {
                        codigo: auditoria.codigo,
                        nombre: auditoria.nombre,
                        tipo: (auditoria as any).tipo || (auditoria as any).tipoAuditoria,
                        estado: (auditoria as any).estado || estadoAuditoriaProp,
                        areaAuditable: (auditoria as any).areaAuditable || (auditoria as any).areaResponsable || (auditoria as any).areaObjetivo || (auditoria as any).areaAuditada || (auditoria as any).territorial || auditoria.nombre,
                        procesoNombre: auditoria.proceso || (auditoria as any).procesoAuditado,
                        nivelRiesgo: (auditoria as any).nivelRiesgo || (auditoria as any).riesgoKanban || (auditoria as any).calificacionRiesgo || (auditoria as any).nivelRiesgoKanban,
                        auditorLider: typeof auditoria.auditorLider === 'string' ? auditoria.auditorLider : (auditoria as any).auditorLider?.nombre || (auditoria as any).auditorLiderNombre || '—',
                        auditorLiderEmail: (auditoria as any).auditorLiderEmail || (auditoria as any).auditorLider?.email || (auditoria as any).auditorLider?.correo || (auditoria as any).auditorLider?.persona?.email || (auditoria as any).emailAuditorLider || '—',
                        territorial: (auditoria as any).territorial || (auditoria as any).sede,
                        responsableArea: {
                          nombre: (auditoria as any).responsableArea?.nombre || (auditoria as any).responsableUnidad || (auditoria as any).responsable,
                          cargo: (auditoria as any).responsableArea?.cargo || (auditoria as any).cargo,
                          email: (auditoria as any).responsableArea?.email || (auditoria as any).responsableEmail,
                          telefono: (auditoria as any).responsableArea?.telefono,
                        },
                        equipoAuditores: (auditoria as any).equipoAuditores,
                        cronograma: { fechaInicio: auditoria.fechaInicio, fechaFin: auditoria.fechaFin },
                        progreso: { general: progreso },
                        estadisticas: {
                          ...auditoria.estadisticas,
                          hallazgosCriticos: (auditoria as any).hallazgosCriticos,
                          hallazgosMayores: (auditoria as any).hallazgosMayores,
                          hallazgosMenores: (auditoria as any).hallazgosMenores,
                          documentosCargados: documentos?.length || (auditoria as any).documentosCargados || (auditoria as any).totalDocumentos || 0,
                          notificacionesEnviadas: (auditoria as any).notificacionesEnviadas,
                        },
                      },
                      resumen: resumenCierre ? { 
                        ...resumenCierre, 
                        leccionesAprendidas, 
                        recomendacionesFuturasAuditorias: recomendacionesFuturas,
                        planVinculado: resumenCierre.planVinculado || resumenCierre.planCodigo || (planesParaVerificacion.length > 0 ? (planesParaVerificacion[0].codigo || planesParaVerificacion[0].id) : undefined)
                      } : null,
                      planes: planesParaVerificacion || [],
                      hallazgos: (auditoria.hallazgos || []).map((h: Hallazgo) => ({
                        id: h.id,
                        codigo: h.codigo,
                        titulo: h.titulo,
                        descripcion: h.descripcion || '',
                        gravedad: h.gravedad,
                        decisionAuditor: h.decisionAuditor,
                        estado: h.estado,
                        fundamentacionTecnica: h.fundamentacionTecnica,
                      })),
                    };
                    await exportarPDFInformeCierre(datos);
                    toast.success('Informe de cierre descargado');
                  } catch (err: any) {
                    toast.error(err?.message || 'Error al generar el PDF');
                  }
                }}
                onGuardarBorrador={readOnly ? async () => {} : async () => {
                  if (!useAPI) return;
                  setLoadingInformeCierre(true);
                  try {
                    await controlInternoService.updateInformeCierre(id, {
                      leccionesAprendidas,
                      recomendacionesFuturasAuditorias: recomendacionesFuturas,
                    });
                    toast.success('Borrador guardado');
                    cargarResumenCierre();
                  } catch (err: any) {
                    toast.error(err?.message || 'Error al guardar');
                  } finally {
                    setLoadingInformeCierre(false);
                  }
                }}
                onAprobar={readOnly ? async () => {} : async () => {
                  if (!useAPI) return;
                  if (!tieneDocumentoCierre) {
                    toast.error('Debe subir el Documento de Cierre antes de aprobar.');
                    return;
                  }
                  setLoadingInformeCierre(true);
                  try {
                    await controlInternoService.aprobarInformeCierre(id);
                    toast.success('Informe de cierre aprobado. Auditoría finalizada.');
                    setInformeCierreAprobado(true);
                    cargarResumenCierre();
                    onComunicacionCompletada?.();
                  } catch (err: any) {
                    toast.error(err?.message || 'Error al aprobar');
                  } finally {
                    setLoadingInformeCierre(false);
                  }
                }}
                puedeAprobar={readOnly ? false : todasAccionesVerificadas}
                useAPI={readOnly ? false : useAPI}
                embedded={embedded}
                readOnly={readOnly}
                onSubirDocumento={onSubirDocumento}
                onRecargarDocumentos={onRecargarDocumentos}
                totalHallazgos={resumenCierre?.totalHallazgos ?? (auditoria.hallazgos?.length ?? 0)}
                onFinalizarConDocumento={readOnly || !onSubirDocumento ? undefined : async (archivo, _comentarios) => {
                  if (!onSubirDocumento) return;
                  const ok = await onSubirDocumento(archivo, {
                    nombre: `Informe de Cierre - ${auditoria.codigo || auditoria.nombre}`,
                    tipoDocumento: 'informe',
                    etapa: 'cierre',
                  });
                  if (!ok) throw new Error('Error al subir');
                  await onRecargarDocumentos?.();
                  setLoadingInformeCierre(true);
                  try {
                    await controlInternoService.updateInformeCierre(id, {
                      leccionesAprendidas,
                      recomendacionesFuturasAuditorias: recomendacionesFuturas,
                    });
                    await controlInternoService.aprobarInformeCierre(id);
                    setInformeCierreAprobado(true);
                    cargarResumenCierre();
                    onComunicacionCompletada?.();
                  } finally {
                    setLoadingInformeCierre(false);
                  }
                }}
              />
            );
            })()}
          </motion.div>
        </AnimatePresence>
        </div>

        {/* BOTÓN FINALIZAR - solo cuando aún no está en Seguimiento y no es vista solo Seguimiento */}
        {!auditoriaFinalizada && !enSeguimiento && !soloSeguimiento && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className={embedded ? 'bg-white border-2 border-green-200 rounded-lg p-4 mt-4' : 'bg-white rounded-xl shadow-lg p-6'}
        >
          <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${puedeAvanzar ? 'p-4 bg-green-50/50 border border-green-200 rounded-lg' : ''}`}>
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">¿Listo para finalizar la comunicación?</h3>
              <p className="text-sm text-gray-600">
                {puedeAvanzar 
                  ? sinHallazgos && !planCreado
                    ? 'Todas las secciones completadas. Puede avanzar a Seguimiento (sin hallazgos no se requiere plan de mejoramiento).'
                    : 'Todas las secciones completadas. Puede avanzar a Seguimiento (el plan de mejoramiento ya fue creado con las acciones correctivas).'
                  : sinHallazgos
                    ? 'Complete: Informe Preliminar, Gestión Hallazgos e Informe Final para poder finalizar. Sin hallazgos no se requiere Plan de Mejoramiento.'
                    : 'Complete: Informe Preliminar, Gestión Hallazgos, Informe Final y Plan de Mejoramiento para poder finalizar.'}
              </p>
            </div>
            <Button
              size="sm"
              onClick={handleFinalizarComunicacion}
              disabled={!puedeAvanzar}
              className={`font-medium shrink-0 ${puedeAvanzar ? 'bg-green-600 hover:bg-green-700 text-white' : ''}`}
            >
              <Send className="w-4 h-4 mr-2" />
              Finalizar y Pasar a Seguimiento
            </Button>
          </div>
        </motion.div>
        )}

        {/* La presentación de controversia es una acción del auditado y se realiza
            desde el Portal Transaccional (MisAuditoriasControlInterno.tsx).
            En el backoffice del auditor el modal ya no se expone. */}

        {/* MODAL DECISIÓN DEL AUDITOR */}
        {modalDecisionHallazgoId && (
          <ModalDecisionAuditor
            hallazgo={hallazgos.find(h => h.id === modalDecisionHallazgoId)}
            onClose={() => setModalDecisionHallazgoId(null)}
            onConfirmar={handleDecisionAuditor}
          />
        )}

        {/* INFORME PRELIMINAR EN WORD (EFDS-2455) */}
        {vistaWordAbierta && borradorWord && (
          <ModalVistaInformeWord
            blob={borradorWord.blob}
            nombreArchivo={borradorWord.nombreArchivo}
            onDescargar={handleDescargarWord}
            onClose={() => setVistaWordAbierta(false)}
          />
        )}
        {archivoPorNotificar && (
          <ModalConfirmarNotificacionInforme
            archivo={archivoPorNotificar}
            responsable={(auditoria as any).responsableUnidad || (auditoria as any).responsableUnidadAuditada}
            enviando={notificandoInforme}
            onConfirmar={handleNotificarInformePreliminar}
            onClose={() => setArchivoPorNotificar(null)}
          />
        )}

        {/* INFORME FINAL EN WORD: mismo formato y mismo flujo que el preliminar */}
        {vistaWordFinalAbierta && borradorWordFinal && (
          <ModalVistaInformeWord
            tipo="final"
            blob={borradorWordFinal.blob}
            nombreArchivo={borradorWordFinal.nombreArchivo}
            onDescargar={handleDescargarWordFinal}
            onClose={() => setVistaWordFinalAbierta(false)}
          />
        )}
        {archivoFinalPorNotificar && (
          <ModalConfirmarNotificacionInforme
            tipo="final"
            plazoDias={plazoPlanValido(informeFinal.plazosPlanMejora)}
            archivo={archivoFinalPorNotificar}
            responsable={(auditoria as any).responsableUnidad || (auditoria as any).responsableUnidadAuditada}
            enviando={notificandoFinal}
            onConfirmar={handleNotificarInformeFinal}
            onClose={() => setArchivoFinalPorNotificar(null)}
          />
        )}

        {/* INFORME EJECUTIVO EN WORD (EFDS-2521): mismo formato y mismo flujo; lo aprueba el Jefe OCI */}
        {vistaWordEjecutivoAbierta && borradorWordEjecutivo && (
          <ModalVistaInformeWord
            tipo="ejecutivo"
            blob={borradorWordEjecutivo.blob}
            nombreArchivo={borradorWordEjecutivo.nombreArchivo}
            onDescargar={handleDescargarWordEjecutivo}
            onClose={() => setVistaWordEjecutivoAbierta(false)}
          />
        )}
        {archivoEjecutivoPorAprobar && (
          <ModalConfirmarNotificacionInforme
            tipo="ejecutivo"
            archivo={archivoEjecutivoPorAprobar}
            enviando={aprobandoEjecutivo}
            onConfirmar={handleAprobarInformeEjecutivo}
            onClose={() => setArchivoEjecutivoPorAprobar(null)}
          />
        )}

        {/* MODAL PREVIEW */}
        {modalPreview.abierto && (
          <ModalPreviewInforme
            tipo={modalPreview.tipo}
            auditoria={{ ...auditoria, hallazgos }}
            informe={
              modalPreview.tipo === 'preliminar' ? informePreliminar :
              modalPreview.tipo === 'ejecutivo' ? informeEjecutivo :
              informeFinal
            }
            onClose={() => setModalPreview({ tipo: '', abierto: false })}
          />
        )}
      </div>
    </div>
  );
};

// ====================================
// SECCIÓN 1: INFORME PRELIMINAR
// ====================================

const SeccionInformePreliminar: React.FC<{
  auditoria: Auditoria;
  informe: InformePreliminar;
  setInforme: React.Dispatch<React.SetStateAction<InformePreliminar>>;
  /** Llena el formato EM-FO-003 en Word; no notifica (EFDS-2455) */
  onGenerarWord: () => void;
  generandoWord?: boolean;
  hayBorradorWord?: boolean;
  onVerWord: () => void;
  onDescargarWord: () => void;
  /** Archivo que terminó el auditor: al confirmarlo se notifica al área auditada */
  onElegirInformeFinal: (archivo: File | undefined) => void;
  notificando?: boolean;
  informeNotificado?: { id: string; nombre?: string } | null;
  onDescargarInformeNotificado: () => void;
  loading?: boolean;
  embedded?: boolean;
}> = ({ auditoria, informe, onGenerarWord, generandoWord, hayBorradorWord, onVerWord, onDescargarWord, onElegirInformeFinal, notificando, informeNotificado, onDescargarInformeNotificado, loading, embedded = false }) => {
  const inputInformeRef = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-4">
      {/* Banner: Informe ya terminado */}
      {informe.generado && (
        <div className={`${embedded ? 'p-3' : 'p-4'} bg-green-50 border-2 border-green-300 rounded-lg flex items-center gap-3`}>
          <CheckCircle2 className="w-8 h-8 text-green-600 flex-shrink-0" />
          <div>
            <p className="font-bold text-green-900 text-lg">Informe Preliminar ya terminado</p>
            <p className="text-sm text-green-700">Área auditada notificada. Período de controversias en curso (5 días hábiles).</p>
          </div>
        </div>
      )}

      {/* Estadísticas de Hallazgos */}
      <CardSIGL className={embedded ? '!border !border-gray-200 !shadow-none' : ''}>
        <div className={embedded ? 'p-4' : 'p-6'}>
          <h3 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-green-600" />
            Resumen de Hallazgos Identificados
          </h3>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
              <div className="text-2xl font-bold text-gray-900">{informe.hallazgos}</div>
              <div className="text-xs text-gray-600">Total Hallazgos</div>
            </div>

            <div className="bg-red-50 rounded-lg p-3 border border-red-200">
              <div className="text-2xl font-bold text-red-700">{informe.graves}</div>
              <div className="text-xs text-red-600 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                Graves
              </div>
            </div>

            <div className="bg-yellow-50 rounded-lg p-3 border border-yellow-200">
              <div className="text-2xl font-bold text-yellow-700">{informe.moderados}</div>
              <div className="text-xs text-yellow-600">Moderados</div>
            </div>

            <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
              <div className="text-2xl font-bold text-blue-700">{informe.leves}</div>
              <div className="text-xs text-blue-600">Leves</div>
            </div>
          </div>
        </div>
      </CardSIGL>

      {/* Riesgos Identificados del Proceso */}
      {((auditoria as any).riesgosIdentificados?.length > 0
        || (auditoria as any).objetivo
        // Resultados registrados en Ejecución (EFDS-1636)
        || (auditoria as any).fortalezas?.length > 0
        || (auditoria as any).recomendacionesPorCategoria?.length > 0
        || (auditoria as any).conclusiones) && (
        <CardSIGL className={embedded ? '!border !border-gray-200 !shadow-none' : ''}>
          <div className={embedded ? 'p-4' : 'p-6'}>
            <h3 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Target className="w-5 h-5 text-purple-600" />
              Riesgos y Objetivos de la Auditoría
            </h3>

            {(auditoria as any).objetivo && (
              <div className="mb-4">
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Objetivo Técnico</span>
                <p className="text-[13px] text-gray-700 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100 italic">{(auditoria as any).objetivo}</p>
              </div>
            )}

            {(auditoria as any).alcance && (
              <div className="mb-4">
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Alcance de la Auditoría</span>
                <p className="text-[13px] text-gray-700 leading-relaxed">{(auditoria as any).alcance}</p>
              </div>
            )}

            {(auditoria as any).riesgosIdentificados?.length > 0 && (
              <div className="mb-4">
                <span className="text-xs font-bold text-red-400 uppercase tracking-wider block mb-2">Riesgos Específicos Identificados</span>
                <div className="grid grid-cols-1 gap-2">
                  {(auditoria as any).riesgosIdentificados.map((riesgo: string, idx: number) => (
                    <div key={idx} className="flex items-start gap-2 p-2.5 bg-red-50/50 border border-red-100 rounded-lg text-[13px] text-red-900 leading-relaxed">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                      {riesgo}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(auditoria as any).fortalezas?.length > 0 && (
              <div className="mb-4">
                <span className="text-xs font-bold text-green-500 uppercase tracking-wider block mb-2">Fortalezas Identificadas</span>
                <div className="grid grid-cols-1 gap-2">
                  {(auditoria as any).fortalezas.map((f: string, idx: number) => (
                    <div key={idx} className="flex items-start gap-2 p-2.5 bg-green-50/50 border border-green-100 rounded-lg text-[13px] text-green-900">
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-600 shrink-0 mt-0.5" />
                      {f}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(auditoria as any).recomendacionesPorCategoria?.length > 0 && (
              <div>
                <span className="text-xs font-bold text-blue-500 uppercase tracking-wider block mb-2">Recomendaciones por Categoría</span>
                <div className="space-y-3">
                  {(auditoria as any).recomendacionesPorCategoria.map((cat: any, idx: number) => (
                    <div key={idx} className="bg-blue-50/30 border border-blue-100 rounded-lg p-3">
                      <h4 className="text-[13px] font-bold text-blue-900 mb-2 uppercase">{cat.categoria}</h4>
                      <ul className="space-y-1">
                        {cat.items?.map((item: string, i: number) => (
                          <li key={i} className="text-[12px] text-blue-800 flex items-start gap-2">
                            <span className="shrink-0 mt-1.5 w-1 h-1 bg-blue-400 rounded-full" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(auditoria as any).conclusiones && (
              <div className="mt-4">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider block mb-2">Conclusiones registradas en Ejecución</span>
                <p className="text-[13px] text-gray-700 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100 whitespace-pre-wrap">{(auditoria as any).conclusiones}</p>
              </div>
            )}
          </div>
        </CardSIGL>
      )}
      <CardSIGL className={embedded ? '!border !border-gray-200 !shadow-none' : ''}>
        <div className={embedded ? 'p-4' : 'p-6'}>
          <h3 className="text-base font-semibold text-gray-900 mb-4">Detalle de Hallazgos</h3>
          <div className="space-y-3">
            {auditoria.hallazgos.map((hallazgo, index) => (
              <div key={hallazgo.id} className="border border-gray-200 rounded-lg p-4 hover:border-purple-300 transition-colors">
                <div className="flex items-start justify-between mb-2 gap-2">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">
                      {index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-semibold text-gray-900 truncate" title={hallazgo.titulo}>{hallazgo.titulo}</h4>
                      <p className="text-sm text-gray-600 mt-1 line-clamp-2" title={hallazgo.descripcion}>{hallazgo.descripcion}</p>
                    </div>
                  </div>
                  <BadgeSIGL variant={
                    hallazgo.gravedad === 'GRAVE' ? 'danger' :
                    hallazgo.gravedad === 'MODERADO' ? 'warning' : 'info'
                  } className="flex-shrink-0">
                    {hallazgo.gravedad}
                  </BadgeSIGL>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3 text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-gray-700">Causas:</span>
                    <div className="text-gray-600 mt-1 overflow-hidden">
                      {(hallazgo.causas?.length ? hallazgo.causas : (hallazgo as any).causa ? [(hallazgo as any).causa] : []).length ? (
                        <ul className="list-disc list-inside space-y-0.5">
                          {(hallazgo.causas?.length ? hallazgo.causas : [(hallazgo as any).causa]).map((c, i) => (
                            <li key={i} className="truncate" title={c}>{c}</li>
                          ))}
                        </ul>
                      ) : hallazgo.descripcion ? (
                        <p className="text-gray-600 truncate" title={hallazgo.descripcion}>{hallazgo.descripcion}</p>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className="font-medium text-gray-700">Efectos:</span>
                    <div className="text-gray-600 mt-1 overflow-hidden">
                      {(hallazgo.efectos?.length ? hallazgo.efectos : (hallazgo as any).efecto ? [(hallazgo as any).efecto] : []).length ? (
                        <ul className="list-disc list-inside space-y-0.5">
                          {(hallazgo.efectos?.length ? hallazgo.efectos : [(hallazgo as any).efecto]).map((e, i) => (
                            <li key={i} className="truncate" title={e}>{e}</li>
                          ))}
                        </ul>
                      ) : hallazgo.criterioIncumplido ? (
                        <p className="text-gray-600 truncate" title={hallazgo.criterioIncumplido}>{hallazgo.criterioIncumplido}</p>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className="font-medium text-gray-700">Recomendaciones:</span>
                    <div className="text-gray-600 mt-1 overflow-hidden">
                      {hallazgo.recomendaciones?.length ? (
                        <ul className="list-disc list-inside space-y-0.5">
                          {hallazgo.recomendaciones.map((r, i) => (
                            <li key={i} className="truncate" title={r}>{r}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardSIGL>

      {informe.generado && (
        <CardSIGL className={embedded ? '!border !border-green-200 !shadow-none' : ''}>
          <div className={`${embedded ? 'p-4' : 'p-6'} bg-green-50/50 border border-green-200 rounded-lg`}>
            <div className="flex flex-wrap gap-2">
              <span className="px-2 py-1 bg-green-200 text-green-800 rounded text-sm">{informe.hallazgos} hallazgos incluidos</span>
              <span className="px-2 py-1 bg-green-200 text-green-800 rounded text-sm">Área auditada notificada</span>
              <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-sm font-semibold">Período de controversias en curso (5 días hábiles)</span>
            </div>
          </div>
        </CardSIGL>
      )}

      {/* Informe preliminar en el formato EM-FO-003 (EFDS-2455): se genera en Word, el auditor lo
          termina fuera del sistema y solo al subir el definitivo se notifica al área auditada */}
      {!informe.generado ? (
        <CardSIGL className={embedded ? '!border !border-gray-200 !shadow-none' : ''}>
          <div className={embedded ? 'p-4' : 'p-6'} data-testid="pasos-informe-preliminar">
            <h3 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-700" />
              Informe preliminar — formato EM-FO-003 v03
            </h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">1</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Generar el informe</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Llena el formato con lo registrado en la auditoría. No notifica a nadie ni cambia el estado de los hallazgos; puede volver a generarlo las veces que necesite.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" onClick={onGenerarWord} disabled={loading || generandoWord || notificando} className="font-medium bg-[#003DA5] hover:bg-[#002D7A] text-white" data-testid="btn-generar-informe-word">
                      <FileText className="w-4 h-4 mr-2" />
                      {generandoWord ? 'Generando...' : hayBorradorWord ? 'Volver a generar' : 'Generar informe'}
                    </Button>
                    {hayBorradorWord && (
                      <>
                        <Button variant="outline" size="sm" onClick={onVerWord} className="font-medium">
                          <Eye className="w-4 h-4 mr-2" />
                          Vista previa
                        </Button>
                        <Button variant="outline" size="sm" onClick={onDescargarWord} className="font-medium" data-testid="btn-descargar-informe-word">
                          <Download className="w-4 h-4 mr-2" />
                          Descargar Word (.docx)
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">2</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Completarlo en Word</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Diligencie lo resaltado en amarillo (objetivo y riesgo del proceso, lo evidenciado, la evaluación del control interno y la fecha de la carta de representación) y ajuste lo que haga falta.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">3</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Subir el informe final y notificar</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Suba el informe terminado en Word (.docx) o PDF. Al confirmarlo se notifica al área auditada con el archivo adjunto y empiezan a correr los 5 días hábiles de controversia.
                  </p>
                  <input
                    ref={inputInformeRef}
                    type="file"
                    accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    data-testid="input-informe-preliminar-final"
                    onChange={(e) => {
                      onElegirInformeFinal(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" onClick={() => inputInformeRef.current?.click()} disabled={loading || notificando} className="font-medium bg-green-600 hover:bg-green-700 text-white" data-testid="btn-subir-informe-preliminar">
                      <Upload className="w-4 h-4 mr-2" />
                      {notificando ? 'Notificando...' : 'Subir informe final y notificar al área'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardSIGL>
      ) : (
        <div className="flex flex-wrap gap-3 justify-end">
          <Button variant="outline" size="sm" onClick={onDescargarInformeNotificado} disabled={!informeNotificado} className="font-medium" title={informeNotificado?.nombre}>
            <Download className="w-4 h-4 mr-2" />
            Descargar informe notificado
          </Button>
        </div>
      )}
    </div>
  );
};

// ====================================
// SECCIÓN 2: GESTIÓN DE HALLAZGOS - ÁREA AUDITADA
// ====================================

const SeccionGestionHallazgos: React.FC<{
  auditoria: Auditoria;
  hallazgos: Hallazgo[];
  estadoComunicacion: { conteo?: { pendiente: number; aceptado: number; enControversia: number } } | null;
  /** El auditor SOLO toma decisión sobre las controversias presentadas por el auditado.
   *  Aceptar y presentar controversia son acciones del auditado y viven en el portal. */
  onDecisionAuditor: (hallazgoId: string) => void;
  onDecisionConfirmar: (hallazgoId: string, tipo: 'ratificado' | 'modificado' | 'retirado', fundamentacion: string) => void;
  loading?: boolean;
}> = ({ hallazgos, estadoComunicacion, onDecisionAuditor, onDecisionConfirmar, loading }) => {
  const conteo = estadoComunicacion?.conteo || { pendiente: 0, aceptado: 0, enControversia: 0 };
  const pendientes = hallazgos.filter(h => h.estado === 'notificado');
  const aceptados = hallazgos.filter(h => h.estado === 'aceptado');
  const enControversia = hallazgos.filter(h => h.estado === 'en-controversia');
  const conDecision = hallazgos.filter(h => ['ratificado', 'modificado', 'retirado'].includes(h.estado || ''));

  const fixEncoding = (str: string) => {
    if (!str) return str;
    try {
      return decodeURIComponent(escape(str));
    } catch (e) {
      return str;
    }
  };

  // Visor del soporte de la controversia (EFDS-1080)
  const [soporteVisor, setSoporteVisor] = useState<{ id: string; nombre: string } | null>(null);
  const [soporteFallo, setSoporteFallo] = useState<string | null>(null);

  const abrirSoporteControversia = (id: string, nombre: string) => {
    setSoporteFallo(null);
    setSoporteVisor({ id, nombre });
  };

  const handleDescargarDocumentoControversia = async (url: string, nombre: string) => {
    try {
      toast.loading('Descargando documento...', { id: 'descarga-doc' });
      // El servicio compartido de este microfrontend no tiene descarga de documentos:
      // se descarga directo del endpoint, igual que en el expediente.
      const res = await fetch(urlDocumento(url, 'download'), { headers: getDefaultHeaders() });
      if (!res.ok) throw new Error(res.status === 401 ? 'No autorizado' : `Error ${res.status} al descargar`);
      const blob = await res.blob();
      const windowUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = windowUrl;
      a.download = fixEncoding(nombre) || 'Documento_Controversia';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(windowUrl);
      toast.success('Documento descargado con éxito', { id: 'descarga-doc' });
    } catch (error) {
      console.error('Error descargando documento:', error);
      const detalle = error instanceof Error ? error.message : '';
      toast.error('No se pudo descargar el documento', { id: 'descarga-doc', description: detalle || undefined });
    }
  };

  return (
    <div className="space-y-6">
      <CardSIGL>
        <div className="p-6 bg-gradient-to-r from-purple-50 to-blue-50">
          <h3 className="font-semibold text-gray-900 mb-2">Gestión de Hallazgos — Área Auditada</h3>
          <p className="text-sm text-gray-700 mb-4">
            El área auditada debe responder cada hallazgo dentro del período de 5 días hábiles: aceptarlo o presentar controversia con argumento escrito y documento adjunto obligatorio.
          </p>
          <div className="flex gap-4 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 bg-amber-400 rounded-full" />
              <span className="text-gray-600">{pendientes.length} Pendiente</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 bg-green-500 rounded-full" />
              <span className="text-gray-600">{aceptados.length} Aceptado</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 bg-orange-500 rounded-full" />
              <span className="text-gray-600">{enControversia.length} En controversia</span>
            </div>
          </div>
        </div>
      </CardSIGL>

      <div className="space-y-6">
        {hallazgos.map((hallazgo) => {
          const estado = hallazgo.estado || 'notificado';
          const pendiente = estado === 'notificado';
          const enControv = estado === 'en-controversia';
          const conDec = ['ratificado', 'modificado', 'retirado'].includes(estado);

          return (
            <CardSIGL key={hallazgo.id} className="overflow-hidden border border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
              <div className="bg-white p-5 lg:p-6 border-b border-gray-100">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-5">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-3 py-1 rounded-md bg-gray-100 text-gray-700 font-bold text-xs tracking-widest uppercase border border-gray-200 shadow-sm">
                        {hallazgo.codigo || hallazgo.id}
                      </span>
                    </div>
                    <h4 className="text-lg lg:text-xl font-bold text-gray-900 leading-tight">
                      {hallazgo.titulo || (hallazgo.descripcion ? hallazgo.descripcion.substring(0, 90) + '...' : 'Hallazgo sin título')}
                    </h4>
                  </div>
                  <BadgeSIGL variant={
                    conDec ? (estado === 'retirado' ? 'success' : estado === 'ratificado' ? 'danger' : 'info') :
                    enControv ? 'warning' : pendiente ? 'default' : 'success'
                  } className="flex-shrink-0 text-sm px-4 py-1.5 shadow-sm font-semibold rounded-full">
                    {estado === 'notificado' ? 'Pendiente respuesta' : estado.replace('-', ' ')}
                  </BadgeSIGL>
                </div>

                {/* Content */}
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed shadow-inner">
                    {hallazgo.descripcion}
                  </div>
                  
                  {hallazgo.criterioIncumplido && (
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-blue-50/50 border border-blue-100 text-sm text-gray-700">
                      <div className="p-1 bg-blue-100 rounded text-blue-600 shrink-0">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                      </div>
                      <p className="mt-0.5"><span className="font-bold text-gray-900">Criterio:</span> {hallazgo.criterioIncumplido}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Status & History Section */}
              <div className="bg-gray-50/80 p-5 lg:p-6">
                {pendiente && (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl border border-amber-200 bg-amber-50 shadow-sm">
                    <div className="p-3 bg-amber-100 rounded-full shrink-0 shadow-inner">
                      <Clock className="w-6 h-6 text-amber-600" />
                    </div>
                    <div className="text-sm text-amber-900 flex-1">
                      <span className="font-bold text-base block mb-1">Esperando respuesta del área auditada</span>
                      Tiene <span className="font-semibold">5 días hábiles</span> desde la notificación para aceptar el hallazgo o presentar controversia con argumentos y documento adjunto desde su Portal Transaccional.
                    </div>
                  </div>
                )}

                {(hallazgo.observacionesControversia || hallazgo.argumentosControversia || hallazgo.documentoControversiaNombre) && (
                  <div className={`bg-white border rounded-xl p-5 shadow-sm ${pendiente ? 'mt-4 border-gray-200' : 'border-amber-200'}`}>
                    <h5 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2 border-b pb-3">
                      <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                      Historial de la controversia
                    </h5>
                    
                    <div className="space-y-4">
                      {/* {hallazgo.argumentosControversia && (
                        <div className="relative pl-4 border-l-2 border-amber-300">
                          <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider block mb-1">Argumentos del área auditada</span>
                          <p className="text-sm text-gray-700 whitespace-pre-wrap">{hallazgo.argumentosControversia}</p>
                        </div>
                      )} */}
                      {hallazgo.observacionesControversia && (
                        <div className="relative pl-4 border-l-2 border-blue-300">
                          {/* <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block mb-1">Observaciones del auditor (Devolución)</span> */}
                          <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider block mb-1">Observaciones</span>
                          <p className="text-sm text-gray-700 whitespace-pre-wrap">{hallazgo.observacionesControversia}</p>
                        </div>
                      )}
                      {hallazgo.documentoControversiaNombre && (
                        <div className="pt-2 flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-sm font-medium bg-white text-gray-700 border-gray-300 hover:bg-gray-50 hover:text-[#003DA5] hover:border-[#003DA5] shadow-sm"
                            onClick={() => {
                              if (hallazgo.documentoControversiaUrl) {
                                abrirSoporteControversia(
                                  hallazgo.documentoControversiaUrl,
                                  fixEncoding(hallazgo.documentoControversiaNombre) || 'documento',
                                );
                              } else {
                                toast.error('El enlace del documento no está disponible.');
                              }
                            }}
                          >
                            <Eye className="w-4 h-4 mr-2" />
                            <span className="truncate max-w-[200px] sm:max-w-xs">{fixEncoding(hallazgo.documentoControversiaNombre)}</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-sm font-medium bg-white text-gray-700 border-gray-300 hover:bg-gray-50 hover:text-[#003DA5] hover:border-[#003DA5] shadow-sm"
                            onClick={() => {
                              if (hallazgo.documentoControversiaUrl) {
                                handleDescargarDocumentoControversia(hallazgo.documentoControversiaUrl, fixEncoding(hallazgo.documentoControversiaNombre) || 'documento');
                              } else {
                                toast.error('El enlace del documento no está disponible.');
                              }
                            }}
                          >
                            <Download className="w-4 h-4 mr-2" />
                            Descargar
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {enControv && (
                  <div className="mt-5">
                    {hallazgo.controversiaTurno === 'auditado' ? (
                      <div className="flex items-center gap-3 p-4 rounded-xl border border-blue-200 bg-blue-50 shadow-sm">
                        <div className="p-2 bg-blue-100 rounded-full shrink-0">
                          <Clock className="w-5 h-5 text-blue-600" />
                        </div>
                        <div className="text-sm text-blue-900">
                          <span className="font-bold">Esperando respuesta del área auditada</span> (devolución con observaciones).
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <Button className="bg-green-600 hover:bg-green-700 text-white shadow-md font-medium px-6" onClick={() => onDecisionAuditor(hallazgo.id)} disabled={loading}>
                          Tomar Decisión sobre Controversia
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {conDec && hallazgo.fundamentacionTecnica && (
                  <div className={`mt-5 p-5 rounded-xl border shadow-sm ${
                    estado === 'ratificado' ? 'bg-red-50/50 border-red-200' :
                    estado === 'retirado' ? 'bg-green-50/50 border-green-200' : 'bg-violet-50/50 border-violet-200'
                  }`}>
                    <div className="flex items-center gap-2 mb-3">
                      <span className={`font-bold text-sm uppercase tracking-wider ${
                        estado === 'ratificado' ? 'text-red-800' : estado === 'retirado' ? 'text-green-800' : 'text-violet-800'
                      }`}>
                        Decisión Final: {estado}
                      </span>
                    </div>
                    <p className="text-sm text-gray-800 bg-white p-4 rounded-lg border border-gray-100 shadow-sm leading-relaxed">
                      {hallazgo.fundamentacionTecnica}
                    </p>
                    {hallazgo.fechaDecision && (
                      <p className="text-xs mt-3 text-gray-500 flex items-center justify-end gap-1.5 font-medium">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(hallazgo.fechaDecision).toLocaleString()}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </CardSIGL>
          );
        })}
      </div>

      {/* Visor del soporte de la controversia (EFDS-1080) */}
      {soporteVisor && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5"
          onClick={() => setSoporteVisor(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${soporteVisor.nombre}`}
        >
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
          <div
            className="relative z-10 flex w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            style={{ height: '94vh', maxHeight: '94vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 rounded-t-xl bg-gradient-to-r from-[#1e5da8] to-[#2a6dbd] px-5 py-4 text-white">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold leading-tight">Vista previa del documento</h3>
                  <p className="mt-1 truncate text-sm text-blue-100" title={soporteVisor.nombre}>
                    {soporteVisor.nombre}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSoporteVisor(null)}
                  className="shrink-0 rounded-lg p-2 transition-colors hover:bg-white/15"
                  title="Cerrar vista previa"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-5 py-2.5">
              <span className="text-sm text-gray-600">Soporte del área auditada</span>
              <button
                type="button"
                onClick={() => handleDescargarDocumentoControversia(soporteVisor.id, soporteVisor.nombre)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100"
                title="Descargar soporte"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col bg-gray-200">
              {!soporteFallo && onlyOfficePuedeAbrir(soporteVisor.nombre) ? (
                <VisorOnlyOffice
                  origen="documentos"
                  id={soporteVisor.id}
                  onFallo={(motivo) => setSoporteFallo(motivo)}
                />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center bg-gray-100 px-6 text-center">
                  <FileText className="mb-3 h-14 w-14 text-gray-400" />
                  <h4 className="mb-2 text-base font-semibold text-gray-800">Vista previa no disponible</h4>
                  <p className="mb-4 max-w-md text-sm text-gray-600">
                    {soporteFallo || 'Este tipo de archivo no se puede previsualizar.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDescargarDocumentoControversia(soporteVisor.id, soporteVisor.nombre)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1e5da8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#174a8a]"
                  >
                    <Download className="h-4 w-4" />
                    Descargar archivo
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ====================================
// SECCIÓN 3: INFORME FINAL DE AUDITORÍA
// ====================================

const SeccionInformeFinal: React.FC<{
  auditoria: Auditoria;
  hallazgos?: Hallazgo[];
  estadoComunicacion?: { hayControversiasPendientes?: boolean; puedeGenerarInformeFinal?: boolean } | null;
  informe: InformeFinal;
  setInforme: React.Dispatch<React.SetStateAction<InformeFinal>>;
  /** Vista previa y PDF de las auditorías que cerraron el informe final antes del formato en Word */
  onPreview: () => void;
  onDescargarPDF?: () => void;
  /** Llena el formato EM-FO-003 en Word con el resultado de la controversia; no notifica */
  onGenerarWord: () => void;
  generandoWord?: boolean;
  hayBorradorWord?: boolean;
  onVerWord: () => void;
  onDescargarWord: () => void;
  /** Archivo que terminó el auditor: al confirmarlo se notifica al área auditada */
  onElegirInformeFinal: (archivo: File | undefined) => void;
  notificando?: boolean;
  informeNotificado?: { id: string; nombre?: string } | null;
  onDescargarInformeNotificado: () => void;
  loading?: boolean;
}> = ({ hallazgos = [], estadoComunicacion, informe, setInforme, onPreview, onDescargarPDF, onGenerarWord, generandoWord, hayBorradorWord, onVerWord, onDescargarWord, onElegirInformeFinal, notificando, informeNotificado, onDescargarInformeNotificado, loading }) => {
  const inputInformeRef = useRef<HTMLInputElement>(null);
  const hayBloqueo = estadoComunicacion?.hayControversiasPendientes ?? (hallazgos.filter(h => h.estado === 'en-controversia').length > 0);
  const enControversia = hallazgos.filter(h => h.estado === 'en-controversia').length;
  const calcularFechaLimiteEstimada = () => {
    const dias = parseInt(informe.plazosPlanMejora || '30', 10) || 30;
    // La base es hoy (fecha de generación/notificación del informe)
    const fechaBase = new Date();
    const fechaLimite = new Date(fechaBase);
    fechaLimite.setDate(fechaLimite.getDate() + dias);
    return fechaLimite.toLocaleDateString('es-CO');
  };
  return (
    <div className="space-y-6">
      {/* Banner: Informe Final ya terminado */}
      {informe.generado && (
        <div className="p-4 bg-green-50 border-2 border-green-300 rounded-lg flex items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-green-600 flex-shrink-0" />
          <div>
            <p className="font-bold text-green-900 text-lg">Informe Final ya terminado</p>
            <div className="flex flex-wrap gap-2 mt-1">
              <span className="px-2 py-0.5 bg-green-200 text-green-800 rounded text-xs font-semibold">Informe Final Generado</span>
              <span className="px-2 py-0.5 bg-amber-200 text-amber-800 rounded text-xs font-semibold">Período de controversias cerrado</span>
              <span className="px-2 py-0.5 bg-slate-200 text-slate-800 rounded text-xs font-semibold">Se han consolidado los hallazgos definitivos</span>
            </div>
          </div>
        </div>
      )}

      {/* BLOQUEO: No avanzar si hay controversias pendientes */}
      {hayBloqueo && !informe.generado && (
        <CardSIGL>
          <div className="p-6 bg-red-50 border-2 border-red-200 rounded-lg">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-8 h-8 text-red-600 flex-shrink-0" />
              <div>
                <p className="font-bold text-red-900">No se puede generar el Informe Final</p>
                <p className="text-sm text-red-700">
                  Existen {enControversia} controversia(s) pendiente(s) de decisión del auditor.
                </p>
                <p className="text-sm text-red-600 mt-1">
                  Vaya a <strong>Respuesta y Análisis</strong> (sección 2) y registre la decisión del auditor (Ratificado, Modificado o Retirado) para cada hallazgo en controversia.
                </p>
              </div>
            </div>
          </div>
        </CardSIGL>
      )}

      {/* Resumen */}
      <CardSIGL>
        <div className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Resultado de Hallazgos</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4 border border-blue-200">
              <div className="text-3xl font-bold text-blue-700 mb-1">{hallazgos.length}</div>
              <div className="text-sm text-blue-600">Total Hallazgos</div>
            </div>
            <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4 border border-green-200">
              <div className="text-3xl font-bold text-green-700 mb-1">
                {hallazgos.filter(h => h.estado === 'aceptado' || h.estado === 'retirado').length}
              </div>
              <div className="text-sm text-green-600">Cerrados</div>
            </div>
            <div className="bg-gradient-to-br from-violet-50 to-violet-100 rounded-lg p-4 border border-violet-200">
              <div className="text-3xl font-bold text-violet-700 mb-1">
                {hallazgos.filter(h => ['ratificado', 'modificado'].includes(h.estado || '')).length}
              </div>
              <div className="text-sm text-violet-600">Ratificados/Modificados</div>
            </div>
          </div>
        </div>
      </CardSIGL>

      {/* Hallazgos Finales */}
      <CardSIGL>
        <div className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Hallazgos Definitivos</h3>
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-purple-600" />
              <div>
                <p className="font-medium text-purple-900">
                  {hallazgos.filter(h => h.estado !== 'retirado').length} Hallazgos Definitivos
                </p>
                <p className="text-sm text-purple-700">
                  ({hallazgos.filter(h => h.estado === 'retirado').length} retirados por decisión del auditor)
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {hallazgos
              .filter(h => h.estado !== 'retirado')
              .map((hallazgo, index) => {
                // Respuesta del auditado y decisión del auditor que quedan en el informe final (EFDS-1637)
                const estadoHallazgo = hallazgo.estado || '';
                const respuesta = (hallazgo.observacionesControversia || hallazgo.argumentosControversia || '').trim();
                const decision = (hallazgo.decisionAuditor || estadoHallazgo).toLowerCase();
                const tieneDecision = ['ratificado', 'modificado', 'retirado'].includes(decision);
                const textoRespuesta = estadoHallazgo === 'aceptado'
                  ? 'Aceptó el hallazgo'
                  : respuesta || estadoHallazgo === 'en-controversia' || tieneDecision
                    ? 'Presentó controversia'
                    : 'Sin respuesta registrada';
                return (
                <div key={hallazgo.id} className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 bg-white rounded-lg flex items-center justify-center text-sm font-semibold border border-gray-300">
                        {index + 1}
                      </div>
                      <span className="font-medium text-gray-900">{hallazgo.titulo || hallazgo.descripcion?.substring(0, 50)}</span>
                    </div>
                    <BadgeSIGL variant={
                      (hallazgo.gravedad || '').toUpperCase() === 'GRAVE' || (hallazgo.gravedad || '').toUpperCase() === 'CRITICO' ? 'danger' :
                      (hallazgo.gravedad || '').toUpperCase() === 'MODERADO' ? 'warning' : 'info'
                    }>
                      {hallazgo.gravedad || 'N/A'}
                    </BadgeSIGL>
                  </div>
                  <div className="mt-3 ml-10 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                    <div className="bg-white rounded-md border border-gray-200 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 mb-1">Respuesta del área auditada</p>
                      <p className="font-medium text-gray-900">{textoRespuesta}</p>
                      {respuesta && (
                        <p className="text-gray-600 whitespace-pre-wrap mt-1 line-clamp-4">{respuesta}</p>
                      )}
                      {hallazgo.documentoControversiaNombre && (
                        <p className="text-xs text-gray-500 mt-1">Soporte: {nombreSoporteLegible(hallazgo.documentoControversiaNombre)}</p>
                      )}
                    </div>
                    <div className="bg-white rounded-md border border-gray-200 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#003DA5] mb-1">Análisis y decisión del auditor</p>
                      {tieneDecision ? (
                        <>
                          <p className="font-medium text-gray-900 capitalize">{decision}</p>
                          {hallazgo.fundamentacionTecnica && (
                            <p className="text-gray-600 whitespace-pre-wrap mt-1 line-clamp-4">{hallazgo.fundamentacionTecnica}</p>
                          )}
                        </>
                      ) : (
                        <p className="text-gray-500">{estadoHallazgo === 'aceptado' ? 'Hallazgo en firme por aceptación del área auditada' : 'Sin decisión registrada'}</p>
                      )}
                    </div>
                  </div>
                </div>
                );
              })}
          </div>
        </div>
      </CardSIGL>

      {/* Plazos Plan de Mejoramiento */}
      <CardSIGL>
        <div className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Plazos para Plan de Mejoramiento</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Días para presentar Plan de Mejoramiento *
              </label>
              <InputSIGL
                type="number"
                value={informe.plazosPlanMejora}
                onChange={(e) => setInforme(prev => ({ ...prev, plazosPlanMejora: e.target.value }))}
                min="15"
                max="90"
                placeholder="Ej. 30"
                disabled={informe.generado}
              />
              <p className="text-xs text-gray-500 mt-1">
                Plazo normativo: 30 días calendario desde la notificación del informe final (entre {PLAZO_PLAN_MINIMO} y {PLAZO_PLAN_MAXIMO}). Si el valor no es válido se usan 30.
              </p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex items-center gap-3">
              <Calendar className="w-8 h-8 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-blue-900">Fecha límite estimada para el plan</p>
                <p className="text-lg font-bold text-blue-700">
                  {calcularFechaLimiteEstimada()}
                </p>
              </div>
            </div>
          </div>
        </div>
      </CardSIGL>

      {/* Informe final en el formato EM-FO-003, como el preliminar: se genera en Word, el auditor
          lo termina fuera del sistema y solo al subir el definitivo se notifica al área auditada */}
      {!informe.generado ? (
        <CardSIGL>
          <div className="p-6" data-testid="pasos-informe-final">
            <h3 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-blue-700" />
              Informe final — formato EM-FO-003 v03
            </h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">1</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Generar el informe</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Llena el formato con lo registrado en la auditoría y el resultado de la controversia: la respuesta del área auditada y la decisión del auditor en cada hallazgo, y si se ratifica o se levanta. No notifica a nadie; puede volver a generarlo las veces que necesite.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" onClick={onGenerarWord} disabled={hayBloqueo || loading || generandoWord || notificando} className="font-medium bg-[#003DA5] hover:bg-[#002D7A] text-white" data-testid="btn-generar-informe-final-word">
                      <FileText className="w-4 h-4 mr-2" />
                      {generandoWord ? 'Generando...' : hayBorradorWord ? 'Volver a generar' : 'Generar informe'}
                    </Button>
                    {hayBorradorWord && (
                      <>
                        <Button variant="outline" size="sm" onClick={onVerWord} className="font-medium">
                          <Eye className="w-4 h-4 mr-2" />
                          Vista previa
                        </Button>
                        <Button variant="outline" size="sm" onClick={onDescargarWord} className="font-medium" data-testid="btn-descargar-informe-final-word">
                          <Download className="w-4 h-4 mr-2" />
                          Descargar Word (.docx)
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">2</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Completarlo en Word</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Diligencie lo resaltado en amarillo (objetivo y riesgo del proceso, lo evidenciado, la evaluación del control interno y la fecha de la carta de representación), revise la respuesta y la decisión de cada hallazgo y ajuste lo que haga falta.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">3</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Subir el informe final y notificar</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Suba el informe terminado en Word (.docx) o PDF. Al confirmarlo queda en los documentos de la auditoría, se notifica al área auditada con el archivo adjunto y empiezan a correr los {plazoPlanValido(informe.plazosPlanMejora)} días calendario para presentar el plan de mejoramiento.
                  </p>
                  <input
                    ref={inputInformeRef}
                    type="file"
                    accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    data-testid="input-informe-final-definitivo"
                    onChange={(e) => {
                      onElegirInformeFinal(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" onClick={() => inputInformeRef.current?.click()} disabled={hayBloqueo || loading || notificando} className="font-medium bg-green-600 hover:bg-green-700 text-white" data-testid="btn-subir-informe-final">
                      <Upload className="w-4 h-4 mr-2" />
                      {notificando ? 'Notificando...' : 'Subir informe final y notificar al área'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardSIGL>
      ) : informeNotificado ? (
        <div className="flex flex-wrap gap-3 justify-end">
          <Button variant="outline" size="sm" onClick={onDescargarInformeNotificado} className="font-medium" title={informeNotificado.nombre}>
            <Download className="w-4 h-4 mr-2" />
            Descargar informe notificado
          </Button>
        </div>
      ) : (
        // Auditorías que cerraron el informe final antes del formato en Word: se conserva su PDF
        <div className="flex flex-wrap gap-3 justify-end">
          <Button variant="outline" size="sm" onClick={onPreview} className="font-medium">
            <Eye className="w-4 h-4 mr-2" />
            Vista Previa
          </Button>
          <Button variant="outline" size="sm" className="font-medium" onClick={onDescargarPDF}>
            <Download className="w-4 h-4 mr-2" />
            Descargar Informe Final
          </Button>
        </div>
      )}
    </div>
  );
};

// ====================================
// SECCIÓN 4: PLAN DE MEJORAMIENTO
// ====================================

const SeccionPlanMejoramiento: React.FC<{
  auditoria: Auditoria;
  planCreado: boolean;
  planEstado: string | null;
  planEstadisticas: { totalAcciones: number; accionesCompletadas: number; porcentajeAvance: number } | null;
  planAprobado: boolean;
  onCrearPlanMejoramiento: () => void;
  hallazgosCount: number;
  /** La auditoría no tiene hallazgos vigentes: no se requiere plan (EFDS-2503) */
  sinHallazgos?: boolean;
  onIrAPlan: () => void;
}> = ({ planCreado, planEstado, planEstadisticas, planAprobado, onCrearPlanMejoramiento, hallazgosCount, sinHallazgos = false, onIrAPlan }) => {

  // Badge de estado del plan
  const estadoBadge: Record<string, { label: string; bg: string; text: string; icon: string }> = {
    borrador:     { label: 'Borrador',      bg: 'bg-gray-100',   text: 'text-gray-700',  icon: '📝' },
    revision:     { label: 'En Revisión',   bg: 'bg-amber-100',  text: 'text-amber-800', icon: '🔍' },
    aprobado:     { label: 'Aprobado',      bg: 'bg-green-100',  text: 'text-green-800', icon: '✅' },
    en_ejecucion: { label: 'En Ejecución',  bg: 'bg-blue-100',   text: 'text-blue-800',  icon: '⚙️' },
    completado:   { label: 'Completado',    bg: 'bg-green-200',  text: 'text-green-900', icon: '🏁' },
    rechazado:    { label: 'Rechazado',     bg: 'bg-red-100',    text: 'text-red-800',   icon: '❌' },
    vencido:      { label: 'Vencido',       bg: 'bg-red-100',    text: 'text-red-800',   icon: '⏰' },
  };
  const badge = planEstado ? (estadoBadge[planEstado] ?? estadoBadge.borrador) : null;

  // Mensaje de bloqueo según estado
  const mensajeBloqueo: Partial<Record<string, string>> = {
    borrador:  'El plan aún está en Borrador. El Auditado debe enviarlo a revisión antes de que pueda avanzar a Seguimiento.',
    revision:  'El plan está En Revisión. Espere a que el Jefe OCI lo apruebe para poder avanzar a Seguimiento.',
    rechazado: 'El plan fue Rechazado. El Auditado debe corregirlo y reenviarlo a revisión.',
    vencido:   'El plan ha Vencido. Regularice la situación antes de avanzar.',
  };

  return (
    <div className="space-y-6">
      {planCreado ? (
        <div className={`p-6 rounded-lg border-2 ${
          planAprobado ? 'bg-green-50 border-green-300' : 'bg-amber-50 border-amber-300'
        }`}>
          <div className="flex items-start gap-4">
            {/* Porcentaje */}
            <div className="relative w-20 h-20 flex-shrink-0 flex items-center justify-center rounded-full bg-white border-2 border-gray-200">
              <span className={`text-xl font-bold ${
                planAprobado ? 'text-green-600' : 'text-amber-600'
              }`}>
                {planEstadisticas?.porcentajeAvance ?? 0}%
              </span>
            </div>

            <div className="flex-1">
              <div className="flex items-center gap-3 mb-1">
                <p className={`font-bold text-lg ${
                  planAprobado ? 'text-green-900' : 'text-amber-900'
                }`}>
                  Plan de Mejoramiento creado
                </p>
                {/* Badge de estado del plan */}
                {badge && (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${badge.bg} ${badge.text}`}>
                    {badge.icon} {badge.label}
                  </span>
                )}
              </div>

              <p className="text-sm text-gray-700 mt-1">
                {planEstadisticas
                  ? `${planEstadisticas.accionesCompletadas}/${planEstadisticas.totalAcciones} acciones completadas. `
                  : ''}
              </p>

              {/* Mensaje de estado */}
              {planAprobado ? (
                <p className="text-sm text-green-700 mt-1 font-medium">
                  ✅ El plan fue aprobado. Puede finalizar la comunicación y pasar a Seguimiento.
                </p>
              ) : planEstado && mensajeBloqueo[planEstado] ? (
                <div className="mt-2 flex items-start gap-2 bg-amber-100 border border-amber-300 rounded-md p-3">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-800">
                    <strong>Bloqueado:</strong> {mensajeBloqueo[planEstado]}
                  </p>
                </div>
              ) : null}

              <Button variant="outline" size="sm" onClick={onIrAPlan} className="mt-3">
                <ChevronRight className="w-4 h-4 mr-2" />
                Ir a ver plan
              </Button>
            </div>
          </div>
        </div>
      ) : sinHallazgos ? (
        <CardSIGL>
          <div className="p-6" data-testid="plan-mejoramiento-no-requerido">
            <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-600" />
              No se requiere Plan de Mejoramiento
            </h3>
            <p className="text-gray-600">
              La auditoría no tiene hallazgos, así que no hay acciones correctivas que formular. Con el Informe Final generado puede finalizar la comunicación y pasar a Seguimiento.
            </p>
          </div>
        </CardSIGL>
      ) : (
        <CardSIGL>
          <div className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <Target className="w-5 h-5 text-amber-600" />
              Crear Plan de Mejoramiento
            </h3>
            <p className="text-gray-600 mb-4">
              Con los hallazgos de esta auditoría debe crear un Plan de Mejoramiento. Las <strong>acciones correctivas</strong> para cada hallazgo se formularán en el módulo de Planes.
            </p>
            {/* {hallazgosCount > 0 ? (
              <Button
                onClick={onCrearPlanMejoramiento}
                className="bg-amber-600 hover:bg-amber-700 text-white font-medium"
              >
                <Target className="w-4 h-4 mr-2" />
                Crear Plan de Mejoramiento ({hallazgosCount} hallazgos)
              </Button>
            ) : (
              <p className="text-amber-700 text-sm">
                No hay hallazgos vinculados a esta auditoría. Gestione los hallazgos en la sección anterior.
              </p>
            )} */}
          </div>
        </CardSIGL>
      )}
    </div>
  );
};

// ====================================
// SECCIÓN 5: INFORME EJECUTIVO (AHORA EN SEGUIMIENTO)
// ====================================

const SeccionInformeEjecutivo: React.FC<{
  auditoria: Auditoria;
  hallazgos?: Hallazgo[];
  informe: InformeFinal;
  setInforme: React.Dispatch<React.SetStateAction<InformeFinal>>;
  /** Vista previa y PDF de las auditorías que aprobaron el ejecutivo antes del formato en Word */
  onPreview: () => void;
  onGenerarWord: () => void;
  generandoWord: boolean;
  hayBorradorWord: boolean;
  onVerWord: () => void;
  onDescargarWord: () => void;
  onElegirInforme: (archivo: File | undefined) => void;
  aprobando: boolean;
  /** Tiene el permiso de aprobar auditorías (Jefe OCI) */
  puedeAprobar: boolean;
  informeAprobado: { id: string; nombre?: string } | null;
  onDescargarInformeAprobado: () => void;
}> = ({
  auditoria,
  hallazgos = [],
  informe,
  setInforme,
  onPreview,
  onGenerarWord,
  generandoWord,
  hayBorradorWord,
  onVerWord,
  onDescargarWord,
  onElegirInforme,
  aprobando,
  puedeAprobar,
  informeAprobado,
  onDescargarInformeAprobado,
}) => {
  const inputInformeRef = useRef<HTMLInputElement>(null);
  const sinObservaciones = !informe.observacionesFinales?.trim();
  const calcularFechaLimiteEstimada = () => {
    const dias = plazoPlanValido(informe.plazosPlanMejora);
    const fechaLimite = new Date();
    fechaLimite.setDate(fechaLimite.getDate() + dias);
    return fechaLimite.toLocaleDateString('es-CO');
  };

  return (
    <div className="space-y-6">
      {/* Banner: Informe Ejecutivo ya terminado */}
      {informe.generado && (
        <div className="p-4 bg-green-50 border-2 border-green-300 rounded-lg flex items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-green-600 flex-shrink-0" />
          <div>
            <p className="font-bold text-green-900 text-lg">Informe Ejecutivo ya terminado</p>
            <p className="text-sm text-green-700">Aprobado por el Jefe de la Oficina de Control Interno y notificado con el archivo adjunto.</p>
          </div>
        </div>
      )}

      {/* Plazos Plan de Mejoramiento */}
      <CardSIGL>
        <div className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Plazos para Plan de Mejoramiento</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Días para presentar Plan de Mejoramiento
              </label>
              <InputSIGL
                type="number"
                value={informe.plazosPlanMejora}
                onChange={(e) => setInforme(prev => ({ ...prev, plazosPlanMejora: e.target.value }))}
                min={String(PLAZO_PLAN_MINIMO)}
                max={String(PLAZO_PLAN_MAXIMO)}
                disabled={informe.generado}
              />
              <p className="text-xs text-gray-500 mt-1">Recomendado: 30 días calendario (entre {PLAZO_PLAN_MINIMO} y {PLAZO_PLAN_MAXIMO}).</p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex items-center gap-3">
              <Calendar className="w-8 h-8 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-blue-900">Fecha límite estimada</p>
                <p className="text-lg font-bold text-blue-700">
                  {calcularFechaLimiteEstimada()}
                </p>
              </div>
            </div>
          </div>
        </div>
      </CardSIGL>

      {/* Observaciones Finales */}
      <CardSIGL>
        <div className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Observaciones Finales / Conclusiones</h3>
          <TextareaSIGL
            value={informe.observacionesFinales}
            onChange={(val) => setInforme(prev => ({ ...prev, observacionesFinales: val }))}
            placeholder="Ingrese las observaciones finales que se incluirán en el informe ejecutivo (sin nombres de personas)..."
            rows={6}
            disabled={informe.generado}
          />
          {!informe.generado && (
            <p className="text-xs text-gray-500 mt-2">
              Este texto va en la sección de conclusiones del informe ejecutivo.
            </p>
          )}

          {informe.generado && (
            <div className="mt-4 bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
              <div>
                <p className="font-medium text-green-900">Informe Ejecutivo aprobado</p>
                {informe.fecha && <p className="text-sm text-green-700">Fecha: {new Date(informe.fecha).toLocaleDateString('es-CO')}</p>}
              </div>
            </div>
          )}
        </div>
      </CardSIGL>

      {/* Informe ejecutivo en el formato EM-FO-003, como el preliminar y el final (EFDS-2521) */}
      {!informe.generado ? (
        <CardSIGL>
          <div className="p-6" data-testid="pasos-informe-ejecutivo">
            <h3 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-blue-700" />
              Informe ejecutivo — formato EM-FO-003 v03
            </h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">1</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Generar el informe ejecutivo</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Llena el mismo formato del Informe Preliminar y el Informe Final con lo registrado en la auditoría: los hallazgos definitivos, la decisión del auditor, el plazo del plan de mejoramiento y las observaciones finales. Los responsables aparecen solo por su cargo o dependencia. No aprueba ni notifica; puede volver a generarlo las veces que necesite.
                  </p>
                  {sinObservaciones && (
                    <p className="text-xs text-amber-700 mt-2">Escriba primero las Observaciones Finales / Conclusiones.</p>
                  )}
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" onClick={onGenerarWord} disabled={sinObservaciones || generandoWord || aprobando} className="font-medium bg-[#003DA5] hover:bg-[#002D7A] text-white" data-testid="btn-generar-informe-ejecutivo-word">
                      <FileText className="w-4 h-4 mr-2" />
                      {generandoWord ? 'Generando...' : hayBorradorWord ? 'Volver a generar' : 'Generar informe ejecutivo'}
                    </Button>
                    {hayBorradorWord && (
                      <>
                        <Button variant="outline" size="sm" onClick={onVerWord} className="font-medium">
                          <Eye className="w-4 h-4 mr-2" />
                          Vista previa
                        </Button>
                        <Button variant="outline" size="sm" onClick={onDescargarWord} className="font-medium" data-testid="btn-descargar-informe-ejecutivo-word">
                          <Download className="w-4 h-4 mr-2" />
                          Descargar Word (.docx)
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">2</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Completarlo en Word</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Diligencie lo resaltado en amarillo y ajuste lo que haga falta.
                  </p>
                  <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mt-2" data-testid="aviso-sin-nombres">
                    No escriba nombres de personas. Identifique a responsables, auditores, líderes de proceso y aprobadores solo por su cargo o dependencia (por ejemplo, «Jefe de la Oficina de Control Interno» o «Líder del proceso auditado»).
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border border-gray-200 rounded-lg p-4">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-sm font-semibold text-gray-700 flex-shrink-0">3</div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-gray-900">Subir el informe ejecutivo, aprobar como Jefe OCI y notificar</h4>
                  <p className="text-sm text-gray-600 mt-1">
                    Suba el informe terminado en Word (.docx) o PDF. Al confirmarlo queda registrada la aprobación del Jefe OCI, el informe queda en los documentos de la auditoría y se notifica con el archivo adjunto a los destinatarios configurados.
                  </p>
                  {!puedeAprobar && (
                    <p className="text-xs text-gray-500 mt-2">Solo quien tiene el permiso de aprobar auditorías (Jefe OCI) puede subir y aprobar el informe ejecutivo.</p>
                  )}
                  <input
                    ref={inputInformeRef}
                    type="file"
                    accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    data-testid="input-informe-ejecutivo-definitivo"
                    onChange={(e) => {
                      onElegirInforme(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" onClick={() => inputInformeRef.current?.click()} disabled={!puedeAprobar || aprobando} className="font-medium bg-green-600 hover:bg-green-700 text-white" data-testid="btn-subir-informe-ejecutivo">
                      <Upload className="w-4 h-4 mr-2" />
                      {aprobando ? 'Aprobando...' : 'Subir informe ejecutivo y aprobar como Jefe OCI'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardSIGL>
      ) : informeAprobado ? (
        <div className="flex flex-wrap gap-3 justify-end">
          <Button variant="outline" size="sm" onClick={onDescargarInformeAprobado} className="font-medium" title={informeAprobado.nombre}>
            <Download className="w-4 h-4 mr-2" />
            Descargar informe ejecutivo aprobado
          </Button>
        </div>
      ) : (
        // Auditorías que aprobaron el ejecutivo antes del formato en Word: se conserva su PDF
        <div className="flex flex-wrap gap-3 justify-end">
          <Button variant="outline" size="sm" onClick={onPreview} className="font-medium">
            <Eye className="w-4 h-4 mr-2" />
            Vista Previa
          </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!informe.generado}
          className="font-medium text-blue-600 border-blue-200 hover:bg-blue-50"
          title="Informe Ejecutivo de Auditoría Interna (EM-FO-011)"
          onClick={async () => {
            if (!informe.generado) return;
            const { exportarPDFInformeAuditoria } = await import('./services/exportarPDFInformeAuditoria');
            const hallazgosParaPDF = (hallazgos || []).map((h) => ({
              codigo: h.codigo,
              titulo: h.titulo,
              gravedad: h.gravedad,
              descripcion: h.descripcion || '',
              criterioIncumplido: h.criterioIncumplido,
              causas: h.causas,
              efectos: h.efectos,
              recomendaciones: h.recomendaciones,
              estadoFinal: h.estado,
              decisionAuditor: h.decisionAuditor,
              fundamentacionTecnica: (h as any).fundamentacionTecnica,
              respuestaAuditado: h.observacionesControversia || h.argumentosControversia,
              soporteAuditado: nombreSoporteLegible(h.documentoControversiaNombre),
              fechaDecision: h.fechaDecision,
            }));
            const { generarContenidoInformeIA, aplicarContenidoIA } = await import('./services/generarContenidoInformeIA');
            
            const auditoriaBase = mapearAuditoriaParaPDF(auditoria, informe);
            let auditoriaEjecutivo = { ...auditoriaBase };

            toast.loading('Generando contenido del informe...', { id: 'pdf-gen-exec' });
            try {
              const contenidoIA = await generarContenidoInformeIA(
                auditoriaBase,
                hallazgosParaPDF,
                (msg) => toast.loading(msg, { id: 'pdf-gen-exec' })
              );
              auditoriaEjecutivo = aplicarContenidoIA(auditoriaBase, contenidoIA);
              
              // Usar conclusiones generadas si no hay observaciones propias
              let informeMapeado = { ...informe };
              if (!informe.observacionesFinales && ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones)) {
                informeMapeado = { ...informeMapeado, observacionesFinales: ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones) };
              }

              toast.success('Contenido generado. Descargando PDF...', { id: 'pdf-gen-exec' });
              await exportarPDFInformeAuditoria('ejecutivo', auditoriaEjecutivo, informeMapeado, hallazgosParaPDF);
            } catch (err) {
              console.error('Error IA Ejecutivo:', err);
              await exportarPDFInformeAuditoria('ejecutivo', auditoriaBase, informe, hallazgosParaPDF);
            } finally {
              toast.dismiss('pdf-gen-exec');
            }
          }}
        >
          <FileText className="w-4 h-4 mr-2" />
          Descargar Informe Ejecutivo OCI
        </Button>
        </div>
      )}
    </div>
  );
};

// ====================================
// SECCIÓN 6: VERIFICACIÓN DE CUMPLIMIENTO DEL PLAN DE MEJORAMIENTO (Cierre)
// ====================================

const SeccionVerificacionCumplimiento: React.FC<{
  auditoriaId: string;
  planes: any[];
  loading: boolean;
  onRefrescar: () => void;
  useAPI: boolean;
  embedded?: boolean;
  readOnly?: boolean;
}> = ({ auditoriaId, planes, loading, onRefrescar, useAPI, embedded, readOnly = false }) => {
  const [registrandoId, setRegistrandoId] = useState<string | null>(null);
  const [evidencia, setEvidencia] = useState<Record<string, string>>({});
  const [observacion, setObservacion] = useState<Record<string, string>>({});
  const [estadoSeleccionado, setEstadoSeleccionado] = useState<Record<string, 'cumplida' | 'parcial' | 'incumplida'>>({});

  const todasLasAcciones = useMemo(() => {
    const out: { planId: string; planCodigo: string; accion: any }[] = [];
    for (const plan of planes) {
      for (const accion of plan.acciones || []) {
        out.push({ planId: plan.id, planCodigo: plan.codigo || plan.id, accion });
      }
    }
    return out;
  }, [planes]);

  const conteo = useMemo(() => {
    let sinVerificar = 0;
    let cumplida = 0;
    let parcial = 0;
    let incumplida = 0;
    for (const { accion } of todasLasAcciones) {
      const e = (accion.estadoVerificacionOci || '').toLowerCase();
      if (!e || e === 'sin_verificar') sinVerificar++;
      else if (e === 'cumplida') cumplida++;
      else if (e === 'parcial') parcial++;
      else if (e === 'incumplida') incumplida++;
    }
    return { sinVerificar, cumplida, parcial, incumplida };
  }, [todasLasAcciones]);

  const handleRegistrar = async (planId: string, accionId: string) => {
    const estado = estadoSeleccionado[accionId];
    const ev = evidencia[accionId]?.trim();
    if (!estado || !ev) {
      toast.error('Seleccione el resultado de verificación y describa la evidencia verificada.');
      return;
    }
    setRegistrandoId(accionId);
    try {
      await controlInternoService.registrarVerificacionOci(planId, accionId, {
        estadoVerificacionOci: estado,
        evidenciaVerificada: ev,
        observacionOci: observacion[accionId]?.trim() || undefined,
      });
      toast.success('Verificación registrada. No podrá modificarse.');
      setEvidencia(prev => ({ ...prev, [accionId]: '' }));
      setObservacion(prev => ({ ...prev, [accionId]: '' }));
      setEstadoSeleccionado(prev => ({ ...prev, [accionId]: undefined! }));
      onRefrescar();
    } catch (err: any) {
      toast.error(err?.message || 'Error al registrar verificación');
    } finally {
      setRegistrandoId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-500">
        Cargando planes y acciones…
      </div>
    );
  }

  if (todasLasAcciones.length === 0) {
    return (
      <div className={`p-6 rounded-lg border-2 border-amber-200 bg-amber-50 ${embedded ? 'text-sm' : ''}`}>
        <p className="font-medium text-amber-900">No hay planes de mejoramiento vinculados a esta auditoría.</p>
        <p className="text-amber-700 mt-1">Cree el plan en la sección Plan de Mejoramiento y formule las acciones correctivas.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className={`flex flex-wrap items-center gap-4 p-4 rounded-lg border-2 border-blue-200 bg-blue-50 ${embedded ? 'text-sm' : ''}`}>
        <span className="font-semibold text-blue-900">Cumplimiento:</span>
        <span>Sin verificar: <strong>{conteo.sinVerificar}</strong></span>
        <span>Cumplida: <strong className="text-green-700">{conteo.cumplida}</strong></span>
        <span>Parcial: <strong className="text-amber-700">{conteo.parcial}</strong></span>
        <span>Incumplida: <strong className="text-red-700">{conteo.incumplida}</strong></span>
        <Button variant="outline" size="sm" onClick={onRefrescar} className="ml-auto">Actualizar</Button>
      </div>

      <div className="space-y-4">
        {todasLasAcciones.map(({ planId, planCodigo, accion }) => {
          const id = accion.id;
          const yaVerificada = accion.estadoVerificacionOci && !['', 'sin_verificar'].includes(String(accion.estadoVerificacionOci));
          const fechaFin = accion.fechaFin ? (typeof accion.fechaFin === 'string' ? accion.fechaFin.split('T')[0] : accion.fechaFin) : '—';
          return (
            <CardSIGL key={id}>
              <div className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                  <div>
                    <p className="font-medium text-gray-900">{accion.descripcion?.substring(0, 120)}{(accion.descripcion?.length || 0) > 120 ? '…' : ''}</p>
                    <p className="text-sm text-gray-500">Responsable: {accion.responsable} · Fecha límite: {fechaFin} · Plan: {planCodigo}</p>
                  </div>
                  {yaVerificada && (
                    <BadgeSIGL className={accion.estadoVerificacionOci === 'cumplida' ? 'bg-green-100 text-green-800' : accion.estadoVerificacionOci === 'parcial' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}>
                      Verificada: {String(accion.estadoVerificacionOci)}
                    </BadgeSIGL>
                  )}
                </div>
                {!yaVerificada && useAPI && (
                  <>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {(['cumplida', 'parcial', 'incumplida'] as const).map(est => (
                        <Button
                          key={est}
                          size="sm"
                          variant={estadoSeleccionado[id] === est ? 'default' : 'outline'}
                          className={estadoSeleccionado[id] === est ? (est === 'cumplida' ? 'bg-green-600' : est === 'parcial' ? 'bg-amber-600' : 'bg-red-600') : ''}
                          onClick={() => setEstadoSeleccionado(prev => ({ ...prev, [id]: est }))}
                        >
                          {est === 'cumplida' ? 'Cumplida' : est === 'parcial' ? 'Parcial' : 'Incumplida'}
                        </Button>
                      ))}
                    </div>
                    <TextareaSIGL
                      placeholder="Evidencia verificada (obligatorio) *"
                      value={evidencia[id] || ''}
                      onChange={(value) => setEvidencia(prev => ({ ...prev, [id]: value }))}
                      rows={2}
                      className="mb-2"
                    />
                    <InputSIGL
                      placeholder="Observación OCI (opcional)"
                      value={observacion[id] || ''}
                      onChange={(e) => setObservacion(prev => ({ ...prev, [id]: e.target.value }))}
                      className="mb-2"
                    />
                    <Button
                      size="sm"
                      disabled={!estadoSeleccionado[id] || !evidencia[id]?.trim() || registrandoId === id}
                      className="bg-green-600 hover:bg-green-700 text-white"
                      onClick={() => handleRegistrar(planId, id)}
                    >
                      {registrandoId === id ? 'Guardando…' : 'Registrar verificación'}
                    </Button>
                  </>
                )}
              </div>
            </CardSIGL>
          );
        })}
      </div>
    </div>
  );
};

// ====================================
// SECCIÓN 7: INFORME DE CIERRE DE AUDITORÍA
// ====================================

const SeccionInformeCierre: React.FC<{
  auditoriaId: string;
  auditoriaCodigo?: string;
  auditoriaNombre?: string;
  resumen: any;
  leccionesAprendidas: string;
  recomendacionesFuturas: string;
  informeCierreAprobado: boolean;
  loading: boolean;
  tieneDocumentoCierre: boolean;
  onLeccionesChange: (v: string) => void;
  onRecomendacionesChange: (v: string) => void;
  onGuardarBorrador: () => Promise<void>;
  onAprobar: () => Promise<void>;
  onDescargarPDF?: () => Promise<void>;
  puedeAprobar: boolean;
  useAPI: boolean;
  embedded?: boolean;
  readOnly?: boolean;
  onSubirDocumento?: (file: File, metadata: { nombre: string; tipoDocumento: string; etapa: string }) => Promise<boolean>;
  onRecargarDocumentos?: () => Promise<void>;
  totalHallazgos?: number;
  onFinalizarConDocumento?: (archivo: File, comentarios: string) => Promise<void>;
}> = ({
  auditoriaId,
  auditoriaCodigo,
  auditoriaNombre,
  resumen,
  leccionesAprendidas,
  recomendacionesFuturas,
  informeCierreAprobado,
  loading,
  tieneDocumentoCierre,
  onLeccionesChange,
  onRecomendacionesChange,
  onGuardarBorrador,
  onAprobar,
  onDescargarPDF,
  puedeAprobar,
  useAPI,
  embedded,
  readOnly = false,
  onSubirDocumento,
  onRecargarDocumentos,
  totalHallazgos = 0,
  onFinalizarConDocumento,
}) => {
  const [guardando, setGuardando] = useState(false);
  const [aprobando, setAprobando] = useState(false);
  const [showModalFinalizar, setShowModalFinalizar] = useState(false);
  const sinHallazgos = (totalHallazgos ?? 0) === 0;

  const handleGuardar = async () => {
    setGuardando(true);
    try {
      await onGuardarBorrador();
    } finally {
      setGuardando(false);
    }
  };

  const handleAprobar = async () => {
    // Si falta el Documento de Cierre: abrir el modal oficial "Finalizar Auditoría"
    if (!tieneDocumentoCierre && onFinalizarConDocumento && !readOnly) {
      setShowModalFinalizar(true);
      return;
    }
    if (!tieneDocumentoCierre) {
      toast.error('Debe subir el Documento de Cierre en la pestaña Documentación antes de aprobar.');
      return;
    }
    if (!sinHallazgos && (!leccionesAprendidas.trim() || !recomendacionesFuturas.trim())) {
      toast.error('Lecciones aprendidas y Recomendaciones son obligatorios cuando hay hallazgos.');
      return;
    }
    setAprobando(true);
    try {
      await onAprobar();
    } finally {
      setAprobando(false);
    }
  };

  if (loading && !resumen) {
    return <div className="flex items-center justify-center py-12 text-gray-500">Cargando resumen…</div>;
  }

  return (
    <div className="space-y-6">
      {resumen && (
        <div className={`p-4 rounded-lg border-2 border-gray-200 bg-gray-50 ${embedded ? 'text-sm' : ''}`}>
          <h4 className="font-semibold text-gray-900 mb-2">Resumen ejecutivo</h4>
          <p><strong>Código:</strong> {resumen.codigo} · <strong>Nombre:</strong> {resumen.nombre}</p>
          <p><strong>Período:</strong> {resumen.fechaInicio} – {resumen.fechaFin} · <strong>Hallazgos:</strong> {resumen.totalHallazgos ?? 0}</p>
        </div>
      )}

      {informeCierreAprobado ? (
        <div className="space-y-3">
          <div className="p-6 rounded-lg border-2 border-green-300 bg-green-50">
            <CheckCircle2 className="w-10 h-10 text-green-600 mb-2" />
            <p className="font-bold text-green-900">Informe de cierre aprobado. Auditoría cerrada.</p>
            <p className="text-sm text-green-700 mt-1">El expediente queda cerrado e inmutable.</p>
          </div>
          {onDescargarPDF && resumen && (
            <Button size="sm" variant="outline" className="border-green-600 text-green-700 hover:bg-green-50" onClick={onDescargarPDF}>
              <Download className="w-4 h-4 mr-1" />
              Descargar Informe de Cierre (PDF)
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Estado Documento de Cierre: una línea; la subida se pide al aprobar si falta */}
          <div className="text-sm flex items-center gap-2">
            {tieneDocumentoCierre ? (
              <span className="font-medium text-green-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Documento de Cierre subido
              </span>
            ) : (
              <span className="text-amber-700">Documento de Cierre: pendiente (se solicitará al aprobar)</span>
            )}
          </div>
          <div>
            <label className="block font-medium text-gray-700 mb-1">
              Lecciones aprendidas {sinHallazgos ? '(opcional)' : '(obligatorio)'}
            </label>
            <TextareaSIGL
              placeholder="Describa las lecciones aprendidas de esta auditoría..."
              value={leccionesAprendidas}
              onChange={(val) => onLeccionesChange(val)}
              rows={4}
              disabled={readOnly}
            />
          </div>
          <div>
            <label className="block font-medium text-gray-700 mb-1">
              Recomendaciones para futuras auditorías {sinHallazgos ? '(opcional)' : '(obligatorio)'}
            </label>
            <TextareaSIGL
              placeholder="Recomendaciones para mejorar futuras auditorías..."
              value={recomendacionesFuturas}
              onChange={(val) => onRecomendacionesChange(val)}
              rows={4}
              disabled={readOnly}
            />
          </div>
          {!readOnly && (
          <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm">
            Al aprobar el informe de cierre, la auditoría pasará a estado Finalizada y el expediente quedará inmutable.
          </div>
          )}
          <div className="flex flex-wrap gap-2">
            {onDescargarPDF && resumen && (
              <Button size="sm" variant="outline" className="border-green-600 text-green-700 hover:bg-green-50" onClick={onDescargarPDF}>
                <Download className="w-4 h-4 mr-1" />
                Descargar Informe de Cierre (PDF)
              </Button>
            )}
            {useAPI && !readOnly && (
              <>
                <Button size="sm" variant="outline" disabled={guardando} onClick={handleGuardar}>
                  {guardando ? 'Guardando…' : 'Guardar borrador'}
                </Button>
                <Button
                  size="sm"
                  className="bg-green-600 hover:bg-green-700 text-white"
                  disabled={!puedeAprobar || aprobando}
                  onClick={handleAprobar}
                >
                  {aprobando ? 'Aprobando…' : 'Aprobar Informe de Cierre — Jefe OCI'}
                </Button>
              </>
            )}
          </div>

          {/* Modal oficial "Finalizar Auditoría" - mismo que Kanban */}
          {onFinalizarConDocumento && (
            <ModalFinalizarAuditoria
              isOpen={showModalFinalizar}
              onClose={() => setShowModalFinalizar(false)}
              auditoriaId={auditoriaId}
              auditoriaTitulo={auditoriaCodigo || auditoriaNombre || 'Auditoría'}
              onFinalizar={onFinalizarConDocumento}
            />
          )}
        </>
      )}
    </div>
  );
};

// ====================================
// MODAL: DECISIÓN DEL AUDITOR
// ====================================

const ModalDecisionAuditor: React.FC<{
  hallazgo?: Hallazgo | null;
  onClose: () => void;
  onConfirmar: (hallazgoId: string, tipo: 'ratificado' | 'modificado' | 'retirado' | 'devolver', fundamentacion: string) => void;
}> = ({ hallazgo, onClose, onConfirmar }) => {
  const [tipo, setTipo] = useState<'ratificado' | 'modificado' | 'retirado' | 'devolver'>('ratificado');
  const [fundamentacion, setFundamentacion] = useState('');

  const handleConfirmar = () => {
    if (!hallazgo) return;
    onConfirmar(hallazgo.id, tipo, fundamentacion);
  };

  if (!hallazgo) return null;

  const labelFundamentacion = tipo === 'devolver' ? 'Observaciones de la devolución *' : 'Fundamentación técnica *';
  const placeholderFundamentacion = tipo === 'devolver' ? 'Describe las observaciones o requerimientos para el área auditada...' : 'Describe la fundamentación de la decisión...';

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[9999]" style={{ zIndex: 9999 }} onClick={onClose}>
      <div 
        style={{ maxWidth: '560px', width: '95vw', borderRadius: '1rem', padding: 0, overflow: 'hidden' }} 
        className="bg-white shadow-2xl border border-slate-200 flex flex-col gap-0 animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-slate-50 border-b border-slate-100 px-6 py-5 flex flex-col items-start gap-1">
          <div className="text-xl font-bold text-slate-800 flex items-center gap-3 w-full">
            <span className="p-2 bg-indigo-100 text-indigo-700 rounded-lg shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </span>
            Decisión sobre Controversia
          </div>
          <p className="text-slate-500 text-sm ml-[44px]">Registra la resolución final o devuelve para ajustes.</p>
        </div>

        <div className="p-6 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Hallazgo en revisión</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium border border-slate-200">{hallazgo.codigo || 'S/N'}</span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed font-medium bg-slate-50 p-3 rounded-lg border border-slate-100 line-clamp-3">
              {hallazgo.titulo || hallazgo.descripcion}
            </p>
          </div>

          <div className="flex items-start gap-3 bg-amber-50/80 border border-amber-200/60 rounded-xl p-4">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-800 leading-relaxed">
              <strong>Atención:</strong> La decisión tomada será notificada al área auditada y <strong>no podrá modificarse</strong> una vez confirmada.
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Resolución de la controversia <span className="text-red-500">*</span></label>
              <div className="relative">
                <select 
                  value={tipo} 
                  onChange={(e) => setTipo(e.target.value as any)} 
                  className="w-full pl-4 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 shadow-sm transition-all focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 appearance-none outline-none cursor-pointer font-medium"
                >
                  <option value="ratificado">Rechazar controversia (Ratificar hallazgo)</option>
                  <option value="retirado">Aceptar controversia (Retirar hallazgo)</option>
                  <option value="modificado">Aceptar controversia (Modificar hallazgo)</option>
                  <option value="devolver">Devolver a área auditada con observaciones</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <ChevronRight className="w-4 h-4 rotate-90" />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">{labelFundamentacion}</label>
              <TextareaSIGL 
                value={fundamentacion} 
                onChange={(val) => setFundamentacion(val)} 
                rows={4} 
                placeholder={placeholderFundamentacion}
                className="w-full bg-white border-slate-200 rounded-xl shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 text-sm p-3 transition-all outline-none resize-none"
              />
            </div>
          </div>
        </div>

        <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex justify-end gap-3 items-center">
          <button 
            type="button" 
            className="text-slate-600 hover:text-slate-800 hover:bg-slate-200 rounded-lg font-medium px-4 py-2 text-sm transition-all" 
            onClick={onClose}
          >
            Cancelar
          </button>
          <button 
            type="button"
            className="rounded-lg shadow-sm font-semibold px-6 py-2 text-sm transition-all flex items-center gap-2 hover:opacity-90 active:scale-[0.98]" 
            style={{
              backgroundColor: !fundamentacion.trim() ? '#E2E8F0' : '#4F46E5',
              color: !fundamentacion.trim() ? '#64748B' : '#FFFFFF',
              cursor: !fundamentacion.trim() ? 'not-allowed' : 'pointer'
            }}
            onClick={handleConfirmar} 
            disabled={!fundamentacion.trim()}
          >
            <CheckCircle2 className="w-4 h-4" />
            Confirmar Resolución
          </button>
        </div>
      </div>
    </div>
  );
};

// ====================================
// MODAL: AGREGAR CONTROVERSIA (legacy)
// ====================================

const ModalAgregarControversia: React.FC<{
  hallazgos: Hallazgo[];
  onClose: () => void;
  onAgregar: (controversia: Omit<Controversia, 'id' | 'fechaPresentacion' | 'estado'>) => void;
}> = ({ hallazgos, onClose, onAgregar }) => {
  const [hallazgoId, setHallazgoId] = useState('');
  const [responsable, setResponsable] = useState('');
  const [argumentos, setArgumentos] = useState('');
  const [evidencias, setEvidencias] = useState<string[]>([]);
  const [nuevaEvidencia, setNuevaEvidencia] = useState('');

  const handleSubmit = () => {
    if (!hallazgoId || !responsable || !argumentos.trim()) {
      toast.error('Complete todos los campos obligatorios');
      return;
    }

    const hallazgo = hallazgos.find(h => h.id === hallazgoId);
    if (!hallazgo) return;

    onAgregar({
      hallazgoId,
      hallazgoTitulo: hallazgo.titulo,
      responsable,
      argumentos,
      evidencias
    });
  };

  return (
    <ModalSIGL
      isOpen={true}
      onClose={onClose}
      title="Registrar Nueva Controversia"
      size="large"
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Hallazgo Controvertido *
          </label>
          <select
            value={hallazgoId}
            onChange={(e) => setHallazgoId(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
          >
            <option value="">Seleccione un hallazgo...</option>
            {hallazgos.map(h => (
              <option key={h.id} value={h.id}>{h.titulo}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Responsable del Área *
          </label>
          <InputSIGL
            value={responsable}
            onChange={(e) => setResponsable(e.target.value)}
            placeholder="Nombre del responsable..."
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Argumentos de la Controversia *
          </label>
          <TextareaSIGL
            value={argumentos}
            onChange={(val) => setArgumentos(val)}
            placeholder="Describa los argumentos por los cuales el área no está de acuerdo con el hallazgo..."
            rows={5}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Evidencias de Soporte (Opcional)
          </label>
          <div className="flex gap-2 mb-2">
            <InputSIGL
              value={nuevaEvidencia}
              onChange={(e) => setNuevaEvidencia(e.target.value)}
              placeholder="Nombre del archivo de evidencia..."
              onKeyPress={(e) => {
                if (e.key === 'Enter' && nuevaEvidencia.trim()) {
                  setEvidencias(prev => [...prev, nuevaEvidencia.trim()]);
                  setNuevaEvidencia('');
                }
              }}
            />
            <ButtonSIGL
              variant="default"
              onClick={() => {
                if (nuevaEvidencia.trim()) {
                  setEvidencias(prev => [...prev, nuevaEvidencia.trim()]);
                  setNuevaEvidencia('');
                }
              }}
            >
              <Upload className="w-4 h-4" />
              Agregar
            </ButtonSIGL>
          </div>

          {evidencias.length > 0 && (
            <div className="space-y-1">
              {evidencias.map((evidencia, index) => (
                <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded border border-gray-200">
                  <span className="text-sm text-gray-700">{evidencia}</span>
                  <button
                    onClick={() => setEvidencias(prev => prev.filter((_, i) => i !== index))}
                    className="text-red-600 hover:text-red-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t">
          <ButtonSIGL variant="default" onClick={onClose}>
            Cancelar
          </ButtonSIGL>
          <ButtonSIGL variant="primary" onClick={handleSubmit}>
            <MessageSquare className="w-4 h-4" />
            Registrar Controversia
          </ButtonSIGL>
        </div>
      </div>
    </ModalSIGL>
  );
};

// ====================================
// MODAL: PREVIEW INFORME
// ====================================

const ModalPreviewInforme: React.FC<{
  tipo: string;
  auditoria: Auditoria;
  informe: any;
  onClose: () => void;
}> = ({ tipo, auditoria, informe, onClose }) => {
  const titulo = tipo === 'preliminar' ? 'Informe Preliminar' : tipo === 'final' ? 'Informe Final' : 'Informe Ejecutivo';
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const prepararDatosPDF = () => {
    const hallazgosParaPDF = (auditoria.hallazgos || []).map((h: Hallazgo) => ({
      codigo: h.codigo,
      titulo: h.titulo,
      gravedad: h.gravedad,
      descripcion: h.descripcion || '',
      criterioIncumplido: h.criterioIncumplido,
      causas: h.causas,
      efectos: h.efectos,
      recomendaciones: h.recomendaciones,
      estadoFinal: h.estado,
      decisionAuditor: h.decisionAuditor,
      fundamentacionTecnica: (h as any).fundamentacionTecnica,
      respuestaAuditado: h.observacionesControversia || h.argumentosControversia,
      soporteAuditado: nombreSoporteLegible(h.documentoControversiaNombre),
      fechaDecision: h.fechaDecision,
    }));

    const auditoriaBase = mapearAuditoriaParaPDF(auditoria, informe);

    // Los folios del anexo los cuenta el PDF con sus páginas reales (EFDS-2455)
    const informeParaPDF = informe;

    return { auditoriaBase, informeParaPDF, hallazgosParaPDF };
  };

  useEffect(() => {
    let active = true;
    const generatePreview = async () => {
      try {
        const { exportarPDFInformeAuditoria } = await import('./services/exportarPDFInformeAuditoria');
        let { auditoriaBase, informeParaPDF, hallazgosParaPDF } = prepararDatosPDF();

        // Enriquecer con IA si es preliminar (Alineado con SeccionInformePreliminar)
        if (tipo === 'preliminar') {
          try {
            const { generarContenidoInformeIA, aplicarContenidoIA } = await import('./services/generarContenidoInformeIA');
            const contenidoIA = await generarContenidoInformeIA(
              auditoriaBase,
              hallazgosParaPDF,
              () => {} // Silencio en preview para no molestar con toasts
            );
            auditoriaBase = aplicarContenidoIA(auditoriaBase, contenidoIA);
            if ((auditoriaBase as any).hallazgos && hallazgosParaPDF.length === 0) {
              hallazgosParaPDF = (auditoriaBase as any).hallazgos;
            }
            if (!informe.observaciones && ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones)) {
              informeParaPDF = { ...informeParaPDF, observaciones: ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones) };
            }
          } catch (e) {
            console.error('Error IA preview:', e);
          }
        }

        const url = await exportarPDFInformeAuditoria(
          tipo === 'preliminar' ? 'preliminar' : tipo === 'final' ? 'final' : 'ejecutivo',
          auditoriaBase,
          informeParaPDF,
          hallazgosParaPDF,
          true
        );
        if (active && typeof url === 'string') {
          setPdfUrl(url);
        }
      } catch (err) {
        console.error('Error generando vista previa PDF:', err);
      }
    };
    generatePreview();
    return () => { active = false; };
  }, [tipo, auditoria, informe]);

  const handleDescargarPDF = async () => {
    toast.loading('Generando PDF final...', { id: 'pdf-preview-gen' });
    try {
      const { exportarPDFInformeAuditoria } = await import('./services/exportarPDFInformeAuditoria');
      let { auditoriaBase, informeParaPDF, hallazgosParaPDF } = prepararDatosPDF();

      if (tipo === 'preliminar') {
        const { generarContenidoInformeIA, aplicarContenidoIA } = await import('./services/generarContenidoInformeIA');
        const contenidoIA = await generarContenidoInformeIA(
          auditoriaBase,
          hallazgosParaPDF,
          (msg) => toast.loading(msg, { id: 'pdf-preview-gen' })
        );
        auditoriaBase = aplicarContenidoIA(auditoriaBase, contenidoIA);
        if ((auditoriaBase as any).hallazgos && hallazgosParaPDF.length === 0) {
          hallazgosParaPDF = (auditoriaBase as any).hallazgos;
        }
        if (!informe.observaciones && ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones)) {
          informeParaPDF = { ...informeParaPDF, observaciones: ((auditoriaBase as any).conclusiones || contenidoIA.conclusiones) };
        }
      }

      await exportarPDFInformeAuditoria(
        tipo === 'preliminar' ? 'preliminar' : tipo === 'final' ? 'final' : 'ejecutivo',
        auditoriaBase,
        informeParaPDF,
        hallazgosParaPDF,
        false
      );
      toast.success('PDF descargado exitosamente', { id: 'pdf-preview-gen' });
    } catch (err: any) {
      toast.error(err?.message || 'Error al generar el PDF', { id: 'pdf-preview-gen' });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[95vw] w-[95vw] sm:max-w-[95%] h-[95vh] flex flex-col p-0 overflow-hidden bg-gray-100 border-0 shadow-2xl" size="xl">
        <div className="flex-none bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between z-10">
          <DialogHeader className="p-0 border-0">
            <DialogTitle className="text-xl font-bold flex items-center gap-2 text-gray-900 m-0">
              <Eye className="w-6 h-6 text-blue-700" />
              Vista Previa — {titulo}
            </DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-3">
            <Button size="sm" className="bg-blue-700 hover:bg-blue-800 text-white font-medium" onClick={handleDescargarPDF} disabled={!pdfUrl}>
              <Download className="w-4 h-4 mr-1.5" /> Descargar PDF
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden relative">
          {!pdfUrl ? (
            <div className="flex flex-col items-center justify-center gap-4 h-full text-gray-400 bg-gray-50">
              <div className="w-10 h-10 rounded-full border-4 border-gray-200 border-t-blue-600 animate-spin flex-shrink-0" />
              <p className="font-medium text-sm">Generando documento interactivo...</p>
            </div>
          ) : (
             <iframe 
               src={pdfUrl + '#toolbar=0&navpanes=0'} 
               title="Vista Previa PDF"
               className="w-full h-full border-none shadow-inner bg-gray-500 block m-auto"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ComunicacionAuditoriaModule;
