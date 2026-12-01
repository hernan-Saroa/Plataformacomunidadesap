import React, { useState } from 'react';
import { Archive, ArrowLeft, Building2, ExternalLink, Search, Send } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { ContratoBuscadoLiquidacion, SituacionTramiteLiquidacion, TramiteLiquidacionDetalle } from '../../types';
import { Aviso, Boton, BotonSecundario, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { RadicarLiquidacionPasado } from './RadicarLiquidacionPasado';

const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

type Origen = 'PLATAFORMA' | 'PASADO';

/**
 * Radicar una liquidación o un cierre desde la bandeja.
 *
 * Como en Modificaciones, primero se elige el contrato: uno de la plataforma se
 * busca por número y su trámite es el mismo que se radica en la 10.2 de su
 * proceso —la clase la decide el contrato, PSPAG o no—; uno pasado (156) va
 * con los datos y documentos de Configuración › Contratos pasados.
 */
export function RadicarLiquidacion({
  onVolver,
  onRadicada,
}: {
  onVolver: () => void;
  onRadicada: (t: TramiteLiquidacionDetalle) => void;
}) {
  const [origen, setOrigen] = useState<Origen>('PLATAFORMA');

  return (
    <div className="space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5" /> Volver a la bandeja
      </button>

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0">¿De qué contrato?</h2>
        <div role="radiogroup" aria-label="De dónde es el contrato" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {([
            ['PLATAFORMA', <Building2 key="p" className="w-4 h-4" />, 'Contrato de la plataforma', 'Se busca por número; el trámite queda en su proceso y abre la etapa 10.'],
            ['PASADO', <Archive key="a" className="w-4 h-4" />, 'Contrato pasado', 'Firmado antes de la plataforma, sin proceso en ella.'],
          ] as const).map(([valor, icono, titulo, ayuda]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={origen === valor}
              onClick={() => setOrigen(valor)}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                origen === valor ? 'border-[#003DA5] bg-blue-50 ring-2 ring-[#003DA5]/20' : 'border-gray-200 bg-white hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-slate-800">
                {icono} {titulo}
              </span>
              <span className="block text-[11px] text-slate-500 mt-0.5">{ayuda}</span>
            </button>
          ))}
        </div>
      </section>

      {origen === 'PLATAFORMA' ? (
        <DeLaPlataforma onRadicada={onRadicada} />
      ) : (
        <RadicarLiquidacionPasado onRadicada={onRadicada} />
      )}
    </div>
  );
}

/** Un contrato de la plataforma: lo que dice la situación de su proceso. */
function DeLaPlataforma({ onRadicada }: { onRadicada: (t: TramiteLiquidacionDetalle) => void }) {
  const [numero, setNumero] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [buscado, setBuscado] = useState<ContratoBuscadoLiquidacion | null>(null);
  const [situacion, setSituacion] = useState<SituacionTramiteLiquidacion | null>(null);
  const [observaciones, setObservaciones] = useState('');
  const [archivos, setArchivos] = useState<Record<string, File | null>>({});
  const [enviando, setEnviando] = useState(false);

  const buscar = async () => {
    if (!numero.trim()) return;
    setBuscando(true);
    setSituacion(null);
    setArchivos({});
    try {
      const encontrado = await contratacionService.buscarContratoParaLiquidar(numero.trim());
      setBuscado(encontrado);
      if (encontrado.encontrado) {
        setSituacion(await contratacionService.situacionTramiteLiquidacion(encontrado.contrato.procesoId));
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBuscando(false);
    }
  };

  const contrato = buscado?.encontrado ? buscado.contrato : null;
  const requisitos = situacion?.requisitos ?? [];
  const faltan = requisitos.filter((r) => r.obligatorio && !archivos[r.id]).map((r) => r.nombre);
  const nombreClase = situacion?.claseNombre?.toLowerCase() ?? 'liquidación';

  const radicar = async () => {
    if (!contrato || !situacion?.puedeRadicar || faltan.length) return;
    setEnviando(true);
    try {
      const tramite = await contratacionService.radicarTramiteLiquidacion(
        contrato.procesoId,
        Object.fromEntries(Object.entries(archivos).filter(([id, f]) => f && requisitos.some((r) => r.id === id))) as Record<string, File>,
        observaciones.trim() || undefined,
      );
      toast.success(`Radicado: ${tramite.radicado}`);
      onRadicada(tramite);
    } catch (err: any) {
      toast.error('No se pudo radicar', { description: err.message });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0">El contrato</h2>
        <div className="flex gap-2 items-end flex-wrap">
          <div className="flex-1" style={{ minWidth: 220 }}>
            <label htmlFor="liq-numero" className="block text-xs font-bold text-gray-600 mb-1.5">
              Número del contrato <span className="text-red-600">*</span>
            </label>
            <input
              id="liq-numero"
              className={campo}
              value={numero}
              onChange={(e) => {
                setNumero(e.target.value);
                setBuscado(null);
                setSituacion(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && buscar()}
            />
          </div>
          <BotonSecundario icono={<Search className="w-3.5 h-3.5" />} onClick={buscar} disabled={buscando || !numero.trim()}>
            {buscando ? 'Buscando…' : 'Buscar'}
          </BotonSecundario>
        </div>

        {buscado && !buscado.encontrado && (
          <Aviso tono="error" titulo={`No hay un contrato ${buscado.numero} en la plataforma`}>
            Revisa el número. Si el contrato se firmó antes de la plataforma, elige «Contrato pasado».
          </Aviso>
        )}

        {contrato && situacion && (
          <Aviso tono="ok" titulo={`Contrato ${contrato.numero}${situacion.claseNombre ? ` · le corresponde ${nombreClase}` : ''}`}>
            {contrato.contratistaNombre} · {pesos.format(contrato.valor)} · {contrato.objeto}
            {contrato.radicadoProceso ? ` · proceso ${contrato.radicadoProceso}` : ''}.
          </Aviso>
        )}

        {situacion?.tramite && (
          <div className="flex items-center gap-3 flex-wrap">
            <Aviso tono="aviso" titulo={`Ya tiene la ${situacion.tramite.claseNombre.toLowerCase()} ${situacion.tramite.radicado}`}>
              Está {situacion.tramite.estadoNombre.toLowerCase()}. Un contrato tiene un solo trámite vivo.
            </Aviso>
            <BotonSecundario icono={<ExternalLink className="w-3.5 h-3.5" />} onClick={() => onRadicada(situacion.tramite!)}>
              Abrir el trámite
            </BotonSecundario>
          </div>
        )}

        {situacion && !situacion.tramite && !situacion.puedeRadicar && (
          <Aviso tono="error" titulo="Todavía no se puede radicar">
            {situacion.motivoNoPuede ?? 'El contrato no cumple lo necesario para radicar.'}
          </Aviso>
        )}
      </section>

      {situacion?.puedeRadicar && (
        <>
          <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
            <h2 className="text-[13px] font-extrabold text-slate-800 m-0">Documentos</h2>
            {requisitos.length === 0 && (
              <p className="text-[11.5px] text-slate-500 m-0">Configuración no pide documentos para la {nombreClase}.</p>
            )}
            {requisitos.map((r) => (
              <SelectorArchivo
                key={r.id}
                id={`liq-doc-${r.id}`}
                etiqueta={r.nombre}
                ayuda={r.descripcion ?? undefined}
                obligatorio={r.obligatorio}
                archivo={archivos[r.id] ?? null}
                onElegir={(f) => setArchivos((a) => ({ ...a, [r.id]: f }))}
              />
            ))}
            <div>
              <label htmlFor="liq-obs" className="block text-xs font-bold text-gray-600 mb-1.5">
                Observaciones
              </label>
              <textarea id="liq-obs" rows={2} className={campo} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
            </div>
          </section>

          <div className="flex items-center gap-3 flex-wrap">
            <Boton icono={<Send className="w-3.5 h-3.5" />} onClick={radicar} disabled={enviando || faltan.length > 0}>
              {enviando ? 'Radicando…' : `Radicar la ${nombreClase}`}
            </Boton>
            {faltan.length > 0 && <p className="text-[11px] text-slate-500 m-0">Faltan: {faltan.join(', ')}.</p>}
          </div>
        </>
      )}
    </>
  );
}
