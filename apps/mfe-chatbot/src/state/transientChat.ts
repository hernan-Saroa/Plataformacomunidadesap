import { ChatbotHttpError, ChatbotServiceError, createChatbotService, resolveChatbotGatewayBaseUrl } from '../services/chatbot.service';
import type { ChatbotProcessId } from '../components/chatbotProcesses';

type Exchange = {
  question: string;
  answer: string;
  followup?: boolean;
  rephrased?: boolean;
  suggestions?: string[];
  plainText?: boolean;
  ratingToken?: string;
  traceReference?: string;
  traceTextUnavailable?: boolean;
  rating?: 'saving' | 'saved' | 'error';
};
export type ChatView = 'menu' | 'conversation' | ChatbotProcessId;
type Snapshot = {
  messages: Exchange[];
  draft: string;
  draftFromOption?: boolean;
  previousDraft?: string;
  busy: boolean;
  error: string;
  view: ChatView;
  processFilter: string;
  traceConsent?: boolean;
};
const initialState: Snapshot = { messages: [], draft: '', busy: false, error: '', view: 'menu', processFilter: '' };
const followupAspects = ['Requisitos', 'Soportes', 'Plazos', 'Fuente'];
const isGuidedFollowup = (question: string) => followupAspects.some(aspect => aspect.toLowerCase() === question.toLowerCase());
const isPhaseFollowup = (question: string) => /^[¿¡]?(?:y )?(?:en|para) (?:la )?(?:fase|etapa) (?:(?:de|del|la|el) ){0,3}[a-z]{4,40}[?.!\s]*$/
  .test(question.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim());

// Memoria del documento actual, compartida entre vistas. Una recarga la destruye.
class TransientChat {
  private state = initialState;
  private listeners = new Set<() => void>();
  private revision = 0;
  private api;
  constructor(gateway: string) { this.api = createChatbotService(gateway); }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(change: Partial<Snapshot>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach(listener => listener());
  }
  setDraft = (draft: string) => {
    if (!this.state.busy) this.update({ draft: draft.slice(0, 2000), draftFromOption: false, previousDraft: undefined });
  };
  chooseQuestion = (question: string) => {
    const { busy, draft, draftFromOption, previousDraft } = this.state;
    if (busy) return;
    this.update({ draft: question, draftFromOption: true, error: '',
      previousDraft: draftFromOption ? previousDraft : draft.trim() ? draft : undefined });
  };
  setProcessFilter = (processFilter: string) => this.update({ processFilter });
  setTraceConsent = (traceConsent: boolean) => { if (!this.state.busy) this.update({ traceConsent }); };
  navigate = (view: ChatView) => { if (!this.state.busy) this.update({ view }); };
  reset = () => { ++this.revision; this.update(initialState); };

  private historyFor(question: string): Exchange[] {
    // «No entendí» sigue visible, pero no sustituye el detalle si se vuelve a pedir una aclaración.
    const messages = this.state.messages.filter(message => !message.rephrased);
    if (!messages.at(-1)?.followup && !isGuidedFollowup(question) && !isPhaseFollowup(question)) return messages.slice(-2);
    let phase: Exchange | undefined;
    // Una petición de aclaración puede referirse al último detalle y no al trámite entero.
    const last = messages.at(-1);
    const detail = last?.followup && !isGuidedFollowup(question) && !isPhaseFollowup(question) ? last : undefined;
    for (let index = messages.length - 1; index >= 0; index--) {
      const message = messages[index];
      if (isPhaseFollowup(message.question)) phase ??= message;
      else if (!message.followup && !isGuidedFollowup(message.question)) {
        const context = phase ?? detail;
        return context ? [message, context] : [message];
      }
    }
    return messages.slice(-2);
  }

  rate = async (token: string, correct: boolean) => {
    const exchange = this.state.messages.find(message => message.ratingToken === token);
    if (!exchange || exchange.rating === 'saving' || exchange.rating === 'saved') return;
    const revision = this.revision;
    const setRating = (rating: Exchange['rating']) => {
      if (revision !== this.revision) return;
      this.update({ messages: this.state.messages.map(message => message.ratingToken === token ? { ...message, rating } : message) });
    };
    setRating('saving');
    try {
      await this.api.valorarRespuesta(token, correct);
      setRating('saved');
    } catch {
      setRating('error');
    }
  };

  send = async (authenticatedConsent = false) => {
    const question = this.state.draft.trim();
    if (!question || this.state.busy) return;
    const revision = this.revision;
    const history = this.historyFor(question);
    const consent = this.state.traceConsent === true;
    this.update({ busy: true, error: '' });
    try {
      const result = await this.api.consultarPublico(question,
        history.map((message) => ({ pregunta: message.question, respuesta: message.answer })), consent, authenticatedConsent);
      if (revision !== this.revision) return;
      const answer = result.respuesta;
      const messages = this.state.messages;
      this.update({
        messages: [...messages, { question, answer, followup: result.seguimiento, rephrased: result.reformulacion,
          suggestions: [...new Set(result.sugerencias?.filter(label => followupAspects.includes(label)))],
          plainText: result.tipo === 'despedida', ratingToken: result.tokenValoracion,
          traceReference: result.referenciaTrazabilidad, traceTextUnavailable: consent && !result.referenciaTrazabilidad }],
        draft: '', draftFromOption: false, previousDraft: undefined, view: 'conversation', traceConsent: false,
      });
    } catch (failure) {
      if (revision !== this.revision) return;
      this.update({ error: failure instanceof ChatbotHttpError && failure.status === 404
        ? 'El asistente no está habilitado en este momento.'
        : failure instanceof ChatbotHttpError && [401, 403].includes(failure.status)
          ? 'El asistente no está disponible en este momento. Intenta nuevamente más tarde.'
          : failure instanceof ChatbotHttpError || failure instanceof ChatbotServiceError ? failure.message
            : 'No se pudo consultar el asistente. Intenta nuevamente.' });
    } finally { if (revision === this.revision) this.update({ busy: false }); }
  };
}

const sessions = new Map<string, TransientChat>();
export function getTransientChat(apiBaseUrl?: string) {
  const gateway = new URL(resolveChatbotGatewayBaseUrl(apiBaseUrl), window.location.origin).toString().replace(/\/+$/, '');
  let session = sessions.get(gateway);
  if (!session) { session = new TransientChat(gateway); sessions.set(gateway, session); }
  return session;
}
