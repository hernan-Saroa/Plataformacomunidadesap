export type EstadoSolicitudViatico =
  | 'BORRADOR'
  | 'PENDIENTE'
  | 'PENDIENTE_FIRMAS'
  | 'SOLICITADO'
  | 'APROBADO_JEFE'
  | 'APROBADO_TALENTO_HUMANO'
  | 'RESOLUCION_EMITIDA'
  | 'TIQUETES_COMPRADOS'
  | 'EN_COMISION'
  | 'PENDIENTE_LEGALIZACION'
  | 'LEGALIZADO'
  | 'RECHAZADO'
  | 'RADICADA'
  | 'EXTEMPORANEA'
  | 'DEVUELTA'
  | 'SOLICITADA_SIIF'
  | 'VERIFICADA'
  | 'EN_VERIFICACION'
  | 'AUTORIZACION_DIRECCION'
  | 'EN_AUTORIZACION'
  | 'AUTORIZADA'
  | 'EN_REVOCATORIA'
  | 'REVOCADA'
  | 'CANCELADA'
  | 'EN_PRESUPUESTO'
  | 'COMPROMETIDA'
  | 'OBLIGADA'
  | 'PAGADA';

export type TipoComision =
  | 'SERVICIOS_INSTITUCIONALES'
  | 'CAPACITACION_DOCENTE'
  | 'REUNION_TECNICA'
  | 'INSPECCION_TERRITORIAL'
  | 'EVENTO_ACADEMICO';

export type MedioTransporte = 'AEREO' | 'TERRESTRE' | 'VEHICULO_INSTITUCIONAL' | 'MIXTO';

export type PrioridadSolicitud = 'ALTA' | 'MEDIA' | 'BAJA';

/**
 * Estado del formulario de nueva solicitud.
 *
 * Los nombres de campo se alinean con el DTO backend `CreateSolicitudDto`
 * (backend/travel-expenses-service/src/dto/create-solicitud.dto.ts). El
 * microservicio serializa sus entidades en camelCase, por lo que el payload
 * de creación (camelCase) y las respuestas (camelCase) son consistentes.
 */
export interface RutaItinerario {
  id: string;
  origenCiudad: string;
  origenDepartamento?: string;
  origenDepartamentoId?: number | null;
  destinoCiudad: string;
  destinoDepartamento: string;
  destinoDepartamentoId?: number | null;
  tipoTrayecto: 'SOLO_IDA' | 'IDA_Y_VUELTA';
  fechaSalida: string;
  fechaLlegada: string;
  diasRuta: number;
  horarioEstimadoMilitar: string; // HH:mm militar, ej: 08:30, 14:00
  horaEstimadaSalida?: string;
  horaEstimadaLlegada?: string;
  tipoTransporte?: 'AEREO' | 'TERRESTRE' | 'MARITIMO' | 'FLUVIAL' | 'FERROVIARIO' | string;
  valorTransporte?: number;
  montoTransporteTerrestre?: number;
  requiereTiquete?: boolean;
  tarifaTerminalAereo?: number;
  guardada?: boolean;
}

export interface FormNuevaSolicitud {
  documentoComisionado: string;
  comisionadoId: string;
  objetoComision: string;
  origenCiudad: string;
  origenDepartamento: string;
  destinoCiudad: string;
  destinoDepartamento: string;
  fechaInicio: string;
  fechaFin: string;
  rubroPresupuestal: string;
  numeroCdp?: string;
  fechaCdp?: string;
  prioridad: PrioridadSolicitud;
  requiereTiquetes: boolean;
  montoViaticos: number;
  montoGastosViaje: number;
  diasComision: number;
  aceptaHabeasData: boolean;
  tipoComision?: string;
  esInternacional?: boolean;
  documentos?: DocumentoFormItem[];
  salarioBasico?: number;
  costoEstimadoTiquete?: number;
  idDependencia?: number | null;
  diasPernoctados?: number | null;
  tarifaDiaPernoctado?: number | null;
  totalPernoctados?: number | null;
  diasNoPernoctados?: number | null;
  tarifaDiaNoPernoctado?: number | null;
  totalNoPernoctados?: number | null;
  tarifaDiariaBase?: number | null;
  tarifaFinalAplicadaDia?: number | null;
  salarioBaseAplicado?: number | null;
  decretoAplicado?: string | null;
  factorComisionado?: number | null;
  factorPernocta?: number | null;
  desgloseCalculo?: any[];
  alertasLiquidacion?: string[];
  camposAdicionales?: Record<string, any>;
  itinerario?: RutaItinerario[];
  cuentaBancariaSeleccionada?: CuentaBancariaComisionado | null;
  cargoSeleccionado?: CargoComisionado | null;
  cargo?: string;
  idCargo?: number;
  justificacionDuracion?: string;
}

export interface CuentaBancariaComisionado {
  id?: string;
  banco: string;
  tipoCuenta: string; // 'AHORROS' | 'CORRIENTE' | string
  numeroCuenta: string;
  urlCertificadoBancario?: string | null;
  nombreArchivoCertificado?: string | null;
  fechaRegistro?: string;
  esPrincipal?: boolean;
}

export interface CargoComisionado {
  id?: string;
  idCargo?: number;
  cargo: string;
  salario: number;
  idDependencia?: number | null;
  fechaInicio?: string | null;
  fechaFin?: string | null;
  esPrincipal?: boolean;
}

export type TipoComisionado = 'FUNCIONARIO' | 'CONTRATISTA' | 'DOCENTE' | 'ESTUDIANTE' | 'INVESTIGADOR';

export type CategoriaInvestigador = 'JUNIOR' | 'ASOCIADO' | 'SENIOR';

/**
 * Registro de geopolítica (tabla `auth.geopolitica`) expuesto por el
 * microservicio de auth (estructura-organizacional). Se usa para los
 * selectores de departamento → ciudad.
 */
export interface Geopolitica {
  idGeopolitica: number;
  codGeopolitica?: string;
  codPais?: number;
  codDepartamento?: number;
  codCiudad?: number;
  nomDivGeopolitica: string;
  tipDivision: 'DEPTO' | 'CIUDAD' | string;
  idPadre?: number;
}

export type { Dependencia, Cargo } from '../../../shell/src/services/api/dependencias.service';

