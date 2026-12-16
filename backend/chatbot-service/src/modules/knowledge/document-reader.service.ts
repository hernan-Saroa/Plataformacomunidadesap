import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { load } from 'cheerio';
import { spawn } from 'node:child_process';
import { CookieJar } from 'tough-cookie';
import { DocumentSource } from '../isolucion/isolucion.service';
import { readBounded } from './bounded-http';
import { IsolucionWebSessionService } from './isolucion-web-session.service';
import { loadHtml } from './html-content';
import { boundedPassage } from './evidence-policy';
import { documentCode, normalizePolicyText } from '../chat/query-language';

const documentError = /Microsoft[^\n]{0,160}(?:error|Native Client)|Incorrect syntax near|IIS[^\n]{0,80}Detailed Error|\b(?:HTTP Error [45]\d\d|Active Server Pages error|ADODB\.\w+ error)\b/i;
const unavailablePage = /^(?:error\s*[45]\d\d|(?:el\s+)?(?:documento|recurso|archivo|p[aá]gina)(?:\s+solicitad[oa])?\s+(?:no (?:encontrad[oa]|disponible|existe)|inexistente|obsolet[oa])|no se (?:encontr[oó]|pudo (?:abrir|cargar)) (?:el |la )?(?:documento|archivo|p[aá]gina|recurso)|access denied|acceso denegado|(?:su\s+)?sesi[oó]n\s+(?:ha\s+)?(?:expirad[ao]|caducad[ao])|session expired|(?:[45]\d\d\s*[-:]?\s*)?(?:page|document|file) not found)\b/i;
type DocumentRequest = (url: URL, signal: AbortSignal) => Promise<Response>;

