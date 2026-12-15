import { alternatives } from './conversation-voice';
import services = require('./platform-services.json');
import { conversationText, documentCode, followupText, interpretQuery, normalizePolicyText, pensionCertificate, validityQuestion } from './query-language';
import { isolucionPortal } from '../knowledge/source-citation';

const contractingManual = /\bmanual (?:de )?contratacion\b/;
const externalAuthority = /\b(?:municip\w*|alcaldia|gobernacion)\b/;
const contractingManualPage = 'https://www.esap.edu.co/esap/organigrama/direccion-nacional/oficina-de-planeacion/manual-de-contratacion-juridica/';
const manualLink = `[Manual de Contratación de la ESAP](${contractingManualPage})`;
const manualPage = alternatives(
  `Puedes consultar el ${manualLink} en la página oficial de la ESAP. Allí encontrarás la resolución publicada y el histórico de resoluciones de contratación.`,
  `Abre el ${manualLink}. En esa página oficial también puedes consultar la resolución publicada y las resoluciones anteriores.`,
);

export function contractingManualReference(question: string): string | undefined {
  const text = interpretQuery(question);
  if (!contractingManual.test(text) || externalAuthority.test(text)) return undefined;
  return `No tengo un pasaje verificado del manual para responder esa pregunta. Puedes consultar su publicación oficial en el ${manualLink}.`;
}

const documentation = /\b(?:objetivos?|alcance|normativa|normas?|requisitos?|soportes?|plazos?|contenido|manual(?:es)?|reglamentos?|instructivos?|politicas?|procedimientos?|documentacion|formatos?|guias?|protocolos?|fases?|etapas?)\b|segun\s+isolucion/;
const workflow = /\b(?:quien(?:es)?\s+(?:aprueb\w*|valida\w*|firma\w*)|como\s+se\s+(?:aprueb\w*|valida\w*|firma\w*|verifica\w*)|responsables?|criterios?|aprobaciones?)\b/;

export function contractingManualNavigation(question: string): string | undefined {
  const text = interpretQuery(question);
  if (!contractingManual.test(text) || externalAuthority.test(text) || workflow.test(text) || documentCode.test(text)) return undefined;
  const rest = text.replace(contractingManual, '').replace(/^[¿¡\s]+|[?.!\s]+$/g, '');
  if (documentation.test(rest) || /\b(?:isolucion|resume|resumen|explica|establece|contiene|que dice)\b/.test(rest)) return undefined;
  if (!/^(?:(?:juridica|estatal)\s*)?(?:de (?:la )?esap)?$/.test(rest)
    && !/\b(?:donde|enlace|link|descarga\w*|consulta\w*|busco|acced\w*|obtener)\b/.test(rest)) return undefined;
  return manualPage();
}

