import React, { useId, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, LayoutGrid, ListTree, LoaderCircle, MessagesSquare, MessageSquareText, RotateCcw, Settings2 } from 'lucide-react';
import { ChatbotHttpError, createChatbotService, resolveChatbotGatewayBaseUrl, type ChatbotMessageSettings as Settings } from '../services/chatbot.service';
import { messageGroups } from './chatbotMessages';
import { isProcessTitleClearlyUnrelated } from './chatbotProcesses';

const fields = messageGroups.flatMap(group => group.fields);
const initiallyExpanded = messageGroups.filter(group => group.initiallyOpen).map(group => group.id);
const groupIcons = { welcome: MessagesSquare, menu: ListTree, processes: LayoutGrid };

function formValues(messages: Settings['mensajes'] = {}): Record<string, string> {
  return Object.fromEntries(fields.map(field => [field.key, messages[field.key] ?? field.initial]));
}

function settingsError(error: unknown, fallback: string): { text: string; status?: number } {
  if (error instanceof ChatbotHttpError) {
    if (error.status === 401) return { status: 401, text: 'No se pudo validar tu sesión. Vuelve a iniciar sesión y abre el editor.' };
    if (error.status === 403) return { status: 403, text: 'Tu cuenta ya no tiene permiso para editar los mensajes del chatbot.' };
    if (error.status === 409) return { status: 409, text: 'Otra persona publicó cambios. Carga la versión publicada para continuar.' };
    if (error.status === 400) return { status: 400, text: 'Revisa el contenido y la longitud de los textos.' };
  }
  return { text: fallback };
}

