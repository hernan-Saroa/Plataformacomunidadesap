/**
 * Las reglas de la aprobación por escalones, sin base de datos (migración 101).
 *
 * Aquí se decide qué pasa con una ronda cuando un escalón decide, quién es
 * responsable de un escalón y qué forma es válida para una cadena. Son
 * funciones puras porque un error en ellas no falla ruidosamente: una
 * aprobación intermedia tomada por definitiva cierra la etapa 3 y radica el
 * CDP sin que nadie lo note.
 */

import type {
  AccionEscalon,
  AlCorregir,
  EdicionEscalon,
  EscalonConfigurado,
  EstadoEscalon,
  EstadoRonda,
  PapelEscalon,
  ReglaDecision,
} from '../../entities/cadena-aprobacion.entity';
import type { EstadoActividad } from '../../entities/proceso-actividad.entity';

export const ACCIONES: AccionEscalon[] = ['APROBAR', 'DEVOLVER', 'NEGAR'];
export const PAPELES_ESCALON: PapelEscalon[] = ['CONTRATACION', 'SUPERVISOR'];
const REGLAS: ReglaDecision[] = ['UNO', 'TODOS'];
export const EDICIONES: EdicionEscalon[] = ['NO', 'DOCUMENTOS', 'DOCUMENTOS_Y_DATOS'];
export const MODOS_AL_CORREGIR: AlCorregir[] = ['DIRECTO', 'EN_ORDEN'];

/** Lo que un escalón puede hacer si nadie dice otra cosa: lo que hacía el aprobador único. */
export const ACCIONES_POR_DEFECTO: AccionEscalon[] = ['APROBAR', 'DEVOLVER'];

/** Cómo se llama el escalón único de una regla de un solo nivel. */
export const NOMBRE_ESCALON_UNICO = 'Aprobación';

/** Una cadena ya resuelta: de una plantilla o de una regla de un solo nivel. */
export interface CadenaResuelta {
  /** `null` cuando la regla nombra roles y personas sin plantilla. */
  cadenaId: string | null;
  nombre: string;
  permiteMismoAprobador: boolean;
  /** Tras corregir lo devuelto dentro de la cadena (149). */
  alCorregir?: AlCorregir;
  escalones: EscalonConfigurado[];
}

const lista = (valor: unknown): string[] =>
  Array.isArray(valor)
    ? [...new Set(valor.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()))]
    : [];

/**
 * La cadena que declara el `config` de una regla `EXIGE_APROBACION`.
 *
 * Dos formas: `{cadenaId}`, que apunta a una plantilla y se resuelve fuera, y
 * `{roles, personas, puestos}`, que se lee como una cadena de un escalón. Sin
 * nadie que apruebe no exige nada: bloquearía la actividad sin que nadie
 * pudiera desbloquearla.
 */
export function leerConfigDeRegla(
  config: Record<string, unknown> | null | undefined,
): { cadenaId: string } | { escalon: EscalonConfigurado } | null {
  const c = config ?? {};
  if (typeof c.cadenaId === 'string' && c.cadenaId.trim()) return { cadenaId: c.cadenaId.trim() };

  const roles = lista(c.roles);
  const personas = lista(c.personas);
  const puestos = lista(c.puestos);
  if (!roles.length && !personas.length && !puestos.length) return null;

  return {
    escalon: {
      nombre: NOMBRE_ESCALON_UNICO,
      roles,
      personas,
      papeles: [],
      puestos,
      reglaDecision: 'UNO',
      acciones: [...ACCIONES_POR_DEFECTO],
      edicion: 'NO',
      devuelveAlArea: true,
      devuelveAEscalones: [],
    },
  };
}

/** El modo de volver tras corregir, con lo de siempre si no se dice (149). */
export function leerAlCorregir(valor: unknown): AlCorregir {
  return MODOS_AL_CORREGIR.includes(valor as AlCorregir) ? (valor as AlCorregir) : 'DIRECTO';
}

