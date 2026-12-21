import React, { useEffect, useState } from 'react';
import { ArrowLeft, Ban, ExternalLink, FileText, Send, Stamp, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { TramiteModificacionDetalle } from '../../types';
import { Aviso, Boton, BotonSecundario, campo, SelectorArchivo } from '../shared/PiezasPanel';
import { DocumentoVisible, VisorDocumento, verODescargar } from '../shared/VisorDocumento';
import { fechaLarga, hoyEnBogota, momento } from '../shared/fechas';
import { DatosContratoPasado } from './ContratoPasado';
import { useDialogo } from '../shared/useDialogo';
import { faltantes } from '../shared/InfoAyuda';
import { AsignarPuestos, CorregirEnRevision, AvisoDeDevolucion, DarPorRecibida, DecidirEscalon, avisoMismoDelProceso, HistorialDelTramite, mismosDelProceso, PuestosDelTramite, ReasignarPuesto, RondasDelTramite } from '../tramites-cadena/PiezasDeCadena';
import { NombrePersona } from '../shared/NombrePersona';
import { DocumentosDelTramite } from '../tramites-cadena/DocumentosDelTramite';

const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const COLOR_ESTADO: Record<string, string> = {
  RADICADA: 'bg-blue-50 text-blue-800 border-blue-200',
  RECIBIDA: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  NO_VALIDA: 'bg-red-50 text-red-800 border-red-200',
  EN_REVISION: 'bg-amber-50 text-amber-800 border-amber-200',
  DEVUELTA: 'bg-red-50 text-red-800 border-red-200',
  MINUTA: 'bg-amber-50 text-amber-800 border-amber-200',
  EN_VISTO_BUENO: 'bg-amber-50 text-amber-800 border-amber-200',
  EN_FIRMA: 'bg-blue-50 text-blue-800 border-blue-200',
  PERFECCIONADA: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PUBLICADA: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  DESISTIDA: 'bg-slate-100 text-slate-600 border-slate-200',
  NEGADA: 'bg-slate-100 text-slate-600 border-slate-200',
};

const NOMBRE_ACCION: Record<string, string> = {
  RADICAR: 'Radicó',
  RECIBIR: 'Dio por recibida',
  NO_VALIDA: 'Rechazó: proceso no válido',
  ASIGNAR: 'Asignó los puestos',
  CORREGIR_EN_REVISION: 'Corrigió un documento en la revisión',
  SIN_CADENA: 'Sin cadena configurada: la fase se saltó',
  APROBAR: 'Aprobó',
  DEVOLVER: 'Devolvió',
  NEGAR: 'Negó',
  REENVIAR: 'Reenvió a revisión',
  CORREGIR_DOCUMENTO: 'Corrigió un documento',
  ENVIAR_MINUTA: 'Envió la minuta al visto bueno',
  PERFECCIONAR: 'Subió la minuta firmada',
  PUBLICAR: 'Cargó la publicación en SECOP',
  CORREO_SUPERVISOR: 'Correo al supervisor',
  DESISTIR: 'Desistió',
  ADJUNTAR: 'Adjuntó documentos adicionales',
  REASIGNAR: 'Reasignó un puesto',
  RETIRAR_ADICIONAL: 'Retiró un documento adicional',
};

/** Lo que produce el trámite, con el nombre que se lee en Documentos. */
const NOMBRES_DE_CLASE: Record<string, string> = { MINUTA: 'Minuta de la modificación', MINUTA_FIRMADA: 'Minuta firmada', EVIDENCIA_SECOP: 'Evidencia de la publicación en SECOP II', OTRO: 'Otro documento' };

const Tarjeta = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-2.5">
    <h3 className="text-[13px] font-extrabold text-slate-800 m-0">{titulo}</h3>
    {children}
  </section>
);

