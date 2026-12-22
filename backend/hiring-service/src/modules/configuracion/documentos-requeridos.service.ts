import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { Actividad } from '../../entities/actividad.entity';
import { CategoriaDocumento } from '../../entities/categoria-documento.entity';
import { DocumentoRequerido } from '../../entities/documento-requerido.entity';
import { Plantilla } from '../../entities/plantilla.entity';
import {
  ActualizarCategoriaDocumentoDto,
  ActualizarDocumentoRequeridoDto,
  CrearCategoriaDocumentoDto,
  CrearDocumentoRequeridoDto,
} from './dto/documentos-requeridos.dto';

/**
 * El código de negocio de un documento, a partir de su nombre.
 *
 * Mayúsculas sin tildes y con guion bajo, como los que sembraron la 019 y la
 * 074 (MEMORANDO_SOLICITUD, AVISO_CONVOCATORIA). Las entregas lo citan, así
 * que se fija al crear y ya no cambia aunque se corrija el nombre.
 */
export function codigoDesdeNombre(nombre: string): string {
  const base = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  return base || 'DOCUMENTO';
}

/** El primer código libre de la actividad: el propio, o con sufijo _2, _3… */
export function codigoLibre(base: string, ocupados: string[]): string {
  const usados = new Set(ocupados);
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = `${base.slice(0, 56)}_${n}`;
    if (!usados.has(candidato)) return candidato;
  }
}

/**
 * Un documento de consulta sin archivo no tiene nada que mostrar.
 *
 * Los que se cargan pueden ir sin plantilla —el gestor sube lo suyo—, pero el
 * de consulta es justo el archivo que se ofrece: sin él la fila quedaría como
 * un título suelto en la lista.
 */
export function exigirArchivoSiEsDeConsulta(informativo: boolean, plantillaCodigo: string | null) {
  if (informativo && !plantillaCodigo) {
    throw new BadRequestException(
      'Un documento solo de consulta necesita el archivo que se va a ofrecer: elige o sube su formato',
    );
  }
}

/**
 * Administra qué documentos pide cada actividad (EFDS-2066).
 *
 * Es la otra cara de `DocumentosActividadService`: aquel responde qué le pide
 * la actividad a un proceso, este deja a Contratación decidirlo sin desplegar.
 * No borra: un requisito que deja de pedirse se desactiva, porque los procesos
 * que ya lo entregaron tienen que poder mostrar qué se les pidió.
 */
@Injectable()
export class DocumentosRequeridosService {
  constructor(private readonly dataSource: DataSource) {}

  /** Los de una actividad, activos e inactivos, con su plantilla resuelta. */
  async listar(numeral?: string) {
    const filas = await this.dataSource.getRepository(DocumentoRequerido).find({
      where: numeral ? { numeral } : {},
      order: { numeral: 'ASC', orden: 'ASC', nombre: 'ASC' },
    });

    const codigos = [
      ...new Set(filas.map((f) => f.plantillaCodigo).filter((c): c is string => !!c)),
    ];
    const plantillas = codigos.length
      ? await this.dataSource.getRepository(Plantilla).find({
          where: { codigo: In(codigos), activo: true },
          order: { createdAt: 'DESC' },
        })
      : [];
    const vigente = new Map<string, Plantilla>();
    for (const p of plantillas) if (!vigente.has(p.codigo)) vigente.set(p.codigo, p);

    return filas.map((f) => {
      const p = f.plantillaCodigo ? vigente.get(f.plantillaCodigo) : undefined;
      return {
        id: f.id,
        numeral: f.numeral,
        codigo: f.codigo,
        nombre: f.nombre,
        descripcion: f.descripcion ?? null,
        obligatorio: f.obligatorio,
        informativo: f.informativo,
        modalidades: f.modalidades,
        tipologias: f.tipologias,
        tiposModificacion: f.tiposModificacion ?? [],
        tramiteLiquidacion: f.tramiteLiquidacion ?? null,
        contratoPasado: f.contratoPasado ?? 'AMBOS',
        categoriaId: f.categoriaId ?? null,
        controlaVigencia: f.controlaVigencia,
        vigenciaDias: f.vigenciaDias ?? null,
        vigenciaTipoDias: f.vigenciaTipoDias ?? null,
        orden: f.orden,
        activo: f.activo,
        confirmado: f.confirmado,
        notaFuente: f.notaFuente,
        plantillaCodigo: f.plantillaCodigo,
        /*
         * La versión que se ofrecerá hoy, o null si el código ya no tiene
         * ninguna activa. Se dice en la pantalla: un requisito que cita un
         * formato retirado no ofrece nada para descargar.
         */
        plantilla: p
          ? { id: p.id, codigo: p.codigo, nombre: p.nombre, version: p.version, tieneArchivo: !!p.archivoUrl }
          : null,
      };
    });
  }

