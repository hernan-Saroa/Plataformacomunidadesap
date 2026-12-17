import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Inbox,
  RotateCcw,
  Search,
  UserCheck,
  Zap,
  XCircle,
  Receipt,
  Landmark,
  BadgeDollarSign,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import viaticosService from '../services/api/viaticosService';
import { authService } from '../services/api/authService';
import {
  Comisionado,
  Dependencia,
  PrioridadSolicitud,
  SolicitudComisionResponse,
  SolicitudListaResponse,
} from '../types/viaticos';
import { formatearNombreComisionado, formatearMoneda } from '../utils/viaticosUtils';
import VerificacionSIIFModal from './VerificacionSIIFModal';
import CancelarComisionModal from './CancelarComisionModal';
import CrearObligacionModal from './CrearObligacionModal';
import ProcesarPagoModal from './ProcesarPagoModal';
import ReintegrosInbox from './ReintegrosInbox';

const PRIORIDAD_CONFIG: Record<PrioridadSolicitud, { bg: string; text: string; label: string }> = {
  ALTA: { bg: 'bg-red-100', text: 'text-red-700', label: 'Alta' },
  MEDIA: { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Media' },
  BAJA: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Baja' },
};

const ESTADO_CONFIG: Record<string, { bg: string; text: string; label: string }> = {
  SOLICITADO: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'Solicitado' },
  APROBADO_JEFE: { bg: 'bg-purple-100', text: 'text-purple-700', label: 'Aprobado Jefe' },
  APROBADO_TALENTO_HUMANO: { bg: 'bg-indigo-100', text: 'text-indigo-700', label: 'Aprobado TH' },
  RESOLUCION_EMITIDA: { bg: 'bg-cyan-100', text: 'text-cyan-700', label: 'Resolución Emitida' },
  TIQUETES_COMPRADOS: { bg: 'bg-pink-100', text: 'text-pink-700', label: 'Tiquetes Comprados' },
  EN_COMISION: { bg: 'bg-green-100', text: 'text-green-700', label: 'En Comisión' },
  PENDIENTE_LEGALIZACION: { bg: 'bg-orange-100', text: 'text-orange-700', label: 'Pendiente Legalización' },
  LEGALIZADO: { bg: 'bg-gray-100', text: 'text-gray-700', label: 'Legalizado' },
  RECHAZADO: { bg: 'bg-red-100', text: 'text-red-700', label: 'Rechazado' },
  RADICADA: { bg: 'bg-slate-100', text: 'text-slate-700', label: 'Radicada' },
  EXTEMPORANEA: { bg: 'bg-yellow-100', text: 'text-yellow-700', label: 'Extemporánea' },
  DEVUELTA: { bg: 'bg-rose-100', text: 'text-rose-700', label: 'Devuelta' },
  SOLICITADA_SIIF: { bg: 'bg-fuchsia-100', text: 'text-fuchsia-700', label: 'Solicitada SIIF' },
  VERIFICADA: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Verificada' },
  CANCELADA: { bg: 'bg-rose-100', text: 'text-rose-700', label: 'Cancelada' },
  AUTORIZADA: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Autorizada' },
  EN_PRESUPUESTO: { bg: 'bg-teal-100', text: 'text-teal-700', label: 'En Presupuesto' },
  COMPROMETIDA: { bg: 'bg-indigo-100', text: 'text-indigo-700', label: 'Comprometida' },
  OBLIGADA: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Obligada' },
  PAGADA: { bg: 'bg-green-100', text: 'text-green-800', label: 'Pagada' },
};

const ESTADOS_EXCLUIDOS_ANALISTA = new Set([
  'RESOLUCION_EMITIDA',
  'TIQUETES_COMPRADOS',
  'EN_COMISION',
  'PENDIENTE_LEGALIZACION',
  'LEGALIZADO',
  'CANCELADA',
]);

export type TabAnalista = 'TODAS' | 'PENDIENTES' | 'VERIFICADAS' | 'AUTORIZADAS' | 'COMPROMETIDAS' | 'EXTEMPORANEAS' | 'DEVOLUCIONES' | 'REINTEGROS';

