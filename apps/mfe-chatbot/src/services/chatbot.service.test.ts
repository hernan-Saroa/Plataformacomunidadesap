import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHATBOT_ANSWER_TIMEOUT_MS, CHATBOT_REQUEST_TIMEOUT_MS, ChatbotHttpError, ChatbotService, ChatbotServiceError, createChatbotService, resolveChatbotGatewayBaseUrl } from './chatbot.service';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

const conversation = { id: 'id', titulo: 'Consulta', contexto: 'general', puedeEscribir: true,
  createdAt: '2026-10-22T12:00:00Z', updatedAt: '2026-10-22T12:00:00Z' };
const sent = {
  userMessage: { id: 'user-id', conversacionId: 'id', rol: 'user', contenido: 'Hola', createdAt: conversation.createdAt },
  botMessage: { id: 'bot-id', conversacionId: 'id', rol: 'assistant', contenido: 'Respuesta del servidor', createdAt: conversation.createdAt },
};
const operations = () => [
  () => ChatbotService.obtenerAcceso(), () => ChatbotService.listarConversaciones(),
  () => ChatbotService.crearConversacion(), () => ChatbotService.obtenerConversacion('id'),
  () => ChatbotService.enviarMensaje('id', 'Hola'),
];

describe('reportes de uso del chatbot', () => {
  const report = {
    desde: '2026-06-04', hasta: '2026-06-10', canal: 'todos', total: 0,
    canales: { temporal: 0, historial: 0 }, verificadas: 0, vacios: 0, valoraciones: 0, correctas: 0,
    serie: [], consultas: [], categorias: [], vaciosPorTema: [], resultados: [],
  };

  it('mantiene la compatibilidad con reportes que todavía no incluyen comparación', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => report }));
    await expect(ChatbotService.reportarUso(7, 'todos')).resolves.toEqual(report);
  });

  it.each([
    { hasta: '2026-06-31' },
    { desde: '2026-07-04' },
    { canal: 'historial' },
    { serie: [{ fecha: '2026-99-10', total: 0 }] },
  ])('rechaza datos de calendario o filtro incompatibles con el reporte solicitado (%j)', async change => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...report, ...change }) }));
    await expect(ChatbotService.reportarUso(7, 'todos')).rejects.toMatchObject({ reason: 'response' });
  });
});

it('envía credenciales del asistente solo al autorizar la asociación de una consulta autenticada', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ respuesta: 'Respuesta' }) });
  vi.stubGlobal('fetch', fetchMock);
  await ChatbotService.consultarPublico('Consulta temporal', [], false, true);
  await ChatbotService.consultarPublico('Consulta autorizada', [], true, true);
  expect(fetchMock.mock.calls[0][0]).toMatch(/\/public\/consultas$/);
  expect(fetchMock.mock.calls[0][1].credentials).toBe('omit');
  expect(fetchMock.mock.calls[1][0]).toMatch(/\/chat\/consultas-temporales$/);
  expect(fetchMock.mock.calls[1][1].credentials).toBe('include');
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
    contenido: 'Consulta autorizada', consentimientoAuditoria: 'rf005-auditoria-1',
  });
});

