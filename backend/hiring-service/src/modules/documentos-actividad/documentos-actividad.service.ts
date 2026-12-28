import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { CategoriaDocumento } from '../../entities/categoria-documento.entity';
import { access } from 'fs/promises';
import { basename, join } from 'path';

import { HiringAccess } from '../../auth/hiring-access';
import { NUMERAL_DE_LO_RESERVADO, sinLoReservado } from '../incumplimiento/reserva-legal';
import { AlcanceService } from '../../auth/alcance.service';
import { CorreccionEnRevision } from '../../entities/cadena-aprobacion.entity';
import { CadenaAprobacionService } from '../cadena-aprobacion/cadena-aprobacion.service';
import { Documento } from '../../entities/documento.entity';
import { DocumentoPliegoDefinitivo } from '../../entities/documento-pliego-definitivo.entity';
import { DocumentoProceso } from '../../entities/documento-proceso.entity';
import { DocumentoNoAplica } from '../../entities/documento-no-aplica.entity';
import { DiaNoHabil } from '../../entities/dia-no-habil.entity';
import { DocumentoRequerido } from '../../entities/documento-requerido.entity';
import { Expediente } from '../../entities/expediente.entity';
import { Plantilla } from '../../entities/plantilla.entity';
import { Proceso } from '../../entities/proceso.entity';
import {
  NUMERAL_ESTUDIO_PREVIO,
  ProcesoActividad,
} from '../../entities/proceso-actividad.entity';
import { AccionTraza, Trazabilidad } from '../../entities/trazabilidad.entity';
import { Revision } from '../../entities/revision.entity';
import { STORAGE_PATH } from '../archivos';
import { exigirExpedienteAbierto } from '../archivo-expediente/expediente-archivado';
import {
  aplicaAlProceso,
  ESTADOS_CERRADOS,
  GuardiaDeDocumentos,
  hoyEnBogota,
  MotivoPendiente,
  nombreDelPendiente,
  pendientesDeLaLista,
  venceEl,
  vigentesAlCierre,
} from './requisitos';

/**
 * Un documento que traba la actividad (169): el requisito, con el nombre ya
 * dicho para los mensajes —«(vencido el …)»— y por qué traba.
 */
export type PendienteDeLaLista = DocumentoRequerido & { motivo: MotivoPendiente; vencio?: string };

/** Lo mínimo para justificar un «No aplica»: más que un «n/a». */
const JUSTIFICACION_MINIMA = 10;

/** Un archivo ya recibido por multer. */
export interface ArchivoRecibido {
  filename: string;
  originalname: string;
  mimetype: string;
  size: number;
}

/** Un documento que la actividad pide, con lo que se haya entregado de él. */
export interface DocumentoDeLaActividad {
  requisitoId: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  obligatorio: boolean;
  /**
   * Solo de consulta: se descarga su plantilla y no se carga nada (095). La
   * pantalla no le abre espacio de carga ni lo cuenta como pendiente.
   */
  informativo: boolean;
  /**
   * Si el requisito es cita del formato oficial o lectura del equipo. Viaja
   * hasta la pantalla a propósito: a quien se le exige un documento le
   * corresponde saber de dónde sale la exigencia.
   */
  confirmado: boolean;
  estado: 'PENDIENTE' | 'CARGADO' | 'NO_APLICA';
  /** Si controla vigencia (169): cuántos días y cómo se cuentan. */
  vigencia: { dias: number; tipo: 'HABILES' | 'CALENDARIO' } | null;
  /**
   * La categoría del documento (168), la carpeta del .ZIP: la pantalla los
   * agrupa bajo ella (MEJ-018). Null si no tiene.
   */
  categoria: { nombre: string; orden: number } | null;
  /** El «No aplica» de un opcional (169), con su justificación. */
  noAplica: {
    justificacion: string;
    marcadoPor: string | null;
    marcadoAt: string;
  } | null;
  /** Si traba la actividad y por qué (169); null si está resuelto. */
  pendiente: MotivoPendiente | null;
  /** La plantilla en blanco; null si el requisito no tiene o no se ha subido. */
  plantilla: {
    codigo: string;
    nombre: string;
    version: string;
    descargaUrl: string | null;
  } | null;
  cargado: {
    /** La fila de documentos_proceso: es lo que se anula para sustituirlo. */
    id: string;
    documentoId: string;
    nombre: string;
    descargaUrl: string | null;
    /**
     * El tipo del archivo. El visor lo necesita porque la fila se titula con
     * el nombre del requisito, que no tiene extensión que mirar.
     */
    mimeType: string | null;
    subidoPor: string | null;
    cargadoAt: string;
    /** Fecha de expedición y hasta cuándo vale, si controla vigencia (169). */
    fechaExpedicion: string | null;
    venceEl: string | null;
    vencido: boolean;
  } | null;
  /**
   * Las versiones que se sustituyeron, de la más reciente a la más vieja.
   *
   * Sustituir anula la entrega y no la borra: el expediente conserva la
   * anterior. Aquí se enseña para que quien revisa vea qué cambió entre una
   * vuelta y otra sin ir a buscarla al expediente.
   */
  anteriores: VersionSustituida[];
}

/** Una entrega que se reemplazó por otra. */
export interface VersionSustituida {
  id: string;
  documentoId: string;
  nombre: string;
  descargaUrl: string | null;
  mimeType: string | null;
  subidoPor: string | null;
  cargadoAt: string;
  sustituidoAt: string;
  sustituidoPor: string | null;
}

/**
 * Un archivo que adjuntó quien devolvió la actividad (migraciones 091 y 093).
 *
 * Vive en el expediente como cualquier adjunto, pero no es del gestor: son las
 * observaciones del revisor. Por eso la lista lo enseña aparte, con quién lo
 * devolvió y cuándo, y no deja retirarlo.
 */
export interface SoporteDelRevisor {
  id: string;
  nombre: string;
  descargaUrl: string | null;
  mimeType: string | null;
  revisadoPor: string;
  devueltaAt: string;
  /** De qué decisión es: una devolución o, desde la 113, una aprobación. */
  decision?: string;
}

