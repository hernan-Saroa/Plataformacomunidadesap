import { ConflictException } from '@nestjs/common';

import { TerritorialService } from '../acceso/territorial.service';
import { AsignacionesService } from '../asignaciones/asignaciones.service';
import { ConcertacionService } from '../concertacion/concertacion.service';
import { PermisosPtaService } from '../concertacion/permisos-pta.service';
import { DocenciaService } from '../docencia/docencia.service';
import { HorariosService } from '../horarios/horarios.service';
import { HorarioDocenteService } from '../portal-docente/horario-docente.service';
import { PortalDocenteService } from '../portal-docente/portal-docente.service';
import { tomarTurnoDeDocentes } from './en-transaccion';

/**
 * EFDS-2515 — Guardia: con una transacción abierta nadie pide OTRA conexión del pool.
 *
 * La fuente de datos es doble: por fuera de la transacción solo responde mientras no haya una
 * abierta. Si algo vuelve a consultar por fuera, la prueba falla nombrando la consulta. La carga real
 * (1 a 50 operaciones simultáneas con un pool de 10) está en `src/comun/concurrencia-2515.prueba.ts`.
 */
const ID = '11111111-1111-4111-8111-111111111111';

function fuenteVigilada() {
  let abiertas = 0;
  const fuera: string[] = [];
  const dentro: string[] = [];
  const responder = (sql: string): any[] => {
    if (/concertacion_docencia WHERE id_concertacion/.test(sql)) return [{ id_concertacion: ID, estado: 'ENVIADA', nivel: 'pregrado', franjas: [{ idGrupo: ID }] }];
    if (/AS periodo\s+FROM "academic-schedule"\.grupo/.test(sql)) return [{ periodo: '5' }];
    if (/AS vinculacion/.test(sql)) return [{ vinculacion: 'Cátedra', horasAsignables: 0 }];
    if (/id_oferta_cetap::text AS oferta/.test(sql)) return [{ id: ID, oferta: '9' }];
    if (/id_seccional, s\.id_seccional/.test(sql)) return [{ id: '3' }];
    return [];
  };
  const interno = { query: jest.fn(async (sql: string, _p?: any[]) => { dentro.push(sql); return responder(sql); }) };
  const externo = async (sql: string) => {
    if (abiertas) { fuera.push(sql); throw new Error(`Consulta por otra conexión: ${sql}`); }
    return responder(sql);
  };
  const abrir = async (fn: any) => {
    if (abiertas) { fuera.push('TRANSACCIÓN ANIDADA'); throw new Error('Transacción anidada en otra conexión'); }
    abiertas++;
    try { return await fn(interno); } finally { abiertas--; }
  };
  const ds: any = { query: jest.fn(externo), transaction: jest.fn(abrir) };
  return { ds, interno, fuera, dentro, abrir, externo };
}
const contrato: any = { calcularImpacto: jest.fn(async () => ({ horasImpacto: 10, factorVinculacion: 1, tipoExcepcion: null })) };

