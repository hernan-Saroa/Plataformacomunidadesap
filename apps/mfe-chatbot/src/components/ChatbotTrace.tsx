import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, ClipboardCheck, ExternalLink, FileSearch, History, Info, LoaderCircle, MessageSquareText, Search, ShieldCheck } from 'lucide-react';
import { ChatbotHttpError, ChatbotServiceError, createChatbotService, type TraceAccess, type TraceChannel, type TraceDetail, type TraceReview, type TraceSummary } from '../services/chatbot.service';
import { ChatMessageText } from './ChatMessageText';
import './ChatbotTrace.css';

const date = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const reviews: Record<TraceReview, string> = {
  pendiente: 'Pendiente', respaldada: 'Respaldada', inconsistente: 'Inconsistente', no_verificable: 'No verificable',
};
const checks: Record<TraceSummary['verificacion'], string> = {
  sin_alertas: 'Sin alertas automáticas', alerta: 'Con alertas', sin_evidencia: 'Sin pasaje verificable', orientacion: 'Orientación institucional',
};
const alerts: Record<string, string> = {
  modelo_descartado: 'El servidor descartó una salida del modelo y entregó una respuesta alternativa.',
  cita_sin_pasaje: 'Una referencia de la respuesta carece de un pasaje asociado.',
  dato_sin_respaldo: 'Un dato numérico no coincide con el pasaje citado.',
  afirmacion_sin_cita: 'Hay un fragmento de la respuesta del modelo sin cita explícita.',
  pasaje_poco_relacionado: 'Un fragmento tiene poca coincidencia con el pasaje citado. Revisa si corresponde a una paráfrasis.',
};
const actions: Record<string, string> = {
  listar: 'Consultó el listado', detalle: 'Abrió el detalle', revisar: 'Guardó una revisión', accesos: 'Consultó los accesos', denegado: 'Acceso denegado',
};
const outcomes: Record<string, string> = {
  consultada: 'Fuente consultada', solo_metadatos: 'Ficha sin pasaje', sin_coincidencias: 'Sin coincidencias en Isolución',
  no_disponible: 'Fuente no disponible', tiempo_agotado: 'Tiempo de consulta agotado', ocupada: 'Fuente ocupada',
};
const engines: Record<string, string> = {
  'ollama-isolucion': 'Modelo con Isolución', 'isolucion-lectura-rapida': 'Pasaje de Isolución', 'isolucion-catalogo': 'Catálogo de Isolución',
  'isolucion-documentos': 'Consulta documental', 'plataforma-verificada': 'Orientación verificada', 'politica-institucional': 'Política institucional',
  'esap-knowledge-base': 'Orientación general', orientacion: 'Orientación general',
};
const canalLabel = { publico: 'Temporal sin cuenta asociada', autenticado: 'Autenticado' };
const checkDescription: Record<TraceSummary['verificacion'], string> = {
  sin_alertas: 'La comprobación no detectó alertas en los pasajes utilizados al responder.',
  alerta: 'Las señales automáticas requieren revisión de Calidad.',
  sin_evidencia: 'La respuesta no se generó a partir de un pasaje documental verificable.',
  orientacion: 'La respuesta ofrece orientación institucional.',
};
const label = (value: string, labels: Record<string, string>) => Object.hasOwn(labels, value) ? labels[value] : value;
const displayDate = (value: string) => date.format(new Date(value));
const shortId = (value: string | null) => value?.slice(0, 8) ?? '—';
function requestError(error: unknown, fallback: string) {
  if (error instanceof ChatbotServiceError) return error.message;
  if (!(error instanceof ChatbotHttpError)) return fallback;
  if (error.status === 401) return error.message;
  if (error.status === 403) return 'Tu cuenta no tiene permiso para consultar la trazabilidad.';
  if (error.status === 404) return 'El registro ya no está disponible o venció.';
  if (error.status === 409) return 'Otra persona guardó una revisión. Carga el registro para ver el dictamen vigente.';
  if (error.status === 422) return 'Este dictamen requiere una respuesta y al menos un pasaje documental guardado.';
  return fallback;
}

function sourceLink(url?: string) {
  if (!url) return undefined;
  if (/^\/(?!\/)[a-zA-Z0-9/_-]+$/.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* Conservar la referencia documental sin enlace. */ }
  return undefined;
}