/**
 * Valida y normaliza los escalones que llegan de Configuración.
 *
 * Devuelve los problemas en frases y no lanza: quien configura necesita ver
 * todo lo que falta de una vez, no uno por intento.
 */
export function validarEscalones(entrada: unknown): { escalones: EscalonConfigurado[]; problemas: string[] } {
  const problemas: string[] = [];
  if (!Array.isArray(entrada) || entrada.length === 0) {
    return { escalones: [], problemas: ['La cadena necesita al menos un escalón'] };
  }

  const escalones = entrada.map((bruto: any, i): EscalonConfigurado => {
    const n = i + 1;
    const nombre = typeof bruto?.nombre === 'string' ? bruto.nombre.trim() : '';
    const roles = lista(bruto?.roles);
    const personas = lista(bruto?.personas);
    const papeles = lista(bruto?.papeles) as PapelEscalon[];
    const puestos = lista(bruto?.puestos);
    const reglaDecision: ReglaDecision = REGLAS.includes(bruto?.reglaDecision) ? bruto.reglaDecision : 'UNO';
    const acciones = (lista(bruto?.acciones).length ? lista(bruto?.acciones) : ACCIONES_POR_DEFECTO) as AccionEscalon[];
    const edicion: EdicionEscalon = EDICIONES.includes(bruto?.edicion) ? bruto.edicion : 'NO';
    if (bruto?.edicion !== undefined && bruto?.edicion !== null && !EDICIONES.includes(bruto.edicion)) {
      problemas.push(`El escalón ${n} dice que corrige algo que no existe: ${bruto.edicion}`);
    }
    // A quién devuelve (149). Sin dato, al área: es lo que hacía siempre.
    const devuelve = acciones.includes('DEVOLVER');
    const devuelveAlArea = devuelve ? bruto?.devuelveAlArea !== false : true;
    const destinos: number[] = Array.isArray(bruto?.devuelveAEscalones)
      ? [...new Set<number>(bruto.devuelveAEscalones.filter((x: unknown) => Number.isInteger(x)))].sort(
          (a, b) => a - b,
        )
      : [];
    const devuelveAEscalones = devuelve ? destinos : [];
    if (devuelve && !devuelveAlArea && !devuelveAEscalones.length) {
      problemas.push(`El escalón ${n} puede devolver pero no dice a quién: elige el área o un escalón anterior`);
    }
    if (devuelveAEscalones.some((d) => d < 1 || d >= n)) {
      problemas.push(
        n === 1
          ? 'El escalón 1 solo puede devolver al área: no tiene escalones antes'
          : `El escalón ${n} solo puede devolver a escalones anteriores a él (del 1 al ${n - 1})`,
      );
    }

    if (!nombre) problemas.push(`El escalón ${n} necesita un nombre`);
    if (nombre.length > 120) problemas.push(`El nombre del escalón ${n} es demasiado largo`);
    if (!roles.length && !personas.length && !papeles.length && !puestos.length) {
      problemas.push(`El escalón ${n} no tiene quién decida: elige un rol, una persona, un puesto o un papel`);
    }
    const papelRaro = papeles.find((p) => !PAPELES_ESCALON.includes(p));
    if (papelRaro) problemas.push(`El escalón ${n} nombra un papel que no existe: ${papelRaro}`);
    const accionRara = acciones.find((a) => !ACCIONES.includes(a));
    if (accionRara) problemas.push(`El escalón ${n} tiene una acción que no existe: ${accionRara}`);
    if (!acciones.includes('APROBAR')) {
      problemas.push(`El escalón ${n} tiene que poder aprobar: si no, la actividad nunca podría quedar aprobada`);
    }
    // Con TODOS, cada miembro tiene que ser alguien concreto: una persona
    // nombrada o quien ocupe un puesto en el proceso. Un rol o un papel no
    // dicen cuántos son, así que «todos» no tendría fin.
    if (reglaDecision === 'TODOS' && (roles.length || papeles.length || personas.length + puestos.length < 2)) {
      problemas.push(
        `El escalón ${n} exige que aprueben todos: nombra al menos dos entre personas y puestos, y ningún rol ni papel, porque los miembros de un rol cambian`,
      );
    }

    return {
      nombre,
      roles,
      personas,
      papeles,
      puestos,
      reglaDecision,
      acciones: ACCIONES.filter((a) => acciones.includes(a)),
      edicion,
      devuelveAlArea,
      devuelveAEscalones,
    };
  });

  return { escalones, problemas };
}

