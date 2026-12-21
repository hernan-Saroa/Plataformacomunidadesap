import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RundHistorialAcademicoPanel } from './RundHistorialAcademicoPanel';
import { getRundHistorialAcademico } from '../../../services/api/ptaApi';

vi.mock('../../../services/api/ptaApi', () => ({ getRundHistorialAcademico: vi.fn() }));
afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const fila = (extra: Record<string, unknown> = {}) => ({
  id: 'h1', periodo: '2026-2', setup: 'CETAP Villavicencio', territorial: 'Meta', programa: 'Administración Pública',
  asignatura_codigo: 'GP-101', asignatura: 'Gestión Pública', nucleo_tematico: 'Gestión', actualizado: '2026-12-17T10:00:00.000Z', ...extra,
});

describe('REQ-RUND-F016 — historial académico en el perfil RUND', () => {
  it('muestra las asignaturas escritas por el PTA agrupadas por periodo, con los campos de la HU', async () => {
    vi.mocked(getRundHistorialAcademico).mockResolvedValue([
      fila(), fila({ id: 'h2', asignatura_codigo: null, asignatura: 'Ética', setup: null, nucleo_tematico: null }),
      fila({ id: 'h3', periodo: '2026-1', asignatura: 'Derecho', asignatura_codigo: 'DE-1' }),
    ] as any);
    render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    expect(screen.getByRole('status').textContent).toContain('Consultando');
    await screen.findByRole('heading', { name: 'Periodo 2026-2' });
    expect(getRundHistorialAcademico).toHaveBeenCalledWith('docente-1');
    expect(screen.getByRole('heading', { name: 'Periodo 2026-1' })).toBeTruthy();
    expect(screen.getByText('GP-101 · Gestión Pública')).toBeTruthy();
    expect(screen.getAllByText('CETAP Villavicencio').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Meta').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('table')).toHaveLength(2); // una tabla por periodo
    expect(screen.getByText('Ética')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(
      expect.arrayContaining(['CETAP', 'Territorial', 'Programa', 'Asignatura', 'Núcleo temático']),
    );
  });

  it('filtra por periodo, territorial, CETAP, programa y núcleo temático', async () => {
    vi.mocked(getRundHistorialAcademico).mockResolvedValue([
      fila(), fila({ id: 'h2', asignatura: 'Ética', territorial: 'Antioquia', setup: 'CETAP Medellín', programa: 'Derecho', nucleo_tematico: 'Ética' }),
      fila({ id: 'h3', periodo: '2026-1', asignatura: 'Contratación', asignatura_codigo: null }),
    ] as any);
    render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    await screen.findByText('GP-101 · Gestión Pública');
    for (const etiqueta of ['Período', 'Territorial', 'CETAP', 'Programa', 'Núcleo temático']) {
      expect(screen.getByLabelText(etiqueta)).toBeTruthy();
    }
    expect(screen.getByText('3 de 3 asignaturas')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Período'), { target: { value: '2026-1' } });
    expect(screen.getByRole('cell', { name: 'Contratación' })).toBeTruthy();
    expect(screen.queryByRole('cell', { name: 'GP-101 · Ética' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Período'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Territorial'), { target: { value: 'Antioquia' } });
    expect(screen.getByRole('cell', { name: 'GP-101 · Ética' })).toBeTruthy();
    expect(screen.queryByRole('cell', { name: 'Contratación' })).toBeNull();
    fireEvent.change(screen.getByLabelText('CETAP'), { target: { value: 'CETAP Villavicencio' } });
    expect(screen.getByText('Ninguna asignatura coincide con los filtros seleccionados.')).toBeTruthy();
  });

  it('es de solo lectura: no ofrece editar ni borrar', async () => {
    vi.mocked(getRundHistorialAcademico).mockResolvedValue([fila()] as any);
    render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    await screen.findByText('GP-101 · Gestión Pública');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('un docente sin historial lo explica en lugar de mostrar una tabla vacía', async () => {
    vi.mocked(getRundHistorialAcademico).mockResolvedValue([]);
    render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    await screen.findByText(/aún no tiene historial académico registrado por el PTA/);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('si la consulta falla muestra el error (no un vacío engañoso) y permite reintentar', async () => {
    vi.mocked(getRundHistorialAcademico).mockRejectedValueOnce(new Error('caído')).mockResolvedValueOnce([fila()] as any);
    render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('No fue posible consultar el historial académico');
    expect(screen.queryByText(/aún no tiene historial/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('GP-101 · Gestión Pública');
    expect(getRundHistorialAcademico).toHaveBeenCalledTimes(2);
  });

  it('al cambiar de docente descarta lo del anterior y consulta el nuevo', async () => {
    vi.mocked(getRundHistorialAcademico)
      .mockResolvedValueOnce([fila({ asignatura: 'Del docente uno' })] as any)
      .mockResolvedValueOnce([fila({ id: 'x', asignatura: 'Del docente dos', asignatura_codigo: null })] as any);
    const { rerender } = render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    await screen.findByText('GP-101 · Del docente uno');
    rerender(<RundHistorialAcademicoPanel docenteId="docente-2" />);
    expect(screen.queryByText('GP-101 · Del docente uno')).toBeNull();
    await screen.findByText('Del docente dos');
    expect(getRundHistorialAcademico).toHaveBeenLastCalledWith('docente-2');
  });

  it('ignora la respuesta tardía de un docente anterior', async () => {
    let resolverPrimero!: (v: any) => void;
    vi.mocked(getRundHistorialAcademico)
      .mockImplementationOnce(() => new Promise((r) => { resolverPrimero = r; }))
      .mockResolvedValueOnce([fila({ asignatura: 'Vigente', asignatura_codigo: null })] as any);
    const { rerender } = render(<RundHistorialAcademicoPanel docenteId="docente-1" />);
    rerender(<RundHistorialAcademicoPanel docenteId="docente-2" />);
    await screen.findByText('Vigente');
    resolverPrimero([fila({ asignatura: 'Obsoleta' })]);
    await waitFor(() => expect(screen.queryByText(/Obsoleta/)).toBeNull());
    expect(screen.getByText('Vigente')).toBeTruthy();
  });

  it('sin docenteId no consulta ni pinta nada', () => {
    const { container } = render(<RundHistorialAcademicoPanel />);
    expect(container.innerHTML).toBe('');
    expect(getRundHistorialAcademico).not.toHaveBeenCalled();
  });
});
