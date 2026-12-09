import type { DocumentSource } from '../isolucion/isolucion.service';
import { cleanEvidenceExcerpt } from '../knowledge/evidence-policy';
import { normalizePolicyText } from './content-policy';
import { documentTokens, evidenceTerms, termMatches } from '../isolucion/document-query';

export const TRACE_CONSENT_VERSION = 'rf005-auditoria-1';
export const reviewStates = ['pendiente', 'respaldada', 'inconsistente', 'no_verificable'] as const;
export type ReviewState = typeof reviewStates[number];

export type ResponseEvidence = {
  texto: string;
  pasajes: { numero: number; documento: DocumentSource; extracto: string }[];
};
type TraceSource = { numero: number; id: string; titulo: string; codigo?: string; version?: string; url?: string; extracto?: string };
type Checks = {
  estado: 'sin_alertas' | 'alerta' | 'sin_evidencia' | 'orientacion';
  alertas: ('modelo_descartado' | 'cita_sin_pasaje' | 'dato_sin_respaldo' | 'afirmacion_sin_cita' | 'pasaje_poco_relacionado')[];
};

const withheldPolicy = new Set(['datos_reservados', 'contenido_no_permitido', 'instrucciones_no_permitidas']);
const sensitiveDisclosure = /\b(?:mi diagnostico|me diagnosticaron|mi historia clinica|mis datos biometricos|mi afiliacion sindical|mi orientacion sexual|mi religion)\b/;
const officialHosts = new Set(['esap.edu.co', 'www.esap.edu.co']);
const redacted = '[dato omitido]';

export function maskAuditText(value: string): string {
  return value
    .replace(/https?:\/\/[^\s)\]]+/gi, '[enlace omitido]')
    .replace(/[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, redacted)
    .replace(/\b(?:contrase[ñn]a|password|token|clave|credential|api[_-]?key)\s*(?::|=|\bes\b)\s*[^\s,;]+/giu, redacted)
    .replace(/\b(?:cedula|cédula|documento de identidad|identificaci[oó]n|pasaporte|nit|c\.?c\.?)\s*(?:n[úu]mero|nro|no\.?)?\s*[:#-]?\s*[a-z]*\d[\d. -]{3,}/giu, redacted)
    .replace(/(?:\+?\d[\s.-]*){7,}\d/gu, redacted)
    .replace(/(?:me llamo|mi nombre es|mi direcci[oó]n es|vivo en)\s+[^.!?;\n]+/giu, redacted);
}

function destination(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (/^\/(?!\/)[-a-zA-Z0-9/_]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return undefined;
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

const numericClaims = (value: string) => [...normalizePolicyText(value).matchAll(
  /(?<![\p{L}\p{N}.,+\-])[-+]?\d+(?:[.,]\d+)?\s*(?:dias?|horas?|meses?|anos?|pesos|cop|smmlv|%|por ciento)(?![\p{L}])/gu,
)].map(match => match[0].replace(/\s+/g, ''));

export function auditResponse(question: string, answer: string, metadata: Record<string, unknown>,
  evidence: ResponseEvidence | undefined, consent: boolean) {
  const engine = typeof metadata.motor === 'string' ? metadata.motor : 'orientacion';
  const disclose = consent && !withheldPolicy.has(String(metadata.motivo ?? ''))
    && !sensitiveDisclosure.test(normalizePolicyText(question));
  const alerts = new Set<Checks['alertas'][number]>();
  if (metadata.salida_descartada === true) alerts.add('modelo_descartado');

  const sources: TraceSource[] = [];
  const saved = (Array.isArray(metadata.fuentes) ? metadata.fuentes : []) as DocumentSource[];
  if (evidence) {
    const passages = new Map(evidence.pasajes.map(passage => [passage.numero, passage.extracto]));
    const lines = evidence.texto.replace(/([.!?;])\s+((?:\[\d+\]\s*)+)/g, '$2$1 ')
      .split(/(?<=[.!?;])\s+|\n+/).filter(line => /[\p{L}\p{N}]/u.test(line.replace(/\[\d+\]/g, '')));
    if (engine === 'ollama-isolucion') for (const line of lines) {
      const references = [...line.matchAll(/\[(\d+)\]/g)].map(match => Number(match[1]));
      if (!references.length) alerts.add('afirmacion_sin_cita');
      const cited = references.map(reference => passages.get(reference));
      if (cited.some(extract => !extract?.trim())) alerts.add('cita_sin_pasaje');
      const quantities = new Set(cited.flatMap(extract => extract ? numericClaims(extract) : []));
      if (numericClaims(line).some(amount => !quantities.has(amount))) alerts.add('dato_sin_respaldo');
      if (cited.length && cited.every(extract => extract?.trim())) {
        const terms = evidenceTerms(line).filter(term => /[a-z]/i.test(term));
        const tokens = documentTokens(cited.join('\n'));
        const phrase = ' ' + tokens.join(' ') + ' ';
        if (terms.length >= 4 && terms.filter(term => termMatches(term, tokens, phrase, true)).length <= 1) {
          alerts.add('pasaje_poco_relacionado');
        }
      }
    }
  } else if (engine === 'ollama-isolucion') {
    alerts.add('cita_sin_pasaje');
  }

  for (const { numero, documento, extracto } of (evidence?.pasajes
    ?? saved.map((documento, index) => ({ numero: index + 1, documento, extracto: '' }))).slice(0, 12)) {
    if (!documento || typeof documento.titulo !== 'string') continue;
    const matching = saved.find(source => source?.id === documento.id);
    sources.push({
      numero,
      id: String(documento.id ?? '').slice(0, 120),
      titulo: maskAuditText(documento.titulo).slice(0, 220),
      codigo: typeof documento.codigo === 'string' ? documento.codigo.slice(0, 100) : undefined,
      version: typeof documento.version === 'string' ? documento.version.slice(0, 60) : undefined,
      url: destination(documento.verifiedUrl ?? matching?.url),
      extracto: disclose && extracto ? maskAuditText(cleanEvidenceExcerpt(extracto)).slice(0, 1500) : undefined,
    });
  }
  if (engine === 'plataforma-verificada') {
    for (const [, label, link] of answer.matchAll(/\[([^\]\n]{1,120})\]\(([^)\s]+)\)/g)) {
      const url = destination(link);
      if (!url || (!url.startsWith('/') && !officialHosts.has(new URL(url).hostname)) || sources.some(source => source.url === url)) continue;
      sources.push({ numero: sources.length + 1, id: url, titulo: maskAuditText(label), url });
    }
  }
  const checks: Checks = { estado: alerts.size ? 'alerta' : evidence?.pasajes.some(passage => passage.extracto.trim())
    ? 'sin_alertas' : ['plataforma-verificada', 'orientacion', 'politica-institucional'].includes(engine) ? 'orientacion' : 'sin_evidencia',
    alertas: [...alerts] };
  return {
    engine: engine.slice(0, 60),
    outcome: typeof metadata.estado_fuente === 'string' ? metadata.estado_fuente.slice(0, 40) : checks.estado,
    question: disclose ? maskAuditText(question).slice(0, 2000) : null,
    answer: disclose ? maskAuditText(cleanEvidenceExcerpt(answer)).slice(0, 7500) : null,
    consent: disclose ? TRACE_CONSENT_VERSION : null,
    sources,
    checks,
  };
}
