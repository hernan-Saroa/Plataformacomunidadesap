import { PDFDocument, PDFPage } from 'pdf-lib';
import { addAdditionalFooter } from './additional-footer';
import { verificationUrl } from './additional-origin';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AdditionalRequestsService } from './additional-requests.service';
import { AdditionalMailService } from './additional-mail.service';
import { AdditionalPermissionGuard } from './additional-requests.controller';
import {
  MANAGE_ADDITIONAL,
  readDraft,
  renderDocument,
  templates,
  type AdditionalRequest,
  type Draft,
} from './additional-document';
import { LaborCertificatePdfService } from '../labor-certificate-pdf.service';
import { CertificatesService } from '../certificates.service';

const applicant = {
  document: '1234567',
  documentType: 'CC',
  name: 'Persona de prueba',
  position: 'Docente',
  department: 'Unidad académica',
  email: 'persona@example.test',
  templateType: 'docente' as const,
};
const row: AdditionalRequest = {
  id: 'id',
  request_number: 'AD-123',
  status: 'PENDING',
  kind: 'CERTIFICATE',
  subject: 'Constancia de participación',
  description: 'Necesito acreditar mi participación en el proyecto.',
  version: 1,
  applicant,
  draft: null,
  reason: null,
  delivery: null,
  created_at: new Date('2026-12-25T04:45:00Z'),
  updated_at: new Date(),
};
const actor = { id: '1', name: 'Gestor' };
const draft = readDraft({ ...templates[0], detail: 'Participó en el proyecto.' });
const input = { version: 1, draft, reason: 'Falta indicar el período.' };

async function blankPdf(pages = 1) {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index++) pdf.addPage([612, 792]);
  return Buffer.from(await pdf.save());
}

