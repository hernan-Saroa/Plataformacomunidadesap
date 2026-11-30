/**
 * Lógica pura del selector de Responsable del Indicador (Plan de Acción)
 * y de la parametrización de roles habilitados en Configuración → Plan de Acción.
 * Vive fuera de los componentes para poder probarla de forma aislada.
 */

export interface ResponsableOpcion {
  /** Id del usuario tal como lo expone auth-service al navegador (su public_id, UUID). */
  id: string;
  nombreCompleto: string;
  email: string;
  documento: string;
  cargo: string;
  dependencia: string;
  /** Códigos o ids de rol (en mayúsculas). */
  roles: string[];
  /** Nombres legibles de los roles del usuario (sirven como respaldo cuando no hay cargo). */
  rolesNombres?: string[];
}

export interface RolGestionLegalOpcion {
  id: string;
  code?: string;
  name: string;
  is_active?: boolean;
  usuarios_count?: number;
}

/** Roles del proceso Gestión Legal reconocidos históricamente como respaldo. */
export const ROLES_PROCESO_LEGAL = [
  'JEFE_GESTION_LEGAL',
  'RESUELVE_GESTION_LEGAL',
  'SECRETARIADO_GESTION_LEGAL',
  'MONITOREO_GESTION_LEGAL',
];

/** Semilla inicial de roles habilitados como Responsable del Indicador (Configuración → Plan de Acción). */
export const ROLES_RESPONSABLES_INDICADOR_DEFECTO = [
  'JEFE_GESTION_LEGAL',
  'RESUELVE_GESTION_LEGAL',
];

