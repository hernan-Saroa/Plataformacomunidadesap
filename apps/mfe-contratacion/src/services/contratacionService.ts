import { getApiGatewayBaseUrl } from '../../config/environment';
import {
  ActividadProceso,
  AlcanceMio,
  AlcanceVista,
  RolConAlcance,
  ResponsableDeLugar,
  ElementoPorRevisar,
  PlazoDeActividad,
  SoporteDeDevolucion,
  CamposFaltantesError,
  ArchivoPaaRechazadoError,
  EstadoAdendas,
  EstadoApertura,
  EstadoAudienciaRiesgos,
  Cdp,
  CondicionesMipymeConfig,
  ConflictoError,
  EstadoDocumentos,
  EstadoDocumentosActividad,
  DocumentoRequeridoConfig,
  CategoriaDocumento,
  DatosDocumentoRequerido,
  EstadoMipyme,
  EstadoComite,
  EstadoEvaluacion,
  Adjudicar,
  DeclararDesierto,
  EstadoAdjudicacion,
  EstadoDeclaratoriaDesierta,
  EstadoAudienciaAdjudicacion,
  EstadoInformeDefinitivoProceso,
  EstadoSubsanaciones,
  EstadoTraslado,
  RegistrarSubsanacion,
  TipoPiezaAudiencia,
  EstadoContratoProceso,
  DatosContrato,
  DatosFirma,
  DatosFirmas,
  DatosGarantia,
  AmparoDeGarantia,
  DatosArl,
  EstadoLegalizacion,
  EstadoSupervision,
  DatosSupervisor,
  ApoyoSupervision,
  CuentaCandidata,
  EstadoParticipacion,
  DecisionComite,
  EstadoCausalProceso,
  EstadoComiteContratacion,
  EstadoSegundaSesion,
  EstadoActaInicio,
  EstadoSuscripcionActa,
  DatosActaInicio,
  DatosReasignacion,
  EstadoSeguimiento,
  DatosSeguimiento,
  EstadoRegistroActividad,
  DatosRegistroActividad,
  EvidenciaFirmaOtp,
  EstadoPagos,
  DatosPago,
  TipoSoportePago,
  EstadoInformeFinal,
  DatosInformeFinal,
  DatosEntregable,
  EstadoLiquidacion,
  DatosLiquidacion,
  EstadoCierreFinanciero,
  EstadoArchivoExpediente,
  EstadoCierreDefinitivo,
  EstadoModificaciones,
  DatosAdicion,
  DatosAclaratorio,
  DatosOtraModificacion,
  DatosCesion,
  DatosProrroga,
  DatosReanudacion,
  DatosSuspension,
  DatosTerminacion,
  DatosAprobacionModificacion,
  DatosRespaldoAdicion,
  DatosCierreDefinitivo,
  DatosPublicacionActa,
  DatosArchivoExpediente,
  DatosCierreFinanciero,
  AlertaVencimiento,
  CambiosAviso,
  ConfiguracionAvisos,
  EventoAviso,
  ParametroAlerta,
  CorreoInstitucional,
  CambioCronogramaAdenda,
  CronogramaPorEtapas,
  CronogramaPredeterminado,
  PredeterminadoDelProceso,
  PropiaPredeterminada,
  ResumenPredeterminado,
  EstadisticasGestion,
  FiltrosEstadisticas,
  ExpedienteAuditoria,
  EstadoIncumplimiento,
  DatosIncumplimiento,
  DatosResolucion,
  DatosDecision,
  DatosCitacion,
  DatosAudienciaCelebrada,
  DatosNotificacion,
  CampoContratoPasadoConfig,
  ParaRadicarLiquidacionPasado,
  ContratoBuscadoLiquidacion,
  EstadoRegistroPresupuestal,
  DatosExpedicionRp,
  EstadoPublicacionContrato,
  DatosPublicacionContrato,
  EstadoObservaciones,
  EstadoOfertas,
  MiembroPropuesto,
  EstadoPublicacion,
  EstadoRespaldo,
  CdpDelEstudioPrevio,
  CdpAntesDeRadicar,
  UmbralesComite,
  EstudioPrevio,
  TipoPersonaDirecta,
  SolicitudRpPorCorreo,
  AvisoInicioContrato,
  Expediente,
  SimulacionFormulario,
  Cobertura,
  Matriz,
  FlujoModalidad,
  RegistrarResultado,
  CampoConfigurable,
  ActividadCatalogo,
  ActividadAplicable,
  Dependencia,
  EtapaConActividades,
  TipologiaConfigurable,
  TipoPolizaConfigurable,
  TipoAmparoConfigurable,
  GuardarTipoPoliza,
  GuardarTipoAmparo,
  GuardarTipologia,
  Modalidad,
  GuardarRegla,
  ReglaActividad,
  Persona,
  PlantillaFormato,
  PlazosPublicacion,
  ProcesoResumen,
  RevisionEstudioPrevio,
  SalariosMinimos,
  SmmlvAnual,
  AfectadosPaa,
  AfectadosPorCambioDeVigencia,
  BusquedaLineasPaa,
  CamposDelFormularioPaa,
  ComparacionPaa,
  DatosDelPaaEnEstudioPrevio,
  DecisionRevisionPaa,
  DetalleLineaPaa,
  DetalleRevisionPaa,
  OpcionesDeCreacionPaa,
  OrigenPaaDelProceso,
  RegionPaa,
  ResumenAfectadosPaa,
  ResumenVersionPaa,
  RevisionPaa,
  VersionPaa,
  DocumentoPaa,
  AccionEscalon,
  CadenaDeAprobacion,
  CandidatoAPuesto,
  DiagramaFlujo,
  AsignacionFlujo,
  SecuenciaDelPaso,
  CambioDeAplicabilidad,
  FlujoDelProceso,
  ResultadoActivacionFlujo,
  ProblemaFlujo,
  VersionFlujo,
  LaHaceConfig,
  PermisosCompletados,
  ProblemaDePuestos,
  Puesto,
  PuestosDelProceso,
  AlCorregir,
  CambioDeCorreccion,
  EscalonConfigurado,
  PapelEscalon,
  RondaDeAprobacion,
  ConfiguracionDeTramites,
  ContratoBuscado,
  ContratoModificable,
  ParaAsignarTramite,
  ReasignacionDePuesto,
  GuardarTipoModificacion,
  ParaRadicarModificacion,
  RadicarModificacion,
  TipoModificacionConfigurable,
  TramiteModificacionDetalle,
  TramiteLiquidacionDetalle,
  TramiteLiquidacionResumen,
  ProcesoPorLiquidar,
  SituacionTramiteLiquidacion,
  EvidenciaSecop,
  TramiteModificacionResumen,
  ActividadReabrible,
} from '../types';

const SERVICE_PREFIX = '/hiring/api/v1';

/**
 * Cliente propio en vez del apiClient genérico: el criterio 2 del HU depende
 * de leer el cuerpo del 422 (camposFaltantes), que un `throw new Error(status)`
 * descartaría.
 */
/**
 * El mensaje del servidor, si es uno que se le pueda mostrar a una persona.
 *
 * Los errores de validación llegan como lista. Los que el servidor no escribió
 * («Internal server error», «Cannot GET /…») llegan en inglés y no dicen nada
 * que sirva: se descartan para que salga el texto propio de cada caso.
 */
export function textoDelError(mensaje: unknown): string | null {
  const texto = Array.isArray(mensaje) ? mensaje.filter(Boolean).join('. ') : typeof mensaje === 'string' ? mensaje.trim() : '';
  if (!texto) return null;
  if (/file too large/i.test(texto)) return 'El archivo es demasiado grande para subirlo';
  if (/^(internal server error|cannot (get|post|put|patch|delete) |bad request|not found|forbidden|unauthorized|bad gateway|service unavailable|gateway timeout|payload too large|unprocessable entity)/i.test(texto)) {
    return null;
  }
  return texto;
}

/**
 * La decisión de un escalón en un trámite: JSON, o multipart si lleva los
 * soportes de la devolución o de la negativa (163).
 */
/**
 * Dar por recibida la notificación de un contrato pasado: JSON, o multipart si
 * lleva evidencias de lo tramitado por fuera (opcionales).
 */
function cuerpoDeRecibido(nota: string | undefined, evidencias: File[]): string | FormData {
  if (!evidencias.length) return JSON.stringify({ nota });
  const cuerpo = new FormData();
  if (nota) cuerpo.append('nota', nota);
  evidencias.forEach((archivo) => cuerpo.append('files', archivo));
  return cuerpo;
}

function cuerpoDeDecision(
  accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR',
  observaciones: string | undefined,
  devolverA: number | null | undefined,
  soportes: File[],
): string | FormData {
  if (!soportes.length) return JSON.stringify({ accion, observaciones, devolverA: devolverA ?? undefined });
  const cuerpo = new FormData();
  cuerpo.append('accion', accion);
  if (observaciones) cuerpo.append('observaciones', observaciones);
  if (devolverA != null) cuerpo.append('devolverA', String(devolverA));
  soportes.forEach((archivo) => cuerpo.append('files', archivo));
  return cuerpo;
}

async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getApiGatewayBaseUrl()}${SERVICE_PREFIX}${ruta}`, {
      credentials: 'include',
      headers: init?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      ...init,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new Error('No se pudo conectar con el servidor: revisa tu conexión a internet e inténtalo de nuevo');
  }

  if (res.ok) {
    const texto = await res.text();
    return (texto ? JSON.parse(texto) : {}) as T;
  }

  let cuerpo: any = {};
  try {
    cuerpo = await res.json();
  } catch {
    /* respuesta sin cuerpo JSON */
  }

  if (res.status === 422 && Array.isArray(cuerpo?.camposFaltantes)) {
    throw new CamposFaltantesError(
      cuerpo.camposFaltantes,
      cuerpo.documentoFaltante === true,
      cuerpo.message,
      Array.isArray(cuerpo.documentosDeLaLista) ? cuerpo.documentosDeLaLista : [],
    );
  }
  const mensaje = textoDelError(cuerpo?.message);
  if (res.status === 400 && Array.isArray(cuerpo?.hallazgos)) {
    throw new ArchivoPaaRechazadoError(
      textoDelError(cuerpo.motivo) ?? mensaje ?? 'El archivo no se pudo cargar',
      cuerpo.hallazgos,
      Array.isArray(cuerpo.advertencias) ? cuerpo.advertencias : [],
    );
  }
  if (res.status === 409) {
    throw new ConflictoError(
      mensaje ?? 'Alguien más cambió esto mientras lo tenías abierto: recarga la página e inténtalo de nuevo',
    );
  }
  if (res.status === 401) {
    throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
  }
  if (res.status === 403) {
    throw new Error(mensaje ?? 'No tienes permiso para hacer esta acción');
  }
  if (res.status === 413) {
    throw new Error('El archivo es demasiado grande para subirlo');
  }
  // Un 5xx no trae nada que la persona pueda corregir: se dice qué pasó y qué hacer.
  if (res.status >= 500) {
    throw new Error(
      'El servicio de Contratación tuvo un problema y no pudo completar la acción. Inténtalo de nuevo en unos minutos; si sigue igual, avisa a soporte',
    );
  }
  if (res.status === 404) {
    throw new Error(mensaje ?? 'No se encontró lo que buscabas: puede que ya no exista. Recarga la página');
  }

  throw new Error(mensaje ?? 'No se pudo completar la acción: revisa los datos e inténtalo de nuevo');
}

/** Un error de una parte que vale la pena reintentar: la red, el servidor o una parte cortada. */
export class ParteFallidaError extends Error {
  constructor(
    mensaje: string,
    readonly reintentable: boolean,
  ) {
    super(mensaje);
    this.name = 'ParteFallidaError';
  }
}

/**
 * Una parte de una carga, por `XMLHttpRequest` y no por `fetch` (BUG-004).
 *
 * `fetch` no avisa cuánto lleva enviado, y la barra de carga necesita moverse
 * dentro de cada parte de 5 MB, no a saltos de una parte entera.
 */
export function subirParte(
  ruta: string,
  parte: Blob,
  onEnviado: (bytes: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `${getApiGatewayBaseUrl()}${SERVICE_PREFIX}${ruta}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => onEnviado(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let mensaje: string | null = null;
      try {
        mensaje = textoDelError(JSON.parse(xhr.responseText)?.message);
      } catch {
        /* sin cuerpo JSON */
      }
      if (xhr.status === 401) return reject(new ParteFallidaError('Tu sesión expiró. Vuelve a iniciar sesión.', false));
      const reintentable =
        xhr.status >= 500 || xhr.status === 408 || xhr.status === 429 || /incompleta/i.test(mensaje ?? '');
      reject(new ParteFallidaError(mensaje ?? `La parte no se pudo subir (error ${xhr.status})`, reintentable));
    };
    xhr.onerror = () => reject(new ParteFallidaError('Se perdió la conexión mientras subía el archivo', true));
    xhr.ontimeout = () => reject(new ParteFallidaError('El servidor tardó demasiado en recibir el archivo', true));
    xhr.onabort = () => reject(new DOMException('Carga cancelada', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    // Una parte de 5 MB que no termina en dos minutos está colgada: se corta y se reintenta.
    xhr.timeout = 120_000;

    const cuerpo = new FormData();
    cuerpo.append('parte', parte, 'parte');
    xhr.send(cuerpo);
  });
}

/**
 * La ruta del archivo en el gateway, sin decir todavía qué se hace con él.
 *
 * Lo que llega no tiene una sola forma: la columna guarda `/files/<archivo>`
 * donde escribió la biblioteca de formatos y `hiring/files/<archivo>` donde
 * escribieron los paneles, y solo unos pocos servicios la rearman antes de
 * responder. Concatenar la segunda daría `/hiring/api/v1hiring/files/…`, un
 * 404 que el usuario no puede distinguir de un documento borrado.
 */
function archivo(descargaUrl: string): string {
  const nombre = descargaUrl.split('/').pop() ?? '';
  return `${getApiGatewayBaseUrl()}${SERVICE_PREFIX}/files/${nombre}`;
}

/**
 * El cuerpo multipart de una acción que va con su documento.
 *
 * Se omite lo vacío en vez de mandar la cadena: en `FormData` todo viaja como
 * texto, y un campo opcional enviado en blanco llega al servidor como `''` y
 * no como ausente, que es lo que la validación espera.
 */
function conArchivo<T extends object>(datos: T, archivo: File | null): FormData {
  const cuerpo = new FormData();
  // Sin archivo cuando es opcional, como el acta del comité (113).
  if (archivo) cuerpo.append('file', archivo);

  for (const [clave, valor] of Object.entries(datos as Record<string, unknown>)) {
    if (valor !== undefined && valor !== null && valor !== '') {
      cuerpo.append(clave, String(valor));
    }
  }

  return cuerpo;
}

/**
 * Los filtros del reporte como cadena de consulta (EFDS-1189).
 *
 * Los omite cuando no hay nada que filtrar en vez de mandarlos vacíos: el
 * backend trata `vigencia=` como «todas», pero una URL con parámetros vacíos se
 * ve como si algo hubiera fallado, y esta misma cadena va en el enlace de
 * descarga que el usuario tiene a la vista.
 */
function consultaEstadisticas(filtros: Partial<FiltrosEstadisticas>): string {
  const partes = new URLSearchParams();
  if (filtros.vigencia) partes.set('vigencia', String(filtros.vigencia));
  if (filtros.modalidad) partes.set('modalidad', filtros.modalidad);
  if (filtros.tipologia) partes.set('tipologia', filtros.tipologia);

  const consulta = partes.toString();
  return consulta ? `?${consulta}` : '';
}

/** Los archivos del informe preliminar con su dimensión, en el mismo orden (EFDS-1157). */
function cuerpoDelInforme(datos: RegistrarResultado, informe: File[]) {
  const cuerpo = new FormData();
  informe.forEach((archivo) => cuerpo.append('files', archivo));
  if (datos.dimensiones?.length) cuerpo.append('dimensiones', JSON.stringify(datos.dimensiones));
  if (datos.observacion?.trim()) cuerpo.append('observacion', datos.observacion.trim());
  if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));
  return cuerpo;
}


/** De qué pliego son las observaciones: la 5.6 o la 5.12.1 (138). */
export type RutaObservaciones = 'observaciones' | 'observaciones-definitivo';

