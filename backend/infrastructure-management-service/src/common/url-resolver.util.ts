import { AsyncLocalStorage } from 'async_hooks';
import { Request, Response, NextFunction } from 'express';

export const requestContextStorage = new AsyncLocalStorage<{ frontendBaseUrl?: string }>();

export function cleanBaseUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (
    !trimmed ||
    trimmed.toUpperCase() === 'NOT_DEFINED' ||
    trimmed.toLowerCase() === 'null' ||
    trimmed.toLowerCase() === 'undefined'
  ) {
    return null;
  }
  return trimmed.replace(/\/+$/, '');
}

export function extractFrontendUrlFromHeaders(headers: Record<string, any>): string | null {
  if (!headers) return null;

  const explicit = cleanBaseUrl(headers['x-frontend-base-url'] || headers['x-frontend-url']);
  if (explicit && /^https?:\/\//i.test(explicit)) return explicit;

  const origin = cleanBaseUrl(headers['origin']);
  if (origin && /^https?:\/\//i.test(origin)) return origin;

  const referer = cleanBaseUrl(headers['referer']);
  if (referer && /^https?:\/\//i.test(referer)) {
    try {
      const parsed = new URL(referer);
      return parsed.origin.replace(/\/+$/, '');
    } catch {
      // ignorar errores de parsing
    }
  }

  const xForwardedHost = cleanBaseUrl(headers['x-forwarded-host']);
  if (xForwardedHost) {
    const proto = cleanBaseUrl(headers['x-forwarded-proto']) || 'http';
    return `${proto}://${xForwardedHost}`.replace(/\/+$/, '');
  }

  return null;
}

export function frontendContextMiddleware(req: Request, _res: Response, next: NextFunction) {
  const detectedUrl = extractFrontendUrlFromHeaders(req.headers);
  requestContextStorage.run({ frontendBaseUrl: detectedUrl || undefined }, () => {
    next();
  });
}

/**
 * Resuelve la URL base pública del frontend de la plataforma ESAP.
 * Orden de prioridad:
 *  1. overrideUrl explícito
 *  2. URL del cliente en AsyncLocalStorage si no es localhost (máxima fidelidad en DEV/QA/PROD)
 *  3. PUBLIC_APP_URL / FRONTEND_URL / WEB_APP_URL / PUBLIC_FRONTEND_URL / FRONTEND_BASE_URL / SERVER_URL_ENV / SERVER_IP
 *  4. URL de headers aunque sea localhost (desarrollo local)
 *  5. Fallback por NODE_ENV
 */
export function resolveFrontendBaseUrl(overrideUrl?: string): string {
  const cleanedOverride = cleanBaseUrl(overrideUrl);
  if (cleanedOverride && /^https?:\/\//i.test(cleanedOverride)) {
    return cleanedOverride;
  }

  const contextUrl = cleanBaseUrl(requestContextStorage.getStore()?.frontendBaseUrl);
  const isContextLocal = contextUrl ? /localhost|127\.0\.0\.1|::1/i.test(contextUrl) : true;
  if (contextUrl && !isContextLocal) {
    return contextUrl;
  }

  const candidatosEnv = [
    process.env.PUBLIC_APP_URL,
    process.env.FRONTEND_URL,
    process.env.WEB_APP_URL,
    process.env.PUBLIC_FRONTEND_URL,
    process.env.FRONTEND_BASE_URL,
    process.env.SERVER_URL_ENV,
  ];
  for (const raw of candidatosEnv) {
    const cleaned = cleanBaseUrl(raw);
    if (cleaned && /^https?:\/\//i.test(cleaned)) {
      return cleaned;
    }
  }

  const envServerIp = cleanBaseUrl(process.env.SERVER_IP);
  if (envServerIp) {
    return /^https?:\/\//i.test(envServerIp) ? envServerIp : `http://${envServerIp}`;
  }

  if (contextUrl) {
    return contextUrl;
  }

  return process.env.NODE_ENV === 'production'
    ? 'https://comunidadesap.esap.edu.co'
    : 'http://localhost:3000';
}

/**
 * Construye el enlace directo al módulo de Gestión de Infraestructura y a una solicitud específica.
 * Compatible con el enrutamiento del Shell (?module=gestion-infraestructura&solicitudId=...&radicado=...).
 */
export function buildSolicitudInfraestructuraUrl(
  idSolicitud: string,
  consecutivo?: string | null,
  overrideBaseUrl?: string,
): string {
  const base = resolveFrontendBaseUrl(overrideBaseUrl);
  const params = new URLSearchParams();
  params.set('module', 'gestion-infraestructura');
  if (idSolicitud) params.set('solicitudId', idSolicitud);
  if (consecutivo && String(consecutivo).trim()) {
    params.set('radicado', String(consecutivo).trim());
  }
  return `${base}/?${params.toString()}`;
}
