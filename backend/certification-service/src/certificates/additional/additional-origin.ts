import { BadRequestException } from '@nestjs/common';

// El origen de la petición viene del navegador a través del gateway.
// Solo se emiten enlaces a portales autorizados para este despliegue.
export function verificationUrl(origin: string | undefined, token: string) {
  const configured = (
    process.env.ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS ||
    process.env.PUBLIC_APP_URL ||
    process.env.FRONTEND_URL ||
    ''
  )
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  try {
    const url = new URL(origin || configured[0]);
    const local =
      process.env.NODE_ENV === 'development' &&
      process.env.APP_ENV === 'local' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      (local || configured.includes(url.origin)) &&
      url.origin === (origin || configured[0])
    )
      return url.origin + '/verificar-certificado-adicional#' + token;
  } catch {}
  throw new BadRequestException(
    'El portal actual no está habilitado para generar el QR. Revisa ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS.',
  );
}
