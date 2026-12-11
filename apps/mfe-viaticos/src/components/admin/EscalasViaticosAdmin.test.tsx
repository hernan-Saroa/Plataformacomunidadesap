import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EscalasViaticosAdmin from './EscalasViaticosAdmin';

vi.mock('../../services/api/viaticosService', () => {
  const mockObtenerEscalasLocal = vi.fn();
  const mockCrearEscalaLocal = vi.fn();
  const mockActualizarEscalaLocal = vi.fn();
  const mockEliminarEscalaLocal = vi.fn();
  const mockObtenerAuditoriaLocal = vi.fn();
  return {
    default: {
      obtenerEscalas: mockObtenerEscalasLocal,
      crearEscala: mockCrearEscalaLocal,
      actualizarEscala: mockActualizarEscalaLocal,
      eliminarEscala: mockEliminarEscalaLocal,
      obtenerAuditoriaEscalas: mockObtenerAuditoriaLocal,
    },
  };
});

describe('EscalasViaticosAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('debe renderizar la tabla de escalas con vigencia por fecha y auditoría de última modificación', async () => {
    const { default: viaticosService } = await import('../../services/api/viaticosService');
    (viaticosService.obtenerEscalas as any).mockResolvedValue([
      {
        id: 1,
        decretoVigente: 'Decreto 314',
        anoVigencia: 2026,
        vigenciaDesde: '2026-01-01',
        vigenciaHasta: '2026-12-31',
        rangoMinimo: 4500000,
        rangoMaximo: 5500000,
        tarifaDiaria: 650000,
        activo: true,
        actualizadoPor: 'coordinador.qa.viaticos@esap.edu.co',
        actualizadoEn: '2026-12-09T15:30:00.000Z',
        creadoEn: '2026-01-01T00:00:00.000Z',
      },
    ]);

    render(<EscalasViaticosAdmin />);
    await waitFor(() => {
      expect(screen.getByText('Decreto 314')).toBeDefined();
      expect(screen.getByText('2026')).toBeDefined();
      expect(screen.getByText(/01\/01\/2026/)).toBeDefined();
      expect(screen.getByText(/31\/12\/2026/)).toBeDefined();
      expect(screen.getByText('$4.500.000')).toBeDefined();
      expect(screen.getByText('$5.500.000')).toBeDefined();
      expect(screen.getByText('$650.000')).toBeDefined();
      expect(screen.getByText('coordinador.qa.viaticos@esap.edu.co')).toBeDefined();
    });
  });

  it('debe mostrar error si falla la carga de escalas', async () => {
    const { default: viaticosService } = await import('../../services/api/viaticosService');
    (viaticosService.obtenerEscalas as any).mockRejectedValue(new Error('Error de red'));

    render(<EscalasViaticosAdmin />);
    await waitFor(() => {
      expect(screen.getByText('Error cargando escalas')).toBeDefined();
    });
  });

  it('debe abrir el modal de nueva escala con campos Vigencia Desde y Vigencia Hasta', async () => {
    const { default: viaticosService } = await import('../../services/api/viaticosService');
    (viaticosService.obtenerEscalas as any).mockResolvedValue([]);

    render(<EscalasViaticosAdmin />);
    await waitFor(() => {
      expect(screen.getByText('Nueva Escala')).toBeDefined();
    });

    fireEvent.click(screen.getByText('Nueva Escala'));

    await waitFor(() => {
      const h3 = screen.getAllByText('Nueva Escala').find((el) => el.tagName === 'H3');
      expect(h3).toBeDefined();
      expect(screen.getByLabelText('Decreto Vigente')).toBeDefined();
      expect(screen.getByLabelText('Vigencia Desde')).toBeDefined();
      expect(screen.getByLabelText('Vigencia Hasta')).toBeDefined();
      expect(screen.getAllByText('Rango Mínimo').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Tarifa Diaria').length).toBeGreaterThan(0);
    });
  });

  it('debe guardar una escala enviando vigenciaDesde y vigenciaHasta', async () => {
    const { default: viaticosService } = await import('../../services/api/viaticosService');
    (viaticosService.obtenerEscalas as any).mockResolvedValue([]);
    (viaticosService.crearEscala as any).mockResolvedValue({
      id: 1,
      decretoVigente: 'Decreto 314',
      anoVigencia: 2026,
      vigenciaDesde: '2026-07-01',
      vigenciaHasta: '2026-12-31',
      rangoMinimo: 0,
      rangoMaximo: 0,
      tarifaDiaria: 0,
      activo: true,
    });

    render(<EscalasViaticosAdmin />);
    await waitFor(() => {
      expect(screen.getByText('Nueva Escala')).toBeDefined();
    });

    fireEvent.click(screen.getByText('Nueva Escala'));

    await waitFor(() => {
      expect(screen.getByLabelText('Vigencia Desde')).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText('Vigencia Desde'), { target: { value: '2026-07-01' } });
    fireEvent.change(screen.getByLabelText('Vigencia Hasta'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByText('Guardar'));

    await waitFor(() => {
      expect(viaticosService.crearEscala).toHaveBeenCalledWith(
        expect.objectContaining({
          vigenciaDesde: '2026-07-01',
          vigenciaHasta: '2026-12-31',
        }),
      );
    });
  });

  it('debe validar que Vigencia Hasta no sea anterior a Vigencia Desde', async () => {
    const { default: viaticosService } = await import('../../services/api/viaticosService');
    (viaticosService.obtenerEscalas as any).mockResolvedValue([]);

    render(<EscalasViaticosAdmin />);
    await waitFor(() => {
      expect(screen.getByText('Nueva Escala')).toBeDefined();
    });

    fireEvent.click(screen.getByText('Nueva Escala'));
    fireEvent.change(screen.getByLabelText('Vigencia Desde'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByLabelText('Vigencia Hasta'), { target: { value: '2026-05-01' } });
    fireEvent.click(screen.getByText('Guardar'));

    await waitFor(() => {
      expect(
        screen.getByText('La fecha de vigencia hasta no puede ser anterior a la fecha de vigencia desde.'),
      ).toBeDefined();
      expect(viaticosService.crearEscala).not.toHaveBeenCalled();
    });
  });

  it('debe mostrar el historial de auditoría de cambios con usuario y fecha', async () => {
    const { default: viaticosService } = await import('../../services/api/viaticosService');
    (viaticosService.obtenerEscalas as any).mockResolvedValue([]);
    (viaticosService.obtenerAuditoriaEscalas as any).mockResolvedValue([
      {
        id: 10,
        escalaId: 4,
        accion: 'ACTUALIZACION',
        usuarioModificador: 'coordinador.qa.viaticos@esap.edu.co',
        fechaCambio: '2026-12-09T16:00:00.000Z',
        descripcion: 'Tarifa diaria actualizada de $335520 a $335600.',
      },
    ]);

    render(<EscalasViaticosAdmin />);
    await waitFor(() => {
      expect(screen.getByText('Historial de cambios')).toBeDefined();
    });

    fireEvent.click(screen.getByText('Historial de cambios'));

    await waitFor(() => {
      expect(viaticosService.obtenerAuditoriaEscalas).toHaveBeenCalled();
      expect(screen.getByText('coordinador.qa.viaticos@esap.edu.co')).toBeDefined();
      expect(screen.getByText('Actualización')).toBeDefined();
      expect(screen.getByText(/Tarifa diaria actualizada/)).toBeDefined();
    });
  });
});
