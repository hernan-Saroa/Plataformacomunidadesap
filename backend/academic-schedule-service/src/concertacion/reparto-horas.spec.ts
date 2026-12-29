import { duracionHoras, repartirHoras } from './reparto-horas.js';

const suma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) * 10) / 10;

describe('QA-19 :: reparto de las horas entre sesiones', () => {
  it('el caso de QA: 104 h con dos sesiones de 2 h y una de 20 min suman 104, y la corta pesa menos', () => {
    const r = repartirHoras(104, [2, 2, 1 / 3]);
    expect(r).toEqual([48, 48, 8]);
    expect(suma(r)).toBe(104);
  });
  it('tres sesiones iguales: la décima sobrante no se pierde ni se inventa', () => {
    expect(repartirHoras(104, [2, 2, 2])).toEqual([34.7, 34.7, 34.6]);
  });
  it('siempre suma el total, con cualquier peso', () => {
    for (const total of [0, 0.1, 1, 33.3, 66, 104, 303.9]) {
      for (const pesos of [[1], [1, 1, 1], [0.33, 2, 3, 1.5], [7, 0.1], [0, 0, 0]]) expect(suma(repartirHoras(total, pesos))).toBe(total);
    }
  });
  it('sin sesiones no reparte; la duración sale de las horas', () => {
    expect(repartirHoras(10, [])).toEqual([]);
    expect(duracionHoras('08:00:00', '09:20:00')).toBeCloseTo(4 / 3);
  });
});