describe('EFDS-2515: una operación, una conexión', () => {
  afterEach(() => jest.restoreAllMocks());

  it('la asignación individual valida y escribe por la conexión del bloqueo', async () => {
    const f = fuenteVigilada();
    const s = new AsignacionesService(f.ds, contrato, new DocenciaService(f.ds, contrato));
    const p = AsignacionesService.prototype as any;
    jest.spyOn(p, 'cargarDocente').mockResolvedValue({ idDocente: ID, vinculacion: 'Cátedra', tope: 304 });
    // El grupo completo se lee por la conexión de la transacción: sin filas es un 404, ya DENTRO de ella.
    await expect(s.asignar({ idGrupo: ID, documento: '1' } as any)).rejects.toMatchObject({ status: 404 });
    expect(f.fuera).toEqual([]);
    expect(f.dentro.some((q) => q.includes('pg_advisory_xact_lock'))).toBe(true);
    expect(f.dentro.at(-1)).not.toMatch(/lock/);
  });

  it('la múltiple calcula el acumulado y escribe por la conexión del bloqueo', async () => {
    const f = fuenteVigilada();
    const s = new AsignacionesService(f.ds, contrato, new DocenciaService(f.ds, contrato));
    const p = AsignacionesService.prototype as any;
    jest.spyOn(p, 'cargarDocente').mockImplementation(async (d: any) => ({ idDocente: d, vinculacion: 'Cátedra', tope: 304 }));
    jest.spyOn(p, 'cargarGrupo').mockImplementation(async () => ({ idGrupo: ID, todas: [{}], seleccionadas: ['f'] }));
    jest.spyOn(p, 'evaluar').mockImplementation(async function (this: any, d: any) {
      await this.docencia.total(d.idDocente, 'Cátedra', null, ID); // el cálculo real del acumulado
      return { motivos: [] };
    });
    jest.spyOn(p, 'asignarFranjas').mockImplementation(async (m: any) => m.query('ESCRITURA'));
    const r = await s.asignarMultiple({ idGrupo: ID, asignaciones: [{ documento: 'b', franjas: ['f1'] }, { documento: 'a', franjas: ['f2'] }] });
    expect(r.asignado).toBe(true);
    expect(f.fuera).toEqual([]);
    expect(f.dentro.filter((q) => q === 'ESCRITURA')).toHaveLength(2);
    expect(f.dentro.filter((q) => q.includes('sesiones_de_franja') || q.includes('DISTINCT g.id_grupo'))).not.toHaveLength(0);
  });

  it('el tope del horario virtual y el de la toma se calculan por la conexión abierta', async () => {
    const f = fuenteVigilada();
    const docencia = new DocenciaService(f.ds, contrato);
    const horario = new HorarioDocenteService(f.ds, docencia) as any;
    await f.ds.transaction((m: any) => horario.exigirDentroDelTope(m, ID, ID, 'ASIG', null));
    const portal = new PortalDocenteService(f.ds, {} as any, docencia) as any;
    await f.ds.transaction((m: any) => portal.exigirDentroDelTope(m, ID, ID, null));
    expect(f.fuera).toEqual([]);
    expect(f.dentro.filter((q) => q.includes('DISTINCT g.id_grupo'))).toHaveLength(2);
  });

  it.each(['revisar', 'devolver'])('concertación: %s resuelve el alcance territorial por la conexión abierta', async (accion) => {
    const f = fuenteVigilada();
    const s = new ConcertacionService(f.ds, {} as any, {} as any, new TerritorialService(f.ds), new PermisosPtaService(f.ds)) as any;
    const puede = jest.spyOn(s, 'puede').mockReturnValue({ revisar: [], devolver: false, aprobar: false });
    await expect(accion === 'devolver' ? s.devolver(ID, ID, [], 'motivo') : s.revisar(ID, 'academica', ID, [], '123456')).rejects.toMatchObject({ status: 403 });
    expect(puede).toHaveBeenCalled();
    expect(f.fuera).toEqual([]);
    expect(f.dentro.some((q) => q.includes('auth.seccionales'))).toBe(true);
  });

  it('concertación: aprobar también', async () => {
    const f = fuenteVigilada();
    const base = f.interno.query.getMockImplementation()!;
    f.interno.query.mockImplementation(async (sql, p) => (await base(sql, p)).map((x) => ('estado' in x ? { ...x, estado: 'REVISADA' } : x)));
    const s = new ConcertacionService(f.ds, {} as any, {} as any, new TerritorialService(f.ds), new PermisosPtaService(f.ds)) as any;
    jest.spyOn(s, 'puede').mockReturnValue({ revisar: [], devolver: false, aprobar: false });
    await expect(s.aprobar(ID, ID, [], '123456')).rejects.toMatchObject({ status: 403 });
    expect(f.fuera).toEqual([]);
  });

  it('EFDS-2520: el lote toma el turno de grupo y aulas, y valida y escribe por la misma conexión', async () => {
    const f = fuenteVigilada();
    const s = new HorariosService({ manager: f.ds } as any, {} as any) as any;
    jest.spyOn(s, 'validarLoteCon').mockImplementation(async (_d: any, m: any) => { await m.query('VALIDACIÓN DEL LOTE'); return { valido: true }; });
    const validar = jest.spyOn(s, 'validarSesion').mockImplementation(async (d: any, _x: any, m: any) => { await m.query('VALIDACIÓN'); return d; });
    jest.spyOn(s, 'auditar').mockResolvedValue(undefined);
    jest.spyOn(s, 'horasGrupo').mockResolvedValue(null);
    await s.crearLote({ idGrupo: ID, dias: ['MARTES', 'LUNES'], horaInicio: '08:00', horaFin: '10:00', aulaCodigo: 'A-101' });
    expect(validar).toHaveBeenCalledTimes(2);
    expect(f.fuera).toEqual([]);
    const turno = f.interno.query.mock.calls.find(([q]) => q.includes('pg_advisory_xact_lock'));
    expect(turno?.[1]?.[0]).toEqual(expect.arrayContaining([`franjas-grupo:${ID}`, 'aula:A-101:LUNES', 'aula:A-101:MARTES']));
    expect(f.dentro.findIndex((q) => q.includes('pg_advisory_xact_lock'))).toBeLessThan(f.dentro.indexOf('VALIDACIÓN DEL LOTE'));
    expect(f.dentro.filter((q) => q.includes('INSERT'))).toHaveLength(2);
  });

  it('EFDS-2520: crear una sesión toma el turno antes de validar, por la conexión de la transacción', async () => {
    const f = fuenteVigilada();
    const repo = { create: (d: any) => d, save: jest.fn(async (d: any) => { await f.interno.query('INSERT franja'); return d; }) };
    (f.interno as any).getRepository = () => repo;
    const s = new HorariosService({ manager: f.ds } as any, {} as any) as any;
    jest.spyOn(s, 'validarSesion').mockImplementation(async (d: any, _x: any, m: any) => { await m.query('VALIDACIÓN'); return d; });
    await s.crearSesion({ idGrupo: ID, diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00', aulaCodigo: 'A-101' });
    expect(f.fuera).toEqual([]);
    expect(f.dentro.findIndex((q) => q.includes('pg_advisory_xact_lock'))).toBeLessThan(f.dentro.indexOf('VALIDACIÓN'));
    expect(f.dentro.indexOf('VALIDACIÓN')).toBeLessThan(f.dentro.indexOf('INSERT franja'));
  });

  it.each(['55P03', '40P01'])('si no consigue el turno (%s) responde 409 y no reintenta', async (code) => {
    const query = jest.fn(async (sql: string) => { if (sql.includes('pg_advisory')) throw Object.assign(new Error('x'), { code }); return []; });
    await expect(tomarTurnoDeDocentes({ query }, ['a'])).rejects.toBeInstanceOf(ConflictException);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