const laborForm = `[Solicitar certificado laboral](${services.labor.path})`;
const laborMenu = `**Servicios → ${services.labor.name}**`;
const privacy = 'No compartas tu cédula ni el código en el chat.';
const laborSteps = alternatives(
  `Puedes hacerlo en línea. Abre ${laborForm} desde ${laborMenu}.\n\n1. Selecciona **Cédula de Ciudadanía** y escribe el número sin puntos ni espacios.\n2. Elige qué datos incluir y pulsa **Solicitar Certificado**.\n3. Escribe el código de 6 dígitos que recibas por correo. Pulsa **Validar y Generar Certificado** y luego **Descargar PDF**.\n\n${privacy}`,
  `Ten a mano tu cédula y abre el correo que registraste en la ESAP. En la portada, ve a ${laborMenu} o entra aquí a ${laborForm}.\n\nElige **Cédula de Ciudadanía**, escribe el número sin puntos ni espacios y selecciona los datos que quieres incluir. Pulsa **Solicitar Certificado**.\n\nCuando te llegue el código de 6 dígitos, escríbelo en el formulario. Selecciona **Validar y Generar Certificado** y después **Descargar PDF**.\n\n${privacy}`,
  `Empieza en ${laborForm}. También lo encuentras en ${laborMenu}.\n\n**Solicitud**\nSelecciona **Cédula de Ciudadanía**, ingresa el número sin puntos ni espacios, elige los datos que necesitas y pulsa **Solicitar Certificado**.\n\n**Descarga**\nRevisa tu correo e ingresa el código de 6 dígitos en el formulario. Pulsa **Validar y Generar Certificado** y después **Descargar PDF**.\n\n${privacy}`,
);
const eligible = 'El servicio está disponible para el personal administrativo activo y los docentes de planta, ocasionales y de cátedra que figuren en los registros de la ESAP.';
const requirements = alternatives(
  `Necesitas tu **cédula de ciudadanía** y acceso al **correo registrado en la ESAP** para recibir el código.\n\n${eligible}\n\n${laborForm}`,
  `Antes de empezar, ten a mano el número de tu **cédula de ciudadanía**. Comprueba que puedes abrir el **correo registrado en la ESAP**, porque ahí recibirás el código.\n\n${eligible}\n\n${laborForm}`,
  `${eligible}\n\nTen listo el número de tu **cédula de ciudadanía** y revisa que tengas acceso al **correo registrado en la ESAP**. Allí te llegará el código de validación.\n\n${laborForm}`,
);
const attachments = alternatives(
  `**No necesitas adjuntar archivos**. En ${laborForm} basta con ingresar tu número de cédula y validar tu identidad con el código que recibirás por correo. No envíes fotos de tu documento por el chat.`,
  `**No necesitas adjuntar archivos** ni escanear la cédula. Abre ${laborForm} e ingresa allí el número. El código que llega a tu correo te permite confirmar tu identidad. No compartas esos datos aquí.`,
  `**No necesitas adjuntar archivos** para este trámite en línea. La validación se hace con tu número de cédula y un código por correo. Ingresa ambos datos solo en el formulario de ${laborForm}.`,
);
const delivery = alternatives(
  `Si la validación es correcta, puedes **descargar el PDF** al terminar la solicitud en ${laborForm}, sin esperar la copia por correo. El formulario no indica un plazo para los casos en que no se pueda generar el certificado.`,
  `No tienes que esperar el envío por correo. Cuando completes la validación y se genere el certificado, podrás **descargar el PDF** en ${laborForm}. Si la generación falla, el formulario no indica cuánto tardará la revisión.`,
);
const emailHelp = alternatives(
  'Comprueba si reconoces el correo que aparece parcialmente en el formulario. Pulsa **Reenviar Código** o, si venció, **Solicitar Nuevo Código**. Si el correo no es el tuyo, contacta a Talento Humano para actualizarlo. No compartas el código aquí.',
  '¿Reconoces el correo que aparece en pantalla? Si es el tuyo, usa **Reenviar Código**. Si el código ya venció, selecciona **Solicitar Nuevo Código**. Si necesitas cambiar el correo, comunícate con Talento Humano. Ingresa el código solo en el formulario.',
);
const laborReference = alternatives(
  `Los pasos corresponden al formulario ${laborForm}. Para la solicitud en línea no necesitas adjuntar el formato de Isolución.`,
  `Puedes consultar el formato de Isolución como referencia. Para pedir el certificado, abre ${laborForm}. No tienes que subir ese formato.`,
);
const downloadHelp = () => 'Cuando se genere el certificado, pulsa **Descargar PDF**. La pantalla te dirá si la copia se envió al correo, quedó pendiente o falló. Si el envío falla, puedes descargar el archivo desde esa misma pantalla.\n\n' + laborForm;
const priceHelp = () => 'El formulario no indica una tarifa. Para confirmar si hay algún costo, consulta a Talento Humano.\n\n' + laborForm;
const eligibilityHelp = () => eligible + ' Si tienes otra vinculación o el certificado no está disponible, consulta tu caso con Talento Humano.\n\n' + laborForm;
const formLink = () => 'Abre ' + laborForm + ' para comenzar la solicitud. También lo encuentras en la portada, en ' + laborMenu + '.';
const lostEmail = () => 'Si ya no puedes abrir el correo registrado, comunícate con Talento Humano para actualizarlo. La validación del certificado requiere el código que llega a ese correo. No compartas tus datos por el chat.';
const codeTiming = () => 'No puedo confirmar cuánto tardará en llegar el código. Comprueba el correo que aparece en el formulario y usa **Reenviar Código** si lo necesitas. No compartas el código aquí.';
const certificateOptions = () => 'En ' + laborForm + ', marca **Solicitar certificado sin información salarial** para ocultar el salario o deja la casilla sin marcar para incluirlo. Si necesitas que aparezcan tus funciones, selecciona **Incluir mis funciones laborales** y revisa el resultado de la validación.';
const asksForForm = (text: string) => /\b(?:link|enlace) (?:del formulario|para (?:hacerlo|solicitarlo|pedirlo|solicitar|pedir|sacar))\b/.test(text);

