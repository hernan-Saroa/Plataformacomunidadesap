import { alternatives } from './conversation-voice';
import services = require('./platform-services.json');
import { documentCode, interpretQuery, normalizePolicyText } from './query-language';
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
const pensionCertificate = /\b(?:cetil|pensional\w*|pensiones?|tiempo laborado)\b/;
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
export const asksForSource = (question: string) => /\b(?:fuentes?|enlaces?|link|soporte documental|documento de soporte)\b/.test(interpretQuery(question));
export const laborSourceUnavailable = `No pude confirmar el enlace directo. Puedes buscar “Solicitud de Constancias Laborales” en ${isolucionPortal}.`;

// La clasificación no consume una variante cuando solo se calculan las sugerencias.
export function laborIntent(question: string, query = question): (() => string) | undefined {
  const topic = interpretQuery(query);
  if (!/\bcertificado laboral\b/.test(topic) || pensionCertificate.test(topic) || documentCode.test(topic)
    || workflow.test(topic) || /\b(?:objetivos?|alcance|normas?|normativa|manual|procedimientos?|formatos?|instructivos?|etapas?|fases?|politicas?|segun|qr|autenticidad|titulos?|viaticos?|grados?)\b/.test(topic)) return undefined;
  const text = interpretQuery(question);
  if (asksForSource(question)) return laborReference;
  if (/\bisolucion\b/.test(topic)) return undefined;
  if (/\b(?:soportes?(?! tecnico)|adjunt\w*|anex\w*|subir archivos|subir documentos)\b/.test(normalizePolicyText(question))) return attachments;
  if (/\b(?:requisitos?|que necesito|que se necesita|que me piden|quien(?:es)? puede(?:n)? solicitar(?:lo)?)\b/.test(text)) return requirements;
  if (/\b(?:plazos?|cuanto (?:tiempo|tarda|demora|se demora)|cuando (?:lo |me )?(?:recibo|llega))\b/.test(text)) return delivery;
  if (/\b(?:no (?:me )?(?:llega|llego|recibi)|expiro|vencio|reenviar)\b/.test(text) && /\b(?:codigo|correo)\b/.test(text)) return emailHelp;
  if (documentation.test(text) || (/\b(?:valid\w*|verific\w*)\b/.test(text) && !/identidad|correo|codigo de validacion/.test(text))) return undefined;
  if (/\b(?:donde|como|abrir|ingresar|acceder|necesito|quiero|solicito|busco|pedir|sacar|obtener|bajar|solicitar|descargar|pasos|explicame mas)\b|^¿?(?:consultar\b|certificado laboral[?.!\s]*$)/.test(text)) return laborSteps;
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
  return labor ?? otherPlatformGuidance(question);
}

export function otherPlatformGuidance(question: string): string | undefined {
  const manual = contractingManualNavigation(question);
  if (manual) return manual;
  const text = interpretQuery(question);
  const laborCertificate = /\b(?:certific\w*|constancias?)\b/.test(text) && /\blaboral(?:es)?\b/.test(text);
  const laborVerification = laborCertificate && /\b(?:valid\w*|verific\w*|autenticidad|qr)\b/.test(text);
  const navigation = /\b(?:donde|como|abrir|ingresar|acceder|necesito|quiero|solicito|busco|pedir|sacar|obtener|bajar|solicitar|descargar)\b|^¿?(?:consultar\b|(?:certificados? laboral(?:es)?|(?:verificacion|certificacion|certificados?) de (?:titulos?(?: academicos?)?|grados?|graduad[oa]s?))[?.!\s]*$)/.test(text);
  if (documentation.test(text) || documentCode.test(text) || pensionCertificate.test(text)) return undefined;
  if (laborVerification && !/\b(?:autenticar|validar identidad|codigo de validacion|correo)\b/.test(text)) {
    return verifyCertificate();
  }
  if (!navigation || workflow.test(text)) return undefined;
  if (laborCertificate) return undefined;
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
  if (/contrasena|recuperar.*acceso|iniciar sesion/.test(text)) {
    return access();
  }
  return undefined;
}