/** Quién está mirando, en los términos en que se nombran los responsables. */
export interface Quien {
  roles: string[];
  /** `id_person` de su cuenta, si la tiene enlazada. */
  personaId: string | null;
  /** Los papeles que cumple en este proceso: quien lo lleva, el supervisor. */
  papeles: PapelEscalon[];
  /**
   * Los puestos que ocupa en este proceso (109), solo los que le valen: si
   * perdió el permiso de aprobar en la actividad, el puesto no le da nada.
   */
  puestos?: string[];
  usuarioId?: string | null;
}

/** Los responsables de un escalón. */
export type Responsables = Pick<EscalonConfigurado, 'roles' | 'personas' | 'papeles' | 'puestos'>;

/** Si quien mira es responsable del escalón. SUPER_ADMIN lo es de todos. */
export function esResponsable(escalon: Responsables, quien: Quien): boolean {
  if (quien.roles.includes('SUPER_ADMIN')) return true;
  if (quien.personaId && escalon.personas.includes(quien.personaId)) return true;
  if (escalon.papeles.some((p) => quien.papeles.includes(p))) return true;
  if ((escalon.puestos ?? []).some((p) => quien.puestos?.includes(p))) return true;
  return escalon.roles.some((r) => quien.roles.includes(r));
}

/** Una decisión ya tomada en la ronda, lo que hace falta para las reglas. */
export interface DecisionPrevia {
  escalon: number;
  decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO';
  personaId: string | null;
  usuarioId: string | null;
  /** En qué vuelta de su escalón se tomó (149); sin dato, la primera. */
  vuelta?: number | null;
}

/**
 * Las decisiones que siguen valiendo: las de la vuelta en curso de cada
 * escalón (149). Cuando una devolución interna reactiva un escalón, lo que ese
 * escalón decidió antes ya no cuenta —ni para «todos aprobaron» ni para «ya
 * aprobaste otro escalón»—; lo de los escalones que no se reactivaron, sí.
 */
export function vigentes(previas: DecisionPrevia[], vueltas: Map<number, number>): DecisionPrevia[] {
  return previas.filter((d) => (d.vuelta ?? 1) === (vueltas.get(d.escalon) ?? 1));
}

/** La misma persona, por su id del directorio o, si no lo tiene, por su cuenta. */
function esLaMisma(d: DecisionPrevia, personaId: string | null, usuarioId: string | null): boolean {
  if (personaId && d.personaId) return d.personaId === personaId;
  return !!usuarioId && d.usuarioId === usuarioId;
}

/**
 * Por qué quien mira no puede tomar esta decisión, o `null` si puede.
 *
 * Se comprueba aquí y no en el controlador porque la pantalla y la bandeja
 * necesitan la misma respuesta: ofrecer un botón que el servicio va a rechazar
 * es peor que no ofrecerlo.
 */