/** Lo que cada cambio pide o hizo, en una línea. */
function resumenDelCambio(c: TramiteModificacionDetalle['cambios'][number]): string {
  switch (c.efecto) {
    case 'ADICION':
      return [
        c.valorAdicionado ? pesos.format(c.valorAdicionado) : null,
        c.cdp?.numero ? `CDP ${c.cdp.numero}` : null,
        c.valorDespues ? `valor ${pesos.format(c.valorAntes ?? 0)} → ${pesos.format(c.valorDespues)}` : null,
      ].filter(Boolean).join(' · ');
    case 'PRORROGA':
      return [`${c.diasProrroga} días`, c.plazoDespues ? `plazo ${c.plazoAntes} → ${c.plazoDespues} días` : null].filter(Boolean).join(' · ');
    case 'CESION':
      return `a ${c.cesionarioNombre} (${c.cesionarioDocumento})`;
    case 'SUSPENSION':
      return `desde ${c.suspensionDesde}${c.suspensionHasta ? ` hasta ${c.suspensionHasta}` : ''}`;
    case 'REANUDACION':
      return `el ${c.reanudadaEl}`;
    case 'TERMINACION_ANTICIPADA':
      return `${c.terminacionCausal === 'UNILATERAL' ? 'unilateral' : 'mutuo acuerdo'}, el ${c.terminacionEl}`;
    default:
      return c.descripcion ?? '';
  }
}