export default function AnalystInbox() {
  const [solicitudes, setSolicitudes] = useState<SolicitudListaResponse[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [dependencias, setDependencias] = useState<Dependencia[]>([]);
  const [tabActual, setTabActual] = useState<TabAnalista>('TODAS');
  const puedeVerReintegros =
    authService.hasPermission('travel_expenses:read_reintegros') ||
    authService.hasPermission('travel_expenses:register_reintegro');
  const [modalAbierta, setModalAbierta] = useState(false);
  const [solicitudModal, setSolicitudModal] = useState<SolicitudComisionResponse | null>(null);
  const [cargandoModal, setCargandoModal] = useState(false);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [solicitudCancelar, setSolicitudCancelar] = useState<SolicitudListaResponse | null>(null);
  const [solicitudObligacion, setSolicitudObligacion] = useState<SolicitudListaResponse | null>(null);
  const [solicitudPago, setSolicitudPago] = useState<SolicitudListaResponse | null>(null);

  const cargarSolicitudes = async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await viaticosService.obtenerSolicitudesAsignadasAnalista();
      // Excluir estados que ya superaron la fase del analista
      const dataValida = (data || []).filter((s) => {
        const est = (s.estadoSolicitud || '').toUpperCase();
        return !ESTADOS_EXCLUIDOS_ANALISTA.has(est);
      });
      setSolicitudes(dataValida);
    } catch (err) {
      setError('Error al cargar las solicitudes asignadas.');
      console.error(err);
    } finally {
      setCargando(false);
    }
  };

  const cargarDependencias = async () => {
    try {
      const data = await viaticosService.obtenerDependencias();
      setDependencias(data);
    } catch {
      setDependencias([]);
    }
  };

  const puedeCancelarComision = useMemo(() => authService.canCancelarComision(), []);
  const puedeEnviarPresupuesto = useMemo(() => authService.canEnviarPresupuesto(), []);
  const puedeCrearObligacion = useMemo(() => authService.canCrearObligacion(), []);
  const puedeProcesarPago = useMemo(() => authService.canProcesarPago(), []);

  useEffect(() => {
    void cargarSolicitudes();
    void cargarDependencias();
  }, []);

  const dependenciaLookup = useMemo(() => {
    const map = new Map<string, string>();
    dependencias.forEach((d) => {
      const key = String(d.idDependencia ?? '');
      if (key) map.set(key, d.nomDependencia);
    });
    return map;
  }, [dependencias]);

  // Clasificación por categorías / tabs sin mezclar verificadas con pendientes
  const { devueltas, pendientes, verificadas, autorizadas, comprometidas, extemporaneas } = useMemo(() => {
    const devList: SolicitudListaResponse[] = [];
    const pendList: SolicitudListaResponse[] = [];
    const verifList: SolicitudListaResponse[] = [];
    const autList: SolicitudListaResponse[] = [];
    const compList: SolicitudListaResponse[] = [];
    const extList: SolicitudListaResponse[] = [];

    solicitudes.forEach((s) => {
      const est = (s.estadoSolicitud || '').toUpperCase();
      if (ESTADOS_EXCLUIDOS_ANALISTA.has(est)) return;

      const esExtemporanea = Boolean(s.extemporanea || s.estadoSolicitud === 'EXTEMPORANEA');
      if (esExtemporanea) {
        extList.push(s);
      }

      // Solo está en bandeja de devolución si su estado actual es DEVUELTA o EN_VERIFICACION con observaciones por subsanar
      const esDevuelta =
        s.estadoSolicitud === 'DEVUELTA' ||
        (s.estadoSolicitud === 'EN_VERIFICACION' &&
          Boolean(
            (s.motivoDevolucion && s.motivoDevolucion.trim().length > 0) ||
            ((s as any).observacionesSegundaRevision &&
              String((s as any).observacionesSegundaRevision).trim().length > 0),
          ));

      if (esDevuelta) {
        devList.push(s);
      } else if (s.estadoSolicitud === 'COMPROMETIDA' || s.estadoSolicitud === 'OBLIGADA' || s.estadoSolicitud === 'PAGADA') {
        // Etapa 8: Comisiones con RP expedido pendientes de obligación, obligadas o ya pagadas
        compList.push(s);
      } else if (s.estadoSolicitud === 'VERIFICADA' || s.estadoSolicitud === 'SOLICITADA_SIIF') {
        // Ya completaron la revisión del analista
        verifList.push(s);
      } else if (s.estadoSolicitud === 'AUTORIZADA') {
        // Autorizadas pendientes de enviar a Presupuesto
        autList.push(s);
      } else if (['SOLICITADO', 'EXTEMPORANEA', 'EN_VERIFICACION'].includes(s.estadoSolicitud)) {
        // Realmente pendientes de verificar por el analista
        pendList.push(s);
      }
    });

    return {
      devueltas: devList,
      pendientes: pendList,
      verificadas: verifList,
      autorizadas: autList,
      comprometidas: compList,
      extemporaneas: extList,
    };
  }, [solicitudes]);

  const solicitudesPorTab = useMemo(() => {
    const base = solicitudes.filter(
      (s) => !ESTADOS_EXCLUIDOS_ANALISTA.has((s.estadoSolicitud || '').toUpperCase()),
    );
    if (tabActual === 'DEVOLUCIONES') return devueltas;
    if (tabActual === 'EXTEMPORANEAS') return extemporaneas;
    if (tabActual === 'COMPROMETIDAS') return comprometidas;
    if (tabActual === 'VERIFICADAS') return verificadas;
    if (tabActual === 'AUTORIZADAS') return autorizadas;
    if (tabActual === 'PENDIENTES') return pendientes;
    return base;
  }, [tabActual, solicitudes, devueltas, pendientes, verificadas, autorizadas, comprometidas, extemporaneas]);

  const obtenerCiudadOrigen = (s: SolicitudListaResponse): string =>
    s.ciudadOrigen || (s as any).origenCiudad || s.sedeOrigen || 'Bogotá D.C.';

  const solicitudesFiltradas = useMemo(() => {
    const termino = busqueda.toLowerCase().trim();
    if (!termino) return solicitudesPorTab;
    return solicitudesPorTab.filter((s) => {
      const esExt = Boolean(s.extemporanea || s.estadoSolicitud === 'EXTEMPORANEA');
      const coincideExtemporanea =
        esExt && ('extemporanea'.includes(termino) || 'extemporánea'.includes(termino));

      const nombreDep = s.dependencia || s.nombreDependencia || '';
      const cOrigen = obtenerCiudadOrigen(s);

      return (
        coincideExtemporanea ||
        s.consecutivoUnico.toLowerCase().includes(termino) ||
        (s.comisionado?.primerNombre?.toLowerCase().includes(termino) ?? false) ||
        (s.comisionado?.primerApellido?.toLowerCase().includes(termino) ?? false) ||
        cOrigen.toLowerCase().includes(termino) ||
        (s.destinoCiudad && s.destinoCiudad.toLowerCase().includes(termino)) ||
        (s.destinoDepartamento && s.destinoDepartamento.toLowerCase().includes(termino)) ||
        s.estadoSolicitud.toLowerCase().includes(termino) ||
        nombreDep.toLowerCase().includes(termino) ||
        (s.motivoDevolucion?.toLowerCase().includes(termino) ?? false) ||
        ((s as any).observacionesSegundaRevision?.toLowerCase().includes(termino) ?? false) ||
        (s.comisionado?.numeroDocumento?.toLowerCase().includes(termino) ?? false)
      );
    });
  }, [solicitudesPorTab, busqueda]);

  const nombreComisionado = (s: SolicitudListaResponse): string =>
    s.comisionado ? formatearNombreComisionado(s.comisionado as Comisionado) : 'N/A';

  const dependenciaOrigen = (s: SolicitudListaResponse): string => {
    const res = viaticosService.resolverNombreDependencia?.(s);
    if (res && res !== 'Sede Central') return res;
    const idDep = (s as any)?.idDependencia ?? (s.comisionado as Comisionado | null | undefined)?.idDependencia;
    if (idDep != null) {
      const nombre = dependenciaLookup.get(String(idDep));
      if (nombre) return nombre;
    }
    return res || 'Sede Central';
  };

  const prioridadConfig = (s: SolicitudListaResponse) =>
    PRIORIDAD_CONFIG[(s.prioridad || '').toUpperCase()] || PRIORIDAD_CONFIG.MEDIA;

  const estadoConfig = (s: SolicitudListaResponse) => {
    const key = (s.estadoSolicitud || 'RADICADA').toUpperCase();
    return ESTADO_CONFIG[key] || { bg: 'bg-gray-100', text: 'text-gray-700', label: s.estadoSolicitud };
  };

  const esContratistaFacturador = (s: SolicitudListaResponse) => {
    const tipo = (s.comisionado?.tipoComisionado || '').toUpperCase();
    const facturador = Boolean(s.comisionado?.esFacturadorElectronico || s.consultaRutFacturador);
    return tipo === 'CONTRATISTA' && facturador;
  };

  const esDevolucionSubdireccion = (s: SolicitudListaResponse): boolean => {
    if (s.origenDevolucion === 'SUBDIRECCION') return true;
    if (s.tipoDevolucion && /subdirecci[oó]n/i.test(s.tipoDevolucion)) return true;
    if (s.estadoSolicitud === 'DEVUELTA') return false;
    const obsAut = s.observacionesAutorizacion;
    if (!obsAut) return false;
    const tsAut = s.fechaAutorizacion ? new Date(s.fechaAutorizacion).getTime() : 0;
    const tsRev = s.fechaSegundaRevision ? new Date(s.fechaSegundaRevision).getTime() : 0;
    return !tsRev || tsAut >= tsRev;
  };

  const obtenerTipoDevolucion = (s: SolicitudListaResponse): string => {
    if (s.tipoDevolucion) return s.tipoDevolucion;
    if (s.estadoSolicitud === 'DEVUELTA') return 'Devuelta a Enlace';
    if (esDevolucionSubdireccion(s)) return 'Devuelta por Subdirección de Gestión Corporativa';
    if (s.origenDevolucion === 'DIRECCION_NACIONAL') return 'Devuelta por Dirección Nacional';
    return 'Devuelta por Control Viáticos';
  };

  const obtenerResponsableDevolucion = (s: SolicitudListaResponse): string => {
    if (s.responsableDevolucionNombre) return s.responsableDevolucionNombre;
    if (s.estadoSolicitud === 'DEVUELTA') return 'Analista de Viáticos';
    if (esDevolucionSubdireccion(s)) return 'Subdirección de Gestión Corporativa';
    if (s.origenDevolucion === 'DIRECCION_NACIONAL') return 'Dirección Nacional';
    if (s.revisorControlNombre) return s.revisorControlNombre;
    if (s.revisorControl?.username) return s.revisorControl.username;
    if (s.estadoSolicitud === 'EN_VERIFICACION') return 'Revisor de Control Viáticos';
    return 'Equipo de Viáticos';
  };

  const obtenerMotivoDevolucion = (s: SolicitudListaResponse): string => {
    return (
      s.motivoDevolucion ||
      s.observacionesAutorizacion ||
      (s as any).observacionesSegundaRevision ||
      'Devolución registrada para subsanación de observaciones.'
    );
  };

  const handleIniciarAuditoria = async (solicitud: SolicitudListaResponse) => {
    setCargandoModal(true);
    setSolicitudModal(null);
    try {
      const full = await viaticosService.obtenerSolicitudCompleta(solicitud.id);
      setSolicitudModal(full);
    } catch (err) {
      console.error('Error cargando solicitud completa para auditoría:', err);
      setSolicitudModal(null);
    } finally {
      setCargandoModal(false);
    }
    setModalAbierta(true);
  };

  const handleCerrarModal = () => {
    setModalAbierta(false);
    setSolicitudModal(null);
  };

  const handleRefrescar = () => {
    void cargarSolicitudes();
    if (modalAbierta && solicitudModal?.id) {
      void viaticosService
        .obtenerSolicitudCompleta(solicitudModal.id)
        .then((full) => {
          if (full) setSolicitudModal(full);
        })
        .catch(() => {});
    }
    setMensajeExito('Expediente actualizado y sincronizado correctamente.');
    setTimeout(() => setMensajeExito(null), 4000);
  };

  const [enviandoPresupuestoId, setEnviandoPresupuestoId] = useState<string | null>(null);

  const handleEnviarPresupuesto = async (s: SolicitudListaResponse) => {
    const confirmar = window.confirm(
      `¿Desea enviar el paquete de la comisión ${s.consecutivoUnico} al Grupo de Presupuesto para expedición de Registro Presupuestal (RP) en SIIF Nación?`,
    );
    if (!confirmar) return;

    setEnviandoPresupuestoId(s.id);
    try {
      await viaticosService.enviarPaquetePresupuesto(s.id);
      setMensajeExito(
        `Comisión ${s.consecutivoUnico} enviada exitosamente a la bandeja del Grupo de Presupuesto (Etapa 7).`,
      );
      setTimeout(() => setMensajeExito(null), 5000);
      await cargarSolicitudes();
    } catch (err: any) {
      console.error('Error enviando a presupuesto:', err);
      const msg =
        err?.response?.data?.message || err?.message || 'Error al enviar a Presupuesto.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setEnviandoPresupuestoId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#003DA5]" />
            Bandeja del Analista — Etapa 5
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestión de comisiones asignadas, verificación de soportes, devoluciones y exportación a SIIF Nación.
          </p>
        </div>
        <button
          type="button"
          onClick={cargarSolicitudes}
          className="text-xs text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Actualizar
        </button>
      </div>

      {/* Notificación de éxito */}
      {mensajeExito && (
        <div className="mt-4 flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-xs font-semibold animate-in fade-in">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {mensajeExito}
          </span>
          <button
            type="button"
            onClick={() => setMensajeExito(null)}
            className="text-emerald-600 hover:text-emerald-800 text-xs font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Pestañas / Tabs */}
      <div className="flex border-b border-slate-200 mt-4 gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTabActual('TODAS')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'TODAS'
              ? 'border-[#003DA5] text-[#003DA5]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Inbox className="w-3.5 h-3.5" />
          <span>Todas las Asignadas</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              tabActual === 'TODAS' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {solicitudes.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTabActual('PENDIENTES')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'PENDIENTES'
              ? 'border-[#003DA5] text-[#003DA5]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Pendientes de Verificación</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              tabActual === 'PENDIENTES' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {pendientes.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTabActual('VERIFICADAS')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'VERIFICADAS'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Verificadas</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              tabActual === 'VERIFICADAS'
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {verificadas.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTabActual('AUTORIZADAS')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'AUTORIZADAS'
              ? 'border-teal-600 text-teal-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Receipt className="w-3.5 h-3.5 text-teal-600" />
          <span>Autorizadas / A Presupuesto</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              tabActual === 'AUTORIZADAS'
                ? 'bg-teal-100 text-teal-800 border border-teal-200'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {autorizadas.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTabActual('COMPROMETIDAS')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'COMPROMETIDAS'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Landmark className="w-3.5 h-3.5 text-indigo-600" />
          <span>Comprometidas (Obligación SIIF)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              tabActual === 'COMPROMETIDAS'
                ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {comprometidas.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTabActual('EXTEMPORANEAS')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'EXTEMPORANEAS'
              ? 'border-amber-500 text-amber-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          <span>Extemporáneas</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              tabActual === 'EXTEMPORANEAS'
                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {extemporaneas.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTabActual('DEVOLUCIONES')}
          className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            tabActual === 'DEVOLUCIONES'
              ? 'border-rose-600 text-rose-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
          <span>Bandeja de Devoluciones</span>
          {devueltas.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs">
              {devueltas.length}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold">
              0
            </span>
          )}
        </button>

        {puedeVerReintegros && (
          <button
            type="button"
            onClick={() => setTabActual('REINTEGROS')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              tabActual === 'REINTEGROS'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
            <span>Reintegros</span>
          </button>
        )}
      </div>

      {/* Buscador */}
      <div className={`mt-4 relative ${tabActual === 'REINTEGROS' ? 'hidden' : ''}`}>
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          placeholder="Buscar por consecutivo, comisionado, documento, motivo u observaciones..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
        />
      </div>

      {/* Contenido de la bandeja */}
      {tabActual === 'REINTEGROS' ? (
        <div className="mt-4">
          <ReintegrosInbox />
        </div>
      ) : cargando ? (
        <div className="py-8 text-center text-xs text-slate-400">Cargando solicitudes asignadas...</div>
      ) : error ? (
        <div className="py-8 text-center text-xs text-red-500">{error}</div>
      ) : solicitudesFiltradas.length === 0 ? (
        <div className="py-10 text-center">
          <div className="w-10 h-10 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-2">
            {tabActual === 'DEVOLUCIONES' ? (
              <RotateCcw className="w-5 h-5 text-rose-600" />
            ) : tabActual === 'EXTEMPORANEAS' ? (
              <Clock className="w-5 h-5 text-amber-500" />
            ) : tabActual === 'VERIFICADAS' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            ) : (
              <Inbox className="w-5 h-5" />
            )}
          </div>
          <p className="text-xs text-slate-500 font-medium">
            {tabActual === 'DEVOLUCIONES'
              ? 'No hay comisiones devueltas ni observaciones pendientes de subsanar.'
              : tabActual === 'EXTEMPORANEAS'
              ? 'No tienes comisiones extemporáneas asignadas en este momento.'
              : tabActual === 'VERIFICADAS'
              ? 'Aún no tienes solicitudes verificadas en tu bandeja.'
              : tabActual === 'PENDIENTES'
              ? 'No hay solicitudes pendientes de verificación inicial.'
              : 'No tienes solicitudes asignadas en este momento.'}
          </p>
        </div>
      ) : tabActual === 'DEVOLUCIONES' ? (
        /* =================== Vista Especializada: Bandeja de Devoluciones =================== */
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-rose-50/50">
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Consecutivo</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Comisionado</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Dependencia</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Origen</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Destino</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Tipo Devolución</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Responsable</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Motivo / Observación</th>
                <th className="text-left py-2.5 px-3 font-bold text-slate-600">Fecha</th>
                <th className="text-center py-2.5 px-3 font-bold text-slate-600">Acción</th>
              </tr>
            </thead>
            <tbody>
              {solicitudesFiltradas.map((s) => {
                const nombre = nombreComisionado(s);
                const dep = dependenciaOrigen(s);
                const responsable = obtenerResponsableDevolucion(s);
                const motivo = obtenerMotivoDevolucion(s);
                const esFacturador = esContratistaFacturador(s);
                const tipoPaso = obtenerTipoDevolucion(s);
                const esSubdir = esDevolucionSubdireccion(s);
                const fechaDev =
                  s.fechaDevolucion ||
                  (esSubdir ? s.fechaAutorizacion : s.fechaSegundaRevision) ||
                  s.actualizadoEn;

                return (
                  <tr key={s.id} className="border-b border-slate-100 hover:bg-rose-50/30 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>{s.consecutivoUnico}</span>
                        {Boolean(s.extemporanea || s.estadoSolicitud === 'EXTEMPORANEA') && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300"
                            title="Comisión Extemporánea (menos de 14 días hábiles de anticipación)"
                          >
                            <Clock className="w-2.5 h-2.5 text-amber-700" />
                            Extemporánea
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">{nombre}</div>
                      <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                        <span>CC: {s.comisionado?.numeroDocumento || 'N/A'}</span>
                        {esFacturador && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[9px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            <Zap className="w-2.5 h-2.5 text-indigo-600" />
                            Facturador Electrónico
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 max-w-[180px] truncate" title={dep}>
                        {dep}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      <div className="flex items-center gap-1 font-medium text-slate-800">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{obtenerCiudadOrigen(s)}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      <div className="flex items-center gap-1 font-bold text-slate-900">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{s.destinoCiudad || 'N/A'}</span>
                      </div>
                      {s.destinoDepartamento && (
                        <div className="text-[10px] text-slate-400 pl-4.5">
                          {s.destinoDepartamento}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.estadoSolicitud === 'DEVUELTA'
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : 'bg-amber-100 text-amber-900 border border-amber-200'
                        }`}
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        {tipoPaso}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap font-medium">
                      <span className="text-slate-800 font-semibold">{responsable}</span>
                    </td>
                    <td className="py-3 px-3 text-slate-700 max-w-xs">
                      <div
                        className="bg-rose-50/70 border border-rose-200/80 rounded-lg p-2 text-[11px] text-rose-950 font-mono line-clamp-2"
                        title={motivo}
                      >
                        {motivo}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-500 whitespace-nowrap text-[11px]">
                      {fechaDev ? new Date(fechaDev).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        {s.estadoSolicitud === 'DEVUELTA' ? (
                          <button
                            type="button"
                            onClick={() => handleIniciarAuditoria(s)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors text-[11px] font-semibold"
                            title="Comisión devuelta al enlace de dependencia. En espera de subsanación y reenvío por el enlace."
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                            <span>Consultar Devolución</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleIniciarAuditoria(s)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors text-[11px] font-semibold shadow-xs"
                            title={`${tipoPaso} al analista para subsanar observaciones`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Subsanar / Auditar</span>
                          </button>
                        )}
                        {puedeCancelarComision && (
                          <button
                            type="button"
                            onClick={() => setSolicitudCancelar(s)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg transition-colors"
                            title="Cancelar Comisión a solicitud de la dependencia (RF-AUT-003)"
                            aria-label="Cancelar Comisión"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* =================== Vista Estándar: Todas / Pendientes / Extemporáneas =================== */
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="text-left py-2 px-2 font-bold text-slate-500">Consecutivo</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Comisionado</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Dependencia de origen</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Origen</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Destino</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Fechas del viaje</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Prioridad</th>
                <th className="text-left py-2 px-2 font-bold text-slate-500">Estado</th>
                <th className="text-center py-2 px-2 font-bold text-slate-500">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {solicitudesFiltradas.map((s) => {
                const pc = prioridadConfig(s);
                const ec = estadoConfig(s);
                const nombre = nombreComisionado(s);
                const dep = dependenciaOrigen(s);
                const esFacturador = esContratistaFacturador(s);
                const esExt = Boolean(s.extemporanea || s.estadoSolicitud === 'EXTEMPORANEA');
                const esVerificada = s.estadoSolicitud === 'VERIFICADA' || s.estadoSolicitud === 'SOLICITADA_SIIF';
                const tieneDevolucion =
                  !esVerificada &&
                  (s.estadoSolicitud === 'DEVUELTA' ||
                    (s.estadoSolicitud === 'EN_VERIFICACION' &&
                      Boolean(
                        (s.motivoDevolucion && s.motivoDevolucion.trim().length > 0) ||
                        ((s as any).observacionesSegundaRevision &&
                          String((s as any).observacionesSegundaRevision).trim().length > 0),
                      )));

                return (
                  <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                    <td className="py-2 px-2 font-mono font-bold text-slate-800">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{s.consecutivoUnico}</span>
                        {esExt && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300"
                            title="Comisión Extemporánea (menos de 14 días hábiles de anticipación)"
                          >
                            <Clock className="w-2.5 h-2.5 text-amber-700" />
                            Extemporánea
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-slate-700">
                      <div className="font-semibold text-slate-800">{nombre}</div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="text-[10px] text-slate-400">
                          CC: {s.comisionado?.numeroDocumento || 'N/A'}
                        </span>
                        {esFacturador && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[9px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            <Zap className="w-2.5 h-2.5 text-indigo-600" />
                            Facturador Electrónico
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-slate-700">{dep}</td>
                    <td className="py-2 px-2 text-slate-700 whitespace-nowrap">
                      <div className="flex items-center gap-1 font-medium text-slate-800">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{obtenerCiudadOrigen(s)}</span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-slate-700 whitespace-nowrap">
                      <div className="flex items-center gap-1 font-bold text-slate-900">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{s.destinoCiudad || 'N/A'}</span>
                      </div>
                      {s.destinoDepartamento && (
                        <div className="text-[10px] text-slate-400 pl-4.5">
                          {s.destinoDepartamento}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-slate-700">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {new Date(s.fechaInicio).toLocaleDateString()} – {new Date(s.fechaFin).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${pc.bg} ${pc.text}`}>
                        {pc.label}
                      </span>
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex flex-col gap-1 items-start">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${ec.bg} ${ec.text}`}>
                            {ec.label}
                          </span>
                          {esExt && s.estadoSolicitud !== 'EXTEMPORANEA' && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300"
                              title="Conserva la condición de extemporánea para su posterior enrutamiento a Dirección Nacional"
                            >
                              <Clock className="w-2.5 h-2.5 text-amber-600" />
                              Extemporánea
                            </span>
                          )}
                          {s.estadoSolicitud === 'COMPROMETIDA' && (
                            <div className="flex flex-col gap-0.5 mt-0.5">
                              {s.codigoRp && (
                                <span className="text-[10px] font-mono text-slate-600 font-semibold" title={s.codigoRp}>
                                  RP: {s.codigoRp}
                                </span>
                              )}
                              <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                s.modalidadPago === 'RECONOCIMIENTO_POSTERIOR'
                                  ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              }`}>
                                {s.modalidadPago === 'RECONOCIMIENTO_POSTERIOR' ? 'Posterior' : 'Avance'}
                              </span>
                            </div>
                          )}
                          {s.estadoSolicitud === 'OBLIGADA' && s.numeroObligacion && (
                            <span className="text-[10px] font-mono text-emerald-700 font-semibold">
                              Obl: {s.numeroObligacion}
                            </span>
                          )}
                          {s.estadoSolicitud === 'PAGADA' && (
                            <div className="flex flex-col gap-0.5 mt-0.5">
                              {s.numeroOrdenPago && (
                                <span className="text-[10px] font-mono text-green-700 font-semibold">
                                  OP: {s.numeroOrdenPago}
                                </span>
                              )}
                              {s.valorPagado != null && (
                                <span className="text-[10px] font-bold text-slate-700">
                                  {formatearMoneda(Number(s.valorPagado))}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        {tieneDevolucion && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 max-w-[180px] truncate"
                            title={`Devuelta con observación: ${s.motivoDevolucion || (s as any).observacionesSegundaRevision}`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                            <span className="truncate">{s.motivoDevolucion || (s as any).observacionesSegundaRevision}</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {s.estadoSolicitud === 'COMPROMETIDA' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleIniciarAuditoria(s)}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors text-[11px] font-semibold"
                              title="Consultar expediente y soportes de la comisión comprometida"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span className="hidden sm:inline">Consultar</span>
                            </button>
                            {puedeCrearObligacion && (
                              <button
                                type="button"
                                onClick={() => setSolicitudObligacion(s)}
                                style={{ backgroundColor: '#059669', color: '#ffffff' }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all text-[11px] font-semibold shadow-xs hover:opacity-90 cursor-pointer"
                                title="Crear obligación en SIIF Nación según modalidad de pago (Etapa 8 — RF-PAG-001)"
                              >
                                <Landmark className="w-3.5 h-3.5 text-white" />
                                <span className="text-white whitespace-nowrap">Crear Obligación SIIF</span>
                              </button>
                            )}
                          </>
                        ) : s.estadoSolicitud === 'OBLIGADA' ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleIniciarAuditoria(s)}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors text-[11px] font-semibold"
                              title="Consultar expediente y obligación registrada"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span className="hidden sm:inline">Consultar</span>
                            </button>
                            {puedeProcesarPago && (
                              <button
                                type="button"
                                onClick={() => setSolicitudPago(s)}
                                style={{ backgroundColor: '#059669', color: '#ffffff' }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all text-[11px] font-semibold shadow-xs hover:opacity-90 cursor-pointer"
                                title="Procesar desembolso y pago en SIIF Nación (Etapa 8 — RF-PAG-003)"
                              >
                                <BadgeDollarSign className="w-3.5 h-3.5 text-white" />
                                <span className="text-white whitespace-nowrap">Procesar Pago</span>
                              </button>
                            )}
                          </div>
                        ) : s.estadoSolicitud === 'PAGADA' ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800 border border-green-300">
                              <CheckCircle2 className="w-3 h-3 text-green-600" />
                              Pagada · Desembolsada
                            </span>
                            <button
                              type="button"
                              onClick={() => handleIniciarAuditoria(s)}
                              className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded"
                              title="Consultar expediente pagado"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : s.estadoSolicitud === 'AUTORIZADA' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleIniciarAuditoria(s)}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors text-[11px] font-semibold"
                              title="Comisión autorizada. Consultar expediente y soportes."
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="hidden sm:inline">Consultar</span>
                            </button>
                            {puedeEnviarPresupuesto && !s.enviadoPresupuesto && (
                              <button
                                type="button"
                                onClick={() => handleEnviarPresupuesto(s)}
                                disabled={enviandoPresupuestoId === s.id}
                                style={{ backgroundColor: '#0f766e', color: '#ffffff' }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all text-[11px] font-semibold shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                title="Enviar paquete al Grupo de Presupuesto para expedición de RP en SIIF Nación (Etapa 7)"
                              >
                                <Receipt className="w-3.5 h-3.5 text-white" />
                                <span className="hidden sm:inline text-white">
                                  {enviandoPresupuestoId === s.id ? 'Enviando...' : 'A Presupuesto'}
                                </span>
                              </button>
                            )}
                            {s.enviadoPresupuesto && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                                <Clock className="w-2.5 h-2.5" />
                                En Presupuesto
                              </span>
                            )}
                          </>
                        ) : s.estadoSolicitud === 'DEVUELTA' ? (
                          <button
                            type="button"
                            onClick={() => handleIniciarAuditoria(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors text-[11px] font-semibold"
                            title="Comisión devuelta al enlace de dependencia. Bloqueada para validación hasta que el enlace subsane y reenvíe."
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                            <span className="hidden sm:inline">Ver Devolución</span>
                          </button>
                        ) : esVerificada ? (
                          <button
                            type="button"
                            onClick={() => handleIniciarAuditoria(s)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors text-[11px] font-semibold"
                            title="Comisión ya verificada por analista. Clic para consultar expediente y soportes."
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="hidden sm:inline">Verificada · Consultar</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleIniciarAuditoria(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#003DA5] text-white rounded-lg hover:bg-[#002a7d] transition-colors text-[11px] font-semibold shadow-xs"
                            title="Iniciar auditoría de soportes"
                          >
                            <Search className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Auditoría</span>
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {s.estadoSolicitud === 'EN_REVOCATORIA' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            <ShieldAlert className="w-2.5 h-2.5 text-amber-600" />
                            En Revocatoria
                          </span>
                        )}
                        {s.estadoSolicitud === 'REVOCADA' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                            <CheckCircle2 className="w-2.5 h-2.5 text-rose-600" />
                            Revocada
                          </span>
                        )}
                        {puedeCancelarComision && s.estadoSolicitud !== 'CANCELADA' && s.estadoSolicitud !== 'REVOCADA' && s.estadoSolicitud !== 'EN_REVOCATORIA' && (
                          <button
                            type="button"
                            onClick={() => setSolicitudCancelar(s)}
                            className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors"
                            title="Cancelar Comisión a solicitud de la dependencia (RF-AUT-003)"
                            aria-label="Cancelar Comisión"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de Auditoría / Verificación SIIF */}
      <VerificacionSIIFModal
        abierta={modalAbierta}
        solicitud={solicitudModal}
        cargando={cargandoModal}
        onCerrar={handleCerrarModal}
        onRefrescar={handleRefrescar}
      />

      {/* Modal de Creación de Obligación en SIIF Nación (Etapa 8 — RF-PAG-001) */}
      <CrearObligacionModal
        abierta={Boolean(solicitudObligacion)}
        solicitud={solicitudObligacion}
        onCerrar={() => setSolicitudObligacion(null)}
        onExito={(actualizada) => {
          setMensajeExito(
            `Obligación ${actualizada.numeroObligacion || ''} creada exitosamente en SIIF Nación. Comisión lista para desembolso de Tesorería.`,
          );
          setSolicitudObligacion(null);
          cargarSolicitudes();
        }}
      />

      {/* Modal de Procesamiento de Pago y Desembolso (Etapa 8 — RF-PAG-003) */}
      <ProcesarPagoModal
        abierta={Boolean(solicitudPago)}
        solicitud={solicitudPago}
        onCerrar={() => setSolicitudPago(null)}
        onExito={(actualizada) => {
          setMensajeExito(
            `Desembolso procesado exitosamente en Tesorería para comisión ${actualizada.consecutivoUnico || actualizada.id}. Estado resultante: PAGADA.`,
          );
          setSolicitudPago(null);
          cargarSolicitudes();
        }}
      />

      {/* Modal de Cancelación con Trazabilidad (RF-AUT-003) */}
      <CancelarComisionModal
        solicitud={solicitudCancelar}
        isOpen={Boolean(solicitudCancelar)}
        onClose={() => setSolicitudCancelar(null)}
        onSuccess={() => {
          setMensajeExito('Comisión cancelada exitosamente con registro histórico.');
          setSolicitudCancelar(null);
          cargarSolicitudes();
        }}
      />
    </div>
  );
}
