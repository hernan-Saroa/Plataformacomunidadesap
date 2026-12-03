const WINDOWS_1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const continuation = `[\\u0080-\\u00bf${WINDOWS_1252}]`;
const MOJIBAKE_SEQUENCE = new RegExp(`[ÂÃ]${continuation}|[âï]${continuation}{2}|ð${continuation}{3}`, 'g');
const utf8 = new TextDecoder('utf-8', { fatal: true });

const BROKEN_SPANISH_REPAIRS: Array<[RegExp, string]> = [
  [/\bMaestr[�?]a\b/gi, 'Maestría'],
  [/\bCiudadan[�?]a\b/gi, 'Ciudadanía'],
  [/\bCategor[�?]a\b/gi, 'Categoría'],
  [/\bDedicaci[�?]n\b/gi, 'Dedicación'],
  [/\bSituaci[�?]n\b/gi, 'Situación'],
  [/\bVinculaci[�?]n\b/gi, 'Vinculación'],
  [/\bEvaluaci[�?]n\b/gi, 'Evaluación'],
  [/\bInvestigaci[�?]n\b/gi, 'Investigación'],
  [/\bAdministraci[�?]n\b/gi, 'Administración'],
  [/\bFormaci[�?]n\b/gi, 'Formación'],
  [/\bEspecializaci[�?]n\b/gi, 'Especialización'],
  [/\bResoluci[�?]n\b/gi, 'Resolución'],
  [/\bN[uú]cleo\b/gi, 'Núcleo'],
  [/\bTem[aá]tico\b/gi, 'Temático'],
  [/\bAcad[eé]mico\b/gi, 'Académico'],
  [/\bAcad[eé]mica\b/gi, 'Académica'],
  [/\bP[uú]blica\b/gi, 'Pública'],
  [/\bP[uú]blico\b/gi, 'Público'],
  [/\bC[aá]tedra\b/gi, 'Cátedra'],
  [/\bG[eé]nero\b/gi, 'Género'],
];

function decodeMojibake(sequence: string): string {
  const bytes = Uint8Array.from(sequence, char => {
    const byte = char.charCodeAt(0);
    return byte <= 0xff ? byte : 0x80 + WINDOWS_1252.indexOf(char);
  });
  try {
    return utf8.decode(bytes);
  } catch {
    return sequence;
  }
}

function preserveCase(template: string, source: string): string {
  if (source === source.toUpperCase()) return template.toUpperCase();
  if (source === source.toLowerCase()) return template.toLowerCase();
  if (source[0] === source[0]?.toUpperCase()) return template[0].toUpperCase() + template.slice(1);
  return template;
}

function repairKnownBrokenSpanish(value: string): string {
  let result = value;
  for (const [pattern, replacement] of BROKEN_SPANISH_REPAIRS) {
    result = result.replace(pattern, (match) => preserveCase(replacement, match));
  }
  return result;
}

export function sanitizeText(value: string): string {
  let result = value;
  // Repara solo secuencias mal interpretadas. El resto puede contener Unicode válido.
  for (let attempt = 0; attempt < 2; attempt++) {
    const repaired = result.replace(MOJIBAKE_SEQUENCE, decodeMojibake);
    if (repaired === result) break;
    result = repaired;
  }
  return repairKnownBrokenSpanish(result);
}

export function sanitizeDeepStrings<T>(value: T): T {
  if (typeof value === 'string') return sanitizeText(value) as T;
  if (Array.isArray(value)) return value.map((item) => sanitizeDeepStrings(item)) as T;
  if (value instanceof Date || value === null || value === undefined) return value;
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, inner]) => [key, sanitizeDeepStrings(inner)]),
    ) as T;
  }
  return value;
}
