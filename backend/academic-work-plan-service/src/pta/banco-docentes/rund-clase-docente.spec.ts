import { normalizeBancoDocentePayload } from './banco-docentes.service';
import { claseDesdeDedicacionYHoras, normalizarClaseDocente, resolverClaseDocente } from './rund-clase-docente';
import { buildRundPerfilCabezote } from './rund-perfil-cabezote';

const FILA_BASE = {
  documentNumber: '1020304050', documentType: 'CC', nombreCompleto: 'DOCENTE DE PRUEBA',
  correoInstitucional: 'docente.prueba@esap.edu.co', tipoVinculacion: 'OCASIONAL', dedicacion: 'TC',
  territorialNombre: 'Sede Central', periodoCarga: '2026-2',
};

describe('Planta exige Tiempo Completo y 720 u 800 horas PTA', () => {
  it.each([
    ['TC', 800, 'PLANTA'], ['Tiempo Completo', 720, 'PLANTA'], ['TC', '800,0', 'PLANTA'],
    ['MT', 800, 'CATEDRA'], ['HC', 720, 'CATEDRA'], [null, 720, 'CATEDRA'],
    ['TC', 400, 'CATEDRA'], ['TC', 900, 'CATEDRA'], ['TC', '720,5', 'CATEDRA'], ['TC', 0, 'CATEDRA'],
    ['TC', '', 'CATEDRA'], ['TC', 'abc', 'CATEDRA'],
  ])('dedicación %p y horas %p → %s', (dedicacion, horas, esperado) => {
    expect(claseDesdeDedicacionYHoras(dedicacion, horas)).toBe(esperado);
  });
});

describe('resolverClaseDocente / normalizarClaseDocente', () => {
  it('usa la clase guardada y solo admite Planta o Cátedra (con o sin tilde y mayúsculas)', () => {
    expect(resolverClaseDocente('PLANTA', 0)).toBe('PLANTA');
    expect(resolverClaseDocente('catedra', 800)).toBe('CATEDRA');
    expect(resolverClaseDocente('Cátedra', 800)).toBe('CATEDRA');
    expect(normalizarClaseDocente('Ocasional')).toBeNull();
    expect(normalizarClaseDocente('HC')).toBeNull();
  });

  it('deduce la clase de la dedicación y las horas cuando no viene en la proyección', () => {
    expect(resolverClaseDocente(null, 800, 'TC')).toBe('PLANTA');
    expect(resolverClaseDocente(undefined, 0)).toBe('CATEDRA');
  });

  it('sin clase y sin horas no inventa nada', () => {
    expect(resolverClaseDocente(null, null)).toBeNull();
    expect(resolverClaseDocente(undefined, undefined)).toBeNull();
    expect(resolverClaseDocente('', '')).toBeNull();
  });
});

