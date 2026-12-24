import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { categoriaVinculacion } from './situacion-docente.js';
import { TOPE_CATEDRA, topeDeDocencia } from './tope.js';
import { sqlCodigoPeriodoDeGrupo, sqlOrdenPerfilRund } from './perfil-rund.js';
import { DocenciaService } from '../docencia/docencia.service.js';
import {
  SIN_COMPROMETER, consumoComprometido, horasComprometidasPorPeriodo, type HorasComprometidas,
} from './horas-comprometidas.js';

/**
 * Acumulado de horas del docente frente a su tope — RN-04, RN-05, RN-06 (EFDS-1373).
 *
 * ⚠️ LA OFERTA ES UNA DIMENSIÓN DESDE EL DISEÑO. El acumulado se agrupa por
 * periodo (de plataforma o legado, EFDS-2328) y por tipo de oferta.
 * Hoy suele haber una sola, pero EFDS-1375 acumula por semestre entre las cinco;
 * atar el acumulado a una sola oferta obligaría a rehacer esto. Por eso el
 * desglose por oferta se calcula aunque exista una.
 *
 * ⚠️ TRANSVERSAL (RN-04). El acumulado suma TODAS las asignaciones del docente,
 * de cualquier programa y territorial; no se filtra por programa. El tope del
 * catedrático (304 h) es sobre ese total, no por programa.
 *
 * ⚠️ RN-06. Las horas de investigación y extensión aprobadas en el PTA del periodo también
 * consumen el tope, sin prorrateo (`horas-comprometidas.ts`). Van aparte de la docencia.
 */

/** Tope transversal del catedrático, RN-04 (horas): vive en tope.ts, compartido. */
export { TOPE_CATEDRA };

export interface ConsumoPorOferta {
  idPeriodo: string | null;
  periodo: string | null;
  /** Oferta dentro del periodo de plataforma (EFDS-2328); null en periodos legado. */
  tipoOferta: string | null;
  horas: number;
}

/**
 * Consumo de UN periodo frente al tope (EFDS-1375). Es la cifra que valida el servidor:
 * las ofertas regular y virtual del mismo periodo suman juntas, y cada periodo
 * (semestre o interperiodo) tiene su propio tope.
 */
export interface ConsumoPorPeriodo {
  idPeriodo: string | null;
  periodo: string | null;
  /** Lo que consume el tope: la docencia de sus ofertas más la investigación y extensión aprobadas. */
  horas: number;
  /** Solo la docencia (suma de las ofertas). */
  docencia: number;
  /** Investigación y extensión del PTA de ese periodo (EFDS-1373). */
  comprometidas: HorasComprometidas;
  tope: number;
  /** Cuánto queda en ESE periodo. Negativo = excedido. */
  disponible: number;
  excedido: boolean;
  /** Las ofertas que componen el periodo, con sus horas. */
  ofertas: ConsumoPorOferta[];
}

/**
 * Agrupa el desglose por oferta en periodos, con la MISMA clave con que el servidor valida
 * el tope (`COALESCE(id_periodo_academico, id_periodo)`, ver DocenciaService.total). Ordenado
 * por código de periodo.
 */
