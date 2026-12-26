import { useEffect, useState, useRef } from 'react';
import { X, Check, AlertTriangle } from 'lucide-react';
import { QrSample, qrCaption } from './QrSample';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { QrPlacement } from './api';
import { PageLoading } from './PreviewLoading';
import { overlaps, qrRect, readGuides, relativeRect, sheet, type Guide } from './qrGuides';

const labels = { text: 'texto', image: 'imagen', signature: 'espacio de firma' };
const percent = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10));
export function QrPlacementDialog({
  url,
  initial,
  signer,
  hasSignatureImage,
  apply,
  cancel,
}: {
  url: string;
  initial: QrPlacement;
  signer?: string;
  hasSignatureImage: boolean;
  apply: (p: QrPlacement) => void;
  cancel: () => void;
}) {
  const [qr, set] = useState(initial);
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [guides, setGuides] = useState<Guide[] | null>();
  const bounds = qrRect(qr);
  const covered = new Set(guides?.filter((g) => overlaps(g, bounds)).map((g) => labels[g.kind]));
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; dx: number; dy: number } | undefined>(undefined);
  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    async function load() {
      const [lib, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.js?url'),
      ]);
      if (!active) return;
      lib.GlobalWorkerOptions.workerSrc = new URL(worker.default, import.meta.url).href;
      const task = lib.getDocument({ url, isEvalSupported: false });
      dispose = () => {
        void task.destroy();
      };
      const loaded = await task.promise;
      if (active) {
        setDoc(loaded);
        if (initial.page > loaded.numPages) set((old) => ({ ...old, page: 0 }));
      }
    }
    load().catch(() => {
      if (active) setError('No se pudo abrir la página del certificado. Cierra y vuelve a intentarlo.');
    });
    return () => {
      active = false;
      dispose?.();
    };
  }, [url, initial.page]);
  useEffect(() => {
    if (!doc) return;
    let active = true;
    let stop: (() => void) | undefined;
    setReady(false);
    setGuides(undefined);
    setError('');
    async function render() {
      const page = await doc!.getPage(qr.page || doc!.numPages);
      if (!active) return;
      const viewport = page.getViewport({ scale: 1.6 });
      const el = canvas.current!;
      el.width = viewport.width;
      el.height = viewport.height;
      const job = page.render({ canvasContext: el.getContext('2d')!, viewport });
      stop = () => job.cancel();
      // Las guías son opcionales. Su lectura no bloquea la colocación del código.
      const last = page.pageNumber === doc!.numPages;
      void readGuides(page, last ? signer : undefined, last && hasSignatureImage)
        .catch(() => null)
        .then((result) => {
          if (active) setGuides(result);
        });
      await job.promise;
      if (active) setReady(true);
    }
    render().catch(() => {
      if (active) setError('No se pudo dibujar esta página.');
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [doc, qr.page, signer, hasSignatureImage]);
  const position = (cx: number, cy: number, dx = 0, dy = 0) => {
    const rect = canvas.current!.getBoundingClientRect();
    const width = (rect.width * bounds.width) / sheet.width;
    const height = (rect.height * bounds.height) / sheet.height;
    set({
      ...qr,
      x: percent(((cx - rect.left - dx - width / 2) * 100) / (rect.width - width)),
      y: percent(((cy - rect.top - dy - height / 2) * 100) / (rect.height - height)),
    });
  };
  return (
    <section className="ad-stack">
      <div className="ad-bar">
        <h2>Ubicar código QR</h2>
        <button onClick={cancel}>
          <X />
          Cancelar
        </button>
      </div>
      <p>Pulsa sobre la hoja o arrastra el QR y su texto juntos. Las guías no se imprimen.</p>
      <div className="ad-guide-bar">
        <label>
          <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} />
          Mostrar guías
        </label>
        {showGuides && (
          <>
            <div className="ad-guide-key">
              <span data-kind="text">Texto</span>
              <span data-kind="image">Imagen</span>
              {guides?.some((g) => g.kind === 'signature') && (
                <span data-kind="signature">Espacio de firma</span>
              )}
            </div>
            <div className="ad-guide-status" role="status" aria-live="polite">
              {!ready ? null : guides === null ? (
                'Guías no disponibles'
              ) : !guides ? (
                'Leyendo guías…'
              ) : covered.size ? (
                <strong>
                  <AlertTriangle />
                  El bloque de verificación cubre {Array.from(covered).join(' y ')}
                </strong>
              ) : (
                'Sin cruces con las guías'
              )}
            </div>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="ad-qr-layout">
        <div className="ad-qr-page">
          <canvas
            aria-label="Página del certificado"
            aria-busy={!ready && !error}
            ref={canvas}
            onClick={(e) => {
              if (ready) position(e.clientX, e.clientY);
            }}
          />
          {!ready && !error && <PageLoading message="Preparando página para el QR…" />}
          {ready && showGuides && guides && (
            <div className="ad-guides" aria-hidden="true">
              {guides.map((guide, i) => (
                <div
                  key={i}
                  data-kind={guide.kind}
                  className={overlaps(guide, bounds) ? 'ad-covered' : ''}
                  style={relativeRect(guide)}
                />
              ))}
            </div>
          )}
          {ready && (
            <button
              type="button"
              aria-label={`Mover QR y texto con las flechas. ${qrCaption}`}
              className="ad-qr-overlay"
              style={relativeRect(bounds)}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const box = e.currentTarget.getBoundingClientRect();
                drag.current = {
                  id: e.pointerId,
                  dx: e.clientX - box.left - box.width / 2,
                  dy: e.clientY - box.top - box.height / 2,
                };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (d && d.id === e.pointerId) position(e.clientX, e.clientY, d.dx, d.dy);
              }}
              onLostPointerCapture={() => {
                drag.current = undefined;
              }}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 5 : 0.5;
                if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
                e.preventDefault();
                set({
                  ...qr,
                  x: percent(qr.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0)),
                  y: percent(qr.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0)),
                });
              }}
            >
              <QrSample size={qr.size} />
            </button>
          )}
        </div>
        <div className="ad-stack">
          <label>
            Hoja del QR
            <select
              value={qr.page}
              disabled={!doc}
              onChange={(e) => set({ ...qr, page: Number(e.target.value) })}
            >
              <option value="0">Última hoja</option>
              {Array.from({ length: doc?.numPages ?? 0 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Página {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tamaño del QR · {qr.size} pt
            <input
              type="range"
              min={64}
              max={120}
              step={1}
              value={qr.size}
              onChange={(e) => set({ ...qr, size: Number(e.target.value) })}
            />
            <small>Con el texto ocupa {bounds.width} × {bounds.height} pt.</small>
          </label>
          {(['x', 'y'] as const).map((key) => (
            <label key={key}>
              {key === 'x' ? 'Horizontal' : 'Vertical'} · {qr[key]} %
              <input
                type="range"
                min={0}
                max={100}
                step={0.1}
                value={qr[key]}
                onChange={(e) => set({ ...qr, [key]: Number(e.target.value) })}
              />
            </label>
          ))}
          <small>
            También puedes moverlo con las flechas. El código de verificación se activa al aprobar.
          </small>
          <button className="primary" disabled={!ready} onClick={() => apply(qr)}>
            <Check />
            Aplicar posición
          </button>
        </div>
      </div>
    </section>
  );
}
