/**
 * SelectorRolesResponsableIndicador - Lista desplegable multiselección con búsqueda
 * de roles de Gestión Legal para parametrizar quién puede ser Responsable del Indicador
 * en Configuración → Plan de Acción.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X, AlertTriangle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@esap-mfe/shared-ui/popover';
import { RolGestionLegalOpcion, claveDeRol } from './responsablesIndicador';

interface SelectorRolesResponsableIndicadorProps {
  roles: RolGestionLegalOpcion[];
  seleccionados: string[];
  cargando?: boolean;
  onChange: (nuevasClaves: string[]) => void;
}

const normalizar = (texto: string | null | undefined): string =>
  (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function SelectorRolesResponsableIndicador({
  roles,
  seleccionados,
  cargando = false,
  onChange,
}: SelectorRolesResponsableIndicadorProps) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) setBusqueda('');
  }, [abierto]);

  const seleccionadosUpper = useMemo(
    () => new Set(seleccionados.map((s) => String(s).trim().toUpperCase()).filter(Boolean)),
    [seleccionados],
  );

  const estaSeleccionado = (rol: RolGestionLegalOpcion) => {
    const code = String(rol.code ?? '').trim().toUpperCase();
    const id = String(rol.id ?? '').trim().toUpperCase();
    return (Boolean(code) && seleccionadosUpper.has(code)) || (Boolean(id) && seleccionadosUpper.has(id));
  };

  const rolesVisibles = useMemo(() => {
    const q = normalizar(busqueda);
    if (!q) return roles;
    return roles.filter(
      (r) => normalizar(r.name).includes(q) || normalizar(r.code).includes(q),
    );
  }, [roles, busqueda]);

  const rolesElegidos = useMemo(
    () => roles.filter((r) => estaSeleccionado(r)),
    [roles, seleccionadosUpper],
  );

  const toggleRol = (rol: RolGestionLegalOpcion) => {
    const clave = claveDeRol(rol);
    if (!clave) return;
    const codeUpper = String(rol.code ?? '').trim().toUpperCase();
    const idUpper = String(rol.id ?? '').trim().toUpperCase();
    const yaEsta = estaSeleccionado(rol);

    const resto = seleccionados.filter((c) => {
      const upper = String(c).trim().toUpperCase();
      return upper !== codeUpper && upper !== idUpper;
    });
    onChange(yaEsta ? resto : [...resto, clave]);
  };

  const seleccionarTodos = () => {
    const todas = roles.map(claveDeRol).filter(Boolean);
    onChange(Array.from(new Set(todas)));
  };

  const limpiarTodos = () => {
    onChange([]);
  };

  const textoBoton = cargando
    ? 'Cargando roles de Gestión Legal...'
    : rolesElegidos.length === 0
      ? 'Seleccione uno o más roles de Gestión Legal...'
      : rolesElegidos.length === 1
        ? rolesElegidos[0].name
        : `${rolesElegidos.length} roles seleccionados`;

  return (
    <div className="space-y-3">
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <button
            type="button"
            ref={triggerRef}
            role="combobox"
            aria-label="Roles habilitados como responsable del indicador"
            aria-expanded={abierto}
            aria-haspopup="listbox"
            disabled={cargando}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-sm border border-gray-300 rounded-lg bg-white hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 transition-colors"
          >
            <span className={`truncate ${rolesElegidos.length > 0 ? 'text-gray-900 font-medium' : 'text-gray-500'}`}>
              {textoBoton}
            </span>
            <ChevronDown className={`w-4 h-4 text-gray-500 shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`} />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          style={{ zIndex: 1100, width: 'var(--radix-popover-trigger-width)', maxWidth: '96vw' }}
          className="min-w-[16rem] p-2 bg-white text-gray-900 border border-gray-200 shadow-xl z-[1100]"
        >
          <div className="flex items-center gap-2 mb-2 px-2.5 border border-gray-300 rounded-md bg-white focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500">
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <input
              type="text"
              aria-label="Buscar rol de Gestión Legal"
              placeholder="Buscar rol de Gestión Legal..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setAbierto(false);
                  triggerRef.current?.focus();
                }
              }}
              className="w-full py-1.5 text-sm bg-transparent text-gray-900 placeholder:text-gray-400 focus:outline-none border-0"
              autoFocus
            />
          </div>

          {roles.length > 0 && (
            <div className="flex items-center justify-between px-1 pb-2 mb-1 border-b border-gray-100 text-xs">
              <button
                type="button"
                onClick={seleccionarTodos}
                className="text-blue-700 hover:text-blue-900 font-medium"
              >
                Seleccionar todos
              </button>
              <button
                type="button"
                onClick={limpiarTodos}
                className="text-gray-500 hover:text-gray-800 font-medium"
              >
                Limpiar
              </button>
            </div>
          )}

          <ul role="listbox" aria-multiselectable="true" aria-label="Roles de Gestión Legal" className="max-h-60 overflow-y-auto space-y-1">
            {rolesVisibles.map((rol) => {
              const marcado = estaSeleccionado(rol);
              return (
                <li key={rol.id} role="option" aria-selected={marcado}>
                  <button
                    type="button"
                    onClick={() => toggleRol(rol)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left text-sm transition-colors ${
                      marcado ? 'bg-blue-50 text-blue-900 font-medium' : 'hover:bg-gray-100 text-gray-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          marcado ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 bg-white'
                        }`}
                      >
                        {marcado && <Check className="w-3 h-3" />}
                      </span>
                      <span className="truncate">{rol.name}</span>
                    </span>
                    {typeof rol.usuarios_count === 'number' && (
                      <span className="text-xs text-gray-500 shrink-0">
                        {rol.usuarios_count} {rol.usuarios_count === 1 ? 'usuario' : 'usuarios'}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {rolesVisibles.length === 0 && (
            <p role="status" className="px-2 py-3 text-sm text-gray-500 text-center">
              {roles.length === 0
                ? 'No se encontraron roles activos de Gestión Legal.'
                : 'No hay roles que coincidan con la búsqueda.'}
            </p>
          )}
        </PopoverContent>
      </Popover>

      {/* Chips de roles seleccionados */}
      {rolesElegidos.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Roles seleccionados">
          {rolesElegidos.map((rol) => (
            <span
              key={rol.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200"
            >
              <span>{rol.name}</span>
              <button
                type="button"
                aria-label={`Quitar rol ${rol.name}`}
                onClick={() => toggleRol(rol)}
                className="p-0.5 rounded-full hover:bg-blue-200/70 text-blue-700 transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {!cargando && seleccionados.length === 0 && (
        <div role="alert" className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            No hay ningún rol seleccionado. Mientras la lista esté vacía, ningún usuario aparecerá disponible en el campo «Responsable del Indicador».
          </span>
        </div>
      )}
    </div>
  );
}
