import React, { useEffect, useState } from 'react';
import { Ban, Check, ClipboardCheck, Inbox, Paperclip, PencilLine, RotateCcw, Undo2, Upload, UserCheck, UserCog, X } from 'lucide-react';

import { AccionModificacion, ParaAsignarTramite, PuestoDelProceso, PuestoOcupado, ReasignacionDePuesto, RondaDeTramite } from '../../types';
import { Boton, BotonSecundario, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { momento } from '../shared/fechas';
import { useOrdenDelHistorial } from '../shared/OrdenDelHistorial';
import { ElegirDestino } from '../shared/DestinoDeDevolucion';
import { ElegirSoportes } from '../shared/ElegirSoportes';
import { ConFaltantes, faltantes } from '../shared/InfoAyuda';
import { AccionesArchivo } from '../shared/ListaDeDocumentos';
import { DocumentoVisible } from '../shared/VisorDocumento';

/** Los mismos botones que la decisión de una actividad (AprobacionDeLaActividad). */
const boton =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed';
const primario = `${boton} bg-[#003DA5] text-white hover:bg-[#00307f]`;
const secundario = `${boton} border border-slate-300 bg-white text-slate-700 hover:border-[#003DA5] hover:text-[#003DA5]`;

/**
 * Las piezas que comparten las modificaciones y la liquidación desde que su
 * revisión y su visto bueno van por las cadenas de Configuración (157).
 */

// ------------------------------------------------------------ asignar --

/**
 * Quién ocupa cada puesto del trámite. Los puestos salen de la configuración
 * (los que nombran sus cadenas más el que elabora), así que si el área agrega
 * un escalón con otro puesto, aquí aparece sin tocar el código.
 */
export function AsignarPuestos({
  cargar,
  onAsignar,
  ocupado,
  sugeridos = {},
}: {
  cargar: () => Promise<ParaAsignarTramite>;
  onAsignar: (asignaciones: { puestoId: string; usuarioId: string }[]) => void;
  ocupado: boolean;
  /** Quién se propone para un puesto, por id del puesto. */
  sugeridos?: Record<string, string>;
}) {
  const [para, setPara] = useState<ParaAsignarTramite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elegidos, setElegidos] = useState<Record<string, string>>({});

  useEffect(() => {
    cargar()
      .then((d) => {
        setPara(d);
        setElegidos(
          Object.fromEntries(
            d.puestos.map((p) => [p.id, d.candidatos.some((c) => c.id === sugeridos[p.id]) ? sugeridos[p.id] : '']),
          ),
        );
      })
      .catch((e: any) => setError(e.message));
  }, []);

  if (error) return <p className="text-[11.5px] text-red-700 m-0">{error}</p>;
  if (!para) return <p className="text-[11.5px] text-slate-400 m-0">Cargando los puestos…</p>;

  const valores = Object.values(elegidos).filter(Boolean);
  const repetido = new Set(valores).size !== valores.length;
  const completo = para.puestos.every((p) => elegidos[p.id]);

  return (
    <div className="space-y-2">
      <p className="text-[11.5px] text-slate-600 m-0">
        Elige quién ocupa cada puesto. Los puestos salen de Configuración › Trámites; cada uno con una persona distinta.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {para.puestos.map((p) => (
          <div key={p.id}>
            <label htmlFor={`puesto-${p.id}`} className="block text-xs font-bold text-gray-600 mb-1.5">
              {p.nombre}
              {p.id === para.elaboraId && <span className="font-normal text-slate-500"> · elabora y carga en SECOP</span>}{' '}
              <span className="text-red-600">*</span>
            </label>
            <select
              id={`puesto-${p.id}`}
              className={campo}
              value={elegidos[p.id] ?? ''}
              onChange={(e) => setElegidos((s) => ({ ...s, [p.id]: e.target.value }))}
            >
              <option value="">Elige…</option>
              {para.candidatos.map((c) => (
                <option key={c.id} value={c.id}>
                  {nombreConCarga(c)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {repetido && <p className="text-[11px] text-red-700 m-0">Cada puesto tiene que ocuparlo una persona distinta.</p>}
      <Boton
        icono={<UserCheck className="w-3.5 h-3.5" />}
        disabled={ocupado || !completo || repetido}
        onClick={() => onAsignar(para.puestos.map((p) => ({ puestoId: p.id, usuarioId: elegidos[p.id] })))}
      >
        Asignar
      </Boton>
    </div>
  );
}

/**
 * Las asignaciones que repiten a quien ya ocupa ese mismo puesto en el
 * proceso original (MEJ-019 de QA, lote 7): el mismo abogado estructurador
 * del contrato, por ejemplo. Puede serlo; solo se advierte.
 */
export function mismosDelProceso(
  asignaciones: { puestoId: string; usuarioId: string }[],
  delProceso: PuestoDelProceso[],
): PuestoDelProceso[] {
  return delProceso.filter((p) => asignaciones.some((a) => a.puestoId === p.puestoId && a.usuarioId === p.usuarioId));
}

/**
 * La pregunta del aviso, con las palabras que pidió QA: «El profesional
 * seleccionado es el mismo abogado estructurador del proceso original».
 */
export function avisoMismoDelProceso(repetidos: PuestoDelProceso[], accion: 'asignación' | 'reasignación') {
  const cuales = repetidos.map((r) => r.puesto.toLowerCase());
  const lista = cuales.length === 1 ? cuales[0] : `${cuales.slice(0, -1).join(', ')} y ${cuales[cuales.length - 1]}`;
  return {
    titulo: 'Mismo profesional del proceso original',
    alerta: {
      titulo: repetidos.map((r) => `${r.nombre} · ${r.puesto}`).join(' · '),
      texto:
        repetidos.length === 1
          ? `El profesional seleccionado es el mismo ${lista} del proceso original. ¿Desea continuar con la ${accion}?`
          : `Los profesionales seleccionados son los mismos del proceso original (${lista}). ¿Desea continuar con la ${accion}?`,
    },
    descripcion: 'Es un aviso para el control interno y el reparto de cargas: puede ser la misma persona.',
    confirmar: `Continuar con la ${accion}`,
  };
}

/** «Ana Pérez · 3 en curso»: la carga ayuda a repartir (BUG-017). */
export const nombreConCarga = (c: { nombre: string; carga?: number }) =>
  c.carga === undefined ? c.nombre : `${c.nombre} · ${c.carga === 0 ? 'sin trámites en curso' : `${c.carga} en curso`}`;

/**
 * Cambiar a quien ocupa un puesto del trámite ya asignado (BUG-017 de QA,
 * lote 7): vacaciones, incapacidad o reparto de cargas, como en el flujo
 * principal. Se elige el puesto, la persona —con cuántos trámites lleva— y
 * el motivo, que queda en el historial.
 */
export function ReasignarPuesto({
  puestos,
  cargar,
  onReasignar,
  ocupado,
}: {
  puestos: PuestoOcupado[];
  cargar: () => Promise<ParaAsignarTramite>;
  /** false: falló, y quien reasigna ya lo avisó; el formulario queda abierto. */
  onReasignar: (datos: ReasignacionDePuesto) => Promise<unknown>;
  ocupado: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [para, setPara] = useState<ParaAsignarTramite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [puestoId, setPuestoId] = useState(puestos[0]?.puestoId ?? '');
  const [usuarioId, setUsuarioId] = useState('');
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    if (!abierto || para) return;
    cargar()
      .then(setPara)
      .catch((e: any) => setError(e.message));
  }, [abierto]);

  if (!abierto) {
    return (
      <BotonSecundario icono={<UserCog className="w-3.5 h-3.5" />} disabled={ocupado} onClick={() => setAbierto(true)}>
        Reasignar
      </BotonSecundario>
    );
  }

  const actual = puestos.find((p) => p.puestoId === puestoId);
  /** Quien ya ocupa otro puesto del trámite no se ofrece: cada puesto, una persona distinta. */
  const enOtro = new Set(puestos.filter((p) => p.puestoId !== puestoId).map((p) => p.usuarioId));
  const opciones = (para?.candidatos ?? []).filter((c) => c.id !== actual?.usuarioId && !enOtro.has(c.id));
  const listo = !!puestoId && !!usuarioId && motivo.trim().length > 0;

  return (
    <div className="rounded-lg border border-gray-200 bg-slate-50 px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-gray-700 m-0">Reasignar un puesto</p>
        <button
          type="button"
          title="Cancelar"
          onClick={() => setAbierto(false)}
          className="rounded-md p-1 text-gray-500 hover:bg-gray-100"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      {error && <p className="text-xs text-red-700 m-0">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="reasignar-puesto" className="block text-xs font-bold text-gray-600 mb-1.5">
            Puesto
          </label>
          <select
            id="reasignar-puesto"
            className={campo}
            value={puestoId}
            onChange={(e) => {
              setPuestoId(e.target.value);
              setUsuarioId('');
            }}
          >
            {puestos.map((p) => (
              <option key={p.puestoId} value={p.puestoId}>
                {p.puesto} · hoy {p.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reasignar-persona" className="block text-xs font-bold text-gray-600 mb-1.5">
            Pasa a <span className="text-red-600">*</span>
          </label>
          <select
            id="reasignar-persona"
            className={campo}
            value={usuarioId}
            disabled={!para}
            onChange={(e) => setUsuarioId(e.target.value)}
          >
            <option value="">{para ? 'Elige…' : 'Cargando…'}</option>
            {opciones.map((c) => (
              <option key={c.id} value={c.id}>
                {nombreConCarga(c)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="reasignar-motivo" className="block text-xs font-bold text-gray-600 mb-1.5">
          Motivo <span className="text-red-600">*</span>
        </label>
        <textarea
          id="reasignar-motivo"
          rows={2}
          className={campo}
          maxLength={1000}
          placeholder="Ej.: vacaciones del abogado asignado"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </div>
      <Boton
        icono={<UserCog className="w-3.5 h-3.5" />}
        disabled={ocupado || !listo}
        falta={faltantes([!!usuarioId, 'Elegir a quién pasa el puesto'], [motivo.trim().length > 0, 'Escribir el motivo'])}
        onClick={async () => {
          const hecho = await onReasignar({ puestoId, usuarioId, motivo: motivo.trim() });
          if (hecho !== false) {
            setAbierto(false);
            setUsuarioId('');
            setMotivo('');
            setPara(null);
          }
        }}
      >
        Reasignar
      </Boton>
    </div>
  );
}

/** Quién ocupa qué, en una línea. */
export const PuestosDelTramite = ({ puestos }: { puestos?: PuestoOcupado[] }) =>
  puestos?.length ? (
    <p className="text-[11.5px] text-slate-500 m-0">
      {puestos.map((p) => (
        <span key={p.puestoId} className="mr-3">
          {p.puesto}: <strong className="text-slate-700">{p.nombre}</strong>
        </span>
      ))}
    </p>
  ) : null;

// ------------------------------------------------------------ decidir --

/**
 * Aprobar, devolver o negar el escalón que espera, con el mismo formato que la
 * decisión de una actividad del proceso: una tarjeta «Tu decisión», los
 * botones apilados y cada gesto con su formulario y su «Cancelar».
 *
 * Aprobar pide antes las observaciones, opcionales (MEJ-007 de QA, 04/12);
 * devolver pide qué corregir, a quién y deja adjuntar soportes (163); negar,
 * el motivo y sus soportes. El destino de la devolución sale de la cadena, no
 * de un papel fijo: primero el escalón más cercano y quien envió al final.
 */
export function DecidirEscalon({
  acciones,
  escalon,
  fase,
  devuelveAlQueEnvio,
  devuelveAEscalones = [],
  alQueEnvio,
  ocupado,
  onDecidir,
}: {
  acciones: AccionModificacion[];
  escalon: string;
  fase: 'REVISION' | 'VISTO_BUENO';
  devuelveAlQueEnvio?: boolean;
  devuelveAEscalones?: { orden: number; nombre: string }[];
  /** Cómo se llama «al que envió» en esta fase: el área, el abogado… */
  alQueEnvio: string;
  ocupado: boolean;
  onDecidir: (accion: AccionModificacion, observaciones?: string, devolverA?: number | null, soportes?: File[]) => void;
}) {
  const [gesto, setGesto] = useState<'APROBAR' | 'DEVOLVER' | 'NEGAR' | null>(null);
  const destinos: { escalon: number | null; nombre: string }[] = [
    ...[...devuelveAEscalones]
      .sort((a, b) => b.orden - a.orden)
      .map((d) => ({ escalon: d.orden, nombre: `Escalón ${d.orden}: ${d.nombre}` })),
    ...(devuelveAlQueEnvio !== false ? [{ escalon: null, nombre: alQueEnvio }] : []),
  ];
  const [destino, setDestino] = useState<number | null>(destinos[0]?.escalon ?? null);
  const [texto, setTexto] = useState('');
  const [soportes, setSoportes] = useState<File[]>([]);

  const abrir = (g: 'APROBAR' | 'DEVOLVER' | 'NEGAR') => {
    setTexto('');
    setSoportes([]);
    setDestino(destinos[0]?.escalon ?? null);
    setGesto(g);
  };
  const cerrar = () => setGesto(null);
  const listo = (accion: AccionModificacion, devolverA?: number | null) => {
    onDecidir(accion, texto.trim() || undefined, devolverA, soportes);
    setGesto(null);
  };

  const cancelar = (
    <button type="button" onClick={cerrar} className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700 py-1">
      Cancelar
    </button>
  );

  return (
    <div className="rounded-xl border border-[#003DA5]/25 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex items-start gap-2.5 px-4 py-3 bg-[#EFF5FF] border-b border-[#003DA5]/15">
        <ClipboardCheck className="w-4 h-4 text-[#003DA5] mt-0.5 flex-shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-bold text-[#00307f] m-0">Tu decisión</p>
          <p className="text-[11px] text-[#1E40AF]/80 m-0 mt-0.5">
            {fase === 'REVISION' ? 'Revisión' : 'Visto bueno'} · escalón «{escalon}»
          </p>
        </div>
      </div>

      <div className="px-4 py-3.5 space-y-2.5">
        {gesto === 'APROBAR' ? (
          <>
            <textarea
              rows={3}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Observaciones o concepto (opcional)"
              aria-label="Observaciones de la aprobación"
              className={campo}
            />
            <p className="text-[11px] text-slate-500 m-0">Lo que escribas queda en el historial del trámite, con tu nombre.</p>
            <div className="flex flex-col gap-1.5">
              <button type="button" className={`${primario} justify-center w-full`} disabled={ocupado} onClick={() => listo('APROBAR')}>
                <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                Confirmar la aprobación
              </button>
              {cancelar}
            </div>
          </>
        ) : gesto === 'DEVOLVER' ? (
          <>
            <textarea
              rows={3}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Qué debe corregirse"
              aria-label="Observaciones de la devolución"
              className={campo}
            />
            <ElegirDestino destinos={destinos} valor={destino} onCambio={setDestino} />
            <ElegirSoportes archivos={soportes} onCambio={setSoportes} />
            <div className="flex flex-col gap-1.5">
              <ConFaltantes falta={faltantes([!!texto.trim(), 'Escribir qué debe corregirse'])} ancho>
                <button
                  type="button"
                  className={`${secundario} justify-center w-full`}
                  disabled={ocupado || !texto.trim()}
                  onClick={() => listo('DEVOLVER', destino)}
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Devolver
                </button>
              </ConFaltantes>
              {cancelar}
            </div>
          </>
        ) : gesto === 'NEGAR' ? (
          <>
            <p className="text-[11.5px] text-red-700 m-0 leading-relaxed">
              Negar no es devolver: no hay nada que corregir y el trámite termina aquí sin perfeccionarse.
            </p>
            <textarea
              rows={3}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Por qué se niega: queda en el expediente y le llega a quien la radicó"
              aria-label="Motivo de la negativa"
              className={campo}
            />
            <ElegirSoportes archivos={soportes} onCambio={setSoportes} etiqueta="Documentos que fundan la negativa (opcional)" />
            <div className="flex flex-col gap-1.5">
              <ConFaltantes falta={faltantes([!!texto.trim(), 'Escribir por qué se niega'])} ancho>
                <button
                  type="button"
                  className={`${secundario} justify-center w-full !border-red-300 !text-red-700 hover:!bg-red-50`}
                  disabled={ocupado || !texto.trim()}
                  onClick={() => listo('NEGAR')}
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  Negar
                </button>
              </ConFaltantes>
              {cancelar}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-1.5">
            {acciones.includes('APROBAR') && (
              <button type="button" className={`${primario} justify-center w-full`} disabled={ocupado} onClick={() => abrir('APROBAR')}>
                <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                Aprobar
              </button>
            )}
            {acciones.includes('DEVOLVER') && destinos.length > 0 && (
              <button type="button" className={`${secundario} justify-center w-full`} disabled={ocupado} onClick={() => abrir('DEVOLVER')}>
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                {destinos.length === 1 && destinos[0].escalon === null ? 'Devolver a quien la envió' : 'Devolver'}
              </button>
            )}
            {acciones.includes('NEGAR') && (
              <button type="button" className={`${secundario} justify-center w-full`} disabled={ocupado} onClick={() => abrir('NEGAR')}>
                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                Negar
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------- lo que se devolvió --

/** Un evento del trámite, como lo traen la modificación y la liquidación. */
export interface EventoDeTramite {
  id: string;
  accion: string;
  observaciones: string | null;
  detalle: Record<string, unknown>;
  por: string | null;
  at: string;
}

/** Un documento del trámite, en lo que comparten la modificación y la liquidación. */
export interface DocumentoDeTramite {
  id: string;
  clase: string;
  requisitoId: string | null;
  nombre: string;
  archivoUrl: string;
  archivoNombreOriginal: string | null;
  mimeType?: string | null;
  version: number;
  vigente: boolean;
  subidoPor: string | null;
  createdAt: string;
  /** En un adicional: si quien mira lo puede retirar. */
  retirable?: boolean;
}

/** Lo que pasa la página después de una devolución: si llega una de estas, el aviso ya no aplica. */
const RESUELVE_LA_DEVOLUCION = new Set(['APROBAR', 'DEVOLVER', 'NEGAR', 'REENVIAR', 'ENVIAR_MINUTA', 'ENVIAR_ACTA', 'DESISTIR']);

/** La última devolución que sigue pendiente de atender, o null. */
export function devolucionPendiente(eventos: EventoDeTramite[]): EventoDeTramite | null {
  for (let i = eventos.length - 1; i >= 0; i--) {
    const e = eventos[i];
    if (e.accion === 'DEVOLVER') return e;
    if (RESUELVE_LA_DEVOLUCION.has(e.accion)) return null;
  }
  return null;
}

/** Los soportes que lleva un evento (163), con su documento. */
function soportesDe(evento: EventoDeTramite, documentos: DocumentoDeTramite[]): DocumentoDeTramite[] {
  const ids = Array.isArray(evento.detalle?.soportes) ? (evento.detalle.soportes as { id: string }[]).map((s) => s.id) : [];
  return documentos.filter((d) => ids.includes(d.id));
}

/** Los soportes de un evento, con ver y descargar. */
function SoportesDelEvento({
  evento,
  documentos,
  onVer,
}: {
  evento: EventoDeTramite;
  documentos: DocumentoDeTramite[];
  onVer: (d: DocumentoVisible) => void;
}) {
  const soportes = soportesDe(evento, documentos);
  if (!soportes.length) return null;
  return (
    <ul className="list-none m-0 p-0 space-y-1">
      {soportes.map((d) => (
        <li key={d.id} className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-white px-2 py-1">
          <Paperclip className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[11.5px] text-slate-700" title={d.nombre}>
            {d.nombre}
          </span>
          <AccionesArchivo
            nombre={d.archivoNombreOriginal ?? d.nombre}
            descargaUrl={d.archivoUrl}
            mimeType={d.mimeType}
            detalle={`Soporte de ${evento.por ?? 'la decisión'}`}
            onVer={onVer}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * «Te la devolvió»: a quien le toca corregir, arriba, quién devolvió, qué pidió
 * y lo que adjuntó. Como en las actividades del proceso; antes había que bajar
 * al historial para leer el motivo.
 */
export function AvisoDeDevolucion({
  eventos,
  documentos,
  onVer,
}: {
  eventos: EventoDeTramite[];
  documentos: DocumentoDeTramite[];
  onVer: (d: DocumentoVisible) => void;
}) {
  const e = devolucionPendiente(eventos);
  if (!e) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 space-y-1.5">
      <p className="text-[12px] font-bold text-amber-800 m-0 flex items-center gap-1.5">
        <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
        Te la devolvió {e.por ?? 'la revisión'}
        {typeof e.detalle?.escalon === 'string' ? <span className="font-normal"> · escalón «{e.detalle.escalon}»</span> : null}
      </p>
      {e.observaciones ? (
        <p className="text-[12px] text-amber-900 m-0 leading-relaxed whitespace-pre-wrap">{e.observaciones}</p>
      ) : null}
      <SoportesDelEvento evento={e} documentos={documentos} onVer={onVer} />
      <p className="text-[10.5px] text-amber-700 m-0 tabular-nums">{momento(e.at)}</p>
    </div>
  );
}

// ------------------------------------------------- notificación recibida --

/**
 * «Dar por recibida» la notificación de un contrato pasado, en línea: una nota
 * para el área y, si se quiere, evidencias de lo que se tramitó por fuera
 * (el otrosí firmado, el acta, la publicación…). Nada de eso es obligatorio.
 * `junto` va al lado del botón mientras el formulario está cerrado (el
 * «Proceso no válido»).
 */
export function DarPorRecibida({
  ocupado,
  onRecibir,
  junto,
}: {
  ocupado: boolean;
  onRecibir: (nota: string | undefined, evidencias: File[]) => void;
  junto?: React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState('');
  const [evidencias, setEvidencias] = useState<File[]>([]);

  if (!abierto) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <Boton
          icono={<Inbox className="w-3.5 h-3.5" />}
          disabled={ocupado}
          onClick={() => {
            setNota('');
            setEvidencias([]);
            setAbierto(true);
          }}
        >
          Dar por recibida
        </Boton>
        {junto}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#003DA5]/25 bg-white px-4 py-3.5 space-y-2.5">
      <p className="text-[12.5px] font-bold text-[#00307f] m-0">Dar por recibida</p>
      <p className="text-[11px] text-slate-500 m-0">El trámite sigue por fuera de la plataforma; aquí queda el registro.</p>
      <textarea
        rows={3}
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Nota para el área (opcional)"
        aria-label="Nota para el área"
        className={campo}
      />
      <ElegirSoportes
        archivos={evidencias}
        onCambio={setEvidencias}
        etiqueta="Adjuntar evidencias (opcional)"
        nombreAccesible="Evidencias de lo tramitado por fuera"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={primario}
          disabled={ocupado}
          onClick={() => {
            onRecibir(nota.trim() || undefined, evidencias);
            setAbierto(false);
          }}
        >
          <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
          Confirmar
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700 py-1"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ historial --

/**
 * El historial del trámite, lo más reciente primero (MEJ-009 de QA, 04/12),
 * con un botón para verlo al revés. Las decisiones muestran sus soportes.
 */
export function HistorialDelTramite({
  eventos,
  nombres,
  documentos,
  onVer,
}: {
  eventos: EventoDeTramite[];
  nombres: Record<string, string>;
  documentos: DocumentoDeTramite[];
  onVer: (d: DocumentoVisible) => void;
}) {
  const { lista, boton } = useOrdenDelHistorial(eventos);
  return (
    <>
      {boton}
      {lista.map((e) => (
        <div key={e.id} className="space-y-1">
          <p className="text-[11.5px] text-slate-700 m-0">
            <strong>{e.por}</strong> · {nombres[e.accion] ?? e.accion} · <span className="text-slate-500">{momento(e.at)}</span>
          </p>
          {/* Quién tenía el puesto y quién lo tiene ahora (BUG-017). */}
          {e.accion === 'REASIGNAR' && typeof e.detalle?.puesto === 'string' && (
            <p className="text-xs text-slate-600 m-0 pl-3">
              {String(e.detalle.puesto)}: {String(e.detalle.antes ?? '—')} → <strong>{String(e.detalle.ahora ?? '—')}</strong>
            </p>
          )}
          {/* Qué documento se reemplazó (BUG-022): la versión anterior queda en su historial. */}
          {(e.accion === 'CORREGIR_DOCUMENTO' || e.accion === 'CARGAR_DEFINITIVO') && typeof e.detalle?.documento === 'string' && (
            <p className="text-xs text-slate-600 m-0 pl-3">{e.detalle.documento}</p>
          )}
          {e.observaciones && <p className="text-[11.5px] text-slate-600 m-0 pl-3 whitespace-pre-line">{e.observaciones}</p>}
          <div className="pl-3">
            <SoportesDelEvento evento={e} documentos={documentos} onVer={onVer} />
          </div>
        </div>
      ))}
    </>
  );
}

// ------------------------------------------------- corregir mientras revisa --

/**
 * El escalón que revisa corrige un documento sin devolver (como la 149 en las
 * actividades): sube la versión nueva con una nota que le llega al área.
 */
export function CorregirEnRevision({
  documentos,
  ocupado,
  onCorregir,
}: {
  /** Lo que se puede corregir: `id` null es la minuta o el acta. */
  documentos: { id: string | null; nombre: string }[];
  ocupado: boolean;
  onCorregir: (nota: string, archivo: File, requisitoId: string | null) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [cual, setCual] = useState(documentos[0] ? String(documentos[0].id ?? '') : '');
  const [nota, setNota] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);

  if (!documentos.length) return null;
  if (!abierto) {
    return (
      <BotonSecundario icono={<PencilLine className="w-3.5 h-3.5" />} disabled={ocupado} onClick={() => setAbierto(true)}>
        Corregir un documento
      </BotonSecundario>
    );
  }

  return (
    <div className="border border-gray-200 rounded-lg p-3 space-y-2">
      <p className="text-[11.5px] text-slate-600 m-0">
        Tu escalón corrige mientras revisa: sube la versión corregida y di qué cambiaste. Sigues revisando después.
      </p>
      <div>
        <label htmlFor="corregir-cual" className="block text-xs font-bold text-gray-600 mb-1.5">Documento</label>
        <select id="corregir-cual" className={campo} value={cual} onChange={(e) => setCual(e.target.value)}>
          {documentos.map((d) => (
            <option key={d.id ?? 'principal'} value={d.id ?? ''}>
              {d.nombre}
            </option>
          ))}
        </select>
      </div>
      <SelectorArchivo etiqueta="Versión corregida" archivo={archivo} onElegir={setArchivo} id="corregir-archivo" />
      <div>
        <label htmlFor="corregir-nota" className="block text-xs font-bold text-gray-600 mb-1.5">
          Qué corregiste <span className="text-red-600">*</span>
        </label>
        <textarea id="corregir-nota" rows={2} className={campo} value={nota} onChange={(e) => setNota(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <Boton
          icono={<Upload className="w-3.5 h-3.5" />}
          disabled={ocupado || !archivo || !nota.trim()}
          onClick={() => {
            onCorregir(nota.trim(), archivo!, cual || null);
            setAbierto(false);
            setNota('');
            setArchivo(null);
          }}
        >
          Subir la corrección
        </Boton>
        <BotonSecundario icono={<RotateCcw className="w-3.5 h-3.5" />} onClick={() => setAbierto(false)}>
          Cancelar
        </BotonSecundario>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- rondas --

const COLOR_ESCALON: Record<string, string> = {
  APROBADO: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  PENDIENTE: 'bg-amber-50 border-amber-200 text-amber-800',
  DEVUELTO: 'bg-red-50 border-red-200 text-red-800',
  NEGADO: 'bg-red-50 border-red-200 text-red-800',
};

const NOMBRE_DECISION = { APROBADO: 'aprobó', DEVUELTO: 'devolvió', NEGADO: 'negó' } as const;

/** Las rondas de la revisión y del visto bueno, la más reciente primero, con lo que decidió cada escalón. */
export function RondasDelTramite({ rondas }: { rondas: RondaDeTramite[] }) {
  return (
    <>
      {[...rondas].reverse().map((r) => (
        <div key={r.id} className="space-y-1">
          <p className="text-[11px] font-bold text-slate-500 m-0">
            {r.fase === 'REVISION' ? 'Revisión' : 'Visto bueno'} · ronda {r.ronda} · {r.estado.toLowerCase().replace('_', ' ')}
            {r.cadenaNombre ? ` · ${r.cadenaNombre}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            {r.escalones.map((e) => {
              const ultima = e.decisiones?.[e.decisiones.length - 1];
              return (
                <span
                  key={e.orden}
                  title={ultima?.observaciones ?? undefined}
                  className={`text-[11px] px-2 py-0.5 rounded-full border ${COLOR_ESCALON[e.estado] ?? 'bg-slate-50 border-slate-200 text-slate-500'}`}
                >
                  {e.orden}. {e.nombre} · {e.estado.toLowerCase()}
                  {ultima ? ` · ${ultima.por} ${NOMBRE_DECISION[ultima.decision]} ${momento(ultima.at)}` : ''}
                  {ultima?.devueltoA ? ` al escalón ${ultima.devueltoA}` : ''}
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}
