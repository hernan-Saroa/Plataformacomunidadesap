import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SelectorMultiple } from './SelectorMultiple';
import { filtrarDocumentos } from './DocumentosQuePide';

const MODALIDADES = [
  { valor: 'LP', nombre: 'Licitación Pública' },
  { valor: 'SAMC', nombre: 'Selección Abreviada de Menor Cuantía' },
  { valor: 'CD', nombre: 'Contratación Directa' },
];

function Probar() {
  const [elegidas, setElegidas] = useState<string[]>([]);
  return (
    <SelectorMultiple
      etiqueta="Modalidades en las que se pide"
      vacio="Todas las modalidades"
      opciones={MODALIDADES}
      elegidas={elegidas}
      onCambio={setElegidas}
    />
  );
}

/** MEJ-002 de QA (03/12): elegir modalidades y tipologías con buscador, no con un muro de casillas. */
describe('SelectorMultiple', () => {
  it('busca sin tildes, elige y muestra lo elegido como etiquetas que se quitan', async () => {
    render(<Probar />);
    expect(screen.getByText('Todas las modalidades')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Elegir modalidades/ }));
    await userEvent.type(screen.getByLabelText(/Buscar en modalidades/), 'licitacion');
    expect(screen.queryByRole('checkbox', { name: 'Contratación Directa' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Licitación Pública' }));

    expect(screen.getByRole('button', { name: 'Quitar Licitación Pública' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Licitación Pública' }));
    expect(screen.getByText('Todas las modalidades')).toBeInTheDocument();
  });

  it('selecciona todas y limpia la selección', async () => {
    render(<Probar />);
    await userEvent.click(screen.getByRole('button', { name: /Elegir modalidades/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Seleccionar todas' }));
    expect(screen.getAllByRole('button', { name: /^Quitar / })).toHaveLength(3);

    await userEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }));
    expect(screen.queryAllByRole('button', { name: /^Quitar / })).toHaveLength(0);
  });
});

/** MEJ-001 de QA (03/12): filtros combinados de la lista de documentos. */
describe('filtrarDocumentos', () => {
  const doc = (nombre: string, extra: Record<string, unknown> = {}) => ({
    nombre,
    codigo: '',
    obligatorio: true,
    informativo: false,
    modalidades: [] as string[],
    tipologias: [] as string[],
    ...extra,
  });
  const lista = [
    doc('Estudios previos – LP', { codigo: 'BS-FO-047', modalidades: ['LP'] }),
    doc('Guía de estructuración', { informativo: true, obligatorio: false }),
    doc('Anexo técnico', { obligatorio: false, tipologias: ['Obra pública'] }),
    doc('Consulta de antecedentes', { modalidades: ['CD'] }),
  ];
  const sin = { texto: '', modalidad: '', tipologia: '', condicion: 'TODOS' as const };

  it('busca por nombre o código, sin tildes', () => {
    expect(filtrarDocumentos(lista, { ...sin, texto: 'guia' }).map((d) => d.nombre)).toEqual(['Guía de estructuración']);
    expect(filtrarDocumentos(lista, { ...sin, texto: 'fo-047' })).toHaveLength(1);
  });

  it('por modalidad incluye los que se piden en todas', () => {
    expect(filtrarDocumentos(lista, { ...sin, modalidad: 'LP' }).map((d) => d.nombre)).toEqual([
      'Estudios previos – LP',
      'Guía de estructuración',
      'Anexo técnico',
    ]);
  });

  it('por condición distingue obligatorio, opcional y de consulta, y combina filtros', () => {
    expect(filtrarDocumentos(lista, { ...sin, condicion: 'CONSULTA' })).toHaveLength(1);
    expect(filtrarDocumentos(lista, { ...sin, condicion: 'OPCIONAL' }).map((d) => d.nombre)).toEqual(['Anexo técnico']);
    expect(
      filtrarDocumentos(lista, { ...sin, condicion: 'OBLIGATORIO', modalidad: 'CD' }).map((d) => d.nombre),
    ).toEqual(['Consulta de antecedentes']);
  });
});
