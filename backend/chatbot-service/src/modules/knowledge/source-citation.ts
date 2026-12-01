import type { DocumentSource } from '../isolucion/isolucion.service';
import { cleanEvidenceExcerpt } from './evidence-policy';

function label(value: string): string {
  return cleanEvidenceExcerpt(value).replace(/[\[\]*\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function sourceTitle(source: DocumentSource): string {
  return label(source.titulo) || 'Documento de Isolución';
}

export function sourceCitation(source: DocumentSource, reference: number): string {
  const code = source.codigo && label(source.codigo);
  const version = source.version && label(source.version);
  const details = [code && `Código ${code}`, version && `Versión ${version}`].filter(Boolean).join(' · ');
  const link = source.verifiedUrl?.replace(/[()]/g, (character) => character === '(' ? '%28' : '%29');
  return `[${reference}] **${sourceTitle(source)}**${details ? `\n${details}` : ''}\n${link
    ? `[Abrir documento en Isolución](${link})`
    : `No pude verificar el enlace. Busca el documento en Isolución por su ${code ? 'código' : 'título'}.`}`;
}

export function citedSource(source: DocumentSource): DocumentSource {
  const { url: _candidate, verifiedUrl, ...data } = source;
  return verifiedUrl ? { ...data, url: verifiedUrl } : data;
}
