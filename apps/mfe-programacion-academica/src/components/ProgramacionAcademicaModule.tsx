import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  BookOpen,
  Users,
  Building,
  Filter,
  Plus,
  Search,
  Download,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  Layers,
  MapPin,
  RefreshCw,
  Eye,
  FileCheck,
  ShieldCheck,
  Award,
  Layers3,
  ClipboardCheck,
  X
} from 'lucide-react';

import {
  getTodasLasSesiones, getAulas, getCrucesHistoricos,
  publicarProgramacion, retirarProgramacion,
  type FranjaConContexto, type ValidacionHistorico,
} from '../services/api/catalogoApi';
import { CalendarioHorario } from './CalendarioHorario';
import { PanelGrupos } from './PanelGrupos';
import { ModuleLayout, MenuGroup } from '../shared/ModuleLayout';
import { SelectorCatalogo } from './SelectorCatalogo';
import { nombreEstadoPeriodo } from './estadoPeriodo';
import { accionesDePublicacion, useEstadoPublicacion } from './useEstadoPublicacion';
import { ArbolProgramacion } from './ArbolProgramacion';
import { DisponibilidadDocente } from './DisponibilidadDocente';
import { DisponibilidadAulas } from './DisponibilidadAulas';
import { GestionOfertas } from './GestionOfertas';
import { CargaProgramacionExcel } from './CargaProgramacionExcel';
import { getMisPermisos, type MisPermisos } from '../services/api/vistaApi';
import { ConcertacionBandeja } from './ConcertacionBandeja';
import { PorAtenderProgramador } from './PorAtenderProgramador';
import { getConfiguracionConcertacion, type ConfiguracionConcertacion } from '../services/api/concertacionApi';
import { invalidarProgramacion, useRevisionProgramacion } from '../services/actualizacionProgramacion';
import { getCrucesVivos, type ConteoCrucesVivos } from '../services/api/crucesVivosApi';
import { getPeriodos, type PeriodoVista } from '../services/api/periodosApi';

interface FranjaHoraria {
  id: string;
  /** Id del grupo: lo necesita la flecha de Acción para abrir su detalle. */
  idGrupo: string | null;
  /** Ciclo del grupo. Sin esto el detalle abriría con las fechas vacías
   *  aunque estén guardadas: el mismo defecto que se corrigió en 3.2. */
  fechaInicioGrupo: string | null;
  fechaFinGrupo: string | null;
  codigo: string;
  programa: string;
  asignatura: string;
  grupo: string;
  docente: string;
  sede: string;
  aula: string;
  dia: string;
  horaInicio: string;
  horaFin: string;
  jornada: string;
  cupos: number;
  /** Los cinco estados reales del ciclo de la franja (migraciones 029-032). */
  estado: string;
  /** Código del periodo al que pertenece la franja. */
  periodoCodigo: string | null;
}

type Seccion = 'catalogo' | 'horarios' | 'aulas' | 'docentes' | 'ofertas' | 'alertas' | 'concertacion';

