import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChatbotFloatingButton } from '../esap/ChatbotFloatingButton';

type ChatbotMessages = Record<string, string>;
type Availability = { base: string; active?: boolean; messages?: ChatbotMessages; version?: number; error: boolean };
type Publication = { gateway: string; version: number; mensajes: ChatbotMessages };
type ChatbotContextValue = { active?: boolean; messages?: ChatbotMessages; error: boolean; retry: () => void; registerFullView: () => () => void };
const ChatbotContext = createContext<ChatbotContextValue | null>(null);
const MESSAGE_REFRESH_MS = 15_000;

function isMessageMap(value: unknown): value is ChatbotMessages {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every(text => typeof text === 'string');
}

function isPublication(value: unknown): value is Publication {
  const detail = value as Partial<Publication> | undefined;
  return !!detail && typeof detail.gateway === 'string' && typeof detail.version === 'number'
    && Number.isInteger(detail.version) && detail.version > 0 && isMessageMap(detail.mensajes);
}

function gatewayKey(base: string) {
  try { return new URL(base, window.location.origin).href.replace(/\/+$/, ''); }
  catch { return undefined; }
}

class ChatbotBoundary extends React.Component<React.PropsWithChildren<{ hidden: boolean }>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <div role="alert" hidden={this.props.hidden} className="fixed bottom-6 right-6 z-50 rounded border bg-white p-3 text-sm">No se pudo abrir el asistente. <button className="text-blue-700 underline" onClick={() => this.setState({ failed: false })}>Reintentar</button></div>
      : this.props.children;
  }
}

function AvailabilityMessage({ error, retry }: { error: boolean; retry: () => void }) {
  return <div role={error ? 'alert' : 'status'} className="rounded border bg-white p-3 text-sm text-slate-700">
    {error ? <>No se pudo comprobar la disponibilidad del asistente. <button type="button" className="text-blue-700 underline" onClick={retry}>Reintentar</button></> : 'Comprobando disponibilidad del asistente…'}
  </div>;
}

