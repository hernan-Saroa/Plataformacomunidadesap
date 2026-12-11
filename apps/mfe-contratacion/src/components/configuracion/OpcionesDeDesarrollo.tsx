import React, { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { toast } from 'sonner';
import { SkeletonTable } from '@esap-mfe/shared-ui/skeleton';

import { contratacionService } from '../../services/contratacionService';
import { ParametroAlerta } from '../../types';

/** La fila de `parametros_alerta` que guarda la opción (164): 1 exige, 0 no. */
export const CLAVE_EXIGIR_FIN_PLAZO = 'exigir_fin_plazo_para_liquidar';

/**
 * Opciones para recorrer el flujo en QA sin esperar plazos reales (164).
 *
 * Por ahora una: si la liquidación o el cierre (etapa 10) exigen que el plazo
 * de ejecución del contrato haya terminado. Encendida es lo de producción. La
 * pestaña solo la ve quien tiene la llave de pruebas, y el backend lo vuelve a
 * comprobar al guardar.
 */
export function OpcionesDeDesarrollo() {
  const [opcion, setOpcion] = useState<ParametroAlerta | null | undefined>(undefined);
  const [guardando, setGuardando] = useState(false);

  const leer = (lista: ParametroAlerta[]) =>
    setOpcion(lista.find((p) => p.clave === CLAVE_EXIGIR_FIN_PLAZO) ?? null);

  useEffect(() => {
    contratacionService
      .parametrosAlerta()
      .then(leer)
      .catch((err: any) => {
        toast.error('No se pudieron cargar las opciones de desarrollo', { description: err.message });
        setOpcion(null);
      });
  }, []);

  const exige = opcion ? opcion.valor !== 0 : true;

  const cambiar = async () => {
    if (!opcion) return;
    setGuardando(true);
    try {
      const lista = await contratacionService.guardarParametrosAlerta({ [opcion.clave]: exige ? 0 : 1 });
      leer(lista);
      toast.success(
        exige
          ? 'La liquidación ya se puede radicar con el contrato en curso'
          : 'La liquidación vuelve a exigir que el plazo haya terminado',
      );
    } catch (err: any) {
      toast.error('No se pudo cambiar la opción', { description: err.message });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[10.5px] font-black uppercase tracking-wide text-slate-500 m-0">
          Opciones de desarrollo
        </p>
        <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">
          Sirven para probar el flujo sin esperar los plazos reales. Rigen para todos los procesos
          de este ambiente: déjelas como están en producción cuando termine la prueba.
        </p>
      </div>

      {opcion === undefined ? (
        <SkeletonTable rows={1} />
      ) : opcion === null ? (
        <p className="text-[12px] text-slate-600 bg-white border border-gray-200 rounded-xl px-4 py-3 m-0">
          La opción no está disponible y se exige que el contrato haya terminado. Falta aplicar la
          migración 164.
        </p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-start gap-3">
          <FlaskConical className="w-4 h-4 text-slate-500 mt-0.5 flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-bold text-slate-800 m-0">
              Exigir que el contrato haya terminado para liquidarlo
              {!exige && (
                <span className="ml-2 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                  Distinto de producción
                </span>
              )}
            </p>
            <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">
              {exige
                ? 'La liquidación o el cierre se radican cuando vence el plazo de ejecución o el contrato se termina anticipadamente.'
                : 'La liquidación o el cierre se pueden radicar con el contrato aún en ejecución. Lo demás —la etapa 9 cerrada, el contrato no suspendido— se sigue exigiendo.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={exige}
            aria-label="Exigir que el contrato haya terminado para liquidarlo"
            disabled={guardando}
            onClick={cambiar}
            style={{ width: 36, height: 20 }}
            className={`relative inline-flex flex-shrink-0 items-center rounded-full transition-colors
              focus:outline-none focus-visible:ring-2 focus-visible:ring-[#003DA5] disabled:opacity-50 ${
                exige ? 'bg-[#003DA5]' : 'bg-slate-300'
              }`}
          >
            {/* Medidas en línea: Tailwind solo genera las clases que usa el shell. */}
            <span
              className="inline-block rounded-full bg-white shadow transition-transform"
              style={{ width: 16, height: 16, transform: `translateX(${exige ? 18 : 2}px)` }}
            />
          </button>
        </div>
      )}
    </div>
  );
}
