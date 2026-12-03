import { AccionEscalon } from '../../types';

/**
 * Si el escalón entrega sus correcciones al pasar el trámite al siguiente.
 *
 * Solo el escalón intermedio que no puede devolver: pasar es su única manera
 * de hacer llegar lo que corrigió (los primeros de la 3.1). El que sí puede
 * devolver —el abogado revisor de la 5.6.1— aprueba sin adjuntar: si hay algo
 * que corregir, lo devuelve con sus documentos (MEJ-004 y BUG-013 de QA, 03/12).
 */
export function pasaConCorrecciones(siguiente: unknown, acciones: readonly AccionEscalon[]): boolean {
  return !!siguiente && !acciones.includes('DEVOLVER');
}

/** La pregunta cuando se pasa al siguiente escalón sin adjuntar nada. */
export const SIN_CORRECCIONES = {
  titulo: 'No adjuntaste correcciones',
  descripcion:
    'Vas a pasar al siguiente escalón sin cargar ningún archivo de corrección. Si corregiste algo y olvidaste adjuntarlo, cancela y cárgalo antes.',
  confirmar: 'Pasar sin correcciones',
} as const;
