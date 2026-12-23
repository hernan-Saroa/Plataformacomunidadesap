import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Layers3, Loader2, Plus, Trash2, User, Users } from 'lucide-react';

import {
  actualizarOfertaCetapGrupo, crearGrupos, eliminarGrupo, getEstadoOfertasCetap, getGrupos, getImpactoEliminacionGrupo, getOfertasCetapGrupo,
  esSinAula, etiquetaModalidad,
  type EstadoOfertasCetap, type Grupo, type ImpactoEliminacionGrupo, type ModalidadGrupo, type OfertaCetapGrupo,
} from '../services/api/catalogoApi';
import { CalendarioHorario } from './CalendarioHorario';
import { useBorradorGrupo, useHayBorradoresGrupo } from './PanelGrupos';
import { ModalConfirmacion } from './ModalConfirmacion';

function nombreOferta(oferta: OfertaCetapGrupo): string {
  const territorial = oferta.territorial.nombre || oferta.territorial.codigo || 'Territorial sin identificar';
  return `${territorial} · ${oferta.cetap.nombre} (${oferta.cetap.codigo})`;
}

/** Quién dicta el grupo (QA-06): el docente está en las sesiones, no en el grupo. */
export function textoDocentes(g: Pick<Grupo, 'docentes' | 'sesionesSinDocente'>): string {
  const n = g.docentes?.length ?? 0;
  if (!n) return 'Sin docente';
  const base = n === 1 ? 'Docente asignado' : `${n} docentes asignados`;
  const faltan = g.sesionesSinDocente ?? 0;
  return faltan ? `${base} · ${faltan} ${faltan === 1 ? 'sesión' : 'sesiones'} sin docente` : base;
}

function SelectorOfertaCetap({ id, label, ofertas, valor, onChange, disabled, nota }: {
  id: string;
  label: string;
  ofertas: OfertaCetapGrupo[];
  valor: string;
  onChange: (idOferta: string) => void;
  disabled?: boolean;
  nota?: string;
}) {
  // Solo el selector (sin buscador), pedido de Tomás nov-2026.
  const visibles = ofertas;
  const seleccionada = ofertas.find((oferta) => oferta.idOfertaCetap === valor);

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <label htmlFor={id} className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</label>
      <select
        id={id}
        aria-label={label}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || (ofertas.length === 0 && !valor)}
        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100"
      >
        <option value="">Sin oferta CETAP</option>
        {valor && !seleccionada && <option value={valor}>Oferta {valor} (ya no disponible en este periodo)</option>}
        {visibles.map((oferta) => (
          <option key={oferta.idOfertaCetap} value={oferta.idOfertaCetap}>
            {nombreOferta(oferta)}{oferta.territorial.idSeccional ? '' : ' · Sin territorial vinculada'}
          </option>
        ))}
      </select>
      {nota && <p role="status" className="text-xs text-blue-900">{nota}</p>}
      {seleccionada && !seleccionada.territorial.idSeccional && (
        <span className="text-xs text-amber-700">Este CETAP no tiene territorial vinculada; el grupo no podrá concertarse.</span>
      )}
      {valor && !seleccionada && (
        <span className="text-xs text-amber-700">La oferta actual ya no está activa o no corresponde a este periodo. Elige otra o quítala.</span>
      )}
    </div>
  );
}

/**
 * EFDS-1370 — Grupos de la asignatura seleccionada.
 *
 * Cada grupo es una instancia INDEPENDIENTE: su docente, horario y fechas son
 * propios (RN-11). La numeración la asigna el backend, no el cliente.
 *
 * Estética ESAP: azul institucional #003DA5, mismas tarjetas y tipografía que el
 * resto del módulo.
 */
interface Props {
  idAsignatura: string;
  nombreAsignatura: string;
  codigoAsignatura: string | null;
  /** Periodo activo: los grupos se listan y se crean dentro de él (§1.0). */
  idPeriodo: string;
  irACarga?: () => void;
}

