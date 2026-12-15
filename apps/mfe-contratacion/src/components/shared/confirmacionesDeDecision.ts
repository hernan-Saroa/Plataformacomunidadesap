import type { PeticionDialogo } from './useDialogo';

/**
 * Lo que se pregunta antes de una acción que cambia el estado del proceso
 * (AJU-009 de QA, 01/12, EFDS-1184).
 *
 * Cada confirmación dice dos cosas: qué se va a hacer y qué pasa después en el
 * flujo —quién la recibe, qué queda bloqueado, si tiene vuelta atrás—. Cancelar
 * no toca nada; confirmar la ejecuta una sola vez, porque el diálogo resuelve
 * una única respuesta y el botón de la acción queda apagado mientras guarda.
 *
 * Funciones puras para probar los textos sin montar la pantalla.
 */
type Confirmacion = Omit<PeticionDialogo, 'campos'>;

/** Aprobar en un escalón intermedio: pasa al siguiente y no cierra nada. */
export function confirmarPaso(numeral: string, siguiente: { orden: number; nombre: string }): Confirmacion {
  return {
    titulo: `¿Aprobar la actividad ${numeral} en tu escalón?`,
    descripcion:
      `Pasa al escalón ${siguiente.orden}: ${siguiente.nombre}, que la revisa a continuación. ` +
      'Tu decisión queda en el historial con tu nombre y ya no podrás cambiarla.',
    confirmar: 'Sí, aprobar y pasar',
  };
}

/** La aprobación definitiva: cierra la actividad y el flujo sigue. */
export function confirmarAprobacion(numeral: string, pasaA?: string | null): Confirmacion {
  return {
    titulo: `¿Aprobar la actividad ${numeral}?`,
    descripcion:
      `La actividad queda aprobada y cerrada: ya no se podrá editar${
        pasaA ? ` y el flujo sigue con ${pasaA}` : ' y el flujo sigue con la siguiente'
      }. Para cambiarla después habría que reabrirla.`,
    confirmar: 'Sí, aprobar',
  };
}

/**
 * Devolver: a quien la envió (la revisión termina y empieza de nuevo al
 * reenviarla) o a un escalón anterior (la revisión sigue).
 */
export function confirmarDevolucion(numeral: string, aEscalon: string | null): Confirmacion {
  return {
    titulo: `¿Devolver la actividad ${numeral}?`,
    descripcion: aEscalon
      ? `Vuelve a ${aEscalon} para que la corrija o la decida de nuevo. La revisión sigue abierta.`
      : 'Vuelve a quien la envió, con tus observaciones, para que la corrija. La aprobación se detiene y, al reenviarla, la revisión empieza otra vez.',
    confirmar: 'Sí, devolver',
  };
}

/** Negar: termina el proceso. Es la única de las tres sin vuelta atrás. */
export function confirmarNegativa(numeral: string): Confirmacion {
  return {
    titulo: `¿Negar la actividad ${numeral}?`,
    descripcion:
      'El proceso termina con esta decisión: quien la envió no podrá volver a enviarla y no hay nada que corregir.',
    confirmar: 'Sí, negar',
    tono: 'peligro',
    alerta: { titulo: 'No tiene vuelta atrás', texto: 'Negar no es devolver. Si hay algo que corregir, devuélvela.' },
  };
}

/** Retirar de aprobación lo que uno mismo envió. */
export function confirmarRetiro(numeral: string): Confirmacion {
  return {
    titulo: `¿Retirar la actividad ${numeral} de aprobación?`,
    descripcion:
      'Vuelve a borrador con tu trabajo intacto y quien la iba a revisar deja de verla. Tendrás que volver a enviarla.',
    confirmar: 'Sí, retirar',
  };
}

/** Terminar un plazo antes de tiempo. */
export function confirmarTerminarPlazo(termino: string): Confirmacion {
  return {
    titulo: `¿Terminar ${termino.charAt(0).toLowerCase()}${termino.slice(1)} hoy?`,
    descripcion:
      'El plazo deja de correr y se habilita lo que sigue en el flujo. Lo que llegue después ya no cuenta dentro del término.',
    confirmar: 'Sí, terminar el plazo',
    tono: 'peligro',
  };
}

/** Dar por cumplida una actividad de observaciones que no recibió ninguna. */
export function confirmarCierreSinObservaciones(): Confirmacion {
  return {
    titulo: '¿Dar por cumplida la actividad sin observaciones?',
    descripcion:
      'Queda cerrada sin observaciones y el flujo sigue: ya no se podrán registrar ni responder observaciones en ella.',
    confirmar: 'Sí, darla por cumplida',
  };
}

/** Anular un registro ya hecho para volver a registrarlo. */
export function confirmarAnulacion(que: string, consecuencia: string): Confirmacion {
  return {
    titulo: `¿Anular ${que}?`,
    descripcion: `${consecuencia} El registro anulado se conserva en el expediente con tu motivo.`,
    confirmar: 'Sí, anular',
    tono: 'peligro',
  };
}
