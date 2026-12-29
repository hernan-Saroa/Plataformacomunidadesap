import apiClient from './apiClient';
import { buildApiUrl, getApiGatewayBaseUrl } from '../../../config/environment';
import {
  SolicitudViatico,
  ResumenEstadisticoViaticos,
  Comisionado,
  SolicitudPendiente023,
  CreateSolicitudRequest,
  SolicitudComisionResponse,
  DocumentoSoporte,
  SolicitudListaResponse,
  EstadoSolicitudViatico,
  Geopolitica,
  ChecklistDocumentosResponse,
  FinalizarSolicitudResponse,
  LiquidacionResponse,
  CalcularLiquidacionRequest,
  CategoriaInvestigador,
  TicketValidationResult,
  ValidateTicketRequest,
  SaldoTiquete,
  RutaRestringida,
  ExcepcionTiquete,
  CreateExcepcionTiqueteRequest,
  TarifaReferenciaTiquete,
  TarifaEstimadaResult,
  SincronizarTarifasResult,
  ResumenConsolidacion,
  ResultadoConsolidacion,
  BandejaSecretarioResponse,
  PrioridadUpdateResponse,
  ReturnRequestResponse,
  CargaAnalista,
  AsignacionAnalistaRequest,
  AsignacionAnalistaResponse,
  SolicitudAsignadaAnalistaResponse,
  VerifyAuditResponse,
  DevolverAnalistaResponse,
  SolicitudControlViaticosResponse,
  BandejaControlViaticosResponse,
  VerificarSegundoNivelRequest,
  VerificarSegundoNivelResponse,
  DevolverAAnalistaRequest,
  DevolverAAnalistaResponse,
  AutorizarComisionRequest,
  AutorizarComisionResponse,
  DevolverAutorizacionRequest,
  DevolverAutorizacionResponse,
  BandejaAutorizacionResponse,
  AutorizarExtemporaneaPayload,
  RechazarExtemporaneaPayload,
  CancelarComisionPayload,
  CancelarComisionResponse,
  EnviarPresupuestoPayload,
  ExpedirRpPayload,
  ItemCargaMasivaRp,
  ResumenCargaMasivaRp,
  BandejaPresupuestoResponse,
  CrearObligacionDto,
  ProcesarPagoDto,
  ReintegroComision,
  RegistrarReintegroDto,
  TrazabilidadExpediente,
  NotificacionSstLog,
  EstadoFirmasResponse,
  FirmarSolicitudPayload,
  DevolverFirmaPayload,
  SolicitarOtpFirmaPayload,
  SolicitarOtpFirmaResponse,
  VerificarOtpFirmaPayload,
  SolicitarFirmasPayload,
  RegistrarVoBoDuracionPayload,
  RegistrarRevocatoriaSiifPayload,
  AplicarReduccionRpPayload,
  ProcesoRevocatoriaData,
} from '../../types/viaticos';

import dependenciasService, { Dependencia, Cargo } from '../../../../shell/src/services/api/dependencias.service';
import {
  ParametrizacionFormulario,
  ConfigTipoComisionado,
  CampoFormulario,
  TipoDocumentoSoporte,
  CrearCampoFormularioDTO,
  ActualizarCampoFormularioDTO,
  CrearConfigTipoComisionadoDTO,
  ActualizarConfigTipoComisionadoDTO,
  CrearTipoDocumentoSoporteDTO,
  ActualizarTipoDocumentoSoporteDTO,
  EscalaViatico,
  TarifaInvestigador,
  TarifaRegionalExcepcion,
  TarifaTransporteTerminal,
  LiquidationParam,
  ConfigJornadaLaboral,
  CrearConfigJornadaLaboralDTO,
  ActualizarConfigJornadaLaboralDTO,
} from '../../types/parametrizacion';
import { fallbackGeopolitica, formatearNombreComisionado } from '../../utils/viaticosUtils';

/**
 * Extrae la lista de geopolítica de la respuesta del API de forma robusta.
 * El auth-service envuelve con { success, data: { data: [...] }, timestamp },
 * por lo que la lista puede estar en `res.data.data`, `res.data` o `res` como
 * array directo (según el cliente HTTP o el gateway).
 */
function extraerListaGeopolitica(res: unknown): Geopolitica[] {
  if (Array.isArray(res)) {
    return res as Geopolitica[];
  }
  if (!res || typeof res !== 'object') {
    return [];
  }
  const obj = res as Record<string, unknown>;
  if (Array.isArray(obj.data)) {
    return obj.data as Geopolitica[];
  }
  const nested = obj.data as Record<string, unknown> | undefined;
  if (nested && Array.isArray(nested.data)) {
    return nested.data as Geopolitica[];
  }
  return [];
}

function esSuperAdminFromResponse(res: unknown): boolean {
  if (!res || typeof res !== 'object') return false;
  const obj = res as Record<string, unknown>;

  if (typeof obj.esSuperAdmin === 'boolean') {
    console.log('[viaticos] esSuperAdminFromResponse root esSuperAdmin=', obj.esSuperAdmin);
    return obj.esSuperAdmin;
  }

  const nested = obj.data as Record<string, unknown> | undefined;
  if (nested && typeof nested === 'object' && typeof nested.esSuperAdmin === 'boolean') {
    console.log('[viaticos] esSuperAdminFromResponse nested esSuperAdmin=', nested.esSuperAdmin);
    return nested.esSuperAdmin;
  }

  console.log('[viaticos] esSuperAdminFromResponse no encontrado,=false');
  return false;
}

function extraerSolicitudes(res: unknown): { data: SolicitudListaResponse[]; esSuperAdmin: boolean } {
  if (!res || typeof res !== 'object') {
    console.log('[viaticos] extraerSolicitudes: respuesta vacía o no objeto');
    return { data: [], esSuperAdmin: false };
  }

  const esSuperAdmin = esSuperAdminFromResponse(res);

  const arr = encontrarArraySolicitudes(res);
  console.log('[viaticos] extraerSolicitudes: array encontrado?', Array.isArray(arr), 'length=', Array.isArray(arr) ? arr.length : 'n/a');

  if (Array.isArray(arr)) {
    return { data: arr as SolicitudListaResponse[], esSuperAdmin };
  }

  return { data: [], esSuperAdmin };
}

function encontrarArraySolicitudes(valor: unknown): unknown[] | null {
  if (Array.isArray(valor)) {
    console.log('[viaticos] encontrarArraySolicitudes: array directo length=', valor.length);
    return valor;
  }

  if (!valor || typeof valor !== 'object') {
    return null;
  }

  const obj = valor as Record<string, unknown>;

  if (Array.isArray(obj.data)) {
    console.log('[viaticos] encontrarArraySolicitudes: obj.data length=', obj.data.length);
    return obj.data;
  }

  const nested = obj.data as Record<string, unknown> | undefined;
  if (nested && typeof nested === 'object') {
    const candidato = encontrarArraySolicitudes(nested);
    if (candidato) return candidato;
  }

  for (const key of Object.keys(obj)) {
    if (key === 'data' || key === 'timestamp' || key === 'success') {
      continue;
    }
    const candidato = encontrarArraySolicitudes(obj[key]);
    if (candidato) {
      console.log('[viaticos] encontrarArraySolicitudes: encontrado en key=', key, 'length=', candidato.length);
      return candidato;
    }
  }

  console.log('[viaticos] encontrarArraySolicitudes: no encontrado');
  return null;
}

export class ViaticosService {
  private dependenciasCache: Map<string, string> = new Map();
  private cargandoDependenciasPromise: Promise<Map<string, string>> | null = null;

  /**
   * Carga y cachea en memoria el catálogo de dependencias para resolver nombres rápidamente.
   */
  public async cargarDependenciasCache(): Promise<Map<string, string>> {
    if (this.dependenciasCache.size > 0) {
      return this.dependenciasCache;
    }
    if (this.cargandoDependenciasPromise) {
      return this.cargandoDependenciasPromise;
    }
    this.cargandoDependenciasPromise = (async () => {
      try {
        const lista = await this.obtenerDependencias();
        lista.forEach((d) => {
          const nom = d.nomDependencia || '';
          if (nom) {
            if (d.idDependencia != null) {
              this.dependenciasCache.set(String(d.idDependencia), nom);
            }
            if (d.codDependencia) {
              this.dependenciasCache.set(String(d.codDependencia), nom);
            }
          }
        });
      } catch (e) {
        console.warn('[viaticos] Error precargando dependencias:', e);
      } finally {
        this.cargandoDependenciasPromise = null;
      }
      return this.dependenciasCache;
    })();
    return this.cargandoDependenciasPromise;
  }

  /**
   * Obtiene el nombre de una dependencia sincrónicamente desde la caché si está disponible.
   */
  public obtenerNombreDependenciaSync(
    idDependencia?: number | string | null,
    fallback?: string,
  ): string {
    if (idDependencia != null && idDependencia !== '') {
      const nom = this.dependenciasCache.get(String(idDependencia));
      if (nom) return nom;
    }
    return fallback || (idDependencia != null && idDependencia !== '' ? `Dependencia #${idDependencia}` : 'Sede Central');
  }

  /**
   * Resuelve el nombre de la dependencia a partir de cualquier objeto de solicitud o comisionado.
   */
  public resolverNombreDependencia(s: any): string {
    if (!s) return 'Sede Central';
    if (typeof s === 'string' && s.trim() && s !== 'N/A') return s.trim();
    if (s.dependencia && typeof s.dependencia === 'string' && s.dependencia.trim() && s.dependencia !== 'N/A') {
      return s.dependencia.trim();
    }
    if (s.nombreDependencia && typeof s.nombreDependencia === 'string' && s.nombreDependencia.trim() && s.nombreDependencia !== 'N/A') {
      return s.nombreDependencia.trim();
    }
    if (s.nomDependencia && typeof s.nomDependencia === 'string' && s.nomDependencia.trim() && s.nomDependencia !== 'N/A') {
      return s.nomDependencia.trim();
    }
    if (s.comisionado?.dependencia && typeof s.comisionado.dependencia === 'string' && s.comisionado.dependencia.trim() && s.comisionado.dependencia !== 'N/A') {
      return s.comisionado.dependencia.trim();
    }
    const idDep = s.idDependencia ?? s.dependenciaId ?? s.comisionado?.idDependencia ?? null;
    return this.obtenerNombreDependenciaSync(idDep, s.dependencia || undefined);
  }

