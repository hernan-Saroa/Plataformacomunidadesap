import React from 'react';

import { ElegirSoportes } from '../shared/ElegirSoportes';
import { campo } from '../shared/PiezasPanel';

/** Los adicionales que acompañan la radicación, con su descripción. */
export interface Adicionales {
  archivos: File[];
  descripcion: string;
}

export const SIN_ADICIONALES: Adicionales = { archivos: [], descripcion: '' };

/**
 * «Añadir documentos adicionales» al radicar una modificación, una
 * liquidación o un cierre (MEJ-006; BUG-018 de QA, lote 7): lo que ninguna
 * fila pide —una cotización, un concepto financiero—. No cuentan para
 * radicar. La descripción, opcional, es su nombre en el trámite; sin ella
 * quedan con el nombre del archivo.
 */
export function AdicionalesAlRadicar({
  id,
  valor,
  onCambio,
}: {
  id: string;
  valor: Adicionales;
  onCambio: (valor: Adicionales) => void;
}) {
  return (
    <div className="pt-1 space-y-1.5">
      <p className="text-xs font-bold text-gray-600 m-0">Documentos adicionales</p>
      {valor.archivos.length > 0 && (
        <div>
          <label htmlFor={`${id}-descripcion`} className="block text-xs text-gray-600 mb-1">
            Qué son (opcional)
          </label>
          <input
            id={`${id}-descripcion`}
            className={campo}
            maxLength={200}
            placeholder="Ej.: Concepto financiero de la adición"
            value={valor.descripcion}
            onChange={(e) => onCambio({ ...valor, descripcion: e.target.value })}
          />
        </div>
      )}
      <ElegirSoportes
        archivos={valor.archivos}
        onCambio={(archivos) => onCambio({ ...valor, archivos })}
        etiqueta="Añadir documentos adicionales (opcional)"
        nombreAccesible="Documentos adicionales"
      />
    </div>
  );
}
