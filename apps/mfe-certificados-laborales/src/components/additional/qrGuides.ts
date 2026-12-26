import type { PDFPageProxy } from 'pdfjs-dist';
import type { QrPlacement } from './api';

// Puntos de la hoja carta, con origen en la esquina superior izquierda.
export const sheet = { width: 612, height: 792 };
// Misma reserva en puntos que en additional-footer.ts. El tamaño del QR sigue siendo el del cuadrado.
export const captionHeight = 36;
type Rect = { left: number; top: number; width: number; height: number };
export type Guide = Rect & { kind: 'text' | 'image' | 'signature' };

export function qrRect(qr: QrPlacement): Rect {
  const height = qr.size + captionHeight;
  return {
    left: ((sheet.width - qr.size) * qr.x) / 100,
    top: ((sheet.height - height) * qr.y) / 100,
    width: qr.size,
    height,
  };
}

export function relativeRect(rect: Rect) {
  return {
    left: (100 * rect.left) / sheet.width + '%',
    top: (100 * rect.top) / sheet.height + '%',
    width: (100 * rect.width) / sheet.width + '%',
    height: (100 * rect.height) / sheet.height + '%',
  };
}

export function overlaps(a: Rect, b: Rect) {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

type Line = { left: number; right: number; baseline: number; height: number; text: string };
type Content = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;

function textGuides(content: Content, signer?: string): Guide[] {
  const fragments: Line[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim() || !item.height) continue;
    const [, b, c, , x, y] = item.transform;
    // La marca de agua diagonal solo aparece en borradores.
    if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01) continue;
    fragments.push({
      left: x,
      right: x + item.width,
      baseline: sheet.height - y,
      height: item.height,
      text: item.str,
    });
  }
  fragments.sort((a, b) => a.baseline - b.baseline || a.left - b.left);
  const lines: Line[] = [];
  for (const fragment of fragments) {
    const prior = lines[lines.length - 1];
    if (prior && Math.abs(fragment.baseline - prior.baseline) < 1) {
      prior.left = Math.min(prior.left, fragment.left);
      prior.right = Math.max(prior.right, fragment.right);
      prior.height = Math.max(prior.height, fragment.height);
      prior.text += fragment.text;
    } else lines.push(fragment);
  }

  const guides: Guide[] = [];
  for (const line of lines) {
    const top = line.baseline - line.height;
    const bottom = line.baseline + line.height * 0.3;
    const prior = guides[guides.length - 1];
    // Unir líneas de ancho similar sin ocupar el espacio libre al final de un párrafo.
    if (
      prior &&
      top - (prior.top + prior.height) < line.height * 0.75 &&
      Math.abs(prior.left - line.left) < 4 &&
      Math.abs(prior.left + prior.width - line.right) < 24
    ) {
      const right = Math.max(prior.left + prior.width, line.right);
      prior.left = Math.min(prior.left, line.left);
      prior.width = right - prior.left;
      prior.height = bottom - prior.top;
    } else {
      guides.push({
        kind: 'text',
        left: line.left,
        top,
        width: line.right - line.left,
        height: bottom - top,
      });
    }
  }
  // La plantilla reserva 60 pt antes del nombre y limita la firma a 250 px (187,5 pt).
  if (signer?.trim()) {
    const compact = (value: string) => value.replace(/\s/g, '').toUpperCase();
    const name = compact(signer);
    let suffix = '';
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (line.baseline > sheet.height - 130) continue; // contacto y numeración
      suffix = compact(line.text) + suffix;
      if (!name.endsWith(suffix)) break;
      if (name === suffix) {
        guides.push({
          kind: 'signature',
          left: (sheet.width - 187.5) / 2,
          top: line.baseline - line.height - 60,
          width: 187.5,
          height: 60,
        });
        break;
      }
    }
  }
  return guides;
}

export async function readGuides(page: PDFPageProxy, signer?: string, hasSignatureImage = false): Promise<Guide[]> {
  const [{ OPS, Util }, content, ops] = await Promise.all([
    import('pdfjs-dist'),
    page.getTextContent(),
    page.getOperatorList(),
  ]);
  const guides = textGuides(content, hasSignatureImage ? undefined : signer);
  // Las imágenes del encabezado y del pie se dibujan en coordenadas locales distintas.
  let matrix = page.getViewport({ scale: 1 }).transform;
  const stack: number[][] = [];
  ops.fnArray.forEach((op, index) => {
    const args = ops.argsArray[index];
    if (op === OPS.save) stack.push(matrix);
    else if (op === OPS.restore) matrix = stack.pop() ?? matrix;
    else if (op === OPS.transform) matrix = Util.transform(matrix, args);
    else if (
      op === OPS.paintImageXObject ||
      op === OPS.paintInlineImageXObject ||
      op === OPS.paintImageMaskXObject
    ) {
      const [left, top, right, bottom] = Util.getAxialAlignedBoundingBox([0, 0, 1, 1], matrix);
      // En la última hoja, la firma es la única imagen entre el membrete y la reserva del pie.
      // Usar su rectángulo impreso para respetar el tamaño y la alineación elegidos.
      const signature = hasSignatureImage && top > 90 && bottom < sheet.height - 130;
      guides.push({ kind: signature ? 'signature' : 'image', left, top, width: right - left, height: bottom - top });
    }
  });
  return guides;
}
