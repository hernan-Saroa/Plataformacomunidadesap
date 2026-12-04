import { cubre } from '../../auth/alcance';
import { AccionAlcance, EstadoDelProceso, RespondeElAsignado, ResponsableDeLugar } from '../../types';
import {
  actividadesDisponibles,
  estaTerminada,
  motivoDelBloqueo,
  noDetiene,
  PasoDelFlujo,
  SecuenciaDelPaso,
} from './secuenciaActividades';

/**
 * En qué momento está el proceso, dicho por lo que hay que hacer y no por el
 * numeral.
 *
 * El riel cuenta la matriz —3.1, 3.3, 3.5…— y eso no le dice a nadie si el
 * proceso avanza ni a quién esperar. Estos momentos son los que la gente
 * reconoce: se redacta, se asigna, se revisa, se tramita.
 */
export type Momento =
  | 'redaccion'
  | 'asignacion'
  | 'revision'
  | 'tramite'
  | 'ejecucion'
  | 'terminado'
  | 'negado'
  // Declarado desierto en la etapa 7: terminó sin adjudicación.
  | 'desierto'
  // Plan Anual de Adquisiciones (migración 097): una revisión por cambio del
  // PAA lo detiene, o lo canceló.
  | 'detenido'
  | 'cancelado';

/** Un paso del flujo con lo que hace falta para nombrarlo. */
export interface PasoConDatos extends PasoDelFlujo {
  nombre: string;
  etapa: number;
  actualizadoEn?: string | null;
  /** El cargo que Configuración le puso; manda sobre los roles del alcance. */
  responsableCargo?: string | null;
  /** Si de ella responde una persona del proceso y no los roles (lo dice el backend). */
  responde?: RespondeElAsignado | null;
}

export interface Persona {
  nombre: string;
  esMio?: boolean;
}

export interface EntradaSituacion {
  /**
   * El flujo en el orden de la matriz. La 3.1 lleva el estado del estudio
   * previo, que es de donde sale el suyo.
   */
  pasos: PasoConDatos[];
  participacion?: {
    contratacion?: Persona | null;
    financiera?: Persona | null;
    /** Quién ocupa cada puesto del proceso (109). */
    puestos?: { puesto: string; nombre: string; esMio?: boolean }[];
    /** Los puestos obligatorios que nadie ocupa todavía, si se saben. */
    puestosVacios?: string[];
  };
  /** Quien mira radicó el proceso: es el área que redacta. */
  radicadoPorMi?: boolean;
  /** Qué roles responden por cada punto (`GET /alcance/responsables`). */
  responsables?: ResponsableDeLugar[];
  /**
   * Si quien mira puede hacer la acción en el punto.
   *
   * Opcional a propósito: `puedeEn` responde que sí mientras el alcance no ha
   * llegado, y pasarlo antes de tiempo le diría «te toca» a todo el mundo. Sin
   * él, el «te toca» sale solo de las personas a cargo.
   */
  puedo?: (accion: AccionAlcance, lugar: string) => boolean;
  /** El desenlace del proceso, si ya lo tiene. */
  estadoProceso?: EstadoDelProceso;
  /** Una revisión por cambio del PAA lo tiene detenido. */
  detenidoPorPaa?: boolean;
  /** La etapa 10 se abre al radicar la liquidación o el cierre (151). */
  etapa10Abierta?: boolean;
}

export interface Situacion {
  momento: Momento;
  /** La actividad donde está el proceso, para llevar a ella. */
  numeral: string | null;
  /** Lo que está pasando, como lo diría una persona. */
  titulo: string;
  etapa: number | null;
  /** A quién le toca: una persona, un cargo o los roles que pueden actuar. */
  quien: string | null;
  /** Le toca a quien mira. */
  teToca: boolean;
  /** Por qué está detenido o qué está esperando, si hace falta decirlo. */
  espera: string | null;
  /** La última vez que algo se movió en el proceso. */
  ultimoMovimiento: string | null;
}

const ESTUDIO_PREVIO = '3.1';
const RADICACION = '3.3';
/**
 * La revisión del estudio previo. No se busca como paso aparte: vive en la
 * 3.1 enviada, igual que en el riel (EFDS-1183).
 */
