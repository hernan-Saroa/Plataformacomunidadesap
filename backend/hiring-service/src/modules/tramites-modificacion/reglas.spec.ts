import {
  porQueNoAdmiteEfecto,
  porQueNoAdmiteOtraSolicitud,
  porQueNoSeCombinan,
  radicadoDe,
  requisitosPara,
  requisitosQueFaltan,
} from './reglas';

const tipo = (codigo: string, efecto: any, vaSola = false) => ({ codigo, nombre: codigo, efecto, vaSola });

describe('porQueNoSeCombinan', () => {
  it('deja juntar adición y prórroga en una sola minuta', () => {
    expect(porQueNoSeCombinan([tipo('ADICION', 'ADICION'), tipo('PRORROGA', 'PRORROGA')])).toBeNull();
  });

  it('no combina lo que va solo', () => {
    expect(porQueNoSeCombinan([tipo('SUSPENSION', 'SUSPENSION', true), tipo('PRORROGA', 'PRORROGA')])).toMatch(/va sola/);
  });

  it('un tipo que va solo, solo, sí se puede', () => {
    expect(porQueNoSeCombinan([tipo('SUSPENSION', 'SUSPENSION', true)])).toBeNull();
  });

  it('no deja dos tipos que cambian lo mismo', () => {
    expect(porQueNoSeCombinan([tipo('ADICION', 'ADICION'), tipo('ADICION_2', 'ADICION')])).toMatch(/cambian lo mismo/);
  });

  it('dos tipos libres sí conviven', () => {
    expect(porQueNoSeCombinan([tipo('OTRO', 'OTRO'), tipo('OBLIGACIONES', 'OTRO')])).toBeNull();
  });

  it('pide al menos uno', () => {
    expect(porQueNoSeCombinan([])).toMatch(/al menos un tipo/);
  });
});

describe('porQueNoAdmiteEfecto', () => {
  it('solo desde la ejecución: firmado o legalizado todavía no', () => {
    expect(porQueNoAdmiteEfecto({ estado: 'PERFECCIONADO', suspendido: false }, 'PRORROGA')).toMatch(/en ejecución/);
    expect(porQueNoAdmiteEfecto({ estado: 'LEGALIZADO', suspendido: false }, 'ADICION')).toMatch(/en ejecución/);
    expect(porQueNoAdmiteEfecto({ estado: 'EJECUCION', suspendido: false }, 'ADICION')).toBeNull();
  });

  it('del suspendido solo se sale reanudando o terminando', () => {
    expect(porQueNoAdmiteEfecto({ estado: 'SUSPENDIDO', suspendido: true }, 'REANUDACION')).toBeNull();
    expect(porQueNoAdmiteEfecto({ estado: 'SUSPENDIDO', suspendido: true }, 'ADICION')).toMatch(/reanudarlo/);
  });

  it('terminado o liquidado ya no se modifica', () => {
    expect(porQueNoAdmiteEfecto({ estado: 'TERMINADO', suspendido: false }, 'ACLARATORIO')).not.toBeNull();
    expect(porQueNoAdmiteEfecto({ estado: 'LIQUIDADO', suspendido: false }, 'OTRO')).not.toBeNull();
  });
});

describe('requisitos', () => {
  const requisitos = [
    { id: 'a', nombre: 'Solicitud', obligatorio: true, informativo: false, activo: true, tiposModificacion: [] },
    { id: 'b', nombre: 'CDP', obligatorio: true, informativo: false, activo: true, tiposModificacion: ['ADICION'] },
    { id: 'c', nombre: 'Guía', obligatorio: false, informativo: true, activo: true, tiposModificacion: [] },
    { id: 'd', nombre: 'Retirado', obligatorio: true, informativo: false, activo: false, tiposModificacion: [] },
    { id: 'e', nombre: 'Opcional', obligatorio: false, informativo: false, activo: true, tiposModificacion: ['PRORROGA'] },
  ];

  it('pide los generales y los de cada tipo elegido', () => {
    expect(requisitosPara(requisitos, ['ADICION']).map((r) => r.id)).toEqual(['a', 'b']);
    expect(requisitosPara(requisitos, ['ADICION', 'PRORROGA']).map((r) => r.id)).toEqual(['a', 'b', 'e']);
  });

  it('solo los obligatorios faltan', () => {
    const pedidos = requisitosPara(requisitos, ['ADICION', 'PRORROGA']);
    expect(requisitosQueFaltan(pedidos, ['a'])).toEqual(['CDP']);
    expect(requisitosQueFaltan(pedidos, ['a', 'b'])).toEqual([]);
  });
});

describe('una sola solicitud en trámite por contrato (AJUSTE-004 de QA)', () => {
  it('no admite otra mientras haya una en curso', () => {
    expect(porQueNoAdmiteOtraSolicitud([{ radicado: 'MOD-2026-0001', estado: 'EN_REVISION' }])).toMatch(
      /MOD-2026-0001/,
    );
    expect(porQueNoAdmiteOtraSolicitud([{ radicado: 'MOD-2026-0002', estado: 'DEVUELTA' }])).not.toBeNull();
  });

  it('admite otra cuando las anteriores terminaron, se negaron, se desistieron o ya se perfeccionaron', () => {
    expect(
      porQueNoAdmiteOtraSolicitud([
        { radicado: 'A', estado: 'PUBLICADA' },
        { radicado: 'B', estado: 'NEGADA' },
        { radicado: 'C', estado: 'DESISTIDA' },
        { radicado: 'D', estado: 'PERFECCIONADA' },
        { radicado: 'E', estado: 'RECIBIDA' },
      ]),
    ).toBeNull();
    expect(porQueNoAdmiteOtraSolicitud([])).toBeNull();
  });
});
