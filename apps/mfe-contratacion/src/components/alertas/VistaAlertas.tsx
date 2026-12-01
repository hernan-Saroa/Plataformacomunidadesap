import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CalendarRange,
  ClipboardCheck,
  FileClock,
  FileCheck2,
  Landmark,
  ShieldAlert,
  Timer,
  Undo2,
  UserX,
} from 'lucide-react';

import { contratacionService } from '../../services/contratacionService';
import { Cargando } from '../shared/PiezasPanel';
import { AlertaVencimiento } from '../../types';
import { fechaLarga } from '../shared/fechas';
import { PERMISOS } from '../../auth/permisos';
import { useAlcance } from '../../auth/alcance';
import { ParametrosAlertas } from './ParametrosAlertas';
import { CorreosInstitucionales } from './CorreosInstitucionales';

const RASGOS: Record<
  AlertaVencimiento['tipo'],
  { etiqueta: string; icono: typeof ShieldAlert; color: string }
> = {
  AMPARO: { etiqueta: 'Póliza', icono: ShieldAlert, color: '#7C3AED' },
  CDP: { etiqueta: 'CDP', icono: Landmark, color: '#0891B2' },
  REGISTRO_PRESUPUESTAL: { etiqueta: 'RP', icono: Landmark, color: '#0891B2' },
  LIQUIDACION: { etiqueta: 'Liquidación', icono: FileCheck2, color: '#D97706' },
  // Verde y no rojo: no es un plazo que corre en contra, es una decisión que se
  // le pide a quien mira. Comparte lista con los vencimientos porque son las
  // dos cosas que le reclaman atención, pero no son lo mismo.
  APROBACION_PENDIENTE: { etiqueta: 'Aprobar', icono: ClipboardCheck, color: '#059669' },
  // Ámbar y no verde: la aprobación es una decisión que se pide; esta es una
  // corrección que se debe. Tampoco es roja —nada ha vencido—, pero el trabajo
  // está parado hasta que se resuelva.
  DEVUELTA_PARA_CORREGIR: { etiqueta: 'Corregir', icono: Undo2, color: '#D97706' },
  // Mismo ámbar y por lo mismo: nada ha vencido, pero el proceso está parado
  // porque un puesto obligatorio no tiene quien lo ocupe (109).
  SIN_RESPONSABLE: { etiqueta: 'Puesto vacío', icono: UserX, color: '#D97706' },
  // Rojo como un vencimiento, porque lo es: el de una actividad del proceso.
  PLAZO_ACTIVIDAD: { etiqueta: 'Plazo', icono: Timer, color: '#DC2626' },
  // Ámbar: el acta no frena el proceso, pero se debe desde el día de la sesión
  // (113). Vencido el plazo, la fila se pinta como cualquier vencimiento.
  ACTA_COMITE_PENDIENTE: { etiqueta: 'Acta del comité', icono: FileClock, color: '#D97706' },
  MEMORANDO_COMITE_PENDIENTE: { etiqueta: 'Memorando del comité evaluador', icono: FileClock, color: '#D97706' },
  // Rojo como un vencimiento: la fecha de fin de una etapa del cronograma de
  // la 5.2 (135). Lleva a la 5.2, donde se ajusta.
  CRONOGRAMA_ETAPA: { etiqueta: 'Cronograma', icono: CalendarRange, color: '#DC2626' },
  CRONOGRAMA_ACTIVIDAD: { etiqueta: 'Cronograma', icono: CalendarRange, color: '#DC2626' },
};

/**
 * Alertas de vencimiento — tab propio (EFDS-1185, RF-SIS-03).
 *
 * Va en el menú y no dentro de un proceso porque quien vigila vencimientos los
 * mira todos juntos: una póliza que vence no se descubre entrando proceso por
 * proceso.
 */
interface Props {
  /**
   * Abre el proceso de la alerta. El numeral llega cuando es una aprobación
   * pendiente, para caer directamente en la actividad que hay que resolver.
   */
  onAbrir?: (procesoId: string, numeral?: string, tipo?: AlertaVencimiento['tipo']) => void;
}

