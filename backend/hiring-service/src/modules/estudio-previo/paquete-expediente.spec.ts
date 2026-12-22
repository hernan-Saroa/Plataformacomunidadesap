import { CargaDelDocumento, entradasDelPaquete, nombreSeguro } from './paquete-expediente';

/** MEJ-014 (168): qué va en el .ZIP del expediente y en qué carpeta. */
describe('entradasDelPaquete', () => {
  const doc = (id: string, numeral: string, original: string, url: string | null = `hiring/files/${id}.pdf`) => ({
    id,
    numeral,
    nombre: original,
    archivoNombreOriginal: original,
    archivoUrl: url,
  });
  const actividades = new Map([
    ['3.1', 'Elaboración de estudios previos'],
    ['8.1', 'Elaboración de contrato'],
  ]);
  const antecedentes = { nombre: 'ANTECEDENTES', orden: 1 };

  it('pone cada archivo en la carpeta de la categoría de su requisito, con el numeral delante', () => {
    const cargas = new Map<string, CargaDelDocumento>([['a', { numeral: '3.1', codigo: 'HOJA_VIDA', sustituido: false }]]);
    const entradas = entradasDelPaquete(
      [doc('a', '3.1', 'hoja de vida.pdf')],
      cargas,
      new Map([['3.1|HOJA_VIDA', antecedentes]]),
      actividades,
    );
    expect(entradas).toEqual([{ ruta: '1. ANTECEDENTES/3.1 - hoja de vida.pdf', enDisco: 'a.pdf' }]);
  });

  it('lo que no tiene categoría va a «Sin categoría», por actividad', () => {
    const entradas = entradasDelPaquete([doc('m', '8.1', 'minuta.docx')], new Map(), new Map(), actividades);
    expect(entradas[0].ruta).toBe('Sin categoría/8.1 Elaboración de contrato/8.1 - minuta.docx');
  });

  it('deja fuera lo sustituido y lo que no tiene archivo', () => {
    const cargas = new Map<string, CargaDelDocumento>([
      ['viejo', { numeral: '3.1', codigo: 'X', sustituido: true }],
      ['nuevo', { numeral: '3.1', codigo: 'X', sustituido: false }],
    ]);
    const entradas = entradasDelPaquete(
      [doc('viejo', '3.1', 'x.pdf'), doc('nuevo', '3.1', 'x.pdf'), doc('snap', '3.1', 'formulario', null)],
      cargas,
      new Map(),
      actividades,
    );
    expect(entradas.map((e) => e.enDisco)).toEqual(['nuevo.pdf']);
  });

  it('numera los nombres repetidos dentro de la misma carpeta', () => {
    const entradas = entradasDelPaquete(
      [doc('a', '3.1', 'soporte.pdf'), doc('b', '3.1', 'soporte.pdf')],
      new Map(),
      new Map(),
      actividades,
    );
    expect(entradas.map((e) => e.ruta.split('/').pop())).toEqual(['3.1 - soporte (2).pdf', '3.1 - soporte.pdf']);
  });

  it('con numeral, solo los de esa actividad', () => {
    const entradas = entradasDelPaquete(
      [doc('a', '3.1', 'a.pdf'), doc('b', '8.1', 'b.pdf')],
      new Map(),
      new Map(),
      actividades,
      '8.1',
    );
    expect(entradas.map((e) => e.enDisco)).toEqual(['b.pdf']);
  });

  describe('el CDP (174, MEJ-017)', () => {
    const deLaEntidad = { nombre: 'DE LA ENTIDAD', orden: 4 };
    const cdps = (vigentes: string[], descartados: string[] = [], categoria: typeof deLaEntidad | null = deLaEntidad) => ({
      vigentes: new Set(vigentes),
      descartados: new Set(descartados),
      categoria,
    });

    it('el soporte vigente va en la categoría que guarda el CDP', () => {
      const entradas = entradasDelPaquete([doc('c', '4.2', 'CDP 2027-0451.pdf')], new Map(), new Map(), actividades, null, cdps(['c']));
      expect(entradas).toEqual([{ ruta: '4. DE LA ENTIDAD/4.2 - CDP 2027-0451.pdf', enDisco: 'c.pdf' }]);
    });

    it('el reemplazado por una corrección y el de un CDP anulado no van: sin duplicados', () => {
      const entradas = entradasDelPaquete(
        [doc('viejo', '4.2', 'CDP.pdf'), doc('nuevo', '4.2', 'CDP.pdf'), doc('anulado', '4.2', 'otro CDP.pdf')],
        new Map(),
        new Map(),
        actividades,
        null,
        cdps(['nuevo'], ['viejo', 'anulado']),
      );
      expect(entradas.map((e) => e.ruta)).toEqual(['4. DE LA ENTIDAD/4.2 - CDP.pdf']);
    });

    it('una corrección sin archivo nuevo deja el mismo soporte: sigue vigente', () => {
      const entradas = entradasDelPaquete([doc('c', '4.2', 'CDP.pdf')], new Map(), new Map(), actividades, null, cdps(['c'], ['c']));
      expect(entradas).toHaveLength(1);
    });

    it('sin categoría marcada, el CDP sigue en «Sin categoría»', () => {
      const entradas = entradasDelPaquete([doc('c', '4.2', 'CDP.pdf')], new Map(), new Map(), actividades, null, cdps(['c'], [], null));
      expect(entradas[0].ruta.startsWith('Sin categoría/4.2')).toBe(true);
    });

    it('los demás adjuntos de la 4.2 no se mueven', () => {
      const entradas = entradasDelPaquete([doc('x', '4.2', 'memorando.pdf')], new Map(), new Map(), actividades, null, cdps(['c']));
      expect(entradas[0].ruta.startsWith('Sin categoría/4.2')).toBe(true);
    });
  });

  describe('los trámites del proceso (BUG-018)', () => {
    const adicional = {
      radicado: 'LIQ-2026-0003',
      tramite: 'Liquidación',
      nombre: 'Concepto financiero',
      archivoNombreOriginal: 'concepto.pdf',
      archivoUrl: 'hiring/files/t1.pdf',
    };

    it('cada trámite va en su carpeta, con la descripción delante del nombre del archivo', () => {
      const entradas = entradasDelPaquete([], new Map(), new Map(), actividades, null, undefined, [adicional]);
      expect(entradas).toEqual([
        { ruta: 'Trámites/LIQ-2026-0003 - Liquidación/Concepto financiero - concepto.pdf', enDisco: 't1.pdf' },
      ]);
    });

    it('la descarga de una actividad no los lleva', () => {
      expect(entradasDelPaquete([], new Map(), new Map(), actividades, '3.1', undefined, [adicional])).toEqual([]);
    });
  });

  it('el nombre no lleva caracteres que rompan la descompresión', () => {
    expect(nombreSeguro('a/b:c*?"<>|.pdf')).toBe('a_b_c______.pdf');
  });
});
