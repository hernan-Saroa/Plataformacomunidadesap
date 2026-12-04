import React, { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, Bot, ChevronRight, MessageCircle, Plus, Search, Send, X } from 'lucide-react';
import { ChatMessageText } from './ChatMessageText';
import { chatbotProcesses } from './chatbotProcesses';
import { getTransientChat, type ChatView } from '../state/transientChat';

function normalizeSearch(text: string) {
  return text.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
}

const processSearch = chatbotProcesses.map((process) => ({
  process,
  text: normalizeSearch([process.name, ...process.questions].join(' ')),
}));

export function PublicChatbotModule({ apiBaseUrl, isWidget = false }: { apiBaseUrl?: string; isWidget?: boolean }) {
  const session = getTransientChat(apiBaseUrl);
  const { messages, draft, busy, error, view, processFilter } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterNavigation = useRef<ChatView | null>(null);
  const focusAfterSubmit = useRef<typeof session | null>(null);
  const showConversation = busy || view === 'conversation';
  const selectedProcess = chatbotProcesses.find((process) => process.id === view);
  const lastExchange = messages.at(-1);
  const showToolbar = showConversation || view !== 'menu' || Boolean(lastExchange || draft || error);
  const searchTerms = normalizeSearch(processFilter.trim()).split(/\s+/).filter(Boolean);
  const visibleProcesses = processSearch.filter(({ text }) => searchTerms.every((term) => text.includes(term)));

  useLayoutEffect(() => {
    const container = messagesRef.current;
    if (!container) return;
    container.scrollTop = showConversation ? container.scrollHeight : 0;
    const previousView = focusAfterNavigation.current;
    if (previousView) {
      focusAfterNavigation.current = null;
      const previousProcess = view === 'menu'
        ? container.querySelector<HTMLButtonElement>(`[data-process="${previousView}"]`)
        : null;
      if (previousProcess) previousProcess.focus();
      else (headingRef.current ?? container).focus({ preventScroll: true });
    }
    if (!busy) {
      const restoreFocus = focusAfterSubmit.current === session;
      focusAfterSubmit.current = null;
      if (restoreFocus && document.activeElement === document.body && !container.closest('[inert], [aria-hidden="true"]')) {
        inputRef.current?.focus({ preventScroll: true });
      }
    }
  }, [session, view, showConversation, messages, busy]);

  function navigate(next: ChatView) {
    focusAfterNavigation.current = view;
    session.navigate(next);
  }

  function draftQuestion(question: string) {
    session.setDraft(question);
    inputRef.current?.focus({ preventScroll: true });
  }

  function startNewConversation() {
    session.reset();
    inputRef.current?.focus({ preventScroll: true });
  }

  function expandQuestion() {
    session.prepareFollowup();
    inputRef.current?.focus({ preventScroll: true });
  }

  function clearFilter() {
    session.setProcessFilter('');
    filterRef.current?.focus({ preventScroll: true });
  }

  function submitQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !draft.trim()) return;
    if (event.currentTarget.contains(document.activeElement)) focusAfterSubmit.current = session;
    void session.send();
  }

  return <section className={`esap-chatbot-module esap-chatbot-temporary ${isWidget ? 'esap-chatbot-module--widget' : 'esap-chatbot-temporary--page'}`} aria-label="Asistente ESAP">
    {showToolbar && <nav className="esap-chatbot-module__toolbar esap-chatbot-temporary__navigation" aria-label="Navegación del asistente">
      {(view !== 'menu' || busy) && <button type="button" disabled={busy} onClick={() => navigate('menu')}>
        <ArrowLeft size={16} aria-hidden="true" />Volver al menú
      </button>}
      {!showConversation && lastExchange && <button type="button" onClick={() => navigate('conversation')}>
        <MessageCircle size={16} aria-hidden="true" />Ver conversación
      </button>}
      <button type="button" className="esap-chatbot-temporary__restart" disabled={busy} onClick={startNewConversation}>
        <Plus size={16} aria-hidden="true" />Nueva conversación
      </button>
    </nav>}
    <div ref={messagesRef} className="esap-chatbot-module__messages esap-chatbot-temporary__messages"
      tabIndex={showConversation ? 0 : undefined} role={showConversation ? 'region' : undefined}
      aria-label={showConversation ? 'Conversación' : undefined}>
      {showConversation ? <>
        <div role="log" aria-label="Mensajes de la conversación" aria-relevant="additions text">
          {messages.map((message, index) => <article key={index} className="esap-chatbot-temporary__exchange">
            <p className="esap-chatbot-module__bubble esap-chatbot-temporary__question"><strong>Tú: </strong>{message.question}</p>
            <div className="esap-chatbot-module__bubble esap-chatbot-temporary__answer">
              <strong>Asistente: </strong>
              {message.detailsUnavailable
                ? 'No tengo detalles adicionales para esta consulta. Puedes preguntar por otro aspecto del trámite.'
                : <ChatMessageText text={message.answer} />}
            </div>
          </article>)}
        </div>
        {busy && <div className="esap-chatbot-temporary__exchange">
          <p className="esap-chatbot-module__bubble esap-chatbot-temporary__question" aria-hidden="true"><strong>Tú: </strong>{draft}</p>
          <p role="status" className="esap-chatbot-temporary__pending">Preparando respuesta…</p>
        </div>}
        {!busy && lastExchange && <div className="esap-chatbot-temporary__followup">
          <button type="button" className="esap-chatbot-guide__button" onClick={expandQuestion}>
            Ampliar información<ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>}
      </> : <div className="esap-chatbot-guide">
        {selectedProcess ? <>
          <div className="esap-chatbot-guide__category">
            <h3 className="esap-chatbot-guide__title" ref={headingRef} tabIndex={-1}>{selectedProcess.name}</h3>
            <p className="esap-chatbot-guide__description">Elige una pregunta para editarla o escribe la tuya.</p>
          </div>
          <ul className="esap-chatbot-guide__list esap-chatbot-guide__questions" aria-label="Preguntas frecuentes">
            {selectedProcess.questions.map((question) => <li key={question}>
              <button type="button" className="esap-chatbot-guide__button" onClick={() => draftQuestion(question)}>
                <span>{question}</span><ArrowRight size={16} aria-hidden="true" />
              </button>
            </li>)}
          </ul>
        </> : <>
          <div className="esap-chatbot-guide__welcome">
            <span className="esap-chatbot-guide__icon"><Bot size={22} aria-hidden="true" /></span>
            <div>
              <h3 className="esap-chatbot-guide__title" ref={headingRef} tabIndex={-1}>¡Hola! Soy el asistente virtual de la ESAP</h3>
              <p className="esap-chatbot-guide__description">Elige un proceso para ver preguntas frecuentes o escribe tu propia consulta.</p>
            </div>
          </div>
          <nav aria-label="Procesos institucionales">
            <div className="esap-chatbot-guide__menu-heading">
              <h4 className="esap-chatbot-guide__label">Procesos institucionales</h4>
              <div className="esap-chatbot-guide__filter">
                <Search size={16} aria-hidden="true" />
                <input ref={filterRef} type="search" aria-label="Filtrar procesos por nombre o tema"
                  placeholder="Nombre o tema" value={processFilter}
                  onChange={(event) => session.setProcessFilter(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && processFilter && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.stopPropagation();
                      clearFilter();
                    }
                  }} />
                {processFilter && <button type="button" aria-label="Limpiar filtro" onClick={clearFilter}>
                  <X size={16} aria-hidden="true" />
                </button>}
              </div>
            </div>
            <p role="status" className="esap-chatbot-guide__filter-status">
              {searchTerms.length > 0 && (visibleProcesses.length === 0 ? 'No hay procesos que coincidan con el filtro.'
                : `${visibleProcesses.length} de ${chatbotProcesses.length} procesos`)}
            </p>
            <ul className="esap-chatbot-guide__list esap-chatbot-guide__processes">
              {visibleProcesses.map(({ process: { id, name } }) => <li key={id}>
                <button type="button" className="esap-chatbot-guide__button" data-process={id} onClick={() => navigate(id)}>
                  <span>{name}</span><ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>)}
            </ul>
          </nav>
        </>}
      </div>}
    </div>
    {error && <div role="alert" className="esap-chatbot-module__notice esap-chatbot-temporary__error">{error} Tu consulta sigue en el campo de texto.</div>}
    <div className="esap-chatbot-module__composer">
      <form className="esap-chatbot-temporary__question-form" onSubmit={submitQuestion}>
        <input ref={inputRef} aria-label="Mensaje para el asistente" type="text" maxLength={2000} value={draft} disabled={busy}
          onChange={event => session.setDraft(event.target.value)} placeholder="Escribe tu consulta…" />
        <button type="submit" disabled={busy || !draft.trim()}><Send size={16} aria-hidden="true" />Enviar</button>
      </form>
      <p className="esap-chatbot-temporary__hint">Conversación temporal · Se borra al recargar</p>
    </div>
  </section>;
}