export function VistaAlertas({ onAbrir }: Props = {}) {
  const [alertas, setAlertas] = useState<AlertaVencimiento[]>([]);
  /**
   * Pendientes para todos; la configuración, solo para quien la administra.
   *
   * La anticipación ya no se elige aquí con botones de 15, 30, 60 o 90 días:
   * la fija la Dirección para cada tipo de vencimiento, y dos formas de decir
   * lo mismo hacían dudar de cuál mandaba.
   */
  const [pestana, setPestana] = useState<'pendientes' | 'configuracion'>('pendientes');
  const { tiene } = useAlcance();
  const puedeConfigurar = tiene(PERMISOS.configurar);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCargando(true);
    contratacionService
      .alertas()
      .then((a) => {
        setAlertas(a);
        setError(null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
  }, []);

  const vencidas = alertas.filter((a) => a.estado === 'VENCIDO');
  const porVencer = alertas.filter((a) => a.estado === 'POR_VENCER');

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <div className="flex items-start gap-3">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: '#DC262615' }}
          >
            <BellRing className="w-5 h-5" style={{ color: '#DC2626' }} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold m-0" style={{ color: '#DC2626' }}>
              Alertas
            </h2>
            <p className="text-[12.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">
              Lo que te espera: pólizas, CDP, registros presupuestales y plazos de
              liquidación por vencer, y las actividades que te toca aprobar. Lo más urgente
              arriba.
            </p>
          </div>
        </div>

        {puedeConfigurar && (
          <div className="mt-4 pt-4 border-t border-gray-100 flex items-center gap-2 flex-wrap">
            {(
              [
                ['pendientes', 'Pendientes'],
                ['configuracion', 'Configuración'],
              ] as const
            ).map(([id, etiqueta]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPestana(id)}
                aria-pressed={pestana === id}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/40 ${
                    pestana === id
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-white border-gray-200 text-slate-600 hover:border-slate-300'
                  }`}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        )}
      </div>

      {pestana === 'configuracion' && puedeConfigurar ? (
        <>
          <ParametrosAlertas puedeEditar />
          <CorreosInstitucionales puedeEditar />
        </>
      ) : (
      <>

      {/* Lo vencido primero y aparte: no es lo mismo «se acerca» que «se pasó». */}
      {!cargando && !error && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Resumen
            etiqueta="Ya vencieron"
            cuantas={vencidas.length}
            color="#DC2626"
            icono={ShieldAlert}
          />
          <Resumen
            etiqueta="Por vencer"
            cuantas={porVencer.length}
            color="#D97706"
            icono={Timer}
          />
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        {cargando ? (
          <Cargando filas={3} />
        ) : error ? (
          <p className="text-xs text-red-600 m-0 px-4 py-6 text-center">{error}</p>
        ) : alertas.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <FileCheck2 className="w-8 h-8 mx-auto text-emerald-300 mb-2" aria-hidden="true" />
            <p className="text-[12.5px] font-bold text-slate-700 m-0">Nada pendiente</p>
            <p className="text-[11.5px] text-slate-500 m-0 mt-0.5">
              No tienes actividades por aprobar, y nada está por vencer.
            </p>
          </div>
        ) : (
          <ul className="m-0 p-0 list-none divide-y divide-gray-100">
            {alertas.map((a, i) => (
              <Fila key={`${a.procesoId}-${a.tipo}-${i}`} a={a} onAbrir={onAbrir} />
            ))}
          </ul>
        )}
      </div>
      </>
      )}
    </div>
  );
}

const Resumen = ({
  etiqueta,
  cuantas,
  color,
  icono: Icono,
}: {
  etiqueta: string;
  cuantas: number;
  color: string;
  icono: typeof ShieldAlert;
}) => (
  <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
    <span
      className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
      style={{ backgroundColor: `${color}15` }}
    >
      <Icono className="w-4 h-4" style={{ color }} aria-hidden="true" />
    </span>
    <div className="min-w-0">
      <span className="block text-xl font-bold leading-none" style={{ color }}>
        {cuantas}
      </span>
      <span className="block text-[11px] text-slate-500 mt-0.5">{etiqueta}</span>
    </div>
  </div>
);

function Fila({
  a,
  onAbrir,
}: {
  a: AlertaVencimiento;
  onAbrir?: (procesoId: string, numeral?: string, tipo?: AlertaVencimiento['tipo']) => void;
}) {
  const rasgo = RASGOS[a.tipo];
  const vencido = a.estado === 'VENCIDO';
  const esAprobacion = a.tipo === 'APROBACION_PENDIENTE';
  const esDevolucion = a.tipo === 'DEVUELTA_PARA_CORREGIR';
  /**
   * Ninguna de las tres vence: una espera decisión, otra corrección, y la
   * tercera avisa de un proceso con un puesto obligatorio vacío.
   */
  const sinPlazo = esAprobacion || esDevolucion || a.tipo === 'SIN_RESPONSABLE';
  /** El plazo de una actividad: se cuenta en días hábiles y lleva a la actividad. */
  const esPlazoActividad = a.tipo === 'PLAZO_ACTIVIDAD';
  /** El acta de una sesión del comité: lleva a la 3.7 o a la 5.6.1. */
  const esActaComite = a.tipo === 'ACTA_COMITE_PENDIENTE' || a.tipo === 'MEMORANDO_COMITE_PENDIENTE';

  // En una aprobación la descripción empieza por el numeral —«3.5 · Definir
  // modalidad»—, que es lo que permite abrir la actividad y no solo el proceso.
  // La devolución la trae igual, y llevar a quien corrige hasta la actividad
  // —no hasta el proceso— es justamente lo que le ahorra buscarla. «Sin
  // abogado» abre con la 3.4, que es la actividad que está trancada.
  const numeral =
    a.tipo === 'CRONOGRAMA_ETAPA'
      ? '5.2'
      : a.tipo === 'CRONOGRAMA_ACTIVIDAD' || sinPlazo || esPlazoActividad || esActaComite
        ? a.descripcion.split('·')[0].trim()
        : undefined;
  /** «1 día hábil», «3 días hábiles»: en el plazo se dice el número bien dicho. */
  const dias = (n: number) =>
    esPlazoActividad ? (Math.abs(n) === 1 ? 'día hábil' : 'días hábiles') : 'días';

  return (
    <li
      onClick={() => onAbrir?.(a.procesoId, numeral, a.tipo)}
      className={`flex items-center gap-3 px-4 py-3 ${
        onAbrir ? 'cursor-pointer hover:bg-slate-50 transition-colors' : ''
      }`}
    >
      <span
        className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: `${rasgo.color}12` }}
      >
        <rasgo.icono className="w-4 h-4" style={{ color: rasgo.color }} aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-[12.5px] font-bold text-slate-800">{a.descripcion}</span>
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded border"
            style={{
              color: rasgo.color,
              borderColor: `${rasgo.color}40`,
              backgroundColor: `${rasgo.color}0D`,
            }}
          >
            {rasgo.etiqueta}
          </span>
        </div>
        <p className="text-[11px] text-slate-500 m-0 mt-0.5">
          {a.contrato ?? a.radicado ?? '—'}
          {/* En la devuelta el nombre es de quien la devolvió, no de un
              responsable: decir «sin responsable asignado» sobre una actividad
              que es tuya no significaría nada. */}
          {/* El plazo de una actividad no tiene «responsable» en la alerta: le
              llega a quien le toca, configurado en la ficha. */}
          {a.responsable
            ? ` · ${esDevolucion ? `la devolvió ${a.responsable}` : a.responsable}`
            : esDevolucion || esPlazoActividad
              ? ''
              : ' · sin responsable asignado'}
        </p>
      </div>

      <div className="text-right flex-shrink-0">
        <span
          /* La aprobación no vence, pero tampoco está «bien»: en verde, «Esperando
             33 días» parecía una buena noticia. Va en neutro. */
          className={`block text-[12px] font-bold ${
            esAprobacion
              ? 'text-slate-600'
              : esDevolucion
                ? 'text-amber-700'
                : vencido
                  ? 'text-red-600'
                  : 'text-amber-600'
          }`}
        >
          {/* Ni la aprobación ni la devolución vencen: llevan esperando. Decir
              «vence en -3 días» sería contar al revés algo que no tiene plazo.
              Y en la devuelta se dice desde cuándo, que es lo que mide cuánto
              lleva parado el proceso. */}
          {esDevolucion
            ? a.diasRestantes === 0
              ? 'Devuelta hoy'
              : `Devuelta hace ${Math.abs(a.diasRestantes)} días`
            : esAprobacion
            ? a.diasRestantes === 0
              ? 'Esperando desde hoy'
              : `Esperando ${Math.abs(a.diasRestantes)} días`
            : vencido
              ? `Venció hace ${Math.abs(a.diasRestantes)} ${dias(a.diasRestantes)}`
              : a.diasRestantes === 0
                ? 'Vence hoy'
                : `En ${a.diasRestantes} ${dias(a.diasRestantes)}`}
        </span>
        <span className="block text-[10.5px] text-slate-400 tabular-nums">
          {fechaLarga(a.vence.slice(0, 10))}
        </span>
      </div>
    </li>
  );
}
