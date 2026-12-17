import { dedicacionCodeOf } from './rund-dedicacion';

export type ClaseDocente = 'PLANTA' | 'CATEDRA';

export const CLASES_DOCENTE: readonly ClaseDocente[] = ['PLANTA', 'CATEDRA'];
export const HORAS_PTA_PLANTA = [720, 800] as const;

export function claseDesdeDedicacionYHoras(dedicacion: unknown, horas: unknown): ClaseDocente {
  const valor = typeof horas === 'number' ? horas : Number(String(horas ?? '').trim().replace(',', '.'));
  return dedicacionCodeOf(dedicacion) === 'TC' && HORAS_PTA_PLANTA.some(horasPlanta => horasPlanta === valor)
    ? 'PLANTA' : 'CATEDRA';
}

/** Valor normalizado de la clase si es una de las dos admitidas; null en cualquier otro caso. */
export function normalizarClaseDocente(valor: unknown): ClaseDocente | null {
  const clave = String(valor ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
  return clave === 'PLANTA' || clave === 'CATEDRA' ? clave : null;
}

/** Usa la clase de la proyección si está disponible. */
export function resolverClaseDocente(guardada: unknown, horas?: unknown, dedicacion?: unknown): ClaseDocente | null {
  const clase = normalizarClaseDocente(guardada);
  if (clase) return clase;
  if (horas === null || horas === undefined || String(horas).trim() === '') return null;
  return claseDesdeDedicacionYHoras(dedicacion, horas);
}
