// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../services/api/catalogoApi';
import { GestionGrupos, textoDocentes } from './GestionGrupos';
import { CalendarioHorario } from './CalendarioHorario';
import { DisponibilidadAulas } from './DisponibilidadAulas';
import { accionesDePublicacion } from './useEstadoPublicacion';
import { validarDias } from '../services/api/horarioQaApi';

/** Correcciones de la ronda de QA del 22-dic en las pantallas de Programación Académica. */
vi.mock('../services/actualizacionProgramacion', () => ({ useRevisionProgramacion: () => 0, invalidarProgramacion: vi.fn(), invalidarEscrituraProgramacion: vi.fn() }));
vi.mock('../services/api/horarioQaApi', async (original) => ({ ...(await original<any>()), validarDias: vi.fn() }));
vi.mock('../services/api/catalogoApi', async (original) => {
  const real = await original<any>();
  return Object.fromEntries(Object.entries(real).map(([k, v]) => [k, typeof v === 'function' && !['esSinAula', 'etiquetaModalidad'].includes(k) ? vi.fn() : v]));
});

const grupo = { idGrupo: 'g1', idAsignatura: 'a1', idPeriodo: '11', idOfertaCetap: null, numeroGrupo: 3, idDocente: null, cupoMaximo: 30,
  estado: 'PROGRAMADO', observaciones: null, fechaInicio: '2027-02-01', fechaFin: '2027-06-01', modalidad: 'presencial', docentes: ['Docente de Prueba'], sesiones: 2, sesionesSinDocente: 0 };
const impacto = { idGrupo: 'g1', numeroGrupo: 3, asignatura: 'Derecho', codigoAsignatura: 'DER-1', periodo: '2027-1', modalidad: 'presencial', sesiones: 2,
  docentes: ['Docente de Prueba'], publicadas: 0, eliminable: true, motivo: null, requiereConfirmacion: true };
const props = { idAsignatura: 'a1', nombreAsignatura: 'Derecho', codigoAsignatura: 'DER-1', idPeriodo: '11' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getGrupos).mockResolvedValue([grupo] as any);
  vi.mocked(api.getGrupo).mockResolvedValue(grupo as any);
  vi.mocked(api.getOfertasCetapGrupo).mockResolvedValue([]);
  vi.mocked(api.getEstadoOfertasCetap).mockResolvedValue({ motivo: null } as any);
  vi.mocked(api.getImpactoEliminacionGrupo).mockResolvedValue(impacto as any);
  vi.mocked(api.getSesiones).mockResolvedValue([]);
  vi.mocked(api.getAulas).mockResolvedValue([]);
  vi.mocked(api.getHorasGrupo).mockResolvedValue({ programadas: null, requeridas: 64, semanas: null, excede: false } as any);
  vi.mocked(api.getTerritoriales).mockResolvedValue([]);
  vi.mocked(api.getDisponibilidadAula).mockResolvedValue({ ocupada: [] } as any);
});
afterEach(cleanup);

