import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { basename } from 'path';

import { DataSource, EntityManager, IsNull } from 'typeorm';

import {
  ActividadConSoporte,
  RegistroActividad,
} from '../../entities/registro-actividad.entity';
import { ActividadExcluida } from '../../entities/actividad.entity';
import { Documento } from '../../entities/documento.entity';
import { Expediente } from '../../entities/expediente.entity';
import { Proceso } from '../../entities/proceso.entity';
import { ProcesoActividad } from '../../entities/proceso-actividad.entity';
import { ReglaActividad } from '../../entities/regla-actividad.entity';
import { Trazabilidad } from '../../entities/trazabilidad.entity';
import { HiringAccess } from '../../auth/hiring-access';
import { AprobacionService } from '../aprobacion/aprobacion.service';
import { CdpService } from '../cdp/cdp.service';
import { DocumentosActividadService } from '../documentos-actividad/documentos-actividad.service';
import { admiteRegistro, faltaParaRegistrar } from './admite-registro';
import {
  AnularRegistroDto,
  FirmaOtpDto,
  RegistrarActividadDto,
} from './dto/registro-actividad.dto';

/** Cuánto se acepta entre que se verificó el OTP y se guardó el registro. */
const VENTANA_FIRMA_MS = 15 * 60 * 1000;

interface ArchivoCargado {
  filename: string;
  originalname: string;
  mimetype: string;
  size: number;
}

/**
 * Registro con soporte de las actividades sin historia propia (migración 051).
 *
 * Un solo servicio para las once. Lo que las distingue —qué documento produce
 * el sorteo, qué informa la 6.7— no cambia lo que la plataforma hace con ellas:
 * dejar constancia de que ocurrieron y de con qué se respaldan. Modelarlas por
 * separado habría multiplicado por once el mismo código sin agregar una regla.
 */
