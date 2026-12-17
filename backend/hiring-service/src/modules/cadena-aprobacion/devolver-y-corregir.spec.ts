import {
  DecisionPrevia,
  Quien,
  motivoParaNoCorregir,
  motivoParaNoDecidir,
  trasDecision,
  validarEscalones,
  vigentes,
} from './cadena';

/**
 * Corregir mientras se revisa y devolver dentro de la cadena (migración 149).
 *
 * El caso del cliente: la cadena de la 3.1 es estructurador (1), abogado
 * revisor (2), abogado estructurador (3) y jefa (4). La jefa le devuelve al
 * estructurador para que corrija algo pequeño; él corrige y aprueba, y vuelve
 * a la jefa sin pasar otra vez por los demás. Si hace falta, él se lo devuelve
 * al área.
 */

const ORDENES = [1, 2, 3, 4];

const base = {
  nombre: 'Escalón',
  roles: ['JEFE'],
  acciones: ['APROBAR', 'DEVOLVER'],
};

describe('validarEscalones: a quién devuelve y qué corrige', () => {
  it('sin datos nuevos, como antes: no corrige y devuelve al área', () => {
    const { escalones, problemas } = validarEscalones([base]);
    expect(problemas).toEqual([]);
    expect(escalones[0]).toMatchObject({ edicion: 'NO', devuelveAlArea: true, devuelveAEscalones: [] });
  });

  it('guarda los destinos anteriores, sin repetir y en orden', () => {
    const { escalones, problemas } = validarEscalones([
      base,
      base,
      { ...base, devuelveAEscalones: [2, 1, 2], edicion: 'DOCUMENTOS_Y_DATOS' },
    ]);
    expect(problemas).toEqual([]);
    expect(escalones[2]).toMatchObject({ devuelveAEscalones: [1, 2], edicion: 'DOCUMENTOS_Y_DATOS' });
  });

  it('no deja devolver a sí mismo ni a uno posterior', () => {
    const { problemas } = validarEscalones([base, { ...base, devuelveAEscalones: [2] }, base]);
    expect(problemas.join(' ')).toMatch(/escalón 2 solo puede devolver a escalones anteriores/);
  });

  it('el escalón 1 solo devuelve al área', () => {
    const { problemas } = validarEscalones([{ ...base, devuelveAEscalones: [1] }]);
    expect(problemas.join(' ')).toMatch(/escalón 1 solo puede devolver al área/);
  });

  it('quien puede devolver tiene que decir a quién', () => {
    const { problemas } = validarEscalones([base, { ...base, devuelveAlArea: false }]);
    expect(problemas.join(' ')).toMatch(/no dice a quién/);
  });

  it('sin la acción de devolver, los destinos no se guardan', () => {
    const { escalones, problemas } = validarEscalones([
      base,
      { ...base, acciones: ['APROBAR'], devuelveAEscalones: [1], devuelveAlArea: false },
    ]);
    expect(problemas).toEqual([]);
    expect(escalones[1]).toMatchObject({ devuelveAlArea: true, devuelveAEscalones: [] });
  });

  it('una edición que no existe se dice', () => {
    const { problemas } = validarEscalones([{ ...base, edicion: 'TODO' }]);
    expect(problemas.join(' ')).toMatch(/corrige algo que no existe/);
  });
});

