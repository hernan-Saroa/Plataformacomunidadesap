import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PanelActaInicio } from './PanelActaInicio';
import { contratacionService } from '../../services/contratacionService';
import { EstadoActaInicio } from '../../types';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../shared/useFirma', () => ({
  useFirma: () => ({ conFirma: (f: (x?: unknown) => unknown) => f(undefined), modal: null }),
}));

const estado: EstadoActaInicio = {
  legalizado: true,
  tieneSupervisor: true,
  tieneRp: true,
  puedeIniciar: true,
  motivoNoPuede: null,
  requiereArl: false,
  contrato: {
    numero: 'CTO-1',
    objeto: 'Servicios',
    enEjecucion: false,
    ejecucionDesde: null,
    plazo: { dias: null, unidad: 'MESES', cantidad: 6, fechaFin: null },
    terminaEl: null,
  },
  supervisor: { nombre: 'Ana', cargo: null },
  acta: null,
  actaAplica: false,
  suscripcion: null,
};

/** La fecha de finalización de la ejecución en la reunión de inicio (170, MEJ-016). */
describe('PanelActaInicio · fecha de finalización', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('la propone con el plazo pactado, se puede corregir y viaja al registrar', async () => {
    vi.spyOn(contratacionService, 'actaInicio').mockResolvedValue(estado);
    const suscribir = vi.spyOn(contratacionService, 'suscribirActaInicio').mockResolvedValue(estado);
    render(<PanelActaInicio procesoId="p-1" />);

    await userEvent.click(await screen.findByRole('button', { name: /Registrar reunión de inicio/ }));
    fireEvent.change(screen.getByLabelText(/Fecha de la reunión/), { target: { value: '2026-03-15' } });
    const fin = screen.getByLabelText(/Fecha de finalización de ejecución del contrato/) as HTMLInputElement;
    expect(fin.value).toBe('2026-09-14');

    fireEvent.change(fin, { target: { value: '2026-03-10' } });
    expect(screen.getByText('Debe ser posterior al inicio de la ejecución.')).toBeInTheDocument();

    fireEvent.change(fin, { target: { value: '2026-12-31' } });
    await userEvent.type(screen.getByLabelText(/Qué se socializó/), 'Alcance, cronograma y entregables');
    await userEvent.click(screen.getByRole('button', { name: /Registrar e iniciar ejecución/ }));

    await waitFor(() =>
      expect(suscribir).toHaveBeenCalledWith(
        'p-1',
        expect.objectContaining({ fechaInicio: '2026-03-15', fechaFinEjecucion: '2026-12-31' }),
      ),
    );
  });
});
