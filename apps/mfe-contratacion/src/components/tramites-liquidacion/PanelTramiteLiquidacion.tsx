import React, { useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';

import { contratacionService } from '../../services/contratacionService';
import { SituacionTramiteLiquidacion } from '../../types';
import { Aviso } from '../shared/PiezasPanel';
import { momento } from '../shared/fechas';
import { DetalleTramiteLiquidacion } from './DetalleTramiteLiquidacion';
import { RequisitosParaRadicar } from './RadicarLiquidacion';

/**
 * La liquidación o el cierre del contrato, desde el proceso (151).
 *
 * Se radica desde la bandeja de Liquidaciones (`RadicarLiquidacion`), y eso
 * abre la etapa 10. Aquí, antes de radicar, dice qué le toca al contrato
 * —liquidación, o cierre si es PSPAG—, qué falta de la etapa 9 y remite a la
 * bandeja; después muestra el trámite con lo que le toca a quien mira.
 */
export function PanelTramiteLiquidacion({
  procesoId,
  onCambio,
  onSituacion,
}: {
  procesoId: string;
  onCambio?: () => void;
  onSituacion?: (s: SituacionTramiteLiquidacion) => void;
}) {
  const [s, setS] = useState<SituacionTramiteLiquidacion | null>(null);
  const [error, setError] = useState<string | null>(null);

  const leer = () =>
    contratacionService
      .situacionTramiteLiquidacion(procesoId)
      .then((d) => {
        setS(d);
        setError(null);
        onSituacion?.(d);
      })
      .catch((err: any) => setError(err.message));

  useEffect(() => {
    leer();
  }, [procesoId]);

  if (error) return <Aviso tono="error" titulo="No se pudo leer la liquidación del contrato">{error}</Aviso>;
  if (!s) return <p className="text-[11.5px] text-slate-400 m-0">Cargando…</p>;

  if (s.tramite) {
    return (
      <DetalleTramiteLiquidacion
        id={s.tramite.id}
        inicial={s.tramite}
        onCambio={() => {
          leer();
          onCambio?.();
        }}
      />
    );
  }

  if (!s.clase) return <Aviso tono="aviso" titulo="Todavía no hay contrato">{s.motivoNoPuede}</Aviso>;

  const nombre = s.claseNombre!.toLowerCase();

  return (
    <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
      <div className="flex items-center gap-2">
        <FileCheck2 className="w-4 h-4 text-[#003DA5]" />
        <h3 className="text-[13.5px] font-extrabold text-slate-800 m-0">La {nombre} del contrato</h3>
        <RequisitosParaRadicar />
      </div>
      <Aviso tono="aviso" titulo={`Se radica desde la bandeja de Liquidaciones`}>
        Entra a Liquidaciones › «Radicar una liquidación o cierre» y elige este proceso. Al radicar se abre la etapa 10.
        {s.faltan.length > 0 && (
          <>
            {' '}Antes hay que terminar:
            <ul className="m-0 mt-1 pl-4 list-disc">
              {s.faltan.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </>
        )}
      </Aviso>

      {s.anteriores.length > 0 && (
        <div className="pt-2 border-t border-gray-100">
          <p className="text-[11px] font-bold text-slate-500 m-0">Trámites desistidos</p>
          {s.anteriores.map((t) => (
            <p key={t.id} className="text-[11.5px] text-slate-600 m-0">
              {t.radicado} · {momento(t.radicadaAt)}{t.motivoCierre ? ` · ${t.motivoCierre}` : ''}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
