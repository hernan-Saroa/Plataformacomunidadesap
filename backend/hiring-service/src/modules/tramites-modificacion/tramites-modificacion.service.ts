import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { esSuperAdmin, HiringAccess } from '../../auth/hiring-access';
import { AlcanceService } from '../../auth/alcance.service';
import { Accion } from '../../auth/alcance';
import { Cdp } from '../../entities/cdp.entity';
import { Contrato } from '../../entities/contrato.entity';
import { Documento } from '../../entities/documento.entity';
import { DocumentoRequerido } from '../../entities/documento-requerido.entity';
import { Expediente } from '../../entities/expediente.entity';
import {
  ModificacionContrato,
  NUMERAL_MODIFICACIONES,
} from '../../entities/modificacion-contrato.entity';
import { Proceso } from '../../entities/proceso.entity';
import { RegistroPresupuestal } from '../../entities/registro-presupuestal.entity';
import { SupervisionContrato } from '../../entities/supervision-contrato.entity';
import {
  CampoContratoPasado,
  ClaseDocumentoTramite,
  DocumentoTramiteModificacion,
  EventoTramiteModificacion,
  FaseCadenaModificacion,
  RondaModificacion,
  TipoDeModificacion,
  TramiteModificacion,
} from '../../entities/tramite-modificacion.entity';
import { ModificacionesService } from '../modificaciones/modificaciones.service';
import { ESTADOS_QUE_ADMITEN_MODIFICACION } from '../modificaciones/reglas-por-tipo';
import { Campana } from '../notificaciones/campana';
import { camposPara, validarDatosPasado } from './contrato-pasado';
import { PuestoDeTramite } from '../../entities/tramite-cadena.entity';
import { AsignarPuestosDto, CorregirEnRevisionDto, DecidirEnTramiteDto, ReasignarPuestoDto } from '../tramites-cadena/dto';
import {
  accionesQuePuede,
  anularPendientes,
  aQuienDevuelve,
  decidirEnTramite,
  leToca,
  motivoParaNoCorregirEnTramite,
  motivoParaNoDecidirEnTramite,
  pendienteDe,
} from '../tramites-cadena/motor';
import { TramitesCadenaService } from '../tramites-cadena/tramites-cadena.service';
import { avisoDeDevolucion, destinatariosDeDevolucion, quienesDecidieron } from '../tramites-cadena/aviso-de-devolucion';
import {
  CambioDto,
  CerrarModificacionDto,
  PerfeccionarModificacionDto,
  PublicarModificacionTramiteDto,
  RadicarModificacionDto,
  RecibirNotificacionDto,
  ReenviarModificacionDto,
} from './dto/tramites-modificacion.dto';
import {
  ESTADOS_FINALES,
  NOMBRE_ESTADO,
  porQueNoAdmiteEfecto,
  porQueNoAdmiteOtraSolicitud,
  porQueNoSeCombinan,
  radicadoDe,
  requisitosPara,
  requisitosQueFaltan,
} from './reglas';

/** Un archivo que multer ya dejó en disco. */
/** El campo del multipart de radicar que lleva los documentos adicionales (MEJ-006). */
export const CAMPO_ADICIONAL = 'adicional';

export interface ArchivoSubido {
  fieldname: string;
  filename: string;
  originalname: string;
  mimetype: string;
  size: number;
  hash: string;
}

/** Hasta dónde llega el área: después de perfeccionada ya no se desiste. */
const SE_PUEDE_DESISTIR = ['RADICADA', 'EN_REVISION', 'DEVUELTA', 'MINUTA', 'EN_VISTO_BUENO', 'EN_FIRMA'];

/**
 * El trámite de modificaciones contractuales fuera del proceso (150).
 *
 * Dos caminos según el vínculo, que se decide al radicar y no cambia:
 *
 *   sin contrato  RADICADA → RECIBIDA. Una notificación: Contratación la da por
 *                 recibida y tramita por fuera.
 *   con contrato  RADICADA → (asignar) EN_REVISION ⇄ DEVUELTA → MINUTA →
 *                 EN_VISTO_BUENO ⇄ MINUTA → EN_FIRMA → PERFECCIONADA →
 *                 PUBLICADA. Cambia el contrato al perfeccionarse.
 *
 * Cualquiera de los dos puede terminar DESISTIDA (el área) o NEGADA (un
 * escalón que niega).
 */
@Injectable()
export class TramitesModificacionService {
  private readonly logger = new Logger(TramitesModificacionService.name);
  private readonly campana: Campana;

  constructor(
    private readonly dataSource: DataSource,
    private readonly modificaciones: ModificacionesService,
    private readonly alcance: AlcanceService,
    private readonly cadenas: TramitesCadenaService,
  ) {
    this.campana = new Campana(dataSource, this.logger);
  }

  // ------------------------------------------------------- para radicar --

  /** Los tipos activos y los documentos de la 9.5, para armar el formulario. */
  async paraRadicar() {
    const tipos = await this.dataSource.getRepository(TipoDeModificacion).find({
      where: { activo: true },
      order: { orden: 'ASC', nombre: 'ASC' },
    });
    const requisitos = await this.requisitos();
    const campos = camposPara(await this.camposPasado(), 'MODIFICACION');
    return {
      campos: campos.map((c) => ({
        codigo: c.codigo,
        etiqueta: c.etiqueta,
        ayuda: c.ayuda,
        tipo: c.tipo,
        obligatorio: c.obligatorio,
      })),
      tipos: tipos.map((t) => ({
        codigo: t.codigo,
        nombre: t.nombre,
        descripcion: t.descripcion,
        efecto: t.efecto,
        vaSola: t.vaSola,
      })),
      requisitos: requisitos.map((r) => ({
        id: r.id,
        nombre: r.nombre,
        descripcion: r.descripcion ?? null,
        obligatorio: r.obligatorio,
        plantillaCodigo: r.plantillaCodigo,
        tiposModificacion: r.tiposModificacion ?? [],
        contratoPasado: r.contratoPasado ?? 'AMBOS',
      })),
    };
  }

