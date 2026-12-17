import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { useOrdenDelHistorial } from './OrdenDelHistorial';

function Historial({ eventos }: { eventos: string[] }) {
  const { lista, boton } = useOrdenDelHistorial(eventos);
  return (
    <>
      {boton}
      <ul>
        {lista.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </>
  );
}

const textos = () => screen.getAllByRole('listitem').map((li) => li.textContent);

describe('Orden del historial (MEJ-009)', () => {
  it('muestra lo más reciente primero y deja invertirlo', async () => {
    render(<Historial eventos={['primero', 'segundo', 'tercero']} />);
    expect(textos()).toEqual(['tercero', 'segundo', 'primero']);

    await userEvent.click(screen.getByRole('button', { name: /Más recientes primero/ }));
    expect(textos()).toEqual(['primero', 'segundo', 'tercero']);
    expect(screen.getByRole('button', { name: /Más antiguos primero/ })).toBeInTheDocument();
  });
});
