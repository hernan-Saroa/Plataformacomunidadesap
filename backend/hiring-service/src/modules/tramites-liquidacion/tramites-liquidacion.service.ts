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
import { Contrato } from '../../entities/contrato.entity';
import { ActaInicio } from '../../entities/acta-inicio.entity';
import { Documento } from '../../entities/documento.entity';
import { DocumentoRequerido } from '../../entities/documento-requerido.entity';
import { Expediente } from '../../entities/expediente.entity';
import { NUMERAL_LIQUIDACION } from '../../entities/acta-liquidacion.entity';
import { Proceso } from '../../entities/proceso.entity';
import { ProcesoActividad } from '../../entities/proceso-actividad.entity';
import { PublicacionActa } from '../../entities/publicacion-acta.entity';
import { SupervisionContrato } from '../../entities/supervision-contrato.entity';
import {
  ClaseDocumentoLiquidacion,
  ClaseTramiteLiquidacion,
  DocumentoTramiteLiquidacion,
  EventoTramiteLiquidacion,
  FaseCadenaLiquidacion,
  RondaLiquidacion,
  TramiteLiquidacion,
} from '../../entities/tramite-liquidacion.entity';
import { CierreDefinitivoService } from '../cierre-definitivo/cierre-definitivo.service';
import { admiteLiquidacion, LiquidacionService } from '../liquidacion/liquidacion.service';
import { Campana } from '../notificaciones/campana';
import { CampoContratoPasado } from '../../entities/tramite-modificacion.entity';
import { camposPara, validarDatosPasado } from '../tramites-modificacion/contrato-pasado';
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
  DesistirLiquidacionDto,
  DevolverAlAreaDto,
  EvidenciaSecopDto,
  PerfeccionarLiquidacionDto,
  RadicarLiquidacionPasadoDto,
  RecibirLiquidacionPasadoDto,
  ReenviarLiquidacionDto,
} from './dto/tramites-liquidacion.dto';
import { etapa10AbiertaEn, situacionDeLaEtapa9 } from './etapa-10';
import {
  claseDelContrato,
  ESTADOS_FINALES,
  faltanDeLaEtapa9,
  finDelPlazo,
  porQueSigueVigente,
  NOMBRE_CLASE,
  NOMBRE_ESTADO,
  radicadoDe,
  requisitosPara,
  requisitosQueFaltan,
  SE_PUEDE_DESISTIR,
  TRAMITE_DE_LA_CLASE,
} from './reglas';

/** Un archivo que multer ya dejó en disco. */
export interface ArchivoSubido {
  fieldname: string;
  filename: string;
  originalname: string;
  mimetype: string;
  size: number;
  hash: string;
}

/**
 * El trámite de liquidación y de cierre del contrato (151), dentro del proceso.
 *
 *   LIQUIDACIÓN  RADICADA → (asignar) EN_REVISION ⇄ DEVUELTA → ACTA →
 *                EN_VISTO_BUENO ⇄ ACTA → EN_FIRMA → PERFECCIONADA → PUBLICADA.
 *                El contrato queda liquidado al subir el acta firmada.
 *   CIERRE       RADICADA → (asignar) EN_REVISION → CERRADA, con devoluciones
 *                al área antes de asignar (el asignador) y en la revisión (el
 *                abogado). El contrato queda cerrado al cargar la evidencia.
 *
 * Los dos pueden terminar DESISTIDA, antes de la firma.
 */
/**
 * El campo del multipart de radicar que lleva los documentos adicionales
 * (BUG-018 de QA, lote 7): el mismo que en la modificación.
 */
export const CAMPO_ADICIONAL_LIQUIDACION = 'adicional';

/**
 * Cuándo el área carga o reemplaza los documentos de la lista: antes de la
 * asignación, devuelta y, para dejar los definitivos, en la firma (BUG-022).
 */
const ESTADOS_CON_DOCUMENTOS_DEL_AREA = ['RADICADA', 'DEVUELTA', 'EN_FIRMA'];

@Injectable()
export class TramitesLiquidacionService {
  private readonly logger = new Logger(TramitesLiquidacionService.name);
  private readonly campana: Campana;

  constructor(
    private readonly dataSource: DataSource,
    private readonly alcance: AlcanceService,
    private readonly liquidacion: LiquidacionService,
    private readonly cierre: CierreDefinitivoService,
    private readonly cadenas: TramitesCadenaService,
  ) {
    this.campana = new Campana(dataSource, this.logger);
  }

  // ------------------------------------------------- desde el proceso --

  /**
   * Lo que el proceso muestra antes y durante el trámite: qué clase le toca,
   * si ya se puede radicar y qué falta, los documentos que se piden y el
   * trámite vivo, si lo hay.
   */
  async situacion(procesoId: string, acceso: HiringAccess) {
    const em = this.dataSource.manager;
    const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
    const contrato = await this.contratoDelProceso(em, procesoId);

    const vivo = contrato ? await this.tramiteVivo(em, contrato.id) : null;
    const etapa10Abierta = await etapa10AbiertaEn(em, procesoId);

    if (!contrato) {
      return {
        clase: null,
        claseNombre: null,
        puedeRadicar: false,
        motivoNoPuede: 'el proceso todavía no tiene contrato (se genera en la 8.1)',
        faltan: [] as string[],
        requisitos: [],
        etapa10Abierta,
        tramite: null,
        anteriores: [],
      };
    }

    const clase = claseDelContrato(proceso.causal, contrato.contratistaTipo, proceso.modalidad);
    const faltan = vivo ? [] : await this.faltanParaRadicar(em, proceso, contrato);
    const puedeRadicarPorRol = await this.puedeRadicar(acceso, clase, proceso);
    const anteriores = await em.getRepository(TramiteLiquidacion).find({
      where: { contratoId: contrato.id, estado: 'DESISTIDA' },
      order: { radicadaAt: 'DESC' },
    });

    return {
      clase,
      claseNombre: NOMBRE_CLASE[clase],
      puedeRadicar: !vivo && faltan.length === 0 && puedeRadicarPorRol,
      motivoNoPuede: vivo
        ? null
        : faltan.length
          ? `antes hay que terminar: ${faltan.join('; ')}`
          : !puedeRadicarPorRol
            ? `radica la ${NOMBRE_CLASE[clase].toLowerCase()} el área radicadora o quien creó el proceso`
            : null,
      faltan,
      requisitos: requisitosPara(await this.requisitos(em), clase).map((r) => ({
        id: r.id,
        nombre: r.nombre,
        descripcion: r.descripcion ?? null,
        obligatorio: r.obligatorio,
        plantillaCodigo: r.plantillaCodigo,
      })),
      etapa10Abierta,
      tramite: vivo ? await this.detalle(vivo.id, acceso) : null,
      anteriores: anteriores.map((t) => this.resumen(t)),
    };
  }

  /**
   * Los procesos que están en la etapa 9 y todavía no radicaron su liquidación
   * o cierre. Se radican desde la bandeja de Liquidaciones, no desde el
   * proceso: radicar abre la etapa 10. Cada uno dice qué le falta, si algo.
   *
   * Quien radica cualquier liquidación o cierre los ve todos; el área, los
   * procesos que creó.
   */
  async porRadicar(acceso: HiringAccess) {
    const em = this.dataSource.manager;
    const veTodos =
      esSuperAdmin(acceso) || (await this.puede(acceso, 'editar', 'LIQUIDACION')) || (await this.puede(acceso, 'editar', 'CIERRE'));

    const filas: { proceso_id: string }[] = await em.query(
      `SELECT c.proceso_id
         FROM hiring.contratos c
         JOIN hiring.procesos p ON p.id = c.proceso_id
        WHERE c.estado IN ('EJECUCION', 'TERMINADO', 'SUSPENDIDO')
          AND NOT EXISTS (SELECT 1 FROM hiring.tramites_liquidacion t
                           WHERE t.contrato_id = c.id AND t.estado <> 'DESISTIDA')
          AND ($1::boolean OR p.created_by = $2)
        ORDER BY c.created_at DESC`,
      [veTodos, acceso.userName],
    );

    const lista = [];
    for (const { proceso_id } of filas) {
      // Un proceso que ya trabajó la etapa 10 por el camino de antes no se
      // ofrece: su liquidación va por la 10.2 como siempre.
      if (await etapa10AbiertaEn(em, proceso_id)) continue;
      const proceso = await em.getRepository(Proceso).findOne({ where: { id: proceso_id } });
      const contrato = await this.contratoDelProceso(em, proceso_id);
      if (!proceso || !contrato) continue;
      const clase = claseDelContrato(proceso.causal, contrato.contratistaTipo, proceso.modalidad);
      const faltan = await this.faltanParaRadicar(em, proceso, contrato);
      lista.push({
        procesoId: proceso.id,
        radicadoProceso: proceso.radicado,
        objeto: proceso.objeto,
        contratoNumero: contrato.numero,
        contratistaNombre: contrato.contratistaNombre,
        clase,
        claseNombre: NOMBRE_CLASE[clase],
        listo: faltan.length === 0,
        faltan,
      });
    }
    return lista;
  }

