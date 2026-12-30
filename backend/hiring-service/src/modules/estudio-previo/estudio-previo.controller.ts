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
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { extname, join, resolve, sep } from 'path';
import { createHash, randomBytes } from 'crypto';
import { createReadStream, existsSync } from 'fs';
import type { Response } from 'express';
import archiver = require('archiver');

import { EstudioPrevioService } from './estudio-previo.service';
import {
  AnotarRadicadoDto,
  CrearProcesoDesdePaaDto,
  EnviarEstudioPrevioDto,
  CorregirTipoPersonaDto,
  GuardarBorradorDto,
  RevisarDto,
} from './dto/estudio-previo.dto';
import { getHiringAccess } from '../../auth/hiring-access';
import { Puede } from '../../auth/puede.guard';
import { MAX_BYTES_ADJUNTO, NOMBRE_EN_UTF8, MIME_DOCUMENTOS, opcionesDeCarga } from '../archivos';
import { RegistrarCdpExistenteDto } from '../cdp/dto/cdp.dto';
import { RetirarCdpDto } from './dto/estudio-previo.dto';
import { disposicionConNombre } from './files.controller';


const STORAGE_PATH = process.env.HIRING_STORAGE_PATH || './uploads';
const MIME_PERMITIDOS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

function sha256Archivo(ruta: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(ruta)
      .on('data', (c) => hash.update(c))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

@ApiTags('Estudio previo')
@Controller('procesos')
export class EstudioPrevioController {
  constructor(private readonly service: EstudioPrevioService) {}

  @Post()
  @Puede('editar', '3.1')
  @ApiOperation({
    summary: 'Crear proceso en etapa 3 desde una línea del PAA y abrir su expediente electrónico',
    description: 'Objeto, modalidad y valor salen de la línea; la 3.1 nace con lo que el PAA ya dice.',
  })
  crearProceso(@Body() dto: CrearProcesoDesdePaaDto, @Req() req: any) {
    return this.service.crearProcesoDesdePaa(dto, getHiringAccess(req));
  }

  @Get()
  @ApiOperation({ summary: 'Listar procesos' })
  listar(@Req() req: any) {
    return this.service.listarProcesos(getHiringAccess(req));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consultar un proceso' })
  obtenerProceso(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.obtenerProceso(id, getHiringAccess(req));
  }

  @Get(':id/estudio-previo')
  @ApiOperation({
    summary: 'Datos del estudio previo y definición de sus campos',
    description:
      'Trae además quién resuelve la 3.4 y si le toca a quien consulta, para que la pantalla no ofrezca una decisión que la API va a rechazar.',
  })
  obtener(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.obtener(id, getHiringAccess(req));
  }

  @Put(':id/estudio-previo')
  @Puede('editar', '3.1', { oQuienCorrige: 'DATOS' })
  @ApiOperation({ summary: 'Guardar borrador (no valida campos obligatorios)' })
  guardar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuardarBorradorDto,
    @Req() req: any,
  ) {
    return this.service.guardarBorrador(id, dto, getHiringAccess(req));
  }

  @Put(':id/estudio-previo/tipo-persona')
  @Puede('editar', '3.1')
  @ApiOperation({
    summary: 'Corregir el tipo de persona de una Contratación Directa',
    description:
      'Natural ↔ Jurídica mientras el estudio previo esté en borrador o devuelto, solo quien creó el proceso. No suelta la línea del PAA; vuelve a decidir las actividades y la lista de documentos, y queda en el historial.',
  })
  corregirTipoPersona(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorregirTipoPersonaDto,
    @Req() req: any,
  ) {
    return this.service.corregirTipoPersona(id, dto, getHiringAccess(req));
  }

  @Post(':id/estudio-previo/enviar')
  @Puede('editar', '3.1')
  @ApiOperation({
    summary: 'Enviar a revisión',
    description:
      'Valida los campos obligatorios. Si faltan responde 422 con camposFaltantes. ' +
      'Si está completo registra el estudio previo como documento del expediente.',
  })
  enviar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnviarEstudioPrevioDto,
    @Req() req: any,
  ) {
    return this.service.enviar(id, getHiringAccess(req), dto?.firma);
  }

  // ------------------------------------------- el CDP desde la 3.1 (100) ---

  @Get(':id/estudio-previo/cdp')
  @Puede('ver', '3.1')
  @ApiOperation({
    summary: 'El CDP visto desde el estudio previo',
    description:
      'Si la modalidad lo lleva, si es obligatorio para enviar a revisión, el CDP cargado y si quien consulta puede gestionarlo.',
  })
  cdp(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.cdpDelEstudioPrevio(id, getHiringAccess(req));
  }

  @Post(':id/estudio-previo/cdp/registro')
  @Puede('editar', '3.1')
  @UseInterceptors(
    FileInterceptor('file', opcionesDeCarga(MIME_DOCUMENTOS, 'Solo se admiten archivos PDF, Word o Excel')),
  )
  @ApiOperation({
    summary: 'Cargar el CDP desde el estudio previo',
    description:
      'Número, valor, rubro, fecha y soporte de un CDP que la Dirección Financiera expidió por fuera. Queda expedido; al cerrarse la etapa 3, la 4.2 se da por atendida. El proceso puede llevar uno o más (152): sin cdpId se agrega otro, con cdpId se corrige ese (el soporte es opcional al corregir).',
  })
  async registrarCdp(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: any,
    @Body() dto: RegistrarCdpExistenteDto,
    @Req() req: any,
  ) {
    const hash = file ? await sha256Archivo(join(STORAGE_PATH, file.filename)) : null;
    return this.service.registrarCdp(id, dto, file ?? null, hash, getHiringAccess(req));
  }

  @Post(':id/estudio-previo/cdp/retiro')
  @Puede('editar', '3.1')
  @ApiOperation({
    summary: 'Retirar el CDP cargado desde el estudio previo',
    description:
      'Anula el CDP que cargó el área, o una solicitud hecha desde el estudio previo antes de que el CDP se tramitara por fuera. Queda en la trazabilidad.',
  })
  retirarCdp(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RetirarCdpDto, @Req() req: any) {
    return this.service.retirarCdp(id, dto?.motivo, getHiringAccess(req), dto?.cdpId);
  }

  @Post(':id/estudio-previo/aprobar')
  // En la 3.1 y no en la 3.4: la ronda que decide quién aprueba es la de la
  // 3.1 y mira ese permiso. Con la 3.4 aquí, quien la ronda dejaba decidir
  // —un puesto elegido por tener «aprobar la 3.1»— recibía un rechazo.
  @Puede('aprobar', '3.1')
  @ApiOperation({
    summary: 'Aprobar el estudio previo (numeral 3.4)',
    description: 'Solo aplica si está en revisión. Tras aprobarlo no admite cambios.',
  })
  aprobar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevisarDto,
    @Req() req: any,
  ) {
    return this.service.aprobar(id, dto.observaciones, getHiringAccess(req), dto.firma);
  }

  @Post(':id/estudio-previo/devolver')
  @Puede('aprobar', '3.1')
  @ApiOperation({
    summary: 'Devolver el estudio previo con observaciones (numeral 3.4)',
    description: 'Regresa a borrador para que el gestor corrija y lo reenvíe.',
  })
  devolver(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevisarDto,
    @Req() req: any,
  ) {
    return this.service.devolver(id, dto.observaciones ?? '', getHiringAccess(req), dto.devolverA ?? null);
  }

  @Post(':id/estudio-previo/devolver-desde-la-radicacion')
  // En la 3.3 y no en la 3.1: quien devuelve aquí no es un escalón de la
  // revisión sino quien tomó el proceso. Que lo haya tomado lo mira el servicio.
  @Puede('editar', '3.3')
  @ApiOperation({
    summary: 'Devolver el estudio previo desde la radicación (numeral 3.3)',
    description:
      'Quien tomó el proceso se lo devuelve al área con observaciones, sin pasarlo a los abogados. Solo mientras está en revisión; la ronda de la cadena se cancela y empieza otra cuando el área lo reenvíe.',
  })
  devolverDesdeLaRadicacion(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RevisarDto, @Req() req: any) {
    return this.service.devolverDesdeLaRadicacion(id, dto.observaciones ?? '', getHiringAccess(req));
  }

  @Post(':id/estudio-previo/negar')
  @Puede('aprobar', '3.1')
  @ApiOperation({
    summary: 'Negar el proceso (numeral 3.4)',
    description:
      'La contratación no procede. No es devolver: no hay corrección que esperar, el proceso termina y no admite reenvío. El motivo es obligatorio y no se puede deshacer.',
  })
  negar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RevisarDto, @Req() req: any) {
    return this.service.negar(id, dto.observaciones ?? '', getHiringAccess(req));
  }

  @Get(':id/estudio-previo/revisiones')
  @ApiOperation({ summary: 'Historial de aprobaciones, devoluciones y negativas' })
  revisiones(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.revisiones(id);
  }

  @Get(':id/expediente')
  @ApiOperation({ summary: 'Documentos del expediente electrónico del proceso' })
  expediente(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.expediente(id, getHiringAccess(req));
  }

  /**
   * Todo el expediente en un .ZIP (168, MEJ-014), una carpeta por categoría.
   * Se arma en streaming: un expediente grande no se carga entero en memoria.
   */
  @Get(':id/expediente/zip')
  @ApiOperation({ summary: 'Descargar todos los documentos vigentes del expediente en un .ZIP, por categoría' })
  async expedienteZip(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Res() res: Response,
    @Query('numeral') numeral?: string,
  ) {
    const { nombre, entradas } = await this.service.paqueteDelExpediente(
      id,
      numeral?.trim() || null,
      getHiringAccess(req),
    );
    const base = resolve(STORAGE_PATH);
    const zip = archiver('zip', { zlib: { level: 6 } });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', disposicionConNombre('attachment', nombre));
    zip.on('error', (err: Error) => res.destroy(err));
    zip.pipe(res);
    const faltan: string[] = [];
    for (const e of entradas) {
      const ruta = resolve(join(base, e.enDisco));
      if (ruta.startsWith(base + sep) && existsSync(ruta)) zip.file(ruta, { name: e.ruta });
      else faltan.push(e.ruta);
    }
    // Lo que el expediente registra y el disco ya no tiene se dice, no se calla.
    if (faltan.length) {
      zip.append(
        `Estos documentos están registrados en el expediente pero su archivo ya no está en el servidor:\r\n\r\n${faltan.join('\r\n')}\r\n`,
        { name: 'LEEME - archivos no disponibles.txt' },
      );
    }
    await zip.finalize();
  }

  @Post(':id/estudio-previo/documentos')
  @Puede('editar', '3.1')
  @UseInterceptors(
    FileInterceptor('file', {
      defParamCharset: NOMBRE_EN_UTF8,
      storage: diskStorage({
        destination: STORAGE_PATH,
        filename: (_req, file, cb) =>
          cb(null, `${randomBytes(16).toString('hex')}${extname(file.originalname)}`),
      }),
      limits: { fileSize: MAX_BYTES_ADJUNTO },
      fileFilter: (_req, file, cb) =>
        MIME_PERMITIDOS.includes(file.mimetype)
          ? cb(null, true)
          : cb(new BadRequestException('Solo se admiten archivos PDF, Word o Excel'), false),
    }),
  )
  @ApiOperation({ summary: 'Adjuntar un documento al estudio previo' })
  async adjuntar(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: any,
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('Adjunta el archivo: no llegó ninguno');
    const hash = await sha256Archivo(join(STORAGE_PATH, file.filename));
    return this.service.registrarAdjunto(id, file, hash, getHiringAccess(req));
  }

  @Delete(':id/estudio-previo/documentos/:documentoId')
  @Puede('editar', '3.1')
  @ApiOperation({
    summary: 'Retirar un documento del estudio previo',
    description:
      'Queda la traza de que se cargó y de que se retiró, con quién y cuándo. El archivo en disco se conserva: el expediente debe poder probar qué se entregó.',
  })
  retirarAdjunto(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentoId: string,
    @Req() req: any,
  ) {
    return this.service.retirarAdjunto(id, documentoId, getHiringAccess(req));
  }

  @Put(':id/estudio-previo/documentos/:documentoId')
  @Puede('editar', '3.1')
  @UseInterceptors(
    FileInterceptor('file', {
      defParamCharset: NOMBRE_EN_UTF8,
      storage: diskStorage({
        destination: STORAGE_PATH,
        filename: (_req, file, cb) =>
          cb(null, `${randomBytes(16).toString('hex')}${extname(file.originalname)}`),
      }),
      limits: { fileSize: MAX_BYTES_ADJUNTO },
      fileFilter: (_req, file, cb) =>
        MIME_PERMITIDOS.includes(file.mimetype)
          ? cb(null, true)
          : cb(new BadRequestException('Solo se admiten archivos PDF, Word o Excel'), false),
    }),
  )
  @ApiOperation({
    summary: 'Reemplazar un documento del estudio previo',
    description:
      'Retira el documento y adjunta el nuevo en una sola operación. Queda una traza de REEMPLAZAR con el documento anterior y el nuevo enlazados, en vez de un ANULAR y un ADJUNTAR sueltos.',
  })
  async reemplazarAdjunto(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentoId: string,
    @UploadedFile() file: any,
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('Adjunta el archivo: no llegó ninguno');
    const hash = await sha256Archivo(join(STORAGE_PATH, file.filename));
    return this.service.reemplazarAdjunto(id, documentoId, file, hash, getHiringAccess(req));
  }

  // ---------------------------------------------- lista de chequeo (3.1) ---
  //
  // Los documentos de la lista —el estudio previo firmado y lo que lo acompaña
  // al radicar— van por la ruta de documentos de la actividad, como los de
  // cualquier otra (EFDS-2066). Aquí queda solo el radicado, que no es un
  // documento.

  @Get(':id/estudio-previo/radicado')
  @Puede('ver', '3.1')
  @ApiOperation({
    summary: 'Radicado de Active Document con el que se remitió el paquete',
  })
  radicado(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.radicado(id);
  }

  @Post(':id/estudio-previo/radicado')
  @Puede('editar', '3.1')
  @ApiOperation({
    summary: 'Anotar el radicado de Active Document con el que se remitió el paquete',
    description:
      'Sin integración con el aplicativo: lo transcribe quien radicó. Opcional, porque el procedimiento admite remitir por correo o por carpeta compartida, vías que no generan consecutivo; mandarlo vacío lo borra.',
  })
  anotarRadicado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnotarRadicadoDto,
    @Req() req: any,
  ) {
    return this.service.anotarRadicadoDeLaRadicacion(
      id,
      dto.radicado ?? null,
      getHiringAccess(req),
    );
  }
}