function laborDetails(question: string, text: string) {
  const raw = normalizePolicyText(question);
  const includeAttachments = /\b(?:soportes?(?! tecnico)|adjunt\w*|anex\w*|(?:subir|cargar) (?:algo|archivos?|documentos?)|(?:archivos?|documentos?|papeles) (?:debo|tengo que|necesito) (?:subir|enviar)|(?:subir|enviar) (?:una (?:copia|foto) de )?(?:mi|la) cedula)\b/.test(raw);
  // «Qué documentos debo adjuntar» se normaliza como requisitos para la búsqueda.
  // En el formulario se responde específicamente sobre los adjuntos.
  const includeRequirements = /\b(?:requisitos?|que necesito|que se necesita|que me piden|quien(?:es)? puede(?:n)? solicitar(?:lo)?)\b/
    .test(includeAttachments ? raw : text);
  const includeDelivery = /\b(?:plazos?|cuanto tiempo|cuando (?:lo |me )?(?:recibo|llega))\b/.test(text);
  const includeCost = /\b(?:cuanto (?:cuesta|vale)|tiene (?:algun )?costo)\b/.test(text);
  const details = new Map<() => string, string>();
  if (includeRequirements) details.set(requirements, 'Necesitas tu **cédula de ciudadanía** y acceso al **correo registrado en la ESAP** para recibir el código. ' + eligible);
  if (includeAttachments) details.set(attachments, '**No necesitas adjuntar archivos** ni enviar fotos de tu cédula.');
  if (includeDelivery) details.set(delivery, 'Cuando se valide tu identidad y se genere el certificado, puedes **descargar el PDF**. Si la generación falla, el formulario no indica un plazo de revisión.');
  if (includeCost) details.set(priceHelp, 'El formulario no indica una tarifa. Para confirmar si hay algún costo, consulta a Talento Humano.');
  return details;
}

export const asksForSource = (question: string) => {
  const text = interpretQuery(question);
  return /\b(?:fuentes?|soporte documental|documento de soporte)\b/.test(text)
    || (/\b(?:enlaces?|link)\b/.test(text) && !asksForForm(text));
};
export const laborSourceUnavailable = `No pude confirmar el enlace directo. Puedes buscar “Solicitud de Constancias Laborales” en ${isolucionPortal}.`;

// Solo se ofrecen los seguimientos que puede resolver el mismo clasificador.
// Comparar la intención también excluye el tema ya atendido con otras palabras.
export function laborSuggestions(question: string, query: string): string[] {
  const current = laborIntent(question, query);
  if (!current) return [];
  // El siguiente envío conserva hasta 500 caracteres de la pregunta original.
  const retainedTopic = query.slice(0, 500);
  const answered = laborDetails(question, followupText(question));
  return ['Requisitos', 'Soportes', 'Plazos', 'Fuente'].filter(label => {
    const next = laborIntent(label, retainedTopic);
    return next && next !== current && (current === laborReference || !answered.has(next));
  });
}

