// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarioHorario } from './CalendarioHorario';
import { GruposAsignados } from './GruposAsignados';
import { getMiCalendario, type CalendarioDocente, type GrupoPorDefinir } from '../services/api/vistaApi';

vi.mock('../services/api/vistaApi', () => ({ getMiCalendario: vi.fn() }));
vi.mock('../services/api/concertacionApi', () => ({ getMiConcertacion: vi.fn() }));

const virtual: GrupoPorDefinir = { idGrupo: 'v1', numeroGrupo: 3, tipoOferta: 'creditos_virtual', modalidad: 'virtual', cicloInicio: '2050-02-01',
  cicloFin: '2050-05-30', codigoAsignatura: 'ASIG-009', asignatura: 'Estado y Poder', programa: 'AP', nivel: 'pregrado', horas: 64 };
const franja = { idFranja: 'f1', diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00', reservada: false, idGrupo: 'g1', numeroGrupo: 1,
  tipoOferta: 'periodo_regular', cicloInicio: '2050-02-01', cicloFin: '2050-05-30', idAsignatura: '1', codigoAsignatura: 'ASIG-001',
  asignatura: 'Fundamentos', programa: 'AP', nivel: 'pregrado' as const, aulaCodigo: '101', tipoSesion: 'presencial', jornada: 'DIURNA', estado: 'TOMADA' };
const cal = (horas: CalendarioDocente['horas'], gruposPorDefinir?: GrupoPorDefinir[], franjas = [franja]): CalendarioDocente => ({
  docente: { idDocente: 'd1', documento: '123', nombre: 'Docente', vinculacion: null },
  periodo: { id: '12', codigo: '2050-1', estado: 'en_curso', fechaInicio: null, fechaFin: null },
  horas, horasPorGrupo: { g1: 32 }, gruposPorDefinir, franjas });

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('EFDS-2517 — horas de grupos virtuales sin horario', () => {
  it('el calendario separa programadas y por definir, sin pintar una franja para el virtual', () => {
    const { container } = render(<CalendarioHorario soloLectura calendario={cal({ total: 96, programadas: 32, porDefinir: 64, tope: 304 }, [virtual])} />);
    expect(screen.getByText(/Horas: 96 · Tope: 304/)).toBeTruthy();
    const nota = screen.getByRole('note', { name: 'Docencia sin horario definido' }).textContent;
    expect(nota).toContain('32 h programadas en el calendario');
    expect(nota).toContain('64 h asignadas sin horario');
    expect(nota).toContain('Estado y Poder · Grupo 3 · Virtual · 64 h · horario por definir');
    expect(container.querySelectorAll('[title*="Estado y Poder"]')).toHaveLength(0);
    expect(container.querySelectorAll('[title*="Fundamentos"]')).toHaveLength(1);
  });
  it('si el grupo es de un nivel que no se ve, se informan las horas sin nombrarlo', () => {
    render(<CalendarioHorario soloLectura calendario={cal({ total: 96, programadas: 32, porDefinir: 64, tope: 304 }, [])} />);
    expect(screen.getByRole('note').textContent).toContain('64 h asignadas sin horario');
    expect(screen.queryByRole('listitem')).toBeNull();
  });
  it.each([
    ['con el horario ya definido', cal({ total: 64, programadas: 64, porDefinir: 0, tope: 304 }, [])],
    ['con un servidor anterior', cal({ total: 32, tope: 304 })],
  ])('%s no hay aviso', (_n, c) => {
    render(<CalendarioHorario soloLectura calendario={c} />);
    expect(screen.queryByRole('note')).toBeNull();
  });
  it('«Mi programación» lista el grupo sin horario y lo cuenta, aunque no tenga ninguna franja', async () => {
    vi.mocked(getMiCalendario).mockResolvedValue(cal({ total: 64, programadas: 0, porDefinir: 64, tope: 304 }, [virtual], []));
    render(<GruposAsignados idPeriodo="12" />);
    expect(await screen.findByText(/Mis grupos asignados · 2050-1 \(1\)/)).toBeTruthy();
    expect(screen.getByText('Virtual · horario por definir')).toBeTruthy();
    expect(screen.queryByText(/Aún no tienes grupos asignados/)).toBeNull();
  });
});
