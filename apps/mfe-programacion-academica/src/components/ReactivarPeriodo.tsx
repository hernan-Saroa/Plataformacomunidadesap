import { useRef, useState } from 'react';
import {
  descargarSoporteReactivacion, JUSTIFICACION_MIN, reactivarPeriodoPlataforma, SOPORTE_MAX_MB,
  type PeriodoPlataforma, type Reactivacion,
} from '../services/api/periodosApi';
import { ModalConfirmacion } from './ModalConfirmacion';

const problemaDelSoporte = (archivo: File | null): string => {
  if (!archivo) return '';
  if (!/\.pdf$/i.test(archivo.name) || (archivo.type && archivo.type !== 'application/pdf')) return 'El soporte debe ser un PDF.';
  if (archivo.size === 0) return 'El archivo está vacío.';
  if (archivo.size > SOPORTE_MAX_MB * 1024 * 1024) return `El soporte supera el tamaño máximo de ${SOPORTE_MAX_MB} MB.`;
  return '';
};

/** EFDS-2370 — Reactivar un periodo cerrado: justificación, soporte en PDF y confirmación. */
export function ReactivarPeriodo({ periodo, retornarFoco, onCerrar, alReactivar }: {
  periodo: PeriodoPlataforma; retornarFoco?: HTMLElement | null; onCerrar: () => void; alReactivar: () => void;
}) {
  const [justificacion, setJustificacion] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const enviando = useRef(false);
  const problema = problemaDelSoporte(archivo);
  const incompleto = justificacion.trim().length < JUSTIFICACION_MIN || !archivo || !!problema;

  const confirmar = async () => {
    if (enviando.current || incompleto || !archivo) return;
    enviando.current = true;
    setOcupado(true);
    setError('');
    try {
      await reactivarPeriodoPlataforma(periodo.idPeriodo, justificacion, archivo);
      alReactivar();
    } catch (e: any) {
      // Se conserva lo escrito para corregir y reintentar.
      setError(e?.message || 'No se pudo reactivar el periodo.');
      enviando.current = false;
      setOcupado(false);
    }
  };

  return (
    <ModalConfirmacion titulo={`Reactivar periodo ${periodo.codigo}`} retornarFoco={retornarFoco} onCancelar={onCerrar}
      onConfirmar={confirmar} ocupado={ocupado} confirmarDeshabilitado={incompleto}
      advertencia={<>
        El periodo pasará de «Cerrado» a «En planeación». No se vuelve el periodo activo y no cambian los demás periodos ni los PTA.
        {periodo.programacion.estado === 'cerrada' && ' Su programación académica se cerró aparte y seguirá cerrada.'}
      </>}>
      <label className="block text-xs font-bold text-slate-700">
        Justificación (obligatoria)
        <textarea value={justificacion} onChange={(e) => setJustificacion(e.target.value)} rows={3} maxLength={2000} disabled={ocupado}
          placeholder={`Mínimo ${JUSTIFICACION_MIN} caracteres`}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
      </label>
      <label className="block text-xs font-bold text-slate-700">
        Soporte en PDF, hasta {SOPORTE_MAX_MB} MB (obligatorio)
        <input type="file" accept=".pdf,application/pdf" disabled={ocupado} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-sm font-normal text-slate-700" />
      </label>
      {(problema || error) && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{problema || error}</p>}
    </ModalConfirmacion>
  );
}

export function HistorialReactivaciones({ reactivaciones }: { reactivaciones: Reactivacion[] }) {
  const [error, setError] = useState('');
  const descargar = async (r: Reactivacion) => {
    setError('');
    try {
      const url = URL.createObjectURL(await descargarSoporteReactivacion(r.id));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = r.soporteNombre;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e: any) { setError(e?.message || 'No se pudo descargar el soporte.'); }
  };
  return (
    <div className="space-y-2">
      <ul className="space-y-2" aria-label="Historial de reactivaciones">
        {reactivaciones.map((r) => (
          <li key={r.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
            <p className="font-semibold text-slate-700">{new Date(r.creadoEn).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })} · {r.usuarioNombre || 'Usuario no disponible'}</p>
            <p className="whitespace-pre-wrap break-words">{r.justificacion}</p>
            <button type="button" onClick={() => descargar(r)} className="break-all text-left font-bold text-[#003DA5] underline">Descargar soporte: {r.soporteNombre}</button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
