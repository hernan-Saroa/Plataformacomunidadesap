import { BadRequestException } from '@nestjs/common';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as QRCode from 'qrcode';
import { defaultContact, type QrPlacement, type StationeryImage } from './additional-stationery';

// Unidades PDF en puntos. La reserva del cierre y el margen ocupan 171 pt.
// La imagen se limita al 40 % derecho y el contacto al 56 % izquierdo.
const bottom = 45;
const margin = 54;
const maxHeight = 82.5;

// Puntos PDF, en correspondencia con qrGuides.ts del editor de adicionales.
const captionHeight = 36;
const captionLines = ['Escanee el código QR', 'para verificar el', 'certificado'];

export async function addAdditionalFooter(
  bytes: Buffer,
  footer?: StationeryImage | null,
  contact = defaultContact,
  qr?: QrPlacement,
  qrUrl?: string,
): Promise<Buffer> {
  if (!footer && !contact && !qr) return bytes;
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const last = pdf.getPageCount() - 1;
  const page = pdf.getPage(last);
  const usable = page.getWidth() - margin * 2;
  const font = contact || qr ? await pdf.embedFont(StandardFonts.Helvetica) : undefined;
  if (contact && font) {
    const lines = contact.split('\n');
    const longest = Math.max(...lines.map((line) => font.widthOfTextAtSize(line, 1)));
    const size = Math.min(7, (usable * 0.56) / longest);
    lines.forEach((line, i) => {
      if (line) page.drawText(line, { font, size, x: margin, y: bottom + 2 + (lines.length - 1 - i) * 10.5 });
    });
  }
  if (footer) {
    const image = await pdf.embedPng(footer.src);
    const { width, height } = image.scaleToFit((usable * 0.4 * footer.width) / 100, maxHeight);
    page.drawImage(image, { x: page.getWidth() - margin - width, y: bottom, width, height });
  }
  if (qr && font) {
    const index = qr.page === 0 ? last : qr.page - 1;
    if (index > last)
      throw new BadRequestException('La página elegida para el QR ya no existe. Ajusta su ubicación.');
    const target = pdf.getPage(index);
    const png = await QRCode.toBuffer(qrUrl ?? 'BORRADOR SIN VALIDEZ', {
      width: 640,
      margin: 4,
      errorCorrectionLevel: 'M',
    });
    const code = await pdf.embedPng(png);
    const { size } = qr;
    const x = ((target.getWidth() - size) * qr.x) / 100;
    const y = ((target.getHeight() - size - captionHeight) * (100 - qr.y)) / 100;
    target.drawImage(code, { width: size, height: size, x, y: y + captionHeight });
    target.drawRectangle({ x, y, width: size, height: captionHeight, color: rgb(1, 1, 1) });
    // La primera línea en Helvetica mide 9,95 em. Dejar 2 pt de margen a cada lado.
    const fontSize = Math.min(8, (size - 4) / 10);
    captionLines.forEach((line, i) => {
      target.drawText(line, {
        x: x + (size - font.widthOfTextAtSize(line, fontSize)) / 2,
        y: y + captionHeight - (10 + i * 11),
        font,
        size: fontSize,
        color: rgb(0, 0.4, 0.8),
      });
    });
  }
  return Buffer.from(await pdf.save());
}