export type TipoDocumentoSoporte =
  | 'CDP'
  | 'RUT'
  | 'CERT_BANCARIA'
  | 'CERTIFICACION_BANCARIA'
  | 'SEGURIDAD_SOCIAL'
  | 'CONTRATO_SECOP'
  | 'PASAPORTE'
  | 'CARTA_INVITACION'
  | 'RESOLUCION_ACTO'
  | 'FACTURA'
  | 'FACTURA_ELECTRONICA';

export interface SolicitudPendiente023 {
  id: string;
  consecutivoUnico: string;
  codigoSolicitud?: string;
  estadoSolicitud: EstadoSolicitudViatico | string;
  destinoCiudad: string;
  destinoDepartamento: string;
  fechaInicio: string;
  fechaFin: string;
  objetoComision: string;
  montoViaticos?: number;
  montoGastosViaje?: number;
  totalGeneral?: number;
  creadoEn: string;
}

/** Comisionado tal como lo serializa `ComisionadoEntity` (camelCase). */
export interface Comisionado {
  id: string;
  numeroDocumento: string;
  primerNombre: string;
  segundoNombre?: string;
  primerApellido: string;
  segundoApellido?: string;
  email: string;
  telefonoContacto: string;
  tipoComisionado: TipoComisionado;
  esFacturadorElectronico?: boolean;
  origenDatos: 'HUMANO' | 'ESAP' | 'SECOP' | 'KLIC';
  autorizacionHabeasData: boolean;
  fechaAutorizacionHabeasData?: Date;
  ipRegistroHabeasData?: string;
  idDependencia?: number | null;
  nomDependencia?: string | null;
  codDependencia?: string | null;
  dependencia?: string | null;
  fechaInicioContrato?: string | Date | null;
  fechaFinContrato?: string | Date | null;
  salarioBasico?: number | null;
  cargo?: string | null;
  cuentasBancarias?: CuentaBancariaComisionado[];
  cargos?: CargoComisionado[];
  solicitudesPendientes?: SolicitudPendiente023[];
  alertaDependencia?: string | null;
  esUsuario?: boolean;
  usuarioId?: string | null;
  rolesUsuario?: string[];
  idPersona?: string | null;
  tieneRolComisionado?: boolean;
}

export interface DocumentoSoporte {
  id: string;
  solicitudId: string;
  tipoDocumento: TipoDocumentoSoporte;
  nombreArchivoOriginal: string;
  nombreArchivoSeguro: string;
  urlRepositorio: string;
  tipoMime: string;
  creadoEn?: Date;
}

export interface DocumentoFormItem {
  id?: string;
  tipoDocumento: TipoDocumentoSoporte;
  nombreArchivoOriginal: string;
  nombreArchivoSeguro: string;
  urlRepositorio: string;
  tipoMime?: string;
}

/** Respuesta del backend al crear una solicitud (serialización camelCase). */
export interface SolicitudComisionResponse {
  id: string;
  consecutivoUnico: string;
  comisionadoId: string;
  destinoCiudad: string;
  destinoDepartamento: string;
  ciudadOrigen?: string;
  origenCiudad?: string;
  sedeOrigen?: string;
  fechaInicio: Date;
  fechaFin: Date;
  objetoComision: string;
  prioridad: string;
  rubroPresupuestal: string;
  requiereTiquetes: boolean;
  montoViaticos: number;
  montoGastosViaje: number;
   diasComision: number;
   estadoSolicitud: string;
   tipoComision: string;
   esInternacional: boolean;
   radicadoFueraJornada: boolean;
   extemporanea: boolean;
   creadoPorUsuarioId: string;
   creadoEn: Date;
   actualizadoEn: Date;
   documentosSoporte?: DocumentoSoporte[];
   comisionado?: Comisionado;
   warningMessage?: string;
   salarioBasico?: number;
   costoEstimadoTiquete?: number;
  analistaAsignadoId?: string | null;
  siifExportado?: boolean;
  fechaExportacionSiif?: string | null;
  consultaRutFacturador?: boolean;
  motivoDevolucion?: string | null;
  observacionesSegundaRevision?: string | null;
  fechaSegundaRevision?: string | null;
  observacionesAutorizacion?: string | null;
  fechaAutorizacion?: string | null;
  revisorControlNombre?: string | null;
  origenDevolucion?: 'ANALISTA' | 'CONTROL_VIATICOS' | 'SUBDIRECCION' | 'DIRECCION_NACIONAL' | null;
  tipoDevolucion?: string | null;
  responsableDevolucionNombre?: string | null;
  fechaDevolucion?: string | null;
  motivoCancelacion?: string | null;
  fechaCancelacion?: string | null;
  responsableCancelacion?: string | null;
  pendienteReintegro?: boolean;
  modalidadPago?: 'AVANCE' | 'RECONOCIMIENTO_POSTERIOR' | string | null;
  diasHabilesPrevios?: number | null;
  fechaCalculoModalidad?: string | null;
  resumenPresupuestal?: {
    totalGastado: number;
    cantidadSolicitudes: number;
    limitePresupuesto: number;
    porcentajeUso: number;
    semaforo: 'VERDE' | 'AMARILLO' | 'ROJO';
  };
  camposAdicionales?: Record<string, any>;
  itinerario?: RutaItinerario[];
  tarifaEstimada?: TarifaEstimadaResult | null;
  validacionTiquete?: TicketValidationResult | null;
}

/**
 * Payload de creación alineado con el DTO backend `CreateSolicitudDto`
 * (camelCase). Lo consume `viaticosService.crearSolicitudComision`.
 */
