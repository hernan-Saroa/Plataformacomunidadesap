import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, FileText, Pencil, Plus, X } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  AlcanceContratoPasado,
  CampoContratoPasadoConfig,
  DocumentoRequeridoConfig,
  TipoCampoContratoPasado,
} from '../../types';
import { ConFaltantes, faltantes } from '../shared/InfoAyuda';

const campo =
  'w-full px-2.5 py-1.5 text-[12.5px] rounded-md border border-gray-300 bg-white focus:outline-none focus:border-[#003DA5] focus:ring-2 focus:ring-[#003DA5]/20 disabled:bg-slate-50 disabled:text-slate-500';

const botonPrimario =
  'inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px] font-extrabold rounded-md text-white bg-[#003DA5] hover:bg-[#002e7d] shadow-sm active:scale-95 disabled:opacity-50 transition-all';

const botonCancelar =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold rounded-md border border-amber-300 bg-white text-amber-700 hover:bg-amber-50 disabled:opacity-50 transition-all';

const botonEnlace = 'inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline disabled:opacity-50';

const casilla = 'w-4 h-4 rounded border-gray-300 text-[#003DA5] focus:ring-[#003DA5]';

const TIPOS: { valor: TipoCampoContratoPasado; nombre: string }[] = [
  { valor: 'TEXTO', nombre: 'Texto corto' },
  { valor: 'PARRAFO', nombre: 'Párrafo' },
  { valor: 'NUMERO', nombre: 'Número' },
  { valor: 'MONEDA', nombre: 'Valor en pesos' },
  { valor: 'FECHA', nombre: 'Fecha' },
  { valor: 'ENLACE', nombre: 'Enlace' },
];

const ALCANCES: { valor: AlcanceContratoPasado; nombre: string }[] = [
  { valor: 'PASADO', nombre: 'Solo a contratos pasados' },
  { valor: 'AMBOS', nombre: 'A todos los contratos' },
  { valor: 'PLATAFORMA', nombre: 'Solo a contratos de la plataforma' },
];

const NOMBRE_CLASE: Record<string, string> = { LIQUIDACION: 'liquidación', CIERRE: 'cierre PSPAG' };

interface BorradorCampo {
  codigo?: string;
  etiqueta: string;
  ayuda: string;
  tipo: TipoCampoContratoPasado;
  obligatorio: boolean;
  enModificacion: boolean;
  enLiquidacion: boolean;
}

const CAMPO_VACIO: BorradorCampo = {
  etiqueta: '',
  ayuda: '',
  tipo: 'TEXTO',
  obligatorio: false,
  enModificacion: true,
  enLiquidacion: true,
};

type Numeral = '9.5' | '10.2';

/**
 * Contratos pasados (156): lo que se pide al radicar la modificación, la
 * liquidación o el cierre de un contrato firmado antes de la plataforma.
 *
 * Los datos son propios de este catálogo; los documentos son los del catálogo
 * único de la 9.5 (modificaciones) y la 10.2 (liquidación y cierre), y aquí se
 * decide a qué contratos se pide cada uno.
 */
