import { describe, expect, it } from 'vitest';
import { filasFormalizacion, type FirmaAuditadoPlan } from './firmaAuditadoPlan';
import { crearPlanMejoramientoPDF } from './planMejoramientoPDF';
import { transformarPlanDetalle } from './usePlanMejoramientoDetalle';

const firma: FirmaAuditadoPlan = {
  nombre: 'María Pérez',
  cargo: 'Directora de Talento Humano',
  correo: 'maria.perez@esap.edu.co',
  fechaFirma: '2026-12-16T15:30:00.000Z',
  metodo: 'OTP_EMAIL',
  codigoVerificacion: '2f0c8a54-6b1d-4a0e-9a55-1c1f0f3f7d11',
  huella: 'a'.repeat(64),
};

const planBackend = (extra: object) => ({
  id: 'p1',
  codigo: 'PM-2026-014',
  nombre: 'Plan de mejoramiento de Talento Humano',
  estado: 'EN_EJECUCION',
  aprobadoPor: 'Jefe OCI',
  fechaAprobacion: '2026-12-15',
  auditoria: { id: 'a1', codigo: 'AUD-1', nombre: 'Auditoría', responsableAreaNombre: 'María Pérez' },
  acciones: [],
  ...extra,
});

const textoPDF = (extra: object) =>
  crearPlanMejoramientoPDF(transformarPlanDetalle(planBackend(extra))).output();

describe('Firma del auditado en el plan de mejoramiento (EFDS-1638)', () => {
  it('no muestra la formalización si la OCI aún no aprueba el plan', () => {
    expect(filasFormalizacion({})).toEqual([]);
  });

  it('deja el plan aprobado como pendiente y dice quién debe firmar', () => {
    const filas = filasFormalizacion({
      aprobadoPor: 'Jefe OCI',
      fechaAprobacion: '2026-12-15',
      pendienteFirmaAuditado: true,
      responsableArea: 'María Pérez',
    });
    expect(filas).toEqual([
      ['Aprobado por la OCI', 'Jefe OCI · 15/12/2026'],
      ['Firma del auditado', 'Pendiente de firma (María Pérez)'],
    ]);
  });

  it('con la firma muestra responsable, fecha de Colombia y evidencia', () => {
    const filas = Object.fromEntries(filasFormalizacion({ aprobadoPor: 'Jefe OCI', firmaAuditado: firma }));
    expect(filas['Firmado por el auditado']).toBe('María Pérez · Directora de Talento Humano');
    expect(filas['Fecha y hora de la firma']).toMatch(/^16\/12\/2026, 10:30/);
    expect(filas['Código de verificación']).toBe(firma.codigoVerificacion);
    expect(filas['Huella del contenido']).toBe(firma.huella);
  });

  it('el PDF lleva la firma o el pendiente, según el caso', () => {
    const firmado = textoPDF({ firmaAuditado: firma });
    expect(firmado).toContain(firma.codigoVerificacion);
    expect(firmado).not.toContain('Pendiente de firma');
    expect(textoPDF({ pendienteFirmaAuditado: true })).toContain('Pendiente de firma');
  });
});
