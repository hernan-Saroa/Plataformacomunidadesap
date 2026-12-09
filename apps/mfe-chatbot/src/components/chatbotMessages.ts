import { chatbotProcesses, type ChatbotProcess } from './chatbotProcesses';

export const defaultMessages = {
  saludo: '¡Hola! Soy el asistente virtual de la ESAP',
  guiaInicio: 'Elige un proceso para ver preguntas frecuentes o escribe tu propia consulta.',
  tituloMenu: 'Procesos institucionales',
  guiaPreguntas: 'Elige una pregunta para editarla o escribe la tuya.',
  placeholderConsulta: 'Escribe tu consulta…',
  despedida: 'Gracias por consultar el asistente virtual de la ESAP. ¡Hasta pronto!',
};

type MessageField = { key: string; label: string; max: number; initial: string; multiline?: boolean; process?: ChatbotProcess };
type MessageGroup = {
  id: 'welcome' | 'menu' | 'processes';
  label: string;
  description: string;
  fields: MessageField[];
  initiallyOpen?: boolean;
};

export const messageGroups: MessageGroup[] = [
  { id: 'welcome', label: 'Saludo y despedida', description: 'Textos de apertura y cierre de la conversación.', initiallyOpen: true, fields: [
    { key: 'saludo', label: 'Saludo', max: 120, initial: defaultMessages.saludo, multiline: true },
    { key: 'despedida', label: 'Despedida', max: 300, initial: defaultMessages.despedida, multiline: true },
  ] },
  { id: 'menu', label: 'Menú y textos guía', description: 'Encabezados e indicaciones para orientar la consulta.', fields: [
    { key: 'tituloMenu', label: 'Título del menú', max: 80, initial: defaultMessages.tituloMenu },
    { key: 'guiaInicio', label: 'Guía de inicio', max: 300, initial: defaultMessages.guiaInicio, multiline: true },
    { key: 'guiaPreguntas', label: 'Guía de preguntas frecuentes', max: 300, initial: defaultMessages.guiaPreguntas, multiline: true },
    { key: 'placeholderConsulta', label: 'Texto del campo de consulta', max: 100, initial: defaultMessages.placeholderConsulta },
  ] },
  { id: 'processes', label: 'Nombres de los procesos', description: 'Nombres que aparecen en las opciones del menú.', fields: chatbotProcesses.map(process => ({
    key: `proceso.${process.id}`, label: process.name, max: 80, initial: process.name, process,
  })) },
];