export interface CreateSolicitudRequest {
  comisionadoId: string;
  destinoCiudad: string;
  destinoDepartamento: string;
  fechaInicio: string;
  fechaFin: string;
  objetoComision: string;
  prioridad: string;
  rubroPresupuestal: string;
  numeroCdp?: string;
  fechaCdp?: string;
  requiereTiquetes: boolean;
  montoViaticos: number;
  montoGastosViaje: number;
  diasComision: number;
  salarioBasico: number;
  costoEstimadoTiquete: number;
  creadoPorUsuarioId: string;
  aceptaHabeasData?: boolean;
  ipRegistroHabeasData?: string;
  modoBorrador?: boolean;
  tipoComision?: string;
  esInternacional?: boolean;
  idDependencia?: number;
  diasPernoctados?: number;
  tarifaDiaPernoctado?: number;
  totalPernoctados?: number;
  diasNoPernoctados?: number;
  tarifaDiaNoPernoctado?: number;
  totalNoPernoctados?: number;
  tarifaDiariaBase?: number;
  tarifaFinalAplicadaDia?: number;
  salarioBaseAplicado?: number;
  decretoAplicado?: string;
  factorComisionado?: number;
  factorPernocta?: number;
  desgloseCalculo?: any[];
  alertasLiquidacion?: string[];
  documentos?: {
    tipoDocumento: TipoDocumentoSoporte;
    nombreArchivoOriginal: string;
    nombreArchivoSeguro: string;
    urlRepositorio: string;
    tipoMime?: string;
  }[];
  camposAdicionales?: Record<string, any>;
  itinerario?: RutaItinerario[];
  cuentaBancariaSeleccionada?: CuentaBancariaComisionado | null;
  cargoSeleccionado?: CargoComisionado | null;
  cargo?: string;
  idCargo?: number;
  justificacionDuracion?: string;
}

/**
 * Respuesta del endpoint backend `GET /solicitudes`
 * (lista con datos del comisionado, camelCase).
 */
export interface SolicitudListaResponse {
  id: string;
  consecutivoUnico: string;
  comisionadoId: string;
  comisionado: Pick<
    Comisionado,
    | 'id'
    | 'numeroDocumento'
    | 'primerNombre'
    | 'segundoNombre'
    | 'primerApellido'
    | 'segundoApellido'
    | 'tipoComisionado'
    | 'esFacturadorElectronico'
    | 'email'
    | 'telefonoContacto'
    | 'autorizacionHabeasData'
    | 'idDependencia'
  > | null;
  destinoCiudad: string;
  destinoDepartamento: string;
  ciudadOrigen?: string;
  origenCiudad?: string;
  sedeOrigen?: string;
  fechaInicio: string;
  fechaFin: string;
  objetoComision: string;
  prioridad: string;
  rubroPresupuestal: string;
  numeroCdp?: string | null;
  fechaCdp?: string | null;
  requiereTiquetes: boolean;
  montoViaticos: number;
  montoGastosViaje: number;
  montoTotal?: number;
  diasComision: number;
  estadoSolicitud: string;
  radicadoFueraJornada: boolean;
  extemporanea: boolean;
  fechaRadicacion?: string | null;
  creadoPorUsuarioId?: string;
  esCreadoPorMi?: boolean;
  creadoEn: string;
  actualizadoEn: string;
  motivoDevolucion?: string | null;
  observacionesSegundaRevision?: string | null;
  fechaSegundaRevision?: string | null;
  revisorControlId?: string | null;
  revisorControl?: { id: string; username: string } | null;
  revisorControlNombre?: string | null;
  observacionesAutorizacion?: string | null;
  fechaAutorizacion?: string | null;
  origenDevolucion?: 'ANALISTA' | 'CONTROL_VIATICOS' | 'SUBDIRECCION' | 'DIRECCION_NACIONAL' | null;
  tipoDevolucion?: string | null;
  responsableDevolucionNombre?: string | null;
  fechaDevolucion?: string | null;
  consultaRutFacturador?: boolean;
  documentosSoporte?: DocumentoSoporte[];
  fechaRevision?: string | null;
  salarioBasico?: number;
  costoEstimadoTiquete?: number;
  cargo?: string | null;
  idCargo?: number | null;
  analistaAsignadoId?: string | null;
  idDependencia?: number | string | null;
  dependencia?: string;
  nombreDependencia?: string;
  motivoCancelacion?: string | null;
  fechaCancelacion?: string | null;
  responsableCancelacion?: string | null;
  pendienteReintegro?: boolean;
  // Etapa 7: Presupuesto y RP (RF-PRE-001 / RF-PRE-003)
  codigoRp?: string | null;
  numeroRp?: string | null;
  fechaRp?: string | null;
  valorComprometido?: number | null;
  rubroRp?: string | null;
  modalidadPago?: 'AVANCE' | 'RECONOCIMIENTO_POSTERIOR' | string | null;
  diasHabilesPrevios?: number | null;
  // Etapa 8: Tesorería y Obligación SIIF (RF-PAG-001)
  numeroObligacion?: string | null;
  fechaObligacion?: string | null;
  valorObligacion?: number | null;
  observacionesObligacion?: string | null;
  soporteObligacionPath?: string | null;
  obligadoPorId?: string | null;
  fechaRegistroObligacion?: string | null;
  // Etapa 8: Tesorería y Desembolso / Pago (RF-PAG-003)
  fechaPago?: string | null;
  valorPagado?: number | null;
  soportePagoPath?: string | null;
  numeroOrdenPago?: string | null;
  observacionesPago?: string | null;
  pagadoPorId?: string | null;
  fechaRegistroPago?: string | null;
  itinerario?: RutaItinerario[];
}

export interface CrearObligacionDto {
  numeroObligacion: string;
  fechaObligacion: string;
  valorObligacion: number;
  modalidadPago?: 'AVANCE' | 'RECONOCIMIENTO_POSTERIOR' | string;
  observacionesObligacion?: string;
  soporteObligacionPath?: string;
}

export interface ProcesarPagoDto {
  fechaPago: string;
  valorPagado: number;
  costoEstimadoTiquete?: number;
  soportePagoPath?: string;
  soporteDesembolsoPath?: string;
  numeroOrdenPago?: string;
  comprobantePago?: string;
  observacionesPago?: string;
  modalidadPago?: 'AVANCE' | 'RECONOCIMIENTO_POSTERIOR' | string;
  otp?: string;
  verificationId?: string;
  certificadoId?: string;
  hashSha256?: string;
  firmaImagen?: string;
  nombreFirmante?: string;
  cargoFirmante?: string;
}

export type OrigenReintegro = 'COMISION_NO_REALIZADA' | 'VIAJE_MENOR';
export type EstadoReintegro = 'PENDIENTE' | 'REGISTRADO';

export interface ReintegroComision {
  id: string;
  solicitudId: string;
  consecutivoUnico: string | null;
  comisionado: { numeroDocumento: string; nombre: string } | null;
  destinoCiudad: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  origen: OrigenReintegro;
  estado: EstadoReintegro;
  valorPagado: number;
  valorAReintegrar: number;
  diasComision: number | null;
  diasEjecutados: number | null;
  valorReintegrado: number | null;
  fechaReintegro: string | null;
  soportePath: string | null;
  observaciones: string | null;
  fechaRegistro: string | null;
}