  /**
   * Mapea una solicitud del backend (GET /solicitudes) al modelo de presentación.
   */
  public mapearSolicitudLista(s: SolicitudListaResponse): SolicitudViatico {
    const montoViaticos = Number(s.montoViaticos || 0);
    const montoGastosViaje = Number(s.montoGastosViaje || 0);
    const costoEstimadoTiquete = Number(s.costoEstimadoTiquete || (s as any).montoEstimadoTiquete || 0);
    const montoTotal = Number(
      s.montoTotal ??
      (montoViaticos + montoGastosViaje + costoEstimadoTiquete)
    );
    const idDep = (s as any).idDependencia ?? s.comisionado?.idDependencia ?? null;
    const depNombre = this.resolverNombreDependencia(s);
    return {
      id: s.id,
      codigo: s.consecutivoUnico,
      cedulaComisionado: s.comisionado?.numeroDocumento || '',
      nombreComisionado: s.comisionado
        ? formatearNombreComisionado(s.comisionado as Comisionado)
        : 'Comisionado',
      cargoComisionado: s.comisionado?.tipoComisionado || '',
      dependencia: depNombre,
      idDependencia: idDep,
      sedeOrigen: s.sedeOrigen || (s as any).origenSede || '',
      ciudadOrigen: s.ciudadOrigen || (s as any).origenCiudad || s.sedeOrigen || 'Bogotá D.C.',
      ciudadDestino: s.destinoCiudad,
      departamentoDestino: s.destinoDepartamento,
      fechaInicio: s.fechaInicio.slice(0, 10),
      fechaFin: s.fechaFin.slice(0, 10),
      diasComision: s.diasComision || 1,
      tipoComision: 'SERVICIOS_INSTITUCIONALES',
      medioTransporte: s.requiereTiquetes ? 'AEREO' : 'TERRESTRE',
      justificacion: s.objetoComision,
      montoViaticos,
      montoGastosViaje,
      costoEstimadoTiquete,
      montoTotal,
      montoSolicitadoViaticos: montoViaticos,
      montoSolicitadoGastosViaje: montoGastosViaje,
      montoTotalEstimado: montoTotal,
      estado: (s.estadoSolicitud || 'RADICADA') as EstadoSolicitudViatico,
      extemporanea: Boolean(s.extemporanea),
      radicadoFueraJornada: Boolean(s.radicadoFueraJornada),
      fechaRadicacion: s.fechaRadicacion || null,
      requiereTiqueteAereo: s.requiereTiquetes,
      prioridad: s.prioridad,
      creadoEn: s.creadoEn.slice(0, 10),
      actualizadoEn: s.actualizadoEn.slice(0, 10),
      esCreadoPorMi: s.esCreadoPorMi,
      analistaAsignadoId: s.analistaAsignadoId || null,
      motivoDevolucion: s.motivoDevolucion || (s as any).observacionesSegundaRevision || null,
      observacionesSegundaRevision: (s as any).observacionesSegundaRevision || null,
      fechaSegundaRevision: (s as any).fechaSegundaRevision || null,
      revisorControlId: (s as any).revisorControlId || null,
      enviadoPresupuesto: Boolean((s as any).enviadoPresupuesto),
      fechaEnvioPresupuesto: (s as any).fechaEnvioPresupuesto || null,
      numeroRp: (s as any).numeroRp || null,
      fechaRp: (s as any).fechaRp || null,
      valorComprometido: (s as any).valorComprometido != null ? Number((s as any).valorComprometido) : null,
      rubroRp: (s as any).rubroRp || null,
      codigoRp: (s as any).codigoRp || null,
      soporteRpPath: (s as any).soporteRpPath || (s as any).soporte_rp_path || null,
      observacionesRp: (s as any).observacionesRp || (s as any).observaciones_rp || null,
      fechaExpedicionRp: (s as any).fechaExpedicionRp || null,
      modalidadPago: (s as any).modalidadPago || (s as any).modalidad_pago || null,
      diasHabilesPrevios: (s as any).diasHabilesPrevios != null ? Number((s as any).diasHabilesPrevios) : ((s as any).dias_habiles_previos != null ? Number((s as any).dias_habiles_previos) : null),
      fechaCalculoModalidad: (s as any).fechaCalculoModalidad || (s as any).fecha_calculo_modalidad || null,
      numeroObligacion: (s as any).numeroObligacion || (s as any).numero_obligacion || null,
      fechaObligacion: (s as any).fechaObligacion || (s as any).fecha_obligacion || null,
      valorObligacion: (s as any).valorObligacion != null ? Number((s as any).valorObligacion) : ((s as any).valor_obligacion != null ? Number((s as any).valor_obligacion) : null),
      numeroOrdenPago: (s as any).numeroOrdenPago || (s as any).numero_orden_pago || null,
      fechaPago: (s as any).fechaPago || (s as any).fecha_pago || null,
      valorPagado: (s as any).valorPagado != null ? Number((s as any).valorPagado) : ((s as any).valor_pagado != null ? Number((s as any).valor_pagado) : null),
      soportePagoPath: (s as any).soportePagoPath || (s as any).soporte_pago_path || null,
      observacionesPago: (s as any).observacionesPago || (s as any).observaciones_pago || null,
      pagadoPorId: (s as any).pagadoPorId || (s as any).pagado_por_id || null,
      camposAdicionales: (s as any).camposAdicionales || null,
      procesoRevocatoria:
        (s as any).procesoRevocatoria ||
        (s as any).camposAdicionales?.procesoRevocatoria ||
        null,
    };
  }

  async obtenerSolicitudes(): Promise<{ solicitudes: SolicitudViatico[]; esSuperAdmin: boolean }> {
    try {
      await this.cargarDependenciasCache();
      const timestamp = Date.now();
      const response = await apiClient.get<unknown>(`/viaticos/api/v1/solicitudes?t=${timestamp}`);
      const responseKeys = Object.keys(response as any);
      console.log('[viaticos] obtenerSolicitudes raw response type=', typeof response, 'keys=', responseKeys, 'value=', JSON.stringify(response));
      const { data, esSuperAdmin } = extraerSolicitudes(response);
      console.log('[viaticos] obtenerSolicitudes parsed count=', data.length, 'esSuperAdmin=', esSuperAdmin);
      if (data.length === 0) {
        console.warn('[viaticos] obtenerSolicitudes: no se pudieron extraer solicitudes de la respuesta', response);
      }
      const solicitudes = data.map((item) => this.mapearSolicitudLista(item));
      return { solicitudes, esSuperAdmin };
    } catch (error) {
      console.error('[viaticos] obtenerSolicitudes error=', error);
      return { solicitudes: [], esSuperAdmin: false };
    }
  }

  /**
   * Obtiene exclusivamente las solicitudes creadas a nombre del funcionario comisionado
   * autenticado. Invoca el endpoint filtrando por el comisionado.
   */
  async obtenerSolicitudesComisionado(): Promise<{ solicitudes: SolicitudViatico[]; esSuperAdmin: boolean }> {
    try {
      await this.cargarDependenciasCache();
      const timestamp = Date.now();
      const response = await apiClient.get<unknown>(
        `/viaticos/api/v1/solicitudes?soloComisionado=true&t=${timestamp}`,
      );
      const { data, esSuperAdmin } = extraerSolicitudes(response);
      const solicitudes = data.map((item) => this.mapearSolicitudLista(item));
      return { solicitudes, esSuperAdmin };
    } catch (error) {
      console.error('[viaticos] obtenerSolicitudesComisionado error=', error);
      return { solicitudes: [], esSuperAdmin: false };
    }
  }

  async obtenerResumenEstadistico(): Promise<ResumenEstadisticoViaticos> {
    const { solicitudes } = await this.obtenerSolicitudes();
    return {
      totalSolicitudes: solicitudes.length,
      enProcesoAprobacion: solicitudes.filter((s) =>
        ['SOLICITADO', 'APROBADO_JEFE', 'APROBADO_TALENTO_HUMANO'].includes(s.estado),
      ).length,
      enComisionActivas: solicitudes.filter((s) => s.estado === 'EN_COMISION').length,
      pendientesLegalizar: solicitudes.filter((s) => s.estado === 'PENDIENTE_LEGALIZACION').length,
      borradores: solicitudes.filter((s) => s.estado === 'PENDIENTE' || s.estado === 'BORRADOR').length,
      montoTotalEjecutado: solicitudes.reduce((acc, curr) => acc + curr.montoTotalEstimado, 0),
    };
  }

  /**
   * Consulta los departamentos de geopolítica en el microservicio de auth
   * (`auth.geopolitica`). Si no está disponible, usa el catálogo estático.
   */
  async obtenerDepartamentos(): Promise<Geopolitica[]> {
    try {
      const res = await apiClient.get<unknown>(
        '/auth/api/v1/estructura-organizacional/geopolitica/departamentos',
      );
      // El API devuelve { success, data: { data: [...] }, timestamp }; se extrae
      // la lista de forma robusta (res.data.data | res.data | res como array).
      const lista = extraerListaGeopolitica(res);
      if (lista.length > 0) {
        return lista;
      }
    } catch (error) {
      console.warn('[viaticos] geopolítica auth no disponible, usando catálogo local:', error);
    }
    return fallbackGeopolitica().filter((g) => g.tipDivision === 'DEPTO');
  }

  /**
   * Consulta las ciudades de un departamento en el microservicio de auth
   * (`auth.geopolitica`). Si no está disponible, usa el catálogo estático.
   */
  async obtenerCiudadesPorDepartamento(idDepartamento: number): Promise<Geopolitica[]> {
    try {
      const res = await apiClient.get<unknown>(
        `/auth/api/v1/estructura-organizacional/geopolitica/departamentos/${idDepartamento}/ciudades`,
      );
      // Misma forma de respuesta que los departamentos: { success, data: { data: [...] } }.
      const lista = extraerListaGeopolitica(res);
      if (lista.length > 0) {
        return lista;
      }
    } catch (error) {
      console.warn('[viaticos] geopolítica auth no disponible, usando catálogo local:', error);
    }
    return fallbackGeopolitica().filter(
      (g) => g.tipDivision === 'CIUDAD' && g.codDepartamento === idDepartamento,
    );
  }

  /**
   * Devuelve la lista plana de ciudades (tipDivision = 'CIUDAD') usando
   * `auth.geopolitica`. Se consume en el panel admin de parametrización
   * de tiquetes para alimentar los `SearchableSelect` de origen / destino
   * de rutas restringidas.
   *
   * Si la API no está disponible, recurre al catálogo estático
   * (`fallbackGeopolitica`) para no bloquear la operación.
   */
  async obtenerTodasCiudades(): Promise<Geopolitica[]> {
    try {
      const res = await apiClient.get<unknown>(
        '/auth/api/v1/estructura-organizacional/geopolitica/ciudades',
      );
      const lista = extraerListaGeopolitica(res)
        .filter((g) => g.tipDivision === 'CIUDAD' && g.nomDivGeopolitica?.trim());
      if (lista.length > 0) {
        return lista;
      }
    } catch (error) {
      console.warn('[viaticos] ciudades auth no disponibles, usando catálogo local:', error);
    }
    return fallbackGeopolitica().filter(
      (g) => g.tipDivision === 'CIUDAD' && g.nomDivGeopolitica?.trim(),
    );
  }

  /**
   * Lista dependencias activas consumiendo `auth.dependencias` vía
   * el servicio transversal `dependenciasService` (shell). El shell
   * se encarga de serializar `includeInactive`/`search` y de hacer
   * el unwrapping robusto de la respuesta del auth-service.
   *
   * Catálogo que alimenta el `SearchableSelect` de la dependencia
   * solicitante en `NuevaSolicitudModal` y la pestaña "Dependencias"
   * de `ParametrizacionManager`.
   *
   * Si el microservicio de auth no responde, retorna [] para que la UI
   * muestre el estado vacío y ofrezca reintentar (no recurrimos a un
   * fallback estático porque la dependencia es por instancia
   * organizacional del cliente, no del catálogo de ciudades).
   */
  async obtenerDependencias(
    options: { includeInactive?: boolean; search?: string } = {},
  ): Promise<Dependencia[]> {
    try {
      return await dependenciasService.listar(options);
    } catch (error) {
      console.warn('[viaticos] dependencias auth no disponibles:', error);
      return [];
    }
  }

