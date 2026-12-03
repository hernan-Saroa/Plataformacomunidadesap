import type { DocumentSource } from '../isolucion/isolucion.service';
import { normalizePolicyText, unsafeAssistantText } from '../chat/content-policy';
import { documentCode } from '../chat/query-language';
import { documentTokens, evidenceTerms, termMatches } from '../isolucion/document-query';

export function relevantSources(question: string, sources: DocumentSource[], requireScopeEvidence = false): DocumentSource[] {
  const terms = evidenceTerms(question);
  const code = terms.find((word) => documentCode.test(word));
  const travel = terms.length === 2 && terms.includes('viatic') && terms.includes('comision');
  const laborCertificate = terms.includes('certific') && terms.includes('labor');
  return sources.filter((source) => {
    if (unsafeAssistantText(source.titulo + '\n' + source.extracto)) return false;
    if (code) return normalizePolicyText(source.codigo || source.id) === code;
    if (!terms.length) return false;
    if (laborCertificate && /\b(?:cetil|pensional\w*|pensiones?|tiempo laborado)\b/.test(normalizePolicyText(source.titulo))) return false;
    const tokens = documentTokens([source.titulo, source.proceso, source.codigo].filter(Boolean).join(' '));
    const words = ` ${tokens.join(' ')} `;
    const matches = terms.filter((term) => termMatches(term, tokens, words)).length;
    if (!requireScopeEvidence && (travel ? matches > 0 : matches >= Math.ceil(terms.length * 2 / 3))) return true;
    if ((terms.length > 1 || terms[0].length >= 7) && terms.every((term) => termMatches(term, tokens, words, true))) return true;
    if (terms.length < 2) return false;
    return source.extracto.split(/[\n.!?]+/).some((passage) => {
      const tokens = documentTokens(passage);
      const words = ` ${tokens.join(' ')} `;
      return terms.every((term) => termMatches(term, tokens, words));
    });
  });
}

export function cleanEvidenceExcerpt(value: string): string {
  // Los destinos navegables los añade el servidor desde la fuente, nunca el texto.
  return value.replace(/\[([^\]\n]+)\]\([^\s)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s<>\]]+/gi, '[enlace en el documento]');
}

export function safeGeneratedAnswer(answer: string, sources: DocumentSource[], cited: string[]): boolean {
  if (unsafeAssistantText(answer) || /\[[^\]]+\]\(\s*[^)]+\)|<\/?[a-z][^>]*>/i.test(answer)) return false;
  const quantities = (text: string) => Array.from(normalizePolicyText(text)
    .matchAll(/(?<![\p{L}\p{N}.,+\-])[-+]?\d+(?:[.,]\d+)?\s*(?:dias?|horas?|meses?|anos?|pesos|cop|smmlv)\b/gu),
    (match) => match[0].replace(/\s+/g, ''));
  const evidence = new Set(quantities(sources.filter((source) => cited.includes(source.id)).map((source) => source.extracto).join(' ')));
  if (quantities(answer).some((amount) => !evidence.has(amount))) return false;
  const references = [...answer.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]));
  return references.length > 0 && references.every((index) => index >= 1 && index <= sources.length
    && cited.includes(sources[index - 1].id))
    && cited.every((id) => references.some((index) => sources[index - 1]?.id === id));
}
