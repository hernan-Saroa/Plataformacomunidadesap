import { efectoDeActivar, periodosQueTermina } from './periodo-activacion';
import { PtaService } from './pta.service';

/**
 * EFDS-2328 :: la confirmación de activar no puede diferir de la activación.
 *
 *   · efectoDeActivar es la regla única: anteriores → cerrado, posteriores →
 *     planeación, el mismo periodo → nada.
 *   · la vista previa de PTA a terminar y la terminación usan la MISMA
 *     condición SQL y los mismos parámetros.
 */
describe('EFDS-2328 :: impacto de activar un periodo', () => {
  const p = (id: number, anio: number, semestre: number) => ({ id, anio, semestre });

  it('anteriores se cierran, posteriores vuelven a planeacion, el mismo no cambia', () => {
    const activo = p(5, 2026, 2);
    expect(efectoDeActivar(activo, p(1, 2025, 2))).toBe('cerrado');
    expect(efectoDeActivar(activo, p(2, 2026, 1))).toBe('cerrado');
    expect(efectoDeActivar(activo, p(3, 2027, 1))).toBe('planeacion');
    expect(efectoDeActivar(activo, p(5, 2026, 2))).toBeNull();
    expect(efectoDeActivar(activo, { id: '5', anio: 2026, semestre: 2 })).toBeNull(); // id como texto
  });

  it('la vista previa y la terminacion usan la misma condicion y los mismos parametros', async () => {
    const consultas: Array<{ sql: string; params: any[] }> = [];
    const svc = Object.create(PtaService.prototype) as PtaService;
    (svc as any).logger = { log: () => {} };
    (svc as any).ptaRepo = {
      manager: {
        query: async (sql: string, params: any[]) => {
          consultas.push({ sql, params });
          if (/FROM academic_work_plan\.periodo_academico/.test(sql)) {
            return [
              { id: 1, codigo: '2026-1', anio: 2026, semestre: 1, tipo: 'semestral', estado: 'en_curso' },
              { id: 2, codigo: '2026-2', anio: 2026, semestre: 2, tipo: 'semestral', estado: 'planeacion' },
              { id: 3, codigo: '2027-1', anio: 2027, semestre: 1, tipo: 'semestral', estado: 'planeacion' },
            ];
          }
          return /SELECT p\.periodo/.test(sql) ? [{ codigo: '2026-1', ptas: '3' }] : [{ id: 'a' }];
        },
      },
    };

    const vista = await svc.contarPtasAFinalizarPorNuevoPeriodo('2026-2');
    await svc.finalizarPtasPorNuevoPeriodo('2026-2');

    expect(vista).toEqual([{ codigo: '2026-1', ptas: 3 }]);
    const [previa, efecto] = consultas.filter((c) => /PlanTrabajoAcademico/.test(c.sql));
    const condicion = (sql: string) => sql.slice(sql.indexOf('WHERE') + 5).split(/GROUP BY|RETURNING/)[0].trim();
    expect(condicion(previa.sql)).toBe(condicion(efecto.sql));
    expect(previa.params).toEqual(efecto.params.slice(0, 2));
    expect(previa.params[0]).toEqual(['2026-1']); // solo el que queda atrás; nunca 2027-1
    expect(efecto.params[2]).toBe('2026-2');
  });

  describe('periodosQueTermina: solo lo que queda atrás', () => {
    const sem = (id: number, anio: number, semestre: number, fechaInicio: string, extra = {}) =>
      ({ id, codigo: `${anio}-${semestre}`, anio, semestre, tipo: 'semestral', fechaInicio, estado: 'planeacion', extraordinario: false, ...extra });
    const inter = (extra = {}) => ({ id: 9, codigo: '2027-INT', anio: 2027, semestre: null, tipo: 'personalizado',
      fechaInicio: '2027-06-20', estado: 'planeacion', extraordinario: false, ...extra });
    const s1 = sem(1, 2027, 1, '2027-02-01', { estado: 'en_curso' });
    const s2 = sem(2, 2027, 2, '2027-08-01');

    it('activar el interperiodo no termina el semestre ordinario ni el futuro', () => {
      expect(periodosQueTermina(inter(), [s1, inter(), s2])).toEqual([]);
    });
    it('activar el semestre siguiente termina el anterior y el interperiodo ya cerrado', () => {
      expect(periodosQueTermina(s2, [s1, inter({ estado: 'cerrado' }), s2])).toEqual(['2027-1', '2027-INT']);
    });
    it('el extraordinario en curso se conserva', () => {
      expect(periodosQueTermina(s2, [s1, inter({ estado: 'en_curso', extraordinario: true }), s2])).toEqual(['2027-1']);
    });
    it('activar uno anterior no toca los posteriores', () => {
      expect(periodosQueTermina(s1, [s1, inter(), s2])).toEqual([]);
    });
  });
});
