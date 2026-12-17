export interface MensajeChat {
  id: string;
  conversacionId: string;
  rol: 'user' | 'assistant' | 'system';
  contenido: string;
  createdAt: string;
  metadatos?: Record<string, any>;
}

export interface ConversacionChat {
  id: string;
  titulo: string;
  contexto: string;
  usuarioEmail?: string;
  usuarioNombre?: string;
  usuarioId?: string;
  createdAt: string;
  updatedAt: string;
  mensajes?: MensajeChat[];
  puedeEscribir?: boolean;
}

export class ChatbotHttpError extends Error {
  constructor(public readonly status: number) {
    super(status === 401 ? 'No se pudo validar tu sesión. Reconecta el asistente o inicia sesión nuevamente.'
      : status === 403 ? 'No tienes permiso para consultar este historial.'
      : status === 404 ? 'La conversación no está disponible para tu cuenta.'
      : status === 429 ? 'Hay demasiadas consultas. Espera un momento antes de reintentar.'
      : status >= 500 ? 'El servicio del chatbot no está disponible. Intenta nuevamente.'
      : 'El servicio no pudo aceptar la consulta. Revisa los datos e intenta nuevamente.');
  }
}

export class ChatbotServiceError extends Error {
  constructor(public readonly reason: 'network' | 'timeout' | 'response' | 'configuration') {
    super(reason === 'timeout' ? 'El servicio tardó demasiado en responder. Intenta nuevamente.'
      : reason === 'response' ? 'El chatbot recibió una respuesta no válida del servicio. Intenta nuevamente.'
      : reason === 'configuration' ? 'La conexión del chatbot no está configurada correctamente. Contacta al administrador.'
      : 'No se pudo conectar con el chatbot. Comprueba tu conexión e intenta nuevamente.');
  }
}

export const CHATBOT_REQUEST_TIMEOUT_MS = 20_000;
export const CHATBOT_ANSWER_TIMEOUT_MS = 4_000;
export interface ChatTurn { pregunta: string; respuesta: string }
export interface ChatbotMessageSettings { version: number; mensajes: Record<string, string> }
type PublicAnswer = { respuesta: string; tipo?: 'despedida'; tokenValoracion?: string; referenciaTrazabilidad?: string;
  seguimiento?: boolean; reformulacion?: boolean; sugerencias?: string[] };
export const TRACE_CONSENT_VERSION = 'rf005-auditoria-1';
export type TraceChannel = 'publico' | 'autenticado';
export type TraceReview = 'pendiente' | 'respaldada' | 'inconsistente' | 'no_verificable';
export type TraceCheck = 'sin_alertas' | 'alerta' | 'sin_evidencia' | 'orientacion';
export interface TraceSummary {
  id: string;
  fecha: string;
  canal: TraceChannel;
  motor: string;
  resultado: string;
  cantidadFuentes: number;
  cantidadPasajes?: number;
  documentoPrincipal?: string | null;
  conTexto: boolean;
  verificacion: TraceCheck;
  revision: TraceReview;
  version: number;
}
export interface TraceDetail extends TraceSummary {
  venceEn: string;
  usuarioId: string | null;
  pregunta: string | null;
  respuesta: string | null;
  fuentes: { numero: number; titulo: string; codigo?: string; version?: string; extracto?: string; url?: string }[];
  alertas: string[];
  revisadoEn: string | null;
  revisadoPor: string | null;
}
export interface TraceAccess {
  id: string;
  fecha: string;
  actorId: string | null;
  registroId: string | null;
  accion: string;
  resultado: string | null;
}
type TracePage<T> = { registros: T[]; hayMas: boolean; corte?: string };
export type UsageChannel = 'todos' | 'temporal' | 'historial';
export type UsagePeriod = 7 | 30 | 90;
type UsageBreakdown = { total: number; respaldadas?: number; vacios?: number; indisponibles?: number };
type UsageCount = UsageBreakdown & { id: string; nombre: string };
export interface ChatbotUsageReport {
  desde: string;
  hasta: string;
  canal: UsageChannel;
  total: number;
  canales: { temporal: number; historial: number };
  verificadas: number;
  vacios: number;
  valoraciones: number;
  correctas: number;
  comparacion?: UsageBreakdown & { desde: string; hasta: string };
  serie: (UsageBreakdown & { fecha: string })[];
  consultas: UsageCount[];
  categorias: UsageCount[];
  vaciosPorTema: UsageCount[];
  resultados: UsageCount[];
}

