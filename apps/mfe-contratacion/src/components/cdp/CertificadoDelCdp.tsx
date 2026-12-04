import React from 'react';
import { Download, FileText } from 'lucide-react';

import { contratacionService } from '../../services/contratacionService';
import { Cdp } from '../../types';

/**
 * El certificado de un CDP, para consultarlo o descargarlo desde la lista
 * (AJU-005): cada CDP tiene el suyo.
 */
export function CertificadoDelCdp({ cdp }: { cdp: Cdp }) {
  if (!cdp.soporte?.descargaUrl) return null;
  return (
    <a
      href={contratacionService.urlDescarga(cdp.soporte.descargaUrl)}
      target="_blank"
      rel="noreferrer"
      title={`Ver o descargar el certificado del CDP ${cdp.numero ?? ''}`}
      className="inline-flex items-center gap-1 text-xs font-bold text-[#003DA5] hover:underline break-all"
    >
      <FileText className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
      Certificado: {cdp.soporte.nombre}
      <Download className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
    </a>
  );
}
