import React from 'react';
import { Lock } from 'lucide-react';

import { campo } from '../shared/PiezasPanel';
import {
  MINIMO_JUSTIFICACION_RUBRO,
  TIPOS_RUBRO,
  TipoRubro,
  tipoPorPrefijo,
} from './tipoRubro';

interface Props {
  /** Para los `id` de los campos: el mismo formulario puede salir en la 3.1 y la 4.2. */
  id: string;
  rubro: string;
  elegido: TipoRubro | '';
  justificacion: string;
  onElegir: (tipo: TipoRubro | '') => void;
  onJustificar: (texto: string) => void;
  disabled?: boolean;
}

/**
 * El tipo del rubro junto al código (AJU-004).
 *
 * Con C o A se muestra de solo lectura: lo dice el código y no se puede
 * contradecir. Con otro prefijo no se asigna ninguno por omisión; se avisa y
 * se pide elegirlo y justificarlo.
 */
export function CampoTipoRubro({
  id,
  rubro,
  elegido,
  justificacion,
  onElegir,
  onJustificar,
  disabled,
}: Props) {
  const codigo = rubro.trim();
  if (!codigo) return null;

  const deducido = tipoPorPrefijo(codigo);
  const prefijo = codigo.charAt(0).toUpperCase();

  if (deducido) {
    return (
      <div className="md:col-span-2">
        <p className="block text-xs font-bold text-gray-600 m-0 mb-1">Tipo de rubro</p>
        <p
          className="m-0 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
          aria-label={`Tipo de rubro: ${TIPOS_RUBRO[deducido]}`}
        >
          <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span className="font-bold">{TIPOS_RUBRO[deducido]}</span>
          <span className="text-slate-500">· por el prefijo «{prefijo}» del código</span>
        </p>
      </div>
    );
  }

  const corta = justificacion.trim().length > 0 && justificacion.trim().length < MINIMO_JUSTIFICACION_RUBRO;

  return (
    <div className="md:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 space-y-2">
      <p className="text-xs text-amber-900 m-0">
        El rubro empieza por «{prefijo}», que no es <b>C</b> (proyecto de inversión) ni <b>A</b> (rubro
        de funcionamiento). Revisa el código; si es correcto, elige el tipo y explica por qué.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${id}-tipo-rubro`} className="block text-xs font-bold text-gray-600 mb-1">
            Tipo de rubro <span className="text-red-600">*</span>
          </label>
          <select
            id={`${id}-tipo-rubro`}
            value={elegido}
            disabled={disabled}
            onChange={(e) => onElegir(e.target.value as TipoRubro | '')}
            className={campo}
          >
            <option value="">Elige el tipo…</option>
            {(Object.keys(TIPOS_RUBRO) as TipoRubro[]).map((t) => (
              <option key={t} value={t}>
                {TIPOS_RUBRO[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            htmlFor={`${id}-justificacion-rubro`}
            className="block text-xs font-bold text-gray-600 mb-1"
          >
            Por qué ese tipo <span className="text-red-600">*</span>
          </label>
          <textarea
            id={`${id}-justificacion-rubro`}
            rows={2}
            value={justificacion}
            disabled={disabled}
            onChange={(e) => onJustificar(e.target.value)}
            className={campo}
          />
          {corta && (
            <p className="text-xs text-amber-700 m-0 mt-1">
              Escribe al menos {MINIMO_JUSTIFICACION_RUBRO} caracteres.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
