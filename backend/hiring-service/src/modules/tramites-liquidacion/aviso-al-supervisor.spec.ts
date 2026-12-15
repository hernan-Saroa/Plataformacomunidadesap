import { avisoQueToca, sumarMeses } from './aviso-al-supervisor';
import { mensajeDelAviso } from './aviso-al-supervisor.service';

describe('sumarMeses', () => {
  it('suma meses y, si el día no existe, usa el último del mes', () => {
    expect(sumarMeses('2026-03-15', 6)).toBe('2026-09-15');
    expect(sumarMeses('2026-08-31', 6)).toBe('2027-02-28');
    expect(sumarMeses('2027-08-31', 6)).toBe('2028-02-29');
    expect(sumarMeses('2026-11-10', 14)).toBe('2028-01-10');
  });
});

/**
 * Nota 2 del documento de flujos (158) con el AJUSTE-007 de QA (172): el
 * primer aviso el día de la terminación y luego uno por periodo, mensual por
 * defecto.
 */
describe('avisoQueToca', () => {
  it('nada antes de la terminación', () => {
    expect(avisoQueToca('2026-05-01', '2026-04-30', 1, 30)).toBeNull();
  });

  it('el aviso 0 sale el mismo día de la terminación, o el siguiente si el cron no corrió', () => {
    expect(avisoQueToca('2026-05-01', '2026-05-01', 1, 30)).toEqual({ numero: 0, desde: '2026-05-01' });
    expect(avisoQueToca('2026-05-01', '2026-05-02', 1, 30)).toEqual({ numero: 0, desde: '2026-05-01' });
  });

  it('después, uno cada mes', () => {
    expect(avisoQueToca('2026-01-31', '2026-02-28', 1, 30)).toEqual({ numero: 1, desde: '2026-02-28' });
    expect(avisoQueToca('2026-01-31', '2026-03-30', 1, 30)).toEqual({ numero: 1, desde: '2026-02-28' });
    expect(avisoQueToca('2026-01-31', '2026-03-31', 1, 30)).toEqual({ numero: 2, desde: '2026-03-31' });
  });

  it('no pasa del límite: con 30 meses el último es el trigésimo', () => {
    expect(avisoQueToca('2024-01-01', '2026-07-01', 1, 30)).toEqual({ numero: 30, desde: '2026-07-01' });
    expect(avisoQueToca('2024-01-01', '2027-12-01', 1, 30)).toEqual({ numero: 30, desde: '2026-07-01' });
  });

  it('la periodicidad es la que configure la Dirección', () => {
    expect(avisoQueToca('2026-01-31', '2026-07-30', 6, 30)).toEqual({ numero: 0, desde: '2026-01-31' });
    expect(avisoQueToca('2026-01-31', '2026-07-31', 6, 30)).toEqual({ numero: 1, desde: '2026-07-31' });
    expect(avisoQueToca('2026-01-15', '2026-04-20', 3, 30)).toEqual({ numero: 1, desde: '2026-04-15' });
  });
});

describe('mensajeDelAviso', () => {
  const c = { numero: 'CTO-1', radicado: 'R-1', contratistaNombre: null, supervisor: 'Marta' };

  it('el del día de la terminación pide radicar los soportes', () => {
    expect(mensajeDelAviso(c, '2026-05-01', 0, 30)).toMatch(/terminó el 01\/05\/2026\. Como supervisor, radique los soportes/);
  });

  it('los siguientes cuentan los meses sin radicar', () => {
    expect(mensajeDelAviso(c, '2026-05-01', 1, 30)).toMatch(/lleva 1 mes sin que/);
    expect(mensajeDelAviso(c, '2026-05-01', 3, 30)).toMatch(/lleva 3 meses sin que/);
  });
});
