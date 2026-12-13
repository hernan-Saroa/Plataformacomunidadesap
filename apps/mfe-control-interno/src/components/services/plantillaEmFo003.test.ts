// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/assets/plantillas/EM-FO-003-v03-informe-auditoria.docx?url', () => ({ default: '' }));
vi.mock('../../../../services/api/controlInternoService', () => ({ default: {} }));

import { rellenarPlantillaWord } from './plantillaWord';
import { datosInformePreliminar } from './informeWordEM-FO-003';

/** Llena la plantilla real EM-FO-003 y devuelve el texto del documento. */
async function textoDelInforme(tipo: 'preliminar' | 'final', plazoDias?: number): Promise<string> {
  const ruta = resolve(__dirname, '../../assets/plantillas/EM-FO-003-v03-informe-auditoria.docx');
  const plantilla = readFileSync(ruta);
  const datos = datosInformePreliminar({ auditoria: { nombre: 'Auditoría X' }, hallazgos: [], tipo, plazoDias });
  const blob = await rellenarPlantillaWord(plantilla.buffer.slice(plantilla.byteOffset, plantilla.byteOffset + plantilla.byteLength) as ArrayBuffer, datos);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const xml = await zip.file('word/document.xml')!.async('string');
  return xml.replace(/<[^>]+>/g, '');
}

describe('plantilla EM-FO-003 (EFDS-2518)', () => {
  it('el informe final dice el plazo del plan de mejoramiento y no deja etiquetas', async () => {
    const texto = await textoDelInforme('final', 45);
    expect(texto).toContain('Informe final de auditoría');
    expect(texto).toContain('el área auditada cuenta con 45 días calendario, contados a partir de la notificación de este informe final');
    expect(texto).not.toMatch(/\{[#/@]?\w+\}/);
  });

  it('el preliminar no trae el párrafo del plan de mejoramiento', async () => {
    const texto = await textoDelInforme('preliminar');
    expect(texto).not.toContain('Plan de mejoramiento:');
    expect(texto).not.toMatch(/\{[#/@]?\w+\}/);
  });
});
