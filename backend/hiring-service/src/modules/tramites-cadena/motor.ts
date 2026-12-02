/**
 * Las cadenas de aprobación en los trámites de modificación y de liquidación
 * (157), sin base de datos.
 *
 * Antes cada trámite tenía sus dos cadenas fijas, con un abogado, un revisor o
 * una líder como únicos papeles y sin más acciones que aprobar, devolver al
 * que envió o negar. Ahora la revisión y el visto bueno de cada trámite son
 * plantillas del mismo catálogo que usan las actividades (Configuración ›
 * Cadenas de aprobación): quién decide, si deben aprobar todos, si el escalón
 * corrige mientras revisa y a quién devuelve se cambian sin tocar el código.
 *
 * Las reglas son las mismas de `cadena.ts`; aquí solo se adaptan a una ronda
 * que se guarda entera en un jsonb, con las decisiones de cada escalón dentro.
 */

import type {
  AccionEscalon,
  AlCorregir,
  EscalonConfigurado,
  EstadoEscalon,
  EstadoRonda,
} from '../../entities/cadena-aprobacion.entity';
import {
  DECISION_DE,
  DecisionPrevia,
  escalonCompleto,
  esResponsable,
  motivoParaNoCorregir,
  motivoParaNoDecidir,
  Quien,
  trasDecision,
  vigentes,
} from '../cadena-aprobacion/cadena';

/** Los trámites que se configuran aquí. El cierre no tiene cadenas: solo quién lo hace. */
export type TramiteConfigurable = 'MOD' | 'LIQ' | 'CIE';
export const TRAMITES_CONFIGURABLES: TramiteConfigurable[] = ['MOD', 'LIQ', 'CIE'];

export const NOMBRE_TRAMITE: Record<TramiteConfigurable, string> = {
  MOD: 'Modificaciones',
  LIQ: 'Liquidación',
  CIE: 'Cierre',
};

/** Los trámites que llevan revisión y visto bueno. */
export const CON_CADENAS: TramiteConfigurable[] = ['MOD', 'LIQ'];

export type FaseDeTramite = 'REVISION' | 'VISTO_BUENO';

/** Una decisión tomada en un escalón, guardada con él. */
export interface DecisionEnTramite {
  decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO';
  /** En qué vuelta del escalón se tomó (149): una devolución interna abre otra. */
  vuelta: number;
  por: string;
  porId: string | null;
  personaId: string | null;
  at: string;
  /** Si devolvió dentro de la cadena, a qué escalón. */
  devueltoA?: number | null;
  observaciones?: string | null;
}

/** Un escalón dentro de una ronda: la copia de la plantilla más lo que pasó. */
export interface EscalonDeTramite extends EscalonConfigurado {
  orden: number;
  estado: EstadoEscalon;
  vuelta: number;
  decisiones: DecisionEnTramite[];
}

/** Quién mira, en los términos de un trámite. */
export interface QuienEnTramite {
  usuarioId: string;
  nombre: string;
  personaId: string | null;
  roles: string[];
  /** Los puestos que ocupa en este trámite. */
  puestos: string[];
}

/** El `Quien` de las reglas de las cadenas: en un trámite no hay papeles del proceso. */
export function comoQuien(q: QuienEnTramite): Quien {
  return { roles: q.roles, personaId: q.personaId, papeles: [], puestos: q.puestos, usuarioId: q.usuarioId || null };
}

/** Los escalones de una ronda nueva: el primero espera, los demás todavía no. */
export function escalonesDeRonda(cadena: EscalonConfigurado[]): EscalonDeTramite[] {
  return cadena.map((e, i) => ({
    ...e,
    edicion: e.edicion ?? 'NO',
    devuelveAlArea: e.devuelveAlArea !== false,
    devuelveAEscalones: e.devuelveAEscalones ?? [],
    orden: i + 1,
    estado: i === 0 ? 'PENDIENTE' : 'BLOQUEADO',
    vuelta: 1,
    decisiones: [],
  }));
}

export function pendienteDe(escalones: EscalonDeTramite[]): EscalonDeTramite | undefined {
  return escalones.find((e) => e.estado === 'PENDIENTE');
}

/** Las decisiones que siguen valiendo: las de la vuelta en curso de cada escalón. */
export function decisionesVigentes(escalones: EscalonDeTramite[]): DecisionPrevia[] {
  const todas: DecisionPrevia[] = escalones.flatMap((e) =>
    (e.decisiones ?? []).map((d) => ({
      escalon: e.orden,
      decision: d.decision,
      personaId: d.personaId,
      usuarioId: d.porId,
      vuelta: d.vuelta,
    })),
  );
  return vigentes(todas, new Map(escalones.map((e) => [e.orden, e.vuelta ?? 1])));
}

