/**
 * Plazo para presentar el plan de mejoramiento después del informe final: 30 días calendario
 * salvo que la OCI fije otro entre 15 y 90 al notificarlo (EFDS-2518).
 */
export const PLAZO_PLAN_POR_DEFECTO = 30;
export function plazoPlanMejoramiento(valor: unknown): number {
  const dias = Number.parseInt(String(valor ?? ''), 10);
  return Number.isInteger(dias) && dias >= 15 && dias <= 90 ? dias : PLAZO_PLAN_POR_DEFECTO;
}

/** Fecha límite del plan: hoy en Colombia más los días calendario, como DD/MM/AAAA. */
export function fechaLimitePlanMejoramiento(dias: number, desde: Date = new Date()): string {
  const [anio, mes, dia] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(desde)
    .split('-')
    .map(Number);
  const limite = new Date(Date.UTC(anio, mes - 1, dia + dias));
  const dd = String(limite.getUTCDate()).padStart(2, '0');
  const mm = String(limite.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${limite.getUTCFullYear()}`;
}
