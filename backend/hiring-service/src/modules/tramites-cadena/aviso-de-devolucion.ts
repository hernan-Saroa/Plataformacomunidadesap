/**
 * El aviso de una devolución en Modificaciones, Liquidación y Cierre (MEJ-025
 * de QA, lote 9).
 *
 * Antes solo se le avisaba a quien recibía el trámite de vuelta. Ahora se
 * entera todo el que participa —el área que radicó, el abogado, el líder o
 * revisor, quienes ocupan los puestos y quienes ya decidieron en la cadena—,
 * menos quien devuelve. El aviso dice qué trámite y de qué contrato, quién lo
 * devolvió, cuándo, a quién y por qué.
 */

import type { EscalonDeTramite } from './motor';

export interface DatosDeLaDevolucion {
  tramite: 'modificación' | 'liquidación' | 'cierre';
  radicado: string;
  contrato: string | null;
  por: string;
  at: Date;
  /** A dónde volvió: «al área radicadora», «a quien elabora la minuta», un escalón. */
  aQuien: string;
  motivo: string | null;
}

/** Fecha y hora en Bogotá, como se leen en los avisos: «21/12/2026, 03:45 p. m.». */
export function momentoEnBogota(at: Date): string {
  return at.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const GRAMATICA = {
  'modificación': { titulo: 'Modificación devuelta', con: 'la modificación' },
  'liquidación': { titulo: 'Liquidación devuelta', con: 'la liquidación' },
  cierre: { titulo: 'Cierre devuelto', con: 'el cierre' },
} as const;

export function avisoDeDevolucion(d: DatosDeLaDevolucion): { titulo: string; mensaje: string } {
  const g = GRAMATICA[d.tramite];
  const contrato = d.contrato ? ` (contrato ${d.contrato})` : '';
  return {
    titulo: `${g.titulo} · ${d.radicado}`,
    mensaje:
      `${d.radicado}${contrato}: ${d.por} devolvió ${g.con} ${d.aQuien} el ${momentoEnBogota(d.at)}.` +
      (d.motivo?.trim() ? ` Motivo: ${d.motivo.trim()}` : ''),
  };
}

/** Quienes decidieron en alguna ronda del trámite. */
export function quienesDecidieron(rondas: { escalones: EscalonDeTramite[] | null }[]): string[] {
  return rondas.flatMap((r) => (r.escalones ?? []).flatMap((e) => (e.decisiones ?? []).map((d) => d.porId)))
    .filter((id): id is string => !!id);
}

/** Todos los que participan, una vez cada uno y sin quien devuelve. */
export function destinatariosDeDevolucion(cuentas: (string | null | undefined)[], quienDevuelve: string): string[] {
  return [...new Set(cuentas.filter((c): c is string => !!c && c !== quienDevuelve))];
}