/** Las reglas de las cadenas hablan de actividades; aquí es un trámite. */
const enTramite = (motivo: string | null) => motivo && motivo.replace(/la actividad/g, 'el trámite');

/** Si quien mira decide el escalón que espera. */
export function leToca(escalones: EscalonDeTramite[], quien: QuienEnTramite): boolean {
  const escalon = pendienteDe(escalones);
  return !!escalon && esResponsable(escalon, comoQuien(quien));
}

/** Por qué quien mira no puede tomar esta decisión, o `null`. */
export function motivoParaNoDecidirEnTramite(args: {
  escalones: EscalonDeTramite[];
  accion: AccionEscalon;
  quien: QuienEnTramite;
  permiteMismoAprobador: boolean;
  devolverA?: number | null;
}): string | null {
  const escalon = pendienteDe(args.escalones);
  if (!escalon) return 'La ronda no tiene ningún escalón pendiente de decidir';
  return enTramite(
    motivoParaNoDecidir({
      escalon,
      accion: args.accion,
      quien: comoQuien(args.quien),
      usuarioId: args.quien.usuarioId || null,
      previas: decisionesVigentes(args.escalones),
      permiteMismoAprobador: args.permiteMismoAprobador,
      devolverA: args.devolverA ?? null,
    }),
  );
}

/** Por qué quien mira no puede corregir los documentos mientras revisa, o `null`. */
export function motivoParaNoCorregirEnTramite(escalones: EscalonDeTramite[], quien: QuienEnTramite): string | null {
  const escalon = pendienteDe(escalones);
  if (!escalon) return 'Nadie está revisando el trámite ahora';
  return enTramite(
    motivoParaNoCorregir({
      escalon,
      quien: comoQuien(quien),
      usuarioId: quien.usuarioId || null,
      previas: decisionesVigentes(escalones),
      // En los trámites no hay formulario: «documentos y datos» corrige documentos.
      que: 'DOCUMENTOS',
    }),
  );
}

export type ResultadoDeLaRonda = 'SIGUE' | 'APROBADA' | 'DEVUELTA' | 'NEGADA';

export interface TrasDecidirEnTramite {
  escalones: EscalonDeTramite[];
  vuelveA: number[];
  ronda: EstadoRonda;
  escalonActual: number | null;
  resultado: ResultadoDeLaRonda;
  /** Si devolvió dentro de la cadena, a qué escalón: la ronda sigue. */
  devueltoA: number | null;
  /** El escalón al que le toca ahora, si cambió. */
  activado: number | null;
}

/**
 * Lo que una decisión, ya permitida, le hace a la ronda.
 *
 * Aprobar un escalón que exige a todos y aún no está completo solo anota la
 * aprobación. Devolver a un escalón anterior deja la ronda abierta y le abre
 * otra vuelta a los dos; devolver al que envió o negar la cierran.
 */
export function decidirEnTramite(args: {
  escalones: EscalonDeTramite[];
  vuelveA: number[];
  alCorregir: AlCorregir;
  accion: AccionEscalon;
  quien: QuienEnTramite;
  devolverA?: number | null;
  /** Las cuentas que ocupan los puestos del escalón que decide: cuentan con «todos». */
  ocupantes: string[];
  observaciones?: string | null;
  ahora: string;
}): TrasDecidirEnTramite {
  const escalon = pendienteDe(args.escalones);
  if (!escalon) throw new Error('La ronda no tiene escalón pendiente');

  const decision = DECISION_DE[args.accion];
  const completo =
    decision === 'APROBADO'
      ? escalonCompleto(
          escalon,
          decisionesVigentes(args.escalones),
          args.quien.personaId,
          args.ocupantes,
          args.quien.usuarioId || null,
        )
      : true;

  const tras = trasDecision(
    args.escalones.map((e) => e.orden),
    escalon.orden,
    decision,
    completo,
    { devolverA: decision === 'DEVUELTO' ? (args.devolverA ?? null) : null, alCorregir: args.alCorregir, vuelveA: args.vuelveA },
  );

  const escalones = args.escalones.map((e) => {
    const nuevo: EscalonDeTramite = { ...e, decisiones: [...(e.decisiones ?? [])] };
    if (e.orden === escalon.orden) {
      nuevo.decisiones.push({
        decision,
        vuelta: e.vuelta ?? 1,
        por: args.quien.nombre,
        porId: args.quien.usuarioId || null,
        personaId: args.quien.personaId,
        at: args.ahora,
        devueltoA: tras.devueltoA,
        observaciones: args.observaciones ?? null,
      });
    }
    const estado = tras.escalones.get(e.orden);
    if (estado) nuevo.estado = estado;
    if (tras.reactivados.includes(e.orden)) nuevo.vuelta = (e.vuelta ?? 1) + 1;
    return nuevo;
  });

  const resultado: ResultadoDeLaRonda =
    tras.ronda === 'EN_CURSO' ? 'SIGUE' : tras.ronda === 'APROBADA' ? 'APROBADA' : tras.ronda === 'DEVUELTA' ? 'DEVUELTA' : 'NEGADA';

  return {
    escalones,
    vuelveA: tras.vuelveA,
    ronda: tras.ronda,
    escalonActual: tras.escalonActual,
    resultado,
    devueltoA: tras.devueltoA,
    activado: tras.activado,
  };
}

