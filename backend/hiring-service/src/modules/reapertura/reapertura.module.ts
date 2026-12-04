import { Module } from '@nestjs/common';

import { AdjudicacionModule } from '../adjudicacion/adjudicacion.module';
import { CadenaAprobacionModule } from '../cadena-aprobacion/cadena-aprobacion.module';
import { ReaperturaController } from './reapertura.controller';
import { ReaperturaService } from './reapertura.service';

/** Reabrir actividades ya cerradas (153). */
@Module({
  imports: [CadenaAprobacionModule, AdjudicacionModule],
  controllers: [ReaperturaController],
  providers: [ReaperturaService],
})
export class ReaperturaModule {}
