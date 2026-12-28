import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { readFile } from 'fs/promises';
import { basename, join } from 'path';

import { alMenos, Contrato, EstadoContrato } from '../../entities/contrato.entity';
import { Cdp, respaldoDeLosCdp } from '../../entities/cdp.entity';
import { EstadoRp, RegistroPresupuestal } from '../../entities/registro-presupuestal.entity';
import { Proceso } from '../../entities/proceso.entity';
import { ProcesoActividad } from '../../entities/proceso-actividad.entity';
import { AccionTraza, Trazabilidad } from '../../entities/trazabilidad.entity';
import { Documento } from '../../entities/documento.entity';
import { Expediente } from '../../entities/expediente.entity';
import { HiringAccess } from '../../auth/hiring-access';
import { sinLoReservado } from '../incumplimiento/reserva-legal';
import { AlcanceService } from '../../auth/alcance.service';
import {
  AvisarInicioDto,
  CargarRpDto,
  ExpedirRpDto,
  RechazarRpDto,
  SolicitarRpDto,
  SolicitarRpPorCorreoDto,
} from './dto/registro-presupuestal.dto';
import { CierreActividadService } from '../cierre-actividad/cierre-actividad.service';
import { FirmaOtpDto } from '../cierre-actividad/dto/firma-otp.dto';
import { ActoAdjudicacion } from '../../entities/acto-adjudicacion.entity';
import { AdjuntoCorreo, Campana } from '../notificaciones/campana';
import { repartirEnElCorreo } from '../supervision/supervision.service';
import { DocumentosActividadService } from '../documentos-actividad/documentos-actividad.service';
import { STORAGE_PATH } from '../archivos';
import { MODALIDAD_DIRECTA_POR_TIPO } from '../estudio-previo/tipo-persona';
import {
  CLAVE_CORREO_PRESUPUESTO,
  CLAVE_CORREO_PUBLICADOR,
  DatosDelContrato,
  ENTIDAD_CORREO_PRESUPUESTO,
  ENTIDAD_CORREO_PUBLICADOR,
  EVENTO_AVISO_INICIO,
  EVENTO_SOLICITUD_RP,
  mensajeSugeridoSolicitudRp,
  separarCorreos,
  textoAvisoInicio,
  textoSolicitudRp,
} from './correos-rp';

/** Actividad 8.3 de la matriz: la expedición del registro presupuestal. */
export const NUMERAL_RP = '8.3';

/**
 * Si el contrato admite que se le tramite el RP.
 *
 * La historia dice «dado un contrato suscrito». El RP compromete recursos con
 * alguien concreto, así que no se puede expedir sobre un contrato que las
 * partes todavía no han firmado: no habría con quién comprometerlos.
 */
export function admiteRp(estado: EstadoContrato): boolean {
  return alMenos(estado, 'PERFECCIONADO');
}

/**
 * El orden del ciclo, calcado del CDP.
 *
 * Es la garantía de que un RP no se dé por expedido sin que la Financiera haya
 * verificado la disponibilidad: si el salto pasara, el contrato quedaría con un
 * compromiso que nadie revisó.
 */
const TRANSICIONES: Record<EstadoRp, EstadoRp[]> = {
  SOLICITADO: ['VERIFICADO', 'RECHAZADO', 'ANULADO'],
  VERIFICADO: ['EXPEDIDO', 'RECHAZADO', 'ANULADO'],
  EXPEDIDO: ['ANULADO'],
  RECHAZADO: [],
  ANULADO: [],
};

export function puedeTransicionar(desde: EstadoRp, hacia: EstadoRp): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

/**
 * Si el RP alcanza a cubrir el valor del contrato.
 *
 * Se advierte en vez de bloquear: un contrato puede comprometerse por partes
 * —en vigencias distintas, con adiciones— y decidir si el monto basta es de la
 * Dirección Financiera, no del sistema.
 */
export function cubreElContrato(valorRp: number | null, valorContrato: number): boolean {
  return valorRp !== null && valorRp >= valorContrato;
}

/** Sin espacios ni mayúsculas: «a-02-02-02-008 » y «A-02-02-02-008» son el mismo rubro. */
const normalizarRubro = (rubro: string) => rubro.replace(/\s+/g, '').toUpperCase();

/**
 * Por qué el RP no cabe en el CDP del proceso, o nulo si cabe.
 *
 * El RP compromete lo que el CDP apartó: no puede ir por más ni contra otro
 * rubro. Antes nada lo comparaba, y un RP de $50 M quedó expedido sobre un CDP
 * de $37 M y contra un rubro que el CDP no certificaba.
 */
