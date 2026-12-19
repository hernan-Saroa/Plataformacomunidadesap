import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put, Query, Req, Res, UploadedFile, UseInterceptors, UseGuards, Logger, Optional } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { extname } from 'path';
import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import * as xlsx from 'xlsx';
import { BancoDocentesService } from './banco-docentes.service';
import { DocumentTypeValidatorService } from './document-type-validator.service';
import { sanitizeDeepStrings, sanitizeText } from '../utils/text-sanitizer';
import { decodeRundCsv, normalizeRundUpload, rundContentDisposition } from './rund-text-encoding';
import { esColumnaHorasPta, RUND_COLUMNAS_CARGA } from './rund-carga-original';
import { Public } from '../../auth/public.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { BancoDocentesRolesGuard } from './banco-docentes-roles.guard';
import { RundDocumentosService } from './rund-documentos.service';
import { RundNucleosService } from './rund-nucleos.service';
import { isTechnicalRundSupport } from './rund-expediente';
import { rundDocumentalEnabled } from './rund-documental-feature';
import { evidenceGroup, validateEvidenceType } from './rund-evidence-workflow';
import { RUND_MULTIPART_FILE_SIZE } from './rund-limites';
import { standaloneSupportCategory } from './rund-evidence-data';
import { RundCarpetasConfigService } from './rund-carpetas-config';
import { RequireRundPermissions, RundReadOnlyAccess, RUND_PERMISSIONS } from './rund-permissions';
import { isRundReadOnly, RUND_INCORPORATION_SUPPORTS } from './rund-permission-policy';
import { RundHistoricalImportService } from './rund-historical-import.service';
import { RundHistorialAcademicoService } from './rund-historial-academico.service';
import {
  canViewRundSensitiveData,
  findRundSensitiveFields,
  getRequestRoleCodes,
  protectRundSensitiveData,
  protectRundBulkResponse,
  RUND_SENSITIVE_FIELDS,
} from './banco-docentes-sensitive-data';

const RUND_DOCUMENT_UPLOAD_OPTIONS = {
  storage: memoryStorage(),
  limits: { fileSize: RUND_MULTIPART_FILE_SIZE, files: 1 },
};

const RUND_BULK_UPLOAD_OPTIONS = {
  storage: memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
};

@Controller(['banco-docentes', 'pta/banco-docentes'])
@UseGuards(BancoDocentesRolesGuard)
export class BancoDocentesController {
  private readonly logger = new Logger(BancoDocentesController.name);

  constructor(
    private readonly service: BancoDocentesService,
    private readonly docTypeValidator: DocumentTypeValidatorService,
    @Optional() private readonly documentosService?: RundDocumentosService,
    @Optional() private readonly nucleosService?: RundNucleosService,
    @Optional() private readonly carpetasConfigService?: RundCarpetasConfigService,
    @Optional() private readonly historicalImport?: RundHistoricalImportService,
    @Optional() private readonly historialAcademico?: RundHistorialAcademicoService,
  ) { }

  private get carpetasConfig(): RundCarpetasConfigService {
    if (!this.carpetasConfigService) throw new Error('El servicio de configuración de carpetas RUND no está disponible.');
    return this.carpetasConfigService;
  }

  private get documentos(): RundDocumentosService {
    if (!this.documentosService) throw new Error('El servicio documental RUND no está disponible.');
    return this.documentosService;
  }

  private canPublishHistoricalPhoto(req: any): boolean {
    return getRequestRoleCodes(req?.user).includes('SUPER_ADMIN')
      || ['banco-docentes.rund.photos.manage', 'banco-docentes.rund.photos.validate'].every(permission => req.rundPermissions?.has(permission));
  }

  private isLimitedIncorporator(req: any) {
    const permissions: Set<string> = req?.rundPermissions instanceof Set ? req.rundPermissions : new Set();
    return !getRequestRoleCodes(req?.user).includes('SUPER_ADMIN')
      && permissions.has(RUND_PERMISSIONS.INCORPORADOR)
      && !permissions.has(RUND_PERMISSIONS.DOCUMENTS_MANAGE) && !permissions.has(RUND_PERMISSIONS.MANAGE);
  }

  private assertIncorporationUpload(body: any, req: any) {
    if (this.isLimitedIncorporator(req) && (String(body?.bloque || '').toUpperCase() !== 'VINCULACION'
      || !RUND_INCORPORATION_SUPPORTS.includes(body?.tipoSoporte))) {
      throw new ForbiddenException('El responsable de incorporación solo carga contratos y actos de vinculación.');
    }
  }

  private supportCategory(bloque: string, tipoSoporte: string): string {
    const block = String(bloque || '').toUpperCase();
    const type = String(tipoSoporte || '').toLowerCase();
    const codificada = standaloneSupportCategory(type);
    if (codificada) return codificada;
    if (block === 'IDENTIDAD') return 'IDENTIDAD';
    if (block === 'FORMACION') return 'TITULOS';
    if (type.includes('contrato')) return 'CONTRATOS';
    if (type.includes('certif') || type.includes('evaluacion')) return 'CERTIFICADOS';
    if (type.includes('resolucion') || type.includes('acto_')) return 'RESOLUCIONES';
    if (type.includes('autorizacion') || type.includes('habeas')) return 'AUTORIZACIONES';
    return 'OTROS';
  }

  private requestActor(req: any): { actorId: string; roles: string[]; ip?: string; fullAccess: boolean } {
    const roles = getRequestRoleCodes(req?.user);
    const forwarded = req?.headers?.['x-forwarded-for'];
    const ip = String(Array.isArray(forwarded) ? forwarded[0] : forwarded || req?.ip || req?.socket?.remoteAddress || '')
      .split(',')[0]
      .trim() || undefined;
    return {
      actorId: String(req?.user?.userId || req?.user?.sub || req?.user?.email || req?.user?.username || 'SISTEMA'),
      roles,
      ip,
      // Consultar/administrar RUND no autoriza a revelar datos sensibles.
      fullAccess: canViewRundSensitiveData(req?.user, req?.rundPermissions),
    };
  }

  private isReadOnlyRequest(req: any): boolean {
    return !getRequestRoleCodes(req?.user).includes('SUPER_ADMIN') && isRundReadOnly(req?.rundPermissions);
  }

  /** CA-07: rechaza y deja constancia cuando el perfil de solo lectura intenta una acción no permitida. */
  private async rejectReadOnly(req: any, accion: string, docenteId: string, message: string): Promise<never> {
    const actor = this.requestActor(req);
    try {
      await this.service.logSensitiveResourceAccess({ ...actor, endpoint: `INTENTO_NO_PERMITIDO_SOLO_LECTURA ${accion}`,
        resourceId: docenteId, docenteIds: [docenteId], fields: ['OPERACION_NO_PERMITIDA'], result: 'DENEGADO' });
    } catch (error) {
      this.logger.warn(`No se pudo registrar el intento no permitido de solo lectura: ${(error as Error).message}`);
    }
    throw new ForbiddenException(message);
  }

  private async protectSensitiveResponse<T>(payload: T, req: any, endpoint: string): Promise<T> {
    const context = this.requestActor(req);
    const records = Array.isArray(payload) ? payload : [payload];
    await this.service.logSensitiveDataAccess(records
      .filter(Boolean)
      .map((record: any) => ({
        docenteId: String(record?.docente_id || record?.docenteId || record?.id || ''),
        actorId: context.actorId,
        roles: context.roles,
        fields: record?.soporteId || record?.soporte_id ? [...RUND_SENSITIVE_FIELDS] : findRundSensitiveFields(record),
        endpoint,
        fullAccess: context.fullAccess,
        ip: context.ip,
      })));

    if (Array.isArray(payload)) {
      return payload.map((record: any) => protectRundSensitiveData(record, context.fullAccess)) as T;
    }
    return protectRundSensitiveData(payload, context.fullAccess);
  }

