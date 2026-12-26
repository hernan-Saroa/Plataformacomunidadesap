import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { getPtaStatusVisual, normalizePtaStatus } from '../../pta/shared/ptaStatusVisuals';

/** Periodo del docente con su PTA, como lo entrega `GET /pta/mis-periodos`. */
export interface PeriodoPta {
  codigo: string;
  nombre?: string | null;
  tipo?: string | null;
  estado?: string | null;
  extraordinario?: boolean;
  fechaInicio?: string | null;
  fechaFin?: string | null;
  ptas?: Array<{ id: string; estado: string }>;
  puede_crear?: boolean;
  motivo_no_crear?: string | null;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** Fecha civil `AAAA-MM-DD…` sin pasar por la zona horaria del navegador. */
function fechaCorta(valor: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor ?? ''));
  return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}` : '';
}

export function fechasDelPeriodo(p: any): string {
  const inicio = fechaCorta(p?.fechaInicio ?? p?.fecha_inicio);
  const fin = fechaCorta(p?.fechaFin ?? p?.fecha_fin);
  return inicio && fin ? `${inicio} al ${fin}` : 'Sin fechas registradas';
}

export function tipoDelPeriodo(p: any): string {
  const tipo = p?.tipo === 'personalizado' ? 'Personalizado' : p?.tipo === 'semestral' || /^\d{4}-[12]$/.test(String(p?.codigo ?? '')) ? 'Semestre' : 'Periodo';
  return p?.extraordinario ? `${tipo} · extraordinario` : tipo;
}

const ESTADO_PERIODO: Record<string, string> = {
  en_curso: 'En curso', concertacion: 'En concertación', planeacion: 'En planeación', cerrado: 'Cerrado',
};

function EstadoPta({ estado, cuantos = 1 }: { estado?: string | null; cuantos?: number }) {
  // El docente no ve en qué nivel interno va la aprobación (igual que en sus tarjetas).
  const pendiente = normalizePtaStatus(estado).startsWith('PENDIENTE');
  const visual = estado ? getPtaStatusVisual(pendiente ? 'PENDIENTE_APROBACION' : estado) : { label: 'Sin PTA', color: '#64748B', bg: '#FFFFFF', border: '#CBD5E1' };
  return (
    <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap"
      style={{ color: visual.color, background: visual.bg, borderColor: visual.border }}>
      {visual.label}{cuantos > 1 ? ` (${cuantos})` : ''}
    </span>
  );
}

/**
 * Selector del periodo cuyo PTA se está viendo. Solo cambia la vista del docente: no toca
 * el periodo activo de la institución ni cierra otros planes.
 */
export function PeriodoPtaSelector({ periodos, seleccionado, onSeleccionar }: {
  periodos: PeriodoPta[]; seleccionado: string; onSeleccionar: (codigo: string) => void;
}) {
  if (!periodos.length) return null;
  return (
    <section aria-label="Periodo del Plan de Trabajo" className="mb-5 rounded-2xl border border-[#003DA5]/15 bg-white p-3 sm:p-4 shadow-sm">
      <h3 className="m-0 mb-2.5 flex items-center gap-2 text-[12px] font-extrabold text-slate-700">
        <CalendarDays className="h-4 w-4 text-[#003DA5]" aria-hidden="true" />
        Periodo del Plan de Trabajo
        {periodos.length > 1 && <span className="font-medium text-slate-500">— cada periodo tiene su propio PTA</span>}
      </h3>
      <div className="flex flex-wrap gap-2.5">
        {periodos.map((p) => {
          const activo = p.codigo === seleccionado;
          const ptas = p.ptas ?? [];
          return (
            <button key={p.codigo} type="button" aria-pressed={activo} onClick={() => onSeleccionar(p.codigo)}
              aria-label={`Periodo ${p.codigo}${p.nombre ? `, ${p.nombre}` : ''}`}
              className={`flex min-w-[210px] flex-1 basis-[210px] sm:max-w-[330px] flex-col gap-1 rounded-xl border-2 px-3.5 py-2.5 text-left cursor-pointer transition-colors ${activo
                ? 'border-[#003DA5] bg-blue-50' : 'border-slate-200 bg-white hover:border-[#003DA5]/40'}`}>
              <span className="flex w-full items-center justify-between gap-2">
                <span className={`text-[17px] font-black leading-none ${activo ? 'text-[#003DA5]' : 'text-slate-800'}`}>{p.codigo}</span>
                {activo && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#003DA5]" aria-hidden="true" />}
              </span>
              {p.nombre && <span className="text-[12px] font-bold leading-tight text-slate-700">{p.nombre}</span>}
              <span className="text-[11px] font-medium text-slate-500">
                {tipoDelPeriodo(p)}{ESTADO_PERIODO[p.estado ?? ''] ? ` · ${ESTADO_PERIODO[p.estado!]}` : ''}
              </span>
              <span className="text-[11px] font-medium text-slate-500">{fechasDelPeriodo(p)}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                PTA: <EstadoPta estado={ptas[0]?.estado} cuantos={ptas.length} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Identificación del periodo dentro del formulario y antes de enviar o firmar. */
export function PeriodoPtaBanda({ periodo, estadoPta }: { periodo: any; estadoPta?: string | null }) {
  return (
    <div role="note" aria-label={`Periodo del PTA: ${periodo?.codigo ?? ''}`}
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border-l-4 border border-[#003DA5]/25 border-l-[#003DA5] bg-blue-50 px-4 py-2.5">
      <CalendarDays className="h-5 w-5 shrink-0 text-[#003DA5]" aria-hidden="true" />
      <span className="text-[17px] font-black leading-none text-[#003DA5]">Periodo {periodo?.codigo}</span>
      {periodo?.nombre && <span className="text-[13px] font-bold text-slate-800">{periodo.nombre}</span>}
      <span className="text-[12px] font-medium text-slate-600">{tipoDelPeriodo(periodo)}</span>
      <span className="text-[12px] font-medium text-slate-600">{fechasDelPeriodo(periodo)}</span>
      {estadoPta !== undefined && <EstadoPta estado={estadoPta} />}
    </div>
  );
}

// ── Periodo elegido por el docente ──────────────────────────────────────────
// La pestaña manda (dos pestañas pueden tener periodos distintos); el almacenamiento
// local solo sirve para volver al último al entrar otro día.
const clave = (docente: string) => `pta-periodo:${docente}`;

export function recordarPeriodo(docente: string, codigo: string): void {
  try { window.sessionStorage.setItem(clave(docente), codigo); } catch { /* sin almacenamiento */ }
  try { window.localStorage.setItem(clave(docente), codigo); } catch { /* sin almacenamiento */ }
}

export function periodoRecordado(docente: string): string {
  try { return window.sessionStorage.getItem(clave(docente)) || window.localStorage.getItem(clave(docente)) || ''; } catch { return ''; }
}
