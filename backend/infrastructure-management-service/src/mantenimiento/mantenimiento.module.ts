import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SolicitudMantenimiento } from './mantenimiento.entity.js';
import { MantenimientoService } from './mantenimiento.service.js';
import { MantenimientoController } from './mantenimiento.controller.js';
import { Sede } from '../sedes/sede.entity.js';
import { CatalogoItem } from './catalogo-item.entity.js';
import { SolicitudEvidencia } from './solicitud-evidencia.entity.js';
import { SolicitudValoracion } from './solicitud-valoracion.entity.js';
import { SolicitudValoracionInsumo } from './solicitud-valoracion-insumo.entity.js';
import { SolicitudEjecucionTerritorial } from './solicitud-ejecucion-territorial.entity.js';
import { MantenimientoHistorico } from './mantenimiento-historico.entity.js';
import { PlanMantenimientoPreventivo } from './plan-preventivo.entity.js';
import { StorageService } from './storage.service.js';
import { NotificationClientService } from '../common/notification-client.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SolicitudMantenimiento,
      Sede,
      CatalogoItem,
      SolicitudEvidencia,
      SolicitudValoracion,
      SolicitudValoracionInsumo,
      SolicitudEjecucionTerritorial,
      MantenimientoHistorico,
      PlanMantenimientoPreventivo,
    ]),
  ],
  controllers: [MantenimientoController],
  providers: [MantenimientoService, StorageService, NotificationClientService],
  exports: [MantenimientoService, StorageService, NotificationClientService, TypeOrmModule],
})
export class MantenimientoModule {}
