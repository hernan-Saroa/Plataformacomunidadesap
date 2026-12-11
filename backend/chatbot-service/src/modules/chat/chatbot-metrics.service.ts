import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { interpretQuery } from './query-language';

export const metricsPeriods = [7, 30, 90] as const;
export const metricsChannels = ['todos', 'temporal', 'historial'] as const;
export type MetricsChannel = typeof metricsChannels[number];
type Metadata = Record<string, unknown>;
type Split = { id: string; nombre: string; total: number };
const byVolume = (a: Split, b: Split) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es');

// Las etiquetas son institucionales. El texto de la persona nunca sale en un reporte.
const topics = [
  { id: 'viaticos', name: 'Solicitud o legalización de viáticos', category: 'Gestión financiera', pattern: /\b(?:viatic\w*|gastos de viaje|comision de servicios)\b/ },
  { id: 'laboral', name: 'Certificados y constancias laborales', category: 'Talento humano', pattern: /\b(?:cetil|(?:certific\w*|constancia\w*) (?:de trabajo|laboral\w*))\b/ },
  { id: 'titulos', name: 'Verificación de títulos y certificados académicos', category: 'Gestión académica', pattern: /\b(?:titulos?|diplomas?|graduad\w*|certific\w* (?:de grado|academic\w*))\b/ },
  { id: 'pta', name: 'Plan de Trabajo Académico (PTA)', category: 'Gestión académica', pattern: /\b(?:pta|plan de trabajo academico)\b/ },
  { id: 'programacion', name: 'Horarios y programación académica', category: 'Gestión académica', pattern: /\b(?:franjas horarias|programacion academica|horarios?|aulas?)\b/ },
  { id: 'acceso', name: 'Ingreso y recuperación de acceso', category: 'Plataforma', pattern: /\b(?:inicio de sesion|sesion|login|contrasena\w*|recuperar .*acceso|soporte tecnologic\w*)\b/ },
  { id: 'pqrs', name: 'Radicación y atención a la ciudadanía', category: 'Atención a la ciudadanía', pattern: /\b(?:pqrs\w*|quejas?|atencion a la ciudadania|radica\w*)\b/ },
  { id: 'contratacion', name: 'Contratación y adquisiciones', category: 'Contratación', pattern: /\b(?:contrat\w*|adquisicion\w*|compras?|licitacion\w*)\b/ },
  { id: 'personal', name: 'Gestiones de talento humano', category: 'Talento humano', pattern: /\b(?:talento humano|nomina|vacaciones|incapacidades|licencias laborales|vinculacion)\b/ },
  { id: 'finanzas', name: 'Pagos y ejecución presupuestal', category: 'Gestión financiera', pattern: /\b(?:presupuest\w*|financ\w*|contabil\w*|tesoreria|pagos?)\b/ },
  { id: 'control', name: 'Gestión de calidad, auditoría y control', category: 'Calidad y control', pattern: /\b(?:auditor\w*|hallazgos?|control interno|mipg|meci|calidad|riesgos)\b/ },
  { id: 'documentos', name: 'Consulta de documentos institucionales', category: 'Gestión documental', pattern: /\b(?:isolucion|document\w*|manual\w*|formatos?|procedimient\w*|protocolos?|[a-z]{2,5}-[a-z]{1,5}-[0-9]{2,5})\b/ },
];
const other = { id: 'otros', name: 'Otras consultas', category: 'Sin clasificar' };
const topicKeys = topics.map(({ id }) => id);
const sqlPatterns = topics.map(({ pattern }) => pattern.source.replaceAll('\\b', '\\y'));
const outcomeNames = {
  verificada: 'Respuesta respaldada',
  vacio: 'Vacío documental',
  indisponible: 'Fuente no disponible',
  alcance: 'Fuera de alcance o restringida',
  aclaracion: 'Requiere aclaración',
  orientacion: 'Orientación o resultado sin clasificar',
} as const;
type Outcome = keyof typeof outcomeNames;
type Breakdown = { total: number; respaldadas: number; vacios: number; indisponibles: number };
const emptyBreakdown = (): Breakdown => ({ total: 0, respaldadas: 0, vacios: 0, indisponibles: 0 });

function tally(target: Breakdown, outcome: Outcome, count: number) {
  target.total += count;
  if (outcome === 'verificada') target.respaldadas += count;
  if (outcome === 'vacio') target.vacios += count;
  if (outcome === 'indisponible') target.indisponibles += count;
}

function tallyGroup(groups: Map<string, Breakdown>, key: string, outcome: Outcome, count: number) {
  const values = groups.get(key) ?? emptyBreakdown();
  tally(values, outcome, count);
  groups.set(key, values);
}
const verifiedMotors = ['ollama-isolucion', 'isolucion-lectura-rapida'];
const unavailable = ['no_disponible', 'ocupada', 'tiempo_agotado'];
const missing = ['sin_coincidencias', 'solo_metadatos'];
const zone = 'America/Bogota';
const dayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const voteAudience = 'esap-chatbot-usage-vote';