describe('trasDecision: devolver dentro de la cadena', () => {
  it('la jefa devuelve al estructurador: la ronda sigue y él decide otra vez', () => {
    const tras = trasDecision(ORDENES, 4, 'DEVUELTO', true, { devolverA: 3, alCorregir: 'DIRECTO', vuelveA: [] });
    expect(tras.ronda).toBe('EN_CURSO');
    expect(tras.actividad).toBe('EN_REVISION');
    expect(tras.escalonActual).toBe(3);
    expect(tras.devueltoA).toBe(3);
    expect(tras.escalones.get(3)).toBe('PENDIENTE');
    expect(tras.escalones.get(4)).toBe('BLOQUEADO');
    expect(tras.reactivados.sort()).toEqual([3, 4]);
    expect(tras.vuelveA).toEqual([4]);
    expect(tras.aprobacionDefinitiva).toBe(false);
  });

  it('directo: al aprobar lo corregido vuelve a la jefa, sin pasar por los de en medio', () => {
    // La jefa le devolvió al escalón 1: el 2 y el 3 conservan su aprobación.
    const devuelto = trasDecision(ORDENES, 4, 'DEVUELTO', true, { devolverA: 1, alCorregir: 'DIRECTO' });
    expect(devuelto.escalones.has(2)).toBe(false);
    expect(devuelto.escalones.has(3)).toBe(false);

    const aprueba = trasDecision(ORDENES, 1, 'APROBADO', true, { vuelveA: devuelto.vuelveA, alCorregir: 'DIRECTO' });
    expect(aprueba.escalonActual).toBe(4);
    expect(aprueba.escalones.get(4)).toBe('PENDIENTE');
    expect(aprueba.vuelveA).toEqual([]);
    expect(aprueba.aprobacionDefinitiva).toBe(false);
  });

  it('en orden: los de en medio vuelven a esperar y deciden otra vez', () => {
    const devuelto = trasDecision(ORDENES, 4, 'DEVUELTO', true, { devolverA: 1, alCorregir: 'EN_ORDEN' });
    expect(devuelto.escalones.get(2)).toBe('BLOQUEADO');
    expect(devuelto.escalones.get(3)).toBe('BLOQUEADO');
    expect(devuelto.reactivados.sort()).toEqual([1, 2, 3, 4]);
    expect(devuelto.vuelveA).toEqual([]);

    const aprueba = trasDecision(ORDENES, 1, 'APROBADO', true, { vuelveA: [], alCorregir: 'EN_ORDEN' });
    expect(aprueba.escalonActual).toBe(2);
  });

  it('devoluciones encadenadas: se regresa a cada uno en el orden inverso', () => {
    const a = trasDecision(ORDENES, 4, 'DEVUELTO', true, { devolverA: 3, vuelveA: [] });
    const b = trasDecision(ORDENES, 3, 'DEVUELTO', true, { devolverA: 2, vuelveA: a.vuelveA });
    expect(b.vuelveA).toEqual([4, 3]);

    const c = trasDecision(ORDENES, 2, 'APROBADO', true, { vuelveA: b.vuelveA });
    expect(c.escalonActual).toBe(3);
    expect(c.vuelveA).toEqual([4]);

    const d = trasDecision(ORDENES, 3, 'APROBADO', true, { vuelveA: c.vuelveA });
    expect(d.escalonActual).toBe(4);
    expect(d.vuelveA).toEqual([]);

    const e = trasDecision(ORDENES, 4, 'APROBADO', true, { vuelveA: d.vuelveA });
    expect(e.aprobacionDefinitiva).toBe(true);
  });

  it('el estructurador se lo devuelve al área: se cierra como siempre', () => {
    const tras = trasDecision(ORDENES, 3, 'DEVUELTO', true, { devolverA: null, vuelveA: [4] });
    expect(tras.ronda).toBe('DEVUELTA');
    expect(tras.actividad).toBe('DEVUELTO');
    expect(tras.escalones.get(4)).toBe('ANULADO');
    expect(tras.vuelveA).toEqual([]);
    expect(tras.devueltoA).toBeNull();
  });

  it('sin opciones se comporta como antes de la 149', () => {
    const tras = trasDecision(ORDENES, 2, 'DEVUELTO', true);
    expect(tras.ronda).toBe('DEVUELTA');
    expect(tras.reactivados).toEqual([]);
  });
});

describe('vigentes: lo de una vuelta anterior ya no cuenta', () => {
  const previas: DecisionPrevia[] = [
    { escalon: 3, decision: 'APROBADO', personaId: 'p3', usuarioId: 'u3', vuelta: 1 },
    { escalon: 2, decision: 'APROBADO', personaId: 'p2', usuarioId: 'u2', vuelta: 1 },
    { escalon: 4, decision: 'DEVUELTO', personaId: 'p4', usuarioId: 'u4', vuelta: 1 },
  ];

  it('el escalón reactivado olvida su aprobación; los demás la conservan', () => {
    const v = vigentes(previas, new Map([[2, 1], [3, 2], [4, 2]]));
    expect(v.map((d) => d.escalon)).toEqual([2]);
  });

  it('sin vuelta guardada es la primera', () => {
    const v = vigentes([{ escalon: 1, decision: 'APROBADO', personaId: null, usuarioId: 'u' }], new Map());
    expect(v).toHaveLength(1);
  });
});