export function contradiceElCdp(
  rp: { valor: number; rubro: string | null },
  cdp: { numero: string | null; valor: number | null; rubro: string | null; rubros?: string[] },
): string | null {
  // Desde la 152 el proceso puede llevar varios CDP: el valor es la suma y el
  // RP puede ir contra cualquiera de sus rubros.
  const varios = (cdp.rubros?.length ?? 0) > 1 || (cdp.numero?.includes(',') ?? false);
  const nombre = cdp.numero
    ? `${varios ? 'los CDP' : 'el CDP'} ${cdp.numero}`
    : 'el CDP del proceso';
  if (cdp.valor != null && rp.valor > cdp.valor) {
    return (
      `El RP ($ ${rp.valor.toLocaleString('es-CO')}) supera lo que certificó ${nombre} ` +
      `($ ${cdp.valor.toLocaleString('es-CO')})`
    );
  }
  const rubros = cdp.rubros && cdp.rubros.length > 0 ? cdp.rubros : cdp.rubro ? [cdp.rubro] : [];
  if (rp.rubro && rubros.length > 0 && !rubros.some((r) => normalizarRubro(r) === normalizarRubro(rp.rubro!))) {
    return rubros.length > 1
      ? `El RP va contra el rubro ${rp.rubro}, pero ${nombre} certificaron ${rubros.join(', ')}`
      : `El RP va contra el rubro ${rp.rubro}, pero ${nombre} certificó el ${rubros[0]}`;
  }
  return null;
}

interface ArchivoCargado {
  filename: string;
  originalname: string;
  mimetype: string;
  size: number;
}

/** Un archivo que llegó en el multipart, con su huella. */
export interface AdjuntoNuevo {
  archivo: ArchivoCargado;
  hash: string;
}

/** Un envío de la 8.3, como lo enseña su historial (lote QA #8). */
export interface EnvioDeLaActividad {
  tipo: 'PRESUPUESTO' | 'PUBLICADOR';
  fecha: Date;
  usuario: string | null;
  para: string[];
  /** A quién no le salió: el servicio de correo no lo aceptó. */
  noSalio: string[];
  documentos: string[];
  quedanFuera: string[];
  fechaInicio: string | null;
}

/** Lo que devuelve un envío: a quién salió y qué viajó. */
export interface ResultadoEnvio {
  enviado: boolean;
  para: string[];
  noSalio: string[];
  adjuntos: string[];
  quedanFuera: string[];
}

/**
 * Registro presupuestal del contrato — actividad 8.3 (EFDS-1163).
 *
 * Desde la revisión de QA (2026-10-16) el RP se trata como el CDP desde la
 * 103: la Dirección Financiera lo expide por fuera y el abogado carga el PDF
 * con sus datos (`cargar`). La solicitud, la verificación y el rechazo dentro
 * de la plataforma ya no se exponen; los métodos se quedan para completar los
 * trámites viejos y para las pruebas.
 */
@Injectable()
export class RegistroPresupuestalService {
  private readonly logger = new Logger(RegistroPresupuestalService.name);
  private readonly campana: Campana;

  constructor(
    private readonly dataSource: DataSource,
    private readonly cierre: CierreActividadService,
    private readonly alcance: AlcanceService,
    private readonly documentos: DocumentosActividadService,
  ) {
    this.campana = new Campana(dataSource, this.logger);
  }

  // ------------------------------------------------------------- consulta --

