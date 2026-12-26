import { describe, expect, it } from 'vitest';
import { OPS, type PDFPageProxy } from 'pdfjs-dist';
import { overlaps, qrRect, readGuides, relativeRect } from './qrGuides';

const text = (str: string, x: number, y: number, width: number) => ({
  str,
  width,
  height: 12,
  transform: [12, 0, 0, 12, x, y],
});

describe('Guías de ubicación del QR', () => {
  it('agrupa el texto con formato, excluye la marca de agua y reserva la firma junto al nombre', async () => {
    const page = {
      getTextContent: async () => ({
        items: [
          text('Parte', 54, 632, 42),
          text('en negrita', 96, 632, 60),
          text('Otra línea', 54, 614, 100),
          { ...text('BORRADOR', 22, 342, 98), transform: [30, 20, -20, 30, 22, 342] },
          text('Nombre', 240, 300, 60),
          text('Apellido', 300, 300, 60),
          text('Sede', 54, 46, 20),
          text('Página 1 de 1', 284, 17, 44),
        ],
      }),
      getViewport: () => ({ transform: [1, 0, 0, -1, 0, 792] }),
      getOperatorList: async () => ({ fnArray: [], argsArray: [] }),
    } as unknown as PDFPageProxy;
    const guides = await readGuides(page, 'Nombre Apellido');
    expect(guides.map((g) => g.kind)).toEqual(['text', 'text', 'text', 'text', 'signature']);
    expect(guides[0]).toMatchObject({ left: 54, top: 148, width: 102 });
    expect(guides[0].height).toBeCloseTo(33.6);
    expect(guides[4]).toMatchObject({ height: 60, top: 420 });
    expect(await readGuides(page)).toHaveLength(4);
  });

  it('localiza encabezado y pie sin acumular las transformaciones de otras imágenes', async () => {
    const page = {
      getTextContent: async () => ({ items: [] }),
      getViewport: () => ({ transform: [1, 0, 0, -1, 0, 792] }),
      getOperatorList: async () => ({
        fnArray: [
          OPS.save,
          OPS.transform,
          OPS.paintImageXObject,
          OPS.restore,
          OPS.transform,
          OPS.paintInlineImageXObject,
        ],
        argsArray: [null, [204, 0, 0, 53, 54, 720], null, null, [100, 0, 0, 45, 458, 45], null],
      }),
    } as unknown as PDFPageProxy;
    expect(await readGuides(page)).toEqual([
      { kind: 'image', left: 54, top: 19, width: 204, height: 53 },
      { kind: 'image', left: 458, top: 702, width: 100, height: 45 },
    ]);
  });

  it('usa la imagen impresa de la firma alineada a la derecha sin duplicar la reserva central', async () => {
    const page = {
      getTextContent: async () => ({ items: [text('Nombre', 480, 250, 78)] }),
      getViewport: () => ({ transform: [1, 0, 0, -1, 0, 792] }),
      getOperatorList: async () => ({
        fnArray: [OPS.transform, OPS.paintImageXObject],
        argsArray: [[120, 0, 0, 36, 438, 280], null],
      }),
    } as unknown as PDFPageProxy;
    const guides = await readGuides(page, 'Nombre', true);
    expect(guides.filter((guide) => guide.kind === 'signature')).toEqual([
      { kind: 'signature', left: 438, top: 476, width: 120, height: 36 },
    ]);
  });

  it.each([64, 90, 120])('reserva la leyenda del QR de %i pt y detecta cruces solo con el texto', (size) => {
    const block = qrRect({ size, page: 0, x: 100, y: 100 });
    expect(block).toEqual({ left: 612 - size, top: 792 - size - 36, width: size, height: size + 36 });
    const footer = { left: 560, top: 766, width: 40, height: 15 };
    expect(overlaps({ ...block, height: size }, footer)).toBe(false);
    expect(overlaps(block, footer)).toBe(true);
  });

  it('detecta cobertura al mover o redimensionar y permite tocar un borde', () => {
    const box = { left: 64, top: 12, width: 30, height: 60 };
    const qr = { size: 64, x: 0, y: 0, page: 1 };
    expect(overlaps(qrRect(qr), box)).toBe(false);
    expect(overlaps(qrRect({ ...qr, x: 1 }), box)).toBe(true);
    expect(overlaps(qrRect({ ...qr, size: 80 }), box)).toBe(true);
    const corner = relativeRect(qrRect({ ...qr, x: 100, y: 100 }));
    expect(parseFloat(corner.left) + parseFloat(corner.width)).toBeCloseTo(100);
    expect(parseFloat(corner.top) + parseFloat(corner.height)).toBeCloseTo(100);
  });
});