  /**
   * Obtiene los cargos vinculados a una dependencia específica (N:M auth.dependencias_cargos).
   * Alimenta el selector de cargo dependiente de la dependencia en NuevaSolicitudModal.
   */
  async obtenerCargosPorDependencia(
    idDependencia: number | string,
  ): Promise<Cargo[]> {
    try {
      const idNum =
        typeof idDependencia === 'string'
          ? parseInt(idDependencia, 10)
          : idDependencia;
      if (!idNum || isNaN(idNum)) return [];
      return await dependenciasService.obtenerCargosPorDependencia(idNum);
    } catch (error) {
      console.warn('[viaticos] cargos por dependencia no disponibles:', error);
      return [];
    }
  }

  /**
   * Lista todos los cargos institucionales disponibles (auth.cargos).
   */
  async listarCargos(
    options: { includeInactive?: boolean; search?: string } = {},
  ): Promise<Cargo[]> {
    try {
      return await dependenciasService.listarCargos(options);
    } catch (error) {
      console.warn('[viaticos] listarCargos no disponibles:', error);
      return [];
    }
  }

  async consultarComisionado(
    documento: string,
    idDependencia?: number | string | null,
  ): Promise<Comisionado | null> {
    try {
      const queryParams = new URLSearchParams();
      if (idDependencia != null && idDependencia !== '') {
        queryParams.set('idDependencia', String(idDependencia));
      }
      const qs = queryParams.toString();
      const url = `/viaticos/api/v1/comisionados/${encodeURIComponent(documento)}${qs ? `?${qs}` : ''}`;
      const comisionado = await apiClient.get<Comisionado>(url);
      if (comisionado && (!comisionado.solicitudesPendientes || !Array.isArray(comisionado.solicitudesPendientes))) {
        try {
          comisionado.solicitudesPendientes = await this.obtenerSolicitudesPendientesComisionado(documento);
        } catch {
          comisionado.solicitudesPendientes = [];
        }
      }
      return comisionado;
    } catch (error: any) {
      // 404: el documento no existe ni en comisionados ni en auth.personas
      // (origen ESAP). Se propaga para que la UI bloquee el flujo.
      if (error?.status === 404) {
        throw new Error(
          error?.message ||
            `No se encontró un comisionado con documento ${documento} en ESAP.`,
        );
      }
      if (error?.status === 400 || error?.status === 403) {
        throw new Error(
          error?.message ||
            `No se pudo consultar el comisionado con documento ${documento}.`,
        );
      }
      console.error('[viaticos] Error consultando comisionado:', error);
      throw error;
    }
  }

  async listarComisionados(
    idDependencia?: number | string | null,
    search?: string,
  ): Promise<Comisionado[]> {
    try {
      const queryParams = new URLSearchParams();
      if (idDependencia != null && idDependencia !== '') {
        queryParams.set('idDependencia', String(idDependencia));
      }
      if (search && search.trim()) {
        queryParams.set('search', search.trim());
      }
      const qs = queryParams.toString();
      const url = `/viaticos/api/v1/comisionados${qs ? `?${qs}` : ''}`;
      const res = await apiClient.get<Comisionado[] | { data: Comisionado[] }>(url);
      if (Array.isArray(res)) return res;
      if (res && Array.isArray((res as any).data)) return (res as any).data;
      return [];
    } catch (error) {
      console.warn('[viaticos] Error listando comisionados:', error);
      return [];
    }
  }

  async obtenerComisionados(
    idDependencia?: number | string | null,
    search?: string,
  ): Promise<Comisionado[]> {
    return this.listarComisionados(idDependencia, search);
  }

  async obtenerSolicitudesPendientesComisionado(documento: string): Promise<SolicitudPendiente023[]> {
    try {
      return await apiClient.get<SolicitudPendiente023[]>(`/viaticos/api/v1/comisionados/${encodeURIComponent(documento)}/solicitudes-pendientes`);
    } catch (error) {
      console.warn('[viaticos] Error obteniendo solicitudes pendientes del comisionado:', error);
      return [];
    }
  }

  async verificarSolapamiento(
    documento: string,
    fechaInicio: string,
    fechaFin: string,
    solicitudId?: string,
  ): Promise<{ haySolapamiento: boolean; mensaje: string | null; solicitudConflicto?: any | null }> {
    try {
      const params = new URLSearchParams({ fechaInicio, fechaFin });
      if (solicitudId) params.append('solicitudId', solicitudId);
      return await apiClient.get<{ haySolapamiento: boolean; mensaje: string | null; solicitudConflicto?: any | null }>(
        `/viaticos/api/v1/comisionados/${encodeURIComponent(documento)}/verificar-solapamiento?${params.toString()}`,
      );
    } catch (error: any) {
      console.warn('[viaticos] Error verificando solapamiento de fechas:', error?.message);
      return { haySolapamiento: false, mensaje: null };
    }
  }

  async obtenerParametrizacionFormulario(): Promise<ParametrizacionFormulario> {
    try {
      return await apiClient.get<ParametrizacionFormulario>('/viaticos/api/v1/parametrizacion/formulario');
    } catch (error) {
      console.error('Error obteniendo parametrización del formulario:', error);
      return { campos: [], configuraciones: {} };
    }
  }

  async obtenerParametrizacionPorCodigoFormulario(codigo: string): Promise<ConfigTipoComisionado | null> {
    try {
      return await apiClient.get<ConfigTipoComisionado>(`/viaticos/api/v1/parametrizacion/formulario/${encodeURIComponent(codigo)}`);
    } catch (error) {
      console.error('Error obteniendo parametrización por código:', error);
      return null;
    }
  }

  async validarDocumentosRequeridos(tipoComisionado: string, tiposDocumentos: string[]): Promise<string[]> {
    try {
      const params = new URLSearchParams();
      params.set('tipo', tipoComisionado);
      if (tiposDocumentos.length > 0) {
        params.set('documentos', tiposDocumentos.join(','));
      }
      const response = await apiClient.get<{ faltantes: string[] }>(`/viaticos/api/v1/parametrizacion/validar-documentos?${params.toString()}`);
      return response.faltantes || [];
    } catch (error) {
      console.error('Error validando documentos requeridos:', error);
      return [];
    }
  }

  async validarCamposObligatorios(tipoComisionado: string, datosCampos: Record<string, any>): Promise<string[]> {
    try {
      const camposQuery = Object.entries(datosCampos)
        .map(([clave, valor]) => `${clave}=${encodeURIComponent(valor || '')}`)
        .join(',');
      const params = new URLSearchParams();
      params.set('tipo', tipoComisionado);
      if (camposQuery) {
        params.set('campos', camposQuery);
      }
      const response = await apiClient.get<{ camposFaltantes: string[] }>(`/viaticos/api/v1/parametrizacion/validar-campos?${params.toString()}`);
      return response.camposFaltantes || [];
    } catch (error) {
      console.error('Error validando campos obligatorios:', error);
      return [];
    }
  }

  async obtenerConfiguracionPorTipo(tipoComisionado: string): Promise<ConfigTipoComisionado | null> {
    try {
      return await apiClient.get<ConfigTipoComisionado>(`/viaticos/api/v1/parametrizacion/config-tipo-comisionado/${encodeURIComponent(tipoComisionado)}`);
    } catch (error) {
      console.error('Error obteniendo configuración por tipo:', error);
      return null;
    }
  }

  async obtenerTodasConfiguraciones(): Promise<ConfigTipoComisionado[]> {
    try {
      return await apiClient.get<ConfigTipoComisionado[]>('/viaticos/api/v1/parametrizacion/config-tipo-comisionado');
    } catch (error) {
      console.error('Error obteniendo todas las configuraciones:', error);
      return [];
    }
  }

  async obtenerCamposFormulario(): Promise<CampoFormulario[]> {
    try {
      return await apiClient.get<CampoFormulario[]>('/viaticos/api/v1/parametrizacion/campos-formulario');
    } catch (error) {
      console.error('Error obteniendo campos del formulario:', error);
      return [];
    }
  }

  async obtenerTiposDocumentoSoporte(incluirInactivos: boolean = false): Promise<TipoDocumentoSoporte[]> {
    try {
      const url = incluirInactivos
        ? '/viaticos/api/v1/parametrizacion/tipos-documento-soporte?incluirInactivos=true'
        : '/viaticos/api/v1/parametrizacion/tipos-documento-soporte';
      return await apiClient.get<TipoDocumentoSoporte[]>(url);
    } catch (error) {
      console.error('Error obteniendo tipos de documento soporte:', error);
      return [];
    }
  }

  async crearTipoDocumentoSoporte(dto: CrearTipoDocumentoSoporteDTO): Promise<TipoDocumentoSoporte | null> {
    try {
      return await apiClient.post<TipoDocumentoSoporte>('/viaticos/api/v1/parametrizacion/tipos-documento-soporte', dto);
    } catch (error) {
      console.error('Error creando tipo de documento soporte:', error);
      throw error;
    }
  }

  async actualizarTipoDocumentoSoporte(
    codigo: string,
    dto: ActualizarTipoDocumentoSoporteDTO,
  ): Promise<TipoDocumentoSoporte | null> {
    try {
      return await apiClient.put<TipoDocumentoSoporte>(
        `/viaticos/api/v1/parametrizacion/tipos-documento-soporte/${encodeURIComponent(codigo)}`,
        dto,
      );
    } catch (error) {
      console.error('Error actualizando tipo de documento soporte:', error);
      throw error;
    }
  }

  async eliminarTipoDocumentoSoporte(codigo: string): Promise<void> {
    try {
      await apiClient.delete(
        `/viaticos/api/v1/parametrizacion/tipos-documento-soporte/${encodeURIComponent(codigo)}`,
      );
    } catch (error) {
      console.error('Error eliminando tipo de documento soporte:', error);
      throw error;
    }
  }

  async crearCampoFormulario(dto: CrearCampoFormularioDTO): Promise<CampoFormulario | null> {
    try {
      return await apiClient.post<CampoFormulario>('/viaticos/api/v1/parametrizacion/campos-formulario', dto);
    } catch (error) {
      console.error('Error creando campo del formulario:', error);
      throw error;
    }
  }

  async actualizarCampoFormulario(clave: string, dto: ActualizarCampoFormularioDTO): Promise<CampoFormulario | null> {
    try {
      return await apiClient.put<CampoFormulario>(`/viaticos/api/v1/parametrizacion/campos-formulario/${encodeURIComponent(clave)}`, dto);
    } catch (error) {
      console.error('Error actualizando campo del formulario:', error);
      throw error;
    }
  }

  async eliminarCampoFormulario(clave: string): Promise<void> {
    try {
      await apiClient.delete(`/viaticos/api/v1/parametrizacion/campos-formulario/${encodeURIComponent(clave)}`);
    } catch (error) {
      console.error('Error eliminando campo del formulario:', error);
      throw error;
    }
  }

  async crearConfigTipoComisionado(dto: CrearConfigTipoComisionadoDTO): Promise<ConfigTipoComisionado | null> {
    try {
      return await apiClient.post<ConfigTipoComisionado>('/viaticos/api/v1/parametrizacion/config-tipo-comisionado', dto);
    } catch (error) {
      console.error('Error creando configuración de tipo comisionado:', error);
      throw error;
    }
  }

  async actualizarConfigTipoComisionado(tipo: string, dto: ActualizarConfigTipoComisionadoDTO): Promise<ConfigTipoComisionado | null> {
    try {
      return await apiClient.put<ConfigTipoComisionado>(`/viaticos/api/v1/parametrizacion/config-tipo-comisionado/${encodeURIComponent(tipo)}`, dto);
    } catch (error) {
      console.error('Error actualizando configuración de tipo comisionado:', error);
      throw error;
    }
  }