export interface RegistrarReintegroDto {
  valorReintegrado: number;
  fechaReintegro: string;
  soportePath: string;
  observaciones?: string;
}

export interface TrazabilidadExpediente {
  solicitudId: string;
  consecutivoUnico: string;
  estadoActual: string;
  estadoActualEtiqueta: string;
  comisionado: { numeroDocumento: string; nombre: string } | null;
  destinoCiudad: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  creadoEn: string | null;
  fechaRadicacion: string | null;
  historial: Array<{
    id: string;
    fecha: string;
    estadoAnterior: string | null;
    estadoAnteriorEtiqueta: string | null;
    estadoNuevo: string;
    estadoNuevoEtiqueta: string;
    usuarioId: string | null;
    usuarioNombre: string;
    comentarios: string | null;
  }>;
  documentos: Array<{
    id: string;
    tipoDocumento: string;
    nombreArchivo: string;
    urlRepositorio: string;
    fechaCarga: string;
  }>;
  soportesLegalizacion: Array<{
    id: string;
    tipoDocumento: string | null;
    nombreArchivo: string;
    revision: string | null;
    observacionRevision: string | null;
    fechaCarga: string;
    fechaRevision: string | null;
  }>;
}

export interface BandejaSecretarioResponse {
  data: SolicitudListaResponse[];
  total: number;
  page: number;
  limit: number;
}

export interface PrioridadUpdateResponse {
  id: string;
  prioridad: string;
  fechaRevision?: string;
}

export interface ReturnRequestResponse {
  id: string;
  estadoSolicitud: string;
  motivoDevolucion: string;
}

/** Modelo de presentación para la tabla de solicitudes. */
export interface SolicitudViatico {
  id: string;
  codigo: string;
  cedulaComisionado: string;
  nombreComisionado: string;
  cargoComisionado: string;
  dependencia: string;
  sedeOrigen: string;
  ciudadOrigen?: string;
  ciudadDestino: string;
  departamentoDestino: string;
  fechaInicio: string;
  fechaFin: string;
  diasComision: number;
  tipoComision: TipoComision;
  medioTransporte: MedioTransporte;
  justificacion: string;
  montoSolicitadoViaticos: number;
  montoSolicitadoGastosViaje: number;
  montoTotalEstimado: number;
  montoViaticos?: number;
  montoGastosViaje?: number;
  costoEstimadoTiquete?: number;
  estado: EstadoSolicitudViatico;
  extemporanea: boolean;
  radicadoFueraJornada: boolean;
  fechaRadicacion?: string | null;
  requiereTiqueteAereo: boolean;
  prioridad?: string;
  numeroResolucion?: string;
  fechaResolucion?: string;
  creadoEn: string;
  actualizadoEn: string;
  esCreadoPorMi?: boolean;
  analistaAsignadoId?: string | null;
  idDependencia?: number | string | null;
  motivoDevolucion?: string | null;
  observacionesSegundaRevision?: string | null;
  fechaSegundaRevision?: string | null;
  revisorControlId?: string | null;
  motivoCancelacion?: string | null;
  fechaCancelacion?: string | null;
  responsableCancelacion?: string | null;
  pendienteReintegro?: boolean;
  enviadoPresupuesto?: boolean;
  fechaEnvioPresupuesto?: string | null;
  numeroRp?: string | null;
  fechaRp?: string | null;
  valorComprometido?: number | null;
  rubroRp?: string | null;
  codigoRp?: string | null;
  fechaExpedicionRp?: string | null;
  modalidadPago?: 'AVANCE' | 'RECONOCIMIENTO_POSTERIOR' | string | null;
  diasHabilesPrevios?: number | null;
  fechaCalculoModalidad?: string | null;
  notificadoSst?: boolean;
  numeroObligacion?: string | null;
  fechaObligacion?: string | null;
  valorObligacion?: number | null;
  fechaPago?: string | null;
  valorPagado?: number | null;
  soportePagoPath?: string | null;
  numeroOrdenPago?: string | null;
  observacionesPago?: string | null;
  pagadoPorId?: string | null;
  consecutivoUnico?: string | null;
  montoTotal?: number | null;
  observacionesRp?: string | null;
  soporteRpPath?: string | null;
  camposAdicionales?: Record<string, any> | null;
  procesoRevocatoria?: ProcesoRevocatoriaData | null;
}

/** Registro de notificación formal enviada al área de SST (RF-PAG-002) */
export interface NotificacionSstLog {
  id: string;
  solicitudId: string;
  comisionadoId: string;
  fechaEnvio: string;
  canalEnvio: 'EMAIL' | 'INTERNAL_MODULE' | 'WEBHOOK' | string;
  estadoEnvio: 'ENVIADO' | 'FALLIDO' | 'PENDIENTE' | string;
  destinatario: string;
  payloadNotificado: {
    nombre_completo_comisionado?: string;
    documento_identidad?: string;
    ciudad_destino?: string;
    fecha_inicio_viaje?: string;
    fecha_fin_viaje?: string;
    objeto_comision?: string;
    consecutivo_comision?: string;
    estado_actual?: string;
    monto_viaticos?: number;
    [key: string]: any;
  };
  errorMensaje?: string | null;
  creadoEn: string;
}

export interface TiqueteAereo {
  id: string;
  solicitudId: string;
  aerolinea: string;
  numeroVueloIda?: string;
  fechaVueloIda?: string;
  horaSalidaIda?: string;
  numeroVueloRegreso?: string;
  fechaVueloRegreso?: string;
  horaSalidaRegreso?: string;
  tarifaTotal: number;
  estadoReserva: 'RESERVADO' | 'EMITIDO' | 'CANCELADO';
  localizador: string;
}

export interface LegalizacionGasto {
  id: string;
  solicitudId: string;
  concepto: 'ALIMENTACION' | 'HOSPEDAJE' | 'TRANSPORTE_LOCAL' | 'PEAJES' | 'IMPREVISTOS';
  proveedor: string;
  nitProveedor?: string;
  numeroFactura: string;
  fechaFactura: string;
  valorFactura: number;
  observaciones?: string;
  soporteUrl?: string;
  aprobado: boolean;
}

