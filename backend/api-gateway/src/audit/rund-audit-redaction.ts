export function isRundAuditUrl(url: string): boolean {
  return /\/(?:banco-docentes|macro-docente|docentes-disponibles|autogestion\/docentes|fotos-perfil|portal\/foto-perfil|rund\/(?:interoperabilidad|docente|resumen)|uploads\/(?:rund-documentos|carpeta-digital\/[^?]+\/rund))(?:\/|\?|$)/i.test(url);
}

/** Los logs de infraestructura conservan la operación, sin tokens, consultas ni cédulas en la URL. */
export function redactRundAuditUrl(url: string): string {
  if (!isRundAuditUrl(url)) return url;
  return url.split('?')[0]
    .replace(/\/(drafts|submit|me|externo)\/[^/]+/gi, '/$1/[REDACTED]')
    .replace(/\/banco-docentes\/(\d[\d.]{4,})(?=\/|$)/gi, '/banco-docentes/[DOCUMENTO]')
    .replace(/(\/rund\/interoperabilidad\/(?:perfiles|historial)\/)[^/]+/gi, '$1[DOCUMENTO]')
    .replace(/(\/rund\/docente\/)[^/]+/gi, '$1[DOCENTE]')
    .replace(/(\/uploads\/(?:rund-documentos|carpeta-digital)\/).+$/i, '$1[ARCHIVO]')
    .replace(/(\/fotos-perfil\/docentes\/)[^/]+/gi, '$1[DOCENTE]');
}
