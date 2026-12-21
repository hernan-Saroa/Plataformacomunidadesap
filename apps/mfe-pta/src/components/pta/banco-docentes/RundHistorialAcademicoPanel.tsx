import { useEffect, useMemo, useState } from 'react';
import { getRundHistorialAcademico, type RundHistorialAcademicoItem } from '../../../services/api/ptaApi';

/**
 * REQ-RUND-F016 — Historial académico del docente (Macro Docente) que el PTA escribe en el RUND cuando un PTA queda
 * en firme. Solo lectura: ningún usuario lo edita desde el perfil.
 */
type ClaveFiltro = 'periodo' | 'territorial' | 'setup' | 'programa' | 'nucleo_tematico';
type Filtros = Record<ClaveFiltro, string>;
const FILTROS_VACIOS: Filtros = { periodo: '', territorial: '', setup: '', programa: '', nucleo_tematico: '' };
const ETIQUETAS_FILTRO: Array<[ClaveFiltro, string]> = [
  ['periodo', 'Período'], ['territorial', 'Territorial'], ['setup', 'CETAP'], ['programa', 'Programa'], ['nucleo_tematico', 'Núcleo temático'],
];

export function RundHistorialAcademicoPanel({ docenteId }: { docenteId?: string }) {
  const [estado, setEstado] = useState<{ docenteId: string; filas: RundHistorialAcademicoItem[] | null; error: boolean } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);

  useEffect(() => {
    if (!docenteId) return;
    let vigente = true;
    setFiltros(FILTROS_VACIOS);
    getRundHistorialAcademico(docenteId)
      .then((filas) => { if (vigente) setEstado({ docenteId, filas, error: false }); })
      .catch(() => { if (vigente) setEstado({ docenteId, filas: null, error: true }); });
    return () => { vigente = false; };
  }, [docenteId, reintento]);

  const actual = estado?.docenteId === docenteId ? estado : null;
  const opciones = useMemo(() => {
    const ordenar = (valores: Array<string | null | undefined>) =>
      [...new Set(valores.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    const filas = actual?.filas ?? [];
    return {
      periodo: ordenar(filas.map((f) => f.periodo)).reverse(),
      territorial: ordenar(filas.map((f) => f.territorial)),
      setup: ordenar(filas.map((f) => f.setup)),
      programa: ordenar(filas.map((f) => f.programa)),
      nucleo_tematico: ordenar(filas.map((f) => f.nucleo_tematico)),
    } as Record<ClaveFiltro, string[]>;
  }, [actual]);
  const filasFiltradas = useMemo(
    () => (actual?.filas ?? []).filter((f) => ETIQUETAS_FILTRO.every(([clave]) => !filtros[clave] || (f[clave] ?? '') === filtros[clave])),
    [actual, filtros],
  );
  const porPeriodo = useMemo(() => {
    const grupos = new Map<string, RundHistorialAcademicoItem[]>();
    for (const fila of filasFiltradas) grupos.set(fila.periodo, [...(grupos.get(fila.periodo) ?? []), fila]);
    return [...grupos.entries()];
  }, [filasFiltradas]);
  const hayHistorial = (actual?.filas?.length ?? 0) > 0;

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
      ) : !hayHistorial ? (
        <p>Este docente aún no tiene historial académico registrado por el PTA. Se registra cuando su PTA queda en firme.</p>
      ) : (
        <>
        <div role="group" aria-label="Filtros del historial académico" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          {ETIQUETAS_FILTRO.map(([clave, etiqueta]) => (
            <label key={clave} style={{ display: 'flex', flexDirection: 'column', fontSize: '0.75rem', color: '#475569', gap: 2 }}>
              {etiqueta}
              <select value={filtros[clave]} onChange={(e) => setFiltros((previo) => ({ ...previo, [clave]: e.target.value }))}
                style={{ minWidth: 140, maxWidth: 220, padding: '4px 6px', fontSize: '0.8rem' }}>
                <option value="">Todos</option>
                {opciones[clave].map((valor) => <option key={valor} value={valor}>{valor}</option>)}
              </select>
            </label>
          ))}
        </div>
        <p style={{ margin: '0 0 8px', fontSize: '0.75rem', color: '#475569' }} aria-live="polite">
          {filasFiltradas.length} de {actual?.filas?.length ?? 0} asignaturas
        </p>
        {porPeriodo.length === 0 && <p>Ninguna asignatura coincide con los filtros seleccionados.</p>}
        {porPeriodo.map(([periodo, filas]) => (
          <div key={periodo} style={{ marginBottom: 14 }}>
            <h4 style={{ margin: '0 0 6px', fontSize: '0.9rem' }}>Periodo {periodo}</h4>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #cbd5e1' }}>
                    <th scope="col">CETAP</th><th scope="col">Territorial</th><th scope="col">Programa</th>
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
        ))}
        </>
      )}
    </section>
  );
}
