import React, { useState } from 'react';
import { FolderDown } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';

/**
 * «Descargar todo (.ZIP)» (168, MEJ-014 del lote QA #6).
 *
 * Baja de una vez la versión vigente de los documentos, en una carpeta por
 * categoría («1. ANTECEDENTES», «2. CONFIDENCIALES»…), como se configuran en
 * Configuración › Documentos que pide cada actividad. Sin `numeral`, todo el
 * expediente; con él, solo lo de esa actividad.
 */
export function DescargarTodoZip({
  procesoId,
  numeral,
  className,
}: {
  procesoId: string;
  numeral?: string;
  className?: string;
}) {
  const [armando, setArmando] = useState(false);

  const descargar = async () => {
    setArmando(true);
    try {
      const { blob, nombre } = await contratacionService.descargarExpedienteZip(procesoId, numeral);
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombre;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err: any) {
      toast.error('No se pudo descargar el .ZIP', { description: err.message });
    } finally {
      setArmando(false);
    }
  };

  return (
    <button
      type="button"
      onClick={descargar}
      disabled={armando}
      title={
        numeral
          ? 'Descarga los documentos vigentes de esta actividad en un .ZIP, organizados por categoría'
          : 'Descarga todos los documentos vigentes del expediente en un .ZIP, organizados por categoría'
      }
      className={
        className ??
        'inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-md border border-gray-300 bg-white text-slate-700 hover:border-[#003DA5] hover:text-[#003DA5] disabled:opacity-50 disabled:cursor-not-allowed'
      }
    >
      <FolderDown className="w-3.5 h-3.5" aria-hidden="true" />
      {armando ? 'Armando el .ZIP…' : 'Descargar todo (.ZIP)'}
    </button>
  );
}
