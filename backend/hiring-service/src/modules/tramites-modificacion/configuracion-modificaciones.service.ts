import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  CadenaModificacion,
  CampoContratoPasado,
  FaseCadenaModificacion,
  TipoDeModificacion,
} from '../../entities/tramite-modificacion.entity';
import { codigoDeCampo } from './contrato-pasado';
import {
  GuardarCadenaModificacionDto,
  GuardarCampoContratoPasadoDto,
  GuardarTipoModificacionDto,
} from './dto/tramites-modificacion.dto';
import { validarCadena } from './reglas';

const FASES: FaseCadenaModificacion[] = ['REVISION', 'VISTO_BUENO'];

/** MAYÚSCULAS, sin tildes y con guiones bajos: el código de un tipo nuevo. */
export function normalizarCodigo(codigo: string): string {
  return codigo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

/**
 * Configuración del módulo de Modificaciones (150): el catálogo de tipos y las
 * dos cadenas.
 *
 * Los tipos se crean sin migración, pero su efecto sale de una lista cerrada:
 * es lo que el código sabe aplicarle al contrato. Un tipo nuevo como
 * «Reducción de valor» o «Modificación de obligaciones» se crea con efecto
 * «otro», que no cambia nada y deja el registro. Ninguno se borra: se retira,
 * porque las modificaciones radicadas lo nombran.
 */
@Injectable()
export class ConfiguracionModificacionesService {
  constructor(private readonly dataSource: DataSource) {}

  tipos() {
    return this.dataSource.getRepository(TipoDeModificacion).find({ order: { orden: 'ASC', nombre: 'ASC' } });
  }

  async guardarTipo(dto: GuardarTipoModificacionDto) {
    const repo = this.dataSource.getRepository(TipoDeModificacion);
    const codigo = normalizarCodigo(dto.codigo);
    if (!codigo) throw new BadRequestException('El código del tipo no puede quedar vacío');

    const existente = await repo.findOne({ where: { codigo } });
    if (existente) {
      existente.nombre = dto.nombre.trim();
      if (dto.descripcion !== undefined) existente.descripcion = dto.descripcion.trim() || null;
      existente.efecto = dto.efecto;
      if (dto.vaSola !== undefined) existente.vaSola = dto.vaSola;
      if (dto.activo !== undefined) existente.activo = dto.activo;
      if (dto.orden !== undefined) existente.orden = dto.orden;
      existente.confirmado = true;
      return repo.save(existente);
    }

    const ultimo = await repo.createQueryBuilder('t').select('MAX(t.orden)', 'max').getRawOne();
    return repo.save(
      repo.create({
        codigo,
        nombre: dto.nombre.trim(),
        descripcion: dto.descripcion?.trim() || null,
        efecto: dto.efecto,
        // Lo que cambia el estado del contrato va solo aunque no se diga.
        vaSola: dto.vaSola ?? ['SUSPENSION', 'REANUDACION', 'TERMINACION_ANTICIPADA'].includes(dto.efecto),
        activo: dto.activo ?? true,
        orden: dto.orden ?? Number(ultimo?.max ?? 0) + 10,
        confirmado: true,
      }),
    );
  }

  async retirarTipo(codigo: string) {
    const repo = this.dataSource.getRepository(TipoDeModificacion);
    const tipo = await repo.findOne({ where: { codigo } });
    if (!tipo) throw new NotFoundException('El tipo de modificación no existe');
    tipo.activo = false;
    return repo.save(tipo);
  }

  cadenas() {
    return this.dataSource.getRepository(CadenaModificacion).find({ order: { fase: 'DESC' } });
  }

  async guardarCadena(fase: string, dto: GuardarCadenaModificacionDto, quien: string) {
    if (!FASES.includes(fase as FaseCadenaModificacion)) {
      throw new NotFoundException('La cadena es la de revisión o la de visto bueno');
    }
    const { escalones, problemas } = validarCadena(dto.escalones);
    if (problemas.length) throw new BadRequestException(problemas.join('. '));

    const repo = this.dataSource.getRepository(CadenaModificacion);
    const cadena = (await repo.findOne({ where: { fase: fase as FaseCadenaModificacion } })) ??
      repo.create({ fase: fase as FaseCadenaModificacion });
    cadena.escalones = escalones;
    cadena.confirmado = true;
    cadena.updatedBy = quien;
    cadena.updatedAt = new Date();
    // Las rondas abiertas conservan la copia con la que empezaron.
    return repo.save(cadena);
  }

  // ------------------------------------------------ contratos pasados (156) --

  /** Los datos que se piden de un contrato pasado, incluidos los retirados. */
  camposContratoPasado() {
    return this.dataSource.getRepository(CampoContratoPasado).find({ order: { orden: 'ASC', etiqueta: 'ASC' } });
  }

  /**
   * Crea o ajusta un dato. El código no cambia nunca: los trámites ya
   * radicados guardan sus valores con él. Tampoco se borra: se retira.
   */
  async guardarCampoContratoPasado(dto: GuardarCampoContratoPasadoDto) {
    const repo = this.dataSource.getRepository(CampoContratoPasado);
    const existente = dto.codigo ? await repo.findOne({ where: { codigo: dto.codigo } }) : null;
    if (dto.codigo && !existente) throw new NotFoundException('Ese dato no existe');

    const fila =
      existente ??
      repo.create({
        codigo: await this.codigoLibre(dto.etiqueta),
        orden: Number((await repo.createQueryBuilder('c').select('MAX(c.orden)', 'max').getRawOne())?.max ?? 0) + 10,
      });
    fila.etiqueta = dto.etiqueta.trim();
    if (dto.ayuda !== undefined) fila.ayuda = dto.ayuda.trim() || null;
    fila.tipo = dto.tipo;
    if (dto.obligatorio !== undefined) fila.obligatorio = dto.obligatorio;
    if (dto.enModificacion !== undefined) fila.enModificacion = dto.enModificacion;
    if (dto.enLiquidacion !== undefined) fila.enLiquidacion = dto.enLiquidacion;
    if (dto.activo !== undefined) fila.activo = dto.activo;
    if (dto.orden !== undefined) fila.orden = dto.orden;
    if (fila.enModificacion === undefined) fila.enModificacion = true;
    if (fila.enLiquidacion === undefined) fila.enLiquidacion = true;
    if (!fila.enModificacion && !fila.enLiquidacion) {
      throw new BadRequestException('El dato se pide en las modificaciones, en las liquidaciones o en las dos');
    }
    fila.confirmado = true;
    return repo.save(fila);
  }

  private async codigoLibre(etiqueta: string) {
    const base = codigoDeCampo(etiqueta);
    if (!base) throw new BadRequestException('La etiqueta del dato no puede quedar vacía');
    const usados = new Set(
      (await this.dataSource.getRepository(CampoContratoPasado).find({ select: ['codigo'] })).map((c) => c.codigo),
    );
    let codigo = base;
    for (let n = 2; usados.has(codigo); n++) codigo = `${base.slice(0, 56)}_${n}`;
    return codigo;
  }
}
