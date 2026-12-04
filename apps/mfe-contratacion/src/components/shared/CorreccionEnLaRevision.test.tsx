import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CorreccionEnLaRevision } from './CorreccionEnLaRevision';
import { DestinoDeDevolucion, destinoInicial } from './DestinoDeDevolucion';
import { contratacionService } from '../../services/contratacionService';
import { RondaDeAprobacion } from '../../types';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ronda = (cambios: Partial<RondaDeAprobacion> = {}): RondaDeAprobacion => ({
  id: 'r-1',
  ronda: 1,
  nombre: 'Revisión del estudio previo',
  estado: 'EN_CURSO',
  escalonActual: 4,
  iniciadaPor: 'area',
  iniciadaAt: '2026-11-25T10:00:00Z',
  cerradaAt: null,
  acciones: ['APROBAR', 'DEVOLVER'],
  motivo: null,
  escalones: [],
  ...cambios,
});

/** Corregir sin devolver y devolver dentro de la cadena (migración 149). */
describe('DestinoDeDevolucion', () => {
  it('con un solo destino no hay nada que elegir: dice cuál es', () => {
    render(
      <DestinoDeDevolucion
        ronda={ronda({ destinos: [{ escalon: null, nombre: 'Quien envió (area)' }] })}
        valor={null}
        onCambio={() => undefined}
      />,
    );
    expect(screen.getByText('Quien envió (area)')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('con varios se elige, y dice que al escalón la revisión sigue', async () => {
    const onCambio = vi.fn();
    const r = ronda({
      destinos: [
        { escalon: null, nombre: 'Quien envió (area)' },
        { escalon: 3, nombre: '3. Abogado estructurador' },
      ],
    });
    const { rerender } = render(<DestinoDeDevolucion ronda={r} valor={null} onCambio={onCambio} />);
    await userEvent.click(screen.getByRole('radio', { name: '3. Abogado estructurador' }));
    expect(onCambio).toHaveBeenCalledWith(3);

    rerender(<DestinoDeDevolucion ronda={r} valor={3} onCambio={onCambio} />);
    expect(screen.getByText(/Sigue en revisión/)).toBeInTheDocument();
  });

  it('arranca en el primero de la lista: el escalón más cercano (MEJ-005 de QA, 03/12)', () => {
    expect(
      destinoInicial(
        ronda({
          destinos: [
            { escalon: 3, nombre: '3. Abogado estructurador' },
            { escalon: 2, nombre: '2. Abogado revisor' },
            { escalon: null, nombre: 'Quien envió' },
          ],
        }),
      ),
    ).toBe(3);
    expect(destinoInicial(ronda({ destinos: [{ escalon: null, nombre: 'Quien envió' }] }))).toBeNull();
    expect(destinoInicial(ronda({ destinos: [] }))).toBeNull();
  });
});

describe('CorreccionEnLaRevision', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('sin poder corregir ni devolución de por medio no muestra nada', () => {
    const { container } = render(
      <CorreccionEnLaRevision procesoId="p-1" numeral="3.1" ronda={ronda()} onCambio={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('dice quién se la devolvió y qué pidió', () => {
    render(
      <CorreccionEnLaRevision
        procesoId="p-1"
        numeral="3.1"
        ronda={ronda({
          devueltaPor: { escalon: 4, revisadoPor: 'jefa', observaciones: 'Corrige la tilde', fecha: '2026-11-25T12:00:00Z' },
        })}
        onCambio={() => undefined}
      />,
    );
    expect(screen.getByText('Te la devolvió jefa')).toBeInTheDocument();
    expect(screen.getByText('Corrige la tilde')).toBeInTheDocument();
  });

  it('para corregir pide primero la nota, y con ella abre la corrección', async () => {
    const abrir = vi.spyOn(contratacionService, 'abrirCorreccion').mockResolvedValue({ id: 'c', nota: 'x', cambios: [] });
    const onCambio = vi.fn();
    render(
      <CorreccionEnLaRevision
        procesoId="p-1"
        numeral="3.1"
        ronda={ronda({ corregir: { documentos: true, datos: true } })}
        onCambio={onCambio}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /Corregir lo radicado/ }));
    const empezar = screen.getByRole('button', { name: 'Empezar a corregir' });
    expect(empezar).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Qué vas a corregir' }), 'Ortografía del numeral 4');
    await userEvent.click(empezar);

    expect(abrir).toHaveBeenCalledWith('p-1', '3.1', 'Ortografía del numeral 4');
    expect(onCambio).toHaveBeenCalled();
  });

  it('con la corrección abierta muestra la nota y lo que cambió', () => {
    render(
      <CorreccionEnLaRevision
        procesoId="p-1"
        numeral="5.1"
        ronda={ronda({
          corregir: { documentos: true, datos: false },
          correccionAbierta: {
            id: 'c',
            nota: 'Formato del anexo',
            cambios: [{ accion: 'CARGAR', documento: 'Anexo técnico', archivo: 'anexo.pdf', at: '2026-11-25T12:00:00Z' }],
          },
        })}
        onCambio={() => undefined}
      />,
    );
    expect(screen.getByText('Estás corrigiendo')).toBeInTheDocument();
    expect(screen.getByText('Formato del anexo')).toBeInTheDocument();
    expect(screen.getByText('Cargó Anexo técnico (anexo.pdf)')).toBeInTheDocument();
  });
});