export function plainText(value: string): string {
  const $ = load(value || '');
  $('script,style,iframe,object,noscript,form,nav,footer,header').remove();
  $('td,th').append(' ');
  $('br,p,div,li,tr,h1,h2,h3,h4').append('\n');
  return $.text().replace(/[\t ]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
}

@Injectable()
export class DocumentReaderService {
  private readonly cache = new Map<string, { text: string; verifiedUrl?: string; sessionUrl?: string; expires: number }>();
  private readonly pending = new Map<string, Promise<void>>();
  constructor(private readonly config: ConfigService,
    @Optional() private readonly session?: IsolucionWebSessionService) {}

  cached(source: DocumentSource): DocumentSource {
    const { verifiedUrl: _verifiedUrl, sessionUrl: _sessionUrl, ...candidate } = source;
    const inline = plainText(source.extracto);
    const existing = this.fresh(source.url);
    const textFromLink = existing?.text || '';
    const mismatch = this.identifiesAnotherDocument(source, textFromLink);
    const inlineUsable = inline.length > 30 && !documentError.test(inline) && !unavailablePage.test(inline)
      && !this.identifiesAnotherDocument(source, inline);
    const text = inlineUsable ? inline : mismatch ? '' : textFromLink;
    return { ...candidate, verifiedUrl: mismatch ? undefined : existing?.verifiedUrl,
      sessionUrl: mismatch ? undefined : existing?.sessionUrl, extracto: text, contenidoDisponible: Boolean(text) };
  }

  private fresh(url?: string) {
    const existing = url ? this.cache.get(url) : undefined;
    return existing && existing.expires > Date.now() ? existing : undefined;
  }

  needsEnrichment(source: DocumentSource): boolean {
    return Boolean(source.url && !this.fresh(source.url) && this.config.get('CHATBOT_ISOLUCION_FETCH_DOCUMENTS') === 'true');
  }

  private allowed(value: string): URL {
    const base = String(this.config.get('CHATBOT_ISOLUCION_DOCUMENT_BASE_URL') || '');
    if (!base) throw new Error('DOCUMENT_BASE_URL_REQUIRED');
    const url = new URL(value, base);
    const baseUrl = new URL(base);
    const origins = [baseUrl.origin, ...String(this.config.get('CHATBOT_ISOLUCION_DOCUMENT_ORIGINS') || '').split(',').map((origin) => origin.trim()).filter(Boolean)];
    const paths = String(this.config.get('CHATBOT_ISOLUCION_DOCUMENT_PATHS') || '/BancoConocimientoIsolucionEsap/').split(',').map((path) => path.trim()).filter(Boolean);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || !origins.includes(url.origin) || !paths.some((path) => path.startsWith('/')
        && (url.pathname === path || url.pathname.startsWith(path.endsWith('/') ? path : `${path}/`)))) {
      throw new Error('DOCUMENT_URL_NOT_ALLOWED');
    }
    url.hash = '';
    return url;
  }

  async enrich(source: DocumentSource, waitMs?: number): Promise<DocumentSource> {
    const candidate = source.url;
    if (candidate && this.needsEnrichment(source)) {
      let task = this.pending.get(candidate);
      if (!task) {
        if (this.pending.size >= 2) return this.cached(source);
        // La lectura rápida y la generación comparten la comprobación del enlace.
        task = this.verify(candidate, this.cached(source).contenidoDisponible).finally(() => this.pending.delete(candidate));
        this.pending.set(candidate, task);
      }
      if (waitMs === undefined) await task;
      else {
        let timer: ReturnType<typeof setTimeout>;
        await Promise.race([task, new Promise<void>((resolve) => { timer = setTimeout(resolve, waitMs); })])
          .finally(() => clearTimeout(timer));
      }
    }
    return this.cached(source);
  }

  private async verify(candidate: string, hasInlineText: boolean): Promise<void> {
    let text = '';
    let verifiedUrl: string | undefined;
    let sessionUrl: string | undefined;
    try {
      const url = this.allowed(candidate);
      const shareable = ![...url.searchParams.keys()].some((key) => /token|password|credential|session|authorization|^auth$|^sig(nature)?$|api[_-]?key|secret|clave|cookie|ticket/i.test(key))
        && !/\(S\(|;jsessionid=/i.test(decodeURIComponent(url.pathname));
      const session = this.config.get('CHATBOT_ISOLUCION_WEB_AUTH_ENABLED') === 'true' ? this.session : undefined;
      if (shareable || (!hasInlineText && !session)) {
        try {
          text = await this.fetchText(url, 0, AbortSignal.timeout(hasInlineText || session ? 2500 : 8000), this.browserRequest());
          if (shareable) verifiedUrl = url.href;
        } catch { /* La sesión de consulta puede recuperar el contenido para la respuesta. */ }
      }
      if (!text && !verifiedUrl && session && (!hasInlineText || shareable)) {
        await session.ensureSession();
        text = await this.fetchText(url, 0, AbortSignal.timeout(8000), session.fetchDocument.bind(session));
        // Solo la URL original de la vista, sin redirecciones ni credenciales de la cuenta técnica.
        if (shareable) sessionUrl = url.href;
      }
    } catch { /* El fallo no se usa como evidencia ni habilita un enlace. */ }
    if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(candidate, { text, verifiedUrl, sessionUrl, expires: Date.now() + (verifiedUrl || sessionUrl || text ? 300000 : 30000) });
  }

  private browserRequest(): DocumentRequest {
    // Como una pestaña nueva: admite cookies creadas al navegar, sin la sesión técnica.
    const temporaryJar = new CookieJar();
    return async (target, signal) => {
      const cookie = await temporaryJar.getCookieString(target.href);
      const response = await fetch(target, { signal, redirect: 'manual', credentials: 'omit',
        headers: { Accept: 'text/html,application/pdf,text/plain', ...(cookie ? { Cookie: cookie } : {}) } });
      for (const value of response.headers.getSetCookie()) await temporaryJar.setCookie(value, target.href, { ignoreError: true });
      return response;
    };
  }

  private async fetchText(url: URL, depth: number, signal: AbortSignal, request: DocumentRequest): Promise<string> {
    if (depth > 2) throw new Error('DOCUMENT_REDIRECT_LIMIT');
    const response = await request(this.allowed(url.href), signal);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      return this.fetchText(new URL(response.headers.get('location') || '', url), depth + 1, signal, request);
    }
    if (!response.ok) { await response.body?.cancel(); throw new Error('DOCUMENT_HTTP_ERROR'); }
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const bytes = await readBounded(response, 5 * 1024 * 1024);
    if (bytes.subarray(0, 5).toString() === '%PDF-') return this.checkedText(await this.pdfText(bytes), true);
    if (/\.docx$/i.test(url.pathname) || contentType.includes('wordprocessingml.document')) return this.checkedText(await this.fileText(bytes, 'docx'), true);
    if (contentType.startsWith('text/plain')) return this.checkedText(bytes.toString('utf8'));
    if (!contentType.includes('html')) throw new Error('DOCUMENT_UNSUPPORTED_FORMAT');
    const $ = loadHtml(bytes, contentType);
    if ($('input[type=password],meta[http-equiv="refresh" i]').length || /pagina\s*login|iniciar sesi[oó]n|access denied|acceso denegado/i.test($('title').text())) {
      throw new Error('DOCUMENT_LOGIN_REQUIRED');
    }
    if (documentError.test($('body').text()) || [$('title'), $('h1,h2').first()].some((part) => unavailablePage.test(part.text().trim()))) {
      throw new Error('DOCUMENT_ERROR_PAGE');
    }
    const embedded = $('iframe[src],object[data],embed[src]').first();
    const href = embedded.attr('src') || embedded.attr('data');
    if (href) return this.fetchText(new URL(href, url), depth + 1, signal, request);
    // Las fichas ASP suelen contener solo encabezados y un enlace «Ver Documento».
    // Seguir únicamente el documento principal, nunca botones de gestión/edición.
    const attachment = $('a[href]').filter((_, element) => /^ver\s+(?:el\s+)?documento$/i.test($(element).text().trim())).first().attr('href');
    if (attachment) return this.fetchText(new URL(attachment, url), depth + 1, signal, request);
    $('script,style,noscript,form,nav,footer,header').remove();
    $('td,th').append(' ');
    $('br,p,div,li,tr,h1,h2,h3,h4').append('\n');
    return this.checkedText($('main,article').first().text() || $('body').text());
  }

  private checkedText(value: string, allowShort = false): string {
    const text = boundedPassage(value.replace(/[\t ]+/g, ' ').replace(/\n\s*\n/g, '\n').trim(), 16000);
    if ((!allowShort && text.length < 30) || documentError.test(text) || unavailablePage.test(text)) {
      throw new Error('DOCUMENT_WITHOUT_TEXT');
    }
    return text.length >= 30 ? text : '';
  }

  private identifiesAnotherDocument(source: DocumentSource, text: string): boolean {
    const header = text.slice(0, 800).split('\n').map(normalizePolicyText).join('\n');
    const listedCode = normalizePolicyText(source.codigo || '').match(documentCode)?.[0];
    const fileCode = header.match(new RegExp(`(?:\\bcodigo\\s*:\\s*|^codigo\\s+)(${documentCode.source})`, 'm'))?.[1];
    const listedVersion = this.versionNumber(source.version);
    const fileVersion = this.versionNumber(header.match(/(?:\bversion\s*:\s*|^version\s+)((?:v\.?\s*)?\d+(?:\.\d+)*)\b/m)?.[1]);
    return Boolean((listedCode && fileCode && listedCode !== fileCode)
      || (listedVersion && fileVersion && listedVersion !== fileVersion));
  }

  private versionNumber(value?: string): string | undefined {
    const version = value?.trim().match(/^(?:v\.?\s*)?(\d+(?:\.\d+)*)$/i)?.[1];
    return version?.split('.').map(Number).join('.').replace(/(?:\.0)+$/, '');
  }

  private pdfText(bytes: Buffer): Promise<string> {
    return this.fileText(bytes, 'pdf');
  }

  private fileText(bytes: Buffer, format: 'pdf' | 'docx'): Promise<string> {
    // Proceso aislado: una caída nativa del parser no puede tumbar el servidor HTTP.
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--max-old-space-size=128', '-e', `
        process.once('message', async (workerData) => {
          const bytes = Buffer.from(workerData.bytes, 'base64');
          let text;
          try {
          if (workerData.format === 'docx') {
            const result = await require(workerData.modulePath).extractRawText({ buffer: bytes });
            text = result.value;
          } else {
            const { PDFParse } = require(workerData.modulePath);
            const parser = new PDFParse({ data: new Uint8Array(bytes), isEvalSupported: false });
            try { text = (await parser.getText({ first: 15 })).text; }
            finally { await parser.destroy(); }
          }
          process.send({ text: text.slice(0, 16001) }, () => process.exit(0));
          } catch { process.send({ error: true }, () => process.exit(1)); }
        });
      `], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true,
        env: { PATH: process.env.PATH || '', SystemRoot: process.env.SystemRoot || '', TEMP: process.env.TEMP || '', TMP: process.env.TMP || '' } });
      const timer = setTimeout(() => { child.kill(); reject(new Error('DOCUMENT_PARSE_TIMEOUT')); }, 5000);
      child.once('message', (message: { text?: string; error?: boolean }) => {
        clearTimeout(timer);
        if (typeof message.text === 'string' && !message.error) resolve(boundedPassage(message.text, 16000));
        else reject(new Error('DOCUMENT_PARSE_FAILED'));
      });
      child.once('error', () => { clearTimeout(timer); reject(new Error('DOCUMENT_PARSE_FAILED')); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('DOCUMENT_PARSE_FAILED')); });
      child.send({ bytes: bytes.toString('base64'), format, modulePath: require.resolve(format === 'pdf' ? 'pdf-parse' : 'mammoth') }, (error) => {
        if (error) { clearTimeout(timer); child.kill(); reject(new Error('DOCUMENT_PARSE_FAILED')); }
      });
    });
  }
}