  async crear(dto: CrearDocumentoRequeridoDto) {
    return this.dataSource.transaction(async (em) => {
      const numeral = dto.numeral.trim();
      await this.exigirActividad(em, numeral);
      await this.exigirPlantilla(em, dto.plantillaCodigo);

      const existentes = await em.getRepository(DocumentoRequerido).find({ where: { numeral } });
      const nombre = dto.nombre.trim();
      const informativo = dto.informativo ?? false;
      const plantillaCodigo = dto.plantillaCodigo?.trim() || null;
      exigirArchivoSiEsDeConsulta(informativo, plantillaCodigo);

      await this.exigirCategoria(em, dto.categoriaId);
      const vigencia = vigenciaValida(
        informativo ? false : (dto.controlaVigencia ?? false),
        dto.vigenciaDias ?? null,
        dto.vigenciaTipoDias ?? null,
      );
      const fila = em.getRepository(DocumentoRequerido).create({
        numeral,
        categoriaId: dto.categoriaId ?? null,
        ...vigencia,
        codigo: codigoLibre(
          codigoDesdeNombre(nombre),
          existentes.map((e) => e.codigo),
        ),
        nombre,
        descripcion: dto.descripcion?.trim() || null,
        plantillaCodigo,
        informativo,
        // Lo que solo se lee no puede trabar nada.
        obligatorio: informativo ? false : (dto.obligatorio ?? true),
        modalidades: dto.modalidades ?? [],
        tipologias: dto.tipologias ?? [],
        tiposModificacion: dto.tiposModificacion ?? [],
        tramiteLiquidacion: dto.tramiteLiquidacion ?? null,
        contratoPasado: dto.contratoPasado ?? 'AMBOS',
        // Al final de la lista si no se dice otra cosa.
        orden: dto.orden ?? Math.max(0, ...existentes.map((e) => e.orden)) + 10,
        activo: true,
        // Lo configura el área: es decisión suya, no lectura del equipo.
        confirmado: true,
        notaFuente: 'Configurado desde Configuración de etapas.',
      } as Partial<DocumentoRequerido>);

      return em.save(fila);
    });
  }

  async actualizar(id: string, dto: ActualizarDocumentoRequeridoDto) {
    return this.dataSource.transaction(async (em) => {
      const repo = em.getRepository(DocumentoRequerido);
      const fila = await repo.findOne({ where: { id } });
      if (!fila) throw new NotFoundException('El documento requerido no existe');

      if (dto.plantillaCodigo !== undefined) {
        await this.exigirPlantilla(em, dto.plantillaCodigo);
        fila.plantillaCodigo = dto.plantillaCodigo?.trim() || null;
      }
      if (dto.nombre !== undefined) fila.nombre = dto.nombre.trim();
      if (dto.descripcion !== undefined) fila.descripcion = dto.descripcion?.trim() || null;
      if (dto.obligatorio !== undefined) fila.obligatorio = dto.obligatorio;
      if (dto.informativo !== undefined) fila.informativo = dto.informativo;
      if (fila.informativo) fila.obligatorio = false;
      exigirArchivoSiEsDeConsulta(fila.informativo, fila.plantillaCodigo);
      if (dto.modalidades !== undefined) fila.modalidades = dto.modalidades;
      if (dto.tipologias !== undefined) fila.tipologias = dto.tipologias;
      if (dto.tiposModificacion !== undefined) fila.tiposModificacion = dto.tiposModificacion;
      if (dto.tramiteLiquidacion !== undefined) fila.tramiteLiquidacion = dto.tramiteLiquidacion;
      if (dto.contratoPasado !== undefined) fila.contratoPasado = dto.contratoPasado;
      if (dto.categoriaId !== undefined) {
        await this.exigirCategoria(em, dto.categoriaId);
        fila.categoriaId = dto.categoriaId ?? null;
      }
      if (
        dto.controlaVigencia !== undefined ||
        dto.vigenciaDias !== undefined ||
        dto.vigenciaTipoDias !== undefined ||
        fila.informativo
      ) {
        Object.assign(
          fila,
          vigenciaValida(
            fila.informativo ? false : (dto.controlaVigencia ?? fila.controlaVigencia),
            dto.vigenciaDias !== undefined ? dto.vigenciaDias : fila.vigenciaDias,
            dto.vigenciaTipoDias !== undefined ? dto.vigenciaTipoDias : fila.vigenciaTipoDias,
          ),
        );
      }
      if (dto.orden !== undefined) fila.orden = dto.orden;
      if (dto.activo !== undefined) fila.activo = dto.activo;

      // Quien lo toca desde la pantalla lo está decidiendo: deja de ser la
      // lectura del procedimiento que el equipo sembró sin confirmar.
      fila.confirmado = true;

      return repo.save(fila);
    });
  }

