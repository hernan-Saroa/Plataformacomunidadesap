import { Injectable, Logger } from '@nestjs/common';
import { LaborCertificatePermissionsService } from '../../auth/labor-certificate-permissions.service';
import { CertificatesService } from '../certificates.service';
import { MANAGE_ADDITIONAL, type AdditionalRequest } from './additional-document';

const colombiaTime = new Intl.DateTimeFormat('es-CO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Bogota',
  hourCycle: 'h23',
});

function requestInfo(row: AdditionalRequest) {
  return [
    `Radicado ${row.request_number}`,
    `Solicitud «${row.subject}»`,
    `Fecha de radicación · ${colombiaTime.format(row.created_at)} (hora de Colombia)`,
  ].join('\n');
}

@Injectable()
export class AdditionalMailService {
  private readonly logger = new Logger(AdditionalMailService.name);

  constructor(
    private readonly certificates: CertificatesService,
    private readonly permissions: LaborCertificatePermissionsService,
  ) {}

  private async send(
    to: string,
    event: string,
    subject: string,
    text: string,
    attachment?: { pdf: Buffer; number: string },
  ) {
    try {
      const endpoint = attachment ? 'send-with-attachment' : 'send';
      const safeText = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      const response = await fetch(
        `${this.certificates.resolveNotificationsBaseUrl()}/api/v1/emails/${endpoint}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            to: this.certificates.resolveOutboundEmailRecipient(to, 'additional'),
            subject,
            text,
            html: `<div lang="es" style="font:16px/1.55 Arial,sans-serif;color:#172947;max-width:600px;margin:auto;border:1px solid #dde5f0;border-radius:12px;overflow:hidden">
              <div style="background:#003da5;color:white;padding:18px 24px;font-weight:bold">ESAP · Certificados adicionales</div>
              <p style="margin:0;padding:24px;overflow-wrap:anywhere">${safeText}</p>
              <div style="background:#f1f5fb;color:#425572;padding:14px 24px;font-size:13px">Escuela Superior de Administración Pública</div>
            </div>`,
            modulo: 'certificados-laborales',
            evento: 'certificados_adicional_' + event,
            ...(attachment && {
              attachmentName: attachment.number + '.pdf',
              attachmentContentType: 'application/pdf',
              attachmentBase64: attachment.pdf.toString('base64'),
            }),
          }),
        },
      );
      if (response.status === 202) return 'OMITTED';
      if (response.ok) {
        // El servicio de notificaciones confirma expresamente el envío al proveedor.
        const result = await response.json();
        if (result?.omitida === true) return 'OMITTED';
        if (result?.sent === true) return 'SENT';
      }
    } catch {
      this.logger.warn(`No fue posible enviar el aviso ${event}.`);
    }
    return 'FAILED';
  }

  async received(row: AdditionalRequest) {
    const number = row.request_number;
    const receipt = this.send(
      row.applicant.email,
      'radicada',
      `Solicitud creada · ${number}`,
      `Hola, ${row.applicant.name}.\n\nLa ESAP recibió tu solicitud de certificado y la registró para revisión.\n\n${requestInfo(row)}\n\nConserva el radicado para futuras consultas. Te informaremos por este correo cuando cambie el estado de tu solicitud.`,
    );
    const reviewers = await this.permissions
      .findActiveRecipientsWithPermission(MANAGE_ADDITIONAL)
      .catch(() => {
        this.logger.warn('No se pudieron consultar los gestores de certificados adicionales.');
        return [];
      });
    const results = await Promise.all(
      reviewers.map(({ email }) =>
        this.send(
          email,
          'gestores',
          `Nueva solicitud por revisar · ${number}`,
          `Hay una nueva solicitud con radicado ${number}. Ingresa a Certificados Laborales y abre «Certificados adicionales» para revisarla.`,
        ),
      ),
    );
    return {
      receipt: await receipt,
      reviewers: results.length,
      notified: results.filter((r) => r === 'SENT').length,
    };
  }

  async inReview(row: AdditionalRequest) {
    return this.send(
      row.applicant.email,
      'en_revision',
      `Solicitud en revisión · ${row.request_number}`,
      `Hola, ${row.applicant.name}.\n\nEl equipo de Talento Humano de la ESAP está revisando tu solicitud de certificado.\n\n${requestInfo(row)}\nInicio de la revisión · ${colombiaTime.format(row.updated_at)} (hora de Colombia)\n\nTe enviaremos la respuesta a este correo cuando termine la revisión.`,
    );
  }

  async decision(row: AdditionalRequest, pdf: Buffer | null) {
    const number = row.request_number;
    const approved = row.status === 'APPROVED';
    if (approved ? !pdf?.length : row.status !== 'REJECTED' || !row.reason?.trim()) {
      this.logger.warn('No se pudo preparar el correo de decisión del certificado adicional.');
      return 'FAILED' as const;
    }
    const message = approved
      ? 'Tu solicitud fue aprobada. Adjuntamos tu certificado en formato PDF.'
      : `Tu solicitud fue rechazada.\n\nMotivo del rechazo\n${row.reason}`;
    return this.send(
      row.applicant.email,
      approved ? 'aprobada' : 'rechazada',
      `Solicitud ${approved ? 'aprobada' : 'rechazada'} · ${number}`,
      `Hola, ${row.applicant.name}.\n\n${message}\n\n${requestInfo(row)}`,
      approved && pdf ? { pdf, number } : undefined,
    );
  }
}
