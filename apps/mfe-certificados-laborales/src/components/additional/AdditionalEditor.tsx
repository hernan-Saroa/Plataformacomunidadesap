import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  History,
  IdCard,
  Mail,
  MessageSquareText,
  Save,
  Send,
  X,
  XCircle,
  Copy,
  Check,
  Clock3,
  Undo2,
  Redo2,
  RotateCcw,
  FileText,
  ChevronDown,
  PencilLine,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  additionalApi,
  dateTime,
  deliveryLabels,
  errorMessage,
  statuses,
  type Decision,
  type Draft,
  type RequestDetail,
} from './api';

import { expandHistory, initialDraft, reviewDraft, sameDraft } from './draft';
import { SignatureControls, StationeryControls, StationerySummary } from './Stationery';
import { QrVisits } from './QrVisits';
import { QrPlacementDialog } from './QrPlacementDialog';
import { CertificateProof } from './CertificateProof';
import { PdfFrame, PreviewButton } from './PreviewLoading';
import { CertificateText } from './CertificateText';
import { DecisionConfirmation } from './DecisionConfirmation';
import './editor.css';

const events: Record<string, string> = {
  ...deliveryLabels,
  PENDING: 'Solicitud radicada',
  IN_REVIEW: 'Borrador guardado',
  APPROVED: 'Certificado aprobado',
  REJECTED: 'Solicitud rechazada',
  RESEND: 'Reenvío solicitado',
  NOTICES: 'Avisos de recepción',
  REVIEW_NOTICE: 'Aviso de inicio de revisión',
};

function Timeline({ row, restore }: { row: RequestDetail; restore?: (version: Draft) => void }) {
  return (
    <section className="ad-stack">
      <h2 className="ad-line">
        <History /> Historial de la solicitud
      </h2>
      <ol className="ad-history">
        {expandHistory(row.history)
          .reverse()
          .map((item, i) => (
            <li key={i}>
              <strong>{events[item.action] ?? item.action}</strong>
              <small>
                {dateTime(item.at)} · {item.actor.name}
                {item.version && ' · Versión ' + item.version}
              </small>
              {item.receipt && (
                <p>
                  {deliveryLabels[item.receipt]} al solicitante.
                  {item.action === 'NOTICES' &&
                    ` Gestores notificados ${item.notified} de ${item.reviewers}.`}
                </p>
              )}
              {item.reason && <p>{item.reason}</p>}
              {item.draft && (
                <details>
                  <summary>Ver versión</summary>
                  <StationerySummary draft={item.draft} />
                  <strong>{item.draft.title}</strong>
                  <p className="ad-text">{item.draft.body}</p>
                  {item.draft.detail && <p className="ad-text">{item.draft.detail}</p>}
                  {restore && (
                    <button type="button" onClick={() => restore(item.draft!)}>
                      <RotateCcw /> Recuperar esta versión
                    </button>
                  )}
                </details>
              )}
            </li>
          ))}
      </ol>
    </section>
  );
}

