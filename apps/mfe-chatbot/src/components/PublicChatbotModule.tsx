import React, { useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUp, BookOpen, Bot, Building2, ChevronRight, ClipboardCheck,
  Compass, FileText, Globe, GraduationCap, HeartHandshake, Info, Landmark, Laptop, Lightbulb,
  Loader2, Megaphone, MessageCircle, MessagesSquare, Plus, Scale, Search, ShieldCheck, ShoppingBag,
  Sparkles, Target, ThumbsDown, ThumbsUp, Users, X,
} from 'lucide-react';
import { ChatMessageText } from './ChatMessageText';
import { chatbotProcesses, isProcessTitleClearlyUnrelated, type ChatbotProcess } from './chatbotProcesses';
import { defaultMessages } from './chatbotMessages';
import { ChatbotMessageSettings } from './ChatbotMessageSettings';
import { getTransientChat, type ChatView } from '../state/transientChat';

function normalizeSearch(text: string) {
  return text.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
}

const processSearch = chatbotProcesses.map((process) => ({
  process,
  text: normalizeSearch([process.name, ...process.questions].join(' ')),
}));

const processIcons = {
  adquisicion: ShoppingBag, bienestar: HeartHandshake, comunicacion: Megaphone, direccionamiento: Compass,
  efectividad: Target, evaluacion: ClipboardCheck, formacion: GraduationCap, administrativa: Building2,
  talento: Users, financiera: Landmark, global: Globe, legal: Scale, investigacion: Lightbulb,
  proyeccion: MessagesSquare, recursos: BookOpen, ciudadania: MessageCircle, digital: Laptop,
};

// Solo se agrupan las referencias que ya vienen en la respuesta. Los enlaces
// siguen pasando por el mismo renderizador que valida su protocolo y destino.
function AnswerText({ text }: { text: string }) {
  const section = /\n\n(\*\*(?:Formato relacionado|Fuentes de Isolución|Consulta el respaldo en Isolución|Documentación de referencia|Referencia de Isolución)\*\*|Fuentes de Isolución:)\n+(?=\[\d+\])/.exec(text);
  if (!section) return <ChatMessageText text={text} />;
  return <>
    <ChatMessageText text={text.slice(0, section.index)} />
    <div className="esap-chatbot-temporary__sources">
      <div><FileText size={15} aria-hidden="true" /><ChatMessageText text={section[1]} /></div>
      <ChatMessageText text={text.slice(section.index + section[0].length)} />
    </div>
  </>;
}

function alignExchange(container: HTMLElement, latest: Element) {
  // Si la pregunta ocupa casi toda la pantalla, priorizar el comienzo de la respuesta.
  const answer = latest.querySelector('.esap-chatbot-temporary__answer');
  const target = answer && answer.getBoundingClientRect().top - latest.getBoundingClientRect().top > container.clientHeight / 2
    ? answer : latest;
  container.scrollTop += target.getBoundingClientRect().top - container.getBoundingClientRect().top - 12;
}

