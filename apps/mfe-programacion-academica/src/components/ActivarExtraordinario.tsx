import { useRef, useState } from 'react';
import { activarPeriodoExtraordinario, JUSTIFICACION_MIN, type PeriodoPlataforma } from '../services/api/periodosApi';
import { ModalConfirmacion } from './ModalConfirmacion';

/** EFDS-2346 — Activar un periodo (por ejemplo, un interperiodo) sin cerrar el principal. */
export function ActivarExtraordinario({ periodo, principal, retornarFoco, onCerrar, alActivar }: {
  periodo: PeriodoPlataforma; principal?: string; retornarFoco?: HTMLElement | null; onCerrar: () => void; alActivar: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const enviando = useRef(false);
  const incompleto = motivo.trim().length < JUSTIFICACION_MIN;

  const confirmar = async () => {
    if (enviando.current || incompleto) return;
    enviando.current = true;
    setOcupado(true);
    setError('');
    try {
      await activarPeriodoExtraordinario(periodo.idPeriodo, motivo);
      alActivar();
    } catch (e: any) {
      setError(e?.message || 'No se pudo activar el periodo extraordinario.');
      enviando.current = false;
      setOcupado(false);
    }
  };

  return (
    <ModalConfirmacion titulo={`Activar ${periodo.codigo} como extraordinario`} retornarFoco={retornarFoco} onCancelar={onCerrar}
      onConfirmar={confirmar} ocupado={ocupado} confirmarDeshabilitado={incompleto}
      advertencia={<>
        El periodo quedará en curso{principal ? <> junto a <strong>{principal}</strong>, que sigue activo</> : ''}.
        No cambian los demás periodos y no se termina ningún PTA.
      </>}>
      <label className="block text-xs font-bold text-slate-700">
        Motivo (obligatorio)
        <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={2000} disabled={ocupado}
          placeholder={`Mínimo ${JUSTIFICACION_MIN} caracteres`}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
      </label>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p>}
    </ModalConfirmacion>
  );
}
