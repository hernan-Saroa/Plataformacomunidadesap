import React from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AdditionalEditor } from './AdditionalEditor';
import { toast } from 'sonner';
import { PdfFrame } from './PreviewLoading';
import { additionalApi, type RequestDetail } from './api';

vi.mock('../../../services/api/apiClient', () => ({ apiClient: {} }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

const row: RequestDetail = {
  id: 'id',
  request_number: 'AD-123',
  kind: 'OTHER',
  status: 'PENDING',
  delivery: null,
  applicant: {
    document: '1234567',
    documentType: 'CC',
    email: 'persona@example.test',
    name: 'Persona de prueba',
  },
  subject: 'Carta',
  description: 'Descripción del requerimiento',
  version: 1,
  created_at: '2026-11-02T11:00:00Z',
  updated_at: '2026-11-02T11:00:00Z',
  reason: null,
  draft: null,
  history: [],
  variables: { NOMBRE: 'Persona de prueba' },
  templates: [
    {
      template: 'CERTIFICATE',
      label: 'Certificado',
      title: 'Certificado',
      body: 'Se certifica que [DETALLE]',
    },
    { template: 'OTHER', label: 'Otro', title: 'Respuesta', body: 'Su respuesta es [DETALLE]' },
  ],
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('vuelve a la bandeja directamente y pide confirmación si hay cambios sin guardar', () => {
  const onBack = vi.fn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<AdditionalEditor initial={row} onBack={onBack} />);
  const back = screen.getByRole('button', { name: 'Volver a la bandeja' });
  fireEvent.click(back);
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();

  const title = screen.getByLabelText('Título del certificado') as HTMLInputElement;
  fireEvent.change(title, { target: { value: 'Título en edición' } });
  fireEvent.click(back);
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(title.value).toBe('Título en edición');
  fireEvent.click(back);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(onBack).toHaveBeenCalledTimes(2);
});

it('muestra el asunto completo y el mensaje al desplegar la solicitud sin modificar el borrador', () => {
  const initial = { ...row, subject: 'Solicitud de certificado '.repeat(4).trim() };
  render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  const info = within(screen.getByRole('region', { name: 'Información de la solicitud' }));
  expect(info.getByText(initial.applicant.name)).toBeTruthy();
  expect(info.getByText(initial.applicant.email)).toBeTruthy();
  const subject = info.getByText(initial.subject);
  const message = info.getByText(initial.description);
  expect(message.closest('[hidden]')).toBeTruthy();
  fireEvent.click(info.getByRole('button', { name: 'Ver solicitud', expanded: false }));
  expect(message.closest('[hidden]')).toBeNull();
  expect(subject.classList.contains('ad-truncate-subject')).toBe(false);
  fireEvent.click(info.getByRole('button', { name: 'Ocultar solicitud', expanded: true }));
  expect(message.closest('[hidden]')).toBeTruthy();
  expect(screen.getByText('Plantilla original')).toBeTruthy();
});

it('guarda el texto aparte de la imagen, activa el QR solo si se solicita y permite deshacer', async () => {
  const initial = {
    ...row,
    draft: {
      template: 'OTHER',
      title: 'Ejemplo',
      body: 'Contenido del certificado',
      detail: '',
      footer: { src: 'data:image/png;base64,AAAA', align: 'right' as const, width: 80 },
    },
  };
  const update = vi.spyOn(additionalApi, 'update').mockResolvedValue({ ...initial, status: 'IN_REVIEW' });
  const { container } = render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  const footer = container.querySelector('.ad-print-footer')!;
  expect(footer.textContent).toContain('Sede principal');
  expect(footer.querySelector('img')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Texto del pie de página'), {
    target: { value: 'Sede principal de prueba' },
  });
  fireEvent.click(screen.getByTitle('Ocultar imagen del pie de página'));
  expect(footer.textContent).toBe('Sede principal de prueba');
  fireEvent.click(screen.getByLabelText('Deshacer'));
  expect(footer.querySelector('img')).toBeTruthy();
  expect(screen.queryByText('Ubicar QR en el PDF')).toBeNull();
  fireEvent.click(screen.getByLabelText('Incluir QR de verificación'));
  expect(screen.getByText('Ubicar QR en el PDF')).toBeTruthy();
  fireEvent.click(screen.getByText('Guardar borrador'));
  await screen.findByText('En revisión');
  expect(update).toHaveBeenCalledWith(
    initial,
    'draft',
    expect.objectContaining({
      contact: 'Sede principal de prueba',
      footer: initial.draft.footer,
      qr: { size: 80, x: 84, y: 77, page: 0 },
    }),
    '',
  );
});

it('muestra el QR guardado con su leyenda y permite ocultarlo y recuperarlo sin generar un PDF', () => {
  const preview = vi.spyOn(additionalApi, 'preview');
  const qr = { page: 0, size: 90, x: 70.5, y: 93.9 };
  const initial = { ...row, draft: { ...row.templates[1], detail: 'Texto de prueba', qr } };
  const { container } = render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  const proof = within(screen.getByRole('region', { name: 'Vista en vivo' }));
  const sample = () => proof.getByRole('img', { name: /QR de muestra sin validez. Última hoja/ });
  const block = sample();
  expect(block.getAttribute('aria-label')).toContain('Escanee el código QR para verificar el certificado');
  expect(block.querySelectorAll('tspan')).toHaveLength(3);
  expect(parseFloat(block.style.left)).toBeCloseTo((522 * qr.x) / 612);
  expect(parseFloat(block.style.top)).toBeCloseTo((666 * qr.y) / 792);
  expect(parseFloat(block.style.width)).toBeCloseTo((100 * qr.size) / 612);
  expect(parseFloat(block.style.height)).toBeCloseTo((100 * 126) / 792);
  fireEvent.click(proof.getByText('Ir al QR'));
  fireEvent.click(proof.getByLabelText('Ampliar vista'));
  expect(container.querySelector<HTMLElement>('.ad-sheet-wrap')?.style.width).toBe('110%');
  expect(sample()).toBe(block);
  fireEvent.click(screen.getByLabelText('Incluir QR de verificación'));
  expect(proof.queryByRole('img', { name: /QR de muestra/ })).toBeNull();
  expect(proof.queryByText('Ir al QR')).toBeNull();
  fireEvent.click(screen.getByLabelText('Deshacer'));
  expect(sample().style.top).toBe(block.style.top);
  expect(preview).not.toHaveBeenCalled();
});

it('muestra las consultas del radicado aprobado, permite paginar y actualiza desde la primera página', async () => {
  const log = vi
    .spyOn(additionalApi, 'log')
    .mockResolvedValueOnce({ visits: [row.created_at], verification_count: 11 })
    .mockResolvedValueOnce({ visits: [row.created_at], verification_count: 11 })
    .mockResolvedValueOnce({ visits: [row.created_at], verification_count: 12 });
  render(<AdditionalEditor initial={{ ...row, status: 'APPROVED', has_qr: true }} onBack={vi.fn()} />);
  await screen.findByText('Consulta 11');
  fireEvent.click(screen.getByText('Siguiente'));
  await screen.findByText('Consulta 1');
  fireEvent.click(screen.getByTitle('Actualizar consultas'));
  await screen.findByText('Consulta 12');
  expect(log.mock.calls).toEqual([
    [row.id, 1],
    [row.id, 2],
    [row.id, 1],
  ]);
});

it('personaliza el título, muestra variables y conserva el membrete al cambiar la plantilla', async () => {
  const initial = {
    ...row,
    letterhead: { title: 'TÍTULO BASE', signer: 'Firmante', logo: null, hasSignature: true, font: 'Arial' },
  };
  const update = vi.spyOn(additionalApi, 'update').mockResolvedValue(initial);
  const { container } = render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  const heading = screen.getByLabelText('Título institucional') as HTMLTextAreaElement;
  expect(heading.value).toBe('TÍTULO BASE');
  fireEvent.change(heading, { target: { value: 'Institución [SIN_VALOR]' } });
  expect(container.querySelector('.ad-token-layer .ad-token-unknown')?.textContent).toBe('[SIN_VALOR]');
  expect(screen.getByText(/Variable desconocida/)).toBeTruthy();
  fireEvent.click(screen.getByText('Restablecer título institucional'));
  expect(heading.value).toBe('TÍTULO BASE');
  fireEvent.change(heading, { target: { value: 'Institución [NOMBRE]' } });
  expect(container.querySelector('.ad-token-layer .ad-token-variable')?.textContent).toBe('[NOMBRE]');
  expect(container.querySelector('.ad-author')?.textContent).toBe('Institución Persona de prueba');
  fireEvent.click(screen.getByText('Encabezado y pie de página'));
  expect(screen.getByText('1344 × 200 px')).toBeTruthy();
  expect(screen.getByText('538 × 220 px')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Ocultar encabezado'));
  fireEvent.click(screen.getByTitle('Ocultar imagen del pie de página'));
  expect(container.querySelector('.ad-print-footer')?.textContent).toContain('Sede principal');
  fireEvent.click(screen.getByTitle('Restablecer imagen del pie de página'));
  expect(container.querySelector('.ad-print-footer')?.textContent).toContain('Sede principal');
  fireEvent.change(screen.getByLabelText('Plantilla predeterminada'), { target: { value: 'CERTIFICATE' } });
  fireEvent.click(screen.getByText('Guardar borrador'));
  expect(update).toHaveBeenCalledWith(
    initial,
    'draft',
    expect.objectContaining({ template: 'CERTIFICATE', heading: 'Institución [NOMBRE]', header: null }),
    '',
  );
  await screen.findByDisplayValue('TÍTULO BASE');
});

it('recupera del historial el título, las tres imágenes y los datos del firmante de la versión elegida', () => {
  const image = { src: 'data:image/png;base64,AAAA', width: 90, align: 'center' as const };
  const draft = {
    template: 'OTHER',
    title: 'Versión',
    body: 'Se certifica la participación.',
    detail: '',
    heading: 'Dirección',
    signerName: 'Andrea Gómez',
    signerRole: 'Coordinadora',
    signature: image,
    header: image,
    footer: image,
  };
  const event = { action: 'IN_REVIEW', actor: { name: 'Gestora' }, at: row.created_at, draft };
  const initial: RequestDetail = {
    ...row,
    history: [
      event,
      {
        ...event,
        version: 3,
        inheritedImages: ['header', 'footer', 'signature'],
        draft: {
          ...draft,
          heading: 'Coordinación',
          signature: { ...image, src: '', width: 60 },
          header: { ...image, src: '', width: 40 },
          footer: { ...image, src: '' },
        },
      },
    ],
  };
  const { container } = render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  fireEvent.click(screen.getByText('Historial'));
  expect(screen.getByText(/Versión 3/)).toBeTruthy();
  fireEvent.click(screen.getAllByText('Ver versión')[0]);
  fireEvent.click(screen.getAllByText('Recuperar esta versión')[0]);
  expect(screen.getByDisplayValue('Coordinación')).toBeTruthy();
  expect(screen.getByDisplayValue('Andrea Gómez')).toBeTruthy();
  expect(screen.getByDisplayValue('Coordinadora')).toBeTruthy();
  expect(container.querySelector('.ad-signature img')?.getAttribute('src')).toBe(image.src);
  expect((screen.getByLabelText('Tamaño de firma') as HTMLSelectElement).value).toBe('60');
  expect(container.querySelector('.ad-sheet img')?.getAttribute('src')).toBe(image.src);
  expect(container.querySelector('.ad-print-footer img')?.getAttribute('src')).toBe(image.src);
  expect((screen.getByLabelText('Ancho de encabezado') as HTMLSelectElement).value).toBe('40');
  expect(screen.getByText('538 × 200 px')).toBeTruthy();
  expect(screen.getByText('484 × 220 px')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Ancho de pie de página'), { target: { value: '50' } });
  expect(screen.getByText('269 × 220 px')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Restablecer encabezado'));
  expect(container.querySelector('.ad-sheet img[alt="Encabezado"]')).toBeNull();
  fireEvent.click(screen.getByLabelText('Deshacer'));
  expect(container.querySelector('.ad-sheet img')?.getAttribute('src')).toBe(image.src);
});

it('permite cambiar solo la firma, retirarla, deshacer y aprobar con los datos de esta solicitud', async () => {
  const signature = { src: 'data:image/png;base64,AAAA', width: 100, align: 'center' as const };
  const initial = {
    ...row,
    letterhead: { title: 'ESAP', logo: null, font: 'Arial', signer: 'Firmante laboral', hasSignature: true },
    draft: { ...row.templates[1], detail: 'Participación verificada.', signature },
  };
  const update = vi.spyOn(additionalApi, 'update').mockResolvedValue({ ...initial, status: 'APPROVED' });
  const { container } = render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  expect(screen.queryByText('Firmante laboral')).toBeNull();
  fireEvent.click(screen.getByText('Firma y datos del firmante'));
  fireEvent.change(screen.getByLabelText('Nombre del firmante'), { target: { value: 'Julio Díaz' } });
  expect(screen.getByText('Cambios sin guardar')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Cargo del firmante'), { target: { value: 'Director' } });
  fireEvent.change(screen.getByLabelText('Tamaño de firma'), { target: { value: '80' } });
  fireEvent.click(screen.getByTitle('Firma · Derecha'));
  fireEvent.click(screen.getByTitle('Quitar imagen de firma'));
  expect(container.querySelector('.ad-signature img')).toBeNull();
  expect(container.querySelector('.ad-signature')?.textContent).toContain('Julio Díaz');
  expect(screen.getByText('El PDF se emitirá sin imagen de firma.')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Deshacer'));
  expect(container.querySelector('.ad-signature img')?.getAttribute('src')).toBe(signature.src);
  fireEvent.click(screen.getByText('Aprobar y enviar'));
  const approval = within(screen.getByRole('dialog'));
  fireEvent.click(approval.getByText('Membrete y verificación'));
  expect(approval.getByText('Julio Díaz')).toBeTruthy();
  expect(approval.getByText('Director')).toBeTruthy();
  expect(approval.getByAltText('Firma del certificado')).toBeTruthy();
  fireEvent.click(approval.getByText('Aprobar y enviar', { selector: 'button' }));
  await screen.findByText('Descargar PDF aprobado');
  expect(update).toHaveBeenCalledWith(
    initial,
    'approve',
    expect.objectContaining({
      signerName: 'Julio Díaz',
      signerRole: 'Director',
      signature: { ...signature, align: 'right', width: 80 },
    }),
    '',
  );
});

it('muestra el logo, el texto y la imagen del pie y la ubicación del QR antes de aprobar', () => {
  const initial: RequestDetail = {
    ...row,
    letterhead: { title: 'ESAP', logo: 'logo.png', font: 'Arial' },
    draft: {
      ...row.templates[1],
      detail: 'Información verificada.',
      contact: 'Sede de prueba',
      footer: { src: 'pie.png', align: 'right', width: 80 },
      qr: { page: 0, x: 68.5, y: 92.2, size: 90 },
    },
  };
  render(<AdditionalEditor initial={initial} onBack={vi.fn()} />);
  fireEvent.click(screen.getByText('Aprobar y enviar'));
  const approval = within(screen.getByRole('dialog'));
  fireEvent.click(approval.getByText('Membrete y verificación'));
  expect(approval.getByText('Con QR')).toBeTruthy();
  expect(approval.getByAltText('Encabezado del certificado').getAttribute('src')).toBe('logo.png');
  expect(approval.getByText('Sede de prueba')).toBeTruthy();
  expect(approval.getByText('Imagen al 80% · Derecha')).toBeTruthy();
  expect(approval.getByAltText('Imagen del pie de página').getAttribute('src')).toBe('pie.png');
  expect(approval.getByText('Última página · 90 pt')).toBeTruthy();
  expect(approval.getByText('X 68.5% · Y 92.2%')).toBeTruthy();
});

it('precarga la plantilla del tipo solicitado, guarda el borrador y bloquea la edición después de aprobar', async () => {
  const draft = {
    template: 'OTHER',
    title: 'Respuesta',
    body: 'Su respuesta es [DETALLE]',
    detail: 'Texto verificado.',
  };
  const saved: RequestDetail = { ...row, version: 2, draft, status: 'IN_REVIEW' };
  const update = vi
    .spyOn(additionalApi, 'update')
    .mockResolvedValueOnce(saved)
    .mockResolvedValueOnce({ ...saved, version: 3, status: 'APPROVED', delivery: 'FAILED' });
  render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
  expect(screen.getByDisplayValue('Respuesta')).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Información solicitada/), { target: { value: draft.detail } });
  fireEvent.click(screen.getByText('Guardar borrador'));
  await screen.findByText('En revisión');
  expect(update).toHaveBeenCalledWith(row, 'draft', draft, '');
  fireEvent.click(screen.getByText('Aprobar y enviar'));
  const approval = within(screen.getByRole('dialog', { name: 'Aprobar y enviar' }));
  expect(approval.getByText(row.applicant.email)).toBeTruthy();
  expect(approval.getByText('PDF adjunto')).toBeTruthy();
  expect(approval.getByRole('article').textContent).toContain('Texto verificado.');
  expect(approval.getByText('Membrete y verificación').closest('details')?.open).toBe(false);
  expect(approval.getByText('Sin QR')).toBeTruthy();
  expect(approval.getByText('Datos institucionales')).toBeTruthy();
  expect(approval.queryByRole('img', { hidden: true })).toBeNull();
  fireEvent.click(approval.getByText('Aprobar y enviar', { selector: 'button' }));
  await screen.findByText('Error de envío');
  expect(update).toHaveBeenLastCalledWith(saved, 'approve', draft, '');
  expect(screen.queryByText('Guardar borrador')).toBeNull();
  expect(screen.getByText('Reenviar correo')).toBeTruthy();
  expect(screen.getByText('Descargar PDF aprobado')).toBeTruthy();
  fireEvent.click(screen.getByText('Reenviar correo'));
  const resend = within(screen.getByRole('dialog'));
  expect(resend.getByText('PDF adjunto')).toBeTruthy();
  expect(resend.getByText(/mismo PDF emitido/)).toBeTruthy();
});

it('requiere una explicación para rechazar y no ofrece un PDF en el rechazo', async () => {
  const reason = 'Falta el período solicitado.';
  const update = vi
    .spyOn(additionalApi, 'update')
    .mockResolvedValue({ ...row, version: 2, status: 'REJECTED', delivery: 'SENT', reason });
  render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
  fireEvent.click(screen.getByText('Rechazar'));
  const button = screen.getByText('Rechazar y notificar', { selector: 'button' }) as HTMLButtonElement;
  const rejection = within(screen.getByRole('dialog', { name: 'Rechazar y notificar' }));
  expect(rejection.getByText(row.applicant.email)).toBeTruthy();
  expect(rejection.getByText(/sin archivos adjuntos/)).toBeTruthy();
  expect(rejection.queryByText('PDF adjunto')).toBeNull();
  fireEvent.change(screen.getByLabelText('Motivo del rechazo'), { target: { value: '    Corto    ' } });
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(update).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Motivo del rechazo'), { target: { value: reason } });
  fireEvent.click(button);
  await screen.findByText('Correo enviado');
  expect(update).toHaveBeenCalledWith(row, 'reject', expect.anything(), reason);
  expect(screen.queryByText('Descargar PDF aprobado')).toBeNull();
  fireEvent.click(screen.getByText('Reenviar correo'));
  const resend = within(screen.getByRole('dialog'));
  expect(resend.getByText(reason)).toBeTruthy();
  expect(resend.queryByText('PDF adjunto')).toBeNull();
  expect(resend.queryByRole('textbox')).toBeNull();
});

it.each([
  ['Vista previa del PDF', 'Ubicar QR en el PDF', 'Abriendo PDF…'],
  ['Ubicar QR en el PDF', 'Vista previa del PDF', 'Abriendo QR…'],
])(
  'indica la espera de %s, evita duplicados y permite reintentar tras un error',
  async (name, other, message) => {
    let fail!: (reason: Error) => void;
    const preview = vi
      .spyOn(additionalApi, 'preview')
      .mockImplementationOnce(
        () =>
          new Promise<{ base64: string }>((_, reject) => {
            fail = reject;
          }),
      )
      .mockRejectedValueOnce(new Error('Segundo intento'));
    render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Incluir QR de verificación'));
    const active = screen.getByRole('button', { name }) as HTMLButtonElement;
    const inactive = screen.getByRole('button', { name: other }) as HTMLButtonElement;
    fireEvent.click(active);
    expect(active.disabled).toBe(true);
    expect(inactive.disabled).toBe(true);
    expect(active.getAttribute('aria-busy')).toBe('true');
    expect(inactive.getAttribute('aria-busy')).toBe('false');
    expect(within(active).getByRole('status').textContent).toBe(message);
    expect(within(inactive).queryByRole('status')).toBeNull();
    fireEvent.click(active);
    fireEvent.click(inactive);
    expect(preview).toHaveBeenCalledTimes(1);
    fail(new Error('Sin conexión'));
    await screen.findByText('Sin conexión');
    expect(screen.queryByText(message)).toBeNull();
    expect(active.disabled).toBe(false);
    expect(inactive.disabled).toBe(false);
    fireEvent.click(active);
    await screen.findByText('Segundo intento');
    expect(preview).toHaveBeenCalledTimes(2);
  },
);

it('retira la espera si el visor no responde y acepta una carga tardía', () => {
  vi.useFakeTimers();
  try {
    render(<PdfFrame url="blob:prueba" />);
    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(screen.queryByText('Cargando vista previa…')).toBeNull();
    expect(screen.getByText(/Si el PDF no se ve/)).toBeTruthy();
    fireEvent.load(screen.getByTitle('Vista previa del certificado'));
    expect(screen.queryByRole('status')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('abre el PDF sin editar y permite ubicar el QR como único cambio con el detalle pendiente', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:prueba';
      static revokeObjectURL = vi.fn();
    },
  );
  const preview = vi.spyOn(additionalApi, 'preview').mockResolvedValue({ base64: 'JVBERg==' });
  const update = vi.spyOn(additionalApi, 'update');
  render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
  const open = screen.getByRole('button', { name: 'Vista previa del PDF' });
  fireEvent.click(open);
  const frame = await screen.findByTitle('Vista previa del certificado');
  expect(screen.queryByText('Abriendo PDF…')).toBeNull();
  expect(screen.getByText('Cargando vista previa…')).toBeTruthy();
  fireEvent.load(frame);
  expect(screen.queryByText('Cargando vista previa…')).toBeNull();
  expect(preview).toHaveBeenCalledWith(
    row,
    expect.objectContaining({ detail: '', body: row.templates[1].body }),
  );
  fireEvent.click(screen.getByText('Cerrar'));
  expect(screen.getByText('Plantilla original')).toBeTruthy();

  fireEvent.click(screen.getByLabelText('Incluir QR de verificación'));
  expect(screen.getByText('Cambios sin guardar')).toBeTruthy();
  fireEvent.click(open);
  await screen.findByText('QR de muestra sin validez');
  fireEvent.error(screen.getByTitle('Vista previa del certificado'));
  expect(screen.queryByText('Cargando vista previa…')).toBeNull();
  expect(screen.getByText(/Si el PDF no se ve/)).toBeTruthy();
  expect(preview.mock.calls[1][1].qr).toBeDefined();
  fireEvent.click(screen.getByText('Cerrar'));
  fireEvent.click(screen.getByText('Ubicar QR en el PDF'));
  await screen.findByText('Ubicar código QR');
  expect(preview.mock.calls[2][1].qr).toBeUndefined();
  expect((screen.getByText('Aprobar y enviar') as HTMLButtonElement).disabled).toBe(true);
  expect(update).not.toHaveBeenCalled();
});

it('permite revisar el borrador guardado y exige datos completos para el envío', () => {
  const saved = { ...row, status: 'IN_REVIEW' as const, draft: { ...row.templates[1], detail: '' } };
  render(<AdditionalEditor initial={saved} onBack={vi.fn()} />);
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  expect(button('Vista previa del PDF').disabled).toBe(false);
  expect(button('Aprobar y enviar').disabled).toBe(true);
  expect(button('Guardar borrador').disabled).toBe(false);
  fireEvent.change(screen.getByLabelText(/Información solicitada/), {
    target: { value: 'Participó en el proyecto.' },
  });
  expect(button('Vista previa del PDF').disabled).toBe(false);
  const title = screen.getByLabelText('Título del certificado');
  fireEvent.change(title, { target: { value: '[INCORRECTA]' } });
  expect(screen.getByText(/Variable desconocida/)).toBeTruthy();
  expect(button('Vista previa del PDF').disabled).toBe(false);
  expect(button('Aprobar y enviar').disabled).toBe(true);
  fireEvent.change(title, { target: { value: '[NOMBRE]' } });
  expect(button('Aprobar y enviar').disabled).toBe(false);
});

it('protege las modificaciones al cambiar de plantilla y permite deshacer y rehacer', () => {
  render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
  const title = screen.getByLabelText('Título del certificado') as HTMLInputElement;
  fireEvent.change(title, { target: { value: 'Mi versión' } });
  fireEvent.change(screen.getByLabelText(/Información solicitada/), {
    target: { value: 'Información verificada' },
  });
  const choose = () =>
    fireEvent.change(screen.getByLabelText('Plantilla predeterminada'), { target: { value: 'CERTIFICATE' } });
  choose();
  fireEvent.click(screen.getByText('Cancelar'));
  expect(title.value).toBe('Mi versión');
  choose();
  fireEvent.click(screen.getByText('Aplicar plantilla'));
  expect(title.value).toBe('Certificado');
  fireEvent.click(screen.getByLabelText('Deshacer'));
  expect(title.value).toBe('Mi versión');
  fireEvent.click(screen.getByLabelText('Rehacer'));
  expect(title.value).toBe('Certificado');
  expect(screen.getByDisplayValue('Información verificada')).toBeTruthy();
});

it('avisa si falla el correo de revisión y conserva el resultado en el historial del borrador', async () => {
  const draft = { ...row.templates[1], detail: 'Información de prueba' };
  vi.spyOn(additionalApi, 'update').mockResolvedValue({
    ...row,
    draft,
    status: 'IN_REVIEW',
    version: 2,
    history: [{ at: row.updated_at, action: 'REVIEW_NOTICE', actor: { name: 'Sistema' }, receipt: 'FAILED' }],
  });
  render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Título del certificado'), { target: { value: 'Nuevo título' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  await screen.findByText('En revisión');
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Error de envío'));
  fireEvent.click(screen.getByText('Historial'));
  expect(screen.getByText('Aviso de inicio de revisión')).toBeTruthy();
  expect(screen.getByText('Error de envío al solicitante.')).toBeTruthy();
  expect(screen.queryByText(/Gestores notificados/)).toBeNull();
});

it('recupera una versión con formato sin sobrescribir la solicitud hasta guardar', async () => {
  const draft = {
    template: 'CERTIFICATE',
    title: 'Versión anterior',
    body: '[NOMBRE] participó en el proyecto',
    detail: '',
    format: { size: 13, align: 'center' as const, leading: 1.75, marks: [{ start: 0, end: 8, bold: true }] },
  };
  const withHistory: RequestDetail = {
    ...row,
    history: [{ at: row.created_at, action: 'IN_REVIEW', actor: { name: 'Gestora' }, draft }],
  };
  const update = vi
    .spyOn(additionalApi, 'update')
    .mockResolvedValue({ ...withHistory, draft, status: 'IN_REVIEW', version: 2 });
  render(<AdditionalEditor initial={withHistory} onBack={vi.fn()} />);
  fireEvent.click(screen.getByText('Historial'));
  fireEvent.click(screen.getByText('Ver versión'));
  fireEvent.click(screen.getByText('Recuperar esta versión'));
  expect(update).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('Versión anterior')).toBeTruthy();
  expect(screen.getByText('Cambios sin guardar')).toBeTruthy();
  expect(screen.getByLabelText('Centrar').getAttribute('aria-pressed')).toBe('true');
  expect(
    screen.getByRole('textbox', { name: 'Texto del certificado' }).querySelector('strong')?.textContent,
  ).toBe('[NOMBRE]');
  fireEvent.keyDown(screen.getByLabelText('Título del certificado'), { key: 's', ctrlKey: true });
  await screen.findByText('En revisión');
  expect(update).toHaveBeenCalledWith(withHistory, 'draft', draft, '');
});

it('conserva lo escrito cuando otro gestor guarda primero y bloquea las decisiones obsoletas', async () => {
  vi.spyOn(additionalApi, 'update').mockRejectedValue(
    Object.assign(new Error('Versión anterior.'), { status: 409 }),
  );
  render(<AdditionalEditor initial={row} onBack={vi.fn()} />);
  fireEvent.change(screen.getByLabelText(/Información solicitada/), {
    target: { value: 'Datos pendientes de revisión' },
  });
  fireEvent.click(screen.getByText('Guardar borrador'));
  await screen.findByText('Cargar última versión');
  expect(screen.getByDisplayValue('Datos pendientes de revisión')).toBeTruthy();
  expect((screen.getByText('Aprobar y enviar') as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByText('Rechazar') as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Vista previa del PDF' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
});
