import React, { useState } from 'react';
import { ArrowRight, Ban, Check, ClipboardCheck, Send, Undo2 } from 'lucide-react';

import { usarAprobacion } from './usarAprobacion';
import { useFirma } from './useFirma';
import { HistorialRevisiones } from './HistorialRevisiones';
import { ElegirSoportes } from './ElegirSoportes';
import { EscalonesDeLaRonda } from './EscalonesDeLaRonda';
import { Destino, DestinoDeDevolucion, destinoInicial } from './DestinoDeDevolucion';
import { ConFaltantes, faltantes } from './InfoAyuda';
import { useDialogo } from './useDialogo';
import { SIN_CORRECCIONES, pasaConCorrecciones } from './pasoConCorrecciones';
import {
  confirmarAprobacion,
  confirmarDevolucion,
  confirmarNegativa,
  confirmarPaso,
  confirmarRetiro,
} from './confirmacionesDeDecision';

interface Props {
  procesoId: string;
  numeral: string;
  onCambio?: () => void;
  /**
   * `aviso` va encima del panel y dice en qué estado está; `decision` va
   * debajo de los documentos, con los botones.
   *
   * Se parte en dos porque quien aprueba tiene que ver lo que le cargaron
   * antes de decidir, y con todo arriba decidiría a ciegas. Sin esta prop la
   * pieza pinta ambas cosas juntas, como antes.
   */
  parte?: 'aviso' | 'decision';
  /**
   * Formatos requeridos que la actividad aún no ha cargado.
   *
   * Aprobar queda bloqueado mientras quede alguno: el bloque de documentos ya
   * avisa «Falta 1 de 1» justo encima, y dejar el botón activo debajo de ese
   * aviso era pedirle a quien aprueba que diera el visto bueno sin soporte.
   * Devolver sí sigue disponible, porque devolver por falta de soporte es
   * exactamente el caso legítimo.
   */
  faltanDocumentos?: number;
  /**
   * Lleva a la pantalla de revisión, que es el único sitio donde se decide.
   *
   * El aviso se lo ofrece a quien le toca aprobar: fuera de la revisión ya no
   * hay botones de aprobar ni devolver.
   */
  onRevisar?: () => void;
  /** Avisa de si hay decisión que tomar, a quien monta la columna. */
  onHayDecision?: (hay: boolean) => void;
  /**
   * Si la actividad tiene aprobadores configurados, hacia el contenedor.
   *
   * Lo necesita el panel de trabajo para nombrar su boton: donde alguien
   * revisa, registrar envia a aprobacion y decirlo antes de pulsar evita que
   * el gestor crea que ya cerro la actividad.
   */
  onRequiereAprobacion?: (requiere: boolean) => void;
  /**
   * Si la devolvieron y está esperando corrección, hacia el contenedor.
   *
   * El panel de abajo no consulta la aprobación, así que a una actividad
   * devuelta le seguía mostrando «Registrada» y como única salida «Anular».
   * Este bloque decía «vuelve a registrar la actividad» y abajo no había dónde:
   * quien la trabajó se quedaba sin camino para corregirla.
   */
  onDevuelta?: (devuelta: boolean) => void;
  /** Sube de valor cuando el panel de abajo cambia el tramite, para releerlo. */
  recargarToken?: number;
  /**
   * A dónde pasa el proceso si se aprueba, dicho en una línea.
   *
   * Como el «Radicador asignado» del módulo disciplinario: aprobar es un
   * traspaso, y decir a quién le llega lo hace visible antes de confirmar.
   */
  pasaA?: string | null;
}

const boton =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed';
const primario = `${boton} bg-[#003DA5] text-white hover:bg-[#00307f]`;
const secundario = `${boton} border border-slate-300 bg-white text-slate-700 hover:border-[#003DA5] hover:text-[#003DA5]`;
const campo =
  'w-full rounded-md border border-slate-300 px-2.5 py-2 text-[12px] text-slate-800 outline-none focus:border-[#003DA5]';

/**
 * El trámite de aprobación de una actividad, encima del panel que la trabaja.
 *
 * Va aquí y no dentro de cada panel por la misma razón por la que
 * `DocumentosDeLaActividad` vive en `DetalleProceso`: son treinta y ocho paneles,
 * ninguno conoce su propio numeral y el trámite es idéntico en todos. Montarlo
 * una vez evita repetirlo —y evita que se olvide en los que vengan después.
 *
 * No sustituye el botón con el que cada panel cierra su actividad: el del CDP
 * expide, el de garantías aprueba pólizas, y cada uno tiene su propia lógica.
 * Se suma como una capa de revisión sobre lo que el panel ya hace, que es
 * exactamente lo que el área pidió: que una actividad pueda necesitar visto
 * bueno sin que eso cambie cómo se ejecuta.
 *
 * Si el área no configuró aprobación para la actividad, no se pinta nada.
 */
