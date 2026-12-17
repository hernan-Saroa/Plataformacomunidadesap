import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { getHiringAccess } from '../../auth/hiring-access';
import { Permisos } from '../../auth/permisos.decorator';
import { PermisosGuard } from '../../auth/permisos.guard';
import { Puede } from '../../auth/puede.guard';
import { GuardarConfiguracionTramiteDto } from './dto';
import { TramitesCadenaService } from './tramites-cadena.service';

/** Configuración › Trámites: las cadenas y los puestos de modificaciones, liquidación y cierre (157). */
@ApiTags('Configuración de etapas')
@Controller('configuracion/tramites')
export class TramitesCadenaController {
  constructor(private readonly service: TramitesCadenaService) {}

  @Get()
  @Puede('ver', undefined, { oPermiso: 'contratacion.config.manage' })
  @ApiOperation({ summary: 'Qué cadena revisa, cuál da el visto bueno y qué puesto elabora en cada trámite' })
  configuracion() {
    return this.service.configuracion();
  }

  @Put(':tramite')
  @UseGuards(PermisosGuard)
  @Permisos('contratacion.config.manage')
  @ApiOperation({
    summary: 'Cambiar las cadenas o el puesto que elabora de un trámite',
    description: 'Las rondas abiertas siguen con la cadena con que se abrieron; los trámites ya asignados conservan sus puestos.',
  })
  guardar(@Param('tramite') tramite: string, @Body() dto: GuardarConfiguracionTramiteDto, @Req() req: any) {
    return this.service.guardar(tramite.toUpperCase(), dto, getHiringAccess(req));
  }
}
