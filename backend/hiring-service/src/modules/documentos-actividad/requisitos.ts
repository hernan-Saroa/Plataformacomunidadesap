import { EntityManager } from 'typeorm';

import { HiringAccess } from '../../auth/hiring-access';
import { aFecha, aYMD, sumarDiasHabiles } from '../publicacion/dias-habiles';

/**
 * Las reglas del catálogo de documentos requeridos que no necesitan base de
 * datos (EFDS-2066).
 *
 * Aparte del servicio porque son las que deciden si un proceso puede avanzar:
 * qué se le pide y qué le falta. Tienen que poder fijarse en una prueba sin
 * levantar nada.
 */

/** Lo mínimo de un requisito para decidir si le aplica a un proceso. */
export interface AlcanceDeRequisito {
  modalidades: string[];
  tipologias: string[];
}

/**
 * Si el requisito le aplica al proceso.
 *
 * Alcance vacío significa todos, en las dos dimensiones: es la convención del
 * módulo desde la 019 y evita reeditar cada fila cuando entra una modalidad
 * nueva. Si la fila sí declara alcance, el proceso tiene que estar en él; un
 * proceso sin modalidad o sin tipología todavía no cae en ningún alcance
 * declarado, y el requisito aparecerá cuando la elija.
 */
export function aplicaAlProceso(
  requisito: AlcanceDeRequisito,
  modalidad: string | null,
  tipologia: string | null,
): boolean {
  const porModalidad =
    requisito.modalidades.length === 0 || (!!modalidad && requisito.modalidades.includes(modalidad));
  const porTipologia =
    requisito.tipologias.length === 0 || (!!tipologia && requisito.tipologias.includes(tipologia));
  return porModalidad && porTipologia;
}

/** Lo mínimo de un requisito para saber si falta. */
export interface RequisitoExigible {
  codigo: string;
  obligatorio: boolean;
}

/**
 * Los obligatorios que siguen sin entregarse.
 *
 * Lo opcional nunca falta: se ofrece en la lista, con su plantilla y su
 * descripción, pero no traba nada.
 */
export function obligatoriosPendientes<T extends RequisitoExigible>(
  requeridos: T[],
  entregados: string[],
): T[] {
  const hay = new Set(entregados);
  return requeridos.filter((r) => r.obligatorio && !hay.has(r.codigo));
}

/** Lo que un requisito necesita para calcular su vigencia (169). */
export interface VigenciaDeRequisito {
  controlaVigencia?: boolean;
  vigenciaDias?: number | null;
  vigenciaTipoDias?: 'HABILES' | 'CALENDARIO' | null;
}

/**
 * Hasta qué día vale un documento expedido el `expedicion` (169), incluido.
 *
 * Los días se cuentan desde el siguiente a la expedición, como cualquier
 * término: uno de 30 días calendario expedido el 1 de marzo vale hasta el 31.
 * En hábiles se saltan fines de semana y festivos del calendario de la
 * entidad. Null si el requisito no controla vigencia.
 */
export function venceEl(
  requisito: VigenciaDeRequisito,
  expedicion: string,
  festivos: ReadonlySet<string>,
): string | null {
  if (!requisito.controlaVigencia || !requisito.vigenciaDias) return null;
  if (requisito.vigenciaTipoDias === 'HABILES') {
    return sumarDiasHabiles(expedicion, requisito.vigenciaDias, festivos);
  }
  const fecha = aFecha(expedicion);
  fecha.setUTCDate(fecha.getUTCDate() + requisito.vigenciaDias);
  return aYMD(fecha);
}

/** Por qué un documento de la lista no deja avanzar la actividad (169). */
export type MotivoPendiente = 'SIN_CARGAR' | 'VENCIDO' | 'SIN_RESOLVER';

/** Lo entregado de un requisito, con su fecha de expedición si la tiene. */
export interface EntregaVigente {
  codigo: string;
  fechaExpedicion?: string | null;
}

/** Lo mínimo de un requisito para saber si traba la actividad. */
export interface RequisitoPorResolver extends RequisitoExigible, VigenciaDeRequisito {
  informativo?: boolean;
}

