import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DocumentosDelEstudioEnElPliego } from './DocumentosDelEstudioEnElPliego';
import { contratacionService } from '../../services/contratacionService';
import { DocumentoDelEstudioEnElPliego } from '../../types';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const original = {
  nombre: 'anexo.pdf',
  descargaUrl: '/hiring/files/anexo.pdf',
  mimeType: 'application/pdf',
  subidoPor: 'area.tecnica',
  cargadoAt: '2026-11-20T10:00:00.000Z',
};

const documento = (cambios: Partial<DocumentoDelEstudioEnElPliego> = {}): DocumentoDelEstudioEnElPliego => ({
  codigo: 'ANEXO_TECNICO',
  nombre: 'Anexo técnico',
  original,
  incorporado: false,
  vigente: null,
  historial: [],
  ...cambios,
});

/** AJU-007 de QA (01/12): reutilizar o versionar los documentos del estudio previo en la 5.6.1. */
describe('DocumentosDelEstudioEnElPliego (AJU-007)', () => {
  beforeEach(() => vi.restoreAllMocks());

  const pintar = (d: DocumentoDelEstudioEnElPliego, puedeAjustar = true) =>
    render(
      <DocumentosDelEstudioEnElPliego
        procesoId="p-1"
        documentos={[d]}
        puedeAjustar={puedeAjustar}
        onEstado={vi.fn()}
        onVer={vi.fn()}
      />,
    );

  it('muestra el documento del estudio previo y lo incorpora tal cual', async () => {
    const incorporar = vi
      .spyOn(contratacionService, 'incorporarDelEstudioPrevio')
      .mockResolvedValue({} as never);
    pintar(documento());

    expect(screen.getByText('No va en el pliego definitivo')).toBeInTheDocument();
    expect(screen.getByText(/Estudio previo: anexo.pdf/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Incorporar tal cual/ }));
    expect(incorporar).toHaveBeenCalledWith('p-1', 'ANEXO_TECNICO');
  });

  it('la versión nueva pide qué cambió antes de cargarla', async () => {
    const version = vi.spyOn(contratacionService, 'versionDelEstudioPrevio').mockResolvedValue({} as never);
    pintar(documento());

    const archivo = new File(['x'], 'anexo-v2.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByLabelText('Versión nueva de Anexo técnico'), archivo);

    expect(version).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Qué cambió en esta versión/), 'Se ajustaron especificaciones');
    await userEvent.click(screen.getByRole('button', { name: 'Cargar la versión' }));

    expect(version).toHaveBeenCalledWith('p-1', 'ANEXO_TECNICO', archivo, 'Se ajustaron especificaciones');
  });

  it('una versión nueva vigente dice qué cambió y deja ver el historial', async () => {
    pintar(
      documento({
        incorporado: true,
        vigente: {
          id: 'f-2',
          nuevaVersion: true,
          nombre: 'anexo-v2.pdf',
          descargaUrl: '/hiring/files/v2.pdf',
          mimeType: 'application/pdf',
          observacion: 'Ajuste por la observación 3',
          registradoPor: 'abogado.caso',
          registradoAt: '2026-11-28T10:00:00.000Z',
          retiradoAt: null,
          retiradoPor: null,
        },
        historial: [
          {
            id: 'f-1',
            nuevaVersion: false,
            nombre: 'anexo.pdf',
            descargaUrl: '/hiring/files/anexo.pdf',
            mimeType: 'application/pdf',
            observacion: null,
            registradoPor: 'abogado.caso',
            registradoAt: '2026-11-27T10:00:00.000Z',
            retiradoAt: '2026-11-28T10:00:00.000Z',
            retiradoPor: 'abogado.caso',
          },
        ],
      }),
    );

    expect(screen.getByText('Versión nueva para el pliego')).toBeInTheDocument();
    expect(screen.getByText(/Ajuste por la observación 3/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Incorporar tal cual/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Ver el historial/ }));
    expect(screen.getByText(/Incorporado tal cual/)).toBeInTheDocument();
  });

  it('sin permiso para ajustar solo se consulta', () => {
    pintar(documento(), false);
    expect(screen.queryByRole('button', { name: /Nueva versión/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Incorporar/ })).not.toBeInTheDocument();
  });
});