/**
 * Los documentos que pide cada actividad y lo que el proceso ha entregado de
 * ellos (EFDS-2066).
 *
 * Un solo catálogo para las sesenta y tres: `documentos_requeridos` dice qué
 * se pide, dónde, a qué modalidades y tipologías, si es obligatorio y con qué
 * plantilla; `documentos_proceso` dice qué archivo cubre cada requisito. Antes
 * lo mismo se decía de tres maneras —la lista fija de la 3.1, la de la 5.1 y
 * los formatos asignados en la biblioteca—, cada una con su servicio.
 *
 * Lo que se sube sin corresponder a ningún requisito se guarda igual, como
 * adicional: hay anexos que ninguna lista previó.
 */
/** La ruta con la que el microfrontend pide un archivo guardado. */
export function rutaDeDescarga(url: string | null | undefined): string | null {
  return url ? `/files/${basename(url)}` : null;
}

/**
 * Los soportes de unas devoluciones, listos para enseñar.
 *
 * Lo usan los dos historiales —el del estudio previo y el de las demás
 * actividades— para que una devolución diga «ver soporte» sin otra consulta.
 */
export async function soportesDeDevolucion(
  m: EntityManager,
  ids: (string | null | undefined)[],
): Promise<Map<string, { nombre: string; descargaUrl: string | null; mimeType: string | null }>> {
  const validos = [...new Set(ids.filter((id): id is string => !!id))];
  if (!validos.length) return new Map();
  const documentos = await m.getRepository(Documento).find({ where: { id: In(validos) } });
  return new Map(
    documentos.map((d) => [
      d.id,
      {
        nombre: d.archivoNombreOriginal ?? d.nombre,
        descargaUrl: rutaDeDescarga(d.archivoUrl),
        mimeType: d.archivoMimeType ?? null,
      },
    ]),
  );
}

@Injectable()
export class DocumentosActividadService {
  /** Las reglas propias de algunas actividades, por numeral. */
  private readonly guardias = new Map<string, GuardiaDeDocumentos>();

  constructor(
    private readonly dataSource: DataSource,
    /** Quién puede cargar en cada actividad (migración 083). */
    private readonly alcance: AlcanceService,
    /**
     * Si quien cambia un documento es el escalón que revisa la actividad y la
     * está corrigiendo (149). Opcional para las pruebas que construyen el
     * servicio a mano.
     */
    @Optional() cadenas?: CadenaAprobacionService,
  ) {
    this.cadenas = cadenas ?? new CadenaAprobacionService(dataSource, alcance);
  }

  private readonly cadenas: CadenaAprobacionService;

  /**
   * La corrección en curso si quien cambia es el escalón que revisa (149).
   *
   * Entonces no rigen las reglas de quien trabaja la actividad —que la tenga
   * en sus manos, que sea suya—, porque no es él quien cambia: es la revisión,
   * dentro de lo que su cadena le permite. Y no se mueve el estado de la
   * actividad: sigue en revisión.
   */
  private correccionDe(em: EntityManager, procesoId: string, numeral: string, acceso: HiringAccess) {
    return this.cadenas.correccionEnCurso(em, procesoId, numeral, acceso, 'DOCUMENTOS');
  }

  /**
   * Registra las reglas propias de una actividad.
   *
   * Lo llama el módulo dueño de la actividad al arrancar, así el catálogo no
   * tiene que importarlo: ese módulo ya importa este para preguntar qué falta.
   */
  registrarGuardia(numeral: string, guardia: GuardiaDeDocumentos) {
    this.guardias.set(numeral, guardia);
  }

  // -------------------------------------------------------------- catálogo --

  /**
   * Lo que la actividad le pide a este proceso.
   *
   * La tipología sale de los datos de la 3.1, que es donde el área la elige;
   * mientras no la elija, los requisitos que declaran tipología no aplican.
   *
   * Cerrada la actividad, la lista ya no sigue al catálogo: se queda con lo
   * que el proceso entregó (ver `vigentesAlCierre`).
   */
  async requeridosDe(
    procesoId: string,
    numeral: string,
    em?: EntityManager,
  ): Promise<DocumentoRequerido[]> {
    const manager = em ?? this.dataSource.manager;
    const proceso = await this.exigirProceso(manager, procesoId);
    const tipologia = await this.tipologiaDe(manager, procesoId);

    const todos = await manager.getRepository(DocumentoRequerido).find({
      where: { numeral, activo: true },
      order: { orden: 'ASC', nombre: 'ASC' },
    });

    const aplican = todos.filter((r) => aplicaAlProceso(r, proceso.modalidad, tipologia));

    const actividad = await manager.getRepository(ProcesoActividad).findOne({
      where: { procesoId, numeral },
    });
    if (!actividad || !ESTADOS_CERRADOS.includes(actividad.estado)) return aplican;

    // Las sustituidas también cuentan: el requisito se pidió aunque su
    // archivo vigente sea otro.
    const entregas = await manager
      .getRepository(DocumentoProceso)
      .find({ where: { procesoId, numeral } });
    return vigentesAlCierre(
      aplican,
      entregas.map((e) => e.codigo),
    );
  }

  /**
   * Los obligatorios que el proceso aún no entrega en esta actividad.
   *
   * Es la pregunta que hacen los que deciden si la actividad puede avanzar
   * —enviar el estudio previo, aprobar, registrar—. Recibe el manager porque
   * la hacen dentro de su transacción, y el del DataSource no vería lo que
   * esa misma transacción acaba de escribir.
   */
  async faltantes(
    procesoId: string,
    numeral: string,
    em?: EntityManager,
  ): Promise<PendienteDeLaLista[]> {
    const manager = em ?? this.dataSource.manager;
    const requeridos = await this.requeridosDe(procesoId, numeral, manager);
    const entregados = await this.vigentesDe(manager, procesoId, numeral);
    const noAplica = await this.noAplicaDe(manager, procesoId, numeral);
    return pendientesDeLaLista(
      requeridos,
      entregados,
      noAplica.map((n) => n.codigo),
      hoyEnBogota(),
      await this.festivos(manager, requeridos),
    ).map(({ requisito, motivo, vencio }) =>
      Object.assign(Object.create(Object.getPrototypeOf(requisito)), requisito, {
        nombre: nombreDelPendiente(requisito.nombre, motivo, vencio),
        motivo,
        vencio,
      }),
    );
  }

