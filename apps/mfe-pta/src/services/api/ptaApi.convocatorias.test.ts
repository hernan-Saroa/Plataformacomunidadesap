import { beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../../../../shell/src/services/api';
import { bulkUploadBancoDocentes, getRundConvocatorias, getBancoDocenteStats } from './ptaApi';

vi.mock('../../../../shell/src/services/api', () => ({ apiClient: { get: vi.fn(), upload: vi.fn() } }));
const watch = { id: 'f3247319-d576-4f66-a8da-399bbc73a000', active: () => true, progress: vi.fn() };
beforeEach(() => vi.clearAllMocks());

it('envía la convocatoria en multipart y conserva los parámetros y el archivo de carga', async () => {
  vi.mocked(apiClient.upload).mockResolvedValue({ id: watch.id });
  vi.mocked(apiClient.get).mockResolvedValue({ id: watch.id, estado: 'COMPLETADA', resultado: { total: 1 } });
  const file = new File(['prueba'], 'docentes.xlsx');
  await bulkUploadBancoDocentes(file, true, true, '2026-2', '  Convocatoria Pública  ', watch);
  const [url, data, options] = vi.mocked(apiClient.upload).mock.calls[0];
  expect(String(url)).toBe(`/pta/api/v1/pta/banco-docentes/bulk/trabajos/${watch.id}?dry_run=true&omit_errors=true&periodo_carga=2026-2`);
  expect((data as FormData).get('file')).toBe(file);
  expect((data as FormData).get('convocatoria')).toBe('Convocatoria Pública');
  expect(options).toEqual({ timeoutMs: 90000 });
});

it('el campo vacío mantiene la carga sin convocatoria', async () => {
  vi.mocked(apiClient.upload).mockResolvedValue({ id: watch.id });
  vi.mocked(apiClient.get).mockResolvedValue({ id: watch.id, estado: 'COMPLETADA', resultado: { total: 1 } });
  await bulkUploadBancoDocentes(new File(['prueba'], 'docentes.xlsx'), false, false, '2026-2', ' ', watch);
  expect((vi.mocked(apiClient.upload).mock.calls[0][1] as FormData).has('convocatoria')).toBe(false);
});

it('recupera la confirmación tras un 504 sin reenviar el archivo', async () => {
  vi.mocked(apiClient.upload).mockRejectedValueOnce(new Error('Error 504: Gateway Time-out'));
  const resultado = { total: 1881, created: 1881, errors: 0 };
  vi.mocked(apiClient.get).mockResolvedValueOnce({ id: watch.id, estado: 'COMPLETADA', resultado });
  const res = await bulkUploadBancoDocentes(new File(['datos'], 'docentes.xlsx'), false, true, '2026-1', undefined, watch);
  expect(res).toEqual({ success: true, data: resultado });
  expect(apiClient.upload).toHaveBeenCalledTimes(1);
  expect(apiClient.get).toHaveBeenCalledWith(expect.stringContaining(watch.id), undefined,
    expect.objectContaining({ cache: 'no-store', retries: 0 }));
});

it('un corte persistente deja la operación pendiente sin inventar errores de datos', async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(apiClient.upload).mockResolvedValueOnce({ id: watch.id });
    vi.mocked(apiClient.get).mockResolvedValueOnce({ id: watch.id, estado: 'PROCESANDO', procesadas: 50, total: 1881 })
      .mockRejectedValue(new Error('Gateway Time-out'));
    const pending = bulkUploadBancoDocentes(new File(['datos'], 'docentes.xlsx'), false, true, '2026-1', undefined, watch);
    await vi.runAllTimersAsync();
    expect(await pending).toMatchObject({ success: false, tipo: 'PENDIENTE' });
    expect(watch.progress).toHaveBeenCalledWith(50, 1881, true);
    expect(apiClient.upload).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});

it('consulta nombres por período sin caché y transmite el filtro a estadísticas', async () => {
  vi.mocked(apiClient.get).mockResolvedValue([{ clave: 'publica', nombre: 'Pública' }]);
  expect(await getRundConvocatorias('2026-2')).toEqual([{ clave: 'publica', nombre: 'Pública' }]);
  expect(apiClient.get).toHaveBeenCalledWith('/pta/api/v1/pta/banco-docentes/convocatorias', { periodoCarga: '2026-2' }, expect.objectContaining({ cache: 'no-store' }));
  await getBancoDocenteStats({ periodoCarga: '2026-2', convocatoria: 'Pública' });
  const url = new URL(String(vi.mocked(apiClient.get).mock.calls.at(-1)![0]), 'http://fixture.invalid');
  expect(url.searchParams.get('convocatoria')).toBe('Pública');
  expect(url.searchParams.get('periodoCarga')).toBe('2026-2');
});
