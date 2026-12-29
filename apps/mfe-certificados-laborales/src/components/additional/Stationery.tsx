import { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  PanelBottom,
  PanelTop,
  PenLine,
  QrCode,
  ImagePlus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { Draft, StationeryImage } from './api';
import { defaultContact } from './api';
import { qrRect, relativeRect, sheet } from './qrGuides';

export async function prepareImage(file: File) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('Elige una imagen PNG o JPG de hasta 5 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('No se pudo leer la imagen. Prueba con otro archivo PNG o JPG.');
  });
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo procesar la imagen.');
    let scale = Math.min(1, 1600 / bitmap.width, 440 / bitmap.height);
    for (let i = 0; i < 6; i++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/png');
      if (url.startsWith('data:image/png;base64,') && url.length < 436900) return url;
      scale *= 0.78;
    }
    throw new Error('Reduce el tamaño de la imagen e inténtalo de nuevo.');
  } finally {
    bitmap.close();
  }
}

const labels = { header: 'Encabezado', footer: 'Pie de página', signature: 'Firma' };
type Slot = keyof typeof labels;
// Ancho útil de la hoja carta en píxeles CSS. Se recomienda el doble
// para conservar nitidez en el PDF y al imprimir.
const imageHeights = { header: 100, footer: 110 };
export function recommendedSize(slot: Slot, width = 100) {
  if (slot === 'signature') {
    // En el PDF la firma mide como máximo 250 × 60 px.
    return { width: Math.round((500 * width) / 100), height: Math.round((120 * width) / 100) };
  }
  return {
    width: Math.round((1344 * (slot === 'footer' ? 0.4 : 1) * width) / 100),
    height: imageHeights[slot] * 2,
  };
}
const alignment = [
  ['left', 'Izquierda', AlignLeft],
  ['center', 'Centro', AlignCenter],
  ['right', 'Derecha', AlignRight],
] as const;