export function AprobacionDeLaActividad({
  procesoId,
  numeral,
  onCambio,
  parte,
  faltanDocumentos = 0,
  onRevisar,
  onHayDecision,
  onRequiereAprobacion,
  onDevuelta,
  recargarToken,
  pasaA = null,
}: Props) {
  const a = usarAprobacion(procesoId, numeral, onCambio, recargarToken);
  const [motivo, setMotivo] = useState('');
  const [devolviendo, setDevolviendo] = useState(false);
  /**
   * Negando: motivo y soportes, como al devolver. Era un diálogo de una línea,
   * y la negativa es la decisión que más necesita sus documentos: no hay
   * vuelta en la que explicarla después.
   */
  const [negando, setNegando] = useState(false);
  /** Aprobando: abre lo que acompaña la aprobación, observaciones y soportes (113). */
  const [aprobando, setAprobando] = useState(false);
  const [comentario, setComentario] = useState('');
  /** Las correcciones marcadas que acompañan la devolución (migraciones 091 y 093). */
  const [soportes, setSoportes] = useState<File[]>([]);
  /** A quién se devuelve (149): quien envió, o un escalón de la cadena. */
  const [destino, setDestino] = useState<Destino>(null);

  /**
   * La firma es de quien aprueba, no de quien envió: cada quien firma su
   * propia acción (EFDS-2070). Devolver no la pide, porque no cierra nada.
   */
  const firma = useFirma(numeral, `Aprobar la actividad ${numeral}`);

  /*
   * En qué escalón va y cuál sigue (migración 101). La firma solo la pide la
   * aprobación definitiva, que es la que deja la actividad por buena; una
   * intermedia la pasa al siguiente escalón y no cierra nada.
   */
  const escalones = a.ronda?.escalones ?? [];
  const actual = escalones.find((e) => e.estado === 'PENDIENTE');
  // Tras una devolución dentro de la cadena (149) sigue quien la devolvió, no
  // el siguiente por número: el servidor lo calcula.
  const siguiente =
    a.ronda?.siguiente !== undefined
      ? (a.ronda.siguiente ?? undefined)
      : actual
        ? escalones.find((e) => e.orden > actual.orden)
        : undefined;
  const destinos = a.ronda?.destinos ?? [];
  const soloAQuienEnvio = destinos.length <= 1 && (destinos[0]?.escalon ?? null) === null;
  const puede = (accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR') => a.acciones.includes(accion);
  /*
   * El escalón intermedio que no puede devolver entrega sus correcciones al
   * pasar, y las carga a la vista antes de pulsar (MEJ-004 de QA, 03/12). El
   * que puede devolver —el abogado revisor de la 5.6.1— aprueba sin adjuntar:
   * lo que haya que corregir va con la devolución (BUG-013).
   */
  const conCorrecciones = pasaConCorrecciones(siguiente, a.acciones);
  const dialogo = useDialogo();
  /** Pasar sin adjuntos casi siempre es un olvido: se pregunta antes. */
  const empezarAAprobar = async () => {
    if (conCorrecciones && soportes.length === 0 && !(await dialogo.confirmar(SIN_CORRECCIONES))) return;
    setAprobando(true);
  };

  /*
   * Cada decisión pregunta antes qué va a pasar (AJU-009 de QA, 01/12):
   * aprobar, devolver y negar cambian el estado del proceso y bloquean o
   * mueven la actividad. Cancelar no toca nada.
   */
  const aprobar = async () => {
    const pregunta = siguiente ? confirmarPaso(numeral, siguiente) : confirmarAprobacion(numeral, pasaA);
    if (!(await dialogo.confirmar(pregunta))) return;
    const adjuntos = conCorrecciones ? soportes : [];
    // La firma es de la aprobación definitiva: en un escalón intermedio no se pide.
    return siguiente
      ? a.aprobar(undefined, comentario, adjuntos)
      : firma.conFirma((f) => a.aprobar(f, comentario, adjuntos));
  };

  const devolver = async () => {
    const aEscalon = destino === null ? null : (a.ronda?.destinos?.find((d) => d.escalon === destino)?.nombre ?? `el escalón ${destino}`);
    if (!(await dialogo.confirmar(confirmarDevolucion(numeral, aEscalon)))) return;
    return a.devolver(motivo, soportes, destino);
  };

  const negar = async () => {
    if (!(await dialogo.confirmar(confirmarNegativa(numeral)))) return;
    return a.negar(motivo, soportes);
  };

  const retirar = async () => {
    if (!(await dialogo.confirmar(confirmarRetiro(numeral)))) return;
    return a.retirar();
  };

  /**
   * Si hay algo que decidir aquí, hacia quien monta el bloque.
   *
   * Lo necesita la revisión para saber si dice en qué quedó: sin el aviso
   * pintaría «Ahora: …» junto a una decisión que todavía está pendiente.
   */
  const hayDecision =
    parte === 'decision' && !a.cargando && a.requiereAprobacion &&
    a.estado === 'EN_REVISION' && a.acciones.length > 0;

  React.useEffect(() => {
    onHayDecision?.(hayDecision);
  }, [hayDecision, onHayDecision]);

  React.useEffect(() => {
    if (a.cargando) return;
    onRequiereAprobacion?.(a.requiereAprobacion);
  }, [a.cargando, a.requiereAprobacion, onRequiereAprobacion]);

  React.useEffect(() => {
    if (a.cargando) return;
    onDevuelta?.(a.requiereAprobacion && a.estado === 'DEVUELTO');
  }, [a.cargando, a.requiereAprobacion, a.estado, onDevuelta]);

  // Mientras carga tampoco: un bloque que aparece tarde desplaza el panel
  // justo cuando el gestor ya empezó a leerlo.
  if (a.cargando || !a.requiereAprobacion) return null;

  const encabezado = (titulo: string, detalle?: React.ReactNode) => (
    <div className="flex items-start gap-2.5">
      <ClipboardCheck className="w-4 h-4 text-[#003DA5] mt-0.5 flex-shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[12.5px] font-bold text-slate-800 m-0">{titulo}</p>
        {detalle ? (
          <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">{detalle}</p>
        ) : null}
      </div>
    </div>
  );

  const marco = (tono: 'neutro' | 'espera' | 'ok' | 'aviso', hijos: React.ReactNode) => {
    const fondo = {
      neutro: 'border-gray-200 bg-slate-50',
      espera: 'border-blue-200 bg-blue-50',
      ok: 'border-emerald-200 bg-emerald-50',
      aviso: 'border-amber-200 bg-amber-50',
    }[tono];
    return (
      <div className={`rounded-xl border ${fondo} px-4 py-3.5 space-y-2.5 mb-3`}>{hijos}</div>
    );
  };

  const quien = a.quienAprueba.length
    ? `${a.quienAprueba.length === 1 ? 'La aprobará' : 'La aprobará alguno de'} ${a.quienAprueba.join(' o ')}.`
    : 'Aún no se ha designado quién la aprueba.';

  if (a.estado === 'APROBADO') {
    if (parte === 'decision') return null;
    return marco(
      'ok',
      <>
        {encabezado(
          'Actividad aprobada',
          a.decididaPor ? `La aprobó ${a.decididaPor}.` : undefined,
        )}

        <EscalonesDeLaRonda ronda={a.ronda} />

        {/* Aprobada no quiere decir que fuera a la primera: el recorrido
            explica por qué tardó lo que tardó. */}
        <HistorialRevisiones revisiones={a.revisiones} />
      </>,
    );
  }

  /*
   * Negada: no se vuelve a enviar y el proceso terminó. Se dice quién y por
   * qué, sin ofrecer corregir lo que ya nadie va a mirar.
   */
  if (a.estado === 'NEGADO') {
    if (parte === 'decision') return null;
    return marco(
      'aviso',
      <>
        {encabezado(
          `Negada${a.decididaPor ? ` por ${a.decididaPor}` : ''}`,
          a.observaciones ?? 'El proceso terminó con esta decisión.',
        )}
        <EscalonesDeLaRonda ronda={a.ronda} />
        <HistorialRevisiones revisiones={a.revisiones} />
      </>,
    );
  }

  if (a.estado === 'EN_REVISION') {
    // El aviso va encima del panel y la decisión al final de los documentos:
    // quien aprueba tiene que ver lo que le cargaron antes de resolver.
    if (parte === 'decision') {
      if (!a.acciones.length) return null;

      // Marco propio, y no el de los documentos: aprobar o devolver es el acto
      // que cierra la actividad, no un anexo más del expediente. Dentro de la
      // caja de adjuntos, bajo «Adjuntar otro documento», se leía como uno.
      return (
        <div className="rounded-xl border border-[#003DA5]/25 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
          <div className="flex items-start gap-2.5 px-4 py-3 bg-[#EFF5FF] border-b border-[#003DA5]/15">
            <ClipboardCheck
              className="w-4 h-4 text-[#003DA5] mt-0.5 flex-shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-bold text-[#00307f] m-0">Tu decisión</p>
              <p className="text-[11px] text-[#1E40AF]/80 m-0 mt-0.5">
                Sobre la actividad {numeral}
                {actual && escalones.length > 1
                  ? ` · escalón ${actual.orden} de ${escalones.length}: ${actual.nombre}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="px-4 py-3.5 space-y-2.5">
            <p
              className={`text-[11px] m-0 leading-relaxed ${
                faltanDocumentos > 0 ? 'text-amber-700 font-bold' : 'text-slate-500'
              }`}
            >
              {faltanDocumentos > 0
                ? `${
                    faltanDocumentos === 1
                      ? 'Falta un formato por cargar'
                      : `Faltan ${faltanDocumentos} formatos por cargar`
                  }. Puedes devolverla para que lo carguen.`
                : 'Revisa los documentos antes de resolver.'}
            </p>

            {/* Con escalones, aprobar aquí no cierra la actividad: la pasa al
                siguiente. Decirlo evita que crea que dio el visto bueno final. */}
            {siguiente && !devolviendo && !negando ? (
              <p className="text-[11.5px] text-slate-600 m-0 flex items-start gap-1.5">
                <ArrowRight className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  Si la apruebas, sigue el escalón {siguiente.orden}:{' '}
                  <strong className="text-slate-900">{siguiente.nombre}</strong>
                </span>
              </p>
            ) : null}

            {pasaA && !devolviendo && !negando && !siguiente ? (
              <p className="text-[11.5px] text-slate-600 m-0 flex items-start gap-1.5">
                <ArrowRight className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  Si la apruebas, pasa a: <strong className="text-slate-900">{pasaA}</strong>
                </span>
              </p>
            ) : null}

            {aprobando ? (
              <>
                <textarea
                  rows={3}
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  placeholder="Observaciones o concepto (opcional)"
                  aria-label="Observaciones de la aprobación"
                  className={campo}
                />
                {/* Las correcciones ya se cargaron a la vista, antes de pulsar
                    (MEJ-004): aquí solo se recuerdan. En la aprobación
                    definitiva y en el escalón que puede devolver no se adjunta
                    nada (AJU-006 del 14/11, BUG-013 del 03/12): corregir es
                    devolver, y la devolución sí lleva adjuntos. */}
                {conCorrecciones ? (
                  <p className="text-xs text-slate-600 m-0">
                    {soportes.length
                      ? `Correcciones que pasan: ${soportes.map((f) => f.name).join(', ')}.`
                      : 'Pasa sin archivos de corrección.'}
                  </p>
                ) : null}
                <p className="text-[11px] text-slate-500 m-0">
                  Lo que escribas queda en el historial de la revisión, con tu nombre.
                </p>
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    className={`${primario} justify-center w-full`}
                    onClick={aprobar}
                    disabled={a.guardando}
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                    {siguiente ? 'Confirmar' : 'Confirmar la aprobación'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAprobando(false)}
                    className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700 py-1"
                  >
                    Cancelar
                  </button>
                </div>
              </>
            ) : negando ? (
              <>
                <p className="text-[11.5px] text-red-700 m-0 leading-relaxed">
                  Negar no es devolver: no hay nada que corregir y el proceso termina aquí. Quien
                  la envió no podrá volver a enviarla.
                </p>
                <textarea
                  rows={3}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Por qué se niega: queda en el expediente y le llega a quien la envió"
                  aria-label="Motivo de la negativa"
                  className={campo}
                />
                <ElegirSoportes
                  archivos={soportes}
                  onCambio={setSoportes}
                  etiqueta="Documentos que fundan la negativa (opcional)"
                />
                <div className="flex flex-col gap-1.5">
                  <ConFaltantes falta={faltantes([!!motivo.trim(), 'Escribir por qué se niega'])} ancho>
                    <button
                      type="button"
                      className={`${secundario} justify-center w-full !border-red-300 !text-red-700 hover:!bg-red-50`}
                      onClick={negar}
                      disabled={a.guardando || !motivo.trim()}
                    >
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                      Negar la actividad
                    </button>
                  </ConFaltantes>
                  <button
                    type="button"
                    onClick={() => setNegando(false)}
                    className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700 py-1"
                  >
                    Cancelar
                  </button>
                </div>
              </>
            ) : devolviendo ? (
              <>
                <textarea
                  rows={3}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Qué debe corregirse"
                  aria-label="Observaciones de la devolución"
                  className={campo}
                />
                <DestinoDeDevolucion ronda={a.ronda} valor={destino} onCambio={setDestino} />
                <ElegirSoportes archivos={soportes} onCambio={setSoportes} />
                <div className="flex flex-col gap-1.5">
                  <ConFaltantes falta={faltantes([!!motivo.trim(), 'Escribir qué debe corregirse'])} ancho>
                    <button
                      type="button"
                      className={`${secundario} justify-center w-full`}
                      onClick={devolver}
                      disabled={a.guardando || !motivo.trim()}
                    >
                      <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Devolver
                    </button>
                  </ConFaltantes>
                  <button
                    type="button"
                    onClick={() => setDevolviendo(false)}
                    className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700 py-1"
                  >
                    Cancelar
                  </button>
                </div>
              </>
            ) : (
              /* Apilados y a todo el ancho: en una columna de 17rem, dos
                 botones en fila se parten a media palabra. */
              <div className="flex flex-col gap-1.5">
                {puede('APROBAR') && conCorrecciones ? (
                  <div>
                    <ElegirSoportes
                      archivos={soportes}
                      onCambio={setSoportes}
                      etiqueta="Correcciones de tu revisión"
                    />
                    <p className="text-xs text-slate-500 m-0 mt-1">
                      Cárgalas antes de pasar. Si no corregiste nada, puedes pasar sin adjuntar.
                    </p>
                  </div>
                ) : null}
                {puede('APROBAR') ? (
                  <ConFaltantes falta={faltanDocumentos > 0 ? [faltanDocumentos === 1 ? 'Cargar el formato que falta' : `Cargar los ${faltanDocumentos} formatos que faltan`] : null} ancho>
                    <button
                      type="button"
                      className={`${primario} justify-center w-full`}
                      // La firma es de la aprobación definitiva: en un escalón
                      // intermedio no se pide.
                      onClick={empezarAAprobar}
                      disabled={a.guardando || faltanDocumentos > 0}
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                      {conCorrecciones ? 'Pasar al siguiente escalón' : 'Aprobar'}
                    </button>
                  </ConFaltantes>
                ) : null}
                {puede('DEVOLVER') ? (
                  <button
                    type="button"
                    className={`${secundario} justify-center w-full`}
                    onClick={() => {
                      setDestino(destinoInicial(a.ronda));
                      setDevolviendo(true);
                    }}
                    disabled={a.guardando}
                  >
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {soloAQuienEnvio ? 'Devolver a quien la envió' : 'Devolver'}
                  </button>
                ) : null}
                {puede('NEGAR') ? (
                  <button
                    type="button"
                    className={`${secundario} justify-center w-full`}
                    onClick={() => setNegando(true)}
                    disabled={a.guardando}
                  >
                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    Negar
                  </button>
                ) : null}
              </div>
            )}

            {/* Las vueltas anteriores, plegadas: quien va a decidir necesita
                saber si ya pidió esto mismo antes y no se lo corrigieron. */}
            <HistorialRevisiones revisiones={a.revisiones} />
          </div>
          {firma.modal}
          {dialogo.elemento}
        </div>
      );
    }

    return marco(
      'espera',
      <>
        {encabezado(
          actual && escalones.length > 1
            ? `En revisión · escalón ${actual.orden} de ${escalones.length}`
            : 'En revisión · pendiente de aprobación',
          a.acciones.length
            ? // Aquí cae también quien la trabajó, si tiene el rol: aprobar lo
              // propio dejó de estar bloqueado.
              'Te toca resolverla en la pantalla de revisión.'
            : a.motivo
              ? a.motivo
              : a.quienAprueba.length
                ? `Espera a ${a.quienAprueba.join(' o ')}.`
                : undefined,
        )}

        <EscalonesDeLaRonda ronda={a.ronda} />

        {a.acciones.length > 0 && onRevisar ? (
          <button type="button" className={primario} onClick={onRevisar}>
            <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Abrir la revisión
          </button>
        ) : null}

        {/* Quien la envió puede retirarla mientras nadie la ha resuelto: sin
            esto tendría que pedirle al aprobador que se la devuelva para
            corregir un error que él mismo ya vio. */}
        {a.esMia ? (
          <button type="button" className={secundario} onClick={retirar} disabled={a.guardando}>
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Retirar de aprobación
          </button>
        ) : null}
        {dialogo.elemento}
      </>,
    );
  }

  // En los demás estados solo hay aviso: no hay nada que decidir abajo.
  if (parte === 'decision') return null;

  // BORRADOR y DEVUELTO comparten pantalla: en ambos el gestor trabaja la
  // actividad abajo y la envía desde aquí. Lo único que cambia es que en la
  // devuelta hay que decirle qué corregir.
  /** La retiró quien la envió: vuelve a borrador con su trabajo intacto. */
  const retirada = a.estado === 'BORRADOR' && a.ronda?.estado === 'RETIRADA' && a.esMia;

  /*
   * Sin enviar todavía y sin nada que corregir, esto es solo un dato: quién la
   * aprobará. En tarjeta, encima del formulario, se leía antes que el trabajo
   * mismo y empujaba la actividad hacia abajo; en una línea basta.
   */
  if (a.estado === 'BORRADOR' && !retirada && !a.revisiones.length) {
    return (
      <p className="flex items-start gap-1.5 text-[11.5px] text-slate-600 m-0 mb-3 px-1">
        <ClipboardCheck className="w-3.5 h-3.5 flex-shrink-0 mt-px text-slate-400" aria-hidden="true" />
        <span>
          <strong className="font-bold text-slate-700">Requiere aprobación.</strong> {quien} Se envía sola
          al registrar la actividad.
        </span>
      </p>
    );
  }

  return marco(
    a.estado === 'DEVUELTO' ? 'aviso' : 'neutro',
    <>
      {a.estado === 'DEVUELTO' && a.observaciones
        ? encabezado(
            `Devuelta${a.decididaPor ? ` por ${a.decididaPor}` : ''}`,
            a.observaciones,
          )
        : encabezado('Esta actividad requiere aprobación', quien)}

      {/* Hasta dónde llegó la ronda devuelta: quién ya la había aprobado y en
          qué escalón se devolvió. Al reenviarla empieza otra vez desde el 1. */}
      {a.estado === 'DEVUELTO' ? <EscalonesDeLaRonda ronda={a.ronda} /> : null}

      {/* Las vueltas anteriores, para el gestor que corrige: si ya se la
          devolvieron por lo mismo dos veces, conviene que lo vea antes de
          volver a enviarla. */}
      <HistorialRevisiones revisiones={a.revisiones} />

      {/* Sin boton: la actividad se envia al registrarla, abajo. Tener aqui un
          envio aparte permitia mandar a revision una actividad vacia —este
          bloque no sabe si el trabajo esta hecho, y el de abajo si—, y dejaba
          dos formas de cerrar la misma actividad que se ignoraban entre si. */}
      <p className="text-[11.5px] text-slate-600 m-0">
        {a.estado === 'DEVUELTO'
          ? (a.ronda?.escalones.length ?? 0) > 1
            ? 'Corrige lo señalado abajo y vuelve a registrar la actividad: se envía de nuevo y la revisión empieza otra vez desde el escalón 1.'
            : 'Corrige lo señalado abajo y vuelve a registrar la actividad: con eso se envía de nuevo.'
          : retirada
            ? 'La retiraste de aprobación. Si cambias algo abajo se envía sola; si no hay nada que cambiar, vuelve a enviarla desde aquí.'
            : 'Se envía sola al registrar la actividad, abajo.'}
      </p>

      {/* Retirada, el trabajo de abajo ya estaba hecho y muchos paneles no
          ofrecen rehacerlo —el CDP de la 4.2 sigue cargado y no hay qué volver
          a registrar—: sin este botón la actividad se quedaba en borrador y el
          flujo, detenido. Solo tras un retiro: ahí ya se envió una vez con el
          trabajo completo, que es lo que este bloque no sabe comprobar. */}
      {retirada ? (
        <button type="button" className={primario} onClick={a.enviar} disabled={a.guardando}>
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          Volver a enviar a aprobación
        </button>
      ) : null}

      {a.estado === 'DEVUELTO' && a.quienAprueba.length ? (
        <p className="text-[11px] text-slate-500 m-0">{quien}</p>
      ) : null}
    </>,
  );
}
