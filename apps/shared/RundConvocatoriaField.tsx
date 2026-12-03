import { useEffect, useId, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import './RundConvocatoriaField.css';

export type RundConvocatoriaOption = { clave: string; nombre: string };
export const RUND_HISTORICAL_CALL: RundConvocatoriaOption = { clave: 'docencia historico', nombre: 'Docencia Histórico' };
const key = (text: string) => {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return normalized === 'docencia hostorico' ? RUND_HISTORICAL_CALL.clave : normalized;
};

export function RundConvocatoriaField({ periodoCarga, value, onChange, loadOptions, allowCreate = false, disabled = false,
  label = 'Convocatoria', fixedOption }: {
  periodoCarga?: string; value: string; onChange: (value: string) => void;
  loadOptions: (periodo: string) => Promise<RundConvocatoriaOption[]>;
  allowCreate?: boolean; disabled?: boolean; label?: string; fixedOption?: RundConvocatoriaOption;
}) {
  const id = useId();
  const isFixed = (name: string) => !!fixedOption && key(name.trim().replace(/\s+/g, ' ')) === fixedOption.clave;
  const fixedSelected = isFixed(value);
  const fieldValue = fixedSelected ? '' : value;
  const [options, setOptions] = useState<RundConvocatoriaOption[]>([]);
  const [input, setInput] = useState(fieldValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const hasPeriod = /^20\d{2}-[12]$/.test(periodoCarga || '');
  const blocked = disabled || !hasPeriod;
  useEffect(() => {
    setInput(fieldValue);
  }, [fieldValue]);
  useEffect(() => {
    if (blocked) { setOpen(false); setActive(-1); }
  }, [blocked]);
  useEffect(() => {
    let alive = true;
    setOptions([]); setOpen(false); setActive(-1); setFailed(false);
    if (!hasPeriod) { setLoading(false); return; }
    setLoading(true);
    loadOptions(periodoCarga!).then(data => { if (alive) setOptions(data); })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [periodoCarga, hasPeriod, loadOptions, retry]);
  const matches = options.filter(option => (!fixedOption || key(option.clave) !== fixedOption.clave)
    && key(option.nombre).includes(key(input.trim())));
  const choose = (name: string) => {
    if (blocked) return;
    const reserved = isFixed(name) ? fixedOption : undefined;
    setInput(reserved ? '' : name); onChange(reserved?.nombre ?? name); setOpen(false); setActive(-1);
  };
  return <div className="rund-convocatoria" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setOpen(false); setActive(-1);
      if (!allowCreate) setInput(fieldValue);
    }
  }}>
    <label htmlFor={id}>{label}{allowCreate && <span>Opcional</span>}</label>
    <div className="rund-convocatoria__controls">
      {fixedOption && <button type="button" className="rund-convocatoria__fixed" aria-pressed={fixedSelected} disabled={blocked}
        onClick={() => choose(fixedSelected ? '' : fixedOption.nombre)}>
        <span className="rund-convocatoria__indicator" aria-hidden="true">
          {fixedSelected && <Check size={12} strokeWidth={3} />}
        </span>
        {fixedOption.nombre}
      </button>}
      <div className="rund-convocatoria__search">
        <div className="rund-convocatoria__input">
          <Search size={15} aria-hidden="true" />
          <input id={id} role="combobox" autoComplete="off" maxLength={150}
            aria-expanded={open && !blocked} aria-controls={`${id}-list`} aria-autocomplete="list"
            aria-activedescendant={open && !blocked && matches[active] ? `${id}-${active}` : undefined}
            aria-describedby={`${id}-help`} disabled={blocked} value={input}
            placeholder={fixedOption ? 'Escriba o busque otra convocatoria' : allowCreate ? 'Escriba un nombre o busque una convocatoria' : 'Buscar convocatoria del período'}
            onFocus={() => { setOpen(true); setActive(-1); }}
            onChange={event => {
              if (blocked) return;
              const next = event.target.value;
              if (isFixed(next)) { choose(next); return; }
              setInput(next); setOpen(true); setActive(-1);
              if (allowCreate || !next) onChange(next);
            }}
            onKeyDown={event => {
              if (event.key === 'Escape') { setOpen(false); if (!allowCreate) setInput(fieldValue); }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault(); setOpen(true);
                setActive(current => matches.length ? Math.max(0, Math.min(matches.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))) : -1);
              }
              if (event.key === 'Enter' && open && matches[active]) { event.preventDefault(); choose(matches[active].nombre); }
            }} />
          {(input || fieldValue) && <button type="button" aria-label={`Limpiar ${label.toLowerCase()}`} disabled={blocked} onClick={() => choose('')}><X size={15} /></button>}
          <button type="button" aria-label={`Mostrar ${label.toLowerCase()}`} disabled={blocked} onClick={() => setOpen(current => !current)}><ChevronDown size={16} /></button>
        </div>
        {open && !blocked && <div className="rund-convocatoria__menu" id={`${id}-list`} role="listbox" aria-label={`Convocatorias de ${periodoCarga}`}>
          {!allowCreate && <button type="button" role="option" aria-selected={!value} onClick={() => choose('')}>Todas las convocatorias</button>}
          {matches.map((option, index) => <button type="button" role="option" id={`${id}-${index}`} key={option.clave}
            aria-selected={value === option.nombre} className={active === index ? 'is-active' : ''}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(option.nombre)}>{option.nombre}</button>)}
          {!matches.length && <p>{loading ? 'Consultando convocatorias…' : failed ? 'No se pudieron consultar los nombres guardados.' : allowCreate
            ? input.trim() ? 'Se guardará este nombre al confirmar la carga.' : fixedOption ? 'Escriba el nombre de otra convocatoria.' : 'Puede escribir el nombre de la primera convocatoria.'
            : 'Sin coincidencias en este período.'}</p>}
        </div>}
      </div>
    </div>
    <small id={`${id}-help`}>{!hasPeriod ? 'Seleccione un período académico.' : allowCreate
      ? fixedOption ? `Período ${periodoCarga}.` : `Período ${periodoCarga}. Escriba un nombre nuevo, reutilice uno existente o deje el campo vacío.`
      : value ? `Filtro aplicado: ${value}` : `Convocatorias del período ${periodoCarga}.`}</small>
    {failed && <small role="status">No se cargaron las sugerencias. <button type="button" disabled={blocked} onClick={() => setRetry(current => current + 1)}>Reintentar</button></small>}
  </div>;
}
