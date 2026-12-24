import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { comoLiberarla, estadoEnPalabras } from '../concertacion/mensajes';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import {
  evaluarAsignacion,
  type DocenteParaAsignar,
  type FranjaOcupada,
  type GrupoParaAsignar,
  type MotivoRechazo,
} from './reglas-asignacion.js';
import { categoriaVinculacion, resolverSituacion, resolverSituacionEnGrupo } from './situacion-docente.js';
import { consumoComprometido, horasComprometidas, type HorasComprometidas } from './horas-comprometidas.js';
import { topeDeDocencia } from './tope.js';
import { ContratoClient } from './contrato-client.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import { cargarFranjasCruceables, cicloDelGrupo, type EjecutorSql } from '../horarios/choque.js';
import { tomaDeFranjasHabilitada } from '../portal-docente/flujo-docente.js';
import { areaDelGrupo, docentesDelArea, motivoDeArea, nucleosDeDocentes } from './area-docente.js';
import { avisoDeRespaldo, motivosDelRund, sqlCodigoPeriodoDeGrupo, sqlOrdenPerfilRund, type VigenciaRund } from './perfil-rund.js';
import { bloqueoTotal, type BloqueoTotal } from './bloqueo-total.js';
import { ESTADOS_EN_CURSO } from '../concertacion/concertacion.service.js';
import { esSinAula } from '../grupos/grupo.entity.js';
import { dataSourceDe, tomarTurnoDeDocentes } from '../comun/en-transaccion.js';

export interface AsignarDocenteDto {
  idGrupo: string;
  /** Documento del docente. Se resuelve a su id estable antes de decidir nada. */
  documento: string;
  horasRequeridas?: number;
  asignadoPor?: string;
  observaciones?: string | null;
  /**
   * Quién confirma que se contactó al docente y está disponible en el periodo
   * (AC-03, EFDS-1376). Si viene, se registra con la fecha; si no, queda nulo.
   */
  disponibilidadConfirmadaPor?: string | null;
  /** La operación viene de la pantalla: a un catedrático no se le asigna sin confirmar su disponibilidad. */
  exigirConfirmacion?: boolean;
  /**
   * Franjas del grupo que se asignan a este docente (EFDS-2341). Sin `franjas`, todas:
   * un docente por grupo, como antes. Con un subconjunto, solo esas: el resto conserva
   * el docente que tenga. Un docente por franja.
   */
  franjas?: string[];
}

type DocenteCargado = DocenteParaAsignar & VigenciaRund & {
  documento: string;
  perfil: string | null;
  titulos: Record<'pregrado' | 'especializacion' | 'maestria' | 'doctorado' | 'posdoctorado', string | null>;
  situacionRaw: string | null;
  categoriaRaw: string | null;
  vinculacion: string | null;
  dedicacion: string | null;
};

/** Franja del grupo con su docente actual: base del reparto y de la asignación por franja. */
interface FranjaDelGrupo {
  idFranja: string;
  diaSemana: string;
  horaInicio: string;
  horaFin: string;
  idDocente: string | null;
  estado: string | null;
}

/** Candidato a dictar las franjas (EFDS-2341). Solo aparecen docentes del área. */
export interface Candidato {
  documento: string;
  nombre: string;
  vinculacion: string | null;
  perfil: string | null;
  titulos: DocenteCargado['titulos'];
  /** Núcleos del docente que cuentan, con su origen (`rund` | `puente`). */
  nucleos: Array<{ area: string; origen: 'rund' | 'puente'; texto: string | null }>;
  /** Origen por el que es del área de la asignatura. */
  origenArea: 'rund' | 'puente';
  /** Categoría del escalafón y dedicación, del RUND (EFDS-1372). */
  escalafon: string | null;
  dedicacion: string | null;
  /** El RUND no registra si el docente es pensionado: siempre nulo («Sin información»), no se infiere. */
  pensionado: null;
  /** Docente de cátedra: hay que confirmar su disponibilidad antes de asignarlo (EFDS-1376). */
  catedra: boolean;
  /** Confirmación ya registrada para este grupo, si la hay. */
  disponibilidadConfirmada: { por: string | null; en: string } | null;
  /** Horas de docencia ya programadas (cálculo único), sin este grupo. */
  horasProgramadas: number;
  /** Investigación y extensión del PTA del periodo (RN-06, EFDS-1373): aprobadas y, aparte, en trámite. */
  horasComprometidas: HorasComprometidas;
  /** Lo que le queda del tope antes de esta asignación. Nulo si no tiene tope definido. */
  horasDisponibles: number | null;
  /** Horas que le sumaría dictar las franjas pedidas. */
  horasImpacto: number;
  tope: number;
  cruce: boolean;
  /** Bloqueos de EFDS-1372 (situación, escalafón, vinculación, cruce, tope). */
  motivos: MotivoRechazo[];
  /** Avisos que no bloquean (p. ej. «Sin situación administrativa registrada en el RUND»). */
  avisos: string[];
  asignable: boolean;
}

export interface ResultadoCandidatos {
  grupo: string;
  /**
   * Grupo virtual sin franjas (063): se asigna sin horario y el docente lo define
   * en «Mi programación». El impacto es el de las horas del plan de la asignatura.
   */
  horarioPorDefinir: boolean;
  franjas: Array<{ idFranja: string; diaSemana: string; horaInicio: string; horaFin: string; docenteActual: string | null }>;
  area: { codigo: string; nombre: string; nucleoAsignatura: string | null } | null;
  candidatos: Candidato[];
  sugerido: { documento: string; nombre: string; razones: string[] } | null;
  /** EFDS-2434: conteo de la lista completa (aptos y bloqueados). */
  resumen: { total: number; asignables: number; bloqueados: number };
  /** Informativo: hay docentes pero todos bloqueados. NO oculta la lista (la pantalla la muestra con sus motivos). */
  aviso: string | null;
  /**
   * EFDS-2449: solo cuando hay candidatos y TODOS están bloqueados. Que no se puede asignar a nadie,
   * qué hacer y los motivos más frecuentes con su conteo. `aviso` trae el mismo título y acción en texto.
   */
  bloqueoTotal: BloqueoTotal | null;
  /** SOLO cuando no hay lista posible (sin área o ningún docente del área). Con lista, va en `aviso`. */
  mensaje: string | null;
}

/** Un docente del grupo evaluado con las reglas de la asignación. */
export interface EvaluacionDocente {
  idDocente: string;
  nombre: string | null;
  motivos: MotivoRechazo[];
  /** Horas de docencia que le da el grupo. */
  horas: number;
}

/**
 * Qué impide un cambio de fechas u horario del grupo a los docentes que ya tiene.
 * El área y el escalafón no dependen de las fechas ni del horario: no se vuelven a juzgar aquí. El tope
 * solo impide el cambio si le AUMENTA las horas: reducirlas nunca se bloquea.
 */
