import React, { useRef, useState } from 'react';
import { Download, Eye, FilePlus2, FileUp, History, X } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  DocumentoDelEstudioEnElPliego,
  EstadoSegundaSesion,
  VersionEnElPliego,
} from '../../types';
import { ARCHIVOS_ACEPTADOS, Boton, BotonSecundario } from '../shared/PiezasPanel';
import { momento } from '../shared/fechas';
import { useDialogo } from '../shared/useDialogo';
import { DocumentoVisible, sePuedeVer } from '../shared/VisorDocumento';

interface Props {
  procesoId: string;
  documentos: DocumentoDelEstudioEnElPliego[];
  puedeAjustar: boolean;
  onEstado: (estado: EstadoSegundaSesion) => void;
  onVer: (documento: DocumentoVisible) => void;
}

/**
 * Los documentos del estudio previo en el pliego definitivo (AJU-007 de QA).
 *
 * Cada documento cargado en la 3.1 se incorpora tal cual —el mismo archivo, sin
 * copiarlo— o con una versión nueva enlazada al original, que dice qué cambió.
 * La 3.1 aprobada no se toca, y lo que el pliego llevó antes queda en el
 * historial.
 */
export function DocumentosDelEstudioEnElPliego({
  procesoId,
  documentos,
  puedeAjustar,
  onEstado,
  onVer,
}: Props) {
  const dialogo = useDialogo();
  const [trabajando, setTrabajando] = useState(false);

  const hacer = async (accion: () => Promise<EstadoSegundaSesion>, exito: string) => {
    setTrabajando(true);
    try {
      onEstado(await accion());
      toast.success(exito);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setTrabajando(false);
    }
  };

  const subirVersion = async (documento: DocumentoDelEstudioEnElPliego, archivo: File) => {
    const observacion = await dialogo.pedirMotivo({
      titulo: `Versión nueva de ${documento.nombre}`,
      descripcion: `«${archivo.name}» queda enlazado al documento del estudio previo, que no cambia. ${
        documento.vigente ? 'Lo que el pliego llevaba hasta ahora pasa al historial.' : ''
      }`,
      etiqueta: 'Qué cambió en esta versión',
      placeholder: 'Ej.: se ajustaron las especificaciones técnicas por la observación 3',
      ayuda: 'Queda en el historial del documento, con tu nombre y la fecha.',
      confirmar: 'Cargar la versión',
    });
    if (observacion === null) return;
    hacer(
      () => contratacionService.versionDelEstudioPrevio(procesoId, documento.codigo, archivo, observacion),
      `Versión nueva de ${documento.nombre} cargada`,
    );
  };

  const quitar = async (documento: DocumentoDelEstudioEnElPliego) => {
    const seguro = await dialogo.confirmar({
      titulo: `Quitar ${documento.nombre} del pliego definitivo`,
      descripcion:
        'Deja de ir en el pliego definitivo. No se borra nada: queda en el historial, y el documento del estudio previo sigue donde estaba.',
      confirmar: 'Quitar del pliego',
      tono: 'peligro',
    });
    if (!seguro) return;
    hacer(
      () => contratacionService.quitarDelEstudioPrevio(procesoId, documento.codigo),
      `${documento.nombre} ya no va en el pliego definitivo`,
    );
  };

  const incorporados = documentos.filter((d) => d.incorporado).length;

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-bold text-gray-600 m-0">Documentos del estudio previo</p>
      <p className="text-xs text-slate-500 m-0">
        {documentos.length === 0
          ? 'El estudio previo no tiene documentos cargados.'
          : `Incorpora tal cual los que siguen igual o carga una versión nueva de los que cambian. El estudio previo aprobado no se modifica. ${incorporados} de ${documentos.length} van en el pliego definitivo.`}
      </p>
      {documentos.length > 0 && (
        <ul className="list-none p-0 m-0 rounded-lg border border-gray-200 divide-y divide-gray-100">
          {documentos.map((d) => (
            <FilaDelEstudio
              key={d.codigo}
              documento={d}
              puedeAjustar={puedeAjustar}
              trabajando={trabajando}
              onVer={onVer}
              onIncorporar={() =>
                hacer(
                  () => contratacionService.incorporarDelEstudioPrevio(procesoId, d.codigo),
                  `${d.nombre} incorporado al pliego definitivo`,
                )
              }
              onVersion={(archivo) => subirVersion(d, archivo)}
              onQuitar={() => quitar(d)}
            />
          ))}
        </ul>
      )}
      {dialogo.elemento}
    </div>
  );
}

