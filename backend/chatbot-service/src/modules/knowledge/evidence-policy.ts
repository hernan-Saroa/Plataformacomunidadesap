import type { DocumentSource } from '../isolucion/isolucion.service';
import { normalizePolicyText, unsafeAssistantText } from '../chat/content-policy';
import { documentCode, pensionCertificate, validityQuestion } from '../chat/query-language';
import { documentTokens, evidenceTerms, termMatches } from '../isolucion/document-query';

export function relevantSources(question: string, sources: DocumentSource[], requireScopeEvidence = false): DocumentSource[] {
  const terms = evidenceTerms(question);
  const code = terms.find((word) => documentCode.test(word));
  const travel = terms.length === 2 && terms.includes('viatic') && terms.includes('comision');
  const laborCertificate = terms.includes('certific') && terms.includes('labor');
  const pension = pensionCertificate.test(normalizePolicyText(question));
  return sources.filter((source) => {
    if ([source.titulo, source.codigo, source.version, source.proceso, source.extracto].some(value => value && unsafeAssistantText(value))) return false;
    if (code) return normalizePolicyText(source.codigo || source.id) === code;
    if (!terms.length) return false;
    if (laborCertificate && pensionCertificate.test(normalizePolicyText(source.titulo))) return false;
    if (pension && !pensionCertificate.test(normalizePolicyText(source.titulo + ' ' + source.extracto))) return false;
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

// Una ventana de contexto no puede quitar el inicio de una negación ni el
// final de una condición. Si solo contiene fragmentos, no aporta evidencia.
export function boundedPassage(text: string, limit: number, start = 0): string {
  const end = start + limit;
  if (!start && text.length <= limit) return text;
  let from = start;
  let to = Math.min(end, text.length);
  const boundary = (index: number) => (text[index - 1] === '\n' && !/[a-záéíóúñ]/.test(text[index]))
    || (/[.!?]/.test(text[index - 1]) && /\s/.test(text[index]));
  if (start) while (from < to && !boundary(from)) from++;
  if (end < text.length) while (to > from && !boundary(to)) to--;
  return text.slice(from, to).trim();
}

export function joinWrappedLines(value: string): string {
  return value.replace(/([^\n.!?:;])\n+(?=[a-záéíóúñ])/g, '$1 ');
}

export function cleanEvidenceExcerpt(value: string): string {
  // Los destinos navegables los añade el servidor desde la fuente, nunca el texto.
  return value.replace(/\[([^\]\n]+)\]\([^\s)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s<>\]]+/gi, '[enlace en el documento]');
}

export function requestedDetail(normalizedQuestion: string): RegExp | undefined {
  // «Se valida la identidad» no indica por cuánto tiempo es válido el documento.
  if (validityQuestion.test(normalizedQuestion)) return /\b(?:vigencia|validez|(?:valid[oa]|vigente) (?:por|durante|hasta)|vence|vencimiento)\b/;
  return /\bobjetiv\w*\b/.test(normalizedQuestion) ? /\bobjetiv\w*\b/
    : /\balcance\b/.test(normalizedQuestion) ? /\balcance\b/
    : /plazo|cuanto (?:tiempo|tarda|demora|se demora)|cuantos dias|fecha limite/.test(normalizedQuestion) ? /\b(?:plaz\w*|dias?|horas?|meses?|fecha|termino)\b/
    : /requisit|soport|documentos necesarios/.test(normalizedQuestion) ? /\b(?:requisit\w*|soport\w*|adjunt\w*|present\w*|diligenc\w*|documentacion|necesari\w*|entreg\w*|acredit\w*)\b/
    : /\b(?:quien|quienes|responsables?|aprueb\w*|valida\w*|firma\w*)\b/.test(normalizedQuestion) ? /\b(?:responsabl\w*|encarg\w*|aprueb\w*|aprob\w*|valida\w*|firma\w*)\b/
    : /cuanto (?:cuesta|debo pagar)|tarifa|costo/.test(normalizedQuestion) ? /\b(?:valor|cost\w*|tarifa|cop|pesos)\b|\$/ : undefined;
}

// Una afirmación debe poder leerse en una sola oración de la fuente que cita.
// Las equivalencias son deliberadamente pequeñas. Si una paráfrasis se aleja
// del texto, la respuesta se reconstruye con el pasaje original.
function claimText(value: string): string {
  return normalizePolicyText(value)
    .replace(/^el documento /, '')
    .replace(/\b(?:orientar|orienta)\b/g, 'orientar')
    .replace(/\b(?:presente|presenta)\b/g, 'presenta')
    .replace(/\b(?:adjunte|adjunta)\b/g, 'adjunta')
    .replace(/\b(?:diligencie|diligencia|use|usa) el formulario\b/g, 'usar el formulario')
    .replace(/(\d)(?=dias?|horas?|meses?|anos?|pesos|cop|smmlv)/g, '$1 ')
    .replace(/[.!?;]+$/, '').replace(/[,:\s]+$/g, '').trim();
}

const qualifier = /\b(?:no|nunca|ni|sin|solo|solamente|unicamente|excepto|salvo|si|cuando|siempre|aunque|pero|obligatori\w*|opcional\w*|prohib\w*|debe\w*|requiere\w*|puede\w*|antes|despues|desde|hasta|minimo|maximo|habiles?|calendario|naturales?|a partir de|en caso de|evit\w*|fals\w*|incorrect\w*|descart\w*|imped\w*|abst\w*|exent\w*|exclu\w*)\b|[\d%$]/;

function supportsClaim(claim: string, passage: string): boolean {
  const statement = claimText(claim);
  if (!statement || !/[a-z]/.test(statement)) return false;
  return joinWrappedLines(passage).split(/\n+|(?<=[.!?])\s+/).some(sentence => {
    const original = claimText(sentence);
    if (original === statement) return true;
    if (qualifier.test(original) || qualifier.test(statement) || statement.split(' ').length < 3) return false;
    // No convertir una subordinada o un ejemplo en una orden independiente.
    const direct = original.replace(/^para [^,;:]+,\s+/, '');
    return direct === statement || direct.startsWith(statement + ' y ') || direct.startsWith(statement + ' ante ');
  });
}

export function safeGeneratedAnswer(answer: string, sources: DocumentSource[], cited: string[]): boolean {
  if (!cited.length || !answer.trim() || unsafeAssistantText(answer)
    || /https?:|www\.|@|[\p{Cf}]|\[[^\]]+\]\s*\(|<\/?[a-z][^>]*>/iu.test(answer)) return false;
  const used = new Set<string>();
  // Acepta tanto «texto [1].» como «texto. [1]». Nunca trasladar una cita
  // desde el final de un párrafo a otra oración sin respaldo.
  const sentences = answer.replace(/([.!?;])\s+((?:\[\d+\][ \t]*)+)/g, '$2$1 ')
    .split(/(?<=[.!?;])\s+|\n+/).map(line => line.trim()).filter(Boolean);
  for (const sentence of sentences) {
    const match = /^([^\[\]]+?)\s*((?:\[\d+\]\s*)+)[.!?;]?$/.exec(sentence);
    if (!match) return false;
    for (const reference of match[2].matchAll(/\[(\d+)\]/g)) {
      const source = sources[Number(reference[1]) - 1];
      if (!source || !cited.includes(source.id) || unsafeAssistantText(source.extracto)
        || !supportsClaim(match[1], source.extracto)) return false;
      used.add(source.id);
    }
  }
  return cited.every(id => used.has(id));
}
