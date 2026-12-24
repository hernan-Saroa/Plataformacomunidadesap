import type { EjecutorSql } from '../horarios/choque.js';

/**
 * Horas de investigación y extensión del docente en un periodo — RN-06 (EFDS-1373).
 *
 * De dónde salen: del PTA del docente EN ESE PERIODO (`PlanTrabajoAcademico`), que es donde se
 * registran y donde las deciden las Subdirecciones. La columna `investigacion` del RUND es un
 * texto (nombre del grupo o proyecto), no horas.
 *
 * Qué consume: solo lo APROBADO por el componente (`investigacion`, `ext_*`) o lo de un PTA ya
 * aprobado. Lo que el docente apenas propone se informa (`enTramite`) y no consume: si contara,
 * un borrador bastaría para impedir que le asignen docencia.
 *
 * Contra qué: el tope del RUND (`horasAsignables`, 800/720 h) es la bolsa TOTAL del PTA, no la de
 * docencia. Por eso estas horas se suman al consumo y no se prorratean. La docencia NO se toma del
 * PTA: sale de las franjas. Así no se cuenta dos veces.
 *
 * ⚠️ COPIA SINCRONIZADA de `computeHorasTotales` (academic-work-plan-service, pta.service.ts):
 * proyecto + actividades, multiplicador por sección de extensión y sustitución por una actividad
 * de dedicación exclusiva. Solo lectura: este servicio nunca escribe en el PTA.
 */
export interface HorasComprometidas {
  investigacion: number;
  extension: number;
  /** Propuestas en el PTA y aún sin aprobar: se informan, no consumen. */
  enTramite: number;
}

export const SIN_COMPROMETER: HorasComprometidas = { investigacion: 0, extension: 0, enTramite: 0 };

/** Lo que consume del tope, además de la docencia. */
export const consumoComprometido = (h: HorasComprometidas): number => redondear(h.investigacion + h.extension);

interface PtaDelPeriodo {
  estado: string | null;
  datos: any;
  aprobados: string[] | null;
}

const PTA_APROBADO = new Set([
  'APROBADO', 'APROBADO_DEF', 'EN_FIRME', 'RADICADO', 'EN_EJECUCION', 'FINALIZADO', 'TERMINADO',
]);
const COMPONENTE_DE_SECCION: Record<string, string> = {
  capacitacion: 'ext_capacitacion', seleccion: 'ext_procesos',
  fortalecimiento: 'ext_fortalecimiento', alto_gobierno: 'ext_gobierno',
};
/** Multiplicadores del PTA cuando su configuración no los trae. */
const MULTIPLICADOR: Record<string, number> = { capacitacion: 2 };

const lista = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const numero = (v: unknown): number => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
const seccionDe = (v: unknown): string => (String(v ?? '') in COMPONENTE_DE_SECCION ? String(v) : 'fortalecimiento');
function redondear(n: number): number { return Math.round(n * 10) / 10; }

export function multiplicadoresDe(reglas: any): Record<string, number> {
  const mapa = { ...MULTIPLICADOR };
  const vistas = new Set<string>();
  for (const s of lista(reglas?.ext_secciones)) {
    const clave = seccionDe(s?.key);
    if (vistas.has(clave)) continue; // como el PTA: vale la primera de cada sección
    vistas.add(clave);
    if (numero(s?.multiplicador) > 0) mapa[clave] = numero(s.multiplicador);
  }
  return mapa;
}

/** Horas de UN PTA, separando lo aprobado de lo que sigue en trámite. */
export function comprometidasDePta(pta: PtaDelPeriodo, mult: Record<string, number>): HorasComprometidas {
  const ds = pta.datos ?? {};
  // Una actividad académico-administrativa de dedicación exclusiva sustituye investigación y extensión.
  if ([...lista(ds.complementarias), ...lista(ds.academico_admin)].some((a) => a?.consumeTotalidad === true)) return SIN_COMPROMETER;

  const todo = PTA_APROBADO.has(String(pta.estado ?? '').trim().toUpperCase().replace(/\s+/g, '_'));
  const aprobado = (componente: string) => todo || (pta.aprobados ?? []).includes(componente);

  const horasInv = numero(ds.investigacion_proyecto?.horas_solicitadas)
    + lista(ds.investigacion_actividades).reduce((s, a) => s + (numero(a?.horas) || numero(a?.horas_total)), 0);
  let investigacion = 0; let extension = 0; let enTramite = 0;
  if (aprobado('investigacion')) investigacion = horasInv; else enTramite += horasInv;
  for (const a of lista(ds.extension_actividades)) {
    const deCapacitacion = !a?.seccion && String(a?.actividad_id || a?.id || '').startsWith('CAP_');
    const seccion = deCapacitacion ? 'capacitacion' : seccionDe(a?.seccion);
    const m = mult[seccion] ?? 1;
    const horas = m === 1 ? numero(a?.horas) : numero(a?.horas_ejecutadas ?? a?.horas) * m;
    if (aprobado(COMPONENTE_DE_SECCION[seccion])) extension += horas; else enTramite += horas;
  }
  return { investigacion: redondear(investigacion), extension: redondear(extension), enTramite: redondear(enTramite) };
}

/**
 * Por código de periodo. Un solo PTA por periodo —el último, sin los rechazados— aunque el docente
 * tenga varias filas del RUND: es la persona, no la fila. Con `periodo`, solo ese.
 */
export async function horasComprometidasPorPeriodo(
  q: EjecutorSql, idDocente: string, periodo?: string | null,
): Promise<Map<string, HorasComprometidas>> {
  const filas: any[] = (await q.query(
    `SELECT DISTINCT ON (p.periodo) p.periodo, p.estado,
            jsonb_build_object(
              'investigacion_proyecto', p."datosEstructurados"->'investigacion_proyecto',
              'investigacion_actividades', p."datosEstructurados"->'investigacion_actividades',
              'extension_actividades', p."datosEstructurados"->'extension_actividades',
              'complementarias', p."datosEstructurados"->'complementarias',
              'academico_admin', p."datosEstructurados"->'academico_admin') AS datos,
            ARRAY(SELECT c.componente::text FROM academic_work_plan."PtaComponentApproval" c
                   WHERE c.pta_id::text = p.id::text AND c.estado = 'aprobado') AS aprobados,
            (SELECT cs.valor FROM academic_work_plan."ConfiguracionSistema" cs
              WHERE cs.clave IN ('pta_rules_v2', 'global') AND cs.valor IS NOT NULL
              ORDER BY cs.clave = 'pta_rules_v2' DESC LIMIT 1) AS reglas
       FROM academic_work_plan."PlanTrabajoAcademico" p
       JOIN academic_work_plan."Docente" d ON d.id::text = p."docenteId"::text
      WHERE d."personaId"::text = $1::text AND ($2::text IS NULL OR p.periodo = $2::text)
        AND UPPER(COALESCE(p.estado, '')) <> 'RECHAZADO'
      ORDER BY p.periodo, p."updatedAt" DESC NULLS LAST`,
    [idDocente, periodo ?? null])) ?? [];
  return new Map(filas.filter((f) => f.periodo).map((f) => [f.periodo, comprometidasDePta(f, multiplicadoresDe(f.reglas))]));
}

/** Las de un solo periodo; sin periodo conocido no hay nada que sumar. */
export async function horasComprometidas(q: EjecutorSql, idDocente: string, periodo: string | null): Promise<HorasComprometidas> {
  if (!periodo) return SIN_COMPROMETER;
  return (await horasComprometidasPorPeriodo(q, idDocente, periodo)).get(periodo) ?? SIN_COMPROMETER;
}
