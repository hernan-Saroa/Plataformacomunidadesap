import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  MapPin,
  Send,
  ShieldCheck,
  Star,
  User,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { PublicNavbar } from './PublicNavbar';
import {
  infraestructuraPublicService,
  ResumenCalificacionPublica,
} from '../../services/api/infraestructuraPublic.service';

interface PublicInfraestructuraCalificacionProps {
  onBack: () => void;
  onLoginClick?: () => void;
}

const VALORES_ESTRELLAS: readonly (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5] as const;

const ETIQUETA_ESTRELLA: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Muy insatisfecho',
  2: 'Insatisfecho',
  3: 'Aceptable',
  4: 'Satisfecho',
  5: 'Muy satisfecho',
};

const MAX_OBS_LEN = 500;

function formatearFecha(valor?: string | null): string {
  if (!valor) return 'N/A';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleString('es-CO', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PublicInfraestructuraCalificacion: React.FC<
  PublicInfraestructuraCalificacionProps
> = ({ onBack, onLoginClick }) => {
  const token = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('token') || '').trim();
  }, []);

  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [resumen, setResumen] = useState<ResumenCalificacionPublica | null>(null);

  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5 | null>(null);
  const [hoverRating, setHoverRating] = useState<1 | 2 | 3 | 4 | 5 | 0>(0);
  const [observaciones, setObservaciones] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [recienEnviada, setRecienEnviada] = useState(false);

  useEffect(() => {
    let cancelado = false;

    const cargar = async () => {
      if (!token) {
        setErrorCarga(
          'El enlace de calificación no incluye un token válido. Abre nuevamente el botón del correo institucional.',
        );
        setCargando(false);
        return;
      }
      setCargando(true);
      setErrorCarga(null);
      try {
        const data = await infraestructuraPublicService.consultarCalificacionPublica(token);
        if (!cancelado) {
          setResumen(data);
        }
      } catch (err: any) {
        if (!cancelado) {
          setErrorCarga(
            err?.message ||
              'No fue posible validar el enlace de calificación. Verifica que el vínculo esté completo o vigente.',
          );
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    };

    cargar();
    return () => {
      cancelado = true;
    };
  }, [token]);

  const handleEnviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !rating) {
      toast.error('Selecciona una calificación', {
        description: 'Elige entre 1 y 5 estrellas antes de enviar tu evaluación.',
      });
      return;
    }

    setEnviando(true);
    try {
      const resp = await infraestructuraPublicService.registrarCalificacionPublica({
        token,
        calificacionServicio: rating,
        observacionesConformidad: observaciones.trim() || undefined,
      });
      setResumen(resp);
      setRecienEnviada(true);
      toast.success('Calificación registrada exitosamente', {
        description: `Gracias por evaluar la solicitud #${resp.solicitud.consecutivo} con ${rating}/5 estrellas.`,
      });
    } catch (err: any) {
      toast.error('No se pudo registrar la calificación', {
        description: err?.message || 'Intenta nuevamente en unos momentos.',
      });
    } finally {
      setEnviando(false);
    }
  };

  const estrellaActiva = (hoverRating || rating || 0) as 0 | 1 | 2 | 3 | 4 | 5;
  const sol = resumen?.solicitud;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar
        onLoginClick={onLoginClick || onBack}
        onHomeClick={onBack}
      />

      {/* Encabezado institucional ESAP */}
      <div
        className="w-full text-white"
        style={{
          background: 'linear-gradient(135deg, #003DA5 0%, #1565C0 100%)',
          paddingTop: '96px',
          paddingBottom: '44px',
        }}
      >
        <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
            style={{
              backgroundColor: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al portal ESAP
          </button>

          <div className="flex items-start gap-3 pt-1">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: '#ffffff' }}
            >
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Calificación del Servicio de Mantenimiento e Infraestructura
              </h1>
              <p
                className="text-sm mt-1 leading-relaxed"
                style={{ color: 'rgba(255,255,255,0.92)' }}
              >
                Tu opinión nos ayuda a mejorar continuamente la atención de la Unidad de
                Mantenimiento e Infraestructura (UMI) de la ESAP. No necesitas iniciar sesión.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Contenido principal */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 -mt-6 pb-14">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
          {cargando ? (
            <div className="p-12 flex flex-col items-center justify-center text-center gap-3">
              <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#003DA5' }} />
              <p className="text-sm font-semibold text-slate-700">
                Validando enlace y cargando detalle de tu solicitud...
              </p>
            </div>
          ) : errorCarga ? (
            <div className="p-8 sm:p-10 text-center space-y-4">
              <div
                className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
                style={{ backgroundColor: '#fef2f2', color: '#dc2626' }}
              >
                <AlertCircle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-extrabold text-slate-900">
                  Enlace de evaluación no disponible
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  {errorCarga}
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm transition-colors"
                  style={{ backgroundColor: '#003DA5', color: '#ffffff' }}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Ir al portal institucional
                </button>
              </div>
            </div>
          ) : sol ? (
            <div className="divide-y divide-slate-200">
              {/* Resumen de la solicitud */}
              <div className="p-6 sm:p-7 space-y-4" style={{ backgroundColor: '#f8fafc' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold font-mono"
                      style={{ backgroundColor: '#dbeafe', color: '#1e3a8a' }}
                    >
                      #{sol.consecutivo}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      Radicada: {formatearFecha(sol.fechaRadicacion)}
                    </span>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                    style={{ backgroundColor: '#dcfce7', color: '#166534' }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {sol.estado === 'COMPLETADA'
                      ? 'Cierre técnico listo para evaluar'
                      : sol.estado === 'CERRADA'
                        ? 'Cerrada a satisfacción'
                        : sol.estado === 'CERRADA_SIN_RESPUESTA'
                          ? 'Cerrada automáticamente'
                          : sol.estado}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
                  <div className="flex items-start gap-2 bg-white rounded-xl border border-slate-200 p-3">
                    <Building2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#003DA5' }} />
                    <div>
                      <div className="font-bold text-slate-900">Sede / Ubicación</div>
                      <div className="text-slate-600 mt-0.5">{sol.ubicacion}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 bg-white rounded-xl border border-slate-200 p-3">
                    <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#003DA5' }} />
                    <div>
                      <div className="font-bold text-slate-900">Espacio / Salón</div>
                      <div className="text-slate-600 mt-0.5">
                        {sol.espacio || 'No especificado'}
                        {sol.piso ? ` · Piso ${sol.piso}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 bg-white rounded-xl border border-slate-200 p-3">
                    <User className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#003DA5' }} />
                    <div>
                      <div className="font-bold text-slate-900">Solicitante</div>
                      <div className="text-slate-600 mt-0.5">{sol.solicitanteNombre}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 bg-white rounded-xl border border-slate-200 p-3">
                    <Calendar className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#003DA5' }} />
                    <div>
                      <div className="font-bold text-slate-900">Fecha de cierre técnico</div>
                      <div className="text-slate-600 mt-0.5">
                        {formatearFecha(sol.fechaCierreTecnico)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">Novedad reportada</div>
                    <p className="text-slate-600 mt-0.5 leading-relaxed">{sol.descripcion}</p>
                  </div>
                  {sol.trabajoRealizado && (
                    <div className="pt-2.5 border-t border-slate-100">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5" style={{ color: '#0f766e' }} />
                        Trabajo realizado por la UMI
                      </div>
                      <p className="text-slate-700 mt-0.5 leading-relaxed">
                        {sol.trabajoRealizado}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Cuerpo interactivo según estado */}
              <div className="p-6 sm:p-8">
                {resumen?.estadoFormulario === 'YA_CALIFICADA' ? (
                  <div className="text-center space-y-4 py-4">
                    <div
                      className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
                      style={{ backgroundColor: '#dcfce7', color: '#15803d' }}
                    >
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-lg font-extrabold text-slate-900">
                        {recienEnviada
                          ? 'Muchas gracias por tu evaluación'
                          : 'Esta solicitud ya fue calificada'}
                      </h2>
                      <p className="text-sm text-slate-600">
                        {recienEnviada
                          ? 'Tu calificación y confirmación de cierre han quedado registradas correctamente.'
                          : 'Ya contamos con tu valoración para esta solicitud.'}
                      </p>
                    </div>

                    {sol.calificacionServicio && (
                      <div
                        className="inline-flex flex-col items-center gap-2 px-6 py-4 rounded-2xl border"
                        style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a' }}
                      >
                        <div className="flex items-center gap-1.5">
                          {VALORES_ESTRELLAS.map((v) => (
                            <Star
                              key={v}
                              className="w-6 h-6"
                              style={{
                                color: v <= (sol.calificacionServicio || 0) ? '#f59e0b' : '#cbd5e1',
                                fill: v <= (sol.calificacionServicio || 0) ? '#f59e0b' : 'none',
                              }}
                            />
                          ))}
                        </div>
                        <div className="text-sm font-extrabold text-slate-900">
                          {sol.calificacionServicio} / 5 —{' '}
                          {ETIQUETA_ESTRELLA[sol.calificacionServicio]}
                        </div>
                        {sol.fechaCalificacion && (
                          <div className="text-xs text-slate-500">
                            Registrada el {formatearFecha(sol.fechaCalificacion)}
                          </div>
                        )}
                      </div>
                    )}

                    {sol.observacionesConformidad && (
                      <div className="max-w-lg mx-auto text-left bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
                        <span className="font-bold text-slate-900 block mb-1">Tu comentario:</span>
                        {sol.observacionesConformidad}
                      </div>
                    )}

                    <div className="pt-3">
                      <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm"
                        style={{ backgroundColor: '#003DA5', color: '#ffffff' }}
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Volver al portal ESAP
                      </button>
                    </div>
                  </div>
                ) : resumen?.estadoFormulario === 'NO_DISPONIBLE' ? (
                  <div className="text-center space-y-4 py-4">
                    <div
                      className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
                      style={{ backgroundColor: '#fef3c7', color: '#b45309' }}
                    >
                      <Clock className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Solicitud aún en gestión
                      </h2>
                      <p className="text-sm text-slate-600 max-w-md mx-auto">
                        Esta solicitud se encuentra actualmente en estado <strong>{sol.estado}</strong>.
                        Podrás calificar el servicio tan pronto finalice el cierre técnico.
                      </p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleEnviar} className="space-y-6">
                    <div className="text-center space-y-2">
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        ¿Cómo calificas la atención recibida?
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-600">
                        Selecciona una puntuación de 1 a 5 estrellas para calificar el servicio y
                        confirmar el cierre de tu solicitud.
                      </p>

                      {/* Selector de 5 estrellas */}
                      <div
                        className="flex items-center justify-center gap-2 sm:gap-3 pt-3"
                        onMouseLeave={() => setHoverRating(0)}
                      >
                        {VALORES_ESTRELLAS.map((valor) => {
                          const iluminada = valor <= estrellaActiva;
                          return (
                            <button
                              key={valor}
                              type="button"
                              aria-label={`Calificar con ${valor} de 5 estrellas: ${ETIQUETA_ESTRELLA[valor]}`}
                              onMouseEnter={() => setHoverRating(valor)}
                              onClick={() => setRating(valor)}
                              className="p-2 rounded-xl transition-transform hover:scale-110 focus:outline-none"
                              style={{
                                backgroundColor: iluminada ? '#fffbeb' : '#f8fafc',
                                border: iluminada ? '1px solid #fcd34d' : '1px solid #e2e8f0',
                              }}
                            >
                              <Star
                                className="w-8 h-8 sm:w-9 sm:h-9"
                                style={{
                                  color: iluminada ? '#f59e0b' : '#cbd5e1',
                                  fill: iluminada ? '#f59e0b' : 'none',
                                }}
                              />
                            </button>
                          );
                        })}
                      </div>

                      <div className="h-6 flex items-center justify-center">
                        {estrellaActiva > 0 ? (
                          <span
                            className="inline-flex items-center px-3 py-0.5 rounded-full text-xs font-extrabold"
                            style={{ backgroundColor: '#fef3c7', color: '#92400e' }}
                          >
                            {estrellaActiva} / 5 — {ETIQUETA_ESTRELLA[estrellaActiva as 1 | 2 | 3 | 4 | 5]}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Haz clic sobre una estrella para elegir tu puntuación
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Observaciones opcionales */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-800">
                        Comentarios u observaciones (opcional)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={MAX_OBS_LEN}
                        value={observaciones}
                        onChange={(e) => setObservaciones(e.target.value)}
                        placeholder="Cuéntanos brevemente cómo fue la atención recibida o si tienes alguna sugerencia..."
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                      />
                      <div className="text-right text-[11px] text-slate-400">
                        {observaciones.length} / {MAX_OBS_LEN} caracteres
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={onBack}
                        disabled={enviando}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-bold hover:bg-slate-50 disabled:opacity-60"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={enviando || !rating}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-extrabold shadow-md disabled:opacity-50 transition-all"
                        style={{ backgroundColor: '#003DA5', color: '#ffffff' }}
                      >
                        {enviando ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        {enviando ? 'Enviando evaluación...' : 'Enviar calificación'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
};