  /** Los «No aplica» vigentes de la actividad (169). */
  private noAplicaDe(em: EntityManager, procesoId: string, numeral: string) {
    return em.getRepository(DocumentoNoAplica).find({
      where: { procesoId, numeral, anuladoAt: IsNull() },
    });
  }

  /**
   * Los festivos del calendario de la entidad, solo si algún requisito cuenta
   * su vigencia en días hábiles: los demás no los necesitan.
   */
  private async festivos(em: EntityManager, requeridos: DocumentoRequerido[]): Promise<Set<string>> {
    if (!requeridos.some((r) => r.controlaVigencia && r.vigenciaTipoDias === 'HABILES')) return new Set();
    const dias = await em.getRepository(DiaNoHabil).find();
    return new Set(dias.map((d) => String(d.fecha).slice(0, 10)));
  }

  // -------------------------------------------------------------- consulta --

  /**
   * Qué pide la actividad y qué se ha entregado ya.
   *
   * Responde aunque no haya requisitos: la lista vacía es la respuesta
   * correcta para las actividades que no piden documentos, y obliga a la
   * pantalla a distinguirla de un fallo.
   */
  async estado(procesoId: string, numeral: string, acceso?: HiringAccess) {
    const em = this.dataSource.manager;
    const proceso = await this.exigirProceso(em, procesoId);
    const tipologia = await this.tipologiaDe(em, procesoId);

    const requeridos = await this.requeridosDe(procesoId, numeral, em);
    const entregas = await em
      .getRepository(DocumentoProceso)
      .find({ where: { procesoId, numeral }, order: { createdAt: 'DESC' } });
    const vigentes = entregas.filter((e) => !e.anuladoAt);
    const plantillas = await this.plantillasVigentes(
      em,
      requeridos.map((r) => r.plantillaCodigo).filter((c): c is string => !!c),
    );

    const expediente = await em.getRepository(Expediente).findOne({ where: { procesoId } });
    const encontrados = expediente
      ? await em.getRepository(Documento).find({
          where: { expedienteId: expediente.id, numeral, tipo: 'ADJUNTO' },
          order: { createdAt: 'DESC' },
        })
      : [];
    // Los del incumplimiento se anclan a la 9.2 y no son adjuntos de la
    // actividad para quien no tiene permiso sobre ellos (EFDS-1182).
    const archivos =
      numeral === NUMERAL_DE_LO_RESERVADO
        ? await sinLoReservado(em, this.alcance, procesoId, acceso, encontrados)
        : encontrados;
    const porId = new Map(archivos.map((d) => [d.id, d]));
    const marcas = await this.noAplicaDe(em, procesoId, numeral);
    const hoy = hoyEnBogota();
    const festivos = await this.festivos(em, requeridos);
    const pendientes = new Map(
      pendientesDeLaLista(requeridos, vigentes, marcas.map((m) => m.codigo), hoy, festivos).map((p) => [
        p.requisito.codigo,
        p,
      ]),
    );

    const idsCategoria = [...new Set(requeridos.map((r) => r.categoriaId).filter((id): id is string => !!id))];
    const categorias = new Map(
      (idsCategoria.length ? await em.getRepository(CategoriaDocumento).find({ where: { id: In(idsCategoria) } }) : []).map(
        (c) => [c.id, { nombre: c.nombre, orden: c.orden }],
      ),
    );

    const documentos: DocumentoDeLaActividad[] = await Promise.all(
      requeridos.map(async (req) => {
        const entregado = vigentes.find((v) => v.codigo === req.codigo);
        const marca = entregado ? undefined : marcas.find((m) => m.codigo === req.codigo);
        const vence = entregado?.fechaExpedicion ? venceEl(req, entregado.fechaExpedicion, festivos) : null;
        const archivo = entregado ? porId.get(entregado.documentoId) : undefined;
        const sustituidas = entregas
          .filter((e) => e.codigo === req.codigo && e.anuladoAt)
          .sort((a, b) => b.anuladoAt!.getTime() - a.anuladoAt!.getTime());
        const plantilla = req.plantillaCodigo ? plantillas.get(req.plantillaCodigo) : undefined;

        return {
          requisitoId: req.id,
          codigo: req.codigo,
          nombre: req.nombre,
          descripcion: req.descripcion ?? null,
          obligatorio: req.obligatorio,
          informativo: req.informativo,
          confirmado: req.confirmado,
          estado: entregado ? 'CARGADO' : marca ? 'NO_APLICA' : 'PENDIENTE',
          categoria: req.categoriaId ? (categorias.get(req.categoriaId) ?? null) : null,
          vigencia:
            req.controlaVigencia && req.vigenciaDias && req.vigenciaTipoDias
              ? { dias: req.vigenciaDias, tipo: req.vigenciaTipoDias }
              : null,
          noAplica: marca
            ? {
                justificacion: marca.justificacion,
                marcadoPor: marca.marcadoPor ?? null,
                marcadoAt: marca.createdAt.toISOString(),
              }
            : null,
          pendiente: pendientes.get(req.codigo)?.motivo ?? null,
          plantilla: plantilla
            ? {
                codigo: plantilla.codigo,
                nombre: plantilla.nombre,
                version: plantilla.version,
                // Solo si el archivo está de verdad en disco. Un enlace que
                // devuelve 404 es peor que no ofrecerlo: el gestor no sabe si
                // falló la red, si perdió el permiso o si el formato no existe.
                descargaUrl: (await this.archivoExiste(plantilla.archivoUrl))
                  ? this.rutaDescarga(plantilla.archivoUrl)
                  : null,
              }
            : null,
          cargado: entregado
            ? {
                id: entregado.id,
                documentoId: entregado.documentoId,
                nombre: archivo?.archivoNombreOriginal ?? archivo?.nombre ?? '',
                descargaUrl: this.rutaDescarga(archivo?.archivoUrl),
                mimeType: archivo?.archivoMimeType ?? null,
                subidoPor: entregado.cargadoPor ?? null,
                cargadoAt: entregado.createdAt.toISOString(),
                fechaExpedicion: entregado.fechaExpedicion ?? null,
                venceEl: vence,
                vencido: !!vence && vence < hoy,
              }
            : null,
          anteriores: sustituidas.map((e) => {
            const previo = porId.get(e.documentoId);
            return {
              id: e.id,
              documentoId: e.documentoId,
              nombre: previo?.archivoNombreOriginal ?? previo?.nombre ?? '',
              descargaUrl: this.rutaDescarga(previo?.archivoUrl),
              mimeType: previo?.archivoMimeType ?? null,
              subidoPor: e.cargadoPor ?? null,
              cargadoAt: e.createdAt.toISOString(),
              sustituidoAt: e.anuladoAt!.toISOString(),
              sustituidoPor: e.anuladoPor ?? null,
            };
          }),
        };
      }),
    );

    /*
     * Lo que adjuntó quien devolvió: son sus observaciones, no anexos del
     * gestor. Se separan para que no se confundan con lo que el área cargó.
     */
    const soportesDelRevisor = await this.soportesDelRevisor(em, procesoId, numeral, porId);
    const deRevisor = new Set(soportesDelRevisor.map((s) => s.id));

    /*
     * Lo que se subió sin requisito detrás.
     *
     * Quedan fuera los que alguna vez cubrieron uno, aunque se hayan
     * sustituido: un memorando anulado no pasa a ser un anexo más, sigue
     * siendo la versión anterior del memorando.
     */
    const conRequisito = new Set(entregas.map((d) => d.documentoId));
    // Ni las versiones que el pliego definitivo le subió a un documento del
    // estudio previo: tienen su sitio en la 5.6.1, enlazadas al original (162).
    const delPliego = await this.versionesDelPliegoDefinitivo(em, procesoId);
    const adicionales = archivos
      .filter((d) => !conRequisito.has(d.id) && !deRevisor.has(d.id) && !delPliego.has(d.id))
      .map((d) => ({
        id: d.id,
        nombre: d.archivoNombreOriginal ?? d.nombre,
        descargaUrl: this.rutaDescarga(d.archivoUrl),
        mimeType: d.archivoMimeType ?? null,
        subidoPor: d.subidoPor ?? null,
        cargadoAt: d.createdAt.toISOString(),
      }));

    /*
     * Lo entregado para requisitos que este proceso ya no pide.
     *
     * Pasa cuando el área cambia la modalidad en la 3.1 y la lista nueva no
     * trae lo que cargó para la anterior. No cuenta ni se exige, pero tampoco
     * desaparece: si se vuelve a la modalidad de antes reaparece en su fila, y
     * mientras tanto el área ve qué quedó por fuera.
     */
    const pedidos = new Set(requeridos.map((r) => r.codigo));
    const sobrantes = vigentes.filter((v) => !pedidos.has(v.codigo));
    const nombreDe = new Map(
      sobrantes.length === 0
        ? []
        : (
            await em.getRepository(DocumentoRequerido).find({
              where: { numeral, codigo: In(sobrantes.map((v) => v.codigo)) },
            })
          ).map((r) => [r.codigo, r.nombre]),
    );
    const deOtraModalidad = sobrantes.map((v) => {
      const archivo = porId.get(v.documentoId);
      return {
        id: v.id,
        documentoId: v.documentoId,
        requisito: nombreDe.get(v.codigo) ?? v.codigo,
        nombre: archivo?.archivoNombreOriginal ?? archivo?.nombre ?? '',
        descargaUrl: this.rutaDescarga(archivo?.archivoUrl),
        mimeType: archivo?.archivoMimeType ?? null,
        subidoPor: v.cargadoPor ?? null,
        cargadoAt: v.createdAt.toISOString(),
      };
    });

    const faltantes = documentos
      .filter((d) => d.pendiente)
      .map((d) => {
        const p = pendientes.get(d.codigo)!;
        return { codigo: d.codigo, nombre: nombreDelPendiente(d.nombre, p.motivo, p.vencio), motivo: p.motivo };
      });

    return {
      numeral,
      modalidad: proceso.modalidad,
      tipologia,
      documentos,
      adicionales,
      soportesDelRevisor,
      deOtraModalidad,
      faltantes,
      /** Si no queda nada por resolver: obligatorios, vencidos y opcionales (169). */
      completo: faltantes.length === 0,
      /*
       * Si quien mira puede cargar y retirar.
       *
       * Lo resuelve el servidor y no la pantalla: ofrecerle «Cargar documento»
       * a quien solo aprueba es ofrecerle un botón que el servicio va a
       * rechazarle con un 403, y el gestor no sabría por qué no pasa nada.
       * Las reglas propias de la actividad —el estudio previo en revisión, el
       * CDP de la 5.1— no se reflejan aquí: esas las explica el servicio al
       * intentarlo, con su motivo.
       */
      //
      // También el escalón que corrige mientras revisa (149): los endpoints
      // de cargar, sustituir y retirar ya lo dejan pasar (`oQuienCorrige`),
      // pero el listado solo miraba «editar» y le escondía los botones a quien
      // la pantalla acababa de decirle «Ya puedes corregir» (BUG-010 de QA, 03/12).
      puedeCargar: acceso
        ? (await this.alcance.puedeEn(acceso, 'editar', numeral)) ||
          (await this.cadenas.puedeCorregir(procesoId, numeral, acceso, 'DOCUMENTOS'))
        : true,
    };
  }