const sessionRefreshes = new Map<string, Promise<void>>();

async function renewSession(gateway: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHATBOT_REQUEST_TIMEOUT_MS);
  try {
    // El servidor renueva la cookie HttpOnly; nunca leer ni almacenar el JWT.
    const response = await fetch(`${gateway}/auth/api/v1/refresh`, {
      method: 'POST', credentials: 'include', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}', signal: controller.signal,
    });
    if (!response.ok) throw new ChatbotHttpError(response.status === 403 ? 401 : response.status);
  } catch (error) {
    if (error instanceof ChatbotHttpError) throw error;
    throw new ChatbotServiceError(controller.signal.aborted ? 'timeout' : 'network');
  } finally { clearTimeout(timeout); }
}

function refreshSession(gateway: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new ChatbotServiceError('timeout'));
  let pending = sessionRefreshes.get(gateway);
  if (!pending) {
    pending = renewSession(gateway);
    sessionRefreshes.set(gateway, pending);
    const release = () => { if (sessionRefreshes.get(gateway) === pending) sessionRefreshes.delete(gateway); };
    void pending.then(release, release);
  }
  // Cada consulta conserva su tiempo límite, incluso si comparte una renovación.
  return new Promise((resolve, reject) => {
    const abort = () => reject(new ChatbotServiceError('timeout'));
    signal.addEventListener('abort', abort, { once: true });
    void pending.then(() => { signal.removeEventListener('abort', abort); resolve(); },
      error => { signal.removeEventListener('abort', abort); reject(error); });
  });
}

