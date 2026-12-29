import { useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Minus, Plus, QrCode, ScanEye } from 'lucide-react';
import { PreviewButton } from './PreviewLoading';
import { QrSample, qrCaption } from './QrSample';
import { qrRect, relativeRect, sheet } from './qrGuides';
import type { RequestDetail, Draft, StationeryImage } from './api';
import { defaultContact } from './api';
import type { Fragment, Review } from './draft';

export function Formatted({ parts }: { parts: Fragment[] }) {
  return (
    <>
      {parts.map(({ text, token, missing, mark }, index) => (
        <span
          key={index}
          title={token ? '[' + token + ']' : undefined}
          className={missing ? 'ad-missing' : token ? 'ad-resolved' : undefined}
          style={{
            fontWeight: mark?.bold ? 'bold' : undefined,
            fontStyle: mark?.italic ? 'italic' : undefined,
            textDecoration: mark?.underline ? 'underline' : undefined,
          }}
        >
          {text}
        </span>
      ))}
    </>
  );
}

function PaperImage({ image, header = false }: { image: StationeryImage; header?: boolean }) {
  return (
    <div className="ad-paper-image" style={{ textAlign: image.align }}>
      <img
        alt={header ? 'Encabezado' : 'Pie de página'}
        src={image.src}
        style={{
          display: 'inline-block',
          width: image.width + '%',
          maxWidth: '100%',
          height: '100%',
          maxHeight: '100%',
          objectPosition: image.align + (header ? ' center' : ' bottom'),
        }}
      />
    </div>
  );
}

// La vista continua no tiene saltos de página. Anclar la última hoja al pie y
// limitar las hojas numeradas al espacio disponible sin estirar el QR.
function livePagePosition(page: number) {
  if (!page) return { bottom: 0 };
  const height = (100 * sheet.height) / sheet.width;
  return { top: `min(${(page - 1) * height}cqw, 100% - ${height}cqw)` };
}

