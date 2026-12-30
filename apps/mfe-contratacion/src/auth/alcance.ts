import { useEffect, useSyncExternalStore } from 'react';

import { contratacionService } from '../services/contratacionService';
import { AccionAlcance, AlcanceMio, AlcanceVista } from '../types';
import { tienePermiso } from './permisos';

/**
 * Qué puede hacer quien mira, y dónde (migración 083).
 *
 * Los permisos del módulo son cuatro acciones —ver, editar, aprobar,
 * decidir— y cada rol las tiene en unos lugares: una etapa entera, un punto,
 * un trámite o todo el módulo. La pantalla pregunta «¿puede editar la 4.2?» y
 * no «¿tiene `presupuesto.gestionar`?».
 *
 * La regla es la misma del backend (`auth/alcance.ts` del servicio) y se repite
 * aquí porque el microfrontend no puede importarlo; las pruebas de los dos
 * lados fijan los mismos casos para que no se separen.
 *
 * Esconder no es la protección —el guard sigue negando lo que corresponda—,
 * así que mientras el alcance no ha llegado, o si no se pudo leer, se responde
 * que sí, con el mismo criterio de `tienePermiso`: una pantalla vacía sin
 * explicación es peor que un botón de más.
 */

// ------------------------------------------------------------- la regla --

// Con tercer nivel para las intercaladas, como la 5.6.1 (migración 113).
const PATRON_NUMERAL = /^(\d{1,2})\.(\d{1,2})(?:\.\d{1,2})?$/;
const PATRON_ETAPA = /^E(\d{1,2})$/;
const TRAMITES = ['INC.1', 'INC.2', 'PAA', 'PAA.R', 'MOD', 'LIQ', 'CIE'];

const LA_SATISFACEN: Record<AccionAlcance, AccionAlcance[]> = {
  // Editar, aprobar o decidir en un punto implican verlo.
  ver: ['ver', 'editar', 'aprobar', 'decidir'],
  editar: ['editar'],
  aprobar: ['aprobar'],
  decidir: ['decidir'],
};

/** Bajo reserva legal (EFDS-1182): solo los cubre su propia casilla, no «todo el módulo». */
export const TRAMITES_RESERVADOS = ['INC.1', 'INC.2'];

/** Si un lugar de alcance cubre el destino. */
export function cubre(lugar: string, destino: string): boolean {
  if (TRAMITES_RESERVADOS.includes(destino)) return lugar === destino;
  if (lugar === 'TODO') return true;
  if (destino === 'TODO') return false;
  // Los trámites no cuelgan de ninguna etapa —el PAA no es de la 3—: solo su
  // fila o todo el módulo.
  if (TRAMITES.includes(destino)) return lugar === destino;
  // Una etapa entera solo la cubre una fila de etapa.
  if (PATRON_ETAPA.test(destino)) return lugar === destino;

  const punto = PATRON_NUMERAL.exec(destino);
  if (punto) return lugar === destino || lugar === `E${Number(punto[1])}`;
  return false;
}

/** Si con esos alcances se puede hacer la acción en el destino (o en alguna parte). */
export function puede(alcances: AlcanceVista[], accion: AccionAlcance, destino?: string): boolean {
  const validas = LA_SATISFACEN[accion];
  return alcances.some(
    (a) => validas.includes(a.accion) && (destino === undefined || cubre(a.lugar, destino)),
  );
}

// ------------------------------------------------------------ el almacén --

let actual: AlcanceMio | null = null;
let pedido: Promise<AlcanceMio | null> | null = null;
/** De quién es lo leído: la sesión que había cuando se pidió. */
let de: string | null = null;
const oyentes = new Set<() => void>();

const avisar = () => oyentes.forEach((o) => o());

/**
 * Quién tiene la sesión en el shell.
 *
 * El módulo no se vuelve a cargar al cerrar sesión y entrar con otra cuenta:
 * sin esto seguía respondiendo con el alcance de la primera persona, y al
 * abogado que entraba después de la gestora le decía «te toca» en lo que solo
 * ella puede diligenciar.
 */
function quienMira(): string | null {
  try {
    const sesion = (window as unknown as { __esap_auth_cache?: { id?: string; email?: string } })
      .__esap_auth_cache;
    return sesion?.id ?? sesion?.email ?? null;
  } catch {
    return null;
  }
}

/** Lo leído, si sigue siendo de quien mira. */
function vigente(): AlcanceMio | null {
  return de === quienMira() ? actual : null;
}

/** Lee el alcance de quien mira, una vez por sesión. */
export function cargarAlcance(): Promise<AlcanceMio | null> {
  if (pedido && de !== quienMira()) {
    actual = null;
    pedido = null;
  }
  if (!pedido) {
    const para = quienMira();
    de = para;
    // Dentro de la promesa y no antes: si pedirlo falla de forma síncrona, es
    // el mismo caso que un fallo de red y no debe tumbar el componente.
    pedido = Promise.resolve()
      .then(() => contratacionService.alcanceMio())
      .then((datos) => {
        // Si la sesión cambió mientras llegaba, ya no es de quien mira.
        if (de !== para) return null;
        actual = datos;
        avisar();
        return datos;
      })
      .catch(() => {
        // Sin alcance se responde que sí, y el guard sigue negando. Se deja
        // reintentar en la siguiente carga en vez de fijar el fallo.
        pedido = null;
        return null;
      });
  }
  return pedido;
}

