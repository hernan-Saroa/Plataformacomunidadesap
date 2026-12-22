import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../../../shell/src/services/api';
import { getRundHistorialAcademico } from './ptaApi';

vi.mock('../../../../shell/src/services/api', () => ({ apiClient: { get: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

describe('REQ-RUND-F016 — consulta del historial académico del docente', () => {
  it('pide el historial por id de docente (codificado) y sin caché', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ success: true, data: [{ id: 'h1' }] });
    expect(await getRundHistorialAcademico('doc/1')).toEqual([{ id: 'h1' }]);
    const [url, , opciones] = vi.mocked(apiClient.get).mock.calls[0];
    expect(url).toMatch(/\/pta\/banco-docentes\/doc%2F1\/historial-academico$/);
    expect(opciones).toMatchObject({ cache: 'no-store', skipErrorToast: true });
  });

  it('una lista vacía es un resultado válido, no un error', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ success: true, data: [] });
    expect(await getRundHistorialAcademico('doc-1')).toEqual([]);
  });

  it.each([{ success: false, data: [] }, { success: true, data: null }, { success: true, data: { no: 'lista' } }])(
    'no convierte una respuesta fallida o inválida (%j) en un historial vacío', async (respuesta) => {
      vi.mocked(apiClient.get).mockResolvedValue(respuesta);
      await expect(getRundHistorialAcademico('doc-1')).rejects.toThrow('No fue posible');
    },
  );

  it('propaga el fallo de red para que la pantalla muestre el error', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new Error('network'));
    await expect(getRundHistorialAcademico('doc-1')).rejects.toThrow('network');
  });
});
