import { contractingManualReference, platformGuidance } from './platform-guidance';
import services = require('./platform-services.json');
import { contentPolicy, isScopeClarification } from './content-policy';
import { documentCode, interpretQuery, pensionCertificate, validityQuestion } from './query-language';
import { socialReply } from './conversation-voice';
import { isolucionPortal } from '../knowledge/source-citation';

// Pistas de búsqueda revisadas para el menú. No se incorporan palabras libres del usuario
// a los enlaces ni se presenta un término de búsqueda como evidencia documental.
const documentTopics = [
  'identidad visual', 'plan estratégico institucional', 'plan de acción institucional',
  'mapa de procesos', 'tablas de retención documental', 'plan anual de auditoría',
  'acciones de mejora', 'mantenimiento para una sede', 'almacén e inventarios',
  'vacaciones o licencias', 'ejecución presupuestal', 'cooperación internacional',
  'concepto jurídico', 'asistencia técnica',
];
const portalTopics = [
  'bienestar', 'canales oficiales de comunicación', 'movilidad académica internacional',
  'normograma', 'convocatorias de investigación', 'semillero de investigación',
  'cursos de capacitación', 'biblioteca', 'campus virtual',
];
const menuTopics = [...documentTopics, ...portalTopics].map(label => ({
  label, text: interpretQuery(label), document: documentTopics.includes(label),
}));

export function menuSearchHelp(question: string): string | undefined {
  const text = interpretQuery(question);
  if (documentCode.test(text)) return undefined;
  if (/\bcertificado laboral\b/.test(text)) {
    if (pensionCertificate.test(text)) return 'Para una certificación con fines de pensión, confirma con Talento Humano qué documento necesitas. No pude verificar los requisitos de ese trámite en Isolución.';
    if (validityQuestion.test(text)) return 'No pude confirmar la vigencia del certificado laboral. Consulta con la entidad que lo solicita qué antigüedad admite desde la fecha de expedición.';
  }
  if (/\b(?:viaticos?|comision de servicios|ya tengo una comision)\b/.test(text) && /\b(?:requisitos?|soportes?|plazos?|adjuntar|que necesito|cuanto cuesta|costos?)\b/.test(text)) {
    return 'No tengo un documento verificado que confirme ese detalle. En **Viáticos**, abre tu solicitud y revisa las indicaciones para su estado y tu rol. Si vas a legalizarla, consulta **Legalización de Gastos** para ver los soportes que pide el formulario.';
  }
  if (/\b(?:certificados?|constancias?) de (?:estudios|notas)\b/.test(text)) {
    return 'No tengo un procedimiento verificado para expedir ese certificado académico. Consulta en **Centro de Ayuda → Contacto** el canal de Atención al Ciudadano y especifica si necesitas una constancia de estudios o un certificado de notas.';
  }
  const topic = menuTopics.find(item => text.includes(item.text));
  if (!topic) return undefined;
  return topic.document
    ? `No tengo un documento verificado para responderte. En ${isolucionPortal} puedes buscar **${topic.label}** o usar el código del documento si lo conoces.`
    : `Para consultar **${topic.label}**, busca ese tema en el [portal de la ESAP](https://www.esap.edu.co/). Por ahora no puedo confirmar los detalles desde el chat.`;
}

export function institutionalGuidance(pregunta: string, contexto: string, query = pregunta): string {
    const policy = contentPolicy(pregunta);
    if (policy) return query !== pregunta && isScopeClarification(policy)
      ? menuSearchHelp(query) ?? policy.contenido : policy.contenido;
    const social = socialReply(pregunta);
    if (social) return social;
    const navigation = platformGuidance(pregunta);
    if (navigation) return navigation;
    const manual = contractingManualReference(pregunta);
    if (manual) return manual;
    const help = menuSearchHelp(query);
    if (help) return help;
    const p = interpretQuery(pregunta);

    if (/\bviaticos?\b|\bgastos de viaje\b|\bcomision(?:es)?\b/.test(p)) {
      return 'Para solicitar o legalizar viáticos, ingresa al módulo de **Viáticos** con tu cuenta. Sigue los campos, soportes y validaciones que indique el formulario disponible para tu rol.';
    }

    if (/\b(?:grados?|titulos?|diplomas?|actas?|graduad[oa]s?)\b/.test(p)) {
      return `Para consultar la verificación de un título de la ESAP, abre el servicio **${services.titles.name}**: [Abrir servicio](${services.titles.path}). Sigue las validaciones del formulario; la disponibilidad del certificado depende de los registros del servicio.`;
    }

    if (/certific|constancia/.test(p) && /\blabor\w*\b/.test(p)) {
      return `Para solicitar tu certificado laboral, abre el servicio **${services.labor.name}**: [Abrir servicio](${services.labor.path}). Sigue sus pasos de identificación y validación. La disponibilidad del documento depende de tus registros y del resultado de esa validación.`;
    }

    if (/\bcertific\w*\b|\bconstancia\b/.test(p)) {
      return `¿Necesitas **${services.labor.name}**, **${services.titles.name}** u otro documento institucional? Indica qué certificado o constancia buscas para orientarte con información verificada.`;
    }

    if (/\bpta\b|\bplan de trabajo\b|\bdocentes?\b/.test(p)) {
      return 'El módulo **Plan de Trabajo Académico (PTA)** permite a los docentes estructurar su carga lectiva, investigación y extensión. Si requieres registrar o aprobar horas, accede a la sección correspondiente de PTA según tu rol.';
    }

    if (/\bdisciplinari[oa]s?\b/.test(p)) {
      return 'El módulo de **Control Interno Disciplinario** tiene acceso restringido según los permisos de tu cuenta. Para confirmar pasos, requisitos o plazos necesito documentación institucional verificada. El chat no consulta expedientes personales.';
    }

    if (/\b(?:horarios? (?:de clase|academic\w*)|programacion academica|aulas?)\b/.test(p)) {
      return 'La gestión de franjas horarias, asignaturas y asignación de aulas se encuentra en el módulo **Programación Académica**.';
    }

    return 'Puedo orientarte sobre los módulos, trámites y documentos de ESAP. Indica qué gestión necesitas realizar o consulta con la mesa de ayuda institucional. Si falta información verificada, no puedo confirmar pasos o requisitos.';
  }