  async estado(procesoId: string, acceso: HiringAccess) {
    const contrato = await this.contratoDelProceso(this.dataSource.manager, procesoId);

    if (!contrato) {
      return {
        suscrito: false,
        motivoNoSuscrito: 'el proceso todavía no tiene contrato (se genera en la 8.1)',
        rp: null,
        expedido: false,
        advertencia: null as string | null,
      };
    }

    const suscrito = admiteRp(contrato.estado);
    const rp = await this.rpVigente(contrato.id);
    const puedeEditar = await this.alcance.puedeEn(acceso, 'editar', '8.3');
    const proceso = await this.dataSource.getRepository(Proceso).findOne({ where: { id: procesoId } });

    return {
      suscrito,
      motivoNoSuscrito: suscrito
        ? null
        : contrato.estado === 'RECHAZADO'
          ? 'el proponente no aceptó la minuta'
          : 'el contrato todavía no lo han firmado las dos partes',
      contrato: { numero: contrato.numero, valor: contrato.valor },
      puedeSolicitar: false,
      /** Lo que queda en la pantalla: cargar el RP ya expedido (o completar uno viejo). */
      // Sin el permiso de editar la 8.3 el cargue respondería 403: el
      // formulario no se ofrece, como en las garantías (8.4).
      puedeCargar: suscrito && rp?.estado !== 'EXPEDIDO' && puedeEditar,
      /**
       * Los dos correos de la 8.3 (lote QA #8): la solicitud a Presupuesto y,
       * solo en la Directa de persona natural, el aviso de inicio al
       * publicador y al contratista. Con lo que se propone para cada campo.
       */
      correos: await this.correosDeLaActividad(procesoId, contrato, proceso, suscrito && puedeEditar, rp?.estado === 'EXPEDIDO'),
      rp: rp
        ? {
            id: rp.id,
            numero: rp.numero,
            valor: rp.valor,
            rubro: rp.rubro,
            fechaExpedicion: rp.fechaExpedicion,
            vigenciaFiscal: rp.vigenciaFiscal,
            estado: rp.estado,
            observaciones: rp.observaciones,
            solicitadoPor: rp.solicitadoPor,
            expedidoPor: rp.expedidoPor,
          }
        : null,
      expedido: rp?.estado === 'EXPEDIDO',
      // Se advierte, no se bloquea: decidir si el monto basta es de la
      // Dirección Financiera, no del sistema.
      advertencia:
        rp?.estado === 'EXPEDIDO' && !cubreElContrato(rp.valor, contrato.valor)
          ? 'El registro presupuestal no alcanza a cubrir el valor del contrato'
          : null,
    };
  }

  // ------------------------------------------------------------- el cargue --

