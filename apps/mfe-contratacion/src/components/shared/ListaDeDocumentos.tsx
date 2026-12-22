import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  FolderOpen,
  History,
  Info,
  MessageSquareWarning,
  Paperclip,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  DocumentoCargado,
  DocumentoDeLaActividad,
  EstadoDocumentosActividad,
  SoporteDelRevisor,
  VersionSustituida,
} from '../../types';
import { DocumentoVisible, VisorDocumento, sePuedeVer } from './VisorDocumento';
import { useSoloLectura } from './SoloLectura';
import { NombrePersona } from './NombrePersona';
import { DescargarTodoZip } from './DescargarTodoZip';

/** Un bloque de la lista: los documentos de una categoría, o todos si no hay. */
export interface GrupoDeDocumentos {
  /** «1. ANTECEDENTES»; null si la lista no se agrupa. */
  titulo: string | null;
  documentos: DocumentoDeLaActividad[];
}

/**
 * Los documentos bajo su categoría (MEJ-018 de QA, lote 7), en el orden de
 * las carpetas del .ZIP y conservando el de la lista dentro de cada una. Lo
 * que no tiene categoría va al final, en «Sin categoría». Si ninguno tiene
 * categoría la lista no se parte: un solo grupo sin título.
 */
export function agruparPorCategoria(documentos: DocumentoDeLaActividad[]): GrupoDeDocumentos[] {
  if (!documentos.some((d) => d.categoria)) return [{ titulo: null, documentos }];
  const grupos = new Map<string, { orden: number; documentos: DocumentoDeLaActividad[] }>();
  for (const d of documentos) {
    const titulo = d.categoria ? `${d.categoria.orden}. ${d.categoria.nombre}` : 'Sin categoría';
    const orden = d.categoria ? d.categoria.orden : Number.MAX_SAFE_INTEGER;
    if (!grupos.has(titulo)) grupos.set(titulo, { orden, documentos: [] });
    grupos.get(titulo)!.documentos.push(d);
  }
  return [...grupos.entries()]
    .sort(([a, x], [b, y]) => x.orden - y.orden || a.localeCompare(b, 'es', { numeric: true }))
    .map(([titulo, g]) => ({ titulo, documentos: g.documentos }));
}

interface Props {
  procesoId: string;
  numeral: string;
  /** Cambia cuando la actividad guarda algo, para volver a leer. */
  recargarToken?: number;
  onCambio?: () => void;
  /**
   * Cuántos obligatorios siguen sin cargar, para quien monte la lista.
   *
   * Lo necesitan las decisiones que viven fuera —aprobar, enviar el estudio
   * previo—: sin el dato, el botón quedaba activo aunque aquí dijera
   * «Falta 1 de 3».
   */
  onFaltantes?: (faltan: number) => void;
  /**
   * Por qué, aunque quien mira tenga permiso, la lista no se puede tocar ahora
   * —el estudio previo está en revisión, por ejemplo—. La lista se sigue
   * mostrando y las plantillas se siguen descargando; lo que se retira son
   * los botones que el servicio rechazaría.
   */
  bloqueo?: string | null;
  /** Encabezado propio, para las actividades que presentan la lista a su modo. */
  titulo?: string;
  /** Una línea bajo el encabezado que explica para qué es la lista. */
  ayuda?: React.ReactNode;
}

const MIME_ACEPTADOS = '.pdf,.doc,.docx,.xls,.xlsx';

const boton =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed';

/**
 * La lista de chequeo de una actividad (EFDS-2066).
 *
 * Cada documento que la actividad pide es una fila con todo lo necesario para
 * resolverla sin salir de ahí: para qué sirve, si es obligatorio, descargar su
 * plantilla, cargar el diligenciado y sustituirlo. Las filas salen del
 * catálogo que Configuración administra, así que la misma pieza sirve para la
 * radicación de la 3.1, los documentos de la 5.1 y cualquier otra actividad
 * sin escribir nada por actividad.
 *
 * Debajo van los anexos que ninguna fila previó. Lo que adjuntó quien
 * devolvió la actividad va aparte y arriba: son sus observaciones, no
 * documentos del gestor, y es lo primero que hay que leer para corregir.
 * Cada fila guarda además las versiones que se sustituyeron.
 *
 * La copia del formulario que la 3.1 sella al enviarse no va aquí: no es un
 * archivo —no se abre ni se descarga— y en la lista se leía como un documento
 * vacío. Su sitio es el expediente, que la muestra con su hash.
 */