function ImageControl({
  slot,
  image,
  logo,
  update,
  setLoading,
}: {
  slot: Slot;
  image?: StationeryImage | null;
  logo?: string | null;
  update: (image?: StationeryImage | null) => void;
  setLoading: (value: boolean) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [size, setSize] = useState<{ src: string; width: number; height: number }>();
  const label = labels[slot];
  const signing = slot === 'signature';
  const thumbnail = image === undefined ? logo : image?.src;
  const recommended = recommendedSize(slot, image?.width);
  const actual = size?.src === image?.src ? size : undefined;
  const lowResolution =
    actual && actual.width < recommended.width / 2 && actual.height < recommended.height / 2;
  async function pick(input: HTMLInputElement) {
    const selected = input.files?.[0];
    input.value = '';
    if (!selected) return;
    setLoading(true);
    setError('');
    try {
      const src = await prepareImage(selected);
      update({
        src,
        width: image?.width ?? 100,
        align: slot === 'footer' ? 'right' : (image?.align ?? (signing ? 'center' : 'left')),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="ad-picture" aria-label={label}>
      <div className="ad-bar">
        <div className="ad-line">
          {thumbnail && (
            <img
              src={thumbnail}
              alt=""
              onLoad={(e) => {
                const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
                if (image) setSize({ src: image.src, width, height });
              }}
            />
          )}
          <div>
            <strong>{label}</strong>
            <small>
              {image
                ? 'Imagen personalizada'
                : image === null
                  ? 'Oculto'
                  : slot === 'header'
                    ? 'Logo institucional'
                    : 'Sin imagen'}
            </small>
          </div>
        </div>
        <div className="ad-line">
          <input
            type="file"
            hidden
            ref={file}
            accept="image/jpeg,image/png"
            aria-label={'Archivo de ' + label.toLowerCase()}
            onChange={(e) => void pick(e.target)}
          />
          <button
            type="button"
            aria-label={'Cambiar imagen de ' + label.toLowerCase()}
            onClick={() => file.current?.click()}
          >
            <Upload />
            {image ? 'Cambiar' : 'Subir imagen'}
          </button>
          {(signing ? !!image : image !== null) && (
            <button
              type="button"
              title={
                signing
                  ? 'Quitar imagen de firma'
                  : slot === 'footer'
                    ? 'Ocultar imagen del pie de página'
                    : 'Ocultar encabezado'
              }
              onClick={() => {
                setError('');
                update(null);
              }}
            >
              <X />
            </button>
          )}
          {!signing && image !== undefined && (
            <button
              type="button"
              title={slot === 'footer' ? 'Restablecer imagen del pie de página' : 'Restablecer encabezado'}
              onClick={() => {
                setError('');
                update();
              }}
            >
              <RotateCcw />
            </button>
          )}
        </div>
      </div>
      <div className="ad-picture-size" aria-live="polite">
        <small>
          Recomendado{image && image.width !== 100 ? ' al ' + image.width + '%' : ''} ·{' '}
          <strong>
            {recommended.width} × {recommended.height} px
          </strong>
        </small>
        {actual && (
          <small>
            Imagen ajustada · {actual.width} × {actual.height} px
          </small>
        )}
      </div>
      {lowResolution && (
        <small className="ad-resolution-warning">
          La imagen puede perder nitidez al imprimir. Usa una de mayor resolución o reduce el ancho.
        </small>
      )}
      {image && (
        <div className="ad-bar ad-picture-options">
          <label>
            {signing ? 'Tamaño' : 'Ancho'}{' '}
            <select
              value={image.width}
              aria-label={signing ? 'Tamaño de firma' : 'Ancho de ' + label.toLowerCase()}
              onChange={(e) => update({ ...image, width: Number(e.target.value) })}
            >
              {[20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
            </select>
          </label>
          <div className="ad-line">
            {slot === 'footer' ? (
              <small>Esquina inferior derecha</small>
            ) : (
              alignment.map(([align, name, Icon]) => (
                <button
                  type="button"
                  key={align}
                  title={label + ' · ' + name}
                  aria-pressed={image.align === align}
                  onClick={() => update({ ...image, align })}
                >
                  <Icon />
                </button>
              ))
            )}
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function SignatureControls({
  draft,
  change,
  setLoading,
}: {
  draft: Draft;
  change: (next: Draft) => void;
  setLoading: (value: boolean) => void;
}) {
  return (
    <details className="ad-stationery ad-signer-controls">
      <summary>
        <PenLine aria-hidden="true" />
        <span>
          Firma y datos del firmante
          <small>{draft.signature ? 'Con imagen' : 'Sin imagen'}</small>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="ad-picture ad-signer-fields">
        <label>
          Nombre del firmante
          <input
            id="ad-signerName"
            maxLength={160}
            value={draft.signerName ?? ''}
            placeholder="Nombres y apellidos"
            onChange={(e) => change({ ...draft, signerName: e.target.value })}
          />
        </label>
        <label>
          Cargo del firmante
          <input
            id="ad-signerRole"
            maxLength={160}
            value={draft.signerRole ?? ''}
            placeholder="Cargo o dependencia"
            onChange={(e) => change({ ...draft, signerRole: e.target.value })}
          />
        </label>
      </div>
      <ImageControl
        slot="signature"
        image={draft.signature}
        update={(signature) => change({ ...draft, signature: signature ?? undefined })}
        setLoading={setLoading}
      />
      <small>
        Usa una imagen de firma autorizada en PNG o JPG de hasta 5 MB. La alineación se aplica a la firma,
        el nombre y el cargo de este certificado.
      </small>
    </details>
  );
}

export function StationeryControls({
  draft,
  logo,
  change,
  setLoading,
}: {
  draft: Draft;
  logo?: string | null;
  change: (next: Draft) => void;
  setLoading: (value: boolean) => void;
}) {
  return (
    <details className="ad-stationery">
      <summary>
        <ImagePlus aria-hidden="true" />
        <span>
          Encabezado y pie de página
          <small>
            {draft.header !== undefined || draft.footer !== undefined || draft.contact !== undefined
              ? 'Personalizado'
              : 'Institucional'}
          </small>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      {(['header', 'footer'] as const).map((slot) => (
        <ImageControl
          key={slot}
          slot={slot}
          image={draft[slot]}
          logo={slot === 'header' ? logo : undefined}
          update={(value) => change({ ...draft, [slot]: value })}
          setLoading={setLoading}
        />
      ))}
      <div className="ad-picture">
        <div className="ad-bar">
          <label htmlFor="ad-contact">Texto del pie de página</label>
          {draft.contact !== undefined && (
            <button type="button" onClick={() => change({ ...draft, contact: undefined })}>
              <RotateCcw /> Restablecer texto
            </button>
          )}
        </div>
        <textarea
          id="ad-contact"
          rows={5}
          value={draft.contact ?? defaultContact}
          placeholder="Sin texto en el pie"
          onChange={(e) => change({ ...draft, contact: e.target.value })}
        />
        <small>Hasta 7 líneas de 52 caracteres. Déjalo vacío para ocultar solo el texto.</small>
      </div>
      <small>
        PNG o JPG de hasta 5 MB. El texto queda a la izquierda y la imagen a la derecha en la última hoja.
      </small>
    </details>
  );
}

function imageSettings(image: StationeryImage) {
  return image.width + '% · ' + alignment.find(([key]) => key === image.align)?.[1];
}

export function ApprovalStationery({ draft, logo }: { draft: Draft; logo?: string | null }) {
  const { header, footer, contact, signature, signerName, signerRole, qr } = draft;
  const headerSrc = header === undefined ? logo : header?.src;
  const headerLabel = headerSrc ? 'Logo institucional' : 'Sin imagen';
  return (
    <ul className="ad-approval-stationery">
      <li>
        <PanelTop aria-hidden="true" />
        <div>
          <strong>Encabezado</strong>
          <small>{header ? 'Ancho ' + imageSettings(header) : header === null ? 'Oculto' : headerLabel}</small>
        </div>
        {headerSrc && <img src={headerSrc} alt="Encabezado del certificado" />}
      </li>
      <li>
        <PanelBottom aria-hidden="true" />
        <div>
          <strong>Pie de página</strong>
          <small>{contact === undefined ? 'Datos institucionales' : contact.trim() || 'Sin texto'}</small>
          <small>{footer ? 'Imagen al ' + imageSettings(footer) : 'Sin imagen'}</small>
        </div>
        {footer && <img src={footer.src} alt="Imagen del pie de página" />}
      </li>
      {(signature || signerName?.trim() || signerRole?.trim()) && (
        <li>
          <PenLine aria-hidden="true" />
          <div>
            <strong>Firmante</strong>
            <small>{signerName?.trim()}</small>
            <small>{signerRole?.trim()}</small>
            {signature && <small>{imageSettings(signature)}</small>}
          </div>
          {signature && <img src={signature.src} alt="Firma del certificado" />}
        </li>
      )}
      <li>
        <QrCode aria-hidden="true" />
        <div>
          <strong>Verificación por QR</strong>
          {qr ? (
            <small>
              <span>{qr.page ? 'Página ' + qr.page : 'Última página'} · {qr.size} pt</span>{' '}
              <span>X {qr.x}% · Y {qr.y}%</span>
            </small>
          ) : (
            <small>Desactivada</small>
          )}
        </div>
        {qr && (
          <div className="ad-qr-map" aria-hidden="true" style={{ aspectRatio: sheet.width / sheet.height }}>
            <span style={relativeRect(qrRect(qr))} />
          </div>
        )}
      </li>
    </ul>
  );
}

export function StationerySummary({ draft }: { draft: Draft }) {
  return (
    <div className="ad-stationery-summary">
      <p>Firmante · {draft.signerName || 'Sin nombre registrado en esta versión'}</p>
      {draft.signerRole && <p>Cargo · {draft.signerRole}</p>}
      <p className="ad-text">
        Pie de página · {draft.contact === undefined ? 'Datos institucionales' : draft.contact || 'Sin texto'}
      </p>
      <p>
        QR ·{' '}
        {draft.qr
          ? (draft.qr.page ? 'Página ' + draft.qr.page : 'Última página') +
            ' · ' +
            draft.qr.size +
            ' pt · X ' +
            draft.qr.x +
            ' % · Y ' +
            draft.qr.y +
            ' %'
          : 'Desactivado'}
      </p>
      <p className="ad-text">
        {draft.heading === undefined
          ? 'Título institucional predeterminado'
          : draft.heading || 'Sin título institucional'}
      </p>
      {(['header', 'footer', 'signature'] as const).map((slot) => {
        const image = draft[slot];
        if (slot === 'signature' && !image) return null;
        return (
          <div key={slot}>
            <small>
              {labels[slot]} ·{' '}
              {image
                ? imageSettings(image)
                : image === null
                  ? 'Oculto'
                  : slot === 'header'
                    ? 'Institucional'
                    : 'Sin imagen'}
            </small>
            {image && <img src={image.src} alt={labels[slot]} loading="lazy" />}
          </div>
        );
      })}
    </div>
  );
}
