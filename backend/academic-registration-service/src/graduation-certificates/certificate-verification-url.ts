export function normalizeCertificatePublicOrigin(value?: string | null): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

export function resolveExplicitCertificatePublicOrigin(frontendBaseUrl?: string): string | null {
  return normalizeCertificatePublicOrigin(frontendBaseUrl)
    ?? normalizeCertificatePublicOrigin(process.env.PUBLIC_FRONTEND_URL)
    ?? normalizeCertificatePublicOrigin(process.env.FRONTEND_PUBLIC_URL)
    ?? normalizeCertificatePublicOrigin(process.env.VITE_PUBLIC_FRONTEND_URL)
    ?? normalizeCertificatePublicOrigin(process.env.FRONTEND_URL);
}

export function resolveCertificatePublicOrigin(frontendBaseUrl?: string, snapshotBaseUrl?: string | null): string {
  return resolveExplicitCertificatePublicOrigin(frontendBaseUrl)
    ?? normalizeCertificatePublicOrigin(snapshotBaseUrl)
    ?? 'http://localhost:3000';
}

export function certificateVerificationUrl(origin: string, verificationCode: string): string {
  return `${origin}/verificar-certificado/${encodeURIComponent(verificationCode)}`;
}
