import { AsignacionesService } from './asignaciones.service';

describe('EFDS-1376: candidatos, consulta y escrituras evalúan el mismo ciclo', () => {
  let servicio: AsignacionesService;
  let guardar: jest.SpyInstance;
  let transaccion: jest.Mock;
  let bloqueo: jest.Mock;
  let fechaInicio: string;
  let fechaFin: string;

  beforeEach(() => {
    fechaInicio = '2026-07-01';
    fechaFin = '2026-07-31';
    // La transacción externa solo toma el bloqueo por docente (misma llave del Portal Docente).
    // El resto de lo que se pide por la transacción son las lecturas del área y los núcleos.
    bloqueo = jest.fn(async (sql: string) => (/lock/.test(sql) ? [] : fuente.query(sql)));
    transaccion = jest.fn(async fn => fn({ query: bloqueo }));
    const docencia: any = { precalentar: jest.fn(), en: () => docencia };
    const fuente: any = { transaction: transaccion, query: jest.fn(async (sql: string) => {
      if (sql.includes('area_de_asignatura')) return [{ id_area: 7, codigo: 'AF7', nombre: 'Estado y Poder' }];
      if (sql.includes('JOIN academic_work_plan.area_formacion')) return [
        { id_persona: 'docente', id_area: 7, codigo: 'AF7', nombre: 'Estado y Poder', origen: 'rund' },
      ];
      if (sql.includes('docente_nucleo')) return [{ id_persona: 'docente' }];
      if (sql.includes('confirmacion_disponibilidad')) return [];
      throw new Error(`Consulta sin simular: ${sql}`);
    }) };
    servicio = new AsignacionesService(fuente, {} as any, docencia);
    // La operación corre en una copia del servicio ligada a la transacción (EFDS-2515): se espía el prototipo.
    const prototipo = AsignacionesService.prototype as any;
    const docente = () => ({
      idDocente: 'docente', documento: '9900137500', nombre: 'Docente sintético', perfil: null, titulos: {},
      escalafon: 'Titular', horasPta: 800, tope: 800, vinculacion: 'Carrera',
      vinculacionDesde: '2009-05-01', vinculacionHasta: null,
      categoriaRaw: 'Año Sabático', situacionRaw: 'En año sabático hasta 1-10-2026',
    });
    jest.spyOn(prototipo, 'cargarDocente').mockImplementation(async () => docente());
    jest.spyOn(prototipo, 'consultarDocentes').mockImplementation(async () => [docente()]);
    jest.spyOn(prototipo, 'cargarGrupo').mockImplementation(async () => ({
      idGrupo: 'grupo', tipoPrograma: 'pregrado', fechaInicio, fechaFin,
      todas: [{ idFranja: 'f1' }, { idFranja: 'f2' }], seleccionadas: ['f1'], completo: false,
      franjas: [], horasRequeridas: 0, codigoAsignatura: 'ASIG-00001',
    }));
    jest.spyOn(prototipo, 'horasDeLaSeleccion').mockResolvedValue(20);
    jest.spyOn(prototipo, 'franjasOcupadas').mockResolvedValue([]);
    jest.spyOn(prototipo, 'horasConsumidas').mockResolvedValue(0);
    guardar = jest.spyOn(prototipo, 'asignarFranjas').mockResolvedValue({ asignado: true });
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([['2026-07-01', '2026-07-31', false], ['2026-11-01', '2026-11-30', true]])(
    '%s → %s: los cuatro accesos coinciden (asignable=%s)', async (inicio, fin, asignable) => {
      fechaInicio = inicio;
      fechaFin = fin;
      const listado = await servicio.candidatos('grupo', ['f1'], null);
      expect(listado.candidatos).toHaveLength(1);
      expect(listado.candidatos[0].asignable).toBe(asignable);
      const consulta = await servicio.consultarDocente('9900137500', 'grupo');
      expect(consulta.situacion.asignable).toBe(asignable);
      expect(consulta.asignableAlGrupo).toBe(asignable);
      const individual = await servicio.asignar({ idGrupo: 'grupo', documento: '9900137500', franjas: ['f1'] });
      expect(individual.asignado).toBe(asignable);
      const multiple = await servicio.asignarMultiple({ idGrupo: 'grupo', asignaciones: [
        { documento: '9900137500', franjas: ['f1'] },
      ] });
      expect(multiple.asignado).toBe(asignable);
      // Las dos escrituras validan el tope bajo el bloqueo del docente.
      expect(bloqueo).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), [['tope-docente:docente', 'franjas-grupo:grupo']]);
      expect(bloqueo.mock.calls.filter(([sql]) => sql.includes('pg_advisory_xact_lock'))).toHaveLength(2);
      if (asignable) expect(guardar).toHaveBeenCalledTimes(2);
      else {
        expect(listado.candidatos[0].motivos).toEqual([expect.objectContaining({ tipo: 'SITUACION' })]);
        expect(guardar).not.toHaveBeenCalled();
        // No se escribió nada.
        expect(bloqueo.mock.calls.some(([sql]) => /INSERT|UPDATE|DELETE/.test(sql))).toBe(false);
      }
    },
  );
});
