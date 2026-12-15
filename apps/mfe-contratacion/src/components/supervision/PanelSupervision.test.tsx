import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PanelSupervision } from './PanelSupervision';
import { contratacionService } from '../../services/contratacionService';
import { EstadoSupervision } from '../../types';

vi.mock('../../services/contratacionService', () => ({
  contratacionService: {
    supervision: vi.fn(),
    apoyosSupervision: vi.fn(),
    firmaDeActividad: vi.fn().mockResolvedValue({ requiereFirma: false }),
    urlDescarga: (url: string) => `https://gateway${url}`,
  },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const servicio = contratacionService as unknown as {
  supervision: ReturnType<typeof vi.fn>;
  apoyosSupervision: ReturnType<typeof vi.fn>;
};

const conSupervisor = (parcial: Partial<EstadoSupervision> = {}): EstadoSupervision => ({
  admiteSupervisor: true,
  motivoNoAdmite: null,
  puedeDesignar: false,
  avisoPendiente: false,
  supervisor: {
    id: 's-1',
    nombre: 'Marta Díaz',
    cargo: null,
    email: 'marta@esap.edu.co',
    fechaDesignacion: '2026-12-01',
    designadoPor: null,
    alertaEnviadaAt: '2026-12-01T10:00:00Z',
    acto: { nombre: 'memorando.pdf', url: '/hiring/files/memorando.pdf' },
    apoyos: [],
  },
  historial: [],
  ...parcial,
});

/** Validación de QA del 14/12 sobre la 8.2 (EFDS-1161). */
describe('PanelSupervision · validación de QA del 14/12', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('el soporte de la designación se llama «Memorando de designación / notificación»', async () => {
    servicio.supervision.mockResolvedValue(
      conSupervisor({ supervisor: null, puedeDesignar: true }),
    );
    render(<PanelSupervision procesoId="p-1" />);

    await userEvent.click(await screen.findByRole('button', { name: /Designar supervisor/ }));
    expect(screen.getByText('Memorando de designación / notificación')).toBeInTheDocument();
  });

  it('registra apoyos jurídico, técnico o financiero asociados a una persona', async () => {
    servicio.supervision.mockResolvedValue(conSupervisor());
    servicio.apoyosSupervision.mockResolvedValue(
      conSupervisor({
        supervisor: {
          ...conSupervisor().supervisor!,
          apoyos: [{ tipo: 'TECNICO', nombre: 'Pedro Gil', cargo: null, email: null }],
        },
      }),
    );
    render(<PanelSupervision procesoId="p-1" />);

    expect(await screen.findByText(/Sin apoyos registrados/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Registrar apoyos/ }));
    await userEvent.selectOptions(screen.getByLabelText('Apoyo'), 'TECNICO');
    await userEvent.type(screen.getByLabelText(/Persona/), 'Pedro Gil');
    await userEvent.click(screen.getByRole('button', { name: /Guardar apoyos/ }));

    expect(servicio.apoyosSupervision).toHaveBeenCalledWith('p-1', [{ tipo: 'TECNICO', nombre: 'Pedro Gil' }]);
    expect(await screen.findByText('Técnico:')).toBeInTheDocument();
  });

  it('el historial deja abrir el memorando de cada supervisor anterior', async () => {
    servicio.supervision.mockResolvedValue(
      conSupervisor({
        historial: [
          {
            nombre: 'Luis Prado',
            cargo: null,
            fechaDesignacion: '2026-10-01',
            relevadoAt: '2026-11-30T10:00:00Z',
            motivoRelevo: 'Traslado a otra dependencia',
            acto: { nombre: 'memorando-luis.pdf', url: '/hiring/files/memorando-luis.pdf' },
            apoyos: [],
          },
        ],
      }),
    );
    render(<PanelSupervision procesoId="p-1" />);

    const enlace = await screen.findByRole('link', { name: /memorando-luis\.pdf/ });
    expect(enlace).toHaveAttribute('href', 'https://gateway/hiring/files/memorando-luis.pdf');
  });
});