export function consumoPorPeriodo(
  porOferta: readonly ConsumoPorOferta[], topeGeneral: number, topes: ReadonlyMap<string, number> = new Map(),
  comprometidas: ReadonlyMap<string, HorasComprometidas> = new Map(),
  /** Periodos sin docencia todavía, pero con horas de investigación o extensión que ya consumen. */
  sinDocencia: ReadonlyArray<{ idPeriodo: string; periodo: string }> = [],
): ConsumoPorPeriodo[] {
  const porId = new Map<string, ConsumoPorPeriodo>();
  const delPeriodo = (idPeriodo: string | null, periodo: string | null): ConsumoPorPeriodo => {
    const previo = porId.get(idPeriodo ?? '');
    if (previo) return previo;
    // Cada periodo con el tope de SU registro del RUND (QA-16).
    const tope = topes.get(periodo ?? '') ?? topeGeneral;
    const nuevo: ConsumoPorPeriodo = {
      idPeriodo, periodo, horas: 0, docencia: 0, tope, disponible: tope, excedido: false, ofertas: [],
      comprometidas: comprometidas.get(periodo ?? '') ?? SIN_COMPROMETER,
    };
    porId.set(idPeriodo ?? '', nuevo);
    return nuevo;
  };
  for (const o of porOferta) {
    const actual = delPeriodo(o.idPeriodo, o.periodo);
    actual.docencia = Math.round((actual.docencia + Number(o.horas)) * 10) / 10;
    actual.ofertas.push(o);
  }
  for (const p of sinDocencia) delPeriodo(p.idPeriodo, p.periodo);
  for (const p of porId.values()) {
    p.horas = Math.round((p.docencia + consumoComprometido(p.comprometidas)) * 10) / 10;
    p.disponible = Math.round((p.tope - p.horas) * 10) / 10;
    p.excedido = p.horas > p.tope;
  }
  return [...porId.values()].sort((a, b) => String(a.periodo ?? '').localeCompare(String(b.periodo ?? '')));
}

export interface AcumuladoDocente {
  documento: string;
  nombre: string;
  categoriaVinculacion: string;
  /** Tope de docencia: 304 para cátedra (RN-04), `horasAsignables` en otro caso. */
  tope: number;
  /** Horas de investigación y extensión aprobadas (RN-06) en los periodos de `porPeriodo`. */
  horasInvestigacion: number;
  /**
   * Suma de la DOCENCIA de todas las asignaciones vigentes (todos los periodos, o solo el del grupo si se pidió
   * con `?grupo=`). Desde EFDS-1375 el tope es POR PERIODO: para comparar con el tope use
   * `porPeriodo`, no este total.
   */
  totalAsignado: number;
  /** `tope - totalAsignado - horasInvestigacion`. Solo es el disponible real cuando la respuesta es de un periodo. */
  disponible: number;
  /** Consumo por periodo frente al tope: lo que valida el servidor (EFDS-1375). */
  porPeriodo: ConsumoPorPeriodo[];
  /** Desglose por oferta académica (periodo). La dimensión de EFDS-1375. */
  porOferta: ConsumoPorOferta[];
}

