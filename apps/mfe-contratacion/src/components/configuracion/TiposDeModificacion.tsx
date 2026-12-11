import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, FileText, Pencil, Plus, Trash2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { DocumentoRequeridoConfig, EfectoModificacion, TipoModificacionConfigurable } from '../../types';
import { ConFaltantes, faltantes } from '../shared/InfoAyuda';

const campo =
  'w-full px-2.5 py-1.5 text-[12.5px] rounded-md border border-gray-300 bg-white focus:outline-none focus:border-[#003DA5] focus:ring-2 focus:ring-[#003DA5]/20 disabled:bg-slate-50 disabled:text-slate-500';

const botonPrimario =
  'inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px] font-extrabold rounded-md text-white bg-[#003DA5] hover:bg-[#002e7d] shadow-sm active:scale-95 disabled:opacity-50 transition-all';

const botonCancelar =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold rounded-md border border-amber-300 bg-white text-amber-700 hover:bg-amber-50 disabled:opacity-50 transition-all';

const botonEnlace = 'inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline disabled:opacity-50';

/** Lo que el código sabe hacerle al contrato al perfeccionarse: la lista es cerrada. */
export const EFECTOS: { valor: EfectoModificacion; nombre: string; ayuda: string }[] = [
  { valor: 'ADICION', nombre: 'Suma valor', ayuda: 'Pide valor adicionado y CDP; al firmar, el RP' },
  { valor: 'PRORROGA', nombre: 'Suma plazo', ayuda: 'Pide los días de prórroga' },
  { valor: 'CESION', nombre: 'Cambia el contratista', ayuda: 'Pide los datos del cesionario' },
  { valor: 'SUSPENSION', nombre: 'Suspende el contrato', ayuda: 'Pide desde cuándo; va sola' },
  { valor: 'REANUDACION', nombre: 'Reanuda el contrato', ayuda: 'Devuelve al plazo los días suspendidos; va sola' },
  { valor: 'TERMINACION_ANTICIPADA', nombre: 'Termina el contrato', ayuda: 'Pide causal y fecha; va sola' },
  { valor: 'ACLARATORIO', nombre: 'Aclara, no cambia nada', ayuda: 'Queda el registro y el acto' },
  { valor: 'OTRO', nombre: 'Otro, no cambia nada', ayuda: 'Pide una descripción del cambio' },
];

const nombreEfecto = (efecto: EfectoModificacion) => EFECTOS.find((e) => e.valor === efecto)?.nombre ?? efecto;

interface Borrador {
  codigo: string;
  nombre: string;
  descripcion: string;
  efecto: EfectoModificacion;
  vaSola: boolean;
}

const VACIO: Borrador = { codigo: '', nombre: '', descripcion: '', efecto: 'OTRO', vaSola: false };
const VAN_SOLOS: EfectoModificacion[] = ['SUSPENSION', 'REANUDACION', 'TERMINACION_ANTICIPADA'];

/**
 * Tipos de modificación y sus documentos (150). La revisión y el visto bueno
 * se eligen en Configuración › Trámites (157).
 *
 * Un tipo nuevo se crea aquí sin migración, pero su efecto sale de una lista
 * cerrada: es lo único que el código sabe aplicarle al contrato. Los documentos
 * son los del catálogo único de la 9.5, filtrados por tipo: los generales se
 * piden siempre y los de un tipo solo cuando se radica ese tipo.
 */
