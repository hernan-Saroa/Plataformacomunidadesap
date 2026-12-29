import { BadRequestException } from '@nestjs/common';
import type { CertificatesService } from '../certificates.service';
import { readFormat, resolveFormat, type BodyFormat } from './additional-format';
import { readStationery, type Stationery } from './additional-stationery';

export const MANAGE_ADDITIONAL = 'certificados-laborales.additional.manage';

export type Applicant = Awaited<ReturnType<CertificatesService['findAdditionalApplicant']>>;
export type Draft = Stationery & {
  template: string;
  title: string;
  body: string;
  detail: string;
  format?: BodyFormat;
};
export type AdditionalRequest = {
  id: string;
  request_number: string;
  applicant: Applicant;
  kind: 'CERTIFICATE' | 'OTHER';
  subject: string;
  description: string;
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';
  version: number;
  draft: Draft | null;
  reason: string | null;
  delivery: 'SENDING' | 'FAILED' | 'OMITTED' | 'SENT' | null;
  created_at: Date;
  updated_at: Date;
};

export const templates = [
  {
    template: 'CERTIFICATE',
    label: 'Certificado adicional',
    title: 'HACE CONSTAR',
    body: 'Que [NOMBRE], con documento [TIPO_DOCUMENTO] [DOCUMENTO], se desempeña en el cargo de [CARGO].\n\n[DETALLE]\n\nSe expide a solicitud de la persona interesada el [FECHA].',
  },
  {
    // Se conserva el identificador para poder abrir borradores anteriores.
    template: 'OTHER',
    label: 'Certificado con asunto y radicado',
    title: 'CERTIFICACIÓN',
    body: 'Asunto: [ASUNTO]\nRadicado: [RADICADO]\n\nSe certifica que [NOMBRE], con documento [TIPO_DOCUMENTO] [DOCUMENTO], [DETALLE]\n\nSe expide a solicitud de la persona interesada el [FECHA].',
  },
  {
    template: 'FREE',
    label: 'Certificado de redacción libre',
    title: 'CERTIFICA',
    body: 'A solicitud de [NOMBRE], con identificación [TIPO_DOCUMENTO] [DOCUMENTO], se certifica lo siguiente.\n\n[DETALLE]\n\nSe expide el [FECHA].',
  },
];

export function field(value: unknown, name: string, min: number, max: number): string {
  if (typeof value === 'string' && !value.includes('\0')) {
    const result = value.replace(/\r\n?/g, '\n').trim();
    if (result.length >= min && result.length <= max) return result;
  }
  throw new BadRequestException(`El campo «${name}» debe tener entre ${min} y ${max} caracteres.`);
}

export function readDraft(input: Draft, mode: 'strict' | 'preview' = 'strict'): Draft {
  const selected = templates.find((t) => t.template === input?.template);
  if (!selected) throw new BadRequestException('Selecciona una plantilla.');
  const body = field(input.body, 'Texto', mode === 'preview' ? 0 : 10, 8000);
  const format = readFormat(input.format, input.body);
  return {
    template: selected.template,
    ...readStationery(input),
    title: field(input.title, 'Título', mode === 'preview' ? 0 : 3, 120),
    body,
    ...(format && { format }),
    detail: field(input.detail ?? '', 'Detalle', 0, 4000),
  };
}

export function variables(row: AdditionalRequest) {
  const person = row.applicant;
  return {
    NOMBRE: person.name,
    TIPO_DOCUMENTO: person.documentType,
    DOCUMENTO: person.document,
    CARGO: person.position,
    DEPENDENCIA: person.department,
    ASUNTO: row.subject,
    RADICADO: row.request_number,
    FECHA: new Date().toLocaleDateString('es-CO', { dateStyle: 'long', timeZone: 'America/Bogota' }),
  };
}

export function renderDocument(row: AdditionalRequest, draft: Draft, preview: boolean) {
  if (!preview && draft.detail && !draft.body.includes('[DETALLE]')) {
    throw new BadRequestException(
      'Inserta [DETALLE] en el texto o vacía el campo de información solicitada.',
    );
  }
  const values = new Map(Object.entries({ ...variables(row), DETALLE: draft.detail }));
  const fill = (text: string, max = 160) => {
    if (!preview && /[\[\]]/.test(text.replace(/\[[A-Z_]+\]/g, ''))) {
      throw new BadRequestException('Revisa los corchetes y los nombres de las variables.');
    }
    let length = text.length;
    return text.replace(/\[([A-Z_]+)\]/g, (token, key) => {
      let value = values.get(key);
      if (!value?.trim() || value.trim().toUpperCase() === 'NO REGISTRADO') {
        if (!preview) {
          if (!values.has(key)) throw new BadRequestException(`Variable desconocida [${key}].`);
          throw new BadRequestException(`Completa o reemplaza [${key}] antes de generar el PDF.`);
        }
        // resolveFormat necesita la misma longitud que el texto provisional de la vista en vivo.
        value = key === 'DETALLE' ? 'Información pendiente' : token;
        values.set(key, value);
      }
      length += value.length - token.length;
      if (length > max + text.length) {
        throw new BadRequestException(`El contenido supera los ${max} caracteres.`);
      }
      return value;
    });
  };
  return {
    templateType: row.applicant.templateType,
    number: row.request_number,
    title: field(fill(draft.title), 'Título', preview ? 0 : 3, 160),
    text: field(fill(draft.body, 16000), 'Texto', preview ? 0 : 10, 16000),
    heading:
      draft.heading === undefined
        ? undefined
        : field(fill(draft.heading, 400), 'Título institucional', 0, 400),
    header: draft.header,
    footer: draft.footer,
    signerName: draft.signerName,
    signerRole: draft.signerRole,
    signature: draft.signature,
    contact: draft.contact,
    qr: draft.qr,
    ...(draft.format && { format: resolveFormat(draft.format, draft.body, values) }),
    preview,
  };
}