const jefa: Quien = { roles: ['JEFE'], personaId: 'pj', papeles: [], puestos: [], usuarioId: 'uj' };

const escalonJefa = {
  orden: 4,
  estado: 'PENDIENTE' as const,
  roles: ['JEFE'],
  personas: [],
  papeles: [],
  puestos: [],
  reglaDecision: 'UNO' as const,
  acciones: ['APROBAR', 'DEVOLVER'] as ('APROBAR' | 'DEVOLVER')[],
  devuelveAlArea: true,
  devuelveAEscalones: [3],
};

describe('motivoParaNoDecidir: a dónde puede devolver', () => {
  const decidir = (devolverA: number | null, cambios: Partial<typeof escalonJefa> = {}) =>
    motivoParaNoDecidir({
      escalon: { ...escalonJefa, ...cambios },
      accion: 'DEVOLVER',
      quien: jefa,
      usuarioId: 'uj',
      previas: [],
      permiteMismoAprobador: false,
      devolverA,
    });

  it('a un escalón configurado, sí', () => expect(decidir(3)).toBeNull());
  it('a uno que no está configurado, no', () => expect(decidir(2)).toMatch(/no puede devolver al escalón 2/));
  it('al área, si la tiene', () => expect(decidir(null)).toBeNull());
  it('al área, no si se la quitaron', () =>
    expect(decidir(null, { devuelveAlArea: false })).toMatch(/no devuelve al área/));

  it('quien aprobó en una vuelta anterior puede volver a aprobar en la nueva', () => {
    const motivo = motivoParaNoDecidir({
      escalon: { ...escalonJefa, orden: 3 },
      accion: 'APROBAR',
      quien: jefa,
      usuarioId: 'uj',
      // Ya filtradas: su aprobación de la vuelta 1 no viene.
      previas: vigentes([{ escalon: 3, decision: 'APROBADO', personaId: 'pj', usuarioId: 'uj', vuelta: 1 }], new Map([[3, 2]])),
      permiteMismoAprobador: false,
    });
    expect(motivo).toBeNull();
  });
});

describe('motivoParaNoCorregir', () => {
  const corregir = (cambios: Record<string, unknown> = {}, que: 'DOCUMENTOS' | 'DATOS' = 'DOCUMENTOS', previas: DecisionPrevia[] = []) =>
    motivoParaNoCorregir({
      escalon: { ...escalonJefa, edicion: 'DOCUMENTOS_Y_DATOS', ...cambios } as any,
      quien: jefa,
      usuarioId: 'uj',
      previas,
      que,
    });

  it('el escalón que revisa y puede corregir, corrige', () => expect(corregir()).toBeNull());
  it('sin edición configurada, no', () => expect(corregir({ edicion: 'NO' })).toMatch(/no corrige/));
  it('sin edición guardada (cadenas de antes), no', () => expect(corregir({ edicion: undefined })).toMatch(/no corrige/));
  it('solo documentos no deja cambiar los datos', () =>
    expect(corregir({ edicion: 'DOCUMENTOS' }, 'DATOS')).toMatch(/solo los documentos/));
  it('si no le toca, no', () => expect(corregir({ estado: 'BLOQUEADO' })).toMatch(/Solo corrige el escalón/));
  it('si no es de su escalón, no', () => expect(corregir({ roles: ['OTRO'] })).toMatch(/No estás entre/));
  it('si ya aprobó en esta vuelta, no', () =>
    expect(
      corregir({}, 'DOCUMENTOS', [{ escalon: 4, decision: 'APROBADO', personaId: 'pj', usuarioId: 'uj' }]),
    ).toMatch(/Ya aprobaste/));
});
