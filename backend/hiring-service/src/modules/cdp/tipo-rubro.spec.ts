import { BadRequestException } from '@nestjs/common';

import { resolverTipoRubro, tipoPorPrefijo } from './tipo-rubro';

describe('Tipo de rubro por el prefijo del código (AJU-004)', () => {
  it('C es proyecto de inversión y A rubro de funcionamiento, sin importar mayúsculas ni espacios', () => {
    expect(tipoPorPrefijo('C-2402-1000-15')).toBe('INVERSION');
    expect(tipoPorPrefijo('  a-02-02-02-008')).toBe('FUNCIONAMIENTO');
  });

  it('otro prefijo no tiene tipo por omisión', () => {
    expect(tipoPorPrefijo('B-10-01')).toBeNull();
    expect(tipoPorPrefijo('')).toBeNull();
    expect(tipoPorPrefijo(null)).toBeNull();
  });

  it('con prefijo conocido manda el código aunque llegue otro tipo elegido', () => {
    expect(resolverTipoRubro('C-2402-1000', 'FUNCIONAMIENTO', 'cualquier cosa')).toEqual({
      tipo: 'INVERSION',
      justificacion: null,
    });
  });

  it('con prefijo desconocido exige elegir el tipo', () => {
    expect(() => resolverTipoRubro('B-10-01')).toThrow(BadRequestException);
    expect(() => resolverTipoRubro('B-10-01')).toThrow(/empieza por «B»/);
  });

  it('con prefijo desconocido exige justificarlo', () => {
    expect(() => resolverTipoRubro('B-10-01', 'SERVICIO_DEUDA', 'corto')).toThrow(/Explica por qué/);
    expect(() => resolverTipoRubro('B-10-01', 'INVENTADO', 'una justificación larga')).toThrow(
      BadRequestException,
    );
  });

  it('con prefijo desconocido, tipo y justificación, guarda los dos', () => {
    expect(
      resolverTipoRubro('B-10-01', 'SERVICIO_DEUDA', '  Rubro de servicio de la deuda pública  '),
    ).toEqual({ tipo: 'SERVICIO_DEUDA', justificacion: 'Rubro de servicio de la deuda pública' });
  });
});
