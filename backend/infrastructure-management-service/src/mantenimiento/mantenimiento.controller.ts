import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ParseIntPipe,
  HttpStatus,
  GoneException,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { MantenimientoService } from './mantenimiento.service.js';
import {
  CreateMantenimientoDto,
  CreateMantenimientoPublicoDto,
  UpdateMantenimientoEstadoDto,
  RemitirATIDto,
  IniciarValoracionDto,
  GuardarValoracionCompletaDto,
  ConfirmarRecepcionInsumosDto,
  NotaRecepcionInsumosTecnicoDto,
  RegistrarVoBoDto,
  RegistrarRevisionVoBoDto,
  VincularTramiteContractualDto,
  MarcarRequiereContratacionDto,
  ConfirmarEmergenciaDto,
  AsignarTecnicoPayload,
  RegistrarVoBoCierreDtDto,
} from './dto/create-mantenimiento.dto.js';
import { CerrarTecnicamenteDto } from './dto/cerrar-tecnicamente.dto.js';
import { ConfirmarConformidadDto } from './dto/confirmar-conformidad.dto.js';
import { RechazarConformidadDto } from './dto/rechazar-conformidad.dto.js';
import { CalificarSolicitudPublicaDto } from './dto/calificacion-publica.dto.js';
import { Public } from '../auth/public.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AuthUser } from '../auth/types.js';
import { requirePermission } from '../auth/permissions.helper.js';

const MAX_SIZE_20MB = 20 * 1024 * 1024;
const MIMES_PERMITIDOS =
  /^(image\/(png|jpe?g|gif|webp|heic|heif)|application\/pdf|video\/(mp4|webm|quicktime|x-m4v|x-msvideo|mpeg))$/i;
const EXTENSIONES_EVIDENCIA_PERMITIDAS =
  /\.(png|jpe?g|gif|webp|heic|heif|pdf|mp4|webm|mov|m4v|avi|mpeg)$/i;

const parseCsvHeader = (raw: unknown): string[] => {
  if (raw == null) return [];
  const txt = String(raw).trim();
  if (!txt) return [];
  try {
    const parsed = JSON.parse(txt);
    if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
  } catch {
    // ignore
  }
  return txt.split(/[,\s;|]+/).map((x) => x.trim()).filter(Boolean);
};

const obtenerUsuarioOpcionalDesdeRequest = (req: any): AuthUser | undefined => {
  const actual = req?.user;
  if (actual && typeof actual === 'object') {
    return {
      userId: String(actual.userId || ''),
      username: actual.username != null ? String(actual.username) : undefined,
      email: actual.email != null ? String(actual.email) : undefined,
      name: actual.name != null ? String(actual.name) : undefined,
      cargo: actual.cargo != null ? String(actual.cargo) : (req?.headers?.['x-user-cargo'] ? String(req.headers['x-user-cargo']) : undefined),
      roles: Array.isArray(actual.roles) ? actual.roles.map(String).filter(Boolean) : [],
      permissions: actual.permissions,
      codigoTecnico: actual.codigoTecnico != null ? String(actual.codigoTecnico).trim() : undefined,
    };
  }

  const headerUserId = req?.headers?.['x-user-id'];
  const headerEmail = req?.headers?.['x-user-email'];
  const headerUsername = req?.headers?.['x-user-username'];
  const headerName = req?.headers?.['x-user-name'];
  const headerCargo = req?.headers?.['x-user-cargo'];
  if (headerUserId == null && headerEmail == null && headerUsername == null) {
    return undefined;
  }

  return {
    userId: headerUserId != null ? String(headerUserId) : '',
    username: headerUsername != null ? String(headerUsername) : undefined,
    email: headerEmail != null ? String(headerEmail) : undefined,
    name: headerName != null ? String(headerName) : undefined,
    cargo: headerCargo != null ? String(headerCargo) : undefined,
    roles: parseCsvHeader(req?.headers?.['x-user-roles'] ?? req?.headers?.['x-user-role']),
    permissions: parseCsvHeader(req?.headers?.['x-user-permissions']),
    codigoTecnico:
      req?.headers?.['x-user-technical-code'] != null
        ? String(req.headers['x-user-technical-code']).trim()
        : (req?.headers?.['x-user-codigo-tecnico'] != null
          ? String(req.headers['x-user-codigo-tecnico']).trim()
          : undefined),
  };
};

@ApiTags('Mantenimiento e Infraestructura')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('mantenimiento')
export class MantenimientoController {
  constructor(private readonly mantenimientoService: MantenimientoService) {}

  // ---------------------------------------------------------------------------
  // Catálogos
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Catálogo dependencias desde schema auth (cross-schema raw query)
  // NUEVA REAJUSTE EFDS-173X: Área solicitante ya no es input de texto libre,
  // se selecciona del catálogo auth.dependencias activo.
  // DECLARADO ANTES del wildcard catalogos/:nombre para que NestJS matchee
  // primero el path static y no interprete "dependencias" como valor de :nombre.
  // ---------------------------------------------------------------------------
  @Get('catalogos/dependencias')
  @Public()
  @ApiOperation({
    summary:
      'Obtener el catálogo de dependencias/áreas del esquema auth (activo = true). Usado en el formulario de radicación de mantenimiento para reemplazar el input de texto libre del "Área solicitante". Retorna cod, nombre y id de sede relacionada.',
  })
  listarDependenciasCatalogo() {
    return this.mantenimientoService.listarDependenciasCatalogo();
  }

  @Get('catalogos/:nombre')
  @Public()
  @ApiOperation({ summary: 'Obtener un catálogo parametrizable (TIPO_MANTENIMIENTO, PRIORIDAD, TIPO_ATENCION, ESTADO_SOLICITUD, CATEGORIA_SERVICIO)' })
  getCatalogo(@Param('nombre') nombre: string) {
    const permitidos = ['TIPO_MANTENIMIENTO', 'PRIORIDAD', 'TIPO_ATENCION', 'ESTADO_SOLICITUD', 'CATEGORIA_SERVICIO'];
    if (!permitidos.includes(nombre)) {
      throw new BadRequestException(`Catálogo ${nombre} no permitido. Usa uno de: ${permitidos.join(', ')}`);
    }
    return this.mantenimientoService.getCatalogo(nombre, true);
  }

  // ---------------------------------------------------------------------------
  // Solicitudes
  // ---------------------------------------------------------------------------
  @Get()
  @ApiOperation({ summary: 'Listar solicitudes de mantenimiento (bandeja general). Usuario con permiso infraestructura.view_all ve bandeja general UMI (default excluye TI); incluirTI=true también incluye remitidas TI. Si solo tiene read_own, ve únicamente sus solicitudes radicadas (filtradas por usuarioSolicitanteId).' })
  @ApiQuery({ name: 'estado', required: false })
  @ApiQuery({ name: 'prioridad', required: false })
  @ApiQuery({ name: 'idCategoria', required: false, description: 'Filtrar por categoria servicio EFDS-1732 (idCatalogo CATEGORIA_SERVICIO, 47..54 = CS_001..CS_008)' })
  @ApiQuery({ name: 'incluirTI', required: false, description: 'Si true, incluye también solicitudes con area_responsable_actual = TI. Default false para usuarios UMI.' })
  @ApiQuery({ name: 'idDireccionTerritorial', required: false, description: 'Filtro por Dirección Territorial (para usuarios con visibilidad central).' })
  @ApiQuery({ name: 'idCetap', required: false, description: 'Filtro por CETAP municipal (para usuarios con visibilidad central).' })
  @ApiResponse({ status: 401, description: 'JWT o headers x-user-id/x-user-roles faltantes' })
  @ApiResponse({ status: 403, description: 'Permisos insuficientes' })
  findAll(
    @Query('estado') estado?: string,
    @Query('prioridad') prioridad?: string,
    @Query('incluirTI') incluirTI?: string,
    @Query('idCategoria') idCategoria?: string,
    @Query('idDireccionTerritorial') idDireccionTerritorial?: string,
    @Query('idCetap') idCetap?: string,
    @Req() req?: any,
  ) {
    const incluir = String(incluirTI || '').toLowerCase() === 'true';
    const idCatParsed = (idCategoria && idCategoria.trim() !== '' && Number.isInteger(+idCategoria)) ? Number(idCategoria) : undefined;
    const filtrosTerritoriales = {
      idDireccionTerritorial: (idDireccionTerritorial && idDireccionTerritorial.trim() !== '' && !isNaN(+idDireccionTerritorial)) ? Number(idDireccionTerritorial) : undefined,
      idCetap: (idCetap && idCetap.trim() !== '' && !isNaN(+idCetap)) ? Number(idCetap) : undefined,
    };
    return this.mantenimientoService.findAll(estado, prioridad, incluir, idCatParsed, req?.user || null, filtrosTerritoriales);
  }