const REVISION = '3.4';
/** El papel del backend con el nombre que lleva en la participación. */
/** La reunión de inicio: desde ahí el contrato está en ejecución. */
const INICIO_EJECUCION = '9.1';
/** El archivo del expediente: lo último que le pasa a un proceso (ver VistaExpedientes). */
const NUMERAL_ARCHIVO = '10.4';

/** La fecha más reciente entre las de los pasos. */
function ultimaFecha(pasos: PasoConDatos[]): string | null {
  let ultima: string | null = null;
  for (const p of pasos) {
    if (p.actualizadoEn && (!ultima || p.actualizadoEn > ultima)) ultima = p.actualizadoEn;
  }
  return ultima;
}

/**
 * Los roles que pueden hacer la acción en el punto, del más cercano al más
 * general.
 *
 * Un administrador con alcance sobre todo el módulo puede actuar en cualquier
 * parte, pero nombrarlo en cada punto taparía a quien de verdad responde por
 * él. Se prefiere el alcance del punto, luego el de la etapa y solo al final
 * el de todo el módulo.
 */
export function rolesQuePueden(
  responsables: ResponsableDeLugar[],
  accion: Exclude<AccionAlcance, 'ver'>,
  numeral: string,
): string[] {
  const etapa = `E${Number.parseInt(numeral, 10)}`;
  const deLaAccion = responsables.filter((r) => r.accion === accion && cubre(r.lugar, numeral));

  for (const lugar of [numeral, etapa, 'TODO']) {
    const nombres = [...new Set(deLaAccion.filter((r) => r.lugar === lugar).map((r) => r.rol))];
    if (nombres.length) return nombres;
  }
  return [];
}

/** «A o B», «A, B o C». */
function unaDeEstas(nombres: string[]): string | null {
  if (nombres.length === 0) return null;
  if (nombres.length === 1) return nombres[0];
  return `${nombres.slice(0, -1).join(', ')} o ${nombres[nombres.length - 1]}`;
}

/**
 * Qué está pasando en el proceso, a quién le toca y por qué espera.
 *
 * No añade reglas: lee la misma secuencia que el riel
 * (`actividadesDisponibles`, `motivoDelBloqueo`) y la misma participación que
 * la radicación, y las junta en una sola respuesta. Así el listado, la ficha
 * del proceso y la bandeja dicen lo mismo, y lo dicen sin tener que abrir la
 * actividad.
 */
/**
 * Quién responde por un paso: la persona a cargo, el cargo configurado o los
 * roles que pueden actuar, en ese orden.
 *
 * Aparte de `situacionDelProceso` porque la ficha del proceso lo pregunta por
 * cada actividad, no solo por la actual, y la regla tiene que ser la misma.
 * Las personas del reparto (3.3 y 3.4) las resuelve la situación, que sabe en
 * qué punto del reparto va el proceso.
 */
export function responsableDelPaso(
  entrada: EntradaSituacion,
  paso: PasoConDatos,
  acciones: Exclude<AccionAlcance, 'ver'>[] = ['editar', 'decidir'],
): { quien: string | null; teToca: boolean; accion: Exclude<AccionAlcance, 'ver'> } {
  const { responsables = [], puedo } = entrada;
  const puedoEn = (accion: AccionAlcance, numeral: string) => puedo?.(accion, numeral) ?? false;
  const accionPrincipal = acciones[0];

  /*
   * Actividades que no hace cualquiera con el permiso sino quien dice su regla
   * «quién la hace» (109): el ocupante de un puesto o unas personas. Lo resuelve
   * el backend (`responde`), que es quien lo exige; aquí solo se lee, para que
   * la pantalla no nombre a quien después no puede actuar.
   */
  const regla = paso.responde;
  if (regla && (!regla.soloEnRevision || paso.estado === 'EN_REVISION')) {
    if (regla.persona) {
      return {
        quien: regla.puesto ? `${regla.persona.nombre} (${regla.puesto})` : regla.persona.nombre,
        teToca: regla.persona.esMio && puedoEn(regla.accion, paso.numeral),
        accion: regla.accion,
      };
    }
    // El puesto está vacío: nadie puede hacerla hasta que se asigne en la 3.3.
    return { quien: `${regla.puesto ?? 'El puesto'}, sin asignar`, teToca: false, accion: regla.accion };
  }

  for (const accion of acciones) {
    const roles = rolesQuePueden(responsables, accion, paso.numeral);
    if (roles.length || paso.responsableCargo) {
      return {
        quien: paso.responsableCargo || unaDeEstas(roles),
        teToca: puedoEn(accion, paso.numeral),
        accion,
      };
    }
  }
  return { quien: null, teToca: puedoEn(accionPrincipal, paso.numeral), accion: accionPrincipal };
}

