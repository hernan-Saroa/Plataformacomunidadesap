import { fechaLimitePlanMejoramiento, plazoPlanMejoramiento } from './plazo-plan-mejoramiento';

describe('plazo del plan de mejoramiento tras el informe final (EFDS-2518)', () => {
  it('usa 30 días calendario si no llega un plazo válido entre 15 y 90', () => {
    expect(plazoPlanMejoramiento(undefined)).toBe(30);
    expect(plazoPlanMejoramiento('')).toBe(30);
    expect(plazoPlanMejoramiento('abc')).toBe(30);
    expect(plazoPlanMejoramiento('14')).toBe(30);
    expect(plazoPlanMejoramiento('91')).toBe(30);
    expect(plazoPlanMejoramiento('45')).toBe(45);
  });

  it('cuenta días calendario desde la fecha de Colombia de la notificación', () => {
    // 13/12/2026 a las 22:00 en Bogotá ya es 14/12 en UTC: la base es el 13
    const notificacion = new Date('2026-12-14T03:00:00Z');
    expect(fechaLimitePlanMejoramiento(30, notificacion)).toBe('12/01/2027');
    expect(fechaLimitePlanMejoramiento(15, new Date('2026-02-20T15:00:00Z'))).toBe('07/03/2026');
  });
});
