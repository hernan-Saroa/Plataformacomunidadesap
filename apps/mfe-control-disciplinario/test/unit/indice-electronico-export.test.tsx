import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  normalizarTipologiaDocumentalUi,
  ExpedientesElectronicosWorldClass,
} from '../../src/components/ExpedientesElectronicosWorldClass';

const mockDescargarIndiceElectronico = vi.fn(() => Promise.resolve());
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
          id: 'proc-040',
          radicado: 'P-040-2026',
          radicadoProceso: 'P-040-2026',
          createdAt: '2026-08-05T10:00:00Z',
          fechaInicio: '2026-08-05',
          estado: 'INDAGACION_PREVIA',
          etapaActual: 'INDAGACION_PREVIA',
          abogadoAsignadoNombre: 'Dra. Laura Martínez',
          news: {
            disciplinable: { nombre: 'Carlos Gómez', cargo: 'Profesional' },
            denunciante: { nombre: 'Ciudadano 1' },
            conductas: ['Presunto incumplimiento de funciones'],
          },
        },
      ])
    ),
    getMisProcesos: vi.fn(() => Promise.resolve([])),
    getDocumentosExpediente: (...args: any[]) => mockGetDocumentosExpediente(...args),
    getAutosPorProceso: vi.fn(() => Promise.resolve([])),
    descargarIndiceElectronico: (...args: any[]) => mockDescargarIndiceElectronico(...args),
    descargarFuidIndividual: vi.fn(() => Promise.resolve()),
    descargarFuidLote: vi.fn(() => Promise.resolve()),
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

describe('normalizarTipologiaDocumentalUi', () => {
  it('normaliza denominaciones heterogéneas a tipologías oficiales uniformes', () => {
    expect(normalizarTipologiaDocumentalUi('auto')).toBe('Auto');
    expect(normalizarTipologiaDocumentalUi('Auto de Apertura')).toBe('Auto');
    expect(normalizarTipologiaDocumentalUi('acta')).toBe('Acta');
    expect(normalizarTipologiaDocumentalUi('informes')).toBe('Informe');
    expect(normalizarTipologiaDocumentalUi('Quejas y Denuncias')).toBe('Queja');
    expect(normalizarTipologiaDocumentalUi('notificacion')).toBe('Notificación');
    expect(normalizarTipologiaDocumentalUi('oficio')).toBe('Oficio');
    expect(normalizarTipologiaDocumentalUi('evidencia')).toBe('Prueba documental');
  });

  it('infiere tipología desde la descripción cuando el backend envía "otro"', () => {
    expect(normalizarTipologiaDocumentalUi('otro', 'Informe preliminar de revisión.pdf')).toBe('Informe');
    expect(normalizarTipologiaDocumentalUi('otro', 'Acta de declaración testimonial.pdf')).toBe('Acta');
    expect(normalizarTipologiaDocumentalUi('otro', 'Queja inicial ciudadano.pdf')).toBe('Queja');
  });
});

describe('ExpedientesElectronicosWorldClass - Exportación Índice Electrónico EI-FO-020 v01', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocumentosExpediente.mockResolvedValue({
      proceso: { id: 'proc-040', radicadoProceso: 'P-040-2026' },
      documentos: [
        {
          id: 'adj-noticia-40-0',
          nombre: '1789000001_Queja_Inicial.pdf',
          archivoNombre: '1789000001_Queja_Inicial.pdf',
          tipo: 'queja',
          etapa: 'Recepción (Noticia Inicial)',
          tamaño: '120 KB',
          fileSize: 122880,
          fechaCarga: '2026-08-05T10:00:00.000Z',
          descripcion: 'Noticia disciplinaria / queja inicial',
          downloadUrl: '/files/1789000001_Queja_Inicial.pdf',
          metadatos: { esAdjuntoNoticia: true, esAnexo: false },
        },
        {
          id: 'adj-noticia-40-1',
          nombre: '1789000002_Anexo_Soporte.pdf',
          archivoNombre: '1789000002_Anexo_Soporte.pdf',
          tipo: 'anexo',
          etapa: 'Recepción (Noticia Inicial)',
          tamaño: '85 KB',
          fileSize: 87040,
          fechaCarga: '2026-08-05T10:05:00.000Z',
          descripcion: 'Anexo adjunto a la noticia disciplinaria original',
          downloadUrl: '/files/1789000002_Anexo_Soporte.pdf',
          metadatos: { esAdjuntoNoticia: true, esAnexo: true },
        },
        {
          id: 'auto-40-1',
          nombre: 'AUTO_APERTURA_INDAGACION 040',
          archivoNombre: 'Auto-040.pdf',
          tipo: 'auto',
          etapa: 'Indagación Previa',
          tamaño: '250 KB',
          fileSize: 256000,
          fechaCarga: '2026-08-10T15:00:00.000Z',
          descripcion: 'Apertura de indagación previa por presuntas irregularidades',
          downloadUrl: '/disciplinary-autos/auto-40-1/pdf',
          metadatos: { esAutoDigital: true, estado: 'APROBADO', tipoAuto: 'AUTO_APERTURA_INDAGACION', numero: '040' },
        },
      ],
    });
  });

  it('invoca descargarIndiceElectronico con tipologías normalizadas, anexos vinculados, fechas dd/mm/aaaa y enlaces URL en Acceso', async () => {
    render(<ExpedientesElectronicosWorldClass />);

    await waitFor(() => {
      expect(screen.getByText('P-040-2026')).toBeInTheDocument();
    });

    const btnExportarIndice = screen.getAllByRole('button', { name: /Exportar Índice/i })[0];
    fireEvent.click(btnExportarIndice);

    await waitFor(() => {
      expect(mockDescargarIndiceElectronico).toHaveBeenCalledTimes(1);
    });

    const [expedienteId, expedientePayload, documentosPayload, filename] =
      mockDescargarIndiceElectronico.mock.calls[0];

    expect(expedienteId).toBe('proc-040');
    expect(filename).toBe('IndiceElectronico_P-040-2026.xlsx');
    expect(expedientePayload.asunto).toBe('Presunto incumplimiento de funciones');
    expect(expedientePayload.responsable).toBe('Dra. Laura Martínez');

    expect(documentosPayload).toHaveLength(3);

    // 1. Queja inicial
    expect(documentosPayload[0].tipologiaDocumental).toBe('Queja');
    expect(documentosPayload[0].fechaCreacion).toBe('05/08/2026');
    expect(documentosPayload[0].urlAcceso).toMatch(/^https?:\/\//);
    expect(documentosPayload[0].esAdjuntoNoticia).toBe(true);

    // 2. Anexo vinculado
    expect(documentosPayload[1].esAnexo).toBe(true);
    expect(documentosPayload[1].esAdjuntoNoticia).toBe(true);
    expect(documentosPayload[1].urlAcceso).toMatch(/^https?:\/\//);

    // 3. Auto de apertura
    expect(documentosPayload[2].tipologiaDocumental).toBe('Auto');
    expect(documentosPayload[2].fechaCreacion).toBe('10/08/2026');
    expect(documentosPayload[2].urlAcceso).toMatch(/^https?:\/\//);
    expect(documentosPayload[2].descripcionDetallada).toContain('Apertura de indagación previa');
  });
});