export function motivoParaNoDecidir(args: {
  escalon: Responsables &
    Pick<EscalonConfigurado, 'acciones' | 'reglaDecision' | 'devuelveAlArea' | 'devuelveAEscalones'> & {
      orden: number;
      estado: EstadoEscalon;
    };
  accion: AccionEscalon;
  quien: Quien;
  usuarioId: string | null;
  /** Solo las vigentes: ver `vigentes`. */
  previas: DecisionPrevia[];
  permiteMismoAprobador: boolean;
  /** Al devolver, a qué escalón (149). `null` o sin dato: a quien envió. */
  devolverA?: number | null;
}): string | null {
  const { escalon, accion, quien, usuarioId, previas, permiteMismoAprobador } = args;

  if (escalon.estado !== 'PENDIENTE') return 'A este escalón no le toca decidir';
  if (!esResponsable(escalon, quien)) return 'No estás entre quienes deciden este escalón';
  if (!escalon.acciones.includes(accion)) {
    return accion === 'NEGAR'
      ? 'Este escalón no puede negar la actividad'
      : accion === 'DEVOLVER'
        ? 'Este escalón no puede devolver la actividad'
        : 'Este escalón no puede aprobar la actividad';
  }

  if (accion === 'DEVOLVER') {
    const destino = args.devolverA ?? null;
    if (destino === null && escalon.devuelveAlArea === false) {
      return 'Este escalón no devuelve al área: elige a qué escalón de la cadena se lo devuelves';
    }
    if (destino !== null && !(escalon.devuelveAEscalones ?? []).includes(destino)) {
      return `Este escalón no puede devolver al escalón ${destino}`;
    }
  }

  const mias = previas.filter((d) => esLaMisma(d, quien.personaId, usuarioId));

  // Con TODOS, cada persona aprueba una vez: dos aprobaciones suyas no son dos personas.
  // Y quien ya aprobó su escalón tampoco devuelve ni niega en la misma ronda:
  // su decisión ya está tomada y contradecirla la dejaría con dos votos
  // (BUG-005 de QA, 17/11). Los demás del escalón siguen con sus acciones.
  if (mias.some((d) => d.escalon === escalon.orden && d.decision === 'APROBADO')) {
    // Informativo, no un error: su aprobación sí quedó (AJU-003 de QA, 14/11).
    return 'Tu aprobación ya fue registrada correctamente. El proceso continuará una vez los demás responsables del escalón completen sus aprobaciones.';
  }

  if (
    accion === 'APROBAR' &&
    !permiteMismoAprobador &&
    mias.some((d) => d.escalon !== escalon.orden && d.decision === 'APROBADO')
  ) {
    return 'Ya aprobaste un escalón anterior de esta revisión. Este paso lo debe aprobar otra persona: debes esperar a que lo haga.';
  }

  return null;
}

/**
 * Si con esta aprobación el escalón queda resuelto.
 *
 * Con `UNO`, siempre. Con `TODOS`, cuando aprobaron cada persona nombrada y
 * cada cuenta que ocupa uno de los puestos del escalón en el proceso
 * (`ocupantes`): las aprobaciones anteriores del escalón más la que se está
 * registrando. Las personas se cuentan por su id del directorio y los
 * ocupantes por su cuenta, que es como los guarda cada configuración.
 */
export function escalonCompleto(
  escalon: { orden: number; reglaDecision: ReglaDecision; personas: string[] },
  previas: DecisionPrevia[],
  personaQueAprueba: string | null,
  ocupantes: string[] = [],
  cuentaQueAprueba: string | null = null,
): boolean {
  if (escalon.reglaDecision === 'UNO') return true;
  const delEscalon = previas.filter((d) => d.escalon === escalon.orden && d.decision === 'APROBADO');
  const personas = new Set(delEscalon.filter((d) => d.personaId).map((d) => d.personaId as string));
  const cuentas = new Set(delEscalon.filter((d) => d.usuarioId).map((d) => d.usuarioId as string));
  if (personaQueAprueba) personas.add(personaQueAprueba);
  if (cuentaQueAprueba) cuentas.add(cuentaQueAprueba);
  return escalon.personas.every((p) => personas.has(p)) && ocupantes.every((c) => cuentas.has(c));
}

/** Cómo quedan la ronda, sus escalones y la actividad tras una decisión. */
export interface TrasDecision {
  /** El nuevo estado de cada escalón, por orden. Solo los que cambian. */
  escalones: Map<number, EstadoEscalon>;
  ronda: EstadoRonda;
  escalonActual: number | null;
  actividad: EstadoActividad;
  /** Si con esto la actividad quedó aprobada: lo único que dispara sus efectos. */
  aprobacionDefinitiva: boolean;
  /** El escalón que se acaba de activar, si alguno. */
  activado: number | null;
  /** Escalones que empiezan una vuelta nueva: lo que decidieron antes ya no cuenta (149). */
  reactivados: number[];
  /** La pila de escalones que esperan a que se les regrese, como queda (149). */
  vuelveA: number[];
  /** Si fue una devolución dentro de la cadena, a qué escalón: la ronda sigue (149). */
  devueltoA: number | null;
}

