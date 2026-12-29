import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import NuevaSolicitudModal from './NuevaSolicitudModal';
import viaticosService from '../services/api/viaticosService';
import { authService } from '../services/api/authService';
import { Dependencia, Comisionado, SolicitudComisionResponse } from '../types/viaticos';

vi.mock('../services/api/viaticosService', () => ({
  __esModule: true,
  default: {
    obtenerDepartamentos: vi.fn().mockResolvedValue([]),
    obtenerCiudadesPorDepartamento: vi.fn().mockResolvedValue([]),
    obtenerTodasCiudades: vi.fn().mockResolvedValue([]),
    obtenerDependencias: vi.fn(),
    obtenerCargosPorDependencia: vi.fn().mockResolvedValue([]),
    listarCargos: vi.fn().mockResolvedValue([]),
    obtenerUsuarioActual: vi.fn(),
    obtenerParametrizacionFormulario: vi.fn().mockResolvedValue({ campos: [], configuraciones: {} }),
    consultarComisionado: vi.fn(),
    listarComisionados: vi.fn().mockResolvedValue([]),
    obtenerChecklistDocumentos: vi.fn().mockResolvedValue({ obligatorios: [], opcionales: [] }),
    validarTiquete: vi.fn(),
    registrarExcepcionTiquete: vi.fn(),
    obtenerExcepcionesTiquete: vi.fn().mockResolvedValue([]),
    subirDocumento: vi.fn(),
    verificarSolapamiento: vi.fn().mockResolvedValue({ haySolapamiento: false }),
    crearSolicitudComision: vi.fn(),
    actualizarSolicitud: vi.fn(),
    finalizarSolicitud: vi.fn(),
    obtenerSaldosTiquetes: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/api/authService', () => ({
  authService: {
    hasPermission: vi.fn(),
    getCurrentUser: vi.fn(),
    getCurrentUserSync: vi.fn(),
  },
}));

const mockDependencias: Dependencia[] = [
  {
    idDependencia: 1,
    idEmpresa: 1,
    codDependencia: 'DEP-001',
    nomDependencia: 'Subdirección Administrativa y Financiera',
    dirDependencia: null,
    dirEmail: null,
    urlDependencia: null,
    idGeopolitica: null,
    idSede: null,
    idCargo: null,
    idTercero: null,
    tipUnidad: null,
    genTipUnidad: null,
    descripcion: 'SAF',
    activo: true,
    creadoEn: '2026-01-01',
    actualizadoEn: '2026-01-01',
  },
];

const mockComisionado: Comisionado = {
  id: 'com-001',
  numeroDocumento: '101010',
  primerNombre: 'Carlos',
  primerApellido: 'Ramírez',
  email: 'carlos.ramirez@esap.edu.co',
  telefonoContacto: '3001112233',
  tipoComisionado: 'FUNCIONARIO',
  origenDatos: 'ESAP',
  idDependencia: 1,
  cargo: 'PROFESIONAL ESPECIALIZADO',
  salarioBasico: 4500000,
  cargos: [{ id: 'c1', cargo: 'PROFESIONAL ESPECIALIZADO', salario: 4500000, esPrincipal: true }],
  autorizacionHabeasData: true,
};

describe('NuevaSolicitudModal — Validación visual de ruta corta restringida (EFDS-1289)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(viaticosService.obtenerDependencias).mockResolvedValue(mockDependencias);
    vi.mocked(authService.hasPermission).mockReturnValue(false);
    vi.mocked(authService.getCurrentUserSync).mockReturnValue({
      userId: 'enlace-1',
      username: 'enlace.saf',
      esAdmin: false,
      roles: ['ENLACE_DEPENDENCIA'],
    } as any);
    vi.mocked(authService.getCurrentUser).mockResolvedValue({
      userId: 'enlace-1',
      username: 'enlace.saf',
      roles: ['ENLACE_DEPENDENCIA'],
      person: {
        dependencia: {
          idDependencia: 1,
          codDependencia: 'DEP-001',
          nomDependencia: 'Subdirección Administrativa y Financiera',
        },
      },
    } as any);
    vi.mocked(viaticosService.consultarComisionado).mockResolvedValue(mockComisionado);
  });

  it('muestra la alerta de ruta corta restringida y solicita soporte de excepción para tramo aéreo Ibagué → Bogotá D.C.', async () => {
    vi.mocked(viaticosService.validarTiquete).mockResolvedValue({
      is_valid: false,
      requires_route_exception: true,
      requires_budget_exception: false,
      force_land_transport: false,
      saldo_actual_dependencia: 2_000_000,
      holgura_aplicada_porcentaje: 15,
      monto_reserva_con_holgura: 0,
      ruta_restringida_encontrada: {
        origen: 'IBAGUE',
        destino: 'BOGOTA',
        descripcion: 'Ruta corta restringida. Requiere autorización del Director Nacional o Sindicato.',
      },
      message:
        'La ruta seleccionada (Ibagué - Bogotá D.C.) es corta y aérea restringida. Debe aportar soporte de excepción autorizado por Dirección Nacional o Sindicato.',
      nivel_alerta: 'VERDE',
      mensaje_alerta: 'Saldo suficiente para el tiquete estimado.',
    });

    const borradorConTramoAereo: SolicitudComisionResponse = {
      id: 'sol-efds-1289',
      comisionadoId: 'com-001',
      comisionado: mockComisionado,
      idDependencia: 1,
      estadoSolicitud: 'DEVUELTA' as any,
      objetoComision: 'Reunión institucional de seguimiento en sede nacional ESAP',
      destinoCiudad: 'Bogotá D.C.',
      destinoDepartamento: 'Bogotá D.C.',
      fechaInicio: '2027-01-18',
      fechaFin: '2027-01-19',
      diasComision: 1.5,
      requiereTiquetes: true,
      montoViaticos: 503280,
      montoGastosViaje: 50689,
      salarioBasico: 4500000,
      itinerario: [
        {
          id: 'tramo-1',
          orden: 1,
          origenDepartamento: 'Tolima',
          origenCiudad: 'Ibagué',
          destinoDepartamento: 'Bogotá D.C.',
          destinoCiudad: 'Bogotá D.C.',
          fechaSalida: '2027-01-18',
          fechaLlegada: '2027-01-19',
          horaEstimadaSalida: '08:00',
          tipoTransporte: 'AEREO',
          requiereTiquete: true,
          guardada: true,
        },
      ],
    } as any;

    render(
      <NuevaSolicitudModal
        abierta={true}
        onCerrar={vi.fn()}
        onSolicitudCreada={vi.fn()}
        solicitudAResumir={borradorConTramoAereo}
      />,
    );

    // Esperar a que se ejecute la validación reactiva con Ibagué -> Bogotá D.C.
    await waitFor(() => {
      expect(viaticosService.validarTiquete).toHaveBeenCalledWith(
        expect.objectContaining({
          origenCiudad: 'Ibagué',
          destinoCiudad: 'Bogotá D.C.',
          tipoTransporte: 'AEREO',
        }),
      );
    });

    // Si arrancó en Paso 1 o Paso 3, ubicarse en Paso 2 (Objeto y Destino / Itinerario)
    if (screen.queryByText(/3\. Documentos de la Comisión/i)) {
      fireEvent.click(screen.getByRole('button', { name: /Atrás/i }));
    } else if (screen.queryByText(/1\. Datos del Funcionario Comisionado/i)) {
      fireEvent.click(screen.getByRole('button', { name: /Guardar y Continuar/i }));
    }

    // Debe renderizarse el widget de validación y la solicitud obligatoria de soporte de excepción
    await waitFor(() => {
      expect(screen.getByText(/Requiere excepción de ruta/i)).toBeDefined();
      expect(screen.getByText(/Soporte de excepción requerido/i)).toBeDefined();
      expect(screen.getByLabelText(/Número de acto \/ resolución de excepción/i)).toBeDefined();
    });

    // Al intentar avanzar al Paso 3 sin adjuntar soporte de excepción, debe bloquear y alertar
    const btnContinuarPaso2 = screen.getByRole('button', { name: /Guardar y Continuar/i });
    fireEvent.click(btnContinuarPaso2);

    await waitFor(() => {
      expect(
        screen.getByText(/La ruta aérea seleccionada es corta y restringida\. Debe registrar el número de acto de excepción/i),
      ).toBeDefined();
    });
    expect(viaticosService.actualizarSolicitud).not.toHaveBeenCalled();
  });

  it('en el Paso 3 exige Factura Electrónica (FACTURA) cuando el comisionado es CONTRATISTA facturador electrónico', async () => {
    const contratistaFacturador: Comisionado = {
      ...mockComisionado,
      id: 'com-contratista-fe',
      tipoComisionado: 'CONTRATISTA',
      esFacturadorElectronico: true,
    };
    vi.mocked(viaticosService.consultarComisionado).mockResolvedValue(contratistaFacturador);
    vi.mocked(viaticosService.obtenerChecklistDocumentos).mockResolvedValue({
      obligatorios: [
        { codigo: 'RUT', nombre: 'RUT', descripcion: 'Registro Único Tributario' },
      ],
      opcionales: [],
    });

    const borradorContratista: SolicitudComisionResponse = {
      id: 'sol-contratista-fe',
      comisionadoId: 'com-contratista-fe',
      comisionado: contratistaFacturador,
      idDependencia: 1,
      estadoSolicitud: 'BORRADOR' as any,
      objetoComision: 'Mesa técnica contratista facturador electrónico',
      destinoCiudad: 'Medellín',
      destinoDepartamento: 'Antioquia',
      fechaInicio: '2027-02-15',
      fechaFin: '2027-02-16',
      diasComision: 1.5,
      requiereTiquetes: false,
      montoViaticos: 400000,
      montoGastosViaje: 0,
      salarioBasico: 4500000,
      itinerario: [],
    } as any;

    render(
      <NuevaSolicitudModal
        abierta={true}
        onCerrar={vi.fn()}
        onSolicitudCreada={vi.fn()}
        solicitudAResumir={borradorContratista}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/3\. Documentos de la Comisión/i)).toBeDefined();
      expect(screen.getByText('Factura Electrónica')).toBeDefined();
      expect(screen.getByText('FACTURA')).toBeDefined();
    });
  });

  it('NO exige Factura Electrónica cuando el enlace marca "Esta obligado a facturación electrónica: No" aunque el perfil previo del contratista sea facturador (EFDS-1298 CP-01)', async () => {
    const contratistaFacturador: Comisionado = {
      ...mockComisionado,
      id: 'com-contratista-fe-no',
      tipoComisionado: 'CONTRATISTA',
      esFacturadorElectronico: true,
    };
    vi.mocked(viaticosService.consultarComisionado).mockResolvedValue(contratistaFacturador);
    vi.mocked(viaticosService.obtenerChecklistDocumentos).mockResolvedValue({
      obligatorios: [
        { codigo: 'RUT', nombre: 'RUT', descripcion: 'Registro Único Tributario' },
        { codigo: 'FACTURA', nombre: 'Factura Electrónica', descripcion: 'Factura electrónica' },
      ],
      opcionales: [],
    });

    const borradorNoFacturador: SolicitudComisionResponse = {
      id: 'sol-contratista-no-fe',
      comisionadoId: 'com-contratista-fe-no',
      comisionado: contratistaFacturador,
      idDependencia: 1,
      estadoSolicitud: 'BORRADOR' as any,
      objetoComision: 'Comisión contratista marcado como No obligado a facturación electrónica',
      destinoCiudad: 'Medellín',
      destinoDepartamento: 'Antioquia',
      fechaInicio: '2027-02-15',
      fechaFin: '2027-02-16',
      diasComision: 1.5,
      requiereTiquetes: false,
      montoViaticos: 400000,
      montoGastosViaje: 0,
      salarioBasico: 4500000,
      camposAdicionales: {
        obligacion_tributaria: false,
      },
      documentosSoporte: [
        {
          id: 'doc-rut-1',
          tipoDocumento: 'RUT',
          nombreArchivoOriginal: 'rut.pdf',
          urlRepositorio: '/uploads/rut.pdf',
          tipoMime: 'application/pdf',
        },
      ],
      itinerario: [],
    } as any;

    render(
      <NuevaSolicitudModal
        abierta={true}
        onCerrar={vi.fn()}
        onSolicitudCreada={vi.fn()}
        solicitudAResumir={borradorNoFacturador}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/3\. Documentos de la Comisión/i)).toBeDefined();
    });

    // Avanzar a Paso 4 (Confirmación): no debe reportar FACTURA como faltante obligatoria
    fireEvent.click(screen.getByRole('button', { name: /Guardar y Continuar/i }));

    await waitFor(() => {
      expect(screen.getByText(/4\. Confirmación/i)).toBeDefined();
      expect(screen.queryByText(/Faltan por cargar en PDF:.*FACTURA/i)).toBeNull();
    });
  });

  it('CP-06 (EFDS-1289) :: sube el PDF de excepción y registra la excepción con URL corta (<=500) en lugar de base64', async () => {
    vi.mocked(viaticosService.validarTiquete).mockResolvedValue({
      is_valid: false,
      requires_route_exception: true,
      requires_budget_exception: false,
      force_land_transport: false,
      saldo_actual_dependencia: 2_000_000,
      holgura_aplicada_porcentaje: 15,
      monto_reserva_con_holgura: 0,
      ruta_restringida_encontrada: {
        origen: 'IBAGUE',
        destino: 'BOGOTA',
        descripcion: 'Ruta corta restringida.',
      },
      message: 'La ruta seleccionada (Ibagué - Bogotá D.C.) es corta y aérea restringida.',
      nivel_alerta: 'VERDE',
      mensaje_alerta: 'Saldo suficiente.',
    });
    vi.mocked(viaticosService.actualizarSolicitud).mockResolvedValue({
      id: 'sol-efds-1289-cp06',
      documentosSoporte: [],
    } as any);
    vi.mocked(viaticosService.subirDocumento).mockResolvedValue({
      id: 'doc-ex-1',
      tipoDocumento: 'EXCEPCION_TIQUETE',
      nombreArchivoOriginal: 'Excepcion_ruta_QA_1289.pdf',
      urlRepositorio: '/uploads/sol-efds-1289-cp06/Excepcion_ruta_QA_1289.pdf',
      tipoMime: 'application/pdf',
    } as any);
    vi.mocked(viaticosService.registrarExcepcionTiquete).mockResolvedValue({
      id: 'ex-1',
    } as any);

    const borradorReabiertoSinFlagGuardada: SolicitudComisionResponse = {
      id: 'sol-efds-1289-cp06',
      comisionadoId: 'com-001',
      comisionado: mockComisionado,
      idDependencia: 1,
      estadoSolicitud: 'DEVUELTA' as any,
      objetoComision: 'Comisión multirruta con tramo aéreo restringido Ibagué → Bogotá D.C.',
      destinoCiudad: 'Ibagué',
      destinoDepartamento: 'Tolima',
      fechaInicio: '2027-01-25',
      fechaFin: '2027-01-27',
      diasComision: 1.5,
      requiereTiquetes: false,
      montoViaticos: 402624,
      montoGastosViaje: 50689,
      salarioBasico: 4500000,
      itinerario: [
        {
          id: 'tramo-1',
          orden: 1,
          origenDepartamento: 'Bogotá D.C.',
          origenCiudad: 'Bogotá D.C.',
          destinoDepartamento: 'Meta',
          destinoCiudad: 'Villavicencio',
          fechaSalida: '2027-01-25',
          fechaLlegada: '2027-01-25',
          horaEstimadaSalida: '08:00',
          tipoTransporte: 'TERRESTRE',
        },
        {
          id: 'tramo-3',
          orden: 2,
          origenDepartamento: 'Tolima',
          origenCiudad: 'Ibagué',
          destinoDepartamento: 'Bogotá D.C.',
          destinoCiudad: 'Bogotá D.C.',
          fechaSalida: '2027-01-27',
          fechaLlegada: '2027-01-27',
          horaEstimadaSalida: '08:00',
          tipoTransporte: 'AEREO',
          // Sin `guardada: true`, exactamente como regresa de PostgreSQL al reabrir el borrador
        } as any,
      ],
    } as any;

    render(
      <NuevaSolicitudModal
        abierta={true}
        onCerrar={vi.fn()}
        onSolicitudCreada={vi.fn()}
        solicitudAResumir={borradorReabiertoSinFlagGuardada}
      />,
    );

    // Al reabrir borrador sin flag `guardada`, debe detectar el tramo 3 aéreo restringido
    await waitFor(() => {
      expect(viaticosService.validarTiquete).toHaveBeenCalledWith(
        expect.objectContaining({
          origenCiudad: 'Ibagué',
          destinoCiudad: 'Bogotá D.C.',
          tipoTransporte: 'AEREO',
        }),
      );
      expect(screen.getByText(/Soporte de excepción requerido/i)).toBeDefined();
    });

    // Diligenciar número de acto y adjuntar PDF de excepción
    fireEvent.change(screen.getByLabelText(/Número de acto \/ resolución de excepción/i), {
      target: { value: 'RESOLUCION QA 1289-2026' },
    });
    const pdfInput = document.querySelector('input[type="file"][accept="application/pdf"]') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4 contenido'], 'Excepcion_ruta_QA_1289.pdf', { type: 'application/pdf' });
    fireEvent.change(pdfInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByText('Excepcion_ruta_QA_1289.pdf')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardar y Continuar/i }));

    await waitFor(() => {
      expect(viaticosService.subirDocumento).toHaveBeenCalledWith(
        'sol-efds-1289-cp06',
        'EXCEPCION_TIQUETE',
        pdfFile,
      );
      expect(viaticosService.registrarExcepcionTiquete).toHaveBeenCalledWith(
        expect.objectContaining({
          solicitudId: 'sol-efds-1289-cp06',
          tipoExcepcion: 'RUTA_CORTA',
          numeroDocumentoSoporte: 'RESOLUCION QA 1289-2026',
          documentoSoporteUrl: '/uploads/sol-efds-1289-cp06/Excepcion_ruta_QA_1289.pdf',
        }),
      );
      expect(screen.getByText(/3\. Documentos de la Comisión/i)).toBeDefined();
    });
  });

  it('CP-06 (EFDS-1289) :: muestra error visible y NO avanza al Paso 3 si el servidor rechaza registrarExcepcionTiquete', async () => {
    vi.mocked(viaticosService.validarTiquete).mockResolvedValue({
      is_valid: false,
      requires_route_exception: true,
      requires_budget_exception: false,
      force_land_transport: false,
      saldo_actual_dependencia: 2_000_000,
      holgura_aplicada_porcentaje: 15,
      monto_reserva_con_holgura: 0,
      message: 'Ruta corta restringida.',
      nivel_alerta: 'VERDE',
      mensaje_alerta: 'OK',
    });
    vi.mocked(viaticosService.actualizarSolicitud).mockResolvedValue({
      id: 'sol-efds-1289-err',
      documentosSoporte: [],
    } as any);
    vi.mocked(viaticosService.subirDocumento).mockResolvedValue({
      id: 'doc-ex-err',
      tipoDocumento: 'EXCEPCION_TIQUETE',
      nombreArchivoOriginal: 'ex.pdf',
      urlRepositorio: '/uploads/sol-efds-1289-err/ex.pdf',
      tipoMime: 'application/pdf',
    } as any);
    vi.mocked(viaticosService.registrarExcepcionTiquete).mockRejectedValueOnce(
      new Error('Error persistiendo excepción en servidor'),
    );

    render(
      <NuevaSolicitudModal
        abierta={true}
        onCerrar={vi.fn()}
        onSolicitudCreada={vi.fn()}
        solicitudAResumir={{
          id: 'sol-efds-1289-err',
          comisionadoId: 'com-001',
          comisionado: mockComisionado,
          idDependencia: 1,
          estadoSolicitud: 'DEVUELTA' as any,
          objetoComision: 'Prueba fallo al guardar excepción',
          destinoCiudad: 'Bogotá D.C.',
          destinoDepartamento: 'Bogotá D.C.',
          fechaInicio: '2027-01-25',
          fechaFin: '2027-01-26',
          diasComision: 1.5,
          requiereTiquetes: true,
          montoViaticos: 400000,
          montoGastosViaje: 50000,
          salarioBasico: 4500000,
          itinerario: [
            {
              id: 't1',
              orden: 1,
              origenDepartamento: 'Tolima',
              origenCiudad: 'Ibagué',
              destinoDepartamento: 'Bogotá D.C.',
              destinoCiudad: 'Bogotá D.C.',
              fechaSalida: '2027-01-25',
              fechaLlegada: '2027-01-26',
              horaEstimadaSalida: '08:00',
              tipoTransporte: 'AEREO',
            },
          ],
        } as any}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Soporte de excepción requerido/i)).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText(/Número de acto \/ resolución de excepción/i), {
      target: { value: 'RES-ERR-2026' },
    });
    const pdfInput = document.querySelector('input[type="file"][accept="application/pdf"]') as HTMLInputElement;
    fireEvent.change(pdfInput, {
      target: { files: [new File(['%PDF-1.4'], 'ex.pdf', { type: 'application/pdf' })] },
    });

    await waitFor(() => expect(screen.getByText('ex.pdf')).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: /Guardar y Continuar/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Error persistiendo excepción en servidor/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/3\. Documentos de la Comisión/i)).toBeNull();
  });
});
