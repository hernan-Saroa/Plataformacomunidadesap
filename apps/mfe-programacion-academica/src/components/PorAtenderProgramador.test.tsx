// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PorAtenderProgramador } from './PorAtenderProgramador';
import { getRevisionProgramador } from '../services/api/concertacionApi';

vi.mock('../services/api/concertacionApi', () => ({ getRevisionProgramador: vi.fn() }));
afterEach(cleanup);

const fila = (id: string, estado: string, extra = {}) => ({ idConcertacion: id, nivel: 'pregrado', estado, horas: 96, documento: id, docente: `Docente ${id}`, numFranjas: 2, comentario: null, actualizadaEn: '', novedad: null, ...extra });

it('muestra novedades y devoluciones con su motivo, no lo que sigue su trámite', async () => {
  vi.mocked(getRevisionProgramador).mockResolvedValue([
    fila('1', 'NOVEDAD', { novedad: { tipo: 'otra', justificacion: 'Se cruza con otra obligación', creadaEn: '' } }),
    fila('2', 'DEVUELTA', { comentario: 'Faltan horas' }), fila('3', 'ENVIADA'), fila('4', 'ACEPTADA')] as any);
  render(<PorAtenderProgramador idPeriodo="7" />);
  expect(await screen.findByText(/^Otra: Se cruza con otra obligación/)).toBeTruthy();
  expect(screen.getByText('Faltan horas')).toBeTruthy();
  expect(screen.queryByText(/Docente 3|Docente 4/)).toBeNull();
  expect(getRevisionProgramador).toHaveBeenCalledWith('7');
});

it('sin pendientes lo dice, y un fallo no se presenta como lista vacía', async () => {
  vi.mocked(getRevisionProgramador).mockResolvedValueOnce([]);
  render(<PorAtenderProgramador idPeriodo="7" />);
  expect(await screen.findByText(/No hay novedades/)).toBeTruthy();
  cleanup();
  vi.mocked(getRevisionProgramador).mockRejectedValueOnce(new Error('Sin conexión'));
  render(<PorAtenderProgramador idPeriodo="7" />);
  expect((await screen.findByRole('alert')).textContent).toBe('Sin conexión');
  expect(screen.queryByText(/No hay novedades/)).toBeNull();
});
