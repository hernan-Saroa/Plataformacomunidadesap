import { avisoDeDevolucion, destinatariosDeDevolucion, quienesDecidieron } from './aviso-de-devolucion';

describe('aviso de devolución (MEJ-025)', () => {
  it('dice qué trámite, de qué contrato, quién, cuándo, a quién y por qué', () => {
    const aviso = avisoDeDevolucion({
      tramite: 'liquidación',
      radicado: 'LIQ-2026-0006',
      contrato: 'BOG-1304-202-2',
      por: 'Silvio Rosero',
      at: new Date('2026-12-18T20:30:00Z'),
      aQuien: 'al área radicadora',
      motivo: '  Falta el informe final  ',
    });
    expect(aviso.titulo).toBe('Liquidación devuelta · LIQ-2026-0006');
    expect(aviso.mensaje).toContain('LIQ-2026-0006 (contrato BOG-1304-202-2): Silvio Rosero devolvió la liquidación al área radicadora el 18/12/2026');
    // 20:30 UTC son las 3:30 p. m. en Bogotá.
    expect(aviso.mensaje).toMatch(/03:30/);
    expect(aviso.mensaje).toMatch(/Motivo: Falta el informe final$/);
  });

  it('sin contrato ni motivo, no deja huecos', () => {
    const aviso = avisoDeDevolucion({
      tramite: 'cierre',
      radicado: 'CIE-2026-0001',
      contrato: null,
      por: 'Ana',
      at: new Date('2026-12-18T15:00:00Z'),
      aQuien: 'al área radicadora',
      motivo: null,
    });
    expect(aviso.titulo).toBe('Cierre devuelto · CIE-2026-0001');
    expect(aviso.mensaje).toMatch(/^CIE-2026-0001: Ana devolvió el cierre al área radicadora el 18\/12\/2026/);
    expect(aviso.mensaje).not.toContain('Motivo');
    expect(aviso.mensaje).not.toContain('contrato');
  });

  it('avisa a todos los que participan, una vez y sin quien devuelve', () => {
    const decididos = quienesDecidieron([
      { escalones: [{ decisiones: [{ porId: 'lider' }, { porId: null }] }, { decisiones: [] }] as any },
      { escalones: null },
    ]);
    expect(decididos).toEqual(['lider']);
    expect(destinatariosDeDevolucion(['area', 'abogado', null, 'lider', ...decididos, 'abogado'], 'abogado')).toEqual([
      'area',
      'lider',
    ]);
  });
});
