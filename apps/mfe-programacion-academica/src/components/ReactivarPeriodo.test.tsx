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

const periodo = (idPeriodo: string, codigo: string, estadoPlataforma: string, programacion = 'abierta') => ({
  idPeriodo, codigo, modelo: 'plataforma', anio: 2049, semestre: 1, fechaInicio: '2049-02-01', fechaFin: '2049-06-15', estadoPlataforma,
  programacion: { estado: programacion, cerradaEn: null }, programable: estadoPlataforma !== 'cerrado', esActivo: estadoPlataforma === 'en_curso' });
const respuesta = (admin = true, programacion = 'abierta') => ({
  periodos: [periodo('1', '2049-1', 'cerrado', programacion), periodo('2', '2049-2', 'en_curso'), periodo('3', '2050-1', 'planeacion')],
  legado: [], permisos: { crear: admin, activar: admin, cerrarProgramacion: admin, importar: false } });
const pdf = (nombre = 'soporte.pdf', tipo = 'application/pdf') => new File(['%PDF-1.4'], nombre, { type: tipo });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPeriodos).mockResolvedValue(respuesta() as any);
  vi.mocked(api.getReactivaciones).mockResolvedValue([]);
  vi.mocked(api.reactivarPeriodoPlataforma).mockResolvedValue();
});
afterEach(cleanup);

const abrir = async () => {
  render(<GestionOfertas />);
  fireEvent.click(await screen.findByRole('button', { name: 'Reactivar' }));
  const modal = within(await screen.findByRole('alertdialog'));
  return { modal, confirmar: modal.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement };
};
const llenar = (modal: any, texto = 'Ajuste aprobado por el Consejo', archivo = pdf()) => {
  fireEvent.change(modal.getByLabelText(/Justificación/), { target: { value: texto } });
  fireEvent.change(modal.getByLabelText(/Soporte/), { target: { files: [archivo] } });
};

describe('EFDS-2370: reactivar un periodo cerrado', () => {
  it('«Reactivar» solo en el cerrado, que ya no ofrece «Activar»; el de planeación sí lo conserva', async () => {
    render(<GestionOfertas />);
    expect(await screen.findAllByRole('button', { name: 'Reactivar' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Activar' })).toHaveLength(1);
  });

  it('sin permiso no se ofrece ni se consulta el historial', async () => {
    vi.mocked(api.getPeriodos).mockResolvedValue(respuesta(false) as any);
    render(<GestionOfertas />);
    await screen.findByText('2049-1');
    expect(screen.queryByRole('button', { name: 'Reactivar' })).toBeNull();
    expect(api.getReactivaciones).not.toHaveBeenCalled();
  });

  it('no se confirma sin justificación, solo con espacios, sin soporte o con un soporte que no es PDF', async () => {
    const { modal, confirmar } = await abrir();
    expect(confirmar.disabled).toBe(true);
    llenar(modal, '            ');
    expect(confirmar.disabled).toBe(true);
    llenar(modal, 'Ajuste aprobado por el Consejo', pdf('soporte.docx', 'application/msword'));
    expect(confirmar.disabled).toBe(true);
    expect(modal.getByRole('alert').textContent).toMatch(/PDF/);
    const grande = pdf();
    Object.defineProperty(grande, 'size', { value: api.SOPORTE_MAX_MB * 1024 * 1024 + 1 });
    llenar(modal, undefined, grande);
    expect(modal.getByRole('alert').textContent).toMatch(/10 MB/);
    llenar(modal);
    expect(confirmar.disabled).toBe(false);
    expect(api.reactivarPeriodoPlataforma).not.toHaveBeenCalled();
  });

  it('un doble clic envía una sola vez, avisa el resultado y vuelve a consultar', async () => {
    const { modal, confirmar } = await abrir();
    const archivo = pdf();
    llenar(modal, 'Ajuste aprobado por el Consejo', archivo);
    fireEvent.click(confirmar); fireEvent.click(confirmar);
    await screen.findByText(/2049-1 reactivado: quedó en planeación/);
    expect(api.reactivarPeriodoPlataforma).toHaveBeenCalledTimes(1);
    expect(api.reactivarPeriodoPlataforma).toHaveBeenCalledWith('1', 'Ajuste aprobado por el Consejo', archivo);
    expect(api.activarPeriodoPlataforma).not.toHaveBeenCalled();
    expect(api.getPeriodos).toHaveBeenCalledTimes(2);
  });

  it('si el servidor lo rechaza muestra su mensaje y conserva lo escrito para reintentar', async () => {
    vi.mocked(api.reactivarPeriodoPlataforma).mockRejectedValueOnce(new Error('El periodo 2049-1 no está cerrado: no hay nada que reactivar.'));
    const { modal, confirmar } = await abrir();
    llenar(modal);
    fireEvent.click(confirmar);
    expect((await modal.findByRole('alert')).textContent).toMatch(/no está cerrado/);
    expect((modal.getByLabelText(/Justificación/) as HTMLTextAreaElement).value).toBe('Ajuste aprobado por el Consejo');
    await waitFor(() => expect(confirmar.disabled).toBe(false));
  });

  it('avisa si la programación se cerró aparte: reactivar no la reabre', async () => {
    vi.mocked(api.getPeriodos).mockResolvedValue(respuesta(true, 'cerrada') as any);
    const { modal } = await abrir();
    expect(modal.getByRole('note').textContent).toMatch(/seguirá cerrada/);
  });

  it('el historial muestra quién, por qué y su soporte, aunque el periodo ya no esté cerrado', async () => {
    vi.mocked(api.getReactivaciones).mockResolvedValue([{ id: 'r1', idPeriodo: '3', codigo: '2050-1', estadoAnterior: 'cerrado', estadoResultante: 'planeacion',
      justificacion: 'Se requiere corregir la oferta', soporteNombre: 'acta.pdf', soporteBytes: 9, usuarioNombre: 'Persona de Prueba', creadoEn: '2026-12-22T15:00:00Z' }]);
    render(<GestionOfertas />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver reactivaciones (1)' }));
    expect(screen.getByRole('list', { name: 'Historial de reactivaciones' }).textContent).toMatch(/Persona de Prueba.*corregir la oferta.*acta\.pdf/s);
    vi.mocked(api.descargarSoporteReactivacion).mockRejectedValue(new Error('No tiene permiso.'));
    fireEvent.click(screen.getByRole('button', { name: /Descargar soporte/ }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No tiene permiso/);
  });
});