  /**
   * La opción de desarrollo de Configuración (164). Sin la fila —la migración
   * sin aplicar— o si la consulta falla, se exige, que es lo de producción.
   */
  private async exigeFinDelPlazo(em: EntityManager): Promise<boolean> {
    try {
      const [fila] = await em.query(
        `SELECT valor FROM hiring.parametros_alerta WHERE clave = 'exigir_fin_plazo_para_liquidar'`,
      );
      return fila ? Number(fila.valor) !== 0 : true;
    } catch {
      return true;
    }
  }

  /** Lo que falta para radicar, en palabras; vacío si nada. */
  private async faltanParaRadicar(em: EntityManager, proceso: Proceso, contrato: Contrato): Promise<string[]> {
    const faltan: string[] = [];
    if (!admiteLiquidacion(contrato.estado) || contrato.estado === 'LIQUIDADO') {
      faltan.push(
        contrato.estado === 'SUSPENDIDO'
          ? 'el contrato está suspendido: se reanuda o se termina antes'
          : contrato.estado === 'LIQUIDADO' || contrato.estado === 'CERRADO'
            ? `el contrato ya está ${contrato.estado === 'LIQUIDADO' ? 'liquidado' : 'cerrado'}`
            : 'el contrato todavía no está en ejecución',
      );
    }
    // El plazo de ejecución tiene que haber terminado (AJUSTE-005 de QA),
    // salvo que la opción de desarrollo lo apague (164).
    const acta = await em.getRepository(ActaInicio).findOne({ where: { contratoId: contrato.id } });
    const vigente = porQueSigueVigente(
      contrato.estado,
      finDelPlazo(acta?.fechaInicio ?? null, contrato.plazoDias, contrato.plazoFechaFin),
      this.hoy(),
      await this.exigeFinDelPlazo(em),
    );
    if (vigente) faltan.push(vigente);
    const etapa9 = await situacionDeLaEtapa9(em, proceso.id, contrato.id);
    faltan.push(...faltanDeLaEtapa9(etapa9.pasos, etapa9.modificacionEnCurso));
    return faltan;
  }

  // ----------------------------------------------------------- consulta --

  /**
   * La bandeja. Quien asigna o puede ser abogado ve todas las de su clase; el
   * área, las que radicó y las de los procesos que creó.
   */
  async bandeja(acceso: HiringAccess) {
    const clasesQueVe: ClaseTramiteLiquidacion[] = [];
    for (const clase of ['LIQUIDACION', 'CIERRE'] as ClaseTramiteLiquidacion[]) {
      if (esSuperAdmin(acceso) || (await this.puede(acceso, 'decidir', clase)) || (await this.puede(acceso, 'aprobar', clase))) {
        clasesQueVe.push(clase);
      }
    }

    const consulta = this.dataSource
      .getRepository(TramiteLiquidacion)
      .createQueryBuilder('t')
      .orderBy('t.radicada_at', 'DESC');

    consulta.where(
      `(${clasesQueVe.length ? 't.clase IN (:...clases) OR ' : ''}t.radicada_por_id = :uid OR t.abogado_id = :uid OR t.lider_id = :uid
        OR t.id IN (SELECT tramite_liquidacion_id FROM hiring.puestos_tramite WHERE usuario_id = :uid)
        OR t.proceso_id IN (SELECT id FROM hiring.procesos WHERE created_by = :nombre))`,
      { clases: clasesQueVe, uid: acceso.userId, nombre: acceso.userName },
    );

    const tramites = await consulta.getMany();
    const pendientes = await this.pendientesDe(tramites, acceso);
    const idsProceso = [...new Set(tramites.map((t) => t.procesoId).filter((x): x is string => !!x))];
    const idsContrato = [...new Set(tramites.map((t) => t.contratoId).filter((x): x is string => !!x))];
    const procesos = idsProceso.length
      ? await this.dataSource.getRepository(Proceso).find({ where: { id: In(idsProceso) } })
      : [];
    const contratos = idsContrato.length
      ? await this.dataSource.getRepository(Contrato).find({ where: { id: In(idsContrato) } })
      : [];

    return tramites.map((t) => {
      const contrato = contratos.find((c) => c.id === t.contratoId);
      return {
        ...this.resumen(t),
        radicadoProceso: procesos.find((p) => p.id === t.procesoId)?.radicado ?? null,
        contratoNumero: contrato?.numero ?? t.contratoNumero ?? null,
        contratistaNombre: contrato?.contratistaNombre ?? (t.datosContrato?.contratista as string | undefined) ?? null,
        meToca: pendientes.has(t.id),
      };
    });
  }

