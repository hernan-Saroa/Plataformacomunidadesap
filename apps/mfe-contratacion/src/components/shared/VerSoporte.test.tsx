import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { VerSoportes } from './VerSoporte';
import { verODescargar } from './VisorDocumento';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** BUG-009 de QA (03/12): un Excel del historial abría el visor solo para decir que no podía mostrarlo. */
describe('correcciones de una devolución', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('un Excel se ofrece para descargar y se descarga sin abrir el visor', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(
      <VerSoportes
        soportes={[{ nombre: '4.1 ESTUDIODEMERCADO.xlsx', descargaUrl: '/files/d-1.xlsx', mimeType: XLSX } as any]}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /Descargar las correcciones · 4.1 ESTUDIODEMERCADO\.xlsx/ }));

    expect(abrir).toHaveBeenCalledWith(expect.stringContaining('d-1.xlsx'), '_blank', 'noopener,noreferrer');
    expect(screen.queryByText('Este documento no se puede mostrar aquí')).not.toBeInTheDocument();
  });

  it('un PDF se sigue viendo en el visor', () => {
    render(
      <VerSoportes soportes={[{ nombre: 'observaciones.pdf', descargaUrl: '/files/d-2.pdf', mimeType: 'application/pdf' } as any]} />,
    );
    expect(screen.getByRole('button', { name: /Ver las correcciones · observaciones\.pdf/ })).toBeInTheDocument();
  });
});

describe('verODescargar', () => {
  it('sin tipo, decide por la extensión del nombre o de la ruta', () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    const ver = vi.fn();
    verODescargar({ nombre: 'Estudio de mercado', descargaUrl: '/files/x.xlsx' }, ver);
    expect(ver).not.toHaveBeenCalled();
    expect(abrir).toHaveBeenCalledTimes(1);

    verODescargar({ nombre: 'acta.pdf', descargaUrl: '/files/y' }, ver);
    expect(ver).toHaveBeenCalledTimes(1);
  });
});
