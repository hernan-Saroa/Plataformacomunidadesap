// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AsignacionAreaModal } from './AsignacionAreaModal';
import { asignarFranjas, getCandidatosArea } from '../services/api/asignacionAreaApi';

vi.mock('../services/api/asignacionAreaApi', () => ({ getCandidatosArea: vi.fn(), asignarFranjas: vi.fn() }));

const candidato = {
  documento: '1020304055', nombre: 'Lucía Docente', vinculacion: 'Cátedra', perfil: null,
  titulos: { pregrado: null, especializacion: null, maestria: null, doctorado: null, posdoctorado: null },
  nucleos: [], origenArea: 'rund', horasProgramadas: 0, horasImpacto: 64, tope: 304, cruce: false, motivos: [], asignable: true, avisos: [],
};
const grupo: any = { idGrupo: 'g-v', numeroGrupo: 1, franjas: [], docentes: [], modalidad: 'virtual', horarioPorDefinir: true };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCandidatosArea).mockResolvedValue({ grupo: 'g-v', franjas: [], area: { codigo: 'AF-01', nombre: 'Estado y Poder', nucleoAsignatura: null }, candidatos: [candidato], sugerido: null, mensaje: null } as any);
  vi.mocked(asignarFranjas).mockResolvedValue({ asignado: true });
});
afterEach(cleanup);

it('EFDS-1372: la ficha muestra categoría, dedicación y horas; pensionado dice «Sin información»', async () => {
  vi.mocked(getCandidatosArea).mockResolvedValue({ grupo: 'g-v', franjas: [], area: null, sugerido: null, mensaje: null, candidatos: [{ ...candidato,
    escalafon: 'Asociado', dedicacion: 'Tiempo completo', pensionado: null, horasProgramadas: 48, tope: 800, horasDisponibles: 632,
    horasComprometidas: { investigacion: 90, extension: 30, enTramite: 20 } }] } as any);
  render(<AsignacionAreaModal grupo={grupo} asignatura="Teoría del Estado" cerrar={vi.fn()} retornarFoco={null} />);
  const dato = async (k: string) => (await screen.findByText(k)).nextElementSibling?.textContent;
  expect(await dato('Categoría')).toBe('Asociado');
  expect(await dato('Dedicación')).toBe('Tiempo completo');
  expect(await dato('Pensionado')).toBe('Sin información');
  expect(await dato('Horas máximas')).toBe('800 h');
  expect(await dato('Horas asignadas (sin este grupo)')).toBe('48 h');
  expect(await dato('Investigación y extensión')).toBe('120 h');
  expect(await dato('Horas disponibles')).toBe('632 h');
  expect(screen.getByText(/20 h de investigación y extensión en trámite/)).toBeTruthy();
});

it('EFDS-1376: al catedrático no se le asigna sin confirmar su disponibilidad', async () => {
  vi.mocked(getCandidatosArea).mockResolvedValue({ grupo: 'g-v', franjas: [], area: null, sugerido: null, mensaje: null, candidatos: [{ ...candidato, catedra: true }] } as any);
  render(<AsignacionAreaModal grupo={grupo} asignatura="Teoría del Estado" cerrar={vi.fn()} retornarFoco={null} />);
  fireEvent.click(await screen.findByRole('radio'));
  const confirmar = screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement;
  expect(confirmar.disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: /la decanatura contactó a Lucía Docente/ }));
  expect(confirmar.disabled).toBe(false);
  fireEvent.click(confirmar);
  await waitFor(() => expect(asignarFranjas).toHaveBeenCalledWith('g-v', '1020304055', [], true));
});

it('grupo virtual sin horario: consulta candidatos sin franjas y asigna al grupo; el docente define el horario', async () => {
  const cerrar = vi.fn();
  render(<AsignacionAreaModal grupo={grupo} asignatura="Teoría del Estado" cerrar={cerrar} retornarFoco={null} />);
  await waitFor(() => expect(getCandidatosArea).toHaveBeenCalledWith('g-v', []));
  expect(screen.getByText(/Horario por definir: lo define el docente asignado/)).toBeTruthy();
  expect(screen.queryByText('Selecciona al menos una franja.')).toBeNull();
  fireEvent.click(await screen.findByRole('radio'));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(asignarFranjas).toHaveBeenCalledWith('g-v', '1020304055', []));
  await waitFor(() => expect(cerrar).toHaveBeenCalled());
});