  /**
   * Copia un requisito a otra actividad.
   *
   * Es la forma de reutilizar: el mismo documento, con su plantilla y su
   * alcance, pedido en otro punto. Queda como fila propia porque cada
   * actividad decide después, por su cuenta, si lo exige o no.
   */
  async copiar(id: string, numeralDestino: string) {
    return this.dataSource.transaction(async (em) => {
      const repo = em.getRepository(DocumentoRequerido);
      const origen = await repo.findOne({ where: { id } });
      if (!origen) throw new NotFoundException('El documento requerido no existe');

      const numeral = numeralDestino.trim();
      if (numeral === origen.numeral) {
        throw new BadRequestException('El documento ya está en esa actividad');
      }
      await this.exigirActividad(em, numeral);

      const existentes = await repo.find({ where: { numeral } });

      return em.save(
        repo.create({
          numeral,
          codigo: codigoLibre(
            origen.codigo,
            existentes.map((e) => e.codigo),
          ),
          nombre: origen.nombre,
          descripcion: origen.descripcion,
          plantillaCodigo: origen.plantillaCodigo,
          obligatorio: origen.obligatorio,
          informativo: origen.informativo,
          modalidades: origen.modalidades,
          tipologias: origen.tipologias,
          tiposModificacion: origen.tiposModificacion,
          tramiteLiquidacion: origen.tramiteLiquidacion,
          contratoPasado: origen.contratoPasado,
          categoriaId: origen.categoriaId,
          controlaVigencia: origen.controlaVigencia,
          vigenciaDias: origen.vigenciaDias,
          vigenciaTipoDias: origen.vigenciaTipoDias,
          orden: Math.max(0, ...existentes.map((e) => e.orden)) + 10,
          activo: true,
          confirmado: true,
          notaFuente: `Copiado de la actividad ${origen.numeral}.`,
        } as Partial<DocumentoRequerido>),
      );
    });
  }

  // ----------------------------------------------------- categorías (168) --

  /** Las categorías, activas y retiradas, en el orden de sus carpetas. */
  listarCategorias() {
    return this.dataSource.getRepository(CategoriaDocumento).find({
      order: { orden: 'ASC', nombre: 'ASC' },
    });
  }

  async crearCategoria(dto: CrearCategoriaDocumentoDto, quien: string) {
    const repo = this.dataSource.getRepository(CategoriaDocumento);
    const nombre = dto.nombre.trim();
    await this.exigirNombreDeCategoriaLibre(nombre);
    const todas = await repo.find();
    return repo.save(
      repo.create({
        nombre,
        orden: dto.orden ?? Math.max(0, ...todas.map((c) => c.orden)) + 1,
        activa: true,
        updatedBy: quien,
      }),
    );
  }

