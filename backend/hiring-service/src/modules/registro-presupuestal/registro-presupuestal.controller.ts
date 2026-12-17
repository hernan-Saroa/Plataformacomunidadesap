import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { join } from 'path';
import { unlink } from 'fs/promises';

import { RegistroPresupuestalService } from './registro-presupuestal.service';
import { AvisarInicioDto, CargarRpDto, SolicitarRpPorCorreoDto } from './dto/registro-presupuestal.dto';

import { getHiringAccess } from '../../auth/hiring-access';
import { Puede } from '../../auth/puede.guard';

import { MIME_DOCUMENTOS, MIME_IMAGENES, opcionesDeCarga, sha256Archivo, STORAGE_PATH } from '../archivos';

/** Cuántos documentos nuevos puede llevar la solicitud del RP, además de los del expediente. */
const MAX_ADJUNTOS_SOLICITUD = 10;

/**
 * Registro presupuestal — actividad 8.3 (EFDS-1163).
 *
 * Sin interacción con la Dirección Financiera dentro de la plataforma
 * (revisión de QA, 2026-10-16): el RP se expide por fuera y aquí solo se carga.
 */
@ApiTags('Etapa 8 · Registro presupuestal')
@Controller('procesos/:id/registro-presupuestal')
export class RegistroPresupuestalController {
  constructor(private readonly service: RegistroPresupuestalService) {}

  @Get()
  @Puede('ver', '8.3')
  @ApiOperation({
    summary: 'Registro presupuestal del contrato',
    description:
      'Si el contrato está suscrito, en qué punto va el trámite y si el monto alcanza a cubrirlo.',
  })
  estado(@Param('id', ParseUUIDPipe) procesoId: string, @Req() req: any) {
    return this.service.estado(procesoId, getHiringAccess(req));
  }

  @Post('cargue')
  @Puede('editar', '8.3')
  @UseInterceptors(
    FileInterceptor(
      'file',
      opcionesDeCarga(MIME_DOCUMENTOS, 'El RP se carga en PDF, Word o Excel'),
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Actividad 8.3 · Cargar el RP expedido',
    description:
      'La Dirección Financiera expide el RP por el canal de siempre; aquí se carga el PDF con su número, valor, fecha y rubro (si no se dice, el del CDP).',
  })
  async cargar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Body() dto: CargarRpDto,
    @UploadedFile() file: any,
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('Adjunta el PDF del RP expedido');

    const ruta = join(STORAGE_PATH, file.filename);
    try {
      return await this.service.cargar(
        procesoId,
        dto,
        file,
        await sha256Archivo(ruta),
        getHiringAccess(req),
      );
    } catch (error) {
      await unlink(ruta).catch(() => undefined);
      throw error;
    }
  }

  @Post('solicitud-por-correo')
  @Puede('editar', '8.3')
  @UseInterceptors(
    FilesInterceptor(
      'adjuntos',
      MAX_ADJUNTOS_SOLICITUD,
      opcionesDeCarga(
        [...MIME_DOCUMENTOS, ...MIME_IMAGENES],
        'Los documentos para Presupuesto se cargan en PDF, Word, Excel, PNG o JPG',
      ),
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Actividad 8.3 · Enviar la solicitud del RP a Presupuesto por correo',
    description:
      'Al correo (o correos) de `para`, con el `mensaje` editable, los `documentoIds` del expediente elegidos y los `adjuntos` nuevos, que quedan en la 8.3. Queda en el historial; `envio` dice a quién salió.',
  })
  async solicitarPorCorreo(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Body() dto: SolicitarRpPorCorreoDto,
    @UploadedFiles() adjuntos: any[] = [],
    @Req() req: any,
  ) {
    const rutas = (adjuntos ?? []).map((a) => join(STORAGE_PATH, a.filename));
    try {
      const nuevos = await Promise.all(
        (adjuntos ?? []).map(async (archivo, i) => ({ archivo, hash: await sha256Archivo(rutas[i]) })),
      );
      return await this.service.solicitarPorCorreo(procesoId, dto, nuevos, getHiringAccess(req));
    } catch (error) {
      await Promise.all(rutas.map((r) => unlink(r).catch(() => undefined)));
      throw error;
    }
  }

  @Post('aviso-de-inicio')
  @Puede('editar', '8.3')
  @ApiOperation({
    summary: 'Actividad 8.3 · Avisar al publicador y al contratista la fecha de inicio',
    description:
      'Solo en Contratación Directa – Persona Natural. Un correo aparte del de Presupuesto, con la fecha de inicio prevista. Queda en el historial.',
  })
  avisarInicio(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Body() dto: AvisarInicioDto,
    @Req() req: any,
  ) {
    return this.service.avisarInicio(procesoId, dto, getHiringAccess(req));
  }
}
