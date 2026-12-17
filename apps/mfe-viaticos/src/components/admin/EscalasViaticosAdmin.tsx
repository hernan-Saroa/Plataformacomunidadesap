import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, AlertCircle, History, Calendar, User, X } from 'lucide-react';
import viaticosService from '../../services/api/viaticosService';
import { EscalaViatico, EscalaViaticoAuditoria } from '../../types/parametrizacion';
import { formatearMoneda, soloNumeros } from '../../utils/viaticosUtils';

const normalizarFechaInput = (valor?: string | null): string => {
  if (!valor) return '';
  const match = String(valor).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
};

const formatearFechaCorta = (valor?: string | null): string => {
  const iso = normalizarFechaInput(valor);
  if (!iso) return 'Indefinida';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const formatearFechaHora = (valor?: string | null): string => {
  if (!valor) return 'Sin registro';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const etiquetaAccionAuditoria = (accion: string): { texto: string; clase: string } => {
  const a = String(accion || '').toUpperCase();
  if (a === 'CREACION') {
    return { texto: 'Creación', clase: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (a === 'ELIMINACION') {
    return { texto: 'Eliminación', clase: 'bg-red-50 text-red-700 border-red-200' };
  }
  return { texto: 'Actualización', clase: 'bg-blue-50 text-[#003DA5] border-blue-200' };
};

export default function EscalasViaticosAdmin() {
  const [escalas, setEscalas] = useState<EscalaViatico[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorModal, setErrorModal] = useState<string | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<EscalaViatico | null>(null);
  const [form, setForm] = useState({
    decretoVigente: '',
    anoVigencia: 2026,
    vigenciaDesde: '2026-01-01',
    vigenciaHasta: '2026-12-31',
    rangoMinimo: 0,
    rangoMaximo: 0,
    tarifaDiaria: 0,
  });

  // Estado del modal de historial de auditoría
  const [auditoriaAbierta, setAuditoriaAbierta] = useState(false);
  const [auditoriaTitulo, setAuditoriaTitulo] = useState('Historial de Cambios — Escalas de Viáticos');
  const [auditoriaRegistros, setAuditoriaRegistros] = useState<EscalaViaticoAuditoria[]>([]);
  const [cargandoAuditoria, setCargandoAuditoria] = useState(false);

  const cargar = async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await viaticosService.obtenerEscalas();
      setEscalas(data);
    } catch {
      setError('Error cargando escalas');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const abrirNuevo = () => {
    setEditando(null);
    setErrorModal(null);
    const anoActual = new Date().getFullYear();
    setForm({
      decretoVigente: '',
      anoVigencia: anoActual,
      vigenciaDesde: `${anoActual}-01-01`,
      vigenciaHasta: `${anoActual}-12-31`,
      rangoMinimo: 0,
      rangoMaximo: 0,
      tarifaDiaria: 0,
    });
    setModalAbierto(true);
  };

  const abrirEditar = (escala: EscalaViatico) => {
    setEditando(escala);
    setErrorModal(null);
    setForm({
      decretoVigente: escala.decretoVigente,
      anoVigencia: escala.anoVigencia,
      vigenciaDesde: normalizarFechaInput(escala.vigenciaDesde) || `${escala.anoVigencia}-01-01`,
      vigenciaHasta: normalizarFechaInput(escala.vigenciaHasta),
      rangoMinimo: Number(escala.rangoMinimo) || 0,
      rangoMaximo: Number(escala.rangoMaximo) || 0,
      tarifaDiaria: Number(escala.tarifaDiaria) || 0,
    });
    setModalAbierto(true);
  };

  const abrirAuditoria = async (escala?: EscalaViatico) => {
    setAuditoriaTitulo(
      escala
        ? `Auditoría de Escala #${escala.id} (${escala.decretoVigente})`
        : 'Historial de Cambios — Escalas de Viáticos',
    );
    setAuditoriaAbierta(true);
    setCargandoAuditoria(true);
    try {
      const rows = await viaticosService.obtenerAuditoriaEscalas(escala?.id);
      setAuditoriaRegistros(Array.isArray(rows) ? rows : []);
    } catch {
      setAuditoriaRegistros([]);
    } finally {
      setCargandoAuditoria(false);
    }
  };

  const onChangeAnoVigencia = (nuevoAno: number) => {
    setForm((prev) => {
      const eraInicioDefault = prev.vigenciaDesde === `${prev.anoVigencia}-01-01`;
      const eraFinDefault = prev.vigenciaHasta === `${prev.anoVigencia}-12-31`;
      return {
        ...prev,
        anoVigencia: nuevoAno,
        vigenciaDesde:
          !editando && eraInicioDefault && nuevoAno >= 2000 && nuevoAno <= 2100
            ? `${nuevoAno}-01-01`
            : prev.vigenciaDesde,
        vigenciaHasta:
          !editando && eraFinDefault && nuevoAno >= 2000 && nuevoAno <= 2100
            ? `${nuevoAno}-12-31`
            : prev.vigenciaHasta,
      };
    });
  };

  const guardar = async () => {
    setErrorModal(null);
    if (form.rangoMaximo < form.rangoMinimo) {
      setErrorModal('El rango máximo salarial no puede ser menor al rango mínimo.');
      return;
    }
    if (form.vigenciaDesde && form.vigenciaHasta && form.vigenciaHasta < form.vigenciaDesde) {
      setErrorModal('La fecha de vigencia hasta no puede ser anterior a la fecha de vigencia desde.');
      return;
    }

    const payload = {
      decretoVigente: form.decretoVigente,
      anoVigencia: form.anoVigencia,
      vigenciaDesde: form.vigenciaDesde || null,
      vigenciaHasta: form.vigenciaHasta || null,
      rangoMinimo: form.rangoMinimo,
      rangoMaximo: form.rangoMaximo,
      tarifaDiaria: form.tarifaDiaria,
    };

    try {
      if (editando) {
        await viaticosService.actualizarEscala(editando.id, payload);
      } else {
        await viaticosService.crearEscala(payload);
      }
      setModalAbierto(false);
      cargar();
    } catch (e: any) {
      const rawMsg = e?.response?.data?.message || e?.message;
      const mensaje = Array.isArray(rawMsg)
        ? rawMsg.join(', ')
        : typeof rawMsg === 'string' && rawMsg.trim() && !/^API error 5\d\d/i.test(rawMsg)
          ? rawMsg
          : 'Error guardando escala';
      setErrorModal(mensaje);
      setError(mensaje);
    }
  };

  const eliminar = async (id: number) => {
    if (!confirm('¿Eliminar esta escala?')) return;
    try {
      await viaticosService.eliminarEscala(id);
      cargar();
    } catch {
      setError('Error eliminando escala');
    }
  };

  const inputMoneda = (valor: number) => formatearMoneda(valor);

  const onChangeMoneda = (campo: string, valor: string) => {
    const limpio = soloNumeros(valor);
    const num = Number(limpio) || 0;
    setForm((prev) => ({ ...prev, [campo]: num }));
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <p className="text-xs text-slate-500">
          Gestiona las escalas de viáticos por rango salarial, vigencia por fecha y trazabilidad de cambios.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => abrirAuditoria()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            Historial de cambios
          </button>
          <button
            type="button"
            onClick={abrirNuevo}
            className="inline-flex items-center gap-2 px-3 py-2 bg-[#003DA5] hover:bg-[#002b75] text-white rounded-lg text-xs font-bold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva Escala
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {cargando ? (
        <div className="py-10 text-center text-xs text-slate-500">Cargando...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600">
                <th className="text-left px-3 py-2">Decreto</th>
                <th className="text-left px-3 py-2">Año</th>
                <th className="text-left px-3 py-2">Vigencia (Desde - Hasta)</th>
                <th className="text-right px-3 py-2">Rango Mínimo</th>
                <th className="text-right px-3 py-2">Rango Máximo</th>
                <th className="text-right px-3 py-2">Tarifa Diaria</th>
                <th className="text-left px-3 py-2">Última Modificación</th>
                <th className="text-center px-3 py-2">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {escalas.map((e) => {
                const desdeTxt = formatearFechaCorta(e.vigenciaDesde || `${e.anoVigencia}-01-01`);
                const hastaTxt = e.vigenciaHasta
                  ? formatearFechaCorta(e.vigenciaHasta)
                  : e.vigenciaDesde
                    ? 'Indefinida'
                    : formatearFechaCorta(`${e.anoVigencia}-12-31`);
                const usuarioAud = e.actualizadoPor || e.creadoPor || 'Sistema';
                const fechaAud = formatearFechaHora(e.actualizadoEn || e.creadoEn);

                return (
                  <tr key={e.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                    <td className="px-3 py-2 font-medium text-slate-800">{e.decretoVigente}</td>
                    <td className="px-3 py-2 text-slate-700">{e.anoVigencia}</td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-[#003DA5] border border-blue-100 font-medium whitespace-nowrap">
                        <Calendar className="w-3 h-3 shrink-0" />
                        {desdeTxt} – {hastaTxt}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{formatearMoneda(e.rangoMinimo)}</td>
                    <td className="px-3 py-2 text-right">{formatearMoneda(e.rangoMaximo)}</td>
                    <td className="px-3 py-2 text-right font-bold">{formatearMoneda(e.tarifaDiaria)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col leading-tight">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 truncate max-w-[190px]" title={usuarioAud}>
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          {usuarioAud}
                        </span>
                        <span className="text-[10px] text-slate-400">{fechaAud}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          title="Editar escala"
                          aria-label={`Editar escala ${e.decretoVigente}`}
                          onClick={() => abrirEditar(e)}
                          className="text-slate-500 hover:text-[#003DA5]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Ver auditoría de cambios"
                          aria-label={`Ver auditoría escala ${e.id}`}
                          onClick={() => abrirAuditoria(e)}
                          className="text-slate-500 hover:text-indigo-600"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Eliminar escala"
                          aria-label={`Eliminar escala ${e.id}`}
                          onClick={() => eliminar(e.id)}
                          className="text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {escalas.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                    No hay escalas configuradas
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modalAbierto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
            <h3 className="text-sm font-bold text-slate-800 mb-4">
              {editando ? 'Editar Escala' : 'Nueva Escala'}
            </h3>
            {errorModal && (
              <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorModal}</span>
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label htmlFor="escala-decreto" className="text-xs font-bold text-slate-700 block mb-1">
                  Decreto Vigente
                </label>
                <input
                  id="escala-decreto"
                  type="text"
                  value={form.decretoVigente}
                  onChange={(e) => setForm({ ...form, decretoVigente: e.target.value })}
                  placeholder="Ej. Decreto 314 de 2026"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div>
                <label htmlFor="escala-ano" className="text-xs font-bold text-slate-700 block mb-1">
                  Año Vigencia
                </label>
                <input
                  id="escala-ano"
                  type="number"
                  value={form.anoVigencia}
                  onChange={(e) => onChangeAnoVigencia(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="escala-vigencia-desde" className="text-xs font-bold text-slate-700 block mb-1">
                    Vigencia Desde
                  </label>
                  <input
                    id="escala-vigencia-desde"
                    type="date"
                    value={form.vigenciaDesde}
                    onChange={(e) => setForm({ ...form, vigenciaDesde: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="escala-vigencia-hasta" className="text-xs font-bold text-slate-700 block mb-1">
                    Vigencia Hasta
                  </label>
                  <input
                    id="escala-vigencia-hasta"
                    type="date"
                    value={form.vigenciaHasta}
                    onChange={(e) => setForm({ ...form, vigenciaHasta: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Dejar vacío si no tiene fecha límite.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Rango Mínimo</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-xs">$</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={inputMoneda(form.rangoMinimo)}
                      onChange={(e) => onChangeMoneda('rangoMinimo', e.target.value)}
                      className="w-full pl-7 pr-3 py-2 border border-slate-200 rounded-xl text-xs text-right font-bold"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">{formatearMoneda(form.rangoMinimo)}</p>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Rango Máximo</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-xs">$</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={inputMoneda(form.rangoMaximo)}
                      onChange={(e) => onChangeMoneda('rangoMaximo', e.target.value)}
                      className="w-full pl-7 pr-3 py-2 border border-slate-200 rounded-xl text-xs text-right font-bold"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">{formatearMoneda(form.rangoMaximo)}</p>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Tarifa Diaria</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-xs">$</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={inputMoneda(form.tarifaDiaria)}
                    onChange={(e) => onChangeMoneda('tarifaDiaria', e.target.value)}
                    className="w-full pl-7 pr-3 py-2 border border-slate-200 rounded-xl text-xs text-right font-bold"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">{formatearMoneda(form.tarifaDiaria)}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setModalAbierto(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={guardar}
                className="px-4 py-2 bg-[#003DA5] hover:bg-[#002b75] text-white rounded-lg text-xs font-bold"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {auditoriaAbierta && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#003DA5]" />
                <h3 className="text-sm font-bold text-slate-800">{auditoriaTitulo}</h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar auditoría"
                onClick={() => setAuditoriaAbierta(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto mt-3 flex-1">
              {cargandoAuditoria ? (
                <div className="py-8 text-center text-xs text-slate-500">Cargando historial de auditoría...</div>
              ) : auditoriaRegistros.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No se registran movimientos de auditoría para esta selección.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600">
                      <th className="text-left px-3 py-2">Fecha y Hora</th>
                      <th className="text-left px-3 py-2">Usuario</th>
                      <th className="text-left px-3 py-2">Acción</th>
                      <th className="text-left px-3 py-2">Detalle del Cambio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditoriaRegistros.map((reg) => {
                      const badge = etiquetaAccionAuditoria(reg.accion);
                      return (
                        <tr key={reg.id} className="border-b border-slate-100 align-top">
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                            {formatearFechaHora(reg.fechaCambio)}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                            {reg.usuarioModificador}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${badge.clase}`}>
                              {badge.texto}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600 leading-snug">
                            {reg.descripcion || `Escala #${reg.escalaId}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100 mt-3">
              <button
                type="button"
                onClick={() => setAuditoriaAbierta(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
