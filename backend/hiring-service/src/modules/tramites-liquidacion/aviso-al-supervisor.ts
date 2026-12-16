/**
 * Cuándo se le recuerda al supervisor que inicie la liquidación (158, Nota 2
 * del documento de flujos), sin base de datos.
 */

/** La fecha `meses` meses después, con el último día del mes si no existe (31 de enero + 1 = 28/29 de febrero). */
export function sumarMeses(fecha: string, meses: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const total = a * 12 + (m - 1) + meses;
  const anio = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${anio}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

/**
 * Qué aviso al supervisor le toca hoy a un contrato terminado, o `null`.
 *
 * El 0 sale el mismo día de la terminación (AJUSTE-007 de QA, 30/11): que
 * radique los soportes para iniciar la liquidación. Después, uno cada
 * `cadaMeses` —mensual por defecto desde la 172— mientras no pase de
 * `hastaMeses`. Devuelve el último que ya se cumplió: si el cron no corrió
 * unos días, el aviso sale igual —una sola vez, porque se anota—.
 */
export function avisoQueToca(
  termino: string,
  hoy: string,
  cadaMeses: number,
  hastaMeses: number,
): { numero: number; desde: string } | null {
  if (cadaMeses < 1 || hoy < termino) return null;
  let numero = 0;
  while ((numero + 1) * cadaMeses <= hastaMeses && sumarMeses(termino, (numero + 1) * cadaMeses) <= hoy) numero++;
  return { numero, desde: numero ? sumarMeses(termino, numero * cadaMeses) : termino };
}