const normalizar = (texto: string | null | undefined): string =>
  (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

const NOMBRES_ROL: Record<string, string> = {
  JEFE_GESTION_LEGAL: 'Jefe de Gestión Legal',
  RESUELVE_GESTION_LEGAL: 'Resuelve Gestión Legal',
  SECRETARIADO_GESTION_LEGAL: 'Secretariado Gestión Legal',
  MONITOREO_GESTION_LEGAL: 'Monitoreo Gestión Legal',
  CONSULTA_SEGUIMIENTO_GESTION_LEGAL: 'Consulta de Seguimiento Gestión Legal',
};

/** Clave canónica de un rol para guardar en configuración: su `code` si existe, o su `id`. */
export const claveDeRol = (rol: { id?: string; code?: string }): string =>
  String(rol.code?.trim() || rol.id?.trim() || '');

/** Filtra roles activos pertenecientes al módulo Gestión Legal como respaldo en cliente. */
export const filtrarRolesGestionLegal = (roles: RolGestionLegalOpcion[]): RolGestionLegalOpcion[] =>
  (Array.isArray(roles) ? roles : [])
    .filter((r) => {
      if (r.is_active === false) return false;
      const code = String(r.code ?? '').trim().toUpperCase();
      if (code === 'SUPER_ADMIN') return false;
      const name = normalizar(r.name);
      return code.includes('GESTION_LEGAL') || name.includes('gestion legal');
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

/** Extrae las claves (code e id en mayúsculas) de los roles asignados a un usuario crudo. */
const extraerClavesRolUsuario = (rolesRaw: any[]): string[] =>
  rolesRaw
    .flatMap((r: any) => [
      String(r?.code ?? '').trim().toUpperCase(),
      String(r?.id ?? r?.id_role ?? '').trim().toUpperCase(),
    ])
    .filter(Boolean);

/**
 * Convierte un registro de `/auth/api/v1/users` (o `/by-roles`) en opción del selector.
 * Devuelve null si el usuario está inactivo, no tiene id o no posee ninguno de los roles permitidos.
 */
export const mapearResponsable = (
  u: any,
  rolesPermitidos: string[] = ROLES_PROCESO_LEGAL,
): ResponsableOpcion | null => {
  const id = u?.user?.id_user ?? u?.id_user ?? null;
  if (!id) return null;
  const activo = u?.user?.is_active ?? u?.is_active ?? true;
  if (activo === false) return null;

  const permitidosSet = new Set(
    (rolesPermitidos ?? []).map((r) => String(r ?? '').trim().toUpperCase()).filter(Boolean),
  );
  if (permitidosSet.size === 0) return null;

  const rolesRaw: any[] = u?.user?.roles ?? u?.roles ?? u?.person?.roles ?? [];
  const clavesUsuario = extraerClavesRolUsuario(rolesRaw);
  if (!clavesUsuario.some((c) => permitidosSet.has(c))) return null;

  const rolesCodes: string[] = rolesRaw
    .map((r: any) => String(r?.code ?? r?.id ?? r?.id_role ?? '').trim().toUpperCase())
    .filter(Boolean);

  const rolesNombres: string[] = rolesRaw
    .filter((r: any) => {
      const code = String(r?.code ?? '').trim().toUpperCase();
      const rid = String(r?.id ?? r?.id_role ?? '').trim().toUpperCase();
      return (code && permitidosSet.has(code)) || (rid && permitidosSet.has(rid));
    })
    .map((r: any) => String(r?.name ?? '').trim())
    .filter(Boolean);

  const person = u?.person ?? u;
  const nombreCompleto = (person?.full_name ?? `${person?.first_name ?? ''} ${person?.last_name ?? ''}`).trim();
  if (!nombreCompleto) return null;

  return {
    id: String(id),
    nombreCompleto,
    email: person?.email ?? u?.email ?? '',
    documento: person?.identification_number ?? u?.identification_number ?? '',
    cargo: person?.cargo?.nomCargo ?? u?.cargo?.nomCargo ?? '',
    dependencia: person?.dependencia?.nomDependencia ?? u?.dependencia?.nomDependencia ?? '',
    roles: rolesCodes,
    rolesNombres,
  };
};

export const mapearResponsables = (
  usuarios: any[],
  rolesPermitidos: string[] = ROLES_PROCESO_LEGAL,
): ResponsableOpcion[] =>
  (Array.isArray(usuarios) ? usuarios : [])
    .map((u) => mapearResponsable(u, rolesPermitidos))
    .filter((r): r is ResponsableOpcion => r !== null)
    .sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));

/** Cargo; si no existe, el nombre del primer rol habilitado del usuario. */
export const cargoORol = (r: ResponsableOpcion): string =>
  r.cargo ||
  r.rolesNombres?.[0] ||
  NOMBRES_ROL[r.roles.find((x) => NOMBRES_ROL[x]) ?? ''] ||
  '';

/** Segunda línea de la opción: "cargo/rol · dependencia". */
export const detalleOpcion = (r: ResponsableOpcion): string =>
  [cargoORol(r), r.dependencia].filter(Boolean).join(' · ');

/** Búsqueda por nombre, número de documento o correo institucional (sin tildes ni mayúsculas). */
export const filtrarResponsables = (opciones: ResponsableOpcion[], busqueda: string): ResponsableOpcion[] => {
  const q = normalizar(busqueda);
  if (!q) return opciones;
  return opciones.filter(r =>
    normalizar(r.nombreCompleto).includes(q) ||
    normalizar(r.documento).includes(q) ||
    normalizar(r.email).includes(q),
  );
};

export type EstadoResponsable =
  /** Responsable vigente: su id está entre los usuarios activos habilitados. */
  | 'VIGENTE'
  /** Tiene id pero ya no está activo o su rol no está habilitado. */
  | 'INACTIVO'
  /** Solo tiene nombre en texto libre (dato histórico). */
  | 'SIN_REFERENCIA'
  | 'SIN_ASIGNAR';

export const SIN_ASIGNAR = 'Sin Asignar';

/**
 * Estado del responsable de un indicador frente a los usuarios activos habilitados.
 * `activos = null` significa que la lista aún no cargó: no se marca nada para no dar falsos positivos.
 */
export const estadoResponsable = (
  ind: { responsableId?: string | null; responsable?: string | null },
  activos: ResponsableOpcion[] | null,
): EstadoResponsable => {
  if (ind.responsableId) {
    if (activos === null) return 'VIGENTE';
    return activos.some(a => a.id === ind.responsableId) ? 'VIGENTE' : 'INACTIVO';
  }
  const nombre = (ind.responsable ?? '').trim();
  return !nombre || nombre === SIN_ASIGNAR ? 'SIN_ASIGNAR' : 'SIN_REFERENCIA';
};

export const requiereReasignacion = (
  ind: { responsableId?: string | null; responsable?: string | null },
  activos: ResponsableOpcion[] | null,
): boolean => {
  if (activos === null) return false;
  return estadoResponsable(ind, activos) !== 'VIGENTE';
};

/**
 * Responsable precargado al editar: por id; si el indicador solo trae nombre libre,
 * se sugiere el usuario cuyo nombre coincide exactamente (el usuario debe guardar para fijar la referencia).
 */
export const resolverResponsableActual = (
  ind: { responsableId?: string | null; responsable?: string | null },
  activos: ResponsableOpcion[],
): ResponsableOpcion | null => {
  if (ind.responsableId) return activos.find(a => a.id === ind.responsableId) ?? null;
  const nombre = normalizar(ind.responsable);
  if (!nombre || nombre === normalizar(SIN_ASIGNAR)) return null;
  const coincidencias = activos.filter(a => normalizar(a.nombreCompleto) === nombre);
  return coincidencias.length === 1 ? coincidencias[0] : null;
};

export const MENSAJE_SIN_RESPONSABLES = 'No hay usuarios activos con los roles habilitados que coincidan con la búsqueda';
export const MENSAJE_SIN_ROLES_CONFIGURADOS = 'No hay roles habilitados como responsable. Configúralos en Configuración → Plan de Acción.';
export const MENSAJE_RESPONSABLE_OBLIGATORIO = 'Debe seleccionar un responsable de la lista';
