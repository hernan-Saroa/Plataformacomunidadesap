import { useEffect, useMemo, useState } from 'react';
import { Gauge, Loader2, Search } from 'lucide-react';

import { useRevisionProgramacion } from '../services/actualizacionProgramacion';
import { getConsumoPorOferta, type AcumuladoDocente } from '../services/api/catalogoApi';
import { avisoEnTramite, detalleDeComprometidas, detalleDeOfertas, elegirPeriodo, periodosDelAcumulado } from './consumoPorPeriodo';

/**
 * «Ver consumo» de Periodos (EFDS-2516). El tope es POR PERIODO (EFDS-1375): la barra compara las
 * horas del periodo consultado con su tope, con el mismo cálculo del servidor y del Portal Docente.
 * Los demás periodos se listan aparte, cada uno con el suyo: nunca se suman contra un solo tope.
 */
export function ConsumoDocente() {
  const [documento, setDocumento] = useState('');
  const [consultado, setConsultado] = useState<{ documento: string } | null>(null);
  const [acumulado, setAcumulado] = useState<AcumuladoDocente | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  // Tras asignar, retirar o reasignar se vuelve a consultar al servidor.
  const revision = useRevisionProgramacion('programacion', 'acumulado');

  useEffect(() => {
    if (!consultado) return;
    let vigente = true;
    setBuscando(true);
    getConsumoPorOferta(consultado.documento)
      .then((a) => { if (vigente) { setAcumulado(a); setError(''); } })
      .catch((e) => { if (vigente) { setAcumulado(null); setError(e?.message || 'No se pudo consultar el consumo del docente.'); } })
      .finally(() => { if (vigente) setBuscando(false); });
    return () => { vigente = false; };
  }, [consultado, revision]);

  const consultar = () => {
    const d = documento.trim();
    if (!d) return;
    if (d !== consultado?.documento) { setAcumulado(null); setElegido(null); setError(''); }
    setConsultado({ documento: d });
  };

  const periodos = useMemo(() => periodosDelAcumulado(acumulado), [acumulado]);
  const idPeriodo = elegirPeriodo(periodos, elegido);
  const consumo = periodos.find((p) => (p.idPeriodo ?? '') === idPeriodo) ?? null;
  const otros = periodos.filter((p) => p !== consumo);
  const pct = consumo && consumo.tope > 0 ? Math.min(100, Math.round((consumo.horas / consumo.tope) * 100)) : 0;

  return (
    <section aria-label="Consumo del docente por periodo" className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
      <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
        <Gauge className="w-4 h-4 text-[#003DA5]" /> Consumo del docente por periodo
      </h4>
      <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
        <div className="flex-1">
          <label htmlFor="consumo-documento" className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Documento del docente</label>
          <input
            id="consumo-documento"
            type="text"
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && consultar()}
            placeholder="Cédula del docente"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#003DA5]/20 focus:border-[#003DA5]"
          />
        </div>
        <button
          onClick={consultar}
          disabled={buscando || !documento.trim()}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-[#003DA5] text-white hover:bg-blue-800 disabled:opacity-50 font-semibold text-xs rounded-xl shadow-md"
        >
          {buscando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>Ver consumo</span>
        </button>
      </div>

      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

      {acumulado && (
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>{acumulado.nombre} · {acumulado.categoriaVinculacion}</span>
            {periodos.length > 1
              ? (
                <select aria-label="Periodo del consumo" value={idPeriodo ?? ''} onChange={(e) => setElegido(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 text-slate-700">
                  {periodos.map((p) => <option key={p.idPeriodo ?? ''} value={p.idPeriodo ?? ''}>{p.periodo ?? 'Sin periodo'}</option>)}
                </select>
              )
              : consumo && <span className="font-semibold">{consumo.periodo ?? 'Sin periodo'}</span>}
          </div>
          {consumo ? (<>
            <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
              <div className={`h-full ${consumo.excedido ? 'bg-red-500' : 'bg-[#003DA5]'}`} style={{ width: `${pct}%` }} />
            </div>
            <p data-testid="consumo-periodo" className="text-xs text-slate-600 text-right">
              <strong className="text-slate-800">{consumo.horas} h</strong> de {consumo.tope} h en {consumo.periodo ?? 'este periodo'}
            </p>
            <p className="text-[11px] text-slate-500">
              {detalleDeOfertas(consumo)}{consumo.ofertas.length > 1 && ' · las ofertas del mismo periodo comparten el tope.'}
            </p>
            {detalleDeComprometidas(consumo) && <p className="text-[11px] text-slate-500">{detalleDeComprometidas(consumo)}</p>}
            {avisoEnTramite(consumo.comprometidas?.enTramite) && <p className="text-[11px] text-slate-500">{avisoEnTramite(consumo.comprometidas?.enTramite)}</p>}
            {consumo.excedido && <p className="text-[11px] text-red-600 font-semibold">Por encima del tope en {consumo.periodo ?? 'este periodo'}.</p>}
            {otros.length > 0 && (
              <div className="pt-1 space-y-1 border-t border-slate-100" aria-label="Otros periodos">
                <p className="text-[11px] text-slate-500 pt-1">Otros periodos (cada uno con su propio tope)</p>
                {otros.map((p) => (
                  <div key={p.idPeriodo ?? ''} className={`flex items-center justify-between text-xs ${p.excedido ? 'text-red-600' : 'text-slate-600'}`}>
                    <span>{p.periodo ?? 'Sin periodo'}</span>
                    <span>{p.horas} h de {p.tope} h</span>
                  </div>
                ))}
              </div>
            )}
          </>) : <p className="text-[11px] text-slate-400">Sin carga asignada en ningún periodo.</p>}
        </div>
      )}
    </section>
  );
}
