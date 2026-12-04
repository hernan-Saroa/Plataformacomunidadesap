import React, { useState } from 'react';
import { FileText } from 'lucide-react';

import { DocumentoDeLaActividad, VersionSustituida } from '../../types';
import { AccionesArchivo, FilaDocumento, HistorialDeVersiones } from '../shared/ListaDeDocumentos';
import { NombrePersona } from '../shared/NombrePersona';
import { DocumentoVisible } from '../shared/VisorDocumento';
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
}: {
  requisitos: RequisitoDeTramite[];
  documentos: DocumentoDeTramite[];
  /** Cómo se llama lo que produce el trámite, por clase (MINUTA, ACTA…). */
  nombresDeClase: Record<string, string>;
  puedeCargar: boolean;
  onSubir: (requisitoId: string, archivo: File) => Promise<unknown>;
  onVer: (d: DocumentoVisible) => void;
}) {
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const subir = async (requisitoId: string, archivo: File) => {
    setSubiendo(requisitoId);
    try {
      await onSubir(requisitoId, archivo);
    } finally {
      setSubiendo(null);
    }
  };

  const producidos = documentos.filter((d) => d.clase !== 'REQUISITO' && d.clase !== 'SOPORTE');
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
    </div>
  );
}