export interface ResumenEstadisticoViaticos {
  totalSolicitudes: number;
  enProcesoAprobacion: number;
  enComisionActivas: number;
  pendientesLegalizar: number;
  borradores: number;
  montoTotalEjecutado: number;
}

export interface ChecklistDocumento {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  instruccionesValidacion?: string | null;
  camposAValidar?: string[];
}

export interface ChecklistDocumentosResponse {
  obligatorios: ChecklistDocumento[];
  opcionales: ChecklistDocumento[];
}

export interface FinalizarSolicitudResponse {
  id: string;
  consecutivoUnico: string;
  estadoSolicitud: EstadoSolicitudViatico;
  extemporanea: boolean;
  radicadoFueraJornada: boolean;
  warningMessage?: string;
}

export interface DesgloseDiaLiquidacion {
  dia: number;
  fecha: string;
  valor: number;
  pernocta: boolean;
}

export interface LiquidacionResponse {
  success: boolean;
  data: {
    salarioBaseAplicado: number;
    decretoAplicado: string;
    tarifaDiariaBase: number;
    factorComisionado: number;
    factorPernocta: number;
    tarifaFinalAplicadaDia: number;
    numeroDiasNoches: number;
    valorTotalViaticos: number;
    // Campos estructurados según Formato GF-FO-023
    diasPernoctados?: number;
    tarifaDiaPernoctado?: number;
    totalPernoctados?: number;
    diasNoPernoctados?: number;
    tarifaDiaNoPernoctado?: number;
    totalNoPernoctados?: number;
    // Sección 4 GF-FO-023: Liquidación de los Gastos de Desplazamiento
    transporteTerminalesAereos?: number;
    transporteTerrestreFluvial?: number;
    totalGastosDesplazamiento?: number;
    totalViaticosYDesplazamientos?: number;
    desgloseCalculo: DesgloseDiaLiquidacion[];
    alertas?: string[];
  };
}

export interface CalcularLiquidacionRequest {
  comisionadoId?: string;
  tipoComisionado: TipoComisionado;
  asignacionesBasicas?: number[];
  categoriaInvestigador?: CategoriaInvestigador;
  fechaInicio: string;
  fechaFin: string;
  pernocta: boolean;
  destinoCiudad?: string;
  destinoDepartamento?: string;
  incluyeTransporteAereo?: boolean;
  montoTransporteTerrestre?: number;
  itinerario?: Array<{
    origenCiudad?: string;
    origenDepartamento?: string;
    destinoCiudad?: string;
    destinoDepartamento?: string;
    tipoTransporte?: string;
    tipoTrayecto?: string;
  }>;
}

