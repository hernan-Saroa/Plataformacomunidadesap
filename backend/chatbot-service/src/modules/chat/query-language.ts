export const documentCode = /\b[a-z]{2,5}-[a-z]{1,5}-\d{2,5}\b/;
export const pensionCertificate = /\b(?:cetil|pensional\w*|pension(?:es)?|tiempo laborado)\b/;
export const validityQuestion = /\b(?:vigencia|validez|(?:cuanto tiempo|cuantos dias|hasta cuando) es valid[oa]|sigue vigente|cuando vence|cuanto dura(?= (?:el|mi) certificado\b|[?.!\s]*$))\b/;

export const normalizePolicyText = (value: string) => value.normalize('NFKC')
  .replace(/\p{Cf}/gu, '').replace(/\p{Cc}/gu, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\s+/g, ' ').trim();

const abbreviations: ReadonlyMap<string, string> = new Map([
  ['cert', 'certificado'], ['certif', 'certificado'], ['certs', 'certificados'],
  ['reqs', 'requisitos'], ['reqtos', 'requisitos'],
]);

const institutionalWords = [
  'hacer', 'solicitar', 'certificado', 'certificados', 'constancia', 'laboral',
  'viatico', 'viaticos', 'comision', 'legalizar', 'legalizacion', 'contratacion',
  'licitacion', 'academico', 'academica', 'programacion', 'matricula',
  'documento', 'documentos', 'procedimiento', 'requisitos', 'soportes', 'plazos',
  'radicacion', 'retencion', 'mantenimiento', 'contrasena',
];
// El corrector no debe pluralizar «soporte documental» ni «documento de soporte».
const exactWords = new Set([...institutionalWords, 'soporte', 'requisito', 'plazo']);
const queryToken = new RegExp(`${documentCode.source}|\\b[a-z]{3,}\\b\\.?`, 'g');

export function oneEditAway(word: string, candidate: string): boolean {
  if (Math.abs(word.length - candidate.length) > 1) return false;
  const [longer, shorter] = word.length >= candidate.length ? [word, candidate] : [candidate, word];
  let index = 0;
  while (index < shorter.length && longer[index] === shorter[index]) index++;
  if (longer.length !== shorter.length) return longer.slice(index + 1) === shorter.slice(index);
  return longer.slice(index + 1) === shorter.slice(index + 1)
    || (longer[index] === shorter[index + 1] && longer[index + 1] === shorter[index]
      && longer.slice(index + 2) === shorter.slice(index + 2));
}

const paraphrases: ReadonlyArray<readonly [RegExp, string]> = [
  [/^[¿¡]?(?:el )?(?:laboral|de trabajo)(?:,? (?:por favor|porfa))?[?.!]*$/, 'certificado laboral'],
  [/^[¿¡]?(?:y )?(?:el )?de (?:grado|titulos?)(?:,? (?:por favor|porfa))?[?.!]*$/, 'verificacion de titulos'],
  [/\b(?:constancia|carta|certificado) (?:de )?que (?:trabajo|laboro) (?:en|para) (?:la )?esap\b/g, 'certificado laboral'],
  [/\bcertificados?\s+de\s+laboral(?:es)?\b/g, 'certificado laboral'],
  [/\b(?:certificados?|constancias?)\s+(?:lab|labor)\b\.?/g, 'certificado laboral'],
  [/\b(?:constancias?|certificados?|certificacion(?:es)?|cartas?)\s+(?:de\s+(?:mi\s+)?(?:trabajo|empleo)|laboral(?:es)?)\b/g, 'certificado laboral'],
  [/\b(?:rendir cuentas|justificar (?:lo que gaste|los gastos))\s+(?:de(?:l)?|por|en)\s+(?:un\s+)?viaje (?:oficial|de trabajo)\b/g, 'legalizacion de viaticos'],
  [/\bgastos\s+(?:de|del)\s+viaje\b/g, 'viaticos'],
  [/\bviaje\s+(?:oficial|de trabajo)\b/g, 'comision de servicios'],
  [/\bconservacion (?:de archivos|documental)\b/g, 'retencion documental'],
  [/\b(?:franjas horarias|asignacion de aulas|horarios de clase)\b/g, 'programacion academica'],
  [/\b(?:en que aula tengo clase|el aula de mi clase)\b/g, 'programacion academica'],
  [/\b(?:que|cuales)\s+(?:son\s+)?(?:los\s+)?(?:papeles|documentos)\s+(?:que\s+)?(?:me\s+)?(?:piden|necesito|debo (?:entregar|adjuntar))\b/g, 'requisitos'],
  [/\bque\s+(?:tengo que|debo|necesito)\s+(?:presentar|adjuntar|entregar|acreditar)\b/g, 'requisitos'],
  [/\b(?:cuanto tiempo (?:tengo|hay)|hasta cuando (?:puedo|hay plazo)|cuantos dias (?:tengo|hay))\b/g, 'plazos'],
  [/\b(?:que (?:papeles|documentos) (?:debo|tengo que) (?:llevar|presentar)|que requisitos (?:me )?piden)\b/g, 'requisitos'],
  [/\bcuanto (?:tiempo )?(?:se )?(?:demora|tarda)(?: en (?:salir|llegar))?\b/g, 'plazos'],
];