export function impedimentosDelCambio(antes: EvaluacionDocente[], despues: EvaluacionDocente[]): EvaluacionDocente[] {
  return despues.map((d) => {
    const horasAntes = antes.find((a) => a.idDocente === d.idDocente)?.horas ?? 0;
    return { ...d, motivos: d.motivos.filter((m) => m.tipo !== 'AREA' && m.tipo !== 'ESCALAFON' && (m.tipo !== 'TOPE' || d.horas > horasAntes)) };
  }).filter((d) => d.motivos.length > 0);
}

/** Avisos que no bloquean: el de la situación y el de datos tomados de otro periodo del RUND. */
const avisosDe = (situacion: string | null, docente: VigenciaRund): string[] =>
  [situacion, avisoDeRespaldo(docente)].filter((x): x is string => !!x);

export interface ResultadoAsignacion {
  asignado: boolean;
  idAsignacion?: string;
  motivos?: MotivoRechazo[];
  /** Avisos que no bloquean; la pantalla debe mostrarlos al confirmar. */
  avisos?: string[];
}

/**
 * Vista de SOLO LECTURA del docente para el panel de asignación (RN-09).
 *
 * El RUND no se escribe desde aquí: esto es lo que la decanatura ve para decidir.
 * Si `idGrupo` acompaña la consulta, `motivos` trae la evaluación en seco contra
 * ese grupo — los mismos motivos que bloquearían la asignación, sin guardarla.
 */
export interface DocenteConsulta {
  documento: string;
  nombre: string;
  escalafon: string | null;
  vinculacionDesde: string | null;
  /** Nulo = vinculación indefinida, no dato faltante (RN-10). */
  vinculacionHasta: string | null;
  horasPta: number;
  situacion: {
    descripcion: string | null;
    categoria: string | null;
    asignable: boolean;
    motivo: string | null;
    vigenteHasta: string | null;
    /** Aviso que no bloquea (sin situación en el RUND). */
    aviso: string | null;
  };
  /** Presente solo si se consultó con `idGrupo`. Todos los motivos, no el primero. */
  motivos?: MotivoRechazo[];
  /** true solo si no hay ningún motivo de bloqueo contra el grupo consultado. */
  asignableAlGrupo?: boolean;
  /** Impacto en horas que tendría esta asignación (factor RN-03). */
  horasImpacto?: number;
}

/**
 * Asignación de docente con BLOQUEO DURO — EFDS-1372.
 *
 * ⚠️ Bloqueo duro es duro: si alguna regla falla, NO se guarda. No es una
 * advertencia que el usuario pueda ignorar.
 *
 * Todas las comparaciones se hacen por identificador (`id_person`, `id_grupo`),
 * nunca por nombre: un no-match silencioso aquí permitiría la asignación que
 * debía rechazarse, que es el error caro.
 */