function State({ message, error = false }: { message: string; error?: boolean }) {
  return <p className="esap-trace__state" role={error ? 'alert' : 'status'}>
    {error ? <AlertTriangle size={18} aria-hidden="true" /> : <LoaderCircle size={18} className="esap-trace__spinner" aria-hidden="true" />}
    {message}
  </p>;
}

function TracePill({ row }: { row: TraceSummary }) {
  return <span className="esap-trace__pill" data-state={row.verificacion}>{checks[row.verificacion]}</span>;
}

function ReviewPill({ review }: { review: TraceReview }) {
  return <span className="esap-trace__pill" data-state={review}>{reviews[review]}</span>;
}

function evidenceLabel(row: TraceSummary) {
  if (!row.conTexto) return 'Solo metadatos';
  if (row.cantidadPasajes === undefined) return 'Texto disponible';
  if (row.cantidadPasajes === 0) return 'Texto sin pasajes';
  return row.cantidadPasajes === 1 ? '1 pasaje guardado' : `${row.cantidadPasajes} pasajes guardados`;
}

function auditAnswer(text: string) {
  // Las trazas anteriores pueden conservar la sintaxis de un enlace ya enmascarado.
  return text.replace(/\[([^\]\n]+)\]\((?:\[enlace omitido\]|[^\s)]+)\)/g, '$1')
    .replace(/https?:\/\/[^\s<>\]]+/gi, '[enlace omitido]');
}

