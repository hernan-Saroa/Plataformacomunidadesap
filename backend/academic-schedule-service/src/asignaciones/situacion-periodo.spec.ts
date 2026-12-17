import { resolverSituacionEnGrupo } from './situacion-docente';
import { evaluarAsignacion } from './reglas-asignacion';

describe('EFDS-1376: situación durante el grupo, independiente de hoy', () => {
  const texto = 'En año sabático desde 01-05-2026 hasta 01-10-2026 Resol.2052 30-09-2024';
  const resolver = (inicio: string, fin: string, descripcion = texto) => resolverSituacionEnGrupo(
    'Año Sabático', descripcion, { fechaInicio: inicio, fechaFin: fin },
  );

  it.each([
    ['2026-07-01', '2026-07-31', false],
    ['2026-11-01', '2026-11-30', true],
    ['2026-04-01', '2026-04-30', true],
    ['2026-04-01', '2026-05-01', false],
    ['2026-09-01', '2026-11-30', false],
    ['2026-05-01', '2026-05-01', false],
    ['2026-10-01', '2026-10-01', false],
    ['2026-10-02', '2026-10-31', true],
  ])('%s → %s: asignable=%s', (inicio, fin, asignable) => {
    expect(resolver(inicio, fin).asignable).toBe(asignable);
  });

  it('no confunde la fecha de resolución con el inicio del sabático', () => {
    expect(resolver('2026-07-01', '2026-07-31', 'Sabático hasta 1-10-2026 Resol.2052 30-09-2024'))
      .toMatchObject({ asignable: false, motivo: expect.stringContaining('2026-10-01') });
  });

  it('no inventa el inicio cuando solo conoce el fin', () => {
    expect(resolver('2026-04-01', '2026-04-30', 'Sabático hasta 1-10-2026').asignable).toBe(false);
  });

  it('conserva simultáneamente el sabático y RN-10, y acepta la vinculación indefinida en noviembre', () => {
    const docente = {
      idDocente: 'docente-sintetico', nombre: 'Docente de prueba', escalafon: 'Titular',
      horasPta: 800, vinculacionDesde: '2009-05-01', vinculacionHasta: null,
    };
    const grupo = { idGrupo: 'grupo-3', tipoPrograma: 'pregrado', fechaInicio: '2026-07-01',
      fechaFin: '2026-07-31', franjas: [], horasRequeridas: 20 };
    const situacion = resolver(grupo.fechaInicio, grupo.fechaFin);
    const motivos = evaluarAsignacion({ ...docente, vinculacionHasta: '2026-06-30',
      situacionAsignable: situacion.asignable, situacionMotivo: situacion.motivo }, grupo, [], 0);
    expect(motivos.map(m => m.tipo)).toEqual(['SITUACION', 'VINCULACION']);
    const noviembre = { ...grupo, fechaInicio: '2026-11-01', fechaFin: '2026-11-30' };
    const disponible = resolver(noviembre.fechaInicio, noviembre.fechaFin);
    expect(evaluarAsignacion({ ...docente, situacionAsignable: disponible.asignable,
      situacionMotivo: disponible.motivo }, noviembre, [], 0)).toEqual([]);
  });
});