export function GlobalChatbotProvider({ children, apiBaseUrl }: React.PropsWithChildren<{
  apiBaseUrl: string;
  user?: { id: string; email: string; name: string };
  onLogin?: () => void;
}>) {
  const [availability, setAvailability] = useState<Availability>({ base: apiBaseUrl, error: false });
  const [fullViews, setFullViews] = useState(0);
  const [widgetOpen, setWidgetOpen] = useState(false);
  const registrations = useRef(new Set<symbol>());
  const pendingCheck = useRef<AbortController | null>(null);
  const registerFullView = useCallback(() => {
    const token = Symbol();
    registrations.current.add(token); setFullViews(registrations.current.size);
    return () => { registrations.current.delete(token); setFullViews(registrations.current.size); };
  }, []);

  const check = useCallback(async (quiet = false) => {
    if (quiet && pendingCheck.current) return;
    pendingCheck.current?.abort();
    const controller = new AbortController();
    pendingCheck.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(`${apiBaseUrl.replace(/\/+$/, '')}/chatbot/api/v1/public/config`, {
        credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal,
      });
      if (!response.ok) throw new Error('Unavailable configuration');
      const result: unknown = await response.json();
      if (!result || typeof (result as { activo?: unknown }).activo !== 'boolean') throw new Error('Invalid configuration');
      const { activo, mensajes, versionMensajes } = result as { activo: boolean; mensajes?: unknown; versionMensajes?: unknown };
      const messages = isMessageMap(mensajes) ? mensajes : undefined;
      const version = messages && typeof versionMensajes === 'number' && Number.isInteger(versionMensajes) && versionMensajes > 0
        ? versionMensajes : undefined;
      if (pendingCheck.current !== controller) return;
      setAvailability(previous => {
        // Una lectura iniciada antes de una publicación puede terminar después del guardado.
        const keepPublished = previous.base === apiBaseUrl && (previous.version ?? 0) > (version ?? 0);
        return { base: apiBaseUrl, active: activo, error: false,
          messages: keepPublished ? previous.messages : messages, version: keepPublished ? previous.version : version };
      });
    } catch {
      if (!quiet && pendingCheck.current === controller) setAvailability(previous => previous.base === apiBaseUrl
          ? { ...previous, error: true }
          : { base: apiBaseUrl, error: true });
    } finally {
      clearTimeout(timeout);
      if (pendingCheck.current === controller) pendingCheck.current = null;
    }
  }, [apiBaseUrl]);

  const retry = useCallback(() => { void check(); }, [check]);
  useEffect(() => {
    retry();
    return () => {
      pendingCheck.current?.abort();
      pendingCheck.current = null;
    };
  }, [retry]);

  useEffect(() => {
    const base = gatewayKey(apiBaseUrl);
    let channel: BroadcastChannel | undefined;
    try { if (typeof window.BroadcastChannel === 'function') channel = new window.BroadcastChannel('esap:chatbot-messages'); }
    catch { /* La comprobación de disponibilidad sigue actualizando los textos. */ }

    function applyPublication(value: unknown): value is Publication {
      if (!base || !isPublication(value) || gatewayKey(value.gateway) !== base) return false;
      setAvailability(previous => previous.base === apiBaseUrl && (previous.version ?? 0) < value.version
        ? { ...previous, messages: value.mensajes, version: value.version }
        : previous);
      return true;
    }
    if (channel) channel.onmessage = event => { applyPublication(event.data); };
    function configChanged(event: Event) {
      const detail = (event as CustomEvent<unknown>).detail;
      if (applyPublication(detail)) channel?.postMessage(detail);
      else if (!isPublication(detail)) retry();
    }
    window.addEventListener('focus', retry);
    window.addEventListener('esap:chatbot-config-changed', configChanged);
    return () => {
      window.removeEventListener('focus', retry);
      window.removeEventListener('esap:chatbot-config-changed', configChanged);
      channel?.close();
    };
  }, [apiBaseUrl, retry]);

  const active = availability.base === apiBaseUrl ? availability.active : undefined;
  const watching = active === true && (widgetOpen || fullViews > 0);
  useEffect(() => {
    if (!watching) return;
    const refresh = () => { if (!document.hidden) void check(true); };
    refresh();
    const timer = window.setInterval(refresh, MESSAGE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [watching, check]);

  const messages = availability.base === apiBaseUrl ? availability.messages : undefined;
  const error = availability.base === apiBaseUrl && availability.error;
  const context = useMemo(() => ({ active, messages, error, retry, registerFullView }), [active, messages, error, retry, registerFullView]);
  return <ChatbotContext.Provider value={context}>
    {children}
    {active === true && <ChatbotBoundary key={apiBaseUrl} hidden={fullViews > 0 || error}>
      <ChatbotFloatingButton isActive apiBaseUrl={apiBaseUrl} mode="public" messages={messages} hidden={fullViews > 0 || error}
        onVisibilityChange={setWidgetOpen} />
    </ChatbotBoundary>}
    {error && fullViews === 0 && <div className="fixed bottom-6 right-6 z-50 max-w-[calc(100vw-3rem)]"><AvailabilityMessage error retry={retry} /></div>}
  </ChatbotContext.Provider>;
}

// Evita dos asistentes visibles sin desmontar el widget al navegar al historial completo.
export function ChatbotFullPageScope({ children }: { children: React.ReactNode | ((messages?: ChatbotMessages) => React.ReactNode) }) {
  const context = useContext(ChatbotContext);
  const register = context?.registerFullView;
  useEffect(() => register?.(), [register]);
  const content = typeof children === 'function' ? children(context?.messages) : children;
  if (!context) return <>{content}</>;
  return <>
    {context.error || context.active === undefined ? <AvailabilityMessage error={context.error} retry={context.retry} />
      : context.active === false ? <p role="status" className="p-4">El asistente está desactivado.</p> : null}
    {context.active === true && <div hidden={context.error} className="h-full min-h-0">{content}</div>}
  </>;
}