export function AdditionalEditor({ initial, onBack }: { initial: RequestDetail; onBack: () => void }) {
  const [row, setRow] = useState(initial);
  const [draft, setDraft] = useState(() => initialDraft(initial));
  const [action, setAction] = useState<Decision>();
  const [reason, setReason] = useState('');
  const [processing, setProcessing] = useState<'pdf' | 'qr' | 'other'>();
  const [loadingImage, setLoadingImage] = useState(false);
  const busy = !!processing || loadingImage;
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const [placing, setPlacing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [replacement, setReplacement] = useState<Draft>();
  const [stale, setStale] = useState(false);
  const past = useRef<Draft[]>([]);
  const future = useRef<Draft[]>([]);
  const lastEdit = useRef({ field: '', at: 0 });
  const modal = useRef<HTMLDialogElement>(null);
  const root = useRef<HTMLElement>(null);
  const locked = useRef(false);
  const editable = row.status === 'PENDING' || row.status === 'IN_REVIEW';
  const dirty = editable && !sameDraft(draft, initialDraft(row));
  const review = reviewDraft(row, draft);
  const template = row.templates.find((item) => item.template === draft.template);
  const [now, setNow] = useState(Date.now);
  const sending = row.delivery === 'SENDING' && now < new Date(row.updated_at).getTime() + 120000;
  const dialogOpen = !!(preview || action || historyOpen || replacement);
  const canPreview = editable && !busy && !stale && review.canPreview;
  const canIssue = editable && !busy && !stale && !review.issues.length;

  useEffect(() => {
    root.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  useEffect(() => {
    if (!dirty && !busy) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, busy]);
  useEffect(() => {
    if (!sending) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [sending]);
  useEffect(() => {
    if (dialogOpen) modal.current?.showModal();
    else modal.current?.close();
  }, [dialogOpen]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  function closeDialog() {
    setPreview('');
    setAction(undefined);
    setHistoryOpen(false);
    setReplacement(undefined);
  }
  function change(next: Draft, force = false) {
    if (busy || !editable || sameDraft(next, draft)) return;
    const field =
      (['contact', 'heading', 'title', 'body', 'detail', 'signerName', 'signerRole'] as const).find(
        (key) => next[key] !== draft[key],
      ) ?? 'format';
    const at = Date.now();
    if (force || field === 'format' || field !== lastEdit.current.field || at - lastEdit.current.at > 500) {
      past.current.push(draft);
      if (past.current.length > 80) past.current.shift();
    }
    lastEdit.current = { field: force ? '' : field, at };
    future.current = [];
    setDraft(next);
    if (!stale) setError('');
  }
  function travel(back: boolean) {
    if (busy || !editable) return;
    const next = (back ? past : future).current.pop();
    if (!next) return;
    (back ? future : past).current.push(draft);
    lastEdit.current.at = 0;
    setDraft(next);
  }
  function useTemplate(name: string) {
    const selected = row.templates.find((t) => t.template === name);
    if (!selected) return;
    const next: Draft = { ...draft, template: name, title: selected.title, body: selected.body };
    if (draft.format) next.format = { ...draft.format, marks: [] };
    if (sameDraft(draft, next)) return;
    if (draft.title !== template?.title || draft.body !== template?.body || review.format.marks.length)
      setReplacement(next);
    else change(next, true);
  }
  function acceptRow(updated: RequestDetail) {
    setRow(updated);
    setDraft(initialDraft(updated));
    past.current = [];
    future.current = [];
    lastEdit.current.at = 0;
    setStale(false);
    setReason('');
    setNow(Date.now());
  }
  async function perform(operation: 'preview' | 'download' | 'draft' | 'refresh' | Decision, place = false) {
    if (locked.current || (operation === 'preview' && !canPreview) || (operation === 'approve' && !canIssue))
      return;
    locked.current = true;
    setProcessing(operation === 'preview' ? (place ? 'qr' : 'pdf') : 'other');
    setError('');
    try {
      if (operation === 'refresh') {
        acceptRow(await additionalApi.get(row.id));
      } else if (operation === 'preview') {
        const { base64 } = await additionalApi.preview(row, place ? { ...draft, qr: undefined } : draft);
        setPlacing(place);
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        setPreview(URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })));
      } else if (operation === 'download') {
        const url = URL.createObjectURL(await additionalApi.download(row.id));
        const link = document.createElement('a');
        link.href = url;
        link.download = row.request_number + '.pdf';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else {
        const updated = await additionalApi.update(
          row,
          operation,
          draft,
          operation === 'reject' ? reason.trim() : '',
        );
        acceptRow(updated);
        if (operation === 'draft') {
          const notice =
            row.status === 'PENDING'
              ? updated.history.find((item) => item.action === 'REVIEW_NOTICE')?.receipt
              : undefined;
          if (notice === 'FAILED' || notice === 'OMITTED') {
            toast.warning(`Borrador guardado. Aviso de revisión · ${deliveryLabels[notice]}.`);
          } else {
            toast.success('Borrador guardado. La solicitud está en revisión.');
          }
        } else if (updated.delivery === 'SENT') toast.success('Correo enviado al solicitante.');
      }
    } catch (err) {
      const message = errorMessage(err);
      if ((err as { status?: number })?.status === 409 || /solicitud cambió/i.test(message)) setStale(true);
      setError(message);
    } finally {
      setAction(undefined);
      setProcessing(undefined);
      locked.current = false;
    }
  }
  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(row.request_number);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('No se pudo copiar el radicado. Selecciónalo para copiarlo manualmente.');
    }
  }
  return (
    <section
      className="add-doc ad-workspace"
      ref={root}
      onKeyDownCapture={(e) => {
        if (!editable || busy || dialogOpen || !(e.ctrlKey || e.metaKey)) return;
        const key = e.key.toLowerCase();
        if (key === 's' || key === 'z' || key === 'y') {
          e.preventDefault();
          e.stopPropagation();
          if (key === 's') {
            if (review.canSave && !stale) void perform('draft');
          } else travel(key === 'z' && !e.shiftKey);
        }
      }}
    >
      <header className="ad-bar ad-heading">
        <div className="ad-line">
          <button
            type="button"
            disabled={busy}
            className="ad-back"
            onClick={() => {
              if (!dirty || window.confirm('¿Salir sin guardar los cambios del borrador?')) onBack();
            }}
          >
            <span aria-hidden="true">
              <ArrowLeft />
            </span>
            Volver a la bandeja
          </button>
          <div>
            <div className="ad-line">
              <h1>{editable ? 'Editar certificado' : 'Certificado adicional'}</h1>
              <span className={'ad-pill ' + row.status}>{statuses[row.status]}</span>
            </div>
            <div className="ad-reference">
              {row.request_number}
              <button title="Copiar radicado" aria-label="Copiar radicado" onClick={() => void copyNumber()}>
                {copied ? <Check /> : <Copy />}
              </button>
            </div>
          </div>
        </div>
        <div className="ad-line ad-operations">
          <button disabled={busy} onClick={() => setHistoryOpen(true)}>
            <History /> Historial
          </button>
          {editable && (
            <>
              <button className="danger" disabled={busy || stale} onClick={() => setAction('reject')}>
                <XCircle /> Rechazar
              </button>
              <button
                title="Guardar borrador (Ctrl+S)"
                disabled={busy || stale || !review.canSave}
                onClick={() => void perform('draft')}
              >
                <Save /> Guardar borrador
              </button>
              <button
                className="primary"
                disabled={!canIssue}
                title={review.issues[0]?.message}
                onClick={() => setAction('approve')}
              >
                <Send /> Aprobar y enviar
              </button>
            </>
          )}
        </div>
      </header>
      {(processing === 'other' || loadingImage) && (
        <div role="status" className="ad-progress">
          Procesando…
        </div>
      )}
      {error && (
        <div role="alert" className="ad-bar">
          {error}
          {stale && (
            <button
              disabled={busy}
              onClick={() => {
                if (!dirty || window.confirm('¿Descartar tus cambios y cargar la última versión guardada?'))
                  void perform('refresh');
              }}
            >
              Cargar última versión
            </button>
          )}
        </div>
      )}
      <section className="ad-context ad-card" aria-label="Información de la solicitud">
        <div className="ad-person">
          <span className="ad-avatar" aria-hidden="true">
            {row.applicant.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((n) => n[0])
              .join('')}
          </span>
          <div>
            <span className="ad-context-label">Solicitante</span>
            <strong>{row.applicant.name}</strong>
            <small>
              <span>
                <IdCard aria-hidden="true" /> {row.applicant.documentType} {row.applicant.document}
              </span>
              <span>
                <Mail aria-hidden="true" /> {row.applicant.email}
              </span>
            </small>
          </div>
        </div>
        <div className="ad-summary">
          <span className="ad-context-label">Asunto de la solicitud</span>
          <strong className={requestOpen ? undefined : 'ad-truncate-subject'}>{row.subject}</strong>
          <small>
            <Clock3 aria-hidden="true" /> <time dateTime={row.created_at}>{dateTime(row.created_at)}</time>
          </small>
        </div>
        <button
          type="button"
          aria-expanded={requestOpen}
          aria-controls="ad-request"
          onClick={() => setRequestOpen(!requestOpen)}
        >
          {requestOpen ? 'Ocultar solicitud' : 'Ver solicitud'} <ChevronDown aria-hidden="true" />
        </button>
        <div id="ad-request" hidden={!requestOpen}>
          <h2>
            <MessageSquareText aria-hidden="true" /> Mensaje del solicitante
          </h2>
          <p className="ad-text">{row.description}</p>
        </div>
      </section>
      {editable ? (
        <div className="ad-studio">
          <div className="ad-card ad-compose">
            <div className="ad-bar ad-compose-title">
              <h2>
                <PencilLine /> Contenido
              </h2>
              <div className="ad-line">
                <small className={dirty ? 'ad-unsaved' : ''} aria-live="polite">
                  {dirty ? 'Cambios sin guardar' : row.draft ? 'Borrador guardado' : 'Plantilla original'}
                </small>
                <button
                  title="Deshacer (Ctrl+Z)"
                  aria-label="Deshacer"
                  disabled={busy || !past.current.length}
                  onClick={() => travel(true)}
                >
                  <Undo2 />
                </button>
                <button
                  title="Rehacer (Ctrl+Y)"
                  aria-label="Rehacer"
                  disabled={busy || !future.current.length}
                  onClick={() => travel(false)}
                >
                  <Redo2 />
                </button>
              </div>
            </div>
            <fieldset disabled={busy}>
              <div className="ad-template">
                <label>
                  Plantilla predeterminada
                  <select value={draft.template} onChange={(e) => useTemplate(e.target.value)}>
                    {row.templates.map((t) => (
                      <option value={t.template} key={t.template}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  aria-label="Restablecer plantilla"
                  title="Restablecer título y texto"
                  onClick={() => useTemplate(draft.template)}
                >
                  <RotateCcw />
                </button>
              </div>
              <StationeryControls
                draft={draft}
                logo={row.letterhead?.logo}
                change={(next) => change(next, next.contact === draft.contact)}
                setLoading={setLoadingImage}
              />
              <CertificateText
                defaultHeading={row.letterhead?.title ?? ''}
                draft={draft}
                review={review}
                values={row.variables}
                change={change}
                disabled={busy}
              />
              <SignatureControls draft={draft} change={change} setLoading={setLoadingImage} />
              <section className="ad-qr-controls">
                <label>
                  <input
                    type="checkbox"
                    checked={!!draft.qr}
                    onChange={(e) =>
                      change(
                        { ...draft, qr: e.target.checked ? { page: 0, x: 84, y: 77, size: 80 } : undefined },
                        true,
                      )
                    }
                  />{' '}
                  Incluir QR de verificación
                </label>
                {draft.qr && (
                  <>
                    <div className="ad-bar">
                      <small>
                        {draft.qr.page ? 'Página ' + draft.qr.page : 'Última página'} · {draft.qr.size} pt ·{' '}
                        {draft.qr.x}% / {draft.qr.y}%
                      </small>
                      <PreviewButton
                        mode="qr"
                        loading={processing === 'qr'}
                        disabled={!canPreview}
                        onClick={() => void perform('preview', true)}
                      />
                    </div>
                    <small>
                      Antes de aprobar, comprueba que el QR y su texto no tapen otros datos. La consulta
                      pública muestra el radicado y la fecha de emisión.
                    </small>
                  </>
                )}
              </section>
            </fieldset>
            <small className="ad-local-note">
              <FileText /> Los cambios solo afectan a esta solicitud.
            </small>
          </div>
          <CertificateProof
            draft={draft}
            row={row}
            review={review}
            canPreview={canPreview}
            loading={processing === 'pdf'}
            preview={() => void perform('preview')}
          />
        </div>
      ) : (
        <div className="ad-closed">
          <div className="ad-card ad-stack">
            <h2>{row.reason ? 'Motivo del rechazo' : row.draft?.title}</h2>
            {row.reason ? (
              <p className="ad-text">{row.reason}</p>
            ) : (
              <button disabled={busy} onClick={() => void perform('download')}>
                <Download /> Descargar PDF aprobado
              </button>
            )}
            {row.delivery && (
              <div role="status" className={'ad-box ' + row.delivery}>
                <strong>{deliveryLabels[row.delivery]}</strong>
                <p>Destinatario registrado · {row.applicant.email}</p>
                {row.delivery === 'FAILED' && (
                  <p>La decisión se guardó. Puedes volver a intentar el envío.</p>
                )}
                {row.delivery === 'OMITTED' && (
                  <p>Revisa la configuración de notificaciones antes de reenviar.</p>
                )}
                {row.delivery === 'SENDING' && (
                  <p>Vuelve a consultar la solicitud antes de reintentar el envío.</p>
                )}
              </div>
            )}
            {row.delivery === 'SENDING' && (
              <button disabled={busy} onClick={() => void perform('refresh')}>
                Consultar estado
              </button>
            )}
            <button disabled={busy || sending} onClick={() => setAction('resend')}>
              <Mail /> Reenviar correo
            </button>
            {row.has_qr && <QrVisits row={row} />}
          </div>
          <div className="ad-card">
            <Timeline row={row} />
          </div>
        </div>
      )}
      <dialog
        ref={modal}
        aria-label={
          preview
            ? placing
              ? 'Ubicar código QR'
              : 'Vista previa del PDF'
            : historyOpen
              ? 'Historial de la solicitud'
              : replacement
                ? 'Cambiar plantilla'
                : 'Confirmación de la decisión'
        }
        aria-labelledby={action ? 'ad-decision-title' : undefined}
        className={
          preview
            ? placing
              ? 'ad-positioner'
              : 'ad-preview'
            : historyOpen
              ? 'ad-timeline'
              : action
                ? 'ad-decision-dialog'
                : ''
        }
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) closeDialog();
        }}
      >
        {historyOpen && (
          <>
            <button className="ad-dialog-close" aria-label="Cerrar historial" onClick={closeDialog}>
              <X />
            </button>
            <Timeline
              row={row}
              restore={
                editable && !stale
                  ? (version) => {
                      change(version, true);
                      closeDialog();
                      toast.success('Versión recuperada en el editor. Guarda el borrador para conservarla.');
                    }
                  : undefined
              }
            />
          </>
        )}
        {replacement && (
          <div className="ad-stack">
            <h2>¿Reemplazar el título y el texto?</h2>
            <p>Conservarás la información solicitada. Puedes deshacer el cambio antes de guardar.</p>
            <div className="ad-bar">
              <button onClick={closeDialog}>Cancelar</button>
              <button
                className="primary"
                onClick={() => {
                  change(replacement, true);
                  closeDialog();
                }}
              >
                Aplicar plantilla
              </button>
            </div>
          </div>
        )}
        {preview && placing && draft.qr && (
          <QrPlacementDialog
            url={preview}
            initial={draft.qr}
            signer={[draft.signerName, draft.signerRole].filter(Boolean).join(' ')}
            hasSignatureImage={!!draft.signature}
            apply={(qr) => {
              change({ ...draft, qr }, true);
              closeDialog();
            }}
            cancel={closeDialog}
          />
        )}
        {preview && !placing && (
          <div className="ad-stack">
            <div className="ad-bar">
              <h2>Vista previa del borrador</h2>
              {draft.qr && <small>QR de muestra sin validez</small>}
              <button onClick={() => setPreview('')}>
                <X /> Cerrar
              </button>
            </div>
            {review.issues.length > 0 && (
              <small>Este borrador tiene datos pendientes. Revísalos antes de aprobar y enviar.</small>
            )}
            <PdfFrame url={preview} />
            <a href={preview} target="_blank" rel="noreferrer">
              Abrir borrador en otra pestaña
            </a>
          </div>
        )}
        {action && (
          <DecisionConfirmation
            action={action}
            row={row}
            draft={draft}
            review={review}
            busy={busy}
            reason={reason}
            onReason={setReason}
            onCancel={closeDialog}
            onConfirm={() => void perform(action)}
          />
        )}
      </dialog>
    </section>
  );
}
