import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { EscalaViaticoEntity } from '../../entities/liquidation/escala-viatico.entity';
import { TarifaInvestigadorEntity } from '../../entities/liquidation/tarifa-investigador.entity';
import { LiquidationParamEntity } from '../../entities/liquidation/liquidation-param.entity';
import { AuthSystemSettingEntity } from '../../entities/auth-system-setting.entity';
import { TarifaTransporteTerminalEntity } from '../../entities/liquidation/tarifa-transporte-terminal.entity';
import {
  CreateTarifaTransporteTerminalDto,
  UpdateTarifaTransporteTerminalDto,
} from '../../dto/liquidation/tarifa-transporte-terminal.dto';
import { Optional } from '@nestjs/common';
import { NotificationClientService } from '../../common/notification-client.service';
import {
  CreateEscalaViaticoDto,
  UpdateEscalaViaticoDto,
} from '../../dto/liquidation/escala-viatico.dto';
import {
  CreateTarifaInvestigadorDto,
  UpdateTarifaInvestigadorDto,
} from '../../dto/liquidation/tarifa-investigador.dto';
import { UpdateLiquidationParamsDto } from '../../dto/liquidation/liquidation-params.dto';
import { LiquidationService } from './liquidation.service';

@Injectable()
export class LiquidationConfigService implements OnModuleInit {
  private readonly logger = new Logger(LiquidationConfigService.name);

