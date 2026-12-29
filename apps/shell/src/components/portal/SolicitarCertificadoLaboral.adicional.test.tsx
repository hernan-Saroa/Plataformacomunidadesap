import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SolicitarCertificadoLaboral } from './SolicitarCertificadoLaboral';
import { certificadosService } from '../../services/api/certificados.service';

vi.mock('../../services/api/certificados.service', () => ({
  certificadosService: {
    adicionales: {
      solicitarCodigo: vi.fn().mockResolvedValue({ challenge: 'reto' }),
      radicar: vi.fn().mockResolvedValue({ request_number: 'AD-123', receipt: 'FAILED' }),
    },
    autoservicio: { generarCodigoValidacion: vi.fn(), validarCodigoYGenerarCertificado: vi.fn() },
  },
}));
vi.mock('../certificados-laborales/VisorPDFCertificado', () => ({ VisorPDFCertificado: () => null }));
vi.mock('./CertificateCorrectionRequestModal', () => ({
  CertificateCorrectionRequestModal: () => null,
}));
vi.mock('./PublicNavbar', () => ({ PublicNavbar: () => null }));
vi.mock('../assets/ESAPLogo', () => ({ ESAPLogo: () => null }));
vi.mock('../../config/environment', () => ({ getPublicBaseUrl: () => 'https://example.test' }));
vi.mock('../ui/use-mobile', () => ({ useIsMobile: () => true }));
vi.mock('qrcode.react', () => ({ QRCodeCanvas: () => null }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each(['123456', '783249'])('radica solo el certificado adicional con %s y conserva el número si falla el acuse', async (code) => {
  render(<SolicitarCertificadoLaboral onBack={() => {}} />);
  const start = screen.getByRole('button', { name: 'Iniciar solicitud' });
  const help = screen.getByText('¿Quiénes pueden solicitar?');
  expect(help.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(screen.getByText('¿Necesitas otro tipo de certificado?'));
  fireEvent.click(screen.getByText('Talento Humano revisará tu solicitud.'));
  expect(screen.getByText('Solicitar Certificado')).toBeTruthy();
  fireEvent.click(start);
  expect(screen.queryByText('Solicitar Certificado')).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByText(/otro documento|otro certificado o documento/i)).toBeNull();
  const change = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change(/Cédula de ciudadanía/, '12345678');
  change(/Qué certificado necesitas/, 'Certificado de participación');
  const description = 'Necesito el certificado de participación del año anterior.';
  change(/Descripción de la solicitud/, description);
  fireEvent.click(screen.getByText('Enviar código de validación'));
  await screen.findByText('Confirma tu solicitud');
  expect(certificadosService.adicionales.solicitarCodigo).toHaveBeenCalledWith('12345678');
  expect(screen.getByPlaceholderText(`${code.length} dígitos`)).toBeTruthy();
  change(/Código de validación/, code.slice(0, -1));
  expect(screen.getByText('Validar y enviar solicitud')).toBeDisabled();
  change(/Código de validación/, code);
  fireEvent.click(screen.getByText('Validar y enviar solicitud'));
  await screen.findByText('AD-123');
  expect(screen.getByText(/No se pudo enviar la confirmación/)).toBeTruthy();
  expect(certificadosService.adicionales.radicar).toHaveBeenCalledWith({
    challenge: 'reto',
    code,
    subject: 'Certificado de participación',
    kind: 'CERTIFICATE',
    description,
  });
  expect(certificadosService.autoservicio.generarCodigoValidacion).not.toHaveBeenCalled();
  expect(certificadosService.autoservicio.validarCodigoYGenerarCertificado).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Volver a Certificados Laborales'));
  expect(screen.getByText('Solicitar Certificado')).toBeTruthy();
});
