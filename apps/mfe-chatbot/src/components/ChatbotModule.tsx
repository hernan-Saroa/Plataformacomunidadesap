import React, { useId, useState } from 'react';
import { BarChart3, MessageCircle } from 'lucide-react';
import { PublicChatbotModule } from './PublicChatbotModule';
import { ChatbotMessageSettings } from './ChatbotMessageSettings';
import { ChatbotMetrics } from './ChatbotMetrics';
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
}

const tabs = [
  { id: 'chat', label: 'Asistente', icon: MessageCircle },
  { id: 'metrics', label: 'Métricas y reportes', icon: BarChart3 },
] as const;

function ChatbotWorkspace({ apiBaseUrl, messages, canEditMessages }: ChatbotModuleProps) {
  const prefix = useId();
  const [active, setActive] = useState<typeof tabs[number]['id']>('chat');
  return <div className="esap-chatbot-workspace">
    <div className="esap-chatbot-workspace__header">
      <div className="esap-chatbot-workspace__tabs" role="tablist" aria-label="ChatBot Institucional">
        {tabs.map(({ id, label, icon: Icon }, index) => <button key={id} id={`${prefix}-${id}`} type="button" role="tab"
          aria-selected={active === id} aria-controls={`${prefix}-panel-${id}`} tabIndex={active === id ? 0 : -1}
          onClick={() => setActive(id)} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + 1) % tabs.length;
            const next = tabs[target].id;
            setActive(next);
            document.getElementById(`${prefix}-${next}`)?.focus();
          }}><Icon size={17} aria-hidden="true" />{label}</button>)}
      </div>
      {canEditMessages && <ChatbotMessageSettings apiBaseUrl={apiBaseUrl} />}
    </div>
    <div className="esap-chatbot-workspace__panel" role="tabpanel" id={`${prefix}-panel-chat`} aria-labelledby={`${prefix}-chat`} hidden={active !== 'chat'}>
      {active === 'chat' && <PublicChatbotModule apiBaseUrl={apiBaseUrl} texts={messages} />}
    </div>
    <div className="esap-chatbot-workspace__panel" role="tabpanel" id={`${prefix}-panel-metrics`} aria-labelledby={`${prefix}-metrics`} hidden={active !== 'metrics'} tabIndex={0}>
      {active === 'metrics' && <ChatbotMetrics apiBaseUrl={apiBaseUrl} />}
    </div>
  </div>;
}

export const ChatbotModule: React.FC<ChatbotModuleProps> = (props) => {
  const { apiBaseUrl, isWidget, messages, canEditMessages, canViewMetrics, userId, userEmail } = props;
  const settingsKey = `${apiBaseUrl ?? ''}:${userId || userEmail || ''}`;
  return canViewMetrics && !isWidget
    ? <ChatbotWorkspace key={settingsKey} {...props} />
    : <PublicChatbotModule apiBaseUrl={apiBaseUrl} isWidget={isWidget} texts={messages}
      messageSettingsKey={canEditMessages && !isWidget ? settingsKey : undefined} />;
};

export default ChatbotModule;