  constructor(
    @InjectRepository(EscalaViaticoEntity)
    private readonly escalaRepo: Repository<EscalaViaticoEntity>,
    @InjectRepository(TarifaInvestigadorEntity)
    private readonly investigadorRepo: Repository<TarifaInvestigadorEntity>,
    @InjectRepository(TarifaTransporteTerminalEntity)
    private readonly terminalRepo: Repository<TarifaTransporteTerminalEntity>,
    @InjectRepository(LiquidationParamEntity)
    private readonly paramRepo: Repository<LiquidationParamEntity>,
    private readonly dataSource: DataSource,
    private readonly liquidationService: LiquidationService,
    @Optional()
    @InjectRepository(AuthSystemSettingEntity)
    private readonly authSettingRepo?: Repository<AuthSystemSettingEntity>,
    @Optional()
    private readonly notificationClient?: NotificationClientService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined) {
      return;
    }
    await this.asegurarColumnasVigenciaYAuditoriaEscalas().catch((err) =>
      this.logger.warn(
        `[onModuleInit] No se pudieron asegurar columnas de vigencia/auditoría en escalas_viaticos: ${err?.message}`,
      ),
    );
  }

  private async asegurarColumnasVigenciaYAuditoriaEscalas(): Promise<void> {
    if (typeof this.dataSource?.query !== 'function') {
      return;
    }
    await this.dataSource.query(`
      ALTER TABLE travel_expenses.escalas_viaticos
        ADD COLUMN IF NOT EXISTS vigencia_desde DATE NULL,
        ADD COLUMN IF NOT EXISTS vigencia_hasta DATE NULL,
        ADD COLUMN IF NOT EXISTS creado_por VARCHAR(150) NULL,
        ADD COLUMN IF NOT EXISTS actualizado_por VARCHAR(150) NULL,
        ADD COLUMN IF NOT EXISTS actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      UPDATE travel_expenses.escalas_viaticos
      SET
        vigencia_desde = COALESCE(vigencia_desde, make_date(ano_vigencia, 1, 1)),
        vigencia_hasta = COALESCE(vigencia_hasta, make_date(ano_vigencia, 12, 31)),
        creado_por = COALESCE(creado_por, 'Sistema'),
        actualizado_en = COALESCE(actualizado_en, creado_en, CURRENT_TIMESTAMP)
      WHERE vigencia_desde IS NULL
         OR creado_por IS NULL
         OR actualizado_en IS NULL;

      CREATE INDEX IF NOT EXISTS idx_escalas_vigencia_fechas
        ON travel_expenses.escalas_viaticos (vigencia_desde, vigencia_hasta);

      CREATE TABLE IF NOT EXISTS travel_expenses.escalas_viaticos_auditoria (
        id SERIAL PRIMARY KEY,
        escala_id INT NOT NULL REFERENCES travel_expenses.escalas_viaticos(id) ON DELETE CASCADE,
        accion VARCHAR(30) NOT NULL,
        usuario_modificador VARCHAR(150) NOT NULL,
        fecha_cambio TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        datos_anteriores JSONB NULL,
        datos_nuevos JSONB NULL,
        descripcion TEXT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_escalas_auditoria_escala_fecha
        ON travel_expenses.escalas_viaticos_auditoria (escala_id, fecha_cambio DESC);
    `);
  }

  private notificarCambioParametro(params: {
    tipoConfiguracion: string;
    operacion: string;
    descripcionAjuste: string;
    detalle?: Record<string, any>;
    usuarioModificador?: string;
  }) {
    if (!this.notificationClient) return;
    this.notificationClient
      .notifyTravelExpensesConfigChange({
        ...params,
        usuarioModificador: params.usuarioModificador || 'Administrador del Sistema',
      })
      .catch(() => {
        // Silencioso ante contingencia
      });
  }

  // ==================== ESCALAS ====================

  private normalizarFechaEscala(valor?: string | Date | null): string | null {
    if (valor === undefined || valor === null || valor === '') return null;
    if (valor instanceof Date) {
      if (Number.isNaN(valor.getTime())) return null;
      return valor.toISOString().slice(0, 10);
    }
    const str = String(valor).trim();
    if (!str) return null;
    const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : null;
  }

  private resolverVentanaVigencia(escala: {
    anoVigencia: number;
    vigenciaDesde?: string | Date | null;
    vigenciaHasta?: string | Date | null;
  }): { desde: string; hasta: string } {
    const desde =
      this.normalizarFechaEscala(escala.vigenciaDesde) ||
      `${escala.anoVigencia}-01-01`;
    const hasta =
      this.normalizarFechaEscala(escala.vigenciaHasta) ||
      (escala.vigenciaDesde ? '9999-12-31' : `${escala.anoVigencia}-12-31`);
    return { desde, hasta };
  }

  private validarEscalaYSolapamiento(
    candidata: {
      id?: number;
      anoVigencia: number;
      vigenciaDesde: string | null;
      vigenciaHasta: string | null;
      rangoMinimo: number;
      rangoMaximo: number;
    },
    activas: EscalaViaticoEntity[],
  ): void {
    const min = Number(candidata.rangoMinimo);
    const max = Number(candidata.rangoMaximo);
    if (max < min) {
      throw new BadRequestException(
        'El rango máximo salarial no puede ser menor al rango mínimo.',
      );
    }

    if (
      candidata.vigenciaDesde &&
      candidata.vigenciaHasta &&
      candidata.vigenciaHasta < candidata.vigenciaDesde
    ) {
      throw new BadRequestException(
        'La fecha de vigencia hasta no puede ser anterior a la fecha de vigencia desde.',
      );
    }

    const ventanaNueva = this.resolverVentanaVigencia(candidata);
    for (const otra of activas) {
      if (candidata.id !== undefined && otra.id === candidata.id) continue;

      const otraMin = Number(otra.rangoMinimo);
      const otraMax = Number(otra.rangoMaximo);
      const rangosSolapan = min <= otraMax && max >= otraMin;
      if (!rangosSolapan) continue;

      const ventanaOtra = this.resolverVentanaVigencia(otra);
      const fechasSolapan =
        ventanaNueva.desde <= ventanaOtra.hasta &&
        ventanaOtra.desde <= ventanaNueva.hasta;

      if (fechasSolapan) {
        const textoVigenciaOtra = `${ventanaOtra.desde} a ${otra.vigenciaHasta ? ventanaOtra.hasta : 'Indefinida'}`;
        throw new BadRequestException(
          `Ya existe una escala activa (${otra.decretoVigente}, vigencia ${textoVigenciaOtra}) cuyo rango salarial ($${otraMin} - $${otraMax}) se solapa con las fechas ingresadas.`,
        );
      }
    }
  }

  private snapshotEscala(e: EscalaViaticoEntity): Record<string, any> {
    return {
      id: e.id,
      decretoVigente: e.decretoVigente,
      anoVigencia: e.anoVigencia,
      vigenciaDesde: this.normalizarFechaEscala(e.vigenciaDesde),
      vigenciaHasta: this.normalizarFechaEscala(e.vigenciaHasta),
      rangoMinimo: Number(e.rangoMinimo),
      rangoMaximo: Number(e.rangoMaximo),
      tarifaDiaria: Number(e.tarifaDiaria),
      activo: e.activo,
    };
  }

  private async registrarAuditoriaEscala(params: {
    escalaId: number;
    accion: 'CREACION' | 'ACTUALIZACION' | 'ELIMINACION';
    usuarioModificador: string;
    datosAnteriores?: Record<string, any> | null;
    datosNuevos?: Record<string, any> | null;
    descripcion?: string;
  }): Promise<void> {
    if (typeof this.dataSource?.query !== 'function') return;
    try {
      await this.dataSource.query(
        `INSERT INTO travel_expenses.escalas_viaticos_auditoria
          (escala_id, accion, usuario_modificador, fecha_cambio, datos_anteriores, datos_nuevos, descripcion)
         VALUES ($1, $2, $3, NOW(), $4::jsonb, $5::jsonb, $6)`,
        [
          params.escalaId,
          params.accion,
          params.usuarioModificador,
          params.datosAnteriores ? JSON.stringify(params.datosAnteriores) : null,
          params.datosNuevos ? JSON.stringify(params.datosNuevos) : null,
          params.descripcion || null,
        ],
      );
    } catch (err: any) {
      this.logger.warn(
        `[registrarAuditoriaEscala] No se pudo registrar auditoría para escala #${params.escalaId}: ${err?.message}`,
      );
    }
  }

  async obtenerAuditoriaEscalas(escalaId?: number): Promise<any[]> {
    if (typeof this.dataSource?.query !== 'function') return [];
    const params: any[] = [];
    const whereClause = escalaId ? 'WHERE a.escala_id = $1' : '';
    if (escalaId) params.push(escalaId);

    const rows: any[] = await this.dataSource.query(
      `SELECT
          a.id,
          a.escala_id AS "escalaId",
          a.accion,
          a.usuario_modificador AS "usuarioModificador",
          a.fecha_cambio AS "fechaCambio",
          a.datos_anteriores AS "datosAnteriores",
          a.datos_nuevos AS "datosNuevos",
          a.descripcion,
          e.decreto_vigente AS "decretoVigente",
          e.ano_vigencia AS "anoVigencia"
       FROM travel_expenses.escalas_viaticos_auditoria a
       LEFT JOIN travel_expenses.escalas_viaticos e ON e.id = a.escala_id
       ${whereClause}
       ORDER BY a.fecha_cambio DESC, a.id DESC
       LIMIT 100`,
      params,
    );
    return rows || [];
  }

  async obtenerEscalas(): Promise<EscalaViaticoEntity[]> {
    return this.escalaRepo.find({
      where: { activo: true },
      order: { anoVigencia: 'DESC', vigenciaDesde: 'DESC', rangoMinimo: 'ASC' },
    });
  }

  async obtenerEscalaPorId(id: number): Promise<EscalaViaticoEntity | null> {
    return this.escalaRepo.findOne({ where: { id } });
  }

  async crearEscala(
    dto: CreateEscalaViaticoDto,
    usuarioModificador?: string,
  ): Promise<EscalaViaticoEntity> {
    const usuario = usuarioModificador || 'Administrador del Sistema';
    const vigenciaDesde =
      dto.vigenciaDesde !== undefined
        ? this.normalizarFechaEscala(dto.vigenciaDesde)
        : `${dto.anoVigencia}-01-01`;
    const vigenciaHasta =
      dto.vigenciaHasta !== undefined
        ? this.normalizarFechaEscala(dto.vigenciaHasta)
        : `${dto.anoVigencia}-12-31`;

    const activas = (await this.escalaRepo.find({ where: { activo: true } })) || [];
    this.validarEscalaYSolapamiento(
      {
        anoVigencia: dto.anoVigencia,
        vigenciaDesde,
        vigenciaHasta,
        rangoMinimo: dto.rangoMinimo,
        rangoMaximo: dto.rangoMaximo,
      },
      activas,
    );

    const ahora = new Date();
    const entity = this.escalaRepo.create({
      ...dto,
      vigenciaDesde,
      vigenciaHasta,
      activo: true,
      creadoPor: usuario,
      actualizadoPor: usuario,
      actualizadoEn: ahora,
    });
    const guardada = await this.escalaRepo.save(entity);
    await this.liquidationService?.invalidarCache?.();

    const etiquetaVigencia = `${vigenciaDesde || 'Inicio'} a ${vigenciaHasta || 'Indefinida'}`;
    const descripcion = `Se configuró una nueva escala de viáticos (${guardada.decretoVigente}, vigencia ${etiquetaVigencia}). Rango: $${guardada.rangoMinimo} - $${guardada.rangoMaximo}, Tarifa diaria: $${guardada.tarifaDiaria}. Modificado por: ${usuario}.`;

    await this.registrarAuditoriaEscala({
      escalaId: guardada.id,
      accion: 'CREACION',
      usuarioModificador: usuario,
      datosAnteriores: null,
      datosNuevos: this.snapshotEscala(guardada),
      descripcion,
    });

    this.notificarCambioParametro({
      tipoConfiguracion: 'Escala de Viáticos (Decreto 314)',
      operacion: 'Creación de Escala',
      descripcionAjuste: descripcion,
      detalle: {
        id: guardada.id,
        decretoVigente: guardada.decretoVigente,
        anoVigencia: guardada.anoVigencia,
        vigenciaDesde: guardada.vigenciaDesde,
        vigenciaHasta: guardada.vigenciaHasta,
        rangoMinimo: guardada.rangoMinimo,
        rangoMaximo: guardada.rangoMaximo,
        tarifaDiaria: guardada.tarifaDiaria,
        modificadoPor: usuario,
      },
      usuarioModificador: usuario,
    });

    return guardada;
  }

  async actualizarEscala(
    id: number,
    dto: UpdateEscalaViaticoDto,
    usuarioModificador?: string,
  ): Promise<EscalaViaticoEntity> {
    const entity = await this.escalaRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`Escala con id ${id} no encontrada`);
    }

    const usuario = usuarioModificador || 'Administrador del Sistema';
    const datosAnteriores = this.snapshotEscala(entity);

    const nuevoAno = dto.anoVigencia ?? entity.anoVigencia;
    const nuevaVigenciaDesde =
      dto.vigenciaDesde !== undefined
        ? this.normalizarFechaEscala(dto.vigenciaDesde)
        : this.normalizarFechaEscala(entity.vigenciaDesde);
    const nuevaVigenciaHasta =
      dto.vigenciaHasta !== undefined
        ? this.normalizarFechaEscala(dto.vigenciaHasta)
        : this.normalizarFechaEscala(entity.vigenciaHasta);
    const nuevoMin = dto.rangoMinimo ?? Number(entity.rangoMinimo);
    const nuevoMax = dto.rangoMaximo ?? Number(entity.rangoMaximo);

    const activas = (await this.escalaRepo.find({ where: { activo: true } })) || [];
    this.validarEscalaYSolapamiento(
      {
        id,
        anoVigencia: nuevoAno,
        vigenciaDesde: nuevaVigenciaDesde,
        vigenciaHasta: nuevaVigenciaHasta,
        rangoMinimo: nuevoMin,
        rangoMaximo: nuevoMax,
      },
      activas,
    );

    Object.assign(entity, dto, {
      vigenciaDesde: nuevaVigenciaDesde,
      vigenciaHasta: nuevaVigenciaHasta,
      actualizadoPor: usuario,
      actualizadoEn: new Date(),
    });
    const guardada = await this.escalaRepo.save(entity);
    await this.liquidationService?.invalidarCache?.();

    const etiquetaVigencia = `${nuevaVigenciaDesde || `${guardada.anoVigencia}-01-01`} a ${nuevaVigenciaHasta || 'Indefinida'}`;
    const descripcion = `Se actualizó la escala de viáticos ID #${id} (${guardada.decretoVigente}, vigencia ${etiquetaVigencia}). Tarifa diaria: $${datosAnteriores.tarifaDiaria} → $${guardada.tarifaDiaria}, Rango: $${guardada.rangoMinimo} - $${guardada.rangoMaximo}. Modificado por: ${usuario}.`;

    await this.registrarAuditoriaEscala({
      escalaId: id,
      accion: 'ACTUALIZACION',
      usuarioModificador: usuario,
      datosAnteriores,
      datosNuevos: this.snapshotEscala(guardada),
      descripcion,
    });

    this.notificarCambioParametro({
      tipoConfiguracion: 'Escala de Viáticos (Decreto 314)',
      operacion: 'Actualización de Escala',
      descripcionAjuste: descripcion,
      detalle: {
        id,
        decretoVigente: guardada.decretoVigente,
        anoVigencia: guardada.anoVigencia,
        vigenciaDesde: guardada.vigenciaDesde,
        vigenciaHasta: guardada.vigenciaHasta,
        rangoMinimo: guardada.rangoMinimo,
        rangoMaximo: guardada.rangoMaximo,
        tarifaAnterior: datosAnteriores.tarifaDiaria,
        tarifaDiaria: guardada.tarifaDiaria,
        modificadoPor: usuario,
        activo: guardada.activo,
      },
      usuarioModificador: usuario,
    });

    return guardada;
  }

  async eliminarEscala(
    id: number,
    usuarioModificador?: string,
  ): Promise<{ message: string }> {
    const entity = await this.escalaRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`Escala con id ${id} no encontrada`);
    }
    const usuario = usuarioModificador || 'Administrador del Sistema';
    const datosAnteriores = this.snapshotEscala(entity);

    entity.activo = false;
    entity.actualizadoPor = usuario;
    entity.actualizadoEn = new Date();
    await this.escalaRepo.save(entity);
    await this.liquidationService?.invalidarCache?.();

    const descripcion = `Se desactivó la escala de viáticos ID #${id} (${entity.decretoVigente}, año ${entity.anoVigencia}). Modificado por: ${usuario}.`;
    await this.registrarAuditoriaEscala({
      escalaId: id,
      accion: 'ELIMINACION',
      usuarioModificador: usuario,
      datosAnteriores,
      datosNuevos: { ...datosAnteriores, activo: false },
      descripcion,
    });

    this.notificarCambioParametro({
      tipoConfiguracion: 'Escala de Viáticos (Decreto 314)',
      operacion: 'Desactivación/Eliminación de Escala',
      descripcionAjuste: descripcion,
      detalle: {
        id,
        decretoVigente: entity.decretoVigente,
        anoVigencia: entity.anoVigencia,
        modificadoPor: usuario,
        activo: false,
      },
      usuarioModificador: usuario,
    });

    return { message: 'Escala eliminada correctamente' };
  }

  // ==================== TARIFAS INVESTIGADOR ====================

  async obtenerTarifasInvestigadores(): Promise<TarifaInvestigadorEntity[]> {
    return this.investigadorRepo.find({
      where: { activo: true },
      order: { categoriaInvestigador: 'ASC' },
    });
  }

  async obtenerTarifaInvestigadorPorId(
    id: number,
  ): Promise<TarifaInvestigadorEntity | null> {
    return this.investigadorRepo.findOne({ where: { id } });
  }

  async crearTarifaInvestigador(
    dto: CreateTarifaInvestigadorDto,
    usuarioModificador?: string,
  ): Promise<TarifaInvestigadorEntity> {
    const existente = await this.investigadorRepo.findOne({
      where: {
        categoriaInvestigador: dto.categoriaInvestigador.toUpperCase(),
        activo: true,
      },
    });
    if (existente) {
      throw new BadRequestException(
        `Ya existe una tarifa activa para la categoría ${dto.categoriaInvestigador}.`,
      );
    }

    const entity = this.investigadorRepo.create({
      categoriaInvestigador: dto.categoriaInvestigador.toUpperCase(),
      tarifaDiaria: dto.tarifaDiaria,
      activo: true,
    });
    const guardada = await this.investigadorRepo.save(entity);

    this.notificarCambioParametro({
      tipoConfiguracion: 'Tarifas de Investigador',
      operacion: 'Creación de Tarifa',
      descripcionAjuste: `Se configuró la tarifa para investigadores de categoría [${guardada.categoriaInvestigador}] con valor diario de $${guardada.tarifaDiaria}.`,
      detalle: {
        id: guardada.id,
        categoriaInvestigador: guardada.categoriaInvestigador,
        tarifaDiaria: guardada.tarifaDiaria,
      },
      usuarioModificador,
    });

    return guardada;
  }

  async actualizarTarifaInvestigador(
    id: number,
    dto: UpdateTarifaInvestigadorDto,
    usuarioModificador?: string,
  ): Promise<TarifaInvestigadorEntity> {
    const entity = await this.investigadorRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(
        `Tarifa de investigador con id ${id} no encontrada`,
      );
    }

    if (dto.categoriaInvestigador) {
      const existe = await this.investigadorRepo.findOne({
        where: {
          categoriaInvestigador: dto.categoriaInvestigador.toUpperCase(),
          activo: true,
        },
      });
      if (existe && existe.id !== id) {
        throw new BadRequestException(
          `Ya existe una tarifa activa para la categoría ${dto.categoriaInvestigador}.`,
        );
      }
      entity.categoriaInvestigador = dto.categoriaInvestigador.toUpperCase();
    }

    if (dto.tarifaDiaria !== undefined) {
      entity.tarifaDiaria = dto.tarifaDiaria;
    }

    const guardada = await this.investigadorRepo.save(entity);

    this.notificarCambioParametro({
      tipoConfiguracion: 'Tarifas de Investigador',
      operacion: 'Actualización de Tarifa',
      descripcionAjuste: `Se actualizó la tarifa diaria para investigadores de categoría [${guardada.categoriaInvestigador}] a $${guardada.tarifaDiaria}.`,
      detalle: {
        id,
        categoriaInvestigador: guardada.categoriaInvestigador,
        tarifaDiaria: guardada.tarifaDiaria,
        activo: guardada.activo,
      },
      usuarioModificador,
    });

    return guardada;
  }

  async eliminarTarifaInvestigador(
    id: number,
    usuarioModificador?: string,
  ): Promise<{ message: string }> {
    const entity = await this.investigadorRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(
        `Tarifa de investigador con id ${id} no encontrada`,
      );
    }
    entity.activo = false;
    await this.investigadorRepo.save(entity);

    this.notificarCambioParametro({
      tipoConfiguracion: 'Tarifas de Investigador',
      operacion: 'Desactivación/Eliminación de Tarifa',
      descripcionAjuste: `Se desactivó la tarifa para investigadores de categoría [${entity.categoriaInvestigador}].`,
      detalle: {
        id,
        categoriaInvestigador: entity.categoriaInvestigador,
        activo: false,
      },
      usuarioModificador,
    });

    return { message: 'Tarifa de investigador eliminada correctamente' };
  }

  // ==================== EXCEPCIONES REGIONALES ====================

  async obtenerCatalogoDepartamentos(): Promise<string[]> {
    return [
      'Amazonas',
      'Antioquia',
      'Arauca',
      'Atlántico',
      'Bolívar',
      'Boyacá',
      'Caldas',
      'Caquetá',
      'Casanare',
      'Cauca',
      'Cesar',
      'Chocó',
      'Córdoba',
      'Cundinamarca',
      'Guainía',
      'Guaviare',
      'Huila',
      'La Guajira',
      'Magdalena',
      'Meta',
      'Nariño',
      'Norte de Santander',
      'Putumayo',
      'Quindío',
      'Risaralda',
      'San Andrés y Providencia',
      'Santander',
      'Sucre',
      'Tolima',
      'Valle del Cauca',
      'Vaupés',
      'Vichada',
    ];
  }

  // ==================== PARÁMETROS GLOBALES ====================

  async obtenerParametros(): Promise<LiquidationParamEntity[]> {
    const list = (
      await this.paramRepo.find({
        order: { clave: 'ASC' },
      })
    ).filter((p) => p.clave !== 'SMMLV_2026');

    let smmlvNum = 1423500;
    if (this.authSettingRepo) {
      try {
        const authSetting = await this.authSettingRepo.findOne({
          where: { key: 'SALARIO_MINIMO_MENSUAL' },
        });
        if (authSetting && authSetting.value) {
          try {
            if (authSetting.value.trim().startsWith('{')) {
              const parsed = JSON.parse(authSetting.value);
              smmlvNum = Number(parsed.salarioMinimo) || 1423500;
            } else {
              smmlvNum = Number(authSetting.value) || 1423500;
            }
          } catch {
            smmlvNum = Number(authSetting.value) || 1423500;
          }
        }
      } catch {
        // En contingencia continúa con valor por defecto
      }
    }

    const smmlvParam = new LiquidationParamEntity();
    smmlvParam.id = 0;
    smmlvParam.clave = 'SMMLV_2026';
    smmlvParam.valor = String(smmlvNum);
    smmlvParam.tipo = 'NUMBER';
    smmlvParam.descripcion =
      'Salario mínimo mensual legal vigente (Catálogo maestro Auth - Solo lectura)';
    smmlvParam.creadoEn = new Date();
    smmlvParam.actualizadoEn = new Date();

    const hasTarifaTerminal = list.some((p) => p.clave === 'TARIFA_TERMINAL_AEREO');
    const extraParams: LiquidationParamEntity[] = [];
    if (!hasTarifaTerminal) {
      const tarifaParam = new LiquidationParamEntity();
      tarifaParam.id = 0;
      tarifaParam.clave = 'TARIFA_TERMINAL_AEREO';
      tarifaParam.valor = '162634';
      tarifaParam.tipo = 'NUMBER';
      tarifaParam.descripcion =
        'Total transporte y desplazamientos terminales aéreos (Resolución de viáticos vigente)';
      tarifaParam.creadoEn = new Date();
      tarifaParam.actualizadoEn = new Date();
      extraParams.push(tarifaParam);
    }

    return [smmlvParam, ...extraParams, ...list];
  }

  async actualizarParametro(
    clave: string,
    valor: string,
  ): Promise<LiquidationParamEntity> {
    if (clave === 'SMMLV_2026') {
      throw new BadRequestException(
        'El parámetro SMMLV_2026 es de solo lectura y debe gestionarse desde Ajustes Generales de Auth.',
      );
    }
    let entity = await this.paramRepo.findOne({ where: { clave } });
    if (!entity) {
      entity = this.paramRepo.create({
        clave,
        valor,
        tipo: 'STRING',
        descripcion: null,
      });
    } else {
      entity.valor = valor;
    }
    return this.paramRepo.save(entity);
  }

  async actualizarParametrosLote(
    params: UpdateLiquidationParamsDto,
    usuarioModificador?: string,
  ): Promise<LiquidationParamEntity[]> {
    const resultados: LiquidationParamEntity[] = [];

    await this.dataSource.transaction(async (manager) => {
      if (params.factorContratista !== undefined) {
        const entity = await manager.findOne(LiquidationParamEntity, {
          where: { clave: 'FACTOR_CONTRATISTA' },
        });
        if (!entity) {
          const nuevo = manager.create(LiquidationParamEntity, {
            clave: 'FACTOR_CONTRATISTA',
            valor: String(params.factorContratista),
            tipo: 'NUMBER',
            descripcion: 'Factor de descuento para contratistas',
          });
          resultados.push(await manager.save(nuevo));
        } else {
          entity.valor = String(params.factorContratista);
          resultados.push(await manager.save(entity));
        }
      }
      if (params.factorSinPernocta !== undefined) {
        const entity = await manager.findOne(LiquidationParamEntity, {
          where: { clave: 'FACTOR_SIN_PERNOCTA' },
        });
        if (!entity) {
          const nuevo = manager.create(LiquidationParamEntity, {
            clave: 'FACTOR_SIN_PERNOCTA',
            valor: String(params.factorSinPernocta),
            tipo: 'NUMBER',
            descripcion: 'Factor aplicado cuando no hay pernocta',
          });
          resultados.push(await manager.save(nuevo));
        } else {
          entity.valor = String(params.factorSinPernocta);
          resultados.push(await manager.save(entity));
        }
      }
      if (params.cacheTtlMinutes !== undefined) {
        const entity = await manager.findOne(LiquidationParamEntity, {
          where: { clave: 'CACHE_TTL_MINUTES' },
        });
        if (!entity) {
          const nuevo = manager.create(LiquidationParamEntity, {
            clave: 'CACHE_TTL_MINUTES',
            valor: String(params.cacheTtlMinutes),
            tipo: 'NUMBER',
            descripcion: 'Tiempo de vida del caché en memoria',
          });
          resultados.push(await manager.save(nuevo));
        } else {
          entity.valor = String(params.cacheTtlMinutes);
          resultados.push(await manager.save(entity));
        }
      }
      if (params.tarifaTerminalAereo !== undefined) {
        const entity = await manager.findOne(LiquidationParamEntity, {
          where: { clave: 'TARIFA_TERMINAL_AEREO' },
        });
        if (!entity) {
          const nuevo = manager.create(LiquidationParamEntity, {
            clave: 'TARIFA_TERMINAL_AEREO',
            valor: String(params.tarifaTerminalAereo),
            tipo: 'NUMBER',
            descripcion:
              'Total transporte y desplazamientos terminales aéreos (Resolución de viáticos vigente)',
          });
          resultados.push(await manager.save(nuevo));
        } else {
          entity.valor = String(params.tarifaTerminalAereo);
          resultados.push(await manager.save(entity));
        }
      }
    });

    await this.liquidationService.recargarParametros();

    const detallesAjuste: Record<string, any> = {};
    if (params.factorContratista !== undefined) detallesAjuste['Factor Contratista'] = params.factorContratista;
    if (params.factorSinPernocta !== undefined) detallesAjuste['Factor Sin Pernocta'] = params.factorSinPernocta;
    if (params.tarifaTerminalAereo !== undefined) detallesAjuste['Tarifa Terminal Aéreo Base'] = params.tarifaTerminalAereo;
    if (params.cacheTtlMinutes !== undefined) detallesAjuste['TTL Caché (min)'] = params.cacheTtlMinutes;

    this.notificarCambioParametro({
      tipoConfiguracion: 'Parámetros Globales de Liquidación',
      operacion: 'Actualización de Parámetros Globales',
      descripcionAjuste: `Se actualizaron las variables globales de cálculo de viáticos (${Object.keys(detallesAjuste).join(', ')}).`,
      detalle: detallesAjuste,
      usuarioModificador,
    });

    return resultados;
  }

  // ==================== TARIFAS TRANSPORTE TERMINALES AÉREOS ====================

  async obtenerTarifasTransporteTerminal(): Promise<any[]> {
    const list = await this.terminalRepo.find({
      order: { departamento: 'ASC', ciudad: 'ASC' },
    });
    return list.map((t) => {
      const valor = Number(t.valorMaximo ?? (t as any).valorMaximoTrayecto) || 0;
      return {
        ...t,
        valorMaximo: valor,
        valorMaximoTrayecto: valor,
      };
    });
  }

  async obtenerTarifaTransporteTerminalPorId(
    id: number,
  ): Promise<any | null> {
    const t = await this.terminalRepo.findOne({ where: { id } });
    if (!t) return null;
    const valor = Number(t.valorMaximo ?? (t as any).valorMaximoTrayecto) || 0;
    return {
      ...t,
      valorMaximo: valor,
      valorMaximoTrayecto: valor,
    };
  }

  async crearTarifaTransporteTerminal(
    dto: CreateTarifaTransporteTerminalDto,
    usuarioModificador?: string,
  ): Promise<TarifaTransporteTerminalEntity> {
    const depto = dto.departamento || dto.ciudad || '';
    const ciudadVal = dto.ciudad || dto.departamento || '';
    const existente = await this.terminalRepo.findOne({
      where: [
        { departamento: depto, ciudadAeropuerto: dto.ciudadAeropuerto, activo: true },
        { ciudad: ciudadVal, ciudadAeropuerto: dto.ciudadAeropuerto, activo: true },
      ],
    });
    if (existente) {
      throw new BadRequestException(
        `Ya existe una tarifa activa para ${depto || ciudadVal} y ${dto.ciudadAeropuerto}.`,
      );
    }
    const valor = Number(dto.valorMaximo ?? dto.valorMaximoTrayecto ?? 0);
    const entity = this.terminalRepo.create({
      ...dto,
      departamento: depto,
      ciudad: ciudadVal,
      valorMaximo: valor,
      activo: dto.activo ?? true,
    });
    const guardada = await this.terminalRepo.save(entity);
    this.liquidationService.invalidarCache();

    this.notificarCambioParametro({
      tipoConfiguracion: 'Tarifas de Transporte Terminal',
      operacion: 'Creación de Tarifa Terminal',
      descripcionAjuste: `Se creó la tarifa de transporte terminal para [${guardada.ciudad || guardada.departamento} - ${guardada.ciudadAeropuerto}] con valor máximo de $${guardada.valorMaximo}.`,
      detalle: {
        id: guardada.id,
        origenDestino: `${guardada.ciudad || guardada.departamento} - ${guardada.ciudadAeropuerto}`,
        valorMaximo: guardada.valorMaximo,
      },
      usuarioModificador,
    });

    return guardada;
  }

  async actualizarTarifaTransporteTerminal(
    id: number,
    dto: UpdateTarifaTransporteTerminalDto,
    usuarioModificador?: string,
  ): Promise<TarifaTransporteTerminalEntity> {
    const entity = await this.terminalRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(
        `Tarifa de transporte terminal con id ${id} no encontrada`,
      );
    }
    const valor = dto.valorMaximo != null || dto.valorMaximoTrayecto != null
      ? Number(dto.valorMaximo ?? dto.valorMaximoTrayecto)
      : entity.valorMaximo;

    Object.assign(entity, {
      ...dto,
      valorMaximo: valor,
    });
    const guardada = await this.terminalRepo.save(entity);
    this.liquidationService.invalidarCache();

    this.notificarCambioParametro({
      tipoConfiguracion: 'Tarifas de Transporte Terminal',
      operacion: 'Actualización de Tarifa Terminal',
      descripcionAjuste: `Se actualizó la tarifa de transporte terminal ID #${id} ([${guardada.ciudad || guardada.departamento} - ${guardada.ciudadAeropuerto}]). Valor máximo: $${guardada.valorMaximo}.`,
      detalle: {
        id,
        origenDestino: `${guardada.ciudad || guardada.departamento} - ${guardada.ciudadAeropuerto}`,
        valorMaximo: guardada.valorMaximo,
        activo: guardada.activo,
      },
      usuarioModificador,
    });

    return guardada;
  }

  async eliminarTarifaTransporteTerminal(
    id: number,
    usuarioModificador?: string,
  ): Promise<{ message: string }> {
    const entity = await this.terminalRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(
        `Tarifa de transporte terminal con id ${id} no encontrada`,
      );
    }
    await this.terminalRepo.remove(entity);
    this.liquidationService.invalidarCache();

    this.notificarCambioParametro({
      tipoConfiguracion: 'Tarifas de Transporte Terminal',
      operacion: 'Eliminación de Tarifa Terminal',
      descripcionAjuste: `Se eliminó la tarifa de transporte terminal ID #${id} ([${entity.ciudad || entity.departamento} - ${entity.ciudadAeropuerto}]).`,
      detalle: {
        id,
        origenDestino: `${entity.ciudad || entity.departamento} - ${entity.ciudadAeropuerto}`,
      },
      usuarioModificador,
    });

    return {
      message: `Tarifa de transporte terminal con id ${id} eliminada exitosamente`,
    };
  }
}