function FilaDelEstudio({
  documento,
  puedeAjustar,
  trabajando,
  onVer,
  onIncorporar,
  onVersion,
  onQuitar,
}: {
  documento: DocumentoDelEstudioEnElPliego;
  puedeAjustar: boolean;
  trabajando: boolean;
  onVer: (d: DocumentoVisible) => void;
  onIncorporar: () => void;
  onVersion: (archivo: File) => void;
  onQuitar: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [historial, setHistorial] = useState(false);
  const { vigente, original } = documento;

  const situacion = !vigente
    ? { texto: 'No va en el pliego definitivo', clase: 'bg-slate-100 text-slate-600' }
    : vigente.nuevaVersion
      ? { texto: 'Versión nueva para el pliego', clase: 'bg-blue-50 text-[#003DA5]' }
      : { texto: 'Se incorpora tal cual', clase: 'bg-emerald-50 text-emerald-800' };

  return (
    <li className="px-3.5 py-2.5 space-y-1">
      <div className="flex items-start gap-2 flex-wrap">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-slate-800 m-0 break-words">{documento.nombre}</p>
          <p className="text-xs text-slate-500 m-0 break-words flex items-center gap-1 flex-wrap">
            Estudio previo: {original.nombre} · {momento(original.cargadoAt)}
            {original.subidoPor ? ` · ${original.subidoPor}` : ''}
            <Enlaces nombre={original.nombre} descargaUrl={original.descargaUrl} mimeType={original.mimeType} onVer={onVer} />
          </p>
          <span className={`inline-block mt-1 text-xs font-bold rounded px-1.5 py-0.5 ${situacion.clase}`}>
            {situacion.texto}
          </span>
          {vigente?.nuevaVersion && (
            <div className="mt-1 text-xs text-slate-600 space-y-0.5">
              <p className="m-0 break-words flex items-center gap-1 flex-wrap">
                {vigente.nombre} · {momento(vigente.registradoAt)}
                {vigente.registradoPor ? ` · ${vigente.registradoPor}` : ''}
                <Enlaces nombre={vigente.nombre} descargaUrl={vigente.descargaUrl} mimeType={vigente.mimeType} onVer={onVer} />
              </p>
              {vigente.observacion && <p className="m-0 break-words">Qué cambió: «{vigente.observacion}»</p>}
            </div>
          )}
        </div>

        {puedeAjustar && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {!vigente && (
              <BotonSecundario
                icono={<FilePlus2 className="w-3.5 h-3.5" />}
                disabled={trabajando}
                onClick={onIncorporar}
              >
                Incorporar tal cual
              </BotonSecundario>
            )}
            <input
              ref={input}
              type="file"
              className="hidden"
              accept={ARCHIVOS_ACEPTADOS}
              aria-label={`Versión nueva de ${documento.nombre}`}
              onChange={(e) => {
                const elegido = e.target.files?.[0];
                e.target.value = '';
                if (elegido) onVersion(elegido);
              }}
            />
            <Boton
              icono={<FileUp className="w-3.5 h-3.5" />}
              disabled={trabajando}
              onClick={() => input.current?.click()}
            >
              Nueva versión
            </Boton>
            {vigente && (
              <BotonSecundario icono={<X className="w-3.5 h-3.5" />} disabled={trabajando} onClick={onQuitar}>
                Quitar
              </BotonSecundario>
            )}
          </div>
        )}
      </div>

      {documento.historial.length > 0 && (
        <button
          type="button"
          onClick={() => setHistorial((h) => !h)}
          className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-700"
        >
          <History className="w-3 h-3" aria-hidden="true" />
          {historial ? 'Ocultar' : 'Ver'} el historial ({documento.historial.length})
        </button>
      )}
      {historial && (
        <ul className="list-none p-0 m-0 pl-4 space-y-0.5">
          {documento.historial.map((v) => (
            <LineaHistorial key={v.id} version={v} />
          ))}
        </ul>
      )}
    </li>
  );
}

function LineaHistorial({ version }: { version: VersionEnElPliego }) {
  return (
    <li className="text-xs text-slate-500 break-words">
      {version.nuevaVersion ? 'Versión nueva ' : 'Incorporado tal cual '}
      {version.descargaUrl ? (
        <a
          href={contratacionService.urlDescarga(version.descargaUrl)}
          target="_blank"
          rel="noreferrer"
          className="text-[#003DA5] hover:underline"
        >
          {version.nombre}
        </a>
      ) : (
        version.nombre
      )}{' '}
      · {momento(version.registradoAt)}
      {version.registradoPor ? ` por ${version.registradoPor}` : ''}
      {version.retiradoAt ? ` · retirada ${momento(version.retiradoAt)}` : ''}
      {version.retiradoPor ? ` por ${version.retiradoPor}` : ''}
      {version.observacion ? ` — «${version.observacion}»` : ''}
    </li>
  );
}

function Enlaces({
  nombre,
  descargaUrl,
  mimeType,
  onVer,
}: {
  nombre: string;
  descargaUrl: string | null;
  mimeType: string | null;
  onVer: (d: DocumentoVisible) => void;
}) {
  if (!descargaUrl) return null;
  return (
    <>
      {sePuedeVer(mimeType, nombre) && (
        <button
          type="button"
          onClick={() => onVer({ nombre, descargaUrl, mimeType })}
          title={`Ver ${nombre}`}
          className="p-0.5 rounded text-[#003DA5] hover:bg-slate-50"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
      <a
        href={contratacionService.urlDescarga(descargaUrl)}
        target="_blank"
        rel="noreferrer"
        title={`Descargar ${nombre}`}
        className="p-0.5 rounded text-[#003DA5] hover:bg-slate-50"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
      </a>
    </>
  );
}
