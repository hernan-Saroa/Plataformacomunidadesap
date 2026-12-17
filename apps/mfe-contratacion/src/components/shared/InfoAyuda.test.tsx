import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConFaltantes, faltantes, InfoAyuda, minimoCaracteres } from './InfoAyuda';

describe('faltantes y minimoCaracteres', () => {
  it('deja solo lo que no se cumple', () => {
    expect(faltantes([true, 'A'], [false, 'B'], [false, 'C'])).toEqual(['B', 'C']);
  });

  it('cuenta los caracteres que van', () => {
    expect(minimoCaracteres('Escribir el motivo', 'hola', 10)).toEqual([
      false,
      'Escribir el motivo (mínimo 10 caracteres, van 4)',
    ]);
    expect(minimoCaracteres('Escribir el motivo', '   ', 10)[1]).toBe('Escribir el motivo (mínimo 10 caracteres)');
    expect(minimoCaracteres('Escribir el motivo', 'un motivo largo', 10)[0]).toBe(true);
  });
});

describe('ConFaltantes', () => {
  it('sin nada que falte no pinta el icono', () => {
    render(
      <ConFaltantes falta={[]}>
        <button type="button">Guardar</button>
      </ConFaltantes>,
    );
    expect(screen.queryByRole('button', { name: /Qué falta/ })).toBeNull();
  });

  it('con algo que falte, el icono lo dice al pasar por encima', async () => {
    render(
      <ConFaltantes falta={['Adjuntar el acta', 'Indicar la fecha']}>
        <button type="button" disabled>
          Guardar
        </button>
      </ConFaltantes>,
    );
    const icono = screen.getByRole('button', { name: 'Qué falta: Adjuntar el acta; Indicar la fecha' });
    await userEvent.hover(icono);
    const burbuja = screen.getByRole('tooltip');
    expect(burbuja).toHaveTextContent('Para habilitar este botón falta:');
    expect(burbuja).toHaveTextContent('Adjuntar el acta');
    await userEvent.unhover(icono);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('el botón no se vuelve a montar cuando deja de faltar algo', () => {
    const { rerender } = render(
      <ConFaltantes falta={['Adjuntar el acta']}>
        <button type="button">Guardar</button>
      </ConFaltantes>,
    );
    const antes = screen.getByRole('button', { name: 'Guardar' });
    rerender(
      <ConFaltantes falta={[]}>
        <button type="button">Guardar</button>
      </ConFaltantes>,
    );
    expect(screen.getByRole('button', { name: 'Guardar' })).toBe(antes);
  });
});

describe('InfoAyuda', () => {
  it('se abre también con el teclado', async () => {
    render(<InfoAyuda titulo="Qué se necesita">Tener el contrato</InfoAyuda>);
    await userEvent.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Tener el contrato');
  });
});
