import React, { useState } from 'react';
import { ArrowUpDown } from 'lucide-react';

/**
 * Los historiales se leen de lo más reciente a lo más antiguo (MEJ-009 de QA):
 * quien abre uno busca el estado actual o la última observación, y antes tenía
 * que bajar hasta el final para encontrarla. El botón deja verlo al revés.
 *
 * Recibe la lista en el orden en que llega del servidor, de la más antigua a
 * la más reciente.
 */
export function useOrdenDelHistorial<T>(antiguosPrimero: T[]) {
  const [recientesPrimero, setRecientesPrimero] = useState(true);
  const lista = recientesPrimero ? [...antiguosPrimero].reverse() : antiguosPrimero;
  const boton = (
    <BotonOrden recientesPrimero={recientesPrimero} onCambiar={() => setRecientesPrimero((r) => !r)} />
  );
  return { lista, boton, recientesPrimero };
}

export function BotonOrden({
  recientesPrimero,
  onCambiar,
}: {
  recientesPrimero: boolean;
  onCambiar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCambiar}
      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#003DA5]"
    >
      <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
      {recientesPrimero ? 'Más recientes primero' : 'Más antiguos primero'}
    </button>
  );
}
