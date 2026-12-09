/**
 * Resolución de la situación administrativa para decidir asignabilidad — EFDS-1372.
 *
 * ⚠️ COPIA SINCRONIZADA. La autoridad de esta clasificación es el contrato
 * PROG↔PTA (`academic-work-plan-service/.../situacion-administrativa.*`). No se
 * puede importar entre microservicios, así que se refleja aquí, igual que
 * `nivel-academico.ts` refleja `POSGRADO_PROGRAMA_TIPOS`. Si cambia la lista del
 * contrato, hay que cambiarla aquí; el canario del agregado sobre datos reales
 * está para delatar la divergencia.
 *
 * ⚠️ SE DECIDE SOBRE EL CAMPO ESTRUCTURADO. `situacionCategoria` es un valor
 * cerrado que el PTA ya pobló al ingerir el RUND; la asignabilidad se resuelve
 * sobre él. El texto libre (`descripcion`) solo aporta lo que no está
 * estructurado: la vigencia ("hasta 1-10-2026"). Fue justo la lección de los 4
 * cargos directivos, cuyo texto trae el nombre del cargo y ninguna señal de que
 * están en servicio: decidir por texto los mandaba al fail-closed.
 *
 * ⚠️ FAIL-CLOSED: categoría vacía o no reconocida ⇒ NO asignable. Asignarle carga
 * a un docente en un estado desconocido es peor que pedir revisión manual.
 */

export interface SituacionResuelta {
  categoria: string | null;
  asignable: boolean;
  motivo: string | null;
  vigenteHasta: string | null;
  /** Se puede asignar, pero la decanatura debe saberlo (hoy: sin situación en el RUND). */
  aviso: string | null;
}

/** Texto único del aviso: lo muestran los candidatos y el modal de asignación. */
export const AVISO_SIN_SITUACION = 'Sin situación administrativa registrada en el RUND';


/**
 * ¿Es asignable un docente SIN situación registrada en el RUND?
 *
 * Por defecto SÍ, CON AVISO (decisión de Tomás, tras la Ronda 3b): hoy caen aquí los
 * 80 catedráticos extraídos del histórico, Cátedra es el 63 % de la programación real
 * y no hay un solo catedrático en el RUND. Es un vacío de DATOS, no de reglas: no se
 * inventa un estado que el RUND no tiene — se deja asignar y se avisa
 * («Sin situación administrativa registrada en el RUND»). Las demás reglas (área,
 * escalafón, cruces, tope) siguen aplicando. PROG_SIN_DATO_ASIGNABLE=false vuelve a
 * bloquearlos. Se lee en cada llamada, no al cargar el módulo.
 */
export function sinDatoAsignable(): boolean {
  return String(process.env.PROG_SIN_DATO_ASIGNABLE ?? '').trim().toLowerCase() !== 'false';
}

/** Categorías del RUND que impiden asignar, reconocidas por patrón (sin tildes). */
const NO_ASIGNABLES: { categoria: string; motivo: string; patrones: string[] }[] = [
  { categoria: 'ano_sabatico', motivo: 'El docente se encuentra en año sabático', patrones: ['sabatico'] },
  // Cubre comisión de servicios, de estudios y la forma corta "En comisión".
  { categoria: 'comision', motivo: 'El docente se encuentra en comisión', patrones: ['comision'] },
];

/** Categorías que SÍ permiten asignar. Se listan las CATEGORÍAS, no frases libres. */
const ASIGNABLES = [
  'servicio activo',
  'no aplica',
  'periodo de prueba',
  'dedicacion exclusiva',
  'cargo directivo',
];

/**
 * Categoría de vinculación para elegir el tope (RN-04). Es clasificación de un
 * DATO del RUND (como `situacionCategoria`), no cálculo de horas: el cálculo va
 * por el contrato. El factor de horas (×3/×1) vive en el contrato; aquí solo se
 * distingue al catedrático, cuyo tope transversal es 304 h.
 */
export function categoriaVinculacion(v: string | null | undefined): 'CARRERA' | 'OCASIONAL' | 'CATEDRA' {
  const n = normalizar(v);
  if (n.includes('catedra') || n === 'hc') return 'CATEDRA';
  if (n.includes('carrera')) return 'CARRERA';
  return 'OCASIONAL';
}

/** Sin tildes, minúsculas, espacios colapsados. */
function normalizar(texto: string | null | undefined): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .trim();
}