@Injectable()
export class AcumuladoService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly docencia: DocenciaService,
  ) {}

  /** Tope del docente en cada periodo, con el registro del RUND que vale en ese periodo (QA-16). */
  private async topesPorPeriodo(idDocente: string, periodos: Array<string | null>): Promise<Map<string, number>> {
    const codigos = [...new Set(periodos.filter((x): x is string => !!x))];
    if (!codigos.length) return new Map();
    const filas: any[] = await this.dataSource.query(
      `SELECT DISTINCT ON (per.codigo) per.codigo, d."tipoVinculacion" AS vinculacion, d."horasAsignables" AS horas
         FROM unnest($2::text[]) AS per(codigo)
         JOIN academic_work_plan."Docente" d ON d."personaId" = $1
        ORDER BY per.codigo, ${sqlOrdenPerfilRund('d', 'per.codigo')}`,
      [idDocente, codigos]);
    return new Map((filas ?? []).map((f) => [f.codigo, topeDeDocencia(f.vinculacion, f.horas)]));
  }

  /**
   * `token` se reenvía al contrato PROG↔PTA, que calcula las horas de cada
   * asignatura (cálculo único). Sin él, el contrato responde 401 y esto falla
   * cerrado (503): no se inventa un acumulado.
   */
  async consumo(documento: string, token: string | null, idGrupo?: string): Promise<AcumuladoDocente> {
    const limpio = String(documento ?? '').trim();
    const docFilas = await this.dataSource.query(
      `SELECT p.id_person             AS id_docente,
              p.nom_largo             AS nombre,
              d."tipoVinculacion"     AS vinculacion,
              d."horasAsignables"     AS horas_asignables,
              per.codigo              AS periodo_grupo
         FROM academic_work_plan."Docente" d
         INNER JOIN auth.personas p ON p.id_person = d."personaId"
        CROSS JOIN (SELECT ${sqlCodigoPeriodoDeGrupo('$2::uuid')}::text AS codigo) per
        WHERE p.num_identificacion = $1
        ORDER BY ${sqlOrdenPerfilRund('d', 'per.codigo')}
        LIMIT 1`,
      [limpio, idGrupo ?? null],
    );
    if (!docFilas?.length) {
      throw new NotFoundException(`No existe un docente con documento ${limpio} en el RUND.`);
    }
    const drow = docFilas[0];
    const categoria = categoriaVinculacion(drow.vinculacion);

    // Tope: el catedrático tiene 304 h transversales (RN-04); los demás, su plan.
    const horasAsignables = Number(drow.horas_asignables ?? 0);
    const tope = topeDeDocencia(drow.vinculacion, horasAsignables);

    // EFDS-2306: la docencia sale de la FRANJA (registro único), con las horas
    // del cálculo único del contrato y el reparto por días entre docentes. Antes
    // se sumaba asignacion_docente y lo tomado en el portal no contaba.
    const periodo = idGrupo ? await this.docencia.periodoDeAsignacion(idGrupo) : undefined;
    const grupos = idGrupo
      ? await this.docencia.porGrupo(drow.id_docente, drow.vinculacion ?? null, token, undefined, undefined, periodo)
      : await this.docencia.porGrupo(drow.id_docente, drow.vinculacion ?? null, token);

    // Consumo por oferta (periodo y tipo de oferta). Es la dimensión de EFDS-1375.
    const porClave = new Map<string, ConsumoPorOferta>();
    for (const g of grupos) {
      const clave = `${g.idPeriodo ?? ''}|${g.tipoOferta ?? ''}`;
      const actual = porClave.get(clave)
        ?? { idPeriodo: g.idPeriodo, periodo: g.periodo, tipoOferta: g.tipoOferta, horas: 0 };
      actual.horas = Math.round((actual.horas + g.horas) * 10) / 10;
      porClave.set(clave, actual);
    }
    const porOferta = [...porClave.values()]
      .sort((a, b) => String(a.periodo ?? '').localeCompare(String(b.periodo ?? '')));

    const comprometidas = await horasComprometidasPorPeriodo(this.dataSource, drow.id_docente, idGrupo ? drow.periodo_grupo : null);
    const conConsumo = [...comprometidas].filter(([codigo, h]) => consumoComprometido(h) > 0 && !porOferta.some((o) => o.periodo === codigo));
    const sinDocencia: Array<{ idPeriodo: string; periodo: string }> = conConsumo.length
      ? await this.dataSource.query(
        `SELECT id::text AS "idPeriodo", codigo AS periodo FROM academic_work_plan.periodo_academico
          WHERE codigo = ANY($1::text[]) AND estado <> 'cerrado'`, [conConsumo.map(([codigo]) => codigo)])
      : [];
    const topes = await this.topesPorPeriodo(drow.id_docente, [...porOferta, ...sinDocencia].map((o) => o.periodo));
    const porPeriodo = consumoPorPeriodo(porOferta, tope, topes, comprometidas, sinDocencia);
    const horasInvestigacion = Math.round(porPeriodo.reduce((s, p) => s + consumoComprometido(p.comprometidas), 0) * 10) / 10;
    const totalAsignado = Math.round(porOferta.reduce((s, o) => s + Number(o.horas), 0) * 10) / 10;

    return {
      documento: limpio,
      nombre: drow.nombre,
      categoriaVinculacion: categoria,
      tope,
      horasInvestigacion,
      totalAsignado,
      disponible: Math.round((tope - totalAsignado - horasInvestigacion) * 10) / 10,
      porPeriodo,
      porOferta,
    };
  }
}
