import { describe, expect, it } from 'vitest';
import { nombresDependencias, opcionesAreaResponsable } from './areasResponsables';

const RESPALDO = ['Rectoría Nacional', 'Otra'];

describe('opcionesAreaResponsable (EFDS-2507)', () => {
  it('en una auditoría a procesos de la ESAP lista todas las dependencias del catálogo, en orden', () => {
    const opciones = opcionesAreaResponsable({
      territorial: 'Sede Central',
      dependencias: ['Subdirección Académica', 'Oficina Asesora Jurídica', 'Oficina de Control Interno'],
      respaldo: RESPALDO,
    });
    expect(opciones).toEqual(['Oficina Asesora Jurídica', 'Oficina de Control Interno', 'Subdirección Académica']);
  });

  it('en una auditoría a una territorial muestra solo su Dirección Territorial', () => {
    expect(
      opcionesAreaResponsable({ territorial: 'Antioquia', dependencias: ['Subdirección Académica'], respaldo: RESPALDO }),
    ).toEqual(['Dirección Territorial Antioquia']);
    expect(
      opcionesAreaResponsable({ territorial: 'Territorial Huila', dependencias: [], respaldo: RESPALDO }),
    ).toEqual(['Dirección Territorial Huila']);
  });

  it('sin territorial se trata como Sede Central', () => {
    expect(opcionesAreaResponsable({ dependencias: ['Talento Humano'], respaldo: RESPALDO })).toEqual(['Talento Humano']);
  });

  it('si el catálogo no trae dependencias usa el respaldo', () => {
    expect(opcionesAreaResponsable({ territorial: 'Sede Central', dependencias: [], respaldo: RESPALDO })).toEqual(RESPALDO);
  });

  it('al editar conserva el área guardada aunque ya no esté en la lista', () => {
    const opciones = opcionesAreaResponsable({
      territorial: 'Sede Central',
      dependencias: ['Subdirección Académica'],
      respaldo: RESPALDO,
      actual: 'Comunicaciones',
    });
    expect(opciones).toEqual(['Comunicaciones', 'Subdirección Académica']);
  });
});

describe('nombresDependencias', () => {
  it('lee la respuesta envuelta del endpoint y descarta las inactivas', () => {
    const respuesta = {
      success: true,
      data: {
        data: [
          { nomDependencia: 'Oficina Asesora Jurídica', activo: true },
          { nomDependencia: 'Dependencia cerrada', activo: false },
          { nomDependencia: '  Subdirección Académica ', activo: true },
        ],
      },
    };
    expect(nombresDependencias(respuesta)).toEqual(['Oficina Asesora Jurídica', 'Subdirección Académica']);
  });

  it('devuelve lista vacía si la respuesta no trae datos', () => {
    expect(nombresDependencias(undefined)).toEqual([]);
    expect(nombresDependencias({ data: null })).toEqual([]);
  });
});
