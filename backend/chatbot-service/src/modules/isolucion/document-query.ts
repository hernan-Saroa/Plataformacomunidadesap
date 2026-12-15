import { conversationText, documentCode, interpretQuery, normalizePolicyText, oneEditAway, pensionCertificate, searchTermVariants } from '../chat/query-language';

const stopWords = new Set(('para como donde cual cuales sobre quiero quisiera necesito puedes favor documento documentos informacion consultar busco buscar saber esta este esto una unos unas los las del que por con sin desde hasta tiene son uso usar ayuda ayudas ayudes ayudar ayudame hola gracias ' +
  'esap isolucion solicito solicitar solicitud legalizo puedo podemos podrias podrian debo hacer hago pasos requisitos obtener obtengo conseguir funciona funcionan modulo modulos plataforma persona personas servicio servicios realizar tramite tramites sacar saco consigo explicame cuentame orientame indicame dime encontrar encuentro revisar dice ' +
  'estoy tratando entender conocer posible seria manera forma alguien agradezco ayuden gustaria porfa consulta consulto ofrece participo sus hablame pregunta preguntas muestrame muestra acerca busqueda quien quienes reviso sirve trata hace').split(' '));
const generic = new Set(('objetivo objetivos alcance requisitos soportes pasos plazos plazo tiempo dias fecha version codigo ' +
  'procedimiento procedimientos proceso procesos manual manuales reglamento reglamentos politica politicas guia guias formato formatos documental documentales certificado certificacion ' +
  'actual vigente realiza realizar actividades explica explicar dime indica detalle detalles otra otro anterior segun isolucion esap fase fases etapa etapas ' +
  'responsable responsables aprueba aprueban valida validan firma firman').split(' '));

export function searchTerms(question: string): string[] {
  const normalized = conversationText(question);
  const code = normalized.match(documentCode)?.[0];
  if (code) return [code];
  if (/\bcetil\b/.test(normalized)) return ['cetil'];
  const phase = namedPhase(normalized);
  const withPhase = (concepts: string[]) => phase ? [...new Set([...concepts, phase])] : concepts;
  if (/\b(?:certific\w*|constancias?)\b/.test(normalized) && /\blaboral(?:es)?\b/.test(normalized)
    && !pensionCertificate.test(normalized)) return withPhase(['certific', 'labor']);
  if (/\bretencion documental\b/.test(normalized)) return withPhase(['retencion documental']);
  if (/\bprogramacion academica\b/.test(normalized)) return withPhase(['programacion academica']);
  if (/\b(?:pta|plan de trabajo academico)\b/.test(normalized)) return withPhase(['pta']);
  const terms = [...new Set(normalized.match(/[\p{L}\p{N}]{3,40}/gu) || [])]
    .filter((word) => !stopWords.has(word));
  if (terms.some((word) => /^viatic|^comision/.test(word))) return withPhase(['viatic', 'comision']);
  return terms.slice(0, 6);
}

export function namedPhase(normalizedQuestion: string): string | undefined {
  const phase = normalizedQuestion.match(phaseReference)?.[1];
  return phase && !generic.has(phase) && !stopWords.has(phase) ? phase : undefined;
}

const phaseReference = /\b(?:fase|etapa)\s+(?:(?:de|del|la|el)\s+){0,3}([a-z]{4,40})\b/;

export function withoutNamedPhase(question: string): string {
  const normalized = interpretQuery(question);
  return normalized.replace(new RegExp(`(?:\\bla\\s+)?${phaseReference.source}`, 'g'), '').replace(/\s+/g, ' ').trim();
}

export function evidenceTerms(question: string): string[] {
  return searchTerms(question).filter((term) => !generic.has(term));
}

// El SQL usa fragmentos solo para recuperar candidatos. La coincidencia real se valida en memoria.
export function catalogProbes(terms: string[]): string[][] {
  return terms.filter((term) => /^[a-z]{7,40}$/.test(term) && searchTermVariants(term).length === 1)
    .slice(0, 3).map((term) => {
      const width = term.length < 9 ? 3 : 4;
      return [...new Set([term.slice(0, width), term.slice(-width), term.slice(2, 6)])];
    });
}

export function documentTokens(value: string): string[] {
  return normalizePolicyText(value).match(/[a-z0-9]+/g) ?? [];
}

function singular(word: string): string {
  return word.length > 5 ? word.replace(/(?:es|s)$/, '') : word;
}

function wordFamily(word: string): string | undefined {
  return word.match(/^([a-z]{5,}?)(?:amiento|imiento|acion|icion|ando|iendo|ado|ada|ido|ida|ar|er|ir)$/)?.[1];
}

export function termMatches(term: string, tokens: string[], phrase: string, fuzzy = false): boolean {
  return searchTermVariants(term).some((variant) => {
    if (variant.includes(' ')) return phrase.includes(` ${variant} `);
    const stem = singular(variant);
    const family = fuzzy && wordFamily(stem);
    return tokens.some((word) => (stem.length >= 5 ? word.startsWith(stem) : word === stem)
      || (fuzzy && stem.length >= 7 && oneEditAway(stem, singular(word)))
      || Boolean(family && family === wordFamily(singular(word))));
  });
}

export function textMatchesTerm(text: string, term: string): boolean {
  const tokens = documentTokens(text);
  return termMatches(term, tokens, ` ${tokens.join(' ')} `, true);
}