  @Get('auth/ambito-territorial')
  @ApiOperation({ summary: 'Obtener el ámbito territorial y permisos regionales del usuario autenticado' })
  @ApiResponse({ status: 200, description: 'Ámbito territorial resuelto del usuario' })
  getAmbitoTerritorial(@Req() req: any) {
    return this.mantenimientoService.resolverAmbitoTerritorial(req?.user || null);
  }

  @Get('mis-solicitudes')
  @ApiOperation({ summary: 'Consultar las solicitudes radicadas por el usuario autenticado' })
  @ApiResponse({ status: 403, description: 'Usuario no autenticado' })
  findMisSolicitudes(@Req() req: any) {
    const usuarioId = req?.user?.userId;
    return this.mantenimientoService.findByUsuario(usuarioId);
  }

  // ---------------------------------------------------------------------------
  // CRUD MINI categorías de servicio (EFDS-1732 mini).
  // Declarado ANTES de @Get(':id') para que el path estatico 'categorias-servicio'
  // no sea capturado por el comodín :id que espera un UUID de solicitud.
  // ---------------------------------------------------------------------------

  @Get('categorias-servicio')
  @Public()
  @ApiOperation({
    summary:
      'Listar todas las categorías de servicio (8 oficiales precargadas CS_001..CS_008 + nuevas que se creen). Use ?soloActivos=true para filtrar solo las activas.',
  })
  listarCategoriasServicio(@Query('soloActivos') soloActivos?: string) {
    const activos = String(soloActivos || '').toLowerCase() === 'true';
    return this.mantenimientoService.listarCategoriasServicio(
      soloActivos === undefined ? undefined : activos,
    );
  }