export function ContratosPasados() {
  const [campos, setCampos] = useState<CampoContratoPasadoConfig[]>([]);
  const [docs, setDocs] = useState<Record<Numeral, DocumentoRequeridoConfig[]>>({ '9.5': [], '10.2': [] });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [borrador, setBorrador] = useState<BorradorCampo | null>(null);
  const [nuevoDocEn, setNuevoDocEn] = useState<Numeral | null>(null);
  const [nuevoDoc, setNuevoDoc] = useState({
    nombre: '',
    descripcion: '',
    obligatorio: true,
    clase: '' as '' | 'LIQUIDACION' | 'CIERRE',
  });

  const leer = () =>
    Promise.all([
      contratacionService.camposContratoPasado(),
      contratacionService.documentosRequeridos('9.5'),
      contratacionService.documentosRequeridos('10.2'),
    ])
      .then(([c, d95, d102]) => {
        setCampos(c);
        setDocs({ '9.5': d95, '10.2': d102 });
        setError(null);
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setCargando(false));

  useEffect(() => {
    leer();
  }, []);

  const con = async (accion: () => Promise<unknown>, exito?: string) => {
    setGuardando(true);
    try {
      await accion();
      await leer();
      if (exito) toast.success(exito);
      return true;
    } catch (err: any) {
      toast.error(err.message);
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const guardarCampo = (c: CampoContratoPasadoConfig, cambios: Partial<CampoContratoPasadoConfig>) =>
    con(() =>
      contratacionService.guardarCampoContratoPasado({
        codigo: c.codigo,
        etiqueta: c.etiqueta,
        tipo: c.tipo,
        ...cambios,
      }),
    );

  const guardarBorrador = async () => {
    if (!borrador || !borrador.etiqueta.trim()) return;
    const ok = await con(
      () =>
        contratacionService.guardarCampoContratoPasado({
          ...(borrador.codigo ? { codigo: borrador.codigo } : {}),
          etiqueta: borrador.etiqueta.trim(),
          ayuda: borrador.ayuda.trim(),
          tipo: borrador.tipo,
          obligatorio: borrador.obligatorio,
          enModificacion: borrador.enModificacion,
          enLiquidacion: borrador.enLiquidacion,
        } as any),
      borrador.codigo ? 'Cambios guardados' : 'Se pedirá desde ahora',
    );
    if (ok) setBorrador(null);
  };

  const agregarDocumento = async () => {
    if (!nuevoDocEn || !nuevoDoc.nombre.trim()) return;
    const ok = await con(
      () =>
        contratacionService.crearDocumentoRequerido({
          numeral: nuevoDocEn,
          nombre: nuevoDoc.nombre.trim(),
          descripcion: nuevoDoc.descripcion.trim() || null,
          obligatorio: nuevoDoc.obligatorio,
          contratoPasado: 'PASADO',
          ...(nuevoDocEn === '10.2' ? { tramiteLiquidacion: nuevoDoc.clase || null } : {}),
        }),
      'Se pedirá en los contratos pasados que se radiquen desde ahora',
    );
    if (ok) {
      setNuevoDocEn(null);
      setNuevoDoc({ nombre: '', descripcion: '', obligatorio: true, clase: '' });
    }
  };

  if (cargando) return <p className="text-[11.5px] text-slate-400 m-0">Cargando…</p>;
  if (error) {
    return (
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
        <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
        <p className="text-xs text-red-800 m-0">{error}</p>
      </div>
    );
  }

  const formularioCampo = borrador && (
    <div className="rounded-lg border border-gray-200 bg-slate-50 px-3.5 py-3 space-y-2.5">
      <p className="text-[12.5px] font-bold text-slate-800 m-0">{borrador.codigo ? `Editar «${borrador.etiqueta}»` : 'Nuevo dato'}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="cp-etiqueta" className="block text-xs font-bold text-gray-600 mb-1.5">
            Qué se pregunta <span className="text-red-600">*</span>
          </label>
          <input
            id="cp-etiqueta"
            className={campo}
            value={borrador.etiqueta}
            onChange={(e) => setBorrador((b) => b && { ...b, etiqueta: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cp-tipo" className="block text-xs font-bold text-gray-600 mb-1.5">
            Tipo de respuesta
          </label>
          <select
            id="cp-tipo"
            className={campo}
            value={borrador.tipo}
            onChange={(e) => setBorrador((b) => b && { ...b, tipo: e.target.value as TipoCampoContratoPasado })}
          >
            {TIPOS.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="cp-ayuda" className="block text-xs font-bold text-gray-600 mb-1.5">
            Ayuda (opcional)
          </label>
          <input
            id="cp-ayuda"
            className={campo}
            value={borrador.ayuda}
            onChange={(e) => setBorrador((b) => b && { ...b, ayuda: e.target.value })}
          />
        </div>
      </div>
      <div className="flex gap-4 flex-wrap">
        {([
          ['obligatorio', 'Obligatorio'],
          ['enModificacion', 'Se pide en modificaciones'],
          ['enLiquidacion', 'Se pide en liquidaciones y cierres'],
        ] as const).map(([clave, texto]) => (
          <label key={clave} className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              className={casilla}
              checked={borrador[clave]}
              onChange={(e) => setBorrador((b) => b && { ...b, [clave]: e.target.checked })}
            />
            <span className="text-[11.5px] text-slate-700">{texto}</span>
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <ConFaltantes falta={faltantes([!!borrador.etiqueta.trim(), 'Escribir la etiqueta del campo'], [borrador.enModificacion || borrador.enLiquidacion, 'Marcar si se pide en modificación, en liquidación o en ambas'])}>
          <button
            type="button"
            className={botonPrimario}
            disabled={guardando || !borrador.etiqueta.trim() || (!borrador.enModificacion && !borrador.enLiquidacion)}
            onClick={guardarBorrador}
          >
            <Check className="w-3.5 h-3.5" /> Guardar
          </button>
        </ConFaltantes>
        <button type="button" className={botonCancelar} onClick={() => setBorrador(null)}>
          <X className="w-3.5 h-3.5" /> Cancelar
        </button>
      </div>
    </div>
  );

  const bloqueDocumentos = (numeral: Numeral, titulo: string) => {
    const lista = [...docs[numeral]].sort((a, b) => {
      const peso = (d: DocumentoRequeridoConfig) => (d.contratoPasado === 'PLATAFORMA' ? 1 : 0) + (d.activo ? 0 : 2);
      return peso(a) - peso(b) || a.orden - b.orden;
    });
    return (
      <div className="space-y-2">
        <p className="text-[12px] font-extrabold text-slate-700 m-0">{titulo}</p>
        {lista.map((d) => {
          const alcance = d.contratoPasado ?? 'AMBOS';
          const seLePide = d.activo && alcance !== 'PLATAFORMA';
          return (
            <div key={d.id} className={`flex items-center gap-2 flex-wrap ${seLePide ? '' : 'opacity-60'}`}>
              <FileText className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              <span className="text-[11.5px] text-slate-800 font-semibold">{d.nombre}</span>
              {numeral === '10.2' && d.tramiteLiquidacion && (
                <span className="text-[10px] font-bold text-slate-500">solo {NOMBRE_CLASE[d.tramiteLiquidacion]}</span>
              )}
              {numeral === '9.5' && (d.tiposModificacion ?? []).length > 0 && (
                <span className="text-[10px] font-bold text-slate-500">solo {(d.tiposModificacion ?? []).join(', ').toLowerCase()}</span>
              )}
              {d.activo && (
                <span className={`text-[10px] font-bold ${d.obligatorio ? 'text-red-700' : 'text-slate-500'}`}>
                  {d.obligatorio ? 'obligatorio' : 'opcional'}
                </span>
              )}
              {!d.activo && <span className="text-[10px] font-bold text-slate-500">ya no se pide</span>}
              <select
                aria-label={`A qué contratos se pide ${d.nombre}`}
                className="ml-auto px-2 py-1 text-[11px] rounded-md border border-gray-300 bg-white"
                value={alcance}
                disabled={guardando || !d.activo}
                onChange={(e) =>
                  con(() =>
                    contratacionService.actualizarDocumentoRequerido(d.id, {
                      contratoPasado: e.target.value as AlcanceContratoPasado,
                    }),
                  )
                }
              >
                {ALCANCES.map((a) => (
                  <option key={a.valor} value={a.valor}>
                    {a.nombre}
                  </option>
                ))}
              </select>
              {d.activo && (
                <button
                  type="button"
                  disabled={guardando}
                  className={botonEnlace}
                  onClick={() => con(() => contratacionService.actualizarDocumentoRequerido(d.id, { obligatorio: !d.obligatorio }))}
                >
                  {d.obligatorio ? 'Volver opcional' : 'Volver obligatorio'}
                </button>
              )}
            </div>
          );
        })}
        {nuevoDocEn === numeral ? (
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
            {numeral === '10.2' && (
              <select
                aria-label="A qué trámite se pide"
                className={campo}
                value={nuevoDoc.clase}
                onChange={(e) => setNuevoDoc((n) => ({ ...n, clase: e.target.value as '' | 'LIQUIDACION' | 'CIERRE' }))}
              >
                <option value="">A la liquidación y al cierre</option>
                <option value="LIQUIDACION">Solo a la liquidación</option>
                <option value="CIERRE">Solo al cierre (PSPAG)</option>
              </select>
            )}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={nuevoDoc.obligatorio}
                onChange={(e) => setNuevoDoc((n) => ({ ...n, obligatorio: e.target.checked }))}
                className={casilla}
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
          <button type="button" className={botonEnlace} onClick={() => setNuevoDocEn(numeral)}>
            <Plus className="w-3.5 h-3.5" /> Pedir un documento solo a contratos pasados
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-[12px] text-slate-600 m-0 leading-relaxed">
        Un contrato pasado es uno firmado antes de la plataforma. Su modificación y su liquidación se radican como
        notificación: le llegan a Contratación, que las da por recibidas y las tramita por fuera. Su cierre (PSPAG) lleva
        el flujo completo hasta la evidencia en SECOP II. Cualquiera se puede rechazar como proceso no válido. Aquí se
        decide qué datos y qué documentos se piden para radicarlos.
      </p>

      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-[13px] font-extrabold text-slate-800 m-0">Datos del contrato</h3>
          {!borrador && (
            <button type="button" className={`${botonEnlace} ml-auto`} onClick={() => setBorrador(CAMPO_VACIO)}>
              <Plus className="w-3.5 h-3.5" /> Pedir otro dato
            </button>
          )}
        </div>
        {borrador && !borrador.codigo && formularioCampo}
        <div className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
          <table className="w-full text-[11.5px]">
            <thead>
              <tr className="text-left text-slate-500 border-b border-gray-200">
                <th className="px-3 py-2 font-bold">Dato</th>
                <th className="px-3 py-2 font-bold">Tipo</th>
                <th className="px-3 py-2 font-bold text-center">Obligatorio</th>
                <th className="px-3 py-2 font-bold text-center">Modificaciones</th>
                <th className="px-3 py-2 font-bold text-center">Liquidaciones</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {campos.map((c) => (
                <React.Fragment key={c.codigo}>
                  <tr className={`border-b border-gray-100 ${c.activo ? '' : 'opacity-60'}`}>
                    <td className="px-3 py-2">
                      <span className="font-semibold text-slate-800">{c.etiqueta}</span>
                      {!c.activo && <span className="ml-2 text-[10px] font-bold text-slate-500">ya no se pide</span>}
                      {c.ayuda && <span className="block text-[10.5px] text-slate-500">{c.ayuda}</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{TIPOS.find((t) => t.valor === c.tipo)?.nombre ?? c.tipo}</td>
                    {(['obligatorio', 'enModificacion', 'enLiquidacion'] as const).map((clave) => (
                      <td key={clave} className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${c.etiqueta}: ${clave}`}
                          className={casilla}
                          checked={c[clave]}
                          disabled={
                            guardando ||
                            !c.activo ||
                            (clave === 'enModificacion' && c[clave] && !c.enLiquidacion) ||
                            (clave === 'enLiquidacion' && c[clave] && !c.enModificacion)
                          }
                          onChange={(e) => guardarCampo(c, { [clave]: e.target.checked })}
                        />
                      </td>
                    ))}
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      <button
                        type="button"
                        className={botonEnlace}
                        disabled={guardando}
                        onClick={() =>
                          setBorrador({
                            codigo: c.codigo,
                            etiqueta: c.etiqueta,
                            ayuda: c.ayuda ?? '',
                            tipo: c.tipo,
                            obligatorio: c.obligatorio,
                            enModificacion: c.enModificacion,
                            enLiquidacion: c.enLiquidacion,
                          })
                        }
                      >
                        <Pencil className="w-3 h-3" /> Editar
                      </button>
                      <button
                        type="button"
                        className={`${botonEnlace} ml-3`}
                        disabled={guardando}
                        onClick={() => guardarCampo(c, { activo: !c.activo })}
                      >
                        {c.activo ? 'Dejar de pedir' : 'Volver a pedir'}
                      </button>
                    </td>
                  </tr>
                  {borrador?.codigo === c.codigo && (
                    <tr>
                      <td colSpan={6} className="px-3 py-2">
                        {formularioCampo}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-[13px] font-extrabold text-slate-800 m-0">Documentos</h3>
        <p className="text-[11.5px] text-slate-500 m-0">
          Son los mismos catálogos de Modificaciones (9.5) y de la liquidación (10.2). Cada documento dice a qué contratos se
          pide; los atenuados no se le piden a un contrato pasado.
        </p>
        {bloqueDocumentos('9.5', 'Modificaciones')}
        {bloqueDocumentos('10.2', 'Liquidación y cierre')}
      </section>
    </div>
  );
}