/** Una modificación radicada: lo que trae, por dónde va y lo que le toca a quien mira (150). */
export function DetalleModificacion({ id, onVolver, onVerProceso }: { id: string; onVolver: () => void; onVerProceso?: (procesoId: string) => void }) {
  const [t, setT] = useState<TramiteModificacionDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [visto, setVisto] = useState<DocumentoVisible | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [firma, setFirma] = useState({ numero: '', fechaSuscripcion: hoyEnBogota(), rpNumero: '', rpFechaExpedicion: hoyEnBogota() });
  const [publicacion, setPublicacion] = useState({ fechaPublicacion: hoyEnBogota(), secopNumero: '', secopUrl: '' });
  const dialogo = useDialogo();

  const leer = () =>
    contratacionService
      .tramiteModificacion(id)
      .then((d) => {
        setT(d);
        setError(null);
      })
      .catch((err: any) => setError(err.message));

  useEffect(() => {
    leer();
  }, [id]);

  const hacer = async (accion: () => Promise<TramiteModificacionDetalle>, exito: string) => {
    setOcupado(true);
    try {
      setT(await accion());
      setArchivo(null);
      toast.success(exito);
      return true;
    } catch (err: any) {
      toast.error(err.message);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  if (error) return <Aviso tono="error" titulo="No se pudo abrir la modificación">{error}</Aviso>;
  if (!t) return <p className="text-[11.5px] text-slate-400 m-0">Cargando la modificación…</p>;

  const a = t.acciones;

  /**
   * MEJ-019: si se elige a quien ya ocupa ese puesto en el proceso original
   * —el mismo abogado estructurador—, se advierte y se deja seguir.
   */
  const seguirConLosMismos = async (
    asignaciones: { puestoId: string; usuarioId: string }[],
    accion: 'asignación' | 'reasignación',
  ) => {
    const repetidos = mismosDelProceso(asignaciones, t.puestosDelProceso ?? []);
    return repetidos.length === 0 || dialogo.confirmar(avisoMismoDelProceso(repetidos, accion));
  };

  const decidir = (accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR', observaciones?: string, devolverA?: number | null, soportes: File[] = []) =>
    hacer(
      () => contratacionService.decidirModificacion(t.id, accion, observaciones, devolverA, soportes),
      accion === 'APROBAR' ? 'Aprobado' : accion === 'DEVOLVER' ? 'Devuelta' : 'Modificación negada',
    );

  const desistir = async () => {
    const motivo = await dialogo.pedirMotivo({
      titulo: 'Desistir de la modificación',
      descripcion: 'La modificación se cierra sin perfeccionarse y no cambia el contrato.',
      etiqueta: 'Por qué se desiste',
      confirmar: 'Desistir',
      tono: 'peligro',
    });
    if (!motivo) return;
    await hacer(() => contratacionService.desistirModificacion(t.id, motivo), 'Modificación desistida');
  };

  const recibir = (nota: string | undefined, evidencias: File[]) =>
    hacer(() => contratacionService.recibirModificacion(t.id, nota, evidencias), 'Notificación recibida');

  const rechazar = async () => {
    const motivo = await dialogo.pedirMotivo({
      titulo: 'Proceso no válido',
      descripcion: 'La notificación se cierra sin tramitarse. El motivo le llega a quien la radicó.',
      etiqueta: 'Por qué no es válido',
      confirmar: 'Rechazar',
      tono: 'peligro',
    });
    if (!motivo) return;
    await hacer(() => contratacionService.rechazarNotificacionModificacion(t.id, motivo), 'Notificación rechazada');
  };

  const reenviar = async () => {
    const nota = await dialogo.pedirMotivo({
      titulo: 'Reenviar a revisión',
      descripcion: 'La revisión empieza otra vez desde el primer escalón.',
      etiqueta: 'Qué se corrigió',
      confirmar: 'Reenviar',
      opcional: true,
    });
    if (nota === null) return;
    await hacer(() => contratacionService.reenviarModificacion(t.id, nota || undefined), 'Reenviada a revisión');
  };

  const minutas = t.documentos.filter((d) => d.clase !== 'REQUISITO' && d.clase !== 'SOPORTE');
  const viva = t.rondas.find((r) => r.estado === 'EN_CURSO');

  return (
    <div className="space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#003DA5] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5" /> Volver a la bandeja
      </button>

      <section className="bg-white border border-gray-200 rounded-xl px-4 py-4 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-[15px] font-black text-slate-900 m-0">{t.radicado}</h2>
          <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${COLOR_ESTADO[t.estado] ?? ''}`}>{t.estadoNombre}</span>
          <span className="text-[10.5px] font-bold text-slate-500">{t.vinculada ? 'Contrato de la plataforma' : 'Notificación · contrato pasado'}</span>
        </div>
        <p className="text-[12.5px] text-slate-700 m-0">
          Contrato <strong>{t.contratoNumero}</strong>
          {t.contrato ? ` · ${t.contrato.contratistaNombre} · ${pesos.format(t.contrato.valor)}` : ''}
          {t.contrato && onVerProceso && (
            <button type="button" className="ml-2 text-[11.5px] font-bold text-[#003DA5] hover:underline" onClick={() => onVerProceso(t.contrato!.procesoId)}>
              Ver el proceso
            </button>
          )}
        </p>
        <p className="text-[11.5px] text-slate-500 m-0">
          {t.tipos.map((x) => x.nombre).join(' + ')} · radicada por <NombrePersona correo={t.radicadaPor} /> el {momento(t.radicadaAt)}
          {!t.puestos?.length && t.abogadoNombre ? ` · abogado ${t.abogadoNombre}` : ''}
          {!t.puestos?.length && t.revisorNombre ? ` · revisor ${t.revisorNombre}` : ''}
        </p>
        <PuestosDelTramite puestos={t.puestos} />
        {a.reasignar && !!t.puestos?.length && (
          <ReasignarPuesto
            puestos={t.puestos}
            cargar={contratacionService.candidatosModificacion}
            ocupado={ocupado}
            onReasignar={async (datos) =>
              (await seguirConLosMismos([datos], 'reasignación'))
                ? hacer(() => contratacionService.reasignarModificacion(t.id, datos), 'Puesto reasignado')
                : false
            }
          />
        )}
        <p className="text-[12px] text-slate-700 m-0 whitespace-pre-line">{t.justificacion}</p>
        {t.motivoCierre && <Aviso tono="error" titulo={t.estadoNombre}>{t.motivoCierre}</Aviso>}
        {t.estado === 'RECIBIDA' && (
          <Aviso tono="ok" titulo={`Recibida por Contratación${t.recibidaAt ? ` el ${momento(t.recibidaAt)}` : ''}`}>
            El trámite terminó aquí: la modificación sigue por fuera de la plataforma y esto queda como registro.
            {t.recibidaPor && (
              <>
                {' '}Recibió <NombrePersona correo={t.recibidaPor} />.
              </>
            )}
            {t.notaRecibido && <span className="block mt-1 whitespace-pre-line">Nota: {t.notaRecibido}</span>}
          </Aviso>
        )}
        {t.estado === 'PUBLICADA' && (
          <Aviso tono="ok" titulo={`${t.numeroModificacion} · publicada el ${fechaLarga(t.fechaPublicacion!)}`}>
            Suscrita el {fechaLarga(t.fechaSuscripcion!)}{t.secopNumero ? ` · SECOP ${t.secopNumero}` : ''}.
            {t.secopUrl && (
              <a href={t.secopUrl} target="_blank" rel="noreferrer" className="ml-1 font-bold underline inline-flex items-center gap-1">
                Ver en SECOP <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </Aviso>
        )}
      </section>

      {/* ------------------------------------------- lo que le toca a quien mira */}
      {(a.recibir || a.asignar || a.decidir.length > 0 || a.corregirEnRevision || a.reenviar || a.enviarMinuta || a.perfeccionar || a.publicar) && (
        <section className="bg-white border-2 border-[#003DA5] rounded-xl px-4 py-4 space-y-3">
          <h3 className="text-[13px] font-extrabold text-[#003DA5] m-0">Te toca</h3>

          <AvisoDeDevolucion eventos={t.eventos} documentos={t.documentos} onVer={(d) => verODescargar(d, setVisto)} />

          {(a.recibir || a.rechazar) &&
            (() => {
              const noValido = a.rechazar && (
                <BotonSecundario icono={<Ban className="w-3.5 h-3.5" />} disabled={ocupado} onClick={rechazar}>
                  Proceso no válido
                </BotonSecundario>
              );
              return a.recibir ? (
                <DarPorRecibida ocupado={ocupado} onRecibir={recibir} junto={noValido} />
              ) : (
                <div className="flex items-center gap-2 flex-wrap">{noValido}</div>
              );
            })()}

          {a.asignar && (
            <AsignarPuestos
              cargar={contratacionService.candidatosModificacion}
              ocupado={ocupado}
              onAsignar={async (asignaciones) => {
                if (!(await seguirConLosMismos(asignaciones, 'asignación'))) return;
                await hacer(() => contratacionService.asignarModificacion(t.id, asignaciones), 'Asignada');
              }}
            />
          )}

          {a.decidir.length > 0 && a.escalonPendiente && (
            <DecidirEscalon
              acciones={a.decidir}
              escalon={a.escalonPendiente.nombre}
              fase={a.escalonPendiente.fase}
              devuelveAlQueEnvio={a.devuelveAlQueEnvio}
              devuelveAEscalones={a.devuelveAEscalones}
              alQueEnvio={a.escalonPendiente.fase === 'REVISION' ? 'El área (vuelve a radicar)' : `Quien elaboró la minuta${t.abogadoNombre ? ` (${t.abogadoNombre})` : ''}`}
              ocupado={ocupado}
              onDecidir={decidir}
            />
          )}

          {a.corregirEnRevision && (
            <CorregirEnRevision
              ocupado={ocupado}
              documentos={[
                ...(minutas.some((d) => d.clase === 'MINUTA' && d.vigente) ? [{ id: null, nombre: 'Minuta de la modificación' }] : []),
                ...t.requisitos.filter((r) => r.documento).map((r) => ({ id: r.id, nombre: r.nombre })),
              ]}
              onCorregir={(nota, archivo, requisitoId) =>
                hacer(() => contratacionService.corregirModificacion(t.id, nota, archivo, requisitoId), 'Corrección cargada; se le avisó al área')
              }
            />
          )}

          {a.reenviar && (
            <div className="space-y-2">
              <p className="text-[11.5px] text-slate-600 m-0">Corrige los documentos de abajo y reenvía.</p>
              <Boton icono={<Send className="w-3.5 h-3.5" />} disabled={ocupado} onClick={reenviar}>Reenviar a revisión</Boton>
            </div>
          )}

          {a.enviarMinuta && (
            <div className="space-y-2">
              <SelectorArchivo etiqueta="Minuta de la modificación" archivo={archivo} onElegir={setArchivo} id="mod-minuta" />
              <Boton icono={<Send className="w-3.5 h-3.5" />} disabled={ocupado || !archivo} falta={faltantes([!!archivo, 'Cargar la minuta de la modificación'])} onClick={() => hacer(() => contratacionService.enviarMinutaModificacion(t.id, archivo!), 'Minuta enviada al visto bueno')}>
                Enviar al visto bueno
              </Boton>
            </div>
          )}

          {a.perfeccionar && (
            <div className="space-y-2">
              <p className="text-[11.5px] text-slate-600 m-0">Al subir la minuta firmada la modificación queda perfeccionada y el contrato cambia.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="firma-numero" className="block text-xs font-bold text-gray-600 mb-1.5">Número de la modificación <span className="text-red-600">*</span></label>
                  <input id="firma-numero" className={campo} placeholder="Modificación No. 1" value={firma.numero} onChange={(e) => setFirma((f) => ({ ...f, numero: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="firma-fecha" className="block text-xs font-bold text-gray-600 mb-1.5">Fecha de suscripción <span className="text-red-600">*</span></label>
                  <input id="firma-fecha" type="date" max={hoyEnBogota()} className={campo} value={firma.fechaSuscripcion} onChange={(e) => setFirma((f) => ({ ...f, fechaSuscripcion: e.target.value }))} />
                </div>
                {a.pideRp && (
                  <>
                    <div>
                      <label htmlFor="firma-rp" className="block text-xs font-bold text-gray-600 mb-1.5">Número del RP de la adición <span className="text-red-600">*</span></label>
                      <input id="firma-rp" className={campo} value={firma.rpNumero} onChange={(e) => setFirma((f) => ({ ...f, rpNumero: e.target.value }))} />
                    </div>
                    <div>
                      <label htmlFor="firma-rp-fecha" className="block text-xs font-bold text-gray-600 mb-1.5">Fecha del RP <span className="text-red-600">*</span></label>
                      <input id="firma-rp-fecha" type="date" max={hoyEnBogota()} className={campo} value={firma.rpFechaExpedicion} onChange={(e) => setFirma((f) => ({ ...f, rpFechaExpedicion: e.target.value }))} />
                    </div>
                  </>
                )}
              </div>
              <SelectorArchivo etiqueta="Minuta firmada" archivo={archivo} onElegir={setArchivo} id="mod-firmada" />
              <Boton
                icono={<Stamp className="w-3.5 h-3.5" />}
                disabled={ocupado || !archivo || !firma.numero.trim() || (a.pideRp && !firma.rpNumero.trim())}
                falta={faltantes([!!firma.numero.trim(), 'Escribir el número de la modificación'], [!a.pideRp || !!firma.rpNumero.trim(), 'Escribir el número del RP de la adición'], [!!archivo, 'Cargar la minuta firmada'])}
                onClick={() =>
                  hacer(
                    () =>
                      contratacionService.perfeccionarModificacion(
                        t.id,
                        a.pideRp ? firma : { numero: firma.numero, fechaSuscripcion: firma.fechaSuscripcion },
                        archivo!,
                      ),
                    'Modificación perfeccionada: el contrato ya cambió',
                  )
                }
              >
                Enviar documentos definitivos
              </Boton>
            </div>
          )}

          {a.publicar && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="pub-fecha" className="block text-xs font-bold text-gray-600 mb-1.5">Fecha de publicación <span className="text-red-600">*</span></label>
                  <input id="pub-fecha" type="date" max={hoyEnBogota()} className={campo} value={publicacion.fechaPublicacion} onChange={(e) => setPublicacion((p) => ({ ...p, fechaPublicacion: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="pub-numero" className="block text-xs font-bold text-gray-600 mb-1.5">Número en SECOP</label>
                  <input id="pub-numero" className={campo} value={publicacion.secopNumero} onChange={(e) => setPublicacion((p) => ({ ...p, secopNumero: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="pub-url" className="block text-xs font-bold text-gray-600 mb-1.5">Enlace en SECOP</label>
                  <input id="pub-url" className={campo} value={publicacion.secopUrl} onChange={(e) => setPublicacion((p) => ({ ...p, secopUrl: e.target.value }))} />
                </div>
              </div>
              <SelectorArchivo etiqueta="Evidencia de la publicación" archivo={archivo} onElegir={setArchivo} id="mod-secop" />
              <Boton
                icono={<Upload className="w-3.5 h-3.5" />}
                disabled={ocupado || !archivo}
                falta={faltantes([!!archivo, 'Cargar la evidencia de la publicación'])}
                onClick={() =>
                  hacer(
                    () =>
                      contratacionService.publicarModificacionTramite(
                        t.id,
                        {
                          fechaPublicacion: publicacion.fechaPublicacion,
                          secopNumero: publicacion.secopNumero.trim() || undefined,
                          secopUrl: publicacion.secopUrl.trim() || undefined,
                        },
                        archivo!,
                      ),
                    'Publicada; se le avisó al supervisor',
                  )
                }
              >
                Cargar la publicación
              </Boton>
            </div>
          )}
        </section>
      )}

      {t.cambios.length > 0 && (
        <Tarjeta titulo="Cambios">
          {t.cambios.map((c) => (
            <div key={c.id} className="flex items-start gap-2">
              <FileText className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
              <p className="text-[12px] text-slate-700 m-0">
                <strong>{c.tipoNombre}</strong> {resumenDelCambio(c)}
                {c.estado === 'APROBADA' && <span className="ml-2 text-[10px] font-bold text-emerald-700">aplicado al contrato</span>}
              </p>
            </div>
          ))}
        </Tarjeta>
      )}

      {!t.vinculada && (
        <Tarjeta titulo="Datos del contrato pasado">
          <DatosContratoPasado datos={t.datosContrato} campos={t.camposContrato} />
        </Tarjeta>
      )}

      <Tarjeta titulo="Documentos">
        <DocumentosDelTramite
          requisitos={t.requisitos}
          documentos={t.documentos}
          nombresDeClase={NOMBRES_DE_CLASE}
          puedeCargar={!!a.corregirDocumentos && !ocupado}
          onSubir={(requisitoId, f) => hacer(() => contratacionService.subirDocumentoModificacion(t.id, requisitoId, f), 'Documento cargado')}
          onVer={(d) => verODescargar(d, setVisto)}
          adicionales={{
            puede: !!a.adjuntar,
            onAdjuntar: (archivos, descripcion) =>
              hacer(
                () => contratacionService.adjuntarAdicionalesModificacion(t.id, archivos, descripcion),
                archivos.length === 1 ? 'Documento adjuntado' : `${archivos.length} documentos adjuntados`,
              ),
            onRetirar: (documentoId) => hacer(() => contratacionService.retirarAdicionalModificacion(t.id, documentoId), 'Documento retirado'),
          }}
        />
      </Tarjeta>

      {t.rondas.length > 0 && (
        <Tarjeta titulo={viva ? `${viva.fase === 'REVISION' ? 'Revisión' : 'Visto bueno'} en curso` : 'Revisiones'}>
          <RondasDelTramite rondas={t.rondas} />
        </Tarjeta>
      )}

      <Tarjeta titulo="Historial">
        <HistorialDelTramite eventos={t.eventos} nombres={NOMBRE_ACCION} documentos={t.documentos} onVer={(d) => verODescargar(d, setVisto)} />
      </Tarjeta>

      {a.desistir && (
        <BotonSecundario icono={<X className="w-3.5 h-3.5" />} disabled={ocupado} onClick={desistir}>
          Desistir de la modificación
        </BotonSecundario>
      )}

      <VisorDocumento documento={visto} onClose={() => setVisto(null)} />
      {dialogo.elemento}
    </div>
  );
}
