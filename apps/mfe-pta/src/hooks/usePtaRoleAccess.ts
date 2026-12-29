import { useCallback, useEffect, useRef, useState } from 'react';
import type { PTARoleAccess } from '../services/api/ptaApi';

/** Revalida los roles de la cuenta sin confiar en permisos antiguos del shell. */
export function usePtaRoleAccess(enabled: boolean, sessionKey: string, roleKey: string) {
  const [snapshot, setSnapshot] = useState<{
    key: string;
    access: PTARoleAccess | null;
    configurationUnavailable?: boolean;
  } | null>(null);
  const requestRef = useRef(0);
  const pending = useRef(false);
  const refresh = useCallback(async (source?: 'configuration-poll') => {
    const periodic = source === 'configuration-poll';
    // Un evento de sesión o de revocación tiene prioridad sobre el temporizador.
    if (!enabled || (periodic && pending.current)) return;
    const request = ++requestRef.current;
    pending.current = true;
    let access: PTARoleAccess | null = null;
    try {
      // El portal y los consumidores que no sincronizan PTA no necesitan cargar
      // el cliente HTTP ni inicializar sus dependencias de almacenamiento.
      const { getPTACurrentRoleAccess } = await import('../services/api/ptaApi');
      if (request !== requestRef.current) return;
      const result = await getPTACurrentRoleAccess();
      if (request !== requestRef.current) return;
      if (periodic && result.transient) {
        // Una caída temporal suspende Configuración sin desmontar los demás formularios.
        setSnapshot(previous => previous?.key === sessionKey && !previous.configurationUnavailable
          ? { ...previous, configurationUnavailable: true } : previous);
        return;
      }
      access = result.success ? result.data : null;
    } catch {
      // Un fallo al cargar o verificar los permisos no conserva privilegios.
      access = null;
    } finally {
      if (request === requestRef.current) pending.current = false;
    }
    if (request !== requestRef.current) return;
    // No reiniciar los efectos de las vistas si la consulta confirmó el mismo acceso.
    setSnapshot(previous => previous?.key === sessionKey && !previous.configurationUnavailable
      && JSON.stringify(previous.access) === JSON.stringify(access)
      ? previous : { key: sessionKey, access });
  }, [enabled, sessionKey]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const revalidate = () => { void refresh(); };
    const onVisible = () => { if (document.visibilityState === 'visible') revalidate(); };
    window.addEventListener('focus', revalidate);
    window.addEventListener('online', revalidate);
    window.addEventListener('esap:role-permissions-updated', revalidate);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ++requestRef.current;
      pending.current = false;
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('online', revalidate);
      window.removeEventListener('esap:role-permissions-updated', revalidate);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, refresh, roleKey]);

  return { access: enabled && snapshot?.key === sessionKey ? snapshot.access : null,
    configurationUnavailable: enabled && snapshot?.key === sessionKey && snapshot.configurationUnavailable,
    checked: !enabled || snapshot?.key === sessionKey, refresh };
}
