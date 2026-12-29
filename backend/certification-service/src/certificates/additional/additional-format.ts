import { BadRequestException } from '@nestjs/common';

type Mark = { start: number; end: number; bold?: boolean; italic?: boolean; underline?: boolean };
export type BodyFormat = {
  size: number;
  leading: number;
  align: 'left' | 'center' | 'right' | 'justify';
  marks: Mark[];
};

// Se persisten solo posiciones y atributos conocidos. Nunca se recibe HTML del editor.
export function readFormat(format: BodyFormat | undefined, body: string): BodyFormat | undefined {
  if (format === undefined) return;
  if (
    !format ||
    ![10, 11, 12, 13, 14].includes(format.size) ||
    ![1.15, 1.3, 1.5, 1.75, 2].includes(format.leading) ||
    !['left', 'center', 'right', 'justify'].includes(format.align) ||
    !Array.isArray(format.marks) ||
    format.marks.length > 1000 ||
    body.includes('\r')
  ) {
    throw new BadRequestException('Revisa el formato del certificado.');
  }
  const offset = body.length - body.trimStart().length;
  const length = body.trim().length;
  const marks: Mark[] = [];
  let previous = 0;
  for (const mark of format.marks) {
    if (
      !mark ||
      !Number.isSafeInteger(mark.start) ||
      !Number.isSafeInteger(mark.end) ||
      mark.start < previous ||
      mark.end <= mark.start ||
      mark.end > body.length
    ) {
      throw new BadRequestException('Revisa los segmentos de texto con formato.');
    }
    previous = mark.end;
    const start = Math.max(0, mark.start - offset);
    const end = Math.min(length, mark.end - offset);
    if (start < end)
      marks.push({
        start,
        end,
        ...(mark.bold === true && { bold: true }),
        ...(mark.italic === true && { italic: true }),
        ...(mark.underline === true && { underline: true }),
      });
  }
  return { size: format.size, leading: format.leading, align: format.align, marks };
}

// Las variables heredan el estilo del corchete de apertura. Los datos sustituidos
// nunca se analizan otra vez, aunque contengan corchetes o etiquetas.
export function resolveFormat(format: BodyFormat, body: string, values: Map<string, string>): BodyFormat {
  const offsets: number[] = [];
  let delta = 0;
  let cursor = 0;
  for (const match of body.matchAll(/\[([A-Z_]+)\]/g)) {
    const index = match.index!;
    while (cursor <= index) {
      offsets[cursor] = cursor + delta;
      cursor++;
    }
    const end = index + match[0].length;
    delta += values.get(match[1])!.length - match[0].length;
    while (cursor < end) offsets[cursor++] = end + delta;
  }
  const at = (position: number) => offsets[position] ?? position + delta;
  const marks = format.marks
    .map((m) => ({ ...m, start: at(m.start), end: at(m.end) }))
    .filter((m) => m.end > m.start);
  return { ...format, marks };
}

export function additionalBodyHtml(text: string, format: BodyFormat, escape: (s: string) => string) {
  const style =
    'overflow-wrap:anywhere;white-space:pre-wrap;text-align:' +
    format.align +
    ';text-align-last:auto;font-size:' +
    format.size +
    'pt;line-height:' +
    format.leading;
  let markIndex = 0;
  let start = 0;
  let html = '';
  function paragraph(end: number) {
    let cursor = start;
    html += '<p style="' + style + '">';
    while (cursor < end) {
      const mark = format.marks[markIndex];
      if (mark && mark.end <= cursor) {
        markIndex++;
        continue;
      }
      if (!mark || mark.start > cursor) {
        const limit = Math.min(end, mark?.start ?? end);
        html += escape(text.slice(cursor, limit));
        cursor = limit;
        continue;
      }
      const limit = Math.min(end, mark.end);
      let value = escape(text.slice(cursor, limit));
      if (mark.bold) value = '<strong>' + value + '</strong>';
      if (mark.italic) value = '<em>' + value + '</em>';
      if (mark.underline) value = '<u>' + value + '</u>';
      html += value;
      cursor = limit;
    }
    html += '</p>';
  }
  for (const match of text.matchAll(/\n\s*\n/g)) {
    paragraph(match.index!);
    start = match.index! + match[0].length;
  }
  paragraph(text.length);
  return html;
}
