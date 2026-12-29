import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { isISO8601, isUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { versionDetails } from './additional-stationery';
import { verificationUrl } from './additional-origin';
import { CertificatesService } from '../certificates.service';
import { LaborCertificatePdfService } from '../labor-certificate-pdf.service';
import { AdditionalMailService } from './additional-mail.service';
import {
  field,
  readDraft,
  renderDocument,
  templates,
  variables,
  type AdditionalRequest,
  type Draft,
} from './additional-document';

const requests = 'certification.additional_certificate_requests';
const requestPageSize = 10;
const verifications = 'certification.additional_certificate_verifications';
const stats = `verification_token IS NOT NULL AS has_qr, issued_at,
 (SELECT count(*)::int FROM ${verifications} v WHERE v.request_id=r.id) AS verification_count,
 (SELECT max(verified_at) FROM ${verifications} v WHERE v.request_id=r.id) AS last_verified_at`;
const codes = 'certification.additional_certificate_codes';
const summary =
  'id, request_number, kind, subject, applicant, status, delivery, version, created_at, updated_at';
const details = summary + ', description, draft, reason, history';
const invalidCode =
  'El código es incorrecto, ya se usó o venció. Solicita otro si agotaste los cinco intentos.';
const changed = 'La solicitud cambió. Vuelve a abrirla para consultar su estado actual.';
type Actor = { id: string; name: string };
type Submission = {
  challenge: string;
  code: string;
  kind: string;
  subject: string;
  description: string;
};
type Action = { version: number; draft: Draft; reason: string };

function hash(challenge: string, code: string) {
  return createHash('sha256')
    .update(challenge + ':' + code)
    .digest('hex');
}

const testCode = '123456';

function useLocalTestCode(fromLocalGateway: boolean): boolean {
  const env = process.env;
  return (
    fromLocalGateway &&
    env.NODE_ENV === 'development' &&
    env.APP_ENV === 'local' &&
    ['localhost', '127.0.0.1', '::1'].includes(env.DB_HOST ?? '') &&
    (env.CERTIFICATION_EMAIL_SAFE_MODE ?? 'true').trim().toLowerCase() === 'true' &&
    (env.ADDITIONAL_CERTIFICATES_EMAIL_SAFE_MODE ?? 'true').trim().toLowerCase() === 'true' &&
    env.ADDITIONAL_CERTIFICATES_LOCAL_OTP === testCode
  );
}

function randomCode(): string {
  let code: string;
  do {
    code = String(randomInt(100000, 1000000));
  } while (code === testCode);
  return code;
}

function trace(action: string, actor: Actor, data = {}) {
  return JSON.stringify([{ action, actor, at: new Date(), ...data }]);
}

@Injectable()
export class AdditionalRequestsService {
  private readonly logger = new Logger(AdditionalRequestsService.name);

  constructor(
    private readonly db: DataSource,
    private readonly certificates: CertificatesService,
    private readonly pdf: LaborCertificatePdfService,
    private readonly mail: AdditionalMailService,
  ) {}

  async issueCode(input: { document: string; documentType: string }, fromLocalGateway = false) {
    const document = field(input?.document, 'Documento', 6, 15);
    if (!/^\d+$/.test(document) || input.documentType !== 'CC') {
      throw new BadRequestException('Revisa el tipo y el número de documento.');
    }
    const applicant = await this.certificates.findAdditionalApplicant(document, input.documentType);
    const challenge = randomUUID();
    const code = useLocalTestCode(fromLocalGateway) ? testCode : randomCode();
    await this.db.query(`DELETE FROM ${codes} WHERE created_at <= now() - interval '15 minutes'`);
    const saved = await this.db.query(
      `INSERT INTO ${codes} AS current_code(document, challenge, code_hash, applicant)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(document) DO UPDATE SET challenge=$2, code_hash=$3, applicant=$4, attempts=0, created_at=now()
       WHERE current_code.created_at <= now() - interval '60 seconds'
       RETURNING challenge`,
      [document, challenge, hash(challenge, code), applicant],
    );
    if (!saved.length) throw new ConflictException('Espera un minuto antes de solicitar otro código.');
    try {
      await this.certificates.enviarCodigoPorEmail(
        applicant.email,
        code,
        'Código de validación · Certificados adicionales ESAP',
        'additional',
      );
    } catch {
      await this.db.query(`DELETE FROM ${codes} WHERE challenge=$1`, [challenge]);
      throw new ServiceUnavailableException('No pudimos enviar el código. Intenta de nuevo más tarde.');
    }
    return { challenge };
  }

  async submit(input: Submission, fromLocalGateway = false) {
    const subject = field(input?.subject, 'Asunto', 5, 150);
    const description = field(input.description, 'Descripción', 20, 3000);
    if (input.kind !== 'CERTIFICATE')
      throw new BadRequestException('Este trámite solo admite solicitudes de certificados.');
    if (!isUUID(input.challenge, '4') || typeof input.code !== 'string' || !/^\d{6}$/.test(input.code)) {
      throw new BadRequestException(invalidCode);
    }
    const row: AdditionalRequest | null = await this.db.transaction(async (manager) => {
      const [pending] = await manager.query(
        `SELECT applicant, code_hash FROM ${codes}
         WHERE challenge=$1 AND attempts < 5 AND created_at > now() - interval '15 minutes' FOR UPDATE`,
        [input.challenge],
      );
      if (!pending) return null;
      if (
        (input.code === testCode && !useLocalTestCode(fromLocalGateway)) ||
        pending.code_hash !== hash(input.challenge, input.code)
      ) {
        await manager.query(`UPDATE ${codes} SET attempts=attempts+1 WHERE challenge=$1`, [input.challenge]);
        return null; // confirmar el intento fallido
      }
      await manager.query(`DELETE FROM ${codes} WHERE challenge=$1`, [input.challenge]);
      const number = 'AD-' + randomUUID().slice(0, 13).toUpperCase();
      const [created] = await manager.query(
        `INSERT INTO ${requests}(request_number, kind, subject, description, applicant, history)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING ${summary}`,
        [
          number,
          input.kind,
          subject,
          description,
          pending.applicant,
          trace('PENDING', { id: pending.applicant.document, name: pending.applicant.name }),
        ],
      );
      return created;
    });
    if (!row) throw new BadRequestException(invalidCode);

    // Los avisos se intentan después del commit. La radicación ya es definitiva.
    const notices = await this.mail.received(row);
    await this.recordNotice(row, 'NOTICES', notices);
    return { request_number: row.request_number, receipt: notices.receipt };
  }

  private async recordNotice(row: AdditionalRequest, action: 'NOTICES' | 'REVIEW_NOTICE', data: object) {
    await this.db
      .query(`UPDATE ${requests} SET history=history || $2::jsonb WHERE id=$1`, [
        row.id,
        trace(action, { id: 'system', name: 'Sistema' }, data),
      ])
      .catch(() => this.logger.warn(`No se registró el aviso ${action} de ${row.request_number}.`));
  }

  async openCounts() {
    const [counts] = await this.db.query<{ pending: number; in_review: number }[]>(
      `SELECT (count(*) FILTER (WHERE status = 'PENDING'))::int AS pending,
              (count(*) FILTER (WHERE status = 'IN_REVIEW'))::int AS in_review
       FROM ${requests} WHERE status IN ('PENDING', 'IN_REVIEW')`,
    );
    return counts;
  }

  async list(
    status = '',
    search = '',
    page = 1,
    { from = '', to = '', order = 'desc' }: { from?: string; to?: string; order?: string } = {},
  ) {
    if (
      !['', 'PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED'].includes(status) ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 1000000
    ) {
      throw new BadRequestException('Revisa el estado o la página.');
    }
    for (const day of [from, to]) {
      if (
        day !== '' &&
        (typeof day !== 'string' ||
          !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) ||
          !isISO8601(day, { strict: true }))
      ) {
        throw new BadRequestException('Revisa la fecha de solicitud.');
      }
    }
    if (from && to && from > to) throw new BadRequestException('La fecha inicial no puede superar la final.');
    if (order !== 'asc' && order !== 'desc') throw new BadRequestException('Orden de fecha inválido.');
    const direction = order === 'asc' ? 'ASC' : 'DESC';
    const args = [status, field(search, 'Búsqueda', 0, 150), from || null, to || null];
    const filter = `WHERE ($1='' OR status=$1)
      AND ($3::date IS NULL OR created_at >= ($3::date::timestamp AT TIME ZONE 'America/Bogota'))
      AND ($4::date IS NULL OR created_at < (($4::date + 1)::timestamp AT TIME ZONE 'America/Bogota'))
      AND ($2='' OR
      strpos(lower(concat_ws(' ', request_number, subject, applicant->>'name', applicant->>'document')), lower($2)) > 0)`;
    // Un solo corte de datos para el total y las filas. Consultar el QR solo para la página visible.
    const [result] = await this.db.query(
      `WITH page_rows AS (
         SELECT ${summary}, verification_token, issued_at FROM ${requests} ${filter}
         ORDER BY created_at ${direction}, id LIMIT $5 OFFSET $6
       )
       SELECT (SELECT count(*)::int FROM ${requests} ${filter}) AS total,
              COALESCE(json_agg(item ORDER BY item.created_at ${direction}, item.id), '[]') AS items
       FROM (SELECT ${summary}, ${stats} FROM page_rows r) item`,
      [...args, requestPageSize, (page - 1) * requestPageSize],
    );
    return { items: result.items, total: result.total, pageSize: requestPageSize };
  }

  async get(id: string) {
    const [row] = await this.db.query(`SELECT ${details}, ${stats} FROM ${requests} r WHERE id=$1`, [id]);
    if (!row) throw new NotFoundException('Solicitud no encontrada.');
    const letterhead = ['PENDING', 'IN_REVIEW'].includes(row.status)
      ? await this.pdf.additionalLetterheadInfo(row.applicant.templateType)
      : undefined;
    return { ...row, templates, variables: variables(row), letterhead };
  }

  async verify(token: unknown) {
    if (typeof token !== 'string' || !isUUID(token, '4')) return { valid: false };
    const [issued] = await this.db.query(
      `WITH issued AS (
      SELECT id, request_number, issued_at FROM ${requests}
      WHERE verification_token=$1 AND status='APPROVED' AND pdf IS NOT NULL
    ), logged AS (
      INSERT INTO ${verifications}(request_id) SELECT id FROM issued RETURNING request_id
    ) SELECT request_number, issued_at FROM issued JOIN logged ON logged.request_id=issued.id`,
      [token],
    );
    return issued
      ? { valid: true, request_number: issued.request_number, issued_at: issued.issued_at }
      : { valid: false };
  }

  async verificationLog(id: string, page = 1) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000)
      throw new BadRequestException('Página inválida.');
    const [log] = await this.db.query(
      `SELECT ${stats},
      ARRAY(SELECT verified_at FROM ${verifications} v WHERE v.request_id=r.id ORDER BY verified_at DESC,id DESC LIMIT 10 OFFSET $2) AS visits
      FROM ${requests} r WHERE id=$1 AND verification_token IS NOT NULL AND status='APPROVED'`,
      [id, (page - 1) * 10],
    );
    if (!log) throw new NotFoundException('El certificado no tiene QR.');
    return log;
  }

  async download(id: string): Promise<{ pdf: Buffer; request_number: string }> {
    const [file] = await this.db.query(
      `SELECT pdf, request_number FROM ${requests} WHERE id=$1 AND status='APPROVED'`,
      [id],
    );
    if (!file) throw new NotFoundException('No hay un certificado aprobado.');
    return file;
  }

  private async editable(id: string, version: number): Promise<AdditionalRequest> {
    // Validar la versión antes de consultar el membrete o generar el PDF.
    const [row] = await this.db.query(`SELECT ${summary}, draft FROM ${requests} WHERE id=$1`, [id]);
    if (!row) throw new NotFoundException('Solicitud no encontrada.');
    if (row.version !== version || !['PENDING', 'IN_REVIEW'].includes(row.status))
      throw new ConflictException(changed);
    return row;
  }

  async preview(id: string, input: Action) {
    const row = await this.editable(id, input?.version);
    const draft = readDraft(input.draft, 'preview');
    const buffer = await this.pdf.generateAdditionalPdf(renderDocument(row, draft, true));
    return { base64: buffer.toString('base64') };
  }

  async save(id: string, input: Action, actor: Actor) {
    const row = await this.editable(id, input?.version);
    const draft = readDraft(input.draft);
    const [saved] = await this.db.query(
      `WITH saved AS (UPDATE ${requests} SET draft=$3, status='IN_REVIEW',
         version=version+1, updated_at=now(), history=history || $4::jsonb
       WHERE id=$1 AND version=$2 RETURNING ${summary}) SELECT * FROM saved`,
      [id, row.version, draft, trace('IN_REVIEW', actor, versionDetails(row.version + 1, draft, row.draft))],
    );
    if (!saved) throw new ConflictException(changed);
    // Solo el primer guardado que ganó el control de versión cambia el estado.
    if (row.status === 'PENDING') {
      const receipt = await this.mail.inReview(saved);
      await this.recordNotice(saved, 'REVIEW_NOTICE', { receipt });
    }
    return this.get(id);
  }

  async decide(id: string, input: Action, actor: Actor, approve: boolean, origin?: string) {
    const row = await this.editable(id, input?.version);
    const status = approve ? 'APPROVED' : 'REJECTED';
    const reason = approve ? null : field(input.reason, 'Motivo del rechazo', 10, 2000);
    const draft = approve ? readDraft(input.draft) : row.draft;
    const document = approve && draft ? renderDocument(row, draft, false) : null;
    const token = document?.qr ? randomUUID() : null;
    const pdf = document
      ? await this.pdf.generateAdditionalPdf({
          ...document,
          qrUrl: token ? verificationUrl(origin, token) : undefined,
        })
      : null;
    // La versión impide emitir dos decisiones simultáneas. Conservar el PDF
    // exacto antes de enviar para que un reintento nunca lo regenere.
    const [saved] = await this.db.query(
      `WITH decided AS (UPDATE ${requests} SET status=$3, draft=$4, reason=$5, pdf=$6,
         verification_token=$8,issued_at=CASE WHEN $3='APPROVED' THEN now() END,
         delivery='SENDING', version=version+1, updated_at=now(), history=history || $7::jsonb
       WHERE id=$1 AND version=$2 RETURNING ${summary}, reason) SELECT * FROM decided`,
      [
        id,
        row.version,
        status,
        draft,
        reason,
        pdf,
        trace(status, actor, { reason, ...versionDetails(row.version + 1, draft, row.draft) }),
        token,
      ],
    );
    if (!saved) throw new ConflictException(changed);
    return this.deliver(saved, pdf, actor);
  }

  async resend(id: string, version: number, actor: Actor) {
    if (!Number.isSafeInteger(version)) throw new BadRequestException('Versión inválida.');
    const [saved] = await this.db.query(
      `WITH claimed AS (UPDATE ${requests} SET delivery='SENDING',
         version=version+1, updated_at=now(), history=history || $3::jsonb
       WHERE id=$1 AND version=$2 AND status IN ('APPROVED','REJECTED')
         AND (delivery <> 'SENDING' OR updated_at < now() - interval '2 minutes')
       RETURNING ${summary}, reason, pdf) SELECT * FROM claimed`,
      [id, version, trace('RESEND', actor)],
    );
    if (!saved) throw new ConflictException(changed);
    return this.deliver(saved, saved.pdf, actor);
  }

  private async deliver(row: AdditionalRequest, pdf: Buffer | null, actor: Actor) {
    const result = await this.mail.decision(row, pdf);
    await this.db.query(
      `UPDATE ${requests} SET delivery=$3, history=history || $4::jsonb, updated_at=now()
       WHERE id=$1 AND version=$2`,
      [row.id, row.version, result, trace(result, actor)],
    );
    return this.get(row.id);
  }
}