/** Cómo sigue la ronda en lo que agregó la 149. */
export interface OpcionesTrasDecision {
  /** Al devolver: a qué escalón; `null` o sin dato, al área. */
  devolverA?: number | null;
  alCorregir?: AlCorregir;
  /** La pila actual de la ronda. */
  vuelveA?: number[];
}

/**
 * Lo que una decisión le hace a la ronda.
 *
 * - Aprobar un escalón incompleto (regla TODOS) no mueve nada.
 * - Aprobar un escalón completo activa el siguiente; si era el último, la
 *   actividad queda aprobada. Una aprobación intermedia nunca la cierra.
 * - Devolver, en cualquier escalón, cierra la ronda y regresa la actividad a
 *   quien la envió: él es el único que corrige (decisión de Juan). Los que
 *   no llegaron a decidir quedan anulados, no aprobados.
 * - Negar cierra la ronda y la actividad, igual pero sin vuelta.
 */
export function trasDecision(
  ordenes: number[],
  actual: number,
  decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO',
  completo: boolean,
  opciones: OpcionesTrasDecision = {},
): TrasDecision {
  const ordenados = [...ordenes].sort((a, b) => a - b);
  const escalones = new Map<number, EstadoEscalon>();
  const pila = [...(opciones.vuelveA ?? [])];

  if (decision === 'APROBADO') {
    if (!completo) {
      return {
        escalones,
        ronda: 'EN_CURSO',
        escalonActual: actual,
        actividad: 'EN_REVISION',
        aprobacionDefinitiva: false,
        activado: null,
        reactivados: [],
        vuelveA: pila,
        devueltoA: null,
      };
    }

    escalones.set(actual, 'APROBADO');
    /*
     * Si este escalón corrigió lo que otro le devolvió, vuelve directo a ese
     * otro (149): los de en medio ya habían aprobado y sus aprobaciones siguen.
     * Con EN_ORDEN la pila está vacía y se sigue por orden.
     */
    const esperaba = pila.length && pila[pila.length - 1] > actual ? (pila.pop() as number) : null;
    const siguiente = esperaba ?? ordenados.find((o) => o > actual) ?? null;
    if (siguiente !== null) {
      escalones.set(siguiente, 'PENDIENTE');
      return {
        escalones,
        ronda: 'EN_CURSO',
        escalonActual: siguiente,
        actividad: 'EN_REVISION',
        aprobacionDefinitiva: false,
        activado: siguiente,
        reactivados: [],
        vuelveA: pila,
        devueltoA: null,
      };
    }
    return {
      escalones,
      ronda: 'APROBADA',
      escalonActual: null,
      actividad: 'APROBADO',
      aprobacionDefinitiva: true,
      activado: null,
      reactivados: [],
      vuelveA: [],
      devueltoA: null,
    };
  }

  /*
   * Devolver a un escalón anterior (149): la ronda sigue y la actividad sigue
   * en revisión. El destino decide otra vez, en una vuelta nueva, y quien
   * devolvió queda esperando, también para una vuelta nueva. Directo: se apila
   * para que se le regrese, y los de en medio conservan su aprobación. En
   * orden: los de en medio vuelven a esperar y decidirán otra vez.
   */
  const destino = decision === 'DEVUELTO' ? (opciones.devolverA ?? null) : null;
  if (destino !== null && destino < actual && ordenados.includes(destino)) {
    const enOrden = opciones.alCorregir === 'EN_ORDEN';
    escalones.set(destino, 'PENDIENTE');
    const reactivados = [destino];
    for (const o of ordenados) {
      if (o <= destino || o > actual) continue;
      if (o === actual || enOrden) {
        escalones.set(o, 'BLOQUEADO');
        reactivados.push(o);
      }
    }
    return {
      escalones,
      ronda: 'EN_CURSO',
      escalonActual: destino,
      actividad: 'EN_REVISION',
      aprobacionDefinitiva: false,
      activado: destino,
      reactivados,
      vuelveA: enOrden ? [] : [...pila, actual],
      devueltoA: destino,
    };
  }

  escalones.set(actual, decision);
  for (const o of ordenados) if (o > actual) escalones.set(o, 'ANULADO');

  return {
    escalones,
    ronda: decision === 'DEVUELTO' ? 'DEVUELTA' : 'NEGADA',
    escalonActual: null,
    actividad: decision === 'DEVUELTO' ? 'DEVUELTO' : 'NEGADO',
    aprobacionDefinitiva: false,
    activado: null,
    reactivados: [],
    vuelveA: [],
    devueltoA: null,
  };
}