export function PublicChatbotModule({ apiBaseUrl, isWidget = false, texts, messageSettingsKey, authenticatedConsent = false }: {
  apiBaseUrl?: string;
  isWidget?: boolean;
  texts?: Record<string, string>;
  messageSettingsKey?: string;
  authenticatedConsent?: boolean;
}) {
  const copy = { ...defaultMessages, ...texts };
  const questionGuide = copy.placeholderConsulta !== defaultMessages.placeholderConsulta ? copy.placeholderConsulta : undefined;
  const questionGuideId = useId();
  const unavailableId = `${questionGuideId}-process-unavailable`;
  const processLabel = (process: ChatbotProcess) => texts?.[`proceso.${process.id}`] ?? process.name;
  const session = getTransientChat(apiBaseUrl);
  const { messages, draft, draftFromOption, previousDraft, busy, error, view, processFilter, traceConsent } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const editing = view === 'conversation' && !!draft.trim() && !draftFromOption;
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterNavigation = useRef<ChatView | null>(null);
  const focusAfterSubmit = useRef<typeof session | null>(null);
  const showConversation = busy || view === 'conversation';
  const selectedProcess = chatbotProcesses.find((process) => process.id === view);
  const selectedLabel = selectedProcess && processLabel(selectedProcess);
  const selectedUnavailable = selectedProcess && selectedLabel !== undefined && isProcessTitleClearlyUnrelated(selectedProcess, selectedLabel);
  const lastExchange = messages.at(-1);
  const showToolbar = showConversation || view !== 'menu' || Boolean(lastExchange || draft || error);
  const searchTerms = normalizeSearch(processFilter.trim()).split(/\s+/).filter(Boolean);
  const visibleProcesses = processSearch.filter(({ process, text }) => {
    const searchable = `${text} ${normalizeSearch(processLabel(process))}`;
    return searchTerms.every(term => searchable.includes(term));
  });

  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field || window.CSS?.supports?.('field-sizing', 'content')) return;
    // En navegadores sin field-sizing, recalcular también al ampliar el widget.
    const fit = () => {
      field.style.height = 'auto';
      field.style.height = field.scrollHeight + 'px';
    };
    fit();
    if (!window.ResizeObserver) return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth !== width) {
        width = field.clientWidth;
        fit();
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [draft, busy]);

  useLayoutEffect(() => {
    const container = messagesRef.current;
    if (!container) return;
    const latest = showConversation && !busy ? container.querySelector('[role="log"] article:last-child') : null;
    if (latest) alignExchange(container, latest);
    else container.scrollTop = showConversation ? container.scrollHeight : 0;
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
    if (!latest || !window.ResizeObserver) return;
    // La expansión del chat y el teclado móvil cambian el espacio disponible.
    // Mantener el último turno visible sin interrumpir la lectura de los anteriores.
    let followLatest: 'start' | 'end' | null = 'start';
    const rememberPosition = () => {
      const gap = latest.getBoundingClientRect().top - container.getBoundingClientRect().top;
      const atEnd = container.scrollHeight - container.scrollTop - container.clientHeight < 2;
      followLatest = atEnd && gap < 0 ? 'end' : atEnd || Math.abs(gap - 12) <= 2 ? 'start' : null;
    };
    const observer = new ResizeObserver(() => {
      if (!followLatest || !container.clientHeight) return;
      if (followLatest === 'end') container.scrollTop = container.scrollHeight;
      else alignExchange(container, latest);
    });
    container.addEventListener('scroll', rememberPosition, { passive: true });
    observer.observe(container);
    return () => {
      observer.disconnect();
      container.removeEventListener('scroll', rememberPosition);
    };
  }, [session, view, showConversation, messages.length, busy]);

  function navigate(next: ChatView) {
    focusAfterNavigation.current = view;
    session.navigate(next);
  }

  function optionProps(question: string) {
    return {
      disabled: editing,
      title: editing ? 'Envía o borra tu borrador para elegir otra pregunta' : undefined,
      'aria-pressed': !!draftFromOption && draft === question,
      onClick: () => {
        session.chooseQuestion(question);
        inputRef.current?.focus({ preventScroll: true });
      },
    };
  }

  function startNewConversation() {
    session.reset();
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
    void session.send(authenticatedConsent);
  }

  return <section className={`esap-chatbot-module esap-chatbot-temporary ${isWidget ? 'esap-chatbot-module--widget' : 'esap-chatbot-temporary--page'}`} aria-label="Asistente ESAP">
    {messageSettingsKey !== undefined && <ChatbotMessageSettings key={messageSettingsKey} apiBaseUrl={apiBaseUrl} />}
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
            <p className="esap-chatbot-module__bubble esap-chatbot-temporary__question"><span className="esap-chatbot-temporary__sr">Tú: </span>{message.question}</p>
            <div className="esap-chatbot-module__bubble esap-chatbot-temporary__answer">
              <div className="esap-chatbot-temporary__author"><Bot size={17} aria-hidden="true" />Asistente ESAP</div>
              {message.plainText ? message.answer : <AnswerText text={message.answer} />}
              {message.traceReference && <p className="esap-chatbot-audit-reference">Referencia de auditoría <code>{message.traceReference}</code></p>}
              {message.traceTextUnavailable && <p className="esap-chatbot-audit-reference">El texto de esta consulta no quedó disponible para auditoría.</p>}
              {message.ratingToken && <div className="esap-chatbot-rating" role="group" aria-label="Valorar respuesta">
                {message.rating === 'saved' ? <span role="status">Gracias por valorar la respuesta.</span> : <>
                  <span>¿La respuesta fue correcta?</span>
                  <button type="button" aria-label="Sí, fue correcta" disabled={message.rating === 'saving'}
                    onClick={() => void session.rate(message.ratingToken!, true)}><ThumbsUp size={15} aria-hidden="true" /></button>
                  <button type="button" aria-label="No fue correcta" disabled={message.rating === 'saving'}
                    onClick={() => void session.rate(message.ratingToken!, false)}><ThumbsDown size={15} aria-hidden="true" /></button>
                  {message.rating === 'error' && <span role="status">No pudimos registrar la valoración. Intenta de nuevo.</span>}
                </>}
              </div>}
            </div>
          </article>)}
        </div>
        {busy && <div className="esap-chatbot-temporary__exchange">
          <p className="esap-chatbot-module__bubble esap-chatbot-temporary__question" aria-hidden="true">{draft}</p>
          <p role="status" className="esap-chatbot-temporary__pending"><span aria-hidden="true"><i /><i /><i /></span>Preparando respuesta…</p>
        </div>}
        {!busy && !lastExchange?.plainText && !!lastExchange?.suggestions?.length && <div
          className="esap-chatbot-temporary__followup" role="group" aria-label="Ampliar información">
          {lastExchange.suggestions.map(item =>
            <button key={item} type="button" className="esap-chatbot-guide__button" {...optionProps(item)}>{item}</button>
          )}
        </div>}
      </> : <div className="esap-chatbot-guide">
        {selectedUnavailable ? <div className="esap-chatbot-guide__category esap-chatbot-guide__category--unavailable">
          <Info size={20} aria-hidden="true" />
          <div>
            <h3 className="esap-chatbot-guide__title" ref={headingRef} tabIndex={-1} aria-describedby={unavailableId}>{selectedLabel}</h3>
            <p id={unavailableId} className="esap-chatbot-guide__description">
              No hay información asociada a esta opción. Vuelve al menú o escribe una consulta sobre los servicios de la ESAP.
            </p>
          </div>
        </div> : selectedProcess ? <>
          <div className="esap-chatbot-guide__category">
            <h3 className="esap-chatbot-guide__title" ref={headingRef} tabIndex={-1}>{selectedLabel}</h3>
            {selectedLabel !== selectedProcess.name && <p className="esap-chatbot-guide__official-name">{selectedProcess.name}</p>}
            <p className="esap-chatbot-guide__description">{copy.guiaPreguntas}</p>
          </div>
          <ul className="esap-chatbot-guide__list esap-chatbot-guide__questions" aria-label="Preguntas frecuentes">
            {selectedProcess.questions.map((question) => <li key={question}>
              <button type="button" className="esap-chatbot-guide__button" {...optionProps(question)}>
                <span>{question}</span><ArrowRight size={16} aria-hidden="true" />
              </button>
            </li>)}
          </ul>
        </> : <>
          <div className="esap-chatbot-guide__welcome">
            <span className="esap-chatbot-guide__icon"><Sparkles size={21} aria-hidden="true" /></span>
            <div>
              <h3 className="esap-chatbot-guide__title" ref={headingRef} tabIndex={-1}>{copy.saludo}</h3>
              <p className="esap-chatbot-guide__description">{copy.guiaInicio}</p>
            </div>
          </div>
          <nav aria-label={copy.tituloMenu}>
            <div className="esap-chatbot-guide__menu-heading">
              <h4 className="esap-chatbot-guide__label">{copy.tituloMenu}</h4>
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
              {visibleProcesses.map(({ process }) => {
                const label = processLabel(process);
                const renamed = label !== process.name;
                const officialNameId = `${questionGuideId}-${process.id}`;
                const ProcessIcon = processIcons[process.id];
                return <li key={process.id}>
                  <button type="button" className="esap-chatbot-guide__button" data-process={process.id} onClick={() => navigate(process.id)}
                    aria-label={renamed ? label : undefined} aria-describedby={renamed ? officialNameId : undefined}>
                    <ProcessIcon className="esap-chatbot-guide__process-icon" size={17} aria-hidden="true" />
                    <span>
                      {label}
                      {renamed && <span id={officialNameId} className="esap-chatbot-guide__official-name">{process.name}</span>}
                    </span><ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>;
              })}
            </ul>
          </nav>
        </>}
      </div>}
    </div>
    {error && <div role="alert" className="esap-chatbot-module__notice esap-chatbot-temporary__error">{error} Tu consulta sigue en el campo de texto.</div>}
    <div className="esap-chatbot-module__composer">
      {questionGuide && <p id={questionGuideId} className="esap-chatbot-temporary__question-guide" tabIndex={0}>{questionGuide}</p>}
      <form className="esap-chatbot-temporary__question-form" onSubmit={submitQuestion}>
        <textarea ref={inputRef} aria-label="Mensaje para el asistente" rows={1} enterKeyHint="send"
          maxLength={2000} value={busy ? '' : draft} disabled={busy}
          aria-describedby={questionGuide ? questionGuideId : undefined}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            event.preventDefault();
            if (!event.repeat) event.currentTarget.form?.requestSubmit();
          }}
          onChange={event => session.setDraft(event.target.value)} placeholder={defaultMessages.placeholderConsulta} />
        {!busy && draft.length >= 1800 && <span className="esap-chatbot-temporary__count" aria-label="Caracteres usados">{draft.length}/2000</span>}
        <button type="submit" disabled={busy || !draft.trim()} aria-label="Enviar" title="Enviar">
          {busy ? <Loader2 size={20} aria-hidden="true" /> : <ArrowUp size={21} strokeWidth={2.4} aria-hidden="true" />}
          <span>Enviar</span>
        </button>
      </form>
      {previousDraft && !busy ? <button type="button" className="esap-chatbot-temporary__undo" onClick={() => {
        session.setDraft(previousDraft);
        inputRef.current?.focus({ preventScroll: true });
      }}>Recuperar mi borrador</button> :
        <p className="esap-chatbot-temporary__hint"><span>Conversación temporal · </span>Se borra al recargar</p>}
      <details className="esap-chatbot-audit-notice">
        <summary><ShieldCheck size={14} aria-hidden="true" />Auditoría y privacidad{traceConsent && ' · Autorización activa'}<ChevronRight size={13} aria-hidden="true" /></summary>
        <p>Se registra la fecha, el resultado y las fuentes. Puedes autorizar que Calidad revise también el texto de tu próxima consulta y su respuesta durante un máximo de 30 días.
          {authenticatedConsent && ' Si autorizas, el registro incluirá el identificador de tu cuenta.'}</p>
        <label><input type="checkbox" checked={traceConsent === true} disabled={busy}
          onChange={event => session.setTraceConsent(event.target.checked)} />Autorizo guardar el texto de mi próxima consulta y su respuesta para auditoría.</label>
        <p>Evita incluir datos personales o sensibles. Usa la referencia de auditoría si necesitas ejercer tus derechos según la{' '}
          <a href="https://www.esap.edu.co/ley-de-transparencia-y-acceso-a-la-informacion/politica-proteccion-datos-personales/" target="_blank" rel="noopener noreferrer">política de protección de datos de la ESAP</a>.</p>
      </details>
    </div>
  </section>;
}