export const contratacionService = {
  listarProcesos: () => pedir<ProcesoResumen[]>('/procesos'),

  /** Catálogo para el selector; se consulta antes de crear el proceso. */
  modalidades: () => pedir<Modalidad[]>('/modalidades'),

  /** Personas para los selectores; el termino filtra por nombre. */
  personas: (q = '', dependencia = '', cargo = '') =>
    pedir<Persona[]>(
      `/personas?q=${encodeURIComponent(q)}` +
        (dependencia ? `&dependencia=${encodeURIComponent(dependencia)}` : '') +
        (cargo ? `&cargo=${encodeURIComponent(cargo)}` : ''),
    ),

  /** El nombre de cada cuenta a partir de su correo; ver `NombrePersona`. */
  personasPorCorreo: (correos: string[]) =>
    pedir<{ correo: string; nombre: string }[]>(
      `/personas/por-correo?correos=${encodeURIComponent(correos.join(','))}`,
    ),

  // ------------------------------------------------------ etapa 4 · CDP ----

  /** Actividades de una etapa con su estado; alimenta el riel. */
  actividades: (procesoId: string, etapa?: number) =>
    pedir<ActividadProceso[]>(
      `/procesos/${procesoId}/actividades${etapa ? `?etapa=${etapa}` : ''}`,
    ),

  respaldoCdp: (procesoId: string) => pedir<EstadoRespaldo>(`/procesos/${procesoId}/cdp`),

  /**
   * Actividad 4.2: el área carga el CDP que la Financiera expidió por fuera.
   *
   * Desde la 103 el aplicativo no tramita el CDP, solo lo carga. El backend lo
   * hace en una transacción para que no quede un certificado sin soporte ni un
   * soporte sin certificado.
   */
  cargarCdp: (
    procesoId: string,
    datos: {
      rubro: string;
      numero: string;
      valor: number;
      fechaExpedicion: string;
      /** Solo si el prefijo del rubro no es C ni A (AJU-004). */
      tipoRubro?: string;
      justificacionTipoRubro?: string;
      firma?: EvidenciaFirmaOtp;
      /** En falso queda cargado sin enviar la 4.2, para agregar otros (152). */
      enviar?: boolean;
    },
    archivo: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);
    cuerpo.append('rubro', datos.rubro);
    cuerpo.append('numero', datos.numero);
    cuerpo.append('valor', String(datos.valor));
    cuerpo.append('fechaExpedicion', datos.fechaExpedicion);
    if (datos.tipoRubro) cuerpo.append('tipoRubro', datos.tipoRubro);
    if (datos.justificacionTipoRubro) cuerpo.append('justificacionTipoRubro', datos.justificacionTipoRubro);
    if (datos.enviar !== undefined) cuerpo.append('enviar', String(datos.enviar));
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));
    return pedir<Cdp>(`/procesos/${procesoId}/cdp/cargue`, { method: 'POST', body: cuerpo });
  },

  /**
   * Corrige uno de los CDP de la 4.2 abierta (BUG-001, 152). El certificado es
   * opcional; con `enviar` en falso no vuelve a enviar la 4.2.
   */
  corregirCdp: (
    procesoId: string,
    cdpId: string,
    datos: {
      rubro: string;
      numero: string;
      valor: number;
      fechaExpedicion: string;
      /** Solo si el prefijo del rubro no es C ni A (AJU-004). */
      tipoRubro?: string;
      justificacionTipoRubro?: string;
      firma?: EvidenciaFirmaOtp;
      enviar?: boolean;
    },
    archivo: File | null,
  ) => {
    const cuerpo = new FormData();
    if (archivo) cuerpo.append('file', archivo);
    cuerpo.append('rubro', datos.rubro);
    cuerpo.append('numero', datos.numero);
    cuerpo.append('valor', String(datos.valor));
    cuerpo.append('fechaExpedicion', datos.fechaExpedicion);
    if (datos.tipoRubro) cuerpo.append('tipoRubro', datos.tipoRubro);
    if (datos.justificacionTipoRubro) cuerpo.append('justificacionTipoRubro', datos.justificacionTipoRubro);
    if (datos.enviar !== undefined) cuerpo.append('enviar', String(datos.enviar));
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));
    return pedir<Cdp>(`/procesos/${procesoId}/cdp/cargue/${cdpId}`, { method: 'PUT', body: cuerpo });
  },

  /** Quita uno de los CDP de la 4.2 abierta (152). */
  quitarCdp: (procesoId: string, cdpId: string, motivo?: string) =>
    pedir<EstadoRespaldo>(`/procesos/${procesoId}/cdp/cargue/${cdpId}/retiro`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** Envía la 4.2 con los CDP que ya se cargaron (152). */
  enviarCargueCdp: (procesoId: string, firma?: EvidenciaFirmaOtp) =>
    pedir<EstadoRespaldo>(`/procesos/${procesoId}/cdp/envio`, {
      method: 'POST',
      body: JSON.stringify({ firma }),
    }),

  // ---------------------------------- el CDP desde el estudio previo (100) --

  cdpDelEstudioPrevio: (procesoId: string) =>
    pedir<CdpDelEstudioPrevio>(`/procesos/${procesoId}/estudio-previo/cdp`),

  /**
   * Carga un CDP desde el estudio previo, o corrige el de `cdpId` (152). El
   * soporte es obligatorio al cargarlo.
   */
  registrarCdpDesdeElEstudioPrevio: (
    procesoId: string,
    datos: {
      numero: string;
      valor: number;
      rubro: string;
      fechaExpedicion: string;
      cdpId?: string;
      tipoRubro?: string;
      justificacionTipoRubro?: string;
    },
    archivo: File | null,
  ) => {
    const cuerpo = new FormData();
    if (archivo) cuerpo.append('file', archivo);
    if (datos.cdpId) cuerpo.append('cdpId', datos.cdpId);
    cuerpo.append('numero', datos.numero);
    cuerpo.append('valor', String(datos.valor));
    cuerpo.append('rubro', datos.rubro);
    cuerpo.append('fechaExpedicion', datos.fechaExpedicion);
    if (datos.tipoRubro) cuerpo.append('tipoRubro', datos.tipoRubro);
    if (datos.justificacionTipoRubro) cuerpo.append('justificacionTipoRubro', datos.justificacionTipoRubro);
    return pedir<CdpDelEstudioPrevio>(`/procesos/${procesoId}/estudio-previo/cdp/registro`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  retirarCdpDesdeElEstudioPrevio: (procesoId: string, cdpId: string, motivo?: string) =>
    pedir<CdpDelEstudioPrevio>(`/procesos/${procesoId}/estudio-previo/cdp/retiro`, {
      method: 'POST',
      body: JSON.stringify({ motivo, cdpId }),
    }),

  cdpAntesDeRadicar: () => pedir<CdpAntesDeRadicar[]>('/configuracion/cdp-antes-de-radicar'),

  /** Las modalidades con umbral propio para el comité; la cuantía general va en los parámetros. */
  umbralesComite: () => pedir<UmbralesComite>('/configuracion/umbrales-comite'),

  guardarCdpAntesDeRadicar: (
    modalidad: string,
    datos: { obligatorio: boolean; fundamento?: string; confirmado?: boolean },
  ) =>
    pedir<CdpAntesDeRadicar>(`/configuracion/cdp-antes-de-radicar/${encodeURIComponent(modalidad)}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /** Soporte de un CDP que quedó cargado sin él. */
  adjuntarCdp: (procesoId: string, archivo: File, cdpId?: string) => {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);
    if (cdpId) cuerpo.append('cdpId', cdpId);
    return pedir<Cdp>(`/procesos/${procesoId}/cdp/documento`, { method: 'POST', body: cuerpo });
  },

  // -------------------------------- etapa 5 · adendas del proceso (5.13) -----

  /** Adendas del proceso, con su estado y si se pueden emitir nuevas. */
  adendas: (procesoId: string) => pedir<EstadoAdendas>(`/procesos/${procesoId}/adendas`),

  /**
   * Emite una adenda con su documento firmado.
   *
   * Emitir no publica: la adenda queda registrada con su consecutivo, pero no
   * produce efectos —ni mueve el cronograma— hasta que se publique.
   */
  emitirAdenda: (
    procesoId: string,
    datos: {
      tipo: 'FONDO' | 'CRONOGRAMA';
      objeto: string;
      vencimientoNuevo?: string;
      /** HH:MM del nuevo cierre de ofertas; sin ella se conserva la del cronograma. */
      horaNueva?: string;
      /** Otras fechas del cronograma de la 5.2 que mueve; se aplican al publicarla (139). */
      cambiosCronograma?: CambioCronogramaAdenda[];
    },
    documento: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', documento);
    cuerpo.append('tipo', datos.tipo);
    cuerpo.append('objeto', datos.objeto);
    if (datos.vencimientoNuevo) cuerpo.append('vencimientoNuevo', datos.vencimientoNuevo);
    if (datos.horaNueva) cuerpo.append('horaNueva', datos.horaNueva);
    if (datos.cambiosCronograma?.length) {
      cuerpo.append('cambiosCronograma', JSON.stringify(datos.cambiosCronograma));
    }

    return pedir<EstadoAdendas>(`/procesos/${procesoId}/adendas`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Publica una adenda emitida; si es de cronograma, aquí se mueve el plazo. */
  publicarAdenda: (
    procesoId: string,
    adendaId: string,
    fechaPublicacion: string,
    evidencia: File,
    firma?: EvidenciaFirmaOtp,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    cuerpo.append('fechaPublicacion', fechaPublicacion);
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoAdendas>(`/procesos/${procesoId}/adendas/${adendaId}/publicar`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Anula una adenda emitida por error; una publicada ya no se puede anular. */
  anularAdenda: (procesoId: string, adendaId: string, motivo: string, firma?: EvidenciaFirmaOtp) =>
    pedir<EstadoAdendas>(`/procesos/${procesoId}/adendas/${adendaId}/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo, firma }),
    }),

  // ------------------------ etapa 6 · recepción de ofertas (6.1) ------------

  /** Estado de la recepción: el plazo, si sigue abierta y qué ofertas van. */
  ofertas: (procesoId: string) => pedir<EstadoOfertas>(`/procesos/${procesoId}/ofertas`),

  /**
   * Fija o corrige el vencimiento del plazo.
   *
   * Hace falta cuando la modalidad no tiene plazo parametrizado, y cuando el
   * cronograma cierra a una hora distinta del final del día que calcula la
   * plataforma. Se manda en ISO con zona para que no dependa del navegador.
   */
  fijarPlazoOfertas: (procesoId: string, vencimiento: string) =>
    pedir<EstadoOfertas>(`/procesos/${procesoId}/ofertas/plazo`, {
      method: 'PUT',
      body: JSON.stringify({ vencimiento }),
    }),

  /** Registra una oferta recibida en ventanilla, con su soporte. */
  registrarOferente: (
    procesoId: string,
    datos: {
      nombre: string;
      identificacion: string;
      fechaRadicacion: string;
      valorOfertado?: number;
    },
    /** El archivo, o el id de la carga por partes que ya lo subió (BUG-004). */
    soporte: File | { cargaId: string },
  ) => {
    const cuerpo = new FormData();
    if (soporte instanceof File) cuerpo.append('file', soporte);
    else cuerpo.append('cargaId', soporte.cargaId);
    cuerpo.append('nombre', datos.nombre);
    cuerpo.append('identificacion', datos.identificacion);
    cuerpo.append('fechaRadicacion', datos.fechaRadicacion);
    // Solo si viene: enviarlo vacío haría que el DTO lo leyera como 0, y una
    // oferta de cero pesos entraría al cálculo económico como la más barata.
    if (datos.valorOfertado != null) cuerpo.append('valorOfertado', String(datos.valorOfertado));

    return pedir<EstadoOfertas>(`/procesos/${procesoId}/ofertas`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ------------------------------------------ cargas por partes (BUG-004) --

  iniciarCarga: (procesoId: string, numeral: string, archivo: File) =>
    pedir<{ id: string; partes: number; tamanoParte: number }>(
      `/procesos/${procesoId}/actividades/${numeral}/cargas`,
      {
        method: 'POST',
        body: JSON.stringify({ nombre: archivo.name, tipo: archivo.type, tamano: archivo.size }),
      },
    ),

  rutaDeParte: (procesoId: string, numeral: string, cargaId: string, n: number) =>
    `/procesos/${procesoId}/actividades/${numeral}/cargas/${cargaId}/partes/${n}`,

  completarCarga: (procesoId: string, numeral: string, cargaId: string) =>
    pedir<{ id: string; nombre: string; tamano: number; archivos: number | null }>(
      `/procesos/${procesoId}/actividades/${numeral}/cargas/${cargaId}/completar`,
      { method: 'POST' },
    ),

  cancelarCarga: (procesoId: string, numeral: string, cargaId: string) =>
    pedir<{ cancelada: boolean }>(`/procesos/${procesoId}/actividades/${numeral}/cargas/${cargaId}`, {
      method: 'DELETE',
    }),

  /** Retira una oferta registrada por error; solo antes del cierre. */
  retirarOferente: (procesoId: string, oferenteId: string) =>
    pedir<EstadoOfertas>(`/procesos/${procesoId}/ofertas/${oferenteId}`, { method: 'DELETE' }),

  /** Cierra la recepción al vencimiento y con ello publica la lista. */
  /** Sin ofertas exige la justificación (AJU-008); con ofertas no hace falta. */
  cerrarRecepcion: (procesoId: string, justificacion?: string) =>
    pedir<EstadoOfertas>(`/procesos/${procesoId}/ofertas/cerrar`, {
      method: 'POST',
      body: JSON.stringify(justificacion ? { justificacion } : {}),
    }),

  // -------------------------- etapa 6 · comité evaluador (6.2) --------------

  /** Comité del proceso, sus miembros y si quien consulta evalúa en él. */
  comite: (procesoId: string) => pedir<EstadoComite>(`/procesos/${procesoId}/comite`),

  /**
   * Designa el comité con su memorando.
   *
   * Los miembros van como JSON dentro del multipart: la petición lleva también
   * el memorando, y `FormData` no transporta arreglos de objetos.
   */
  designarComite: (
    procesoId: string,
    datos: { fechaDesignacion?: string; miembros: MiembroPropuesto[]; firma?: EvidenciaFirmaOtp },
    memorando: File | null,
  ) => {
    const cuerpo = new FormData();
    // El memorando puede llegar después (EFDS-1156): sin él tampoco va su fecha.
    if (memorando) {
      cuerpo.append('file', memorando);
      if (datos.fechaDesignacion) cuerpo.append('fechaDesignacion', datos.fechaDesignacion);
    }
    cuerpo.append('miembros', JSON.stringify(datos.miembros));
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoComite>(`/procesos/${procesoId}/comite`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Revoca la designación vigente; la anterior se conserva en el expediente. */
  /** Carga el memorando del comité que se designó sin él. */
  cargarMemorandoComite: (procesoId: string, fechaDesignacion: string, memorando: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', memorando);
    cuerpo.append('fechaDesignacion', fechaDesignacion);

    return pedir<EstadoComite>(`/procesos/${procesoId}/comite/memorando`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  revocarComite: (procesoId: string, motivo: string) =>
    pedir<EstadoComite>(`/procesos/${procesoId}/comite/revocar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // -------------------------- etapa 8 · contrato electrónico (8.1) ----------

  /** Contrato del proceso, las tipologías y los formatos del SIG. */
  contrato: (procesoId: string) =>
    pedir<EstadoContratoProceso>(`/procesos/${procesoId}/contrato`),

  /**
   * Genera el contrato con la minuta ya diligenciada.
   *
   * Los datos van sueltos en el multipart y no como JSON: son campos planos, y
   * `FormData` los transporta sin necesidad de serializarlos.
   */
  generarContrato: (procesoId: string, datos: DatosContrato, minuta: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', minuta);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoContratoProceso>(`/procesos/${procesoId}/contrato`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Registra la aceptación del proponente, con su nombre. */
  aceptarContrato: (
    procesoId: string,
    aceptadoPor: string,
    observacion?: string,
    firma?: EvidenciaFirmaOtp,
  ) =>
    pedir<EstadoContratoProceso>(`/procesos/${procesoId}/contrato/aceptar`, {
      method: 'POST',
      body: JSON.stringify({ aceptadoPor, observacion, firma }),
    }),

  /**
   * Registra la firma de una de las partes, con su evidencia (EFDS-1162).
   *
   * Con la segunda firma el contrato queda perfeccionado; eso lo decide el
   * servidor al comprobar que ya están las dos, no la pantalla.
   */
  firmarContrato: (
    procesoId: string,
    datos: DatosFirma,
    evidencia: File,
    firma?: EvidenciaFirmaOtp,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    // La segunda firma cierra la 8.1: es la que lleva el OTP si se exige.
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoContratoProceso>(`/procesos/${procesoId}/contrato/firmar`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Registra una o las dos firmas con una sola evidencia (AJU-001). */
  firmarContratoVarias: (
    procesoId: string,
    datos: DatosFirmas,
    evidencia: File,
    firma?: EvidenciaFirmaOtp,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoContratoProceso>(`/procesos/${procesoId}/contrato/firmar-varias`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Registra que el proponente no acepta; la minuta queda en el expediente. */
  rechazarContrato: (procesoId: string, rechazadoPor: string, motivo: string) =>
    pedir<EstadoContratoProceso>(`/procesos/${procesoId}/contrato/rechazar`, {
      method: 'POST',
      body: JSON.stringify({ rechazadoPor, motivo }),
    }),

  // -------------------- etapa 8 · pólizas, garantías y ARL (8.4/8.5) --------

  /** Garantías con sus amparos, la ARL y qué falta para legalizar. */
  legalizacion: (procesoId: string) =>
    pedir<EstadoLegalizacion>(`/procesos/${procesoId}/legalizacion`),

  /**
   * Carga una póliza con sus amparos desglosados.
   *
   * Los amparos van como JSON dentro del multipart: la petición lleva también
   * la póliza, y `FormData` no transporta arreglos de objetos.
   */
  cargarGarantia: (procesoId: string, datos: DatosGarantia, poliza: File, evidencia: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', poliza);
    cuerpo.append('evidencia', evidencia);
    cuerpo.append('aseguradora', datos.aseguradora);
    cuerpo.append('numeroPoliza', datos.numeroPoliza);
    cuerpo.append('tipoPoliza', datos.tipoPoliza);
    cuerpo.append('amparos', JSON.stringify(datos.amparos));
    cuerpo.append('fechaAprobacionSecop', datos.fechaAprobacionSecop);

    return pedir<EstadoLegalizacion>(`/procesos/${procesoId}/legalizacion/garantias`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Aprueba una póliza; con todas aprobadas el contrato queda legalizado.
   *
   * Con cuerpo vacío explícito: el gateway trata mal los POST sin body.
   */
  aprobarGarantia: (procesoId: string, garantiaId: string, firma?: EvidenciaFirmaOtp) =>
    pedir<EstadoLegalizacion>(
      `/procesos/${procesoId}/legalizacion/garantias/${garantiaId}/aprobar`,
      { method: 'POST', body: JSON.stringify({ firma }) },
    ),

  /** Un amparo más para una póliza ya registrada (revisión de QA de EFDS-1164). */
  agregarAmparo: (procesoId: string, garantiaId: string, amparo: AmparoDeGarantia) =>
    pedir<EstadoLegalizacion>(
      `/procesos/${procesoId}/legalizacion/garantias/${garantiaId}/amparos`,
      { method: 'POST', body: JSON.stringify(amparo) },
    ),

  /** Devuelve una póliza con el motivo; después se carga la corregida. */
  rechazarGarantia: (procesoId: string, garantiaId: string, motivo: string) =>
    pedir<EstadoLegalizacion>(
      `/procesos/${procesoId}/legalizacion/garantias/${garantiaId}/rechazar`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  /** Registra la afiliación a la ARL, obligatoria para persona natural. */
  registrarArl: (procesoId: string, datos: DatosArl, soporte: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', soporte);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoLegalizacion>(`/procesos/${procesoId}/legalizacion/arl`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ---------------------- etapa 8 · publicación del contrato (8.8) ----------

  /** Dónde se publicó el contrato, si llegó a tiempo y qué falta. */
  publicacionContrato: (procesoId: string) =>
    pedir<EstadoPublicacionContrato>(`/procesos/${procesoId}/publicacion-contrato`),

  /** Registra la publicación con su evidencia. */
  publicarContrato: (
    procesoId: string,
    datos: DatosPublicacionContrato,
    evidencia: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoPublicacionContrato>(`/procesos/${procesoId}/publicacion-contrato`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ---------------------- etapa 8 · registro presupuestal (8.3) -------------

  /** En qué punto va el RP del contrato y si el monto alcanza a cubrirlo. */
  registroPresupuestal: (procesoId: string) =>
    pedir<EstadoRegistroPresupuestal>(`/procesos/${procesoId}/registro-presupuestal`),

  /**
   * Carga el RP ya expedido por la Dirección Financiera, con su PDF (revisión
   * de QA de EFDS-1163): ya no se solicita ni se verifica en la plataforma.
   */
  cargarRp: (procesoId: string, datos: DatosExpedicionRp, soporte: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', soporte);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoRegistroPresupuestal>(
      `/procesos/${procesoId}/registro-presupuestal/cargue`,
      { method: 'POST', body: cuerpo },
    );
  },

  /**
   * Envía la solicitud del RP a Presupuesto por correo (lote QA #8, MEJ-021).
   * Los `adjuntos` nuevos quedan en el expediente como documentos de la 8.3.
   */
  solicitarRpPorCorreo: (procesoId: string, datos: SolicitudRpPorCorreo, adjuntos: File[]) => {
    const cuerpo = new FormData();
    cuerpo.append('para', datos.para);
    cuerpo.append('mensaje', datos.mensaje);
    cuerpo.append('documentoIds', JSON.stringify(datos.documentoIds));
    adjuntos.forEach((a) => cuerpo.append('adjuntos', a));
    return pedir<EstadoRegistroPresupuestal>(
      `/procesos/${procesoId}/registro-presupuestal/solicitud-por-correo`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Avisa al publicador y al contratista la fecha de inicio (lote QA #8, MEJ-022). */
  avisarInicioContrato: (procesoId: string, datos: AvisoInicioContrato) =>
    pedir<EstadoRegistroPresupuestal>(`/procesos/${procesoId}/registro-presupuestal/aviso-de-inicio`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  // ---------------- causal de contratación · 3.6 (3.5.1 de la matriz) -------

  /**
   * La causal del proceso y las que puede tener.
   *
   * El catálogo viene en la misma respuesta y ya filtrado por la modalidad
   * —que es el «filtro según la modalidad» de la matriz—: pedirlo aparte
   * obligaría a la pantalla a saber cuál es la modalidad ratificada y a
   * filtrarlo ella, que es justo donde se cuela ofrecer una causal ajena.
   */
  causalDelProceso: (procesoId: string) =>
    pedir<EstadoCausalProceso>(`/procesos/${procesoId}/causal`),

  /** El abogado del proceso la elige, o rectifica la que eligió. */
  elegirCausal: (
    procesoId: string,
    causal: string,
    sustento?: string,
    firma?: EvidenciaFirmaOtp,
  ) =>
    pedir<EstadoCausalProceso>(`/procesos/${procesoId}/causal`, {
      method: 'PUT',
      body: JSON.stringify({ causal, sustento, firma }),
    }),

  // --------------- comité de contratación · 3.7 (3.6 de la matriz) ----------

  /**
   * Si el proceso pasa por comité y qué decidió.
   *
   * El umbral de cuantía viaja entero —cifra, fundamento y salario aplicado—
   * porque un «no pasa por comité» sin decir contra qué se comparó es una
   * decisión que nadie puede revisar.
   */
  comiteContratacion: (procesoId: string) =>
    pedir<EstadoComiteContratacion>(`/procesos/${procesoId}/comite-contratacion`),

  /** Transcribe una sesión; el acta puede llegar después (113). */
  registrarSesionComite: (
    procesoId: string,
    datos: {
      fecha: string;
      decision: DecisionComite;
      condiciones?: string;
      observaciones?: string;
      /**
       * Qué actividades anteriores ya cerradas se reabren con esta sesión
       * (EFDS-2068): obligatorio al observar, opcional al aprobar.
       */
      numeralesReabrir?: string[];
      firma?: EvidenciaFirmaOtp;
    },
    acta: File | null,
  ) =>
    pedir<EstadoComiteContratacion>(`/procesos/${procesoId}/comite-contratacion/sesiones`, {
      method: 'POST',
      // `conArchivo` hace `String(valor)` de cada campo, y eso volvería la
      // firma «[object Object]» y los numerales «3.1,3.2»: los dos se mandan
      // ya convertidos a JSON, que es como los lee el DTO.
      body: conArchivo(
        {
          ...datos,
          numeralesReabrir: datos.numeralesReabrir?.length
            ? JSON.stringify(datos.numeralesReabrir)
            : undefined,
          firma: datos.firma ? JSON.stringify(datos.firma) : undefined,
        },
        acta,
      ),
    }),

  /**
   * Carga el acta de una sesión ya registrada, de la 3.7 o de la 5.6.1 (113):
   * el acta tarda hasta diez días y no frena el proceso.
   */
  cargarActaComite: (procesoId: string, sesionId: string, acta: File) =>
    pedir<{ cargada: boolean; numeral: string }>(
      `/procesos/${procesoId}/comite-contratacion/sesiones/${sesionId}/acta`,
      { method: 'POST', body: conArchivo({}, acta) },
    ),

  // ------------- pliego definitivo y segunda sesión del comité · 5.6.1 (113) --

  segundaSesionComite: (procesoId: string) =>
    pedir<EstadoSegundaSesion>(`/procesos/${procesoId}/segunda-sesion-comite`),

  /** Sube la versión definitiva de un documento de la 5.1; la anterior queda en el historial. */
  versionDefinitiva: (procesoId: string, codigo: string, archivo: File) =>
    pedir<EstadoSegundaSesion>(
      `/procesos/${procesoId}/segunda-sesion-comite/documentos/${encodeURIComponent(codigo)}`,
      { method: 'POST', body: conArchivo({}, archivo) },
    ),

  /** Lleva tal cual al pliego definitivo un documento del estudio previo (AJU-007). */
  incorporarDelEstudioPrevio: (procesoId: string, codigo: string) =>
    pedir<EstadoSegundaSesion>(
      `/procesos/${procesoId}/segunda-sesion-comite/estudio-previo/${encodeURIComponent(codigo)}/incorporar`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  /** Versión nueva de un documento del estudio previo, enlazada al original (AJU-007). */
  versionDelEstudioPrevio: (procesoId: string, codigo: string, archivo: File, observacion: string) =>
    pedir<EstadoSegundaSesion>(
      `/procesos/${procesoId}/segunda-sesion-comite/estudio-previo/${encodeURIComponent(codigo)}/version`,
      { method: 'POST', body: conArchivo({ observacion }, archivo) },
    ),

  /** Saca del pliego definitivo un documento del estudio previo; queda en el historial. */
  quitarDelEstudioPrevio: (procesoId: string, codigo: string) =>
    pedir<EstadoSegundaSesion>(
      `/procesos/${procesoId}/segunda-sesion-comite/estudio-previo/${encodeURIComponent(codigo)}/quitar`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  /** Envía el pliego definitivo a su cadena: lo hace quien ocupa el puesto de la 5.6.1. */
  enviarPliegoDefinitivo: (procesoId: string) =>
    pedir<EstadoSegundaSesion>(`/procesos/${procesoId}/segunda-sesion-comite/enviar`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  retirarPliegoDefinitivo: (procesoId: string) =>
    pedir<EstadoSegundaSesion>(`/procesos/${procesoId}/segunda-sesion-comite/retirar`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  registrarSegundaSesion: (
    procesoId: string,
    datos: {
      fecha: string;
      decision: DecisionComite;
      condiciones?: string;
      observaciones?: string;
      firma?: EvidenciaFirmaOtp;
    },
    acta: File | null,
  ) =>
    pedir<EstadoSegundaSesion>(`/procesos/${procesoId}/segunda-sesion-comite/sesiones`, {
      method: 'POST',
      body: conArchivo({ ...datos, firma: datos.firma ? JSON.stringify(datos.firma) : undefined }, acta),
    }),

  /** Da por atendidos los ajustes a los que el Comité sujetó su recomendación (155). */
  atenderAjustesComite: (procesoId: string, nota?: string) =>
    pedir<EstadoComiteContratacion>(`/procesos/${procesoId}/comite-contratacion/ajustes-atendidos`, {
      method: 'POST',
      body: JSON.stringify({ nota }),
    }),

  /** Deja constancia de que el proceso no pasó por comité, por cuantía. */
  comiteNoVa: (procesoId: string) =>
    pedir<EstadoComiteContratacion>(`/procesos/${procesoId}/comite-contratacion/no-va`, {
      method: 'POST',
    }),

  // ------------------- quién está en el proceso · 3.3 (EFDS-1183) -----------

  /** Quién lo tomó y quiénes estuvieron antes. */
  participacion: (procesoId: string) =>
    pedir<EstadoParticipacion>(`/procesos/${procesoId}/participacion`),

  /**
   * Actividad 3.3: toma el proceso de la bandeja.
   *
   * Nadie lo entrega: el primero que llega se lo queda. Si otro lo tomó antes,
   * responde 409 diciendo quién.
   */
  tomarProceso: (procesoId: string) =>
    pedir<EstadoParticipacion>(`/procesos/${procesoId}/participacion/tomar`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  /**
   * Quien tomó el proceso le devuelve el estudio previo al área con
   * observaciones, sin pasarlo a los abogados. Solo mientras está en revisión.
   */
  devolverDesdeLaRadicacion: (procesoId: string, observaciones: string) =>
    pedir<{ estado: string }>(`/procesos/${procesoId}/estudio-previo/devolver-desde-la-radicacion`, {
      method: 'POST',
      body: JSON.stringify({ observaciones }),
    }),

  // -------------------------------------- puestos del proceso (109) ------

  /** Los puestos del proceso, quién ocupa cada uno y qué le impide actuar. */
  puestosDelProceso: (procesoId: string) =>
    pedir<PuestosDelProceso>(`/procesos/${procesoId}/participacion/puestos`),

  /** Quiénes pueden ocupar el puesto: tienen todos los permisos de lo que hace. */
  candidatosAPuesto: (procesoId: string, puestoId: string, q = '') =>
    pedir<CandidatoAPuesto[]>(
      `/procesos/${procesoId}/participacion/puestos/${puestoId}/candidatos?q=${encodeURIComponent(q)}`,
    ),

  /** Pone a alguien en el puesto; cambiar a quien estaba exige motivo. */
  asignarPuesto: (procesoId: string, puestoId: string, usuarioId: string, motivo?: string) =>
    pedir<PuestosDelProceso>(`/procesos/${procesoId}/participacion/puestos/${puestoId}`, {
      method: 'POST',
      body: JSON.stringify({ usuarioId, motivo }),
    }),

  /** Deja el puesto vacío, con motivo. */
  quitarPuesto: (procesoId: string, puestoId: string, motivo: string) =>
    pedir<PuestosDelProceso>(`/procesos/${procesoId}/participacion/puestos/${puestoId}/quitar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ---------------------- etapa 8 · supervisión del contrato (8.2) ----------

  /** Quién supervisa el contrato, si ya se le avisó y quiénes lo hicieron antes. */
  supervision: (procesoId: string) =>
    pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision`),

  /**
   * Designa al supervisor con el acto administrativo que lo nombra. Le sale un
   * correo con el acto y los `adjuntos` (124).
   */
  designarSupervisor: (procesoId: string, datos: DatosSupervisor, acto: File, adjuntos: File[] = []) => {
    const cuerpo = new FormData();
    cuerpo.append('file', acto);
    for (const adjunto of adjuntos) cuerpo.append('adjuntos', adjunto);
    // La firma se serializa aparte: `String({...})` la volvería «[object Object]».
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Registra los apoyos a la supervisión vigente (171). Se mandan todos: los
   * que no van se quitan.
   */
  apoyosSupervision: (procesoId: string, apoyos: ApoyoSupervision[]) =>
    pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision/apoyos`, {
      method: 'PUT',
      body: JSON.stringify({ apoyos }),
    }),

  /** Releva al supervisor vigente; el anterior se conserva en el expediente. */
  relevarSupervisor: (procesoId: string, motivo: string) =>
    pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision/relevar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),


  /**
   * Reasigna la supervisión: releva al vigente y designa al nuevo de una vez
   * (EFDS-1169). En dos pasos el contrato quedaría sin quien lo vigile.
   */
  reasignarSupervisor: (procesoId: string, datos: DatosReasignacion, acto: File, adjuntos: File[] = []) => {
    const cuerpo = new FormData();
    cuerpo.append('file', acto);
    for (const adjunto of adjuntos) cuerpo.append('adjuntos', adjunto);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision/reasignar`, {
      method: 'POST',
      body: cuerpo,
    });
  },
  /**
   * Le vuelve a mandar el correo al supervisor vigente (124), con documentos
   * nuevos si se agregan: se suman a los que ya se le habían mandado.
   */
  reenviarCorreoSupervisor: (procesoId: string, mensaje: string, adjuntos: File[] = []) => {
    const cuerpo = new FormData();
    for (const adjunto of adjuntos) cuerpo.append('adjuntos', adjunto);
    if (mensaje.trim()) cuerpo.append('mensaje', mensaje.trim());
    return pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision/correo`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Deja constancia de que se le comunicó la designación por fuera (matriz
   * 8.2), con la evidencia obligatoria (sesión de QA del 04/11).
   */
  avisarSupervisor: (procesoId: string, evidencia: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    return pedir<EstadoSupervision>(`/procesos/${procesoId}/supervision/aviso`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ---------------------- etapa 9 · reunión y acta de inicio (9.1) ----------

  /** Si el contrato puede arrancar, qué le falta, y la reunión ya registrada. */
  actaInicio: (procesoId: string) =>
    pedir<EstadoActaInicio>(`/procesos/${procesoId}/acta-inicio`),

  /**
   * Registra la reunión de inicio y deja el contrato en ejecución.
   *
   * El acta va aparte porque puede no existir: la matriz la describe como
   * «firmada por ambas partes, si fue pactada en el contrato».
   */
  suscribirActaInicio: (procesoId: string, datos: DatosActaInicio, acta?: File | null) => {
    const cuerpo = new FormData();
    if (acta) cuerpo.append('file', acta);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoActaInicio>(`/procesos/${procesoId}/acta-inicio`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** El acta de inicio suscrita del contrato (8.7). */
  actaSuscrita: (procesoId: string) =>
    pedir<EstadoSuscripcionActa>(`/procesos/${procesoId}/acta-inicio/suscripcion`),

  /** Registra el acta de inicio firmada por las dos partes y cierra la 8.7. */
  registrarActaSuscrita: (
    procesoId: string,
    datos: { fechaSuscripcion: string; firma?: EvidenciaFirmaOtp },
    acta: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', acta);
    cuerpo.append('fechaSuscripcion', datos.fechaSuscripcion);
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoSuscripcionActa>(`/procesos/${procesoId}/acta-inicio/suscripcion`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ------------------- etapa 9 · seguimiento de la ejecución (9.2) ---------

  /** Estado del contrato en ejecución, sus responsables y los soportes. */
  seguimiento: (procesoId: string) =>
    pedir<EstadoSeguimiento>(`/procesos/${procesoId}/seguimiento`),

  /** Carga un informe, acta o soporte de la ejecución al expediente. */
  cargarSeguimiento: (procesoId: string, datos: DatosSeguimiento, soporte: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', soporte);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoSeguimiento>(`/procesos/${procesoId}/seguimiento`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // --------------------------- etapa 9 · tramite de pagos (9.4) -------------

  /** Cuentas de cobro del contrato, con lo cobrado y lo tramitado. */
  pagos: (procesoId: string) => pedir<EstadoPagos>(`/procesos/${procesoId}/pagos`),

  /**
   * Radica la cuenta con la factura y el informe de actividades.
   *
   * Los dos van en la misma peticion porque los dos los exige el criterio de
   * la historia: la factura es lo que se cobra y el informe lo que sustenta
   * que se presto.
   */
  radicarPago: (procesoId: string, datos: DatosPago, factura: File, informe: File) => {
    const cuerpo = new FormData();
    cuerpo.append('factura', factura);
    cuerpo.append('informe', informe);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoPagos>(`/procesos/${procesoId}/pagos`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Suma un soporte: seguridad social, RUT o el anexo que sea. */
  cargarSoportePago: (
    procesoId: string,
    pagoId: string,
    tipo: TipoSoportePago,
    archivo: File,
    descripcion?: string,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);
    cuerpo.append('tipo', tipo);
    if (descripcion) cuerpo.append('descripcion', descripcion);

    return pedir<EstadoPagos>(`/procesos/${procesoId}/pagos/${pagoId}/soportes`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Carga el aval firmado del supervisor sobre una cuenta radicada. El
   * supervisor no entra a la aplicación (136): el documento es su aval.
   */
  avalarPago: (procesoId: string, pagoId: string, aval: File, observacion?: string) => {
    const cuerpo = new FormData();
    cuerpo.append('file', aval);
    if (observacion) cuerpo.append('observacion', observacion);
    return pedir<EstadoPagos>(`/procesos/${procesoId}/pagos/${pagoId}/avalar`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Devuelve la cuenta al contratista para que la corrija. */
  devolverPago: (procesoId: string, pagoId: string, motivo: string) =>
    pedir<EstadoPagos>(`/procesos/${procesoId}/pagos/${pagoId}/devolver`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** La Direccion Financiera registra que el pago se tramito. */
  tramitarPago: (
    procesoId: string,
    pagoId: string,
    referenciaPago: string,
    firma?: EvidenciaFirmaOtp,
  ) =>
    pedir<EstadoPagos>(`/procesos/${procesoId}/pagos/${pagoId}/tramitar`, {
      method: 'POST',
      body: JSON.stringify({ referenciaPago, firma }),
    }),

  /** Anula una cuenta que no debio radicarse. */
  anularPago: (procesoId: string, pagoId: string, motivo: string) =>
    pedir<EstadoPagos>(`/procesos/${procesoId}/pagos/${pagoId}/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------ etapa 10 · informe final de ejecucion (10.1) ----------

  /** El informe vigente, el balance de hoy y los que se anularon antes. */
  informeFinal: (procesoId: string) =>
    pedir<EstadoInformeFinal>(`/procesos/${procesoId}/informe-final`),

  /** Elabora el informe y congela el balance de la ejecucion. */
  elaborarInformeFinal: (procesoId: string, datos: DatosInformeFinal, informe: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', informe);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoInformeFinal>(`/procesos/${procesoId}/informe-final`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Suma un entregable al consolidado.
   *
   * El soporte es opcional: muchos entregables ya estan en el expediente por
   * otra actividad.
   */
  agregarEntregable: (procesoId: string, datos: DatosEntregable, soporte?: File | null) => {
    const cuerpo = new FormData();
    if (soporte) cuerpo.append('file', soporte);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoInformeFinal>(`/procesos/${procesoId}/informe-final/entregables`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Anula el informe vigente para rehacerlo. */
  anularInformeFinal: (procesoId: string, motivo: string) =>
    pedir<EstadoInformeFinal>(`/procesos/${procesoId}/informe-final/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ---------------------- etapa 10 · acta de liquidacion (10.2) -------------

  /** El acta vigente, la ventana de plazos y que liquidacion esta habilitada. */
  liquidacion: (procesoId: string) =>
    pedir<EstadoLiquidacion>(`/procesos/${procesoId}/liquidacion`),

  /**
   * Liquida el contrato, bilateral o unilateral.
   *
   * El soporte del paz y salvo va en la misma peticion: declararlo sin
   * documento deja al expediente afirmando algo que no puede probar.
   */
  liquidar: (
    procesoId: string,
    datos: DatosLiquidacion,
    acta: File,
    pazYSalvoSoporte?: File | null,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('acta', acta);
    if (pazYSalvoSoporte) cuerpo.append('pazYSalvoSoporte', pazYSalvoSoporte);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoLiquidacion>(`/procesos/${procesoId}/liquidacion`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Anula el acta vigente para rehacerla. */
  anularLiquidacion: (procesoId: string, motivo: string) =>
    pedir<EstadoLiquidacion>(`/procesos/${procesoId}/liquidacion/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // --------------------- etapa 10 · cierre financiero (10.3) ----------------

  /** El cuadre contra el RP, el cierre vigente y los que se revirtieron. */
  cierreFinanciero: (procesoId: string) =>
    pedir<EstadoCierreFinanciero>(`/procesos/${procesoId}/cierre-financiero`),

  /**
   * Registra el pago final y libera el saldo.
   *
   * El soporte es opcional: mientras no exista KLIC, cada entidad tramita la
   * liberacion con el documento que tenga.
   */
  cerrarFinancieramente: (
    procesoId: string,
    datos: DatosCierreFinanciero,
    soporte?: File | null,
  ) => {
    const cuerpo = new FormData();
    if (soporte) cuerpo.append('file', soporte);
    const { firma, ...resto } = datos;

    for (const [clave, valor] of Object.entries(resto)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoCierreFinanciero>(`/procesos/${procesoId}/cierre-financiero`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Revierte el cierre vigente. */
  revertirCierreFinanciero: (procesoId: string, motivo: string) =>
    pedir<EstadoCierreFinanciero>(`/procesos/${procesoId}/cierre-financiero/revertir`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------ etapa 10 · publicacion y archivo (10.4) ---------------

  /** Las publicaciones del acta, el expediente y que falta para archivarlo. */
  archivoExpediente: (procesoId: string) =>
    pedir<EstadoArchivoExpediente>(`/procesos/${procesoId}/archivo-expediente`),

  /**
   * Registra que el acta se publico.
   *
   * La evidencia es obligatoria, al reves del soporte del cierre financiero:
   * sin soporte no hay publicacion registrada, solo la afirmacion de que se
   * hizo.
   */
  publicarActa: (procesoId: string, datos: DatosPublicacionActa, evidencia: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoArchivoExpediente>(
      `/procesos/${procesoId}/archivo-expediente/publicaciones`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Archiva el expediente y congela su indice documental. */
  archivarExpediente: (procesoId: string, datos: DatosArchivoExpediente) =>
    pedir<EstadoArchivoExpediente>(`/procesos/${procesoId}/archivo-expediente/archivar`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Reabre el expediente archivado. El indice congelado no se toca. */
  reabrirExpediente: (procesoId: string, motivo: string) =>
    pedir<EstadoArchivoExpediente>(`/procesos/${procesoId}/archivo-expediente/reabrir`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // --------------------- etapa 10 · cierre definitivo -----------------------

  /** Los amparos de estabilidad y calidad, y que falta para cerrar en firme. */
  cierreDefinitivo: (procesoId: string) =>
    pedir<EstadoCierreDefinitivo>(`/procesos/${procesoId}/cierre-definitivo`),

  /**
   * Cierra el contrato en firme.
   *
   * El soporte es opcional: a veces es la certificacion de la aseguradora y a
   * veces no hay ninguno.
   */
  cerrarDefinitivamente: (
    procesoId: string,
    datos: DatosCierreDefinitivo,
    soporte?: File | null,
  ) => {
    const cuerpo = new FormData();
    if (soporte) cuerpo.append('file', soporte);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoCierreDefinitivo>(`/procesos/${procesoId}/cierre-definitivo`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Revierte el cierre definitivo. El contrato vuelve a LIQUIDADO. */
  revertirCierreDefinitivo: (procesoId: string, motivo: string) =>
    pedir<EstadoCierreDefinitivo>(`/procesos/${procesoId}/cierre-definitivo/revertir`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ---------------- etapa 9 · modificaciones contractuales (9.5) ------------

  /** El tope, cuanto cabe todavia y las modificaciones con su respaldo. */
  modificaciones: (procesoId: string) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones`),

  /** Registra la adicion en tramite; todavia no toca el valor del contrato. */
  solicitarAdicion: (procesoId: string, datos: DatosAdicion) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/adiciones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /**
   * Los demas tipos de modificacion (EFDS-1177 y EFDS-1178).
   *
   * Una ruta por tipo y no una sola con el tipo en el cuerpo: lo que cada uno
   * pide es distinto —dias, cesionario, fechas— y una sola ruta obligaria a
   * validar en el servidor lo que el formulario ya sabe.
   */
  solicitarProrroga: (procesoId: string, datos: DatosProrroga) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/prorrogas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  solicitarCesion: (procesoId: string, datos: DatosCesion) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/cesiones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  solicitarAclaratorio: (procesoId: string, datos: DatosAclaratorio) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/aclaratorios`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Otra modificación, con descripción libre (138). */
  solicitarOtraModificacion: (procesoId: string, datos: DatosOtraModificacion) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/otras`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  solicitarSuspension: (procesoId: string, datos: DatosSuspension) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/suspensiones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Levanta la suspension vigente; el servidor sabe cual es. */
  solicitarReanudacion: (procesoId: string, datos: DatosReanudacion) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/reanudaciones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /**
   * Termina el contrato antes de tiempo (EFDS-1178).
   *
   * Queda EN_TRAMITE como los demas tipos: el contrato solo pasa a TERMINADO
   * cuando se aprueba con el acta o la resolucion adjunta.
   */
  solicitarTerminacion: (procesoId: string, datos: DatosTerminacion) =>
    pedir<EstadoModificaciones>(`/procesos/${procesoId}/modificaciones/terminaciones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Solicita el CDP o el RP que respalda la adicion. */
  solicitarRespaldoAdicion: (
    procesoId: string,
    modificacionId: string,
    tipo: 'CDP' | 'RP',
    rubro: string,
  ) =>
    pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/respaldo/${tipo}`,
      { method: 'POST', body: JSON.stringify({ rubro }) },
    ),

  /** La Financiera confirma que hay disponibilidad. */
  verificarRespaldoAdicion: (procesoId: string, modificacionId: string, tipo: 'CDP' | 'RP') =>
    pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/respaldo/${tipo}/verificar`,
      { method: 'POST' },
    ),

  /** La Financiera expide el certificado o el compromiso. */
  expedirRespaldoAdicion: (
    procesoId: string,
    modificacionId: string,
    tipo: 'CDP' | 'RP',
    datos: DatosRespaldoAdicion,
  ) =>
    pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/respaldo/${tipo}/expedir`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),

  /** No hay disponibilidad en el rubro; se puede volver a solicitar. */
  rechazarRespaldoAdicion: (
    procesoId: string,
    modificacionId: string,
    tipo: 'CDP' | 'RP',
    observaciones: string,
  ) =>
    pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/respaldo/${tipo}/rechazar`,
      { method: 'POST', body: JSON.stringify({ observaciones }) },
    ),

  /**
   * Aprueba la modificacion y aumenta el valor del contrato.
   *
   * El acto firmado es obligatorio: aprobar sin documento dejaria al expediente
   * afirmando algo que no puede probar.
   */
  aprobarModificacion: (
    procesoId: string,
    modificacionId: string,
    datos: DatosAprobacionModificacion,
    acto: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', acto);
    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/aprobar`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Deja sin curso una modificacion en tramite. */
  rechazarModificacion: (procesoId: string, modificacionId: string, motivo: string) =>
    pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/rechazar`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  /** Revoca una aprobada y devuelve el valor del contrato. */
  revocarModificacion: (procesoId: string, modificacionId: string, motivo: string) =>
    pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/revocar`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  /** Registra la publicacion de la modificacion en SECOP II (RF-MOD-05). */
  publicarModificacion: (
    procesoId: string,
    modificacionId: string,
    datos: { fechaPublicacion: string; secopNumero?: string; secopUrl?: string },
    evidencia: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoModificaciones>(
      `/procesos/${procesoId}/modificaciones/${modificacionId}/publicar`,
      { method: 'POST', body: cuerpo },
    );
  },

  // -------------------------- etapa 5 · audiencia de riesgos (5.12) ----------

  /** Estado de la audiencia: si aplica, si es obligatoria y si ya se celebró. */
  audienciaRiesgos: (procesoId: string) =>
    pedir<EstadoAudienciaRiesgos>(`/procesos/${procesoId}/audiencia-riesgos`),

  /**
   * Registra la audiencia celebrada con su acta y su matriz consolidada.
   *
   * Los dos documentos van juntos porque la actividad exige la audiencia y la
   * consolidación de su resultado: un acta sin matriz la dejaría a medias.
   */
  registrarAudienciaRiesgos: (
    procesoId: string,
    datos: { fechaCelebracion: string; observaciones?: string },
    acta: File,
    matriz: File,
    firma?: EvidenciaFirmaOtp,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('acta', acta);
    cuerpo.append('matriz', matriz);
    cuerpo.append('fechaCelebracion', datos.fechaCelebracion);
    if (datos.observaciones) cuerpo.append('observaciones', datos.observaciones);
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoAudienciaRiesgos>(`/procesos/${procesoId}/audiencia-riesgos`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Anula la audiencia para corregirla; donde es obligatoria vuelve a bloquear. */
  anularAudienciaRiesgos: (procesoId: string, motivo: string) =>
    pedir<EstadoAudienciaRiesgos>(`/procesos/${procesoId}/audiencia-riesgos/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------------------ etapa 5 · apertura del proceso (5.7) ------

  /** Estado de la apertura y qué falta para poder abrir. */
  apertura: (procesoId: string) => pedir<EstadoApertura>(`/procesos/${procesoId}/apertura`),

  /**
   * Registra la resolución de apertura con el pliego definitivo y abre el proceso.
   *
   * Los tres documentos viajan con los datos en la misma petición: el proceso
   * se abre con todos o no se abre, y dejarlo en dos pasos permitiría un
   * proceso abierto sin el acto que lo respalda. La evidencia prueba que el
   * pliego definitivo se publicó, igual que en la actividad 5.3.
   */
  registrarApertura: (
    procesoId: string,
    datos: { resolucionNumero: string; resolucionFecha: string; secopUrl?: string },
    resolucion: File,
    pliegoDefinitivo: File,
    evidencia: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('resolucion', resolucion);
    cuerpo.append('pliegoDefinitivo', pliegoDefinitivo);
    cuerpo.append('evidencia', evidencia);
    cuerpo.append('resolucionNumero', datos.resolucionNumero);
    cuerpo.append('resolucionFecha', datos.resolucionFecha);
    if (datos.secopUrl) cuerpo.append('secopUrl', datos.secopUrl);

    return pedir<EstadoApertura>(`/procesos/${procesoId}/apertura`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ------------------------- etapa 5 · documentos del proceso (5.1) ---------

  /** Qué documentos exige la modalidad y cuáles ya están cargados. */
  documentosProceso: (procesoId: string) =>
    pedir<EstadoDocumentos>(`/procesos/${procesoId}/documentos`),

  /**
   * La lista de chequeo de una actividad: qué documentos pide y qué ya está
   * (EFDS-2066).
   *
   * Sirve a las sesenta y tres, la 3.1 y la 5.1 incluidas: las filas salen del
   * catálogo que Configuración administra, y por eso una actividad empieza a
   * pedir documentos sin desplegar nada.
   */
  documentosDeActividad: (procesoId: string, numeral: string) =>
    pedir<EstadoDocumentosActividad>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos`,
    ),

  /**
   * Carga un documento de la actividad.
   *
   * Con `codigo` cubre ese documento de la lista; sin él queda como anexo
   * adicional, que se guarda pero no se exige.
   */
  cargarDocumentoDeActividad: (
    procesoId: string,
    numeral: string,
    archivo: File,
    codigo?: string,
    /** `YYYY-MM-DD`; la pide el servidor si el documento controla vigencia (169). */
    fechaExpedicion?: string,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);
    if (codigo) cuerpo.append('codigo', codigo);
    if (fechaExpedicion) cuerpo.append('fechaExpedicion', fechaExpedicion);

    return pedir<{ id: string; nombre: string }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos`,
      { method: 'POST', body: cuerpo },
    );
  },

  /**
   * Deja sin efecto la entrega de un documento de la lista para cargar otro.
   * No lo borra: el expediente conserva la versión anterior.
   */
  anularDocumentoDeActividad: (procesoId: string, numeral: string, entregaId: string) =>
    pedir<{ anulado: boolean }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos/${entregaId}/anular`,
      { method: 'POST', body: '{}' },
    ),

  /** Marca un documento opcional «No aplica», con su justificación (169). */
  marcarNoAplica: (procesoId: string, numeral: string, codigo: string, justificacion: string) =>
    pedir<{ id: string }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos/no-aplica/${encodeURIComponent(codigo)}`,
      { method: 'POST', body: JSON.stringify({ justificacion }) },
    ),

  /** Quita el «No aplica»: la marca se anula y queda la traza (169). */
  quitarNoAplica: (procesoId: string, numeral: string, codigo: string) =>
    pedir<{ quitado: boolean }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos/no-aplica/${encodeURIComponent(codigo)}`,
      { method: 'DELETE' },
    ),

  /** Retira un anexo adicional de la actividad; la traza queda. */
  retirarDocumentoDeActividad: (procesoId: string, numeral: string, documentoId: string) =>
    pedir<{ retirado: boolean }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos/${documentoId}`,
      { method: 'DELETE' },
    ),

  // ------------------------------------------- radicado de la 3.1 --------

  /**
   * El consecutivo de Active Document con el que se remitió el paquete de la
   * 3.1. Los documentos del paquete van por `documentosDeActividad`.
   */
  radicado: (procesoId: string) =>
    pedir<{ radicadoGestionDocumental: string | null }>(
      `/procesos/${procesoId}/estudio-previo/radicado`,
    ),

  /**
   * Anota el radicado. Cadena vacía lo borra: el procedimiento admite remitir
   * por vías que no generan consecutivo, y un número anotado por error tiene
   * que poder quitarse, no solo cambiarse.
   */
  anotarRadicado: (procesoId: string, radicado: string) =>
    pedir<{ radicadoGestionDocumental: string | null }>(
      `/procesos/${procesoId}/estudio-previo/radicado`,
      { method: 'POST', body: JSON.stringify({ radicado }) },
    ),

  // ---------------------------- etapa 5 · publicación del proyecto de pliego -

  /** Publicación vigente y estado del plazo de publicidad. */
  publicacionPliego: (procesoId: string) =>
    pedir<EstadoPublicacion>(`/procesos/${procesoId}/publicacion-pliego`),

  /**
   * Da por terminado el plazo de publicidad, para probar sin esperar.
   *
   * El backend mueve la fecha de vencimiento a ayer y deja traza: no finge el
   * vencimiento, así que todo lo que viene después se comporta como en
   * producción. Solo lo admite quien tiene `contratacion.plazo.terminar`.
   */
  terminarPlazoPublicacion: (procesoId: string) =>
    pedir<EstadoPublicacion>(`/procesos/${procesoId}/publicacion-pliego/plazo/terminar`, {
      method: 'POST',
    }),

  /**
   * Registra la publicación con su evidencia en una sola petición.
   *
   * La evidencia va aquí y no en un paso posterior porque sin ella no hay
   * registro: es lo único que prueba que la publicación existió, y el registro
   * arranca un plazo legal. Admite imágenes además de documentos, que la prueba
   * suele ser una captura de SECOP II.
   *
   * La fecha es la de la publicación real, no la del registro: es la que
   * arranca el plazo, y el backend calcula el vencimiento con ella.
   */
  registrarPublicacion: (
    procesoId: string,
    datos: { fechaPublicacion: string; secopNumero?: string; secopUrl?: string },
    evidencia: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    cuerpo.append('fechaPublicacion', datos.fechaPublicacion);
    if (datos.secopNumero) cuerpo.append('secopNumero', datos.secopNumero);
    if (datos.secopUrl) cuerpo.append('secopUrl', datos.secopUrl);

    return pedir<EstadoPublicacion>(`/procesos/${procesoId}/publicacion-pliego`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Deja sin efecto la publicación registrada para poder corregirla. */
  anularPublicacion: (procesoId: string, motivo: string) =>
    pedir<EstadoPublicacion>(`/procesos/${procesoId}/publicacion-pliego/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------------------- etapa 5 · observaciones al pliego (5.6) ---

  /**
   * Observaciones del proceso con el resumen que decide si la actividad cumple.
   *
   * `ruta` elige el pliego: `observaciones` es la 5.6 (proyecto) y
   * `observaciones-definitivo` la 5.12.1 (pliego definitivo, 138). Las dos se
   * llevan igual.
   */
  observaciones: (procesoId: string, ruta: RutaObservaciones = 'observaciones') =>
    pedir<EstadoObservaciones>(`/procesos/${procesoId}/${ruta}`),

  /**
   * Registra una observación recibida, con su soporte si lo hubo.
   *
   * El soporte es opcional, a diferencia de la evidencia de la publicación: una
   * observación pudo llegar por un canal que no deja documento, y exigirlo
   * obligaría a inventarse un archivo o a no registrarla.
   *
   * La fecha es la de presentación, no la del registro: es la que decide si
   * llegó dentro del plazo de publicidad.
   */
  registrarObservacion: (
    procesoId: string,
    datos: {
      presentadoPor?: string;
      fechaPresentacion: string;
      contenido: string;
    },
    archivos: File[],
    ruta: RutaObservaciones = 'observaciones',
  ) => {
    const cuerpo = new FormData();
    archivos.forEach((a) => cuerpo.append('files', a));
    if (datos.presentadoPor) cuerpo.append('presentadoPor', datos.presentadoPor);
    cuerpo.append('fechaPresentacion', datos.fechaPresentacion);
    cuerpo.append('contenido', datos.contenido);

    return pedir<EstadoObservaciones>(`/procesos/${procesoId}/${ruta}`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Un solo documento de respuestas para todos los interesados pendientes. */
  responderTodasLasObservaciones: (
    procesoId: string,
    datos: { respuesta?: string; modificoPliego?: boolean },
    archivos: File[],
    firma?: EvidenciaFirmaOtp,
    ruta: RutaObservaciones = 'observaciones',
  ) => {
    const cuerpo = new FormData();
    archivos.forEach((a) => cuerpo.append('files', a));
    if (datos.respuesta) cuerpo.append('respuesta', datos.respuesta);
    if (datos.modificoPliego !== undefined) cuerpo.append('modificoPliego', String(datos.modificoPliego));
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoObservaciones>(`/procesos/${procesoId}/${ruta}/responder-todas`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  responderObservacion: (
    procesoId: string,
    observacionId: string,
    datos: { respuesta: string; modificoPliego?: boolean },
    firma?: EvidenciaFirmaOtp,
    ruta: RutaObservaciones = 'observaciones',
    archivos: File[] = [],
  ) => {
    // Multipart: la respuesta a un solo interesado también lleva archivos.
    const cuerpo = new FormData();
    archivos.forEach((a) => cuerpo.append('files', a));
    cuerpo.append('respuesta', datos.respuesta);
    if (datos.modificoPliego !== undefined) cuerpo.append('modificoPliego', String(datos.modificoPliego));
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoObservaciones>(
      `/procesos/${procesoId}/${ruta}/${observacionId}/responder`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Da por cumplida la actividad cuando venció el plazo y no llegó ninguna. */
  cerrarSinObservaciones: (
    procesoId: string,
    firma?: EvidenciaFirmaOtp,
    ruta: RutaObservaciones = 'observaciones',
  ) =>
    pedir<EstadoObservaciones>(`/procesos/${procesoId}/${ruta}/cerrar`, {
      method: 'POST',
      body: JSON.stringify({ firma }),
    }),

  // ---------------------------------- etapa 5 · limitación a MIPYME (5.5) ---

  /** Manifestaciones, condiciones evaluadas y decisión, si ya se tomó. */
  mipyme: (procesoId: string) => pedir<EstadoMipyme>(`/procesos/${procesoId}/mipyme`),

  /** Una MIPYME manifestó interés. De cuántas lo hagan depende la decisión. */
  registrarManifestacionMipyme: (
    procesoId: string,
    datos: { nombre: string; identificacion: string; fechaPresentacion: string },
    soporte: File | null,
  ) => {
    const cuerpo = new FormData();
    if (soporte) cuerpo.append('file', soporte);
    cuerpo.append('nombre', datos.nombre);
    cuerpo.append('identificacion', datos.identificacion);
    cuerpo.append('fechaPresentacion', datos.fechaPresentacion);

    return pedir<EstadoMipyme>(`/procesos/${procesoId}/mipyme/manifestaciones`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Registra la decisión sobre la limitación.
   *
   * El motivo lo exige el backend cuando la decisión se aparta del cálculo, y
   * el acto administrativo cuando se limita: limitar restringe quién puede
   * presentarse a un proceso público.
   */
  decidirMipyme: (
    procesoId: string,
    datos: { limitado: boolean; motivo?: string },
    acto: File | null,
    firma?: EvidenciaFirmaOtp,
  ) => {
    const cuerpo = new FormData();
    if (acto) cuerpo.append('file', acto);
    cuerpo.append('limitado', String(datos.limitado));
    if (datos.motivo) cuerpo.append('motivo', datos.motivo);
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoMipyme>(`/procesos/${procesoId}/mipyme/decision`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ------------------------ administración de las condiciones de MIPYME -----

  /** Tope de valor y mínimo de manifestaciones, con su marca de confirmado. */
  condicionesMipyme: () => pedir<CondicionesMipymeConfig>('/condiciones-mipyme'),

  /**
   * Cambia una de las dos condiciones.
   *
   * No afecta a las decisiones ya tomadas: cada una congeló los parámetros con
   * los que se evaluó.
   */
  guardarCondicionMipyme: (
    clave: string,
    datos: {
      valor: number;
      unidad?: 'SMMLV' | 'PESOS';
      fundamento?: string;
      confirmado?: boolean;
    },
  ) =>
    pedir<CondicionesMipymeConfig>(`/condiciones-mipyme/${clave}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  // -------------------------------- administración de plazos de publicidad ---

  /** Las once modalidades con su plazo, tengan fila o no. */
  plazosPublicacion: () => pedir<PlazosPublicacion>('/plazos-publicacion'),

  /**
   * Fija el plazo de una modalidad, creándolo si no lo tenía.
   *
   * No afecta a lo ya publicado: cada publicación congeló el plazo que le
   * aplicó el día de su registro.
   */
  guardarPlazoPublicacion: (
    modalidad: string,
    datos: { diasHabiles: number; fundamento?: string; confirmado?: boolean },
  ) =>
    pedir<PlazosPublicacion>(`/plazos-publicacion/${modalidad}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  // ----------------------------------------------------- salario mínimo ---

  salariosMinimos: () => pedir<SalariosMinimos>('/salario-minimo'),

  guardarSmmlv: (anio: number, valor: number) =>
    pedir<SmmlvAnual>('/salario-minimo', {
      method: 'PUT',
      body: JSON.stringify({ anio, valor }),
    }),

  /**
   * Crea el proceso desde una línea del PAA (migración 097).
   *
   * Objeto, modalidad y valor salen de la línea: ya no se teclean. Lo que haya
   * que corregir se corrige en la 3.1, que nace con lo que el PAA dice.
   */
  crearProceso: (paaLineaId: string, tipoPersona?: TipoPersonaDirecta | null) =>
    pedir<ProcesoResumen>('/procesos', {
      method: 'POST',
      // En la Directa, natural o jurídica (lote QA #8).
      body: JSON.stringify({ paaLineaId, ...(tipoPersona ? { tipoPersona } : {}) }),
    }),

  // -------------------------------------------- Plan Anual de Adquisiciones --

  paa: {
    /**
     * La guía del formato del Excel, en memoria para pintarla en pantalla.
     *
     * Por `fetch` con la cookie, como `contenidoDocumento`: el `src` de un
     * visor que apunta al gateway no siempre lleva la sesión.
     */
    formato: async (): Promise<Blob> => {
      const res = await fetch(`${getApiGatewayBaseUrl()}${SERVICE_PREFIX}/paa/formato.pdf`, { credentials: 'include' });
      if (res.status === 401) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
      if (!res.ok) throw new Error(`No se pudo abrir la guía del formato (error ${res.status})`);
      return res.blob();
    },

    opcionesDeCreacion: () => pedir<OpcionesDeCreacionPaa>('/paa/opciones-de-creacion'),

    buscarLineas: (region: string, q: string, pagina = 1, anio?: number) => {
      const consulta = new URLSearchParams({ region, pagina: String(pagina) });
      if (q.trim()) consulta.set('q', q.trim());
      if (anio) consulta.set('anio', String(anio));
      return pedir<BusquedaLineasPaa>(`/paa/lineas?${consulta}`);
    },

    linea: (id: string) => pedir<DetalleLineaPaa>(`/paa/lineas/${id}`),

    regiones: () => pedir<RegionPaa[]>('/paa/regiones'),

    /** Las regiones no se crean aquí: salen de los archivos que se cargan. */
    actualizarRegion: (
      id: string,
      cambios: Partial<Pick<RegionPaa, 'nombre' | 'unidadContratacion' | 'activa'>>,
    ) => pedir<RegionPaa>(`/paa/regiones/${id}`, { method: 'PATCH', body: JSON.stringify(cambios) }),

    documentos: () => pedir<DocumentoPaa[]>('/paa/documentos'),

    /**
     * Carga el Excel de un territorio para un año. El servidor saca del archivo
     * sus regiones y su documento, y abre el año si hace falta.
     */
    cargarPaa: (anio: number, archivo: File) => {
      const cuerpo = new FormData();
      cuerpo.append('anio', String(anio));
      cuerpo.append('file', archivo);
      return pedir<VersionPaa>('/paa/versiones', { method: 'POST', body: cuerpo });
    },

    version: (id: string) => pedir<VersionPaa>(`/paa/versiones/${id}`),

    comparacion: (id: string) => pedir<ComparacionPaa>(`/paa/versiones/${id}/comparacion`),

    afectados: (id: string) => pedir<AfectadosPaa>(`/paa/versiones/${id}/afectados`),

    activar: (id: string) =>
      pedir<{ version: { id: string; numero: number }; anio: number; resumen: ResumenAfectadosPaa }>(
        `/paa/versiones/${id}/activar`,
        { method: 'POST' },
      ),

    descartar: (id: string, motivo: string) =>
      pedir<ResumenVersionPaa>(`/paa/versiones/${id}/descartar`, {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      }),

    afectadosPorCambioDeVigencia: (vigenciaId: string) =>
      pedir<AfectadosPorCambioDeVigencia>(`/paa/vigencias/${vigenciaId}/afectados`),

    declararVigente: (vigenciaId: string) =>
      pedir<{ anio: number; anterior: number | null; evaluaciones: number }>(
        `/paa/vigencias/${vigenciaId}/declarar-vigente`,
        { method: 'POST' },
      ),

    campos: (regionId: string, anio: number) =>
      pedir<CamposDelFormularioPaa>(`/paa/regiones/${regionId}/vigencias/${anio}/campos`),

    guardarCampos: (
      regionId: string,
      anio: number,
      campos: { clave: string; visible: boolean; enEstudioPrevio: boolean; etiqueta?: string | null }[],
    ) =>
      pedir<CamposDelFormularioPaa>(`/paa/regiones/${regionId}/vigencias/${anio}/campos`, {
        method: 'PUT',
        body: JSON.stringify({ campos }),
      }),

    revisiones: (estado?: 'PENDIENTE' | 'RESUELTA') =>
      pedir<RevisionPaa[]>(`/paa/revisiones${estado ? `?estado=${estado}` : ''}`),

    revision: (id: string) => pedir<DetalleRevisionPaa>(`/paa/revisiones/${id}`),

    decidir: (id: string, decision: DecisionRevisionPaa, justificacion: string, lineaDestinoId?: string) =>
      pedir<{ id: string; decision: DecisionRevisionPaa }>(`/paa/revisiones/${id}/decidir`, {
        method: 'POST',
        body: JSON.stringify({ decision, justificacion, lineaDestinoId }),
      }),

    origenDelProceso: (procesoId: string) => pedir<OrigenPaaDelProceso>(`/paa/procesos/${procesoId}`),

    datosParaEstudioPrevio: (procesoId: string) =>
      pedir<DatosDelPaaEnEstudioPrevio>(`/paa/procesos/${procesoId}/estudio-previo`),
  },

  obtenerEstudioPrevio: (procesoId: string) =>
    pedir<EstudioPrevio>(`/procesos/${procesoId}/estudio-previo`),

  /**
   * Corrige el tipo de persona de una Contratación Directa (lote QA #8).
   *
   * Sin soltar la línea del PAA: cambia entre la Directa de persona natural y
   * la general, y con ella la lista de documentos y las actividades.
   */
  corregirTipoPersona: (procesoId: string, tipoPersona: TipoPersonaDirecta, motivo?: string) =>
    pedir<EstudioPrevio>(`/procesos/${procesoId}/estudio-previo/tipo-persona`, {
      method: 'PUT',
      body: JSON.stringify({ tipoPersona, ...(motivo ? { motivo } : {}) }),
    }),

  /**
   * Borra el proceso con todo lo suyo (108). Solo el superadministrador; pide
   * el radicado escrito y el motivo, que es lo único que queda.
   */
  borrarProceso: (procesoId: string, radicado: string, motivo: string) =>
    pedir<{ radicado: string; archivosBorrados: number }>(`/procesos/${procesoId}`, {
      method: 'DELETE',
      body: JSON.stringify({ radicado, motivo }),
    }),

  /** Reabrir actividades ya cerradas (153). */
  reaperturas: (procesoId: string) =>
    pedir<ActividadReabrible[]>(`/procesos/${procesoId}/reaperturas`),

  reabrirActividades: (procesoId: string, numerales: string[], motivo: string) =>
    pedir<{ reabiertas: string[] }>(`/procesos/${procesoId}/reaperturas`, {
      method: 'POST',
      body: JSON.stringify({ numerales, motivo }),
    }),

  deshacerReapertura: (procesoId: string, numeral: string) =>
    pedir<{ numeral: string; estado: string }>(
      `/procesos/${procesoId}/reaperturas/${encodeURIComponent(numeral)}`,
      { method: 'DELETE' },
    ),

  guardarBorrador: (procesoId: string, datos: Record<string, any>, version: number) =>
    pedir<{ estado: string; version: number; datos: Record<string, any> }>(
      `/procesos/${procesoId}/estudio-previo`,
      { method: 'PUT', body: JSON.stringify({ datos, version }) },
    ),

  /**
   * Lanza CamposFaltantesError (422) cuando falta algo obligatorio.
   * El cuerpo `{}` es necesario: el gateway descarta la respuesta de un POST
   * sin cuerpo y la convierte en un 400 vacío, perdiendo camposFaltantes.
   */
  enviarARevision: (procesoId: string, firma?: EvidenciaFirmaOtp) =>
    pedir<{ estado: string; enviadoPor: string; enviadoAt: string }>(
      `/procesos/${procesoId}/estudio-previo/enviar`,
      { method: 'POST', body: JSON.stringify({ firma }) },
    ),

  /** Numeral 3.4: aprueba el estudio previo enviado a revisión. */
  aprobar: (procesoId: string, observaciones?: string, firma?: EvidenciaFirmaOtp) =>
    pedir<{ estado: string; decision: string; revisadoPor: string }>(
      `/procesos/${procesoId}/estudio-previo/aprobar`,
      { method: 'POST', body: JSON.stringify({ observaciones, firma }) },
    ),

  /**
   * Numeral 3.4: devuelve al gestor con observaciones (obligatorias), o a un
   * escalón anterior de la cadena con `devolverA` (149).
   */
  devolver: (procesoId: string, observaciones: string, devolverA?: number | null) =>
    pedir<{ estado: string; decision: string; revisadoPor: string; devueltoA?: number | null }>(
      `/procesos/${procesoId}/estudio-previo/devolver`,
      { method: 'POST', body: JSON.stringify({ observaciones, devolverA: devolverA ?? undefined }) },
    ),

  /**
   * Numeral 3.4: niega el proceso. No es devolver.
   *
   * Devolver espera una corrección y deja el proceso vivo; negar lo cierra y no
   * admite reenvío. El motivo es obligatorio y no se puede deshacer.
   */
  negar: (procesoId: string, observaciones: string) =>
    pedir<{ estado: string; decision: string; revisadoPor: string }>(
      `/procesos/${procesoId}/estudio-previo/negar`,
      { method: 'POST', body: JSON.stringify({ observaciones }) },
    ),

  revisiones: (procesoId: string) =>
    pedir<RevisionEstudioPrevio[]>(`/procesos/${procesoId}/estudio-previo/revisiones`),

  obtenerExpediente: (procesoId: string) =>
    pedir<Expediente>(`/procesos/${procesoId}/expediente`),

  adjuntarDocumento: (procesoId: string, archivo: File) => {
    const form = new FormData();
    form.append('file', archivo);
    return pedir<{ id: string; nombre: string }>(
      `/procesos/${procesoId}/estudio-previo/documentos`,
      { method: 'POST', body: form },
    );
  },

  /**
   * Retira un adjunto del estudio previo (numeral 3.1).
   *
   * Solo aplica mientras el estudio previo sigue editable: si ya está en
   * revisión el backend responde 409, y si el documento es el snapshot del
   * formulario enviado (no un adjunto suelto) responde 400.
   */
  retirarAdjuntoDelEstudioPrevio: (procesoId: string, documentoId: string) =>
    pedir<{ retirado: boolean }>(
      `/procesos/${procesoId}/estudio-previo/documentos/${documentoId}`,
      { method: 'DELETE' },
    ),

  /**
   * Reemplaza un adjunto del estudio previo por otro (numeral 3.1, EFDS-2067).
   *
   * Retira el anterior y adjunta el nuevo en una sola llamada: mismas
   * condiciones que `retirarAdjuntoDelEstudioPrevio`, y además el archivo
   * debe pasar el mismo filtro de tipo que `adjuntarDocumento`.
   */
  reemplazarAdjuntoDelEstudioPrevio: (procesoId: string, documentoId: string, archivo: File) => {
    const form = new FormData();
    form.append('file', archivo);
    return pedir<{ id: string; nombre: string }>(
      `/procesos/${procesoId}/estudio-previo/documentos/${documentoId}`,
      { method: 'PUT', body: form },
    );
  },

  // ------------------------------------------ configuración de etapas ---

  /** Las 63 actividades de la matriz, agrupadas por etapa. */
  catalogoActividades: () => pedir<EtapaConActividades[]>('/configuracion/actividades'),

  // ---------------- configuración · tipologías de contrato (EFDS-1161) ------

  /** Las tipologías con las que se elabora un contrato. */
  tipologias: () => pedir<TipologiaConfigurable[]>('/configuracion/tipologias'),

  /** Crea una tipología o ajusta la que ya existe con ese código. */
  guardarTipologia: (datos: GuardarTipologia) =>
    pedir<TipologiaConfigurable>('/configuracion/tipologias', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** La retira de circulación; los contratos que la usaron la conservan. */
  retirarTipologia: (codigo: string) =>
    pedir<TipologiaConfigurable>(`/configuracion/tipologias/${codigo}/retirar`, {
      method: 'PUT',
      body: JSON.stringify({}),
    }),

  // ------------------------------- módulo de Modificaciones (fuera del proceso, 150) --

  /** La bandeja: Contratación ve todas; el área, las suyas. */
  bandejaModificaciones: () => pedir<TramiteModificacionResumen[]>('/modificaciones'),

  /** Tipos activos y documentos que se piden, para el formulario de radicación. */
  paraRadicarModificacion: () => pedir<ParaRadicarModificacion>('/modificaciones/para-radicar'),

  /** Contratos que se pueden modificar; `q` filtra por número, radicado, contratista u objeto. */
  contratosModificables: (q: string) =>
    pedir<ContratoModificable[]>(`/modificaciones/contratos${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  /** El contrato de la plataforma con ese número, si lo hay; si no, es una notificación. */
  buscarContratoParaModificar: (numero: string) =>
    pedir<ContratoBuscado>(`/modificaciones/contrato?numero=${encodeURIComponent(numero)}`),

  /** Los puestos que pide la asignación y quiénes pueden ocuparlos (157). */
  candidatosModificacion: () => pedir<ParaAsignarTramite>('/modificaciones/candidatos'),

  tramiteModificacion: (id: string) => pedir<TramiteModificacionDetalle>(`/modificaciones/${id}`),

  /** Radica: los datos como JSON y un archivo por documento, con el id del requisito como campo. */
  /** Los adicionales (MEJ-006) van en el campo `adicional`, sin requisito. */
  radicarModificacion: (datos: RadicarModificacion, documentos: Record<string, File>, adicionales: File[] = []) => {
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify(datos));
    for (const [requisitoId, archivo] of Object.entries(documentos)) cuerpo.append(requisitoId, archivo);
    adicionales.forEach((archivo) => cuerpo.append('adicional', archivo));
    return pedir<TramiteModificacionDetalle>('/modificaciones', { method: 'POST', body: cuerpo });
  },

  /** Documentos que ninguna fila pide, durante el trámite (MEJ-006). */
  adjuntarAdicionalesModificacion: (id: string, archivos: File[], descripcion?: string) => {
    const cuerpo = new FormData();
    if (descripcion?.trim()) cuerpo.append('descripcion', descripcion.trim());
    archivos.forEach((archivo) => cuerpo.append('files', archivo));
    return pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/adicionales`, { method: 'POST', body: cuerpo });
  },

  retirarAdicionalModificacion: (id: string, documentoId: string) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/adicionales/${documentoId}`, { method: 'DELETE' }),

  subirDocumentoModificacion: (id: string, requisitoId: string, archivo: File) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/documentos/${requisitoId}`, {
      method: 'POST',
      body: conArchivo({}, archivo),
    }),

  recibirModificacion: (id: string, nota?: string, evidencias: File[] = []) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/recibir`, {
      method: 'POST',
      body: cuerpoDeRecibido(nota, evidencias),
    }),

  /** Rechaza la notificación de un contrato pasado: proceso no válido (156). */
  rechazarNotificacionModificacion: (id: string, motivo: string) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/no-valida`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  asignarModificacion: (id: string, asignaciones: { puestoId: string; usuarioId: string }[]) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/asignar`, {
      method: 'POST',
      body: JSON.stringify({ asignaciones }),
    }),

  /** Cambiar a quien ocupa un puesto de la modificación ya asignada (BUG-017). */
  reasignarModificacion: (id: string, datos: ReasignacionDePuesto) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/reasignar`, { method: 'POST', body: JSON.stringify(datos) }),

  /** Sin `devolverA`, devolver va a quien envió; con él, a ese escalón anterior (157). */
  decidirModificacion: (
    id: string,
    accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR',
    observaciones?: string,
    devolverA?: number | null,
    soportes: File[] = [],
  ) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/decidir`, {
      method: 'POST',
      body: cuerpoDeDecision(accion, observaciones, devolverA, soportes),
    }),

  /** El escalón que revisa corrige un documento; sin requisito, la minuta (157). */
  corregirModificacion: (id: string, nota: string, archivo: File, requisitoId?: string | null) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/correccion`, {
      method: 'POST',
      body: conArchivo(requisitoId ? { nota, requisitoId } : { nota }, archivo),
    }),

  reenviarModificacion: (id: string, observaciones?: string) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/reenviar`, {
      method: 'POST',
      body: JSON.stringify({ observaciones }),
    }),

  enviarMinutaModificacion: (id: string, archivo: File, observaciones?: string) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/minuta`, {
      method: 'POST',
      body: conArchivo({ observaciones }, archivo),
    }),

  perfeccionarModificacion: (
    id: string,
    /** El número y la fecha de suscripción ya no van aquí: van con la publicación (MEJ-024). */
    datos: { rpNumero?: string; rpFechaExpedicion?: string },
    archivo: File,
  ) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/perfeccionar`, {
      method: 'POST',
      body: conArchivo(datos, archivo),
    }),

  publicarModificacionTramite: (
    id: string,
    datos: { numero: string; fechaSuscripcion: string },
    archivo: File,
  ) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/publicar`, {
      method: 'POST',
      body: conArchivo(datos, archivo),
    }),

  desistirModificacion: (id: string, motivo: string) =>
    pedir<TramiteModificacionDetalle>(`/modificaciones/${id}/desistir`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------------------- liquidación y cierre del contrato (151) --

  /** Qué trámite le toca al contrato, si ya se puede radicar y el que está vivo. */
  situacionTramiteLiquidacion: (procesoId: string) =>
    pedir<SituacionTramiteLiquidacion>(`/procesos/${procesoId}/tramite-liquidacion`),

  /** Radica: un archivo por documento, con el id del requisito como campo. Abre la etapa 10. */
  radicarTramiteLiquidacion: (
    procesoId: string,
    documentos: Record<string, File>,
    observaciones?: string,
    adicionales: { archivos: File[]; descripcion?: string } = { archivos: [] },
  ) => {
    const cuerpo = new FormData();
    if (observaciones) cuerpo.append('observaciones', observaciones);
    for (const [requisitoId, archivo] of Object.entries(documentos)) cuerpo.append(requisitoId, archivo);
    // Los adicionales (BUG-018) van en `adicional`, sin requisito.
    adicionales.archivos.forEach((archivo) => cuerpo.append('adicional', archivo));
    if (adicionales.archivos.length && adicionales.descripcion?.trim()) {
      cuerpo.append('descripcionAdicionales', adicionales.descripcion.trim());
    }
    return pedir<TramiteLiquidacionDetalle>(`/procesos/${procesoId}/tramite-liquidacion`, { method: 'POST', body: cuerpo });
  },

  /** Documentos que ninguna fila pide, durante la liquidación o el cierre (BUG-018). */
  adjuntarAdicionalesLiquidacion: (id: string, archivos: File[], descripcion?: string) => {
    const cuerpo = new FormData();
    if (descripcion?.trim()) cuerpo.append('descripcion', descripcion.trim());
    archivos.forEach((archivo) => cuerpo.append('files', archivo));
    return pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/adicionales`, { method: 'POST', body: cuerpo });
  },

  retirarAdicionalLiquidacion: (id: string, documentoId: string) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/adicionales/${documentoId}`, { method: 'DELETE' }),

  bandejaLiquidaciones: () => pedir<TramiteLiquidacionResumen[]>('/tramites-liquidacion'),

  /** Procesos en la etapa 9 sin liquidación ni cierre radicados: se radican desde la bandeja. */
  procesosPorLiquidar: () => pedir<ProcesoPorLiquidar[]>('/tramites-liquidacion/por-radicar'),
  /** Un contrato de la plataforma por número, para radicar su liquidación o su cierre desde la bandeja. */
  buscarContratoParaLiquidar: (numero: string) =>
    pedir<ContratoBuscadoLiquidacion>(`/tramites-liquidacion/contrato?numero=${encodeURIComponent(numero)}`),

  /** Datos y documentos que se piden para la liquidación o el cierre de un contrato pasado (156). */
  paraRadicarLiquidacionPasado: (clase: 'LIQUIDACION' | 'CIERRE') =>
    pedir<ParaRadicarLiquidacionPasado>(`/tramites-liquidacion/contrato-pasado?clase=${clase}`),

  radicarLiquidacionPasado: (
    datos: {
      clase: 'LIQUIDACION' | 'CIERRE';
      contratoNumero: string;
      observaciones?: string;
      datosContrato: Record<string, string | number>;
      descripcionAdicionales?: string;
    },
    documentos: Record<string, File>,
    adicionales: File[] = [],
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify(datos));
    for (const [requisitoId, archivo] of Object.entries(documentos)) cuerpo.append(requisitoId, archivo);
    adicionales.forEach((archivo) => cuerpo.append('adicional', archivo));
    return pedir<TramiteLiquidacionDetalle>('/tramites-liquidacion/contrato-pasado', { method: 'POST', body: cuerpo });
  },

  recibirLiquidacionPasado: (id: string, nota?: string, evidencias: File[] = []) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/recibir`, {
      method: 'POST',
      body: cuerpoDeRecibido(nota, evidencias),
    }),

  rechazarLiquidacionPasado: (id: string, motivo: string) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/no-valida`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** Configuración › Contratos pasados: los datos que se piden (156). */
  camposContratoPasado: () => pedir<CampoContratoPasadoConfig[]>('/configuracion/campos-contrato-pasado'),

  guardarCampoContratoPasado: (datos: Partial<CampoContratoPasadoConfig> & { etiqueta: string; tipo: string }) =>
    pedir<CampoContratoPasadoConfig>('/configuracion/campos-contrato-pasado', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  tramiteLiquidacion: (id: string) => pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}`),

  candidatosLiquidacion: (clase: 'LIQUIDACION' | 'CIERRE') =>
    pedir<ParaAsignarTramite>(`/tramites-liquidacion/candidatos?clase=${clase}`),

  subirDocumentoLiquidacion: (id: string, requisitoId: string, archivo: File) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/documentos/${requisitoId}`, {
      method: 'POST',
      body: conArchivo({}, archivo),
    }),

  asignarLiquidacion: (id: string, asignaciones: { puestoId: string; usuarioId: string }[]) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/asignar`, {
      method: 'POST',
      body: JSON.stringify({ asignaciones }),
    }),

  /** Cambiar a quien ocupa un puesto de la liquidación o del cierre (BUG-017). */
  reasignarLiquidacion: (id: string, datos: ReasignacionDePuesto) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/reasignar`, { method: 'POST', body: JSON.stringify(datos) }),

  devolverLiquidacionAlArea: (id: string, observaciones: string) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/devolver`, {
      method: 'POST',
      body: JSON.stringify({ observaciones }),
    }),

  decidirLiquidacion: (
    id: string,
    accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR',
    observaciones?: string,
    devolverA?: number | null,
    soportes: File[] = [],
  ) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/decidir`, {
      method: 'POST',
      body: cuerpoDeDecision(accion, observaciones, devolverA, soportes),
    }),

  /** El escalón que revisa corrige un documento; sin requisito, el acta (157). */
  corregirLiquidacion: (id: string, nota: string, archivo: File, requisitoId?: string | null) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/correccion`, {
      method: 'POST',
      body: conArchivo(requisitoId ? { nota, requisitoId } : { nota }, archivo),
    }),

  reenviarLiquidacion: (id: string, observaciones?: string) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/reenviar`, {
      method: 'POST',
      body: JSON.stringify({ observaciones }),
    }),

  enviarActaLiquidacion: (id: string, archivo: File, observaciones?: string) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/acta`, {
      method: 'POST',
      body: conArchivo({ observaciones }, archivo),
    }),

  perfeccionarLiquidacion: (
    id: string,
    datos: { tipo: 'BILATERAL' | 'UNILATERAL'; fechaActa: string; pazYSalvo: boolean; observaciones?: string },
    acta: File,
    pazYSalvo: File | null,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('tipo', datos.tipo);
    cuerpo.append('fechaActa', datos.fechaActa);
    cuerpo.append('pazYSalvo', String(datos.pazYSalvo));
    if (datos.observaciones) cuerpo.append('observaciones', datos.observaciones);
    cuerpo.append('acta', acta);
    if (pazYSalvo) cuerpo.append('soportePazYSalvo', pazYSalvo);
    return pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/perfeccionar`, { method: 'POST', body: cuerpo });
  },

  publicarLiquidacion: (id: string, datos: EvidenciaSecop, archivo: File) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/publicar`, {
      method: 'POST',
      body: conArchivo(datos, archivo),
    }),

  cerrarEnSecop: (id: string, datos: EvidenciaSecop, archivo: File) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/cerrar`, {
      method: 'POST',
      body: conArchivo(datos, archivo),
    }),

  desistirLiquidacion: (id: string, motivo: string) =>
    pedir<TramiteLiquidacionDetalle>(`/tramites-liquidacion/${id}/desistir`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------------------- configuración · tipos de modificación y cadenas (150) --

  tiposModificacion: () => pedir<TipoModificacionConfigurable[]>('/configuracion/tipos-modificacion'),

  guardarTipoModificacion: (datos: GuardarTipoModificacion) =>
    pedir<TipoModificacionConfigurable>('/configuracion/tipos-modificacion', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  retirarTipoModificacion: (codigo: string) =>
    pedir<TipoModificacionConfigurable>(`/configuracion/tipos-modificacion/${encodeURIComponent(codigo)}/retirar`, {
      method: 'PUT',
      body: JSON.stringify({}),
    }),

  /** Configuración › Trámites: cadenas y puesto que elabora (157). */
  configuracionTramites: () => pedir<ConfiguracionDeTramites>('/configuracion/tramites'),

  guardarConfiguracionTramite: (
    tramite: string,
    datos: { cadenaRevisionId: string | null; cadenaVistoBuenoId: string | null; puestoElaboraId: string },
  ) =>
    pedir<ConfiguracionDeTramites>(`/configuracion/tramites/${tramite}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  // ------------- configuración · tipos de póliza y de amparo (8.4, 145) -----

  /** Los tipos de póliza, incluidos los retirados. */
  tiposPoliza: () => pedir<TipoPolizaConfigurable[]>('/configuracion/tipos-poliza'),

  /** Crea un tipo de póliza o ajusta el que ya existe con ese código. */
  guardarTipoPoliza: (datos: GuardarTipoPoliza) =>
    pedir<TipoPolizaConfigurable>('/configuracion/tipos-poliza', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Lo deja de ofrecer; las garantías que lo usaron lo conservan. */
  retirarTipoPoliza: (codigo: string) =>
    pedir<TipoPolizaConfigurable>(`/configuracion/tipos-poliza/${encodeURIComponent(codigo)}/retirar`, {
      method: 'PUT',
      body: JSON.stringify({}),
    }),

  /** Los tipos de amparo (coberturas), incluidos los retirados. */
  tiposAmparo: () => pedir<TipoAmparoConfigurable[]>('/configuracion/tipos-amparo'),

  /** Crea un tipo de amparo o ajusta el que ya existe con ese código. */
  guardarTipoAmparo: (datos: GuardarTipoAmparo) =>
    pedir<TipoAmparoConfigurable>('/configuracion/tipos-amparo', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Lo deja de ofrecer; los amparos ya registrados lo conservan. */
  retirarTipoAmparo: (codigo: string) =>
    pedir<TipoAmparoConfigurable>(`/configuracion/tipos-amparo/${encodeURIComponent(codigo)}/retirar`, {
      method: 'PUT',
      body: JSON.stringify({}),
    }),

  /** Actividades marcadas según apliquen o no a la modalidad. */
  actividadesDeModalidad: (modalidad: string) =>
    pedir<ActividadAplicable[]>(`/configuracion/actividades/modalidad/${modalidad}`),

  // ---------------------------------------- configuracion · escritura ----

  /** Corrige el texto de una actividad y sus parametros de tramite. */
  actualizarActividad: (
    numeral: string,
    datos: {
      nombre: string;
      descripcion?: string;
      activa?: boolean;
      // Ausente conserva lo guardado; null lo borra. Enviar siempre todos
      // haria que corregir una errata en el nombre vaciara el plazo.
      plazoDias?: number | null;
      responsableCargo?: string | null;
      alertaDiasAntes?: number | null;
    },
  ) =>
    pedir<ActividadCatalogo>(`/configuracion/actividades/${numeral}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /** Marca si la actividad aplica a una modalidad; llega también a los procesos vivos. */
  cambiarAplicabilidad: (
    numeral: string,
    datos: { modalidad: string; aplica: boolean; motivo?: string },
  ) =>
    pedir<CambioDeAplicabilidad>(`/configuracion/actividades/${numeral}/aplicabilidad`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /**
   * La rejilla completa: cada actividad contra cada modalidad.
   *
   * Una sola peticion para toda la tabla: pedirla actividad por actividad
   * costaba 63 llamadas para dibujar una pantalla.
   */
  matriz: () => pedir<Matriz>('/configuracion/matriz'),

  /**
   * Lo que puede hacer quien mira, y dónde (migración 083).
   *
   * Son los mismos alcances que evalúa el guard, así que la pantalla no puede
   * ofrecer algo que la API luego niegue.
   */
  alcanceMio: () => pedir<AlcanceMio>('/alcance/mio'),

  /** Qué roles responden por cada punto, para decir a quién le toca. */
  responsables: () => pedir<ResponsableDeLugar[]>('/alcance/responsables'),

  /** La matriz de permisos por etapa de todos los roles del módulo. */
  alcanceRoles: () => pedir<RolConAlcance[]>('/alcance/roles'),

  /** Reemplaza el alcance de un rol; el permiso de cada acción sigue en el backoffice. */
  guardarAlcanceRol: (rolId: string, alcances: AlcanceVista[]) =>
    pedir<RolConAlcance>(`/alcance/roles/${rolId}`, {
      method: 'PUT',
      body: JSON.stringify({ alcances: alcances.map(({ accion, lugar }) => ({ accion, lugar })) }),
    }),

  /** Lo que la actividad le pide al gestor. */
  campos: (numeral: string) =>
    pedir<CampoConfigurable[]>(`/configuracion/actividades/${numeral}/campos`),

  crearCampo: (numeral: string, datos: { tipo: string; etiqueta: string }) =>
    pedir<CampoConfigurable>(`/configuracion/actividades/${numeral}/campos`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Formatos del SIG registrados, opcionalmente los de una actividad. */
  plantillas: (numeral?: string) =>
    pedir<PlantillaFormato[]>(
      `/configuracion/plantillas${numeral ? `?numeral=${encodeURIComponent(numeral)}` : ''}`,
    ),

  /** Registra un formato con su archivo. El multipart lo arma quien llama. */
  guardarPlantilla: (cuerpo: FormData) =>
    pedir<PlantillaFormato>('/configuracion/plantillas', {
      method: 'POST',
      body: cuerpo,
    }),

  /**
   * Corrige un formato, reemplaza su archivo o lo retira de circulación.
   *
   * Solo viaja lo que se manda: retirar un formato y corregir su nombre son
   * gestos distintos, y uno no debe arrastrar al otro. Con `FormData` el
   * archivo viaja en la misma llamada.
   */
  editarPlantilla: (id: string, datos: FormData | { activo: boolean }) =>
    pedir<PlantillaFormato>(`/configuracion/plantillas/${id}`, {
      method: 'PUT',
      body: datos instanceof FormData ? datos : JSON.stringify(datos),
    }),

  // --------------------------- documentos requeridos por actividad --------

  /** Los documentos que pide una actividad, activos e inactivos (EFDS-2066). */
  documentosRequeridos: (numeral?: string) =>
    pedir<DocumentoRequeridoConfig[]>(
      `/configuracion/documentos-requeridos${
        numeral ? `?numeral=${encodeURIComponent(numeral)}` : ''
      }`,
    ),

  /** Pide un documento nuevo en una actividad. */
  crearDocumentoRequerido: (datos: DatosDocumentoRequerido & { numeral: string; nombre: string }) =>
    pedir<DocumentoRequeridoConfig>('/configuracion/documentos-requeridos', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Corrige, reordena o deja de pedir un documento. */
  actualizarDocumentoRequerido: (id: string, datos: DatosDocumentoRequerido) =>
    pedir<DocumentoRequeridoConfig>(`/configuracion/documentos-requeridos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /** Las categorías de documentos (168), activas y retiradas: las carpetas del .ZIP. */
  categoriasDocumento: () => pedir<CategoriaDocumento[]>('/configuracion/categorias-documento'),

  crearCategoriaDocumento: (datos: { nombre: string; orden?: number }) =>
    pedir<CategoriaDocumento>('/configuracion/categorias-documento', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** Renombra, reordena o retira una categoría. */
  actualizarCategoriaDocumento: (
    id: string,
    datos: { nombre?: string; orden?: number; activa?: boolean; guardaCdp?: boolean },
  ) =>
    pedir<CategoriaDocumento>(`/configuracion/categorias-documento/${id}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /**
   * Todos los documentos vigentes del expediente en un .ZIP, por categoría
   * (168). Con `numeral`, solo los de esa actividad. Por `fetch` con la cookie,
   * como el resto de descargas, y se entrega con el nombre que manda el servidor.
   */
  descargarExpedienteZip: async (procesoId: string, numeral?: string): Promise<{ blob: Blob; nombre: string }> => {
    const consulta = numeral ? `?numeral=${encodeURIComponent(numeral)}` : '';
    const res = await fetch(`${getApiGatewayBaseUrl()}${SERVICE_PREFIX}/procesos/${procesoId}/expediente/zip${consulta}`, {
      credentials: 'include',
    });
    if (res.status === 401) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
    if (!res.ok) {
      const cuerpo = await res.json().catch(() => ({}));
      throw new Error(cuerpo?.message ?? `No se pudo armar el .ZIP (error ${res.status})`);
    }
    const disposicion = res.headers.get('Content-Disposition') ?? '';
    const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposicion)?.[1];
    const plano = /filename="([^"]+)"/i.exec(disposicion)?.[1];
    const nombre = utf8 ? decodeURIComponent(utf8) : (plano ?? 'expediente.zip');
    return { blob: await res.blob(), nombre };
  },

  /** Pide el mismo documento, con su plantilla y su alcance, en otra actividad. */
  copiarDocumentoRequerido: (id: string, numeral: string) =>
    pedir<DocumentoRequeridoConfig>(`/configuracion/documentos-requeridos/${id}/copiar`, {
      method: 'POST',
      body: JSON.stringify({ numeral }),
    }),

  /** Cambia el texto que lee el gestor, o deja de pedir el campo. */
  actualizarCampo: (
    id: string,
    datos: { etiqueta: string; ayuda?: string; obligatorio?: boolean; activo?: boolean },
  ) =>
    pedir<CampoConfigurable>(`/configuracion/campos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  // ----------------------------------- evaluación de ofertas (actividad 6.3) ---

  /**
   * Estado de la evaluación: las ofertas de la lista publicada, el resultado
   * que registró el comité con su informe y sus evidencias, y si quien consulta
   * integra ese comité.
   */
  evaluacion: (procesoId: string) =>
    pedir<EstadoEvaluacion>(`/procesos/${procesoId}/evaluacion`),

  /**
   * Registra el resultado con el informe del comité.
   *
   * Va como multipart porque el informe viaja en la misma petición: sin él el
   * resultado sería la opinión de quien lo digitó. Los números se envían solo
   * cuando vienen —`FormData` los convertiría en cadena vacía, y una escala en
   * blanco no es un cero.
   */
  registrarResultadoEvaluacion: (procesoId: string, datos: RegistrarResultado, informe: File[]) =>
    pedir<EstadoEvaluacion>(`/procesos/${procesoId}/evaluacion/resultado`, {
      method: 'POST',
      body: cuerpoDelInforme(datos, informe),
    }),

  /** Vuelve a cargar el informe preliminar; el anterior queda con su motivo (EFDS-1157). */
  actualizarInformeEvaluacion: (
    procesoId: string,
    datos: RegistrarResultado & { motivo: string },
    informe: File[],
  ) => {
    const cuerpo = cuerpoDelInforme(datos, informe);
    cuerpo.append('motivo', datos.motivo);
    return pedir<EstadoEvaluacion>(`/procesos/${procesoId}/evaluacion/resultado/actualizar`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Deja sin efecto el resultado vigente; el anterior queda con su motivo. */
  rectificarResultadoEvaluacion: (procesoId: string, motivo: string) =>
    pedir<EstadoEvaluacion>(`/procesos/${procesoId}/evaluacion/resultado/rectificar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** Una evidencia a la vez: cada una la sube quien la produjo. */
  cargarEvidenciaEvaluacion: (procesoId: string, descripcion: string, archivo: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);
    cuerpo.append('descripcion', descripcion);

    return pedir<EstadoEvaluacion>(`/procesos/${procesoId}/evaluacion/resultado/evidencias`, {
      method: 'POST',
      body: cuerpo,
    });
  },


  // --------------------- traslado del informe y subsanaciones (6.4 a 6.6) ---

  /**
   * Estado del traslado: el informe en juego con su resultado congelado, el
   * plazo que se le aplicó y lo que queda de término.
   */
  traslado: (procesoId: string) => pedir<EstadoTraslado>(`/procesos/${procesoId}/traslado`),

  /**
   * Genera el informe preliminar congelando el resultado del comité.
   *
   * El archivo es opcional: volver a llamarlo sin adjuntar vuelve a tomar la
   * fotografía —porque el comité rectificó— conservando el documento que ya
   * estaba cargado.
   */
  generarInformeTraslado: (procesoId: string, observacion: string, informe: File | null) => {
    const cuerpo = new FormData();
    if (informe) cuerpo.append('file', informe);
    if (observacion.trim()) cuerpo.append('observacion', observacion.trim());

    return pedir<EstadoTraslado>(`/procesos/${procesoId}/traslado/informe`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /**
   * Publica y traslada el informe, con lo que abre el término.
   *
   * La evidencia va en la misma petición: no hay integración con SECOP II, así
   * que el soporte es lo que prueba la publicación.
   */
  trasladarInforme: (
    procesoId: string,
    medioPublicacion: string,
    evidencia: File,
    firma?: EvidenciaFirmaOtp,
    /** Enlace del proceso y observaciones del traslado (138). */
    extra: { enlaceProceso?: string; observaciones?: string } = {},
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    cuerpo.append('medioPublicacion', medioPublicacion);
    if (extra.enlaceProceso?.trim()) cuerpo.append('enlaceProceso', extra.enlaceProceso.trim());
    if (extra.observaciones?.trim()) cuerpo.append('observaciones', extra.observaciones.trim());
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoTraslado>(`/procesos/${procesoId}/traslado/trasladar`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Deja sin efecto el informe en juego; el anulado queda con su motivo. */
  anularInformeTraslado: (procesoId: string, motivo: string) =>
    pedir<EstadoTraslado>(`/procesos/${procesoId}/traslado/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** Lo presentado contra el informe trasladado, con sus respuestas. */
  subsanaciones: (procesoId: string) =>
    pedir<EstadoSubsanaciones>(`/procesos/${procesoId}/traslado/subsanaciones`),

  /** Da por terminado el término de subsanaciones, para probar sin esperar. */
  terminarPlazoTraslado: (procesoId: string) =>
    pedir<EstadoSubsanaciones>(`/procesos/${procesoId}/traslado/subsanaciones/plazo/terminar`, {
      method: 'POST',
    }),

  /** Transcribe lo que presentó un oferente, con su soporte. */
  registrarSubsanacion: (procesoId: string, datos: RegistrarSubsanacion, soportes: File[]) => {
    const cuerpo = new FormData();
    soportes.forEach((archivo) => cuerpo.append('files', archivo));
    cuerpo.append('oferenteId', datos.oferenteId);
    cuerpo.append('tipo', datos.tipo);
    cuerpo.append('fechaPresentacion', datos.fechaPresentacion);
    cuerpo.append('asunto', datos.asunto);

    return pedir<EstadoSubsanaciones>(`/procesos/${procesoId}/traslado/subsanaciones`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Responde un escrito. El documento por dimensión es opcional. */
  responderSubsanacion: (
    procesoId: string,
    subsanacionId: string,
    datos: { aceptada: boolean; respuesta: string; firma?: EvidenciaFirmaOtp },
    documento: File | null,
  ) => {
    const cuerpo = new FormData();
    if (documento) cuerpo.append('file', documento);
    cuerpo.append('aceptada', String(datos.aceptada));
    cuerpo.append('respuesta', datos.respuesta);
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoSubsanaciones>(
      `/procesos/${procesoId}/traslado/subsanaciones/${subsanacionId}/responder`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Da por agotado el término: exige plazo vencido y nada sin responder. */
  cerrarTraslado: (procesoId: string, nota: string, firma?: EvidenciaFirmaOtp) =>
    pedir<EstadoSubsanaciones>(`/procesos/${procesoId}/traslado/subsanaciones/cerrar`, {
      method: 'POST',
      body: JSON.stringify({ ...(nota.trim() ? { nota: nota.trim() } : {}), firma }),
    }),


  // ---------------------------------------- adjudicación, etapa 7 (7.1-7.3) ---

  /** La audiencia registrada, sus piezas y los sobres abiertos. */
  audienciaAdjudicacion: (procesoId: string) =>
    pedir<EstadoAudienciaAdjudicacion>(`/procesos/${procesoId}/adjudicacion/audiencia`),

  /** Registra que la audiencia se celebró, con su acta. */
  celebrarAudiencia: (
    procesoId: string,
    datos: {
      celebradaAt: string;
      presididaPor: string;
      resumen?: string;
      firma?: EvidenciaFirmaOtp;
    },
    acta: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', acta);
    cuerpo.append('celebradaAt', datos.celebradaAt);
    cuerpo.append('presididaPor', datos.presididaPor);
    if (datos.resumen?.trim()) cuerpo.append('resumen', datos.resumen.trim());
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoAudienciaAdjudicacion>(`/procesos/${procesoId}/adjudicacion/audiencia`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  /** Una grabación, una observación con su respuesta, o un anexo. */
  cargarPiezaAudiencia: (
    procesoId: string,
    datos: { tipo: TipoPiezaAudiencia; descripcion: string },
    archivo: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);
    cuerpo.append('tipo', datos.tipo);
    cuerpo.append('descripcion', datos.descripcion);

    return pedir<EstadoAudienciaAdjudicacion>(
      `/procesos/${procesoId}/adjudicacion/audiencia/piezas`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Abre el sobre económico de una oferta; la evidencia es opcional. */
  abrirSobreEconomico: (
    procesoId: string,
    datos: {
      oferenteId: string;
      valorOfertado: number;
      observacion?: string;
      firma?: EvidenciaFirmaOtp;
    },
    evidencia: File | null,
  ) => {
    const cuerpo = new FormData();
    if (evidencia) cuerpo.append('file', evidencia);
    cuerpo.append('oferenteId', datos.oferenteId);
    cuerpo.append('valorOfertado', String(datos.valorOfertado));
    if (datos.observacion?.trim()) cuerpo.append('observacion', datos.observacion.trim());
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoAudienciaAdjudicacion>(
      `/procesos/${procesoId}/adjudicacion/audiencia/sobres`,
      { method: 'POST', body: cuerpo },
    );
  },

  anularAudiencia: (procesoId: string, motivo: string) =>
    pedir<EstadoAudienciaAdjudicacion>(`/procesos/${procesoId}/adjudicacion/audiencia/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** El informe definitivo, con lo que cambió desde el preliminar. */
  informeDefinitivo: (procesoId: string) =>
    pedir<EstadoInformeDefinitivoProceso>(
      `/procesos/${procesoId}/adjudicacion/informe-definitivo`,
    ),

  /** Congela el resultado vigente del comité. El archivo es opcional. */
  generarInformeDefinitivo: (
    procesoId: string,
    informe: File | null,
    motivo?: string,
    /** La ganadora se decide en el definitivo (EFDS-1157). */
    decision: {
      oferenteId?: string;
      valorEvaluado?: number;
      justificacion?: string;
      /** Por qué cambia frente al preliminar (138). */
      justificacionCambios?: string;
    } = {},
    /** Documentos adicionales, opcionales (138). */
    anexos: File[] = [],
  ) => {
    const cuerpo = new FormData();
    if (informe) cuerpo.append('file', informe);
    for (const anexo of anexos) cuerpo.append('anexos', anexo);
    if (decision.justificacionCambios?.trim()) {
      cuerpo.append('justificacionCambios', decision.justificacionCambios.trim());
    }
    // Actualizar un informe que ya existe pide motivo (EFDS-1159).
    if (motivo?.trim()) cuerpo.append('motivo', motivo.trim());
    if (decision.oferenteId) cuerpo.append('oferenteId', decision.oferenteId);
    if (decision.valorEvaluado != null) cuerpo.append('valorEvaluado', String(decision.valorEvaluado));
    if (decision.justificacion?.trim()) cuerpo.append('justificacion', decision.justificacion.trim());

    return pedir<EstadoInformeDefinitivoProceso>(
      `/procesos/${procesoId}/adjudicacion/informe-definitivo`,
      { method: 'POST', body: cuerpo },
    );
  },

  publicarInformeDefinitivo: (
    procesoId: string,
    enlace: string,
    evidencia: File,
    firma?: EvidenciaFirmaOtp,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    cuerpo.append('enlace', enlace);
    if (firma) cuerpo.append('firma', JSON.stringify(firma));

    return pedir<EstadoInformeDefinitivoProceso>(
      `/procesos/${procesoId}/adjudicacion/informe-definitivo/publicar`,
      { method: 'POST', body: cuerpo },
    );
  },

  anularInformeDefinitivo: (procesoId: string, motivo: string) =>
    pedir<EstadoInformeDefinitivoProceso>(
      `/procesos/${procesoId}/adjudicacion/informe-definitivo/anular`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  /** El acto vigente y la ganadora que propone el informe definitivo. */
  adjudicacion: (procesoId: string) =>
    pedir<EstadoAdjudicacion>(`/procesos/${procesoId}/adjudicacion/acto`),

  /**
   * Emite la resolución de adjudicación.
   *
   * La justificación solo se envía cuando el adjudicatario no es la ganadora
   * del informe: el backend la exige ahí y solo ahí.
   */
  adjudicar: (procesoId: string, datos: Adjudicar, acto: File) => {
    const cuerpo = new FormData();
    cuerpo.append('file', acto);
    if (datos.oferenteId) cuerpo.append('oferenteId', datos.oferenteId);
    if (datos.contratistaNombre) cuerpo.append('contratistaNombre', datos.contratistaNombre);
    if (datos.contratistaDocumento) cuerpo.append('contratistaDocumento', datos.contratistaDocumento);
    if (datos.contratistaTipo) cuerpo.append('contratistaTipo', datos.contratistaTipo);
    cuerpo.append('numeroActo', datos.numeroActo);
    cuerpo.append('fechaActo', datos.fechaActo);
    cuerpo.append('valorAdjudicado', String(datos.valorAdjudicado));
    if (datos.correoContratista?.trim()) cuerpo.append('correoContratista', datos.correoContratista.trim());
    if (datos.justificacion?.trim()) cuerpo.append('justificacion', datos.justificacion.trim());
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoAdjudicacion>(`/procesos/${procesoId}/adjudicacion/acto`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  publicarActoAdjudicacion: (
    procesoId: string,
    datos: { medioPublicacion: string; notificadoAt?: string },
    evidencia: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    cuerpo.append('medioPublicacion', datos.medioPublicacion);
    if (datos.notificadoAt) cuerpo.append('notificadoAt', datos.notificadoAt);

    return pedir<EstadoAdjudicacion>(`/procesos/${procesoId}/adjudicacion/acto/publicar`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  revocarActoAdjudicacion: (procesoId: string, motivo: string) =>
    pedir<EstadoAdjudicacion>(`/procesos/${procesoId}/adjudicacion/acto/revocar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------------------------------------- declaratoria desierta (EFDS-1160) --

  /** La declaratoria vigente, qué causal cabe y qué impide declarar. */
  declaratoriaDesierta: (procesoId: string) =>
    pedir<EstadoDeclaratoriaDesierta>(`/procesos/${procesoId}/adjudicacion/desierta`),

  /**
   * Declara desierto el proceso y lo cierra.
   *
   * El informe del comité va solo cuando la causal es que ninguna oferta quedó
   * habilitada: sin ofertas no hay comité que haya evaluado nada. La
   * justificación, solo cuando el comité ya había registrado una ganadora.
   */
  declararDesierto: (
    procesoId: string,
    datos: DeclararDesierto,
    acto: File,
    informeComite: File | null,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('acto', acto);
    if (informeComite) cuerpo.append('informeComite', informeComite);
    cuerpo.append('causal', datos.causal);
    cuerpo.append('motivo', datos.motivo);
    cuerpo.append('numeroActo', datos.numeroActo);
    cuerpo.append('fechaActo', datos.fechaActo);
    if (datos.justificacion?.trim()) cuerpo.append('justificacion', datos.justificacion.trim());

    return pedir<EstadoDeclaratoriaDesierta>(`/procesos/${procesoId}/adjudicacion/desierta`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  publicarDeclaratoriaDesierta: (
    procesoId: string,
    datos: { medioPublicacion: string; notificadaAt?: string },
    evidencia: File,
  ) => {
    const cuerpo = new FormData();
    cuerpo.append('file', evidencia);
    cuerpo.append('medioPublicacion', datos.medioPublicacion);
    if (datos.notificadaAt) cuerpo.append('notificadaAt', datos.notificadaAt);

    return pedir<EstadoDeclaratoriaDesierta>(
      `/procesos/${procesoId}/adjudicacion/desierta/publicar`,
      { method: 'POST', body: cuerpo },
    );
  },

  revocarDeclaratoriaDesierta: (procesoId: string, motivo: string) =>
    pedir<EstadoDeclaratoriaDesierta>(`/procesos/${procesoId}/adjudicacion/desierta/revocar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  // ------ actividades sin historia propia · registro con soporte (051) ------

  /** El registro vigente de una actividad, su soporte y si aplica a la modalidad. */
  registroActividad: (procesoId: string, numeral: string) =>
    pedir<EstadoRegistroActividad>(`/procesos/${procesoId}/actividades/${numeral}/registro`),

  /**
   * Deja constancia de que la actividad ocurrio.
   *
   * Va como multipart porque el soporte viaja en la misma peticion, y es
   * opcional: cuales lo exigen lo dice el parametro, no la pantalla.
   */
  registrarActividad: (
    procesoId: string,
    numeral: string,
    datos: DatosRegistroActividad,
    soporte?: File | null,
  ) => {
    const cuerpo = new FormData();
    if (soporte) cuerpo.append('file', soporte);
    cuerpo.append('fecha', datos.fecha);
    cuerpo.append('nota', datos.nota);
    if (datos.datos) cuerpo.append('datos', JSON.stringify(datos.datos));
    if (datos.firma) cuerpo.append('firma', JSON.stringify(datos.firma));

    return pedir<EstadoRegistroActividad>(
      `/procesos/${procesoId}/actividades/${numeral}/registro`,
      { method: 'POST', body: cuerpo },
    );
  },

  /** Anula el registro vigente; la actividad vuelve al riel sin cumplir. */
  anularRegistroActividad: (procesoId: string, numeral: string, motivo: string) =>
    pedir<EstadoRegistroActividad>(
      `/procesos/${procesoId}/actividades/${numeral}/registro/anular`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  // ------------------- presunto incumplimiento (transversal) --------------

  /** Casos abiertos sobre el contrato y si se puede abrir uno nuevo. */
  incumplimiento: (procesoId: string) =>
    pedir<EstadoIncumplimiento>(`/procesos/${procesoId}/incumplimiento`),

  /**
   * Reporta un presunto incumplimiento.
   *
   * El soporte va aparte y es opcional: a diferencia del seguimiento, aquí el
   * documento no es la razón de ser del registro.
   */
  reportarIncumplimiento: (
    procesoId: string,
    datos: DatosIncumplimiento,
    soporte?: File | null,
  ) => {
    const cuerpo = new FormData();
    if (soporte) cuerpo.append('file', soporte);

    for (const [clave, valor] of Object.entries(datos)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        cuerpo.append(clave, String(valor));
      }
    }

    return pedir<EstadoIncumplimiento>(`/procesos/${procesoId}/incumplimiento`, {
      method: 'POST',
      body: cuerpo,
    });
  },

  // ------------------- trámite sancionatorio (EFDS-1181) ------------------

  /**
   * Abre el trámite del caso con su resolución.
   *
   * El documento va aparte y es obligatorio: una resolución **es** el
   * documento, y registrarla sin él dejaría al expediente afirmando que la
   * entidad resolvió algo que no puede mostrar.
   */
  abrirTramite: (procesoId: string, casoId: string, datos: DatosResolucion, resolucion: File) =>
    pedir<EstadoIncumplimiento>(`/procesos/${procesoId}/incumplimiento/${casoId}/abrir`, {
      method: 'POST',
      body: conArchivo(datos, resolucion),
    }),

  /** Cita a audiencia sancionatoria; la fecha es la única del módulo que mira adelante. */
  citarAudienciaSancionatoria: (procesoId: string, casoId: string, datos: DatosCitacion, citacion: File) =>
    pedir<EstadoIncumplimiento>(`/procesos/${procesoId}/incumplimiento/${casoId}/audiencias`, {
      method: 'POST',
      body: conArchivo(datos, citacion),
    }),

  /**
   * Registra la audiencia sancionatoria celebrada; el acta prueba que el
   * contratista fue oído.
   *
   * El nombre lleva el apellido porque `celebrarAudiencia` ya es la de
   * adjudicación (EFDS-1159), que no tiene nada que ver con esta.
   */
  celebrarAudienciaSancionatoria: (
    procesoId: string,
    casoId: string,
    audienciaId: string,
    datos: DatosAudienciaCelebrada,
    acta: File,
  ) =>
    pedir<EstadoIncumplimiento>(
      `/procesos/${procesoId}/incumplimiento/${casoId}/audiencias/${audienciaId}/celebrar`,
      { method: 'POST', body: conArchivo(datos, acta) },
    ),

  /** Registra que la audiencia no se celebró: suspendida para citar otra, o cancelada. */
  cerrarAudienciaSinCelebrar: (
    procesoId: string,
    casoId: string,
    audienciaId: string,
    desenlace: 'suspender' | 'cancelar',
    motivo: string,
  ) =>
    pedir<EstadoIncumplimiento>(
      `/procesos/${procesoId}/incumplimiento/${casoId}/audiencias/${audienciaId}/${desenlace}`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  /** Decide el caso: lo archiva, declara el incumplimiento o declara la caducidad. */
  decidirCaso: (procesoId: string, casoId: string, datos: DatosDecision, resolucion: File) =>
    pedir<EstadoIncumplimiento>(`/procesos/${procesoId}/incumplimiento/${casoId}/decidir`, {
      method: 'POST',
      body: conArchivo(datos, resolucion),
    }),

  /** Registra la notificación de la resolución y, cuando la hay, su firmeza. */
  notificarResolucion: (
    procesoId: string,
    casoId: string,
    resolucionId: string,
    datos: DatosNotificacion,
  ) =>
    pedir<EstadoIncumplimiento>(
      `/procesos/${procesoId}/incumplimiento/${casoId}/resoluciones/${resolucionId}/notificar`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),

  /** Revoca una resolución y deshace lo que hizo; no se borra del expediente. */
  revocarResolucion: (procesoId: string, casoId: string, resolucionId: string, motivo: string) =>
    pedir<EstadoIncumplimiento>(
      `/procesos/${procesoId}/incumplimiento/${casoId}/resoluciones/${resolucionId}/revocar`,
      { method: 'POST', body: JSON.stringify({ motivo }) },
    ),

  /** Expediente completo del proceso para auditoría (EFDS-1186). */
  auditoria: (procesoId: string) =>
    pedir<ExpedienteAuditoria>(`/procesos/${procesoId}/auditoria`),

  /** Vencimientos próximos y ya cumplidos (EFDS-1185). */
  /**
   * Sin `dias` rige la anticipación configurada de cada tipo de vencimiento;
   * con un número, la misma para todos, que es lo que fija el selector.
   */
  alertas: (dias: number | null = null) =>
    pedir<AlertaVencimiento[]>(dias === null ? '/alertas' : `/alertas?dias=${dias}`),

  /** Anticipación, tolerancia y hora del aviso diario (EFDS-1183). */
  parametrosAlerta: () => pedir<ParametroAlerta[]>('/alertas/parametros'),

  /** Cronograma por etapas macro de la 5.2 (135). */
  cronograma: (procesoId: string) =>
    pedir<CronogramaPorEtapas>(`/procesos/${procesoId}/cronograma`),

  /** Guarda el cronograma entero; las etapas sin fecha de fin se quitan. */
  guardarCronograma: (
    procesoId: string,
    etapas: { etapa: number; fechaInicio: string | null; fechaFin: string | null; nota: string | null }[],
  ) =>
    pedir<CronogramaPorEtapas>(`/procesos/${procesoId}/cronograma`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ etapas }),
    }),

  /**
   * Guarda el cronograma por actividad entero (138); lo del flujo que va sin
   * fecha de fin se quita, y las propias que no van se borran (139).
   */
  guardarCronogramaActividades: (
    procesoId: string,
    actividades: {
      /** Las del flujo; una propia va sin numeral, con nombre y etapa (139). */
      numeral?: string | null;
      id?: string | null;
      nombre?: string | null;
      etapa?: number | null;
      fechaInicio: string | null;
      fechaFin: string | null;
      diasAntes: number | null;
      avisarA: string[];
      canal: string;
      correos: string[];
      nota: string | null;
    }[],
    origen: { adendaId?: string; motivo?: string } = {},
  ) =>
    pedir<CronogramaPorEtapas>(`/procesos/${procesoId}/cronograma/actividades`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actividades,
        ...(origen.adendaId ? { adendaId: origen.adendaId } : {}),
        ...(origen.motivo?.trim() ? { motivo: origen.motivo.trim() } : {}),
      }),
    }),

  /** Cuántas etapas y actividades salen en el cronograma predeterminado de cada modalidad (144). */
  resumenCronogramaPredeterminado: () =>
    pedir<ResumenPredeterminado[]>('/configuracion/cronograma-predeterminado'),

  /** Qué etapas y actividades salen por defecto en el cronograma de una modalidad (140). */
  cronogramaPredeterminado: (modalidad: string) =>
    pedir<CronogramaPredeterminado>(`/configuracion/cronograma-predeterminado/${modalidad}`),

  /** Reemplaza el cronograma predeterminado de la modalidad entero (144). */
  guardarCronogramaPredeterminado: (
    modalidad: string,
    datos: { etapas: number[]; numerales: string[]; propias: PropiaPredeterminada[] },
  ) =>
    pedir<CronogramaPredeterminado>(`/configuracion/cronograma-predeterminado/${modalidad}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    }),

  /** Lo que sale por defecto en el cronograma del proceso, según su modalidad (144). */
  predeterminadoDelProceso: (procesoId: string) =>
    pedir<PredeterminadoDelProceso>(`/procesos/${procesoId}/cronograma/predeterminado`),

  /** Marca o desmarca cumplida una actividad propia del cronograma (139). */
  marcarCumplidaCronograma: (procesoId: string, actividadId: string, cumplida: boolean) =>
    pedir<CronogramaPorEtapas>(`/procesos/${procesoId}/cronograma/actividades/${actividadId}/cumplida`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cumplida }),
    }),

  guardarParametrosAlerta: (cambios: Record<string, number>) =>
    pedir<ParametroAlerta[]>('/alertas/parametros', {
      method: 'PUT',
      body: JSON.stringify(cambios),
    }),

  /** Buzones de la entidad que reciben copia de los correos del módulo (138). */
  correosInstitucionales: () => pedir<CorreoInstitucional[]>('/alertas/correos'),

  guardarCorreosInstitucionales: (cambios: Record<string, string | null>) =>
    pedir<CorreoInstitucional[]>('/alertas/correos', {
      method: 'PUT',
      body: JSON.stringify(cambios),
    }),

  /** Los avisos de una actividad: si avisa de cada cosa y a quién (EFDS-1183). */
  avisosDeActividad: (numeral: string) => pedir<ConfiguracionAvisos>(`/configuracion/actividades/${encodeURIComponent(numeral)}/avisos`),

  guardarAvisoDeActividad: (numeral: string, evento: EventoAviso, cambios: CambiosAviso) =>
    pedir<ConfiguracionAvisos>(`/configuracion/actividades/${encodeURIComponent(numeral)}/avisos/${evento}`, {
      method: 'PUT',
      body: JSON.stringify(cambios),
    }),

  /** Enciende o apaga el correo de los avisos de una actividad. */
  guardarCorreoDeActividad: (numeral: string, porCorreo: boolean) =>
    pedir<ConfiguracionAvisos>(`/configuracion/actividades/${encodeURIComponent(numeral)}/correo`, {
      method: 'PUT',
      body: JSON.stringify({ porCorreo }),
    }),

  /** Las dependencias de la ESAP, del catálogo de la plataforma. */
  dependencias: () => pedir<Dependencia[]>('/configuracion/dependencias'),

  /** Deshace lo cambiado en un aviso: vuelve a regir lo sugerido. */
  restablecerAvisoDeActividad: (numeral: string, evento: EventoAviso) =>
    pedir<ConfiguracionAvisos>(`/configuracion/actividades/${encodeURIComponent(numeral)}/avisos/${evento}`, { method: 'DELETE' }),

  /** Indicadores de gestión de la contratación (EFDS-1189). */
  estadisticas: (filtros: Partial<FiltrosEstadisticas> = {}) =>
    pedir<EstadisticasGestion>(`/estadisticas${consultaEstadisticas(filtros)}`),

  /**
   * El mismo reporte, descargable.
   *
   * Devuelve la URL en vez de descargar: la descarga la hace el navegador con
   * un enlace, que es lo que le pone el nombre al archivo y muestra la barra de
   * progreso. Traerlo con `fetch` obligaría a rearmar todo eso a mano.
   */
  urlEstadisticasCsv: (filtros: Partial<FiltrosEstadisticas> = {}) =>
    `${getApiGatewayBaseUrl()}${SERVICE_PREFIX}/estadisticas/csv${consultaEstadisticas(filtros)}`,

  // ------------------------------------ aprobación de actividades (EFDS-1183)
  //
  // Un solo juego de métodos para las 63 actividades: el numeral viaja en la
  // ruta y la regla configurada dice quién aprueba, así que marcar una
  // actividad nueva no exige tocar el servicio.

  /** Cómo está configurada la aprobación de una actividad, para el panel de configuración. */
  aprobacionDeActividad: (numeral: string, modalidad?: string | null) =>
    pedir<{
      requiereAprobacion: boolean;
      aprobadores: { clase: 'rol' | 'persona' | 'puesto'; id: string; nombre: string }[];
      /** La cadena de escalones que la aprueba, si se eligió una (migración 101). */
      cadena: { id: string; nombre: string; escalones: number; activa: boolean } | null;
      /** La versión del flujo que se muestra: el borrador si lo hay (111). */
      editando?: 'BORRADOR' | 'ACTIVA';
      /** En una modalidad, si lo hereda de la general. */
      heredada?: boolean;
    }>(
      `/configuracion/actividades/${encodeURIComponent(numeral)}/aprobacion${
        modalidad ? `?modalidad=${encodeURIComponent(modalidad)}` : ''
      }`,
    ),

  /** Con `cadenaId`, la aprueba esa cadena; si no, los roles, personas y puestos, en un escalón. */
  guardarAprobacionDeActividad: (
    numeral: string,
    datos: {
      requiereAprobacion: boolean;
      roles: string[];
      personas: string[];
      puestos?: string[];
      cadenaId?: string;
      /** Para una modalidad (111); sin ella, la general. */
      modalidad?: string | null;
      /** En una modalidad, vuelve a heredar la general. */
      usarGeneral?: boolean;
    },
  ) =>
    pedir(`/configuracion/actividades/${encodeURIComponent(numeral)}/aprobacion`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /** Si la actividad exige firma con el token institucional, para el panel de configuración. */
  firmaDeActividad: (numeral: string) =>
    pedir<{ requiereFirma: boolean }>(
      `/configuracion/actividades/${encodeURIComponent(numeral)}/firma`,
    ),

  guardarFirmaDeActividad: (numeral: string, datos: { requiereFirma: boolean }) =>
    pedir(`/configuracion/actividades/${encodeURIComponent(numeral)}/firma`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /** Quién hace la actividad: un puesto, unas personas o quien tenga el permiso (109). */
  laHaceDeActividad: (numeral: string, modalidad?: string | null) =>
    pedir<LaHaceConfig>(
      `/configuracion/actividades/${encodeURIComponent(numeral)}/quien-la-hace${
        modalidad ? `?modalidad=${encodeURIComponent(modalidad)}` : ''
      }`,
    ),

  /** Sin puesto ni personas, la vuelve a hacer cualquiera con el permiso. */
  guardarLaHaceDeActividad: (
    numeral: string,
    datos: { puestoId?: string; personas?: string[]; modalidad?: string | null; usarGeneral?: boolean },
  ) =>
    pedir<LaHaceConfig>(`/configuracion/actividades/${encodeURIComponent(numeral)}/quien-la-hace`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  // ----------------------------------------- versiones del flujo (111) ---

  /** Lo que rige en una actividad del borrador (o de la activa), para la modalidad o la general. */
  asignacionFlujo: (numeral: string, modalidad?: string | null) =>
    pedir<AsignacionFlujo>(
      `/configuracion/flujo-asignaciones/${encodeURIComponent(numeral)}${
        modalidad ? `?modalidad=${encodeURIComponent(modalidad)}` : ''
      }`,
    ),

  /**
   * Cuándo empieza la actividad (125), en el borrador. `null` en una modalidad
   * vuelve a heredar la general; en la general, vuelve a lo predeterminado.
   */
  guardarAsignacionFlujo: (
    numeral: string,
    datos: { modalidad?: string | null; secuencia: SecuenciaDelPaso | null },
  ) =>
    pedir<AsignacionFlujo>(`/configuracion/flujo-asignaciones/${encodeURIComponent(numeral)}`, {
      method: 'PUT',
      body: JSON.stringify(datos),
    }),

  /** Las versiones del flujo: la activa, el borrador y las que aún usan procesos. */
  versionesFlujo: () => pedir<VersionFlujo[]>('/configuracion/flujo-versiones'),

  /** Crea el borrador como copia de la activa (o devuelve el que hay). */
  crearBorradorFlujo: () => pedir<VersionFlujo[]>('/configuracion/flujo-versiones/borrador', { method: 'POST' }),

  descartarBorradorFlujo: () =>
    pedir<{ descartado: boolean }>('/configuracion/flujo-versiones/borrador', { method: 'DELETE' }),

  /** Lo que impide activar: del borrador si lo hay, si no de la activa. */
  validacionFlujo: () => pedir<ProblemaFlujo[]>('/configuracion/flujo-versiones/validacion'),

  /** Activa el borrador y pasa a él los procesos vivos; 409 si algo queda sin quién lo haga o lo apruebe. */
  activarFlujo: (nota?: string) =>
    pedir<ResultadoActivacionFlujo>('/configuracion/flujo-versiones/activar', {
      method: 'POST',
      body: JSON.stringify({ nota }),
    }),

  /** El flujo de una modalidad (o el general), del borrador o de la activa. */
  diagramaFlujo: (modalidad: string | null, cual?: 'BORRADOR' | 'ACTIVA') => {
    const q = new URLSearchParams();
    if (modalidad) q.set('modalidad', modalidad);
    if (cual) q.set('cual', cual);
    const texto = q.toString();
    return pedir<DiagramaFlujo>(`/configuracion/flujo-diagrama${texto ? `?${texto}` : ''}`);
  },

  /** Con qué versión corre el proceso, y la activa. */
  flujoDelProceso: (procesoId: string) => pedir<FlujoDelProceso>(`/procesos/${procesoId}/flujo`),

  /** Pasa el proceso a la versión activa, con motivo. */
  actualizarFlujoDelProceso: (procesoId: string, motivo: string) =>
    pedir<FlujoDelProceso>(`/procesos/${procesoId}/flujo/actualizar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** Los puestos del proceso, con lo que hace o aprueba cada uno (109). */
  puestos: () => pedir<Puesto[]>('/configuracion/puestos'),

  /** Lo que la configuración deja sin salida: puestos que nadie puede ocupar, actividades huérfanas. */
  diagnosticoDePuestos: () => pedir<ProblemaDePuestos[]>('/configuracion/puestos/diagnostico'),

  crearPuesto: (datos: {
    nombre: string;
    descripcion?: string | null;
    obligatorio?: boolean;
    orden?: number;
    rolId?: string | null;
    enProcesos?: boolean;
    enTramites?: boolean;
  }) =>
    pedir<Puesto>('/configuracion/puestos', { method: 'POST', body: JSON.stringify(datos) }),

  actualizarPuesto: (
    id: string,
    datos: {
      nombre?: string;
      descripcion?: string | null;
      obligatorio?: boolean;
      orden?: number;
      rolId?: string | null;
      enProcesos?: boolean;
      enTramites?: boolean;
    },
  ) => pedir<Puesto>(`/configuracion/puestos/${id}`, { method: 'PUT', body: JSON.stringify(datos) }),

  /** Le da al rol del puesto los permisos por etapa que le faltan (143). */
  completarPermisosDePuesto: (id: string) =>
    pedir<PermisosCompletados>(`/configuracion/puestos/${id}/completar-permisos`, { method: 'POST' }),

  /** No se deja mientras alguna actividad lo use. */
  archivarPuesto: (id: string) => pedir<{ archivado: boolean }>(`/configuracion/puestos/${id}`, { method: 'DELETE' }),

  /** Las cadenas de aprobación por escalones (migración 101). */
  cadenasDeAprobacion: () => pedir<CadenaDeAprobacion[]>('/configuracion/cadenas-aprobacion'),

  papelesDeEscalon: () =>
    pedir<{ codigo: PapelEscalon; nombre: string }[]>('/configuracion/cadenas-aprobacion/papeles'),

  guardarCadenaDeAprobacion: (
    id: string | null,
    datos: {
      nombre: string;
      descripcion?: string;
      escalones: EscalonConfigurado[];
      permiteMismoAprobador: boolean;
      alCorregir?: AlCorregir;
    },
  ) =>
    pedir<{ id: string }>(`/configuracion/cadenas-aprobacion${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(datos),
    }),

  archivarCadenaDeAprobacion: (id: string) =>
    pedir(`/configuracion/cadenas-aprobacion/${id}/archivar`, { method: 'PUT', body: JSON.stringify({}) }),

  /** Roles que pueden aparecer como aprobadores: los que trabajan en el módulo. */
  rolesAprobadores: () =>
    pedir<{ code: string; name: string }[]>('/configuracion/roles-aprobadores'),

  /** Si la actividad requiere aprobación y si quien mira puede darla. */
  aprobadoresDeActividad: (procesoId: string, numeral: string) =>
    pedir<{
      requiereAprobacion: boolean;
      aprobadores: { roles: string[]; personas: string[] } | null;
      puedoAprobar: boolean;
      /** Lo que quien mira puede hacer ahora en el escalón que espera (101). */
      acciones: AccionEscalon[];
      motivo: string | null;
      cadena: { nombre: string; escalones: string[] } | null;
      ronda: RondaDeAprobacion | null;
      estado: 'BORRADOR' | 'EN_REVISION' | 'APROBADO' | 'DEVUELTO' | 'NEGADO';
      esMia: boolean;
      observaciones: string | null;
      decididaPor: string | null;
    }>(`/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/aprobadores`),

  enviarAprobacion: (procesoId: string, numeral: string) =>
    pedir(`/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/enviar-aprobacion`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  retirarAprobacion: (procesoId: string, numeral: string) =>
    pedir(`/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/retirar-aprobacion`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  aprobarActividad: (
    procesoId: string,
    numeral: string,
    observaciones?: string,
    firma?: EvidenciaFirmaOtp,
  ) =>
    pedir(`/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/aprobar`, {
      method: 'POST',
      body: JSON.stringify({ observaciones, firma }),
    }),

  /** Lo que espera la decisión de quien mira: la bandeja «Por revisar». */
  porRevisar: () => pedir<ElementoPorRevisar[]>('/alertas/por-revisar'),

  /** Plazos de actividades por vencer o vencidos, para el semáforo. */
  plazos: () => pedir<PlazoDeActividad[]>('/alertas/plazos'),

  /**
   * El archivo con las correcciones de una devolución (migración 091).
   *
   * Va después de devolver y aparte: la devolución no puede quedar a medias
   * porque el archivo falle, y el servidor solo lo acepta de quien devolvió.
   */
  subirSoporteDevolucion: (procesoId: string, numeral: string, archivo: File) =>
    pedir<SoporteDeDevolucion & { id: string }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/documentos/soporte-devolucion`,
      { method: 'POST', body: conArchivo({}, archivo) },
    ),

  /**
   * Sin `devolverA` vuelve a quien la envió; con él, al escalón de la cadena
   * con ese orden (149), y la revisión sigue.
   */
  devolverActividad: (procesoId: string, numeral: string, observaciones: string, devolverA?: number | null) =>
    pedir(`/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/devolver`, {
      method: 'POST',
      body: JSON.stringify({ observaciones, devolverA: devolverA ?? undefined }),
    }),

  /**
   * Quien revisa empieza a corregir lo enviado (149): la nota le llega a quien
   * envió, y los cambios que siguen quedan anotados en ella. También para la 3.1.
   */
  abrirCorreccion: (procesoId: string, numeral: string, nota: string) =>
    pedir<{ id: string; nota: string; cambios: CambioDeCorreccion[] }>(
      `/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/correccion`,
      { method: 'POST', body: JSON.stringify({ nota }) },
    ),

  /** Solo en un escalón configurado para negar: termina el proceso (migración 101). */
  negarActividad: (procesoId: string, numeral: string, observaciones: string) =>
    pedir(`/procesos/${procesoId}/actividades/${encodeURIComponent(numeral)}/negar`, {
      method: 'POST',
      body: JSON.stringify({ observaciones }),
    }),

  /**
   * La dirección desde la que el navegador **baja** un adjunto.
   *
   * `descargar=1` es lo que le pide al controlador la cabecera `attachment`.
   * Va explícito desde que el archivo se sirve `inline` por defecto: sin él,
   * un enlace sin `target` sacaría al usuario del módulo para enseñarle el PDF
   * en la misma pestaña.
   */
  urlDescarga: (descargaUrl: string) =>
    `${archivo(descargaUrl)}?descargar=1`,

  /**
   * La misma dirección, pero para mirar el documento en vez de bajarlo.
   *
   * El controlador sirve `inline` salvo que se le pida `descargar=1`, así que
   * esta es la que abre el PDF en el visor o en una pestaña. Se separan porque
   * las cuarenta descargas del módulo son eso —descargas— y cambiarlas todas a
   * la vez dejaría a cualquier enlace sin `target` navegando fuera del módulo.
   */
  urlVista: (descargaUrl: string) => archivo(descargaUrl),

  /**
   * El documento en memoria, para enseñarlo sin salir de la pantalla.
   *
   * Va por `fetch` con la cookie de sesión y no por el `src` del visor: un
   * `iframe` que apunta al gateway es una petición de tercero, y el navegador
   * no siempre le manda la cookie —depende del `SameSite` y de si el shell y el
   * gateway comparten sitio—. Con el blob, el visor pinta lo que esta misma
   * sesión ya descargó, que es la vía que usa el resto del servicio.
   */
  contenidoDocumento: async (descargaUrl: string): Promise<Blob> => {
    const res = await fetch(archivo(descargaUrl), { credentials: 'include' });
    if (res.status === 401) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
    if (res.status === 404) throw new Error('El documento ya no está en el expediente');
    if (!res.ok) throw new Error(`No se pudo abrir el documento (error ${res.status})`);
    return res.blob();
  },
};
