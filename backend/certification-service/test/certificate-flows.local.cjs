// Desde backend/certification-service, después de npm run build:
// node --env-file=.env test/certificate-flows.local.cjs
// Solo PostgreSQL local. Las tablas son temporales y fetch se sustituye antes
// de pedir el primer código. Chrome renderiza documentos con datos ficticios.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { DataSource } = require('typeorm');
const { PDFDocument } = require('pdf-lib');

async function checkLastPageFooter(bytes) {
  const pdf = await PDFDocument.load(bytes);
  assert.ok(
    pdf
      .getPages()
      .at(-1)
      .node.normalizedEntries()
      .XObject.keys()
      .some((key) => key.toString().startsWith('/Image-')),
  );
}
const { Logger } = require('@nestjs/common');
const { CertificatesService } = require('../dist/certificates/certificates.service');
const { TemplateConfigService } = require('../dist/certificates/template-config.service');
const { LaborCertificatePdfService } = require('../dist/certificates/labor-certificate-pdf.service');
const { AdditionalMailService } = require('../dist/certificates/additional/additional-mail.service');
const { AdditionalRequestsService } = require('../dist/certificates/additional/additional-requests.service');

const laborTables = [
  'certificate_requests',
  'certificates',
  'certificate_correction_requests',
  'certificate_template_config',
  'template_signers',
  'signers',
  'technical_bonus_assignments',
];
const extraTables = [
  'additional_certificate_requests',
  'additional_certificate_codes',
  'additional_certificate_verifications',
];
const document = '987654321001';
const reviewer = { id: randomUUID(), name: 'Gestor de prueba' };