  // ----------------------------------------------------------------- carga --

  /**
   * Guarda un documento de la actividad.
   *
   * Con `codigo` cubre ese requisito; sin él es un anexo adicional. Es la
   * misma carga en los dos casos —lo que cambia es si cumple algo o no—.
   *
   * Acepta el manager de quien llama para que otro flujo —el soporte del
   * registro de actividad— pueda guardar el archivo como parte de su propia
   * transacción.
   */
  async cargar(
    procesoId: string,
    numeral: string,
    codigo: string | undefined,
    archivo: ArchivoRecibido,
    hash: string,
    acceso: HiringAccess,
    em?: EntityManager,
    /** Fecha de expedición, `YYYY-MM-DD`: obligatoria si el requisito controla vigencia (169). */
    fechaExpedicion?: string | null,
  ): Promise<Documento> {
    const trabajo = async (m: EntityManager) => {
      await this.exigirProceso(m, procesoId);
      const correccion = await this.correccionDe(m, procesoId, numeral, acceso);
      if (!correccion) await this.guardias.get(numeral)?.antesDeCambiar?.(m, procesoId, 'cargar', acceso);

      let requisito: DocumentoRequerido | undefined;
      if (codigo) {
        requisito = (await this.requeridosDe(procesoId, numeral, m)).find(
          (r) => r.codigo === codigo,
        );
        if (!requisito) {
          throw new BadRequestException(
            `El documento "${codigo}" no está entre los que la actividad ${numeral} pide a este proceso`,
          );
        }
        if (requisito.informativo) {
          throw new BadRequestException(
            `${requisito.nombre} es solo de consulta: se descarga, no se carga`,
          );
        }

        const vigente = await m.getRepository(DocumentoProceso).findOne({
          where: { procesoId, numeral, codigo, anuladoAt: IsNull() },
        });
        if (vigente) {
          throw new ConflictException(
            `${requisito.nombre} ya está cargado. Sustitúyelo si necesitas cambiarlo.`,
          );
        }
        if (requisito.controlaVigencia) {
          await this.exigirVigente(m, requisito, fechaExpedicion);
        }
      }

      // Un expediente archivado no recibe documentos (EFDS-1174).
      const expediente = await exigirExpedienteAbierto(m, procesoId);
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      // Qué versión del formato estaba vigente al diligenciarlo: el requisito
      // cita el código, el documento recuerda la versión (migración 063).
      const plantilla = requisito?.plantillaCodigo
        ? (await this.plantillasVigentes(m, [requisito.plantillaCodigo])).get(
            requisito.plantillaCodigo,
          )
        : undefined;

      const documento = await m.save(
        m.create(Documento, {
          expedienteId: expediente.id,
          numeral,
          tipo: 'ADJUNTO',
          nombre: requisito?.nombre ?? archivo.originalname,
          archivoUrl: `hiring/files/${archivo.filename}`,
          archivoNombreOriginal: archivo.originalname,
          archivoMimeType: archivo.mimetype,
          archivoTamano: archivo.size,
          hashSha256: hash,
          plantillaId: plantilla?.id ?? null,
          subidoPor: acceso.userName,
        } as Partial<Documento>),
      );

      if (requisito) {
        await m.save(
          m.create(DocumentoProceso, {
            procesoId,
            numeral,
            codigo: requisito.codigo,
            documentoId: documento.id,
            cargadoPor: acceso.userName,
            fechaExpedicion: requisito.controlaVigencia ? fechaExpedicion! : null,
          }),
        );
        // Cargarlo resuelve el «No aplica» que tuviera (169): deja de hacer falta.
        await m.update(
          DocumentoNoAplica,
          { procesoId, numeral, codigo: requisito.codigo, anuladoAt: IsNull() },
          { anuladoAt: new Date(), anuladoPor: acceso.userName },
        );
      }

      await this.traza(m, procesoId, documento.id, 'ADJUNTAR', acceso, {
        numeral,
        documento: requisito?.codigo ?? null,
        formato: plantilla ? `${plantilla.codigo} v${plantilla.version}` : null,
        archivo: archivo.originalname,
        ...(requisito?.controlaVigencia ? { fechaExpedicion } : {}),
        ...(correccion ? { correccion: correccion.id } : {}),
      });

      if (correccion) {
        await this.cadenas.anotarCambio(m, correccion, {
          accion: 'CARGAR',
          documento: requisito?.nombre ?? null,
          archivo: archivo.originalname,
        });
      } else {
        await this.guardias.get(numeral)?.despuesDeCambiar?.(m, procesoId, acceso);
      }
      return documento;
    };

    return em ? trabajo(em) : this.dataSource.transaction(trabajo);
  }

