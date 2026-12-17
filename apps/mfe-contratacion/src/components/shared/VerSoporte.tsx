import React, { useState } from 'react';
import { Download, Paperclip } from 'lucide-react';

import { SoporteDeDevolucion } from '../../types';
import { DocumentoVisible, VisorDocumento, documentoSePuedeVer, verODescargar } from './VisorDocumento';

/**
 * Los enlaces a los archivos con las correcciones de una devolución.
 *
 * Abren el visor en vez de descargar: quien corrige quiere leer lo marcado al
 * lado de lo que está corrigiendo, no buscarlo en la carpeta de descargas.
 * Una devolución puede traer varios (migración 093): va uno por línea. Los
 * que el visor no pinta —un Excel— se descargan directo (BUG-009 de QA, 03/12).
 */
export function VerSoportes({ soportes }: { soportes?: SoporteDeDevolucion[] | null }) {
  const [abierto, setAbierto] = useState<DocumentoVisible | null>(null);
  const visibles = (soportes ?? []).filter((s) => !!s.descargaUrl);
  if (!visibles.length) return null;

  return (
    <>
      <div className="flex flex-col items-start">
        {visibles.map((soporte, i) => {
          const documento: DocumentoVisible = {
            nombre: soporte.nombre,
            descargaUrl: soporte.descargaUrl!,
            mimeType: soporte.mimeType,
          };
          const seVe = documentoSePuedeVer(documento);
          return (
            <button
              key={`${soporte.descargaUrl}-${i}`}
              type="button"
              onClick={() => verODescargar(documento, setAbierto)}
              className="inline-flex items-center gap-1 mt-1 text-[11.5px] font-bold text-[#003DA5] hover:underline text-left"
            >
              {seVe ? (
                <Paperclip className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              )}
              {seVe ? 'Ver' : 'Descargar'} las correcciones · {soporte.nombre}
            </button>
          );
        })}
      </div>
      <VisorDocumento documento={abierto} onClose={() => setAbierto(null)} />
    </>
  );
}
