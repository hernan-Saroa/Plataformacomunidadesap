import { useEffect, useMemo, useState } from 'react';
import {
  Plane,
  FileText,
  Clock,
  AlertCircle,
  AlertTriangle,
  Plus,
  Search,
  Filter,
  DollarSign,
  MapPin,
  Calendar,
  Receipt,
  FileCheck,
  FileSignature,
  FileEdit,
  Eye,
  ExternalLink,
  CreditCard,
  X,
  UserCheck,
  Settings,
  Download,
  Send,
  Flag,
  Undo2,
  ShieldCheck,
  Award,
  UserPlus,
  XCircle,
  RotateCcw,
  HeartPulse,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  BadgeDollarSign,
  CheckCircle2,
  ArrowRight,
  Wallet,
  Building2,
  User,
  ShieldAlert,
} from 'lucide-react';
import TableroCargaAnalistas from './TableroCargaAnalistas';
import SolicitudesAsignadasAnalista from './SolicitudesAsignadasAnalista';
import AnalystInbox from './AnalystInbox';
import ControlViaticosModal from './ControlViaticosModal';
import AutorizacionInbox from './AutorizacionInbox';
import AutorizacionDireccionInbox from './AutorizacionDireccionInbox';
import CancelarComisionModal from './CancelarComisionModal';
import RevocatoriaModal from './RevocatoriaModal';
import PresupuestoInbox from './PresupuestoInbox';
import ReintegrosInbox from './ReintegrosInbox';
import TrazabilidadExpediente from './TrazabilidadExpediente';
import LegalizacionesSeccion from './LegalizacionesSeccion';
import PazYSalvoCoordinadora from './paz-y-salvo/PazYSalvoCoordinadora';
import VistaAnalistaViaticos from './VistaAnalistaViaticos';
import ComisionadoInbox from './ComisionadoInbox';
import VistaComisionadoViaticos from './VistaComisionadoViaticos';
import ProcesarPagoModal from './ProcesarPagoModal';
import ModalFirmasAprobacion from './ModalFirmasAprobacion';
import BandejaFirmasAprobacion from './BandejaFirmasAprobacion';
import { ModuleLayout, MenuGroup } from '../shared/ModuleLayout';
import SearchableSelect from './SearchableSelect';
import AprobacionPorComponente from './AprobacionPorComponente';
import {
  SolicitudViatico,
  ResumenEstadisticoViaticos,
  SolicitudComisionResponse,
  SolicitudControlViaticosResponse,
  DocumentoSoporte,
  ResultadoConsolidacion,
  NotificacionSstLog,
  SaldoTiquete,
  EstadoFirmasResponse,
} from '../types/viaticos';
import viaticosService from '../services/api/viaticosService';
import { authService } from '../services/api/authService';
import NuevaSolicitudModal from './NuevaSolicitudModal';
import VisorDocumentosFlotante, { useVisorDocumentos } from './VisorDocumentosFlotante';
import ParametrizacionManager from './ParametrizacionManager';
import { formatearMoneda, formatearDiasComision, getConfigEstado } from '../utils/viaticosUtils';

const Permissions = {
  VIATICOS_SST_READ_LOGS: 'travel_expenses:read_sst_logs',
  VIATICOS_SST_RESEND: 'travel_expenses:resend_sst_notification',
  VIATICOS_SOLICITUDES_READ_OWN: 'travel_expenses:view_own_requests',
  VIATICOS_SOLICITUDES_CREATE: 'travel_expenses:create_request',
  VIATICOS_SOLICITUDES_READ_INBOX: 'travel_expenses:read_inbox',
  VIATICOS_SOLICITUDES_SET_PRIORITY: 'travel_expenses:set_priority',
  VIATICOS_SOLICITUDES_RETURN: 'travel_expenses:return_request',
  VIATICOS_SOLICITUDES_ASSIGN_ANALYST: 'travel_expenses:assign_analyst',
  VIATICOS_SOLICITUDES_VIEW_ASSIGNED: 'travel_expenses:view_assigned_requests',
  VIATICOS_SOLICITUDES_CANCEL: 'travel_expenses:cancel_request',
  VIATICOS_TIQUETES_VIEW: 'travel_expenses:tickets.view',
  VIATICOS_TIQUETES_MANAGE: 'travel_expenses:tickets.manage',
  VIATICOS_LEGALIZACIONES_VIEW: 'travel_expenses:legalizations.view',
  VIATICOS_LEGALIZACIONES_MANAGE: 'travel_expenses:legalizations.manage',
  VIATICOS_LEGALIZACIONES_REVERTIR: 'travel_expenses:legalizations.revert_approval',
  VIATICOS_RESOLUCIONES_VIEW: 'travel_expenses:resolutions.view',
  VIATICOS_RESOLUCIONES_MANAGE: 'travel_expenses:resolutions.manage',
  VIATICOS_CONFIG_MANAGE: 'travel_expenses:manage_config',
} as const;

type Seccion =
  | 'paz-y-salvo'
  | 'solicitudes'
  | 'mis-comisiones'
  | 'tiquetes'
  | 'legalizaciones'
  | 'resoluciones'
  | 'configuracion'
  | 'mis-solicitudes'
  | 'autorizaciones'
  | 'autorizaciones-direccion'
  | 'presupuesto'
  | 'tesoreria'
  | 'reintegros'
  | 'sst'
  | 'firmas-aprobacion';

// Una comisión pagada pasa enseguida a PENDIENTE_LEGALIZACION (EFDS-1309) y luego a
// LEGALIZADO: para Tesorería y SST sigue siendo una comisión pagada.
const ESTADOS_PAGADA = ['PAGADA', 'PENDIENTE_LEGALIZACION', 'LEGALIZADO'];
const ESTADOS_TESORERIA_SST = ['OBLIGADA', ...ESTADOS_PAGADA];

const ORDEN_ESTADOS_TABLA: Record<string, number> = {
  OBLIGADA: 1,
  EN_PRESUPUESTO: 2,
  COMPROMETIDA: 3,
  EN_AUTORIZACION: 4,
  AUTORIZACION_DIRECCION: 4.5,
  SOLICITADA_SIIF: 5,
  EN_VERIFICACION: 5.5,
  VERIFICADA: 6,
  APROBADO_JEFE: 6.5,
  APROBADO_TALENTO_HUMANO: 6.8,
  RESOLUCION_EMITIDA: 6.9,
  AUTORIZADA: 7,
  TIQUETES_COMPRADOS: 7.2,
  PENDIENTE_FIRMAS: 7.5,
  DEVUELTA: 8,
  RADICADA: 8,
  EXTEMPORANEA: 9,
  SOLICITADO: 10,
  PENDIENTE: 11,
  BORRADOR: 11,
  EN_COMISION: 11.5,
  PAGADA: 12,
  PENDIENTE_LEGALIZACION: 13,
  LEGALIZADO: 14,
  CANCELADA: 15,
  EN_REVOCATORIA: 15.2,
  REVOCADA: 15.5,
  RECHAZADO: 16,
};

const OPCIONES_FILTRO_ESTADOS_SOLICITUD: { value: string; label: string }[] = [
  { value: 'TODOS', label: 'Todos los Estados' },
  { value: 'PENDIENTE_FIRMAS', label: 'Pendiente de Firmas' },
  { value: 'RADICADA', label: 'Radicada' },
  { value: 'SOLICITADO', label: 'Solicitado' },
  { value: 'EN_VERIFICACION', label: 'En Verificación' },
  { value: 'VERIFICADA', label: 'Verificada' },
  { value: 'DEVUELTA', label: 'Devuelta' },
  { value: 'EXTEMPORANEA', label: 'Extemporánea' },
  { value: 'AUTORIZACION_DIRECCION', label: 'Pendiente Dirección Nacional' },
  { value: 'EN_AUTORIZACION', label: 'En Autorización' },
  { value: 'AUTORIZADA', label: 'Autorizada' },
  { value: 'SOLICITADA_SIIF', label: 'Solicitada SIIF' },
  { value: 'EN_PRESUPUESTO', label: 'En Presupuesto' },
  { value: 'COMPROMETIDA', label: 'Comprometida (RP)' },
  { value: 'OBLIGADA', label: 'Obligada (Pendiente Pago)' },
  { value: 'PAGADA', label: 'Pagada (Desembolsada)' },
  { value: 'EN_COMISION', label: 'En Comisión' },
  { value: 'PENDIENTE_LEGALIZACION', label: 'Por Legalizar' },
  { value: 'LEGALIZADO', label: 'Legalizado' },
  { value: 'APROBADO_JEFE', label: 'Aprobado Jefe' },
  { value: 'APROBADO_TALENTO_HUMANO', label: 'Aprobado TH' },
  { value: 'RESOLUCION_EMITIDA', label: 'Resolución Emitida' },
  { value: 'TIQUETES_COMPRADOS', label: 'Tiquetes Comprados' },
  { value: 'PENDIENTE', label: 'Pendiente (borrador)' },
  { value: 'EN_REVOCATORIA', label: 'En Revocatoria (SIIF)' },
  { value: 'REVOCADA', label: 'Revocada' },
  { value: 'CANCELADA', label: 'Cancelada' },
  { value: 'RECHAZADO', label: 'Rechazada' },
];

const OPCIONES_FILTRO_ESTADOS_TESORERIA_SST: { value: string; label: string }[] = [
  { value: 'TODOS', label: 'Todos los Estados' },
  { value: 'OBLIGADA', label: 'Obligada (Pendiente Pago)' },
  { value: 'PAGADA', label: 'Pagada (Desembolsada)' },
  { value: 'PENDIENTE_LEGALIZACION', label: 'Por Legalizar' },
  { value: 'LEGALIZADO', label: 'Legalizado' },
];

function prioridadEstadoTabla(estado: string): number {
  return ORDEN_ESTADOS_TABLA[estado] ?? 9;
}