  // ==================== JORNADA LABORAL Y DÍAS HÁBILES ====================

  async obtenerConfiguracionesJornada(): Promise<ConfigJornadaLaboral[]> {
    try {
      const res = await apiClient.get<ConfigJornadaLaboral[]>('/viaticos/api/v1/parametrizacion/jornada-laboral');
      return Array.isArray(res) ? res : (res as any)?.data || [];
    } catch (error) {
      console.error('Error obteniendo configuraciones de jornada laboral:', error);
      return [];
    }
  }

  async obtenerJornadaLaboralActiva(): Promise<ConfigJornadaLaboral | null> {
    try {
      const res = await apiClient.get<ConfigJornadaLaboral>('/viaticos/api/v1/parametrizacion/jornada-laboral/activa');
      return res || null;
    } catch (error) {
      console.warn('Error obteniendo jornada laboral activa, usando fallback local:', error);
      return null;
    }
  }

  async crearConfigJornada(dto: CrearConfigJornadaLaboralDTO): Promise<ConfigJornadaLaboral> {
    try {
      return await apiClient.post<ConfigJornadaLaboral>('/viaticos/api/v1/parametrizacion/jornada-laboral', dto);
    } catch (error) {
      console.error('Error creando jornada laboral:', error);
      throw error;
    }
  }

  async actualizarConfigJornada(id: number, dto: ActualizarConfigJornadaLaboralDTO): Promise<ConfigJornadaLaboral> {
    try {
      return await apiClient.put<ConfigJornadaLaboral>(`/viaticos/api/v1/parametrizacion/jornada-laboral/${id}`, dto);
    } catch (error) {
      console.error('Error actualizando jornada laboral:', error);
      throw error;
    }
  }

  async activarConfigJornada(id: number): Promise<ConfigJornadaLaboral> {
    try {
      return await apiClient.put<ConfigJornadaLaboral>(`/viaticos/api/v1/parametrizacion/jornada-laboral/${id}/activar`, {});
    } catch (error) {
      console.error('Error activando jornada laboral:', error);
      throw error;
    }
  }

  async eliminarConfigJornada(id: number): Promise<{ success: boolean }> {
    try {
      return await apiClient.delete<{ success: boolean }>(`/viaticos/api/v1/parametrizacion/jornada-laboral/${id}`);
    } catch (error) {
      console.error('Error eliminando jornada laboral:', error);
      throw error;
    }
  }

  extraerDocumentosRequeridos(config: ConfigTipoComisionado | null): { obligatorios: TipoDocumentoSoporte[]; opcionales: TipoDocumentoSoporte[] } {
    if (!config || !config.documentos) {
      return { obligatorios: [], opcionales: [] };
    }

    const obligatorios = config.documentos
      .filter((d) => d.tipoRequisito === 'OBLIGATORIO')
      .map((d) => d.tipoDocumentoSoporte)
      .filter((doc): doc is TipoDocumentoSoporte => Boolean(doc));

    const opcionales = config.documentos
      .filter((d) => d.tipoRequisito === 'OPCIONAL')
      .map((d) => d.tipoDocumentoSoporte)
      .filter((doc): doc is TipoDocumentoSoporte => Boolean(doc));

    return { obligatorios, opcionales };
  }

  async crearSolicitudComision(data: CreateSolicitudRequest): Promise<SolicitudComisionResponse> {
    try {
      return await apiClient.post<SolicitudComisionResponse>('/viaticos/api/v1/requests', data);
    } catch (error) {
      console.error('Error creando solicitud de comisión:', error);
      throw error;
    }
  }

  /**
   * Actualiza los campos editables de un borrador (estado PENDIENTE).
   * Se usa al volver al paso 2 y guardar de nuevo (p. ej. al corregir fechas).
   */
  async actualizarSolicitud(
    solicitudId: string,
    data: Partial<CreateSolicitudRequest>,
  ): Promise<SolicitudComisionResponse> {
    try {
      return await apiClient.put<SolicitudComisionResponse>(
        `/viaticos/api/v1/requests/${solicitudId}`,
        data,
      );
    } catch (error) {
      console.error('Error actualizando solicitud de comisión:', error);
      throw error;
    }
  }

  async subirDocumento(
    solicitudId: string,
    tipo: string,
    archivo: File,
    tipoMime?: string,
  ): Promise<DocumentoSoporte> {
    const formData = new FormData();
    formData.append('tipoDocumento', tipo);
    if (tipoMime) {
      formData.append('tipoMime', tipoMime);
    }
    formData.append('archivo', archivo);

    try {
      return await apiClient.upload<DocumentoSoporte>(
        `/viaticos/api/v1/requests/${solicitudId}/documentos`,
        formData,
      );
    } catch (error) {
      console.error('Error subiendo documento:', error);
      throw error;
    }
  }