  /**
   * Los contratos de la plataforma que se pueden modificar, para elegir uno.
   *
   * Solo los firmados por las dos partes y todavía en ejecución (o suspendidos,
   * que admiten la reanudación). `texto` filtra por número del contrato,
   * radicado del proceso, contratista u objeto: la gente busca por lo que
   * recuerda, no siempre por el número del contrato.
   */
  async contratosModificables(texto?: string) {
    const limpio = (texto ?? '').trim();
    const patron = limpio ? `%${limpio.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;

    const filas: Record<string, any>[] = await this.dataSource.query(
      `SELECT c.id, c.numero, c.objeto, c.estado, c.valor,
              c.contratista_nombre AS "contratistaNombre",
              c.contratista_documento AS "contratistaDocumento",
              p.radicado AS "radicadoProceso"
         FROM hiring.contratos c
         LEFT JOIN hiring.procesos p ON p.id = c.proceso_id
        WHERE c.estado = ANY($1)
          AND ($2::text IS NULL
               OR c.numero ILIKE $2 OR p.radicado ILIKE $2
               OR c.contratista_nombre ILIKE $2 OR c.contratista_documento ILIKE $2
               OR c.objeto ILIKE $2)
        ORDER BY c.generado_at DESC
        LIMIT 50`,
      [ESTADOS_QUE_ADMITEN_MODIFICACION, patron],
    );
    return filas.map((f) => ({ ...f, valor: Number(f.valor) }));
  }

  /**
   * El contrato de la plataforma con ese número, si lo hay, y qué tipos admite.
   *
   * Es lo que decide el vínculo: si no aparece, la modificación se radica como
   * notificación de un contrato antiguo.
   */
  async buscarContrato(numero: string) {
    const limpio = (numero ?? '').trim();
    if (!limpio) throw new BadRequestException('Escribe el número del contrato');

    const contrato = await this.dataSource
      .getRepository(Contrato)
      .createQueryBuilder('c')
      .where('upper(trim(c.numero)) = upper(:numero)', { numero: limpio })
      .andWhere("c.estado <> 'RECHAZADO'")
      .getOne();
    if (!contrato) return { encontrado: false as const, numero: limpio };

    const proceso = await this.dataSource.getRepository(Proceso).findOne({ where: { id: contrato.procesoId } });
    const suspension = await this.modificaciones.suspensionVigente(this.dataSource.manager, contrato.id);
    const tipos = await this.dataSource.getRepository(TipoDeModificacion).find({
      where: { activo: true },
      order: { orden: 'ASC' },
    });

    return {
      encontrado: true as const,
      numero: contrato.numero,
      contrato: {
        id: contrato.id,
        numero: contrato.numero,
        objeto: contrato.objeto,
        estado: contrato.estado,
        valor: contrato.valor,
        plazoDias: contrato.plazoDias,
        contratistaNombre: contrato.contratistaNombre,
        contratistaDocumento: contrato.contratistaDocumento,
        procesoId: contrato.procesoId,
        radicadoProceso: proceso?.radicado ?? null,
        suspendido: suspension !== null,
      },
      tipos: tipos.map((t) => {
        const motivo = porQueNoAdmiteEfecto(
          { estado: contrato.estado, suspendido: suspension !== null },
          t.efecto,
        );
        return { codigo: t.codigo, puede: motivo === null, motivo };
      }),
    };
  }

  /**
   * Lo que pide la asignación (157): los puestos que nombran las cadenas de
   * las modificaciones más el que elabora la minuta, y quiénes pueden ocuparlos.
   */
  async candidatos() {
    const { elaboraId, puestos } = await this.cadenas.puestosQuePide(this.dataSource.manager, 'MOD');
    return { elaboraId, puestos, candidatos: await this.cadenas.candidatosConCarga('MOD') };
  }

  // ----------------------------------------------------------- consulta --

  /**
   * La bandeja. Contratación ve todas; el área, las que radicó o las de los
   * procesos que creó; el abogado y el revisor, también las suyas.
   */
  async bandeja(acceso: HiringAccess) {
    const verTodo =
      esSuperAdmin(acceso) ||
      (await this.puede(acceso, 'decidir')) ||
      (await this.puede(acceso, 'aprobar'));

    const consulta = this.dataSource
      .getRepository(TramiteModificacion)
      .createQueryBuilder('t')
      .orderBy('t.radicada_at', 'DESC');

    if (!verTodo) {
      consulta.where(
        `(t.radicada_por_id = :uid OR t.abogado_id = :uid OR t.revisor_id = :uid
          OR t.id IN (SELECT tramite_modificacion_id FROM hiring.puestos_tramite WHERE usuario_id = :uid)
          OR t.proceso_id IN (SELECT id FROM hiring.procesos WHERE created_by = :nombre))`,
        { uid: acceso.userId, nombre: acceso.userName },
      );
    }

    const tramites = await consulta.getMany();
    const nombres = await this.nombresDeTipos();
    const pendientes = await this.pendientesDe(tramites, acceso);

    return tramites.map((t) => ({
      ...this.resumen(t, nombres),
      meToca: pendientes.has(t.id),
    }));
  }

  async detalle(id: string, acceso: HiringAccess) {
    const em = this.dataSource.manager;
    const tramite = await this.exigirTramite(em, id);
    await this.exigirVer(tramite, acceso);

    const nombres = await this.nombresDeTipos();
    const cambios = tramite.contratoId
      ? await em.getRepository(ModificacionContrato).find({ where: { tramiteId: id }, order: { createdAt: 'ASC' } })
      : [];
    const contrato = tramite.contratoId
      ? await em.getRepository(Contrato).findOne({ where: { id: tramite.contratoId } })
      : null;
    const documentos = await em.getRepository(DocumentoTramiteModificacion).find({
      where: { tramiteId: id },
      order: { createdAt: 'ASC' },
    });
    const requisitos = requisitosPara(await this.requisitos(), tramite.tipos, !tramite.contratoId);
    const campos = tramite.contratoId ? [] : await this.camposPasado();
    const rondas = await em.getRepository(RondaModificacion).find({
      where: { tramiteId: id },
      order: { iniciadaAt: 'ASC' },
    });
    const eventos = await em.getRepository(EventoTramiteModificacion).find({
      where: { tramiteId: id },
      order: { at: 'ASC' },
    });
    const ocupantes = await this.cadenas.ocupantes(em, { modificacionId: id });
    const cdps = cambios.length
      ? await em.getRepository(Cdp).find({ where: { modificacionId: In(cambios.map((c) => c.id)) } })
      : [];

    const vigentes = documentos.filter((d) => d.vigente);
    return {
      ...this.resumen(tramite, nombres),
      justificacion: tramite.justificacion,
      datosContrato: tramite.datosContrato,
      // Las etiquetas de lo que se contó del contrato pasado, también de los
      // campos que después se retiraron.
      camposContrato: campos.map((c) => ({ codigo: c.codigo, etiqueta: c.etiqueta, tipo: c.tipo })),
      contrato: contrato
        ? {
            id: contrato.id,
            numero: contrato.numero,
            objeto: contrato.objeto,
            estado: contrato.estado,
            valor: contrato.valor,
            plazoDias: contrato.plazoDias,
            contratistaNombre: contrato.contratistaNombre,
            procesoId: contrato.procesoId,
          }
        : null,
      cambios: cambios.map((c) => ({
        id: c.id,
        tipoCodigo: c.tipoCodigo,
        tipoNombre: nombres.get(c.tipoCodigo ?? '') ?? c.tipo,
        efecto: c.tipo,
        estado: c.estado,
        valorAdicionado: c.valorAdicionado,
        cdp: cdps.find((x) => x.modificacionId === c.id)
          ? {
              numero: cdps.find((x) => x.modificacionId === c.id)!.numero,
              valor: cdps.find((x) => x.modificacionId === c.id)!.valor,
              estado: cdps.find((x) => x.modificacionId === c.id)!.estado,
            }
          : null,
        diasProrroga: c.diasProrroga,
        cesionarioNombre: c.cesionarioNombre,
        cesionarioDocumento: c.cesionarioDocumento,
        suspensionDesde: c.suspensionDesde,
        suspensionHasta: c.suspensionHasta,
        reanudadaEl: c.reanudadaEl,
        terminacionCausal: c.terminacionCausal,
        terminacionEl: c.terminacionEl,
        descripcion: c.descripcion,
        valorAntes: c.valorContratoAntes,
        valorDespues: c.valorContratoDespues,
        plazoAntes: c.plazoDiasAntes,
        plazoDespues: c.plazoDiasDespues,
      })),
      requisitos: requisitos.map((r) => {
        const cargado = vigentes.find((d) => d.clase === 'REQUISITO' && d.requisitoId === r.id);
        return {
          id: r.id,
          nombre: r.nombre,
          descripcion: r.descripcion ?? null,
          obligatorio: r.obligatorio,
          plantillaCodigo: r.plantillaCodigo,
          documento: cargado ? this.verDocumento(cargado) : null,
        };
      }),
      // Para advertir al asignar o reasignar a quien ya ocupa ese puesto en el proceso (MEJ-019).
      puestosDelProceso: await this.cadenas.puestosDelProceso(tramite.procesoId),
      // Un adicional (MEJ-006) lo retira quien lo cargó: se dice aquí para no ofrecérselo a otros.
      documentos: documentos.map((d) => ({
        ...this.verDocumento(d),
        ...(d.clase === 'OTRO' ? { retirable: d.subidoPor === acceso.userName || esSuperAdmin(acceso) } : {}),
      })),
      puestos: ocupantes.map((o) => ({
        puestoId: o.puestoId,
        puesto: o.puestoNombre,
        usuarioId: o.usuarioId,
        nombre: o.usuarioNombre,
      })),
      rondas: rondas.map((r) => ({
        id: r.id,
        fase: r.fase,
        ronda: r.ronda,
        estado: r.estado,
        escalonActual: r.escalonActual,
        cadenaNombre: r.cadenaNombre,
        escalones: r.escalones,
        iniciadaAt: r.iniciadaAt,
        cerradaAt: r.cerradaAt,
      })),
      eventos: eventos.map((e) => ({
        id: e.id,
        accion: e.accion,
        observaciones: e.observaciones,
        detalle: e.detalle,
        por: e.por,
        at: e.at,
      })),
      acciones: await this.accionesPara(tramite, rondas, ocupantes, acceso),
    };
  }

  // ------------------------------------------------------------ radicar --

  async radicar(dto: RadicarModificacionDto, archivos: ArchivoSubido[], acceso: HiringAccess) {
    // Contrato pasado (156): lo dice quien radica; sin decirlo, como antes.
    const pasado = dto.contratoPasado ?? !dto.contratoId;
    if (pasado && dto.contratoId) {
      throw new BadRequestException('Un contrato pasado no se vincula a uno de la plataforma');
    }
    if (!pasado && !dto.contratoId) {
      throw new BadRequestException('Busca el contrato de la plataforma, o radícalo como contrato pasado');
    }
    if (!esSuperAdmin(acceso) && !(await this.puede(acceso, 'editar'))) {
      // Quien creó el proceso también radica, aunque no sea del área radicadora.
      const creador = dto.contratoId ? await this.creadorDelProceso(dto.contratoId) : null;
      if (!creador || creador !== acceso.userName) {
        throw new ForbiddenException('Radica una modificación el área radicadora o quien creó el proceso');
      }
    }

    const id = await this.dataSource.transaction(async (em) => {
      const tipos = await this.tiposDe(em, dto.cambios.map((c) => c.tipo));
      const combinacion = porQueNoSeCombinan(tipos);
      if (combinacion) throw new BadRequestException(combinacion);

      const requisitos = requisitosPara(await this.requisitos(em), tipos.map((t) => t.codigo), pasado);

      let datosPasado: Record<string, string | number> = {};
      if (pasado) {
        const enPlataforma = await em
          .getRepository(Contrato)
          .createQueryBuilder('c')
          .where('upper(trim(c.numero)) = upper(:numero)', { numero: dto.contratoNumero.trim() })
          .andWhere("c.estado <> 'RECHAZADO'")
          .getOne();
        if (enPlataforma) {
          throw new ConflictException(
            `El contrato ${enPlataforma.numero} está en la plataforma: radica la modificación como contrato de la plataforma`,
          );
        }
        const { datos, problemas } = validarDatosPasado(
          camposPara(await this.camposPasado(em), 'MODIFICACION'),
          dto.datosContrato,
        );
        if (problemas.length) throw new BadRequestException(problemas.join('. '));
        datosPasado = datos;
      }
      // Los adicionales (MEJ-006 de QA, 04/12) llegan en el campo `adicional`:
      // no responden a ningún requisito y no cuentan para radicar.
      const adicionales = archivos.filter((a) => a.fieldname === CAMPO_ADICIONAL);
      archivos = archivos.filter((a) => a.fieldname !== CAMPO_ADICIONAL);
      const faltan = requisitosQueFaltan(
        requisitos,
        archivos.map((a) => a.fieldname),
      );
      if (faltan.length) throw new BadRequestException(`Faltan documentos: ${faltan.join(', ')}`);
      const sobran = archivos.filter((a) => !requisitos.some((r) => r.id === a.fieldname));
      if (sobran.length) {
        throw new BadRequestException(
          `Hay archivos que no corresponden a ningún documento de estos tipos: ${sobran.map((a) => a.originalname).join(', ')}`,
        );
      }

      let contrato: Contrato | null = null;
      if (dto.contratoId) {
        contrato = await em
          .getRepository(Contrato)
          .createQueryBuilder('c')
          .where('c.id = :id', { id: dto.contratoId })
          .setLock('pessimistic_write')
          .getOne();
        if (!contrato) throw new NotFoundException('El contrato que se quiere vincular no existe');
        if (contrato.numero.trim().toUpperCase() !== dto.contratoNumero.trim().toUpperCase()) {
          throw new BadRequestException('El número no coincide con el del contrato que se vincula');
        }
      }

      // Una sola solicitud en trámite por contrato (AJUSTE-004 de QA): la del
      // contrato vinculado o, en un contrato antiguo, la del mismo número.
      const otras = await em
        .getRepository(TramiteModificacion)
        .createQueryBuilder('t')
        .select(['t.radicado', 't.estado'])
        .where(
          contrato
            ? 't.contrato_id = :id'
            : 't.contrato_id IS NULL AND upper(btrim(t.contrato_numero)) = :numero',
          contrato ? { id: contrato.id } : { numero: dto.contratoNumero.trim().toUpperCase() },
        )
        .getMany();
      const yaHayOtra = porQueNoAdmiteOtraSolicitud(otras);
      if (yaHayOtra) throw new ConflictException(yaHayOtra);

      const [{ n }] = await em.query(`SELECT nextval('hiring.seq_radicado_modificacion')::int AS n`);
      const anio = Number(this.hoy().slice(0, 4));

      const tramite = await em.save(
        em.create(TramiteModificacion, {
          radicado: radicadoDe(anio, n),
          contratoNumero: contrato?.numero ?? dto.contratoNumero.trim(),
          contratoId: contrato?.id ?? null,
          procesoId: contrato?.procesoId ?? null,
          tipos: tipos.map((t) => t.codigo),
          justificacion: dto.justificacion.trim(),
          datosContrato: contrato ? {} : datosPasado,
          estado: 'RADICADA',
          radicadaPor: acceso.userName,
          radicadaPorId: acceso.userId || null,
        } as Partial<TramiteModificacion>),
      );

      if (contrato) {
        const suspension = await this.modificaciones.suspensionVigente(em, contrato.id);
        for (const cambio of dto.cambios) {
          const tipo = tipos.find((t) => t.codigo === cambio.tipo)!;
          const motivo = porQueNoAdmiteEfecto({ estado: contrato.estado, suspendido: suspension !== null }, tipo.efecto);
          if (motivo) throw new ConflictException(`No se puede radicar «${tipo.nombre}»: ${motivo}`);
          await this.crearCambio(em, tramite, contrato, tipo, cambio, suspension?.id ?? null, acceso);
        }
      }

      for (const archivo of archivos) {
        const requisito = requisitos.find((r) => r.id === archivo.fieldname)!;
        await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
      }
      await this.guardarAdicionales(em, tramite.id, adicionales, acceso, dto.descripcionAdicionales ?? null);

      await this.evento(em, tramite.id, 'RADICAR', acceso, null, {
        vinculada: !!contrato,
        tipos: tramite.tipos,
      });
      return tramite.id;
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      await this.cuentasConAccion('decidir'),
      tramite.contratoId ? 'Modificación por asignar' : 'Notificación de modificación',
      `${tramite.radicado}: ${acceso.userName} radicó una modificación del contrato ${tramite.contratoNumero}.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * Un cambio del trámite: una fila de `modificaciones_contrato` en trámite,
   * con los datos que pide su efecto.
   */
  private async crearCambio(
    em: EntityManager,
    tramite: TramiteModificacion,
    contrato: Contrato,
    tipo: TipoDeModificacion,
    cambio: CambioDto,
    suspensionId: string | null,
    acceso: HiringAccess,
  ) {
    const propio: Partial<ModificacionContrato> = {};
    const falta = (que: string) => new BadRequestException(`«${tipo.nombre}» necesita ${que}`);

    switch (tipo.efecto) {
      case 'ADICION':
        if (!cambio.valorAdicionado) throw falta('el valor adicionado');
        if (!cambio.cdp) throw falta('los datos del CDP que respalda el valor adicionado');
        propio.valorAdicionado = cambio.valorAdicionado;
        break;
      case 'PRORROGA':
        if (!cambio.diasProrroga) throw falta('los días de prórroga');
        propio.diasProrroga = cambio.diasProrroga;
        break;
      case 'CESION':
        if (!cambio.cesionario) throw falta('los datos del cesionario');
        propio.cesionarioDocumento = cambio.cesionario.documento.trim();
        propio.cesionarioNombre = cambio.cesionario.nombre.trim();
        propio.cesionarioTipo = cambio.cesionario.tipo;
        break;
      case 'SUSPENSION':
        if (!cambio.suspensionDesde) throw falta('la fecha desde la que se suspende');
        if (cambio.suspensionHasta && cambio.suspensionHasta < cambio.suspensionDesde) {
          throw new BadRequestException('La suspensión no puede terminar antes de empezar');
        }
        propio.suspensionDesde = cambio.suspensionDesde;
        propio.suspensionHasta = cambio.suspensionHasta ?? null;
        break;
      case 'REANUDACION':
        if (!cambio.reanudadaEl) throw falta('la fecha de reanudación');
        if (!suspensionId) throw new ConflictException('El contrato no tiene una suspensión vigente que reanudar');
        propio.reanudadaEl = cambio.reanudadaEl;
        propio.reanudaModificacionId = suspensionId;
        break;
      case 'TERMINACION_ANTICIPADA':
        if (!cambio.terminacionCausal || !cambio.terminacionEl) throw falta('la causal y la fecha de terminación');
        propio.terminacionCausal = cambio.terminacionCausal;
        propio.terminacionEl = cambio.terminacionEl;
        break;
      case 'OTRO':
        if (!cambio.descripcion?.trim()) throw falta('una descripción del cambio');
        break;
      default:
        break;
    }

    const registro = await em.save(
      em.create(ModificacionContrato, {
        contratoId: contrato.id,
        tramiteId: tramite.id,
        tipoCodigo: tipo.codigo,
        tipo: tipo.efecto,
        justificacion: tramite.justificacion,
        descripcion: cambio.descripcion?.trim() || null,
        objetoContrato: contrato.objeto,
        estado: 'EN_TRAMITE',
        solicitadaPor: acceso.userName,
        ...propio,
      } as Partial<ModificacionContrato>),
    );

    // El CDP de la adición se carga, no se solicita (103): lo trae el área.
    if (tipo.efecto === 'ADICION' && cambio.cdp) {
      await em.save(
        em.create(Cdp, {
          procesoId: contrato.procesoId,
          modificacionId: registro.id,
          numero: cambio.cdp.numero.trim(),
          valor: cambio.cdp.valor,
          rubro: cambio.cdp.rubro.trim(),
          fechaExpedicion: cambio.cdp.fechaExpedicion,
          estado: 'EXPEDIDO',
          solicitadoPor: acceso.userName,
          solicitadoAt: new Date(),
          expedidoPor: acceso.userName,
        } as Partial<Cdp>),
      );
    }
  }

  /** Reemplaza o agrega el documento de un requisito mientras el área puede corregir. */
  async subirDocumento(id: string, requisitoId: string, archivo: ArchivoSubido, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (!['RADICADA', 'DEVUELTA'].includes(tramite.estado)) {
        throw new ConflictException(
          'Los documentos se corrigen antes de la asignación o cuando la modificación vuelve al área',
        );
      }
      const requisito = requisitosPara(await this.requisitos(em), tramite.tipos, !tramite.contratoId).find(
        (r) => r.id === requisitoId,
      );
      if (!requisito) throw new NotFoundException('Ese documento no se pide para esta modificación');

      await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
      await this.evento(em, tramite.id, 'CORREGIR_DOCUMENTO', acceso, null, { documento: requisito.nombre });
    });
    return this.detalle(id, acceso);
  }

  // --------------------------------------------------- la notificación --

  /**
   * Documentos adicionales (MEJ-006 de QA, 04/12): lo que ninguna fila pide
   * —una cotización, un concepto financiero—, como «Adjuntar otros
   * documentos» en las actividades. No cuentan para radicar ni para reenviar.
   * Los adjunta quien participa en el trámite mientras no haya terminado.
   */
  async adjuntar(id: string, archivos: ArchivoSubido[], acceso: HiringAccess, descripcion: string | null = null) {
    if (!archivos.length) throw new BadRequestException('Elige al menos un documento');
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirParticipa(em, tramite, acceso);
      const guardados = await this.guardarAdicionales(em, tramite.id, archivos, acceso, descripcion);
      await this.evento(em, tramite.id, 'ADJUNTAR', acceso, null, { documentos: guardados.map((d) => d.nombre) });
    });
    return this.detalle(id, acceso);
  }

  /** Retirar un adicional: solo quien lo cargó, mientras el trámite siga. Se conserva, no vigente. */
  async retirarAdicional(id: string, documentoId: string, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirParticipa(em, tramite, acceso);
      const repo = em.getRepository(DocumentoTramiteModificacion);
      const documento = await repo.findOne({ where: { id: documentoId, tramiteId: id, clase: 'OTRO', vigente: true } });
      if (!documento) throw new NotFoundException('Ese documento adicional no está en la modificación');
      if (documento.subidoPor !== acceso.userName && !esSuperAdmin(acceso)) {
        throw new ForbiddenException('Un documento adicional lo retira quien lo cargó');
      }
      documento.vigente = false;
      await repo.save(documento);
      await this.evento(em, tramite.id, 'RETIRAR_ADICIONAL', acceso, null, { documento: documento.nombre });
    });
    return this.detalle(id, acceso);
  }

  /** Quien participa: el área, quien elabora o un ocupante de los puestos, con el trámite en curso. */
  private async participa(em: EntityManager, tramite: TramiteModificacion, acceso: HiringAccess) {
    if (ESTADOS_FINALES.includes(tramite.estado)) return false;
    if (esSuperAdmin(acceso) || tramite.abogadoId === acceso.userId) return true;
    if (await this.esArea(tramite, acceso)) return true;
    const ocupantes = await this.cadenas.ocupantes(em, { modificacionId: tramite.id });
    return ocupantes.some((o) => o.usuarioId === acceso.userId);
  }

  private async exigirParticipa(em: EntityManager, tramite: TramiteModificacion, acceso: HiringAccess) {
    if (ESTADOS_FINALES.includes(tramite.estado)) {
      throw new ConflictException('La modificación ya terminó: no se le adjuntan documentos');
    }
    if (!(await this.participa(em, tramite, acceso))) {
      throw new ForbiddenException('Adjuntan documentos quienes participan en la modificación');
    }
  }

  /**
   * La descripción (BUG-018 de QA, lote 7) es el nombre del adicional en el
   * trámite —«Concepto financiero»—; sin ella, el del archivo. El archivo
   * conserva su nombre original para descargarlo.
   */
  private async guardarAdicionales(
    em: EntityManager,
    tramiteId: string,
    archivos: ArchivoSubido[],
    acceso: HiringAccess,
    descripcion: string | null = null,
  ) {
    const repo = em.getRepository(DocumentoTramiteModificacion);
    const guardados: DocumentoTramiteModificacion[] = [];
    for (const archivo of archivos) {
      guardados.push(
        await repo.save(
          repo.create({
            tramiteId,
            clase: 'OTRO',
            requisitoId: null,
            nombre: descripcion?.trim() || archivo.originalname,
            archivoUrl: `hiring/files/${archivo.filename}`,
            archivoNombreOriginal: archivo.originalname,
            archivoMimeType: archivo.mimetype,
            archivoTamano: archivo.size,
            hashSha256: archivo.hash,
            version: 1,
            vigente: true,
            subidoPor: acceso.userName,
          }),
        ),
      );
    }
    return guardados;
  }

  /**
   * Dar por recibida la notificación de un contrato pasado. Las evidencias de
   * lo tramitado por fuera son opcionales: quedan como soportes del evento.
   */
  async recibir(id: string, dto: RecibirNotificacionDto, acceso: HiringAccess, evidencias: ArchivoSubido[] = []) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirAccion(acceso, 'decidir', 'Da por recibida una notificación quien asigna las modificaciones');
      if (tramite.contratoId) {
        throw new ConflictException('Esta modificación está vinculada a un contrato: se asigna, no se da por recibida');
      }
      if (tramite.estado !== 'RADICADA') throw new ConflictException('La notificación ya no está pendiente');

      tramite.estado = 'RECIBIDA';
      tramite.notaRecibido = dto.nota?.trim() || null;
      tramite.recibidaPor = acceso.userName;
      tramite.recibidaAt = new Date();
      await this.guardar(em, tramite);
      const guardados = await this.guardarSoportes(em, tramite.id, evidencias, acceso);
      await this.evento(
        em,
        tramite.id,
        'RECIBIR',
        acceso,
        tramite.notaRecibido,
        guardados.length ? { soportes: guardados.map((d) => ({ id: d.id, nombre: d.nombre })) } : {},
      );
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [tramite.radicadaPorId],
      'Notificación recibida',
      `${tramite.radicado}: Contratación recibió la modificación del contrato ${tramite.contratoNumero}.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * Rechazar la notificación de un contrato pasado: «proceso no válido» (156).
   * El contrato no existe, el número no corresponde o no es de Contratación;
   * el motivo le llega al área.
   */
  async rechazar(id: string, dto: CerrarModificacionDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirAccion(acceso, 'decidir', 'Rechaza una notificación quien asigna las modificaciones');
      if (tramite.contratoId) {
        throw new ConflictException('Esta modificación es de un contrato de la plataforma: se niega en su revisión');
      }
      if (tramite.estado !== 'RADICADA') throw new ConflictException('La notificación ya no está pendiente');

      tramite.estado = 'NO_VALIDA';
      tramite.motivoCierre = dto.motivo.trim();
      tramite.cerradaPor = acceso.userName;
      tramite.cerradaAt = new Date();
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'NO_VALIDA', acceso, tramite.motivoCierre);
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [tramite.radicadaPorId],
      'Proceso no válido',
      `${tramite.radicado}: Contratación rechazó la modificación del contrato ${tramite.contratoNumero}: ${tramite.motivoCierre}`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  // ------------------------------------------------------ el flujo --

  async asignar(id: string, dto: AsignarPuestosDto, acceso: HiringAccess) {
    let estado: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirAccion(acceso, 'decidir', 'Asigna las modificaciones quien tenga «decidir» en Modificaciones');
      if (!tramite.contratoId) throw new ConflictException('Una notificación no se asigna: se da por recibida');
      if (tramite.estado !== 'RADICADA') throw new ConflictException('La modificación ya fue asignada');

      const ocupantes = await this.cadenas.asignarPuestos(em, { modificacionId: id }, 'MOD', dto.asignaciones, acceso);
      const { elaboraId } = await this.cadenas.puestosQuePide(em, 'MOD');
      const elabora = ocupantes.find((o) => o.puestoId === elaboraId)!;

      // Quien elabora la minuta y carga en SECOP: lo usan los avisos y la bandeja.
      tramite.abogadoId = elabora.usuarioId;
      tramite.abogadoNombre = elabora.usuarioNombre;
      tramite.revisorId = null;
      tramite.revisorNombre = null;
      tramite.asignadaPor = acceso.userName;
      tramite.asignadaAt = new Date();
      await this.evento(em, tramite.id, 'ASIGNAR', acceso, null, {
        puestos: ocupantes.map((o) => ({ puesto: o.puestoNombre, nombre: o.usuarioNombre })),
      });
      estado = await this.abrirFase(em, tramite, 'REVISION', acceso);
    });

    await this.trasAbrir(id, estado);
    return this.detalle(id, acceso);
  }

  /**
   * Cambiar a quien ocupa un puesto de la modificación ya asignada (BUG-017
   * de QA, lote 7). Lo hace quien asigna, en cualquier momento mientras el
   * trámite siga; exige motivo y queda en el historial. Si el puesto es el
   * que elabora la minuta, el trámite pasa a ese abogado.
   */
  async reasignar(id: string, dto: ReasignarPuestoDto, acceso: HiringAccess) {
    let nuevo: { id: string; nombre: string } | null = null;
    let tramiteRadicado = '';
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirAccion(acceso, 'decidir', 'Reasigna las modificaciones quien tenga «decidir» en Modificaciones');
      if (ESTADOS_FINALES.includes(tramite.estado)) throw new ConflictException('La modificación ya terminó: no se reasigna');
      if (tramite.estado === 'RADICADA') throw new ConflictException('La modificación todavía no está asignada: asígnala');

      const { puesto, antes } = await this.cadenas.reasignarPuesto(
        em,
        { modificacionId: id },
        'MOD',
        dto.puestoId,
        dto.usuarioId,
        acceso,
      );
      const { elaboraId } = await this.cadenas.puestosQuePide(em, 'MOD');
      if (puesto.puestoId === elaboraId) {
        tramite.abogadoId = puesto.usuarioId;
        tramite.abogadoNombre = puesto.usuarioNombre;
        await em.save(tramite);
      }
      await this.evento(em, tramite.id, 'REASIGNAR', acceso, dto.motivo.trim(), {
        puesto: puesto.puestoNombre,
        antes: antes.nombre,
        ahora: puesto.usuarioNombre,
      });
      nuevo = { id: puesto.usuarioId, nombre: puesto.puestoNombre };
      tramiteRadicado = tramite.radicado;
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [nuevo!.id],
      'Te reasignaron una modificación',
      `${tramiteRadicado}: ${acceso.userName} te asignó como ${nuevo!.nombre}. Motivo: ${dto.motivo.trim()}`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * Aprobar, devolver o negar el escalón pendiente de la ronda en curso.
   *
   * La cadena es la plantilla configurada (157): aprobar pasa al siguiente o
   * cierra la fase; devolver a un escalón anterior deja la ronda abierta;
   * devolver al que envió la cierra —en la revisión vuelve al área, en el
   * visto bueno a quien elaboró la minuta—; negar termina la modificación.
   */
  async decidir(id: string, dto: DecidirEnTramiteDto, acceso: HiringAccess, soportes: ArchivoSubido[] = []) {
    const observaciones = dto.observaciones?.trim() || null;
    if (soportes.length && dto.accion === 'APROBAR') {
      throw new BadRequestException('Aprobar no lleva soportes: se adjuntan al devolver o al negar');
    }
    if (dto.accion !== 'APROBAR' && !observaciones) {
      throw new BadRequestException(
        dto.accion === 'DEVOLVER' ? 'Di qué hay que corregir para devolverla' : 'Di por qué se niega la modificación',
      );
    }

    let resultado: ReturnType<typeof decidirEnTramite> | null = null;
    let devueltaA: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      const ronda = await this.rondaEnCurso(em, id);
      if (!ronda) throw new ConflictException('La modificación no está esperando una decisión');

      const ocupantes = await this.cadenas.ocupantes(em, { modificacionId: id });
      const quien = await this.cadenas.quien(acceso, ocupantes);
      const motivo = motivoParaNoDecidirEnTramite({
        escalones: ronda.escalones,
        accion: dto.accion,
        quien,
        permiteMismoAprobador: ronda.permiteMismoAprobador,
        devolverA: dto.devolverA ?? null,
      });
      if (motivo) throw new ForbiddenException(motivo);

      const escalon = pendienteDe(ronda.escalones)!;
      const tras = decidirEnTramite({
        escalones: ronda.escalones,
        vuelveA: ronda.vuelveA ?? [],
        alCorregir: ronda.alCorregir,
        accion: dto.accion,
        quien,
        devolverA: dto.devolverA ?? null,
        ocupantes: this.cadenas.ocupantesDelEscalon(escalon, ocupantes),
        observaciones,
        ahora: new Date().toISOString(),
      });
      resultado = tras;
      ronda.escalones = tras.escalones;
      ronda.vuelveA = tras.vuelveA;
      ronda.estado = tras.ronda === 'EN_CURSO' || tras.ronda === 'APROBADA' || tras.ronda === 'DEVUELTA' || tras.ronda === 'NEGADA'
        ? tras.ronda
        : 'CANCELADA';
      ronda.escalonActual = tras.escalonActual;
      if (tras.resultado !== 'SIGUE') ronda.cerradaAt = new Date();
      await em.save(ronda);

      if (tras.resultado === 'APROBADA') tramite.estado = ronda.fase === 'REVISION' ? 'MINUTA' : 'EN_FIRMA';
      else if (tras.resultado === 'DEVUELTA') tramite.estado = ronda.fase === 'REVISION' ? 'DEVUELTA' : 'MINUTA';
      else if (tras.resultado === 'NEGADA') {
        tramite.estado = 'NEGADA';
        tramite.motivoCierre = observaciones;
        tramite.cerradaPor = acceso.userName;
        tramite.cerradaAt = new Date();
        await this.dejarSinCurso(em, tramite.id);
      }
      await this.guardar(em, tramite);
      const devueltoA = tras.devueltoA ? ronda.escalones.find((e) => e.orden === tras.devueltoA)?.nombre : null;
      if (dto.accion === 'DEVOLVER') {
        devueltaA = devueltoA
          ? `al escalón «${devueltoA}»`
          : ronda.fase === 'REVISION'
            ? 'al área radicadora'
            : 'a quien elabora la minuta';
      }
      const guardados = await this.guardarSoportes(em, tramite.id, soportes, acceso);
      await this.evento(
        em,
        tramite.id,
        dto.accion,
        acceso,
        observaciones,
        {
          fase: ronda.fase,
          escalon: escalon.nombre,
          ...(devueltoA ? { devueltoA } : {}),
          ...(guardados.length ? { soportes: guardados.map((d) => ({ id: d.id, nombre: d.nombre })) } : {}),
        },
        ronda.id,
        escalon.orden,
      );
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    const t = resultado as ReturnType<typeof decidirEnTramite> | null;
    if (t?.resultado === 'SIGUE' && t.activado !== null) await this.avisarPendiente(id);
    if (devueltaA) {
      // Una devolución, a donde vaya, se le cuenta a todos los que participan
      // (MEJ-025), también a quien la recibe de vuelta.
      await this.avisarDevolucion(tramite, acceso, observaciones, devueltaA);
    } else if (tramite.estado === 'NEGADA' || tramite.estado === 'EN_FIRMA') {
      await this.avisarA(
        [tramite.radicadaPorId],
        tramite.estado === 'EN_FIRMA' ? 'Modificación lista para firma' : 'Modificación negada',
        `${tramite.radicado} (contrato ${tramite.contratoNumero}): ${NOMBRE_ESTADO[tramite.estado]}.`,
        tramite,
      );
    } else if (tramite.estado === 'MINUTA' && t?.resultado === 'APROBADA') {
      await this.avisarA(
        [tramite.abogadoId],
        'Elabora la minuta',
        `${tramite.radicado} (contrato ${tramite.contratoNumero}): la revisión quedó aprobada.`,
        tramite,
      );
    }
    return this.detalle(id, acceso);
  }

  /**
   * El escalón que revisa corrige un documento mientras le toca (157, como la
   * 149 en las actividades): sube la versión nueva con una nota y sigue
   * revisando. Solo si su escalón corrige; se le cuenta al área.
   */
  async corregir(id: string, dto: CorregirEnRevisionDto, archivo: ArchivoSubido, acceso: HiringAccess) {
    let documento = '';
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      const ronda = await this.rondaEnCurso(em, id);
      if (!ronda) throw new ConflictException('La modificación no está en revisión ni en visto bueno');

      const ocupantes = await this.cadenas.ocupantes(em, { modificacionId: id });
      const motivo = motivoParaNoCorregirEnTramite(ronda.escalones, await this.cadenas.quien(acceso, ocupantes));
      if (motivo) throw new ForbiddenException(motivo);

      if (dto.requisitoId) {
        const requisito = requisitosPara(await this.requisitos(em), tramite.tipos, !tramite.contratoId).find(
          (r) => r.id === dto.requisitoId,
        );
        if (!requisito) throw new NotFoundException('Ese documento no se pide para esta modificación');
        await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
        documento = requisito.nombre;
      } else {
        if (!(await this.documentosVigentes(em, id, 'MINUTA')).length) {
          throw new ConflictException('Todavía no hay minuta: elige cuál de los documentos corriges');
        }
        await this.guardarArchivo(em, tramite.id, 'MINUTA', 'Minuta de la modificación', archivo, acceso);
        documento = 'Minuta de la modificación';
      }
      const escalon = pendienteDe(ronda.escalones)!;
      await this.evento(
        em,
        tramite.id,
        'CORREGIR_EN_REVISION',
        acceso,
        dto.nota.trim(),
        { fase: ronda.fase, escalon: escalon.nombre, documento },
        ronda.id,
        escalon.orden,
      );
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [tramite.radicadaPorId, tramite.abogadoId].filter((c) => c !== acceso.userId),
      'Corrección en la revisión',
      `${tramite.radicado}: ${acceso.userName} corrigió «${documento}»: ${dto.nota.trim()}`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /** El área corrigió lo devuelto: la revisión empieza otra vez desde el primer escalón. */
  async reenviar(id: string, dto: ReenviarModificacionDto, acceso: HiringAccess) {
    let estado: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (tramite.estado !== 'DEVUELTA') throw new ConflictException('La modificación no está devuelta al área');

      const faltan = requisitosQueFaltan(
        requisitosPara(await this.requisitos(em), tramite.tipos, !tramite.contratoId),
        (await this.documentosVigentes(em, id, 'REQUISITO')).map((d) => d.requisitoId ?? ''),
      );
      if (faltan.length) throw new BadRequestException(`Faltan documentos: ${faltan.join(', ')}`);

      await this.evento(em, tramite.id, 'REENVIAR', acceso, dto.observaciones?.trim() || null);
      estado = await this.abrirFase(em, tramite, 'REVISION', acceso);
    });

    await this.trasAbrir(id, estado);
    return this.detalle(id, acceso);
  }

  /** Quien elabora sube la minuta y la manda al visto bueno. */
  async enviarMinuta(id: string, archivo: ArchivoSubido, observaciones: string | null, acceso: HiringAccess) {
    let estado: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      if (tramite.abogadoId !== acceso.userId && !esSuperAdmin(acceso)) {
        throw new ForbiddenException('La minuta la elabora quien ocupa el puesto que la elabora');
      }
      if (tramite.estado !== 'MINUTA') throw new ConflictException('La modificación no está en la elaboración de la minuta');

      await this.guardarArchivo(em, tramite.id, 'MINUTA', 'Minuta de la modificación', archivo, acceso);
      await this.evento(em, tramite.id, 'ENVIAR_MINUTA', acceso, observaciones);
      estado = await this.abrirFase(em, tramite, 'VISTO_BUENO', acceso);
    });

    await this.trasAbrir(id, estado);
    return this.detalle(id, acceso);
  }

  /**
   * El área sube la minuta firmada: la modificación queda perfeccionada y el
   * contrato cambia. Es el único momento en que eso pasa.
   */
  async perfeccionar(id: string, dto: PerfeccionarModificacionDto, archivo: ArchivoSubido, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (tramite.estado !== 'EN_FIRMA') throw new ConflictException('La modificación no está esperando la firma');

      const contrato = await em
        .getRepository(Contrato)
        .createQueryBuilder('c')
        .where('c.id = :id', { id: tramite.contratoId })
        .setLock('pessimistic_write')
        .getOne();
      if (!contrato) throw new NotFoundException('El contrato vinculado ya no existe');

      const cambios = await em
        .getRepository(ModificacionContrato)
        .find({ where: { tramiteId: id }, order: { createdAt: 'ASC' } });

      // Entre la radicación y la firma el contrato pudo suspenderse o terminarse.
      const suspension = await this.modificaciones.suspensionVigente(em, contrato.id);
      for (const cambio of cambios) {
        const motivo = porQueNoAdmiteEfecto({ estado: contrato.estado, suspendido: suspension !== null }, cambio.tipo);
        if (motivo) throw new ConflictException(`No se puede perfeccionar: ${motivo}`);
      }

      const adicion = cambios.find((c) => c.tipo === 'ADICION');
      if (adicion) {
        if (!dto.rpNumero?.trim() || !dto.rpFechaExpedicion) {
          throw new BadRequestException('La adición necesita el número y la fecha del RP del valor adicionado');
        }
        await em.save(
          em.create(RegistroPresupuestal, {
            contratoId: contrato.id,
            modificacionId: adicion.id,
            numero: dto.rpNumero.trim(),
            valor: adicion.valorAdicionado,
            fechaExpedicion: dto.rpFechaExpedicion,
            estado: 'EXPEDIDO',
            solicitadoPor: acceso.userName,
            solicitadoAt: new Date(),
            expedidoPor: acceso.userName,
          } as Partial<RegistroPresupuestal>),
        );
      }

      // MEJ-024: el número llega con la publicación. Si un cliente viejo lo
      // manda aquí, se usa; la fecha de los cambios es provisional —la de hoy—
      // hasta que el estructurador registre la de suscripción.
      const numero = dto.numero?.trim() || null;
      const fechaSuscripcion = dto.fechaSuscripcion || this.hoy();
      const firmada = await this.guardarArchivo(em, tramite.id, 'MINUTA_FIRMADA', numero ? `Minuta firmada · ${numero}` : 'Minuta firmada', archivo, acceso);

      // El acto firmado también va al expediente del proceso: es lo que la 9.5
      // y el expediente muestran de la modificación.
      const expediente = await em.findOne(Expediente, { where: { procesoId: contrato.procesoId } });
      if (!expediente) throw new NotFoundException('El proceso del contrato no tiene expediente');
      const enExpediente = await em.save(
        em.create(Documento, {
          expedienteId: expediente.id,
          numeral: NUMERAL_MODIFICACIONES,
          tipo: 'ADJUNTO',
          nombre: `Contrato ${contrato.numero} · ${numero ?? `Modificación ${tramite.radicado}`}`,
          archivoUrl: firmada.archivoUrl,
          archivoNombreOriginal: firmada.archivoNombreOriginal,
          archivoMimeType: firmada.archivoMimeType,
          archivoTamano: firmada.archivoTamano,
          hashSha256: firmada.hashSha256,
          subidoPor: acceso.userName,
        } as Partial<Documento>),
      );

      const efectos: Record<string, unknown>[] = [];
      for (const cambio of cambios) {
        efectos.push(
          await this.modificaciones.perfeccionarCambio(
            em,
            contrato.procesoId,
            contrato,
            cambio,
            { numero, fechaSuscripcion, documentoId: enExpediente.id },
            acceso,
          ),
        );
      }
      await this.modificaciones.reflejarEnLaActividad(em, contrato.procesoId, contrato.id, acceso);

      tramite.estado = 'PERFECCIONADA';
      tramite.numeroModificacion = numero;
      tramite.fechaSuscripcion = dto.fechaSuscripcion ?? null;
      tramite.perfeccionadaPor = acceso.userName;
      tramite.perfeccionadaAt = new Date();
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'PERFECCIONAR', acceso, null, { ...(numero ? { numero } : {}), efectos });
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [tramite.abogadoId],
      'Publica la modificación en SECOP',
      `${tramite.radicado} (contrato ${tramite.contratoNumero}) quedó perfeccionada: falta publicarla en SECOP II.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * El estructurador carga la publicación y se le avisa al supervisor. Aquí
   * registra el número de la modificación y la fecha de suscripción (MEJ-024
   * de QA, lote 9), que pasan también a los cambios que la minuta perfeccionó
   * y al nombre del acto en el expediente.
   */
  async publicar(id: string, dto: PublicarModificacionTramiteDto, archivo: ArchivoSubido, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      if (tramite.abogadoId !== acceso.userId && !esSuperAdmin(acceso)) {
        throw new ForbiddenException('La publicación en SECOP la carga el abogado asignado');
      }
      if (tramite.estado !== 'PERFECCIONADA') throw new ConflictException('La modificación todavía no está perfeccionada');
      const numero = dto.numero?.trim();
      if (!numero) throw new BadRequestException('Escribe el número de la modificación');
      const hoy = this.hoy();
      if (dto.fechaSuscripcion > hoy) throw new BadRequestException('La fecha de suscripción no puede ser futura');
      const fechaPublicacion = dto.fechaPublicacion ?? hoy;
      if (fechaPublicacion > hoy) throw new BadRequestException('La fecha de publicación no puede ser futura');
      if (fechaPublicacion < dto.fechaSuscripcion) throw new BadRequestException('No se puede publicar antes de la firma');

      const cambios = await em.getRepository(ModificacionContrato).find({ where: { tramiteId: id } });
      for (const cambio of cambios) {
        cambio.numero = numero;
        cambio.fechaSuscripcion = dto.fechaSuscripcion;
        await em.save(cambio);
      }
      const actos = [...new Set(cambios.map((c) => c.documentoId).filter((d): d is string => !!d))];
      if (actos.length && tramite.contratoNumero) {
        await em.getRepository(Documento).update({ id: In(actos) }, { nombre: `Contrato ${tramite.contratoNumero} · ${numero}` });
      }

      await this.guardarArchivo(em, tramite.id, 'EVIDENCIA_SECOP', 'Evidencia de publicación en SECOP II', archivo, acceso);
      tramite.estado = 'PUBLICADA';
      tramite.numeroModificacion = numero;
      tramite.fechaSuscripcion = dto.fechaSuscripcion;
      tramite.fechaPublicacion = fechaPublicacion;
      tramite.secopNumero = dto.secopNumero?.trim() || null;
      tramite.secopUrl = dto.secopUrl?.trim() || null;
      tramite.publicadaPor = acceso.userName;
      tramite.publicadaAt = new Date();
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'PUBLICAR', acceso, null, {
        numero,
        fechaSuscripcion: dto.fechaSuscripcion,
        fechaPublicacion,
      });
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    const correo = await this.correoAlSupervisor(tramite);
    await this.evento(this.dataSource.manager, tramite.id, 'CORREO_SUPERVISOR', acceso, null, correo);
    return this.detalle(id, acceso);
  }

  /** El área ya no la quiere. Antes de perfeccionarse; después, lo que procede es otra modificación. */
  async desistir(id: string, dto: CerrarModificacionDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (!SE_PUEDE_DESISTIR.includes(tramite.estado)) {
        throw new ConflictException('Una modificación perfeccionada o cerrada ya no se desiste');
      }

      await this.cancelarRonda(em, id);
      tramite.estado = 'DESISTIDA';
      tramite.motivoCierre = dto.motivo.trim();
      tramite.cerradaPor = acceso.userName;
      tramite.cerradaAt = new Date();
      await this.dejarSinCurso(em, tramite.id);
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'DESISTIR', acceso, tramite.motivoCierre);
    });
    return this.detalle(id, acceso);
  }

  /** El archivo de un documento del trámite, para descargarlo. */
  async archivo(id: string, documentoId: string, acceso: HiringAccess) {
    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.exigirVer(tramite, acceso);
    const documento = await this.dataSource
      .getRepository(DocumentoTramiteModificacion)
      .findOne({ where: { id: documentoId, tramiteId: id } });
    if (!documento) throw new NotFoundException('El documento no existe');
    return documento;
  }

  // ---------------------------------------------------------- las rondas --

  /**
   * Abre la revisión o el visto bueno con la cadena configurada y deja el
   * trámite en el estado que corresponde. Sin cadena para esa fase, la fase
   * no se hace: de la revisión se pasa a la minuta y del visto bueno a la firma.
   */
  private async abrirFase(
    em: EntityManager,
    tramite: TramiteModificacion,
    fase: FaseCadenaModificacion,
    acceso: HiringAccess,
  ): Promise<string> {
    await this.cancelarRonda(em, tramite.id);
    const copia = await this.cadenas.copiaParaRonda(em, 'MOD', fase);
    if (!copia) {
      tramite.estado = fase === 'REVISION' ? 'MINUTA' : 'EN_FIRMA';
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'SIN_CADENA', acceso, null, { fase });
      return tramite.estado;
    }

    tramite.estado = fase === 'REVISION' ? 'EN_REVISION' : 'EN_VISTO_BUENO';
    await this.guardar(em, tramite);
    const anteriores = await em.getRepository(RondaModificacion).count({ where: { tramiteId: tramite.id, fase } });
    await em.save(
      em.create(RondaModificacion, {
        tramiteId: tramite.id,
        fase,
        ronda: anteriores + 1,
        estado: 'EN_CURSO',
        escalonActual: 1,
        escalones: copia.escalones,
        cadenaId: copia.cadenaId,
        cadenaNombre: copia.cadenaNombre,
        permiteMismoAprobador: copia.permiteMismoAprobador,
        alCorregir: copia.alCorregir,
        vuelveA: [],
        iniciadaPor: acceso.userName,
      } as Partial<RondaModificacion>),
    );
    return tramite.estado;
  }

  /** Los avisos después de abrir una fase: al escalón que espera o, si se saltó, a quien sigue. */
  private async trasAbrir(id: string, estado: string | null) {
    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    if (estado === 'EN_REVISION' || estado === 'EN_VISTO_BUENO') {
      await this.avisarPendiente(id);
    } else if (estado === 'MINUTA') {
      await this.avisarA(
        [tramite.abogadoId],
        'Elabora la minuta',
        `${tramite.radicado} (contrato ${tramite.contratoNumero}): elabora la minuta.`,
        tramite,
      );
    } else if (estado === 'EN_FIRMA') {
      await this.avisarA(
        [tramite.radicadaPorId],
        'Modificación lista para firma',
        `${tramite.radicado} (contrato ${tramite.contratoNumero}): ${NOMBRE_ESTADO.EN_FIRMA}.`,
        tramite,
      );
    }
  }

  private rondaEnCurso(em: EntityManager, tramiteId: string) {
    return em
      .getRepository(RondaModificacion)
      .createQueryBuilder('r')
      .where('r.tramite_id = :tramiteId', { tramiteId })
      .andWhere("r.estado = 'EN_CURSO'")
      .setLock('pessimistic_write')
      .getOne();
  }

  private async cancelarRonda(em: EntityManager, tramiteId: string) {
    const viva = await this.rondaEnCurso(em, tramiteId);
    if (!viva) return;
    viva.estado = 'CANCELADA';
    viva.escalones = anularPendientes(viva.escalones);
    viva.cerradaAt = new Date();
    await em.save(viva);
  }

  /** Los cambios en trámite dejan de estarlo, y el CDP que trajeron la adición se anula. */
  private async dejarSinCurso(em: EntityManager, tramiteId: string) {
    const cambios = await em.getRepository(ModificacionContrato).find({ where: { tramiteId, estado: 'EN_TRAMITE' } });
    if (!cambios.length) return;
    await em.update(ModificacionContrato, { id: In(cambios.map((c) => c.id)) }, { estado: 'RECHAZADA' });
    await em.update(Cdp, { modificacionId: In(cambios.map((c) => c.id)) }, { estado: 'ANULADO' });
  }

  // ------------------------------------------------------- qué puede hacer --

  private async accionesPara(
    tramite: TramiteModificacion,
    rondas: RondaModificacion[],
    ocupantes: PuestoDeTramite[],
    acceso: HiringAccess,
  ) {
    const esArea = await this.esArea(tramite, acceso);
    const asigna = esSuperAdmin(acceso) || (await this.puede(acceso, 'decidir'));
    const viva = rondas.find((r) => r.estado === 'EN_CURSO');
    const escalon = viva ? pendienteDe(viva.escalones) : undefined;
    const quien = await this.cadenas.quien(acceso, ocupantes);
    const decide = !!viva && leToca(viva.escalones, quien);
    const esAbogado = tramite.abogadoId === acceso.userId || esSuperAdmin(acceso);

    return {
      recibir: asigna && !tramite.contratoId && tramite.estado === 'RADICADA',
      rechazar: asigna && !tramite.contratoId && tramite.estado === 'RADICADA',
      asignar: asigna && !!tramite.contratoId && tramite.estado === 'RADICADA',
      // Reasignar un puesto (BUG-017): quien asigna, con el trámite asignado y en curso.
      reasignar: asigna && ocupantes.length > 0 && tramite.estado !== 'RADICADA' && !ESTADOS_FINALES.includes(tramite.estado),
      decidir: decide ? accionesQuePuede(viva!.escalones, viva!.permiteMismoAprobador, quien) : [],
      ...aQuienDevuelve(decide ? escalon : undefined, viva?.escalones ?? []),
      corregirEnRevision: decide && motivoParaNoCorregirEnTramite(viva!.escalones, quien) === null,
      escalonPendiente: escalon ? { nombre: escalon.nombre, fase: viva!.fase } : null,
      corregirDocumentos: esArea && ['RADICADA', 'DEVUELTA'].includes(tramite.estado),
      reenviar: esArea && tramite.estado === 'DEVUELTA',
      enviarMinuta: esAbogado && tramite.estado === 'MINUTA',
      perfeccionar: esArea && tramite.estado === 'EN_FIRMA',
      pideRp: tramite.tipos.length > 0 && (await this.tieneAdicion(tramite)),
      publicar: esAbogado && tramite.estado === 'PERFECCIONADA',
      desistir: esArea && SE_PUEDE_DESISTIR.includes(tramite.estado),
      adjuntar: await this.participa(this.dataSource.manager, tramite, acceso),
    };
  }

  private async tieneAdicion(tramite: TramiteModificacion) {
    const tipos = await this.dataSource
      .getRepository(TipoDeModificacion)
      .find({ where: { codigo: In(tramite.tipos) } });
    return tipos.some((t) => t.efecto === 'ADICION');
  }

  /** Los trámites que esperan algo de quien mira, para marcarlos en la bandeja. */
  private async pendientesDe(tramites: TramiteModificacion[], acceso: HiringAccess) {
    const ids = new Set<string>();
    const vivos = tramites.filter((t) => !ESTADOS_FINALES.includes(t.estado));
    if (!vivos.length) return ids;

    const asigna = esSuperAdmin(acceso) || (await this.puede(acceso, 'decidir'));
    const rondas = await this.dataSource.getRepository(RondaModificacion).find({
      where: { tramiteId: In(vivos.map((t) => t.id)), estado: 'EN_CURSO' },
    });
    const ocupantes = await this.cadenas.ocupantesDeVarios('modificacion', vivos.map((t) => t.id));

    for (const t of vivos) {
      const esArea = t.radicadaPorId === acceso.userId;
      const ronda = rondas.find((r) => r.tramiteId === t.id);
      const quien = ronda
        ? await this.cadenas.quien(acceso, ocupantes.filter((o) => o.tramiteModificacionId === t.id))
        : null;
      if (
        (asigna && t.estado === 'RADICADA') ||
        (ronda && quien && leToca(ronda.escalones, quien)) ||
        (esArea && ['DEVUELTA', 'EN_FIRMA'].includes(t.estado)) ||
        (t.abogadoId === acceso.userId && ['MINUTA', 'PERFECCIONADA'].includes(t.estado))
      ) {
        ids.add(t.id);
      }
    }
    return ids;
  }

  private async esArea(tramite: TramiteModificacion, acceso: HiringAccess) {
    if (esSuperAdmin(acceso)) return true;
    if (tramite.radicadaPorId && tramite.radicadaPorId === acceso.userId) return true;
    if (await this.puede(acceso, 'editar')) return true;
    if (tramite.contratoId) return (await this.creadorDelProceso(tramite.contratoId)) === acceso.userName;
    return false;
  }

  private async exigirArea(tramite: TramiteModificacion, acceso: HiringAccess) {
    if (!(await this.esArea(tramite, acceso))) {
      throw new ForbiddenException('Esto lo hace el área que radicó la modificación');
    }
  }

  private async exigirVer(tramite: TramiteModificacion, acceso: HiringAccess) {
    if (
      esSuperAdmin(acceso) ||
      [tramite.radicadaPorId, tramite.abogadoId, tramite.revisorId].includes(acceso.userId) ||
      (await this.cadenas.ocupantes(this.dataSource.manager, { modificacionId: tramite.id })).some(
        (o) => o.usuarioId === acceso.userId,
      ) ||
      (await this.puede(acceso, 'ver')) ||
      (await this.esArea(tramite, acceso))
    ) {
      return;
    }
    throw new ForbiddenException('No tienes acceso a esta modificación');
  }

  private async exigirAccion(acceso: HiringAccess, accion: Accion, mensaje: string) {
    if (!esSuperAdmin(acceso) && !(await this.puede(acceso, accion))) throw new ForbiddenException(mensaje);
  }

  private puede(acceso: HiringAccess, accion: Accion) {
    return this.alcance.puedeEn(acceso, accion, 'MOD');
  }

  private async creadorDelProceso(contratoId: string): Promise<string | null> {
    const [fila] = await this.dataSource.query(
      `SELECT p.created_by AS creador FROM hiring.contratos c JOIN hiring.procesos p ON p.id = c.proceso_id WHERE c.id = $1`,
      [contratoId],
    );
    return fila?.creador ?? null;
  }

  // ------------------------------------------------------------- avisos --

  /** Avisa en la campana a quien tiene que decidir el escalón pendiente. */
  private async avisarPendiente(id: string) {
    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    const ronda = await this.dataSource
      .getRepository(RondaModificacion)
      .findOne({ where: { tramiteId: id, estado: 'EN_CURSO' } });
    const escalon = ronda ? pendienteDe(ronda.escalones) : undefined;
    if (!escalon) return;

    const cuentas = await this.cadenas.cuentasDelEscalon(
      escalon,
      await this.cadenas.ocupantes(this.dataSource.manager, { modificacionId: id }),
    );
    await this.avisarA(
      cuentas,
      ronda!.fase === 'REVISION' ? 'Modificación por revisar' : 'Modificación por visto bueno',
      `${tramite.radicado} (contrato ${tramite.contratoNumero}) espera tu decisión: ${escalon.nombre}.`,
      tramite,
    );
  }

  /**
   * El aviso de una devolución (MEJ-025 de QA, lote 9): a la campana y al
   * correo de todos los que participan —el área, el abogado, el revisor, los
   * puestos y quienes ya decidieron en la cadena—, menos quien devuelve.
   */
  private async avisarDevolucion(tramite: TramiteModificacion, acceso: HiringAccess, motivo: string | null, aQuien: string) {
    const em = this.dataSource.manager;
    const [ocupantes, rondas] = await Promise.all([
      this.cadenas.ocupantes(em, { modificacionId: tramite.id }),
      em.getRepository(RondaModificacion).find({ where: { tramiteId: tramite.id } }),
    ]);
    const destinos = destinatariosDeDevolucion(
      [
        tramite.radicadaPorId,
        tramite.abogadoId,
        tramite.revisorId,
        ...ocupantes.map((o) => o.usuarioId),
        ...quienesDecidieron(rondas),
      ],
      acceso.userId,
    );
    const { titulo, mensaje } = avisoDeDevolucion({
      tramite: 'modificación',
      radicado: tramite.radicado,
      contrato: tramite.contratoNumero,
      por: acceso.userName,
      at: new Date(),
      aQuien,
      motivo,
    });
    await this.avisarA(destinos, titulo, mensaje, tramite, { porCorreo: true });
  }

  private async avisarA(
    cuentas: (string | null)[],
    titulo: string,
    mensaje: string,
    tramite: TramiteModificacion,
    opciones: { porCorreo?: boolean } = {},
  ) {
    const destinos = [...new Set(cuentas.filter((c): c is string => !!c))];
    if (!destinos.length) return;
    try {
      await this.campana.enviar(
        destinos.map((id) => ({
          id_usuario_destinatario: id,
          tipo_notificacion: 'contratacion_modificacion',
          titulo,
          mensaje,
          prioridad: 'Media' as const,
          datos_adicionales: { tramiteModificacionId: tramite.id, radicado: tramite.radicado },
        })),
        opciones,
      );
    } catch (error: any) {
      // Un aviso que no sale no deshace el trámite.
      this.logger.warn(`No se pudo avisar de ${tramite.radicado}: ${error.message}`);
    }
  }

  private async cuentasConAccion(accion: Accion): Promise<string[]> {
    const filas = await this.dataSource.query(
      `SELECT DISTINCT ur.id_user::text AS id
         FROM auth.user_roles ur
         JOIN hiring.alcances_permiso a
           ON a.rol_id = ur.id_rol AND a.activo AND a.accion = $1 AND a.tramite = 'MOD'
        WHERE COALESCE(ur.is_active, true)`,
      [accion],
    );
    return filas.map((f: any) => f.id);
  }

  /** El correo al supervisor vigente con la modificación publicada. No lanza. */
  private async correoAlSupervisor(tramite: TramiteModificacion): Promise<Record<string, unknown>> {
    try {
      if (!tramite.contratoId) return { enviado: false, motivo: 'sin contrato vinculado' };
      const supervision = await this.dataSource.getRepository(SupervisionContrato).findOne({
        where: { contratoId: tramite.contratoId, estado: 'VIGENTE' },
        order: { createdAt: 'DESC' },
      });
      if (!supervision?.email) return { enviado: false, motivo: 'el supervisor vigente no tiene correo' };

      const salio = await this.campana.correoConAdjuntos(
        supervision.email,
        {
          titulo: `Modificación ${tramite.numeroModificacion ?? ''} del contrato ${tramite.contratoNumero}`.trim(),
          mensaje:
            `Se publicó en SECOP II la ${tramite.numeroModificacion ?? 'modificación'} del contrato ${tramite.contratoNumero}` +
            (tramite.fechaSuscripcion ? `, suscrita el ${tramite.fechaSuscripcion}` : '') +
            (tramite.secopUrl ? `. Consulta: ${tramite.secopUrl}` : '.'),
        },
        [],
        'contratacion_modificacion_publicada',
      );
      return { enviado: salio, para: supervision.email };
    } catch (error: any) {
      this.logger.warn(`No se pudo avisar al supervisor de ${tramite.radicado}: ${error.message}`);
      return { enviado: false, motivo: 'ocurrió un error al prepararlo' };
    }
  }

  // ----------------------------------------------------------- auxiliares --

  private async requisitos(em?: EntityManager) {
    return (em ?? this.dataSource.manager).getRepository(DocumentoRequerido).find({
      where: { numeral: NUMERAL_MODIFICACIONES, activo: true },
      order: { orden: 'ASC', nombre: 'ASC' },
    });
  }

  private camposPasado(em?: EntityManager) {
    return (em ?? this.dataSource.manager).getRepository(CampoContratoPasado).find({
      order: { orden: 'ASC', etiqueta: 'ASC' },
    });
  }

  private async tiposDe(em: EntityManager, codigos: string[]) {
    const unicos = [...new Set(codigos)];
    if (unicos.length !== codigos.length) {
      throw new BadRequestException('Cada tipo va una sola vez en la modificación');
    }
    const tipos = await em.getRepository(TipoDeModificacion).find({ where: { codigo: In(unicos), activo: true } });
    const faltan = unicos.filter((c) => !tipos.some((t) => t.codigo === c));
    if (faltan.length) throw new BadRequestException(`Tipos que no existen o están retirados: ${faltan.join(', ')}`);
    return unicos.map((c) => tipos.find((t) => t.codigo === c)!);
  }

  private async nombresDeTipos() {
    const tipos = await this.dataSource.getRepository(TipoDeModificacion).find();
    return new Map(tipos.map((t) => [t.codigo, t.nombre]));
  }

  private resumen(t: TramiteModificacion, nombres: Map<string, string>) {
    return {
      id: t.id,
      radicado: t.radicado,
      contratoNumero: t.contratoNumero,
      vinculada: !!t.contratoId,
      procesoId: t.procesoId,
      tipos: t.tipos.map((c) => ({ codigo: c, nombre: nombres.get(c) ?? c })),
      estado: t.estado,
      estadoNombre: NOMBRE_ESTADO[t.estado],
      abogadoNombre: t.abogadoNombre,
      revisorNombre: t.revisorNombre,
      numeroModificacion: t.numeroModificacion,
      fechaSuscripcion: t.fechaSuscripcion,
      fechaPublicacion: t.fechaPublicacion,
      secopNumero: t.secopNumero,
      secopUrl: t.secopUrl,
      notaRecibido: t.notaRecibido,
      recibidaPor: t.recibidaPor,
      recibidaAt: t.recibidaAt,
      motivoCierre: t.motivoCierre,
      radicadaPor: t.radicadaPor,
      radicadaAt: t.radicadaAt,
      updatedAt: t.updatedAt,
    };
  }

  private verDocumento(d: DocumentoTramiteModificacion) {
    return {
      id: d.id,
      clase: d.clase,
      requisitoId: d.requisitoId,
      nombre: d.nombre,
      archivoUrl: d.archivoUrl,
      archivoNombreOriginal: d.archivoNombreOriginal,
      mimeType: d.archivoMimeType,
      version: d.version,
      vigente: d.vigente,
      subidoPor: d.subidoPor,
      createdAt: d.createdAt,
    };
  }

  private documentosVigentes(em: EntityManager, tramiteId: string, clase: ClaseDocumentoTramite) {
    return em.getRepository(DocumentoTramiteModificacion).find({ where: { tramiteId, clase, vigente: true } });
  }

  /** Guarda un archivo del trámite; si reemplaza otro del mismo requisito o clase, sube la versión. */
  private async guardarArchivo(
    em: EntityManager,
    tramiteId: string,
    clase: ClaseDocumentoTramite,
    nombre: string,
    archivo: ArchivoSubido,
    acceso: HiringAccess,
    requisitoId: string | null = null,
  ) {
    const repo = em.getRepository(DocumentoTramiteModificacion);
    const anterior = await repo.findOne({
      where: requisitoId ? { tramiteId, clase, requisitoId, vigente: true } : { tramiteId, clase, vigente: true },
    });
    if (anterior) {
      anterior.vigente = false;
      await repo.save(anterior);
    }
    return repo.save(
      repo.create({
        tramiteId,
        clase,
        requisitoId,
        nombre,
        archivoUrl: `hiring/files/${archivo.filename}`,
        archivoNombreOriginal: archivo.originalname,
        archivoMimeType: archivo.mimetype,
        archivoTamano: archivo.size,
        hashSha256: archivo.hash,
        version: (anterior?.version ?? 0) + 1,
        vigente: true,
        subidoPor: acceso.userName,
      }),
    );
  }

  /**
   * Los soportes de una devolución o una negativa (163): cada uno es un
   * documento suelto del trámite, no una versión de otro. El evento dice cuáles.
   */
  private async guardarSoportes(em: EntityManager, tramiteId: string, archivos: ArchivoSubido[], acceso: HiringAccess) {
    const repo = em.getRepository(DocumentoTramiteModificacion);
    const guardados: DocumentoTramiteModificacion[] = [];
    for (const archivo of archivos) {
      guardados.push(
        await repo.save(
          repo.create({
            tramiteId,
            clase: 'SOPORTE',
            requisitoId: null,
            nombre: archivo.originalname,
            archivoUrl: `hiring/files/${archivo.filename}`,
            archivoNombreOriginal: archivo.originalname,
            archivoMimeType: archivo.mimetype,
            archivoTamano: archivo.size,
            hashSha256: archivo.hash,
            version: 1,
            vigente: true,
            subidoPor: acceso.userName,
          }),
        ),
      );
    }
    return guardados;
  }

  private evento(
    em: EntityManager,
    tramiteId: string,
    accion: string,
    acceso: HiringAccess,
    observaciones: string | null,
    detalle: Record<string, unknown> = {},
    rondaId: string | null = null,
    escalon: number | null = null,
  ) {
    return em.save(
      em.create(EventoTramiteModificacion, {
        tramiteId,
        accion,
        observaciones,
        detalle,
        rondaId,
        escalon,
        por: acceso.userName,
        porId: acceso.userId || null,
      }),
    );
  }

  private guardar(em: EntityManager, tramite: TramiteModificacion) {
    tramite.updatedAt = new Date();
    return em.save(tramite);
  }

  private async exigirTramite(em: EntityManager, id: string, bloquear = false) {
    const consulta = em.getRepository(TramiteModificacion).createQueryBuilder('t').where('t.id = :id', { id });
    if (bloquear) consulta.setLock('pessimistic_write');
    const tramite = await consulta.getOne();
    if (!tramite) throw new NotFoundException('La modificación no existe');
    return tramite;
  }

  private hoy() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  }
}

