import React, { useEffect, useState } from 'react';
import { ArrowLeft, Send } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { ClaseTramiteLiquidacion, ParaRadicarLiquidacionPasado, TramiteLiquidacionDetalle } from '../../types';
import { Aviso, Boton, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { faltantes, InfoAyuda } from '../shared/InfoAyuda';
import { CamposContratoPasado, camposQueFaltan, datosParaEnviar, fechasFueraDeOrden } from '../tramites-modificacion/ContratoPasado';
import { Adicionales, AdicionalesAlRadicar, SIN_ADICIONALES } from '../tramites-cadena/AdicionalesAlRadicar';

const CLASES: { valor: ClaseTramiteLiquidacion; titulo: string; ayuda: string }[] = [
  { valor: 'LIQUIDACION', titulo: 'Liquidación', ayuda: 'Cualquier contrato que no sea PSPAG.' },
  { valor: 'CIERRE', titulo: 'Cierre (PSPAG)', ayuda: 'Prestación de servicios profesionales y de apoyo a la gestión, persona natural.' },
];

/**
 * La liquidación o el cierre de un contrato pasado (156): uno firmado antes de
 * la plataforma, que no tiene proceso donde radicarla. Lleva los datos y
 * documentos de Configuración › Contratos pasados. La liquidación es una
 * notificación que Contratación recibe y tramita por fuera; el cierre lleva su
 * flujo completo hasta la evidencia en SECOP II. Las dos se pueden rechazar
 * como proceso no válido.
 */
export function RadicarLiquidacionPasado({
  onVolver,
  onRadicada,
  incrustado = false,
}: {
  onVolver: () => void;
  /** Dentro de «Radicar una liquidación o cierre»: sin su propio botón de volver. */
  incrustado?: boolean;
  onRadicada: (t: TramiteLiquidacionDetalle) => void;
}) {
  const [clase, setClase] = useState<ClaseTramiteLiquidacion>('LIQUIDACION');
  const [catalogo, setCatalogo] = useState<ParaRadicarLiquidacionPasado | null>(null);
  const [numero, setNumero] = useState('');
  const [valores, setValores] = useState<Record<string, string>>({});
  const [observaciones, setObservaciones] = useState('');
  const [archivos, setArchivos] = useState<Record<string, File | null>>({});
  const [adicionales, setAdicionales] = useState<Adicionales>(SIN_ADICIONALES);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setCatalogo(null);
    contratacionService
      .paraRadicarLiquidacionPasado(clase)
      .then(setCatalogo)
      .catch((err: any) => toast.error('No se pudo leer lo que se pide', { description: err.message }));
  }, [clase]);

  const campos = catalogo?.campos ?? [];
  const requisitos = catalogo?.requisitos ?? [];
  const faltanDatos = camposQueFaltan(campos, valores);
  const errorDeFechas = fechasFueraDeOrden(campos, valores);
  const faltanDocs = requisitos.filter((r) => r.obligatorio && !archivos[r.id]).map((r) => r.nombre);
  const listo =
    !!catalogo && numero.trim().length > 0 && faltanDatos.length === 0 && !errorDeFechas && faltanDocs.length === 0;
  const nombreClase = clase === 'CIERRE' ? 'el cierre' : 'la liquidación';

  const radicar = async () => {
    if (!listo) return;
    setEnviando(true);
    try {
      const tramite = await contratacionService.radicarLiquidacionPasado(
        {
          clase,
          contratoNumero: numero.trim(),
          observaciones: observaciones.trim() || undefined,
          datosContrato: datosParaEnviar(campos, valores),
          ...(adicionales.archivos.length && adicionales.descripcion.trim()
            ? { descripcionAdicionales: adicionales.descripcion.trim() }
            : {}),
        },
        Object.fromEntries(
          Object.entries(archivos).filter(([id, f]) => f && requisitos.some((r) => r.id === id)),
        ) as Record<string, File>,
        adicionales.archivos,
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
    <div className="space-y-4">
      {!incrustado && (
        <button type="button" onClick={onVolver} className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" /> Volver a la bandeja
        </button>
      )}

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0 flex items-center gap-1.5">
          1. Qué se radica
          {clase === 'CIERRE' ? (
            <InfoAyuda titulo="Cierre de un contrato pasado" etiqueta="Cómo sigue el cierre de un contrato pasado">
              Es para contratos firmados antes de la plataforma. Sigue el flujo del cierre: quien asigna elige al abogado, lo
              devuelve o lo rechaza como proceso no válido, y el abogado lo cierra en SECOP II con la evidencia.
            </InfoAyuda>
          ) : (
            <InfoAyuda titulo="Liquidación de un contrato pasado: se radica como notificación" etiqueta="Cómo sigue la liquidación de un contrato pasado">
              Es para contratos firmados antes de la plataforma. Le llega a la Dirección de Contratación con los datos y los
              documentos, y el trámite se hace por fuera; Contratación la da por recibida o la rechaza como proceso no válido.
            </InfoAyuda>
          )}
        </h2>
        <div role="radiogroup" aria-label="Clase de trámite" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {CLASES.map((c) => (
            <button
              key={c.valor}
              type="button"
              role="radio"
              aria-checked={clase === c.valor}
              onClick={() => {
                setClase(c.valor);
                setArchivos({});
              }}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                clase === c.valor ? 'border-[#003DA5] bg-blue-50 ring-2 ring-[#003DA5]/20' : 'border-gray-200 bg-white hover:bg-slate-50'
              }`}
            >
              <span className="block text-[12.5px] font-extrabold text-slate-800">{c.titulo}</span>
              <span className="block text-[11px] text-slate-500 mt-0.5">{c.ayuda}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0">2. El contrato</h2>
        <div className="max-w-sm">
          <label htmlFor="liq-pasado-numero" className="block text-xs font-bold text-gray-600 mb-1.5">
            Número del contrato <span className="text-red-600">*</span>
          </label>
          <input id="liq-pasado-numero" className={campo} value={numero} onChange={(e) => setNumero(e.target.value)} />
        </div>
        {catalogo ? (
          <CamposContratoPasado
            prefijo="liq-pasado"
            campos={campos}
            valores={valores}
            onCambiar={(codigo, valor) => setValores((v) => ({ ...v, [codigo]: valor }))}
          />
        ) : (
          <p className="text-[11.5px] text-slate-400 m-0">Cargando…</p>
        )}
        <div>
          <label htmlFor="liq-pasado-obs" className="block text-xs font-bold text-gray-600 mb-1.5">
            Observaciones
          </label>
          <textarea
            id="liq-pasado-obs"
            rows={2}
            className={campo}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0">3. Documentos</h2>
        {catalogo && requisitos.length === 0 && (
          <p className="text-[11.5px] text-slate-500 m-0">Configuración no pide documentos para {nombreClase} de un contrato pasado.</p>
        )}
        {requisitos.map((r) => (
          <SelectorArchivo
            key={r.id}
            id={`liq-pasado-doc-${r.id}`}
            etiqueta={r.nombre}
            ayuda={r.descripcion ?? undefined}
            obligatorio={r.obligatorio}
            archivo={archivos[r.id] ?? null}
            onElegir={(f) => setArchivos((a) => ({ ...a, [r.id]: f }))}
          />
        ))}
        <AdicionalesAlRadicar id="liq-pasado-adicionales" valor={adicionales} onCambio={setAdicionales} />
      </section>

      <div className="flex items-center gap-3 flex-wrap">
        <Boton
          icono={<Send className="w-3.5 h-3.5" />}
          onClick={radicar}
          disabled={!listo || enviando}
          falta={
            catalogo
              ? [
                  ...faltantes([numero.trim().length > 0, 'Escribir el número del contrato']),
                  ...faltanDatos.map((d) => `Llenar «${d}»`),
                  ...(errorDeFechas ? [`Corregir las fechas: ${errorDeFechas.charAt(0).toLowerCase()}${errorDeFechas.slice(1)}`] : []),
                  ...faltanDocs.map((d) => `Cargar «${d}»`),
                ]
              : undefined
          }
        >
          {enviando ? 'Radicando…' : `Radicar ${nombreClase}`}
        </Boton>
      </div>
    </div>
  );
}
