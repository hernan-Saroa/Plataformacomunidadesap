import type { BodyFormat, Draft, Mark, RequestDetail, StationeryImage, Trace } from './api';

export const defaultFormat: BodyFormat = { size: 12, leading: 1.5, align: 'justify', marks: [] };

export const variableLabels: Record<string, string> = {
  NOMBRE: 'Nombre completo',
  TIPO_DOCUMENTO: 'Tipo de documento',
  DOCUMENTO: 'Identificación',
  CARGO: 'Cargo',
  DEPENDENCIA: 'Dependencia',
  ASUNTO: 'Asunto',
  RADICADO: 'Radicado',
  FECHA: 'Fecha de expedición',
  DETALLE: 'Información solicitada',
};

export function initialDraft(row: RequestDetail): Draft {
  if (row.draft) return row.draft;
  const match = row.templates.find((t) => t.template === row.kind) || row.templates[0];
  return { template: match.template, title: match.title, body: match.body, detail: '' };
}

export function expandHistory(history: Trace[]) {
  let previous: Draft | undefined;
  return history.map((item) => {
    if (!item.draft) return item;
    const draft = { ...item.draft };
    for (const key of item.inheritedImages ?? []) {
      const image = draft[key];
      const source = previous?.[key];
      if (image && source) draft[key] = { ...image, src: source.src };
    }
    previous = draft;
    return { ...item, draft };
  });
}

function sameImage(a?: StationeryImage | null, b?: StationeryImage | null) {
  return a === b || !!(a && b && a.src === b.src && a.width === b.width && a.align === b.align);
}
export function sameDraft(a: Draft, b: Draft) {
  const x = a.format ?? defaultFormat;
  const y = b.format ?? defaultFormat;
  return (
    a.template === b.template &&
    (a.signerName ?? '') === (b.signerName ?? '') &&
    (a.signerRole ?? '') === (b.signerRole ?? '') &&
    sameImage(a.signature, b.signature) &&
    a.heading === b.heading &&
    a.contact === b.contact &&
    a.qr?.page === b.qr?.page &&
    a.qr?.size === b.qr?.size &&
    a.qr?.x === b.qr?.x &&
    a.qr?.y === b.qr?.y &&
    sameImage(a.header, b.header) &&
    sameImage(a.footer, b.footer) &&
    a.title === b.title &&
    a.body === b.body &&
    a.detail === b.detail &&
    x.size === y.size &&
    x.align === y.align &&
    x.leading === y.leading &&
    x.marks.length === y.marks.length &&
    x.marks.every((m, i) => {
      const n = y.marks[i];
      return (
        m.start === n.start &&
        m.end === n.end &&
        !!m.bold === !!n.bold &&
        !!m.italic === !!n.italic &&
        !!m.underline === !!n.underline
      );
    })
  );
}

export const available = (value?: string) =>
  !!value?.trim() && value.trim().toUpperCase() !== 'NO REGISTRADO';

export type Fragment = { text: string; token?: string; missing?: boolean; mark?: Mark };
export type Issue = {
  field: 'title' | 'body' | 'detail' | 'heading' | 'contact' | 'signerName' | 'signerRole';
  message: string;
};