  /**
   * Carga el RP ya expedido, con su PDF.
   *
   * Si quedó un trámite viejo en SOLICITADO o VERIFICADO, lo completa en vez
   * de crear otro: el índice único no admite dos RP vigentes por contrato.
   */
  async cargar(
    procesoId: string,
    dto: CargarRpDto,
    soporte: ArchivoCargado,
    hash: string,
    acceso: HiringAccess,
  ) {
    await this.dataSource.transaction(async (em) => {
      const contrato = await this.exigirContratoSuscrito(em, procesoId);
      const previo = await this.rpVigente(contrato.id, em);
      if (previo?.estado === 'EXPEDIDO') {
        throw new ConflictException('El contrato ya tiene su registro presupuestal cargado');
      }

      this.validarFecha(dto.fechaExpedicion);

      const cdp = await this.exigirCdpExpedido(em, procesoId);
      const rubro = dto.rubro?.trim() || previo?.rubro || cdp.rubro || null;
      const contradiccion = contradiceElCdp({ valor: Number(dto.valor), rubro }, cdp);
      if (contradiccion) throw new BadRequestException(contradiccion);

      const expediente = await em.findOne(Expediente, { where: { procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');
      const doc = await this.guardarDocumento(
        em,
        expediente.id,
        `Contrato ${contrato.numero} · registro presupuestal ${dto.numero}`,
        soporte,
        hash,
        acceso,
      );

      const rp = previo ?? em.create(RegistroPresupuestal, { contratoId: contrato.id } as Partial<RegistroPresupuestal>);
      Object.assign(rp, {
        estado: 'EXPEDIDO' as const,
        numero: dto.numero,
        valor: dto.valor,
        rubro,
        fechaExpedicion: dto.fechaExpedicion,
        vigenciaFiscal: dto.vigenciaFiscal ?? previo?.vigenciaFiscal ?? null,
        documentoId: doc.id,
        solicitadoPor: previo?.solicitadoPor ?? acceso.userName,
        expedidoPor: acceso.userName,
      });
      await em.save(rp);

      await this.marcarActividad(em, procesoId, contrato.id, acceso, dto.firma);

      await this.traza(em, procesoId, rp.id, 'ADJUNTAR', acceso, {
        actividad: NUMERAL_RP,
        contrato: contrato.numero,
        numero: dto.numero,
        valor: dto.valor,
        rubro,
        cargadoPorFuera: true,
        cubreElContrato: cubreElContrato(dto.valor, contrato.valor),
      });
    });

    return this.estado(procesoId, acceso);
  }

  // ------------------------------------------------- los correos (lote 8) --

  /** Lo que la 8.3 propone en cada correo y el historial de lo enviado. */
  private async correosDeLaActividad(
    procesoId: string,
    contrato: Contrato,
    proceso: Proceso | null,
    puedeEnviar: boolean,
    rpCargado: boolean,
  ) {
    const buzones = await this.buzones();
    const acto = await this.actoVigente(procesoId);
    const datos = this.datosDelContrato(contrato, proceso);
    return {
      puedeSolicitar: puedeEnviar && !rpCargado,
      presupuesto: buzones.get(CLAVE_CORREO_PRESUPUESTO) ?? null,
      mensajeSugerido: mensajeSugeridoSolicitudRp(datos),
      // El aviso de inicio solo existe en la Directa de persona natural.
      avisoInicio: proceso?.modalidad === MODALIDAD_DIRECTA_POR_TIPO.NATURAL,
      puedeAvisar: puedeEnviar && proceso?.modalidad === MODALIDAD_DIRECTA_POR_TIPO.NATURAL,
      publicador: buzones.get(CLAVE_CORREO_PUBLICADOR) ?? null,
      contratista: acto?.correoContratista ?? null,
      envios: await this.envios(procesoId),
    };
  }

  /**
   * Envía la solicitud del RP al grupo de Presupuesto (lote QA #8, MEJ-021).
   *
   * Los adjuntos nuevos quedan en el expediente como documentos adicionales
   * de la 8.3 antes de salir: lo que se le mandó a Presupuesto tiene que poder
   * encontrarse después. Se puede enviar más de una vez —un soporte que
   * faltaba, otro destinatario— hasta que el RP se cargue.
   */
  async solicitarPorCorreo(
    procesoId: string,
    dto: SolicitarRpPorCorreoDto,
    nuevos: AdjuntoNuevo[],
    acceso: HiringAccess,
  ) {
    const para = separarCorreos(dto.para, 'Para');
    if (!para.length) throw new BadRequestException('Escribe a qué correo de Presupuesto va la solicitud');

    const { contrato, proceso, documentos } = await this.dataSource.transaction(async (em) => {
      const contrato = await this.exigirContratoSuscrito(em, procesoId);
      const rp = await this.rpVigente(contrato.id, em);
      if (rp?.estado === 'EXPEDIDO') {
        throw new ConflictException('El RP ya está cargado: no hay nada que solicitar');
      }
      const expediente = await em.findOne(Expediente, { where: { procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      const ids = [...new Set(dto.documentoIds ?? [])];
      const elegidos = await sinLoReservado(
        em,
        this.alcance,
        procesoId,
        acceso,
        ids.length ? await em.find(Documento, { where: { id: In(ids), expedienteId: expediente.id } }) : [],
      );
      if (elegidos.length !== ids.length) {
        throw new BadRequestException('Alguno de los documentos elegidos no es del expediente de este proceso');
      }

      const cargados: Documento[] = [];
      for (const { archivo, hash } of nuevos) {
        cargados.push(await this.documentos.cargar(procesoId, NUMERAL_RP, undefined, archivo, hash, acceso, em));
      }

      const proceso = await em.findOne(Proceso, { where: { id: procesoId } });
      // En el orden en que se eligieron, y los nuevos al final.
      const ordenados = ids.map((id) => elegidos.find((d) => d.id === id)!);
      return { contrato, proceso, documentos: [...ordenados, ...cargados] };
    });

    const { adjuntos, fuera } = await this.adjuntosDelCorreo(documentos);
    const aviso = textoSolicitudRp({
      contrato: contrato.numero,
      mensaje: dto.mensaje,
      adjuntos: adjuntos.map((a) => a.filename),
      fuera,
    });
    const resultado = await this.enviarA(para, aviso, adjuntos, EVENTO_SOLICITUD_RP);
    const envio = { ...resultado, adjuntos: adjuntos.map((a) => a.filename), quedanFuera: fuera };

    await this.trazaDeEnvio(procesoId, ENTIDAD_CORREO_PRESUPUESTO, 'SOLICITAR', acceso, {
      actividad: NUMERAL_RP,
      contrato: contrato.numero,
      para,
      noSalio: resultado.noSalio,
      documentos: documentos.map((d) => d.archivoNombreOriginal ?? d.nombre),
      documentoIds: documentos.map((d) => d.id),
      quedanFuera: fuera,
      mensaje: dto.mensaje,
      proceso: proceso?.radicado ?? null,
    });

    return { ...(await this.estado(procesoId, acceso)), envio };
  }

  /**
   * Avisa al publicador y al contratista la fecha de inicio (lote QA #8,
   * MEJ-022).
   *
   * Solo en la Directa de persona natural, y es otro correo: el de
   * Presupuesto no le va en copia. La fecha de inicio es la prevista; la del
   * contrato la fija después el acta de inicio (9.1).
   */
  async avisarInicio(procesoId: string, dto: AvisarInicioDto, acceso: HiringAccess) {
    const publicador = separarCorreos(dto.publicador, 'Publicador');
    if (!publicador.length) throw new BadRequestException('Escribe el correo del publicador');
    const contratista = separarCorreos(dto.contratista, 'Contratista');
    const otros = separarCorreos(dto.otros, 'Otros correos');
    const para = [...new Set([...publicador, ...contratista, ...otros])];

    // Sin bloqueo: aquí el contrato solo se lee, y TypeORM no deja bloquear
    // filas fuera de una transacción.
    const contrato = await this.exigirContratoSuscrito(this.dataSource.manager, procesoId, false);
    const proceso = await this.dataSource.getRepository(Proceso).findOne({ where: { id: procesoId } });
    if (proceso?.modalidad !== MODALIDAD_DIRECTA_POR_TIPO.NATURAL) {
      throw new ConflictException('El aviso al publicador solo se envía en Contratación Directa – Persona Natural');
    }

    const aviso = textoAvisoInicio({
      ...this.datosDelContrato(contrato, proceso),
      fechaInicio: dto.fechaInicio,
      mensaje: dto.mensaje ?? null,
    });
    const resultado = await this.enviarA(para, aviso, [], EVENTO_AVISO_INICIO);

    await this.trazaDeEnvio(procesoId, ENTIDAD_CORREO_PUBLICADOR, 'NOTIFICAR', acceso, {
      actividad: NUMERAL_RP,
      contrato: contrato.numero,
      para,
      publicador,
      contratista,
      otros,
      noSalio: resultado.noSalio,
      fechaInicio: dto.fechaInicio,
      mensaje: dto.mensaje?.trim() || null,
    });

    return { ...(await this.estado(procesoId, acceso)), envio: { ...resultado, adjuntos: [], quedanFuera: [] } };
  }

  /** Cada destinatario por separado: notifications-service no maneja copia. */
  private async enviarA(
    para: string[],
    aviso: { titulo: string; mensaje: string },
    adjuntos: AdjuntoCorreo[],
    evento: string,
  ): Promise<Omit<ResultadoEnvio, 'adjuntos' | 'quedanFuera'>> {
    const noSalio: string[] = [];
    for (const correo of para) {
      if (!(await this.campana.correoConAdjuntos(correo, aviso, adjuntos, evento))) noSalio.push(correo);
    }
    return { enviado: noSalio.length < para.length, para, noSalio };
  }

  /** Lo que cabe en el correo, leído del disco; lo demás se nombra en el texto. */
  private async adjuntosDelCorreo(documentos: Documento[]) {
    const conArchivo = documentos
      .filter((d) => !!d.archivoUrl)
      .map((d) => ({ doc: d, nombre: d.archivoNombreOriginal ?? d.nombre, tamano: Number(d.archivoTamano ?? 0) }));
    const { caben, quedanFuera } = repartirEnElCorreo(conArchivo);
    const adjuntos: AdjuntoCorreo[] = [];
    const noLeidos: string[] = [];
    for (const { doc, nombre } of caben) {
      try {
        const contenido = await readFile(join(STORAGE_PATH, basename(doc.archivoUrl!)));
        adjuntos.push({
          filename: nombre,
          contentBase64: contenido.toString('base64'),
          ...(doc.archivoMimeType ? { contentType: doc.archivoMimeType } : {}),
        });
      } catch (error: any) {
        this.logger.warn(`No se pudo leer ${nombre} para el correo: ${error.message}`);
        noLeidos.push(nombre);
      }
    }
    return { adjuntos, fuera: [...quedanFuera.map((d) => d.nombre), ...noLeidos] };
  }

  private datosDelContrato(contrato: Contrato, proceso: Proceso | null): DatosDelContrato {
    return {
      contrato: contrato.numero ?? null,
      objeto: contrato.objeto ?? proceso?.objeto ?? null,
      radicado: proceso?.radicado ?? null,
      contratista: contrato.contratistaNombre ?? null,
      valor: contrato.valor != null ? Number(contrato.valor) : null,
    };
  }

  /** Los buzones de Configuración (migración 176); sin la tabla, ninguno. */
  private async buzones(): Promise<Map<string, string>> {
    try {
      const filas: { clave: string; correo: string | null }[] = await this.dataSource.query(
        `SELECT clave, correo FROM hiring.correos_institucionales WHERE clave = ANY($1)`,
        [[CLAVE_CORREO_PRESUPUESTO, CLAVE_CORREO_PUBLICADOR]],
      );
      return new Map(filas.filter((f) => f.correo).map((f) => [f.clave, f.correo!]));
    } catch (error: any) {
      this.logger.warn(`No se pudieron leer los correos institucionales: ${error.message}`);
      return new Map();
    }
  }

  /** El acto de adjudicación sin revocar: en la Directa trae el correo del contratista (7.3). */
  private actoVigente(procesoId: string) {
    return this.dataSource
      .getRepository(ActoAdjudicacion)
      .findOne({ where: { procesoId, revocadoAt: IsNull() }, order: { fechaActo: 'DESC' } });
  }

  /** El historial de correos de la 8.3, el más reciente primero. */
  private async envios(procesoId: string): Promise<EnvioDeLaActividad[]> {
    const filas = await this.dataSource.getRepository(Trazabilidad).find({
      where: { procesoId, entidad: In([ENTIDAD_CORREO_PRESUPUESTO, ENTIDAD_CORREO_PUBLICADOR]) },
      order: { createdAt: 'DESC' },
    });
    return filas.map((f) => {
      const d = (f.detalle ?? {}) as Record<string, any>;
      return {
        tipo: f.entidad === ENTIDAD_CORREO_PUBLICADOR ? 'PUBLICADOR' : 'PRESUPUESTO',
        fecha: f.createdAt,
        usuario: f.usuarioNombre ?? null,
        para: d.para ?? [],
        noSalio: d.noSalio ?? [],
        documentos: d.documentos ?? [],
        quedanFuera: d.quedanFuera ?? [],
        fechaInicio: d.fechaInicio ?? null,
      };
    });
  }

  private trazaDeEnvio(
    procesoId: string,
    entidad: string,
    accion: AccionTraza,
    acceso: HiringAccess,
    detalle: Record<string, unknown>,
  ) {
    return this.dataSource.getRepository(Trazabilidad).save(
      this.dataSource.getRepository(Trazabilidad).create({
        procesoId,
        entidad,
        accion,
        detalle,
        usuarioNombre: acceso.userName,
        usuarioId: acceso.userId,
      } as Partial<Trazabilidad>),
    );
  }

  // ------------------------------------- el ciclo de antes (trámites viejos) --

  /** Radica la solicitud del RP ante la Dirección Financiera. */
  async solicitar(procesoId: string, dto: SolicitarRpDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const contrato = await this.exigirContratoSuscrito(em, procesoId);

      if (await this.rpVigente(contrato.id, em)) {
        throw new ConflictException(
          'El contrato ya tiene un registro presupuestal en trámite o expedido',
        );
      }

      const cdp = await this.exigirCdpExpedido(em, procesoId);
      const rubro = dto.rubro?.trim() || cdp.rubro || null;
      const valor = dto.valor ?? contrato.valor;
      const contradiccion = contradiceElCdp({ valor: Number(valor), rubro }, cdp);
      if (contradiccion) throw new BadRequestException(contradiccion);

      const rp = await em.save(
        em.create(RegistroPresupuestal, {
          contratoId: contrato.id,
          // Sin rubro escrito se toma el del CDP: es el único que puede ser.
          rubro,
          valor,
          vigenciaFiscal: dto.vigenciaFiscal ?? null,
          estado: 'SOLICITADO' as const,
          solicitadoPor: acceso.userName,
          solicitadoAt: new Date(),
        } as Partial<RegistroPresupuestal>),
      );

      await this.marcarActividad(em, procesoId, contrato.id, acceso);

      await this.traza(em, procesoId, rp.id, 'SOLICITAR', acceso, {
        actividad: NUMERAL_RP,
        contrato: contrato.numero,
        rubro: dto.rubro,
      });
    });

    return this.estado(procesoId, acceso);
  }

  /** La Financiera confirma que hay disponibilidad para comprometer. */
  async verificar(procesoId: string, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const contrato = await this.exigirContratoSuscrito(em, procesoId);
      const rp = await this.exigirRp(contrato.id, em);

      this.exigirTransicion(rp.estado, 'VERIFICADO');

      rp.estado = 'VERIFICADO';
      await em.save(rp);

      await this.traza(em, procesoId, rp.id, 'VERIFICAR', acceso, {
        actividad: NUMERAL_RP,
        contrato: contrato.numero,
      });
    });

    return this.estado(procesoId, acceso);
  }

  /**
   * Expide el RP con su número y su soporte.
   *
   * Con esto el compromiso queda firme: el número y la fecha son lo que lo hace
   * verificable ante los entes de control, así que no son opcionales.
   */
  async expedir(
    procesoId: string,
    dto: ExpedirRpDto,
    soporte: ArchivoCargado | null,
    hash: string | null,
    acceso: HiringAccess,
  ) {
    await this.dataSource.transaction(async (em) => {
      const contrato = await this.exigirContratoSuscrito(em, procesoId);
      const rp = await this.exigirRp(contrato.id, em);

      this.exigirTransicion(rp.estado, 'EXPEDIDO');
      this.validarFecha(dto.fechaExpedicion);

      const cdp = await this.exigirCdpExpedido(em, procesoId);
      const contradiccion = contradiceElCdp(
        { valor: Number(dto.valor), rubro: dto.rubro?.trim() || rp.rubro },
        cdp,
      );
      if (contradiccion) throw new BadRequestException(contradiccion);

      if (soporte && hash) {
        const expediente = await em.findOne(Expediente, { where: { procesoId } });
        if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

        const doc = await this.guardarDocumento(
          em,
          expediente.id,
          `Contrato ${contrato.numero} · registro presupuestal ${dto.numero}`,
          soporte,
          hash,
          acceso,
        );
        rp.documentoId = doc.id;
      }

      rp.estado = 'EXPEDIDO';
      rp.numero = dto.numero;
      rp.valor = dto.valor;
      rp.fechaExpedicion = dto.fechaExpedicion;
      if (dto.rubro) rp.rubro = dto.rubro;
      if (dto.vigenciaFiscal) rp.vigenciaFiscal = dto.vigenciaFiscal;
      rp.expedidoPor = acceso.userName;
      await em.save(rp);

      await this.marcarActividad(em, procesoId, contrato.id, acceso, dto.firma);

      await this.traza(em, procesoId, rp.id, 'EXPEDIR', acceso, {
        actividad: NUMERAL_RP,
        contrato: contrato.numero,
        numero: dto.numero,
        valor: dto.valor,
        cubreElContrato: cubreElContrato(dto.valor, contrato.valor),
      });
    });

    return this.estado(procesoId, acceso);
  }

  /** La Financiera no encuentra disponibilidad; se dice por qué. */
  async rechazar(procesoId: string, dto: RechazarRpDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const contrato = await this.exigirContratoSuscrito(em, procesoId);
      const rp = await this.exigirRp(contrato.id, em);

      this.exigirTransicion(rp.estado, 'RECHAZADO');

      rp.estado = 'RECHAZADO';
      rp.observaciones = dto.observaciones;
      await em.save(rp);

      await this.marcarActividad(em, procesoId, contrato.id, acceso);

      await this.traza(em, procesoId, rp.id, 'RECHAZAR', acceso, {
        actividad: NUMERAL_RP,
        contrato: contrato.numero,
        observaciones: dto.observaciones,
      });
    });

    return this.estado(procesoId, acceso);
  }

