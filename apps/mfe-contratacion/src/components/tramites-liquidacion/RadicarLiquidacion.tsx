import React, { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowLeft, Building2, Search, Send } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { ProcesoPorLiquidar, SituacionTramiteLiquidacion, TramiteLiquidacionDetalle } from '../../types';
import { Aviso, Boton, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { InfoAyuda, ListaAyuda } from '../shared/InfoAyuda';
import { RadicarLiquidacionPasado } from './RadicarLiquidacionPasado';
import { Adicionales, AdicionalesAlRadicar, SIN_ADICIONALES } from '../tramites-cadena/AdicionalesAlRadicar';

/** Lo que se pide para radicar, en el icono de información junto al título. */
export function RequisitosParaRadicar() {
  return (
    <InfoAyuda titulo="Qué se necesita para radicar la liquidación o el cierre" etiqueta="Qué se necesita para radicar">
      <ListaAyuda
        items={[
          'El proceso tiene contrato y está en la etapa 9: en ejecución o terminado. Uno suspendido se reanuda o se termina antes.',
          'Terminó el plazo de ejecución del contrato, o se terminó anticipadamente.',
          'Las actividades de la etapa 9 que aplican están aprobadas. La 9.2 y la 9.3 siguen abiertas hasta el final y no hace falta cerrarlas.',
          'No hay una modificación del contrato en curso.',
          'Se cargan los documentos obligatorios que pide Configuración.',
        ]}
      />
      <p style={{ margin: '6px 0 0' }}>
        Los PSPAG con persona natural se cierran; todos los demás contratos se liquidan. Al radicar se abre la etapa 10
        del proceso.
      </p>
    </InfoAyuda>
  );
}

const coincide = (p: ProcesoPorLiquidar, texto: string) =>
  [p.radicadoProceso, p.contratoNumero, p.contratistaNombre, p.objeto, p.claseNombre]
    .filter(Boolean)
    .some((v) => v!.toLowerCase().includes(texto));

/**
 * Radicar una liquidación o un cierre, con el mismo recorrido que radicar una
 * modificación: primero el contrato —uno de la plataforma, elegido entre los
 * procesos que están en la etapa 9, o uno pasado— y después los documentos.
 * Radicar el de un proceso abre su etapa 10.
 */
export function RadicarLiquidacion({
  onVolver,
  onRadicada,
}: {
  onVolver: () => void;
  onRadicada: (t: TramiteLiquidacionDetalle) => void;
}) {
  const [origen, setOrigen] = useState<'PLATAFORMA' | 'PASADO'>('PLATAFORMA');
  const [procesos, setProcesos] = useState<ProcesoPorLiquidar[] | null>(null);
  const [texto, setTexto] = useState('');
  const [elegido, setElegido] = useState<ProcesoPorLiquidar | null>(null);
  const [situacion, setSituacion] = useState<SituacionTramiteLiquidacion | null>(null);
  const [archivos, setArchivos] = useState<Record<string, File | null>>({});
  const [observaciones, setObservaciones] = useState('');
  const [adicionales, setAdicionales] = useState<Adicionales>(SIN_ADICIONALES);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    contratacionService
      .procesosPorLiquidar()
      .then(setProcesos)
      .catch((err: any) => toast.error('No se pudieron leer los procesos', { description: err.message }));
  }, []);

  useEffect(() => {
    setSituacion(null);
    setArchivos({});
    setAdicionales(SIN_ADICIONALES);
    if (!elegido) return;
    contratacionService
      .situacionTramiteLiquidacion(elegido.procesoId)
      .then(setSituacion)
      .catch((err: any) => toast.error('No se pudo leer el proceso', { description: err.message }));
  }, [elegido]);

  const visibles = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return (procesos ?? []).filter((p) => !t || coincide(p, t));
  }, [procesos, texto]);

  const requisitos = situacion?.requisitos ?? [];
  const faltanDocs = requisitos.filter((r) => r.obligatorio && !archivos[r.id]).map((r) => r.nombre);
  const nombre = elegido?.clase === 'CIERRE' ? 'el cierre' : 'la liquidación';
  const listo = !!situacion?.puedeRadicar && faltanDocs.length === 0;

  const radicar = async () => {
    if (!elegido || !listo) return;
    setEnviando(true);
    try {
      const tramite = await contratacionService.radicarTramiteLiquidacion(
        elegido.procesoId,
        Object.fromEntries(Object.entries(archivos).filter(([, f]) => f)) as Record<string, File>,
        observaciones.trim() || undefined,
        adicionales,
      );
      toast.success(`Radicado: ${tramite.radicado}. La etapa 10 del proceso queda abierta`);
      onRadicada(tramite);
    } catch (err: any) {
      toast.error('No se pudo radicar', { description: err.message });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5" /> Volver a la bandeja
      </button>

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0 flex items-center gap-1.5">
          1. Contrato que se liquida o se cierra
          <RequisitosParaRadicar />
        </h2>
        <div role="radiogroup" aria-label="De dónde es el contrato" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {([
            ['PLATAFORMA', <Building2 key="p" className="w-4 h-4" />, 'Contrato de la plataforma', 'Se elige entre los procesos que están en la etapa 9; al radicar se abre su etapa 10.'],
            ['PASADO', <Archive key="a" className="w-4 h-4" />, 'Contrato pasado', 'Firmado antes de la plataforma: se radica con sus datos y documentos.'],
          ] as const).map(([valor, icono, titulo, ayuda]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={origen === valor}
              onClick={() => {
                setOrigen(valor);
                setElegido(null);
              }}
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

        {origen === 'PLATAFORMA' && (
          <>
            <div>
              <label htmlFor="liq-buscar" className="block text-xs font-bold text-gray-600 mb-1.5">
                Buscar el proceso
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  id="liq-buscar"
                  className={campo}
                  style={{ paddingLeft: 30 }}
                  placeholder="Radicado, número de contrato, contratista u objeto"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                />
              </div>
            </div>

            <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 overflow-y-auto" style={{ maxHeight: 320 }}>
              {procesos === null && <p className="text-[11.5px] text-slate-400 m-0 px-3 py-4">Cargando…</p>}
              {procesos !== null && visibles.length === 0 && (
                <p className="text-[12px] text-slate-500 m-0 px-3 py-6 text-center">
                  {procesos.length === 0
                    ? 'No hay procesos en la etapa 9 esperando su liquidación o cierre.'
                    : 'Ningún proceso coincide con la búsqueda.'}
                </p>
              )}
              {visibles.map((p) => {
                const activo = elegido?.procesoId === p.procesoId;
                return (
                  <button
                    key={p.procesoId}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => setElegido(p)}
                    className={`w-full text-left px-3 py-2.5 flex items-start gap-3 flex-wrap ${activo ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-bold text-slate-800 m-0">
                        {p.radicadoProceso ?? 'Proceso'} · {p.claseNombre} · contrato {p.contratoNumero ?? '—'}
                      </p>
                      <p className="text-[11px] text-slate-500 m-0">
                        {p.contratistaNombre ? `${p.contratistaNombre} · ` : ''}
                        {p.objeto ?? ''}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                        p.listo ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {p.listo ? 'Lista para radicar' : 'Pendiente de la etapa 9'}
                      {!p.listo && p.faltan.length > 0 && (
                        <InfoAyuda dentroDeBoton tono="falta" titulo="Le falta para poder radicar:" etiqueta={`Falta: ${p.faltan.join('; ')}`}>
                          <ListaAyuda items={p.faltan} />
                        </InfoAyuda>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {elegido && situacion && !situacion.puedeRadicar && (
              <Aviso tono="error" titulo={`Todavía no se puede radicar ${nombre} de ${elegido.radicadoProceso ?? 'este proceso'}`}>
                {situacion.faltan.length ? (
                  <>
                    Antes hay que terminar:
                    <ul className="m-0 mt-1 pl-4 list-disc">
                      {situacion.faltan.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  situacion.motivoNoPuede
                )}
              </Aviso>
            )}
            {elegido && situacion?.puedeRadicar && (
              <Aviso tono="ok" titulo={`${elegido.radicadoProceso ?? 'Proceso'}: le toca ${nombre}`}>
                {elegido.clase === 'CIERRE'
                  ? 'Es PSPAG con persona natural: no se liquida. El área radica el memorando, el asignador líder lo reparte y el abogado lo cierra en SECOP II.'
                  : 'El área radica la documentación; el abogado y la líder la revisan, la líder y la jefe dan visto bueno al acta, el área la sube firmada y el abogado la carga en SECOP II.'}
              </Aviso>
            )}
          </>
        )}
      </section>

      {origen === 'PASADO' && <RadicarLiquidacionPasado incrustado onVolver={onVolver} onRadicada={onRadicada} />}

      {origen === 'PLATAFORMA' && elegido && situacion?.puedeRadicar && (
        <>
          <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
            <h2 className="text-[13px] font-extrabold text-slate-800 m-0">2. Documentos</h2>
            {requisitos.length === 0 && (
              <p className="text-[11.5px] text-slate-500 m-0">Configuración no pide documentos para {nombre}.</p>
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
            <AdicionalesAlRadicar id="liq-adicionales" valor={adicionales} onCambio={setAdicionales} />
            <div>
              <label htmlFor="liq-observaciones" className="block text-xs font-bold text-gray-600 mb-1.5">
                Observaciones
              </label>
              <textarea id="liq-observaciones" rows={3} className={campo} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
            </div>
          </section>

          <div className="flex items-center gap-3 flex-wrap">
            <Boton
              icono={<Send className="w-3.5 h-3.5" />}
              onClick={radicar}
              disabled={!listo || enviando}
              falta={faltanDocs.map((d) => `Cargar «${d}»`)}
            >
              {enviando ? 'Radicando…' : `Radicar ${nombre}`}
            </Boton>
          </div>
        </>
      )}
    </div>
  );
}