describe('cliente autenticado del chatbot', () => {
  it('renueva la cookie ante un 401 inicial y recupera la consulta sin mostrar una sesión vencida', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true, json: async () => ({ puedeVerTodas: false }) });
    vi.stubGlobal('fetch', fetchMock);
    await expect(createChatbotService('/services').obtenerAcceso()).resolves.toEqual({ puedeVerTodas: false });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3000/services/chatbot/api/v1/chat/acceso',
      'http://localhost:3000/services/auth/api/v1/refresh',
      'http://localhost:3000/services/chatbot/api/v1/chat/acceso',
    ].map(url => url.replace('http://localhost:3000', window.location.origin)));
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'POST', credentials: 'include', cache: 'no-store', body: '{}' });
    expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty('Authorization');
  });

  it.each(['refresh', 'retry'])('limita la recuperación si el 401 persiste en %s', async stage => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    if (stage === 'retry') fetchMock.mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await expect(ChatbotService.obtenerAcceso()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(stage === 'refresh' ? 2 : 3);
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/refresh'))).toHaveLength(1);
  });

  it('comparte una sola renovación entre lecturas simultáneas del mismo gateway', async () => {
    let renewed = false;
    let finish!: () => void;
    const fetchMock = vi.fn().mockImplementation(async url => {
      if (url.endsWith('/refresh')) return new Promise(resolve => { finish = () => { renewed = true; resolve({ ok: true }); }; });
      return renewed ? { ok: true, json: async () => url.endsWith('/acceso') ? { puedeVerTodas: false } : [] } : { ok: false, status: 401 };
    });
    vi.stubGlobal('fetch', fetchMock);
    const reads = Promise.all([ChatbotService.obtenerAcceso(), ChatbotService.listarConversaciones()]);
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/refresh'))).toHaveLength(1));
    finish();
    await expect(reads).resolves.toEqual([{ puedeVerTodas: false }, []]);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('mantiene separadas las renovaciones de gateways diferentes', async () => {
    const renewed = new Set<string>();
    const fetchMock = vi.fn().mockImplementation(async url => {
      const gateway = url.split('/auth/')[0].split('/chatbot/')[0];
      if (url.endsWith('/refresh')) { renewed.add(gateway); return { ok: true }; }
      return renewed.has(gateway) ? { ok: true, json: async () => ({ puedeVerTodas: false }) } : { ok: false, status: 401 };
    });
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([createChatbotService('/first').obtenerAcceso(), createChatbotService('/second').obtenerAcceso()]);
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/refresh'))).toHaveLength(2);
  });

  it('no renueva sesión en consultas públicas ni ante permisos insuficientes', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: false, status: 403 });
    vi.stubGlobal('fetch', fetchMock);
    await expect(ChatbotService.consultarPublico('Pregunta pública')).rejects.toMatchObject({ status: 401 });
    await expect(ChatbotService.listarConversaciones()).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].credentials).toBe('omit');
  });

  it('un fallo del servicio de renovación no se presenta como una sesión vencida', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: false, status: 503 });
    vi.stubGlobal('fetch', fetchMock);
    await expect(ChatbotService.obtenerAcceso()).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('conserva el límite de tiempo si la renovación no responde', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 }).mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetchMock);
    const failure = expect(ChatbotService.obtenerAcceso()).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(CHATBOT_REQUEST_TIMEOUT_MS);
    await failure;
    expect(fetchMock).toHaveBeenCalledTimes(2);expect(vi.getTimerCount()).toBe(0);
  });

  it('solo repite el mensaje que el guard rechazó con 401 y conserva exactamente su contenido', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => sent });
    vi.stubGlobal('fetch', fetchMock);
    await expect(ChatbotService.enviarMensaje('id', 'Hola')).resolves.toEqual(sent);
    const writes = fetchMock.mock.calls.filter(([url]) => url.endsWith('/mensajes'));
    expect(writes).toHaveLength(2);
    expect(writes.map(([, options]) => JSON.parse(options.body))).toEqual([{ contenido: 'Hola' }, { contenido: 'Hola' }]);
  });

  it('envía la cookie en todas las operaciones y no envía identidad declarada por el navegador', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url, options) => ({ ok: true, json: async () =>
      url.endsWith('/acceso') ? { puedeVerTodas: false } : url.endsWith('/mensajes') ? sent
      : url.endsWith('/conversaciones') && !options.method ? [] : conversation }));
    vi.stubGlobal('fetch', fetchMock);
    await ChatbotService.obtenerAcceso();
    await ChatbotService.listarConversaciones();
    await ChatbotService.crearConversacion('Consulta', 'general');
    await ChatbotService.obtenerConversacion('id');
    await ChatbotService.enviarMensaje('id', 'Hola');
    expect(fetchMock.mock.calls).toHaveLength(5);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.credentials).toBe('include');
      expect(options.cache).toBe('no-store');
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
    expect(fetchMock.mock.calls[1][0]).not.toContain('todos');
    expect(fetchMock.mock.calls[1][0]).not.toContain('email');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ titulo: 'Consulta', contexto: 'general' });
  });

  it.each([400, 401, 403, 404, 409, 429, 500, 502, 503, 504])('propaga HTTP %s sin inventar un historial ni simular una respuesta', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status }));
    for (const operation of operations()) {
      await expect(operation()).rejects.toBeInstanceOf(ChatbotHttpError);
      await expect(operation()).rejects.toMatchObject({ status });
    }
  });

  it('propaga desconexión en todas las operaciones sin exponer errores internos', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Internal host and connection details'));
    vi.stubGlobal('fetch', fetchMock);
    for (const operation of operations()) {
      await expect(operation()).rejects.toMatchObject({ reason: 'network', message: expect.not.stringContaining('Internal host') });
    }
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('una lista realmente vacía se devuelve solo si la API responde correctamente', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
    await expect(ChatbotService.listarConversaciones()).resolves.toEqual([]);
  });

  it('no transforma HTML o JSON inválido en una respuesta del asistente', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError('HTML from proxy'); } }));
    for (const operation of operations()) await expect(operation()).rejects.toMatchObject({ reason: 'response' });
  });

  it('rechaza estructuras de respuesta inválidas en todas las operaciones', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
    for (const operation of operations()) await expect(operation()).rejects.toBeInstanceOf(ChatbotServiceError);
  });

  it('rechaza detalles o respuestas que correspondan a otra conversación', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ ...conversation, id: 'another' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ...sent, botMessage: { ...sent.botMessage, conversacionId: 'another' } }) });
    vi.stubGlobal('fetch', fetchMock);
    await expect(ChatbotService.obtenerConversacion('id')).rejects.toMatchObject({ reason: 'response' });
    await expect(ChatbotService.enviarMensaje('id', 'Hola')).rejects.toMatchObject({ reason: 'response' });
  });

  it('cancela una petición lenta y no reintenta el POST automáticamente', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetchMock);
    const failure = expect(ChatbotService.enviarMensaje('id', 'Hola')).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(CHATBOT_ANSWER_TIMEOUT_MS);
    await failure;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('aplica el tiempo límite también al cuerpo de la respuesta', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (_url, options) => ({ ok: true, json: () => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }) })));
    const failure = expect(ChatbotService.listarConversaciones()).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(CHATBOT_REQUEST_TIMEOUT_MS);
    await failure;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('mantiene los mensajes confirmados por el servidor en el flujo normal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => sent }));
    await expect(ChatbotService.enviarMensaje('id', 'Hola')).resolves.toEqual(sent);
  });

  it('solo solicita el listado institucional al indicarlo expresamente', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    await ChatbotService.listarConversaciones(true);
    expect(fetchMock.mock.calls[0][0]).toContain('todos=true');
  });
});

