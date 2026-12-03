import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Send,
  MapPin,
  Building2,
  Layers,
  Wrench,
  FileText,
  User,
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  UploadCloud,
  File,
  Trash2,
  Link2,
  Monitor,
  Info,
  UserCheck,
  Tag,
  Globe,
  ShieldCheck,
  Upload,
  Paperclip,
  Clock,
  Calendar,
} from 'lucide-react';
import {
  infraestructuraService,
  Sede,
  SolicitudMantenimiento,
  CreateMantenimientoPayload,
  CatalogoItem,
  SolicitudEvidencia,
  BloqueEdificio,
  EspacioFisico,
  DependenciaCatalogo,
} from '../services/infraestructuraService';

interface NuevaSolicitudFormProps {
  onClose: () => void;
  onExito: (solicitud: SolicitudMantenimiento) => void;
}

interface ArchivoPendiente {
  localId: string;
  file: File;
  preview?: string;
  progreso: number;
  error?: string;
  evidencia?: SolicitudEvidencia;
}

const TIPOS_MANTENIMIENTO_FALLBACK: CatalogoItem[] = [
  { idCatalogo: 1, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'PREVENTIVO',   nombre: 'Preventivo',   orden: 1, isActivo: true, metadata: {} },
  { idCatalogo: 2, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'CORRECTIVO',   nombre: 'Correctivo',   orden: 2, isActivo: true, metadata: {} },
  { idCatalogo: 3, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'LOCATIVO',     nombre: 'Locativo',     orden: 3, isActivo: true, metadata: {} },
  { idCatalogo: 4, catalogo: 'TIPO_MANTENIMIENTO', codigo: 'TECNOLOGICO',  nombre: 'Tecnológico / TIC', orden: 4, isActivo: true, metadata: {} },
];

const PRIORIDADES_FALLBACK: CatalogoItem[] = [
  { idCatalogo: 1, catalogo: 'PRIORIDAD', codigo: 'BAJA',    nombre: 'Baja',    orden: 1, isActivo: true, metadata: {} },
  { idCatalogo: 2, catalogo: 'PRIORIDAD', codigo: 'MEDIA',   nombre: 'Media',   orden: 2, isActivo: true, metadata: {} },
  { idCatalogo: 3, catalogo: 'PRIORIDAD', codigo: 'ALTA',    nombre: 'Alta',    orden: 3, isActivo: true, metadata: {} },
  { idCatalogo: 4, catalogo: 'PRIORIDAD', codigo: 'URGENTE', nombre: 'Urgente', orden: 4, isActivo: true, metadata: {} },
];

const ES_IMAGEN = (m?: string) => /^image\//i.test(m || '');
const ES_VIDEO = (m?: string) => /^video\//i.test(m || '');
const ARCHIVO_EVIDENCIA_ACEPTADO =
  /^(image\/(png|jpe?g|gif|webp|heic|heif)|application\/pdf|video\/(mp4|webm|quicktime|x-m4v|x-msvideo|mpeg))$/i;
const EXTENSION_EVIDENCIA_ACEPTADA = /\.(png|jpe?g|gif|webp|heic|heif|pdf|mp4|webm|mov|m4v|avi|mpeg)$/i;
const MAX_TAMANO_EVIDENCIA_BYTES = 20 * 1024 * 1024;
const TAMANO_HUMANO = (b: number) => {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};

