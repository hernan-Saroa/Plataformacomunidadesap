import type { EscalonConfigurado } from '../../entities/cadena-aprobacion.entity';
import {
  accionesQuePuede,
  anularPendientes,
  aQuienDevuelve,
  decidirEnTramite,
  EscalonDeTramite,
  escalonesDeRonda,
  leToca,
  motivoParaNoCorregirEnTramite,
  motivoParaNoDecidirEnTramite,
  pendienteDe,
  problemasEnTramite,
  puestosDe,
  QuienEnTramite,
} from './motor';

const ABOGADO = 'puesto-abogado';
const REVISOR = 'puesto-revisor';

const escalon = (nombre: string, extra: Partial<EscalonConfigurado> = {}): EscalonConfigurado => ({
  nombre,
  roles: [],
  personas: [],
  papeles: [],
  puestos: [],
  reglaDecision: 'UNO',
  acciones: ['APROBAR', 'DEVOLVER'],
  edicion: 'NO',
  devuelveAlArea: true,
  devuelveAEscalones: [],
  ...extra,
});

/** La revisión de la modificación como la siembra la 157. */
const revisionDeLaModificacion = () =>
  escalonesDeRonda([
    escalon('Abogado', { puestos: [ABOGADO], acciones: ['APROBAR', 'DEVOLVER', 'NEGAR'], edicion: 'DOCUMENTOS' }),
    escalon('Revisor', {
      puestos: [REVISOR],
      acciones: ['APROBAR', 'DEVOLVER', 'NEGAR'],
      edicion: 'DOCUMENTOS',
      devuelveAlArea: false,
      devuelveAEscalones: [1],
    }),
  ]);

const quien = (usuarioId: string, puestos: string[] = [], roles: string[] = []): QuienEnTramite => ({
  usuarioId,
  nombre: usuarioId,
  personaId: null,
  roles,
  puestos,
});

const abogado = quien('u-abogado', [ABOGADO]);
const revisor = quien('u-revisor', [REVISOR]);

const decidir = (
  escalones: EscalonDeTramite[],
  accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR',
  q: QuienEnTramite,
  opciones: { devolverA?: number | null; vuelveA?: number[]; ocupantes?: string[] } = {},
) =>
  decidirEnTramite({
    escalones,
    vuelveA: opciones.vuelveA ?? [],
    alCorregir: 'DIRECTO',
    accion,
    quien: q,
    devolverA: opciones.devolverA ?? null,
    ocupantes: opciones.ocupantes ?? [q.usuarioId],
    ahora: '2026-12-01T10:00:00.000Z',
  });

describe('escalonesDeRonda', () => {
  it('el primero espera y los demás todavía no', () => {
    const ronda = revisionDeLaModificacion();
    expect(ronda.map((e) => [e.orden, e.estado, e.vuelta])).toEqual([
      [1, 'PENDIENTE', 1],
      [2, 'BLOQUEADO', 1],
    ]);
    expect(pendienteDe(ronda)?.nombre).toBe('Abogado');
  });
});

