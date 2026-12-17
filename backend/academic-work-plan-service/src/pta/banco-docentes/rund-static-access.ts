import { JwtService } from '@nestjs/jwt';
import { createHash } from 'crypto';
import { posix } from 'path';
import type { Request, Response, NextFunction } from 'express';
import { recordRundAccess, rundRequestActor } from './rund-access-audit';
import { RUND_SENSITIVE_FIELDS } from './banco-docentes-sensitive-data';
import { isRundReadOnly } from './rund-permission-policy';
import { resolveCurrentRundAccess } from './rund-current-access';
import { RUND_PERMISSIONS as P } from './rund-permissions';

export function normalizedUploadPath(rawPath: string): string {
  return posix.normalize(decodeURIComponent(rawPath.split('?')[0]).replace(/\\/g, '/'));
}

export function isProtectedRundUpload(path: string): boolean {
  return /^\/uploads\/rund-documentos(?:\/|$)/i.test(path)
    || /^\/uploads\/carpeta-digital\/.*\/rund(?:\/|$)/i.test(path);
}

/** Conserva URLs históricas y adjuntos ajenos al RUND; autentica/audita antes del servidor estático. */
export function rundStaticAccess(db: Parameters<typeof recordRundAccess>[0], jwt: JwtService) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (/\/(banco-docentes|macro-docente|rund\/(?:docente|resumen|interoperabilidad))(\/|$)/i.test(req.path)) {
      res.setHeader('Cache-Control', 'private, no-store');
    }
    let path: string;
    try { path = normalizedUploadPath(req.path); }
    catch { res.status(400).json({ message: 'Ruta de archivo inválida.' }); return; }
    if (!isProtectedRundUpload(path)) return next();
    res.setHeader('Cache-Control', 'private, no-store');
    const bearer = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
    const cookie = String(req.headers.cookie || '').split(';').map((part) => part.trim())
      .find((part) => part.startsWith('esap_access_token='))?.slice('esap_access_token='.length);
    let authenticated = false;
    try {
      const payload = jwt.verify(bearer || cookie || '');
      if (payload.sub) { (req as any).user = { userId: payload.sub, roles: [] }; authenticated = true; }
    } catch { /* La decisión denegada también queda auditada. */ }
    let readOnly = false;
    let canRead = false;
    if (authenticated) {
      try {
        const access = await resolveCurrentRundAccess(db, String((req as any).user.userId));
        (req as any).user.roles = access.roles;
        (req as any).rundPermissions = access.permissions;
        const isSuperAdmin = access.roles.includes('SUPER_ADMIN');
        readOnly = !isSuperAdmin && isRundReadOnly(access.permissions);
        canRead = isSuperAdmin || [P.VIEW, P.MANAGE, P.DOCUMENTS_MANAGE, P.SENSITIVE_VIEW]
          .some(permission => access.permissions.has(permission));
      } catch { /* Sin roles vigentes se deniega y se audita el intento. */ }
    }
    const actor = rundRequestActor(req);
    const allowed = canRead && actor.fullAccess && !readOnly;
    try {
      await recordRundAccess(db, { ...actor, fields: RUND_SENSITIVE_FIELDS,
        endpoint: 'CONSULTAR_ARCHIVO_RUND_HISTORICO',
        resourceId: createHash('sha256').update(path).digest('hex'),
        result: allowed ? 'COMPLETO' : 'DENEGADO',
      });
    } catch { res.status(503).json({ message: 'No fue posible registrar el acceso al archivo.' }); return; }
    if (!allowed) {
      res.status(authenticated ? 403 : 401).json({ message: 'El archivo original requiere un rol autorizado para datos sensibles.' });
      return;
    }
    next();
  };
}
