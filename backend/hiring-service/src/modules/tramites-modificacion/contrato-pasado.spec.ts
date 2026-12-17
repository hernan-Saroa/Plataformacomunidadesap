import { camposPara, codigoDeCampo, seLePide, validarDatosPasado, CampoPasado } from './contrato-pasado';

const campo = (c: Partial<CampoPasado>): CampoPasado => ({
  codigo: 'x',
  etiqueta: 'X',
  tipo: 'TEXTO',
  obligatorio: false,
  enModificacion: true,
  enLiquidacion: true,
  activo: true,
  ...c,
});

describe('contratos pasados (156)', () => {
  it('cada trámite pide solo sus campos activos', () => {
    const campos = [
      campo({ codigo: 'a', enLiquidacion: false }),
      campo({ codigo: 'b', enModificacion: false }),
      campo({ codigo: 'c', activo: false }),
    ];
    expect(camposPara(campos, 'MODIFICACION').map((c) => c.codigo)).toEqual(['a']);
    expect(camposPara(campos, 'LIQUIDACION').map((c) => c.codigo)).toEqual(['b']);
  });

  it('un documento se pide según a qué contratos va', () => {
    expect(seLePide('AMBOS', true)).toBe(true);
    expect(seLePide('PASADO', true)).toBe(true);
    expect(seLePide('PASADO', false)).toBe(false);
    expect(seLePide('PLATAFORMA', true)).toBe(false);
    expect(seLePide(undefined, false)).toBe(true);
  });

  it('dice qué obligatorio falta y descarta lo que no se pide', () => {
    const { datos, problemas } = validarDatosPasado(
      [campo({ codigo: 'contratista', etiqueta: 'Contratista', obligatorio: true }), campo({ codigo: 'plazo' })],
      { contratista: '  ', plazo: '6 meses', otro: 'no se pide' },
    );
    expect(problemas).toEqual(['Falta contratista']);
    expect(datos).toEqual({ plazo: '6 meses' });
  });

  it('respeta el tipo de cada campo', () => {
    const campos = [
      campo({ codigo: 'valor', etiqueta: 'Valor', tipo: 'MONEDA' }),
      campo({ codigo: 'fecha', etiqueta: 'Fecha', tipo: 'FECHA' }),
      campo({ codigo: 'url', etiqueta: 'Enlace', tipo: 'ENLACE' }),
    ];
    expect(validarDatosPasado(campos, { valor: '1500000', fecha: '2024-03-01', url: 'https://secop.gov.co/x' })).toEqual({
      datos: { valor: 1500000, fecha: '2024-03-01', url: 'https://secop.gov.co/x' },
      problemas: [],
    });
    expect(validarDatosPasado(campos, { valor: 'mucho', fecha: '01/03/2024', url: 'secop' }).problemas).toEqual([
      'Valor debe ser un número',
      'Fecha debe ser una fecha',
      'Enlace debe ser un enlace (http o https)',
    ]);
  });

  it('no deja que el contrato termine antes de firmarse', () => {
    const campos = [
      campo({ codigo: 'fecha_suscripcion', etiqueta: 'Fecha de suscripción', tipo: 'FECHA' }),
      campo({ codigo: 'fecha_terminacion', etiqueta: 'Fecha de terminación', tipo: 'FECHA' }),
    ];
    expect(validarDatosPasado(campos, { fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-04' }).problemas).toEqual([
      'La fecha de terminación no puede ser anterior a la fecha de suscripción',
    ]);
    expect(validarDatosPasado(campos, { fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-05' }).problemas).toEqual([]);
    expect(validarDatosPasado(campos, { fecha_terminacion: '2020-01-01' }).problemas).toEqual([]);
    // Con la terminación apagada en ese trámite no hay qué comparar.
    expect(validarDatosPasado(campos.slice(0, 1), { fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-04' }).problemas).toEqual([]);
  });

  it('el código de un campo nuevo sale de la etiqueta', () => {
    expect(codigoDeCampo('Número de póliza ')).toBe('numero_de_poliza');
  });
});
