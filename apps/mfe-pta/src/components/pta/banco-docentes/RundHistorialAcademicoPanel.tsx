import { useEffect, useMemo, useState } from 'react';
import { getRundHistorialAcademico, type RundHistorialAcademicoItem } from '../../../services/api/ptaApi';

/**
 * REQ-RUND-F016 — Historial académico del docente (Macro Docente) que el PTA escribe en el RUND cuando un PTA queda
 * en firme. Solo lectura: ningún usuario lo edita desde el perfil.
 */
export function RundHistorialAcademicoPanel({ docenteId }: { docenteId?: string }) {
  const [estado, setEstado] = useState<{ docenteId: string; filas: RundHistorialAcademicoItem[] | null; error: boolean } | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    if (!docenteId) return;
    let vigente = true;
    getRundHistorialAcademico(docenteId)
      .then((filas) => { if (vigente) setEstado({ docenteId, filas, error: false }); })
      .catch(() => { if (vigente) setEstado({ docenteId, filas: null, error: true }); });
    return () => { vigente = false; };
  }, [docenteId, reintento]);

  const actual = estado?.docenteId === docenteId ? estado : null;
  const porPeriodo = useMemo(() => {
    const grupos = new Map<string, RundHistorialAcademicoItem[]>();
    for (const fila of actual?.filas ?? []) grupos.set(fila.periodo, [...(grupos.get(fila.periodo) ?? []), fila]);
    return [...grupos.entries()];
  }, [actual]);

  if (!docenteId) return null;
  return (
    <section aria-label="Historial académico del docente" aria-busy={!actual} style={{ border: '1px solid #dbe4ef', borderRadius: 12, background: '#fff', padding: 16 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: '1rem', color: '#003DA5' }}>Historial académico (Macro Docente)</h3>
      <p style={{ margin: '0 0 12px', fontSize: '0.8rem', color: '#475569' }}>
        Asignaturas que el PTA registra en el RUND cuando el PTA del docente queda en firme.
      </p>
      {!actual ? (
        <p role="status">Consultando historial académico…</p>
      ) : actual.error ? (
        <div role="alert">
          No fue posible consultar el historial académico.{' '}
          <button type="button" onClick={() => { setEstado(null); setReintento((n) => n + 1); }}>Reintentar</button>
        </div>
      ) : porPeriodo.length === 0 ? (
        <p>Este docente aún no tiene historial académico registrado por el PTA. Se registra cuando su PTA queda en firme.</p>
      ) : (
        porPeriodo.map(([periodo, filas]) => (
          <div key={periodo} style={{ marginBottom: 14 }}>
            <h4 style={{ margin: '0 0 6px', fontSize: '0.9rem' }}>Periodo {periodo}</h4>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #cbd5e1' }}>
                    <th scope="col">Sede</th><th scope="col">Territorial</th><th scope="col">Programa</th>
                    <th scope="col">Asignatura</th><th scope="col">Núcleo temático</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((fila) => (
                    <tr key={fila.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td>{fila.setup || '—'}</td>
                      <td>{fila.territorial || '—'}</td>
                      <td>{fila.programa}</td>
                      <td>{fila.asignatura_codigo ? `${fila.asignatura_codigo} · ${fila.asignatura}` : fila.asignatura}</td>
                      <td>{fila.nucleo_tematico || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </section>
  );
}
