import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { CampoTipoRubro } from './CampoTipoRubro';
import { TipoRubro, datosTipoRubro, tipoRubroCompleto } from './tipoRubro';

function Campo({ rubro }: { rubro: string }) {
  const [tipo, setTipo] = useState<TipoRubro | ''>('');
  const [texto, setTexto] = useState('');
  return (
    <CampoTipoRubro
      id="t"
      rubro={rubro}
      elegido={tipo}
      justificacion={texto}
      onElegir={setTipo}
      onJustificar={setTexto}
    />
  );
}

describe('Tipo de rubro (AJU-004)', () => {
  it('C es proyecto de inversión, de solo lectura', () => {
    render(<Campo rubro="C-2402-1000-15" />);
    expect(screen.getByLabelText('Tipo de rubro: Proyecto de inversión')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('A es rubro de funcionamiento, sin importar mayúsculas', () => {
    render(<Campo rubro="a-02-02-02-008" />);
    expect(screen.getByLabelText('Tipo de rubro: Rubro de funcionamiento')).toBeInTheDocument();
  });

  it('otro prefijo avisa y pide elegir el tipo, sin asignar uno', () => {
    render(<Campo rubro="B-10-01" />);
    expect(screen.getByText(/empieza por «B»/)).toBeInTheDocument();
    const tipo = screen.getByLabelText(/Tipo de rubro/) as HTMLSelectElement;
    expect(tipo.value).toBe('');
    fireEvent.change(tipo, { target: { value: 'SERVICIO_DEUDA' } });
    expect(tipo.value).toBe('SERVICIO_DEUDA');
  });

  it('sin rubro no muestra nada', () => {
    const { container } = render(<Campo rubro="  " />);
    expect(container).toBeEmptyDOMElement();
  });

  it('el formulario queda completo con prefijo conocido, o con tipo y justificación', () => {
    expect(tipoRubroCompleto('C-1', '', '')).toBe(true);
    expect(tipoRubroCompleto('B-1', '', '')).toBe(false);
    expect(tipoRubroCompleto('B-1', 'OTRO', 'corto')).toBe(false);
    expect(tipoRubroCompleto('B-1', 'OTRO', 'Rubro de una fuente especial')).toBe(true);
    expect(datosTipoRubro('C-1', 'OTRO', 'x')).toEqual({});
    expect(datosTipoRubro('B-1', 'OTRO', ' Fuente especial ')).toEqual({
      tipoRubro: 'OTRO',
      justificacionTipoRubro: 'Fuente especial',
    });
  });
});

describe('Certificado de cada CDP (AJU-005)', () => {
  it('cada CDP enlaza su propio certificado', async () => {
    const { CertificadoDelCdp } = await import('./CertificadoDelCdp');
    const { getByRole } = render(
      <CertificadoDelCdp
        cdp={{ numero: 'CDP-1', soporte: { nombre: 'cdp-1.pdf', descargaUrl: '/files/x.pdf', mimeType: null } } as never}
      />,
    );
    expect(getByRole('link', { name: /Certificado: cdp-1.pdf/ })).toHaveAttribute('href', expect.stringContaining('/files/x.pdf'));
  });

  it('sin certificado no muestra enlace', async () => {
    const { CertificadoDelCdp } = await import('./CertificadoDelCdp');
    const { container } = render(<CertificadoDelCdp cdp={{ numero: 'CDP-2', soporte: null } as never} />);
    expect(container).toBeEmptyDOMElement();
  });
});
