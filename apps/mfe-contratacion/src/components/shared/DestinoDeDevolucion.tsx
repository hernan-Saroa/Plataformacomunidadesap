import React from 'react';

import { RondaDeAprobacion } from '../../types';

/** A dónde se devuelve: `null` es quien envió; un número, el escalón de la cadena (149). */
export type Destino = number | null;

/**
 * El destino que se deja elegido al abrir la devolución: el primero de la
 * lista. El servidor la ordena del escalón más cercano al más lejano y deja el
 * área al final (MEJ-005 de QA, 03/12).
 */
export function destinoInicial(ronda: RondaDeAprobacion | null | undefined): Destino {
  return ronda?.destinos?.[0]?.escalon ?? null;
}

/**
 * A quién se le devuelve la actividad (migración 149).
 *
 * Cada escalón de la cadena dice en Configuración a quién puede devolver: a
 * quien envió y a los escalones anteriores que se le marquen. Con un solo
 * destino no hay nada que elegir y se dice cuál es; con varios, se elige.
 *
 * Devolver a quien envió cierra la revisión y, al reenviarla, empieza otra vez;
 * devolver a un escalón no: la revisión sigue y ese escalón la corrige o la
 * decide de nuevo. Se dice al elegir, porque las dos se llaman «devolver».
 */
export function DestinoDeDevolucion({
  ronda,
  valor,
  onCambio,
}: {
  ronda: RondaDeAprobacion | null | undefined;
  valor: Destino;
  onCambio: (d: Destino) => void;
}) {
  return <ElegirDestino destinos={ronda?.destinos ?? []} valor={valor} onCambio={onCambio} />;
}

/**
 * La misma elección con los destinos dados: la usan también los trámites de
 * modificación y de liquidación, que arman su lista desde la cadena del
 * trámite. Van del escalón más cercano al más lejano y quien envió al final.
 */
export function ElegirDestino({
  destinos,
  valor,
  onCambio,
}: {
  destinos: { escalon: number | null; nombre: string }[];
  valor: Destino;
  onCambio: (d: Destino) => void;
}) {
  if (destinos.length === 0) return null;

  const ayuda =
    valor === null
      ? 'Vuelve a quien la envió; al reenviarla, la revisión empieza otra vez desde el primer escalón.'
      : 'Sigue en revisión: ese escalón lo corrige o lo decide otra vez, y si hace falta lo devuelve a quien lo envió.';

  if (destinos.length === 1) {
    return (
      <p className="text-[11.5px] text-slate-600 m-0">
        Se devuelve a <strong className="text-slate-900">{destinos[0].nombre}</strong>. {ayuda}
      </p>
    );
  }

  return (
    <fieldset className="m-0 p-0 border-0 space-y-1">
      <legend className="text-[11.5px] font-bold text-slate-700 p-0 mb-1">Devolver a</legend>
      {destinos.map((d) => (
        <label key={d.escalon ?? 'area'} className="flex items-start gap-2 text-[12px] text-slate-700">
          <input
            type="radio"
            name="destino-devolucion"
            checked={valor === d.escalon}
            onChange={() => onCambio(d.escalon)}
            className="mt-0.5"
          />
          {d.nombre}
        </label>
      ))}
      <p className="text-[11px] text-slate-500 m-0">{ayuda}</p>
    </fieldset>
  );
}
