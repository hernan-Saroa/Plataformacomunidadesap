import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Megaphone,
  MessageSquare,
  Plus,
  Undo2,
  UploadCloud,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  EstadoSubsanaciones,
  EstadoTraslado,
  EvidenciaFirmaOtp,
  InformeEvaluacion,
  Subsanacion,
  TipoSubsanacion,
} from '../../types';
import {
  Aviso,
  Ayuda,
  Boton,
  BotonSecundario,
  campo,
  Marco,
  Pendiente,
  Titulo,
} from '../shared/PiezasPanel';
import { TerminarPlazo } from '../shared/TerminarPlazo';
import { fechaLarga, hoyEnBogota, momentoConHora } from '../shared/fechas';
import { useFirma } from '../shared/useFirma';
import { useDialogo } from '../shared/useDialogo';
import { faltantes, minimoCaracteres } from '../shared/InfoAyuda';

interface Props {
  procesoId: string;
  onCambio?: () => void;
  /** La actividad desde la que se abrió el panel (6.4, 6.5 o 6.6). */
  numeral?: string;
  /** Lleva a otra actividad del proceso, para volver a la 6.4. */
  onIrA?: (numeral: string) => void;
}

const NUMERAL_TRASLADO = '6.4';
const NUMERAL_SUBSANACIONES = '6.5';
const NUMERAL_RESPUESTAS = '6.6';

const pesos = (valor: number | null) =>
  valor == null
    ? '—'
    : new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
      }).format(valor);

const ETIQUETA_TIPO: Record<TipoSubsanacion, string> = {
  SUBSANACION: 'Subsanación',
  OBSERVACION: 'Observación',
};

/**
 * Actividades 6.4 a 6.6 · Traslado del informe y subsanaciones (EFDS-1158).
 *
 * Un solo panel para las tres actividades porque son un solo trámite visto por
 * el usuario: se publica el informe, corre un término, entran escritos y se
 * responden. Partirlo en tres pantallas obligaría a saltar entre ellas para
 * entender si el plazo sigue abierto.
 *
 * Lo que la pantalla insiste en decir es de dónde sale cada cosa: el resultado
 * que se traslada es una **fotografía** del que registró el comité, y si el
 * comité rectifica después, este informe no cambia. Es la pieza que el oferente
 * recibió.
 */
