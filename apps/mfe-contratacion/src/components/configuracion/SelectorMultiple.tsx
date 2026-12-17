import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export interface OpcionMultiple {
  valor: string;
  nombre: string;
}

interface Props {
  /** Cómo lo nombra un lector de pantalla y el encabezado del campo. */
  etiqueta: string;
  opciones: OpcionMultiple[];
  elegidas: string[];
  onCambio: (elegidas: string[]) => void;
  /** Lo que se lee cuando no hay ninguna elegida (p. ej. «Todas las modalidades»). */
  vacio: string;
}

/** Sin tildes ni mayúsculas, para buscar «licitacion» y encontrar «Licitación». */
const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * Elegir varias opciones de una lista larga, con buscador (MEJ-002 de QA, 03/12).
 *
 * Las modalidades y las tipologías eran dos muros de casillas en fila que no
 * se dejaban leer. Aquí lo elegido se ve como etiquetas que se quitan con un
 * clic, y la lista se despliega con un buscador y con «Seleccionar todas» y
 * «Limpiar» para las configuraciones transversales.
 */
export function SelectorMultiple({ etiqueta, opciones, elegidas, onCambio, vacio }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const raiz = useRef<HTMLDivElement>(null);

  // Un clic fuera o Escape cierran la lista, como cualquier desplegable.
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', escape);
    };
  }, [abierto]);

  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return q ? opciones.filter((o) => normalizar(o.nombre).includes(q)) : opciones;
  }, [opciones, busqueda]);

  const nombreDe = (valor: string) => opciones.find((o) => o.valor === valor)?.nombre ?? valor;
  const alternar = (valor: string) =>
    onCambio(elegidas.includes(valor) ? elegidas.filter((v) => v !== valor) : [...elegidas, valor]);
  // «Todas» sobre lo que se ve: con una búsqueda escrita, añade solo esas.
  const seleccionarVisibles = () =>
    onCambio([...elegidas, ...visibles.map((o) => o.valor).filter((v) => !elegidas.includes(v))]);

  return (
    <div ref={raiz} className="relative">
      <p className="text-xs font-semibold text-gray-600 m-0 mb-1">{etiqueta}</p>
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-gray-300 bg-white px-2 py-1.5">
        {elegidas.length === 0 ? (
          <span className="text-xs text-slate-500">{vacio}</span>
        ) : (
          elegidas.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800"
            >
              {nombreDe(v)}
              <button
                type="button"
                onClick={() => alternar(v)}
                aria-label={`Quitar ${nombreDe(v)}`}
                className="inline-flex items-center"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          ))
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          aria-label={`Elegir ${etiqueta.toLowerCase()}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#003DA5] hover:underline"
        >
          Elegir
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {abierto ? (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          <label className="flex items-center gap-1.5 rounded-md border border-gray-300 px-2 py-1">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar…"
              aria-label={`Buscar en ${etiqueta.toLowerCase()}`}
              className="min-w-0 flex-1 text-xs focus:outline-none"
              autoFocus
            />
          </label>
          <div className="flex items-center justify-between py-1">
            <button type="button" onClick={seleccionarVisibles} className="text-xs font-semibold text-[#003DA5] hover:underline">
              {busqueda.trim() ? 'Seleccionar las encontradas' : 'Seleccionar todas'}
            </button>
            <button
              type="button"
              onClick={() => onCambio([])}
              disabled={elegidas.length === 0}
              className="text-xs font-semibold text-slate-500 hover:underline disabled:opacity-50"
            >
              Limpiar selección
            </button>
          </div>
          <ul className="selector-multiple-lista m-0 p-0 list-none space-y-0.5 overflow-y-auto">
            {visibles.length === 0 ? (
              <li className="text-xs text-slate-500 py-1">Nada coincide con «{busqueda}».</li>
            ) : (
              visibles.map((o) => (
                <li key={o.valor}>
                  <label className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-700 cursor-pointer hover:bg-slate-50">
                    <input type="checkbox" checked={elegidas.includes(o.valor)} onChange={() => alternar(o.valor)} />
                    {o.nombre}
                  </label>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
