import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PanelOfertas } from './PanelOfertas';
import { contratacionService } from '../../services/contratacionService';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const vencida = {
  id: 'r-1',
  estado: 'ABIERTA',
  vencimiento: '2026-10-15T17:00:00.000-05:00',
  vencimientoDia: '2026-10-15',
  plazoDiasHabiles: 10,
  vencido: true,
  diasHabilesRestantes: 0,
  estadoPlazo: 'VENCIDO',
  cerradaAt: null,
  cerradaPor: null,
};

const estado = (oferentes: unknown[]) => ({
  aplica: true,
  motivoNoAplica: null,
  modalidad: 'MINIMA_CUANTIA',
  modalidadNombre: 'Mínima cuantía',
  etapa: 6,
  abierto: true,
  plazoParametrizado: true,
  plazoConfirmado: true,
  recepcion: vencida,
  puedeRegistrar: false,
  puedeCorregirVencimiento: false,
  puedeCerrar: true,
  audienciaRiesgos: { cumplido: true, motivo: null },
  listaPublicada: false,
  prorrogas: [],
  oferentes,
});

const oferente = {
  id: 'o-1',
  numero: 1,
  nombre: 'Única SAS',
  identificacion: '900111111-1',
  fechaRadicacion: '2026-10-14T10:00:00.000-05:00',
  valorOfertado: 40_000_000,
  documentos: [],
};

/** AJU-008 de QA (01/12): cerrar la 6.1 siempre se confirma, y sin ofertas se advierte y se justifica. */
describe('PanelOfertas · cerrar la recepción (AJU-008)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const pintar = (oferentes: unknown[]) => {
    vi.spyOn(contratacionService, 'ofertas').mockResolvedValue(estado(oferentes) as never);
    const cerrar = vi
      .spyOn(contratacionService, 'cerrarRecepcion')
      .mockResolvedValue({ ...estado(oferentes), listaPublicada: true } as never);
    render(<PanelOfertas procesoId="p-1" />);
    return cerrar;
  };

  const clicCerrar = async () =>
    userEvent.click(await screen.findByRole('button', { name: /Cerrar y publicar la lista/ }));

  it('sin ofertas advierte en rojo y no deja cerrar sin justificar', async () => {
    const cerrar = pintar([]);
    await clicCerrar();

    expect(screen.getByRole('alert')).toHaveTextContent(/No hay ninguna oferta registrada/);
    const confirmar = screen.getByRole('button', { name: /Cerrar sin ofertas/ });
    expect(confirmar).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/Por qué se cierra sin ofertas/), 'No llegó ninguna');
    await userEvent.click(confirmar);

    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(cerrar).toHaveBeenCalledWith('p-1', 'No llegó ninguna');
  });

  it('cancelar no cierra nada', async () => {
    const cerrar = pintar([]);
    await clicCerrar();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(cerrar).not.toHaveBeenCalled();
  });

  it('con ofertas también pide confirmar, sin alerta ni justificación', async () => {
    const cerrar = pintar([oferente]);
    await clicCerrar();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/Se publica la lista con 1 oferta/)).toBeInTheDocument();
    expect(cerrar).not.toHaveBeenCalled();

    const botones = screen.getAllByRole('button', { name: /Cerrar y publicar la lista/ });
    await userEvent.click(botones[botones.length - 1]);

    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(cerrar).toHaveBeenCalledWith('p-1', undefined);
  });
});
