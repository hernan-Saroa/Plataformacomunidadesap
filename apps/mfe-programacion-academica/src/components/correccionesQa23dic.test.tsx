// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConcertacionDocente } from './ConcertacionDocente';
import { HorarioGruposVirtuales } from './HorarioGruposVirtuales';
import { ReutilizarPeriodo } from './ReutilizarPeriodo';
import { nombreEstadoPeriodo } from './estadoPeriodo';
import { getConfiguracionConcertacion, getMiConcertacion } from '../services/api/concertacionApi';
import { getGruposVirtuales } from '../services/api/horarioDocenteApi';

/** Correcciones de la ronda de QA del 23-dic en las pantallas de Programación Académica. */
vi.mock('../services/actualizacionProgramacion', () => ({ useRevisionProgramacion: () => 0, invalidarProgramacion: vi.fn(), invalidarEscrituraProgramacion: vi.fn() }));
vi.mock('../services/api/concertacionApi', () => ({ getConfiguracionConcertacion: vi.fn(), getMiConcertacion: vi.fn() }));
vi.mock('../services/api/horarioDocenteApi', () => ({ getGruposVirtuales: vi.fn(), definirFranjaVirtual: vi.fn(), quitarFranjaVirtual: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getConfiguracionConcertacion).mockResolvedValue({ habilitada: true } as any);
});
afterEach(cleanup);

const firma = { rol: 'aprobador', nombre: 'Persona Aprobadora QA', firmadoEn: '2027-01-10T15:00:00Z', modoOtp: 'simulado' };
const aceptada = (extra: object) => [{
  idConcertacion: 'c1', nivel: 'pregrado', estado: 'ACEPTADA', horas: 104, comentario: null, franjas: [], firmas: [firma], ...extra,
}] as any;

describe('QA-17 y QA-18: aceptación de «Mi programación»', () => {
  it('sin aplicar en el PTA dice que está pendiente; nunca «enviada»', async () => {
    vi.mocked(getMiConcertacion).mockResolvedValue(aceptada({ aplicadaPta: false }));
    render(<ConcertacionDocente idPeriodo="7" />);
    expect((await screen.findByRole('heading', { level: 5 })).textContent).toMatch(/Aceptada · pendiente de aplicarse al PTA/);
    expect(screen.queryByText(/enviada al PTA/)).toBeNull();
  });
  it('aplicada en el PTA sí dice «enviada»', async () => {
    vi.mocked(getMiConcertacion).mockResolvedValue(aceptada({ aplicadaPta: true }));
    render(<ConcertacionDocente idPeriodo="7" />);
    expect((await screen.findByRole('heading', { level: 5 })).textContent).toMatch(/Aceptada · docencia enviada al PTA/);
  });
  it('el registro de firmas muestra el nombre junto al rol, y no falla si no viene', async () => {
    vi.mocked(getMiConcertacion).mockResolvedValue(aceptada({ firmas: [firma, { ...firma, rol: 'revisor', nombre: null }] }));
    render(<ConcertacionDocente idPeriodo="7" />);
    await screen.findByText('Registro de firmas');
    const [a, r] = screen.getAllByRole('listitem').map((x) => x.textContent);
    expect(a).toMatch(/^Aprobador · Persona Aprobadora QA · /);
    expect(r).toMatch(/^Revisor académico · \d/);
  });
});

it('QA-15: el botón «Agregar sesión» usa un fondo que existe en el CSS del portal (su texto es blanco)', async () => {
  vi.mocked(getGruposVirtuales).mockResolvedValue([{ idGrupo: 'g', numeroGrupo: 1, codigoAsignatura: 'A', asignatura: 'B', programa: 'P', cicloInicio: '2027-02-01',
    cicloFin: '2027-05-24', horasRequeridas: 64, horasProgramadas: 0, horasMaximas: 83, franjas: [], editable: true, motivoNoEditable: null }] as any);
  render(<HorarioGruposVirtuales />);
  const clases = (await screen.findByRole('button', { name: /Agregar sesión/ })).className.split(' ');
  expect(clases).toContain('text-white');
  // El CSS del shell está precompilado: una clase que no esté ahí no pinta nada.
  const css = readFileSync(resolve(__dirname, '../../../shell/src/index.css'), 'utf8');
  const fondo = clases.find((c) => c.startsWith('bg-'))!;
  expect(css).toContain(`.${fondo.replace(/[[\]#]/g, '\\$&')} {`);
});

describe('QA-09: el estado del periodo se muestra escrito, sin cambiar el valor interno', () => {
  it('traduce los cuatro estados', () => {
    expect(['planeacion', 'concertacion', 'en_curso', 'cerrado'].map(nombreEstadoPeriodo)).toEqual(['Planeación', 'Concertación', 'En curso', 'Cerrado']);
  });
  it('en «Reutilizar periodo»', () => {
    const p = (idPeriodo: string, codigo: string) => ({ idPeriodo, codigo, estadoPlataforma: 'planeacion', programacion: { estado: 'abierta' }, fechaInicio: null }) as any;
    render(<ReutilizarPeriodo destino={p('2', '2050-2')} periodos={[p('1', '2050-QT1'), p('2', '2050-2')]} onCerrar={() => {}} />);
    expect(screen.getByRole('option', { name: '2050-QT1 (Planeación)' })).toBeTruthy();
  });
});
