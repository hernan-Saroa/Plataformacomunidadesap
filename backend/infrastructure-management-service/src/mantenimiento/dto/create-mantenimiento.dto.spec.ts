import { validate, validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  CreateMantenimientoDto,
  CreateMantenimientoPublicoDto,
  UpdateMantenimientoEstadoDto,
} from './create-mantenimiento.dto';

/**
 * Validación de DTOs con class-validator. Documenta los mínimos que
 * garantizamos antes de entrar al service (IsUUID each, longitudes,
 * optionalidad de uploadedEvidenciaIds, campos obligatorios).
 */

const uuid = '550e8400-e29b-41d4-a716-446655440000';

const valido = {
  idSede: uuid,
  nombreAreaSolicitante: 'Coordinación Académica',
  piso: 'Piso 3',
  salon: 'Aula 204',
  tipoMantenimiento: 'PREVENTIVO',
  tipoAtencion: 'FISICA',
  descripcion: 'Falla aire acondicionado aula magister 204 desde ayer',
};

describe('CreateMantenimientoDto validaciones de entrada', () => {
  const validar = (obj: any) =>
    validate(plainToInstance(CreateMantenimientoDto, obj));

  it('pasa cuando todos los campos cumplen', async () => {
    const errores = await validar(valido);
    expect(errores).toHaveLength(0);
  });

  it('rechaza idSede que no sea UUID (atajo front mandando string random)', async () => {
    const errores = await validar({ ...valido, idSede: 'sede-central-123' });
    expect(errores.some((e) => e.property === 'idSede')).toBe(true);
  });

  it('rechaza descripciones demasiado cortas (MinLength 10)', async () => {
    const errores = await validar({ ...valido, descripcion: 'no' });
    const desc = errores.find((e) => e.property === 'descripcion');
    expect(desc).toBeDefined();
    expect(Object.keys(desc?.constraints || {})).toContain('minLength');
  });

  it('rechaza nombre de área menor a 3 chars', async () => {
    const errores = await validar({ ...valido, nombreAreaSolicitante: 'AC' });
    expect(errores.some((e) => e.property === 'nombreAreaSolicitante')).toBe(true);
  });

  it('acepta uploadedEvidenciaIds vacío o undefined (opcional)', async () => {
    const [eUndefined, eVacio] = await Promise.all([
      validar({ ...valido, uploadedEvidenciaIds: undefined }),
      validar({ ...valido, uploadedEvidenciaIds: [] }),
    ]);
    expect(eUndefined).toHaveLength(0);
    expect(eVacio).toHaveLength(0);
  });

  it('rechaza uploadedEvidenciaIds con strings que NO sean UUID (IsUUID each)', async () => {
    const errores = await validar({
      ...valido,
      uploadedEvidenciaIds: [uuid, 'no-soy-uuid-123'],
    });
    const up = errores.find((e) => e.property === 'uploadedEvidenciaIds');
    expect(errores.length).toBeGreaterThan(0);
    expect(up).toBeDefined();
  });

  it('acepta uploadedEvidenciaIds de UUIDs correctos', async () => {
    const errores = await validar({
      ...valido,
      uploadedEvidenciaIds: [uuid, '550e8400-e29b-41d4-a716-446655440001'],
    });
    expect(errores).toHaveLength(0);
  });

  it('rechaza salon vacío o más largo de 100 chars', async () => {
    const [vacio, largo] = await Promise.all([
      validar({ ...valido, salon: '' }),
      validar({ ...valido, salon: 'X'.repeat(101) }),
    ]);
    expect(vacio.some((e) => e.property === 'salon')).toBe(true);
    expect(largo.some((e) => e.property === 'salon')).toBe(true);
  });

  it('piso, tipoMantenimiento, tipoAtencion, nombreArea, descripcion NO aceptan nulos (EFDS-1731)', async () => {
    const todos = await Promise.all(
      (['piso', 'salon', 'tipoMantenimiento', 'tipoAtencion', 'nombreAreaSolicitante', 'descripcion'] as const).map(
        (k) => validar({ ...valido, [k]: undefined }),
      ),
    );
    todos.forEach((errores) => expect(errores.length).toBeGreaterThan(0));
  });
});

describe('UpdateMantenimientoEstadoDto validaciones', () => {
  it('pasa con estado obligatorio + campos opcionales', () => {
    const res = validateSync(
      plainToInstance(UpdateMantenimientoEstadoDto, {
        estado: 'EN_ANALISIS',
        responsableAsignado: 'Ing. Carlos Perez',
        observaciones: 'Se asigna cuadrilla de mantenimiento',
        fechaEjecucion: '2026-09-18',
      }),
    );
    expect(res).toHaveLength(0);
  });

  it('rechaza cuando falta el estado (no hay orden sin nuevo estado)', () => {
    const res = validateSync(
      plainToInstance(UpdateMantenimientoEstadoDto, {
        responsableAsignado: 'Ing. Carlos Perez',
      }),
    );
    expect(res.some((e) => e.property === 'estado')).toBe(true);
  });
});

describe('CreateMantenimientoPublicoDto validaciones de radicación sin login', () => {
  const validarPublico = (obj: any) =>
    validate(plainToInstance(CreateMantenimientoPublicoDto, obj));

  const validoPublico = {
    ...valido,
    solicitanteNombre: 'María Fernanda Gómez Castro',
    solicitanteEmail: 'maria.gomez@esap.edu.co',
  };

  it('pasa cuando incluye nombre completo y correo institucional @esap.edu.co', async () => {
    const errores = await validarPublico(validoPublico);
    expect(errores).toHaveLength(0);
  });

  it('rechaza correos que no pertenecen al dominio @esap.edu.co', async () => {
    const errores = await validarPublico({
      ...validoPublico,
      solicitanteEmail: 'externo@gmail.com',
    });
    expect(errores.some((e) => e.property === 'solicitanteEmail')).toBe(true);
  });

  it('rechaza nombre demasiado corto (< 5 caracteres) o vacío', async () => {
    const [corto, vacio] = await Promise.all([
      validarPublico({ ...validoPublico, solicitanteNombre: 'Ana' }),
      validarPublico({ ...validoPublico, solicitanteNombre: '' }),
    ]);
    expect(corto.some((e) => e.property === 'solicitanteNombre')).toBe(true);
    expect(vacio.some((e) => e.property === 'solicitanteNombre')).toBe(true);
  });
});