  // ----------------------------------------------------------- auxiliares --

  private exigirTransicion(desde: EstadoRp, hacia: EstadoRp) {
    if (puedeTransicionar(desde, hacia)) return;

    if (desde === 'SOLICITADO' && hacia === 'EXPEDIDO') {
      throw new ConflictException(
        'El registro presupuestal se verifica antes de expedirse: es lo que certifica que hay recursos que comprometer',
      );
    }
    throw new ConflictException(
      `Un registro presupuestal ${desde.toLowerCase()} no puede pasar a ${hacia.toLowerCase()}`,
    );
  }

  /** El acto ya ocurrió; no se expide hacia el futuro. */
  private validarFecha(fecha: string) {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

    if (fecha > hoy) {
      throw new BadRequestException(
        'La fecha de expedición no puede ser posterior a hoy: es la del registro ya expedido',
      );
    }
  }

  /**
   * La actividad se cumple cuando el RP queda expedido.
   *
   * Solo ahí se pregunta por aprobación o firma (EFDS-1183, EFDS-2070): antes
   * de expedirse la actividad ni siquiera se da por hecha, así que exigir la
   * firma en la radicación o la verificación sería pedirla por algo que
   * todavía no cierra nada.
   */
  private async marcarActividad(
    em: EntityManager,
    procesoId: string,
    contratoId: string,
    acceso: HiringAccess,
    firma?: FirmaOtpDto,
  ) {
    const rp = await this.rpVigente(contratoId, em);
    const aprobado = rp?.estado === 'EXPEDIDO';

    if (!aprobado) {
      const actividad = await em
        .getRepository(ProcesoActividad)
        .findOne({ where: { procesoId, numeral: NUMERAL_RP } });

      if (!actividad) {
        await em.save(
          em.create(ProcesoActividad, {
            procesoId,
            numeral: NUMERAL_RP,
            estado: 'BORRADOR' as any,
            datos: {},
          }),
        );
        return;
      }

      actividad.estado = 'BORRADOR' as any;
      actividad.revisadoPor = null;
      actividad.revisadoAt = null;
      await em.save(actividad);
      return;
    }

    if (await this.cierre.exigeFirma(em, NUMERAL_RP)) {
      this.cierre.exigirFirmaValida(firma);
    }

    const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
    await this.cierre.resolverCierre(
      em,
      procesoId,
      NUMERAL_RP,
      proceso?.modalidad ?? null,
      acceso,
      firma,
    );
  }

