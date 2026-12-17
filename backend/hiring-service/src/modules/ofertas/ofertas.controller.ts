import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { join } from 'path';
import { unlink } from 'fs/promises';

import { OfertasService } from './ofertas.service';
import { CargasService } from '../cargas/cargas.service';
import { revisarZip } from '../cargas/zip';
import { CerrarRecepcionDto, FijarPlazoOfertasDto, RegistrarOferenteDto } from './dto/ofertas.dto';
import { RolesGuard } from '../../auth/roles.guard';

import { getHiringAccess } from '../../auth/hiring-access';
import { Puede } from '../../auth/puede.guard';

import {
  MAX_BYTES_OFERTA,
  MIME_DOCUMENTOS,
  MIME_ZIP,
  opcionesDeCarga,
  sha256Archivo,
  STORAGE_PATH,
} from '../archivos';

/**
 * Recepción de ofertas — actividad 6.1 (EFDS-1155).
 *
 * Primera actividad de la etapa 6. El plazo queda fijado al abrirse el proceso
 * y corre hasta una hora concreta; mientras no venza, el gestor va registrando
 * lo que llega a ventanilla.
 */
@ApiTags('Etapa 6 · Cierre del proceso y recepción de ofertas')
@Controller('procesos/:id/ofertas')
export class OfertasController {
  constructor(
    private readonly service: OfertasService,
    private readonly cargas: CargasService,
  ) {}

  @Get()
  @Puede('ver', '6.1')
  @ApiOperation({
    summary: 'Estado de la recepción de ofertas',
    description:
      'Si la modalidad recibe ofertas, cuándo vence el plazo, cuántos días hábiles faltan y qué oferentes van registrados.',
  })
  estado(@Param('id', ParseUUIDPipe) procesoId: string, @Req() req: any) {
    return this.service.estado(procesoId, getHiringAccess(req));
  }

  @Put('plazo')
  @Puede('editar', '6.1')
  @ApiOperation({
    summary: 'Fijar o corregir el vencimiento del plazo',
    description:
      'Fijarlo hace falta cuando la modalidad no tiene plazo parametrizado. Corregir uno ya fijado queda para las pruebas internas del super administrador: en la operación el cierre se mueve con una adenda de cronograma. Solo con la recepción abierta.',
  })
  fijarPlazo(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Body() dto: FijarPlazoOfertasDto,
    @Req() req: any,
  ) {
    return this.service.fijarPlazo(procesoId, dto, getHiringAccess(req));
  }

  @Post()
  @Puede('editar', '6.1')
  @UseInterceptors(
    FileInterceptor(
      'file',
      // Ofimáticos o un .zip con todos los documentos de la oferta (EFDS-1155),
      // de hasta 200 MB.
      opcionesDeCarga(
        [...MIME_DOCUMENTOS, ...MIME_ZIP],
        'El soporte de la oferta se carga en PDF, Word, Excel o un .zip con todos sus documentos',
        MAX_BYTES_OFERTA,
      ),
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Actividad 6.1 · Registrar una oferta recibida',
    description:
      'Con la hora en que se radicó ante la entidad y su soporte. Una oferta posterior al vencimiento no entra a la lista.',
  })
  async registrar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Body() dto: RegistrarOferenteDto,
    @UploadedFile() file: any,
    @Req() req: any,
  ) {
    const acceso = getHiringAccess(req);

    // El soporte subido por partes (BUG-004): ya está unido, con su hash y el
    // .zip revisado. Si el registro falla, la carga sigue ahí para reintentar
    // sin volver a subirla; se borra solo cuando la oferta quedó guardada.
    if (!file && dto.cargaId) {
      const carga = await this.cargas.tomar(procesoId, '6.1', dto.cargaId, acceso);
      const resultado = await this.service.registrar(procesoId, dto, carga.archivo, carga.hash, acceso);
      await this.cargas.consumir(dto.cargaId);
      return resultado;
    }

    if (!file) throw new BadRequestException('Adjunta el soporte de la oferta recibida');

    const ruta = join(STORAGE_PATH, file.filename);
    try {
      // El .zip que llega entero pasa por la misma revisión que el que llega por partes.
      if (file.originalname?.toLowerCase().endsWith('.zip') || MIME_ZIP.includes(file.mimetype)) {
        const revision = await revisarZip(ruta);
        if (revision.problema) throw new BadRequestException(revision.problema);
      }
      return await this.service.registrar(procesoId, dto, file, await sha256Archivo(ruta), acceso);
    } catch (error) {
      await unlink(ruta).catch(() => undefined);
      throw error;
    }
  }

  @Post('cerrar')
  @Puede('editar', '6.1')
  @ApiOperation({
    summary: 'Actividad 6.1 · Cerrar la recepción y publicar la lista',
    description:
      'Solo con el plazo vencido. El cierre congela la lista de oferentes y la publica; una recepción sin ofertas también se cierra, pero exige justificar por qué no hay ninguna (AJU-008).',
  })
  cerrar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Body() dto: CerrarRecepcionDto,
    @Req() req: any,
  ) {
    return this.service.cerrar(procesoId, getHiringAccess(req), dto.justificacion);
  }

  @Delete(':oferenteId')
  @Puede('editar', '6.1')
  @ApiOperation({
    summary: 'Retirar una oferta registrada por error',
    description:
      'Solo antes del cierre: después, la lista ya está publicada y quitar un oferente no sería corregir sino cambiar el registro de lo que ocurrió.',
  })
  retirar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('oferenteId', ParseUUIDPipe) oferenteId: string,
    @Req() req: any,
  ) {
    return this.service.retirar(procesoId, oferenteId, getHiringAccess(req));
  }
}
