import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FilePlus2,
  Inbox,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  additionalApi,
  dateTime,
  defaultRequestFilters,
  deliveryLabels,
  errorMessage,
  kindLabel,
  statuses,
  type RequestDetail,
} from './api';
import './additional.css';

const AdditionalEditor = lazy(() =>
  import('./AdditionalEditor').then((m) => ({ default: m.AdditionalEditor })),
);

type PageResult = Awaited<ReturnType<typeof additionalApi.list>>;
const pagesFor = ({ total, pageSize }: PageResult) => Math.max(1, Math.ceil(total / pageSize));

export function AdditionalRequests({ onDashboard }: { onDashboard: () => void }) {
  const [filters, setFilters] = useState(defaultRequestFilters);
  const { search, status, from, to, order } = filters;
  const invalidRange = !!(from && to && from > to);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<PageResult>();
  const listRef = useRef<HTMLUListElement>(null);
  const focusPage = useRef(false);
  const [detail, setDetail] = useState<RequestDetail>();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  function changeFilters(changes: Partial<typeof filters>) {
    focusPage.current = false;
    setFilters((previous) => ({ ...previous, ...changes }));
    setPage(1);
  }

  useEffect(() => {
    if (detail) return;
    let active = true;
    setError('');
    setResult(undefined);
    if (invalidRange) return;
    const timer = window.setTimeout(
      () => {
        additionalApi
          .list({ ...filters, search: filters.search.trim() }, page)
          .then((data) => {
            if (!active) return;
            const lastPage = pagesFor(data);
            if (page > lastPage) {
              setPage(lastPage);
              return;
            }
            setResult(data);
          })
          .catch((err) => {
            if (active) {
              focusPage.current = false;
              setError(errorMessage(err));
            }
          });
      },
      filters.search ? 300 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filters, invalidRange, page, refresh, detail]);

  useEffect(() => {
    if (!result || !focusPage.current) return;
    focusPage.current = false;
    listRef.current?.focus({ preventScroll: true });
    listRef.current?.scrollIntoView?.({ block: 'start' });
  }, [result]);

  function goToPage(next: number) {
    focusPage.current = true;
    setPage(next);
  }

  async function open(id: string) {
    setOpening(true);
    setError('');
    try {
      setDetail(await additionalApi.get(id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setOpening(false);
    }
  }

  if (detail)
    return (
      <Suspense fallback={<p role="status">Abriendo el editor…</p>}>
        <AdditionalEditor initial={detail} onBack={() => setDetail(undefined)} />
      </Suspense>
    );

  const totalPages = result ? pagesFor(result) : 1;
  const offset = result ? (page - 1) * result.pageSize : 0;

  return (
    <section className="add-doc ad-stack">
      <div>
        <button onClick={onDashboard}>
          <ArrowLeft /> Volver a Certificados Laborales
        </button>
      </div>
      <div className="ad-card ad-inbox">
        <header className="ad-bar">
          <div className="ad-line">
            <span className="ad-symbol">
              <FilePlus2 />
            </span>
            <div>
              <h1>Certificados adicionales</h1>
              <p>Revisa las solicitudes y prepara los certificados para su envío.</p>
            </div>
          </div>
          <button onClick={() => setRefresh((value) => value + 1)}>
            <RefreshCw /> Actualizar
          </button>
        </header>
        <div className="ad-filters" role="search" aria-label="Filtrar solicitudes">
          <label className="ad-search">
            Buscar solicitudes
            <Search aria-hidden="true" />
            <input
              type="search"
              placeholder="Radicado, asunto, nombre o documento"
              aria-label="Buscar solicitudes"
              maxLength={150}
              value={search}
              onChange={(e) => changeFilters({ search: e.target.value })}
            />
          </label>
          <label>
            Estado
            <select
              aria-label="Estado de la solicitud"
              value={status}
              onChange={(e) => changeFilters({ status: e.target.value })}
            >
              <option value="">Todos los estados</option>
              {Object.entries(statuses).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Desde
            <input
              type="date"
              value={from}
              max={to || undefined}
              aria-invalid={invalidRange}
              onChange={(e) => changeFilters({ from: e.target.value })}
            />
          </label>
          <label>
            Hasta
            <input
              type="date"
              value={to}
              min={from || undefined}
              aria-invalid={invalidRange}
              onChange={(e) => changeFilters({ to: e.target.value })}
            />
          </label>
          <label>
            Fecha de solicitud
            <select value={order} onChange={(e) => changeFilters({ order: e.target.value })}>
              <option value="desc">Más recientes</option>
              <option value="asc">Más antiguas</option>
            </select>
          </label>
          <button
            type="button"
            title="Limpiar filtros"
            aria-label="Limpiar filtros"
            disabled={!search && !status && !from && !to && order === 'desc'}
            onClick={() => changeFilters(defaultRequestFilters)}
          >
            <RotateCcw aria-hidden="true" /> Limpiar
          </button>
        </div>
        {invalidRange && <p role="alert">La fecha «Desde» no puede ser posterior a «Hasta».</p>}
        {error && <p role="alert">{error}</p>}
        {!result && !error && !invalidRange && (
          <p className="ad-empty" role="status">
            Consultando solicitudes…
          </p>
        )}
        {result && (
          <>
            {!result.items.length ? (
              <div className="ad-empty">
                <Inbox />
                <p>No hay solicitudes que coincidan con esta consulta.</p>
              </div>
            ) : (
              <ul
                ref={listRef}
                className="ad-list"
                tabIndex={-1}
                aria-label={`Solicitudes, página ${page} de ${totalPages}`}
              >
                {result.items.map((row) => (
                  <li key={row.id}>
                    <div>
                      <small>
                        {row.request_number} · {kindLabel(row)}
                      </small>
                      <h3>{row.subject}</h3>
                    </div>
                    <div>
                      <strong>{row.applicant.name}</strong>
                      <small>
                        {row.applicant.documentType} {row.applicant.document}
                      </small>
                    </div>
                    <div>
                      <span className={'ad-pill ' + row.status}>{statuses[row.status]}</span>
                      <small>
                        <time dateTime={row.created_at}>{dateTime(row.created_at)}</time>
                      </small>
                      {row.has_qr && (
                        <small>
                          Consultas QR · {row.verification_count ?? 0}
                          {row.last_verified_at && ' · Última ' + dateTime(row.last_verified_at)}
                        </small>
                      )}
                      {row.delivery && <small>{deliveryLabels[row.delivery]}</small>}
                    </div>
                    <button disabled={opening} onClick={() => void open(row.id)}>
                      {row.delivery ? 'Consultar' : 'Gestionar'} <ArrowRight />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <footer className="ad-bar ad-pagination">
              <p role="status">
                {totalPages > 1 && (
                  <>
                    <strong>
                      {offset + 1}
                      {result.items.length > 1 && `–${offset + result.items.length}`}
                    </strong>{' '}
                    de{' '}
                  </>
                )}
                {result.total} {result.total === 1 ? 'solicitud' : 'solicitudes'}
              </p>
              {totalPages > 1 && (
                <nav aria-label="Paginación de solicitudes">
                  <button
                    type="button"
                    aria-label="Primera página"
                    title="Primera página"
                    disabled={opening || page === 1}
                    onClick={() => goToPage(1)}
                  >
                    <ChevronsLeft />
                  </button>
                  <button
                    type="button"
                    aria-label="Anterior"
                    title="Página anterior"
                    disabled={opening || page === 1}
                    onClick={() => goToPage(page - 1)}
                  >
                    <ChevronLeft /> <span>Anterior</span>
                  </button>
                  <span aria-current="page">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    aria-label="Siguiente"
                    title="Página siguiente"
                    disabled={opening || page === totalPages}
                    onClick={() => goToPage(page + 1)}
                  >
                    <span>Siguiente</span> <ChevronRight />
                  </button>
                  <button
                    type="button"
                    aria-label="Última página"
                    title="Última página"
                    disabled={opening || page === totalPages}
                    onClick={() => goToPage(totalPages)}
                  >
                    <ChevronsRight />
                  </button>
                </nav>
              )}
            </footer>
          </>
        )}
      </div>
    </section>
  );
}
