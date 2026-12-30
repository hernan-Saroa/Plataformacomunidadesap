import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, FindOptionsWhere, In, IsNull } from 'typeorm';
import { createHash } from 'crypto';
import { unlink } from 'fs/promises';
import { basename, join } from 'path';

import { EstadoProceso, Proceso } from '../../entities/proceso.entity';
import { Expediente } from '../../entities/expediente.entity';
import {
  EstadoActividad,
  NUMERAL_ESTUDIO_PREVIO,
  ProcesoActividad,
} from '../../entities/proceso-actividad.entity';
import { CampoFormulario, TipoCampo } from '../../entities/campo-formulario.entity';
import { Documento } from '../../entities/documento.entity';
import { DocumentoProceso } from '../../entities/documento-proceso.entity';
import { DocumentoRequerido } from '../../entities/documento-requerido.entity';
import { CategoriaDocumento, carpetaDeCategoria } from '../../entities/categoria-documento.entity';
import { Cdp } from '../../entities/cdp.entity';
import {
  CargaDelDocumento,
  CdpsDelPaquete,
  carpetaDelDocumento,
  DocumentoDeTramiteParaPaquete,
  entradasDelPaquete,
  nombreSeguro,
} from './paquete-expediente';
import { Trazabilidad, AccionTraza } from '../../entities/trazabilidad.entity';
import { DecisionRevision, Revision } from '../../entities/revision.entity';
import { Modalidad } from '../../entities/modalidad.entity';
import { Actividad } from '../../entities/actividad.entity';
import { HiringAccess } from '../../auth/hiring-access';
import { PERMISO_PROCESO_BORRAR, PERMISO_PROCESO_VER_TODOS, tienePermiso } from '../../auth/permisos';
import { PermisosService } from '../../auth/permisos.service';
import { sinLoReservado } from '../incumplimiento/reserva-legal';
import { AlcanceService } from '../../auth/alcance.service';
import { AprobacionService } from '../aprobacion/aprobacion.service';
import { CadenaAprobacionService, NOMBRE_PAPEL } from '../cadena-aprobacion/cadena-aprobacion.service';
import { AccionEscalon } from '../../entities/cadena-aprobacion.entity';
import { CierreActividadService } from '../cierre-actividad/cierre-actividad.service';
import { FirmaOtpDto } from '../cierre-actividad/dto/firma-otp.dto';
import {
  BorrarProcesoDto,
  CorregirTipoPersonaDto,
  CrearProcesoDesdePaaDto,
  CrearProcesoDto,
  GuardarBorradorDto,
} from './dto/estudio-previo.dto';
import { STORAGE_PATH } from '../archivos';
import {
  ETIQUETA_TIPO_PERSONA,
  MODALIDAD_DIRECTA_POR_TIPO,
  modalidadConTipoPersona,
  tipoPersonaDe,
} from './tipo-persona';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import {
  NUMERAL_RADICACION as NUMERAL_RADICACION_DIRECCION,
  ParticipacionService,
  esSuya,
} from '../participacion/participacion.service';
import { cargarResponde, respondeEn, secuenciaEn } from '../participacion/quien-responde';
import { CdpService } from '../cdp/cdp.service';
import { RegistrarCdpExistenteDto } from '../cdp/dto/cdp.dto';
import { PaaAplicacion } from '../../entities/paa.entity';
import { ajustesDelComitePendientes } from '../comite-contratacion/ajustes';
import { CAMPOS_CONTROLADOS } from '../paa/estructura-paa';
import { esLineaOcupada, lineaParaCrear, type OrigenPaa } from '../paa/linea-para-crear';
import {
  DocumentosActividadService,
  soportesDeDevolucion,
} from '../documentos-actividad/documentos-actividad.service';

const ETAPA_ESTUDIOS_PREVIOS = 3;

/**
 * En qué queda la actividad según lo que decidió el revisor (EFDS-1183).
 *
 * Devolver la regresa a BORRADOR para que el área corrija y reenvíe. Negar la
 * deja NEGADA, que no vuelve a ser editable: si negar reusara DEVUELTO, el riel
 * le ofrecería al área editar y reenviar algo que ya nadie va a mirar.
 *
 * Función pura para poder fijar la regla sin base de datos.
 */
export function estadoTrasDecision(decision: DecisionRevision): EstadoActividad {
  if (decision === 'APROBADO') return 'APROBADO';
  if (decision === 'NEGADO') return 'NEGADO';
  return 'BORRADOR';
}

/**
 * Por qué el envío no puede salir todavía, en una frase.
 *
 * Se nombra todo lo que falta a la vez: quien se entera de una cosa, la
 * corrige y reenvía, y se choca con la siguiente, hace un viaje por cada una.
 *
 * Los documentos que faltan se nombran uno a uno y no se cuentan: «faltan dos
 * documentos» obliga a abrir la lista para saber cuáles, y el mensaje es justo
 * lo que se lee sin abrirla.
 */
export function porQueNoSePuedeRadicar(
  camposFaltantes: number,
  documentosDeLaLista: string[],
): string {
  const motivos: string[] = [];

  if (camposFaltantes > 0) motivos.push('faltan datos obligatorios');
  if (documentosDeLaLista.length > 0) {
    motivos.push(`falta por remitir ${documentosDeLaLista.join(', ')}`);
  }

  // No se llama sin motivos, pero una función que solo sabe explicar fallos no
  // puede quedarse muda si un día la llaman con todo en orden.
  if (motivos.length === 0) return 'El estudio previo está listo para radicar';

  return `No se puede radicar todavía: ${motivos.join('; ')}.`;
}

/**
 * Numeral 3.4: la revisión, que se resuelve desde el estudio previo.
 *
 * No tiene panel ni tarjeta en el riel: el abogado decide leyendo la 3.1, y
 * pedirle además que entre a otra actividad a dejar constancia sería un paso
 * que no aporta. Pero la actividad existe en la matriz, así que su estado sigue
 * la decisión en vez de quedarse en borrador para siempre —el expediente diría
 * que la revisión está pendiente cuando ya se resolvió—.
 */
export const NUMERAL_REVISION = '3.4';

/**
 * Si el estudio previo de este proceso es de quien intenta tocarlo (EFDS-1183).
 *
 * Editar la 3.1 dice que alguien diligencia estudios previos, no que
 * diligencie el de cualquier expediente de la entidad. Hasta ahora era lo
 * segundo: un estructurador de un área podía abrir y reescribir el estudio
 * previo que otra área había radicado.
 *
 * Es suyo si lo radicó —el área responde por lo que cargó— o si está en el
 * proceso, que es el caso de la Dirección cuando lo recibe y tiene que
 * completar algo antes de repartirlo.
 *
 * Tener «ver todos» no basta: ver el expediente de toda la entidad y poder
 * reescribirlo son cosas distintas, y confundirlas convierte un permiso de
 * consulta en uno de edición.
 *
 * Función pura para poder fijar la regla sin base de datos.
 */
export function esSuElEstudioPrevio(loRadico: boolean, estaEnElProceso: boolean): boolean {
  return loRadico || estaEnElProceso;
}

/**
 * Si la decisión termina el proceso, y con qué desenlace.
 *
 * Solo negar. Dejar el proceso EN_CURSO con su estudio previo negado haría que
 * el listado y las estadísticas contaran como vivo un expediente que nadie va a
 * volver a tocar.
 */
export function desenlaceTrasDecision(decision: DecisionRevision): EstadoProceso | null {
  return decision === 'NEGADO' ? 'NEGADO' : null;
}

/**
 * "Vacío" depende del tipo: un 0 en un campo numérico está diligenciado,
 * mientras que una cadena de espacios no lo está. Sin esto, `0` y `false`
 * se reportarían como faltantes.
 */
export function esVacio(tipo: TipoCampo, valor: unknown): boolean {
  if (valor === undefined || valor === null) return true;

  switch (tipo) {
    case 'numero':
    case 'moneda':
      return typeof valor !== 'number' || Number.isNaN(valor);
    case 'seleccion':
      if (Array.isArray(valor)) return valor.length === 0;
      return typeof valor !== 'string' || valor.trim() === '';
    default:
      return typeof valor !== 'string' || valor.trim() === '';
  }
}

/**
 * Un campo bloquea el envío solo si es obligatorio, se diligencia en el
 * formulario y está vacío.
 *
 * Los de solo lectura quedan fuera aunque sean obligatorios: su valor vive en
 * el proceso y nunca aparece en el JSON de la actividad, así que contarlos los
 * dejaría como faltantes para siempre y ningún estudio previo podría enviarse.
 */
export function esFaltante(
  campo: Pick<CampoFormulario, 'codigo' | 'tipo' | 'obligatorio' | 'soloLectura'>,
  datos: Record<string, any> | null | undefined,
): boolean {
  if (!campo.obligatorio || campo.soloLectura) return false;
  return esVacio(campo.tipo, datos?.[campo.codigo]);
}

