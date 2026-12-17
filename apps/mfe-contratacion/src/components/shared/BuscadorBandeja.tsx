import React from 'react';
import { Search } from 'lucide-react';

/** Si alguno de los valores contiene el texto buscado, sin distinguir mayúsculas ni tildes. */
export function coincideBusqueda(texto: string, valores: (string | null | undefined)[]): boolean {
  const t = normalizar(texto.trim());
  if (!t) return true;
  return valores.some((v) => !!v && normalizar(v).includes(t));
}

const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/**
 * El buscador de las bandejas de Modificaciones y de Liquidaciones: mismo
 * aspecto en las dos, al lado de los filtros.
 */
export function BuscadorBandeja({
  id,
  valor,
  onCambiar,
  placeholder,
}: {
  id: string;
  valor: string;
  onCambiar: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative flex-1" style={{ minWidth: 240 }}>
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <Search
        className="w-3.5 h-3.5 text-slate-400"
        style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
      />
      <input
        id={id}
        type="search"
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-gray-300 bg-white py-1.5 pr-3 text-[12px] text-slate-700 focus:outline-none focus:border-[#003DA5]"
        style={{ paddingLeft: 30 }}
      />
    </div>
  );
}
