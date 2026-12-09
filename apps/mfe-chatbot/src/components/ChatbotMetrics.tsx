import React, { useEffect, useRef, useState } from 'react';
import { Activity, ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, BarChart3, ClipboardCheck, Download, FileSearch, Info, LoaderCircle, MessagesSquare, RefreshCw, Search } from 'lucide-react';
import { ChatbotHttpError, createChatbotService, type ChatbotUsageReport, type UsageChannel, type UsagePeriod } from '../services/chatbot.service';
import './ChatbotMetrics.css';

const number = new Intl.NumberFormat('es-CO');
const percentage = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });
const difference = new Intl.NumberFormat('es-CO', { signDisplay: 'exceptZero', maximumFractionDigits: 1 });
const fullDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const formatDate = (value: string, format = fullDate) => format.format(new Date(value + 'T00:00:00Z'));
const quantity = (value: number, singular: string, plural: string) => number.format(value) + ' ' + (value === 1 ? singular : plural);
const channels: Record<UsageChannel, string> = { todos: 'Todos los canales', temporal: 'Chat temporal', historial: 'Historial guardado' };
const channelOptions: Record<UsageChannel, string> = { todos: 'Todos', temporal: 'Temporal', historial: 'Historial' };

type Group = 'temas' | 'categorias' | 'dias';
type ReportRow = ChatbotUsageReport['consultas'][number];
type NumericColumn = 'total' | 'vacios' | 'respaldadas';
type SortColumn = 'nombre' | NumericColumn;
type SortOrder = { column: SortColumn; ascending: boolean };
const groups: Record<Group, string> = { temas: 'Por tema', categorias: 'Por categoría', dias: 'Por día' };
const columns: { id: NumericColumn; label: string }[] = [
  { id: 'total', label: 'Consultas' },
  { id: 'vacios', label: 'Vacíos' },
  { id: 'respaldadas', label: 'Con respaldo' },
];
const outcomes = [
  { id: 'verificada', label: 'Con respaldo', tone: 'teal' },
  { id: 'vacio', label: 'Vacío documental', tone: 'amber' },
  { id: 'indisponible', label: 'Fuente no disponible', tone: 'red' },
  { id: 'aclaracion', label: 'Requiere aclaración', tone: 'blue' },
  { id: 'alcance', label: 'Fuera de alcance o restringida', tone: 'purple' },
  { id: 'orientacion', label: 'Orientación u otro resultado', tone: 'slate' },
];

function getRows(report: ChatbotUsageReport, group: Group): ReportRow[] {
  if (group === 'dias') return report.serie.map(({ fecha, ...values }) => ({ id: fecha, nombre: formatDate(fecha), ...values }));
  if (group === 'categorias') return report.categorias;
  const gaps = new Map(report.vaciosPorTema.map(row => [row.id, row.total]));
  return report.consultas.map(row => ({ ...row, vacios: row.vacios ?? gaps.get(row.id) ?? 0 }));
}

