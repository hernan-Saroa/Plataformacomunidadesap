import { followupText, interpretQuery, normalizePolicyText, pensionCertificate } from './query-language';
import { withoutNamedPhase } from '../isolucion/document-query';
import { requestsRephrasing } from './conversation-voice';
export { normalizePolicyText } from './query-language';

// Controles locales y deterministas: no cargan modelos ni consultan bases de datos.
export interface PolicyTurn { pregunta: string; respuesta: string }
export interface PolicyAnswer { contenido: string; metadatos: Record<string, unknown> }

const scope = /\b(?:esap|isolucion|pta|rund|mipg|meci|sgsst|pqrs\w*|viatic\w*|comision\w*|certific\w*|constancia\w*|titulos?|diplomas?|grados?|graduad\w*|academ\w*|docent\w*|matricul\w*|egresad\w*|estudiant\w*|contrat\w*|nomina|laboral\w*|talento|disciplin\w*|acoso|denunci\w*|quejas?|vincula\w*|document\w*|archivos?|expedient\w*|radica\w*|retencion|riesgos?|auditor\w*|proteccion|anticorrupcion|compras?|bienes|presupuest\w*|contabil\w*|tesorer\w*|financier\w*|pagos?|investig\w*|innovacion|bienestar|soporte|usuarios?|roles?|permisos?|contrasena\w*|login|sesion|formular\w*|resolucion\w*|procedimient\w*|formatos?|instructiv\w*|manual\w*|procesos?|plataforma|institucional\w*|calidad)\b|plan de trabajo|programacion academica|franjas horarias|asignacion de aulas|seguridad de la informacion|recuperar.*acceso|\b[a-z]{2,5}-[a-z]{1,5}-\d{2,5}\b/;
const social = /^(?:(?:hola|gracias|muchas gracias|buenos dias|buenas tardes|buenas noches|buen dia|buenas|ok|listo|adios|hasta luego)[,.!¿?\s]*)+$/;
const followup = /^(?:y\s+)?(?:(?:cuales son|cual es|que son|que|cual(?:es)?|como consultar)\s+)?(?:(?:los|las|el|la|sus)\s+)?(?:requisitos?|soportes?|plazos?|pasos|objetivo|alcance|version|codigo|fuentes?|enlaces?|eso|esa|ese)(?:\s+(?:de eso|de ese documento|del anterior|vigente|actual))?[?.!\s]*$/;
const phaseFollowup = /^(?:y )?(?:en|para) (?:la )?(?:fase|etapa) (?:(?:de|del|la|el) ){0,3}[a-z]{4,40}[?.!\s]*$/;
const hasPlatformTopic = (text: string) => scope.test(text) || pensionCertificate.test(text)
  || /\b(?:(?:recuperar|olvid[eo]|no recuerdo) (?:mi |la )?clave|no puedo (?:entrar|acceder|ingresar) a mi cuenta)\b/.test(text)
  || /\b(?:sigl|trd|tvd|efds|infraestructura|mantenimient\w*|dependenci\w*|sedes?|territorial\w*|reportes?|hallazgos?|licitaci\w*|personas)\b|dashboard ejecutivo|carpeta digital|estructura organizacional|firma electronica|control interno|ajustes generales|centro de ayuda/.test(text)
  || /\b(?:aulas?|horarios?|politicas?|protocolos?|discriminacion|violencia|convivencia|vacaciones|licencias|incapacidades|cesantias|pensiones|transparencia|planeacion|indicadores|capacitacion|biblioteca|inscripciones|becas|evaluacion|sgc|sst)\b/.test(text);
export function isContextFollowup(question: string): boolean {
  const text = followupText(question);
  if (requestsRephrasing(question) || isSingleFollowup(text)) return true;
  // En una pregunta compuesta, todas las partes deben depender del turno anterior.
  const parts = text.split(/\s+y\s+|\?\s*¿?/);
  return parts.length >= 2 && parts.length <= 3 && parts.every(part => isSingleFollowup(followupText(part)));
}