export function usageOutcome(metadata: Metadata): Outcome {
  const source = String(metadata.estado_fuente ?? '');
  if (missing.includes(source)) return 'vacio';
  if (unavailable.includes(source)) return 'indisponible';
  const motor = String(metadata.motor ?? '');
  if (motor === 'politica-institucional') return metadata.motivo === 'aclaracion' ? 'aclaracion' : 'alcance';
  if (motor === 'plataforma-verificada' || (source === 'consultada' && verifiedMotors.includes(motor))) return 'verificada';
  return 'orientacion';
}

function addDays(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

type UsageRow = { day: string; topic: string; outcome: Outcome; channel: 'historial' | 'temporal'; total: string };
const publicSql = "SELECT to_char(day, 'YYYY-MM-DD') AS day, topic, outcome, 'temporal' AS channel, total FROM chatbot.usage_daily WHERE day BETWEEN $1::date AND $2::date";
const historySql = String.raw`
  WITH ordered AS (
    SELECT m.created_at, m.rol, m.contenido,
           lead(m.rol) OVER chronological AS next_role,
           lead(m.created_at) OVER chronological AS next_at,
           lead(m.metadatos) OVER chronological AS metadata
      FROM chatbot.mensaje m
      JOIN chatbot.conversacion c ON c.id = m.conversacion_id AND c.is_activo = true
     WHERE m.created_at >= ($1::date::timestamp AT TIME ZONE 'America/Bogota')
       AND m.created_at < (($2::date + 2)::timestamp AT TIME ZONE 'America/Bogota')
       AND m.rol IN ('user', 'assistant')
    WINDOW chronological AS (PARTITION BY m.conversacion_id ORDER BY m.created_at, m.id)
  ), classified AS (
    SELECT (created_at AT TIME ZONE 'America/Bogota')::date AS day,
           COALESCE(topic.id, 'otros') AS topic,
           CASE
             WHEN next_role IS DISTINCT FROM 'assistant' OR next_at <= created_at THEN 'orientacion'
             WHEN metadata->>'estado_fuente' = ANY($5::text[]) THEN 'vacio'
             WHEN metadata->>'estado_fuente' = ANY($6::text[]) THEN 'indisponible'
             WHEN metadata->>'motor' = 'politica-institucional' THEN
               CASE WHEN metadata->>'motivo' = 'aclaracion' THEN 'aclaracion' ELSE 'alcance' END
             WHEN metadata->>'motor' = 'plataforma-verificada'
               OR (metadata->>'estado_fuente' = 'consultada' AND metadata->>'motor' = ANY($7::text[])) THEN 'verificada'
             ELSE 'orientacion'
           END AS outcome
      FROM ordered
      LEFT JOIN LATERAL (
        SELECT id
          FROM unnest($3::text[], $4::text[]) WITH ORDINALITY AS known(id, pattern, priority)
         WHERE translate(lower(contenido), 'áéíóúü', 'aeiouu') ~ pattern
         ORDER BY priority LIMIT 1
      ) AS topic ON true
     WHERE rol = 'user' AND created_at < (($2::date + 1)::timestamp AT TIME ZONE 'America/Bogota')
  )
  SELECT to_char(day, 'YYYY-MM-DD') AS day, topic, outcome, 'historial' AS channel, count(*) AS total
    FROM classified GROUP BY day, topic, outcome`;

@Injectable()
export class ChatbotMetricsService {
  private readonly logger = new Logger(ChatbotMetricsService.name);
  private warnedAt = 0;
  private readonly pending = new Map<string, { day: string; topic: string; outcome: Outcome; total: number }>();
  private flushing = false;

  constructor(@InjectDataSource() private readonly db: DataSource, private readonly jwt: JwtService) {}

  record(question: string, metadata: Metadata, canVote: boolean): string | undefined {
    const day = dayFormatter.format(new Date());
    const normalized = interpretQuery(question);
    const topic = topics.find(({ pattern }) => pattern.test(normalized)) ?? other;
    const outcome = usageOutcome(metadata);
    const key = `${day}:${topic.id}:${outcome}`;
    const previous = this.pending.get(key);
    if (previous) previous.total += 1;
    else this.pending.set(key, { day, topic: topic.id, outcome, total: 1 });
    void this.flush();
    const secret = process.env.JWT_SECRET;
    if (!canVote || !secret?.trim()) return undefined;
    return this.jwt.sign({ day }, { secret, audience: voteAudience, jwtid: randomUUID(), expiresIn: '24h', algorithm: 'HS256' });
  }

  private async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      // Se conserva una sola escritura en vuelo y se agrupa por clave durante picos de uso.
      while (this.pending.size) {
        const rows = [...this.pending.values()];
        this.pending.clear();
        await this.writeCounts(JSON.stringify(rows));
      }
    } catch {
      if (Date.now() - this.warnedAt >= 60_000) {
        this.warnedAt = Date.now();
        this.logger.warn('La captura de métricas del chatbot no está disponible.');
      }
    } finally {
      this.flushing = false;
    }
  }

  private async writeCounts(rows: string) {
    const sql = `INSERT INTO chatbot.usage_daily (day, topic, outcome, total)
                 SELECT day, topic, outcome, total
                   FROM jsonb_to_recordset($1::jsonb) AS counts(day date, topic text, outcome text, total bigint)
                  ORDER BY day, topic, outcome
                 ON CONFLICT (day, topic, outcome) DO UPDATE SET total = chatbot.usage_daily.total + EXCLUDED.total`;
    const retryDelays = [40, 120];
    for (const retryDelay of retryDelays) {
      try {
        await this.db.query(sql, [rows]);
        return;
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        // PostgreSQL confirmó que abortó la escritura. No repetir si pudo haber aplicado el lote.
        if (code !== '40P01' && code !== '40001') throw error;
        await delay(retryDelay);
      }
    }
    await this.db.query(sql, [rows]);
  }

  async vote(token: string, correct: boolean) {
    const secret = process.env.JWT_SECRET;
    if (!secret?.trim()) throw new ServiceUnavailableException('La valoración no está disponible.');
    let vote: { jti: string; day: string };
    try {
      vote = await this.jwt.verifyAsync(token, { secret, algorithms: ['HS256'], audience: voteAudience });
      if (!vote.jti || !/^\d{4}-\d{2}-\d{2}$/.test(vote.day)) throw new Error('INVALID_VOTE');
    } catch {
      throw new BadRequestException('La valoración ya no está disponible para esta respuesta.');
    }
    await this.db.query(
      'INSERT INTO chatbot.usage_vote (response_id, day, correct) VALUES ($1, $2, $3) ON CONFLICT (response_id) DO NOTHING',
      [vote.jti, vote.day, correct],
    );
    return { registrado: true as const };
  }

  async getReport(period: typeof metricsPeriods[number], channel: MetricsChannel) {
    const until = dayFormatter.format(new Date());
    const since = addDays(until, 1 - period);
    const previousSince = addDays(since, -period);
    const previousUntil = addDays(since, -1);
    const range = [previousSince, until];
    const empty = Promise.resolve([]);
    let captured: UsageRow[], historical: UsageRow[], votes: { total: string; correct: string }[];
    try {
      [captured, historical, votes] = await Promise.all([
        channel === 'historial' ? empty : this.db.query(publicSql, range),
        channel === 'temporal' ? empty : this.db.query(historySql, [...range, topicKeys, sqlPatterns, missing, unavailable, verifiedMotors]),
        channel === 'historial' ? empty : this.db.query(
          'SELECT count(*) AS total, count(*) FILTER (WHERE correct) AS correct FROM chatbot.usage_vote WHERE day BETWEEN $1::date AND $2::date',
          [since, until],
        ),
      ]);
    } catch {
      throw new ServiceUnavailableException('Las métricas del chatbot no están disponibles temporalmente.');
    }

    const series = new Map(Array.from({ length: period }, (_, index) => [addDays(since, index), emptyBreakdown()]));
    const byTopic = new Map<string, Breakdown>();
    const byCategory = new Map<string, Breakdown>();
    const outcomes = new Map(Object.keys(outcomeNames).map(id => [id, 0]));
    const channels = { temporal: 0, historial: 0 };
    const previous = emptyBreakdown();
    for (const row of [...captured, ...historical]) {
      const total = Number(row.total);
      if (row.day < since) {
        tally(previous, row.outcome, total);
        continue;
      }
      const topic = topics.find(({ id }) => id === row.topic) ?? other;
      tallyGroup(series, row.day, row.outcome, total);
      tallyGroup(byTopic, topic.id, row.outcome, total);
      tallyGroup(byCategory, topic.category, row.outcome, total);
      outcomes.set(row.outcome, (outcomes.get(row.outcome) ?? 0) + total);
      channels[row.channel] += total;
    }
    const topicName = (key: string) => topics.find(({ id }) => id === key)?.name ?? other.name;
    const detail = (values: Map<string, Breakdown>, name: (key: string) => string = key => key) =>
      Array.from(values, ([id, counts]) => ({ id, nombre: name(id), ...counts })).sort(byVolume);
    const topicDetail = detail(byTopic, topicName);
    return {
      desde: since, hasta: until, canal: channel,
      total: channels.temporal + channels.historial, canales: channels,
      verificadas: outcomes.get('verificada') ?? 0, vacios: outcomes.get('vacio') ?? 0,
      valoraciones: Number(votes[0]?.total ?? 0), correctas: Number(votes[0]?.correct ?? 0),
      comparacion: { desde: previousSince, hasta: previousUntil, ...previous },
      serie: Array.from(series, ([fecha, counts]) => ({ fecha, ...counts })),
      consultas: topicDetail,
      categorias: detail(byCategory),
      vaciosPorTema: topicDetail.filter(row => row.vacios > 0)
        .map(({ id, nombre, vacios }) => ({ id, nombre, total: vacios })).sort(byVolume),
      resultados: Array.from(outcomes, ([id, total]) => ({ id, nombre: outcomeNames[id as Outcome], total })).sort(byVolume),
    };
  }
}
