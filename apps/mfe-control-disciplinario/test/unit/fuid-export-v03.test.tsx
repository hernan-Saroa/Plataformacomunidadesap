import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ExpedientesElectronicosWorldClass } from '../../src/components/ExpedientesElectronicosWorldClass';

const mockDescargarFuidIndividual = vi.fn(() => Promise.resolve());
const mockDescargarFuidLote = vi.fn(() => Promise.resolve());
const mockGetDocumentosExpediente = vi.fn();

vi.mock('../../../services/api/authService', () => ({
  authService: {
    hasPermission: vi.fn(() => true),
    getCurrentUser: vi.fn(() => ({
      id: 'usr-1',
      fullName: 'Dr. Alejandro Morales',
      name: 'Dr. Alejandro Morales',
      cargo: 'Jefe de Control Interno Disciplinario',
    })),
    isSuperAdmin: vi.fn(() => true),
    getToken: vi.fn(() => ''),
  },
}));

vi.mock('../../../services/api/disciplinary.service', () => ({
  disciplinaryService: {
    getAllProcesos: vi.fn(() =>
      Promise.resolve([
        {
          id: 'proc-051',
          radicado: 'P-051-2026',
          radicadoProceso: 'P-051-2026',
          createdAt: '2026-08-01T10:00:00Z',
          fechaInicio: '2026-08-01',
          estado: 'EN_PROCESO',
          etapaActual: 'INDAGACION_PREVIA',
          abogadoAsignadoNombre: 'Dra. Laura Martínez',
          news: {
            disciplinable: { nombre: 'Persona Reservada Disciplinado', cargo: 'Profesional' },
            denunciante: { nombre: 'Ciudadano 1' },
            conductas: ['Presunto incumplimiento de funciones'],
          },
        },
        {
          id: 'proc-053',
          radicado: 'P-053-2026',
          radicadoProceso: 'P-053-2026',
          createdAt: '2026-09-01T10:00:00Z',
          fechaInicio: '2026-09-01',
          estado: 'EN_PROCESO',
          etapaActual: 'VALORACION',
          abogadoAsignadoNombre: 'Dr. Carlos Ruiz',
          news: {
            disciplinable: { nombre: 'Otro Disciplinado Reservado', cargo: 'Técnico' },
            denunciante: { nombre: 'Ciudadano 2' },
            conductas: ['Presunta irregularidad administrativa'],
          },
        },
      ])
    ),
    getMisProcesos: vi.fn(() => Promise.resolve([])),
    getDocumentosExpediente: (...args: any[]) => mockGetDocumentosExpediente(...args),
    getAutosPorProceso: vi.fn(() => Promise.resolve([])),
    descargarIndiceElectronico: vi.fn(() => Promise.resolve()),
    descargarFuidIndividual: (...args: any[]) => mockDescargarFuidIndividual(...args),
    descargarFuidLote: (...args: any[]) => mockDescargarFuidLote(...args),
    getAbsoluteFileUrl: vi.fn((url: string) => `https://esap-qa.fabricasoftware.co/control-disciplinario${url}`),
  },
}));

vi.mock('../../../services/api/apiClient', () => ({
  apiClient: {
    get: vi.fn(() => Promise.resolve([])),
    post: vi.fn(() => Promise.resolve({})),
  },
}));

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
  Toaster: () => null,
}));