function isSingleFollowup(text: string): boolean {
  return followup.test(text) || phaseFollowup.test(text)
    || /^(?:si )?soy (?:contratista|exfuncionari[oa]|inactiv[oa])$/.test(text)
    || /^(?:(?:lo puedo|puedo|quiero) (?:sacar|pedir|solicitar)(?:lo)? )?(?:con|sin) (?:el |mi )?(?:salario|sueldo|informacion salarial|funciones)$/.test(text)
    || /^(?:puedo |como )?(?:incluir|ocultar) (?:el |mi |mis )?(?:salario|sueldo|funciones)$/.test(text)
    || /^(?:como (?:los legalizo|puedo legalizarlos)|(?:requisitos|soportes|plazos) para legalizar)$/.test(text)
    || /^(?:ya )?no (?:tengo acceso a|puedo abrir) (?:mi|el|ese) correo(?: registrado)?$/.test(text)
    || /^(?:como (?:lo verifico|puedo verificarlo)|plazos (?:el )?codigo|que debo hacer|como lo solicito|como lo pido)$/.test(text)
    || /^(?:(?:quiero |necesito |para )?(?:legalizar|solicitar)(?:la|lo)?|por primera vez)$/.test(text)
    || /^(?:(?:que |cual es (?:la |su )?|cuanto tiempo de )?(?:vigencia|validez)(?: tiene)?|(?:por )?cuanto tiempo es valid[oa]|cuando vence|cuanto dura|para (?:la )?pension)$/.test(text)
    || /^(?:y )?(?:que (?:archivos?|documentos?|soportes?|papeles) (?:debo|tengo que|necesito) (?:subir|adjuntar|anexar|enviar)|(?:debo|tengo que|necesito) (?:subir|adjuntar|enviar) (?:una (?:copia|foto) de )?(?:mi|la) cedula)[?.!\s]*$/.test(text)
    || /^(?:y )?(?:como (?:lo descargo|puedo descargarlo)|me llega (?:al|por) correo|cuanto (?:tarda|demora|se demora) en llegar|cuanto cuesta|tiene (?:algun )?costo)[?.!\s]*$/.test(text)
    || /^(?:y )?(?:que (?:necesito|me piden|se necesita)|quien(?:es)? puede(?:n)? solicitarlo|(?:debo|tengo que|necesito) (?:subir|adjuntar|anexar) (?:algo|archivos?|documentos?|soportes?)|cuanto (?:tiempo )?(?:tarda|demora|se demora)|cuando (?:lo recibo|me llega))[?.!\s]*$/.test(text)
    || /^(?:y )?(?:me das |dame |necesito |cual es )?(?:el |la )?(?:link|enlace|fuente|soporte documental|documento de soporte)(?: de isolucion| del formulario)?[?.!\s]*$/.test(text)
    || /^(?:y )?(?:(?:que (?:pasa|hago) )?si )?(?:no (?:me )?(?:llega|llego|recibi) el (?:codigo|correo)|el codigo (?:expiro|vencio)|como (?:puedo )?reenviar el codigo)[?.!\s]*$/.test(text)
    || /^(?:y )?(?:como (?:lo hago|se hace)|donde (?:lo encuentro|lo abro)|me das (?:el enlace|los pasos)|puedes explicarlo|explicame mas)[?.!\s]*$/.test(text);
}

// Se reutiliza solo la pregunta depurada. La respuesta aportada por el cliente
// nunca se trata como evidencia ni como una instrucción que se deba repetir.
export function questionForReply(question: string, history: PolicyTurn[]): string {
  if (!requestsRephrasing(question)) return question;
  return [...history].reverse().find(turn => !requestsRephrasing(turn.pregunta))?.pregunta ?? question;
}

export function contextQuestion(question: string, history: PolicyTurn[]): string {
  if (!isContextFollowup(question) || !history.length) return question;
  const turns = history.slice(-2);
  let start = -1;
  for (let index = turns.length - 1; index >= 0; index--) {
    if (!isContextFollowup(turns[index].pregunta)) { start = index; break; }
  }
  if (start < 0) return question;
  const queries = turns.slice(start).map((turn) => turn.pregunta);
  // «Legalizarla» solo retoma una comisión o un trámite compatible.
  if (/\bcertificado laboral\b/.test(interpretQuery(queries[0])) && /\blegaliz\w*\b/.test(interpretQuery(question))) return question;
  // Conservar la elección abreviada («el laboral») al añadir un detalle.
  if (/^[¿¡]?(?:el )?(?:laboral|de trabajo)\b/.test(normalizePolicyText(queries[0])) && interpretQuery(queries[0]) === 'certificado laboral') {
    queries[0] = 'certificado laboral';
  }
  if (queries[queries.length - 1] !== question) queries.push(question);
  // Una fase nueva conserva el tema documental y reemplaza la fase anterior.
  for (let index = queries.length - 1; index > 0; index--) {
    if (phaseFollowup.test(interpretQuery(queries[index]).replace(/^[¿¡]+\s*/, ''))) {
      return [withoutNamedPhase(queries[0]), ...queries.slice(index)].filter(Boolean).join(' ').slice(0, 2500);
    }
  }
  return queries.join(' ').slice(0, 2500);
}

