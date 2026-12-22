import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { SelectorTipoPersona } from './CrearProcesoDesdePaa';

/** Lote QA #8, MEJ-019: en la Directa se elige natural o jurídica al crear. */
describe('SelectorTipoPersona', () => {
  it('ofrece las dos opciones y avisa la elegida', () => {
    const onElegir = vi.fn();
    render(<SelectorTipoPersona valor={null} onElegir={onElegir} />);

    const opciones = screen.getAllByRole('radio');
    expect(opciones).toHaveLength(2);
    expect(opciones.every((o) => o.getAttribute('aria-checked') === 'false')).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: /Persona Jurídica/ }));
    expect(onElegir).toHaveBeenCalledWith('JURIDICA');
  });

  it('marca la que viene elegida', () => {
    render(<SelectorTipoPersona valor="NATURAL" onElegir={() => undefined} />);
    expect(screen.getByRole('radio', { name: /Persona Natural/ })).toHaveAttribute('aria-checked', 'true');
  });
});
