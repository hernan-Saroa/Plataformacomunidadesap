import { quedanAjustesPendientes } from './ajustes';

describe('los ajustes a los que el Comité sujeta su recomendación (155)', () => {
  it('quedan pendientes tras recomendar sujeto a ajustes, mientras nadie los dé por atendidos', () => {
    expect(
      quedanAjustesPendientes({ decision: 'APROBADO_CON_CONDICIONES', ajustesAtendidosAt: null }),
    ).toBe(true);
  });

  it('dejan de estarlo cuando se dan por atendidos', () => {
    expect(
      quedanAjustesPendientes({ decision: 'APROBADO_CON_CONDICIONES', ajustesAtendidosAt: new Date() }),
    ).toBe(false);
  });

  it.each(['APROBADO', 'OBSERVADO', 'RECHAZADO'] as const)('no existen si el Comité decidió %s', (decision) => {
    expect(quedanAjustesPendientes({ decision, ajustesAtendidosAt: null })).toBe(false);
  });
});