/**
 * Lo que traba la actividad: cada documento de la lista que no está resuelto
 * (169, MEJ-015 del lote QA #6).
 *
 * - Un obligatorio sin cargar.
 * - Cualquiera cargado pero vencido: su fecha de expedición más la vigencia ya
 *   pasó. Hay que sustituirlo por uno al día.
 * - Un opcional ni cargado ni marcado «No aplica». Antes lo opcional nunca
 *   faltaba; desde la 169 se carga o se justifica por qué no hace falta.
 *
 * Los de consulta nunca traban: se descargan, no se cargan.
 */
export function pendientesDeLaLista<T extends RequisitoPorResolver>(
  requeridos: T[],
  entregas: EntregaVigente[],
  noAplica: string[],
  hoy: string,
  festivos: ReadonlySet<string>,
): { requisito: T; motivo: MotivoPendiente; vencio?: string }[] {
  const porCodigo = new Map(entregas.map((e) => [e.codigo, e]));
  const justificados = new Set(noAplica);
  const pendientes: { requisito: T; motivo: MotivoPendiente; vencio?: string }[] = [];

  for (const r of requeridos) {
    if (r.informativo) continue;
    const entrega = porCodigo.get(r.codigo);
    if (entrega) {
      const vence = entrega.fechaExpedicion ? venceEl(r, entrega.fechaExpedicion, festivos) : null;
      if (vence && vence < hoy) pendientes.push({ requisito: r, motivo: 'VENCIDO', vencio: vence });
      continue;
    }
    if (r.obligatorio) pendientes.push({ requisito: r, motivo: 'SIN_CARGAR' });
    else if (!justificados.has(r.codigo)) pendientes.push({ requisito: r, motivo: 'SIN_RESOLVER' });
  }
  return pendientes;
}

/** Cómo se nombra un pendiente en los mensajes: «Antecedentes (vencido el 2026-12-01)». */
export function nombreDelPendiente(nombre: string, motivo: MotivoPendiente, vencio?: string): string {
  if (motivo === 'VENCIDO') return `${nombre} (vencido el ${vencio})`;
  if (motivo === 'SIN_RESOLVER') return `${nombre} (cárgalo o márcalo «No aplica»)`;
  return nombre;
}

/** Hoy en Bogotá, `YYYY-MM-DD`: la vigencia se mide en días de la entidad. */
export function hoyEnBogota(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

/** Estados en que la actividad ya no se mueve: su lista queda como se cerró. */
export const ESTADOS_CERRADOS: readonly string[] = ['APROBADO', 'NEGADO', 'NO_APLICA'];

/**
 * Lo que una actividad cerrada sigue mostrando: lo que alguna vez se entregó.
 *
 * El catálogo cambia —se agrega un documento, se suma una modalidad a uno que
 * ya existía— y la lista viva se lo aplicaría a procesos que pasaron ese punto
 * hace rato, con un obligatorio nuevo que nadie va a poder cargar. Por fecha
 * no alcanza: sumarle una modalidad a un requisito viejo no le cambia la
 * fecha de creación. Lo entregado sí es la huella de lo que se pidió al
 * cerrar; lo que quedó sin cargar ni contaba ni se va a cargar ya.
 */
export function vigentesAlCierre<T extends { codigo: string }>(
  requeridos: T[],
  entregados: string[],
): T[] {
  const hay = new Set(entregados);
  return requeridos.filter((r) => hay.has(r.codigo));
}

/** Lo que se va a hacer con un documento de la lista. */
export type CambioDeDocumento = 'cargar' | 'anular';

/**
 * Las reglas propias de una actividad sobre sus documentos.
 *
 * El catálogo es uno para las sesenta y tres, pero hay actividades cuyo
 * paquete tiene condiciones que solo ellas conocen: la 3.1 lo arma el área
 * que radicó y solo mientras el estudio previo no esté en revisión; la 5.1 no
 * se elabora sin CDP en contratación directa y su estado sale de sus
 * documentos. Esas reglas siguen viviendo en su servicio y se registran aquí,
 * en vez de que el catálogo importe cada módulo —que a su vez lo importan
 * a él— o de que cada actividad vuelva a tener su propia lista.
 */
export interface GuardiaDeDocumentos {
  /** Lanza si el cambio no se permite. Corre dentro de la transacción. */
  antesDeCambiar?(
    em: EntityManager,
    procesoId: string,
    cambio: CambioDeDocumento,
    acceso: HiringAccess,
  ): Promise<void>;
  /** Lo que la actividad recalcula cuando cambian sus documentos. */
  despuesDeCambiar?(em: EntityManager, procesoId: string, acceso?: HiringAccess): Promise<void>;
}