/** Para las pruebas y para cuando el shell avisa de un cambio de sesión. */
export function olvidarAlcance(): void {
  actual = null;
  pedido = null;
  avisar();
}

/*
 * El shell avisa cuando entra o sale alguien. Se olvida lo leído y, si hay
 * alguien, se pide el suyo: las pantallas abiertas se repintan con él.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('esap:auth-user-changed', (evento) => {
    olvidarAlcance();
    if ((evento as CustomEvent<{ user?: unknown }>).detail?.user) void cargarAlcance();
  });
}

/** Para las pruebas: fija el alcance sin pedirlo. */
export function fijarAlcance(datos: AlcanceMio | null): void {
  de = quienMira();
  actual = datos;
  pedido = Promise.resolve(datos);
  avisar();
}

/** Si quien mira puede hacer la acción en el destino. Ante la duda, sí. */
export function puedeEn(accion: AccionAlcance, destino?: string): boolean {
  const suyo = vigente();
  if (!suyo) return true;
  return puede(suyo.alcances, accion, destino);
}

/**
 * Si tiene un permiso transversal (configurar, informes, ver todos…).
 *
 * Mientras el alcance no llega se cae a la sesión del shell, que ya traía
 * los permisos: esos cinco no cambiaron de código.
 */
export function tieneTransversal(permiso: string): boolean {
  const suyo = vigente();
  if (!suyo) return tienePermiso(permiso);
  return suyo.transversales.includes(permiso);
}

/**
 * El alcance dentro de un componente: se vuelve a pintar cuando llega.
 *
 * `puede` y `tiene` son las mismas funciones de arriba; el hook solo hace que
 * el componente se entere de que el alcance cambió.
 */
export function useAlcance() {
  const datos = useSyncExternalStore(
    (oyente) => {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
    vigente,
  );

  // Cada vez que se monta, y no solo la primera: si la sesión cambió sin
  // aviso, `cargarAlcance` lo nota y pide el de quien mira ahora.
  useEffect(() => {
    void cargarAlcance();
  }, []);

  return { cargado: datos !== null, puede: puedeEn, tiene: tieneTransversal };
}

/**
 * Las acciones que, además de editar, se ejercen dentro del panel de la actividad.
 *
 * Sale de los `@Puede` del backend: en estas actividades el trabajo mismo se
 * hace con `decidir` o `aprobar` —designar el comité evaluador, avalar la
 * cuenta de cobro—, y no solo en la revisión. Quien las tenga trabaja el
 * panel aunque no tenga `editar`. En el resto, aprobar y decidir se ejercen en
 * la revisión, y el panel es de quien edita.
 *
 * Si se agrega un endpoint de panel con otra acción, va aquí también: si no,
 * a quien solo tenga esa acción se le esconderían los botones que le tocan.
 */
export const ACCIONES_EN_EL_PANEL: Record<string, AccionAlcance[]> = {
  '6.2': ['decidir'],
  '7.3': ['decidir'],
  '8.1': ['decidir'],
  '8.2': ['decidir'],
  '8.4': ['aprobar'],
  '9.3': ['decidir'],
  '9.4': ['aprobar', 'decidir'],
  '9.5': ['aprobar', 'decidir'],
  '10.3': ['decidir'],
  '10.4': ['decidir'],
  'INC.2': ['decidir'],
  PAA: ['aprobar'],
  'PAA.R': ['decidir'],
};

/**
 * Si quien mira solo puede consultar la actividad: ninguna de las acciones con
 * que se trabaja su panel. Aprobar o decidir en la revisión no cuenta, porque
 * eso se hace en la pantalla de revisión y no aquí.
 */
export function soloPuedeVer(numeral: string, puedeAqui: typeof puedeEn = puedeEn): boolean {
  const acciones: AccionAlcance[] = ['editar', ...(ACCIONES_EN_EL_PANEL[numeral] ?? [])];
  return !acciones.some((accion) => puedeAqui(accion, numeral));
}

/**
 * Si quien mira solo mueve presupuesto: la Dirección Financiera.
 *
 * Ve el recorrido recortado a lo suyo: el RP, los pagos y el cierre. Se decide
 * por lo que *no* tiene: quien además diligencia el estudio previo o revisa en
 * la 3.4 trabaja procesos, y entonces el recorrido entero sí es su trabajo.
 *
 * Se ancla en el RP (8.3) y no en el CDP: desde la 103 el CDP se tramita por
 * fuera y lo carga el área, así que la 4.2 dejó de ser de la Financiera.
 *
 * `aprobar` se mira en la 3.4 y no en cualquier parte porque la Financiera
 * aprueba en la 9.5 —el respaldo de las modificaciones— sin dejar de ser solo
 * presupuesto.
 */
export function esSoloPresupuesto(puedeAqui: typeof puedeEn = puedeEn): boolean {
  return (
    puedeAqui('decidir', '8.3') &&
    !puedeAqui('editar', '3.1') &&
    !puedeAqui('aprobar', '3.4')
  );
}
