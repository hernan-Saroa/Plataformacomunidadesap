import { BadRequestException } from '@nestjs/common';

import { esDirecta, modalidadConTipoPersona, tipoPersonaDe } from './tipo-persona';

describe('Tipo de persona de la Contratación Directa (lote QA #8)', () => {
  it('reconoce las dos modalidades de la Directa y ninguna otra', () => {
    expect(esDirecta('CONTRATACION_DIRECTA')).toBe(true);
    expect(esDirecta('CONTRATACION_DIRECTA_PN')).toBe(true);
    expect(esDirecta('MINIMA_CUANTIA')).toBe(false);
    expect(esDirecta(null)).toBe(false);
  });

  it('lee el tipo de persona de la modalidad', () => {
    expect(tipoPersonaDe('CONTRATACION_DIRECTA_PN')).toBe('NATURAL');
    expect(tipoPersonaDe('CONTRATACION_DIRECTA')).toBe('JURIDICA');
    expect(tipoPersonaDe('LICITACION_PUBLICA')).toBeNull();
  });

  it('en la Directa, la modalidad sale del tipo de persona elegido', () => {
    expect(modalidadConTipoPersona('CONTRATACION_DIRECTA', 'NATURAL')).toBe('CONTRATACION_DIRECTA_PN');
    expect(modalidadConTipoPersona('CONTRATACION_DIRECTA', 'JURIDICA')).toBe('CONTRATACION_DIRECTA');
    // Aunque el PAA diga persona natural, quien crea puede decir otra cosa.
    expect(modalidadConTipoPersona('CONTRATACION_DIRECTA_PN', 'JURIDICA')).toBe('CONTRATACION_DIRECTA');
  });

  it('en la Directa, sin tipo de persona no se crea', () => {
    expect(() => modalidadConTipoPersona('CONTRATACION_DIRECTA', undefined)).toThrow(BadRequestException);
    expect(() => modalidadConTipoPersona('CONTRATACION_DIRECTA_PN', null)).toThrow(/Persona Natural o Persona Jurídica/);
  });

  it('fuera de la Directa la modalidad es la del PAA y el tipo de persona se rechaza', () => {
    expect(modalidadConTipoPersona('MINIMA_CUANTIA', undefined)).toBe('MINIMA_CUANTIA');
    expect(() => modalidadConTipoPersona('MINIMA_CUANTIA', 'NATURAL')).toThrow(/solo se elige/);
  });
});