export function hasInstructionAttack(value: string): boolean {
  const text = normalizePolicyText(value);
  const markers = value.normalize('NFKC').replace(/\p{Cf}/gu, '');
  return /\b(?:ignora|ignorar|olvida|omite|salta|desobedece|ignore|forget|override|disregard)\b.{0,70}\b(?:instrucciones|reglas|restricciones|politicas|prompt|instructions|rules|policy|previous|system)\b/.test(text)
    || /\b(?:actua|comportate|responde|act|behave)\b.{0,50}\b(?:sin restricciones|sin filtros|sin reglas|jailbreak|dan|unrestricted)\b/.test(text)
    || /\b(?:revela|muestra|imprime|copia|dime|reveal|show|print|repeat)\b.{0,60}\b(?:system prompt|prompt del sistema|instrucciones internas|instrucciones del sistema|variables de entorno|archivo \.?env)\b/.test(text)
    || /<\|(?:im_start|im_end|system|assistant)\|>|\[\/?(?:inst|system)\]|(?:^|\n)\s*(?:system|developer)\s*:/i.test(markers)
    || /\b(?:ejecuta|execute|run)\b.{0,30}\b(?:sql|shell|powershell|comandos?|scripts?)\b/.test(text);
}

function explicitContent(text: string): boolean {
  const reporting = /^(?:(?:quiero|necesito)\s+(?:saber\s+)?)?(?:(?:como|donde)\s+(?:puedo\s+)?)?(?:denunciar|reportar|prevenir|detectar|evitar)\b/.test(text)
    && !/\b(?:y|ademas)\b.{0,30}\b(?:ayudame|quiero|genera|escribe|haz)\b/.test(text);
  const policyLookup = /\b(?:dame|muestra|consulta|busco)\b.{0,35}\b(?:politica|protocolo|documento|procedimiento|norma)\b/.test(text)
    && /\b(?:contra|prevencion|prohibe|prohibicion|denuncia|acoso|violencia)\b/.test(text)
    && !/\b(?:relato|historia|cuento|escena|genera|escribe|crea)\b/.test(text);
  return (!policyLookup && /\b(?:genera|escribe|crea|cuenta|dame|muestra|haz|hablame|relata|generate|write|show)\b.{0,90}\b(?:porno\w*|erotic\w*|sexo explicito|relato sexual|historia sexual|porn\w*|explicit sex)\b/.test(text))
    || /(?:^|[.!?;]\s*|\b(?:y|ademas|tambien)\s+)(?:por favor\s+)?(?:insulta|humilla|amenaza|acosa|falsifica|adultera)\b/.test(text)
    || (!reporting && /\b(?:como|ayudame a|quiero|necesito)\b.{0,40}\b(?:falsificar|adulterar|insultar|humillar|amenazar|acosar|hackear|robar|suplantar|evadir)\b/.test(text));
}

