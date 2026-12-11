import React, { useEffect, useState } from 'react';
import { Check, Download, FileSignature, Paperclip, PenLine, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  DatosContrato,
  DatosFirmas,
  EstadoContratoProceso,
  EvidenciaFirmaOtp,
  ParteFirmante,
  TipoPersonaContratista,
  UnidadPlazo,
} from '../../types';
import {
  Aviso,
  Ayuda,
  Boton,
  BotonSecundario,
  campo,
  Marco,
  Pendiente,
  SelectorArchivo,
  Titulo,
} from '../shared/PiezasPanel';
import { fechaLarga, hoyEnBogota, momento } from '../shared/fechas';
import { useFirma } from '../shared/useFirma';
import { useDialogo } from '../shared/useDialogo';

interface Props {
  procesoId: string;
  onCambio?: () => void;
}

const NUMERAL = '8.1';

const pesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

/**
 * Las partes que firman en este registro, cada una con quién firmó por ella, y
 * una sola fecha y una sola evidencia para todas (AJU-001 de QA, 17/11): si el
 * contrato firmado es un mismo documento, se carga una vez. Las partes que se
 * ofrecen son las pendientes: el servidor dice cuáles y la pantalla no las
 * adivina.
 */
const FIRMA_VACIA = {
  partes: [] as ParteFirmante[],
  nombres: { ORDENADOR: '', CONTRATISTA: '' } as Record<ParteFirmante, string>,
  fechaFirma: hoyEnBogota(),
};

const ETIQUETA_PARTE: Record<ParteFirmante, string> = {
  ORDENADOR: 'Ordenador del gasto',
  CONTRATISTA: 'Contratista',
};

/** Estado inicial del formulario; también sirve para limpiarlo al terminar. */
const VACIO = {
  tipologia: '',
  numero: '',
  objeto: '',
  valor: '',
  /** Sesión de QA del 04/11: un número con su unidad, o una fecha cierta. */
  plazoForma: 'UNIDAD' as 'UNIDAD' | 'FECHA',
  plazoCantidad: '',
  plazoUnidad: 'DIAS' as UnidadPlazo,
  plazoFechaFin: '',
  contratistaDocumento: '',
  contratistaNombre: '',
  contratistaTipo: 'NATURAL' as TipoPersonaContratista,
};

/**
 * Actividad 8.1 · Contrato electrónico y aceptación (EFDS-1161).
 *
 * El sistema no redacta la minuta: ofrece el formato del SIG de la tipología,
 * se diligencia fuera y se sube el documento resultante. Después se registra si
 * el proponente lo acepta y las firmas de las dos partes; la actividad termina
 * con la segunda firma.
 */