// La clasificación no consume una variante cuando solo se calculan las sugerencias.
export function laborIntent(question: string, query = question): (() => string) | undefined {
  const topic = interpretQuery(query);
  if (!/\bcertificado laboral\b/.test(topic) || pensionCertificate.test(topic) || documentCode.test(topic)
    || validityQuestion.test(interpretQuery(question))
    || workflow.test(topic) || /\b(?:objetivos?|alcance|normas?|normativa|manual|procedimientos?|formatos?|instructivos?|etapas?|fases?|politicas?|segun|qr|autenticidad|titulos?|diplomas?|viaticos?|grados?)\b/.test(topic)) return undefined;
  const text = followupText(question);
  if (asksForSource(question)) return laborReference;
  if (/\bisolucion\b/.test(topic) && !asksForSource(query)) return undefined;
  if (asksForForm(interpretQuery(question))) return formLink;
  if (/\b(?:contratistas?|inactiv[oa]s?|exfuncionari[oa]s?)\b/.test(text)) return eligibilityHelp;
  if (/\b(?:con|sin|incluir|ocultar) (?:el |mi |mis )?(?:salario|sueldo|informacion salarial|funciones)\b/.test(text)) return certificateOptions;
  if (/\bno (?:tengo acceso a|puedo abrir) (?:mi|el|ese) correo\b/.test(text)) return lostEmail;
  if (/\bplazos (?:el )?codigo\b/.test(text)) return codeTiming;
  if (/\b(?:no (?:me )?(?:llega|llego|recibi|ha llegado)|expiro|vencio|reenviar)\b/.test(text) && /\b(?:codigo|correo)\b/.test(text)) return emailHelp;
  if (/^como (?:lo verifico|puedo verificarlo)$/.test(text)) return verifyCertificate;
  if (/\b(?:como (?:lo descargo|puedo descargarlo)|me llega (?:al|por) correo)\b/.test(text) && !/\bcodigo\b/.test(text)) return downloadHelp;
  const details = laborDetails(question, text);
  if (details.size > 1) return () => [...details.values(), laborForm].join('\n\n');
  if (details.size) return details.keys().next().value;
  if (documentation.test(text) || (/\b(?:valid\w*|verific\w*)\b/.test(text) && !/identidad|correo|codigo de validacion/.test(text))) return undefined;
  if (/\b(?:donde|como|abrir|ingresar|acceder|necesito|quiero|quisiera|solicito|busco|pedir|sacar|obtener|bajar|solicitar|descargar|pasos|explicame mas|ayud\w*|colabor\w*|regal\w*|me urge|que debo hacer)\b|^¿?(?:consultar\b|certificado laboral[?.!\s]*$)/.test(text)) return laborSteps;
}

