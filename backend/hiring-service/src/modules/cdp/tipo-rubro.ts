import { BadRequestException } from '@nestjs/common';

/**
 * Tipo de rubro presupuestal (AJU-004 de QA, 01/12).
 *
 * El tipo sale del primer carácter del código: «C-2402-…» es un proyecto de
 * inversión y «A-02-02-…» un rubro de funcionamiento. Con esos prefijos el tipo
 * no se elige: se deduce, y la pantalla lo muestra de solo lectura para que el
 * código y el tipo no puedan contradecirse.
 *
 * Un código con otro prefijo no recibe un tipo por omisión. Quien lo carga
 * elige uno y explica por qué, y el expediente guarda las dos cosas.
 */
export const TIPOS_RUBRO = {
  INVERSION: 'Proyecto de inversión',
  FUNCIONAMIENTO: 'Rubro de funcionamiento',
  SERVICIO_DEUDA: 'Servicio de la deuda pública',
  OTRO: 'Otro',
} as const;

export type TipoRubro = keyof typeof TIPOS_RUBRO;

/** Los prefijos que el tipo deduce solo. */
export const PREFIJOS_RUBRO: Record<string, TipoRubro> = {
  C: 'INVERSION',
  A: 'FUNCIONAMIENTO',
};

/** El tipo que el código dice por sí mismo, o nulo si el prefijo no es uno conocido. */
export function tipoPorPrefijo(rubro: string | null | undefined): TipoRubro | null {
  const primero = rubro?.trim().charAt(0).toUpperCase() ?? '';
  return PREFIJOS_RUBRO[primero] ?? null;
}

const MINIMO_JUSTIFICACION = 10;

/**
 * El tipo que se guarda con el CDP.
 *
 * Con un prefijo conocido manda el código, aunque llegue otro tipo elegido: la
 * clasificación es de solo lectura justamente para que no se contradigan. Con
 * otro prefijo hace falta el tipo y una justificación.
 */
export function resolverTipoRubro(
  rubro: string,
  elegido?: string | null,
  justificacion?: string | null,
): { tipo: TipoRubro; justificacion: string | null } {
  const deducido = tipoPorPrefijo(rubro);
  if (deducido) return { tipo: deducido, justificacion: null };

  const prefijo = rubro.trim().charAt(0).toUpperCase() || '(vacío)';
  if (!elegido || !(elegido in TIPOS_RUBRO)) {
    throw new BadRequestException(
      `El rubro ${rubro.trim()} empieza por «${prefijo}», que no es C (proyecto de inversión) ni A (rubro de funcionamiento): revisa el código o elige el tipo y explica por qué`,
    );
  }
  const texto = justificacion?.trim() ?? '';
  if (texto.length < MINIMO_JUSTIFICACION) {
    throw new BadRequestException(
      `Explica por qué el rubro ${rubro.trim()}, que empieza por «${prefijo}», es de tipo «${TIPOS_RUBRO[elegido as TipoRubro]}»: queda en el expediente`,
    );
  }
  return { tipo: elegido as TipoRubro, justificacion: texto };
}
