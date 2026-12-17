import { certificateIssueDateKey, formatCertificateIssueDate } from './certificate-issue-date';
import { ForbiddenException } from '@nestjs/common';
import { GraduationCertificatesController } from './graduation-certificates.controller';
import {
  certificateVerificationUrl,
  resolveCertificatePublicOrigin,
} from './certificate-verification-url';
import {
  buildGraduationCertificateTemplateSnapshot,
  DEFAULT_GRADUATION_CERTIFICATE_TEMPLATE_TEXTS,
  parseGraduationCertificateTemplateSnapshot,
  parseGraduationCertificateTemplateTexts,
  serializeGraduationCertificateTemplateTexts,
} from './certificate-template-texts';

describe('Cláusula de autenticidad de la verificación de títulos', () => {
  const defaults = DEFAULT_GRADUATION_CERTIFICATE_TEMPLATE_TEXTS;

  it('completa plantillas antiguas y conserva los demás textos configurados', () => {
    const legacy = JSON.stringify({ schemaVersion: 2, texts: { introParagraph: 'Texto institucional previo.' } });
    const texts = parseGraduationCertificateTemplateTexts(legacy);
    expect(texts).toMatchObject({
      introParagraph: 'Texto institucional previo.',
      authenticityClause: defaults.authenticityClause,
    });
    expect(parseGraduationCertificateTemplateSnapshot(legacy)?.texts).toEqual(texts);
  });

  it('conserva la negrilla, los saltos y las variables en la plantilla del certificado emitido', () => {
    const authenticityClause = '**Autenticidad**\n\nEmisión {FECHA_EXPEDICION}\nPortal {LINK_VERIFICACION}';
    const snapshot = buildGraduationCertificateTemplateSnapshot({
      certificateContentHtml: serializeGraduationCertificateTemplateTexts({ ...defaults, authenticityClause }),
    });
    expect(parseGraduationCertificateTemplateSnapshot(snapshot)?.texts.authenticityClause).toBe(authenticityClause);
  });

  it('usa la misma fecha de Bogotá en la emisión y al volver a generar el PDF', () => {
    const issued = new Date('2026-12-03T04:59:59Z');
    const storedDate = certificateIssueDateKey(issued);
    expect(storedDate).toBe('2026-12-02');
    expect(formatCertificateIssueDate(issued)).toEqual(formatCertificateIssueDate(storedDate));
    expect(formatCertificateIssueDate(storedDate).clause).toBe('dos (02) días del mes de diciembre de 2026');
  });

  it('reserva el cambio de textos para usuarios con el permiso de edición', async () => {
    const save = jest.fn().mockResolvedValue({ version: '1.0.1' });
    const controller = new GraduationCertificatesController({ actualizarTextosPlantillaCertificado: save } as never);
    const payload = { authenticityClause: defaults.authenticityClause };
    type Request = Parameters<typeof controller.actualizarTextosPlantilla>[1];
    await expect(controller.actualizarTextosPlantilla(payload, { user: { permissions: [] } } as Request))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(save).not.toHaveBeenCalled();

    const authorized = { user: { permissions: ['graduates-certificates.certificates.edit'] } } as Request;
    await expect(controller.actualizarTextosPlantilla(payload, authorized)).resolves.toEqual({ version: '1.0.1' });
    expect(save).toHaveBeenCalledWith(payload);
  });

  it('usa el portal de la solicitud y conserva un solo segmento para el código del certificado', () => {
    const origin = resolveCertificatePublicOrigin('https://comunidadesap.esap.edu.co/portal');
    expect(certificateVerificationUrl(origin, 'QR-GR-PRUEBA/2026'))
      .toBe('https://comunidadesap.esap.edu.co/verificar-certificado/QR-GR-PRUEBA%2F2026');
  });

  it('usa el portal configurado cuando la solicitud no tiene un origen HTTP válido', () => {
    const env = jest.replaceProperty(process, 'env', {
      ...process.env,
      PUBLIC_FRONTEND_URL: 'https://esap-qa.fabricasoftware.co/',
    });
    try {
      expect(resolveCertificatePublicOrigin('null')).toBe('https://esap-qa.fabricasoftware.co');
      expect(resolveCertificatePublicOrigin('file:///certificado.pdf')).toBe('https://esap-qa.fabricasoftware.co');
    } finally {
      env.restore();
    }
  });

  it('pasa al generador el dominio público reenviado por el proxy de descarga', async () => {
    const getCertificatePDF = jest.fn().mockResolvedValue(Buffer.from('PDF'));
    const controller = new GraduationCertificatesController({ getCertificatePDF } as never);
    type Request = Parameters<typeof controller.descargarPDF>[1];
    type Response = Parameters<typeof controller.descargarPDF>[2];
    const req = {
      headers: { 'x-forwarded-host': 'comunidadesap.esap.edu.co', 'x-forwarded-proto': 'https', host: 'api-gateway' },
    } as unknown as Request;
    const res = { setHeader: jest.fn(), send: jest.fn() } as unknown as Response;
    await controller.descargarPDF('certificado-01', req, res);
    expect(getCertificatePDF).toHaveBeenCalledWith('certificado-01', 'https://comunidadesap.esap.edu.co');
  });
});
