import type { PlazoDelContrato } from '../../types';

/**
 * Fechas de los paneles de actividad.
 *
 * Estaban dentro de PanelPublicacionPliego, y la etapa 5 pasó a tener tres
 * paneles que muestran las mismas fechas con las mismas trampas. Se escriben
 * una vez para que la conversión no se resuelva distinto en cada uno.
 */

/**
 * Un plazo en días dicho también en meses, como referencia: «aproximadamente 3 meses».
 *
 * Un plazo de 120 días se entendía mal (AJU-002 de QA, 14/11). Los días siguen
 * siendo el valor que cuenta; esto es solo la lectura. Meses de 30 días y
 * redondeo a medio mes: por debajo de un mes no se dice nada, porque «0,5
 * meses» no aclara más que «15 días».
 */
export function plazoEnMeses(dias: unknown): string | null {
  const n = Number(dias);
  if (!Number.isFinite(n) || n < 30) return null;
  const meses = Math.round((n / 30) * 2) / 2;
  const texto = meses.toLocaleString('es-CO', { maximumFractionDigits: 1 });
  return `aproximadamente ${texto} ${meses === 1 ? 'mes' : 'meses'}`;
}

/**
 * El último día de ejecución de un plazo contado desde `inicio` (170, MEJ-016).
 *
 * Las mismas reglas que el servidor (`finPropuesto`): el día de inicio cuenta;
 * seis meses desde el 15 de marzo terminan el 14 de septiembre, y si el mes de
 * llegada no tiene ese día, el último del mes. Con fecha cierta, esa.
 */
export function ultimoDiaDeEjecucion(inicio: string, plazo: PlazoDelContrato | null | undefined): string | null {
  if (!plazo || !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return null;
  if (plazo.fechaFin) return plazo.fechaFin;
  const d = new Date(`${inicio}T00:00:00Z`);
  const aYmd = (x: Date) => x.toISOString().slice(0, 10);
  if (plazo.unidad && plazo.unidad !== 'DIAS' && plazo.cantidad) {
    const meses = plazo.unidad === 'MESES' ? plazo.cantidad : plazo.cantidad * 12;
    const dia = d.getUTCDate();
    const destino = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + meses, 1));
    const ultimo = new Date(Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0)).getUTCDate();
    destino.setUTCDate(dia > ultimo ? ultimo : dia - 1);
    return aYmd(destino);
  }
  const dias = plazo.unidad === 'DIAS' && plazo.cantidad ? plazo.cantidad : plazo.dias;
  if (!dias || dias <= 0) return null;
  d.setUTCDate(d.getUTCDate() + dias - 1);
  return aYmd(d);
}

/** Los campos del estudio previo que son un plazo en días (AJU-002). */
export const CAMPOS_PLAZO_EN_DIAS = ['plazo_ejecucion_dias'];

/**
 * Fecha `YYYY-MM-DD` en texto legible.
 *
 * Se formatea en UTC a propósito: `new Date('2026-09-21')` se interpreta como
 * medianoche UTC, y mostrarla en la zona de Bogotá la correría al día anterior.
 * En un plazo legal, un día de diferencia es el error que importa.
 */
export function fechaLarga(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('es-CO', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Marca de tiempo completa (ISO) en la zona en la que corren los términos.
 *
 * A diferencia de `fechaLarga`, aquí el instante sí es un instante: se formatea
 * en Bogotá porque es la hora a la que la entidad hizo lo que hizo.
 */
export function momento(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CO', {
    timeZone: 'America/Bogota',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Instante con hora, en Bogotá.
 *
 * En la etapa 6 la hora no es un detalle: la recepción de ofertas cierra a una
 * hora concreta, y de ella depende si la oferta radicada esa misma mañana entró
 * en término. `momento` se queda en el día porque en la etapa 5 basta.
 */
export function momentoConHora(iso: string): string {
  return new Date(iso).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Hoy en Bogotá, en `YYYY-MM-DD`: el valor por defecto de los campos de fecha. */
export function hoyEnBogota(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

/**
 * La hora de un instante, en Bogotá y en `HH:MM`.
 *
 * Es lo que necesita un `<input type="time">` para precargarse: el campo no
 * entiende ISO y, si se le pasa la hora del navegador, un gestor conectado
 * desde otra zona vería una hora distinta de la que el expediente guarda.
 */
export function horaEnBogota(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
  });
}
