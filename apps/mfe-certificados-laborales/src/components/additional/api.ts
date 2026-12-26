import { apiClient } from '../../../services/api/apiClient';

export const statuses = {
  PENDING: 'Pendiente',
  IN_REVIEW: 'En revisión',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
};

export const deliveryLabels = {
  SENDING: 'Enviando correo',
  SENT: 'Correo enviado',
  FAILED: 'Error de envío',
  OMITTED: 'Envío omitido por configuración',
};

export type Mark = { start: number; end: number; bold?: boolean; italic?: boolean; underline?: boolean };
export type BodyFormat = {
  size: number;
  leading: number;
  align: 'left' | 'center' | 'right' | 'justify';
  marks: Mark[];
};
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
export type Draft = Stationery & {
  template: string;
  title: string;
  body: string;
  detail: string;
  format?: BodyFormat;
};
export type RequestSummary = {
  has_qr?: boolean;
  verification_count?: number;
  last_verified_at?: string | null;
  issued_at?: string | null;
  id: string;
  request_number: string;
  subject: string;
  kind: 'CERTIFICATE' | 'OTHER';
  status: keyof typeof statuses;
  delivery: keyof typeof deliveryLabels | null;
  applicant: { name: string; document: string; documentType: string; email: string };
  created_at: string;
  updated_at: string;
  version: number;
};

export type Trace = {
  version?: number;
  inheritedImages?: ('header' | 'footer' | 'signature')[];
  action: string;
  actor: { name: string };
  at: string;
  draft?: Draft;
  reason?: string;
  receipt?: keyof typeof deliveryLabels;
  reviewers?: number;
  notified?: number;
};

export type RequestDetail = RequestSummary & {
  letterhead?: { logo: string | null; title: string; font: string };
  history: Trace[];
  templates: (Omit<Draft, 'detail'> & { label: string })[];
  variables: Record<string, string>;
  description: string;
  draft: Draft | null;
  reason: string | null;
};

const base = '/certificados/api/v1/certificates/additional-requests';
const config = { skipErrorToast: true, retries: 0, cache: 'no-store' as const };
export type Decision = 'approve' | 'reject' | 'resend';
export const defaultRequestFilters = { search: '', status: '', from: '', to: '', order: 'desc' };

export const additionalApi = {
  openCounts: () => apiClient.get<{ pending: number; in_review: number }>(base + '/open-counts', undefined, config),
  log: (id: string, page: number) =>
    apiClient.get<{ visits: string[]; verification_count: number }>(
      base + '/' + id + '/verifications',
      { page },
      config,
    ),
  list: (filters: typeof defaultRequestFilters, page: number) =>
    apiClient.get<{ items: RequestSummary[]; total: number; pageSize: number }>(
      base, { ...filters, page }, config,
    ),
  get: (id: string) => apiClient.get<RequestDetail>(base + '/' + id, undefined, config),
  preview: ({ id, version }: RequestDetail, draft: Draft) =>
    apiClient.post<{ base64: string }>(`${base}/${id}/preview`, { version, draft }, config),
  update: ({ id, version }: RequestDetail, action: Decision | 'draft', draft: Draft, reason: string) =>
    apiClient.post<RequestDetail>(
      `${base}/${id}/${action}`,
      {
        version,
        ...(action === 'reject' ? { reason } : action === 'resend' ? {} : { draft }),
      },
      config,
    ),
  download: (id: string) => apiClient.getBlob(`${base}/${id}/pdf`, undefined, config),
};

export const dateTime = (value: string) =>
  new Date(value).toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  });
export const kindLabel = (row: RequestSummary) =>
  row.kind === 'CERTIFICATE' ? 'Certificado adicional' : 'Solicitud anterior';
export const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : 'No se pudo completar la operación.';
