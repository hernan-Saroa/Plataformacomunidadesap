import React, { useEffect, useState } from 'react';
import { BellRing, Check, Eye, Mail, Paperclip, Plus, Send, Trash2, Undo2, UserCheck, Users } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  ApoyoSupervision,
  DatosReasignacion,
  DatosSupervisor,
  EstadoSupervision,
  EvidenciaFirmaOtp,
  ResultadoCorreoSupervisor,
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
import { ElegirSoportes } from '../shared/ElegirSoportes';
import { fechaLarga, hoyEnBogota, momento } from '../shared/fechas';
import { useFirma } from '../shared/useFirma';
import { faltantes, minimoCaracteres } from '../shared/InfoAyuda';

interface Props {
  procesoId: string;
  onCambio?: () => void;
}

const NUMERAL_SUPERVISOR = '8.2';
const NUMERAL_REASIGNACION = '9.3';

/** Lo que admite el correo al supervisor: el acto es ofimático; los documentos, también imágenes. */
const FORMATOS_CORREO = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg';

/**
 * Lo que se le dice a quien designa sobre el correo (124): si salió, a quién,
 * y lo que no cupo; si no, por qué y qué hacer.
 */
function avisarDelCorreo(correo: ResultadoCorreoSupervisor | undefined, hecho: string) {
  if (!correo) {
    toast.success(hecho);
    return;
  }
  if (correo.enviado) {
    toast.success(
      `${hecho}; se le envió el correo a ${correo.para}${
        correo.copias?.length ? `, con copia a ${correo.copias.join(', ')}` : ''
      }`,
    );
    if (correo.quedanFuera.length) {
      toast.warning(
        `No cupieron en el correo (25 MB): ${correo.quedanFuera.join(', ')}. Quedan en el expediente.`,
      );
    }
    return;
  }
  toast.warning(`${hecho}, pero el correo no salió: ${correo.motivo}. Reenvíalo o avísale por fuera.`);
}

const VACIO = {
  nombre: '',
  cargo: '',
  email: '',
  fechaDesignacion: hoyEnBogota(),
};

type DatosDelFormulario = typeof VACIO;

/** Lo que dice el acto sobre el supervisor, escrito a mano (136). */
const delFormulario = (datos: DatosDelFormulario) => ({
  nombre: datos.nombre.trim(),
  fechaDesignacion: datos.fechaDesignacion,
  ...(datos.cargo.trim() ? { cargo: datos.cargo.trim() } : {}),
  email: datos.email.trim(),
});

/**
 * Un correo con forma de correo; el servidor tiene la última palabra. Vacío
 * no se marca como error mientras se escribe, pero no deja guardar: desde la
 * sesión de QA del 04/11 el correo es obligatorio.
 */
const correoValido = (email: string) => !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

/**
 * Actividad 8.2 · Designación del supervisor (EFDS-1165).
 *
 * Mismo patrón que la designación del comité evaluador: el acto administrativo
 * y la persona viajan juntos, porque una designación a medias no existe —es el
 * nombre y el acto que lo nombra, o no hay supervisor—.
 *
 * El supervisor no entra a la aplicación (136): se registra con lo que dice el
 * acto, y lo que hace en las etapas 9 y 10 lo registran por él el abogado
 * estructurador y el gestor de archivo y supervisión.
 */
