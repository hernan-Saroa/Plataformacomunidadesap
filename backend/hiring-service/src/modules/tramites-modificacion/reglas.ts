/**
 * Las reglas del trámite de modificaciones (150), sin base de datos.
 *
 * Son funciones puras porque deciden cosas que no fallan ruidosamente: qué
 * documentos se exigen y qué cambios pueden ir juntos. Las cadenas van por el
 * motor de los trámites (157, tramites-cadena/motor).
 */

import type { EstadoContrato } from '../../entities/contrato.entity';
import type { TipoModificacion } from '../../entities/modificacion-contrato.entity';
import type { EstadoTramiteModificacion } from '../../entities/tramite-modificacion.entity';
import { porQueNoAdmiteTipo, SituacionDelContrato } from '../modificaciones/reglas-por-tipo';

import type { AlcanceContratoPasado } from '../../entities/documento-requerido.entity';
import { seLePide } from './contrato-pasado';

export const EFECTOS: TipoModificacion[] = [
  'ADICION',
  'PRORROGA',
  'CESION',
  'ACLARATORIO',
  'SUSPENSION',
  'REANUDACION',
  'TERMINACION_ANTICIPADA',
  'OTRO',
];

/** Estados en que el trámite ya no se mueve. */
export const ESTADOS_FINALES: EstadoTramiteModificacion[] = ['RECIBIDA', 'NO_VALIDA', 'PUBLICADA', 'DESISTIDA', 'NEGADA'];

export const NOMBRE_ESTADO: Record<EstadoTramiteModificacion, string> = {
  RADICADA: 'Radicada',
  RECIBIDA: 'Recibida por Contratación',
  NO_VALIDA: 'Proceso no válido',
  EN_REVISION: 'En revisión',
  DEVUELTA: 'Devuelta al área',
  MINUTA: 'Elaborando la minuta',
  EN_VISTO_BUENO: 'En visto bueno',
  EN_FIRMA: 'En firma',
  PERFECCIONADA: 'Perfeccionada',
  PUBLICADA: 'Publicada en SECOP',
  DESISTIDA: 'Desistida',
  NEGADA: 'Negada',
};

// --------------------------------------------------------------- tipos --

export interface TipoParaCombinar {
  codigo: string;
  nombre: string;
  efecto: TipoModificacion;
  vaSola: boolean;
}

/**
 * Por qué estos tipos no pueden ir en la misma modificación, o `null`.
 *
 * Varios cambios caben en una sola minuta —adicionar y prorrogar es lo más
 * común—, pero suspender, reanudar y terminar van solos: cambian el estado del
 * contrato, y adicionar en la misma minuta un contrato que se termina no tiene
 * sentido. Dos tipos con el mismo efecto tampoco: serían dos adiciones en una.
 */
export function porQueNoSeCombinan(tipos: TipoParaCombinar[]): string | null {
  if (!tipos.length) return 'Elige al menos un tipo de modificación';

  const sola = tipos.find((t) => t.vaSola);
  if (sola && tipos.length > 1) {
    return `${sola.nombre} va sola: no se combina con otros cambios en la misma modificación`;
  }

  const vistos = new Map<TipoModificacion, string>();
  for (const t of tipos) {
    // OTRO y ACLARATORIO no aplican nada: dos tipos libres pueden convivir.
    if (t.efecto === 'OTRO' || t.efecto === 'ACLARATORIO') continue;
    const previo = vistos.get(t.efecto);
    if (previo) return `${previo} y ${t.nombre} cambian lo mismo del contrato: van en modificaciones distintas`;
    vistos.set(t.efecto, t.nombre);
  }

  return null;
}

/**
 * Por qué el contrato no admite ahora un cambio con este efecto, o `null`.
 *
 * Desde el módulo de Modificaciones solo se modifica un contrato **en
 * ejecución** (respuesta de Juan del 25/11): firmado o legalizado todavía no.
 * Suspendido, en cambio, sí, porque de ahí se sale reanudando o terminando.
 */
export function porQueNoAdmiteEfecto(situacion: SituacionDelContrato, efecto: TipoModificacion): string | null {
  const antesDeEjecucion: EstadoContrato[] = ['GENERADO', 'ACEPTADO', 'RECHAZADO', 'PERFECCIONADO', 'LEGALIZADO'];
  if (antesDeEjecucion.includes(situacion.estado)) {
    return 'el contrato todavía no está en ejecución: se modifica desde el acta de inicio';
  }
  return porQueNoAdmiteTipo(situacion, efecto);
}

/**
 * Por qué no se puede radicar otra solicitud sobre el mismo contrato, o `null`
 * (AJUSTE-004 de QA, 30/11).
 *
 * Una sola en trámite a la vez: los cambios que se quieran hacer juntos van en
 * la misma solicitud —prórroga y adición en una minuta—, y dos solicitudes
 * abiertas sobre el mismo contrato se pisarían el valor o el plazo. Perfeccionada
 * ya no estorba: el cambio está hecho y solo falta publicarlo.
 */
export function porQueNoAdmiteOtraSolicitud(
  abiertas: { radicado: string; estado: EstadoTramiteModificacion }[],
): string | null {
  const activa = abiertas.find((t) => !ESTADOS_FINALES.includes(t.estado) && t.estado !== 'PERFECCIONADA');
  return activa
    ? `El contrato ya tiene una solicitud de modificación en trámite (${activa.radicado}, ${NOMBRE_ESTADO[activa.estado].toLowerCase()}). Incluye los cambios en esa solicitud, o espera a que termine, se niegue o se desista.`
    : null;
}

// ---------------------------------------------------------- documentos --

export interface RequisitoDeModificacion {
  id: string;
  nombre: string;
  obligatorio: boolean;
  informativo: boolean;
  activo: boolean;
  tiposModificacion: string[];
  /** A qué contratos se pide (156); sin él, a todos. */
  contratoPasado?: AlcanceContratoPasado | null;
}

/** Los documentos de la 9.5 que se piden para estos tipos: los generales y los de cada uno. */
export function requisitosPara<T extends RequisitoDeModificacion>(requisitos: T[], tipos: string[], pasado = false): T[] {
  return requisitos.filter(
    (r) =>
      r.activo &&
      !r.informativo &&
      seLePide(r.contratoPasado, pasado) &&
      (r.tiposModificacion.length === 0 || r.tiposModificacion.some((t) => tipos.includes(t))),
  );
}

/** Los obligatorios que no vienen entre los cargados, por nombre. */
export function requisitosQueFaltan(requisitos: RequisitoDeModificacion[], cargados: string[]): string[] {
  return requisitos.filter((r) => r.obligatorio && !cargados.includes(r.id)).map((r) => r.nombre);
}

// ------------------------------------------------------------ radicado --

/** MOD-2026-0007. */
export function radicadoDe(anio: number, consecutivo: number): string {
  return `MOD-${anio}-${String(consecutivo).padStart(4, '0')}`;
}