  /**
   * El RP en trámite o expedido; los rechazados y anulados no cuentan.
   *
   * Solo el del contrato: desde EFDS-1176 cada adición trae el suyo, y sin el
   * filtro esta consulta empezaría a devolver cualquiera de los dos.
   */
  rpVigente(contratoId: string, em?: EntityManager) {
    const manager = em ?? this.dataSource.manager;
    return manager
      .getRepository(RegistroPresupuestal)
      .createQueryBuilder('rp')
      .where('rp.contrato_id = :contratoId', { contratoId })
      .andWhere("rp.estado NOT IN ('RECHAZADO', 'ANULADO')")
      .andWhere('rp.modificacion_id IS NULL')
      .getOne();
  }

  /**
   * El CDP expedido del proceso, contra el que se compromete el RP.
   *
   * El del proceso y no el de una adición (`modificacion_id` nulo): las
   * adiciones traen su propio CDP y su propio RP.
   */
  private async exigirCdpExpedido(em: EntityManager, procesoId: string) {
    // Desde la 152 pueden ser varios: el RP se compara contra lo que suman.
    const cdps = await em.getRepository(Cdp).find({
      where: { procesoId, estado: 'EXPEDIDO', modificacionId: IsNull() },
    });
    if (cdps.length === 0) {
      throw new ConflictException(
        'El proceso no tiene CDP expedido: el RP compromete lo que el CDP certificó (4.2)',
      );
    }
    const { numero, valor, rubro, rubros } = respaldoDeLosCdp(cdps);
    return { numero, valor, rubro, rubros };
  }