describe('normalización para carga masiva', () => {
  const carga = (extra: Record<string, unknown>) => normalizeBancoDocentePayload({ ...FILA_BASE, ...extra }, true);
  const clase = (extra: Record<string, unknown>) => carga(extra).claseDocente;

  it('Solo Tiempo Completo con 720 u 800 horas PTA es Planta', () => {
    expect(clase({ HORAS_PTA: 800 })).toBe('PLANTA');
    expect(clase({ HORAS_PTA: 720, tipoVinculacion: 'CARRERA1' })).toBe('PLANTA');
    expect(clase({ HORAS_PTA: '400', dedicacion: 'MT' })).toBe('CATEDRA');
    expect(clase({ HORAS_PTA: '800', dedicacion: 'MT' })).toBe('CATEDRA');
    expect(clase({ HORAS_PTA: '900' })).toBe('CATEDRA');
  });

  it('un Ocasional de tiempo completo con 800 horas es de planta, independiente de su vinculación', () => {
    expect(clase({ HORAS_PTA: 800, tipoVinculacion: 'OCASIONAL', dedicacion: 'TC' })).toBe('PLANTA');
  });

  it('HORAS_PTA en 0 → Cátedra', () => {
    expect(clase({ HORAS_PTA: 0 })).toBe('CATEDRA');
    expect(clase({ HORAS_PTA: '0', tipoVinculacion: 'CARRERA2' })).toBe('CATEDRA');
  });

  it.each([
    [undefined, undefined, 'HC', 0, 'CATEDRA'], [null, 0, 'HC', 0, 'CATEDRA'], ['', '0,00', 'HC', 0, 'CATEDRA'],
    [' ', '720', 'TC', 720, 'PLANTA'], [null, 800, 'TC', 800, 'PLANTA'],
    [null, 400, 'HC', 400, 'CATEDRA'], ['Hora Cátedra', 0, 'HC', 0, 'CATEDRA'],
    ['HC', 720, 'HC', 720, 'CATEDRA'], ['TC', '', 'TC', 0, 'CATEDRA'], ['MT', 400, 'MT', 400, 'CATEDRA'],
  ])('dedicación %p y horas %p producen %s, %i, %s', (dedicacion, HORAS_PTA, codigo, horas, claseDocente) => {
    expect(carga({ dedicacion, HORAS_PTA, tipoVinculacion: 'CARRERA2' })).toMatchObject({
      dedicacion: codigo, horasAsignables: horas, claseDocente,
    });
  });

  it.each(['sin dato', '-5', '720h', '720,5', '2001', false])('identifica como inválidas las horas %p', (HORAS_PTA) => {
    expect(() => carga({ HORAS_PTA })).toThrow('Las horas PTA deben ser un número entero entre 0 y 2000.');
  });

  it('rechaza una dedicación no reconocida aunque tenga horas de Planta', () => {
    expect(() => carga({ dedicacion: 'Pendiente', HORAS_PTA: 800 })).toThrow('La dedicación no corresponde al catálogo RUND.');
  });

  it('reconoce los encabezados alternos de la columna de horas', () => {
    expect(clase({ 'Horas PTA': 800 })).toBe('PLANTA');
    expect(clase({ horasPta: 720 })).toBe('PLANTA');
    expect(clase({ 'Horas Programables (PTA)': 0 })).toBe('CATEDRA');
  });

  it('al editar horas a 0 el docente se reclasifica a cátedra; con horas vuelve a planta', () => {
    const manual = (horasPta: number) => normalizeBancoDocentePayload({ ...FILA_BASE, horasPta }).claseDocente;
    expect(manual(800)).toBe('PLANTA');
    expect(manual(0)).toBe('CATEDRA');
    expect(manual(720)).toBe('PLANTA');
  });
});

describe('cabezote del perfil expone la clase', () => {
  it('toma la clase guardada o la deduce de las horas', () => {
    expect(buildRundPerfilCabezote({ clase_docente: 'PLANTA' }).clase_docente).toBe('PLANTA');
    expect(buildRundPerfilCabezote({ clase_docente: null, horas_programables: 0 }).clase_docente).toBe('CATEDRA');
    expect(buildRundPerfilCabezote({ claseDocente: 'CATEDRA', horasAsignables: 800 }).clase_docente).toBe('CATEDRA');
  });

  it('sin información devuelve null y no cambia los siete campos del contrato', () => {
    const cabezote = buildRundPerfilCabezote({});
    expect(cabezote.clase_docente).toBeNull();
    expect(cabezote.campos).toEqual(['NOMBRE_COMPLETO', 'TIPO_VINCULACION', 'CATEGORIA_ESCALAFON', 'TERRITORIAL', 'ESTADO_VINCULACION', 'PUNTAJE_SALARIAL', 'ULTIMA_EVALUACION']);
  });
});

describe('clasificación del registro individual', () => {
  it.each([
    ['TC', 800, 'PLANTA'], ['Tiempo Completo', 720, 'PLANTA'],
    ['TC', 600, 'CATEDRA'], ['MT', 800, 'CATEDRA'], ['HC', 720, 'CATEDRA'],
  ])('aplica la regla a %s y %i horas en el formulario individual', (dedicacion, horasPta, claseDocente) => {
    expect(normalizeBancoDocentePayload({ ...FILA_BASE, canal_origen: 'MODAL', dedicacion, horasPta }))
      .toMatchObject({ horasAsignables: horasPta, claseDocente });
  });
});
