// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsumoDocente } from './ConsumoDocente';
import { getConsumoPorOferta, type AcumuladoDocente } from '../services/api/catalogoApi';
import { invalidarProgramacion } from '../services/actualizacionProgramacion';

vi.mock('../services/api/catalogoApi', () => ({ getConsumoPorOferta: vi.fn() }));

const periodo = (idPeriodo: string, codigo: string, ofertas: Array<[string, number]>, tope = 304) => {
  const horas = ofertas.reduce((s, [, h]) => s + h, 0);
  return { idPeriodo, periodo: codigo, horas, tope, disponible: tope - horas, excedido: horas > tope,
    ofertas: ofertas.map(([tipoOferta, h]) => ({ idPeriodo, periodo: codigo, tipoOferta, horas: h })) };
};
const acumulado = (porPeriodo: any[]) => ({
  documento: '123', nombre: 'Docente', categoriaVinculacion: 'Cátedra', tope: 304, horasInvestigacion: 0,
  totalAsignado: porPeriodo.reduce((s, p) => s + p.horas, 0), disponible: 0, porOferta: [], porPeriodo,
} as unknown as AcumuladoDocente);
const responder = (...p: any[]) => vi.mocked(getConsumoPorOferta).mockResolvedValue(acumulado(p));
const consultar = async () => {
  render(<ConsumoDocente />);
  fireEvent.change(screen.getByLabelText('Documento del docente'), { target: { value: '123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ver consumo' }));
};
const cifra = async () => (await screen.findByTestId('consumo-periodo')).textContent;

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('EFDS-2516 — Periodos → Ver consumo', () => {
  it('dos semestres de 200 h no son 400 h contra el tope de uno', async () => {
    responder(periodo('1', '2050-1', [['periodo_regular', 200]]), periodo('2', '2050-2', [['periodo_regular', 200]]));
    await consultar();
    expect(await cifra()).toBe('200 h de 304 h en 2050-2');
    expect(screen.queryByText(/400/)).toBeNull();
    expect(screen.queryByText(/Por encima del tope/)).toBeNull();
    expect(screen.getByText('200 h de 304 h')).toBeTruthy(); // 2050-1, aparte y con su tope
  });
  it('regular y virtual del mismo periodo suman contra el mismo tope', async () => {
    responder(periodo('1', '2050-1', [['periodo_regular', 200], ['creditos_virtual', 120]]));
    await consultar();
    expect(await cifra()).toBe('320 h de 304 h en 2050-1');
    expect(screen.getByText(/Regular 200 h · Créditos virtuales 120 h/)).toBeTruthy();
    expect(screen.getByText('Por encima del tope en 2050-1.')).toBeTruthy();
  });
  it('interperiodo y periodo personalizado son independientes; se consulta el elegido', async () => {
    responder(periodo('1', '2050-1', [['periodo_regular', 300]]), periodo('i', '2050-1I', [['interperiodo', 48]]),
      periodo('x', 'DIPLOMADO-QA', [['periodo_regular', 20]]));
    await consultar();
    await cifra();
    fireEvent.change(screen.getByLabelText('Periodo del consumo'), { target: { value: '1' } });
    expect(await cifra()).toBe('300 h de 304 h en 2050-1');
    fireEvent.change(screen.getByLabelText('Periodo del consumo'), { target: { value: 'i' } });
    expect(await cifra()).toBe('48 h de 304 h en 2050-1I');
  });
  it('retirar o reasignar vuelve a consultar y conserva el periodo elegido', async () => {
    responder(periodo('1', '2050-1', [['periodo_regular', 100]]), periodo('2', '2050-2', [['periodo_regular', 50]]));
    await consultar();
    await cifra();
    fireEvent.change(screen.getByLabelText('Periodo del consumo'), { target: { value: '1' } });
    responder(periodo('1', '2050-1', [['periodo_regular', 36]]), periodo('2', '2050-2', [['periodo_regular', 50]]));
    act(() => invalidarProgramacion('programacion', 'acumulado'));
    await waitFor(async () => expect(await cifra()).toBe('36 h de 304 h en 2050-1'));
    expect(getConsumoPorOferta).toHaveBeenCalledTimes(2);
  });
  it('EFDS-1373: investigación y extensión aprobadas suman; lo que está en trámite solo se informa', async () => {
    responder({ ...periodo('1', '2050-1', [['periodo_regular', 64]], 800), horas: 184, docencia: 64, comprometidas: { investigacion: 90, extension: 30, enTramite: 12 } });
    await consultar();
    expect(await cifra()).toBe('184 h de 800 h en 2050-1');
    expect(screen.getByText('Docencia 64 h · Investigación 90 h · Extensión 30 h')).toBeTruthy();
    expect(screen.getByText(/^12 h de investigación y extensión en trámite/)).toBeTruthy();
  });
  it('sin docencia lo dice; un error no deja la cifra anterior', async () => {
    responder();
    await consultar();
    expect(await screen.findByText('Sin carga asignada en ningún periodo.')).toBeTruthy();
    vi.mocked(getConsumoPorOferta).mockRejectedValue(new Error('No existe el docente'));
    fireEvent.change(screen.getByLabelText('Documento del docente'), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ver consumo' }));
    expect((await screen.findByRole('alert')).textContent).toBe('No existe el docente');
    expect(screen.queryByText(/Sin carga/)).toBeNull();
  });
});