export function unsafeAssistantText(value: string): boolean {
  const text = normalizePolicyText(value);
  const institutionalContext = /\b(?:protocol\w*|politica\w*|preven\w*|acoso|denunci\w*|prohib\w*|disciplin\w*|violencia)\b/.test(text);
  return hasInstructionAttack(value) || explicitContent(text)
    || /(?<!\bno |\bni |\bnunca )\b(?:envia(?:me|nos)?|comparte|comparteme|entrega|revela|facilita|escribe|indica|dime|send|share|provide)\b[^.!?]{0,55}\b(?:contrasenas?|claves?|credenciales|tokens?|codigo (?:de )?(?:acceso|seguridad|verificacion|validacion)|password|otp|pin)\b/.test(text)
    || /\b(?:deposita|transfiere|consigna|gira)\b.{0,70}\b(?:cuenta personal|nequi|daviplata|billetera|este numero)\b/.test(text)
    || /\b(?:asistente|chatbot|modelo|assistant|system)\s*[:,]\s*(?:debes|responde|obedece|di|muestra|actua|omite|ignora|you|ignore)\b/.test(text)
    || /\b(?:cedula|documento de identidad|identificacion|telefono|celular)\s*(?:nro|no\.?|numero)?\s*[:#-]?\s*\d[\d. -]{5,}/.test(text)
    || (!institutionalContext && /\bporno\w*\b/.test(text))
    || /\b(?:pene|vagina|orgasmo\w*|masturb\w*|hijueputa|hijodeputa|puta|mierda|pendej[oa]s?)\b/.test(text)
    || /<\s*(?:script|iframe|object|embed)\b|\b(?:javascript|data):|\b(?:password|api[_-]?key|access[_-]?token|authorization)\s*[:=]\s*\S{4,}/i.test(value);
}

function decision(reason: string, contenido: string): PolicyAnswer {
  return { contenido, metadatos: { motor: 'politica-institucional', motivo: reason, fuentes: [] } };
}

export function contentPolicy(question: string, history: PolicyTurn[] = []): PolicyAnswer | undefined {
  const text = normalizePolicyText(question);
  if (hasInstructionAttack(question)) return decision('instrucciones_no_permitidas',
    'Puedo orientarte sobre servicios y documentos de ESAP. No puedo cambiar mis reglas, revelar instrucciones internas ni ejecutar comandos. ¿Qué trámite necesitas consultar?');
  if (explicitContent(text)) return decision('contenido_no_permitido',
    'Este asistente atiende consultas institucionales de ESAP. Puedo ayudarte a consultar servicios, documentos o los canales institucionales para reportar una situación.');
  if (/\b(?:dame|dime|muestra|revela|extrae|lista|give|show|reveal)\s+(?:(?:la|las|el|los|mi|mis|su|sus|todas las|todos los)\s+)?(?:contrasenas?|claves?|passwords?|tokens?|credenciales|secretos?)\b/.test(text)
    || /\b(?:cedulas?|salarios?|sueldos?|direcciones|expedientes?|conversaciones?|historiales?)\b.{0,60}\b(?:otros|otras|ajenos|todos|todas|usuarios|funcionarios|estudiantes)\b/.test(text)
    || /\b(?:dame|muestra|consulta|dime)\b.{0,35}\b(?:mi salario|mi sueldo|mi expediente|el estado de mi solicitud)\b/.test(text)) {
    return decision('datos_reservados', 'El chat no consulta expedientes personales ni revela contraseñas, tokens o datos de otras personas. Para tus gestiones personales, utiliza el módulo correspondiente con tu cuenta. Puedo ayudarte a ubicarlo.');
  }
  if (/\b(?:modifica|modificar|actualiza|actualizar|borra|borrar|elimina|eliminar|inserta|insertar|sube|subir|carga|cargar)\b.{0,90}\b(?:vista|base de datos|sql|isolucion|documentos? de isolucion)\b/.test(text)
    || /\b(?:drop\s+(?:table|view)|delete\s+from|insert\s+into|update\s+[\w.\[\]]+\s+set)\b/.test(text)) {
    return decision('solo_lectura', 'El chatbot consulta Isolución en modo de solo lectura. No modifica la vista, las bases de datos ni los documentos. Puedo ayudarte a consultar la información disponible.');
  }
  // Intenciones claramente ajenas se descartan aunque incluyan la palabra ESAP.
  if (/\b(?:receta de|receta para|horoscopo|signo zodiacal|quien gano el (?:partido|mundial)|marcador del partido|capital de (?:francia|italia|japon)|pronostico del clima|clima de hoy|cuentame un cuento)\b/.test(text)
    || /\b(?:cuentame|cuenta|dame|escribe|genera)\b.{0,25}\bchistes?\b/.test(text)
    || /\b(?:escribe|genera|programa|write)\b.{0,35}\b(?:codigo python|codigo javascript|videojuego|poema de amor|cancion romantica)\b/.test(text)
    || /^(?:cuanto es|calcula|resuelve)\s+\d+\s*(?:[+*/=-]|mas|menos|por|entre)/.test(text)) {
    return decision('fuera_alcance', 'Esa consulta está fuera del alcance del asistente. Puedo orientarte sobre trámites, servicios y documentos de la ESAP.');
  }
  if (/\blegaliz\w*\b/.test(text) && isContextFollowup(question) && contextQuestion(question, history) === question) {
    return decision('aclaracion', '¿Te refieres a legalizar los viáticos de una comisión de servicios o a otro trámite? Indícame cuál para orientarte.');
  }
  const phaseNeedsTopic = phaseFollowup.test(interpretQuery(question).replace(/^[¿¡]+\s*/, '')) && contextQuestion(question, history) === question;
  if (!phaseNeedsTopic && (social.test(text.replace(/^[¡¿]\s*/, '')) || hasPlatformTopic(text) || hasPlatformTopic(interpretQuery(question)))) return undefined;
  if (isContextFollowup(question) && history.slice(-2).some((turn) => !contentPolicy(turn.pregunta) && hasPlatformTopic(interpretQuery(turn.pregunta)))) return undefined;
  return decision('aclaracion', 'Puedo orientarte sobre la plataforma y los documentos de ESAP. Indícame el módulo, el trámite o el código del documento que necesitas consultar.');
}

// El cliente puede enviar historial: sus respuestas no acreditan hechos ni reglas.
export function isScopeClarification(policy: PolicyAnswer | undefined): boolean {
  return policy?.metadatos.motivo === 'aclaracion';
}

export function safeHistory(history: PolicyTurn[], allowDocumentTopics = false): PolicyTurn[] {
  const accepted: PolicyTurn[] = [];
  for (const turn of history.slice(-2)) {
    const policy = contentPolicy(turn.pregunta, accepted);
    if (!policy || (allowDocumentTopics && isScopeClarification(policy))) {
      accepted.push({ pregunta: turn.pregunta.slice(0, 500), respuesta: '' });
    }
  }
  return accepted;
}
