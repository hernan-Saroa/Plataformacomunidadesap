import React from 'react';
import {
  AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Download, FileSpreadsheet, Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { pesosCOP } from './primaTecnicaEntrada';
import { libroReportePrimas, type detallePrimas } from './primaTecnicaCarga';

const PAGE_SIZE = 50;
type Filter = 'all' | 'ok' | 'review' | 'warning';
type Props = {
  rows: ReturnType<typeof detallePrimas>;
  finished: boolean;
};

function normalize(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function PrimaTecnicaReporte({ rows, finished }: Props) {
  const summary = React.useMemo(() => {
    const counts = new Map<string, number>();
    let pending = 0;
    let warnings = 0;
    for (const row of rows) {
      if (row.revisar) pending++;
      if (row.conAlerta) warnings++;
      counts.set(row.estado, (counts.get(row.estado) ?? 0) + 1);
    }
    return { pending, warnings, count: (status: string) => counts.get(status) ?? 0 };
  }, [rows]);
  const { pending, warnings, count } = summary;
  const accepted = rows.length - pending;
  const [filter, setFilter] = React.useState<Filter>(finished && pending ? 'review' : 'all');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const searchLabel = React.useRef<HTMLLabelElement>(null);
  const preview = React.useRef<HTMLDivElement>(null);
  const term = normalize(search);
  const filtered = React.useMemo(() => {
    if (filter === 'all' && !term) return rows;
    return rows.filter(row => {
      if ((filter === 'review' && !row.revisar) || (filter === 'ok' && row.revisar)) return false;
      if (filter === 'warning' && !row.conAlerta) return false;
      if (!term) return true;
      if (term.startsWith('#')) return String(row.rowNumber) === term.slice(1);
      return normalize(row.fullName).includes(term) || normalize(row.idNumber).includes(term);
    });
  }, [rows, filter, term]);
  const pages = Math.ceil(filtered.length / PAGE_SIZE);
  const start = (page - 1) * PAGE_SIZE;
  const previewBulkRows = filtered.slice(start, start + PAGE_SIZE);
  React.useLayoutEffect(() => {
    if (preview.current) preview.current.scrollTop = 0;
  }, [filtered, page]);
  const unconfirmed = count('Sin confirmar');
  const unsent = count('No enviada');

  async function download(scope: 'completo' | 'observaciones') {
    try {
      const XLSX = await import('xlsx');
      const filename = scope === 'completo' ? 'Reporte_primas.xlsx' : 'Observaciones_primas.xlsx';
      XLSX.writeFile(libroReportePrimas(XLSX, rows, scope), filename);
    } catch {
      toast.error('No se pudo descargar el reporte. Consulta los detalles en la tabla.');
    }
  }

  function changeFilter(next: Filter) {
    setFilter(next);
    setPage(1);
  }

  function changePage(next: number) {
    searchLabel.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    setPage(next);
  }

  return (
    <>
      <div className="prima-report__toolbar">
        <h4 id="prima-report-title" className="font-semibold text-slate-900">
          {finished ? 'Resultado de la carga masiva' : 'Vista previa y validación del archivo'}
        </h4>
        <div className="prima-report__downloads">
          <button type="button" onClick={() => download('completo')} className="prima-report__button">
            <Download size={16} /> Reporte completo
          </button>
          {(pending > 0 || warnings > 0) && (
            <button type="button" onClick={() => download('observaciones')} className="prima-report__button">
              <Download size={16} /> Descargar observaciones
            </button>
          )}
        </div>
      </div>
      <div className="prima-report__filters" data-warnings={warnings > 0} role="group" aria-label="Filtrar filas del archivo">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => changeFilter('all')}>
          <FileSpreadsheet size={18} /> Todas ({rows.length})
        </button>
        <button type="button" aria-pressed={filter === 'ok'} disabled={!accepted} onClick={() => changeFilter('ok')}>
          <CheckCircle2 size={18} /> {finished ? 'Guardadas' : 'Válidas'} ({accepted})
        </button>
        <button type="button" aria-pressed={filter === 'review'} disabled={!pending} onClick={() => changeFilter('review')}>
          <AlertCircle size={18} /> Por revisar ({pending})
        </button>
        {warnings > 0 && (
          <button type="button" aria-pressed={filter === 'warning'} onClick={() => changeFilter('warning')}>
            <AlertCircle size={18} /> Con alerta ({warnings})
          </button>
        )}
      </div>
      <div role="status" className="prima-report__notice" data-warning={pending > 0 || warnings > 0}>
        {finished ? (
          <>
            <strong>
              Creadas: {count('Creada')} · Actualizadas: {count('Actualizada')} · Omitidas: {count('Omitida')} · Rechazadas: {count('Rechazada')}
              {unsent > 0 && ` · No enviadas: ${unsent}`}
              {unconfirmed > 0 && ` · Sin confirmar: ${unconfirmed}`}
              {warnings > 0 && ` · Guardadas con alerta: ${warnings}`}
            </strong>
            {unconfirmed > 0 ? <p>Consulta las primas sin confirmar antes de volver a cargarlas.</p>
              : pending > 0 ? <p>Corrige y vuelve a enviar solo las filas pendientes.</p>
              : <p>Se guardaron todas las filas del archivo.</p>}
            {warnings > 0 && <p>Las filas con alerta ya están guardadas. No requieren corrección ni reenvío.</p>}
          </>
        ) : !accepted ? (
          <strong>Ninguna fila es válida. Corrige las observaciones y selecciona el archivo de nuevo.</strong>
        ) : (
          <>
            <strong>Se enviarán todas las filas válidas del archivo, incluso si aplicas filtros.</strong>
            <p>Si ya existe una prima en esta categoría, se actualizará.</p>
            {rows.some(row => row.isValid && row.input?.amount != null) && (
              <p>Los valores fijos se guardarán con alerta si superan el salario mensual o si no hay contrato activo. Sin registro laboral se usarán el nombre y el documento del archivo.</p>
            )}
          </>
        )}
      </div>
      <div className="prima-report__toolbar prima-report__navigation">
        <label ref={searchLabel} className="prima-report__search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar en el reporte por nombre, documento o número de fila"
            placeholder="Nombre, documento o #fila"
            value={search}
            onChange={event => { setSearch(event.target.value); setPage(1); }}
          />
        </label>
        <span className="prima-report__range" aria-live="polite">
          {filtered.length ? `${start + 1}–${start + previewBulkRows.length} de ${filtered.length}` : 'Sin coincidencias'}
        </span>
        {pages > 1 && (
          <nav className="prima-report__pages" aria-label="Paginación del reporte">
            <button type="button" aria-label="Primera página" title="Primera página"
              disabled={page === 1} onClick={() => changePage(1)}><ChevronsLeft size={18} /></button>
            <button type="button" aria-label="Página anterior" title="Página anterior"
              disabled={page === 1} onClick={() => changePage(page - 1)}><ChevronLeft size={18} /></button>
            <select aria-label="Página del reporte" value={page} onChange={event => changePage(Number(event.target.value))}>
              {Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>{i + 1} de {pages}</option>)}
            </select>
            <button type="button" aria-label="Página siguiente" title="Página siguiente"
              disabled={page === pages} onClick={() => changePage(page + 1)}><ChevronRight size={18} /></button>
            <button type="button" aria-label="Última página" title="Última página"
              disabled={page === pages} onClick={() => changePage(pages)}><ChevronsRight size={18} /></button>
          </nav>
        )}
      </div>
      {!filtered.length ? (
        <button type="button" className="prima-report__button" onClick={() => { setSearch(''); changeFilter('all'); }}>
          Limpiar búsqueda y filtros
        </button>
      ) : (
        <div className="prima-dialog__preview" ref={preview}>
          <table aria-label="Detalle de filas de la prima" className="w-full text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Fila</th>
                <th className="px-3 py-2 text-left font-semibold">Nombre</th>
                <th className="px-3 py-2 text-left font-semibold">Documento</th>
                <th className="px-3 py-2 text-left font-semibold">Porcentaje</th>
                <th className="px-3 py-2 text-left font-semibold">Valor fijo (COP)</th>
                <th className="px-3 py-2 text-left font-semibold">Validación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {previewBulkRows.map((row) => (
                <tr
                  key={`bulk-preview-${row.rowNumber}-${row.idNumber || ''}`}
                  className={row.revisar ? 'bg-red-50' : row.conAlerta ? 'bg-amber-50' : 'bg-white hover:bg-slate-50'}
                >
                  <td data-label="Fila" className="text-slate-700 font-medium">
                    {row.rowNumber}
                  </td>
                  <td data-label="Nombre" className="text-slate-800">
                    <span className="break-words whitespace-normal">
                      {row.fullName || '-'}
                    </span>
                  </td>
                  <td data-label="Documento" className="text-slate-800">
                    {row.idNumber || '-'}
                  </td>
                  <td data-label="Porcentaje" className="text-slate-800">
                    {row.percentage || '—'}
                  </td>
                  <td data-label="Valor fijo (COP)" className="text-slate-800">
                    {row.input?.amount ? pesosCOP(row.input.amount) : row.amount || '—'}
                  </td>
                  <td data-label="Validación">
                    <strong className={row.revisar ? 'text-red-700' : 'text-emerald-700'}>{row.estado}</strong>
                    {row.conAlerta && <span className="prima-report__alert">Alerta</span>}
                    {row.mensajes.map((message, i) => (
                      <p className="mt-1 text-slate-700" key={i}>{message}</p>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="prima-report__end">
          <button type="button" className="prima-report__button" onClick={() => searchLabel.current?.scrollIntoView({ block: 'start' })}>
            Volver al buscador
          </button>
          {page < pages && (
            <button type="button" className="prima-report__button" onClick={() => changePage(page + 1)}>Siguiente página</button>
          )}
        </div>
      )}
    </>
  );
}