describe('decidirEnTramite', () => {
  it('aprobar pasa al siguiente y, en el último, aprueba la fase', () => {
    const tras1 = decidir(revisionDeLaModificacion(), 'APROBAR', abogado);
    expect(tras1).toMatchObject({ resultado: 'SIGUE', activado: 2 });
    expect(tras1.escalones[0].decisiones).toHaveLength(1);

    const tras2 = decidir(tras1.escalones, 'APROBAR', revisor);
    expect(tras2.resultado).toBe('APROBADA');
    expect(tras2.escalones.map((e) => e.estado)).toEqual(['APROBADO', 'APROBADO']);
  });

  it('el revisor le devuelve al abogado, que unifica y devuelve al área (pasos 4-6 del flujo)', () => {
    let tras = decidir(revisionDeLaModificacion(), 'APROBAR', abogado);
    tras = decidir(tras.escalones, 'DEVOLVER', revisor, { devolverA: 1 });
    expect(tras).toMatchObject({ resultado: 'SIGUE', devueltoA: 1, vuelveA: [2] });
    expect(pendienteDe(tras.escalones)?.nombre).toBe('Abogado');
    expect(tras.escalones.map((e) => e.vuelta)).toEqual([2, 2]);

    const alArea = decidir(tras.escalones, 'DEVOLVER', abogado, { vuelveA: tras.vuelveA });
    expect(alArea.resultado).toBe('DEVUELTA');
  });

  it('tras corregir lo devuelto vuelve directo a quien devolvió', () => {
    const jefe = quien('u-jefe', [], ['DIRECTORA_DE_CONTRATACION']);
    const vistoBueno = escalonesDeRonda([
      escalon('Revisor', { puestos: [REVISOR] }),
      escalon('Otro', { roles: ['GESTOR'] }),
      escalon('Jefe', { roles: ['DIRECTORA_DE_CONTRATACION'], devuelveAEscalones: [1] }),
    ]);
    let tras = decidir(vistoBueno, 'APROBAR', revisor);
    tras = decidir(tras.escalones, 'APROBAR', quien('u-gestor', [], ['GESTOR']));
    tras = decidir(tras.escalones, 'DEVOLVER', jefe, { devolverA: 1 });
    expect(pendienteDe(tras.escalones)?.nombre).toBe('Revisor');

    tras = decidir(tras.escalones, 'APROBAR', revisor, { vuelveA: tras.vuelveA });
    // El de en medio conserva su aprobación: le toca otra vez a la jefe.
    expect(pendienteDe(tras.escalones)?.nombre).toBe('Jefe');
  });

  it('con «todos», la fase no avanza hasta que aprueben todos los que ocupan el puesto', () => {
    const ronda = escalonesDeRonda([
      escalon('Dos abogados', { puestos: [ABOGADO, REVISOR], reglaDecision: 'TODOS' }),
    ]);
    const ocupantes = ['u-abogado', 'u-revisor'];
    const tras1 = decidir(ronda, 'APROBAR', abogado, { ocupantes });
    expect(tras1.resultado).toBe('SIGUE');
    expect(pendienteDe(tras1.escalones)?.nombre).toBe('Dos abogados');

    const tras2 = decidir(tras1.escalones, 'APROBAR', revisor, { ocupantes });
    expect(tras2.resultado).toBe('APROBADA');
  });

  it('negar cierra la ronda y anula a los que no decidieron', () => {
    const tras = decidir(revisionDeLaModificacion(), 'NEGAR', abogado);
    expect(tras.resultado).toBe('NEGADA');
    expect(tras.escalones.map((e) => e.estado)).toEqual(['NEGADO', 'ANULADO']);
  });
});

describe('motivoParaNoDecidirEnTramite', () => {
  it('decide solo quien ocupa el puesto del escalón', () => {
    const ronda = revisionDeLaModificacion();
    expect(motivoParaNoDecidirEnTramite({ escalones: ronda, accion: 'APROBAR', quien: revisor, permiteMismoAprobador: false })).toMatch(
      /No estás entre quienes deciden/,
    );
    expect(motivoParaNoDecidirEnTramite({ escalones: ronda, accion: 'APROBAR', quien: abogado, permiteMismoAprobador: false })).toBeNull();
  });

  it('un escalón que no devuelve al área tiene que elegir a qué escalón', () => {
    const ronda = decidir(revisionDeLaModificacion(), 'APROBAR', abogado).escalones;
    const base = { escalones: ronda, accion: 'DEVOLVER' as const, quien: revisor, permiteMismoAprobador: false };
    expect(motivoParaNoDecidirEnTramite(base)).toMatch(/no devuelve al área/);
    expect(motivoParaNoDecidirEnTramite({ ...base, devolverA: 1 })).toBeNull();
  });

  it('la misma persona no aprueba dos escalones de la ronda, y habla de trámites', () => {
    const doble = quien('u-doble', [ABOGADO, REVISOR]);
    const ronda = decidir(revisionDeLaModificacion(), 'APROBAR', doble).escalones;
    expect(motivoParaNoDecidirEnTramite({ escalones: ronda, accion: 'APROBAR', quien: doble, permiteMismoAprobador: false })).toMatch(
      /Ya aprobaste un escalón anterior/,
    );
    expect(
      motivoParaNoDecidirEnTramite({
        escalones: escalonesDeRonda([escalon('Solo aprueba', { puestos: [ABOGADO], acciones: ['APROBAR'] })]),
        accion: 'DEVOLVER',
        quien: abogado,
        permiteMismoAprobador: false,
      }),
    ).toBe('Este escalón no puede devolver el trámite');
  });
});