function TraceViewer({ id, apiBaseUrl, onBack }: { id: string; apiBaseUrl?: string; onBack: () => void }) {
  const [record, setRecord] = useState<TraceDetail>();
  const [decision, setDecision] = useState<TraceReview>('pendiente');
  const [version, reload] = useState(0);
  const [error, setError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const request = new AbortController();
    setError(undefined);
    setRecord(undefined);
    setConflict(false);
    setSaveError(undefined);
    setSaved(false);
    createChatbotService(apiBaseUrl).obtenerTraza(id, request.signal).then(value => {
      if (request.signal.aborted) return;
      setRecord(value);
      setDecision(value.revision);
    }).catch(error => { if (!request.signal.aborted) setError(requestError(error, 'No se pudo cargar el registro.')); });
    return () => request.abort();
  }, [apiBaseUrl, id, version]);

  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);

  async function publish(event: React.FormEvent) {
    event.preventDefault();
    if (!record || saving || conflict || record.revision === decision) return;
    setSaving(true);
    setSaved(false);
    setSaveError(undefined);
    try {
      const latest = await createChatbotService(apiBaseUrl).revisarTraza(record.id, record.version, decision);
      setRecord(latest);
      setDecision(latest.revision);
      setSaved(true);
    } catch (failure) {
      if (failure instanceof ChatbotHttpError && [401, 403, 404].includes(failure.status)) {
        setRecord(undefined);
        setError(requestError(failure, 'No se pudo guardar la revisión.'));
        return;
      }
      setSaveError(requestError(failure, 'No se pudo guardar la revisión.'));
      setConflict(failure instanceof ChatbotHttpError && failure.status === 409);
    } finally {
      setSaving(false);
    }
  }

  const canCompare = Boolean(record?.conTexto && record.respuesta?.trim()
    && record.fuentes.some(source => source.extracto?.trim()));
  return <>
    <header className="esap-trace__detail-heading esap-trace__header">
      <button type="button" className="esap-trace__back" onClick={onBack} disabled={saving}>
        <ArrowLeft size={17} aria-hidden="true" /> Volver a las consultas
      </button>
      <div className="esap-trace__detail-title">
        <span className="esap-trace__icon"><FileSearch size={25} aria-hidden="true" /></span>
        <div>
          <h2 ref={title} tabIndex={-1}>Detalle de la consulta</h2>
          {record && <p><time dateTime={record.fecha}>{displayDate(record.fecha)}</time> · {canalLabel[record.canal]} · {label(record.motor, engines)}</p>}
        </div>
        {record && <ReviewPill review={record.revision} />}
      </div>
    </header>
    {error ? <div><State message={error} error /><button type="button" onClick={() => reload(value => value + 1)}>Reintentar</button></div>
      : !record ? <State message="Cargando registro…" /> : <>
        <section className="esap-trace__assessment" data-state={record.verificacion}>
          {record.alertas.length ? <AlertTriangle size={20} aria-hidden="true" /> : <ShieldCheck size={20} aria-hidden="true" />}
          <div>
            <div className="esap-trace__card-heading"><h3>Revisión automática</h3><TracePill row={record} /></div>
            {Object.hasOwn(outcomes, record.resultado) && <p>{outcomes[record.resultado]}</p>}
            {record.alertas.length ? <ul>{record.alertas.map(alert => <li key={alert}>{label(alert, alerts)}</li>)}</ul>
              : <p>{checkDescription[record.verificacion]}</p>}
          </div>
        </section>
        <div className="esap-trace__comparison">
          <section className="esap-trace__card">
            <div className="esap-trace__card-heading"><MessageSquareText size={20} aria-hidden="true" /><h3>Conversación registrada</h3></div>
            {record.conTexto ? <>
              <p className="esap-trace__note">Copia para auditoría con datos personales detectados ocultos.</p>
              <dl className="esap-trace__exchange">
                <dt>Pregunta</dt><dd>{record.pregunta || 'Pregunta no disponible.'}</dd>
                <dt>Respuesta</dt><dd>{record.respuesta ? <ChatMessageText text={auditAnswer(record.respuesta)} /> : 'Respuesta no disponible.'}</dd>
              </dl>
            </> : <div className="esap-trace__notice">
              <Info size={18} aria-hidden="true" />
              <div><strong>Solo metadatos</strong><p>La pregunta y la respuesta no se conservaron para auditoría.</p></div>
            </div>}
            <dl className="esap-trace__identity">
              <dt>Referencia</dt><dd><code>{record.id}</code></dd>
              <dt>Cuenta</dt><dd>{record.usuarioId ? <code>{record.usuarioId}</code> : 'Sin cuenta asociada'}</dd>
              <dt>Disponible hasta</dt><dd><time dateTime={record.venceEn}>{displayDate(record.venceEn)}</time></dd>
            </dl>
          </section>
          <section className="esap-trace__card">
            <div className="esap-trace__card-heading"><FileSearch size={20} aria-hidden="true" /><h3>Documentos y pasajes</h3></div>
            {record.fuentes.length ? <ol className="esap-trace__sources">
              {record.fuentes.map((source, index) => {
                const url = sourceLink(source.url);
                return <li key={index}>
                  <div className="esap-trace__source-title"><span aria-label={`Cita ${source.numero}`}>[{source.numero}]</span><h4>{source.titulo}</h4></div>
                  {(source.codigo || source.version) && <p>{[source.codigo, source.version && 'Versión ' + source.version].filter(Boolean).join(' · ')}</p>}
                  {source.extracto?.trim() ? <blockquote>{source.extracto}</blockquote> : <p>Referencia documental sin pasaje guardado.</p>}
                  {url && <a href={url} target="_blank" rel="noopener noreferrer">Abrir fuente <ExternalLink size={14} aria-hidden="true" /></a>}
                </li>;
              })}
            </ol> : <div className="esap-trace__notice"><Info size={18} aria-hidden="true" />
              <div><strong>Sin fuentes registradas</strong><p>La respuesta no incluyó referencias documentales.</p></div></div>}
          </section>
        </div>
        <form className="esap-trace__card esap-trace__review" onSubmit={publish}>
          <div><div className="esap-trace__card-heading"><ClipboardCheck size={20} aria-hidden="true" /><h3>Dictamen de Calidad</h3></div>
            {record.revisadoEn && <p>Última revisión · <time dateTime={record.revisadoEn}>{displayDate(record.revisadoEn)}</time>
              {record.revisadoPor && <> · Cuenta <code>{record.revisadoPor}</code></>}</p>}
            {!canCompare && <p>Para evaluar el respaldo se requiere la respuesta y un pasaje guardado. Puedes marcar «No verificable».</p>}
          </div>
          <label>Resultado de la revisión<select value={decision} disabled={saving || conflict}
            onChange={event => { setDecision(event.target.value as TraceReview); setSaved(false); }}>
            {Object.entries(reviews).map(([value, name]) =>
              <option key={value} value={value} disabled={!canCompare && (value === 'respaldada' || value === 'inconsistente')}>{name}</option>)}
          </select></label>
          {conflict ? <button type="button" onClick={() => reload(value => value + 1)}>Recargar registro</button>
            : <button type="submit" className="esap-trace__primary" disabled={saving || decision === record.revision}>
              <ClipboardCheck size={17} aria-hidden="true" />{saving ? 'Guardando…' : 'Guardar revisión'}
            </button>}
          {saveError && <p className="esap-trace__review-feedback" role="alert">{saveError}</p>}
          {saved && <p className="esap-trace__review-feedback" role="status">Revisión guardada.</p>}
        </form>
      </>}
  </>;
}

