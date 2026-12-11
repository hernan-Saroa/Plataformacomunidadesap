import {
  COMPONENT_PERMISSION,
  PTA_APPROVE_ALL,
  SUPER_ADMIN_ROLE_CODES,
  TERRITORIAL_NIVEL_PERMISSION_BY_COMPONENT,
} from './pta-permissions.constants';

/** Un rol activo de la cuenta con sus permisos PTA activos (lo resuelve el servidor, no el cliente). */
export interface RolConPermisos {
  codigo: string;
  nombre: string | null;
  permisos: string[];
}

/** Largo de `aprobador_rol` y `actor_rol` en la base. */
const LARGO_ROL = 100;

/**
 * Permisos que autorizan aprobar el componente: los mismos que exige `hasComponentPermission`.
 * En los componentes territoriales, el del nivel pedido (o cualquiera de los dos si no se indica).
 */
export function permisosQueAutorizan(componente: string, nivel?: string | null): string[] {
  const porNivel = TERRITORIAL_NIVEL_PERMISSION_BY_COMPONENT[componente];
  if (porNivel) {
    const niveles = nivel && (porNivel.approve as Record<string, string>)[nivel]
      ? [(porNivel.approve as Record<string, string>)[nivel]]
      : Object.values(porNivel.approve);
    // Compatibilidad de Complementarias Territorial con su permiso general (ver hasComponentPermission).
    const general = componente === 'complementarias_territorial' ? [COMPONENT_PERMISSION.complementarias_territorial] : [];
    return [...niveles, ...general].filter(Boolean);
  }
  const permiso = (COMPONENT_PERMISSION as Record<string, string>)[componente];
  return permiso ? [permiso] : [];
}

/**
 * EFDS-2485 — rol con el que la cuenta aprobó, resuelto en el servidor: el rol (o los roles)
 * que le otorgan el permiso de ESE componente y nivel. Una cuenta con varios roles queda con
 * el que la autorizó, no con el primero ni con el rótulo que envíe la pantalla.
 *
 * Orden: rol con el permiso específico → rol aprobador integral (pta.approve.all) → superusuario.
 * Devuelve null si no hay detalle de roles (quien llama decide el respaldo, nunca el cliente).
 */
export function rolAutorizado(
  roles: RolConPermisos[] | undefined | null,
  componente: string,
  nivel?: string | null,
): string | null {
  if (!roles?.length) return null;
  const requeridos = permisosQueAutorizan(componente, nivel);
  const esSuper = (r: RolConPermisos) => SUPER_ADMIN_ROLE_CODES.includes(r.codigo);
  const especificos = roles.filter((r) => !esSuper(r) && r.permisos.some((p) => requeridos.includes(p)));
  const integrales = roles.filter((r) => !esSuper(r) && r.permisos.includes(PTA_APPROVE_ALL));
  const superusuario = roles.filter(esSuper);
  const elegidos = especificos.length ? especificos : integrales.length ? integrales : superusuario;
  if (!elegidos.length) return null;
  const nombres = [...new Set(elegidos.map((r) => (r.nombre || '').trim() || r.codigo))]
    .sort((a, b) => a.localeCompare(b, 'es'));
  return nombres.join(', ').slice(0, LARGO_ROL);
}
