import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const obtenerExpediente = vi.fn();
const solicitarRpPorCorreo = vi.fn();
const avisarInicioContrato = vi.fn();
vi.mock('../../services/contratacionService', () => ({
  contratacionService: {
    obtenerExpediente: (...a: unknown[]) => obtenerExpediente(...a),
    solicitarRpPorCorreo: (...a: unknown[]) => solicitarRpPorCorreo(...a),
    avisarInicioContrato: (...a: unknown[]) => avisarInicioContrato(...a),
  },
}));

import { CorreosDelRp, documentosAdjuntables } from './CorreosDelRp';
import { CorreosDelRp as Correos, DocumentoExpediente } from '../../types';

const base: Correos = {
  puedeSolicitar: true,
  presupuesto: 'presupuesto@esap.edu.co',
  mensajeSugerido: 'Solicitamos la expedición del registro presupuestal.',
  avisoInicio: true,
  puedeAvisar: true,
  publicador: 'publicador@esap.edu.co',
  contratista: 'ana@correo.com',
  envios: [],
};

const doc = (id: string, extra: Partial<DocumentoExpediente> = {}): DocumentoExpediente => ({
  id,
  tipo: 'ADJUNTO',
  nombre: `Documento ${id}`,
  numeral: '8.1',
  hashSha256: 'h',
  version: 1,
  createdAt: '2026-12-16T10:00:00Z',
  descargaUrl: `/files/${id}.pdf`,
  ...extra,
});

/** Lote QA #8, EFDS-1163: solicitud del RP a Presupuesto y aviso de inicio al publicador. */
describe('CorreosDelRp', () => {
  beforeEach(() => {
    obtenerExpediente.mockReset();
    solicitarRpPorCorreo.mockReset();
    avisarInicioContrato.mockReset();
  });

  it('solo ofrece para adjuntar lo que tiene archivo y no fue sustituido', () => {
    const lista = documentosAdjuntables([
      doc('a'),
      doc('b', { sustituido: true }),
      doc('c', { descargaUrl: undefined }),
      doc('d', { tipo: 'SNAPSHOT_FORMULARIO' }),
    ]);
    expect(lista.map((d) => d.id)).toEqual(['a']);
  });

  it('envía a Presupuesto con el correo de Configuración, el mensaje propuesto y los documentos marcados', async () => {
    obtenerExpediente.mockResolvedValue({ documentos: [doc('a'), doc('b', { numeral: '4.2', requisitoNombre: 'CDP' })] });
    solicitarRpPorCorreo.mockResolvedValue({ correos: base, envio: { enviado: true, para: ['presupuesto@esap.edu.co'], noSalio: [], adjuntos: [], quedanFuera: [] } });
    const onEnviado = vi.fn();
    render(<CorreosDelRp procesoId="p1" correos={base} onEnviado={onEnviado} />);

    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitud de RP por correo/ }));
    expect(screen.getByLabelText(/^Para/)).toHaveValue('presupuesto@esap.edu.co');
    expect(screen.getByLabelText(/^Mensaje/)).toHaveValue('Solicitamos la expedición del registro presupuestal.');

    fireEvent.click(await screen.findByRole('checkbox', { name: 'CDP' }));
    fireEvent.click(screen.getByRole('button', { name: /Enviar con 1 adjunto/ }));

    await waitFor(() =>
      expect(solicitarRpPorCorreo).toHaveBeenCalledWith(
        'p1',
        { para: 'presupuesto@esap.edu.co', mensaje: 'Solicitamos la expedición del registro presupuestal.', documentoIds: ['b'] },
        [],
      ),
    );
    await waitFor(() => expect(onEnviado).toHaveBeenCalled());
  });

  it('el aviso al publicador pide la fecha de inicio y propone el correo del contratista', async () => {
    avisarInicioContrato.mockResolvedValue({ correos: base, envio: { enviado: true, para: ['publicador@esap.edu.co'], noSalio: [], adjuntos: [], quedanFuera: [] } });
    render(<CorreosDelRp procesoId="p1" correos={base} onEnviado={() => undefined} />);

    fireEvent.click(screen.getByRole('button', { name: /Enviar al publicador/ }));
    expect(screen.getByLabelText(/Correo del contratista/)).toHaveValue('ana@correo.com');
    expect(screen.getByRole('button', { name: 'Enviar aviso' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Fecha de inicio/), { target: { value: '2027-01-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));

    await waitFor(() =>
      expect(avisarInicioContrato).toHaveBeenCalledWith('p1', {
        publicador: 'publicador@esap.edu.co',
        contratista: 'ana@correo.com',
        fechaInicio: '2027-01-15',
      }),
    );
  });

  it('fuera de la Directa de persona natural no hay aviso al publicador', () => {
    render(
      <CorreosDelRp procesoId="p1" correos={{ ...base, avisoInicio: false, puedeAvisar: false }} onEnviado={() => undefined} />,
    );
    expect(screen.queryByRole('button', { name: /Enviar al publicador/ })).toBeNull();
  });

  it('enseña lo enviado con destinatarios y adjuntos', () => {
    render(
      <CorreosDelRp
        procesoId="p1"
        correos={{
          ...base,
          puedeSolicitar: false,
          puedeAvisar: false,
          envios: [
            {
              tipo: 'PRESUPUESTO',
              fecha: '2026-12-16T15:00:00Z',
              usuario: 'gestor@esap.edu.co',
              para: ['presupuesto@esap.edu.co'],
              noSalio: [],
              documentos: ['minuta.pdf'],
              quedanFuera: [],
              fechaInicio: null,
            },
          ],
        }}
        onEnviado={() => undefined}
      />,
    );
    expect(screen.getByText('Solicitud de RP a Presupuesto')).toBeInTheDocument();
    expect(screen.getByText('Para: presupuesto@esap.edu.co')).toBeInTheDocument();
    expect(screen.getByText('Adjuntos: minuta.pdf')).toBeInTheDocument();
  });
});
