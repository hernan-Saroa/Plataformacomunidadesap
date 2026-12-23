import { useEffect, useState } from 'react';

import { getRevisionProgramador, type RevisionProgramador } from '../services/api/concertacionApi';
import { useRevisionProgramacion } from '../services/actualizacionProgramacion';

const TIPOS: Record<string, string> = { investigacion: 'Investigación', movilidad: 'Movilidad', perfil: 'Perfil', otra: 'Otra' };

/**
 * Lo que volvió a manos de quien asigna: novedades de los docentes y devoluciones, con su motivo.
 * Sin esta lista solo se veían al buscar al docente exacto en «Disponibilidad Docente».
 */
export function PorAtenderProgramador({ idPeriodo }: { idPeriodo: string }) {
  const revision = useRevisionProgramacion('concertacion');
  const [filas, setFilas] = useState<RevisionProgramador[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    getRevisionProgramador(idPeriodo)
      .then((r) => { if (vigente) { setFilas(r.filter((f) => f.estado === 'NOVEDAD' || f.estado === 'DEVUELTA')); setError(''); } })
      .catch((e) => { if (vigente) { setFilas(null); setError(e?.message || 'No se pudieron consultar las novedades.'); } });
    return () => { vigente = false; };
  }, [idPeriodo, revision]);

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  return (
    <section aria-label="Por atender en la asignación" className="space-y-3 mb-6">
      <h3 className="font-bold text-slate-800">Novedades y devoluciones por atender</h3>
      {filas === null && <p role="status" className="text-sm text-slate-500">Consultando novedades…</p>}
      {filas?.length === 0 && <p className="text-sm text-slate-500">No hay novedades ni devoluciones en este periodo.</p>}
      {filas?.map((f) => (
        <div key={f.idConcertacion} className="bg-white p-4 rounded-xl border border-amber-200 space-y-1">
          <p className="font-semibold text-slate-800">{f.docente} <span className="text-xs text-slate-400">CC {f.documento}</span></p>
          <p className="text-xs text-slate-500">
            {f.nivel === 'pregrado' ? 'Pregrado' : 'Posgrado'} · {f.numFranjas} franja(s) · {f.horas} h · {f.estado === 'NOVEDAD' ? 'Novedad del docente' : 'Devuelta'}
          </p>
          {f.estado === 'NOVEDAD' && f.novedad && <p className="text-sm text-amber-800">{TIPOS[f.novedad.tipo] ?? f.novedad.tipo}: {f.novedad.justificacion}</p>}
          {f.estado === 'DEVUELTA' && f.comentario && <p className="text-sm text-amber-800">{f.comentario}</p>}
        </div>
      ))}
      {!!filas?.length && <p className="text-xs text-slate-500">Haga el ajuste y vuelva a enviarla desde «Disponibilidad Docente», buscando al docente.</p>}
    </section>
  );
}
