// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../services/api/periodosApi';
import { GestionOfertas } from './GestionOfertas';

vi.mock('../services/actualizacionProgramacion', () => ({ useRevisionProgramacion: () => 0, invalidarProgramacion: vi.fn() }));
vi.mock('../services/api/periodosApi', async (original) => {
  const real = await original<any>();
  return Object.fromEntries(Object.entries(real).map(([k, v]) => [k, typeof v === 'function' && k !== 'ErrorImportacion' ? vi.fn() : v]));
});
vi.mock('../services/api/catalogoApi', async (original) => ({ ...(await original<any>()), getEstadoPublicacion: vi.fn().mockRejectedValue(new Error('sin datos')) }));
vi.mock('./ConsumoDocente', () => ({ ConsumoDocente: () => null }));

const periodo = (idPeriodo: string, codigo: string, estadoPlataforma: string, esExtraordinario = false) => ({
  idPeriodo, codigo, modelo: 'plataforma', anio: 2049, semestre: null, fechaInicio: '2049-06-15', fechaFin: '2049-07-20', estadoPlataforma,
  programacion: { estado: 'abierta', cerradaEn: null }, programable: true, esExtraordinario, esActivo: estadoPlataforma === 'en_curso' && !esExtraordinario });
const respuesta = (activo = false, permiso = true) => ({
  periodos: [periodo('1', '2049-1', 'en_curso'), periodo('2', '2049-INT', activo ? 'en_curso' : 'planeacion', activo), periodo('3', '2049-2', 'planeacion')],
  legado: [], permisos: { crear: true, activar: true, cerrarProgramacion: true, importar: false, activarExtraordinario: permiso } });
const EXTRA = 'Activar como extraordinario';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPeriodos).mockResolvedValue(respuesta() as any);
  vi.mocked(api.getReactivaciones).mockResolvedValue([]);
});
afterEach(cleanup);

describe('EFDS-2346: activar un interperiodo sin cerrar el semestre', () => {
  it('pide motivo, dice que el principal sigue activo y no usa la activación normal', async () => {
    render(<GestionOfertas />);
    fireEvent.click((await screen.findAllByRole('button', { name: EXTRA }))[0]);
    const modal = within(await screen.findByRole('alertdialog'));
    expect(modal.getByText('2049-1')).toBeTruthy();
    const confirmar = modal.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    fireEvent.change(modal.getByLabelText(/Motivo/), { target: { value: 'Cursos intersemestrales' } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(api.activarPeriodoExtraordinario).toHaveBeenCalledWith('2', 'Cursos intersemestrales'));
    expect(api.activarPeriodoPlataforma).not.toHaveBeenCalled();
    expect(await screen.findByText('Periodo 2049-INT activado como extraordinario.')).toBeTruthy();
  });

  it('con uno en curso no ofrece otro; ese se identifica y se puede cerrar', async () => {
    vi.mocked(api.getPeriodos).mockResolvedValue(respuesta(true) as any);
    render(<GestionOfertas />);
    expect(await screen.findByText('Extraordinario en curso')).toBeTruthy();
    expect(screen.queryByRole('button', { name: EXTRA })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar extraordinario' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.cerrarPeriodoPlataforma).toHaveBeenCalledWith('2'));
  });

  it('sin el permiso propio no se ofrece', async () => {
    vi.mocked(api.getPeriodos).mockResolvedValue(respuesta(false, false) as any);
    render(<GestionOfertas />);
    await screen.findByText('2049-INT');
    expect(screen.queryByRole('button', { name: EXTRA })).toBeNull();
  });
});