export function resolveChatbotGatewayBaseUrl(apiBaseUrl?: string): string {
  // El shell entrega la misma base que utiliza su cliente autenticado.
  // Runtime/Vite y /services son alternativas para abrir el remoto por separado.
  const runtimeUrl: unknown = typeof window !== 'undefined' ? (window as any).__ESAP_CONFIG__?.API_URL : undefined;
  const candidates: unknown[] = [apiBaseUrl, runtimeUrl, import.meta.env.VITE_API_URL];
  const configured = candidates.find((value) => value !== undefined && value !== null && value !== '');
  if (configured === undefined) return '/services';
  try {
    if (typeof configured !== 'string' || !configured.trim()) throw new Error('Invalid gateway configuration');
    const url = new URL(configured.trim(), typeof window !== 'undefined' ? window.location.origin : undefined);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('Invalid gateway configuration');
    }
    const isLoopback = (hostname: string) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname);
    // Misma normalización del shell para builds locales utilizados en un dominio remoto.
    if (typeof window !== 'undefined' && isLoopback(url.hostname) && !isLoopback(window.location.hostname)) {
      url.host = window.location.host;
      url.protocol = window.location.protocol;
    }
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && url.protocol === 'http:') {
      throw new Error('Mixed content gateway');
    }
    return url.toString().replace(/\/+$/, '');
  } catch {
    throw new ChatbotServiceError('configuration');
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isUuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const nullableText = (value: unknown) => value === null || typeof value === 'string';
const isTraceSummary = (value: unknown): value is TraceSummary => isRecord(value) && isUuid(value.id)
  && timestamp(value.fecha) && ['publico', 'autenticado'].includes(value.canal as string)
  && typeof value.motor === 'string' && typeof value.resultado === 'string' && isCount(value.cantidadFuentes)
  && (value.cantidadPasajes === undefined || (isCount(value.cantidadPasajes) && value.cantidadPasajes <= value.cantidadFuentes))
  && (value.documentoPrincipal === undefined || nullableText(value.documentoPrincipal))
  && typeof value.conTexto === 'boolean' && isCount(value.version)
  && ['sin_alertas', 'alerta', 'sin_evidencia', 'orientacion'].includes(value.verificacion as string)
  && ['pendiente', 'respaldada', 'inconsistente', 'no_verificable'].includes(value.revision as string);
const isTraceDetail = (value: unknown): value is TraceDetail => isRecord(value) && timestamp(value.venceEn)
  && [value.usuarioId, value.pregunta, value.respuesta, value.revisadoPor].every(nullableText)
  && (value.revisadoEn === null || timestamp(value.revisadoEn)) && Array.isArray(value.alertas)
  && value.alertas.every(message => typeof message === 'string') && Array.isArray(value.fuentes)
  && value.fuentes.every(row => isRecord(row) && isCount(row.numero) && typeof row.titulo === 'string'
    && [row.codigo, row.version, row.extracto, row.url].every(field => field === undefined || typeof field === 'string'))
  && isTraceSummary(value);
const isTraceAccess = (value: unknown): value is TraceAccess => isRecord(value) && typeof value.id === 'string'
  && timestamp(value.fecha) && typeof value.accion === 'string'
  && [value.actorId, value.registroId, value.resultado].every(nullableText);
const tracePage = <T>(item: (value: unknown) => value is T) => (value: unknown): value is TracePage<T> =>
  isRecord(value) && typeof value.hayMas === 'boolean' && Array.isArray(value.registros) && value.registros.every(item)
    && (value.corte === undefined || (typeof value.corte === 'string' && /^\d{1,19}$/.test(value.corte)));
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const isDateRange = (value: Record<string, unknown>) => isDate(value.desde) && isDate(value.hasta) && value.desde <= value.hasta;
const isBreakdown = (value: Record<string, unknown>) => isCount(value.total)
  && [value.respaldadas, value.vacios, value.indisponibles].every(count => count === undefined || isCount(count));
const isUsageList = (value: unknown) => Array.isArray(value) && value.every(row => isRecord(row)
  && typeof row.id === 'string' && typeof row.nombre === 'string' && isBreakdown(row));
const isUsageReport = (value: unknown): value is ChatbotUsageReport => isRecord(value)
  && isDateRange(value) && ['todos', 'temporal', 'historial'].includes(value.canal as string)
  && [value.total, value.verificadas, value.vacios, value.valoraciones, value.correctas].every(isCount)
  && isRecord(value.canales) && isCount(value.canales.temporal) && isCount(value.canales.historial)
  && (value.comparacion === undefined || (isRecord(value.comparacion) && isDateRange(value.comparacion) && isBreakdown(value.comparacion)))
  && Array.isArray(value.serie) && value.serie.every(row => isRecord(row) && isDate(row.fecha) && isBreakdown(row))
  && [value.consultas, value.categorias, value.vaciosPorTema, value.resultados].every(isUsageList);
const isSettings = (value: unknown): value is ChatbotMessageSettings => isRecord(value)
  && Number.isInteger(value.version) && isRecord(value.mensajes) && !Array.isArray(value.mensajes)
  && Object.values(value.mensajes).every(text => typeof text === 'string');
const isMensaje = (value: unknown): value is MensajeChat => isRecord(value)
  && typeof value.id === 'string' && value.id.length > 0
  && typeof value.conversacionId === 'string'
  && ['user', 'assistant', 'system'].includes(value.rol as string)
  && typeof value.contenido === 'string' && typeof value.createdAt === 'string';
const isConversacion = (value: unknown): value is ConversacionChat => isRecord(value)
  && typeof value.id === 'string' && value.id.length > 0
  && typeof value.titulo === 'string' && typeof value.contexto === 'string'
  && typeof value.createdAt === 'string' && typeof value.updatedAt === 'string'
  && typeof value.puedeEscribir === 'boolean'
  && (value.mensajes === undefined || (Array.isArray(value.mensajes)
    && value.mensajes.every((message) => isMensaje(message) && message.conversacionId === value.id)));

// Una llamada fallida nunca representa un historial vacío ni un mensaje guardado.
// Solo repetir una vez tras un 401 y una renovación correcta: el guard rechazó
// la consulta antes de ejecutarla. Nunca repetir escrituras tras timeout/red/5xx.
async function request<T>(apiBaseUrl: string | undefined, path: string, validate: (value: unknown) => value is T, init: RequestInit = {}): Promise<T> {
  const gateway = resolveChatbotGatewayBaseUrl(apiBaseUrl);
  const baseUrl = `${gateway}/chatbot/api/v1`;
  const isPublic = path.startsWith('/public/');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) abort();
  init.signal?.addEventListener('abort', abort, { once: true });
  const isAnswer = init.method === 'POST' && (path === '/public/consultas' || path === '/chat/consultas-temporales' || /\/mensajes$/.test(path));
  const timeout = setTimeout(() => controller.abort(), isAnswer ? CHATBOT_ANSWER_TIMEOUT_MS : CHATBOT_REQUEST_TIMEOUT_MS);
  try {
    const send = () => fetch(`${baseUrl}${path}`, {
      ...init,
      credentials: isPublic ? 'omit' : 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: controller.signal,
    });
    let res = await send();
    if (res.status === 401 && !isPublic) {
      await refreshSession(gateway, controller.signal);
      if (controller.signal.aborted) throw new ChatbotServiceError('timeout');
      res = await send();
    }
    if (!res.ok) throw new ChatbotHttpError(res.status);
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw new ChatbotServiceError(controller.signal.aborted ? 'timeout' : 'response');
    }
    if (!validate(data)) throw new ChatbotServiceError('response');
    return data;
  } catch (error) {
    if (error instanceof ChatbotHttpError || error instanceof ChatbotServiceError) throw error;
    throw new ChatbotServiceError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener('abort', abort);
  }
}