  private async exigirRp(contratoId: string, em?: EntityManager) {
    const rp = await this.rpVigente(contratoId, em);
    if (!rp) throw new NotFoundException('El contrato no tiene registro presupuestal en trámite');
    return rp;
  }

  private async contratoDelProceso(em: EntityManager, procesoId: string, bloquear = false) {
    const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');

    const consulta = em
      .getRepository(Contrato)
      .createQueryBuilder('c')
      .where('c.proceso_id = :procesoId', { procesoId })
      .andWhere("c.estado <> 'RECHAZADO'");

    if (bloquear) consulta.setLock('pessimistic_write');

    return consulta.getOne();
  }

  /** Bloquea la fila salvo que se pida lo contrario; el bloqueo exige que `em` sea de una transacción. */
  private async exigirContratoSuscrito(em: EntityManager, procesoId: string, bloquear = true) {
    const contrato = await this.contratoDelProceso(em, procesoId, bloquear);
    if (!contrato) throw new NotFoundException('El proceso todavía no tiene contrato: se genera en la 8.1');

    if (!admiteRp(contrato.estado)) {
      throw new ConflictException(
        'El contrato todavía no está suscrito: el registro presupuestal compromete recursos con quien ya firmó',
      );
    }

    return contrato;
  }

  private guardarDocumento(
    em: EntityManager,
    expedienteId: string,
    nombre: string,
    archivo: ArchivoCargado,
    hash: string,
    acceso: HiringAccess,
  ) {
    return em.save(
      em.create(Documento, {
        expedienteId,
        numeral: NUMERAL_RP,
        tipo: 'ADJUNTO',
        nombre,
        archivoUrl: `hiring/files/${archivo.filename}`,
        archivoNombreOriginal: archivo.originalname,
        archivoMimeType: archivo.mimetype,
        archivoTamano: archivo.size,
        hashSha256: hash,
        subidoPor: acceso.userName,
      } as Partial<Documento>),
    );
  }

  private traza(
    em: EntityManager,
    procesoId: string,
    entidadId: string,
    accion: AccionTraza,
    acceso: HiringAccess,
    detalle: Record<string, unknown>,
  ) {
    return em.save(
      em.create(Trazabilidad, {
        procesoId,
        entidadId,
        entidad: 'registro_presupuestal',
        accion,
        detalle,
        usuarioNombre: acceso.userName,
        usuarioId: acceso.userId,
      } as Partial<Trazabilidad>),
    );
  }
}