  private async assertOwnProfileForDocente(docenteId: string, periodoCarga: string | undefined, req: any): Promise<void> {
    const roles = getRequestRoleCodes(req?.user);
    const permissions: Set<string> = req?.rundPermissions instanceof Set
      ? req.rundPermissions
      : new Set<string>();
    const isDocente = roles.includes('DOCENTE');
    const canReadOtherProfiles = req?.rundAuthorizedByPermission === true || roles.includes('SUPER_ADMIN')
      || permissions.has(RUND_PERMISSIONS.VIEW)
      || permissions.has(RUND_PERMISSIONS.MANAGE);
    if (!isDocente || canReadOtherProfiles) return;

    const authenticatedProfile = await this.service.getById(String(req?.user?.userId || ''), periodoCarga);
    if (!authenticatedProfile?.docente_id || authenticatedProfile.docente_id !== docenteId) {
      throw new ForbiddenException('El docente solo puede consultar su propio perfil RUND.');
    }
  }

  /**
   * Misma regla de propiedad, pero comparando la persona del perfil. La usan
   * las vistas consolidadas (perfil por cédula y cabezote) porque un registro
   * histórico puede no tener aún fila en `Docente`.
   */
  private async assertOwnProfileByPersona(personaId: string | null | undefined, periodoCarga: string | undefined, req: any): Promise<void> {
    const roles = getRequestRoleCodes(req?.user);
    const permissions: Set<string> = req?.rundPermissions instanceof Set
      ? req.rundPermissions
      : new Set<string>();
    const canReadOtherProfiles = req?.rundAuthorizedByPermission === true || roles.includes('SUPER_ADMIN')
      || permissions.has(RUND_PERMISSIONS.VIEW)
      || permissions.has(RUND_PERMISSIONS.MANAGE);
    if (canReadOtherProfiles || !roles.includes('DOCENTE')) return;

    const authenticatedProfile = await this.service.getById(String(req?.user?.userId || ''), periodoCarga);
    const propia = authenticatedProfile?.persona_id ? String(authenticatedProfile.persona_id) : '';
    if (!personaId || !propia || String(personaId) !== propia) {
      throw new ForbiddenException('El docente solo puede consultar su propio perfil RUND.');
    }
  }

  @Get()
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async list(
    @Query('territorial') territorial?: string,
    @Query('dedicacion') dedicacion?: string,
    @Query('vinculacion') vinculacion?: string,
    @Query('estado') estado?: string,
    @Query('search') search?: string,
    @Query('periodoCarga') periodoCarga?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req?: any,
    @Query('categoria') categoria?: string,
    @Query('genero') genero?: string,
    @Query('nivelFormacion') nivelFormacion?: string,
    @Query('nucleoTematico') nucleoTematico?: string,
    @Query('convocatoria') convocatoria?: string,
    @Query('clase') clase?: string,
    @Query('periodoPrueba') periodoPrueba?: string,
  ) {
    const result = await this.service.list({
      territorial,
      dedicacion,
      vinculacion,
      estado,
      search,
      periodoCarga,
      categoria,
      genero,
      nivelFormacion,
      nucleoTematico,
      convocatoria,
      clase,
      periodoPrueba,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
    });
    // Devolvemos items + paginación en el nivel raíz (sin wrapper "data")
    // para que el apiClient del shell no desenvuelva y descarte total/pages.
    const items = await this.protectSensitiveResponse(result.data, req, 'BANCO_DOCENTES_LISTADO');
    return { success: true, items, total: result.total, page: result.page, pages: result.pages, limit: result.limit };
  }

  // ═══════════════════════════════════════════════════════════════════
  // RUTAS ESTÁTICAS — DEBEN ir ANTES de @Get(':id') para evitar
  // que NestJS capture "invitaciones", "stats", etc. como :id
  // ═══════════════════════════════════════════════════════════════════

  @Get('stats')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async stats(
    @Query('territorial') territorial?: string,
    @Query('dedicacion') dedicacion?: string,
    @Query('vinculacion') vinculacion?: string,
    @Query('estado') estado?: string,
    @Query('periodoCarga') periodoCarga?: string,
    @Query('categoria') categoria?: string,
    @Query('genero') genero?: string,
    @Query('nivelFormacion') nivelFormacion?: string,
    @Query('nucleoTematico') nucleoTematico?: string,
    @Query('convocatoria') convocatoria?: string,
    @Query('clase') clase?: string,
    @Query('periodoPrueba') periodoPrueba?: string,
  ) {
    return {
      success: true,
      data: await this.service.getStats({
        territorial,
        dedicacion,
        vinculacion,
        estado,
        periodoCarga,
        categoria,
        genero,
        nivelFormacion,
        nucleoTematico,
        convocatoria,
        clase,
        periodoPrueba,
      }),
    };
  }

  /** HU 2424 — Alerta: docentes con el año de prueba cumplido y sin decisión del Comité Docente. */
  @Get('periodo-prueba/alertas')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async alertasPeriodoPrueba(@Query('periodoCarga') periodoCarga?: string) {
    return { success: true, data: await this.service.getAlertasPeriodoPrueba(periodoCarga) };
  }