export default function ViaticosModulePremium() {
  const [seccion, setSeccion] = useState<Seccion>('solicitudes');
  const [solicitudes, setSolicitudes] = useState<SolicitudViatico[]>([]);
  const [resumen, setResumen] = useState<ResumenEstadisticoViaticos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('TODOS');
  const [modalNuevaAbierta, setModalNuevaAbierta] = useState(false);
  const [solicitudAResumir, setSolicitudAResumir] = useState<SolicitudComisionResponse | null>(null);
  const [solicitudSeleccionada, setSolicitudSeleccionada] = useState<SolicitudViatico | null>(null);
  const [solicitudCompletaDetalle, setSolicitudCompletaDetalle] = useState<SolicitudComisionResponse | null>(null);
  const [estadoFirmasDetalle, setEstadoFirmasDetalle] = useState<EstadoFirmasResponse | null>(null);
  const [cargandoFirmasDetalle, setCargandoFirmasDetalle] = useState(false);
  const [documentosSoporte, setDocumentosSoporte] = useState<DocumentoSoporte[]>([]);
  const [cargandoDocumentos, setCargandoDocumentos] = useState(false);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [esSuperAdmin, setEsSuperAdmin] = useState(false);
  const [esSecretario, setEsSecretario] = useState(false);
  const [esAnalista, setEsAnalista] = useState(false);
  const [esControlViaticos, setEsControlViaticos] = useState(false);
  const [esSubdireccion, setEsSubdireccion] = useState(false);
  const [esDireccionNacional, setEsDireccionNacional] = useState(false);
  const [esPresupuesto, setEsPresupuesto] = useState(false);
  const [esTesoreria, setEsTesoreria] = useState(false);
  const [esSst, setEsSst] = useState(false);
  const [esJefeDependencia, setEsJefeDependencia] = useState(false);
  const [esGerenteProyecto, setEsGerenteProyecto] = useState(false);
  const [esComisionado, setEsComisionado] = useState(false);
  const [esCoordinadorComisiones, setEsCoordinadorComisiones] = useState(false);
  const [solicitudParaPagar, setSolicitudParaPagar] = useState<SolicitudViatico | null>(null);
  const [enviandoPresupuestoId, setEnviandoPresupuestoId] = useState<string | null>(null);
  const {
    documentosVisor,
    abrirDocumentoVisor,
    cerrarDocumentoVisor,
  } = useVisorDocumentos();
  const [cargandoRol, setCargandoRol] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(
      localStorage.getItem('token') ||
      localStorage.getItem('access_token') ||
      (window as any).__esap_auth_cache,
    );
  });
  const [prioridadSeleccionada, setPrioridadSeleccionada] = useState<string>('');
  const [motivoDevolucion, setMotivoDevolucion] = useState('');
  const [guardandoPrioridad, setGuardandoPrioridad] = useState(false);
  const [devolviendo, setDevolviendo] = useState(false);
  const [analistaSeleccionadoId, setAnalistaSeleccionadoId] = useState<string | null>(null);
  const [asignando, setAsignando] = useState(false);
  const [modalControlViaticosAbierta, setModalControlViaticosAbierta] = useState(false);
  const [solicitudControlViaticos, setSolicitudControlViaticos] = useState<SolicitudControlViaticosResponse | null>(null);
  const [cargandoControlViaticos, setCargandoControlViaticos] = useState(false);
  const [solicitudParaCancelar, setSolicitudParaCancelar] = useState<any | null>(null);
  const [solicitudParaRevocatoria, setSolicitudParaRevocatoria] = useState<SolicitudViatico | null>(null);
  const [modalRevocatoriaAbierto, setModalRevocatoriaAbierto] = useState(false);
  const [esOrdenadorGasto, setEsOrdenadorGasto] = useState(false);
  const [solicitudParaFirmas, setSolicitudParaFirmas] = useState<SolicitudViatico | null>(null);

  // Estados Notificación SST (RF-PAG-002)
  const [logsSst, setLogsSst] = useState<NotificacionSstLog[]>([]);
  const [cargandoLogsSst, setCargandoLogsSst] = useState(false);
  const [expandirSst, setExpandirSst] = useState(false);
  const [reenviandoSst, setReenviandoSst] = useState(false);
  const [mensajeSst, setMensajeSst] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  // Estados Saldo Presupuestal por Dependencia (Informativo - Sección Solicitudes)
  const [saldosPresupuesto, setSaldosPresupuesto] = useState<SaldoTiquete[]>([]);
  const [mostrarDetalleSaldos, setMostrarDetalleSaldos] = useState(false);

  const totalesPresupuesto = useMemo(() => {
    return saldosPresupuesto.reduce(
      (acc, s) => ({
        inicial: acc.inicial + (Number(s.presupuestoInicial) || 0),
        reservado: acc.reservado + (Number(s.presupuestoReservado) || 0),
        disponible: acc.disponible + (Number(s.presupuestoDisponible) || 0),
      }),
      { inicial: 0, reservado: 0, disponible: 0 },
    );
  }, [saldosPresupuesto]);

  const grupos: MenuGroup[] = [
    {
      title: 'GESTIÓN DE COMISIONES',
      items: [
        {
          id: 'solicitudes',
          label: 'Solicitudes y Comisiones',
          subtitle: 'Comisiones de servicios oficiales',
          icon: <Plane className="w-5 h-5" />,
          color: '#003DA5',
        },
        {
          id: 'mis-comisiones',
          label: 'Mis Comisiones',
          subtitle: 'Comisiones a mi nombre como comisionado',
          icon: <User className="w-5 h-5" />,
          color: '#003DA5',
        },
        {
          id: 'firmas-aprobacion',
          label: 'Firmas y Aprobaciones',
          subtitle: 'Firma previa a radicación — Formato 023',
          icon: <FileSignature className="w-5 h-5" />,
          color: '#0284C7',
        },
        {
          id: 'mis-solicitudes',
          label: 'Mis Solicitudes Asignadas',
          subtitle: 'Solicitudes pendientes de revisión',
          icon: <UserCheck className="w-5 h-5" />,
          color: '#10B981',
        },
        {
          id: 'tiquetes',
          label: 'Pasajes y Alojamiento',
          subtitle: 'Reservas aéreas y terrestres',
          icon: <CreditCard className="w-5 h-5" />,
          color: '#059669',
        },
      ],
    },
    {
      title: 'AUTORIZACIONES Y TRÁMITE',
      items: [
        {
          id: 'autorizaciones',
          label: 'Autorización Corporativa',
          subtitle: 'Visto bueno de gasto e itinerario (Etapa 6)',
          icon: <FileCheck className="w-5 h-5" />,
          color: '#4F46E5',
        },
        {
          id: 'autorizaciones-direccion',
          label: 'Autorización Extemporánea',
          subtitle: 'Visto bueno Dirección Nacional (Etapa 6)',
          icon: <Award className="w-5 h-5" />,
          color: '#9333EA',
        },
        {
          id: 'presupuesto',
          label: 'Presupuesto y RP',
          subtitle: 'Expedición de RP en SIIF Nación (Etapa 7)',
          icon: <Receipt className="w-5 h-5" />,
          color: '#059669',
        },
        {
          id: 'tesoreria',
          label: 'Tesorería y Desembolso',
          subtitle: 'Aprobación de pagos y órdenes SIIF (Etapa 8)',
          icon: <BadgeDollarSign className="w-5 h-5" />,
          color: '#059669',
        },
        {
          id: 'sst',
          label: 'Seguridad y Salud (SST)',
          subtitle: 'Monitoreo de comisiones obligadas y pagadas',
          icon: <HeartPulse className="w-5 h-5" />,
          color: '#10B981',
        },
      ],
    },
    {
      title: 'LEGALIZACIÓN Y CIERRE',
      items: [
        {
          id: 'legalizaciones',
          label: 'Legalización de Gastos',
          subtitle: 'Carga de facturas y cumplidos',
          icon: <Receipt className="w-5 h-5" />,
          color: '#D97706',
        },
        {
          id: 'reintegros',
          label: 'Reintegros',
          subtitle: 'Comisiones no realizadas o por menos días (Etapa 8)',
          icon: <RotateCcw className="w-5 h-5" />,
          color: '#059669',
        },
        {
          id: 'paz-y-salvo',
          label: 'Paz y Salvo',
          subtitle: 'Certificación y firma de Viáticos',
          icon: <FileCheck className="w-5 h-5" />,
          color: '#003DA5',
        },
      ],
    },
    {
      title: 'SISTEMA',
      items: [
        {
          id: 'configuracion',
          label: 'Configuración',
          subtitle: 'Parametrización de formulario y documentos',
          icon: <Settings className="w-5 h-5" />,
          color: '#64748B',
        },
      ],
    },
  ];

  const cargarDatos = async () => {
    setCargando(true);
    try {
      const { solicitudes: list } = await viaticosService.obtenerSolicitudes();

      const esSecretarioRol =
        esSuperAdmin ||
        authService.isSecretario();

      let solicitudesCombinadas = [...list];

      if (esSecretarioRol) {
        try {
          const bandeja = await viaticosService.obtenerBandejaSecretario();
          const solicitudesBandeja = bandeja.data.map((item) => viaticosService.mapearSolicitudLista(item));
          const map = new Map<string, SolicitudViatico>();
          solicitudesCombinadas.forEach((s) => map.set(s.id, s));
          solicitudesBandeja.forEach((s) => map.set(s.id, s));
          solicitudesCombinadas = Array.from(map.values());
        } catch (e) {
          console.error('Error cargando bandeja secretario:', e);
        }
      }

      setSolicitudes(solicitudesCombinadas);
      const res = await viaticosService.obtenerResumenEstadistico();
      setResumen(res);

      try {
        if (typeof viaticosService.obtenerSaldosTiquetes === 'function') {
          const saldos = await viaticosService.obtenerSaldosTiquetes();
          setSaldosPresupuesto(saldos || []);
        }
      } catch (e) {
        console.error('Error cargando saldos presupuestales:', e);
      }
    } catch (e) {
      console.error('Error cargando viáticos:', e);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    const determinarRol = async () => {
      try {
        await authService.getCurrentUser();
      } catch {
        // si falla verify, getCurrentUserSync() usará la caché del shell
      } finally {
        const superAdmin = authService.isSuperAdmin();
        const subdir = authService.isSubdireccionGestionCorporativa();
        const dirNac = authService.isDireccionNacional();
        const secretario =
          superAdmin ||
          authService.isSecretario();
        setEsSuperAdmin(superAdmin);
        setEsSecretario(secretario);
        setEsAnalista(authService.isAnalista());
        setEsControlViaticos(authService.isControlViaticos());
        setEsSubdireccion(subdir);
        setEsDireccionNacional(dirNac);
        setEsOrdenadorGasto(authService.isOrdenadorGasto());
        const presupuesto = authService.isPresupuesto();
        setEsPresupuesto(presupuesto);
        const tesoreria = authService.isTesoreria();
        const sst = authService.isSst();
        setEsTesoreria(tesoreria);
        setEsSst(sst);
        const jefeDep = authService.isJefeDependencia();
        const gerenteProy = authService.isGerenteProyecto();
        const comisionado = authService.isComisionado();
        const coordComisiones = authService.isCoordinadorComisiones();
        setEsJefeDependencia(jefeDep);
        setEsGerenteProyecto(gerenteProy);
        setEsComisionado(comisionado);
        setEsCoordinadorComisiones(coordComisiones);
        if (coordComisiones && !superAdmin) {
          setSeccion('solicitudes');
        } else if (dirNac && !superAdmin) {
          setSeccion('autorizaciones-direccion');
        } else if (subdir && !superAdmin) {
          setSeccion('autorizaciones');
        } else if (presupuesto && !superAdmin) {
          setSeccion('presupuesto');
        } else if (tesoreria && !superAdmin) {
          setSeccion('tesoreria');
        } else if (sst && !superAdmin) {
          setSeccion('sst');
        } else if (authService.isAnalista() && !superAdmin) {
          setSeccion('mis-solicitudes');
        } else if (authService.isControlViaticos() && !superAdmin) {
          setSeccion('solicitudes');
        } else if (secretario && !superAdmin) {
          setSeccion('solicitudes');
        } else if ((jefeDep || gerenteProy) && !superAdmin) {
          setSeccion('firmas-aprobacion');
        } else if (comisionado && !superAdmin) {
          setSeccion('mis-comisiones');
        }
        setCargandoRol(false);
      }
    };

    determinarRol();
  }, []);

  useEffect(() => {
    if (!cargandoRol && (!esAnalista || esSuperAdmin || esCoordinadorComisiones)) {
      cargarDatos();
    }
  }, [cargandoRol, esAnalista, esSuperAdmin, esCoordinadorComisiones]);

  const solicitudesFiltradas = solicitudes
    .filter((sol) => {
      const termino = busqueda.toLowerCase().trim();
      const esExt = Boolean(sol.extemporanea || sol.estado === 'EXTEMPORANEA');
      const cumpleBusqueda =
        !termino ||
        (sol.nombreComisionado?.toLowerCase().includes(termino) ?? false) ||
        (sol.codigo?.toLowerCase().includes(termino) ?? false) ||
        (sol.cedulaComisionado?.toLowerCase().includes(termino) ?? false) ||
        (sol.ciudadDestino?.toLowerCase().includes(termino) ?? false) ||
        (sol.departamentoDestino?.toLowerCase().includes(termino) ?? false) ||
        (sol.ciudadOrigen?.toLowerCase().includes(termino) ?? false) ||
        (sol.sedeOrigen?.toLowerCase().includes(termino) ?? false) ||
        (sol.dependencia?.toLowerCase().includes(termino) ?? false) ||
        (sol.justificacion?.toLowerCase().includes(termino) ?? false) ||
        (sol.estado?.toLowerCase().includes(termino) ?? false) ||
        (getConfigEstado(sol.estado)?.label?.toLowerCase().includes(termino) ?? false) ||
        (sol.numeroResolucion?.toLowerCase().includes(termino) ?? false) ||
        (sol.numeroRp?.toLowerCase().includes(termino) ?? false) ||
        (sol.numeroObligacion?.toLowerCase().includes(termino) ?? false) ||
        (esExt && ('extemporanea'.includes(termino) || 'extemporánea'.includes(termino)));

      const estadoNorm = (sol.estado || '').toString().trim().toUpperCase();
      const filtroNorm = (filtroEstado || '').trim().toUpperCase();

      let cumpleEstado = false;
      if (!filtroNorm || filtroNorm === 'TODOS') {
        cumpleEstado = true;
      } else if (filtroNorm === 'EXTEMPORANEA') {
        cumpleEstado = esExt;
      } else if (filtroNorm === 'PENDIENTE' || filtroNorm === 'BORRADOR') {
        cumpleEstado = estadoNorm === 'PENDIENTE' || estadoNorm === 'BORRADOR';
      } else if (filtroNorm === 'EN_AUTORIZACION') {
        cumpleEstado = estadoNorm === 'EN_AUTORIZACION' || estadoNorm === 'AUTORIZACION_DIRECCION';
      } else if (filtroNorm === 'PAGADA') {
        cumpleEstado = estadoNorm === 'PAGADA' || (Boolean(sol.fechaPago) && ESTADOS_PAGADA.includes(estadoNorm));
      } else {
        cumpleEstado = estadoNorm === filtroNorm;
      }

      const cumpleSeccion =
        seccion === 'tesoreria' || seccion === 'sst'
          ? ESTADOS_TESORERIA_SST.includes(sol.estado)
          : true;
      return cumpleBusqueda && cumpleEstado && cumpleSeccion;
    })
    .sort(
      (a, b) =>
        prioridadEstadoTabla(a.estado) - prioridadEstadoTabla(b.estado) ||
        (a.creadoEn < b.creadoEn ? 1 : -1),
    );

  const getBadgeEstado = (estado: string) => {
    const c = getConfigEstado(estado);
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${c.bg} ${c.text}`}>
        {c.label}
      </span>
    );
  };

  const handleSolicitudCreada = (solicitud: SolicitudComisionResponse) => {
    const ref = solicitud.consecutivoUnico || 'su solicitud';
    if (solicitud.estadoSolicitud === 'PENDIENTE_FIRMAS' || (solicitud as any).estado === 'PENDIENTE_FIRMAS') {
      setMensajeExito(
        `La solicitud ${ref} fue enviada al flujo de firmas de aprobación (Formato 023 en estado PENDIENTE_FIRMAS). Queda en revisión del Jefe de Dependencia/Supervisor y Gerente de Proyecto antes de su radicación formal.`,
      );
    } else {
      setMensajeExito(`La solicitud ${ref} fue radicada correctamente.`);
    }
    cargarDatos();
  };

  const handleSolicitudConsolidada = (resultado: ResultadoConsolidacion) => {
    const ref = resultado.consecutivoUnico || 'el expediente';
    setMensajeExito(
      `El expediente ${ref} fue consolidado y enviado a revisión del Grupo de Viáticos.`,
    );
    setSolicitudAResumir(null);
    cargarDatos();
  };

  const handleConsolidar = async (sol: SolicitudViatico) => {
    try {
      const completa = await viaticosService.obtenerSolicitudCompleta(sol.id);
      setSolicitudAResumir(completa);
    } catch (e) {
      console.error('Error abriendo consolidación:', e);
      setMensajeExito('No fue posible abrir el expediente para consolidación.');
    }
  };

  const handleVerDetalle = async (sol: SolicitudViatico) => {
    setSolicitudSeleccionada(sol);
    setSolicitudCompletaDetalle(null);
    setEstadoFirmasDetalle(null);
    setCargandoFirmasDetalle(true);
    setPrioridadSeleccionada(sol.prioridad || 'MEDIA');
    setAnalistaSeleccionadoId(sol.analistaAsignadoId || null);
    setMotivoDevolucion('');
    setCargandoDocumentos(true);
    setDocumentosSoporte([]);

    // Cargar estado de firmas institucional en paralelo para el visualizador
    if (typeof viaticosService.obtenerEstadoFirmas === 'function') {
      viaticosService
        .obtenerEstadoFirmas(sol.id)
        .then((data) => setEstadoFirmasDetalle(data))
        .catch(() => setEstadoFirmasDetalle(null))
        .finally(() => setCargandoFirmasDetalle(false));
    } else {
      setCargandoFirmasDetalle(false);
    }

    // Cargar logs de notificación formal a SST (RF-PAG-002) solo si aplica a la etapa
    setLogsSst([]);
    setExpandirSst(false);
    setMensajeSst(null);
    const aplicaSst = Boolean(
      sol.notificadoSst ||
      ['COMPROMETIDA', 'OBLIGADA', 'PAGADA'].includes(sol.estado)
    );
    if (aplicaSst && typeof viaticosService.obtenerLogsSst === 'function') {
      viaticosService
        .obtenerLogsSst(sol.id)
        .then((logs) => setLogsSst(logs))
        .catch(() => setLogsSst([]))
        .finally(() => setCargandoLogsSst(false));
    } else {
      setCargandoLogsSst(false);
    }

    try {
      const completa = await viaticosService.obtenerSolicitudCompleta(sol.id);
      setSolicitudCompletaDetalle(completa);
      setDocumentosSoporte(completa.documentosSoporte || []);
      if (completa.analistaAsignadoId) {
        setAnalistaSeleccionadoId(completa.analistaAsignadoId);
      }
      if (completa.prioridad) {
        setPrioridadSeleccionada(completa.prioridad);
      }
    } catch (e) {
      console.error('Error cargando documentos de soporte:', e);
      setMensajeExito('No fue posible cargar los documentos de soporte de esta solicitud.');
    } finally {
      setCargandoDocumentos(false);
    }
  };

  const handleReenviarSst = async () => {
    if (!solicitudSeleccionada) return;
    setReenviandoSst(true);
    setMensajeSst(null);
    try {
      const res = await viaticosService.reenviarNotificacionSst(solicitudSeleccionada.id);
      setMensajeSst({
        tipo: res.success ? 'exito' : 'error',
        texto: res.message || 'Notificación formal despachada a SST exitosamente.',
      });
      const nuevosLogs = await viaticosService.obtenerLogsSst(solicitudSeleccionada.id);
      setLogsSst(nuevosLogs);
    } catch (err: any) {
      setMensajeSst({
        tipo: 'error',
        texto: err?.response?.data?.message || err?.message || 'Error reenviando notificación a SST.',
      });
    } finally {
      setReenviandoSst(false);
    }
  };

  const handleExportarPDF = async (solicitud: { id: string; codigo?: string; consecutivoUnico?: string }) => {
    setExportando(true);
    try {
      const codigo = solicitud.codigo || solicitud.consecutivoUnico || '';
      const blob = await viaticosService.exportarFormato023(solicitud.id, codigo);
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setMensajeExito(`Formato 023 de la solicitud ${codigo} generado.`);
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error('Error al exportar Formato 023:', error);
      setMensajeExito('Error al exportar el Formato 023. Intente nuevamente.');
    } finally {
      setExportando(false);
    }
  };

  const handleGuardarPrioridad = async () => {
    if (!solicitudSeleccionada || !prioridadSeleccionada) return;
    setGuardandoPrioridad(true);
    try {
      await viaticosService.actualizarPrioridad(solicitudSeleccionada.id, prioridadSeleccionada);
      setMensajeExito(`Prioridad actualizada a ${prioridadSeleccionada} correctamente.`);
      cargarDatos();
    } catch (error) {
      console.error('Error guardando prioridad:', error);
      setMensajeExito('No fue posible actualizar la prioridad.');
    } finally {
      setGuardandoPrioridad(false);
    }
  };

  const handleDevolverSolicitud = async () => {
    if (!solicitudSeleccionada || !motivoDevolucion.trim()) return;
    setDevolviendo(true);
    try {
      await viaticosService.devolverSolicitud(solicitudSeleccionada.id, motivoDevolucion.trim());
      setMensajeExito('Solicitud devuelta a la dependencia correctamente.');
      setMotivoDevolucion('');
      cargarDatos();
      setSolicitudSeleccionada(null);
    } catch (error) {
      console.error('Error devolviendo solicitud:', error);
      setMensajeExito('No fue posible devolver la solicitud.');
    } finally {
      setDevolviendo(false);
    }
  };

  const handleConfirmarAsignacion = async () => {
    if (!solicitudSeleccionada || !analistaSeleccionadoId) return;
    setAsignando(true);
    try {
      await viaticosService.asignarAnalista({
        solicitudId: solicitudSeleccionada.id,
        analistaId: analistaSeleccionadoId,
      });
      setMensajeExito('Comisión asignada al analista correctamente.');
      setAnalistaSeleccionadoId(null);
      cargarDatos();
      setSolicitudSeleccionada(null);
    } catch (error: any) {
      console.error('Error asignando analista:', error);
      const serverMsg = error?.response?.data?.message || error?.message;
      setMensajeExito(serverMsg || 'No fue posible asignar la comisión al analista.');
    } finally {
      setAsignando(false);
    }
  };

  const handleAbrirControlCruzado = async (sol: SolicitudViatico) => {
    setCargandoControlViaticos(true);
    setSolicitudControlViaticos(null);
    setModalControlViaticosAbierta(true);
    try {
      const full = await viaticosService.obtenerSolicitudControlViaticos(sol.id);
      setSolicitudControlViaticos(full);
    } catch (err) {
      console.error('Error cargando solicitud para Control Cruzado:', err);
      setMensajeExito('No fue posible cargar el expediente para control cruzado.');
    } finally {
      setCargandoControlViaticos(false);
    }
  };

  const currentUser = typeof (authService as any).getCurrentUserSync === 'function'
    ? (authService as any).getCurrentUserSync()
    : null;
  const tieneContextoAuth = Boolean(
    currentUser &&
      (currentUser.roles?.length || currentUser.permissions?.length),
  );

  const esAdminViaticos =
    esSuperAdmin ||
    esCoordinadorComisiones ||
    authService.isAdministradorViaticos();

  const puedeVerSolicitudes =
    !tieneContextoAuth ||
    esAdminViaticos ||
    authService.isSecretario() ||
    authService.hasAnyPermission([
      Permissions.VIATICOS_SOLICITUDES_READ_OWN,
      Permissions.VIATICOS_SOLICITUDES_CREATE,
      Permissions.VIATICOS_SOLICITUDES_READ_INBOX,
      Permissions.VIATICOS_SOLICITUDES_SET_PRIORITY,
      Permissions.VIATICOS_SOLICITUDES_RETURN,
      'travel_expenses:read_siif_requested',
      'travel_expenses:double_check_request',
    ]) ||
    authService.isControlViaticos();

  const puedeVerMisComisiones =
    !tieneContextoAuth ||
    esSuperAdmin ||
    esComisionado ||
    authService.isComisionado() ||
    authService.hasAnyPermission([
      'travel_expenses.general.es_comisionado',
      'es_comisionado',
      'travel_expenses:read_own_requests',
    ]);
  const puedeCrearSolicitud =
    (!tieneContextoAuth ||
      esSuperAdmin ||
      authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_CREATE) ||
      authService.isEnlaceDependencia()) &&
    !esControlViaticos &&
    !esTesoreria &&
    !esSst;
  const puedeVerTiquetes =
    !tieneContextoAuth ||
    esSuperAdmin ||
    authService.isResponsableTiquetes() ||
    authService.hasAnyPermission([
      Permissions.VIATICOS_TIQUETES_VIEW,
      Permissions.VIATICOS_TIQUETES_MANAGE,
    ]);
  const puedeVerLegalizaciones =
    !tieneContextoAuth ||
    esSuperAdmin ||
    authService.hasAnyPermission([
      Permissions.VIATICOS_LEGALIZACIONES_VIEW,
      Permissions.VIATICOS_LEGALIZACIONES_MANAGE,
      Permissions.VIATICOS_LEGALIZACIONES_REVERTIR,
    ]);
  const puedeVerResoluciones =
    !tieneContextoAuth ||
    esSuperAdmin ||
    authService.hasAnyPermission([
      Permissions.VIATICOS_RESOLUCIONES_VIEW,
      Permissions.VIATICOS_RESOLUCIONES_MANAGE,
    ]);
  const puedeVerConfiguracion =
    !tieneContextoAuth ||
    esAdminViaticos ||
    authService.canManageConfig() ||
    authService.hasPermission(Permissions.VIATICOS_CONFIG_MANAGE);
  const puedeVerSolicitudesAsignadas =
    !tieneContextoAuth ||
    (!esSuperAdmin && authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_VIEW_ASSIGNED));
  const puedeVerControlViaticos =
    !tieneContextoAuth ||
    esSuperAdmin ||
    authService.hasPermission('travel_expenses:read_siif_requested') ||
    authService.hasPermission('travel_expenses:double_check_request') ||
    authService.hasPermission('travel_expenses:return_to_analyst') ||
    authService.isControlViaticos();
  const puedeVerAutorizaciones =
    !tieneContextoAuth ||
    esSuperAdmin ||
    (!esDireccionNacional && (
      esSubdireccion ||
      authService.hasPermission('travel_expenses:read_authorizations') ||
      authService.hasPermission('travel_expenses:authorize_expense') ||
      authService.hasPermission('travel_expenses:return_authorization')
    ));
  const puedeVerAutorizacionesDireccion =
    !tieneContextoAuth ||
    esSuperAdmin ||
    (!esSubdireccion && (
      esDireccionNacional ||
      authService.hasPermission('travel_expenses:read_extemporaneous_authorizations') ||
      authService.hasPermission('travel_expenses:authorize_extemporaneous') ||
      authService.hasPermission('travel_expenses:reject_extemporaneous')
    ));

  const puedeCancelarComision = authService.canCancelarComision();
  const puedeEmitirPazYSalvo = esSuperAdmin || authService.hasPermission('travel_expenses:paz_y_salvo.manage');
  const puedeVerPresupuesto =
    !tieneContextoAuth ||
    esSuperAdmin ||
    esPresupuesto ||
    authService.hasPermission('travel_expenses:read_budget') ||
    authService.hasPermission('travel_expenses:register_rp');
  const puedeVerTesoreria =
    !tieneContextoAuth ||
    esSuperAdmin ||
    esTesoreria ||
    authService.isTesoreria() ||
    authService.hasPermission('travel_expenses:read_payments') ||
    authService.hasPermission('travel_expenses:process_payment');
  const puedeVerReintegros =
    esSuperAdmin ||
    authService.hasPermission('travel_expenses:read_reintegros') ||
    authService.hasPermission('travel_expenses:register_reintegro');
  const puedeVerSst =
    !tieneContextoAuth ||
    esSuperAdmin ||
    esSst ||
    authService.isSst() ||
    authService.hasPermission('travel_expenses:read_sst_logs') ||
    authService.hasPermission('travel_expenses:read_sst_requests');
  const puedeEnviarPresupuesto = authService.canEnviarPresupuesto();
  const puedeReenviarSst =
    !tieneContextoAuth ||
    esSuperAdmin ||
    esPresupuesto ||
    authService.hasPermission(Permissions.VIATICOS_SST_RESEND);
  const esEnlace = authService.isEnlaceDependencia();
  // Mostrar la bandeja de firmas exclusivamente si tiene rol/permiso general es_jefe, es_gerente, es_subdirector o es_director (o superAdmin)
  const puedeVerFirmasAprobacion =
    esSuperAdmin ||
    esJefeDependencia ||
    esGerenteProyecto ||
    esSubdireccion ||
    esDireccionNacional ||
    authService.hasPermission('travel_expenses.general.es_jefe_dependencia') ||
    authService.hasPermission('travel_expenses.general.es_jefe') ||
    authService.hasPermission('general.es_jefe') ||
    authService.hasPermission('travel_expenses.general.es_gerente_proyecto') ||
    authService.hasPermission('travel_expenses.general.es_gerente') ||
    authService.hasPermission('general.es_gerente') ||
    authService.hasPermission('travel_expenses.general.es_subdireccion_corporativa') ||
    authService.hasPermission('travel_expenses.general.es_subdirector') ||
    authService.hasPermission('general.es_subdirector') ||
    authService.hasPermission('travel_expenses.general.es_direccion_nacional') ||
    authService.hasPermission('travel_expenses.general.es_director') ||
    authService.hasPermission('general.es_director');

  const puedeFirmarAprobacion = puedeVerFirmasAprobacion;

  const gruposFiltrados: MenuGroup[] = grupos
    .map((grupo) => {
      let items = grupo.items.filter((item) => {
        if (item.id === 'solicitudes') {
          if ((esTesoreria || esSst) && !esSuperAdmin) return false;
          return puedeVerSolicitudes;
        }
        if (item.id === 'mis-comisiones') return puedeVerMisComisiones;
        if (item.id === 'mis-solicitudes') return !esSuperAdmin && puedeVerSolicitudesAsignadas;
        if (item.id === 'firmas-aprobacion') return puedeVerFirmasAprobacion;
        if (item.id === 'tiquetes') return !esSuperAdmin && puedeVerTiquetes;
        if (item.id === 'legalizaciones') return puedeVerLegalizaciones;
        if (item.id === 'paz-y-salvo') return puedeEmitirPazYSalvo;
        if (item.id === 'resoluciones') return !esSuperAdmin && puedeVerResoluciones;
        if (item.id === 'autorizaciones') return puedeVerAutorizaciones;
        if (item.id === 'autorizaciones-direccion') return puedeVerAutorizacionesDireccion;
        if (item.id === 'presupuesto') return puedeVerPresupuesto;
        if (item.id === 'tesoreria') return puedeVerTesoreria;
        if (item.id === 'reintegros') return puedeVerReintegros;
        if (item.id === 'sst') return puedeVerSst;
        if (item.id === 'configuracion') return puedeVerConfiguracion;
        return true;
      });

      if (esDireccionNacional && !esSuperAdmin) {
        items = items.filter((item) => item.id !== 'autorizaciones');
        items = [...items].sort((a, b) => {
          if (a.id === 'autorizaciones-direccion') return -1;
          if (b.id === 'autorizaciones-direccion') return 1;
          return 0;
        });
      } else if (esSubdireccion && !esSuperAdmin) {
        items = items.filter((item) => item.id !== 'autorizaciones-direccion');
        items = [...items].sort((a, b) => {
          if (a.id === 'autorizaciones') return -1;
          if (b.id === 'autorizaciones') return 1;
          return 0;
        });
      } else if (esPresupuesto && !esSuperAdmin) {
        items = [...items].sort((a, b) => {
          if (a.id === 'presupuesto') return -1;
          if (b.id === 'presupuesto') return 1;
          return 0;
        });
      } else if (esTesoreria && !esSuperAdmin) {
        items = [...items].sort((a, b) => {
          if (a.id === 'tesoreria') return -1;
          if (b.id === 'tesoreria') return 1;
          return 0;
        });
      } else if (esSst && !esSuperAdmin) {
        items = [...items].sort((a, b) => {
          if (a.id === 'sst') return -1;
          if (b.id === 'sst') return 1;
          return 0;
        });
      } else if ((esJefeDependencia || esGerenteProyecto) && !esSuperAdmin) {
        items = [...items].sort((a, b) => {
          if (a.id === 'firmas-aprobacion') return -1;
          if (b.id === 'firmas-aprobacion') return 1;
          return 0;
        });
      } else if (esComisionado && !esSuperAdmin) {
        items = [...items].sort((a, b) => {
          if (a.id === 'mis-comisiones') return -1;
          if (b.id === 'mis-comisiones') return 1;
          return 0;
        });
      }

      return {
        ...grupo,
        items,
      };
    })
    .filter((grupo) => grupo.items.length > 0);

  if (cargandoRol) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-xs text-slate-400">Cargando módulo de viáticos...</div>
      </div>
    );
  }

  if (esAnalista && !esSuperAdmin) {
    return <VistaAnalistaViaticos />;
  }

  const esPuroComisionado =
    esComisionado &&
    !esSuperAdmin &&
    !esSecretario &&
    !esAnalista &&
    !esControlViaticos &&
    !esSubdireccion &&
    !esDireccionNacional &&
    !esPresupuesto &&
    !esTesoreria &&
    !esSst &&
    !esJefeDependencia &&
    !esGerenteProyecto &&
    !authService.isEnlaceDependencia();

  if (esPuroComisionado) {
    return <VistaComisionadoViaticos />;
  }

  return (
    <ModuleLayout
      moduleName="VIÁTICOS Y GASTOS DE VIAJE"
      moduleDescription="Gestión de Comisiones de Servicios y Tiquetes Institucionales · ESAP"
      moduleIcon={<Plane className="w-6 h-6" />}
      moduleColor="#003DA5"
      groups={gruposFiltrados}
      activeSection={seccion}
      onSectionChange={(s) => {
        setSeccion(s as Seccion);
        setModalNuevaAbierta(false);
        setSolicitudSeleccionada(null);
        setSolicitudAResumir(null);
      }}
    >
      {mensajeExito && (
        <div className="mb-4 flex items-start justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-xs font-semibold">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            {mensajeExito}
          </span>
          <button
            type="button"
            onClick={() => setMensajeExito(null)}
            className="text-emerald-600 hover:text-emerald-800 font-bold"
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>
      )}

      {modalNuevaAbierta || solicitudAResumir ? (
        <NuevaSolicitudModal
          abierta={modalNuevaAbierta || Boolean(solicitudAResumir)}
          onCerrar={() => {
            setModalNuevaAbierta(false);
            setSolicitudAResumir(null);
          }}
          onSolicitudCreada={handleSolicitudCreada}
          onSolicitudConsolidada={handleSolicitudConsolidada}
          solicitudAResumir={solicitudAResumir}
          esSuperAdmin={esSuperAdmin}
        />
      ) : (
        <>
           {/* ── SOLICITUDES, TESORERÍA O SST ── */}
           {((seccion === 'solicitudes' && puedeVerSolicitudes) ||
             (seccion === 'tesoreria' && puedeVerTesoreria) ||
             (seccion === 'sst' && puedeVerSst)) && (
            <>
              {/* ── KPI HEADER SEGÚN SECCIÓN ── */}
              {seccion === 'tesoreria' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Obligadas (Por Pagar)</p>
                      <h3 className="text-2xl font-black text-emerald-800 mt-1">
                        {solicitudes.filter((s) => s.estado === 'OBLIGADA').length}
                      </h3>
                      <p className="text-xs text-emerald-600 font-medium mt-1">Pendientes de desembolso SIIF</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      <BadgeDollarSign className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Pagadas (Desembolsadas)</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {solicitudes.filter((s) => ESTADOS_PAGADA.includes(s.estado)).length}
                      </h3>
                      <p className="text-xs text-blue-600 font-medium mt-1">Giros formalizados</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Modalidad Avance</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {solicitudes.filter((s) => s.modalidadPago === 'AVANCE' && ESTADOS_TESORERIA_SST.includes(s.estado)).length}
                      </h3>
                      <p className="text-xs text-amber-600 font-medium mt-1">Giro previo al viaje</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                      <Clock className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Desembolsado</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {formatearMoneda(
                          solicitudes
                            .filter((s) => ESTADOS_PAGADA.includes(s.estado))
                            .reduce(
                              (acc, s) => acc + (Number(s.valorPagado || s.montoTotalEstimado || 0) || 0),
                              0,
                            )
                        )}
                      </h3>
                      <p className="text-xs text-purple-600 font-medium mt-1">Pagos ejecutados en SIIF</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                      <DollarSign className="w-6 h-6" />
                    </div>
                  </div>
                </div>
              ) : seccion === 'sst' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Comisiones Formalizadas</p>
                      <h3 className="text-2xl font-black text-emerald-800 mt-1">
                        {solicitudes.filter((s) => ESTADOS_TESORERIA_SST.includes(s.estado)).length}
                      </h3>
                      <p className="text-xs text-emerald-600 font-medium mt-1">Para cobertura y monitoreo SST</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      <HeartPulse className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Obligadas (Programadas)</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {solicitudes.filter((s) => s.estado === 'OBLIGADA').length}
                      </h3>
                      <p className="text-xs text-amber-600 font-medium mt-1">Desplazamientos próximos</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                      <Clock className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Pagadas / Desembolsadas</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {solicitudes.filter((s) => ESTADOS_PAGADA.includes(s.estado)).length}
                      </h3>
                      <p className="text-xs text-blue-600 font-medium mt-1">Giro confirmado</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Días Totales en Territorio</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {(() => {
                          const totalDias = solicitudes
                            .filter((s) => ESTADOS_TESORERIA_SST.includes(s.estado))
                            .reduce((acc, s) => {
                              const dias = Number(s.diasComision);
                              return acc + (Number.isFinite(dias) && dias > 0 ? dias : 1);
                            }, 0);
                          return Number.isInteger(totalDias)
                            ? totalDias
                            : Number(totalDias.toFixed(2));
                        })()}
                      </h3>
                      <p className="text-xs text-purple-600 font-medium mt-1">Exposición operativa</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                      <MapPin className="w-6 h-6" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Solicitudes</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">{resumen?.totalSolicitudes || 0}</h3>
                      <p className="text-xs text-blue-600 font-medium mt-1">Registradas en vigencia</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#003DA5] flex items-center justify-center font-bold">
                      <Plane className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">En Aprobación</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">{resumen?.enProcesoAprobacion || 0}</h3>
                      <p className="text-xs text-amber-600 font-medium mt-1">Pendientes por VoBo</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                      <Clock className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">En Comisión</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">{resumen?.enComisionActivas || 0}</h3>
                      <p className="text-xs text-emerald-600 font-medium mt-1">Funcionarios en territorio</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      <MapPin className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Monto Total Estimado</p>
                      <h3 className="text-2xl font-black text-slate-800 mt-1">
                        {formatearMoneda(resumen?.montoTotalEjecutado || 0)}
                      </h3>
                      <p className="text-xs text-purple-600 font-medium mt-1">Viáticos + Gastos de viaje</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                      <DollarSign className="w-6 h-6" />
                    </div>
                  </div>
                </div>
              )}

              {/* Panel Informativo de Saldo Presupuestal por Dependencia a nivel general */}
              {seccion === 'solicitudes' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 mb-6">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#003DA5] flex items-center justify-center font-bold shadow-xs">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm sm:text-base font-black text-slate-800">
                            Saldo Presupuestal por Dependencia
                          </h3>
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                            Informativo Institucional
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Seguimiento de techos presupuestales, reservas y saldos disponibles por área para viáticos y transporte.
                        </p>
                      </div>
                    </div>
                    {saldosPresupuesto.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMostrarDetalleSaldos((prev) => !prev)}
                        className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        {mostrarDetalleSaldos ? (
                          <>
                            Ocultar detalle <ChevronUp className="w-4 h-4 text-slate-500" />
                          </>
                        ) : (
                          <>
                            Ver {saldosPresupuesto.length} dependencias <ChevronDown className="w-4 h-4 text-slate-500" />
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Resumen Global Institucional */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
                    <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Presupuesto Total Techo
                      </span>
                      <h4 className="text-xl font-black text-slate-800 mt-0.5">
                        {formatearMoneda(totalesPresupuesto.inicial)}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">Asignación global vigente</p>
                    </div>

                    <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Presupuesto Total Reservado
                      </span>
                      <h4 className="text-xl font-black text-amber-600 mt-0.5">
                        {formatearMoneda(totalesPresupuesto.reservado)}
                      </h4>
                      <p className="text-[11px] text-amber-700/80 mt-0.5">Comprometido en solicitudes</p>
                    </div>

                    <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Presupuesto Total Disponible
                      </span>
                      <h4 className={`text-xl font-black mt-0.5 ${totalesPresupuesto.disponible > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {formatearMoneda(totalesPresupuesto.disponible)}
                      </h4>
                      <p className="text-[11px] text-emerald-700/80 mt-0.5">Saldo libre disponible</p>
                    </div>
                  </div>

                  {/* Desglose por dependencia */}
                  {mostrarDetalleSaldos && (
                    saldosPresupuesto.length > 0 ? (
                      <div className="mt-4 pt-4 border-t border-slate-100 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-bold uppercase tracking-wider">
                              <th className="py-2.5 px-3">Dependencia</th>
                              <th className="py-2.5 px-3 text-right">Techo Asignado</th>
                              <th className="py-2.5 px-3 text-right">Reservado</th>
                              <th className="py-2.5 px-3 text-right">Saldo Disponible</th>
                              <th className="py-2.5 px-3 text-center">Ejecución</th>
                              <th className="py-2.5 px-3 text-center">Estado</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {saldosPresupuesto.map((s) => {
                              const porcentaje = s.presupuestoInicial > 0
                                ? Math.min(100, Math.round((s.presupuestoReservado / s.presupuestoInicial) * 100))
                                : 0;
                              return (
                                <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                                  <td className="py-2.5 px-3">
                                    <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                      <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      <span>{s.nombreDependencia}</span>
                                    </div>
                                    <span className="text-[10px] text-slate-400 font-mono">Cód. {s.dependenciaId}</span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-medium text-slate-700">
                                    {formatearMoneda(s.presupuestoInicial)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-medium text-amber-700">
                                    {formatearMoneda(s.presupuestoReservado)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-black">
                                    <span className={s.presupuestoDisponible > 0 ? 'text-emerald-700' : 'text-red-600'}>
                                      {formatearMoneda(s.presupuestoDisponible)}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <div className="w-24 mx-auto">
                                      <div className="flex justify-between text-[10px] text-slate-500 mb-0.5">
                                        <span>{porcentaje}%</span>
                                      </div>
                                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            porcentaje >= 90 ? 'bg-red-500' : porcentaje >= 70 ? 'bg-amber-500' : 'bg-blue-600'
                                          }`}
                                          style={{ width: `${porcentaje}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <span
                                      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                        s.presupuestoDisponible > 0
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-red-100 text-red-800'
                                      }`}
                                    >
                                      {s.presupuestoDisponible > 0 ? 'Disponible' : 'Agotado'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="mt-4 pt-4 border-t border-slate-100 text-xs text-slate-500 text-center py-2">
                        No hay registros de saldos parametrizados por dependencia.
                      </div>
                    )
                  )}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
               <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100">
                 <div>
                   <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                     {seccion === 'tesoreria' ? (
                       <>
                         <BadgeDollarSign className="w-5 h-5 text-emerald-600" />
                         Tesorería y Desembolso — Comisiones en Etapa 8
                       </>
                     ) : seccion === 'sst' ? (
                       <>
                         <HeartPulse className="w-5 h-5 text-emerald-600" />
                         Seguridad y Salud en el Trabajo (SST) — Monitoreo de Comisiones
                       </>
                     ) : (
                       <>
                         <Plane className="w-5 h-5 text-[#003DA5]" />
                         Solicitudes de Comisión y Viáticos
                       </>
                     )}
                   </h2>
                   <p className="text-xs text-slate-500 mt-0.5">
                     {seccion === 'tesoreria'
                       ? 'Gestión de desembolsos, órdenes de pago SIIF Nación y comisiones obligadas y pagadas.'
                       : seccion === 'sst'
                         ? 'Monitoreo de funcionarios en comisión con obligación y pago formalizados ante SST.'
                         : 'Proceso de aprobación, emisión de tiquetes y resoluciones para comisiones institucionales.'}
                   </p>
                </div>
                {puedeCrearSolicitud && (
                  <button
                    type="button"
                    onClick={() => setModalNuevaAbierta(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#003DA5] hover:bg-[#002b75] text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Nueva Solicitud de Comisión
                  </button>
                )}
              </div>

              {/* Filtros */}
              <div className="flex flex-col md:flex-row md:items-center gap-3 my-4">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="Buscar por funcionario, código, ciudad o dependencia..."
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-slate-400 shrink-0" />
                  <SearchableSelect
                    id="filtroEstado"
                    options={
                      seccion === 'tesoreria' || seccion === 'sst'
                        ? OPCIONES_FILTRO_ESTADOS_TESORERIA_SST
                        : OPCIONES_FILTRO_ESTADOS_SOLICITUD
                    }
                    value={filtroEstado}
                    onChange={(valor) => setFiltroEstado(valor || 'TODOS')}
                    placeholder="Filtrar por estado"
                    allowClear={true}
                  />
                  {(Boolean(busqueda.trim()) || (filtroEstado && filtroEstado !== 'TODOS')) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBusqueda('');
                        setFiltroEstado('TODOS');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer shrink-0"
                      title="Limpiar filtros"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Limpiar filtros</span>
                    </button>
                  )}
                </div>
              </div>

              {cargando && solicitudes.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <AlertCircle className="w-4 h-4" /> Cargando solicitudes de viáticos...
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
                      <tr>
                         <th className="px-4 py-3">Código / Solicitante</th>
                         <th className="px-4 py-3">Itinerario</th>
                         <th className="px-4 py-3">Tipo & Transporte</th>
                         <th className="px-4 py-3">Monto Estimado</th>
                         <th className="px-4 py-3">Estado</th>
                          {(esSuperAdmin || esSecretario || authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_SET_PRIORITY)) && <th className="px-4 py-3">Prioridad</th>}
                         <th className="px-4 py-3 text-right">Acciones</th>
                       </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-100 bg-white">
                       {solicitudesFiltradas.length === 0 ? (
                         <tr>
                            <td colSpan={(esSuperAdmin || esSecretario || authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_SET_PRIORITY)) ? 7 : 6} className="px-4 py-8 text-center text-slate-400">
                             <div className="flex flex-col items-center justify-center gap-2">
                               <span>No se encontraron solicitudes de viáticos registradas.</span>
                               {(Boolean(busqueda.trim()) || (filtroEstado && filtroEstado !== 'TODOS')) && (
                                 <button
                                   type="button"
                                   onClick={() => {
                                     setBusqueda('');
                                     setFiltroEstado('TODOS');
                                   }}
                                   className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer"
                                 >
                                   Limpiar filtros para ver todas las solicitudes
                                 </button>
                               )}
                             </div>
                            </td>
                         </tr>
                      ) : (
                        solicitudesFiltradas.map((sol) => (
                          <tr key={sol.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-[10px] text-slate-400 tracking-wide">{sol.codigo}</span>
                                {Boolean(sol.extemporanea || sol.estado === 'EXTEMPORANEA') && (
                                  <span
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300"
                                    title="Comisión Extemporánea (menos de 14 días hábiles de anticipación)"
                                  >
                                    <Clock className="w-2.5 h-2.5 text-amber-700" />
                                    Extemporánea
                                  </span>
                                )}
                                {authService.isSuperAdmin() && sol.esCreadoPorMi && (
                                  <span className="inline-flex items-center text-blue-500" title="Radicada por mí">
                                    <UserCheck className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <div className="font-bold text-slate-800 text-sm mt-0.5">{sol.nombreComisionado}</div>
                              <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
                                {sol.cargoComisionado && <span className="text-slate-500 font-medium">{sol.cargoComisionado}</span>}
                                {sol.cargoComisionado && <span className="text-slate-300">·</span>}
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 font-semibold text-slate-700 text-[10px]" title="Dependencia">
                                  {sol.dependencia || 'Sede Central'}
                                </span>
                              </div>
                              {sol.fechaRadicacion && (
                                <div className="text-[10px] text-slate-400 mt-1" title="Fecha de radicación">
                                  Radicada: {new Date(sol.fechaRadicacion).toLocaleDateString('es-CO')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 font-bold text-slate-800 flex-wrap">
                                <span className="inline-flex items-center gap-1 text-slate-700 font-medium" title="Ciudad de Origen">
                                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  {sol.ciudadOrigen || sol.sedeOrigen || 'Bogotá D.C.'}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="inline-flex items-center gap-1 text-slate-900 font-bold" title="Ciudad de Destino">
                                  <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                  {sol.ciudadDestino}
                                  {sol.departamentoDestino && (
                                    <span className="text-slate-400 font-normal text-[11px] ml-0.5">({sol.departamentoDestino})</span>
                                  )}
                                </span>
                              </div>
                                <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5">
                                  <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span>{sol.fechaInicio} al {sol.fechaFin}</span>
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                                    {formatearDiasComision(Number(sol.diasComision || 1))}
                                  </span>
                                </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                                {sol.tipoComision.replace(/_/g, ' ')}
                              </span>
                              <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                                <Plane className="w-3 h-3 text-blue-500" />
                                {sol.medioTransporte}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-black text-slate-900 text-sm">
                                {formatearMoneda(sol.montoTotalEstimado)}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Viáticos: {formatearMoneda(sol.montoSolicitadoViaticos)}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-1 items-start">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {getBadgeEstado(sol.estado)}
                                  {sol.pendienteReintegro && (
                                    <span
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300"
                                      title="Recursos comprometidos - Requiere trámite de reintegro o liberación en Etapa 8"
                                    >
                                      <RotateCcw className="w-2.5 h-2.5 text-amber-700" />
                                      Pendiente Reintegro (Etapa 8)
                                    </span>
                                  )}
                                  {Boolean(sol.extemporanea || sol.estado === 'EXTEMPORANEA') && sol.estado !== 'EXTEMPORANEA' && (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300"
                                      title="Comisión Extemporánea (conserva condición para Dirección Nacional)"
                                    >
                                      <Clock className="w-2.5 h-2.5 text-amber-600" />
                                      Extemporánea
                                    </span>
                                  )}
                                  {sol.radicadoFueraJornada && (
                                    <span className="inline-flex items-center text-amber-600" title="Radicado fuera de jornada">
                                      <AlertCircle className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                </div>
                                {(sol.motivoDevolucion || sol.observacionesSegundaRevision) && (
                                  <div
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 max-w-[200px]"
                                    title={`Motivo de Devolución: ${sol.motivoDevolucion || sol.observacionesSegundaRevision}`}
                                  >
                                    <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                                    <span className="truncate">
                                      {sol.motivoDevolucion || sol.observacionesSegundaRevision}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>
                             {(esSuperAdmin || esSecretario || authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_SET_PRIORITY)) && (
                              <td className="px-4 py-3">
                                {['SOLICITADO', 'EXTEMPORANEA'].includes(sol.estado) ? (
                                  <select
                                    value={sol.prioridad || 'MEDIA'}
                                    onChange={async (e) => {
                                      const nueva = e.target.value;
                                      try {
                                        await viaticosService.actualizarPrioridad(sol.id, nueva);
                                        setMensajeExito(`Prioridad de ${sol.codigo || 'la solicitud'} actualizada a ${nueva}.`);
                                        cargarDatos();
                                      } catch (err) {
                                        console.error(err);
                                        setMensajeExito('No fue posible actualizar la prioridad.');
                                      }
                                    }}
                                    className={`px-2 py-0.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                      sol.prioridad === 'ALTA'
                                        ? 'bg-red-50 text-red-700 border-red-200 hover:border-red-400'
                                        : sol.prioridad === 'MEDIA'
                                          ? 'bg-amber-50 text-amber-700 border-amber-200 hover:border-amber-400'
                                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:border-emerald-400'
                                    }`}
                                    title="Cambiar prioridad de revisión"
                                  >
                                    <option value="ALTA">Alta</option>
                                    <option value="MEDIA">Media</option>
                                    <option value="BAJA">Baja</option>
                                  </select>
                                ) : sol.prioridad ? (
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      sol.prioridad === 'ALTA'
                                        ? 'bg-red-50 text-red-700'
                                        : sol.prioridad === 'MEDIA'
                                          ? 'bg-amber-50 text-amber-700'
                                          : 'bg-emerald-50 text-emerald-700'
                                    }`}
                                  >
                                    {sol.prioridad}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                            )}
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                {sol.estado === 'OBLIGADA' && (esTesoreria || authService.canProcesarPago()) && (
                                  <button
                                    type="button"
                                    onClick={() => setSolicitudParaPagar(sol)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-sm transition-all cursor-pointer mr-1"
                                    title="Procesar Desembolso y Pago (Etapa 8)"
                                    aria-label="Procesar Desembolso"
                                  >
                                    <BadgeDollarSign className="w-3.5 h-3.5 text-white" />
                                    <span>Procesar Pago</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleExportarPDF(sol)}
                                  disabled={exportando}
                                  className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors disabled:opacity-50"
                                  title="Exportar Formato 023"
                                  aria-label="Exportar Formato 023"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleVerDetalle(sol)}
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                                  title={sol.estado === 'PENDIENTE_FIRMAS' ? 'Ver detalles y gestión de firmas (Formato 023)' : 'Ver Detalle'}
                                  aria-label="Ver Detalle"
                                >
                                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                                </button>
                                {['SOLICITADO', 'EXTEMPORANEA'].includes(sol.estado) &&
                                  (esSuperAdmin ||
                                    esSecretario ||
                                    authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_ASSIGN_ANALYST)) && (
                                    <button
                                      type="button"
                                      onClick={() => handleVerDetalle(sol)}
                                      className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition-colors"
                                      title={
                                        sol.analistaAsignadoId
                                          ? 'Reasignar Analista / Cambiar Prioridad'
                                          : 'Asignar Analista (Etapa 4)'
                                      }
                                      aria-label="Asignar Analista"
                                    >
                                      <UserPlus className="w-3.5 h-3.5" />
                                    </button>
                                )}
                                {sol.estado === 'PENDIENTE' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const completa = await viaticosService.obtenerSolicitudCompleta(sol.id);
                                      setSolicitudAResumir(completa);
                                    }}
                                    className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 transition-colors"
                                    title="Continuar solicitud en borrador"
                                    aria-label="Continuar solicitud"
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {sol.estado === 'PENDIENTE_FIRMAS' && puedeFirmarAprobacion && !esEnlace && (
                                  <button
                                    type="button"
                                    onClick={() => setSolicitudParaFirmas(sol)}
                                    className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 transition-colors shadow-xs"
                                    title="Gestionar firmas de aprobación institucional (Formato 023)"
                                    aria-label="Firmas de aprobación"
                                  >
                                    <FileSignature className="w-3.5 h-3.5 text-amber-800" />
                                  </button>
                                )}
                                {sol.estado === 'DEVUELTA' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const completa = await viaticosService.obtenerSolicitudCompleta(sol.id);
                                      setSolicitudAResumir(completa);
                                    }}
                                    className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 transition-colors shadow-xs"
                                    title="Subsanar y editar solicitud devuelta"
                                    aria-label="Subsanar solicitud"
                                  >
                                    <FileEdit className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {puedeCrearSolicitud && ['RADICADA'].includes(sol.estado) && (
                                  <button
                                    type="button"
                                    onClick={() => void handleConsolidar(sol)}
                                    className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors"
                                    title="Consolidar y enviar a revisión (RF-LIQ-004)"
                                    aria-label="Consolidar y enviar a revisión"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {(sol.estado === 'SOLICITADA_SIIF' || sol.estado === 'VERIFICADA') && puedeVerControlViaticos && (
                                  <button
                                    type="button"
                                    onClick={() => void handleAbrirControlCruzado(sol)}
                                    className={`p-1.5 rounded-lg transition-colors ${
                                      sol.estado === 'VERIFICADA'
                                        ? 'bg-blue-50 hover:bg-blue-100 text-blue-700'
                                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                    }`}
                                    title={
                                      sol.estado === 'SOLICITADA_SIIF'
                                        ? 'Realizar Control Cruzado (Segunda Revisión)'
                                        : 'Consultar Expediente Verificado (2do Nivel)'
                                    }
                                    aria-label={
                                      sol.estado === 'SOLICITADA_SIIF'
                                        ? 'Realizar Control Cruzado'
                                        : 'Consultar Expediente Verificado'
                                    }
                                  >
                                    {sol.estado === 'VERIFICADA' ? (
                                      <Eye className="w-3.5 h-3.5" />
                                    ) : (
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                {sol.estado === 'EN_REVOCATORIA' && (esOrdenadorGasto || esSuperAdmin) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSolicitudParaRevocatoria(sol);
                                      setModalRevocatoriaAbierto(true);
                                    }}
                                    className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 transition-colors shadow-xs"
                                    title="Registrar Revocatoria en SIIF Nación"
                                    aria-label="Registrar Revocatoria SIIF"
                                  >
                                    <ShieldAlert className="w-3.5 h-3.5 text-amber-800" />
                                  </button>
                                )}
                                {puedeCancelarComision && sol.estado !== 'LEGALIZADO' && sol.estado !== 'CANCELADA' && sol.estado !== 'REVOCADA' && sol.estado !== 'EN_REVOCATORIA' && (
                                  <button
                                    type="button"
                                    onClick={() => setSolicitudParaCancelar(sol)}
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors"
                                    title="Cancelar Comisión (RF-AUT-003)"
                                    aria-label="Cancelar Comisión"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

           {/* ── TIQUETES ── */}
           {seccion === 'tiquetes' && puedeVerTiquetes && (
             <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-emerald-600" />
                    Reserva y Emisión de Pasajes
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Gestión de itinerarios, pasajes aéreos y terrestres para funcionarios en comisión de servicios.
                  </p>
                </div>
                <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-bold">
                  Convenio Marco Satena / Avianca / Clic
                </span>
              </div>
              <div className="p-8 text-center text-slate-400 text-xs">
                <CreditCard className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                La gestión de pasajes y alojamiento se habilita tras la emisión de la resolución de comisión.
              </div>
            </div>
          )}

           {/* ── LEGALIZACIONES ── */}
           {seccion === 'legalizaciones' && puedeVerLegalizaciones && (
             <LegalizacionesSeccion />
          )}
           {seccion === 'paz-y-salvo' && puedeEmitirPazYSalvo && (
             <PazYSalvoCoordinadora />
          )}

            {/* ── RESOLUCIONES ── */}
            {seccion === 'resoluciones' && puedeVerResoluciones && (
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
               <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                 <div>
                   <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                     <FileCheck className="w-5 h-5 text-purple-600" />
                     Resoluciones Institucionales de Comisión
                   </h2>
                   <p className="text-xs text-slate-500 mt-0.5">
                     Actos administrativos oficializados por la Subdirección de Gestión Institucional.
                   </p>
                 </div>
               </div>
               <div className="p-8 text-center text-slate-400 text-xs">
                 <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                 Las resoluciones asociadas a cada solicitud aparecerán aquí tras su aprobación.
               </div>
             </div>
           )}

             {/* ── MIS COMISIONES (ROL COMISIONADO) ── */}
             {seccion === 'mis-comisiones' && puedeVerMisComisiones && (
               <ComisionadoInbox
                 onIrALegalizacion={() => {
                   setSeccion('legalizaciones');
                 }}
               />
             )}

             {/* ── MIS SOLICITUDES ASIGNADAS ── */}
{seccion === 'mis-solicitudes' && puedeVerSolicitudesAsignadas && (
                <SolicitudesAsignadasAnalista />
              )}

              {/* ── BANDEJA DE FIRMAS DE APROBACIÓN (FORMATO 023) ── */}
              {seccion === 'firmas-aprobacion' && puedeVerFirmasAprobacion && (
                <BandejaFirmasAprobacion
                  onVerDetalle={(sol) => setSolicitudSeleccionada(sol)}
                />
              )}

              {/* ── AUTORIZACIÓN CORPORATIVA (ETAPA 6) ── */}
              {seccion === 'autorizaciones' && puedeVerAutorizaciones && (
                <AutorizacionInbox />
              )}

              {/* ── AUTORIZACIÓN EXTEMPORÁNEA DIRECCIÓN NACIONAL (ETAPA 6) ── */}
              {seccion === 'autorizaciones-direccion' && puedeVerAutorizacionesDireccion && (
                <AutorizacionDireccionInbox />
              )}

               {/* ── BANDEJA DE PRESUPUESTO Y RP SIIF (ETAPA 7) ── */}
               {seccion === 'presupuesto' && puedeVerPresupuesto && (
                 <PresupuestoInbox />
               )}

               {/* ── REINTEGROS DE COMISIONES (ETAPA 8) ── */}
               {seccion === 'reintegros' && puedeVerReintegros && (
                 <ReintegrosInbox />
               )}

             {/* ── CONFIGURACIÓN ── */}
             {seccion === 'configuracion' && puedeVerConfiguracion && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
               <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100">
                 <div>
                   <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                     <Settings className="w-5 h-5 text-slate-600" />
                     Configuración del Módulo de Viáticos
                   </h2>
                   <p className="text-xs text-slate-500 mt-0.5">
                     Parámetros, formularios, checklist y reglas de negocio del módulo.
                   </p>
                 </div>
               </div>
               <div className="mt-4">
                 <ParametrizacionManager />
               </div>
             </div>
           )}

          {/* ── MODAL DETALLE DE SOLICITUD ── */}
          {solicitudSeleccionada && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto">
              <div className="bg-white rounded-2xl max-w-4xl w-full my-auto shadow-2xl border border-slate-200 flex flex-col h-[88vh] max-h-[88vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-100 shrink-0 bg-gradient-to-r from-slate-50 via-white to-blue-50/20">
                  <div className="min-w-0 flex-1 pr-3">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                        {solicitudSeleccionada.codigo}
                      </span>
                      <span>{getBadgeEstado(solicitudSeleccionada.estado)}</span>
                      {authService.isSuperAdmin() && solicitudSeleccionada.esCreadoPorMi && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100 font-semibold" title="Radicada por mí">
                          <UserCheck className="w-3 h-3" /> Radicada por mí
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                      {solicitudSeleccionada.nombreComisionado}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportarPDF(solicitudSeleccionada)}
                      disabled={exportando}
                      className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-[#003DA5] border border-blue-200/80 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                      title="Exportar Formato 023"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Exportar 023</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSolicitudSeleccionada(null);
                        setSolicitudCompletaDetalle(null);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                      aria-label="Cerrar detalle"
                      title="Cerrar"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div 
                  className="px-6 py-4 space-y-4 text-xs overflow-y-auto flex-1 min-h-0 scrollbar-thin"
                  style={{ maxHeight: 'calc(88vh - 120px)', overscrollBehavior: 'contain' }}
                >
                  {/* Grid de Datos Generales */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="bg-slate-50/80 border border-slate-100 rounded-xl p-2.5">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block mb-0.5">Cargo Comisionado</span>
                      <span className="font-bold text-slate-800 text-xs block truncate">{solicitudSeleccionada.cargoComisionado || '—'}</span>
                      <span className="text-[10px] text-slate-500 font-mono mt-0.5 block truncate">C.C. {solicitudSeleccionada.cedulaComisionado || '—'}</span>
                    </div>
                    <div className="bg-slate-50/80 border border-slate-100 rounded-xl p-2.5">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block mb-0.5">Dependencia</span>
                      <span className="font-bold text-slate-800 text-xs block truncate">{solicitudSeleccionada.dependencia || '—'}</span>
                    </div>
                    <div className="bg-slate-50/80 border border-slate-100 rounded-xl p-2.5">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block mb-0.5">Ruta de Comisión</span>
                      <span className="font-bold text-slate-800 text-xs block truncate">
                        {solicitudSeleccionada.ciudadDestino} ({solicitudSeleccionada.departamentoDestino})
                      </span>
                      <span className="text-[10px] text-slate-500 block truncate mt-0.5">
                        Origen: {solicitudSeleccionada.ciudadOrigen || solicitudSeleccionada.sedeOrigen || 'Bogotá D.C.'}
                      </span>
                    </div>
                    <div className="bg-slate-50/80 border border-slate-100 rounded-xl p-2.5">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block mb-0.5">Itinerario / Fechas</span>
                      <div className="font-bold text-slate-800 text-xs block truncate">
                        {solicitudSeleccionada.fechaInicio} al {solicitudSeleccionada.fechaFin}
                      </div>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-100 mt-1">
                        {formatearDiasComision(Number(solicitudSeleccionada.diasComision || 1))}
                      </span>
                    </div>
                  </div>

                  {/* Resumen Financiero Completo y Desglosado */}
                  {(() => {
                    const montoViaticos = Number(
                      (solicitudCompletaDetalle as any)?.montoViaticos ??
                      solicitudSeleccionada.montoSolicitadoViaticos ??
                      solicitudSeleccionada.montoViaticos ??
                      0,
                    );
                    const montoGastosViaje = Number(
                      (solicitudCompletaDetalle as any)?.montoGastosViaje ??
                      solicitudSeleccionada.montoSolicitadoGastosViaje ??
                      solicitudSeleccionada.montoGastosViaje ??
                      0,
                    );
                    const costoTiquetes = Number(
                      (solicitudCompletaDetalle as any)?.costoEstimadoTiquete ??
                      solicitudSeleccionada.costoEstimadoTiquete ??
                      0,
                    );
                    const montoTotal = Number(
                      (solicitudCompletaDetalle as any)?.montoTotal ??
                      solicitudSeleccionada.montoTotalEstimado ??
                      solicitudSeleccionada.montoTotal ??
                      (montoViaticos + montoGastosViaje + costoTiquetes),
                    );

                    return (
                      <div className="bg-slate-50/70 border border-slate-200/90 rounded-2xl p-3 sm:p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-[11px] uppercase tracking-wider font-extrabold text-slate-700 flex items-center gap-1.5">
                            <DollarSign className="w-3.5 h-3.5 text-[#003DA5]" />
                            Desglose de Liquidación Económica
                          </span>
                          <span className="text-[10px] text-slate-500 font-medium">
                            Cálculo consolidado de viáticos, desplazamientos y tiquetes
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Viáticos</span>
                            <span className="font-mono font-bold text-slate-900 text-xs sm:text-sm block">
                              {formatearMoneda(montoViaticos)}
                            </span>
                            <span className="text-[9px] text-slate-500 mt-0.5 block truncate">Alojamiento y manutención</span>
                          </div>
                          <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Gastos de Viaje</span>
                            <span className="font-mono font-bold text-slate-900 text-xs sm:text-sm block">
                              {formatearMoneda(montoGastosViaje)}
                            </span>
                            <span className="text-[9px] text-slate-500 mt-0.5 block truncate">Terminales y traslados</span>
                          </div>
                          <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Tiquetes Aéreos</span>
                            <span className="font-mono font-bold text-sky-800 text-xs sm:text-sm block">
                              {formatearMoneda(costoTiquetes)}
                            </span>
                            <span className="text-[9px] text-slate-500 mt-0.5 block truncate">
                              {costoTiquetes > 0 ? 'Tarifa pasajes de comisión' : 'Por cotizar / No aplica'}
                            </span>
                          </div>
                          <div className="bg-blue-50/90 border border-blue-200 rounded-xl p-2.5 shadow-2xs">
                            <span className="text-[10px] uppercase font-bold text-[#003DA5] block mb-0.5">Total Consolidado</span>
                            <span className="font-mono font-black text-[#003DA5] text-xs sm:text-sm block">
                              {formatearMoneda(montoTotal)}
                            </span>
                            <span className="text-[9px] text-blue-700 mt-0.5 block font-semibold truncate">Viáticos + Gastos + Tiquetes</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  {(solicitudSeleccionada.motivoDevolucion || solicitudSeleccionada.observacionesSegundaRevision) && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] uppercase tracking-wider text-rose-800 font-black block">
                            Devolución de Control Viáticos (Hallazgo para subsanar)
                          </span>
                          <p className="text-xs text-rose-900 mt-1 font-mono bg-white/70 p-2.5 rounded-lg border border-rose-200/60 whitespace-pre-wrap leading-relaxed">
                            {solicitudSeleccionada.motivoDevolucion || solicitudSeleccionada.observacionesSegundaRevision}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Justificación</span>
                    <p className="bg-slate-50 p-2.5 rounded-lg text-slate-700 leading-relaxed border border-slate-100">
                      {solicitudSeleccionada.justificacion}
                    </p>
                  </div>

                   <div>
                     <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Archivos adjuntos</span>
                     {cargandoDocumentos ? (
                       <div className="py-2 text-xs text-slate-400">Cargando archivos...</div>
                     ) : documentosSoporte.length === 0 ? (
                       <p className="text-xs text-slate-500 italic">No hay documentos adjuntos.</p>
                     ) : (
                       <div className="space-y-1.5">
                         {documentosSoporte.map((doc) => {
                           const urlArchivo = viaticosService.obtenerUrlArchivo(doc.urlRepositorio);
                           return (
                             <div
                               key={doc.id}
                               className="flex items-center justify-between bg-slate-50 p-2 rounded-lg border border-slate-100"
                             >
                               <div className="min-w-0 flex-1">
                                 <p className="text-xs font-semibold text-slate-800 truncate">{doc.nombreArchivoOriginal}</p>
                                 <p className="text-[10px] text-slate-500">{doc.tipoDocumento}</p>
                               </div>
                               <div className="shrink-0 ml-2 flex items-center gap-1">
                                 <button
                                   type="button"
                                   onClick={() =>
                                     abrirDocumentoVisor({
                                       url: urlArchivo,
                                       nombre: doc.nombreArchivoOriginal,
                                       tipo: doc.tipoDocumento,
                                     })
                                   }
                                   className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                                   title="Previsualizar documento"
                                 >
                                   <Eye className="w-3.5 h-3.5" />
                                 </button>
                                 <a
                                   href={urlArchivo}
                                   target="_blank"
                                   rel="noopener noreferrer"
                                   className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-400 hover:text-slate-700 hover:border-slate-300"
                                   title="Abrir en pestaña nueva"
                                 >
                                   <ExternalLink className="w-3.5 h-3.5" />
                                 </a>
                               </div>
                             </div>
                           );
                         })}
                       </div>
                     )}
                   </div>

                   {(esSuperAdmin || esSecretario || authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_SET_PRIORITY)) && ['SOLICITADO', 'EXTEMPORANEA'].includes(solicitudSeleccionada.estado) && (
                     <div className="mt-4 space-y-3">
                       <div className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                         <span className="text-[10px] uppercase tracking-wider text-blue-600 font-bold block mb-2">Controles de Revisión (Etapa 4)</span>
                         <div className="flex items-center gap-2 mb-2">
                           <Flag className="w-4 h-4 text-blue-600" />
                           <span className="text-xs font-bold text-slate-700">Prioridad</span>
                         </div>
                         <select
                           value={prioridadSeleccionada}
                           onChange={(e) => setPrioridadSeleccionada(e.target.value)}
                           className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                         >
                           <option value="ALTA">Alta</option>
                           <option value="MEDIA">Media</option>
                           <option value="BAJA">Baja</option>
                         </select>
                         <button
                           type="button"
                           onClick={async () => {
                             if (!solicitudSeleccionada) return;
                             setGuardandoPrioridad(true);
                             try {
                               await viaticosService.actualizarPrioridad(solicitudSeleccionada.id, prioridadSeleccionada);
                               setMensajeExito(`Prioridad actualizada a ${prioridadSeleccionada} correctamente.`);
                               cargarDatos();
                             } catch (error) {
                               console.error('Error guardando prioridad:', error);
                               setMensajeExito('No fue posible actualizar la prioridad.');
                             } finally {
                               setGuardandoPrioridad(false);
                             }
                           }}
                           disabled={guardandoPrioridad}
                           className="mt-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 transition-colors"
                         >
                           {guardandoPrioridad ? 'Guardando...' : 'Guardar Prioridad'}
                         </button>
                       </div>

                       <div className="p-3 bg-red-50 rounded-lg border border-red-100">
                         <div className="flex items-center gap-2 mb-2">
                           <Undo2 className="w-4 h-4 text-red-600" />
                           <span className="text-xs font-bold text-slate-700">Devolver a Dependencia</span>
                         </div>
                         <textarea
                           value={motivoDevolucion}
                           onChange={(e) => setMotivoDevolucion(e.target.value)}
                           placeholder="Escriba el motivo detallado de la devolución..."
                           rows={3}
                           className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500"
                         />
                         <button
                           type="button"
                           onClick={async () => {
                             if (!solicitudSeleccionada || !motivoDevolucion.trim()) return;
                             setDevolviendo(true);
                             try {
                               await viaticosService.devolverSolicitud(solicitudSeleccionada.id, motivoDevolucion.trim());
                               setMensajeExito('Solicitud devuelta a la dependencia correctamente.');
                               setMotivoDevolucion('');
                               cargarDatos();
                               setSolicitudSeleccionada(null);
                             } catch (error) {
                               console.error('Error devolviendo solicitud:', error);
                               setMensajeExito('No fue posible devolver la solicitud.');
                             } finally {
                               setDevolviendo(false);
                             }
                           }}
                           disabled={devolviendo || !motivoDevolucion.trim()}
                           className="mt-2 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 transition-colors"
                         >
                           {devolviendo ? 'Devolviendo...' : 'Confirmar Devolución'}
                         </button>
                       </div>
                     </div>
                   )}

                   {(esSuperAdmin || esSecretario || authService.hasPermission(Permissions.VIATICOS_SOLICITUDES_ASSIGN_ANALYST)) && ['SOLICITADO', 'EXTEMPORANEA'].includes(solicitudSeleccionada.estado) && (
                     <div className="mt-4 space-y-3">
                       <div className="p-3 bg-indigo-50 rounded-lg border border-indigo-100">
                         <span className="text-[10px] uppercase tracking-wider text-indigo-600 font-bold block mb-2">Asignar Solicitud a Analista (RF-REC-002)</span>
                          <TableroCargaAnalistas
                            analistaSeleccionadoId={analistaSeleccionadoId}
                            onSeleccionarAnalista={setAnalistaSeleccionadoId}
                            analistaAsignadoId={solicitudSeleccionada.analistaAsignadoId}
                            solicitudId={solicitudSeleccionada.id}
                          />
                          <button
                            type="button"
                            onClick={handleConfirmarAsignacion}
                            style={
                              asignando || !analistaSeleccionadoId
                                ? { backgroundColor: '#e2e8f0', color: '#475569', cursor: 'not-allowed', pointerEvents: 'none' }
                                : { backgroundColor: '#4f46e5', color: '#ffffff', cursor: 'pointer' }
                            }
                            className="mt-3 w-full px-3 py-2 rounded-lg text-xs font-bold transition-colors"
                          >
                            {asignando ? 'Asignando...' : 'Confirmar Asignación'}
                          </button>
                       </div>
                     </div>
                   )}

                    {solicitudSeleccionada.estado === 'EN_REVOCATORIA' && (
                      <div className="mt-4 p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                            <ShieldAlert className="w-4 h-4 text-amber-700" />
                            Proceso de Revocatoria en Curso (SIIF Nación)
                          </span>
                          {(esOrdenadorGasto || esSuperAdmin) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSolicitudParaRevocatoria(solicitudSeleccionada);
                                setModalRevocatoriaAbierto(true);
                              }}
                              className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold transition-all shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              Gestionar Revocatoria en SIIF
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-amber-800">
                          {solicitudSeleccionada.procesoRevocatoria?.fase === 'PENDIENTE_REDUCCION_PRESUPUESTO'
                            ? 'El Ordenador del Gasto ya radicó el reporte en SIIF Nación. Se encuentra en Presupuesto para aplicar la reducción del RP.'
                            : 'La comisión fue cancelada tras su autorización. Se requiere que el Ordenador del Gasto radique el acto en SIIF Nación y adjunte el reporte en PDF.'}
                        </p>
                      </div>
                    )}

                    {solicitudSeleccionada.estado === 'REVOCADA' && (
                      <div className="mt-4 p-4 bg-rose-50/70 rounded-xl border border-rose-200 space-y-2">
                        <div className="flex items-center gap-1.5 text-rose-900 font-bold text-xs">
                          <CheckCircle2 className="w-4 h-4 text-rose-600" />
                          Comisión Formalmente REVOCADA
                        </div>
                        <p className="text-xs text-slate-700">
                          La comisión fue revocada en SIIF Nación y los compromisos presupuestales asociados han sido liberados.
                        </p>
                      </div>
                    )}

                    {puedeCancelarComision &&
                      solicitudSeleccionada.estado !== 'LEGALIZADO' &&
                      solicitudSeleccionada.estado !== 'CANCELADA' &&
                      solicitudSeleccionada.estado !== 'REVOCADA' &&
                      solicitudSeleccionada.estado !== 'EN_REVOCATORIA' && (
                        <div className="mt-4 p-3.5 bg-rose-50 rounded-xl border border-rose-100 flex items-center justify-between">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-rose-700 font-bold block">
                              Novedades de Comisión (Etapa 6)
                            </span>
                            <p className="text-xs text-slate-600 mt-0.5">
                              Cancelar comisión con trazabilidad completa y registro de responsable.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSolicitudParaCancelar(solicitudSeleccionada)}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white rounded-lg text-xs font-bold transition-all shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancelar Comisión
                          </button>
                        </div>
                      )}

                    {solicitudSeleccionada.estado === 'CANCELADA' && (
                      <div className="mt-4 p-3.5 bg-rose-50/50 rounded-xl border border-rose-200">
                        <div className="flex items-center gap-1.5 text-rose-800 font-bold text-xs mb-1">
                          <XCircle className="w-4 h-4 text-rose-600" />
                          Comisión Cancelada (RF-AUT-003)
                        </div>
                        {solicitudSeleccionada.motivoCancelacion && (
                          <p className="text-xs text-slate-800 mt-1">
                            <span className="font-semibold text-slate-700">Motivo:</span> {solicitudSeleccionada.motivoCancelacion}
                          </p>
                        )}
                        {solicitudSeleccionada.responsableCancelacion && (
                          <p className="text-[11px] text-slate-600 mt-1">
                            <span className="font-semibold text-slate-700">Responsable:</span> {solicitudSeleccionada.responsableCancelacion}
                          </p>
                        )}
                        {solicitudSeleccionada.pendienteReintegro && (
                          <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-100 text-amber-900 border border-amber-300 rounded-md text-xs font-bold">
                            <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                            Recursos comprometidos: Pendiente de reintegro o liberación presupuestal (Etapa 8)
                          </div>
                        )}
                      </div>
                    )}

                    {solicitudSeleccionada.estado === 'AUTORIZADA' && !(solicitudSeleccionada as any).enviadoPresupuesto && puedeEnviarPresupuesto && (
                      <div className="mt-4 p-3.5 bg-teal-50 rounded-xl border border-teal-200 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-teal-800 font-bold block">
                            Paso a Presupuesto (Etapa 7)
                          </span>
                          <p className="text-xs text-teal-900 mt-0.5">
                            Comisión autorizada lista para radicar en el Grupo de Presupuesto para expedición de RP en SIIF Nación.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`¿Desea enviar la comisión ${solicitudSeleccionada.codigo} al Grupo de Presupuesto?`)) return;
                            setEnviandoPresupuestoId(solicitudSeleccionada.id);
                            try {
                              await viaticosService.enviarPaquetePresupuesto(solicitudSeleccionada.id);
                              setMensajeExito(`Comisión ${solicitudSeleccionada.codigo} enviada a Presupuesto correctamente.`);
                              cargarDatos();
                              setSolicitudSeleccionada(null);
                            } catch (err: any) {
                              console.error('Error enviando a presupuesto:', err);
                              setMensajeExito('No fue posible enviar la comisión a Presupuesto.');
                            } finally {
                              setEnviandoPresupuestoId(null);
                            }
                          }}
                          disabled={enviandoPresupuestoId === solicitudSeleccionada.id}
                          style={{ backgroundColor: '#0f766e', color: '#ffffff' }}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0 ml-3 hover:opacity-90 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5 text-white" />
                          <span className="text-white">{enviandoPresupuestoId === solicitudSeleccionada.id ? 'Enviando...' : 'A Presupuesto'}</span>
                        </button>
                      </div>
                    )}

                    {(solicitudSeleccionada.estado === 'EN_PRESUPUESTO' || (solicitudSeleccionada.estado === 'AUTORIZADA' && Boolean((solicitudSeleccionada as any).enviadoPresupuesto))) && (
                      <div className="mt-4 p-3.5 bg-teal-50/60 rounded-xl border border-teal-200 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-1.5 text-teal-900 font-bold text-xs mb-1">
                            <Clock className="w-4 h-4 text-teal-700" />
                            En Bandeja de Presupuesto (Etapa 7)
                          </div>
                          <p className="text-xs text-teal-800">
                            El paquete de la comisión se encuentra radicado ante el Grupo de Presupuesto para la expedición del Registro Presupuestal (RP) en SIIF Nación.
                          </p>
                        </div>
                        {puedeVerPresupuesto && (
                          <button
                            type="button"
                            onClick={() => {
                              setSeccion('presupuesto');
                              setSolicitudSeleccionada(null);
                            }}
                            style={{ backgroundColor: '#003DA5', color: '#ffffff' }}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs hover:opacity-90 inline-flex items-center gap-1.5 shrink-0 ml-3 cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5 text-white" />
                            <span className="text-white">Ir a Presupuesto</span>
                          </button>
                        )}
                      </div>
                    )}

                    {solicitudSeleccionada.estado === 'COMPROMETIDA' && (
                      <div className="mt-4 p-3.5 bg-emerald-50/80 rounded-xl border border-emerald-200">
                        <div className="flex items-center gap-1.5 text-emerald-900 font-bold text-xs mb-1">
                          <Receipt className="w-4 h-4 text-emerald-700" />
                          Registro Presupuestal (RP) Expedido — COMPROMETIDA (Etapa 7)
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
                          <div className="bg-white p-2 rounded-lg border border-emerald-100">
                            <span className="text-[10px] text-slate-400 block font-semibold">Código RP:</span>
                            <span className="font-mono font-bold text-emerald-950">{(solicitudSeleccionada as any).codigoRp || (solicitudSeleccionada as any).numeroRp || 'Registrado'}</span>
                          </div>
                          <div className="bg-white p-2 rounded-lg border border-emerald-100">
                            <span className="text-[10px] text-slate-400 block font-semibold">Fecha RP:</span>
                            <span className="font-bold text-slate-800">{(solicitudSeleccionada as any).fechaRp ? new Date((solicitudSeleccionada as any).fechaRp).toLocaleDateString() : 'N/A'}</span>
                          </div>
                          {(solicitudSeleccionada as any).valorComprometido != null && (
                            <div className="bg-white p-2 rounded-lg border border-emerald-100">
                              <span className="text-[10px] text-slate-400 block font-semibold">Valor Comprometido:</span>
                              <span className="font-bold text-emerald-700">{formatearMoneda((solicitudSeleccionada as any).valorComprometido)}</span>
                            </div>
                          )}
                          {(solicitudSeleccionada as any).rubroRp && (
                            <div className="bg-white p-2 rounded-lg border border-emerald-100">
                              <span className="text-[10px] text-slate-400 block font-semibold">Rubro Presupuestal:</span>
                              <span className="font-bold text-slate-800 truncate block">{(solicitudSeleccionada as any).rubroRp}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* ========================================================================= */}
                    {/* HITO GRÁFICO SST (RF-PAG-002 — Etapa 8: Notificación Automática a SST)    */}
                    {/* ========================================================================= */}
                    {Boolean(solicitudSeleccionada.notificadoSst || logsSst.length > 0 || ESTADOS_PAGADA.includes(solicitudSeleccionada.estado)) && (() => {
                      const ultimoLogSst = logsSst[0];
                      const payloadSst = (ultimoLogSst?.payloadNotificado as any) || {
                        nombre_completo_comisionado: solicitudSeleccionada.nombreComisionado,
                        documento_identidad: solicitudSeleccionada.cedulaComisionado,
                        ciudad_destino: `${solicitudSeleccionada.ciudadDestino} (${solicitudSeleccionada.departamentoDestino})`,
                        fecha_inicio_viaje: solicitudSeleccionada.fechaInicio,
                        fecha_fin_viaje: solicitudSeleccionada.fechaFin,
                        objeto_comision: solicitudSeleccionada.justificacion,
                        consecutivo_comision: solicitudSeleccionada.codigo,
                      };

                      return (
                        <div className="mt-4 p-3.5 bg-emerald-50/90 rounded-xl border border-emerald-300 shadow-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
                                <HeartPulse className="w-4 h-4 text-emerald-700" />
                              </span>
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                                  <span>✅ Notificación automática enviada a SST (Seguridad y Salud en el Trabajo)</span>
                                </div>
                                <span className="text-[11px] font-medium text-emerald-800">
                                  {ultimoLogSst?.fechaEnvio
                                    ? `Despachado: ${new Date(ultimoLogSst.fechaEnvio).toLocaleString('es-CO')}`
                                    : 'Despacho formalizado al procesar desembolso'}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {puedeReenviarSst && (
                                <button
                                  type="button"
                                  onClick={handleReenviarSst}
                                  disabled={reenviandoSst}
                                  title="Forzar reenvío formal a SST"
                                  className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <RefreshCw className={`w-3 h-3 ${reenviandoSst ? 'animate-spin' : ''}`} />
                                  <span>{reenviandoSst ? 'Reenviando...' : 'Reenviar'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setExpandirSst(!expandirSst)}
                                className="p-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 transition-colors cursor-pointer"
                                title={expandirSst ? 'Ocultar datos notificados' : 'Previsualizar datos notificados a SST'}
                                aria-expanded={expandirSst}
                              >
                                {expandirSst ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          {mensajeSst && (
                            <div className={`mt-2 p-2 rounded-lg text-xs font-medium ${mensajeSst.tipo === 'exito' ? 'bg-emerald-100 text-emerald-900 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                              {mensajeSst.texto}
                            </div>
                          )}

                          {/* Panel colapsable de datos notificados */}
                          {expandirSst && (
                            <div className="mt-3 pt-3 border-t border-emerald-200 text-xs space-y-2">
                              <div className="flex items-center justify-between text-[11px] text-emerald-800 font-semibold mb-1">
                                <span>Expediente de Desplazamiento Formalizado ante SST</span>
                                <span className="font-mono bg-white px-2 py-0.5 rounded border border-emerald-200 text-emerald-950">
                                  Canal: Bandeja In-App & Correo · Destino: Rol SST ({ultimoLogSst?.destinatario || 'sst@esap.edu.co'})
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Comisionado</span>
                                  <span className="font-bold text-slate-800 block truncate">
                                    {payloadSst.nombre_completo_comisionado || 'Servidor Comisionado'}
                                  </span>
                                  <span className="text-[10px] text-slate-500 font-mono">
                                    C.C. {payloadSst.documento_identidad || 'N/A'}
                                  </span>
                                </div>
                                <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Destino</span>
                                  <span className="font-bold text-slate-800 block truncate">
                                    {payloadSst.ciudad_destino || 'Destino Oficial'}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    Itinerario Autorizado
                                  </span>
                                </div>
                                <div className="bg-white p-2.5 rounded-lg border border-emerald-100 col-span-2 sm:col-span-1">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Fechas de Desplazamiento</span>
                                  <span className="font-semibold text-slate-800 block">
                                    {payloadSst.fecha_inicio_viaje} → {payloadSst.fecha_fin_viaje}
                                  </span>
                                </div>
                                <div className="bg-white p-2.5 rounded-lg border border-emerald-100 col-span-2 sm:col-span-1">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Estado Notificado</span>
                                  <span className="font-bold text-emerald-700 block">
                                    {ultimoLogSst?.estadoEnvio || 'ENVIADO'}
                                  </span>
                                </div>
                              </div>
                              <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Objeto del Viaje</span>
                                <p className="text-slate-700 italic leading-relaxed text-[11px]">
                                  "{payloadSst.objeto_comision || 'Comisión oficial de servicios institucionales'}"
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* ========================================================================= */}
                    {/* ETAPA 8: DETALLE DE OBLIGACIÓN FINANCIERA (ESTADO OBLIGADA) */}
                    {/* ========================================================================= */}
                    {solicitudSeleccionada.estado === 'OBLIGADA' && (
                      <div className="mt-4 p-4 bg-purple-50/90 rounded-xl border border-purple-200 shadow-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <span className="p-2 rounded-lg bg-purple-100 text-purple-700 shrink-0 mt-0.5">
                              <BadgeDollarSign className="w-4 h-4 text-purple-700" />
                            </span>
                            <div>
                              <div className="flex items-center gap-1.5 text-xs font-bold text-purple-950">
                                <span>Etapa 8 · Comisión con Obligación Registrada en SIIF Nación</span>
                              </div>
                              <p className="text-[11px] text-purple-800 mt-0.5">
                                Obligación presupuestal perfeccionada. Pendiente de desembolso por parte de Tesorería.
                              </p>
                              <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                                <div className="bg-white p-2 rounded-lg border border-purple-100">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Nº Obligación</span>
                                  <span className="font-mono font-bold text-purple-900">
                                    {(solicitudSeleccionada as any).numeroObligacion || 'Registrada'}
                                  </span>
                                </div>
                                <div className="bg-white p-2 rounded-lg border border-purple-100">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Fecha Obligación</span>
                                  <span className="font-medium text-slate-700">
                                    {(solicitudSeleccionada as any).fechaObligacion
                                      ? new Date((solicitudSeleccionada as any).fechaObligacion).toLocaleDateString('es-CO')
                                      : 'N/A'}
                                  </span>
                                </div>
                                <div className="bg-white p-2 rounded-lg border border-purple-100 col-span-2 sm:col-span-1">
                                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Valor Obligado</span>
                                  <span className="font-mono font-bold text-emerald-700">
                                    {(solicitudSeleccionada as any).valorObligacion != null
                                      ? `$ ${Number((solicitudSeleccionada as any).valorObligacion).toLocaleString('es-CO')}`
                                      : 'Conforme a liquidación'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {(esTesoreria || authService.canProcesarPago()) && (
                          <div className="mt-3 pt-3 border-t border-purple-200 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setSolicitudParaPagar(solicitudSeleccionada)}
                              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                            >
                              <BadgeDollarSign className="w-3.5 h-3.5" />
                              <span>Aprobar y Desembolsar Comisión</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ========================================================================= */}
                    {/* ETAPA 8: DETALLE DE DESEMBOLSO / PAGO REALIZADO (ESTADO PAGADA) */}
                    {/* ========================================================================= */}
                    {ESTADOS_PAGADA.includes(solicitudSeleccionada.estado) && (
                      <div className="mt-4 p-4 bg-emerald-50/90 rounded-xl border border-emerald-300 shadow-xs">
                        <div className="flex items-start gap-2.5">
                          <span className="p-2 rounded-lg bg-emerald-100 text-emerald-800 shrink-0 mt-0.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          </span>
                          <div className="flex-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                              <span>Etapa 8 · Comisión Pagada / Desembolso Perfeccionado</span>
                            </div>
                            <p className="text-[11px] text-emerald-800 mt-0.5">
                              Pago ejecutado exitosamente a través de SIIF Nación y conciliado con Tesorería.
                            </p>
                            <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                              <div className="bg-white p-2 rounded-lg border border-emerald-100">
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Orden de Pago</span>
                                <span className="font-mono font-bold text-emerald-900">
                                  {(solicitudSeleccionada as any).numeroOrdenPago || 'N/A'}
                                </span>
                              </div>
                              <div className="bg-white p-2 rounded-lg border border-emerald-100">
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Fecha de Pago</span>
                                <span className="font-medium text-slate-700">
                                  {(solicitudSeleccionada as any).fechaPago
                                    ? new Date((solicitudSeleccionada as any).fechaPago).toLocaleDateString('es-CO')
                                    : 'N/A'}
                                </span>
                              </div>
                              <div className="bg-white p-2 rounded-lg border border-emerald-100 col-span-2 sm:col-span-1">
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Valor Desembolsado</span>
                                <span className="font-mono font-bold text-emerald-700">
                                  {(solicitudSeleccionada as any).valorPagado != null
                                    ? `$ ${Number((solicitudSeleccionada as any).valorPagado).toLocaleString('es-CO')}`
                                    : 'N/A'}
                                </span>
                              </div>
                            </div>

                            {(solicitudSeleccionada as any).observacionesPago && (
                              <div className="mt-2 bg-white p-2 rounded-lg border border-emerald-100 text-xs">
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">Observaciones del Pago</span>
                                <span className="text-slate-700">{(solicitudSeleccionada as any).observacionesPago}</span>
                              </div>
                            )}

                            {(solicitudSeleccionada as any).soportePagoPath && (
                              <div className="mt-2.5 flex items-center justify-between bg-white p-2.5 rounded-lg border border-emerald-200">
                                <span className="text-xs font-semibold text-emerald-900">Soporte oficial de egreso / SIIF</span>
                                <a
                                  href={`/api/v1/travel-expenses/${solicitudSeleccionada.id}/payment/support`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-medium inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Descargar Soporte</span>
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ========================================================================= */}
                    {/* TRAZABILIDAD DEL EXPEDIENTE Y DESCARGA (RF-SIS-001) */}
                    <TrazabilidadExpediente
                      solicitudId={solicitudSeleccionada.id}
                      codigo={solicitudSeleccionada.codigo}
                    />

                    {/* GESTIÓN DE FIRMAS INSTITUCIONALES — APROBACIÓN POR COMPONENTE (FORMATO 023) */}
                    {/* ========================================================================= */}
                    <div className="mt-4 pt-4 border-t border-slate-200">
                      <AprobacionPorComponente
                        solicitud={solicitudSeleccionada}
                        solicitudCompleta={solicitudCompletaDetalle}
                        estadoFirmas={estadoFirmasDetalle}
                        cargandoFirmas={cargandoFirmasDetalle}
                      />

                      {/* Botón de firma directa para Jefes/Gerentes (excluyendo Enlace) */}
                      {solicitudSeleccionada.estado === 'PENDIENTE_FIRMAS' && puedeFirmarAprobacion && !esEnlace && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => setSolicitudParaFirmas(solicitudSeleccionada)}
                            className="w-full py-2.5 px-4 bg-[#003DA5] hover:bg-[#002b75] text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                          >
                            <FileSignature className="w-4 h-4" />
                            <span>Revisar y Gestionar Firmas de Aprobación (Formato 023)</span>
                          </button>
                        </div>
                      )}

                      {/* Botón de subsanar solicitud devuelta para el Enlace */}
                      {solicitudSeleccionada.estado === 'DEVUELTA' && (puedeCrearSolicitud || esEnlace) && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={async () => {
                              const completa = await viaticosService.obtenerSolicitudCompleta(solicitudSeleccionada.id);
                              setSolicitudSeleccionada(null);
                              setSolicitudAResumir(completa);
                            }}
                            className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                          >
                            <FileEdit className="w-4 h-4" />
                            <span>Subsanar y Editar Solicitud Devuelta</span>
                          </button>
                        </div>
                      )}
                    </div>
                </div>
                <div className="px-6 py-3.5 border-t border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/60 rounded-b-2xl">
                  <div className="text-[11px] text-slate-500 font-medium">
                    Expediente: <span className="font-mono font-bold text-slate-700">{solicitudSeleccionada.codigo}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => solicitudSeleccionada && handleExportarPDF(solicitudSeleccionada)}
                      disabled={exportando}
                      className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {exportando ? 'Exportando...' : 'Exportar PDF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSolicitudSeleccionada(null);
                        setSolicitudCompletaDetalle(null);
                      }}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <ControlViaticosModal
        abierta={modalControlViaticosAbierta}
        solicitud={solicitudControlViaticos}
        cargando={cargandoControlViaticos}
        onCerrar={() => {
          setModalControlViaticosAbierta(false);
          setSolicitudControlViaticos(null);
        }}
        onRefrescar={() => {
          setModalControlViaticosAbierta(false);
          setSolicitudControlViaticos(null);
          setMensajeExito('Segunda revisión completada y actualizada exitosamente.');
          cargarDatos();
        }}
      />

      <CancelarComisionModal
        solicitud={solicitudParaCancelar}
        isOpen={Boolean(solicitudParaCancelar)}
        onClose={() => setSolicitudParaCancelar(null)}
        onSuccess={() => {
          setMensajeExito('Comisión cancelada exitosamente con trazabilidad registrada.');
          setSolicitudParaCancelar(null);
          if (solicitudSeleccionada) {
            setSolicitudSeleccionada(null);
          }
          cargarDatos();
        }}
      />

      <RevocatoriaModal
        solicitud={solicitudParaRevocatoria}
        abierto={modalRevocatoriaAbierto}
        onCerrar={() => {
          setModalRevocatoriaAbierto(false);
          setSolicitudParaRevocatoria(null);
        }}
        onExito={(actualizada) => {
          setMensajeExito(
            `Proceso de revocatoria actualizado exitosamente para ${actualizada?.consecutivoUnico || actualizada?.codigo || 'la comisión'}.`,
          );
          setModalRevocatoriaAbierto(false);
          setSolicitudParaRevocatoria(null);
          cargarDatos();
        }}
      />

      <ProcesarPagoModal
        solicitud={solicitudParaPagar}
        abierta={Boolean(solicitudParaPagar)}
        isOpen={Boolean(solicitudParaPagar)}
        onCerrar={() => setSolicitudParaPagar(null)}
        onClose={() => setSolicitudParaPagar(null)}
        onExito={() => {
          setMensajeExito('Pago y desembolso procesado exitosamente en SIIF Nación.');
          setSolicitudParaPagar(null);
          if (solicitudSeleccionada) {
            setSolicitudSeleccionada(null);
          }
          cargarDatos();
        }}
        onSuccess={() => {
          setMensajeExito('Pago y desembolso procesado exitosamente en SIIF Nación.');
          setSolicitudParaPagar(null);
          if (solicitudSeleccionada) {
            setSolicitudSeleccionada(null);
          }
          cargarDatos();
        }}
      />

      {/* Modal de Firmas de Aprobación del Formato 023 (Previo a Radicación) */}
      {solicitudParaFirmas && (
        <ModalFirmasAprobacion
          solicitudId={solicitudParaFirmas.id}
          consecutivoUnico={solicitudParaFirmas.consecutivoUnico || solicitudParaFirmas.codigo}
          abierta={Boolean(solicitudParaFirmas)}
          onCerrar={() => setSolicitudParaFirmas(null)}
          onFirmasCompletadas={(radicada) => {
            setSolicitudParaFirmas(null);
            setMensajeExito(
              `Solicitud ${radicada.consecutivoUnico || 'actualizada'} radicada con éxito tras completar el flujo de firmas.`,
            );
            if (solicitudSeleccionada) {
              setSolicitudSeleccionada(null);
            }
            cargarDatos();
          }}
          onSolicitudDevuelta={() => {
            setSolicitudParaFirmas(null);
            if (solicitudSeleccionada) {
              setSolicitudSeleccionada(null);
            }
            cargarDatos();
          }}
        />
      )}

      {/* Visor de documentos flotante y superponible para comparación */}
      <VisorDocumentosFlotante
        documentos={documentosVisor}
        onCerrar={cerrarDocumentoVisor}
      />
    </ModuleLayout>
  );
}

