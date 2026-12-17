import React, { useId, useState } from 'react';
import { BarChart3, MessageCircle, ShieldCheck } from 'lucide-react';
import { PublicChatbotModule } from './PublicChatbotModule';
import { ChatbotMessageSettings } from './ChatbotMessageSettings';
import { ChatbotMetrics } from './ChatbotMetrics';
import { ChatbotTrace } from './ChatbotTrace';
import './ChatbotModule.css';

// Se conservan las props del remoto para no romper los contenedores existentes.
export interface ChatbotModuleProps {
  mode?: 'authenticated' | 'public';
  onLogin?: () => void;
  apiBaseUrl?: string;
  userEmail?: string;
  userId?: string;
  userName?: string;
  initialConversationId?: string;
  onClose?: () => void;
  isWidget?: boolean;
  messages?: Record<string, string>;
  canEditMessages?: boolean;
  canViewMetrics?: boolean;
  canAuditTrace?: boolean;
}

const tabs = [
  { id: 'chat', label: 'Asistente', description: 'Consultas y orientación', icon: MessageCircle },
  { id: 'metrics', label: 'Métricas y reportes', description: 'Uso y tendencias', icon: BarChart3 },
  { id: 'trace', label: 'Trazabilidad', description: 'Fuentes y dictámenes', icon: ShieldCheck },
] as const;

function ChatbotWorkspace({ apiBaseUrl, messages, canEditMessages, canViewMetrics, canAuditTrace, authenticatedConsent }: ChatbotModuleProps & {
  authenticatedConsent: boolean;
}) {
  const prefix = useId();
  const [active, setActive] = useState<typeof tabs[number]['id']>('chat');
  const visibleTabs = tabs.filter(({ id }) => id === 'chat' || (id === 'metrics' && canViewMetrics) || (id === 'trace' && canAuditTrace));
  const current = visibleTabs.some(tab => tab.id === active) ? active : 'chat';
  return <div className="esap-chatbot-workspace">
    <header className="esap-chatbot-workspace__header">
      <div className="esap-chatbot-workspace__navigation">
        <div className="esap-chatbot-workspace__tabs" role="tablist" aria-label="ChatBot Institucional">
          {visibleTabs.map(({ id, label, description, icon: Icon }, index) => (
            <button key={id} id={`${prefix}-${id}`} className="esap-chatbot-workspace__tab" data-tab={id} type="button" role="tab"
              aria-selected={current === id} aria-controls={`${prefix}-panel-${id}`} aria-labelledby={`${prefix}-label-${id}`}
              aria-describedby={`${prefix}-description-${id}`} tabIndex={current === id ? 0 : -1}
              onClick={() => setActive(id)} onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const step = event.key === 'ArrowLeft' ? -1 : 1;
                const target = event.key === 'Home' ? 0 : event.key === 'End' ? visibleTabs.length - 1 : (index + step + visibleTabs.length) % visibleTabs.length;
                const next = visibleTabs[target].id;
                setActive(next);
                document.getElementById(`${prefix}-${next}`)?.focus();
              }}>
              <span className="esap-chatbot-workspace__tab-icon"><Icon size={21} aria-hidden="true" /></span>
              <span className="esap-chatbot-workspace__tab-copy">
                <span id={`${prefix}-label-${id}`} className="esap-chatbot-workspace__tab-label">{label}</span>
                <span id={`${prefix}-description-${id}`} className="esap-chatbot-workspace__tab-description">{description}</span>
              </span>
            </button>
          ))}
        </div>
        {canEditMessages && <ChatbotMessageSettings apiBaseUrl={apiBaseUrl} />}
      </div>
    </header>
    <div className="esap-chatbot-workspace__panel" role="tabpanel" id={`${prefix}-panel-chat`} aria-labelledby={`${prefix}-chat`} hidden={current !== 'chat'}>
      {current === 'chat' && <PublicChatbotModule apiBaseUrl={apiBaseUrl} texts={messages} authenticatedConsent={authenticatedConsent} />}
    </div>
    {canViewMetrics && <div className="esap-chatbot-workspace__panel" role="tabpanel" id={`${prefix}-panel-metrics`} aria-labelledby={`${prefix}-metrics`} hidden={current !== 'metrics'} tabIndex={0}>
      {current === 'metrics' && <ChatbotMetrics apiBaseUrl={apiBaseUrl} />}
    </div>}
    {canAuditTrace && <div className="esap-chatbot-workspace__panel" role="tabpanel" id={`${prefix}-panel-trace`} aria-labelledby={`${prefix}-trace`} hidden={current !== 'trace'} tabIndex={0}>
      {current === 'trace' && <ChatbotTrace apiBaseUrl={apiBaseUrl} />}
    </div>}
  </div>;
}

export const ChatbotModule: React.FC<ChatbotModuleProps> = (props) => {
  const { apiBaseUrl, isWidget, messages, canEditMessages, canViewMetrics, canAuditTrace, userId, userEmail } = props;
  const settingsKey = `${apiBaseUrl ?? ''}:${userId || userEmail || ''}`;
  const authenticatedConsent = !isWidget && props.mode !== 'public' && Boolean(userId || userEmail || props.mode === 'authenticated');
  return (canViewMetrics || canAuditTrace) && !isWidget
    ? <ChatbotWorkspace key={settingsKey} {...props} authenticatedConsent={authenticatedConsent} />
    : <PublicChatbotModule apiBaseUrl={apiBaseUrl} isWidget={isWidget} texts={messages}
      authenticatedConsent={authenticatedConsent} messageSettingsKey={canEditMessages && !isWidget ? settingsKey : undefined} />;
};

export default ChatbotModule;
