import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AsignarPuestos, DecidirEscalon } from './PiezasDeCadena';

/**
 * Las piezas de las cadenas en los trámites (157): los puestos y los destinos
 * de una devolución salen de la configuración, no de papeles fijos.
 */
describe('DecidirEscalon', () => {
  const base = {
    acciones: ['APROBAR', 'DEVOLVER'] as ('APROBAR' | 'DEVOLVER')[],
    escalon: 'Revisor',
    fase: 'REVISION' as const,
    alQueEnvio: 'El área (vuelve a radicar)',
    ocupado: false,
    pedirMotivoNegar: async () => null,
  };

  it('un escalón que no devuelve al área le devuelve al escalón anterior', async () => {
    const onDecidir = vi.fn();
    render(
      <DecidirEscalon {...base} devuelveAlQueEnvio={false} devuelveAEscalones={[{ orden: 1, nombre: 'Abogado' }]} onDecidir={onDecidir} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    expect(screen.getByText('Escalón 1: Abogado')).toBeInTheDocument();
    expect(screen.queryByText('El área (vuelve a radicar)')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/Qué hay que corregir/), 'Falta el concepto firmado');
    await userEvent.click(screen.getAllByRole('button', { name: 'Devolver' })[1]);
    expect(onDecidir).toHaveBeenCalledWith('DEVOLVER', 'Falta el concepto firmado', 1);
  });

  it('con los dos destinos deja elegir, y al área va sin escalón', async () => {
    const onDecidir = vi.fn();
    render(<DecidirEscalon {...base} devuelveAlQueEnvio devuelveAEscalones={[{ orden: 1, nombre: 'Abogado' }]} onDecidir={onDecidir} />);
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    expect(screen.getByLabelText('A quién se lo devuelves')).toHaveValue('');
    await userEvent.type(screen.getByLabelText(/Qué hay que corregir/), 'Devuelvo todo al área');
    await userEvent.click(screen.getAllByRole('button', { name: 'Devolver' })[1]);
    expect(onDecidir).toHaveBeenCalledWith('DEVOLVER', 'Devuelvo todo al área', null);
  });
});

describe('AsignarPuestos', () => {
  it('pide los puestos que dice la configuración, con una persona distinta en cada uno', async () => {
    const onAsignar = vi.fn();
    render(
      <AsignarPuestos
        ocupado={false}
        onAsignar={onAsignar}
        cargar={async () => ({
          elaboraId: 'p-abogado',
          puestos: [
            { id: 'p-abogado', nombre: 'Abogado estructurador' },
            { id: 'p-lider', nombre: 'Líder de liquidaciones' },
          ],
          candidatos: [
            { id: 'u1', nombre: 'Ana' },
            { id: 'u2', nombre: 'Beto' },
          ],
        })}
      />,
    );
    await waitFor(() => expect(screen.getByLabelText(/Abogado estructurador/)).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText(/Abogado estructurador/), 'u1');
    await userEvent.selectOptions(screen.getByLabelText(/Líder de liquidaciones/), 'u1');
    expect(screen.getByText('Cada puesto tiene que ocuparlo una persona distinta.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Asignar' })).toBeDisabled();

    await userEvent.selectOptions(screen.getByLabelText(/Líder de liquidaciones/), 'u2');
    await userEvent.click(screen.getByRole('button', { name: 'Asignar' }));
    expect(onAsignar).toHaveBeenCalledWith([
      { puestoId: 'p-abogado', usuarioId: 'u1' },
      { puestoId: 'p-lider', usuarioId: 'u2' },
    ]);
  });
});
