import React, { useEffect, useState } from 'react';
import { Ban, Check, PencilLine, RotateCcw, Upload, UserCheck } from 'lucide-react';

import { AccionModificacion, ParaAsignarTramite, PuestoOcupado, RondaDeTramite } from '../../types';
import { Boton, BotonSecundario, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { momento } from '../shared/fechas';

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
                  {c.nombre}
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
 * Aprobar, devolver o negar el escalón que espera. Devolver pregunta a quién
 * cuando el escalón puede devolver a escalones anteriores: el destino sale de
 * la cadena, no de un papel fijo.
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
  pedirMotivoNegar,
}: {
  acciones: AccionModificacion[];
  escalon: string;
  fase: 'REVISION' | 'VISTO_BUENO';
  devuelveAlQueEnvio?: boolean;
  devuelveAEscalones?: { orden: number; nombre: string }[];
  /** Cómo se llama «al que envió» en esta fase: el área, el abogado… */
  alQueEnvio: string;
  ocupado: boolean;
  onDecidir: (accion: AccionModificacion, observaciones?: string, devolverA?: number | null) => void;
  /** Negar pide el motivo con el diálogo de la pantalla. */
  pedirMotivoNegar: () => Promise<string | null>;
}) {
  const [devolviendo, setDevolviendo] = useState(false);
  const destinos = [
    ...(devuelveAlQueEnvio !== false ? [{ valor: '', nombre: alQueEnvio }] : []),
    ...devuelveAEscalones.map((d) => ({ valor: String(d.orden), nombre: `Escalón ${d.orden}: ${d.nombre}` })),
  ];
  const [destino, setDestino] = useState(destinos[0]?.valor ?? '');
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    setDestino(destinos[0]?.valor ?? '');
  }, [devuelveAlQueEnvio, devuelveAEscalones.length]);

  const negar = async () => {
    const m = await pedirMotivoNegar();
    if (m) onDecidir('NEGAR', m);
  };

  return (
    <div className="space-y-2">
      <p className="text-[11.5px] text-slate-600 m-0">
        {fase === 'REVISION' ? 'Revisión' : 'Visto bueno'} · escalón «{escalon}»
      </p>
      <div className="flex gap-2 flex-wrap">
        {acciones.includes('APROBAR') && (
          <Boton icono={<Check className="w-3.5 h-3.5" />} disabled={ocupado} onClick={() => onDecidir('APROBAR')}>
            Aprobar
          </Boton>
        )}
        {acciones.includes('DEVOLVER') && destinos.length > 0 && (
          <BotonSecundario icono={<RotateCcw className="w-3.5 h-3.5" />} disabled={ocupado} onClick={() => setDevolviendo((d) => !d)}>
            Devolver
          </BotonSecundario>
        )}
        {acciones.includes('NEGAR') && (
          <BotonSecundario icono={<Ban className="w-3.5 h-3.5" />} disabled={ocupado} onClick={negar}>
            Negar
          </BotonSecundario>
        )}
      </div>

      {devolviendo && (
        <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-2">
          {destinos.length > 1 ? (
            <div>
              <label htmlFor="devolver-a" className="block text-xs font-bold text-gray-600 mb-1.5">
                A quién se lo devuelves
              </label>
              <select id="devolver-a" className={campo} value={destino} onChange={(e) => setDestino(e.target.value)}>
                {destinos.map((d) => (
                  <option key={d.valor} value={d.valor}>
                    {d.nombre}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-[11.5px] text-slate-700 m-0">Se le devuelve a: <strong>{destinos[0].nombre}</strong></p>
          )}
          <p className="text-[11px] text-slate-500 m-0">
            {destino
              ? 'La revisión sigue abierta: decide otra vez ese escalón y, cuando apruebe, te vuelve a ti.'
              : 'La ronda se cierra; al reenviarse, la cadena empieza otra vez desde el primer escalón.'}
          </p>
          <div>
            <label htmlFor="devolver-motivo" className="block text-xs font-bold text-gray-600 mb-1.5">
              Qué hay que corregir <span className="text-red-600">*</span>
            </label>
            <textarea id="devolver-motivo" rows={3} className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
          <BotonSecundario
            icono={<RotateCcw className="w-3.5 h-3.5" />}
            disabled={ocupado || motivo.trim().length < 10}
            onClick={() => {
              onDecidir('DEVOLVER', motivo.trim(), destino ? Number(destino) : null);
              setDevolviendo(false);
              setMotivo('');
            }}
          >
            Devolver
          </BotonSecundario>
        </div>
      )}
    </div>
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
