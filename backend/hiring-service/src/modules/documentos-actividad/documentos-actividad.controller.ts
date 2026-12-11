import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { join } from 'path';
import { unlink } from 'fs/promises';

import { DocumentosActividadService } from './documentos-actividad.service';
import { getHiringAccess } from '../../auth/hiring-access';
import { Puede } from '../../auth/puede.guard';
import { MIME_DOCUMENTOS, opcionesDeCarga, sha256Archivo, STORAGE_PATH } from '../archivos';

/**
 * Los documentos que pide cada actividad (EFDS-2066).
 *
 * Sirve a las sesenta y tres: las filas salen de lo que Configuración haya
 * definido para la actividad en `documentos_requeridos`, así que una actividad
 * empieza a pedir documentos sin que nadie despliegue nada.
 */
@ApiTags('Documentos requeridos por actividad')
@Controller('procesos/:id/actividades/:numeral/documentos')
export class DocumentosActividadController {
  constructor(private readonly service: DocumentosActividadService) {}

  @Get()
  @Puede('ver', { param: 'numeral' })
  @ApiOperation({
    summary: 'Documentos que pide la actividad y los que ya se entregaron',
    description:
      'Las filas salen de los documentos requeridos de la actividad, filtrados por la modalidad y la tipología del proceso. Responde con lista vacía cuando no hay ninguno: es la respuesta correcta, no un error.',
  })
  estado(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Req() req: any,
  ) {
    return this.service.estado(procesoId, numeral, getHiringAccess(req));
  }

  @Post()
  @Puede('editar', { param: 'numeral' }, { oQuienCorrige: 'DOCUMENTOS' })
  @UseInterceptors(
    FileInterceptor(
      'file',
      opcionesDeCarga(
        MIME_DOCUMENTOS,
        'Los documentos de la actividad se cargan en PDF, Word o Excel',
      ),
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Cargar un documento de la actividad',
    description:
      'Con `codigo` el documento cubre ese requisito; sin él queda como anexo adicional, que se guarda pero no se exige.',
  })
  async cargar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Body() body: { codigo?: string; fechaExpedicion?: string },
    @UploadedFile() file: any,
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('Adjunta el documento que quieres registrar');

    const ruta = join(STORAGE_PATH, file.filename);
    try {
      const documento = await this.service.cargar(
        procesoId,
        numeral,
        body?.codigo || undefined,
        file,
        await sha256Archivo(ruta),
        getHiringAccess(req),
        undefined,
        body?.fechaExpedicion || null,
      );
      return { id: documento.id, nombre: documento.nombre };
    } catch (error) {
      // Multer escribió el archivo antes de que el servicio validara nada: si
      // el registro no prospera, ese archivo no pertenece a ningún expediente.
      await unlink(ruta).catch(() => undefined);
      throw error;
    }
  }

  /**
   * Sin lugar en el guard: quien devuelve la 3.1 aprueba en la 3.4, no en la
   * 3.1, y lo que de verdad importa —que sea quien devolvió— lo comprueba el
   * servicio contra la decisión.
   *
   * Con `editar` también: un escalón por puesto lo decide quien ocupa el
   * puesto, aunque su rol solo edite. El servicio exige que sea el autor de la
   * última decisión, y eso no lo da ningún permiso (113).
   */
  @Post('soporte-devolucion')
  @Puede(['aprobar', 'decidir', 'editar'])
  @UseInterceptors(
    FileInterceptor(
      'file',
      opcionesDeCarga(MIME_DOCUMENTOS, 'El soporte se carga en PDF, Word o Excel'),
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Adjuntar el soporte de una devolución, una aprobación o una negativa',
    description:
      'Las correcciones marcadas sobre el documento, o lo que sustenta la aprobación. Solo quien decidió, sobre su última decisión; en una devolución, antes de que el área la reenvíe.',
  })
  async soporteDevolucion(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @UploadedFile() file: any,
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('Adjunta el archivo con las correcciones');

    const ruta = join(STORAGE_PATH, file.filename);
    try {
      return await this.service.cargarSoporteDeDevolucion(
        procesoId,
        numeral,
        file,
        await sha256Archivo(ruta),
        getHiringAccess(req),
      );
    } catch (error) {
      await unlink(ruta).catch(() => undefined);
      throw error;
    }
  }

  @Post('no-aplica/:codigo')
  @Puede('editar', { param: 'numeral' }, { oQuienCorrige: 'DOCUMENTOS' })
  @ApiOperation({
    summary: 'Marcar un documento opcional «No aplica»',
    description:
      'Con una justificación escrita (169). Un opcional se carga o se marca «No aplica»: mientras no se resuelva, la actividad no avanza.',
  })
  marcarNoAplica(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Param('codigo') codigo: string,
    @Body() body: { justificacion?: string },
    @Req() req: any,
  ) {
    return this.service.marcarNoAplica(procesoId, numeral, codigo, body?.justificacion ?? '', getHiringAccess(req));
  }

  @Delete('no-aplica/:codigo')
  @Puede('editar', { param: 'numeral' }, { oQuienCorrige: 'DOCUMENTOS' })
  @ApiOperation({
    summary: 'Quitar el «No aplica» de un documento opcional',
    description: 'La marca se anula, no se borra: queda la traza de quién la puso y quién la quitó.',
  })
  quitarNoAplica(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Param('codigo') codigo: string,
    @Req() req: any,
  ) {
    return this.service.quitarNoAplica(procesoId, numeral, codigo, getHiringAccess(req));
  }

  @Post(':documentoProcesoId/anular')
  @Puede('editar', { param: 'numeral' }, { oQuienCorrige: 'DOCUMENTOS' })
  @ApiOperation({
    summary: 'Sustituir un documento requerido',
    description:
      'Deja sin efecto la entrega para poder cargar otra. No se borra: el expediente conserva la versión anterior.',
  })
  anular(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Param('documentoProcesoId', ParseUUIDPipe) documentoProcesoId: string,
    @Req() req: any,
  ) {
    return this.service.anular(procesoId, numeral, documentoProcesoId, getHiringAccess(req));
  }

  @Delete(':documentoId')
  @Puede('editar', { param: 'numeral' }, { oQuienCorrige: 'DOCUMENTOS' })
  @ApiOperation({
    summary: 'Retirar un anexo adicional de la actividad',
    description:
      'Solo lo que no cubre ningún requisito; lo que sí lo cubre se sustituye. Queda la traza de que se cargó y de que se retiró, con quién y cuándo.',
  })
  retirar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('documentoId', ParseUUIDPipe) documentoId: string,
    @Req() req: any,
  ) {
    return this.service.retirar(procesoId, documentoId, getHiringAccess(req));
  }
}
