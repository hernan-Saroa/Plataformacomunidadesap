import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type * as Sql from 'mssql';
import { identifier, isolucionConfig, IsolucionConfig, IsolucionError } from './isolucion.config';
import { searchTermVariants } from '../chat/query-language';
import { catalogProbes, evidenceTerms, searchTerms } from './document-query';
import { boundedPassage, relevantSources } from '../knowledge/evidence-policy';

export { searchTerms } from './document-query';

export const ISOLUCION_SQL = Symbol('ISOLUCION_SQL');
// mssql 12.7 admite timeout por petición; @types/mssql aún declara un solo argumento.
type TimedRequestConstructor = new (pool: Sql.ConnectionPool, overrides: { requestTimeout: number }) => Sql.Request;
export interface DocumentSource {
  id: string; titulo: string; extracto: string; version?: string; url?: string;
  verifiedUrl?: string;
  sessionUrl?: string;
  codigo?: string; proceso?: string; contenidoDisponible?: boolean;
}

export function safeDocumentUrl(value: unknown, base?: string, pathPrefix = ''): string | undefined {
  try {
    const raw = String(value ?? '').trim();
    if (!raw || /^[\/\\]{2}/.test(raw)) return undefined;
    const url = new URL(raw, base || undefined);
    if (pathPrefix && !/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
      if (!pathPrefix.startsWith('/') || pathPrefix.includes('..') || /[?#]/.test(pathPrefix)) return undefined;
      if (!url.pathname.startsWith(pathPrefix.replace(/\/$/, '') + '/')) url.pathname = pathPrefix.replace(/\/$/, '') + url.pathname;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined;
    return url.href;
  } catch { return undefined; }
}

@Injectable()
export class IsolucionService implements OnModuleDestroy {
  private pool?: Sql.ConnectionPool;
  private connecting?: Promise<Sql.ConnectionPool>;
  private retryAfter = 0;

  constructor(private readonly config: ConfigService, @Inject(ISOLUCION_SQL) private readonly sql: typeof Sql) {}

  isSearchEnabled(): boolean {
    // La integración desactivada no debe afectar el chat por configuración incompleta.
    return this.config.get('CHATBOT_ISOLUCION_ENABLED') === 'true'
      && this.config.get('CHATBOT_ISOLUCION_SEARCH_ENABLED') === 'true';
  }

  isPublicSearchEnabled(): boolean {
    return this.isSearchEnabled() && this.config.get('CHATBOT_ISOLUCION_PUBLIC_ENABLED') === 'true';
  }

  private getReadyConfig(): IsolucionConfig {
    const config = isolucionConfig(this.config);
    if (!config.enabled) throw new IsolucionError('DISABLED');
    if (!config.server || !config.database || !config.user || !config.password) throw new IsolucionError('MISSING_CONFIG');
    return config;
  }

  private async getPool(config: IsolucionConfig): Promise<Sql.ConnectionPool> {
    if (this.pool?.connected) return this.pool;
    if (this.connecting) return this.connecting;
    if (Date.now() < this.retryAfter) throw new IsolucionError('CONNECTION_UNAVAILABLE');
    const pool = new this.sql.ConnectionPool({
      server: config.server, port: config.port, database: config.database,
      user: config.user, password: config.password,
      connectionTimeout: 5000, requestTimeout: 2500,
      pool: { min: 0, max: 2, idleTimeoutMillis: 30000, acquireTimeoutMillis: 5000 },
      options: {
        encrypt: config.encrypt, trustServerCertificate: config.trustServerCertificate,
        readOnlyIntent: true, appName: 'ESAP-chatbot-Isolucion',
      },
    });
    // El driver emite eventos además de rechazar las promesas; no divulgar mensajes SQL.
    pool.on('error', () => { this.retryAfter = Date.now() + 30000; });
    this.connecting = (async () => {
      try { this.pool = await pool.connect(); return this.pool; }
      catch (error) {
        this.retryAfter = Date.now() + 30000;
        await pool.close().catch(() => undefined);
        throw this.safeError(error);
      } finally { this.connecting = undefined; }
    })();
    return this.connecting;
  }

  private safeError(error: unknown): IsolucionError {
    if (error instanceof IsolucionError) return error;
    const code = (error as { code?: string })?.code;
    if (code === 'ELOGIN') return new IsolucionError('AUTHENTICATION_FAILED');
    if (code === 'ETIMEOUT') return new IsolucionError('TIMEOUT');
    if (code === 'ESOCKET' || code === 'ECONNCLOSED') return new IsolucionError('CONNECTION_UNAVAILABLE');
    return new IsolucionError('QUERY_FAILED');
  }

  private request(pool: Sql.ConnectionPool, deadline: number): Sql.Request {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new IsolucionError('TIMEOUT');
    const Request = this.sql.Request as unknown as TimedRequestConstructor;
    return new Request(pool, { requestTimeout: Math.min(2500, remaining) });
  }

  private async inspect(pool: Sql.ConnectionPool, config: IsolucionConfig, deadline: number) {
    const views = await this.request(pool, deadline)
      .input('view', this.sql.NVarChar(128), config.view)
      .input('schema', this.sql.NVarChar(128), config.schema || null)
      .query(`SELECT SCHEMA_NAME(v.schema_id) AS esquema, v.name AS vista,
        HAS_PERMS_BY_NAME(QUOTENAME(SCHEMA_NAME(v.schema_id)) + N'.' + QUOTENAME(v.name), N'OBJECT', N'SELECT') AS puede_consultar
        FROM sys.views v WHERE v.name = @view AND (@schema IS NULL OR SCHEMA_NAME(v.schema_id) = @schema)`);
    if (!views.recordset.length) throw new IsolucionError('VIEW_NOT_VISIBLE');
    if (views.recordset.length !== 1) throw new IsolucionError('AMBIGUOUS_SCHEMA');
    const view = views.recordset[0];
    if (Number(view.puede_consultar) !== 1) throw new IsolucionError('SELECT_NOT_ALLOWED');
    const qualifiedView = `${identifier(view.esquema)}.${identifier(view.vista)}`;
    const columns = await this.request(pool, deadline)
      .input('view', this.sql.NVarChar(128), view.vista)
      .input('schema', this.sql.NVarChar(128), view.esquema)
      .query(`SELECT c.name AS columna, t.name AS tipo, c.is_nullable AS admite_nulos
        FROM sys.views v JOIN sys.columns c ON c.object_id = v.object_id
        JOIN sys.types t ON t.user_type_id = c.user_type_id
        WHERE v.name = @view AND SCHEMA_NAME(v.schema_id) = @schema ORDER BY c.column_id`);
    // Verifica acceso real sin leer filas documentales ni asumir un esquema dbo.
    await this.request(pool, deadline).query(`SELECT TOP (0) * FROM ${qualifiedView}`);
    return { esquema: view.esquema as string, vista: view.vista as string, qualifiedView, columnas: columns.recordset };
  }

  private validateMapping(config: IsolucionConfig, columns: { columna: string }[]): void {
    if (!config.columns.id || !config.columns.title || !config.columns.text
      || !config.columns.allowed || !config.allowedValue) throw new IsolucionError('MAPPING_REQUIRED');
    if (config.allowedValue.length > 512) throw new IsolucionError('INVALID_MAPPING');
    const names = new Set(columns.map((column) => column.columna));
    for (const column of [...Object.values(config.columns), ...config.extraTextColumns, config.publicColumn].filter(Boolean)) {
      identifier(column);
      if (!names.has(column)) throw new IsolucionError('INVALID_MAPPING');
    }
  }

  async diagnostic() {
    try {
      const config = this.getReadyConfig();
      const deadline = Date.now() + 14000;
      const pool = await this.getPool(config);
      const metadata = await this.inspect(pool, config, deadline);
      let mappingStatus = 'ready';
      try { this.validateMapping(config, metadata.columnas); }
      catch (error) { mappingStatus = this.safeError(error).code; }
      return { connected: true, ...metadata, searchEnabled: config.searchEnabled, mappingStatus };
    } catch (error) {
      return { connected: false, code: this.safeError(error).code };
    }
  }

  async search(question: string, audience: 'private' | 'public' = 'private'): Promise<DocumentSource[]> {
    if (!this.isSearchEnabled()) return [];
    if (audience === 'public' && !this.isPublicSearchEnabled()) throw new IsolucionError('PUBLIC_SOURCE_DISABLED');
    const terms = searchTerms(question);
    if (!terms.length) return [];
    try {
      const config = this.getReadyConfig();
      // No consultar registros con un mapeo incompleto, incluso antes de conectar.
      this.validateMapping(config, [...Object.values(config.columns), ...config.extraTextColumns, config.publicColumn].filter(Boolean).map((columna) => ({ columna })));
      if (audience === 'public' && (!config.publicColumn || !config.publicValue)) throw new IsolucionError('PUBLIC_FILTER_REQUIRED');
      const deadline = Date.now() + 14000;
      const pool = await this.getPool(config);
      const metadata = await this.inspect(pool, config, deadline);
      this.validateMapping(config, metadata.columnas);
      const c = config.columns;
      const asText = (column: string, length: number | 'max') => `CONVERT(nvarchar(${length}), ${identifier(column)})`;
      const textColumns = [...new Set([c.text, ...config.extraTextColumns])];
      const body = textColumns.map((column) => `COALESCE(${asText(column, 'max')}, N'')`).join(" + NCHAR(10) + ");
      const searchColumns = [...new Set([c.title, c.code, c.process, ...textColumns].filter(Boolean))];
      const lookup = async (groups: readonly (readonly string[])[], approximate = false) => {
        const request = this.request(pool, deadline).input('allowed', this.sql.NVarChar(512), config.allowedValue);
        if (audience === 'public') request.input('publicAllowed', this.sql.NVarChar(512), config.publicValue);
        const columns = approximate ? [c.title] : searchColumns;
        const conditions = groups.map((variants, index) => {
          const parameters = variants.map((variant, offset) => {
            const parameter = offset === 0 ? `term${index}` : `term${index}Alias${offset}`;
            request.input(parameter, this.sql.NVarChar(100), `%${variant}%`);
            return parameter;
          });
          return '(' + columns.flatMap((column) =>
            parameters.map((parameter) => `${asText(column, 'max')} COLLATE Latin1_General_CI_AI LIKE @${parameter}`)).join(' OR ') + ')';
        });
        const rank = conditions.map((condition, index) => `(CASE WHEN ${condition} THEN ${groups.length - index} ELSE 0 END)`).join(' + ');
        const requireBoth = !approximate && terms[0] === 'certific' && terms[1] === 'labor';
        const result = await request.query(`SELECT TOP (${approximate ? 12 : 3})
        ${asText(c.id, 200)} AS id, ${asText(c.title, 500)} AS titulo,
        LEFT(${body}, 16000) AS extracto,
        ${c.url ? asText(c.url, 2000) : 'NULL'} AS url,
        ${c.version ? asText(c.version, 100) : 'NULL'} AS version,
        ${c.code ? asText(c.code, 100) : 'NULL'} AS codigo,
        ${c.process ? asText(c.process, 200) : 'NULL'} AS proceso
        FROM ${metadata.qualifiedView}
        WHERE ${asText(c.allowed, 'max')} = @allowed AND (${conditions.join(requireBoth ? ' AND ' : ' OR ')})
        ${audience === 'public' ? `AND ${asText(config.publicColumn, 'max')} = @publicAllowed` : ''}
        ORDER BY (${rank}) DESC, ${asText(c.title, 500)}, ${asText(c.id, 200)}`);
        return result.recordset.map((row) => ({
          id: String(row.id ?? '').slice(0, 200), titulo: String(row.titulo ?? '').slice(0, 500),
          extracto: boundedPassage(String(row.extracto ?? ''), 2000),
          ...(row.version ? { version: String(row.version).slice(0, 100) } : {}),
          ...(row.codigo ? { codigo: String(row.codigo).slice(0, 100) } : {}),
          ...(row.proceso ? { proceso: String(row.proceso).slice(0, 200) } : {}),
          ...(safeDocumentUrl(row.url, config.documentBaseUrl, config.documentPathPrefix) ? { url: safeDocumentUrl(row.url, config.documentBaseUrl, config.documentPathPrefix) } : {}),
        })).filter((row) => row.id && row.titulo);
      };
      const sources = await lookup(terms.map(searchTermVariants));
      const probes = catalogProbes(evidenceTerms(question));
      if (!probes.length || relevantSources(question, sources, true).length) return sources;
      try {
        const candidates = await lookup(probes, true);
        const matches = relevantSources(question, candidates, true).slice(0, 3);
        return matches.length ? matches : sources;
      } catch (error) {
        if (sources.length) return sources;
        throw error;
      }
    } catch (error) { throw this.safeError(error); }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.connecting) await this.connecting.catch(() => undefined);
    await this.pool?.close().catch(() => undefined);
    this.pool = undefined;
  }
}
