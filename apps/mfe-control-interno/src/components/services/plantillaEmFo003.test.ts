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
async function textoDelInforme(
  tipo: 'preliminar' | 'final' | 'ejecutivo',
  plazoDias?: number,
  extra: Partial<Parameters<typeof datosInformePreliminar>[0]> = {},
): Promise<string> {
  const ruta = resolve(__dirname, '../../assets/plantillas/EM-FO-003-v03-informe-auditoria.docx');
  const plantilla = readFileSync(ruta);
  const datos = datosInformePreliminar({ auditoria: { nombre: 'Auditoría X' }, hallazgos: [], tipo, plazoDias, ...extra });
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

describe('informe ejecutivo en la plantilla EM-FO-003 (EFDS-2521)', () => {
  const auditoria = {
    nombre: 'Auditoría a Tesorería',
    procesoAuditado: 'Gestión Financiera',
    responsableAreaNombre: 'María Pérez Gómez',
    responsableAreaCargo: 'Coordinadora del Grupo de Tesorería',
    auditorLider: { nombre: 'Carlos Ruiz', cargo: 'Auditor Líder' },
    equipoAuditores: [{ nombre: 'Ana Torres', rol: 'Auditor' }, { nombre: 'Luis Mora', rol: 'Auditor' }],
  };
  const hallazgos = [
    { titulo: 'Conciliaciones sin firma', descripcion: 'Conciliaciones sin firma', estado: 'ratificado', decisionAuditor: 'ratificado', createdAt: '2026-01-01' },
    { titulo: 'Hallazgo retirado', descripcion: 'Hallazgo retirado', estado: 'retirado', decisionAuditor: 'retirado', createdAt: '2026-01-02' },
  ];
  const datosOficina = { jefeOci: 'Mario Bernal Rodríguez' };

  it('usa la misma plantilla, dice que es ejecutivo, trae las observaciones y el plazo, y no deja etiquetas', async () => {
    const texto = await textoDelInforme('ejecutivo', 30, {
      auditoria, hallazgos, datosOficina, observacionesFinales: 'Se recomienda fortalecer los controles de tesorería.',
    });
    expect(texto).toContain('Informe ejecutivo de auditoría de evaluación y seguimiento.');
    expect(texto).toContain('Se recomienda fortalecer los controles de tesorería.');
    expect(texto).toContain('cuenta con 30 días calendario');
    expect(texto).toContain('Conciliaciones sin firma');
    expect(texto).not.toContain('Hallazgo retirado');
    expect(texto).not.toMatch(/\{[#/@]?\w+\}/);
  });

  it('no incluye nombres de personas: responsables, equipo y firmas van por cargo', async () => {
    const texto = await textoDelInforme('ejecutivo', 30, { auditoria, hallazgos, datosOficina, observacionesFinales: 'Conclusión.' });
    for (const nombre of ['María Pérez', 'Carlos Ruiz', 'Ana Torres', 'Luis Mora', 'Mario Bernal']) {
      expect(texto).not.toContain(nombre);
    }
    expect(texto).toContain('Coordinadora del Grupo de Tesorería');
    expect(texto).toContain('Auditor Líder – Oficina de Control Interno');
    expect(texto).toContain('Auditor (2) – Oficina de Control Interno');
    expect(texto).toContain('Aprobó: Jefe de la Oficina de Control Interno');
  });

  it('sin cargo del responsable se identifica como líder del proceso', () => {
    const d: any = datosInformePreliminar({
      auditoria: { ...auditoria, responsableAreaCargo: '' }, hallazgos: [], tipo: 'ejecutivo',
    });
    expect(d.responsables).toBe('Líder del proceso Gestión Financiera');
  });

  it('el final sí conserva los nombres (no cambia)', async () => {
    const texto = await textoDelInforme('final', 30, { auditoria, hallazgos, datosOficina });
    expect(texto).toContain('María Pérez Gómez');
    expect(texto).toContain('Hallazgo retirado');
  });
});
