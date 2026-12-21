import { MacroDocenteService } from './macro-docente.service';
import {
  claveHistorial,
  esTablaRundInexistente,
  leerHistorialRund,
  opcionesHistorialPeriodo,
  paginarHistorialPeriodo,
  periodosHistorialRund,
  reiniciarDisponibilidadRund,
} from './macro-docente-historial';

/** REQ-RUND-F016: el Macro Docente muestra también el historial que el PTA escribe en el RUND, sin repetir filas. */
const tablaInexistente = () => Object.assign(
  new Error('relation "academic_work_plan.RundHistorialAcademico" does not exist'), { code: '42P01' },
);

describe('Macro Docente + historial escrito por el PTA (REQ-RUND-F016)', () => {
  beforeEach(() => reiniciarDisponibilidadRund());

  describe('claveHistorial', () => {
    it('ignora tildes, mayúsculas y espacios; usa el código y, si falta, el nombre', () => {
      expect(claveHistorial('d1', '2026-2', ' Administración Pública ', 'gp-101', 'Gestión'))
        .toBe(claveHistorial('d1', '2026-2', 'ADMINISTRACION PUBLICA', 'GP-101', 'Otro nombre'));
      expect(claveHistorial('d1', '2026-2', 'P', null, 'Ética')).toBe(claveHistorial('d1', '2026-2', 'P', '', 'ETICA'));
    });

    it('distingue docente, periodo, programa y asignatura', () => {
      const base = claveHistorial('d1', '2026-2', 'P', 'A1', 'x');
      expect(claveHistorial('d2', '2026-2', 'P', 'A1', 'x')).not.toBe(base);
      expect(claveHistorial('d1', '2026-1', 'P', 'A1', 'x')).not.toBe(base);
      expect(claveHistorial('d1', '2026-2', 'Q', 'A1', 'x')).not.toBe(base);
      expect(claveHistorial('d1', '2026-2', 'P', 'A2', 'x')).not.toBe(base);
    });
  });

  describe('consulta paginada por periodo', () => {
    const filtros = { periodo: '2026-2' };

    it('une los PTA en firme con RundHistorialAcademico y excluye lo que ya sale de un PTA', async () => {
      const db = { query: jest.fn().mockResolvedValue([]) };
      await paginarHistorialPeriodo(db, ['Aprobado'], filtros, 50, 0);
      const sql = String(db.query.mock.calls[0][0]);
      expect(sql).toContain('FROM filas_pta');
      expect(sql).toContain('UNION ALL');
      expect(sql).toContain('academic_work_plan."RundHistorialAcademico"');
      expect(sql).toContain('NOT EXISTS');
      expect(sql).toContain('LIMIT $7 OFFSET $8');
      expect(db.query.mock.calls[0][1]).toEqual([['Aprobado'], '2026-2', '', '', '', '', 50, 0]);
    });

    it('si la tabla aún no existe (migración sin aplicar) cae a los PTA en firme y lo recuerda', async () => {
      const db = {
        query: jest.fn()
          .mockRejectedValueOnce(tablaInexistente())
          .mockResolvedValue([{ docente_id: 'd1', periodo: '2026-2', asignatura_codigo: 'A1', total: 1 }]),
      };
      const r = await paginarHistorialPeriodo(db, ['Aprobado'], filtros, 50, 0);
      expect(r.total).toBe(1);
      expect(db.query).toHaveBeenCalledTimes(2);
      expect(String(db.query.mock.calls[0][0])).toContain('UNION ALL');
      expect(String(db.query.mock.calls[1][0])).not.toContain('RundHistorialAcademico');

      await paginarHistorialPeriodo(db, ['Aprobado'], filtros, 50, 0);
      expect(String(db.query.mock.calls[2][0])).not.toContain('RundHistorialAcademico');
    });

    it('un error distinto no se oculta', async () => {
      const db = { query: jest.fn().mockRejectedValue(Object.assign(new Error('timeout'), { code: '57014' })) };
      await expect(paginarHistorialPeriodo(db, ['Aprobado'], filtros, 50, 0)).rejects.toThrow('timeout');
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it('el catálogo de filtros del periodo también incluye el historial del RUND', async () => {
      const db = { query: jest.fn().mockResolvedValue([{ territoriales: ['Meta'], cetaps: [], programas: [], nucleosTematicos: [] }]) };
      await opcionesHistorialPeriodo(db, ['Aprobado'], '2026-2');
      expect(String(db.query.mock.calls[0][0])).toContain('academic_work_plan."RundHistorialAcademico"');
    });

    it('el catálogo también cae a los PTA si la tabla no existe', async () => {
      const db = { query: jest.fn().mockRejectedValueOnce(tablaInexistente()).mockResolvedValue([{ territoriales: [] }]) };
      await expect(opcionesHistorialPeriodo(db, ['Aprobado'], '2026-2')).resolves.toBeDefined();
      expect(String(db.query.mock.calls[1][0])).not.toContain('RundHistorialAcademico');
    });
  });

  describe('lectura directa del historial del RUND', () => {
    it('sin conexión no consulta y devuelve vacío', async () => {
      await expect(leerHistorialRund(undefined, { docenteId: 'd1' })).resolves.toEqual([]);
      await expect(periodosHistorialRund(undefined)).resolves.toEqual([]);
    });

    it('filtra por docente y periodo con parámetros y descarta filas incompletas', async () => {
      const db = { query: jest.fn().mockResolvedValue([
        { docente_id: 'd1', periodo: '2026-2', programa: 'P', asignatura_nombre: 'A' },
        { docente_id: 'd1', periodo: '2026-2', programa: null, asignatura_nombre: 'A' },
        { id: 'p-1', nombre: 'ANA' },
      ]) };
      const filas = await leerHistorialRund(db, { docenteId: 'd1', periodo: '2026-2' });
      expect(filas).toHaveLength(1);
      expect(db.query.mock.calls[0][1]).toEqual(['d1', '2026-2']);
      expect(db.query.mock.calls[0][1]).not.toContain(undefined);
    });

    it('sin docente ni periodo envía null (no concatena SQL)', async () => {
      const db = { query: jest.fn().mockResolvedValue([]) };
      await leerHistorialRund(db, {});
      expect(db.query.mock.calls[0][1]).toEqual([null, null]);
    });

    it('si la tabla no existe devuelve vacío y no vuelve a consultar', async () => {
      const db = { query: jest.fn().mockRejectedValue(tablaInexistente()) };
      await expect(leerHistorialRund(db, { docenteId: 'd1' })).resolves.toEqual([]);
      await expect(leerHistorialRund(db, { docenteId: 'd1' })).resolves.toEqual([]);
      await expect(periodosHistorialRund(db)).resolves.toEqual([]);
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it('un error distinto de «tabla inexistente» se propaga', async () => {
      const db = { query: jest.fn().mockRejectedValue(new Error('conexión perdida')) };
      await expect(leerHistorialRund(db, {})).rejects.toThrow('conexión perdida');
      await expect(periodosHistorialRund(db)).rejects.toThrow('conexión perdida');
    });

    it('esTablaRundInexistente exige el código 42P01 y que sea esa tabla', () => {
      expect(esTablaRundInexistente(tablaInexistente())).toBe(true);
      expect(esTablaRundInexistente({ driverError: { code: '42P01' }, message: 'relation "RundHistorialAcademico" does not exist' })).toBe(true);
      expect(esTablaRundInexistente({ code: '42P01', message: 'relation "otra" does not exist' })).toBe(false);
      expect(esTablaRundInexistente(new Error('RundHistorialAcademico'))).toBe(false);
      expect(esTablaRundInexistente(null)).toBe(false);
    });
  });

  describe('MacroDocenteService.getHistorial por docente', () => {
    const repoWith = (rows: any[]) => ({ find: jest.fn().mockResolvedValue(rows), createQueryBuilder: jest.fn() });
    const pta = {
      docenteId: 'd-1', periodo: '2026-2', estado: 'Aprobado',
      datosEstructurados: { asignaturas: [{
        codigo: 'GP-101', nombre: 'Gestión Pública', horas: 4, programa_nombre: 'Administración Pública',
        territorial_nombre: 'Meta', cetap_nombre: 'CETAP Villavicencio',
      }] },
    };
    const filaRund = (extra: Record<string, unknown> = {}) => ({
      docente_id: 'd-1', periodo: '2026-2', territorial: 'Meta', cetap: 'CETAP Villavicencio', programa: 'Administración Pública',
      nucleo_tematico: 'Gestión', asignatura_codigo: 'GP-101', asignatura_nombre: 'Gestión Pública', ...extra,
    });

    function servicio(ptas: any[], rundRows: any[] | Error) {
      const qb = { where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(), getMany: jest.fn().mockResolvedValue(ptas) };
      const dataSource = { query: jest.fn(async (sql: string) => {
        if (String(sql).includes('RundHistorialAcademico')) {
          if (rundRows instanceof Error) throw rundRows;
          return rundRows;
        }
        return [{ id: 'p-1', nombre: 'ANA LOPEZ', documento: '1020304050' }];
      }) };
      const instance = new MacroDocenteService(
        { createQueryBuilder: jest.fn(() => qb) } as any,
        repoWith([{ id: 'd-1', personaId: 'p-1', nucleoTematico: 'Núcleo del docente' }, { id: 'd-2', personaId: 'p-2', nucleoTematico: null }]) as any,
        repoWith([]) as any, repoWith([]) as any, repoWith([]) as any, repoWith([]) as any, {} as any, dataSource as any,
      );
      return { instance, dataSource };
    }

    it('no repite la asignatura que llega por el PTA y por el historial del RUND', async () => {
      const { instance } = servicio([pta], [filaRund()]);
      const r = await instance.getHistorial({ docenteId: 'd-1' });
      expect(r.total).toBe(1);
      expect(r.items[0]).toMatchObject({ asignatura_codigo: 'GP-101', horas: 4 });
    });

    it('detecta el duplicado aunque cambien tildes, mayúsculas o el nombre', async () => {
      const { instance } = servicio([pta], [filaRund({ programa: 'ADMINISTRACION PUBLICA', asignatura_codigo: 'gp-101', asignatura_nombre: 'otro nombre' })]);
      expect((await instance.getHistorial({ docenteId: 'd-1' })).total).toBe(1);
    });

    it('agrega lo que solo existe en el RUND, con nombre y documento del docente', async () => {
      const { instance } = servicio([pta], [filaRund({ asignatura_codigo: 'ET-1', asignatura_nombre: 'Ética' })]);
      const r = await instance.getHistorial({ docenteId: 'd-1' });
      expect(r.total).toBe(2);
      expect(r.items.find(i => i.asignatura_codigo === 'ET-1')).toMatchObject({
        docente_nombre: 'ANA LOPEZ', documento_identidad: '1020304050', programa: 'Administración Pública',
        territorial: 'Meta', cetap: 'CETAP Villavicencio', nucleo_tematico: 'Gestión', horas: null,
      });
    });

    it('muestra el historial del RUND aunque el docente no tenga ningún PTA en firme', async () => {
      const { instance } = servicio([], [filaRund()]);
      const r = await instance.getHistorial({ docenteId: 'd-1' });
      expect(r.items).toHaveLength(1);
      expect(r.items[0]).toMatchObject({ asignatura_codigo: 'GP-101', docente_nombre: 'ANA LOPEZ' });
    });

    it('usa el núcleo del docente cuando la fila del RUND no lo trae', async () => {
      const { instance } = servicio([], [filaRund({ nucleo_tematico: null })]);
      expect((await instance.getHistorial({ docenteId: 'd-1' })).items[0].nucleo_tematico).toBe('Núcleo del docente');
    });

    it('los filtros (territorial, programa…) también se aplican a las filas del RUND', async () => {
      const { instance } = servicio([], [filaRund(), filaRund({ territorial: 'Nariño', asignatura_codigo: 'X2', asignatura_nombre: 'Otra' })]);
      const r = await instance.getHistorial({ docenteId: 'd-1', territorial: 'narino' });
      expect(r.items.map(i => i.asignatura_codigo)).toEqual(['X2']);
    });

    it('la consulta puntual (y el acceso externo) también incluyen el historial del RUND', async () => {
      const { instance } = servicio([], [filaRund()]);
      expect(await instance.getConsultaPuntual('d-1', '2026-2')).toHaveLength(1);
    });

    it('sin la tabla del RUND sigue mostrando los PTA en firme', async () => {
      const { instance } = servicio([pta], tablaInexistente());
      const r = await instance.getHistorial({ docenteId: 'd-1' });
      expect(r.total).toBe(1);
    });

    it('sin docente ni PTA ni historial devuelve vacío', async () => {
      const { instance } = servicio([], []);
      expect((await instance.getHistorial({ docenteId: 'd-1' })).items).toEqual([]);
    });
  });

  describe('MacroDocenteService.getOpciones', () => {
    it('suma a los periodos de los PTA los que solo tienen historial del RUND, sin repetir', async () => {
      const qbPeriodos = { select: jest.fn().mockReturnThis(), distinct: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ periodo: '2026-1' }, { periodo: '2025-2' }]) };
      const dataSource = { query: jest.fn().mockResolvedValue([{ periodo: '2026-2' }, { periodo: '2026-1' }]) };
      const noop = { find: jest.fn().mockResolvedValue([]), createQueryBuilder: jest.fn() };
      const instance = new MacroDocenteService(
        { createQueryBuilder: jest.fn(() => qbPeriodos) } as any, noop as any, noop as any, noop as any, noop as any, noop as any,
        {} as any, dataSource as any,
      );
      const r = await instance.getOpciones({});
      expect(r.periodos).toEqual(['2026-2', '2026-1', '2025-2']);
    });
  });
});
