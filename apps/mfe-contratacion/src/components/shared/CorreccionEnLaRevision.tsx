import React, { useState } from 'react';
import { PenLine, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { CambioDeCorreccion, RondaDeAprobacion } from '../../types';
import { campo } from './PiezasPanel';
import { momentoConHora } from './fechas';
import { ConFaltantes, faltantes, minimoCaracteres } from './InfoAyuda';

/** Cómo se lee un cambio anotado en la corrección. */
export function textoDelCambio(c: CambioDeCorreccion): string {
  const que = c.documento ?? c.archivo ?? 'un documento';
  switch (c.accion) {
    case 'CARGAR':
      return `Cargó ${c.documento ? `${c.documento}${c.archivo ? ` (${c.archivo})` : ''}` : (c.archivo ?? 'un documento')}`;
    case 'ANULAR':
      return `Sustituyó ${que}`;
    case 'RETIRAR':
      return `Retiró ${que}`;
    case 'REEMPLAZAR':
      return `Reemplazó ${que}`;
    case 'DATOS':
      return `Cambió ${c.documento ?? 'los datos'}`;
    case 'NO_APLICA':
      return `Marcó ${que} «No aplica»`;
    case 'QUITAR_NO_APLICA':
      return `Quitó el «No aplica» de ${que}`;
  }
}

/**
 * Corregir lo enviado sin devolverlo (migración 149).
 *
 * Algunos escalones de la cadena pueden arreglar lo pequeño —una tilde, el
 * formato— mientras revisan, si así se configuró. Primero se dice qué se va a
 * corregir: esa nota le llega a quien envió, y lo que se cambie después queda
 * anotado en ella. La actividad sigue en revisión: corregir no es devolver.
 *
 * También dice, cuando otro escalón le devolvió la actividad a este, quién y
 * qué le pidió.
 */
export function CorreccionEnLaRevision({
  procesoId,
  numeral,
  ronda,
  onCambio,
}: {
  procesoId: string;
  numeral: string;
  ronda: RondaDeAprobacion | null | undefined;
  /** Tras abrir o cambiar la corrección: quien monta relee la ronda. */
  onCambio: () => void;
}) {
  const [escribiendo, setEscribiendo] = useState(false);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  if (!ronda || ronda.estado !== 'EN_CURSO') return null;
  const devuelta = ronda.devueltaPor ?? null;
  const puede = !!(ronda.corregir?.documentos || ronda.corregir?.datos);
  const abierta = ronda.correccionAbierta ?? null;
  if (!devuelta && !puede) return null;

  const abrir = async () => {
    setGuardando(true);
    try {
      await contratacionService.abrirCorreccion(procesoId, numeral, nota.trim());
      toast.success(abierta ? 'Nota actualizada' : 'Ya puedes corregir', {
        description: abierta ? undefined : 'Lo que cambies queda anotado y se le avisa a quien lo envió.',
      });
      setEscribiendo(false);
      onCambio();
    } catch (e: any) {
      toast.error(e.message ?? 'No se pudo empezar la corrección');
    } finally {
      setGuardando(false);
    }
  };

  const queCorrige = ronda.corregir?.datos ? 'los documentos y los datos' : 'los documentos';

  return (
    <div className="space-y-2.5">
      {devuelta ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 space-y-1">
          <p className="text-[12px] font-bold text-amber-800 m-0 flex items-center gap-1.5">
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Te la devolvió {devuelta.revisadoPor}
          </p>
          {devuelta.observaciones ? (
            <p className="text-[12px] text-amber-900 m-0 leading-relaxed whitespace-pre-wrap">
              {devuelta.observaciones}
            </p>
          ) : null}
          <p className="text-[10.5px] text-amber-700 m-0 tabular-nums">{momentoConHora(devuelta.fecha)}</p>
          <p className="text-[11px] text-amber-800 m-0">
            {puede
              ? 'Corrígela y apruébala para que vuelva a quien te la devolvió, o devuélvela si no te corresponde corregirla.'
              : 'Decide otra vez: apruébala si ya está bien, o devuélvela.'}
          </p>
        </div>
      ) : null}

      {puede ? (
        <div className="rounded-xl border border-gray-200 bg-white px-3.5 py-3 space-y-2">
          <p className="text-[12px] font-bold text-slate-800 m-0 flex items-center gap-1.5">
            <PenLine className="w-3.5 h-3.5 text-[#003DA5]" aria-hidden="true" />
            {abierta ? 'Estás corrigiendo' : 'Corregir sin devolver'}
          </p>

          {abierta && !escribiendo ? (
            <>
              <p className="text-[12px] text-slate-700 m-0 whitespace-pre-wrap">{abierta.nota}</p>
              {abierta.cambios.length ? (
                <ul className="m-0 pl-4 text-[11.5px] text-slate-600 space-y-0.5">
                  {abierta.cambios.map((c, i) => (
                    <li key={i}>{textoDelCambio(c)}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-slate-500 m-0">
                  Todavía no has cambiado nada. Corrige {queCorrige} en lo radicado, a la izquierda.
                </p>
              )}
              <p className="text-[11px] text-slate-500 m-0">
                Cuando termines, decide: tu corrección se cierra con tu decisión.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNota(abierta.nota);
                  setEscribiendo(true);
                }}
                className="text-[11.5px] font-bold text-[#003DA5] hover:underline p-0"
              >
                Cambiar la nota
              </button>
            </>
          ) : escribiendo ? (
            <>
              <textarea
                rows={3}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Qué vas a corregir. Por ejemplo: ortografía del numeral 4 y formato de la tabla de costos"
                aria-label="Qué vas a corregir"
                className={campo}
              />
              <p className="text-[11px] text-slate-500 m-0">Le llega a quien envió la actividad.</p>
              <div className="flex flex-col gap-1.5">
                <ConFaltantes falta={faltantes(minimoCaracteres('Escribir qué vas a corregir', nota, 5))} ancho>
                  <button
                    type="button"
                    onClick={abrir}
                    disabled={guardando || nota.trim().length < 5}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-md bg-[#003DA5] text-white hover:bg-[#00307f] disabled:opacity-50"
                  >
                    {guardando ? 'Guardando…' : abierta ? 'Guardar la nota' : 'Empezar a corregir'}
                  </button>
                </ConFaltantes>
                <button
                  type="button"
                  onClick={() => setEscribiendo(false)}
                  className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700 py-1"
                >
                  Cancelar
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[11.5px] text-slate-600 m-0">
                Tu escalón puede corregir {queCorrige} mientras revisa, para lo pequeño: una tilde, el
                formato. Lo que no sea menor, devuélvelo.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNota('');
                  setEscribiendo(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-md border border-gray-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                Corregir lo radicado
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