describe('consultas documentales con IA', () => {
  it('cancela a los cuatro segundos una respuesta pública bloqueada sin reintentos', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetchMock);
    const failure = expect(ChatbotService.consultarPublico('Prueba documental')).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(3999);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await failure;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('envía solo los últimos turnos acotados sin cookies ni identidad', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ respuesta: 'Respuesta con fuentes' }) });
    vi.stubGlobal('fetch', fetchMock);
    await ChatbotService.consultarPublico('Pregunta', [
      { pregunta: 'Antigua', respuesta: 'Descartada' },
      { pregunta: 'x'.repeat(900), respuesta: 'y'.repeat(2000) },
      { pregunta: 'Reciente', respuesta: 'Respuesta anterior' },
    ]);
    const options = fetchMock.mock.calls[0][1];
    const body = JSON.parse(options.body);
    expect(options.credentials).toBe('omit'); expect(body.historial).toHaveLength(2);
    expect(body.historial[0].pregunta).toHaveLength(500); expect(body.historial[0].respuesta).toHaveLength(1500);
    expect(body.historial[1].pregunta).toBe('Reciente');
    expect(Object.keys(body)).toEqual(['contenido', 'historial']);
  });
});

describe('configuración de gateway y sesión', () => {
  const browser = (origin: string, runtimeUrl?: unknown) => {
    vi.stubGlobal('window', { location: new URL(origin), __ESAP_CONFIG__: { API_URL: runtimeUrl } });
    vi.stubEnv('VITE_API_URL', '');
  };

  it.each([
    ['local', 'http://localhost:3000', 'http://localhost:4000', 'http://localhost:4000'],
    ['local IPv6', 'http://[::1]:3000', 'http://[::1]:4000', 'http://[::1]:4000'],
    ['QA', 'https://qa.example', '/services', 'https://qa.example/services'],
    ['preproducción', 'https://pre.example', 'https://pre.example/services/', 'https://pre.example/services'],
    ['producción', 'https://portal.example', 'https://api.example/prefix/', 'https://api.example/prefix'],
    ['túnel', 'https://preview.trycloudflare.com', '/', 'https://preview.trycloudflare.com'],
  ])('renueva y recupera el historial conservando el gateway de %s', async (_environment, origin, configured, expected) => {
    browser(origin);
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    await expect(createChatbotService(configured).listarConversaciones()).resolves.toEqual([]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${expected}/chatbot/api/v1/chat/conversaciones`,`${expected}/auth/api/v1/refresh`,`${expected}/chatbot/api/v1/chat/conversaciones`,
    ]);
    expect(fetchMock.mock.calls.every(([, options]) => options.credentials === 'include' && options.cache === 'no-store')).toBe(true);
  });

  it('la configuración entregada por el shell prevalece sobre runtime y Vite', () => {
    browser('https://plataforma.example', 'https://runtime.example/services');
    vi.stubEnv('VITE_API_URL', 'https://build.example/services');
    expect(resolveChatbotGatewayBaseUrl('https://gateway.example/custom-prefix///')).toBe('https://gateway.example/custom-prefix');
  });

  it('admite rutas relativas y normaliza barras finales con el origen actual', () => {
    browser('https://plataforma.example');
    expect(resolveChatbotGatewayBaseUrl('/services///')).toBe('https://plataforma.example/services');
    expect(resolveChatbotGatewayBaseUrl('services/')).toBe('https://plataforma.example/services');
  });

  it('en standalone usa runtime antes de la configuración de Vite', () => {
    browser('https://plataforma.example', '/runtime-services/');
    vi.stubEnv('VITE_API_URL', '/build-services');
    expect(resolveChatbotGatewayBaseUrl()).toBe('https://plataforma.example/runtime-services');
  });

  it('respeta VITE_API_URL cuando no hay configuración del shell o runtime', () => {
    browser('https://plataforma.example');
    vi.stubEnv('VITE_API_URL', 'https://api.example/platform/');
    expect(resolveChatbotGatewayBaseUrl()).toBe('https://api.example/platform');
  });

  it.each(['http://localhost:3118', 'http://127.0.0.1:3118', 'http://[::1]:3118', 'https://qa.example', 'https://preview.trycloudflare.com'])
    ('sin configuración usa /services en el mismo origen de %s', (origin) => {
      browser(origin);
      expect(resolveChatbotGatewayBaseUrl()).toBe('/services');
    });

  it('un build con localhost se adapta al dominio remoto como en el shell', () => {
    browser('https://qa.example:8443');
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000/services/');
    expect(resolveChatbotGatewayBaseUrl()).toBe('https://qa.example:8443/services');
  });

  it.each(['http://127.0.0.1:4500', 'http://localhost:4500', 'https://[::1]:4500'])
    ('una dirección explícita local conserva su host y protocolo: %s', (base) => {
      browser('http://127.0.0.1:3000');
      expect(resolveChatbotGatewayBaseUrl(base)).toBe(base);
    });

  it.each(['javascript:alert(1)', 'ftp://api.example', 'https://user:pass@api.example', 'https://api.example/?token=secret', 'https://api.example/#hash', 'http://api.example'])
    ('rechaza una configuración incompatible sin hacer peticiones: %s', async (base) => {
      browser('https://plataforma.example');
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      await expect(createChatbotService(base).obtenerAcceso()).rejects.toMatchObject({ reason: 'configuration' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

  it('una configuración runtime mal formada no redirige silenciosamente a otro gateway', async () => {
    browser('http://localhost:3000', 123);
    vi.stubGlobal('fetch', vi.fn());
    await expect(ChatbotService.obtenerAcceso()).rejects.toMatchObject({ reason: 'configuration' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('resuelve runtime en cada petición, sin mantener una base capturada al importar', async () => {
    browser('http://localhost:3000', '/first');
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ puedeVerTodas: false }) });
    vi.stubGlobal('fetch', fetchMock);
    await ChatbotService.obtenerAcceso();
    (window as any).__ESAP_CONFIG__.API_URL = '/second';
    await ChatbotService.obtenerAcceso();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3000/first/chatbot/api/v1/chat/acceso',
      'http://localhost:3000/second/chatbot/api/v1/chat/acceso',
    ]);
  });

  it('las instancias conservan gateways separados sin cambiar el cliente global', async () => {
    browser('http://127.0.0.1:3000');
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ puedeVerTodas: false }) });
    vi.stubGlobal('fetch', fetchMock);
    const first = createChatbotService('http://127.0.0.1:4500');
    const second = createChatbotService('/services');
    await first.obtenerAcceso(); await second.obtenerAcceso(); await ChatbotService.obtenerAcceso();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://127.0.0.1:4500/chatbot/api/v1/chat/acceso',
      'http://127.0.0.1:3000/services/chatbot/api/v1/chat/acceso',
      '/services/chatbot/api/v1/chat/acceso',
    ]);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.credentials).toBe('include');
      expect(options.headers).not.toHaveProperty('Authorization');
      expect(options.headers).not.toHaveProperty('Cookie');
    }
  });
});
