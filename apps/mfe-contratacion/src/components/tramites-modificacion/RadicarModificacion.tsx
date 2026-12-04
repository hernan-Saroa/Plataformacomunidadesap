import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Archive, Building2, Search, Send } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  CambioARadicar,
  ContratoBuscado,
  ContratoModificable,
  ParaRadicarModificacion,
  TramiteModificacionDetalle,
} from '../../types';
import { Aviso, Boton, BotonSecundario, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { ElegirSoportes } from '../shared/ElegirSoportes';
import { hoyEnBogota } from '../shared/fechas';
import { faltantes, InfoAyuda, minimoCaracteres } from '../shared/InfoAyuda';
import { CamposContratoPasado, camposQueFaltan, datosParaEnviar, fechasFueraDeOrden, seLePide } from './ContratoPasado';

const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

const Etiqueta = ({
  htmlFor,
  children,
  obligatorio,
  ayuda,
}: {
  htmlFor: string;
  children: React.ReactNode;
  obligatorio?: boolean;
  /** La explicación del campo, en el icono de información al lado. */
  ayuda?: React.ReactNode;
}) => (
  <div className="flex items-center gap-1 mb-1.5">
    <label htmlFor={htmlFor} className="block text-xs font-bold text-gray-600">
      {children} {obligatorio && <span className="text-red-600">*</span>}
    </label>
    {ayuda && <InfoAyuda etiqueta={`Ayuda: ${typeof children === 'string' ? children : ''}`}>{ayuda}</InfoAyuda>}
  </div>
);

/**
 * Radicar una modificación (150).
 *
 * Primero se elige el contrato. Uno de la plataforma se busca por número y la
 * modificación se vincula —solo ahora, nunca después— y lleva el flujo
 * completo. Uno pasado, firmado antes de la plataforma (156), se radica como
 * notificación con los datos y documentos que pide Configuración › Contratos
 * pasados; Contratación la recibe o la rechaza como proceso no válido.
 */
export function RadicarModificacion({
  onVolver,
  onRadicada,
}: {
  onVolver: () => void;
  onRadicada: (t: TramiteModificacionDetalle) => void;
}) {
  const [catalogo, setCatalogo] = useState<ParaRadicarModificacion | null>(null);
  const [numero, setNumero] = useState('');
  const [buscado, setBuscado] = useState<ContratoBuscado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [lista, setLista] = useState<ContratoModificable[] | null>(null);
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [cambios, setCambios] = useState<Record<string, CambioARadicar>>({});
  const [justificacion, setJustificacion] = useState('');
  const [adicionales, setAdicionales] = useState<File[]>([]);
  const [origen, setOrigen] = useState<'PLATAFORMA' | 'PASADO'>('PLATAFORMA');
  const [valoresPasado, setValoresPasado] = useState<Record<string, string>>({});
  const [archivos, setArchivos] = useState<Record<string, File | null>>({});
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    contratacionService
      .paraRadicarModificacion()
      .then(setCatalogo)
      .catch((err: any) => toast.error('No se pudieron leer los tipos de modificación', { description: err.message }));
  }, []);

  const pasado = origen === 'PASADO';

  // La lista se pide de nuevo al escribir, con una pausa para no pedir por letra.
  useEffect(() => {
    if (pasado) return;
    let vigente = true;
    const t = setTimeout(() => {
      contratacionService
        .contratosModificables(filtro.trim())
        .then((l) => vigente && setLista(l))
        .catch((err: any) => vigente && toast.error('No se pudieron leer los contratos', { description: err.message }));
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [filtro, pasado]);
  const vinculado = !pasado && buscado?.encontrado ? buscado : null;
  /** Ya se sabe cuál es el contrato: se puede seguir con el resto. */
  const contratoListo = pasado ? numero.trim().length > 0 : !!vinculado;
  const camposPasado = catalogo?.campos ?? [];
  const faltanDatos = pasado ? camposQueFaltan(camposPasado, valoresPasado) : [];
  const errorDeFechas = pasado ? fechasFueraDeOrden(camposPasado, valoresPasado) : null;

  const elegirOrigen = (o: 'PLATAFORMA' | 'PASADO') => {
    setOrigen(o);
    setBuscado(null);
    setElegidos([]);
  };

  const elegirContrato = async (c: ContratoModificable) => {
    setNumero(c.numero);
    setBuscando(true);
    try {
      setBuscado(await contratacionService.buscarContratoParaModificar(c.numero));
      setElegidos([]);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBuscando(false);
    }
  };

  const tipoDe = (codigo: string) => catalogo?.tipos.find((t) => t.codigo === codigo);
  const admite = (codigo: string) => vinculado?.tipos.find((t) => t.codigo === codigo);

  const alternar = (codigo: string) => {
    setElegidos((lista) => {
      if (lista.includes(codigo)) return lista.filter((c) => c !== codigo);
      // Lo que va solo reemplaza la selección; y nada se suma a lo que va solo.
      if (tipoDe(codigo)?.vaSola) return [codigo];
      return [...lista.filter((c) => !tipoDe(c)?.vaSola), codigo];
    });
  };

  const cambio = (codigo: string) => cambios[codigo] ?? { tipo: codigo };
  const poner = (codigo: string, valor: Partial<CambioARadicar>) =>
    setCambios((c) => ({ ...c, [codigo]: { ...cambio(codigo), ...valor, tipo: codigo } }));

  const requisitos = useMemo(
    () =>
      (catalogo?.requisitos ?? []).filter(
        (r) =>
          seLePide(r.contratoPasado, pasado) &&
          (r.tiposModificacion.length === 0 || r.tiposModificacion.some((t) => elegidos.includes(t))),
      ),
    [catalogo, elegidos, pasado],
  );

  const faltan = requisitos.filter((r) => r.obligatorio && !archivos[r.id]).map((r) => r.nombre);
  const listo =
    contratoListo && faltanDatos.length === 0 && !errorDeFechas && elegidos.length > 0 && justificacion.trim().length >= 10 && faltan.length === 0;

  const radicar = async () => {
    if (!listo) return;
    setEnviando(true);
    try {
      const tramite = await contratacionService.radicarModificacion(
        {
          contratoNumero: vinculado ? vinculado.contrato.numero : numero.trim(),
          contratoId: vinculado?.contrato.id,
          contratoPasado: pasado,
          cambios: elegidos.map((c) => (vinculado ? cambio(c) : { tipo: c })),
          justificacion: justificacion.trim(),
          ...(pasado ? { datosContrato: datosParaEnviar(camposPasado, valoresPasado) } : {}),
        },
        Object.fromEntries(Object.entries(archivos).filter(([id, f]) => f && requisitos.some((r) => r.id === id))) as Record<string, File>,
        adicionales,
      );
      toast.success(`Modificación radicada: ${tramite.radicado}`);
      onRadicada(tramite);
    } catch (err: any) {
      toast.error('No se pudo radicar', { description: err.message });
    } finally {
      setEnviando(false);
    }
  };

  const camposDelCambio = (codigo: string) => {
    const tipo = tipoDe(codigo);
    if (!tipo || !vinculado) return null;
    const c = cambio(codigo);
    const id = (s: string) => `mod-${codigo}-${s}`;
    switch (tipo.efecto) {
      case 'ADICION':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <Etiqueta htmlFor={id('valor')} obligatorio>Valor adicionado</Etiqueta>
              <input id={id('valor')} type="number" min={1} className={campo} value={c.valorAdicionado ?? ''}
                onChange={(e) => poner(codigo, { valorAdicionado: Number(e.target.value) || undefined })} />
            </div>
            <div>
              <Etiqueta htmlFor={id('cdp')} obligatorio>Número del CDP</Etiqueta>
              <input id={id('cdp')} className={campo} value={c.cdp?.numero ?? ''}
                onChange={(e) => poner(codigo, { cdp: { ...(c.cdp ?? { valor: 0, fechaExpedicion: '', rubro: '' }), numero: e.target.value } })} />
            </div>
            <div>
              <Etiqueta htmlFor={id('cdp-valor')} obligatorio>Valor del CDP</Etiqueta>
              <input id={id('cdp-valor')} type="number" min={1} className={campo} value={c.cdp?.valor || ''}
                onChange={(e) => poner(codigo, { cdp: { ...(c.cdp ?? { numero: '', fechaExpedicion: '', rubro: '' }), valor: Number(e.target.value) } })} />
            </div>
            <div>
              <Etiqueta htmlFor={id('cdp-fecha')} obligatorio>Fecha de expedición del CDP</Etiqueta>
              <input id={id('cdp-fecha')} type="date" max={hoyEnBogota()} className={campo} value={c.cdp?.fechaExpedicion ?? ''}
                onChange={(e) => poner(codigo, { cdp: { ...(c.cdp ?? { numero: '', valor: 0, rubro: '' }), fechaExpedicion: e.target.value } })} />
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={id('cdp-rubro')} obligatorio>Rubro</Etiqueta>
              <input id={id('cdp-rubro')} className={campo} value={c.cdp?.rubro ?? ''}
                onChange={(e) => poner(codigo, { cdp: { ...(c.cdp ?? { numero: '', valor: 0, fechaExpedicion: '' }), rubro: e.target.value } })} />
            </div>
          </div>
        );
      case 'PRORROGA':
        return (
          <div>
            <Etiqueta htmlFor={id('dias')} obligatorio>Días de prórroga</Etiqueta>
            <input id={id('dias')} type="number" min={1} className={campo} value={c.diasProrroga ?? ''}
              onChange={(e) => poner(codigo, { diasProrroga: Number(e.target.value) || undefined })} />
          </div>
        );
      case 'CESION':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <Etiqueta htmlFor={id('ces-nombre')} obligatorio>Cesionario</Etiqueta>
              <input id={id('ces-nombre')} className={campo} value={c.cesionario?.nombre ?? ''}
                onChange={(e) => poner(codigo, { cesionario: { documento: c.cesionario?.documento ?? '', tipo: c.cesionario?.tipo ?? 'NATURAL', nombre: e.target.value } })} />
            </div>
            <div>
              <Etiqueta htmlFor={id('ces-doc')} obligatorio>Documento del cesionario</Etiqueta>
              <input id={id('ces-doc')} className={campo} value={c.cesionario?.documento ?? ''}
                onChange={(e) => poner(codigo, { cesionario: { nombre: c.cesionario?.nombre ?? '', tipo: c.cesionario?.tipo ?? 'NATURAL', documento: e.target.value } })} />
            </div>
            <div>
              <Etiqueta htmlFor={id('ces-tipo')} obligatorio>Tipo de persona</Etiqueta>
              <select id={id('ces-tipo')} className={campo} value={c.cesionario?.tipo ?? 'NATURAL'}
                onChange={(e) => poner(codigo, { cesionario: { nombre: c.cesionario?.nombre ?? '', documento: c.cesionario?.documento ?? '', tipo: e.target.value as 'NATURAL' | 'JURIDICA' } })}>
                <option value="NATURAL">Natural</option>
                <option value="JURIDICA">Jurídica</option>
              </select>
            </div>
          </div>
        );
      case 'SUSPENSION':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <Etiqueta htmlFor={id('desde')} obligatorio>Suspendido desde</Etiqueta>
              <input id={id('desde')} type="date" className={campo} value={c.suspensionDesde ?? ''}
                onChange={(e) => poner(codigo, { suspensionDesde: e.target.value })} />
            </div>
            <div>
              <Etiqueta htmlFor={id('hasta')}>Hasta (prevista)</Etiqueta>
              <input id={id('hasta')} type="date" className={campo} value={c.suspensionHasta ?? ''}
                onChange={(e) => poner(codigo, { suspensionHasta: e.target.value || undefined })} />
            </div>
          </div>
        );
      case 'REANUDACION':
        return (
          <div>
            <Etiqueta htmlFor={id('reanuda')} obligatorio>Fecha de reanudación</Etiqueta>
            <input id={id('reanuda')} type="date" className={campo} value={c.reanudadaEl ?? ''}
              onChange={(e) => poner(codigo, { reanudadaEl: e.target.value })} />
          </div>
        );
      case 'TERMINACION_ANTICIPADA':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <Etiqueta htmlFor={id('causal')} obligatorio>Causal</Etiqueta>
              <select id={id('causal')} className={campo} value={c.terminacionCausal ?? ''}
                onChange={(e) => poner(codigo, { terminacionCausal: (e.target.value || undefined) as CambioARadicar['terminacionCausal'] })}>
                <option value="">Elige la causal</option>
                <option value="MUTUO_ACUERDO">Mutuo acuerdo</option>
                <option value="UNILATERAL">Decisión unilateral motivada</option>
              </select>
            </div>
            <div>
              <Etiqueta htmlFor={id('termina')} obligatorio>Fecha de terminación</Etiqueta>
              <input id={id('termina')} type="date" className={campo} value={c.terminacionEl ?? ''}
                onChange={(e) => poner(codigo, { terminacionEl: e.target.value })} />
            </div>
          </div>
        );
      default:
        return (
          <div>
            <Etiqueta htmlFor={id('desc')} obligatorio={tipo.efecto === 'OTRO'}>Qué se modifica</Etiqueta>
            <input id={id('desc')} className={campo} maxLength={300} value={c.descripcion ?? ''}
              onChange={(e) => poner(codigo, { descripcion: e.target.value })} />
          </div>
        );
    }
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5" /> Volver a la bandeja
      </button>

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
        <h2 className="text-[13px] font-extrabold text-slate-800 m-0 flex items-center gap-1.5">
          1. Contrato que se modifica
          {pasado && (
            <InfoAyuda titulo="Se radica como notificación" etiqueta="Cómo sigue la modificación de un contrato pasado">
              Le llega a la Dirección de Contratación con los datos y los documentos, y el trámite se hace por fuera.
              Contratación la da por recibida o la rechaza como proceso no válido.
            </InfoAyuda>
          )}
        </h2>
        <div role="radiogroup" aria-label="De dónde es el contrato" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {([
            ['PLATAFORMA', <Building2 key="p" className="w-4 h-4" />, 'Contrato de la plataforma', 'Se elige de la lista y la modificación lleva el flujo completo.'],
            ['PASADO', <Archive key="a" className="w-4 h-4" />, 'Contrato pasado', 'Firmado antes de la plataforma: se radica como notificación a Contratación.'],
          ] as const).map(([valor, icono, titulo, ayuda]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={origen === valor}
              onClick={() => elegirOrigen(valor)}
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

        {!pasado && !vinculado && (
          <>
            <div>
              <Etiqueta
                htmlFor="mod-filtro"
                ayuda={
                  <>
                    Escribe el <strong>número del contrato</strong> (el de la 8.1), el <strong>radicado del proceso</strong>{' '}
                    (por ejemplo CTO-2026-19101), el nombre o documento del contratista, o parte del objeto.
                    <p style={{ margin: '6px 0 0' }}>
                      Solo salen los contratos firmados que siguen en ejecución o suspendidos: los liquidados, cerrados o
                      terminados ya no se modifican.
                    </p>
                  </>
                }
              >
                Buscar el contrato
              </Etiqueta>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  id="mod-filtro"
                  className={`${campo} pl-8`}
                  placeholder="Número del contrato, radicado del proceso, contratista u objeto"
                  value={filtro}
                  onChange={(e) => setFiltro(e.target.value)}
                />
              </div>
            </div>

            {lista === null ? (
              <p className="text-[11.5px] text-slate-500 m-0">Cargando contratos…</p>
            ) : lista.length === 0 ? (
              <Aviso tono="aviso" titulo={filtro.trim() ? `Ningún contrato coincide con «${filtro.trim()}»` : 'No hay contratos para modificar'}>
                Si el contrato se firmó antes de la plataforma, elige «Contrato pasado».
              </Aviso>
            ) : (
              <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100 overflow-y-auto m-0 p-0 list-none" style={{ maxHeight: 320 }}>
                {lista.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={buscando}
                      onClick={() => elegirContrato(c)}
                      className="w-full text-left px-3 py-2.5 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <span className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[12.5px] font-extrabold text-slate-800">Contrato {c.numero}</span>
                        <span className="text-[11px] text-slate-500">
                          {c.radicadoProceso ?? 'sin radicado'} · {c.estado === 'SUSPENDIDO' ? 'Suspendido' : pesos.format(c.valor)}
                        </span>
                      </span>
                      <span className="block text-[11.5px] text-slate-600 mt-0.5">
                        {c.contratistaNombre} · {c.contratistaDocumento}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5 truncate">{c.objeto}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {pasado && (
        <div className="flex gap-2 items-end flex-wrap">
          <div className="flex-1" style={{ minWidth: 220 }}>
            <Etiqueta htmlFor="mod-numero" obligatorio>Número del contrato</Etiqueta>
            <input
              id="mod-numero"
              className={campo}
              value={numero}
              onChange={(e) => {
                setNumero(e.target.value);
                setBuscado(null);
              }}
            />
          </div>
        </div>
        )}

        {vinculado && (
          <Aviso tono="ok" titulo={`Contrato ${vinculado.contrato.numero} en la plataforma: se vincula`}>
            {vinculado.contrato.contratistaNombre} · {pesos.format(vinculado.contrato.valor)} · {vinculado.contrato.objeto}. La
            modificación pasa por revisión, minuta, visto bueno y firma, y al perfeccionarse cambia el contrato. El vínculo
            no se puede hacer después.
            <div className="mt-2">
              <BotonSecundario
                icono={<Search className="w-3.5 h-3.5" />}
                onClick={() => {
                  setBuscado(null);
                  setNumero('');
                  setElegidos([]);
                }}
              >
                Elegir otro contrato
              </BotonSecundario>
            </div>
          </Aviso>
        )}
        {!pasado && buscado && !buscado.encontrado && (
          <Aviso tono="error" titulo={`El contrato ${buscado.numero} ya no está en la plataforma`}>
            Vuelve a elegirlo de la lista.
          </Aviso>
        )}
        {pasado && (
          <>
            <CamposContratoPasado
              prefijo="mod-pasado"
              campos={camposPasado}
              valores={valoresPasado}
              onCambiar={(codigo, valor) => setValoresPasado((v) => ({ ...v, [codigo]: valor }))}
            />
          </>
        )}
      </section>

      {contratoListo && (
        <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
          <h2 className="text-[13px] font-extrabold text-slate-800 m-0 flex items-center gap-1.5">
            2. Qué se modifica
            <InfoAyuda etiqueta="Cómo se eligen los cambios">
              Puedes marcar varios cambios para una misma minuta. Los marcados «va sola» no se combinan con otros.
            </InfoAyuda>
          </h2>
          <div className="space-y-2">
            {(catalogo?.tipos ?? []).map((t) => {
              const regla = admite(t.codigo);
              const bloqueado = !!vinculado && regla && !regla.puede;
              return (
                <div key={t.codigo} className="rounded-lg border border-gray-200 px-3 py-2.5 space-y-2">
                  <label className={`flex items-start gap-2 ${bloqueado ? 'opacity-60' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      disabled={bloqueado}
                      checked={elegidos.includes(t.codigo)}
                      onChange={() => alternar(t.codigo)}
                      className="w-4 h-4 mt-0.5 rounded border-gray-300 text-[#003DA5] focus:ring-[#003DA5]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-bold text-slate-800">
                        {t.nombre}
                        {t.vaSola && <span className="ml-2 text-[10px] font-bold text-amber-700">va sola</span>}
                      </span>
                      {t.descripcion && <span className="block text-[11px] text-slate-500">{t.descripcion}</span>}
                      {bloqueado && <span className="block text-[11px] text-red-700">No se puede: {regla?.motivo}</span>}
                    </span>
                  </label>
                  {elegidos.includes(t.codigo) && camposDelCambio(t.codigo)}
                </div>
              );
            })}
          </div>

          <div>
            <Etiqueta htmlFor="mod-justificacion" obligatorio ayuda="Explica por qué se necesita la modificación. Mínimo 10 caracteres.">
              Justificación
            </Etiqueta>
            <textarea
              id="mod-justificacion"
              rows={3}
              className={campo}
              value={justificacion}
              onChange={(e) => setJustificacion(e.target.value)}
              placeholder="Por qué se necesita la modificación"
            />
          </div>
        </section>
      )}

      {contratoListo && elegidos.length > 0 && (
        <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-3">
          <h2 className="text-[13px] font-extrabold text-slate-800 m-0">3. Documentos</h2>
          {requisitos.length === 0 && (
            <p className="text-[11.5px] text-slate-500 m-0">Estos tipos no piden documentos.</p>
          )}
          {requisitos.map((r) => (
            <SelectorArchivo
              key={r.id}
              id={`mod-doc-${r.id}`}
              etiqueta={r.nombre}
              ayuda={r.descripcion ?? undefined}
              obligatorio={r.obligatorio}
              archivo={archivos[r.id] ?? null}
              onElegir={(f) => setArchivos((a) => ({ ...a, [r.id]: f }))}
            />
          ))}
          {/* Lo que ninguna fila pide —una cotización, un concepto financiero—,
              como «Adjuntar otros documentos» en la etapa 3 (MEJ-006 de QA, 04/12). */}
          <div className="pt-1 space-y-1">
            <p className="text-xs font-bold text-gray-600 m-0">Documentos adicionales</p>
            <ElegirSoportes
              archivos={adicionales}
              onCambio={setAdicionales}
              etiqueta="Añadir documentos adicionales (opcional)"
              nombreAccesible="Documentos adicionales"
            />
          </div>
        </section>
      )}

      {contratoListo && (
        <div className="flex items-center gap-3 flex-wrap">
          <Boton
            icono={<Send className="w-3.5 h-3.5" />}
            onClick={radicar}
            disabled={!listo || enviando}
            falta={[
              ...faltanDatos.map((d) => `Llenar «${d}» del contrato`),
              ...(errorDeFechas ? [`Corregir las fechas: ${errorDeFechas.charAt(0).toLowerCase()}${errorDeFechas.slice(1)}`] : []),
              ...faltantes(
                [elegidos.length > 0, 'Elegir al menos un tipo de modificación'],
                minimoCaracteres('Escribir la justificación', justificacion, 10),
              ),
              ...faltan.map((d) => `Cargar «${d}»`),
            ]}
          >
            {enviando ? 'Radicando…' : vinculado ? 'Radicar la modificación' : 'Radicar la notificación'}
          </Boton>
        </div>
      )}
    </div>
  );
}
