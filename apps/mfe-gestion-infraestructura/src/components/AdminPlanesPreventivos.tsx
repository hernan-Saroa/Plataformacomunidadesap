import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  RefreshCw,
  Plus,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  X,
  Save,
  Send,
  AlertCircle,
} from 'lucide-react';
import {
  infraestructuraService,
  PlanMantenimientoPreventivo,
  PeriodicidadPreventivo,
  Sede,
} from '../services/infraestructuraService';

const CATEGORIAS_OFICIALES: Array<{ codigo: string; nombre: string }> = [
  { codigo: 'CS_001', nombre: 'CS_001 · Cerrajería y Carpintería' },
  { codigo: 'CS_002', nombre: 'CS_002 · Eléctricas y Electrónicas' },
  { codigo: 'CS_003', nombre: 'CS_003 · Adecuación de Espacios y Eventos' },
  { codigo: 'CS_004', nombre: 'CS_004 · Plomería y Fontanería' },
  { codigo: 'CS_005', nombre: 'CS_005 · Infraestructura Física y Obras Menores' },
  { codigo: 'CS_006', nombre: 'CS_006 · Zonas Exteriores y Jardinería' },
  { codigo: 'CS_007', nombre: 'CS_007 · Traslados de Mobiliario y Bienes' },
  { codigo: 'CS_008', nombre: 'CS_008 · Equipos Críticos (Preventivo)' },
];

const PERIODICIDADES: Array<{ value: PeriodicidadPreventivo; label: string }> = [
  { value: 'SEMANAL', label: 'Semanal (cada 7 días)' },
  { value: 'QUINCENAL', label: 'Quincenal (cada 15 días)' },
  { value: 'MENSUAL', label: 'Mensual' },
  { value: 'TRIMESTRAL', label: 'Trimestral' },
  { value: 'SEMESTRAL', label: 'Semestral' },
  { value: 'ANUAL', label: 'Anual' },
];

interface FormPlan {
  nombre: string;
  idSede: string;
  ubicacionEquipo: string;
  codigoCategoria: string;
  actividad: string;
  periodicidad: PeriodicidadPreventivo;
  responsablePerfil: string;
  responsableNombre: string;
  fechaInicio: string;
  proximaEjecucion: string;
  observaciones: string;
  requiereConfirmacionUmi: boolean;
  isActivo: boolean;
}

const FORM_VACIO: FormPlan = {
  nombre: '',
  idSede: '',
  ubicacionEquipo: '',
  codigoCategoria: 'CS_008',
  actividad: '',
  periodicidad: 'SEMANAL',
  responsablePerfil: 'TECNICO_UMI_MULTIPROPOSITO',
  responsableNombre: '',
  fechaInicio: '',
  proximaEjecucion: '',
  observaciones: '',
  requiereConfirmacionUmi: false,
  isActivo: true,
};

function fechaIsoMasDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const AdminPlanesPreventivos: React.FC<{
  readOnly?: boolean;
  onToast?: (t: { tipo: 'ok' | 'err'; texto: string }) => void;
}> = ({ readOnly = false, onToast }) => {
  const [planes, setPlanes] = useState<PlanMantenimientoPreventivo[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [cargando, setCargando] = useState(true);
  const [filtroPeriodicidad, setFiltroPeriodicidad] = useState<string>('TODAS');

  const [modalEditar, setModalEditar] = useState<'crear' | 'editar' | null>(null);
  const [planEditId, setPlanEditId] = useState<string | null>(null);
  const [form, setForm] = useState<FormPlan>(FORM_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);

  const [planProgramar, setPlanProgramar] = useState<PlanMantenimientoPreventivo | null>(null);
  const [fechaProgramar, setFechaProgramar] = useState<string>(fechaIsoMasDias(1));
  const [obsProgramar, setObsProgramar] = useState<string>('');
  const [programando, setProgramando] = useState(false);

  const notificar = (tipo: 'ok' | 'err', texto: string) => {
    if (onToast) onToast({ tipo, texto });
  };

  const cargarDatos = async () => {
    setCargando(true);
    try {
      const [listaPlanes, listaSedes] = await Promise.all([
        infraestructuraService.listarPlanesPreventivos(true),
        infraestructuraService.getSedes(),
      ]);
      setPlanes(Array.isArray(listaPlanes) ? listaPlanes : []);
      const centrales = (Array.isArray(listaSedes) ? listaSedes : []).filter(
        (s) => s.alcanceUmi || s.codigo?.startsWith('SEDE-'),
      );
      setSedes(centrales.length > 0 ? centrales : Array.isArray(listaSedes) ? listaSedes : []);
    } catch (err: any) {
      notificar('err', err?.message || 'No se pudo cargar el plan de mantenimientos preventivos.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, []);

  const resumen = useMemo(() => {
    const total = planes.length;
    const semanales = planes.filter((p) => p.periodicidad === 'SEMANAL').length;
    const quincenales = planes.filter((p) => p.periodicidad === 'QUINCENAL').length;
    const pendientesConfirmacion = planes.filter((p) => p.requiereConfirmacionUmi).length;
    return { total, semanales, quincenales, pendientesConfirmacion };
  }, [planes]);

  const planesFiltrados = useMemo(() => {
    if (filtroPeriodicidad === 'TODAS') return planes;
    if (filtroPeriodicidad === 'PENDIENTES') return planes.filter((p) => p.requiereConfirmacionUmi);
    return planes.filter((p) => p.periodicidad === filtroPeriodicidad);
  }, [planes, filtroPeriodicidad]);

  const abrirCrear = () => {
    if (readOnly) return;
    const sedeDef = sedes.find((s) => s.codigo === 'SEDE-CENTRAL')?.idSede || sedes[0]?.idSede || '';
    setForm({ ...FORM_VACIO, idSede: sedeDef });
    setPlanEditId(null);
    setErrorForm(null);
    setModalEditar('crear');
  };

  const abrirEditar = (p: PlanMantenimientoPreventivo) => {
    if (readOnly) return;
    setForm({
      nombre: p.nombre || '',
      idSede: p.idSede || sedes.find((s) => s.codigo === 'SEDE-CENTRAL')?.idSede || '',
      ubicacionEquipo: p.ubicacionEquipo || '',
      codigoCategoria: p.codigoCategoria || 'CS_008',
      actividad: p.actividad || '',
      periodicidad: p.periodicidad || 'SEMANAL',
      responsablePerfil: p.responsablePerfil || 'TECNICO_UMI_MULTIPROPOSITO',
      responsableNombre: p.responsableNombre || '',
      fechaInicio: p.fechaInicio ? String(p.fechaInicio).slice(0, 10) : '',
      proximaEjecucion: p.proximaEjecucion ? String(p.proximaEjecucion).slice(0, 10) : '',
      observaciones: p.observaciones || '',
      requiereConfirmacionUmi: Boolean(p.requiereConfirmacionUmi),
      isActivo: Boolean(p.isActivo),
    });
    setPlanEditId(p.idPlan);
    setErrorForm(null);
    setModalEditar('editar');
  };

  const guardarPlan = async () => {
    if (readOnly) return;
    if (form.nombre.trim().length < 3) {
      setErrorForm('El nombre de la rutina debe tener al menos 3 caracteres.');
      return;
    }
    if (form.ubicacionEquipo.trim().length < 3) {
      setErrorForm('Indique la ubicación o equipo.');
      return;
    }
    if (form.actividad.trim().length < 5) {
      setErrorForm('Describa la actividad preventiva (mínimo 5 caracteres).');
      return;
    }
    setGuardando(true);
    setErrorForm(null);
    try {
      const payload: Partial<PlanMantenimientoPreventivo> = {
        nombre: form.nombre.trim(),
        idSede: form.idSede || null,
        ubicacionEquipo: form.ubicacionEquipo.trim(),
        codigoCategoria: form.codigoCategoria,
        actividad: form.actividad.trim(),
        periodicidad: form.periodicidad,
        responsablePerfil: form.responsablePerfil,
        responsableNombre: form.responsableNombre.trim() || null,
        fechaInicio: form.fechaInicio || null,
        proximaEjecucion: form.proximaEjecucion || form.fechaInicio || null,
        observaciones: form.observaciones.trim() || null,
        requiereConfirmacionUmi: form.requiereConfirmacionUmi,
        isActivo: form.isActivo,
      };
      if (modalEditar === 'crear') {
        await infraestructuraService.crearPlanPreventivo(payload);
        notificar('ok', 'Rutina preventiva creada correctamente.');
      } else if (planEditId) {
        await infraestructuraService.actualizarPlanPreventivo(planEditId, payload);
        notificar('ok', 'Rutina preventiva actualizada correctamente.');
      }
      setModalEditar(null);
      await cargarDatos();
    } catch (err: any) {
      setErrorForm(err?.message || 'Error guardando la rutina preventiva.');
    } finally {
      setGuardando(false);
    }
  };

  const abrirProgramar = (p: PlanMantenimientoPreventivo) => {
    if (readOnly) return;
    const hoy = fechaIsoMasDias(0);
    const max15 = fechaIsoMasDias(15);
    const sugerida =
      p.proximaEjecucion && p.proximaEjecucion >= hoy && p.proximaEjecucion <= max15
        ? String(p.proximaEjecucion).slice(0, 10)
        : fechaIsoMasDias(1);
    setPlanProgramar(p);
    setFechaProgramar(sugerida);
    setObsProgramar('');
  };

  const confirmarProgramacion = async () => {
    if (!planProgramar || programando) return;
    setProgramando(true);
    try {
      const res = await infraestructuraService.generarSolicitudDesdePlanPreventivo(planProgramar.idPlan, {
        fechaProgramada: fechaProgramar,
        observaciones: obsProgramar.trim() || undefined,
      });
      const rad = res?.solicitud?.consecutivo || res?.solicitud?.idSolicitud?.slice(0, 8) || 'creada';
      notificar(
        'ok',
        `Orden preventiva radicada (${rad}) para ${fechaProgramar}. Próxima ejecución actualizada a ${res?.plan?.proximaEjecucion || 'calculada'}.`,
      );
      setPlanProgramar(null);
      await cargarDatos();
    } catch (err: any) {
      notificar('err', err?.message || 'No se pudo programar la orden preventiva.');
    } finally {
      setProgramando(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white';

  return (
    <div className="space-y-5 pt-2">
      {/* Banner superior */}
      <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 via-white to-slate-50 p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm ring-2 ring-blue-100">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 tracking-tight">
              Plan de Mantenimientos Preventivos Recurrentes
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Catálogo de rutinas periódicas de la UMI. Permite confirmar sede, categoría, responsable y fecha de inicio, y programar órdenes preventivas oficiales (ventana hasta 15 días) directo en la Bandeja UMI.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={cargarDatos}
            disabled={cargando}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${cargando ? 'animate-spin' : ''}`} />
            Recargar
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={abrirCrear}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Nueva rutina
            </button>
          )}
        </div>
      </div>

      {/* KPIs y filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'TODAS', label: `Todas (${resumen.total})` },
            { id: 'SEMANAL', label: `Semanales (${resumen.semanales})` },
            { id: 'QUINCENAL', label: `Quincenales (${resumen.quincenales})` },
            { id: 'PENDIENTES', label: `Por confirmar UMI (${resumen.pendientesConfirmacion})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroPeriodicidad(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                filtroPeriodicidad === f.id
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {resumen.pendientesConfirmacion > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Hay <strong>{resumen.pendientesConfirmacion} rutina(s)</strong> cargadas desde la plantilla UMI con sede/categoría sugeridas y pendientes de definir <strong>responsable definitivo y fecha de inicio</strong>. No se generan órdenes automáticas hasta que se programen o confirmen.
          </span>
        </div>
      )}

      {/* Tabla de rutinas */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] font-bold">
            <tr>
              <th className="px-3.5 py-3 text-left">Código / Rutina</th>
              <th className="px-3.5 py-3 text-left">Sede y ubicación</th>
              <th className="px-3.5 py-3 text-left">Categoría</th>
              <th className="px-3.5 py-3 text-left">Periodicidad</th>
              <th className="px-3.5 py-3 text-left">Responsable</th>
              <th className="px-3.5 py-3 text-left">Programación</th>
              <th className="px-3.5 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cargando && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                  Cargando rutinas de mantenimiento preventivo…
                </td>
              </tr>
            )}
            {!cargando && planesFiltrados.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No se encontraron rutinas preventivas para este filtro.
                </td>
              </tr>
            )}
            {!cargando &&
              planesFiltrados.map((p) => (
                <tr key={p.idPlan} className={`${!p.isActivo ? 'bg-slate-50 opacity-70' : 'hover:bg-slate-50/70'}`}>
                  <td className="px-3.5 py-3 align-top max-w-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                        {p.codigo}
                      </span>
                      {p.requiereConfirmacionUmi ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          Por confirmar UMI
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Confirmado
                        </span>
                      )}
                      {!p.isActivo && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                          Pausado
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-slate-900 mt-1">{p.nombre}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{p.actividad}</div>
                  </td>
                  <td className="px-3.5 py-3 align-top">
                    <div className="font-semibold text-slate-800">
                      {p.sede?.nombre || p.sedeNombreReferencia || 'Sede Central - Bogotá D.C.'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{p.ubicacionEquipo}</div>
                  </td>
                  <td className="px-3.5 py-3 align-top whitespace-nowrap">
                    <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200">
                      {p.codigoCategoria}
                    </span>
                  </td>
                  <td className="px-3.5 py-3 align-top whitespace-nowrap">
                    <span
                      className={`inline-block font-bold px-2.5 py-0.5 rounded-full text-[11px] border ${
                        p.periodicidad === 'SEMANAL'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-purple-50 text-purple-800 border-purple-200'
                      }`}
                    >
                      {p.periodicidad}
                    </span>
                  </td>
                  <td className="px-3.5 py-3 align-top">
                    <div className="font-semibold text-slate-800">
                      {p.responsableNombre || 'Sin asignar'}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {p.responsablePerfil === 'TECNICO_ELECTRICO_ESPECIALIZADO' ? 'Perfil P3 · Eléctrico' : 'Perfil P4 · Multipropósito'}
                    </div>
                  </td>
                  <td className="px-3.5 py-3 align-top whitespace-nowrap">
                    <div className="text-[11px] text-slate-700">
                      <span className="text-slate-400">Inicio: </span>
                      <strong>{p.fechaInicio ? String(p.fechaInicio).slice(0, 10) : 'Pendiente'}</strong>
                    </div>
                    <div className="text-[11px] text-slate-700 mt-0.5">
                      <span className="text-slate-400">Próxima: </span>
                      <strong className="text-blue-700">
                        {p.proximaEjecucion ? String(p.proximaEjecucion).slice(0, 10) : 'Sin programar'}
                      </strong>
                    </div>
                  </td>
                  <td className="px-3.5 py-3 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => abrirEditar(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold"
                            title="Editar rutina preventiva"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={!p.isActivo}
                            onClick={() => abrirProgramar(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm disabled:opacity-40"
                            title="Generar solicitud preventiva en Bandeja UMI"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Programar
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* Modal Crear / Editar Rutina */}
      {modalEditar && (
        <div className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h4 className="font-black text-slate-900 text-base">
                {modalEditar === 'crear' ? 'Nueva rutina preventiva' : 'Editar rutina preventiva'}
              </h4>
              <button
                type="button"
                onClick={() => setModalEditar(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {errorForm && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorForm}</span>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nombre de la rutina *</label>
                  <input
                    type="text"
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    className={inputClass}
                    placeholder="Ej: Revisión de planta eléctrica"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Sede</label>
                  <select
                    value={form.idSede}
                    onChange={(e) => setForm({ ...form, idSede: e.target.value })}
                    className={inputClass}
                  >
                    {sedes.map((s) => (
                      <option key={s.idSede} value={s.idSede}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Categoría de servicio</label>
                  <select
                    value={form.codigoCategoria}
                    onChange={(e) => setForm({ ...form, codigoCategoria: e.target.value })}
                    className={inputClass}
                  >
                    {CATEGORIAS_OFICIALES.map((c) => (
                      <option key={c.codigo} value={c.codigo}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Espacio o equipo *</label>
                  <input
                    type="text"
                    value={form.ubicacionEquipo}
                    onChange={(e) => setForm({ ...form, ubicacionEquipo: e.target.value })}
                    className={inputClass}
                    placeholder="Ej: Sótano - Planta eléctrica"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Actividad a realizar *</label>
                  <textarea
                    rows={2}
                    value={form.actividad}
                    onChange={(e) => setForm({ ...form, actividad: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Periodicidad</label>
                  <select
                    value={form.periodicidad}
                    onChange={(e) => setForm({ ...form, periodicidad: e.target.value as PeriodicidadPreventivo })}
                    className={inputClass}
                  >
                    {PERIODICIDADES.map((per) => (
                      <option key={per.value} value={per.value}>
                        {per.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Perfil técnico sugerido</label>
                  <select
                    value={form.responsablePerfil}
                    onChange={(e) => setForm({ ...form, responsablePerfil: e.target.value })}
                    className={inputClass}
                  >
                    <option value="TECNICO_UMI_MULTIPROPOSITO">P4 · Técnico UMI Multipropósito</option>
                    <option value="TECNICO_ELECTRICO_ESPECIALIZADO">P3 · Técnico Eléctrico Especializado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Responsable asignado</label>
                  <input
                    type="text"
                    value={form.responsableNombre}
                    onChange={(e) => setForm({ ...form, responsableNombre: e.target.value })}
                    className={inputClass}
                    placeholder="Nombre del técnico o responsable"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de inicio</label>
                  <input
                    type="date"
                    value={form.fechaInicio}
                    onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Observaciones</label>
                  <textarea
                    rows={2}
                    value={form.observaciones}
                    onChange={(e) => setForm({ ...form, observaciones: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="flex items-center gap-4 md:col-span-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!form.requiereConfirmacionUmi}
                      onChange={(e) => setForm({ ...form, requiereConfirmacionUmi: !e.target.checked })}
                      className="rounded text-blue-600"
                    />
                    Rutina confirmada por la UMI
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActivo}
                      onChange={(e) => setForm({ ...form, isActivo: e.target.checked })}
                      className="rounded text-blue-600"
                    />
                    Rutina activa
                  </label>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setModalEditar(null)}
                disabled={guardando}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={guardarPlan}
                disabled={guardando}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {guardando ? 'Guardando…' : 'Guardar rutina'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Programar Orden Preventiva */}
      {planProgramar && (
        <div className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h4 className="font-black text-slate-900 text-base">Programar orden preventiva</h4>
              <button
                type="button"
                onClick={() => setPlanProgramar(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="font-mono font-bold text-blue-700">{planProgramar.codigo}</div>
                <div className="font-bold text-slate-900 mt-0.5">{planProgramar.nombre}</div>
                <div className="text-slate-600 mt-0.5">{planProgramar.ubicacionEquipo}</div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Fecha programada de ejecución (máximo 15 días hacia adelante) *
                </label>
                <input
                  type="date"
                  min={fechaIsoMasDias(0)}
                  max={fechaIsoMasDias(15)}
                  value={fechaProgramar}
                  onChange={(e) => setFechaProgramar(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Observaciones adicionales (opcional)</label>
                <textarea
                  rows={2}
                  value={obsProgramar}
                  onChange={(e) => setObsProgramar(e.target.value)}
                  className={inputClass}
                  placeholder="Indicaciones puntuales para el técnico en esta ejecución…"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setPlanProgramar(null)}
                disabled={programando}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarProgramacion}
                disabled={programando || !fechaProgramar}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {programando ? 'Programando…' : 'Generar solicitud preventiva'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