export function reviewDraft(row: RequestDetail, draft: Draft) {
  const issues: Issue[] = [];
  function warn(field: Issue['field'], message: string) {
    if (!issues.some((i) => i.message === message)) issues.push({ field, message });
  }
  const detail = draft.detail.trim();
  for (const key of ['signerName', 'signerRole'] as const) {
    const value = draft[key] ?? '';
    if (value.length > 160 || /[\x00-\x1f\x7f\u2028\u2029]/.test(value))
      warn(key, 'El nombre y el cargo admiten una línea de hasta 160 caracteres cada uno.');
  }
  const lines = (draft.contact ?? '').split('\n');
  if (lines.length > 7 || lines.some((line) => line.length > 52))
    warn('contact', 'El pie admite hasta 7 líneas de 52 caracteres cada una.');
  if (/[^\n\x20-\x7e\xa0-\xff–—‘’“”•…€]/.test(draft.contact ?? ''))
    warn('contact', 'Usa texto sin emojis ni símbolos especiales en el pie.');
  const format = draft.format ?? defaultFormat;
  if ((draft.heading?.length ?? 0) > 300)
    warn('heading', 'El título institucional admite hasta 300 caracteres.');
  if (detail.length > 4000) warn('detail', 'El detalle supera los 4000 caracteres.');
  if (format.marks.length > 1000) warn('body', 'Simplifica el formato del texto antes de guardar.');
  // Un borrador incompleto se puede visualizar dentro de los límites del PDF.
  let canPreview = issues.length === 0 && draft.title.length <= 120 && draft.body.length <= 8000;
  if (draft.title.trim().length < 3 || draft.title.length > 120)
    warn('title', 'El título debe tener entre 3 y 120 caracteres.');
  if (draft.body.trim().length < 10 || draft.body.length > 8000)
    warn('body', 'El texto debe tener entre 10 y 8000 caracteres.');
  const canSave = issues.length === 0;
  const orphan = !!detail && !draft.body.includes('[DETALLE]');
  if (orphan) warn('body', 'Inserta [DETALLE] en el texto o vacía la información solicitada.');
  const values = new Map(Object.entries({ ...row.variables, DETALLE: detail }));
  const used = new Set<string>();
  function resolve(field: 'title' | 'body' | 'heading') {
    const text = draft[field] ?? '';
    const marks = field === 'body' ? format.marks : [];
    const parts: Fragment[] = [];
    const max = field === 'body' ? 16000 : field === 'heading' ? 400 : 160;
    const tooLong =
      field === 'body'
        ? 'El texto completo supera los 16000 caracteres.'
        : field === 'heading'
          ? 'El título institucional completo supera los 400 caracteres.'
          : 'El título completo supera los 160 caracteres.';
    let cursor = 0;
    let markIndex = 0;
    let length = 0;
    function markAt(index: number) {
      while (marks[markIndex]?.end <= index) markIndex++;
      return marks[markIndex]?.start <= index ? marks[markIndex] : undefined;
    }
    function literal(end: number) {
      while (cursor < end) {
        const mark = markAt(cursor);
        const limit = Math.min(end, mark?.end ?? marks[markIndex]?.start ?? end);
        const value = text.slice(cursor, limit);
        if (/[\[\]]/.test(value)) warn(field, 'Revisa los corchetes y los nombres de las variables.');
        parts.push({ text: value, mark });
        length += value.length;
        cursor = limit;
      }
    }
    for (const match of text.matchAll(/\[([A-Z_]+)\]/g)) {
      literal(match.index!);
      const token = match[1];
      used.add(token);
      const value = values.get(token);
      const missing = !available(value);
      if (missing) {
        if (token === 'DETALLE')
          warn('detail', 'Completa la información solicitada para reemplazar [DETALLE].');
        else if (!values.has(token)) warn(field, 'Variable desconocida ' + match[0] + '.');
        else warn(field, 'Reemplaza ' + match[0] + ' por el dato verificado.');
      }
      const display = missing ? (token === 'DETALLE' ? 'Información pendiente' : match[0]) : value!;
      length += display.length;
      if (length > max + text.length) {
        canPreview = false;
        warn(field, tooLong);
        return parts;
      }
      parts.push({ text: display, token, missing, mark: markAt(cursor) });
      cursor += match[0].length;
    }
    literal(text.length);
    const resolved = parts
      .map((p) => p.text)
      .join('')
      .trim();
    if (resolved.length > max) {
      canPreview = false;
      warn(field, tooLong);
    } else if (field !== 'heading' && canSave && resolved.length < (field === 'body' ? 10 : 3))
      warn(field, field === 'body' ? 'Amplía el texto final del certificado.' : 'Amplía el título final.');
    return parts;
  }
  const heading = draft.heading === undefined ? [{ text: row.letterhead?.title || '' }] : resolve('heading');
  const title = resolve('title');
  const body = resolve('body');
  let signatureNotice = '';
  if (!draft.signerName?.trim()) {
    signatureNotice = draft.signature
      ? 'El PDF incluirá la imagen de firma sin el nombre del firmante.'
      : 'El PDF se emitirá sin nombre del firmante ni imagen de firma.';
  } else if (!draft.signature) {
    signatureNotice = 'El PDF se emitirá sin imagen de firma.';
  }
  return { heading, title, body, issues, used, canPreview, canSave, orphan, format, signatureNotice };
}
export type Review = ReturnType<typeof reviewDraft>;
