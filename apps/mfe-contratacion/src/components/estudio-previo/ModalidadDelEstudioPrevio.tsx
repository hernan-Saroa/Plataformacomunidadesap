import React, { useState } from 'react';
import { RefreshCw, Scale } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { EstudioPrevio, TipoPersonaDirecta } from '../../types';
import { useDialogo } from '../shared/useDialogo';

interface Props {
  proceso: EstudioPrevio['proceso'];
  /** Tras corregir el tipo de persona: la lista de documentos y el riel cambian. */
  onCorregido?: () => void;
}

const ETIQUETA: Record<TipoPersonaDirecta, string> = {
  NATURAL: 'Persona Natural',
  JURIDICA: 'Persona Jurídica',
};

const OTRO: Record<TipoPersonaDirecta, TipoPersonaDirecta> = { NATURAL: 'JURIDICA', JURIDICA: 'NATURAL' };

const formatoPesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

/**
 * La modalidad de contratación dentro del estudio previo, junto al valor que
 * la determina.
 *
 * Antes la modalidad era la 3.5, y llegaba tarde: la lista de documentos de la
 * 3.1 depende de ella (migración 094). Como el objeto y el valor (migración
 * 105), ya no se cambia aquí: sale de la línea del PAA y solo cambia con una
 * versión nueva del PAA. Aprobar el estudio previo es ratificarla, y si no
 * corresponde, el abogado lo devuelve.
 */
export function ModalidadDelEstudioPrevio({ proceso, onCorregido }: Props) {
  const valorActual = typeof proceso.valorEstimado === 'number' ? proceso.valorEstimado : null;
  const dialogo = useDialogo();
  const [corrigiendo, setCorrigiendo] = useState(false);
  const tipo = proceso.tipoPersona ?? null;

  /**
   * Natural ↔ jurídica sin soltar la línea del PAA (lote QA #8, MEJ-020).
   *
   * Con documentos cargados se advierte: la lista cambia, y lo que ya se cargó
   * queda aparte como «de la modalidad anterior», sin contar para enviar.
   */
  const corregir = async () => {
    if (!tipo) return;
    const nuevo = OTRO[tipo];
    const cargados = proceso.documentosCargados ?? 0;
    const motivo = await dialogo.pedirMotivo({
      titulo: `Cambiar a ${ETIQUETA[nuevo]}`,
      descripcion:
        `El proceso sigue con la misma línea del PAA. Cambian la modalidad (Contratación Directa ` +
        `${nuevo === 'NATURAL' ? '– Persona Natural' : 'general'}), las actividades que recorre y los ` +
        'documentos que pide la lista. Guarda antes lo que estés escribiendo en el formulario.',
      etiqueta: 'Por qué se corrige',
      placeholder: 'Ej.: se eligió Persona Jurídica por error; el contratista es persona natural',
      opcional: true,
      confirmar: `Cambiar a ${ETIQUETA[nuevo]}`,
      ...(cargados > 0 && {
        alerta: {
          titulo: `Ya hay ${cargados === 1 ? 'un documento cargado' : `${cargados} documentos cargados`}`,
          texto:
            'No se borran: los que la nueva lista no pida quedan aparte como «de la modalidad anterior» y no cuentan para enviar. Revisa la lista después del cambio.',
        },
      }),
    });
    if (motivo === null) return;
    setCorrigiendo(true);
    try {
      await contratacionService.corregirTipoPersona(proceso.id, nuevo, motivo || undefined);
      toast.success(`Tipo de persona corregido: ${ETIQUETA[nuevo]}`);
      onCorregido?.();
    } catch (err: any) {
      toast.error('No se pudo corregir el tipo de persona', { description: err.message });
    } finally {
      setCorrigiendo(false);
    }
  };

  return (
    <section
      aria-label="Modalidad de contratación"
      className="rounded-lg border border-gray-200 bg-slate-50 px-3.5 py-3"
    >
      <div className="flex items-start gap-2.5">
        <Scale className="w-4 h-4 mt-0.5 flex-shrink-0 text-slate-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 m-0">
            Modalidad de contratación
          </p>
          <p className="text-[13px] font-bold text-slate-800 m-0 mt-0.5 break-words">
            {proceso.modalidadNombre ?? 'Sin modalidad'}
          </p>
          {/* La cuantía junto a la modalidad: de ella depende cuál corresponde. */}
          {valorActual !== null && (
            <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 tabular-nums">
              Valor estimado {formatoPesos.format(valorActual)} · según el PAA
            </p>
          )}
          {tipo && (
            <p className="text-xs text-slate-700 m-0 mt-1">
              Tipo de persona: <strong>{ETIQUETA[tipo]}</strong>
            </p>
          )}
          <p className="text-[11px] text-slate-500 m-0 mt-1 leading-relaxed">
            Viene del PAA y de ella depende la lista de documentos. Se ratifica al aprobar el
            estudio previo; si no corresponde, se devuelve diciendo cuál.
          </p>
          {tipo && proceso.tipoPersonaCorregible && (
            <button
              type="button"
              onClick={corregir}
              disabled={corrigiendo}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-[#003DA5] hover:text-[#003DA5] disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {corrigiendo ? 'Corrigiendo…' : `Corregir: es ${ETIQUETA[OTRO[tipo]]}`}
            </button>
          )}
        </div>
      </div>
      {dialogo.elemento}
    </section>
  );
}
