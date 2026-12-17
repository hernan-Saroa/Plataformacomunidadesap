import React from 'react';

import { AlcanceContratoPasado, CampoContratoPasado, TipoCampoContratoPasado } from '../../types';
import { campo } from '../shared/PiezasPanel';

/**
 * Contratos pasados (156): los firmados antes de la plataforma. Sus datos se
 * piden según Configuración › Contratos pasados, y estas piezas las comparten
 * la radicación de modificaciones y la de liquidaciones.
 */

const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

/** Si un documento de la 9.5 o la 10.2 se le pide a ese contrato. */
export function seLePide(alcance: AlcanceContratoPasado | null | undefined, pasado: boolean): boolean {
  const a = alcance ?? 'AMBOS';
  return a === 'AMBOS' || (pasado ? a === 'PASADO' : a === 'PLATAFORMA');
}

/** Los obligatorios sin llenar, por etiqueta. */
export function camposQueFaltan(campos: CampoContratoPasado[], valores: Record<string, string>): string[] {
  return campos.filter((c) => c.obligatorio && !(valores[c.codigo] ?? '').trim()).map((c) => c.etiqueta);
}

/**
 * Un contrato no termina antes de firmarse. Los códigos son los de la siembra
 * de la 156 y no cambian; el backend dice lo mismo al radicar.
 */
export function fechasFueraDeOrden(campos: CampoContratoPasado[], valores: Record<string, string>): string | null {
  const etiqueta = (codigo: string) => campos.find((c) => c.codigo === codigo)?.etiqueta.toLowerCase();
  const firma = etiqueta('fecha_suscripcion');
  const fin = etiqueta('fecha_terminacion');
  if (!firma || !fin) return null;
  const desde = (valores.fecha_suscripcion ?? '').trim();
  const hasta = (valores.fecha_terminacion ?? '').trim();
  if (!desde || !hasta || hasta >= desde) return null;
  return `La ${fin} no puede ser anterior a la ${firma}`;
}

/** Lo que se envía: solo lo llenado, con los números como número. */
export function datosParaEnviar(campos: CampoContratoPasado[], valores: Record<string, string>): Record<string, string | number> {
  const datos: Record<string, string | number> = {};
  for (const c of campos) {
    const v = (valores[c.codigo] ?? '').trim();
    if (!v) continue;
    datos[c.codigo] = c.tipo === 'NUMERO' || c.tipo === 'MONEDA' ? Number(v) : v;
  }
  return datos;
}

const TIPO_DE_ENTRADA: Record<TipoCampoContratoPasado, string> = {
  TEXTO: 'text',
  PARRAFO: 'text',
  NUMERO: 'number',
  MONEDA: 'number',
  FECHA: 'date',
  ENLACE: 'url',
};

/** El formulario con los datos que pide Configuración. */
export function CamposContratoPasado({
  prefijo,
  campos,
  valores,
  onCambiar,
}: {
  prefijo: string;
  campos: CampoContratoPasado[];
  valores: Record<string, string>;
  onCambiar: (codigo: string, valor: string) => void;
}) {
  if (campos.length === 0) {
    return <p className="text-[11.5px] text-slate-500 m-0">Configuración no pide datos del contrato: basta con el número.</p>;
  }
  const errorDeFechas = fechasFueraDeOrden(campos, valores);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {campos.map((c) => {
        const id = `${prefijo}-${c.codigo}`;
        return (
          <div key={c.codigo} className={c.tipo === 'PARRAFO' ? 'sm:col-span-2' : undefined}>
            <label htmlFor={id} className="block text-xs font-bold text-gray-600 mb-1.5">
              {c.etiqueta} {c.obligatorio && <span className="text-red-600">*</span>}
            </label>
            {c.tipo === 'PARRAFO' ? (
              <textarea
                id={id}
                rows={2}
                className={campo}
                value={valores[c.codigo] ?? ''}
                onChange={(e) => onCambiar(c.codigo, e.target.value)}
              />
            ) : (
              <input
                id={id}
                type={TIPO_DE_ENTRADA[c.tipo]}
                min={
                  c.tipo === 'NUMERO' || c.tipo === 'MONEDA'
                    ? 0
                    : c.codigo === 'fecha_terminacion'
                      ? valores.fecha_suscripcion || undefined
                      : undefined
                }
                aria-invalid={c.codigo === 'fecha_terminacion' && !!errorDeFechas ? true : undefined}
                className={campo}
                value={valores[c.codigo] ?? ''}
                onChange={(e) => onCambiar(c.codigo, e.target.value)}
              />
            )}
            {c.ayuda && <p className="text-[10.5px] text-slate-500 mt-1 mb-0">{c.ayuda}</p>}
            {c.codigo === 'fecha_terminacion' && errorDeFechas && (
              <p role="alert" className="text-[10.5px] font-bold text-red-700 mt-1 mb-0">
                {errorDeFechas}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Lo que el área contó del contrato pasado, con las etiquetas de Configuración. */
export function DatosContratoPasado({
  datos,
  campos,
}: {
  datos: Record<string, string | number | undefined> | undefined;
  campos?: { codigo: string; etiqueta: string; tipo: TipoCampoContratoPasado }[];
}) {
  const filas = Object.entries(datos ?? {}).filter(([, v]) => v !== undefined && v !== null && `${v}`.trim() !== '');
  if (!filas.length) return <p className="text-[11.5px] text-slate-500 m-0">El área no contó datos del contrato.</p>;
  const orden = (codigo: string) => {
    const i = (campos ?? []).findIndex((c) => c.codigo === codigo);
    return i < 0 ? 999 : i;
  };
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 m-0">
      {filas
        .sort(([a], [b]) => orden(a) - orden(b))
        .map(([codigo, valor]) => {
          const def = campos?.find((c) => c.codigo === codigo);
          const texto =
            def?.tipo === 'MONEDA' && typeof valor === 'number'
              ? pesos.format(valor)
              : String(valor);
          return (
            <div key={codigo} className={def?.tipo === 'PARRAFO' ? 'sm:col-span-2' : undefined}>
              <dt className="text-[10.5px] font-bold text-slate-500">{def?.etiqueta ?? codigo}</dt>
              <dd className="text-[12px] text-slate-800 m-0 break-words">
                {def?.tipo === 'ENLACE' ? (
                  <a href={texto} target="_blank" rel="noreferrer" className="text-[#003DA5] hover:underline">
                    {texto}
                  </a>
                ) : (
                  texto
                )}
              </dd>
            </div>
          );
        })}
    </dl>
  );
}