export function ListaDeDocumentos({
  procesoId,
  numeral,
  recargarToken,
  onCambio,
  onFaltantes,
  bloqueo = null,
  titulo = 'Documentos de esta actividad',
  ayuda,
}: Props) {
  const [estado, setEstado] = useState<EstadoDocumentosActividad | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [viendo, setViendo] = useState<DocumentoVisible | null>(null);
  const inputAdicional = useRef<HTMLInputElement>(null);
  /**
   * La secuencia todavía no llegó a esta actividad (EFDS-1183). Las filas y
   * las plantillas se siguen ofreciendo —para eso se puede entrar a mirarla—,
   * pero cargar queda fuera.
   */
  const soloLectura = useSoloLectura();

  const leer = useCallback(
    () =>
      contratacionService
        .documentosDeActividad(procesoId, numeral)
        .then(setEstado)
        // Silencioso: un fallo al listarlos no debe tapar la actividad que el
        // gestor está trabajando.
        .catch(() => setEstado(null)),
    [procesoId, numeral],
  );

  useEffect(() => {
    leer();
  }, [leer, recargarToken]);

  useEffect(() => {
    if (!onFaltantes) return;
    onFaltantes(estado?.faltantes.length ?? 0);
  }, [estado, onFaltantes]);

  /** Tras cualquier cambio: releer, avisar hacia arriba y soltar la fila. */
  const tras = async (accion: () => Promise<unknown>, clave: string, exito: string) => {
    setOcupado(clave);
    try {
      await accion();
      toast.success(exito);
      await leer();
      onCambio?.();
    } catch (e: any) {
      toast.error(e.message ?? 'No pudimos completar la acción. Inténtalo de nuevo.');
      // Releer igual: si falló la segunda mitad de una sustitución, la fila
      // tiene que mostrarse pendiente y no con el archivo que ya se anuló.
      await leer();
    } finally {
      setOcupado(null);
    }
  };

  const cargar = (doc: DocumentoDeLaActividad, archivo: File, fechaExpedicion?: string) =>
    tras(
      () => contratacionService.cargarDocumentoDeActividad(procesoId, numeral, archivo, doc.codigo, fechaExpedicion),
      doc.codigo,
      'Documento cargado',
    );

  /** Un opcional que no hace falta, con su porqué (169). */
  const marcarNoAplica = (doc: DocumentoDeLaActividad, justificacion: string) =>
    tras(
      () => contratacionService.marcarNoAplica(procesoId, numeral, doc.codigo, justificacion),
      doc.codigo,
      'Marcado «No aplica»',
    );

  const quitarNoAplica = (doc: DocumentoDeLaActividad) =>
    tras(
      () => contratacionService.quitarNoAplica(procesoId, numeral, doc.codigo),
      doc.codigo,
      'Se quitó el «No aplica»',
    );

  /**
   * Sustituir es anular la entrega vigente y cargar la nueva, en un solo gesto.
   * La anterior no se borra: el expediente la conserva como versión previa.
   */
  const sustituir = (doc: DocumentoDeLaActividad, archivo: File, fechaExpedicion?: string) =>
    tras(
      async () => {
        if (doc.cargado) {
          await contratacionService.anularDocumentoDeActividad(procesoId, numeral, doc.cargado.id);
        }
        await contratacionService.cargarDocumentoDeActividad(
          procesoId,
          numeral,
          archivo,
          doc.codigo,
          fechaExpedicion,
        );
      },
      doc.codigo,
      'Documento reemplazado. La versión anterior se conserva en el expediente.',
    );

  /**
   * Varios anexos de una vez, para lo que no responde a ninguna fila.
   *
   * Las filas son de uno en uno porque cada una es un documento. Los anexos
   * llegan a puñados, así que aquí el selector admite varios y se suben en
   * serie.
   */
  const cargarVarios = async (archivos: File[]) => {
    setOcupado('adicional');
    let subidos = 0;
    try {
      for (const archivo of archivos) {
        await contratacionService.cargarDocumentoDeActividad(procesoId, numeral, archivo);
        subidos += 1;
      }
      toast.success(subidos === 1 ? 'Documento cargado' : `${subidos} documentos cargados`);
    } catch (e: any) {
      toast.error(
        subidos > 0
          ? `${e.message ?? 'No pudimos cargar el documento'}. Se alcanzaron a cargar ${subidos} de ${archivos.length}.`
          : (e.message ?? 'No pudimos cargar el documento. Inténtalo de nuevo.'),
      );
    } finally {
      setOcupado(null);
      if (subidos > 0) {
        await leer();
        onCambio?.();
      }
    }
  };

  const retirar = (documentoId: string) =>
    tras(
      () => contratacionService.retirarDocumentoDeActividad(procesoId, numeral, documentoId),
      documentoId,
      'Documento retirado del expediente',
    );

  const delRevisor = estado?.soportesDelRevisor ?? [];
  const deOtraModalidad = estado?.deOtraModalidad ?? [];
  const motivo = soloLectura || bloqueo;
  const puedeTocar = !!estado?.puedeCargar && !motivo;
  const vacia =
    !!estado &&
    estado.documentos.length === 0 &&
    estado.adicionales.length === 0 &&
    delRevisor.length === 0 &&
    deOtraModalidad.length === 0;

  // Vacía, la lista solo se pinta para quien puede adjuntar: la mayoría de las
  // actividades no piden documentos fijos, pero todas tienen que poder dejar
  // varios soportes en el expediente, como la 5.1. A quien no puede cargar un
  // marco vacío se le leería como algo pendiente.
  if (!estado || (vacia && !puedeTocar)) {
    return null;
  }
  /** Los de consulta van aparte: no se cargan ni cuentan como pendientes. */
  const aEntregar = estado.documentos.filter((d) => !d.informativo);
  const deConsulta = estado.documentos.filter((d) => d.informativo);
  const obligatorios = aEntregar.filter((d) => d.obligatorio);
  /**
   * Lo que traba, por motivo (169). Sin motivo es un servicio anterior a la
   * 169, que solo contaba obligatorios.
   */
  const faltan = estado.faltantes.filter((f) => !f.motivo || f.motivo === 'SIN_CARGAR').length;
  const sinResolver = estado.faltantes.filter((f) => f.motivo === 'SIN_RESOLVER').length;
  const vencidos = estado.faltantes.filter((f) => f.motivo === 'VENCIDO').length;
  /** Alguna fila sale de la lectura del procedimiento y no del formato oficial. */
  const haySupuestos = estado.documentos.some((d) => !d.confirmado);
  const explicacion =
    ayuda ??
    (vacia
      ? 'Esta actividad no pide documentos fijos. Si algún soporte debe quedar en el expediente, adjúntalo aquí; puedes elegir varios a la vez.'
      : undefined);

  return (
    <section
      aria-label={titulo}
      className="rounded-xl border border-gray-200 bg-white px-4 py-3.5 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <ClipboardCheck className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold text-slate-800 m-0">{titulo}</p>
            {explicacion && (
              <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">
                {explicacion}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
        {/* Todo lo cargado, de una vez y por categoría (168, MEJ-014). */}
        {(aEntregar.some((d) => d.cargado) || estado.adicionales.length > 0) && (
          <DescargarTodoZip procesoId={procesoId} numeral={numeral} />
        )}
        {obligatorios.length > 0 && (
          <span
            className={`text-[10.5px] font-bold rounded-md px-1.5 py-0.5 shrink-0 ${
              faltan === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {faltan === 0
              ? 'Obligatorios completos'
              : `${faltan === 1 ? 'Falta' : 'Faltan'} ${faltan} de ${obligatorios.length} obligatorios`}
          </span>
        )}
        {sinResolver > 0 && (
          <span
            className="text-[10.5px] font-bold rounded-md px-1.5 py-0.5 shrink-0 bg-amber-50 text-amber-700"
            title="Cada opcional se carga o se marca «No aplica» con su justificación"
          >
            {sinResolver === 1 ? '1 opcional por resolver' : `${sinResolver} opcionales por resolver`}
          </span>
        )}
        {vencidos > 0 && (
          <span className="text-[10.5px] font-bold rounded-md px-1.5 py-0.5 shrink-0 bg-red-50 text-red-700">
            {vencidos === 1 ? '1 vencido' : `${vencidos} vencidos`}
          </span>
        )}
        </div>
      </div>

      {delRevisor.length > 0 && (
        <ObservacionesDelRevisor soportes={delRevisor} onVer={setViendo} />
      )}

      {deConsulta.length > 0 && <DocumentosDeConsulta documentos={deConsulta} />}

      {agruparPorCategoria(aEntregar).map((grupo) => {
        const filas = grupo.documentos.map((doc) => (
          <FilaDocumento
            key={doc.codigo}
            documento={doc}
            ocupada={ocupado === doc.codigo}
            puedeTocar={puedeTocar}
            sinPermiso={!estado.puedeCargar}
            motivo={motivo}
            onCargar={(archivo, fecha) => cargar(doc, archivo, fecha)}
            onSustituir={(archivo, fecha) => sustituir(doc, archivo, fecha)}
            onNoAplica={(justificacion) => marcarNoAplica(doc, justificacion)}
            onQuitarNoAplica={() => quitarNoAplica(doc)}
            onVer={setViendo}
          />
        ));
        if (!grupo.titulo) return <React.Fragment key="todos">{filas}</React.Fragment>;
        const pendientes = grupo.documentos.filter((d) => d.pendiente).length;
        return (
          <div key={grupo.titulo} role="group" aria-label={grupo.titulo} className="space-y-2">
            <div className="flex items-center gap-1.5 border-b border-gray-100 pb-1 pt-1">
              <FolderOpen className="w-3.5 h-3.5 text-[#003DA5] shrink-0" aria-hidden="true" />
              <p className="text-xs font-bold text-slate-700 m-0">{grupo.titulo}</p>
              <span className="text-xs text-slate-500">
                · {grupo.documentos.length} {grupo.documentos.length === 1 ? 'documento' : 'documentos'}
                {pendientes > 0 && ` · ${pendientes} por resolver`}
              </span>
            </div>
            {filas}
          </div>
        );
      })}

      {estado.adicionales.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-bold text-slate-500 m-0">Otros documentos adjuntos</p>
          {estado.adicionales.map((doc) => (
            <FilaAdicional
              key={doc.id}
              documento={doc}
              ocupada={ocupado === doc.id}
              puedeRetirar={puedeTocar}
              onRetirar={() => retirar(doc.id)}
              onVer={setViendo}
            />
          ))}
        </div>
      )}

      {/* Lo que se cargó para la modalidad anterior. No cuenta ni se retira
          desde aquí: si se vuelve a esa modalidad reaparece en su fila, y
          mientras tanto el área ve qué quedó por fuera de la lista nueva. */}
      {deOtraModalidad.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-bold text-slate-500 m-0">De la modalidad anterior</p>
          <p className="text-[10.5px] text-slate-500 m-0 leading-relaxed">
            La lista de esta modalidad no los pide, así que no cuentan para enviar. Se conservan por
            si se vuelve a la modalidad anterior.
          </p>
          {deOtraModalidad.map((doc) => (
            <FilaAdicional
              key={doc.id}
              documento={doc}
              requisito={doc.requisito}
              ocupada={false}
              puedeRetirar={false}
              onRetirar={() => undefined}
              onVer={setViendo}
            />
          ))}
        </div>
      )}

      {/* Adjuntar algo que ninguna fila pedía, en segundo plano: la lista de
          arriba es lo que hay que resolver. */}
      {puedeTocar && (
        <div className="pt-0.5">
          <input
            ref={inputAdicional}
            type="file"
            multiple
            className="hidden"
            accept={MIME_ACEPTADOS}
            onChange={(e) => {
              const elegidos = Array.from(e.target.files ?? []);
              // Se limpia: si tras un error se elige el mismo archivo, sin esto
              // el onChange no se dispara y la pantalla parecería colgada.
              e.target.value = '';
              if (elegidos.length) cargarVarios(elegidos);
            }}
          />
          <button
            type="button"
            disabled={ocupado === 'adicional'}
            onClick={() => inputAdicional.current?.click()}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-[#003DA5] transition-colors disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {ocupado === 'adicional'
              ? 'Cargando…'
              : vacia
                ? 'Adjuntar documentos'
                : 'Adjuntar otros documentos'}
          </button>
        </div>
      )}

      {/* Se dice, no se esconde: a quien se le exige un documento le
          corresponde saber si se lo exige el formato de la ESAP o la lectura
          que el equipo hizo del procedimiento. Desaparece cuando Contratación
          confirma la fila desde Configuración, sin tocar código. */}
      {haySupuestos && (
        <p className="text-[10.5px] text-amber-700 m-0 flex items-start gap-1.5 leading-relaxed">
          <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-px" aria-hidden="true" />
          Los documentos marcados con ◦ se tomaron del procedimiento y la Dirección de Contratación
          aún debe confirmarlos con el formato oficial.
        </p>
      )}

      <VisorDocumento documento={viendo} onClose={() => setViendo(null)} />
    </section>
  );
}

/**
 * Lo que la actividad ofrece para leer: guías, circulares, modelos.
 *
 * Va antes de lo que se entrega porque suele ser lo que explica cómo
 * hacerlo, y sin estado ni botón de carga: no hay nada que resolver aquí.
 */
function DocumentosDeConsulta({ documentos }: { documentos: DocumentoDeLaActividad[] }) {
  return (
    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-3 space-y-2">
      <p className="text-[11px] font-bold text-sky-900 m-0 flex items-center gap-1.5">
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
        Para consultar
      </p>
      {documentos.map((doc) => (
        <div key={doc.codigo} className="min-w-0">
          <p className="text-[12.5px] font-bold text-slate-800 m-0 leading-snug">{doc.nombre}</p>
          {doc.descripcion && (
            <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">{doc.descripcion}</p>
          )}
          {doc.plantilla?.descargaUrl ? (
            <a
              href={contratacionService.urlDescarga(doc.plantilla.descargaUrl)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-[#003DA5] hover:underline"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Descargar ({doc.plantilla.codigo}, versión {doc.plantilla.version})
            </a>
          ) : (
            <p className="text-[11px] text-amber-700 m-0 mt-1">
              El archivo aún no está disponible. Contratación debe subirlo a la biblioteca.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/** Un documento de la lista, con su plantilla, su estado y su carga. */
export function FilaDocumento({
  documento,
  ocupada,
  puedeTocar,
  sinPermiso,
  motivo,
  onCargar,
  onSustituir,
  onNoAplica,
  onQuitarNoAplica,
  onVer,
}: {
  documento: DocumentoDeLaActividad;
  ocupada: boolean;
  puedeTocar: boolean;
  /** Quien solo aprueba ve la fila, pero no los botones que le rechazarían. */
  sinPermiso: boolean;
  /** Por qué no se puede cargar ahora, si es por la secuencia o el estado. */
  motivo: string | null;
  /** Con la fecha de expedición si el documento controla vigencia (169). */
  onCargar: (archivo: File, fechaExpedicion?: string) => void;
  onSustituir: (archivo: File, fechaExpedicion?: string) => void;
  /** Marcar un opcional «No aplica» con su justificación (169); sin él, no se ofrece. */
  onNoAplica?: (justificacion: string) => void;
  onQuitarNoAplica?: () => void;
  onVer: (documento: DocumentoVisible) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  /** La fecha de expedición que se manda con el archivo (169). */
  const [fecha, setFecha] = useState('');
  const [justificando, setJustificando] = useState(false);
  const [justificacion, setJustificacion] = useState('');
  const exigeFecha = !!documento.vigencia;
  const hoy = new Date().toLocaleDateString('en-CA');
  const noAplica = documento.noAplica ?? null;
  const vencido = !!documento.cargado?.vencido;
  /** El selector de archivo sirve a los dos gestos; esto dice cuál lo abrió. */
  const gesto = useRef<'cargar' | 'sustituir'>('cargar');
  const cargado = documento.cargado;

  const elegir = (cual: 'cargar' | 'sustituir') => {
    gesto.current = cual;
    input.current?.click();
  };

  return (
    <div
      className={`rounded-lg border px-3.5 py-3 ${
        vencido
          ? 'border-red-200 bg-red-50'
          : cargado
            ? 'border-emerald-200 bg-emerald-50'
            : noAplica
              ? 'border-slate-200 bg-slate-50'
              : 'border-gray-200 bg-white'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {cargado ? (
          <Check className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" strokeWidth={3} />
        ) : (
          <FileText className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p
              className={`text-[12.5px] font-bold m-0 leading-snug ${
                cargado ? 'text-emerald-900' : 'text-slate-800'
              }`}
            >
              {documento.nombre}
              {!documento.confirmado && (
                <span className="text-amber-600" title="Pendiente de confirmar con el formato oficial">
                  {' '}◦
                </span>
              )}
            </p>
            <span
              className={`text-[10.5px] font-bold rounded-md px-1.5 py-0.5 ${
                documento.obligatorio
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-50 text-slate-500'
              }`}
            >
              {documento.obligatorio ? 'Obligatorio' : 'Opcional'}
            </span>
            <span
              className={`text-[10.5px] font-bold rounded-md px-1.5 py-0.5 ${
                vencido
                  ? 'bg-red-100 text-red-700'
                  : cargado
                    ? 'bg-emerald-50 text-emerald-700'
                    : noAplica
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-slate-50 text-slate-500'
              }`}
            >
              {vencido ? 'Vencido' : cargado ? 'Cargado' : noAplica ? 'No aplica' : 'Pendiente'}
            </span>
          </div>

          {documento.descripcion && (
            <p className="text-[11.5px] text-slate-600 m-0 mt-1 leading-relaxed">
              {documento.descripcion}
            </p>
          )}

          {documento.plantilla &&
            (documento.plantilla.descargaUrl ? (
              /* La plantilla acompaña al nombre y no compite con el botón: la
                 acción de esta fila es cargar, y dos botones del mismo peso
                 obligarían a decidir cuál es antes de hacer nada. */
              <a
                href={contratacionService.urlDescarga(documento.plantilla.descargaUrl)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-bold text-[#003DA5] hover:underline"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Descargar la plantilla ({documento.plantilla.codigo}, versión {documento.plantilla.version})
              </a>
            ) : (
              /* Se dice, y no se bloquea: el gestor no puede subir la plantilla
                 —eso lo hace Contratación desde la biblioteca—, así que
                 impedirle avanzar lo dejaría esperando algo ajeno. */
              <p className="text-[11px] text-amber-700 m-0 mt-1 leading-relaxed">
                La plantilla {documento.plantilla.codigo} aún no está disponible. Puedes elaborar el
                documento por tu cuenta y cargarlo aquí.
              </p>
            ))}

          {documento.vigencia && (
            <p className="text-[11px] text-slate-600 m-0 mt-1 flex items-center gap-1">
              <CalendarClock className="w-3 h-3" aria-hidden="true" />
              Vale {documento.vigencia.dias} días {documento.vigencia.tipo === 'HABILES' ? 'hábiles' : 'calendario'} desde su
              expedición.
            </p>
          )}

          {cargado && (
            <p className="text-[11.5px] text-emerald-900 m-0 mt-1 leading-relaxed break-words">
              {cargado.nombre}
              {cargado.subidoPor ? <> · <NombrePersona correo={cargado.subidoPor} /></> : null}
              {` · ${new Date(cargado.cargadoAt).toLocaleDateString('es-CO')}`}
            </p>
          )}

          {cargado?.fechaExpedicion && (
            <p className={`text-[11px] m-0 mt-0.5 ${vencido ? 'text-red-700 font-bold' : 'text-slate-600'}`}>
              Expedido el {cargado.fechaExpedicion}
              {cargado.venceEl ? (vencido ? ` · venció el ${cargado.venceEl}: reemplázalo por uno vigente` : ` · vigente hasta el ${cargado.venceEl}`) : ''}
            </p>
          )}

          {noAplica && !cargado && (
            <p className="text-[11.5px] text-slate-700 m-0 mt-1 leading-relaxed break-words">
              <span className="font-bold">No aplica:</span> {noAplica.justificacion}
              {noAplica.marcadoPor ? <> · <NombrePersona correo={noAplica.marcadoPor} /></> : null}
              {` · ${new Date(noAplica.marcadoAt).toLocaleDateString('es-CO')}`}
            </p>
          )}
        </div>

        {cargado?.descargaUrl && (
          <>
            {sePuedeVer(cargado.mimeType, cargado.nombre) && (
            <button
              type="button"
              onClick={() =>
                onVer({
                  nombre: documento.nombre,
                  descargaUrl: cargado.descargaUrl!,
                  detalle: cargado.subidoPor ?? undefined,
                  // La fila lleva el nombre del requisito, sin extensión: sin
                  // el tipo, un PDF se anunciaba como «se lee en Word o Excel».
                  mimeType: cargado.mimeType ?? null,
                })
              }
              title={`Ver ${cargado.nombre}`}
              className="shrink-0 p-1.5 rounded-md text-emerald-700 hover:bg-emerald-100"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            )}
            <a
              href={contratacionService.urlDescarga(cargado.descargaUrl)}
              target="_blank"
              rel="noreferrer"
              title={`Descargar ${cargado.nombre}`}
              className="shrink-0 p-1.5 rounded-md text-emerald-700 hover:bg-emerald-100"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </>
        )}
      </div>

      <input
        ref={input}
        type="file"
        className="hidden"
        accept={MIME_ACEPTADOS}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = '';
          if (!archivo) return;
          const conFecha = exigeFecha ? fecha : undefined;
          if (gesto.current === 'sustituir') onSustituir(archivo, conFecha);
          else onCargar(archivo, conFecha);
        }}
      />

      {documento.anteriores && documento.anteriores.length > 0 && (
        <HistorialDeVersiones versiones={documento.anteriores} onVer={onVer} />
      )}

      {/* Sin permiso no se pinta ningún botón: ofrecerle «Cargar» a quien solo
          aprueba sería ofrecerle algo que el servicio va a rechazarle. */}
      {puedeTocar ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {/* Con vigencia, primero la fecha: el servidor no acepta uno vencido (169). */}
          {exigeFecha && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
              Fecha de expedición
              <input
                type="date"
                aria-label="Fecha de expedición"
                max={hoy}
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-slate-800"
              />
            </label>
          )}
          {cargado ? (
            <button
              type="button"
              disabled={ocupada || (exigeFecha && !fecha)}
              title={exigeFecha && !fecha ? 'Indica primero la fecha de expedición' : undefined}
              onClick={() => elegir('sustituir')}
              className={`${boton} border border-amber-300 bg-white text-amber-700 hover:bg-amber-50`}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {ocupada ? 'Reemplazando…' : 'Reemplazar archivo'}
            </button>
          ) : (
            <button
              type="button"
              disabled={ocupada || (exigeFecha && !fecha)}
              title={exigeFecha && !fecha ? 'Indica primero la fecha de expedición' : undefined}
              onClick={() => elegir('cargar')}
              className={`${boton} bg-[#003DA5] text-white hover:bg-[#002e7d]`}
            >
              <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
              {ocupada ? 'Cargando…' : 'Cargar documento'}
            </button>
          )}
          {/* Un opcional se carga o se dice por qué no hace falta (169). */}
          {!cargado && !documento.obligatorio && onNoAplica && !noAplica && !justificando && (
            <button
              type="button"
              disabled={ocupada}
              onClick={() => setJustificando(true)}
              className={`${boton} border border-gray-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
              No aplica
            </button>
          )}
          {!cargado && noAplica && onQuitarNoAplica && (
            <button
              type="button"
              disabled={ocupada}
              onClick={onQuitarNoAplica}
              className={`${boton} border border-gray-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Quitar «No aplica»
            </button>
          )}
        </div>
      ) : null}

      {puedeTocar && justificando && !cargado && !noAplica && onNoAplica ? (
        <div className="mt-2 space-y-1.5">
          <textarea
            aria-label="Por qué no aplica"
            placeholder="Por qué este documento no hace falta en este proceso (queda en el expediente)"
            value={justificacion}
            onChange={(e) => setJustificacion(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-[12px] text-slate-800"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={ocupada || justificacion.trim().length < 10}
              title={justificacion.trim().length < 10 ? 'Escribe al menos 10 caracteres' : undefined}
              onClick={() => {
                onNoAplica(justificacion.trim());
                setJustificando(false);
                setJustificacion('');
              }}
              className={`${boton} bg-[#003DA5] text-white hover:bg-[#002e7d]`}
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Guardar «No aplica»
            </button>
            <button
              type="button"
              onClick={() => {
                setJustificando(false);
                setJustificacion('');
              }}
              className={`${boton} border border-gray-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {!puedeTocar && !cargado && !noAplica && (
        <p className="text-[11px] text-slate-500 m-0 mt-2">
          {motivo ? `${motivo}.` : sinPermiso ? 'El gestor aún no ha cargado este documento.' : null}
        </p>
      )}
    </div>
  );
}

/** Un adjunto que ninguna fila de la lista pedía. */
function FilaAdicional({
  documento,
  requisito,
  ocupada,
  puedeRetirar,
  onRetirar,
  onVer,
}: {
  documento: DocumentoCargado;
  /** El requisito que cubría, cuando es de otra modalidad. */
  requisito?: string;
  ocupada: boolean;
  puedeRetirar: boolean;
  onRetirar: () => void;
  onVer: (documento: DocumentoVisible) => void;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-2">
      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />

      <div className="min-w-0 flex-1">
        {requisito && (
          <p className="text-[10.5px] font-bold text-slate-500 m-0 truncate">{requisito}</p>
        )}
        <p className="text-[11.5px] font-semibold text-slate-800 m-0 truncate">{documento.nombre}</p>
        <p className="text-[10.5px] text-slate-500 m-0 tabular-nums">
          {new Date(documento.cargadoAt).toLocaleDateString('es-CO')}
          {documento.subidoPor ? <> · <NombrePersona correo={documento.subidoPor} /></> : null}
        </p>
      </div>

      {documento.descargaUrl && (
        <>
          {sePuedeVer(documento.mimeType, documento.nombre) && (
          <button
            type="button"
            onClick={() =>
              onVer({
                nombre: documento.nombre,
                descargaUrl: documento.descargaUrl!,
                detalle: documento.subidoPor ?? undefined,
                mimeType: documento.mimeType ?? null,
              })
            }
            title={`Ver ${documento.nombre}`}
            className="shrink-0 p-1 rounded-md text-[#003DA5] hover:bg-slate-50"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          )}
          <a
            href={contratacionService.urlDescarga(documento.descargaUrl)}
            target="_blank"
            rel="noreferrer"
            title={`Descargar ${documento.nombre}`}
            className="shrink-0 p-1 rounded-md text-[#003DA5] hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </>
      )}

      {puedeRetirar && (
        <button
          type="button"
          disabled={ocupada}
          onClick={onRetirar}
          title="Retirar del expediente"
          className="shrink-0 p-1 rounded-md text-slate-400 hover:text-amber-700 hover:bg-amber-50 disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-CO');

/** Ver y descargar, los dos iconos que acompañan a cualquier archivo. */
export function AccionesArchivo({
  nombre,
  descargaUrl,
  mimeType,
  detalle,
  onVer,
  tono = 'text-[#003DA5] hover:bg-slate-50',
}: {
  nombre: string;
  descargaUrl: string | null;
  mimeType?: string | null;
  detalle?: string;
  onVer: (documento: DocumentoVisible) => void;
  tono?: string;
}) {
  if (!descargaUrl) return null;
  return (
    <>
      {sePuedeVer(mimeType, nombre) && (
      <button
        type="button"
        onClick={() => onVer({ nombre, descargaUrl, detalle, mimeType: mimeType ?? null })}
        title={`Ver ${nombre}`}
        className={`shrink-0 p-1 rounded-md ${tono}`}
      >
        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      )}
      <a
        href={contratacionService.urlDescarga(descargaUrl)}
        target="_blank"
        rel="noreferrer"
        title={`Descargar ${nombre}`}
        className={`shrink-0 p-1 rounded-md ${tono}`}
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
      </a>
    </>
  );
}

/**
 * Lo que adjuntó quien devolvió la actividad.
 *
 * Con su propio marco y su propio color: en «Otros documentos adjuntos» se
 * leían como un anexo más del gestor, y quien corregía no sabía que ahí
 * estaban las correcciones marcadas. No se retiran: son del revisor.
 */
function ObservacionesDelRevisor({
  soportes,
  onVer,
}: {
  soportes: SoporteDelRevisor[];
  onVer: (documento: DocumentoVisible) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Observaciones del revisor"
      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 space-y-1.5"
    >
      <p className="text-[11px] font-bold text-amber-800 m-0 flex items-center gap-1.5">
        <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Observaciones del revisor
      </p>
      {soportes.map((s) => (
        <div
          key={s.id}
          className="flex items-center gap-2.5 rounded-md border border-amber-200 bg-white px-3 py-2"
        >
          <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-semibold text-slate-800 m-0 truncate" title={s.nombre}>
              {s.nombre}
            </p>
            <p className="text-[10.5px] text-amber-800 m-0 tabular-nums">
              {s.decision === 'APROBADO' ? 'Aprobación' : 'Devolución'} de {s.revisadoPor} ·{' '}
              {dia(s.devueltaAt)}
            </p>
          </div>
          <AccionesArchivo
            nombre={s.nombre}
            descargaUrl={s.descargaUrl}
            mimeType={s.mimeType}
            detalle={`Observaciones de ${s.revisadoPor}`}
            onVer={onVer}
            tono="text-amber-700 hover:bg-amber-100"
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Las versiones que se sustituyeron de un documento, plegadas.
 *
 * Sustituir nunca borró nada —el expediente conserva la anterior—, pero desde
 * la lista no había forma de verla: quien revisaba una corrección no podía
 * comparar con lo que había devuelto.
 */
export function HistorialDeVersiones({
  versiones,
  onVer,
}: {
  versiones: VersionSustituida[];
  onVer: (documento: DocumentoVisible) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const n = versiones.length;
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#003DA5]"
      >
        <History className="w-3.5 h-3.5" aria-hidden="true" />
        Historial · {n === 1 ? '1 versión anterior' : `${n} versiones anteriores`}
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform ${abierto ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {abierto && (
        <ol className="list-none m-0 mt-1.5 p-0 space-y-1">
          {versiones.map((v) => (
            <li
              key={v.id}
              className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-white px-3 py-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p
                  className="text-[11.5px] text-slate-500 m-0 truncate line-through decoration-slate-300"
                  title={v.nombre}
                >
                  {v.nombre}
                </p>
                <p className="text-[10.5px] text-slate-400 m-0 tabular-nums">
                  Cargada {dia(v.cargadoAt)}
                  {v.subidoPor ? <> por <NombrePersona correo={v.subidoPor} /></> : null} · sustituida {dia(v.sustituidoAt)}
                  {v.sustituidoPor ? ` por ${v.sustituidoPor}` : ''}
                </p>
              </div>
              <AccionesArchivo
                nombre={v.nombre}
                descargaUrl={v.descargaUrl}
                mimeType={v.mimeType}
                detalle={`Versión sustituida el ${dia(v.sustituidoAt)}`}
                onVer={onVer}
                tono="text-slate-500 hover:bg-slate-50"
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
