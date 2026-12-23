/**
 * Qué puede hacer de verdad quien encuentra la programación bloqueada. Una concertación en
 * revisión la devuelve quien la revisa; una por aceptar vuelve si el docente reporta una
 * novedad; una aceptada no tiene marcha atrás en el módulo, y no se promete lo contrario.
 */
const EN_PALABRAS: Record<string, string> = {
  ENVIADA: 'en revisión', REVISADA: 'pendiente de aprobación', POR_ACEPTAR: 'por aceptar por el docente',
};

export const YA_EN_EL_PTA =
  'El docente ya aceptó esta programación y hace parte de su PTA; por ahora no se puede cambiar desde Programación Académica.';

export const estadoEnPalabras = (estado: string): string => EN_PALABRAS[estado] ?? estado.toLowerCase();

/** Lo mismo, dicho al propio docente en su portal. */
export function avisoAlDocente(estado: string): string {
  if (estado === 'ACEPTADA') return 'Ya aceptó esta programación y su docencia quedó aprobada; por ahora no se puede cambiar desde Programación Académica.';
  return estado === 'POR_ACEPTAR'
    ? 'Su programación está pendiente de su aceptación. Si necesita un cambio, use «Reportar novedad».'
    : `Su programación está ${estadoEnPalabras(estado)}. Si necesita un cambio, pídale a quien la revisa que la devuelva.`;
}

export function comoLiberarla(estado: string): string {
  return estado === 'POR_ACEPTAR'
    ? 'Para cambiarla, el docente debe reportar una novedad desde Mi programación.'
    : 'Para cambiarla, quien la revisa o aprueba debe usar «Devolver».';
}