  /** Carpetas del expediente que aplican a cada tipo de vinculación. Solo con el permiso de configuración. */
  @Get('carpetas/configuracion')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.CONFIGURE)
  async carpetasConfiguracion() {
    return { success: true, data: await this.carpetasConfig.matriz() };
  }

  @Put('carpetas/configuracion')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.CONFIGURE)
  async definirCarpetaConfiguracion(@Body() body: { tipoVinculacion: string; bloque: string; activo: boolean }, @Req() req: any) {
    const data = await this.carpetasConfig.definir(body?.tipoVinculacion, body?.bloque, body?.activo, this.requestActor(req).actorId);
    return { success: true, data };
  }

  @Get('invitaciones')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.INVITE, RUND_PERMISSIONS.MANAGE)
  async getInvitaciones() {
    const result = await this.service.getInvitaciones();
    return { success: true, data: result };
  }

  /** BR-055 — Soportes próximos a vencer */
  @Get('soportes/proximos-vencer')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async soportesProximosVencer(@Query('dias') dias?: string, @Req() req?: any) {
    const result = await this.service.getSoportesProximosVencer(dias ? parseInt(dias, 10) : 30);
    return { success: true, data: await this.protectSensitiveResponse(result, req, 'SOPORTES_RUND_POR_VENCER') };
  }

  /** BR-052 — Validar unicidad de documento y correo */
  @Post('validar-unicidad')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.EDIT, RUND_PERMISSIONS.MANAGE)
  async validarUnicidad(
    @Body() body: { documentNumber: string; correoInstitucional: string; excludeDocenteId?: string },
    @Req() req: any,
  ) {
    const result = await this.service.validarUnicidad(body.documentNumber, body.correoInstitucional, body.excludeDocenteId);
    const duplicados = await this.protectSensitiveResponse(result.duplicados, req, 'VALIDAR_UNICIDAD_RUND');
    return { success: true, data: { ...result, duplicados } };
  }

  /**
   * ADMIN — Reparación masiva de soportes RUND → Carpeta Digital.
   * Recorre todos los docentes y sincroniza los archivos en disco con la DB (RundSoporteCampo).
   * Ejecutar UNA SOLA VEZ para corregir registros históricos sin id_documento_carpeta.
   * Solo accesible por SUPER_ADMIN.
   */
  @Post('admin/sync-all-soportes')
  @Roles('SUPER_ADMIN', 'super_admin')
  async syncAllSoportes() {
    const result = await this.service.repararSoportesMasivo();
    return { success: true, data: result };
  }

  /** Reparación administrativa de soportes históricos. Debe preceder a @Get(':id'). */
  @Get('reparar-soportes-db')
  @Roles('SUPER_ADMIN', 'super_admin')
  async repararSoportes() {
    const result = await this.service.repararSoportesMasivo();
    return { success: true, data: result };
  }

  /**
   * ADMIN — Diagnóstico de sincronización para un docente específico.
   * Devuelve cuántos soportes tiene en DB vs. cuántos archivos existen en disco.
   */
  @Get('admin/sync-check/:docenteId')
  @Roles('SUPER_ADMIN', 'super_admin', 'GESTION_PROFESORAL')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async syncCheck(@Param('docenteId') docenteId: string, @Req() req?: any) {
    const result = await this.service.syncCheckDocente(docenteId);
    return { success: true, data: await this.protectSensitiveResponse(result, req, 'DIAGNOSTICO_SOPORTES_RUND') };
  }



  /** §6.3 / BR-059 — Tarjeta RUND por persona (para Carpeta Digital).
   *  Requiere autenticación y limita al docente a consultar su propio perfil. */
  @Get('by-persona/:personaId/tarjeta-rund')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getTarjetaRUNDByPersona(
    @Param('personaId') personaId: string,
    @Query('periodoCarga') periodoCarga?: string,
    @Req() req?: any,
  ) {
    const result = await this.service.getTarjetaRUNDByPersona(personaId, periodoCarga);
    if (!result) return { success: false, data: null, message: 'No es docente RUND' };
    await this.assertOwnProfileForDocente(String(result.docenteId || ''), periodoCarga, req);
    return { success: true, data: await this.protectSensitiveResponse(result, req, 'TARJETA_RUND_POR_PERSONA') };
  }

  /** BR-053 — Detectar posible duplicado por nombre + fecha nacimiento */
  @Post('detectar-duplicado')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.EDIT, RUND_PERMISSIONS.MANAGE)
  async detectarDuplicado(
    @Body() body: { nombreCompleto: string; fechaNacimiento: string },
    @Req() req: any,
  ) {
    const fecha = body.fechaNacimiento ? new Date(body.fechaNacimiento) : null;
    const result = await this.service.detectarPosibleDuplicado(body.nombreCompleto, fecha);
    const posiblesDuplicados = await this.protectSensitiveResponse(
      result.posiblesDuplicados,
      req,
      'DETECTAR_DUPLICADO_RUND',
    );
    return { success: true, data: { ...result, posiblesDuplicados } };
  }

  @Post('invitaciones')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.INVITE, RUND_PERMISSIONS.MANAGE)
  async createInvitacion(@Body('correoInstitucional') correoInstitucional: string) {
    if (!correoInstitucional) return { success: false, message: 'correoInstitucional is required' };
    const result = await this.service.createInvitacion(correoInstitucional);
    return { success: true, data: result };
  }

  @Post('bulk')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.IMPORT, RUND_PERMISSIONS.MANAGE)
  @UseInterceptors(FileInterceptor('file', RUND_BULK_UPLOAD_OPTIONS))
  async bulkUpload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: any,
    @Req() req: any,
    @Query('dry_run') dryRunQuery?: string,
    @Query('omit_errors') omitErrorsQuery?: string,
    @Query('periodo_carga') periodoCargaQuery?: string,
  ) {
    let rows: any[] = [];
    const dryRun = dryRunQuery === 'true';
    const omitErrors = omitErrorsQuery === 'true';
    let periodoCargaFromFile: string | null = null;

    if (file) {
      normalizeRundUpload(file);
      const extension = extname(file.originalname || '').toLowerCase();
      if (!['.xlsx', '.xls', '.csv'].includes(extension)) {
        throw new BadRequestException('El soporte de carga masiva debe ser un archivo XLSX, XLS o CSV.');
      }
      let workbook: xlsx.WorkBook;
      try {
        workbook = extension === '.csv'
          ? xlsx.read(decodeRundCsv(file.buffer), { type: 'string', raw: true })
          : xlsx.read(file.buffer, { type: 'buffer', cellDates: true });
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        throw new BadRequestException('El archivo de carga masiva está corrupto o no tiene un formato Excel/CSV válido.');
      }

      if (workbook.SheetNames.length === 0) {
        throw new BadRequestException('El archivo de carga masiva no contiene hojas de datos.');
      }
      
      // Find the correct sheet containing the data (ignoring README, DICCIONARIO, etc.)
      const sheetName = workbook.SheetNames.find(name => name.toUpperCase() === 'CARGA_DOCENTES') || workbook.SheetNames.find(name =>
        name.toUpperCase().includes('CARGA') || 
        name.toUpperCase().includes('DOCENTES') || 
        name.toUpperCase().includes('DATOS')
      ) || workbook.SheetNames[0];
      
      const sheet = workbook.Sheets[sheetName];
      const firstCell = sheet['!ref'] ? xlsx.utils.decode_range(sheet['!ref']).s : { r: 0, c: 0 };
      const matrix = xlsx.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null, raw: false });
      const titleText = matrix.slice(0, 2).flat().filter(Boolean).join(' ');
      const templatePeriod = workbook.Props?.Subject?.match(/^RUND - Período (20\d{2}-[12])$/)?.[1];
      const titlePeriod = titleText.match(/\b20\d{2}\s*[-_]\s*[12]\b/)?.[0];
      periodoCargaFromFile = templatePeriod ?? titlePeriod?.replace(/\s+/g, '') ?? null;

      const normalizeHeader = (value: unknown) => sanitizeText(String(value || ''))
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();
      const canonicalHeaders = new Map(RUND_COLUMNAS_CARGA.map(header => [normalizeHeader(header), header]));
      canonicalHeaders.set('DOCUMENTO', 'DOCUMENTO_IDENTIDAD');
      canonicalHeaders.set('DOCUMENTODEIDENTIDAD', 'DOCUMENTO_IDENTIDAD');
      canonicalHeaders.set('NOMBRE', 'NOMBRE_COMPLETO');
      canonicalHeaders.set('TIPOVINCULACION', 'VINCULACION');
      const headerRowIndex = matrix.findIndex((row) => {
        const keys = new Set((row || []).map(header => canonicalHeaders.get(normalizeHeader(header))));
        return keys.has('DOCUMENTO_IDENTIDAD') && keys.has('NOMBRE_COMPLETO') && keys.has('VINCULACION');
      });

      if (headerRowIndex >= 0) {
        const headers = (matrix[headerRowIndex] || []).map((value) => {
          const name = String(value || '').trim();
          const normalized = normalizeHeader(name);
          return { name, canonical: canonicalHeaders.get(normalized), horasPta: esColumnaHorasPta(normalized) };
        });
        rows = matrix.slice(headerRowIndex + 1)
          .flatMap((row, idx) => {
            if (!row?.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')) return [];
            const worksheetRow = firstCell.r + headerRowIndex + idx + 1;
            const record: Record<string, any> = {
              __sourceRowNumber: worksheetRow + 1,
              __sourceSheet: sheetName,
            };
            headers.forEach(({ name, canonical, horasPta }, colIdx) => {
              if (!name) return;
              let value = row[colIdx] ?? null;
              if (horasPta) {
                // El formato de Excel puede redondear decimales o insertar separadores de miles.
                const cell = sheet[xlsx.utils.encode_cell({ r: worksheetRow, c: firstCell.c + colIdx })];
                if (cell?.t === 'n') value = String(cell.v);
                if (cell?.t === 'e') value = cell.w || 'Error de Excel';
              }
              record[name] = value;
              if (canonical && !(canonical in record)) record[canonical] = value;
            });
            return [record];
          });
      } else {
        rows = xlsx.utils.sheet_to_json<Record<string, any>>(sheet, { defval: null }).map((row) => ({
          ...row, __sourceRowNumber: Number(row.__rowNum__) + 1, __sourceSheet: sheetName,
        }));
      }
      
      rows = sanitizeDeepStrings(rows) as any[];
    } else if (body?.rows) {
      rows = Array.isArray(body.rows) ? body.rows : [];
    } else {
      return { success: false, message: 'Se requiere un archivo Excel o un array de rows en el body.' };
    }

    // Identificadores reservados de los ejemplos de la plantilla descargable.
    const correosEjemplo = [
      'rund.plantilla.ejemplo.1@esap.edu.co', 'rund.plantilla.ejemplo.2@esap.edu.co',
      'docente.ejemplo@example.invalid', 'docente.ejemplo.2@example.invalid',
    ];
    const documentosEjemplo = ['990000001', '990000002', '0000000000 (ejemplo)', '0000000001 (ejemplo)'];
    rows = rows.filter((row) => {
      const email = String(row?.CORREO_INSTITUCIONAL ?? row?.correoInstitucional ?? '').trim().toLowerCase();
      const documento = String(row?.DOCUMENTO_IDENTIDAD ?? row?.documentNumber ?? '').trim();
      const observaciones = String(row?.OBSERVACIONES ?? row?.observaciones ?? '').trim();
      return !correosEjemplo.includes(email)
        && !(documentosEjemplo.includes(documento) && observaciones === 'Ejemplo de plantilla RUND');
    });

    if (rows.length === 0) {
      return { success: false, message: 'El archivo no contiene filas de datos.' };
    }

    // Validación estructural: verificar que sea un archivo de docentes
    const sampleKeys = Object.keys(rows[0]).join(' ').toUpperCase();
    const isDocentesFile = (sampleKeys.includes('DOCUMENT') || sampleKeys.includes('IDENTIFICACI')) 
      && sampleKeys.includes('NOMBRE') 
      && sampleKeys.includes('VINCULACI');

    if (!isDocentesFile) {
      return { 
        success: false, 
        message: 'Archivo equivocado o estructura inválida. No se detectaron las columnas mínimas obligatorias (Documento, Nombre, Vinculación). Asegúrese de utilizar la plantilla del Banco de Docentes.' 
      };
    }

    // Los duplicados se manejarán dentro del servicio bulkUpsert para no bloquear el archivo completo.

    // rejectExisting: false — El Excel del RUND es la fuente de verdad: re-subirlo debe
    // ACTUALIZAR los docentes ya existentes (p.ej. corregir sus horas), no rechazarlos.
    // Antes iba en true, por lo que un docente ya cargado se rechazaba y su bolsa de horas
    // (HORAS_PTA) nunca se actualizaba, quedando el PTA con el valor viejo (800 en vez de
    // 720). Los duplicados DENTRO del mismo archivo sí se siguen bloqueando en bulkUpsert.
    const actor = this.requestActor(req);
    const supportContent = file?.buffer || Buffer.from(JSON.stringify(rows), 'utf8');
    const result = await this.service.bulkUpsert(rows, {
      rejectExisting: false,
      convocatoria: body?.convocatoria,
      dryRun,
      omitErrors,
      periodoCarga: periodoCargaQuery || periodoCargaFromFile || undefined,
      actorId: actor.actorId,
      ip: actor.ip,
      support: {
        fileName: file?.originalname || 'carga-masiva-api.json',
        mimeType: file?.mimetype || 'application/json',
        content: supportContent,
        justificacion: String(body?.justificacion || 'Carga masiva de perfiles docentes RUND').trim(),
      },
    });
    // EFDS-2375: tras la carga definitiva se reinterpreta el núcleo (origen rund). Si falla,
    // la carga del RUND ya quedó confirmada y no se toca: se registra y se repite con
    // POST nucleos/reinterpretar.
    if (!dryRun && !result.importacionBloqueada && this.nucleosService) {
      try {
        const { docentes, conArea, genericos, sinArea, sinResolver } = await this.nucleosService.reinterpretarRund(actor.actorId);
        (result as any).nucleos = { docentes, conArea, genericos, sinArea, sinResolver };
      } catch (error) {
        this.logger.error(`No se pudo reinterpretar el núcleo tras la carga del RUND: ${(error as Error).message}`);
      }
    }
    try {
      await this.service.logSensitiveResourceAccess({ ...actor, endpoint: dryRun ? 'PREVISUALIZAR_CARGA_RUND' : 'RESULTADO_CARGA_RUND',
        resourceId: result.soporteCargaMasivaId || undefined, fields: findRundSensitiveFields(result),
        docenteIds: (result.results || []).map((item: any) => item.docenteId).filter(Boolean),
      });
      return { success: true, data: protectRundBulkResponse(result, actor.fullAccess) };
    } catch (error) {
      if (dryRun) throw error;
      // La importación ya confirmó su transacción: devolver un recibo sin datos sensibles evita repetirla.
      const { total, created, updated, unchanged, errors, importacionBloqueada, soporteCargaMasivaId } = result;
      return { success: true, data: { total, created, updated, unchanged, errors, importacionBloqueada, soporteCargaMasivaId,
        results: [], errorDetails: [], detalleNoDisponible: true,
        message: 'La carga finalizó. El detalle no está disponible temporalmente; consulte el listado antes de volver a importar.',
      } };
    }
  }

  @Get('convocatorias')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.IMPORT, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async convocatorias(@Query('periodoCarga') periodoCarga: string) {
    return { success: true, data: await this.service.getConvocatorias(periodoCarga) };
  }

  @Get('bulk/historial')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.IMPORT, RUND_PERMISSIONS.MANAGE)
  async bulkHistory(@Query('limit') limit?: string, @Req() req?: any) {
    const data = await this.service.getBulkHistory(limit ? parseInt(limit, 10) : 50);
    const actor = this.requestActor(req);
    if (data.length) await this.service.logSensitiveResourceAccess({ ...actor,
      endpoint: 'HISTORIAL_CARGA_RUND', fields: ['DOCUMENTO_IDENTIDAD', 'PUNTAJE_SALARIAL'],
    });
    return { success: true, data: data.map((item) => ({
      ...item,
      ...(actor.fullAccess ? {} : { nombre_archivo: 'Archivo de carga RUND', justificacion: null }),
      resumen: protectRundBulkResponse(item.resumen, actor.fullAccess),
    })) };
  }

  @Get('trazabilidad')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  async registrationHistory(@Query() query: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const result = await this.service.getRegistrationHistory(query);
    await this.service.logSensitiveResourceAccess({ ...actor, endpoint: 'TRAZABILIDAD_REGISTROS_RUND',
      fields: result.data.length ? RUND_SENSITIVE_FIELDS : [],
    });
    return { success: true, data: { ...result, accesoCompleto: actor.fullAccess, data: result.data.map(event => ({
      ...event, titulo: !actor.fullAccess && event.tipo === 'MASIVO' ? 'Archivo de carga RUND' : event.titulo,
    })) } };
  }

  @Get('trazabilidad/:tipo/:operationId')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  async registrationHistoryDetail(@Param('tipo') tipo: string, @Param('operationId') id: string, @Query() query: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const result = await this.service.getRegistrationHistoryDetail(tipo, id, query);
    await this.service.logSensitiveResourceAccess({ ...actor, endpoint: 'DETALLE_TRAZABILIDAD_REGISTROS_RUND',
      resourceId: id, fields: result.registros.length ? RUND_SENSITIVE_FIELDS : [],
    });
    return { success: true, data: { ...protectRundSensitiveData(result, actor.fullAccess), accesoCompleto: actor.fullAccess,
      event: { ...result.event, titulo: !actor.fullAccess && result.event.tipo === 'MASIVO' ? 'Archivo de carga RUND' : result.event.titulo },
    } };
  }

  /** HU 1355 — filas rechazadas de una carga, para el reporte de errores descargable desde el historial. */
  @Get('bulk/:cargaId/errores')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.IMPORT, RUND_PERMISSIONS.MANAGE)
  async bulkErrors(@Param('cargaId') cargaId: string, @Req() req?: any) {
    const errores = await this.service.getBulkErrors(cargaId);
    const actor = this.requestActor(req);
    if (errores?.length) await this.service.logSensitiveResourceAccess({ ...actor,
      endpoint: 'REPORTE_ERRORES_CARGA_RUND', resourceId: cargaId, fields: ['DOCUMENTO_IDENTIDAD'],
    });
    const protectedData = protectRundBulkResponse({ errorDetails: errores || [] }, actor.fullAccess);
    return { success: true, data: { ...protectedData, disponible: errores !== null } };
  }

  @Get('bulk/:cargaId/soporte')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.IMPORT, RUND_PERMISSIONS.MANAGE)
  async bulkSupport(@Param('cargaId') cargaId: string, @Res() res: Response, @Req() req?: any) {
    const actor = this.requestActor(req);
    await this.service.logSensitiveResourceAccess({ ...actor, endpoint: 'DESCARGAR_ORIGINAL_CARGA_RUND',
      resourceId: cargaId, fields: RUND_SENSITIVE_FIELDS, result: actor.fullAccess ? 'COMPLETO' : 'DENEGADO',
    });
    if (!actor.fullAccess) throw new ForbiddenException('El archivo original contiene datos sensibles. Su rol puede consultar el listado protegido.');
    const support = await this.service.getBulkSupport(cargaId);
    const safeName = String(support.fileName || 'carga-rund.xlsx').replace(/[\r\n"\\/:*?<>|]/g, '_');
    res.setHeader('Content-Type', support.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(support.content);
  }

  @Post('sync-auth')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async syncAuth() {
    const authUrl = process.env.AUTH_SERVICE_URL || 'http://localhost:3001';
    const result = await this.service.syncToAuthService(authUrl);
    return { success: true, data: result };
  }

  @Post('sync-from-auth')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async syncFromAuth() {
    const authUrl = process.env.AUTH_SERVICE_URL || 'http://localhost:3001';
    const result = await this.service.syncFromAuthService(authUrl);
    return { success: true, data: result };
  }

  // ═══════════════════════════════════════════════════════════════════
  // Autogestión (Canal 3) — Endpoints públicos
  // ═══════════════════════════════════════════════════════════════════

  @Public()
  @Post('otp/request')
  async requestOtp(@Body('email') email: string) {
    if (!email) return { success: false, message: 'email is required' };
    try {
      const result = await this.service.requestOtpByEmail(email);
      return result;
    } catch (e: any) {
      return { success: false, message: e.message || 'Error al procesar la solicitud' };
    }
  }

  @Public()
  @Post('otp/validate')
  async validateOtp(@Body('email') email: string, @Body('otp') otp: string) {
    if (!email || !otp) return { success: false, message: 'email and otp are required' };
    try {
      const result = await this.service.verifyOtpForEmail(email, otp);
      return result;
    } catch (e: any) {
      return { success: false, message: e.message || 'Código inválido o expirado' };
    }
  }

  @Public()
  @Get('drafts/:token')
  async getDraft(@Param('token') token: string) {
    const result = await this.service.getDraft(token);
    return { success: true, data: result };
  }

  @Public()
  @Get('autogestion/me/:token')
  async getMyInfo(@Param('token') token: string) {
    const result = await this.service.getAutogestionInfo(token);
    return { success: true, data: result };
  }

  @Public()
  @Put('drafts/:token')
  async saveDraft(@Param('token') token: string, @Body() body: any) {
    const result = await this.service.saveDraft(token, body);
    return { success: true, data: result };
  }

  @Public()
  @Post('submit/:token')
  async submitFromToken(@Param('token') token: string, @Body() body: any, @Req() req?: any) {
    const result = await this.service.submitFromToken(token, body, req?.ip);
    return { success: true, data: result };
  }

  // ═══════════════════════════════════════════════════════════════════
  // RUTAS DINÁMICAS (:id) — DEBEN ir AL FINAL para no capturar
  // rutas estáticas como "invitaciones", "stats", "soportes", etc.
  // ═══════════════════════════════════════════════════════════════════

  /** REQ-RUND-F010 — Catálogo extensible de categorías documentales. */
  @Get('documentos/categorias')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getDocumentCategories() {
    return { success: true, data: await this.documentos.listCategories() };
  }

  @Get('documentos/configuracion')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  getDocumentConfiguration() {
    return { success: true, data: this.documentos.configurationStatus() };
  }

  @Get(':id/documentos/:documentId/retencion')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  async getDocumentRetention(@Param('id') id: string, @Param('documentId') documentId: string) {
    return { success: true, data: await this.documentos.getRetention(id, documentId) };
  }

  @Post(':id/documentos/:documentId/retencion')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  async manageDocumentRetention(@Param('id') id: string, @Param('documentId') documentId: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.documentos.manageRetention(id, documentId, body, actor.actorId, actor.ip) };
  }

  /** REQ-RUND-F012 — Preparar o completar la estructura del expediente vacío. */
  @Post(':id/expediente')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  async prepareExpediente(@Param('id') id: string, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.documentos.ensureExpediente(id, actor.actorId, actor.ip) };
  }

  /** REQ-RUND-F010 — Listar documentos vigentes (o su historial) del perfil. */
  @Get(':id/documentos')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getProfileDocuments(
    @Param('id') id: string,
    @Query('categoria') categoria?: string,
    @Query('historial') historial?: string,
    @Req() req?: any,
  ) {
    await this.assertOwnProfileForDocente(id, undefined, req);
    if (historial === 'true' && this.isReadOnlyRequest(req)) {
      await this.rejectReadOnly(req, 'GET documentos?historial=true', id, 'El perfil Consulta RUND no puede ver el historial de documentos.');
    }
    const data = await this.documentos.list(id, categoria, historial === 'true');
    const actor = this.requestActor(req);
    await this.service.logSensitiveResourceAccess({ ...actor, endpoint: 'LISTAR_ARCHIVOS_PERFIL',
      fields: data.length ? RUND_SENSITIVE_FIELDS : [], docenteIds: data.map((document) => document.docenteId),
    });
    return { success: true, data: data.map((document) => this.documentos.protectMetadata(document, actor.fullAccess)) };
  }

  /** REQ-RUND-F010 — Cargar PDF y vincularlo al perfil/categoría. */
  @Post(':id/documentos')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  @UseInterceptors(FileInterceptor('file', RUND_DOCUMENT_UPLOAD_OPTIONS))
  async uploadProfileDocument(
    @Param('id') id: string,
    @Body() body: any,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: any,
  ) {
    this.assertIncorporationUpload(body, req);
    normalizeRundUpload(file);
    const actor = this.requestActor(req);
    // modo=agregar: the document library adds another evidence (it never overwrites a legacy one).
    const data = await this.documentos.create(id, { ...body, nuevaEvidencia: body?.modo === 'agregar', soporteHistoricoId: undefined },
      file, actor.actorId, actor.ip);
    return { success: true, data: this.documentos.protectMetadata(data, actor.fullAccess) };
  }

  /** REQ-RUND-F010 — Reemplazar crea una nueva versión inmutable. */
  @Post(':id/documentos/:documentId/reemplazo')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  @UseInterceptors(FileInterceptor('file', RUND_DOCUMENT_UPLOAD_OPTIONS))
  async replaceProfileDocument(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Body() body: any,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: any,
  ) {
    if (this.isLimitedIncorporator(req)) await this.documentos.assertIncorporationDocument(id, documentId);
    normalizeRundUpload(file);
    const actor = this.requestActor(req);
    const data = await this.documentos.replace(id, documentId, file, actor.actorId, body?.descripcion, actor.ip, body?.campo);
    return { success: true, data: this.documentos.protectMetadata(data, actor.fullAccess) };
  }

  /** REQ-RUND-F010 — Visualizar o descargar el contenido desde el repositorio. */
  @Get(':id/documentos/:documentId/contenido')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getProfileDocumentContent(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Query('download') download: string | undefined,
    @Res() response: Response,
    @Req() req?: any,
  ) {
    await this.assertOwnProfileForDocente(id, undefined, req);
    if (download === 'true' && this.isReadOnlyRequest(req)) {
      await this.rejectReadOnly(req, 'GET documentos/contenido?download=true', id, 'El perfil Consulta RUND puede visualizar los soportes, pero no descargarlos.');
    }
    const content = await this.documentos.content(id, documentId, this.requestActor(req));
    response.setHeader('Content-Type', content.mimeType);
    response.setHeader('Content-Length', content.buffer.length);
    response.setHeader('Content-Disposition', rundContentDisposition(content.fileName, download === 'true'));
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(content.buffer);
  }

  /** REQ-RUND-F010 — Eliminación lógica, retiro del repositorio y trazabilidad. */
  @Delete(':id/documentos/:documentId')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  async deleteProfileDocument(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Req() req: any,
  ) {
    if (this.isLimitedIncorporator(req)) await this.documentos.assertIncorporationDocument(id, documentId);
    const actor = this.requestActor(req);
    return { success: true, data: await this.documentos.remove(id, documentId, actor.actorId, actor.ip) };
  }

  @Post(':id/incorporacion')
  @RequireRundPermissions(RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  async guardarIncorporacion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    if (!actor.fullAccess) throw new ForbiddenException('La contratación requiere acceso a sus soportes originales.');
    return { success: true, data: await this.service.guardarIncorporacion(id, body, actor.actorId, actor.ip) };
  }

  @Post(':id/validacion-documental/batch')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async saveValidacionBatch(
    @Param('id') id: string,
    @Body() body: any
  ) {
    if (!body.validaciones || !Array.isArray(body.validaciones)) {
      return { success: false, message: 'Se requiere un arreglo de validaciones' };
    }
    const result = await this.service.saveValidacionDocumentalBatch(id, body.validaciones);
    return result;
  }

  /**
   * REQ-RUND-F016 — Historial académico del docente que escribe el PTA (solo lectura, para el perfil RUND).
   * Lo ve el personal con permiso de consulta RUND; no incluye la cédula.
   */
  @Get(':id/historial-academico')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getHistorialAcademico(@Param('id') id: string, @Req() req: any) {
    if (!this.historialAcademico) throw new Error('El servicio de historial académico RUND no está disponible.');
    return { success: true, data: await this.historialAcademico.consultarPorDocente(id, this.requestActor(req)) };
  }

  @Get(':id')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getById(
    @Param('id') id: string,
    @Query('periodoCarga') periodoCarga: string | undefined,
    @Req() req: any,
  ) {
    const data = await this.service.getById(id, periodoCarga);
    await this.assertOwnProfileByPersona(data?.persona_id, periodoCarga, req);
    return { success: true, data: await this.protectSensitiveResponse(data, req, 'PERFIL_RUND_POR_ID') };
  }

  @Post()
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.CREATE, RUND_PERMISSIONS.MANAGE)
  async create(@Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const actorId = actor.actorId;
    const result = await this.service.upsertDocente(
      { ...body, actorId, cargadoPor: actorId, canal_origen: 'MODAL' },
      {
        rejectExisting: true,
        audit: {
          actorId,
          canalOrigen: 'MODAL',
          ip: actor.ip,
          accion: 'CREAR',
          metadata: { periodoCarga: body.periodoCarga || body.periodo_carga || null },
          sensitiveAccess: { roles: actor.roles, fullAccess: actor.fullAccess, endpoint: 'CREAR_PERFIL_RUND' },
        },
      },
    );
    return { success: true, data: protectRundSensitiveData(result, actor.fullAccess) };
  }

  @Put(':id')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.EDIT, RUND_PERMISSIONS.MANAGE)
  async update(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const actorId = actor.actorId;
    const result = await this.service.updateDocente(id, { ...body, actorId, cargadoPor: actorId, ip: actor.ip,
      rundSensitiveAccess: { roles: actor.roles, fullAccess: actor.fullAccess, endpoint: 'EDITAR_PERFIL_RUND' },
    });
    return { success: true, data: protectRundSensitiveData(result, actor.fullAccess) };
  }

  /** RUND-013 — Edición de un dato de contacto desde el cabezote (sin soporte; queda auditada). */
  /** Cambia el nombre de un título de formación desde la tabla de soportes (precargado o adicional). */
  @Post(':id/titulos-formacion/editar')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.EDIT, RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  async editarTituloFormacion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const data = await this.service.editarTituloFormacion(id, { tipoSoporte: body?.tipoSoporte, titulo: body?.titulo, nuevoTitulo: body?.nuevoTitulo, actorId: actor.actorId, ip: actor.ip });
    return { success: true, data };
  }

  /** Quita un título de la lista del nivel. El archivo que lo respalda se retira por el flujo documental. */
  @Post(':id/titulos-formacion/eliminar')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.EDIT, RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  async eliminarTituloFormacion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const data = await this.service.eliminarTituloFormacion(id, { tipoSoporte: body?.tipoSoporte, titulo: body?.titulo, actorId: actor.actorId, ip: actor.ip });
    return { success: true, data };
  }

  @Patch(':id/contacto')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.EDIT, RUND_PERMISSIONS.MANAGE)
  async updateContacto(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const result = await this.service.updateContactoDocente(id, {
      campo: body?.campo,
      valor: body?.valor,
      periodoCarga: body?.periodoCarga || body?.periodo_carga,
      actorId: actor.actorId,
      ip: actor.ip,
    });
    return { success: true, data: result };
  }

  @Put(':id/estado')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async cambiarEstado(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const actorId = actor.actorId;
    const result = await this.service.cambiarEstado(id, { ...body, actorId, ip: actor.ip });
    return { success: true, data: result };
  }

  /** HU 2424 — Decisión del Comité Docente sobre el periodo de prueba (solo GGP autorizado, RN-08). */
  @Post(':id/periodo-prueba/decision')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async decisionPeriodoPrueba(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const result = await this.service.registrarDecisionPeriodoPrueba(id, { ...(body || {}), actorId: actor.actorId, ip: actor.ip });
    return { success: true, data: result };
  }

  /** HU 2349 — Decisión del Comité Docente para la incorporación (solo GGP autorizado). */
  @Post(':id/ciclo/decision-comite')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async decisionComiteIncorporacion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.service.registrarDecisionIncorporacion(id, body || {}, actor.actorId, actor.ip) };
  }

  /** HU 2349 — Recategorizaciones del docente (la vigente y su historial). */
  @Get(':id/recategorizaciones')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async listarRecategorizaciones(@Param('id') id: string, @Query('periodoCarga') periodoCarga?: string) {
    return { success: true, data: await this.service.listarRecategorizaciones(id, periodoCarga) };
  }

  @Post(':id/recategorizaciones')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async iniciarRecategorizacion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.service.iniciarRecategorizacion(id, body || {}, actor.actorId, actor.ip) };
  }

  @Post(':id/recategorizaciones/:recategorizacionId/revision')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async revisarRecategorizacion(@Param('id') id: string, @Param('recategorizacionId') recategorizacionId: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.service.revisarRecategorizacion(id, recategorizacionId, body || {}, actor.actorId, actor.ip) };
  }

  @Post(':id/recategorizaciones/:recategorizacionId/decision')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async decidirRecategorizacion(@Param('id') id: string, @Param('recategorizacionId') recategorizacionId: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.service.decidirRecategorizacion(id, recategorizacionId, body || {}, actor.actorId, actor.ip) };
  }

  @Delete(':id')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.MANAGE)
  async toggleEstado(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    const actorId = actor.actorId;
    const result = await this.service.cambiarEstado(id, { ...(body || {}), actorId, ip: actor.ip });
    return { success: true, data: result };
  }

  @Post('eliminacion/previsualizar')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.CARGADOR, RUND_PERMISSIONS.MANAGE)
  async previewRegistroDeletion(@Body() body: any) {
    return { success: true, data: await this.service.previewRegistroDeletion(body) };
  }

  @Post('eliminacion/confirmar')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.CARGADOR, RUND_PERMISSIONS.MANAGE)
  async eliminarRegistros(@Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    return { success: true, data: await this.service.eliminarRegistros(body, actor.actorId, actor.ip) };
  }

  /** BR-044 — Obtener estados de aprobación por bloque */
  @Get(':id/bloques')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getBloques(@Param('id') id: string, @Req() req: any) {
    await this.assertOwnProfileForDocente(id, undefined, req);
    const result = await this.service.getBloques(id,this.requestActor(req).fullAccess);
    return { success: true, data: await this.protectSensitiveResponse(result, req, 'BLOQUES_PERFIL_RUND') };
  }

  @Post(':id/carpeta-historica/vista-previa')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  async previsualizarCarpetaHistorica(@Param('id') id: string, @Body('archivos') files: unknown, @Req() req: any) {
    return { success: true, data: await this.historicalImport!.preview(id, files, this.canPublishHistoricalPhoto(req)) };
  }

  @Post(':id/carpeta-historica/archivos')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.MANAGE)
  @UseInterceptors(FileInterceptor('file', RUND_DOCUMENT_UPLOAD_OPTIONS))
  async cargarArchivoHistorico(@Param('id') id: string, @Body('ruta') path: string, @Body('bloque') block: string | undefined,
    @UploadedFile() file: Express.Multer.File, @Req() req: any) {
    return { success: true, data: await this.historicalImport!.importFile(id, path, file, this.requestActor(req), this.canPublishHistoricalPhoto(req), block) };
  }

  /** Aprobar un bloque con permiso de revisión o administración RUND. */
  @Post(':id/bloques/:bloque/aprobar')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async aprobarBloque(
    @Param('id') id: string,
    @Param('bloque') bloque: string,
    @Req() req: any,
    @Body('blockVersion') blockVersion?: number,
  ) {
    const actor = this.requestActor(req);
    const result = await this.service.aprobarBloque(id, bloque, actor.actorId, actor.ip, blockVersion);
    return { success: true, data: result };
  }

  /** BR-045 — Devolver un bloque con observación obligatoria */
  @Post(':id/bloques/:bloque/devolver')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async devolverBloque(
    @Param('id') id: string,
    @Param('bloque') bloque: string,
    @Req() req: any,
    @Body('observacion') observacion: string,
    @Body('blockVersion') blockVersion?: number,
  ) {
    const actor = this.requestActor(req);
    const result = await this.service.devolverBloque(id, bloque, actor.actorId, observacion, actor.ip, blockVersion);
    return { success: true, data: result };
  }

  @Post(':id/bloques/:bloque/soportes/:soporteId/revision')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async revisarSoporte(@Param('id') id: string, @Param('bloque') bloque: string,
    @Param('soporteId') soporteId: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    if (!actor.fullAccess) throw new ForbiddenException('La revisión requiere acceso al contenido original del soporte.');
    return { success: true, data: await this.service.revisarSoporte(id, bloque, soporteId, body, actor.actorId, actor.ip) };
  }

  @Post(':id/bloques/:bloque/datos/:campo/revision')
  @RequireRundPermissions(RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async revisarDato(@Param('id') id: string, @Param('bloque') bloque: string, @Param('campo') campo: string, @Body() body: any, @Req() req: any) {
    const actor = this.requestActor(req);
    if (!actor.fullAccess) throw new ForbiddenException('La revisión de datos requiere acceso al perfil y sus soportes originales.');
    return {success:true,data:await this.service.revisarDato(id,bloque,campo,body,actor.actorId,actor.ip)};
  }

  // BR-039 — Vincular un soporte a un bloque
  @Post(':id/bloques/:bloque/soportes')
  @UseInterceptors(FileInterceptor('file', RUND_DOCUMENT_UPLOAD_OPTIONS))
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.DOCUMENTS_MANAGE, RUND_PERMISSIONS.INCORPORADOR, RUND_PERMISSIONS.MANAGE)
  async vincularSoporte(
    @Param('id') id: string,
    @Param('bloque') bloque: string,
    @Body() body: any,
    @Req() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    this.assertIncorporationUpload({ ...body, bloque }, req);
    validateEvidenceType(bloque.toUpperCase(), body.tipoSoporte);
    if (!file) throw new BadRequestException('Adjunte el archivo de soporte para registrar una carga documental.');
    normalizeRundUpload(file);
    const technical = isTechnicalRundSupport(body.tipoSoporte);
    const actor = this.requestActor(req);
    const validacionTipo = await this.docTypeValidator.validate({
      buffer: file.buffer, originalName: file.originalname, soporteCode: body.tipoSoporte,
      expectedName: body.tipoNombre, expectedDescription: body.tipoDescripcion,
    });
    // F011/F012/F013 aplazadas: los soportes de gestión mantienen su flujo previo.
    if (technical && !rundDocumentalEnabled()) {
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype) || file.size > 10 * 1024 * 1024) {
        throw new BadRequestException('El soporte del perfil debe ser PDF, JPG o PNG y pesar maximo 10 MB.');
      }
      const folder = body.docenteNombre
        ? String(body.docenteNombre).replace(/[^a-zA-Z0-9 -]/g, '').trim().toUpperCase()
        : String(id).replace(/[^a-zA-Z0-9_-]/g, '');
      const directory = `./uploads/carpeta-digital/${folder || 'desconocido'}/RUND`;
      const filename = `${randomUUID()}${extname(file.originalname)}`;
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(`${directory}/${filename}`, file.buffer, { flag: 'wx' });
      // Si se pierde la respuesta de la base, conservar el archivo evita romper una referencia confirmada.
      const result = await this.service.vincularSoporte(id, bloque, { ...body,
        nombreArchivo: file.originalname,
        documentoCarpetaId: `/pta/api/v1/uploads/carpeta-digital/${folder || 'desconocido'}/RUND/${filename}`,
        cargadoPor: actor.actorId,
      });
      return { success: true, data: protectRundSensitiveData({ ...result, validacionTipo }, actor.fullAccess) };
    }
    // modo=agregar adds another evidence to the checkpoint; documentoId replaces that exact evidence.
    // Without either, existing callers keep replacing the most recent current file.
    // soporteHistoricoId replaces a legacy evidence that only has a folder file (no document version).
    // Cargar un diploma sin título previo: el título que escribe el usuario se registra antes de crear el soporte.
    if (!technical && typeof body.titulo === 'string' && body.titulo.trim()) {
      await this.service.registrarTituloDesdeSoporte(id, { tipoSoporte: body.tipoSoporte, titulo: body.titulo, actorId: actor.actorId, ip: actor.ip });
    }
    const adding = !technical && body.modo === 'agregar';
    const legacySupportId = !technical && !adding && typeof body.soporteHistoricoId === 'string' ? body.soporteHistoricoId : undefined;
    // CC, CE and passport share the identity checkpoint, so an exact evidence is matched within its group.
    const target = technical || adding || legacySupportId ? undefined : (await this.documentos.list(id))
      .find(document => document.estado === 'ACTIVO' && (body.documentoId
        ? document.id === body.documentoId && evidenceGroup(body.tipoSoporte).includes(document.tipoSoporte || '')
        : document.tipoSoporte === body.tipoSoporte));
    if (!technical && !adding && body.documentoId && !target) {
      throw new ConflictException('La evidencia seleccionada fue reemplazada o retirada. Actualice el expediente.');
    }
    const document = target
      ? await this.documentos.replace(id, target.id, file, actor.actorId, body.descripcion, actor.ip, body.campo)
      : await this.documentos.create(id, {
          categoria: technical ? 'OTROS' : body.categoria || this.supportCategory(bloque, body.tipoSoporte),
          bloque, tipoSoporte: body.tipoSoporte, campo: body.campo, descripcion: body.descripcion,
          nuevaEvidencia: adding, soporteHistoricoId: legacySupportId,
        }, file, actor.actorId, actor.ip);
    const data = this.documentos.protectMetadata(document, actor.fullAccess);
    // Los modales de edición/estado esperan el ID del soporte, no el del archivo.
    return { success: true, data: technical
      ? { ...data, id: document.rundSoporteId, documentoPerfilId: document.id, documentoCarpetaId: data.contenidoUrl, validacionTipo }
      : { ...data, validacionTipo } };
  }

  /** BR-047 — Verificar estado de activación del registro */
  /** Canal 3: carga aislada y autorizada por el token OTP de la invitación. */
  @Post(':id/bloques/:bloque/soportes/autogestion')
  @Public()
  @UseInterceptors(FileInterceptor('file', RUND_DOCUMENT_UPLOAD_OPTIONS))
  async vincularSoporteAutogestion(
    @Param('id') id: string,
    @Param('bloque') bloque: string,
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const actorId = await this.service.authorizeAutogestionDocumentUpload(id, String(body.autogestionToken || ''));
    if (isTechnicalRundSupport(body.tipoSoporte)) throw new ForbiddenException('Este soporte requiere gestión administrativa del perfil.');
    validateEvidenceType(bloque.toUpperCase(), body.tipoSoporte);
    const existing = (await this.documentos.list(id))
      .find((document: any) => document.tipoSoporte === body.tipoSoporte && document.estado === 'ACTIVO');
    const document = existing
      ? await this.documentos.replace(id, existing.id, file, actorId, body.descripcion, undefined, body.campo)
      : await this.documentos.create(id, {
          categoria: body.categoria || this.supportCategory(bloque, body.tipoSoporte),
          bloque,
          tipoSoporte: body.tipoSoporte,
          campo: body.campo,
          descripcion: body.descripcion,
        }, file, actorId);
    return { success: true, data: this.documentos.protectMetadata(document, false) };
  }

  @Get(':id/activacion')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async verificarActivacion(@Param('id') id: string, @Req() req: any) {
    await this.assertOwnProfileForDocente(id, undefined, req);
    const result = await this.service.verificarActivacion(id);
    return { success: true, data: result };
  }

  /**
   * REQ-RUND-F002 — Cabezote del perfil docente.
   * Solo lectura para todos los roles con acceso al perfil. El docente solo
   * consulta el suyo. El puntaje salarial se enmascara con el mismo catálogo
   * central de datos sensibles y el acceso queda auditado.
   */
  @Get(':id/cabezote')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getPerfilCabezote(
    @Param('id') id: string,
    @Query('periodoCarga') periodoCarga: string | undefined,
    @Req() req: any,
  ) {
    const cabezote = await this.service.getPerfilCabezote(id, periodoCarga);
    await this.assertOwnProfileByPersona(cabezote.persona_id, periodoCarga, req);
    if (this.isReadOnlyRequest(req)) {
      // RN-06: usuario, fecha/hora (createdAt) y docente consultado. No se calla el fallo: sin registro no hay consulta.
      await this.service.logSensitiveResourceAccess({ ...this.requestActor(req), endpoint: 'CONSULTA_FICHA_RUND_SOLO_LECTURA',
        resourceId: cabezote.docente_id || cabezote.persona_id || undefined,
        docenteIds: cabezote.docente_id ? [String(cabezote.docente_id)] : [], fields: ['FICHA_DOCENTE'], result: 'COMPLETO' });
    }
    return { success: true, data: await this.protectSensitiveResponse(cabezote, req, 'CABEZOTE_PERFIL_RUND') };
  }

  /** §6.3 / BR-059 — Tarjeta RUND para Carpeta Digital */
  @Get(':id/tarjeta-rund')
  @Roles('DOCENTE', 'GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin', 'ADMIN')
  @RequireRundPermissions(RUND_PERMISSIONS.VIEW, RUND_PERMISSIONS.MANAGE)
  @RundReadOnlyAccess()
  async getTarjetaRUND(@Param('id') id: string, @Req() req: any) {
    try {
      const result = await this.service.getTarjetaRUND(id);
      await this.assertOwnProfileForDocente(String(result.docenteId || ''), result.periodoCarga, req);
      return { success: true, data: await this.protectSensitiveResponse(result, req, 'TARJETA_RUND_POR_ID') };
    } catch (e: any) {
      if (e instanceof ForbiddenException) throw e;
      return { success: false, data: null, message: e.message };
    }
  }

  /** BR-056 — Log inmutable de auditoría del docente */
  @Get(':id/auditoria')
  @Roles('GESTION_PROFESORAL', 'SUPER_ADMIN', 'super_admin')
  @RequireRundPermissions(RUND_PERMISSIONS.VALIDATE, RUND_PERMISSIONS.MANAGE)
  async getAuditoria(@Param('id') id: string, @Req() req?: any) {
    const result = await this.service.getAuditoria(id);
    return { success: true, data: await this.protectSensitiveResponse(result, req, 'AUDITORIA_PERFIL_RUND') };
  }

}