/** Los cinco estados del ciclo de la franja, con su etiqueta y color (§1.2). */
const BADGE_ESTADO: Record<string, { etiqueta: string; clase: string }> = {
  PROGRAMADO: { etiqueta: 'Programado', clase: 'bg-blue-50 text-blue-700 border-blue-200' },
  PUBLICADA:  { etiqueta: 'Publicada',  clase: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  TOMADA:     { etiqueta: 'Tomada',     clase: 'bg-violet-50 text-violet-700 border-violet-200' },
  APROBADA:   { etiqueta: 'Aprobada',   clase: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  DEVUELTA:   { etiqueta: 'Devuelta',   clase: 'bg-amber-50 text-amber-700 border-amber-200' },
};


/**
 * El endpoint ya devuelve programa, asignatura y docente resueltos por JOIN
 * (2.3). Lo que no exista en la base viene en null y se muestra vacío: sigue
 * sin inventarse nada, que era el vicio de la constante retirada en 2.1.
 */
function sesionAFranja(s: FranjaConContexto): FranjaHoraria {
  return {
    id: s.idFranja,
    idGrupo: s.idGrupo,
    fechaInicioGrupo: s.fechaInicioGrupo,
    fechaFinGrupo: s.fechaFinGrupo,
    codigo: s.idFranja.slice(0, 8),
    programa: s.programa ?? '',
    asignatura: s.asignatura ?? '',
    grupo: s.numeroGrupo != null ? String(s.numeroGrupo) : '',
    docente: s.docente ?? '',
    sede: '',
    aula: s.aulaCodigo ?? '',
    dia: s.diaSemana,
    horaInicio: s.horaInicio,
    horaFin: s.horaFin,
    jornada: s.jornada ?? '',
    cupos: 0,
    estado: s.estado ?? 'PROGRAMADO',
    periodoCodigo: s.periodoCodigo ?? null,
  };
}

interface ProgramacionAcademicaModuleProps {
  puedeAbrirProgramasAcademicos?: boolean;
  abrirProgramasAcademicos?: () => void;
}

export function ProgramacionAcademicaModule({
  puedeAbrirProgramasAcademicos = false,
  abrirProgramasAcademicos,
}: ProgramacionAcademicaModuleProps) {
  const revisionProgramacion = useRevisionProgramacion('programacion');
  const revisionPeriodos = useRevisionProgramacion('periodos');
  const [seccion, setSeccion] = useState<Seccion>('horarios');
  const [cargaSolicitada, setCargaSolicitada] = useState<string | undefined>();
  const [jornada, setJornada] = useState('TODAS');
  const [verCargaExcel, setVerCargaExcel] = useState(false);
  // Arranca VACÍO y se llena desde la base. Antes salía de una constante del
  // front, así que el panel decía "4 franjas activas" con la base en 0.
  const [scheduleList, setScheduleList] = useState<FranjaHoraria[]>([]);
  const [totalAulas, setTotalAulas] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  // 3.6 — Detalle del grupo que abre la flecha de Acción.
  const [detalle, setDetalle] = useState<FranjaHoraria | null>(null);
  // 3.9 — Cruces del histórico. Se cargan aparte del panel: son otra fuente.
  const [historico, setHistorico] = useState<ValidacionHistorico | null>(null);
  // EFDS-2315 — La concertación es el ÚNICO camino para concertar la docencia (nov-2026): la
  // antigua «Aprobación territorial» ya no se muestra. El submódulo aparece SIEMPRE —también al
  // superusuario sin nada que concertar—; quién decide qué lo filtra el backend con los permisos del PTA.
  const [concertacion, setConcertacion] = useState<ConfiguracionConcertacion | null>(null);
  const [errorConcertacion, setErrorConcertacion] = useState('');
  // EFDS-2342 — quién asigna docentes y no programa (PROGRAMADOR_DOCENTE_<NIVEL>) solo ve la
  // programación y la asignación: el resto le respondería 403. El servidor decide; esto solo ordena el menú.
  const [misPermisos, setMisPermisos] = useState<MisPermisos | null>(null);
  useEffect(() => { getMisPermisos().then(setMisPermisos).catch(() => setMisPermisos(null)); }, []);
  useEffect(() => {
    getConfiguracionConcertacion()
      .then((c) => { setConcertacion(c); setErrorConcertacion(''); })
      .catch((e) => { setConcertacion(null); setErrorConcertacion(e?.message || 'No se pudo consultar la concertación.'); });
  }, []);

  // §1.0 — El periodo como CONTEXTO. Todo lo que se ve debajo pertenece al
  // periodo seleccionado en la cabecera; se persiste entre recargas.
  const [periodos, setPeriodos] = useState<PeriodoVista[]>([]);
  const [periodoError, setPeriodoError] = useState('');
  const [periodoSel, setPeriodoSel] = useState<string>(() => {
    try { return localStorage.getItem('prog-periodo-sel') || ''; } catch { return ''; }
  });
  const periodoActual = periodos.find((p) => p.idPeriodo === periodoSel) || null;
  const periodoProgramable = periodoActual?.modelo === 'plataforma'
    ? periodoActual.programable
    : periodoActual?.estado !== 'cerrado';

  useEffect(() => {
    let vigente = true;
    getPeriodos().then((respuesta) => {
      if (!vigente) return;
      const lista: PeriodoVista[] = [...respuesta.periodos, ...respuesta.legado];
      setPeriodoError('');
      setPeriodos(lista);
      setPeriodoSel((actual) => {
        if (actual && lista.some((p) => p.idPeriodo === actual)) return actual;
        const def = respuesta.periodos.find((p) => p.esActivo) || respuesta.periodos[0] || respuesta.legado[0];
        return def ? def.idPeriodo : '';
      });
    }).catch((e) => {
      if (!vigente) return;
      // 403 = el perfil no programa ningún nivel (p. ej. la jefatura, que solo revisa y aprueba).
      if (e?.status === 403) { setSoloRevision(true); return; }
      setPeriodoError(e?.message || 'No se pudieron consultar los periodos.');
    });
    return () => { vigente = false; };
  }, [revisionPeriodos]);

  // Perfil de REVISIÓN (jefatura): no programa, así que no ve la cabecera de periodo, los indicadores ni las
  // secciones de programación —todas piden permisos que no tiene y solo mostraban errores—. Ve lo suyo:
  // la concertación y, si es jefatura territorial, la aprobación. Antes veía «Sin periodos» y «No tiene permisos».
  const [soloRevision, setSoloRevision] = useState(false);
  useEffect(() => {
    if (!soloRevision) return;
    setSeccion('concertacion');
  }, [soloRevision]);

  const elegirPeriodo = (id: string) => {
    setPeriodoSel(id);
    try { localStorage.setItem('prog-periodo-sel', id); } catch { /* storage no disponible */ }
  };

  // §1.2 — Publicar/retirar el periodo activo DESDE la vista de programación, sin
  // ir a buscarlo a otra sección. El backend valida sin cruces al publicar y
  // rechaza retirar si alguien tomó franjas; el mensaje se muestra tal cual.
  // Se relee tras cada escritura confirmada (crear una franja cambia los conteos), no solo al cambiar de periodo.
  const [estadoPub, setEstadoPub] = useEstadoPublicacion(periodoSel);
  const [avisoPub, setAvisoPub] = useState('');
  const [pubOcupado, setPubOcupado] = useState(false);

  const publicar = async () => {
    setAvisoPub(''); setPubOcupado(true);
    try {
      const e = await publicarProgramacion(periodoSel);
      setEstadoPub(e);
      const s = await getTodasLasSesiones(periodoSel); setScheduleList(s.map(sesionAFranja));
    } catch (err: any) { setAvisoPub(err?.message || 'No se pudo publicar.'); }
    finally { setPubOcupado(false); }
  };
  const retirarPub = async () => {
    setAvisoPub(''); setPubOcupado(true);
    try {
      const e = await retirarProgramacion(periodoSel);
      setEstadoPub(e);
      const s = await getTodasLasSesiones(periodoSel); setScheduleList(s.map(sesionAFranja));
    } catch (err: any) { setAvisoPub(err?.message || 'No se pudo retirar.'); }
    finally { setPubOcupado(false); }
  };

  // Franjas y validación se recargan cada vez que cambia el periodo seleccionado.
  useEffect(() => {
    if (!periodoSel) return;
    let vivo = true;
    setCargando(true);
    const codigo = periodos.find((p) => p.idPeriodo === periodoSel)?.codigo;
    Promise.all([getTodasLasSesiones(periodoSel), getAulas(), getCrucesHistoricos(codigo)])
      .then(([sesiones, aulas, cruces]) => {
        if (!vivo) return;
        setScheduleList(sesiones.map(sesionAFranja));
        setTotalAulas(aulas.length);
        setHistorico(cruces);
      })
      .catch(() => { if (vivo) setTotalAulas(null); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [periodoSel, periodos, revisionProgramacion]);

  // EFDS-2307 — Cruces REALES de la programación viva, contados por el servidor
  // con la misma regla que rechaza los cruces al guardar. Debe dar 0; si no, el
  // panel avisa. `null` mientras carga o si falla: no se muestra un 0 inventado.
  const [crucesVivos, setCrucesVivos] = useState<ConteoCrucesVivos | null>(null);
  const [errorCrucesVivos, setErrorCrucesVivos] = useState('');
  useEffect(() => {
    if (!periodoSel) return;
    let vivo = true;
    setCrucesVivos(null); setErrorCrucesVivos('');
    getCrucesVivos(periodoSel)
      .then((c) => { if (vivo) setCrucesVivos(c); })
      .catch((e) => { if (vivo) setErrorCrucesVivos(e?.message || 'No se pudieron contar los cruces.'); });
    return () => { vivo = false; };
  }, [periodoSel, revisionProgramacion]);

  // Form state

  const totalFranjas = scheduleList.length;
  // Confirmadas = aprobadas por la jefatura (estado real, no el inventado 'CONFIRMADO').
  const totalConfirmados = scheduleList.filter(s => s.estado === 'APROBADA').length;
  // El histórico (hallazgos del Excel) es otro contador: va en el badge de Validación.
  const totalConflictosHistoricos = historico?.resumen?.total ?? 0;

  // Un solo elemento para las dos entradas de aprobación (jefatura y concertación).
  const iconoAprobacion = <ClipboardCheck className="w-5 h-5" />;
  const gruposNav: MenuGroup[] = [
    {
      title: 'GESTIÓN PRINCIPAL',
      items: [
        ...(soloRevision ? [] : ([
        // Orden del flujo: periodo → catálogo → programación → aulas → docentes → cruces → concertación.
        {
          // EFDS-1375/1941: aquí se crean, activan, publican y cierran los periodos.
          id: 'ofertas',
          label: 'Periodos',
          subtitle: 'Crear, activar, publicar y cerrar',
          icon: <Layers3 className="w-5 h-5" />,
          color: '#003DA5',
        },
        {
          // EFDS-1368: punto de entrada del flujo — nivel → programa → catálogo.
          id: 'catalogo',
          label: 'Catálogo Académico',
          subtitle: 'Nivel, programa y plan de estudios',
          icon: <BookOpen className="w-5 h-5" />,
          color: '#003DA5',
        },
        {
          id: 'horarios',
          label: 'Programación General',
          subtitle: 'Oferta académica y franjas lectivas',
          icon: <Calendar className="w-5 h-5" />,
          color: '#003DA5',
          badge: totalFranjas,
        },
        {
          id: 'aulas',
          label: 'Disponibilidad de Aulas',
          subtitle: 'Espacios físicos y capacidad',
          icon: <Building className="w-5 h-5" />,
          color: '#059669',
        },
        {
          id: 'docentes',
          label: 'Disponibilidad Docente',
          subtitle: 'Carga horaria y asignaciones',
          icon: <Users className="w-5 h-5" />,
          color: '#7C3AED',
        },
        {
          id: 'alertas',
          label: 'Validación de Cruces',
          subtitle: 'Alertas y traslapes de horario',
          icon: <AlertTriangle className="w-5 h-5" />,
          color: '#D97706',
          badge: totalConflictosHistoricos > 0 ? totalConflictosHistoricos : undefined,
        },
        ] as MenuGroup['items']).filter((i) => !!misPermisos && (i.id === 'horarios' ? misPermisos.ver.length > 0 : i.id === 'docentes' ? misPermisos.disponibilidad : misPermisos.programar.length > 0))),
        // SIEMPRE visible (también al superusuario sin nada que concertar), aun si la configuración
        // no responde: entonces el panel dice por qué. La bandeja filtra por permisos en el servidor.
        // La antigua «Aprobación territorial» (EFDS-1939) ya no se muestra: la concertación la reemplaza.
        ...[{
          id: 'concertacion',
          label: 'Concertación de la docencia',
          subtitle: !concertacion || concertacion.habilitada ? 'Revisar y aprobar la docencia de los docentes' : 'Apagada en este ambiente',
          icon: iconoAprobacion,
          color: '#003DA5',
        }],
      ],
    },
  ];


  return (
    <ModuleLayout
      moduleName="PROGRAMACIÓN ACADÉMICA"
      moduleDescription="Gestión de Franjas Horarias, Aulas y Carga Lectiva · ESAP"
      moduleIcon={<Calendar className="w-6 h-6" />}
      moduleColor="#003DA5"
      groups={gruposNav}
      activeSection={seccion}
      onSectionChange={(s) => {
        // EFDS-2311: lo que cambió otra persona (el docente acepta) también debe verse al volver; sin esto el
        // árbol se releía y la barra de conteos no, y la misma pantalla mostraba dos cifras distintas.
        if (s === 'horarios') invalidarProgramacion('programacion');
        setSeccion(s as Seccion);
      }}
    >
      {/* ── PERIODO ACTIVO (§1.0) — contexto de todo lo de abajo. El perfil de revisión no lo usa. ── */}
      {!soloRevision && (<>
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs mb-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Periodo</span>
          <select
            value={periodoSel}
            onChange={(e) => elegirPeriodo(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-[#003DA5] focus:outline-none focus:ring-2 focus:ring-[#003DA5]/20"
          >
            {periodos.length === 0 && <option value="">Sin periodos</option>}
            <optgroup label="Periodos de la plataforma">
            {periodos.filter((p) => p.modelo === 'plataforma').map((p) => (
              <option key={p.idPeriodo} value={p.idPeriodo}>
                {p.codigo} — {p.esActivo ? 'Activo' : nombreEstadoPeriodo(p.estadoPlataforma)}{p.programacion.estado === 'cerrada' ? ' · programación cerrada' : ''}
              </option>
            ))}
            </optgroup>
            {periodos.some((p) => p.modelo === 'legado') && (
              <optgroup label="Periodos anteriores al modelo único">
                {periodos.filter((p) => p.modelo === 'legado').map((p) => (
                  <option key={p.idPeriodo} value={p.idPeriodo}>{p.codigo} — {p.nombre}</option>
                ))}
              </optgroup>
            )}
          </select>
          {periodoActual && (
            <span className="text-xs text-slate-500 hidden sm:inline">
              {periodoActual.modelo === 'plataforma' ? (periodoActual.programable ? 'Programación abierta' : 'Solo consulta') : periodoActual.motivo}
            </span>
          )}
        </div>
        <p className="text-[11px] text-slate-400">
          Todo lo que ves —franjas, validación, disponibilidad— pertenece a este periodo.
        </p>
      </div>
      {periodoError && <p role="alert" className="mb-4 text-sm text-red-700">{periodoError}</p>}

      {/* ── KPI HEADER ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Franjas Activas</p>
            <h3 className="text-2xl font-black text-slate-800 mt-1">{totalFranjas}</h3>
            <p className="text-xs text-blue-600 font-medium mt-1">Periodo {periodoActual?.codigo || '—'}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#003DA5] flex items-center justify-center font-bold">
            <Calendar className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Horarios Confirmados</p>
            <h3 className="text-2xl font-black text-slate-800 mt-1">{totalConfirmados}</h3>
            <p className="text-xs text-emerald-600 font-medium mt-1">Aprobados en la concertación</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Alertas de Cruce</p>
            <h3 className={`text-2xl font-black mt-1 ${crucesVivos && crucesVivos.total > 0 ? 'text-red-600' : 'text-slate-800'}`}>
              {crucesVivos ? crucesVivos.total : '—'}
            </h3>
            {errorCrucesVivos ? (
              <p className="text-xs text-red-600 font-medium mt-1">{errorCrucesVivos}</p>
            ) : !crucesVivos ? (
              <p className="text-xs text-slate-400 font-medium mt-1">Contando cruces…</p>
            ) : crucesVivos.total === 0 ? (
              <p className="text-xs text-emerald-600 font-medium mt-1">Programación viva · sin cruces</p>
            ) : (
              <p className="text-xs text-red-600 font-medium mt-1">
                Cruces reales en la programación ({crucesVivos.aula} de aula, {crucesVivos.docente} de docente,
                {' '}{crucesVivos.grupo} de grupo): el sistema debió impedirlos. Repórtelo.
              </p>
            )}
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Aulas Asignadas</p>
            <h3 className="text-2xl font-black text-slate-800 mt-1">{totalAulas ?? '—'}</h3>
            <p className="text-xs text-purple-600 font-medium mt-1">Sedes y Territoriales</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
            <Building className="w-6 h-6" />
          </div>
        </div>
      </div>
      </>)}

      {/* ── PUBLICAR EL PERIODO (§1.2) — desde la vista de programación ── */}
      {seccion === 'horarios' && estadoPub && periodoActual && periodoProgramable && !!misPermisos?.programar.length && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs mb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-bold text-slate-700">Programación de {periodoActual.codigo}:</span>
              <span>{estadoPub.programado} programadas</span>
              <span className="text-indigo-600">{estadoPub.publicada} publicadas</span>
              <span className="text-violet-600">{estadoPub.tomada} tomadas</span>
              <span className="text-emerald-700">{estadoPub.aprobada} aprobadas</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setVerCargaExcel((v) => !v)} aria-expanded={verCargaExcel}
                className="px-3 py-2 rounded-lg border border-[#003DA5] text-[#003DA5] text-xs font-bold hover:bg-blue-50 active:scale-95 transition-all">
                {verCargaExcel ? 'Ocultar carga desde Excel' : 'Cargar desde Excel'}
              </button>
              {accionesDePublicacion(estadoPub).etiqueta && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">{accionesDePublicacion(estadoPub).etiqueta}</span>
              )}
              {accionesDePublicacion(estadoPub).ofrecePublicar && (
                <button type="button" disabled={pubOcupado || !accionesDePublicacion(estadoPub).puedePublicar} onClick={publicar}
                  className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 active:scale-95 transition-all">
                  {pubOcupado ? 'Publicando…' : 'Publicar programación'}
                </button>
              )}
              {accionesDePublicacion(estadoPub).ofreceRetirar && (
                <button type="button" disabled={pubOcupado} onClick={retirarPub}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 disabled:opacity-40 active:scale-95 transition-all">
                  {pubOcupado ? 'Retirando…' : 'Retirar publicación'}
                </button>
              )}
            </div>
          </div>
          {avisoPub && (
            <div className="mt-3 bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">{avisoPub}</div>
          )}
        </div>
      )}
      {seccion === 'horarios' && verCargaExcel && periodoActual && periodoProgramable && !!misPermisos?.programar.length && (
        <CargaProgramacionExcel key={periodoActual.idPeriodo} idPeriodo={periodoActual.idPeriodo} codigoPeriodo={periodoActual.codigo} onCerrar={() => setVerCargaExcel(false)} />
      )}

      {seccion === 'catalogo' && misPermisos?.programar.length ? <SelectorCatalogo idPeriodo={periodoSel} irACarga={() => { setCargaSolicitada(periodoSel); setSeccion('ofertas'); }} /> : null}
      {seccion === 'horarios' && !!misPermisos?.ver.length && <label className="block mb-4">Jornada (se muestra el grupo completo)
        <select aria-label="Filtrar jornada" className="border rounded-lg p-2 ml-2" value={jornada} onChange={e => setJornada(e.target.value)}>
          <option value="TODAS">Todas las jornadas</option>
          <option value="DIURNA">Diurna</option>
          <option value="NOCTURNA">Nocturna</option>
          <option value="FIN_DE_SEMANA">Fin de semana</option>
          <option value="DISTANCIA">Distancia</option>
        </select>
      </label>}
      {seccion === 'horarios' && (misPermisos
        ? <ArbolProgramacion periodo={periodoSel} permisos={misPermisos} jornada={jornada} programable={!!periodoProgramable} abrirGrupo={periodoProgramable ? (g, asignatura) => setDetalle({
            id: g.idGrupo, idGrupo: g.idGrupo, grupo: String(g.numeroGrupo), asignatura,
            fechaInicioGrupo: g.cicloInicio, fechaFinGrupo: g.cicloFin,
            codigo: '', programa: '', docente: '', sede: '', aula: '', dia: '', horaInicio: '', horaFin: '', jornada: '', cupos: g.cupoMaximo, estado: g.estado, periodoCodigo: periodoActual?.codigo ?? null,
          }) : undefined} />
        : <p role="status">No se han podido confirmar los permisos de programación.</p>)}

      {/* EFDS-1374: disponibilidad de aulas, sin revelar qué las ocupa (RN-07). */}
      {seccion === 'aulas' && <DisponibilidadAulas idPeriodo={periodoSel} />}

      {/* EFDS-1372: asignación de docente con panel de solo lectura (RN-09). */}
      {seccion === 'docentes' && misPermisos?.disponibilidad && <DisponibilidadDocente periodo={periodoSel} nivelesAsignables={misPermisos.asignar} concertacionHabilitada={!!concertacion?.habilitada} programable={!!periodoProgramable} />}

      {/* EFDS-1375: gestión de las cinco ofertas académicas. */}
      {seccion === 'ofertas' && <GestionOfertas
        periodoParaCarga={cargaSolicitada}
        puedeAbrirProgramasAcademicos={puedeAbrirProgramasAcademicos}
        abrirProgramasAcademicos={abrirProgramasAcademicos}
      />}

      {seccion === 'concertacion' && concertacion?.habilitada && !!misPermisos?.asignar.length && periodoSel && (
        <PorAtenderProgramador key={periodoSel} idPeriodo={periodoSel} />
      )}
      {seccion === 'concertacion' && concertacion?.habilitada && (
        <ConcertacionBandeja idPeriodo={periodoSel || undefined} firmaSimulada={concertacion.firmaSimulada}
          interoperabilidadPtaApagada={concertacion.interoperabilidadPta?.habilitada === false} />
      )}
      {seccion === 'concertacion' && concertacion && !concertacion.habilitada && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 space-y-2">
          <p className="font-bold">La concertación de la docencia está apagada en este ambiente.</p>
          {concertacion.motivo && <p>{concertacion.motivo}</p>}
          <p>La concertación no tiene interruptor en Programación Académica: si ve este aviso, el servicio respondió que no está disponible. Revise el servicio y vuelva a intentar.</p>
        </div>
      )}
      {seccion === 'concertacion' && !concertacion && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">No se pudo consultar la concertación.</p>
          <p>{errorConcertacion || 'Consultando…'}</p>
        </div>
      )}

      {/* 3.9 — VALIDACIÓN: cruces del HISTÓRICO, no del sistema.
          Antes esta sección mostraba alertas inventadas en el propio front.
          Ahora sale de programacion_historica y va ETIQUETADA: son hallazgos
          del Excel de 2026-1 que hoy se revisan a mano, no fallas del módulo.
          El contador "Alertas de Cruce" del panel es otro y vale 0 por diseño,
          porque el sistema rechaza el cruce al guardar. No se mezclan. */}
      {seccion === 'alertas' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <h3 className="font-bold text-slate-800 text-sm mb-1">Cruces detectados en la programación histórica</h3>
            <p className="text-xs text-slate-500">
              Hallazgos sobre la programación cargada de {historico?.periodos?.join(' y ') || '2026-1'} —
              hoy se revisan a mano. El sistema <strong>no permite crear</strong> estos cruces:
              se rechazan al guardar.
            </p>
          </div>

          {historico && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { etiqueta: 'Total detectados', valor: historico.resumen.total, color: '#B45309' },
                { etiqueta: 'Cruces de aula', valor: historico.resumen.aula, color: '#B45309' },
                { etiqueta: 'Cruces de docente', valor: historico.resumen.docente, color: '#B45309' },
              ].map((k) => (
                <div key={k.etiqueta} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{k.etiqueta}</p>
                  <h3 className="text-2xl font-black mt-1" style={{ color: k.color }}>{k.valor}</h3>
                  <p className="text-xs text-slate-500 mt-1">Origen: histórico</p>
                </div>
              ))}
            </div>
          )}

          {!historico && (
            <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
              Cargando cruces del histórico…
            </div>
          )}

          {historico && historico.cruces.length === 0 && (
            <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
              No se detectaron cruces en la programación histórica cargada.
            </div>
          )}

          <div className="space-y-3">
            {(historico?.cruces || []).map((c, i) => (
              <div key={i} className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-amber-900 text-sm">
                        {c.tipo === 'aula' ? `Aula ${c.recurso}` : c.recurso}
                      </h4>
                      <span className="px-2 py-0.5 rounded-md bg-amber-200/70 text-amber-900 text-[0.62rem] font-bold uppercase tracking-wide">
                        Cruce de {c.tipo}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[0.62rem] font-bold uppercase tracking-wide">
                        Histórico {c.periodo}
                      </span>
                    </div>
                    <p className="text-xs text-amber-800 mt-1">
                      {c.dia} de {c.horaInicio} a {c.horaFin}
                    </p>
                    <p className="text-xs text-amber-700 mt-1">
                      {c.asignaturaA} ({c.programaA}) · {c.asignaturaB} ({c.programaB})
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3.6 — Detalle del grupo. La flecha no hacía nada: era un botón sin
          onClick. Abre el calendario del grupo, que es donde ya se edita el
          horario y se retiran sesiones. */}
      {detalle && detalle.idGrupo && (
        <PanelGrupos
          titulo={`Horario del grupo ${Number(detalle.grupo) || 1} · ${detalle.asignatura || detalle.programa || 'Grupo'}`}
          onCerrar={() => setDetalle(null)}
        >
          <CalendarioHorario
            key={detalle.idGrupo}
            idGrupo={detalle.idGrupo}
            numeroGrupo={Number(detalle.grupo) || 1}
            nombreAsignatura={detalle.asignatura || detalle.programa || 'Grupo'}
            fechaInicioGrupo={detalle.fechaInicioGrupo}
            fechaFinGrupo={detalle.fechaFinGrupo}
          />
        </PanelGrupos>
      )}

    </ModuleLayout>
  );
}
