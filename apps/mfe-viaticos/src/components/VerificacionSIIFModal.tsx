import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Info,
  Landmark,
  LoaderCircle,
  Lock,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Square,
  Upload,
  X,
  Zap,
  MapPin,
  FileSignature,
  Key,
} from 'lucide-react';
import VisorDocumentosFlotante, { useVisorDocumentos } from './VisorDocumentosFlotante';
import viaticosService from '../services/api/viaticosService';
import authService from '../services/api/authService';
import FirmaDigitalViaticosModal, { FirmaDigitalData } from './FirmaDigitalViaticosModal';
import { SolicitudComisionResponse } from '../types/viaticos';
import {
  esPdfMime,
  formatearMoneda,
  formatearNombreComisionado,
  obtenerAyudaValidacionDocumento,
  sanitizeParaSIIF,
  sanitizeDocumento,
  sanitizeNombre,
  sanitizeTextoPlano,
} from '../utils/viaticosUtils';
import { TipoDocumentoSoporte } from '../types/parametrizacion';

const DEPENDENCIA_LOOKUP = new Map<number, string>();

async function cargarCatalogoDependencias() {
  if (DEPENDENCIA_LOOKUP.size > 0) return;
  try {
    const data = await viaticosService.obtenerDependencias();
    data.forEach((d) => {
      if (d.idDependencia != null) {
        DEPENDENCIA_LOOKUP.set(Number(d.idDependencia), d.nomDependencia);
      }
    });
  } catch {
    // si no está disponible, se muestra el ID como fallback
  }
}

function fmtFecha(fecha: Date | string | undefined): string {
  if (!fecha) return 'N/A';
  try {
    return new Date(fecha).toLocaleDateString();
  } catch {
    return 'N/A';
  }
}

interface Props {
  abierta: boolean;
  solicitud: SolicitudComisionResponse | null;
  cargando: boolean;
  onCerrar?: () => void;
  onClosing?: () => void;
  onRefrescar: () => void;
}

const TIPO_DOC_INFO: Record<string, { label: string; badge: string }> = {
  CDP: { label: 'Disponibilidad Presupuestal (CDP)', badge: 'bg-blue-100 text-blue-800' },
  RUT: { label: 'Registro Único Tributario (RUT)', badge: 'bg-amber-100 text-amber-900' },
  SEGURIDAD_SOCIAL: { label: 'Seguridad Social Vigente', badge: 'bg-emerald-100 text-emerald-800' },
  FACTURA: { label: 'Factura Electrónica', badge: 'bg-purple-100 text-purple-900' },
  FACTURA_ELECTRONICA: { label: 'Factura Electrónica', badge: 'bg-purple-100 text-purple-900' },
  CERT_BANCARIA: { label: 'Certificación Bancaria', badge: 'bg-teal-100 text-teal-800' },
  CONTRATO_SECOP: { label: 'Contrato SECOP', badge: 'bg-indigo-100 text-indigo-800' },
  PASAPORTE: { label: 'Pasaporte', badge: 'bg-cyan-100 text-cyan-800' },
  CARTA_INVITACION: { label: 'Invitación / Agenda', badge: 'bg-violet-100 text-violet-800' },
  RESOLUCION_ACTO: { label: 'Resolución / Acto', badge: 'bg-slate-100 text-slate-800' },
  EXCEPCION_TIQUETE: { label: 'Soporte Excepción de Tiquete', badge: 'bg-amber-100 text-amber-900' },
};

type SemaforoPresupuestal = 'VERDE' | 'AMARILLO' | 'ROJO';

const SEMAFORO_CONFIG: Record<SemaforoPresupuestal, { bg: string; text: string; label: string }> = {
  VERDE: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Presupuesto OK' },
  AMARILLO: { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Revisar presupuesto' },
  ROJO: { bg: 'bg-red-100', text: 'text-red-700', label: 'Presupuesto crítico' },
};



function calcularSemaforo(montoTotal: number): SemaforoPresupuestal {
  if (montoTotal > 5_000_000) return 'ROJO';
  if (montoTotal > 2_000_000) return 'AMARILLO';
  return 'VERDE';
}

function CheckboxItem({
  checked,
  onChange,
  label,
  sublabel,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  sublabel?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-start gap-3 py-2 ${
        disabled ? 'cursor-default opacity-85' : 'cursor-pointer'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          if (!disabled) onChange(e.target.checked);
        }}
        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#003DA5] focus:ring-[#003DA5] shrink-0 disabled:opacity-60"
      />
      <div className="flex-1">
        <span className="text-xs font-medium text-slate-800">{label}</span>
        {sublabel && <p className="text-[10px] text-slate-500 mt-0.5">{sublabel}</p>}
      </div>
      {checked ? (
        <CheckSquare className={`w-4 h-4 shrink-0 ${disabled ? 'text-emerald-600' : 'text-[#003DA5]'}`} />
      ) : (
        <Square className="w-4 h-4 text-slate-300 shrink-0" />
      )}
    </label>
  );
}

