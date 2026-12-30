import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, History, Mail, Megaphone, Send } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  CorreosDelRp as Correos,
  DocumentoExpediente,
  EnvioDelRp,
  EstadoRegistroPresupuestal,
  ResultadoEnvioRp,
} from '../../types';
import { Modal } from '../shared/Modal';
import { Boton, BotonSecundario, campo } from '../shared/PiezasPanel';
import { ElegirSoportes } from '../shared/ElegirSoportes';
import { fechaLarga, momentoConHora } from '../shared/fechas';
import { faltantes } from '../shared/InfoAyuda';

interface Props {
  procesoId: string;
  correos: Correos;
  /** El estado nuevo de la 8.3, tras enviar. */
  onEnviado: (estado: EstadoRegistroPresupuestal) => void;
}

/** Lo que se adjunta desde el equipo: lo mismo que admite el backend (PDF, Word, Excel, imágenes). */
const FORMATOS_ADJUNTOS =
  '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/png,image/jpeg';

/**
 * Los dos correos de la 8.3 (lote QA #8, EFDS-1163).
 *
 * La solicitud del RP va a Presupuesto con los soportes que se elijan
 * (MEJ-021). El aviso de inicio, solo en la Directa de persona natural, va al
 * publicador y al contratista en otro correo (MEJ-022): Presupuesto no tiene
 * por qué recibirlo, ni el publicador la solicitud del RP.
 */
export function CorreosDelRp({ procesoId, correos, onEnviado }: Props) {
  const [solicitando, setSolicitando] = useState(false);
  const [avisando, setAvisando] = useState(false);

  const trasEnviar = (estado: EstadoRegistroPresupuestal, que: string) => {
    avisarResultado(estado.envio, que);
    onEnviado(estado);
  };

  if (!correos.puedeSolicitar && !correos.puedeAvisar && correos.envios.length === 0) return null;

  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-3">
      <p className="text-[12.5px] font-bold text-slate-800 m-0 flex items-center gap-1.5">
        <Mail className="w-4 h-4 text-slate-500" aria-hidden="true" />
        Correos del registro presupuestal
      </p>

      {(correos.puedeSolicitar || correos.puedeAvisar) && (
        <div className="flex flex-wrap gap-2">
          {correos.puedeSolicitar && (
            <Boton icono={<Send className="w-3.5 h-3.5" />} onClick={() => setSolicitando(true)}>
              Enviar solicitud de RP por correo
            </Boton>
          )}
          {correos.puedeAvisar && (
            <BotonSecundario icono={<Megaphone className="w-3.5 h-3.5" />} onClick={() => setAvisando(true)}>
              Enviar al publicador
            </BotonSecundario>
          )}
        </div>
      )}
      {correos.avisoInicio && correos.puedeAvisar && (
        <p className="text-xs text-slate-500 m-0 leading-relaxed">
          «Enviar al publicador» es opcional y sale en un correo aparte del de Presupuesto: le avisa al publicador y
          al contratista la fecha de inicio.
        </p>
      )}

      <HistorialDeEnvios envios={correos.envios} />

      <SolicitudPorCorreo
        abierta={solicitando}
        procesoId={procesoId}
        correos={correos}
        onCerrar={() => setSolicitando(false)}
        onEnviado={(e) => {
          setSolicitando(false);
          trasEnviar(e, 'La solicitud del RP');
        }}
      />
      {correos.avisoInicio && (
        <AvisoDeInicio
          abierta={avisando}
          procesoId={procesoId}
          correos={correos}
          onCerrar={() => setAvisando(false)}
          onEnviado={(e) => {
            setAvisando(false);
            trasEnviar(e, 'El aviso de inicio');
          }}
        />
      )}
    </div>
  );
}

function avisarResultado(envio: ResultadoEnvioRp | undefined, que: string) {
  if (!envio) return;
  if (!envio.enviado) {
    toast.error(`${que} no salió`, {
      description: 'El servicio de correo no lo aceptó. Quedó en el historial; inténtalo de nuevo más tarde.',
    });
  } else if (envio.noSalio.length) {
    toast.warning(`${que} salió, pero no a todos`, { description: `No salió a: ${envio.noSalio.join(', ')}` });
  } else {
    toast.success(`${que} salió a ${envio.para.join(', ')}`, {
      description: envio.quedanFuera.length
        ? `No cupieron en el correo y se nombran en el texto: ${envio.quedanFuera.join(', ')}`
        : undefined,
    });
  }
}

