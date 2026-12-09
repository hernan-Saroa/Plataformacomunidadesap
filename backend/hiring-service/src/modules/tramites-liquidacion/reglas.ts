/**
 * Las reglas del trámite de liquidación y de cierre (151), sin base de datos.
 *
 * Deciden cosas que no fallan ruidosamente: qué contrato va por qué flujo,
 * y cuándo se puede radicar. Las cadenas van por el motor de los trámites
 * (157, tramites-cadena/motor).
 */

import type { ClaseTramiteLiquidacion, EstadoTramiteLiquidacion } from '../../entities/tramite-liquidacion.entity';
import type { AlcanceContratoPasado } from '../../entities/documento-requerido.entity';
import { seLePide } from '../tramites-modificacion/contrato-pasado';

/** El permiso de cada clase en Permisos por etapa. */
export const TRAMITE_DE_LA_CLASE: Record<ClaseTramiteLiquidacion, 'LIQ' | 'CIE'> = {
  LIQUIDACION: 'LIQ',
  CIERRE: 'CIE',
};

/** Estados en que el trámite ya no se mueve. */
export const ESTADOS_FINALES: EstadoTramiteLiquidacion[] = ['RECIBIDA', 'NO_VALIDA', 'PUBLICADA', 'CERRADA', 'DESISTIDA'];

/** Hasta dónde llega el área: con el acta firmada ya no se desiste. */
export const SE_PUEDE_DESISTIR: EstadoTramiteLiquidacion[] = [
  'RADICADA',
  'EN_REVISION',
  'DEVUELTA',
  'ACTA',
  'EN_VISTO_BUENO',
  'EN_FIRMA',
];

export const NOMBRE_ESTADO: Record<EstadoTramiteLiquidacion, string> = {
  RADICADA: 'Radicada, por asignar',
  RECIBIDA: 'Recibida por Contratación',
  NO_VALIDA: 'Proceso no válido',
  EN_REVISION: 'En revisión',
  DEVUELTA: 'Devuelta al área',
  ACTA: 'Ajustando el acta',
  EN_VISTO_BUENO: 'En visto bueno',
  EN_FIRMA: 'En firma',
  PERFECCIONADA: 'Acta firmada, por publicar',
  PUBLICADA: 'Publicada en SECOP',
  CERRADA: 'Cerrado en SECOP',
  DESISTIDA: 'Desistida',
};

export const NOMBRE_CLASE: Record<ClaseTramiteLiquidacion, string> = {
  LIQUIDACION: 'Liquidación',
  CIERRE: 'Cierre',
};

// ------------------------------------------------------------- la clase --

/** Contratación Directa – Persona Natural (165): sus contratos se cierran. */
export const MODALIDAD_PERSONA_NATURAL = 'CONTRATACION_DIRECTA_PN';

/** La causal de la directa que es PSPAG (causales_contratacion). */
export const CAUSAL_PSPAG = 'DIRECTA_SERVICIOS_PROFESIONALES';

/**
 * Qué trámite lleva el contrato.
 *
 * PSPAG —prestación de servicios profesionales y de apoyo a la gestión, con
 * contratista persona natural— va por el de cierre: por ley no se liquida.
 * Todos los demás, por el de liquidación (decisión de Juan, 25/11). La causal
 * sola no basta: la misma causal admite trabajos artísticos con persona
 * jurídica, y esos sí se liquidan.
 */
export function claseDelContrato(
  causal: string | null,
  tipoContratista: string | null,
  modalidad: string | null = null,
): ClaseTramiteLiquidacion {
  // Contratación Directa – Persona Natural (165) es PSPAG por definición, y
  // como no recorre la 3.6 no tiene causal registrada.
  if (modalidad === MODALIDAD_PERSONA_NATURAL) return 'CIERRE';
  return causal === CAUSAL_PSPAG && tipoContratista === 'NATURAL' ? 'CIERRE' : 'LIQUIDACION';
}

// --------------------------------------------------- cuándo se radica --

/**
 * Las de la etapa 9 que siguen abiertas hasta el final del proceso y no hacen
 * falta para radicar: la ejecución con su supervisión y la reasignación del
 * supervisor (decisión de Juan, 25/11).
 */
export const SIGUEN_ABIERTAS = new Set(['9.2', '9.3']);

/** La 9.5: cuenta como terminada si no hay ninguna modificación en curso. */
export const NUMERAL_MODIFICACIONES = '9.5';

export interface PasoDeLaEtapa9 {
  numeral: string;
  nombre: string;
  /** Estado en `proceso_actividades`, o null si nadie la empezó. */
  estado: string | null;
  /** Si la modalidad la adelanta y no se dejó como «no aplica». */
  aplica: boolean;
}

/**
 * Lo que falta de la etapa 9 para radicar, por nombre; vacío si nada.
 *
 * Terminada es aprobada, como en el riel. La 9.5 es distinta: se trabaja cada
 * vez que hay una modificación y no tiene un final propio, así que lo que se
 * pide es que no quede ninguna a medias.
 */