function CopiableField({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: string;
  onCopy: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <label className="text-[10px] font-semibold text-slate-500 uppercase">{label}</label>
        <div className="mt-0.5 text-xs text-slate-800 font-mono break-all bg-slate-50 border border-slate-200 rounded px-2 py-1.5 min-h-[34px] flex items-center">
          {value || '—'}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onCopy(value)}
        className="shrink-0 px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 transition-colors"
        title="Copiar al portapapeles"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function resolverFacturadorInicial(solicitud: SolicitudDetalleResponse | null): boolean {
  if (!solicitud) return false;
  if (solicitud.consultaRutFacturador === true) return true;
  const rawObligacion =
    (solicitud.camposAdicionales as any)?.obligacion_tributaria ??
    (solicitud.camposAdicionales as any)?.esFacturadorElectronico;
  if (rawObligacion !== undefined && rawObligacion !== null && rawObligacion !== '') {
    if (typeof rawObligacion === 'boolean') return rawObligacion;
    if (typeof rawObligacion === 'number') return rawObligacion !== 0;
    const s = String(rawObligacion).trim().toLowerCase();
    if (s === 'false' || s === '0' || s === 'no' || s === 'n') return false;
    if (s === 'true' || s === '1' || s === 'si' || s === 'sí' || s === 's' || s === 'yes') return true;
    return Boolean(rawObligacion);
  }
  return Boolean((solicitud.comisionado as any)?.esFacturadorElectronico ?? false);
}

export default function VerificacionSIIFModal({
  abierta,
  solicitud,
  cargando,
  onCerrar,
  onClosing,
  onRefrescar,
}: Props) {
  const handleCerrar = () => {
    if (onCerrar) onCerrar();
    else if (onClosing) onClosing();
  };

  const [copied, setCopied] = useState<string | null>(null);
  const [checkLiquidacion, setCheckLiquidacion] = useState(false);
  const [checkSeguridadSocial, setCheckSeguridadSocial] = useState(false);
  const [checkItinerario, setCheckItinerario] = useState(false);
  const [checkRutFacturador, setCheckRutFacturador] = useState(() =>
    resolverFacturadorInicial(solicitud),
  );
  const [registrando, setRegistrando] = useState(false);
  const [registroError, setRegistroError] = useState<string | null>(null);
  const [registroExitoso, setRegistroExitoso] = useState(false);
  const [modalFirmaOtpAbierta, setModalFirmaOtpAbierta] = useState(false);
  const [solicitandoOtp, setSolicitandoOtp] = useState(false);
  const [otpData, setOtpData] = useState<{
    verificationId: string;
    emailEnviadoA?: string;
    devCode?: string;
  } | null>(null);
  const [csvDescargado, setCsvDescargado] = useState(false);

  // Devolver a Enlace
  const [mostrandoSolDevolucion, setMostrandoSolDevolucion] = useState(false);
  const [motivoDevolucion, setMotivoDevolucion] = useState('');
  const [devolviendo, setDevolviendo] = useState(false);
  const [errorDevolucion, setErrorDevolucion] = useState<string | null>(null);

  // Carga directa de Factura Electrónica (RF-REV-003)
  const [subiendoFactura, setSubiendoFactura] = useState(false);
  const [errorSubidaFactura, setErrorSubidaFactura] = useState<string | null>(null);
  const [documentosSubidosLocales, setDocumentosSubidosLocales] = useState<DocumentoSoporte[]>([]);

  // Visor modal flotante y superponible para comparar documentos
  const {
    documentosVisor,
    abrirDocumentoVisor,
    cerrarDocumentoVisor,
    cerrarTodosVisores,
  } = useVisorDocumentos();
  const [descargandoFormato023, setDescargandoFormato023] = useState(false);
  const [tiposDocSoporte, setTiposDocSoporte] = useState<TipoDocumentoSoporte[]>([]);

  useEffect(() => {
    if (abierta && typeof viaticosService.obtenerTiposDocumentoSoporte === 'function') {
      viaticosService
        .obtenerTiposDocumentoSoporte()
        .then((data) => setTiposDocSoporte(data || []))
        .catch(() => {});
    }
  }, [abierta]);

  useEffect(() => {
    if (abierta) {
      const yaAuditado =
        solicitud?.estadoSolicitud === 'SOLICITADA_SIIF' ||
        solicitud?.estadoSolicitud === 'VERIFICADA';
      setCheckLiquidacion(yaAuditado);
      setCheckSeguridadSocial(yaAuditado);
      setCheckItinerario(yaAuditado);
      // El flag de facturador electrónico respeta consultaRutFacturador, lo marcado en la solicitud (obligacion_tributaria) y el perfil del comisionado
      setCheckRutFacturador(resolverFacturadorInicial(solicitud));
      setRegistrando(false);
      setRegistroError(null);
      setRegistroExitoso(false);
      setMostrandoSolDevolucion(false);
      setMotivoDevolucion('');
      setDevolviendo(false);
      setErrorDevolucion(null);
      setSubiendoFactura(false);
      setErrorSubidaFactura(null);
      setDocumentosSubidosLocales([]);
      setCopied(null);
      setModalFirmaOtpAbierta(false);
      setSolicitandoOtp(false);
      setOtpData(null);
      setCsvDescargado(false);
      cerrarTodosVisores();
      setDescargandoFormato023(false);
      void cargarCatalogoDependencias();
    }
  }, [abierta, solicitud]);

  if (!abierta) return null;

  const comisionado = solicitud?.comisionado;
  const nombreCompleto = comisionado ? formatearNombreComisionado(comisionado) : '';
  const montoViaticos = Number(solicitud?.montoViaticos || 0);
  const montoGastosViaje = Number(solicitud?.montoGastosViaje || 0);
  const valorNeto = montoViaticos + montoGastosViaje;

  const esContratista = (comisionado?.tipoComisionado || '').toUpperCase() === 'CONTRATISTA';
  const esFacturadorElectronico = esContratista && checkRutFacturador;
  const requiereFactura = esContratista && esFacturadorElectronico;
  const todosDocumentos = (() => {
    const base = solicitud?.documentosSoporte || [];
    if (documentosSubidosLocales.length === 0) return base;
    const idsExistentes = new Set(base.map((d) => d.id));
    const nuevos = documentosSubidosLocales.filter((d) => !d.id || !idsExistentes.has(d.id));
    return [...base, ...nuevos];
  })();
  const tieneFacturaAdjunta = todosDocumentos.some((d) => {
    const tipo = (d.tipoDocumento || '').toUpperCase();
    const nom = (d.nombreArchivoOriginal || '').toLowerCase();
    return tipo === 'FACTURA' || tipo === 'FACTURA_ELECTRONICA' || nom.includes('factura');
  });
  const bloqueoFacturaActivo = requiereFactura && !tieneFacturaAdjunta;

  const resumenPresupuestal = (solicitud as any)?.resumenPresupuestal as
    | {
        totalGastado: number;
        cantidadSolicitudes: number;
        limitePresupuesto: number;
        porcentajeUso: number;
        semaforo: 'VERDE' | 'AMARILLO' | 'ROJO';
      }
    | undefined;

  const semaforo = resumenPresupuestal?.semaforo || calcularSemaforo(valorNeto);

  const ciudadOrigen =
    (solicitud as any)?.ciudadOrigen ||
    (solicitud as any)?.origenCiudad ||
    (solicitud as any)?.sedeOrigen ||
    'Bogotá D.C.';

  const estaEnControlViaticos = solicitud?.estadoSolicitud === 'SOLICITADA_SIIF';
  const estaVerificada = solicitud?.estadoSolicitud === 'VERIFICADA';
  const estadoUpper = (solicitud?.estadoSolicitud || '').toUpperCase();
  const esDevuelta = estadoUpper === 'DEVUELTA';
  const esExtemporanea = Boolean(solicitud?.extemporanea || estadoUpper === 'EXTEMPORANEA');
  const estaComprometida = estadoUpper === 'COMPROMETIDA';
  const estaObligada = estadoUpper === 'OBLIGADA';
  const estaPagada = estadoUpper === 'PAGADA';
  const estaAutorizada = [
    'AUTORIZADA',
    'RESOLUCION_EMITIDA',
    'TIQUETES_COMPRADOS',
    'EN_COMISION',
    'PENDIENTE_LEGALIZACION',
    'LEGALIZADO',
    'COMPROMETIDA',
    'OBLIGADA',
    'PAGADA',
  ].includes(estadoUpper);
  const esSoloLectura =
    estaEnControlViaticos ||
    estaVerificada ||
    estaAutorizada ||
    estaComprometida ||
    estaObligada ||
    estaPagada ||
    esDevuelta;

  const todosCheckMandatory =
    checkLiquidacion && checkSeguridadSocial && checkItinerario;

  const handleSolicitarFacturaDevolucion = () => {
    setMotivoDevolucion(
      'Se devuelve la comisión en cumplimiento del requisito contractual y tributario: El comisionado es contratista facturador electrónico y se requiere adjuntar la Factura Electrónica correspondiente antes de proceder con la creación y exportación en SIIF Nación.',
    );
    setMostrandoSolDevolucion(true);
    setErrorDevolucion(null);
  };

  const handleSubirFacturaDirecta = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !solicitud) return;
    setSubiendoFactura(true);
    setErrorSubidaFactura(null);
    try {
      const docCreado = await viaticosService.subirDocumento(solicitud.id, 'FACTURA', file);
      if (docCreado) {
        setDocumentosSubidosLocales((prev) => [...prev, docCreado]);
      }
      if (esContratista) {
        setCheckRutFacturador(true);
      }
      onRefrescar();
    } catch (err: any) {
      const rawMsg =
        err?.response?.data?.message ||
        err?.info?.message ||
        err?.message ||
        'No fue posible subir la factura electrónica. Verifique el archivo PDF y sus permisos.';
      const mensaje = Array.isArray(rawMsg) ? rawMsg.join(' ') : String(rawMsg);
      setErrorSubidaFactura(mensaje);
    } finally {
      setSubiendoFactura(false);
      e.target.value = '';
    }
  };

  const handleDescargarFormato023 = async () => {
    if (!solicitud) return;
    setDescargandoFormato023(true);
    try {
      const blob = await viaticosService.exportarFormato023(solicitud.id, solicitud.consecutivoUnico);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Formato_023_${solicitud.consecutivoUnico}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      console.error('Error descargando Formato 023:', err);
    } finally {
      setDescargandoFormato023(false);
    }
  };

  const handleCopy = async (valor: string) => {
    if (!valor) return;
    try {
      await navigator.clipboard.writeText(valor);
      setCopied(valor);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      console.error('No se pudo copiar al portapapeles');
    }
  };

  // Resolver usuario actual firmante para estampa institucional
  const currentUser = authService.getCurrentUserSync?.() || (authService as any).getCurrentUser?.();
  const nombreUsuarioActual =
    currentUser && typeof currentUser.then !== 'function'
      ? `${currentUser.primerNombre || ''} ${currentUser.segundoNombre || ''} ${currentUser.primerApellido || ''} ${currentUser.segundoApellido || ''}`.trim() ||
        currentUser.nombre ||
        currentUser.username ||
        'Analista de Viáticos'
      : 'Analista de Viáticos';
  const cargoUsuarioActual =
    currentUser && typeof currentUser.then !== 'function' && (currentUser.cargo || currentUser.job_title)
      ? currentUser.cargo || currentUser.job_title
      : 'Analista de Viáticos / Grupo de Gestión Financiera';

  const generarEstampaDigitalAnalista = (nombre: string, cargo: string): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 140;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#003DA5';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.fillStyle = '#003DA5';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('ESAP — VERIFICACIÓN Y AUDITORÍA 1ER NIVEL', 16, 24);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(nombre.slice(0, 36), 16, 52);

    ctx.fillStyle = '#475569';
    ctx.font = '11px sans-serif';
    ctx.fillText(cargo.slice(0, 42), 16, 72);

    ctx.fillStyle = '#64748b';
    ctx.font = '9px monospace';
    const ahora = new Date().toISOString();
    ctx.fillText(`FECHA/HORA: ${ahora}`, 16, 96);
    ctx.fillText('VALIDACIÓN: HASH CRIPTOGRÁFICO SHA-256', 16, 112);

    return canvas.toDataURL('image/png');
  };

  // Solicitar código OTP para iniciar firma digital del analista
  const handleIniciarFirmaOtp = async () => {
    if (!solicitud || !todosCheckMandatory || esDevuelta) return;
    if (bloqueoFacturaActivo) {
      setRegistroError(
        'Bloqueo: El comisionado es contratista facturador electrónico y no cuenta con la Factura Electrónica cargada en el expediente. Debe adjuntarla o solicitarla antes de proceder a la firma.',
      );
      return;
    }
    setSolicitandoOtp(true);
    setRegistroError(null);
    try {
      const resp = await viaticosService.solicitarOtpFirma(solicitud.id, {
        tipoFirma: 'ANALISTA',
        etapaLabel: 'Verificación de Analista — 1er Nivel (Auditoría SIIF)',
      });
      setOtpData({
        verificationId: resp.verificationId,
        emailEnviadoA: resp.emailEnviadoA || (resp as any).email,
        devCode: resp.devCode,
      });
      setModalFirmaOtpAbierta(true);
    } catch (err: any) {
      console.error('Error solicitando OTP:', err);
      setRegistroError(
        err?.response?.data?.message ||
          err?.message ||
          'No fue posible solicitar el código OTP de verificación.',
      );
    } finally {
      setSolicitandoOtp(false);
    }
  };

  // Confirmar verificación y firma digital tras validación OTP
  const handleFirmaDigitalCompleta = async (firma: FirmaDigitalData) => {
    if (!solicitud) return false;
    setRegistrando(true);
    setRegistroError(null);
    try {
      const firmaImagen = generarEstampaDigitalAnalista(nombreUsuarioActual, cargoUsuarioActual);
      await viaticosService.verificarAuditoria(solicitud.id, {
        seguridadSocialVigente: checkSeguridadSocial,
        consultaRutFacturador: checkRutFacturador,
        otp: firma.codigoOtp,
        verificationId: otpData?.verificationId,
        certificadoId: firma.certificado_id,
        hashSha256: firma.hash,
        firmaImagen,
        nombreAnalista: nombreUsuarioActual,
        cargoAnalista: cargoUsuarioActual,
      });
      setRegistroExitoso(true);
      setModalFirmaOtpAbierta(false);
      onRefrescar();
      setTimeout(() => {
        handleCerrar();
      }, 1500);
      return true;
    } catch (err: any) {
      console.error('Error completando verificación y firma OTP:', err);
      setRegistroError(
        err?.response?.data?.message ||
          err?.message ||
          'Error al registrar la firma digital y verificación.',
      );
      throw err;
    } finally {
      setRegistrando(false);
    }
  };

  // Mantener compatibilidad con método previo si es invocado directamente
  const handleRegistrarVerificacion = async () => {
    await handleIniciarFirmaOtp();
  };

  const handleDescargarCsv = async () => {
    if (!solicitud || esDevuelta) return;
    try {
      const blob = await viaticosService.exportarSIIF(solicitud.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `siif_${solicitud.consecutivoUnico}.csv`;
      document.body.appendChild(a);
      a.click();
      URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setCsvDescargado(true);
      // La descarga no avanza el estado ni cierra el modal; continúa el checklist
    } catch (err: any) {
      console.error('Error descargando CSV SIIF:', err);
      setRegistroError(err?.message || 'Error al descargar el archivo CSV.');
    }
  };

  const handleDevolverEnlace = async () => {
    if (!solicitud || esDevuelta) return;
    if (!motivoDevolucion.trim()) {
      setErrorDevolucion('El motivo de devolución es obligatorio.');
      return;
    }
    setDevolviendo(true);
    setErrorDevolucion(null);
    try {
      await viaticosService.devolverAnalista(solicitud.id, motivoDevolucion.trim());
      onRefrescar();
      handleCerrar();
    } catch (err: any) {
      setErrorDevolucion(err?.message || 'Error al devolver la solicitud al enlace.');
    } finally {
      setDevolviendo(false);
    }
  };

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 w-full">
      <div className="bg-white rounded-2xl shadow-xl max-w-4xl w-full max-h-[70vh] overflow-y-auto mt-16">
        <div className="p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#003DA5]" />
              {esSoloLectura ? 'Expediente y Consulta SIIF' : 'Auditoría de Soportes y Exportación SIIF'}
            </h2>
            <button
              type="button"
              onClick={handleCerrar}
              className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              title="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {cargando || !solicitud ? (
            <div className="py-12 text-center text-xs text-slate-400">
              {cargando ? 'Cargando expediente...' : 'No se pudieron cargar los datos de la solicitud.'}
            </div>
          ) : (
            <>
              {/* ==================== Banner Comisión Extemporánea ==================== */}
              {esExtemporanea && (
                <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl shadow-xs flex items-start gap-3">
                  <div className="p-1.5 bg-amber-100 rounded-xl text-amber-700 shrink-0 mt-0.5">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500 text-white">
                        Comisión Extemporánea
                      </span>
                      <span className="text-[10px] font-bold text-amber-800">
                        (Radicada con menos de 14 días hábiles de anticipación)
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-800 mt-1 font-normal">
                      Esta comisión conserva su identificación como extemporánea en todo el proceso. Una vez completada la verificación del analista y la segunda revisión de control de viáticos, el sistema la enrutará a la Dirección Nacional para autorización excepcional (RF-AUT-002).
                    </p>
                  </div>
                </div>
              )}

              {/* ==================== Banner Alerta de Devolución ==================== */}
              {(solicitud.estadoSolicitud === 'DEVUELTA' ||
                (solicitud.estadoSolicitud === 'EN_VERIFICACION' &&
                  (solicitud.motivoDevolucion ||
                    solicitud.observacionesAutorizacion ||
                    (solicitud as any).observacionesSegundaRevision))) && (() => {
                const esSubdir =
                  solicitud.origenDevolucion === 'SUBDIRECCION' ||
                  Boolean(solicitud.tipoDevolucion && /subdirecci[oó]n/i.test(solicitud.tipoDevolucion)) ||
                  (solicitud.estadoSolicitud !== 'DEVUELTA' &&
                    Boolean(solicitud.observacionesAutorizacion) &&
                    (!solicitud.fechaSegundaRevision ||
                      (Boolean(solicitud.fechaAutorizacion) &&
                        new Date(solicitud.fechaAutorizacion!).getTime() >=
                          new Date(solicitud.fechaSegundaRevision).getTime())));
                const etiquetaTipoDevolucion =
                  solicitud.tipoDevolucion ||
                  (solicitud.estadoSolicitud === 'DEVUELTA'
                    ? 'Devuelta a Enlace'
                    : esSubdir
                    ? 'Devuelta por Subdirección de Gestión Corporativa'
                    : 'Devuelta por Control Viáticos');
                const responsableDevolucion =
                  solicitud.responsableDevolucionNombre ||
                  (solicitud.estadoSolicitud === 'DEVUELTA'
                    ? null
                    : esSubdir
                    ? 'Subdirección de Gestión Corporativa'
                    : solicitud.revisorControlNombre);
                const fechaDevolucionMostrar =
                  solicitud.fechaDevolucion ||
                  (esSubdir ? solicitud.fechaAutorizacion : (solicitud as any).fechaSegundaRevision);
                const motivoDevolucionMostrar =
                  solicitud.motivoDevolucion ||
                  (esSubdir ? solicitud.observacionesAutorizacion : (solicitud as any).observacionesSegundaRevision) ||
                  (solicitud as any).observacionesSegundaRevision ||
                  solicitud.observacionesAutorizacion;

                return (
                <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-rose-100 rounded-xl text-rose-700 shrink-0 mt-0.5">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-600 text-white">
                          {etiquetaTipoDevolucion}
                        </span>
                        {responsableDevolucion && (
                          <span className="text-[10px] font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full">
                            Responsable: {responsableDevolucion}
                          </span>
                        )}
                        {fechaDevolucionMostrar && (
                          <span className="text-[10px] text-rose-600 font-medium">
                            {fmtFecha(fechaDevolucionMostrar)}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-rose-950 mt-1">
                        Hallazgo / Motivo registrado para subsanación:
                      </h4>
                      <p className="text-xs text-rose-900 mt-1 bg-white/80 p-3 rounded-xl border border-rose-200/80 font-mono whitespace-pre-wrap leading-relaxed">
                        {motivoDevolucionMostrar}
                      </p>
                      <p className="text-[10px] text-rose-700 mt-1.5 font-medium">
                        Verifique o ajuste los soportes y liquidación señalados para subsanar este hallazgo antes de exportar nuevamente a SIIF.
                      </p>
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* ==================== Banner Solicitada SIIF / Control Viáticos ==================== */}
              {estaEnControlViaticos && (
                <div className="mb-6 p-4 bg-fuchsia-50 border border-fuchsia-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-fuchsia-100 rounded-xl text-fuchsia-700 shrink-0 mt-0.5">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-fuchsia-600 text-white">
                          En Segunda Revisión · Control Viáticos
                        </span>
                        {solicitud?.fechaExportacionSiif && (
                          <span className="text-[10px] text-fuchsia-700 font-medium">
                            Exportada a SIIF: {fmtFecha(solicitud.fechaExportacionSiif)}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-fuchsia-950 mt-1">
                        Solicitud radicada en SIIF y transferida a Control Viáticos
                      </h4>
                      <p className="text-xs text-fuchsia-900 mt-1 leading-relaxed">
                        Esta comisión ya fue exportada a SIIF Nación y se encuentra en etapa de control cruzado con el revisor de Control Viáticos. Las opciones de modificación y nuevo registro se encuentran bloqueadas en este estado.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== Banner Verificada ==================== */}
              {estaVerificada && (
                <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700 shrink-0 mt-0.5">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white">
                          Comisión Verificada
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-emerald-950 mt-1">
                        Segunda revisión aprobada exitosamente
                      </h4>
                      <p className="text-xs text-emerald-900 mt-1 leading-relaxed">
                        Esta comisión ya culminó su doble control y cuenta con la aprobación final de Control Viáticos.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== Banner Comprometida ==================== */}
              {estaComprometida && (
                <div className="mb-6 p-4 bg-teal-50 border border-teal-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-teal-100 rounded-xl text-teal-700 shrink-0 mt-0.5">
                      <Receipt className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-teal-700 text-white">
                          Comisión Comprometida
                        </span>
                        {solicitud?.numeroRp && (
                          <span className="text-[10px] text-teal-800 font-bold">
                            RP: {solicitud.numeroRp}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-teal-950 mt-1">
                        Registro Presupuestal Expedido en SIIF Nación
                      </h4>
                      <p className="text-xs text-teal-900 mt-1 leading-relaxed">
                        Esta comisión cuenta con Registro Presupuestal oficial (RP). Se encuentra lista para que el analista registre la Obligación en SIIF Nación según la modalidad de pago y habilite el desembolso de Tesorería (Etapa 8 — RF-PAG-001).
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== Banner Obligada ==================== */}
              {estaObligada && (
                <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700 shrink-0 mt-0.5">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-700 text-white">
                          Comisión Obligada (Lista para Pago)
                        </span>
                        {solicitud?.numeroObligacion && (
                          <span className="text-[10px] text-emerald-800 font-bold">
                            Obligación SIIF: {solicitud.numeroObligacion}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-emerald-950 mt-1">
                        Obligación Registrada en SIIF Nación
                      </h4>
                      <p className="text-xs text-emerald-900 mt-1 leading-relaxed">
                        La obligación presupuestal ha sido registrada exitosamente. La comisión se encuentra en la etapa de desembolso por parte de Tesorería.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== Banner Pagada ==================== */}
              {estaPagada && (
                <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-green-100 rounded-xl text-green-700 shrink-0 mt-0.5">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-green-700 text-white">
                          Comisión Pagada y Desembolsada
                        </span>
                        {solicitud?.numeroOrdenPago && (
                          <span className="text-[10px] text-green-800 font-bold font-mono">
                            OP SIIF: {solicitud.numeroOrdenPago}
                          </span>
                        )}
                        {solicitud?.fechaPago && (
                          <span className="text-[10px] text-green-800 font-medium">
                            Fecha: {String(solicitud.fechaPago).split('T')[0]}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-green-950 mt-1">
                        Desembolso Financiero Ejecutado por Tesorería
                      </h4>
                      <p className="text-xs text-green-900 mt-1 leading-relaxed">
                        El pago ha sido desembolsado exitosamente al comisionado conforme a la modalidad presupuestal. El expediente se encuentra formalmente en estado PAGADA.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== Banner Autorizada ==================== */}
              {estaAutorizada && !estaComprometida && !estaObligada && !estaPagada && (
                <div className="mb-6 p-4 bg-purple-50 border border-purple-200 rounded-2xl shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-purple-100 rounded-xl text-purple-700 shrink-0 mt-0.5">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-700 text-white">
                          Comisión Autorizada
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-purple-950 mt-1">
                        Aprobación Corporativa Culminada
                      </h4>
                      <p className="text-xs text-purple-900 mt-1 leading-relaxed">
                        Esta comisión ya superó los controles de verificación y cuenta con la autorización de la Subdirección Corporativa. Este registro es de solo lectura y no admite modificaciones, devoluciones ni nuevas validaciones en el perfil de analista.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== Section 1: Revisión de Fondo ==================== */}
              <section className="mb-6">
                <h3 className="text-xs font-bold text-slate-500 uppercase mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  Revisión de Fondo
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                   <div className="space-y-2">
                     <div>
                       <label className="text-[10px] font-semibold text-slate-400 uppercase">Consecutivo</label>
                       <div className="text-slate-800 font-mono">{solicitud.consecutivoUnico}</div>
                     </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase">Comisionado</label>
                        <div className="text-slate-800 font-medium flex items-center gap-1.5 flex-wrap">
                          <span>{nombreCompleto || 'N/A'}</span>
                          {comisionado?.tipoComisionado === 'CONTRATISTA' && (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                              Contratista
                            </span>
                          )}
                          {esFacturadorElectronico && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                              <Zap className="w-3 h-3 text-amber-600" />
                              Facturador Electrónico
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500">
                          {comisionado?.numeroDocumento || 'N/A'}
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase">Dependencia</label>
                        <div className="text-slate-800">
                          {(() => {
                            const idDep = comisionado?.idDependencia ?? (solicitud as any)?.idDependencia;
                            if (idDep == null) return 'N/A';
                            const nombre = DEPENDENCIA_LOOKUP.get(Number(idDep));
                            return nombre || `Dependencia #${idDep}`;
                          })()}
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase">Origen</label>
                        <div className="text-slate-800 flex items-center gap-1 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{ciudadOrigen}</span>
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase">Destino</label>
                        <div className="text-slate-800 flex items-center gap-1 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span>{solicitud.destinoCiudad}, {solicitud.destinoDepartamento}</span>
                        </div>
                      </div>
                     <div>
                       <label className="text-[10px] font-semibold text-slate-400 uppercase">Fechas del viaje</label>
                       <div className="text-slate-800">
                         {fmtFecha(solicitud.fechaInicio)} – {fmtFecha(solicitud.fechaFin)}
                         {' '}({solicitud.diasComision || 1} días)
                       </div>
                     </div>
                   </div>
                  <div className="space-y-2">
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400 uppercase">Objeto de comisión</label>
                      <div className="text-slate-800 break-words">{solicitud.objetoComision || 'N/A'}</div>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400 uppercase">Rubro presupuestal</label>
                      <div className="text-slate-800 font-mono">{solicitud.rubroPresupuestal || 'N/A'}</div>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400 uppercase">CDP (Disponibilidad)</label>
                      <div className="text-slate-800 font-mono">{solicitud.numeroCdp || 'No registrado'}</div>
                    </div>
                     <div className="flex items-center gap-2 pt-1">
                       <label className="text-[10px] font-semibold text-slate-400 uppercase">Semáforo presupuestal</label>
                       {(() => {
                         const cfg = SEMAFORO_CONFIG[semaforo];
                         return (
                           <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${cfg.bg} ${cfg.text}`}>
                             <span className={`w-2 h-2 rounded-full ${cfg.bg.replace('bg-', 'bg-').replace('-100', '-500')}`}></span>
                             {cfg.label}
                           </span>
                         );
                       })()}
                     </div>
                     {resumenPresupuestal && (
                       <div className="mt-2 space-y-1 text-[10px] text-slate-500">
                         <div>Total gastado dependencia: ${resumenPresupuestal.totalGastado.toLocaleString('es-CO')}</div>
                         <div>Solicitudes aprobadas: {resumenPresupuestal.cantidadSolicitudes}</div>
                         <div>Límite: ${resumenPresupuestal.limitePresupuesto.toLocaleString('es-CO')} ({resumenPresupuestal.porcentajeUso.toFixed(1)}%)</div>
                       </div>
                     )}
                  </div>
                </div>
              </section>

              {/* ==================== Section 2: Documentos de Soporte del Expediente ==================== */}
              <section className="mb-6 border-t border-slate-100 pt-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-700 uppercase flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#003DA5]" />
                      Documentos de Soporte del Expediente (Para Análisis y Verificación)
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Coteje y visualice los soportes adjuntos (Liquidación, Seguridad Social, RUT e Itinerario) antes de registrar la validación.
                    </p>
                  </div>

                  {/* Acciones de exportación de expedientes */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {esContratista && !esSoloLectura && !estaComprometida && !estaObligada && !tieneFacturaAdjunta && !bloqueoFacturaActivo && (
                      <label
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                          subiendoFactura
                            ? 'bg-purple-100 text-purple-700 cursor-wait'
                            : 'bg-purple-50 text-purple-900 border border-purple-200 hover:bg-purple-100'
                        }`}
                        title="Adjuntar Factura Electrónica del contratista en formato PDF"
                      >
                        <Upload className="w-3.5 h-3.5 text-purple-700" />
                        <span>{subiendoFactura ? 'Cargando Factura...' : 'Cargar Factura Electrónica (PDF)'}</span>
                        <input
                          type="file"
                          accept=".pdf"
                          disabled={subiendoFactura || esSoloLectura}
                          className="hidden"
                          onChange={handleSubirFacturaDirecta}
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={handleDescargarFormato023}
                      disabled={descargandoFormato023}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-[#003DA5] border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors text-[11px] font-semibold"
                      title="Descargar Formato 023 oficial de la solicitud"
                    >
                      {descargandoFormato023 ? (
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Formato 023 (PDF)</span>
                    </button>
                  </div>
                </div>

                {/* Listado de Documentos */}
                {todosDocumentos.length === 0 ? (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto mb-1.5" />
                    <p className="text-xs font-semibold text-slate-600">No hay documentos de soporte adjuntos a este expediente.</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Si la comisión requiere soportes para verificación, puede devolver la solicitud a la dependencia para su subsanación.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {todosDocumentos.map((doc, idx) => {
                      const url = viaticosService.obtenerUrlArchivo(doc.urlRepositorio);
                      const tipoUpper = (doc.tipoDocumento || '').toUpperCase();
                      const tipoConfig = TIPO_DOC_INFO[tipoUpper] || {
                        label: doc.tipoDocumento || 'Documento adjunto',
                        badge: 'bg-slate-100 text-slate-700',
                      };
                      const tipoDoc = tiposDocSoporte?.find(
                        (t) => t.codigo.toUpperCase() === tipoUpper,
                      );
                      const camposAdic =
                        (solicitud as any)?.camposAdicionales ||
                        (solicitud as any)?.campos_adicionales ||
                        {};
                      const bco = camposAdic.entidad_bancaria || camposAdic.entidadBancaria || camposAdic.banco || '';
                      const cta = camposAdic.num_cuenta || camposAdic.numeroCuenta || camposAdic.numCuenta || camposAdic.cuentaBancaria || '';
                      const tip = camposAdic.tipo_cuenta || camposAdic.tipoCuenta || '';
                      const camposAdicNormalizados = {
                        ...camposAdic,
                        ...(bco ? { entidad_bancaria: bco, entidadBancaria: bco, banco: bco } : {}),
                        ...(cta ? { num_cuenta: cta, numeroCuenta: cta, numCuenta: cta, cuentaBancaria: cta } : {}),
                        ...(tip ? { tipo_cuenta: tip, tipoCuenta: tip } : {}),
                      };
                      const ayuda = obtenerAyudaValidacionDocumento(
                        doc.tipoDocumento,
                        tipoDoc?.instruccionesValidacion,
                        {
                          form: {
                            ...(solicitud as any),
                            camposAdicionales: camposAdicNormalizados,
                            documentoComisionado: solicitud?.comisionado?.numeroDocumento,
                          } as any,
                          comisionado: {
                            ...(solicitud?.comisionado as any),
                            ...camposAdicNormalizados,
                          },
                        },
                        tipoDoc?.camposAValidar,
                      );

                      return (
                        <div
                          key={doc.id || idx}
                          className="flex flex-col justify-between p-3 bg-slate-50/90 border border-slate-200 rounded-xl hover:bg-white hover:border-blue-200 hover:shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${tipoConfig.badge}`}
                              >
                                {tipoConfig.label}
                              </span>
                            </div>
                            <div className="flex items-start gap-2">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              <span
                                className="text-xs font-medium text-slate-800 break-all line-clamp-2"
                                title={doc.nombreArchivoOriginal}
                              >
                                {doc.nombreArchivoOriginal || 'Documento sin nombre'}
                              </span>
                            </div>

                            {/* Pauta y Campos a validar según el documento */}
                            {ayuda && (
                              <div className="mt-2.5 pt-2 border-t border-slate-200/80">
                                {ayuda.instruccion && (
                                  <p className="text-[10px] text-slate-600 mb-1.5 leading-snug">
                                    <span className="font-semibold text-slate-700">Pauta: </span>
                                    {ayuda.instruccion}
                                  </p>
                                )}
                                {ayuda.datosAContrastar && ayuda.datosAContrastar.length > 0 && (
                                  <div>
                                    <div className="flex items-center gap-1 text-[9px] font-bold text-slate-500 uppercase tracking-tight mb-1">
                                      <ShieldCheck className="w-3 h-3 text-[#003DA5]" />
                                      <span>Campos a validar según el documento:</span>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-white p-2 rounded-md border border-slate-200/80 shadow-2xs">
                                      {ayuda.datosAContrastar.map((item, i) => (
                                        <div key={i} className="flex flex-col text-[11px] leading-tight">
                                          <span className="text-[9px] text-slate-400 font-medium">{item.etiqueta}:</span>
                                          <span className="font-semibold text-slate-800 truncate" title={item.valor}>
                                            {item.valor}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-200/60 justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                abrirDocumentoVisor({
                                  url,
                                  nombre: doc.nombreArchivoOriginal || 'Documento de Soporte',
                                  tipo: tipoConfig.label,
                                  mime: doc.tipoMime,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 text-slate-700 hover:text-[#003DA5] hover:border-blue-300 rounded-lg text-[11px] font-semibold transition-colors shadow-2xs cursor-pointer"
                              title="Previsualizar soporte en pantalla para análisis"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                              <span>Ver Soporte</span>
                            </button>

                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300 rounded-lg text-[11px] font-medium transition-colors shadow-2xs"
                              title="Abrir en pestaña nueva o descargar"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                              <span>Abrir</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {!bloqueoFacturaActivo && errorSubidaFactura && (
                  <div
                    role="alert"
                    className="mt-3 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold flex items-center gap-1.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>{errorSubidaFactura}</span>
                  </div>
                )}

                {/* Bloqueo y Requisito de Factura Electrónica */}
                {!estaComprometida && !estaObligada && bloqueoFacturaActivo && (
                  <div className="mt-4 p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-amber-100 rounded-lg text-amber-800 shrink-0">
                        <Lock className="w-5 h-5" />
                      </div>
                      <div className="flex-1">
                        <h4 className="text-xs font-bold text-amber-900">
                          Exportación SIIF Bloqueada: Falta Factura Electrónica
                        </h4>
                        <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                          El comisionado es un <strong>contratista facturador electrónico</strong>. El sistema exige la factura electrónica correspondiente antes de crear y exportar la comisión en SIIF.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-200">
                      <label
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          subiendoFactura
                            ? 'bg-amber-200 text-amber-700 cursor-wait'
                            : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-amber-700" />
                        <span>{subiendoFactura ? 'Cargando Factura...' : 'Cargar Factura Electrónica (PDF)'}</span>
                        <input
                          type="file"
                          accept=".pdf"
                          disabled={subiendoFactura || esSoloLectura}
                          className="hidden"
                          onChange={handleSubirFacturaDirecta}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={handleSolicitarFacturaDevolucion}
                        disabled={devolviendo}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 text-white border border-amber-700 rounded-lg text-xs font-semibold hover:bg-amber-700 transition-colors shadow-xs disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Devolver a Enlace para solicitar factura
                      </button>
                    </div>

                    {errorSubidaFactura && (
                      <div
                        role="alert"
                        className="mt-2 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold flex items-center gap-1.5"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                        <span>{errorSubidaFactura}</span>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* ==================== Section 3: Panel de Generación SIIF ==================== */}
              <section className="mb-6 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-bold text-slate-500 uppercase mb-3 flex items-center gap-2">
                  <Download className="w-4 h-4" />
                  Panel de Generación de Datos SIIF
                </h3>

                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg text-[11px] text-blue-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#003DA5] shrink-0" />
                    <span>
                      <strong>Datos limpios y homologados para SIIF Nación:</strong> Texto sin tildes, eñes ni saltos de línea. El plano CSV incluye 18 columnas con toda la información requerida para el registro presupuestal.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <CopiableField
                      label="Cédula / Documento"
                      value={sanitizeDocumento(comisionado?.numeroDocumento || '')}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Nombre del Comisionado"
                      value={sanitizeNombre(nombreCompleto)}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Consecutivo de Comisión"
                      value={solicitud.consecutivoUnico || ''}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Tipo y Facturador"
                      value={`${comisionado?.tipoComisionado || 'FUNCIONARIO'} · Facturador: ${esFacturadorElectronico ? 'SI' : 'NO'}`}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Origen"
                      value={sanitizeTextoPlano(ciudadOrigen).toUpperCase()}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Destino (Ciudad, Depto)"
                      value={`${sanitizeTextoPlano(solicitud.destinoCiudad || '')}, ${sanitizeTextoPlano(solicitud.destinoDepartamento || '')}`.toUpperCase()}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Fechas y Días"
                      value={`${fmtFecha(solicitud.fechaInicio)} al ${fmtFecha(solicitud.fechaFin)} (${solicitud.diasComision || 1} días)`}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Rubro Presupuestal"
                      value={sanitizeParaSIIF(solicitud.rubroPresupuestal || '')}
                      onCopy={handleCopy}
                    />
                    <CopiableField
                      label="Valor Neto a Liquidar"
                      value={formatearMoneda(valorNeto)}
                      onCopy={handleCopy}
                    />
                  </div>

                  <CopiableField
                    label="Objeto Sanitizado y Limpio"
                    value={sanitizeParaSIIF(solicitud.objetoComision || '')}
                    onCopy={handleCopy}
                  />

                  {copied && (
                    <div className="fixed bottom-4 right-4 bg-slate-800 text-white text-xs px-3 py-2 rounded-lg shadow-lg flex items-center gap-2 z-50">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      Copiado al portapapeles
                    </div>
                  )}
                </div>

                {!estaComprometida && !estaObligada && (
                  <>
                    <div className="mt-4 flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={handleDescargarCsv}
                        disabled={bloqueoFacturaActivo || esDevuelta}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          bloqueoFacturaActivo || esDevuelta
                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300'
                            : 'bg-[#003DA5] text-white hover:bg-[#002a7d]'
                        }`}
                        title={
                          esDevuelta
                            ? 'Bloqueado: La comisión se encuentra DEVUELTA al enlace de dependencia'
                            : bloqueoFacturaActivo
                            ? 'Bloqueado: Debe cargar la factura electrónica del contratista para continuar'
                            : undefined
                        }
                      >
                        {bloqueoFacturaActivo || esDevuelta ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        {esSoloLectura
                          ? 'Descargar Copia de Archivo Plano CSV para SIIF'
                          : 'Descargar Archivo Plano CSV para SIIF'}
                      </button>
                      {csvDescargado && (
                        <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Archivo plano CSV descargado exitosamente. Continúe con el checklist.
                        </span>
                      )}
                      {registroError && (
                        <span className="text-xs text-red-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {registroError}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-[10px] text-slate-400">
                      {esDevuelta
                        ? 'Comisión DEVUELTA al enlace de dependencia. La exportación a SIIF se encuentra bloqueada hasta que el enlace subsane y radique nuevamente.'
                        : estaAutorizada
                        ? 'Comisión AUTORIZADA corporativamente. El archivo plano CSV se encuentra disponible para fines informativos y de consulta.'
                        : esSoloLectura
                        ? 'La solicitud ya fue verificada y transferida a Control Viáticos. Puede descargar una copia del archivo plano si lo requiere.'
                        : 'La descarga del archivo plano no cambia el estado del trámite. Al finalizar el checklist a continuación, dé clic en "Enviar a Firma OTP" para certificar la auditoría y remitir el expediente a Control de Viáticos.'}
                    </p>
                  </>
                )}
              </section>

              {/* ==================== Section 4: Devolver a Enlace ==================== */}
              {!esSoloLectura && (
                <section className="mb-6 border-t border-slate-100 pt-4">
                  <h3 className="text-xs font-bold text-slate-500 uppercase mb-3 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    Devolver a Enlace (Si hay inconsistencias en los soportes)
                  </h3>

                  {!mostrandoSolDevolucion ? (
                    <button
                      type="button"
                      onClick={() => setMostrandoSolDevolucion(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700 transition-colors"
                    >
                      <X className="w-4 h-4" />
                      Devolver a Enlace
                    </button>
                  ) : (
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <p className="text-xs text-slate-600">
                        Ingrese el motivo de la devolución. La solicitud volverá al enlace
                        que la radicó para subsanar observaciones.
                      </p>
                      <textarea
                        value={motivoDevolucion}
                        onChange={(e) => setMotivoDevolucion(e.target.value)}
                        placeholder="Describa el motivo de la devolución..."
                        rows={4}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white resize-y"
                      />
                      {errorDevolucion && (
                        <p className="text-xs text-red-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {errorDevolucion}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMostrandoSolDevolucion(false);
                            setMotivoDevolucion('');
                            setErrorDevolucion(null);
                          }}
                          className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 font-semibold"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleDevolverEnlace}
                          disabled={devolviendo || !motivoDevolucion.trim()}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors ${
                            !devolviendo && motivoDevolucion.trim()
                              ? 'bg-red-600 hover:bg-red-700'
                              : 'bg-red-300 cursor-not-allowed'
                          }`}
                        >
                          {devolviendo ? (
                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          ) : null}
                          Confirmar Devolución
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* ==================== Section 5: Observaciones y Trazabilidad (COMPROMETIDA / OBLIGADA / PAGADA) ó Checklist (Etapa 5) ==================== */}
              {estaComprometida || estaObligada || estaPagada ? (
                <section className="mb-6 border-t border-slate-200 pt-4 bg-slate-50/50 -mx-6 px-6 pb-2 rounded-b-2xl">
                  <div className="mb-3">
                    <h3 className="text-xs font-bold text-slate-800 uppercase flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-600" />
                      Panel de Observación y Trazabilidad de la Comisión
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Expediente en modo netamente de observación y consulta. No admite modificaciones ni nuevas validaciones de analista.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {/* Tarjeta de Trazabilidad Presupuestal */}
                    <div className="border border-slate-200 bg-white rounded-xl p-4 shadow-2xs space-y-2">
                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5 text-teal-600" />
                        Registro Presupuestal y Modalidad de Pago
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Número RP</span>
                          <span className="font-mono font-bold text-slate-800">{solicitud.numeroRp || 'No registrado'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Fecha Expedición RP</span>
                          <span className="font-medium text-slate-800">{fmtFecha(solicitud.fechaExpedicionRp || solicitud.fechaRp)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Valor Comprometido</span>
                          <span className="font-bold text-emerald-700">
                            {solicitud.valorComprometido ? formatearMoneda(Number(solicitud.valorComprometido)) : formatearMoneda(valorNeto)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Modalidad de Pago</span>
                          <span className="font-medium text-slate-800">{solicitud.modalidadPago || 'No definida'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Rubro Presupuestal</span>
                          <span className="font-medium text-slate-800">{solicitud.rubroPresupuestal || 'No asignado'}</span>
                        </div>
                        {solicitud.numeroObligacion && (
                          <div>
                            <span className="text-[10px] font-semibold text-slate-400 uppercase block">Obligación SIIF</span>
                            <span className="font-mono font-bold text-emerald-800">{solicitud.numeroObligacion}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Observaciones y Anotaciones del Expediente */}
                    <div className="border border-slate-200 bg-white rounded-xl p-4 shadow-2xs space-y-3">
                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Anotaciones y Observaciones del Expediente
                      </h4>

                      {solicitud.observacionesRp && (
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Observaciones de Presupuesto (RP)</span>
                          <p className="text-xs text-slate-700 mt-0.5 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                            {solicitud.observacionesRp}
                          </p>
                        </div>
                      )}

                      {solicitud.observacionesObligacion && (
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Observaciones de Obligación SIIF</span>
                          <p className="text-xs text-slate-700 mt-0.5 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                            {solicitud.observacionesObligacion}
                          </p>
                        </div>
                      )}

                      {solicitud.observacionesAutorizacion && (
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 uppercase block">Observaciones de Autorización</span>
                          <p className="text-xs text-slate-700 mt-0.5 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                            {solicitud.observacionesAutorizacion}
                          </p>
                        </div>
                      )}

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase block">Objeto de la Comisión</span>
                        <p className="text-xs text-slate-700 mt-0.5 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                          {solicitud.objetoComision || 'Sin objeto registrado'}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="mb-6 border-t border-slate-200 pt-4 bg-slate-50/50 -mx-6 px-6 pb-2 rounded-b-2xl">
                  <div className="mb-3">
                    <h3 className="text-xs font-bold text-slate-800 uppercase flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Checklist de Verificación del Analista
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Habiendo analizado los soportes y datos anteriores, certifique el cumplimiento para registrar la verificación y avanzar el expediente.
                    </p>
                  </div>

                  <div className="border border-slate-200 bg-white rounded-xl p-4 space-y-1 shadow-2xs">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase mb-2">
                      Verificaciones obligatorias
                    </p>
                    <CheckboxItem
                      checked={checkLiquidacion}
                      onChange={setCheckLiquidacion}
                      disabled={esSoloLectura}
                      label="Liquidación Correcta"
                      sublabel="La liquidación calculada coincide con la documentación soporte."
                    />
                    <CheckboxItem
                      checked={checkSeguridadSocial}
                      onChange={setCheckSeguridadSocial}
                      disabled={esSoloLectura}
                      label="Seguridad Social Vigente"
                      sublabel="Contribuciones de seguridad social al día al momento de la comisión."
                    />
                    <CheckboxItem
                      checked={checkItinerario}
                      onChange={setCheckItinerario}
                      disabled={esSoloLectura}
                      label="Itinerario Coherente"
                      sublabel="El itinerario justifica el monto y los tiempos declarados."
                    />
                  </div>

                  <div className="border border-slate-200 bg-white rounded-xl p-4 mt-3 shadow-2xs">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase mb-2">
                      Verificación de RUT (Obligación Tributaria)
                    </p>
                    <CheckboxItem
                      checked={checkRutFacturador}
                      onChange={setCheckRutFacturador}
                      disabled={esSoloLectura}
                      label="Comisionado es Facturador Electrónico"
                      sublabel={
                        comisionado?.tipoComisionado === 'CONTRATISTA'
                          ? 'Marcar únicamente si el RUT del contratista indica que está obligado a facturar electrónicamente (en cuyo caso se exigirá factura electrónica adjunta para continuar).'
                          : 'Consulta de RUT y obligaciones tributarias en soportes.'
                      }
                    />
                  </div>

                  {/* Alerta de bloqueo preventivo por factura electrónica */}
                  {bloqueoFacturaActivo && !esSoloLectura && (
                    <div className="mt-3 p-3 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                      <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Firma Bloqueada: Falta Factura Electrónica. </span>
                        <span>
                          El comisionado contratista está marcado como facturador electrónico. Debe adjuntar la Factura Electrónica en la sección de documentos o devolver la solicitud al enlace antes de poder enviar a firma OTP.
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex items-center justify-between">
                    {esSoloLectura ? (
                      <div
                        className={`flex items-center gap-2 p-3 border rounded-xl text-xs font-semibold w-full ${
                          esDevuelta
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        {esDevuelta ? (
                          <RotateCcw className="w-4 h-4 text-rose-600 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                        <span>
                          {esDevuelta
                            ? 'Comisión DEVUELTA al Enlace de Dependencia — El proceso está bloqueado hasta que el enlace subsane las observaciones, adjunte los soportes requeridos y vuelva a radicar la solicitud. No es posible registrar validación ni verificación en este estado.'
                            : estaAutorizada
                            ? 'Comisión AUTORIZADA — Ha superado todas las etapas de verificación y cuenta con aprobación corporativa. Modo solo lectura.'
                            : estaVerificada
                            ? 'Auditoría y control cruzado completados — Comisión en estado VERIFICADA.'
                            : 'Verificación de analista completada — Solicitud transferida a Control Viáticos (SOLICITADA_SIIF). Registro cerrado.'}
                        </span>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleIniciarFirmaOtp}
                          disabled={!todosCheckMandatory || bloqueoFacturaActivo || solicitandoOtp || registrando}
                          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-xs ${
                            todosCheckMandatory && !bloqueoFacturaActivo && !solicitandoOtp && !registrando
                              ? 'bg-[#003DA5] text-white hover:bg-[#002a7d] cursor-pointer'
                              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          }`}
                          title={
                            bloqueoFacturaActivo
                              ? 'Bloqueado: El contratista es facturador electrónico y debe cargarse la factura electrónica antes de continuar'
                              : !todosCheckMandatory
                              ? 'Debe marcar las verificaciones obligatorias del checklist para enviar a firma OTP'
                              : 'Enviar a Firma Digital con Validación OTP'
                          }
                        >
                          {solicitandoOtp || registrando ? (
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <FileSignature className="w-4 h-4" />
                          )}
                          {solicitandoOtp
                            ? 'Solicitando OTP...'
                            : registrando
                            ? 'Firmando y Verificando...'
                            : 'Enviar a Firma OTP'}
                        </button>

                        {registroExitoso && (
                          <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verificación firmada y enviada a Control de Viáticos
                          </span>
                        )}
                        {registroError && (
                          <span className="text-xs text-red-600 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {registroError}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {/* Footer actions */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={handleCerrar}
              className="px-4 py-2 text-xs text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )}

  {/* ==================== Visor Modal Flotante Superponible ==================== */}
  <VisorDocumentosFlotante
    documentos={documentosVisor}
    onCerrar={cerrarDocumentoVisor}
  />

  {/* ==================== Modal Institucional de Firma Digital con Validación OTP ==================== */}
  {modalFirmaOtpAbierta && solicitud && (
    <FirmaDigitalViaticosModal
      isOpen={modalFirmaOtpAbierta}
      solicitudId={solicitud.id}
      consecutivo={solicitud.consecutivoUnico || (solicitud as any).codigoSolicitud || (solicitud as any).codigo || '023'}
      comisionadoNombre={nombreCompleto || 'Comisionado'}
      destino={`${solicitud.destinoCiudad || ''}${solicitud.destinoDepartamento ? ` (${solicitud.destinoDepartamento})` : ''}`.trim()}
      fechas={
        solicitud.fechaInicio && solicitud.fechaFin
          ? `${fmtFecha(solicitud.fechaInicio)} al ${fmtFecha(solicitud.fechaFin)}`
          : ''
      }
      firmanteNombre={nombreUsuarioActual}
      firmanteCargo={cargoUsuarioActual}
      etapaLabel="Verificación de Analista — 1er Nivel (Auditoría SIIF)"
      correoDestino={otpData?.emailEnviadoA}
      devCode={otpData?.devCode}
      onVerifyCodigo={async (codigoOtp: string) => {
        await viaticosService.verificarOtpFirma(solicitud.id, {
          verificationId: otpData?.verificationId || '',
          code: codigoOtp,
          otp: codigoOtp,
          tipoFirma: 'ANALISTA',
          consume: false,
        });
      }}
      onFirmaCompleta={handleFirmaDigitalCompleta}
      onCancelar={() => setModalFirmaOtpAbierta(false)}
    />
  )}
</>
  );
}