const titlesForm = `[${services.titles.name}](${services.titles.path})`;
const titlesMenu = `**Servicios → ${services.titles.name}**`;
const titles = alternatives(
  `En la portada abre ${titlesMenu} o entra directamente a ${titlesForm}.\n\nElige el tipo de solicitante y completa los datos del graduado y el correo de recepción. La emisión depende de la validación de los registros. Si hace falta una revisión, sigue las indicaciones del formulario.`,
  `Para verificar un título de la ESAP, entra a ${titlesForm}. También lo encuentras en ${titlesMenu}.\n\nPrimero indica quién hace la solicitud. Después completa los datos del graduado y el correo de recepción. La emisión depende de la validación de los registros. La pantalla te indicará si se requiere una revisión.`,
);
const travel = alternatives(
  'Inicia sesión y abre **Viáticos**. Allí puedes registrar tu solicitud o consultar la comisión que necesitas legalizar. Las opciones, soportes y aprobaciones dependen de tu rol y del estado de la solicitud.\n\n¿Vas a solicitar una comisión o a legalizarla?',
  '¿Ya tienes una comisión o vas a solicitarla por primera vez? Al iniciar sesión, abre **Viáticos** para consultar la comisión que vas a legalizar o registrar una solicitud. Tu rol y el estado de la solicitud determinan qué opciones, soportes y aprobaciones aparecen.',
);
const access = alternatives(
  'Abre **Iniciar sesión** en la portada. Si olvidaste tu contraseña, utiliza la opción de recuperación de esa pantalla y completa allí la validación de identidad.',
  'Para recuperar tu contraseña, ve a **Iniciar sesión** en la portada. En esa pantalla encontrarás la opción de recuperación y los pasos para verificar tu identidad.',
);
const verifyCertificate = alternatives(
  'Para comprobar la autenticidad de un certificado laboral ya emitido, escanea el **código QR del certificado**. Se abrirá la página de verificación. Si aún estás haciendo la solicitud, valida tu identidad en el formulario de **Certificados Laborales**.',
  '¿Ya tienes el PDF? Escanea el **código QR del certificado** para abrir la página de verificación. Si lo que necesitas es confirmar tu identidad durante la solicitud, sigue los pasos del formulario de **Certificados Laborales**.',
);
const workPlan = alternatives(
  'Inicia sesión y entra a **Plan de Trabajo Académico (PTA)**. Allí puedes consultar y diligenciar tu plan docente según el periodo y los permisos de tu cuenta.',
  'Encontrarás tu plan docente en **Plan de Trabajo Académico (PTA)** al iniciar sesión. El periodo y los permisos de tu cuenta determinan qué puedes consultar y diligenciar.',
);
const scheduling = alternatives(
  'Inicia sesión y abre **Programación Académica** para consultar las franjas horarias y la asignación de aulas que estén disponibles para tu rol.',
  'Para consultar horarios y aulas, entra a **Programación Académica** después de iniciar sesión. Verás las franjas y asignaciones disponibles para tu rol.',
);

// El contrato de build contrasta este catálogo con la portada, rutas y formularios.
// Orientación de uso: no consulta expedientes ni ejecuta trámites.
export function platformGuidance(question: string, query = question): string | undefined {
  const labor = laborIntent(question, query)?.();
  if (labor && asksForSource(question)) return `${labor}\n\n${laborSourceUnavailable}`;
  return labor ?? otherPlatformGuidance(question, query);
}

