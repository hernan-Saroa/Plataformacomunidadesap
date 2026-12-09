import { describe, expect, it, vi } from 'vitest';

vi.mock('@/assets/plantillas/EM-FO-003-v03-informe-auditoria.docx?url', () => ({ default: '' }));
vi.mock('../../../../services/api/controlInternoService', () => ({ default: {} }));

import { controversiaDelHallazgo, datosInformePreliminar } from './informeWordEM-FO-003';

const hallazgo = (extra: Record<string, unknown>) => ({
  titulo: 'Hallazgo',
  descripcion: 'Descripción',
  causa: 'Causa',
  efecto: 'Efecto',
  criterioIncumplido: 'Criterio',
  ...extra,
});

describe('controversiaDelHallazgo (informe final)', () => {
  it('ratificado: respuesta del área, decisión con fecha y fundamentación, observación Ratifica', () => {
    const c = controversiaDelHallazgo({
      estado: 'ratificado',
      decisionAuditor: 'ratificado',
      argumentosControversia: 'El área no está de acuerdo.',
      fechaDecision: '2026-11-20',
      fundamentacionTecnica: 'La evidencia no desvirtúa la condición.',
    });
    expect(c.respuestaAuditado).toBe('El área no está de acuerdo.');
    expect(c.decisionAuditor).toBe('Se ratifica el hallazgo (20 de noviembre de 2026).\nLa evidencia no desvirtúa la condición.');
    expect(c.observacion).toBe('Ratifica');
  });

  it('retirado: se levanta el hallazgo y el resumen dice Levanta', () => {
    const c = controversiaDelHallazgo({ estado: 'retirado', decisionAuditor: 'retirado', observacionesControversia: 'Se aportó el acta.' });
    expect(c.decisionAuditor).toBe('Se levanta el hallazgo.');
    expect(c.observacion).toBe('Levanta');
  });

  it('modificado: se ratifica con modificaciones', () => {
    const c = controversiaDelHallazgo({ estado: 'ratificado', decisionAuditor: 'modificado' });
    expect(c.decisionAuditor).toBe('Se ratifica el hallazgo con modificaciones.');
    expect(c.observacion).toBe('Ratifica');
  });

  it('aceptado sin controversia', () => {
    const c = controversiaDelHallazgo({ estado: 'aceptado' });
    expect(c.respuestaAuditado).toBe('El área auditada aceptó el hallazgo sin presentar controversia.');
    expect(c.decisionAuditor).toBe('El hallazgo queda en firme por aceptación del área auditada.');
    expect(c.observacion).toBe('Ratifica');
  });

  it('sin respuesta del área', () => {
    const c = controversiaDelHallazgo({ estado: 'comunicado' });
    expect(c.respuestaAuditado).toBe('El área auditada no registró respuesta frente al hallazgo.');
    expect(c.decisionAuditor).toBe('El hallazgo queda en firme al no presentarse controversia.');
  });

  it('menciona el soporte adjunto por el área', () => {
    const c = controversiaDelHallazgo({ estado: 'ratificado', argumentosControversia: 'Ver soporte', documentoControversiaNombre: 'acta.pdf' });
    expect(c.respuestaAuditado).toBe('Ver soporte\nSoporte adjunto: acta.pdf');
  });
});

describe('datosInformePreliminar con tipo final', () => {
  const hallazgos = [
    hallazgo({ estado: 'ratificado', decisionAuditor: 'ratificado', createdAt: '2026-01-01' }),
    hallazgo({ titulo: 'Retirado', estado: 'retirado', decisionAuditor: 'retirado', createdAt: '2026-01-02' }),
  ];

  it('el final incluye los retirados, con la controversia y la observación en el resumen', () => {
    const d: any = datosInformePreliminar({ auditoria: { nombre: 'Auditoría X' }, hallazgos, tipo: 'final' });
    expect(d.tipoInforme).toBe('Informe final de auditoría de evaluación y seguimiento.');
    expect(d.hallazgos).toHaveLength(2);
    expect(d.hallazgos[0].controversia).toHaveLength(1);
    expect(d.resumen.map((r: any) => r.observacion)).toEqual(['Ratifica', 'Levanta']);
  });

  it('el preliminar no cambia: sin retirados, sin controversia y sin observación', () => {
    const d: any = datosInformePreliminar({ auditoria: { nombre: 'Auditoría X' }, hallazgos });
    expect(d.tipoInforme).toBe('Informe preliminar de auditoría de evaluación y seguimiento.');
    expect(d.hallazgos).toHaveLength(1);
    expect(d.hallazgos[0].controversia).toEqual([]);
    expect(d.resumen[0].observacion).toBe('');
  });

  it('sin hallazgos el resumen deja la fila de aviso', () => {
    const d: any = datosInformePreliminar({ auditoria: { nombre: 'Auditoría X' }, hallazgos: [], tipo: 'final' });
    expect(d.resumen).toEqual([{ n: '—', titulo: 'No se identificaron hallazgos.', observacion: '' }]);
  });
});