export function faltanDeLaEtapa9(pasos: PasoDeLaEtapa9[], modificacionEnCurso: boolean): string[] {
  const faltan: string[] = [];
  for (const p of pasos) {
    if (!p.numeral.startsWith('9.') || SIGUEN_ABIERTAS.has(p.numeral) || !p.aplica) continue;
    if (p.numeral === NUMERAL_MODIFICACIONES) {
      if (modificacionEnCurso) faltan.push(`${p.numeral} ${p.nombre} (hay una modificación en curso)`);
      continue;
    }
    if (p.estado !== 'APROBADO') faltan.push(`${p.numeral} ${p.nombre}`);
  }
  return faltan;
}

/**
 * El día en que vence el plazo de ejecución: inicio más el plazo en días, o la
 * fecha cierta pactada. `null` si no se puede saber.
 */
export function finDelPlazo(
  fechaInicio: string | null,
  plazoDias: number | null,
  plazoFechaFin: string | null,
): string | null {
  if (fechaInicio && plazoDias !== null) {
    const fin = new Date(`${fechaInicio}T00:00:00Z`);
    fin.setUTCDate(fin.getUTCDate() + plazoDias);
    return fin.toISOString().slice(0, 10);
  }
  return plazoFechaFin;
}

/**
 * Por qué el contrato sigue vigente y todavía no se liquida ni se cierra, o
 * `null` (AJUSTE-005 de QA, 30/11).
 *
 * La liquidación la radica el área cuando termina el plazo de ejecución, no
 * mientras el contrato corre. Uno terminado anticipadamente ya no corre, así
 * que se puede radicar de una vez. Sin fecha de fin conocida no se traba: la
 * etapa 9 cerrada ya dice que la ejecución terminó.
 *
 * `exigirFinDelPlazo` es la opción de desarrollo de Configuración (164): en
 * falso, deja radicar aunque el plazo siga corriendo, para recorrer la etapa 10
 * en QA sin esperar a que venza un contrato de verdad.
 */
export function porQueSigueVigente(
  estado: string,
  fin: string | null,
  hoy: string,
  exigirFinDelPlazo = true,
): string | null {
  if (!exigirFinDelPlazo || estado !== 'EJECUCION' || !fin || hoy >= fin) return null;
  const [a, m, d] = fin.split('-');
  return `el contrato sigue en ejecución hasta el ${d}/${m}/${a}: se radica cuando termine el plazo`;
}

/**
 * Si la etapa 10 está abierta.
 *
 * Se abre al radicar. Los procesos que ya la estaban trabajando antes de que
 * existiera el trámite —con algo empezado en la 10 o el contrato ya liquidado
 * o cerrado— quedan abiertos: cerrarles la puerta a mitad de camino dejaría
 * actas cargadas detrás de un candado.
 */
export function etapa10Abierta(situacion: {
  tramiteVivo: boolean;
  etapa10Empezada: boolean;
  estadoContrato: string | null;
}): boolean {
  return (
    situacion.tramiteVivo ||
    situacion.etapa10Empezada ||
    situacion.estadoContrato === 'LIQUIDADO' ||
    situacion.estadoContrato === 'CERRADO'
  );
}

// ---------------------------------------------------------- documentos --

export interface RequisitoDeLiquidacion {
  id: string;
  nombre: string;
  obligatorio: boolean;
  informativo: boolean;
  activo: boolean;
  tramiteLiquidacion: ClaseTramiteLiquidacion | null;
  /** A qué contratos se pide (156); sin él, a todos. */
  contratoPasado?: AlcanceContratoPasado | null;
}

/**
 * Los documentos de la 10.2 que se piden para esta clase —los suyos y los de
 * las dos—, y según el contrato sea de la plataforma o pasado (156).
 */
export function requisitosPara<T extends RequisitoDeLiquidacion>(
  requisitos: T[],
  clase: ClaseTramiteLiquidacion,
  pasado = false,
): T[] {
  return requisitos.filter(
    (r) =>
      r.activo &&
      !r.informativo &&
      (r.tramiteLiquidacion === null || r.tramiteLiquidacion === clase) &&
      seLePide(r.contratoPasado, pasado),
  );
}

/** Los obligatorios que no vienen entre los cargados, por nombre. */
export function requisitosQueFaltan(requisitos: RequisitoDeLiquidacion[], cargados: string[]): string[] {
  return requisitos.filter((r) => r.obligatorio && !cargados.includes(r.id)).map((r) => r.nombre);
}

// ------------------------------------------------------------ radicado --

/** LIQ-2026-0007 o CIE-2026-0007: un solo consecutivo para los dos. */
export function radicadoDe(clase: ClaseTramiteLiquidacion, anio: number, consecutivo: number): string {
  return `${clase === 'CIERRE' ? 'CIE' : 'LIQ'}-${anio}-${String(consecutivo).padStart(4, '0')}`;
}
