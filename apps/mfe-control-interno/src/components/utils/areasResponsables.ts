import { esAuditoriaTerritorial, nombreDireccionTerritorial } from '../services/unidadAuditada';

/**
 * Opciones de «Área responsable» de un hallazgo (EFDS-2507).
 *
 * - Auditoría a una territorial: solo la Dirección Territorial auditada.
 * - Auditoría a procesos de la ESAP: las dependencias activas del catálogo
 *   transversal (Estructura Organizacional › Dependencias). Si el catálogo no
 *   responde o está vacío, se usa `respaldo` para no dejar la lista sin opciones.
 * - Al editar un hallazgo con un área que ya no está en la lista, se conserva
 *   para no perder el dato guardado.
 */
export function opcionesAreaResponsable(params: {
  territorial?: string;
  dependencias: string[];
  respaldo: string[];
  actual?: string;
}): string[] {
  const { territorial, dependencias, respaldo, actual } = params;

  const base = esAuditoriaTerritorial(territorial)
    ? [nombreDireccionTerritorial(territorial)]
    : dependencias.length > 0
      ? [...dependencias].sort((a, b) => a.localeCompare(b, 'es'))
      : respaldo;

  const unicas = Array.from(new Set(base.map((n) => n.trim()).filter(Boolean)));
  const guardada = (actual || '').trim();
  return guardada && !unicas.includes(guardada) ? [guardada, ...unicas] : unicas;
}

/** Nombres de las dependencias activas que devuelve `GET /estructura-organizacional/dependencias`. */
export function nombresDependencias(respuesta: unknown): string[] {
  const r = respuesta as any;
  const lista = Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : Array.isArray(r?.data?.data) ? r.data.data : [];
  return lista
    .filter((d: any) => d && d.activo !== false)
    .map((d: any) => String(d.nomDependencia ?? d.nombre ?? '').trim())
    .filter(Boolean);
}
