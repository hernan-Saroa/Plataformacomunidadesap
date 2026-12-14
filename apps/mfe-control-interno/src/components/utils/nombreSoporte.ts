/** Nombre del soporte del auditado legible en los informes (corrige tildes mal codificadas). */
export function nombreSoporteLegible(nombre?: string): string | undefined {
  if (!nombre) return undefined;
  try {
    return decodeURIComponent(escape(nombre));
  } catch {
    return nombre;
  }
}
