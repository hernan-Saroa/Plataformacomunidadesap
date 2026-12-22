import React, { useState } from 'react';
import { FileText, Plus, Trash2, X } from 'lucide-react';

import { DocumentoDeLaActividad, VersionSustituida } from '../../types';
import { AccionesArchivo, FilaDocumento, HistorialDeVersiones } from '../shared/ListaDeDocumentos';
import { NombrePersona } from '../shared/NombrePersona';
import { DocumentoVisible } from '../shared/VisorDocumento';
import { ElegirSoportes } from '../shared/ElegirSoportes';
import { Boton, campo } from '../shared/PiezasPanel';
import { DocumentoDeTramite } from './PiezasDeCadena';

/** Lo que un trámite pide para radicar, en lo que comparten la modificación y la liquidación. */
export interface RequisitoDeTramite {
  id: string;
  nombre: string;
  descripcion?: string | null;
  obligatorio: boolean;
}

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-CO');

/**
 * Las versiones que se reemplazaron, la más reciente primero (MEJ-010 de QA,
 * 04/12). Cada una se sustituyó cuando se cargó la siguiente.
 */
function sustituidas(versiones: DocumentoDeTramite[]): VersionSustituida[] {
  const orden = [...versiones].sort((a, b) => b.version - a.version);
  return orden
    .filter((v) => !v.vigente)
    .map((v) => {
      const siguiente = orden.find((o) => o.version === v.version + 1);
      return {
        id: v.id,
        documentoId: v.id,
        nombre: v.archivoNombreOriginal ?? v.nombre,
        descargaUrl: v.archivoUrl,
        mimeType: v.mimeType ?? null,
        subidoPor: v.subidoPor,
        cargadoAt: v.createdAt,
        sustituidoAt: siguiente?.createdAt ?? v.createdAt,
        sustituidoPor: siguiente?.subidoPor ?? null,
      };
    });
}

/** Un requisito del trámite con la forma de una fila de la lista de chequeo del proceso. */
function comoFila(r: RequisitoDeTramite, documentos: DocumentoDeTramite[]): DocumentoDeLaActividad {
  const versiones = documentos.filter((d) => d.clase === 'REQUISITO' && d.requisitoId === r.id);
  const vigente = versiones.find((d) => d.vigente) ?? null;
  return {
    requisitoId: r.id,
    codigo: r.id,
    nombre: r.nombre,
    descripcion: r.descripcion ?? null,
    obligatorio: r.obligatorio,
    informativo: false,
    confirmado: true,
    estado: vigente ? 'CARGADO' : 'PENDIENTE',
    plantilla: null,
    cargado: vigente
      ? {
          id: vigente.id,
          documentoId: vigente.id,
          nombre: vigente.archivoNombreOriginal ?? vigente.nombre,
          descargaUrl: vigente.archivoUrl,
          mimeType: vigente.mimeType ?? null,
          subidoPor: vigente.subidoPor,
          cargadoAt: vigente.createdAt,
        }
      : null,
    anteriores: sustituidas(versiones),
  };
}

/**
 * Los documentos de una modificación o de una liquidación, con el formato de
 * la lista de chequeo de las actividades: cada requisito es una fila con su
 * archivo, ver y descargar, «Cargar documento» o «Reemplazar archivo» —que
 * suben de una vez, sin un segundo botón (MEJ-008 de QA, 04/12)— y el
 * historial de las versiones reemplazadas.
 *
 * Debajo, lo que produce el trámite (minuta, acta, firmada, evidencia): la
 * versión vigente arriba y las anteriores en su historial, la más reciente
 * primero (MEJ-010).
 */