export function CertificateProof({
  draft,
  row,
  review,
  canPreview,
  loading,
  preview,
}: {
  row: RequestDetail;
  draft: Draft;
  review: Review;
  canPreview: boolean;
  loading: boolean;
  preview: () => void;
}) {
  const { format, issues } = review;
  const [zoom, setZoom] = useState(100);
  const [highlight, setHighlight] = useState(true);
  const head = row.letterhead;
  const desk = useRef<HTMLDivElement>(null);
  const qrBlock = useRef<HTMLDivElement>(null);
  const qr = draft.qr;
  const keepQrVisible = useRef(false);
  const qrPage = qr?.page ? 'Página ' + qr.page : 'Última hoja';
  function showQr() {
    const panel = desk.current;
    const block = qrBlock.current;
    if (!panel || !block) return;
    // Desplazar solo la vista en vivo, sin mover el formulario ni quitarle el foco.
    const view = panel.getBoundingClientRect();
    const box = block.getBoundingClientRect();
    panel.scrollTo?.({
      behavior: 'instant',
      top: panel.scrollTop + box.top - view.top + (box.height - panel.clientHeight) / 2,
      left: panel.scrollLeft + box.left - view.left + (box.width - panel.clientWidth) / 2,
    });
  }
  function changeZoom(value: number) {
    if (desk.current && qrBlock.current) {
      const view = desk.current.getBoundingClientRect();
      const box = qrBlock.current.getBoundingClientRect();
      keepQrVisible.current =
        box.top >= view.top && box.left >= view.left && box.bottom <= view.bottom && box.right <= view.right;
    }
    setZoom(value);
  }
  const previous = useRef(draft);
  useLayoutEffect(() => {
    const panel = desk.current;
    if (panel) {
      if (
        previous.current.footer !== draft.footer ||
        previous.current.contact !== draft.contact ||
        previous.current.signerName !== draft.signerName ||
        previous.current.signerRole !== draft.signerRole ||
        previous.current.signature !== draft.signature
      )
        panel.scrollTop = panel.scrollHeight;
      else if (previous.current.header !== draft.header || previous.current.heading !== draft.heading)
        panel.scrollTop = 0;
    }
    previous.current = draft;
  }, [draft]);
  useLayoutEffect(() => {
    if (qr) showQr();
  }, [qr]);
  useLayoutEffect(() => {
    if (keepQrVisible.current) showQr();
    keepQrVisible.current = false;
  }, [zoom]);
  return (
    <section className="ad-proof" aria-label="Vista en vivo">
      <div className="ad-bar ad-proof-bar">
        <h2>Vista en vivo</h2>
        <div className="ad-line">
          <button
            type="button"
            title="Resaltar variables"
            aria-label="Resaltar variables"
            aria-pressed={highlight}
            onClick={() => setHighlight(!highlight)}
          >
            <ScanEye />
          </button>
          <div className="ad-zoom">
            <button
              type="button"
              aria-label="Reducir vista"
              disabled={zoom <= 80}
              onClick={() => changeZoom(zoom - 10)}
            >
              <Minus />
            </button>
            <button type="button" aria-label="Restablecer zoom" onClick={() => changeZoom(100)}>
              {zoom}%
            </button>
            <button
              type="button"
              aria-label="Ampliar vista"
              disabled={zoom >= 160}
              onClick={() => changeZoom(zoom + 10)}
            >
              <Plus />
            </button>
          </div>
          <PreviewButton mode="pdf" loading={loading} disabled={!canPreview} onClick={preview} />
        </div>
      </div>
      <div ref={desk} className="ad-desk" tabIndex={0} aria-label="Contenido provisional del certificado">
        <div className="ad-sheet-wrap" style={{ width: zoom + '%' }}>
          <div
            className={'ad-sheet' + (highlight ? ' ad-highlight' : '')}
            style={{ fontFamily: head?.font || 'Arial, sans-serif' }}
          >
            <div className="ad-print-top">
              {draft.header === undefined && head?.logo && <img src={head.logo} alt="ESAP" />}
              {draft.header && <PaperImage header image={draft.header} />}
            </div>
            <div className="ad-serial ad-bar">
              {row.request_number}
              <span className="ad-draft-label">Borrador</span>
            </div>
            <div className="ad-author">
              <Formatted parts={review.heading} />
            </div>
            <div className="ad-print-title">
              <Formatted parts={review.title} />
            </div>
            <div
              className="ad-print-text"
              style={{
                fontSize: format.size / 12 + 'em',
                lineHeight: format.leading,
                textAlign: format.align,
              }}
            >
              <Formatted parts={review.body} />
            </div>
            {(draft.signature || draft.signerName?.trim() || draft.signerRole?.trim()) && (
              <div className="ad-signature" style={{ textAlign: draft.signature?.align ?? 'center' }}>
                <div style={{ justifyContent: draft.signature?.align ?? 'center' }}>
                  {draft.signature && (
                    <img
                      src={draft.signature.src}
                      alt="Imagen de firma"
                      style={{
                        width: (250 * draft.signature.width) / 816 + 'cqw',
                        height: (60 * draft.signature.width) / 816 + 'cqw',
                        objectPosition: draft.signature.align + ' bottom',
                      }}
                    />
                  )}
                </div>
                {draft.signerName?.trim()}
                {draft.signerRole?.trim() && <div className="ad-signer-role">{draft.signerRole.trim()}</div>}
              </div>
            )}
            <div className="ad-print-footer">
              <div className="ad-print-contact">{draft.contact ?? defaultContact}</div>
              {draft.footer && <PaperImage image={{ ...draft.footer, align: 'right' }} />}
            </div>
            {qr && (
              <div
                className="ad-live-qr-page"
                style={livePagePosition(qr.page)}
              >
                <div
                  ref={qrBlock}
                  role="img"
                  aria-label={`QR de muestra sin validez. ${qrPage}. ${qrCaption}`}
                  className="ad-live-qr"
                  style={relativeRect(qrRect(qr))}
                >
                  <QrSample size={qr.size} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="ad-checks">
        <div className="ad-check-state" aria-live="polite">
          {issues.length ? (
            <>
              <AlertCircle />{' '}
              {issues.length === 1 ? '1 ajuste pendiente' : issues.length + ' ajustes pendientes'}
            </>
          ) : (
            <span>
              <CheckCircle2 /> Texto listo para revisar
            </span>
          )}
        </div>
        {issues.map((issue) => (
          <button
            type="button"
            key={issue.message}
            onClick={() => {
              const target = document.getElementById('ad-' + issue.field);
              const section = target?.closest('details');
              if (section) section.open = true;
              target?.focus({ preventScroll: true });
              target?.scrollIntoView?.({ block: 'center' });
            }}
          >
            {issue.message}
          </button>
        ))}
        {review.signatureNotice && <p className="ad-no-sign">{review.signatureNotice}</p>}
        {qr ? (
          <div className="ad-bar ad-qr-jump">
            <small>{qrPage} · QR de muestra. Confirma la paginación en el PDF.</small>
            <button type="button" onClick={showQr}>
              <QrCode aria-hidden="true" /> Ir al QR
            </button>
          </div>
        ) : (
          <small>Comprueba la paginación y el membrete en el PDF antes de aprobar.</small>
        )}
      </div>
    </section>
  );
}