type Filters = { canal?: TraceChannel; revision?: TraceReview; alerta?: boolean; documento?: string };

export function ChatbotTrace({ apiBaseUrl }: { apiBaseUrl?: string }) {
  const [filters, setFilters] = useState<Filters>({});
  const [selectedFilters, setSelectedFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [access, setAccess] = useState(false);
  const [cutoff, setCutoff] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [revision, refresh] = useState(0);
  const [load, setLoad] = useState<{ key: string; list?: { rows: (TraceSummary | TraceAccess)[]; more: boolean; cutoff?: string }; error?: string }>();
  const content = useRef<HTMLDivElement>(null);
  const listTitle = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  const requestKey = JSON.stringify([apiBaseUrl, access, page, revision, selectedFilters, cutoff]);
  const list = load?.key === requestKey ? load.list : undefined;
  const error = load?.key === requestKey ? load.error : undefined;

  useEffect(() => {
    if (open) return;
    const request = new AbortController();
    const api = createChatbotService(apiBaseUrl);
    const pending = access ? api.listarAccesosTrazabilidad(page, request.signal, cutoff)
      : api.listarTrazas({ pagina: page, ...selectedFilters }, request.signal);
    pending.then(value => {
      if (!request.signal.aborted) setLoad({ key: requestKey, list: { rows: value.registros, more: value.hayMas, cutoff: value.corte } });
    }).catch(reason => {
      if (!request.signal.aborted) setLoad({ key: requestKey, error: requestError(reason, 'No se pudo cargar la trazabilidad.') });
    });
    return () => request.abort();
  }, [apiBaseUrl, access, cutoff, open, page, requestKey, selectedFilters]);

  useEffect(() => {
    if (!open && restoreFocus.current) {
      listTitle.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [open]);

  function apply(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    refresh(value => value + 1);
    setSelectedFilters({ ...filters, documento: filters.documento?.trim() });
  }

  function select(id?: string) {
    setOpen(id);
    if (!id) {
      restoreFocus.current = true;
      refresh(value => value + 1);
    }
    content.current?.closest('[role="tabpanel"]')?.scrollTo?.({ top: 0 });
  }

  function changePage(step: number) {
    if (access) setCutoff(list?.cutoff);
    setPage(value => value + step);
  }

  const hasFilters = Object.values(filters).some(Boolean) || Object.values(selectedFilters).some(Boolean);
  return <div className="esap-trace" ref={content}>
    <div className="esap-trace__inner">
      {open ? <TraceViewer key={open} id={open} apiBaseUrl={apiBaseUrl} onBack={() => select()} /> : <>
        <header className="esap-trace__header">
          <span className="esap-trace__icon">{access ? <History size={25} aria-hidden="true" /> : <ShieldCheck size={25} aria-hidden="true" />}</span>
          <div><h2 ref={listTitle} tabIndex={-1}>{access ? 'Accesos de auditoría' : 'Trazabilidad de consultas'}</h2>
            <p>{access ? 'Lecturas, revisiones e intentos denegados de cuentas autenticadas.'
              : 'Consulta las fuentes, revisa las alertas y registra el dictamen de Calidad.'}</p></div>
          <button type="button" onClick={() => { setAccess(!access); setPage(1); setCutoff(undefined); refresh(value => value + 1); }}>
            {access ? <FileSearch size={17} aria-hidden="true" /> : <History size={17} aria-hidden="true" />}
            {access ? 'Ver consultas' : 'Ver accesos'}
          </button>
        </header>
        {!access && <form className="esap-trace__filters" onSubmit={apply} aria-label="Filtros de consultas">
            <label>Canal<select value={filters.canal ?? ''} onChange={event => setFilters({ ...filters, canal: event.target.value as TraceChannel || undefined })}>
              <option value="">Todos</option><option value="publico">Temporal sin cuenta</option><option value="autenticado">Autenticado</option>
            </select></label>
            <label>Dictamen<select value={filters.revision ?? ''} onChange={event => setFilters({ ...filters, revision: event.target.value as TraceReview || undefined })}>
              <option value="">Todos</option>{Object.entries(reviews).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select></label>
            <label className="esap-trace__search">Documento<input type="search" value={filters.documento ?? ''} maxLength={100}
              placeholder="Código o título" onChange={event => setFilters({ ...filters, documento: event.target.value })} /></label>
            <label className="esap-trace__checkbox"><input type="checkbox" checked={filters.alerta === true} onChange={event => setFilters({ ...filters, alerta: event.target.checked })} />Solo alertas</label>
            <div className="esap-trace__filter-actions">
              {hasFilters && <button type="button" onClick={() => {
                setFilters({}); setSelectedFilters({}); setPage(1); refresh(value => value + 1);
              }}>Limpiar</button>}
              <button type="submit" className="esap-trace__primary"><Search size={16} aria-hidden="true" />Filtrar</button>
            </div>
          </form>}
        {error ? <div><State message={error} error /><button type="button" onClick={() => refresh(value => value + 1)}>Reintentar</button></div>
          : !list ? <State message="Cargando registros…" />
          : <section className="esap-trace__card esap-trace__results" aria-label={access ? 'Accesos registrados' : 'Consultas registradas'}>
            <div className="esap-trace__results-heading">
              <h3>{access ? 'Bitácora' : 'Consultas registradas'}</h3>
              <p role="status">{list.rows.length} {list.rows.length === 1 ? 'registro' : 'registros'} en esta página</p>
            </div>
            {list.rows.length === 0 ? <div className="esap-trace__empty"><span className="esap-trace__icon"><FileSearch size={24} aria-hidden="true" /></span>
              <h3>{access ? 'Sin accesos en esta página' : Object.values(selectedFilters).some(Boolean) ? 'Sin coincidencias' : 'Sin consultas en esta página'}</h3>
              {!access && Object.values(selectedFilters).some(Boolean) && <p>Prueba con otro canal, documento o dictamen.</p>}</div>
              : <>
              <div className={access ? 'esap-trace__access-columns' : 'esap-trace__columns'} aria-hidden="true">
                {access ? <><span>Actividad</span><span>Cuenta</span><span>Consulta</span></>
                  : <><span>Consulta</span><span>Dictamen y alertas</span><span>Evidencia guardada</span></>}
              </div>
              <ul className="esap-trace__rows">
                {list.rows.map(row => 'accion' in row ? <li key={row.id} className="esap-trace__access-row">
                  <span><strong>{label(row.accion, actions)}</strong><small><time dateTime={row.fecha}>{displayDate(row.fecha)}</time></small>
                    {row.resultado && <small>Resultado · {label(row.resultado, reviews)}</small>}</span>
                  <span><small>Cuenta</small>{row.actorId ? <code>{row.actorId}</code> : <span>Sin cuenta disponible</span>}</span>
                  <span><small>Consulta</small>{row.registroId ? <code>{row.registroId}</code> : <span>Sin consulta asociada</span>}</span>
                </li> : <li key={row.id}>
                  <button type="button" className="esap-trace__row" onClick={() => select(row.id)}
                    aria-label={'Ver consulta del ' + displayDate(row.fecha) + ' · ' + shortId(row.id)}
                    aria-describedby={`trace-state-${row.id} trace-evidence-${row.id}`}>
                    <span className="esap-trace__row-title"><strong><time dateTime={row.fecha}>{displayDate(row.fecha)}</time></strong><small>{canalLabel[row.canal]} · {label(row.motor, engines)}</small></span>
                    <span className="esap-trace__row-state" id={`trace-state-${row.id}`}><ReviewPill review={row.revision} /><small>{checks[row.verificacion]}</small></span>
                    <span className="esap-trace__row-sources" id={`trace-evidence-${row.id}`}><strong>{row.cantidadFuentes} {row.cantidadFuentes === 1 ? 'fuente' : 'fuentes'}</strong>
                      {row.documentoPrincipal && <small>{row.documentoPrincipal}</small>}
                      <small>{evidenceLabel(row)}</small></span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </li>)}
              </ul></>}
            {(page > 1 || list.more) && <nav className="esap-trace__pager" aria-label="Paginación de trazabilidad">
              <button type="button" disabled={page === 1} onClick={() => changePage(-1)}>Anterior</button>
              <span>Página {page}</span>
              <button type="button" disabled={!list.more || page >= 1000} onClick={() => changePage(1)}>Siguiente</button>
            </nav>}
          </section>}
      </>}
    </div>
  </div>;
}
