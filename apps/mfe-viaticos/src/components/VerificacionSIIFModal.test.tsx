import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import VerificacionSIIFModal from './VerificacionSIIFModal';

vi.mock('../services/api/viaticosService', () => ({
  default: {
    verificarAuditoria: vi.fn(),
    exportarSIIF: vi.fn(),
    devolverAnalista: vi.fn(),
    subirDocumento: vi.fn(),
    obtenerUrlArchivo: vi.fn((url: string) => url),
    solicitarOtpFirma: vi.fn().mockResolvedValue({
      verificationId: 'v-123',
      devCode: '123456',
      emailEnviadoA: 'analista@esap.edu.co',
    }),
    verificarOtpFirma: vi.fn().mockResolvedValue({ success: true, verified: true }),
  },
}));

import viaticosService from '../services/api/viaticosService';

const solicitudMock = (overrides: any = {}) => ({
  id: 'sol-001',
  consecutivoUnico: 'COM-2026-0001',
  comisionado: {
    id: 'comp-1',
    numeroDocumento: '123456789',
    primerNombre: 'Juan',
    primerApellido: 'Pérez',
  },
  destinoCiudad: 'Bogotá',
  destinoDepartamento: 'Cundinamarca',
  fechaInicio: '2026-09-10',
  fechaFin: '2026-09-15',
  diasComision: 5,
  objetoComision: 'Reunión técnica',
  prioridad: 'ALTA',
  rubroPresupuestal: 'RUBRO-001',
  montoViaticos: 1000000,
  montoGastosViaje: 500000,
  estadoSolicitud: 'SOLICITADO',
  ...overrides,
});

const renderModal = (props: any = {}) =>
    render(
      <VerificacionSIIFModal
        abierta={false}
        solicitud={null}
        cargando={false}
        onClosing={() => {}}
        onRefrescar={() => {}}
        {...props}
      />,
    );