export const createChatbotService = (apiBaseUrl?: string) => ({
  obtenerConfiguracion(): Promise<{ activo: boolean }> {
    return request(apiBaseUrl, '/public/config', (value): value is { activo: boolean } => isRecord(value) && typeof value.activo === 'boolean');
  },

  consultarPublico(contenido: string, historial: ChatTurn[] = [], consent = false, authenticated = false): Promise<PublicAnswer> {
    const endpoint = consent && authenticated ? '/chat/consultas-temporales' : '/public/consultas';
    return request(apiBaseUrl, endpoint, (value): value is PublicAnswer => isRecord(value)
      && typeof value.respuesta === 'string' && value.respuesta.trim().length > 0
      && (value.seguimiento === undefined || typeof value.seguimiento === 'boolean')
      && (value.reformulacion === undefined || typeof value.reformulacion === 'boolean')
      && (value.sugerencias === undefined || (Array.isArray(value.sugerencias) && value.sugerencias.length <= 4
        && value.sugerencias.every(item => typeof item === 'string' && item.length > 0 && item.length <= 60)))
      && (value.tipo === undefined || value.tipo === 'despedida')
      && (value.tokenValoracion === undefined || (typeof value.tokenValoracion === 'string' && value.tokenValoracion.length <= 600))
      && (value.referenciaTrazabilidad === undefined || isUuid(value.referenciaTrazabilidad)),
    { method: 'POST', body: JSON.stringify({ contenido, ...(consent ? { consentimientoAuditoria: TRACE_CONSENT_VERSION } : {}),
      ...(historial.length ? { historial: historial.slice(-2).map((turn) => ({ pregunta: turn.pregunta.slice(0, 500), respuesta: turn.respuesta.slice(0, 1500) })) } : {}) }) });
  },

  listarTrazas(filters: { pagina: number; canal?: TraceChannel; revision?: TraceReview; alerta?: boolean; documento?: string }, signal?: AbortSignal) {
    const query = new URLSearchParams({ pagina: String(filters.pagina) });
    if (filters.canal) query.set('canal', filters.canal);
    if (filters.revision) query.set('revision', filters.revision);
    if (filters.alerta) query.set('alerta', 'true');
    if (filters.documento) query.set('documento', filters.documento);
    return request(apiBaseUrl, `/chat/trazabilidad?${query}`, tracePage(isTraceSummary), { signal });
  },

  obtenerTraza(id: string, signal?: AbortSignal) {
    return request(apiBaseUrl, `/chat/trazabilidad/${encodeURIComponent(id)}`,
      (value): value is TraceDetail => isTraceDetail(value) && value.id === id, { signal });
  },

  revisarTraza(id: string, version: number, decision: TraceReview) {
    return request(apiBaseUrl, `/chat/trazabilidad/${encodeURIComponent(id)}/revision`,
      (value): value is TraceDetail => isTraceDetail(value) && value.id === id,
      { method: 'PUT', body: JSON.stringify({ version, decision }) });
  },

  listarAccesosTrazabilidad(page: number, signal?: AbortSignal, cutoff?: string) {
    const query = new URLSearchParams({ pagina: String(page) });
    if (cutoff) query.set('corte', cutoff);
    return request(apiBaseUrl, `/chat/trazabilidad/accesos?${query}`, tracePage(isTraceAccess), { signal });
  },

  reportarUso(dias: UsagePeriod, canal: UsageChannel, signal?: AbortSignal): Promise<ChatbotUsageReport> {
    const filters = new URLSearchParams({ dias: String(dias), canal });
    return request(apiBaseUrl, `/chat/metricas?${filters}`,
      (value): value is ChatbotUsageReport => isUsageReport(value) && value.canal === canal, { signal });
  },

  valorarRespuesta(token: string, correcta: boolean): Promise<{ registrado: true }> {
    return request(apiBaseUrl, '/public/valoraciones', (value): value is { registrado: true } => isRecord(value) && value.registrado === true,
      { method: 'POST', body: JSON.stringify({ token, correcta }) });
  },

  obtenerMensajes(): Promise<ChatbotMessageSettings> {
    return request(apiBaseUrl, '/chat/mensajes-config', isSettings);
  },

  guardarMensajes(settings: ChatbotMessageSettings): Promise<ChatbotMessageSettings> {
    return request(apiBaseUrl, '/chat/mensajes-config', isSettings, { method: 'PUT', body: JSON.stringify(settings) });
  },

  obtenerAcceso(): Promise<{ puedeVerTodas: boolean }> {
    return request(apiBaseUrl, '/chat/acceso', (value): value is { puedeVerTodas: boolean } => isRecord(value) && typeof value.puedeVerTodas === 'boolean');
  },

  listarConversaciones(todos: boolean = false): Promise<ConversacionChat[]> {
    return request(apiBaseUrl, `/chat/conversaciones${todos ? '?todos=true' : ''}`,
      (value): value is ConversacionChat[] => Array.isArray(value) && value.every(isConversacion));
  },

  crearConversacion(
    titulo?: string,
    contexto?: string,
  ): Promise<ConversacionChat> {
    return request(apiBaseUrl, '/chat/conversaciones', isConversacion, {
      method: 'POST', body: JSON.stringify({ titulo, contexto: contexto || 'general' }),
    });
  },

  obtenerConversacion(id: string): Promise<ConversacionChat> {
    return request(apiBaseUrl, `/chat/conversaciones/${encodeURIComponent(id)}`,
      (value): value is ConversacionChat => isConversacion(value) && value.id === id);
  },

  enviarMensaje(
    conversacionId: string,
    contenido: string,
  ): Promise<{ userMessage: MensajeChat; botMessage: MensajeChat }> {
    return request(apiBaseUrl, `/chat/conversaciones/${encodeURIComponent(conversacionId)}/mensajes`,
      (value): value is { userMessage: MensajeChat; botMessage: MensajeChat } => isRecord(value)
        && isMensaje(value.userMessage) && value.userMessage.rol === 'user' && value.userMessage.conversacionId === conversacionId
        && isMensaje(value.botMessage) && value.botMessage.rol === 'assistant' && value.botMessage.conversacionId === conversacionId,
      { method: 'POST', body: JSON.stringify({ contenido }) });
  },
});

export const ChatbotService = createChatbotService();
