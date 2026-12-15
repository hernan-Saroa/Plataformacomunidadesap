import { normalizePolicyText } from './query-language';

// Cada proceso mezcla las variantes revisadas una vez y las recorre en orden
// circular. Solo conserva un índice, nunca consultas, identidades ni conversaciones.
export function alternatives(first: string, second: string, ...rest: string[]): () => string {
  const options = [first, second, ...rest];
  for (let i = options.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [options[i], options[other]] = [options[other], options[i]];
  }
  let next = 0;
  return () => {
    const text = options[next];
    next = (next + 1) % options.length;
    return text;
  };
}

const greet = alternatives(
  '¡Hola! ¿Qué necesitas hacer en la ESAP? Puedo guiarte paso a paso o ayudarte a encontrar un documento.',
  '¡Hola! Cuéntame qué trámite o servicio de la ESAP buscas y te ayudo a ubicarlo.',
  '¡Hola! ¿Buscas un documento o necesitas ayuda con algún trámite de la ESAP?',
);
const thanks = alternatives(
  '¡Con gusto! Si te queda alguna duda, puedes preguntarme aquí.',
  '¡De nada! ¿Hay algún paso que quieras revisar?',
  '¡Con mucho gusto!',
);

export function socialReply(question: string): string | undefined {
  const text = normalizePolicyText(question).replace(/[¡!¿?,.]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(?:hola |buenas )?(?:muchas )?gracias$/.test(text)) return thanks();
  if (/^(?:hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches)$/.test(text)) return greet();
}

export function requestsRephrasing(question: string): boolean {
  const text = normalizePolicyText(question).replace(/^[¿¡\s]+|[?.!,\s]+$/g, '');
  return /^(?:no (?:lo )?entendi|no (?:lo )?entiendo|no me quedo claro|(?:me lo )?puedes (?:explicar|repetir)(?: de otra forma| mas (?:facil|simple|claro))?|explica(?:me|melo) (?:de otra forma|mas (?:facil|simple|claro))|en otras palabras|mas (?:facil|simple|claro))(?:,? por favor)?$/.test(text);
}
