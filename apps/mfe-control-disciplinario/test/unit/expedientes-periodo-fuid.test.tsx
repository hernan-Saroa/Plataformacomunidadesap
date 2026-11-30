import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  getFechaHoyYYYYMMDD,
  cumpleFiltroPeriodo,
  ExpedientesElectronicosWorldClass,
} from '../../src/components/ExpedientesElectronicosWorldClass';

// Mock dependencies required for rendering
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
  },
}));

vi.mock('../../services/api/authService', () => ({
  authService: {
    hasPermission: vi.fn(() => true),
    getCurrentUser: vi.fn(() => ({
      id: 'usr-1',
      fullName: 'Dr. Alejandro Morales',
      name: 'Dr. Alejandro Morales',
      cargo: 'Jefe de Control Interno Disciplinario',
    })),
    isSuperAdmin: vi.fn(() => true),
  },
}));

vi.mock('../../../services/api/disciplinary.service', () => ({
  disciplinaryService: {
    getAllProcesos: vi.fn(() =>
      Promise.resolve([
        {
          id: 'proc-001',
          radicado: 'CD-2026-001',
          radicadoProceso: 'CD-2026-001',
          createdAt: '2026-11-25T10:00:00Z',
          fechaInicio: '2026-11-25',
          estado: 'investigacion',
          etapaActual: 'Investigación Disciplinaria',
          tipoProceso: 'Investigación',
          news: {
            disciplinable: { nombre: 'Funcionario Prueba 1', cargo: 'Profesional' },
            denunciante: { nombre: 'Quejoso 1' },
          },
        },
        {
          id: 'proc-002',
          radicado: 'CD-2024-080',
          radicadoProceso: 'CD-2024-080',
          createdAt: '2024-10-15T08:00:00Z',
          fechaInicio: '2024-10-15',
          estado: 'indagacion',
          etapaActual: 'Indagación Previa',
          tipoProceso: 'Indagación',
          news: {
            disciplinable: { nombre: 'Funcionario Histórico', cargo: 'Técnico' },
            denunciante: { nombre: 'Quejoso Histórico' },
          },
        },
      ])
    ),
    getMisProcesos: vi.fn(() => Promise.resolve([])),
    getDocumentosExpediente: vi.fn(() => Promise.resolve([])),
    getAutosPorProceso: vi.fn(() => Promise.resolve([])),
    descargarFuidIndividual: vi.fn(() => Promise.resolve()),
    descargarFuidLote: vi.fn(() => Promise.resolve()),
    getAbsoluteFileUrl: vi.fn((url: string) => url),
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

describe('getFechaHoyYYYYMMDD', () => {
  it('genera formato YYYY-MM-DD usando la fecha local', () => {
    const fecha = new Date(2026, 10, 25); // 25 de noviembre de 2026 (mes 10 es noviembre)
    expect(getFechaHoyYYYYMMDD(fecha)).toBe('2026-11-25');
  });

  it('rellena con cero los meses y días menores a 10', () => {
    const fecha = new Date(2026, 0, 5); // 5 de enero de 2026
    expect(getFechaHoyYYYYMMDD(fecha)).toBe('2026-01-05');
  });

  it('maneja correctamente fin de año', () => {
    const fecha = new Date(2026, 11, 31); // 31 de diciembre de 2026
    expect(getFechaHoyYYYYMMDD(fecha)).toBe('2026-12-31');
  });

  it('maneja años bisiestos (29 de febrero)', () => {
    const fecha = new Date(2024, 1, 29); // 29 de febrero de 2024
    expect(getFechaHoyYYYYMMDD(fecha)).toBe('2024-02-29');
  });

  it('sin argumentos toma la fecha actual del sistema con formato correcto', () => {
    const resultado = getFechaHoyYYYYMMDD();
    expect(resultado).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const ahora = new Date();
    const yyyy = ahora.getFullYear();
    const mm = String(ahora.getMonth() + 1).padStart(2, '0');
    const dd = String(ahora.getDate()).padStart(2, '0');
    expect(resultado).toBe(`${yyyy}-${mm}-${dd}`);
  });
});

describe('cumpleFiltroPeriodo', () => {
  it('retorna true si el expediente no tiene fechaInicio (no descarta registros sin fecha)', () => {
    expect(cumpleFiltroPeriodo(undefined, '2026-01-01', '2026-12-31')).toBe(true);
    expect(cumpleFiltroPeriodo(null, '2026-01-01', '2026-12-31')).toBe(true);
    expect(cumpleFiltroPeriodo('', '2026-01-01', '2026-12-31')).toBe(true);
  });

  it('retorna true si no hay filtros de fecha aplicados', () => {
    expect(cumpleFiltroPeriodo('2026-11-25', '', '')).toBe(true);
  });

  it('estado inicial nuevo: fechaInicio="" y fechaFin="2026-11-25" (fecha prueba QA)', () => {
    const fechaFinHoy = '2026-11-25';

    // Acepta expedientes históricos (2024, 2025 y antes de hoy) porque fechaInicio está vacía
    expect(cumpleFiltroPeriodo('2024-10-15', '', fechaFinHoy)).toBe(true);
    expect(cumpleFiltroPeriodo('2025-01-08', '', fechaFinHoy)).toBe(true);
    expect(cumpleFiltroPeriodo('2026-08-01', '', fechaFinHoy)).toBe(true);
    expect(cumpleFiltroPeriodo('2026-10-14', '', fechaFinHoy)).toBe(true);
    expect(cumpleFiltroPeriodo('2026-11-25', '', fechaFinHoy)).toBe(true);

    // Rechaza expedientes con fecha futura a la prueba
    expect(cumpleFiltroPeriodo('2026-11-26', '', fechaFinHoy)).toBe(false);
  });

  it('reproduce y valida corrección del BUG reportado: fechaFin quemada en 2026-10-14', () => {
    const fechaExpedientePrueba = '2026-11-25';

    // Con el bug anterior (fechaFin quemada en 2026-10-14):
    const conBugAnterior = cumpleFiltroPeriodo(fechaExpedientePrueba, '2026-08-01', '2026-10-14');
    expect(conBugAnterior).toBe(false); // ❌ El expediente del 25/11/2026 se perdía

    // Con la corrección (fechaFin dinámica al día de la prueba 2026-11-25 y fechaInicio vacía):
    const conCorreccion = cumpleFiltroPeriodo(fechaExpedientePrueba, '', '2026-11-25');
    expect(conCorreccion).toBe(true); // ✅ El expediente del 25/11/2026 es visible
  });

  it('filtra correctamente cuando el usuario ingresa un rango explícito', () => {
    const fechaInicio = '2026-09-01';
    const fechaFin = '2026-10-31';

    // Dentro del rango
    expect(cumpleFiltroPeriodo('2026-09-01', fechaInicio, fechaFin)).toBe(true);
    expect(cumpleFiltroPeriodo('2026-10-15', fechaInicio, fechaFin)).toBe(true);
    expect(cumpleFiltroPeriodo('2026-10-31', fechaInicio, fechaFin)).toBe(true);

    // Fuera del rango
    expect(cumpleFiltroPeriodo('2026-08-31', fechaInicio, fechaFin)).toBe(false);
    expect(cumpleFiltroPeriodo('2026-11-01', fechaInicio, fechaFin)).toBe(false);
  });

  it('normaliza fechas en formato ISO con timestamp (split "T")', () => {
    expect(cumpleFiltroPeriodo('2026-11-25T14:30:00.000Z', '', '2026-11-25')).toBe(true);
    expect(cumpleFiltroPeriodo('2026-11-26T00:00:00.000Z', '', '2026-11-25')).toBe(false);
  });
});

describe('ExpedientesElectronicosWorldClass - Filtro Periodo en UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inicializa Fecha final con la fecha del día y Fecha inicio vacía', async () => {
    render(<ExpedientesElectronicosWorldClass />);

    await waitFor(() => {
      expect(screen.getByText('Periodo:')).toBeInTheDocument();
    });

    const inputsFecha = screen.getAllByDisplayValue(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$|^$/);
    const hoyEsperado = getFechaHoyYYYYMMDD();

    // Fecha final debe tener el día de hoy
    const inputFechaFinal = screen.getByDisplayValue(hoyEsperado);
    expect(inputFechaFinal).toBeInTheDocument();

    // No debe existir ningún input con la fecha quemada 2026-10-14 ni 2026-08-01
    expect(screen.queryByDisplayValue('2026-10-14')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('2026-08-01')).not.toBeInTheDocument();
  });

  it('muestra el botón "Restablecer" al cambiar las fechas y restablece al hacer clic', async () => {
    render(<ExpedientesElectronicosWorldClass />);

    await waitFor(() => {
      expect(screen.getByText('Periodo:')).toBeInTheDocument();
    });

    const hoyEsperado = getFechaHoyYYYYMMDD();
    const inputFechaFinal = screen.getByDisplayValue(hoyEsperado);

    // Al inicio no debe estar visible el botón Restablecer
    expect(screen.queryByRole('button', { name: /restablecer/i })).not.toBeInTheDocument();

    // Cambiamos la fecha final
    fireEvent.change(inputFechaFinal, { target: { value: '2026-10-01' } });

    // Ahora debe aparecer el botón Restablecer
    const btnRestablecer = screen.getByRole('button', { name: /restablecer/i });
    expect(btnRestablecer).toBeInTheDocument();

    // Hacemos clic en Restablecer
    fireEvent.click(btnRestablecer);

    // Vuelve a tener la fecha de hoy y el botón se oculta
    expect(screen.getByDisplayValue(hoyEsperado)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /restablecer/i })).not.toBeInTheDocument();
  });
});