async function verify(manager, messages) {
  const repo = (name) => manager.getRepository(name);
  // Las consultas SQL adicionales califican el esquema explícitamente.
  const tempDb = {
    query: (sql, params) => {
      const isolated = sql.replaceAll(
        'certification.additional_certificate_',
        'pg_temp.additional_certificate_',
      );
      assert.doesNotMatch(isolated, /\bcertification\./i);
      return manager.query(isolated, params);
    },
    transaction: (fn) => manager.transaction(() => fn(tempDb)),
  };
  const snapshot = async (tables) =>
    Promise.all(tables.map((name) => manager.query('SELECT * FROM pg_temp.' + name + ' ORDER BY 1')));
  const config = new TemplateConfigService(
    repo('TemplateConfig'),
    repo('TemplateConfigChange'),
    repo('TemplateSigner'),
  );
  const pdf = new LaborCertificatePdfService(config);
  const pages = [];
  const render = pdf.renderPdf.bind(pdf);
  pdf.renderPdf = async (html) => {
    pages.push(html);
    const bytes = await render(html);
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    return bytes;
  };
  const permissions = {
    findActiveRecipientsWithPermission: async () => [{ name: 'Gestor', email: 'gestor@example.test' }],
  };
  const labor = new CertificatesService(
    repo('CertificateRequest'),
    repo('Certificate'),
    repo('Signer'),
    repo('CertificateTemplate'),
    repo('CertificateValidation'),
    repo('TechnicalBonusAssignment'),
    repo('TechnicalBonusTemplate'),
    repo('CertificateCorrectionRequest'),
    null,
    pdf,
    config,
    { isEnabled: () => false },
    { resolveForRequest: async () => ({ available: false, count: 0, reason: 'NOT_FOUND' }) },
    permissions,
  );
  const extra = new AdditionalRequestsService(
    tempDb,
    labor,
    pdf,
    new AdditionalMailService(labor, permissions),
  );
  const signer = {
    full_name: 'Responsable de prueba',
    position: 'Dirección',
    department: 'Talento Humano',
    is_active: true,
    is_primary: true,
  };
  await repo('Signer').insert(signer);
  await repo('TemplateSigner').insert({ ...signer, id: randomUUID() });
  await repo('CertificateRequest').insert({
    request_number: 'PRUEBA-LOCAL',
    id_number: document,
    full_name: 'Persona de prueba',
    email: 'prueba@example.test',
    career_category: 'Profesional',
    position_category: 'Administrativo',
    hiring_date: new Date('2020-02-01T12:00Z'),
    status: 'A',
    monthly_salary: 3000000,
    department: 'Unidad de prueba',
  });

  const lastMail = (event) => messages.findLast((m) => m.evento === event);
  const issueLabor = async () => {
    await labor.generarCodigoValidacion(document, 'CC');
    const message = messages.at(-1);
    assert.equal(message.evento, 'certificados_codigo_validacion');
    assert.equal(message.subject, undefined);
    return message.code;
  };
  const issueExtra = async () => {
    const { challenge } = await extra.issueCode({ document, documentType: 'CC' });
    assert.match(messages.at(-1).subject, /adicionales/);
    return {
      challenge,
      code: messages.at(-1).code,
      kind: 'CERTIFICATE',
      subject: 'Constancia del proyecto',
      description: 'Solicito constancia de participación en el proyecto de prueba.',
    };
  };
  const laborCode = await issueLabor();
  assert.match(laborCode, /^\d{6}$/);
  const before = await snapshot(laborTables);
  // El modo local debe comprobar el código guardado, su vigencia y su uso único.
  const test = await extra.issueCode({ document, documentType: 'CC' }, true);
  assert.equal(messages.at(-1).code, '123456');
  const localInput = {
    challenge: test.challenge,
    kind: 'CERTIFICATE',
    code: '123456',
    subject: 'Certificado de prueba',
    description: 'Prueba de validación en el entorno local.',
  };
  await assert.rejects(extra.submit(localInput, false), { status: 400 });
  await assert.rejects(extra.submit({ ...localInput, code: '999999' }, true), { status: 400 });
  await extra.submit(localInput, true);
  await assert.rejects(extra.submit(localInput, true), { status: 400 });
  assert.deepEqual(await snapshot(laborTables), before);
  console.log('OK: código local aislado, rechazo de errores y uso único');
  const input = await issueExtra();
  assert.match(input.code, /^\d{6}$/);
  await assert.rejects(extra.submit({ ...input, code: '123456' }), { status: 400 });
  await assert.rejects(extra.submit({ ...input, code: '000000' }), { status: 400 });
  const receipt = await extra.submit(input);
  await assert.rejects(extra.submit(input), { status: 400 });
  const { items } = await extra.list('PENDING', receipt.request_number);
  const pending = await extra.get(items[0].id);
  const initial = { ...pending.templates[0], detail: '' };
  const mailCount = messages.length;
  for (const qr of [undefined, { page: 0, x: 84, y: 73, size: 80 }]) {
    const incomplete = { version: pending.version, draft: { ...initial, qr } };
    const proof = await extra.preview(pending.id, incomplete);
    assert.ok(Buffer.from(proof.base64, 'base64').toString('ascii', 0, 4) === '%PDF');
    assert.match(pages.at(-1), /Información pendiente/);
    assert.ok(!pages.at(-1).includes(signer.full_name));
    assert.match(pages.at(-1), /BORRADOR/);
    await assert.rejects(extra.decide(pending.id, incomplete, reviewer, true), { status: 400 });
  }
  assert.deepEqual(await extra.get(pending.id), pending);
  assert.equal(messages.length, mailCount);
  console.log('OK: vista previa inicial y con solo QR sin guardar, emitir ni enviar');
  const { PNG } = require('pngjs');
  const logo = new PNG({ width: 10, height: 3 });
  logo.data.fill(255);
  const src = 'data:image/png;base64,' + PNG.sync.write(logo).toString('base64');
  const draft = {
    ...pending.templates[0],
    heading: 'Coordinación de prueba · [RADICADO]',
    signerName: 'Ana Díaz',
    signerRole: 'Coordinación de proyectos',
    signature: { src, width: 80, align: 'center' },
    header: { src, width: 60, align: 'left' },
    footer: { src, width: 100, align: 'right' },
    contact: 'Sede de prueba\nTeléfono institucional',
    qr: { page: 0, x: 84, y: 73, size: 80 },
    detail: 'Texto exclusivo del trámite adicional.',
    format: { align: 'left', size: 11, leading: 1.75, marks: [{ start: 4, end: 12, bold: true }] },
  };
  const first = await extra.save(pending.id, { version: 1, draft }, reviewer);
  assert.deepEqual(first.history.at(-1).draft.header, draft.header);
  assert.deepEqual(first.history.at(-1).draft.signature, draft.signature);
  assert.equal(first.history.at(-1).draft.heading, draft.heading);
  const saved = await extra.save(
    pending.id,
    { version: first.version, draft: { ...draft, header: { ...draft.header, width: 50 } } },
    reviewer,
  );
  assert.deepEqual(saved.history.at(-1).inheritedImages, ['header', 'footer', 'signature']);
  assert.equal(saved.history.at(-1).draft.signature.src, '');
  assert.deepEqual(saved.draft.signature, draft.signature);
  assert.equal(saved.history.at(-1).draft.header.width, 50);
  assert.equal(saved.draft.header.src, src);
  assert.deepEqual(saved.draft.format, draft.format);
  assert.deepEqual(saved.history.at(-1).draft.format, draft.format);
  assert.equal('signer' in saved.letterhead, false);
  assert.equal('signatureUrl' in saved.letterhead, false);
  await assert.rejects(extra.save(pending.id, { version: 1, draft }, reviewer), { status: 409 });
  const action = { version: saved.version, draft: saved.draft };
  const preview = await extra.preview(saved.id, action);
  function checkSigner(html) {
    assert.ok(html.includes(draft.signerName));
    assert.ok(html.includes(draft.signerRole));
    assert.ok(html.includes('src="' + src + '" alt="Firma"'));
    assert.ok(!html.includes(signer.full_name));
  }
  checkSigner(pages.at(-1));
  assert.ok(pages.at(-1).includes('Coordinación de prueba · ' + saved.request_number));
  assert.match(pages.at(-1), /alt="Encabezado"[^>]+width:50%/);
  await checkLastPageFooter(Buffer.from(preview.base64, 'base64'));
  assert.doesNotMatch(pages.at(-1), /Sede principal/);
  assert.match(pages.at(-1), /BORRADOR/);
  assert.match(pages.at(-1), /<strong>Persona de prueba<\/strong>/);
  assert.match(pages.at(-1), /font-size:11pt;line-height:1.75/);
  assert.deepEqual(await snapshot(laborTables), before);
  console.log('OK: código laboral y tablas laborales intactos después de radicar y previsualizar');

  const extraBefore = await snapshot(extraTables);
  const { certificado, emailSent } = await labor.validarCodigoYGenerarCertificado(document, laborCode, {
    includeSalary: false,
  });
  assert.ok(emailSent);
  assert.ok(lastMail('certificados_certificado_emitido').attachmentBase64);
  assert.match(certificado.certificate_number, /CD 001$/);
  assert.ok(!pages.at(-1).includes(draft.signerName));
  assert.match(pages.at(-1), /Escanee el código QR/);
  assert.doesNotMatch(pages.at(-1), /Texto exclusivo|BORRADOR|asignación salarial/);
  assert.equal(certificado.include_salary, false);
  const correction = await labor.createCertificateCorrectionRequest({
    certificateId: certificado.id,
    verificationCode: certificado.verification_code,
    description: 'Se solicita revisar la denominación de mi cargo.',
  });
  await labor.startCertificateCorrectionReview(correction.id, reviewer);
  assert.equal((await labor.getCertificateCorrectionStats()).in_review, 1);
  assert.deepEqual(await snapshot(extraTables), extraBefore);
  console.log('OK: emisión laboral y apertura de corrección sin cambiar el borrador adicional');

  const reviewing = await snapshot(laborTables);
  const tokens = () =>
    manager.query('SELECT verification_token FROM pg_temp.additional_certificate_requests WHERE id=$1', [
      saved.id,
    ]);
  assert.equal((await tokens())[0].verification_token, null);
  const approved = await extra.decide(saved.id, action, reviewer, true, 'http://localhost:3000');
  assert.equal(approved.has_qr, true);
  assert.equal(approved.verification_count, 0);
  assert.equal('verification_token' in approved, false);
  const token = (await tokens())[0].verification_token;
  assert.deepEqual(await extra.verify(randomUUID()), { valid: false });
  for (let n = 0; n < 2; n++) {
    const result = await extra.verify(token);
    assert.deepEqual(result, {
      valid: true,
      request_number: approved.request_number,
      issued_at: approved.issued_at,
    });
  }
  assert.equal((await extra.verificationLog(saved.id)).visits.length, 2);
  assert.equal((await extra.list('APPROVED', saved.request_number)).items[0].verification_count, 2);
  assert.equal((await extra.get(saved.id)).version, approved.version);
  console.log('OK: QR exclusivo de emisión y registro de consultas por radicado');
  assert.equal(approved.delivery, 'SENT');
  checkSigner(pages.at(-1));
  assert.match(pages.at(-1), /Texto exclusivo/);
  assert.match(pages.at(-1), /<strong>Persona de prueba<\/strong>/);
  assert.match(pages.at(-1), /font-size:11pt;line-height:1.75/);
  assert.doesNotMatch(pages.at(-1), /BORRADOR|Escanee el código QR/);
  const approvedFile = await extra.download(saved.id);
  const approvalMail = lastMail('certificados_adicional_aprobada');
  assert.equal(approvalMail.to, process.env.CERTIFICATION_EMAIL_SAFE_RECIPIENT);
  assert.equal(approvalMail.attachmentName, approved.request_number + '.pdf');
  assert.equal(approvalMail.attachmentContentType, 'application/pdf');
  assert.deepEqual(Buffer.from(approvalMail.attachmentBase64, 'base64'), approvedFile.pdf);
  assert.ok(approvalMail.text.includes(approved.request_number));
  assert.match(approvalMail.html, /aprobada/);
  await checkLastPageFooter(approvedFile.pdf);
  const resent = await extra.resend(saved.id, approved.version, reviewer);
  assert.equal((await tokens())[0].verification_token, token);
  assert.equal(resent.verification_count, 2);
  assert.equal(resent.draft.contact, draft.contact);
  assert.deepEqual(
    resent.history.map((event) => event.action),
    ['PENDING', 'NOTICES', 'IN_REVIEW', 'IN_REVIEW', 'APPROVED', 'SENT', 'RESEND', 'SENT'],
  );
  assert.equal(resent.history[4].actor.id, reviewer.id);
  assert.deepEqual(resent.draft.footer, draft.footer);
  assert.deepEqual(resent.draft.signature, draft.signature);
  assert.ok(resent.history.every((event) => event.actor.name && Date.parse(event.at)));
  assert.equal(
    lastMail('certificados_adicional_aprobada').attachmentBase64,
    approvedFile.pdf.toString('base64'),
  );
  const second = await issueExtra();
  await assert.rejects(extra.submit({ ...second, kind: 'OTHER' }), { status: 400 });
  const rejectedReceipt = await extra.submit(second);
  const [other] = (await extra.list('PENDING', rejectedReceipt.request_number)).items;
  const rejected = await extra.decide(
    other.id,
    { version: 1, reason: 'Falta el periodo de referencia.' },
    reviewer,
    false,
  );
  assert.deepEqual(
    rejected.history.map((event) => event.action),
    ['PENDING', 'NOTICES', 'REJECTED', 'SENT'],
  );
  assert.equal(rejected.history[2].reason, rejected.reason);
  const rejectionMail = lastMail('certificados_adicional_rechazada');
  assert.equal(rejectionMail.to, process.env.CERTIFICATION_EMAIL_SAFE_RECIPIENT);
  assert.equal(rejectionMail.attachmentBase64, undefined);
  assert.ok(rejectionMail.text.includes(rejected.reason));
  assert.ok(rejectionMail.html.includes(rejected.reason));
  assert.ok(rejectionMail.subject.includes(rejected.request_number));
  const resentRejection = await extra.resend(rejected.id, rejected.version, reviewer);
  assert.equal(resentRejection.delivery, 'SENT');
  assert.deepEqual(lastMail('certificados_adicional_rechazada'), rejectionMail);
  assert.deepEqual(await snapshot(laborTables), reviewing);
  await assert.rejects(labor.findCertificadoByCodigoVerificacion(receipt.request_number), { status: 404 });
  console.log(
    'OK: aprobación, reenvío y rechazo adicionales sin cambios en la corrección abierta ni en el certificado',
  );

  const finished = await snapshot(extraTables);
  const corrected = await labor.approveCertificateCorrectionRequest(
    correction.id,
    {
      resolution_description: 'Se actualizó el cargo según la solicitud.',
      career_category: 'Profesional especializado',
    },
    reviewer,
  );
  assert.equal(corrected.status, 'APPROVED');
  await labor.resendApprovedCertificateCorrectionRequest(correction.id, reviewer);
  const checked = await labor.findCertificadoByCodigoVerificacion(certificado.verification_code);
  assert.equal(checked.id, certificado.id);
  assert.equal(checked.career_category, 'Profesional especializado');
  assert.equal(checked.is_corrected, true);
  assert.equal((await labor.getCertificateCorrectionStats()).approved, 1);
  assert.ok(lastMail('certificados_correccion_aprobada').attachmentBase64);
  assert.match(pages.at(-1), /Profesional especializado/i);
  assert.match(pages.at(-1), /Escanee el código QR/);
  assert.doesNotMatch(pages.at(-1), /Texto exclusivo|BORRADOR/);
  const next = await labor.validarCodigoYGenerarCertificado(document, await issueLabor(), {
    includeSalary: true,
  });
  assert.match(next.certificado.certificate_number, /CD 002$/);
  assert.equal(next.certificado.include_salary, true);
  assert.match(pages.at(-1), /asignación salarial/);
  assert.deepEqual(await snapshot(extraTables), finished);
  console.log('OK: corrección aprobada y reenviada, QR vigente, siguiente consecutivo y salario correctos');
}