describe('VerificacionSIIFModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('no renderiza nada cuando abierta=false', () => {
    const { container } = renderModal({ abierta: false });
    expect(container.firstChild).toBeNull();
  });

  it('muestra los detalles del expediente', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
    });

    expect(screen.getAllByText('COM-2026-0001').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Juan Pérez').length).toBeGreaterThan(0);
    expect(screen.getAllByText('123456789').length).toBeGreaterThan(0);
    expect(screen.getByText('Bogotá, Cundinamarca')).toBeDefined();
    expect(screen.getByText(/Datos limpios y homologados para SIIF Nación/i)).toBeDefined();
  });

  it('los checkboxes controlan el estado del botón Enviar a Firma OTP', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
    });

    const registrarBtn = screen.getByText('Enviar a Firma OTP');
    expect(registrarBtn).toBeDisabled();

    const checkboxes = screen.getAllByRole('checkbox');
    for (const cb of checkboxes.slice(0, 3)) {
      fireEvent.click(cb);
    }
    await waitFor(() => expect(registrarBtn).toBeEnabled());
  });

  it('llama a solicitarOtpFirma al enviar a firma OTP y abre el modal', async () => {
    const onRefrescar = vi.fn();
    const onClosing = vi.fn();
    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
      onRefrescar,
      onClosing,
    });

    const checkboxes = screen.getAllByRole('checkbox');
    for (const cb of checkboxes.slice(0, 3)) {
      fireEvent.click(cb);
    }

    fireEvent.click(screen.getByText('Enviar a Firma OTP'));

    await waitFor(() => {
      expect(viaticosService.solicitarOtpFirma).toHaveBeenCalledWith(
        'sol-001',
        expect.objectContaining({ tipoFirma: 'ANALISTA' }),
      );
    });
  });

  it('el botón copiar llama a navigator.clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
    });

    const copyButtons = screen.getAllByTitle('Copiar al portapapeles');
    fireEvent.click(copyButtons[0]);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('123456789');
    });
  });

  it('el botón descargar llama a exportarSIIF', async () => {
    const blob = new Blob(['csv'], { type: 'text/csv' });
    (viaticosService.exportarSIIF as any).mockResolvedValue(blob);

    const onClosing = vi.fn();
    const onRefrescar = vi.fn();
    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
      onClosing,
      onRefrescar,
    });

    fireEvent.click(screen.getByText('Descargar Archivo Plano CSV para SIIF'));

    await waitFor(() => {
      expect(viaticosService.exportarSIIF).toHaveBeenCalledWith('sol-001');
    });
  });

  it('el textarea de devolución es obligatorio', async () => {
    const onRefrescar = vi.fn();
    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
      onRefrescar,
    });

    const buttons = screen.getAllByText('Devolver a Enlace');
    const btn = buttons.find((el) => el.tagName === 'BUTTON') as HTMLButtonElement;
    fireEvent.click(btn);

    const textarea = screen.getByPlaceholderText('Describa el motivo de la devolución...');

    const confirmBtn = screen.getByText('Confirmar Devolución') as HTMLButtonElement;
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(textarea, { target: { value: 'Algun motivo' } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.change(textarea, { target: { value: '   ' } });
    expect(confirmBtn).toBeDisabled();

    expect(viaticosService.devolverAnalista).not.toHaveBeenCalled();
  });

  it('llama a devolverAnalista al confirmar devolución', async () => {
    (viaticosService.devolverAnalista as any).mockResolvedValue({
      success: true,
      data: { id: 'sol-001', estadoSolicitud: 'DEVUELTA', motivoDevolucion: 'Falta documento' },
    });

    const onClosing = vi.fn();
    const onRefrescar = vi.fn();
    renderModal({
      abierta: true,
      solicitud: solicitudMock(),
      onClosing,
      onRefrescar,
    });

    const buttons = screen.getAllByText('Devolver a Enlace');
    const btn = buttons.find((el) => el.tagName === 'BUTTON') as HTMLButtonElement;
    fireEvent.click(btn);

    const textarea = screen.getByPlaceholderText('Describa el motivo de la devolución...');
    fireEvent.change(textarea, { target: { value: 'Falta documento' } });

    fireEvent.click(screen.getByText('Confirmar Devolución'));

    await waitFor(() => {
      expect(viaticosService.devolverAnalista).toHaveBeenCalledWith('sol-001', 'Falta documento');
    });
  });

  it('bloquea el registro de verificación y devolución cuando está en SOLICITADA_SIIF', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({ estadoSolicitud: 'SOLICITADA_SIIF' }),
    });

    // Título en modo consulta
    expect(screen.getByText('Expediente y Consulta SIIF')).toBeDefined();

    // Banner de advertencia informativo
    expect(screen.getByText(/En Segunda Revisión · Control Viáticos/i)).toBeDefined();

    // El botón 'Enviar a Firma OTP' NO debe existir
    expect(screen.queryByText('Enviar a Firma OTP')).toBeNull();

    // Mensaje de verificación completada
    expect(screen.getByText(/Verificación de analista completada/i)).toBeDefined();

    // El botón 'Devolver a Enlace' NO debe existir
    expect(screen.queryByText('Devolver a Enlace')).toBeNull();

    // Los checkboxes están deshabilitados
    const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    checkboxes.forEach((cb) => {
      expect(cb.disabled).toBe(true);
    });
  });

  it('muestra badge de contratista facturador electrónico en el encabezado del comisionado', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        comisionado: {
          primerNombre: 'Laura',
          primerApellido: 'García',
          numeroDocumento: '987654321',
          tipoComisionado: 'CONTRATISTA',
          esFacturadorElectronico: true,
        },
      }),
    });

    expect(screen.getByText('Contratista')).toBeDefined();
    expect(screen.getByText('Facturador Electrónico')).toBeDefined();
  });

  it('bloquea la descarga de CSV SIIF cuando contratista es facturador electrónico sin factura adjunta', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        comisionado: {
          primerNombre: 'Laura',
          primerApellido: 'García',
          numeroDocumento: '987654321',
          tipoComisionado: 'CONTRATISTA',
          esFacturadorElectronico: true,
        },
        documentosSoporte: [],
      }),
    });

    // Banner de bloqueo visible
    expect(screen.getByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeDefined();
    expect(screen.getByText(/Cargar Factura Electrónica/i)).toBeDefined();
    expect(screen.getByText(/Devolver a Enlace para solicitar factura/i)).toBeDefined();

    // Botón CSV deshabilitado
    const downloadBtn = screen.getByText('Descargar Archivo Plano CSV para SIIF').closest('button');
    expect(downloadBtn).toBeDisabled();

    // Botón Enviar a Firma OTP también bloqueado
    const firmaBtn = screen.getByText('Enviar a Firma OTP').closest('button');
    expect(firmaBtn).toBeDisabled();
  });

  it('NO bloquea ni muestra alerta de factura cuando el contratista no es facturador electronico incluso en SOLICITADA_SIIF', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        estadoSolicitud: 'SOLICITADA_SIIF',
        consultaRutFacturador: false,
        comisionado: {
          primerNombre: 'Carlos',
          primerApellido: 'Pérez',
          numeroDocumento: '12345678',
          tipoComisionado: 'CONTRATISTA',
          esFacturadorElectronico: false,
        },
        documentosSoporte: [],
      }),
    });

    // NO debe mostrar bloqueo de factura electrónica
    expect(screen.queryByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeNull();
    expect(screen.queryByText(/Firma Bloqueada: Falta Factura Electrónica/i)).toBeNull();
  });

  it('permite la descarga de CSV SIIF cuando contratista facturador ya tiene factura cargada', async () => {
    const blob = new Blob(['csv'], { type: 'text/csv' });
    (viaticosService.exportarSIIF as any).mockResolvedValue(blob);

    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        comisionado: {
          primerNombre: 'Laura',
          primerApellido: 'García',
          numeroDocumento: '987654321',
          tipoComisionado: 'CONTRATISTA',
          esFacturadorElectronico: true,
        },
        documentosSoporte: [
          {
            id: 'doc-fac-1',
            tipoDocumento: 'FACTURA',
            nombreArchivoOriginal: 'factura_electronica_fe01.pdf',
            urlRepositorio: 'https://storage/factura.pdf',
          },
        ],
      }),
    });

    // No debe mostrar banner de bloqueo
    expect(screen.queryByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeNull();

    const downloadBtn = screen.getByText('Descargar Archivo Plano CSV para SIIF').closest('button');
    expect(downloadBtn).toBeEnabled();

    fireEvent.click(downloadBtn!);
    await waitFor(() => {
      expect(viaticosService.exportarSIIF).toHaveBeenCalledWith('sol-001');
    });
  });

  it('muestra banner de devolución con trazabilidad del responsable', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        estadoSolicitud: 'EN_VERIFICACION',
        revisorControlNombre: 'Andrés López',
        observacionesSegundaRevision: 'Inconsistencia en días de pernoctación.',
      }),
    });

    expect(screen.getByText(/Devuelta por Control Viáticos/i)).toBeDefined();
    expect(screen.getByText(/Responsable: Andrés López/i)).toBeDefined();
    expect(screen.getByText(/Inconsistencia en días de pernoctación/i)).toBeDefined();
  });

  it('muestra los documentos soportes del expediente y abre el visor al pulsar Ver Soporte', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        documentosSoporte: [
          {
            id: 'doc-ss-1',
            tipoDocumento: 'SEGURIDAD_SOCIAL',
            nombreArchivoOriginal: 'planilla_seguridad_social_abril.pdf',
            urlRepositorio: '/uploads/sol-001/planilla.pdf',
            tipoMime: 'application/pdf',
          },
          {
            id: 'doc-rut-1',
            tipoDocumento: 'RUT',
            nombreArchivoOriginal: 'rut_actualizado_2026.pdf',
            urlRepositorio: '/uploads/sol-001/rut.pdf',
            tipoMime: 'application/pdf',
          },
        ],
      }),
    });

    // Encabezado de la sección de soportes
    expect(screen.getByText(/Documentos de Soporte del Expediente/i)).toBeDefined();
    expect(screen.getByText('planilla_seguridad_social_abril.pdf')).toBeDefined();
    expect(screen.getByText('rut_actualizado_2026.pdf')).toBeDefined();

    // Botones de previsualización
    const verBtns = screen.getAllByText('Ver Soporte');
    expect(verBtns.length).toBe(2);

    // Al hacer clic en Ver Soporte se abre el visor integrado
    fireEvent.click(verBtns[0]);

    expect(screen.getByTitle('Cerrar visor')).toBeDefined();
    expect(screen.getByText('Abrir en pestaña nueva')).toBeDefined();

    // Al cerrar el visor
    fireEvent.click(screen.getByTitle('Cerrar visor'));
    expect(screen.queryByTitle('Cerrar visor')).toBeNull();
  });

  it('no muestra el botón de descarga del itinerario para el rol analista', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        requiereTiquetes: true,
      }),
    });

    // Formato 023 debe estar disponible
    expect(screen.getByText('Formato 023 (PDF)')).toBeDefined();
    // La descarga de itinerario no debe estar a la vista del rol analista
    expect(screen.queryByText('Itinerario (PDF)')).toBeNull();
    expect(screen.queryByTitle(/Descargar detalle del itinerario/i)).toBeNull();
  });

  it('bloquea opciones de validación y devolución si la comisión está AUTORIZADA', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        estadoSolicitud: 'AUTORIZADA',
      }),
    });

    // Banner de Comisión Autorizada
    expect(screen.getByText('Comisión Autorizada')).toBeDefined();
    expect(screen.getByText(/Aprobación Corporativa Culminada/i)).toBeDefined();

    // Mensaje de solo lectura en el checklist
    expect(screen.getByText(/Comisión AUTORIZADA — Ha superado todas las etapas de verificación/i)).toBeDefined();

    // No debe dar la opción de enviar a firma OTP
    expect(screen.queryByText('Enviar a Firma OTP')).toBeNull();

    // No debe dar la opción de devolver a enlace
    expect(screen.queryByText('Devolver a Enlace')).toBeNull();
  });

  it('muestra la sección de "Campos a validar según el documento" con los datos a contrastar en los soportes presentados', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        camposAdicionales: {
          entidad_bancaria: 'BANCOLOMBIA',
          num_cuenta: '9876543210',
          tipo_cuenta: 'AHORROS',
        },
        documentosSoporte: [
          {
            id: 'doc-cert',
            tipoDocumento: 'CERT_BANCARIA',
            nombreArchivoOriginal: 'certificacion_bancaria.pdf',
            nombreArchivoSeguro: 'cert_123.pdf',
            urlRepositorio: '/files/cert.pdf',
            tipoMime: 'application/pdf',
          },
        ],
      }),
    });

    expect(screen.getByText(/Campos a validar según el documento:/i)).toBeDefined();
    expect(screen.getByText('BANCOLOMBIA')).toBeDefined();
    expect(screen.getByText('9876543210')).toBeDefined();
    expect(screen.getByText('Cuenta de Ahorros')).toBeDefined();
  });

  it('muestra error visible cuando falla la carga de Factura Electrónica y desbloquea SIIF cuando tiene éxito', async () => {
    const onRefrescar = vi.fn();
    (viaticosService.subirDocumento as any)
      .mockRejectedValueOnce(new Error('No tiene permisos para acceder a este recurso.'))
      .mockResolvedValueOnce({
        id: 'doc-fac-1',
        tipoDocumento: 'FACTURA',
        nombreArchivoOriginal: 'factura_electronica_prueba.pdf',
        urlRepositorio: '/uploads/sol-001/factura.pdf',
        tipoMime: 'application/pdf',
      });

    renderModal({
      abierta: true,
      onRefrescar,
      solicitud: solicitudMock({
        comisionado: {
          id: 'com-001',
          numeroDocumento: '1004734004',
          primerNombre: 'Juan',
          primerApellido: 'Suárez',
          tipoComisionado: 'CONTRATISTA',
          esFacturadorElectronico: true,
        },
        documentosSoporte: [],
      }),
    });

    // El botón de devolver para solicitar factura debe tener clase visible bg-amber-600
    const btnDevolverFactura = screen.getByRole('button', {
      name: /Devolver a Enlace para solicitar factura/i,
    });
    expect(btnDevolverFactura.className).toContain('bg-amber-600');

    const fileInput = document.querySelector('input[type="file"][accept=".pdf"]') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4'], 'factura_electronica_prueba.pdf', { type: 'application/pdf' });

    // 1. Intento fallido -> muestra error en role="alert"
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'No tiene permisos para acceder a este recurso.',
      );
    });

    // 2. Intento exitoso -> agrega el documento y desbloquea Exportación SIIF
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    await waitFor(() => {
      expect(screen.queryByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeNull();
      expect(screen.getByText('factura_electronica_prueba.pdf')).toBeDefined();
      expect(onRefrescar).toHaveBeenCalled();
    });
  });

  it('muestra tipo y responsable de Subdirección en el banner de devolución', async () => {
    renderModal({
      abierta: true,
      solicitud: solicitudMock({
        estadoSolicitud: 'EN_VERIFICACION',
        revisorControlNombre: 'control.qa.viaticos@esap.edu.co',
        observacionesSegundaRevision: 'Observación previa de control',
        motivoDevolucion: 'Prueba QA Subdirección: corregir soporte.',
        origenDevolucion: 'SUBDIRECCION',
        tipoDevolucion: 'Devuelta por Subdirección de Gestión Corporativa',
        responsableDevolucionNombre: 'subdireccion.qa@esap.edu.co',
      }),
    });

    expect(screen.getByText(/Devuelta por Subdirección de Gestión Corporativa/i)).toBeDefined();
    expect(screen.getByText(/Responsable: subdireccion\.qa@esap\.edu\.co/i)).toBeDefined();
    expect(screen.getByText(/Prueba QA Subdirección: corregir soporte\./i)).toBeDefined();
  });

  it('permite al analista marcar Facturador Electrónico tras revisar RUT, ver bloqueo y cargar Factura Electrónica en comisión radicada con obligacion_tributaria=false (EFDS-1298 CP-01)', async () => {
    const onRefrescar = vi.fn();
    (viaticosService.subirDocumento as any).mockResolvedValueOnce({
      id: 'doc-fac-analista',
      tipoDocumento: 'FACTURA',
      nombreArchivoOriginal: 'factura_cargada_analista.pdf',
      urlRepositorio: '/uploads/sol-001/factura_cargada_analista.pdf',
      tipoMime: 'application/pdf',
    });

    renderModal({
      abierta: true,
      onRefrescar,
      solicitud: solicitudMock({
        estadoSolicitud: 'EN_VERIFICACION',
        consultaRutFacturador: false,
        camposAdicionales: { obligacion_tributaria: false },
        comisionado: {
          id: 'com-001',
          numeroDocumento: '1004734004',
          primerNombre: 'Juan',
          primerApellido: 'Suárez',
          tipoComisionado: 'CONTRATISTA',
          esFacturadorElectronico: true,
        },
        documentosSoporte: [],
      }),
    });

    // Inicialmente respeta obligacion_tributaria=false: NO bloquea SIIF, pero ofrece botón para cargar factura
    expect(screen.queryByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeNull();
    expect(screen.getByText(/Cargar Factura Electrónica \(PDF\)/i)).toBeDefined();

    // El analista revisa el RUT y marca "Comisionado es Facturador Electrónico"
    const rutCheckbox = screen.getByLabelText(/Comisionado es Facturador Electrónico/i) as HTMLInputElement;
    expect(rutCheckbox.checked).toBe(false);
    fireEvent.click(rutCheckbox);
    expect(rutCheckbox.checked).toBe(true);

    // Se activa inmediatamente el bloqueo SIIF y Firma hasta que se cargue la factura
    expect(screen.getByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeDefined();
    expect(screen.getByText('Descargar Archivo Plano CSV para SIIF').closest('button')).toBeDisabled();

    // El analista sube la Factura Electrónica
    const fileInput = document.querySelector('input[type="file"][accept=".pdf"]') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4'], 'factura_cargada_analista.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(viaticosService.subirDocumento).toHaveBeenCalledWith('sol-001', 'FACTURA', pdfFile);
      expect(screen.queryByText(/Exportación SIIF Bloqueada: Falta Factura Electrónica/i)).toBeNull();
      expect(screen.getByText('factura_cargada_analista.pdf')).toBeDefined();
      expect(screen.getByText('Descargar Archivo Plano CSV para SIIF').closest('button')).toBeEnabled();
      expect(onRefrescar).toHaveBeenCalled();
    });
  });
});