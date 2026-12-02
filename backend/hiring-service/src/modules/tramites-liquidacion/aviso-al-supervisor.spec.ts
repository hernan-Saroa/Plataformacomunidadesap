import { avisoQueToca, sumarMeses } from './aviso-al-supervisor';

describe('sumarMeses', () => {
  it('suma meses y, si el día no existe, usa el último del mes', () => {
    expect(sumarMeses('2026-03-15', 6)).toBe('2026-09-15');
    expect(sumarMeses('2026-08-31', 6)).toBe('2027-02-28');
    expect(sumarMeses('2027-08-31', 6)).toBe('2028-02-29');
    expect(sumarMeses('2026-11-10', 14)).toBe('2028-01-10');
  });
});

/** Nota 2 del documento de flujos: alertas semestrales al supervisor desde la terminación (158). */
describe('avisoQueToca', () => {
  it('nada antes de los primeros seis meses', () => {
    expect(avisoQueToca('2026-01-31', '2026-07-30', 6, 30)).toBeNull();
    expect(avisoQueToca('2026-05-01', '2026-01-01', 6, 30)).toBeNull();
  });

  it('el primero a los seis meses, el segundo a los doce', () => {
    expect(avisoQueToca('2026-01-31', '2026-07-31', 6, 30)).toEqual({ numero: 1, desde: '2026-07-31' });
    expect(avisoQueToca('2026-01-31', '2026-12-01', 6, 30)).toEqual({ numero: 1, desde: '2026-07-31' });
    expect(avisoQueToca('2026-01-31', '2027-01-31', 6, 30)).toEqual({ numero: 2, desde: '2027-01-31' });
  });

  it('no pasa del límite: con 30 meses el último es el quinto', () => {
    expect(avisoQueToca('2024-01-01', '2026-07-01', 6, 30)).toEqual({ numero: 5, desde: '2026-07-01' });
    expect(avisoQueToca('2024-01-01', '2027-12-01', 6, 30)).toEqual({ numero: 5, desde: '2026-07-01' });
  });

  it('la periodicidad es la que configure la Dirección', () => {
    expect(avisoQueToca('2026-01-15', '2026-04-20', 3, 30)).toEqual({ numero: 1, desde: '2026-04-15' });
  });
});