function exportCsv(report: ChatbotUsageReport) {
  const previous = report.comparacion;
  const rows: (string | number)[][] = [
    ['Sección', 'Indicador', 'Consultas o valor', 'Con respaldo', 'Vacíos', 'Fuente no disponible', 'Detalle'],
    ['Período', 'Desde (Bogotá)', report.desde],
    ['Período', 'Hasta (Bogotá)', report.hasta],
    ['Período', 'Canal', channels[report.canal]],
    ['Resumen', 'Consultas', report.total, report.verificadas, report.vacios,
      report.resultados.find(row => row.id === 'indisponible')?.total ?? 0],
    ['Resumen', 'Precisión percibida', report.valoraciones ? percentage.format(report.correctas / report.valoraciones) : 'Sin valoraciones',
      '', '', '', quantity(report.correctas, 'respuesta correcta', 'respuestas correctas') + ' de ' + quantity(report.valoraciones, 'valoración', 'valoraciones')],
    ['Canales', channels.temporal, report.canales.temporal],
    ['Canales', channels.historial, report.canales.historial],
  ];
  if (previous) rows.push(['Comparación', 'Consultas', previous.total, previous.respaldadas ?? '', previous.vacios ?? '',
    previous.indisponibles ?? '', previous.desde + ' a ' + previous.hasta]);
  for (const group of Object.keys(groups) as Group[]) {
    for (const row of getRows(report, group)) {
      rows.push([groups[group], group === 'dias' ? row.id : row.nombre, row.total,
        row.respaldadas ?? '', row.vacios ?? '', row.indisponibles ?? '']);
    }
  }
  for (const { nombre, total } of report.resultados) rows.push(['Resultado', nombre, total]);
  const csv = rows.map(row => rows[0].map((_, column) => {
    const cell = row[column] ?? '';
    const value = String(cell);
    const safe = typeof cell === 'string' && /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'chatbot-uso-' + report.desde + '-' + report.hasta + '-' + report.canal + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Kpi({ label, value, detail, icon: Icon, tone, change }: {
  label: string; value: string; detail: string; icon: typeof Activity; tone: string; change?: string;
}) {
  return <div className="esap-usage__kpi" data-tone={tone}>
    <div className="esap-usage__kpi-heading"><Icon size={19} aria-hidden="true" /><span>{label}</span></div>
    <strong>{value}</strong>
    <small>{detail}</small>
    {change && <span className="esap-usage__change">{change}</span>}
  </div>;
}

function Trend({ series }: { series: ChatbotUsageReport['serie'] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const span = series.length > 31 ? 7 : 1;
  const bars = Array.from({ length: Math.ceil(series.length / span) }, (_, index) => {
    const days = series.slice(index * span, (index + 1) * span);
    return {
      start: days[0].fecha,
      end: days[days.length - 1].fecha,
      total: days.reduce((sum, day) => sum + day.total, 0),
    };
  });
  const maximum = Math.max(1, ...bars.map(bar => bar.total));
  const active = selected === null ? undefined : bars[selected];
  const unit = span === 1 ? 'por día' : 'por bloques de 7 días';
  return <section className="esap-usage__card esap-usage__trend">
    <div className="esap-usage__card-head">
      <h3>Actividad {unit}</h3>
      <span className="esap-usage__chart-count">
        {active ? formatDate(active.start, shortDate) + (active.end === active.start ? '' : ' – ' + formatDate(active.end, shortDate))
          + ' · ' + number.format(active.total) : 'Pico · ' + number.format(maximum)}
      </span>
    </div>
    <div role="img" aria-label={'Volumen de consultas ' + unit + '. El detalle diario está en la tabla.'} className="esap-usage__chart">
      <div className="esap-usage__plot-scale" aria-hidden="true"><span>{number.format(maximum)}</span><span>0</span></div>
      <div className="esap-usage__plot" aria-hidden="true" onPointerLeave={() => setSelected(null)}>
        {bars.map(({ start, total }, index) =>
          <div key={start} className="esap-usage__plot-column" onPointerEnter={() => setSelected(index)}
            onClick={() => setSelected(index)} data-active={index === selected}>
            <span style={{ height: total ? ((total / maximum) * 100) + '%' : '2px' }} />
          </div>)}
      </div>
      <div className="esap-usage__plot-axis" aria-hidden="true">
        <span>{formatDate(bars[0].start, shortDate)}</span>
        <span>{formatDate(bars[bars.length - 1].end, shortDate)}</span>
      </div>
    </div>
  </section>;
}

function Outcomes({ report }: { report: ChatbotUsageReport }) {
  const counts = new Map(report.resultados.map(row => [row.id, row.total]));
  const rows = outcomes.map(row => ({ ...row, total: counts.get(row.id) ?? 0 })).filter(row => row.total > 0);
  return <section className="esap-usage__card esap-usage__outcomes">
    <h3>Resultados de atención</h3>
    {rows.length === 0 ? <p>Sin resultados clasificados.</p> : <>
      <div className="esap-usage__stack" aria-hidden="true">
        {rows.map(row => <span key={row.id} data-tone={row.tone} style={{ flexGrow: row.total }} />)}
      </div>
      <ul>
        {rows.map(row => <li key={row.id}>
          <span className="esap-usage__outcome-label"><i data-tone={row.tone} aria-hidden="true" />{row.label}</span>
          <span className="esap-usage__outcome-value"><strong>{number.format(row.total)}</strong>
            <small>{percentage.format(row.total / report.total)}</small></span>
        </li>)}
      </ul>
    </>}
  </section>;
}

function compareRows(a: ReportRow, b: ReportRow, group: Group, { column, ascending }: SortOrder) {
  const order = ascending ? 1 : -1;
  if (column === 'nombre') {
    const nameOrder = group === 'dias' ? a.id.localeCompare(b.id) : a.nombre.localeCompare(b.nombre, 'es');
    return order * nameOrder;
  }
  const first = a[column];
  const second = b[column];
  if (first === undefined || second === undefined) return Number(first === undefined) - Number(second === undefined);
  return order * (first - second) || a.nombre.localeCompare(b.nombre, 'es');
}

const normalized = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();

function ReportTable({ report, group, onGroup, onlyGaps, setOnlyGaps, focusTarget }: {
  report: ChatbotUsageReport;
  group: Group;
  onGroup: (value: Group) => void;
  onlyGaps: boolean;
  setOnlyGaps: (value: boolean) => void;
  focusTarget: React.RefObject<HTMLHeadingElement | null>;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOrder>();
  const activeSort: SortOrder = onlyGaps && !sort ? { column: 'vacios', ascending: false }
    : sort ?? (group === 'dias' ? { column: 'nombre', ascending: false } : { column: 'total', ascending: false });
  const all = getRows(report, group);
  const canFilterGaps = all.some(row => row.vacios !== undefined);
  const rows = all.filter(row => normalized(row.nombre).includes(normalized(query))
    && (!onlyGaps || !canFilterGaps || (row.vacios ?? 0) > 0))
    .sort((a, b) => compareRows(a, b, group, activeSort));
  const titleColumn = group === 'dias' ? 'Fecha' : group === 'categorias' ? 'Categoría' : 'Tema';

  function sortHeader(column: SortColumn, label: string) {
    const selected = activeSort.column === column;
    const Icon = !selected ? ArrowDownUp : activeSort.ascending ? ArrowUp : ArrowDown;
    return <th key={column} scope="col" aria-sort={selected ? (activeSort.ascending ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort({ column, ascending: selected ? !activeSort.ascending : column === 'nombre' })}>
        <span>{label}</span><Icon size={13} aria-hidden="true" />
      </button>
    </th>;
  }

  return <section className="esap-usage__card esap-usage__details">
    <div className="esap-usage__card-head">
      <h3 tabIndex={-1} ref={focusTarget}>Detalle de consultas</h3>
      <div className="esap-usage__group-switch" role="group" aria-label="Tipo de tabla">
        {(Object.keys(groups) as Group[]).map(option => <button key={option} type="button" aria-pressed={group === option}
          onClick={() => { onGroup(option); setSort(undefined); setQuery(''); }}>{groups[option]}</button>)}
      </div>
    </div>
    <div className="esap-usage__table-tools">
      {group !== 'dias' && <label className="esap-usage__search"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label={'Buscar por ' + titleColumn.toLowerCase()} placeholder={'Buscar ' + titleColumn.toLowerCase()}
          value={query} onChange={event => setQuery(event.target.value)} /></label>}
      {canFilterGaps && <label className="esap-usage__check">
        <input type="checkbox" checked={onlyGaps} onChange={event => { setOnlyGaps(event.target.checked); setSort(undefined); }} />
        Solo con vacíos
      </label>}
      <span className="esap-usage__row-count" aria-live="polite">{number.format(rows.length)} de {number.format(all.length)}</span>
    </div>
    {rows.length === 0 ? <p className="esap-usage__table-empty">No hay filas que coincidan con estos filtros.</p> :
      <div className="esap-usage__table-scroll" tabIndex={0} aria-label={'Desplazar tabla ' + groups[group].toLowerCase()}>
        <table aria-label={'Consultas ' + groups[group].toLowerCase()}>
          <thead><tr>{sortHeader('nombre', titleColumn)}{columns.map(({ id, label }) => sortHeader(id, label))}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <th scope="row">{row.nombre}</th>
            <td>{number.format(row.total)}</td>
            <td data-gap={Boolean(row.vacios)}>{row.vacios === undefined ? '—' : number.format(row.vacios)}
              {!!row.vacios && row.total > 0 && <small>{percentage.format(row.vacios / row.total)}</small>}</td>
            <td>{row.respaldadas === undefined ? '—' : number.format(row.respaldadas)}
              {row.respaldadas !== undefined && row.total > 0 && <small>{percentage.format(row.respaldadas / row.total)}</small>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

export function ChatbotMetrics({ apiBaseUrl }: { apiBaseUrl?: string }) {
  const [period, setPeriod] = useState<UsagePeriod>(30);
  const [channel, setChannel] = useState<UsageChannel>('todos');
  const [revision, setRevision] = useState(0);
  const [group, setGroup] = useState<Group>('temas');
  const [onlyGaps, setOnlyGaps] = useState(false);
  const [tableReset, setTableReset] = useState(0);
  const [focusDetails, setFocusDetails] = useState(false);
  const [load, setLoad] = useState<{ key: string; report?: ChatbotUsageReport; error?: string }>();
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const requestKey = JSON.stringify([apiBaseUrl, channel, period, revision]);
  const report = load?.key === requestKey ? load.report : undefined;
  const error = load?.key === requestKey ? load.error : undefined;

  useEffect(() => {
    const request = new AbortController();
    createChatbotService(apiBaseUrl).reportarUso(period, channel, request.signal)
      .then(result => { if (!request.signal.aborted) setLoad({ key: requestKey, report: result }); })
      .catch(failure => {
        if (request.signal.aborted) return;
        setLoad({ key: requestKey, error: failure instanceof ChatbotHttpError && failure.status === 403
          ? 'Tu cuenta no tiene permiso para consultar las métricas del chatbot.'
          : 'No pudimos cargar las métricas. Intenta actualizar el reporte.' });
      });
    return () => request.abort();
  }, [apiBaseUrl, channel, period, requestKey]);

  useEffect(() => {
    if (!focusDetails) return;
    detailsHeading.current?.focus({ preventScroll: true });
    detailsHeading.current?.scrollIntoView?.({ block: 'start' });
    setFocusDetails(false);
  }, [focusDetails]);

  const previous = report?.comparacion;
  const hasBaseline = Boolean(previous && previous.total > 0);
  const volumeChange = report && previous && hasBaseline ? difference.format(100 * (report.total - previous.total) / previous.total) + ' % vs. período anterior' : undefined;
  const gapChange = report && report.total > 0 && previous && hasBaseline && previous.vacios !== undefined
    ? difference.format(100 * (report.vacios / report.total - previous.vacios / previous.total)) + ' pp vs. período anterior' : undefined;
  const priority = report?.vaciosPorTema[0];

  return <div className="esap-usage">
    <header className="esap-usage__header">
      <div className="esap-usage__title">
        <span className="esap-usage__title-icon"><BarChart3 size={25} aria-hidden="true" /></span>
        <div><h2>Métricas de uso</h2><p>Actividad, calidad de las respuestas y temas que necesitan revisión.</p></div>
      </div>
      <button type="button" className="esap-usage__export" title="Descargar el período y canal seleccionados" disabled={!report}
        onClick={() => report && exportCsv(report)}><Download size={17} aria-hidden="true" />Exportar CSV</button>
    </header>
    <div className="esap-usage__filters">
      <label>Período<select value={period} onChange={event => { setPeriod(Number(event.target.value) as UsagePeriod); setOnlyGaps(false); setRevision(value => value + 1); }}>
        <option value={7}>7 días</option><option value={30}>30 días</option><option value={90}>90 días</option>
      </select></label>
      <label>Canal<select value={channel} onChange={event => { setChannel(event.target.value as UsageChannel); setOnlyGaps(false); setRevision(value => value + 1); }}>
        {Object.entries(channelOptions).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <button type="button" className="esap-usage__refresh" onClick={() => setRevision(value => value + 1)}>
        <RefreshCw size={16} aria-hidden="true" />Actualizar
      </button>
      {report && <div className="esap-usage__date">
        <span>{formatDate(report.desde)} – {formatDate(report.hasta)} <span className="esap-usage__date-note">· Día en curso</span></span>
        {previous && <small>{hasBaseline
          ? 'Anterior: ' + formatDate(previous.desde, shortDate) + ' – ' + formatDate(previous.hasta, shortDate)
          : 'Sin registros en el período anterior'}</small>}
      </div>}
    </div>
    {error ? <div className="esap-usage__state" role="alert"><Info size={22} aria-hidden="true" /><p>{error}</p></div>
      : !report ? <div className="esap-usage__state" role="status">
        <LoaderCircle className="esap-usage__loading" size={22} aria-hidden="true" /><p>Cargando métricas…</p>
      </div> : <div className="esap-usage__content">
        <div className="esap-usage__kpis">
          <Kpi icon={MessagesSquare} tone="blue" label="Consultas" value={number.format(report.total)}
            detail={quantity(report.canales.temporal, 'temporal', 'temporales') + ' · ' + quantity(report.canales.historial, 'guardada', 'guardadas')} change={volumeChange} />
          <Kpi icon={Activity} tone="teal" label="Con respaldo" value={report.total ? percentage.format(report.verificadas / report.total) : '—'}
            detail={quantity(report.verificadas, 'respuesta respaldada', 'respuestas respaldadas')} />
          <Kpi icon={FileSearch} tone="amber" label="Vacíos documentales" value={report.total ? percentage.format(report.vacios / report.total) : '—'}
            detail={quantity(report.vacios, 'consulta sin evidencia suficiente', 'consultas sin evidencia suficiente')} change={gapChange} />
          <Kpi icon={ClipboardCheck} tone="purple" label="Precisión percibida"
            value={report.valoraciones ? percentage.format(report.correctas / report.valoraciones) : '—'}
            detail={report.valoraciones ? quantity(report.correctas, 'respuesta correcta', 'respuestas correctas') + ' de ' + quantity(report.valoraciones, 'valoración', 'valoraciones')
              : channel === 'historial' ? 'Solo se mide en el chat temporal' : 'Sin valoraciones en este período'} />
        </div>
        {report.total === 0 ? <div className="esap-usage__state" role="status">
          <BarChart3 size={24} aria-hidden="true" /><div><h3>No hay consultas en este período</h3>
            <p>Prueba con más días o selecciona todos los canales.</p></div>
        </div> : <>
          {priority && <aside className="esap-usage__priority">
            <div><h3>Mayor número de vacíos</h3>
              <p><strong>{priority.nombre}</strong><span>{quantity(priority.total, 'consulta', 'consultas')}</span></p>
            </div>
            <button type="button" onClick={() => { setGroup('temas'); setOnlyGaps(true); setTableReset(value => value + 1); setFocusDetails(true); }}>
              Revisar vacíos<ArrowRight size={16} aria-hidden="true" />
            </button>
          </aside>}
          <div className="esap-usage__analysis">
            {report.serie.length > 0 && <Trend series={report.serie} />}
            <Outcomes report={report} />
          </div>
          <ReportTable key={tableReset} report={report} group={group} onGroup={value => { setGroup(value); setOnlyGaps(false); }}
            onlyGaps={onlyGaps} setOnlyGaps={setOnlyGaps} focusTarget={detailsHeading} />
        </>}
        <details className="esap-usage__definitions">
          <summary>Cómo se calculan las métricas</summary>
          <p>La precisión percibida usa las valoraciones voluntarias del chat temporal. El porcentaje con respaldo incluye orientación verificada y evidencia documental. La indisponibilidad de una fuente se registra aparte de los vacíos documentales.</p>
          <p>Las consultas se agrupan por tema. El período actual incluye el día de hoy en hora de Bogotá. El anterior tiene la misma duración. La diferencia entre porcentajes se expresa en puntos porcentuales (pp). El chat temporal se contabiliza desde la activación de la captura.</p>
        </details>
      </div>}
  </div>;
}