describe('lo que ve la pantalla', () => {
  it('ofrece solo las acciones que el servicio aceptaría, y a quién devolver', () => {
    const ronda = decidir(revisionDeLaModificacion(), 'APROBAR', abogado).escalones;
    expect(leToca(ronda, revisor)).toBe(true);
    expect(leToca(ronda, abogado)).toBe(false);
    expect(accionesQuePuede(ronda, false, revisor)).toEqual(['APROBAR', 'DEVOLVER', 'NEGAR']);
    expect(aQuienDevuelve(pendienteDe(ronda), ronda)).toEqual({
      devuelveAlQueEnvio: false,
      devuelveAEscalones: [{ orden: 1, nombre: 'Abogado' }],
    });
  });

  it('corrige el escalón que espera si su escalón corrige, y no después de aprobar', () => {
    const ronda = revisionDeLaModificacion();
    expect(motivoParaNoCorregirEnTramite(ronda, abogado)).toBeNull();
    expect(motivoParaNoCorregirEnTramite(ronda, revisor)).toMatch(/No estás entre quienes deciden/);

    const sinCorregir = escalonesDeRonda([escalon('Jefe', { roles: ['JEFE'] })]);
    expect(motivoParaNoCorregirEnTramite(sinCorregir, quien('u-jefe', [], ['JEFE']))).toMatch(/no corrige/);
  });

  it('anular deja como anulados a los que esperaban', () => {
    expect(anularPendientes(revisionDeLaModificacion()).map((e) => e.estado)).toEqual(['ANULADO', 'ANULADO']);
  });
});

describe('problemasEnTramite', () => {
  const opciones = {
    tramite: 'LIQ' as const,
    puestosDeTramite: new Set([ABOGADO]),
    nombresPuestos: new Map([
      [ABOGADO, 'Abogado estructurador'],
      ['puesto-sector', 'Revisor del sector'],
    ]),
  };

  it('una plantilla de trámites no da problemas', () => {
    expect(problemasEnTramite([escalon('Abogado', { puestos: [ABOGADO] })], opciones)).toEqual([]);
  });

  it('no sirven los papeles del proceso, los puestos que no son de trámites ni negar una liquidación', () => {
    const problemas = problemasEnTramite(
      [
        escalon('Supervisor', { papeles: ['SUPERVISOR'] }),
        escalon('Sector', { puestos: ['puesto-sector'] }),
        escalon('Jefe', { roles: ['JEFE'], acciones: ['APROBAR', 'NEGAR'] }),
      ],
      opciones,
    );
    expect(problemas).toHaveLength(3);
    expect(problemas[0]).toMatch(/papeles del proceso/);
    expect(problemas[1]).toMatch(/Revisor del sector no se asigna en los trámites/);
    expect(problemas[2]).toMatch(/no se niega/);
    // En modificaciones negar sí vale.
    expect(problemasEnTramite([escalon('Jefe', { roles: ['JEFE'], acciones: ['APROBAR', 'NEGAR'] })], { ...opciones, tramite: 'MOD' })).toEqual([]);
  });

  it('los puestos que nombran las cadenas, sin repetir', () => {
    expect(puestosDe([escalon('a', { puestos: [ABOGADO] })], [escalon('b', { puestos: [REVISOR, ABOGADO] })], null)).toEqual([
      ABOGADO,
      REVISOR,
    ]);
  });
});
