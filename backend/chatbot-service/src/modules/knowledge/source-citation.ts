import type { DocumentSource } from '../isolucion/isolucion.service';
import { cleanEvidenceExcerpt } from './evidence-policy';

function label(value: string): string {
  return cleanEvidenceExcerpt(value).replace(/[\[\]*\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function sourceTitle(source: DocumentSource): string {
  return label(source.titulo) || 'Documento de Isolución';
}

// Acceso institucional para buscar por código cuando no hay enlace directo comprobado.
export const isolucionPortal = '[Isolución](https://isolucion.esap.edu.co/IsolucionEsap/PaginaLogin.aspx)';

export function sourceCitation(source: DocumentSource, reference: number): string {
  const code = source.codigo && label(source.codigo);
  const version = source.version && label(source.version);
  const details = [code && `Código ${code}`, version && `Versión ${version}`].filter(Boolean).join(' · ');
  const link = (source.verifiedUrl ?? source.sessionUrl)?.replace(/[()]/g, (character) => character === '(' ? '%28' : '%29');
  const access = !link ? `No pude verificar el enlace directo. Entra a ${isolucionPortal} y busca por ${code ? 'código' : 'título'}.`
    : source.verifiedUrl ? `[Abrir documento en Isolución](${link})`
    : `Inicia sesión en ${isolucionPortal} con tu cuenta y luego abre el [documento en Isolución](${link}).`;
  return `[${reference}] **${sourceTitle(source)}**${details ? `\n${details}` : ''}\n${access}`;
}

export function citedSource(source: DocumentSource): DocumentSource {
  const { url: _candidate, verifiedUrl, sessionUrl, ...data } = source;
  return verifiedUrl || sessionUrl ? { ...data, url: verifiedUrl ?? sessionUrl } : data;
}
