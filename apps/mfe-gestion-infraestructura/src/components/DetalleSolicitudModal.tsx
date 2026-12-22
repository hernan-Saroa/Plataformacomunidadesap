import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, FileText, Paperclip, Clock, AlertTriangle, Calendar, User,
  Building2, MapPin, Wrench, Download, Image,
  Inbox, Search, FileSearch, ClipboardList, Loader2, Hammer,
  Package, CheckCircle, Archive, Ban, XCircle, ShieldCheck,
  Eye, Monitor, GitBranch, Send, AlertCircle, Wand2, Users,
  ChevronDown, Zap, ChevronUp, ThumbsUp, Ban as IconRechazar,
  Repeat as RedistribuirIcon, CheckCircle2, ThumbsDown, RotateCcw,
  BadgeCheck, Gauge, Wrench as Wrench2, Handshake, Coins, FileBadge, Upload,
  ScrollText, Star, UserCheck, ShoppingCart, Tag, ExternalLink
} from 'lucide-react';
import {
  SolicitudMantenimiento,
  SolicitudEvidencia,
  CatalogoItem,
  infraestructuraService,
  clasificarSLA,
  SolicitudValoracion,
  obtenerSesionUMI,
  hasPerm,
} from '../services/infraestructuraService';
import { DetalleValoracionForm } from './DetalleValoracionForm';
import { DetalleCierreEjecucionForm } from './DetalleCierreEjecucionForm';
import { DetalleConformidadForm, ModoConformidad } from './DetalleConformidadForm';
import { Play as PlayIcon, ClipboardCheck as ClipboarCheckIcon, PackageX, Truck, PackageCheck } from 'lucide-react';

interface DetalleSolicitudModalProps {
  open: boolean;
  idSolicitud: string | null;
  onClose: () => void;
  catalogoCS?: CatalogoItem[];
  onCambioExitoso?: () => void | Promise<void>;
}

const LUCIDE_ICON_MAP: Record<string, React.ComponentType<any>> = {
  'inbox': Inbox,
  'search': Search,
  'file-search': FileSearch,
  'check-circle-2': CheckCircle,
  'clipboard-list': ClipboardList,
  'loader-2': Loader2,
  'hammer': Hammer,
  'package': Package,
  'check-circle': CheckCircle,
  'archive': Archive,
  'ban': Ban,
  'x-circle': XCircle,
  'shield-check': ShieldCheck,
  'wrench': Wrench,
  'clock': Clock,
  'alert-triangle': AlertTriangle,
  'eye': Eye,
};

const FALLBACK_CLASE_ESTADO = 'bg-slate-100 text-slate-800 border border-slate-200';
const FALLBACK_CLASE_PRIORIDAD = 'bg-slate-100 text-slate-700 border border-slate-200';

const formatearTamano = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const FECHA_SOLO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const parsearFechaVisual = (valor?: string | Date): { fecha: Date; soloFecha: boolean } | null => {
  if (!valor) return null;
  if (valor instanceof Date) {
    return isNaN(valor.getTime()) ? null : { fecha: valor, soloFecha: false };
  }
  const txt = String(valor).trim();
  const soloFecha = FECHA_SOLO_RE.exec(txt);
  if (soloFecha) {
    const fecha = new Date(Number(soloFecha[1]), Number(soloFecha[2]) - 1, Number(soloFecha[3]));
    return isNaN(fecha.getTime()) ? null : { fecha, soloFecha: true };
  }
  const fecha = new Date(txt);
  return isNaN(fecha.getTime()) ? null : { fecha, soloFecha: false };
};

const formatearFecha = (valor?: string | Date): string => {
  if (!valor) return '—';
  const parsed = parsearFechaVisual(valor);
  if (!parsed) return String(valor);
  if (parsed.soloFecha) {
    return parsed.fecha.toLocaleDateString('es-CO', {
      year: 'numeric', month: 'short', day: 'numeric',
    });
  }
  return parsed.fecha.toLocaleDateString('es-CO', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

const formatearDinero = (valor: number | string | null | undefined): string => {
  if (valor == null || valor === '') return '—';
  const num = Number(valor);
  if (isNaN(num)) return String(valor);
  return `$${num.toLocaleString('es-CO', { maximumFractionDigits: 0 })} COP`;
};

const normalizarComparacion = (valor?: string | null): string =>
  String(valor || '').trim().toLowerCase();

const formatearActorEvidencia = (email?: string | null, fallback = 'Actor no identificado'): string => {
  const limpio = String(email || '').trim().toLowerCase();
  if (!limpio) return fallback;
  const local = limpio.split('@')[0] || limpio;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1))
    .join(' ');
};

const dedupeEvidencias = (listas: SolicitudEvidencia[][]): SolicitudEvidencia[] => {
  const porId = new Map<string, SolicitudEvidencia>();
  for (const lista of listas) {
    if (!Array.isArray(lista)) continue;
    for (const e of lista) {
      if (!e || !e.idEvidencia) continue;
      if (!porId.has(e.idEvidencia)) {
        porId.set(e.idEvidencia, e);
      } else {
        const anterior = porId.get(e.idEvidencia)!;
        const nuevoTienePresigned = !!e.urlPresigned && !!e.vencimientoPresigned;
        const anteriorTienePresigned = !!anterior.urlPresigned && !!anterior.vencimientoPresigned;
        if (nuevoTienePresigned && !anteriorTienePresigned) {
          porId.set(e.idEvidencia, e);
        } else if (nuevoTienePresigned && anteriorTienePresigned) {
          const nuevoVen = new Date(e.vencimientoPresigned as any).getTime();
          const anteriorVen = new Date(anterior.vencimientoPresigned as any).getTime();
          if (isFinite(nuevoVen) && (!isFinite(anteriorVen) || nuevoVen > anteriorVen)) {
            porId.set(e.idEvidencia, e);
          }
        }
      }
    }
  }
  return Array.from(porId.values()).sort((a, b) => (a.orden || 0) - (b.orden || 0));
};