export function PanelContrato({ procesoId, onCambio }: Props) {
  const dialogo = useDialogo();
  /*
   * No se llama `firma`: ese nombre ya lo usa el estado de la firma física del
   * contrato (ordenador/contratista), un concepto distinto (EFDS-2070).
   */
  const firmaOtp = useFirma(NUMERAL, 'Registrar la última firma del contrato');
  const [estado, setEstado] = useState<EstadoContratoProceso | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [generando, setGenerando] = useState(false);

  const [datos, setDatos] = useState(VACIO);
  const [minuta, setMinuta] = useState<File | null>(null);
  const [aceptante, setAceptante] = useState('');

  const [firmando, setFirmando] = useState(false);
  const [firma, setFirma] = useState(FIRMA_VACIA);
  const [evidencia, setEvidencia] = useState<File | null>(null);

  const leer = () =>
    contratacionService
      .contrato(procesoId)
      .then((respuesta) => {
        setEstado(respuesta);
        setError(null);
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setCargando(false));

  useEffect(() => {
    setCargando(true);
    leer();
  }, [procesoId]);

  const limpiar = () => {
    setDatos(VACIO);
    setMinuta(null);
    setGenerando(false);
  };

  const cambiar = (clave: keyof typeof VACIO, valor: string) =>
    setDatos((previo) => ({ ...previo, [clave]: valor }));

  const generar = async () => {
    if (!minuta) return;

    const cuerpo: DatosContrato = {
      tipologia: datos.tipologia,
      numero: datos.numero.trim(),
      objeto: datos.objeto.trim(),
      valor: Number(datos.valor),
      contratistaDocumento: datos.contratistaDocumento.trim(),
      contratistaNombre: datos.contratistaNombre.trim(),
      contratistaTipo: datos.contratistaTipo,
      ...(datos.plazoForma === 'UNIDAD' && datos.plazoCantidad
        ? { plazoUnidad: datos.plazoUnidad, plazoCantidad: Number(datos.plazoCantidad) }
        : {}),
      ...(datos.plazoForma === 'FECHA' && datos.plazoFechaFin ? { plazoFechaFin: datos.plazoFechaFin } : {}),
    };

    setGuardando(true);
    try {
      setEstado(await contratacionService.generarContrato(procesoId, cuerpo, minuta));
      limpiar();
      toast.success('Contrato generado; falta que el proponente lo acepte');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const aceptar = async () => {
    const nombre = aceptante.trim();
    if (!nombre) {
      toast.error('Escribe quién acepta en nombre del proponente');
      return;
    }

    setGuardando(true);
    try {
      setEstado(
        await contratacionService.aceptarContrato(procesoId, nombre),
      );
      setAceptante('');
      toast.success('Aceptación registrada; faltan las firmas de las dos partes');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const limpiarFirma = () => {
    setFirma(FIRMA_VACIA);
    setEvidencia(null);
    setFirmando(false);
  };

  const alternarParte = (parte: ParteFirmante) =>
    setFirma((previo) => ({
      ...previo,
      partes: previo.partes.includes(parte)
        ? previo.partes.filter((p) => p !== parte)
        : [...previo.partes, parte],
    }));

  const nombrar = (parte: ParteFirmante, nombre: string) =>
    setFirma((previo) => ({ ...previo, nombres: { ...previo.nombres, [parte]: nombre } }));

  const firmaCompleta =
    firma.partes.length > 0 &&
    firma.partes.every((p) => firma.nombres[p].trim()) &&
    !!firma.fechaFirma &&
    !!evidencia;

  const registrarFirma = async (firmaOtpEvidencia?: EvidenciaFirmaOtp) => {
    if (!evidencia || !firma.partes.length) return;

    const cuerpo: DatosFirmas = { fechaFirma: firma.fechaFirma };
    if (firma.partes.includes('ORDENADOR')) cuerpo.ordenadorNombre = firma.nombres.ORDENADOR.trim();
    if (firma.partes.includes('CONTRATISTA')) cuerpo.contratistaNombre = firma.nombres.CONTRATISTA.trim();

    setGuardando(true);
    try {
      const respuesta = await contratacionService.firmarContratoVarias(
        procesoId,
        cuerpo,
        evidencia,
        firmaOtpEvidencia,
      );
      setEstado(respuesta);
      limpiarFirma();
      toast.success(
        respuesta.perfeccionado
          ? 'Contrato perfeccionado: firmaron las dos partes'
          : 'Firma registrada; falta la de la otra parte',
      );
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const rechazar = async () => {
    // Los dos datos en un solo diálogo y no encadenados: con dos `prompt`
    // seguidos, cancelar el segundo tiraba a la basura lo escrito en el
    // primero sin decirlo.
    const datos = await dialogo.pedirDatos({
      titulo: 'Registrar el rechazo de la minuta',
      descripcion: 'El proponente no acepta la minuta. Queda registrado y se puede generar una nueva.',
      confirmar: 'Registrar el rechazo',
      tono: 'peligro',
      campos: [
        {
          nombre: 'quien',
          etiqueta: 'Quién rechaza, en nombre del proponente',
          multilinea: false,
          placeholder: 'Nombre y calidad en que actúa',
        },
        {
          nombre: 'motivo',
          etiqueta: 'Por qué no acepta la minuta',
          placeholder: 'La cláusula de pago no corresponde a lo ofertado…',
        },
      ],
    });
    if (!datos) return;
    const { quien, motivo } = datos;

    setGuardando(true);
    try {
      setEstado(await contratacionService.rechazarContrato(procesoId, quien, motivo));
      toast.success('Rechazo registrado; puedes generar una nueva minuta');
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
        <p className="text-[11.5px] text-slate-400 m-0">Cargando el contrato…</p>
      </Marco>
    );
  }

  if (error || !estado) {
    return (
      <Marco>
        <Aviso tono="error" titulo="No se pudo cargar la actividad">
          {error ?? 'Inténtalo de nuevo en un momento.'}
        </Aviso>
      </Marco>
    );
  }

  const contrato = estado.contrato;
  /**
   * Qué falta para poder registrar, en el mismo orden del formulario.
   *
   * Se dice y no solo se apaga el botón: con todos los campos visiblemente
   * llenos, un botón gris sin explicación deja al usuario sin saber qué
   * corregir. El objeto es el caso claro —el servidor exige diez caracteres y
   * eso no se adivina mirando la pantalla.
   */
  const faltantes: string[] = [];
  if (!datos.tipologia) faltantes.push('elige la tipología del contrato');
  if (!datos.numero.trim()) faltantes.push('escribe el número del contrato');
  if (datos.objeto.trim().length < 10) {
    faltantes.push('describe el objeto del contrato con al menos 10 caracteres');
  }
  if (!(Number(datos.valor) > 0)) faltantes.push('registra un valor mayor que cero');
  if (
    datos.plazoForma === 'UNIDAD' &&
    datos.plazoCantidad &&
    !(Number.isInteger(Number(datos.plazoCantidad)) && Number(datos.plazoCantidad) > 0)
  ) {
    faltantes.push('el plazo debe ser un número entero mayor que cero');
  }
  if (!datos.contratistaDocumento.trim()) faltantes.push('escribe el documento del contratista');
  if (!datos.contratistaNombre.trim()) faltantes.push('escribe el nombre del contratista');
  if (!minuta) faltantes.push('adjunta la minuta diligenciada');

  const completo = faltantes.length === 0;

  return (
    <Marco>
      <Titulo>Contrato electrónico</Titulo>
      <Ayuda>
        Descarga el formato de la tipología, diligéncialo y sube la minuta firmada. La
        actividad termina cuando el proponente acepta y firman el ordenador del gasto y el
        contratista.
      </Ayuda>

      {/* Por qué no se puede todavía, en vez de un botón apagado sin explicación. */}
      {estado.desierto && !contrato ? (
        <Aviso tono="aviso" titulo="El proceso se declaró desierto">
          {estado.motivoNoAdjudicado}. Si la declaratoria se revoca, el contrato se puede elaborar.
        </Aviso>
      ) : !estado.adjudicado && !contrato ? (
        <Pendiente
          falta="7.3"
          texto={`El contrato se elabora sobre un proceso ya adjudicado: ${
            estado.motivoNoAdjudicado ?? 'todavía no lo está'
          }.`}
        />
      ) : null}

      {/* Los formatos del SIG de esta actividad, para descargarlos y diligenciarlos. */}
      {estado.formatos.length > 0 && !contrato ? (
        <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-2">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">Formatos de la actividad</p>
          {estado.formatos
            .filter((formato) => formato.archivoUrl)
            .map((formato) => (
              <a
                key={formato.id}
                href={contratacionService.urlDescarga(formato.archivoUrl!)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#003DA5] hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                {formato.nombre} ({formato.codigo} v{formato.version})
              </a>
            ))}
        </div>
      ) : null}

      {contrato ? (
        <>
          <div
            className={`rounded-lg border px-3.5 py-3 ${
              contrato.estado === 'ACEPTADO'
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-gray-200 bg-white'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <FileSignature
                className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                  contrato.estado === 'ACEPTADO' ? 'text-emerald-900' : 'text-slate-500'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[12.5px] font-bold m-0 break-words ${
                    contrato.estado === 'ACEPTADO' ? 'text-emerald-900' : 'text-slate-800'
                  }`}
                >
                  Contrato {contrato.numero} · {contrato.tipologiaNombre}
                </p>
                <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed break-words">
                  {contrato.contratista.nombre} ({contrato.contratista.documento}) ·{' '}
                  {pesos.format(contrato.valor)}
                  {contrato.plazoTexto
                    ? ` · ${contrato.plazoTexto}`
                    : contrato.plazoDias
                      ? ` · ${contrato.plazoDias} días`
                      : ''}
                </p>
                <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed break-words">
                  {contrato.objeto}
                </p>
                {contrato.minuta?.url ? (
                  <a
                    href={contratacionService.urlDescarga(contrato.minuta.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 mt-1.5 text-[11.5px] font-bold text-[#003DA5] hover:underline"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    {contrato.minuta.nombre}
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          {contrato.estado !== 'GENERADO' ? (
            // Aceptado, perfeccionado o legalizado: la respuesta ya está dada y
            // el formulario no vuelve. Reabrirla contradiría el expediente.
            <Aviso tono="ok" titulo="El proponente aceptó el contrato">
              Aceptado por {contrato.aceptadoPor}
              {contrato.aceptadoAt ? ` el ${momento(contrato.aceptadoAt)}` : ''}.
              {estado?.perfeccionado
                ? ' Firmado por las dos partes.'
                : ' Falta registrar las firmas para terminar la actividad.'}
            </Aviso>
          ) : (
            <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
              <p className="text-[12.5px] font-bold text-slate-800 m-0">
                Respuesta del proponente
              </p>
              <Ayuda>
                Se registra quién acepta en nombre del proponente, que no es quien opera el
                sistema.
              </Ayuda>

              <div>
                <label
                  htmlFor="contrato-aceptante"
                  className="block text-xs font-bold text-gray-600 mb-1.5"
                >
                  Quién acepta <span className="text-red-600">*</span>
                </label>
                <input
                  id="contrato-aceptante"
                  type="text"
                  value={aceptante}
                  onChange={(e) => setAceptante(e.target.value)}
                  placeholder="Nombre del representante del proponente"
                  className={campo}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Boton
                  icono={<Check className="w-3.5 h-3.5" strokeWidth={3} />}
                  disabled={guardando || !aceptante.trim()}
                  falta={!aceptante.trim() ? ['Escribir el nombre de quien acepta'] : []}
                  onClick={aceptar}
                >
                  Registrar la aceptación
                </Boton>
                <BotonSecundario
                  icono={<Undo2 className="w-3.5 h-3.5" />}
                  disabled={guardando}
                  onClick={rechazar}
                >
                  No acepta la minuta
                </BotonSecundario>
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* Suscripción: las dos firmas y el sello de perfeccionamiento (EFDS-1162).
          Va dentro del mismo panel y no en uno aparte porque es el mismo
          contrato en otro momento; separarlo obligaría a saltar de pantalla
          para un solo trámite. */}
      {contrato && contrato.estado !== 'RECHAZADO' && contrato.estado !== 'GENERADO' ? (
        <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">Suscripción del contrato</p>
          <Ayuda>
            Firman el ordenador del gasto y el contratista. Con las dos firmas el contrato queda
            perfeccionado.
          </Ayuda>

          {estado.firmas.map((firma) => (
            <div
              key={firma.parte}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2.5"
            >
              <Check className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-900" strokeWidth={3} />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-emerald-900 m-0 break-words">
                  {ETIQUETA_PARTE[firma.parte]} · {firma.firmanteNombre}
                </p>
                <p className="text-[11.5px] text-emerald-900 m-0 mt-0.5 leading-relaxed">
                  Firmó el {fechaLarga(firma.fechaFirma)}
                  {firma.registradaPor ? ` · registró ${firma.registradaPor}` : ''}
                </p>
              </div>
            </div>
          ))}

          {estado.perfeccionado ? (
            <Aviso tono="ok" titulo="Contrato perfeccionado">
              Las dos partes firmaron
              {contrato.perfeccionadoAt ? ` el ${momento(contrato.perfeccionadoAt)}` : ''}. Con
              esto el contrato queda suscrito y puede legalizarse.
            </Aviso>
          ) : null}

          {/* Qué falta, dicho por el servidor: la pantalla no conoce la lista
              de partes ni cómo se compara. */}
          {estado.puedeFirmar && estado.partesPendientes.length > 0 && !firmando ? (
            <Boton
              icono={<PenLine className="w-3.5 h-3.5" />}
              onClick={() => {
                // Se abre con todas las partes que faltan marcadas: lo común es
                // que las dos firmen el mismo documento. El contratista llega
                // con el nombre que tiene el contrato.
                setFirma({
                  ...FIRMA_VACIA,
                  fechaFirma: hoyEnBogota(),
                  partes: [...estado.partesPendientes],
                  nombres: { ORDENADOR: '', CONTRATISTA: contrato.contratista?.nombre ?? '' },
                });
                setFirmando(true);
              }}
            >
              {estado.partesPendientes.length > 1
                ? 'Registrar las firmas'
                : `Registrar la firma de ${ETIQUETA_PARTE[estado.partesPendientes[0]].toLowerCase()}`}
            </Boton>
          ) : null}

          {estado.puedeFirmar && firmando ? (
            <div className="rounded-lg border border-gray-200 bg-slate-50 px-3.5 py-3 space-y-3">
              <fieldset className="m-0 p-0 border-0 space-y-2">
                <legend className="block text-xs font-bold text-gray-600 mb-1.5">
                  Quiénes firman <span className="text-red-600">*</span>
                </legend>
                {estado.partesPendientes.map((parte) => {
                  const marcada = firma.partes.includes(parte);
                  return (
                    <div key={parte} className="rounded-lg border border-gray-200 bg-white px-3 py-2 space-y-2">
                      <label className="flex items-center gap-2 text-[13px] font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={marcada}
                          onChange={() => alternarParte(parte)}
                        />
                        {ETIQUETA_PARTE[parte]}
                      </label>
                      {marcada ? (
                        <div>
                          <label
                            htmlFor={`firma-nombre-${parte}`}
                            className="block text-xs font-bold text-gray-600 mb-1"
                          >
                            Nombre del firmante <span className="text-red-600">*</span>
                          </label>
                          <input
                            id={`firma-nombre-${parte}`}
                            type="text"
                            value={firma.nombres[parte]}
                            onChange={(e) => nombrar(parte, e.target.value)}
                            className={campo}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {estado.partesPendientes.length > 1 ? (
                  <p className="text-xs text-slate-500 m-0">
                    Si cada parte firmó un documento distinto, desmarca una y registra cada firma con
                    su propio soporte.
                  </p>
                ) : null}
              </fieldset>

              <div>
                <label
                  htmlFor="firma-fecha"
                  className="block text-xs font-bold text-gray-600 mb-1.5"
                >
                  Fecha de la firma <span className="text-red-600">*</span>
                </label>
                <input
                  id="firma-fecha"
                  type="date"
                  value={firma.fechaFirma}
                  onChange={(e) => setFirma((previo) => ({ ...previo, fechaFirma: e.target.value }))}
                  className={campo}
                />
              </div>

              <SelectorArchivo
                id="firma-evidencia"
                etiqueta={firma.partes.length > 1 ? 'Evidencia de las firmas' : 'Evidencia de la firma'}
                ayuda={
                  firma.partes.length > 1
                    ? 'Un solo documento para las dos partes: el contrato firmado o el soporte del acto.'
                    : 'El documento firmado o el soporte del acto. Sin respaldo el registro no sirve de prueba.'
                }
                archivo={evidencia}
                onElegir={setEvidencia}
              />

              <div className="flex flex-wrap gap-2">
                <Boton
                  icono={<PenLine className="w-3.5 h-3.5" />}
                  disabled={guardando || !firmaCompleta}
                  falta={[...(firma.partes.length ? [] : ['Marcar al menos una parte que firma']), ...firma.partes.filter((p) => !firma.nombres[p].trim()).map((p) => `Escribir el nombre del firmante de ${ETIQUETA_PARTE[p].toLowerCase()}`), ...(firma.fechaFirma ? [] : ['Indicar la fecha de la firma']), ...(evidencia ? [] : ['Adjuntar la evidencia de la firma'])]}
                  onClick={() =>
                    // El registro que completa las firmas es el que cierra la
                    // 8.1: si la actividad exige firma OTP, se pide ahí.
                    estado?.partesPendientes.every((p) => firma.partes.includes(p))
                      ? firmaOtp.conFirma(registrarFirma)
                      : registrarFirma()
                  }
                >
                  {firma.partes.length > 1 ? 'Registrar las firmas' : 'Registrar la firma'}
                </Boton>
                <BotonSecundario
                  icono={<Undo2 className="w-3.5 h-3.5" />}
                  disabled={guardando}
                  onClick={limpiarFirma}
                >
                  Cancelar
                </BotonSecundario>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {estado.puedeGenerar && !generando ? (
        <Boton
          icono={<FileSignature className="w-3.5 h-3.5" />}
          onClick={() => {
            // El contrato parte de lo que fijó el acto de la 7.3: a quién y por
            // cuánto. El servidor rechaza el que se aparte de él.
            const acto = estado.adjudicacion;
            if (acto) {
              setDatos((previo) => ({
                ...previo,
                valor: acto.valor != null ? String(acto.valor) : previo.valor,
                // Sin acto (Persona Natural, 165) el contratista se escribe aquí.
                contratistaNombre: acto.contratista.nombre || previo.contratistaNombre,
                contratistaDocumento: acto.contratista.documento ?? previo.contratistaDocumento,
                contratistaTipo: acto.contratista.tipo ?? previo.contratistaTipo,
              }));
            }
            setGenerando(true);
          }}
        >
          Generar el contrato
        </Boton>
      ) : null}

      {estado.puedeGenerar && generando ? (
        <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">Nuevo contrato</p>

          <div>
            <label
              htmlFor="contrato-tipologia"
              className="block text-xs font-bold text-gray-600 mb-1.5"
            >
              Tipología <span className="text-red-600">*</span>
            </label>
            <select
              id="contrato-tipologia"
              value={datos.tipologia}
              onChange={(e) => cambiar('tipologia', e.target.value)}
              className={campo}
            >
              <option value="">Elige la tipología del contrato</option>
              {estado.tipologias.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="contrato-numero"
                className="block text-xs font-bold text-gray-600 mb-1.5"
              >
                Número <span className="text-red-600">*</span>
              </label>
              <input
                id="contrato-numero"
                type="text"
                value={datos.numero}
                onChange={(e) => cambiar('numero', e.target.value)}
                placeholder="CTO-2026-001"
                className={campo}
              />
            </div>
            <div>
              <label
                htmlFor="contrato-valor"
                className="block text-xs font-bold text-gray-600 mb-1.5"
              >
                Valor <span className="text-red-600">*</span>
              </label>
              <input
                id="contrato-valor"
                type="number"
                min={1}
                value={datos.valor}
                onChange={(e) => cambiar('valor', e.target.value)}
                className={campo}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="contrato-objeto"
              className="block text-xs font-bold text-gray-600 mb-1.5"
            >
              Objeto <span className="text-red-600">*</span>
            </label>
            <textarea
              id="contrato-objeto"
              rows={2}
              value={datos.objeto}
              onChange={(e) => cambiar('objeto', e.target.value)}
              placeholder="Qué se contrata"
              className={campo}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="contrato-documento"
                className="block text-xs font-bold text-gray-600 mb-1.5"
              >
                Documento del contratista <span className="text-red-600">*</span>
              </label>
              <input
                id="contrato-documento"
                type="text"
                value={datos.contratistaDocumento}
                onChange={(e) => cambiar('contratistaDocumento', e.target.value)}
                className={campo}
              />
            </div>
            <div>
              <label
                htmlFor="contrato-plazo-forma"
                className="block text-xs font-bold text-gray-600 mb-1.5"
              >
                Plazo
              </label>
              <select
                id="contrato-plazo-forma"
                value={datos.plazoForma}
                onChange={(e) => cambiar('plazoForma', e.target.value)}
                className={campo}
              >
                <option value="UNIDAD">Número y unidad de tiempo</option>
                <option value="FECHA">Hasta una fecha cierta</option>
              </select>
            </div>
          </div>

          {/* Sesión de QA del 04/11 (EFDS-1162): la minuta dice «seis meses» o
              «hasta el 31 de diciembre», no siempre un número de días. */}
          {datos.plazoForma === 'UNIDAD' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="contrato-plazo"
                  className="block text-xs font-bold text-gray-600 mb-1.5"
                >
                  Duración
                </label>
                <input
                  id="contrato-plazo"
                  type="number"
                  min={1}
                  step={1}
                  value={datos.plazoCantidad}
                  onChange={(e) => cambiar('plazoCantidad', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label
                  htmlFor="contrato-plazo-unidad"
                  className="block text-xs font-bold text-gray-600 mb-1.5"
                >
                  Unidad
                </label>
                <select
                  id="contrato-plazo-unidad"
                  value={datos.plazoUnidad}
                  onChange={(e) => cambiar('plazoUnidad', e.target.value)}
                  className={campo}
                >
                  <option value="DIAS">Días</option>
                  <option value="MESES">Meses</option>
                  <option value="ANIOS">Años</option>
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="contrato-plazo-fecha"
                className="block text-xs font-bold text-gray-600 mb-1.5"
              >
                Vence el
              </label>
              <input
                id="contrato-plazo-fecha"
                type="date"
                value={datos.plazoFechaFin}
                onChange={(e) => cambiar('plazoFechaFin', e.target.value)}
                className={campo}
              />
              <p className="text-[11px] text-slate-500 m-0 mt-1 leading-relaxed">
                Por ejemplo, «hasta el 31 de diciembre». Desde el acta de inicio se cuenta en días.
              </p>
            </div>
          )}

          <div>
            <label
              htmlFor="contrato-contratista"
              className="block text-xs font-bold text-gray-600 mb-1.5"
            >
              Nombre o razón social <span className="text-red-600">*</span>
            </label>
            <input
              id="contrato-contratista"
              type="text"
              value={datos.contratistaNombre}
              onChange={(e) => cambiar('contratistaNombre', e.target.value)}
              className={campo}
            />
          </div>

          <div>
            <label
              htmlFor="contrato-tipo"
              className="block text-xs font-bold text-gray-600 mb-1.5"
            >
              Tipo de persona <span className="text-red-600">*</span>
            </label>
            <select
              id="contrato-tipo"
              value={datos.contratistaTipo}
              onChange={(e) => cambiar('contratistaTipo', e.target.value)}
              className={campo}
            >
              <option value="NATURAL">Persona natural</option>
              <option value="JURIDICA">Persona jurídica</option>
            </select>
            {/* Se dice aquí porque es la razón por la que se pregunta. */}
            <p className="text-[11px] text-slate-500 m-0 mt-1 leading-relaxed">
              Si es persona natural, la legalización exigirá el registro de la ARL.
            </p>
          </div>

          <SelectorArchivo
            id="contrato-minuta"
            etiqueta="Minuta diligenciada"
            ayuda="Descarga el formato de la tipología, diligéncialo y súbelo aquí."
            archivo={minuta}
            onElegir={setMinuta}
          />

          <div className="flex flex-wrap gap-2">
            <Boton
              icono={<FileSignature className="w-3.5 h-3.5" />}
              disabled={guardando || !completo}
              // Qué falta, en el icono de información, en vez de un botón gris que no explica nada.
              falta={faltantes.map((f) => f.charAt(0).toUpperCase() + f.slice(1))}
              onClick={generar}
            >
              Registrar el contrato
            </Boton>
            <BotonSecundario
              icono={<Undo2 className="w-3.5 h-3.5" />}
              disabled={guardando}
              onClick={limpiar}
            >
              Cancelar
            </BotonSecundario>
          </div>
        </div>
      ) : null}
      {firmaOtp.modal}
      {dialogo.elemento}
    </Marco>
  );
}
