import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ENTIDADES_TRAMITE_CADENA } from '../../entities/tramite-cadena.entity';
import { TramitesCadenaController } from './tramites-cadena.controller';
import { TramitesCadenaService } from './tramites-cadena.service';

/**
 * Las cadenas de aprobación en los trámites de modificación, liquidación y
 * cierre (157). Lo importan los dos módulos de trámites.
 */
@Module({
  imports: [TypeOrmModule.forFeature(ENTIDADES_TRAMITE_CADENA)],
  controllers: [TramitesCadenaController],
  providers: [TramitesCadenaService],
  exports: [TramitesCadenaService],
})
export class TramitesCadenaModule {}
