import { BadRequestException } from '@nestjs/common';

export type StationeryImage = { src: string; width: number; align: 'left' | 'center' | 'right' };
export type QrPlacement = { page: number; x: number; y: number; size: number };
export const defaultContact = [
  'Sede principal',
  'Calle 44 # 53 - 37, CAN, Bogotá D.C.',
  'Código postal 111321',
  'Línea conmutador PBX 018000 423713',
  'Línea nacional gratuita PBX 018000 423713',
].join('\n');
export type Stationery = {
  signerName?: string;
  signerRole?: string;
  signature?: StationeryImage;
  contact?: string;
  qr?: QrPlacement;
  heading?: string;
  // Omitido usa la plantilla institucional. null oculta el elemento.
  header?: StationeryImage | null;
  footer?: StationeryImage | null;
};

// El navegador normaliza PNG y JPEG a PNG. No se aceptan URLs, rutas ni SVG del cliente.
const { PNG } = require('pngjs');
const prefix = 'data:image/png;base64,';
const maxBytes = 320 * 1024;
function readImage(input: StationeryImage | null) {
  if (input === null) return null;
  const { src, width, align } = input;
  if (
    typeof src !== 'string' ||
    src.length > prefix.length + Math.ceil(maxBytes / 3) * 4 ||
    !src.startsWith(prefix) ||
    !Number.isInteger(width) ||
    width < 20 ||
    width > 100 ||
    !['left', 'center', 'right'].includes(align)
  ) {
    throw new BadRequestException('Revisa la imagen, el tamaño y la alineación del membrete.');
  }
  const bytes = Buffer.from(src.slice(prefix.length), 'base64');
  if (
    bytes.length < 45 ||
    bytes.length > maxBytes ||
    prefix + bytes.toString('base64') !== src ||
    bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
    bytes.toString('ascii', 12, 16) !== 'IHDR' ||
    bytes.readUInt32BE(16) > 1600 ||
    bytes.readUInt32BE(20) > 440 ||
    !bytes.readUInt32BE(16) ||
    !bytes.readUInt32BE(20)
  ) {
    throw new BadRequestException('La imagen de membrete no tiene un tamaño o formato válido.');
  }
  try {
    PNG.sync.read(bytes);
  } catch {
    throw new BadRequestException('No se pudo leer la imagen del membrete.');
  }
  return { src, width, align };
}

export function readStationery(input: Stationery) {
  const out: Stationery = {};
  for (const key of ['signerName', 'signerRole'] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 160 || /[\x00-\x1f\x7f\u2028\u2029]/.test(value)) {
      throw new BadRequestException('El nombre y el cargo admiten una línea de hasta 160 caracteres cada uno.');
    }
    if (value.trim()) out[key] = value.trim();
  }
  if (input.signature != null) out.signature = readImage(input.signature) ?? undefined;
  if (input.contact !== undefined) {
    if (typeof input.contact !== 'string')
      throw new BadRequestException('Revisa los datos del pie de página.');
    const text = input.contact.replace(/\r\n?/g, '\n');
    if (
      text.split('\n').length > 7 ||
      text.split('\n').some((line) => line.length > 52) ||
      /[^\n\x20-\x7e\xa0-\xff–—‘’“”•…€]/.test(text)
    )
      throw new BadRequestException(
        'El pie admite 7 líneas de hasta 52 caracteres. Usa texto sin emojis ni símbolos especiales.',
      );
    out.contact = text.trim();
  }
  if (input.qr !== undefined) {
    const { page, x, y, size } = input.qr ?? {};
    if (
      !Number.isSafeInteger(page) ||
      page < 0 ||
      page > 1000 ||
      !Number.isFinite(x) ||
      x < 0 ||
      x > 100 ||
      !Number.isFinite(y) ||
      y < 0 ||
      y > 100 ||
      !Number.isInteger(size) ||
      size < 64 ||
      size > 120
    )
      throw new BadRequestException('Revisa la página, el tamaño y la posición del QR.');
    out.qr = { page, x, y, size };
  }
  if (input.heading !== undefined) {
    if (typeof input.heading !== 'string' || input.heading.includes('\0') || input.heading.length > 300)
      throw new BadRequestException('El título institucional admite hasta 300 caracteres.');
    out.heading = input.heading.replace(/\r\n?/g, '\n').trim();
  }
  if (input.header !== undefined) out.header = readImage(input.header);
  if (input.footer !== undefined) out.footer = readImage(input.footer);
  if (out.footer) out.footer.align = 'right';
  return out;
}

// Las imágenes se conservan en la versión que las introdujo. Las siguientes
// versiones pueden reutilizarlas incluso si cambian el tamaño o la posición.
export function versionDetails<T extends Stationery>(version: number, current: T | null, previous: T | null) {
  if (!current) return { version, draft: null };
  const draft = { ...current };
  const inheritedImages = (['header', 'footer', 'signature'] as const).filter((key) => {
    const image = draft[key];
    if (!image || image.src !== previous?.[key]?.src) return false;
    draft[key] = { ...image, src: '' };
    return true;
  });
  return { version, draft, ...(inheritedImages.length && { inheritedImages }) };
}

// Las dimensiones del espacio de firma se mantienen al cambiar la escala de la imagen.
export function additionalSignatureHtml(
  { signature, signerName, signerRole }: Stationery,
  escape: (value: string) => string,
) {
  if (!signature && !signerName && !signerRole) return '';
  const align = signature?.align ?? 'center';
  const scale = (signature?.width ?? 100) / 100;
  return `<div class="certificate-signature-spacer"></div>
    <div style="text-align:${align};overflow-wrap:anywhere">
      <div style="height:60pt;line-height:0">
        ${signature ? `<img src="${signature.src}" alt="Firma" style="width:${250 * scale}px;height:${60 * scale}px;margin-top:${60 * (1 - scale)}px;object-fit:contain;object-position:${align} bottom" />` : ''}
      </div>
      ${signerName ? `<p class="signer-name" style="text-align:inherit">${escape(signerName)}</p>` : ''}
      ${signerRole ? `<div style="font-size:11pt;line-height:1.25;margin-top:3pt">${escape(signerRole)}</div>` : ''}
    </div>`;
}

export function headerTag(image: StationeryImage) {
  return `<div style="position:absolute;left:72px;top:20px;width:672px;height:100px;text-align:${image.align};line-height:0">
    <img alt="Encabezado" src="${image.src}" style="display:inline-block;width:${image.width}%;height:100%;object-fit:contain;object-position:${image.align} center" />
  </div>`;
}
