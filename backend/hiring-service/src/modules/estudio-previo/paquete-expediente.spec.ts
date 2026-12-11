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

  it('el nombre no lleva caracteres que rompan la descompresión', () => {
    expect(nombreSeguro('a/b:c*?"<>|.pdf')).toBe('a_b_c______.pdf');
  });
});