export function otherPlatformGuidance(question: string, query = question): string | undefined {
  const manual = contractingManualNavigation(question);
  if (manual) return manual;
  const text = conversationText(question);
  const laborCertificate = /\b(?:certific\w*|constancias?)\b/.test(text) && /\blaboral(?:es)?\b/.test(text);
  if (/^(?:donde|como|necesito|quiero|me ayud\w*).{0,40}\bsoporte (?:tecnico|tecnologico)(?: (?:para|de) la plataforma)?(?: esap)?$/.test(text)) {
    return 'Abre el **Centro de Ayuda** de la plataforma y elige **Contacto → Soporte técnico de la plataforma**. Allí encontrarás la Mesa de Servicios de la OTIC. No compartas tu contraseña.';
  }
  const laborVerification = laborCertificate && /\b(?:valid\w*|verific\w*|autenticidad|qr)\b/.test(text);
  const navigation = /\b(?:donde|como|abrir|ingresar|acceder|necesito|quiero|solicito|busco|pedir|sacar|obtener|bajar|solicitar|descargar)\b|^¿?(?:consultar\b|(?:certificados? laboral(?:es)?|(?:verificacion|certificacion|certificados?) de (?:titulos?(?: academicos?)?|grados?|graduad[oa]s?))[?.!\s]*$)/.test(text);
  if (documentCode.test(text) || pensionCertificate.test(text)) return undefined;
  if (laborCertificate && /\b(?:titulos?|diplomas?|grados?|viaticos?)\b/.test(text)) {
    return 'Mencionas varios trámites. ¿Con cuál quieres empezar? Puedes escribir «certificado laboral», «verificación de títulos» o «viáticos».';
  }
  if (documentation.test(text) || validityQuestion.test(text)) return undefined;
  if (laborVerification && !/\b(?:autenticar|validar identidad|codigo de validacion|correo)\b/.test(text)) {
    return verifyCertificate();
  }
  if (workflow.test(text)) return undefined;
  if (laborCertificate) return undefined;
  if (/\b(?:(?:olvide|olvido|recuperar|recupero|no recuerdo) (?:mi |la )?(?:clave|contrasena)|no puedo (?:entrar|acceder|ingresar) a mi cuenta)\b/.test(text)) {
    return access();
  }
  const travelTopic = /\b(?:viatic\w*|comision de servicios|solicitar una comision|ya tengo una comision)\b/.test(interpretQuery(query));
  if (travelTopic) {
    if (/\b(?:requisit\w*|soport\w*|plazos?|costos?|cuanto|cuando|documentos?|segun|isolucion|quien|normas?|formatos?)\b/.test(text)) return undefined;
    const legalize = /\blegaliz(?:ar(?:las?|los?)?|o)\b|^ya tengo una comision$/.test(text);
    const request = /\bsolicit(?:ar(?:la|lo)?|o)\b|^por primera vez$/.test(text);
    if (legalize && !request) {
      return 'En **Viáticos**, abre **Legalización de Gastos**. Si ves una comisión pendiente, también puedes pulsar **Ir a Legalizar**. Selecciona la comisión, completa los datos y soportes que te solicite el formulario y pulsa **Enviar a revisión**.';
    }
    if (request && !legalize) {
      return 'Inicia sesión y abre **Viáticos**. Si tu rol lo permite, pulsa **Nueva Solicitud de Comisión** y completa los datos que pide el formulario.';
    }
    if (/^(?:y )?(?:para )?(?:los )?viaticos?$/.test(text)) return travel();
  }
  if (/^(?:un |una )?(?:certificado|constancia)$/.test(text)) {
    return '¿Necesitas un certificado laboral, verificar un título académico o consultar otro tipo de constancia?';
  }
  if (!navigation && !/\b(?:radicar|radico|interponer|presentar|poner|verificar|validar|ayud\w*|colabor\w*|horarios de atencion)\b/.test(text)) return undefined;
  if (/\b(grados?|graduad[oa]s?|titulos?|diplomas?)\b/.test(text) && /certific|verific|valid/.test(text)) {
    return titles();
  }
  if (/\bcertificados?\s*[?!.]*\s*$/.test(text)) return `¿Necesitas **${services.labor.name}**, **${services.titles.name}**, o validar un certificado que ya tienes?`;
  if (/\bviatic\w*\b|gastos de viaje|comision de servicios/.test(text)) {
    return travel();
  }
  if (/\bpta\b|plan de trabajo academico/.test(text)) {
    return workPlan();
  }
  if (/programacion academica|franjas horarias|asignacion de aulas/.test(text)) {
    return scheduling();
  }
  if (/contrasena|recuper(?:ar|o).*acceso|iniciar sesion/.test(text)) {
    return access();
  }
  if (/\bpqrsd?\b/.test(text) && /\b(?:radic\w*|interponer|presentar|poner|donde|como)\b/.test(text)
    || /\b(?:enviar|radicar|poner|presentar) una queja (?:ante|a) la esap\b/.test(text)) {
    return 'Abre [PQRSD de la ESAP](https://www.esap.edu.co/esap/organigrama/subdireccion-nacional-de-gestion-corporativa/direccion-de-atencion-al-ciudadano/pqrsd/) y sigue las indicaciones de radicación. Escribe los datos de tu solicitud únicamente en el canal oficial.';
  }
  if (/\b(?:canales y )?horarios de atencion\b/.test(text)) {
    return 'Consulta los canales y horarios en [Atención al Ciudadano de la ESAP](https://www.esap.edu.co/esap/organigrama/subdireccion-nacional-de-gestion-corporativa/direccion-de-atencion-al-ciudadano/). También puedes verlos en **Centro de Ayuda → Contacto** en la plataforma.';
  }
  if (/\b(?:inicio|iniciar|ayudar con) una solicitud de contratacion\b/.test(text)) {
    return 'Inicia sesión y abre **Contratación**. En **Procesos Contractuales**, elige **Nuevo proceso** o **Nuevo** en el celular. Esta opción solo está disponible para quienes tienen permiso para radicar.';
  }
  return undefined;
}
