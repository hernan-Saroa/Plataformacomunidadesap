import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AsignarPuestos, DecidirEscalon, devolucionPendiente, EventoDeTramite, HistorialDelTramite } from './PiezasDeCadena';

/**
 * Las piezas de las cadenas en los trámites (157): los puestos y los destinos
 * de una devolución salen de la configuración, no de papeles fijos. Desde el
 * 04/12 la decisión tiene el formato de la de una actividad del proceso.
 */
describe('DecidirEscalon', () => {
  const base = {
    acciones: ['APROBAR', 'DEVOLVER'] as ('APROBAR' | 'DEVOLVER')[],
    escalon: 'Revisor',
    fase: 'REVISION' as const,
    alQueEnvio: 'El área (vuelve a radicar)',
    ocupado: false,
  };

  it('un escalón que no devuelve al área le devuelve al escalón anterior', async () => {
    const onDecidir = vi.fn();
    render(
      <DecidirEscalon {...base} devuelveAlQueEnvio={false} devuelveAEscalones={[{ orden: 1, nombre: 'Abogado' }]} onDecidir={onDecidir} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    expect(screen.getByText('Escalón 1: Abogado')).toBeInTheDocument();
    expect(screen.queryByText('El área (vuelve a radicar)')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Observaciones de la devolución'), 'Falta el concepto firmado');
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    expect(onDecidir).toHaveBeenCalledWith('DEVOLVER', 'Falta el concepto firmado', 1, []);
  });

  it('con varios destinos el más cercano va primero y quien envió al final', async () => {
    const onDecidir = vi.fn();
    render(
      <DecidirEscalon
        {...base}
        devuelveAlQueEnvio
        devuelveAEscalones={[
          { orden: 1, nombre: 'Abogado' },
          { orden: 2, nombre: 'Coordinador' },
        ]}
        onDecidir={onDecidir}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    const opciones = screen.getAllByRole('radio');
    expect(opciones.map((o) => o.closest('label')?.textContent)).toEqual([
      'Escalón 2: Coordinador',
      'Escalón 1: Abogado',
      'El área (vuelve a radicar)',
    ]);
    expect(opciones[0]).toBeChecked();

    await userEvent.click(screen.getByLabelText('El área (vuelve a radicar)'));
    await userEvent.type(screen.getByLabelText('Observaciones de la devolución'), 'Devuelvo todo al área');
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    expect(onDecidir).toHaveBeenCalledWith('DEVOLVER', 'Devuelvo todo al área', null, []);
  });

  it('aprobar pide antes las observaciones, opcionales (MEJ-007)', async () => {
    const onDecidir = vi.fn();
    render(<DecidirEscalon {...base} devuelveAlQueEnvio onDecidir={onDecidir} />);
    await userEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    expect(onDecidir).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Observaciones de la aprobación'), 'Conforme con la justificación');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar la aprobación' }));
    expect(onDecidir).toHaveBeenCalledWith('APROBAR', 'Conforme con la justificación', undefined, []);
  });

  it('negar pide el motivo en la misma tarjeta, sin diálogo', async () => {
    const onDecidir = vi.fn();
    render(<DecidirEscalon {...base} acciones={['APROBAR', 'DEVOLVER', 'NEGAR']} devuelveAlQueEnvio onDecidir={onDecidir} />);
    await userEvent.click(screen.getByRole('button', { name: 'Negar' }));
    expect(screen.getByRole('button', { name: 'Negar' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo de la negativa'), 'No hay recursos');
    await userEvent.click(screen.getByRole('button', { name: 'Negar' }));
    expect(onDecidir).toHaveBeenCalledWith('NEGAR', 'No hay recursos', undefined, []);
  });
});

describe('La devolución y el historial del trámite', () => {
  const evento = (id: string, accion: string, at: string, observaciones: string | null = null): EventoDeTramite => ({
    id,
    accion,
    observaciones,
    detalle: {},
    por: 'Ana',
    at,
  });

  it('la devolución deja de estar pendiente cuando se reenvía', () => {
    const devuelta = [evento('1', 'RADICAR', '2026-12-01T10:00:00Z'), evento('2', 'DEVOLVER', '2026-12-02T10:00:00Z', 'Falta el RUT')];
    expect(devolucionPendiente(devuelta)?.id).toBe('2');
    expect(devolucionPendiente([...devuelta, evento('3', 'CORREGIR_DOCUMENTO', '2026-12-03T10:00:00Z')])?.id).toBe('2');
    expect(devolucionPendiente([...devuelta, evento('4', 'REENVIAR', '2026-12-03T10:00:00Z')])).toBeNull();
  });

  it('el historial muestra primero lo más reciente y se puede invertir (MEJ-009)', async () => {
    render(
      <HistorialDelTramite
        eventos={[evento('1', 'RADICAR', '2026-12-01T10:00:00Z', 'primero'), evento('2', 'APROBAR', '2026-12-02T10:00:00Z', 'segundo')]}
        nombres={{ RADICAR: 'Radicó', APROBAR: 'Aprobó' }}
        documentos={[]}
        onVer={() => undefined}
      />,
    );
    const orden = () => screen.getAllByText(/^(primero|segundo)$/).map((n) => n.textContent);
    expect(orden()).toEqual(['segundo', 'primero']);
    await userEvent.click(screen.getByRole('button', { name: /Más recientes primero/ }));
    expect(orden()).toEqual(['primero', 'segundo']);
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
