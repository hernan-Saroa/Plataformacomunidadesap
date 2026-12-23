import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Loader2 } from 'lucide-react';
import { useRevisionProgramacion, invalidarProgramacion } from '../services/actualizacionProgramacion';
import {
  getPeriodos, crearPeriodoPlataforma, getImpactoActivacion, activarPeriodoPlataforma, cerrarPeriodoPlataforma,
  getImpactoEliminacion, eliminarPeriodoPlataforma, type ImpactoEliminacion,
  getReactivaciones, type Reactivacion,
  type PeriodoPlataforma, type RespuestaPeriodos,
  type ImpactoActivacion,
} from '../services/api/periodosApi';
import { ConsumoDocente } from './ConsumoDocente';
import { CargaAsignaturasPeriodo } from './CargaAsignaturasPeriodo';
import { ModalConfirmacion } from './ModalConfirmacion';
import { ActivarExtraordinario } from './ActivarExtraordinario';
import { HistorialReactivaciones, ReactivarPeriodo } from './ReactivarPeriodo';
import { accionesDePublicacion } from './useEstadoPublicacion';
import { OPCIONES_ALCANCE, ReutilizarPeriodo } from './ReutilizarPeriodo';
import type { AlcanceReutilizacion } from '../services/api/cargaProgramacionApi';

import {
  getEstadoPublicacion, publicarProgramacion, retirarProgramacion, cerrarProgramacion,
  getPendientesCierre, marcarExcepcion,
  type EstadoPublicacion, type PendienteCierre,
} from '../services/api/catalogoApi';

/** Periodos compartidos de la plataforma; las ofertas pasan a ser del grupo. */
const ESTADO_PERIODO: Record<PeriodoPlataforma['estadoPlataforma'], string> = {
  planeacion: 'En planeación', concertacion: 'En concertación', en_curso: 'En curso', cerrado: 'Cerrado',
};

interface GestionOfertasProps {
  puedeAbrirProgramasAcademicos?: boolean;
  abrirProgramasAcademicos?: () => void;
  periodoParaCarga?: string;
}

