import { useEffect, useState } from 'react';
import { QrCode, RefreshCw } from 'lucide-react';
import { additionalApi, dateTime, errorMessage, type RequestDetail } from './api';

export function QrVisits({ row }: { row: RequestDetail }) {
  const [page, setPage] = useState(1);
  const [refresh, reload] = useState(0);
  const [log, setLog] = useState<Awaited<ReturnType<typeof additionalApi.log>>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    setLog(undefined);
    additionalApi
      .log(row.id, page)
      .then((data) => {
        if (active) setLog(data);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [page, refresh, row.id]);
  const total = log?.verification_count ?? row.verification_count ?? 0;
  return (
    <section className="ad-stack ad-qr-visits">
      <div className="ad-bar">
        <h2 className="ad-line">
          <QrCode /> Consultas del QR · {total}
        </h2>
        <button
          title="Actualizar consultas"
          onClick={() => {
            setPage(1);
            reload(refresh + 1);
          }}
        >
          <RefreshCw />
        </button>
      </div>
      <small>
        {row.request_number} · Consultas públicas anónimas en hora de Colombia. Una persona puede consultar
        varias veces.
      </small>
      {error ? (
        <p role="alert">{error}</p>
      ) : !log ? (
        <p role="status">Consultando…</p>
      ) : !total ? (
        <p>Sin verificaciones registradas.</p>
      ) : (
        <>
          <ol>
            {log.visits.map((at, i) => (
              <li key={i} className="ad-bar">
                <span>Consulta {total - (page - 1) * 10 - i}</span>
                <time dateTime={at}>{dateTime(at)}</time>
              </li>
            ))}
          </ol>
          {total > 10 && (
            <div className="ad-bar">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                Anterior
              </button>
              <small>
                {page} / {Math.ceil(total / 10)}
              </small>
              <button disabled={page * 10 >= total} onClick={() => setPage(page + 1)}>
                Siguiente
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