@Injectable()
export class AsignacionesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly contrato: ContratoClient,
    private readonly docencia: DocenciaService,
  ) {}

  /** Datos del docente, resueltos por documento a su identidad estable. */
  private async cargarDocente(documento: string, idGrupo?: string): Promise<DocenteCargado> {
    const filas = await this.consultarDocentes('p.num_identificacion = $1', [String(documento).trim()], idGrupo);
    if (!filas.length) {
      throw new NotFoundException(`No existe un docente con documento ${documento} en el RUND.`);
    }
    return filas[0];
  }

  /**
   * Docentes del RUND con lo que necesita el panel: identidad, vinculación, situación
   * y, para los candidatos (EFDS-2341), perfil y títulos. Una fila por persona: la
   * que vale para el periodo del grupo (`perfil-rund.ts`), aunque esté eliminada: quien llama decide.
   */
  private async consultarDocentes(filtro: string, params: unknown[], idGrupo?: string): Promise<DocenteCargado[]> {
    const filas = await this.dataSource.query(
      `SELECT DISTINCT ON (p.id_person)
              p.id_person                    AS id_docente,
              p.num_identificacion           AS documento,
              p.nom_largo                    AS nombre,
              d."perfilAcademico"            AS perfil,
              d."pregrado", d."especializacion", d."maestria", d."doctorado", d."posDoctorado" AS posdoctorado,
              d."escalafon"                  AS escalafon,
              d."horasAsignables"            AS horas_pta,
              d."tipoVinculacion"            AS vinculacion,
              COALESCE(NULLIF(BTRIM(d."dedicacionDisplay"), ''), d.dedicacion) AS dedicacion,
              d."fechaInicioVinculacion"     AS desde,
              d."fechaFinVinculacion"        AS hasta,
              d."situacionAdministrativa"    AS situacion,
              d."situacionCategoria"         AS categoria,
              d."periodoCarga"               AS periodo_rund,
              COALESCE(d."eliminadoRund", false) AS eliminado_rund,
              UPPER(COALESCE(d.estado, '')) = 'INACTIVO' AS inactivo_rund,
              per.codigo                     AS periodo_programado
         FROM academic_work_plan."Docente" d
         CROSS JOIN (SELECT ${sqlCodigoPeriodoDeGrupo(`$${params.length + 1}::uuid`)}::text AS codigo) per
         INNER JOIN auth.personas p ON p.id_person = d."personaId"
        WHERE ${filtro}
        ORDER BY p.id_person, ${sqlOrdenPerfilRund('d', 'per.codigo')}`,
      [...params, idGrupo ?? null],
    );
    const iso = (v: any) => (v ? new Date(v).toISOString().slice(0, 10) : null);
    return (filas ?? []).map((f: any) => ({
      idDocente: f.id_docente,
      documento: f.documento,
      nombre: f.nombre,
      perfil: f.perfil ?? null,
      titulos: {
        pregrado: f.pregrado ?? null,
        especializacion: f.especializacion ?? null,
        maestria: f.maestria ?? null,
        doctorado: f.doctorado ?? null,
        posdoctorado: f.posdoctorado ?? null,
      },
      escalafon: f.escalafon ?? null,
      horasPta: Number(f.horas_pta ?? 0),
      // El tope que se hace cumplir es el MISMO que ve el docente en su portal.
      tope: topeDeDocencia(f.vinculacion, f.horas_pta),
      vinculacion: f.vinculacion ?? null,
      dedicacion: f.dedicacion ?? null,
      vinculacionDesde: iso(f.desde),
      vinculacionHasta: iso(f.hasta),
      // Las llena el llamador con el clasificador del contrato.
      situacionAsignable: true,
      situacionMotivo: null,
      situacionRaw: f.situacion ?? null,
      categoriaRaw: f.categoria ?? null,
      periodoRund: f.periodo_rund ?? null,
      periodoProgramado: f.periodo_programado ?? null,
      eliminadoRund: f.eliminado_rund === true,
      inactivoRund: f.inactivo_rund === true,
    }));
  }

  /**
   * El grupo con TODAS sus franjas y las que se evalúan (`seleccion`). Sin selección,
   * se evalúan todas. Una franja pedida que no es del grupo se rechaza.
   */
  private async cargarGrupo(idGrupo: string, horasRequeridas: number, seleccion?: string[]): Promise<GrupoParaAsignar & {
    codigoAsignatura: string | null; todas: FranjaDelGrupo[]; seleccionadas: string[]; completo: boolean;
    horarioPorDefinir: boolean;
  }> {
    const filas = await this.dataSource.query(
      `SELECT g.id_grupo, g.fecha_inicio, g.fecha_fin, g.modalidad, pr.tipo AS tipo_programa, a.codigo AS codigo_asignatura
         FROM "academic-schedule".grupo g
         JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
         JOIN academic_work_plan.programa  pr ON pr.id = a.id_programa
        WHERE g.id_grupo = $1`,
      [idGrupo],
    );
    if (!filas?.length) throw new NotFoundException('El grupo no existe.');
    const g = filas[0];

    const filasFranja: any[] = await this.dataSource.query(
      `SELECT id_franja::text AS id_franja, dia_semana, hora_inicio, hora_fin, id_docente::text AS id_docente, estado
         FROM "academic-schedule".franja_horaria WHERE id_grupo = $1
        ORDER BY dia_semana, hora_inicio`,
      [idGrupo],
    );
    const todas: FranjaDelGrupo[] = filasFranja.map((f) => ({
      idFranja: f.id_franja, diaSemana: f.dia_semana, horaInicio: f.hora_inicio, horaFin: f.hora_fin,
      idDocente: f.id_docente ?? null, estado: f.estado ?? null,
    }));
    const pedidas = [...new Set((seleccion ?? []).map((x) => String(x).trim()).filter(Boolean))];
    const ajenas = pedidas.filter((id) => !todas.some((f) => f.idFranja === id));
    if (ajenas.length) throw new BadRequestException('Alguna de las franjas indicadas no es de este grupo.');
    const seleccionadas = pedidas.length ? pedidas : todas.map((f) => f.idFranja);
    const franjas = todas.filter((f) => seleccionadas.includes(f.idFranja));
    const iso = (v: any) => (v ? new Date(v).toISOString().slice(0, 10) : null);
    const ciclo = await cicloDelGrupo(this.dataSource, idGrupo);

    return {
      todas,
      seleccionadas,
      completo: seleccionadas.length === todas.length,
      // Virtual y sin franjas: se asigna sin horario; el docente lo define (063).
      horarioPorDefinir: esSinAula(g.modalidad) && todas.length === 0,
      idGrupo: g.id_grupo,
      cicloInicio: ciclo.cicloInicio,
      cicloFin: ciclo.cicloFin,
      tipoPrograma: g.tipo_programa ?? null,
      codigoAsignatura: g.codigo_asignatura ?? null,
      fechaInicio: iso(g.fecha_inicio),
      fechaFin: iso(g.fecha_fin),
      // Solo las franjas que se asignan cuentan para el cruce.
      franjas: franjas.map((f) => ({
        idFranja: f.idFranja,
        diaSemana: f.diaSemana,
        horaInicio: f.horaInicio,
        horaFin: f.horaFin,
      })),
      horasRequeridas,
    };
  }

  /**
   * Horas que le suma al docente dictar las franjas seleccionadas, con el cálculo único
   * (EFDS-2347: sesiones reales del ciclo × factor de vinculación), contando las
   * franjas seleccionadas como suyas y las demás con el docente que tengan.
   */
  private async horasDeLaSeleccion(
    grupo: { idGrupo: string; codigoAsignatura: string | null; seleccionadas: string[]; horarioPorDefinir?: boolean },
    docente: { idDocente: string; vinculacion: string | null },
    token: string | null,
  ): Promise<number> {
    if (!grupo.codigoAsignatura) return 0;
    const calculo = await this.docencia.calculoAsignatura(grupo.codigoAsignatura, docente.vinculacion, token);
    // Sin horario todavía (grupo virtual, 063): se reservan las horas del plan, que son
    // las que el docente tendrá que programar. Así el tope se valida desde la asignación.
    if (grupo.horarioPorDefinir) return Math.round(Number(calculo.horasImpacto ?? 0) * 10) / 10;
    const despues = (await this.docencia.franjasConSesiones([grupo.idGrupo]))
      .map((f) => (grupo.seleccionadas.includes(f.idFranja) ? { ...f, idDocente: docente.idDocente } : f));
    return this.docencia.horasEnGrupo(despues, docente.idDocente, calculo).horas;
  }

  /**
   * Franjas que el docente ya ocupa, en CUALQUIER programa o nivel (RN-07).
   *
   * Se consulta por `id_docente`, que es el mismo `id_person`: la comparación es
   * por identificador y no por nombre.
   */
  private async franjasOcupadas(idDocente: string): Promise<FranjaOcupada[]> {
    // Con su ciclo efectivo: lo que el docente tiene en otro periodo no lo ocupa en este.
    const franjas = await cargarFranjasCruceables(this.dataSource, 'f.id_docente = $1', [idDocente]);
    return franjas.map((f) => ({
      idFranja: f.idFranja,
      idGrupo: f.idGrupo as string,
      diaSemana: f.diaSemana,
      horaInicio: f.horaInicio,
      horaFin: f.horaFin,
      cicloInicio: f.cicloInicio,
      cicloFin: f.cicloFin,
    }));
  }

  /**
   * Horas ya comprometidas del docente, SIN el grupo que se evalúa — EFDS-2306.
   * Salen del registro único (la franja), con el cálculo único del contrato:
   * cuentan también las franjas tomadas en el portal, que antes no se veían.
   */
  private horasConsumidas(
    docente: { idDocente: string; vinculacion: string | null },
    idGrupoExcluir: string,
    token: string | null,
  ): Promise<number> {
    return this.docencia.total(docente.idDocente, docente.vinculacion, token, idGrupoExcluir);
  }

  /**
   * Consulta de SOLO LECTURA del docente para el panel (RN-09).
   *
   * La situación se resuelve en el servidor sobre el campo estructurado
   * `situacionCategoria`; el cliente nunca la envía. Con `idGrupo`, además evalúa
   * en seco las reglas de bloqueo y devuelve TODOS los motivos.
   */
  async consultarDocente(documento: string, idGrupo?: string, token?: string | null): Promise<DocenteConsulta> {
    const docente = await this.cargarDocente(documento, idGrupo);
    const grupo = idGrupo ? await this.cargarGrupo(idGrupo, 0) : null;
    const situacion = grupo
      ? resolverSituacionEnGrupo(docente.categoriaRaw, docente.situacionRaw, grupo)
      : resolverSituacion(docente.categoriaRaw, docente.situacionRaw);

    const rund = motivosDelRund(docente)[0]?.mensaje ?? null;
    const base: DocenteConsulta = {
      documento: String(documento).trim(),
      nombre: docente.nombre,
      escalafon: docente.escalafon,
      vinculacionDesde: docente.vinculacionDesde,
      vinculacionHasta: docente.vinculacionHasta,
      horasPta: docente.horasPta,
      situacion: {
        descripcion: docente.situacionRaw,
        categoria: situacion.categoria,
        asignable: situacion.asignable && !rund,
        motivo: rund ?? situacion.motivo,
        vigenteHasta: situacion.vigenteHasta,
        aviso: avisosDe(situacion.aviso, docente).join(' ') || null,
      },
    };

    if (!grupo) return base;

    docente.situacionAsignable = situacion.asignable;
    docente.situacionMotivo = situacion.motivo;
    const { motivos } = await this.evaluar(docente, grupo, token ?? null);

    return { ...base, motivos, asignableAlGrupo: motivos.length === 0, horasImpacto: grupo.horasRequeridas };
  }

  /**
   * Evaluación completa en seco: área (EFDS-2341) + bloqueo duro (EFDS-1372). Fija en
   * `grupo.horasRequeridas` el impacto real del contrato (RN-03), no un dato del cliente.
   */
  private async evaluar(
    docente: DocenteCargado,
    grupo: Awaited<ReturnType<AsignacionesService['cargarGrupo']>>,
    token: string | null,
    area?: Awaited<ReturnType<typeof areaDelGrupo>>,
  ): Promise<{ motivos: MotivoRechazo[]; consumidas: number; comprometidas: HorasComprometidas }> {
    grupo.horasRequeridas = await this.horasDeLaSeleccion(grupo, docente, token);
    const ocupadas = await this.franjasOcupadas(docente.idDocente);
    const consumidas = await this.horasConsumidas(docente, grupo.idGrupo, token);
    const comprometidas = await horasComprometidas(this.dataSource, docente.idDocente, docente.periodoProgramado);
    const motivos = [...motivosDelRund(docente),
      ...evaluarAsignacion(docente, grupo, ocupadas, consumidas, consumoComprometido(comprometidas))];
    const areaGrupo = area !== undefined ? area : await areaDelGrupo(this.dataSource, grupo.idGrupo);
    const nucleos = (await nucleosDeDocentes(this.dataSource, [docente.idDocente])).get(docente.idDocente) ?? [];
    const porArea = motivoDeArea(areaGrupo, nucleos);
    // El área va primero: es lo que decide si el docente siquiera es candidato.
    return { motivos: porArea ? [porArea, ...motivos] : motivos, consumidas, comprometidas };
  }

  /**
   * Asigna, o rechaza con TODOS los motivos.
   *
   * La situación administrativa se resuelve AQUÍ, sobre el campo estructurado del
   * RUND: el cliente no la envía. Confiar en una `asignable` del cliente sería un
   * bypass del bloqueo duro.
   */
  async asignar(dto: AsignarDocenteDto, token?: string | null): Promise<ResultadoAsignacion> {
    if (!dto?.idGrupo || !dto?.documento) {
      throw new BadRequestException('Debe indicar el grupo y el documento del docente.');
    }

    const docente = await this.cargarDocente(dto.documento, dto.idGrupo);
    if (dto.exigirConfirmacion) exigirDisponibilidad(docente, !!dto.disponibilidadConfirmadaPor);
    return this.conTopeDeDocentes([docente], dto.idGrupo, token, (tx) => tx.asignarCargado(dto, docente, token));
  }

  /**
   * Un docente a la vez, con la MISMA llave del Portal Docente (`tope-docente:<id_person>`):
   * dos asignaciones simultáneas del mismo docente —o una asignación y una toma en el portal—
   * se serializan, y la segunda calcula el acumulado con lo que la primera ya confirmó. Sin esto
   * las dos validaban el tope a la vez y entre ambas lo pasaban.
   *
   * EFDS-2515: el turno, la validación y la escritura van por la MISMA conexión (`tx` es este
   * servicio ligado a la transacción). Antes la validación pedía otra conexión con esta reservada, y
   * con tantas asignaciones simultáneas como conexiones tiene el pool ninguna avanzaba.
   */
  private async conTopeDeDocentes<T>(
    docentes: ReadonlyArray<Pick<DocenteCargado, 'idDocente' | 'vinculacion'>>,
    idGrupo: string,
    token: string | null | undefined,
    operacion: (tx: AsignacionesService) => Promise<T>,
  ): Promise<T> {
    for (const d of docentes) await this.docencia.precalentar(d.idDocente, d.vinculacion, token ?? null, idGrupo);
    return this.dataSource.transaction(async (m) => {
      await tomarTurnoDeDocentes(m, docentes.map((d) => d.idDocente), idGrupo);
      return operacion(this.ligadoA(m));
    });
  }

  /** Este servicio por la conexión de una transacción abierta (EFDS-2515). */
  ligadoA(m: EjecutorSql): AsignacionesService {
    return new AsignacionesService(dataSourceDe(m), this.contrato, this.docencia.en(m));
  }

  // ── QA-01 / QA-03 · los docentes que YA tiene el grupo, cuando cambian sus fechas o su horario ──

  /** Docentes del grupo: los de sus franjas y el de su asignación. */
  async docentesDelGrupo(idGrupo: string): Promise<string[]> {
    const filas: Array<{ id: string }> = await this.dataSource.query(
      `SELECT id_docente::text AS id FROM "academic-schedule".franja_horaria WHERE id_grupo = $1 AND id_docente IS NOT NULL
        UNION
       SELECT id_docente::text FROM "academic-schedule".asignacion_docente WHERE id_grupo = $1`, [idGrupo]);
    return filas.map((f) => f.id);
  }

  /** Horas del contrato que hará falta para evaluarlos, pedidas ANTES de abrir la transacción (EFDS-2515). */
  async precalentarDocentes(idGrupo: string, idsDocente: string[], token: string | null): Promise<void> {
    if (!idsDocente.length) return;
    for (const d of await this.consultarDocentes('p.id_person = ANY($1::uuid[])', [idsDocente], idGrupo)) {
      await this.docencia.precalentar(d.idDocente, d.vinculacion, token, idGrupo);
    }
  }

  /**
   * Las MISMAS reglas de la asignación (`evaluar`), aplicadas a los docentes que el grupo ya tiene y con
   * el grupo tal como está ahora. No escribe: quien cambia el grupo compara antes y después.
   */
  async evaluarDocentesDelGrupo(idGrupo: string, token: string | null): Promise<EvaluacionDocente[]> {
    const ids = await this.docentesDelGrupo(idGrupo);
    if (!ids.length) return [];
    const docentes = await this.consultarDocentes('p.id_person = ANY($1::uuid[])', [ids], idGrupo);
    const resultado: EvaluacionDocente[] = ids.filter((id) => !docentes.some((d) => d.idDocente === id)).map((idDocente) => ({
      idDocente, nombre: null, horas: 0,
      // Sin registro en el RUND no se puede afirmar que cumpla: se rechaza, como en la asignación.
      motivos: [{ regla: 'situacion_administrativa', tipo: 'SITUACION' as const, mensaje: 'El docente del grupo no tiene registro en el RUND: no se pudo verificar' }],
    }));
    const todas = (await this.cargarGrupo(idGrupo, 0)).todas;
    for (const docente of docentes) {
      const suyas = todas.filter((f) => f.idDocente === docente.idDocente).map((f) => f.idFranja);
      const grupo = await this.cargarGrupo(idGrupo, 0, suyas);
      const situacion = resolverSituacionEnGrupo(docente.categoriaRaw, docente.situacionRaw, grupo);
      docente.situacionAsignable = situacion.asignable;
      docente.situacionMotivo = situacion.motivo;
      const { motivos } = await this.evaluar(docente, grupo, token);
      resultado.push({ idDocente: docente.idDocente, nombre: docente.nombre ?? null, motivos, horas: grupo.horasRequeridas });
    }
    return resultado;
  }

  private async asignarCargado(dto: AsignarDocenteDto, docente: DocenteCargado, token?: string | null): Promise<ResultadoAsignacion> {
    const grupo = await this.cargarGrupo(dto.idGrupo, 0, dto.franjas);
    const situacion = resolverSituacionEnGrupo(docente.categoriaRaw, docente.situacionRaw, grupo);
    docente.situacionAsignable = situacion.asignable;
    docente.situacionMotivo = situacion.motivo;

    // Solo un grupo VIRTUAL se asigna sin horario (063); uno presencial sin franjas no tiene
    // nada que dictar todavía: se rechaza en vez de grabar una asignación de 0 horas.
    if (!grupo.todas.length && !grupo.horarioPorDefinir) {
      throw new BadRequestException(
        'El grupo no tiene franjas: defina su horario antes de asignar docente, o márquelo como virtual para que lo defina el docente.');
    }
    // Impacto real por el contrato (RN-03): el cliente no fija las horas — sería
    // un bypass del tope. Un `horasRequeridas` del DTO se ignora a propósito.
    // Fuera de su área no se asigna (decisión 6): el área es un motivo más del bloqueo.
    const { motivos } = await this.evaluar(docente, grupo, token ?? null);
    if (motivos.length > 0) {
      // Bloqueo duro: no se guarda nada.
      return { asignado: false, motivos };
    }
    const avisos = avisosDe(situacion.aviso, docente);

    // Solo algunas franjas (EFDS-2341): se escriben en la franja, que es el registro único.
    if (!grupo.completo) {
      const r = await this.dataSource.transaction(async (m) => {
        const hecha = await this.asignarFranjas(m, dto, docente.idDocente, grupo.seleccionadas);
        await registrarDisponibilidad(m, dto.idGrupo, docente.idDocente, dto.disponibilidadConfirmadaPor);
        return hecha;
      });
      return avisos.length ? { ...r, avisos } : r;
    }

    const insertar = (q: Pick<EntityManager, 'query'>) => q.query(
        `INSERT INTO "academic-schedule".asignacion_docente
           (id_grupo, id_docente, horas_asignadas, asignado_por, observaciones,
            disponibilidad_confirmada_por, disponibilidad_confirmada_en, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::text, CASE WHEN $6::text IS NULL THEN NULL ELSE NOW() END, NOW())
         ON CONFLICT (id_grupo) DO UPDATE
           SET id_docente = EXCLUDED.id_docente,
               horas_asignadas = EXCLUDED.horas_asignadas,
               asignado_por = EXCLUDED.asignado_por,
               observaciones = EXCLUDED.observaciones,
               disponibilidad_confirmada_por = EXCLUDED.disponibilidad_confirmada_por,
               disponibilidad_confirmada_en = EXCLUDED.disponibilidad_confirmada_en,
               estado = 'ASIGNADO',
               updated_at = NOW()
         RETURNING id_asignacion`,
        [dto.idGrupo, docente.idDocente, grupo.horasRequeridas, dto.asignadoPor ?? null, dto.observaciones ?? null, dto.disponibilidadConfirmadaPor ?? null],
      );
    // Flujo anterior: tal como estaba. Flujo nuevo (EFDS-2348): franjas y asignación en una transacción.
    const filas = tomaDeFranjasHabilitada()
      ? await insertar(this.dataSource)
      : await this.dataSource.transaction(async (m) => {
        await this.prepararFranjasParaAsignar(m, dto.idGrupo, docente.idDocente);
        return insertar(m);
      });
    await registrarDisponibilidad(this.dataSource, dto.idGrupo, docente.idDocente, dto.disponibilidadConfirmadaPor);

    return avisos.length
      ? { asignado: true, idAsignacion: filas[0].id_asignacion, avisos }
      : { asignado: true, idAsignacion: filas[0].id_asignacion };
  }

  /**
   * Asignación MÚLTIPLE (EFDS-2434): varios docentes, cada uno con sus franjas, en UNA operación
   * TODO O NADA. Se valida todo junto (las mismas reglas del bloqueo duro, sobre las franjas de
   * cada uno) y solo si nadie tiene motivos se escribe, en una sola transacción. Un 409 de la
   * concertación (franja ya aprobada o en curso) también revierte todo.
   */
  async asignarMultiple(
    dto: {
      idGrupo: string; asignadoPor?: string | null; observaciones?: string | null;
      asignaciones: Array<{ documento: string; franjas: string[]; disponibilidadConfirmada?: boolean }>;
      exigirConfirmacion?: boolean;
    },
    token?: string | null,
  ): Promise<{ asignado: true; resultados: Array<{ documento: string; franjas: string[]; avisos: string[] }> }
    | { asignado: false; errores: Array<{ documento: string; nombre: string | null; motivos: MotivoRechazo[] }> }> {
    if (!dto?.idGrupo) throw new BadRequestException('Debe indicar el grupo.');
    if (!Array.isArray(dto.asignaciones) || dto.asignaciones.length === 0) {
      throw new BadRequestException('Debe indicar al menos un docente con sus franjas.');
    }
    const pares = new Map<string, string[]>();
    const usadas = new Set<string>();
    for (const a of dto.asignaciones) {
      const documento = String(a?.documento ?? '').trim();
      const franjas = [...new Set((Array.isArray(a?.franjas) ? a.franjas : []).map((x) => String(x).trim()).filter(Boolean))];
      if (!documento) throw new BadRequestException('Cada asignación debe indicar el documento del docente.');
      if (!franjas.length) throw new BadRequestException(`El docente ${documento} no tiene franjas asignadas.`);
      for (const f of franjas) {
        if (usadas.has(f)) throw new BadRequestException('Una franja no puede asignarse a dos docentes en la misma operación.');
        usadas.add(f);
      }
      pares.set(documento, [...(pares.get(documento) ?? []), ...franjas]);
    }

    const confirmados = new Set(dto.asignaciones.filter((a) => a.disponibilidadConfirmada === true).map((a) => String(a.documento).trim()));
    const docentes = new Map<string, DocenteCargado>();
    for (const documento of pares.keys()) docentes.set(documento, await this.cargarDocente(documento, dto.idGrupo)); // 404: nada se escribió
    if (dto.exigirConfirmacion) for (const [documento, d] of docentes) exigirDisponibilidad(d, confirmados.has(documento));
    return this.conTopeDeDocentes([...docentes.values()], dto.idGrupo, token, (tx) => tx.asignarMultipleCargado(dto, pares, docentes, confirmados, token));
  }

  private async asignarMultipleCargado(
    dto: { idGrupo: string; asignadoPor?: string | null; observaciones?: string | null },
    pares: Map<string, string[]>,
    docentes: Map<string, DocenteCargado>,
    confirmados: ReadonlySet<string>,
    token?: string | null,
  ): Promise<{ asignado: true; resultados: Array<{ documento: string; franjas: string[]; avisos: string[] }> }
    | { asignado: false; errores: Array<{ documento: string; nombre: string | null; motivos: MotivoRechazo[] }> }> {
    const errores: Array<{ documento: string; nombre: string | null; motivos: MotivoRechazo[] }> = [];
    const aplicar: Array<{ idDocente: string; documento: string; franjas: string[]; avisos: string[] }> = [];
    for (const [documento, franjas] of pares) {
      const docente = docentes.get(documento)!;
      const grupo = await this.cargarGrupo(dto.idGrupo, 0, franjas); // 400 si alguna franja no es del grupo
      const situacion = resolverSituacionEnGrupo(docente.categoriaRaw, docente.situacionRaw, grupo);
      docente.situacionAsignable = situacion.asignable;
      docente.situacionMotivo = situacion.motivo;

      if (!grupo.todas.length) {
        throw new BadRequestException('El grupo no tiene franjas: defina su horario antes de asignar docentes.');
      }
      const { motivos } = await this.evaluar(docente, grupo, token ?? null);
      if (motivos.length) errores.push({ documento, nombre: docente.nombre ?? null, motivos });
      else aplicar.push({ idDocente: docente.idDocente, documento, franjas, avisos: avisosDe(situacion.aviso, docente) });
    }
    // Un solo bloqueo basta para no guardar NADA.
    if (errores.length) return { asignado: false, errores };

    await this.dataSource.transaction(async (m) => {
      for (const a of aplicar) {
        await this.asignarFranjas(m, { idGrupo: dto.idGrupo, documento: a.documento, asignadoPor: dto.asignadoPor ?? undefined, observaciones: dto.observaciones ?? null }, a.idDocente, a.franjas);
        await registrarDisponibilidad(m, dto.idGrupo, a.idDocente, confirmados.has(a.documento) ? dto.asignadoPor : null);
      }
    });
    return { asignado: true, resultados: aplicar.map((a) => ({ documento: a.documento, franjas: a.franjas, avisos: a.avisos })) };
  }

  /**
   * Asignación de ALGUNAS franjas del grupo (EFDS-2341): un docente por franja. Se
   * escribe en la franja (registro único) y `asignacion_docente`, que es «el docente
   * del grupo», queda solo si todas las franjas tienen el mismo docente; si el grupo
   * queda repartido, se retira (su trigger pondría un solo docente en todas).
   * Lo APROBADO de otro docente no se toca, igual que en la asignación completa.
   */
  private async asignarFranjas(m: EntityManager, dto: AsignarDocenteDto, idDocente: string, idsFranja: string[]): Promise<ResultadoAsignacion> {
    await m.query(`SELECT 1 FROM "academic-schedule".grupo WHERE id_grupo = $1 FOR UPDATE`, [dto.idGrupo]);
    await exigirFueraDeConcertacion(m, idsFranja);
    const aprobadas = await m.query(
      `SELECT 1 FROM "academic-schedule".franja_horaria
        WHERE id_franja = ANY($1::uuid[]) AND estado = 'APROBADA' AND id_docente IS DISTINCT FROM $2::uuid LIMIT 1`,
      [idsFranja, idDocente],
    );
    if (aprobadas.length) {
      throw new ConflictException(
        'Alguna de las franjas tiene docencia aprobada en la concertación de otro docente: devuélvala antes de reasignarla.');
    }
    // Flujo nuevo: con docente y pendiente de concertación (TOMADA), como la asignación completa.
    const estado = tomaDeFranjasHabilitada()
      ? 'estado'
      : `CASE WHEN estado IN ('PROGRAMADO', 'PUBLICADA', 'DEVUELTA', 'TOMADA') THEN 'TOMADA' ELSE estado END`;
    await m.query(
      `UPDATE "academic-schedule".franja_horaria
          SET id_docente = $3::uuid, estado = ${estado}, updated_at = NOW()
        WHERE id_grupo = $1 AND id_franja = ANY($2::uuid[])`,
      [dto.idGrupo, idsFranja, idDocente],
    );
    const docentes: Array<{ id_docente: string | null }> = await m.query(
      `SELECT DISTINCT id_docente::text AS id_docente FROM "academic-schedule".franja_horaria WHERE id_grupo = $1`,
      [dto.idGrupo],
    );
    if (docentes.length === 1 && docentes[0].id_docente === idDocente) {
      // Quedó todo el grupo con este docente: es su asignación completa.
      const filas = await m.query(
        `INSERT INTO "academic-schedule".asignacion_docente (id_grupo, id_docente, asignado_por, observaciones, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (id_grupo) DO UPDATE SET id_docente = EXCLUDED.id_docente, asignado_por = EXCLUDED.asignado_por,
           observaciones = EXCLUDED.observaciones, estado = 'ASIGNADO', updated_at = NOW()
         RETURNING id_asignacion`,
        [dto.idGrupo, idDocente, dto.asignadoPor ?? null, dto.observaciones ?? null],
      );
      return { asignado: true, idAsignacion: filas[0].id_asignacion };
    }
    await m.query(`DELETE FROM "academic-schedule".asignacion_docente WHERE id_grupo = $1`, [dto.idGrupo]);
    return { asignado: true };
  }

  /**
   * Candidatos para las franjas de un grupo — EFDS-2341 (HU EFDS-2371).
   *
   * Solo aparecen docentes cuyo núcleo es del área de la asignatura: nadie fuera de su
   * área, sin excepción ni asignación forzada. Si no hay ninguno, la respuesta lo dice.
   * Para cada uno se evalúan en seco las MISMAS reglas que la asignación, sobre las
   * franjas pedidas (o todas). El sugerido es el apto (sin bloqueos ni cruce) con
   * menos horas programadas; empate, por cédula. Se explica por qué.
   */
  async candidatos(idGrupo: string, franjas: string[] | undefined, token: string | null): Promise<ResultadoCandidatos> {
    const grupo = await this.cargarGrupo(idGrupo, 0, franjas);
    const area = await areaDelGrupo(this.dataSource, idGrupo);
    const ocupantes = [...new Set(grupo.todas.map((f) => f.idDocente).filter((x): x is string => !!x))];
    const nombres = new Map<string, string>(
      ocupantes.length
        ? (await this.dataSource.query(
          `SELECT id_person::text AS id, nom_largo FROM auth.personas WHERE id_person = ANY($1::uuid[])`, [ocupantes],
        )).map((p: any) => [p.id, p.nom_largo])
        : [],
    );
    const base: ResultadoCandidatos = {
      grupo: idGrupo,
      horarioPorDefinir: grupo.horarioPorDefinir,
      franjas: grupo.todas.filter((f) => grupo.seleccionadas.includes(f.idFranja)).map((f) => ({
        idFranja: f.idFranja, diaSemana: f.diaSemana, horaInicio: String(f.horaInicio).slice(0, 5),
        horaFin: String(f.horaFin).slice(0, 5), docenteActual: f.idDocente ? nombres.get(f.idDocente) ?? null : null,
      })),
      area: area ? { codigo: area.codigo, nombre: area.nombre, nucleoAsignatura: area.nucleoAsignatura } : null,
      candidatos: [],
      sugerido: null,
      resumen: { total: 0, asignables: 0, bloqueados: 0 },
      aviso: null,
      bloqueoTotal: null,
      mensaje: null,
    };
    if (!area) {
      return { ...base, mensaje: 'La asignatura no tiene área de formación: no hay docentes aptos hasta que se le asigne una en el catálogo.' };
    }

    const ids = await docentesDelArea(this.dataSource, area.idArea);
    // El núcleo del docente se conserva al eliminarlo del RUND: aquí se descarta (QA-13).
    const docentes = (ids.length ? await this.consultarDocentes('p.id_person = ANY($1::uuid[])', [ids], idGrupo) : [])
      .filter((d) => !d.eliminadoRund);
    if (!docentes.length) {
      return { ...base, mensaje: `Ningún docente tiene núcleo temático en el área «${area.nombre}».` };
    }
    const nucleos = await nucleosDeDocentes(this.dataSource, docentes.map((d) => d.idDocente));

    const confirmaciones = new Map<string, { por: string | null; en: string }>((await this.dataSource.query(
      `SELECT cd.id_docente::text AS id, p.nom_largo AS por, cd.confirmada_en AS en
         FROM "academic-schedule".confirmacion_disponibilidad cd
         LEFT JOIN auth."user" u ON u.id_user::text = cd.confirmada_por
         LEFT JOIN auth.personas p ON p.id_person = u.id_person
        WHERE cd.id_grupo = $1`, [idGrupo])).map((x: any) => [x.id, { por: x.por ?? null, en: new Date(x.en).toISOString() }]));

    const candidatos: Candidato[] = [];
    for (const docente of docentes) {
      const situacion = resolverSituacionEnGrupo(docente.categoriaRaw, docente.situacionRaw, grupo);
      docente.situacionAsignable = situacion.asignable;
      docente.situacionMotivo = situacion.motivo;
      const evaluado = { ...grupo };
      const { motivos, consumidas, comprometidas } = await this.evaluar(docente, evaluado, token, area);
      const tope = docente.tope ?? docente.horasPta;
      const propios = nucleos.get(docente.idDocente) ?? [];
      candidatos.push({
        documento: docente.documento,
        nombre: docente.nombre,
        vinculacion: docente.vinculacion,
        perfil: docente.perfil,
        titulos: docente.titulos,
        nucleos: propios.map((n) => ({ area: n.nombre, origen: n.origen, texto: n.texto })),
        origenArea: propios.find((n) => n.idArea === area.idArea)?.origen ?? 'rund',
        escalafon: docente.escalafon,
        dedicacion: docente.dedicacion,
        pensionado: null,
        catedra: categoriaVinculacion(docente.vinculacion) === 'CATEDRA',
        disponibilidadConfirmada: confirmaciones.get(docente.idDocente) ?? null,
        horasProgramadas: consumidas,
        horasComprometidas: comprometidas,
        horasDisponibles: tope > 0 ? Math.round((tope - consumidas - consumoComprometido(comprometidas)) * 10) / 10 : null,
        horasImpacto: evaluado.horasRequeridas,
        tope,
        cruce: motivos.some((x) => x.regla === 'RN-07'),
        motivos,
        avisos: avisosDe(situacion.aviso, docente),
        asignable: motivos.length === 0,
      });
    }

    const porCedula = (a: Candidato, b: Candidato) => a.documento.localeCompare(b.documento, 'es', { numeric: true });
    candidatos.sort((a, b) => Number(b.asignable) - Number(a.asignable) || a.horasProgramadas - b.horasProgramadas || porCedula(a, b));
    const aptos = candidatos.filter((c) => c.asignable);
    const resumen = { total: candidatos.length, asignables: aptos.length, bloqueados: candidatos.length - aptos.length };
    if (!aptos.length) {
      // EFDS-2434: la lista se entrega completa; el texto es un AVISO, no un `mensaje` que oculte los docentes.
      // EFDS-2449: y la alerta redactada aquí, para que sea igual en cualquier pantalla.
      const alerta = bloqueoTotal(candidatos, area.nombre)!;
      return {
        ...base, candidatos, resumen,
        bloqueoTotal: alerta,
        aviso: `${alerta.titulo} ${alerta.accion}`,
      };
    }

    const elegido = aptos[0];
    const empatados = aptos.filter((c) => c.horasProgramadas === elegido.horasProgramadas).length - 1;
    const texto = elegido.nucleos.find((n) => n.area === area.nombre && n.origen === elegido.origenArea)?.texto;
    const razones = [
      `Es del área «${area.nombre}» por su núcleo ${elegido.origenArea === 'rund' ? 'del RUND' : 'de puente (asignaturas que ya dicta)'}${texto ? `: «${texto}»` : ''}.`,
      grupo.horarioPorDefinir
        ? `Tiene ${elegido.horasProgramadas} h programadas${aptos.length > 1 ? ', la menor entre los aptos' : ''}; se le reservan ${elegido.horasImpacto} h del plan hasta que defina el horario (tope ${elegido.tope} h).`
        : `Tiene ${elegido.horasProgramadas} h programadas${aptos.length > 1 ? ', la menor entre los aptos' : ''}; dictar estas franjas le suma ${elegido.horasImpacto} h (tope ${elegido.tope} h).`,
      grupo.horarioPorDefinir
        ? 'El grupo es virtual y aún no tiene horario: el docente lo define en «Mi programación», con la validación de cruces.'
        : 'No tiene cruce de horario con las franjas pedidas.',
      'No tiene bloqueos de situación administrativa, vinculación, escalafón ni tope (EFDS-1372).',
    ];
    if (empatados > 0) razones.push(`Empata en horas con ${empatados} docente(s) apto(s); se desempata por cédula.`);
    return { ...base, candidatos, resumen, sugerido: { documento: elegido.documento, nombre: elegido.nombre, razones } };
  }

  /**
   * Flujo nuevo (EFDS-2348): el docente no toma, se le asigna. Antes de grabar la
   * asignación (cuyo trigger pone el docente en las franjas del grupo), las franjas
   * pasan a TOMADA —«con docente, pendiente de concertación»—: así el portal se las
   * muestra y la concertación las envía igual que antes. Va en la misma transacción.
   *
   * ⚠️ Lo APROBADO no se toca: si el grupo ya tiene franjas aprobadas en la
   * concertación de OTRO docente, reasignarlo cambiaría docencia aprobada (y su PTA).
   * Hay que devolver la concertación primero.
   */
  private async prepararFranjasParaAsignar(m: EntityManager, idGrupo: string, idDocente: string): Promise<void> {
    await m.query(`SELECT 1 FROM "academic-schedule".grupo WHERE id_grupo = $1 FOR UPDATE`, [idGrupo]);
    await exigirFueraDeConcertacion(m, await franjasDelGrupo(m, idGrupo));
    const aprobadas = await m.query(
      `SELECT 1 FROM "academic-schedule".franja_horaria
        WHERE id_grupo = $1 AND estado = 'APROBADA' AND id_docente IS DISTINCT FROM $2::uuid LIMIT 1`,
      [idGrupo, idDocente],
    );
    if (aprobadas.length) {
      throw new ConflictException(
        'El grupo ya tiene docencia aprobada en la concertación de otro docente: devuélvala antes de reasignarlo.');
    }
    await m.query(
      `UPDATE "academic-schedule".franja_horaria
          SET estado = 'TOMADA', comentario_jefatura = NULL, updated_at = NOW()
        WHERE id_grupo = $1 AND estado IN ('PROGRAMADO', 'PUBLICADA', 'DEVUELTA', 'TOMADA')`,
      [idGrupo],
    );
  }

  /** Retira la asignación del grupo y libera sus franjas. */
  async retirar(idGrupo: string): Promise<{ retirado: boolean }> {
    if (!tomaDeFranjasHabilitada()) return this.retirarAsignada(idGrupo);
    const r = await this.dataSource.query(
      `DELETE FROM "academic-schedule".asignacion_docente WHERE id_grupo = $1 RETURNING id_asignacion`,
      [idGrupo],
    );
    if (r?.length) {
      // Liberar el bloqueo: las franjas dejan de contar contra ese docente.
      await this.dataSource.query(
        `UPDATE "academic-schedule".franja_horaria SET id_docente = NULL WHERE id_grupo = $1`,
        [idGrupo],
      );
    }
    return { retirado: (r?.length ?? 0) > 0 };
  }

  /**
   * Retiro en el flujo nuevo: las franjas vuelven a PROGRAMADO sin docente, para
   * asignarlas a otro. Lo APROBADO en la concertación no se retira desde aquí.
   */
  private async retirarAsignada(idGrupo: string): Promise<{ retirado: boolean }> {
    return this.dataSource.transaction(async (m) => {
      await m.query(`SELECT 1 FROM "academic-schedule".grupo WHERE id_grupo = $1 FOR UPDATE`, [idGrupo]);
      await exigirFueraDeConcertacion(m, await franjasDelGrupo(m, idGrupo));
      const aprobadas = await m.query(
        `SELECT 1 FROM "academic-schedule".franja_horaria WHERE id_grupo = $1 AND estado = 'APROBADA' LIMIT 1`, [idGrupo]);
      if (aprobadas.length) {
        throw new ConflictException(
          'El grupo tiene docencia aprobada en la concertación: devuélvala antes de retirar al docente.');
      }
      const r = await m.query(
        `DELETE FROM "academic-schedule".asignacion_docente WHERE id_grupo = $1 RETURNING id_asignacion`, [idGrupo]);
      await m.query(
        `UPDATE "academic-schedule".franja_horaria
            SET id_docente = NULL, estado = 'PROGRAMADO', comentario_jefatura = NULL, updated_at = NOW()
          WHERE id_grupo = $1 AND estado IN ('TOMADA', 'DEVUELTA')`, [idGrupo]);
      return { retirado: (r?.length ?? 0) > 0 };
    });
  }
}

