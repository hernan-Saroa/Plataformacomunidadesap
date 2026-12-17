import { ConflictException, HttpException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { auditResponse, type ResponseEvidence, type ReviewState } from './trace-evidence';

type Channel = 'publico' | 'autenticado';
type Access = 'listar' | 'detalle' | 'revisar' | 'accesos' | 'denegado';
type PageOptions = { pagina: number; canal?: Channel; revision?: ReviewState; alerta?: boolean; documento?: string };
type TraceReply = { contenido: string; metadatos: Record<string, unknown>; evidencia?: ResponseEvidence };

const size = 20;
const hasPassage = "jsonb_typeof(source->'extracto') = 'string' AND (source->>'extracto') ~ '[^[:space:]]'";
const summary = `id, created_at AS fecha, channel AS canal, engine AS motor, outcome AS resultado,
  jsonb_array_length(sources) AS "cantidadFuentes", (question IS NOT NULL) AS "conTexto",
  (SELECT count(*)::int FROM jsonb_array_elements(sources) AS source WHERE ${hasPassage}) AS "cantidadPasajes",
  sources->0->>'titulo' AS "documentoPrincipal",
  checks->>'estado' AS verificacion, review AS revision, revision AS version`;
const detail = `${summary}, expires_at AS "venceEn", user_id AS "usuarioId",
  question AS pregunta, answer AS respuesta, sources AS fuentes, checks->'alertas' AS alertas,
  reviewed_at AS "revisadoEn", reviewed_by AS "revisadoPor"`;

function paginated<T>(rows: T[]) {
  return { registros: rows.slice(0, size), hayMas: rows.length > size };
}

@Injectable()
export class ChatbotTraceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatbotTraceService.name);
  private cleanup?: ReturnType<typeof setInterval>;
  private schema?: { available: boolean; expires: number };
  private checking?: Promise<boolean>;

  constructor(@InjectDataSource() private readonly db: DataSource, private readonly config: ConfigService) {}

  onModuleInit() {
    if (this.config.get('CHATBOT_DIAGNOSTIC_MODE') === 'true') return;
    const purge = () => void this.purge().catch(() => this.logger.warn('No fue posible depurar las trazas vencidas.'));
    purge();
    this.cleanup = setInterval(purge, 3_600_000);
    this.cleanup.unref();
  }

  onModuleDestroy() {
    if (this.cleanup) clearInterval(this.cleanup);
  }

  private async purge() {
    if (!(await this.isReady())) return;
    await this.db.query('DELETE FROM chatbot.consultation_trace WHERE expires_at <= CURRENT_TIMESTAMP');
    await this.db.query('DELETE FROM chatbot.trace_access WHERE expires_at <= CURRENT_TIMESTAMP');
  }

  async isReady() {
    if (this.schema && Date.now() < this.schema.expires) return this.schema.available;
    if (!this.checking) {
      this.checking = this.db.query(
        "SELECT to_regclass('chatbot.consultation_trace') IS NOT NULL AND to_regclass('chatbot.trace_access') IS NOT NULL AS ready",
      ).then(([row]) => {
        const available = row?.ready === true;
        this.schema = { available, expires: Date.now() + (available ? 60_000 : 5000) };
        return available;
      }).finally(() => { this.checking = undefined; });
    }
    return this.checking;
  }

  async record(question: string, reply: TraceReply, channel: Channel, consent: boolean, actorId?: string, manager?: EntityManager) {
    // El llamador transaccional comprueba el esquema antes de abrir la transacción.
    if (!manager) await this.ensureReady();
    const days = Number(this.config.get('CHATBOT_TRACE_RETENTION_DAYS'));
    const retention = Number.isInteger(days) && days >= 1 && days <= 30 ? days : 30;
    const row = auditResponse(question, reply.contenido, reply.metadatos, reply.evidencia, consent);
    try {
      const [saved] = await (manager ?? this.db).query(
        `INSERT INTO chatbot.consultation_trace
          (expires_at, channel, user_id, question, answer, consent_version, engine, outcome, sources, checks)
         VALUES (CURRENT_TIMESTAMP + $1::integer * INTERVAL '1 day', $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
         RETURNING id`,
        [retention, channel, channel === 'autenticado' && row.consent ? actorId ?? null : null,
          row.question, row.answer, row.consent, row.engine, row.outcome, JSON.stringify(row.sources), JSON.stringify(row.checks)],
      );
      return row.consent ? (saved?.id as string | undefined) : undefined;
    } catch {
      this.logger.warn('No se pudo guardar un registro de trazabilidad.');
      throw new ServiceUnavailableException('No se pudo registrar la consulta. Intenta nuevamente.');
    }
  }

  private log(manager: EntityManager | DataSource, actor: string, action: Access, id?: string, result?: string) {
    return manager.query('INSERT INTO chatbot.trace_access (actor_id, action, trace_id, result) VALUES ($1, $2, $3, $4)',
      [actor, action, id ?? null, result ?? null]);
  }

  async denied(actor: string) {
    try {
      if (await this.isReady()) await this.log(this.db, actor, 'denegado');
    } catch {
      this.logger.warn('No se pudo registrar un intento de acceso a la trazabilidad.');
    }
  }

  async ensureReady() {
    const ready = await this.isReady().catch(() => false);
    if (!ready) throw new ServiceUnavailableException('La trazabilidad del chatbot todavía no está disponible.');
  }

  private async audited<T>(operation: (manager: EntityManager) => Promise<T>) {
    await this.ensureReady();
    try {
      return await this.db.transaction(operation);
    } catch (failure) {
      if (failure instanceof HttpException) throw failure;
      throw new ServiceUnavailableException('La operación de trazabilidad no está disponible temporalmente.');
    }
  }

  async list(actor: string, options: PageOptions) {
    return this.audited(async manager => {
      const rows = await manager.query(
        `SELECT ${summary} FROM chatbot.consultation_trace
          WHERE expires_at > CURRENT_TIMESTAMP
            AND ($1::text IS NULL OR channel = $1)
            AND ($2::text IS NULL OR review = $2)
            AND ($3::boolean IS NOT TRUE OR checks->>'estado' = 'alerta')
            AND ($4::text IS NULL OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(sources) AS source
               WHERE strpos(
                 translate(lower(COALESCE(source->>'codigo', '') || ' ' || COALESCE(source->>'titulo', '')), 'áéíóúü', 'aeiouu'),
                 translate(lower($4), 'áéíóúü', 'aeiouu')
               ) > 0
            ))
          ORDER BY created_at DESC, id DESC LIMIT $5 OFFSET $6`,
        [options.canal ?? null, options.revision ?? null, options.alerta === true, options.documento || null, size + 1, (options.pagina - 1) * size],
      );
      await this.log(manager, actor, 'listar');
      return paginated(rows);
    });
  }

  async get(actor: string, id: string) {
    return this.audited(async manager => {
      const [row] = await manager.query(
        `SELECT ${detail} FROM chatbot.consultation_trace WHERE id = $1 AND expires_at > CURRENT_TIMESTAMP`, [id],
      );
      if (!row) throw new NotFoundException('El registro no está disponible.');
      await this.log(manager, actor, 'detalle', id);
      return row;
    });
  }

  async review(actor: string, id: string, version: number, decision: ReviewState) {
    return this.audited(async manager => {
      const [current] = await manager.query(
        `SELECT revision, (question IS NOT NULL AND answer ~ '[^[:space:]]' AND EXISTS (
             SELECT 1 FROM jsonb_array_elements(sources) AS source WHERE ${hasPassage}
           )) AS "puedeComparar"
           FROM chatbot.consultation_trace WHERE id = $1 AND expires_at > CURRENT_TIMESTAMP FOR UPDATE`, [id],
      );
      if (!current) throw new NotFoundException('El registro no está disponible.');
      if (current.revision !== version) throw new ConflictException('Otra persona actualizó la revisión. Carga de nuevo el registro.');
      if (!current.puedeComparar && (decision === 'respaldada' || decision === 'inconsistente')) {
        throw new UnprocessableEntityException('Se necesita el texto de la respuesta y al menos un pasaje documental para emitir ese dictamen.');
      }
      const [row] = await manager.query(
        `WITH reviewed AS (
           UPDATE chatbot.consultation_trace
              SET review = $2, revision = revision + 1, reviewed_at = CURRENT_TIMESTAMP, reviewed_by = $3
            WHERE id = $1 RETURNING *
         )
         SELECT ${detail} FROM reviewed`, [id, decision, actor],
      );
      await this.log(manager, actor, 'revisar', id, decision);
      return row;
    });
  }

  async access(actor: string, page: number, through?: string) {
    return this.audited(async manager => {
      // Leer la bitácora también genera un acceso. El límite mantiene estables las páginas.
      const cutoff = through ?? (await manager.query('SELECT COALESCE(MAX(id), 0)::text AS id FROM chatbot.trace_access'))[0].id;
      const rows = await manager.query(
        `SELECT id::text, created_at AS fecha, actor_id AS "actorId", trace_id AS "registroId", action AS accion, result AS resultado
           FROM chatbot.trace_access WHERE expires_at > CURRENT_TIMESTAMP
            AND trace_access.id <= LEAST($3::numeric, 9223372036854775807)::bigint
          ORDER BY created_at DESC, trace_access.id DESC LIMIT $1 OFFSET $2`, [size + 1, (page - 1) * size, cutoff],
      );
      await this.log(manager, actor, 'accesos');
      return { ...paginated(rows), corte: cutoff };
    });
  }
}
