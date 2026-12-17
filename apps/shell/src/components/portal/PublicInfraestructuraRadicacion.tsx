/**
 * Portal Público: Radicación de Solicitudes de Mantenimiento e Infraestructura UMI
 *
 * Permite radicar solicitudes de mantenimiento físico/locativo o tecnológico (TIC)
 * sin necesidad de iniciar sesión, solicitando adicionalmente el nombre completo
 * y el correo institucional ESAP (@esap.edu.co) del solicitante.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileText,
  Film,
  Globe,
  ImagePlus,
  Info,
  Layers,
  Link2,
  Loader2,
  Mail,
  MapPin,
  Monitor,
  Paperclip,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  UploadCloud,
  User,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { PublicNavbar } from './PublicNavbar';
import {
  BloquePublico,
  CatalogoItemPublico,
  DependenciaPublica,
  DireccionTerritorialPublica,
  EspacioPublico,
  EvidenciaPublicaSubida,
  infraestructuraPublicService,
  RadicarSolicitudPublicaPayload,
  SedePublica,
  SolicitudPublicaRadicada,
} from '../../services/api/infraestructuraPublic.service';

interface PublicInfraestructuraRadicacionProps {
  onBack: () => void;
  onLoginClick?: () => void;
}

interface ArchivoPendiente {
  localId: string;
  file: File;
  progreso: number;
  evidencia?: EvidenciaPublicaSubida;
  error?: string;
  preview?: string;
}

const ARCHIVO_EVIDENCIA_ACEPTADO =
  /^(image\/(png|jpe?g|gif|webp|heic|heif)|application\/pdf|video\/(mp4|webm|quicktime|x-m4v|x-msvideo|mpeg))$/i;
const EXTENSION_EVIDENCIA_ACEPTADA =
  /\.(png|jpe?g|gif|webp|heic|heif|pdf|mp4|webm|mov|m4v|avi|mpeg)$/i;
const MAX_TAMANO_EVIDENCIA_BYTES = 20 * 1024 * 1024;
const MAX_ARCHIVOS_PUBLICOS = 5;
const EMAIL_ESAP_REGEX = /^[a-zA-Z0-9._%+-]+@esap\.edu\.co$/i;
const NOMBRE_SOLICITANTE_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s.'-]+$/;

const ES_IMAGEN = (mime?: string) => !!mime && /^image\//i.test(mime);
const ES_VIDEO = (mime?: string) => !!mime && /^video\//i.test(mime);

const TIPOS_MANTENIMIENTO_FALLBACK: CatalogoItemPublico[] = [
  { idCatalogo: -1, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'CORRECTIVO', nombre: 'Correctivo', orden: 1, isActivo: true },
  { idCatalogo: -2, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'PREVENTIVO', nombre: 'Preventivo', orden: 2, isActivo: true },
  { idCatalogo: -3, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'LOCATIVO', nombre: 'Locativo / Obra Menor', orden: 3, isActivo: true },
];

const PRIORIDADES_FALLBACK: CatalogoItemPublico[] = [
  { idCatalogo: -11, catalogo: 'PRIORIDAD', codigo: 'BAJA', nombre: 'Baja', orden: 1, isActivo: true },
  { idCatalogo: -12, catalogo: 'PRIORIDAD', codigo: 'MEDIA', nombre: 'Media', orden: 2, isActivo: true },
  { idCatalogo: -13, catalogo: 'PRIORIDAD', codigo: 'ALTA', nombre: 'Alta', orden: 3, isActivo: true },
  { idCatalogo: -14, catalogo: 'PRIORIDAD', codigo: 'URGENTE', nombre: 'Urgente / Emergencia', orden: 4, isActivo: true },
];

const formatearTamano = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const getHoyIso = () => new Date().toISOString().split('T')[0];

const getMax15DiasIso = () => {
  const d = new Date();
  d.setDate(d.getDate() + 15);
  return d.toISOString().split('T')[0];
};

export function PublicInfraestructuraRadicacion({
  onBack,
  onLoginClick,
}: PublicInfraestructuraRadicacionProps) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Catálogos
  const [sedesAlcance, setSedesAlcance] = useState<SedePublica[]>([]);
  const [cargandoSedes, setCargandoSedes] = useState<boolean>(true);
  const [catalogoTM, setCatalogoTM] = useState<CatalogoItemPublico[]>([]);
  const [catalogoPR, setCatalogoPR] = useState<CatalogoItemPublico[]>([]);
  const [catalogoCS, setCatalogoCS] = useState<CatalogoItemPublico[]>([]);
  const [cargandoCatalogos, setCargandoCatalogos] = useState<boolean>(true);
  const [dependencias, setDependencias] = useState<DependenciaPublica[]>([]);
  const [cargandoDependencias, setCargandoDependencias] = useState<boolean>(true);

  // Identificación solicitante público
  const [solicitanteNombre, setSolicitanteNombre] = useState<string>('');
  const [solicitanteEmail, setSolicitanteEmail] = useState<string>('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState<string>('');

  // Campos de la solicitud (paridad con NuevaSolicitudForm)
  const [tipoAtencion, setTipoAtencion] = useState<'FISICA' | 'TECNOLOGICA' | ''>('');
  const [ambitoUbicacion, setAmbitoUbicacion] = useState<'CENTRAL' | 'TERRITORIAL'>('CENTRAL');
  const [direccionesTerritoriales, setDireccionesTerritoriales] = useState<DireccionTerritorialPublica[]>([]);
  const [idDireccionTerritorial, setIdDireccionTerritorial] = useState<string>('');
  const [idCetap, setIdCetap] = useState<string>('');
  const [bloquesCetap, setBloquesCetap] = useState<BloquePublico[]>([]);
  const [cargandoBloquesCetap, setCargandoBloquesCetap] = useState<boolean>(false);
  const [ubicacionAdicionalTexto, setUbicacionAdicionalTexto] = useState<string>('');
  const [idSede, setIdSede] = useState<string>('');
  const [idBloque, setIdBloque] = useState<string>('');
  const [idEspacio, setIdEspacio] = useState<string>('');
  const [ubicacionManual, setUbicacionManual] = useState<boolean>(false);
  const [espaciosDelBloque, setEspaciosDelBloque] = useState<EspacioPublico[]>([]);
  const [cargandoEspacios, setCargandoEspacios] = useState<boolean>(false);

  const [nombreAreaSolicitante, setNombreAreaSolicitante] = useState<string>('');
  const [piso, setPiso] = useState<string>('');
  const [salon, setSalon] = useState<string>('');
  const [ubicacionDetalle, setUbicacionDetalle] = useState<string>('');
  const [tipoMantenimiento, setTipoMantenimiento] = useState<string>('CORRECTIVO');
  const [fechaProgramada, setFechaProgramada] = useState<string>('');
  const [idCategoria, setIdCategoria] = useState<number | undefined>(undefined);
  const [idSubcategoria, setIdSubcategoria] = useState<number | undefined>(undefined);
  const [prioridad, setPrioridad] = useState<string>('MEDIA');
  const [descripcion, setDescripcion] = useState<string>('');

  // Bien asignado a funcionario
  const [esBienAsignadoFuncionario, setEsBienAsignadoFuncionario] = useState<boolean>(false);
  const [nombreFuncionarioBienAsignado, setNombreFuncionarioBienAsignado] = useState<string>('');
  const [placaInventarioBien, setPlacaInventarioBien] = useState<string>('');
  const [soporteBienAsignadoUrl, setSoporteBienAsignadoUrl] = useState<string>('');
  const [archivoSoporteBien, setArchivoSoporteBien] = useState<File | null>(null);

  // Evidencias
  const [archivos, setArchivos] = useState<ArchivoPendiente[]>([]);
  const [arrastrando, setArrastrando] = useState<boolean>(false);
  const [subeFiles, setSubeFiles] = useState<boolean>(false);

  // Estado de envío y resultado
  const [enviando, setEnviando] = useState<boolean>(false);
  const [errorMensaje, setErrorMensaje] = useState<string>('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [solicitudRadicada, setSolicitudRadicada] = useState<SolicitudPublicaRadicada | null>(null);
  const [resumenUbicacionRadicada, setResumenUbicacionRadicada] = useState<string>('');

  // Refs para scroll al primer error
  const inputFileRef = useRef<HTMLInputElement>(null);
  const nombreRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const tipoAtencionRef = useRef<HTMLButtonElement>(null);
  const territorialRef = useRef<HTMLSelectElement>(null);
  const cetapRef = useRef<HTMLSelectElement>(null);
  const sedeRef = useRef<HTMLSelectElement>(null);
  const areaSolicitanteRef = useRef<HTMLSelectElement>(null);
  const bloqueRef = useRef<HTMLSelectElement>(null);
  const espacioRef = useRef<HTMLSelectElement>(null);
  const pisoRef = useRef<HTMLInputElement>(null);
  const salonRef = useRef<HTMLInputElement>(null);
  const tipoMantenimientoRef = useRef<HTMLSelectElement>(null);
  const fechaProgramadaRef = useRef<HTMLInputElement>(null);
  const categoriaRef = useRef<HTMLSelectElement>(null);
  const funcionarioRef = useRef<HTMLInputElement>(null);
  const placaRef = useRef<HTMLInputElement>(null);
  const descripcionRef = useRef<HTMLTextAreaElement>(null);

  // Carga inicial de catálogos públicos
  useEffect(() => {
    (async () => {
      try {
        setCargandoSedes(true);
        setCargandoCatalogos(true);
        setCargandoDependencias(true);
        const [listadoSedes, tm, pr, cs, deps, terrData] = await Promise.all([
          infraestructuraPublicService.getSedesAlcanceUMI(),
          infraestructuraPublicService.getCatalogo('TIPO_MANTENIMIENTO'),
          infraestructuraPublicService.getCatalogo('PRIORIDAD'),
          infraestructuraPublicService.getCatalogo('CATEGORIA_SERVICIO'),
          infraestructuraPublicService.getDependenciasCatalogo(),
          infraestructuraPublicService.getTerritorialesConCetaps(),
        ]);
        setSedesAlcance(listadoSedes);
        if (terrData && Array.isArray(terrData.direccionesTerritoriales)) {
          setDireccionesTerritoriales(terrData.direccionesTerritoriales);
        }
        setCatalogoCS(cs);
        setDependencias(deps);
        if (listadoSedes.length === 1) {
          setIdSede(listadoSedes[0].idSede);
        }
        if (tm.length > 0) {
          const defaultTM = tm.find((x) => x.codigo === 'CORRECTIVO') ?? tm[0];
          setCatalogoTM(tm);
          setTipoMantenimiento(defaultTM.codigo);
        } else {
          setCatalogoTM(TIPOS_MANTENIMIENTO_FALLBACK);
          setTipoMantenimiento('CORRECTIVO');
        }
        if (pr.length > 0) {
          const defaultPR = pr.find((x) => x.codigo === 'MEDIA') ?? pr[0];
          setCatalogoPR(pr);
          setPrioridad(defaultPR.codigo);
        } else {
          setCatalogoPR(PRIORIDADES_FALLBACK);
          setPrioridad('MEDIA');
        }
      } catch (err) {
        console.error('Error cargando catálogos públicos UMI:', err);
        setCatalogoTM(TIPOS_MANTENIMIENTO_FALLBACK);
        setCatalogoPR(PRIORIDADES_FALLBACK);
      } finally {
        setCargandoSedes(false);
        setCargandoCatalogos(false);
        setCargandoDependencias(false);
      }
    })();
  }, []);

  const territorialSeleccionada = useMemo(() => {
    return direccionesTerritoriales.find((t) => String(t.id) === String(idDireccionTerritorial)) ?? null;
  }, [direccionesTerritoriales, idDireccionTerritorial]);

  const cetapsDisponibles = useMemo(() => {
    return territorialSeleccionada?.cetaps ?? [];
  }, [territorialSeleccionada]);

  const cetapSeleccionado = useMemo(() => {
    return cetapsDisponibles.find((c) => String(c.id) === String(idCetap)) ?? null;
  }, [cetapsDisponibles, idCetap]);

  const cetapTieneBloques = useMemo(() => {
    return Number(cetapSeleccionado?.total_bloques) > 0;
  }, [cetapSeleccionado]);

  const sedeSeleccionada = useMemo(
    () => sedesAlcance.find((s) => s.idSede === idSede) ?? null,
    [sedesAlcance, idSede],
  );

  const bloquesDisponibles: BloquePublico[] = useMemo(() => {
    if (ambitoUbicacion === 'TERRITORIAL') {
      return bloquesCetap;
    }
    return (sedeSeleccionada?.bloques ?? []).filter((b) => b.isActivo !== false);
  }, [ambitoUbicacion, bloquesCetap, sedeSeleccionada]);

  const espacioSeleccionado = useMemo(
    () => espaciosDelBloque.find((e) => e.idEspacio === idEspacio) ?? null,
    [espaciosDelBloque, idEspacio],
  );

  // Dependencias filtradas por ámbito geográfico (Central vs Territorial/CETAP)
  const dependenciasFiltradas = useMemo<DependenciaPublica[]>(() => {
    if (ambitoUbicacion === 'CENTRAL') {
      const centrales = dependencias.filter(
        (d) => !d.sedeCodigo || !d.sedeCodigo.toUpperCase().startsWith('TERR-'),
      );
      if (!idSede) {
        return centrales.length > 0 ? centrales : dependencias;
      }
      const porSede = centrales.filter(
        (d) =>
          d.sedeUmiId === idSede ||
          (d.sedeUmiId == null && (d.idSede == null || String(d.idSede) === '1')),
      );
      return porSede.length > 0 ? porSede : centrales;
    }

    if (!idDireccionTerritorial) {
      return [];
    }

    const dt = territorialSeleccionada;
    const nombreDT = dt?.nombre ? dt.nombre.trim() : `Territorial ${idDireccionTerritorial}`;
    const codigoDT = dt?.codigo ? dt.codigo.trim() : `DT-${idDireccionTerritorial}`;

    const correspondientesEnCatalogo = dependencias.filter((d) => {
      const nom = (d.nomDependencia || '').toLowerCase();
      const cod = (d.codDependencia || '').toLowerCase();
      const dtNom = nombreDT.toLowerCase();
      const dtCod = codigoDT.toLowerCase();
      return (
        nom.includes(dtNom) ||
        (dtCod.length > 2 && cod.includes(dtCod)) ||
        (d.sedeNombre && d.sedeNombre.toLowerCase().includes(dtNom))
      );
    });

    if (correspondientesEnCatalogo.length > 0) {
      return correspondientesEnCatalogo;
    }

    const dtNum = Number(idDireccionTerritorial) || 1;
    const depsTerritoriales: DependenciaPublica[] = [
      {
        idDependencia: 900000 + dtNum * 10 + 1,
        codDependencia: `DEP-${codigoDT}-DIR`,
        nomDependencia: `Dirección Territorial ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + dtNum * 10 + 2,
        codDependencia: `DEP-${codigoDT}-ADM`,
        nomDependencia: `Coordinación Administrativa y Financiera - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + dtNum * 10 + 3,
        codDependencia: `DEP-${codigoDT}-ACAD`,
        nomDependencia: `Coordinación Académica - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + dtNum * 10 + 4,
        codDependencia: `DEP-${codigoDT}-CAP`,
        nomDependencia: `Coordinación de Capacitación - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + dtNum * 10 + 5,
        codDependencia: `DEP-${codigoDT}-BIE`,
        nomDependencia: `Bienestar Institucional - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + dtNum * 10 + 6,
        codDependencia: `DEP-${codigoDT}-INF`,
        nomDependencia: `Servicios Generales e Infraestructura - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
    ];

    if (cetapSeleccionado) {
      const cetapCod = cetapSeleccionado.codigo || `CETAP-${cetapSeleccionado.id}`;
      depsTerritoriales.unshift({
        idDependencia: 950000 + (Number(cetapSeleccionado.id) || 1),
        codDependencia: `DEP-${cetapCod}`,
        nomDependencia: `Coordinación CETAP ${cetapSeleccionado.nombre} - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `CETAP ${cetapSeleccionado.nombre}`,
      });
    }

    return depsTerritoriales;
  }, [
    ambitoUbicacion,
    idSede,
    dependencias,
    idDireccionTerritorial,
    territorialSeleccionada,
    cetapSeleccionado,
  ]);

  // Cargar bloques al cambiar CETAP
  useEffect(() => {
    if (ambitoUbicacion !== 'TERRITORIAL') return;
    setIdBloque('');
    setIdEspacio('');
    setEspaciosDelBloque([]);
    if (!idCetap) {
      setBloquesCetap([]);
      return;
    }
    const cetapObj = cetapsDisponibles.find((c) => String(c.id) === String(idCetap));
    if (Number(cetapObj?.total_bloques) > 0) {
      setCargandoBloquesCetap(true);
      setUbicacionManual(false);
      infraestructuraPublicService
        .getBloquesPorCetap(idCetap)
        .then((blqs) => {
          setBloquesCetap(blqs);
          if (blqs.length === 1) {
            setIdBloque(blqs[0].idBloque);
          }
        })
        .finally(() => setCargandoBloquesCetap(false));
    } else {
      setBloquesCetap([]);
      setUbicacionManual(true);
      setPiso('1');
      setSalon('Sede General');
    }
  }, [idCetap, ambitoUbicacion, cetapsDisponibles]);

  // Al cambiar sede central, resetear bloque/espacio
  useEffect(() => {
    if (ambitoUbicacion !== 'CENTRAL') return;
    setIdBloque('');
    setIdEspacio('');
    setEspaciosDelBloque([]);
    if (!ubicacionManual) {
      setPiso('');
      setSalon('');
    }
  }, [idSede, ambitoUbicacion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cargar espacios al elegir bloque
  useEffect(() => {
    if (!idBloque || ubicacionManual) {
      setEspaciosDelBloque([]);
      setIdEspacio('');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setCargandoEspacios(true);
        const lista = await infraestructuraPublicService.getEspaciosPorBloque(idBloque);
        if (!cancelled) {
          const activos = lista.filter((e) => e.isActivo !== false);
          setEspaciosDelBloque(activos);
          setIdEspacio('');
        }
      } finally {
        if (!cancelled) setCargandoEspacios(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [idBloque, ubicacionManual]);

  // Autollenar piso / salón al seleccionar espacio físico
  useEffect(() => {
    if (ubicacionManual || !espacioSeleccionado) return;
    const p = espacioSeleccionado.piso;
    setPiso(p === 0 ? 'PB' : String(p));
    setSalon(espacioSeleccionado.nombre || espacioSeleccionado.codigo || '');
  }, [espacioSeleccionado, ubicacionManual]);

  const listaTM = catalogoTM.length > 0 ? catalogoTM : TIPOS_MANTENIMIENTO_FALLBACK;
  const listaPR = catalogoPR.length > 0 ? catalogoPR : PRIORIDADES_FALLBACK;

  const categoriasPrincipales = useMemo(
    () =>
      catalogoCS
        .filter((c) => c.metadata?.tipo === 'CATEGORIA_PRINCIPAL')
        .sort((a, b) => a.orden - b.orden),
    [catalogoCS],
  );

  const subcategorias = useMemo(() => {
    if (!Number.isInteger(idCategoria) || !idCategoria) return [];
    const catPadre = catalogoCS.find((c) => c.idCatalogo === idCategoria);
    const parentCodigo = catPadre?.codigo;
    if (!parentCodigo) return [];
    return catalogoCS
      .filter((c) => c.metadata?.parentCodigo === parentCodigo && c.metadata?.tipo === 'SUBCATEGORIA')
      .sort((a, b) => a.orden - b.orden);
  }, [idCategoria, catalogoCS]);

  const validar = (): boolean => {
    const nuevosErrores: Record<string, string> = {};
    const nombreLimpio = solicitanteNombre.trim().replace(/\s+/g, ' ');
    const emailLimpio = solicitanteEmail.trim().toLowerCase();

    if (!nombreLimpio) {
      nuevosErrores.solicitanteNombre = 'Ingrese su nombre completo';
    } else if (nombreLimpio.length < 5) {
      nuevosErrores.solicitanteNombre = 'El nombre completo debe tener mínimo 5 caracteres';
    } else if (!NOMBRE_SOLICITANTE_REGEX.test(nombreLimpio)) {
      nuevosErrores.solicitanteNombre = 'El nombre solo puede contener letras y espacios';
    }

    if (!emailLimpio) {
      nuevosErrores.solicitanteEmail = 'Ingrese su correo institucional ESAP';
    } else if (!EMAIL_ESAP_REGEX.test(emailLimpio)) {
      nuevosErrores.solicitanteEmail = 'Debe usar un correo institucional válido (@esap.edu.co)';
    }

    if (!tipoAtencion) {
      nuevosErrores.tipoAtencion = 'Seleccione el tipo de atención (Física o Tecnológica)';
    }

    if (ambitoUbicacion === 'CENTRAL') {
      if (!idSede) nuevosErrores.idSede = 'Seleccione la sede de Nivel Central';
      if (ubicacionManual) {
        if (!piso.trim()) nuevosErrores.piso = 'Ingrese el piso';
        if (!salon.trim()) nuevosErrores.salon = 'Ingrese el salón, oficina o ubicación';
      } else {
        if (!idBloque) nuevosErrores.idBloque = 'Seleccione el bloque o edificio';
        if (!idEspacio) nuevosErrores.idEspacio = 'Seleccione el espacio físico';
      }
    } else {
      if (!idDireccionTerritorial) {
        nuevosErrores.idDireccionTerritorial = 'Seleccione la Dirección Territorial';
      }
      if (!idCetap) nuevosErrores.idCetap = 'Seleccione el CETAP municipal';
      if (cetapTieneBloques && !ubicacionManual) {
        if (!idBloque) nuevosErrores.idBloque = 'Seleccione el bloque o edificio del CETAP';
        if (!idEspacio) nuevosErrores.idEspacio = 'Seleccione el espacio físico';
      } else {
        if (!salon.trim()) nuevosErrores.salon = 'Indique el espacio o ubicación específica';
      }
    }

    if (!nombreAreaSolicitante.trim() || nombreAreaSolicitante.trim().length < 3) {
      nuevosErrores.nombreAreaSolicitante = 'Seleccione el área o dependencia solicitante';
    }

    if (!tipoMantenimiento) {
      nuevosErrores.tipoMantenimiento = 'Seleccione un tipo de mantenimiento';
    }

    if (tipoMantenimiento === 'PREVENTIVO') {
      const hoyStr = getHoyIso();
      const max15Str = getMax15DiasIso();
      if (!fechaProgramada) {
        nuevosErrores.fechaProgramada =
          'La fecha programada es obligatoria para mantenimiento preventivo (máx. 15 días a futuro)';
      } else if (fechaProgramada < hoyStr) {
        nuevosErrores.fechaProgramada = 'La fecha programada no puede ser anterior a hoy';
      } else if (fechaProgramada > max15Str) {
        nuevosErrores.fechaProgramada = `La fecha no puede superar los 15 días calendario (${max15Str})`;
      }
    }

    if (tipoAtencion !== 'TECNOLOGICA' && !Number.isInteger(idCategoria)) {
      nuevosErrores.idCategoria = 'Seleccione una categoría de servicio para atención física';
    }

    if (esBienAsignadoFuncionario) {
      if (!nombreFuncionarioBienAsignado.trim() || nombreFuncionarioBienAsignado.trim().length < 3) {
        nuevosErrores.nombreFuncionarioBienAsignado = 'Ingrese el nombre del funcionario custodio del bien';
      }
      if (!placaInventarioBien.trim() || placaInventarioBien.trim().length < 2) {
        nuevosErrores.placaInventarioBien = 'Ingrese la placa de inventario o serial del bien';
      }
    }

    if (!descripcion.trim() || descripcion.trim().length < 10) {
      nuevosErrores.descripcion = 'Describa el problema o requerimiento con mínimo 10 caracteres';
    }

    setErrores(nuevosErrores);

    if (Object.keys(nuevosErrores).length > 0) {
      const ordenCampos = [
        'solicitanteNombre',
        'solicitanteEmail',
        'tipoAtencion',
        'idSede',
        'idDireccionTerritorial',
        'idCetap',
        'nombreAreaSolicitante',
        'idBloque',
        'idEspacio',
        'piso',
        'salon',
        'tipoMantenimiento',
        'fechaProgramada',
        'idCategoria',
        'nombreFuncionarioBienAsignado',
        'placaInventarioBien',
        'descripcion',
      ];
      const primerCampo = ordenCampos.find((c) => !!nuevosErrores[c]);
      const refs: Record<string, React.RefObject<HTMLElement | null>> = {
        solicitanteNombre: nombreRef,
        solicitanteEmail: emailRef,
        tipoAtencion: tipoAtencionRef,
        idSede: sedeRef,
        idDireccionTerritorial: territorialRef,
        idCetap: cetapRef,
        nombreAreaSolicitante: areaSolicitanteRef,
        idBloque: bloqueRef,
        idEspacio: espacioRef,
        piso: pisoRef,
        salon: salonRef,
        tipoMantenimiento: tipoMantenimientoRef,
        fechaProgramada: fechaProgramadaRef,
        idCategoria: categoriaRef,
        nombreFuncionarioBienAsignado: funcionarioRef,
        placaInventarioBien: placaRef,
        descripcion: descripcionRef,
      };
      const objetivo = primerCampo ? refs[primerCampo]?.current : null;
      if (objetivo) {
        window.setTimeout(() => {
          objetivo.scrollIntoView({ behavior: 'smooth', block: 'center' });
          objetivo.focus();
        }, 0);
      }
      return false;
    }

    return true;
  };

  const agregarFiles = (list: FileList | File[]) => {
    const actuales = archivos.length;
    const cupoDisponible = MAX_ARCHIVOS_PUBLICOS - actuales;
    if (cupoDisponible <= 0) {
      setErrorMensaje(`Se permite un máximo de ${MAX_ARCHIVOS_PUBLICOS} archivos de evidencia por radicación.`);
      return;
    }

    const candidatos = Array.from(list).slice(0, cupoDisponible);
    const validos = candidatos.filter((f) => {
      const permitido =
        ARCHIVO_EVIDENCIA_ACEPTADO.test(f.type) || EXTENSION_EVIDENCIA_ACEPTADA.test(f.name);
      if (!permitido) {
        setErrorMensaje(
          `Archivo "${f.name}" no permitido. Solo imágenes, videos MP4/WEBM/MOV o PDF, hasta 20MB.`,
        );
        return false;
      }
      if (f.size > MAX_TAMANO_EVIDENCIA_BYTES) {
        setErrorMensaje(`El archivo "${f.name}" excede el límite de 20MB.`);
        return false;
      }
      return true;
    });

    const pendientes: ArchivoPendiente[] = validos.map((f) => ({
      localId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      file: f,
      progreso: 0,
      preview: ES_IMAGEN(f.type) || ES_VIDEO(f.type) ? URL.createObjectURL(f) : undefined,
    }));

    setArchivos((prev) => [...prev, ...pendientes]);
  };

  const removerArchivo = (localId: string) => {
    setArchivos((prev) => {
      const found = prev.find((x) => x.localId === localId);
      if (found?.preview) URL.revokeObjectURL(found.preview);
      return prev.filter((x) => x.localId !== localId);
    });
  };

  const subirArchivos = async (): Promise<EvidenciaPublicaSubida[]> => {
    if (archivos.length === 0) return [];
    setSubeFiles(true);
    try {
      const resultados: EvidenciaPublicaSubida[] = [];
      for (let i = 0; i < archivos.length; i++) {
        const a = archivos[i];
        if (a.evidencia) {
          resultados.push(a.evidencia);
          continue;
        }
        try {
          const uploaded = await infraestructuraPublicService.uploadEvidencia(a.file, {
            orden: i + 1,
            notas: 'radicacion_publica',
            onProgress: (p) => {
              setArchivos((prev) =>
                prev.map((x) => (x.localId === a.localId ? { ...x, progreso: p } : x)),
              );
            },
          });
          setArchivos((prev) =>
            prev.map((x) =>
              x.localId === a.localId ? { ...x, progreso: 100, evidencia: uploaded, error: undefined } : x,
            ),
          );
          resultados.push(uploaded);
        } catch (err: any) {
          const msg = err?.message || 'Error subiendo archivo';
          setArchivos((prev) =>
            prev.map((x) => (x.localId === a.localId ? { ...x, error: msg } : x)),
          );
          throw new Error(`No se pudo subir "${a.file.name}": ${msg}`);
        }
      }
      return resultados;
    } finally {
      setSubeFiles(false);
    }
  };

  const reiniciarFormulario = () => {
    archivos.forEach((a) => {
      if (a.preview) URL.revokeObjectURL(a.preview);
    });
    setSolicitudRadicada(null);
    setResumenUbicacionRadicada('');
    setTipoAtencion('');
    setAmbitoUbicacion('CENTRAL');
    setIdDireccionTerritorial('');
    setIdCetap('');
    setBloquesCetap([]);
    setUbicacionAdicionalTexto('');
    setIdSede(sedesAlcance.length === 1 ? sedesAlcance[0].idSede : '');
    setIdBloque('');
    setIdEspacio('');
    setUbicacionManual(false);
    setNombreAreaSolicitante('');
    setPiso('');
    setSalon('');
    setUbicacionDetalle('');
    setTipoMantenimiento('CORRECTIVO');
    setFechaProgramada('');
    setIdCategoria(undefined);
    setIdSubcategoria(undefined);
    setPrioridad('MEDIA');
    setDescripcion('');
    setEsBienAsignadoFuncionario(false);
    setNombreFuncionarioBienAsignado('');
    setPlacaInventarioBien('');
    setSoporteBienAsignadoUrl('');
    setArchivoSoporteBien(null);
    setArchivos([]);
    setErrorMensaje('');
    setErrores({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const manejarEnvio = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMensaje('');
    if (!validar()) return;

    setEnviando(true);
    try {
      const evidenciasSubidas = await subirArchivos();
      const uploadedEvidenciaIds = Array.from(
        new Set(evidenciasSubidas.map((ev) => ev.idEvidencia).filter(Boolean)),
      );

      let soporteUrlFinal = soporteBienAsignadoUrl.trim();
      if (esBienAsignadoFuncionario && archivoSoporteBien) {
        try {
          const evSoporte = await infraestructuraPublicService.uploadEvidencia(archivoSoporteBien, {
            notas: 'soporte_bien_asignado_publico',
          });
          if (evSoporte?.idEvidencia) {
            uploadedEvidenciaIds.push(evSoporte.idEvidencia);
          }
          soporteUrlFinal = evSoporte.urlPresigned || evSoporte.urlPublica || soporteUrlFinal;
        } catch (errSoporte) {
          console.warn('No se pudo subir anexo de bien asignado:', errSoporte);
        }
      }

      const payload: RadicarSolicitudPublicaPayload = {
        solicitanteNombre: solicitanteNombre.trim().replace(/\s+/g, ' '),
        solicitanteEmail: solicitanteEmail.trim().toLowerCase(),
        website: websiteHoneypot || undefined,
        ...(ambitoUbicacion === 'CENTRAL'
          ? { idSede }
          : {
              idDireccionTerritorial: Number(idDireccionTerritorial),
              idCetap: Number(idCetap),
              ubicacionAdicionalTexto: ubicacionAdicionalTexto.trim() || undefined,
            }),
        idEspacio: !ubicacionManual && idEspacio ? idEspacio : undefined,
        nombreAreaSolicitante: nombreAreaSolicitante.trim(),
        piso: (piso.trim() || '1'),
        salon: (salon.trim() || 'Sede General'),
        ubicacionDetalle: ubicacionDetalle.trim() || undefined,
        tipoMantenimiento,
        fechaProgramada: tipoMantenimiento === 'PREVENTIVO' && fechaProgramada ? fechaProgramada : undefined,
        prioridad,
        idCategoria: tipoAtencion !== 'TECNOLOGICA' && Number.isInteger(idCategoria) ? idCategoria : undefined,
        idSubcategoria:
          tipoAtencion !== 'TECNOLOGICA' && Number.isInteger(idSubcategoria) ? idSubcategoria : undefined,
        descripcion: descripcion.trim(),
        uploadedEvidenciaIds: uploadedEvidenciaIds.length > 0 ? uploadedEvidenciaIds : undefined,
        tipoAtencion: tipoAtencion as 'FISICA' | 'TECNOLOGICA',
        esEmergenciaCritica: ['EMERGENCIA', 'URGENTE'].includes(String(prioridad || '').toUpperCase()),
        esBienAsignadoFuncionario,
        nombreFuncionarioBienAsignado: esBienAsignadoFuncionario
          ? nombreFuncionarioBienAsignado.trim()
          : undefined,
        placaInventarioBien: esBienAsignadoFuncionario ? placaInventarioBien.trim() : undefined,
        soporteBienAsignadoUrl:
          esBienAsignadoFuncionario && soporteUrlFinal ? soporteUrlFinal : undefined,
      };

      const creada = await infraestructuraPublicService.radicarSolicitudPublica(payload);

      const ubicacionTxt =
        ambitoUbicacion === 'CENTRAL'
          ? sedeSeleccionada?.nombre || 'Sede Nivel Central'
          : `${territorialSeleccionada?.nombre || 'Dirección Territorial'} · CETAP ${cetapSeleccionado?.nombre || ''}`;
      setResumenUbicacionRadicada(ubicacionTxt);
      setSolicitudRadicada(creada);

      toast.success(`Solicitud ${creada.consecutivo} radicada exitosamente`, {
        description:
          creada.tipoAtencion === 'TECNOLOGICA'
            ? 'Clasificada como TIC y remitida automáticamente a la Oficina de TI.'
            : 'Se ha enviado confirmación al correo institucional ingresado.',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      const msg = err?.message || 'No fue posible radicar la solicitud. Intente nuevamente.';
      setErrorMensaje(msg);
      toast.error('Error al radicar solicitud', { description: msg });
    } finally {
      setEnviando(false);
    }
  };

  const inputBase = (campo?: string) =>
    `w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 bg-white transition-all focus:outline-none focus:ring-2 ${
      campo && errores[campo]
        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20'
        : 'border-slate-300 focus:border-[#1e5da8] focus:ring-[#1e5da8]/20'
    }`;

  const labelBase = (campo?: string) =>
    `block text-xs font-semibold mb-1.5 ${campo && errores[campo] ? 'text-rose-700' : 'text-slate-700'}`;

  const errorCampo = (campo: string) =>
    errores[campo] ? (
      <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-rose-600">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        {errores[campo]}
      </p>
    ) : null;

  const totalSubidosOk = archivos.filter((a) => !!a.evidencia).length;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-blue-50/40 pb-16">
      <PublicNavbar onLoginClick={onLoginClick} onNavigateToHome={onBack} />

      {/* Header Institucional */}
      <div
        className="text-white relative overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #0b2d5c 0%, #154a8a 52%, #1e5da8 100%)',
          paddingTop: '7.5rem',
          paddingBottom: '4.5rem',
        }}
      >
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-5xl relative z-10">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-2 rounded-full transition-colors"
            style={{ marginBottom: '1.25rem' }}
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al inicio
          </button>

          <div className="flex flex-wrap items-center gap-2.5" style={{ marginBottom: '0.875rem' }}>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/20 border border-white/30 text-white">
              <Wrench className="w-3.5 h-3.5" />
              Gestión de Infraestructura UMI
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/25 border border-emerald-300/50 text-white">
              Acceso abierto · Sin inicio de sesión
            </span>
          </div>

          <h1
            className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-white"
            style={{ marginBottom: '0.75rem' }}
          >
            Radicar Solicitud de Mantenimiento e Infraestructura
          </h1>
          <p className="text-sm sm:text-base font-medium text-white/95 max-w-3xl leading-relaxed">
            Reporta novedades locativas, físicas o tecnológicas en la Sede Central, Sedes Alternas,
            Direcciones Territoriales o CETAPs. Recibirás tu número de radicado oficial y el
            seguimiento directamente en tu correo institucional ESAP.
          </p>
        </div>
      </div>

      {/* Contenido Principal */}
      <div
        className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-5xl relative z-20"
        style={{ marginTop: '-1.5rem' }}
      >
        {solicitudRadicada ? (
          /* Pantalla de Confirmación de Radicación Exitosa */
          <div
            className="bg-white rounded-3xl shadow-xl border border-slate-200/80"
            style={{ padding: '2.75rem 2rem 3rem' }}
          >
            <div className="text-center max-w-2xl mx-auto">
              <div
                className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-sm"
                style={{ marginBottom: '1.25rem' }}
              >
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <span
                className="inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200"
                style={{ marginBottom: '0.875rem' }}
              >
                Radicación confirmada
              </span>

              <h2
                className="text-2xl sm:text-3xl font-black text-slate-900"
                style={{ marginBottom: '0.5rem' }}
              >
                Solicitud radicada correctamente
              </h2>
              <p className="text-sm text-slate-600" style={{ marginBottom: '1.75rem' }}>
                Conserva el siguiente número de radicado como soporte de tu reporte institucional.
              </p>

              {/* Caja de Consecutivo */}
              <div
                className="rounded-2xl bg-gradient-to-r from-[#1e5da8]/10 via-blue-50 to-indigo-50 border border-blue-200 flex flex-col sm:flex-row items-center justify-between gap-4"
                style={{ padding: '1.25rem 1.5rem', marginBottom: '1.75rem' }}
              >
                <div className="text-left">
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                    Número de Radicado Oficial
                  </p>
                  <p className="text-2xl sm:text-3xl font-black text-[#1e5da8] tracking-tight font-mono">
                    {solicitudRadicada.consecutivo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(solicitudRadicada.consecutivo);
                    toast.success('Consecutivo copiado al portapapeles');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-blue-200 text-xs font-bold text-[#1e5da8] hover:bg-blue-50 transition-colors shadow-sm"
                >
                  <Copy className="w-4 h-4" />
                  Copiar radicado
                </button>
              </div>

              {/* Aviso especial TI si aplica */}
              {solicitudRadicada.tipoAtencion === 'TECNOLOGICA' && (
                <div
                  className="rounded-2xl bg-sky-50 border border-sky-200 text-left text-xs text-sky-900 flex items-start gap-3"
                  style={{ padding: '1rem 1.25rem', marginBottom: '1.75rem' }}
                >
                  <Monitor className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sky-950 mb-0.5">
                      Remitida automáticamente a la Oficina de Tecnologías de la Información (OTIC)
                    </p>
                    <p className="leading-relaxed">
                      Tu solicitud fue clasificada como Tecnológica / TIC. El sistema notificó
                      automáticamente a la OTIC y la Unidad UMI conservará la trazabilidad de la
                      remisión.
                    </p>
                  </div>
                </div>
              )}

              {/* Resumen de la Solicitud */}
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left bg-slate-50 rounded-2xl border border-slate-200 text-xs"
                style={{ padding: '1.5rem', marginBottom: '2.25rem' }}
              >
                <div>
                  <span className="text-slate-500 block">Solicitante</span>
                  <span className="font-bold text-slate-900">{solicitudRadicada.solicitanteNombre}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Correo de confirmación</span>
                  <span className="font-bold text-slate-900">{solicitudRadicada.solicitanteEmail}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Sede / Ubicación</span>
                  <span className="font-bold text-slate-900">{resumenUbicacionRadicada || 'ESAP'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Área solicitante</span>
                  <span className="font-bold text-slate-900">
                    {solicitudRadicada.nombreAreaSolicitante || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Clasificación y Área Responsable</span>
                  <span className="font-bold text-slate-900">
                    {solicitudRadicada.tipoAtencion === 'TECNOLOGICA'
                      ? 'Tecnológica / TIC (Oficina TI)'
                      : 'Física / Infraestructura (Unidad UMI)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Estado inicial</span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800 mt-0.5">
                    {solicitudRadicada.estado || 'RECIBIDA'}
                  </span>
                </div>
              </div>

              <div
                className="flex flex-col sm:flex-row items-center justify-center"
                style={{ gap: '1rem', marginTop: '0.5rem', paddingTop: '0.5rem' }}
              >
                <button
                  type="button"
                  onClick={reiniciarFormulario}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#1e5da8] hover:bg-[#174b8a] text-white text-sm font-bold shadow-md transition-colors"
                >
                  <ClipboardList className="w-4 h-4" />
                  Radicar otra solicitud
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Volver al portal principal
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Formulario Público de Radicación */
          <form
            onSubmit={manejarEnvio}
            noValidate
            className="bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden"
          >
            {/* Campo trampa invisible anti-bot (Honeypot) */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="hp-website">Sitio web</label>
              <input
                id="hp-website"
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHoneypot}
                onChange={(e) => setWebsiteHoneypot(e.target.value)}
              />
            </div>

            {errorMensaje && (
              <div className="mx-6 mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{errorMensaje}</div>
                <button
                  type="button"
                  onClick={() => setErrorMensaje('')}
                  className="text-rose-500 hover:text-rose-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-8">
              {/* SECCIÓN 1: IDENTIFICACIÓN DEL SOLICITANTE */}
              <section className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-200">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#1e5da8] flex items-center justify-center font-bold text-sm">
                    1
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Identificación del Solicitante Institucional
                    </h2>
                    <p className="text-xs text-slate-500">
                      Requerido para registrar la trazabilidad del reporte y enviar la confirmación del radicado.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={labelBase('solicitanteNombre')}>
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        Nombres y apellidos completos
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <input
                      ref={nombreRef}
                      type="text"
                      value={solicitanteNombre}
                      onChange={(e) => {
                        setSolicitanteNombre(e.target.value);
                        if (errores.solicitanteNombre) {
                          setErrores((prev) => ({ ...prev, solicitanteNombre: '' }));
                        }
                      }}
                      placeholder="Ej: María Fernanda Gómez Castro"
                      maxLength={150}
                      className={inputBase('solicitanteNombre')}
                      aria-invalid={!!errores.solicitanteNombre}
                    />
                    {errorCampo('solicitanteNombre')}
                  </div>

                  <div>
                    <label className={labelBase('solicitanteEmail')}>
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        Correo institucional ESAP
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <input
                      ref={emailRef}
                      type="email"
                      value={solicitanteEmail}
                      onChange={(e) => {
                        setSolicitanteEmail(e.target.value);
                        if (errores.solicitanteEmail) {
                          setErrores((prev) => ({ ...prev, solicitanteEmail: '' }));
                        }
                      }}
                      placeholder="nombre.apellido@esap.edu.co"
                      maxLength={150}
                      className={inputBase('solicitanteEmail')}
                      aria-invalid={!!errores.solicitanteEmail}
                    />
                    {!errores.solicitanteEmail && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Solo se admiten cuentas institucionales con dominio @esap.edu.co
                      </p>
                    )}
                    {errorCampo('solicitanteEmail')}
                  </div>
                </div>
              </section>

              {/* SECCIÓN 2: CLASIFICACIÓN DE LA ATENCIÓN */}
              <section className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-200">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#1e5da8] flex items-center justify-center font-bold text-sm">
                    2
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Clasificación de la Atención <span className="text-rose-500">*</span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      Selecciona si corresponde a infraestructura física (UMI) o soporte tecnológico (OTIC).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <button
                    ref={tipoAtencionRef}
                    type="button"
                    onClick={() => {
                      setTipoAtencion('FISICA');
                      if (errores.tipoAtencion) {
                        setErrores((prev) => ({ ...prev, tipoAtencion: '' }));
                      }
                    }}
                    className={`text-left rounded-2xl border-2 p-4 transition-all flex items-start gap-3 ${
                      tipoAtencion === 'FISICA'
                        ? 'border-amber-500 bg-amber-50/70 shadow-sm'
                        : errores.tipoAtencion
                        ? 'border-rose-300 bg-rose-50/30 hover:border-amber-300'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-xl shrink-0 ${
                        tipoAtencion === 'FISICA'
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Wrench className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Atención Física / Infraestructura
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Locativo, pintura, plomería, carpintería, electricidad básica, vidrios,
                        mobiliario, aires acondicionados, daños en salones o aulas.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTipoAtencion('TECNOLOGICA');
                      setIdCategoria(undefined);
                      setIdSubcategoria(undefined);
                      if (errores.tipoAtencion || errores.idCategoria) {
                        setErrores((prev) => ({ ...prev, tipoAtencion: '', idCategoria: '' }));
                      }
                    }}
                    className={`text-left rounded-2xl border-2 p-4 transition-all flex items-start gap-3 ${
                      tipoAtencion === 'TECNOLOGICA'
                        ? 'border-sky-600 bg-sky-50/70 shadow-sm'
                        : errores.tipoAtencion
                        ? 'border-rose-300 bg-rose-50/30 hover:border-sky-300'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-xl shrink-0 ${
                        tipoAtencion === 'TECNOLOGICA'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Monitor className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Atención Tecnológica / TIC
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Computadores, impresoras, red, WiFi, videobeam, pizarras digitales,
                        software, correos, cuentas, plataformas, audio, CCTV.
                      </p>
                    </div>
                  </button>
                </div>
                {errorCampo('tipoAtencion')}

                {tipoAtencion === 'TECNOLOGICA' && (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-sky-950">
                        Su solicitud será remitida a la Oficina de Tecnologías de la Información
                      </p>
                      <p className="mt-0.5 leading-relaxed">
                        Al clasificar el incidente como Tecnológico / TIC, el sistema lo remitirá
                        automáticamente a la OTIC y la Unidad UMI hará la trazabilidad de la
                        remisión.
                      </p>
                    </div>
                  </div>
                )}
              </section>

              {/* SECCIÓN 3: UBICACIÓN GEOGRÁFICA */}
              <section className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-200">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#1e5da8] flex items-center justify-center font-bold text-sm">
                    3
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Ubicación Geográfica y Área Solicitante
                    </h2>
                    <p className="text-xs text-slate-500">
                      Indica si la novedad ocurre en Bogotá D.C. o en una Dirección Territorial / CETAP regional.
                    </p>
                  </div>
                </div>

                {/* Toggle Central vs Territorial */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setAmbitoUbicacion('CENTRAL');
                      setIdDireccionTerritorial('');
                      setIdCetap('');
                      setBloquesCetap([]);
                      setIdBloque('');
                      setIdEspacio('');
                      setUbicacionManual(false);
                      setNombreAreaSolicitante('');
                    }}
                    className={`py-2.5 px-4 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                      ambitoUbicacion === 'CENTRAL'
                        ? 'bg-white text-[#1e5da8] shadow-sm border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Building2 className="w-4 h-4" />
                    Sedes Nivel Central (Bogotá D.C.)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAmbitoUbicacion('TERRITORIAL');
                      setIdSede('');
                      setIdBloque('');
                      setIdEspacio('');
                      setNombreAreaSolicitante('');
                    }}
                    className={`py-2.5 px-4 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                      ambitoUbicacion === 'TERRITORIAL'
                        ? 'bg-white text-indigo-700 shadow-sm border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    Dirección Territorial / CETAP Regional
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {ambitoUbicacion === 'CENTRAL' ? (
                    <div>
                      <label className={labelBase('idSede')}>
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          Sede Nivel Central
                        </span>
                        <span className="text-rose-500 ml-1">*</span>
                      </label>
                      <select
                        ref={sedeRef}
                        value={idSede}
                        onChange={(e) => {
                          const nuevaSede = e.target.value;
                          setIdSede(nuevaSede);
                          if (nuevaSede && nombreAreaSolicitante) {
                            const filtrada = dependencias.find(
                              (d) => d.nomDependencia === nombreAreaSolicitante,
                            );
                            if (filtrada && filtrada.sedeUmiId && filtrada.sedeUmiId !== nuevaSede) {
                              setNombreAreaSolicitante('');
                            }
                          }
                        }}
                        disabled={cargandoSedes}
                        className={inputBase('idSede')}
                        aria-invalid={!!errores.idSede}
                      >
                        <option value="">
                          {cargandoSedes ? 'Cargando sedes...' : 'Seleccione una sede central'}
                        </option>
                        {sedesAlcance.map((s) => (
                          <option key={s.idSede} value={s.idSede}>
                            {s.nombre}
                          </option>
                        ))}
                      </select>
                      {errorCampo('idSede')}
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className={labelBase('idDireccionTerritorial')}>
                          <span className="inline-flex items-center gap-1.5">
                            <Globe className="w-3.5 h-3.5 text-slate-400" />
                            Dirección Territorial ({direccionesTerritoriales.length})
                          </span>
                          <span className="text-rose-500 ml-1">*</span>
                        </label>
                        <select
                          ref={territorialRef}
                          value={idDireccionTerritorial}
                          onChange={(e) => {
                            setIdDireccionTerritorial(e.target.value);
                            setIdCetap('');
                            setIdBloque('');
                            setIdEspacio('');
                            setBloquesCetap([]);
                            setNombreAreaSolicitante('');
                          }}
                          className={inputBase('idDireccionTerritorial')}
                          aria-invalid={!!errores.idDireccionTerritorial}
                        >
                          <option value="">Seleccione la Dirección Territorial</option>
                          {direccionesTerritoriales.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nombre} {t.codigo ? `(${t.codigo})` : ''} · {(t.cetaps || []).length}{' '}
                              CETAPs
                            </option>
                          ))}
                        </select>
                        {errorCampo('idDireccionTerritorial')}
                      </div>

                      <div>
                        <label className={labelBase('idCetap')}>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            CETAP / Sede Municipal ({cetapsDisponibles.length})
                          </span>
                          <span className="text-rose-500 ml-1">*</span>
                        </label>
                        <select
                          ref={cetapRef}
                          value={idCetap}
                          onChange={(e) => setIdCetap(e.target.value)}
                          disabled={!idDireccionTerritorial || cetapsDisponibles.length === 0}
                          className={inputBase('idCetap')}
                          aria-invalid={!!errores.idCetap}
                        >
                          <option value="">
                            {!idDireccionTerritorial
                              ? 'Primero seleccione la territorial'
                              : cetapsDisponibles.length === 0
                              ? 'Sin CETAPs registrados'
                              : 'Seleccione el CETAP municipal'}
                          </option>
                          {cetapsDisponibles.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}{' '}
                              {c.total_bloques > 0 ? `· (${c.total_bloques} bloques)` : '· (Sede General)'}
                            </option>
                          ))}
                        </select>
                        {errorCampo('idCetap')}
                      </div>
                    </>
                  )}

                  {/* Área solicitante */}
                  <div>
                    <label className={labelBase('nombreAreaSolicitante')}>
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        Área solicitante
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <select
                      ref={areaSolicitanteRef}
                      value={nombreAreaSolicitante}
                      onChange={(e) => setNombreAreaSolicitante(e.target.value)}
                      disabled={
                        cargandoDependencias ||
                        (ambitoUbicacion === 'TERRITORIAL' && !idDireccionTerritorial)
                      }
                      className={inputBase('nombreAreaSolicitante')}
                      aria-invalid={!!errores.nombreAreaSolicitante}
                    >
                      <option value="">
                        {cargandoDependencias
                          ? 'Cargando catálogo de dependencias...'
                          : ambitoUbicacion === 'TERRITORIAL' && !idDireccionTerritorial
                          ? 'Primero seleccione la Dirección Territorial'
                          : dependenciasFiltradas.length === 0
                          ? 'No hay dependencias disponibles para esta selección'
                          : 'Seleccione la dependencia o área solicitante'}
                      </option>
                      {dependenciasFiltradas.map((d) => (
                        <option key={`dep-${d.idDependencia}`} value={d.nomDependencia}>
                          [{d.codDependencia}] {d.nomDependencia}
                          {d.sedeNombre && ambitoUbicacion === 'CENTRAL' ? ` · ${d.sedeNombre}` : ''}
                        </option>
                      ))}
                    </select>
                    {errorCampo('nombreAreaSolicitante')}
                  </div>

                  {/* Bloque y Espacio físico o Modo Fallback */}
                  {ambitoUbicacion === 'TERRITORIAL' && idCetap && !cetapTieneBloques ? (
                    <div className="md:col-span-2 p-4 rounded-2xl border border-amber-200 bg-amber-50 text-xs text-amber-950 space-y-3">
                      <div className="flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-amber-900">
                            Modo de Radicación Asistida (Sede General)
                          </p>
                          <p className="mt-0.5 leading-relaxed">
                            El <strong>CETAP {cetapSeleccionado?.nombre}</strong> aún no cuenta con
                            un inventario detallado de aulas en catálogo. Especifica la referencia del
                            espacio abajo.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className={labelBase('salon')}>
                            Salón, oficina o área específica <span className="text-rose-500">*</span>
                          </label>
                          <input
                            ref={salonRef}
                            type="text"
                            value={salon}
                            onChange={(e) => setSalon(e.target.value)}
                            placeholder="Ej: Aula 201, Secretaría Académica, Baño primer piso..."
                            className={inputBase('salon')}
                          />
                          {errorCampo('salon')}
                        </div>
                        <div>
                          <label className={labelBase()}>
                            Referencia adicional en el CETAP (opcional)
                          </label>
                          <input
                            type="text"
                            value={ubicacionAdicionalTexto}
                            onChange={(e) => setUbicacionAdicionalTexto(e.target.value)}
                            placeholder="Ej: Segundo piso, pasillo derecho al lado de cafetería"
                            className={inputBase()}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className={labelBase('idBloque')}>
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            Bloque / Edificio
                          </span>
                          {!ubicacionManual && <span className="text-rose-500 ml-1">*</span>}
                        </label>
                        <select
                          ref={bloqueRef}
                          value={idBloque}
                          onChange={(e) => setIdBloque(e.target.value)}
                          disabled={
                            ubicacionManual ||
                            cargandoSedes ||
                            cargandoBloquesCetap ||
                            (ambitoUbicacion === 'CENTRAL' ? !idSede : !idCetap)
                          }
                          className={inputBase('idBloque')}
                          aria-invalid={!!errores.idBloque}
                        >
                          <option value="">
                            {ubicacionManual
                              ? 'Ubicación manual activa'
                              : cargandoBloquesCetap
                              ? 'Cargando bloques...'
                              : ambitoUbicacion === 'CENTRAL'
                              ? !idSede
                                ? 'Primero seleccione la sede'
                                : 'Seleccione el bloque o edificio'
                              : !idCetap
                              ? 'Primero seleccione el CETAP'
                              : 'Seleccione el bloque o edificio'}
                          </option>
                          {bloquesDisponibles.map((b) => (
                            <option key={b.idBloque} value={b.idBloque}>
                              ({b.codigo}) {b.nombre}
                            </option>
                          ))}
                        </select>
                        {errorCampo('idBloque')}
                      </div>

                      <div>
                        <label className={labelBase('idEspacio')}>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            Espacio físico (aula / oficina / lab)
                          </span>
                          {!ubicacionManual && <span className="text-rose-500 ml-1">*</span>}
                        </label>
                        <select
                          ref={espacioRef}
                          value={idEspacio}
                          onChange={(e) => setIdEspacio(e.target.value)}
                          disabled={ubicacionManual || !idBloque || cargandoEspacios}
                          className={inputBase('idEspacio')}
                          aria-invalid={!!errores.idEspacio}
                        >
                          <option value="">
                            {ubicacionManual
                              ? 'Ubicación manual activa'
                              : cargandoEspacios
                              ? 'Cargando espacios...'
                              : !idBloque
                              ? 'Primero seleccione el bloque'
                              : espaciosDelBloque.length === 0
                              ? 'Sin espacios catalogados en este bloque'
                              : 'Seleccione el espacio físico'}
                          </option>
                          {espaciosDelBloque.map((esp) => (
                            <option key={esp.idEspacio} value={esp.idEspacio}>
                              Piso {esp.piso === 0 ? 'PB' : esp.piso} · {esp.nombre} ({esp.codigo})
                            </option>
                          ))}
                        </select>
                        {errorCampo('idEspacio')}
                      </div>

                      <div className="md:col-span-2">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={ubicacionManual}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setUbicacionManual(checked);
                              if (checked) {
                                setIdEspacio('');
                              }
                            }}
                            className="rounded border-slate-300 text-[#1e5da8] focus:ring-[#1e5da8]"
                          />
                          <span>
                            <strong>No encuentro mi espacio:</strong> actívalo si tu bloque, aula u
                            oficina no aparece en los desplegables para ingresar piso y salón manualmente.
                          </span>
                        </label>
                      </div>

                      {ubicacionManual && (
                        <>
                          <div>
                            <label className={labelBase('piso')}>
                              Piso / Nivel <span className="text-rose-500">*</span>
                            </label>
                            <input
                              ref={pisoRef}
                              type="text"
                              value={piso}
                              onChange={(e) => setPiso(e.target.value)}
                              placeholder="Ej: 1, 2, PB, Sótano"
                              maxLength={20}
                              className={inputBase('piso')}
                            />
                            {errorCampo('piso')}
                          </div>
                          <div>
                            <label className={labelBase('salon')}>
                              Salón, Oficina o Lugar <span className="text-rose-500">*</span>
                            </label>
                            <input
                              ref={salonRef}
                              type="text"
                              value={salon}
                              onChange={(e) => setSalon(e.target.value)}
                              placeholder="Ej: Aula 204, Oficina Jurídica, Baño hombres"
                              maxLength={100}
                              className={inputBase('salon')}
                            />
                            {errorCampo('salon')}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </section>

              {/* SECCIÓN 4: DETALLE TÉCNICO Y EVIDENCIAS */}
              <section className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-200">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#1e5da8] flex items-center justify-center font-bold text-sm">
                    4
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Detalle Técnico y Evidencias
                    </h2>
                    <p className="text-xs text-slate-500">
                      Especifica el tipo de servicio, prioridad, descripción detallada y adjunta soportes si los tienes.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Tipo de mantenimiento */}
                  <div>
                    <label className={labelBase('tipoMantenimiento')}>
                      <span className="inline-flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-slate-400" />
                        Tipo de mantenimiento
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <select
                      ref={tipoMantenimientoRef}
                      value={tipoMantenimiento}
                      onChange={(e) => {
                        setTipoMantenimiento(e.target.value);
                        if (e.target.value !== 'PREVENTIVO') setFechaProgramada('');
                      }}
                      disabled={cargandoCatalogos}
                      className={inputBase('tipoMantenimiento')}
                    >
                      {listaTM.map((t) => (
                        <option key={t.codigo} value={t.codigo}>
                          {t.nombre}
                        </option>
                      ))}
                    </select>
                    {errorCampo('tipoMantenimiento')}
                  </div>

                  {/* Categoría de servicio */}
                  <div>
                    <label className={labelBase('idCategoria')}>
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        Categoría de servicio
                      </span>
                      {tipoAtencion !== 'TECNOLOGICA' && <span className="text-rose-500 ml-1">*</span>}
                    </label>
                    <select
                      ref={categoriaRef}
                      value={tipoAtencion === 'TECNOLOGICA' ? '' : idCategoria ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '') {
                          setIdCategoria(undefined);
                          setIdSubcategoria(undefined);
                        } else {
                          const parsed = Number(val);
                          setIdCategoria(Number.isInteger(parsed) ? parsed : undefined);
                          setIdSubcategoria(undefined);
                        }
                      }}
                      disabled={cargandoCatalogos || tipoAtencion === 'TECNOLOGICA'}
                      className={`${inputBase('idCategoria')} ${
                        tipoAtencion === 'TECNOLOGICA' ? 'bg-slate-50 opacity-60 cursor-not-allowed' : ''
                      }`}
                    >
                      <option value="">
                        {tipoAtencion === 'TECNOLOGICA'
                          ? '-- No aplica para Atención TIC --'
                          : '-- Seleccione una categoría (obligatoria) --'}
                      </option>
                      {categoriasPrincipales.map((c) => (
                        <option key={c.idCatalogo} value={c.idCatalogo}>
                          [{c.codigo}] {c.nombre}
                        </option>
                      ))}
                    </select>
                    {errorCampo('idCategoria')}
                  </div>

                  {/* Fecha programada si es preventivo */}
                  {tipoMantenimiento === 'PREVENTIVO' && (
                    <div className="md:col-span-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-2">
                      <label className={labelBase('fechaProgramada')}>
                        <span className="inline-flex items-center gap-1.5 text-sky-900">
                          <Calendar className="w-4 h-4 text-sky-600" />
                          Fecha programada para mantenimiento preventivo
                        </span>
                        <span className="text-rose-500 ml-1">*</span>
                      </label>
                      <input
                        ref={fechaProgramadaRef}
                        type="date"
                        min={getHoyIso()}
                        max={getMax15DiasIso()}
                        value={fechaProgramada}
                        onChange={(e) => setFechaProgramada(e.target.value)}
                        className={inputBase('fechaProgramada')}
                      />
                      <p className="text-[11px] text-sky-800">
                        Debe programarse entre hoy ({getHoyIso()}) y un máximo de 15 días calendario ({getMax15DiasIso()}).
                      </p>
                      {errorCampo('fechaProgramada')}
                    </div>
                  )}

                  {/* Subcategoría */}
                  {tipoAtencion !== 'TECNOLOGICA' && subcategorias.length > 0 && (
                    <div>
                      <label className={labelBase()}>
                        <span className="inline-flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-slate-400" />
                          Subcategoría (opcional)
                        </span>
                      </label>
                      <select
                        value={idSubcategoria ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setIdSubcategoria(val ? Number(val) : undefined);
                        }}
                        className={inputBase()}
                      >
                        <option value="">-- Ninguna / Clasificación genérica --</option>
                        {subcategorias.map((s) => (
                          <option key={s.idCatalogo} value={s.idCatalogo}>
                            {s.nombre}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Prioridad */}
                  <div>
                    <label className={labelBase()}>
                      <span className="inline-flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
                        Prioridad
                      </span>
                    </label>
                    <select
                      value={prioridad}
                      onChange={(e) => setPrioridad(e.target.value)}
                      disabled={cargandoCatalogos}
                      className={inputBase()}
                    >
                      {listaPR.map((p) => (
                        <option key={p.codigo} value={p.codigo}>
                          {p.nombre}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Detalle adicional ubicación */}
                  <div className="md:col-span-2">
                    <label className={labelBase()}>
                      Detalle adicional de ubicación{' '}
                      <span className="text-slate-400 font-normal">(opcional)</span>
                    </label>
                    <input
                      type="text"
                      value={ubicacionDetalle}
                      onChange={(e) => setUbicacionDetalle(e.target.value)}
                      placeholder="Ej: Frente al ascensor, Edificio A, al lado de la biblioteca..."
                      className={inputBase()}
                    />
                  </div>

                  {/* Bien asignado a funcionario */}
                  <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`p-2 rounded-xl transition-colors ${
                            esBienAsignadoFuncionario
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-slate-200/70 text-slate-500'
                          }`}
                        >
                          <UserCheck className="w-5 h-5" />
                        </div>
                        <div>
                          <label
                            onClick={() => setEsBienAsignadoFuncionario((prev) => !prev)}
                            className="text-sm font-semibold text-slate-800 cursor-pointer select-none"
                          >
                            ¿El mantenimiento se realiza sobre un bien asignado a un funcionario?
                          </label>
                          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                            Activa esta opción si el equipo o mobiliario tiene asignación individual
                            o custodia a un funcionario o contratista.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={esBienAsignadoFuncionario}
                        onClick={() => setEsBienAsignadoFuncionario((prev) => !prev)}
                        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors mt-1 ${
                          esBienAsignadoFuncionario
                            ? 'bg-amber-600 border-amber-700'
                            : 'bg-slate-300 border-slate-400'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            transform: esBienAsignadoFuncionario
                              ? 'translateX(20px)'
                              : 'translateX(2px)',
                            transition: 'transform 180ms ease',
                          }}
                          className="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow"
                        />
                      </button>
                    </div>

                    {esBienAsignadoFuncionario && (
                      <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className={labelBase('nombreFuncionarioBienAsignado')}>
                            <span className="inline-flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-slate-400" />
                              Nombre del Funcionario / Custodio
                            </span>
                            <span className="text-rose-500 ml-1">*</span>
                          </label>
                          <input
                            ref={funcionarioRef}
                            type="text"
                            value={nombreFuncionarioBienAsignado}
                            onChange={(e) => setNombreFuncionarioBienAsignado(e.target.value)}
                            placeholder="Ej: Ing. Carlos Pérez"
                            className={inputBase('nombreFuncionarioBienAsignado')}
                          />
                          {errorCampo('nombreFuncionarioBienAsignado')}
                        </div>

                        <div>
                          <label className={labelBase('placaInventarioBien')}>
                            <span className="inline-flex items-center gap-1.5">
                              <Tag className="w-3.5 h-3.5 text-slate-400" />
                              Placa de Inventario / Serial
                            </span>
                            <span className="text-rose-500 ml-1">*</span>
                          </label>
                          <input
                            ref={placaRef}
                            type="text"
                            value={placaInventarioBien}
                            onChange={(e) => setPlacaInventarioBien(e.target.value)}
                            placeholder="Ej: ESAP-INV-2024-0084"
                            className={inputBase('placaInventarioBien')}
                          />
                          {errorCampo('placaInventarioBien')}
                        </div>

                        <div className="md:col-span-2 space-y-3">
                          <div>
                            <label className={labelBase()}>
                              <span className="inline-flex items-center gap-1.5">
                                <Link2 className="w-3.5 h-3.5 text-slate-400" />
                                Enlace a soporte o acta de asignación (opcional)
                              </span>
                            </label>
                            <input
                              type="url"
                              value={soporteBienAsignadoUrl}
                              onChange={(e) => setSoporteBienAsignadoUrl(e.target.value)}
                              placeholder="https://..."
                              className={inputBase()}
                            />
                          </div>

                          <div>
                            <label className={labelBase()}>
                              <span className="inline-flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-slate-400" />
                                Anexo documental del bien (PDF o imagen, opcional)
                              </span>
                            </label>
                            {archivoSoporteBien ? (
                              <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                                <div className="flex items-center gap-2 min-w-0">
                                  <Paperclip className="w-4 h-4 text-amber-600 shrink-0" />
                                  <span className="text-xs font-semibold text-amber-900 truncate">
                                    {archivoSoporteBien.name}
                                  </span>
                                  <span className="text-[11px] text-amber-700 shrink-0">
                                    ({formatearTamano(archivoSoporteBien.size)})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setArchivoSoporteBien(null)}
                                  className="p-1 rounded-lg hover:bg-amber-100 text-amber-700"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <label className="flex items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-400 bg-white cursor-pointer transition-all">
                                <Upload className="w-4 h-4 text-slate-500" />
                                <span className="text-xs font-medium text-slate-600">
                                  Adjuntar PDF o imagen (PNG/JPG)
                                </span>
                                <input
                                  type="file"
                                  className="hidden"
                                  accept=".pdf,.png,.jpg,.jpeg"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) setArchivoSoporteBien(file);
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Descripción */}
                  <div className="md:col-span-2">
                    <label className={labelBase('descripcion')}>
                      Descripción detallada de la novedad <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      ref={descripcionRef}
                      rows={4}
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      placeholder="Describa detalladamente la novedad: síntoma, momento en que se detectó, personas afectadas, ubicación exacta..."
                      className={`${inputBase('descripcion')} resize-none leading-relaxed`}
                    />
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-xs text-slate-400">Mínimo 10 caracteres</span>
                      <span className="text-xs text-slate-400">{descripcion.length} caracteres</span>
                    </div>
                    {errorCampo('descripcion')}
                  </div>

                  {/* Carga de Evidencias */}
                  <div className="md:col-span-2">
                    <label className={labelBase()}>
                      <span className="inline-flex items-center gap-1.5">
                        <ImagePlus className="w-3.5 h-3.5 text-slate-400" />
                        Adjuntar evidencias fotográficas o documentales
                      </span>
                      <span className="text-slate-400 font-normal ml-2">
                        (opcional — máx. {MAX_ARCHIVOS_PUBLICOS} archivos, imágenes/videos/PDF hasta 20MB c/u)
                      </span>
                    </label>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setArrastrando(true);
                      }}
                      onDragLeave={() => setArrastrando(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setArrastrando(false);
                        if (e.dataTransfer.files?.length) {
                          agregarFiles(e.dataTransfer.files);
                        }
                      }}
                      onClick={() => inputFileRef.current?.click()}
                      className={`cursor-pointer select-none rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-all ${
                        arrastrando
                          ? 'border-[#1e5da8] bg-blue-50'
                          : 'border-slate-300 bg-slate-50/50 hover:bg-slate-50 hover:border-[#1e5da8]'
                      }`}
                    >
                      <UploadCloud className="w-9 h-9 mx-auto mb-2 text-slate-400" />
                      <p className="text-sm font-semibold text-slate-700">
                        Arrastra tus archivos aquí o haz clic para seleccionar
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {archivos.length === 0
                          ? 'Fotos, videos cortos o PDF de soporte a la novedad reportada'
                          : `${archivos.length}/${MAX_ARCHIVOS_PUBLICOS} archivo(s) seleccionado(s) · ${totalSubidosOk} subido(s)`}
                      </p>
                      <input
                        ref={inputFileRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/gif,image/webp,image/heic,image/heif,application/pdf,video/mp4,video/webm,video/quicktime"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            agregarFiles(e.target.files);
                            e.target.value = '';
                          }
                        }}
                      />
                    </div>

                    {archivos.length > 0 && (
                      <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                        {archivos.map((a) => (
                          <li
                            key={a.localId}
                            className={`relative rounded-xl border bg-white p-2 text-xs shadow-sm ${
                              a.error
                                ? 'border-rose-300 bg-rose-50/40'
                                : a.evidencia
                                ? 'border-emerald-300 bg-emerald-50/40'
                                : 'border-slate-200'
                            }`}
                          >
                            <div className="h-20 rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center mb-1.5">
                              {ES_IMAGEN(a.file.type) && a.preview ? (
                                <img
                                  src={a.preview}
                                  alt={a.file.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : ES_VIDEO(a.file.type) ? (
                                <Film className="w-6 h-6 text-slate-500" />
                              ) : (
                                <FileText className="w-6 h-6 text-slate-500" />
                              )}
                            </div>
                            <p className="font-semibold text-slate-800 truncate" title={a.file.name}>
                              {a.file.name}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formatearTamano(a.file.size)}
                              {subeFiles && a.progreso > 0 && a.progreso < 100
                                ? ` · ${a.progreso}%`
                                : ''}
                            </p>
                            {!enviando && (
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  removerArchivo(a.localId);
                                }}
                                className="absolute top-1.5 right-1.5 p-1 rounded-full bg-white/90 hover:bg-rose-50 text-slate-500 hover:text-rose-600 shadow"
                                title="Quitar archivo"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            </div>

            {/* Footer de Acciones */}
            <div
              className="bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4"
              style={{ padding: '1.5rem 2rem' }}
            >
              <p className="text-xs text-slate-500 text-center sm:text-left">
                Los campos marcados con <span className="text-rose-500 font-bold">*</span> son obligatorios.
              </p>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onBack}
                  disabled={enviando}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#1e5da8] hover:bg-[#174b8a] text-white text-sm font-bold shadow-md transition-all disabled:opacity-60"
                >
                  {enviando ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {subeFiles ? 'Subiendo evidencias...' : 'Radicando...'}
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Radicar solicitud
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
