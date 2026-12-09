import React from 'react';
import { PublicChatbotModule } from './PublicChatbotModule';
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
}

export const ChatbotModule: React.FC<ChatbotModuleProps> = ({ apiBaseUrl, isWidget, messages, canEditMessages, userId, userEmail }) =>
  <PublicChatbotModule apiBaseUrl={apiBaseUrl} isWidget={isWidget} texts={messages}
    messageSettingsKey={canEditMessages && !isWidget ? `${apiBaseUrl ?? ''}:${userId || userEmail || ''}` : undefined} />;

export default ChatbotModule;
