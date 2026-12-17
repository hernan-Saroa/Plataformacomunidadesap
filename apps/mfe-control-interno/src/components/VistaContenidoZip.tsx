import { Download, FileArchive, FileText, Folder } from 'lucide-react';
import { tamanoLegible, type ContenidoZip } from './utils/contenidoZip';

/** Cuántas filas se pintan: un .zip con miles de archivos no debe trabar el navegador. */
const MAXIMO_FILAS = 1000;

const fechaCorta = (f: Date | null) =>
  f ? f.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

/** Lista de los archivos que trae un .zip (vista previa de Documentos de trabajo, EFDS-2508). */
export function VistaContenidoZip({ contenido, onDescargar }: { contenido: ContenidoZip; onDescargar: () => void }) {
  const { archivos, totalBytes } = contenido;
  const visibles = archivos.slice(0, MAXIMO_FILAS);

  return (
    <div className="w-full h-full flex-1 flex flex-col overflow-hidden" data-testid="vista-contenido-zip">
      <div className="flex items-center justify-between gap-3 px-3 py-3 border-b border-gray-200">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center shrink-0">
            <FileArchive className="w-5 h-5 text-amber-600" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900">Contenido del archivo comprimido</p>
            <p className="text-xs text-gray-500" data-testid="resumen-zip">
              {archivos.length === 1 ? '1 archivo' : `${archivos.length.toLocaleString('es-CO')} archivos`}
              {totalBytes > 0 && ` · ${tamanoLegible(totalBytes)} sin comprimir`}
              {' · Para abrirlos, descargue el .zip.'}
            </p>
          </div>
        </div>
        <button
          onClick={onDescargar}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-bold transition-colors shrink-0"
        >
          <Download className="w-4 h-4" />
          Descargar .zip
        </button>
      </div>

      {archivos.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-sm text-gray-500 p-8">El archivo comprimido está vacío.</div>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="text-left font-semibold px-3 py-2">Archivo</th>
                <th className="text-right font-semibold px-3 py-2 w-28">Tamaño</th>
                <th className="text-right font-semibold px-3 py-2 w-28">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((a) => (
                <tr key={a.ruta} className="border-t border-gray-100 hover:bg-gray-50" data-testid="fila-archivo-zip">
                  <td className="px-3 py-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-gray-900 font-medium break-all">{a.nombre}</p>
                        {a.carpeta && (
                          <p className="text-xs text-gray-500 flex items-center gap-1 break-all">
                            <Folder className="w-3 h-3 shrink-0" />
                            {a.carpeta}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{tamanoLegible(a.tamano)}</td>
                  <td className="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{fechaCorta(a.fecha)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {archivos.length > MAXIMO_FILAS && (
            <p className="text-xs text-gray-500 text-center py-3">
              Se muestran los primeros {MAXIMO_FILAS.toLocaleString('es-CO')} de {archivos.length.toLocaleString('es-CO')} archivos. Descargue el .zip para ver todos.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