/** EFDS-1376 (AC-03): a un docente de cátedra se le contacta antes de asignarlo. */
function exigirDisponibilidad(docente: Pick<DocenteCargado, 'nombre' | 'vinculacion'>, confirmada: boolean): void {
  if (confirmada || categoriaVinculacion(docente.vinculacion) !== 'CATEDRA') return;
  throw new BadRequestException(
    `${docente.nombre} es docente de cátedra: confirme que la decanatura lo contactó y que está disponible antes de asignarlo.`);
}

/** Deja el registro de quién confirmó y cuándo, por grupo y docente (también si el grupo queda repartido). */
async function registrarDisponibilidad(q: Pick<EntityManager, 'query'>, idGrupo: string, idDocente: string, por?: string | null): Promise<void> {
  if (!por) return;
  await q.query(
    `INSERT INTO "academic-schedule".confirmacion_disponibilidad (id_grupo, id_docente, confirmada_por)
     VALUES ($1, $2, $3)
     ON CONFLICT (id_grupo, id_docente) DO UPDATE SET confirmada_por = EXCLUDED.confirmada_por, confirmada_en = NOW()`,
    [idGrupo, idDocente, por]);
}

const franjasDelGrupo = async (m: Pick<EntityManager, 'query'>, idGrupo: string): Promise<string[]> =>
  (await m.query(`SELECT id_franja::text AS id FROM "academic-schedule".franja_horaria WHERE id_grupo = $1`, [idGrupo]))
    .map((f: any) => f.id);

/**
 * EFDS-2374: mientras la concertación está en revisión, aprobada por dentro o por
 * aceptar, sus franjas no se reasignan ni se retiran: hay que devolverla primero.
 * En DEVUELTA o NOVEDAD el programador las cambia como quiera.
 */
async function exigirFueraDeConcertacion(m: Pick<EntityManager, 'query'>, idsFranja: string[]): Promise<void> {
  if (!idsFranja.length) return;
  const enCurso = await m.query(
    `SELECT c.estado FROM "academic-schedule".concertacion_docencia c, jsonb_array_elements(c.franjas) e
      WHERE c.estado = ANY($2::text[]) AND e->>'idFranja' = ANY($1::text[]) LIMIT 1`,
    [idsFranja, ESTADOS_EN_CURSO]);
  if (enCurso.length) {
    throw new ConflictException(
      `La programación de este docente está ${estadoEnPalabras(enCurso[0].estado)}. ${comoLiberarla(enCurso[0].estado)}`);
  }
}