  /**
   * Que la fecha de expedición exista, no sea futura y el documento siga
   * vigente hoy (169). Un certificado vencido no se acepta: se pide uno nuevo.
   */
  private async exigirVigente(
    em: EntityManager,
    requisito: DocumentoRequerido,
    fechaExpedicion: string | null | undefined,
  ) {
    if (!fechaExpedicion || !/^\d{4}-\d{2}-\d{2}$/.test(fechaExpedicion)) {
      throw new BadRequestException(
        `${requisito.nombre} controla vigencia: indica su fecha de expedición`,
      );
    }
    const hoy = hoyEnBogota();
    if (fechaExpedicion > hoy) {
      throw new BadRequestException('La fecha de expedición no puede ser posterior a hoy');
    }
    const vence = venceEl(requisito, fechaExpedicion, await this.festivos(em, [requisito]));
    if (vence && vence < hoy) {
      const tipo = requisito.vigenciaTipoDias === 'HABILES' ? 'hábiles' : 'calendario';
      throw new BadRequestException(
        `${requisito.nombre} vale ${requisito.vigenciaDias} días ${tipo} desde su expedición: el que adjuntas venció el ${vence}. Carga uno expedido más recientemente.`,
      );
    }
  }

  /**
   * Marca un documento opcional «No aplica», con la justificación (169).
   *
   * Desde la 169 un opcional no se deja en blanco: o se carga o se dice por
   * qué no hace falta, y hasta entonces la actividad no avanza. Corre con las
   * mismas reglas que cargar —la guardia de la actividad, la corrección en
   * revisión— porque, para el expediente, es otra manera de resolver la fila.
   */
  async marcarNoAplica(
    procesoId: string,
    numeral: string,
    codigo: string,
    justificacion: string,
    acceso: HiringAccess,
  ) {
    const texto = (justificacion ?? '').trim();
    if (texto.length < JUSTIFICACION_MINIMA) {
      throw new BadRequestException(
        `Escribe por qué no aplica (al menos ${JUSTIFICACION_MINIMA} caracteres): queda en el expediente`,
      );
    }
    return this.dataSource.transaction(async (em) => {
      await this.exigirProceso(em, procesoId);
      const correccion = await this.correccionDe(em, procesoId, numeral, acceso);
      if (!correccion) await this.guardias.get(numeral)?.antesDeCambiar?.(em, procesoId, 'cargar', acceso);
      await exigirExpedienteAbierto(em, procesoId);

      const requisito = (await this.requeridosDe(procesoId, numeral, em)).find((r) => r.codigo === codigo);
      if (!requisito) {
        throw new BadRequestException(
          `El documento "${codigo}" no está entre los que la actividad ${numeral} pide a este proceso`,
        );
      }
      if (requisito.informativo) {
        throw new BadRequestException(`${requisito.nombre} es solo de consulta: no hay nada que marcar`);
      }
      if (requisito.obligatorio) {
        throw new BadRequestException(`${requisito.nombre} es obligatorio: hay que cargarlo`);
      }
      const cargado = await em.getRepository(DocumentoProceso).findOne({
        where: { procesoId, numeral, codigo, anuladoAt: IsNull() },
      });
      if (cargado) {
        throw new ConflictException(`${requisito.nombre} ya está cargado: no se puede marcar «No aplica»`);
      }
      const previa = await em.getRepository(DocumentoNoAplica).findOne({
        where: { procesoId, numeral, codigo, anuladoAt: IsNull() },
      });
      if (previa) {
        throw new ConflictException(`${requisito.nombre} ya está marcado «No aplica»`);
      }

      const marca = await em.save(
        em.create(DocumentoNoAplica, {
          procesoId,
          numeral,
          codigo,
          justificacion: texto,
          marcadoPor: acceso.userName,
        }),
      );
      await this.traza(em, procesoId, marca.id, 'GUARDAR', acceso, {
        numeral,
        documento: codigo,
        noAplica: texto,
        ...(correccion ? { correccion: correccion.id } : {}),
      });
      if (correccion) {
        await this.cadenas.anotarCambio(em, correccion, {
          accion: 'NO_APLICA',
          documento: requisito.nombre,
        });
      } else {
        await this.guardias.get(numeral)?.despuesDeCambiar?.(em, procesoId, acceso);
      }
      return { id: marca.id, codigo, justificacion: texto };
    });
  }