describe('QA-02: eliminar un grupo', () => {
  const papelera = async () => fireEvent.click(await screen.findByRole('button', { name: 'Eliminar grupo 3' }));

  it('la papelera no borra: identifica el grupo, dice qué se pierde y espera la confirmación', async () => {
    render(<GestionGrupos {...props} />);
    await papelera();
    const modal = await screen.findByRole('alertdialog');
    expect(modal.textContent).toMatch(/Eliminar el grupo 3.*Derecho.*DER-1.*2027-1.*2 sesiones.*Docente de Prueba/s);
    expect(api.eliminarGrupo).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.eliminarGrupo).not.toHaveBeenCalled();
  });

  it('un doble clic en «Confirmar» elimina una sola vez', async () => {
    let terminar!: (v: any) => void;
    vi.mocked(api.eliminarGrupo).mockReturnValue(new Promise((r) => { terminar = r; }));
    render(<GestionGrupos {...props} />);
    await papelera();
    const confirmar = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Confirmar' });
    fireEvent.click(confirmar); fireEvent.click(confirmar);
    await waitFor(() => expect((confirmar as HTMLButtonElement).disabled).toBe(true));
    terminar({ eliminado: true });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.eliminarGrupo).toHaveBeenCalledTimes(1);
  });

  it('en concertación muestra el motivo del servidor y no ofrece confirmar', async () => {
    vi.mocked(api.getImpactoEliminacionGrupo).mockResolvedValue({ ...impacto, eliminable: false, motivo: 'El grupo 3 está en una concertación REVISADA: no se elimina.' } as any);
    render(<GestionGrupos {...props} />);
    await papelera();
    expect(await screen.findByText(/está en una concertación REVISADA/)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('si el servidor falla, el grupo sigue en la lista y el mensaje no se borra al recargar', async () => {
    vi.mocked(api.eliminarGrupo).mockRejectedValue(new Error('Otra operación está asignando a este docente.'));
    render(<GestionGrupos {...props} />);
    await papelera();
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Otra operación está asignando a este docente.')).toBeTruthy();
    await waitFor(() => expect(api.getGrupos).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Grupo 3')).toBeTruthy();
    expect(screen.getByText('Otra operación está asignando a este docente.')).toBeTruthy();
  });
});

it('QA-06: el texto del docente sale de sus sesiones y su asignación, no de grupo.idDocente', async () => {
  expect(textoDocentes({ docentes: [], sesionesSinDocente: 2 })).toBe('Sin docente');
  expect(textoDocentes({ docentes: ['A'], sesionesSinDocente: 0 })).toBe('Docente asignado');
  expect(textoDocentes({ docentes: ['A', 'B'], sesionesSinDocente: 1 })).toBe('2 docentes asignados · 1 sesión sin docente');
  render(<GestionGrupos {...props} />);
  expect(await screen.findByText('Docente asignado')).toBeTruthy();
});

describe('QA-04 y QA-05: horario abierto desde Programación General (sin modalidad en las props)', () => {
  const abrir = async (g: object) => {
    vi.mocked(api.getGrupo).mockResolvedValue({ ...grupo, ...g } as any);
    render(<CalendarioHorario idGrupo="g1" numeroGrupo={3} nombreAsignatura="Derecho" />);
    const boton = await screen.findByRole('button', { name: 'Guardar periodo' });
    await waitFor(() => expect((boton as HTMLButtonElement).disabled).toBe(false));
    return boton;
  };

  it.each(['virtual', 'distancia'])('un grupo %s se trata como tal: guarda el ciclo sin sesiones', async (modalidad) => {
    const boton = await abrir({ modalidad });
    expect(screen.getByText(/sus sesiones son mediadas por tecnología y sin aula/)).toBeTruthy();
    fireEvent.click(boton);
    await waitFor(() => expect(api.definirPeriodoGrupo).toHaveBeenCalledTimes(1));
  });

  it('uno presencial sigue exigiendo una sesión', async () => {
    fireEvent.click(await abrir({ modalidad: 'presencial' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/al menos una sesión/);
    expect(api.definirPeriodoGrupo).not.toHaveBeenCalled();
  });

  it('el ciclo no sale del periodo; los extremos sí valen', async () => {
    const boton = await abrir({ modalidad: 'virtual', periodoInicio: '2027-02-01', periodoFin: '2027-06-15' });
    const fin = screen.getByLabelText('Fin del ciclo') as HTMLInputElement;
    expect([fin.min, fin.max]).toEqual(['2027-02-01', '2027-06-15']);
    fireEvent.change(fin, { target: { value: '2027-06-16' } }); fireEvent.click(boton);
    expect((await screen.findByRole('alert')).textContent).toBe('El ciclo del grupo debe estar dentro del periodo académico (2027-02-01 a 2027-06-15).');
    expect(api.definirPeriodoGrupo).not.toHaveBeenCalled();
    fireEvent.change(fin, { target: { value: '2027-06-15' } }); fireEvent.click(boton);
    await waitFor(() => expect(api.definirPeriodoGrupo).toHaveBeenCalledWith('g1', { fechaInicio: '2027-02-01', fechaFin: '2027-06-15' }));
  });

  it('QA-09: validar una sesión de un grupo sin ciclo no muestra «h / 64 h» con el número en blanco', async () => {
    vi.mocked(validarDias).mockResolvedValue({ valido: true, dias: [{ diaSemana: 'LUNES', ok: true, conflictos: [] }], horas: { programadasDespues: null, requeridas: 64, excede: false } });
    await abrir({ modalidad: 'virtual', fechaInicio: null, fechaFin: null });
    fireEvent.click(screen.getByRole('button', { name: /Agregar sesión/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Validar/ }));
    expect(await screen.findByText('Defina el ciclo del grupo para calcular las horas (plan: 64 h).')).toBeTruthy();
  });
});

describe('QA-07: estado de publicación', () => {
  it.each([
    ['periodo nuevo, sin sesiones', { programado: 0, publicada: 0, total: 0 }, { etiqueta: null, ofrecePublicar: true, puedePublicar: false, ofreceRetirar: false }],
    ['sin publicar', { programado: 5, publicada: 0, total: 5 }, { etiqueta: null, ofrecePublicar: true, puedePublicar: true, ofreceRetirar: false }],
    ['asignadas sin publicar (el defecto)', { programado: 32, publicada: 0, total: 40 }, { etiqueta: null, ofrecePublicar: true, puedePublicar: true, ofreceRetirar: false }],
    ['publicada y luego se agregó una sesión', { programado: 1, publicada: 9, total: 10 }, { etiqueta: 'Publicada en parte', ofrecePublicar: true, puedePublicar: true, ofreceRetirar: true }],
    ['publicada', { programado: 0, publicada: 9, total: 12 }, { etiqueta: 'Publicada', ofrecePublicar: false, puedePublicar: false, ofreceRetirar: true }],
    ['todo asignado, nada publicado', { programado: 0, publicada: 0, total: 8 }, { etiqueta: 'Sin sesiones por publicar', ofrecePublicar: false, puedePublicar: false, ofreceRetirar: false }],
  ])('%s', (_n, conteos, esperado) => expect(accionesDePublicacion(conteos)).toEqual(esperado));
});

it('QA-08: eliminar un aula pide confirmación y la identifica', async () => {
  vi.mocked(api.getAulas).mockResolvedValue([{ codigo: '204B', nombre: 'Aula 204', provisional: false, capacidad: 30, territorial: null, cetap: { codigo: 'C1', nombre: 'Neiva' } }] as any);
  vi.mocked(api.eliminarAula).mockResolvedValue({ eliminado: true } as any);
  render(<DisponibilidadAulas />);
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar aula 204B' }));
  const modal = await screen.findByRole('alertdialog');
  expect(modal.textContent).toMatch(/Aula 204.*204B.*Neiva/s);
  expect(api.eliminarAula).not.toHaveBeenCalled();
  fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(api.eliminarAula).toHaveBeenCalledTimes(1));
  expect(api.eliminarAula).toHaveBeenCalledWith('204B');
});
