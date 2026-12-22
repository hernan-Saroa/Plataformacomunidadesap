import React, { useEffect, useState } from 'react';
import {
  Bell,
  Clock,
  Mail,
  Save,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Play,
  Info,
} from 'lucide-react';
import {
  infraestructuraService,
  AlertasAnsConfig,
  NotificacionesUmiConfig,
  EventoNotificacionUmiMeta,
  CanalNotificacionUmi,
  GrupoEventoNotificacionUmi,
} from '../services/infraestructuraService';

interface Props {
  readOnly?: boolean;
  onToast: (toast: { tipo: 'ok' | 'err'; texto: string }) => void;
}

const CANALES: Array<{ value: CanalNotificacionUmi; label: string; corto: string }> = [
  { value: 'AMBOS', label: 'Correo y campana', corto: 'Correo + Campana' },
  { value: 'CORREO', label: 'Solo correo', corto: 'Solo correo' },
  { value: 'CAMPANA', label: 'Solo campana', corto: 'Solo campana' },
];

const PRESETS_ANS = [50, 60, 70, 80, 90];

export const AdminNotificacionesYAns: React.FC<Props> = ({ readOnly = false, onToast }) => {
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [evaluandoAns, setEvaluandoAns] = useState(false);

  const [alertasAns, setAlertasAns] = useState<AlertasAnsConfig>({
    porcentajePrealertaSla: 70,
    alertaPrealertaActiva: true,
    horasEscalamientoPostVencimiento: 72,
    rolEscalamientoVencimiento: 'ADMINISTRADOR_FUNCIONAL_INFRA',
    horasConfirmacionEmergencia: 2,
    rolConfirmacionEmergencia: 'ADMINISTRADOR_FUNCIONAL_INFRA',
    responsableMantenimientoMayorEmail: 'ivan.cespedes@esap.edu.co',
  });

  const [notificaciones, setNotificaciones] = useState<NotificacionesUmiConfig>({
    activo: true,
    canalPorDefecto: 'AMBOS',
    eventos: {
      RADICACION: { activo: true, canal: 'AMBOS' },
      REMISION_TI: { activo: true, canal: 'AMBOS' },
      ASIGNACION_TECNICO: { activo: true, canal: 'AMBOS' },
      VALORACION_INSUMOS: { activo: true, canal: 'AMBOS' },
      CONTRATACION_VOBO: { activo: true, canal: 'AMBOS' },
      CIERRE_CONFORMIDAD: { activo: true, canal: 'AMBOS' },
      ALERTA_ANS: { activo: true, canal: 'AMBOS' },
      EMERGENCIA_CRITICA: { activo: true, canal: 'AMBOS' },
    },
  });

  const [catalogoEventos, setCatalogoEventos] = useState<EventoNotificacionUmiMeta[]>([]);

  const cargar = async () => {
    setCargando(true);
    try {
      const data = await infraestructuraService.getNotificacionesYAnsConfig();
      if (data?.alertasAns) setAlertasAns(data.alertasAns);
      if (data?.notificaciones) setNotificaciones(data.notificaciones);
      if (Array.isArray(data?.catalogoEventos)) setCatalogoEventos(data.catalogoEventos);
    } catch (err: any) {
      onToast({
        tipo: 'err',
        texto: err?.message || 'No se pudo cargar la configuración de notificaciones y ANS.',
      });
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const guardarTodo = async () => {
    if (readOnly) return;
    setGuardando(true);
    try {
      const res = await infraestructuraService.updateNotificacionesYAnsConfig({
        alertasAns,
        notificaciones,
      });
      setAlertasAns(res.alertasAns);
      setNotificaciones(res.notificaciones);
      if (Array.isArray(res.catalogoEventos)) setCatalogoEventos(res.catalogoEventos);
      onToast({
        tipo: 'ok',
        texto: `Parámetros guardados: alerta ANS al ${res.alertasAns.porcentajePrealertaSla}% y canales de notificación actualizados.`,
      });
    } catch (err: any) {
      onToast({
        tipo: 'err',
        texto: err?.message || 'Error al guardar la configuración.',
      });
    } finally {
      setGuardando(false);
    }
  };

  const aplicarCanalPorDefectoATodos = () => {
    if (readOnly) return;
    const canal = notificaciones.canalPorDefecto;
    const nextEventos = { ...notificaciones.eventos };
    (Object.keys(nextEventos) as GrupoEventoNotificacionUmi[]).forEach((k) => {
      nextEventos[k] = { ...nextEventos[k], canal };
    });
    setNotificaciones({ ...notificaciones, eventos: nextEventos });
    onToast({
      tipo: 'ok',
      texto: `Canal "${CANALES.find((c) => c.value === canal)?.label || canal}" aplicado a todos los eventos (recuerda guardar).`,
    });
  };

  const ejecutarEvaluacionAns = async () => {
    setEvaluandoAns(true);
    try {
      const r = await infraestructuraService.evaluarAlertas70ANS();
      if (r.pausada) {
        onToast({
          tipo: 'err',
          texto: 'La prealerta preventiva de ANS está pausada actualmente. Actívala y guarda para evaluar.',
        });
      } else {
        onToast({
          tipo: 'ok',
          texto: `Evaluación completada (umbral ${r.umbralPorcentaje ?? alertasAns.porcentajePrealertaSla}%): ${r.evaluadas} solicitud(es) revisadas, ${r.alertasEmitidas} alerta(s) emitida(s).`,
        });
      }
    } catch (err: any) {
      onToast({
        tipo: 'err',
        texto: err?.message || 'Error ejecutando la evaluación de alertas ANS.',
      });
    } finally {
      setEvaluandoAns(false);
    }
  };

  const actualizarEvento = (
    grupo: GrupoEventoNotificacionUmi,
    patch: Partial<{ activo: boolean; canal: CanalNotificacionUmi }>,
  ) => {
    if (readOnly) return;
    const actual = notificaciones.eventos[grupo] || {
      activo: true,
      canal: notificaciones.canalPorDefecto,
    };
    setNotificaciones({
      ...notificaciones,
      eventos: {
        ...notificaciones.eventos,
        [grupo]: { ...actual, ...patch },
      },
    });
  };

  if (cargando) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
        Cargando parametrización de notificaciones y consumo ANS...
      </div>
    );
  }

  const umbralSeguro = Math.min(99, Math.max(10, Number(alertasAns.porcentajePrealertaSla) || 70));

  return (
    <div className="space-y-6 pt-2">
      {/* Aviso de alcance exclusivo */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 flex items-start gap-3">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-900 leading-relaxed">
          <span className="font-bold">Alcance exclusivo de Gestión de Infraestructura (UMI):</span>{' '}
          estos parámetros regulan únicamente los tiempos de alerta ANS y los canales de aviso de este módulo,
          sin modificar la configuración de notificaciones de otros módulos de la plataforma.
        </div>
      </div>

      {/* SECCIÓN 1: CONSUMO DE TIEMPO ANS Y ESCALAMIENTO */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-sm shrink-0"
              style={{ backgroundColor: '#d97706', color: '#ffffff' }}
            >
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Consumo de tiempo ANS y alertas de escalamiento
              </h3>
              <p className="text-xs text-slate-600">
                Define el porcentaje de consumo del SLA que dispara la alerta preventiva (por defecto 70%) y los plazos de escalamiento.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={ejecutarEvaluacionAns}
            disabled={evaluandoAns}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-60 transition-colors self-start sm:self-auto"
          >
            {evaluandoAns ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Evaluar alertas ANS ahora
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Umbral de prealerta ANS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Umbral de alerta preventiva de consumo ANS (%)
                </label>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap">
                  {umbralSeguro}% del tiempo SLA
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="number"
                  min={10}
                  max={99}
                  disabled={readOnly}
                  value={alertasAns.porcentajePrealertaSla}
                  onChange={(e) =>
                    setAlertasAns({
                      ...alertasAns,
                      porcentajePrealertaSla: Number(e.target.value),
                    })
                  }
                  className="w-24 px-3 py-2 text-sm font-black text-slate-900 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
                />
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS_ANS.map((pct) => {
                    const activo = umbralSeguro === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          setAlertasAns({ ...alertasAns, porcentajePrealertaSla: pct })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          activo
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        } disabled:opacity-60`}
                        style={activo ? { backgroundColor: '#2563eb', color: '#ffffff' } : undefined}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Barra visual de consumo */}
              <div className="space-y-1">
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className="h-full bg-amber-500 transition-all duration-200"
                    style={{ width: `${umbralSeguro}%`, backgroundColor: '#f59e0b' }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Cuando una solicitud activa consuma al menos el <strong>{umbralSeguro}%</strong> de su ventana de atención antes de vencer, se emitirá la alerta preventiva a Encargados UMI y al técnico asignado.
                </p>
              </div>
            </div>

            <div>
              <label
                style={{
                  padding: '14px 16px',
                  backgroundColor: alertasAns.alertaPrealertaActiva ? '#f0fdf4' : '#f8fafc',
                  borderColor: alertasAns.alertaPrealertaActiva ? '#bbf7d0' : '#cbd5e1',
                }}
                className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all ${
                  readOnly ? 'opacity-60 cursor-not-allowed' : 'hover:shadow-sm'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={alertasAns.alertaPrealertaActiva}
                  onChange={(e) =>
                    setAlertasAns({
                      ...alertasAns,
                      alertaPrealertaActiva: e.target.checked,
                    })
                  }
                  className="mt-1 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 shrink-0"
                />
                <div className="text-xs space-y-1">
                  <span className="font-bold text-slate-900 block">
                    {alertasAns.alertaPrealertaActiva
                      ? 'Monitoreo preventivo ANS activo'
                      : 'Monitoreo preventivo ANS pausado'}
                  </span>
                  <span className="text-slate-600 leading-relaxed block">
                    Evalúa periódicamente las solicitudes abiertas contra el porcentaje configurado.
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Tiempos complementarios de escalamiento y emergencia */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Escalamiento post-vencimiento (horas)
              </label>
              <input
                type="number"
                min={1}
                max={720}
                disabled={readOnly}
                value={alertasAns.horasEscalamientoPostVencimiento}
                onChange={(e) =>
                  setAlertasAns({
                    ...alertasAns,
                    horasEscalamientoPostVencimiento: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
              />
              <p className="text-[11px] text-slate-500">
                Tiempo tras el vencimiento para escalar a Coordinación GIM (defecto: 72 h).
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Confirmación emergencia crítica (horas)
              </label>
              <input
                type="number"
                min={1}
                max={72}
                disabled={readOnly}
                value={alertasAns.horasConfirmacionEmergencia}
                onChange={(e) =>
                  setAlertasAns({
                    ...alertasAns,
                    horasConfirmacionEmergencia: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
              />
              <p className="text-[11px] text-slate-500">
                Plazo máximo esperado para confirmar atención de emergencia (defecto: 2 h).
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Correo responsable Mantenimiento Mayor
              </label>
              <input
                type="email"
                disabled={readOnly}
                value={alertasAns.responsableMantenimientoMayorEmail}
                onChange={(e) =>
                  setAlertasAns({
                    ...alertasAns,
                    responsableMantenimientoMayorEmail: e.target.value,
                  })
                }
                placeholder="coordinador@esap.edu.co"
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
              />
              <p className="text-[11px] text-slate-500">
                Referencia institucional para escalamientos de mantenimiento mayor.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* SECCIÓN 2: CANALES DE NOTIFICACIÓN EXCLUSIVOS DE INFRAESTRUCTURA */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0"
              style={{ backgroundColor: '#2563eb', color: '#ffffff' }}
            >
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Canales de notificación de Infraestructura (UMI)
              </h3>
              <p className="text-xs text-slate-600">
                Por defecto todos los eventos envían por <strong>Correo y campana</strong>. Puedes ajustar cada grupo de forma independiente.
              </p>
            </div>
          </div>

          <label
            style={{
              padding: '8px 14px',
              backgroundColor: notificaciones.activo ? '#f0fdf4' : '#fef2f2',
              borderColor: notificaciones.activo ? '#bbf7d0' : '#fecaca',
              color: notificaciones.activo ? '#166534' : '#991b1b',
            }}
            className={`inline-flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer select-none ${
              readOnly ? 'opacity-60 cursor-not-allowed' : ''
            }`}
          >
            <input
              type="checkbox"
              disabled={readOnly}
              checked={notificaciones.activo}
              onChange={(e) =>
                setNotificaciones({ ...notificaciones, activo: e.target.checked })
              }
              className="w-4 h-4 rounded text-emerald-600"
            />
            {notificaciones.activo
              ? 'Notificaciones Infraestructura ACTIVAS'
              : 'Notificaciones Infraestructura PAUSADAS'}
          </label>
        </div>

        {/* Barra de canal por defecto */}
        <div className="px-5 py-3.5 bg-slate-50/40 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-bold text-slate-700">Canal por defecto:</span>
            <select
              disabled={readOnly}
              value={notificaciones.canalPorDefecto}
              onChange={(e) =>
                setNotificaciones({
                  ...notificaciones,
                  canalPorDefecto: e.target.value as CanalNotificacionUmi,
                })
              }
              className="px-3 py-1.5 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
            >
              {CANALES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={aplicarCanalPorDefectoATodos}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors self-start sm:self-auto"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
              Aplicar canal por defecto a todos
            </button>
          )}
        </div>

        {!notificaciones.activo && (
          <div className="mx-5 mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-rose-800">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            Mientras el interruptor general esté pausado, no se despacharán correos ni alertas en campana del módulo de Infraestructura.
          </div>
        )}

        {/* Tabla de eventos */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3 text-left font-bold">Evento de Infraestructura</th>
                <th className="px-4 py-3 text-left font-bold">Destinatarios</th>
                <th className="px-4 py-3 text-center font-bold w-28">Estado</th>
                <th className="px-5 py-3 text-right font-bold w-72">Canal de envío</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {catalogoEventos.map((ev) => {
                const cfg = notificaciones.eventos[ev.grupo] || {
                  activo: true,
                  canal: notificaciones.canalPorDefecto,
                };
                const deshabilitado = readOnly || !notificaciones.activo;
                return (
                  <tr
                    key={ev.grupo}
                    className={`transition-colors hover:bg-slate-50/70 ${
                      !cfg.activo || !notificaciones.activo ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900 text-xs">{ev.nombre}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 max-w-md">
                        {ev.descripcion}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">
                        {ev.destinatarios}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          disabled={deshabilitado}
                          checked={cfg.activo}
                          onChange={(e) =>
                            actualizarEvento(ev.grupo, { activo: e.target.checked })
                          }
                          className="w-4 h-4 rounded text-emerald-600"
                        />
                        <span
                          className={`font-bold text-[11px] ${
                            cfg.activo ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {cfg.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </label>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                        {CANALES.map((c) => {
                          const selected = cfg.canal === c.value;
                          return (
                            <button
                              key={c.value}
                              type="button"
                              disabled={deshabilitado || !cfg.activo}
                              onClick={() => actualizarEvento(ev.grupo, { canal: c.value })}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                selected
                                  ? 'bg-blue-600 text-white shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              } disabled:opacity-50`}
                              style={selected ? { backgroundColor: '#2563eb', color: '#ffffff' } : undefined}
                            >
                              {c.value === 'CORREO' && <Mail className="w-3 h-3" />}
                              {c.value === 'CAMPANA' && <Bell className="w-3 h-3" />}
                              {c.value === 'AMBOS' && <ShieldCheck className="w-3 h-3" />}
                              {c.corto}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer de guardado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="text-[11px] text-slate-500">
          {notificaciones.fechaModificacion || alertasAns.fechaModificacion ? (
            <span>
              Última actualización:{' '}
              <strong>
                {new Date(
                  notificaciones.fechaModificacion || alertasAns.fechaModificacion || '',
                ).toLocaleString('es-CO')}
              </strong>
              {(notificaciones.modificadoPor || alertasAns.modificadoPor) &&
                ` por ${notificaciones.modificadoPor || alertasAns.modificadoPor}`}
            </span>
          ) : (
            <span>Valores por defecto activos: 70% ANS y canal Correo + Campana.</span>
          )}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cargar}
              disabled={guardando}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recargar
            </button>
            <button
              type="button"
              onClick={guardarTodo}
              disabled={guardando}
              style={{ backgroundColor: '#2563eb', color: '#ffffff' }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm disabled:opacity-60 transition-colors"
            >
              {guardando ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {guardando ? 'Guardando...' : 'Guardar Notificaciones y ANS'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
