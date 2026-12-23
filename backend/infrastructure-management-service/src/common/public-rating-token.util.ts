import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolveFrontendBaseUrl } from './url-resolver.util.js';

export const PUBLIC_RATING_TOKEN_PURPOSE = 'UMI_PUBLIC_RATING' as const;
const DEFAULT_TTL_DIAS = 30;

export interface PublicRatingTokenPayload {
  sub: string;
  email: string;
  purpose: typeof PUBLIC_RATING_TOKEN_PURPOSE;
  iat: number;
  exp: number;
}

export type VerifyPublicRatingTokenResult =
  | { valid: true; payload: PublicRatingTokenPayload }
  | { valid: false; motivo: 'MALFORMADO' | 'FIRMA_INVALIDA' | 'EXPIRADO' };

function getPublicRatingSecret(): string {
  return (
    process.env.PUBLIC_RATING_TOKEN_SECRET ||
    process.env.JWT_SECRET ||
    'esap-umi-public-rating-secret-v1'
  );
}

function toBase64Url(input: Buffer | string): string {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function signSegment(encodedPayload: string): string {
  const mac = createHmac('sha256', getPublicRatingSecret())
    .update(encodedPayload)
    .digest();
  return toBase64Url(mac);
}

export function generarTokenCalificacionPublica(
  idSolicitud: string,
  solicitanteEmail: string,
  ttlDias: number = DEFAULT_TTL_DIAS,
): string {
  const ahoraSec = Math.floor(Date.now() / 1000);
  const ttlSec = Math.max(60, Math.round(ttlDias * 24 * 3600));
  const payload: PublicRatingTokenPayload = {
    sub: String(idSolicitud).trim(),
    email: String(solicitanteEmail || '').trim().toLowerCase(),
    purpose: PUBLIC_RATING_TOKEN_PURPOSE,
    iat: ahoraSec,
    exp: ahoraSec + ttlSec,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = signSegment(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verificarTokenCalificacionPublica(
  rawToken: string | undefined | null,
): VerifyPublicRatingTokenResult {
  const token = String(rawToken || '').trim();
  if (!token) return { valid: false, motivo: 'MALFORMADO' };

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, motivo: 'MALFORMADO' };
  }

  const [encodedPayload, receivedSig] = parts;
  const expectedSig = signSegment(encodedPayload);

  try {
    const bufA = Buffer.from(receivedSig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
      return { valid: false, motivo: 'FIRMA_INVALIDA' };
    }
  } catch {
    return { valid: false, motivo: 'FIRMA_INVALIDA' };
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload).toString('utf8'));
    if (
      !parsed ||
      parsed.purpose !== PUBLIC_RATING_TOKEN_PURPOSE ||
      typeof parsed.sub !== 'string' ||
      !parsed.sub.trim() ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return { valid: false, motivo: 'MALFORMADO' };
    }

    const ahoraSec = Math.floor(Date.now() / 1000);
    if (parsed.exp < ahoraSec) {
      return { valid: false, motivo: 'EXPIRADO' };
    }

    return {
      valid: true,
      payload: {
        sub: parsed.sub.trim(),
        email: parsed.email.trim().toLowerCase(),
        purpose: PUBLIC_RATING_TOKEN_PURPOSE,
        iat: Number(parsed.iat || 0),
        exp: parsed.exp,
      },
    };
  } catch {
    return { valid: false, motivo: 'MALFORMADO' };
  }
}

export function buildCalificacionPublicaUrl(
  idSolicitud: string,
  solicitanteEmail: string,
  overrideBaseUrl?: string,
): string {
  const base = resolveFrontendBaseUrl(overrideBaseUrl);
  const token = generarTokenCalificacionPublica(idSolicitud, solicitanteEmail);
  return `${base}/calificar-solicitud-mantenimiento?token=${encodeURIComponent(token)}`;
}