  /** Deshace el «No aplica»: la marca se anula, no se borra (169). */
  async quitarNoAplica(procesoId: string, numeral: string, codigo: string, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      await this.exigirProceso(em, procesoId);
      const correccion = await this.correccionDe(em, procesoId, numeral, acceso);
      if (!correccion) await this.guardias.get(numeral)?.antesDeCambiar?.(em, procesoId, 'anular', acceso);
      await exigirExpedienteAbierto(em, procesoId);

      const marca = await em.getRepository(DocumentoNoAplica).findOne({
        where: { procesoId, numeral, codigo, anuladoAt: IsNull() },
      });
      if (!marca) throw new NotFoundException('Ese documento no está marcado «No aplica»');
      marca.anuladoAt = new Date();
      marca.anuladoPor = acceso.userName;
      await em.save(marca);

      await this.traza(em, procesoId, marca.id, 'ANULAR', acceso, {
        numeral,
        documento: codigo,
        noAplica: null,
        ...(correccion ? { correccion: correccion.id } : {}),
      });
      if (correccion) {
        await this.cadenas.anotarCambio(em, correccion, { accion: 'QUITAR_NO_APLICA', documento: codigo });
      } else {
        await this.guardias.get(numeral)?.despuesDeCambiar?.(em, procesoId, acceso);
      }
    });
    return { quitado: true };
  }

  /**
   * Deja sin efecto la entrega de un requisito para poder sustituirla.
   *
   * No la borra: el expediente responde ante entes de control, y que hubo una
   * versión anterior es parte de lo que prueba.
   */
  async anular(
    procesoId: string,
    numeral: string,
    documentoProcesoId: string,
    acceso: HiringAccess,
    /**
     * El de quien llama, para sustituir en una sola transacción: la 5.6.1
     * anula y carga la versión definitiva juntas, y entre una y otra la 5.1
     * quedaría un instante en borrador (113).
     */
    manager?: EntityManager,
  ) {
    const trabajo = async (em: EntityManager) => {
      await this.exigirProceso(em, procesoId);
      const correccion = await this.correccionDe(em, procesoId, numeral, acceso);
      if (!correccion) await this.guardias.get(numeral)?.antesDeCambiar?.(em, procesoId, 'anular', acceso);
      await exigirExpedienteAbierto(em, procesoId);

      const entregado = await em.getRepository(DocumentoProceso).findOne({
        where: { id: documentoProcesoId, procesoId, numeral, anuladoAt: IsNull() },
      });
      if (!entregado) {
        throw new NotFoundException('El documento no existe o ya fue sustituido');
      }

      entregado.anuladoAt = new Date();
      entregado.anuladoPor = acceso.userName;
      await em.save(entregado);

      await this.traza(em, procesoId, entregado.documentoId, 'ANULAR', acceso, {
        numeral,
        documento: entregado.codigo,
        ...(correccion ? { correccion: correccion.id } : {}),
      });

      if (correccion) {
        await this.cadenas.anotarCambio(em, correccion, { accion: 'ANULAR', documento: entregado.codigo });
      } else {
        await this.guardias.get(numeral)?.despuesDeCambiar?.(em, procesoId, acceso);
      }
    };

    await (manager ? trabajo(manager) : this.dataSource.transaction(trabajo));
    return { anulado: true };
  }

  /**
   * Retira un anexo adicional.
   *
   * Se borra la fila porque no cumplía ningún requisito: el expediente ya
   * guarda la traza de que se cargó y de que se retiró, con quién y cuándo.
   * Lo que sí cubre un requisito no se retira por aquí sino que se anula, para
   * que la versión anterior siga en el expediente.
   */
  async retirar(procesoId: string, documentoId: string, acceso: HiringAccess) {
    return this.dataSource.transaction(async (em) => {
      const expediente = await exigirExpedienteAbierto(em, procesoId);
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      const documento = await em.getRepository(Documento).findOne({
        where: { id: documentoId, expedienteId: expediente.id },
      });
      if (!documento) throw new NotFoundException('El documento no está en este expediente');

      // El snapshot del formulario no es un adjunto que alguien pueda quitar:
      // es la copia de lo que se envió, y sin ella la revisión no prueba nada.
      if (documento.tipo !== 'ADJUNTO') {
        throw new BadRequestException(
          'Este registro no es un adjunto sino la copia de lo que se envió a revisión: no se retira ni se reemplaza',
        );
      }

      const cubre = await em.getRepository(DocumentoProceso).findOne({
        where: { documentoId: documento.id },
      });
      if (cubre) {
        throw new ConflictException(
          'Este documento cubre un requisito de la actividad: sustitúyelo en lugar de retirarlo',
        );
      }

      if ((await this.versionesDelPliegoDefinitivo(em, procesoId)).has(documento.id)) {
        throw new ConflictException(
          'Es una versión de un documento del estudio previo en el pliego definitivo: se sustituye o se quita desde la 5.6.1',
        );
      }

      const deUnaDevolucion = await em
        .getRepository(Revision)
        .createQueryBuilder('r')
        .where(':id = ANY(r.soportes_documento_ids)', { id: documento.id })
        .getCount();
      if (deUnaDevolucion) {
        throw new ConflictException(
          'Son las observaciones de quien devolvió la actividad: no se retiran del expediente',
        );
      }

      const correccion: CorreccionEnRevision | null = documento.numeral
        ? await this.correccionDe(em, procesoId, documento.numeral, acceso)
        : null;
      if (!correccion) {
        await this.guardias
          .get(documento.numeral)
          ?.antesDeCambiar?.(em, procesoId, 'anular', acceso);
      }

      await this.traza(em, procesoId, documento.id, 'ANULAR', acceso, {
        numeral: documento.numeral,
        archivo: documento.archivoNombreOriginal ?? documento.nombre,
        ...(correccion ? { correccion: correccion.id } : {}),
      });
      if (correccion) {
        await this.cadenas.anotarCambio(em, correccion, {
          accion: 'RETIRAR',
          archivo: documento.archivoNombreOriginal ?? documento.nombre,
        });
      }

      // El soporte del CDP queda apuntado desde hiring.cdp: retirarlo daba un
      // error 500 por la llave foránea (BUG-001 de QA, 14/11). Con la 4.2 en
      // manos de quien la envió se suelta el vínculo y el CDP queda «sin
      // soporte», que la 4.2 ya sabe ofrecer cargar; en revisión o aprobada,
      // es la evidencia de lo que se decidió y no se quita.
      // Sin 4.2 —Persona Natural (165) carga el CDP en la 3.1— manda el
      // estado del estudio previo.
      const [cargue] = await em.query(
        `SELECT COALESCE(p42.estado, p31.estado) AS estado
           FROM hiring.cdp c
           LEFT JOIN hiring.proceso_actividades p42 ON p42.proceso_id = c.proceso_id AND p42.numeral = '4.2'
           LEFT JOIN hiring.proceso_actividades p31 ON p31.proceso_id = c.proceso_id AND p31.numeral = '3.1'
          WHERE c.documento_id = $1`,
        [documento.id],
      );
      if (cargue && (cargue.estado === 'EN_REVISION' || cargue.estado === 'APROBADO')) {
        throw new ConflictException(
          cargue.estado === 'APROBADO'
            ? 'Es el soporte del CDP ya aprobado: no se retira del expediente'
            : 'Es el soporte del CDP y está en revisión: retírala de aprobación para cambiarlo',
        );
      }
      await em.query(
        'UPDATE hiring.cdp SET documento_id = NULL, updated_at = now() WHERE documento_id = $1',
        [documento.id],
      );

      try {
        await em.getRepository(Documento).remove(documento);
      } catch (err: any) {
        // Otro registro que lo cite: se dice en vez de devolver un 500.
        if (err?.code === '23503') {
          throw new ConflictException(
            'Este documento está citado por otro registro del proceso y no se puede retirar',
          );
        }
        throw err;
      }

      return { retirado: true };
    });
  }

  // ------------------------------------------------------------ auxiliares --

  /** Los soportes de las devoluciones de la actividad, de la más nueva a la más vieja. */
  private async soportesDelRevisor(
    em: EntityManager,
    procesoId: string,
    numeral: string,
    porId: Map<string, Documento>,
  ): Promise<SoporteDelRevisor[]> {
    const actividad = await em
      .getRepository(ProcesoActividad)
      .findOne({ where: { procesoId, numeral } });
    if (!actividad) return [];

    const revisiones = await em.getRepository(Revision).find({
      where: { procesoActividadId: actividad.id },
      order: { createdAt: 'DESC' },
    });
    return revisiones.flatMap((r) =>
      (r.soportesDocumentoIds ?? []).flatMap((id) => {
        const d = porId.get(id);
        if (!d) return [];
        return [
          {
            id: d.id,
            nombre: d.archivoNombreOriginal ?? d.nombre,
            descargaUrl: this.rutaDescarga(d.archivoUrl),
            mimeType: d.archivoMimeType ?? null,
            revisadoPor: r.revisadoPor,
            devueltaAt: r.createdAt.toISOString(),
            decision: r.decision,
          },
        ];
      }),
    );
  }

  /** Lo entregado y vigente; lo sustituido queda fuera por `anuladoAt`. */
  private vigentesDe(em: EntityManager, procesoId: string, numeral: string) {
    return em.getRepository(DocumentoProceso).find({
      where: { procesoId, numeral, anuladoAt: IsNull() },
    });
  }

  /**
   * La tipología contractual que el área eligió en la 3.1.
   *
   * Se lee de los datos del estudio previo y no de una columna del proceso
   * porque es ahí donde vive: es un campo configurable del formulario.
   */
  private async tipologiaDe(em: EntityManager, procesoId: string): Promise<string | null> {
    const estudio = await em.getRepository(ProcesoActividad).findOne({
      where: { procesoId, numeral: NUMERAL_ESTUDIO_PREVIO },
    });
    const valor = (estudio?.datos as Record<string, unknown> | undefined)?.tipologia_contractual;
    return typeof valor === 'string' && valor.trim() ? valor : null;
  }

  /**
   * La versión activa más reciente de cada código.
   *
   * La biblioteca conserva las versiones anteriores para los procesos viejos;
   * lo que se ofrece para diligenciar hoy es la última.
   */
  private async plantillasVigentes(
    em: EntityManager,
    codigos: string[],
  ): Promise<Map<string, Plantilla>> {
    if (codigos.length === 0) return new Map();

    const filas = await em.getRepository(Plantilla).find({
      where: { codigo: In([...new Set(codigos)]), activo: true },
      order: { createdAt: 'DESC' },
    });

    const vigentes = new Map<string, Plantilla>();
    for (const p of filas) if (!vigentes.has(p.codigo)) vigentes.set(p.codigo, p);
    return vigentes;
  }

  private async exigirProceso(em: EntityManager, procesoId: string): Promise<Proceso> {
    const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
    return proceso;
  }

  /**
   * La ruta con la que la pantalla descarga el archivo.
   *
   * La columna guarda prefijos distintos segun que modulo escribiera: los
   * paneles ponen `hiring/files/` y la biblioteca de formatos `/files/`. El
   * cliente le antepone el prefijo del servicio a lo que reciba, asi que
   * devolver la columna cruda da un 404 en la mitad de los casos. Se rearma
   * desde el nombre, que es lo unico que el controlador necesita.
   */
  /** Los documentos nuevos que el pliego definitivo enlazó al estudio previo (162). */
  private async versionesDelPliegoDefinitivo(em: EntityManager, procesoId: string): Promise<Set<string>> {
    const filas = await em
      .getRepository(DocumentoPliegoDefinitivo)
      .find({ where: { procesoId, nuevaVersion: true } });
    return new Set(filas.map((f) => f.documentoId));
  }

  private rutaDescarga(url: string | null | undefined): string | null {
    return rutaDeDescarga(url);
  }

  /**
   * Adjunta a una devolución el archivo con las correcciones (migración 091),
   * a una aprobación lo que la sustenta: el concepto, las observaciones de
   * quien aprueba (113), o a una negativa lo que la funda. Las tres son la
   * traza de por qué se decidió así.
   *
   * Solo lo hace quien decidió, y solo sobre la última decisión: el soporte
   * explica esa vuelta, y dejar que otro lo cambie —o que llegue después de
   * que el área ya corrigió y reenvió— lo desligaría de lo que explicaba.
   *
   * No pasa por las guardias de la actividad: esas protegen el trabajo de
   * quien la diligencia, y quien revisa no está cambiando ese trabajo sino
   * explicando por qué lo devolvió. Tampoco cubre ningún requisito de la lista.
   */
  async cargarSoporteDeDevolucion(
    procesoId: string,
    numeral: string,
    archivo: ArchivoRecibido,
    hash: string,
    acceso: HiringAccess,
  ): Promise<{ id: string; nombre: string; descargaUrl: string | null }> {
    return this.dataSource.transaction(async (m) => {
      await this.exigirProceso(m, procesoId);

      const actividad = await m
        .getRepository(ProcesoActividad)
        .findOne({ where: { procesoId, numeral } });
      if (!actividad) throw new NotFoundException(`La actividad ${numeral} no existe en este proceso`);

      // Bloqueada: quien adjunta varios soportes seguidos no debe perder
      // ninguno porque dos cargas leyeron la misma lista a la vez.
      const ultima = await m.getRepository(Revision).findOne({
        where: { procesoActividadId: actividad.id },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      const esSuya =
        !!ultima &&
        ((!!ultima.revisadoPorId && ultima.revisadoPorId === acceso.userId) ||
          ultima.revisadoPor?.trim().toLowerCase() === acceso.userName?.trim().toLowerCase());

      const deAprobacion = ultima?.decision === 'APROBADO';
      const deNegativa = ultima?.decision === 'NEGADO';
      if (!ultima || !esSuya) {
        throw new ConflictException(
          'El soporte solo lo adjunta quien tomó la última decisión sobre la actividad',
        );
      }
      // El estudio previo devuelto vuelve a borrador; lo demás queda DEVUELTO.
      // Una aprobación o una negativa no tienen esa carrera: mientras sean la
      // última decisión, nadie ha actuado después sobre lo que se decidió.
      // Devuelta dentro de la cadena (149) sigue en revisión, y es lo esperado.
      const dentroDeLaCadena = ultima.devueltoAEscalon != null && actividad.estado === 'EN_REVISION';
      if (
        ultima.decision === 'DEVUELTO' &&
        !dentroDeLaCadena &&
        actividad.estado !== 'DEVUELTO' &&
        actividad.estado !== 'BORRADOR'
      ) {
        throw new ConflictException(
          'La actividad ya se corrigió y se volvió a enviar: ya no se adjunta soporte a la decisión anterior',
        );
      }

      const expediente = await exigirExpedienteAbierto(m, procesoId);
      if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

      const documento = await m.save(
        m.create(Documento, {
          expedienteId: expediente.id,
          numeral,
          tipo: 'ADJUNTO',
          nombre: `${
            deAprobacion
              ? 'Soporte de la aprobación'
              : deNegativa
                ? 'Soporte de la negativa'
                : 'Soporte de la devolución'
          } · ${archivo.originalname}`,
          archivoUrl: `hiring/files/${archivo.filename}`,
          archivoNombreOriginal: archivo.originalname,
          archivoMimeType: archivo.mimetype,
          archivoTamano: archivo.size,
          hashSha256: hash,
          subidoPor: acceso.userName,
        } as Partial<Documento>),
      );

      // Se suma a los que ya tuviera: una devolución puede llevar varios.
      ultima.soportesDocumentoIds = [...(ultima.soportesDocumentoIds ?? []), documento.id];
      await m.save(Revision, ultima);

      await this.traza(m, procesoId, documento.id, 'ADJUNTAR', acceso, {
        numeral,
        ...(deAprobacion
          ? { soporteDeAprobacion: true }
          : deNegativa
            ? { soporteDeNegativa: true }
            : { soporteDeDevolucion: true }),
        revision: ultima.id,
        archivo: archivo.originalname,
      });

      return {
        id: documento.id,
        nombre: documento.nombre,
        descargaUrl: this.rutaDescarga(documento.archivoUrl),
      };
    });
  }

  /**
   * Si el archivo del formato está en disco.
   *
   * La ruta guardada y el archivo pueden separarse: una restauración de base
   * sin los adjuntos, un despliegue con volumen nuevo, o un borrado a mano.
   * Ofrecer entonces «Descargar la plantilla» lleva a un 404 crudo, y el
   * gestor no puede distinguirlo de un fallo de la plataforma.
   */
  private async archivoExiste(url: string | null | undefined): Promise<boolean> {
    if (!url) return false;

    // Solo el nombre: el basename iguala los prefijos y evita que una ruta
    // manipulada salga de STORAGE_PATH.
    try {
      await access(join(STORAGE_PATH, basename(url)));
      return true;
    } catch {
      return false;
    }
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
        entidad: 'documentos_proceso',
        accion,
        detalle,
        usuarioNombre: acceso.userName,
        usuarioId: acceso.userId,
      } as Partial<Trazabilidad>),
    );
  }
}

