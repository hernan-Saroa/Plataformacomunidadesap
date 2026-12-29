import { useEffect, useState } from 'react';
import { FileSearch, Loader2 } from 'lucide-react';

export function PreviewButton({
  mode,
  loading,
  disabled,
  onClick,
}: {
  mode: 'pdf' | 'qr';
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const pdf = mode === 'pdf';
  const label = pdf ? 'Vista previa del PDF' : 'Ubicar QR en el PDF';
  return (
    <button
      type="button"
      className={pdf ? 'ad-open-preview ad-showpdf' : 'ad-open-preview'}
      disabled={disabled || loading}
      aria-busy={loading}
      aria-label={label}
      onClick={onClick}
    >
      <span className="ad-preview-label">
        {pdf && <FileSearch aria-hidden="true" />}
        {label}
      </span>
      {loading && (
        <span className="ad-preview-loading" role="status">
          <Loader2 className="ad-spinner" aria-hidden="true" />
          {pdf ? 'Abriendo PDF…' : 'Abriendo QR…'}
        </span>
      )}
    </button>
  );
}

export function PageLoading({ message }: { message: string }) {
  return (
    <div className="ad-page-loading" role="status">
      <Loader2 className="ad-spinner" aria-hidden="true" />
      {message}
    </div>
  );
}

export function PdfFrame({ url }: { url: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'fallback'>('loading');
  useEffect(() => {
    if (state !== 'loading') return;
    // Algunos visores externos no notifican la carga del PDF al iframe.
    const timer = window.setTimeout(() => setState('fallback'), 15000);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <div className="ad-pdf-frame">
      <iframe
        title="Vista previa del certificado"
        src={url}
        aria-busy={state === 'loading'}
        onLoad={() => setState('ready')}
        onErrorCapture={() => setState('fallback')}
      />
      {state === 'loading' && <PageLoading message="Cargando vista previa…" />}
      {state === 'fallback' && (
        <small role="status">Si el PDF no se ve, abre el borrador en otra pestaña.</small>
      )}
    </div>
  );
}
