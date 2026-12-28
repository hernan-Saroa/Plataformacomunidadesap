import { PassThrough } from 'stream';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * El .ZIP del expediente de punta a punta (168, MEJ-014): el controlador arma
 * un archivo real, con las carpetas que decide `entradasDelPaquete`, y avisa
 * de lo que el disco ya no tiene.
 */
describe('GET /procesos/:id/expediente/zip', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'zip-expediente-'));
  writeFileSync(join(carpeta, 'a.pdf'), 'PDF de prueba');

  let EstudioPrevioController: any;
  beforeAll(() => {
    process.env.HIRING_STORAGE_PATH = carpeta;
    jest.resetModules();
    ({ EstudioPrevioController } = require('./estudio-previo.controller'));
  });

  it('empaca cada archivo en su carpeta y deja un aviso con los que faltan', async () => {
    const service = {
      paqueteDelExpediente: jest.fn().mockResolvedValue({
        nombre: 'Expediente EXP-1.zip',
        entradas: [
          { ruta: '1. ANTECEDENTES/3.1 - hoja de vida.pdf', enDisco: 'a.pdf' },
          { ruta: 'Sin categoría/8.1 Contrato/8.1 - minuta.pdf', enDisco: 'no-esta.pdf' },
        ],
      }),
    };
    const controller = new EstudioPrevioController(service);

    const salida = new PassThrough() as any;
    const cabeceras: Record<string, string> = {};
    salida.setHeader = (k: string, v: string) => (cabeceras[k] = v);
    const trozos: Buffer[] = [];
    salida.on('data', (t: Buffer) => trozos.push(t));
    const terminado = new Promise((ok) => salida.on('end', ok));

    await controller.expedienteZip('p-1', { user: { username: 'abogado', roles: ['ABOGADO'] } }, salida, '3.1');
    await terminado;

    expect(service.paqueteDelExpediente).toHaveBeenCalledWith(
      'p-1',
      '3.1',
      expect.objectContaining({ userName: 'abogado', roles: ['ABOGADO'] }),
    );
    expect(cabeceras['Content-Type']).toBe('application/zip');
    expect(cabeceras['Content-Disposition']).toContain('Expediente EXP-1.zip');

    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(Buffer.concat(trozos));
    const nombres = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    expect(nombres.sort()).toEqual(['1. ANTECEDENTES/3.1 - hoja de vida.pdf', 'LEEME - archivos no disponibles.txt']);
    expect(await zip.file('1. ANTECEDENTES/3.1 - hoja de vida.pdf').async('string')).toBe('PDF de prueba');
    expect(await zip.file('LEEME - archivos no disponibles.txt').async('string')).toContain('8.1 - minuta.pdf');
  });
});
