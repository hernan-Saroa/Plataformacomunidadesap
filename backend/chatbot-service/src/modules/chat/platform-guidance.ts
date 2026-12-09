import services = require('./platform-services.json');
import { documentCode, interpretQuery } from './query-language';

const contractingManual = /\bmanual (?:de )?contratacion\b/;
const externalAuthority = /\b(?:municip\w*|alcaldia|gobernacion)\b/;
const contractingManualPage = 'https://www.esap.edu.co/esap/organigrama/direccion-nacional/oficina-de-planeacion/manual-de-contratacion-juridica/';
const manualLink = `[Manual de Contratación de la ESAP](${contractingManualPage})`;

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
  return `Puedes consultar el ${manualLink} en la página oficial de la ESAP. Allí encontrarás la resolución publicada y el histórico de resoluciones de contratación.`;
}

// El contrato de build contrasta este catálogo con la portada, rutas y formularios.
// Orientación de uso: no consulta expedientes ni ejecuta trámites.
export function platformGuidance(question: string): string | undefined {
  const manual = contractingManualNavigation(question);
  if (manual) return manual;
  const text = interpretQuery(question);
  const laborCertificate = /\b(?:certific\w*|constancias?)\b/.test(text) && /\blaboral(?:es)?\b/.test(text);
  const laborVerification = laborCertificate && /\b(?:valid\w*|verific\w*|autenticidad|qr)\b/.test(text);
  const pensionCertificate = /\b(?:cetil|pensional\w*|pensiones?|tiempo laborado)\b/.test(text);
  const navigation = /\b(?:donde|como|abrir|ingresar|acceder|necesito|quiero|solicito|busco|pedir|sacar|obtener|bajar|solicitar|descargar)\b|^¿?(?:consultar\b|(?:certificados? laboral(?:es)?|(?:verificacion|certificacion|certificados?) de (?:titulos?(?: academicos?)?|grados?|graduad[oa]s?))[?.!\s]*$)/.test(text);
  if (documentation.test(text) || documentCode.test(text) || pensionCertificate) return undefined;
  if (laborVerification && !/\b(?:autenticar|validar identidad|codigo de validacion|correo)\b/.test(text)) {
    return 'Sí. Para verificar un certificado laboral emitido por la ESAP, escanea el **código QR del certificado**. El código abre la página de verificación del documento. Si te refieres a la validación de identidad durante la solicitud, sigue las instrucciones que muestra el formulario de **Certificados Laborales**.';
  }
  if (!navigation || workflow.test(text)) return undefined;
  if (laborCertificate) {
    return `Puedes solicitarlo desde la portada, en **Servicios → ${services.labor.name}**. También puedes abrir directamente [Solicitar certificado laboral](${services.labor.path}).\n\nEn ese formulario valida tu identidad por correo y sigue los pasos para generar tu certificado. No necesitas escribir tus datos personales en este chat.`;
  }
  if (/\b(grados?|graduad[oa]s?|titulos?|diplomas?)\b/.test(text) && /certific|verific|valid/.test(text)) {
    return `En la portada abre **Servicios → ${services.titles.name}** o entra directamente a [${services.titles.name}](${services.titles.path}).\n\nAllí puedes solicitar un certificado de verificación de un título de la ESAP. Selecciona el tipo de solicitante y completa los datos del graduado y el correo de recepción en el formulario. La emisión depende de la validación de los registros; si requiere revisión, sigue las indicaciones de esa pantalla.`;
  }
  if (/\bcertificados?\s*[?!.]*\s*$/.test(text)) return `¿Necesitas **${services.labor.name}**, **${services.titles.name}**, o validar un certificado que ya tienes?`;
  if (/\bviatic\w*\b|gastos de viaje|comision de servicios/.test(text)) {
    return 'Inicia sesión y abre el módulo **Viáticos**. Desde allí puedes registrar tu solicitud o consultar la comisión que necesitas legalizar. Las opciones, soportes y aprobaciones disponibles dependen de tu rol y del estado de la solicitud.\n\n¿Quieres ubicar la solicitud de una comisión o su legalización?';
  }
  if (/\bpta\b|plan de trabajo academico/.test(text)) {
    return 'Inicia sesión y entra a **Plan de Trabajo Académico (PTA)**. Allí puedes consultar y diligenciar tu plan docente según el periodo y los permisos de tu cuenta.';
  }
  if (/programacion academica|franjas horarias|asignacion de aulas/.test(text)) {
    return 'Inicia sesión y abre **Programación Académica** para consultar las franjas horarias y la asignación de aulas que estén disponibles para tu rol.';
  }
  if (/contrasena|recuperar.*acceso|iniciar sesion/.test(text)) {
    return 'Abre **Iniciar sesión** en la portada. Si olvidaste tu contraseña, utiliza la opción de recuperación de esa pantalla y completa la validación de identidad allí.';
  }
  return undefined;
}
