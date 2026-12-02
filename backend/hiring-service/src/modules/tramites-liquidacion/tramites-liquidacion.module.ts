import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ENTIDADES_TRAMITE_LIQUIDACION } from '../../entities/tramite-liquidacion.entity';
import { CierreDefinitivoModule } from '../cierre-definitivo/cierre-definitivo.module';
import { LiquidacionModule } from '../liquidacion/liquidacion.module';
import { TramitesLiquidacionController } from './tramites-liquidacion.controller';
import { TramitesLiquidacionService } from './tramites-liquidacion.service';
import { AvisoAlSupervisorService } from './aviso-al-supervisor.service';
import { TramitesCadenaModule } from '../tramites-cadena/tramites-cadena.module';

/** La liquidación y el cierre del contrato como trámite, dentro del proceso (151). */
@Module({
  imports: [TypeOrmModule.forFeature(ENTIDADES_TRAMITE_LIQUIDACION), LiquidacionModule, CierreDefinitivoModule, TramitesCadenaModule],
  controllers: [TramitesLiquidacionController],
  providers: [TramitesLiquidacionService, AvisoAlSupervisorService],
})
export class TramitesLiquidacionModule {}