describe('Solicitudes adicionales', () => {
  afterEach(() => jest.restoreAllMocks());

  it('solo admite los orígenes habilitados para el portal de este ambiente', () => {
    const old = process.env.ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS;
    try {
      process.env.ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS =
        'https://portal.example.test,https://qa.example.test';
      expect(verificationUrl('https://qa.example.test', 'id')).toBe(
        'https://qa.example.test/verificar-certificado-adicional#id',
      );
      expect(() => verificationUrl('https://ajeno.example.test', 'id')).toThrow(BadRequestException);
      expect(() => verificationUrl('https://qa.example.test/ruta', 'id')).toThrow(BadRequestException);
    } finally {
      if (old === undefined) delete process.env.ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS;
      else process.env.ADDITIONAL_CERTIFICATES_PUBLIC_ORIGINS = old;
    }
  });

  it('superpone el QR en la página elegida y respeta las coordenadas al mantener el pie de texto', async () => {
    const buffer = await blankPdf(3);
    const draw = jest.spyOn(PDFPage.prototype, 'drawImage');
    const text = jest.spyOn(PDFPage.prototype, 'drawText');
    const qr = { page: 2, x: 100, y: 0, size: 80 };
    const result = await PDFDocument.load(
      await addAdditionalFooter(
        buffer,
        null,
        'Dirección de Talento Humano',
        qr,
        'https://example.test/validar',
      ),
    );
    expect(result.getPages().map((p) => p.node.normalizedEntries().XObject.keys().length)).toEqual([0, 1, 0]);
    expect(draw.mock.calls[0][1]).toEqual({ x: 532, y: 712, width: 80, height: 80 });
    expect(text.mock.calls[0][0]).toBe('Dirección de Talento Humano');
    expect(
      text.mock.calls
        .slice(1)
        .map(([line]) => line)
        .join(' '),
    ).toBe('Escanee el código QR para verificar el certificado');
    expect(text.mock.contexts.slice(1).every((target) => target === draw.mock.contexts[0])).toBe(true);
    await expect(addAdditionalFooter(buffer, null, '', { ...qr, page: 4 })).rejects.toThrow(
      BadRequestException,
    );
    expect(() => readDraft({ ...draft, qr: { ...qr, x: -1 } })).toThrow(BadRequestException);
    expect(() => readDraft({ ...draft, contact: 'x'.repeat(53) })).toThrow(BadRequestException);
  });

  it.each([64, 90, 120])(
    'mantiene el QR de %i pt y su leyenda dentro de la esquina inferior',
    async (size) => {
      // Las medidas impresas se prueban con un PNG pequeño. El caso anterior genera el QR real.
      const { PNG } = require('pngjs');
      const sample = new PNG({ width: 10, height: 10 });
      sample.data.fill(255);
      jest.spyOn(require('qrcode'), 'toBuffer').mockResolvedValue(PNG.sync.write(sample));
      const buffer = await blankPdf();
      const draw = jest.spyOn(PDFPage.prototype, 'drawImage');
      const text = jest.spyOn(PDFPage.prototype, 'drawText');
      const qr = { page: 0, x: 100, y: 100, size };
      for (const url of [undefined, 'https://example.test/validar']) {
        draw.mockClear();
        text.mockClear();
        await addAdditionalFooter(buffer, null, '', qr, url);
        expect(draw.mock.calls[0][1]).toEqual({ x: 612 - size, y: 36, width: size, height: size });
        expect(text.mock.calls.map(([line]) => line)).toEqual([
          'Escanee el código QR',
          'para verificar el',
          'certificado',
        ]);
        for (const [line, options] of text.mock.calls) {
          const { font, size: fontSize, x, y } = options!;
          const width = font!.widthOfTextAtSize(line, fontSize!);
          expect(x! + width / 2).toBeCloseTo(612 - size / 2);
          expect(width).toBeLessThan(size);
          expect(y).toBeGreaterThan(0);
          expect(y! + fontSize!).toBeLessThan(36);
        }
      }
    },
  );

  it('omite la leyenda cuando la solicitud no incluye QR', async () => {
    const text = jest.spyOn(PDFPage.prototype, 'drawText');
    await addAdditionalFooter(await blankPdf(), null, 'Sede de prueba');
    expect(text.mock.calls.map(([line]) => line)).toEqual(['Sede de prueba']);
  });

  it.each([
    [1, 12, 2, 'center', 100],
    [3, 2, 12, 'right', 80],
    [5, 16, 1, 'left', 50],
  ] as const)(
    'ancla la imagen al fondo de la última de %i hojas conservando proporción',
    async (pages, w, h, align, width) => {
      const { PNG } = require('pngjs');
      const image = new PNG({ width: w, height: h });
      image.data.fill(255);
      const src = 'data:image/png;base64,' + PNG.sync.write(image).toString('base64');
      const draw = jest.spyOn(PDFPage.prototype, 'drawImage');
      const original = await blankPdf(pages);
      const result = await PDFDocument.load(await addAdditionalFooter(original, { src, width, align }));
      expect(result.getPageCount()).toBe(pages);
      expect(draw).toHaveBeenCalledTimes(1);
      const options = draw.mock.calls[0][1]!;
      expect(options.y).toBe(45);
      expect(options.height).toBeLessThanOrEqual(82.5);
      expect(options.width).toBeLessThanOrEqual((504 * 0.4 * width) / 100);
      expect(options.width! / options.height!).toBeCloseTo(w / h);
      expect(options.x).toBeCloseTo(558 - options.width!);
      expect(result.getPages().map((page) => page.node.normalizedEntries().XObject.keys().length)).toEqual([
        ...Array(pages - 1).fill(0),
        1,
      ]);
      expect(await addAdditionalFooter(original, null, '')).toBe(original);
    },
  );

  it('aplica el título institucional con variables y permite ocultar las dos imágenes solo en esta solicitud', async () => {
    const pdf = new LaborCertificatePdfService({
      readAdditionalLetterhead: async () => ({
        cargoTitle: 'TÍTULO BASE',
        logoUrl: 'logo.png',
        signerName: 'Gestora',
      }),
    } as any);
    const render = jest.spyOn(pdf as any, 'renderPdf').mockResolvedValue(await blankPdf());
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    const custom = readDraft({
      ...draft,
      heading: 'Área <ESAP>\n[DEPENDENCIA]',
      header: null,
      footer: null,
      contact: '',
    });
    await pdf.generateAdditionalPdf(renderDocument(row, custom, true));
    expect(render.mock.calls[0][0]).toContain('Área &lt;ESAP&gt;<br/>Unidad académica');
    expect(render.mock.calls[0][0]).not.toMatch(/TÍTULO BASE|logo.png|Sede principal/);
    expect(drawText).not.toHaveBeenCalled();
    await pdf.generateAdditionalPdf(renderDocument(row, draft, false));
    expect(render.mock.calls[1][0]).toContain('TÍTULO BASE');
    expect(drawText).toHaveBeenCalledWith('Sede principal', expect.objectContaining({ x: 54, y: 89 }));
    expect(() => renderDocument(row, { ...custom, heading: '[DESCONOCIDA]' }, false)).toThrow(
      BadRequestException,
    );
    expect(() => readDraft({ ...draft, heading: 'a'.repeat(301) })).toThrow(BadRequestException);
  });

  it.each([
    'https://example.test/logo.png',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'data:image/png;base64,QQ==',
    'data:image/png;base64,' + 'A'.repeat(440000),
  ])('impide guardar contenido externo, inválido o excesivo en el membrete', (src) => {
    expect(() => readDraft({ ...draft, footer: { src, align: 'center', width: 100 } })).toThrow(
      BadRequestException,
    );
    expect(() => readDraft({ ...draft, signature: { src, align: 'center', width: 100 } })).toThrow(
      BadRequestException,
    );
  });

  it('exige el permiso propio para cualquier acción de gestión', async () => {
    const assertRequestPermission = jest.fn().mockRejectedValue(new ForbiddenException());
    const guard = new AdditionalPermissionGuard({ assertRequestPermission } as any);
    const request = { user: { roles: ['CORRECCIONES'] } };
    await expect(
      guard.canActivate({ switchToHttp: () => ({ getRequest: () => request }) } as any),
    ).rejects.toThrow(ForbiddenException);
    expect(assertRequestPermission).toHaveBeenCalledWith(request, MANAGE_ADDITIONAL, expect.any(String));
  });

  it('cuenta las solicitudes abiertas sin paginar ni cargar datos del solicitante', async () => {
    const counts = { pending: 12, in_review: 1 };
    const query = jest.fn().mockResolvedValue([counts]);
    const service = new AdditionalRequestsService({ query } as any, {} as any, {} as any, {} as any);
    await expect(service.openCounts()).resolves.toEqual(counts);
    expect(query).toHaveBeenCalledTimes(1);
    const sql = query.mock.calls[0][0];
    expect(sql).toContain('certification.additional_certificate_requests');
    expect(sql).toContain("WHERE status IN ('PENDING', 'IN_REVIEW')");
    expect(sql).not.toMatch(/LIMIT|OFFSET|applicant|APPROVED|REJECTED/i);
  });

  it.each([1, 2, 500])(
    'limita la página %i a 10 solicitudes con orden estable y el total filtrado',
    async (page) => {
      const query = jest.fn().mockResolvedValue([{ items: [row], total: 10000 }]);
      const service = new AdditionalRequestsService({ query } as any, {} as any, {} as any, {} as any);
      await expect(service.list('IN_REVIEW', '  demo  ', page)).resolves.toEqual({
        items: [row],
        total: 10000,
        pageSize: 10,
      });
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('ORDER BY created_at DESC, id LIMIT $5 OFFSET $6'),
        ['IN_REVIEW', 'demo', null, null, 10, (page - 1) * 10],
      );
    },
  );

  it.each([
    { from: '2026-02-29' },
    { to: '2026-12-32' },
    { from: '2026-12-25', to: '2026-12-24' },
    { order: 'invalido' },
  ])('rechaza fechas o un orden inválidos %j', async (filters) => {
    const query = jest.fn();
    const service = new AdditionalRequestsService({ query } as any, {} as any, {} as any, {} as any);
    await expect(service.list('', '', 1, filters)).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('filtra desde y hasta el día seleccionado en Colombia y ordena antes de paginar', async () => {
    const query = jest.fn().mockResolvedValue([{ items: [], total: 0 }]);
    const service = new AdditionalRequestsService({ query } as any, {} as any, {} as any, {} as any);
    await service.list('PENDING', '', 2, { from: '2026-12-24', to: '2026-12-24', order: 'asc' });
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual(['PENDING', '', '2026-12-24', '2026-12-24', 10, 10]);
    expect(sql).toContain("created_at >= ($3::date::timestamp AT TIME ZONE 'America/Bogota')");
    expect(sql).toContain("created_at < (($4::date + 1)::timestamp AT TIME ZONE 'America/Bogota')");
    expect(sql).toContain('ORDER BY created_at ASC, id LIMIT');
  });

  it.each([0, -1, 1.5, NaN, 1000001])('rechaza la página inválida %s antes de consultar', async (page) => {
    const query = jest.fn();
    const service = new AdditionalRequestsService({ query } as any, {} as any, {} as any, {} as any);
    await expect(service.list('', '', page)).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('consulta los datos laborales sin guardar ni reemplazar el código habitual', async () => {
    const certificates = new (CertificatesService as any)();
    certificates.laborOracleIntegrationService = { isEnabled: () => false };
    const existing = {
      id_number: applicant.document,
      status: 'A',
      full_name: applicant.name,
      email: applicant.email,
      position_category: 'Docente',
      career_category: 'Profesor titular',
      validation_code: '123456',
    };
    certificates.findLocalRequestsByDocument = jest.fn().mockResolvedValue([Object.freeze(existing)]);
    expect(await certificates.findAdditionalApplicant(applicant.document, 'CC')).toMatchObject({
      name: applicant.name,
      email: applicant.email,
      position: 'Profesor titular',
      templateType: 'docente',
    });
    certificates.findLocalRequestsByDocument.mockResolvedValue([{ ...existing, status: 'I' }]);
    await expect(certificates.findAdditionalApplicant(applicant.document, 'CC')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('usa la vinculación de Oracle en memoria sin actualizar ni reactivar un registro laboral local', async () => {
    const certificates = new (CertificatesService as any)();
    const local = Object.freeze({
      id: 'local',
      id_number: applicant.document,
      status: 'A',
      validation_code: '234567',
      hiring_date: '2020-01-01',
      email: 'anterior@example.test',
      position_category: 'Administrativo',
    });
    const oracle = {
      id_number: applicant.document,
      status: 'A',
      full_name: applicant.name,
      position_category: 'Docente',
      hiring_date: '2021-01-01',
      email: applicant.email,
      position_name: 'Profesor titular',
    };
    const find = jest.fn().mockResolvedValue([oracle]);
    certificates.findLocalRequestsByDocument = jest.fn().mockResolvedValue([local]);
    certificates.laborOracleIntegrationService = {
      isEnabled: () => true,
      findSuggestedRequestsByDocument: find,
    };
    const repo = { create: jest.fn((data) => ({ ...data })), save: jest.fn(), update: jest.fn() };
    certificates.requestRepo = repo;

    const person = await certificates.findAdditionalApplicant(applicant.document, 'CC');
    expect(person).toMatchObject({
      email: applicant.email,
      templateType: 'docente',
      position: 'Profesor titular',
    });
    expect(person).not.toHaveProperty('validation_code');
    expect(person).not.toHaveProperty('monthly_salary');
    find.mockResolvedValueOnce([{ ...oracle, status: 'I' }]).mockResolvedValueOnce([]);
    await expect(certificates.findAdditionalApplicant(applicant.document, 'CC')).rejects.toThrow(
      BadRequestException,
    );
    await expect(certificates.findAdditionalApplicant(applicant.document, 'CC')).rejects.toThrow(
      BadRequestException,
    );
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('no revela el código ni acepta un correo indicado por el solicitante', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ challenge: 'ok' }]);
    const cert = {
      findAdditionalApplicant: jest.fn().mockResolvedValue(applicant),
      enviarCodigoPorEmail: jest.fn(),
    };
    const service = new AdditionalRequestsService({ query } as any, cert as any, {} as any, {} as any);
    const result = await service.issueCode({ ...applicant, email: 'otro@example.test' } as any);
    expect(Object.keys(result)).toEqual(['challenge']);
    expect(cert.enviarCodigoPorEmail).toHaveBeenCalledWith(
      applicant.email,
      expect.stringMatching(/^\d{6}$/),
      expect.any(String),
      'additional',
    );
    expect(query.mock.calls[1][1][2]).not.toBe(cert.enviarCodigoPorEmail.mock.calls[0][1]);
  });

  it.each([
    ['local', 'development', 'localhost', 'true', true, '123456', true],
    ['local', 'development', '127.0.0.1', 'true', false, '123456', false],
    ['local', 'development', 'db', 'true', true, '123456', false],
    ['local', 'development', 'localhost', 'false', true, '123456', false],
    ['local', 'development', 'localhost', 'true', true, '', false],
    ['local', 'production', 'localhost', 'true', true, '123456', false],
    ['dev', 'development', 'localhost', 'true', true, '123456', false],
    ['qa', 'development', 'localhost', 'true', true, '123456', false],
    ['pre', 'development', 'localhost', 'true', true, '123456', false],
    ['prod', 'production', 'localhost', 'true', true, '123456', false],
  ] as const)(
    'limita el código de prueba a local (%s, %s, %s, seguro=%s, origen local=%s, código=%s)',
    async (app, node, host, safeMode, local, otp, fixed) => {
      jest.replaceProperty(process, 'env', {
        ...process.env,
        APP_ENV: app,
        NODE_ENV: node,
        DB_HOST: host,
        CERTIFICATION_EMAIL_SAFE_MODE: safeMode,
        ADDITIONAL_CERTIFICATES_EMAIL_SAFE_MODE: 'true',
        ADDITIONAL_CERTIFICATES_LOCAL_OTP: otp,
      });
      const db = { query: jest.fn().mockResolvedValue([{}]), transaction: jest.fn() };
      const cert = {
        findAdditionalApplicant: jest.fn().mockResolvedValue(applicant),
        enviarCodigoPorEmail: jest.fn(),
      };
      const service = new AdditionalRequestsService(db as any, cert as any, {} as any, {} as any);
      const result = await service.issueCode(applicant, local);
      const sent = cert.enviarCodigoPorEmail.mock.calls[0][1];
      expect(sent).toMatch(/^\d{6}$/);
      expect(sent === '123456').toBe(fixed);
      expect(result).toEqual({ challenge: expect.any(String) });
    },
  );

  it('dirige los correos adicionales al registro y mantiene el desvío laboral independiente', async () => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      NODE_ENV: 'production',
      CERTIFICATION_EMAIL_SAFE_MODE: 'true',
      CERTIFICATION_EMAIL_SAFE_RECIPIENT: 'pruebas@example.test',
      ADDITIONAL_CERTIFICATES_EMAIL_SAFE_MODE: 'false',
    });
    const cert = new (CertificatesService as any)();
    const transport = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () => Response.json({ sent: true }, { status: 201 }));
    const mail = new AdditionalMailService(cert, {
      findActiveRecipientsWithPermission: async () => [{ email: 'gestor@example.test' }],
    } as any);
    await cert.enviarCodigoPorEmail(applicant.email, '524913', 'Adicional', 'additional');
    await mail.received(row);
    const receipt = JSON.parse(String(transport.mock.calls[1][1]?.body));
    expect(receipt).toMatchObject({
      evento: 'certificados_adicional_radicada',
      subject: `Solicitud creada · ${row.request_number}`,
      text: expect.stringContaining(row.subject),
      html: expect.stringContaining('24 de diciembre de 2026'),
    });
    expect(receipt.text).toContain('23:45 (hora de Colombia)');
    expect(receipt).not.toHaveProperty('attachmentBase64');
    const file = Buffer.from('%PDF de prueba');
    const reason = 'Falta el período.\nIncluye <inicio> & <fin>.';
    expect(await mail.decision({ ...row, status: 'APPROVED' }, file)).toBe('SENT');
    expect(await mail.decision({ ...row, status: 'REJECTED', reason }, null)).toBe('SENT');
    const approved = JSON.parse(String(transport.mock.calls[3][1]?.body));
    expect(approved).toMatchObject({
      to: applicant.email,
      subject: expect.stringContaining(row.request_number),
      text: expect.stringContaining('aprobada'),
      html: expect.stringContaining('PDF'),
      attachmentName: row.request_number + '.pdf',
      attachmentContentType: 'application/pdf',
      attachmentBase64: file.toString('base64'),
    });
    const rejected = JSON.parse(String(transport.mock.calls[4][1]?.body));
    expect(rejected).toMatchObject({
      to: applicant.email,
      subject: expect.stringContaining(row.request_number),
      text: expect.stringContaining(reason),
      html: expect.stringContaining('período.<br>Incluye &lt;inicio&gt; &amp; &lt;fin&gt;'),
    });
    expect(rejected).not.toHaveProperty('attachmentBase64');
    await cert.enviarCodigoPorEmail(applicant.email, '875634');
    expect(transport.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).to)).toEqual([
      applicant.email,
      applicant.email,
      'gestor@example.test',
      applicant.email,
      applicant.email,
      'pruebas@example.test',
    ]);
  });

  it('rechaza otros trámites antes de consumir el código de validación', async () => {
    const transaction = jest.fn();
    const service = new AdditionalRequestsService({ transaction } as any, {} as any, {} as any, {} as any);
    await expect(
      service.submit({
        challenge: '0ea23476-9208-4e9f-9330-4e300867db08',
        code: '123456',
        kind: 'OTHER',
        subject: row.subject,
        description: row.description,
      }),
    ).rejects.toThrow('solo admite solicitudes de certificados');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('resuelve variables por solicitud sin reinterpretar datos del ciudadano', () => {
    expect(renderDocument(row, draft, false).text).toContain(applicant.name);
    const other = readDraft({ ...templates[1], detail: draft.detail });
    const result = renderDocument({ ...row, subject: 'Constancia [NOMBRE]' }, other, false);
    expect(result.text).toContain('Constancia [NOMBRE]');
    expect(result.text).toContain('AD-123');
  });

  it.each([
    { ...draft, detail: '' },
    { ...draft, body: 'Dato no permitido [SALARIO]' },
    { ...draft, body: 'Texto sin campo de detalle.' },
    { ...draft, body: 'Un texto con [DETALLE] y [NOMBRE' },
  ])('no emite con campos ausentes o variables desconocidas', (data) => {
    expect(() => renderDocument(row, data, false)).toThrow(BadRequestException);
  });

  it('previsualiza variables pendientes con formato sin cambiar el borrador ni permitir emitirlo', () => {
    const pending = readDraft({
      ...draft,
      detail: '',
      body: '[DETALLE] [DESCONOCIDA] [NOMBRE]',
      qr: { page: 0, x: 50, y: 70, size: 80 },
      format: { size: 12, leading: 1.5, align: 'left', marks: [{ start: 0, end: 9, bold: true }] },
    });
    const result = renderDocument(row, pending, true);
    expect(result.text).toBe('Información pendiente [DESCONOCIDA] Persona de prueba');
    expect(result.format?.marks[0].end).toBe('Información pendiente'.length);
    expect(result.qr).toEqual(pending.qr);
    expect(pending.detail).toBe('');
    expect(() => renderDocument(row, pending, false)).toThrow(BadRequestException);
  });

  it('permite texto en edición solo en vista previa y mantiene los límites del PDF', () => {
    const empty = { ...draft, title: '', body: '' };
    expect(renderDocument(row, readDraft(empty, 'preview'), true).text).toBe('');
    expect(() => readDraft(empty)).toThrow(BadRequestException);
    expect(() => readDraft({ ...empty, body: 'x'.repeat(8001) }, 'preview')).toThrow(BadRequestException);
  });

  it('escapa el contenido del PDF y distingue los borradores de los documentos emitidos', async () => {
    const service = new LaborCertificatePdfService({
      readAdditionalLetterhead: async () => ({
        signerName: 'Responsable',
        signatureUrl: 'firma.png',
      }),
    } as any);
    const render = jest.spyOn(service as any, 'renderPdf').mockResolvedValue(await blankPdf());
    await service.generateAdditionalPdf(
      renderDocument(row, { ...draft, detail: '<script>test</script>' }, true),
    );
    const html = render.mock.calls[0][0];
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('BORRADOR');
    expect(html).not.toContain('firma.png');
    expect(html).not.toContain('Escanee el código QR');
    await service.generateAdditionalPdf(renderDocument(row, draft, false));
    expect(render.mock.calls[1][0]).not.toMatch(/firma.png|Responsable|alt="Firma"/);
    expect(render.mock.calls[1][0]).not.toContain('BORRADOR');
    await expect(
      service.generateAdditionalPdf({
        ...renderDocument(row, draft, false),
        qr: { page: 0, x: 84, y: 73, size: 80 },
      }),
    ).rejects.toThrow('Falta el enlace de verificación');
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('solo incluye la firma de la solicitud en el borrador y el documento emitido', async () => {
    const { PNG } = require('pngjs');
    const png = new PNG({ width: 50, height: 12 });
    png.data.fill(255);
    const src = 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
    const service = new LaborCertificatePdfService({
      readAdditionalLetterhead: async () => ({ signerName: 'Laboral', signatureUrl: 'laboral.png' }),
    } as any);
    const render = jest.spyOn(service as any, 'renderPdf').mockResolvedValue(await blankPdf());
    const custom = readDraft({
      ...draft,
      signerName: '  Ana <Pérez>  ',
      signerRole: 'Gestión & Talento',
      signature: { src, width: 80, align: 'right' },
    });
    for (const preview of [true, false]) {
      await service.generateAdditionalPdf(renderDocument(row, custom, preview));
      const html = render.mock.calls[render.mock.calls.length - 1][0];
      expect(html).toContain('Ana &lt;Pérez&gt;');
      expect(html).toContain('Gestión &amp; Talento');
      expect(html).toContain(src);
      expect(html).toContain('width:200px;height:48px');
      expect(html).toContain('object-position:right bottom');
      expect(html).not.toMatch(/Laboral|laboral.png/);
    }
    await service.generateAdditionalPdf(renderDocument(row, { ...custom, signature: undefined }, false));
    expect(render.mock.calls[2][0]).toContain('Ana &lt;Pérez&gt;');
    expect(render.mock.calls[2][0]).not.toContain(src);
    expect(() => readDraft({ ...custom, signerName: 'x'.repeat(161) })).toThrow(BadRequestException);
    expect(() => readDraft({ ...custom, signerRole: 'Cargo\ninválido' })).toThrow(BadRequestException);
    expect(() => readDraft({ ...custom, signature: { ...custom.signature!, width: 101 } })).toThrow(
      BadRequestException,
    );
  });

  it('respeta el formato de las variables sin interpretar HTML ni exponer la firma', async () => {
    const pdf = new LaborCertificatePdfService({
      readAdditionalLetterhead: async () => ({
        signerName: 'Responsable',
        signatureUrl: 'firma.png',
        logoUrl: null,
      }),
    } as any);
    const preview = await pdf.additionalLetterheadInfo('docente');
    expect(preview).not.toHaveProperty('hasSignature');
    expect(preview).not.toHaveProperty('signer');
    expect(preview).not.toHaveProperty('signatureUrl');
    const render = jest.spyOn(pdf as any, 'renderPdf').mockResolvedValue(await blankPdf());
    const body = '  [NOMBRE] certifica\n\n[DETALLE]  ';
    const detail = '<img src=x> [NOMBRE]';
    const rich = readDraft({
      ...draft,
      body,
      detail,
      format: {
        align: 'center',
        size: 13,
        leading: 1.75,
        marks: [
          { start: 2, end: 10, bold: true },
          { start: body.indexOf('[DETALLE]'), end: body.length, italic: true, underline: true },
        ],
      },
    });
    const result = renderDocument(row, rich, true);
    expect(result.text).toBe(applicant.name + ' certifica\n\n' + detail);
    await pdf.generateAdditionalPdf(result);
    const html = String(render.mock.calls[0][0]);
    expect(html).toContain('<strong>' + applicant.name + '</strong> certifica');
    expect(html).toContain('<u><em>&lt;img src=x&gt; [NOMBRE]</em></u>');
    expect(html).toContain('text-align:center;text-align-last:auto;font-size:13pt;line-height:1.75');
    expect(html).not.toContain('firma.png');
    expect(html).not.toContain('<img src=x>');
  });

  it.each([
    { align: 'center;display:none' },
    { size: 80 },
    { leading: 0 },
    { marks: [{ start: -1, end: 6 }] },
    { marks: [{ start: 0, end: 8001 }] },
    {
      marks: [
        { start: 2, end: 5 },
        { start: 3, end: 9 },
      ],
    },
  ])('rechaza formatos y posiciones inválidos antes de guardar', (change) => {
    const format = { align: 'left', size: 12, leading: 1.5, marks: [], ...change };
    expect(() => readDraft({ ...draft, format } as Draft)).toThrow(BadRequestException);
  });

  it.each(['SENT', 'FAILED', 'OMITTED'])(
    'registra el aviso de revisión una sola vez aunque se guarde de nuevo (%s)',
    async (receipt) => {
      const reviewing = { ...row, status: 'IN_REVIEW', version: 2 };
      const query = jest
        .fn()
        .mockResolvedValueOnce([row])
        .mockResolvedValueOnce([reviewing])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([reviewing])
        .mockResolvedValueOnce([{ ...reviewing, version: 3 }]);
      const inReview = jest.fn().mockResolvedValue(receipt);
      const service = new AdditionalRequestsService(
        { query } as any,
        {} as any,
        {} as any,
        { inReview } as any,
      );
      jest.spyOn(service, 'get').mockResolvedValue(reviewing);
      await service.save(row.id, input, actor);
      await service.save(row.id, { ...input, version: 2 }, actor);
      expect(inReview).toHaveBeenCalledTimes(1);
      expect(inReview).toHaveBeenCalledWith(reviewing);
      expect(JSON.parse(query.mock.calls[2][1][1])[0]).toMatchObject({ action: 'REVIEW_NOTICE', receipt });
      expect(query).toHaveBeenCalledTimes(5);
    },
  );

  it('no envía el aviso si otra persona guardó primero', async () => {
    const query = jest.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    const inReview = jest.fn();
    const service = new AdditionalRequestsService(
      { query } as any,
      {} as any,
      {} as any,
      { inReview } as any,
    );
    await expect(service.save(row.id, input, actor)).rejects.toThrow(ConflictException);
    expect(inReview).not.toHaveBeenCalled();
  });

  it('informa la revisión al correo registrado con fecha local, asunto y radicado sin adjuntar un borrador', async () => {
    const transport = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ sent: true }));
    const resolveOutboundEmailRecipient = jest.fn().mockReturnValue('seguro@example.test');
    const mail = new AdditionalMailService(
      {
        resolveOutboundEmailRecipient,
        resolveNotificationsBaseUrl: () => 'http://notifications',
      } as any,
      {} as any,
    );
    const reviewed = { ...row, status: 'IN_REVIEW' as const, updated_at: new Date('2026-12-25T05:15:00Z') };
    expect(await mail.inReview(reviewed)).toBe('SENT');
    expect(resolveOutboundEmailRecipient).toHaveBeenCalledWith(applicant.email, 'additional');
    expect(transport.mock.calls[0][0]).toBe('http://notifications/api/v1/emails/send');
    const data = JSON.parse(String(transport.mock.calls[0][1]?.body));
    expect(data).toMatchObject({
      to: 'seguro@example.test',
      evento: 'certificados_adicional_en_revision',
      subject: `Solicitud en revisión · ${row.request_number}`,
      text: expect.stringContaining(row.subject),
      html: expect.stringContaining('25 de diciembre de 2026'),
    });
    expect(data.text).toContain('00:15 (hora de Colombia)');
    expect(data).not.toHaveProperty('attachmentBase64');
  });

  it('no genera ni envía una segunda decisión en una solicitud cerrada', async () => {
    const pdf = { generateAdditionalPdf: jest.fn() };
    const mail = { decision: jest.fn() };
    const query = jest.fn().mockResolvedValue([{ ...row, status: 'REJECTED' }]);
    const service = new AdditionalRequestsService({ query } as any, {} as any, pdf as any, mail as any);
    await expect(service.decide(row.id, input, actor, true)).rejects.toThrow(ConflictException);
    await expect(service.save(row.id, input, actor)).rejects.toThrow(ConflictException);
    expect(pdf.generateAdditionalPdf).not.toHaveBeenCalled();
    expect(mail.decision).not.toHaveBeenCalled();
  });

  it('requiere un motivo y respeta el control de versión al rechazar', async () => {
    const query = jest.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([row]).mockResolvedValue([]);
    const mail = { decision: jest.fn() };
    const service = new AdditionalRequestsService({ query } as any, {} as any, {} as any, mail as any);
    await expect(service.decide(row.id, { ...input, reason: ' ' }, actor, false)).rejects.toThrow(
      BadRequestException,
    );
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toMatch(/^SELECT/);
    await expect(service.decide(row.id, input, actor, false)).rejects.toThrow(ConflictException);
    expect(mail.decision).not.toHaveBeenCalled();
  });

  it('exige el PDF o el motivo según la decisión y solo registra un envío confirmado', async () => {
    const transport = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ sent: false }))
      .mockResolvedValueOnce(Response.json({ sent: false, omitida: true }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockRejectedValueOnce(new Error('Sin conexión'));
    const service = new AdditionalMailService(
      {
        resolveOutboundEmailRecipient: () => applicant.email,
        resolveNotificationsBaseUrl: () => 'http://notifications',
      } as any,
      {} as any,
    );
    const approved = { ...row, status: 'APPROVED' as const };
    const rejected = { ...row, status: 'REJECTED' as const, reason: input.reason };
    expect(await service.decision(approved, null)).toBe('FAILED');
    expect(await service.decision(approved, Buffer.alloc(0))).toBe('FAILED');
    expect(await service.decision({ ...rejected, reason: '   ' }, null)).toBe('FAILED');
    expect(await service.decision(row, null)).toBe('FAILED');
    expect(transport).not.toHaveBeenCalled();
    expect(await service.decision(rejected, Buffer.from('no adjuntar'))).toBe('FAILED');
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).not.toHaveProperty('attachmentBase64');
    expect(await service.decision(rejected, null)).toBe('OMITTED');
    expect(await service.decision(rejected, null)).toBe('FAILED');
    expect(await service.decision(rejected, null)).toBe('FAILED');
  });

  it('usa el mismo transporte de adjuntos, respeta el modo seguro y diferencia omisión de error', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const service = new AdditionalMailService(
      {
        resolveOutboundEmailRecipient: () => 'safe@example.test',
        resolveNotificationsBaseUrl: () => 'http://notifications',
      } as any,
      {} as any,
    );
    const pdf = Buffer.from('pdf');
    expect(await service.decision({ ...row, status: 'APPROVED' }, pdf)).toBe('OMITTED');
    expect(fetchMock.mock.calls[0][0]).toBe('http://notifications/api/v1/emails/send-with-attachment');
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      to: 'safe@example.test',
      attachmentBase64: pdf.toString('base64'),
      evento: 'certificados_adicional_aprobada',
    });
    expect(await service.decision({ ...row, status: 'REJECTED', reason: input.reason }, null)).toBe('FAILED');
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).not.toHaveProperty('attachmentBase64');
  });
});
