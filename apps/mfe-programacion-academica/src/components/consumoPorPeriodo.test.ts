import { describe, expect, it } from 'vitest';
import { detalleDeOfertas, elegirPeriodo, periodosDelAcumulado } from './consumoPorPeriodo';

const base = { documento: '1', nombre: 'D', categoriaVinculacion: 'CATEDRA', tope: 304, horasInvestigacion: 0, disponible: 0 };
const ofertas = [
  { idPeriodo: '10', periodo: '2050-1', tipoOferta: 'periodo_regular', horas: 200 },
  { idPeriodo: '10', periodo: '2050-1', tipoOferta: 'creditos_virtual', horas: 150 },
  { idPeriodo: '12', periodo: '2050-2', tipoOferta: 'periodo_regular', horas: 250 },
  { idPeriodo: '11', periodo: '2050-I', tipoOferta: 'interperiodo', horas: 30 },
];

describe('EFDS-1375 :: consumo del Portal Docente por periodo', () => {
  it('sin porPeriodo (servidor anterior) agrupa porOferta con la misma clave del servidor', () => {
    const p = periodosDelAcumulado({ ...base, totalAsignado: 630, porOferta: ofertas } as any);
    expect(p.map((x) => [x.periodo, x.horas, x.excedido])).toEqual([
      ['2050-1', 350, true], ['2050-2', 250, false], ['2050-I', 30, false],
    ]);
  });
  it('con porPeriodo usa lo que envía el servidor', () => {
    const porPeriodo = [{ idPeriodo: '9', periodo: 'X', horas: 1, tope: 304, disponible: 303, excedido: false, ofertas: [] }];
    expect(periodosDelAcumulado({ ...base, totalAsignado: 999, porOferta: ofertas, porPeriodo } as any)).toBe(porPeriodo);
  });
  it('la suma de semestres (500 h) nunca se compara con el tope de uno', () => {
    const p = periodosDelAcumulado({ ...base, totalAsignado: 500, porOferta: [ofertas[2], { ...ofertas[2], idPeriodo: '13', periodo: '2051-1' }] } as any);
    expect(p.some((x) => x.excedido)).toBe(false);
  });
  it('conserva el periodo elegido; si desaparece, el más reciente', () => {
    const p = periodosDelAcumulado({ ...base, totalAsignado: 0, porOferta: ofertas } as any);
    expect(elegirPeriodo(p, '10')).toBe('10');
    expect(elegirPeriodo(p, 'ya-no-existe')).toBe('11');
    expect(elegirPeriodo(p, null)).toBe('11');
    expect(elegirPeriodo([], null)).toBeNull();
  });
  it('detalla las ofertas que comparten el tope', () => {
    const [primero] = periodosDelAcumulado({ ...base, totalAsignado: 0, porOferta: ofertas } as any);
    expect(detalleDeOfertas(primero)).toBe('Regular 200 h · Créditos virtuales 150 h');
  });
});