describe('ExpedientesElectronicosWorldClass - Exportación FUID oficial EI-FO-003 v03', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocumentosExpediente.mockImplementation((processId: string) => {
      if (processId === 'proc-051') {
        return Promise.resolve({
          proceso: { id: 'proc-051', radicadoProceso: 'P-051-2026' },
          documentos: [
            {
              id: 'doc-1',
              nombre: 'Queja_Inicial.pdf',
              archivoNombre: 'Queja_Inicial.pdf',
              tipo: 'queja',
              tamaño: '512 KB',
              fileSize: 512 * 1024,
              fechaCarga: '2026-08-05T09:00:00.000Z',
              metadatos: { esAdjuntoNoticia: true, esAnexo: false },
            },
            {
              id: 'doc-2',
              nombre: 'Anexo_Posterior.pdf',
              archivoNombre: 'Anexo_Posterior.pdf',
              tipo: 'anexo',
              tamaño: '512 KB',
              fileSize: 512 * 1024,
              fechaCarga: '2026-11-28T09:00:00.000Z',
              metadatos: { esAdjuntoNoticia: true, esAnexo: true },
            },
            {
              id: 'doc-3',
              nombre: 'AUTO_APERTURA_INDAGACION 051',
              archivoNombre: 'Auto-051.pdf',
              tipo: 'auto',
              tamaño: '1024 KB',
              fileSize: 1024 * 1024,
              fechaCarga: '2026-10-20T15:00:00.000Z',
              metadatos: { esAutoDigital: true, estado: 'APROBADO' },
            },
          ],
        });
      }
      return Promise.resolve({
        proceso: { id: processId, radicadoProceso: 'P-053-2026' },
        documentos: [
          {
            id: 'doc-53-1',
            nombre: 'Oficio_Valoracion.pdf',
            archivoNombre: 'Oficio_Valoracion.pdf',
            tipo: 'oficio',
            tamaño: '256 KB',
            fileSize: 256 * 1024,
            fechaCarga: '2026-09-15T10:00:00.000Z',
          },
        ],
      });
    });
  });

  it('exporta FUID individual con descriptor = radicado, fechas extremas de docs principales en abierto, sin datos reservados y estado consistente', async () => {
    render(<ExpedientesElectronicosWorldClass />);

    await waitFor(() => {
      expect(screen.getByText('P-051-2026')).toBeInTheDocument();
    });

    const btnFuid = screen.getByTitle('Exportar FUID de P-051-2026');
    fireEvent.click(btnFuid);

    await waitFor(() => {
      expect(mockDescargarFuidIndividual).toHaveBeenCalledTimes(1);
    });

    const [processId, item, header] = mockDescargarFuidIndividual.mock.calls[0];

    expect(processId).toBe('proc-051');
    // Descriptor siempre con el radicado, nunca vacío ni "NED: ..."
    expect(item.descriptorIdentificacion).toBe('P-051-2026');
    // Nombre de unidad documental descriptivo sin exponer el nombre reservado del disciplinado
    expect(item.nombreUnidadDocumental).toBe(
      'Expediente Disciplinario P-051-2026 – Presunto incumplimiento de funciones',
    );
    expect(item.nombreUnidadDocumental).not.toContain('Persona Reservada');
    // Fechas extremas reales de los documentos principales (excluyendo anexo del 2026/11/28) incluso en expediente abierto
    expect(item.fechaExtremaInicial).toBe('2026/08/05');
    expect(item.fechaExtremaFinal).toBe('2026/10/20');
    // Tamaño total en MB (512 KB + 512 KB + 1024 KB = 2.00 MB) y conteo exacto (3)
    expect(item.cantidadDocumentos).toBe(3);
    expect(item.tamanoDocumentos).toBe('2.00 MB');
    // Notas / Observaciones con estado consistente
    expect(item.estado).toBe('Indagación');
    expect(item.notas).toBe('Estado: Indagación');
    // Header de firmas
    expect(header.elaboradoPor).toBe('Dr. Alejandro Morales');
    expect(header.cargoElaboradoPor).toBe('Jefe de Control Interno Disciplinario');
  });

  it('exporta FUID en lote con ambos expedientes debidamente diligenciados', async () => {
    render(<ExpedientesElectronicosWorldClass />);

    await waitFor(() => {
      expect(screen.getByText('P-051-2026')).toBeInTheDocument();
      expect(screen.getByText('P-053-2026')).toBeInTheDocument();
    });

    const btnTodos = screen.getByRole('button', { name: /Exportar todos los FUID/i });
    fireEvent.click(btnTodos);

    await waitFor(() => {
      expect(mockDescargarFuidLote).toHaveBeenCalledTimes(1);
    });

    const [items] = mockDescargarFuidLote.mock.calls[0];
    expect(items.length).toBeGreaterThanOrEqual(2);
    const p051 = items.find((i: any) => i.radicado === 'P-051-2026');
    const p053 = items.find((i: any) => i.radicado === 'P-053-2026');
    expect(p051).toBeDefined();
    expect(p051.descriptorIdentificacion).toBe('P-051-2026');
    expect(p051.estado).toBe('Indagación');
    expect(p053).toBeDefined();
    expect(p053.descriptorIdentificacion).toBe('P-053-2026');
    expect(p053.fechaExtremaInicial).toBe('2026/09/15');
    expect(p053.fechaExtremaFinal).toBe('2026/09/15');
    expect(p053.estado).toBe('Valoración');
    expect(p053.notas).toBe('Estado: Valoración');
  });
});