@Injectable()
export class RegistroActividadService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly aprobacion: AprobacionService,
    private readonly cdp: CdpService,
    /** Qué documentos pide la actividad, del catálogo único (EFDS-2066). */
    private readonly catalogo: DocumentosActividadService,
  ) {}

  /**
   * Si la actividad pide documentos a este proceso (EFDS-2066).
   *
   * Un documento requerido exige el documento por sí solo, sin regla aparte.
   * Pedir además una regla era el segundo paso que nadie daba —hubo cuatro
   * formatos asignados y una sola regla, y treinta y siete actividades sin
   * ninguna de las dos—. Desde el catálogo único la pregunta es la misma para
   * las sesenta y tres: qué pide la actividad según la modalidad y la
   * tipología del proceso.
   */
  private async tieneDocumentosRequeridos(
    em: EntityManager,
    procesoId: string,
    numeral: string,
  ): Promise<boolean> {
    // Los de consulta no cuentan: no piden nada, y tomarlos por requisito
    // anularía el soporte que la actividad sí exige por parámetro.
    return (await this.catalogo.requeridosDe(procesoId, numeral, em)).some((r) => !r.informativo);
  }

  /**
   * Si queda algún obligatorio de la actividad sin entregar.
   *
   * Es lo que decide si el formulario pide soporte: exigirlo por el solo hecho
   * de que exista el requisito dejaba atascada la corrección de una actividad
   * devuelta, cuyo documento ya estaba cargado.
   */
  private async documentoPendiente(
    em: EntityManager,
    procesoId: string,
    numeral: string,
  ): Promise<boolean> {
    // El soporte del registro cubre un obligatorio sin cargar; los opcionales
    // por resolver y los vencidos se resuelven en la lista (169).
    return (await this.catalogo.faltantes(procesoId, numeral, em)).some(
      (r) => r.obligatorio && r.motivo === 'SIN_CARGAR',
    );
  }

  // -------------------------------------------------------------- consulta --

  async estado(procesoId: string, numeral: string) {
    const em = this.dataSource.manager;
    const proceso = await this.exigirProceso(em, procesoId);
    const parametro = await this.exigirActividad(em, numeral);

    const excluida = await em.getRepository(ActividadExcluida).findOne({
      where: { numeral, modalidad: proceso.modalidad ?? '' },
    });

    const vigente = await em.getRepository(RegistroActividad).findOne({
      where: { procesoId, numeral, estado: 'VIGENTE' },
    });

    const anulados = await em.getRepository(RegistroActividad).find({
      where: { procesoId, numeral, estado: 'ANULADO' },
      order: { registradoAt: 'DESC' },
    });

    const soporte = vigente?.documentoId
      ? await em.getRepository(Documento).findOne({ where: { id: vigente.documentoId } })
      : null;

    /*
     * Quién pide el soporte, y si todavía hace falta.
     *
     * Dos exigencias apuntan al mismo papel: la de esta tabla, marcada por el
     * equipo, y la de los documentos que Configuración le pide a la
     * actividad. Sumarlas pedía el documento dos veces —el formulario por un
     * lado y el bloque de documentos por otro—, y al corregir una actividad
     * devuelta el botón de registrar quedaba muerto porque reclamaba un
     * archivo que ya estaba cargado.
     *
     * Donde hay documentos requeridos mandan ellos: si ya se entregaron los
     * obligatorios, no hay nada pendiente. Donde no los hay, la exigencia de
     * la tabla sigue sola.
     */
    const conFormato = await this.tieneDocumentosRequeridos(em, procesoId, numeral);
    const pendientePorFormato = conFormato
      ? await this.documentoPendiente(em, procesoId, numeral)
      : false;

    return {
      numeral,
      etapa: parametro.etapa,
      exigeSoporte: conFormato ? pendientePorFormato : parametro.exigeSoporte,
      // Si el área configuró que quien registra deba firmar con el token
      // institucional antes de que esto se dé por terminado (EFDS-2070).
      exigeFirma: await this.exigeFirma(em, numeral),
      /*
       * Si el soporte lo recibe el bloque de documentos en vez del formulario.
       *
       * El formulario y el bloque escriben el mismo adjunto —desde que el
       * soporte cubre el requisito pendiente, los dos llenan la misma
       * casilla—, así que ofrecer los dos a la vez es pedir el documento dos
       * veces. Con documentos requeridos manda el bloque, que dice cuál es y
       * presta la plantilla en blanco; el formulario retira su selector.
       * Conserva el nombre `tieneFormatos` porque así lo lee la pantalla.
       */
      tieneFormatos: conFormato,
      // Se dice en la pantalla: una exigencia sin confirmar no se presenta como
      // si viniera de la norma. Un documento requerido sí es decisión del
      // área —alguien lo configuró en esta actividad—, así que presentarlo
      // como pendiente de confirmar sería decir algo falso.
      exigenciaConfirmada: parametro.confirmado || conFormato,
      notaFuente: parametro.notaFuente,
      aplica: !excluida,
      motivoNoAplica: excluida?.motivo ?? null,
      registro: vigente
        ? {
            id: vigente.id,
            fecha: vigente.fecha,
            nota: vigente.nota,
            datos: vigente.datos,
            registradoPor: vigente.registradoPor,
            registradoAt: vigente.registradoAt,
            /*
             * La ruta que el controlador de archivos sabe servir.
             *
             * Aqui se anunciaba `/hiring/documentos/<id>/descargar`, una ruta
             * que ningun controlador expone: el cliente se queda con el ultimo
             * segmento del enlace, asi que «Ver el soporte» pedia un archivo
             * llamado `descargar` y abria una pestana con el 404 en crudo. El
             * documento siempre estuvo en disco; lo que faltaba era nombrarlo
             * como el resto del modulo, por el nombre del archivo.
             *
             * La columna admite nulo —hay documentos que solo guardan el
             * contenido—, y sin comprobarlo el `basename` reventaria la
             * consulta entera del estado por un adjunto sin archivo.
             */
            soporte: soporte?.archivoUrl
              ? { nombre: soporte.nombre, url: `/files/${basename(soporte.archivoUrl)}` }
              : null,
          }
        : null,
      historial: anulados.map((r) => ({
        fecha: r.fecha,
        nota: r.nota,
        anuladoAt: r.anuladoAt,
        anuladoPor: r.anuladoPor,
        motivoAnulacion: r.motivoAnulacion,
      })),
    };
  }

  // ------------------------------------------------------------- escritura --

  async registrar(
    procesoId: string,
    numeral: string,
    dto: RegistrarActividadDto,
    archivo: ArchivoCargado | null,
    hash: string | null,
    acceso: HiringAccess,
  ) {
    await this.dataSource.transaction(async (em) => {
      const proceso = await this.exigirProceso(em, procesoId);
      const parametro = await this.exigirActividad(em, numeral);

      const excluida = await em.getRepository(ActividadExcluida).findOne({
        where: { numeral, modalidad: proceso.modalidad ?? '' },
      });
      if (excluida) {
        throw new BadRequestException(
          `Esta modalidad no adelanta la actividad ${numeral}: ${excluida.motivo}`,
        );
      }

      const falta = faltaParaRegistrar({
        fecha: dto.fecha,
        nota: dto.nota,
        tieneSoporte: archivo !== null,
        // El documento requerido exige igual que la matriz: si se comprobara
        // solo al consultar, la pantalla pediría el soporte y el servicio lo
        // dejaría pasar. Es la misma regla que al consultar; si difirieran, la
        // pantalla dejaría registrar y el servicio no.
        exigeSoporte: (await this.tieneDocumentosRequeridos(em, procesoId, numeral))
          ? await this.documentoPendiente(em, procesoId, numeral)
          : parametro.exigeSoporte,
        hoy: new Date().toISOString().slice(0, 10),
      });
      if (falta) throw new BadRequestException(falta);

      // Lo que la lista de documentos aún no resuelve —un opcional sin cargar
      // ni marcar «No aplica», uno vencido— tampoco deja registrar (169).
      const porResolver = (await this.catalogo.faltantes(procesoId, numeral, em)).filter(
        (r) => !(r.obligatorio && r.motivo === 'SIN_CARGAR'),
      );
      if (porResolver.length > 0) {
        throw new BadRequestException(
          `Antes de registrar, resuelve en la lista de documentos: ${porResolver.map((r) => r.nombre).join('; ')}`,
        );
      }

      if (await this.exigeFirma(em, numeral)) {
        this.exigirFirmaValida(dto.firma);
      }

      const yaHay = await em.getRepository(RegistroActividad).findOne({
        where: { procesoId, numeral, estado: 'VIGENTE' },
      });
      if (yaHay) {
        /*
         * Devuelta: el registro anterior se anula solo y este lo reemplaza.
         *
         * La pantalla le dice al gestor «corrige lo señalado y vuelve a
         * registrar la actividad», pero el registro vigente se lo impedía y la
         * actividad quedaba atascada en DEVUELTO sin salida: ni podía
         * reenviarla ni el revisor tenía qué resolver. Pedirle que anule a
         * mano lo que el revisor acaba de rechazar es un paso que no aporta.
         *
         * Fuera de ese caso la regla sigue: un registro vigente se anula antes
         * de poner otro, para que el expediente diga por qué cambió.
         */
        const actividadPrevia = await em.getRepository(ProcesoActividad).findOne({
          where: { procesoId, numeral },
        });

        if (actividadPrevia?.estado !== 'DEVUELTO') {
          throw new BadRequestException(
            `La actividad ${numeral} ya tiene un registro vigente. Anúlalo antes de registrar otro.`,
          );
        }

        yaHay.estado = 'ANULADO';
        yaHay.anuladoPor = acceso.userName;
        yaHay.anuladoAt = new Date();
        yaHay.motivoAnulacion = 'Se corrigió tras la devolución del revisor';
        await em.save(RegistroActividad, yaHay);
      }

      const documento = archivo
        ? await this.guardarSoporte(em, procesoId, numeral, archivo, hash as string, acceso)
        : null;

      const registro = await em.save(
        em.create(RegistroActividad, {
          procesoId,
          numeral,
          fecha: dto.fecha,
          nota: dto.nota,
          documentoId: documento?.id ?? null,
          datos: dto.firma ? { ...(dto.datos ?? {}), firma: dto.firma } : (dto.datos ?? {}),
          estado: 'VIGENTE',
          registradoPor: acceso.userName,
        } as Partial<RegistroActividad>),
      );

      const { estado: estadoResultante, cierra: cerro } = await this.marcarActividad(
        em,
        procesoId,
        numeral,
        true,
        acceso,
        proceso.modalidad ?? null,
      );
      await this.traza(
        em,
        procesoId,
        registro.id,
        'GUARDAR',
        // El estado va en la traza porque registrar, donde hay aprobadores, es
        // también enviar a aprobación: sin él, el expediente no distinguía un
        // registro que cerró la actividad de uno que la dejó esperando visto
        // bueno, y los avisos de «se envía a aprobación» no tenían de dónde
        // enterarse.
        {
          numeral,
          fecha: dto.fecha,
          conSoporte: documento !== null,
          estado: estadoResultante,
          firmado: dto.firma !== undefined,
        },
        acceso,
      );

      // Si con esto no quedaba nada abierto en la etapa 3, el proceso pasa solo
      // a la etapa 4. Le toca a este camino y no solo a la aprobación: donde
      // nadie tiene aprobador configurado, el registro *es* el cierre.
      //
      // De la etapa 3 solo queda aquí la 3.2, y el riel obliga a cerrarla antes
      // que las siguientes, así que rara vez será la última. Rara vez no es
      // nunca: anular su registro la devuelve a BORRADOR, y volver a
      // registrarla con todo lo demás ya cerrado deja a este camino cerrando la
      // etapa. Sin la llamada, ese proceso se quedaba en la etapa 3.
      //
      // Solo cuando cierra: si la actividad tiene aprobadores, queda en
      // revisión y quien decida pasará por `aprobacion`, que ya pregunta.
      if (cerro) await this.cdp.abrirEtapa4SiCerroLaEtapa3(em, procesoId, acceso);
    });

    return this.estado(procesoId, numeral);
  }

  /**
   * Anular y no borrar, como el resto del módulo: lo que se corrigió queda a la
   * vista. La actividad vuelve al riel en BORRADOR, porque dejar de tener
   * constancia es dejar de estar cumplida.
   */
  async anular(procesoId: string, numeral: string, dto: AnularRegistroDto, acceso: HiringAccess) {
    await this.dataSource.transaction(async (em) => {
      await this.exigirProceso(em, procesoId);
      await this.exigirActividad(em, numeral);

      const vigente = await em.getRepository(RegistroActividad).findOne({
        where: { procesoId, numeral, estado: 'VIGENTE' },
      });
      if (!vigente) {
        throw new NotFoundException(`La actividad ${numeral} no tiene un registro vigente`);
      }

      vigente.estado = 'ANULADO';
      vigente.anuladoAt = new Date();
      vigente.anuladoPor = acceso.userName;
      vigente.motivoAnulacion = dto.motivo;
      await em.save(vigente);

      await this.marcarActividad(em, procesoId, numeral, false, acceso);
      await this.traza(em, procesoId, vigente.id, 'ANULAR', { numeral, motivo: dto.motivo }, acceso);
    });

    return this.estado(procesoId, numeral);
  }

  // ---------------------------------------------------------------- apoyos --

  private async exigirProceso(em: EntityManager, procesoId: string) {
    const proceso = await em.getRepository(Proceso).findOne({ where: { id: procesoId } });
    if (!proceso) throw new NotFoundException('El proceso no existe o fue eliminado');
    return proceso;
  }

  /**
   * Si la actividad quedó configurada para exigir firma con el token
   * institucional (EFDS-2070), sobre la misma regla `EXIGE_FIRMA` que arma el
   * panel de configuración.
   */
  private async exigeFirma(em: EntityManager, numeral: string): Promise<boolean> {
    const regla = await em.getRepository(ReglaActividad).findOne({
      where: { numeral, tipo: 'EXIGE_FIRMA', vigenteHasta: IsNull() },
    });
    return regla !== null;
  }

  /**
   * La evidencia debe existir y ser reciente.
   *
   * No hay como volver a validar el código OTP aquí —el auth-service ya lo
   * consumió al verificarlo—, así que lo único que este servicio puede
   * comprobar es que la firma se hizo poco antes de registrar. Sin la
   * ventana, una evidencia vieja copiada de otro registro pasaría igual.
   */
  private exigirFirmaValida(firma: FirmaOtpDto | undefined) {
    if (!firma) {
      throw new BadRequestException(
        'Esta actividad exige firmar con el token institucional antes de registrarla',
      );
    }

    const momentoFirma = new Date(firma.fechaFirma).getTime();
    if (Number.isNaN(momentoFirma) || Date.now() - momentoFirma > VENTANA_FIRMA_MS) {
      throw new BadRequestException(
        'La firma con el token institucional expiró: vuelve a firmar antes de registrar',
      );
    }
  }

  private async exigirActividad(em: EntityManager, numeral: string) {
    if (!admiteRegistro(numeral)) {
      throw new BadRequestException(
        `La actividad ${numeral} no se cumple por registro: tiene su propio trámite en la plataforma.`,
      );
    }

    const parametro = await em.getRepository(ActividadConSoporte).findOne({ where: { numeral } });
    if (!parametro) {
      throw new NotFoundException(`La actividad ${numeral} no está configurada para cumplirse con un registro`);
    }
    return parametro;
  }

  /**
   * Guarda el soporte que pide el formulario de la actividad.
   *
   * Si la actividad tiene obligatorios pendientes, el soporte cubre el primero.
   * Sin esa atadura el documento quedaba suelto: el requisito seguía sin
   * cumplirse, el bloque de abajo volvía a pedir el mismo papel —la doble
   * carga que se veía en pantalla— y la actividad podía aprobarse con el
   * documento en blanco.
   */
  private async guardarSoporte(
    em: EntityManager,
    procesoId: string,
    numeral: string,
    archivo: ArchivoCargado,
    hash: string,
    acceso: HiringAccess,
  ) {
    // Solo un obligatorio sin cargar y sin fecha que pedir: el soporte del
    // registro no trae fecha de expedición (169).
    const pendiente = (await this.catalogo.faltantes(procesoId, numeral, em)).find(
      (r) => r.obligatorio && r.motivo === 'SIN_CARGAR' && !r.controlaVigencia,
    );
    if (pendiente) {
      return this.catalogo.cargar(procesoId, numeral, pendiente.codigo, archivo, hash, acceso, em);
    }

    const expediente = await em.findOne(Expediente, { where: { procesoId } });
    if (!expediente) throw new NotFoundException('El proceso no tiene expediente, y debería tenerlo desde que se creó: avisa a quien administra la plataforma');

    return em.save(
      em.create(Documento, {
        expedienteId: expediente.id,
        numeral,
        tipo: 'ADJUNTO',
        nombre: `Soporte de la actividad ${numeral}`,
        archivoUrl: `hiring/files/${archivo.filename}`,
        archivoNombreOriginal: archivo.originalname,
        archivoMimeType: archivo.mimetype,
        archivoTamano: archivo.size,
        hashSha256: hash,
        subidoPor: acceso.userName,
      } as Partial<Documento>),
    );
  }

  /**
   * En qué estado queda la actividad al registrarla.
   *
   * El registro es el único punto que sabe si el trabajo está hecho: comprueba
   * la fecha, la nota y el soporte antes de guardar. Por eso es el que decide,
   * y no un envío aparte que no comprueba nada.
   *
   * Si la matriz le configuró aprobadores, el registro la deja EN_REVISION y
   * quien decide la encuentra en su bandeja. Si no, la cierra en APROBADO como
   * hasta ahora, que es la otra forma de terminar que existe: donde nadie
   * revisa, el propio registro es el cierre.
   *
   * Antes se cerraba siempre en APROBADO, hubiera o no quien revisara, así que
   * una actividad con aprobador configurado se daba por buena sin que nadie la
   * mirara y el envío quedaba como un paso que ya no cambiaba nada.
   *
   * Devuelve el estado en que la dejó y si la cerró. El estado va a la traza,
   * de donde se entera el aviso de «se envía a aprobación»; el cierre es lo que
   * quien llama necesita para saber si preguntar por el cierre de la etapa. Se
   * devuelven en vez de recalcularse fuera: la condición ya está resuelta aquí,
   * y repetirla es la forma de que las dos acaben discrepando.
   */
  private async marcarActividad(
    em: EntityManager,
    procesoId: string,
    numeral: string,
    cumplida: boolean,
    acceso: HiringAccess,
    modalidad: string | null = null,
  ): Promise<{ estado: 'BORRADOR' | 'EN_REVISION' | 'APROBADO'; cierra: boolean }> {
    const actividad = await em
      .getRepository(ProcesoActividad)
      .findOne({ where: { procesoId, numeral } });

    const revisan = cumplida
      ? await this.aprobacion.aprobadoresDe(numeral, modalidad, em, procesoId)
      : null;
    const estado = !cumplida ? 'BORRADOR' : revisan ? 'EN_REVISION' : 'APROBADO';

    // Solo quien revisa aprueba: en EN_REVISION nadie ha decidido todavía, y
    // sellar ahí al gestor como revisor sería firmar en nombre de otro.
    const cierra = cumplida && !revisan;

    if (!actividad) {
      const nueva = await em.save(
        em.create(ProcesoActividad, {
          procesoId,
          numeral,
          estado: estado as any,
          datos: {},
          // Con el id y no solo el nombre: sin él la devolución no encontraba a
          // quién avisar, igual que pasaba cuando la entidad no lo declaraba.
          ...(cumplida ? { enviadoPor: acceso.userName, enviadoPorId: acceso.userId ?? null } : {}),
          ...(cierra ? { revisadoPor: acceso.userName, revisadoAt: new Date() } : {}),
        }),
      );
      // Entrar en revisión es abrir la ronda en el primer escalón (101).
      if (revisan) await this.aprobacion.abrirRonda(em, nueva, revisan, acceso);
      return { estado, cierra };
    }

    actividad.estado = estado as any;
    if (cumplida) {
      actividad.enviadoPor = acceso.userName;
      actividad.enviadoPorId = acceso.userId ?? null;
    }
    actividad.revisadoPor = cierra ? acceso.userName : (null as any);
    actividad.revisadoAt = cierra ? new Date() : (null as any);
    await em.save(actividad);
    if (revisan) await this.aprobacion.abrirRonda(em, actividad, revisan, acceso);
    return { estado, cierra };
  }

  private async traza(
    em: EntityManager,
    procesoId: string,
    entidadId: string,
    accion: 'GUARDAR' | 'ANULAR',
    detalle: Record<string, unknown>,
    acceso: HiringAccess,
  ) {
    await em.save(
      em.create(Trazabilidad, {
        procesoId,
        entidadId,
        entidad: 'registros_actividad',
        accion,
        detalle,
        usuarioNombre: acceso.userName,
        usuarioId: acceso.userId,
      } as Partial<Trazabilidad>),
    );
  }
}