export function DocumentosDelTramite({
  requisitos,
  documentos,
  nombresDeClase,
  puedeCargar,
  onSubir,
  onVer,
  adicionales,
}: {
  requisitos: RequisitoDeTramite[];
  documentos: DocumentoDeTramite[];
  /** Cómo se llama lo que produce el trámite, por clase (MINUTA, ACTA…). */
  nombresDeClase: Record<string, string>;
  puedeCargar: boolean;
  onSubir: (requisitoId: string, archivo: File) => Promise<unknown>;
  onVer: (d: DocumentoVisible) => void;
  /**
   * Los documentos adicionales, los que ninguna fila pide (MEJ-006 de QA,
   * 04/12): como «Adjuntar otros documentos» en las actividades. Sin esto el
   * trámite no los ofrece.
   */
  adicionales?: {
    puede: boolean;
    /** La descripción (BUG-018), opcional, es el nombre de los adicionales en el trámite. */
    onAdjuntar: (archivos: File[], descripcion?: string) => Promise<unknown>;
    onRetirar: (documentoId: string) => Promise<unknown>;
  };
}) {
  const [subiendo, setSubiendo] = useState<string | null>(null);
  /** El formulario de los adicionales: qué son y los archivos (BUG-018 de QA, lote 7). */
  const [nuevo, setNuevo] = useState<{ descripcion: string; archivos: File[] } | null>(null);
  const adjuntar = async () => {
    if (!nuevo?.archivos.length) return;
    setSubiendo('adicional');
    try {
      // false: falló y quien adjunta ya lo avisó; el formulario queda para reintentar.
      if ((await adicionales!.onAdjuntar(nuevo.archivos, nuevo.descripcion.trim() || undefined)) !== false) setNuevo(null);
    } finally {
      setSubiendo(null);
    }
  };
  const retirar = async (documentoId: string) => {
    setSubiendo(documentoId);
    try {
      await adicionales!.onRetirar(documentoId);
    } finally {
      setSubiendo(null);
    }
  };
  const subir = async (requisitoId: string, archivo: File) => {
    setSubiendo(requisitoId);
    try {
      await onSubir(requisitoId, archivo);
    } finally {
      setSubiendo(null);
    }
  };

  const producidos = documentos.filter((d) => !['REQUISITO', 'SOPORTE', 'OTRO'].includes(d.clase));
  const otros = documentos.filter((d) => d.clase === 'OTRO' && d.vigente);
  const clases = [...new Set(producidos.map((d) => d.clase))];

  return (
    <div className="space-y-2">
      {requisitos.map((r) => (
        <FilaDocumento
          key={r.id}
          documento={comoFila(r, documentos)}
          ocupada={subiendo === r.id}
          puedeTocar={puedeCargar && (subiendo === null || subiendo === r.id)}
          sinPermiso={false}
          motivo={null}
          onCargar={(archivo) => subir(r.id, archivo)}
          onSustituir={(archivo) => subir(r.id, archivo)}
          onVer={onVer}
        />
      ))}

      {clases.map((clase) => {
        const versiones = producidos.filter((d) => d.clase === clase);
        const actual = [...versiones].sort((a, b) => b.version - a.version)[0];
        const anteriores = sustituidas(versiones);
        return (
          <div key={clase} className="rounded-lg border border-gray-200 bg-white px-3.5 py-3">
            <div className="flex items-start gap-2.5">
              <FileText className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-[12.5px] font-bold text-slate-800 m-0 leading-snug">{nombresDeClase[clase] ?? actual.nombre}</p>
                  {actual.version > 1 && (
                    <span className="text-[10.5px] font-bold rounded-md px-1.5 py-0.5 bg-slate-50 text-slate-500">
                      Versión {actual.version}
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] text-slate-600 m-0 mt-1 leading-relaxed break-words">
                  {actual.archivoNombreOriginal ?? actual.nombre}
                  {actual.subidoPor ? <> · <NombrePersona correo={actual.subidoPor} /></> : null}
                  {` · ${dia(actual.createdAt)}`}
                </p>
              </div>
              <AccionesArchivo
                nombre={actual.archivoNombreOriginal ?? actual.nombre}
                descargaUrl={actual.archivoUrl}
                mimeType={actual.mimeType}
                detalle={actual.subidoPor ?? undefined}
                onVer={onVer}
              />
            </div>
            {anteriores.length > 0 && <HistorialDeVersiones versiones={anteriores} onVer={onVer} />}
          </div>
        );
      })}

      {otros.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-bold text-slate-500 m-0">Otros documentos adjuntos</p>
          {otros.map((d) => (
            <div key={d.id} className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-2">
              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-semibold text-slate-800 m-0 truncate">{d.nombre || d.archivoNombreOriginal}</p>
                <p className="text-[10.5px] text-slate-500 m-0 tabular-nums">
                  {d.archivoNombreOriginal && d.archivoNombreOriginal !== d.nombre ? `${d.archivoNombreOriginal} · ` : ''}
                  {dia(d.createdAt)}
                  {d.subidoPor ? <> · <NombrePersona correo={d.subidoPor} /></> : null}
                </p>
              </div>
              <AccionesArchivo
                nombre={d.archivoNombreOriginal ?? d.nombre}
                descargaUrl={d.archivoUrl}
                mimeType={d.mimeType}
                detalle={d.subidoPor ?? undefined}
                onVer={onVer}
              />
              {adicionales?.puede && d.retirable && (
                <button
                  type="button"
                  disabled={subiendo !== null}
                  onClick={() => retirar(d.id)}
                  title="Retirar del expediente"
                  className="shrink-0 p-1 rounded-md text-slate-400 hover:text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {adicionales?.puede &&
        (nuevo ? (
          <div className="rounded-lg border border-gray-200 bg-slate-50 px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-gray-700 m-0">Documentos adicionales</p>
              <button
                type="button"
                title="Cancelar"
                disabled={subiendo !== null}
                onClick={() => setNuevo(null)}
                className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div>
              <label htmlFor="tramite-adicional-descripcion" className="block text-xs text-gray-600 mb-1">
                Qué son (opcional)
              </label>
              <input
                id="tramite-adicional-descripcion"
                className={campo}
                maxLength={200}
                placeholder="Ej.: Concepto financiero"
                value={nuevo.descripcion}
                onChange={(e) => setNuevo({ ...nuevo, descripcion: e.target.value })}
              />
            </div>
            <ElegirSoportes
              archivos={nuevo.archivos}
              onCambio={(archivos) => setNuevo({ ...nuevo, archivos })}
              etiqueta="Elegir los archivos"
              nombreAccesible="Documentos adicionales"
            />
            <Boton
              icono={<Plus className="w-3.5 h-3.5" />}
              disabled={subiendo !== null || nuevo.archivos.length === 0}
              onClick={adjuntar}
            >
              {subiendo === 'adicional' ? 'Cargando…' : 'Adjuntar'}
            </Boton>
          </div>
        ) : (
          <div className="pt-0.5">
            <button
              type="button"
              disabled={subiendo !== null}
              onClick={() => setNuevo({ descripcion: '', archivos: [] })}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#003DA5] transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Añadir documentos adicionales
            </button>
          </div>
        ))}
    </div>
  );
}
