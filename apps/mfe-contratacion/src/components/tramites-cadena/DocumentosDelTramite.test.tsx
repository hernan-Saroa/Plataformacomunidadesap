import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DocumentosDelTramite } from './DocumentosDelTramite';
import { DocumentoDeTramite } from './PiezasDeCadena';

const doc = (id: string, clase: string, version: number, vigente: boolean, requisitoId: string | null = null): DocumentoDeTramite => ({
  id,
  clase,
  requisitoId,
  nombre: clase === 'MINUTA' ? 'Minuta de la modificación' : 'Justificación',
  archivoUrl: `hiring/files/${id}.pdf`,
  archivoNombreOriginal: `${id}.pdf`,
  mimeType: 'application/pdf',
  version,
  vigente,
  subidoPor: 'Ana',
  createdAt: `2026-12-0${version}T10:00:00Z`,
});

/** Los documentos de los trámites con el formato de la lista de chequeo del proceso (04/12). */
describe('DocumentosDelTramite', () => {
  it('reemplazar sube el archivo de una vez, sin un segundo botón (MEJ-008)', async () => {
    const onSubir = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <DocumentosDelTramite
        requisitos={[{ id: 'r1', nombre: 'Justificación', obligatorio: true }]}
        documentos={[doc('j1', 'REQUISITO', 1, true, 'r1')]}
        nombresDeClase={{}}
        puedeCargar
        onSubir={onSubir}
        onVer={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: /Reemplazar archivo/ })).toBeInTheDocument();
    const archivo = new File(['x'], 'nueva.pdf', { type: 'application/pdf' });
    await userEvent.upload(container.querySelector('input[type="file"]') as HTMLInputElement, archivo);
    expect(onSubir).toHaveBeenCalledWith('r1', archivo);
    expect(screen.queryByRole('button', { name: 'Subir' })).not.toBeInTheDocument();
  });

  it('añade documentos adicionales y solo ofrece retirar los que uno cargó (MEJ-006)', async () => {
    const onAdjuntar = vi.fn().mockResolvedValue(undefined);
    const onRetirar = vi.fn().mockResolvedValue(undefined);
    render(
      <DocumentosDelTramite
        requisitos={[]}
        documentos={[
          { ...doc('c1', 'OTRO', 1, true), retirable: true },
          { ...doc('c2', 'OTRO', 1, true), retirable: false },
        ]}
        nombresDeClase={{}}
        puedeCargar={false}
        onSubir={vi.fn()}
        onVer={() => undefined}
        adicionales={{ puede: true, onAdjuntar, onRetirar }}
      />,
    );
    expect(screen.getByText('Otros documentos adjuntos')).toBeInTheDocument();
    expect(screen.getAllByTitle('Retirar del expediente')).toHaveLength(1);
    await userEvent.click(screen.getByTitle('Retirar del expediente'));
    expect(onRetirar).toHaveBeenCalledWith('c1');

    const cotizacion = new File(['x'], 'cotizacion.pdf', { type: 'application/pdf' });
    await userEvent.click(screen.getByRole('button', { name: /Añadir documentos adicionales/ }));
    await userEvent.upload(screen.getByLabelText('Documentos adicionales'), [cotizacion]);
    await userEvent.click(screen.getByRole('button', { name: 'Adjuntar' }));
    expect(onAdjuntar).toHaveBeenCalledWith([cotizacion], undefined);
  });

  it('el adicional lleva su descripción y se muestra con ella, con el archivo debajo (BUG-018)', async () => {
    const onAdjuntar = vi.fn().mockResolvedValue(undefined);
    render(
      <DocumentosDelTramite
        requisitos={[]}
        documentos={[{ ...doc('c1', 'OTRO', 1, true), nombre: 'Concepto financiero', retirable: true }]}
        nombresDeClase={{}}
        puedeCargar={false}
        onSubir={vi.fn()}
        onVer={() => undefined}
        adicionales={{ puede: true, onAdjuntar, onRetirar: vi.fn() }}
      />,
    );
    expect(screen.getByText('Concepto financiero')).toBeInTheDocument();
    expect(screen.getByText(/c1\.pdf ·/)).toBeInTheDocument();

    const soporte = new File(['x'], 'pago.pdf', { type: 'application/pdf' });
    await userEvent.click(screen.getByRole('button', { name: /Añadir documentos adicionales/ }));
    await userEvent.type(screen.getByLabelText('Qué son (opcional)'), 'Soporte de pago');
    await userEvent.upload(screen.getByLabelText('Documentos adicionales'), [soporte]);
    await userEvent.click(screen.getByRole('button', { name: 'Adjuntar' }));
    expect(onAdjuntar).toHaveBeenCalledWith([soporte], 'Soporte de pago');
    expect(screen.queryByLabelText('Qué son (opcional)')).not.toBeInTheDocument();
  });

  it('la minuta muestra la versión vigente y el historial empieza por la más reciente (MEJ-010)', async () => {
    render(
      <DocumentosDelTramite
        requisitos={[]}
        documentos={[doc('m1', 'MINUTA', 1, false), doc('m2', 'MINUTA', 2, false), doc('m3', 'MINUTA', 3, true), doc('s1', 'SOPORTE', 1, true)]}
        nombresDeClase={{ MINUTA: 'Minuta de la modificación' }}
        puedeCargar={false}
        onSubir={vi.fn()}
        onVer={() => undefined}
      />,
    );
    expect(screen.getByText('Versión 3')).toBeInTheDocument();
    expect(screen.queryByText(/s1\.pdf/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /2 versiones anteriores/ }));
    const anteriores = screen.getAllByText(/^m[12]\.pdf$/).map((n) => n.textContent);
    expect(anteriores).toEqual(['m2.pdf', 'm1.pdf']);
  });
});