export function situacionDelProceso(entrada: EntradaSituacion): Situacion {
  const { participacion = {}, responsables = [], puedo } = entrada;
  // La 3.4 no es un paso aparte: es la 3.1 enviada. Contarla la dejaría como
  // «lo siguiente» en procesos que ya pasaron la revisión.
  const pasos = entrada.pasos.filter((p) => p.numeral !== REVISION);
  const ultimoMovimiento = ultimaFecha(pasos);

  const puedoEn = (accion: AccionAlcance, numeral: string) => puedo?.(accion, numeral) ?? false;
  const responsableDe = (paso: PasoConDatos, acciones: Exclude<AccionAlcance, 'ver'>[]) =>
    responsableDelPaso(entrada, paso, acciones);

  const base = (paso: PasoConDatos | null) => ({
    numeral: paso?.numeral ?? null,
    etapa: paso?.etapa ?? null,
    ultimoMovimiento,
  });

  const estudio = pasos.find((p) => p.numeral === ESTUDIO_PREVIO) ?? null;

  // Lo que dice el PAA manda sobre el riel: un proceso cancelado o detenido no
  // le toca a nadie aunque tenga una actividad abierta, y decir «te toca» ahí
  // lleva a un formulario que el servidor va a rechazar.
  if (entrada.estadoProceso === 'CANCELADO') {
    return {
      ...base(null),
      momento: 'cancelado',
      titulo: 'Proceso cancelado',
      quien: null,
      teToca: false,
      espera: 'Se canceló por un cambio del Plan Anual de Adquisiciones',
    };
  }
  // Declarado desierto, la etapa 7 queda en «No aplica» y el riel la cuenta
  // como terminada: sin esto, lo siguiente sería la 8.1 y le diría «te toca»
  // a quien genera contratos, para un contrato que el servidor no deja hacer.
  if (entrada.estadoProceso === 'DESIERTO') {
    return {
      ...base(null),
      momento: 'desierto',
      titulo: 'Proceso declarado desierto',
      quien: null,
      teToca: false,
      espera: 'Terminó sin adjudicación: no hay contrato que suscribir ni ejecutar',
    };
  }
  if (entrada.detenidoPorPaa) {
    return {
      ...base(null),
      momento: 'detenido',
      titulo: 'Detenido por un cambio del PAA',
      // La decide quien tenga decidir en las revisiones del PAA (109).
      quien: null,
      teToca: puedoEn('decidir', 'PAA.R'),
      espera: 'Sigue cuando se decida la revisión por cambio del Plan Anual de Adquisiciones',
    };
  }

  if (estudio?.estado === 'NEGADO') {
    return {
      ...base(estudio),
      momento: 'negado',
      titulo: 'Proceso negado',
      quien: null,
      teToca: false,
      espera: 'La contratación no procede: el proceso terminó en la revisión del estudio previo',
    };
  }

  /*
   * Lo devuelto manda sobre lo que viene después: es la única actividad que
   * pide volver atrás, y puede estar antes en el flujo —el comité aprueba la
   * 3.7 y reabre la 3.1—.
   */
  const devuelta = pasos.find((p) => p.aplica && p.construida && p.estado === 'DEVUELTO');
  if (devuelta) {
    const esElEstudio = devuelta.numeral === ESTUDIO_PREVIO;
    const r = esElEstudio
      ? { quien: 'Área solicitante', teToca: !!entrada.radicadoPorMi }
      : responsableDe(devuelta, ['editar', 'decidir']);
    return {
      ...base(devuelta),
      momento: esElEstudio ? 'redaccion' : 'tramite',
      titulo: `Corregir: ${devuelta.nombre}`,
      quien: r.quien,
      teToca: r.teToca,
      espera: 'La devolvieron con observaciones: hay que corregirla y enviarla otra vez',
    };
  }

  // ---------------------------------------------------- el estudio previo --
  if (estudio && estudio.aplica && !estaTerminada(estudio)) {
    if (estudio.estado !== 'EN_REVISION') {
      return {
        ...base(estudio),
        momento: 'redaccion',
        titulo: 'Redacción del estudio previo',
        quien: 'Área solicitante',
        teToca: !!entrada.radicadoPorMi,
        espera: null,
      };
    }

    const radicacion = pasos.find((p) => p.numeral === RADICACION) ?? {
      ...estudio,
      numeral: RADICACION,
    };

    if (!participacion.contratacion) {
      const roles = rolesQuePueden(responsables, 'editar', RADICACION);
      return {
        ...base(radicacion),
        momento: 'asignacion',
        titulo: 'Recibir el proceso en la Dirección',
        quien: radicacion.responsableCargo || unaDeEstas(roles) || 'Dirección de Contratación',
        teToca: puedoEn('editar', RADICACION),
        espera: 'Está en la bandeja de la Dirección y nadie lo ha recibido',
      };
    }

    const vacios = participacion.puestosVacios ?? [];
    if (vacios.length) {
      return {
        ...base(radicacion),
        momento: 'asignacion',
        titulo: 'Asignar los puestos del proceso',
        quien: participacion.contratacion.nombre,
        teToca: !!participacion.contratacion.esMio,
        espera: `Falta asignar: ${vacios.join(', ')}`,
      };
    }

    /*
     * La revisión es la ronda de la aprobación de la 3.1 (109): la decide el
     * escalón que espera. Aquí se nombra a quienes ocupan los puestos del
     * proceso; quién decide exactamente lo dice la pantalla de revisión.
     */
    const puestos = participacion.puestos ?? [];
    return {
      ...base(estudio),
      momento: 'revision',
      titulo: 'Revisión del estudio previo',
      quien: puestos.length ? puestos.map((x) => x.nombre).join(', ') : null,
      teToca: puestos.some((x) => x.esMio),
      espera: null,
    };
  }

  // -------------------------------------------------------- lo que sigue --
  const disponibles = actividadesDisponibles(pasos, { etapa10Abierta: entrada.etapa10Abierta });
  const pendientes = pasos.filter(
    (p) =>
      p.numeral !== ESTUDIO_PREVIO &&
      p.aplica &&
      p.construida &&
      !estaTerminada(p) &&
      !noDetiene(p),
  );

  const actual = pendientes.find((p) => disponibles.has(p.numeral));
  if (actual) {
    if (actual.estado === 'EN_REVISION') {
      const r = responsableDe(actual, ['aprobar', 'decidir']);
      return {
        ...base(actual),
        momento: 'revision',
        titulo: `Aprobar: ${actual.nombre}`,
        quien: r.quien,
        teToca: r.teToca,
        espera: 'Se envió y espera el visto bueno',
      };
    }

    const r = responsableDe(actual, ['editar', 'decidir']);
    return {
      ...base(actual),
      // Desde la reunión de inicio el contrato se ejecuta: los pagos no son un
      // trámite previo, son parte de la ejecución.
      momento: actual.etapa === 9 ? 'ejecucion' : 'tramite',
      titulo: actual.nombre,
      quien: r.quien,
      teToca: r.teToca,
      espera: null,
    };
  }

  // Quedan pendientes, pero ninguna se puede trabajar: se dice qué lo detiene.
  if (pendientes.length) {
    const primera = pendientes[0];
    const r = responsableDe(primera, ['editar', 'decidir']);
    return {
      ...base(primera),
      momento: 'tramite',
      titulo: primera.nombre,
      quien: r.quien,
      teToca: false,
      espera: motivoDelBloqueo(primera.numeral, pasos, { etapa10Abierta: entrada.etapa10Abierta }) ?? 'Esperando un paso anterior',
    };
  }

  /*
   * Solo quedan las que no cierran mientras dura el contrato —seguimiento,
   * reasignación, modificaciones—: el proceso no está detenido, se ejecuta.
   */
  const inicio = pasos.find((p) => p.numeral === INICIO_EJECUCION);
  /*
   * Con el expediente archivado (10.4) el proceso terminó, aunque el
   * seguimiento de la 9.2 nunca se haya cerrado: es el mismo criterio con el
   * que Expedientes lo da por cerrado, y sin él la lista seguía diciendo
   * «Contrato en ejecución» y «te toca» de un contrato ya liquidado.
   */
  const archivo = pasos.find((p) => p.numeral === NUMERAL_ARCHIVO);
  const archivado = !!archivo && estaTerminada(archivo);
  const enEjecucion = !archivado && pasos.some(
    (p) => noDetiene(p) && p.aplica && p.construida && !estaTerminada(p),
  );
  if (inicio && estaTerminada(inicio) && enEjecucion) {
    const seguimiento = pasos.find((p) => p.numeral === '9.2') ?? inicio;
    const r = responsableDe(seguimiento, ['editar']);
    return {
      ...base(seguimiento),
      momento: 'ejecucion',
      titulo: 'Contrato en ejecución',
      quien: r.quien,
      teToca: r.teToca,
      espera: null,
    };
  }

  return {
    ...base(null),
    momento: 'terminado',
    titulo: 'Proceso terminado',
    quien: null,
    teToca: false,
    espera: null,
  };
}