export function TiposDeModificacion() {
  const [tipos, setTipos] = useState<TipoModificacionConfigurable[]>([]);
  const [documentos, setDocumentos] = useState<DocumentoRequeridoConfig[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState<string | null | undefined>(undefined);
  const [borrador, setBorrador] = useState<Borrador>(VACIO);
  /** Dónde se está agregando un documento: un código de tipo, o '' para los generales. */
  const [nuevoDocEn, setNuevoDocEn] = useState<string | null>(null);
  const [nuevoDoc, setNuevoDoc] = useState({ nombre: '', descripcion: '', obligatorio: true });

  const leer = () =>
    Promise.all([
      contratacionService.tiposModificacion(),
      contratacionService.documentosRequeridos('9.5'),
    ])
      .then(([t, d]) => {
        setTipos(t);
        setDocumentos(d);
        setError(null);
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setCargando(false));

  useEffect(() => {
    leer();
  }, []);

  const abrir = (tipo?: TipoModificacionConfigurable) => {
    setEditando(tipo?.codigo ?? null);
    setBorrador(
      tipo
        ? { codigo: tipo.codigo, nombre: tipo.nombre, descripcion: tipo.descripcion ?? '', efecto: tipo.efecto, vaSola: tipo.vaSola }
        : VACIO,
    );
  };

  const guardar = async () => {
    if (!borrador.codigo.trim() || !borrador.nombre.trim()) return;
    setGuardando(true);
    try {
      await contratacionService.guardarTipoModificacion({
        codigo: borrador.codigo.trim(),
        nombre: borrador.nombre.trim(),
        descripcion: borrador.descripcion.trim(),
        efecto: borrador.efecto,
        vaSola: borrador.vaSola,
      });
      await leer();
      toast.success(editando ? 'Cambios guardados' : 'El tipo ya se puede radicar');
      setEditando(undefined);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const alternarActivo = async (tipo: TipoModificacionConfigurable) => {
    setGuardando(true);
    try {
      if (tipo.activo) {
        await contratacionService.retirarTipoModificacion(tipo.codigo);
        toast.success('Retirado; las modificaciones que ya lo usaron lo conservan');
      } else {
        await contratacionService.guardarTipoModificacion({
          codigo: tipo.codigo,
          nombre: tipo.nombre,
          efecto: tipo.efecto,
          activo: true,
        });
        toast.success('Vuelve a ofrecerse');
      }
      await leer();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const agregarDocumento = async () => {
    if (nuevoDocEn === null || !nuevoDoc.nombre.trim()) return;
    setGuardando(true);
    try {
      await contratacionService.crearDocumentoRequerido({
        numeral: '9.5',
        nombre: nuevoDoc.nombre.trim(),
        descripcion: nuevoDoc.descripcion.trim() || null,
        obligatorio: nuevoDoc.obligatorio,
        tiposModificacion: nuevoDocEn ? [nuevoDocEn] : [],
      });
      await leer();
      setNuevoDocEn(null);
      setNuevoDoc({ nombre: '', descripcion: '', obligatorio: true });
      toast.success('Se pedirá en las modificaciones que se radiquen desde ahora');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const ajustarDocumento = async (doc: DocumentoRequeridoConfig, cambios: { obligatorio?: boolean; activo?: boolean }) => {
    setGuardando(true);
    try {
      await contratacionService.actualizarDocumentoRequerido(doc.id, cambios);
      await leer();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) return <p className="text-[11.5px] text-slate-400 m-0">Cargando los tipos de modificación…</p>;
  if (error) {
    return (
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
        <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
        <p className="text-xs text-red-800 m-0">{error}</p>
      </div>
    );
  }

  const docsDe = (codigo: string | null) =>
    documentos.filter((d) =>
      codigo === null ? (d.tiposModificacion ?? []).length === 0 : (d.tiposModificacion ?? []).includes(codigo),
    );

  const listaDocumentos = (codigo: string | null) => {
    const docs = docsDe(codigo);
    const clave = codigo ?? '';
    return (
      <div className="space-y-1.5">
        {docs.length === 0 && (
          <p className="text-[11px] text-slate-500 m-0">
            {codigo === null ? 'Ningún documento se pide a todos los tipos.' : 'Sin documentos propios de este tipo.'}
          </p>
        )}
        {docs.map((d) => (
          <div key={d.id} className={`flex items-center gap-2 flex-wrap ${d.activo ? '' : 'opacity-60'}`}>
            <FileText className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <span className="text-[11.5px] text-slate-800 font-semibold">{d.nombre}</span>
            {d.contratoPasado && d.contratoPasado !== 'AMBOS' && (
              <span className="text-[10px] font-bold text-slate-500">
                {d.contratoPasado === 'PASADO' ? 'solo contratos pasados' : 'solo contratos de la plataforma'}
              </span>
            )}
            <span className={`text-[10px] font-bold ${d.obligatorio ? 'text-red-700' : 'text-slate-500'}`}>
              {d.activo ? (d.obligatorio ? 'obligatorio' : 'opcional') : 'ya no se pide'}
            </span>
            {d.activo && (
              <button type="button" disabled={guardando} className={botonEnlace} onClick={() => ajustarDocumento(d, { obligatorio: !d.obligatorio })}>
                {d.obligatorio ? 'Volver opcional' : 'Volver obligatorio'}
              </button>
            )}
            <button type="button" disabled={guardando} className={botonEnlace} onClick={() => ajustarDocumento(d, { activo: !d.activo })}>
              {d.activo ? 'Dejar de pedir' : 'Volver a pedir'}
            </button>
          </div>
        ))}
        {nuevoDocEn === clave ? (
          <div className="rounded-md border border-gray-200 bg-slate-50 px-3 py-2.5 space-y-2">
            <input
              aria-label="Nombre del documento"
              placeholder="Nombre del documento"
              value={nuevoDoc.nombre}
              onChange={(e) => setNuevoDoc((n) => ({ ...n, nombre: e.target.value }))}
              className={campo}
            />
            <input
              aria-label="Qué debe contener"
              placeholder="Qué debe contener (opcional)"
              value={nuevoDoc.descripcion}
              onChange={(e) => setNuevoDoc((n) => ({ ...n, descripcion: e.target.value }))}
              className={campo}
            />
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={nuevoDoc.obligatorio}
                onChange={(e) => setNuevoDoc((n) => ({ ...n, obligatorio: e.target.checked }))}
                className="w-4 h-4 rounded border-gray-300 text-[#003DA5] focus:ring-[#003DA5]"
              />
              <span className="text-[11.5px] text-slate-700">Obligatorio para radicar</span>
            </label>
            <div className="flex gap-2">
              <button type="button" className={botonPrimario} disabled={guardando || !nuevoDoc.nombre.trim()} onClick={agregarDocumento}>
                <Check className="w-3.5 h-3.5" /> Agregar
              </button>
              <button type="button" className={botonCancelar} onClick={() => setNuevoDocEn(null)}>
                <X className="w-3.5 h-3.5" /> Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={botonEnlace} onClick={() => setNuevoDocEn(clave)}>
            <Plus className="w-3.5 h-3.5" /> Pedir un documento
          </button>
        )}
      </div>
    );
  };

  const formulario = (
    <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
      <p className="text-[12.5px] font-bold text-slate-800 m-0">
        {editando ? `Editar ${borrador.nombre || borrador.codigo}` : 'Nuevo tipo de modificación'}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="tmod-codigo" className="block text-xs font-bold text-gray-600 mb-1.5">
            Código <span className="text-red-600">*</span>
          </label>
          <input
            id="tmod-codigo"
            value={borrador.codigo}
            disabled={!!editando}
            onChange={(e) => setBorrador((b) => ({ ...b, codigo: e.target.value }))}
            placeholder="REDUCCION_DE_VALOR"
            className={campo}
          />
        </div>
        <div>
          <label htmlFor="tmod-nombre" className="block text-xs font-bold text-gray-600 mb-1.5">
            Nombre <span className="text-red-600">*</span>
          </label>
          <input
            id="tmod-nombre"
            value={borrador.nombre}
            onChange={(e) => setBorrador((b) => ({ ...b, nombre: e.target.value }))}
            className={campo}
          />
        </div>
      </div>
      <div>
        <label htmlFor="tmod-desc" className="block text-xs font-bold text-gray-600 mb-1.5">
          Descripción
        </label>
        <textarea
          id="tmod-desc"
          rows={2}
          value={borrador.descripcion}
          onChange={(e) => setBorrador((b) => ({ ...b, descripcion: e.target.value }))}
          className={campo}
        />
      </div>
      <div>
        <label htmlFor="tmod-efecto" className="block text-xs font-bold text-gray-600 mb-1.5">
          Qué le hace al contrato al perfeccionarse
        </label>
        <select
          id="tmod-efecto"
          value={borrador.efecto}
          onChange={(e) => {
            const efecto = e.target.value as EfectoModificacion;
            setBorrador((b) => ({ ...b, efecto, vaSola: VAN_SOLOS.includes(efecto) ? true : b.vaSola }));
          }}
          className={campo}
        >
          {EFECTOS.map((e) => (
            <option key={e.valor} value={e.valor}>
              {e.nombre}
            </option>
          ))}
        </select>
        <p className="text-[11px] text-slate-500 m-0 mt-1">{EFECTOS.find((e) => e.valor === borrador.efecto)?.ayuda}</p>
      </div>
      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={borrador.vaSola}
          disabled={VAN_SOLOS.includes(borrador.efecto)}
          onChange={(e) => setBorrador((b) => ({ ...b, vaSola: e.target.checked }))}
          className="w-4 h-4 mt-0.5 rounded border-gray-300 text-[#003DA5] focus:ring-[#003DA5]"
        />
        <span className="text-[11.5px] text-slate-700 leading-relaxed">
          Va sola: no se combina con otros cambios en la misma minuta
        </span>
      </label>
      <div className="flex gap-2">
        <ConFaltantes falta={faltantes([!!borrador.codigo.trim(), 'Escribir el código'], [!!borrador.nombre.trim(), 'Escribir el nombre'])}>
          <button type="button" className={botonPrimario} disabled={guardando || !borrador.codigo.trim() || !borrador.nombre.trim()} onClick={guardar}>
            <Check className="w-3.5 h-3.5" /> Guardar
          </button>
        </ConFaltantes>
        <button type="button" className={botonCancelar} onClick={() => setEditando(undefined)}>
          <X className="w-3.5 h-3.5" /> Cancelar
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-[13px] font-extrabold text-slate-800 m-0">Tipos de modificación</h3>
            <p className="text-[11.5px] text-slate-500 m-0">
              Lo que el área puede radicar. Varios se combinan en una misma minuta, salvo los que van solos.
            </p>
          </div>
          {editando === undefined && (
            <button type="button" className={botonPrimario} onClick={() => abrir()}>
              <Plus className="w-3.5 h-3.5" /> Nuevo tipo
            </button>
          )}
        </div>

        {editando === null && formulario}

        <div className="rounded-lg border border-gray-200 bg-white divide-y divide-gray-100">
          {tipos.map((t) => (
            <div key={t.codigo} className={`px-3.5 py-3 space-y-2 ${t.activo ? '' : 'bg-slate-50'}`}>
              {editando === t.codigo ? (
                formulario
              ) : (
                <div className="flex items-start gap-2 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-bold text-slate-800 m-0">
                      {t.nombre}
                      {!t.activo && <span className="ml-2 text-[10px] font-bold text-slate-500">retirado</span>}
                      {t.vaSola && <span className="ml-2 text-[10px] font-bold text-amber-700">va sola</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 m-0">
                      {nombreEfecto(t.efecto)}
                      {t.descripcion ? ` · ${t.descripcion}` : ''}
                    </p>
                  </div>
                  <button type="button" className={botonEnlace} onClick={() => abrir(t)}>
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  <button type="button" className={botonEnlace} disabled={guardando} onClick={() => alternarActivo(t)}>
                    {t.activo ? <Trash2 className="w-3.5 h-3.5" /> : <Undo2 className="w-3.5 h-3.5" />}
                    {t.activo ? 'Retirar' : 'Volver a ofrecer'}
                  </button>
                </div>
              )}
              {t.activo && editando !== t.codigo && <div className="pl-1">{listaDocumentos(t.codigo)}</div>}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-[13px] font-extrabold text-slate-800 m-0">Documentos que se piden siempre</h3>
        <p className="text-[11.5px] text-slate-500 m-0">
          Se piden en toda modificación, sea cual sea el tipo, también en la notificación de un contrato antiguo.
        </p>
        <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3">{listaDocumentos(null)}</div>
      </section>
    </div>
  );
}
