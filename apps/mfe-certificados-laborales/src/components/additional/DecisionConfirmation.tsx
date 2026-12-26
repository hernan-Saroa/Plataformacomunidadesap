import {
  AlertTriangle,
  ChevronDown,
  FileCheck2,
  FileX2,
  Loader2,
  Mail,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import type { Decision, Draft, RequestDetail } from './api';
import type { Review } from './draft';
import { Formatted } from './CertificateProof';
import { ApprovalStationery } from './Stationery';
import './decision.css';

const labels = {
  approve: 'Aprobar y enviar',
  reject: 'Rechazar y notificar',
  resend: 'Reenviar correo',
};

type Props = {
  action: Decision;
  row: RequestDetail;
  draft: Draft;
  review: Review;
  busy: boolean;
  reason: string;
  onReason: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DecisionConfirmation({
  action,
  row,
  draft,
  review,
  busy,
  reason,
  onReason,
  onCancel,
  onConfirm,
}: Props) {
  const rejecting = action === 'reject';
  const resending = action === 'resend';
  const withPdf = action === 'approve' || (resending && row.status === 'APPROVED');
  const Icon = resending ? Mail : rejecting ? FileX2 : FileCheck2;
  const length = reason.trim().length;
  const heading = review.heading.map((part) => part.text).join('');
  return (
    <div className={'ad-decision ' + action}>
      <header>
        <span className="ad-decision-icon">
          <Icon aria-hidden="true" />
        </span>
        <div>
          <h2 id="ad-decision-title">{labels[action]}</h2>
          <small>Radicado {row.request_number}</small>
        </div>
        <button type="button" aria-label="Cerrar" disabled={busy} onClick={onCancel}>
          <X />
        </button>
      </header>
      <div className="ad-decision-content">
        <div className="ad-delivery-summary">
          <Mail aria-hidden="true" />
          <div>
            <small>Destinatario</small>
            <strong>{row.applicant.name}</strong>
            <p>{row.applicant.email}</p>
          </div>
          {withPdf && (
            <span>
              <Paperclip aria-hidden="true" /> PDF adjunto
            </span>
          )}
        </div>
        {action === 'approve' && (
          <>
            <article className="ad-decision-document" aria-label="Contenido del certificado">
              {heading && <p>{heading}</p>}
              <h3>{review.title.map((part) => part.text).join('')}</h3>
              <div style={{ textAlign: review.format.align }}>
                <Formatted parts={review.body} />
              </div>
            </article>
            <details
              className="ad-decision-details"
              onToggle={({ currentTarget }) => {
                if (currentTarget.open) currentTarget.scrollIntoView?.({ block: 'nearest' });
              }}
            >
              <summary>
                Membrete y verificación
                <small className={draft.qr ? 'ad-qr-active' : undefined}>
                  {draft.qr ? 'Con QR' : 'Sin QR'}
                </small>
                <ChevronDown aria-hidden="true" />
              </summary>
              <ApprovalStationery draft={draft} logo={row.letterhead?.logo} />
            </details>
          </>
        )}
        {rejecting && (
          <div className="ad-rejection">
            <label htmlFor="ad-rejection-reason">Motivo del rechazo</label>
            <p id="ad-rejection-help">
              El solicitante recibirá este motivo por correo, sin archivos adjuntos.
            </p>
            <textarea
              id="ad-rejection-reason"
              aria-describedby="ad-rejection-help ad-rejection-length"
              required
              rows={5}
              minLength={10}
              maxLength={2000}
              disabled={busy}
              placeholder="Explica por qué se rechaza la solicitud y qué puede hacer el solicitante."
              value={reason}
              onChange={(e) => onReason(e.target.value)}
            />
            <small id="ad-rejection-length">
              <span>{length < 10 ? 'Mínimo 10 caracteres' : ''}</span>
              {reason.length} / 2000
            </small>
          </div>
        )}
        {resending &&
          (withPdf ? (
            <p>Se reenviará el mismo PDF emitido con este radicado.</p>
          ) : (
            <div className="ad-rejection">
              <strong>Motivo del rechazo</strong>
              <p>Se reenviará el siguiente mensaje sin archivos adjuntos.</p>
              <blockquote>{row.reason}</blockquote>
            </div>
          ))}
      </div>
      <footer>
        {action === 'approve' && review.signatureNotice && (
          <p className="ad-signature-notice">
            <AlertTriangle aria-hidden="true" />
            {review.signatureNotice}
          </p>
        )}
        {!resending && (
          <small>
            {rejecting
              ? 'Al confirmar, la solicitud quedará cerrada.'
              : 'Después de aprobar, no podrás editar el certificado.'}
          </small>
        )}
        <div>
          <button type="button" disabled={busy} onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy || (rejecting && length < 10)}
            className={rejecting ? 'danger' : 'primary'}
            onClick={onConfirm}
          >
            {busy ? <Loader2 className="ad-spinner" aria-hidden="true" /> : <Send aria-hidden="true" />}
            {busy ? 'Procesando…' : labels[action]}
          </button>
        </div>
      </footer>
    </div>
  );
}
