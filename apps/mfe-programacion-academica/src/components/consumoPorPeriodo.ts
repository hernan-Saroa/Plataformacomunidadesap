import type { AcumuladoDocente, ConsumoPorOferta, ConsumoPorPeriodo } from '../services/api/catalogoApi';

/**
 * EFDS-1375 — el tope es POR PERIODO: las ofertas regular y virtual del mismo periodo suman
 * juntas, y cada semestre o interperiodo tiene su propio tope. El Portal Docente muestra el
 * consumo de UN periodo, la misma cifra que valida el servidor, nunca la suma de periodos.
 *
 * El servidor ya envía `porPeriodo`. Si responde una versión anterior sin ese campo, se
 * agrupa `porOferta` con la misma clave (`idPeriodo`), para no volver a sumar periodos.
 */
export function periodosDelAcumulado(acumulado: AcumuladoDocente | null): ConsumoPorPeriodo[] {
  if (!acumulado) return [];
  if (Array.isArray(acumulado.porPeriodo)) return acumulado.porPeriodo;
  const tope = Number(acumulado.tope) || 0;
  const porId = new Map<string, ConsumoPorPeriodo>();
  for (const o of acumulado.porOferta ?? []) {
    const clave = o.idPeriodo ?? '';
    const actual = porId.get(clave)
      ?? { idPeriodo: o.idPeriodo, periodo: o.periodo, horas: 0, tope, disponible: tope, excedido: false, ofertas: [] as ConsumoPorOferta[] };
    actual.horas = redondear(actual.horas + Number(o.horas));
    actual.disponible = redondear(tope - actual.horas);
    actual.excedido = actual.horas > tope;
    actual.ofertas.push(o);
    porId.set(clave, actual);
  }
  return [...porId.values()].sort((a, b) => String(a.periodo ?? '').localeCompare(String(b.periodo ?? '')));
}

/**
 * Periodo a mostrar: el que el docente eligió si sigue existiendo (p. ej. tras una
 * reasignación que lo deja sin docencia allí, se cambia); si no, el más reciente.
 */
export function elegirPeriodo(periodos: readonly ConsumoPorPeriodo[], elegido: string | null): string | null {
  if (elegido !== null && periodos.some((p) => (p.idPeriodo ?? '') === elegido)) return elegido;
  const ultimo = periodos[periodos.length - 1];
  return ultimo ? ultimo.idPeriodo ?? '' : null;
}

const NOMBRE_OFERTA: Record<string, string> = {
  periodo_regular: 'Regular',
  regular: 'Regular',
  creditos_virtual: 'Créditos virtuales',
  interperiodo: 'Interperiodo',
};

/** «Regular 40 h · Créditos virtuales 20 h»: las ofertas que suman en el periodo. */
export function detalleDeOfertas(periodo: ConsumoPorPeriodo): string {
  const porOferta = new Map<string, number>();
  for (const o of periodo.ofertas) {
    const nombre = NOMBRE_OFERTA[o.tipoOferta ?? ''] ?? (o.tipoOferta || 'Sin oferta');
    porOferta.set(nombre, redondear((porOferta.get(nombre) ?? 0) + Number(o.horas)));
  }
  return [...porOferta.entries()].map(([nombre, horas]) => `${nombre} ${horas} h`).join(' · ');
}

/** «Docencia 64 h · Investigación 90 h · Extensión 30 h», o vacío si solo hay docencia (EFDS-1373). */
export function detalleDeComprometidas(periodo: ConsumoPorPeriodo): string {
  const c = periodo.comprometidas;
  if (!c || !(c.investigacion > 0 || c.extension > 0)) return '';
  return [`Docencia ${periodo.docencia ?? 0} h`,
    c.investigacion > 0 && `Investigación ${c.investigacion} h`,
    c.extension > 0 && `Extensión ${c.extension} h`].filter(Boolean).join(' · ');
}

/** Lo que el docente propuso en su PTA y aún no se aprueba: se informa, no consume. */
export function avisoEnTramite(enTramite: number | undefined): string {
  return Number(enTramite) > 0 ? `${enTramite} h de investigación y extensión en trámite en el PTA: aún no consumen el tope.` : '';
}

function redondear(n: number): number {
  return Math.round(n * 10) / 10;
}