/**
 * El flujo a partir del catálogo del proceso (`GET /procesos/:id/actividades`).
 *
 * La 3.1 lleva el estado del estudio previo, igual que en el riel. `construida`
 * llega de fuera por lo mismo que en el listado: es el `TIENEN_PANEL` del
 * riel, y la secuencia tiene que saltar lo mismo en todas partes.
 */
export function pasosDelCatalogo(
  catalogo: {
    numeral: string;
    nombre: string;
    etapa: number;
    aplica?: boolean;
    estado?: string | null;
    actualizadoEn?: string | null;
    responsableCargo?: string | null;
    secuencia?: SecuenciaDelPaso | null;
  }[],
  estadoDelEstudio: string | null | undefined,
  construida: (numeral: string) => boolean,
): PasoConDatos[] {
  return catalogo.map((act) => ({
    numeral: act.numeral,
    nombre: act.nombre,
    etapa: act.etapa,
    estado: act.numeral === ESTUDIO_PREVIO ? (estadoDelEstudio ?? act.estado ?? null) : (act.estado ?? null),
    aplica: act.aplica !== false,
    construida: construida(act.numeral),
    actualizadoEn: act.actualizadoEn ?? null,
    responsableCargo: act.responsableCargo ?? null,
    secuencia: act.secuencia ?? null,
  }));
}

/**
 * A dónde pasa el proceso si se aprueba esa actividad.
 *
 * Es el «Radicador asignado: X» del módulo disciplinario, pero sin tener que
 * elegirlo: la secuencia ya sabe qué sigue y a quién le toca. Decirlo antes de
 * confirmar convierte la aprobación en un traspaso visible, en vez de un botón
 * después del cual el trabajo desaparece.
 */
export function situacionTrasAprobar(entrada: EntradaSituacion, numeral: string): Situacion {
  return situacionDelProceso({
    ...entrada,
    pasos: entrada.pasos.map((p) => (p.numeral === numeral ? { ...p, estado: 'APROBADO' } : p)),
  });
}

/** «Verificar disponibilidad presupuestal · Dirección Financiera», o el fin. */
export function destinoDeLaSituacion(s: Situacion): string {
  if (s.momento === 'terminado') return 'El proceso queda sin pasos pendientes';
  if (s.momento === 'negado' || s.momento === 'cancelado' || s.momento === 'desierto') {
    return 'El proceso termina';
  }
  return s.quien ? `${s.titulo} · ${s.quien}` : s.titulo;
}