/** Solo lo que tiene archivo y sigue vigente: un soporte sustituido no se le manda a nadie. */
export function documentosAdjuntables(documentos: DocumentoExpediente[]): DocumentoExpediente[] {
  return documentos.filter((d) => d.tipo === 'ADJUNTO' && !!d.descargaUrl && !d.sustituido);
}

function SolicitudPorCorreo({
  abierta,
  procesoId,
  correos,
  onCerrar,
  onEnviado,
}: {
  abierta: boolean;
  procesoId: string;
  correos: Correos;
  onCerrar: () => void;
  onEnviado: (estado: EstadoRegistroPresupuestal) => void;
}) {
  const [para, setPara] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [documentos, setDocumentos] = useState<DocumentoExpediente[] | null>(null);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [nuevos, setNuevos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setPara(correos.presupuesto ?? '');
    setMensaje(correos.mensajeSugerido);
    setElegidos(new Set());
    setNuevos([]);
    setDocumentos(null);
    contratacionService
      .obtenerExpediente(procesoId)
      .then((e) => setDocumentos(documentosAdjuntables(e.documentos ?? [])))
      .catch((err: any) => {
        setDocumentos([]);
        toast.error('No se pudo leer el expediente', { description: err.message });
      });
  }, [abierta, procesoId]);

  /** Por actividad, en el orden del riel: así se encuentra la minuta o el CDP. */
  const porNumeral = useMemo(() => {
    const grupos = new Map<string, DocumentoExpediente[]>();
    for (const d of documentos ?? []) {
      const clave = d.numeral ?? 'Sin actividad';
      grupos.set(clave, [...(grupos.get(clave) ?? []), d]);
    }
    return [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true }));
  }, [documentos]);

  const alternar = (id: string) =>
    setElegidos((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });

  const enviar = async () => {
    setEnviando(true);
    try {
      onEnviado(
        await contratacionService.solicitarRpPorCorreo(
          procesoId,
          {
            para: para.trim(),
            mensaje: mensaje.trim(),
            // En el orden del expediente: el correo los lista así.
            documentoIds: (documentos ?? []).filter((d) => elegidos.has(d.id)).map((d) => d.id),
          },
          nuevos,
        ),
      );
    } catch (err: any) {
      toast.error('No se pudo enviar la solicitud', { description: err.message });
    } finally {
      setEnviando(false);
    }
  };

  const total = elegidos.size + nuevos.length;

  return (
    <Modal
      isOpen={abierta}
      onClose={onCerrar}
      title="Solicitud de RP a Presupuesto"
      description="Un correo al grupo de Presupuesto con los soportes que elijas. Queda en el historial de la 8.3."
      icon={<Send className="w-5 h-5 text-white" />}
      size="large"
      footer={
        <>
          <Boton
            icono={<Send className="w-3.5 h-3.5" />}
            disabled={enviando || !para.trim() || !mensaje.trim()}
            falta={faltantes([!!para.trim(), 'Escribir el correo de Presupuesto'], [!!mensaje.trim(), 'Escribir el mensaje'])}
            onClick={enviar}
          >
            {enviando ? 'Enviando…' : total ? `Enviar con ${total} adjunto${total === 1 ? '' : 's'}` : 'Enviar'}
          </Boton>
          <BotonSecundario icono={null} onClick={onCerrar}>
            Cancelar
          </BotonSecundario>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="rp-correo-para" className="block text-xs font-bold text-gray-600 mb-1.5">
            Para <span className="text-red-600">*</span>
          </label>
          <input
            id="rp-correo-para"
            type="text"
            inputMode="email"
            value={para}
            onChange={(e) => setPara(e.target.value)}
            placeholder="presupuesto@esap.edu.co"
            className={campo}
          />
          <p className="text-xs text-gray-500 mt-1 mb-0">
            {correos.presupuesto
              ? 'El de Presupuesto que está en Configuración. Puedes cambiarlo o agregar otros, separados por coma.'
              : 'Alertas › Configuración › Buzones de la entidad todavía no tiene el de Presupuesto: escríbelo aquí. Varios, separados por coma.'}
          </p>
        </div>

        <div>
          <label htmlFor="rp-correo-mensaje" className="block text-xs font-bold text-gray-600 mb-1.5">
            Mensaje <span className="text-red-600">*</span>
          </label>
          <textarea
            id="rp-correo-mensaje"
            rows={6}
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            className={campo}
          />
        </div>

        <fieldset className="m-0 p-0 border-0">
          <legend className="block text-xs font-bold text-gray-600 mb-1.5">Documentos del expediente que van adjuntos</legend>
          {documentos === null ? (
            <p className="text-xs text-gray-400 m-0">Leyendo el expediente…</p>
          ) : documentos.length === 0 ? (
            <p className="text-xs text-gray-500 m-0">El expediente no tiene documentos con archivo.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
              {porNumeral.map(([numeral, docs]) => (
                <div key={numeral} className="px-3 py-2">
                  <p className="text-xs font-bold text-slate-500 m-0 mb-1">{numeral}</p>
                  {docs.map((d) => (
                    <label key={d.id} className="flex items-start gap-2 py-0.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={elegidos.has(d.id)}
                        onChange={() => alternar(d.id)}
                        className="mt-0.5"
                      />
                      <span className="min-w-0 break-words">{d.requisitoNombre ?? d.nombre}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}
        </fieldset>

        <div>
          <p className="block text-xs font-bold text-gray-600 mb-1.5 m-0">Otros documentos adicionales</p>
          <ElegirSoportes
            archivos={nuevos}
            onCambio={setNuevos}
            etiqueta="Adjuntar otros documentos desde el equipo"
            nombreAccesible="Otros documentos adicionales para Presupuesto"
            formatos={FORMATOS_ADJUNTOS}
          />
          <p className="text-xs text-gray-500 mt-1 mb-0">
            Quedan también en el expediente, como documentos adicionales de la 8.3.
          </p>
        </div>
      </div>
    </Modal>
  );
}

function AvisoDeInicio({
  abierta,
  procesoId,
  correos,
  onCerrar,
  onEnviado,
}: {
  abierta: boolean;
  procesoId: string;
  correos: Correos;
  onCerrar: () => void;
  onEnviado: (estado: EstadoRegistroPresupuestal) => void;
}) {
  const [datos, setDatos] = useState({ publicador: '', contratista: '', otros: '', fechaInicio: '', mensaje: '' });
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setDatos({
      publicador: correos.publicador ?? '',
      contratista: correos.contratista ?? '',
      otros: '',
      fechaInicio: '',
      mensaje: '',
    });
  }, [abierta]);

  const enviar = async () => {
    setEnviando(true);
    try {
      onEnviado(
        await contratacionService.avisarInicioContrato(procesoId, {
          publicador: datos.publicador.trim(),
          fechaInicio: datos.fechaInicio,
          ...(datos.contratista.trim() && { contratista: datos.contratista.trim() }),
          ...(datos.otros.trim() && { otros: datos.otros.trim() }),
          ...(datos.mensaje.trim() && { mensaje: datos.mensaje.trim() }),
        }),
      );
    } catch (err: any) {
      toast.error('No se pudo enviar el aviso', { description: err.message });
    } finally {
      setEnviando(false);
    }
  };

  const cambiar = (clave: keyof typeof datos) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDatos((d) => ({ ...d, [clave]: e.target.value }));

  return (
    <Modal
      isOpen={abierta}
      onClose={onCerrar}
      title="Enviar al publicador"
      description="Aviso de la fecha de inicio al publicador y al contratista. Es otro correo: no va a Presupuesto."
      icon={<Megaphone className="w-5 h-5 text-white" />}
      footer={
        <>
          <Boton
            icono={<Send className="w-3.5 h-3.5" />}
            disabled={enviando || !datos.publicador.trim() || !datos.fechaInicio}
            falta={faltantes(
              [!!datos.publicador.trim(), 'Escribir el correo del publicador'],
              [!!datos.fechaInicio, 'Indicar la fecha de inicio'],
            )}
            onClick={enviar}
          >
            {enviando ? 'Enviando…' : 'Enviar aviso'}
          </Boton>
          <BotonSecundario icono={null} onClick={onCerrar}>
            Cancelar
          </BotonSecundario>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="rp-aviso-fecha" className="block text-xs font-bold text-gray-600 mb-1.5">
            <CalendarDays className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
            Fecha de inicio <span className="text-red-600">*</span>
          </label>
          <input id="rp-aviso-fecha" type="date" value={datos.fechaInicio} onChange={cambiar('fechaInicio')} className={campo} />
          <p className="text-xs text-gray-500 mt-1 mb-0">
            La prevista. La del contrato la fija después el acta de inicio (9.1).
          </p>
        </div>
        <div>
          <label htmlFor="rp-aviso-publicador" className="block text-xs font-bold text-gray-600 mb-1.5">
            Correo del publicador <span className="text-red-600">*</span>
          </label>
          <input
            id="rp-aviso-publicador"
            type="text"
            inputMode="email"
            value={datos.publicador}
            onChange={cambiar('publicador')}
            className={campo}
          />
          {!correos.publicador && (
            <p className="text-xs text-gray-500 mt-1 mb-0">
              Alertas › Configuración › Buzones de la entidad todavía no tiene el del publicador: escríbelo aquí.
            </p>
          )}
        </div>
        <div>
          <label htmlFor="rp-aviso-contratista" className="block text-xs font-bold text-gray-600 mb-1.5">
            Correo del contratista
          </label>
          <input
            id="rp-aviso-contratista"
            type="text"
            inputMode="email"
            value={datos.contratista}
            onChange={cambiar('contratista')}
            className={campo}
          />
          {correos.contratista && (
            <p className="text-xs text-gray-500 mt-1 mb-0">El que trae el acto de la 7.3.</p>
          )}
        </div>
        <div>
          <label htmlFor="rp-aviso-otros" className="block text-xs font-bold text-gray-600 mb-1.5">
            Otros correos (opcional)
          </label>
          <input
            id="rp-aviso-otros"
            type="text"
            inputMode="email"
            value={datos.otros}
            onChange={cambiar('otros')}
            placeholder="Por ejemplo, quien tramita la ARL; varios, separados por coma"
            className={campo}
          />
        </div>
        <div>
          <label htmlFor="rp-aviso-mensaje" className="block text-xs font-bold text-gray-600 mb-1.5">
            Mensaje (opcional)
          </label>
          <textarea id="rp-aviso-mensaje" rows={3} value={datos.mensaje} onChange={cambiar('mensaje')} className={campo} />
        </div>
      </div>
    </Modal>
  );
}

/** Lo enviado desde la 8.3: cuándo, quién, a quién y con qué. */
export function HistorialDeEnvios({ envios }: { envios: EnvioDelRp[] }) {
  if (!envios.length) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-bold text-slate-500 m-0 flex items-center gap-1">
        <History className="w-3.5 h-3.5" aria-hidden="true" />
        Enviados
      </p>
      <ul className="list-none m-0 p-0 space-y-1.5">
        {envios.map((e, i) => (
          <li key={`${e.fecha}-${i}`} className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
            <p className="m-0 font-bold">
              {e.tipo === 'PRESUPUESTO' ? 'Solicitud de RP a Presupuesto' : 'Aviso de inicio al publicador'}
              <span className="font-normal text-slate-500">
                {' '}
                · {momentoConHora(e.fecha)}
                {e.usuario ? ` · ${e.usuario}` : ''}
              </span>
            </p>
            <p className="m-0 mt-0.5 break-words">Para: {e.para.join(', ')}</p>
            {e.fechaInicio && <p className="m-0 mt-0.5">Fecha de inicio: {fechaLarga(e.fechaInicio)}</p>}
            {e.documentos.length > 0 && (
              <p className="m-0 mt-0.5 break-words">Adjuntos: {e.documentos.join(', ')}</p>
            )}
            {e.quedanFuera.length > 0 && (
              <p className="m-0 mt-0.5 text-amber-800 break-words">No cupieron: {e.quedanFuera.join(', ')}</p>
            )}
            {e.noSalio.length > 0 && (
              <p className="m-0 mt-0.5 text-red-700 break-words">No salió a: {e.noSalio.join(', ')}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