/** Los escalones que no llegaron a decidir quedan anulados: la ronda se canceló. */
export function anularPendientes(escalones: EscalonDeTramite[]): EscalonDeTramite[] {
  return escalones.map((e) =>
    e.estado === 'PENDIENTE' || e.estado === 'BLOQUEADO' ? { ...e, estado: 'ANULADO' as const } : e,
  );
}

// ------------------------------------------------- la configuración --

/**
 * Por qué una plantilla no sirve para un trámite, en frases; vacío si sirve.
 *
 * En un trámite no hay «quien lleva el proceso» ni supervisor: los papeles no
 * dicen a nadie. Un puesto sirve si se asigna en los trámites, porque es el
 * asignador quien dice quién lo ocupa. La liquidación no se niega: o se
 * devuelve o el área desiste.
 */
export function problemasEnTramite(
  escalones: EscalonConfigurado[],
  opciones: {
    tramite: TramiteConfigurable;
    /** Ids de los puestos activos que se asignan en los trámites. */
    puestosDeTramite: Set<string>;
    nombresPuestos: Map<string, string>;
  },
): string[] {
  const problemas: string[] = [];
  escalones.forEach((e, i) => {
    const cual = `Escalón ${i + 1} (${e.nombre})`;
    if ((e.papeles ?? []).length) {
      problemas.push(
        `${cual}: los papeles del proceso no existen en un trámite; elige un puesto, un rol o una persona`,
      );
    }
    const ajenos = (e.puestos ?? []).filter((p) => !opciones.puestosDeTramite.has(p));
    if (ajenos.length) {
      problemas.push(
        `${cual}: ${ajenos.map((p) => opciones.nombresPuestos.get(p) ?? 'un puesto que ya no existe').join(', ')} no se ${
          ajenos.length === 1 ? 'asigna' : 'asignan'
        } en los trámites; márcalo en Configuración › Puestos o elige otro`,
      );
    }
    if (opciones.tramite === 'LIQ' && e.acciones.includes('NEGAR')) {
      problemas.push(`${cual}: la liquidación no se niega (se devuelve o el área desiste); quítale «Negar»`);
    }
  });
  return problemas;
}

/** Los puestos que nombra una cadena, sin repetir, en el orden en que aparecen. */
export function puestosDe(...cadenas: (EscalonConfigurado[] | null | undefined)[]): string[] {
  const vistos: string[] = [];
  for (const cadena of cadenas) {
    for (const e of cadena ?? []) for (const p of e.puestos ?? []) if (!vistos.includes(p)) vistos.push(p);
  }
  return vistos;
}

// ------------------------------------------------- lo que ve la pantalla --

/** Las acciones del escalón que quien mira puede tomar de verdad: las que el servicio no le rechazaría. */
export function accionesQuePuede(
  escalones: EscalonDeTramite[],
  permiteMismoAprobador: boolean,
  quien: QuienEnTramite,
): AccionEscalon[] {
  const escalon = pendienteDe(escalones);
  if (!escalon) return [];
  return escalon.acciones.filter((accion) => {
    // Devolver vale si puede a alguno: al que envió o a un escalón anterior.
    const destinos: (number | null)[] = accion === 'DEVOLVER' ? [null, ...(escalon.devuelveAEscalones ?? [])] : [null];
    return destinos.some(
      (devolverA) => motivoParaNoDecidirEnTramite({ escalones, accion, quien, permiteMismoAprobador, devolverA }) === null,
    );
  });
}

/** A quién puede devolver el escalón que espera: al que envió y a qué escalones anteriores. */
export function aQuienDevuelve(
  escalon: EscalonDeTramite | undefined,
  escalones: EscalonDeTramite[],
): { devuelveAlQueEnvio: boolean; devuelveAEscalones: { orden: number; nombre: string }[] } {
  if (!escalon || !escalon.acciones.includes('DEVOLVER')) return { devuelveAlQueEnvio: false, devuelveAEscalones: [] };
  return {
    devuelveAlQueEnvio: escalon.devuelveAlArea !== false,
    devuelveAEscalones: (escalon.devuelveAEscalones ?? [])
      .map((orden) => escalones.find((e) => e.orden === orden))
      .filter((e): e is EscalonDeTramite => !!e)
      .map((e) => ({ orden: e.orden, nombre: e.nombre })),
  };
}