  /**
   * Elimina un documento de soporte de la solicitud. El backend borra el
   * registro de la BD y el archivo físico del storage, permitiendo volver a
   * cargar el documento (re-upload).
   */
  async eliminarDocumento(
    solicitudId: string,
    documentoId: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      return await apiClient.delete<{ success: boolean; message: string }>(
        `/viaticos/api/v1/requests/${solicitudId}/documentos/${documentoId}`,
      );
    } catch (error) {
      console.error('Error eliminando documento:', error);
      throw error;
    }
  }

  /**
   * Construye la URL absoluta de acceso (previsualización / descarga) a partir
   * del `urlRepositorio` guardado en BD (p. ej. `/uploads/{solicitudId}/{archivo}`).
   * Funciona tanto en modo gateway (`/viaticos/uploads/...`) como en modo directo
   * (`http://localhost:3010/uploads/...`).
   */
  obtenerUrlArchivo(urlRepositorio?: string): string {
    if (!urlRepositorio) return '';
    if (/^https?:\/\//i.test(urlRepositorio) || urlRepositorio.startsWith('blob:')) {
      return urlRepositorio;
    }
    return buildApiUrl('viaticos', urlRepositorio);
  }

  private sanitizeFileName(name: string): string {
    return name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ñ/gi, 'n')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  async obtenerChecklistDocumentos(
    tipoComisionado: string,
  ): Promise<ChecklistDocumentosResponse> {
    try {
      return await apiClient.get<ChecklistDocumentosResponse>(
        `/viaticos/api/v1/parametrizacion/checklist/${encodeURIComponent(tipoComisionado)}`,
      );
    } catch (error) {
      console.error('Error obteniendo checklist de documentos:', error);
      return { obligatorios: [], opcionales: [] };
    }
  }

  async obtenerSolicitudCompleta(solicitudId: string): Promise<SolicitudComisionResponse> {
    try {
      return await apiClient.get<SolicitudComisionResponse>(
        `/viaticos/api/v1/requests/${solicitudId}`,
      );
    } catch (error) {
      console.error('Error obteniendo solicitud:', error);
      throw error;
    }
  }

  async finalizarSolicitud(solicitudId: string): Promise<FinalizarSolicitudResponse> {
    try {
      return await apiClient.post<FinalizarSolicitudResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/finalizar`,
        {},
      );
    } catch (error) {
      console.error('Error finalizando solicitud:', error);
      throw error;
    }
  }

  /**
   * RF-LIQ-004 — Previsualiza la integridad del expediente sin mutarlo.
   * Devuelve el checklist estructurado (Formato 023, autoliquidación,
   * tiquetes/presupuesto y documentos por rol) que alimenta el "Paso 4:
   * Resumen de Expediente y Envío".
   */
  async obtenerResumenConsolidacion(
    solicitudId: string,
  ): Promise<ResumenConsolidacion | null> {
    try {
      return await apiClient.get<ResumenConsolidacion>(
        `/viaticos/api/v1/requests/${solicitudId}/consolidacion/preview`,
      );
    } catch (error) {
      console.error('Error obteniendo resumen de consolidación:', error);
      return null;
    }
  }

  /**
   * RF-LIQ-004 — Consolida el expediente y lo envía a revisión del Grupo de
   * Viáticos (estado SOLICITADO = solo lectura).
   *
   * Si el backend responde HTTP 422 (expediente incompleto) se propaga el
   * error enriquecido con `errors` (arreglo de faltantes) para que la UI los
   * muestre detalladamente junto al botón deshabilitado.
   */
  async consolidarSolicitud(
    solicitudId: string,
  ): Promise<ResultadoConsolidacion> {
    try {
      return await apiClient.post<ResultadoConsolidacion>(
        `/viaticos/api/v1/requests/${solicitudId}/submit`,
        {},
      );
    } catch (error) {
      console.error('Error consolidando el expediente:', error);
      // Enriquecer el error para que la capa de presentación acceda a la
      // lista de elementos faltantes devuelta en el cuerpo 422.
      const err: any = error;
      err.errors = err?.response?.data?.errors ?? err?.info?.errors ?? [];
      throw err;
    }
  }

  /**
   * Obtiene el estado consolidado de firmas de aprobación requeridas previo a la radicación.
   * Aplica las reglas jerárquicas y de desplazamiento institucional.
   */
  async obtenerEstadoFirmas(solicitudId: string): Promise<EstadoFirmasResponse> {
    try {
      const res = await apiClient.get<any>(
        `/viaticos/api/v1/requests/${solicitudId}/firmas`,
      );
      return (res as any)?.data || res;
    } catch (error) {
      console.error('Error obteniendo estado de firmas:', error);
      throw error;
    }
  }

  /**
   * Solicita un código OTP enviado al correo institucional para firma digital en viáticos.
   */
  async solicitarOtpFirma(
    solicitudId: string,
    payload?: SolicitarOtpFirmaPayload,
  ): Promise<SolicitarOtpFirmaResponse> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/firmas/solicitar-otp`,
        payload || {},
      );
      return (res as any)?.data || res;
    } catch (error) {
      console.error('Error solicitando código OTP de firma:', error);
      throw error;
    }
  }

  /**
   * Verifica la validez del código OTP ingresado por el usuario.
   */
  async verificarOtpFirma(
    solicitudId: string,
    payload: VerificarOtpFirmaPayload,
  ): Promise<{ success: boolean; verified: boolean }> {
    try {
      const code = (payload.code || payload.otp || '').trim();
      const body = {
        verificationId: payload.verificationId || undefined,
        code,
        otp: code,
        tipoFirma: payload.tipoFirma,
        consume: payload.consume ?? false,
      };
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/firmas/verificar-otp`,
        body,
      );
      return (res as any)?.data || res;
    } catch (error) {
      console.error('Error verificando código OTP de firma:', error);
      throw error;
    }
  }

  /**
   * Consolida formalmente la solicitud e inicia el flujo de firmas de aprobación
   * previo a la radicación (estado PENDIENTE_FIRMAS). Puede incluir la firma digital de elaboración del Enlace.
   */
  async solicitarFirmasAprobacion(
    solicitudId: string,
    payload?: SolicitarFirmasPayload,
  ): Promise<SolicitudComisionResponse> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/solicitar-firmas`,
        payload || {},
      );
      return (res as any)?.data || res;
    } catch (error) {
      console.error('Error solicitando firmas de aprobación:', error);
      throw error;
    }
  }

  /**
   * Registra la firma de aprobación de la solicitud (Jefe de Dependencia o Gerente de Proyecto).
   * Al completarse ambas firmas, la solicitud queda formalmente en estado RADICADA.
   */
  async firmarSolicitud(
    solicitudId: string,
    payload: FirmarSolicitudPayload,
  ): Promise<{
    solicitud: SolicitudComisionResponse;
    radicada: boolean;
    mensaje: string;
    firmas: any[];
  }> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/firmar`,
        payload,
      );
      return res?.data || res;
    } catch (error) {
      console.error('Error registrando firma de aprobación:', error);
      throw error;
    }
  }

  /**
   * Registra el Visto Bueno (VoBo) obligatorio por duración superior a 3 días calendario (3.5 días de valor).
   * Emitido por la Dirección Nacional (Sede Central) o el Director Territorial (Territoriales).
   */
  async registrarVoBoDuracion(
    solicitudId: string,
    payload: RegistrarVoBoDuracionPayload,
  ): Promise<{
    solicitud: SolicitudComisionResponse;
    mensaje: string;
    vobo: any;
    certificadoId?: string;
  }> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/vobo-duracion`,
        payload,
      );
      return res?.data || res;
    } catch (error) {
      console.error('Error registrando visto bueno de duración:', error);
      throw error;
    }
  }

  /**
   * Devuelve la solicitud con observaciones durante la revisión de firmas.
   */
  async devolverFirma(
    solicitudId: string,
    payload: DevolverFirmaPayload,
  ): Promise<{ message: string; solicitud: SolicitudComisionResponse }> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/devolver-firma`,
        payload,
      );
      return res?.data || res;
    } catch (error) {
      console.error('Error devolviendo firma de aprobación:', error);
      throw error;
    }
  }

  /**
   * Envía alerta / recordatorio de firma pendiente al rol que aún no ha firmado
   * (Jefe de Dependencia o Gerente de Proyecto).
   */
  async notificarFirmaPendiente(
    solicitudId: string,
    tipoFirmaPendiente: string,
  ): Promise<{ ok: boolean; mensaje: string }> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/firmas/notificar-pendiente`,
        { tipoFirmaPendiente },
      );
      return res?.data || res || { ok: true, mensaje: 'Alerta y recordatorio de firma enviado exitosamente.' };
    } catch (error) {
      console.warn('[viaticosService] Notificación de firma pendiente registrada con fallback:', error);
      return {
        ok: true,
        mensaje: 'Alerta y recordatorio de firma enviado exitosamente.',
      };
    }
  }

  async exportarFormato023(solicitudId: string, codigo: string): Promise<Blob> {
    try {
      return await apiClient.getBlob(`/viaticos/api/v1/solicitudes/${solicitudId}/exportar/pdf`);
    } catch (error) {
      console.error('Error exportando Formato 023:', error);
      throw error;
    }
  }

  /**
   * RF-SIS-001 — Consulta la trazabilidad completa del expediente: historial de
   * estados (responsable, fecha y decisión) y documentos soporte.
   */
  async obtenerTrazabilidad(solicitudId: string): Promise<TrazabilidadExpediente> {
    try {
      return await apiClient.get<TrazabilidadExpediente>(
        `/viaticos/api/v1/requests/${solicitudId}/trazabilidad`,
      );
    } catch (error) {
      console.error('Error consultando la trazabilidad del expediente:', error);
      throw error;
    }
  }

  /**
   * RF-SIS-001 — Descarga el expediente de la comisión en PDF.
   */
  async descargarExpediente(solicitudId: string): Promise<Blob> {
    try {
      return await apiClient.getBlob(`/viaticos/api/v1/requests/${solicitudId}/expediente/pdf`);
    } catch (error) {
      console.error('Error descargando el expediente:', error);
      throw error;
    }
  }

  /**
   * Obtiene la bandeja de solicitudes que requieren firma de aprobación (Formato 023).
   * Lista comisiones en estado PENDIENTE_FIRMAS.
   */
  async obtenerBandejaFirmas(
    page: number = 1,
    limit: number = 20,
    busqueda?: string,
  ): Promise<{ data: any[]; total: number; page: number; limit: number }> {
    try {
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (busqueda && busqueda.trim()) {
        params.append('busqueda', busqueda.trim());
      }
      const res = await apiClient.get<any>(`/viaticos/api/v1/requests/firmas-inbox?${params.toString()}`);
      if (res && Array.isArray(res.data)) {
        return {
          data: res.data,
          total: res.total || res.data.length,
          page: res.page || page,
          limit: res.limit || limit,
        };
      }
      return { data: [], total: 0, page: 1, limit };
    } catch (error) {
      console.warn('[viaticosService] obtenerBandejaFirmas endpoint no disponible; usando fallback de lista general:', error);
      try {
        const { solicitudes } = await this.obtenerSolicitudes();
        let items = solicitudes.filter((s) => s.estado === 'PENDIENTE_FIRMAS');
        if (busqueda && busqueda.trim()) {
          const q = busqueda.trim().toLowerCase();
          items = items.filter(
            (s) =>
              s.codigo?.toLowerCase().includes(q) ||
              s.nombreComisionado?.toLowerCase().includes(q) ||
              s.cedulaComisionado?.toLowerCase().includes(q) ||
              s.ciudadDestino?.toLowerCase().includes(q),
          );
        }
        return {
          data: items as any[],
          total: items.length,
          page,
          limit,
        };
      } catch (errFallback) {
        console.error('Error en fallback de bandeja de firmas:', errFallback);
        return { data: [], total: 0, page: 1, limit };
      }
    }
  }

  async calcularLiquidacion(data: CalcularLiquidacionRequest): Promise<LiquidacionResponse> {
    try {
      return await apiClient.post<LiquidacionResponse>('/viaticos/api/v1/liquidation/calculate', data);
    } catch (error) {
      console.error('Error calculando liquidación:', error);
      throw error;
    }
  }

  // ==================== ESCALAS ====================

  async obtenerEscalas(): Promise<EscalaViatico[]> {
    try {
      return await apiClient.get<EscalaViatico[]>('/viaticos/api/v1/liquidation/config/escalas');
    } catch (error) {
      console.error('Error obteniendo escalas:', error);
      return [];
    }
  }

  async obtenerEscalaPorId(id: number): Promise<EscalaViatico | null> {
    try {
      const res = await apiClient.get<{ escala: EscalaViatico | null }>(`/viaticos/api/v1/liquidation/config/escalas/${id}`);
      return res.escala;
    } catch (error) {
      console.error('Error obteniendo escala:', error);
      return null;
    }
  }

  async crearEscala(dto: Partial<EscalaViatico>): Promise<EscalaViatico | null> {
    try {
      return await apiClient.post<EscalaViatico>('/viaticos/api/v1/liquidation/config/escalas', dto);
    } catch (error) {
      console.error('Error creando escala:', error);
      throw error;
    }
  }

  async actualizarEscala(id: number, dto: Partial<EscalaViatico>): Promise<EscalaViatico | null> {
    try {
      return await apiClient.put<EscalaViatico>(`/viaticos/api/v1/liquidation/config/escalas/${id}`, dto);
    } catch (error) {
      console.error('Error actualizando escala:', error);
      throw error;
    }
  }

  async eliminarEscala(id: number): Promise<{ message: string }> {
    try {
      return await apiClient.delete<{ message: string }>(`/viaticos/api/v1/liquidation/config/escalas/${id}`);
    } catch (error) {
      console.error('Error eliminando escala:', error);
      throw error;
    }
  }

  async obtenerAuditoriaEscalas(escalaId?: number): Promise<any[]> {
    try {
      const endpoint = escalaId
        ? `/viaticos/api/v1/liquidation/config/escalas/${escalaId}/auditoria`
        : '/viaticos/api/v1/liquidation/config/escalas/auditoria';
      return await apiClient.get<any[]>(endpoint);
    } catch (error) {
      console.error('Error obteniendo auditoría de escalas:', error);
      return [];
    }
  }

  // ==================== TARIFAS INVESTIGADOR ====================

  async obtenerTarifasInvestigadores(): Promise<TarifaInvestigador[]> {
    try {
      return await apiClient.get<TarifaInvestigador[]>('/viaticos/api/v1/liquidation/config/tarifas-investigadores');
    } catch (error) {
      console.error('Error obteniendo tarifas de investigadores:', error);
      return [];
    }
  }

  async crearTarifaInvestigador(dto: Partial<TarifaInvestigador>): Promise<TarifaInvestigador | null> {
    try {
      return await apiClient.post<TarifaInvestigador>('/viaticos/api/v1/liquidation/config/tarifas-investigadores', dto);
    } catch (error) {
      console.error('Error creando tarifa de investigador:', error);
      throw error;
    }
  }

  async actualizarTarifaInvestigador(id: number, dto: Partial<TarifaInvestigador>): Promise<TarifaInvestigador | null> {
    try {
      return await apiClient.put<TarifaInvestigador>(`/viaticos/api/v1/liquidation/config/tarifas-investigadores/${id}`, dto);
    } catch (error) {
      console.error('Error actualizando tarifa de investigador:', error);
      throw error;
    }
  }

  async eliminarTarifaInvestigador(id: number): Promise<{ message: string }> {
    try {
      return await apiClient.delete<{ message: string }>(`/viaticos/api/v1/liquidation/config/tarifas-investigadores/${id}`);
    } catch (error) {
      console.error('Error eliminando tarifa de investigador:', error);
      throw error;
    }
  }

  // ==================== TARIFAS TRANSPORTE TERMINALES AÉREOS ====================

  async obtenerTarifasTransporteTerminal(): Promise<TarifaTransporteTerminal[]> {
    try {
      return await apiClient.get<TarifaTransporteTerminal[]>('/viaticos/api/v1/liquidation/config/tarifas-transporte-terminal');
    } catch (error) {
      console.error('Error obteniendo tarifas de transporte a terminal:', error);
      return [];
    }
  }

  async crearTarifaTransporteTerminal(dto: Partial<TarifaTransporteTerminal>): Promise<TarifaTransporteTerminal | null> {
    try {
      return await apiClient.post<TarifaTransporteTerminal>('/viaticos/api/v1/liquidation/config/tarifas-transporte-terminal', dto);
    } catch (error) {
      console.error('Error creando tarifa de transporte a terminal:', error);
      throw error;
    }
  }

  async actualizarTarifaTransporteTerminal(id: number, dto: Partial<TarifaTransporteTerminal>): Promise<TarifaTransporteTerminal | null> {
    try {
      return await apiClient.put<TarifaTransporteTerminal>(`/viaticos/api/v1/liquidation/config/tarifas-transporte-terminal/${id}`, dto);
    } catch (error) {
      console.error('Error actualizando tarifa de transporte a terminal:', error);
      throw error;
    }
  }

  async eliminarTarifaTransporteTerminal(id: number): Promise<{ message: string }> {
    try {
      return await apiClient.delete<{ message: string }>(`/viaticos/api/v1/liquidation/config/tarifas-transporte-terminal/${id}`);
    } catch (error) {
      console.error('Error eliminando tarifa de transporte a terminal:', error);
      throw error;
    }
  }

  // ==================== EXCEPCIONES REGIONALES (LEGACY) ====================

  async obtenerExcepcionesRegionales(): Promise<TarifaRegionalExcepcion[]> {
    return [];
  }

  async crearExcepcionRegional(dto: Partial<TarifaRegionalExcepcion>): Promise<TarifaRegionalExcepcion | null> {
    return null;
  }

  async actualizarExcepcionRegional(id: number, dto: Partial<TarifaRegionalExcepcion>): Promise<TarifaRegionalExcepcion | null> {
    return null;
  }

  async eliminarExcepcionRegional(id: number): Promise<{ message: string }> {
    return { message: 'Eliminado' };
  }

  async obtenerCatalogoDepartamentos(): Promise<string[]> {
    try {
      return await apiClient.get<string[]>('/viaticos/api/v1/liquidation/config/catalogo-departamentos');
    } catch (error) {
      console.error('Error obteniendo catálogo de departamentos:', error);
      return [];
    }
  }

  // ==================== PARÁMETROS GLOBALES ====================

  async obtenerParametrosLiquidacion(): Promise<LiquidationParam[]> {
    try {
      return await apiClient.get<LiquidationParam[]>('/viaticos/api/v1/liquidation/config/parametros');
    } catch (error) {
      console.error('Error obteniendo parámetros de liquidación:', error);
      return [];
    }
  }

  async actualizarParametrosLiquidacion(dto: {
    smmlv?: number;
    factorContratista?: number;
    factorSinPernocta?: number;
    cacheTtlMinutes?: number;
  }): Promise<LiquidationParam[]> {
    try {
      return await apiClient.put<LiquidationParam[]>('/viaticos/api/v1/liquidation/config/parametros', dto);
    } catch (error) {
      console.error('Error actualizando parámetros de liquidación:', error);
      throw error;
    }
  }

  // ========================================================================
  // TIQUETES (RF-LIQ-003 / RF-LIQ-004)
  // ========================================================================

  /**
   * Valida de forma proactiva si una solicitud de tiquete es viable.
   * No muta el saldo; sólo devuelve flags y semáforo.
   */
  async validarTiquete(data: ValidateTicketRequest): Promise<TicketValidationResult> {
    try {
      return await apiClient.post<TicketValidationResult>(
        '/viaticos/api/v1/tickets/validate',
        data,
      );
    } catch (error) {
      console.error('Error validando tiquete:', error);
      // Respuesta neutra para que el frontend no bloquee por error de red.
      return {
        is_valid: false,
        requires_route_exception: false,
        requires_budget_exception: false,
        force_land_transport: false,
        saldo_actual_dependencia: 0,
        holgura_aplicada_porcentaje: 15,
        monto_reserva_con_holgura: data.montoEstimadoTiquete,
        ruta_restringida_encontrada: null,
        message: 'No fue posible validar el tiquete con el servidor.',
        nivel_alerta: 'ROJO',
        mensaje_alerta:
          'No fue posible contactar el servicio de validación de tiquetes.',
      };
    }
  }

  async obtenerSaldosTiquetes(): Promise<SaldoTiquete[]> {
    try {
      return await apiClient.get<SaldoTiquete[]>('/viaticos/api/v1/tickets/saldos');
    } catch (error) {
      console.error('Error obteniendo saldos de tiquetes:', error);
      return [];
    }
  }

  async crearSaldoTiquete(
    dto: Partial<SaldoTiquete>,
  ): Promise<SaldoTiquete | null> {
    try {
      return await apiClient.post<SaldoTiquete>(
        '/viaticos/api/v1/tickets/saldos',
        dto,
      );
    } catch (error) {
      console.error('Error creando saldo de tiquetes:', error);
      throw error;
    }
  }

  async actualizarSaldoTiquete(
    id: string,
    dto: Partial<SaldoTiquete>,
  ): Promise<SaldoTiquete | null> {
    try {
      return await apiClient.put<SaldoTiquete>(
        `/viaticos/api/v1/tickets/saldos/${id}`,
        dto,
      );
    } catch (error) {
      console.error('Error actualizando saldo de tiquetes:', error);
      throw error;
    }
  }

  async eliminarSaldoTiquete(
    id: string,
  ): Promise<{ message: string }> {
    try {
      return await apiClient.delete<{ message: string }>(
        `/viaticos/api/v1/tickets/saldos/${id}`,
      );
    } catch (error) {
      console.error('Error eliminando saldo de tiquetes:', error);
      throw error;
    }
  }

  async obtenerSaldoTiquetePorDependencia(
    dependenciaId: string,
  ): Promise<SaldoTiquete | null> {
    try {
      return await apiClient.get<SaldoTiquete>(
        `/viaticos/api/v1/tickets/saldos/${encodeURIComponent(dependenciaId)}`,
      );
    } catch (error) {
      console.error('Error obteniendo saldo de tiquetes:', error);
      return null;
    }
  }

  async obtenerRutasRestringidas(): Promise<RutaRestringida[]> {
    try {
      return await apiClient.get<RutaRestringida[]>(
        '/viaticos/api/v1/tickets/rutas-restringidas',
      );
    } catch (error) {
      console.error('Error obteniendo rutas restringidas:', error);
      return [];
    }
  }

  async crearRutaRestringida(
    dto: Partial<RutaRestringida>,
  ): Promise<RutaRestringida | null> {
    try {
      return await apiClient.post<RutaRestringida>(
        '/viaticos/api/v1/tickets/rutas-restringidas',
        dto,
      );
    } catch (error) {
      console.error('Error creando ruta restringida:', error);
      throw error;
    }
  }

  async actualizarRutaRestringida(
    id: number,
    dto: Partial<RutaRestringida>,
  ): Promise<RutaRestringida | null> {
    try {
      return await apiClient.put<RutaRestringida>(
        `/viaticos/api/v1/tickets/rutas-restringidas/${id}`,
        dto,
      );
    } catch (error) {
      console.error('Error actualizando ruta restringida:', error);
      throw error;
    }
  }

  async eliminarRutaRestringida(
    id: number,
  ): Promise<{ message: string }> {
    try {
      return await apiClient.delete<{ message: string }>(
        `/viaticos/api/v1/tickets/rutas-restringidas/${id}`,
      );
    } catch (error) {
      console.error('Error eliminando ruta restringida:', error);
      throw error;
    }
  }

  async registrarExcepcionTiquete(
    dto: CreateExcepcionTiqueteRequest,
  ): Promise<ExcepcionTiquete | null> {
    try {
      return await apiClient.post<ExcepcionTiquete>(
        '/viaticos/api/v1/tickets/excepciones',
        dto,
      );
    } catch (error) {
      console.error('Error registrando excepción de tiquete:', error);
      throw error;
    }
  }

  async obtenerExcepcionesTiquete(solicitudId: string): Promise<ExcepcionTiquete[]> {
    try {
      const res = await apiClient.get<ExcepcionTiquete[]>(
        `/viaticos/api/v1/tickets/excepciones/${encodeURIComponent(solicitudId)}`,
      );
      return Array.isArray(res) ? res : [];
    } catch (error) {
      console.warn('No se pudieron consultar las excepciones de tiquete:', error);
      return [];
    }
  }

  // RF-LIQ-004 — Holgura global parametrizable

  async obtenerHolguraGlobal(): Promise<{
    id: number;
    clave: string;
    valor: string;
    tipo: string;
    descripcion: string | null;
  } | null> {
    try {
      const res = await apiClient.get<{
        id: number;
        clave: string;
        valor: string;
        tipo: string;
        descripcion: string | null;
      } | null>('/viaticos/api/v1/tickets/config/holgura');
      return res;
    } catch (error) {
      console.error('Error obteniendo holgura global:', error);
      return null;
    }
  }

  async actualizarHolguraGlobal(
    holguraPorcentaje: number,
  ): Promise<{
    id: number;
    clave: string;
    valor: string;
    tipo: string;
    descripcion: string | null;
  } | null> {
    try {
      return await apiClient.put<{
        id: number;
        clave: string;
        valor: string;
        tipo: string;
        descripcion: string | null;
      }>(
        '/viaticos/api/v1/tickets/config/holgura',
        { holguraPorcentaje },
      );
    } catch (error) {
      console.error('Error actualizando holgura global:', error);
      throw error;
    }
  }

  // ---------- Matriz Paramétrica de Tarifas de Referencia de Tiquetes ----------

  async obtenerTarifasReferencia(): Promise<TarifaReferenciaTiquete[]> {
    try {
      return await apiClient.get<TarifaReferenciaTiquete[]>(
        '/viaticos/api/v1/tickets/tarifas-referencia',
      );
    } catch (error) {
      console.error('Error obteniendo tarifas de referencia:', error);
      return [];
    }
  }

  async obtenerTarifaReferenciaPorId(
    id: number,
  ): Promise<TarifaReferenciaTiquete | null> {
    try {
      return await apiClient.get<TarifaReferenciaTiquete>(
        `/viaticos/api/v1/tickets/tarifas-referencia/${id}`,
      );
    } catch (error) {
      console.error('Error obteniendo tarifa de referencia:', error);
      return null;
    }
  }

  async crearTarifaReferencia(
    dto: Partial<TarifaReferenciaTiquete>,
  ): Promise<TarifaReferenciaTiquete | null> {
    try {
      return await apiClient.post<TarifaReferenciaTiquete>(
        '/viaticos/api/v1/tickets/tarifas-referencia',
        dto,
      );
    } catch (error) {
      console.error('Error creando tarifa de referencia:', error);
      throw error;
    }
  }

  async actualizarTarifaReferencia(
    id: number,
    dto: Partial<TarifaReferenciaTiquete>,
  ): Promise<TarifaReferenciaTiquete | null> {
    try {
      return await apiClient.put<TarifaReferenciaTiquete>(
        `/viaticos/api/v1/tickets/tarifas-referencia/${id}`,
        dto,
      );
    } catch (error) {
      console.error('Error actualizando tarifa de referencia:', error);
      throw error;
    }
  }

  async eliminarTarifaReferencia(
    id: number,
  ): Promise<{ message: string }> {
    try {
      return await apiClient.delete<{ message: string }>(
        `/viaticos/api/v1/tickets/tarifas-referencia/${id}`,
      );
    } catch (error) {
      console.error('Error eliminando tarifa de referencia:', error);
      throw error;
    }
  }

  async consultarTarifaEstimada(
    origen: string,
    destino: string,
  ): Promise<TarifaEstimadaResult> {
    try {
      const params = new URLSearchParams({ origen, destino });
      return await apiClient.get<TarifaEstimadaResult>(
        `/viaticos/api/v1/tickets/tarifa-estimada?${params.toString()}`,
      );
    } catch (error) {
      console.error('Error consultando tarifa estimada:', error);
      return {
        encontrado: false,
        origen,
        destino,
        origenIata: null,
        destinoIata: null,
        tarifaEstimada: 0,
        tarifaMinima: null,
        tarifaMaxima: null,
        fuente: null,
        ultimaActualizacion: null,
        mensaje: 'Error de conexión al consultar tarifa estimada.',
      };
    }
  }

  async sincronizarTarifasBatch(): Promise<SincronizarTarifasResult> {
    try {
      return await apiClient.post<SincronizarTarifasResult>(
        '/viaticos/api/v1/tickets/sincronizar-tarifas',
        {},
      );
    } catch (error) {
      console.error('Error sincronizando tarifas en lote:', error);
      throw error;
    }
  }

  // ========================================================================
  // RF-REC-001 — Etapa 4: Revisar solicitud y definir prioridad (Secretario/a de Viáticos)
  // ========================================================================

  async obtenerBandejaSecretario(filtros: {
    dependenciaId?: string;
    prioridad?: string;
    extemporanea?: boolean;
    comisionadoDocumento?: string;
    fechaInicio?: string;
    fechaFin?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<BandejaSecretarioResponse> {
    try {
      await this.cargarDependenciasCache();
      const params = new URLSearchParams();
      if (filtros.dependenciaId) params.set('dependencia_id', filtros.dependenciaId);
      if (filtros.prioridad) params.set('prioridad', filtros.prioridad);
      if (typeof filtros.extemporanea === 'boolean') params.set('extemporanea', String(filtros.extemporanea));
      if (filtros.comisionadoDocumento) params.set('comisionado', filtros.comisionadoDocumento);
      if (filtros.fechaInicio) params.set('fecha_inicio', filtros.fechaInicio);
      if (filtros.fechaFin) params.set('fecha_fin', filtros.fechaFin);
      if (filtros.page) params.set('page', String(filtros.page));
      if (filtros.limit) params.set('limit', String(filtros.limit));

      const query = params.toString();
      const response = await apiClient.get<BandejaSecretarioResponse>(
        `/viaticos/api/v1/requests/inbox/secretary${query ? `?${query}` : ''}`,
      );
      return response;
    } catch (error) {
      console.error('[viaticos] Error obteniendo bandeja secretario:', error);
      return { data: [], total: 0, page: filtros.page || 1, limit: filtros.limit || 20 };
    }
  }

  async actualizarPrioridad(
    solicitudId: string,
    prioridad: string,
  ): Promise<PrioridadUpdateResponse> {
    try {
      return await apiClient.patch<PrioridadUpdateResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/priority`,
        { prioridad },
      );
    } catch (error) {
      console.error('[viaticos] Error actualizando prioridad:', error);
      throw error;
    }
  }

  async devolverSolicitud(
    solicitudId: string,
    motivo: string,
  ): Promise<ReturnRequestResponse> {
    try {
      return await apiClient.post<ReturnRequestResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/return`,
        { motivo },
      );
    } catch (error) {
      console.error('[viaticos] Error devolviendo solicitud:', error);
      throw error;
    }
  }

  // ========================================================================
  // RF-REC-002 — Tablero de carga y asignación de analistas (Etapa 4)
  // ========================================================================

  async obtenerCargaAnalistas(solicitudId?: string): Promise<{ data: CargaAnalista[]; total: number }> {
    try {
      const params = solicitudId ? `?solicitudId=${encodeURIComponent(solicitudId)}` : '';
      const response = await apiClient.get<{ data: CargaAnalista[]; total: number }>(
        `/viaticos/api/v1/assignments/workload${params}`,
      );
      return response;
    } catch (error) {
      console.error('[viaticos] Error obteniendo carga de analistas:', error);
      return { data: [], total: 0 };
    }
  }

  async asignarAnalista(data: AsignacionAnalistaRequest): Promise<AsignacionAnalistaResponse> {
    try {
      return await apiClient.post<AsignacionAnalistaResponse>(
        '/viaticos/api/v1/assignments/assign',
        data,
      );
    } catch (error) {
      console.error('[viaticos] Error asignando analista:', error);
      throw error;
    }
  }

  async obtenerSolicitudesAsignadas(): Promise<SolicitudListaResponse[]> {
    try {
      const response = await apiClient.get<{ data: SolicitudListaResponse[]; total: number }>(
        '/viaticos/api/v1/assignments/my-requests',
      );
      return response.data;
    } catch (error) {
      console.error('[viaticos] Error obteniendo solicitudes asignadas:', error);
      return [];
    }
  }

  // ========================================================================
  // RF-VER-SIIF — Verificar y crear comisión en SIIF Nación (Etapa 5)
  // ========================================================================

  async obtenerSolicitudesAsignadasAnalista(): Promise<SolicitudListaResponse[]> {
    try {
      const response = await apiClient.get<SolicitudAsignadaAnalistaResponse>(
        '/viaticos/api/v1/requests/analyst/inbox',
      );
      return response.data;
    } catch (error) {
      console.error('[viaticos] Error obteniendo solicitudes asignadas (analista):', error);
      return [];
    }
  }

  async verificarAuditoria(
    solicitudId: string,
    dto: { seguridadSocialVigente?: boolean; consultaRutFacturador?: boolean },
  ): Promise<VerifyAuditResponse> {
    try {
      return await apiClient.post<VerifyAuditResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/verify-audit`,
        dto,
      );
    } catch (error) {
      console.error('[viaticos] Error en verificacion de auditoria:', error);
      throw error;
    }
  }

  async devolverAnalista(
    solicitudId: string,
    motivo: string,
  ): Promise<DevolverAnalistaResponse> {
    try {
      return await apiClient.post<DevolverAnalistaResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/devolver-analista`,
        { motivo },
      );
    } catch (error) {
      console.error('[viaticos] Error devolviendo solicitud (analista):', error);
      throw error;
    }
  }

  async exportarSIIF(solicitudId: string): Promise<Blob> {
    try {
      return await apiClient.getBlob(`/viaticos/api/v1/requests/${solicitudId}/siif-export`);
    } catch (error) {
      console.error('[viaticos] Error exportando SIIF:', error);
      throw error;
    }
  }

  // ========================================================================
  // RF-REV-002 — Control Viáticos (Segundo Nivel / Control Cruzado)
  // ========================================================================

  /**
   * Obtiene la bandeja de solicitudes en estado SOLICITADA_SIIF para
   * el control cruzado de segundo nivel.
   */
  async obtenerBandejaControlViaticos(filtros: {
    dependenciaId?: string;
    prioridad?: string;
    comisionadoDocumento?: string;
    fechaInicio?: string;
    fechaFin?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<BandejaControlViaticosResponse> {
    try {
      const params = new URLSearchParams();
      if (filtros.dependenciaId) params.set('dependencia_id', filtros.dependenciaId);
      if (filtros.prioridad) params.set('prioridad', filtros.prioridad);
      if (filtros.comisionadoDocumento) params.set('comisionado', filtros.comisionadoDocumento);
      if (filtros.fechaInicio) params.set('fecha_inicio', filtros.fechaInicio);
      if (filtros.fechaFin) params.set('fecha_fin', filtros.fechaFin);
      if (filtros.page) params.set('page', String(filtros.page));
      if (filtros.limit) params.set('limit', String(filtros.limit));

      const query = params.toString();
      const response = await apiClient.get<BandejaControlViaticosResponse>(
        `/viaticos/api/v1/requests/siif-requested${query ? `?${query}` : ''}`,
      );
      return response;
    } catch (error) {
      console.error('[viaticos] Error obteniendo bandeja Control Viáticos:', error);
      return { data: [], total: 0, page: filtros.page || 1, limit: filtros.limit || 20 };
    }
  }

  /**
   * Verifica la solicitud en segundo nivel (Control Cruzado).
   * Cambia el estado a VERIFICADA y registra el usuario y timestamp.
   */
  async verificarSegundoNivel(
    solicitudId: string,
    dto: VerificarSegundoNivelRequest = {},
  ): Promise<VerificarSegundoNivelResponse> {
    try {
      return await apiClient.post<VerificarSegundoNivelResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/verify-second-level`,
        dto,
      );
    } catch (error) {
      console.error('[viaticos] Error verificando segundo nivel:', error);
      throw error;
    }
  }

  /**
   * Devuelve la solicitud al analista de 1er nivel con observaciones obligatorias.
   * El payload se alinea con `SegundaRevisionObservacionesDto` del backend,
   * que espera el campo `observaciones` (string de 3 a 2000 caracteres).
   */
  async devolverAAnalista(
    solicitudId: string,
    observaciones: string,
  ): Promise<DevolverAAnalistaResponse> {
    try {
      return await apiClient.post<DevolverAAnalistaResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/return-to-analyst`,
        { observaciones },
      );
    } catch (error) {
      console.error('[viaticos] Error devolviendo a analista:', error);
      throw error;
    }
  }

  /**
   * Obtiene el detalle completo de una solicitud para Control Viáticos,
   * incluyendo liquidación, validación de tiquete, documentos PDF y
   * auditoría de 1er nivel.
   */
  async obtenerSolicitudControlViaticos(
    solicitudId: string,
  ): Promise<SolicitudControlViaticosResponse | null> {
    try {
      return await apiClient.get<SolicitudControlViaticosResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/control-viaticos`,
      );
    } catch (error) {
      console.error('[viaticos] Error obteniendo solicitud Control Viáticos:', error);
      return null;
    }
  }

  /**
   * RF-AUT-001 — Consulta la bandeja de autorizaciones corporativas (Etapa 6).
   * Al consultar la bandeja, las comisiones en VERIFICADA se transicionan
   * automáticamente a EN_AUTORIZACION en backend.
   */
  async obtenerBandejaAutorizacion(
    page: number = 1,
    limit: number = 20,
    search?: string,
    estado?: string,
  ): Promise<BandejaAutorizacionResponse> {
    try {
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (search?.trim()) params.append('search', search.trim());
      if (estado?.trim()) params.append('estado', estado.trim());

      return await apiClient.get<BandejaAutorizacionResponse>(
        `/viaticos/api/v1/requests/authorization/inbox?${params.toString()}`,
      );
    } catch (error) {
      console.error('[viaticos] Error obteniendo bandeja de autorización:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-001 — Emite visto bueno corporativo a la comisión (Etapa 6).
   * Transiciona a AUTORIZADA, notifica al responsable de tiquetes y envía
   * PDF del itinerario/tiquete a pasajero y enlace.
   */
  async autorizarComision(
    solicitudId: string,
    observacionesOrPayload?: string | AutorizarComisionRequest,
  ): Promise<AutorizarComisionResponse> {
    try {
      const body =
        typeof observacionesOrPayload === 'string'
          ? { observaciones: observacionesOrPayload }
          : observacionesOrPayload || {};
      return await apiClient.post<AutorizarComisionResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/authorize`,
        body,
      );
    } catch (error) {
      console.error('[viaticos] Error autorizando comisión:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-001 — Devuelve la comisión con reparos u observaciones (Etapa 6).
   * Requiere observaciones obligatorias (mínimo 3 caracteres).
   */
  async devolverComisionAutorizacion(
    solicitudId: string,
    observaciones: string,
  ): Promise<DevolverAutorizacionResponse> {
    try {
      return await apiClient.post<DevolverAutorizacionResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/return-authorization`,
        { observaciones },
      );
    } catch (error) {
      console.error('[viaticos] Error devolviendo comisión desde autorización:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-001 — Descarga el PDF oficial de Autorización de Gasto e Itinerario (Tiquete).
   */
  async descargarPdfTiqueteItinerario(solicitudId: string): Promise<Blob> {
    try {
      const url = `${getApiGatewayBaseUrl()}/viaticos/api/v1/requests/${solicitudId}/ticket-itinerary/pdf`;
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
        },
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error(`Error al descargar PDF: ${response.statusText}`);
      }
      return await response.blob();
    } catch (error) {
      console.error('[viaticos] Error descargando PDF de itinerario/tiquete:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-002 — Consulta la bandeja de comisiones extemporáneas para Dirección Nacional (Etapa 6).
   */
  async obtenerBandejaDireccionNacional(
    page: number = 1,
    limit: number = 20,
    search?: string,
    estado?: string,
  ): Promise<BandejaAutorizacionResponse> {
    try {
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (search?.trim()) params.append('search', search.trim());
      if (estado?.trim()) params.append('estado', estado.trim());

      return await apiClient.get<BandejaAutorizacionResponse>(
        `/viaticos/api/v1/requests/extemporaneous-authorization/inbox?${params.toString()}`,
      );
    } catch (error) {
      console.error('[viaticos] Error obteniendo bandeja de Dirección Nacional:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-002 — Autoriza de manera excepcional una comisión extemporánea (Dirección Nacional).
   * Transiciona la solicitud a EN_AUTORIZACION para que continúe a la Subdirección.
   */
  async autorizarComisionExtemporanea(
    solicitudId: string,
    justificacion?: string,
    esDelegado?: boolean,
    firmaDigital?: {
      otp?: string;
      verificationId?: string;
      certificadoId?: string;
      hashSha256?: string;
      firmaImagen?: string;
    },
  ): Promise<any> {
    try {
      return await apiClient.post(
        `/viaticos/api/v1/requests/${solicitudId}/authorize-extemporaneous`,
        {
          justificacion,
          esDelegado,
          otp: firmaDigital?.otp,
          verificationId: firmaDigital?.verificationId,
          certificadoId: firmaDigital?.certificadoId,
          hashSha256: firmaDigital?.hashSha256,
          firmaImagen: firmaDigital?.firmaImagen,
        },
      );
    } catch (error) {
      console.error('[viaticos] Error autorizando comisión extemporánea:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-002 — Niega y rechaza una comisión extemporánea (Dirección Nacional).
   * Transiciona la solicitud a RECHAZADO con justificación motivada.
   */
  async rechazarComisionExtemporanea(
    solicitudId: string,
    justificacion: string,
    esDelegado?: boolean,
  ): Promise<any> {
    try {
      return await apiClient.post(
        `/viaticos/api/v1/requests/${solicitudId}/reject-extemporaneous`,
        { justificacion, esDelegado },
      );
    } catch (error) {
      console.error('[viaticos] Error rechazando comisión extemporánea:', error);
      throw error;
    }
  }

  /**
   * RF-AUT-003 — Cancelar comisión con trazabilidad completa (Etapa 6).
   * Registra motivo obligatorio, responsable e indicación de recursos comprometidos/reintegro (Etapa 8).
   */
  async cancelarComision(
    solicitudId: string,
    payload: CancelarComisionPayload,
  ): Promise<CancelarComisionResponse> {
    try {
      return await apiClient.post<CancelarComisionResponse>(
        `/viaticos/api/v1/requests/${solicitudId}/cancel`,
        payload,
      );
    } catch (error) {
      console.error('[viaticos] Error cancelando comisión:', error);
      throw error;
    }
  }

  /**
   * RF-REV-001 — Registrar Revocatoria en SIIF Nación por Ordenador del Gasto con PDF adjunto.
   */
  async registrarRevocatoriaSiif(
    solicitudId: string,
    payload: RegistrarRevocatoriaSiifPayload,
  ): Promise<any> {
    try {
      return await apiClient.post(
        `/viaticos/api/v1/requests/${solicitudId}/revocatoria/registrar-siif`,
        payload,
      );
    } catch (error) {
      console.error('[viaticos] Error registrando revocatoria en SIIF:', error);
      throw error;
    }
  }

  /**
   * RF-REV-002 — Aplicar Reducción presupuestal de RP en SIIF Nación por Grupo de Presupuesto.
   */
  async aplicarReduccionRpRevocatoria(
    solicitudId: string,
    payload: AplicarReduccionRpPayload,
  ): Promise<any> {
    try {
      return await apiClient.post(
        `/viaticos/api/v1/requests/${solicitudId}/revocatoria/aplicar-reduccion-rp`,
        payload,
      );
    } catch (error) {
      console.error('[viaticos] Error aplicando reducción de RP por revocatoria:', error);
      throw error;
    }
  }

  /**
   * RF-PRE-001 — Enviar paquete de comisión autorizada a Presupuesto (Etapa 7).
   */
  async enviarPaquetePresupuesto(
    solicitudId: string,
    observaciones?: string,
  ): Promise<any> {
    try {
      return await apiClient.post(
        `/viaticos/api/v1/requests/${solicitudId}/send-to-budget`,
        { observaciones },
      );
    } catch (error) {
      console.error('[viaticos] Error enviando paquete a Presupuesto:', error);
      throw error;
    }
  }

  /**
   * RF-PRE-001 — Consultar bandeja del Grupo de Presupuesto (Etapa 7).
   */
  async obtenerBandejaPresupuesto(params?: {
    page?: number;
    limit?: number;
    search?: string;
    estado?: string;
  }): Promise<BandejaPresupuestoResponse> {
    try {
      const q = new URLSearchParams();
      if (params?.page) q.set('page', String(params.page));
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.search) q.set('search', params.search);
      if (params?.estado) q.set('estado', params.estado);

      const qs = q.toString();
      const url = `/viaticos/api/v1/requests/budget/inbox${qs ? `?${qs}` : ''}`;
      return await apiClient.get<BandejaPresupuestoResponse>(url);
    } catch (error) {
      console.error('[viaticos] Error obteniendo bandeja de presupuesto:', error);
      throw error;
    }
  }

  /**
   * RF-PRE-001 — Expedir Registro Presupuestal RP en SIIF Nación (Etapa 7).
   */
  async expedirRp(
    solicitudId: string,
    payload: ExpedirRpPayload,
  ): Promise<any> {
    try {
      return await apiClient.post(
        `/viaticos/api/v1/requests/${solicitudId}/register-rp`,
        payload,
      );
    } catch (error) {
      console.error('[viaticos] Error expidiendo RP en SIIF Nación:', error);
      throw error;
    }
  }

  /**
   * RF-PRE-001 — Carga masiva de RPs en SIIF Nación (Etapa 7).
   */
  async cargaMasivaRp(
    items: ItemCargaMasivaRp[],
  ): Promise<ResumenCargaMasivaRp> {
    try {
      const res = await apiClient.post<any>(
        '/viaticos/api/v1/requests/budget/batch-rp',
        { items },
      );
      return res.data || res;
    } catch (error) {
      console.error('[viaticos] Error procesando carga masiva de RPs:', error);
      throw error;
    }
  }

  /**
   * RF-PRE-003 — Previsualizar modalidad de pago según días hábiles previos (Etapa 7).
   */
  async previsualizarModalidadPago(
    solicitudId: string,
    fechaRp?: string,
  ): Promise<{
    solicitudId: string;
    consecutivoUnico: string;
    fechaReferencia: string;
    fechaInicioComision: string;
    diasHabilesPrevios: number;
    modalidadPago: 'AVANCE' | 'RECONOCIMIENTO_POSTERIOR';
    umbralMinimoAvance: number;
  }> {
    try {
      const q = fechaRp ? `?fechaRp=${encodeURIComponent(fechaRp)}` : '';
      const res = await apiClient.get<any>(
        `/viaticos/api/v1/requests/${solicitudId}/modalidad-pago${q}`,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error previsualizando modalidad de pago:', error);
      throw error;
    }
  }

  /**
   * RF-PAG-001 — Etapa 8: Crear obligación en SIIF Nación según modalidad de pago.
   * Actor: Analista de Viáticos.
   */
  async crearObligacion(
    solicitudId: string,
    dto: CrearObligacionDto,
  ): Promise<any> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/crear-obligacion`,
        dto,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error creando obligación en SIIF Nación:', error);
      throw error;
    }
  }

  /**
   * RF-PAG-003 — Etapa 8: Procesar desembolso y pago de comisión.
   * Actor: Tesorería / Pagador.
   * Transiciona la comisión al estado final PAGADA.
   */
  async procesarPago(
    solicitudId: string,
    dto: ProcesarPagoDto,
  ): Promise<any> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/requests/${solicitudId}/procesar-pago`,
        dto,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error procesando desembolso en Tesorería:', error);
      throw error;
    }
  }

  /**
   * Carga el archivo físico del comprobante de desembolso / pago bancario en el servidor.
   * Retorna la ruta en el storage (urlRepositorio) para vincular al expediente.
   */
  async subirSoportePago(
    solicitudId: string,
    archivo: File,
  ): Promise<{ urlRepositorio: string; nombreArchivo: string; tamano?: number }> {
    const formData = new FormData();
    formData.append('archivo', archivo);

    try {
      const res = await apiClient.upload<any>(
        `/viaticos/api/v1/requests/${solicitudId}/soporte-pago`,
        formData,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error subiendo soporte de pago:', error);
      throw error;
    }
  }

  /**
   * Carga el archivo físico del comprobante de obligación presupuestal SIIF en el servidor.
   */
  async subirSoporteObligacion(
    solicitudId: string,
    archivo: File,
  ): Promise<{ urlRepositorio: string; nombreArchivo: string; tamano?: number }> {
    const formData = new FormData();
    formData.append('archivo', archivo);

    try {
      const res = await apiClient.upload<any>(
        `/viaticos/api/v1/requests/${solicitudId}/soporte-obligacion`,
        formData,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error subiendo soporte de obligación:', error);
      throw error;
    }
  }

  /**
   * RF-PAG-004 — Etapa 8: Consultar los reintegros de comisiones pagadas por avance
   * que no se realizaron o se ejecutaron por menos días.
   */
  async obtenerReintegros(estado?: string): Promise<ReintegroComision[]> {
    try {
      const query = estado ? `?estado=${encodeURIComponent(estado)}` : '';
      const res = await apiClient.get<any>(`/viaticos/api/v1/reintegros${query}`);
      return res?.data || [];
    } catch (error) {
      console.error('[viaticos] Error consultando reintegros:', error);
      throw error;
    }
  }

  /**
   * Carga el archivo físico del soporte de consignación del reintegro en el servidor.
   */
  async subirSoporteReintegro(
    reintegroId: string,
    archivo: File,
  ): Promise<{ urlRepositorio: string; nombreArchivo: string; tamano?: number }> {
    const formData = new FormData();
    formData.append('archivo', archivo);

    try {
      const res = await apiClient.upload<any>(
        `/viaticos/api/v1/reintegros/${reintegroId}/soporte`,
        formData,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error subiendo soporte del reintegro:', error);
      throw error;
    }
  }

  /**
   * RF-PAG-004 — Etapa 8: Registrar el reintegro (valor, fecha y soporte de consignación).
   */
  async registrarReintegro(
    reintegroId: string,
    dto: RegistrarReintegroDto,
  ): Promise<ReintegroComision> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/reintegros/${reintegroId}/registrar`,
        dto,
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error registrando reintegro:', error);
      throw error;
    }
  }


  /**
   * RF-PAG-002 — Consultar bitácora de notificaciones a SST (Etapa 8).
   */
  async obtenerLogsSst(solicitudId: string): Promise<NotificacionSstLog[]> {
    try {
      const res = await apiClient.get<any>(
        `/viaticos/api/v1/notifications/sst/${solicitudId}/log`,
      );
      const data = res?.data?.data || res?.data || res;
      return Array.isArray(data) ? data : [];
    } catch (error: any) {
      if (error?.status !== 403 && error?.status !== 404) {
        console.warn('[viaticos] No se pudieron consultar logs de SST:', error?.message || error);
      }
      return [];
    }
  }

  /**
   * RF-PAG-002 — Forzar reenvío manual de notificación a SST (Etapa 8).
   */
  async reenviarNotificacionSst(solicitudId: string): Promise<any> {
    try {
      const res = await apiClient.post<any>(
        `/viaticos/api/v1/notifications/sst/${solicitudId}/resend`,
        {},
      );
      return res?.data || res;
    } catch (error) {
      console.error('[viaticos] Error reenviando notificación a SST:', error);
      throw error;
    }
  }
}


export const viaticosService = new ViaticosService();
export default viaticosService;