  async detalle(id: string, acceso: HiringAccess) {
    const em = this.dataSource.manager;
    const tramite = await this.exigirTramite(em, id);
    await this.exigirVer(tramite, acceso);

    const pasado = !tramite.contratoId;
    const contrato = tramite.contratoId
      ? await em.getRepository(Contrato).findOne({ where: { id: tramite.contratoId } })
      : null;
    const proceso = tramite.procesoId ? await em.getRepository(Proceso).findOne({ where: { id: tramite.procesoId } }) : null;
    const campos = pasado
      ? await em.getRepository(CampoContratoPasado).find({ order: { orden: 'ASC', etiqueta: 'ASC' } })
      : [];
    const documentos = await em.getRepository(DocumentoTramiteLiquidacion).find({
      where: { tramiteId: id },
      order: { createdAt: 'ASC' },
    });
    const requisitos = requisitosPara(await this.requisitos(em), tramite.clase, pasado);
    const rondas = await em.getRepository(RondaLiquidacion).find({ where: { tramiteId: id }, order: { iniciadaAt: 'ASC' } });
    const eventos = await em.getRepository(EventoTramiteLiquidacion).find({ where: { tramiteId: id }, order: { at: 'ASC' } });
    const ocupantes = await this.cadenas.ocupantes(em, { liquidacionId: id });
    const vigentes = documentos.filter((d) => d.vigente);

    return {
      ...this.resumen(tramite),
      observaciones: tramite.observaciones,
      tipoActa: tramite.tipoActa,
      fechaActa: tramite.fechaActa,
      datosContrato: tramite.datosContrato ?? {},
      camposContrato: campos.map((c) => ({ codigo: c.codigo, etiqueta: c.etiqueta, tipo: c.tipo })),
      proceso: proceso ? { id: proceso.id, radicado: proceso.radicado, objeto: proceso.objeto } : null,
      contrato: contrato
        ? {
            id: contrato.id,
            numero: contrato.numero,
            objeto: contrato.objeto,
            estado: contrato.estado,
            valor: contrato.valor,
            contratistaNombre: contrato.contratistaNombre,
          }
        : null,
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
      // Un adicional (BUG-018) lo retira quien lo cargó: se dice aquí para no ofrecérselo a otros.
      documentos: documentos.map((d) => ({
        ...this.verDocumento(d),
        ...(d.clase === 'OTRO' ? { retirable: d.subidoPor === acceso.userName || esSuperAdmin(acceso) } : {}),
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
      puestos: ocupantes.map((o) => ({
        puestoId: o.puestoId,
        puesto: o.puestoNombre,
        usuarioId: o.usuarioId,
        nombre: o.usuarioNombre,
      })),
      acciones: await this.accionesPara(tramite, rondas, ocupantes, acceso),
    };
  }

  /**
   * Lo que pide la asignación (157): los puestos que nombran las cadenas del
   * trámite más el que elabora, y quiénes pueden ocuparlos.
   */
  async candidatos(clase: ClaseTramiteLiquidacion) {
    const codigo = TRAMITE_DE_LA_CLASE[clase];
    const { elaboraId, puestos } = await this.cadenas.puestosQuePide(this.dataSource.manager, codigo);
    return { elaboraId, puestos, candidatos: await this.cadenas.candidatosConCarga(codigo) };
  }

  // ------------------------------------------------------------ radicar --

  async radicar(
    procesoId: string,
    observaciones: string | null,
    todos: ArchivoSubido[],
    acceso: HiringAccess,
    descripcionAdicionales: string | null = null,
  ) {
    // Los adicionales (BUG-018) no responden a ningún requisito ni cuentan para radicar.
    const adicionales = todos.filter((a) => a.fieldname === CAMPO_ADICIONAL_LIQUIDACION);
    const archivos = todos.filter((a) => a.fieldname !== CAMPO_ADICIONAL_LIQUIDACION);
    const id = await this.dataSource.transaction(async (em) => {
      const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
      if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
      const contrato = await this.contratoDelProceso(em, procesoId, true);
      if (!contrato) throw new NotFoundException('El proceso todavía no tiene contrato: se genera en la 8.1');

      const clase = claseDelContrato(proceso.causal, contrato.contratistaTipo, proceso.modalidad);
      if (!(await this.puedeRadicar(acceso, clase, proceso))) {
        throw new ForbiddenException(`Radica la ${NOMBRE_CLASE[clase].toLowerCase()} el área radicadora o quien creó el proceso`);
      }
      if (await this.tramiteVivo(em, contrato.id)) {
        throw new ConflictException('El contrato ya tiene un trámite de liquidación o de cierre en curso');
      }

      const faltan = await this.faltanParaRadicar(em, proceso, contrato);
      if (faltan.length) throw new ConflictException(`Todavía no se puede radicar: ${faltan.join('; ')}`);

      const requisitos = requisitosPara(await this.requisitos(em), clase);
      const faltanDocs = requisitosQueFaltan(requisitos, archivos.map((a) => a.fieldname));
      if (faltanDocs.length) throw new BadRequestException(`Faltan documentos: ${faltanDocs.join(', ')}`);
      const sobran = archivos.filter((a) => !requisitos.some((r) => r.id === a.fieldname));
      if (sobran.length) {
        throw new BadRequestException(
          `Hay archivos que no corresponden a ningún documento del trámite: ${sobran.map((a) => a.originalname).join(', ')}`,
        );
      }

      const [{ n }] = await em.query(`SELECT nextval('hiring.seq_radicado_liquidacion')::int AS n`);
      const tramite = await em.save(
        em.create(TramiteLiquidacion, {
          radicado: radicadoDe(clase, Number(this.hoy().slice(0, 4)), n),
          clase,
          procesoId,
          contratoId: contrato.id,
          estado: 'RADICADA',
          observaciones,
          radicadaPor: acceso.userName,
          radicadaPorId: acceso.userId || null,
        } as Partial<TramiteLiquidacion>),
      );

      for (const archivo of archivos) {
        const requisito = requisitos.find((r) => r.id === archivo.fieldname)!;
        await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
      }
      await this.guardarAdicionales(em, tramite.id, adicionales, acceso, descripcionAdicionales);

      // Un PSPAG no se liquida: la 10.2 queda dicha como «no aplica» para que
      // la etapa siga sin esperarla.
      if (clase === 'CIERRE') await this.marcar102(em, procesoId, 'NO_APLICA');

      await this.evento(em, tramite.id, 'RADICAR', acceso, observaciones, { clase });
      return tramite.id;
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      await this.cuentasConAccion('decidir', tramite.clase),
      `${NOMBRE_CLASE[tramite.clase]} por asignar`,
      `${tramite.radicado}: ${acceso.userName} radicó la ${NOMBRE_CLASE[tramite.clase].toLowerCase()} del contrato.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * El contrato de la plataforma con ese número, para radicar su liquidación o
   * su cierre desde la bandeja. Lo demás —clase, si ya se puede, documentos—
   * lo dice la situación del proceso.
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
    return {
      encontrado: true as const,
      numero: contrato.numero,
      contrato: {
        id: contrato.id,
        numero: contrato.numero,
        objeto: contrato.objeto,
        estado: contrato.estado,
        valor: contrato.valor,
        contratistaNombre: contrato.contratistaNombre,
        procesoId: contrato.procesoId,
        radicadoProceso: proceso?.radicado ?? null,
      },
    };
  }

  // ------------------------------------------------ contratos pasados (156) --

  /** Lo que se pide para radicar la liquidación o el cierre de un contrato pasado. */
  async paraRadicarPasado(clase: ClaseTramiteLiquidacion) {
    const em = this.dataSource.manager;
    const campos = camposPara(
      await em.getRepository(CampoContratoPasado).find({ order: { orden: 'ASC', etiqueta: 'ASC' } }),
      'LIQUIDACION',
    );
    const requisitos = requisitosPara(await this.requisitos(em), clase, true);
    return {
      clase,
      campos: campos.map((c) => ({
        codigo: c.codigo,
        etiqueta: c.etiqueta,
        ayuda: c.ayuda,
        tipo: c.tipo,
        obligatorio: c.obligatorio,
      })),
      requisitos: requisitos.map((r) => ({
        id: r.id,
        nombre: r.nombre,
        descripcion: r.descripcion ?? null,
        obligatorio: r.obligatorio,
        plantillaCodigo: r.plantillaCodigo,
      })),
    };
  }

  /**
   * La liquidación o el cierre de un contrato anterior a la plataforma.
   *
   * La liquidación es una notificación: Contratación la recibe y tramita por
   * fuera, o la rechaza como proceso no válido. El cierre lleva su flujo
   * completo —asignar, devolver, cerrar en SECOP II—, porque no toca nada del
   * contrato en la plataforma; también se puede rechazar antes de asignarlo.
   */
  async radicarPasado(dto: RadicarLiquidacionPasadoDto, todos: ArchivoSubido[], acceso: HiringAccess) {
    const adicionales = todos.filter((a) => a.fieldname === CAMPO_ADICIONAL_LIQUIDACION);
    const archivos = todos.filter((a) => a.fieldname !== CAMPO_ADICIONAL_LIQUIDACION);
    const clase = dto.clase;
    if (!esSuperAdmin(acceso) && !(await this.puede(acceso, 'editar', clase))) {
      throw new ForbiddenException(`Radica la ${NOMBRE_CLASE[clase].toLowerCase()} de un contrato pasado el área radicadora`);
    }
    const numero = dto.contratoNumero.trim();

    const id = await this.dataSource.transaction(async (em) => {
      const enPlataforma = await em
        .getRepository(Contrato)
        .createQueryBuilder('c')
        .where('upper(trim(c.numero)) = upper(:numero)', { numero })
        .andWhere("c.estado <> 'RECHAZADO'")
        .getOne();
      if (enPlataforma) {
        throw new ConflictException(
          `El contrato ${enPlataforma.numero} está en la plataforma: la ${NOMBRE_CLASE[clase].toLowerCase()} se radica desde su proceso, en la etapa 10`,
        );
      }

      const otro = await em
        .getRepository(TramiteLiquidacion)
        .createQueryBuilder('t')
        .where('t.contrato_id IS NULL AND upper(btrim(t.contrato_numero)) = upper(:numero)', { numero })
        .andWhere("t.estado NOT IN ('DESISTIDA', 'NO_VALIDA')")
        .getOne();
      if (otro) {
        throw new ConflictException(
          `El contrato ${numero} ya tiene la ${NOMBRE_CLASE[otro.clase].toLowerCase()} ${otro.radicado} (${NOMBRE_ESTADO[otro.estado].toLowerCase()})`,
        );
      }

      const campos = camposPara(await em.getRepository(CampoContratoPasado).find(), 'LIQUIDACION');
      const { datos, problemas } = validarDatosPasado(campos, dto.datosContrato);
      if (problemas.length) throw new BadRequestException(problemas.join('. '));

      const requisitos = requisitosPara(await this.requisitos(em), clase, true);
      const faltanDocs = requisitosQueFaltan(requisitos, archivos.map((a) => a.fieldname));
      if (faltanDocs.length) throw new BadRequestException(`Faltan documentos: ${faltanDocs.join(', ')}`);
      const sobran = archivos.filter((a) => !requisitos.some((r) => r.id === a.fieldname));
      if (sobran.length) {
        throw new BadRequestException(
          `Hay archivos que no corresponden a ningún documento del trámite: ${sobran.map((a) => a.originalname).join(', ')}`,
        );
      }

      const [{ n }] = await em.query(`SELECT nextval('hiring.seq_radicado_liquidacion')::int AS n`);
      const tramite = await em.save(
        em.create(TramiteLiquidacion, {
          radicado: radicadoDe(clase, Number(this.hoy().slice(0, 4)), n),
          clase,
          procesoId: null,
          contratoId: null,
          contratoNumero: numero,
          datosContrato: datos,
          estado: 'RADICADA',
          observaciones: dto.observaciones?.trim() || null,
          radicadaPor: acceso.userName,
          radicadaPorId: acceso.userId || null,
        } as Partial<TramiteLiquidacion>),
      );
      for (const archivo of archivos) {
        const requisito = requisitos.find((r) => r.id === archivo.fieldname)!;
        await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
      }
      await this.guardarAdicionales(em, tramite.id, adicionales, acceso, dto.descripcionAdicionales ?? null);
      await this.evento(em, tramite.id, 'RADICAR', acceso, tramite.observaciones, { clase, contratoPasado: true });
      return tramite.id;
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      await this.cuentasConAccion('decidir', clase),
      clase === 'CIERRE' ? 'Cierre de un contrato pasado por asignar' : 'Liquidación de un contrato pasado',
      `${tramite.radicado}: ${acceso.userName} radicó la ${NOMBRE_CLASE[clase].toLowerCase()} del contrato ${numero}, anterior a la plataforma.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * Contratación da por recibida la notificación de un contrato pasado y la
   * tramita por fuera. Las evidencias son opcionales: soportes del evento.
   */
  async recibirPasado(id: string, dto: RecibirLiquidacionPasadoDto, acceso: HiringAccess, evidencias: ArchivoSubido[] = []) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirPasadoPendiente(em, id, acceso);
      if (tramite.clase === 'CIERRE') {
        throw new ConflictException('El cierre de un contrato pasado no se recibe: se asigna al abogado, se devuelve o se rechaza');
      }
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
      `${NOMBRE_CLASE[tramite.clase]} recibida`,
      `${tramite.radicado}: Contratación recibió la ${NOMBRE_CLASE[tramite.clase].toLowerCase()} del contrato ${tramite.contratoNumero}.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /** Rechazar la notificación de un contrato pasado: proceso no válido, con el motivo. */
  async rechazarPasado(id: string, dto: DesistirLiquidacionDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirPasadoPendiente(em, id, acceso);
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
      `${tramite.radicado}: Contratación rechazó la ${NOMBRE_CLASE[tramite.clase].toLowerCase()} del contrato ${tramite.contratoNumero}: ${tramite.motivoCierre}`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  private async exigirPasadoPendiente(em: EntityManager, id: string, acceso: HiringAccess) {
    const tramite = await this.exigirTramite(em, id, true);
    await this.exigirAccion(
      acceso,
      'decidir',
      tramite.clase,
      `Recibe o rechaza la ${NOMBRE_CLASE[tramite.clase].toLowerCase()} de un contrato pasado quien la asigna`,
    );
    if (tramite.contratoId) {
      throw new ConflictException('Este trámite es de un contrato de la plataforma: se asigna o se devuelve');
    }
    if (tramite.estado !== 'RADICADA') throw new ConflictException('El trámite ya no está pendiente');
    return tramite;
  }

  /**
   * Reemplaza o agrega el documento de un requisito mientras el área puede
   * corregir y, en la firma, para dejar los definitivos (BUG-022 de QA, lote
   * 9). La versión anterior se conserva no vigente, con quién y cuándo.
   */
  async subirDocumento(id: string, requisitoId: string, archivo: ArchivoSubido, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (!ESTADOS_CON_DOCUMENTOS_DEL_AREA.includes(tramite.estado)) {
        throw new ConflictException(
          'Los documentos se cargan antes de la asignación, cuando el trámite vuelve al área o en la firma, para dejar los definitivos',
        );
      }
      const requisito = requisitosPara(await this.requisitos(em), tramite.clase, !tramite.contratoId).find(
        (r) => r.id === requisitoId,
      );
      if (!requisito) throw new NotFoundException('Ese documento no se pide en este trámite');

      await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
      await this.evento(
        em,
        tramite.id,
        tramite.estado === 'EN_FIRMA' ? 'CARGAR_DEFINITIVO' : 'CORREGIR_DOCUMENTO',
        acceso,
        null,
        { documento: requisito.nombre },
      );
    });
    return this.detalle(id, acceso);
  }

  // ---------------------------------------------- documentos adicionales --

  /**
   * Documentos adicionales (BUG-018 de QA, lote 7): lo que ninguna fila pide
   * —un concepto, un soporte de pago—, como en la modificación (MEJ-006). No
   * cuentan para radicar ni para reenviar. Los adjunta quien participa en el
   * trámite mientras no haya terminado.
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
      const repo = em.getRepository(DocumentoTramiteLiquidacion);
      const documento = await repo.findOne({ where: { id: documentoId, tramiteId: id, clase: 'OTRO', vigente: true } });
      if (!documento) throw new NotFoundException('Ese documento adicional no está en el trámite');
      if (documento.subidoPor !== acceso.userName && !esSuperAdmin(acceso)) {
        throw new ForbiddenException('Un documento adicional lo retira quien lo cargó');
      }
      documento.vigente = false;
      await repo.save(documento);
      await this.evento(em, tramite.id, 'RETIRAR_ADICIONAL', acceso, null, { documento: documento.nombre });
    });
    return this.detalle(id, acceso);
  }

  /** Quien participa: el área, el líder, quien elabora o un ocupante de los puestos, con el trámite en curso. */
  private async participa(em: EntityManager, tramite: TramiteLiquidacion, acceso: HiringAccess) {
    if (ESTADOS_FINALES.includes(tramite.estado)) return false;
    if (esSuperAdmin(acceso) || [tramite.abogadoId, tramite.liderId].includes(acceso.userId)) return true;
    if (await this.esArea(tramite, acceso)) return true;
    const ocupantes = await this.cadenas.ocupantes(em, { liquidacionId: tramite.id });
    return ocupantes.some((o) => o.usuarioId === acceso.userId);
  }

  private async exigirParticipa(em: EntityManager, tramite: TramiteLiquidacion, acceso: HiringAccess) {
    if (ESTADOS_FINALES.includes(tramite.estado)) {
      throw new ConflictException('El trámite ya terminó: no se le adjuntan documentos');
    }
    if (!(await this.participa(em, tramite, acceso))) {
      throw new ForbiddenException('Adjuntan documentos quienes participan en el trámite');
    }
  }

  // ------------------------------------------------------- la asignación --

  /**
   * El asignador líder ocupa los puestos del trámite (paso 2 de los dos
   * flujos, 157): los que nombran las cadenas de la liquidación más el que
   * elabora el acta; en el cierre, solo el que lo revisa y lo cierra. Quien
   * asigna queda registrado como el asignador líder.
   */
  async asignar(id: string, dto: AsignarPuestosDto, acceso: HiringAccess) {
    let estado: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirAccion(acceso, 'decidir', tramite.clase, `Asigna la ${NOMBRE_CLASE[tramite.clase].toLowerCase()} el asignador líder`);
      if (!tramite.contratoId && tramite.clase === 'LIQUIDACION') {
        throw new ConflictException('La liquidación de un contrato pasado no se asigna: se recibe o se rechaza');
      }
      if (tramite.estado !== 'RADICADA') throw new ConflictException('El trámite ya fue asignado');

      const codigo = TRAMITE_DE_LA_CLASE[tramite.clase];
      const ocupantes = await this.cadenas.asignarPuestos(em, { liquidacionId: id }, codigo, dto.asignaciones, acceso);
      const { elaboraId } = await this.cadenas.puestosQuePide(em, codigo);
      const elabora = ocupantes.find((o) => o.puestoId === elaboraId)!;

      // Quien elabora el acta (o revisa el cierre) y carga en SECOP.
      tramite.abogadoId = elabora.usuarioId;
      tramite.abogadoNombre = elabora.usuarioNombre;
      tramite.liderId = acceso.userId || null;
      tramite.liderNombre = acceso.userName;
      tramite.asignadaAt = new Date();
      await this.evento(em, tramite.id, 'ASIGNAR', acceso, null, {
        puestos: ocupantes.map((o) => ({ puesto: o.puestoNombre, nombre: o.usuarioNombre })),
      });
      if (tramite.clase === 'LIQUIDACION') {
        estado = await this.abrirFase(em, tramite, 'REVISION', acceso);
      } else {
        tramite.estado = 'EN_REVISION';
        await this.guardar(em, tramite);
        estado = 'EN_REVISION';
      }
    });

    await this.trasAbrir(id, estado);
    return this.detalle(id, acceso);
  }

  /**
   * Cambiar a quien ocupa un puesto de la liquidación o del cierre ya
   * asignado (BUG-017 de QA, lote 7): vacaciones, incapacidad o reparto de
   * cargas. Lo hace el asignador líder mientras el trámite siga; exige motivo
   * y queda en el historial. Si el puesto es el que elabora el acta (o revisa
   * el cierre), el trámite pasa a ese abogado.
   */
  async reasignar(id: string, dto: ReasignarPuestoDto, acceso: HiringAccess) {
    let nuevo: { id: string; puesto: string } | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirAccion(acceso, 'decidir', tramite.clase, `Reasigna la ${NOMBRE_CLASE[tramite.clase].toLowerCase()} el asignador líder`);
      if (ESTADOS_FINALES.includes(tramite.estado)) throw new ConflictException('El trámite ya terminó: no se reasigna');
      if (tramite.estado === 'RADICADA') throw new ConflictException('El trámite todavía no está asignado: asígnalo');

      const codigo = TRAMITE_DE_LA_CLASE[tramite.clase];
      const { puesto, antes } = await this.cadenas.reasignarPuesto(em, { liquidacionId: id }, codigo, dto.puestoId, dto.usuarioId, acceso);
      const { elaboraId } = await this.cadenas.puestosQuePide(em, codigo);
      if (puesto.puestoId === elaboraId) {
        tramite.abogadoId = puesto.usuarioId;
        tramite.abogadoNombre = puesto.usuarioNombre;
        await this.guardar(em, tramite);
      }
      await this.evento(em, tramite.id, 'REASIGNAR', acceso, dto.motivo.trim(), {
        puesto: puesto.puestoNombre,
        antes: antes.nombre,
        ahora: puesto.usuarioNombre,
      });
      nuevo = { id: puesto.usuarioId, puesto: puesto.puestoNombre };
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [nuevo!.id],
      `Te reasignaron ${tramite.clase === 'CIERRE' ? 'un cierre' : 'una liquidación'}`,
      `${tramite.radicado}: ${acceso.userName} te asignó como ${nuevo!.puesto}. Motivo: ${dto.motivo.trim()}`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * Devolver al área sin pasar por una cadena: el asignador antes de asignar y,
   * en el cierre, el abogado mientras revisa. En la liquidación las
   * devoluciones de la revisión van por la cadena (`decidir`).
   */
  async devolverAlArea(id: string, dto: DevolverAlAreaDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      if (!tramite.contratoId && tramite.clase === 'LIQUIDACION') {
        throw new ConflictException('La liquidación de un contrato pasado no se devuelve: se recibe o se rechaza');
      }
      if (tramite.estado === 'RADICADA') {
        await this.exigirAccion(acceso, 'decidir', tramite.clase, 'Antes de asignar, devuelve el asignador líder');
        if (tramite.clase !== 'CIERRE') {
          throw new ConflictException('La liquidación se asigna y la devuelve el abogado en la revisión');
        }
      } else if (tramite.estado === 'EN_REVISION' && tramite.clase === 'CIERRE') {
        if (tramite.abogadoId !== acceso.userId && !esSuperAdmin(acceso)) {
          throw new ForbiddenException('Devuelve el cierre el abogado asignado');
        }
      } else {
        throw new ConflictException('El trámite no está en un punto en que se devuelva al área');
      }

      tramite.estado = 'DEVUELTA';
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'DEVOLVER', acceso, dto.observaciones.trim());
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarDevolucion(tramite, acceso, dto.observaciones.trim(), 'al área radicadora');
    return this.detalle(id, acceso);
  }

  // ---------------------------------------------- las cadenas (liquidación) --

  /**
   * Aprobar o devolver el escalón pendiente de la ronda en curso.
   *
   * La cadena es la plantilla configurada (157): aprobar pasa al siguiente o
   * cierra la fase; devolver a un escalón anterior deja la ronda abierta;
   * devolver al que envió la cierra —en la revisión vuelve al área, en el
   * visto bueno a quien ajusta el acta—. La liquidación no se niega.
   */
  async decidir(id: string, dto: DecidirEnTramiteDto, acceso: HiringAccess, soportes: ArchivoSubido[] = []) {
    const observaciones = dto.observaciones?.trim() || null;
    if (soportes.length && dto.accion === 'APROBAR') {
      throw new BadRequestException('Aprobar no lleva soportes: se adjuntan al devolver o al negar');
    }
    if (dto.accion === 'NEGAR') throw new BadRequestException('La liquidación no se niega: se devuelve o el área desiste');
    if (dto.accion === 'DEVOLVER' && !observaciones) throw new BadRequestException('Di qué hay que corregir para devolverla');

    let resultado: ReturnType<typeof decidirEnTramite> | null = null;
    let fase: FaseCadenaLiquidacion | null = null;
    let devueltaA: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      const ronda = await this.rondaEnCurso(em, id);
      if (!ronda) throw new ConflictException('El trámite no está esperando una decisión');

      const ocupantes = await this.cadenas.ocupantes(em, { liquidacionId: id });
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
      fase = ronda.fase;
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
      ronda.estado = tras.ronda === 'EN_CURSO' || tras.ronda === 'APROBADA' || tras.ronda === 'DEVUELTA' ? tras.ronda : 'CANCELADA';
      ronda.escalonActual = tras.escalonActual;
      if (tras.resultado !== 'SIGUE') ronda.cerradaAt = new Date();
      await em.save(ronda);

      if (tras.resultado === 'APROBADA') tramite.estado = ronda.fase === 'REVISION' ? 'ACTA' : 'EN_FIRMA';
      else if (tras.resultado === 'DEVUELTA') tramite.estado = ronda.fase === 'REVISION' ? 'DEVUELTA' : 'ACTA';
      await this.guardar(em, tramite);
      const devueltoA = tras.devueltoA ? ronda.escalones.find((e) => e.orden === tras.devueltoA)?.nombre : null;
      if (dto.accion === 'DEVOLVER') {
        devueltaA = devueltoA
          ? `al escalón «${devueltoA}»`
          : ronda.fase === 'REVISION'
            ? 'al área radicadora'
            : 'a quien ajusta el acta';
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
    } else if (tramite.estado === 'EN_FIRMA') {
      await this.avisarA(
        [tramite.radicadaPorId],
        'Acta de liquidación lista para firma',
        `${tramite.radicado}: ${NOMBRE_ESTADO[tramite.estado]}.`,
        tramite,
      );
    } else if (tramite.estado === 'ACTA' && fase === 'REVISION') {
      await this.avisarA(
        [tramite.abogadoId],
        'Ajusta el acta de liquidación',
        `${tramite.radicado}: la revisión quedó aprobada; incorpora los ajustes y envíala al visto bueno.`,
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
      if (!ronda) throw new ConflictException('La liquidación no está en revisión ni en visto bueno');

      const ocupantes = await this.cadenas.ocupantes(em, { liquidacionId: id });
      const motivo = motivoParaNoCorregirEnTramite(ronda.escalones, await this.cadenas.quien(acceso, ocupantes));
      if (motivo) throw new ForbiddenException(motivo);

      if (dto.requisitoId) {
        const requisito = requisitosPara(await this.requisitos(em), tramite.clase, !tramite.contratoId).find(
          (r) => r.id === dto.requisitoId,
        );
        if (!requisito) throw new NotFoundException('Ese documento no se pide en este trámite');
        await this.guardarArchivo(em, tramite.id, 'REQUISITO', requisito.nombre, archivo, acceso, requisito.id);
        documento = requisito.nombre;
      } else {
        if (!(await this.documentosVigentes(em, id, 'ACTA')).length) {
          throw new ConflictException('Todavía no hay acta: elige cuál de los documentos corriges');
        }
        await this.guardarArchivo(em, tramite.id, 'ACTA', 'Acta de liquidación para visto bueno', archivo, acceso);
        documento = 'Acta de liquidación';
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

  /**
   * El área corrigió lo devuelto.
   *
   * La liquidación vuelve a la revisión desde el primer escalón. El cierre va
   * directo al mismo abogado si ya lo tenía, o al asignador si la devolvió él
   * antes de asignar: repartir otra vez algo que ya tiene abogado no aporta.
   */
  async reenviar(id: string, dto: ReenviarLiquidacionDto, acceso: HiringAccess) {
    let estado: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (tramite.estado !== 'DEVUELTA') throw new ConflictException('El trámite no está devuelto al área');

      const faltan = requisitosQueFaltan(
        requisitosPara(await this.requisitos(em), tramite.clase, !tramite.contratoId),
        (await this.documentosVigentes(em, id, 'REQUISITO')).map((d) => d.requisitoId ?? ''),
      );
      if (faltan.length) throw new BadRequestException(`Faltan documentos: ${faltan.join(', ')}`);

      await this.evento(em, tramite.id, 'REENVIAR', acceso, dto.observaciones?.trim() || null);
      if (!tramite.abogadoId) {
        tramite.estado = 'RADICADA';
        await this.guardar(em, tramite);
        estado = 'RADICADA';
      } else if (tramite.clase === 'LIQUIDACION') {
        estado = await this.abrirFase(em, tramite, 'REVISION', acceso);
      } else {
        tramite.estado = 'EN_REVISION';
        await this.guardar(em, tramite);
        estado = 'EN_REVISION';
      }
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    if (estado === 'RADICADA') {
      await this.avisarA(
        await this.cuentasConAccion('decidir', tramite.clase),
        `${NOMBRE_CLASE[tramite.clase]} por asignar`,
        `${tramite.radicado}: el área corrigió y reenvió la ${NOMBRE_CLASE[tramite.clase].toLowerCase()}.`,
        tramite,
      );
    } else {
      await this.trasAbrir(id, estado);
    }
    return this.detalle(id, acceso);
  }

  /** Quien elabora incorpora los ajustes al acta y la manda al visto bueno (pasos 5-7). */
  async enviarActa(id: string, archivo: ArchivoSubido, observaciones: string | null, acceso: HiringAccess) {
    let estado: string | null = null;
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      if (tramite.abogadoId !== acceso.userId && !esSuperAdmin(acceso)) {
        throw new ForbiddenException('El acta la ajusta quien ocupa el puesto que la elabora');
      }
      if (tramite.estado !== 'ACTA') throw new ConflictException('La liquidación no está en el ajuste del acta');

      await this.guardarArchivo(em, tramite.id, 'ACTA', 'Acta de liquidación para visto bueno', archivo, acceso);
      await this.evento(em, tramite.id, 'ENVIAR_ACTA', acceso, observaciones);
      estado = await this.abrirFase(em, tramite, 'VISTO_BUENO', acceso);
    });

    await this.trasAbrir(id, estado);
    return this.detalle(id, acceso);
  }

  // -------------------------------------------------------- la firma --

  /**
   * El área sube el acta firmada (paso 12): la liquidación queda registrada
   * como en la 10.2 —acta vigente, balance congelado, contrato LIQUIDADO— y
   * con las mismas exigencias, la del informe final entre ellas.
   */
  async perfeccionar(
    id: string,
    dto: PerfeccionarLiquidacionDto,
    acta: ArchivoSubido,
    pazYSalvo: ArchivoSubido | null,
    acceso: HiringAccess,
  ) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (tramite.estado !== 'EN_FIRMA') throw new ConflictException('El acta todavía no está lista para firma');

      await this.guardarArchivo(em, tramite.id, 'ACTA_FIRMADA', 'Acta de liquidación firmada', acta, acceso);
      if (pazYSalvo) await this.guardarArchivo(em, tramite.id, 'PAZ_Y_SALVO', 'Paz y salvo', pazYSalvo, acceso);

      const registro = await this.liquidacion.registrarActa(
        em,
        tramite.procesoId,
        { tipo: dto.tipo, fechaActa: dto.fechaActa, pazYSalvo: dto.pazYSalvo, observaciones: dto.observaciones },
        acta,
        acta.hash,
        pazYSalvo,
        pazYSalvo?.hash ?? null,
        acceso,
        false,
      );

      tramite.estado = 'PERFECCIONADA';
      tramite.tipoActa = dto.tipo;
      tramite.fechaActa = dto.fechaActa;
      tramite.actaLiquidacionId = registro.id;
      tramite.perfeccionadaPor = acceso.userName;
      tramite.perfeccionadaAt = new Date();
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'PERFECCIONAR', acceso, null, {
        tipo: dto.tipo,
        fechaActa: dto.fechaActa,
        saldo: registro.balance?.saldo ?? null,
      });
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [tramite.abogadoId],
      'Publica la liquidación en SECOP',
      `${tramite.radicado}: el área subió el acta firmada; falta cargarla en SECOP II.`,
      tramite,
    );
    return this.detalle(id, acceso);
  }

  /**
   * El abogado carga la liquidación en SECOP II (paso 13). Cuenta también como
   * la publicación del acta que pide el archivo del expediente (10.4), y se le
   * avisa al supervisor.
   */
  async publicar(id: string, dto: EvidenciaSecopDto, archivo: ArchivoSubido, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      this.exigirAbogado(tramite, acceso, 'La liquidación la carga en SECOP el abogado asignado');
      if (tramite.estado !== 'PERFECCIONADA') throw new ConflictException('El acta todavía no está firmada');
      this.validarFecha(dto.fecha, tramite.fechaActa, 'No se puede publicar antes de la fecha del acta');

      const evidencia = await this.guardarArchivo(em, tramite.id, 'EVIDENCIA_SECOP', 'Evidencia de publicación en SECOP II', archivo, acceso);
      const expediente = await em.findOne(Expediente, { where: { procesoId: tramite.procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente');
      const enExpediente = await em.save(
        em.create(Documento, {
          expedienteId: expediente.id,
          numeral: NUMERAL_LIQUIDACION,
          tipo: 'ADJUNTO',
          nombre: `${tramite.radicado} · evidencia de publicación en SECOP II`,
          archivoUrl: evidencia.archivoUrl,
          archivoNombreOriginal: evidencia.archivoNombreOriginal,
          archivoMimeType: evidencia.archivoMimeType,
          archivoTamano: evidencia.archivoTamano,
          hashSha256: evidencia.hashSha256,
          subidoPor: acceso.userName,
        } as Partial<Documento>),
      );
      if (tramite.actaLiquidacionId) {
        const yaEsta = await em.getRepository(PublicacionActa).findOne({
          where: { actaId: tramite.actaLiquidacionId, destino: 'SECOP_II' },
        });
        if (!yaEsta) {
          await em.save(
            em.create(PublicacionActa, {
              actaId: tramite.actaLiquidacionId,
              destino: 'SECOP_II',
              fechaPublicacion: dto.fecha,
              plazoDiasHabiles: null,
              fechaLimite: null,
              secopNumero: dto.secopNumero?.trim() || null,
              secopUrl: dto.secopUrl?.trim() || null,
              documentoId: enExpediente.id,
              publicadoPor: acceso.userName,
            } as Partial<PublicacionActa>),
          );
        }
      }

      this.anotarSecop(tramite, dto, acceso);
      tramite.estado = 'PUBLICADA';
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'PUBLICAR', acceso, dto.observaciones?.trim() || null, {
        fecha: dto.fecha,
        secopNumero: tramite.secopNumero,
      });
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    const correo = await this.correoAlSupervisor(tramite, 'liquidación');
    await this.evento(this.dataSource.manager, tramite.id, 'CORREO_SUPERVISOR', acceso, null, correo);
    return this.detalle(id, acceso);
  }

  // ------------------------------------------------------------ el cierre --

  /**
   * El abogado cierra en SECOP II y carga la evidencia (pasos 3 y 4 del
   * cierre): el contrato queda cerrado sin acta de liquidación, con los mismos
   * controles del cierre definitivo sobre los amparos.
   */
  async cerrarEnSecop(id: string, dto: EvidenciaSecopDto, archivo: ArchivoSubido, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      if (tramite.clase !== 'CIERRE') throw new ConflictException('La liquidación se cierra al publicar el acta');
      this.exigirAbogado(tramite, acceso, 'El cierre en SECOP lo carga el abogado asignado');
      if (tramite.estado !== 'EN_REVISION') throw new ConflictException('El cierre no está en revisión del abogado');
      this.validarFecha(dto.fecha, null, '');

      // Lo mismo que pide el acta de liquidación: cerrar sin el informe del
      // supervisor dejaba la 10.1 pendiente en un contrato ya cerrado.
      if (
        tramite.procesoId &&
        tramite.contratoId &&
        (await this.liquidacion.faltaInformeFinal(em, tramite.procesoId, tramite.contratoId))
      ) {
        throw new ConflictException(
          'El contrato no tiene informe final de supervisión (10.1): cárgalo en el proceso antes de cerrar. Si en esta modalidad basta el acta de recibo, la 10.1 se configura como opcional',
        );
      }

      await this.guardarArchivo(em, tramite.id, 'EVIDENCIA_SECOP', 'Evidencia del cierre en SECOP II', archivo, acceso);
      // Un contrato pasado (156) no tiene proceso ni contrato que cerrar aquí:
      // queda la evidencia en el trámite.
      const registro = tramite.procesoId
        ? await this.cierre.registrarCierre(
            em,
            tramite.procesoId,
            { fechaCierre: dto.fecha, observaciones: dto.observaciones?.trim() || `Cerrado en SECOP II por el trámite ${tramite.radicado}` },
            archivo,
            archivo.hash,
            acceso,
            { exigeLiquidacion: false },
          )
        : null;

      this.anotarSecop(tramite, dto, acceso);
      tramite.estado = 'CERRADA';
      tramite.cierreContratoId = registro?.id ?? null;
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'CERRAR_EN_SECOP', acceso, dto.observaciones?.trim() || null, {
        fecha: dto.fecha,
        secopNumero: tramite.secopNumero,
      });
    });

    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    await this.avisarA(
      [tramite.radicadaPorId],
      'Contrato cerrado',
      `${tramite.radicado}: el contrato quedó cerrado en SECOP II.`,
      tramite,
    );
    // Un contrato pasado no tiene supervisión registrada en la plataforma.
    if (tramite.contratoId) {
      const correo = await this.correoAlSupervisor(tramite, 'cierre');
      await this.evento(this.dataSource.manager, tramite.id, 'CORREO_SUPERVISOR', acceso, null, correo);
    }
    return this.detalle(id, acceso);
  }

  /** El área ya no lo quiere, antes de la firma o del cierre. */
  async desistir(id: string, dto: DesistirLiquidacionDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const tramite = await this.exigirTramite(em, id, true);
      await this.exigirArea(tramite, acceso);
      if (!SE_PUEDE_DESISTIR.includes(tramite.estado)) {
        throw new ConflictException('Con el acta firmada o el contrato cerrado ya no se desiste: se anula o se revierte');
      }

      await this.cancelarRonda(em, id);
      tramite.estado = 'DESISTIDA';
      tramite.motivoCierre = dto.motivo.trim();
      tramite.cerradaPor = acceso.userName;
      tramite.cerradaAt = new Date();
      await this.guardar(em, tramite);
      // El «no aplica» de la 10.2 lo puso la radicación del cierre: se quita, y
      // con él la etapa 10 vuelve a esperar un trámite.
      if (tramite.clase === 'CIERRE' && tramite.procesoId) {
        await em.query(
          `DELETE FROM hiring.proceso_actividades WHERE proceso_id = $1 AND numeral = $2 AND estado = 'NO_APLICA'`,
          [tramite.procesoId, NUMERAL_LIQUIDACION],
        );
      }
      await this.evento(em, tramite.id, 'DESISTIR', acceso, tramite.motivoCierre);
    });
    return this.detalle(id, acceso);
  }

  // ---------------------------------------------------------- las rondas --

  /**
   * Abre la revisión o el visto bueno con la cadena configurada y deja el
   * trámite en el estado que corresponde. Sin cadena para esa fase, la fase
   * no se hace: de la revisión se pasa al acta y del visto bueno a la firma.
   */
  private async abrirFase(
    em: EntityManager,
    tramite: TramiteLiquidacion,
    fase: FaseCadenaLiquidacion,
    acceso: HiringAccess,
  ): Promise<string> {
    await this.cancelarRonda(em, tramite.id);
    const copia = await this.cadenas.copiaParaRonda(em, 'LIQ', fase);
    if (!copia) {
      tramite.estado = fase === 'REVISION' ? 'ACTA' : 'EN_FIRMA';
      await this.guardar(em, tramite);
      await this.evento(em, tramite.id, 'SIN_CADENA', acceso, null, { fase });
      return tramite.estado;
    }

    tramite.estado = fase === 'REVISION' ? 'EN_REVISION' : 'EN_VISTO_BUENO';
    await this.guardar(em, tramite);
    const anteriores = await em.getRepository(RondaLiquidacion).count({ where: { tramiteId: tramite.id, fase } });
    await em.save(
      em.create(RondaLiquidacion, {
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
      } as Partial<RondaLiquidacion>),
    );
    return tramite.estado;
  }

  /** Los avisos después de abrir una fase: al escalón que espera o, si se saltó, a quien sigue. */
  private async trasAbrir(id: string, estado: string | null) {
    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    if (estado === 'EN_REVISION' || estado === 'EN_VISTO_BUENO') {
      await this.avisarPendiente(id);
    } else if (estado === 'ACTA') {
      await this.avisarA(
        [tramite.abogadoId],
        'Ajusta el acta de liquidación',
        `${tramite.radicado}: incorpora los ajustes al acta y envíala al visto bueno.`,
        tramite,
      );
    } else if (estado === 'EN_FIRMA') {
      await this.avisarA([tramite.radicadaPorId], 'Acta de liquidación lista para firma', `${tramite.radicado}: ${NOMBRE_ESTADO.EN_FIRMA}.`, tramite);
    }
  }

  private rondaEnCurso(em: EntityManager, tramiteId: string) {
    return em
      .getRepository(RondaLiquidacion)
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

  // ------------------------------------------------------- qué puede hacer --

  private async accionesPara(
    tramite: TramiteLiquidacion,
    rondas: RondaLiquidacion[],
    ocupantes: PuestoDeTramite[],
    acceso: HiringAccess,
  ) {
    const esArea = await this.esArea(tramite, acceso);
    const asigna = esSuperAdmin(acceso) || (await this.puede(acceso, 'decidir', tramite.clase));
    const viva = rondas.find((r) => r.estado === 'EN_CURSO');
    const escalon = viva ? pendienteDe(viva.escalones) : undefined;
    const quien = await this.cadenas.quien(acceso, ocupantes);
    const decide = !!viva && leToca(viva.escalones, quien);
    const esAbogado = tramite.abogadoId === acceso.userId || esSuperAdmin(acceso);
    const cierre = tramite.clase === 'CIERRE';
    const sinCadena = { decidir: [], devuelveAlQueEnvio: false, devuelveAEscalones: [], corregirEnRevision: false };

    if (!tramite.contratoId && !cierre) {
      const pendiente = tramite.estado === 'RADICADA';
      return {
        recibir: asigna && pendiente,
        rechazar: asigna && pendiente,
        asignar: false,
        reasignar: false,
        devolverAlArea: false,
        ...sinCadena,
        escalonPendiente: null,
        corregirDocumentos: esArea && pendiente,
        reenviar: false,
        enviarActa: false,
        perfeccionar: false,
        publicar: false,
        cerrarEnSecop: false,
        desistir: esArea && pendiente,
        adjuntar: await this.participa(this.dataSource.manager, tramite, acceso),
      };
    }

    return {
      recibir: false,
      // El cierre de un contrato pasado también se rechaza antes de asignarlo.
      rechazar: !tramite.contratoId && asigna && tramite.estado === 'RADICADA',
      asignar: asigna && tramite.estado === 'RADICADA',
      // Reasignar un puesto (BUG-017): quien asigna, con el trámite asignado y en curso.
      reasignar: asigna && ocupantes.length > 0 && tramite.estado !== 'RADICADA' && !ESTADOS_FINALES.includes(tramite.estado),
      devolverAlArea:
        (cierre && asigna && tramite.estado === 'RADICADA') || (cierre && esAbogado && tramite.estado === 'EN_REVISION'),
      decidir: decide ? accionesQuePuede(viva!.escalones, viva!.permiteMismoAprobador, quien) : [],
      ...aQuienDevuelve(decide ? escalon : undefined, viva?.escalones ?? []),
      corregirEnRevision: decide && motivoParaNoCorregirEnTramite(viva!.escalones, quien) === null,
      escalonPendiente: escalon ? { nombre: escalon.nombre, fase: viva!.fase } : null,
      corregirDocumentos: esArea && ESTADOS_CON_DOCUMENTOS_DEL_AREA.includes(tramite.estado),
      reenviar: esArea && tramite.estado === 'DEVUELTA',
      enviarActa: esAbogado && tramite.estado === 'ACTA',
      perfeccionar: esArea && tramite.estado === 'EN_FIRMA',
      publicar: esAbogado && tramite.estado === 'PERFECCIONADA',
      cerrarEnSecop: cierre && esAbogado && tramite.estado === 'EN_REVISION',
      desistir: esArea && SE_PUEDE_DESISTIR.includes(tramite.estado),
      adjuntar: await this.participa(this.dataSource.manager, tramite, acceso),
    };
  }

  /** Los trámites que esperan algo de quien mira, para marcarlos en la bandeja. */
  private async pendientesDe(tramites: TramiteLiquidacion[], acceso: HiringAccess) {
    const ids = new Set<string>();
    const vivos = tramites.filter((t) => !ESTADOS_FINALES.includes(t.estado));
    if (!vivos.length) return ids;

    const asigna = {
      LIQUIDACION: esSuperAdmin(acceso) || (await this.puede(acceso, 'decidir', 'LIQUIDACION')),
      CIERRE: esSuperAdmin(acceso) || (await this.puede(acceso, 'decidir', 'CIERRE')),
    };
    const rondas = await this.dataSource.getRepository(RondaLiquidacion).find({
      where: { tramiteId: In(vivos.map((t) => t.id)), estado: 'EN_CURSO' },
    });
    const ocupantes = await this.cadenas.ocupantesDeVarios('liquidacion', vivos.map((t) => t.id));

    for (const t of vivos) {
      const esArea = t.radicadaPorId === acceso.userId;
      const esAbogado = t.abogadoId === acceso.userId;
      const ronda = rondas.find((r) => r.tramiteId === t.id);
      const quien = ronda
        ? await this.cadenas.quien(acceso, ocupantes.filter((o) => o.tramiteLiquidacionId === t.id))
        : null;
      if (
        (asigna[t.clase] && t.estado === 'RADICADA') ||
        (ronda && quien && leToca(ronda.escalones, quien)) ||
        (esArea && ['DEVUELTA', 'EN_FIRMA'].includes(t.estado)) ||
        (esAbogado && ['ACTA', 'PERFECCIONADA'].includes(t.estado)) ||
        (esAbogado && t.clase === 'CIERRE' && t.estado === 'EN_REVISION')
      ) {
        ids.add(t.id);
      }
    }
    return ids;
  }

  private async puedeRadicar(acceso: HiringAccess, clase: ClaseTramiteLiquidacion, proceso: Proceso) {
    return esSuperAdmin(acceso) || (await this.puede(acceso, 'editar', clase)) || proceso.createdBy === acceso.userName;
  }

  private async esArea(tramite: TramiteLiquidacion, acceso: HiringAccess) {
    if (esSuperAdmin(acceso)) return true;
    if (tramite.radicadaPorId && tramite.radicadaPorId === acceso.userId) return true;
    if (await this.puede(acceso, 'editar', tramite.clase)) return true;
    if (!tramite.procesoId) return false;
    const proceso = await this.dataSource.getRepository(Proceso).findOne({ where: { id: tramite.procesoId } });
    return proceso?.createdBy === acceso.userName;
  }

  private async exigirArea(tramite: TramiteLiquidacion, acceso: HiringAccess) {
    if (!(await this.esArea(tramite, acceso))) throw new ForbiddenException('Esto lo hace el área que radicó el trámite');
  }

  private exigirAbogado(tramite: TramiteLiquidacion, acceso: HiringAccess, mensaje: string) {
    if (tramite.abogadoId !== acceso.userId && !esSuperAdmin(acceso)) throw new ForbiddenException(mensaje);
  }

  private async exigirVer(tramite: TramiteLiquidacion, acceso: HiringAccess) {
    if (
      esSuperAdmin(acceso) ||
      [tramite.radicadaPorId, tramite.abogadoId, tramite.liderId].includes(acceso.userId) ||
      (await this.cadenas.ocupantes(this.dataSource.manager, { liquidacionId: tramite.id })).some(
        (o) => o.usuarioId === acceso.userId,
      ) ||
      (await this.puede(acceso, 'ver', tramite.clase)) ||
      (await this.esArea(tramite, acceso))
    ) {
      return;
    }
    throw new ForbiddenException('No tienes acceso a este trámite');
  }

  private async exigirAccion(acceso: HiringAccess, accion: Accion, clase: ClaseTramiteLiquidacion, mensaje: string) {
    if (!esSuperAdmin(acceso) && !(await this.puede(acceso, accion, clase))) throw new ForbiddenException(mensaje);
  }

  private puede(acceso: HiringAccess, accion: Accion, clase: ClaseTramiteLiquidacion) {
    return this.alcance.puedeEn(acceso, accion, TRAMITE_DE_LA_CLASE[clase]);
  }

  // ------------------------------------------------------------- avisos --

  /** Avisa en la campana a quien le toca: el escalón pendiente o, en el cierre, el abogado. */
  private async avisarPendiente(id: string) {
    const tramite = await this.exigirTramite(this.dataSource.manager, id);
    if (tramite.clase === 'CIERRE') {
      if (tramite.estado === 'EN_REVISION') {
        await this.avisarA([tramite.abogadoId], 'Cierre por revisar', `${tramite.radicado}: revisa el cierre y ciérralo en SECOP II.`, tramite);
      }
      return;
    }

    const ronda = await this.dataSource.getRepository(RondaLiquidacion).findOne({ where: { tramiteId: id, estado: 'EN_CURSO' } });
    const escalon = ronda ? pendienteDe(ronda.escalones) : undefined;
    if (!escalon) return;

    const cuentas = await this.cadenas.cuentasDelEscalon(
      escalon,
      await this.cadenas.ocupantes(this.dataSource.manager, { liquidacionId: id }),
    );
    await this.avisarA(
      cuentas,
      ronda!.fase === 'REVISION' ? 'Liquidación por revisar' : 'Liquidación por visto bueno',
      `${tramite.radicado} espera tu decisión: ${escalon.nombre}.`,
      tramite,
    );
  }

  /**
   * El aviso de una devolución (MEJ-025 de QA, lote 9): a la campana y al
   * correo de todos los que participan —el área, el abogado, el líder, los
   * puestos y quienes ya decidieron en la cadena—, menos quien devuelve.
   */
  private async avisarDevolucion(tramite: TramiteLiquidacion, acceso: HiringAccess, motivo: string | null, aQuien: string) {
    const em = this.dataSource.manager;
    const [ocupantes, rondas] = await Promise.all([
      this.cadenas.ocupantes(em, { liquidacionId: tramite.id }),
      em.getRepository(RondaLiquidacion).find({ where: { tramiteId: tramite.id } }),
    ]);
    const destinos = destinatariosDeDevolucion(
      [
        tramite.radicadaPorId,
        tramite.abogadoId,
        tramite.liderId,
        ...ocupantes.map((o) => o.usuarioId),
        ...quienesDecidieron(rondas),
      ],
      acceso.userId,
    );
    // El trámite de un contrato de la plataforma no guarda el número: se lee del contrato.
    const contrato =
      tramite.contratoNumero ??
      (tramite.contratoId ? (await em.getRepository(Contrato).findOne({ where: { id: tramite.contratoId } }))?.numero : null) ??
      null;
    const { titulo, mensaje } = avisoDeDevolucion({
      tramite: tramite.clase === 'CIERRE' ? 'cierre' : 'liquidación',
      radicado: tramite.radicado,
      contrato,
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
    tramite: TramiteLiquidacion,
    opciones: { porCorreo?: boolean } = {},
  ) {
    const destinos = [...new Set(cuentas.filter((c): c is string => !!c))];
    if (!destinos.length) return;
    try {
      await this.campana.enviar(
        destinos.map((id) => ({
          id_usuario_destinatario: id,
          tipo_notificacion: 'contratacion_liquidacion',
          titulo,
          mensaje,
          prioridad: 'Media' as const,
          datos_adicionales: { tramiteLiquidacionId: tramite.id, procesoId: tramite.procesoId, radicado: tramite.radicado },
        })),
        opciones,
      );
    } catch (error: any) {
      // Un aviso que no sale no deshace el trámite.
      this.logger.warn(`No se pudo avisar de ${tramite.radicado}: ${error.message}`);
    }
  }

  private async cuentasConAccion(accion: Accion, clase: ClaseTramiteLiquidacion): Promise<string[]> {
    const filas = await this.dataSource.query(
      `SELECT DISTINCT ur.id_user::text AS id
         FROM auth.user_roles ur
         JOIN hiring.alcances_permiso a
           ON a.rol_id = ur.id_rol AND a.activo AND a.accion = $1 AND a.tramite = $2
        WHERE COALESCE(ur.is_active, true)`,
      [accion, TRAMITE_DE_LA_CLASE[clase]],
    );
    return filas.map((f: any) => f.id);
  }

  /**
   * El correo al supervisor vigente (el flujo pide verificar si la plataforma
   * le avisa al publicar). No lanza.
   */
  private async correoAlSupervisor(tramite: TramiteLiquidacion, que: 'liquidación' | 'cierre'): Promise<Record<string, unknown>> {
    try {
      const supervision = await this.dataSource.getRepository(SupervisionContrato).findOne({
        where: { contratoId: tramite.contratoId, estado: 'VIGENTE' },
        order: { createdAt: 'DESC' },
      });
      if (!supervision?.email) return { enviado: false, motivo: 'el supervisor vigente no tiene correo' };
      const contrato = await this.dataSource.getRepository(Contrato).findOne({ where: { id: tramite.contratoId } });

      const salio = await this.campana.correoConAdjuntos(
        supervision.email,
        {
          titulo: `${que === 'cierre' ? 'Cierre' : 'Liquidación'} del contrato ${contrato?.numero ?? ''}`.trim(),
          mensaje:
            `Se ${que === 'cierre' ? 'cerró' : 'publicó la liquidación de'} el contrato ${contrato?.numero ?? ''} en SECOP II` +
            (tramite.fechaPublicacion ? ` el ${tramite.fechaPublicacion}` : '') +
            (tramite.secopUrl ? `. Consulta: ${tramite.secopUrl}` : '.'),
        },
        [],
        que === 'cierre' ? 'contratacion_cierre_publicado' : 'contratacion_liquidacion_publicada',
      );
      return { enviado: salio, para: supervision.email };
    } catch (error: any) {
      this.logger.warn(`No se pudo avisar al supervisor de ${tramite.radicado}: ${error.message}`);
      return { enviado: false, motivo: 'ocurrió un error al prepararlo' };
    }
  }

  // ----------------------------------------------------------- auxiliares --

  private requisitos(em: EntityManager) {
    return em.getRepository(DocumentoRequerido).find({
      where: { numeral: NUMERAL_LIQUIDACION, activo: true },
      order: { orden: 'ASC', nombre: 'ASC' },
    });
  }

  /** Deja la 10.2 como «no aplica», salvo que ya esté aprobada. */
  private async marcar102(em: EntityManager, procesoId: string, estado: 'NO_APLICA') {
    const repo = em.getRepository(ProcesoActividad);
    const actividad = await repo.findOne({ where: { procesoId, numeral: NUMERAL_LIQUIDACION } });
    if (!actividad) {
      await repo.save(repo.create({ procesoId, numeral: NUMERAL_LIQUIDACION, estado: estado as any, datos: {} }));
      return;
    }
    if (actividad.estado === 'APROBADO') return;
    actividad.estado = estado as any;
    await repo.save(actividad);
  }

  private anotarSecop(tramite: TramiteLiquidacion, dto: EvidenciaSecopDto, acceso: HiringAccess) {
    tramite.fechaPublicacion = dto.fecha;
    tramite.secopNumero = dto.secopNumero?.trim() || null;
    tramite.secopUrl = dto.secopUrl?.trim() || null;
    tramite.publicadaPor = acceso.userName;
    tramite.publicadaAt = new Date();
  }

  private validarFecha(fecha: string, minima: string | null, mensajeMinima: string) {
    if (fecha > this.hoy()) throw new BadRequestException('La fecha no puede ser futura: es la de un hecho ya ocurrido');
    if (minima && fecha < minima) throw new BadRequestException(mensajeMinima);
  }

  private async contratoDelProceso(em: EntityManager, procesoId: string, bloquear = false) {
    const consulta = em
      .getRepository(Contrato)
      .createQueryBuilder('c')
      .where('c.proceso_id = :procesoId', { procesoId })
      .andWhere("c.estado <> 'RECHAZADO'");
    if (bloquear) consulta.setLock('pessimistic_write');
    return consulta.getOne();
  }

  private tramiteVivo(em: EntityManager, contratoId: string) {
    return em
      .getRepository(TramiteLiquidacion)
      .createQueryBuilder('t')
      .where('t.contrato_id = :contratoId', { contratoId })
      .andWhere("t.estado <> 'DESISTIDA'")
      .getOne();
  }

  private resumen(t: TramiteLiquidacion) {
    return {
      id: t.id,
      radicado: t.radicado,
      clase: t.clase,
      claseNombre: NOMBRE_CLASE[t.clase],
      procesoId: t.procesoId,
      contratoId: t.contratoId,
      contratoPasado: !t.contratoId,
      contratoNumero: t.contratoNumero,
      notaRecibido: t.notaRecibido,
      recibidaPor: t.recibidaPor,
      recibidaAt: t.recibidaAt,
      estado: t.estado,
      estadoNombre: NOMBRE_ESTADO[t.estado],
      abogadoNombre: t.abogadoNombre,
      liderNombre: t.liderNombre,
      fechaPublicacion: t.fechaPublicacion,
      secopNumero: t.secopNumero,
      secopUrl: t.secopUrl,
      motivoCierre: t.motivoCierre,
      radicadaPor: t.radicadaPor,
      radicadaAt: t.radicadaAt,
      updatedAt: t.updatedAt,
    };
  }

  private verDocumento(d: DocumentoTramiteLiquidacion) {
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

  private documentosVigentes(em: EntityManager, tramiteId: string, clase: ClaseDocumentoLiquidacion) {
    return em.getRepository(DocumentoTramiteLiquidacion).find({ where: { tramiteId, clase, vigente: true } });
  }

  /** Guarda un archivo del trámite; si reemplaza otro del mismo requisito o clase, sube la versión. */
  private async guardarArchivo(
    em: EntityManager,
    tramiteId: string,
    clase: ClaseDocumentoLiquidacion,
    nombre: string,
    archivo: ArchivoSubido,
    acceso: HiringAccess,
    requisitoId: string | null = null,
  ) {
    const repo = em.getRepository(DocumentoTramiteLiquidacion);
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
    const repo = em.getRepository(DocumentoTramiteLiquidacion);
    const guardados: DocumentoTramiteLiquidacion[] = [];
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

  /** Los adicionales (BUG-018): la descripción es su nombre en el trámite; sin ella, el del archivo. */
  private async guardarAdicionales(
    em: EntityManager,
    tramiteId: string,
    archivos: ArchivoSubido[],
    acceso: HiringAccess,
    descripcion: string | null = null,
  ) {
    const repo = em.getRepository(DocumentoTramiteLiquidacion);
    const guardados: DocumentoTramiteLiquidacion[] = [];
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
      em.create(EventoTramiteLiquidacion, {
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

  private guardar(em: EntityManager, tramite: TramiteLiquidacion) {
    tramite.updatedAt = new Date();
    return em.save(tramite);
  }

  private async exigirTramite(em: EntityManager, id: string, bloquear = false) {
    const consulta = em.getRepository(TramiteLiquidacion).createQueryBuilder('t').where('t.id = :id', { id });
    if (bloquear) consulta.setLock('pessimistic_write');
    const tramite = await consulta.getOne();
    if (!tramite) throw new NotFoundException('El trámite no existe');
    return tramite;
  }

  private hoy() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  }
}