  async actualizarCategoria(id: string, dto: ActualizarCategoriaDocumentoDto, quien: string) {
    const repo = this.dataSource.getRepository(CategoriaDocumento);
    const categoria = await repo.findOne({ where: { id } });
    if (!categoria) throw new NotFoundException('La categoría no existe');
    if (dto.nombre !== undefined) {
      const nombre = dto.nombre.trim();
      if (nombre.toLowerCase() !== categoria.nombre.toLowerCase()) await this.exigirNombreDeCategoriaLibre(nombre);
      categoria.nombre = nombre;
    }
    if (dto.orden !== undefined) categoria.orden = dto.orden;
    if (dto.activa !== undefined) categoria.activa = dto.activa;
    if (dto.guardaCdp === true && !categoria.activa) {
      throw new ConflictException('Una categoría retirada no puede guardar el CDP: reactívala primero');
    }
    // Retirada, deja de guardar el CDP: si no, el CDP iría a una carpeta que
    // ya no se ofrece y nadie vería por qué.
    if (dto.guardaCdp !== undefined || dto.activa === false) {
      categoria.guardaCdp = dto.activa === false ? false : !!dto.guardaCdp;
    }
    categoria.updatedBy = quien;
    return this.dataSource.transaction(async (em) => {
      if (categoria.guardaCdp) {
        // A lo sumo una: la que la tenía la suelta en el mismo gesto.
        await em
          .getRepository(CategoriaDocumento)
          .createQueryBuilder()
          .update()
          .set({ guardaCdp: false, updatedBy: quien })
          .where('guarda_cdp AND id <> :id', { id })
          .execute();
      }
      return em.getRepository(CategoriaDocumento).save(categoria);
    });
  }

  private async exigirNombreDeCategoriaLibre(nombre: string) {
    const repetida = await this.dataSource
      .getRepository(CategoriaDocumento)
      .createQueryBuilder('c')
      .where('lower(c.nombre) = lower(:nombre)', { nombre })
      .getOne();
    if (repetida) throw new ConflictException(`Ya existe la categoría «${repetida.nombre}»`);
  }

  /** Que la categoría exista y esté activa; null o ausente no se valida. */
  private async exigirCategoria(em: EntityManager, id: string | null | undefined) {
    if (!id) return;
    const categoria = await em.getRepository(CategoriaDocumento).findOne({ where: { id } });
    if (!categoria) throw new BadRequestException('La categoría elegida no existe');
    if (!categoria.activa) throw new BadRequestException(`La categoría «${categoria.nombre}» está retirada`);
  }

  private async exigirActividad(em: EntityManager, numeral: string) {
    const actividad = await em.getRepository(Actividad).findOne({ where: { numeral } });
    if (!actividad) throw new NotFoundException(`La actividad ${numeral} no existe`);
  }

  /**
   * Que el formato citado exista en la biblioteca.
   *
   * Basta con que tenga alguna versión activa: el requisito cita el código y
   * la versión que se ofrece se resuelve al consultar.
   */
  private async exigirPlantilla(em: EntityManager, codigo: string | null | undefined) {
    if (!codigo?.trim()) return;
    const hay = await em.getRepository(Plantilla).count({
      where: { codigo: codigo.trim(), activo: true },
    });
    if (!hay) {
      throw new BadRequestException(
        `El formato ${codigo} no está en la biblioteca o fue retirado: súbelo antes de asociarlo`,
      );
    }
  }
}

/**
 * La vigencia de un documento (169): activada, con días y cómo contarlos; o
 * apagada, sin restos. Los de consulta no la llevan: no se cargan.
 */
export function vigenciaValida(
  activa: boolean,
  dias: number | null,
  tipo: 'HABILES' | 'CALENDARIO' | null,
): Pick<DocumentoRequerido, 'controlaVigencia' | 'vigenciaDias' | 'vigenciaTipoDias'> {
  if (!activa) return { controlaVigencia: false, vigenciaDias: null, vigenciaTipoDias: null };
  if (!dias || dias < 1) {
    throw new BadRequestException('Indica cuántos días vale el documento desde su expedición');
  }
  if (tipo !== 'HABILES' && tipo !== 'CALENDARIO') {
    throw new BadRequestException('Indica si la vigencia se cuenta en días hábiles o calendario');
  }
  return { controlaVigencia: true, vigenciaDias: dias, vigenciaTipoDias: tipo };
}