export const NuevaSolicitudForm: React.FC<NuevaSolicitudFormProps> = ({ onClose, onExito }) => {
  const [sedesAlcance, setSedesAlcance] = useState<Sede[]>([]);
  const [cargandoSedes, setCargandoSedes] = useState<boolean>(true);

  const [catalogoTM, setCatalogoTM] = useState<CatalogoItem[]>([]);
  const [catalogoPR, setCatalogoPR] = useState<CatalogoItem[]>([]);
  const [catalogoCS, setCatalogoCS] = useState<CatalogoItem[]>([]);
  const [cargandoCatalogos, setCargandoCatalogos] = useState<boolean>(true);

  const [dependencias, setDependencias] = useState<DependenciaCatalogo[]>([]);
  const [cargandoDependencias, setCargandoDependencias] = useState<boolean>(true);

  const [tipoAtencion, setTipoAtencion] = useState<'FISICA' | 'TECNOLOGICA' | ''>('');
  const [ambitoUbicacion, setAmbitoUbicacion] = useState<'CENTRAL' | 'TERRITORIAL'>('CENTRAL');
  const [direccionesTerritoriales, setDireccionesTerritoriales] = useState<any[]>([]);
  const [idDireccionTerritorial, setIdDireccionTerritorial] = useState<string | number>('');
  const [idCetap, setIdCetap] = useState<string | number>('');
  const [bloquesCetap, setBloquesCetap] = useState<BloqueEdificio[]>([]);
  const [cargandoBloquesCetap, setCargandoBloquesCetap] = useState<boolean>(false);
  const [ubicacionAdicionalTexto, setUbicacionAdicionalTexto] = useState<string>('');
  const [idSede, setIdSede] = useState<string>('');
  const [idBloque, setIdBloque] = useState<string>('');
  const [idEspacio, setIdEspacio] = useState<string>('');
  const [ubicacionManual, setUbicacionManual] = useState<boolean>(false);
  const [espaciosDelBloque, setEspaciosDelBloque] = useState<EspacioFisico[]>([]);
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
  const [evidenciaInicialUrl, setEvidenciaInicialUrl] = useState<string>('');

  // ===== Fase 3: Bien asignado a funcionario =====
  const [esBienAsignadoFuncionario, setEsBienAsignadoFuncionario] = useState<boolean>(false);
  const [nombreFuncionarioBienAsignado, setNombreFuncionarioBienAsignado] = useState<string>('');
  const [placaInventarioBien, setPlacaInventarioBien] = useState<string>('');
  const [soporteBienAsignadoUrl, setSoporteBienAsignadoUrl] = useState<string>('');
  const [archivoSoporteBien, setArchivoSoporteBien] = useState<File | null>(null);

  const [archivos, setArchivos] = useState<ArchivoPendiente[]>([]);
  const [arrastrando, setArrastrando] = useState<boolean>(false);
  const [subeFiles, setSubeFiles] = useState<boolean>(false);

  const [enviando, setEnviando] = useState<boolean>(false);
  const [errorMensaje, setErrorMensaje] = useState<string>('');
  const [errores, setErrores] = useState<Record<string, string>>({});

  const inputFileRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => {
    (async () => {
      try {
        setCargandoSedes(true);
        setCargandoCatalogos(true);
        setCargandoDependencias(true);
        const [listadoSedes, tm, pr, cs, deps, terrData, ambito] = await Promise.all([
          infraestructuraService.getSedesAlcanceUMI(),
          infraestructuraService.getCatalogo('TIPO_MANTENIMIENTO'),
          infraestructuraService.getCatalogo('PRIORIDAD'),
          infraestructuraService.getCatalogo('CATEGORIA_SERVICIO'),
          infraestructuraService.getDependenciasCatalogo(),
          infraestructuraService.getTerritorialesConCetaps(),
          infraestructuraService.getAmbitoTerritorial(),
        ]);
        setSedesAlcance(listadoSedes);
        if (terrData && Array.isArray(terrData.direccionesTerritoriales)) {
          setDireccionesTerritoriales(terrData.direccionesTerritoriales);
          // Pre-seleccionar la territorial del usuario si pertenece a una Dirección Territorial regional
          if (ambito && !ambito.esCentral && ambito.idDireccionTerritorial) {
            const dtMatch = terrData.direccionesTerritoriales.find(
              (t: any) => Number(t.id) === Number(ambito.idDireccionTerritorial),
            );
            if (dtMatch) {
              setAmbitoUbicacion('TERRITORIAL');
              setIdDireccionTerritorial(String(dtMatch.id));
            }
          }
        }
        setCatalogoCS(cs.length > 0 ? cs : []);
        setDependencias(Array.isArray(deps) && deps.length > 0 ? deps : []);
        if (listadoSedes.length === 1) {
          setIdSede(listadoSedes[0].idSede);
        }
        // TIPO_MANTENIMIENTO: priorizar TM real. Si el endpoint devolvió vacío
        // (error o catalogo paramétrico no poblado) caemos al fallback LOCAL
        // (PREVENTIVO/CORRECTIVO/LOCATIVO/TECNOLOGICO) y elegimos CORRECTIVO
        // por defecto. NUNCA usar PR aquí (ni BAJA/MEDIA/ALTA/URGENTE) porque
        // TIPO y PRIORIDAD son dimensiones distintas (mix bug reproducible
        // cuando algún script de seed/populate dejó TIPO_MANTENIMIENTO sin filas).
        if (tm.length > 0) {
          const defaultTM = tm.find((x) => x.codigo === 'CORRECTIVO') ?? tm[0];
          setCatalogoTM(tm);
          setTipoMantenimiento(defaultTM.codigo);
        } else {
          setCatalogoTM(TIPOS_MANTENIMIENTO_FALLBACK);
          setTipoMantenimiento('CORRECTIVO');
        }
        // PRIORIDAD: independiente al TM. Fallback si el catálogo real vino vacío.
        if (pr.length > 0) {
          const defaultPR = pr.find((x) => x.codigo === 'MEDIA') ?? pr[0];
          setCatalogoPR(pr);
          setPrioridad(defaultPR.codigo);
        } else {
          setCatalogoPR(PRIORIDADES_FALLBACK);
          setPrioridad('MEDIA');
        }
      } catch (err: any) {
        console.error('No se pudieron cargar sedes/catalogos UMI', err);
        setCatalogoTM(TIPOS_MANTENIMIENTO_FALLBACK);
        setCatalogoPR(PRIORIDADES_FALLBACK);
        setCatalogoCS([]);
        setDependencias([]);
        // (EFDS-1732) En modo catch/fallback: valores default semánticamente
        // correctos, TIPO != PRIORIDAD (fix bug "Urgente" aparecía en Tipo Mto.)
        setTipoMantenimiento('CORRECTIVO');
        setPrioridad('MEDIA');
      } finally {
        setCargandoSedes(false);
        setCargandoCatalogos(false);
        setCargandoDependencias(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const territorialSeleccionada = useMemo(() => {
    return direccionesTerritoriales.find((t) => String(t.id) === String(idDireccionTerritorial)) ?? null;
  }, [direccionesTerritoriales, idDireccionTerritorial]);

  const cetapsDisponibles = useMemo(() => {
    return territorialSeleccionada?.cetaps ?? [];
  }, [territorialSeleccionada]);

  const cetapSeleccionado = useMemo(() => {
    return cetapsDisponibles.find((c: any) => String(c.id) === String(idCetap)) ?? null;
  }, [cetapsDisponibles, idCetap]);

  const cetapTieneBloques = useMemo(() => {
    return Number(cetapSeleccionado?.total_bloques) > 0;
  }, [cetapSeleccionado]);

  const sedeSeleccionada = useMemo(
    () => sedesAlcance.find((s) => s.idSede === idSede) ?? null,
    [sedesAlcance, idSede],
  );

  const bloquesDisponibles: BloqueEdificio[] = useMemo(() => {
    if (ambitoUbicacion === 'TERRITORIAL') {
      return bloquesCetap;
    }
    return (sedeSeleccionada?.bloques ?? []).filter((b) => b.isActivo !== false);
  }, [ambitoUbicacion, bloquesCetap, sedeSeleccionada]);

  const bloquesSedeSeleccionada = bloquesDisponibles;

  const espacioSeleccionado: EspacioFisico | null | undefined = useMemo(
    () => espaciosDelBloque.find((e) => e.idEspacio === idEspacio),
    [espaciosDelBloque, idEspacio],
  );

  // Catálogo de dependencias según ámbito geográfico (EFDS-2438 / RF-INF-013):
  // - En Bogotá (CENTRAL): se muestran las áreas de Sede Central y sedes alternas metropolitanas.
  // - En Regiones (TERRITORIAL): se muestran las dependencias orgánicas de la Dirección Territorial
  //   seleccionada (Dirección, Coordinación Administrativa y Financiera, Coordinación Académica,
  //   Capacitación, Bienestar, Infraestructura) y la Coordinación del CETAP respectivo.
  const dependenciasFiltradas = useMemo<DependenciaCatalogo[]>(() => {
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

    // Ámbito TERRITORIAL
    if (!idDireccionTerritorial) {
      return [];
    }

    const dt = territorialSeleccionada;
    const nombreDT = dt?.nombre ? dt.nombre.trim() : `Territorial ${idDireccionTerritorial}`;
    const codigoDT = dt?.codigo ? dt.codigo.trim() : `DT-${idDireccionTerritorial}`;

    // 1. Filtrar si en el catálogo general ya existen dependencias que correspondan a esta territorial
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

    // 2. Si no existen registradas en auth.dependencias, generar las dependencias orgánicas oficiales
    // de la Dirección Territorial y del CETAP seleccionado (según Decreto 540 de 2020 / estructura ESAP):
    const depsTerritoriales: DependenciaCatalogo[] = [
      {
        idDependencia: 900000 + Number(idDireccionTerritorial) * 10 + 1,
        codDependencia: `DEP-${codigoDT}-DIR`,
        nomDependencia: `Dirección Territorial ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + Number(idDireccionTerritorial) * 10 + 2,
        codDependencia: `DEP-${codigoDT}-ADM`,
        nomDependencia: `Coordinación Administrativa y Financiera - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + Number(idDireccionTerritorial) * 10 + 3,
        codDependencia: `DEP-${codigoDT}-ACAD`,
        nomDependencia: `Coordinación Académica - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + Number(idDireccionTerritorial) * 10 + 4,
        codDependencia: `DEP-${codigoDT}-CAP`,
        nomDependencia: `Coordinación de Capacitación - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + Number(idDireccionTerritorial) * 10 + 5,
        codDependencia: `DEP-${codigoDT}-BIE`,
        nomDependencia: `Bienestar Institucional - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
      {
        idDependencia: 900000 + Number(idDireccionTerritorial) * 10 + 6,
        codDependencia: `DEP-${codigoDT}-INF`,
        nomDependencia: `Servicios Generales e Infraestructura - ${nombreDT}`,
        idSede: null,
        sedeUmiId: null,
        sedeCodigo: codigoDT,
        sedeNombre: `Territorial ${nombreDT}`,
      },
    ];

    // Si se ha seleccionado un CETAP específico (ej. Medellín o Apartadó), añadir la Coordinación de ese CETAP al inicio
    if (cetapSeleccionado) {
      const cetapCod = cetapSeleccionado.codigo || `CETAP-${cetapSeleccionado.id}`;
      depsTerritoriales.unshift({
        idDependencia: 950000 + Number(cetapSeleccionado.id),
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

  // Cargar bloques de CETAP o activar Fallback al cambiar CETAP
  useEffect(() => {
    if (ambitoUbicacion !== 'TERRITORIAL') return;
    setIdBloque('');
    setIdEspacio('');
    setEspaciosDelBloque([]);
    if (!idCetap) {
      setBloquesCetap([]);
      return;
    }
    const cetapObj = cetapsDisponibles.find((c: any) => String(c.id) === String(idCetap));
    if (Number(cetapObj?.total_bloques) > 0) {
      setCargandoBloquesCetap(true);
      infraestructuraService
        .getBloquesPorCetap(idCetap)
        .then((blqs) => {
          setBloquesCetap(blqs || []);
        })
        .catch((err) => {
          console.warn('[NuevaSolicitudForm] Error cargando bloques de CETAP:', err);
          setBloquesCetap([]);
        })
        .finally(() => setCargandoBloquesCetap(false));
    } else {
      setBloquesCetap([]);
      setPiso('Piso 1');
      setSalon(`CETAP ${cetapObj?.nombre || ''} - Sede General`);
    }
  }, [idCetap, ambitoUbicacion, cetapsDisponibles]);

  // (EFDS-1732) Reset selectores dependientes al cambiar la sede
  useEffect(() => {
    setIdBloque('');
    setIdEspacio('');
    setEspaciosDelBloque([]);
    if (!ubicacionManual) {
      setPiso('');
      setSalon('');
    }
  }, [idSede]); // eslint-disable-line react-hooks/exhaustive-deps

  // (EFDS-1732) Cargar espacios cuando el usuario elige bloque (modo guiado)
  useEffect(() => {
    if (ubicacionManual) {
      setEspaciosDelBloque([]);
      setIdEspacio('');
      return;
    }
    if (!idBloque) {
      setEspaciosDelBloque([]);
      setIdEspacio('');
      setPiso('');
      setSalon('');
      return;
    }
    if (ambitoUbicacion === 'TERRITORIAL') {
      const blq = bloquesCetap.find((b) => b.idBloque === idBloque);
      setEspaciosDelBloque(blq?.espacios || []);
      return;
    }
    let cancelled = false;
    (async () => {
      setCargandoEspacios(true);
      try {
        const listado = await infraestructuraService.getEspacios({ idBloque });
        if (!cancelled) {
          setEspaciosDelBloque(listado.filter((e) => e.isActivo !== false));
        }
      } finally {
        if (!cancelled) setCargandoEspacios(false);
      }
    })();
    return () => { cancelled = true; };
  }, [idBloque, ubicacionManual]);

  // (EFDS-1732) Autollenar piso / salon desde espacio elegido (modo guiado)
  useEffect(() => {
    if (ubicacionManual) return;
    if (!espacioSeleccionado) {
      if (idEspacio === '') {
        // no limpiar si el usuario borro manualmente por UX
      }
      return;
    }
    const p = espacioSeleccionado.piso;
    setPiso(p === 0 ? 'PB' : String(p));
    setSalon(espacioSeleccionado.nombre || espacioSeleccionado.codigo || '');
  }, [espacioSeleccionado, ubicacionManual, idEspacio]);

  // (EFDS-1732) Toggle modo manual → limpia selectores guiados o viceversa
  useEffect(() => {
    if (ubicacionManual) {
      setIdEspacio('');
      setEspaciosDelBloque([]);
    } else {
      if (espacioSeleccionado) {
        const p = espacioSeleccionado.piso;
        setPiso(p === 0 ? 'PB' : String(p));
        setSalon(espacioSeleccionado.nombre || espacioSeleccionado.codigo || '');
      }
    }
  }, [ubicacionManual]); // eslint-disable-line react-hooks/exhaustive-deps

  const listaTM = catalogoTM.length > 0 ? catalogoTM : TIPOS_MANTENIMIENTO_FALLBACK;
  const listaPR = catalogoPR.length > 0 ? catalogoPR : PRIORIDADES_FALLBACK;
  const categoriasPrincipales = useMemo(
    () => catalogoCS.filter((c) => c.metadata?.tipo === 'CATEGORIA_PRINCIPAL').sort((a, b) => a.orden - b.orden),
    [catalogoCS],
  );
  const subcategorias = useMemo(() => {
    if (!Number.isInteger(idCategoria) || !(idCategoria as number)) return [];
    const catPadre = catalogoCS.find((c) => c.idCatalogo === idCategoria);
    const parentCodigo = catPadre?.codigo;
    if (!parentCodigo) return [];
    return catalogoCS
      .filter((c) => c.metadata?.parentCodigo === parentCodigo && c.metadata?.tipo === 'SUBCATEGORIA')
      .sort((a, b) => a.orden - b.orden);
  }, [idCategoria, catalogoCS]);

  const validar = (): boolean => {
    const nuevosErrores: Record<string, string> = {};
    if (!tipoAtencion) nuevosErrores.tipoAtencion = 'Seleccione el tipo de atención (Física o Tecnológica)';
    if (ambitoUbicacion === 'CENTRAL') {
      if (!idSede) nuevosErrores.idSede = 'Seleccione la sede de Nivel Central';
      if (ubicacionManual) {
        if (!piso.trim()) nuevosErrores.piso = 'Ingrese el piso';
        if (!salon.trim()) nuevosErrores.salon = 'Ingrese el salón, oficina o ubicación';
      } else {
        if (!idBloque) nuevosErrores.idBloque = 'Seleccione el bloque o edificio';
        if (!idEspacio) nuevosErrores.idEspacio = 'Seleccione el espacio físico (aula, oficina, laboratorio...)';
      }
    } else {
      if (!idDireccionTerritorial) nuevosErrores.idDireccionTerritorial = 'Seleccione la Dirección Territorial';
      if (!idCetap) nuevosErrores.idCetap = 'Seleccione el CETAP municipal';
      if (cetapTieneBloques && !ubicacionManual) {
        if (!idBloque) nuevosErrores.idBloque = 'Seleccione el bloque o edificio del CETAP';
        if (!idEspacio) nuevosErrores.idEspacio = 'Seleccione el espacio físico';
      } else {
        if (!salon.trim()) nuevosErrores.salon = 'Indique el espacio o ubicación específica';
      }
    }
    if (!nombreAreaSolicitante.trim() || nombreAreaSolicitante.trim().length < 3) {
      nuevosErrores.nombreAreaSolicitante = 'Ingrese el nombre del área solicitante (mínimo 3 caracteres)';
    }
    if (!tipoMantenimiento) nuevosErrores.tipoMantenimiento = 'Seleccione un tipo de mantenimiento';
    if (tipoMantenimiento === 'PREVENTIVO') {
      const hoyStr = new Date().toISOString().split('T')[0];
      const max15DiasDate = new Date();
      max15DiasDate.setDate(max15DiasDate.getDate() + 15);
      const max15DiasStr = max15DiasDate.toISOString().split('T')[0];

      if (!fechaProgramada) {
        nuevosErrores.fechaProgramada = 'La fecha programada es obligatoria para mantenimiento preventivo (máx. 15 días a futuro)';
      } else if (fechaProgramada < hoyStr) {
        nuevosErrores.fechaProgramada = 'La fecha programada no puede ser anterior a la fecha actual';
      } else if (fechaProgramada > max15DiasStr) {
        nuevosErrores.fechaProgramada = `La fecha programada no puede superar el límite de 15 días calendario (${max15DiasStr})`;
      }
    }
    if (tipoAtencion !== 'TECNOLOGICA' && !Number.isInteger(idCategoria)) {
      nuevosErrores.idCategoria = 'Seleccione la categoría de servicio';
    }
    if (esBienAsignadoFuncionario) {
      if (!nombreFuncionarioBienAsignado.trim() || nombreFuncionarioBienAsignado.trim().length < 3) {
        nuevosErrores.nombreFuncionarioBienAsignado = 'Ingrese el nombre del funcionario o custodio (mínimo 3 caracteres)';
      }
      if (!placaInventarioBien.trim() || placaInventarioBien.trim().length < 2) {
        nuevosErrores.placaInventarioBien = 'Ingrese la placa de inventario o serial del bien (mínimo 2 caracteres)';
      }
    }
    if (!descripcion.trim() || descripcion.trim().length < 10) {
      nuevosErrores.descripcion = 'Describa la solicitud con al menos 10 caracteres';
    }
    setErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) {
      const ordenCampos = ambitoUbicacion === 'CENTRAL'
        ? (ubicacionManual
            ? ['tipoAtencion', 'idSede', 'nombreAreaSolicitante', 'piso', 'salon', 'tipoMantenimiento', 'fechaProgramada', 'idCategoria', 'nombreFuncionarioBienAsignado', 'placaInventarioBien', 'descripcion']
            : ['tipoAtencion', 'idSede', 'nombreAreaSolicitante', 'idBloque', 'idEspacio', 'tipoMantenimiento', 'fechaProgramada', 'idCategoria', 'nombreFuncionarioBienAsignado', 'placaInventarioBien', 'descripcion'])
        : ['tipoAtencion', 'idDireccionTerritorial', 'idCetap', 'nombreAreaSolicitante', 'idBloque', 'idEspacio', 'salon', 'tipoMantenimiento', 'fechaProgramada', 'idCategoria', 'descripcion'];
      const primerCampoConError = ordenCampos.find((campo) => !!nuevosErrores[campo]);
      const refsPorCampo: Record<string, React.RefObject<HTMLElement | null>> = {
        tipoAtencion: tipoAtencionRef,
        idDireccionTerritorial: territorialRef,
        idCetap: cetapRef,
        idSede: sedeRef,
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
      const refObjetivo = primerCampoConError ? refsPorCampo[primerCampoConError] : null;
      window.setTimeout(() => {
        const nodo = refObjetivo?.current;
        if (!nodo) return;
        nodo.scrollIntoView({ behavior: 'smooth', block: 'center' });
        nodo.focus();
      }, 0);
    }
    return Object.keys(nuevosErrores).length === 0;
  };

  const agregarFiles = (list: FileList | File[]) => {
    const arr = Array.from(list).filter((f) => {
      const permitido =
        ARCHIVO_EVIDENCIA_ACEPTADO.test(f.type) ||
        EXTENSION_EVIDENCIA_ACEPTADA.test(f.name);
      if (!permitido) {
        setErrorMensaje(
          `Archivo "${f.name}" no permitido. Solo imágenes, videos o PDF, hasta 20MB cada uno.`,
        );
        setTimeout(() => setErrorMensaje((prev) => (prev.includes(f.name) ? '' : prev)), 6000);
      }
      if (f.size > MAX_TAMANO_EVIDENCIA_BYTES) {
        setErrorMensaje(`Archivo "${f.name}" excede los 20MB.`);
        return false;
      }
      return permitido;
    });
    const pendientes: ArchivoPendiente[] = arr.map((f) => ({
      localId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      file: f,
      progreso: 0,
      preview: ES_IMAGEN(f.type) || ES_VIDEO(f.type) ? URL.createObjectURL(f) : undefined,
    }));
    setArchivos((prev) => [...prev, ...pendientes]);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setArrastrando(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      agregarFiles(e.dataTransfer.files);
    }
  };

  const removerArchivo = (localId: string) => {
    setArchivos((prev) => {
      const f = prev.find((x) => x.localId === localId);
      if (f?.preview) URL.revokeObjectURL(f.preview);
      return prev.filter((x) => x.localId !== localId);
    });
  };

  const subirArchivos = async () => {
    if (archivos.length === 0) return [];
    setSubeFiles(true);
    try {
      const resultados: SolicitudEvidencia[] = [];
      for (let i = 0; i < archivos.length; i++) {
        const a = archivos[i];
        if (a.evidencia) {
          resultados.push(a.evidencia);
          continue;
        }
        try {
          const uploaded = await infraestructuraService.uploadEvidencia(a.file, {
            orden: i + 1,
            notas: 'radicacion_inicial',
            onProgress: (p) => {
              setArchivos((prev) =>
                prev.map((x) => (x.localId === a.localId ? { ...x, progreso: p } : x)),
              );
            },
          });
          setArchivos((prev) =>
            prev.map((x) => (x.localId === a.localId ? { ...x, progreso: 100, evidencia: uploaded } : x)),
          );
          resultados.push(uploaded);
        } catch (err: any) {
          setArchivos((prev) =>
            prev.map((x) =>
              x.localId === a.localId
                ? { ...x, progreso: 0, error: err?.message || 'No se pudo subir' }
                : x,
            ),
          );
          throw err;
        }
      }
      return resultados;
    } finally {
      setSubeFiles(false);
    }
  };

  const manejarEnvio = async (e: React.FormEvent | React.MouseEvent) => {
    e.preventDefault();
    setErrorMensaje('');
    if (!validar()) return;
    setEnviando(true);
    try {
      let evidenciasSubidas: SolicitudEvidencia[] = [];
      if (archivos.filter((a) => !a.evidencia).length > 0 || archivos.length > 0) {
        evidenciasSubidas = await subirArchivos();
      }
      const conErrores = archivos.find((a) => a.error);
      if (conErrores) {
        throw new Error(
          `No se pudo subir el archivo ${conErrores.file.name}: ${conErrores.error}. Intente nuevamente o remuévalo.`,
        );
      }
      const uploadedEvidenciaIds = Array.from(
        new Set([
          ...evidenciasSubidas.map((e) => e.idEvidencia),
          ...archivos.flatMap((a) => (a.evidencia?.idEvidencia ? [a.evidencia.idEvidencia] : [])),
        ]),
      ).filter((x): x is string => !!x);

      let soporteUrlFinal = soporteBienAsignadoUrl.trim();
      if (esBienAsignadoFuncionario && archivoSoporteBien) {
        try {
          const evSoporte = await infraestructuraService.uploadEvidencia(archivoSoporteBien, {
            notas: 'soporte_bien_asignado',
          });
          if (evSoporte) {
            if (evSoporte.idEvidencia) {
              uploadedEvidenciaIds.push(evSoporte.idEvidencia);
            }
            soporteUrlFinal = evSoporte.urlPresigned || evSoporte.urlPublica || soporteUrlFinal;
          }
        } catch (errUploadSoporte) {
          console.warn('Error al subir soporte de bien asignado:', errUploadSoporte);
        }
      }

      const payload: CreateMantenimientoPayload = {
        ...(ambitoUbicacion === 'CENTRAL'
          ? { idSede }
          : {
              idDireccionTerritorial: Number(idDireccionTerritorial),
              idCetap: Number(idCetap),
              ubicacionAdicionalTexto: ubicacionAdicionalTexto.trim() || undefined,
            }),
        idEspacio: !ubicacionManual && idEspacio ? idEspacio : undefined,
        nombreAreaSolicitante: nombreAreaSolicitante.trim(),
        piso: piso.trim(),
        salon: salon.trim(),
        ubicacionDetalle: ubicacionDetalle.trim() || undefined,
        tipoMantenimiento,
        fechaProgramada: tipoMantenimiento === 'PREVENTIVO' && fechaProgramada ? fechaProgramada : undefined,
        prioridad,
        idCategoria: Number.isInteger(idCategoria) ? idCategoria : undefined,
        idSubcategoria: Number.isInteger(idSubcategoria) ? idSubcategoria : undefined,
        descripcion: descripcion.trim(),
        evidenciaInicialUrl: evidenciaInicialUrl.trim() || undefined,
        uploadedEvidenciaIds: uploadedEvidenciaIds.length > 0 ? uploadedEvidenciaIds : undefined,
        tipoAtencion: tipoAtencion as 'FISICA' | 'TECNOLOGICA',
        esBienAsignadoFuncionario,
        nombreFuncionarioBienAsignado: esBienAsignadoFuncionario ? nombreFuncionarioBienAsignado.trim() : undefined,
        placaInventarioBien: esBienAsignadoFuncionario ? placaInventarioBien.trim() : undefined,
        soporteBienAsignadoUrl: esBienAsignadoFuncionario && soporteUrlFinal ? soporteUrlFinal : undefined,
      };
      const resultado = await infraestructuraService.createMantenimiento(payload);
      archivos.forEach((a) => a.preview && URL.revokeObjectURL(a.preview));
      onExito(resultado);
    } catch (err: any) {
      setErrorMensaje(err?.message || 'No se pudo radicar la solicitud. Intente nuevamente.');
    } finally {
      setEnviando(false);
    }
  };

  const totalSubidosOk = useMemo(
    () => archivos.filter((a) => !!a.evidencia).length,
    [archivos],
  );

  const inputClase = (campo: string) =>
    `w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition-all focus:ring-2 ${
      errores[campo]
        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-200 focus:border-rose-500'
        : 'border-slate-200 focus:ring-amber-200 focus:border-amber-500'
    }`;

  const labelClase = 'block text-xs font-semibold text-slate-700 mb-1.5 tracking-wide';
  const etiquetaCampoClase = (campo: string) =>
    `${labelClase} ${errores[campo] ? 'text-rose-700' : ''}`;
  const ayudaCampoClase = (campo: string, claseBase: string) =>
    `${claseBase} ${
      errores[campo]
        ? 'text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full'
        : ''
    }`;
  const errorCampo = (campo: string) =>
    errores[campo] ? (
      <p className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 font-semibold shadow-sm">
        <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
        {errores[campo]}
      </p>
    ) : null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !enviando && !subeFiles) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Radicar Solicitud de Mantenimiento"
    >
      <div
        style={{
          position: 'fixed',
          top: 128,
          left: '50%',
          transform: 'translateX(-50%)',
          width: '95vw',
          maxWidth: 960,
          height: 'calc(100vh - 160px)',
          overflow: 'hidden',
        }}
      >
        <div className="flex flex-col bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200 h-full">

        <div className="flex items-start justify-between gap-4 p-6 border-b border-slate-100 bg-gradient-to-r from-amber-50 to-white">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shadow-sm">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900 tracking-tight">
                Radicar Solicitud de Mantenimiento
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Gestión de Infraestructura UMI — Sede Central y Sedes Alternas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={enviando}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors disabled:opacity-50"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={manejarEnvio} className="flex-1 overflow-y-auto">
          <div className="p-6 space-y-5">
            {errorMensaje && (
              <div className="flex items-start gap-3 p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-800">
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-bold mb-0.5">No se pudo radicar la solicitud</p>
                  <p>{errorMensaje}</p>
                </div>
              </div>
            )}

            <div>
              <label className={etiquetaCampoClase('tipoAtencion')}>
                <span className="inline-flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-slate-400" />
                  Clasificación de la Atención
                </span>
                <span className="text-rose-500 ml-1">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  ref={tipoAtencionRef}
                  type="button"
                  onClick={() => setTipoAtencion('FISICA')}
                  className={`flex items-start gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                    tipoAtencion === 'FISICA'
                      ? 'border-amber-500 bg-amber-50/60 ring-2 ring-amber-200'
                      : 'border-slate-200 bg-white hover:border-amber-200 hover:bg-amber-50/30'
                  } ${errores.tipoAtencion ? 'border-rose-300' : ''}`}
                >
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    tipoAtencion === 'FISICA' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    <Wrench className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      Atención Física / Infraestructura
                      {tipoAtencion === 'FISICA' && <CheckCircle2 className="w-4 h-4 text-amber-600" />}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 leading-snug">
                      Locativo, pintura, plomería, carpintería, electricidad básica, vidrios, acústica, mobiliario, daños en salones o aulas.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTipoAtencion('TECNOLOGICA');
                    setIdCategoria(undefined);
                    setIdSubcategoria(undefined);
                  }}
                  className={`flex items-start gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                    tipoAtencion === 'TECNOLOGICA'
                      ? 'border-sky-500 bg-sky-50/60 ring-2 ring-sky-200'
                      : 'border-slate-200 bg-white hover:border-sky-200 hover:bg-sky-50/30'
                  } ${errores.tipoAtencion ? 'border-rose-300' : ''}`}
                >
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    tipoAtencion === 'TECNOLOGICA' ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    <Monitor className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      Atención Tecnológica / TIC
                      {tipoAtencion === 'TECNOLOGICA' && <CheckCircle2 className="w-4 h-4 text-sky-600" />}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 leading-snug">
                      Computadores, impresoras, red, WiFi, videobeam, pizarras digitales, software, correos, cuentas, plataformas, audio, CCTV.
                    </div>
                  </div>
                </button>
              </div>
              {errorCampo('tipoAtencion')}
            </div>

            {tipoAtencion === 'TECNOLOGICA' && (
              <div className="flex items-start gap-3 p-4 rounded-xl border border-sky-200 bg-sky-50 text-sky-900">
                <Info className="w-5 h-5 flex-shrink-0 mt-0.5 text-sky-600" />
                <div className="text-sm">
                  <p className="font-bold mb-0.5">Su solicitud será remitida a la Oficina de Tecnologías de la Información</p>
                  <p className="opacity-90">
                    Clasificaste el incidente como <strong>Tecnológico / TIC</strong>. El sistema lo remitirá automáticamente a la oficina de TI; la
                    Unidad de Mantenimiento UMI hará la trazabilidad de la remisión y el seguimiento final de cierre.
                  </p>
                </div>
              </div>
            )}

            {/* Selector de Ámbito de Ubicación: Nivel Central vs Red Territorial */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Ámbito de Ubicación Geográfica <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setAmbitoUbicacion('CENTRAL');
                    setIdDireccionTerritorial('');
                    setIdCetap('');
                    setBloquesCetap([]);
                    setIdBloque('');
                    setIdEspacio('');
                    setNombreAreaSolicitante('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    ambitoUbicacion === 'CENTRAL'
                      ? 'bg-white text-blue-700 shadow-sm border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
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
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    ambitoUbicacion === 'TERRITORIAL'
                      ? 'bg-white text-indigo-700 shadow-sm border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Dirección Territorial / CETAP Regional
                </button>
              </div>
            </div>

            {/* Selectores según el ámbito elegido */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ambitoUbicacion === 'CENTRAL' ? (
                <div>
                  <label className={etiquetaCampoClase('idSede')}>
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
                        const filtrada = dependencias.find((d) => d.nomDependencia === nombreAreaSolicitante);
                        if (filtrada && filtrada.sedeUmiId && filtrada.sedeUmiId !== nuevaSede) {
                          setNombreAreaSolicitante('');
                        }
                      }
                    }}
                    disabled={cargandoSedes}
                    className={inputClase('idSede')}
                    aria-invalid={!!errores.idSede}
                  >
                    <option value="">{cargandoSedes ? 'Cargando sedes...' : 'Seleccione una sede central'}</option>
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
                    <label className={etiquetaCampoClase('idDireccionTerritorial')}>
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
                        const tid = e.target.value;
                        setIdDireccionTerritorial(tid);
                        setIdCetap('');
                        setIdBloque('');
                        setIdEspacio('');
                        setBloquesCetap([]);
                        setNombreAreaSolicitante('');
                      }}
                      className={inputClase('idDireccionTerritorial')}
                      aria-invalid={!!errores.idDireccionTerritorial}
                    >
                      <option value="">Seleccione la Dirección Territorial</option>
                      {direccionesTerritoriales.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nombre} {t.codigo ? `(${t.codigo})` : ''} · {(t.cetaps || []).length} CETAPs
                        </option>
                      ))}
                    </select>
                    {errorCampo('idDireccionTerritorial')}
                  </div>

                  <div>
                    <label className={etiquetaCampoClase('idCetap')}>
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
                      className={inputClase('idCetap')}
                      aria-invalid={!!errores.idCetap}
                    >
                      <option value="">
                        {!idDireccionTerritorial
                          ? 'Primero seleccione la territorial'
                          : cetapsDisponibles.length === 0
                          ? 'Sin CETAPs registrados'
                          : 'Seleccione el CETAP municipal'}
                      </option>
                      {cetapsDisponibles.map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre} {c.total_bloques > 0 ? `· (${c.total_bloques} bloques)` : '· (Fallback)'}
                        </option>
                      ))}
                    </select>
                    {errorCampo('idCetap')}
                  </div>
                </>
              )}

              <div>
                <label className={etiquetaCampoClase('nombreAreaSolicitante')}>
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
                  disabled={cargandoDependencias || (ambitoUbicacion === 'TERRITORIAL' && !idDireccionTerritorial)}
                  className={inputClase('nombreAreaSolicitante')}
                  aria-invalid={!!errores.nombreAreaSolicitante}
                >
                  <option value="">
                    {cargandoDependencias
                      ? 'Cargando catálogo de dependencias...'
                      : ambitoUbicacion === 'TERRITORIAL' && !idDireccionTerritorial
                      ? 'Primero seleccione la Dirección Territorial'
                      : dependenciasFiltradas.length === 0
                      ? idSede
                        ? 'La sede seleccionada no tiene dependencias asociadas aún'
                        : 'No hay dependencias disponibles en el catálogo'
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

              {/* Bloque y Espacio: Si es Territorial con Fallback se muestra campo de ubicación asistida */}
              {ambitoUbicacion === 'TERRITORIAL' && idCetap && !cetapTieneBloques ? (
                <div className="md:col-span-2 p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-950 flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-amber-900 mb-0.5">Modo de Radicación Asistida (Fallback Activo)</p>
                      <p className="leading-relaxed">
                        El <strong>CETAP {cetapSeleccionado?.nombre}</strong> aún no cuenta con un levantamiento de aulas y oficinas registrado. La solicitud se registrará como <strong>Sede General</strong> y el personal técnico clasificará la ubicación física en el diagnóstico.
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-amber-200/60">
                    <label className="block text-[11px] font-bold text-amber-900 mb-1">
                      Ubicación específica o referencia en el CETAP (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Salón del 2do piso al lado de coordinación, baño del patio, etc."
                      value={ubicacionAdicionalTexto}
                      onChange={(e) => setUbicacionAdicionalTexto(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className={etiquetaCampoClase('idBloque')}>
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        Bloque / Edificio
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <select
                      ref={bloqueRef}
                      value={idBloque}
                      onChange={(e) => setIdBloque(e.target.value)}
                      disabled={ubicacionManual || cargandoSedes || (ambitoUbicacion === 'CENTRAL' ? !idSede : !idCetap) || cargandoBloquesCetap}
                      className={inputClase('idBloque')}
                      aria-invalid={!!errores.idBloque}
                    >
                      <option value="">
                        {ubicacionManual
                          ? 'Ubicación manual activada'
                          : cargandoBloquesCetap
                          ? 'Cargando bloques del CETAP...'
                          : (ambitoUbicacion === 'CENTRAL' ? !idSede : !idCetap)
                          ? 'Primero seleccione la sede o CETAP'
                          : bloquesSedeSeleccionada.length === 0
                          ? 'No hay bloques registrados para esta sede'
                          : 'Seleccione el bloque o edificio'}
                      </option>
                      {bloquesSedeSeleccionada.map((b) => (
                        <option key={b.idBloque} value={b.idBloque}>
                          [{b.codigo}] {b.nombre} {b.pisos > 1 ? `· ${b.pisos} pisos` : ''}
                        </option>
                      ))}
                    </select>
                    {errorCampo('idBloque')}
                  </div>

                  <div>
                    <label className={etiquetaCampoClase('idEspacio')}>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        Espacio físico (aula / oficina / lab)
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <select
                      ref={espacioRef}
                      value={idEspacio}
                      onChange={(e) => setIdEspacio(e.target.value)}
                      disabled={ubicacionManual || !idBloque || cargandoEspacios}
                      className={inputClase('idEspacio')}
                      aria-invalid={!!errores.idEspacio}
                    >
                      <option value="">
                        {ubicacionManual
                          ? 'Ubicación manual activada'
                          : !idBloque
                          ? 'Primero seleccione el bloque'
                          : cargandoEspacios
                          ? 'Cargando espacios del bloque...'
                          : espaciosDelBloque.length === 0
                          ? 'No hay espacios registrados en este bloque'
                          : 'Seleccione el espacio'}
                      </option>
                      {espaciosDelBloque.map((e) => (
                    <option key={e.idEspacio} value={e.idEspacio}>
                      [{e.codigo}] {e.nombre} · {e.tipo} · P{e.piso === 0 ? 'B' : e.piso} {e.capacidad ? `· Cap ${e.capacidad}` : ''}
                    </option>
                  ))}
                </select>
                {errorCampo('idEspacio')}
              </div>
            </>
          )}

              <div className="md:col-span-2">
                <label className="inline-flex items-start gap-2 select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ubicacionManual}
                    onChange={(e) => setUbicacionManual(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-amber-600"
                  />
                  <span className="text-xs">
                    <span className="font-bold text-slate-800">No encuentro mi espacio</span>
                    <span className="text-slate-500">
                      {' '}· Actívalo solo si tu bloque, aula u oficina NO aparecen en los desplegables. En ese caso ingresa manualmente el piso y salón.
                    </span>
                  </span>
                </label>
              </div>

              {ubicacionManual && (
                <>
                  <div>
                    <label className={etiquetaCampoClase('piso')}>
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        Piso / Nivel
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <input
                      ref={pisoRef}
                      type="text"
                      value={piso}
                      onChange={(e) => setPiso(e.target.value)}
                      placeholder="Ej: 1, 2, 3, 5, PB, Mezzanine"
                      className={inputClase('piso')}
                      aria-invalid={!!errores.piso}
                    />
                    {errorCampo('piso')}
                  </div>

                  <div>
                    <label className={etiquetaCampoClase('salon')}>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        Salón / Oficina
                      </span>
                      <span className="text-rose-500 ml-1">*</span>
                    </label>
                    <input
                      ref={salonRef}
                      type="text"
                      value={salon}
                      onChange={(e) => setSalon(e.target.value)}
                      placeholder="Ej: Aula 204, Oficina 301, Auditorio Principal"
                      className={inputClase('salon')}
                      aria-invalid={!!errores.salon}
                    />
                    {errorCampo('salon')}
                  </div>
                </>
              )}

              {!ubicacionManual && idEspacio && (
                <>
                  <div>
                    <label className={labelClase}>
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        Piso / Nivel
                      </span>
                    </label>
                    <input
                      type="text"
                      value={piso}
                      readOnly
                      placeholder="Automático según el espacio elegido"
                      className={`${inputClase('piso')} bg-slate-50/40`}
                    />
                  </div>

                  <div>
                    <label className={labelClase}>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        Salón / Oficina
                      </span>
                    </label>
                    <input
                      type="text"
                      value={salon}
                      readOnly
                      placeholder="Automático según el espacio elegido"
                      className={`${inputClase('salon')} bg-slate-50/40`}
                    />
                  </div>
                </>
              )}

              <div>
                <label className={etiquetaCampoClase('tipoMantenimiento')}>
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    Tipo de mantenimiento
                  </span>
                  <span className="text-rose-500 ml-1">*</span>
                </label>
                <select
                  ref={tipoMantenimientoRef}
                  value={tipoMantenimiento}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTipoMantenimiento(val);
                    if (val === 'PREVENTIVO') {
                      if (!fechaProgramada) {
                        const hoy = new Date().toISOString().split('T')[0];
                        setFechaProgramada(hoy);
                      }
                      if (!idCategoria && tipoAtencion !== 'TECNOLOGICA') {
                        const catPrev = catalogoCS.find(
                          (c) => c.codigo === 'CS_008' || String(c.nombre || '').toLowerCase().includes('preventivo'),
                        );
                        if (catPrev) {
                          setIdCategoria(catPrev.idCatalogo);
                        }
                      }
                    }
                  }}
                  disabled={cargandoCatalogos}
                  className={inputClase('tipoMantenimiento')}
                  aria-invalid={!!errores.tipoMantenimiento}
                >
                  {listaTM.map((t) => (
                    <option key={t.codigo} value={t.codigo}>
                      {t.nombre}
                    </option>
                  ))}
                </select>
                {errorCampo('tipoMantenimiento')}
              </div>

              {tipoMantenimiento === 'PREVENTIVO' && (
                <div className="rounded-xl border border-sky-300 bg-sky-50/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900">
                      <Clock className="w-4 h-4 text-sky-600" />
                      Programación Preventiva (Ventana Máx. 15 Días)
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-sky-200 text-sky-800 border border-sky-300">
                      Máx. 15 Días Futuro
                    </span>
                  </div>
                  <label className={etiquetaCampoClase('fechaProgramada')}>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      Fecha Programada de Atención
                    </span>
                    <span className="text-rose-500 ml-1">*</span>
                  </label>
                  <input
                    type="date"
                    ref={fechaProgramadaRef}
                    min={new Date().toISOString().split('T')[0]}
                    max={(() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 15);
                      return d.toISOString().split('T')[0];
                    })()}
                    value={fechaProgramada}
                    onChange={(e) => setFechaProgramada(e.target.value)}
                    className={inputClase('fechaProgramada')}
                    aria-invalid={!!errores.fechaProgramada}
                  />
                  <p className="text-[11px] text-sky-700">
                    La intervención preventiva debe programarse entre hoy ({new Date().toISOString().split('T')[0]}) y un plazo máximo de 15 días calendario hacia el futuro.
                  </p>
                  {errorCampo('fechaProgramada')}
                </div>
              )}

              <div>
                <label className={etiquetaCampoClase('idCategoria')}>
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    Categoría de servicio
                  </span>
                  {tipoAtencion !== 'TECNOLOGICA' && <span className="text-rose-500 ml-1">*</span>}
                  <span className={ayudaCampoClase('idCategoria', `font-normal ml-2 ${tipoAtencion === 'TECNOLOGICA' ? 'text-sky-600' : 'text-slate-400'}`)}>
                    {tipoAtencion === 'TECNOLOGICA' ? '(no aplica para Atención TIC)' : '(obligatoria para radicar)'}
                  </span>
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
                  className={`${inputClase('idCategoria')} ${tipoAtencion === 'TECNOLOGICA' ? 'bg-slate-50/60 opacity-60 cursor-not-allowed' : ''}`}
                  aria-invalid={!!errores.idCategoria}
                >
                  <option value="">
                    {tipoAtencion === 'TECNOLOGICA'
                      ? '-- Categorías Locativas NO aplican para TIC --'
                      : '-- Seleccione una categoría (obligatoria) --'}
                  </option>
                  {categoriasPrincipales.map((c) => {
                    const requiereCoord = !!(c as any).metadata?.requiereCoordinador;
                    return (
                      <option
                        key={c.idCatalogo}
                        value={c.idCatalogo}
                        title={requiereCoord ? 'ATENCIÓN: Esta categoría requiere confirmación ESCRITA del Coordinador UMI antes de radicar.' : c.descripcion || ''}
                      >
                        [{c.codigo}] {c.nombre}{requiereCoord ? '  ⚠' : ''}
                      </option>
                    );
                  })}
                </select>
                {errorCampo('idCategoria')}
              </div>
              {tipoAtencion !== 'TECNOLOGICA' && (() => {
                if (!Number.isInteger(idCategoria)) return null;
                const sel = categoriasPrincipales.find((c) => c.idCatalogo === idCategoria);
                const requiereCoord = !!(sel as any)?.metadata?.requiereCoordinador;
                if (!requiereCoord) return null;
                return (
                  <div className="md:col-span-2 flex items-start gap-2 rounded-xl border border-fuchsia-200 bg-fuchsia-50 p-3 text-[11px] text-fuchsia-900 font-semibold">
                    <AlertCircle className="w-4 h-4 text-fuchsia-700 flex-shrink-0 mt-0.5" />
                    <div>
                      Esta categoría ({sel?.codigo}) requiere <strong>confirmación ESCRITA del Coordinador del Módulo</strong> antes de ser clasificada aquí. Incluye: UPS, plantas eléctricas, CCTV, control de acceso, detección de incendios y equipos industriales críticos. Si no tienes el aval, deja categoría sin seleccionar y UMI la asignará en bandeja.
                    </div>
                  </div>
                );
              })()}

              {tipoAtencion !== 'TECNOLOGICA' && subcategorias.length > 0 && (
                <div>
                  <label className={etiquetaCampoClase('idSubcategoria')}>
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-slate-400" />
                      Subcategoría
                    </span>
                    <span className="text-slate-400 font-normal ml-2">(opcional)</span>
                  </label>
                  <select
                    value={idSubcategoria ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') setIdSubcategoria(undefined);
                      else {
                        const parsed = Number(val);
                        setIdSubcategoria(Number.isInteger(parsed) ? parsed : undefined);
                      }
                    }}
                    disabled={cargandoCatalogos || !Number.isInteger(idCategoria)}
                    className={inputClase('idSubcategoria')}
                    aria-invalid={!!errores.idSubcategoria}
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

              <div>
                <label className={etiquetaCampoClase('prioridad')}>
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
                    Prioridad
                  </span>
                </label>
                <select
                  value={prioridad}
                  onChange={(e) => setPrioridad(e.target.value)}
                  disabled={cargandoCatalogos}
                  className={inputClase('prioridad')}
                  aria-invalid={!!errores.prioridad}
                >
                  {listaPR.map((p) => (
                    <option key={p.codigo} value={p.codigo}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className={labelClase}>
                  Detalle adicional de ubicación
                  <span className="text-slate-400 font-normal ml-2">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={ubicacionDetalle}
                  onChange={(e) => setUbicacionDetalle(e.target.value)}
                  placeholder="Ej: Frente al ascensor, Edificio A, al lado de la biblioteca..."
                  className={inputClase('ubicacionDetalle')}
                />
              </div>

              {/* ===== Fase 3: Bien asignado a funcionario ===== */}
              <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition-all hover:border-slate-300">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`p-2 rounded-xl transition-colors ${esBienAsignadoFuncionario ? 'bg-amber-100 text-amber-700' : 'bg-slate-200/70 text-slate-500'}`}>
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
                        Active esta opción si el equipo de cómputo, mobiliario u otro activo tiene asignación individual/custodia a un funcionario o contratista.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={esBienAsignadoFuncionario}
                    onClick={() => setEsBienAsignadoFuncionario((prev) => !prev)}
                    style={{
                      backgroundColor: esBienAsignadoFuncionario ? '#ea580c' : '#cbd5e1',
                      borderColor: esBienAsignadoFuncionario ? '#c2410c' : '#94a3b8',
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-orange-500/40 mt-1 shadow-inner ${
                      esBienAsignadoFuncionario ? 'bg-orange-600 border-orange-700' : 'bg-slate-300 border-slate-400'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        transform: esBienAsignadoFuncionario ? 'translateX(22px)' : 'translateX(2px)',
                        transition: 'transform 200ms cubic-bezier(0.4, 0, 0.2, 1)',
                      }}
                      className="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-md ring-0"
                    />
                  </button>
                </div>

                {esBienAsignadoFuncionario && (
                  <div className="mt-4 pt-4 border-t border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={etiquetaCampoClase('nombreFuncionarioBienAsignado')}>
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
                        placeholder="Ej: Ing. Carlos Pérez / Juan Gómez"
                        className={inputClase('nombreFuncionarioBienAsignado')}
                        aria-invalid={!!errores.nombreFuncionarioBienAsignado}
                      />
                      {errorCampo('nombreFuncionarioBienAsignado')}
                    </div>

                    <div>
                      <label className={etiquetaCampoClase('placaInventarioBien')}>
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
                        placeholder="Ej: ESAP-INV-2024-0084 / S/N 847291"
                        className={inputClase('placaInventarioBien')}
                        aria-invalid={!!errores.placaInventarioBien}
                      />
                      {errorCampo('placaInventarioBien')}
                    </div>

                    <div className="md:col-span-2 space-y-3">
                      <div>
                        <label className={labelClase}>
                          <span className="inline-flex items-center gap-1.5">
                            <Link2 className="w-3.5 h-3.5 text-slate-400" />
                            Enlace / Soporte de entrega o asignación
                          </span>
                          <span className="text-slate-400 font-normal ml-2">(opcional si adjunta archivo abajo)</span>
                        </label>
                        <input
                          type="url"
                          value={soporteBienAsignadoUrl}
                          onChange={(e) => setSoporteBienAsignadoUrl(e.target.value)}
                          placeholder="https://drive.google.com/... o enlace a acta de entrega"
                          className={inputClase('soporteBienAsignadoUrl')}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className={labelClase}>
                          <span className="inline-flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-slate-400" />
                            Anexo / Soporte Documental del Bien (PDF o Imagen)
                          </span>
                          <span className="text-slate-400 font-normal ml-2">(opcional)</span>
                        </label>

                        {archivoSoporteBien ? (
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/80 border border-amber-200">
                            <div className="flex items-center gap-2 min-w-0">
                              <Paperclip className="w-4 h-4 text-amber-600 shrink-0" />
                              <span className="text-xs font-semibold text-amber-900 truncate">
                                {archivoSoporteBien.name}
                              </span>
                              <span className="text-[10px] text-amber-600 shrink-0">
                                ({(archivoSoporteBien.size / 1024).toFixed(1)} KB)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setArchivoSoporteBien(null)}
                              className="p-1 rounded-lg hover:bg-amber-100 text-amber-700 transition-colors"
                              title="Quitar archivo"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <label className="flex items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-400 bg-slate-50/50 hover:bg-amber-50/30 cursor-pointer transition-all">
                            <Upload className="w-4 h-4 text-slate-500" />
                            <span className="text-xs font-medium text-slate-600">
                              Adjuntar PDF, oficio, acta de entrega o constancia (PNG/JPG)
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

              <div className="md:col-span-2">
                <label className={etiquetaCampoClase('descripcion')}>
                  Descripción de la solicitud
                  <span className="text-rose-500 ml-1">*</span>
                </label>
                <textarea
                  ref={descripcionRef}
                  rows={5}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Describa detalladamente la novedad: síntoma, momento en que se detectó, personas afectadas, intentos de solución, etc."
                  className={`${inputClase('descripcion')} resize-none leading-relaxed`}
                  aria-invalid={!!errores.descripcion}
                />
                <div className="flex items-center justify-between mt-1">
                  <p className="text-xs text-slate-400">Mínimo 10 caracteres</p>
                  {errores.descripcion ? (
                    <p className="inline-flex items-center gap-1 text-xs text-rose-600 font-semibold"><AlertCircle className="w-3 h-3" />{errores.descripcion}</p>
                  ) : (
                    <p className="text-xs text-slate-400">{descripcion.length} caracteres</p>
                  )}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className={etiquetaCampoClase('archivos')}>
                  <span className="inline-flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5 text-slate-400" />
                    Adjuntar evidencias
                  </span>
                  <span className={ayudaCampoClase('archivos', 'text-slate-400 font-normal ml-2')}>
                    (opcional — imágenes, videos MP4/WEBM/MOV o PDF, hasta 20MB cada uno)
                  </span>
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setArrastrando(true);
                  }}
                  onDragLeave={() => setArrastrando(false)}
                  onDrop={onDrop}
                  onClick={() => inputFileRef.current?.click()}
                  className={`group cursor-pointer select-none rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-all ${
                    arrastrando
                      ? 'border-amber-500 bg-amber-50'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-amber-400'
                  }`}
                >
                  <UploadCloud
                    className={`mx-auto mb-2 transition-all ${
                      arrastrando ? 'text-amber-600 scale-110' : 'text-slate-400 group-hover:text-amber-500'
                    }`}
                    style={{ width: 36, height: 36 }}
                  />
                  <p className="text-sm font-semibold text-slate-700">
                    Arrastra tus archivos aquí o haz clic para seleccionar
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {archivos.length === 0
                      ? 'Adjunta fotos, videos, planos, recibos o PDF de soporte a la solicitud'
                      : `${archivos.length} archivo(s) seleccionados · ${totalSubidosOk}/${archivos.length} subido(s) OK`}
                  </p>
                  <input
                    ref={inputFileRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/gif,image/webp,image/heic,image/heif,application/pdf,video/mp4,video/webm,video/quicktime,video/x-m4v,video/x-msvideo,video/mpeg"
                    className="hidden"
                    onChange={(e) => e.target.files && agregarFiles(e.target.files)}
                  />
                </div>

                {archivos.length > 0 && (
                  <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {archivos.map((a) => (
                      <li
                        key={a.localId}
                        className={`relative rounded-xl border bg-white p-2 text-xs shadow-sm ${
                          a.error
                            ? 'border-rose-300'
                            : a.evidencia
                            ? 'border-emerald-300 bg-emerald-50/40'
                            : subeFiles
                            ? 'border-amber-200 bg-amber-50/30'
                            : 'border-slate-200'
                        }`}
                      >
                        <div className="aspect-square w-full overflow-hidden rounded-lg bg-slate-100 flex items-center justify-center mb-2">
                          {a.preview && ES_IMAGEN(a.file.type) ? (
                            <img
                              src={a.preview}
                              alt={a.file.name}
                              className="w-full h-full object-cover"
                            />
                          ) : a.preview && ES_VIDEO(a.file.type) ? (
                            <video
                              src={a.preview}
                              className="w-full h-full object-cover"
                              muted
                              playsInline
                              preload="metadata"
                            />
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-slate-500 p-2">
                              <File style={{ width: 22, height: 22 }} />
                              <span className="font-medium line-clamp-2 text-center">{a.file.name.split('.').pop()?.toUpperCase()}</span>
                            </div>
                          )}
                        </div>
                        <p className="font-medium text-slate-700 line-clamp-1" title={a.file.name}>
                          {a.file.name}
                        </p>
                        <p className="text-slate-500 mb-1">{TAMANO_HUMANO(a.file.size)}</p>
                        {subeFiles && !a.evidencia && !a.error ? (
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mb-1">
                            <div
                              className="h-full bg-amber-500 transition-all"
                              style={{ width: `${a.progreso}%` }}
                            />
                          </div>
                        ) : a.error ? (
                          <p className="text-rose-600 font-medium">{a.error}</p>
                        ) : a.evidencia ? (
                          <p className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 style={{ width: 12, height: 12 }} /> Subido OK
                          </p>
                        ) : null}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!enviando && !subeFiles) removerArchivo(a.localId);
                          }}
                          disabled={enviando || subeFiles}
                          className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/90 border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 shadow-sm transition-colors disabled:opacity-50"
                          aria-label="Quitar archivo"
                        >
                          <Trash2 style={{ width: 13, height: 13 }} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="md:col-span-2">
                <label className={labelClase}>
                  <span className="inline-flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-slate-400" />
                    URL de evidencia (opcional legacy)
                  </span>
                </label>
                <input
                  type="text"
                  value={evidenciaInicialUrl}
                  onChange={(e) => setEvidenciaInicialUrl(e.target.value)}
                  placeholder="Alternativa: pega aquí una URL externa (Drive, Dropbox, etc.)"
                  className={inputClase('evidenciaInicialUrl')}
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-900 space-y-1">
                <p className="font-bold">Antes de radicar</p>
                <ul className="list-disc list-inside space-y-0.5 text-amber-800">
                  <li>El consecutivo, fecha y hora de radicación se generan automáticamente en el servidor.</li>
                  <li>Su solicitud quedará en estado <strong>RECIBIDA</strong> y será analizada por el equipo UMI.</li>
                  <li>Podrá consultar el estado en la sección <strong>Mis Solicitudes</strong>.</li>
                </ul>
              </div>
            </div>
          </div>
        </form>

        <div className="flex items-center justify-end gap-3 p-5 border-t border-slate-100 bg-slate-50/60">
          <button
            type="button"
            onClick={onClose}
            disabled={enviando}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={enviando || subeFiles}
            onClick={manejarEnvio}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm shadow-amber-500/20 transition-all active:scale-[0.98] disabled:opacity-60 disabled:active:scale-100"
          >
            {enviando || subeFiles ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-white/50 border-t-white animate-spin" />
                {subeFiles && !enviando ? `Subiendo archivos ${totalSubidosOk}/${archivos.length}...` : 'Radicando...'}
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
    </div>
    </div>
  );
};