/**
 * Por qué quien mira no puede corregir lo enviado mientras revisa, o `null`
 * si puede (149).
 *
 * Corrige quien decide el escalón que espera, solo mientras le toca y solo lo
 * que su escalón permite. Si ya aprobó en esta vuelta, no: su aprobación fue
 * sobre lo que había, y cambiarlo después la dejaría diciendo otra cosa.
 */
export function motivoParaNoCorregir(args: {
  escalon: Responsables & { orden: number; estado: EstadoEscalon; edicion?: EdicionEscalon | null };
  quien: Quien;
  usuarioId: string | null;
  /** Solo las vigentes. */
  previas: DecisionPrevia[];
  /** Qué se quiere corregir. */
  que: 'DOCUMENTOS' | 'DATOS';
}): string | null {
  const { escalon, quien, usuarioId, previas, que } = args;
  const edicion = escalon.edicion ?? 'NO';
  if (escalon.estado !== 'PENDIENTE') return 'Solo corrige el escalón que está revisando ahora';
  if (!esResponsable(escalon, quien)) return 'No estás entre quienes deciden el escalón que está revisando';
  if (edicion === 'NO') return 'Este escalón no corrige: si hay que cambiar algo, devuélvelo';
  if (que === 'DATOS' && edicion !== 'DOCUMENTOS_Y_DATOS') {
    return 'Este escalón corrige solo los documentos: para cambiar los datos, devuélvelo';
  }
  const yaAprobo = previas.some(
    (d) => d.escalon === escalon.orden && d.decision === 'APROBADO' && esLaMisma(d, quien.personaId, usuarioId),
  );
  if (yaAprobo) return 'Ya aprobaste en esta revisión: lo que aprobaste no se cambia';
  return null;
}

/** La decisión que corresponde a cada acción. */
export const DECISION_DE: Record<AccionEscalon, 'APROBADO' | 'DEVUELTO' | 'NEGADO'> = {
  APROBAR: 'APROBADO',
  DEVOLVER: 'DEVUELTO',
  NEGAR: 'NEGADO',
};

/**
 * Por qué un escalón que nombra puestos no tiene quién lo decida (109).
 *
 * - `SIN_ASIGNAR`: nadie ocupa el puesto en el proceso: se asigna en la 3.3.
 * - `SIN_PERMISO`: quien lo ocupa ya no tiene el permiso de aprobar la
 *   actividad. Mandan los permisos: el puesto no se lo devuelve.
 *
 * Solo hay problema si ninguno de los puestos del escalón tiene a alguien que
 * pueda decidir y el escalón no nombra a nadie más.
 */
export type ProblemaDePuesto = 'SIN_ASIGNAR' | 'SIN_PERMISO';

export function mensajeDePuesto(
  problema: ProblemaDePuesto,
  puesto: string,
  quien?: string | null,
): string {
  if (problema === 'SIN_PERMISO') {
    return `${quien ?? 'Quien ocupa el puesto'} (${puesto}) ya no tiene permiso para aprobar aquí: reasígnalo en la 3.3 o devuélvele el permiso`;
  }
  return `Falta asignar en la 3.3 quién ocupa el puesto ${puesto}`;
}
