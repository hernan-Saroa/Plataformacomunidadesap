import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { decodificarNombreZip, esArchivoZip, leerContenidoZip, tamanoLegible } from './contenidoZip';

describe('esArchivoZip (EFDS-2508)', () => {
  it('reconoce el .zip por el tipo o por la extensión, aunque el nombre no la traiga', () => {
    expect(esArchivoZip({ tipoMime: 'application/x-zip-compressed', nombre: 'files (6)' })).toBe(true);
    expect(esArchivoZip({ tipoMime: 'application/zip' })).toBe(true);
    expect(esArchivoZip({ tipoMime: 'application/octet-stream', nombreArchivo: 'soportes.ZIP' })).toBe(true);
    expect(esArchivoZip({ tipoMime: 'application/pdf', nombre: 'acta.pdf' })).toBe(false);
  });
});

describe('leerContenidoZip', () => {
  it('lista los archivos con su carpeta y tamaño, sin las carpetas, ordenados por ruta', async () => {
    const zip = new JSZip();
    zip.file('Soportes/acta 10.pdf', 'x'.repeat(10));
    zip.file('Soportes/acta 2.pdf', 'x'.repeat(2));
    zip.file('Índice de información.xlsx', 'abc');
    zip.folder('Vacía');
    const datos = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

    const c = await leerContenidoZip(datos);
    expect(c.archivos.map((a) => a.ruta)).toEqual(['Índice de información.xlsx', 'Soportes/acta 2.pdf', 'Soportes/acta 10.pdf']);
    expect(c.archivos[1]).toMatchObject({ nombre: 'acta 2.pdf', carpeta: 'Soportes', tamano: 2 });
    expect(c.archivos[0].carpeta).toBe('');
    expect(c.totalBytes).toBe(15);
  });

  it('las carpetas guardadas con "\\" (Compress-Archive de Windows) se separan igual que con "/"', async () => {
    const zip = new JSZip();
    zip.file('Actas\\Acta de apertura.pdf', 'abc');
    zip.file('Evidencias\\Área financiera\\conciliación.csv', 'x');
    const c = await leerContenidoZip(await zip.generateAsync({ type: 'uint8array' }));
    expect(c.archivos.map((a) => [a.carpeta, a.nombre])).toEqual([
      ['Actas', 'Acta de apertura.pdf'],
      ['Evidencias/Área financiera', 'conciliación.csv'],
    ]);
  });

  it('un archivo que no es .zip da un mensaje claro', async () => {
    await expect(leerContenidoZip(new TextEncoder().encode('no soy un zip'))).rejects.toThrow('No se pudo leer el contenido del .zip');
  });
});

describe('decodificarNombreZip', () => {
  it('UTF-8 se lee tal cual', () => {
    expect(decodificarNombreZip(new TextEncoder().encode('Información técnica.pdf'))).toBe('Información técnica.pdf');
  });

  it('los nombres del Explorador de Windows (página 850) conservan tildes y eñes', () => {
    // "Año Área Índice Ópera Único.pdf" en página de códigos 850
    const bytes = Uint8Array.from([
      0x41, 0xa4, 0x6f, 0x20, 0xb5, 0x72, 0x65, 0x61, 0x20, 0xd6, 0x6e, 0x64, 0x69, 0x63, 0x65, 0x20,
      0xe0, 0x70, 0x65, 0x72, 0x61, 0x20, 0xe9, 0x6e, 0x69, 0x63, 0x6f, 0x2e, 0x70, 0x64, 0x66,
    ]);
    expect(decodificarNombreZip(bytes)).toBe('Año Área Índice Ópera Único.pdf');
  });
});

describe('tamanoLegible', () => {
  it('formatea en B, KB y MB', () => {
    expect(tamanoLegible(null)).toBe('—');
    expect(tamanoLegible(512)).toBe('512 B');
    expect(tamanoLegible(1536)).toBe('1,5 KB');
    expect(tamanoLegible(31.3 * 1024 * 1024)).toBe('31,3 MB');
  });
});
