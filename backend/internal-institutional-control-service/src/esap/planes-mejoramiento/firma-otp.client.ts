import { BadGatewayException, BadRequestException, Injectable } from '@nestjs/common';

export interface CredencialesFirma {
  authorization?: string;
  cookie?: string;
}

export interface FirmaVerificada {
  id: string;
  email: string;
  fechaFirma: string;
  metodo: 'OTP_EMAIL';
  context: string;
}

/**
 * Firma electrónica por código OTP del servicio de autenticación.
 * El código se verifica desde el servidor, no se confía en lo que diga el navegador.
 */
@Injectable()
export class FirmaOtpClient {
  /** Sin AUTH_SERVICE_URL se llega por el gateway, que ya está configurado en todos los ambientes. */
  private baseUrl(): string {
    const directo = process.env.AUTH_SERVICE_URL;
    if (directo) return directo.replace(/\/$/, '');
    const gateway = process.env.API_GATEWAY_URL;
    if (gateway) return `${gateway.replace(/\/$/, '')}/auth/api/v1`;
    return 'http://localhost:3001';
  }

  private async post(ruta: string, body: object, credenciales: CredencialesFirma): Promise<any> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (credenciales.authorization) headers.authorization = credenciales.authorization;
    if (credenciales.cookie) headers.cookie = credenciales.cookie;

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl()}/signature-otp/${ruta}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new BadGatewayException('No fue posible contactar el servicio de firma');
    }

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status >= 500) {
        throw new BadGatewayException('El servicio de firma no está disponible. Intente de nuevo en unos minutos.');
      }
      const mensaje = Array.isArray(data?.message) ? data.message.join(', ') : data?.message;
      throw new BadRequestException(mensaje || 'No fue posible validar la firma');
    }
    return data?.success === true && data.data ? data.data : data;
  }

  async solicitar(
    context: string,
    actionDetail: string,
    credenciales: CredencialesFirma,
  ): Promise<{ email: string; expiresInSeconds: number }> {
    const { email, expiresInSeconds } = await this.post('request', { context, actionDetail }, credenciales);
    return { email, expiresInSeconds };
  }

  async verificar(context: string, code: string, credenciales: CredencialesFirma): Promise<FirmaVerificada> {
    const firma = await this.post('verify', { context, code }, credenciales);
    if (
      firma?.context !== context ||
      firma.metodo !== 'OTP_EMAIL' ||
      !firma.id ||
      !firma.email ||
      !Number.isFinite(Date.parse(firma.fechaFirma))
    ) {
      throw new BadGatewayException('La evidencia de firma no corresponde a este plan');
    }
    return firma;
  }
}