/** Extrae "hasta 1-10-2026" / "hasta 17/07/2025" → ISO, o null. */
export function extraerVigencia(texto: string | null | undefined): string | null {
  const m = normalizar(texto).match(/hasta\s+(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!m) return null;
  const [, d, mes, anio] = m;
  const dia = Number(d);
  const numMes = Number(mes);
  if (dia < 1 || dia > 31 || numMes < 1 || numMes > 12) return null;
  return `${anio}-${String(numMes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Una situación con vigencia vencida ya no bloquea. Sin vigencia, se asume vigente. */
export function sigueVigente(vigenteHasta: string | null, hoy: Date = new Date()): boolean {
  if (!vigenteHasta) return true;
  const fin = new Date(`${vigenteHasta}T23:59:59`);
  if (Number.isNaN(fin.getTime())) return true;
  return fin.getTime() >= hoy.getTime();
}

/**
 * Resuelve la asignabilidad sobre la categoría estructurada.
 *
 * @param categoria    `situacionCategoria`: el campo ESTRUCTURADO del RUND.
 * @param descripcion  texto libre; solo se usa para la vigencia.
 * @param hoy          fecha de referencia, inyectable para pruebas.
 */
export function resolverSituacion(
  categoria: string | null | undefined,
  descripcion: string | null | undefined,
  hoy: Date = new Date(),
): SituacionResuelta {
  const cat = normalizar(categoria);
  const vigenteHasta = extraerVigencia(descripcion);

  // Sin categoría: FALTA EL DATO. No es lo mismo que "el dato dice que no".
  // Bloquea por defecto, pero se distingue para que el motivo sea honesto y
  // para poder habilitarlo por parámetro sin tocar el resto de la clasificación.
  if (!cat) {
    const asignable = sinDatoAsignable();
    return {
      categoria: 'sin_dato',
      asignable,
      motivo: asignable
        ? null
        : 'Falta información del RUND: el docente no tiene situación administrativa registrada',
      vigenteHasta,
      aviso: asignable ? AVISO_SIN_SITUACION : null,
    };
  }

  // 1. ¿La categoría impide asignar?
  for (const s of NO_ASIGNABLES) {
    if (!s.patrones.some((p) => cat.includes(p))) continue;
    // La vigencia manda: si ya venció, deja de bloquear.
    if (!sigueVigente(vigenteHasta, hoy)) {
      return { categoria: s.categoria, asignable: true, motivo: null, vigenteHasta, aviso: null };
    }
    return {
      categoria: s.categoria,
      asignable: false,
      motivo: vigenteHasta ? `${s.motivo} hasta el ${vigenteHasta}` : s.motivo,
      vigenteHasta,
      aviso: null,
    };
  }

  // 2. ¿Es una categoría reconocida que sí permite asignar?
  const asignable = ASIGNABLES.find((s) => cat.includes(s));
  if (asignable) {
    return { categoria: asignable.replace(/ /g, '_'), asignable: true, motivo: null, vigenteHasta, aviso: null };
  }

  // 3. No reconocida. Fail-closed: revisión manual antes de asumir.
  return {
    categoria: null,
    asignable: false,
    motivo:
      'La situación administrativa del docente no está clasificada y requiere revisión '
      + 'antes de asignarle carga',
    vigenteHasta,
    aviso: null,
  };
}

/** Evalúa la situación durante el ciclo programado, con límites inclusivos. */
export function resolverSituacionEnGrupo(
  categoria: string | null | undefined,
  descripcion: string | null | undefined,
  grupo: { fechaInicio: string | null; fechaFin: string | null },
): SituacionResuelta {
  // Sin ciclo, RN-10 informa el bloqueo. No se sustituye por la fecha actual.
  const referencia = new Date(`${grupo.fechaInicio || '0001-01-01'}T00:00:00`);
  const situacion = resolverSituacion(categoria, descripcion, referencia);
  if (!situacion.asignable && ['ano_sabatico', 'comision'].includes(situacion.categoria || '')) {
    // El RUND suele traer solo «hasta». No se infiere un inicio de la fecha de resolución.
    const desde = normalizar(descripcion).match(/desde\s+(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (desde && grupo.fechaFin) {
      const inicio = `${desde[3]}-${desde[2].padStart(2, '0')}-${desde[1].padStart(2, '0')}`;
      const fecha = new Date(`${inicio}T00:00:00Z`);
      if (!Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === inicio
        && (!situacion.vigenteHasta || inicio <= situacion.vigenteHasta)
        && grupo.fechaFin < inicio) {
        return { ...situacion, asignable: true, motivo: null };
      }
    }
  }
  return situacion;
}