export function GestionOfertas({ puedeAbrirProgramasAcademicos = false, abrirProgramasAcademicos, periodoParaCarga }: GestionOfertasProps) {
  const [periodos, setPeriodos] = useState<RespuestaPeriodos | null>(null);
  const [importarId, setImportarId] = useState<string | null>(periodoParaCarga ?? null);
  const revisionPeriodos = useRevisionProgramacion('periodos');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  // NUEVA-5a — Crear y activar. Requieren el permiso de administración; si
  // falta, el backend responde 403 y el mensaje se muestra tal cual, sin
  // traducirlo a un genérico.
  const [nuevo, setNuevo] = useState({ anio: new Date().getFullYear(), semestre: 1 as 1 | 2, fechaInicio: '', fechaFin: '' });
  // Periodo personalizado (p. ej. interperiodo): lo define quien lo crea, con nombre y código propios.
  const [personalizado, setPersonalizado] = useState(false);
  const [nombrePers, setNombrePers] = useState('');
  const [sufijoPers, setSufijoPers] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [avisoAdmin, setAvisoAdmin] = useState('');
  // Reutilizar los datos de otro periodo: al crear uno nuevo (opcional) o desde la tarjeta de un periodo.
  const [reusoNuevo, setReusoNuevo] = useState<{ origen: string; alcance: AlcanceReutilizacion }>({ origen: '', alcance: 'catalogo' });
  const [reutilizar, setReutilizar] = useState<{ id: string; origen?: string; alcance?: AlcanceReutilizacion; revisar?: boolean } | null>(null);

  // NUEVA-1 (EFDS-1937) — Publicación de la programación por periodo. El estado
  // por periodo se consulta y se refresca tras publicar/retirar.
  const [pubs, setPubs] = useState<Record<string, EstadoPublicacion>>({});
  const [pubOcupado, setPubOcupado] = useState<string | null>(null);
  const [avisoPub, setAvisoPub] = useState('');
  // EFDS-1941 — lista de franjas que impiden cerrar, para marcarlas como excepción.
  const [verPend, setVerPend] = useState<string | null>(null);
  const [pendCierre, setPendCierre] = useState<Record<string, PendienteCierre[]>>({});
  const [confirmacion, setConfirmacion] = useState<
    | { tipo: 'excepcion'; id: string; idFranja: string }
    | { tipo: 'cierre'; periodo: PeriodoPlataforma }
    | { tipo: 'cierre-extraordinario'; periodo: PeriodoPlataforma }
    | { tipo: 'activacion'; id: string; impacto: ImpactoActivacion }
    | { tipo: 'eliminacion'; impacto: ImpactoEliminacion }
    | null
  >(null);
  const [confirmando, setConfirmando] = useState(false);
  // EFDS-2370 — Reactivar un periodo cerrado y ver el historial de reactivaciones.
  const [reactivar, setReactivar] = useState<PeriodoPlataforma | null>(null);
  // EFDS-2346 — Un extraordinario en curso a la vez que el principal, uno por vez.
  const [extraordinario, setExtraordinario] = useState<PeriodoPlataforma | null>(null);
  const [reactivaciones, setReactivaciones] = useState<Reactivacion[]>([]);
  const [verHistorial, setVerHistorial] = useState<string | null>(null);
  const disparadorConfirmacion = useRef<HTMLButtonElement | null>(null);

  const cargarPubs = (lista: PeriodoPlataforma[]) =>
    Promise.all(lista.map((o) =>
      getEstadoPublicacion(o.idPeriodo).then((e) => [o.idPeriodo, e] as const).catch(() => null),
    )).then((pares) => {
      const map: Record<string, EstadoPublicacion> = {};
      for (const p of pares) if (p) map[p[0]] = p[1];
      setPubs(map);
    });

  // Solo lo consulta quien gestiona periodos; si falla, la pantalla sigue y no ofrece el historial.
  const cargarReactivaciones = async (datos: RespuestaPeriodos) =>
    setReactivaciones(datos.permisos.crear ? await getReactivaciones().catch(() => []) : []);

  const recargar = async () => {
    const datos = await getPeriodos();
    setPeriodos(datos);
    void cargarReactivaciones(datos);
    await cargarPubs(datos.periodos);
    return datos;
  };

  const publicar = async (id: string) => {
    setAvisoPub('');
    setPubOcupado(id);
    try {
      const e = await publicarProgramacion(id);
      setPubs((prev) => ({ ...prev, [id]: e }));
    } catch (err: any) {
      setAvisoPub(err?.message || 'No se pudo publicar la programación.');
    } finally {
      setPubOcupado(null);
    }
  };

  const retirar = async (id: string) => {
    setAvisoPub('');
    setPubOcupado(id);
    try {
      const e = await retirarProgramacion(id);
      setPubs((prev) => ({ ...prev, [id]: e }));
    } catch (err: any) {
      setAvisoPub(err?.message || 'No se pudo retirar la publicación.');
    } finally {
      setPubOcupado(null);
    }
  };

  const abrirExcepciones = async (id: string) => {
    if (verPend === id) { setVerPend(null); return; }
    setAvisoPub('');
    try {
      const lista = await getPendientesCierre(id);
      setPendCierre((prev) => ({ ...prev, [id]: lista }));
      setVerPend(id);
    } catch (err: any) {
      setAvisoPub(err?.message || 'No se pudieron cargar las franjas pendientes.');
    }
  };

  const excepcion = async (id: string, idFranja: string) => {
    setAvisoPub('');
    try {
      const e = await marcarExcepcion(id, idFranja);
      setPubs((prev) => ({ ...prev, [id]: e }));
      const lista = await getPendientesCierre(id);
      setPendCierre((prev) => ({ ...prev, [id]: lista }));
      if (lista.length === 0) setVerPend(null);
    } catch (err: any) {
      setAvisoPub(err?.message || 'No se pudo marcar la excepción.');
    }
  };

  // NUEVA-5b (EFDS-1941) — Cerrar solo la programación. Al cerrarse queda
  // inmutable, así que se recarga para que la tarjeta muestre el estado.
  const cerrar = async (periodo: PeriodoPlataforma) => {
    const id = periodo.idPeriodo;
    setAvisoPub('');
    setPubOcupado(id);
    let cerrado = false;
    try {
      await cerrarProgramacion(id);
      cerrado = true;
      invalidarProgramacion('periodos', 'programacion', 'publicaciones');
      await recargar();
    } catch (err: any) {
      setAvisoPub(cerrado
        ? 'La programación se cerró, pero no se pudo actualizar la lista. Vuelva a consultarla.'
        : err?.message || 'No se pudo cerrar la programación.');
    } finally {
      setPubOcupado(null);
    }
  };

  const crear = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setAvisoAdmin('');
    let creado = false;
    try {
      const codigoPers = `${nuevo.anio}-${sufijoPers.trim().toUpperCase()}`;
      await crearPeriodoPlataforma(personalizado
        ? { tipo: 'personalizado', anio: nuevo.anio, codigo: codigoPers, nombre: nombrePers.trim(), fechaInicio: nuevo.fechaInicio, fechaFin: nuevo.fechaFin }
        : nuevo);
      creado = true;
      const actualizados = await recargar();
      const periodoCreado = actualizados.periodos.find((p) => personalizado ? p.codigo === codigoPers : (p.anio === nuevo.anio && p.semestre === nuevo.semestre));
      if (personalizado) { setNombrePers(''); setSufijoPers(''); setPersonalizado(false); }
      if (periodoCreado && reusoNuevo.origen) {
        // Se abre la copia ya revisada: la persona ve qué se copiaría y confirma.
        setReutilizar({ id: periodoCreado.idPeriodo, origen: reusoNuevo.origen, alcance: reusoNuevo.alcance, revisar: true });
        setImportarId(null);
        setReusoNuevo({ origen: '', alcance: 'catalogo' });
      } else {
        setImportarId(periodoCreado?.idPeriodo ?? null);
      }
      setNuevo({ ...nuevo, fechaInicio: '', fechaFin: '' });
    } catch (err: any) {
      setAvisoAdmin(creado
        ? 'El periodo se creó, pero no se pudo actualizar la lista. Vuelva a consultarla antes de reintentar.'
        : err?.message || 'No se pudo crear el periodo.');
    } finally {
      setGuardando(false);
    }
  };

  const activar = async (id: string) => {
    setAvisoAdmin('');
    try {
      const impacto = await getImpactoActivacion(id);
      setConfirmacion({ tipo: 'activacion', id, impacto });
    } catch (err: any) {
      setAvisoAdmin(err?.message || 'No se pudo consultar el impacto de la activación.');
    }
  };

  // Bug QA 18-nov: eliminar un periodo. Primero se consulta el impacto y se muestra; el servidor decide si se puede.
  const eliminar = async (id: string) => {
    setAvisoAdmin('');
    try {
      const impacto = await getImpactoEliminacion(id);
      if (!impacto.eliminable) { setAvisoAdmin(impacto.motivo || 'Este periodo no se puede eliminar.'); return; }
      setConfirmacion({ tipo: 'eliminacion', impacto });
    } catch (err: any) {
      setAvisoAdmin(err?.message || 'No se pudo consultar qué se eliminaría.');
    }
  };
  const confirmarEliminacion = async (impacto: ImpactoEliminacion) => {
    try {
      await eliminarPeriodoPlataforma(impacto.id);
      setAvisoAdmin(`Periodo ${impacto.codigo} eliminado.`);
      await recargar();
    } catch (err: any) {
      setAvisoAdmin(err?.message || 'No se pudo eliminar el periodo.');
    }
  };

  const confirmarActivacion = async (id: string) => {
    let activado = false;
    try {
      await activarPeriodoPlataforma(id);
      activado = true;
      await recargar();
    } catch (err: any) {
      setAvisoAdmin(activado
        ? 'El periodo se activó, pero no se pudo actualizar la lista. Vuelva a consultarla.'
        : err?.message || 'No se pudo activar el periodo.');
    }
  };

  const cerrarExtraordinario = async (p: PeriodoPlataforma) => {
    try {
      await cerrarPeriodoPlataforma(p.idPeriodo);
      setAvisoAdmin(`Periodo extraordinario ${p.codigo} cerrado.`);
      await recargar();
    } catch (err: any) {
      setAvisoAdmin(err?.message || 'No se pudo cerrar el periodo.');
    }
  };

  const ejecutarConfirmacion = async () => {
    if (!confirmacion || confirmando) return;
    const actual = confirmacion;
    setConfirmando(true);
    try {
      if (actual.tipo === 'excepcion') await excepcion(actual.id, actual.idFranja);
      if (actual.tipo === 'cierre') await cerrar(actual.periodo);
      if (actual.tipo === 'cierre-extraordinario') await cerrarExtraordinario(actual.periodo);
      if (actual.tipo === 'activacion') await confirmarActivacion(actual.id);
      if (actual.tipo === 'eliminacion') await confirmarEliminacion(actual.impacto);
    } finally { setConfirmando(false); setConfirmacion(null); }
  };

  useEffect(() => {
    let vigente = true;
    getPeriodos()
      .then(async (data) => {
        if (!vigente) return;
        setPeriodos(data);
        void cargarReactivaciones(data);
        await cargarPubs(data.periodos);
      })
      .catch((e) => { if (vigente) setError(e?.message || 'No se pudieron cargar los periodos.'); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [revisionPeriodos]);

  return (
    <div className="space-y-4">
      {confirmacion && (
        <ModalConfirmacion
          retornarFoco={disparadorConfirmacion.current}
          titulo={confirmacion.tipo === 'eliminacion' ? `Eliminar el periodo ${confirmacion.impacto.codigo}` : confirmacion.tipo === 'activacion' ? `Activar periodo ${confirmacion.impacto.codigo}` : confirmacion.tipo === 'cierre' ? `Cerrar programación de ${confirmacion.periodo.codigo}` : confirmacion.tipo === 'cierre-extraordinario' ? `Cerrar el periodo extraordinario ${confirmacion.periodo.codigo}` : 'Marcar franja como excepción'}
          onCancelar={() => setConfirmacion(null)} onConfirmar={ejecutarConfirmacion} ocupado={confirmando}
          advertencia={confirmacion.tipo === 'eliminacion'
            ? 'Esta acción no se puede deshacer: se borra el periodo y todo lo que se programó en él.'
            : confirmacion.tipo === 'activacion'
            ? (confirmacion.impacto.advertencia || 'La activación cambiará el estado de los periodos indicados.')
            : confirmacion.tipo === 'cierre-extraordinario'
            ? 'El periodo quedará solo para consulta en Programación Académica y no se podrán crear PTA nuevos en él. Los PTA que ya tiene se conservan como están. El periodo principal no cambia.'
            : confirmacion.tipo === 'cierre'
              ? 'Esta acción no se puede deshacer. Después no se podrán crear grupos en esta programación.'
              : 'La franja no pasará por aprobación y no impedirá cerrar la programación.'}
        >
          {confirmacion.tipo === 'activacion' && (() => {
            const impacto = confirmacion.impacto;
            const activo = periodos?.periodos.find((p) => p.esActivo && p.idPeriodo !== confirmacion.id)?.codigo;
            return <>
              <p><strong>{impacto.ptasATerminar === null ? 'No se pudo determinar cuántos PTA' : `${impacto.ptasATerminar} PTA`}</strong> quedarán terminados.</p>
              {impacto.porPeriodo.length > 0 && <ul className="list-disc space-y-1 pl-5" aria-label="PTA por periodo">
                {impacto.porPeriodo.map((p) => <li key={p.codigo}>{p.codigo}: <strong>{p.ptas} PTA</strong></li>)}
              </ul>}
              {activo && <p>El periodo activo actual <strong>{activo}</strong> {impacto.periodosAPlaneacion.includes(activo) ? 'pasará a planeación' : impacto.periodosACerrar.includes(activo) ? 'se cerrará' : 'dejará de estar activo'}.</p>}
              {impacto.periodosACerrar.length > 0 && <p>Se cerrarán: {impacto.periodosACerrar.join(', ')}.</p>}
              {impacto.periodosAPlaneacion.length > 0 && <p>Pasarán a planeación: {impacto.periodosAPlaneacion.join(', ')}.</p>}
            </>;
          })()}
          {confirmacion.tipo === 'eliminacion' && (() => {
            const i = confirmacion.impacto;
            return <>
              <p>Se eliminará el periodo <strong>{i.codigo}</strong> con todo lo que tiene:</p>
              <ul className="list-disc space-y-1 pl-5" aria-label="Qué se elimina">
                <li><strong>{i.ofertas}</strong> oferta(s) de programas por CETAP y {i.cetaps} activación(es) de CETAP</li>
                <li><strong>{i.grupos}</strong> grupo(s) con <strong>{i.sesiones}</strong> sesión(es) y sus docentes asignados</li>
                <li><strong>{i.concertaciones}</strong> concertación(es) de docencia</li>
                {i.programas > 0 && <li>{i.programas} programa(s) creados para este periodo quedan sin periodo (no se borran)</li>}
              </ul>
              <p>No tiene PTA de docentes: por eso se puede eliminar.</p>
            </>;
          })()}
          {confirmacion.tipo === 'cierre' && <p>Se cerrará la programación del periodo <strong>{confirmacion.periodo.codigo}</strong>.</p>}
          {confirmacion.tipo === 'cierre-extraordinario' && <p>¿Confirma el cierre de <strong>{confirmacion.periodo.codigo}</strong>?</p>}
          {confirmacion.tipo === 'excepcion' && <p>¿Confirmas que esta franja debe quedar como excepción?</p>}
        </ModalConfirmacion>
      )}
      {extraordinario && (
        <ActivarExtraordinario periodo={extraordinario} principal={periodos?.periodos.find((p) => p.esActivo)?.codigo}
          retornarFoco={disparadorConfirmacion.current} onCerrar={() => setExtraordinario(null)}
          alActivar={async () => {
            const { codigo } = extraordinario;
            setExtraordinario(null);
            setAvisoAdmin(`Periodo ${codigo} activado como extraordinario.`);
            await recargar().catch(() => setAvisoAdmin(`El periodo ${codigo} se activó, pero no se pudo actualizar la lista. Vuelva a consultarla.`));
          }} />
      )}
      {reactivar && (
        <ReactivarPeriodo periodo={reactivar} retornarFoco={disparadorConfirmacion.current} onCerrar={() => setReactivar(null)}
          alReactivar={async () => {
            const { codigo } = reactivar;
            setReactivar(null);
            setAvisoAdmin(`Periodo ${codigo} reactivado: quedó en planeación.`);
            await recargar().catch(() => setAvisoAdmin(`El periodo ${codigo} se reactivó, pero no se pudo actualizar la lista. Vuelva a consultarla.`));
          }} />
      )}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <h3 className="font-bold text-slate-800 text-sm mb-1 flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-[#003DA5]" /> Periodos
        </h3>
        <p className="text-xs text-slate-500">
          El periodo es el de toda la plataforma. La programación se puede editar en planeación y en curso;
          al cerrar aquí, solo se cierra su programación.
        </p>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">{error}</div>}

      {/* Aviso de publicar/retirar: el mensaje del backend, verbatim (403 para
          quien no administra; conflicto si ya hay franjas tomadas). */}
      {avisoPub && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">{avisoPub}</div>
      )}

      {cargando ? (
        <div className="flex items-center gap-2 text-sm text-slate-500 p-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando periodos…
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(periodos?.periodos ?? []).map((o) => (
            <div key={o.idPeriodo} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-sm">{o.codigo}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-[#003DA5] font-bold">
                  {o.esActivo ? 'Activo' : o.esExtraordinario ? 'Extraordinario en curso' : ESTADO_PERIODO[o.estadoPlataforma] ?? o.estadoPlataforma}
                </span>
              </div>
              <p className="text-xs text-slate-600">Programación {o.programacion.estado}</p>
              <p className="text-[11px] text-slate-400">
                {o.fechaInicio || '—'} a {o.fechaFin || '—'}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${o.programable ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                  {o.programable ? 'Programable' : 'Solo consulta'}
                </span>
                {periodos?.permisos.crear && !o.esActivo && o.estadoPlataforma !== 'en_curso' && (
                  <button
                    type="button"
                    onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; eliminar(o.idPeriodo); }}
                    className="px-2.5 py-1 rounded-lg border border-red-300 text-red-700 text-[11px] font-bold hover:bg-red-50 active:scale-95 transition-all"
                  >
                    Eliminar
                  </button>
                )}
                {/* Un periodo cerrado primero se reactiva (justificación y soporte); «Activar» queda
                    para después, con la confirmación de su impacto. */}
                {periodos?.permisos.crear && o.estadoPlataforma === 'cerrado' && (
                  <button
                    type="button"
                    onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; setAvisoAdmin(''); setReactivar(o); }}
                    className="px-2.5 py-1 rounded-lg bg-[#003DA5] text-white text-[11px] font-bold hover:bg-blue-800 active:scale-95 transition-all"
                  >
                    Reactivar
                  </button>
                )}
                {periodos?.permisos.activarExtraordinario && !['en_curso', 'cerrado'].includes(o.estadoPlataforma)
                  && !periodos.periodos.some((p) => p.esExtraordinario) && (
                  <button
                    type="button"
                    onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; setAvisoAdmin(''); setExtraordinario(o); }}
                    className="px-2.5 py-1 rounded-lg border border-[#003DA5] text-[#003DA5] text-[11px] font-bold hover:bg-blue-50 active:scale-95 transition-all"
                  >
                    Activar como extraordinario
                  </button>
                )}
                {periodos?.permisos.crear && o.esExtraordinario && (
                  <button
                    type="button"
                    onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; setAvisoAdmin(''); setConfirmacion({ tipo: 'cierre-extraordinario', periodo: o }); }}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 text-[11px] font-bold hover:bg-slate-50 active:scale-95 transition-all"
                  >
                    Cerrar extraordinario
                  </button>
                )}
                {periodos?.permisos.activar && !o.esActivo && !o.esExtraordinario && o.estadoPlataforma !== 'cerrado' && (
                  <button
                    type="button"
                    onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; activar(o.idPeriodo); }}
                    className="px-2.5 py-1 rounded-lg bg-[#003DA5] text-white text-[11px] font-bold hover:bg-blue-800 active:scale-95 transition-all"
                  >
                    Activar
                  </button>
                )}
              </div>

              {(() => {
                const propias = reactivaciones.filter((r) => r.idPeriodo === o.idPeriodo);
                if (!propias.length) return null;
                const abierto = verHistorial === o.idPeriodo;
                return <>
                  <button type="button" aria-expanded={abierto} onClick={() => setVerHistorial(abierto ? null : o.idPeriodo)}
                    className="text-xs font-bold text-[#003DA5] underline">
                    {abierto ? 'Ocultar reactivaciones' : `Ver reactivaciones (${propias.length})`}
                  </button>
                  {abierto && <HistorialReactivaciones reactivaciones={propias} />}
                </>;
              })()}

              {/* NUEVA-1 — Publicación de la programación del periodo. Publicar
                  valida sin cruces; retirar solo si nadie tomó franjas. */}
              {(() => {
                const p = pubs[o.idPeriodo];
                if (!p) return null;
                const ocupado = pubOcupado === o.idPeriodo;
                const acciones = accionesDePublicacion(p);
                return (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                      <span className="font-semibold text-slate-600">Programación:</span>
                      <span>{p.programado} programadas</span>
                      <span className="text-emerald-600">{p.publicada} publicadas</span>
                      <span className="text-[#003DA5]">{p.tomada} tomadas</span>
                      <span className="text-emerald-700 font-semibold">{p.aprobada} aprobadas</span>
                    </div>
                    {o.programable && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {acciones.etiqueta && <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">{acciones.etiqueta}</span>}
                      {acciones.ofrecePublicar && (
                        <button type="button" disabled={ocupado || !acciones.puedePublicar}
                          onClick={() => publicar(o.idPeriodo)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 disabled:opacity-40 active:scale-95 transition-all">
                          {ocupado ? 'Publicando…' : 'Publicar programación'}
                        </button>
                      )}
                      {/* Retirar se ofrece si hay algo publicado; el backend lo rechaza verbatim si ya hay franjas tomadas. */}
                      {acciones.ofreceRetirar && (
                        <button type="button" disabled={ocupado}
                          onClick={() => retirar(o.idPeriodo)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-bold hover:bg-slate-50 disabled:opacity-40 active:scale-95 transition-all">
                          {ocupado ? 'Retirando…' : 'Retirar'}
                        </button>
                      )}
                      {/* Cerrar: el backend exige todo aprobado o en excepción y lo
                          rechaza verbatim si algo queda pendiente. */}
                      {periodos?.permisos.cerrarProgramacion && (
                      <button type="button" disabled={ocupado || p.pendientesCierre > 0}
                        onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; setConfirmacion({ tipo: 'cierre', periodo: o }); }}
                        title={p.pendientesCierre > 0 ? `${p.pendientesCierre} franjas pendientes: apruébalas o márcalas como excepción` : 'Cerrar solo la programación'}
                        className="px-2.5 py-1 rounded-lg bg-slate-700 text-white text-[11px] font-bold hover:bg-slate-800 disabled:opacity-40 active:scale-95 transition-all">
                        {ocupado ? 'Cerrando…' : 'Cerrar programación'}
                      </button>
                      )}
                      {p.pendientesCierre > 0 && (
                        <button type="button" onClick={() => abrirExcepciones(o.idPeriodo)}
                          className="px-2.5 py-1 rounded-lg border border-amber-300 text-amber-800 text-[11px] font-bold hover:bg-amber-50 active:scale-95 transition-all">
                          {verPend === o.idPeriodo ? 'Ocultar pendientes' : `Ver pendientes (${p.pendientesCierre})`}
                        </button>
                      )}
                      {p.pendientesCierre > 0 && (
                        <p className="w-full text-[11px] text-amber-800">
                          {p.pendientesCierre} franjas pendientes: apruébalas o márcalas como excepción.
                        </p>
                      )}
                    </div>
                    )}

                    {/* Lista de franjas que impiden cerrar; se marcan como excepción. */}
                    {verPend === o.idPeriodo && (pendCierre[o.idPeriodo]?.length ?? 0) > 0 && (
                      <div className="mt-1 space-y-1 border border-amber-200 rounded-lg p-2 bg-amber-50/40">
                        {pendCierre[o.idPeriodo].map((f) => (
                          <div key={f.idFranja} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="min-w-0 truncate text-slate-600">
                              {f.asignatura || 'Asignatura'} · {f.diaSemana.toLowerCase()} {f.horaInicio}–{f.horaFin}
                              <span className="ml-1 text-slate-400">({f.estado.toLowerCase()})</span>
                            </span>
                            <button type="button" onClick={(e) => { disparadorConfirmacion.current = e.currentTarget; setConfirmacion({ tipo: 'excepcion', id: o.idPeriodo, idFranja: f.idFranja }); }}
                              className="shrink-0 px-2 py-0.5 rounded border border-amber-300 text-amber-800 font-bold hover:bg-amber-100">
                              Excepción
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
              {periodos?.permisos.importar && o.programable && (
                <button type="button" onClick={() => setImportarId(importarId === o.idPeriodo ? null : o.idPeriodo)}
                  className="text-xs font-bold text-[#003DA5] underline">
                  {importarId === o.idPeriodo ? 'Ocultar carga masiva' : 'Cargar asignaturas desde Excel'}
                </button>
              )}
              {puedeAbrirProgramasAcademicos && abrirProgramasAcademicos && (
                <button type="button" onClick={abrirProgramasAcademicos}
                  className="text-xs font-bold text-[#003DA5] underline">
                  Agregar asignatura manualmente en Programas Académicos
                </button>
              )}
              {importarId === o.idPeriodo && periodos?.permisos.importar && o.programable && (
                <CargaAsignaturasPeriodo periodo={o} alTerminar={() => setAvisoAdmin(`Catálogo de ${o.codigo} actualizado.`)} />
              )}
              {periodos?.permisos.crear && o.programable && (
                <button type="button" onClick={() => setReutilizar(reutilizar?.id === o.idPeriodo ? null : { id: o.idPeriodo })}
                  className="block text-xs font-bold text-[#003DA5] underline">
                  {reutilizar?.id === o.idPeriodo ? 'Ocultar reutilizar' : 'Reutilizar datos de otro periodo'}
                </button>
              )}
              {reutilizar?.id === o.idPeriodo && periodos && (
                <ReutilizarPeriodo key={`${o.idPeriodo}-${reutilizar.origen ?? ''}-${reutilizar.alcance ?? ''}`} destino={o} periodos={periodos.periodos}
                  origenInicial={reutilizar.origen} alcanceInicial={reutilizar.alcance} revisarAlAbrir={reutilizar.revisar}
                  onCerrar={() => setReutilizar(null)}
                  alTerminar={(r) => setAvisoAdmin(`Datos de ${r.origen.codigo} copiados en ${r.destino.codigo}.`)} />
              )}
            </div>
          ))}
        </div>
      )}

      {(periodos?.legado?.length ?? 0) > 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
          <h4 className="font-bold text-sm">Periodos anteriores al modelo único</h4>
          {periodos!.legado.map((p) => <p key={p.idPeriodo} className="text-xs text-slate-600">{p.codigo} · {p.nombre}: {p.motivo}</p>)}
        </div>
      )}

      {/* Crear el periodo compartido de la plataforma mediante el PTA. */}
      {periodos?.permisos.crear && <form onSubmit={crear} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <h4 className="font-bold text-slate-800 text-sm">Crear periodo</h4>
        <p className="text-xs text-slate-500">
          Nace <strong>en planeación</strong>. Activarlo muestra primero cuántos PTA se terminarán.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Año</span>
            <input required type="number" min={2020} max={2050} value={nuevo.anio}
              onChange={(e) => setNuevo({ ...nuevo, anio: Number(e.target.value) })}
              className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Semestre</span>
            <select aria-label="Tipo de periodo" value={personalizado ? 'personalizado' : String(nuevo.semestre)}
              onChange={(e) => {
                if (e.target.value === 'personalizado') setPersonalizado(true);
                else { setPersonalizado(false); setNuevo({ ...nuevo, semestre: Number(e.target.value) as 1 | 2 }); }
              }}
              className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20">
              <option value="1">Primero</option>
              <option value="2">Segundo</option>
              <option value="personalizado">Personalizado (lo defino yo)</option>
            </select>
          </label>
          {personalizado && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Nombre del periodo</span>
                <input required type="text" maxLength={120} value={nombrePers} placeholder="Ej.: Interperiodo 2027"
                  onChange={(e) => setNombrePers(e.target.value)}
                  className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Código ({nuevo.anio}-…, 1 a 5 letras o dígitos)</span>
                <input required type="text" maxLength={5} value={sufijoPers} placeholder="INT"
                  onChange={(e) => setSufijoPers(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  className="border border-slate-200 rounded-lg px-2 py-2 text-sm uppercase outline-none focus:ring-2 focus:ring-blue-500/20" />
              </label>
            </>
          )}
          <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Inicio</span>
            <input required type="date" value={nuevo.fechaInicio}
              onChange={(e) => setNuevo({ ...nuevo, fechaInicio: e.target.value })}
              className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Fin</span>
            <input required type="date" value={nuevo.fechaFin}
              onChange={(e) => setNuevo({ ...nuevo, fechaFin: e.target.value })}
              className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20" />
          </label>
          </div>
        </div>
        {(periodos?.periodos.length ?? 0) > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Reutilizar datos de (opcional)</span>
              <select aria-label="Reutilizar datos de otro periodo" value={reusoNuevo.origen}
                onChange={(e) => setReusoNuevo({ ...reusoNuevo, origen: e.target.value })}
                className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20">
                <option value="">No reutilizar: empezar vacío</option>
                {periodos!.periodos.map((p) => <option key={p.idPeriodo} value={p.idPeriodo}>{p.codigo}</option>)}
              </select>
            </label>
            {reusoNuevo.origen && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Qué reutilizar</span>
                <select aria-label="Qué reutilizar" value={reusoNuevo.alcance}
                  onChange={(e) => setReusoNuevo({ ...reusoNuevo, alcance: e.target.value as AlcanceReutilizacion })}
                  className="border border-slate-200 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20">
                  {OPCIONES_ALCANCE.map((o) => <option key={o.valor} value={o.valor}>{o.titulo}</option>)}
                </select>
                <span className="text-[11px] text-slate-500">{OPCIONES_ALCANCE.find((o) => o.valor === reusoNuevo.alcance)?.detalle} Antes de copiar verá qué se copiaría.</span>
              </label>
            )}
          </div>
        )}
        {avisoAdmin && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
            {avisoAdmin}
          </div>
        )}
        <button type="submit" disabled={guardando}
          className="px-4 py-2 rounded-lg bg-[#003DA5] text-white text-xs font-bold disabled:opacity-50 active:scale-95 transition-all">
          {guardando ? 'Creando…' : 'Crear periodo'}
        </button>
      </form>}

      {/* Consumo del docente frente al tope de cada periodo (EFDS-2516) */}
      <ConsumoDocente />
    </div>
  );
}