export function GestionGrupos({ idAsignatura, nombreAsignatura, codigoAsignatura, idPeriodo, irACarga }: Props) {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [creando, setCreando] = useState(false);
  const [cantidad, setCantidad] = useState(1);
  // Virtual (063): sin aula y con horario opcional, que puede definir el docente asignado.
  const [modalidad, setModalidad] = useState<ModalidadGrupo>('presencial');
  const [ofertas, setOfertas] = useState<OfertaCetapGrupo[]>([]);
  const [cargandoOfertas, setCargandoOfertas] = useState(true);
  const [errorOfertas, setErrorOfertas] = useState('');
  // Por qué no hay (o faltan) CETAP que elegir: periodo sin carga, programa no ofertado, sin territorial.
  const [estadoOfertas, setEstadoOfertas] = useState<EstadoOfertasCetap | null>(null);
  const [errorDiagnostico, setErrorDiagnostico] = useState('');
  const [ofertaEditada, setOfertaEditada] = useState<Record<string, string>>({});
  const [guardandoOferta, setGuardandoOferta] = useState<string | null>(null);
  // EFDS-1371: el horario cuelga del GRUPO, asi que se abre desde el grupo elegido.
  const [grupoSel, setGrupoSel] = useState<Grupo | null>(null);
  const [creacionGuardada, setCreacionGuardada] = useState('1|presencial');
  const [cambioHorario, setCambioHorario] = useState<{ siguiente: Grupo | null } | null>(null);
  const hayBorradores = useHayBorradoresGrupo();
  const cambiarHorario = (g: Grupo) => {
    const siguiente = grupoSel?.idGrupo === g.idGrupo ? null : g;
    if (grupoSel && hayBorradores()) setCambioHorario({ siguiente });
    else if (siguiente) abrirHorario(siguiente);
    else setGrupoSel(null);
  };
  useBorradorGrupo(`${cantidad}|${modalidad}` !== creacionGuardada || Object.entries(ofertaEditada).some(([id, valor]) => valor !== (grupos.find(g => g.idGrupo === id)?.idOfertaCetap ?? '')), creando || !!guardandoOferta);
  const horarioRef = useRef<HTMLDivElement | null>(null);
  const abrirHorario = (g: Grupo) => {
    setGrupoSel(g);
    setTimeout(() => horarioRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 60);
  };

  const recargar = (conservarError = false) => {
    setCargando(true);
    if (!conservarError) setError('');
    getGrupos(idAsignatura, idPeriodo)
      .then((lista) => {
        setGrupos(lista);
        // Un grupo eliminado (o de otro periodo) no puede quedar abierto: daba «Grupo no encontrado».
        setGrupoSel((sel) => (sel ? lista.find((g) => g.idGrupo === sel.idGrupo) ?? null : null));
      })
      .catch((e) => setError(e?.message || 'No se pudieron cargar los grupos.'))
      .finally(() => setCargando(false));
  };

  useEffect(() => recargar(), [idAsignatura, idPeriodo]);

  useEffect(() => {
    let vigente = true;
    setCargandoOfertas(true);
    setErrorOfertas('');
    setOfertas([]);
    setOfertaEditada({});
    getOfertasCetapGrupo(idAsignatura, idPeriodo)
      .then((data) => { if (vigente) setOfertas(data); })
      .catch((e) => { if (vigente) setErrorOfertas(e?.message || 'No se pudieron cargar las ofertas CETAP.'); })
      .finally(() => { if (vigente) setCargandoOfertas(false); });
    setEstadoOfertas(null);
    setErrorDiagnostico('');
    getEstadoOfertasCetap(idAsignatura, idPeriodo)
      .then((e) => { if (vigente) setEstadoOfertas(e); })
      .catch(() => { if (vigente) setErrorDiagnostico('No se pudo consultar el alcance de la oferta CETAP para este periodo.'); });
    return () => { vigente = false; };
  }, [idAsignatura, idPeriodo]);

  const onCrear = async () => {
    setCreando(true);
    setError('');
    try {
      // La oferta se elige en CADA grupo. Solo si hay UNA posible se le pone de una vez (unívoca).
      const unica = !cargandoOfertas && !errorOfertas && ofertas.length === 1 ? ofertas[0].idOfertaCetap : null;
      await crearGrupos(idAsignatura, cantidad, idPeriodo, unica, modalidad);
      setCreacionGuardada(`${cantidad}|${modalidad}`);
      recargar();
    } catch (e: any) {
      setError(e?.message || 'No se pudieron crear los grupos.');
    } finally {
      setCreando(false);
    }
  };

  // QA-02: primero se muestra qué se pierde; el servidor decide si se puede y exige la confirmación.
  const [aEliminar, setAEliminar] = useState<ImpactoEliminacionGrupo | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const pedirEliminar = async (g: Grupo) => {
    setError('');
    try {
      const impacto = await getImpactoEliminacionGrupo(g.idGrupo);
      if (impacto.eliminable) setAEliminar(impacto);
      else setError(impacto.motivo || 'Este grupo no se puede eliminar.');
    } catch (e: any) {
      setError(e?.message || 'No se pudo consultar qué se eliminaría.');
    }
  };
  const confirmarEliminar = async () => {
    if (!aEliminar || eliminando) return;
    setEliminando(true);
    // Se cierra su horario ANTES de borrar: si no, el calendario relee un grupo que ya no existe (404).
    if (grupoSel?.idGrupo === aEliminar.idGrupo) setGrupoSel(null);
    try {
      await eliminarGrupo(aEliminar.idGrupo);
    } catch (e: any) {
      setError(e?.message || 'No se pudo eliminar el grupo.');
    } finally {
      setEliminando(false);
      setAEliminar(null);
      recargar(true);
    }
  };

  const onGuardarOferta = async (g: Grupo) => {
    const idOfertaCetap = ofertaEditada[g.idGrupo] ?? g.idOfertaCetap ?? '';
    setGuardandoOferta(g.idGrupo);
    setError('');
    try {
      const actualizado = await actualizarOfertaCetapGrupo(g.idGrupo, idOfertaCetap || null);
      setGrupos((actuales) => actuales.map((grupo) => grupo.idGrupo === g.idGrupo ? actualizado : grupo));
      if (grupoSel?.idGrupo === g.idGrupo) setGrupoSel(actualizado);
      setOfertaEditada((actual) => { const siguiente = { ...actual }; delete siguiente[g.idGrupo]; return siguiente; });
      recargar();
    } catch (e: any) {
      setError(e?.message || 'No se pudo guardar la oferta CETAP del grupo.');
      setOfertaEditada((actual) => { const siguiente = { ...actual }; delete siguiente[g.idGrupo]; return siguiente; });
    } finally {
      setGuardandoOferta(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="p-4 border-b border-slate-100">
        <div className="flex items-center gap-2 mb-1">
          <Layers3 className="w-4 h-4 text-[#003DA5]" />
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
            Grupos de la asignatura
          </h3>
        </div>
        <p className="text-xs text-slate-500 font-medium">
          {nombreAsignatura}
          {codigoAsignatura ? <span className="font-mono"> · {codigoAsignatura}</span> : null}
        </p>
      </div>

      <div className="p-4 flex items-end gap-3 flex-wrap border-b border-slate-100 bg-slate-50/60">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Cantidad a crear
          </span>
          <input
            type="number"
            min={1}
            max={20}
            value={cantidad}
            onChange={(e) => setCantidad(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            className="w-28 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Modalidad
          </span>
          <select
            aria-label="Modalidad de los grupos nuevos"
            value={modalidad}
            onChange={(e) => setModalidad(e.target.value as ModalidadGrupo)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="presencial">Presencial</option>
            <option value="virtual">Virtual (mediado por tecnologías)</option>
            <option value="distancia">A distancia</option>
          </select>
        </label>
        <button
          onClick={onCrear}
          disabled={creando}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg border-none text-white text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
          style={{ background: creando ? '#9CA3AF' : '#003DA5' }}
        >
          {creando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          {creando ? 'Creando…' : 'Crear grupos'}
        </button>
        <p className="text-xs text-slate-400 font-medium ml-auto">
          La numeración es automática y no reutiliza números liberados.
        </p>
        <p className="w-full text-xs text-slate-500">
          La oferta CETAP (dónde se dicta) se elige en cada grupo, después de crearlo.
        </p>
        {esSinAula(modalidad) && (
          <p role="note" className="w-full text-xs text-violet-800 bg-violet-50 border border-violet-200 rounded-lg px-3 py-2">
            Grupo {modalidad === 'distancia' ? 'a distancia' : 'virtual'}: no lleva aula y el horario es opcional. Puede asignarle docente sin horario; el docente lo define
            después en «Mi programación», con la validación de cruces, horas del grupo y tope.
          </p>
        )}
      </div>

      {cargandoOfertas && <p className="px-4 py-2 text-xs text-slate-500">Consultando ofertas CETAP…</p>}
      {errorOfertas && <p role="alert" className="px-4 py-2 text-xs text-amber-800">No se pudieron cargar las ofertas CETAP. Puedes crear grupos sin oferta y asignarla después. {errorOfertas}</p>}
      {!cargandoOfertas && !errorOfertas && ofertas.length > 0 && estadoOfertas?.motivo && !estadoOfertas.unicaSede && (
        <p role="note" className="px-4 py-2 text-xs text-amber-800">{estadoOfertas.motivo}</p>
      )}
      {!cargandoOfertas && !errorOfertas && ofertas.length === 0 && (
        <div className="px-4 py-3 text-xs text-slate-600">
          <p>No hay ofertas CETAP activas para esta asignatura y periodo. La oferta se crea al cargar el Excel del periodo; sin ella, los grupos pueden crearse, pero no concertarse.</p>
          {estadoOfertas?.motivo && <p role="note" className="mt-2 font-semibold text-amber-800">{estadoOfertas.motivo}</p>}
          {irACarga && <button type="button" onClick={irACarga} className="mt-2 font-bold text-[#003DA5] underline">Ir a cargar Excel del periodo</button>}
        </div>
      )}

      {error && (
        <div className="m-4 p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-sm">
          {error}
        </div>
      )}

      {cargando ? (
        <div className="flex items-center gap-2 p-6 text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando grupos…
        </div>
      ) : grupos.length === 0 ? (
        <p className="p-6 text-sm text-slate-500">
          La asignatura aún no tiene grupos. Cree el primero para poder asignarle horario.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {grupos.map((g) => (
            <div
              key={g.idGrupo}
              onClick={() => cambiarHorario(g)}
              className={`p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors ${
                grupoSel?.idGrupo === g.idGrupo ? "bg-blue-50/70" : "hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 shrink-0 rounded-xl bg-blue-50 text-[#003DA5] flex items-center justify-center text-sm font-black">
                  {String(g.numeroGrupo).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-800">
                    Grupo {g.numeroGrupo}
                    {esSinAula(g.modalidad) && (
                      <span className="ml-2 px-2 py-0.5 rounded-full text-[0.62rem] font-bold bg-violet-50 text-violet-700 border border-violet-200">{etiquetaModalidad(g.modalidad)}</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-400 font-medium flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <User className="w-3 h-3" />
                      <span title={g.docentes?.join(', ') || undefined}>{textoDocentes(g)}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3 h-3" /> {g.cupoMaximo} cupos
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-full text-[0.62rem] font-bold border border-slate-200 bg-slate-50 text-slate-600">
                  {g.estado}
                </span>
                <button
                  onClick={(e) => { e.stopPropagation(); pedirEliminar(g); }}
                  title="Eliminar grupo"
                  aria-label={`Eliminar grupo ${g.numeroGrupo}`}
                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:border-red-200 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="w-full pl-0 sm:pl-[3.25rem]" onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="w-full sm:w-96">
                    <SelectorOfertaCetap
                      id={`oferta-${g.idGrupo}`} label={`Oferta CETAP del grupo ${g.numeroGrupo}`}
                      nota={errorDiagnostico || (estadoOfertas?.unicaSede ? estadoOfertas.motivo ?? undefined : undefined)}
                      ofertas={ofertas} valor={ofertaEditada[g.idGrupo] ?? g.idOfertaCetap ?? ''}
                      onChange={(id) => setOfertaEditada((actual) => ({ ...actual, [g.idGrupo]: id }))}
                      disabled={cargandoOfertas || !!errorOfertas || guardandoOferta === g.idGrupo}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => cambiarHorario(g)}
                    className={`flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-bold ${grupoSel?.idGrupo === g.idGrupo ? 'border-[#003DA5] bg-blue-50 text-[#003DA5]' : 'border-slate-200 bg-white text-slate-700 hover:border-[#003DA5]'}`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    {grupoSel?.idGrupo === g.idGrupo ? 'Cerrar horario' : 'Asignar horario'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onGuardarOferta(g)}
                    disabled={cargandoOfertas || !!errorOfertas || !!guardandoOferta || (ofertaEditada[g.idGrupo] ?? g.idOfertaCetap ?? '') === (g.idOfertaCetap ?? '')}
                    className="flex items-center gap-1 rounded-lg bg-[#003DA5] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {guardandoOferta === g.idGrupo && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Guardar grupo
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* EFDS-1371: el horario cuelga del GRUPO. Se abre al elegir uno. */}
      {grupoSel && (
        <div ref={horarioRef} className="p-4 border-t border-slate-200 bg-slate-50/40">
          <CalendarioHorario
            key={grupoSel.idGrupo}
            idGrupo={grupoSel.idGrupo}
            onOfertaActualizada={(actualizado) => { setGrupoSel(actualizado); setGrupos((actuales) => actuales.map((g) => g.idGrupo === actualizado.idGrupo ? actualizado : g)); }}
            numeroGrupo={grupoSel.numeroGrupo}
            nombreAsignatura={nombreAsignatura}
            fechaInicioGrupo={grupoSel.fechaInicio}
            fechaFinGrupo={grupoSel.fechaFin}
            modalidad={grupoSel.modalidad ?? 'presencial'}
          />
        </div>
      )}
      {aEliminar && (
        <ModalConfirmacion titulo={`Eliminar el grupo ${aEliminar.numeroGrupo}`} ocupado={eliminando}
          advertencia="Esta acción no se puede deshacer."
          onCancelar={() => setAEliminar(null)} onConfirmar={confirmarEliminar}>
          <p>Se eliminará el <strong>grupo {aEliminar.numeroGrupo}</strong> de <strong>{aEliminar.asignatura}</strong>
            {aEliminar.codigoAsignatura ? ` (${aEliminar.codigoAsignatura})` : ''}{aEliminar.periodo ? `, periodo ${aEliminar.periodo}` : ''}.</p>
          {aEliminar.requiereConfirmacion ? <ul className="list-disc space-y-1 pl-5" aria-label="Qué se elimina">
            <li><strong>{aEliminar.sesiones}</strong> {aEliminar.sesiones === 1 ? 'sesión' : 'sesiones'} de su horario{aEliminar.publicadas > 0 ? ` (${aEliminar.publicadas} publicadas)` : ''}</li>
            <li>{aEliminar.docentes.length ? <>La asignación de <strong>{aEliminar.docentes.join(', ')}</strong>: esas horas dejan de contar en su programación</> : 'No tiene docente asignado'}</li>
          </ul> : <p>No tiene horario ni docente.</p>}
        </ModalConfirmacion>
      )}
      {cambioHorario && <ModalConfirmacion titulo="¿Descartar cambios del horario?" advertencia="Los cambios sin guardar del horario se perderán." onCancelar={() => setCambioHorario(null)} onConfirmar={() => { setGrupoSel(cambioHorario.siguiente); setCambioHorario(null); }}><p>El horario tiene información pendiente. Los datos ya guardados se conservan.</p></ModalConfirmacion>}
    </div>
  );
}
