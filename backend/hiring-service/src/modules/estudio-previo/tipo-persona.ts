import { BadRequestException } from '@nestjs/common';

/**
 * El tipo de persona de una Contratación Directa (lote QA #8, MEJ-019/020).
 *
 * Desde la 165 la Directa tiene dos modalidades: la de persona natural
 * (`CONTRATACION_DIRECTA_PN`, con su lista de documentos y su flujo propios) y
 * la general, que queda para persona jurídica. El PAA casi siempre dice solo
 * «Contratación directa», así que quien crea el proceso elige cuál es, y puede
 * corregirlo después sin soltar la línea.
 */
export type TipoPersonaDirecta = 'NATURAL' | 'JURIDICA';

export const MODALIDAD_DIRECTA_POR_TIPO: Record<TipoPersonaDirecta, string> = {
  NATURAL: 'CONTRATACION_DIRECTA_PN',
  JURIDICA: 'CONTRATACION_DIRECTA',
};

export const ETIQUETA_TIPO_PERSONA: Record<TipoPersonaDirecta, string> = {
  NATURAL: 'Persona Natural',
  JURIDICA: 'Persona Jurídica',
};

/** Si la modalidad es alguna de las dos de Contratación Directa. */
export function esDirecta(modalidad: string | null | undefined): boolean {
  return !!modalidad && Object.values(MODALIDAD_DIRECTA_POR_TIPO).includes(modalidad);
}

/** El tipo de persona que ya dice la modalidad; nulo si no es Directa. */
export function tipoPersonaDe(modalidad: string | null | undefined): TipoPersonaDirecta | null {
  if (modalidad === MODALIDAD_DIRECTA_POR_TIPO.NATURAL) return 'NATURAL';
  if (modalidad === MODALIDAD_DIRECTA_POR_TIPO.JURIDICA) return 'JURIDICA';
  return null;
}

/**
 * La modalidad con la que nace el proceso.
 *
 * Fuera de la Directa es la del PAA y el tipo de persona no se acepta: no
 * cambia nada y dejarlo pasar haría creer que sí. En la Directa es obligatorio,
 * aunque el PAA ya diga persona natural: así nadie crea uno sin haberlo mirado.
 */
export function modalidadConTipoPersona(
  modalidadPaa: string,
  tipoPersona: TipoPersonaDirecta | null | undefined,
): string {
  if (!esDirecta(modalidadPaa)) {
    if (tipoPersona) {
      throw new BadRequestException(
        'El tipo de persona solo se elige cuando la línea del PAA es de Contratación Directa',
      );
    }
    return modalidadPaa;
  }
  if (!tipoPersona) {
    throw new BadRequestException(
      'La línea es de Contratación Directa: elige si el contratista es Persona Natural o Persona Jurídica',
    );
  }
  return MODALIDAD_DIRECTA_POR_TIPO[tipoPersona];
}
