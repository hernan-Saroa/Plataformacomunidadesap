import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { certificadosService } from '../../services/api/certificados.service';
import { VerificarCertificadoAdicional } from './VerificarCertificadoAdicional';

vi.mock('../../services/api/certificados.service', () => ({
  certificadosService: { adicionales: { verificar: vi.fn() } },
}));
vi.mock('../assets/ESAPLogo', () => ({ ESAPLogo: () => null }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const token = '12abfe23-11dd-4aad-a123-123456781111';
function openPage() {
  render(
    <React.StrictMode>
      <MemoryRouter initialEntries={['/verificar-certificado-adicional#' + token]}>
        <VerificarCertificadoAdicional />
      </MemoryRouter>
    </React.StrictMode>,
  );
}
it('muestra solo radicado y fecha y consulta una vez al abrir el QR', async () => {
  const verify = vi.mocked(certificadosService.adicionales.verificar);
  verify.mockResolvedValue({ valid: true, request_number: 'AD-ABCD', issued_at: '2026-12-23T09:00:00Z' });
  openPage();
  await screen.findByText('Certificado auténtico');
  expect(screen.getByText('AD-ABCD')).toBeTruthy();
  expect(verify).toHaveBeenCalledWith(token);
  expect(verify).toHaveBeenCalledTimes(1);
});
it('distingue una consulta fallida de un código inválido', async () => {
  vi.mocked(certificadosService.adicionales.verificar)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ valid: false });
  openPage();
  await screen.findByText('Consulta no disponible');
  screen.getByText('Reintentar').click();
  await screen.findByText('Código sin validar');
  expect(screen.queryByText('Certificado auténtico')).toBeNull();
});
