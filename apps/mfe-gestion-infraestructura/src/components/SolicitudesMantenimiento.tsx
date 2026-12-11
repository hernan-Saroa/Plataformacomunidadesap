import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Wrench, Clock, AlertTriangle, Plus, ListTodo, FolderKanban,
  Inbox, Search, FileSearch, ClipboardList, Loader2, Hammer, X,
  Package, PackageX, CheckCircle, Archive, Ban, XCircle, ChevronDown,
  ChevronUp, Paperclip, FileText, Image, Download, FileSpreadsheet,
  ShieldCheck, Home, Siren, MapPin, Monitor, GitBranch,
  User, ThumbsDown, Star, UploadCloud, Database, Info, ShoppingCart, CheckCircle2,
} from 'lucide-react';
import {
  SolicitudMantenimiento,
  SolicitudEvidencia,
  CatalogoItem,
  infraestructuraService,
  clasificarSLA,
  obtenerSesionUMI,
  listarCodigosTecnicosDeSesionUMI,
  hasPerm,
  getMisSolicitudes,
  tecnicoPerteneceASesionUMI,
} from '../services/infraestructuraService';
import { HistoricoMantenimientosExterno } from './HistoricoMantenimientosExterno';

interface SolicitudesMantenimientoProps {
  mantenimientos: SolicitudMantenimiento[];
  remitidasTI: SolicitudMantenimiento[];
  vista: 'todas' | 'remitidasTI' | 'asignadasMi' | 'misSolicitudes' | 'historicoPlanner';
  onChangeVista: (vista: 'todas' | 'remitidasTI' | 'asignadasMi' | 'misSolicitudes' | 'historicoPlanner') => void;
  onNuevaSolicitud: () => void;
  onGestionar?: (idSolicitud: string) => void;
  loading?: boolean;
  onRefresh?: () => void;
  refreshKey?: number;
  catalogoCS?: CatalogoItem[];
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
  'home': Home,
  'siren': Siren,
  'map-pin': MapPin,
  'monitor': Monitor,
  'git-branch': GitBranch,
  'clock': Clock,
  'alert-triangle': AlertTriangle,
};

const formatearTamano = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const normalizarTextoFiltro = (valor: unknown): string =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9@._-]+/g, '')
    .toLowerCase();

const FALLBACK_CLASE_ESTADO = 'bg-slate-100 text-slate-800 border border-slate-200';
const FALLBACK_CLASE_PRIORIDAD = 'bg-slate-100 text-slate-700 border border-slate-200';
const PAGE_SIZE_SOLICITUDES = 10;