  @Post('categorias-servicio')
  @ApiOperation({
    summary:
      'Crear una nueva categoría o subcategoría de servicio. Exclusivo Coordinador GIM. Si se envía parentCodigo/idCategoriaPadre se registra como subcategoría vinculada.',
  })
  crearCategoriaServicio(
    @Body()
    body: {
      codigo: string;
      nombre: string;
      descripcion?: string;
      orden?: number;
      isActivo?: boolean;
      color?: string;
      parentCodigo?: string;
      idCategoriaPadre?: number;
    },
    @Req() req: any,
  ) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    requirePermission('INFRAESTRUCTURA.PARAM.CATEGORIES_CRU', user);
    return this.mantenimientoService.crearCategoriaServicio(body);
  }

  @Patch('categorias-servicio/:id')
  @ApiOperation({
    summary:
      'Actualizar una categoría o subcategoría de servicio por id. Exclusivo Coordinador GIM. Permite modificar codigo, nombre, descripcion, orden, isActivo, color y parentCodigo.',
  })
  actualizarCategoriaServicio(
    @Param('id', ParseIntPipe) idCatalogo: number,
    @Body()
    body: {
      nombre?: string;
      descripcion?: string;
      orden?: number;
      codigo?: string;
      isActivo?: boolean;
      color?: string;
      parentCodigo?: string | null;
      idCategoriaPadre?: number | null;
    },
    @Req() req: any,
  ) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    requirePermission('INFRAESTRUCTURA.PARAM.CATEGORIES_CRU', user);
    return this.mantenimientoService.actualizarCategoriaServicio(idCatalogo, body);
  }

  @Patch('categorias-servicio/:id/toggle')
  @ApiOperation({
    summary: 'Toggle rápido activar/desactivar una categoría de servicio. Exclusivo Coordinador GIM. Devuelve el item actualizado.',
  })
  toggleCategoriaServicio(@Param('id', ParseIntPipe) idCatalogo: number, @Req() req: any) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    requirePermission('INFRAESTRUCTURA.PARAM.CATEGORIES_CRU', user);
    return this.mantenimientoService.toggleCategoriaServicio(idCatalogo);
  }

  @Delete('categorias-servicio/:id')
  @ApiOperation({
    summary: 'Eliminar una categoría de servicio por id. Exclusivo Coordinador GIM. Devuelve eliminado:true si se borró correctamente.',
  })
  eliminarCategoriaServicio(@Param('id', ParseIntPipe) idCatalogo: number, @Req() req: any) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    requirePermission('INFRAESTRUCTURA.PARAM.CATEGORIES_CRU', user);
    return this.mantenimientoService.eliminarCategoriaServicio(idCatalogo);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1733-bis HUECO 1: Parámetros tiempo respuesta POR CATEGORÍA
  // (RF-INF-004 L104 TD-FO: "El tiempo POR CATEGORÍA parametriza 1..3 días").
  // listarParametrosTiempoPorCategoria devuelve array 8 filas (47..54).
  // GET por idCategoria → path opcional query ?idCategoria=48.
  // PATCH obligatorio idCategoria.
  // ---------------------------------------------------------------------------
  @Get('parametros/tiempo-respuesta')
  @ApiOperation({
    summary:
      'EFDS-1733-bis: Listar los 8 parámetros tiempo-respuesta POR CATEGORÍA (47..54). Si envía ?idCategoria=48 devuelve 1 sola; si no, array 8.',
  })
  obtenerParametroTiempoRespuesta(@Query('idCategoria') idCategoria?: string) {
    const parsed = (idCategoria && String(idCategoria).trim() !== '' && Number.isInteger(+idCategoria))
      ? Number(idCategoria)
      : undefined;
    if (parsed !== undefined) {
      return this.mantenimientoService.obtenerParametroTiempoRespuesta(parsed);
    }
    return this.mantenimientoService.listarParametrosTiempoPorCategoria();
  }

  @Patch('parametros/tiempo-respuesta')
  @ApiOperation({
    summary:
      'EFDS-1733-bis: Actualizar parámetro tiempo-respuesta POR CATEGORÍA. Exclusivo Coordinador GIM. Body requiere {idCategoria (47..54), dias (1..3)}. Fuera rango BadRequest 400.',
  })
  actualizarParametroTiempoRespuesta(@Body() body: { idCategoria: number; dias: number }, @Req() req: any) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    requirePermission('INFRAESTRUCTURA.PARAM.SLA_CRU', user);
    return this.mantenimientoService.actualizarParametroTiempoRespuesta(
      Number(body?.idCategoria),
      Number(body?.dias),
    );
  }

  @Get('parametros/reglas-escalamiento')
  @ApiOperation({
    summary:
      'EFDS-1733: Listar las 2 reglas de escalamiento oficiales (001 eléctrica especialista / 002 equidad carga menor resto 7 categorías).',
  })
  listarReglasEscalamiento() {
    return this.mantenimientoService.listarReglasEscalamiento();
  }

  @Patch('parametros/reglas-escalamiento/:idRegla')
  @ApiOperation({
    summary:
      'EFDS-1733: Actualizar una regla de escalamiento. Exclusivo Coordinador GIM. Principal uso: ligar un técnico al regla_001 eléctrica. body.tecnicoCodigo = string o null para desligar.',
  })
  actualizarReglaEscalamiento(
    @Param('idRegla', ParseIntPipe) idRegla: number,
    @Body()
    body: {
      tecnicoCodigo?: string | null;
      isActivo?: boolean;
      metadata?: Record<string, any>;
    },
    @Req() req: any,
  ) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    requirePermission('INFRAESTRUCTURA.PARAM.SLA_CRU', user);
    return this.mantenimientoService.actualizarReglaEscalamiento(idRegla, body);
  }

  @Get('parametros/vobo-config')
  @Public()
  @ApiOperation({
    summary:
      'Fase 3 Req. #3: Consultar configuración parametrizable de Visto Bueno (VoBo) sobre valoración técnica.',
  })
  getVoBoConfig() {
    return this.mantenimientoService.getVoBoConfig();
  }

  @Patch('parametros/vobo-config')
  @Public()
  @ApiOperation({
    summary:
      'Fase 3 Req. #3: Actualizar configuración parametrizable de Visto Bueno (VoBo) sobre valoración técnica.',
  })
  actualizarVoBoConfig(@Body() body: any) {
    return this.mantenimientoService.updateVoBoConfig(body);
  }

  @Get('parametros/conformidad-config')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1737 / RF-INF-008: Consultar configuración parametrizable de plazo y cierre automático de conformidad.',
  })
  getConformidadConfig() {
    return this.mantenimientoService.getConformidadConfig();
  }

  @Patch('parametros/conformidad-config')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1737 / RF-INF-008: Actualizar configuración parametrizable de plazo y cierre automático de conformidad.',
  })
  actualizarConformidadConfig(@Body() body: any, @Req() req: any) {
    return this.mantenimientoService.updateConformidadConfig(body, req?.user);
  }

  @Get('parametros/notificaciones-ans-config')
  @Public()
  @ApiOperation({
    summary:
      'Consultar configuración parametrizable exclusiva de Infraestructura: umbral de alerta ANS y canales de notificación.',
  })
  getNotificacionesYAnsConfig() {
    return this.mantenimientoService.getNotificacionesYAnsConfig();
  }

  @Patch('parametros/notificaciones-ans-config')
  @Public()
  @ApiOperation({
    summary:
      'Actualizar configuración parametrizable exclusiva de Infraestructura: umbral de alerta ANS y canales de notificación.',
  })
  actualizarNotificacionesYAnsConfig(@Body() body: any, @Req() req: any) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    return this.mantenimientoService.updateNotificacionesYAnsConfig(body, user);
  }

  @Get('conformidad/pendientes')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1737 / RF-INF-008: Listar solicitudes en estado COMPLETADA pendientes de confirmación con estado de vencimiento.',
  })
  listarPendientesConformidad() {
    return this.mantenimientoService.listarSolicitudesPendientesConformidad();
  }

  // ---------------------------------------------------------------------------
  // Planes de Mantenimiento Preventivo Recurrente (Hoja 8 Plantilla UMI v1)
  // ---------------------------------------------------------------------------
  @Get('planes-preventivos')
  @Public()
  @ApiOperation({
    summary: 'Listar rutinas del Plan de Mantenimiento Preventivo UMI.',
  })
  listarPlanesPreventivos(@Query('incluirInactivos') incluirInactivos?: string) {
    const incluir =
      incluirInactivos === undefined
        ? true
        : String(incluirInactivos).toLowerCase() !== 'false';
    return this.mantenimientoService.listarPlanesPreventivos(incluir);
  }

  @Post('planes-preventivos')
  @ApiOperation({
    summary: 'Crear una nueva rutina en el Plan de Mantenimiento Preventivo UMI.',
  })
  crearPlanPreventivo(@Body() body: any, @Req() req: any) {
    return this.mantenimientoService.crearPlanPreventivo(body, req?.user);
  }

  @Patch('planes-preventivos/:idPlan')
  @ApiOperation({
    summary: 'Actualizar sede, categoría, periodicidad, responsable o fecha de inicio de una rutina preventiva.',
  })
  actualizarPlanPreventivo(
    @Param('idPlan') idPlan: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    return this.mantenimientoService.actualizarPlanPreventivo(idPlan, body, req?.user);
  }

  @Post('planes-preventivos/:idPlan/generar-solicitud')
  @ApiOperation({
    summary: 'Generar una orden/solicitud real de mantenimiento PREVENTIVO a partir de una rutina programada.',
  })
  generarSolicitudDesdePlanPreventivo(
    @Param('idPlan') idPlan: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    return this.mantenimientoService.generarSolicitudDesdePlanPreventivo(idPlan, body || {}, req?.user);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1733 / EFDS-174X: Técnicos mantenimiento
  // OPCIÓN A (DECISIÓN FINAL): Source of Truth = auth-service roles P3/P4.
  // Modo híbrido backward-compat: GET /tecnicos sirve shape CatalogoItem igual.
  // CRUD legacy catalogo DEPRECADO 410 Gone.
  // ---------------------------------------------------------------------------
  @Get('tecnicos')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-174X: Listar técnicos mantenimiento UMI (híbrido). Por defecto solo activos; use ?soloActivos=false para todos. Source of Truth: auth-service usuarios con roles P3 (Eléctrico especializado) o P4 (Multipropósito).',
  })
  listarTecnicos(@Query('soloActivos') soloActivos?: string) {
    const activos =
      soloActivos === undefined
        ? true
        : String(soloActivos).toLowerCase() === 'true';
    return this.mantenimientoService.listarTecnicos(activos);
  }

  @Get('tecnicos/con-carga-vigente')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-174X: Listar técnicos mantenimiento con cargaVigente. Source of Truth auth P3/P4; cálculo de carga por id_tecnico_asignado (UUID) o fallback legacy por responsableAsignado.',
  })
  listarTecnicosConCargaVigente(@Query('incluirInactivos') incluirInactivos?: string) {
    const todos = String(incluirInactivos || '').toLowerCase() === 'true';
    return this.mantenimientoService.listarTecnicosConCargaVigente(todos);
  }

  @Get('tecnicos/:idTecnico/carga-vigente')
  @ApiOperation({
    summary:
      'EFDS-174X: Carga vigente puntual de un técnico. Acepta UUID id_user auth (nuevo) o idCatalogo legacy (número catalogo_item).',
  })
  @ApiResponse({ status: 404, description: 'Técnico no encontrado por UUID o idCatalogo legacy.' })
  async getCargaVigenteTecnico(@Param('idTecnico') idTecnico: string) {
    const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
    const esUuid = UUID_RE.test(String(idTecnico || '').trim());
    const esNumLegacy = /^\d+$/.test(String(idTecnico || '').trim());

    if (esUuid) {
      const idUserAuth = String(idTecnico).trim();
      const todos = await this.mantenimientoService.listarTecnicos(true);
      const tecnico = todos.find((t: any) => String(t?.metadata?.idUserAuth || '').toLowerCase() === idUserAuth.toLowerCase());
      if (!tecnico) {
        throw new NotFoundException(`Técnico UUID ${idUserAuth} no existe o no tiene rol P3/P4 UMI.`);
      }
      const carga = await this.mantenimientoService.calcularCargaVigenteTecnico(idUserAuth);
      return {
        idTecnico: idUserAuth,
        idUserAuth,
        codigo: tecnico.codigo,
        nombre: tecnico.nombre,
        roleCod: tecnico.metadata?.roleCod,
        cargaVigente: carga,
      };
    }

    if (esNumLegacy) {
      const idCat = parseInt(idTecnico, 10);
      const tecnico = await this.mantenimientoService['catalogoRepo'].findOne({
        where: {
          catalogo: 'TECNICO_MANTENIMIENTO',
          idCatalogo: idCat,
        },
      } as any);
      if (!tecnico) {
        throw new NotFoundException(`Técnico legacy #${idCat} no existe.`);
      }
      const carga = await this.mantenimientoService.calcularCargaVigenteTecnico(tecnico.codigo);
      return { idTecnico: idCat, codigo: tecnico.codigo, nombre: tecnico.nombre, cargaVigente: carga, legacy: true };
    }

    throw new BadRequestException(
      `idTecnico inválido. Use UUID auth-service o idCatalogo legacy numérico. Recibido: ${idTecnico}`,
    );
  }

  @Post('tecnicos')
  @ApiOperation({
    deprecated: true,
    summary:
      '[DEPRECADO 410] EFDS-174X: Ya no se crean técnicos en catálogo infra. Designar rol P3 (TECNICO_ELECTRICO_ESPECIALIZADO) o P4 (TECNICO_UMI_MULTIPROPOSITO) en MFE Gestión Personas sobre la persona.',
  })
  @ApiResponse({ status: 410, description: 'Recurso retirado permanentemente. Usar Gestión Personas + roles P3/P4.' })
  crearTecnico(
    @Body()
    body: {
      codigo: string;
      nombre: string;
      email?: string;
      telefono?: string;
      especialidades?: string[];
      orden?: number;
      isActivo?: boolean;
    },
  ) {
    return this.mantenimientoService.crearTecnico(body);
  }

  @Patch('tecnicos/:idTecnico')
  @ApiOperation({
    deprecated: true,
    summary:
      '[DEPRECADO 410] EFDS-174X: Ya no se editan técnicos en catálogo infra. Source of Truth = auth-service. Editar persona/roles en MFE Gestión Personas.',
  })
  @ApiResponse({ status: 410, description: 'Recurso retirado permanentemente. Usar Gestión Personas.' })
  actualizarTecnico(
    @Param('idTecnico') idTecnico: string,
    @Body()
    body: {
      codigo?: string;
      nombre?: string;
      email?: string;
      telefono?: string;
      especialidades?: string[];
      orden?: number;
      isActivo?: boolean;
    },
  ) {
    const idNum = /^\d+$/.test(String(idTecnico || '')) ? parseInt(idTecnico, 10) : 0;
    return this.mantenimientoService.actualizarTecnico(idNum, body);
  }

  @Patch('tecnicos/:idTecnico/toggle')
  @ApiOperation({
    deprecated: true,
    summary:
      '[DEPRECADO 410] EFDS-174X: Toggle isActivo ya no se maneja en catálogo infra. Es campo is_active auth-service. Designar/retirar roles P3/P4 en Gestión Personas.',
  })
  @ApiResponse({ status: 410, description: 'Recurso retirado permanentemente. Usar Gestión Personas + roles.' })
  toggleTecnico(@Param('idTecnico') idTecnico: string) {
    const idNum = /^\d+$/.test(String(idTecnico || '')) ? parseInt(idTecnico, 10) : 0;
    return this.mantenimientoService.toggleTecnico(idNum);
  }

  @Delete('tecnicos/:idTecnico')
  @ApiOperation({
    deprecated: true,
    summary:
      '[DEPRECADO 410] EFDS-174X: No se eliminan técnicos vía catálogo. Retirar roles P3/P4 en MFE Gestión Personas. La persona permanece en auth-service.',
  })
  @ApiResponse({ status: 410, description: 'Recurso retirado permanentemente. Retirar roles P3/P4 en Gestión Personas.' })
  eliminarTecnico(@Param('idTecnico') idTecnico: string) {
    const idNum = /^\d+$/.test(String(idTecnico || '')) ? parseInt(idTecnico, 10) : 0;
    return this.mantenimientoService.eliminarTecnico(idNum);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1733: Motor sugerir asignación
  // ---------------------------------------------------------------------------
  @Post(':idSolicitud/sugerir-asignacion')
  @ApiOperation({
    summary:
      'EFDS-1733: Sugerir técnico para una solicitud. Si eléctricas (idCategoria=48) regla ESPECIALIZACION obligatoria. Resto categorías: EQUIDAD menor carga vigente.',
  })
  sugerirAsignacion(@Param('idSolicitud') idSolicitud: string) {
    return this.mantenimientoService.sugerirAsignacion(idSolicitud);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1734 RF-INF-005: 3 acciones análisis (aprobar-asignar / rechazar / redistribuir)
  // Guard clause por roles dentro del service (SUPER_ADMIN | GESTOR_MANTENIMIENTO).
  // Declarados ANTES de POST() radicar y ANTES de GET :id wildcard para evitar routing conflict.
  // ---------------------------------------------------------------------------
  @Post(':idSolicitud/aprobar-asignar')
  @ApiOperation({
    summary:
      'EFDS-1734 RF-INF-005 AC-01: Aprobar una solicitud. Asigna técnico o modalidad de ejecutor territorial y pasa estado ASIGNADA.',
  })
  @ApiResponse({ status: 200, description: 'Solicitud aprobada. Histórico auditoría actualizado.' })
  @ApiResponse({ status: 400, description: 'Técnico inactivo/inexistente o faltante en flujo UMI físico.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente.' })
  aprobarYAsignar(
    @Param('idSolicitud') idSolicitud: string,
    @Body() body: AsignarTecnicoPayload,
    @Req() req: any,
  ) {
    return this.mantenimientoService.aprobarYAsignar(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/vobo-cierre-dt')
  @ApiOperation({
    summary:
      'RF-INF-013 / RF-INF-005: Registrar Visto Bueno (VoBo) de cierre técnico por parte de la Dirección Territorial.',
  })
  @ApiResponse({ status: 200, description: 'VoBo DT registrado exitosamente.' })
  @ApiResponse({ status: 403, description: 'No autorizado para emitir VoBo sobre esta Dirección Territorial.' })
  registrarVoBoCierreDt(
    @Param('idSolicitud') idSolicitud: string,
    @Body() body: RegistrarVoBoCierreDtDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.registrarVoBoCierreDt(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/vobo-revision')
  @ApiOperation({
    summary:
      'EFDS-2355: Registrar Revisión Técnica previa (modalidad 2 actores) sobre la valoración de una solicitud.',
  })
  @ApiResponse({ status: 200, description: 'Revisión técnica registrada exitosamente.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente.' })
  registrarRevisionVoBo(
    @Param('idSolicitud') idSolicitud: string,
    @Body() body: RegistrarRevisionVoBoDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.registrarRevisionVoBoTecnico(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/vobo')
  @ApiOperation({
    summary:
      'Registrar Visto Bueno (VoBo) del Coordinador / Encargado UMI sobre la valoración técnica de una solicitud.',
  })
  @ApiResponse({ status: 200, description: 'VoBo registrado correctamente en la solicitud.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente (requiere Encargado UMI o Administrador).' })
  registrarVoBo(
    @Param('idSolicitud') idSolicitud: string,
    @Body() body: RegistrarVoBoDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.registrarVoBo(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/tramite-contractual')
  @ApiOperation({
    summary:
      'EFDS-2353 / RF-INF-012: Vincular proceso contractual / SECOP II para solicitudes de Mantenimiento Mayor con diagnóstico y VoBo.',
  })
  @ApiResponse({ status: 200, description: 'Trámite contractual vinculado exitosamente.' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente (requiere rol de asignador o coordinación GIM).' })
  vincularTramiteContractual(
    @Param('idSolicitud') idSolicitud: string,
    @Body() body: VincularTramiteContractualDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.vincularTramiteContractual(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/rechazar')
  @ApiOperation({
    summary:
      'EFDS-1734 RF-INF-005 AC-02: Rechazar una solicitud. Estado pasa a RECHAZADA, motivoRechazo (≥10 chars obligatorio) visible por el solicitante en findById/listado, responsableAsignado se limpia. Solo SUPER_ADMIN o GESTOR_MANTENIMIENTO.',
  })
  @ApiResponse({ status: 200, description: 'Solicitud rechazada. Motivo persistido y visible al solicitante.' })
  @ApiResponse({ status: 400, description: 'Motivo de rechazo vacío o longitud menor a 10 caracteres.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente (requiere SUPER_ADMIN o GESTOR_MANTENIMIENTO).' })
  rechazar(
    @Param('idSolicitud') idSolicitud: string,
    @Body()
    body: {
      motivo: string;
      observaciones?: string | null;
    },
    @Req() req: any,
  ) {
    return this.mantenimientoService.rechazar(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/redistribuir')
  @ApiOperation({
    summary:
      'EFDS-1734 RF-INF-005 AC-01: Redistribuir asignación (cambio de técnico o reactivación desde RECIBIDA/RECHAZADA). Si estado=RECIBIDA/RECHAZADA pasa automáticamente a ASIGNADA; si ASIGNADA/EN_ANALISIS/EN_PROGRESO mantiene estado. Motivo redistribución opcional. Solo SUPER_ADMIN o GESTOR_MANTENIMIENTO.',
  })
  @ApiResponse({ status: 200, description: 'Técnico redistribuido. Histórico auditoría actualizado.' })
  @ApiResponse({ status: 400, description: 'Técnico inactivo/inexistente.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente (requiere SUPER_ADMIN o GESTOR_MANTENIMIENTO).' })
  redistribuir(
    @Param('idSolicitud') idSolicitud: string,
    @Body()
    body: {
      tecnicoCodigo?: string;
      idTecnicoAsignado?: string;
      motivoRedistribucion?: string | null;
      observaciones?: string | null;
    },
    @Req() req: any,
  ) {
    return this.mantenimientoService.redistribuir(idSolicitud, body, req?.user);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1735 RF-INF-006: Valoración en campo y registro de insumos requeridos
  // Rutas estaticas /valoraciones/* DECLARADAS ANTES de wildcard :id y :idSolicitud
  // para evitar routing conflict.
  // ---------------------------------------------------------------------------
  @Get('valoraciones/mis-asignadas')
  @ApiOperation({
    summary:
      'EFDS-1735 RF-INF-006: Listar las valoraciones pendientes asignadas al técnico autenticado. Útil para bandeja personalizada de campo.',
  })
  @ApiQuery({ name: 'estado', required: false, description: 'Filtrar valoraciones por estado (EN_CAMPO_VALORACION | EN_ESPERA_DE_INSUMOS).' })
  listarMisValoracionesAsignadas(@Req() req: any, @Query('estado') estado?: string) {
    return this.mantenimientoService.listarValoraciones(null, req?.user, estado);
  }

  @Put('valoraciones/:idValoracion')
  @ApiOperation({
    summary:
      'EFDS-1735 RF-INF-006 AC-01..AC-03: Guardar valoración completa (diagnóstico + alcance + insumos + evidencias). Si hay materiales NO_DISPONIBLES: pasa solicitud a EN_ESPERA_DE_INSUMOS y extiende SLA automáticamente. Si cero insumos o todos DISPONIBLES: pasa a EN_PROGRESO. Sólo técnico asignado, Encargado o SUPER_ADMIN.',
  })
  @ApiResponse({ status: 200, description: 'Valoración guardada. Solicitud transiciona EN_PROGRESO o EN_ESPERA_DE_INSUMOS según insumos.' })
  @ApiResponse({ status: 400, description: 'Validación fallida: diagnóstico/alcance <10 chars, tiempo <0.25h, CS_002 requiereApagado undefined, insumo NO_DISPONIBLE sin tiempoAdquisicion.' })
  @ApiResponse({ status: 403, description: 'Usuario no es técnico asignado, o Multipropósito intentando valorar CS_002.' })
  @ApiResponse({ status: 409, description: 'Solicitud no está EN_CAMPO_VALORACION o valoración no pertenece a solicitud.' })
  guardarValoracionCompleta(
    @Param('idValoracion') idValoracion: string,
    @Body() dto: GuardarValoracionCompletaDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.guardarValoracionCompleta(idValoracion, dto, req?.user);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1735 RF-INF-006: Acciones sobre una solicitud (:idSolicitud)
  // Declaradas ANTES de :id wildcard para evitar colisiones con GET /:id.
  // ---------------------------------------------------------------------------
  
  @Post(':idSolicitud/marcar-requiere-contratacion')
  @ApiOperation({ summary: 'Técnico o gestor marca la solicitud como requirente de contratación / compra externa (EFDS-2354)' })
  async marcarRequiereContratacion(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: MarcarRequiereContratacionDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.marcarRequiereContratacion(idSolicitud, dto, req?.user);
  }

  @Post(':idSolicitud/cerrar-falta-insumos')
  @ApiOperation({
    summary: 'EFDS-1735: Cierre formal de solicitud por no disponibilidad de insumos y sin alternativa viable de compra oportuna',
  })
  async cerrarPorFaltaDeInsumos(
    @Param('idSolicitud') idSolicitud: string,
    @Body() body: { insumosFaltantes?: string; motivo: string },
    @Req() req: any,
  ) {
    return this.mantenimientoService.cerrarPorFaltaDeInsumosDirecto(idSolicitud, body, req?.user);
  }

  @Post(':idSolicitud/iniciar-ejecucion-directa')
  @ApiOperation({
    summary:
      'EFDS-1735 RF-INF-006: Inicio ejecución DIRECTA SIN valoración previa (alcance evidente). Estado ASIGNADA → EN_PROGRESO. Sólo técnico asignado. Multipropósito NO puede usar en CS_002 (403).',
  })
  @ApiResponse({ status: 200, description: 'Solicitud pasa a EN_PROGRESO. Se registra INICIO_EJECUCION_DIRECTA en historial.' })
  @ApiResponse({ status: 403, description: 'Técnico Multipropósito en CS_002 o usuario no asignado.' })
  @ApiResponse({ status: 409, description: 'Solicitud no está en estado ASIGNADA.' })
  iniciarEjecucionDirecta(@Param('idSolicitud') idSolicitud: string, @Req() req: any) {
    return this.mantenimientoService.iniciarEjecucionDirecta(idSolicitud, req?.user);
  }

  @Post(':idSolicitud/iniciar-valoracion')
  @ApiOperation({
    summary:
      'EFDS-1735 RF-INF-006: Iniciar valoración previa (crea borrador SolicitudValoracion, estado solicitud pasa ASIGNADA → EN_CAMPO_VALORACION). Sólo técnico asignado o Encargado. Multipropósito 403 en CS_002.',
  })
  @ApiResponse({ status: 201, description: 'Borrador de valoración creado. Solicitud EN_CAMPO_VALORACION.' })
  @ApiResponse({ status: 403, description: 'Multipropósito sobre CS_002 o usuario no autorizado.' })
  @ApiResponse({ status: 409, description: 'Solicitud no está ASIGNADA o ya tiene valoración abierta.' })
  iniciarValoracion(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: IniciarValoracionDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.iniciarValoracion(idSolicitud, dto, req?.user);
  }

  @Post(':idSolicitud/confirmar-recepcion-insumos')
  @ApiOperation({
    summary:
      'EFDS-1735 RF-INF-006 AC-03: Encargado UMI confirma recepción física de materiales. Estado EN_ESPERA_DE_INSUMOS → EN_PROGRESO. Sólo SUPER_ADMIN o GESTOR_MANTENIMIENTO.',
  })
  @ApiResponse({ status: 200, description: 'Materiales confirmados. Solicitud pasa a EN_PROGRESO.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente (no Encargado/Asignador).' })
  @ApiResponse({ status: 409, description: 'Solicitud no está en EN_ESPERA_DE_INSUMOS.' })
  confirmarRecepcionInsumos(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: ConfirmarRecepcionInsumosDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.confirmarRecepcionInsumos(idSolicitud, dto, req?.user);
  }

  @Post(':idSolicitud/recepcion-insumos-tecnico')
  @ApiOperation({
    summary:
      'Fase 2 / Req #4: Micro-registro del técnico sobre la entrega de insumos (COMPLETA | PARCIAL | OBSERVADA). No bloqueante.',
  })
  @ApiResponse({ status: 200, description: 'Nota de verificación registrada en el histórico de la solicitud.' })
  @ApiResponse({ status: 403, description: 'Usuario no autorizado (no es técnico asignado ni gestor).' })
  registrarRecepcionInsumosTecnico(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: NotaRecepcionInsumosTecnicoDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.registrarRecepcionInsumosTecnico(idSolicitud, dto, req?.user);
  }

  @Get(':idSolicitud/valoraciones')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1735 RF-INF-006: Historial de valoraciones de una solicitud (ordenado fecha DESC, incluye relación insumos). Si estado=EN_CAMPO_VALORACION devuelve la valoración abierta para edición.',
  })
  listarValoraciones(@Param('idSolicitud') idSolicitud: string) {
    return this.mantenimientoService.listarValoraciones(idSolicitud, null, null);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1736 RF-INF-007: Cierre Técnico de Ejecución
  // Declaradas ANTES de wildcard :id para evitar colisiones.
  // ---------------------------------------------------------------------------
  @Get(':idSolicitud/cierre-tecnico')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1736 RF-INF-007: Resumen del cierre técnico de la solicitud (estado COMPLETADA). Si no hay cierre retorna {cerrado:false}. Campos: fecha, técnico, trabajo realizado, costo final, evidencias, seguimiento.',
  })
  obtenerCierreTecnico(@Param('idSolicitud') idSolicitud: string, @Req() req: any) {
    return this.mantenimientoService.obtenerCierreTecnico(idSolicitud, req?.user);
  }

  @Post(':idSolicitud/cerrar-tecnicamente')
  @ApiOperation({
    summary:
      'EFDS-1736 RF-INF-007: Cierre técnico oficial de la ejecución. Estado EN_PROGRESO → COMPLETADA. Requiere mínimo 1 evidencia fotográfica, trabajo realizado min 15 chars. Guardia usuarioPuedeOperarComoTecnicoAsignado (403), Guardia CS_002 no multipropósito en eléctrica (403), Guardia transición sólo EN_PROGRESO (409). SUPER_ADMIN bypass total.',
  })
  @ApiResponse({ status: 200, description: 'Solicitud pasa a COMPLETADA. CIERRE_TECNICO registrado en JSONB asignaciones.' })
  @ApiResponse({ status: 400, description: 'Validación: evidencias < 1, trabajo < 15 chars, costo < 0.' })
  @ApiResponse({ status: 403, description: 'Usuario no técnico asignado o Multipropósito en CS_002.' })
  @ApiResponse({ status: 409, description: 'Solicitud no está EN_PROGRESO.' })
  cerrarTecnicamente(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: CerrarTecnicamenteDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.cerrarTecnicamente(idSolicitud, dto, req?.user);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1737 RF-INF-008: Conformidad del Área Solicitante
  // Declaradas ANTES de wildcard :id para evitar colisiones.
  // ---------------------------------------------------------------------------
  @Post('ejecutar-cierres-sin-respuesta')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1737 / RF-INF-008: Cierre automático batch de todas las COMPLETADAS cuyo plazo de conformidad venció. Resultado: CERRADA_SIN_RESPUESTA. Guardia roles SUPER_ADMIN/GESTOR. Devuelve {actualizadas, ids, consecutivos, configUsada}.',
  })
  @ApiResponse({ status: 200, description: 'Proceso batch ejecutado. Retorna N y lista de IDs y consecutivos afectados.' })
  @ApiResponse({ status: 403, description: 'Rol no permitido.' })
  ejecutarCierresSinRespuesta(@Req() req: any) {
    return this.mantenimientoService.ejecutarCierresSinRespuestaVencidos(req?.user, true);
  }

  @Post(':idSolicitud/conformidad/confirmar')
  @ApiOperation({
    summary:
      'EFDS-1737: Confirmación positiva del área solicitante. COMPLETADA → CERRADA. Guardia usuario ES solicitante o bypass admin. Observaciones opcionales.',
  })
  @ApiResponse({ status: 200, description: 'Solicitud CERRADA CONFIRMADA. Evento CONFORMIDAD_CONFIRMADA en historial.' })
  @ApiResponse({ status: 403, description: 'Usuario NO es solicitante ni administrador.' })
  @ApiResponse({ status: 409, description: 'Estado distinto de COMPLETADA.' })
  confirmarConformidad(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: ConfirmarConformidadDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.confirmarConformidad(idSolicitud, dto, req?.user);
  }

  @Post(':idSolicitud/conformidad/rechazar')
  @ApiOperation({
    summary:
      'EFDS-1737: Devolución por observaciones del área solicitante. COMPLETADA → EN_PROGRESO con SLA NUEVO 24h. Observaciones OBLIGATORIAS min 20 chars. No nulea cierre técnico (preservado para trazabilidad).',
  })
  @ApiResponse({ status: 200, description: 'Reapertura a EN_PROGRESO con SLA nuevo. Evento CONFORMIDAD_RECHAZADA_Y_REABIERTA.' })
  @ApiResponse({ status: 400, description: 'Observaciones < 20 caracteres.' })
  @ApiResponse({ status: 403, description: 'Usuario NO es solicitante ni administrador.' })
  @ApiResponse({ status: 409, description: 'Estado distinto de COMPLETADA.' })
  rechazarConformidad(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: RechazarConformidadDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.rechazarConformidadYReabrir(idSolicitud, dto, req?.user);
  }

  // ---------------------------------------------------------------------------
  // RF-INF-014: Alarmas y Notificaciones Multicanal (70% ANS y Emergencias Críticas)
  // Declaradas ANTES de wildcard :id para evitar colisiones.
  // ---------------------------------------------------------------------------
  @Get('alertas/emergencias-pendientes')
  @Public()
  @ApiOperation({
    summary: 'RF-INF-014: Listar solicitudes con Emergencia Crítica pendientes de confirmación/acuse por Coordinador GIM.',
  })
  @ApiResponse({ status: 200, description: 'Lista de emergencias críticas pendientes.' })
  obtenerEmergenciasPendientes() {
    return this.mantenimientoService.obtenerEmergenciasPendientes();
  }

  @Post('alertas/evaluar-70-ans')
  @Public()
  @ApiOperation({
    summary: 'RF-INF-014: Barrido manual/batch de evaluación preventiva de 70% de SLA consumido.',
  })
  @ApiResponse({ status: 200, description: 'Resultado de la evaluación con total evaluadas y emitidas.' })
  evaluarAlertas70ANS() {
    return this.mantenimientoService.evaluarAlertas70ANS();
  }

  @Post(':idSolicitud/confirmar-emergencia')
  @Public()
  @ApiOperation({
    summary: 'RF-INF-014: Coordinador GIM confirma acuse de recibo de Emergencia Crítica con notas de atención.',
  })
  @ApiResponse({ status: 200, description: 'Emergencia confirmada formalmente.' })
  @ApiResponse({ status: 400, description: 'No es emergencia o ya estaba confirmada.' })
  confirmarEmergenciaCritica(
    @Param('idSolicitud') idSolicitud: string,
    @Body() dto: ConfirmarEmergenciaDto,
    @Req() req: any,
  ) {
    return this.mantenimientoService.confirmarEmergenciaCritica(idSolicitud, dto, req?.user);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1738 RF-INF-009: Consolidados promedio calificación servicio 1-5
  // Declarado ANTES del wildcard @Get(':id') y ANTES del @Post() radicar,
  // para evitar que NestJS interprete "estadisticas" como UUID param / como CREATE.
  // ---------------------------------------------------------------------------
  @Get('estadisticas/calificaciones-consolidadas')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'EFDS-1738 RF-INF-009: Promedio, suma, conteo y distribución buckets 1..5 de la calificación del servicio al confirmar conformidad. Agrupación controlada por ?por=tecnico(default)|categoria|area|global. Permite 5 filtros opcionales: rango fechas calificación, idCategoria, codigoTecnico, idAreaSolicitante. Guardia roles bypass (SUPER_ADMIN/GESTOR_MANTENIMIENTO/ADMIN_FUNCIONAL); técnico USER 403.',
  })
  @ApiQuery({
    name: 'por',
    required: false,
    type: 'string',
    enum: ['tecnico', 'categoria', 'area', 'global'],
    description: 'Eje de agrupación. Default=tecnico. Si valor no coincide con el enum retorna 400.',
  })
  @ApiQuery({ name: 'fechaDesde', required: false, type: 'string', description: 'ISO 8601 inclusivo, solo filtra calificaciones emitidas desde esta fecha.' })
  @ApiQuery({ name: 'fechaHasta', required: false, type: 'string', description: 'ISO 8601 inclusivo, solo filtra calificaciones emitidas hasta esta fecha.' })
  @ApiQuery({ name: 'idCategoria', required: false, type: 'number', description: 'Filtrar a una categoría servicio específica (PK catalogo CATEGORIA_SERVICIO).' })
  @ApiQuery({ name: 'codigoTecnico', required: false, type: 'string', description: 'Filtrar un técnico por código (prefijo antes del " · " en responsableAsignado, p.ej. TEC-CAR-001).' })
  @ApiQuery({ name: 'idAreaSolicitante', required: false, type: 'string', description: 'Filtrar consolidados de un área solicitante.' })
  @ApiResponse({ status: 200, description: 'Array de consolidados con promedio redondeado 2 decimales y distribución 5 buckets.' })
  @ApiResponse({ status: 400, description: 'Valor "por" inválido. Valores permitidos: tecnico, categoria, area, global.' })
  @ApiResponse({ status: 401, description: 'JWT ausente o inválido.' })
  @ApiResponse({ status: 403, description: 'Rol insuficiente. Consolidadas sólo para SUPER_ADMIN, GESTOR_MANTENIMIENTO o ADMINISTRADOR_FUNCIONAL.' })
  getCalificacionesConsolidadas(
    @Query('por') por?: string,
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('idCategoria') idCategoria?: string,
    @Query('codigoTecnico') codigoTecnico?: string,
    @Query('idAreaSolicitante') idAreaSolicitante?: string,
    @Req() req?: any,
  ) {
    const permitidos = ['tecnico', 'categoria', 'area', 'global'] as const;
    const porLimpio = (por || '').trim().toLowerCase();
    if (porLimpio.length > 0 && !permitidos.includes(porLimpio as (typeof permitidos)[number])) {
      throw new BadRequestException(
        'Parámetro "por" inválido. Valores permitidos: tecnico, categoria, area, global.',
      );
    }
    return this.mantenimientoService.calificacionesConsolidadas(
      {
        por: porLimpio.length > 0 ? (porLimpio as any) : 'tecnico',
        fechaDesde,
        fechaHasta,
        idCategoria,
        codigoTecnico,
        idAreaSolicitante,
      },
      req?.user,
    );
  }

  // ---------------------------------------------------------------------------
  // EFDS-1739 RF-INF-010: Reportes e Indicadores de Gestión
  // Declarado ANTES de @Post() radicar y ANTES de wildcard @Get(':id').
  // Endpoint consolidado con 6 métricas. Permiso infraestructura.reportes.gestion.
  // ---------------------------------------------------------------------------
  @Get('estadisticas/reporte-gestion')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'EFDS-1739 RF-INF-010: Reporte consolidado de gestión con 6 bloques (totalCasos, porCategoria, porTecnico, tiemposAtencionVsMeta, percepcionServicio, rollupGeografico). Filtro default últimos 90 días; rango máximo 12 meses (400 si excede). Guardia por permiso granular o bypass SUPER_ADMIN/P5/P7.',
  })
  @ApiQuery({ name: 'fechaDesde', required: false, type: 'string', description: 'ISO 8601 inclusivo. Default = hoy - 90 días.' })
  @ApiQuery({ name: 'fechaHasta', required: false, type: 'string', description: 'ISO 8601 inclusivo. Default = hoy.' })
  @ApiQuery({ name: 'idSede', required: false, type: 'string', description: 'UUID de sede para filtrar el reporte a una sola sede.' })
  @ApiQuery({ name: 'idCategoria', required: false, type: 'number', description: 'Filtrar a una categoría servicio específica (PK catalogo CATEGORIA_SERVICIO: 47..54).' })
  @ApiQuery({ name: 'areaResponsable', required: false, type: 'string', enum: ['UMI', 'TI', 'TODAS'], description: 'Filtrar por área responsable. Default=UMI (excluye TI). Usar TODAS para ver sin discriminación.' })
  @ApiQuery({ name: 'codigoTecnico', required: false, type: 'string', description: 'Código de técnico (p. ej. TEC-CAR-001) para filtrar reporte a un solo técnico.' })
  @ApiQuery({ name: 'estado', required: false, type: 'string', description: 'Filtrar reporte a un estado de solicitud específico.' })
  @ApiResponse({ status: 200, description: 'Reporte consolidado con 6 bloques.' })
  @ApiResponse({ status: 400, description: 'Rango de fechas excede 12 meses o parámetros inválidos.' })
  @ApiResponse({ status: 401, description: 'JWT ausente o inválido.' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente. Requiere infraestructura.reportes.gestion.' })
  getReporteGestion(
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('idSede') idSede?: string,
    @Query('idCategoria') idCategoria?: string,
    @Query('areaResponsable') areaResponsable?: string,
    @Query('codigoTecnico') codigoTecnico?: string,
    @Query('estado') estado?: string,
    @Req() req?: any,
  ) {
    return this.mantenimientoService.obtenerReporteGestion(
      { fechaDesde, fechaHasta, idSede, idCategoria, areaResponsable, codigoTecnico, estado },
      req?.user,
    );
  }

  @Get('estadisticas/reporte-gestion/excel')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'EFDS-1739 ST2: Generar reporte de gestión en Excel (.xlsx) con 6 hojas (Resumen_KPI, Distribucion_Categoria, Rendimiento_Tecnicos, Tiempos_Atencion_SLA, Percepcion_Calificacion, Detalle_Casos_Atendidos con HYPERLINK() a evidencias). Filtros idénticos al endpoint JSON. Requiere permiso reportes.gestion.',
  })
  @ApiResponse({ status: 200, description: 'Archivo .xlsx listo para descarga (attachment).' })
  @ApiResponse({ status: 400, description: 'Rango fechas excede 12 meses.' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente.' })
  async descargarExcelReporteGestion(
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('idSede') idSede?: string,
    @Query('idCategoria') idCategoria?: string,
    @Query('areaResponsable') areaResponsable?: string,
    @Query('codigoTecnico') codigoTecnico?: string,
    @Query('estado') estado?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    const { buffer, filename } = await this.mantenimientoService.generarExcelReporteGestion(
      { fechaDesde, fechaHasta, idSede, idCategoria, areaResponsable, codigoTecnico, estado },
      req?.user,
    );
    const safe = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    res!.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res!.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${safe}`);
    res!.setHeader('Content-Length', String(buffer.length));
    res!.status(HttpStatus.OK).send(buffer);
  }

  @Get('exportar-operacional/excel')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Fase 4 Req. #9: Exportar consolidado operacional detallado de solicitudes de mantenimiento en Excel (.xlsx) con estados, responsables, SLA y traza completa. Exclusivo para roles de reportes.',
  })
  @ApiResponse({ status: 200, description: 'Archivo .xlsx listo para descarga (attachment).' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente (requiere roles de reportes/auditoría).' })
  async exportarOperacionalExcel(
    @Query('estado') estado?: string,
    @Query('prioridad') prioridad?: string,
    @Query('idCategoria') idCategoria?: string,
    @Query('idSede') idSede?: string,
    @Query('areaResponsable') areaResponsable?: string,
    @Query('codigoTecnico') codigoTecnico?: string,
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('ids') ids?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    const idsArray = ids ? ids.split(',').map((x) => x.trim()).filter(Boolean) : undefined;
    const catNum = idCategoria && Number.isInteger(+idCategoria) ? Number(idCategoria) : undefined;
    const { buffer, filename } = await this.mantenimientoService.generarExcelConsolidadoOperacional(
      {
        estado,
        prioridad,
        idCategoria: catNum,
        idSede,
        areaResponsable,
        codigoTecnico,
        fechaDesde,
        fechaHasta,
        ids: idsArray,
      },
      req?.user,
    );
    const safe = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    res!.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res!.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${safe}`);
    res!.setHeader('Content-Length', String(buffer.length));
    res!.status(HttpStatus.OK).send(buffer);
  }

  // ---------------------------------------------------------------------------
  // FASE 4 · REQ. #10: Ingesta y Consulta Histórica (Planner / GLPI)
  // ---------------------------------------------------------------------------

  @Post('historico/importar')
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary:
      'Fase 4 Req. #10: Importar mantenimientos históricos desde archivo Excel (Planner/GLPI). Segregado de la tabla viva de solicitudes.',
  })
  @ApiResponse({ status: 200, description: 'Resumen de filas importadas, omitidas y tiempo de procesamiento.' })
  async importarHistoricoExcel(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Debe adjuntar un archivo Excel válido (.xlsx o .xls).');
    }
    const ext = (file.originalname || '').toLowerCase();
    if (!ext.endsWith('.xlsx') && !ext.endsWith('.xls')) {
      throw new BadRequestException('Formato de archivo no compatible. Solo se admiten archivos .xlsx o .xls');
    }
    return this.mantenimientoService.importarHistoricoExcel(file.buffer, file.originalname, req?.user);
  }

  @Post('historico/cargar-servidor')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Fase 4 Req. #10: Ingesta directa en un clic desde el archivo oficial del servidor Mantenimientos_Infraestructura_2026.xlsx.',
  })
  async cargarHistoricoDesdeServidor(@Req() req: any) {
    return this.mantenimientoService.importarHistoricoDesdeServidor(req?.user);
  }

  @Get('historico')
  @Public()
  @ApiOperation({
    summary:
      'Fase 4 Req. #10: Listar solicitudes históricas migradas de Microsoft Planner / GLPI con paginación y filtros.',
  })
  listarHistorico(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('semana') semana?: string,
    @Query('estado') estado?: string,
    @Query('tecnico') tecnico?: string,
    @Query('solicitante') solicitante?: string,
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('origen') origen?: string,
    @Req() req?: any,
  ) {
    return this.mantenimientoService.listarHistorico(
      {
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 20,
        search,
        semana,
        estado,
        tecnico,
        solicitante,
        fechaDesde,
        fechaHasta,
        origen,
      },
      req?.user,
    );
  }

  @Get('historico/estadisticas')
  @Public()
  @ApiOperation({
    summary:
      'Fase 4 Req. #10: Estadísticas y métricas generales del repositorio histórico migrado de Planner.',
  })
  obtenerEstadisticasHistorico(@Req() req?: any) {
    return this.mantenimientoService.obtenerEstadisticasHistorico(req?.user);
  }

  @Get('historico/exportar-excel')
  @Public()
  @ApiOperation({
    summary:
      'Fase 4 Req. #10: Descargar consolidado del repositorio histórico en formato Excel (.xlsx).',
  })
  async exportarHistoricoExcel(
    @Query() query: any,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.mantenimientoService.exportarHistoricoExcel(query, req?.user);
    const safe = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${safe}`);
    res.setHeader('Content-Length', String(buffer.length));
    res.status(HttpStatus.OK).send(buffer);
  }

  @Delete('historico')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Fase 4 Req. #10: Vaciar todos los registros del repositorio histórico de Planner/GLPI (Exclusivo Administrador/Coordinador GIM).',
  })
  async vaciarHistorico(@Req() req: any) {
    const user = obtenerUsuarioOpcionalDesdeRequest(req);
    return this.mantenimientoService.vaciarHistorico(user);
  }

  @Get('estadisticas/reporte-gestion/pdf')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'EFDS-1739 ST3: Generar reporte de gestión en PDF (carta 5 secciones: Portada, KPIs Cards, Distribución Categoría, Rendimiento Técnicos, Anexos). Footer "Página N / Total". Requiere permiso reportes.gestion.',
  })
  @ApiResponse({ status: 200, description: 'Archivo .pdf listo para descarga (attachment).' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente.' })
  async descargarPdfReporteGestion(
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('idSede') idSede?: string,
    @Query('idCategoria') idCategoria?: string,
    @Query('areaResponsable') areaResponsable?: string,
    @Query('codigoTecnico') codigoTecnico?: string,
    @Query('estado') estado?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    const { buffer, filename } = await this.mantenimientoService.generarPdfReporteGestion(
      { fechaDesde, fechaHasta, idSede, idCategoria, areaResponsable, codigoTecnico, estado },
      req?.user,
    );
    const safe = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    res!.setHeader('Content-Type', 'application/pdf');
    res!.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${safe}`);
    res!.setHeader('Content-Length', String(buffer.length));
    res!.status(HttpStatus.OK).send(buffer);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1739 ST4: Descarga de evidencias (302 redirect individual + ZIP)
  // Declarado ANTES del wildcard @Get(':id') y ANTES de POST radicar.
  // ---------------------------------------------------------------------------
  @Get('evidencias/:id/download')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'EFDS-1739 ST4: Descargar una evidencia individual (HTTP 302 redirect temporal a URL de descarga). UUID inválido retorna 400. Requiere permiso reportes.gestion.',
  })
  @ApiResponse({ status: 302, description: 'Redirige al cliente a la URL de la evidencia para descargar el archivo original.' })
  @ApiResponse({ status: 400, description: 'UUID evidencia inválido.' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente.' })
  @ApiResponse({ status: 404, description: 'Evidencia no existe.' })
  async descargarEvidenciaIndividual(
    @Param('id') idEvidencia: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const info = await this.mantenimientoService.obtenerUrlDescargaEvidencia(idEvidencia, req?.user);
    const safeFname = encodeURIComponent(info.nombreOriginal).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    res.setHeader('Content-Type', info.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${info.nombreOriginal}"; filename*=UTF-8''${safeFname}`);
    res.redirect(HttpStatus.FOUND, info.redirectUrl);
  }

  @Get('publico/calificacion')
  @Public()
  @ApiOperation({
    summary:
      'Consultar resumen público seguro de una solicitud cerrada mediante token firmado de correo para emitir calificación sin login.',
  })
  @ApiQuery({ name: 'token', required: true })
  obtenerResumenCalificacionPublica(@Query('token') token: string) {
    return this.mantenimientoService.obtenerResumenCalificacionPublica(token);
  }

  @Post('publico/calificacion')
  @Public()
  @ApiOperation({
    summary:
      'Registrar calificación del servicio (1 a 5 estrellas) y confirmación de cierre sin inicio de sesión usando token firmado de correo.',
  })
  registrarCalificacionPublica(@Body() dto: CalificarSolicitudPublicaDto, @Req() req: any) {
    const xff = req?.headers?.['x-forwarded-for'];
    const rawIp =
      (Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : undefined) ||
      req?.headers?.['x-real-ip'] ||
      req?.ip ||
      req?.socket?.remoteAddress ||
      '';
    const ipOrigen = String(rawIp || '').trim().slice(0, 45) || undefined;
    return this.mantenimientoService.registrarCalificacionPublica(dto, ipOrigen);
  }

  @Post('publico')
  @Public()
  @ApiOperation({
    summary:
      'Radicación pública de una solicitud de mantenimiento sin inicio de sesión (Portal Institucional ESAP). Exige nombre completo y correo institucional @esap.edu.co.',
  })
  @ApiResponse({ status: 201, description: 'Solicitud radicada públicamente con consecutivo y estado RECIBIDA' })
  @ApiResponse({ status: 400, description: 'Datos inválidos, correo no institucional o sede inactiva' })
  @ApiResponse({ status: 429, description: 'Límite temporal de radicaciones excedido' })
  createPublico(@Body() dto: CreateMantenimientoPublicoDto, @Req() req: any) {
    const xff = req?.headers?.['x-forwarded-for'];
    const rawIp =
      (Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : undefined) ||
      req?.headers?.['x-real-ip'] ||
      req?.ip ||
      req?.socket?.remoteAddress ||
      '';
    const ipOrigen = String(rawIp || '').trim().slice(0, 45) || undefined;
    return this.mantenimientoService.createPublico(dto, ipOrigen);
  }

  @Post()
  @ApiOperation({ summary: 'Radicación oficial de una solicitud de mantenimiento (EFDS-1730)' })
  @ApiResponse({ status: 201, description: 'Solicitud radicada con consecutivo y estado RECIBIDA' })
  @ApiResponse({ status: 400, description: 'Datos invalidos o sede inactiva' })
  @ApiResponse({ status: 403, description: 'Usuario no autenticado' })
  create(@Body() dto: CreateMantenimientoDto, @Req() req: any) {
    const user = req?.user;
    return this.mantenimientoService.create(dto, user);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Obtener detalle de una solicitud de mantenimiento' })
  findById(@Param('id') id: string) {
    return this.mantenimientoService.findById(id);
  }

  @Patch(':id/estado')
  @Public()
  @ApiOperation({ summary: 'Actualizar estado y responsable de una solicitud' })
  updateEstado(@Param('id') id: string, @Body() dto: UpdateMantenimientoEstadoDto) {
    return this.mantenimientoService.updateEstado(id, dto);
  }

  // ---------------------------------------------------------------------------
  // EFDS-1731: Clasificación y remisión a TI
  // ---------------------------------------------------------------------------
  @Post(':id/remitir-a-ti')
  @ApiOperation({
    summary:
      'EFDS-1731: Remitir formalmente una solicitud al área de TI con motivo obligatorio (cuando el usuario clasificó mal como FÍSICA). Inserta nueva remisión en JSONB de trazabilidad y cambia areaResponsableActual=TI + tipoAtencion=TECNOLOGICA.',
  })
  @ApiResponse({ status: 200, description: 'Remisión creada. Solicitud pasa a responsabilidad TI.' })
  @ApiResponse({ status: 400, description: 'Estado distinto a RECIBIDA/EN_ANALISIS o ya está en TI o motivo vacío.' })
  @ApiResponse({ status: 403, description: 'Usuario no autenticado' })
  remitirATI(@Param('id') id: string, @Body() dto: RemitirATIDto, @Req() req: any) {
    return this.mantenimientoService.remitirATI(id, dto, req?.user);
  }

  @Get(':id/remisiones')
  @Public()
  @ApiOperation({
    summary:
      'EFDS-1731 AC-03: Historial / trazabilidad de todas las remisiones de una solicitud (Gestión de Calidad / auditoría). Ordenado fecha DESC.',
  })
  getRemisiones(@Param('id') id: string) {
    return this.mantenimientoService.getRemisionesById(id);
  }

  // ---------------------------------------------------------------------------
  // Evidencias / Upload
  // ---------------------------------------------------------------------------
  @Post('publico/evidencias/upload')
  @Public()
  @ApiOperation({
    summary:
      'Subir evidencia previa a la radicación pública sin inicio de sesión (Portal Institucional ESAP). Nunca adjunta a solicitudes existentes; solo genera evidencias pendientes para POST /mantenimiento/publico.',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async subirEvidenciaPublica(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_SIZE_20MB, message: 'Archivo excede 20MB' }),
        ],
      }),
    )
    file: any,
    @Body() body: any,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException('Archivo no puede estar vacío');
    }
    const mimeType = String(file.mimetype || '');
    const nombreOriginal = String(file.originalname || '');
    if (!MIMES_PERMITIDOS.test(mimeType) && !EXTENSIONES_EVIDENCIA_PERMITIDAS.test(nombreOriginal)) {
      throw new BadRequestException(
        'Tipo de archivo no permitido. Solo imagenes, videos MP4/WEBM/MOV/AVI/MPEG o PDF, hasta 20MB.',
      );
    }
    return this.mantenimientoService.subirEvidencia({
      nombreOriginal,
      buffer: file.buffer,
      mimeType,
      tamanoBytes: file.size,
      user: undefined,
      idSolicitud: undefined,
      orden: body?.orden ? parseInt(body.orden, 10) : undefined,
      notas: body?.notas || 'radicacion_publica',
    });
  }

  @Post('evidencias/upload')
  @ApiOperation({
    summary:
      'Subir un archivo evidencia al storage local (uploads/). Se pueden subir antes de radicar y luego ligar por uploadedEvidenciaIds, o después con idSolicitud opcional.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'Archivo (PNG/JPG/HEIC/WEBP/PDF/MP4/WEBM/MOV, hasta 20MB)' },
        idSolicitud: { type: 'string', format: 'uuid', description: '(Opcional) ligar directamente a una solicitud existente' },
        orden: { type: 'integer', description: '(Opcional) orden visual, default 1' },
        notas: { type: 'string', description: '(Opcional) nota sobre la evidencia' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async subirEvidencia(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_SIZE_20MB, message: 'Archivo excede 20MB' }),
        ],
      }),
    )
    file: any,
    @Req() req: any,
    @Body() body: any,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException('Archivo no puede estar vacío');
    }
    const mimeType = String(file.mimetype || '');
    const nombreOriginal = String(file.originalname || '');
    if (!MIMES_PERMITIDOS.test(mimeType) && !EXTENSIONES_EVIDENCIA_PERMITIDAS.test(nombreOriginal)) {
      throw new BadRequestException(
        'Tipo de archivo no permitido. Solo imagenes, videos MP4/WEBM/MOV/AVI/MPEG o PDF, hasta 20MB.',
      );
    }
    return this.mantenimientoService.subirEvidencia({
      nombreOriginal,
      buffer: file.buffer,
      mimeType,
      tamanoBytes: file.size,
      user: obtenerUsuarioOpcionalDesdeRequest(req),
      idSolicitud: body?.idSolicitud,
      orden: body?.orden ? parseInt(body.orden, 10) : undefined,
      notas: body?.notas,
    });
  }

  @Get(':id/evidencias')
  @Public()
  @ApiOperation({ summary: 'Listar evidencias/adjuntos de una solicitud, regenera URLs firmadas si van a vencer' })
  getEvidencias(@Param('id') idSolicitud: string) {
    return this.mantenimientoService.getEvidenciasBySolicitud(idSolicitud, 48);
  }

  @Get(':id/evidencias/zip')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'EFDS-1739 ST4: Descargar todas las evidencias de una solicitud empaquetadas en un ZIP. Stream directamente al cliente con nombre consecutivo. Si una evidencia no se encuentra en disco, incluye un txt "__FALLO" y continúa (no crashea). Requiere permiso reportes.gestion.',
  })
  @ApiResponse({ status: 200, description: 'Stream ZIP listo para descarga (attachment).' })
  @ApiResponse({ status: 400, description: 'UUID solicitud inválido.' })
  @ApiResponse({ status: 403, description: 'Permiso insuficiente.' })
  @ApiResponse({ status: 404, description: 'Solicitud no existe.' })
  async descargarZipEvidencias(
    @Param('id') idSolicitud: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const { stream, filename, totalBytes } = await this.mantenimientoService.descargarZipEvidenciasSolicitud(
      idSolicitud,
      req?.user,
    );
    const safe = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${safe}`);
    stream.on('error', () => { try { if (!res.headersSent) res.status(500).end(); } catch { /* ignore */ } });
    stream.pipe(res);
  }
}