async function main() {
  Logger.overrideLogger(['error']);
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  if (!process.env.PUPPETEER_EXECUTABLE_PATH && !process.env.CHROME_PATH && existsSync(chrome)) {
    process.env.PUPPETEER_EXECUTABLE_PATH = chrome;
  }
  process.env.CERTIFICATION_EMAIL_SAFE_MODE = 'true';
  process.env.NODE_ENV = 'development';
  process.env.APP_ENV = 'local';
  process.env.DB_HOST = '127.0.0.1';
  process.env.ADDITIONAL_CERTIFICATES_LOCAL_OTP = '123456';
  process.env.ADDITIONAL_CERTIFICATES_EMAIL_SAFE_MODE = 'true';
  process.env.CERTIFICATION_EMAIL_SAFE_RECIPIENT = 'simulado@example.test';
  const messages = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.match(String(url), /\/emails\/(validation-code|send|send-with-attachment)$/);
    messages.push(JSON.parse(options.body));
    return Response.json({ sent: true }, { status: 201 });
  };
  const source = new DataSource({
    type: 'postgres',
    host: '127.0.0.1',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    schema: 'pg_temp',
    entities: [join(__dirname, '../dist/certificates/*.entity.js')],
    synchronize: false,
    installExtensions: false,
  });
  await source.initialize();
  const runner = source.createQueryRunner();
  try {
    await runner.startTransaction();
    for (const name of [...laborTables, ...extraTables]) {
      await runner.query(
        'CREATE TEMP TABLE ' +
          name +
          ' (LIKE certification.' +
          name +
          ' INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP',
      );
    }
    // El id serial de la plantilla no debe usar la secuencia del esquema original.
    await runner.query('ALTER TABLE pg_temp.certificate_template_config ALTER COLUMN id SET DEFAULT 1');
    await verify(runner.manager, messages);
  } finally {
    global.fetch = originalFetch;
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    await source.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