export interface TarifaTransporteTerminal {
  id?: number;
  departamento: string;
  departamentoId?: number | null;
  ciudad?: string;
  ciudadAeropuerto: string;
  valorMaximo?: number;
  valorMaximoTrayecto?: number;
  incrementoIncluido?: boolean;
  activo?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// =========================================================================
// RF-LIQ-003 / RF-LIQ-004 — Gestión de tiquetes con restricciones y saldo
// =========================================================================

/** Tipo de transporte aceptado por el validador de tiquetes. */
export type TipoTransporteTiquete = 'AEREO' | 'TERRESTRE';

/** Nivel del semáforo de saldo presupuestal. */
export type NivelAlertaTiquete = 'VERDE' | 'AMARILLO' | 'ROJO';

/** Tipos de excepción que pueden firmar Dirección Nacional o Sindicato. */
export type TipoExcepcionTiquete = 'RUTA_CORTA' | 'PRESUPUESTO_AGOTADO';
export type AutorizadoPorTiquete = 'DIRECTOR_NACIONAL' | 'SINDICATO';

export interface ValidateTicketRequest {
  dependenciaId: string;
  origenCiudad: string;
  destinoCiudad: string;
  tipoTransporte: TipoTransporteTiquete;
  montoEstimadoTiquete: number;
  sedeOrigen?: string;
}

export interface RutaRestringida {
  id: number;
  origenCiudad: string;
  destinoCiudad: string;
  descripcionRestriccion: string | null;
  activo: boolean;
}

export interface SaldoTiquete {
  id: string;
  dependenciaId: string;
  nombreDependencia: string;
  presupuestoInicial: number;
  presupuestoReservado: number;
  presupuestoDisponible: number;
  holguraPorcentaje: number;
  activo: boolean;
}

export interface ExcepcionTiquete {
  id: string;
  solicitudId: string;
  tipoExcepcion: TipoExcepcionTiquete;
  autorizadoPor: AutorizadoPorTiquete;
  numeroDocumentoSoporte: string;
  documentoSoporteUrl?: string | null;
  comentarios?: string | null;
  creadoEn: string;
}

export interface TicketValidationResult {
  is_valid: boolean;
  requires_route_exception: boolean;
  requires_budget_exception: boolean;
  force_land_transport: boolean;
  saldo_actual_dependencia: number;
  holgura_aplicada_porcentaje: number;
  monto_reserva_con_holgura: number;
  ruta_restringida_encontrada: {
    origen: string;
    destino: string;
    descripcion: string;
  } | null;
  message: string;
  nivel_alerta: NivelAlertaTiquete;
  mensaje_alerta: string;
}

export interface CreateExcepcionTiqueteRequest {
  solicitudId: string;
  tipoExcepcion: TipoExcepcionTiquete;
  autorizadoPor: AutorizadoPorTiquete;
  numeroDocumentoSoporte: string;
  documentoSoporteUrl?: string;
  comentarios?: string;
}

export interface TarifaReferenciaTiquete {
  id: number;
  origenCiudad: string;
  destinoCiudad: string;
  origenIata: string;
  destinoIata: string;
  tarifaEstimada: number;
  tarifaMinima?: number | null;
  tarifaMaxima?: number | null;
  fuente: string;
  notas?: string | null;
  ultimaActualizacion?: string;
  activo: boolean;
}

export interface TarifaEstimadaResult {
  encontrado: boolean;
  origen: string;
  destino: string;
  origenIata: string | null;
  destinoIata: string | null;
  tarifaEstimada: number;
  tarifaMinima: number | null;
  tarifaMaxima: number | null;
  fuente: string | null;
  ultimaActualizacion: string | null;
  mensaje: string;
}

export interface SincronizarTarifasResult {
  totalRutas: number;
  actualizadas: number;
  fuente: string;
  mensaje: string;
  rutasActualizadas: Array<{ ruta: string; tarifa: number; fuente: string }>;
}


// =========================================================================
// RF-LIQ-004 — Consolidación y cierre de expediente (Etapa 3)
// =========================================================================

/** Estados en los que el expediente puede consolidarse (enviarse a revisión). */
export const ESTADOS_CONSOLIDABLES = [
  'RADICADA',
  'EXTEMPORANEA',
  'DEVUELTA',
] as const;

export type GrupoValidacion =
  | 'FORMATO_023'
  | 'AUTOLIQUIDACION'
  | 'TIQUETES'
  | 'DOCUMENTOS';

/** Ítem del checklist de integridad del expediente devuelto por el backend. */
export interface ConsolidacionValidacionItem {
  codigo: string;
  etiqueta: string;
  grupo: GrupoValidacion;
  estado: 'OK' | 'FALTA';
  detalle?: string;
}

/** Estado de un documento del checklist de soporte en la consolidación. */
export interface ConsolidacionDocumentoEstado {
  codigo: string;
  nombre: string;
  cargado: boolean;
  pdf: boolean;
}

/**
 * Resumen de integridad del expediente (GET /requests/:id/consolidacion/preview).
 * Alimenta el "Paso 4: Resumen de Expediente y Envío" de `NuevaSolicitudModal`.
 */
export interface ResumenConsolidacion {
  solicitudId: string;
  consecutivoUnico: string;
  estadoSolicitud: string;
  esConsolidable: boolean;
  requiereEstado: string[];
  errores: string[];
  items: ConsolidacionValidacionItem[];
  documentos: ConsolidacionDocumentoEstado[];
}

/**
 * Resultado de la consolidación exitosa (POST /requests/:id/submit).
 * El expediente queda en estado SOLICITADO (solo lectura).
 */
export interface ResultadoConsolidacion {
  success: boolean;
  id: string;
  consecutivoUnico: string;
  estadoAnterior: string;
  estadoSolicitud: EstadoSolicitudViatico;
  mensaje: string;
}

// =========================================================================
// RF-REC-002 — Tablero de carga y asignación de analistas (Etapa 4)
// =========================================================================

export type ColorSemaforoAnalista = 'VERDE' | 'AMARILLO' | 'ROJO';

export interface CargaAnalista {
  usuarioId: string;
  nombreCompleto: string;
  username: string;
  identificacion: string | null;
  asignacionesActivas: number;
  altas: number;
  medias: number;
  bajas: number;
  puntajeTotal: number;
  colorSemaforo: ColorSemaforoAnalista;
}

export interface AsignacionAnalistaRequest {
  solicitudId: string;
  analistaId: string;
}

export interface AsignacionAnalistaResponse {
  success: boolean;
  message: string;
  data: {
    solicitudId: string;
    estadoSolicitud: string;
    analistaAsignadoId: string | null;
    historialId: string;
  };
}

// =========================================================================
// RF-VER-SIIF — Verificar y crear comisión en SIIF Nación (Etapa 5)
// =========================================================================

export interface VerifyAuditResponse {
  success: boolean;
  data: {
    id: string;
    estadoSolicitud: string;
    consultaRutFacturador: boolean;
  };
  timestamp: string;
}

export interface DevolverAnalistaResponse {
  success: boolean;
  data: {
    id: string;
    estadoSolicitud: string;
    motivoDevolucion: string;
  };
  timestamp: string;
}

export interface SolicitudAsignadaAnalistaResponse {
  data: SolicitudListaResponse[];
  total: number;
  timestamp: string;
}

// =========================================================================
// RF-REV-002 — Control Viáticos (Segundo Nivel / Control Cruzado)
// =========================================================================

/** Solicitud en estado SOLICITADA_SIIF para la bandeja de Control Viáticos. */
export interface SolicitudControlViaticosResponse {
  id: string;
  consecutivoUnico: string;
  comisionadoId: string;
  comisionado: Pick<
    Comisionado,
    | 'id'
    | 'numeroDocumento'
    | 'primerNombre'
    | 'segundoNombre'
    | 'primerApellido'
    | 'segundoApellido'
    | 'tipoComisionado'
    | 'email'
    | 'telefonoContacto'
    | 'autorizacionHabeasData'
    | 'idDependencia'
  > | null;
  destinoCiudad: string;
  destinoDepartamento: string;
  fechaInicio: string;
  fechaFin: string;
  objetoComision: string;
  prioridad: string;
  rubroPresupuestal: string;
  numeroCdp?: string | null;
  fechaCdp?: string | null;
  requiereTiquetes: boolean;
  montoViaticos: number;
  montoGastosViaje: number;
  diasComision: number;
  estadoSolicitud: string;
  radicadoFueraJornada: boolean;
  extemporanea: boolean;
  creadoPorUsuarioId?: string;
  esCreadoPorMi?: boolean;
  creadoEn: string;
  actualizadoEn: string;
  motivoDevolucion?: string | null;
  fechaRevision?: string | null;
  salarioBasico?: number;
  costoEstimadoTiquete?: number;
  analistaAsignadoId?: string | null;
  idDependencia?: number | string | null;
  dependencia?: string;
  nombreDependencia?: string;
  /** Analista que realizó la verificación de 1er nivel (auditoría). */
  analistaVerificadorId?: string | null;
  /** Nombre completo del analista verificador de 1er nivel. */
  analistaVerificadorNombre?: string | null;
  /** Timestamp de la verificación de 1er nivel (exportación SIIF). */
  fechaVerificacionPrimerNivel?: string | null;
  /** Revisor de control que realizó la verificación de 2do nivel. */
  revisorControlId?: string | null;
  /** Timestamp de la verificación de 2do nivel. */
  fechaSegundaRevision?: string | null;
  /** Observaciones de la segunda revisión. */
  observacionesSegundaRevision?: string | null;
  /** Datos de liquidación calculada. */
  liquidacion?: LiquidacionResponse['data'];
  /** Validación de tiquete si aplica. */
  validacionTiquete?: TicketValidationResult;
  /** Documentos de soporte (PDFs). */
  documentosSoporte?: DocumentoSoporte[];
}

export interface BandejaControlViaticosResponse {
  data: SolicitudControlViaticosResponse[];
  total: number;
  page: number;
  limit: number;
}

/** Payload para verificar en segundo nivel (Control Cruzado). */
export interface VerificarSegundoNivelRequest {
  observaciones?: string;
  otp?: string;
  verificationId?: string;
  certificadoId?: string;
  hashSha256?: string;
  firmaImagen?: string;
  nombreRevisor?: string;
  cargoRevisor?: string;
  documentoIdentidad?: string;
}

/** Respuesta al verificar en segundo nivel. */
export interface VerificarSegundoNivelResponse {
  success: boolean;
  data: {
    id: string;
    estadoSolicitud: string;
    fechaVerificacionSegundoNivel: string;
    verificadoPorUsuarioId: string;
  };
  timestamp: string;
}

/** Payload para devolver al analista de 1er nivel con observaciones obligatorias. */
export interface DevolverAAnalistaRequest {
  motivo: string;
}

/** Respuesta al devolver al analista. */
export interface DevolverAAnalistaResponse {
  success: boolean;
  data: {
    id: string;
    estadoSolicitud: string;
    motivoDevolucion: string;
    devueltoPorUsuarioId: string;
  };
  timestamp: string;
}

/** Modelo de presentación para la tabla de Control Viáticos. */
export interface SolicitudControlViatico {
  id: string;
  codigo: string;
  cedulaComisionado: string;
  nombreComisionado: string;
  cargoComisionado: string;
  dependencia: string;
  ciudadDestino: string;
  departamentoDestino: string;
  fechaInicio: string;
  fechaFin: string;
  diasComision: number;
  prioridad: string;
  analistaVerificadorNombre: string | null;
  fechaVerificacionPrimerNivel: string | null;
}

// ============================================================================
// Tipos e interfaces de la Etapa 6 — Autorización Corporativa (RF-AUT-001)
// ============================================================================

export interface AutorizarComisionRequest {
  observaciones?: string;
  otp?: string;
  verificationId?: string;
  certificadoId?: string;
  hashSha256?: string;
  firmaImagen?: string;
}

export interface AutorizarComisionResponse {
  success: boolean;
  data: any;
  message?: string;
  timestamp?: string;
}

export interface DevolverAutorizacionRequest {
  observaciones: string;
}

export interface DevolverAutorizacionResponse {
  success: boolean;
  data: any;
  message?: string;
  timestamp?: string;
}

export interface SolicitudAutorizacion {
  id: string;
  consecutivoUnico: string;
  comisionado: {
    id: string;
    numeroDocumento: string;
    nombreCompleto: string;
    tipoComisionado?: string;
    cargo?: string;
    dependencia?: string;
    email?: string;
  } | null;
  destinoCiudad: string;
  destinoDepartamento: string;
  dependencia?: string;
  idDependencia?: number | string | null;
  fechaInicio: string;
  fechaFin: string;
  diasComision: number;
  objetoComision: string;
  prioridad: string;
  rubroPresupuestal: string;
  requiereTiquetes: boolean;
  costoEstimadoTiquete: number;
  montoViaticos: number;
  montoGastosViaje: number;
  totalComision?: number;
  montoTotal: number;
  ciudadOrigen?: string | null;
  sedeOrigen?: string | null;
  tipoTransporte?: string | null;
  estadoSolicitud: EstadoSolicitudViatico;
  extemporanea?: boolean;
  motivoDevolucion?: string | null;
  siifExportado: boolean;
  fechaExportacionSiif: string | null;
  revisorControlId: string | null;
  fechaSegundaRevision: string | null;
  autorizadorId: string | null;
  autorizadorNombre?: string | null;
  fechaAutorizacion: string | null;
  observacionesAutorizacion: string | null;
  autorizadorDireccionId?: string | null;
  autorizadorDireccionNombre?: string | null;
  fechaAutorizacionDireccion?: string | null;
  decisionDireccion?: string | null;
  justificacionDireccion?: string | null;
  esDelegadoDireccion?: boolean;
  analistaAsignadoId: string | null;
  creadoPorUsuarioId: string;
  documentosSoporte: DocumentoSoporte[];
  actualizadoEn: string;
}

export interface BandejaAutorizacionResponse {
  success: boolean;
  data: SolicitudAutorizacion[];
  total: number;
  page: number;
  limit: number;
}

export interface AutorizarExtemporaneaPayload {
  justificacion?: string;
  esDelegado?: boolean;
}

export interface RechazarExtemporaneaPayload {
  justificacion: string;
  esDelegado?: boolean;
}

// ============================================================================
// Tipos e interfaces de Cancelación de Comisión (RF-AUT-003, Etapa 6)
// ============================================================================

export interface CancelarComisionPayload {
  motivoCancelacion: string;
  responsableCancelacion?: string;
  recursosComprometidos?: boolean;
}

export interface CancelarComisionResponse {
  success: boolean;
  data: any;
  message: string;
  timestamp: string;
}

// ============================================================================
// Tipos e interfaces de Presupuesto y RP (RF-PRE-001, Etapa 7)
// ============================================================================

export interface EnviarPresupuestoPayload {
  observaciones?: string;
}

export interface ExpedirRpPayload {
  numeroRp: string;
  fechaRp: string;
  valorComprometido: number;
  rubro: string;
  rubroPresupuestal?: string;
  codigoRp?: string;
  soporteRpPath?: string;
  observaciones?: string;
  otp?: string;
  verificationId?: string;
  certificadoId?: string;
  hashSha256?: string;
  firmaImagen?: string;
}

export interface ItemCargaMasivaRp {
  solicitudId?: string;
  consecutivoUnico?: string;
  numeroRp: string;
  fechaRp: string;
  valorComprometido: number;
  rubro: string;
  codigoRp?: string;
  soporteRpPath?: string;
  observaciones?: string;
}

export interface ResumenCargaMasivaRp {
  total: number;
  exitosos: number;
  fallidos: number;
  procesados: Array<{
    solicitudId: string;
    consecutivoUnico: string;
    codigoRp: string;
    valorComprometido: number;
    estado: string;
  }>;
  errores: Array<{
    fila: number;
    identificador: string;
    error: string;
  }>;
}

export interface BandejaPresupuestoResponse {
  success: boolean;
  data: any[];
  total: number;
  page: number;
  limit: number;
  kpis: {
    pendientesRp: number;
    comprometidas: number;
    pendientesReduccion?: number;
    totalComprometido: number;
  };
  timestamp: string;
}

// =========================================================================
// Firmas de Aprobación del Formato 023 (Previo a Radicación)
// =========================================================================

export type TipoFirmaAprobacion =
  | 'JEFE_DEPENDENCIA'
  | 'GERENTE_PROYECTO'
  | 'ENLACE_ELABORO'
  | 'ANALISTA'
  | 'CONTROL_VIATICOS'
  | 'PRESUPUESTO'
  | 'TESORERIA'
  | 'VOBO_DURACION';

export interface FirmaAprobacionRegistrada {
  tipo: TipoFirmaAprobacion;
  nombreFirmante: string;
  cargoFirmante: string;
  documentoIdentidad?: string;
  firmaImagen?: string | null;
  esAusencia?: boolean;
  motivoAusencia?: string | null;
  comentarios?: string | null;
  fechaFirma: string;
  usuarioId?: string | null;
  estado: 'FIRMADO' | 'RECHAZADO';
  certificadoId?: string;
  hashSha256?: string;
  firmadoDigitalmente?: boolean;
  otpVerificado?: boolean;
}

export interface FirmanteRequerido {
  tipo: TipoFirmaAprobacion;
  titulo: string;
  cargo: string;
  descripcion: string;
  esRequerido: boolean;
  firmado: boolean;
  nombreFirmante?: string | null;
  cargoFirmante?: string | null;
  documentoIdentidad?: string | null;
  fechaFirma?: string | null;
  certificadoId?: string | null;
  hashSha256?: string | null;
  firma: FirmaAprobacionRegistrada | null;
}

export interface EstadoFirmasResponse {
  solicitudId: string;
  consecutivoUnico: string;
  estadoSolicitud: EstadoSolicitudViatico;
  reglaDesplazamiento: string;
  descripcionRegla: string;
  firmantes: FirmanteRequerido[];
  firmaElaboro?: FirmaAprobacionRegistrada | null;
  elaboro?: string | null;
  completado: boolean;
  requiereFirmasParaRadicar: boolean;
  mensaje: string;
  // Campos VoBo Duración:
  requiereVoBoDuracion?: boolean;
  instanciaVoBoDuracion?: 'DIRECCION_NACIONAL' | 'DIRECTOR_TERRITORIAL';
  tituloVoBoDuracion?: string;
  motivoVoBoDuracion?: string;
  justificacionDuracion?: string | null;
  diasCalendario?: number;
  diasValor?: number;
  eximidoVoBoDocente?: boolean;
  voboDuracion?: {
    estado: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';
    instancia?: 'DIRECCION_NACIONAL' | 'DIRECTOR_TERRITORIAL';
    tituloInstancia?: string;
    aprobadoPorId?: string;
    nombreFirmante?: string;
    cargoFirmante?: string;
    documentoIdentidad?: string;
    certificadoId?: string;
    fechaVoBo?: string;
    comentarios?: string;
  } | null;
}

export interface FirmarSolicitudPayload {
  tipoFirma: TipoFirmaAprobacion;
  nombreFirmante: string;
  cargoFirmante: string;
  documentoIdentidad?: string;
  firmaImagen?: string;
  esAusencia?: boolean;
  motivoAusencia?: string;
  comentarios?: string;
  otp?: string;
  verificationId?: string;
  certificadoId?: string;
  hashSha256?: string;
}

export interface DevolverFirmaPayload {
  motivo: string;
}

export interface SolicitarOtpFirmaPayload {
  tipoFirma?: string;
  etapaLabel?: string;
}

export interface SolicitarOtpFirmaResponse {
  success?: boolean;
  verificationId: string;
  expiresAt: string;
  email: string;
  emailEnviadoA?: string;
  devCode?: string;
}

export interface VerificarOtpFirmaPayload {
  verificationId?: string;
  code?: string;
  otp?: string;
  tipoFirma?: string;
  consume?: boolean;
}

export interface SolicitarFirmasPayload {
  otp?: string;
  verificationId?: string;
  certificadoId?: string;
  hashSha256?: string;
  nombreFirmante?: string;
  cargoFirmante?: string;
  documentoIdentidad?: string;
  justificacionDuracion?: string;
}

export interface RegistrarVoBoDuracionPayload {
  decision: 'APROBADO' | 'RECHAZADO';
  comentarios?: string;
  firmaImagen?: string;
  otp?: string;
  verificationId?: string;
  cargoFirmante?: string;
  nombreFirmante?: string;
  documentoIdentidad?: string;
  certificadoId?: string;
}

export interface ProcesoRevocatoriaData {
  fase: 'PENDIENTE_REGISTRO_ORDENADOR' | 'PENDIENTE_REDUCCION_PRESUPUESTO' | 'REVOCADA';
  solicitadoPor: {
    usuarioId: string;
    nombre: string;
    motivo: string;
    fecha: string;
  };
  tieneRp: boolean;
  numeroRp?: string | null;
  codigoRp?: string | null;
  valorComprometido?: number | null;
  registroSiif?: {
    numeroActo: string;
    fechaActo: string;
    justificacion: string;
    registradoPorId: string;
    fechaRegistro: string;
    reportePdfId?: string;
    reportePdfNombre?: string;
    reportePdfUrl?: string;
  };
  reduccionPresupuesto?: {
    numeroOperacionReduccion: string;
    fechaReduccion: string;
    valorReducido: number;
    observaciones?: string | null;
    aplicadoPorId: string;
    fechaAplicacion: string;
    soportePdfId?: string;
    soportePdfNombre?: string;
    soportePdfUrl?: string;
  };
  fechaFinalizacion?: string;
}

export interface RegistrarRevocatoriaSiifPayload {
  numeroActoRevocatoria: string;
  fechaActoRevocatoria: string;
  justificacion: string;
  reporteRevocatoriaPdfBase64: string;
  nombreArchivoPdf?: string;
}

export interface AplicarReduccionRpPayload {
  numeroOperacionReduccion: string;
  fechaReduccion: string;
  valorReducido: number;
  observaciones?: string;
  soporteReduccionPdfBase64?: string;
  nombreArchivoSoporte?: string;
}
