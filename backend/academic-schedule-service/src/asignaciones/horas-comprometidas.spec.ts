import { comprometidasDePta, multiplicadoresDe } from './horas-comprometidas.js';

/** RN-06 (EFDS-1373): qué horas de investigación y extensión del PTA consumen el tope. */
const datos = {
  investigacion_proyecto: { horas_solicitadas: 100 },
  investigacion_actividades: [{ horas: 20 }, { horas_total: 10 }],
  extension_actividades: [
    { seccion: 'capacitacion', horas_ejecutadas: 15 },
    { seccion: 'fortalecimiento', horas: 40 },
  ],
};
const mult = multiplicadoresDe(null);

describe('EFDS-1373 :: horas de investigación y extensión', () => {
  it('solo consume lo aprobado por componente; lo propuesto se informa aparte', () => {
    expect(comprometidasDePta({ estado: 'BORRADOR', datos, aprobados: [] }, mult)).toEqual({ investigacion: 0, extension: 0, enTramite: 200 });
    expect(comprometidasDePta({ estado: 'Pendiente Jefatura', datos, aprobados: ['investigacion', 'ext_capacitacion'] }, mult))
      .toEqual({ investigacion: 130, extension: 30, enTramite: 40 });
  });
  it('un PTA aprobado consume todo', () => {
    expect(comprometidasDePta({ estado: 'EN_FIRME', datos, aprobados: null }, mult)).toEqual({ investigacion: 130, extension: 70, enTramite: 0 });
  });
  it('el multiplicador de cada sección sale de la configuración del PTA', () => {
    const m = multiplicadoresDe({ ext_secciones: [{ key: 'capacitacion', multiplicador: 3 }, { key: 'fortalecimiento', multiplicador: 1 }] });
    expect(comprometidasDePta({ estado: 'APROBADO', datos, aprobados: [] }, m).extension).toBe(85);
  });
  it('una actividad de dedicación exclusiva sustituye investigación y extensión, como en el PTA', () => {
    expect(comprometidasDePta({ estado: 'APROBADO', datos: { ...datos, academico_admin: [{ consumeTotalidad: true, horas: 800 }] }, aprobados: [] }, mult))
      .toEqual({ investigacion: 0, extension: 0, enTramite: 0 });
  });
  it('sin datos, cero', () => expect(comprometidasDePta({ estado: null, datos: null, aprobados: null }, mult)).toEqual({ investigacion: 0, extension: 0, enTramite: 0 }));
});