/** JSON con claves ordenadas: el hash de un mismo contenido no debe variar. */
export function jsonCanonico(valor: any): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor);
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(',')}]`;
  const claves = Object.keys(valor).sort();
  return `{${claves.map((k) => `${JSON.stringify(k)}:${jsonCanonico(valor[k])}`).join(',')}}`;
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

@Injectable()
export class EstudioPrevioService implements OnModuleInit {
  private readonly logger = new Logger(EstudioPrevioService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly configuracionService: ConfiguracionService,
    private readonly participacion: ParticipacionService,
    private readonly permisos: PermisosService,
    private readonly aprobacion: AprobacionService,
    /** Aprobar la 3.4 puede cerrar la etapa 3 y radicar el CDP. */
    private readonly cdp: CdpService,
    /**
     * Si la 3.1 o la 3.4 exigen firmar con el token institucional (EFDS-2070).
     *
     * Quien envía y quien aprueba son dos personas y dos acciones distintas:
     * cada numeral tiene su propia regla, así que cada una firma la suya.
     */
    private readonly cierre: CierreActividadService,
    /**
     * Los documentos que pide la 3.1: el estudio previo firmado y el paquete
     * con el que se radica en la Dirección de Contratación (EFDS-2066).
     *
     * Lo consulta el envío, que es el acto de radicar. Quién puede armarlo es
     * la misma regla que protege el borrador, y se registra como guardia.
     */
    private readonly documentos: DocumentosActividadService,
    /**
     * Quién puede tomar de la bandeja o atender la de la Financiera (083): lo
     * que la vista de un proceso sin dueño pregunta antes de enseñarlo.
     */
    private readonly alcance: AlcanceService,
    /**
     * La cadena de escalones, cuando la 3.1 se aprueba por una (migración
     * 101). Opcional para que las pruebas que construyen el servicio a mano
     * sigan funcionando con solo la fuente de datos.
     */
    @Optional() cadenas?: CadenaAprobacionService,
  ) {
    this.cadenas = cadenas ?? new CadenaAprobacionService(dataSource);
  }

  private readonly cadenas: CadenaAprobacionService;

  /**
   * Exige que el estudio previo sea de quien lo está tocando.
   *
   * Se comprueba en guardar y en enviar, que son los dos puntos por donde entra
   * contenido. Leerlo sigue abierto a quien tenga acceso al proceso: el
   * problema nunca fue que se viera, sino que cualquiera pudiera reescribirlo.
   */
  private async exigirQueSeaSuyo(procesoId: string, acceso: HiringAccess) {
    const proceso = await this.dataSource.getRepository(Proceso).findOne({
      where: { id: procesoId },
    });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');

    const loRadico = this.loRadico(proceso, acceso);

    const enElProceso = (await this.participacion.procesosDe(acceso)).includes(procesoId);

    if (!esSuElEstudioPrevio(loRadico, enElProceso)) {
      // «Ver todos» sigue sin bastar: ver el expediente de toda la entidad y
      // poder reescribirlo son cosas distintas.
      throw new ForbiddenException(
        'Este estudio previo lo diligencia el área que radicó el proceso: tener permiso de editar no da acceso a los expedientes de otras áreas',
      );
    }
  }

  /**
   * Si quien pregunta radicó el proceso: es el área que redacta el estudio
   * previo, y la que tiene que corregirlo si se lo devuelven.
   */
  private loRadico(proceso: Pick<Proceso, 'createdBy'>, acceso?: HiringAccess): boolean {
    return (
      !!proceso.createdBy &&
      !!acceso?.userName &&
      proceso.createdBy.trim().toLowerCase() === acceso.userName.trim().toLowerCase()
    );
  }


  // ------------------------------------------------------------- proceso ---

  /** Modalidades vigentes, en el orden de las columnas de la matriz. */
  async modalidades() {
    return this.dataSource.getRepository(Modalidad).find({
      where: { activa: true },
      order: { orden: 'ASC' },
    });
  }

  /**
   * Crea el proceso desde una línea del PAA (migración 097).
   *
   * La línea dice objeto, modalidad y valor, y llena en la 3.1 lo que ya sabe:
   * objeto, línea, plazo, lugar y responsable. `paa_origen` guarda qué puso,
   * para que una versión nueva del PAA sepa después qué sigue siendo del Excel
   * y qué corrigió alguien a mano.
   */
  async crearProcesoDesdePaa(dto: CrearProcesoDesdePaaDto, acceso: HiringAccess) {
    try {
      return await this.dataSource.transaction(async (em) => {
        const paa = await lineaParaCrear(em, dto.paaLineaId);
        // En la Directa, el tipo de persona decide entre la de persona natural
        // y la general (lote QA #8). `paa_origen` sigue guardando la del PAA:
        // así una versión nueva que no cambie la línea no deshace la elección,
        // y una que sí la cambie la muestra como corregida a mano.
        return this.crearEn(
          em,
          {
            objeto: String(paa.origen.objeto ?? ''),
            modalidad: modalidadConTipoPersona(String(paa.origen.modalidad ?? ''), dto.tipoPersona),
            valorEstimado: Number(paa.origen.valorEstimado),
          },
          acceso,
          paa,
        );
      });
    } catch (error) {
      // Dos creaciones que se cruzaron sobre la misma línea: la que perdió
      // llega aquí por el índice único y no por `lineaParaCrear`.
      if (esLineaOcupada(error)) {
        throw new ConflictException('Otra persona acaba de crear un proceso con esta línea del PAA.');
      }
      throw error;
    }
  }

  /** Crea el proceso con datos dados, sin PAA: lo usan las pruebas e2e de las etapas siguientes. */
  async crearProceso(dto: CrearProcesoDto, acceso: HiringAccess) {
    return this.dataSource.transaction((em) => this.crearEn(em, dto, acceso, null));
  }

  private async crearEn(em: EntityManager, dto: CrearProcesoDto, acceso: HiringAccess, paa: OrigenPaa | null) {
    const anio = new Date().getFullYear();

    // La FK ya lo impediría, pero devolvería un 500 sin explicación.
    const modalidad = await em.findOne(Modalidad, {
      where: { codigo: dto.modalidad, activa: true },
    });
    if (!modalidad) {
      throw new BadRequestException(
        `La modalidad "${dto.modalidad}" no existe o ya no está vigente`,
      );
    }

    // Secuencias en vez de SELECT MAX: dos creaciones simultáneas no colisionan.
    const [{ n: nRad }] = await em.query(`SELECT nextval('hiring.radicado_seq') AS n`);
    const [{ n: nExp }] = await em.query(`SELECT nextval('hiring.expediente_seq') AS n`);

    const proceso = await em.save(Proceso, {
      radicado: `CTO-${anio}-${String(nRad).padStart(4, '0')}`,
      objeto: dto.objeto,
      modalidad: modalidad.codigo,
      valorEstimado: dto.valorEstimado,
      etapa: ETAPA_ESTUDIOS_PREVIOS,
      createdBy: acceso.userName,
      ...(paa && {
        paaLineaId: paa.linea.id,
        paaCodigo: paa.linea.codigo,
        paaRegionId: paa.region.id,
        paaAnio: paa.vigencia.anio,
        paaOrigen: paa.origen,
      }),
    } as Partial<Proceso>);

    const expediente = await em.save(Expediente, {
      procesoId: proceso.id,
      numeroExpediente: `EXP-${anio}-${String(nExp).padStart(4, '0')}`,
    } as Partial<Expediente>);

    // Instancia las 63 actividades de la matriz según la modalidad: las que
    // no aplican quedan en NO_APLICA en vez de omitirse, para que el
    // expediente deje constancia de por qué el proceso tuvo menos pasos.
    await this.configuracionService.instanciarActividades(em, proceso.id, modalidad.codigo);

    // El estudio previo (3.1) es la primera con la que trabaja el gestor.
    const actividad = await em.findOneOrFail(ProcesoActividad, {
      where: { procesoId: proceso.id, numeral: NUMERAL_ESTUDIO_PREVIO },
    });

    if (paa) {
      // La 3.1 nace con lo que el PAA ya dice; el área completa el resto.
      const delEstudio = CAMPOS_CONTROLADOS.filter((c) => c.destino === 'estudio_previo');
      actividad.datos = {
        ...actividad.datos,
        ...Object.fromEntries(
          delEstudio.filter((c) => paa.origen[c.campo] != null).map((c) => [c.campo, paa.origen[c.campo]]),
        ),
      };
      await em.save(ProcesoActividad, actividad);

      await em.save(PaaAplicacion, {
        procesoId: proceso.id,
        lineaOrigenId: null,
        lineaDestinoId: paa.linea.id,
        tipo: 'CREACION',
        campos: CAMPOS_CONTROLADOS.map((c) => ({
          campo: c.campo,
          etiqueta: c.etiqueta,
          antes: null,
          despues: paa.origen[c.campo] ?? null,
          aplicado: true,
        })),
        aplicadoPor: acceso.userName,
      } as Partial<PaaAplicacion>);
    }

    // La modalidad queda en la traza: si el catálogo cambia, el expediente
    // sigue mostrando con cuál nació el proceso. Y la línea del PAA, con su
    // versión: el PAA cambia y el expediente tiene que poder decir de cuál salió.
    await this.traza(em, proceso.id, 'proceso', proceso.id, 'CREAR', acceso, {
      radicado: proceso.radicado,
      expediente: expediente.numeroExpediente,
      modalidad: modalidad.codigo,
      modalidadNombre: modalidad.nombre,
      ...(tipoPersonaDe(modalidad.codigo) && { tipoPersona: tipoPersonaDe(modalidad.codigo) }),
      ...(paa && {
        paa: {
          region: paa.region.nombre,
          anio: paa.vigencia.anio,
          version: paa.version.numero,
          codigo: paa.linea.codigo,
        },
      }),
    });

    return { ...proceso, expediente, actividad };
  }

  /**
   * Si puede borrar procesos (108): solo el superadministrador.
   *
   * Contra la base y no solo contra el código, con el criterio de
   * `puedeVerTodos`: el JWT trae los roles, no los permisos.
   */
  async puedeBorrar(acceso?: HiringAccess): Promise<boolean> {
    if (!acceso) return false;
    if (tienePermiso(acceso, PERMISO_PROCESO_BORRAR)) return true;
    const suyos = await this.permisos.permisosDeRoles(acceso.roles ?? []);
    return suyos.includes(PERMISO_PROCESO_BORRAR);
  }

  /**
   * Borra el proceso con todo lo suyo (108).
   *
   * Las FK en cascada se llevan actividades, expediente, documentos,
   * participantes y trazabilidad, y la línea del PAA queda libre para otro
   * proceso. Se pide el radicado escrito, no solo un clic: no hay cómo
   * deshacerlo, y equivocarse de fila en el listado es fácil.
   *
   * Como la trazabilidad se va con el proceso, quién lo borró y por qué queda
   * en el log del servicio. Los archivos se borran del disco después de
   * confirmar, y solo los que ningún otro documento usa: si la transacción
   * fallara, el proceso seguiría ahí con sus archivos.
   */
  async borrarProceso(procesoId: string, dto: BorrarProcesoDto, acceso: HiringAccess) {
    const { radicado, archivos } = await this.dataSource.transaction(async (em) => {
      const proceso = await em.findOne(Proceso, { where: { id: procesoId } });
      if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
      if (dto.radicado.trim() !== proceso.radicado) {
        throw new BadRequestException(
          `Para borrarlo escribe el radicado tal cual: ${proceso.radicado}`,
        );
      }

      const filas: { archivo_url: string }[] = await em.query(
        `SELECT DISTINCT d.archivo_url
           FROM hiring.documentos d
           JOIN hiring.expedientes e ON e.id = d.expediente_id
          WHERE e.proceso_id = $1 AND d.archivo_url IS NOT NULL`,
        [procesoId],
      );
      await em.delete(Proceso, { id: procesoId });

      const urls = filas.map((f) => f.archivo_url);
      const enUso: { archivo_url: string }[] = urls.length
        ? await em.query(
            `SELECT DISTINCT archivo_url FROM hiring.documentos WHERE archivo_url = ANY($1::text[])`,
            [urls],
          )
        : [];
      const usados = new Set(enUso.map((f) => f.archivo_url));
      return { radicado: proceso.radicado, archivos: urls.filter((u) => !usados.has(u)) };
    });

    await Promise.all(
      archivos.map((url) => unlink(join(STORAGE_PATH, basename(url))).catch(() => undefined)),
    );
    this.logger.warn(
      `Proceso ${radicado} (${procesoId}) borrado por ${acceso.userName}: ${dto.motivo.trim()}`,
    );
    return { radicado, archivosBorrados: archivos.length };
  }

  /**
   * Si le corresponde ver los procesos de toda la entidad.
   *
   * El permiso se resuelve también contra la base, no solo contra la tabla de
   * roles del código: el JWT lleva los roles pero no los permisos —se mantiene
   * compacto a propósito— así que `tienePermiso` cae en `ROLES_QUE_OTORGAN`,
   * que solo conoce los roles previstos al escribirla. Un rol creado después
   * desde la administración quedaba sin ninguno.
   */
  private async puedeVerTodos(acceso?: HiringAccess): Promise<boolean> {
    if (!acceso) return true;
    if (tienePermiso(acceso, PERMISO_PROCESO_VER_TODOS)) return true;

    const suyos = await this.permisos.permisosDeRoles(acceso.roles ?? []);
    return suyos.includes(PERMISO_PROCESO_VER_TODOS);
  }

  /**
   * Un proceso, si a quien pregunta le corresponde verlo.
   *
   * Filtrar solo el listado no basta: con el id a la mano se entraba igual al
   * expediente de otra dependencia, y el id viaja en cada enlace que se
   * comparte. Se responde 404 y no 403 para no confirmar que el proceso
   * existe a quien no debe verlo.
   */
  async obtenerProceso(procesoId: string, acceso?: HiringAccess) {
    const proceso = await this.dataSource.getRepository(Proceso).findOne({
      where: { id: procesoId },
      relations: ['expediente'],
    });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');

    /**
     * Estar en el proceso también da acceso (EFDS-1183).
     *
     * El filtro original solo conocía a quien lo radicó, y desde que existe el
     * reparto eso deja fuera a media Dirección: el abogado al que le asignaron
     * el expediente recibiría 404 al abrir el suyo, y quien lo tomó de la
     * bandeja, otro tanto. Se comprueba en último lugar porque es la única de
     * las tres que consulta otra tabla.
     */
    if (acceso && proceso.createdBy !== acceso.userName) {
      const verTodos = await this.puedeVerTodos(acceso);
      const enElProceso =
        verTodos ||
        // Estar en el comité evaluador no cuenta: la 6.2 identifica a los
        // integrantes, no les abre el proceso. Quien deba trabajarlo entra
        // por rol o por puesto, como cualquiera.
        (await this.participacion.procesosDe(acceso)).includes(procesoId);

      /**
       * Y la bandeja, que es la cuarta vía y la más fácil de olvidar.
       *
       * Un proceso sin recibir no es de nadie todavía: quien puede tomarlo
       * tiene que poder abrirlo, o el listado le enseñaría lo que llegó a la
       * Dirección y al pulsarlo le diría que no existe. Es exactamente lo que
       * pasaba: la lista lo mostraba «en bandeja» y el detalle respondía 404.
       */
      const puedeRecibirlo =
        enElProceso ||
        ((await this.alcance.puedeEn(acceso, 'editar', NUMERAL_RADICACION_DIRECCION)) &&
          (await this.participacion.estaEnLaBandeja(procesoId)));

      if (!puedeRecibirlo) {
        // 404 y no 403, con el criterio de EFDS-1183: no se le confirma a quien
        // no debe verlo que el proceso existe.
        throw new NotFoundException('El proceso no existe o fue eliminado');
      }
    }

    return proceso;
  }

  /**
   * Los procesos que le corresponde ver a quien consulta, con su avance.
   *
   * El listado trae qué actividades faltan y qué bloquea cada proceso: en qué
   * etapa está es lo menos útil para el gestor.
   *
   * Y trae solo los suyos, salvo que tenga «ver todos» (EFDS-1183). El formato
   * de roles marca «Visualizar todos los procesos» con una sola X —el Jefe de
   * Oficina—, y sin este filtro cualquiera con acceso al módulo veía el
   * expediente de toda la entidad.
   *
   * `acceso` es opcional para no romper a quien ya llamaba sin él; sin acceso
   * se devuelve todo, que es el comportamiento anterior.
   */
  async listarProcesos(acceso?: HiringAccess) {
    const verTodos = await this.puedeVerTodos(acceso);

    /**
     * «Los míos» son cuatro cosas y no una (EFDS-1183): los que radiqué, los
     * que me repartieron, —si puedo tomar— los que están en la bandeja
     * esperando que alguien los reciba, y —si gestiono presupuesto— aquellos
     * cuya solicitud de CDP nadie ha atendido todavía.
     *
     * La tercera es la que hace posible el reparto por bandeja compartida: sin
     * ella el listado solo devuelve procesos en los que ya estás, así que nadie
     * podría ver, ni mucho menos tomar, uno que todavía no es de nadie.
     *
     * Las condiciones se construyen en vez de meter siempre un `In`: con la
     * lista vacía —un abogado al que aún no le han repartido nada— el `IN ()`
     * que genera TypeORM no es el filtro que uno espera, y aquí el error se
     * pagaría enseñando procesos ajenos.
     */
    const mios: FindOptionsWhere<Proceso>[] = [];
    if (!verTodos) {
      mios.push({ createdBy: acceso!.userName });

      const alcanzables = new Set(await this.participacion.procesosDe(acceso!));
      if (await this.alcance.puedeEn(acceso, 'editar', NUMERAL_RADICACION_DIRECCION)) {
        for (const id of await this.participacion.idsEnBandeja()) alcanzables.add(id);
      }
      if (alcanzables.size) mios.push({ id: In([...alcanzables]) });
    }

    const procesos = await this.dataSource.getRepository(Proceso).find({
      relations: ['expediente'],
      where: verTodos ? {} : mios,
      order: { createdAt: 'DESC' },
      take: 100,
    });
    if (procesos.length === 0) return [];

    const ids = procesos.map((p) => p.id);
    const actividades = await this.dataSource.getRepository(ProcesoActividad).find({
      where: { procesoId: In(ids) },
    });
    // Los de solo lectura se llenan desde el proceso y nunca están en el JSON
    // de la actividad; contarlos los dejaría como faltantes para siempre.
    const obligatorios = await this.dataSource.getRepository(CampoFormulario).find({
      where: {
        numeral: NUMERAL_ESTUDIO_PREVIO,
        obligatorio: true,
        activo: true,
        soloLectura: false,
      },
    });

    // Una sola lectura del catálogo para todo el listado, en vez de una por
    // proceso: son once filas y no cambian dentro de la misma respuesta.
    const nombreModalidad = new Map(
      (await this.dataSource.getRepository(Modalidad).find()).map((m) => [m.codigo, m.nombre]),
    );

    /*
     * El catálogo, también una sola vez: el listado dice en qué actividad va
     * cada proceso y a quién le toca, y para eso necesita el nombre, la etapa
     * y el orden de la matriz, no solo el numeral.
     */
    const catalogo = await this.dataSource
      .getRepository(Actividad)
      .find({ where: { activa: true }, order: { etapa: 'ASC', orden: 'ASC' } });
    const posicion = new Map(catalogo.map((a, i) => [a.numeral, i]));
    const delCatalogo = new Map(catalogo.map((a) => [a.numeral, a]));

    // Quién está en cada proceso, en una sola consulta para todo el listado.
    // Sin este dato la lista no puede distinguir un proceso que alguien lleva de
    // uno que sigue en la bandeja esperando que lo reciban.
    const participantes = await this.participacion.vigentesDe(ids);
    // Quién ocupa cada puesto y quién hace cada actividad (109).
    const responde = await cargarResponde(this.dataSource.manager, ids, acceso);
    // Los que una revisión del PAA tiene detenidos: la lista tiene que decirlo,
    // o el proceso parece esperando a alguien que no puede hacer nada.
    const detenidos = new Set<string>(
      (
        await this.dataSource.query(
          `SELECT DISTINCT proceso_id FROM hiring.paa_revisiones
            WHERE proceso_id = ANY($1) AND estado = 'PENDIENTE' AND bloquea`,
          [ids],
        )
      ).map((f: { proceso_id: string }) => f.proceso_id),
    );

    const porProceso = new Map<string, ProcesoActividad[]>();
    for (const a of actividades) {
      if (!porProceso.has(a.procesoId)) porProceso.set(a.procesoId, []);
      porProceso.get(a.procesoId)!.push(a);
    }

    return procesos.map((proceso) => {
      const propias = porProceso.get(proceso.id) ?? [];
      const estudioPrevio = propias.find((a) => a.numeral === NUMERAL_ESTUDIO_PREVIO);

      const faltantes = estudioPrevio
        ? obligatorios.filter((c) => esVacio(c.tipo, estudioPrevio.datos?.[c.codigo])).length
        : obligatorios.length;

      const enElProceso = participantes.get(proceso.id) ?? [];
      const quien = (papel: 'CONTRATACION' | 'FINANCIERA') => {
        const p = enElProceso.find((x) => x.papel === papel);
        return p
          ? { nombre: p.nombre, usuarioNombre: p.usuarioNombre, esMio: acceso ? esSuya(p, acceso) : false }
          : null;
      };
      const contratacion = quien('CONTRATACION');

      return {
        ...proceso,
        modalidadNombre: proceso.modalidad
          ? (nombreModalidad.get(proceso.modalidad) ?? proceso.modalidad)
          : null,
        /**
         * Quién lo lleva. `enBandeja` no es «falta un dato»: es un proceso que
         * llegó a la Dirección y que nadie ha recibido, y decirlo es lo único
         * que impide que se quede ahí semanas.
         */
        /** Para que la lista le diga «te toca» al área cuando el estudio es suyo. */
        radicadoPorMi: this.loRadico(proceso, acceso),
        paaDetenido: detenidos.has(proceso.id),
        participacion: {
          contratacion,
          financiera: quien('FINANCIERA'),
          /** Quién ocupa cada puesto del proceso (109). */
          puestos: [...(responde.ocupantes.get(proceso.id)?.entries() ?? [])].map(([puestoId, o]) => ({
            puesto: responde.puestos.get(puestoId) ?? 'Puesto archivado',
            nombre: o.nombre,
            esMio:
              !!acceso &&
              (o.usuarioId === acceso.userId ||
                o.usuarioNombre.trim().toLowerCase() === (acceso.userName ?? '').trim().toLowerCase()),
          })),
          enBandeja: !contratacion && estudioPrevio?.estado === 'EN_REVISION',
        },
        // Estado del numeral 3.1 y cuánto le falta para poder enviarse
        estudioPrevio: estudioPrevio
          ? {
              estado: estudioPrevio.estado,
              version: estudioPrevio.version,
              camposFaltantes: faltantes,
              camposObligatorios: obligatorios.length,
              actualizadoEn: estudioPrevio.updatedAt,
            }
          : null,
        // En el orden de la matriz y con lo que hace falta para decir en qué
        // punto va el proceso y a quién le toca. Las retiradas del catálogo no
        // se listan: nadie puede trabajarlas.
        actividades: propias
          .filter((a) => delCatalogo.has(a.numeral))
          .sort((x, y) => posicion.get(x.numeral)! - posicion.get(y.numeral)!)
          .map((a) => {
            const deLaMatriz = delCatalogo.get(a.numeral)!;
            return {
              numeral: a.numeral,
              estado: a.estado,
              nombre: deLaMatriz.nombre,
              etapa: deLaMatriz.etapa,
              actualizadoEn: a.updatedAt,
              responsableCargo: deLaMatriz.responsableCargo,
              responde: respondeEn(responde, proceso.id, proceso.modalidad ?? null, a.numeral, acceso),
              secuencia: secuenciaEn(responde, proceso.id, proceso.modalidad ?? null, a.numeral),
            };
          }),
      };
    });
  }

  // ------------------------------------------------------ tipo de persona ---

  /**
   * Si quien mira puede corregir el tipo de persona (lote QA #8, MEJ-020).
   *
   * Quien creó el proceso, en la Directa, mientras el estudio previo siga en
   * sus manos: en revisión o aprobado, el tipo de persona es parte de lo que
   * se revisa, y corregirlo pasa por devolverlo.
   */
  private tipoPersonaCorregible(
    proceso: Pick<Proceso, 'modalidad' | 'etapa' | 'createdBy' | 'estado'>,
    estadoEstudio: string,
    acceso?: HiringAccess,
  ): boolean {
    return (
      !!tipoPersonaDe(proceso.modalidad) &&
      proceso.etapa === ETAPA_ESTUDIOS_PREVIOS &&
      proceso.estado === 'EN_CURSO' &&
      ['BORRADOR', 'DEVUELTO'].includes(estadoEstudio) &&
      this.loRadico(proceso, acceso)
    );
  }

  /** Cuántos documentos vigentes tiene el proceso: corregir el tipo de persona cambia la lista que los pide. */
  private async documentosCargados(em: EntityManager, procesoId: string): Promise<number> {
    return em.getRepository(DocumentoProceso).count({ where: { procesoId, anuladoAt: IsNull() } });
  }

  /**
   * Corrige el tipo de persona de una Contratación Directa (lote QA #8, MEJ-020).
   *
   * Cambia entre la de persona natural y la general sin tocar la línea del
   * PAA: el proceso sigue ocupándola y `paa_origen` no cambia. Como cambiar la
   * modalidad, vuelve a decidir qué actividades recorre; lo que ya se cargó no
   * se borra, la lista lo enseña aparte como «de la modalidad anterior».
   */
  async corregirTipoPersona(procesoId: string, dto: CorregirTipoPersonaDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      const proceso = await this.validarEtapa(em, procesoId);
      const actividad = await this.obtenerActividad(em, procesoId, true);
      const anterior = tipoPersonaDe(proceso.modalidad);
      if (!anterior) {
        throw new BadRequestException('El tipo de persona solo se corrige en procesos de Contratación Directa');
      }
      if (!this.tipoPersonaCorregible(proceso, actividad.estado, acceso)) {
        throw new ConflictException(
          actividad.estado === 'BORRADOR' || actividad.estado === 'DEVUELTO'
            ? 'Solo quien creó el proceso puede corregir el tipo de persona'
            : 'El estudio previo ya se envió: el tipo de persona se corrige devolviéndolo',
        );
      }
      if (anterior === dto.tipoPersona) return;

      const modalidadAnterior = proceso.modalidad;
      proceso.modalidad = MODALIDAD_DIRECTA_POR_TIPO[dto.tipoPersona];
      await em.save(Proceso, proceso);

      const actividadesCambiadas = await this.configuracionService.reaplicarModalidad(
        em,
        procesoId,
        proceso.modalidad,
      );
      const modalidad = await em.findOne(Modalidad, { where: { codigo: proceso.modalidad } });

      await this.traza(em, procesoId, 'estudio_previo', actividad.id, 'CAMBIAR_MODALIDAD', acceso, {
        modalidad: proceso.modalidad,
        modalidadNombre: modalidad?.nombre ?? proceso.modalidad,
        modalidadAnterior,
        tipoPersona: ETIQUETA_TIPO_PERSONA[dto.tipoPersona],
        tipoPersonaAnterior: ETIQUETA_TIPO_PERSONA[anterior],
        motivo: dto.motivo?.trim() || null,
        documentosCargados: await this.documentosCargados(em, procesoId),
        actividadesCambiadas,
      });
    });

    return this.obtener(procesoId, acceso);
  }

  // ------------------------------------------------------ estudio previo ---

  /** Devuelve los datos y la definición de campos: el front dibuja desde aquí. */
  async obtener(procesoId: string, acceso?: HiringAccess) {
    const proceso = await this.obtenerProceso(procesoId, acceso);
    const actividad = await this.obtenerActividad(this.dataSource.manager, procesoId);
    const campos = await this.camposDe(this.dataSource.manager);

    // El nombre y no solo el código: la pantalla debe decir "Mínima Cuantía",
    // no "MINIMA_CUANTIA", y resolverlo en el cliente obligaría a pedir el
    // catálogo entero solo para traducir una palabra.
    const modalidad = proceso.modalidad
      ? await this.dataSource
          .getRepository(Modalidad)
          .findOne({ where: { codigo: proceso.modalidad } })
      : null;

    return {
      proceso: {
        id: proceso.id,
        radicado: proceso.radicado,
        objeto: proceso.objeto,
        modalidad: proceso.modalidad,
        modalidadNombre: modalidad?.nombre ?? proceso.modalidad,
        valorEstimado: proceso.valorEstimado,
        etapa: proceso.etapa,
        expediente: proceso.expediente?.numeroExpediente,
        radicadoPorMi: this.loRadico(proceso, acceso),
        // El desenlace y si una revisión del PAA lo detiene: la ficha no puede
        // decir «te toca» de un proceso cancelado o detenido.
        estado: proceso.estado,
        paaDetenido: await this.detenidoPorElPaa(procesoId),
        // Lo decide el servicio, no la pantalla (108): el botón de borrar no
        // se le enseña a nadie más que al superadministrador.
        puedeBorrar: await this.puedeBorrar(acceso),
        // Solo en la Directa (lote QA #8): natural o jurídica, y si quien
        // mira puede corregirlo.
        tipoPersona: tipoPersonaDe(proceso.modalidad),
        tipoPersonaCorregible: this.tipoPersonaCorregible(proceso, actividad.estado, acceso),
        documentosCargados: tipoPersonaDe(proceso.modalidad)
          ? await this.documentosCargados(this.dataSource.manager, procesoId)
          : 0,
      },
      estado: actividad.estado,
      version: actividad.version,
      // El valor y el objeto viven en el proceso y los dicta la línea del PAA
      // (105). Se inyectan aquí para que el estudio previo los muestre en su
      // sitio, y que lo mostrado sea siempre lo del proceso y no una copia.
      datos: {
        ...actividad.datos,
        valor_estimado: proceso.valorEstimado,
        objeto_contratar: proceso.objeto,
      } as Record<string, any>,
      definicionCampos: campos,
      editable: actividad.estado === 'BORRADOR',
      /**
       * Quién resuelve la 3.4 y si le toca a quien está mirando (EFDS-1183).
       *
       * Va aquí y no en una consulta aparte porque la pantalla lo necesita en
       * el mismo momento en que dibuja los botones: pedirlo después dejaría un
       * instante en que ofrece decidir a quien no puede.
       */
      revision: acceso ? await this.quienRevisa(procesoId, acceso) : null,
      /**
       * Los ajustes a los que el Comité sujetó su recomendación, si siguen
       * pendientes (155): mientras tanto, los documentos aprobados se pueden
       * sustituir sin devolver el proceso.
       */
      ajustesDelComite: await this.ajustesDelComite(procesoId, actividad.estado),
    };
  }

  private async ajustesDelComite(procesoId: string, estado: string) {
    if (estado !== 'APROBADO') return null;
    const sesion = await ajustesDelComitePendientes(this.dataSource.manager, procesoId);
    return sesion ? { fecha: sesion.fecha, condiciones: sesion.condiciones } : null;
  }

  /** Si una revisión del PAA pendiente detiene el proceso (migración 097). */
  private async detenidoPorElPaa(procesoId: string): Promise<boolean> {
    const [fila] = await this.dataSource.query(
      `SELECT 1 FROM hiring.paa_revisiones WHERE proceso_id = $1 AND estado = 'PENDIENTE' AND bloquea LIMIT 1`,
      [procesoId],
    );
    return !!fila;
  }

  /**
   * Quién revisa el estudio previo y si le toca a quien pregunta.
   *
   * La revisión es siempre la ronda de la aprobación de la 3.1 (109): un
   * escalón suelto o una cadena, con roles, personas o puestos. Ya no hay un
   * camino aparte para el abogado: si la Dirección quiere que lo revise el
   * abogado del proceso, la 3.1 la aprueba el puesto Abogado.
   */
  private async quienRevisa(procesoId: string, acceso: HiringAccess) {
    const actividad = await this.obtenerActividad(this.dataSource.manager, procesoId);
    const ronda = await this.cadenas.rondaParaMostrar(actividad, acceso);
    if (!ronda) {
      return { puedeDecidir: false, motivo: null, espera: null, ronda: null, acciones: [] as AccionEscalon[] };
    }
    const pendiente = ronda.estado === 'EN_CURSO' ? ronda.escalones.find((e) => e.estado === 'PENDIENTE') : undefined;
    const puede = ronda.acciones.length > 0;
    return {
      puedeDecidir: puede,
      motivo: puede ? null : ('EN_CADENA' as const),
      /** A quién espera, o por qué no le toca a quien mira, en una frase. */
      espera:
        ronda.motivo ??
        // Que falta asignar el puesto del escalón, o que su ocupante perdió el permiso.
        ronda.espera ??
        (pendiente
          ? `Espera al escalón ${pendiente.orden}, ${pendiente.nombre}: ${pendiente.responsables.join(' o ')}.`
          : null),
      ronda,
      acciones: ronda.acciones,
    };
  }

  /**
   * Guarda sin validar obligatorios: el usuario puede dejarlo a medias.
   *
   * En revisión solo lo cambia el escalón que lo está revisando, si su cadena
   * le deja corregir los datos y abrió la corrección con su nota (149). Sigue
   * en revisión: corregir no es devolver.
   */
  async guardarBorrador(procesoId: string, dto: GuardarBorradorDto, acceso: HiringAccess) {
    const correccion = await this.cadenas.correccionEnCurso(
      this.dataSource.manager,
      procesoId,
      NUMERAL_ESTUDIO_PREVIO,
      acceso,
      'DATOS',
    );
    if (!correccion) await this.exigirQueSeaSuyo(procesoId, acceso);

    return this.dataSource.transaction(async (em) => {
      await this.validarEtapa(em, procesoId);

      const actividad = await this.obtenerActividad(em, procesoId, true);
      if (actividad.estado === 'EN_REVISION' && !correccion) {
        throw new ConflictException('El estudio previo está en revisión y no admite cambios');
      }
      if (actividad.estado === 'APROBADO') {
        throw new ConflictException('El estudio previo ya fue aprobado y no admite cambios');
      }
      if (dto.version !== undefined && dto.version !== actividad.version) {
        throw new ConflictException(
          'Otra sesión guardó cambios sobre este estudio previo. Recarga antes de continuar.',
        );
      }

      const campos = await this.camposDe(em);
      const tipologiaAntes = actividad.datos?.tipologia_contractual ?? null;
      actividad.datos = await this.filtrarYValidar(em, dto.datos, campos);
      actividad.version += 1;
      await em.save(ProcesoActividad, actividad);

      // La tipología decide si el proceso abre el sobre económico en audiencia
      // (7.1.1, solo obra pública): si cambió, el riel se vuelve a decidir.
      if ((actividad.datos?.tipologia_contractual ?? null) !== tipologiaAntes) {
        const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
        if (proceso?.modalidad) {
          await this.configuracionService.reaplicarModalidad(em, procesoId, proceso.modalidad);
        }
      }

      await this.traza(em, procesoId, 'estudio_previo', actividad.id, 'GUARDAR', acceso, {
        version: actividad.version,
        ...(correccion ? { correccion: correccion.id } : {}),
      });
      if (correccion) {
        await this.cadenas.anotarCambio(em, correccion, {
          accion: 'DATOS',
          documento: `Datos del estudio previo (versión ${actividad.version})`,
        });
      }

      return { estado: actividad.estado, version: actividad.version, datos: actividad.datos };
    });
  }

  /**
   * Criterio 2: si faltan obligatorios devuelve 422 con la lista.
   * Criterio 1: si está completo, registra el estudio previo como documento
   * del expediente electrónico.
   */
  async enviar(procesoId: string, acceso: HiringAccess, firma?: FirmaOtpDto) {
    await this.exigirQueSeaSuyo(procesoId, acceso);

    return this.dataSource.transaction(async (em) => {
      await this.validarEtapa(em, procesoId);

      // Lock pesimista: sin esto, dos envíos simultáneos pasarían ambos la
      // verificación de estado y registrarían dos snapshots.
      const actividad = await this.obtenerActividad(em, procesoId, true);
      if (actividad.estado === 'EN_REVISION') {
        throw new ConflictException('El estudio previo ya fue enviado');
      }
      if (actividad.estado === 'APROBADO') {
        throw new ConflictException('El estudio previo ya fue aprobado');
      }

      const campos = await this.camposDe(em);
      const faltantes = campos
        .filter((c) => esFaltante(c, actividad.datos))
        .map((c) => ({ codigo: c.codigo, etiqueta: c.etiqueta, grupo: c.grupo }));

      const expediente = await em.findOne(Expediente, { where: { procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      /*
       * Enviar es radicar: el proceso aparece en la bandeja de la Dirección en
       * cuanto la 3.1 entra en revisión, y el procedimiento manda remitir «los
       * documentos previstos en la lista de chequeo que resulten aplicables,
       * según la modalidad de contratación».
       *
       * Desde EFDS-2066 el estudio previo firmado es un documento más de esa
       * lista —la fila de su formato—, así que una sola pregunta cubre lo que
       * antes se contaba por separado.
       *
       * Y solo esa pregunta: lo que se pide lo decide Configuración. Aquí se
       * exigía además «al menos un adjunto» cuando la lista quedaba vacía, pero
       * con la lista vacía la pantalla no tiene dónde subirlo, así que el área
       * quedaba pidiéndosele un documento sin sitio para entregarlo. El aviso
       * de una lista sin obligatorios va ahora en Configuración, que es donde
       * se puede corregir.
       */
      const proceso = await em.findOne(Proceso, { where: { id: procesoId } });
      const sinRadicar = await this.documentos.faltantes(procesoId, NUMERAL_ESTUDIO_PREVIO, em);

      if (faltantes.length > 0 || sinRadicar.length > 0) {
        throw new UnprocessableEntityException({
          message: porQueNoSePuedeRadicar(
            faltantes.length,
            sinRadicar.map((r) => r.nombre),
          ),
          camposFaltantes: faltantes,
          documentoFaltante: false,
          documentosDeLaLista: sinRadicar.map((r) => ({
            codigo: r.codigo,
            nombre: r.nombre,
          })),
        });
      }

      /*
       * Y el CDP, si la modalidad lo exige antes de radicar (migración 100).
       *
       * Aquí y no solo en la pantalla: el botón deshabilitado no impide que
       * alguien llame a la API directamente. Va después de los faltantes para
       * que el área corrija primero lo que es del estudio previo.
       */
      if (proceso) await this.cdp.exigirGestionAntesDeRadicar(em, proceso);

      // Copia inmutable de lo enviado: es lo que queda como documento del
      // expediente, con hash para poder probar que no se alteró.
      const snapshot = { ...actividad.datos };
      await em.save(Documento, {
        expedienteId: expediente.id,
        numeral: NUMERAL_ESTUDIO_PREVIO,
        tipo: 'SNAPSHOT_FORMULARIO',
        nombre: 'Estudio previo',
        contenidoSnapshot: snapshot,
        hashSha256: sha256(jsonCanonico(snapshot)),
        version: actividad.version,
        subidoPor: acceso.userName,
      } as Partial<Documento>);

      /*
       * Entra en revisión solo si alguien la revisa.
       *
       * Antes se forzaba EN_REVISION siempre, aunque nadie estuviera
       * configurado para aprobarla: el estudio previo quedaba «pendiente de
       * revisión» sin que existiera revisor, y a quien lo envió se le ofrecían
       * los botones de aprobar y devolver que el servicio le iba a rechazar.
       *
       * La matriz pone la revisión del estudio previo en la 3.4 —«revisiones,
       * mesas de trabajo y observaciones al estudio previo»—, no aquí. Si el
       * área decide además revisarlo en la 3.1, lo configura y esto lo respeta,
       * igual que en las otras treinta y siete actividades.
       */
      // La modalidad importa: una regla puede exigir revisión solo en algunas.
      // Es el mismo `proceso` que se leyó para la lista de chequeo.
      const revisan = await this.aprobacion.aprobadoresDe(
        NUMERAL_ESTUDIO_PREVIO,
        proceso?.modalidad ?? null,
        em,
        procesoId,
      );

      // La firma es de quien envía, no de quien luego aprueba la 3.4: cada
      // quien firma su propia acción (EFDS-2070).
      if (await this.cierre.exigeFirma(em, NUMERAL_ESTUDIO_PREVIO)) {
        this.cierre.exigirFirmaValida(firma);
      }

      actividad.estado = revisan ? 'EN_REVISION' : 'APROBADO';
      actividad.enviadoPor = acceso.userName;
      // Los avisos buscan por cuenta a quien envió: con solo el nombre, la
      // devolución de la 3.1 no le llegaba a nadie.
      actividad.enviadoPorId = acceso.userId ?? null;
      actividad.enviadoAt = new Date();
      if (firma) {
        actividad.datos = { ...(actividad.datos ?? {}), firma };
      }
      await em.save(ProcesoActividad, actividad);

      /*
       * El envío abre la ronda en el primer escalón, sea una cadena o un
       * escalón suelto (109): ya no hay revisión del abogado por fuera de la
       * aprobación configurada.
       */
      if (revisan) {
        await this.cadenas.iniciar(em, actividad, revisan, acceso);
      }

      await this.traza(em, procesoId, 'estudio_previo', actividad.id, 'ENVIAR', acceso, {
        version: actividad.version,
        fundamentoJuridico: snapshot['fundamento_juridico'],
      });

      return {
        estado: actividad.estado,
        enviadoPor: actividad.enviadoPor,
        enviadoAt: actividad.enviadoAt,
      };
    });
  }

  // ------------------------------------------- el CDP desde la 3.1 (100) ---

  /**
   * El CDP visto desde el estudio previo, con lo que quien mira puede hacer.
   *
   * `puedeGestionar` lo responde el backend con las mismas reglas que protegen
   * el borrador: si la pantalla lo dedujera, ofrecería botones que la API
   * rechaza cuando ya es tarde.
   */
  async cdpDelEstudioPrevio(procesoId: string, acceso: HiringAccess) {
    const gestion = await this.cdp.gestionDesdeElEstudioPrevio(procesoId);
    let puedeGestionar = gestion.aplica;
    if (puedeGestionar) {
      try {
        await this.exigirPaqueteEditable(this.dataSource.manager, procesoId, acceso);
      } catch {
        puedeGestionar = false;
      }
    }
    return { ...gestion, puedeGestionar };
  }

  /**
   * Cargar el CDP es parte de preparar el estudio previo: lo puede hacer quien
   * lo prepara y mientras lo tiene en sus manos —borrador o devuelto—. Si se
   * lo devolvieron, lo cargado se conserva y se puede corregir.
   */
  async registrarCdp(
    procesoId: string,
    dto: RegistrarCdpExistenteDto,
    archivo: { filename: string; originalname: string; mimetype: string; size: number } | null,
    hash: string | null,
    acceso: HiringAccess,
  ) {
    await this.dataSource.transaction(async (em) => {
      await this.exigirPaqueteEditable(em, procesoId, acceso);
      await this.cdp.registrarDesdeElEstudioPrevio(em, procesoId, dto, archivo, hash, acceso);
    });
    return this.cdpDelEstudioPrevio(procesoId, acceso);
  }

  async retirarCdp(procesoId: string, motivo: string | undefined, acceso: HiringAccess, cdpId?: string) {
    await this.dataSource.transaction(async (em) => {
      await this.exigirPaqueteEditable(em, procesoId, acceso);
      await this.cdp.retirarDesdeElEstudioPrevio(em, procesoId, motivo, acceso, cdpId);
    });
    return this.cdpDelEstudioPrevio(procesoId, acceso);
  }

  // -------------------------------------------------- lista de chequeo (3.1) ---

  /**
   * Las reglas de la 3.1 sobre sus documentos, para el catálogo único.
   *
   * La lista la resuelve `DocumentosActividadService` como la de cualquier
   * actividad; lo propio de esta es quién y cuándo puede tocarla, y eso sigue
   * viviendo aquí porque es la misma regla que protege el borrador.
   */
  onModuleInit() {
    this.documentos.registrarGuardia(NUMERAL_ESTUDIO_PREVIO, {
      antesDeCambiar: (em, procesoId, _cambio, acceso) =>
        this.exigirPaqueteEditable(em, procesoId, acceso, { documentos: true }),
    });
  }

  /**
   * El radicado con el que se remitió el paquete.
   *
   * La lista viaja por la ruta de documentos de la actividad; esto es lo único
   * del acto de radicar que no es un documento. Leer sigue abierto a quien vea
   * el proceso: la Dirección tiene que poder comprobar qué recibió.
   */
  async radicado(procesoId: string) {
    const proceso = await this.dataSource
      .getRepository(Proceso)
      .findOne({ where: { id: procesoId } });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
    return { radicadoGestionDocumental: proceso.radicadoGestionDocumental ?? null };
  }

  /**
   * Anota el consecutivo de Active Document con el que el área remitió el
   * paquete.
   *
   * Se puede corregir mientras el paquete sea editable: el número se transcribe
   * a mano —no hay integración con Active Document— y un dígito mal copiado
   * sería un expediente que no cruza con nada. Vacío lo borra: el procedimiento
   * admite remitir por correo o por carpeta compartida, vías que no generan
   * consecutivo.
   */
  async anotarRadicadoDeLaRadicacion(
    procesoId: string,
    radicado: string | null,
    acceso: HiringAccess,
  ) {
    await this.dataSource.transaction(async (em) => {
      await this.exigirPaqueteEditable(em, procesoId, acceso);

      const proceso = await em.findOne(Proceso, { where: { id: procesoId } });
      if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');

      proceso.radicadoGestionDocumental = radicado?.trim() || null;
      await em.save(proceso);

      await this.traza(em, procesoId, 'procesos', proceso.id, 'RADICAR', acceso, {
        actividad: NUMERAL_ESTUDIO_PREVIO,
        radicadoGestionDocumental: proceso.radicadoGestionDocumental,
      });
    });

    return this.radicado(procesoId);
  }

  /**
   * Quién y cuándo puede tocar los documentos de la 3.1.
   *
   * DEVUELTO y BORRADOR sí: devolver existe justamente para que el área
   * corrija, y lo que le devuelven puede ser un documento mal remitido.
   * Cambiarlos mientras el abogado revisa le movería el suelo bajo los pies.
   *
   * Aprobado, los documentos —solo ellos, con `documentos`— se pueden ajustar
   * mientras el Comité tenga ajustes pendientes (155): recomendó contratar
   * sujeto a ellos, y el proceso sigue sin retroceder. Los ajusta el área o el
   * equipo jurídico del proceso.
   */
  private async exigirPaqueteEditable(
    em: EntityManager,
    procesoId: string,
    acceso: HiringAccess,
    opciones: { documentos?: boolean } = {},
  ) {
    await this.exigirQueSeaSuyo(procesoId, acceso);

    const actividad = await em.getRepository(ProcesoActividad).findOne({
      where: { procesoId, numeral: NUMERAL_ESTUDIO_PREVIO },
    });
    if (!actividad) throw new NotFoundException('El proceso no tiene estudio previo iniciado');

    if (actividad.estado === 'EN_REVISION') {
      throw new ConflictException(
        'El estudio previo está en revisión: sus documentos no se pueden cambiar mientras lo miran',
      );
    }
    if (
      actividad.estado === 'APROBADO' &&
      opciones.documentos &&
      (await ajustesDelComitePendientes(em, procesoId))
    ) {
      return;
    }
    if (actividad.estado === 'APROBADO') {
      throw new ConflictException('El estudio previo ya fue aprobado y no admite cambios');
    }
    if (actividad.estado === 'NEGADO') {
      throw new ConflictException('El proceso fue negado: no hay radicación que completar');
    }
  }

  // ------------------------------------------------------------- revisión ---

  /**
   * Aprueba el estudio previo enviado (numeral 3.4). A partir de aquí el
   * proceso puede continuar a las etapas siguientes.
   */
  async aprobar(
    procesoId: string,
    observaciones: string | undefined,
    acceso: HiringAccess,
    firma?: FirmaOtpDto,
  ) {
    return this.decidirRevision(procesoId, 'APROBADO', observaciones, acceso, firma);
  }

  /**
   * Devuelve el estudio previo al gestor con observaciones. Vuelve a
   * BORRADOR para que pueda corregirlo y reenviarlo.
   */
  /**
   * Devuelve el estudio previo porque cambió la línea del PAA de la que nació.
   *
   * La misma devolución que hace el abogado en la 3.4 —la 3.1 vuelve al área
   * con la observación y la 3.4 se reabre para cuando regrese—, pero sin exigir
   * que esté en revisión: el cambio puede llegar con la 3.1 ya aprobada,
   * mientras la etapa 3 sigue abierta. Si el área todavía la tiene, no hay nada
   * que devolver y solo queda la constancia.
   *
   * Recibe el EntityManager porque corre dentro de la decisión de la revisión:
   * si algo falla, ni la revisión queda resuelta ni el estudio devuelto.
   */
  async devolverPorCambioDelPaa(em: EntityManager, procesoId: string, observaciones: string, acceso: HiringAccess) {
    const actividad = await this.obtenerActividad(em, procesoId, true);
    const estabaCerrado = actividad.estado === 'EN_REVISION' || actividad.estado === 'APROBADO';

    if (estabaCerrado) await this.devolverAlArea(em, procesoId, actividad, observaciones, acceso);

    // La traza de siempre: el motor de avisos le dice al área que le devolvieron
    // el estudio previo y por qué, sin un aviso nuevo para esto.
    await this.traza(em, procesoId, 'estudio_previo', actividad.id, 'DEVOLVER', acceso, {
      version: actividad.version,
      observaciones,
      porCambioDelPaa: true,
      estabaCerrado,
    });
    return { estado: actividad.estado, estabaCerrado };
  }

  /**
   * Quien tomó el proceso en la 3.3 le devuelve el estudio previo al área.
   *
   * Recibirlo es también mirarlo: si llega incompleto o con algo que no
   * corresponde, la Dirección no tiene por qué repartirlo a los abogados para
   * que sean ellos quienes lo devuelvan. Es la misma devolución de la revisión
   * —la 3.1 vuelve al área con la observación, la ronda de la cadena se cancela
   * y la 3.4 queda abierta para cuando regrese—, pero fuera de la cadena: quien
   * devuelve no es un escalón, es quien lleva el proceso, y lo sigue llevando
   * cuando el área lo reenvíe.
   */
  async devolverDesdeLaRadicacion(procesoId: string, observaciones: string, acceso: HiringAccess) {
    if ((observaciones?.trim().length ?? 0) < 10) {
      throw new BadRequestException('Escribe las observaciones para el área: es lo que va a corregir');
    }
    return this.dataSource.transaction(async (em) => {
      await this.participacion.exigirQueLoLleve(procesoId, acceso, em);
      const actividad = await this.obtenerActividad(em, procesoId, true);
      if (actividad.estado !== 'EN_REVISION') {
        throw new ConflictException(
          actividad.estado === 'APROBADO'
            ? 'El estudio previo ya fue aprobado: ya no se devuelve desde la radicación'
            : 'El estudio previo no está en revisión: el área lo tiene y no hay nada que devolverle',
        );
      }

      await this.devolverAlArea(em, procesoId, actividad, observaciones, acceso);
      // La traza de siempre: el motor de avisos le dice al área que le
      // devolvieron el estudio previo y por qué.
      await this.traza(em, procesoId, 'estudio_previo', actividad.id, 'DEVOLVER', acceso, {
        version: actividad.version,
        observaciones: observaciones.trim(),
        desdeLaRadicacion: true,
      });
      return { estado: actividad.estado };
    });
  }

  /**
   * La 3.1 vuelve al área: queda la revisión con la observación, la ronda de la
   * cadena se cierra sin decidirse (101) y la 3.4 se reabre para cuando vuelva.
   */
  private async devolverAlArea(
    em: EntityManager,
    procesoId: string,
    actividad: ProcesoActividad,
    observaciones: string,
    acceso: HiringAccess,
  ) {
    await em.save(Revision, {
      procesoActividadId: actividad.id,
      decision: 'DEVUELTO',
      observaciones: observaciones.trim(),
      versionRevisada: actividad.version,
      revisadoPor: acceso.userName,
      revisadoPorId: acceso.userId,
    } as Partial<Revision>);

    actividad.estado = 'DEVUELTO';
    actividad.revisadoPor = acceso.userName;
    actividad.revisadoAt = new Date();
    await em.save(ProcesoActividad, actividad);
    await this.cerrarLaRevision(em, procesoId, 'DEVUELTO', acceso);
    await this.cadenas.cancelarRonda(em, actividad.id, 'CANCELADA');
  }

  /**
   * Devuelve el estudio previo: al área, o a un escalón anterior de la cadena
   * si el que devuelve lo tiene configurado (149). En el segundo caso sigue en
   * revisión: lo corrige ese escalón y la ronda continúa.
   */
  async devolver(procesoId: string, observaciones: string, acceso: HiringAccess, devolverA: number | null = null) {
    if (!observaciones?.trim()) {
      throw new BadRequestException(
        'Las observaciones son obligatorias al devolver un estudio previo',
      );
    }
    return this.decidirRevision(procesoId, 'DEVUELTO', observaciones, acceso, undefined, devolverA);
  }

  /**
   * Niega el proceso: la contratación no procede (EFDS-1183).
   *
   * No es devolver. Devolver es «corrígelo y vuelve» y deja el proceso vivo
   * esperando una corrección; negar cierra el expediente y no admite reenvío.
   * Antes solo existía la primera, así que un proceso rechazado de plano se
   * devolvía —y el área se quedaba esperando saber qué corregir— o se quedaba
   * en revisión para siempre.
   *
   * El desenlace es del proceso y no solo de la actividad: si la Dirección dice
   * que la contratación no procede, lo que termina es la contratación.
   *
   * No se puede deshacer mientras la Dirección de Contratación no diga lo
   * contrario: reabrir un proceso negado es una actuación con su propia
   * justificación, no un botón de «me equivoqué».
   */
  async negar(procesoId: string, observaciones: string, acceso: HiringAccess) {
    if (!observaciones?.trim()) {
      throw new BadRequestException(
        'Escribe el motivo de la negación: el área necesita saber por qué se niega el proceso',
      );
    }
    return this.decidirRevision(procesoId, 'NEGADO', observaciones, acceso);
  }

  private async decidirRevision(
    procesoId: string,
    decision: DecisionRevision,
    observaciones: string | undefined,
    acceso: HiringAccess,
    firma?: FirmaOtpDto,
    devolverA: number | null = null,
  ) {
    // Decide el escalón que espera (109). Un envío de antes sin ronda recibe
    // la suya al preparar la decisión, con la aprobación que rige hoy.
    return this.decidirEnCadena(procesoId, decision, observaciones, acceso, firma, devolverA);
  }

  /**
   * La decisión de un escalón de la cadena de la 3.1 (migración 101).
   *
   * Los efectos del estudio previo —cerrar la 3.4, radicar el CDP si se cerró
   * la etapa, terminar el proceso al negar— solo ocurren cuando la ronda se
   * cierra: una aprobación intermedia pasa el estudio al siguiente escalón y
   * no ratifica nada. Devolver lo regresa al área, y al reenviarlo la cadena
   * empieza otra vez; o, si el escalón lo tiene configurado, a un escalón
   * anterior (149), y entonces sigue en revisión y la 3.4 no cambia.
   */
  private async decidirEnCadena(
    procesoId: string,
    decision: DecisionRevision,
    observaciones: string | undefined,
    acceso: HiringAccess,
    firma?: FirmaOtpDto,
    devolverA: number | null = null,
  ) {
    const accion: AccionEscalon =
      decision === 'APROBADO' ? 'APROBAR' : decision === 'NEGADO' ? 'NEGAR' : 'DEVOLVER';

    return this.dataSource.transaction(async (em) => {
      const actividad = await this.obtenerActividad(em, procesoId, true);
      const proceso = await em.findOne(Proceso, { where: { id: procesoId } });

      const preparada = await this.cadenas.prepararDecision(
        em,
        actividad,
        proceso?.modalidad ?? null,
        accion,
        acceso,
        devolverA,
      );
      const { tras } = preparada;

      // La firma es de quien da la aprobación definitiva (EFDS-2070).
      if (tras.aprobacionDefinitiva && (await this.cierre.exigeFirma(em, NUMERAL_REVISION))) {
        this.cierre.exigirFirmaValida(firma);
      }

      await this.cadenas.registrarDecision(
        em,
        preparada,
        observaciones?.trim() || null,
        acceso,
        estadoTrasDecision('DEVUELTO'),
      );

      // La 3.4 solo cambia cuando la ronda se cierra.
      if (tras.ronda !== 'EN_CURSO') {
        await this.cerrarLaRevision(em, procesoId, decision, acceso, firma);
      }
      if (tras.aprobacionDefinitiva) {
        await this.cdp.abrirEtapa4SiCerroLaEtapa3(em, procesoId, acceso);
      }
      const desenlace = desenlaceTrasDecision(decision);
      if (desenlace) {
        await em.update(Proceso, { id: procesoId }, { estado: desenlace });
      }

      await this.traza(
        em,
        procesoId,
        'estudio_previo',
        actividad.id,
        decision === 'APROBADO' ? 'APROBAR' : decision === 'NEGADO' ? 'RECHAZAR' : 'DEVOLVER',
        acceso,
        {
          version: actividad.version,
          observaciones,
          ronda: preparada.ronda.ronda,
          escalon: preparada.escalon.orden,
          escalonNombre: preparada.escalon.nombre,
          // Para los avisos: una intermedia no es «se aprobó».
          definitiva: tras.aprobacionDefinitiva,
          activado: tras.activado,
          // Devuelto dentro de la cadena (149): a qué escalón, para el aviso.
          devueltoA: tras.devueltoA,
        },
      );

      return {
        estado: actividad.estado,
        devueltoA: tras.devueltoA,
        decision,
        revisadoPor: actividad.revisadoPor,
        revisadoAt: actividad.revisadoAt,
        escalon: preparada.escalon.orden,
        definitiva: tras.aprobacionDefinitiva,
      };
    });
  }

  /**
   * Deja la 3.4 al día con lo que el abogado acaba de decidir.
   *
   * Aprobar y negar la cierran: la revisión ocurrió y concluyó, con las dos.
   * Devolver la reabre, porque el estudio previo va a volver y habrá que
   * mirarlo otra vez.
   *
   * Sin esto la actividad se quedaba en BORRADOR aunque la decisión estuviera
   * tomada, y el expediente decía que la revisión seguía pendiente.
   */
  private async cerrarLaRevision(
    em: EntityManager,
    procesoId: string,
    decision: DecisionRevision,
    acceso: HiringAccess,
    firma?: FirmaOtpDto,
  ) {
    const revision = await em.getRepository(ProcesoActividad).findOne({
      where: { procesoId, numeral: NUMERAL_REVISION },
    });
    if (!revision || revision.estado === 'NO_APLICA') return;

    const concluida = decision !== 'DEVUELTO';

    revision.estado = concluida ? 'APROBADO' : 'BORRADOR';
    revision.revisadoPor = concluida ? acceso.userName : (null as any);
    revision.revisadoAt = concluida ? new Date() : (null as any);
    if (decision === 'APROBADO' && firma) {
      revision.datos = { ...(revision.datos ?? {}), firma };
    }
    await em.save(ProcesoActividad, revision);
  }

  /** Historial de revisiones del estudio previo, de la más reciente a la más antigua. */
  async revisiones(procesoId: string) {
    const actividad = await this.obtenerActividad(this.dataSource.manager, procesoId);
    const revisiones = await this.dataSource.getRepository(Revision).find({
      where: { procesoActividadId: actividad.id },
      order: { createdAt: 'DESC' },
    });
    // El archivo de cada devolución, para que el área abra las correcciones
    // marcadas desde el aviso sin buscarlas en el expediente.
    const soportes = await soportesDeDevolucion(
      this.dataSource.manager,
      revisiones.flatMap((r) => r.soportesDocumentoIds ?? []),
    );
    return revisiones.map((r) => ({
      ...r,
      soportes: (r.soportesDocumentoIds ?? []).flatMap((id) => soportes.get(id) ?? []),
    }));
  }

  // ----------------------------------------------------------- expediente ---

  /** Sin permiso sobre el incumplimiento, sus documentos no aparecen (EFDS-1182). */
  async expediente(procesoId: string, acceso?: HiringAccess) {
    const proceso = await this.obtenerProceso(procesoId);
    const expediente = proceso.expediente;
    if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

    const documentos = await sinLoReservado(
      this.dataSource.manager,
      this.alcance,
      procesoId,
      acceso,
      await this.dataSource.getRepository(Documento).find({
        where: { expedienteId: expediente.id },
        order: { createdAt: 'DESC' },
      }),
    );

    /*
     * Qué requisito cubre cada archivo, cuando cubre alguno.
     *
     * Sin esto no se pueden distinguir los documentos de la lista de chequeo
     * de los adjuntos propios de la actividad: comparten numeral —son de la
     * misma— y el expediente los listaba mezclados, así que el memorando de
     * solicitud aparecía junto al estudio previo como si fuera otro estudio
     * previo. Es la distinción que la 063 vino a hacer posible.
     *
     * Los anulados entran: un requisito sustituido dejó de cubrirlo, pero el
     * archivo siguió sin ser el entregable de la actividad.
     */
    const cargas = await this.dataSource
      .getRepository(DocumentoProceso)
      .find({ where: { procesoId } });
    const requisitos = new Map(cargas.map((d) => [d.documentoId, d]));

    /*
     * Y cómo se llama ese requisito. El código solo lo entiende el sistema: el
     * expediente agrupa por él y tiene que poder decir «Memorando de
     * solicitud», no MEMORANDO_SOLICITUD. Por numeral y código, que es la
     * llave del catálogo; se leen también los inactivos, porque un requisito
     * retirado después no deja de nombrar lo que ya se cargó.
     */
    const catalogo = cargas.length
      ? await this.dataSource.getRepository(DocumentoRequerido).find({
          where: { codigo: In([...new Set(cargas.map((c) => c.codigo))]) },
        })
      : [];
    const nombreRequisito = new Map(catalogo.map((r) => [`${r.numeral}|${r.codigo}`, r.nombre]));

    /*
     * La categoría de cada uno, con la regla del .ZIP (MEJ-018): la vista por
     * categorías del expediente muestra lo mismo que se descarga.
     */
    const categorias = await this.dataSource.getRepository(CategoriaDocumento).find();
    const porId = new Map(categorias.map((c) => [c.id, c]));
    const categoriaDeRequisito = new Map(
      catalogo.map((r) => [`${r.numeral}|${r.codigo}`, r.categoriaId ? (porId.get(r.categoriaId) ?? null) : null]),
    );
    const cargasPorDocumento = new Map<string, CargaDelDocumento>(
      cargas.map((c) => [c.documentoId, { numeral: c.numeral, codigo: c.codigo, sustituido: !!c.anuladoAt }]),
    );
    const cdps = await this.cdpsDelPaquete(procesoId, categorias);
    const carpetaDe = (d: Documento) => {
      if (!d.archivoUrl) return undefined;
      const destino = carpetaDelDocumento(d, cargasPorDocumento, categoriaDeRequisito, new Map(), cdps);
      return destino ? { categoria: destino.categoria ? carpetaDeCategoria(destino.categoria) : null, orden: destino.categoria?.orden ?? null } : null;
    };

    return {
      numeroExpediente: expediente.numeroExpediente,
      estado: expediente.estado,
      fechaApertura: expediente.fechaApertura,
      documentos: documentos.map((d) => {
        const carga = requisitos.get(d.id);
        return {
          id: d.id,
          tipo: d.tipo,
          nombre: d.nombre,
          numeral: d.numeral,
          /** Código del requisito que cubre; null si es un adjunto de la actividad. */
          requisito: carga?.codigo ?? null,
          requisitoNombre: carga
            ? (nombreRequisito.get(`${carga.numeral}|${carga.codigo}`) ?? null)
            : null,
          /** Si otro archivo lo sustituyó como soporte del requisito. */
          sustituido: !!carga?.anuladoAt,
          /**
           * Dónde va en el .ZIP (MEJ-018): «1. ANTECEDENTES» y su orden, o
           * categoría null si va a «Sin categoría». `null` entero si no va
           * —no es la versión vigente—; ausente si no es un archivo.
           */
          enElZip: carpetaDe(d),
          mimeType: d.archivoMimeType,
          tamano: d.archivoTamano ? Number(d.archivoTamano) : null,
          hashSha256: d.hashSha256,
          version: d.version,
          subidoPor: d.subidoPor,
          createdAt: d.createdAt,
          // El snapshot se devuelve completo: es el estudio previo registrado
          contenido: d.tipo === 'SNAPSHOT_FORMULARIO' ? d.contenidoSnapshot : undefined,
          descargaUrl: d.archivoUrl ? `/files/${d.archivoUrl.split('/').pop()}` : undefined,
        };
      }),
    };
  }

  /**
   * Lo que va en el .ZIP del expediente (168, MEJ-014): cada archivo vigente,
   * en la carpeta de la categoría de su requisito. Con `numeral`, solo los de
   * esa actividad —la descarga desde la revisión—.
   */
  async paqueteDelExpediente(procesoId: string, numeral?: string | null, acceso?: HiringAccess) {
    const proceso = await this.obtenerProceso(procesoId);
    const expediente = proceso.expediente;
    if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

    const [todos, cargas, actividades] = await Promise.all([
      this.dataSource.getRepository(Documento).find({ where: { expedienteId: expediente.id }, order: { createdAt: 'ASC' } }),
      this.dataSource.getRepository(DocumentoProceso).find({ where: { procesoId } }),
      this.dataSource.getRepository(Actividad).find(),
    ]);
    const documentos = await sinLoReservado(this.dataSource.manager, this.alcance, procesoId, acceso, todos);

    const porDocumento = new Map<string, CargaDelDocumento>(
      cargas.map((c) => [c.documentoId, { numeral: c.numeral, codigo: c.codigo, sustituido: !!c.anuladoAt }]),
    );
    const requisitos = cargas.length
      ? await this.dataSource.getRepository(DocumentoRequerido).find({
          where: { codigo: In([...new Set(cargas.map((c) => c.codigo))]) },
        })
      : [];
    const categorias = new Map(
      (await this.dataSource.getRepository(CategoriaDocumento).find()).map((c) => [c.id, c]),
    );
    const categoriaDeRequisito = new Map(
      requisitos.map((r) => [`${r.numeral}|${r.codigo}`, r.categoriaId ? (categorias.get(r.categoriaId) ?? null) : null]),
    );

    const entradas = entradasDelPaquete(
      documentos,
      porDocumento,
      categoriaDeRequisito,
      new Map(actividades.map((a) => [a.numeral, a.nombre])),
      numeral,
      await this.cdpsDelPaquete(procesoId, [...categorias.values()]),
      numeral ? [] : await this.documentosDeTramitesDelPaquete(procesoId),
    );
    if (!entradas.length) {
      throw new NotFoundException(
        numeral ? `La actividad ${numeral} no tiene documentos para descargar` : 'El expediente no tiene documentos para descargar',
      );
    }

    const nombre = nombreSeguro(
      `Expediente ${expediente.numeroExpediente ?? proceso.radicado ?? procesoId}${numeral ? ` - ${numeral}` : ''}.zip`,
    );
    return { nombre, entradas };
  }

  /**
   * Los documentos vigentes de las modificaciones, la liquidación o el cierre
   * del proceso (BUG-018): el expediente del proceso no los guarda —cada
   * trámite tiene los suyos—, pero la descarga completa sí los lleva.
   */
  private async documentosDeTramitesDelPaquete(procesoId: string): Promise<DocumentoDeTramiteParaPaquete[]> {
    return this.dataSource.query(
      `SELECT t.radicado, 'Modificación' AS tramite, d.nombre,
              d.archivo_nombre_original AS "archivoNombreOriginal", d.archivo_url AS "archivoUrl"
         FROM hiring.documentos_tramite_modificacion d
         JOIN hiring.tramites_modificacion t ON t.id = d.tramite_id
        WHERE t.proceso_id = $1 AND d.vigente AND d.archivo_url IS NOT NULL
       UNION ALL
       SELECT t.radicado, CASE t.clase WHEN 'CIERRE' THEN 'Cierre' ELSE 'Liquidación' END, d.nombre,
              d.archivo_nombre_original, d.archivo_url
         FROM hiring.documentos_tramite_liquidacion d
         JOIN hiring.tramites_liquidacion t ON t.id = d.tramite_id
        WHERE t.proceso_id = $1 AND d.vigente AND d.archivo_url IS NOT NULL
        ORDER BY 1, 3`,
      [procesoId],
    );
  }

  /**
   * Los soportes de los CDP del proceso y su carpeta (174, MEJ-017).
   *
   * Vigente es el que señala un CDP expedido. Fuera quedan el de un CDP
   * anulado y el que una corrección reemplazó —la traza RECTIFICAR guarda cuál
   * había antes—: siguen en el expediente como historia, pero no son la
   * versión vigente y en el .ZIP saldrían duplicados.
   */
  private async cdpsDelPaquete(procesoId: string, categorias: CategoriaDocumento[]): Promise<CdpsDelPaquete> {
    const cdps = await this.dataSource.getRepository(Cdp).find({ where: { procesoId } });
    const vigentes = new Set(
      cdps.filter((c) => c.estado === 'EXPEDIDO' && c.documentoId).map((c) => c.documentoId as string),
    );
    const descartados = new Set(
      cdps.filter((c) => c.estado !== 'EXPEDIDO' && c.documentoId).map((c) => c.documentoId as string),
    );
    const correcciones: { documento: string | null }[] = await this.dataSource.query(
      `SELECT detalle->'antes'->>'documento' AS documento
         FROM hiring.trazabilidad
        WHERE proceso_id = $1 AND entidad = 'cdp' AND accion = 'RECTIFICAR'`,
      [procesoId],
    );
    correcciones.forEach((c) => c.documento && descartados.add(c.documento));
    const categoria = categorias.find((c) => c.guardaCdp && c.activa) ?? null;
    return { vigentes, descartados, categoria };
  }

  async registrarAdjunto(
    procesoId: string,
    archivo: { filename: string; originalname: string; mimetype: string; size: number; buffer?: Buffer; path?: string },
    hash: string,
    acceso: HiringAccess,
  ) {
    return this.dataSource.transaction(async (em) => {
      const actividad = await this.obtenerActividad(em, procesoId);
      if (actividad.estado === 'EN_REVISION') {
        throw new ConflictException('El estudio previo ya fue enviado; no admite nuevos adjuntos');
      }

      const expediente = await em.findOne(Expediente, { where: { procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      const documento = await em.save(Documento, {
        expedienteId: expediente.id,
        numeral: NUMERAL_ESTUDIO_PREVIO,
        tipo: 'ADJUNTO',
        nombre: archivo.originalname,
        archivoUrl: `hiring/files/${archivo.filename}`,
        archivoNombreOriginal: archivo.originalname,
        archivoMimeType: archivo.mimetype,
        archivoTamano: archivo.size,
        hashSha256: hash,
        subidoPor: acceso.userName,
      } as Partial<Documento>);

      await this.traza(em, procesoId, 'documento', documento.id, 'ADJUNTAR', acceso, {
        nombre: archivo.originalname,
      });

      return documento;
    });
  }

  /**
   * Retira un documento adjuntado al estudio previo.
   *
   * Se borra la fila y no se marca como anulada: la traza ya deja constancia
   * de que se cargó y de que se retiró, con quién y cuándo. El archivo en
   * disco se conserva —el expediente debe poder probar qué se entregó—.
   */
  async retirarAdjunto(procesoId: string, documentoId: string, acceso: HiringAccess) {
    return this.dataSource.transaction(async (em) => {
      const actividad = await this.obtenerActividad(em, procesoId);
      if (actividad.estado === 'EN_REVISION') {
        throw new ConflictException('El estudio previo ya fue enviado; no admite retirar adjuntos');
      }

      const expediente = await em.findOne(Expediente, { where: { procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      const documento = await em.findOne(Documento, {
        where: { id: documentoId, expedienteId: expediente.id },
      });
      if (!documento) throw new NotFoundException('El documento no está en este expediente');

      if (documento.numeral !== NUMERAL_ESTUDIO_PREVIO) {
        throw new BadRequestException('El documento no pertenece al estudio previo');
      }

      // El snapshot del formulario no es un adjunto que alguien pueda quitar:
      // es la copia de lo que se envió a revisión, y sin ella la revisión no
      // prueba nada.
      if (documento.tipo !== 'ADJUNTO') {
        throw new BadRequestException(
          'Este registro no es un adjunto sino la copia de lo que se envió a revisión: no se retira ni se reemplaza',
        );
      }

      await this.traza(em, procesoId, 'documento', documento.id, 'ANULAR', acceso, {
        nombre: documento.archivoNombreOriginal ?? documento.nombre,
      });

      await em.getRepository(Documento).remove(documento);

      return { retirado: true };
    });
  }

  /**
   * Reemplaza un documento adjuntado al estudio previo por otro.
   *
   * Es retirar y volver a adjuntar en una sola operación, no dos sueltas: dos
   * filas de traza (ANULAR y ADJUNTAR) no dicen que fueron la misma acción, y
   * quien revisa el expediente después tiene que adivinar que uno reemplazó
   * al otro. Aquí queda una sola fila, con el documento que salió y el que
   * entró en su lugar. El archivo retirado se conserva en disco, igual que en
   * `retirarAdjunto`: el expediente debe poder probar qué se entregó antes.
   */
  async reemplazarAdjunto(
    procesoId: string,
    documentoId: string,
    archivo: { filename: string; originalname: string; mimetype: string; size: number; buffer?: Buffer; path?: string },
    hash: string,
    acceso: HiringAccess,
  ) {
    return this.dataSource.transaction(async (em) => {
      const actividad = await this.obtenerActividad(em, procesoId);
      if (actividad.estado === 'EN_REVISION') {
        throw new ConflictException('El estudio previo ya fue enviado; no admite reemplazar adjuntos');
      }

      const expediente = await em.findOne(Expediente, { where: { procesoId } });
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      const anterior = await em.findOne(Documento, {
        where: { id: documentoId, expedienteId: expediente.id },
      });
      if (!anterior) throw new NotFoundException('El documento no está en este expediente');

      if (anterior.numeral !== NUMERAL_ESTUDIO_PREVIO) {
        throw new BadRequestException('El documento no pertenece al estudio previo');
      }

      // El snapshot del formulario no es un adjunto que alguien pueda
      // reemplazar: es la copia de lo que se envió a revisión.
      if (anterior.tipo !== 'ADJUNTO') {
        throw new BadRequestException(
          'Este registro no es un adjunto sino la copia de lo que se envió a revisión: no se retira ni se reemplaza',
        );
      }

      const nuevo = await em.save(Documento, {
        expedienteId: expediente.id,
        numeral: NUMERAL_ESTUDIO_PREVIO,
        tipo: 'ADJUNTO',
        nombre: archivo.originalname,
        archivoUrl: `hiring/files/${archivo.filename}`,
        archivoNombreOriginal: archivo.originalname,
        archivoMimeType: archivo.mimetype,
        archivoTamano: archivo.size,
        hashSha256: hash,
        subidoPor: acceso.userName,
      } as Partial<Documento>);

      await this.traza(em, procesoId, 'documento', nuevo.id, 'REEMPLAZAR', acceso, {
        nombre: archivo.originalname,
        reemplaza: anterior.id,
        nombreAnterior: anterior.archivoNombreOriginal ?? anterior.nombre,
      });

      await em.getRepository(Documento).remove(anterior);

      return nuevo;
    });
  }

  // --------------------------------------------------------------- apoyo ---

  private async obtenerActividad(em: EntityManager, procesoId: string, bloquear = false) {
    const actividad = await em.findOne(ProcesoActividad, {
      where: { procesoId, numeral: NUMERAL_ESTUDIO_PREVIO },
      lock: bloquear ? { mode: 'pessimistic_write' } : undefined,
    });
    if (!actividad) throw new NotFoundException('El proceso no tiene estudio previo iniciado');
    return actividad;
  }

  private async validarEtapa(em: EntityManager, procesoId: string) {
    const proceso = await em.findOne(Proceso, { where: { id: procesoId } });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
    if (proceso.etapa !== ETAPA_ESTUDIOS_PREVIOS) {
      throw new ConflictException(
        `El proceso está en la etapa ${proceso.etapa}; el estudio previo solo se edita en la etapa ${ETAPA_ESTUDIOS_PREVIOS}`,
      );
    }
    return proceso;
  }

  private camposDe(em: EntityManager) {
    return em.find(CampoFormulario, {
      where: { numeral: NUMERAL_ESTUDIO_PREVIO, activo: true },
      order: { orden: 'ASC' },
    });
  }

  /**
   * Solo entran códigos definidos en la configuración, con el tipo correcto.
   * Evita que el expediente termine guardando basura enviada por el cliente.
   */
  private async filtrarYValidar(
    em: EntityManager,
    datos: Record<string, any>,
    campos: CampoFormulario[],
  ) {
    const porCodigo = new Map(campos.map((c) => [c.codigo, c]));
    const desconocidos = Object.keys(datos ?? {}).filter((k) => !porCodigo.has(k));

    if (desconocidos.length > 0) {
      // Un código que existe pero está desactivado es un campo retirado del
      // formulario: los procesos que alcanzaron a diligenciarlo siguen
      // enviándolo, y rechazarlos los dejaría sin poder guardar. Se descarta.
      // Uno que no existe en absoluto sí es un cliente inventando claves, y
      // ahí el rechazo protege el expediente.
      const retirados = await em.find(CampoFormulario, {
        where: { numeral: NUMERAL_ESTUDIO_PREVIO, codigo: In(desconocidos) },
        select: ['codigo'],
      });
      const conocidos = new Set(retirados.map((c) => c.codigo));
      const inventados = desconocidos.filter((c) => !conocidos.has(c));

      if (inventados.length > 0) {
        throw new BadRequestException(
          `El formulario envió campos que el estudio previo no tiene (${inventados.join(', ')}): recarga la página e inténtalo de nuevo`,
        );
      }

      for (const codigo of desconocidos) delete datos[codigo];
    }

    const limpio: Record<string, any> = {};
    for (const [codigo, valor] of Object.entries(datos ?? {})) {
      const campo = porCodigo.get(codigo)!;
      if (valor === null || valor === undefined) continue;

      // Los campos de solo lectura se devuelven al front para que los muestre,
      // así que vuelven en el guardado. No se persisten aquí: su origen es el
      // proceso, y guardarlos crearía una segunda copia que puede divergir.
      if (campo.soloLectura) continue;

      switch (campo.tipo) {
        case 'numero':
        case 'moneda': {
          const n = typeof valor === 'string' ? Number(valor) : valor;
          if (typeof n !== 'number' || Number.isNaN(n)) {
            throw new BadRequestException(`El campo "${campo.etiqueta}" debe ser numérico`);
          }
          limpio[codigo] = n;
          break;
        }
        case 'seleccion': {
          const opciones = campo.opciones ?? [];
          const valores = Array.isArray(valor) ? valor : [valor];
          const invalido = valores.find((v) => v !== '' && !opciones.includes(v));
          if (invalido !== undefined) {
            throw new BadRequestException(
              `El valor "${invalido}" no es una opción válida de "${campo.etiqueta}"`,
            );
          }
          limpio[codigo] = valor;
          break;
        }
        default: {
          if (typeof valor !== 'string') {
            throw new BadRequestException(`El campo "${campo.etiqueta}" debe ser texto`);
          }
          if (valor.length > 20000) {
            throw new BadRequestException(`El campo "${campo.etiqueta}" admite hasta 20.000 caracteres`);
          }
          limpio[codigo] = valor;
        }
      }
    }
    return limpio;
  }

  private traza(
    em: EntityManager,
    procesoId: string,
    entidad: string,
    entidadId: string,
    accion: AccionTraza,
    acceso: HiringAccess,
    detalle?: Record<string, any>,
  ) {
    return em.save(Trazabilidad, {
      procesoId,
      entidad,
      entidadId,
      accion,
      detalle,
      usuarioId: acceso.userId,
      usuarioNombre: acceso.userName,
    } as Partial<Trazabilidad>);
  }
}