const parseJsonSeguro = (valor: string | null | undefined): Record<string, any> | null => {
  if (!valor) return null;
  const s = String(valor).trim();
  if (!s.startsWith('{') && !s.startsWith('[')) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

const resumirExtensionSLA = (obj: Record<string, any>): string | null => {
  const dias = Number(obj.diasAdicionales || obj.dias || 0);
  const fechaOrig = obj.fechaOriginal;
  const fechaNueva = obj.fechaNueva;
  if (!dias && !fechaOrig) return null;
  const parts: string[] = [];
  if (dias) parts.push(`+${dias} día(s) adicionales`);
  if (fechaOrig) parts.push(`tope original: ${new Date(fechaOrig).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`);
  if (fechaNueva) parts.push(`nuevo tope: ${new Date(fechaNueva).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`);
  return parts.join(' · ');
};

const HISTORICO_ACCION_STYLE: Record<string, { badge: string; dot: string; colorHex: string; icon: React.ComponentType<any> }> = {
  APROBADA_Y_ASIGNADA: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-600', colorHex: '#059669', icon: BadgeCheck },
  ASIGNACION_MANTENIMIENTO_MAYOR_ESCALADO: { badge: 'bg-purple-100 text-purple-800 border-purple-200', dot: 'bg-purple-600', colorHex: '#7e22ce', icon: Building2 },
  ESCALAMIENTO_GRAN_ENVERGADURA_GIM: { badge: 'bg-purple-100 text-purple-900 border-purple-300', dot: 'bg-purple-700', colorHex: '#6b21a8', icon: Building2 },
  RECHAZADA: { badge: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-600', colorHex: '#e11d48', icon: XCircle },
  REDISTRIBUIDA: { badge: 'bg-blue-100 text-blue-800 border-blue-200', dot: 'bg-blue-600', colorHex: '#2563eb', icon: Users },
  INICIO_VALORACION: { badge: 'bg-sky-100 text-sky-800 border-sky-200', dot: 'bg-blue-600', colorHex: '#2563eb', icon: ClipboardList },
  FINALIZA_VALORACION_CON_DISPONIBLES: { badge: 'bg-teal-100 text-teal-800 border-teal-200', dot: 'bg-emerald-600', colorHex: '#059669', icon: CheckCircle2 },
  FINALIZA_VALORACION_EN_ESPERA: { badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500', colorHex: '#d97706', icon: PackageX },
  EXTENSION_SLA_POR_INSUMOS: { badge: 'bg-orange-100 text-orange-800 border-orange-200', dot: 'bg-orange-500', colorHex: '#ea580c', icon: Clock },
  RECEPCION_MATERIALES_Y_PASO_A_EJECUCION: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-600', colorHex: '#059669', icon: Truck },
  RECEPCION_INSUMOS_TECNICO: { badge: 'bg-teal-100 text-teal-800 border-teal-200', dot: 'bg-teal-600', colorHex: '#0d9488', icon: PackageCheck },
  EDICION_VALORACION_POR_ENCARGADO: { badge: 'bg-slate-100 text-slate-800 border-slate-200', dot: 'bg-slate-600', colorHex: '#475569', icon: FileBadge },
  INICIO_EJECUCION_DIRECTA: { badge: 'bg-green-100 text-green-800 border-green-200', dot: 'bg-green-600', colorHex: '#16a34a', icon: PlayIcon },
  CIERRE_TECNICO: { badge: 'bg-emerald-200 text-emerald-900 border-emerald-300', dot: 'bg-emerald-600', colorHex: '#059669', icon: ClipboarCheckIcon },
  CONFORMIDAD_CONFIRMADA: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-600', colorHex: '#059669', icon: ThumbsUp },
  CONFORMIDAD_SIN_RESPUESTA: { badge: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-600', colorHex: '#475569', icon: Clock },
  CONFORMIDAD_RECHAZADA_Y_REABIERTA: { badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500', colorHex: '#d97706', icon: RotateCcw },
  REMITIDA_TI: { badge: 'bg-sky-100 text-sky-800 border-sky-200', dot: 'bg-sky-600', colorHex: '#0284c7', icon: Monitor },
  RECHAZO_REMISION_TI: { badge: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-600', colorHex: '#e11d48', icon: Ban },
  APROBADA_REMISION_TI: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-600', colorHex: '#059669', icon: ThumbsUp },
  VISTO_BUENO_REGISTRADO: { badge: 'bg-violet-100 text-violet-800 border-violet-200', dot: 'bg-purple-600', colorHex: '#7e22ce', icon: BadgeCheck },
  VOBO_VALORACION_APROBADO: { badge: 'bg-violet-100 text-violet-800 border-violet-200', dot: 'bg-purple-600', colorHex: '#7e22ce', icon: BadgeCheck },
  VINCULACION_TRAMITE_CONTRACTUAL: { badge: 'bg-purple-100 text-purple-800 border-purple-200', dot: 'bg-purple-600', colorHex: '#7e22ce', icon: FileText },
  CIERRE_POR_FALTA_DE_INSUMOS: { badge: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-600', colorHex: '#e11d48', icon: PackageX },
  CIERRE_TECNICO_CONTRATACION_VALIDADO: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-600', colorHex: '#059669', icon: CheckCircle2 },
  VOBO_VALORACION_OBSERVADO: { badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500', colorHex: '#d97706', icon: AlertTriangle },
  VOBO_REVISION_TECNICA_FAVORABLE: { badge: 'bg-teal-100 text-teal-800 border-teal-200', dot: 'bg-teal-600', colorHex: '#0d9488', icon: ClipboarCheckIcon },
  VOBO_REVISION_TECNICA_OBSERVADA: { badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500', colorHex: '#d97706', icon: AlertTriangle },
};

const ESTADOS_PRE_APROBACION_UMI: string[] = [
  'RECIBIDA',
  'EN_ANALISIS',
  'PENDIENTE_CLASIFICACION',
  'PENDIENTE_APROBACION',
];
const ESTADOS_PRE_APROBACION_TI: string[] = [
  'RECIBIDA',
  'PENDIENTE_APROBACION',
  'EN_ANALISIS',
  'PENDIENTE_CLASIFICACION',
];
const ESTADOS_FINALES_O_BLOQUEADOS: string[] = [
  'COMPLETADA',
  'CERRADA',
  'CERRADA_SIN_ATENCION',
  'CERRADA_SIN_RESPUESTA',
  'RECHAZADA',
];

const EMPTY_CS: CatalogoItem[] = [];

export const DetalleSolicitudModal: React.FC<DetalleSolicitudModalProps> = ({
  open,
  idSolicitud,
  onClose,
  catalogoCS = EMPTY_CS,
  onCambioExitoso,
}) => {
  const [detalle, setDetalle] = useState<SolicitudMantenimiento | null>(null);
  const [evidenciasEndpoint, setEvidenciasEndpoint] = useState<SolicitudEvidencia[]>([]);
  const [remisiones, setRemisiones] = useState<Array<Record<string, any>>>([]);
  const [cargando, setCargando] = useState(false);
  const [ahoraMs, setAhoraMs] = useState<number>(Date.now());
  const [catalogoEstado, setCatalogoEstado] = useState<CatalogoItem[]>([]);
  const [catalogoPrioridad, setCatalogoPrioridad] = useState<CatalogoItem[]>([]);
  const [catalogoCSLocal, setCatalogoCSLocal] = useState<CatalogoItem[]>([]);
  const catalogoCSRef = useRef(catalogoCS);
  catalogoCSRef.current = catalogoCS;

  const [mostrarRemitir, setMostrarRemitir] = useState<boolean>(false);
  const [remitirMotivo, setRemitirMotivo] = useState<string>('');
  const [remitirConsecutivo, setRemitirConsecutivo] = useState<string>('');
  const [remitirEnviando, setRemitirEnviando] = useState<boolean>(false);
  const [remitirError, setRemitirError] = useState<string>('');

  const [sugerencia, setSugerencia] = useState<any | null>(null);
  const [cargandoSugerir, setCargandoSugerir] = useState<boolean>(false);
  const [errorSugerir, setErrorSugerir] = useState<string>('');
  const [tecnicosCatalogo, setTecnicosCatalogo] = useState<any[]>([]);
  const [cargandoTecnicos, setCargandoTecnicos] = useState<boolean>(false);
  const [tecnicoManualSeleccionado, setTecnicoManualSeleccionado] = useState<string>('');

  // EFDS-1734 · Acciones aprobación/rechazo/redistribución
  const [mostrarModalRechazar, setMostrarModalRechazar] = useState<boolean>(false);
  const [rechazoMotivo, setRechazoMotivo] = useState<string>('');
  const [rechazoObservaciones, setRechazoObservaciones] = useState<string>('');
  const [ejecutandoRechazo, setEjecutandoRechazo] = useState<boolean>(false);
  const [errorRechazo, setErrorRechazo] = useState<string>('');

  const [mostrarModalRedistribuir, setMostrarModalRedistribuir] = useState<boolean>(false);
  const [redistTecnicoCodigo, setRedistTecnicoCodigo] = useState<string>('');
  const [redistMotivo, setRedistMotivo] = useState<string>('');
  const [redistObservaciones, setRedistObservaciones] = useState<string>('');
  const [ejecutandoRedist, setEjecutandoRedist] = useState<boolean>(false);
  const [errorRedist, setErrorRedist] = useState<string>('');

  const [ejecutandoAprobar, setEjecutandoAprobar] = useState<boolean>(false);
  const [aprobacionObservaciones, setAprobacionObservaciones] = useState<string>('');
  const [clasificacionMantenimiento, setClasificacionMantenimiento] = useState<'MENOR' | 'MAYOR'>('MENOR');
  const [requiereContratacion, setRequiereContratacion] = useState<boolean>(false);

  const csListaCompleta = (catalogoCS && catalogoCS.length > 0) ? catalogoCS : catalogoCSLocal;
  const esCategoriaElectricas48 = useMemo(() => {
    if (Number(detalle?.idCategoria) === 48) return true;
    if (detalle?.idCategoria != null && Array.isArray(csListaCompleta)) {
      const cat = csListaCompleta.find((c) => Number(c.idCatalogo) === Number(detalle.idCategoria));
      if (cat) {
        const cod = String(cat.codigo || '').toUpperCase();
        const nom = String(cat.nombre || '').toLowerCase();
        return cod === 'CS_002' || nom.includes('eléctric');
      }
    }
    const catNom = String(detalle?.categoriaServicio || (detalle as any)?.categoriaNombre || '').toLowerCase();
    return catNom.includes('eléctric') || catNom.includes('cs_002');
  }, [detalle?.idCategoria, detalle?.categoriaServicio, csListaCompleta]);

// EFDS-2353 / EFDS-1733: Filtrado reactivo de técnicos según categoría y clasificación Menor vs Mayor
  const tecnicosFiltrados = useMemo(() => {
    if (!Array.isArray(tecnicosCatalogo)) return [];
    // Si la categoría es eléctrica (CS_002), se exige obligatoriamente un técnico eléctrico especializado (P3)
    if (esCategoriaElectricas48) {
      const elecList = tecnicosCatalogo.filter((t) => {
        const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
        const cod = String(t.codigo || '').toUpperCase();
        const espList = Array.isArray(t.metadata?.especialidades) ? t.metadata.especialidades : [];
        return (
          rol === 'P3' ||
          rol === 'TECNICO_ELECTRICO_ESPECIALIZADO' ||
          cod.includes('P3') ||
          espList.includes('CS_002') ||
          cod.startsWith('TEC-ELEC') ||
          cod.startsWith('TEC-ELC')
        );
      });
      return elecList.length > 0 ? elecList : tecnicosCatalogo;
    }
    if (clasificacionMantenimiento === 'MAYOR') {
      const mayorList = tecnicosCatalogo.filter((t) => {
        const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
        const cod = String(t.codigo || '').toUpperCase();
        return rol === 'P5' || rol === 'P3' || cod.includes('P5') || cod.includes('P3');
      });
      return mayorList.length > 0 ? mayorList : tecnicosCatalogo;
    }
    // Mantenimiento Menor: solo técnicos eléctricos y multipropósito (P3 y P4), se excluyen P5 (Coordinador)
    const menorList = tecnicosCatalogo.filter((t) => {
      const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
      const cod = String(t.codigo || '').toUpperCase();
      const esP5 = rol === 'P5' || rol === 'COORDINADOR_INFRAESTRUCTURA' || cod.includes('P5');
      if (esP5) return false;
      const esOperativo =
        rol === 'P3' ||
        rol === 'P4' ||
        rol === 'TECNICO_ELECTRICO_ESPECIALIZADO' ||
        rol === 'TECNICO_UMI_MULTIPROPOSITO' ||
        cod.includes('P3') ||
        cod.includes('P4');
      return esOperativo;
    });
    return menorList.length > 0
      ? menorList
      : tecnicosCatalogo.filter((t) => {
          const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
          const cod = String(t.codigo || '').toUpperCase();
          return rol !== 'P5' && rol !== 'COORDINADOR_INFRAESTRUCTURA' && !cod.includes('P5');
        });
  }, [tecnicosCatalogo, clasificacionMantenimiento]);

  

  // Fase 3: Visto Bueno (VoBo) y Trazabilidad Contractual
  const [mostrarModalTramiteContractual, setMostrarModalTramiteContractual] = useState<boolean>(false);
  const [procesoContractualInput, setProcesoContractualInput] = useState<string>('');
  const [radicadoOrfeoInput, setRadicadoOrfeoInput] = useState<string>('');
  const [presupuestoContratoInput, setPresupuestoContratoInput] = useState<string>('');
  const [observacionesContratoInput, setObservacionesContratoInput] = useState<string>('');
  const [archivoAnexoContrato, setArchivoAnexoContrato] = useState<File | null>(null);
  const [enviandoTramiteContractual, setEnviandoTramiteContractual] = useState<boolean>(false);
  const [errorTramiteContractual, setErrorTramiteContractual] = useState<string>('');
  const [voboConfigModal, setVoboConfigModal] = useState<{ modalidadVoBo?: 'UN_ACTOR' | 'DOS_ACTORES' } | null>(null);
  const [mostrarModalRevisionVoBo, setMostrarModalRevisionVoBo] = useState<boolean>(false);
  const [revisionConcepto, setRevisionConcepto] = useState<'FAVORABLE' | 'CON_OBSERVACIONES'>('FAVORABLE');
  const [revisionObservacionesInput, setRevisionObservacionesInput] = useState<string>('');
  const [ejecutandoRevisionVoBo, setEjecutandoRevisionVoBo] = useState<boolean>(false);
  const [errorRevisionVoBo, setErrorRevisionVoBo] = useState<string>('');
  const [mostrarModalVoBo, setMostrarModalVoBo] = useState<boolean>(false);
  const [voboDecision, setVoboDecision] = useState<boolean>(true);
  const [voboObservacionesInput, setVoboObservacionesInput] = useState<string>('');
  const [archivoAnexoVoBo, setArchivoAnexoVoBo] = useState<File | null>(null);
  const [ejecutandoVoBo, setEjecutandoVoBo] = useState<boolean>(false);
  const [errorVoBo, setErrorVoBo] = useState<string>('');

  const [mostrarModalHistorico, setMostrarModalHistorico] = useState<boolean>(false);
  const [toastModal, setToastModal] = useState<{ tipo: 'ok' | 'warn' | 'err'; texto: string } | null>(null);

  // RF-INF-013: Modalidad del Ejecutor Territorial y VoBo DT
  const [modalidadEjecutor, setModalidadEjecutor] = useState<'CUADRILLA_CENTRAL_COMISION' | 'PROVEEDOR_LOCAL_CONTRATADO' | 'PERSONAL_PLANTA_TERRITORIAL'>('CUADRILLA_CENTRAL_COMISION');
  const [proveedorLocalNombre, setProveedorLocalNombre] = useState<string>('');
  const [proveedorLocalNit, setProveedorLocalNit] = useState<string>('');
  const [ordenCompraContratoLocal, setOrdenCompraContratoLocal] = useState<string>('');
  const [mostrarModalVoBoCierreDt, setMostrarModalVoBoCierreDt] = useState<boolean>(false);
  const [voboCierreDtDecision, setVoboCierreDtDecision] = useState<boolean>(true);
  const [voboCierreDtObservaciones, setVoboCierreDtObservaciones] = useState<string>('');
  const [enviandoVoBoCierreDt, setEnviandoVoBoCierreDt] = useState<boolean>(false);
  const [errorVoBoCierreDt, setErrorVoBoCierreDt] = useState<string>('');

  // EFDS-2354: Marcar Requiere Contratación / Compra Externa directamente por Técnico o Coordinador
  const [mostrarModalMarcarContratacion, setMostrarModalMarcarContratacion] = useState<boolean>(false);
  const [marcarMotivoContratacion, setMarcarMotivoContratacion] = useState<string>('');
  const [marcarInsumosContratacion, setMarcarInsumosContratacion] = useState<string>('');
  const [enviandoMarcarContratacion, setEnviandoMarcarContratacion] = useState<boolean>(false);
  const [errorMarcarContratacion, setErrorMarcarContratacion] = useState<string>('');

  // EFDS-1735: Cierre formal por no disponibilidad de insumos
  const [mostrarModalCierreFaltaInsumos, setMostrarModalCierreFaltaInsumos] = useState<boolean>(false);
  const [insumosFaltantesCierre, setInsumosFaltantesCierre] = useState<string>('');
  const [motivoCierreFaltaInsumos, setMotivoCierreFaltaInsumos] = useState<string>('');
  const [guardandoCierreFaltaInsumos, setGuardandoCierreFaltaInsumos] = useState<boolean>(false);
  const [errorCierreFaltaInsumos, setErrorCierreFaltaInsumos] = useState<string>('');
  const [mostrarModalVerMotivoCierre, setMostrarModalVerMotivoCierre] = useState<boolean>(false);



  const infoContratacionTecnico = useMemo(() => {
    if (!detalle?.asignaciones || !Array.isArray(detalle.asignaciones)) return null;
    const entry = [...detalle.asignaciones].reverse().find((a: any) =>
      a?.requiere_contratacion === true || String(a?.motivo || '').includes('REQUIERE CONTRATACION')
    );
    if (!entry) return null;
    let parsed: any = null;
    try {
      parsed = typeof entry.observaciones === 'string' ? JSON.parse(entry.observaciones) : entry.observaciones;
    } catch {}
    const rawMotivo = parsed?.motivo || entry.motivo || '';
    const cleanMotivo = typeof rawMotivo === 'string'
      ? rawMotivo.replace(/^Técnico marcó la solicitud como REQUIERE CONTRATACION \/ COMPRA EXTERNA\.\s*Motivo:\s*/i, '').split(' · Insumos:')[0]
      : rawMotivo;
    return {
      motivo: cleanMotivo,
      insumos: parsed?.insumosRequeridos || null,
      marcadoPor: parsed?.marcadoPor || entry.usuario_email || null,
      fecha: parsed?.fecha || entry.fecha || null,
    };
  }, [detalle?.asignaciones]);

  const handleConfirmarCierreFaltaInsumos = async () => {
    if (!idSolicitud) return;
    const motivo = motivoCierreFaltaInsumos.trim();
    if (motivo.length < 5) {
      setErrorCierreFaltaInsumos('Indique la causa / motivo del cierre por falta de insumos (mínimo 5 caracteres).');
      return;
    }
    setGuardandoCierreFaltaInsumos(true);
    setErrorCierreFaltaInsumos('');
    try {
      const act = await infraestructuraService.cerrarPorFaltaDeInsumos(idSolicitud, {
        insumosFaltantes: insumosFaltantesCierre.trim() || undefined,
        motivo,
      });
      setDetalle(act);
      setMostrarModalCierreFaltaInsumos(false);
      setToastModal({ tipo: 'ok', texto: 'Solicitud cerrada formalmente por no disponibilidad de insumos (EFDS-1735).' });
      if (onActualizar) onActualizar();
    } catch (err: any) {
      setErrorCierreFaltaInsumos(err?.message || 'Error al cerrar solicitud por falta de insumos.');
    } finally {
      setGuardandoCierreFaltaInsumos(false);
    }
  };

  const handleMarcarRequiereContratacion = async () => {
    if (!idSolicitud) return;
    if (!marcarMotivoContratacion.trim() || marcarMotivoContratacion.trim().length < 5) {
      setErrorMarcarContratacion('Por favor indica un motivo o justificación técnica válida (mínimo 5 caracteres).');
      return;
    }
    setEnviandoMarcarContratacion(true);
    setErrorMarcarContratacion('');
    try {
      const res = await infraestructuraService.marcarRequiereContratacion(idSolicitud, {
        motivo: marcarMotivoContratacion.trim(),
        insumosRequeridos: marcarInsumosContratacion.trim() || undefined,
      });
      if (res) setDetalle(res);
      setToastModal({ tipo: 'ok', texto: 'Solicitud marcada como REQUIERE CONTRATACIÓN y notificada a Coordinación.' });
      setMostrarModalMarcarContratacion(false);
      setMarcarMotivoContratacion('');
      setMarcarInsumosContratacion('');
      if (onActualizar) onActualizar();
    } catch (err: any) {
      setErrorMarcarContratacion(err?.message || 'Error al registrar requerimiento de contratación.');
    } finally {
      setEnviandoMarcarContratacion(false);
    }
  };


  // ---------------------------------------------------------------------------
  // EFDS-1735 RF-INF-006: Valoración en campo + insumos
  // ---------------------------------------------------------------------------
  const [valoraciones, setValoraciones] = useState<SolicitudValoracion[]>([]);
  const [valoracionesCargando, setValoracionesCargando] = useState<boolean>(false);
  const [mostrarDetalleValoracion, setMostrarDetalleValoracion] = useState<boolean>(false);
  const [idValoracionAbierta, setIdValoracionAbierta] = useState<string | null>(null);
  const [idValoracionSeleccionada, setIdValoracionSeleccionada] = useState<string | null>(null);
  const [forzarEditableValoracion, setForzarEditableValoracion] = useState<boolean>(false);

  const [ejecutandoInicioDirecto, setEjecutandoInicioDirecto] = useState<boolean>(false);

  const [mostrarModalConfirmarRecepcion, setMostrarModalConfirmarRecepcion] = useState<boolean>(false);
  const [recepcionObservaciones, setRecepcionObservaciones] = useState<string>('');
  const [ejecutandoRecepcion, setEjecutandoRecepcion] = useState<boolean>(false);
  const [errorRecepcion, setErrorRecepcion] = useState<string>('');

  const [mostrarModalVerificarInsumos, setMostrarModalVerificarInsumos] = useState<boolean>(false);
  const [verifResultado, setVerifResultado] = useState<'COMPLETA' | 'PARCIAL' | 'OBSERVADA'>('COMPLETA');
  const [verifObservaciones, setVerifObservaciones] = useState<string>('');
  const [enviandoVerifInsumos, setEnviandoVerifInsumos] = useState<boolean>(false);
  const [errorVerifInsumos, setErrorVerifInsumos] = useState<string>('');

  const [descargandoZip, setDescargandoZip] = useState<boolean>(false);
  const [archivosEvidenciaExtra, setArchivosEvidenciaExtra] = useState<File[]>([]);
  const [subiendoEvidenciaExtra, setSubiendoEvidenciaExtra] = useState<boolean>(false);
  const [errorEvidenciaExtra, setErrorEvidenciaExtra] = useState<string>('');
  const inputEvidenciaExtraRef = useRef<HTMLInputElement | null>(null);

  const [valoracionesAbierto, setValoracionesAbierto] = useState<boolean>(true);

  // ---------------------------------------------------------------------------
  // EFDS-1736 RF-INF-007: Cierre técnico ejecución + evidencia
  // ---------------------------------------------------------------------------
  const [openCierre, setOpenCierre] = useState<boolean>(false);
  const [forzarEdicionReaperturaCierre, setForzarEdicionReaperturaCierre] = useState<boolean>(false);

  const handleCierreSaved = async (resp: any) => {
    if (resp && typeof resp === 'object' && (resp.idSolicitud || resp.estado)) {
      setDetalle(resp);
    }
    setForzarEdicionReaperturaCierre(false);
    await recargarDetalle();
    await onCambioExitoso?.();
  };

  // ---------------------------------------------------------------------------
  // RF-INF-014: Circuito de Emergencias Críticas
  // ---------------------------------------------------------------------------
  const [modalConfirmarEmergenciaAbierto, setModalConfirmarEmergenciaAbierto] = useState<boolean>(false);
  const [notasEmergencia, setNotasEmergencia] = useState<string>('');
  const [guardandoEmergencia, setGuardandoEmergencia] = useState<boolean>(false);
  const [errorConfirmarEmergencia, setErrorConfirmarEmergencia] = useState<string>('');

  const handleConfirmarEmergencia = async () => {
    if (!idSolicitud) return;
    setGuardandoEmergencia(true);
    setErrorConfirmarEmergencia('');
    try {
      const resp = await infraestructuraService.confirmarEmergenciaCritica(idSolicitud, {
        notas: notasEmergencia.trim() || undefined,
      });
      if (resp) setDetalle(resp);
      setModalConfirmarEmergenciaAbierto(false);
      setNotasEmergencia('');
      setToastModal({ tipo: 'ok', texto: 'Emergencia crítica confirmada formalmente.' });
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setErrorConfirmarEmergencia(err?.message || 'Error al confirmar la emergencia.');
    } finally {
      setGuardandoEmergencia(false);
    }
  };

  // ---------------------------------------------------------------------------
  // EFDS-1737 RF-INF-008: Conformidad del área solicitante
  // ---------------------------------------------------------------------------
  const [openConformidad, setOpenConformidad] = useState<boolean>(false);
  const [modoConformidad, setModoConformidad] = useState<ModoConformidad>('confirmar');

  const handleConformidadSaved = async (resp: any) => {
    setOpenConformidad(false);
    if (resp && typeof resp === 'object' && (resp.idSolicitud || resp.estado)) {
      setDetalle(resp);
    }
    await recargarDetalle();
    await onCambioExitoso?.();
  };

  const handleDescargarZipEvidencias = async () => {
    if (!idSolicitud || descargandoZip) return;
    setDescargandoZip(true);
    try {
      const blob = await infraestructuraService.descargarZipEvidenciasSolicitud(idSolicitud);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const consecutivo = detalle?.consecutivo || idSolicitud.slice(0, 8);
      a.download = `evidencias_${consecutivo}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToastModal({ tipo: 'ok', texto: 'ZIP de evidencias descargado correctamente.' });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Error al descargar ZIP de evidencias.';
      setToastModal({ tipo: 'err', texto: msg });
    } finally {
      setDescargandoZip(false);
    }
  };

  useEffect(() => {
    let cancelado = false;
    if (!open || !idSolicitud) {
      setDetalle(null);
      setEvidenciasEndpoint([]);
      setCargando(false);
      setSugerencia(null);
      setErrorSugerir('');
      setTecnicoManualSeleccionado('');
      setAprobacionObservaciones('');
      setClasificacionMantenimiento('MENOR');
      setRequiereContratacion(false);
      setMostrarModalVoBo(false);
      setVoboDecision(true);
      setVoboObservacionesInput('');
      setErrorVoBo('');
      setValoraciones([]);
      setIdValoracionAbierta(null);
      setIdValoracionSeleccionada(null);
      setMostrarDetalleValoracion(false);
      setMostrarModalConfirmarRecepcion(false);
      setMostrarModalVerificarInsumos(false);
      setErrorVerifInsumos('');
      setModalidadEjecutor('CUADRILLA_CENTRAL_COMISION');
      setProveedorLocalNombre('');
      setProveedorLocalNit('');
      setOrdenCompraContratoLocal('');
      setMostrarModalVoBoCierreDt(false);
      setVoboCierreDtDecision(true);
      setVoboCierreDtObservaciones('');
      setErrorVoBoCierreDt('');
      return;
    }
    const cargar = async () => {
      setCargando(true);
      setDetalle(null);
      setEvidenciasEndpoint([]);
      setRemisiones([]);
      setSugerencia(null);
      setErrorSugerir('');
      setTecnicoManualSeleccionado('');
      setAprobacionObservaciones('');
      setValoracionesCargando(true);
      try {
        const tareas: Promise<any>[] = [
          infraestructuraService.getMantenimientoById(idSolicitud),
          infraestructuraService.getEvidenciasBySolicitud(idSolicitud),
          infraestructuraService.getCatalogo('ESTADO_SOLICITUD'),
          infraestructuraService.getCatalogo('PRIORIDAD'),
          infraestructuraService.getRemisiones(idSolicitud || ''),
          infraestructuraService.listarValoracionesPorSolicitud(idSolicitud),
        ];
        const csActual = catalogoCSRef.current;
        if (!csActual || csActual.length === 0) {
          tareas.push(infraestructuraService.getCatalogo('CATEGORIA_SERVICIO'));
        }
        if (tecnicosCatalogo.length === 0) {
          setCargandoTecnicos(true);
          tareas.push(infraestructuraService.getTecnicosConCargaVigente());
        }
        const results = await Promise.all(tareas);
        if (cancelado) return;
        let csFallback: any = undefined;
        let tecnicosResult: any[] | undefined;
        let idx = 0;
        const d = results[idx++];
        const evs = results[idx++];
        const est = results[idx++];
        const pri = results[idx++];
        const rems = results[idx++];
        const vals = results[idx++];
        if (!csActual || csActual.length === 0) {
          csFallback = results[idx++];
        }
        if (tecnicosCatalogo.length === 0) {
          tecnicosResult = results[idx++];
        }
        setDetalle(d);
        if (d?.clasificacionMantenimiento) {
          setClasificacionMantenimiento(d.clasificacionMantenimiento as 'MENOR' | 'MAYOR');
        } else {
          setClasificacionMantenimiento('MENOR');
        }
        setRequiereContratacion(!!d?.requiereContratacion);
        if (d?.ejecucionTerritorial) {
          setModalidadEjecutor(d.ejecucionTerritorial.modalidadEjecutorTerritorial || 'CUADRILLA_CENTRAL_COMISION');
          setProveedorLocalNombre(d.ejecucionTerritorial.proveedorLocalNombre || '');
          setProveedorLocalNit(d.ejecucionTerritorial.proveedorLocalNit || '');
          setOrdenCompraContratoLocal(d.ejecucionTerritorial.ordenCompraContratoLocal || '');
        } else {
          setModalidadEjecutor('CUADRILLA_CENTRAL_COMISION');
          setProveedorLocalNombre('');
          setProveedorLocalNit('');
          setOrdenCompraContratoLocal('');
        }
        setEvidenciasEndpoint(Array.isArray(evs) ? evs : []);
        setRemisiones(Array.isArray(rems) ? rems : []);
        setValoraciones(Array.isArray(vals) ? vals : []);
        const valoracionAbierta = puedeEditarValoracion
          ? (vals || []).find((v: SolicitudValoracion) => !v.estadoAlFinalizar && !v.fechaFinValoracion)
          : null;
        if (valoracionAbierta) setIdValoracionAbierta(valoracionAbierta.idValoracion);
        else setIdValoracionAbierta(null);
        setCatalogoEstado(est);
        setCatalogoPrioridad(pri);
        if (csFallback && Array.isArray(csFallback)) setCatalogoCSLocal(csFallback);
        if (tecnicosResult) {
          setTecnicosCatalogo(Array.isArray(tecnicosResult) ? tecnicosResult : []);
        }
      } finally {
        if (!cancelado) {
          setCargando(false);
          setCargandoTecnicos(false);
          setValoracionesCargando(false);
        }
      }
    };
    cargar();
    return () => { cancelado = true; };
  }, [open, idSolicitud]);

  const mapEstado = useMemo(() => {
    const m = new Map<string, CatalogoItem>();
    for (const it of catalogoEstado) m.set((it.codigo || '').toUpperCase(), it);
    return m;
  }, [catalogoEstado]);

  const mapPrioridad = useMemo(() => {
    const m = new Map<string, CatalogoItem>();
    for (const it of catalogoPrioridad) m.set((it.codigo || '').toUpperCase(), it);
    return m;
  }, [catalogoPrioridad]);

  const csEffective = useMemo<CatalogoItem[]>(() => {
    return (catalogoCS && catalogoCS.length > 0) ? catalogoCS : catalogoCSLocal;
  }, [catalogoCS, catalogoCSLocal]);

  const mapIdCategoria = useMemo(() => {
    const m = new Map<number, CatalogoItem>();
    for (const it of csEffective) {
      if (Number.isInteger(it.idCatalogo)) m.set(it.idCatalogo as number, it);
    }
    return m;
  }, [csEffective]);

  const evidenciasFinales = useMemo<SolicitudEvidencia[]>(() => {
    return dedupeEvidencias([evidenciasEndpoint, detalle?.evidencias || []]);
  }, [evidenciasEndpoint, detalle]);

  type GrupoEvidencias = {
    key: string;
    label: string;
    icon: React.ComponentType<any>;
    claseBadge: string;
    items: SolicitudEvidencia[];
  };

  const evidenciasAgrupadas = useMemo<GrupoEvidencias[]>(() => {
    const idsValoracion = new Set<string>();
    (detalle?.valoraciones || []).forEach((v) => {
      (v.evidencias || []).forEach((e) => e?.idEvidencia && idsValoracion.add(e.idEvidencia));
    });
    const idsCierre = new Set<string>();
    const arrCierre = (detalle?.evidenciasCierre || []);
    for (const it of arrCierre) {
      if (it?.idEvidencia) idsCierre.add(String(it.idEvidencia));
      if (it?.key) idsCierre.add(String(it.key));
      if (it?.rutaObjeto) idsCierre.add(String(it.rutaObjeto));
    }
    const evRadArr: SolicitudEvidencia[] = [];
    const evValArr: SolicitudEvidencia[] = [];
    const evCieArr: SolicitudEvidencia[] = [];
    const otrosPorActor = new Map<string, { label: string; items: SolicitudEvidencia[] }>();
    const fechaRadicacionMs = detalle?.fechaRadicacion
      ? new Date(detalle.fechaRadicacion).getTime()
      : detalle?.createdAt
        ? new Date(detalle.createdAt).getTime()
        : Number.NaN;
    const margenRadicacionMs = 1000 * 60 * 45;
    const ordenarPorFecha = (items: SolicitudEvidencia[]) =>
      items.slice().sort((a, b) => {
        const fa = new Date(a.fechaSubida || 0).getTime();
        const fb = new Date(b.fechaSubida || 0).getTime();
        return (isFinite(fa) ? fa : 0) - (isFinite(fb) ? fb : 0);
      });

    for (const e of evidenciasFinales) {
      const idMatch = e.idEvidencia;
      const ruta = (e.rutaObjeto || '').toLowerCase();
      const notas = String(e.notas || '').toLowerCase();
      const uploaderEmail = normalizarComparacion(e.usuarioQueSubioEmail);
      const uploaderId = normalizarComparacion(e.usuarioQueSubioId);
      const fechaSubidaMs = e.fechaSubida ? new Date(e.fechaSubida).getTime() : Number.NaN;
      const esCercanaARadicacion =
        isFinite(fechaRadicacionMs) &&
        isFinite(fechaSubidaMs) &&
        Math.abs(fechaSubidaMs - fechaRadicacionMs) <= margenRadicacionMs;
      const esEvidenciaAdicional =
        notas.includes('evidencia_adicional_actor') ||
        notas.includes('anexo_vobo') ||
        notas.includes('anexo_contractual');
      const esRadicacionInicial =
        !esEvidenciaAdicional && (
          esCercanaARadicacion ||
          notas.includes('radicacion_inicial') ||
          notas.includes('radicacion inicial') ||
          notas.includes('inicial')
        );
      if (idsCierre.has(idMatch) || ruta.includes('/cierre-tecnico') || ruta.includes('cierre_tecnico')) {
        evCieArr.push(e);
      } else if (idsValoracion.has(idMatch) || ruta.includes('/valoracion') || ruta.includes('valoracion_') || (e.notas || '').toLowerCase().includes('valor')) {
        evValArr.push(e);
      } else if (
        esRadicacionInicial ||
        (detalle?.evidenciaInicialUrl && (e.urlPublica === detalle.evidenciaInicialUrl || e.urlPresigned?.startsWith(detalle.evidenciaInicialUrl.split('?')[0])))
      ) {
        evRadArr.push(e);
      } else {
        const actorKey = uploaderEmail || uploaderId || 'sin-actor';
        const actorLabel = uploaderEmail
          ? `Otras evidencias · ${formatearActorEvidencia(uploaderEmail)}`
          : 'Otras evidencias';
        const grupoActor = otrosPorActor.get(actorKey) || { label: actorLabel, items: [] };
        grupoActor.items.push(e);
        otrosPorActor.set(actorKey, grupoActor);
      }
    }
    const grupos: GrupoEvidencias[] = [
      { key: 'radicacion', label: 'Radicación inicial', icon: FileText, claseBadge: 'bg-slate-100 text-slate-700 border border-slate-200', items: ordenarPorFecha(evRadArr) },
      { key: 'valoracion', label: 'Valoración en campo', icon: ClipboardList, claseBadge: 'bg-sky-100 text-sky-800 border border-sky-200', items: ordenarPorFecha(evValArr) },
      { key: 'cierre', label: 'Cierre técnico', icon: ClipboarCheckIcon, claseBadge: 'bg-emerald-100 text-emerald-800 border border-emerald-200', items: ordenarPorFecha(evCieArr) },
    ];
    Array.from(otrosPorActor.entries())
      .sort((a, b) => a[1].label.localeCompare(b[1].label, 'es'))
      .forEach(([actorKey, grupoActor]) => {
        grupos.push({
          key: `otras-${actorKey}`,
          label: grupoActor.label,
          icon: Paperclip,
          claseBadge: 'bg-indigo-100 text-indigo-800 border border-indigo-200',
          items: ordenarPorFecha(grupoActor.items),
        });
      });
    return grupos;
  }, [evidenciasFinales, detalle]);

  const [evAbierto, setEvAbierto] = useState<Record<string, boolean>>({
    radicacion: true, valoracion: true, cierre: true, otras: false,
  });

  const claseEstado = (estado: string): string => {
    const it = mapEstado.get((estado || '').toUpperCase());
    return it?.metadata?.color || FALLBACK_CLASE_ESTADO;
  };

  const clasePrioridad = (prioridad: string): string => {
    const it = mapPrioridad.get((prioridad || '').toUpperCase());
    return it?.metadata?.color || FALLBACK_CLASE_PRIORIDAD;
  };

  const badgeAreaResp = (area?: string): { label: string; clase: string } => {
    const a = (area || '').toUpperCase();
    if (a === 'TI') return { label: 'Resp: Oficina TI', clase: 'bg-sky-100 text-sky-800 border border-sky-200' };
    if (a === 'PENDIENTE_CLASIFICACION') return { label: 'Pendiente Clasif.', clase: 'bg-amber-100 text-amber-800 border border-amber-200' };
    return { label: 'Resp: Unidad UMI', clase: 'bg-amber-100 text-amber-800 border border-amber-200' };
  };

  const abrirRemitir = () => {
    setRemitirMotivo('');
    setRemitirConsecutivo(detalle?.consecutivo ? detalle.consecutivo + ' / ' : '');
    setRemitirError('');
    setMostrarRemitir(true);
  };

  const confirmarRemitir = async () => {
    const motivo = remitirMotivo.trim();
    if (motivo.length < 10) {
      setRemitirError('El motivo debe tener al menos 10 caracteres');
      return;
    }
    setRemitirError('');
    setRemitirEnviando(true);
    try {
      const actualizada = await infraestructuraService.remitirATI(idSolicitud || '', {
        motivo,
        consecutivoCruzadoTi: remitirConsecutivo.trim() || undefined,
        canalRemision: 'MANUAL',
      });
      setDetalle(actualizada);
      const nuevas = await infraestructuraService.getRemisiones(idSolicitud || '');
      setRemisiones(Array.isArray(nuevas) ? nuevas : []);
      setMostrarRemitir(false);
    } catch (err: any) {
      setRemitirError(err?.message || 'No se pudo remitir la solicitud. Intente nuevamente.');
    } finally {
      setRemitirEnviando(false);
    }
  };

  const sugerirAsignacionHandler = async () => {
    if (!idSolicitud) return;
    setCargandoSugerir(true);
    setErrorSugerir('');
    setSugerencia(null);
    try {
      const res = await infraestructuraService.sugerirAsignacion(idSolicitud);
      setSugerencia(res);
      if (res?.sugerido?.codigo && !tecnicoManualSeleccionado) {
        setTecnicoManualSeleccionado(res.sugerido.codigo);
      }
    } catch (err: any) {
      setErrorSugerir(err?.message || 'No se pudo calcular la sugerencia de asignación.');
    } finally {
      setCargandoSugerir(false);
    }
  };

  useEffect(() => {
    if (!toastModal) return;
    const t = setTimeout(() => setToastModal(null), 4500);
    return () => clearTimeout(t);
  }, [toastModal]);

  const recargarDetalle = async () => {
    if (!idSolicitud) return null;
    try {
      const d = await infraestructuraService.getMantenimientoById(idSolicitud);
      setDetalle(d);
      return d;
    } catch {
      // ignore; keep stale
      return null;
    }
  };

  // EFDS-1737 / RF-INF-008: Ticker de 1s para refresco de cuenta regresiva en vivo
  useEffect(() => {
    if (!open || detalle?.estado !== 'COMPLETADA' || !detalle?.fechaLimiteConformidad) return;
    setAhoraMs(Date.now());
    const ticker = setInterval(() => {
      setAhoraMs(Date.now());
    }, 1000);
    return () => clearInterval(ticker);
  }, [open, detalle?.estado, detalle?.fechaLimiteConformidad]);

  const countdownConformidad = useMemo(() => {
    if (!detalle?.fechaLimiteConformidad) return null;
    const d = new Date(detalle.fechaLimiteConformidad);
    if (isNaN(d.getTime())) return null;
    const ms = d.getTime() - ahoraMs;
    const totalSeg = Math.floor(ms / 1000);
    const dias = Math.floor(totalSeg / 86400);
    const horas = Math.floor((totalSeg % 86400) / 3600);
    const minutos = Math.floor((totalSeg % 3600) / 60);
    const segundos = totalSeg % 60;
    const vencido = totalSeg <= 0;

    if (vencido) {
      const av = Math.abs(totalSeg);
      const dv = Math.floor(av / 86400);
      const hv = Math.floor((av % 86400) / 3600);
      const mv = Math.floor((av % 3600) / 60);
      const sv = av % 60;
      const txt =
        dv > 0
          ? `Vencido hace ${dv}d ${hv}h`
          : hv > 0
          ? `Vencido hace ${hv}h ${mv}m`
          : mv > 0
          ? `Vencido hace ${mv}m ${sv}s`
          : `Vencido hace ${sv}s`;
      return { vencido: true, dias: 0, horas: 0, minutos: 0, segundos: 0, texto: txt };
    }

    if (dias > 0) return { vencido: false, dias, horas, minutos, segundos, texto: `Vence en ${dias}d ${horas}h` };
    if (horas > 0) return { vencido: false, dias, horas, minutos, segundos, texto: `Vence en ${horas}h ${minutos}m` };
    if (minutos > 0) return { vencido: false, dias, horas, minutos, segundos, texto: `Vence en ${minutos}m ${segundos}s` };
    return { vencido: false, dias: 0, horas: 0, minutos: 0, segundos: totalSeg, texto: `Vence en ${totalSeg}s` };
  }, [detalle?.fechaLimiteConformidad, ahoraMs]);

  // EFDS-1737 / RF-INF-008: Sincronización inmediata y suave al vencer el plazo
  // Si la solicitud está en COMPLETADA y el tiempo expira, consultar silenciosamente al backend cada 2.5s
  // y notificar al componente padre una sola vez cuando el estado en el backend cambie efectivamente a CERRADA_SIN_RESPUESTA.
  useEffect(() => {
    if (!open || !idSolicitud || detalle?.estado !== 'COMPLETADA') return;
    if (!countdownConformidad?.vencido) return;

    let cancelado = false;
    let yaNotificado = false;

    const chequearSincronizacion = async () => {
      try {
        const d = await infraestructuraService.getMantenimientoById(idSolicitud);
        if (cancelado || !d) return;
        setDetalle(d);
        if (d.estado !== 'COMPLETADA' && !yaNotificado) {
          yaNotificado = true;
          await onCambioExitoso?.();
        }
      } catch {
        // Silencioso; reintentará en el siguiente intervalo
      }
    };

    chequearSincronizacion();
    const poll = setInterval(chequearSincronizacion, 2500);
    return () => {
      cancelado = true;
      clearInterval(poll);
    };
  }, [open, idSolicitud, detalle?.estado, countdownConformidad?.vencido]);

  const recargarDetalleYEvidencias = async () => {
    if (!idSolicitud) return;
    try {
      const [d, evs] = await Promise.all([
        infraestructuraService.getMantenimientoById(idSolicitud),
        infraestructuraService.getEvidenciasBySolicitud(idSolicitud),
      ]);
      setDetalle(d);
      setEvidenciasEndpoint(Array.isArray(evs) ? evs : []);
    } catch {
      // ignore; keep stale
    }
  };

  const handleSeleccionarEvidenciaExtra = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setArchivosEvidenciaExtra(files);
    setErrorEvidenciaExtra('');
  };

  const handleSubirEvidenciaExtra = async () => {
    if (!idSolicitud || archivosEvidenciaExtra.length === 0) return;
    setSubiendoEvidenciaExtra(true);
    setErrorEvidenciaExtra('');
    try {
      for (let i = 0; i < archivosEvidenciaExtra.length; i++) {
        const archivo = archivosEvidenciaExtra[i];
        await infraestructuraService.uploadEvidencia(archivo, {
          idSolicitud,
          orden: evidenciasFinales.length + i + 1,
          notas: 'evidencia_adicional_actor',
        });
      }
      setArchivosEvidenciaExtra([]);
      if (inputEvidenciaExtraRef.current) inputEvidenciaExtraRef.current.value = '';
      await recargarDetalleYEvidencias();
      await onCambioExitoso?.();
      setToastModal({
        tipo: 'ok',
        texto:
          archivosEvidenciaExtra.length === 1
            ? 'Evidencia adicional cargada correctamente.'
            : `${archivosEvidenciaExtra.length} evidencias adicionales cargadas correctamente.`,
      });
    } catch (err: any) {
      const msg = err?.message || 'No se pudo cargar la evidencia adicional.';
      setErrorEvidenciaExtra(msg);
      setToastModal({ tipo: 'err', texto: msg });
    } finally {
      setSubiendoEvidenciaExtra(false);
    }
  };

  const tipoAtencionNorm = (detalle?.tipoAtencion || detalle?.tipo_atencion || '').toString().trim().toUpperCase();
  const areaRespNorm = (detalle?.areaResponsableActual || detalle?.area_responsable_actual || '').toString().trim().toUpperCase();
  const esAreaTI = (() => {
    if (!detalle) return false;
    if (['TI', 'OFICINA TI', 'TIC', 'TECNOLOGIAS', 'INFORMATICA', 'OFICINA TIC'].includes(areaRespNorm)) return true;
    if (areaRespNorm.includes('TI') && !areaRespNorm.includes('TIERRA')) return true;
    if (['TECNOLOGICA', 'TECNOLOGICO', 'ATENCION TECNOLOGICA'].includes(tipoAtencionNorm)) return true;
    return false;
  })();

  // RF-INF-013: Identifica si la solicitud corresponde a ámbito territorial regional (fuera de Bogotá)
  const esSolicitudTerritorial = useMemo(() => {
    if (!detalle) return false;
    // Si tiene CETAP asignado o nombre de CETAP, siempre es sede regional fuera de Bogotá
    if (detalle.idCetap || detalle.cetapNombre) return true;
    // Si idDireccionTerritorial es mayor a 1 (1 = Sede Central Bogotá)
    if (detalle.idDireccionTerritorial && Number(detalle.idDireccionTerritorial) > 1) return true;
    // Si el nombre territorial no es Central ni Bogotá
    if (detalle.direccionTerritorialNombre && !detalle.direccionTerritorialNombre.toUpperCase().includes('CENTRAL')) return true;
    // Si tiene ejecución territorial registrada previamente como proveedor local o personal DT
    if (detalle.ejecucionTerritorial?.modalidadEjecutorTerritorial && detalle.ejecucionTerritorial.modalidadEjecutorTerritorial !== 'CUADRILLA_CENTRAL_COMISION') return true;
    // Por defecto, si tiene idSede o pertenece a Sede Central, NO es territorial
    return false;
  }, [detalle]);

  const aprobarYAsignarHandler = async () => {
    if (!idSolicitud || !detalle) return;
    const areaTI = esAreaTI;
    const esTerritorial = esSolicitudTerritorial;
    const esProveedorLocal = esTerritorial && modalidadEjecutor === 'PROVEEDOR_LOCAL_CONTRATADO';
    const codTec = tecnicoManualSeleccionado || sugerencia?.sugerido?.codigo || '';
    if (!areaTI && !esProveedorLocal && !codTec) {
      setToastModal({ tipo: 'err', texto: 'Debes seleccionar un técnico para aprobar y asignar. Usa "Sugerir técnico" o elige uno manualmente.' });
      return;
    }
    if (esProveedorLocal && !proveedorLocalNombre.trim()) {
      setToastModal({ tipo: 'err', texto: 'Debes ingresar el nombre o razón social del contratista o proveedor local regional.' });
      return;
    }
    const tecnicoItem = !areaTI && !esProveedorLocal
      ? (tecnicosCatalogo.find((t) => t.codigo === codTec) ?? sugerencia?.sugerido ?? null)
      : null;
    const idTecnicoAsignado = tecnicoItem?.metadata?.idUserAuth ?? tecnicoItem?.id_user_auth ?? null;

    setEjecutandoAprobar(true);
    try {
      const payload: any = {
        tecnicoCodigo: areaTI || esProveedorLocal ? undefined : codTec,
        idTecnicoAsignado: areaTI || esProveedorLocal ? undefined : (idTecnicoAsignado || undefined),
        observaciones: aprobacionObservaciones.trim() || undefined,
        clasificacionMantenimiento,
        requiereContratacion: clasificacionMantenimiento === 'MAYOR' || requiereContratacion,
        modalidadEjecutorTerritorial: esTerritorial ? modalidadEjecutor : undefined,
        proveedorLocalNombre: esProveedorLocal ? proveedorLocalNombre.trim() : undefined,
        proveedorLocalNit: esProveedorLocal ? proveedorLocalNit.trim() : undefined,
        ordenCompraContratoLocal: esProveedorLocal ? ordenCompraContratoLocal.trim() : undefined,
      };
      const res: any = await infraestructuraService.aprobarYAsignar(idSolicitud, payload);
      if (res && typeof res === 'object' && (res.idSolicitud || res.estado)) setDetalle(res);
      if (res?.__meta?.warning) {
        setToastModal({ tipo: 'warn', texto: res.__meta.warning });
      } else {
        if (areaTI) {
          setToastModal({ tipo: 'ok', texto: 'Solicitud TECNOLÓGICA APROBADA. Confirmación de recepción enviada a Oficina TI.' });
        } else {
          const nombre = res?.responsableAsignado || (esProveedorLocal ? proveedorLocalNombre : (tecnicoItem?.nombre || codTec));
          setToastModal({ tipo: 'ok', texto: `Solicitud APROBADA y ASIGNADA a ${nombre}. Estado actualizado.` });
        }
      }
      setTecnicoManualSeleccionado('');
      setSugerencia(null);
      setAprobacionObservaciones('');
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setToastModal({ tipo: 'err', texto: err?.message || 'No se pudo aprobar la solicitud. Verifica permisos.' });
    } finally {
      setEjecutandoAprobar(false);
    }
  };

  const abrirModalRechazo = () => {
    setRechazoMotivo('');
    setRechazoObservaciones('');
    setErrorRechazo('');
    setMostrarModalRechazar(true);
  };

  const confirmarRechazoHandler = async () => {
    const motivo = rechazoMotivo.trim();
    if (motivo.length < 10) {
      setErrorRechazo('El motivo de rechazo debe tener al menos 10 caracteres.');
      return;
    }
    if (!idSolicitud) return;
    setEjecutandoRechazo(true);
    setErrorRechazo('');
    try {
      await infraestructuraService.rechazarSolicitud(idSolicitud, {
        motivo,
        observaciones: rechazoObservaciones.trim() || undefined,
      });
      const areaTI = esAreaTI;
      if (areaTI) {
        setToastModal({ tipo: 'ok', texto: 'Remisión TI RECHAZADA. La solicitud retorna a la bandeja UMI para correcciones. El motivo queda registrado.' });
      } else {
        setToastModal({ tipo: 'ok', texto: 'Solicitud RECHAZADA. El motivo es visible para el solicitante.' });
      }
      setMostrarModalRechazar(false);
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setErrorRechazo(err?.message || 'No se pudo rechazar la solicitud. Intenta nuevamente.');
    } finally {
      setEjecutandoRechazo(false);
    }
  };

  const abrirModalRedistribucion = () => {
    const cod = tecnicoManualSeleccionado || sugerencia?.sugerido?.codigo || '';
    setRedistTecnicoCodigo(cod);
    setRedistMotivo('');
    setRedistObservaciones('');
    setErrorRedist('');
    setMostrarModalRedistribuir(true);
  };

  const confirmarRedistribucionHandler = async () => {
    if (!idSolicitud) return;
    const cod = redistTecnicoCodigo.trim();
    if (!cod) {
      setErrorRedist('Debes seleccionar un técnico de destino para la redistribución.');
      return;
    }
    const tecnicoItem = (tecnicosCatalogo.find((t) => t.codigo === cod) ?? sugerencia?.sugerido ?? null);
    const idTecnicoAsignado = tecnicoItem?.metadata?.idUserAuth ?? tecnicoItem?.id_user_auth ?? null;

    setEjecutandoRedist(true);
    setErrorRedist('');
    try {
      const res: any = await infraestructuraService.redistribuirAsignacion(idSolicitud, {
        tecnicoCodigo: cod,
        idTecnicoAsignado: idTecnicoAsignado || undefined,
        motivoRedistribucion: redistMotivo.trim() || undefined,
        observaciones: redistObservaciones.trim() || undefined,
      });
      if (res && typeof res === 'object' && (res.idSolicitud || res.estado)) setDetalle(res);
      if (res?.__meta?.warning) {
        setToastModal({ tipo: 'warn', texto: res.__meta.warning });
      } else {
        const nombre = res?.responsableAsignado || tecnicoItem?.nombre || cod;
        setToastModal({ tipo: 'ok', texto: `Solicitud REDISTRIBUIDA a ${nombre}.` });
      }
      setMostrarModalRedistribuir(false);
      setTecnicoManualSeleccionado('');
      setSugerencia(null);
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setErrorRedist(err?.message || 'No se pudo redistribuir la solicitud. Intenta nuevamente.');
    } finally {
      setEjecutandoRedist(false);
    }
  };


  const historicoTramitesContractuales = useMemo(() => {
    const asigs = Array.isArray((detalle as any)?.asignaciones) ? (detalle as any).asignaciones : [];
    return asigs
      .filter((a: any) => a.accion === 'VINCULACION_TRAMITE_CONTRACTUAL')
      .map((entry: any) => ({
        ...entry,
        parsed: parseJsonSeguro(entry.observaciones) || {},
      }))
      .reverse();
  }, [detalle]);

  const ultimoTramiteContractual = useMemo(() => {
    return historicoTramitesContractuales[0] || null;
  }, [historicoTramitesContractuales]);

  const handleGuardarTramiteContractual = async () => {
    if (!idSolicitud) return;
    setEnviandoTramiteContractual(true);
    setErrorTramiteContractual('');
    try {
      let anexoUrl: string | undefined;
      let anexoNombre: string | undefined;

      if (archivoAnexoContrato) {
        try {
          const ev = await infraestructuraService.uploadEvidencia(archivoAnexoContrato, {
            idSolicitud,
            notas: 'anexo_contractual',
          });
          anexoUrl = ev.urlPresigned || ev.urlPublica;
          anexoNombre = ev.nombreOriginal || archivoAnexoContrato.name;
        } catch {
          setErrorTramiteContractual('No se pudo subir el archivo de anexo. Revisa el tamaño o formato.');
          setEnviandoTramiteContractual(false);
          return;
        }
      }

      const proc = procesoContractualInput.trim();
      const presNum = presupuestoContratoInput.trim() ? Number(presupuestoContratoInput.replace(/[^0-9]/g, '')) : undefined;
      await infraestructuraService.vincularTramiteContractual(idSolicitud, {
        procesoContractual: proc || undefined,
        radicadoOrfeo: radicadoOrfeoInput.trim() || undefined,
        presupuestoEstimadoCop: presNum && presNum > 0 ? presNum : undefined,
        observaciones: observacionesContratoInput.trim() || undefined,
        anexoNombre,
        anexoUrl,
      });

      setMostrarModalTramiteContractual(false);
      setArchivoAnexoContrato(null);
      setProcesoContractualInput('');
      setRadicadoOrfeoInput('');
      setPresupuestoContratoInput('');
      setObservacionesContratoInput('');
      setToastModal({ tipo: 'ok', texto: 'Registro agregado exitosamente a la traza contractual.' });
      if (onCambioExitoso) await onCambioExitoso();
      const actualizado = await infraestructuraService.getMantenimientoById(idSolicitud);
      setDetalle(actualizado);
    } catch (err: any) {
      setErrorTramiteContractual(err?.message || 'Error al guardar el registro contractual.');
    } finally {
      setEnviandoTramiteContractual(false);
    }
  };
  const registrarRevisionVoBoHandler = async () => {
    if (!idSolicitud || !detalle) return;
    if (!revisionObservacionesInput.trim() || revisionObservacionesInput.trim().length < 5) {
      setErrorRevisionVoBo('Debe ingresar un concepto u observaciones técnicas de al menos 5 caracteres.');
      return;
    }
    setEjecutandoRevisionVoBo(true);
    setErrorRevisionVoBo('');
    try {
      await infraestructuraService.registrarRevisionVoBo(idSolicitud, {
        concepto: revisionConcepto,
        observaciones: revisionObservacionesInput.trim(),
      });
      setToastModal({
        tipo: 'ok',
        texto: revisionConcepto === 'FAVORABLE'
          ? 'Concepto Técnico FAVORABLE registrado exitosamente.'
          : 'Concepto Técnico CON OBSERVACIONES registrado.',
      });
      setMostrarModalRevisionVoBo(false);
      setRevisionObservacionesInput('');
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setErrorRevisionVoBo(err?.message || 'Error al registrar la revisión técnica.');
    } finally {
      setEjecutandoRevisionVoBo(false);
    }
  };

  const registrarVoBoHandler = async () => {
    if (!idSolicitud || !detalle) return;
    if (!voboDecision && (!voboObservacionesInput.trim() || voboObservacionesInput.trim().length < 5)) {
      setErrorVoBo('Debe ingresar el motivo / observaciones del rechazo u observaciones del Visto Bueno (mínimo 5 caracteres).');
      return;
    }
    setEjecutandoVoBo(true);
    setErrorVoBo('');
    try {
      let anexoUrl: string | undefined;
      let anexoNombre: string | undefined;

      if (archivoAnexoVoBo) {
        try {
          const ev = await infraestructuraService.uploadEvidencia(archivoAnexoVoBo, {
            idSolicitud,
            notas: 'anexo_vobo',
          });
          anexoUrl = ev.urlPresigned || ev.urlPublica;
          anexoNombre = ev.nombreOriginal || archivoAnexoVoBo.name;
        } catch {
          setErrorVoBo('No se pudo subir el soporte documental del VoBo. Revisa el tamaño o formato del archivo.');
          setEjecutandoVoBo(false);
          return;
        }
      }

      const res = await infraestructuraService.registrarVoBo(idSolicitud, {
        aprobado: voboDecision,
        voboAprobado: voboDecision,
        observaciones: voboObservacionesInput.trim() || undefined,
        voboObservaciones: voboObservacionesInput.trim() || undefined,
        anexoNombre,
        anexoUrl,
      });
      if (res && typeof res === 'object' && (res.idSolicitud || res.estado)) {
        setDetalle(res);
      }
      setToastModal({
        tipo: 'ok',
        texto: voboDecision
          ? 'Visto Bueno APROBADO exitosamente. Notificación enviada al técnico asignado.'
          : 'Visto Bueno REGISTRADO CON OBSERVACIONES. Notificación enviada al técnico asignado.',
      });
      setArchivoAnexoVoBo(null);
      setMostrarModalVoBo(false);
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setErrorVoBo(err?.message || 'No se pudo registrar el Visto Bueno.');
    } finally {
      setEjecutandoVoBo(false);
    }
  };

  const registrarVoBoCierreDtHandler = async () => {
    if (!idSolicitud || !detalle) return;
    if (!voboCierreDtDecision && (!voboCierreDtObservaciones.trim() || voboCierreDtObservaciones.trim().length < 5)) {
      setErrorVoBoCierreDt('Debe ingresar las observaciones de la Dirección Territorial (mínimo 5 caracteres).');
      return;
    }
    setEnviandoVoBoCierreDt(true);
    setErrorVoBoCierreDt('');
    try {
      await infraestructuraService.registrarVoBoCierreDt(idSolicitud, {
        aprobado: voboCierreDtDecision,
        voboCierreDtAprobado: voboCierreDtDecision,
        observaciones: voboCierreDtObservaciones.trim() || undefined,
        voboCierreDtObservaciones: voboCierreDtObservaciones.trim() || undefined,
      });
      setToastModal({
        tipo: 'ok',
        texto: voboCierreDtDecision
          ? 'VoBo de Cierre Técnico Territorial emitido como Aprobado.'
          : 'VoBo de Cierre Técnico Territorial registrado con observaciones.',
      });
      setMostrarModalVoBoCierreDt(false);
      await recargarDetalle();
      await onCambioExitoso?.();
    } catch (err: any) {
      setErrorVoBoCierreDt(err?.message || 'No se pudo registrar el VoBo de Cierre Territorial.');
    } finally {
      setEnviandoVoBoCierreDt(false);
    }
  };

  const renderIcono = (iconName?: string, size: number = 16, fallbackKey?: string) => {
    const key = (iconName || fallbackKey || 'clock').toLowerCase();
    const Comp = LUCIDE_ICON_MAP[key] || Clock;
    return <Comp style={{ width: size, height: size }} />;
  };

  const iconoEstado = (estado: string, size: number = 16) => {
    const it = mapEstado.get((estado || '').toUpperCase());
    return renderIcono(it?.metadata?.icon, size, 'clock');
  };

  const renderThumbnailEvidencia = (e: SolicitudEvidencia) => {
    const esImagen = !!e.mimeType && e.mimeType.startsWith('image/');
    const esPdf = !!e.mimeType && e.mimeType === 'application/pdf';
    const url = e.urlPresigned || e.urlPublica || '#';
    if (esImagen) {
      return (
        <a
          key={e.idEvidencia}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative block rounded-2xl overflow-hidden border border-slate-200 bg-white aspect-square hover:ring-2 hover:ring-amber-400/60 transition-all shadow-sm hover:shadow-md"
          title={e.nombreOriginal}
        >
          <img
            src={url}
            alt={e.nombreOriginal}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(ev) => {
              const img = ev.currentTarget;
              if (e.urlPublica && img.src !== e.urlPublica && e.urlPresigned !== e.urlPublica) {
                img.src = e.urlPublica;
                return;
              }
              const container = img.parentElement;
              if (!container) return;
              const fallback = document.createElement('div');
              fallback.className = 'absolute inset-0 flex flex-col items-center justify-center bg-slate-100 text-slate-500 gap-1.5';
              fallback.innerHTML = `
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-9 h-9 text-slate-400"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                <div class="text-[10px] font-bold px-2 text-center truncate w-full">${(e.nombreOriginal || 'imagen').replace(/[\"'<>]/g, ' ').slice(0, 22)}</div>
              `;
              img.replaceWith(fallback);
            }}
          />
          <div className="absolute bottom-0 left-0 right-0 px-2 py-1.5 bg-gradient-to-t from-black/75 to-transparent text-white text-[10px] font-semibold truncate">
            {e.nombreOriginal}
          </div>
        </a>
      );
    }
    const IconComp = esPdf ? FileText : Image;
    return (
      <a
        key={e.idEvidencia}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-amber-300 hover:shadow-sm transition-all text-center"
        title={e.nombreOriginal}
      >
        <IconComp className={`w-10 h-10 ${esPdf ? 'text-rose-500' : 'text-slate-500'}`} />
        <div className="text-[11px] font-semibold text-slate-700 line-clamp-2 leading-tight w-full break-words">
          {e.nombreOriginal}
        </div>
        <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
          <Download className="w-3 h-3" />
          {formatearTamano(e.tamanoBytes)}
        </div>
      </a>
    );
  };

  const renderEvidencias = () => {
    if (cargando) {
      return (
        <div className="flex items-center justify-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando evidencias adjuntas...
        </div>
      );
    }
    const total = evidenciasFinales?.length || 0;
    if (total === 0) {
      return (
        <div className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300">
          No hay evidencias adjuntas registradas para esta solicitud
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {evidenciasAgrupadas.map((grupo) => {
          if (!grupo.items || grupo.items.length === 0) return null;
          const Icono = grupo.icon;
          const abierto = !!evAbierto[grupo.key];
          return (
            <div key={grupo.key} className="rounded-2xl border border-slate-200 bg-slate-50/40 overflow-hidden">
              <button
                type="button"
                onClick={() => setEvAbierto((prev) => ({ ...prev, [grupo.key]: !prev[grupo.key] }))}
                className="w-full flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-100/70 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-xl flex items-center justify-center border ${grupo.claseBadge}`}>
                    <Icono className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-slate-700">
                    {grupo.label}
                  </span>
                  <span className={`text-[10px] font-black rounded-full px-2.5 py-0.5 border ${grupo.claseBadge}`}>
                    {grupo.items.length}
                  </span>
                </div>
                {abierto ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>
              {abierto && (
                <div className="px-4 pb-4 pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {grupo.items.map((e) => renderThumbnailEvidencia(e))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // ---------------------------------------------------------------------------
  // EFDS-1735 RF-INF-006: Handlers valoración e insumos
  // ---------------------------------------------------------------------------
  const handleIniciarEjecucionDirecta = async () => {
    if (!detalle || !idSolicitud) return;
    setEjecutandoInicioDirecto(true);
    setToastModal(null);
    try {
      const actualizado = await infraestructuraService.iniciarEjecucionDirecta(idSolicitud);
      setDetalle(actualizado);
      if (onCambioExitoso) await onCambioExitoso();
      setToastModal({ tipo: 'ok', texto: 'Solicitud pasó a En ejecución (sin valoración previa).' });
    } catch (err: any) {
      setToastModal({ tipo: 'err', texto: err?.message || 'Error al iniciar ejecución directa.' });
    } finally {
      setEjecutandoInicioDirecto(false);
    }
  };

  const [iniciandoValoracion, setIniciandoValoracion] = useState(false);

  const handleIniciarValoracionEnCampo = async () => {
    if (!detalle || !idSolicitud) return;
    setIniciandoValoracion(true);
    setToastModal(null);
    try {
      const res = await infraestructuraService.iniciarValoracion(idSolicitud, {});
      if (res?.solicitud) {
        setDetalle(res.solicitud);
      }
      if (res?.valoracion?.idValoracion) {
        setIdValoracionAbierta(res.valoracion.idValoracion);
        setIdValoracionSeleccionada(res.valoracion.idValoracion);
      }
      if (idSolicitud) {
        const lista = await infraestructuraService.listarValoracionesPorSolicitud(idSolicitud);
        setValoraciones(lista);
      }
      if (onCambioExitoso) await onCambioExitoso();
      setToastModal({
        tipo: 'ok',
        texto: 'Solicitud pasó a En campo - Valoración técnica. Diagnóstico en curso.',
      });
      setForzarEditableValoracion(true);
      setMostrarDetalleValoracion(true);
    } catch (err: any) {
      setToastModal({ tipo: 'err', texto: err?.message || 'Error al iniciar valoración en campo.' });
    } finally {
      setIniciandoValoracion(false);
    }
  };

  const handleAbrirValoracionExistente = (v: SolicitudValoracion) => {
    setForzarEditableValoracion(false);
    setIdValoracionSeleccionada(v.idValoracion);
    setMostrarDetalleValoracion(true);
  };

  const handleValoracionSaved = async (r: { solicitud: SolicitudMantenimiento; valoracion: SolicitudValoracion }) => {
    setDetalle(r.solicitud);
    setForzarEditableValoracion(false);
    if (idSolicitud) {
      const lista = await infraestructuraService.listarValoracionesPorSolicitud(idSolicitud);
      setValoraciones(lista);
      const abierta = lista.find((x) => !x.estadoAlFinalizar && !x.fechaFinValoracion);
      setIdValoracionAbierta(abierta?.idValoracion || null);
    }
    setIdValoracionSeleccionada(null);
  };

  const abrirConfirmarRecepcion = () => {
    setRecepcionObservaciones('');
    setErrorRecepcion('');
    setMostrarModalConfirmarRecepcion(true);
  };

  const handleConfirmarRecepcion = async () => {
    if (!idSolicitud) return;
    setErrorRecepcion('');
    setEjecutandoRecepcion(true);
    try {
      const actualizado = await infraestructuraService.confirmarRecepcionInsumos(idSolicitud, {
        observaciones: recepcionObservaciones.trim() || undefined,
      });
      setDetalle(actualizado);
      setMostrarModalConfirmarRecepcion(false);
      setToastModal({ tipo: 'ok', texto: 'Recepción de materiales confirmada. Solicitud pasó a En ejecución.' });
    } catch (err: any) {
      setErrorRecepcion(err?.message || 'Error al confirmar recepción.');
    } finally {
      setEjecutandoRecepcion(false);
    }
  };

  const abrirModalVerificarInsumos = () => {
    setErrorVerifInsumos('');
    if (ultimaRecepcionInsumosTecnico) {
      setVerifResultado(
        ['COMPLETA', 'PARCIAL', 'OBSERVADA'].includes(ultimaRecepcionInsumosTecnico.resultado)
          ? (ultimaRecepcionInsumosTecnico.resultado as any)
          : 'COMPLETA',
      );
      setVerifObservaciones(ultimaRecepcionInsumosTecnico.observaciones || '');
    } else {
      setVerifResultado('COMPLETA');
      setVerifObservaciones('');
    }
    setMostrarModalVerificarInsumos(true);
  };

  const handleGuardarVerifInsumos = async () => {
    if (!idSolicitud) return;
    setErrorVerifInsumos('');
    setEnviandoVerifInsumos(true);
    try {
      const actualizado = await infraestructuraService.registrarRecepcionInsumosTecnico(idSolicitud, {
        resultado: verifResultado,
        observaciones: verifObservaciones.trim() || undefined,
      });
      if (actualizado) {
        setDetalle(actualizado);
      }
      await recargarDetalle();
      setMostrarModalVerificarInsumos(false);
      setToastModal({ tipo: 'ok', texto: `Recepción técnica de insumos registrada como ${verifResultado} y asentada en el histórico.` });
      if (onCambioExitoso) {
        await onCambioExitoso();
      }
    } catch (err: any) {
      setErrorVerifInsumos(err?.message || 'Error al guardar la verificación técnica de insumos.');
    } finally {
      setEnviandoVerifInsumos(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Helpers permisos EFDS-1735: decidir qué botones renderizar según estado
  // ---------------------------------------------------------------------------
  const estadoActual = (detalle?.estado || '').toUpperCase();

  const esCerradaPorFaltaInsumos = useMemo(() => {
    const est = String(detalle?.estado || '').toUpperCase();
    if (est !== 'CERRADA_SIN_ATENCION') return false;
    const mot = String(detalle?.motivoRechazo || '').toLowerCase();
    if (mot.includes('insumo') || mot.includes('1735') || mot.includes('material')) return true;
    if (Array.isArray(detalle?.asignaciones)) {
      return detalle.asignaciones.some((a: any) => a?.accion === 'CIERRE_POR_FALTA_DE_INSUMOS');
    }
    return true;
  }, [detalle?.estado, detalle?.motivoRechazo, detalle?.asignaciones]);

  const esCerradaSinRespuesta = useMemo(() => {
    return String(detalle?.estado || '').toUpperCase() === 'CERRADA_SIN_RESPUESTA';
  }, [detalle?.estado]);

  const trazaCierreInsumos = useMemo(() => {
    if (!esCerradaPorFaltaInsumos) return null;
    const asigs = Array.isArray(detalle?.asignaciones) ? detalle!.asignaciones : [];
    return [...asigs].reverse().find((a: any) => a?.accion === 'CIERRE_POR_FALTA_DE_INSUMOS') || null;
  }, [esCerradaPorFaltaInsumos, detalle?.asignaciones]);
  // Estados pre-aprobación y finales declarados a nivel de módulo
  const sesionUmi = useMemo(() => obtenerSesionUMI(), []);
  const sesionUmiDetalle = sesionUmi;
  const tienePerm = (codigo: string) => hasPerm(sesionUmiDetalle, codigo);
  const rolesNormConformidad = useMemo(() => {
    const raw = (sesionUmi?.roles ?? []) as unknown as Array<any>;
    const set = new Set<string>();
    for (const r of raw) {
      if (!r) continue;
      if (typeof r === 'string') {
        const n = r.trim().toUpperCase();
        if (n) set.add(n);
      } else if (typeof r === 'object') {
        const c = r.code || r.codigo || r.role || r.rol || r.name;
        if (typeof c === 'string') {
          const n = c.trim().toUpperCase();
          if (n) set.add(n);
        }
      }
    }
    return set;
  }, [sesionUmi]);

  const puedeAprobarAsignarUMI =
    detalle &&
    !esAreaTI &&
    ESTADOS_PRE_APROBACION_UMI.includes(estadoActual) &&
    (tienePerm('infraestructura.solicitud.assign') || tienePerm('infraestructura.solicitud.reject'));
  const puedeAprobarRemisionTI =
    detalle &&
    esAreaTI &&
    ESTADOS_PRE_APROBACION_TI.includes(estadoActual) &&
    (tienePerm('infraestructura.solicitud.forward_ti') || tienePerm('infraestructura.solicitud.assign'));
  const puedeRechazarUMI =
    detalle &&
    !esAreaTI &&
    ESTADOS_PRE_APROBACION_UMI.includes(estadoActual) &&
    tienePerm('infraestructura.solicitud.reject');
  const puedeRechazarRemisionTI =
    detalle &&
    esAreaTI &&
    ESTADOS_PRE_APROBACION_TI.includes(estadoActual) &&
    tienePerm('infraestructura.solicitud.reject');
  const puedeRedistribuir =
    detalle &&
    !esAreaTI &&
    ['ASIGNADA', 'ESCALADA_GIM'].includes(estadoActual) &&
    tienePerm('infraestructura.solicitud.redistribute');

  // Visibilidad caja Motor sugerencia + reasignación manual (EFDS-1734 / 1735 / 1736):
  // Sólo tiene sentido durante aprobación inicial (RECIBIDA/PENDIENTE...) NUNCA cuando ASIGNADA.
  // Cuando ASIGNADA, para cambiar el técnico P2 usa "Redistribuir" (modal independiente).
  const puedeVerMotorAsignacion = !!(
    tienePerm('infraestructura.solicitud.assign') ||
    tienePerm('infraestructura.solicitud.redistribute') ||
    tienePerm('infraestructura.solicitud.forward_ti') ||
    tienePerm('infraestructura.solicitud.edit')
  ) && (puedeAprobarAsignarUMI);

  // Iniciar Ejecución Directa / Registrar Valoración Previa (ASIGNADA / EN_CAMPO_VALORACION):
  // SOLO PARA TÉCNICOS (cierre_tecnico o execute_assigned). NUNCA P2 Analista Asignador
  // (él asigna, nunca valora ni ejecuta en campo - ERS L70)
  // NUNCA SOLICITANTE P1.
  const puedeIniciarEjecOValoracion =
    detalle &&
    !esAreaTI &&
    ['ASIGNADA', 'ESCALADA_GIM', 'EN_CAMPO_VALORACION', 'EN_VALORACION'].includes(estadoActual) &&
    (
      tienePerm('infraestructura.solicitud.cierre_tecnico') ||
      tienePerm('infraestructura.solicitud.close_with_evidence') ||
      tienePerm('infraestructura.solicitud.execute_assigned') ||
      rolesNormConformidad.has('COORDINADOR_ADMINISTRATIVO_DT')
    );

  const esMantenimientoMayor = Boolean(
    String(detalle?.clasificacionMantenimiento || '').toUpperCase() === 'MAYOR' ||
    clasificacionMantenimiento === 'MAYOR'
  );
  // Filtrado para modal de redistribución (EFDS-2353/2354 / EFDS-1733)
  const tecnicosRedistFiltrados = useMemo(() => {
    if (!Array.isArray(tecnicosCatalogo)) return [];
    if (esCategoriaElectricas48) {
      const elecList = tecnicosCatalogo.filter((t) => {
        const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
        const cod = String(t.codigo || '').toUpperCase();
        const espList = Array.isArray(t.metadata?.especialidades) ? t.metadata.especialidades : [];
        return (
          rol === 'P3' ||
          rol === 'TECNICO_ELECTRICO_ESPECIALIZADO' ||
          cod.includes('P3') ||
          espList.includes('CS_002') ||
          cod.startsWith('TEC-ELEC') ||
          cod.startsWith('TEC-ELC')
        );
      });
      return elecList.length > 0 ? elecList : tecnicosCatalogo;
    }
    if (esMantenimientoMayor) {
      const mayorList = tecnicosCatalogo.filter((t) => {
        const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
        const cod = String(t.codigo || '').toUpperCase();
        return rol === 'P5' || rol === 'P3' || cod.includes('P5') || cod.includes('P3');
      });
      return mayorList.length > 0 ? mayorList : tecnicosCatalogo;
    }
    const menorList = tecnicosCatalogo.filter((t) => {
      const rol = String(t.metadata?.roleCod || t.roleCod || '').toUpperCase();
      const cod = String(t.codigo || '').toUpperCase();
      const esP5 = rol === 'P5' || rol === 'COORDINADOR_INFRAESTRUCTURA' || cod.includes('P5');
      if (esP5) return false;
      return (
        rol === 'P3' ||
        rol === 'P4' ||
        rol === 'TECNICO_ELECTRICO_ESPECIALIZADO' ||
        rol === 'TECNICO_UMI_MULTIPROPOSITO' ||
        cod.includes('P3') ||
        cod.includes('P4')
      );
    });
    return menorList.length > 0 ? menorList : tecnicosCatalogo;
  }, [tecnicosCatalogo, esMantenimientoMayor, esCategoriaElectricas48]);

  const puedeConfirmarRecepcionMateriales =
    detalle && estadoActual === 'EN_ESPERA_DE_INSUMOS' &&
    (tienePerm('infraestructura.solicitud.assign') || tienePerm('infraestructura.view_all') || tienePerm('infraestructura.solicitud.execute_assigned') || tienePerm('infraestructura.solicitud.cierre_tecnico'));
  // (EFDS-1735 AC-10, AC-12, AC-13) - quien puede confirmar recepcion materiales:
  // 1) P2/P5/P7 Assign / View_all (Encargado / Admin Funcional / Calidad) - principal ERS
  // 2) Tecnico con rol cierre_tecnico / execute_assigned (casos bodega entrega directa, frecuente ESAP) - UX pragmático
  // 3) SUPER_ADMIN via hasPerm bypass
  // 4) SOLICITANTE P1 NUNCA (no cae en ningun permiso arriba)
  // La validación real de "si el técnico es el asignado" la hace el backend (403 si no corresponde).
  // El frontend solo separa quién ve el botón para no confundir.
  const puedeConfirmarRecepcionMaterialesFinal = puedeConfirmarRecepcionMateriales && !esMantenimientoMayor;

  const puedeIniciarEjecOValoracionAsignado =
    detalle &&
    detalle.areaResponsableActual?.toUpperCase() !== 'TI' &&
    estadoActual === 'ASIGNADA' &&
    puedeIniciarEjecOValoracion;

  // EFDS-1737 RF-INF-008 helpers conformidad
  // EFDS-1740 RF-INF-011: cierre brecha1 FE usa hasPerm alineado a BE, no literales
  // ---------------------------------------------------------------------------
  // EFDS-1737 L17 + CP-05 + CP-10/11: actor conformidad = (a) SOLICITANTE ORIGINAL match exacto, OR (b) SUPER_ADMIN / ADMIN_FUNCIONAL bypass.
  // NUNCA P2 (assign), NUNCA P3/P4 TECNICOS, NUNCA P7 CALIDAD. Guardia UI = backend hace 403 real.
  const esSolicitanteOriginalDeEstaSolicitud = useMemo(() => {
    if (!detalle) return false;
    const userIdActual = String(sesionUmi.userId || '').trim().toLowerCase();
    const emailActual = String(sesionUmi.email || '').trim().toLowerCase();
    const sUserId = String((detalle as any).usuarioSolicitanteId || '').trim().toLowerCase();
    const sEmail = String((detalle as any).usuarioSolicitanteEmail || (detalle as any).solicitanteEmail || '').trim().toLowerCase();
    if (userIdActual && sUserId && userIdActual === sUserId) return true;
    if (emailActual && sEmail && emailActual === sEmail) return true;
    return false;
  }, [detalle, sesionUmi]);
  const esBypassConformidadValido = !!(sesionUmi && (
    rolesNormConformidad.has('SUPER_ADMIN') ||
    rolesNormConformidad.has('ADMINISTRADOR_FUNCIONAL') ||
    rolesNormConformidad.has('ADMINISTRADOR_FUNCIONAL_INFRA')
  ));
  const esAdminFuncionalInfra = !!(sesionUmi && (
    rolesNormConformidad.has('SUPER_ADMIN') ||
    rolesNormConformidad.has('ADMINISTRADOR_FUNCIONAL_INFRA') ||
    rolesNormConformidad.has('ADMINISTRADOR_FUNCIONAL') ||
    rolesNormConformidad.has('COORDINADOR_INFRAESTRUCTURA') ||
    rolesNormConformidad.has('P5')
  ));

  const esResponsableTecnicoAsignado = useMemo(() => {
    if (!detalle || !sesionUmi) return false;
    const userId = String(sesionUmi.userId || '').trim().toLowerCase();
    const idTecnico = String((detalle as any).idTecnicoAsignado || '').trim().toLowerCase();
    if (userId && idTecnico && userId === idTecnico) return true;
    const email = String(sesionUmi.email || '').trim().toLowerCase();
    const responsable = String(detalle.responsableAsignado || '').trim().toLowerCase();
    if (email && responsable && responsable.includes(email)) return true;
    return false;
  }, [detalle, sesionUmi]);
  const esUsuarioSolicitanteConforme = !!(detalle && (esSolicitanteOriginalDeEstaSolicitud || esBypassConformidadValido));
  const puedeAdjuntarEvidenciaAdicional = !!(
    detalle &&
    idSolicitud &&
    (
      esSolicitanteOriginalDeEstaSolicitud ||
      tienePerm('infraestructura.solicitud.assign')
    )
  );
  const tieneRemisionesRegistradas = remisiones.length > 0;
  const tieneValoracionesRegistradas = valoraciones.length > 0;
  const tieneHistoricoAsignaciones =
    Array.isArray((detalle as any)?.asignaciones) && (detalle as any).asignaciones.length > 0;
  const mostrarSeccionRemisiones = tieneRemisionesRegistradas;
  const mostrarSeccionValoraciones = tieneValoracionesRegistradas;
  const mostrarSeccionHistorico = tieneHistoricoAsignaciones;

  const mostrarCardVoBo = Boolean(
    detalle &&
    !esAreaTI &&
    (
      detalle.voboFecha ||
      detalle.requiereVoBo ||
      (esMantenimientoMayor && !ESTADOS_PRE_APROBACION_UMI.includes(estadoActual)) ||
      (tieneValoracionesRegistradas && !ESTADOS_PRE_APROBACION_UMI.includes(estadoActual))
    )
  );

    const puedeEmitirVoBo = Boolean(
    detalle &&
    !esAreaTI &&
    !ESTADOS_PRE_APROBACION_UMI.includes(estadoActual) &&
    (
      esAdminFuncionalInfra ||
      rolesNormConformidad.has('SUPER_ADMIN') ||
      rolesNormConformidad.has('COORDINADOR_INFRAESTRUCTURA') ||
      rolesNormConformidad.has('P5')
    )
  );

  const puedeEmitirVoBoCierreDt = useMemo(() => {
    if (!detalle) return false;
    if (!esSolicitudTerritorial && !detalle.ejecucionTerritorial?.voboCierreDtFecha) return false;
    if (esSolicitanteOriginalDeEstaSolicitud) return false;

    const esCentralAsignador = Boolean(
      tienePerm('infraestructura.solicitud.assign') ||
      tienePerm('infraestructura.solicitud.approve') ||
      tienePerm('infraestructura.admin') ||
      esAdminFuncionalInfra ||
      rolesNormConformidad.has('COORDINADOR_INFRAESTRUCTURA') ||
      rolesNormConformidad.has('P5') ||
      rolesNormConformidad.has('ANALISTA_ASIGNADOR_UMI') ||
      rolesNormConformidad.has('P2') ||
      rolesNormConformidad.has('SUPER_ADMIN')
    );

    const esRolTerritorial = Boolean(
      rolesNormConformidad.has('COORDINADOR_ADMINISTRATIVO_DT') ||
      rolesNormConformidad.has('COORDINADOR_TERRITORIAL') ||
      rolesNormConformidad.has('ENLACE_TERRITORIAL')
    );

    return esCentralAsignador || esRolTerritorial;
  }, [
    detalle,
    esSolicitudTerritorial,
    esSolicitanteOriginalDeEstaSolicitud,
    tienePerm,
    esAdminFuncionalInfra,
    rolesNormConformidad,
  ]);

  const ultimaRevisionTecnica = useMemo(() => {
    if (!Array.isArray((detalle as any)?.asignaciones)) return null;
    const revs = (detalle as any).asignaciones.filter(
      (a: any) => a.accion === 'VOBO_REVISION_TECNICA_FAVORABLE' || a.accion === 'VOBO_REVISION_TECNICA_OBSERVADA'
    );
    return revs.length > 0 ? revs[revs.length - 1] : null;
  }, [(detalle as any)?.asignaciones]);

  const puedeEmitirRevisionTecnica = Boolean(
    detalle &&
    !esAreaTI &&
    !ESTADOS_PRE_APROBACION_UMI.includes(estadoActual) &&
    (
      esAdminFuncionalInfra ||
      esResponsableTecnicoAsignado ||
      tienePerm('infraestructura.solicitud.cierre_tecnico') ||
      tienePerm('infraestructura.solicitud.execute_assigned') ||
      tienePerm('infraestructura.solicitud.assign') ||
      puedeAprobarAsignarUMI
    )
  );

  // EFDS-1736 helpers footer
  // Reapertura por rechazo conformidad (EFDS-1737 RF-INF-008 RECHAZADA_Y_REABIERTA):
  // Backend L2266-L2268 NUNCA borra fechaCierreTecnico (preserva auditoría del cierre #1).
  // Frontend debe rehabilitar el botón Cierre Técnico para la reapertura #n.
  const conformidadRechazadaReabierta = String((detalle as any)?.resultadoConformidad || '').trim().toUpperCase() === 'RECHAZADA_Y_REABIERTA';
  const yaCerradoTecnicamente = !!(
    (detalle?.fechaCierreTecnico || estadoActual === 'COMPLETADA' || estadoActual === 'CERRADA' || estadoActual === 'CERRADA_SIN_ATENCION')
    && !conformidadRechazadaReabierta
  );
    const voboBloqueantePendiente = Boolean(detalle?.requiereVoBo && !detalle?.voboAprobado);
const puedeCerrarTecnicamente = Boolean(
    detalle &&
    detalle.areaResponsableActual?.toUpperCase() !== 'TI' &&
    estadoActual === 'EN_PROGRESO' &&
    !yaCerradoTecnicamente &&
    !voboBloqueantePendiente &&
    !esSolicitanteOriginalDeEstaSolicitud &&
    !rolesNormConformidad.has('SOLICITANTE_INFRA') &&
    !rolesNormConformidad.has('ANALISTA_ASIGNADOR_UMI') &&
    !rolesNormConformidad.has('CONSULTA_CALIDAD_INFRA') &&
    !rolesNormConformidad.has('P1') &&
    !rolesNormConformidad.has('P2') &&
    !rolesNormConformidad.has('P7') &&
    (
      esAdminFuncionalInfra ||
      esResponsableTecnicoAsignado ||
      rolesNormConformidad.has('COORDINADOR_ADMINISTRATIVO_DT') ||
      tienePerm('infraestructura.solicitud.cierre_tecnico') ||
      tienePerm('infraestructura.solicitud.close_with_evidence')
    )
  );
  // EFDS-1736 + EFDS-1737: quien puede VER cierre técnico modal (solo lectura, no edita):
  // (a) Técnicos (ejecutaron la labor: cierre_tecnico / close_with_evidence)
  // (b) SUPER_ADMIN / P2 / P5 / P7 (view_all o reportes.gestion)
  // (c) Solicitante original P1 (tiene derecho a VER evidencia/costo del trabajo que confirmara, siempre)
  // El botón "Ver cierre técnico" es información pública de la labor realizada a efectos de conformidad.
  const puedeVerCierreTecnico = !!(
    detalle &&
    detalle.areaResponsableActual?.toUpperCase() !== 'TI' &&
    (detalle?.fechaCierreTecnico || estadoActual === 'COMPLETADA' || estadoActual === 'CERRADA' || estadoActual === 'CERRADA_SIN_ATENCION') &&
    (
      tienePerm('infraestructura.solicitud.cierre_tecnico') ||
      tienePerm('infraestructura.solicitud.close_with_evidence') ||
      tienePerm('infraestructura.view_all') ||
      tienePerm('infraestructura.reportes.gestion') ||
      esSolicitanteOriginalDeEstaSolicitud ||
      esBypassConformidadValido
    )
  );
  const puedeReenviarTI = detalle &&
    detalle.areaResponsableActual?.toUpperCase() !== 'TI' &&
    tienePerm('infraestructura.solicitud.forward_ti') &&
    ['RECIBIDA', 'EN_ANALISIS', 'PENDIENTE_CLASIFICACION', 'PENDIENTE_APROBACION', 'ASIGNADA'].includes(estadoActual);

  const puedeEditarValoracion = Boolean(
    detalle &&
    detalle.areaResponsableActual?.toUpperCase() !== 'TI' &&
    ['ASIGNADA', 'EN_CAMPO_VALORACION', 'EN_VALORACION'].includes(estadoActual) &&
    (tienePerm('infraestructura.solicitud.cierre_tecnico') || tienePerm('infraestructura.solicitud.execute_assigned'))
  );

  const valoracionesAbiertasCount = puedeEditarValoracion
    ? valoraciones.filter((v) => !v.estadoAlFinalizar && !v.fechaFinValoracion).length
    : 0;

  const ultimaRecepcionInsumosTecnico = useMemo(() => {
    const arr: any[] = Array.isArray((detalle as any)?.asignaciones) ? (detalle as any).asignaciones : [];
    const item = arr
      .slice()
      .reverse()
      .find((a) => String(a?.accion) === 'RECEPCION_INSUMOS_TECNICO');
    if (!item) return null;
    let resultado = 'COMPLETA';
    let obs = '';
    try {
      const parsed = typeof item.observaciones === 'string' ? JSON.parse(item.observaciones) : item.observaciones;
      if (parsed?.resultado) resultado = String(parsed.resultado);
      if (parsed?.observaciones) obs = String(parsed.observaciones);
    } catch {
      if (item.motivo && ['COMPLETA', 'PARCIAL', 'OBSERVADA'].includes(String(item.motivo))) {
        resultado = String(item.motivo);
      }
    }
    return {
      resultado,
      observaciones: obs,
      fecha: item.fecha,
      tecnico: item.tecnico_nombre_display || item.tecnico_codigo || 'Técnico',
    };
  }, [detalle]);

  const tieneInsumosRelevantesParaRecepcion = Boolean(
    detalle?.requiereContratacion ||
    (detalle as any)?.esperaInsumosFlag ||
    ((detalle as any)?.totalEstimadoInsumosCop && Number((detalle as any)?.totalEstimadoInsumosCop) > 0) ||
    ultimaRecepcionInsumosTecnico
  );

  const puedeRegistrarRecepcionInsumosTecnico = !esMantenimientoMayor && !voboBloqueantePendiente && tieneInsumosRelevantesParaRecepcion && !!(
    detalle &&
    detalle.areaResponsableActual?.toUpperCase() !== 'TI' &&
    estadoActual === 'EN_PROGRESO' &&
    (
      tienePerm('infraestructura.solicitud.execute_assigned') ||
      tienePerm('infraestructura.solicitud.cierre_tecnico') ||
      tienePerm('infraestructura.solicitud.assign') ||
      tienePerm('infraestructura.view_all')
    )
  );

  const usuarioEsSolicitanteOAsignador = !!(detalle && esUsuarioSolicitanteConforme);

  const puedeConfirmarConformidad =
    detalle &&
    estadoActual === 'COMPLETADA' &&
    !countdownConformidad?.vencido &&
    usuarioEsSolicitanteOAsignador;

  const mostrarBannerPendienteConformidad =
    detalle &&
    estadoActual === 'COMPLETADA' &&
    !usuarioEsSolicitanteOAsignador &&
    !!detalle.fechaLimiteConformidad;

  const resumenConformidadBadge = useMemo(() => {
    if (!detalle) return null;
    const resultado = detalle.resultadoConformidad;
    const fecha = detalle.fechaConformidad;
    if (!resultado) return null;
    if (resultado === 'CONFIRMADA') {
      return {
        cls: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
        icon: ThumbsUp,
        label: `Conformidad confirmada · ${fecha ? formatearFecha(fecha) : 'Pendiente'}`,
      };
    }
    if (resultado === 'SIN_RESPUESTA') {
      return {
        cls: 'bg-slate-100 text-slate-700 ring-slate-200',
        icon: Clock,
        label: `Cierre sin respuesta · ${fecha ? formatearFecha(fecha) : '—'}`,
      };
    }
    if (resultado === 'RECHAZADA_Y_REABIERTA') {
      return {
        cls: 'bg-amber-100 text-amber-800 ring-amber-200',
        icon: RotateCcw,
        label: `Rechazada y reabierta · ${fecha ? formatearFecha(fecha) : '—'} · ${Number(detalle.conteoReaperturasConformidad || 0)} reintento(s)`,
      };
    }
    return null;
  }, [detalle]);

  const resumenEconomico = useMemo(() => {
    if (!detalle) {
      return { valor: '—', nota: null as string | null };
    }

    const costoFinal = Number(detalle.costoFinalEfectivoCop);
    if (Number.isFinite(costoFinal) && costoFinal > 0) {
      return {
        valor: formatearDinero(costoFinal),
        nota: 'Costo final registrado',
      };
    }

    const totalEstimadoInsumos = Number(detalle.totalEstimadoInsumosCop);
    if (Number.isFinite(totalEstimadoInsumos) && totalEstimadoInsumos > 0) {
      return {
        valor: formatearDinero(totalEstimadoInsumos),
        nota: 'Estimado de materiales e insumos',
      };
    }

    const costoLegacy = Number(detalle.costoEstimado);
    if (Number.isFinite(costoLegacy) && costoLegacy > 0) {
      return {
        valor: formatearDinero(costoLegacy),
        nota: 'Costo estimado registrado',
      };
    }

    const tieneTrazaEconomica =
      !!detalle.fechaCierreTecnico ||
      !!detalle.fechaFinValoracion ||
      detalle.totalEstimadoInsumosCop != null ||
      detalle.costoFinalEfectivoCop != null ||
      (Array.isArray(detalle.asignaciones) &&
        detalle.asignaciones.some((item) =>
          ['FINALIZA_VALORACION_EN_ESPERA', 'FINALIZA_VALORACION_CON_DISPONIBLES', 'CIERRE_TECNICO', 'CIERRE_POR_FALTA_DE_INSUMOS', 'CIERRE_TECNICO_CONTRATACION_VALIDADO'].includes(
            String(item?.accion || ''),
          ),
        ));

    if (tieneTrazaEconomica) {
      return {
        valor: 'Por definir',
        nota: 'Aún no hay un monto mayor a $0 registrado',
      };
    }

    return { valor: '—', nota: null as string | null };
  }, [detalle]);

  const abrirConformidad = (modo: ModoConformidad) => {
    if (!puedeConfirmarConformidad || bloqueado) return;
    setModoConformidad(modo);
    setOpenConformidad(true);
  };

  if (!open) return null;
  const bloqueado =
    ejecutandoAprobar ||
    ejecutandoRechazo ||
    ejecutandoRedist ||
    remitirEnviando ||
    ejecutandoInicioDirecto ||
    ejecutandoRecepcion ||
    enviandoVerifInsumos;

  return (
    <>
      {detalle && idSolicitud && (
        <DetalleCierreEjecucionForm
          open={openCierre}
          onClose={() => {
            setOpenCierre(false);
            setForzarEdicionReaperturaCierre(false);
          }}
          idSolicitud={idSolicitud}
          solicitud={detalle}
          onSaved={handleCierreSaved}
          forzarModoEdicionReapertura={forzarEdicionReaperturaCierre}
        />
      )}
      {detalle && idSolicitud && (
        <DetalleConformidadForm
          open={openConformidad}
          onClose={() => setOpenConformidad(false)}
          idSolicitud={idSolicitud}
          solicitud={detalle}
          modo={modoConformidad}
          onSaved={handleConformidadSaved}
        />
      )}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: 'rgba(15, 23, 42, 0.5)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
        }}
        onClick={(e) => { if (e.target === e.currentTarget && !bloqueado) onClose(); }}
        role="dialog"
        aria-modal="true"
        aria-label={`Detalle de solicitud de mantenimiento ${detalle?.consecutivo || ''}`}
      >
        <div
          style={{
            position: 'fixed',
            top: 120,
            left: '50%',
            transform: 'translateX(-50%)',
            width: '95vw',
            maxWidth: 960,
            height: 'calc(100vh - 152px)',
            overflow: 'hidden',
          }}
        >
          <div className="relative flex flex-col bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200 h-full">

            <div
              className="px-6 sm:px-8 py-5 border-b border-slate-200 bg-white flex items-start gap-4 shrink-0"
            >
              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-black text-xl bg-slate-900 text-gray-200 px-3 py-1 rounded-lg shadow-sm">
                    {detalle?.consecutivo || cargando ? (detalle?.consecutivo || 'Cargando...') : 'Sin consecutivo'}
                  </span>
                  {detalle && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border shadow-sm ${
                        esCerradaPorFaltaInsumos
                          ? 'bg-rose-100 text-rose-900 border-rose-300'
                          : esCerradaSinRespuesta
                          ? 'bg-slate-100 text-slate-700 border-slate-300'
                          : claseEstado(detalle.estado)
                      }`}
                    >
                      {esCerradaPorFaltaInsumos ? (
                        <PackageX className="w-3 h-3 text-rose-700" />
                      ) : esCerradaSinRespuesta ? (
                        <Clock className="w-3 h-3 text-slate-600" />
                      ) : (
                        iconoEstado(detalle.estado, 13)
                      )}
                      {esCerradaPorFaltaInsumos
                        ? 'CERRADA POR FALTA DE INSUMOS'
                        : esCerradaSinRespuesta
                        ? 'CERRADA – SIN RESPUESTA'
                        : String(detalle.estado || '').toUpperCase() === 'ESCALADA_GIM'
                        ? 'ESCALADA COORDINACIÓN GIM'
                        : (detalle.estado || 'RECIBIDA')}
                    </span>
                  )}
                  {detalle && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1 rounded-full border shadow-sm ${clasePrioridad(detalle.prioridad || 'MEDIA')}`}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      {detalle.prioridad || 'MEDIA'}
                    </span>
                  )}
                  {detalle?.tipoMantenimiento && (
                    <span className="inline-block text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                      {detalle.tipoMantenimiento}
                    </span>
                  )}
                  {detalle?.tipoAtencion && (
                    <span className={`inline-block text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${detalle.tipoAtencion === 'TECNOLOGICA'
                      ? 'bg-sky-100 text-sky-800 border-sky-200'
                      : 'bg-amber-100 text-amber-800 border-amber-200'
                      }`}>
                      Atención {detalle.tipoAtencion}
                    </span>
                  )}
                  {detalle?.areaResponsableActual && (
                    (() => {
                      const b = badgeAreaResp(detalle.areaResponsableActual);
                      return (
                        <span className={`inline-block text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${b.clase}`}>
                          {b.label}
                        </span>
                      );
                    })()
                  )}
                  {Number.isInteger(detalle?.idCategoria) && (() => {
                    const cat = mapIdCategoria.get(detalle!.idCategoria as number);
                    if (!cat) return null;
                    const colorClase = cat?.metadata?.color || 'bg-indigo-100 text-indigo-800 border border-indigo-200';
                    return (
                      <span className={`inline-block text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${colorClase}`} title={cat.codigo || ''}>
                        {cat.nombre}
                      </span>
                    );
                  })()}
                  {Number.isInteger(detalle?.idSubcategoria) && (() => {
                    const sub = mapIdCategoria.get(detalle!.idSubcategoria as number);
                    if (!sub) return null;
                    return (
                      <span className="inline-block text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-slate-100 text-slate-800 border border-slate-200" title={sub.codigo || ''}>
                        Sub: {sub.nombre}
                      </span>
                    );
                  })()}
                  {detalle && Number(detalle.diasExtendidosPorInsumos || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 shadow-sm text-[11px] font-bold">
                      <AlertTriangle className="w-3 h-3" />
                      SLA extendida · +{detalle.diasExtendidosPorInsumos} d por materiales
                    </span>
                  )}
                  {detalle && detalle.esperaInsumosFlag && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-300 shadow-sm text-[11px] font-bold">
                      <PackageX className="w-3 h-3" />
                      En espera de insumos
                    </span>
                  )}
                  {(clasificacionMantenimiento || detalle?.clasificacionMantenimiento) && (
                    <span className={`inline-block text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${
                      clasificacionMantenimiento === 'MAYOR'
                        ? 'bg-purple-100 text-purple-800 border-purple-200'
                        : 'bg-teal-100 text-teal-800 border-teal-200'
                    }`}>
                      Mantenimiento {clasificacionMantenimiento === 'MAYOR' ? 'Mayor' : 'Menor'}
                    </span>
                  )}
                  {detalle?.requiereContratacion && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                      <ShoppingCart className="w-3 h-3" /> Requiere Contratación
                    </span>
                  )}
                  {detalle?.requiereVoBo && (
                    <span className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${
                      detalle.voboAprobado === true
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : detalle.voboAprobado === false
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-blue-100 text-blue-800 border-blue-300'
                    }`}>
                      {detalle.voboAprobado === true ? (
                        <><CheckCircle2 className="w-3 h-3" /> VoBo Aprobado</>
                      ) : detalle.voboAprobado === false ? (
                        <><AlertCircle className="w-3 h-3" /> VoBo con Observaciones</>
                      ) : (
                        <><Clock className="w-3 h-3" /> VoBo Pendiente</>
                      )}
                    </span>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
                  {cargando ? (
                    <span className="inline-flex items-center gap-2 text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin" /> Cargando detalle...
                    </span>
                  ) : detalle?.descripcion ? detalle.descripcion : 'No se pudo cargar la información de esta solicitud'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar detalle"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors disabled:opacity-50 flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-6 bg-white min-h-0">
              {cargando && !detalle && (
                <div className="py-16 text-center text-slate-400 text-sm bg-white border border-slate-200 rounded-2xl shadow-sm">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3" />
                  Consultando el detalle de la solicitud...
                </div>
              )}

              {!cargando && !detalle && (
                <div className="py-16 text-center space-y-3 bg-rose-50/50 border border-rose-100 rounded-2xl">
                  <XCircle className="w-10 h-10 text-rose-500 mx-auto" />
                  <p className="font-bold text-rose-900">No se pudo cargar la solicitud</p>
                  <p className="text-xs text-rose-700 max-w-md mx-auto">
                    Puede que la solicitud haya sido eliminada o no cuentes con permisos para verla. Cierra esta ventana y actualiza el listado.
                  </p>
                </div>
              )}

              {detalle && (
                <>
                  {toastModal && (
                    <div className={`rounded-xl p-3 border shadow-sm text-xs font-bold flex items-start gap-2 animate-in slide-in-from-top fade-in ${toastModal.tipo === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : toastModal.tipo === 'warn'
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}>
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="leading-5">{toastModal.texto}</span>
                    </div>
                  )}

                  {esMantenimientoMayor && (
                    <div className="rounded-2xl border-2 border-purple-300 bg-purple-50/50 p-4 space-y-2 shadow-sm">
                      <div className="flex items-start gap-3.5">
                        <div
                          className="w-10 h-10 shrink-0 rounded-xl text-white flex items-center justify-center shadow-md border border-purple-800"
                          style={{ backgroundColor: '#7e22ce' }}
                        >
                          <Building2 className="w-5 h-5 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-black text-purple-900 tracking-tight text-sm">
                              Subflujo Mantenimiento Mayor / Trámite Precontractual 
                            </h4>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-black uppercase tracking-wider border border-purple-300">
                              Obras / Contratación
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-700 leading-relaxed bg-white/95 border border-purple-200 rounded-xl px-3.5 py-2.5 shadow-sm">
                            Esta solicitud supera la capacidad operativa de la cuadrilla UMI y requiere contratación externa. El responsable asignado debe registrar el <strong>Diagnóstico Técnico</strong> correspondiente. Posteriormente, la Coordinación GIM emite el <strong>Visto Bueno (VoBo)</strong> formal para dar curso al proceso contractual de la ESAP.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* EFDS-2436 / RF-INF-011: Banner de Mantenimiento Preventivo Programado */}
                  {detalle.tipoMantenimiento === 'PREVENTIVO' && (
                    <div
                      className="rounded-2xl border p-4 shadow-sm"
                      style={{
                        backgroundColor: '#f0f9ff',
                        borderColor: '#7dd3fc',
                        color: '#082f49',
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center shadow-xs"
                          style={{
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                          }}
                        >
                          <Clock className="w-5 h-5" style={{ color: '#ffffff' }} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border"
                              style={{
                                backgroundColor: '#e0f2fe',
                                color: '#0369a1',
                                borderColor: '#7dd3fc',
                              }}
                            >
                              Mantenimiento Preventivo Programado
                            </span>
                            {detalle.fechaProgramada && (
                              <span className="text-[11px] font-bold" style={{ color: '#0369a1' }}>
                                Fecha de atención: {formatearFecha(detalle.fechaProgramada)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs mt-1.5 leading-relaxed" style={{ color: '#0c4a6e' }}>
                            Esta orden preventiva cuenta con programación anticipada dentro de la ventana máxima de 15 días calendario. Recorre el ciclo regular de asignación técnica, valoración en campo, ejecución con evidencias y cierre formal.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* RF-INF-014: Circuito de Emergencias Críticas */}
                  {detalle.esEmergenciaCritica && (
                    <div className={`rounded-2xl border p-4 shadow-sm animate-in fade-in ${detalle.emergenciaConfirmada ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950' : 'border-red-400 bg-red-50 text-red-950'}`}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center shadow-xs ${detalle.emergenciaConfirmada ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
                            <AlertTriangle className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${detalle.emergenciaConfirmada ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-red-600 text-white border-red-700 animate-pulse'}`}>
                                {detalle.emergenciaConfirmada ? 'Emergencia Crítica Confirmada' : 'Emergencia Crítica Pendiente de Acuse'}
                              </span>
                              <span className="text-[10px] font-bold text-slate-500">RF-INF-014</span>
                            </div>
                            <p className="text-xs mt-1.5 leading-relaxed text-slate-700">
                              {detalle.emergenciaConfirmada ? (
                                <>
                                  Confirmada por <strong>{detalle.emergenciaConfirmadaPor || 'Coordinación GIM'}</strong>
                                  {detalle.fechaConfirmacionEmergencia ? ` el ${formatearFecha(detalle.fechaConfirmacionEmergencia)}` : ''}.
                            </>
                              ) : (
                                'Esta solicitud está clasificada como emergencia estructural u operativa prioritaria y requiere acuse y confirmación formal por parte de la Coordinación GIM.'
                              )}
                            </p>
                            {detalle.notasConfirmacionEmergencia && (
                              <p className="text-xs text-slate-800 italic mt-1.5 bg-white/80 p-2.5 rounded-xl border border-slate-200">
                                "{detalle.notasConfirmacionEmergencia}"
                              </p>
                            )}
                          </div>
                        </div>
                        {!detalle.emergenciaConfirmada && (
                          <button
                            type="button"
                            onClick={() => setModalConfirmarEmergenciaAbierto(true)}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-sm flex items-center gap-1.5 transition shrink-0"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Confirmar Emergencia
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {String((detalle.estado || '')).toUpperCase() === 'RECHAZADA' && detalle.motivoRechazo && (
                    <div className="rounded-2xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 via-rose-50/60 to-white p-4 space-y-2 shadow-sm animate-in fade-in zoom-in-95">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 shrink-0 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-md ring-2 ring-rose-100">
                          <ThumbsDown className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-black text-rose-900 tracking-tight">
                              Solicitud RECHAZADA · Motivo visible para el solicitante
                            </h4>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 text-[10px] font-black uppercase tracking-wider border border-rose-300">
                              RF-INF-005 AC-02
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-rose-800 font-semibold whitespace-pre-wrap leading-relaxed bg-white/80 border border-rose-200 rounded-xl px-3.5 py-3">
                            {detalle.motivoRechazo}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-14 gap-y-6 px-1 py-0">
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5" />
                        Solicitante
                      </div>
                      <div className="font-semibold text-slate-800 text-base leading-6">
                        {detalle.solicitanteNombre || '—'}
                      </div>
                      {detalle.solicitanteEmail && (
                        <div className="text-xs text-slate-500 leading-5">{detalle.solicitanteEmail}</div>
                      )}
                      {detalle.nombreAreaSolicitante && (
                        <div className="text-xs text-slate-500 leading-5">
                          Área: <strong className="text-slate-700">{detalle.nombreAreaSolicitante}</strong>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-blue-600" />
                        Ubicación
                      </div>
                      <div className="font-semibold text-slate-800 text-base leading-6">
                        {detalle.nombreUbicacionDisplay ||
                          detalle.sede?.nombre ||
                          (detalle.cetapNombre
                            ? `CETAP ${detalle.cetapNombre}${detalle.direccionTerritorialNombre ? ` (${detalle.direccionTerritorialNombre})` : ''}`
                            : detalle.direccionTerritorialNombre
                            ? `Territorial ${detalle.direccionTerritorialNombre}`
                            : detalle.espacio?.bloque?.nombre || detalle.idSede || '—')}
                      </div>
                      {(detalle.piso || detalle.salon || detalle.ubicacionDetalle || detalle.ubicacionAdicionalTexto) && (
                        <div className="text-xs text-slate-500 inline-flex items-start gap-1.5 leading-5">
                          <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0 text-slate-400" />
                          {[
                            detalle.piso && `Piso ${detalle.piso}`,
                            detalle.salon,
                            detalle.ubicacionDetalle,
                            detalle.ubicacionAdicionalTexto,
                          ].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        Fechas
                      </div>
                      <ul className="text-xs text-slate-600 space-y-1 leading-5">
                        <li>
                          <span className="text-slate-400">Radicación:</span>{' '}
                          <strong className="text-slate-700">
                            {formatearFecha(detalle.fechaRadicacion || detalle.createdAt)}
                          </strong>
                        </li>
                        {detalle.fechaProgramada && (
                          <li>
                            <span className="text-slate-400">Programada:</span>{' '}
                            <strong className="text-slate-700">{formatearFecha(detalle.fechaProgramada)}</strong>
                          </li>
                        )}
                        {detalle.fechaEjecucion && (
                          <li>
                            <span className="text-slate-400">Ejecución:</span>{' '}
                            <strong className="text-slate-700">{formatearFecha(detalle.fechaEjecucion)}</strong>
                          </li>
                        )}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
                        Resumen económico
                      </div>
                      <div className="font-semibold text-slate-800 text-base">
                        {resumenEconomico.valor}
                      </div>
                      {resumenEconomico.nota && (
                        <div className="text-[11px] text-slate-500 -mt-1">
                          {resumenEconomico.nota}
                        </div>
                      )}
                      {detalle.responsableAsignado && (
                        <div className="flex items-start gap-1.5 mt-2">
                          <ShieldCheck className="w-3 h-3 mt-0.5 flex-shrink-0 text-slate-400" />
                          <div className="text-xs text-slate-500">
                            Responsable: <strong className="text-slate-700">{detalle.responsableAsignado}</strong>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {detalle.esBienAsignadoFuncionario && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5 shadow-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                          <UserCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-black uppercase tracking-wider text-amber-900">
                            Bien Asignado a Funcionario / Custodio
                          </span>
                          <span className="ml-2 text-[10px] font-bold text-amber-700 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                            Responsabilidad Individual
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1 text-xs">
                        <div className="bg-white/80 border border-amber-200/80 rounded-xl p-2.5">
                          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider mb-0.5">Funcionario Custodio</span>
                          <strong className="text-slate-800 text-xs font-semibold">{detalle.nombreFuncionarioBienAsignado || '—'}</strong>
                        </div>
                        <div className="bg-white/80 border border-amber-200/80 rounded-xl p-2.5">
                          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider mb-0.5">Placa de Inventario / Serial</span>
                          <strong className="text-slate-800 text-xs font-semibold">{detalle.placaInventarioBien || '—'}</strong>
                        </div>
                        <div className="bg-white/80 border border-amber-200/80 rounded-xl p-2.5">
                          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider mb-0.5">Soporte / Acta de Entrega</span>
                          {detalle.soporteBienAsignadoUrl ? (
                            <a
                              href={
                                detalle.soporteBienAsignadoUrl.startsWith('http') || detalle.soporteBienAsignadoUrl.startsWith('blob:')
                                  ? detalle.soporteBienAsignadoUrl
                                  : `${(typeof window !== 'undefined' && (window as any).__ESAP_CONFIG__?.API_URL ? (window as any).__ESAP_CONFIG__.API_URL.replace(/\/$/, '') : 'http://localhost:4000')}${detalle.soporteBienAsignadoUrl.startsWith('/') ? '' : '/'}${detalle.soporteBienAsignadoUrl}`
                              }
                              target="_blank"
                              rel="noreferrer noopener"
                              className="inline-flex items-center gap-1.5 text-amber-700 font-bold hover:underline text-xs"
                            >
                              <Paperclip className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span className="truncate">Ver constancia / soporte</span>
                              <ExternalLink className="w-3 h-3 text-amber-500 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-slate-400 text-xs">Sin soporte registrado</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-4">
                    <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                      <Wand2 className="w-3.5 h-3.5" />
                      Asignación y SLA
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                        <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                          Tiempo de respuesta (SLA)
                        </div>
                        {(() => {
                          const sla = clasificarSLA(detalle.fechaLimiteAtencion);
                          const colores: Record<string, string> = {
                            vencido: 'bg-rose-100 text-rose-800 border-rose-200',
                            alerta: 'bg-amber-100 text-amber-800 border-amber-200',
                            ok: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                            sin: 'bg-slate-100 text-slate-600 border-slate-200',
                          };
                          const color = colores[sla.clase] || colores.sin;
                          return (
                            <div className="space-y-2">
                              <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border shadow-sm ${color}`}>
                                <Clock className="w-3.5 h-3.5" />
                                {sla.texto}
                              </span>
                              <div className="text-xs text-slate-500 leading-5">
                                <div>
                                  <span className="text-slate-400">Fecha límite:</span>{' '}
                                  <strong className="text-slate-700">{formatearFecha(detalle.fechaLimiteAtencion)}</strong>
                                </div>
                                {sla.horasRestantes !== null && (
                                  <div>
                                    <span className="text-slate-400">Horas restantes:</span>{' '}
                                    <strong className={sla.clase === 'vencido' ? 'text-rose-700' : sla.clase === 'alerta' ? 'text-amber-700' : 'text-emerald-700'}>
                                      {sla.horasRestantes.toFixed(1)} h
                                    </strong>
                                  </div>
                                )}
                                {detalle.alerta70Emitida && sla.clase !== 'vencido' && !['CERRADA', 'COMPLETADA', 'CERRADA_SIN_ATENCION', 'CERRADA_SIN_RESPUESTA'].includes(String(detalle.estado || '').toUpperCase()) && (
                                  <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                    <div>
                                      <span className="font-bold">Alarma Preventiva 70% ANS:</span> Se superó el umbral del 70% del tiempo de atención asignado.
                                      {detalle.fechaAlerta70 && (
                                        <span className="block text-[11px] text-amber-700 mt-0.5 font-mono">
                                          Notificación emitida: {formatearFecha(detalle.fechaAlerta70)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                      {(() => {
                        const areaTI = (detalle?.areaResponsableActual || '').toUpperCase() === 'TI';
                        if (areaTI) {
                          return (
                            <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 space-y-2.5">
                              <div className="flex items-start gap-3">
                                <div className="h-10 w-10 shrink-0 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                                  <Monitor className="w-5 h-5" strokeWidth={2} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-100 border border-sky-200 text-[11px] font-black uppercase tracking-wider text-sky-800">
                                      Atención Oficina TI · TECNOLÓGICA
                                    </span>
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-600">
                                      EFDS-1733 · Reglas UMI NO aplican
                                    </span>
                                  </div>
                                  {estadoActual === 'REMITIDA_TI' ? (
                                    <p className="text-xs text-sky-900 mt-2 leading-relaxed font-medium">
                                      La remisión fue <strong>aprobada y confirmada formalmente</strong> hacia la Oficina de Tecnologías (TI). El requerimiento se atiende por su flujo especializado.
                                    </p>
                                  ) : (
                                    <>
                                      <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                                        Las solicitudes clasificadas como <strong className="text-sky-800">TECNOLÓGICA</strong> o con área responsable <strong>Oficina TI</strong> NO siguen el motor de asignación de técnico UMI ni las reglas EFDS-1733. La atención se gestiona directamente por el equipo de Tecnologías con su propio flujo interno; la trazabilidad de la remisión se registra en la sección superior <strong>Trazabilidad de Remisiones</strong>.
                                      </p>
                                      <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                                        Como gestor UMI puedes <strong>aprobar la confirmación de recepción</strong> de la remisión enviada a TI o <strong>rechazar la remisión</strong> (con motivo) si la solicitud debe volver a la unidad UMI para correcciones.
                                      </p>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        }
                        if (!puedeVerMotorAsignacion) {
                          return null;
                        }
                        return (
                          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                                Sugerir técnico para asignación
                              </div>
                              <button
                                type="button"
                                onClick={sugerirAsignacionHandler}
                                disabled={cargandoSugerir}
                                title="Calcular sugerencia de asignación por reglas UMI (especialidad + equidad menor carga vigente)"
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-[11px] font-bold shadow-sm shadow-blue-500/15 transition-all active:scale-[0.98]"
                              >
                                {cargandoSugerir ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    Calculando…
                              </>
                                ) : (
                                  <>
                                    <Wand2 className="w-3.5 h-3.5" />
                                    Sugerir técnico
                              </>
                                )}
                              </button>
                            </div>
                            {errorSugerir && (
                              <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800">
                                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                                <div className="text-[11px] font-medium leading-5">{errorSugerir}</div>
                              </div>
                            )}
                            {sugerencia?.advertencia && !errorSugerir && (
                              <div className="flex items-start gap-2 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900">
                                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                                <div className="text-[11px] font-medium leading-5">{sugerencia.advertencia}</div>
                              </div>
                            )}
                            {sugerencia && (
                              <div className="space-y-2.5">
                                {sugerencia.obligatorio && sugerencia.regla === 'ESPECIALIZACION' ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider bg-violet-100 text-violet-800 border border-violet-200">
                                    <Zap className="w-2.5 h-2.5" />
                                    OBLIGATORIO · Especialista ({sugerencia.nombreCategoria || 'Eléctricas'})
                                  </span>
                                ) : sugerencia.regla === 'EQUIDAD' ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider bg-sky-100 text-sky-800 border border-sky-200">
                                    <Users className="w-2.5 h-2.5" />
                                    Sugerencia · Equidad menor carga vigente
                                  </span>
                                ) : null}
                                {sugerencia.sugerido && (
                                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                                    <div className="flex items-center gap-2">
                                      <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center flex-shrink-0">
                                        <User className="w-4 h-4" />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="text-xs font-black text-slate-800 truncate">
                                          {sugerencia.sugerido.nombreDisplay || sugerencia.sugerido.nombre}
                                        </div>
                                        <div className="text-[10px] text-slate-500 font-mono">
                                          {sugerencia.sugerido.codigo}
                                          {sugerencia.sugerido.cargaVigente !== undefined && ` · Carga: ${sugerencia.sugerido.cargaVigente}`}
                                        </div>
                                      </div>
                                    </div>
                                    {Array.isArray(sugerencia.sugerido.especialidades) && sugerencia.sugerido.especialidades.length > 0 && (
                                      <div className="flex flex-wrap gap-1 pt-1">
                                        {sugerencia.sugerido.especialidades.slice(0, 4).map((esp: string, i: number) => (
                                          <span key={i} className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                            {esp}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                            {/* Clasificación Mantenimiento Menor vs Mayor (EFDS-2353) */}
                            <div className="pt-2 border-t border-slate-200/80 space-y-2">
                              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                                Clasificación del Mantenimiento (EFDS-2353)
                              </label>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setClasificacionMantenimiento('MENOR');
                                    setRequiereContratacion(false);
                                    if (tecnicoManualSeleccionado) {
                                      const sel = tecnicosCatalogo.find((t) => t.codigo === tecnicoManualSeleccionado);
                                      const r = String(sel?.metadata?.roleCod || sel?.roleCod || '').toUpperCase();
                                      const cd = String(sel?.codigo || '').toUpperCase();
                                      if (r === 'P5' || r === 'COORDINADOR_INFRAESTRUCTURA' || cd.includes('P5')) {
                                        setTecnicoManualSeleccionado('');
                                      }
                                    }
                                  }}
                                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all text-left flex items-center justify-between ${
                                    clasificacionMantenimiento === 'MENOR'
                                      ? 'bg-teal-50 border-teal-500 text-teal-800 ring-2 ring-teal-200 shadow-sm'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <div>
                                    <div className="font-bold">Mantenimiento Menor</div>
                                    <div className="text-[10px] opacity-75 font-normal">Cuadrilla / Técnicos UMI</div>
                                  </div>
                                  {clasificacionMantenimiento === 'MENOR' && <CheckCircle2 className="w-4 h-4 text-teal-600 flex-shrink-0" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setClasificacionMantenimiento('MAYOR');
                                    setRequiereContratacion(true);
                                    if (tecnicoManualSeleccionado) {
                                      const sel = tecnicosCatalogo.find((t) => t.codigo === tecnicoManualSeleccionado);
                                      const r = String(sel?.metadata?.roleCod || sel?.roleCod || '').toUpperCase();
                                      const cd = String(sel?.codigo || '').toUpperCase();
                                      if (r === 'P4' || cd.includes('P4')) {
                                        setTecnicoManualSeleccionado('');
                                      }
                                    }
                                  }}
                                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all text-left flex items-center justify-between ${
                                    clasificacionMantenimiento === 'MAYOR'
                                      ? 'bg-purple-50 border-purple-500 text-purple-800 ring-2 ring-purple-200 shadow-sm'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <div>
                                    <div className="font-bold">Mantenimiento Mayor</div>
                                    <div className="text-[10px] opacity-75 font-normal">Coordinador Iván / Camilo Barrios</div>
                                  </div>
                                  {clasificacionMantenimiento === 'MAYOR' && <CheckCircle2 className="w-4 h-4 text-purple-600 flex-shrink-0" />}
                                </button>
                              </div>

                              {/* Banner reactivo EFDS-2353 */}
                              {clasificacionMantenimiento === 'MAYOR' ? (
                                <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3 text-[11px] text-purple-900 flex items-start gap-2">
                                  <AlertCircle className="w-4 h-4 text-purple-600 flex-shrink-0 mt-0.5" />
                                  <div className="leading-snug">
                                    <span className="font-bold">Subflujo Mantenimiento Mayor :</span> Redirección al Coordinador GIM (Iván) o al Grupo Técnico liderado por Camilo Barrios para realizar diagnóstico técnico y medición de demanda precontractual.
                                  </div>
                                </div>
                              ) : (
                                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-2.5 text-[11px] text-teal-900 flex items-center gap-2">
                                  <CheckCircle2 className="w-4 h-4 text-teal-600 flex-shrink-0" />
                                  <span>Flujo Mantenimiento Menor: asignación directa a técnico operativo UMI en sede.</span>
                                </div>
                              )}

                              {/* Modalidad del Ejecutor Territorial (RF-INF-013) */}
                              {esSolicitudTerritorial && (
                                <div className="rounded-xl border border-amber-200/90 bg-amber-50/60 p-3 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-900">
                                      Modalidad del Ejecutor Territorial
                                    </span>
                                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                                      {detalle.direccionTerritorialNombre || 'Dirección Territorial'}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setModalidadEjecutor('CUADRILLA_CENTRAL_COMISION')}
                                      className={`px-2.5 py-2 rounded-xl text-xs font-bold border text-left transition-all flex flex-col justify-between ${
                                        modalidadEjecutor === 'CUADRILLA_CENTRAL_COMISION'
                                          ? 'bg-amber-100/90 border-amber-500 text-amber-950 ring-2 ring-amber-300'
                                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span className="font-bold text-[11px]">Cuadrilla Central</span>
                                      <span className="text-[10px] text-slate-500 font-normal">Comisión UMI central</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setModalidadEjecutor('PROVEEDOR_LOCAL_CONTRATADO')}
                                      className={`px-2.5 py-2 rounded-xl text-xs font-bold border text-left transition-all flex flex-col justify-between ${
                                        modalidadEjecutor === 'PROVEEDOR_LOCAL_CONTRATADO'
                                          ? 'bg-amber-100/90 border-amber-500 text-amber-950 ring-2 ring-amber-300'
                                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span className="font-bold text-[11px]">Proveedor Local</span>
                                      <span className="text-[10px] text-slate-500 font-normal">Contratista regional</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setModalidadEjecutor('PERSONAL_PLANTA_TERRITORIAL')}
                                      className={`px-2.5 py-2 rounded-xl text-xs font-bold border text-left transition-all flex flex-col justify-between ${
                                        modalidadEjecutor === 'PERSONAL_PLANTA_TERRITORIAL'
                                          ? 'bg-amber-100/90 border-amber-500 text-amber-950 ring-2 ring-amber-300'
                                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span className="font-bold text-[11px]">Personal Propio DT</span>
                                      <span className="text-[10px] text-slate-500 font-normal">Planta territorial</span>
                                    </button>
                                  </div>

                                  {modalidadEjecutor === 'PROVEEDOR_LOCAL_CONTRATADO' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-amber-200/60">
                                      <div>
                                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Nombre / Razón Social *</label>
                                        <input
                                          type="text"
                                          value={proveedorLocalNombre}
                                          onChange={(e) => setProveedorLocalNombre(e.target.value)}
                                          placeholder="Ej: Mantenimientos del Norte S.A.S."
                                          className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 outline-none focus:ring-1 focus:ring-amber-400"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">NIT del Proveedor</label>
                                        <input
                                          type="text"
                                          value={proveedorLocalNit}
                                          onChange={(e) => setProveedorLocalNit(e.target.value)}
                                          placeholder="Ej: 900.123.456-7"
                                          className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 outline-none focus:ring-1 focus:ring-amber-400"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Orden Compra / Contrato Local</label>
                                        <input
                                          type="text"
                                          value={ordenCompraContratoLocal}
                                          onChange={(e) => setOrdenCompraContratoLocal(e.target.value)}
                                          placeholder="Ej: OC-2026-0891"
                                          className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 outline-none focus:ring-1 focus:ring-amber-400"
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                            </div>

                            {/* Selección de Técnico / Responsable de Diagnóstico */}
                            <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                              {esCategoriaElectricas48 && (
                                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50/90 border border-amber-300 text-amber-900 text-[11px] font-bold">
                                  <Zap className="w-4 h-4 text-amber-600 flex-shrink-0" />
                                  <span>Categoría CS_002 (Eléctricas): Asignación restringida obligatoriamente a Técnicos Especializados (Perfil P3).</span>
                                </div>
                              )}
                              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                                {modalidadEjecutor === 'PROVEEDOR_LOCAL_CONTRATADO' && esSolicitudTerritorial
                                  ? 'Ejecutor Asignado (Proveedor Local)'
                                  : clasificacionMantenimiento === 'MAYOR'
                                  ? 'Responsable Diagnóstico Mayor (Coordinación GIM / Grupo Obras)'
                                  : sugerencia
                                  ? 'Reasignación manual (opcional)'
                                  : 'Técnico asignado (requerido para aprobar)'}
                              </label>
                              <div className="relative">
                                <select
                                  value={tecnicoManualSeleccionado}
                                  onChange={(e) => setTecnicoManualSeleccionado(e.target.value)}
                                  className="w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-xs font-semibold text-slate-700 shadow-sm outline-none transition-all focus:ring-2 focus:ring-blue-200 focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500"
                                  disabled={cargandoTecnicos || (modalidadEjecutor === 'PROVEEDOR_LOCAL_CONTRATADO' && Boolean(detalle?.idDireccionTerritorial || detalle?.idCetap))}
                                >
                                  {modalidadEjecutor === 'PROVEEDOR_LOCAL_CONTRATADO' && (detalle?.idDireccionTerritorial || detalle?.idCetap) ? (
                                    <option value="">
                                      — Ejecución directa por Proveedor Local Contratado ({proveedorLocalNombre || 'Pendiente de nombre'}) —
                                    </option>
                                  ) : (
                                    <>
                                      <option value="">
                                        {clasificacionMantenimiento === 'MAYOR'
                                          ? '— Seleccione responsable para diagnóstico (P5/P3) —'
                                          : `— Seleccione técnico ${sugerencia ? '(sobrescribe sugerencia)' : ''} —`}
                                      </option>
                                      {tecnicosFiltrados.map((t) => (
                                        <option key={t.codigo} value={t.codigo}>
                                          [{t.codigo}] {t.nombreDisplay || t.nombre} {t.metadata?.roleCod ? `(Perfil ${t.metadata.roleCod})` : ''} · Carga {t.cargaVigente ?? 0}
                                        </option>
                                      ))}
                                    </>
                                  )}
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                              </div>
                              {tecnicoManualSeleccionado && (() => {
                                const sel = tecnicosCatalogo.find((t) => t.codigo === tecnicoManualSeleccionado);
                                if (!sel) return null;
                                return (
                                  <div className="text-[10px] text-slate-500 leading-5 pt-0.5">
                                    <span className="text-slate-400">Correo:</span> <strong className="text-slate-700">{sel.email || sel.metadata?.email || '—'}</strong>
                                    {(sel.telefono || sel.metadata?.telefono) && <> · <span className="text-slate-400">Tel:</span> <strong className="text-slate-700">{sel.telefono || sel.metadata?.telefono}</strong></>}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                      <FileText className="w-3.5 h-3.5" />
                      Descripción de la novedad
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {detalle.descripcion || 'Sin descripción registrada'}
                      </p>
                    </div>
                  </div>

                  {(detalle.evidenciaInicialUrl || detalle.observaciones) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {detalle.evidenciaInicialUrl && (
                        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 sm:p-5">
                          <div className="text-[10px] font-black uppercase tracking-widest text-amber-600 mb-2">
                            Evidencia inicial (enlace legacy)
                          </div>
                          <a
                            href={detalle.evidenciaInicialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-amber-800 underline underline-offset-2 break-all inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3 h-3" />
                            {detalle.evidenciaInicialUrl}
                          </a>
                        </div>
                      )}
                      {detalle.observaciones && (
                        <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 sm:p-5">
                          <div className="text-[10px] font-black uppercase tracking-widest text-indigo-600 mb-2">
                            Observaciones de gestión
                          </div>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                            {detalle.observaciones}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-4">
                    <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                      <Paperclip className="w-3.5 h-3.5" />
                      Evidencias adjuntas
                      <span className="ml-1 px-2.5 py-0.5 text-[10px] font-black rounded-full bg-slate-100 text-slate-600 border border-slate-200 tracking-normal">
                        {evidenciasFinales.length}
                      </span>
                    </div>
                    {puedeAdjuntarEvidenciaAdicional && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-slate-800">Cargar evidencia adicional</p>
                            <p className="text-xs text-slate-600">
                              Disponible para el solicitante original y el analista asignador. Estos archivos se agrupan en <strong>Otras evidencias</strong>.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer transition-all">
                              <Paperclip className="w-3.5 h-3.5" />
                              Seleccionar archivos
                              <input
                                ref={inputEvidenciaExtraRef}
                                type="file"
                                multiple
                                accept="image/png,image/jpeg,image/jpg,image/gif,image/webp,image/heic,image/heif,application/pdf,video/mp4,video/webm,video/quicktime,video/x-m4v,video/x-msvideo,video/mpeg"
                                className="hidden"
                                onChange={handleSeleccionarEvidenciaExtra}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={handleSubirEvidenciaExtra}
                              disabled={subiendoEvidenciaExtra || archivosEvidenciaExtra.length === 0}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed border border-amber-700 text-white text-xs font-bold transition-all"
                            >
                              {subiendoEvidenciaExtra ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                              {subiendoEvidenciaExtra ? 'Subiendo...' : 'Cargar a la solicitud'}
                            </button>
                          </div>
                        </div>
                        {archivosEvidenciaExtra.length > 0 && (
                          <div className="rounded-xl border border-amber-200 bg-white px-3 py-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 mb-1.5">
                              {archivosEvidenciaExtra.length} archivo(s) listo(s) para cargar
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {archivosEvidenciaExtra.map((archivo) => (
                                <span
                                  key={`${archivo.name}-${archivo.size}-${archivo.lastModified}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-700"
                                >
                                  <Paperclip className="w-2.5 h-2.5" />
                                  {archivo.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {errorEvidenciaExtra && (
                          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                            {errorEvidenciaExtra}
                          </div>
                        )}
                      </div>
                    )}
                    {renderEvidencias()}
                  </div>

                  {mostrarSeccionRemisiones && (
                    <div className="space-y-4">
                      <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                        <GitBranch className="w-3.5 h-3.5" />
                        Trazabilidad de remisiones
                        <span className="ml-1 px-2.5 py-0.5 text-[10px] font-black rounded-full bg-slate-100 text-slate-600 border border-slate-200 tracking-normal">
                          {remisiones.length}
                        </span>
                      </div>
                      {remisiones.length === 0 ? (
                        <div className="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                          Esta solicitud no tiene remisiones registradas a la Oficina de Tecnologías.
                        </div>
                      ) : (
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                          <table className="min-w-full divide-y divide-slate-200 text-left">
                            <thead className="bg-slate-50">
                              <tr>
                                <th className="px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500">Fecha / Hora</th>
                                <th className="px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500">Origen → Destino</th>
                                <th className="px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500">Usuario</th>
                                <th className="px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500">Motivo</th>
                                <th className="px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500">Consec. TI</th>
                                <th className="px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500">Estado</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {remisiones.map((r, idx) => {
                                const fechaItem = r.fechaRemision || r.fecha || r.fecha_remision;
                                const origen = r.origenArea || r.origen_area || (detalle?.tipoAtencion === 'TECNOLOGICA' ? 'FORMULARIO' : 'UMI');
                                const destino = r.destinoArea || r.destino_area || 'TI';
                                const usuarioNom = r.usuarioNombre || r.usuario_nombre || (origen === 'FORMULARIO' ? detalle?.solicitanteNombre : null);
                                const usuarioMail = r.usuarioEmail || r.usuario_email || r.usuarioQueRemiteEmail || (origen === 'FORMULARIO' ? (detalle?.usuarioSolicitanteEmail || detalle?.solicitanteEmail) : null);
                                const usuarioId = r.usuarioId || r.usuario_id || (origen === 'FORMULARIO' ? detalle?.idUsuarioSolicitante : null);
                                const canal = r.canalRemision || r.canal_remision || 'CORREO_ELECTRONICO_OTIC';
                                const destinatario = r.destinatarioEmail || r.destinatario_email || r.correoDestinatario || 'desarrollo.ccd@esap.edu.co';
                                const eventoNotif = r.eventoNotificacion || r.evento_notificacion;
                                const consecTi = r.consecutivoCruzadoTi || r.consecutivo_cruzado_ti;
                                const estado = r.estadoRemision || r.estado_remision || 'PENDIENTE_CONFIRMACION_TI';

                                return (
                                  <tr key={r.idRemision || idx} className="hover:bg-slate-50/50">
                                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap font-mono text-[11px]">
                                      {fechaItem ? formatearFecha(fechaItem) : '—'}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <span className="inline-flex items-center gap-1.5">
                                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase tracking-wide">
                                          {origen === 'FORMULARIO' ? 'Radicación' : origen}
                                        </span>
                                        <span className="text-slate-400">→</span>
                                        <span className="inline-block px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold uppercase tracking-wide">
                                          {destino === 'TI' ? 'Oficina TI' : destino}
                                        </span>
                                      </span>
                                    </td>
                                    <td className="px-4 py-2.5 text-slate-700">
                                      <div className="font-semibold text-slate-800">{usuarioNom || usuarioMail || 'Solicitante'}</div>
                                      {usuarioMail && (
                                        <div className="text-[10px] text-slate-500 truncate max-w-[170px]">{usuarioMail}</div>
                                      )}
                                      {usuarioId && (
                                        <div className="text-[9px] text-slate-400 font-mono truncate max-w-[140px]">ID: {usuarioId}</div>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 text-slate-600 max-w-[280px]">
                                      <div className="leading-snug line-clamp-2">{r.motivo || '—'}</div>
                                      <div className="mt-1 space-y-0.5 text-[10px]">
                                        <div className="text-sky-700 font-medium flex items-center gap-1">
                                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                                          <span>Correo OTIC: <span className="font-semibold">{destinatario}</span></span>
                                        </div>
                                        {eventoNotif && (
                                          <div className="text-slate-400 text-[9px]">Evento: {eventoNotif}</div>
                                        )}
                                      </div>
                                    </td>
                                    <td className="px-4 py-2.5 text-slate-700 font-mono text-[11px] whitespace-nowrap">
                                      {consecTi || '—'}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${(estado || '').toUpperCase().includes('PENDIENTE')
                                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                                        : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                        }`}>
                                        {estado}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ------------------------------------------------------------------- */}
                  {/* EFDS-1735 RF-INF-006: Acordeón Valoraciones e insumos             */}
                  {/* ------------------------------------------------------------------- */}
                  {mostrarSeccionValoraciones && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => setValoracionesAbierto(!valoracionesAbierto)}
                        className="w-full text-left flex items-center justify-between gap-3 border-b border-slate-100 pb-2 hover:bg-slate-50/40 -mx-1 px-1 rounded-lg transition-colors"
                      >
                        <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500 flex items-center gap-1.5">
                          <ClipboarCheckIcon className="w-3.5 h-3.5" />
                          Valoraciones e insumos
                          <span className="ml-1 px-2.5 py-0.5 text-[10px] font-black rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 tracking-normal">
                            {valoraciones.length}
                          </span>
                          {valoracionesAbiertasCount > 0 && (
                            <span className="ml-1 px-2.5 py-0.5 text-[10px] font-black rounded-full bg-indigo-100 text-indigo-800 border border-indigo-300 tracking-normal">
                              {valoracionesAbiertasCount} abierta
                            </span>
                          )}
                        </div>
                        {valoracionesAbierto ? (
                          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </button>
                      {valoracionesAbierto && (
                        <div className="space-y-2">
                          {valoracionesCargando && valoraciones.length === 0 && (
                            <div className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs text-slate-500 bg-slate-50 flex items-center gap-2">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Cargando valoraciones...
                            </div>
                          )}
                          {!valoracionesCargando && valoraciones.length === 0 && (
                            <div className="rounded-lg border border-slate-200 px-3 py-4 text-xs text-slate-500 bg-slate-50 text-center">
                              <ClipboarCheckIcon className="w-4.5 h-4.5 mx-auto mb-1.5 text-slate-400" />
                              No hay valoraciones. Si la solicitud está <strong>ASIGNADA</strong>, el técnico puede Iniciar Ejecución Directa o Registrar una Valoración Previa desde los botones del pie de página.
                            </div>
                          )}
                          {valoraciones.map((v) => {
                            const totalInsumos = (v.insumos || []).reduce(
                              (acc, i) => acc + ((Number(i.cantidad || 0) * Number(i.costoUnitarioCop || 0)) || 0),
                              0,
                            );
                            const abierta = puedeEditarValoracion && !v.estadoAlFinalizar && !v.fechaFinValoracion;
                            return (
                              <div
                                key={v.idValoracion}
                                className={[
                                  'rounded-lg border p-3 space-y-2 transition',
                                  abierta
                                    ? 'bg-indigo-50/50 border-indigo-200'
                                    : 'bg-white border-slate-200',
                                ].join(' ')}
                              >
                                <div className="flex items-start justify-between gap-2 flex-wrap">
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className={[
                                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                        abierta
                                          ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                                          : v.estadoAlFinalizar === 'EN_ESPERA_DE_INSUMOS'
                                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                                            : 'bg-emerald-100 text-emerald-800 border-emerald-300',
                                      ].join(' ')}>
                                        {abierta ? 'Borrador' : v.estadoAlFinalizar}
                                      </span>
                                      <span className="text-[10px] text-slate-500 font-mono">
                                        {formatearFecha(v.createdAt)}
                                      </span>
                                      {v.esVersionCorregidaPorEncargado && (
                                        <span className="text-[10px] font-bold text-indigo-700 border border-indigo-200 bg-indigo-50 px-2 py-0.5 rounded-full">
                                          Corregida por Encargado
                                        </span>
                                      )}
                                      {esCategoriaElectricas48 && (
                                        <span className={[
                                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                          v.requiereApagadoElectrico
                                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                                            : 'bg-slate-100 text-slate-700 border-slate-200',
                                        ].join(' ')}>
                                          <Zap className="w-2.5 h-2.5" />
                                          {v.requiereApagadoElectrico ? 'Requiere apagado' : 'Sin apagado'}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500">
                                      <span className="font-semibold text-slate-700">{v.tecnicoNombreValorador || v.tecnicoCodigoValorador || 'Valorador'}</span>
                                      {' · '}Riesgo {v.nivelRiesgo || '—'} · Tiempo {v.tiempoEstimadoHoras || 0} h
                                      {totalInsumos > 0 && <> · Insumos estimados <span className="font-semibold text-slate-700">${totalInsumos.toLocaleString('es-CO')} COP</span></>}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleAbrirValoracionExistente(v)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition"
                                    >
                                      <Eye className="w-3 h-3" />
                                      {abierta ? 'Continuar edición' : 'Ver detalle'}
                                    </button>
                                    {abierta && idValoracionAbierta === v.idValoracion && (
                                      <span className="text-[10px] font-bold text-indigo-600 px-1">Abierta</span>
                                    )}
                                  </div>
                                </div>
                                {(v.diagnostico || v.alcanceIdentificado) && (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                                    <div className="rounded bg-white/80 border border-slate-100 px-2.5 py-2">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Diagnóstico</p>
                                      <p className="text-slate-700 leading-5">{v.diagnostico || '—'}</p>
                                    </div>
                                    <div className="rounded bg-white/80 border border-slate-100 px-2.5 py-2">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Alcance</p>
                                      <p className="text-slate-700 leading-5">{v.alcanceIdentificado || '—'}</p>
                                    </div>
                                  </div>
                                )}
                                {Array.isArray(v.insumos) && v.insumos.length > 0 && (
                                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                    <table className="min-w-full text-[11px]">
                                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                        <tr>
                                          <th className="px-2 py-1.5 text-left font-bold w-8">#</th>
                                          <th className="px-2 py-1.5 text-left font-bold min-w-[160px]">Insumo</th>
                                          <th className="px-2 py-1.5 text-right font-bold w-16">Cant</th>
                                          <th className="px-2 py-1.5 text-left font-bold w-16">Unidad</th>
                                          <th className="px-2 py-1.5 text-right font-bold w-24">$ Unit</th>
                                          <th className="px-2 py-1.5 text-right font-bold w-24">Subtotal</th>
                                          <th className="px-2 py-1.5 text-left font-bold w-44">Disponibilidad</th>
                                          <th className="px-2 py-1.5 text-right font-bold w-14">Días</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {v.insumos!.map((i, idx) => {
                                          const sub = (Number(i.cantidad || 0) * Number(i.costoUnitarioCop || 0)) || 0;
                                          return (
                                            <tr key={i.idInsumo || (v.idValoracion + idx)} className="border-b border-slate-100 last:border-b-0">
                                              <td className="px-2 py-1.5 text-slate-500 font-semibold">{idx + 1}</td>
                                              <td className="px-2 py-1.5 font-semibold text-slate-800">{i.nombre}</td>
                                              <td className="px-2 py-1.5 text-right tabular-nums">{i.cantidad != null ? Number(i.cantidad).toString() : '-'}</td>
                                              <td className="px-2 py-1.5 text-slate-600">{i.unidadMedida}</td>
                                              <td className="px-2 py-1.5 text-right tabular-nums">${(Number(i.costoUnitarioCop || 0)).toLocaleString('es-CO')}</td>
                                              <td className="px-2 py-1.5 text-right tabular-nums font-semibold text-slate-800">${sub.toLocaleString('es-CO')}</td>
                                              <td className="px-2 py-1.5">
                                                <span className={[
                                                  'inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                                  i.disponibilidad === 'NO_DISPONIBLE_A_SOLICITAR'
                                                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                                                    : 'bg-emerald-100 text-emerald-800 border-emerald-200',
                                                ].join(' ')}>
                                                  {i.disponibilidad === 'NO_DISPONIBLE_A_SOLICITAR' ? 'Solicitar' : 'En bodega'}
                                                </span>
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                                                {i.disponibilidad === 'NO_DISPONIBLE_A_SOLICITAR' ? (i.tiempoAdquisicionDias ?? '-') : '—'}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                      <tfoot className="bg-slate-50 border-t border-slate-200">
                                        <tr>
                                          <td className="px-2 py-1.5" colSpan={5}></td>
                                          <td className="px-2 py-1.5 text-right tabular-nums text-xs font-black text-slate-900">
                                            ${totalInsumos.toLocaleString('es-CO')}
                                          </td>
                                          <td className="px-2 py-1.5" colSpan={2}></td>
                                        </tr>
                                      </tfoot>
                                    </table>
                                  </div>
                                )}
                                {v.observaciones && (
                                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5">
                                    <span className="font-bold text-slate-500">Notas:</span> {v.observaciones}
                                  </div>
                                )}
                                {Array.isArray(v.evidencias) && v.evidencias.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {v.evidencias.map((e, i) => (
                                      <a
                                        key={e.idEvidencia || ('evv-' + v.idValoracion + '-' + i)}
                                        href={e.urlPresigned || e.urlPublica || '#'}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold hover:bg-slate-200 transition"
                                      >
                                        <Paperclip className="w-2.5 h-2.5" />
                                        {(e.nombreOriginal || 'evidencia').slice(0, 28)}
                                        {(e.nombreOriginal || '').length > 28 ? '…' : ''}
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ===== Fase 3: Visto Bueno (VoBo) Técnico / Coordinación ===== */}
                  {mostrarCardVoBo && (
                    <div
                      className="rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50/60 via-white to-violet-50/30 p-4 space-y-3 shadow-sm mt-5"
                      style={{ marginTop: '1.25rem' }}
                    >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center border border-violet-200 shadow-sm shrink-0">
                          <BadgeCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                              Visto Bueno (VoBo) Técnico / Coordinación
                            </span>
                            {detalle.requiereVoBo || esMantenimientoMayor ? (
                              <span className={`px-2 py-0.5 text-[10px] font-black rounded-full border ${
                                detalle.voboAprobado === true
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : detalle.voboAprobado === false
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-purple-100 text-purple-800 border-purple-300'
                              }`}>
                                {detalle.voboAprobado === true
                                  ? 'VoBo Aprobado · Trámite Contractual'
                                  : detalle.voboAprobado === false
                                  ? 'VoBo Observado'
                                  : esMantenimientoMayor
                                  ? 'VoBo Requerido (Mantenimiento Mayor)'
                                  : detalle.requiereContratacion
                                  ? 'VoBo Requerido (Compras / Insumos)'
                                  : 'VoBo Requerido'}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                Opcional / No requerido
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {detalle.voboFecha
                              ? `Emitido el ${formatearFecha(detalle.voboFecha)}${detalle.voboObservaciones ? `: "${detalle.voboObservaciones}"` : ''}`
                              : detalle.requiereContratacion
                              ? 'Aval formal de Coordinación GIM para autorizar el trámite de contratación externa o adquisición de insumos solicitados por el técnico.'
                              : 'Revisión y aval formal de la valoración técnica por Encargado UMI o Coordinador.'}
                          </p>
                          {(() => {
                            const soportesVoBo: Array<{ nombre: string; url: string }> = [];
                            const urlsVistas = new Set<string>();
                            const asigs = Array.isArray(detalle.asignaciones) ? detalle.asignaciones : [];
                            for (const a of asigs) {
                              const acc = String((a as any)?.accion || '');
                              const u = String((a as any)?.anexo_url || (a as any)?.anexoUrl || '').trim();
                              const n = String((a as any)?.anexo_nombre || (a as any)?.anexoNombre || 'Soporte VoBo').trim();
                              if (
                                (acc === 'VOBO_VALORACION_APROBADO' || acc === 'VOBO_VALORACION_OBSERVADO') &&
                                u &&
                                !urlsVistas.has(u)
                              ) {
                                urlsVistas.add(u);
                                soportesVoBo.push({ nombre: n, url: u });
                              }
                            }
                            const evs = Array.isArray(detalle.evidencias) ? detalle.evidencias : [];
                            for (const ev of evs) {
                              if (String(ev?.notas || '').toLowerCase().includes('anexo_vobo')) {
                                const u = String(ev.urlPresigned || ev.urlPublica || '').trim();
                                const n = String(ev.nombreOriginal || 'Soporte VoBo').trim();
                                if (u && !urlsVistas.has(u)) {
                                  urlsVistas.add(u);
                                  soportesVoBo.push({ nombre: n, url: u });
                                }
                              }
                            }
                            if (soportesVoBo.length === 0) return null;
                            return (
                              <div className="flex flex-wrap gap-1.5 mt-2">
                                {soportesVoBo.map((sop, idx) => (
                                  <a
                                    key={`${sop.url}-${idx}`}
                                    href={sop.url}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 text-[11px] font-bold border border-violet-200 transition-colors"
                                  >
                                    <Paperclip className="w-3 h-3 text-violet-600 shrink-0" />
                                    <span className="truncate max-w-[240px]">Soporte VoBo: {sop.nombre}</span>
                                    <ExternalLink className="w-3 h-3 text-violet-400 shrink-0" />
                                  </a>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                      {puedeEmitirVoBo && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoboDecision(true);
                            setVoboObservacionesInput(detalle.voboObservaciones || '');
                            setArchivoAnexoVoBo(null);
                            setErrorVoBo('');
                            setMostrarModalVoBo(true);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-sm shadow-violet-500/20 transition-all shrink-0"
                        >
                          <BadgeCheck className="w-3.5 h-3.5" />
                          {detalle.voboFecha ? 'Actualizar VoBo' : (detalle.requiereContratacion ? 'Avalar Contratación (VoBo)' : (esMantenimientoMayor ? 'Emitir VoBo Coordinación' : 'Emitir Visto Bueno'))}
                        </button>
                      )}
                    </div>
                  </div>
                  )}

                  {/* VoBo de Cierre Técnico Territorial (DT) omitido por definición funcional vigente */}
                  
                  {/* ===== Trazabilidad y Registro de Gestión ===== */}
                  {esMantenimientoMayor && (detalle.voboAprobado === true || Boolean(ultimoTramiteContractual)) && (
                    <div
                      className="rounded-2xl border border-purple-200 bg-gradient-to-r from-purple-50/70 via-white to-purple-50/30 p-4 space-y-3 shadow-sm mt-5"
                      style={{ marginTop: '1.25rem' }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-md border border-purple-800 mt-0.5"
                            style={{ backgroundColor: '#7e22ce' }}
                          >
                            <FileText className="w-5 h-5 text-white" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black uppercase tracking-wider text-purple-950">
                                Traza de Gestión y Seguimiento
                              </span>
                              {historicoTramitesContractuales.length > 0 ? (
                                <span className="px-2.5 py-0.5 text-[10px] font-black rounded-full bg-purple-100 text-purple-800 border border-purple-300">
                                  {historicoTramitesContractuales.length} registro(s) en traza
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                  Sin registros aún
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600">
                              Histórico de avances, novedades, notas y soportes documentales de la atención.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setProcesoContractualInput('');
                            setRadicadoOrfeoInput('');
                            setPresupuestoContratoInput('');
                            setObservacionesContratoInput('');
                            setArchivoAnexoContrato(null);
                            setErrorTramiteContractual('');
                            setMostrarModalTramiteContractual(true);
                          }}
                          style={{ backgroundColor: '#7e22ce', borderColor: '#6b21a8' }}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm shadow-purple-500/20 hover:opacity-95 transition-all shrink-0"
                        >
                          <FileText className="w-3.5 h-3.5 text-white" />
                          + Agregar Avance a la Traza
                        </button>
                      </div>

                      {/* Listado histórico de la traza */}
                      {historicoTramitesContractuales.length > 0 ? (
                        <div className="space-y-2.5 pt-2 border-t border-purple-100">
                          {historicoTramitesContractuales.map((t: any, idx: number) => {
                            const p = t.parsed || {};
                            return (
                              <div
                                key={t.id || idx}
                                className="rounded-xl border border-purple-100 bg-white p-3.5 space-y-2 shadow-xs"
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px] pb-1.5 border-b border-purple-50">
                                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                                    <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0" />
                                    <span>{formatearFecha(t.fecha)}</span>
                                    <span className="text-slate-300">·</span>
                                    <span className="text-slate-600 font-medium">
                                      {p.registradoPor || t.usuario_email || 'Coordinación'}
                                    </span>
                                  </div>
                                  {p.procesoContractual && (
                                    <span className="px-2 py-0.5 rounded-md font-mono font-bold bg-purple-50 text-purple-800 border border-purple-200 self-start sm:self-auto">
                                      {p.procesoContractual}
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                  {p.radicadoOrfeo && (
                                    <div className="text-slate-600">
                                      <span className="font-bold text-slate-500 text-[10px] uppercase">Radicado:</span>{' '}
                                      <span className="font-semibold text-slate-800">{p.radicadoOrfeo}</span>
                                    </div>
                                  )}
                                  {p.presupuestoEstimadoCop && (
                                    <div className="text-slate-600">
                                      <span className="font-bold text-slate-500 text-[10px] uppercase">Valor estimado:</span>{' '}
                                      <span className="font-semibold text-slate-800">
                                        ${Number(p.presupuestoEstimadoCop).toLocaleString('es-CO')} COP
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {p.observaciones && (
                                  <p className="text-xs text-slate-700 bg-slate-50/80 rounded-lg p-2 border border-slate-100 leading-relaxed">
                                    {p.observaciones}
                                  </p>
                                )}

                                {p.anexoUrl && (
                                  <div className="pt-0.5">
                                    <a
                                      href={p.anexoUrl}
                                      target="_blank"
                                      rel="noreferrer noopener"
                                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold border border-purple-200 transition-colors"
                                    >
                                      <Paperclip className="w-3.5 h-3.5 text-purple-600" />
                                      <span>Ver anexo: {p.anexoNombre || 'Documento adjunto'}</span>
                                      <ExternalLink className="w-3 h-3 text-purple-400" />
                                    </a>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-purple-200 bg-white/60 p-4 text-center text-xs text-slate-500">
                          <FileText className="w-6 h-6 mx-auto mb-1 text-purple-300" />
                          No se han registrado trámites o soportes aún. Puedes agregar notas, radicados o documentos de soporte conforme avance la gestión.
                        </div>
                      )}
                    </div>
                  )}

{mostrarSeccionHistorico && (
                    <div
                      className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/60 via-white to-indigo-50/30 p-4 mt-5"
                      style={{ marginTop: '1.25rem' }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center border border-indigo-200 shadow-sm shrink-0">
                            <ScrollText className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                                Histórico de Asignaciones y Traza
                              </span>
                              <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200">
                                {Array.isArray((detalle as any)?.asignaciones) ? (detalle as any).asignaciones.length : 0}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Trazabilidad inmutable de asignaciones, valoraciones, prórrogas y cierres.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMostrarModalHistorico(true)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold shadow-sm transition-all hover:border-indigo-300 shrink-0"
                        >
                          <ScrollText className="w-3.5 h-3.5" />
                          Ver historial completo ({Array.isArray((detalle as any)?.asignaciones) ? (detalle as any).asignaciones.length : 0})
                        </button>
                      </div>
                    </div>
                  )}
            </>
              )}
            </div>

            {detalle && esAreaTI && (
              <div className="px-5 pb-4 -mt-3 bg-white">
                <label className="block text-xs font-bold text-slate-700 tracking-tight mb-1.5">
                  Observaciones de confirmación de recepción (opcional)
                </label>
                <textarea
                  value={aprobacionObservaciones}
                  onChange={(e) => setAprobacionObservaciones(e.target.value)}
                  rows={2}
                  placeholder="Ej: Recepción confirmada. Derivado a mesa de servicios TIC, ticket consecutivo TIC-2026-..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all resize-none placeholder:text-slate-400"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 p-5 border-t border-slate-200 bg-white shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                {detalle && (() => {
                  const areaTI = esAreaTI;
                  if (areaTI) {
                    if (estadoActual === 'REMITIDA_TI') {
                      return (
                        <div className="text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-3.5 py-2 rounded-xl flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-sky-600 flex-shrink-0" />
                          <span>Remisión confirmada y en curso con la Oficina TI</span>
                        </div>
                      );
                    }
                    return (
                      <>
                        {puedeAprobarRemisionTI && (
                          <button
                            type="button"
                            onClick={aprobarYAsignarHandler}
                            disabled={ejecutandoAprobar}
                            title="Aprobar la remisión a Oficina TI (confirmar recepción formal). No requiere asignación de técnico UMI."
                            className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm shadow-blue-500/20 transition-all active:scale-[0.98] whitespace-nowrap"
                          >
                            {ejecutandoAprobar ? (
                              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Procesando…</>
                            ) : (
                              <><ShieldCheck className="w-3.5 h-3.5" /> Aprobar remisión a TI</>
                            )}
                          </button>
                        )}
                        {puedeRechazarRemisionTI && (
                          <button
                            type="button"
                            onClick={abrirModalRechazo}
                            disabled={ejecutandoRechazo}
                            title="Rechazar la remisión a TI con motivo (solicitud retorna a unidad UMI para correcciones)"
                            className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed disabled:border-slate-200 text-rose-800 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Rechazar remisión
                          </button>
                        )}
                  </>
                    );
                  }
                  return (
                    <>
                      {puedeAprobarAsignarUMI && (
                        <button
                          type="button"
                          onClick={aprobarYAsignarHandler}
                          disabled={ejecutandoAprobar}
                          title="Aprobar solicitud y asignar técnico seleccionado (sugerido o manual)"
                          className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm shadow-blue-500/20 transition-all active:scale-[0.98] whitespace-nowrap"
                        >
                          {ejecutandoAprobar ? (
                            <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Procesando…</>
                          ) : (
                            <><ThumbsUp className="w-3.5 h-3.5" /> Aprobar y Asignar</>
                          )}
                        </button>
                      )}
                      {puedeRechazarUMI && (
                        <button
                          type="button"
                          onClick={abrirModalRechazo}
                          disabled={ejecutandoRechazo}
                          title="Rechazar solicitud con motivo obligatorio. El motivo es visible para el solicitante."
                          className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed disabled:border-slate-200 text-rose-800 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Rechazar
                        </button>
                      )}
                      {puedeRedistribuir && (
                        <button
                          type="button"
                          onClick={abrirModalRedistribucion}
                          disabled={ejecutandoRedist}
                          title="Redistribuir / reasignar técnico responsable (cambia responsable manteniendo o pasando a ASIGNADA)"
                          className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed disabled:border-slate-200 text-slate-800 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap"
                        >
                          <RedistribuirIcon className="w-3.5 h-3.5" />
                          Redistribuir
                        </button>
                      )}
                </>
                  );
                })()}

                {/* EFDS-1735 RF-INF-006: Botones flujo ejecución / valoración  */}
                {puedeConfirmarRecepcionMaterialesFinal && (
                  <button
                    type="button"
                    onClick={abrirConfirmarRecepcion}
                    disabled={bloqueado}
                    title={
                      tienePerm('infraestructura.solicitud.assign') || tienePerm('infraestructura.view_all')
                        ? 'Encargado UMI / Admin Funcional: confirma recepción física de materiales comprados/solicitados. Estado pasa a En ejecución.'
                        : 'Técnico asignado: confirma recepción de materiales directamente desde bodega y pasa a ejecución.'
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 disabled:cursor-not-allowed border border-amber-700 text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Confirmar recepción materiales
                  </button>
                )}
                {puedeIniciarEjecOValoracion && (
                  <>
                    {/* Iniciar Ejecución Directa: Solo si está en ASIGNADA y el alcance es evidente sin inspección */}
                    {estadoActual === 'ASIGNADA' && !esMantenimientoMayor && (
                      <button
                        type="button"
                        onClick={handleIniciarEjecucionDirecta}
                        disabled={bloqueado || !!idValoracionAbierta || Boolean(detalle?.requiereVoBo && !detalle?.voboAprobado)}
                        title="El alcance es evidente y no requiere inspección previa. Pasa ASIGNADA → EN_PROGRESO inmediatamente."
                        className={[
                          'inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm border',
                          idValoracionAbierta
                            ? 'bg-slate-400 border-slate-500 cursor-not-allowed'
                            : 'bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-400 disabled:cursor-not-allowed border-emerald-700',
                        ].join(' ')}
                      >
                        {ejecutandoInicioDirecto ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Iniciando...
                      </>
                        ) : (
                          <>
                            <PlayIcon className="w-3.5 h-3.5" />
                            Iniciar Ejecución Directa
                      </>
                        )}
                      </button>
                    )}

                    {/* Botón de Valoración:
                        Si estadoActual === 'ASIGNADA' -> "Iniciar Valoración en Campo" (pasa a EN_CAMPO_VALORACION).
                        Si estadoActual === 'EN_CAMPO_VALORACION' -> "Registrar Diagnóstico e Insumos" (abre el formulario). */}
                    {estadoActual === 'ASIGNADA' ? (
                      <button
                        type="button"
                        onClick={handleIniciarValoracionEnCampo}
                        disabled={bloqueado || iniciandoValoracion}
                        title="El técnico acude a inspeccionar el daño en sitio. La solicitud pasa formalmente a estado EN_CAMPO_VALORACION."
                        style={
                          esMantenimientoMayor
                            ? { backgroundColor: '#7e22ce', borderColor: '#6b21a8', color: '#ffffff' }
                            : undefined
                        }
                        className={[
                          'inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-md border',
                          esMantenimientoMayor
                            ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-700 ring-2 ring-purple-300/60'
                            : 'bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed border-blue-700',
                        ].join(' ')}
                      >
                        {iniciandoValoracion ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-white" />
                            <span>Iniciando valoración...</span>
                      </>
                        ) : (
                          <>
                            <ClipboarCheckIcon className="w-4 h-4 text-white shrink-0" />
                            <span className="text-white font-bold tracking-wide">
                              {esMantenimientoMayor
                                ? 'Iniciar Diagnóstico Técnico (Mayor)'
                                : 'Iniciar Valoración en Campo'}
                            </span>
                      </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIdValoracionSeleccionada(idValoracionAbierta);
                          setForzarEditableValoracion(true);
                          setMostrarDetalleValoracion(true);
                        }}
                        disabled={bloqueado}
                        title="Registrar diagnóstico técnico, alcance, tiempos y requerimiento de materiales/insumos."
                        style={
                          esMantenimientoMayor
                            ? { backgroundColor: '#7e22ce', borderColor: '#6b21a8', color: '#ffffff' }
                            : { backgroundColor: '#2563eb', borderColor: '#1d4ed8', color: '#ffffff' }
                        }
                        className={[
                          'inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-md border',
                          esMantenimientoMayor
                            ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-700 ring-2 ring-purple-300/60'
                            : 'bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed border-blue-700',
                        ].join(' ')}
                      >
                        <ClipboarCheckIcon className="w-4 h-4 text-white shrink-0" />
                        <span className="text-white font-bold tracking-wide">
                          {esMantenimientoMayor
                            ? 'Completar Diagnóstico Técnico (Mayor)'
                            : 'Registrar Diagnóstico e Insumos'}
                        </span>
                      </button>
                    )}



                    {/* EFDS-1735: Cierre formal por falta de disponibilidad de insumos */}
                    {puedeIniciarEjecOValoracion && (
                      <button
                        type="button"
                        onClick={() => {
                          setInsumosFaltantesCierre('');
                          setMotivoCierreFaltaInsumos('');
                          setErrorCierreFaltaInsumos('');
                          setMostrarModalCierreFaltaInsumos(true);
                        }}
                        disabled={bloqueado}
                        title="Cerrar solicitud formalmente si no se dispone de materiales ni alternativa viable de compra oportuna (EFDS-1735)."
                        style={{ backgroundColor: '#fff1f2', borderColor: '#fda4af', color: '#9f1239' }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm hover:bg-rose-100"
                      >
                        <PackageX className="w-3.5 h-3.5 text-rose-600" />
                        Cerrar por Falta de Insumos
                      </button>
                    )}

                    {esCategoriaElectricas48 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-bold whitespace-nowrap">
                        <Zap className="w-3.5 h-3.5" />
                        CS_002 Eléctricas · sólo Técnico Especializado
                      </span>
                    )}
              </>
                )}
                {puedeRegistrarRecepcionInsumosTecnico && (
                  ultimaRecepcionInsumosTecnico ? (
                    <button
                      type="button"
                      onClick={abrirModalVerificarInsumos}
                      title="Verificación técnica de insumos ya registrada. Clic para consultar."
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm"
                    >
                      <PackageCheck className="w-3.5 h-3.5 text-blue-600" />
                      Insumos: {ultimaRecepcionInsumosTecnico.resultado}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={abrirModalVerificarInsumos}
                      disabled={bloqueado}
                      title="Registrar verificación u observaciones técnicas de los insumos y materiales recibidos."
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed border border-blue-700 text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Verificar Insumos
                    </button>
                  )
                )}
                
                {estadoActual === 'EN_PROGRESO' && !voboBloqueantePendiente && !detalle?.requiereContratacion && (esAdminFuncionalInfra || (esResponsableTecnicoAsignado && !detalle?.voboAprobado && detalle?.estadoValoracion !== 'FINALIZADA')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMarcarContratacion('');
                      setMostrarModalMarcarContratacion(true);
                    }}
                    disabled={bloqueado}
                    title="Indicar que la ejecución en curso requiere compras adicionales o contratación externa (EFDS-2354)."
                    style={{ backgroundColor: '#fff1f2', borderColor: '#fecdd3', color: '#be123c' }}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm hover:brightness-95"
                  >
                    <ShoppingCart className="w-3.5 h-3.5 text-rose-700" />
                    Requiere Contratación / Compras
                  </button>
                )}

{voboBloqueantePendiente && estadoActual === 'EN_PROGRESO' && !yaCerradoTecnicamente && (
                  <button
                    type="button"
                    disabled
                    title="Esta solicitud requiere Visto Bueno institucional (VoBo) sobre la valoración técnica. Coordinación debe aprobar la valoración antes de permitir el cierre técnico."
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/80 text-amber-800 text-xs font-bold cursor-not-allowed shadow-none"
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    En espera de VoBo para Cierre
                  </button>
                )}
                {puedeCerrarTecnicamente && (
                  <button
                    type="button"
                    onClick={() => {
                      setForzarEdicionReaperturaCierre(!!conformidadRechazadaReabierta);
                      setOpenCierre(true);
                    }}
                    disabled={bloqueado}
                    title={
                      esMantenimientoMayor
                        ? 'Registrar Recibo a Satisfacción de Obra y Cierre Técnico: registrar trabajo realizado por contratista, costo final y acta/evidencias. Estado pasa a COMPLETADA.'
                        : 'Cerrar técnicamente la ejecución: registrar trabajo realizado, costo final y evidencias fotográficas mínimas (1). Estado pasa a COMPLETADA.'
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl border border-emerald-700 text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm hover:opacity-95"
                    style={{ backgroundColor: '#059669', color: '#ffffff' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                    {esMantenimientoMayor
                      ? 'Cierre / Recibo a Satisfacción de Obra'
                      : detalle?.requiereContratacion && (rolesNormConformidad.has('COORDINADOR_INFRAESTRUCTURA') || rolesNormConformidad.has('P5') || esAdminFuncionalInfra)
                      ? 'Validar Evidencias y Cerrar'
                      : 'Cierre Técnico'}
                  </button>
                )}
                {/* EFDS-1735: Ver Motivo de Cierre cuando fue cerrada por falta de insumos */}
                {esCerradaPorFaltaInsumos && (
                  <button
                    type="button"
                    onClick={() => setMostrarModalVerMotivoCierre(true)}
                    style={{ backgroundColor: '#fff1f2', borderColor: '#fecdd3', color: '#9f1239' }}
                    className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm hover:bg-rose-100"
                    title="Ver los materiales faltantes y el motivo formal por el cual se cerró la solicitud (EFDS-1735)."
                  >
                    <PackageX className="w-3.5 h-3.5 text-rose-600" />
                    Ver Motivo de Cierre
                  </button>
                )}

                {puedeVerCierreTecnico && !esCerradaPorFaltaInsumos && (
                  <button
                    type="button"
                    onClick={() => {
                      setForzarEdicionReaperturaCierre(false);
                      setOpenCierre(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap"
                    title="Ver el resumen de cierre técnico ya ejecutado (modo lectura)."
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {esMantenimientoMayor ? 'Ver Recibo a Satisfacción de Obra' : 'Ver cierre técnico'}
                  </button>
                )}
                {puedeConfirmarConformidad && (
                  <>
                    <button
                      type="button"
                      onClick={() => abrirConformidad('confirmar')}
                      disabled={bloqueado}
                      title="Como solicitante o responsable UMI confirma la conformidad del servicio y cierra la solicitud definitivamente (estado CERRADA)."
                      className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-400 disabled:cursor-not-allowed border border-emerald-700 text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      Confirmar conformidad
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirConformidad('rechazar')}
                      disabled={bloqueado}
                      title="Devolver la solicitud al técnico por inconsistencias. Debe detallar las observaciones (mínimo 20 caracteres). Estado retorna a EN_PROGRESO con nuevo SLA 24h."
                      className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 disabled:cursor-not-allowed border border-amber-700 text-white text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shadow-sm"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      Devolver por observaciones
                    </button>
                    {countdownConformidad && !countdownConformidad.vencido && (
                      <div
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ring-1 text-[11px] font-bold whitespace-nowrap bg-amber-50 text-amber-800 ring-amber-200"
                        title="Plazo restante para emitir tu respuesta de conformidad antes del cierre automático"
                      >
                        <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                        Plazo para responder: {countdownConformidad.texto}
                      </div>
                    )}
              </>
                )}
                {/* Banner cuando venció el plazo en la vista del solicitante pero aún está en COMPLETADA cerrándose */}
                {estadoActual === 'COMPLETADA' && usuarioEsSolicitanteOAsignador && countdownConformidad?.vencido && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ring-1 text-[11px] font-bold whitespace-nowrap bg-rose-50 text-rose-800 ring-rose-200">
                    <Clock className="w-3.5 h-3.5 text-rose-600 animate-spin" />
                    Plazo de conformidad vencido ({countdownConformidad.texto}) · Sincronizando cierre automático...
                  </div>
                )}
                {mostrarBannerPendienteConformidad && countdownConformidad && (
                  <div className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ring-1 text-[11px] font-bold whitespace-nowrap ${
                    countdownConformidad.vencido
                      ? 'bg-rose-50 text-rose-800 ring-rose-200'
                      : countdownConformidad.dias === 0 && countdownConformidad.horas <= 24
                        ? 'bg-amber-50 text-amber-800 ring-amber-200'
                        : 'bg-sky-50 text-sky-800 ring-sky-200'}`}>
                    <Clock className="w-3.5 h-3.5" />
                    {countdownConformidad.vencido
                      ? `Plazo de conformidad vencido (${countdownConformidad.texto}) · Cierre automático en proceso`
                      : `Pendiente conformidad usuario solicitante · ${countdownConformidad.texto}`}
                  </div>
                )}
                {resumenConformidadBadge && (
                  <div className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ring-1 text-[11px] font-bold whitespace-nowrap ${resumenConformidadBadge.cls}`}>
                    {(React.createElement(resumenConformidadBadge.icon, { className: 'w-3.5 h-3.5' }))}
                    {resumenConformidadBadge.label}
                  </div>
                )}
                {/* EFDS-1738 RF-INF-009 Vista readonly calificación servicio 1-5 */}
                {detalle?.resultadoConformidad === 'CONFIRMADA' &&
                  detalle?.calificacionServicio &&
                  detalle.calificacionServicio >= 1 &&
                  detalle.calificacionServicio <= 5 && (
                    <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl ring-1 ring-amber-200 bg-amber-50/70 text-[11px] font-bold whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5" aria-label={`Calificación ${detalle.calificacionServicio} de 5`}>
                        {[1, 2, 3, 4, 5].map((i) => (
                          <Star
                            key={i}
                            className={`w-3.5 h-3.5 ${i <= (detalle.calificacionServicio as 1 | 2 | 3 | 4 | 5)
                              ? 'text-amber-500 fill-amber-400'
                              : 'text-slate-300'
                              }`}
                            strokeWidth={1.8}
                          />
                        ))}
                      </div>
                      <span className="text-amber-800">
                        Calificación {detalle.calificacionServicio}/5
                        {detalle.responsableCalificacionDisplay && (
                          <> · {detalle.responsableCalificacionDisplay}</>
                        )}
                        {detalle.fechaCalificacion && (
                          <> · {formatearFecha(detalle.fechaCalificacion)}</>
                        )}
                      </span>
                    </div>
                  )}

              </div>
              <div className="flex flex-wrap items-center gap-3 ml-auto">
                {puedeReenviarTI && !ESTADOS_FINALES_O_BLOQUEADOS.includes(estadoActual) && (
                  <button
                    type="button"
                    onClick={abrirRemitir}
                    title="Remitir formalmente la solicitud a la Oficina de Tecnologías (nueva remisión con trazabilidad)"
                    className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-white hover:bg-blue-50 border border-blue-300 text-blue-800 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Reenviar a TI
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  Cerrar detalle
                </button>
              </div>
            </div>

            {mostrarRemitir && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.38)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => { if (e.target === e.currentTarget && !remitirEnviando) { setMostrarRemitir(false); setRemitirError(''); } }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 512,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-slate-100 bg-sky-50/60 rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center flex-shrink-0 shadow-sm">
                        <Send className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-black text-slate-900 tracking-tight">
                          Remitir solicitud a Oficina TI
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 max-w-md leading-relaxed">
                          Esta acción genera una nueva remisión formal con trazabilidad de Gestión de Calidad, cambia el área responsable actual a Oficina de Tecnologías y marca el tipo de atención como TECNOLÓGICA si no lo estaba.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMostrarRemitir(false); setRemitirError(''); }}
                      disabled={remitirEnviando}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar remisión"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {remitirError && (
                      <div className="flex items-start gap-3 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <div className="text-xs font-medium">{remitirError}</div>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Motivo de la remisión <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        value={remitirMotivo}
                        onChange={(e) => setRemitirMotivo(e.target.value)}
                        rows={4}
                        placeholder="Explique por qué se remite esta solicitud a la Oficina de Tecnologías de la Información. Mínimo 10 caracteres."
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-sky-200 focus:border-sky-500 border-slate-200 resize-none"
                      />
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Mínimo 10 caracteres</span>
                        <span className={remitirMotivo.trim().length >= 10 ? 'text-emerald-600 font-semibold' : ''}>{remitirMotivo.trim().length} caracteres</span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Consecutivo cruzado TI
                        <span className="font-normal text-slate-400 normal-case">(opcional)</span>
                      </label>
                      <input
                        type="text"
                        value={remitirConsecutivo}
                        onChange={(e) => setRemitirConsecutivo(e.target.value)}
                        placeholder="Ej: INC-2024-9821 o número de ticket mesa de ayuda SI"
                        maxLength={100}
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-sky-200 focus:border-sky-500 border-slate-200"
                      />
                      <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                        Número de ticket, incidente o solicitud asignado por la Oficina de TI para dar continuidad cruzada entre sistemas.
                      </p>
                    </div>
                  </div>
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-center justify-end gap-2 p-5 border-t border-slate-100 bg-slate-50 rounded-b-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => { setMostrarRemitir(false); setRemitirError(''); }}
                      disabled={remitirEnviando}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={confirmarRemitir}
                      disabled={remitirEnviando || remitirMotivo.trim().length < 10}
                      style={{
                        backgroundColor: (remitirEnviando || remitirMotivo.trim().length < 10) ? '#93c5fd' : '#0284c7',
                        color: '#ffffff',
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm shadow-sky-500/20 transition-all disabled:opacity-60 active:scale-[0.98]"
                    >
                      {remitirEnviando ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" style={{ color: '#ffffff' }} />
                          <span style={{ color: '#ffffff' }}>Remitiendo...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" style={{ color: '#ffffff' }} />
                          <span style={{ color: '#ffffff' }}>Confirmar remisión</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mostrarModalHistorico && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.38)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => { if (e.target === e.currentTarget) setMostrarModalHistorico(false); }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 768,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '2px solid #c7d2fe',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-center justify-between gap-4 p-4 sm:p-5 border-b border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-white"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl text-white flex items-center justify-center flex-shrink-0 shadow-md border border-indigo-700"
                        style={{ backgroundColor: '#4f46e5' }}
                      >
                        <ScrollText className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-black text-slate-900 tracking-tight">
                            Histórico de Asignaciones y Trazabilidad
                          </h3>
                          <span className="px-2.5 py-0.5 text-[10px] font-black rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200">
                            {Array.isArray((detalle as any)?.asignaciones) ? (detalle as any).asignaciones.length : 0} evento(s)
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Registro auditable inmutable de cambios de responsable, asignaciones y transiciones operativas.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMostrarModalHistorico(false)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors"
                      aria-label="Cerrar histórico"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-4 sm:p-6 space-y-4"
                  >
                    {(() => {
                      const arr: any[] = Array.isArray((detalle as any)?.asignaciones) ? (detalle as any).asignaciones : [];
                      if (arr.length === 0) {
                        return (
                          <div className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                            No hay historial de asignaciones registrado para esta solicitud.
                          </div>
                        );
                      }
                      return (
                        <ol className="relative border-l border-slate-200 ml-3.5 space-y-5 py-1.5">
                          {arr.slice()
                            .sort((a, b) => {
                              const da = new Date(a.fecha || 0).getTime();
                              const db = new Date(b.fecha || 0).getTime();
                              return isFinite(db) && isFinite(da) ? db - da : String(b.fecha || '').localeCompare(String(a.fecha || ''));
                            })
                            .map((entry, i) => {
                              const acc = String(entry.accion || 'DESCONOCIDA');
                              const esMayorSolicitud = esMantenimientoMayor || detalle?.clasificacionMantenimiento === 'MAYOR';
                              const esCierreMayor = acc === 'CIERRE_TECNICO' && (
                                esMayorSolicitud ||
                                String(entry.usuario_roles || '').includes('ADMINISTRADOR_FUNCIONAL_INFRA') ||
                                String(entry.tecnico_codigo || '').includes('P5') ||
                                String(entry.usuario_email || '').includes('coordinador')
                              );

                              const style = esCierreMayor
                                ? {
                                    badge: 'bg-purple-100 text-purple-900 border-purple-300',
                                    dot: 'bg-purple-700',
                                    colorHex: '#7e22ce',
                                    icon: Building2,
                                  }
                                : HISTORICO_ACCION_STYLE[acc] || {
                                    badge: 'bg-slate-100 text-slate-700 border-slate-200',
                                    dot: 'bg-slate-500',
                                    colorHex: '#64748b',
                                    icon: ClipboardList,
                                  };

                              const labelAccion = esCierreMayor
                                ? 'RECIBO A SATISFACCIÓN · OBRA MAYOR'
                                : acc.replace(/_/g, ' · ');

                              const motivoDisplay = esCierreMayor
                                ? String(entry.motivo || '').replace(/Cierre técnico registrado/i, 'Recibo a satisfacción de obra y supervisión técnica registrada')
                                : String(entry.motivo || '');

                              const IconoAccion = style.icon;
                              const obsJson = parseJsonSeguro(entry.observaciones);
                              const resumenSLA = (acc === 'EXTENSION_SLA_POR_INSUMOS' && obsJson) ? resumirExtensionSLA(obsJson) : null;
                              return (
                                <li key={entry.id || `hist-${i}`} className="ml-6 relative">
                                  <span
                                    className={`absolute -left-[17px] -top-0.5 flex items-center justify-center w-7 h-7 rounded-full border-[3px] border-white shadow-md ring-1 ring-slate-200`}
                                    style={{ backgroundColor: style.colorHex || '#64748b' }}
                                    title={acc}
                                  >
                                    <IconoAccion className="w-3.5 h-3.5 text-white" />
                                  </span>
                                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-[0.08em] border shadow-[0_1px_0_rgba(0,0,0,0.04)] ${style.badge}`}>
                                          <IconoAccion className="w-3 h-3" />
                                          {labelAccion}
                                        </span>
                                        {entry.tecnico_codigo && (
                                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-50 text-slate-700 border border-slate-200">
                                            <User className="w-3 h-3 text-slate-500" />
                                            <span className="font-mono text-slate-700">{entry.tecnico_codigo}</span>
                                            {entry.tecnico_nombre_display && (
                                              <span className="text-slate-600">· {String(entry.tecnico_nombre_display).split(' · ').pop() || entry.tecnico_nombre_display}</span>
                                            )}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-xl whitespace-nowrap">
                                        <Calendar className="w-3 h-3 text-slate-400" />
                                        {formatearFecha(entry.fecha)}
                                      </div>
                                    </div>

                                    <div className="space-y-2">
                                      {entry.motivo && (
                                        <div className="flex items-start gap-2">
                                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 mt-1 px-1.5 py-0.5 rounded-md bg-slate-100">
                                            Motivo
                                          </span>
                                          <span className="text-slate-700 leading-relaxed whitespace-pre-wrap font-medium bg-slate-50/70 px-3 py-2 rounded-xl border border-slate-200 flex-1 text-[12px]">
                                            {motivoDisplay}
                                          </span>
                                        </div>
                                      )}

                                      {(resumenSLA || (!obsJson && entry.observaciones)) && (
                                        <div className="flex items-start gap-2">
                                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 mt-1 px-1.5 py-0.5 rounded-md bg-orange-50 text-orange-600 border border-orange-100">
                                            {resumenSLA ? 'Ajuste SLA' : 'Observaciones'}
                                          </span>
                                          <span className="text-slate-600 leading-relaxed whitespace-pre-wrap flex-1 text-[12px]">
                                            {resumenSLA || String(entry.observaciones)}
                                          </span>
                                        </div>
                                      )}

                                      {obsJson && (acc === 'EXTENSION_SLA_POR_INSUMOS') && (
                                        <div className="grid grid-cols-3 gap-2 text-[11px] ml-10 border-l-2 border-orange-200 pl-3">
                                          {obsJson.diasAdicionales != null && (
                                            <div className="bg-orange-50 border border-orange-200 rounded-xl p-2 text-center">
                                              <div className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">Días extra</div>
                                              <div className="text-orange-800 font-black text-base leading-none mt-1">+{Number(obsJson.diasAdicionales)}</div>
                                            </div>
                                          )}
                                          {obsJson.fechaOriginal && (
                                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                                              <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Tope original</div>
                                              <div className="text-slate-800 font-bold text-[11px] leading-snug mt-1">
                                                {new Date(obsJson.fechaOriginal).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}
                                              </div>
                                            </div>
                                          )}
                                          {obsJson.fechaNueva && (
                                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2 text-center">
                                              <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Nuevo tope</div>
                                              <div className="text-emerald-900 font-bold text-[11px] leading-snug mt-1">
                                                {new Date(obsJson.fechaNueva).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {obsJson && (acc === 'RECEPCION_INSUMOS_TECNICO') && (
                                        <div className="space-y-1.5 ml-10 border-l-2 border-teal-200 pl-3">
                                          <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-teal-100 text-teal-800 border border-teal-200">
                                              Resultado: {obsJson.resultado || entry.motivo || 'COMPLETA'}
                                            </span>
                                          </div>
                                          {obsJson.observaciones && (
                                            <p className="text-xs text-slate-600 leading-relaxed font-medium">
                                              {obsJson.observaciones}
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 mt-2 border-t border-dashed border-slate-200">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px]">
                                          <User className="w-3 h-3 text-slate-400" />
                                          <span className="font-bold text-slate-500 shrink-0">Usuario:</span>
                                          <span className="font-semibold text-slate-700">
                                            {entry.usuario_nombre ? `${entry.usuario_nombre} (${entry.usuario_email || 'Sistema'})` : (entry.usuario_email || 'Sistema')}
                                          </span>
                                          {entry.usuario_cargo && (
                                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
                                              Cargo: {entry.usuario_cargo}
                                            </span>
                                          )}
                                          {entry.usuario_id && (
                                            <span className="text-slate-400 font-mono text-[10px]" title={String(entry.usuario_id)}>
                                              id·{String(entry.usuario_id).slice(0, 8)}
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                      {entry.usuario_roles && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="text-[10px] font-bold text-slate-500">Rol activo:</span>
                                          {(String(entry.usuario_roles).split(',').filter(Boolean) || []).map((rol, j) => {
                                            const rolClean = rol.trim();
                                            const rolColor =
                                              rolClean === 'SUPER_ADMIN' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                                                rolClean === 'USER' ? 'bg-slate-50 text-slate-700 border-slate-200' :
                                                  rolClean === 'ADMIN' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                                    'bg-slate-50 text-slate-700 border-slate-200';
                                            return (
                                              <span key={j} className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-xl border ${rolColor}`}>
                                                {rolClean}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                        </ol>
                      );
                    })()}
                  </div>

                  <div
                    style={{ flexShrink: 0 }}
                    className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end"
                  >
                    <button
                      type="button"
                      onClick={() => setMostrarModalHistorico(false)}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-all"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mostrarModalRechazar && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.38)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => { if (e.target === e.currentTarget && !ejecutandoRechazo) { setMostrarModalRechazar(false); setErrorRechazo(''); } }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 512,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '2px solid #fecdd3',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-rose-100 bg-gradient-to-br from-rose-50 via-white to-white rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center flex-shrink-0 shadow-md ring-2 ring-rose-100">
                        <IconRechazar className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-black text-slate-900 tracking-tight">
                          Rechazar solicitud de mantenimiento
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 max-w-md leading-relaxed">
                          <span className="font-bold text-rose-700">RF-INF-005 AC-02:</span> El motivo es <span className="font-black underline">OBLIGATORIO</span> (mínimo 10 caracteres) y será <span className="font-black">VISIBLE para el solicitante</span> en el detalle de la solicitud.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMostrarModalRechazar(false); setErrorRechazo(''); }}
                      disabled={ejecutandoRechazo}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar rechazo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {errorRechazo && (
                      <div className="flex items-start gap-3 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <div className="text-xs font-medium leading-5">{errorRechazo}</div>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-black text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Motivo de rechazo <span className="text-rose-600">*</span>
                        <span className="font-normal text-slate-400 normal-case">(mínimo 10 caracteres)</span>
                      </label>
                      <textarea
                        value={rechazoMotivo}
                        onChange={(e) => setRechazoMotivo(e.target.value)}
                        rows={5}
                        placeholder="Explique detalladamente por qué se rechaza esta solicitud (ej: falta de información, novedad no corresponde al alcance UMI, solicitud duplicada, etc.). Este texto se mostrará al ciudadano/solicitante."
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-rose-200 focus:border-rose-500 border-rose-200 resize-none"
                      />
                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="text-slate-400 font-semibold">Mínimo 10 caracteres · máximo 500</span>
                        <span className={`font-bold ${rechazoMotivo.trim().length === 0
                          ? 'text-slate-400'
                          : rechazoMotivo.trim().length < 10
                            ? 'text-rose-600'
                            : 'text-emerald-600'
                          }`}>
                          {rechazoMotivo.trim().length} caracteres
                          {rechazoMotivo.trim().length < 10 ? ` · faltan ${10 - rechazoMotivo.trim().length}` : ' · OK'}
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Observaciones internas
                        <span className="font-normal text-slate-400 normal-case">(opcional, NO visible solicitante)</span>
                      </label>
                      <textarea
                        value={rechazoObservaciones}
                        onChange={(e) => setRechazoObservaciones(e.target.value)}
                        rows={2}
                        placeholder="Notas internas de gestión para trazabilidad UMI (no se mostrarán al solicitante)."
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-slate-200 focus:border-slate-500 border-slate-200 resize-none"
                      />
                    </div>
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-5 font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Al confirmar: el estado pasará a <strong>RECHAZADA</strong>, se limpiará el responsable asignado y se creará una entrada en <strong>Histórico Asignaciones</strong> con trazabilidad completa de usuario, fecha y roles. Esta acción se puede revertir usando Redistribuir (que vuelve a ASIGNADA).
                      </span>
                    </div>
                  </div>
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-center justify-end gap-2 p-5 border-t border-slate-100 bg-slate-50 rounded-b-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => { setMostrarModalRechazar(false); setErrorRechazo(''); }}
                      disabled={ejecutandoRechazo}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100 transition-colors disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={confirmarRechazoHandler}
                      disabled={ejecutandoRechazo || rechazoMotivo.trim().length < 10}
                      style={{
                        backgroundColor: (ejecutandoRechazo || rechazoMotivo.trim().length < 10) ? '#f43f5e' : '#e11d48',
                        color: '#ffffff',
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm shadow-rose-500/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.98]"
                    >
                      {ejecutandoRechazo ? (
                        <><Loader2 className="w-4 h-4 animate-spin" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Procesando…</span></>
                      ) : (
                        <><ThumbsDown className="w-4 h-4" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Confirmar rechazo</span></>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mostrarModalRedistribuir && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.38)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => { if (e.target === e.currentTarget && !ejecutandoRedist) { setMostrarModalRedistribuir(false); setErrorRedist(''); } }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 512,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '2px solid #c7d2fe',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-white rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-md ring-2 ring-blue-100">
                        <RedistribuirIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-black text-slate-900 tracking-tight">
                          Redistribuir / Reasignar técnico
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 max-w-md leading-relaxed">
                          <span className="font-bold text-indigo-700">Reasignación:</span> Cambia el técnico asignado. Si el estado actual es RECIBIDA o RECHAZADA → automáticamente pasa a <strong>ASIGNADA</strong>. Si ya está ASIGNADA, EN_ANÁLISIS o EN_PROGRESO → mantiene el estado y solo cambia el responsable.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMostrarModalRedistribuir(false); setErrorRedist(''); }}
                      disabled={ejecutandoRedist}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar redistribución"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {errorRedist && (
                      <div className="flex items-start gap-3 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <div className="text-xs font-medium leading-5">{errorRedist}</div>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-black text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Técnico de destino <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <select
                          value={redistTecnicoCodigo}
                          onChange={(e) => setRedistTecnicoCodigo(e.target.value)}
                          className="w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm font-semibold text-slate-700 shadow-sm outline-none transition-all focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                          disabled={cargandoTecnicos}
                        >
                          <option value="">— Seleccione el técnico a asignar —</option>
                          {(tecnicosRedistFiltrados.length > 0 ? tecnicosRedistFiltrados : []).map((t, i) => (
                            <option key={`${t.codigo || i}`} value={t.codigo}>
                              [{t.codigo}] {t.nombreDisplay || t.nombre} · Carga vigente {t.cargaVigente ?? 0}
                              {Array.isArray(t.metadata?.especialidades) && t.metadata.especialidades.length > 0
                                ? ` (${(t.metadata.especialidades as string[]).join('/')})`
                                : ''}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      </div>
                      {cargandoTecnicos && (
                        <div className="mt-1.5 text-[11px] text-indigo-600 font-semibold flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Cargando catálogo de técnicos…
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Motivo de la redistribución
                        <span className="font-normal text-slate-400 normal-case">(opcional)</span>
                      </label>
                      <textarea
                        value={redistMotivo}
                        onChange={(e) => setRedistMotivo(e.target.value)}
                        rows={3}
                        placeholder="Explique por qué se reasigna (ej: disponibilidad, cambio de turno, capacidad del técnico, especialidad más adecuada, corrección de asignación inicial, etc.)."
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 border-slate-200 resize-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Observaciones internas
                        <span className="font-normal text-slate-400 normal-case">(opcional)</span>
                      </label>
                      <textarea
                        value={redistObservaciones}
                        onChange={(e) => setRedistObservaciones(e.target.value)}
                        rows={2}
                        placeholder="Notas internas para auditoría / trazabilidad."
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-slate-200 focus:border-slate-500 border-slate-200 resize-none"
                      />
                    </div>
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 text-indigo-900 text-[11px] leading-5 font-semibold">
                      <RotateCcw className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Se crea una nueva entrada en el Histórico Asignaciones con el cambio de responsable y trazabilidad completa. Si el estado era RECHAZADA → se limpia el motivoRechazo y pasa a ASIGNADA.
                      </span>
                    </div>
                  </div>
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-center justify-end gap-2 p-5 border-t border-slate-100 bg-slate-50 rounded-b-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => { setMostrarModalRedistribuir(false); setErrorRedist(''); }}
                      disabled={ejecutandoRedist}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100 transition-colors disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={confirmarRedistribucionHandler}
                      disabled={ejecutandoRedist || !redistTecnicoCodigo.trim() || cargandoTecnicos}
                      style={{
                        backgroundColor: (ejecutandoRedist || !redistTecnicoCodigo.trim() || cargandoTecnicos) ? '#6366f1' : '#4f46e5',
                        color: '#ffffff',
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.98]"
                    >
                      {ejecutandoRedist ? (
                        <><Loader2 className="w-4 h-4 animate-spin" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Procesando…</span></>
                      ) : (
                        <><RedistribuirIcon className="w-4 h-4" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Confirmar redistribución</span></>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------------- */}
            {/* EFDS-1735 RF-INF-006: Modal confirmación recepción materiales       */}
            {/* ------------------------------------------------------------------- */}
            {mostrarModalConfirmarRecepcion && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.38)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => { if (e.target === e.currentTarget && !ejecutandoRecepcion) { setMostrarModalConfirmarRecepcion(false); setErrorRecepcion(''); } }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 512,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-slate-100 bg-amber-50/60 rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0 shadow-sm">
                        <Truck className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-black text-slate-900 tracking-tight">
                          Confirmar recepción de materiales
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 max-w-md leading-relaxed">
                          <strong>Encargado UMI</strong> confirma la recepción física de todos los materiales y repuestos solicitados en la valoración. El estado pasará automáticamente a <strong>EN_PROGRESO</strong> y el técnico asignado podrá iniciar la ejecución.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMostrarModalConfirmarRecepcion(false); setErrorRecepcion(''); }}
                      disabled={ejecutandoRecepcion}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar confirmación recepción"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {errorRecepcion && (
                      <div className="flex items-start gap-3 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <div className="text-xs font-medium">{errorRecepcion}</div>
                      </div>
                    )}
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 text-indigo-900 text-[11px] leading-5 font-semibold">
                      <RotateCcw className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Se creará una nueva entrada en el Histórico Asignaciones con la acción <strong>RECEPCION_MATERIALES_Y_PASO_A_EJECUCION</strong> para trazabilidad de Gestión de Calidad.
                      </span>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 tracking-wide inline-flex items-center gap-1.5">
                        Observaciones de recepción
                        <span className="font-normal text-slate-400 normal-case">(opcional)</span>
                      </label>
                      <textarea
                        value={recepcionObservaciones}
                        onChange={(e) => setRecepcionObservaciones(e.target.value)}
                        rows={3}
                        placeholder="Entrega de materiales 4 tubos PVC 1/2, 1 rollo teflón, 1 tubo silicona neutra 280ml. Proveedor Ferretería La 38, remisión #F-02045."
                        className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 focus:ring-amber-200 focus:border-amber-500 border-slate-200 resize-none"
                      />
                    </div>
                  </div>
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-center justify-end gap-2 p-5 border-t border-slate-100 bg-slate-50 rounded-b-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => { setMostrarModalConfirmarRecepcion(false); setErrorRecepcion(''); }}
                      disabled={ejecutandoRecepcion}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100 transition-colors disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmarRecepcion}
                      disabled={ejecutandoRecepcion}
                      style={{
                        backgroundColor: ejecutandoRecepcion ? '#fcd34d' : '#d97706',
                        color: '#ffffff',
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold shadow-sm shadow-amber-500/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.98]"
                    >
                      {ejecutandoRecepcion ? (
                        <><Loader2 className="w-4 h-4 animate-spin" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Procesando…</span></>
                      ) : (
                        <><Truck className="w-4 h-4" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Confirmar recepción</span></>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mostrarModalVerificarInsumos && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.38)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => {
                  if (e.target === e.currentTarget && !enviandoVerifInsumos) {
                    setMostrarModalVerificarInsumos(false);
                    setErrorVerifInsumos('');
                  }
                }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 520,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-slate-100 bg-teal-50/70 rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="w-10 h-10 rounded-xl text-white flex items-center justify-center flex-shrink-0 shadow-md border border-teal-700"
                        style={{ backgroundColor: '#0d9488' }}
                      >
                        <PackageCheck className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-black text-slate-900 tracking-tight">
                            Recepción Técnica de Insumos
                          </h3>
                          <span className="font-mono text-xs font-bold text-teal-800 bg-teal-100 px-2 py-0.5 rounded-lg border border-teal-200">
                            {detalle?.consecutivo}
                          </span>
                          {ultimaRecepcionInsumosTecnico && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-lg border border-emerald-300">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              Registrada
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          {ultimaRecepcionInsumosTecnico
                            ? 'Verificación registrada por el personal técnico en campo. Registro único asentado en el historial.'
                            : 'Verificación en campo por el técnico asignado. Registra la conformidad de los insumos una sola vez.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarModalVerificarInsumos(false);
                        setErrorVerifInsumos('');
                      }}
                      disabled={enviandoVerifInsumos}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar verificación"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {errorVerifInsumos && (
                      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 mt-0.5" />
                        <span>{errorVerifInsumos}</span>
                      </div>
                    )}

                    {ultimaRecepcionInsumosTecnico ? (
                      <div className="space-y-4">
                        <div
                          className={`p-4 rounded-2xl border flex items-start gap-3.5 ${
                            ultimaRecepcionInsumosTecnico.resultado === 'COMPLETA'
                              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
                              : ultimaRecepcionInsumosTecnico.resultado === 'PARCIAL'
                                ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                                : 'border-rose-200 bg-rose-50/80 text-rose-950'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm ${
                              ultimaRecepcionInsumosTecnico.resultado === 'COMPLETA'
                                ? 'bg-emerald-600 text-white'
                                : ultimaRecepcionInsumosTecnico.resultado === 'PARCIAL'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-rose-600 text-white'
                            }`}
                          >
                            {ultimaRecepcionInsumosTecnico.resultado === 'COMPLETA' && (
                              <CheckCircle2 className="w-5 h-5" />
                            )}
                            {ultimaRecepcionInsumosTecnico.resultado === 'PARCIAL' && (
                              <Clock className="w-5 h-5" />
                            )}
                            {ultimaRecepcionInsumosTecnico.resultado === 'OBSERVADA' && (
                              <AlertTriangle className="w-5 h-5" />
                            )}
                          </div>
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black uppercase tracking-wider">
                                Estado:{' '}
                                {ultimaRecepcionInsumosTecnico.resultado === 'COMPLETA'
                                  ? 'Completa (Insumos conformes)'
                                  : ultimaRecepcionInsumosTecnico.resultado === 'PARCIAL'
                                    ? 'Parcial (Faltan ítems)'
                                    : 'Observada (Novedades o averías)'}
                              </span>
                            </div>
                            <div className="text-[11px] opacity-80 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                              {ultimaRecepcionInsumosTecnico.tecnico && (
                                <span>
                                  <strong>Técnico:</strong> {ultimaRecepcionInsumosTecnico.tecnico}
                                </span>
                              )}
                              {ultimaRecepcionInsumosTecnico.fecha && (
                                <span>
                                  <strong>Fecha:</strong> {formatearFecha(ultimaRecepcionInsumosTecnico.fecha)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                            Observaciones técnicas registradas
                          </label>
                          {ultimaRecepcionInsumosTecnico.observaciones ? (
                            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed font-medium">
                              {ultimaRecepcionInsumosTecnico.observaciones}
                            </div>
                          ) : (
                            <div className="p-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400 italic">
                              Sin observaciones técnicas adicionales reportadas.
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-[11px]">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <span>
                            Esta verificación es definitiva y quedó asentada en el histórico de asignaciones y traza de la solicitud.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                            Estado de los Insumos Recibidos *
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setVerifResultado('COMPLETA')}
                              className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                                verifResultado === 'COMPLETA'
                                  ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/20 shadow-sm'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="text-xs font-bold text-emerald-800">COMPLETA</span>
                                <CheckCircle2 className={`w-4 h-4 ${verifResultado === 'COMPLETA' ? 'text-emerald-600' : 'text-slate-300'}`} />
                              </div>
                              <span className="text-[11px] text-slate-500 leading-tight">
                                Insumos completos y conformes.
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setVerifResultado('PARCIAL')}
                              className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                                verifResultado === 'PARCIAL'
                                  ? 'border-amber-500 bg-amber-50/80 ring-2 ring-amber-500/20 shadow-sm'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="text-xs font-bold text-amber-800">PARCIAL</span>
                                <Clock className={`w-4 h-4 ${verifResultado === 'PARCIAL' ? 'text-amber-600' : 'text-slate-300'}`} />
                              </div>
                              <span className="text-[11px] text-slate-500 leading-tight">
                                Faltan ítems secundarios.
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setVerifResultado('OBSERVADA')}
                              className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                                verifResultado === 'OBSERVADA'
                                  ? 'border-rose-500 bg-rose-50/80 ring-2 ring-rose-500/20 shadow-sm'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="text-xs font-bold text-rose-800">OBSERVADA</span>
                                <AlertTriangle className={`w-4 h-4 ${verifResultado === 'OBSERVADA' ? 'text-rose-600' : 'text-slate-300'}`} />
                              </div>
                              <span className="text-[11px] text-slate-500 leading-tight">
                                Novedades o averías.
                              </span>
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                            Observaciones técnicas de los insumos (opcional)
                          </label>
                          <textarea
                            rows={3}
                            value={verifObservaciones}
                            onChange={(e) => setVerifObservaciones(e.target.value)}
                            placeholder="Ej: Materiales recibidos conformes en bodega. Referencias y cantidades coinciden con la solicitud..."
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 transition-all resize-none"
                          />
                          <p className="text-[11px] text-slate-400">
                            Quedará grabado de forma inmutable en el historial de asignaciones de la solicitud (registro único).
                          </p>
                        </div>
                  </>
                    )}
                  </div>

                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-center justify-end gap-2.5 p-4 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl"
                  >
                    {ultimaRecepcionInsumosTecnico ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMostrarModalVerificarInsumos(false);
                          setErrorVerifInsumos('');
                        }}
                        className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-all shadow-sm"
                      >
                        Cerrar
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setMostrarModalVerificarInsumos(false);
                            setErrorVerifInsumos('');
                          }}
                          disabled={enviandoVerifInsumos}
                          className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleGuardarVerifInsumos}
                          disabled={enviandoVerifInsumos}
                          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {enviandoVerifInsumos ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Guardando...
                        </>
                          ) : (
                            <>
                              <PackageCheck className="w-3.5 h-3.5" />
                              Guardar Verificación
                        </>
                          )}
                        </button>
                  </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Modal de Registro de Visto Bueno (VoBo) */}
            {mostrarModalVoBo && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.4)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => {
                  if (e.target === e.currentTarget && !ejecutandoVoBo) {
                    setMostrarModalVoBo(false);
                    setErrorVoBo('');
                  }
                }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 500,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-slate-100 bg-violet-50/70 rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-violet-600 text-white flex items-center justify-center flex-shrink-0 shadow-md ring-2 ring-violet-100">
                        <BadgeCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-black text-slate-900 tracking-tight">
                            Emitir Visto Bueno (VoBo)
                          </h3>
                          <span className="font-mono text-xs font-bold text-violet-800 bg-violet-100 px-2 py-0.5 rounded-lg border border-violet-200">
                            {detalle?.consecutivo}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          Decisión formal sobre la valoración técnica y el alcance de los trabajos.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarModalVoBo(false);
                        setErrorVoBo('');
                      }}
                      disabled={ejecutandoVoBo}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar modal de VoBo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {errorVoBo && (
                      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 mt-0.5" />
                        <span>{errorVoBo}</span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                        Decisión de Visto Bueno
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setVoboDecision(true)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                            voboDecision
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-200'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black">
                              {detalle?.requiereContratacion ? "Avalar Contratación / Compra" : "Aprobar VoBo"}
                            </span>
                            {voboDecision && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            Avalar la valoración técnica para continuar el flujo.
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoboDecision(false)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                            !voboDecision
                              ? 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-200'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black">
                              {detalle?.requiereContratacion ? "Observar / Desestimar" : "Con Observaciones"}
                            </span>
                            {!voboDecision && <AlertCircle className="w-4 h-4 text-amber-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            Requiere ajustes o aclaraciones del técnico.
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                        Observaciones y Justificación {voboDecision ? '(opcional)' : '(obligatorio)'}
                      </label>
                      <textarea
                        rows={3}
                        value={voboObservacionesInput}
                        onChange={(e) => setVoboObservacionesInput(e.target.value)}
                        placeholder={
                          voboDecision
                            ? 'Detalles de aprobación, recomendaciones o notas para el técnico...'
                            : 'Especifique qué insumos o diagnósticos requieren ajuste...'
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-300 focus:border-violet-500 resize-none transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                        Anexo / Soporte Documental (Opcional)
                      </label>
                      {archivoAnexoVoBo ? (
                        <div className="flex items-center justify-between p-2.5 rounded-xl border border-violet-200 bg-violet-50/50">
                          <div className="flex items-center gap-2 min-w-0">
                            <Paperclip className="w-4 h-4 text-violet-600 shrink-0" />
                            <span className="text-xs font-semibold text-violet-900 truncate">
                              {archivoAnexoVoBo.name}
                            </span>
                            <span className="text-[10px] text-violet-500 shrink-0">
                              ({formatearTamano(archivoAnexoVoBo.size)})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setArchivoAnexoVoBo(null)}
                            disabled={ejecutandoVoBo}
                            className="p-1 rounded-lg hover:bg-violet-100 text-violet-700 transition-colors disabled:opacity-50"
                            title="Quitar archivo"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-violet-400 bg-slate-50/50 hover:bg-violet-50/30 cursor-pointer transition-all">
                          <Upload className="w-4 h-4 text-slate-500" />
                          <span className="text-xs font-medium text-slate-600">
                            Adjuntar PDF, oficio, cotización o soporte
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            disabled={ejecutandoVoBo}
                            accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) setArchivoAnexoVoBo(file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5 rounded-b-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarModalVoBo(false);
                        setArchivoAnexoVoBo(null);
                        setErrorVoBo('');
                      }}
                      disabled={ejecutandoVoBo}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-white transition-all disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={registrarVoBoHandler}
                      disabled={ejecutandoVoBo}
                      style={{
                        backgroundColor: ejecutandoVoBo ? '#a78bfa' : '#7c3aed',
                        color: '#ffffff',
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-sm shadow-violet-500/20 transition-all disabled:opacity-60"
                    >
                      {ejecutandoVoBo ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Registrando...</span>
                        </>
                      ) : (
                        <>
                          <BadgeCheck className="w-3.5 h-3.5" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>{voboDecision ? (detalle?.requiereContratacion ? "Confirmar Aval de Contratación" : "Confirmar VoBo") : "Registrar con Observaciones"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Modal de Registro de VoBo de Cierre Técnico Territorial DT (RF-INF-013 / RF-INF-005) */}
            {mostrarModalVoBoCierreDt && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.45)',
                  backdropFilter: 'blur(2px)',
                  WebkitBackdropFilter: 'blur(2px)',
                  overflow: 'hidden',
                }}
                onClick={(e) => {
                  if (e.target === e.currentTarget && !enviandoVoBoCierreDt) {
                    setMostrarModalVoBoCierreDt(false);
                    setErrorVoBoCierreDt('');
                  }
                }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 520,
                    maxHeight: 'calc(100% - 24px)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    border: '1px solid #fcd34d',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ flexShrink: 0 }}
                    className="flex items-start justify-between gap-4 p-5 border-b border-amber-100 bg-amber-50/80 rounded-t-2xl"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center flex-shrink-0 shadow-md ring-2 ring-amber-100">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-black text-slate-900 tracking-tight">
                            VoBo de Cierre Técnico Territorial (DT)
                          </h3>
                          <span className="font-mono text-xs font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-300">
                            {detalle?.consecutivo}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          Conformidad y recibido técnico por parte de la Dirección Territorial / CETAP.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarModalVoBoCierreDt(false);
                        setErrorVoBoCierreDt('');
                      }}
                      disabled={enviandoVoBoCierreDt}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 transition-colors disabled:opacity-50"
                      aria-label="Cerrar modal de VoBo DT"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div
                    style={{
                      flex: '1 1 0%',
                      minHeight: 0,
                      overflowY: 'auto',
                    }}
                    className="p-5 space-y-4"
                  >
                    {errorVoBoCierreDt && (
                      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 mt-0.5" />
                        <span>{errorVoBoCierreDt}</span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                        Concepto Técnico de la Dirección Territorial
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setVoboCierreDtDecision(true)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                            voboCierreDtDecision
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-200'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black">VoBo Conforme / Aprobado</span>
                            {voboCierreDtDecision && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            Los trabajos o bienes recibidos satisfacen las necesidades técnicas en la territorial.
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoboCierreDtDecision(false)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                            !voboCierreDtDecision
                              ? 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-200'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black">Con Observaciones</span>
                            {!voboCierreDtDecision && <AlertCircle className="w-4 h-4 text-amber-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            Presenta reparos, pendientes de entrega o inconformidades en el CETAP o sede.
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                        Observaciones y Concepto DT {voboCierreDtDecision ? '(opcional)' : '(obligatorio)'}
                      </label>
                      <textarea
                        rows={3}
                        value={voboCierreDtObservaciones}
                        onChange={(e) => setVoboCierreDtObservaciones(e.target.value)}
                        placeholder={
                          voboCierreDtDecision
                            ? 'Detalles de satisfacción, acta de entrega territorial o notas de conformidad...'
                            : 'Especifique los defectos, faltantes o motivos por los que no se aprueba el cierre...'
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-500 resize-none transition-all"
                      />
                    </div>
                  </div>

                  <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5 rounded-b-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarModalVoBoCierreDt(false);
                        setErrorVoBoCierreDt('');
                      }}
                      disabled={enviandoVoBoCierreDt}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-white transition-all disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={registrarVoBoCierreDtHandler}
                      disabled={enviandoVoBoCierreDt}
                      style={{
                        backgroundColor: enviandoVoBoCierreDt ? '#fcd34d' : '#d97706',
                        color: '#ffffff',
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm shadow-amber-500/20 transition-all disabled:opacity-60"
                    >
                      {enviandoVoBoCierreDt ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>Registrando...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" style={{ color: '#ffffff' }} /> <span style={{ color: '#ffffff' }}>{voboCierreDtDecision ? "Confirmar VoBo DT Aprobado" : "Registrar VoBo DT con Observaciones"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>

  
      {/* Modal Vincular / Actualizar Trámite Contractual (EFDS-2353) */}
      {mostrarModalTramiteContractual && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100050,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          className="animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !enviandoTramiteContractual) {
              setMostrarModalTramiteContractual(false);
            }
          }}
        >
          <div className="bg-white rounded-2xl max-w-lg w-full border border-purple-200 shadow-2xl overflow-hidden space-y-4">
            <div
              className="p-4 sm:p-5 text-white flex items-center justify-between border-b border-purple-800"
              style={{ backgroundColor: '#7e22ce' }}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="font-black text-sm tracking-tight text-white">
                    Registrar en la Traza de Gestión
                  </h3>
                  <p className="text-[11px] text-purple-100">
                    Solicitud #{detalle?.consecutivo} · Bitácora de seguimiento
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalTramiteContractual(false)}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              {errorTramiteContractual && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorTramiteContractual}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Asunto o Concepto (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Cotización, gestión externa, novedad..."
                    value={procesoContractualInput}
                    onChange={(e) => setProcesoContractualInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Valor o Costo Estimado COP (Opcional)
                  </label>
                  <input
                    type="number"
                    placeholder="Ej. 45000000"
                    value={presupuestoContratoInput}
                    onChange={(e) => setPresupuestoContratoInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-500 text-slate-800 font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  Notas / Detalle de la Gestión
                </label>
                <textarea
                  rows={3}
                  placeholder="Describe la novedad, avance, acuerdos o gestión realizada..."
                  value={observacionesContratoInput}
                  onChange={(e) => setObservacionesContratoInput(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-500 text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  Anexo / Soporte Documental (Opcional)
                </label>
                {archivoAnexoContrato ? (
                  <div className="flex items-center justify-between p-2.5 rounded-xl border border-purple-200 bg-purple-50/50">
                    <div className="flex items-center gap-2 min-w-0">
                      <Paperclip className="w-4 h-4 text-purple-600 shrink-0" />
                      <span className="text-xs font-semibold text-purple-900 truncate">
                        {archivoAnexoContrato.name}
                      </span>
                      <span className="text-[10px] text-purple-500 shrink-0">
                        ({formatearTamano(archivoAnexoContrato.size)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setArchivoAnexoContrato(null)}
                      className="p-1 rounded-lg hover:bg-purple-100 text-purple-700 transition-colors"
                      title="Quitar archivo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-purple-400 bg-slate-50/50 hover:bg-purple-50/30 cursor-pointer transition-all">
                    <Upload className="w-4 h-4 text-slate-500" />
                    <span className="text-xs font-medium text-slate-600">
                      Adjuntar PDF, oficio, cotización o soporte
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setArchivoAnexoContrato(file);
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setMostrarModalTramiteContractual(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 font-bold hover:bg-white transition-all text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviandoTramiteContractual}
                onClick={handleGuardarTramiteContractual}
                style={{ backgroundColor: '#7e22ce' }}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white font-bold text-xs shadow-md shadow-purple-500/20 hover:opacity-95 transition-all disabled:opacity-60"
              >
                {enviandoTramiteContractual ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                Guardar en la Traza
              </button>
            </div>
          </div>
        </div>
      )}

    </div>

      {mostrarDetalleValoracion && detalle && (
        <DetalleValoracionForm
          open={mostrarDetalleValoracion}
          onClose={() => {
            setMostrarDetalleValoracion(false);
            setIdValoracionSeleccionada(null);
            setForzarEditableValoracion(false);
          }}
          idSolicitud={idSolicitud || ''}
          idValoracion={idValoracionSeleccionada || idValoracionAbierta || undefined}
          idCategoria={Number.isInteger(detalle.idCategoria) ? (detalle.idCategoria as number) : null}
          readOnly={
            forzarEditableValoracion
              ? false
              : (!puedeEditarValoracion ||
                 (idValoracionSeleccionada && idValoracionSeleccionada !== idValoracionAbierta
                   ? !valoraciones.find(
                       (x) =>
                         x.idValoracion === idValoracionSeleccionada &&
                         !x.estadoAlFinalizar &&
                         !x.fechaFinValoracion
                     )
                   : false))
          }
          onSaved={handleValoracionSaved}
        />
      )}
    
      {/* Modal Ver Motivo de Cierre por Falta de Insumos (EFDS-1735) */}
      {mostrarModalVerMotivoCierre && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', zIndex: 100050 }}
          className="flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMostrarModalVerMotivoCierre(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-rose-200 overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-rose-50 via-white to-rose-50 border-b border-rose-200/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-700 shadow-sm">
                  <PackageX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Motivo de Cierre por Falta de Insumos</h3>
                  <p className="text-[11px] text-rose-700 font-medium">Solicitud #{detalle?.consecutivo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalVerMotivoCierre(false)}
                className="text-slate-400 hover:text-slate-600 rounded-lg p-1.5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200 text-xs text-rose-900 leading-relaxed">
                Esta solicitud fue cerrada formalmente debido a que no se cuenta con los insumos en sede ni existe una alternativa viable de compra oportuna durante el periodo (evitando acumulación de pendientes en el ciclo anual).
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] uppercase font-bold text-slate-500 mb-0.5">Estado de Cierre</span>
                  <span className="font-bold text-rose-800">CERRADA POR FALTA DE INSUMOS</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] uppercase font-bold text-slate-500 mb-0.5">Fecha de Cierre</span>
                  <span className="font-semibold text-slate-800">
                    {detalle?.fechaCierreTecnico ? formatearFecha(detalle.fechaCierreTecnico) : 'Registrada'}
                  </span>
                </div>
              </div>

              {trazaCierreInsumos?.observaciones && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Materiales / Insumos relacionados
                  </label>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium">
                    {trazaCierreInsumos.observaciones}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Causa / Justificación formal registrada
                </label>
                <div className="p-3.5 rounded-xl bg-white border border-rose-200 text-xs text-slate-900 font-medium leading-relaxed shadow-sm">
                  {detalle?.motivoRechazo || trazaCierreInsumos?.motivo || 'Cierre técnico por falta de disponibilidad de insumos'}
                </div>
              </div>

              {(trazaCierreInsumos?.tecnico_nombre_display || detalle?.responsableAsignado) && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  <span>Registrado por: <strong>{trazaCierreInsumos?.tecnico_nombre_display || detalle?.responsableAsignado}</strong></span>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setMostrarModalVerMotivoCierre(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-xs font-bold text-white transition shadow-sm"
              >
                Cerrar vista
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cierre por Falta de Insumos (EFDS-1735) */}
      {mostrarModalCierreFaltaInsumos && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', zIndex: 100050 }}
          className="flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !guardandoCierreFaltaInsumos) {
              setMostrarModalCierreFaltaInsumos(false);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-rose-200 overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-rose-50 via-white to-rose-50 border-b border-rose-200/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-700 shadow-sm">
                  <PackageX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Cierre por Falta de Insumos</h3>
                  <p className="text-[11px] text-rose-700 font-medium">Solicitud #{detalle?.consecutivo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalCierreFaltaInsumos(false)}
                disabled={guardandoCierreFaltaInsumos}
                className="text-slate-400 hover:text-slate-600 rounded-lg p-1.5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200 text-xs text-rose-900 leading-relaxed">
                Permite formalizar el cierre técnico cuando, durante la evaluación, se comprueba que no se cuenta con los insumos en sede ni existe una alternativa viable de compra oportuna (evita mantener la solicitud abierta hasta el siguiente ciclo anual). La causa se conservará en la trazabilidad inmutable y se notificará al solicitante.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Materiales / Insumos faltantes requeridos (opcional)
                </label>
                <input
                  type="text"
                  value={insumosFaltantesCierre}
                  onChange={(e) => setInsumosFaltantesCierre(e.target.value)}
                  placeholder="Ej: Bombillo tubular 32W, interruptor bipolar, tornillos autorroscantes..."
                  className="w-full text-xs rounded-xl border border-slate-200 px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-rose-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Causa / Justificación formal del cierre <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={motivoCierreFaltaInsumos}
                  onChange={(e) => setMotivoCierreFaltaInsumos(e.target.value)}
                  placeholder="Describa la no disponibilidad de los insumos y la razón por la que no es viable la compra o reposición inmediata..."
                  className="w-full text-xs rounded-xl border border-slate-200 p-3 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-rose-300"
                />
              </div>

              {errorCierreFaltaInsumos && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {errorCierreFaltaInsumos}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMostrarModalCierreFaltaInsumos(false)}
                disabled={guardandoCierreFaltaInsumos}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarCierreFaltaInsumos}
                disabled={guardandoCierreFaltaInsumos}
                style={{ backgroundColor: '#be123c', color: '#ffffff', borderColor: '#9f1239' }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border text-xs font-bold text-white transition-all shadow-md active:scale-95 disabled:opacity-50 hover:brightness-110"
              >
                {guardandoCierreFaltaInsumos ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    <span style={{ color: '#ffffff' }}>Cerrando solicitud...</span>
              </>
                ) : (
                  <>
                    <PackageX className="w-3.5 h-3.5 text-white" />
                    <span style={{ color: '#ffffff' }}>Confirmar Cierre por Falta de Insumos</span>
              </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Marcar Requiere Contratación */}
      {mostrarModalMarcarContratacion && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100050,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          className="animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !enviandoMarcarContratacion) {
              setMostrarModalMarcarContratacion(false);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-rose-50 via-purple-50 to-white border-b border-rose-200/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  style={{ backgroundColor: '#ffe4e6', color: '#be123c', borderColor: '#fecdd3' }}
                  className="w-10 h-10 rounded-xl flex items-center justify-center border shadow-sm shrink-0"
                >
                  <ShoppingCart className="w-5 h-5" style={{ color: '#be123c' }} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800">
                    Requerimiento de Contratación / Compra
                  </h3>
                  <p className="text-xs text-rose-700 font-semibold">
                    Notificación y seguimiento de adquisición UMI
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalMarcarContratacion(false)}
                className="text-slate-400 hover:text-slate-600 rounded-lg p-1.5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div
                style={{ backgroundColor: '#fff1f2', borderColor: '#fecdd3', color: '#9f1239' }}
                className="rounded-xl border p-3.5 text-xs leading-relaxed"
              >
                <strong>Atención:</strong> Al marcar esta opción, la solicitud pasa a estado de seguimiento contractual o de compras. El cierre técnico quedará condicionado a la validación de evidencias de contratación y recepción de insumos avaladas por Coordinación GIM.
              </div>

              {errorMarcarContratacion && (
                <div className="rounded-xl border border-rose-300 bg-rose-100/80 p-3 text-xs text-rose-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{errorMarcarContratacion}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Justificación Técnica / Motivo de Contratación o Compra <span className="text-rose-600">*</span>
                </label>
                <textarea
                  value={marcarMotivoContratacion}
                  onChange={(e) => setMarcarMotivoContratacion(e.target.value)}
                  rows={3}
                  placeholder="Explica detalladamente por qué el mantenimiento supera los recursos en sede y depende de compra externa o contrato..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500 transition-all resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Insumos o Servicios Externos Requeridos (Opcional)
                </label>
                <textarea
                  value={marcarInsumosContratacion}
                  onChange={(e) => setMarcarInsumosContratacion(e.target.value)}
                  rows={2}
                  placeholder="Ej: Tuberías de alta presión 2 pulg, accesorios de acople, cuadrilla especializada..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500 transition-all resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMostrarModalMarcarContratacion(false)}
                disabled={enviandoMarcarContratacion}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleMarcarRequiereContratacion}
                disabled={enviandoMarcarContratacion}
                style={{ backgroundColor: '#be123c', color: '#ffffff', borderColor: '#9f1239' }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border text-white text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-50 hover:brightness-105"
              >
                {enviandoMarcarContratacion ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    <span style={{ color: '#ffffff' }}>Registrando...</span>
              </>
                ) : (
                  <>
                    <ShoppingCart className="w-3.5 h-3.5 text-white" style={{ color: '#ffffff' }} />
                    <span style={{ color: '#ffffff' }}>Confirmar y Notificar a Coordinación</span>
              </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RF-INF-014: Modal para Confirmar Emergencia Crítica */}
      {modalConfirmarEmergenciaAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 bg-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-white" />
                <h3 className="text-sm font-black uppercase tracking-wide">Confirmar Emergencia Crítica</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmarEmergenciaAbierto(false)}
                className="text-white/80 hover:text-white rounded-lg p-1 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Al confirmar la emergencia para la solicitud <strong>#{detalle.consecutivo}</strong>, se registrará el acuse de recibo de Coordinación GIM y se activará el circuito prioritario de mitigación y notificación multicanal.
              </p>
              {errorConfirmarEmergencia && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {errorConfirmarEmergencia}
                </div>
              )}
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-1">Notas de Atención / Medidas Inmediatas (Opcional):</span>
                <textarea
                  value={notasEmergencia}
                  onChange={(e) => setNotasEmergencia(e.target.value)}
                  placeholder="Ej: Cuadrilla de fontanería asignada de urgencia. Válvula principal aislada."
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400/30 focus:border-red-500 resize-none"
                />
              </label>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalConfirmarEmergenciaAbierto(false)}
                disabled={guardandoEmergencia}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoEmergencia}
                onClick={handleConfirmarEmergencia}
                style={{
                  backgroundColor: guardandoEmergencia ? '#fca5a5' : '#dc2626',
                  color: '#ffffff',
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all disabled:opacity-50"
              >
                {guardandoEmergencia ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: '#ffffff' }} />
                    <span style={{ color: '#ffffff' }}>Confirmando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" style={{ color: '#ffffff' }} />
                    <span style={{ color: '#ffffff' }}>Confirmar Emergencia</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

</>
  );
};
