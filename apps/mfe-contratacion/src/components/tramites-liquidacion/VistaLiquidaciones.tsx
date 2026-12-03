import React, { useEffect, useState } from 'react';
import { ArrowLeft, FileCheck2, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { ProcesoPorLiquidar, TramiteLiquidacionResumen } from '../../types';
import { ModuleHeader } from '../shared/ModuleHeader';
import { momento } from '../shared/fechas';
import { useAlcance } from '../../auth/alcance';
import { BuscadorBandeja, coincideBusqueda } from '../shared/BuscadorBandeja';
import { COLOR_ESTADO_LIQUIDACION, DetalleTramiteLiquidacion } from './DetalleTramiteLiquidacion';
import { RadicarLiquidacion } from './RadicarLiquidacion';
import { NombrePersona } from '../shared/NombrePersona';

type Filtro = 'mias' | 'abiertas' | 'todas';
const CERRADAS = ['RECIBIDA', 'NO_VALIDA', 'PUBLICADA', 'CERRADA', 'DESISTIDA'];

/**
 * Bandeja de liquidaciones y cierres (151), con el mismo diseño que la de
 * Modificaciones.
 *
 * Se radican aquí: «Radicar una liquidación o cierre» lista los procesos que
 * están en la etapa 9 —y deja radicar la de un contrato pasado (156)—, y
 * radicar la de un proceso abre su etapa 10. Después la ven quienes la
 * asignan, revisan y dan visto bueno, con lo que les toca primero.
 */
export function VistaLiquidaciones({ onVerProceso }: { onVerProceso?: (procesoId: string) => void }) {
  const { puede } = useAlcance();
  const [lista, setLista] = useState<TramiteLiquidacionResumen[]>([]);
  const [porRadicar, setPorRadicar] = useState<ProcesoPorLiquidar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [radicando, setRadicando] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>('mias');
  const [texto, setTexto] = useState('');

  useEffect(() => {
    if (abierta || radicando) return;
    setCargando(true);
    Promise.all([contratacionService.bandejaLiquidaciones(), contratacionService.procesosPorLiquidar()])
      .then(([tramites, procesos]) => {
        setLista(tramites);
        setPorRadicar(procesos);
      })
      .catch((err: any) => toast.error('No se pudo cargar la bandeja', { description: err.message }))
      .finally(() => setCargando(false));
  }, [abierta, radicando]);

  if (radicando) {
    return (
      <RadicarLiquidacion
        onVolver={() => setRadicando(false)}
        onRadicada={(t) => {
          setRadicando(false);
          setAbierta(t.id);
        }}
      />
    );
  }

  if (abierta) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setAbierta(null)}
          className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Volver a la bandeja
        </button>
        <DetalleTramiteLiquidacion id={abierta} onVerProceso={onVerProceso} />
      </div>
    );
  }

  const visibles = lista
    .filter((t) => (filtro === 'mias' ? t.meToca : filtro === 'abiertas' ? !CERRADAS.includes(t.estado) : true))
    .filter((t) =>
      coincideBusqueda(texto, [t.radicado, t.claseNombre, t.contratoNumero, t.contratistaNombre, t.radicadoProceso, t.radicadaPor]),
    );
  const pendientes = lista.filter((t) => t.meToca).length;
  const listos = porRadicar.filter((p) => p.listo).length;
  // Quien puede radicar: el permiso de editar el trámite, o el área que creó
  // alguno de los procesos que esperan (el servidor solo le devuelve esos).
  const radica = puede('editar', 'LIQ') || puede('editar', 'CIE') || porRadicar.length > 0;

  return (
    <div className="space-y-3 md:space-y-4">
      <ModuleHeader
        title="Liquidaciones y cierres"
        subtitle="Liquidación o cierre de los contratos en la etapa 9, también de los contratos pasados"
        icon={<FileCheck2 className="w-5 h-5" />}
        buttons={
          radica
            ? [{ label: 'Radicar una liquidación o cierre', icon: <Plus className="w-4 h-4" />, onClick: () => setRadicando(true) }]
            : []
        }
      />

      {radica && porRadicar.length > 0 && (
        <button
          type="button"
          onClick={() => setRadicando(true)}
          className="w-full text-left rounded-xl border border-gray-200 bg-white px-4 py-3 hover:bg-slate-50"
        >
          <span className="block text-[12.5px] font-bold text-slate-800">
            {porRadicar.length === 1 ? 'Hay 1 proceso' : `Hay ${porRadicar.length} procesos`} en la etapa 9 esperando su
            liquidación o cierre{listos ? ` (${listos} ${listos === 1 ? 'lista' : 'listas'} para radicar)` : ''}
          </span>
          <span className="block text-[11px] text-slate-500 mt-0.5">
            Pulsa para elegir el proceso, ver qué le falta y radicar. Al radicar se abre la etapa 10 del proceso.
          </span>
        </button>
      )}

      <div className="flex gap-2 flex-wrap items-center">
        {([
          ['mias', `Me tocan${pendientes ? ` (${pendientes})` : ''}`],
          ['abiertas', 'En curso'],
          ['todas', 'Todas'],
        ] as const).map(([clave, etiqueta]) => (
          <button
            key={clave}
            type="button"
            onClick={() => setFiltro(clave)}
            className={`px-3 py-1.5 text-[11.5px] font-bold rounded-md border ${
              filtro === clave ? 'bg-[#003DA5] text-white border-[#003DA5]' : 'bg-white text-slate-700 border-gray-300 hover:bg-slate-50'
            }`}
          >
            {etiqueta}
          </button>
        ))}
        <BuscadorBandeja
          id="liq-bandeja-buscar"
          valor={texto}
          onCambiar={setTexto}
          placeholder="Buscar por radicado, contrato, contratista o proceso"
        />
      </div>

      <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        {cargando && <p className="text-[11.5px] text-slate-400 m-0 px-4 py-6">Cargando…</p>}
        {!cargando && visibles.length === 0 && (
          <p className="text-[12px] text-slate-500 m-0 px-4 py-8 text-center">
            {texto.trim()
              ? 'Ningún trámite coincide con la búsqueda.'
              : filtro === 'mias'
                ? 'No tienes liquidaciones ni cierres pendientes.'
                : 'No hay liquidaciones ni cierres radicados.'}
          </p>
        )}
        {!cargando &&
          visibles.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAbierta(t.id)}
              className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-start gap-3 flex-wrap"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-slate-800 m-0">
                  {t.radicado} · contrato {t.contratoNumero ?? '—'}
                  {t.contratoPasado && <span className="ml-2 text-[10px] font-bold text-slate-500">contrato pasado</span>}
                </p>
                <p className="text-[11px] text-slate-500 m-0">
                  {t.claseNombre}
                  {t.contratistaNombre ? ` · ${t.contratistaNombre}` : ''}
                  {t.radicadoProceso ? ` · ${t.radicadoProceso}` : ''} · <NombrePersona correo={t.radicadaPor} /> ·{' '}
                  {momento(t.radicadaAt)}
                </p>
              </div>
              {t.meToca && <span className="text-[10px] font-black text-[#003DA5]">TE TOCA</span>}
              <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${COLOR_ESTADO_LIQUIDACION[t.estado] ?? ''}`}>
                {t.estadoNombre}
              </span>
            </button>
          ))}
      </div>
    </div>
  );
}
