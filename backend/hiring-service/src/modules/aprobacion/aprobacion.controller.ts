import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { getHiringAccess } from '../../auth/hiring-access';
import { Puede } from '../../auth/puede.guard';

import { AprobacionService } from './aprobacion.service';
import { AbrirCorreccionDto, DecidirAprobacionDto } from './dto/aprobacion.dto';

/**
 * El trámite de aprobación de una actividad (EFDS-1183).
 *
 * Un solo controlador para las 63 actividades en vez de un endpoint por panel:
 * el numeral viaja en la ruta y la regla configurada dice quién aprueba. Es lo
 * que permite que el área marque una actividad nueva sin que haya que escribir
 * nada.
 */
@ApiTags('Transversal · Aprobación de actividades')
@Controller('procesos/:id/actividades/:numeral')
export class AprobacionController {
  constructor(private readonly service: AprobacionService) {}

  @Get('aprobadores')
  @Puede('ver', { param: 'numeral' })
  @ApiOperation({
    summary: 'Quién aprueba esta actividad',
    description:
      'Null si no requiere aprobación. La pantalla lo usa para nombrar el botón del registro: donde alguien revisa, registrar envía a aprobación.',
  })
  async aprobadores(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Req() req: any,
  ) {
    const acceso = getHiringAccess(req);
    return this.service.estadoDeAprobacion(procesoId, numeral, acceso);
  }

  @Post('enviar-aprobacion')
  @Puede('editar', { param: 'numeral' })
  @ApiOperation({ summary: 'Enviar la actividad a aprobación' })
  enviar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Req() req: any,
  ) {
    return this.service.enviar(procesoId, numeral, getHiringAccess(req));
  }

  @Post('retirar-aprobacion')
  // Con «aprobar» también: la 5.6.1 la hace el abogado con ese permiso (113).
  // No abre nada a nadie: el servicio exige que sea quien la envió.
  @Puede(['editar', 'aprobar'], { param: 'numeral' })
  @ApiOperation({
    summary: 'Retirar la actividad de aprobación',
    description: 'Solo quien la envió, para poder corregirla mientras nadie la ha resuelto.',
  })
  retirar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Req() req: any,
  ) {
    return this.service.retirar(procesoId, numeral, getHiringAccess(req));
  }

  /*
   * Aprobar y devolver no llevan `@Permisos`: quién puede hacerlo lo dice la
   * regla configurada para esa actividad, no un permiso fijo del módulo. El
   * servicio lo comprueba contra los roles y personas de la configuración.
   */
  @Post('aprobar')
  @ApiOperation({ summary: 'Aprobar la actividad' })
  aprobar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Body() dto: DecidirAprobacionDto,
    @Req() req: any,
  ) {
    return this.service.aprobar(
      procesoId,
      numeral,
      dto.observaciones,
      getHiringAccess(req),
      dto.firma,
    );
  }

  @Post('correccion')
  @ApiOperation({
    summary: 'Empezar a corregir lo enviado mientras se revisa',
    description:
      'Solo el escalón que está revisando, si su cadena le deja corregir (149). La nota dice qué se va a corregir y le llega a quien envió; los cambios que siguen quedan anotados en ella. Si ya tenía una abierta, se le cambia la nota.',
  })
  abrirCorreccion(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Body() dto: AbrirCorreccionDto,
    @Req() req: any,
  ) {
    return this.service.abrirCorreccion(procesoId, numeral, dto.nota, getHiringAccess(req));
  }

  @Post('devolver')
  @ApiOperation({
    summary: 'Devolver la actividad con observaciones',
    description: 'Las observaciones son obligatorias: sin ellas nadie sabe qué corregir.',
  })
  devolver(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Body() dto: DecidirAprobacionDto,
    @Req() req: any,
  ) {
    return this.service.devolver(
      procesoId,
      numeral,
      dto.observaciones ?? '',
      getHiringAccess(req),
      dto.devolverA ?? null,
    );
  }

  @Post('negar')
  @ApiOperation({
    summary: 'Negar la actividad',
    description:
      'Solo en los escalones configurados para negar. Termina el proceso, como la negación del estudio previo; el motivo es obligatorio.',
  })
  negar(
    @Param('id', ParseUUIDPipe) procesoId: string,
    @Param('numeral') numeral: string,
    @Body() dto: DecidirAprobacionDto,
    @Req() req: any,
  ) {
    return this.service.negar(procesoId, numeral, dto.observaciones ?? '', getHiringAccess(req));
  }
}
