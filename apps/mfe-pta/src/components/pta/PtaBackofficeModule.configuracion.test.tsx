import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../contexts/AuthContext';
import { getConfiguracionPTAAdministracion, getPTACurrentRoleAccess, updateConfiguracionPTAGlobal } from '../../services/api/ptaApi';
import { PtaBackofficeModule } from './PtaBackofficeModule';
import { PTA_MANAGE_CONFIGURATION_PERMISSION as CONFIG } from './shared/ptaComponentPermissions';

vi.mock('../../hooks/usePTARealtimeSync', () => ({
  usePTARealtimeSync: () => ({ unreadEvents: [], unreadCount: 0 }),
}));
vi.mock('./PTASyncIndicator', () => ({ PTASyncIndicator: () => null }));
vi.mock('../esap/NotificationsContext', () => ({ useNotifications: () => ({ addNotification: vi.fn() }) }));
vi.mock('../../../../shell/src/services/api', () => ({
  getBaseURL: () => 'http://localhost',
  apiClient: { get: vi.fn().mockResolvedValue([{ codigo: '2026-1', estado: 'en_curso' }]) },
}));
vi.mock('../../services/api/supabase.service', () => ({ supabaseService: {} }));
vi.mock('../../services/api/ptaApi', () => ({
  getPTACurrentRoleAccess: vi.fn(),
  getPTAUserData: vi.fn().mockResolvedValue({ success: true, data: {} }),
  getConfiguracionPTAAdministracion: vi.fn(),
  updateConfiguracionPTAGlobal: vi.fn(),
  getPTADecisionListScope: vi.fn().mockResolvedValue({ success: true, data: { configured: false } }),
  getAllPTAs: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getCatalogoTerritoriales: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getPTAEstadisticas: vi.fn().mockResolvedValue({ success: true, data: {} }),
}));
vi.mock('./config-tabs/TabGenerales', () => ({
  TabGenerales: ({ handleChange }: any) => <button onClick={() => handleChange('semanas_periodo_academico', 19)}>Cambiar semanas</button>,
}));

const rol = 'APROBADOR_DOCENCIA_POSGRADO';
const base = ['pta.backoffice.ver_gestion', 'pta.backoffice.ver_detalle', 'pta.approve.academica.posgrado'];
function acceso(configuracion: boolean) {
  vi.mocked(getPTACurrentRoleAccess).mockResolvedValue({ success: true, data: {
    userId: 'docencia', roles: [rol], isSuperUser: false, permissions: configuracion ? [...base, CONFIG] : base,
  } });
}
function abrir() {
  render(<AuthProvider syncPtaRoles userPersonId="docencia" userRole={rol} permisos={[...base, CONFIG]}>
    <PtaBackofficeModule initialView="configuracion" />
  </AuthProvider>);
}
const pestaña = () => screen.queryByRole('button', { name: 'Configuración' });
async function verificarSoloGestion() {
  await waitFor(() => expect(pestaña()).toBeNull());
  expect(screen.queryByText('Configuración de Reglas')).toBeNull();
  expect(await screen.findAllByRole('button', { name: 'Gestión' })).toHaveLength(2);
}

beforeEach(() => {
  vi.clearAllMocks();
  acceso(true);
  vi.mocked(getConfiguracionPTAAdministracion).mockResolvedValue({ success: true, data: {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Configuración PTA con el rol Aprobador Docencia Posgrado', () => {
  it('ignora el permiso antiguo del shell y la vista inicial si el rol ya no lo tiene', async () => {
    acceso(false);
    abrir();
    await screen.findAllByRole('button', { name: 'Gestión' });
    expect(pestaña()).toBeNull();
    expect(getConfiguracionPTAAdministracion).not.toHaveBeenCalled();
    acceso(true);
    act(() => { window.dispatchEvent(new Event('esap:role-permissions-updated')); });
    fireEvent.click(await screen.findByRole('button', { name: 'Configuración' }));
    expect(await screen.findByText('Configuración de Reglas')).toBeTruthy();
  });

  it('retira la pestaña y el editor si otra sesión revoca el permiso sin cambiar el foco', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    abrir();
    await screen.findByText('Configuración de Reglas');
    acceso(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    vi.useRealTimers();
    await verificarSoloGestion();
  });

  it.each(['consulta', 'autoguardado'])('actualiza la pestaña ante un 403 de %s', async accion => {
    const denegado = Object.assign(new Error('Acceso denegado'), { status: 403 });
    if (accion === 'consulta') {
      vi.mocked(getConfiguracionPTAAdministracion).mockImplementationOnce(async () => {
        acceso(false);
        throw denegado;
      });
    } else {
      vi.mocked(updateConfiguracionPTAGlobal).mockRejectedValueOnce(denegado);
    }
    abrir();
    if (accion === 'autoguardado') {
      await screen.findByText('Cambiar semanas');
      acceso(false);
      vi.useFakeTimers();
      fireEvent.click(screen.getByText('Cambiar semanas'));
      await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
      vi.useRealTimers();
      expect(updateConfiguracionPTAGlobal).toHaveBeenCalledOnce();
    }
    await waitFor(() => expect(getPTACurrentRoleAccess).toHaveBeenCalledTimes(2));
    await verificarSoloGestion();
  });
});
