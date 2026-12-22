import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const corregirTipoPersona = vi.fn();
vi.mock('../../services/contratacionService', () => ({
  contratacionService: { corregirTipoPersona: (...a: unknown[]) => corregirTipoPersona(...a) },
}));

import { ModalidadDelEstudioPrevio } from './ModalidadDelEstudioPrevio';
import { EstudioPrevio } from '../../types';

const proceso: EstudioPrevio['proceso'] = {
  id: 'p-1',
  radicado: 'CON-2026-0001',
  objeto: 'Adquisición de equipos',
  modalidad: 'MINIMA_CUANTIA',
  modalidadNombre: 'Mínima Cuantía',
  valorEstimado: 20000000,
  etapa: 3,
  radicadoPorMi: true,
};

/**
 * La modalidad dentro de la 3.1 (migración 094): de ella depende la lista de
 * documentos. Como el valor (migración 105), sale del PAA y no se cambia aquí.
 */
describe('ModalidadDelEstudioPrevio', () => {
  it('muestra la modalidad y la cuantía, y que se ratifica con el estudio previo', () => {
    render(<ModalidadDelEstudioPrevio proceso={proceso} />);

    expect(screen.getByText('Mínima Cuantía')).toBeInTheDocument();
    expect(screen.getByText(/Valor estimado/)).toBeInTheDocument();
    expect(screen.getByText(/según el PAA/)).toBeInTheDocument();
    expect(screen.getByText(/ratifica al aprobar el/)).toBeInTheDocument();
  });

  it('ni el área que radicó la puede cambiar: viene del PAA', () => {
    render(<ModalidadDelEstudioPrevio proceso={proceso} />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  describe('tipo de persona en la Directa (lote QA #8)', () => {
    const directa: EstudioPrevio['proceso'] = {
      ...proceso,
      modalidad: 'CONTRATACION_DIRECTA',
      modalidadNombre: 'Contratación Directa',
      tipoPersona: 'JURIDICA',
      tipoPersonaCorregible: true,
      documentosCargados: 2,
    };

    beforeEach(() => corregirTipoPersona.mockReset());

    it('fuera de la Directa no lo muestra', () => {
      render(<ModalidadDelEstudioPrevio proceso={proceso} />);
      expect(screen.queryByText(/Tipo de persona/)).toBeNull();
    });

    it('sin poder corregirlo, solo lo muestra', () => {
      render(<ModalidadDelEstudioPrevio proceso={{ ...directa, tipoPersonaCorregible: false }} />);
      expect(screen.getByText('Persona Jurídica')).toBeInTheDocument();
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('lo corrige advirtiendo de los documentos cargados', async () => {
      corregirTipoPersona.mockResolvedValue({});
      const onCorregido = vi.fn();
      render(<ModalidadDelEstudioPrevio proceso={directa} onCorregido={onCorregido} />);

      fireEvent.click(screen.getByRole('button', { name: /Corregir: es Persona Natural/ }));
      expect(await screen.findByText('Ya hay 2 documentos cargados')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Cambiar a Persona Natural' }));
      await waitFor(() => expect(corregirTipoPersona).toHaveBeenCalledWith('p-1', 'NATURAL', undefined));
      await waitFor(() => expect(onCorregido).toHaveBeenCalled());
    });
  });
});