export function PanelSupervision({ procesoId, onCambio }: Props) {
  const firmaDesignacion = useFirma(NUMERAL_SUPERVISOR, 'Designar el supervisor');
  const firmaReasignacion = useFirma(NUMERAL_REASIGNACION, 'Reasignar la supervisión');
  const [estado, setEstado] = useState<EstadoSupervision | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [designando, setDesignando] = useState(false);
  const [reasignando, setReasignando] = useState(false);
  const [datos, setDatos] = useState(VACIO);
  const [acto, setActo] = useState<File | null>(null);
  const [motivo, setMotivo] = useState('');
  /** Lo que acompaña al acto en el correo al supervisor (124). */
  const [adjuntos, setAdjuntos] = useState<File[]>([]);
  const [mensaje, setMensaje] = useState('');
  /** Volver a mandarle el correo, con documentos nuevos si hacen falta. */
  const [reenviando, setReenviando] = useState(false);
  /** El motivo del último correo que no salió, para decirlo junto al aviso pendiente. */
  const [correoFallido, setCorreoFallido] = useState<string | null>(null);
  /** La evidencia de que se le avisó por fuera: obligatoria (sesión de QA del 04/11). */
  const [comunicando, setComunicando] = useState(false);
  const [evidenciaAviso, setEvidenciaAviso] = useState<File | null>(null);

  const leer = () =>
    contratacionService
      .supervision(procesoId)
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
    setActo(null);
    setMotivo('');
    setAdjuntos([]);
    setMensaje('');
    setDesignando(false);
    setReasignando(false);
    setReenviando(false);
  };

  /** Lo que devuelve designar, reasignar o reenviar: el estado y cómo le fue al correo. */
  const recibir = (respuesta: EstadoSupervision, hecho: string) => {
    setEstado(respuesta);
    setCorreoFallido(respuesta.correo && !respuesta.correo.enviado ? respuesta.correo.motivo : null);
    avisarDelCorreo(respuesta.correo, hecho);
  };

  const designar = async (firmaOtp?: EvidenciaFirmaOtp) => {
    if (!acto) return;

    const cuerpo: DatosSupervisor = {
      ...delFormulario(datos),
      ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}),
      firma: firmaOtp,
    };

    setGuardando(true);
    try {
      const respuesta = await contratacionService.designarSupervisor(procesoId, cuerpo, acto, adjuntos);
      limpiar();
      recibir(respuesta, 'Supervisor designado');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  /**
   * Actividad 9.3 · Reasignación de la supervisión (EFDS-1169).
   *
   * Releva y designa en un solo acto: hacerlo en dos dejaría el contrato sin
   * quien lo vigile mientras tanto.
   */
  const reasignar = async (firmaOtp?: EvidenciaFirmaOtp) => {
    if (!acto) return;

    const cuerpo: DatosReasignacion = {
      ...delFormulario(datos),
      motivo: motivo.trim(),
      ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}),
      firma: firmaOtp,
    };

    setGuardando(true);
    try {
      const respuesta = await contratacionService.reasignarSupervisor(procesoId, cuerpo, acto, adjuntos);
      limpiar();
      recibir(respuesta, 'Supervisión reasignada');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const reenviar = async () => {
    setGuardando(true);
    try {
      const respuesta = await contratacionService.reenviarCorreoSupervisor(procesoId, mensaje, adjuntos);
      limpiar();
      recibir(respuesta, adjuntos.length ? 'Documentos agregados' : 'Correo reenviado');
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const avisar = async () => {
    if (!evidenciaAviso) return;
    setGuardando(true);
    try {
      setEstado(await contratacionService.avisarSupervisor(procesoId, evidenciaAviso));
      setCorreoFallido(null);
      setComunicando(false);
      setEvidenciaAviso(null);
      toast.success('Queda constancia de que se le comunicó');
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
        <p className="text-[11.5px] text-slate-400 m-0">Cargando la supervisión…</p>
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

  const completo =
    !!datos.nombre.trim() &&
    !!datos.email.trim() &&
    !!acto &&
    !!datos.fechaDesignacion &&
    correoValido(datos.email);

  return (
    <Marco>
      <Titulo>Supervisión del contrato</Titulo>
      <Ayuda>
        El Ordenador del Gasto designa por memorando a quien vigilará la ejecución, en todas las
        modalidades. Al supervisor le llega un correo con el memorando adjunto y los documentos que
        le agregues: ese correo es la comunicación formal de la designación.
      </Ayuda>

      {/* Por qué no se puede todavía, en vez de un botón apagado sin explicar. */}
      {!estado.admiteSupervisor ? (
        <Pendiente
          falta="8.1"
          texto={`El supervisor se designa sobre un contrato ya suscrito: ${
            estado.motivoNoAdmite ?? 'todavía no lo está'
          }.`}
        />
      ) : null}

      {estado.supervisor ? (
        <>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3">
            <div className="flex items-start gap-2.5">
              <Eye className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-900" />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-emerald-900 m-0 break-words">
                  {estado.supervisor.nombre}
                  {estado.supervisor.cargo ? ` · ${estado.supervisor.cargo}` : ''}
                </p>
                <p className="text-[11.5px] text-emerald-900 m-0 mt-0.5 leading-relaxed break-words">
                  Designado el {fechaLarga(estado.supervisor.fechaDesignacion)}
                  {estado.supervisor.designadoPor ? ` por ${estado.supervisor.designadoPor}` : ''}
                </p>
                {estado.supervisor.acto?.url ? (
                  <a
                    href={contratacionService.urlDescarga(estado.supervisor.acto.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 mt-1.5 text-[11.5px] font-bold text-[#003DA5] hover:underline"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    {estado.supervisor.acto.nombre}
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          {/* La matriz pide en 8.2 que se le alerte. Lo hace el correo de la
              designación (124); si no salió, se dice por qué y se ofrece
              reenviarlo o dejar constancia de que se le avisó por fuera:
              darlo por hecho dejaría al supervisor sin enterarse. */}
          {estado.avisoPendiente ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <BellRing className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-900" />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold text-amber-900 m-0">
                    Falta avisarle de su designación
                  </p>
                  <p className="text-[11.5px] text-amber-900 m-0 mt-0.5 leading-relaxed">
                    {correoFallido
                      ? `El correo no salió: ${correoFallido}.`
                      : 'No hay constancia de que le haya llegado el correo.'}{' '}
                    {estado.supervisor.email
                      ? `Reenvíaselo a ${estado.supervisor.email} o, si le avisaste por fuera, deja constancia.`
                      : 'No se registró su correo: avísale por fuera y deja constancia.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {estado.supervisor.email && !reenviando ? (
                  <BotonSecundario
                    icono={<Send className="w-3.5 h-3.5" />}
                    disabled={guardando}
                    onClick={() => setReenviando(true)}
                  >
                    Reenviar el correo
                  </BotonSecundario>
                ) : null}
                {!comunicando ? (
                  <BotonSecundario
                    icono={<Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    disabled={guardando}
                    onClick={() => setComunicando(true)}
                  >
                    Ya se le comunicó por fuera
                  </BotonSecundario>
                ) : null}
              </div>
              {comunicando ? (
                <div className="space-y-2.5">
                  <SelectorArchivo
                    id="sup-evidencia-aviso"
                    etiqueta="Evidencia de la notificación"
                    ayuda="El correo enviado por fuera, o la constancia de que se le comunicó. Es obligatoria."
                    archivo={evidenciaAviso}
                    onElegir={setEvidenciaAviso}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Boton
                      icono={<Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      disabled={guardando || !evidenciaAviso}
                      falta={faltantes([!!evidenciaAviso, 'Adjuntar la evidencia de la notificación'])}
                      onClick={avisar}
                    >
                      Guardar la constancia
                    </Boton>
                    <BotonSecundario
                      icono={<Undo2 className="w-3.5 h-3.5" />}
                      disabled={guardando}
                      onClick={() => {
                        setComunicando(false);
                        setEvidenciaAviso(null);
                      }}
                    >
                      Cancelar
                    </BotonSecundario>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <Aviso tono="ok" titulo="El supervisor ya fue notificado">
              Se le comunicó su designación
              {estado.supervisor.alertaEnviadaAt
                ? ` el ${momento(estado.supervisor.alertaEnviadaAt)}`
                : ''}
              {estado.supervisor.evidenciaAviso
                ? `, con evidencia (${estado.supervisor.evidenciaAviso.nombre})`
                : estado.supervisor.email
                  ? ` por correo a ${estado.supervisor.email}, desde la cuenta de notificaciones de la plataforma`
                  : ''}
              .
            </Aviso>
          )}

          {/* Lo que se le mandó con el acto, para poder comprobarlo. */}
          {estado.supervisor.anexos?.length ? (
            <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-1.5">
              <p className="text-[12.5px] font-bold text-slate-800 m-0">Documentos que se le mandaron</p>
              {estado.supervisor.anexos.map((anexo, indice) =>
                anexo.url ? (
                  <a
                    key={`${anexo.nombre}-${indice}`}
                    href={contratacionService.urlDescarga(anexo.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#003DA5] hover:underline break-all"
                  >
                    <Paperclip className="w-3.5 h-3.5 flex-shrink-0" />
                    {anexo.nombre}
                  </a>
                ) : (
                  <p key={`${anexo.nombre}-${indice}`} className="text-[11.5px] text-slate-600 m-0">
                    {anexo.nombre}
                  </p>
                ),
              )}
            </div>
          ) : null}

          <ApoyosDeLaSupervision
            procesoId={procesoId}
            apoyos={estado.supervisor.apoyos ?? []}
            onGuardado={(respuesta) => {
              setEstado(respuesta);
              onCambio?.();
            }}
          />

          {estado.supervisor.email && !estado.avisoPendiente && !reenviando && !reasignando ? (
            <BotonSecundario
              icono={<Mail className="w-3.5 h-3.5" />}
              disabled={guardando}
              onClick={() => setReenviando(true)}
            >
              Mandarle más documentos
            </BotonSecundario>
          ) : null}

          {reenviando ? (
            <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
              <p className="text-[12.5px] font-bold text-slate-800 m-0">
                Correo a {estado.supervisor.email}
              </p>
              <p className="text-[11.5px] text-slate-600 m-0 leading-relaxed">
                Lleva el memorando y todo lo que ya se le mandó; lo que agregues aquí se suma y queda en el
                expediente.
              </p>
              <CorreoAlSupervisor
                prefijo="reenvio"
                mensaje={mensaje}
                onMensaje={setMensaje}
                adjuntos={adjuntos}
                onAdjuntos={setAdjuntos}
              />
              <div className="flex flex-wrap gap-2">
                <Boton icono={<Send className="w-3.5 h-3.5" />} disabled={guardando} onClick={reenviar}>
                  {guardando ? 'Enviando…' : 'Enviar'}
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

          {/* Reasignar y no relevar: el contrato no puede quedar sin quien lo
              vigile mientras se busca sustituto, así que el cambio es un solo
              acto (EFDS-1169, actividad 9.3). */}
          {!reasignando ? (
            <BotonSecundario
              icono={<Undo2 className="w-3.5 h-3.5" />}
              disabled={guardando}
              onClick={() => setReasignando(true)}
            >
              Reasignar la supervisión
            </BotonSecundario>
          ) : null}
        </>
      ) : null}

      {reasignando && estado.supervisor ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/40 px-3.5 py-3 space-y-3">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">
            Reasignar la supervisión
          </p>
          <p className="text-[11.5px] text-slate-600 m-0 leading-relaxed">
            {estado.supervisor.nombre} queda relevado y el nuevo supervisor toma su lugar en el
            mismo acto.
          </p>

          <CamposDelSupervisor prefijo="rea" etiqueta="Nuevo supervisor" datos={datos} onCambio={setDatos} />

          <div>
            <label htmlFor="rea-motivo" className="block text-xs font-bold text-gray-600 mb-1.5">
              Por qué se cambia <span className="text-red-600">*</span>
            </label>
            <textarea
              id="rea-motivo"
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="El motivo queda en el expediente junto al supervisor relevado"
              className={campo}
            />
          </div>

          <SelectorArchivo
            id="rea-acto"
            etiqueta="Memorando de reasignación"
            ayuda="El memorando del Ordenador del Gasto; viaja adjunto en el correo al nuevo supervisor."
            archivo={acto}
            onElegir={setActo}
          />

          <CorreoAlSupervisor
            prefijo="rea"
            mensaje={mensaje}
            onMensaje={setMensaje}
            adjuntos={adjuntos}
            onAdjuntos={setAdjuntos}
          />

          <div className="flex items-center gap-2 pt-1">
            <Boton
              icono={<UserCheck className="w-3.5 h-3.5" />}
              disabled={!completo || motivo.trim().length < 10 || guardando}
              falta={faltantes([!!datos.nombre.trim(), 'Escribir el nombre del supervisor'], [!!datos.email.trim() && correoValido(datos.email), 'Escribir un correo válido del supervisor'], [!!datos.fechaDesignacion, 'Indicar la fecha de designación'], [!!acto, 'Adjuntar el memorando de reasignación'], minimoCaracteres('Escribir el motivo de la reasignación', motivo, 10))}
              onClick={() => firmaReasignacion.conFirma(reasignar)}
            >
              {guardando ? 'Reasignando…' : 'Reasignar'}
            </Boton>
            <button
              type="button"
              onClick={limpiar}
              className="text-[11.5px] font-bold text-slate-500 hover:text-slate-700"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {/* Quien vigiló antes se conserva: respondió por ese periodo. */}
      {estado.historial.length > 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-2">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">Supervisores anteriores</p>
          {estado.historial.map((s, indice) => (
            <div key={`${s.nombre}-${indice}`} className="border-l-2 border-slate-200 pl-2.5">
              <p className="text-[11.5px] font-bold text-slate-700 m-0 break-words">
                {s.nombre}
                {s.cargo ? ` · ${s.cargo}` : ''}
              </p>
              <p className="text-[11px] text-slate-500 m-0 mt-0.5 leading-relaxed break-words">
                Del {fechaLarga(s.fechaDesignacion)}
                {s.relevadoAt ? ` al ${momento(s.relevadoAt)}` : ''}
                {s.motivoRelevo ? ` · ${s.motivoRelevo}` : ''}
              </p>
              {s.acto?.url ? (
                <a
                  href={contratacionService.urlDescarga(s.acto.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 mt-1 text-[11px] font-bold text-[#003DA5] hover:underline break-all"
                >
                  <Paperclip className="w-3.5 h-3.5 flex-shrink-0" />
                  {s.acto.nombre}
                </a>
              ) : null}
              {s.apoyos?.length ? (
                <p className="text-[11px] text-slate-500 m-0 mt-0.5 leading-relaxed break-words">
                  Apoyos: {s.apoyos.map((a) => `${ETIQUETA_APOYO[a.tipo]} · ${a.nombre}`).join('; ')}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {estado.puedeDesignar && !designando ? (
        <Boton icono={<UserCheck className="w-3.5 h-3.5" />} onClick={() => setDesignando(true)}>
          Designar supervisor
        </Boton>
      ) : null}

      {estado.puedeDesignar && designando ? (
        <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
          <p className="text-[12.5px] font-bold text-slate-800 m-0">Supervisor del contrato</p>

          <CamposDelSupervisor prefijo="sup" datos={datos} onCambio={setDatos} />

          <SelectorArchivo
            id="sup-acto"
            etiqueta="Memorando de designación / notificación"
            ayuda="Firmado por el ordenador del gasto, o la notificación cuando la supervisión ya viene definida en el contrato; viaja adjunto en el correo al supervisor."
            archivo={acto}
            onElegir={setActo}
          />

          <CorreoAlSupervisor
            prefijo="sup"
            mensaje={mensaje}
            onMensaje={setMensaje}
            adjuntos={adjuntos}
            onAdjuntos={setAdjuntos}
          />

          <div className="flex flex-wrap gap-2">
            <Boton
              icono={<UserCheck className="w-3.5 h-3.5" />}
              disabled={guardando || !completo}
              falta={faltantes([!!datos.nombre.trim(), 'Escribir el nombre del supervisor'], [!!datos.email.trim() && correoValido(datos.email), 'Escribir un correo válido del supervisor'], [!!datos.fechaDesignacion, 'Indicar la fecha de designación'], [!!acto, 'Adjuntar el memorando de designación / notificación'])}
              onClick={() => firmaDesignacion.conFirma(designar)}
            >
              Designar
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
      {firmaDesignacion.modal}
      {firmaReasignacion.modal}
    </Marco>
  );
}

const ETIQUETA_APOYO: Record<ApoyoSupervision['tipo'], string> = {
  JURIDICO: 'Jurídico',
  TECNICO: 'Técnico',
  FINANCIERO: 'Financiero',
};

type ApoyoEnEdicion = { tipo: ApoyoSupervision['tipo']; nombre: string; cargo: string; email: string };

const apoyoVacio = (tipo: ApoyoSupervision['tipo'] = 'JURIDICO'): ApoyoEnEdicion => ({
  tipo,
  nombre: '',
  cargo: '',
  email: '',
});

/**
 * Apoyos a la supervisión (171, validación de QA del 14/12): además del
 * supervisor, el ordenador del gasto puede asignar apoyos jurídico, técnico y
 * financiero, cada uno con su persona. Son opcionales y se pueden registrar o
 * cambiar en cualquier momento; al reasignar al supervisor pasan al nuevo.
 */
export function ApoyosDeLaSupervision({
  procesoId,
  apoyos,
  onGuardado,
}: {
  procesoId: string;
  apoyos: ApoyoSupervision[];
  onGuardado: (estado: EstadoSupervision) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [filas, setFilas] = useState<ApoyoEnEdicion[]>([]);
  const [guardando, setGuardando] = useState(false);

  const empezar = () => {
    setFilas(
      apoyos.length
        ? apoyos.map((a) => ({ tipo: a.tipo, nombre: a.nombre, cargo: a.cargo ?? '', email: a.email ?? '' }))
        : [apoyoVacio()],
    );
    setEditando(true);
  };

  const cambiar = (indice: number, cambio: Partial<ApoyoEnEdicion>) =>
    setFilas((previas) => previas.map((f, i) => (i === indice ? { ...f, ...cambio } : f)));

  const sinNombre = filas.some((f) => !f.nombre.trim() && (f.cargo.trim() || f.email.trim()));
  const correoMalo = filas.some((f) => !correoValido(f.email));

  const guardar = async () => {
    setGuardando(true);
    try {
      const respuesta = await contratacionService.apoyosSupervision(
        procesoId,
        filas
          .filter((f) => f.nombre.trim())
          .map((f) => ({
            tipo: f.tipo,
            nombre: f.nombre.trim(),
            ...(f.cargo.trim() ? { cargo: f.cargo.trim() } : {}),
            ...(f.email.trim() ? { email: f.email.trim() } : {}),
          })),
      );
      setEditando(false);
      toast.success('Apoyos a la supervisión guardados');
      onGuardado(respuesta);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-slate-800 m-0">
          <Users className="w-3.5 h-3.5" />
          Apoyos a la supervisión
        </p>
        {!editando ? (
          <BotonSecundario icono={<Plus className="w-3.5 h-3.5" />} onClick={empezar}>
            {apoyos.length ? 'Editar apoyos' : 'Registrar apoyos'}
          </BotonSecundario>
        ) : null}
      </div>

      {!editando ? (
        apoyos.length ? (
          <ul className="m-0 p-0 list-none space-y-1">
            {apoyos.map((a, indice) => (
              <li key={`${a.tipo}-${a.nombre}-${indice}`} className="text-[11.5px] text-slate-700 break-words">
                <span className="font-bold">{ETIQUETA_APOYO[a.tipo]}:</span> {a.nombre}
                {a.cargo ? ` · ${a.cargo}` : ''}
                {a.email ? ` · ${a.email}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11.5px] text-slate-500 m-0">
            Sin apoyos registrados. Son opcionales: el ordenador del gasto puede asignar apoyo jurídico, técnico o
            financiero además del supervisor.
          </p>
        )
      ) : (
        <div className="space-y-2.5">
          {filas.map((f, indice) => (
            <div key={indice} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor={`apoyo-tipo-${indice}`} className="block text-xs font-bold text-gray-600 mb-1.5">
                    Apoyo
                  </label>
                  <select
                    id={`apoyo-tipo-${indice}`}
                    value={f.tipo}
                    onChange={(e) => cambiar(indice, { tipo: e.target.value as ApoyoSupervision['tipo'] })}
                    className={campo}
                  >
                    {(Object.keys(ETIQUETA_APOYO) as ApoyoSupervision['tipo'][]).map((t) => (
                      <option key={t} value={t}>
                        {ETIQUETA_APOYO[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`apoyo-nombre-${indice}`} className="block text-xs font-bold text-gray-600 mb-1.5">
                    Persona <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={`apoyo-nombre-${indice}`}
                    type="text"
                    maxLength={200}
                    value={f.nombre}
                    onChange={(e) => cambiar(indice, { nombre: e.target.value })}
                    placeholder="Nombre completo"
                    className={campo}
                  />
                </div>
                <div>
                  <label htmlFor={`apoyo-cargo-${indice}`} className="block text-xs font-bold text-gray-600 mb-1.5">
                    Cargo
                  </label>
                  <input
                    id={`apoyo-cargo-${indice}`}
                    type="text"
                    maxLength={200}
                    value={f.cargo}
                    onChange={(e) => cambiar(indice, { cargo: e.target.value })}
                    className={campo}
                  />
                </div>
                <div>
                  <label htmlFor={`apoyo-email-${indice}`} className="block text-xs font-bold text-gray-600 mb-1.5">
                    Correo
                  </label>
                  <input
                    id={`apoyo-email-${indice}`}
                    type="email"
                    maxLength={200}
                    value={f.email}
                    onChange={(e) => cambiar(indice, { email: e.target.value })}
                    placeholder="nombre@esap.edu.co"
                    className={campo}
                  />
                  {!correoValido(f.email) ? (
                    <p className="text-[11px] text-red-600 m-0 mt-1">Ese correo no es válido.</p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFilas((previas) => previas.filter((_, i) => i !== indice))}
                className="inline-flex items-center gap-1 text-[11.5px] font-bold text-slate-500 hover:text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Quitar
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <BotonSecundario
              icono={<Plus className="w-3.5 h-3.5" />}
              disabled={guardando}
              onClick={() => setFilas((previas) => [...previas, apoyoVacio()])}
            >
              Agregar otro apoyo
            </BotonSecundario>
            <Boton
              icono={<Check className="w-3.5 h-3.5" strokeWidth={3} />}
              disabled={guardando || sinNombre || correoMalo}
              falta={faltantes(
                [!sinNombre, 'Escribir el nombre de cada apoyo'],
                [!correoMalo, 'Corregir los correos que no son válidos'],
              )}
              onClick={guardar}
            >
              {guardando ? 'Guardando…' : 'Guardar apoyos'}
            </Boton>
            <BotonSecundario
              icono={<Undo2 className="w-3.5 h-3.5" />}
              disabled={guardando}
              onClick={() => setEditando(false)}
            >
              Cancelar
            </BotonSecundario>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * El correo que le llega al supervisor (124): el acto va siempre; aquí se le
 * escribe algo y se le agregan los documentos que necesita para empezar —el
 * contrato, el estudio previo, la propuesta—. Quedan en el expediente.
 */
function CorreoAlSupervisor({
  prefijo,
  mensaje,
  onMensaje,
  adjuntos,
  onAdjuntos,
}: {
  prefijo: string;
  mensaje: string;
  onMensaje: (mensaje: string) => void;
  adjuntos: File[];
  onAdjuntos: (adjuntos: File[]) => void;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-bold text-gray-600 m-0">
        <Mail className="w-3.5 h-3.5" />
        Correo al supervisor
      </p>
      <p className="text-[11px] text-slate-500 m-0 leading-relaxed">
        Le llega con el acto adjunto. Puedes escribirle y mandarle otros documentos (hasta 25 MB entre
        todos; lo que no quepa queda en el expediente).
      </p>
      <label htmlFor={`${prefijo}-mensaje`} className="sr-only">
        Mensaje para el supervisor
      </label>
      <textarea
        id={`${prefijo}-mensaje`}
        rows={2}
        maxLength={2000}
        value={mensaje}
        onChange={(e) => onMensaje(e.target.value)}
        placeholder="Mensaje para el supervisor (opcional)"
        className={campo}
      />
      <ElegirSoportes
        archivos={adjuntos}
        onCambio={onAdjuntos}
        etiqueta="Adjuntar documentos al correo (opcional)"
        nombreAccesible="Documentos para el supervisor"
        formatos={FORMATOS_CORREO}
      />
    </div>
  );
}

/**
 * Quién es el supervisor, como lo dice el acto (136).
 *
 * Escrito a mano y no elegido entre las cuentas: el supervisor no entra a la
 * aplicación. El correo es a donde le llega el acto; sin él, se le avisa por
 * fuera y se deja constancia.
 */
function CamposDelSupervisor({
  prefijo,
  datos,
  onCambio,
  etiqueta = 'Supervisor del contrato',
}: {
  prefijo: string;
  /** «Supervisor del contrato» al designar; «Nuevo supervisor» al reasignar (sesión de QA del 04/11). */
  etiqueta?: string;
  datos: DatosDelFormulario;
  onCambio: (cambiar: (previos: DatosDelFormulario) => DatosDelFormulario) => void;
}) {
  return (
    <>
      <div>
        <label htmlFor={`${prefijo}-nombre`} className="block text-xs font-bold text-gray-600 mb-1.5">
          {etiqueta} <span className="text-red-600">*</span>
        </label>
        <input
          id={`${prefijo}-nombre`}
          type="text"
          maxLength={200}
          value={datos.nombre}
          onChange={(e) => onCambio((p) => ({ ...p, nombre: e.target.value }))}
          placeholder="Como figura en el memorando"
          className={campo}
        />
        <p className="text-[11px] text-slate-500 m-0 mt-1">
          El supervisor no entra a la aplicación: su aval y su informe los cargan el gestor de archivo y
          supervisión y el abogado estructurador.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${prefijo}-cargo`} className="block text-xs font-bold text-gray-600 mb-1.5">
            Cargo
          </label>
          <input
            id={`${prefijo}-cargo`}
            type="text"
            maxLength={200}
            value={datos.cargo}
            onChange={(e) => onCambio((p) => ({ ...p, cargo: e.target.value }))}
            placeholder="Profesional especializado"
            className={campo}
          />
        </div>
        <div>
          <label htmlFor={`${prefijo}-email`} className="block text-xs font-bold text-gray-600 mb-1.5">
            Correo <span className="text-red-600">*</span>
          </label>
          <input
            id={`${prefijo}-email`}
            type="email"
            maxLength={200}
            value={datos.email}
            onChange={(e) => onCambio((p) => ({ ...p, email: e.target.value }))}
            placeholder="nombre@esap.edu.co"
            className={campo}
          />
          {!correoValido(datos.email) ? (
            <p className="text-[11px] text-red-600 m-0 mt-1">Ese correo no es válido.</p>
          ) : null}
        </div>
      </div>

      <div>
        <label htmlFor={`${prefijo}-fecha`} className="block text-xs font-bold text-gray-600 mb-1.5">
          Fecha del memorando <span className="text-red-600">*</span>
        </label>
        <input
          id={`${prefijo}-fecha`}
          type="date"
          value={datos.fechaDesignacion}
          max={hoyEnBogota()}
          onChange={(e) => onCambio((p) => ({ ...p, fechaDesignacion: e.target.value }))}
          className={campo}
        />
      </div>
    </>
  );
}