export function PanelTraslado({ procesoId, onCambio, numeral = NUMERAL_TRASLADO, onIrA }: Props) {
  const dialogo = useDialogo();
  const firmaTraslado = useFirma(NUMERAL_TRASLADO, 'Trasladar el informe de evaluación');
  const firmaCierre = useFirma(NUMERAL_SUBSANACIONES, 'Cerrar el traslado');
  const firmaRespuesta = useFirma(NUMERAL_RESPUESTAS, 'Responder la subsanación u observación');
  const [traslado, setTraslado] = useState<EstadoTraslado | null>(null);
  const [escritos, setEscritos] = useState<EstadoSubsanaciones | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Generación y traslado del informe
  const [medioPublicacion, setMedioPublicacion] = useState('');
  /** Sesión de QA del 04/11: enlace del proceso y observaciones del traslado. */
  const [enlaceProceso, setEnlaceProceso] = useState('');
  const [observacionesTraslado, setObservacionesTraslado] = useState('');
  const [evidencia, setEvidencia] = useState<File | null>(null);

  // Registro de un escrito
  const [registrando, setRegistrando] = useState(false);
  const [oferente, setOferente] = useState('');
  const [tipo, setTipo] = useState<TipoSubsanacion>('SUBSANACION');
  const [fechaPresentacion, setFechaPresentacion] = useState(hoyEnBogota());
  const [asunto, setAsunto] = useState('');
  const [soportes, setSoportes] = useState<File[]>([]);

  // Respuesta a un escrito
  const [respondiendo, setRespondiendo] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const [aceptada, setAceptada] = useState(true);
  const [documentoRespuesta, setDocumentoRespuesta] = useState<File | null>(null);

  const leer = () =>
    Promise.all([
      contratacionService.traslado(procesoId),
      contratacionService.subsanaciones(procesoId),
    ])
      .then(([t, s]) => {
        setTraslado(t);
        setEscritos(s);
        setError(null);
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setCargando(false));

  useEffect(() => {
    setCargando(true);
    leer();
  }, [procesoId]);

  const trasladar = async (firmaOtp?: EvidenciaFirmaOtp) => {
    if (!evidencia || medioPublicacion.trim().length < 10) return;

    setGuardando(true);
    try {
      setTraslado(
        await contratacionService.trasladarInforme(
          procesoId,
          medioPublicacion.trim(),
          evidencia,
          firmaOtp,
          { enlaceProceso, observaciones: observacionesTraslado },
        ),
      );
      setMedioPublicacion('');
      setEnlaceProceso('');
      setObservacionesTraslado('');
      setEvidencia(null);
      await leer();
      toast.success('Informe trasladado: el término empezó a correr');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const anular = async () => {
    const motivo = await dialogo.pedirMotivo({
      titulo: 'Anular el informe de evaluación',
      descripcion: 'El informe anulado se conserva en el expediente y el traslado vuelve a quedar pendiente.',
      etiqueta: 'Motivo de la anulación',
      confirmar: 'Anular el informe',
      tono: 'peligro',
    });
    if (!motivo) return;

    setGuardando(true);
    try {
      setTraslado(await contratacionService.anularInformeTraslado(procesoId, motivo));
      await leer();
      toast.success('Informe anulado');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const limpiarEscrito = () => {
    setOferente('');
    setFechaPresentacion(hoyEnBogota());
    setAsunto('');
    setSoportes([]);
    setRegistrando(false);
  };

  const registrar = async () => {
    if (!oferente || soportes.length === 0 || !asunto.trim()) return;

    setGuardando(true);
    try {
      setEscritos(
        await contratacionService.registrarSubsanacion(
          procesoId,
          {
            oferenteId: oferente,
            tipo,
            fechaPresentacion,
            asunto: asunto.trim(),
          },
          soportes,
        ),
      );
      limpiarEscrito();
      toast.success(`${ETIQUETA_TIPO[tipo]} registrada`);
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const responder = async (subsanacionId: string, firmaOtp?: EvidenciaFirmaOtp) => {
    if (!respuesta.trim()) return;

    setGuardando(true);
    try {
      setEscritos(
        await contratacionService.responderSubsanacion(
          procesoId,
          subsanacionId,
          { aceptada, respuesta: respuesta.trim(), firma: firmaOtp },
          documentoRespuesta,
        ),
      );
      setRespondiendo(null);
      setRespuesta('');
      setAceptada(true);
      setDocumentoRespuesta(null);
      toast.success('Respuesta registrada');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const cerrar = async (firmaOtp?: EvidenciaFirmaOtp) => {
    // Cancelar ahora cancela: antes, cerrar el cuadro devolvía cadena vacía y
    // el traslado se cerraba igual, que es lo contrario de lo que hace quien
    // lo cierra para pensárselo.
    const nota = await dialogo.pedirMotivo({
      titulo: 'Cerrar el traslado',
      descripcion: 'Se da por agotado el término. A partir de aquí no se registran más subsanaciones.',
      etiqueta: 'Nota de cierre',
      ayuda: 'Para dejar dicho lo que no cabe en las respuestas: que nadie presentó nada, o lo que el comité concluyó.',
      opcional: true,
      confirmar: 'Cerrar el traslado',
    });
    if (nota === null) return;

    setGuardando(true);
    try {
      setEscritos(await contratacionService.cerrarTraslado(procesoId, nota, firmaOtp));
      await leer();
      toast.success('Traslado cerrado');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return (
      <Marco>
        <Titulo>Traslado del informe de evaluación</Titulo>
        <p className="text-[12.5px] text-slate-500 m-0">Cargando…</p>
      </Marco>
    );
  }

  if (error || !traslado || !escritos) {
    return (
      <Marco>
        <Titulo>Traslado del informe de evaluación</Titulo>
        <Aviso tono="error" titulo="No se pudo cargar el traslado">
          {error ?? 'Intenta de nuevo.'}
        </Aviso>
      </Marco>
    );
  }

  if (!traslado.aplica) {
    return (
      <Marco>
        <Titulo>Traslado del informe de evaluación</Titulo>
        <Aviso tono="aviso" titulo="Esta modalidad no traslada informe de evaluación">
          {traslado.motivoNoAplica ??
            'La modalidad del proceso no adelanta traslado del informe de evaluación.'}
        </Aviso>
      </Marco>
    );
  }

  const informe = traslado.informe;
  const ofertas = informe?.resultado.ofertas ?? [];

  return (
    <Marco>
      <Titulo>Traslado del informe de evaluación</Titulo>
      <Ayuda>
        Evaluadas las ofertas, la entidad publica el informe preliminar, lo traslada a los oferentes
        y abre el término para que subsanen y observen. Es el debido proceso previo a la
        adjudicación: sin traslado, el oferente se entera de que quedó fuera cuando ya no puede
        hacer nada.
      </Ayuda>

      {!traslado.hayResultado && (
        <Pendiente
          falta="6.3"
          texto="El comité todavía no ha cargado el informe de evaluación preliminar: no hay informe que trasladar."
        />
      )}

      {traslado.plazo == null ? (
        <Aviso tono="aviso" titulo="Esta modalidad no tiene plazo de traslado parametrizado">
          Sin término no se puede trasladar. Está pendiente de confirmarse con la Dirección de
          Contratación (EFDS-1467).
        </Aviso>
      ) : (
        !traslado.plazo.confirmado && (
          <Aviso tono="aviso" titulo={`Término de ${traslado.plazo.diasHabiles} días hábiles`}>
            El plazo es un supuesto del equipo y todavía no lo ha confirmado la Dirección de
            Contratación. Ningún documento fuente lo cifra (EFDS-1467).
          </Aviso>
        )
      )}

      {/* ---------------------------------------------------- el informe --- */}

      {informe && <ResumenInforme informe={informe} />}

      {/*
        * El informe nuevo nace en la 6.4. Desde la 6.5 o la 6.6 —que dependen
        * de ella y quedan bloqueadas mientras no se traslade— el formulario no
        * se podía usar y no decía por qué (BUG-002 de QA, 17/11): se dice y se
        * lleva a la 6.4, que es donde queda la relación con el informe.
        */}
      {traslado.puedeTrasladar && numeral !== NUMERAL_TRASLADO && (
        <Aviso
          tono="aviso"
          titulo={traslado.anulados.length > 0 ? 'El informe se anuló' : 'El informe todavía no se ha trasladado'}
        >
          <span className="block">
            El nuevo informe se publica y se traslada en la actividad 6.4. Cuando se traslade,
            aquí se registran las subsanaciones y observaciones contra él.
          </span>
          {onIrA ? (
            <button
              type="button"
              onClick={() => onIrA(NUMERAL_TRASLADO)}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-[#003DA5] text-white hover:opacity-90"
            >
              Ir a la 6.4 a trasladar el nuevo informe
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </Aviso>
      )}

      {traslado.puedeTrasladar && numeral === NUMERAL_TRASLADO && (
        <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">
            Publicación y traslado del informe preliminar
          </p>
          <p className="text-[11.5px] text-slate-500 m-0">
            El informe que se traslada es el que el comité cargó en la 6.3; aquí se carga la
            evidencia de su publicación y traslado. No hay integración con SECOP II: la publicación
            se hace por allá. Trasladar abre el término de subsanaciones y observaciones.
          </p>

          <input
            className={campo}
            placeholder="Dónde se publicó y cómo se notificó"
            value={medioPublicacion}
            onChange={(e) => setMedioPublicacion(e.target.value)}
          />

          <input
            type="url"
            className={campo}
            aria-label="Enlace del proceso"
            placeholder="Enlace del proceso (https://…)"
            value={enlaceProceso}
            onChange={(e) => setEnlaceProceso(e.target.value)}
          />
          {enlaceProceso.trim() && !/^https?:\/\/\S+$/.test(enlaceProceso.trim()) ? (
            <span className="text-[11px] text-red-600">
              El enlace tiene que ser una dirección completa, con https://
            </span>
          ) : null}

          <textarea
            rows={2}
            className={campo}
            aria-label="Observaciones del traslado"
            placeholder="Observaciones relevantes del traslado (opcional)"
            value={observacionesTraslado}
            onChange={(e) => setObservacionesTraslado(e.target.value)}
          />

          <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
            <UploadCloud size={15} className="text-slate-400" />
            <span>{evidencia?.name ?? 'Adjuntar la evidencia de la publicación y el traslado'}</span>
            <input
              type="file"
              className="hidden"
              onChange={(e) => setEvidencia(e.target.files?.[0] ?? null)}
            />
          </label>

          <Boton
            icono={<Megaphone className="w-3.5 h-3.5" />}
            onClick={() => firmaTraslado.conFirma(trasladar)}
            disabled={
              guardando ||
              !evidencia ||
              medioPublicacion.trim().length < 10 ||
              (!!enlaceProceso.trim() && !/^https?:\/\/\S+$/.test(enlaceProceso.trim()))
            }
            falta={faltantes(minimoCaracteres('Escribir dónde se publicó', medioPublicacion, 10), [!enlaceProceso.trim() || /^https?:\/\/\S+$/.test(enlaceProceso.trim()), 'Corregir el enlace del proceso (https://…)'], [!!evidencia, 'Adjuntar la evidencia de la publicación'])}
          >
            Trasladar el informe
          </Boton>
        </div>
      )}

      {informe && informe.estado !== 'CERRADO' && (
        <BotonSecundario peligro icono={<Undo2 className="w-3.5 h-3.5" />} onClick={anular} disabled={guardando}>
          Anular el informe
        </BotonSecundario>
      )}

      {/* ------------------------------------- subsanaciones y respuestas --- */}

      {escritos.trasladado && (
        <div className="space-y-2.5">
          <p className="text-[12.5px] font-bold text-slate-800 m-0 pt-1">
            Subsanaciones y observaciones
          </p>
          <p className="text-[11.5px] text-slate-500 m-0">
            Llegan por SECOP II y las transcribe el gestor con su soporte. Lo que entre después del
            vencimiento se registra igual, marcado como extemporáneo: extemporáneo no es rechazado,
            y quien decide si se acepta es la entidad.
          </p>

          {escritos.requiereRectificacion && (
            <Aviso tono="aviso" titulo="Hay una subsanación aceptada">
              Aceptar una subsanación puede cambiar la habilitación. Si es el caso, el comité tiene
              que rectificar su resultado en la actividad 6.3; la plataforma no lo hace sola porque
              no evalúa.
            </Aviso>
          )}

          {escritos.subsanaciones.length === 0 ? (
            <p className="text-[12px] text-slate-500 m-0">
              Todavía no se ha presentado nada contra este informe.
            </p>
          ) : (
            <ul className="list-none p-0 m-0 space-y-2">
              {escritos.subsanaciones.map((escrito) => (
                <li key={escrito.id} className="border border-gray-200 rounded-lg p-3">
                  <FilaEscrito escrito={escrito} />

                  {escrito.respondidaAt ? (
                    <div className="mt-2 pt-2 border-t border-gray-100">
                      <p className="text-[11.5px] font-bold m-0 text-slate-700">
                        {escrito.aceptada ? 'Aceptada' : 'No aceptada'} · {escrito.respondidaPor}
                      </p>
                      <p className="text-[12px] text-slate-600 m-0 mt-0.5 whitespace-pre-wrap">
                        {escrito.respuesta}
                      </p>
                      {escrito.respuestaDocumento && (
                        <a
                          className="text-[11.5px] text-blue-700 inline-flex items-center gap-1 mt-1"
                          href={contratacionService.urlDescarga(
                            escrito.respuestaDocumento.archivoUrl,
                          )}
                        >
                          <Download size={12} /> {escrito.respuestaDocumento.nombre}
                        </a>
                      )}
                    </div>
                  ) : null}

                  {escritos.puedeRegistrar &&
                    (respondiendo === escrito.id ? (
                      <div className="mt-2 pt-2 border-t border-gray-100 space-y-2">
                        <select
                          className={campo}
                          value={aceptada ? 'si' : 'no'}
                          onChange={(e) => setAceptada(e.target.value === 'si')}
                        >
                          <option value="si">Se acepta</option>
                          <option value="no">No se acepta</option>
                        </select>
                        <textarea
                          className={`${campo} min-h-[64px]`}
                          placeholder="La respuesta que se le notifica al oferente"
                          value={respuesta}
                          onChange={(e) => setRespuesta(e.target.value)}
                        />
                        <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
                          <UploadCloud size={15} className="text-slate-400" />
                          <span>
                            {documentoRespuesta?.name ??
                              'Adjuntar el documento de la dimensión (opcional)'}
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => setDocumentoRespuesta(e.target.files?.[0] ?? null)}
                          />
                        </label>
                        <div className="flex gap-2">
                          <Boton
                            icono={<MessageSquare className="w-3.5 h-3.5" />}
                            onClick={() =>
                              firmaRespuesta.conFirma((firmaOtp) => responder(escrito.id, firmaOtp))
                            }
                            disabled={guardando || !respuesta.trim()}
                            falta={faltantes([!!respuesta.trim(), 'Escribir la respuesta'])}
                          >
                            Guardar respuesta
                          </Boton>
                          <BotonSecundario icono={<X className="w-3.5 h-3.5" />} onClick={() => setRespondiendo(null)}>
                            Cancelar
                          </BotonSecundario>
                        </div>
                      </div>
                    ) : (
                      <BotonSecundario
                        icono={<MessageSquare className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setRespondiendo(escrito.id);
                          setRespuesta(escrito.respuesta ?? '');
                          setAceptada(escrito.aceptada ?? true);
                        }}
                      >
                        {escrito.respondidaAt ? 'Corregir la respuesta' : 'Responder'}
                      </BotonSecundario>
                    ))}
                </li>
              ))}
            </ul>
          )}

          {escritos.puedeRegistrar &&
            (registrando ? (
              <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
                <select
                  className={campo}
                  value={oferente}
                  onChange={(e) => setOferente(e.target.value)}
                >
                  <option value="">Proveedor</option>
                  {ofertas.map((o) => (
                    <option key={o.oferenteId} value={o.oferenteId}>
                      {o.numero}. {o.nombre}
                    </option>
                  ))}
                </select>

                <select
                  className={campo}
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as TipoSubsanacion)}
                >
                  <option value="SUBSANACION">
                    Subsanación — aporta lo que faltaba
                  </option>
                  <option value="OBSERVACION">
                    Observación — cuestiona la evaluación
                  </option>
                </select>

                <label className="block">
                  <span className="text-[11.5px] text-slate-500">
                    Fecha en que lo presentó el oferente
                  </span>
                  <input
                    type="date"
                    className={campo}
                    value={fechaPresentacion}
                    onChange={(e) => setFechaPresentacion(e.target.value)}
                  />
                </label>
                <input
                  className={campo}
                  placeholder="Asunto"
                  value={asunto}
                  onChange={(e) => setAsunto(e.target.value)}
                />
                <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
                  <UploadCloud size={15} className="text-slate-400" />
                  <span>
                    {soportes.length > 0
                      ? 'Agregar otro archivo'
                      : 'Adjuntar el escrito del oferente (uno o varios archivos)'}
                  </span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    aria-label="Archivos del escrito"
                    onChange={(e) => {
                      // Se suman a los que ya había: el escrito puede llegar en
                      // varias tandas y elegir de nuevo no debe borrar lo anterior.
                      const elegidos = Array.from(e.target.files ?? []);
                      setSoportes((previos) => [...previos, ...elegidos]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {soportes.length > 0 && (
                  <ul className="m-0 p-0 list-none space-y-1">
                    {soportes.map((archivo, i) => (
                      <li
                        key={`${archivo.name}-${i}`}
                        className="flex items-center gap-2 text-[12px] text-slate-700"
                      >
                        <span className="truncate">{archivo.name}</span>
                        <button
                          type="button"
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Quitar ${archivo.name}`}
                          onClick={() => setSoportes((previos) => previos.filter((_, j) => j !== i))}
                        >
                          <X size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Se avisa antes de guardar, no después: registrarlo sigue
                    siendo lo correcto, pero el gestor tiene que saberlo. */}
                {escritos.venceEl && fechaPresentacion > escritos.venceEl && (
                  <Aviso tono="aviso" titulo="Se registrará como extemporáneo">
                    El término venció el {fechaLarga(escritos.venceEl)}. Se deja constancia de que
                    llegó fuera de plazo; aceptarlo o no lo decide la entidad.
                  </Aviso>
                )}

                <div className="flex gap-2">
                  <Boton
                    icono={<Plus className="w-3.5 h-3.5" />}
                    onClick={registrar}
                    disabled={
                      guardando ||
                      !oferente ||
                      soportes.length === 0 ||
                      !asunto.trim()
                    }
                    falta={faltantes([!!oferente, 'Elegir el proponente'], [!!asunto.trim(), 'Escribir el asunto'], [soportes.length > 0, 'Adjuntar al menos un soporte'])}
                  >
                    Registrar
                  </Boton>
                  <BotonSecundario icono={<X className="w-3.5 h-3.5" />} onClick={limpiarEscrito}>
                    Cancelar
                  </BotonSecundario>
                </div>
              </div>
            ) : (
              <BotonSecundario icono={<Plus className="w-3.5 h-3.5" />} onClick={() => setRegistrando(true)}>
                Registrar una subsanación u observación
              </BotonSecundario>
            ))}

          {/* ------------------------------------------------- el cierre --- */}

          {escritos.plazosSaltados && (
            <Aviso tono="aviso" titulo="Parámetro de pruebas activo">
              El sistema está saltando el plazo de espera. Esto no puede estar activo en
              producción.
            </Aviso>
          )}

          <TerminarPlazo
            visible={!!escritos.puedeTerminarPlazo}
            termino="El término de subsanaciones"
            terminar={() => contratacionService.terminarPlazoTraslado(procesoId)}
            onTerminado={setEscritos}
            disabled={guardando}
          />

          {escritos.puedeCerrar ? (
            <Boton
              icono={<CheckCircle2 className="w-3.5 h-3.5" />}
              onClick={() => firmaCierre.conFirma(cerrar)}
              disabled={guardando}
            >
              Cerrar el traslado
            </Boton>
          ) : !escritos.terminoVencido ? (
            <p className="text-[11.5px] text-slate-500 m-0">
              El término sigue corriendo{escritos.venceEl ? ` hasta el ${fechaLarga(escritos.venceEl)}` : ''}
              : cerrarlo antes le quitaría al oferente el plazo que se le notificó.
            </p>
          ) : (
            <p className="text-[11.5px] text-slate-500 m-0">
              Quedan {escritos.pendientesDeRespuesta} escritos sin responder. El informe definitivo
              se sustenta en esas respuestas.
            </p>
          )}
        </div>
      )}

      {/* Los anulados explican por qué hubo que trasladar dos veces. */}
      {traslado.anulados.length > 0 && (
        <div className="pt-1">
          <p className="text-[11.5px] font-bold text-slate-600 m-0">Informes anulados</p>
          <ul className="list-none p-0 m-0 mt-1 space-y-1">
            {traslado.anulados.map((anulado) => (
              <li key={anulado.id} className="text-[11.5px] text-slate-500">
                Informe {anulado.numero} · {anulado.motivoAnulacion}
              </li>
            ))}
          </ul>
        </div>
      )}
      {firmaTraslado.modal}
      {firmaCierre.modal}
      {firmaRespuesta.modal}
      {dialogo.elemento}
    </Marco>
  );
}

/** El informe en juego, con la fotografía que se congeló. */
function ResumenInforme({ informe }: { informe: InformeEvaluacion }) {
  const { resultado } = informe;

  return (
    <div className="border border-gray-200 rounded-lg p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12.5px] font-bold text-slate-800 m-0">
          Informe {informe.numero}
          <span className="ml-2 inline-block px-2 py-0.5 text-[10.5px] font-bold rounded-md border bg-slate-50 text-slate-700 border-slate-200">
            {informe.estado}
          </span>
        </p>
        {informe.informe && (
          <a
            className="text-[11.5px] text-blue-700 inline-flex items-center gap-1"
            href={contratacionService.urlDescarga(informe.informe.archivoUrl)}
          >
            <Download size={12} /> {informe.informe.nombre}
          </a>
        )}
      </div>

      {/* Desde la 120 el preliminar no nombra ganadora; los de antes sí. */}
      {resultado.ganadora && (
        <p className="text-[12px] text-slate-600 m-0">
          Ganadora: <strong>{resultado.ganadora.nombre}</strong>
          {resultado.puntajeObtenido != null && (
            <>
              {' '}
              · {resultado.puntajeObtenido} de {resultado.puntajeMaximo}
            </>
          )}
          {resultado.valorEvaluado != null && <> · {pesos(resultado.valorEvaluado)}</>}
        </p>
      )}
      <p className="text-[11.5px] text-slate-500 m-0">
        {informe.ofertasRecibidas} ofertas recibidas. Es una copia del informe que cargó el comité;
        si lo vuelve a cargar después, lo trasladado no cambia.
      </p>

      {informe.observacionEntidad && (
        <p className="text-[12px] text-slate-600 m-0 whitespace-pre-wrap">
          {informe.observacionEntidad}
        </p>
      )}

      {informe.medioPublicacion || informe.enlaceProceso || informe.observacionesTraslado ? (
        <div className="text-[11.5px] text-slate-600 space-y-0.5">
          {informe.medioPublicacion ? <p className="m-0">Publicación: {informe.medioPublicacion}</p> : null}
          {informe.enlaceProceso ? (
            <p className="m-0">
              <a className="text-blue-700" href={informe.enlaceProceso} target="_blank" rel="noreferrer">
                Ver el proceso
              </a>
            </p>
          ) : null}
          {informe.observacionesTraslado ? (
            <p className="m-0 whitespace-pre-wrap">Observaciones: {informe.observacionesTraslado}</p>
          ) : null}
        </div>
      ) : null}

      {informe.trasladadoAt && (
        <p className="text-[11.5px] text-slate-500 m-0">
          Trasladado el {momentoConHora(informe.trasladadoAt)} por {informe.trasladadoPor}
          {informe.venceEl && <> · el término vence el {fechaLarga(informe.venceEl)}</>}
          {informe.diasRestantes != null && informe.estado === 'TRASLADADO' && (
            <> ({informe.diasRestantes} días hábiles)</>
          )}
        </p>
      )}

      {informe.cerradoAt && (
        <p className="text-[11.5px] text-slate-500 m-0">
          Traslado cerrado el {momentoConHora(informe.cerradoAt)} por {informe.cerradoPor}.
        </p>
      )}
    </div>
  );
}

/** Un escrito presentado, con lo que decide si llegó a tiempo. */
function FilaEscrito({ escrito }: { escrito: Subsanacion }) {
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12.5px] font-bold text-slate-800">{escrito.asunto}</span>
        <span className="inline-block px-2 py-0.5 text-[10.5px] font-bold rounded-md border bg-slate-50 text-slate-700 border-slate-200">
          {ETIQUETA_TIPO[escrito.tipo]}
        </span>
        {escrito.extemporanea && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold rounded-md border bg-amber-50 text-amber-800 border-amber-200">
            <AlertTriangle size={11} /> Extemporánea
          </span>
        )}
      </div>
      <p className="text-[11.5px] text-slate-500 m-0 mt-0.5">
        {escrito.oferta ? `${escrito.oferta.numero}. ${escrito.oferta.nombre}` : 'Oferta retirada'} ·{' '}
        {/* Los registrados antes de la 116 traen quien firmó; los nuevos, el mismo proveedor. */}
        {escrito.presentadoPor !== escrito.oferta?.nombre && `${escrito.presentadoPor} · `}
        presentada el {fechaLarga(escrito.fechaPresentacion)}
      </p>
      {escrito.contenido && (
        <p className="text-[12px] text-slate-600 m-0 mt-1 whitespace-pre-wrap">{escrito.contenido}</p>
      )}
      {escrito.soportes.length > 0 && (
        <div className="flex flex-col items-start gap-0.5 mt-1">
          {escrito.soportes.map((soporte) => (
            <a
              key={soporte.id}
              className="text-[11.5px] text-blue-700 inline-flex items-center gap-1"
              href={contratacionService.urlDescarga(soporte.archivoUrl)}
            >
              <Download size={12} /> {soporte.nombre}
            </a>
          ))}
        </div>
      )}
    </>
  );
}