// Interpreta términos para la búsqueda. La pregunta original sigue siendo el mensaje del usuario.
export function interpretQuery(question: string): string {
  let text = normalizePolicyText(question).replace(queryToken, (token) => {
    const word = token.replace(/\.$/, '');
    const abbreviation = abbreviations.get(word);
    if (abbreviation) return abbreviation;
    if (word.length < 5 || exactWords.has(word) || documentCode.test(word)) return token;
    const candidates = institutionalWords.filter((candidate) => oneEditAway(word, candidate));
    return candidates.length === 1 ? candidates[0] + token.slice(word.length) : token;
  });
  for (const [phrase, interpretation] of paraphrases) text = text.replace(phrase, interpretation);
  return text;
}

// Se usa solo para entender la petición y buscar documentos. La moderación,
// la trazabilidad y el mensaje visible conservan el texto recibido.
export function conversationText(question: string): string {
  return interpretQuery(question)
    .replace(/^[¿¡\s]+|[?.!,\s]+$/g, '')
    .replace(/^(?:hola\b[,.!¿¡\s]*)?(?:buen(?:os dias|as(?: tardes| noches)?| dia)\b[,.!¿¡\s]*)?/, '')
    .replace(/^(?:por favor|porfa|porfavor|gracias|entiendo|ok)\b[,.!¿¡\s]*/, '')
    .replace(/[,.\s?!]+(?:(?:por favor|porfa|porfavor)[,.\s!]+)?(?:(?:muchas )?gracias|por favor|porfa|porfavor)$/, '')
    .replace(/\bq\b/g, 'que')
    .replace(/^y\s+[¿¡]\s*/, 'y ')
    .trim();
}

// Una forma breve se interpreta solo cuando la frase completa encaja.
// Así, «los requisitos de viáticos» sigue identificando un tema nuevo.
export function followupText(question: string): string {
  return conversationText(question)
    .replace(/^y\s+/, '')
    .replace(/^(?:me (?:puedes|podrias) (?:dar|decir|mostrar|explicar|pasar|compartir|indicar) |puedes (?:darme|decirme|mostrarme|explicarme|pasarme|compartirme) |dime |dame |me (?:das|pasas|dices|compartes) )(?:por favor[, ]+)?[¿¡]?\s*/, '')
    .replace(/ (?:para eso|para hacerlo|para solicitarlo|para este tramite)$/, '')
    .replace(/^(?:eso |y )?cuanto (?:vale|cuesta)$/, 'cuanto cuesta')
    .replace(/^(?:que )?(?:toca|hay que|tendria que) (subir|adjuntar|anexar|enviar)(?: algo| documentos?| archivos?)?$/, 'debo $1 algo')
    .replace(/^que (?:papeles|documentos) (?:se necesitan|hacen falta)$/, 'requisitos')
    .replace(/^(?:aun |todavia )?no (?:me )?ha llegado (?:el )?(correo|codigo)$/, 'no me llega el $1')
    .replace(/^(?:en )?donde (?:lo descargo|lo puedo descargar|puedo descargarlo)$/, 'como lo descargo')
    .replace(/^no puedo entrar (?:al|a mi) correo$/, 'no tengo acceso a mi correo')
    .replace(/^(.*\bel codigo) al correo$/, '$1')
    .replace(/^((?:si )?soy (?:contratista|exfuncionari[oa]|inactiv[oa])) puedo (?:pedirlo|solicitarlo|sacarlo)$/, '$1')
    .replace(/^((?:debo|tengo que|necesito) )cargar (archivos?|documentos?|soportes?|algo)$/, '$1subir $2')
    .replace(/^que requisitos (?:necesito|piden) para legalizar$/, 'requisitos para legalizar');
}

// Las variantes de un concepto cuentan como una sola coincidencia en catálogo y evidencia.
const searchAliases: ReadonlyMap<string, readonly string[]> = new Map([
  ['certific', ['constancia', 'carta laboral', 'carta de trabajo']],
  ['labor', ['de trabajo', 'de empleo']],
  ['viatic', ['gastos de viaje', 'gastos del viaje']],
  ['comision', ['viaje oficial', 'viaje de trabajo']],
  ['retencion documental', ['retencion de archivos', 'conservacion documental', 'conservacion de archivos']],
  ['programacion academica', ['franjas horarias', 'asignacion de aulas', 'horarios de clase']],
  ['pta', ['plan de trabajo academico']],
]);

export function searchTermVariants(term: string): readonly string[] {
  return [term, ...(searchAliases.get(term) ?? [])];
}
