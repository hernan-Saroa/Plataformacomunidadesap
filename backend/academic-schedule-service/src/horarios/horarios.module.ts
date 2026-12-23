import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HorariosController } from './horarios.controller.js';
import { HorariosService } from './horarios.service.js';
import { FranjaHorariaEntity } from './franja-horaria.entity.js';
import { GrupoEntity } from '../grupos/grupo.entity.js';
import { AsignacionesModule } from '../asignaciones/asignaciones.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([FranjaHorariaEntity, GrupoEntity]), AsignacionesModule],
  controllers: [HorariosController],
  providers: [HorariosService],
})
export class HorariosModule {}
