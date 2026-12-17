import { ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';

import { AlcanceService } from '../../auth/alcance.service';
import { HiringAccess } from '../../auth/hiring-access';
import {
  AccionEscalon,
  CadenaAprobacion,
  CambioDeCorreccion,
  CorreccionEnRevision,
  EscalonRonda,
  PapelEscalon,
  RondaAprobacion,
} from '../../entities/cadena-aprobacion.entity';
import { AsignacionPuesto, PuestoProceso } from '../../entities/puesto-proceso.entity';
import { EstadoActividad, ProcesoActividad } from '../../entities/proceso-actividad.entity';
import { aConfigDeAprobacion, asignacionPara } from '../../flujo/lectura';
import { Revision } from '../../entities/revision.entity';
import {
  ACCIONES,
  CadenaResuelta,
  DECISION_DE,
  DecisionPrevia,
  Quien,
  TrasDecision,
  escalonCompleto,
  esResponsable,
  leerAlCorregir,
  leerConfigDeRegla,
  mensajeDePuesto,
  motivoParaNoCorregir,
  motivoParaNoDecidir,
  trasDecision,
  vigentes,
} from './cadena';

/** Cómo se lee cada papel en pantalla. */
export const NOMBRE_PAPEL: Record<PapelEscalon, string> = {
  CONTRATACION: 'Quien lleva el proceso en Contratación',
  SUPERVISOR: 'El supervisor del contrato',
};

/** Lo que `prepararDecision` deja listo para registrar, ya validado. */
export interface DecisionPreparada {
  actividad: ProcesoActividad;
  ronda: RondaAprobacion;
  escalon: EscalonRonda;
  escalones: EscalonRonda[];
  quien: Quien;
  decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO';
  tras: TrasDecision;
}

/** Lo que se puede corregir mientras se revisa (149). */
export type QueSeCorrige = 'DOCUMENTOS' | 'DATOS';

/**
 * La aprobación por escalones (migración 101): qué cadena rige, abrir una
 * ronda, decidir un escalón y decir quién tiene algo pendiente.
 *
 * Es el único lugar que responde «quién aprueba esta actividad». Esa pregunta
 * vivía copiada en cuatro sitios —la aprobación, el cierre de los paneles, la
 * bandeja y los avisos— y con escalones las copias habrían terminado diciendo
 * cosas distintas.
 *
 * Solo depende de la base, a propósito: el cierre de los paneles lo usa para
 * abrir la ronda, y la aprobación para resolverla, sin cerrar ningún ciclo
 * entre módulos. Los efectos de aprobar del todo —radicar el CDP, cerrar la
 * etapa— no son de aquí: los dispara quien llama, y solo cuando la decisión
 * fue la definitiva.
 */
@Injectable()
export class CadenaAprobacionService {
  constructor(
    private readonly dataSource: DataSource,
    /**
     * Si quien ocupa un puesto todavía puede aprobar la actividad: sin el
     * permiso no decide su escalón (109). Opcional para las pruebas que
     * construyen el servicio a mano.
     */
    @Optional() alcance?: AlcanceService,
  ) {
    this.alcance = alcance ?? new AlcanceService(dataSource);
  }

  private readonly alcance: AlcanceService;

  // ----------------------------------------------------------- qué rige --

  /**
   * La cadena que exige esta actividad en esta modalidad, o `null` si no
   * requiere aprobación.
   *
   * Sale de la versión del flujo con la que corre el proceso (111), o de la
   * activa si no se dice el proceso; lo de la modalidad manda sobre lo general.
   * Una aprobación que apunta a una plantilla archivada o borrada no exige
   * nada: quedarse esperando a una cadena que ya no existe dejaría la
   * actividad sin salida. Activar una versión así no se deja.
   */
  async cadenaPara(
    numeral: string,
    modalidad: string | null,
    em?: EntityManager,
    procesoId?: string | null,
  ): Promise<CadenaResuelta | null> {
    const manager = em ?? this.dataSource.manager;

    const { aprobacion } = await asignacionPara(manager, numeral, modalidad, procesoId);
    const leida = leerConfigDeRegla(aConfigDeAprobacion(aprobacion));
    if (!leida) return null;

    if ('escalon' in leida) {
      return {
        cadenaId: null,
        nombre: leida.escalon.nombre,
        permiteMismoAprobador: false,
        escalones: [leida.escalon],
      };
    }

    const plantilla = await manager
      .getRepository(CadenaAprobacion)
      .findOne({ where: { id: leida.cadenaId, activa: true } });
    if (!plantilla || !plantilla.escalones?.length) return null;

    return {
      cadenaId: plantilla.id,
      nombre: plantilla.nombre,
      permiteMismoAprobador: plantilla.permiteMismoAprobador,
      alCorregir: leerAlCorregir(plantilla.alCorregir),
      // Las guardadas antes de la 109 no traen puestos.
      escalones: plantilla.escalones.map((e) => ({ ...e, puestos: e.puestos ?? [] })),
    };
  }

  // ------------------------------------------------------- abrir la ronda --

  /**
   * Abre una ronda para la actividad que se acaba de enviar a aprobación.
   *
   * Si quedaba una ronda abierta —la actividad volvió a borrador por otro
   * camino, como el comité que reabre o un panel que se anula— se cancela:
   * dos rondas a la vez serían dos cadenas peleándose por el mismo estado. Sus
   * decisiones no se tocan; quedan en `revisiones` con su ronda.
   *
   * Recibe la cadena ya resuelta cuando quien llama la consultó para decidir
   * si la actividad entra en revisión: así no se resuelve dos veces con el
   * riesgo de que discrepen.
   */
  async iniciar(
    em: EntityManager,
    actividad: ProcesoActividad,
    cadena: CadenaResuelta,
    acceso: Pick<HiringAccess, 'userId' | 'userName'>,
    origen: 'ENVIO' | 'LEGADA' = 'ENVIO',
  ): Promise<RondaAprobacion> {
    await this.cancelarRonda(em, actividad.id, 'CANCELADA');

    const anteriores = await em
      .getRepository(RondaAprobacion)
      .count({ where: { procesoActividadId: actividad.id } });

    const ahora = new Date();
    const ronda = await em.save(
      em.create(RondaAprobacion, {
        procesoActividadId: actividad.id,
        ronda: anteriores + 1,
        cadenaId: cadena.cadenaId,
        cadenaNombre: cadena.nombre,
        permiteMismoAprobador: cadena.permiteMismoAprobador,
        alCorregir: leerAlCorregir(cadena.alCorregir),
        vuelveA: [],
        estado: 'EN_CURSO',
        escalonActual: 1,
        versionEnviada: actividad.version ?? 1,
        origen,
        iniciadaPor: acceso.userName ?? null,
        iniciadaPorId: acceso.userId || null,
      } as Partial<RondaAprobacion>),
    );

    await em.save(
      cadena.escalones.map((e, i) =>
        em.create(EscalonRonda, {
          aprobacionId: ronda.id,
          orden: i + 1,
          nombre: e.nombre,
          roles: e.roles,
          personas: e.personas,
          papeles: e.papeles,
          puestos: e.puestos ?? [],
          reglaDecision: e.reglaDecision,
          acciones: e.acciones,
          // Lo de la 149; las cadenas de antes no lo traen y siguen como eran.
          edicion: e.edicion ?? 'NO',
          devuelveAlArea: e.devuelveAlArea !== false,
          devuelveAEscalones: e.devuelveAEscalones ?? [],
          vuelta: 1,
          estado: i === 0 ? 'PENDIENTE' : 'BLOQUEADO',
          activadoAt: i === 0 ? ahora : null,
        }),
      ),
    );

    return ronda;
  }

  /**
   * Cierra la ronda abierta sin decidirla: quien la envió la retiró, o el
   * proceso la reabrió por otro camino. Los escalones que no decidieron quedan
   * anulados, no aprobados.
   */
  async cancelarRonda(em: EntityManager, procesoActividadId: string, estado: 'RETIRADA' | 'CANCELADA') {
    const abierta = await this.rondaEnCurso(em, procesoActividadId);
    if (!abierta) return;

    abierta.estado = estado;
    abierta.escalonActual = null;
    abierta.cerradaAt = new Date();
    await em.save(abierta);

    await em.update(
      EscalonRonda,
      { aprobacionId: abierta.id, estado: In(['PENDIENTE', 'BLOQUEADO']) },
      { estado: 'ANULADO', resueltoAt: new Date() },
    );
    await this.cerrarCorrecciones(em, abierta.id);
  }

  rondaEnCurso(em: EntityManager, procesoActividadId: string, bloquear = false) {
    return em.getRepository(RondaAprobacion).findOne({
      where: { procesoActividadId, estado: 'EN_CURSO' },
      lock: bloquear ? { mode: 'pessimistic_write' } : undefined,
    });
  }

  // ------------------------------------------------------- puestos (109) --

  /**
   * Quién decide de verdad los puestos de un escalón en este proceso.
   *
   * Un puesto lo decide quien lo ocupa, y solo si tiene el permiso de aprobar
   * la actividad: la asignación nunca da un permiso. `problema` sale cuando el
   * escalón no tiene a nadie más (rol, persona, papel) y ninguno de sus puestos
   * tiene quien pueda decidir; dicho con lo que hay que hacer.
   */
  async puestosDelEscalon(
    em: EntityManager,
    procesoId: string,
    numeral: string,
    escalon: Pick<EscalonRonda, 'roles' | 'personas' | 'papeles' | 'puestos'> &
      Partial<Pick<EscalonRonda, 'reglaDecision'>>,
  ): Promise<{ cuentas: string[]; textos: string[]; problema: string | null }> {
    const ids = escalon.puestos ?? [];
    if (!ids.length) return { cuentas: [], textos: [], problema: null };

    const puestos = await em.getRepository(PuestoProceso).find({ where: { id: In(ids) } });
    const ocupantes = await em
      .getRepository(AsignacionPuesto)
      .find({ where: { procesoId, puestoId: In(ids), estado: 'VIGENTE' } });
    const pueden = new Set(await this.alcance.cuentasQuePueden('aprobar', numeral));

    const cuentas: string[] = [];
    const textos: string[] = [];
    let primerProblema: string | null = null;
    for (const id of ids) {
      const puesto = puestos.find((p) => p.id === id)?.nombre ?? 'que ya no existe';
      const ocupa = ocupantes.find((o) => o.puestoId === id);
      if (!ocupa) {
        textos.push(`Falta asignar (${puesto})`);
        primerProblema ??= mensajeDePuesto('SIN_ASIGNAR', puesto);
      } else if (!pueden.has(ocupa.usuarioId)) {
        textos.push(`${ocupa.nombre} (${puesto}, sin permiso)`);
        primerProblema ??= mensajeDePuesto('SIN_PERMISO', puesto, ocupa.nombre);
      } else {
        textos.push(`${ocupa.nombre} (${puesto})`);
        cuentas.push(ocupa.usuarioId);
      }
    }

    // Con TODOS tienen que aprobar todos los puestos: uno sin quien lo ocupe
    // (o sin permiso) deja el escalón sin salida, aunque los demás estén.
    if (escalon.reglaDecision === 'TODOS') return { cuentas, textos, problema: primerProblema };
    const hayMas = escalon.roles.length > 0 || escalon.personas.length > 0 || escalon.papeles.length > 0;
    return { cuentas, textos, problema: cuentas.length || hayMas ? null : primerProblema };
  }

  // --------------------------------------------------------------- decidir --

  /**
   * Quién es la cuenta en los términos en que se designan los responsables:
   * sus roles, su persona del directorio y los papeles que cumple en este
   * proceso.
   */
  async quienEs(em: EntityManager, procesoId: string, acceso: HiringAccess, numeral: string): Promise<Quien> {
    const roles = acceso.roles ?? [];
    if (!acceso.userId) return { roles, personaId: null, papeles: [], puestos: [], usuarioId: null };

    const [cuenta] = await em.query(`SELECT id_person::text AS id FROM auth."user" WHERE id_user::text = $1`, [
      acceso.userId,
    ]);
    const personaId: string | null = cuenta?.id ?? null;

    const participa: { papel: PapelEscalon }[] = await em.query(
      `SELECT DISTINCT papel
         FROM hiring.participaciones_proceso
        WHERE proceso_id = $1 AND estado = 'VIGENTE' AND usuario_id::text = $2`,
      [procesoId, acceso.userId],
    );
    // Solo los papeles que todavía responden por un escalón: el abogado de
    // antes de la 109 quedó relevado y ahora es un puesto.
    const papeles: PapelEscalon[] = participa.map((f) => f.papel).filter((p) => p === 'CONTRATACION');

    // Los puestos que ocupa, si puede aprobar aquí: el puesto no da permisos.
    const ocupa = await em
      .getRepository(AsignacionPuesto)
      .find({ where: { procesoId, usuarioId: acceso.userId, estado: 'VIGENTE' } });
    const puestos =
      ocupa.length && (await this.alcance.puedeEn(acceso, 'aprobar', numeral)) ? ocupa.map((o) => o.puestoId) : [];

    if (personaId) {
      const [supervisa] = await em.query(
        `SELECT 1
           FROM hiring.supervisiones_contrato s
           JOIN hiring.contratos k ON k.id = s.contrato_id
          WHERE k.proceso_id = $1 AND s.estado = 'VIGENTE' AND s.persona_id::text = $2
          LIMIT 1`,
        [procesoId, personaId],
      );
      if (supervisa) papeles.push('SUPERVISOR');
    }

    return { roles, personaId, papeles, puestos, usuarioId: acceso.userId };
  }

  /**
   * Las decisiones de la ronda que siguen valiendo: las de la vuelta en curso
   * de cada escalón (149). Lo que un escalón decidió antes de que una
   * devolución interna lo reactivara ya no cuenta.
   */
  private async previasDe(
    em: EntityManager,
    rondaId: string,
    escalones: Pick<EscalonRonda, 'orden' | 'vuelta'>[],
  ): Promise<DecisionPrevia[]> {
    const filas = await em.getRepository(Revision).find({ where: { aprobacionId: rondaId } });
    const todas = filas.map((r) => ({
      escalon: r.escalon ?? 0,
      decision: r.decision,
      personaId: r.personaId ?? null,
      usuarioId: r.revisadoPorId ?? null,
      vuelta: r.vuelta ?? 1,
    }));
    return vigentes(todas, new Map(escalones.map((e) => [e.orden, e.vuelta ?? 1])));
  }

  /**
   * Comprueba que quien mira puede tomar esta decisión ahora, y calcula en qué
   * queda todo. No escribe nada: entre preparar y registrar, quien llama hace
   * sus propias comprobaciones —documentos que faltan, firma— sabiendo ya si
   * la decisión es la definitiva.
   *
   * Bloquea la ronda: dos revisores a la vez no deben hacer avanzar la cadena
   * dos veces.
   *
   * Una actividad en revisión sin ronda —enviada antes de la 101 por un camino
   * que la migración no cubrió— recibe una aquí, con la cadena que rige hoy.
   */
  async prepararDecision(
    em: EntityManager,
    actividad: ProcesoActividad,
    modalidad: string | null,
    accion: AccionEscalon,
    acceso: HiringAccess,
    /** Al devolver, a qué escalón de la cadena (149); sin dato, a quien envió. */
    devolverA: number | null = null,
  ): Promise<DecisionPreparada> {
    if (actividad.estado !== 'EN_REVISION') {
      throw new ConflictException('La actividad no está esperando aprobación: no hay nada que decidir');
    }

    let ronda = await this.rondaEnCurso(em, actividad.id, true);
    if (!ronda) {
      const cadena = await this.cadenaPara(actividad.numeral, modalidad, em, actividad.procesoId);
      if (!cadena) {
        throw new ConflictException(
          'Esta actividad ya no requiere aprobación: retírala de revisión para cerrarla',
        );
      }
      ronda = await this.iniciar(
        em,
        actividad,
        cadena,
        { userId: actividad.enviadoPorId ?? '', userName: actividad.enviadoPor },
        'LEGADA',
      );
    }

    const escalones = await em
      .getRepository(EscalonRonda)
      .find({ where: { aprobacionId: ronda.id }, order: { orden: 'ASC' } });
    const escalon = escalones.find((e) => e.estado === 'PENDIENTE');
    if (!escalon) throw new ConflictException('Esta aprobación no tiene ningún escalón pendiente de decidir');

    const quien = await this.quienEs(em, actividad.procesoId, acceso, actividad.numeral);
    const previas = await this.previasDe(em, ronda.id, escalones);

    // Un escalón de puestos sin nadie que pueda decidirlo: se dice qué hacer.
    const { problema, cuentas: ocupantes } = await this.puestosDelEscalon(
      em,
      actividad.procesoId,
      actividad.numeral,
      escalon,
    );
    if (problema) throw new ConflictException(problema);

    const motivo = motivoParaNoDecidir({
      escalon,
      accion,
      quien,
      usuarioId: acceso.userId || null,
      previas,
      permiteMismoAprobador: ronda.permiteMismoAprobador,
      devolverA: accion === 'DEVOLVER' ? devolverA : null,
    });
    if (motivo) {
      throw escalon.estado !== 'PENDIENTE' ? new ConflictException(motivo) : new ForbiddenException(motivo);
    }

    const decision = DECISION_DE[accion];
    const completo =
      decision === 'APROBADO'
        ? escalonCompleto(escalon, previas, quien.personaId, ocupantes, acceso.userId || null)
        : true;
    const tras = trasDecision(
      escalones.map((e) => e.orden),
      escalon.orden,
      decision,
      completo,
      {
        devolverA: accion === 'DEVOLVER' ? devolverA : null,
        alCorregir: ronda.alCorregir,
        vuelveA: ronda.vuelveA ?? [],
      },
    );

    return { actividad, ronda, escalon, escalones, quien, decision, tras };
  }

  /**
   * Registra la decisión preparada: la fila en `revisiones`, el estado de los
   * escalones, el de la ronda y el de la actividad.
   *
   * La actividad solo deja EN_REVISION cuando la ronda se cierra; una
   * aprobación intermedia la deja donde está. Quien decide queda como
   * revisor de la actividad solo con la definitiva o al devolver o negar:
   * sellarlo antes diría que la aprobó quien solo dio el primer visto bueno.
   */
  async registrarDecision(
    em: EntityManager,
    preparada: DecisionPreparada,
    observaciones: string | null,
    acceso: HiringAccess,
    /**
     * En qué estado queda la actividad devuelta. DEVUELTO en las genéricas;
     * el estudio previo vuelve a BORRADOR, que es lo que su formulario edita.
     */
    estadoAlDevolver: EstadoActividad = 'DEVUELTO',
  ): Promise<Revision> {
    const { actividad, ronda, escalon, escalones, quien, decision } = preparada;
    // Devuelta dentro de la cadena (149), la actividad sigue en revisión.
    const tras =
      decision === 'DEVUELTO' && preparada.tras.devueltoA === null
        ? { ...preparada.tras, actividad: estadoAlDevolver }
        : preparada.tras;
    const ahora = new Date();

    const revision = await em.save(
      em.create(Revision, {
        procesoActividadId: actividad.id,
        decision,
        observaciones,
        versionRevisada: actividad.version ?? 1,
        revisadoPor: acceso.userName,
        revisadoPorId: acceso.userId || null,
        aprobacionId: ronda.id,
        escalon: escalon.orden,
        personaId: quien.personaId,
        estadoAnterior: actividad.estado,
        estadoResultante: tras.actividad,
        devueltoAEscalon: tras.devueltoA,
        vuelta: escalon.vuelta ?? 1,
      } as Partial<Revision>),
    );

    for (const [orden, estado] of tras.escalones) {
      // Reactivado por una devolución interna (149): empieza otra vuelta.
      const vuelta = tras.reactivados.includes(orden)
        ? (escalones.find((e) => e.orden === orden)?.vuelta ?? 1) + 1
        : undefined;
      const cambio =
        estado === 'PENDIENTE'
          ? { estado, activadoAt: ahora, resueltoAt: null }
          : estado === 'BLOQUEADO'
            ? { estado, activadoAt: null, resueltoAt: null }
            : { estado, resueltoAt: ahora };
      await em.update(
        EscalonRonda,
        { aprobacionId: ronda.id, orden },
        vuelta ? { ...cambio, vuelta } : cambio,
      );
    }

    // Lo que corrigió el escalón queda cerrado con su decisión.
    await this.cerrarCorrecciones(em, ronda.id, escalon.orden);

    ronda.estado = tras.ronda;
    ronda.escalonActual = tras.escalonActual;
    ronda.vuelveA = tras.vuelveA;
    if (tras.ronda !== 'EN_CURSO') {
      ronda.cerradaAt = ahora;
      await this.cerrarCorrecciones(em, ronda.id);
    }
    await em.save(ronda);

    if (tras.actividad !== 'EN_REVISION') {
      actividad.estado = tras.actividad;
      actividad.revisadoPor = acceso.userName;
      actividad.revisadoAt = ahora;
      await em.save(actividad);
    }

    return revision;
  }

  // -------------------------------------------------------- lo que se ve --

  /**
   * La ronda en curso de la actividad, o la última si ya se cerró, para pintar
   * el riel de escalones.
   *
   * Una ronda EN_CURSO de una actividad que ya no está en revisión es una que
   * otro camino dejó atrás: no se muestra como viva.
   */
  async rondaParaMostrar(actividad: ProcesoActividad, acceso: HiringAccess) {
    const em = this.dataSource.manager;
    const rondas = await em
      .getRepository(RondaAprobacion)
      .find({ where: { procesoActividadId: actividad.id }, order: { ronda: 'DESC' }, take: 1 });
    const ronda = rondas[0];
    if (!ronda) return null;

    const viva = ronda.estado === 'EN_CURSO' && actividad.estado === 'EN_REVISION';
    const escalones = await em
      .getRepository(EscalonRonda)
      .find({ where: { aprobacionId: ronda.id }, order: { orden: 'ASC' } });
    const previas = await this.previasDe(em, ronda.id, escalones);
    const quien = await this.quienEs(em, actividad.procesoId, acceso, actividad.numeral);

    const roles = await this.nombresDeRoles(escalones.flatMap((e) => e.roles));
    const personas = await this.nombresDePersonas(escalones.flatMap((e) => e.personas));
    const decisiones = await em
      .getRepository(Revision)
      .find({ where: { aprobacionId: ronda.id }, order: { createdAt: 'ASC' } });

    // Quién ocupa los puestos de cada escalón y si puede decidirlo (109).
    const dePuestos = new Map<number, { cuentas: string[]; textos: string[]; problema: string | null }>();
    for (const e of escalones) {
      dePuestos.set(e.orden, await this.puestosDelEscalon(em, actividad.procesoId, actividad.numeral, e));
    }

    const pendiente = viva ? escalones.find((e) => e.estado === 'PENDIENTE') : undefined;
    const problemaPendiente = pendiente ? (dePuestos.get(pendiente.orden)?.problema ?? null) : null;
    const faltaDesignar = !!problemaPendiente;
    const puedo = (accion: AccionEscalon) =>
      !!pendiente &&
      !faltaDesignar &&
      motivoParaNoDecidir({
        escalon: pendiente,
        accion,
        quien,
        usuarioId: acceso.userId || null,
        previas,
        permiteMismoAprobador: ronda.permiteMismoAprobador,
      }) === null;

    // Lo que puede corregir quien mira, si le toca (149).
    const puedeCorregir = (que: QueSeCorrige) =>
      !!pendiente &&
      !faltaDesignar &&
      motivoParaNoCorregir({ escalon: pendiente, quien, usuarioId: acceso.userId || null, previas, que }) === null;
    const correcciones = await em
      .getRepository(CorreccionEnRevision)
      .find({ where: { aprobacionId: ronda.id }, order: { createdAt: 'ASC' } });
    const abierta = pendiente
      ? correcciones.find(
          (c) =>
            !c.cerradaAt &&
            c.escalon === pendiente.orden &&
            c.vuelta === (pendiente.vuelta ?? 1) &&
            c.abiertaPorId === (acceso.userId || null),
        )
      : undefined;
    // Dónde puede devolver quien mira: los escalones que su escalón nombra,
    // del más cercano al más lejano, y al final el área. El primero es el que
    // la pantalla deja elegido: casi siempre se devuelve al escalón de antes
    // —la Directora, al abogado estructurador— (MEJ-005 de QA, 03/12).
    const destinos =
      pendiente && puedo('DEVOLVER')
        ? [
            ...(pendiente.devuelveAEscalones ?? [])
              .map((o) => escalones.find((e) => e.orden === o))
              .filter((e): e is EscalonRonda => !!e)
              .sort((a, b) => b.orden - a.orden)
              .map((e) => ({ escalon: e.orden as number | null, nombre: `${e.orden}. ${e.nombre}` })),
            ...(pendiente.devuelveAlArea !== false
              ? [{ escalon: null as number | null, nombre: ronda.iniciadaPor ? `Quien envió (${ronda.iniciadaPor})` : 'Quien envió' }]
              : []),
          ]
        : [];
    const devueltaPor = (orden: number) => {
      const d = [...decisiones].reverse().find((x) => x.devueltoAEscalon === orden);
      return d ? { escalon: d.escalon, revisadoPor: d.revisadoPor, observaciones: d.observaciones, fecha: d.createdAt } : null;
    };

    return {
      id: ronda.id,
      ronda: ronda.ronda,
      nombre: ronda.cadenaNombre,
      alCorregir: ronda.alCorregir,
      estado: viva ? 'EN_CURSO' : ronda.estado === 'EN_CURSO' ? 'CANCELADA' : ronda.estado,
      escalonActual: viva ? ronda.escalonActual : null,
      iniciadaPor: ronda.iniciadaPor,
      iniciadaAt: ronda.iniciadaAt,
      cerradaAt: ronda.cerradaAt,
      /** Lo que quien mira puede hacer ahora mismo, ya resuelto aquí. */
      acciones: ACCIONES.filter(puedo),
      /** Por qué no puede aprobar, cuando es responsable pero algo se lo impide. */
      motivo:
        pendiente && !faltaDesignar && esResponsable(pendiente, quien) && !puedo('APROBAR')
          ? motivoParaNoDecidir({
              escalon: pendiente,
              accion: 'APROBAR',
              quien,
              usuarioId: acceso.userId || null,
              previas,
              permiteMismoAprobador: ronda.permiteMismoAprobador,
            })
          : null,
      /** A quién espera, dicho para cualquiera que mire. */
      espera: problemaPendiente,
      /** A dónde puede devolver quien mira (149); `escalon: null` es quien envió. */
      destinos,
      /**
       * Quién decide si el escalón que espera aprueba (149): con una
       * devolución interna de por medio no es el siguiente por número sino
       * quien la devolvió. `null` si aprobar ahí es la aprobación definitiva.
       */
      siguiente: (() => {
        if (!pendiente) return null;
        const t = trasDecision(escalones.map((e) => e.orden), pendiente.orden, 'APROBADO', true, {
          vuelveA: ronda.vuelveA ?? [],
          alCorregir: ronda.alCorregir,
        });
        const e = t.activado ? escalones.find((x) => x.orden === t.activado) : undefined;
        return e ? { orden: e.orden, nombre: e.nombre } : null;
      })(),
      /** Qué puede corregir quien mira mientras revisa (149). */
      corregir: { documentos: puedeCorregir('DOCUMENTOS'), datos: puedeCorregir('DATOS') },
      /** La corrección que quien mira tiene abierta, si la tiene. */
      correccionAbierta: abierta ? { id: abierta.id, nota: abierta.nota, cambios: abierta.cambios } : null,
      /**
       * Si el escalón que espera recibió la actividad de vuelta de otro
       * escalón (149): quién, cuándo y qué le pidió.
       */
      devueltaPor: viva && pendiente && (pendiente.vuelta ?? 1) > 1 ? devueltaPor(pendiente.orden) : null,
      correcciones: correcciones.map((c) => ({
        id: c.id,
        escalon: c.escalon,
        escalonNombre: c.escalonNombre,
        nota: c.nota,
        abiertaPor: c.abiertaPor,
        fecha: c.createdAt,
        cambios: c.cambios,
        cerrada: !!c.cerradaAt,
      })),
      escalones: escalones.map((e) => ({
        orden: e.orden,
        nombre: e.nombre,
        estado: e.estado,
        reglaDecision: e.reglaDecision,
        acciones: e.acciones,
        edicion: e.edicion ?? 'NO',
        vuelta: e.vuelta ?? 1,
        // Los puestos con el nombre de quien los ocupa: «Andrés Rojas (Abogado)».
        responsables: [
          ...(dePuestos.get(e.orden)?.textos ?? []),
          ...e.roles.map((r) => roles.get(r) ?? r),
          ...e.personas.map((p) => personas.get(p) ?? p),
          ...e.papeles.map((p) => NOMBRE_PAPEL[p] ?? p),
        ],
        activadoAt: e.activadoAt,
        resueltoAt: e.resueltoAt,
        decisiones: decisiones
          .filter((d) => d.escalon === e.orden)
          .map((d) => ({
            decision: d.decision,
            revisadoPor: d.revisadoPor,
            fecha: d.createdAt,
            devueltoA: d.devueltoAEscalon ?? null,
            // Si sigue valiendo o una devolución interna la dejó atrás (149).
            vigente: (d.vuelta ?? 1) === (e.vuelta ?? 1),
          })),
      })),
    };
  }

  /**
   * Los responsables de los escalones que esperan decisión, para avisarles.
   * Normalmente uno; la lista existe porque así lo pide quien avisa.
   */
  async responsablesPendientes(procesoId: string, numeral: string) {
    return this.dataSource.query(
      // Los puestos avisan a quien los ocupa en el proceso (109).
      `SELECT e.roles,
              e.personas,
              e.papeles,
              ARRAY(
                SELECT a.usuario_id::text FROM hiring.asignaciones_puesto a
                 WHERE a.proceso_id = pa.proceso_id AND a.estado = 'VIGENTE'
                   AND a.puesto_id::text = ANY (e.puestos)
              ) AS cuentas
         FROM hiring.proceso_actividades pa
         JOIN hiring.aprobaciones r ON r.proceso_actividad_id = pa.id AND r.estado = 'EN_CURSO'
         JOIN hiring.aprobacion_escalones e ON e.aprobacion_id = r.id AND e.estado = 'PENDIENTE'
        WHERE pa.proceso_id = $1 AND pa.numeral = $2 AND pa.estado = 'EN_REVISION'`,
      [procesoId, numeral],
    ) as Promise<{ roles: string[]; personas: string[]; papeles: PapelEscalon[]; cuentas: string[] }[]>;
  }

  /**
   * Lo que espera la decisión de quien consulta: la bandeja «Por revisar» y la
   * alerta de aprobaciones pendientes.
   *
   * Misma regla que `motivoParaNoDecidir`, dicha en SQL: es responsable del
   * escalón pendiente y no aprobó ya ese escalón ni —si la cadena no lo
   * permite— otro de la misma ronda. Las personas se comparan por su
   * `id_person`, que es como las guarda la configuración; antes se comparaban
   * con el id de la cuenta y quien fue designado por su nombre no veía nada.
   */
  async filasPorDecidir(acceso: HiringAccess): Promise<any[]> {
    const roles = acceso.roles ?? [];
    const usuarioId = acceso.userId ?? '';
    const [cuenta] = usuarioId
      ? await this.dataSource.query(`SELECT id_person::text AS id FROM auth."user" WHERE id_user::text = $1`, [
          usuarioId,
        ])
      : [];
    const personaId: string = cuenta?.id ?? '';

    const filas: any[] = await this.dataSource.query(
      `
      SELECT * FROM (
      SELECT DISTINCT ON (pa.id)
             p.id                AS proceso_id,
             p.radicado          AS radicado,
             p.objeto            AS objeto,
             m.nombre            AS modalidad,
             pa.numeral          AS numeral,
             a.nombre            AS actividad,
             a.etapa             AS etapa,
             pa.version          AS version,
             pa.enviado_por      AS enviado_por,
             COALESCE(e.activado_at, pa.updated_at) AS desde,
             e.orden             AS escalon,
             e.nombre            AS escalon_nombre,
             (SELECT count(*) FROM hiring.aprobacion_escalones x WHERE x.aprobacion_id = r.id)::int AS escalones,
             -- Si solo le llega por ocupar un puesto: entonces además tiene
             -- que poder aprobar la actividad, y eso se mira fuera.
             NOT (
               'SUPER_ADMIN' = ANY($1::text[])
               OR e.roles && $1::text[]
               OR ($2 <> '' AND $2 = ANY (e.personas))
               OR EXISTS (
                 SELECT 1 FROM hiring.participaciones_proceso pp
                  WHERE pp.proceso_id = p.id AND pp.estado = 'VIGENTE'
                    AND $3 <> '' AND pp.usuario_id::text = $3
                    AND pp.papel = ANY (e.papeles)
               )
               OR (
                 'SUPERVISOR' = ANY (e.papeles) AND $2 <> '' AND EXISTS (
                   SELECT 1 FROM hiring.supervisiones_contrato s
                   JOIN hiring.contratos k ON k.id = s.contrato_id
                  WHERE k.proceso_id = p.id AND s.estado = 'VIGENTE' AND s.persona_id::text = $2
                 )
               )
             ) AS solo_por_puesto
        FROM hiring.proceso_actividades pa
        JOIN hiring.procesos p ON p.id = pa.proceso_id
        JOIN hiring.actividades a ON a.numeral = pa.numeral
        LEFT JOIN hiring.modalidades m ON m.codigo = p.modalidad
        JOIN hiring.aprobaciones r ON r.proceso_actividad_id = pa.id AND r.estado = 'EN_CURSO'
        JOIN hiring.aprobacion_escalones e ON e.aprobacion_id = r.id AND e.estado = 'PENDIENTE'
       WHERE pa.estado = 'EN_REVISION'
         AND (
           'SUPER_ADMIN' = ANY($1::text[])
           OR e.roles && $1::text[]
           -- Quien ocupa en el proceso alguno de los puestos del escalón (109).
           OR ($3 <> '' AND EXISTS (
             SELECT 1 FROM hiring.asignaciones_puesto ap
              WHERE ap.proceso_id = p.id AND ap.estado = 'VIGENTE'
                AND ap.usuario_id::text = $3 AND ap.puesto_id::text = ANY (e.puestos)
           ))
           OR ($2 <> '' AND $2 = ANY (e.personas))
           OR EXISTS (
             SELECT 1 FROM hiring.participaciones_proceso pp
              WHERE pp.proceso_id = p.id AND pp.estado = 'VIGENTE'
                AND $3 <> '' AND pp.usuario_id::text = $3
                AND pp.papel = ANY (e.papeles)
           )
           OR (
             'SUPERVISOR' = ANY (e.papeles) AND $2 <> '' AND EXISTS (
               SELECT 1 FROM hiring.supervisiones_contrato s
               JOIN hiring.contratos k ON k.id = s.contrato_id
              WHERE k.proceso_id = p.id AND s.estado = 'VIGENTE' AND s.persona_id::text = $2
             )
           )
         )
         AND NOT EXISTS (
           SELECT 1 FROM hiring.revisiones v
           -- Solo las de la vuelta en curso de su escalón (149).
           JOIN hiring.aprobacion_escalones ve ON ve.aprobacion_id = v.aprobacion_id AND ve.orden = v.escalon
            WHERE v.aprobacion_id = r.id
              AND COALESCE(v.vuelta, 1) = ve.vuelta
              AND v.decision = 'APROBADO'
              AND (($2 <> '' AND v.persona_id::text = $2) OR ($3 <> '' AND v.revisado_por_id = $3))
              AND (v.escalon = e.orden OR NOT r.permite_mismo_aprobador)
         )
       ORDER BY pa.id
      ) filas
      `,
      [roles, personaId, usuarioId],
    );

    // El puesto no da permisos: sin el de aprobar la actividad, no le toca.
    const quedan: any[] = [];
    for (const f of filas) {
      if (!f.solo_por_puesto || (await this.alcance.puedeEn(acceso, 'aprobar', f.numeral))) quedan.push(f);
    }
    return quedan.map(({ solo_por_puesto: _, ...f }) => f);
  }

  // ------------------------------------------- corregir en la revisión --

  /**
   * El escalón que espera y la ronda, si quien mira puede corregir ahora lo
   * enviado (149); si no, por qué. No escribe nada.
   */
  async comoCorrector(
    em: EntityManager,
    actividad: ProcesoActividad,
    acceso: HiringAccess,
    que: QueSeCorrige,
  ): Promise<{ ronda: RondaAprobacion; escalon: EscalonRonda } | { motivo: string }> {
    if (actividad.estado !== 'EN_REVISION') return { motivo: 'La actividad no está en revisión' };
    const ronda = await this.rondaEnCurso(em, actividad.id);
    if (!ronda) return { motivo: 'La actividad no está en revisión' };
    const escalones = await em
      .getRepository(EscalonRonda)
      .find({ where: { aprobacionId: ronda.id }, order: { orden: 'ASC' } });
    const escalon = escalones.find((e) => e.estado === 'PENDIENTE');
    if (!escalon) return { motivo: 'Ningún escalón está revisando ahora' };
    const quien = await this.quienEs(em, actividad.procesoId, acceso, actividad.numeral);
    const previas = await this.previasDe(em, ronda.id, escalones);
    const motivo = motivoParaNoCorregir({ escalon, quien, usuarioId: acceso.userId || null, previas, que });
    return motivo ? { motivo } : { ronda, escalon };
  }

  /**
   * Si quien mira puede corregir la actividad del proceso ahora (149). Lo usa
   * el guard de permisos: quien revisa suele tener el permiso de aprobar y no
   * el de editar, y su escalón es lo que le deja corregir.
   */
  async puedeCorregir(procesoId: string, numeral: string, acceso: HiringAccess, que: QueSeCorrige = 'DOCUMENTOS') {
    const actividad = await this.dataSource.manager
      .getRepository(ProcesoActividad)
      .findOne({ where: { procesoId, numeral } });
    if (!actividad) return false;
    return !('motivo' in (await this.comoCorrector(this.dataSource.manager, actividad, acceso, que)));
  }

  /**
   * Abre la corrección de quien revisa, con la nota de qué va a corregir
   * (149). Si ya tenía una abierta en esta vuelta, se le cambia la nota: es la
   * misma corrección.
   */
  async abrirCorreccion(
    em: EntityManager,
    actividad: ProcesoActividad,
    nota: string,
    acceso: HiringAccess,
  ): Promise<{ correccion: CorreccionEnRevision; ronda: RondaAprobacion; escalon: EscalonRonda }> {
    const texto = nota?.trim() ?? '';
    if (texto.length < 5) {
      throw new ConflictException('Escribe qué vas a corregir: es lo que le llega al área');
    }
    const como = await this.comoCorrector(em, actividad, acceso, 'DOCUMENTOS');
    if ('motivo' in como) throw new ForbiddenException(como.motivo);
    const { ronda, escalon } = como;

    const repo = em.getRepository(CorreccionEnRevision);
    const abierta = await repo.findOne({
      where: {
        aprobacionId: ronda.id,
        escalon: escalon.orden,
        vuelta: escalon.vuelta ?? 1,
        abiertaPorId: acceso.userId || IsNull(),
        cerradaAt: IsNull(),
      },
    });
    if (abierta) {
      abierta.nota = texto;
      return { correccion: await repo.save(abierta), ronda, escalon };
    }
    const correccion = await repo.save(
      repo.create({
        aprobacionId: ronda.id,
        procesoActividadId: actividad.id,
        escalon: escalon.orden,
        vuelta: escalon.vuelta ?? 1,
        escalonNombre: escalon.nombre,
        nota: texto,
        abiertaPor: acceso.userName ?? null,
        abiertaPorId: acceso.userId || null,
        cambios: [],
      }),
    );
    return { correccion, ronda, escalon };
  }

  /**
   * Para los servicios que cambian lo enviado: si quien cambia es el escalón
   * que revisa, la corrección abierta donde anotarlo (149).
   *
   * - `null`: no es una corrección —quien cambia no es el escalón que revisa, o
   *   la actividad no está en revisión—, y rige lo de siempre.
   * - Lanza si es el escalón que revisa pero no puede corregir eso, o si no
   *   abrió la corrección: sin nota, el área no sabría qué le cambiaron.
   */
  async correccionEnCurso(
    em: EntityManager,
    procesoId: string,
    numeral: string,
    acceso: HiringAccess,
    que: QueSeCorrige,
  ): Promise<CorreccionEnRevision | null> {
    const actividad = await em.getRepository(ProcesoActividad).findOne({ where: { procesoId, numeral } });
    if (!actividad || actividad.estado !== 'EN_REVISION') return null;
    const ronda = await this.rondaEnCurso(em, actividad.id);
    if (!ronda) return null;
    const escalones = await em.getRepository(EscalonRonda).find({ where: { aprobacionId: ronda.id } });
    const escalon = escalones.find((e) => e.estado === 'PENDIENTE');
    if (!escalon) return null;
    const quien = await this.quienEs(em, procesoId, acceso, numeral);
    // Un escalón que no corrige no convierte nada en corrección: rige lo de siempre.
    if ((escalon.edicion ?? 'NO') === 'NO' || !esResponsable(escalon, quien)) return null;
    const previas = await this.previasDe(em, ronda.id, escalones);
    const motivo = motivoParaNoCorregir({ escalon, quien, usuarioId: acceso.userId || null, previas, que });
    if (motivo) throw new ForbiddenException(motivo);

    const abierta = await em.getRepository(CorreccionEnRevision).findOne({
      where: {
        aprobacionId: ronda.id,
        escalon: escalon.orden,
        vuelta: escalon.vuelta ?? 1,
        abiertaPorId: acceso.userId || IsNull(),
        cerradaAt: IsNull(),
      },
    });
    if (!abierta) {
      throw new ConflictException('Antes de cambiar algo, escribe qué vas a corregir: es lo que le llega al área');
    }
    return abierta;
  }

  /** Anota un cambio en la corrección abierta (149). Solo se añade. */
  async anotarCambio(
    em: EntityManager,
    correccion: CorreccionEnRevision,
    cambio: Omit<CambioDeCorreccion, 'at'>,
  ) {
    await em.query(
      `UPDATE hiring.correcciones_en_revision
          SET cambios = cambios || $2::jsonb
        WHERE id = $1`,
      [correccion.id, JSON.stringify([{ ...cambio, at: new Date().toISOString() }])],
    );
  }

  /** Cierra las correcciones abiertas de la ronda, o solo las de un escalón. */
  private async cerrarCorrecciones(em: EntityManager, rondaId: string, escalon?: number) {
    await em.update(
      CorreccionEnRevision,
      escalon === undefined
        ? { aprobacionId: rondaId, cerradaAt: IsNull() }
        : { aprobacionId: rondaId, escalon, cerradaAt: IsNull() },
      { cerradaAt: new Date() },
    );
  }

  // ---------------------------------------------------------------- nombres --

  async nombresDeRoles(codigos: string[]): Promise<Map<string, string>> {
    const unicos = [...new Set(codigos)];
    if (!unicos.length) return new Map();
    const filas = await this.dataSource.query(`SELECT code, name FROM auth.role WHERE code = ANY($1::text[])`, [
      unicos,
    ]);
    return new Map(filas.map((f: any) => [f.code, f.name]));
  }

  async nombresDePersonas(ids: string[]): Promise<Map<string, string>> {
    const unicos = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (!unicos.length) return new Map();
    const filas = await this.dataSource.query(
      `SELECT p.id_person::text AS id, COALESCE(p.nom_largo, p.nom_tercero) AS nombre
         FROM auth.personas p
        WHERE p.id_person = ANY($1::uuid[])`,
      [unicos],
    );
    return new Map(filas.map((f: any) => [f.id, f.nombre]));
  }

  /** La actividad del proceso, o 404. */
  async actividad(em: EntityManager, procesoId: string, numeral: string) {
    const actividad = await em.getRepository(ProcesoActividad).findOne({ where: { procesoId, numeral } });
    if (!actividad) throw new NotFoundException(`El proceso no tiene la actividad ${numeral}`);
    return actividad;
  }
}
