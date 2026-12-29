import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAppOnlineStatus } from '../../../../shell/src/utils/connectivity';
import { offlineCache } from '../../../../shell/src/services/api/offlineCache';
import { getConfiguracionPTAAdministracion, getConfiguracionPTAGlobal, getPTACurrentRoleAccess, updateConfiguracionPTAGlobal } from './ptaApi';

vi.mock('../../../../shell/src/services/api', async () => import('../../../../shell/src/services/api/apiClient'));
vi.mock('../../../../shell/src/utils/connectivity', () => ({ getAppOnlineStatus: vi.fn() }));
vi.mock('../../../../shell/src/services/api/syncEngine', () => ({ syncEngine: {} }));
vi.mock('../../../../shell/src/services/api/offlineCache', () => ({
  offlineCache: { getCache: vi.fn(), setCache: vi.fn(), queueMutation: vi.fn() },
}));

describe('Configuración PTA con el cliente HTTP del shell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAppOnlineStatus).mockReturnValue(false);
    vi.mocked(offlineCache.getCache).mockResolvedValue({ horas_tc: 40 });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('sin conexión no reutiliza permisos ni configuración y no encola cambios', async () => {
    expect(await getPTACurrentRoleAccess()).toMatchObject({ success: false, transient: true });
    await expect(getConfiguracionPTAAdministracion()).rejects.toThrow(/conexión/);
    await expect(updateConfiguracionPTAGlobal({ horas_tc: 35 })).rejects.toThrow(/conexión/);
    expect(offlineCache.getCache).not.toHaveBeenCalled();
    expect(offlineCache.queueMutation).not.toHaveBeenCalled();
    expect(await getConfiguracionPTAGlobal()).toEqual({ success: true, data: { horas_tc: 40 } });
    expect(offlineCache.getCache).toHaveBeenCalledOnce();
  });

  it.each([403, 503])('distingue la denegación de permisos de una interrupción del servicio (%i)', async status => {
    vi.mocked(getAppOnlineStatus).mockReturnValue(true);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{}', { status })));
    expect(await getPTACurrentRoleAccess()).toEqual({ success: false, data: null, transient: status === 503 });
    expect(offlineCache.getCache).not.toHaveBeenCalled();
  });

  it('no almacena la respuesta administrativa y conserva el 403 al guardar', async () => {
    vi.mocked(getAppOnlineStatus).mockReturnValue(true);
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { config_bloqueada: true } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 })));
    expect((await getConfiguracionPTAAdministracion()).data.config_bloqueada).toBe(true);
    expect(offlineCache.setCache).not.toHaveBeenCalled();
    await expect(updateConfiguracionPTAGlobal({})).rejects.toMatchObject({ status: 403 });
  });
});