export function ChatbotMessageSettings({ apiBaseUrl }: { apiBaseUrl?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const loadRevision = useRef(0);
  const title = useId();
  const description = useId();
  const [settings, setSettings] = useState<Settings>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<ReturnType<typeof settingsError>>();
  const [notice, setNotice] = useState<{ kind: 'published' } | { kind: 'restored'; field: string }>();
  const [restoredFields, setRestoredFields] = useState<Set<string>>(() => new Set());
  const [expandedGroups, setExpandedGroups] = useState(() => new Set(initiallyExpanded));
  const baseline = settings && formValues(settings.mensajes);
  const changed = baseline && (restoredFields.size > 0 || fields.some(field => draft[field.key].trim() !== baseline[field.key]));
  const valid = settings && fields.every(field => /[^\s\p{Cf}]/u.test(draft[field.key]) && draft[field.key].length <= field.max);
  const conflict = error?.status === 409;

  async function load() {
    const revision = ++loadRevision.current;
    heading.current?.focus({ preventScroll: true });
    setSettings(undefined);
    setLoading(true);
    setError(undefined);
    setNotice(undefined);
    setRestoredFields(new Set());
    setExpandedGroups(new Set(initiallyExpanded));
    try {
      const published = await createChatbotService(apiBaseUrl).obtenerMensajes();
      if (revision !== loadRevision.current) return;
      setDraft(formValues(published.mensajes));
      setSettings(published);
    } catch (failure) {
      if (revision === loadRevision.current) setError(settingsError(failure, 'No se pudieron cargar los mensajes del chatbot.'));
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  }

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || !baseline || !valid || !changed || conflict || saving.current) return;
    saving.current = true;
    setPublishing(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const gateway = resolveChatbotGatewayBaseUrl(apiBaseUrl);
      const mensajes = { ...settings.mensajes };
      for (const field of fields) {
        const value = draft[field.key].trim();
        if (value === baseline[field.key] && !restoredFields.has(field.key)) continue;
        if (value === field.initial) delete mensajes[field.key];
        else mensajes[field.key] = value;
      }
      const published = await createChatbotService(apiBaseUrl).guardarMensajes({ version: settings.version, mensajes });
      setDraft(formValues(published.mensajes));
      setSettings(published);
      setRestoredFields(new Set());
      window.dispatchEvent(new CustomEvent('esap:chatbot-config-changed', {
        detail: { ...published, gateway },
      }));
      setNotice({ kind: 'published' });
    } catch (failure) {
      if (failure instanceof ChatbotHttpError && failure.status === 403) setSettings(undefined);
      setError(settingsError(failure, 'No se pudo confirmar la publicación. Revisa los mensajes antes de volver a guardar.'));
    } finally {
      saving.current = false;
      setPublishing(false);
    }
  }

  function restoreField(field: (typeof fields)[number]) {
    if (!settings || conflict || saving.current) return;
    const hasOverride = Object.hasOwn(settings.mensajes, field.key);
    if (draft[field.key] === field.initial && (!hasOverride || restoredFields.has(field.key))) return;
    setDraft(previous => ({ ...previous, [field.key]: field.initial }));
    if (hasOverride) setRestoredFields(previous => new Set(previous).add(field.key));
    setError(undefined);
    setNotice({ kind: 'restored', field: field.label });
  }

  function open() {
    dialog.current?.showModal();
    void load();
  }

  function toggleGroup(id: (typeof messageGroups)[number]['id']) {
    setExpandedGroups(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return <>
    <div className="esap-chatbot-module__toolbar esap-chatbot-settings__toolbar">
      <button type="button" ref={trigger} aria-haspopup="dialog" onClick={open}>
        <Settings2 size={16} aria-hidden="true" />Editar mensajes
      </button>
    </div>
    <dialog ref={dialog} className="esap-chatbot-settings" aria-labelledby={title} aria-describedby={description}
      onCancel={event => { if (saving.current) event.preventDefault(); }}
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <form onSubmit={publish}>
        <header className="esap-chatbot-settings__header">
          <span className="esap-chatbot-settings__icon"><MessageSquareText size={23} aria-hidden="true" /></span>
          <div>
            <h2 ref={heading} id={title} tabIndex={-1}>Mensajes del chatbot</h2>
            <p id={description}>Personaliza los textos que verá cualquier persona al usar el asistente.</p>
          </div>
        </header>
        <div className="esap-chatbot-settings__fields">
          {loading && <p role="status" className="esap-chatbot-settings__loading"><LoaderCircle size={18} aria-hidden="true" />Cargando mensajes…</p>}
          {settings && messageGroups.map(group => {
            const GroupIcon = groupIcons[group.id];
            const groupLabelId = `${title}-${group.id}`;
            const panelId = `${groupLabelId}-panel`;
            const expanded = expandedGroups.has(group.id);
            return <section key={group.id} data-expanded={expanded} className={`esap-chatbot-settings__section esap-chatbot-settings__section--${group.id}`}>
              <h3 className="esap-chatbot-settings__section-heading">
                <button type="button" className="esap-chatbot-settings__section-toggle"
                  aria-expanded={expanded} aria-controls={panelId} aria-labelledby={groupLabelId}
                  aria-describedby={`${groupLabelId}-description`} onClick={() => toggleGroup(group.id)}>
                  <span className="esap-chatbot-settings__section-icon"><GroupIcon size={18} aria-hidden="true" /></span>
                  <span className="esap-chatbot-settings__section-text">
                    <span id={groupLabelId} className="esap-chatbot-settings__section-title">{group.label}</span>
                    <span id={`${groupLabelId}-description`} className="esap-chatbot-settings__section-description">{group.description}</span>
                  </span>
                  <span className="esap-chatbot-settings__section-indicator"><ChevronDown size={16} aria-hidden="true" /></span>
                </button>
              </h3>
              <div id={panelId} aria-hidden={!expanded} className="esap-chatbot-settings__section-panel">
                <div className="esap-chatbot-settings__section-content">
                  <fieldset disabled={!expanded || publishing} aria-labelledby={groupLabelId} className="esap-chatbot-settings__group">
                    {group.fields.map(field => {
                      const value = draft[field.key];
                      const canRestore = !publishing && !conflict && (value !== field.initial ||
                        (Object.hasOwn(settings.mensajes, field.key) && !restoredFields.has(field.key)));
                      const fieldId = `${title}-${field.key}`;
                      const hintId = `${fieldId}-hint`;
                      const warningId = `${fieldId}-warning`;
                      const showTitleWarning = field.process && value.trim() && isProcessTitleClearlyUnrelated(field.process, value);
                      const props = {
                        id: fieldId, required: true, maxLength: field.max, value,
                        'aria-describedby': showTitleWarning ? `${hintId} ${warningId}` : hintId,
                        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                          const value = event.currentTarget.value;
                          setDraft(previous => ({ ...previous, [field.key]: value }));
                          if (restoredFields.has(field.key)) {
                            setRestoredFields(previous => {
                              const next = new Set(previous);
                              next.delete(field.key);
                              return next;
                            });
                          }
                          setNotice(undefined);
                        },
                      };
                      return <div className="esap-chatbot-settings__field" key={field.key}>
                        <div className="esap-chatbot-settings__field-heading">
                          <label htmlFor={fieldId}>{field.label}</label>
                          <button type="button" className="esap-chatbot-settings__restore"
                            aria-label={`Restaurar texto original de ${field.label}`} aria-disabled={!canRestore}
                            tabIndex={canRestore ? 0 : -1} onClick={() => restoreField(field)}>
                            <RotateCcw size={14} aria-hidden="true" />Restaurar
                          </button>
                        </div>
                        {field.multiline ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}
                        <small id={hintId}>
                          {field.key === 'despedida' && <span>Se envía al escribir «adiós» o «hasta luego».</span>}
                          <span className="esap-chatbot-settings__count">{value.length} de {field.max}</span>
                        </small>
                        {showTitleWarning && <p id={warningId} className="esap-chatbot-settings__title-warning">
                          <AlertCircle size={15} aria-hidden="true" />
                          <span>Con este nombre el chatbot mostrará un aviso. Usa un título que identifique este proceso.</span>
                        </p>}
                      </div>;
                    })}
                  </fieldset>
                </div>
              </div>
            </section>;
          })}
        </div>
        <footer>
          {error && <p role="alert" className="esap-chatbot-settings__feedback"><AlertCircle size={17} aria-hidden="true" />{error.text}</p>}
          {notice?.kind === 'published' && <p role="status" className="esap-chatbot-settings__feedback"><Check size={17} aria-hidden="true" />Cambios publicados en el chatbot.</p>}
          {notice?.kind === 'restored' && <p role="status" className="esap-chatbot-settings__feedback esap-chatbot-settings__feedback--restore">
            <RotateCcw size={17} aria-hidden="true" />{changed
              ? `Se cargó el texto original de «${notice.field}». Guarda y publica para aplicar los cambios.`
              : `«${notice.field}» vuelve a mostrar el texto original.`}
          </p>}
          <div className="esap-chatbot-settings__actions">
            <button type="button" disabled={publishing} onClick={() => dialog.current?.close()}>Cerrar</button>
            {conflict || (!settings && error && error.status !== 403) ?
              <button type="button" className="esap-chatbot-settings__primary" onClick={() => void load()}>
                {conflict ? 'Descartar borrador y recargar' : 'Reintentar carga'}
              </button> : settings && <button type="submit" className="esap-chatbot-settings__primary" disabled={!changed || !valid || publishing}>
                {publishing && <LoaderCircle size={16} aria-hidden="true" />}
                {publishing ? 'Publicando…' : 'Guardar y publicar'}
              </button>}
          </div>
        </footer>
      </form>
    </dialog>
  </>;
}
