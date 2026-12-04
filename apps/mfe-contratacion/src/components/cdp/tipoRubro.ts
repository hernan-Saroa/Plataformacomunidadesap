/**
 * Tipo de rubro presupuestal (AJU-004 de QA, 01/12). La misma regla que el
 * backend (`modules/cdp/tipo-rubro.ts`): el primer carácter del código dice el
 * tipo —C proyecto de inversión, A rubro de funcionamiento— y con otro prefijo
 * se elige y se justifica, nunca se supone.
 */
export const TIPOS_RUBRO = {
  INVERSION: 'Proyecto de inversión',
  FUNCIONAMIENTO: 'Rubro de funcionamiento',
  SERVICIO_DEUDA: 'Servicio de la deuda pública',
  OTRO: 'Otro',
} as const;

export type TipoRubro = keyof typeof TIPOS_RUBRO;

const PREFIJOS: Record<string, TipoRubro> = { C: 'INVERSION', A: 'FUNCIONAMIENTO' };

export const MINIMO_JUSTIFICACION_RUBRO = 10;

export function tipoPorPrefijo(rubro: string | null | undefined): TipoRubro | null {
  return PREFIJOS[rubro?.trim().charAt(0).toUpperCase() ?? ''] ?? null;
}

/** Si el tipo queda resuelto: deducido, o elegido y justificado. */
export function tipoRubroCompleto(rubro: string, elegido: TipoRubro | '', justificacion: string): boolean {
  if (!rubro.trim()) return false;
  if (tipoPorPrefijo(rubro)) return true;
  return !!elegido && justificacion.trim().length >= MINIMO_JUSTIFICACION_RUBRO;
}

/** Lo que se envía al guardar: con prefijo conocido no hace falta nada más. */
export function datosTipoRubro(rubro: string, elegido: TipoRubro | '', justificacion: string) {
  if (tipoPorPrefijo(rubro) || !elegido) return {};
  return { tipoRubro: elegido, justificacionTipoRubro: justificacion.trim() };
}

/** «Proyecto de inversión», o nada si el CDP es de antes de la 160 y no lo tiene. */
export function rotuloTipoRubro(tipo: TipoRubro | null | undefined): string | null {
  return tipo ? TIPOS_RUBRO[tipo] : null;
}