export const SolicitudesMantenimientoView: React.FC<SolicitudesMantenimientoProps> = ({
  mantenimientos,
  remitidasTI,
  vista,
  onChangeVista,
  onNuevaSolicitud,
  onGestionar,
  loading,
  onRefresh,
  refreshKey,
  catalogoCS = [],
}) => {
  const sesionUmi = useMemo(() => obtenerSesionUMI(), []);
  const rolesNorm = useMemo(() => new Set((sesionUmi.roles ?? []).map((r: unknown) => String(r ?? '').trim().toUpperCase())), [sesionUmi]);
  const [catalogoTecnicos, setCatalogoTecnicos] = useState<CatalogoItem[]>([]);
  const [codigosTecnicosSesion, setCodigosTecnicosSesion] = useState<string[]>([]);
  const [tieneVinculoTecnico, setTieneVinculoTecnico] = useState<boolean>(false);
  useEffect(() => {
    let cancelado = false;
    const cargar = async () => {
      try {
        const tecnicos = await infraestructuraService.getTecnicos(false);
        if (cancelado) return;
        const listaSegura = Array.isArray(tecnicos) ? tecnicos : [];
        setCatalogoTecnicos(listaSegura);
        const cods = await listarCodigosTecnicosDeSesionUMI(sesionUmi, listaSegura);
        if (cancelado) return;
        setCodigosTecnicosSesion(cods);
        const vinculo = listaSegura.some((t) => tecnicoPerteneceASesionUMI(t, sesionUmi));
        if (cancelado) return;
        setTieneVinculoTecnico(!!vinculo || cods.length > 0);
      } catch (err) {
        console.error('[UMI-ERROR cargar tecnicos]', err);
        setCatalogoTecnicos([]);
      }
    };
    cargar();
    return () => { cancelado = true; };
  }, [sesionUmi]);
  const esSoloSolicitante = useMemo(() => {
    if (tieneVinculoTecnico) return false;
    if (rolesNorm.has('SUPER_ADMIN')) return false;
    if (!rolesNorm.has('SOLICITANTE_INFRA') && !rolesNorm.has('USER')) return false;
    const otros = ['ADMIN', 'GESTOR_MANTENIMIENTO', 'ADMINISTRADOR_FUNCIONAL', 'ADMINISTRADOR_FUNCIONAL_INFRA', 'COORDINADOR_INFRAESTRUCTURA', 'UMI', 'INFRAESTRUCTURA', 'ANALISTA_ASIGNADOR_UMI', 'CONSULTA_CALIDAD_INFRA', 'ADMINISTRADOR_MODULO_INFRA', 'TECNICO_UMI', 'TECNICO_ELECTRICO_ESPECIALIZADO', 'TECNICO_UMI_MULTIPROPOSITO'];
    for (const r of otros) if (rolesNorm.has(r)) return false;
    return true;
  }, [rolesNorm, tieneVinculoTecnico]);
  const rolesNormGestion = new Set((sesionUmi.roles ?? []).map((r: any) => String(r ?? '').trim().toUpperCase()));
  const bypassRolesConsulta =
    rolesNormGestion.has('ADMINISTRADOR_FUNCIONAL_INFRA') ||
    rolesNormGestion.has('ADMINISTRADOR_FUNCIONAL') ||
    rolesNormGestion.has('COORDINADOR_INFRAESTRUCTURA') ||
    rolesNormGestion.has('CONSULTA_CALIDAD_INFRA') ||
    rolesNormGestion.has('SUPER_ADMIN');
  const puedeVerBandejaGeneral =
    bypassRolesConsulta || hasPerm(sesionUmi, ['infraestructura.view_all', 'infraestructura.view_all_ti', 'infraestructura.solicitud.read_all', 'infraestructura.reportes.gestion', 'infraestructura.reportes.consolidados']);
  const puedeVerRemitidasTI =
    bypassRolesConsulta || hasPerm(sesionUmi, ['infraestructura.view_all_ti', 'infraestructura.view_all', 'infraestructura.solicitud.read_ti', 'infraestructura.solicitud.ti_tracing_full', 'infraestructura.solicitud.read_all']);
  const puedeVerAsignadasMi = hasPerm(sesionUmi, ['infraestructura.solicitud.cierre_tecnico', 'infraestructura.view_all', 'infraestructura.view_all_ti', 'infraestructura.solicitud.execute_assigned']) || tieneVinculoTecnico;
  const tieneRolNoTecnicoRadicador =
    rolesNorm.has('SUPER_ADMIN') ||
    rolesNorm.has('SOLICITANTE_INFRA') ||
    rolesNorm.has('RADICADOR_INFRA') ||
    rolesNorm.has('ANALISTA_ASIGNADOR_UMI') ||
    rolesNorm.has('ADMINISTRADOR_MODULO_INFRA') ||
    rolesNorm.has('ADMINISTRADOR_FUNCIONAL_INFRA') ||
    rolesNorm.has('COORDINADOR_ADMINISTRATIVO_DT') ||
    rolesNorm.has('RESPONSABLE_CETAP');
  const esSoloTecnicoOperativo =
    (tieneVinculoTecnico || esRolTecnico(sesionUmi)) && !tieneRolNoTecnicoRadicador;
  const puedeRadicarLocal = !esSoloTecnicoOperativo && hasPerm(sesionUmi, 'infraestructura.solicitud.create');
  function esRolTecnico(ses: any) {
    const roles = (ses?.roles ?? []).map((r: any) => String(r ?? '').trim().toUpperCase());
    const set = new Set(roles);
    return set.has('TECNICO_UMI') || set.has('TECNICO_ELECTRICO_ESPECIALIZADO') || set.has('TECNICO_UMI_MULTIPROPOSITO');
  }
  React.useEffect(() => {
    if (vista === 'todas') {
      if (esSoloSolicitante) onChangeVista('misSolicitudes');
      else if (tieneVinculoTecnico && !puedeVerBandejaGeneral) onChangeVista('asignadasMi');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esSoloSolicitante, tieneVinculoTecnico, puedeVerBandejaGeneral]);
  const [misSolicitudes, setMisSolicitudes] = useState<SolicitudMantenimiento[]>([]);
  const [cargandoMisSolicitudes, setCargandoMisSolicitudes] = useState<boolean>(false);
  const cargarMisSolicitudes = useCallback(async () => {
    if (!sesionUmi.userId) { setMisSolicitudes([]); return; }
    setCargandoMisSolicitudes(true);
    try {
      const data = await getMisSolicitudes();
      setMisSolicitudes(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[UMI-ERROR cargar mis-solicitudes]', err);
      setMisSolicitudes([]);
    } finally { setCargandoMisSolicitudes(false); }
  }, [sesionUmi.userId]);
  useEffect(() => {
    let cancelado = false;
    cargarMisSolicitudes().then(() => { /* noop */ }).catch(() => { });
    return () => { cancelado = true; };
  }, [cargarMisSolicitudes, onRefresh, refreshKey]);
  const asignadasMi = useMemo(() => {
    const cods: string[] = Array.isArray(codigosTecnicosSesion) ? codigosTecnicosSesion : [];
    const upper = (s: any) => String(s || '').trim().toUpperCase();
    const norm = (s: any): string => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '').toLowerCase();
    const codigosSet = new Set<string>(cods.map(upper).filter(Boolean));
    const sesEmail = String(sesionUmi.email || '').trim().toLowerCase();
    const sesUserId = String(sesionUmi.userId || '').trim().toLowerCase();
    const sesUsername = String(sesionUmi.username || '').trim().toLowerCase();
    const sesEmailLocal = sesEmail.split('@')[0];
    const sesFullNameNorm = norm((sesionUmi as any).fullName || (sesionUmi as any).nombre || '');
    return mantenimientos.filter((m) => {
      const r = String(m.responsableAsignado || '').trim();
      if (!r) return false;
      if (codigosSet.size > 0) {
        const match = r.match(/TEC[-_][A-Za-z0-9]+[-_][A-Za-z0-9]+/);
        if (match && match[0] && codigosSet.has(upper(match[0]))) return true;
      }
      const lower = r.toLowerCase();
      if (sesEmail) {
        if (lower.includes(sesEmail)) return true;
      }
      if (sesUserId && lower.includes(sesUserId)) return true;
      if (sesUsername && lower.includes(sesUsername)) return true;
      if (sesEmailLocal && lower.includes(sesEmailLocal)) return true;
      const rNorm = norm(r);
      if (sesFullNameNorm && rNorm.includes(sesFullNameNorm)) return true;
      return false;
    });
  }, [mantenimientos, codigosTecnicosSesion, sesionUmi]);
  const lista =
    vista === 'todas' ? mantenimientos
      : vista === 'asignadasMi' ? asignadasMi
        : vista === 'misSolicitudes' ? misSolicitudes
          : remitidasTI;
  const vistaLoading = vista === 'misSolicitudes' ? cargandoMisSolicitudes : !!loading;
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});
  const [catalogoEstado, setCatalogoEstado] = useState<CatalogoItem[]>([]);
  const [catalogoPrioridad, setCatalogoPrioridad] = useState<CatalogoItem[]>([]);
  const [filtroEstado, setFiltroEstado] = useState<string>('TODOS');
  const [filtroPrioridad, setFiltroPrioridad] = useState<string>('TODAS');
  const [filtroResponsable, setFiltroResponsable] = useState<string>('TODOS');
  const [filtroContratacion, setFiltroContratacion] = useState<string>('TODAS');
  const [filtroTerritorial, setFiltroTerritorial] = useState<string>('TODAS');
  const [ambitoTerritorial, setAmbitoTerritorial] = useState<any>(null);
  const [busquedaTexto, setBusquedaTexto] = useState<string>('');
  const [paginaActual, setPaginaActual] = useState<number>(1);

  // RF-INF-014: Solicitudes de emergencia crítica pendientes de confirmación
  const emergenciasPendientes = useMemo(() => {
    const estadosCerrados = ['COMPLETADA', 'RESUELTO', 'CERRADA', 'CERRADA_SIN_RESPUESTA', 'CERRADA_POR_USUARIO', 'CERRADA_SIN_ATENCION', 'ANULADA', 'CANCELADA'];
    return (mantenimientos || []).filter(
      (m) => m.esEmergenciaCritica && !m.emergenciaConfirmada && !estadosCerrados.includes(String(m.estado || '').toUpperCase())
    );
  }, [mantenimientos]);

  const opcionesTerritoriales = useMemo(() => {
    const map = new Map<number, string>();
    for (const m of mantenimientos || []) {
      if (m.idDireccionTerritorial && m.direccionTerritorialNombre) {
        map.set(Number(m.idDireccionTerritorial), m.direccionTerritorialNombre);
      }
    }
    return Array.from(map.entries()).map(([id, nombre]) => ({ id, nombre }));
  }, [mantenimientos]);

  useEffect(() => {
    let cancelado = false;
    const cargar = async () => {
      const [estados, prioridades, ambito] = await Promise.all([
        infraestructuraService.getCatalogo('ESTADO_SOLICITUD'),
        infraestructuraService.getCatalogo('PRIORIDAD'),
        infraestructuraService.getAmbitoTerritorial(),
      ]);
      if (cancelado) return;
      setCatalogoEstado(estados);
      setCatalogoPrioridad(prioridades);
      setAmbitoTerritorial(ambito);
    };
    cargar();
    return () => { cancelado = true; };
  }, []);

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

  const mapIdCategoria = useMemo(() => {
    const m = new Map<number, CatalogoItem>();
    for (const it of catalogoCS) {
      if (Number.isInteger(it.idCatalogo)) m.set(it.idCatalogo as number, it);
    }
    return m;
  }, [catalogoCS]);

  const claseEstado = (estado: string): string => {
    const est = (estado || '').toUpperCase();
    if (est === 'ESCALADA_GIM') {
      return 'bg-purple-100 text-purple-900 border border-purple-300';
    }
    const it = mapEstado.get(est);
    return it?.metadata?.color || FALLBACK_CLASE_ESTADO;
  };

  const clasePrioridad = (prioridad: string): string => {
    if ((prioridad || '').toUpperCase() === 'URGENTE') {
      return 'inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full border bg-red-100 text-rose-800 border-rose-200';
    }
    const it = mapPrioridad.get((prioridad || '').toUpperCase());
    return it?.metadata?.color || FALLBACK_CLASE_PRIORIDAD;
  };

  const badgeAreaResp = (area?: string): { label: string; clase: string } => {
    const a = (area || '').toUpperCase();
    if (a === 'TI') return { label: 'Resp: TI', clase: 'bg-sky-100 text-sky-800 border border-sky-200' };
    if (a === 'PENDIENTE_CLASIFICACION') return { label: 'Pendiente Clasif.', clase: 'bg-amber-100 text-amber-800 border border-amber-200' };
    return { label: 'Resp: UMI', clase: 'bg-amber-100 text-amber-800 border border-amber-200' };
  };

  const renderIcono = (iconName?: string, size: number = 14, fallbackKey?: string) => {
    const key = (iconName || fallbackKey || 'clock').toLowerCase();
    const Comp = LUCIDE_ICON_MAP[key] || Clock;
    return <Comp style={{ width: size, height: size }} />;
  };

  const iconoEstado = (estado: string, size: number = 14) => {
    const it = mapEstado.get((estado || '').toUpperCase());
    return renderIcono(it?.metadata?.icon, size, 'clock');
  };

  const opcionesResponsable = useMemo(() => {
    return catalogoTecnicos
      .filter((it) => String(it.codigo || '').trim() && String(it.nombre || '').trim())
      .map((it) => ({
        value: String(it.codigo || '').trim().toUpperCase(),
        label: `${it.nombre}${it.codigo ? ` (${it.codigo})` : ''}`,
        codigo: String(it.codigo || '').trim(),
        nombre: String(it.nombre || '').trim(),
        email: String(it.metadata?.email || '').trim(),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [catalogoTecnicos]);

  const opcionesResponsableMap = useMemo(() => {
    const mapa = new Map<string, (typeof opcionesResponsable)[number]>();
    for (const opcion of opcionesResponsable) mapa.set(opcion.value, opcion);
    return mapa;
  }, [opcionesResponsable]);

  const listaFiltrada = useMemo(() => {
    return lista.filter((m) => {
      const estadoOk =
        filtroEstado === 'TODOS' ||
        String(m.estado || '').trim().toUpperCase() === filtroEstado;
      const prioridadOk =
        filtroPrioridad === 'TODAS' ||
        String(m.prioridad || 'MEDIA').trim().toUpperCase() === filtroPrioridad;
      const responsable = String(m.responsableAsignado || '').trim();
      let asignacionOk = true;
      if (filtroResponsable === 'SIN_ASIGNAR') {
        const esTI =
          vista === 'remitidasTI' ||
          (m.areaResponsableActual || '').toUpperCase() === 'TI' ||
          (m.tipoAtencion || '').toUpperCase() === 'TECNOLOGICA' ||
          String(m.estado || '').toUpperCase() === 'REMITIDA_TI';
        asignacionOk = !responsable && !esTI;
      } else if (filtroResponsable !== 'TODOS') {
        const tecnico = opcionesResponsableMap.get(filtroResponsable);
        const responsableNorm = normalizarTextoFiltro(responsable);
        const candidatos = [
          tecnico?.codigo,
          tecnico?.nombre,
          tecnico?.email,
        ]
          .map((it) => normalizarTextoFiltro(it))
          .filter(Boolean);
        asignacionOk = !!responsable && candidatos.some((it) => responsableNorm.includes(it));
      }
      const contratacionOk =
        filtroContratacion === 'TODAS' ||
        (filtroContratacion === 'REQUIERE_CONTRATACION' && !!m.requiereContratacion) ||
        (filtroContratacion === 'OBRA_MAYOR' && m.clasificacionMantenimiento === 'MAYOR') ||
        (filtroContratacion === 'MENOR' && m.clasificacionMantenimiento !== 'MAYOR');

      const q = busquedaTexto.trim().toLowerCase();
      const busquedaOk = !q || (
        String(m.consecutivo || '').toLowerCase().includes(q) ||
        String(m.descripcion || '').toLowerCase().includes(q) ||
        String(m.solicitanteNombre || '').toLowerCase().includes(q) ||
        String(m.sede?.nombre || '').toLowerCase().includes(q) ||
        String(m.nombreUbicacionDisplay || '').toLowerCase().includes(q) ||
        String(m.cetapNombre || '').toLowerCase().includes(q) ||
        String(m.espacioFisico || '').toLowerCase().includes(q)
      );

      const territorialOk =
        filtroTerritorial === 'TODAS' ||
        String(m.idDireccionTerritorial) === filtroTerritorial;

      return estadoOk && prioridadOk && asignacionOk && contratacionOk && territorialOk && busquedaOk;
    });
  }, [lista, filtroEstado, filtroPrioridad, filtroResponsable, filtroContratacion, filtroTerritorial, busquedaTexto, opcionesResponsableMap]);

  useEffect(() => {
    setPaginaActual(1);
  }, [vista, filtroEstado, filtroPrioridad, filtroResponsable, filtroContratacion, filtroTerritorial, busquedaTexto, lista.length]);

  const totalPaginas = Math.max(1, Math.ceil(listaFiltrada.length / PAGE_SIZE_SOLICITUDES));

  useEffect(() => {
    if (paginaActual > totalPaginas) setPaginaActual(totalPaginas);
  }, [paginaActual, totalPaginas]);

  const listaPaginaActual = useMemo(() => {
    const inicio = (paginaActual - 1) * PAGE_SIZE_SOLICITUDES;
    return listaFiltrada.slice(inicio, inicio + PAGE_SIZE_SOLICITUDES);
  }, [listaFiltrada, paginaActual]);

  // Permiso para exportar consolidado operacional a Excel (Fase 4 Req. #9)
  // Exclusivo para roles de gestión, auditoría y reportes. Solicitantes (P1) y Técnicos (P3/P4) NUNCA deben ver el botón.
  const esRolReportes = useMemo(() => {
    if (esSoloSolicitante) return false;

    const rolesAutorizados = [
      'SUPER_ADMIN',
      'ADMINISTRADOR_FUNCIONAL_INFRA',
      'ADMINISTRADOR_FUNCIONAL',
      'COORDINADOR_INFRAESTRUCTURA',
      'ADMIN_MODULO_INFRA',
      'CONSULTA_CALIDAD_INFRA',
      'GESTOR_MANTENIMIENTO',
    ];

    const tieneRolDirecto = rolesAutorizados.some((r) => rolesNorm.has(r));
    if (tieneRolDirecto) return true;

    // Si tiene vínculo de técnico operativo o rol técnico sin rol directivo, no puede exportar
    if (tieneVinculoTecnico || esRolTecnico(sesionUmi)) return false;

    // Permisos específicos exactos de reportes consolidados (sin incluir trazabilidad ni view_all)
    return hasPerm(sesionUmi, [
      'infraestructura.reporting.export_excel',
      'infraestructura.reportes.gestion',
      'infraestructura.reportes.consolidados',
    ]);
  }, [rolesNorm, sesionUmi, esSoloSolicitante, tieneVinculoTecnico]);

  const [exportandoExcel, setExportandoExcel] = useState(false);
  const [toastExport, setToastExport] = useState<{ tipo: 'ok' | 'err'; texto: string } | null>(null);
  const [mostrarModalCargaMasiva, setMostrarModalCargaMasiva] = useState(false);
  const [totalHistorico, setTotalHistorico] = useState<number | null>(null);

  useEffect(() => {
    if (!esRolReportes) return;
    let cancelado = false;
    infraestructuraService.getHistoricoEstadisticas()
      .then((res) => {
        if (!cancelado && res) setTotalHistorico(res.totalRegistros ?? 0);
      })
      .catch(() => {
        if (!cancelado) setTotalHistorico(0);
      });
    return () => { cancelado = true; };
  }, [esRolReportes, vista]);


  useEffect(() => {
    if (!toastExport) return;
    const t = setTimeout(() => setToastExport(null), 3500);
    return () => clearTimeout(t);
  }, [toastExport]);

  const exportarExcelOperacional = async () => {
    if (!esRolReportes || exportandoExcel) return;
    setExportandoExcel(true);
    try {
      const idsActuales = listaFiltrada.map((x) => x.idSolicitud).filter(Boolean);
      const blob = await infraestructuraService.descargarExcelConsolidadoOperacional({
        estado: filtroEstado !== 'TODOS' ? filtroEstado : undefined,
        prioridad: filtroPrioridad !== 'TODAS' ? filtroPrioridad : undefined,
        codigoTecnico: filtroResponsable !== 'TODOS' ? filtroResponsable : undefined,
        ids: idsActuales.length <= 500 && idsActuales.length > 0 ? idsActuales : undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const f = new Date().toISOString().slice(0, 10);
      a.download = `Consolidado_Operacional_Mantenimiento_ESAP_${f}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      setToastExport({ tipo: 'ok', texto: 'Consolidado operacional exportado a Excel exitosamente.' });
    } catch (err: any) {
      setToastExport({ tipo: 'err', texto: err?.message || 'Error al exportar consolidado operacional' });
    } finally {
      setExportandoExcel(false);
    }
  };

  const hayFiltrosActivos =
    filtroEstado !== 'TODOS' ||
    filtroPrioridad !== 'TODAS' ||
    filtroResponsable !== 'TODOS' ||
    filtroContratacion !== 'TODAS' ||
    filtroTerritorial !== 'TODAS' ||
    Boolean(busquedaTexto.trim());

  const toggleExpandir = (id: string) => {
    setExpandidos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderEvidencias = (evidencias: SolicitudEvidencia[] | undefined) => {
    if (!evidencias || evidencias.length === 0) return null;
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 pt-2">
        {evidencias.map((e) => {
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
                className="group relative block rounded-lg overflow-hidden border border-slate-200 bg-slate-50 aspect-square hover:ring-2 hover:ring-amber-400/60 transition-all"
                title={e.nombreOriginal}
              >
                <img
                  src={url}
                  alt={e.nombreOriginal}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  loading="lazy"
                />
                <div className="absolute bottom-0 left-0 right-0 px-1.5 py-1 bg-gradient-to-t from-black/70 to-transparent text-white text-[10px] font-semibold truncate">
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
              className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-amber-300 transition-all text-center"
              title={e.nombreOriginal}
            >
              <IconComp className={`w-8 h-8 ${esPdf ? 'text-rose-500' : 'text-slate-500'}`} />
              <div className="text-[10px] font-semibold text-slate-700 line-clamp-2 leading-tight w-full break-words">
                {e.nombreOriginal}
              </div>
              <div className="text-[9px] text-slate-400 flex items-center gap-1">
                <Download className="w-2.5 h-2.5" />
                {formatearTamano(e.tamanoBytes)}
              </div>
            </a>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="p-6 border-b border-slate-100 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-5 h-5 text-amber-600" />
              Solicitudes y Órdenes de Mantenimiento
            </h3>
            <p className="text-sm text-slate-500 mt-1">
              Seguimiento de intervenciones preventivas, correctivas y locativas — Unidad de Mantenimiento e Infraestructura
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors"
              >
                <Loader2 className="w-3.5 h-3.5" />
                Actualizar
              </button>
            )}
            {esRolReportes && (
              <>
                <button
                  type="button"
                  onClick={exportarExcelOperacional}
                  disabled={exportandoExcel || lista.length === 0}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50"
                  title="Fase 4 Req. #9: Exportar consolidado detallado con estructura Planner + datos ESAP"
                >
                  {exportandoExcel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  )}
                  <span>{exportandoExcel ? 'Generando…' : 'Exportar Excel'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeVista('historicoPlanner')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all shadow-sm active:scale-95 ${
                    vista === 'historicoPlanner'
                      ? 'border-sky-500 bg-sky-600 text-gray shadow-sky-600/20'
                      : 'border-sky-300 bg-sky-100 hover:bg-sky-100 text-gray'
                  }`}
                  title="Fase 4 Req. #10: Repositorio e Ingesta Histórica de Microsoft Planner / GLPI"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Carga Masiva (Histórico)</span>
                </button>
              </>

            )}
            {puedeRadicarLocal && (
              <button
                type="button"
                onClick={onNuevaSolicitud}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm shadow-amber-500/15 transition-all duration-200 active:scale-95"
              >
                <Plus className="w-4 h-4" />
                Nueva Solicitud
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-slate-100 pb-px">
          {puedeVerBandejaGeneral && (
            <button
              type="button"
              onClick={() => onChangeVista('todas')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-sm font-bold transition-all border-b-2 ${vista === 'todas'
                  ? 'border-amber-600 text-amber-700 bg-amber-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
                }`}
            >
              <Inbox className="w-4 h-4" />
              Bandeja UMI
              <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-700">
                {mantenimientos.length}
              </span>
            </button>
          )}
          {sesionUmi.userId && !esSoloTecnicoOperativo && (misSolicitudes.length > 0 || hasPerm(sesionUmi, 'infraestructura.solicitud.create')) && (
            <button
              type="button"
              onClick={() => onChangeVista('misSolicitudes')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-sm font-bold transition-all border-b-2 ${vista === 'misSolicitudes'
                  ? 'border-rose-600 text-rose-700 bg-rose-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
                }`}
            >
              <FolderKanban className="w-4 h-4" />
              Mis Solicitudes
              <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-700">
                {misSolicitudes.length}
              </span>
            </button>
          )}
          {puedeVerAsignadasMi && (
            <button
              type="button"
              onClick={() => onChangeVista('asignadasMi')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-sm font-bold transition-all border-b-2 ${vista === 'asignadasMi'
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
                }`}
            >
              <User className="w-4 h-4" />
              Asignadas a mí
              <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-700">
                {asignadasMi.length}
              </span>
            </button>
          )}
          {puedeVerRemitidasTI && (
            <button
              type="button"
              onClick={() => onChangeVista('remitidasTI')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-sm font-bold transition-all border-b-2 ${vista === 'remitidasTI'
                  ? 'border-sky-600 text-sky-700 bg-sky-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
                }`}
            >
              <GitBranch className="w-4 h-4" />
              Remitidas a TI
              <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-700">
                {remitidasTI.length}
              </span>
            </button>
          )}
          {esRolReportes && (
            <button
              type="button"
              onClick={() => onChangeVista('historicoPlanner')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-sm font-bold transition-all border-b-2 ${vista === 'historicoPlanner'
                  ? 'border-sky-600 text-sky-800 bg-sky-50/50'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
                }`}
            >
              <Database className="w-4 h-4 text-sky-600" />
              Histórico Planner / GLPI
              <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-sky-100 text-sky-800 font-bold">
                {totalHistorico !== null ? totalHistorico.toLocaleString('es-CO') : '...'}
              </span>
            </button>
          )}
        </div>
      </div>

      {vista === 'historicoPlanner' ? (
        <div className="p-6">
          <HistoricoMantenimientosExterno
            esRolReportes={esRolReportes}
            onTotalChange={(nuevoTotal) => setTotalHistorico(nuevoTotal)}
          />
        </div>
      ) : (
        <div className="p-6 space-y-4">
        {/* RF-INF-014: Banner Circuito de Emergencias Críticas */}
        {emergenciasPendientes.length > 0 && (
          <div className="rounded-2xl border-2 border-red-300 bg-red-50/95 p-4 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-red-950 animate-in fade-in">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-600 text-white shrink-0 shadow-xs">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-black text-sm uppercase tracking-wide text-red-900">
                    Circuito de Emergencias Críticas Activo
                  </h4>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-200 text-red-900 border border-red-300">
                    Prioridad Crítica
                  </span>
                </div>
                <p className="text-xs text-red-800 mt-1">
                  Hay <strong>{emergenciasPendientes.length}</strong> solicitud(es) con reporte de emergencia pendientes de acuse y confirmación formal por Coordinación GIM.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end md:self-center">
              <button
                type="button"
                onClick={() => setFiltroPrioridad('URGENTE')}
                className="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-red-600 text-white hover:bg-red-700 shadow-xs transition"
              >
                Filtrar Emergencias ({emergenciasPendientes.length})
              </button>
            </div>
          </div>
        )}

        {vistaLoading && lista.length === 0 && (
          <div className="py-12 text-center text-slate-400 text-sm">Cargando solicitudes...</div>
        )}
        {/* Banner de Bandeja Territorial Descentralizada */}
        {!ambitoTerritorial?.esCentral && ambitoTerritorial?.nombreTerritorial && (
          <div
            className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between p-3.5 sm:p-4 rounded-2xl border shadow-xs gap-3"
            style={{
              backgroundColor: '#fffbeb',
              borderColor: '#fde68a',
            }}
          >
            <div className="flex items-center gap-3.5">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shadow-xs shrink-0"
                style={{
                  backgroundColor: '#d97706',
                  color: '#ffffff',
                  boxShadow: '0 0 0 4px #fef3c7',
                }}
              >
                <MapPin className="w-5 h-5" style={{ color: '#ffffff' }} />
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h4 className="text-xs sm:text-sm font-bold tracking-tight" style={{ color: '#78350f' }}>
                    Bandeja Territorial Descentralizada
                  </h4>
                  <span
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border shadow-2xs"
                    style={{
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      borderColor: '#fcd34d',
                    }}
                  >
                    {ambitoTerritorial.nombreTerritorial}
                  </span>
                </div>
                <p className="text-xs mt-0.5 font-medium" style={{ color: '#92400e' }}>
                  Gestión y seguimiento de solicitudes circunscritas a las sedes y CETAPs de tu jurisdicción territorial.
                </p>
              </div>
            </div>
          </div>
        )}

        {!vistaLoading && lista.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 space-y-3">
            {/* EFDS-2373: Buscador libre de texto y radicado */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busquedaTexto}
                onChange={(e) => setBusquedaTexto(e.target.value)}
                placeholder="Buscar por radicado (ej: MNT-2026-0027), descripción, solicitante o sede..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-10 py-2 text-sm text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-amber-400 focus:ring-2 focus:ring-amber-100 transition"
              />
              {busquedaTexto && (
                <button
                  type="button"
                  onClick={() => setBusquedaTexto('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                  title="Borrar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-col lg:flex-row lg:items-end gap-3">
              <div className={`flex-1 grid grid-cols-1 sm:grid-cols-2 ${ambitoTerritorial?.esCentral ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3`}>
                <label className="block">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Estado</span>
                  <select
                    value={filtroEstado}
                    onChange={(e) => setFiltroEstado(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  >
                    <option value="TODOS">Todos los estados</option>
                    {catalogoEstado.map((it) => (
                      <option key={it.codigo} value={String(it.codigo || '').trim().toUpperCase()}>
                        {it.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Prioridad</span>
                  <select
                    value={filtroPrioridad}
                    onChange={(e) => setFiltroPrioridad(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  >
                    <option value="TODAS">Todas las prioridades</option>
                    {catalogoPrioridad.map((it) => (
                      <option key={it.codigo} value={String(it.codigo || '').trim().toUpperCase()}>
                        {it.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Responsable</span>
                  <select
                    value={filtroResponsable}
                    onChange={(e) => setFiltroResponsable(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  >
                    <option value="TODOS">Todos los responsables</option>
                    <option value="SIN_ASIGNAR">Sin asignar</option>
                    {opcionesResponsable.map((it) => (
                      <option key={it.value} value={it.value}>
                        {it.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Contratación</span>
                  <select
                    value={filtroContratacion}
                    onChange={(e) => setFiltroContratacion(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  >
                    <option value="TODAS">Todas las solicitudes</option>
                    <option value="REQUIERE_CONTRATACION">Requiere Contratación</option>
                    <option value="OBRA_MAYOR">Obra Mayor</option>
                    <option value="MENOR">Mantenimiento Menor</option>
                  </select>
                </label>
                {ambitoTerritorial?.esCentral && (
                  <label className="block">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Territorial</span>
                    <select
                      value={filtroTerritorial}
                      onChange={(e) => setFiltroTerritorial(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                    >
                      <option value="TODAS">Todas las DT</option>
                      {opcionesTerritoriales.map((it) => (
                        <option key={it.id} value={String(it.id)}>
                          {it.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="flex items-center justify-between lg:justify-end gap-2">
                <span className="text-xs text-slate-500">
                  Mostrando <strong className="text-slate-700">{listaPaginaActual.length}</strong> de <strong className="text-slate-700">{listaFiltrada.length}</strong>
                </span>
                {hayFiltrosActivos && (
                  <button
                    type="button"
                    onClick={() => {
                      setFiltroEstado('TODOS');
                      setFiltroPrioridad('TODAS');
                      setFiltroResponsable('TODOS');
                      setFiltroContratacion('TODAS');
                      setFiltroTerritorial('TODAS');
                      setBusquedaTexto('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {!vistaLoading && lista.length === 0 && (
          <div className="py-16 text-center space-y-3">
            <div className="inline-flex w-14 h-14 rounded-2xl bg-slate-100 items-center justify-center text-slate-400">
              <ListTodo className="w-7 h-7" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700">
                {vista === 'remitidasTI'
                  ? 'Aún no hay solicitudes remitidas a Tecnologías de la Información'
                  : vista === 'asignadasMi'
                    ? 'Aún no tienes solicitudes de mantenimiento asignadas'
                    : vista === 'misSolicitudes'
                      ? 'No has radicado solicitudes aún'
                      : 'No hay solicitudes de mantenimiento para la bandeja UMI'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {vista === 'remitidasTI'
                  ? 'Cuando radique una solicitud clasificada como TECNOLÓGICA, aparecerá aquí para seguimiento.'
                  : vista === 'asignadasMi'
                    ? 'Las solicitudes asignadas a tus códigos de técnico vinculados aparecerán aquí automáticamente.'
                    : vista === 'misSolicitudes'
                      ? 'Las solicitudes que radique aparecerán aquí automáticamente. Puede dar seguimiento a su estado.'
                      : 'Puede que la bandeja general esté vacía o no cuente con permiso para ver todas'}
              </p>
            </div>
            {(vista === 'todas' || vista === 'misSolicitudes' || !vista) && puedeRadicarLocal && (
              <button
                type="button"
                onClick={onNuevaSolicitud}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition-all active:scale-95 mt-2"
              >
                <Plus className="w-4 h-4" />
                Radicar primera solicitud
              </button>
            )}
          </div>
        )}
        {!vistaLoading && lista.length > 0 && listaFiltrada.length === 0 && (
          <div className="py-12 text-center space-y-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50">
            <p className="text-sm font-semibold text-slate-700">No hay solicitudes que coincidan con los filtros aplicados</p>
            <p className="text-xs text-slate-500">Ajusta estado, prioridad o el filtro de sin asignar para ampliar la búsqueda.</p>
          </div>
        )}

        {listaPaginaActual.map((m) => {
          const numEvidencias = (m.evidencias && m.evidencias.length) || 0;
          const expandido = !!expandidos[m.idSolicitud];
          const estadoRechazada = String(m.estado || '').toUpperCase() === 'RECHAZADA';
          const sla = clasificarSLA(m.fechaLimiteAtencion);
          const estadoFinalizado = ['CERRADA', 'COMPLETADA', 'CERRADA_SIN_ATENCION', 'CERRADA_SIN_RESPUESTA'].includes(String(m.estado || '').toUpperCase());
          const esVencida = !estadoFinalizado && !estadoRechazada && sla.clase === 'vencido';
          return (
            <div
              key={m.idSolicitud}
              className={`p-5 rounded-xl border transition-all flex flex-col gap-4 ${esVencida
                  ? 'bg-rose-50/50 border-rose-300 border-l-4 border-l-rose-600 hover:bg-rose-50 hover:border-rose-400 shadow-sm'
                  : estadoRechazada
                    ? 'bg-rose-50/80 border-rose-200 hover:bg-rose-50 hover:border-rose-300'
                    : 'bg-slate-50/40 border-slate-200/80 hover:bg-white hover:border-slate-300'
                }`}
            >
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 w-full">
                <div className="space-y-1.5 flex-1 w-full">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-mono font-bold text-xl bg-slate-200/80 text-slate-800 px-2 py-0.5 rounded inline-flex items-center gap-1.5">
                      {m.consecutivo}
                      {/* EFDS-1738 RF-INF-009 Badge mini calificación ⭐X/5 (OQ3 default SÍ) */}
                      {m.resultadoConformidad === 'CONFIRMADA' &&
                        m.calificacionServicio &&
                        m.calificacionServicio >= 1 &&
                        m.calificacionServicio <= 5 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 ring-1 ring-amber-200 text-amber-700" title={`Calificación del servicio: ${m.calificacionServicio}/5`}>
                            <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-400" strokeWidth={1.8} />
                            <span className="text-[10px] font-bold leading-none">{m.calificacionServicio}/5</span>
                          </span>
                        )}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full border ${clasePrioridad(m.prioridad || 'MEDIA')}`}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      Prioridad {m.prioridad || 'MEDIA'}
                    </span>
                    {/* RF-INF-014: Badges de Emergencia Crítica y Alerta 70% ANS */}
                    {m.esEmergenciaCritica && (
                      m.emergenciaConfirmada ? (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-emerald-100 text-emerald-800 border-emerald-300"
                          title={`Emergencia confirmada por ${m.emergenciaConfirmadaPor || 'Coordinación'}`}
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Emergencia Confirmada
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-red-600 text-white shadow-xs animate-pulse"
                          title="Emergencia crítica pendiente de confirmación formal por Coordinación GIM"
                        >
                          <AlertTriangle className="w-3 h-3 text-white" />
                          Emergencia Crítica
                        </span>
                      )
                    )}
                    {m.alerta70Emitida && !esVencida && sla.clase !== 'vencido' && !estadoFinalizado && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-amber-500 text-white shadow-xs"
                        title="Alerta preventiva: Solicitud en umbral del 70% de tiempo de atención - Requiere intervención antes de vencer"
                      >
                        <Clock className="w-3 h-3 text-white" />
                        Alerta 70% ANS
                      </span>
                    )}
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      {m.tipoMantenimiento}
                    </span>
                    {m.tipoMantenimiento === 'PREVENTIVO' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-sky-100 text-sky-800 border-sky-300">
                        <Clock className="w-3 h-3 text-sky-600" />
                        Preventivo {m.fechaProgramada ? `(Prog: ${m.fechaProgramada})` : ''}
                      </span>
                    )}
                    {m.clasificacionMantenimiento === 'MAYOR' && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border bg-purple-100 text-purple-800 border-purple-300">
                        Obra Mayor
                      </span>
                    )}
                    {m.requiereContratacion && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border bg-rose-100 text-rose-800 border-rose-300">
                        <ShoppingCart className="w-3 h-3" />
                        Requiere Contratación
                      </span>
                    )}
                    {m.tipoAtencion && (
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${m.tipoAtencion === 'TECNOLOGICA'
                          ? 'bg-sky-100 text-sky-700 border-sky-200'
                          : 'bg-amber-100 text-amber-800 border-amber-200'
                        }`}>
                        Atención {m.tipoAtencion}
                      </span>
                    )}
                    {(m.areaResponsableActual || '').toUpperCase() === 'TI' && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-sky-100 text-sky-800 border-sky-200">
                        Resp: TI
                      </span>
                    )}
                    {numEvidencias > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleExpandir(m.idSolicitud)}
                        className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border transition-all ${expandido
                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200'
                          }`}
                      >
                        <Paperclip className="w-3 h-3" />
                        {numEvidencias} adjunto{numEvidencias === 1 ? '' : 's'}
                        {expandido ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                  <h4 className={`text-sm font-bold leading-snug ${estadoRechazada
                      ? 'text-slate-500 line-through decoration-rose-400 decoration-2 decoration-slice'
                      : 'text-slate-900'
                    }`}>
                    {m.descripcion}
                  </h4>
                  {estadoRechazada && m.motivoRechazo && (
                    <div className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-white/70 px-2.5 py-1.5 text-[11px] text-rose-700 font-semibold leading-snug">
                      <ThumbsDown className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-500" />
                      <span className="line-through-none decoration-none no-underline">
                        Motivo rechazo: <strong className="font-black">{String(m.motivoRechazo).slice(0, 120)}</strong>
                        {String(m.motivoRechazo).length > 120 && '… (ver detalle)'}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <strong className="text-slate-700">{m.solicitanteNombre}</strong>
                    </span>
                    {m.nombreAreaSolicitante && (
                      <span>Área: <strong className="text-slate-700">{m.nombreAreaSolicitante}</strong></span>
                    )}
                    {(m.sede?.nombre || m.nombreUbicacionDisplay || m.cetapNombre) && (
                      <span>
                        Sede / CETAP:{' '}
                        <strong className="text-slate-700">
                          {m.nombreUbicacionDisplay || m.sede?.nombre || `CETAP ${m.cetapNombre}`}
                        </strong>
                      </span>
                    )}
                    {(m.piso || m.salon) && (
                      <span>
                        Ubicación:{' '}
                        <strong className="text-slate-700">
                          {[m.piso && `Piso ${m.piso}`, m.salon].filter(Boolean).join(', ')}
                        </strong>
                      </span>
                    )}
                    {m.responsableAsignado ? (
                      <span>Responsable: <strong className="text-slate-700">{m.responsableAsignado}</strong></span>
                    ) : ((m.areaResponsableActual || '').toUpperCase() === 'TI' || (m.tipoAtencion || '').toUpperCase() === 'TECNOLOGICA' || vista === 'remitidasTI') ? (
                      <span>Responsable: <strong className="text-sky-700">Oficina TI</strong></span>
                    ) : null}
                    {(m.fechaProgramada || m.fechaRadicacion) && (
                      <span className="flex items-center gap-1 text-slate-600">
                        <Clock className="w-3.5 h-3.5" />
                        {m.fechaProgramada
                          ? `Prog: ${m.fechaProgramada}`
                          : `Rad: ${new Date(m.fechaRadicacion || m.createdAt).toLocaleDateString()}`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end md:self-center w-full md:w-auto justify-end flex-wrap">
                  {(() => {
                    const coloresSLA: Record<string, string> = {
                      vencido: 'bg-red-600 text-white border-rose-700 font-black shadow-sm',
                      alerta: 'bg-amber-100 text-amber-800 border-amber-200',
                      ok: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                      sin: 'bg-slate-100 text-slate-600 border-slate-200',
                    };
                    const textoSLA =
                      sla.clase === 'vencido'
                        ? `Vencida ${sla.horasRestantes !== null ? `· ${Math.abs(Math.round(sla.horasRestantes))} h` : ''}`
                        : sla.clase === 'alerta'
                          ? 'Alerta'
                          : sla.clase === 'ok'
                            ? 'En plazo'
                            : 'SLA s/dato';
                    return (
                      <span
                        title={`SLA: ${sla.texto}${sla.horasRestantes !== null ? ` · ${sla.horasRestantes.toFixed(1)} h restantes` : ''}`}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${coloresSLA[sla.clase] || coloresSLA.sin}`}
                      >
                        <Clock className="w-2.5 h-2.5" />
                        {textoSLA}
                      </span>
                    );
                  })()}
                  {(() => {
                    const resp = m.responsableAsignado;
                    const esTI =
                      vista === 'remitidasTI' ||
                      (m.areaResponsableActual || '').toUpperCase() === 'TI' ||
                      (m.tipoAtencion || '').toUpperCase() === 'TECNOLOGICA' ||
                      String(m.estado || '').toUpperCase() === 'REMITIDA_TI';

                    if (esTI) {
                      return (
                        <span
                          title={resp ? `Responsable TI: ${resp}` : 'Solicitud canalizada y remitida a la Oficina de Tecnologías (TI)'}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-sky-50 text-sky-700 border-sky-200 max-w-[200px]"
                        >
                          <Monitor className="w-2.5 h-2.5 flex-shrink-0" />
                          <span className="truncate">{resp || 'Remitida a TI'}</span>
                        </span>
                      );
                    }
                    if (!resp) {
                      return (
                        <span
                          title="No hay técnico asignado aún"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-slate-100 text-slate-500 border-slate-200"
                        >
                          <User className="w-2.5 h-2.5" />
                          Sin asignar
                        </span>
                      );
                    }
                    return (
                      <span
                        title={`Asignado a: ${resp}`}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-indigo-50 text-indigo-700 border-indigo-200 max-w-[200px]"
                      >
                        <User className="w-2.5 h-2.5 flex-shrink-0" />
                        <span className="truncate">{resp}</span>
                      </span>
                    );
                  })()}
                  {String(m.estado || '').toUpperCase() === 'CERRADA_SIN_ATENCION' ? (
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-rose-50 text-rose-800 border-rose-300 shadow-sm"
                      title="Solicitud cerrada por falta de insumos sin alternativa viable de abastecimiento"
                    >
                      <PackageX className="w-3.5 h-3.5 text-rose-600" />
                      Cerrada por falta de insumos
                    </span>
                  ) : String(m.estado || '').toUpperCase() === 'CERRADA_SIN_RESPUESTA' ? (
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-slate-100 text-slate-700 border-slate-300 shadow-sm"
                      title="Solicitud cerrada automáticamente tras vencer el plazo de conformidad sin respuesta del usuario"
                    >
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      Cerrada – Sin respuesta
                    </span>
                  ) : String(m.estado || '').toUpperCase() === 'ESCALADA_GIM' ? (
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-purple-100 text-purple-900 border-purple-300 shadow-sm"
                      title="Requerimiento de gran envergadura escalado formalmente al Coordinador GIM (RF-INF-012)"
                    >
                      <Siren className="w-3.5 h-3.5 text-purple-700" />
                      Escalada Coordinación GIM
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${claseEstado(m.estado)}`}
                    >
                      {iconoEstado(m.estado, 14)}
                      {m.estado || 'RECIBIDA'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onGestionar?.(m.idSolicitud)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all active:scale-95 ${onGestionar
                        ? 'border-slate-200 hover:bg-slate-100 hover:border-amber-300 hover:text-amber-800 text-slate-700'
                        : 'border-slate-100 text-slate-300 cursor-not-allowed bg-slate-50'
                      }`}
                    disabled={!onGestionar}
                  >
                    Gestionar
                  </button>
                </div>
              </div>
              {expandido && numEvidencias > 0 && (
                <div className="border-t border-slate-200/60 pt-3 mt-0">
                  {renderEvidencias(m.evidencias)}
                </div>
              )}
            </div>
          );
        })}
        {!vistaLoading && listaFiltrada.length > PAGE_SIZE_SOLICITUDES && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500">
              Página <strong className="text-slate-700">{paginaActual}</strong> de <strong className="text-slate-700">{totalPaginas}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaginaActual((prev) => Math.max(1, prev - 1))}
                disabled={paginaActual === 1}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setPaginaActual((prev) => Math.min(totalPaginas, prev + 1))}
                disabled={paginaActual >= totalPaginas}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {toastExport && (
        <div
          className={`fixed top-4 right-4 z-[99] max-w-sm px-4 py-3 rounded-xl text-xs font-bold border shadow-xl flex items-center gap-2 animate-in slide-in-from-top ${
            toastExport.tipo === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900 shadow-emerald-500/10'
              : 'bg-rose-50 border-rose-300 text-rose-900 shadow-rose-500/10'
          }`}
        >
          <span>{toastExport.tipo === 'ok' ? '✅' : '❌'}</span>
          <span>{toastExport.texto}</span>
        </div>
      )}

      {/* Modal Informativo: Carga Masiva Histórico (Req. #10) */}
      {mostrarModalCargaMasiva && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-sky-700 via-sky-800 to-indigo-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl backdrop-blur-md">
                  <UploadCloud className="w-5 h-5 text-sky-200" />
                </div>
                <div>
                  <h4 className="font-bold text-base leading-tight">Carga Masiva Histórica (Planner / GLPI)</h4>
                  <p className="text-xs text-sky-200 mt-0.5">Fase 4 · Requerimiento #10 — Unidad de Mantenimiento e Infraestructura</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalCargaMasiva(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-100 flex items-start gap-3">
                <Info className="w-5 h-5 text-sky-600 mt-0.5 flex-shrink-0" />
                <div className="text-xs text-sky-900 leading-relaxed">
                  <p className="font-bold mb-1">Módulo en Preparación Técnica</p>
                  Este apartado está destinado a la ingesta y migración masiva de mantenimientos históricos ejecutados en <strong>Microsoft Planner</strong> y <strong>GLPI</strong>.
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <h5 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Database className="w-4 h-4 text-sky-600" />
                  Estado del Esquema y Datos de Referencia:
                </h5>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>Se completó el análisis de la plantilla institucional <code>Mantenimientos_Infraestructura_2026.xlsx</code> (1.107 registros del 2026).</li>
                  <li>Las 12 columnas base (Tarea, Depósito, Estado, Asignado a, Creado por, Fechas de creación/inicio/vencimiento/finalización) ya están mapeadas con el modelo del sistema.</li>
                  <li>
                    <span className="font-semibold text-amber-700">Pendiente:</span> En espera de los acuerdos de la reunión de estandarización de <strong>Sedes y Territoriales (Req. #8)</strong> para definir la asignación territorial definitiva de cada registro antes de ejecutar la importación en base de datos.
                  </li>
                </ul>
              </div>

              {/* Zona Mockup / Dropzone deshabilitado */}
              <div className="p-6 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 flex flex-col items-center justify-center text-center">
                <UploadCloud className="w-10 h-10 text-slate-400 mb-2" />
                <p className="text-xs font-semibold text-slate-700">Área de Importación Masiva</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Formatos compatibles: .xlsx, .xls, .csv</p>
                <span className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  <Clock className="w-3 h-3" /> En espera de definición de Sedes (Req. #8)
                </span>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setMostrarModalCargaMasiva(false)}
                className="px-4 py-2 rounded-xl bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold transition-all"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

