import React, { useState } from 'react';
import { Check, FolderOpen, Landmark, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { CategoriaDocumento } from '../../types';

const ENTRADA =
  'rounded-md border border-gray-300 bg-white px-2 py-1 text-xs outline-none focus:border-[#003DA5] focus:ring-1 focus:ring-[#003DA5]';

/** «1. ANTECEDENTES»: como se llama la carpeta en el .ZIP. */
export const carpetaDe = (c: Pick<CategoriaDocumento, 'nombre' | 'orden'>) => `${c.orden}. ${c.nombre}`;

/**
 * Las categorías de documentos (168, MEJ-014): las carpetas del .ZIP del
 * expediente. Se crean, renombran, ordenan y retiran aquí mismo, junto a los
 * documentos a los que se asignan.
 */
export function CategoriasDeDocumentos({
  categorias,
  onCambio,
}: {
  categorias: CategoriaDocumento[];
  onCambio: () => Promise<unknown>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState('');
  const [editando, setEditando] = useState<{ id: string; nombre: string; orden: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const activas = categorias.filter((c) => c.activa);
  const retiradas = categorias.filter((c) => !c.activa);

  const hacer = async (accion: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    try {
      await accion();
      await onCambio();
      toast.success(ok);
      return true;
    } catch (e: any) {
      toast.error(e.message ?? 'No pudimos guardar la categoría. Inténtalo de nuevo.');
      return false;
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-slate-50 px-3 py-2">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full items-center gap-2 text-left"
        aria-expanded={abierto}
      >
        <FolderOpen className="w-3.5 h-3.5 text-[#003DA5]" />
        <span className="text-xs font-semibold text-gray-700">Categorías (carpetas del .ZIP)</span>
        <span className="text-[11px] text-gray-500 truncate">
          {activas.length ? activas.map(carpetaDe).join(' · ') : 'Ninguna todavía'}
        </span>
        <span className="ml-auto text-[11px] font-semibold text-[#003DA5]">{abierto ? 'Cerrar' : 'Administrar'}</span>
      </button>

      {abierto && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[11px] text-gray-500 m-0">
            Cada documento se asigna a una categoría al editarlo. Al descargar todo en .ZIP, cada categoría es una
            carpeta numerada por su orden; lo que no tiene categoría va a «Sin categoría». El CDP no es un documento de
            la lista: su soporte va en la categoría marcada «Guarda el CDP».
          </p>
          <ul className="m-0 p-0 list-none space-y-1">
            {activas.map((c) =>
              editando?.id === c.id ? (
                <li key={c.id} className="flex items-center gap-1.5">
                  <input
                    aria-label="Orden de la categoría"
                    type="number"
                    min={0}
                    value={editando.orden}
                    onChange={(e) => setEditando({ ...editando, orden: e.target.value })}
                    className={`${ENTRADA} w-16`}
                  />
                  <input
                    aria-label="Nombre de la categoría"
                    value={editando.nombre}
                    onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
                    className={`${ENTRADA} flex-1`}
                  />
                  <button
                    type="button"
                    title="Guardar"
                    disabled={ocupado || !editando.nombre.trim() || editando.orden === ''}
                    onClick={async () => {
                      const listo = await hacer(
                        () =>
                          contratacionService.actualizarCategoriaDocumento(c.id, {
                            nombre: editando.nombre.trim(),
                            orden: Number(editando.orden),
                          }),
                        'Categoría actualizada',
                      );
                      if (listo) setEditando(null);
                    }}
                    className="rounded-md p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Cancelar"
                    onClick={() => setEditando(null)}
                    className="rounded-md p-1 text-gray-500 hover:bg-gray-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ) : (
                <li key={c.id} className="flex items-center gap-1.5 rounded-md bg-white px-2 py-1 border border-gray-200">
                  <span className="text-xs text-gray-800 flex-1">
                    {carpetaDe(c)}
                    {c.guardaCdp && (
                      <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-[#003DA5]">
                        Guarda el CDP
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    title={c.guardaCdp ? 'Dejar de guardar aquí el CDP: irá a «Sin categoría»' : 'Guardar aquí el soporte del CDP'}
                    aria-pressed={!!c.guardaCdp}
                    disabled={ocupado}
                    onClick={() =>
                      hacer(
                        () => contratacionService.actualizarCategoriaDocumento(c.id, { guardaCdp: !c.guardaCdp }),
                        c.guardaCdp ? 'El CDP irá a «Sin categoría»' : `El CDP irá a «${carpetaDe(c)}»`,
                      )
                    }
                    className={`rounded-md p-1 disabled:opacity-40 ${
                      c.guardaCdp ? 'text-[#003DA5] bg-blue-50' : 'text-gray-400 hover:bg-gray-100 hover:text-[#003DA5]'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Renombrar o cambiar el orden"
                    disabled={ocupado}
                    onClick={() => setEditando({ id: c.id, nombre: c.nombre, orden: String(c.orden) })}
                    className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-[#003DA5] disabled:opacity-40"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Retirar: deja de ofrecerse; los documentos que ya la tienen la conservan"
                    disabled={ocupado}
                    onClick={() =>
                      hacer(() => contratacionService.actualizarCategoriaDocumento(c.id, { activa: false }), 'Categoría retirada')
                    }
                    className="rounded-md p-1 text-gray-400 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ),
            )}
          </ul>

          <div className="flex items-center gap-1.5">
            <input
              aria-label="Nombre de la categoría nueva"
              placeholder="Nueva categoría (ej.: ANTECEDENTES)"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={`${ENTRADA} flex-1`}
            />
            <button
              type="button"
              disabled={ocupado || !nombre.trim()}
              onClick={async () => {
                const listo = await hacer(
                  () => contratacionService.crearCategoriaDocumento({ nombre: nombre.trim() }),
                  'Categoría creada',
                );
                if (listo) setNombre('');
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[#003DA5] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              <Plus className="w-3 h-3" />
              Agregar
            </button>
          </div>

          {retiradas.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-gray-500">Retiradas:</span>
              {retiradas.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={ocupado}
                  title="Volver a ofrecerla"
                  onClick={() =>
                    hacer(() => contratacionService.actualizarCategoriaDocumento(c.id, { activa: true }), 'Categoría reactivada')
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2 py-0.5 text-[11px] text-gray-600 hover:text-[#003DA5] disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" />
                  {c.nombre}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
