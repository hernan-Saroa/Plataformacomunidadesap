import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  FileText,
  Gavel,
  Megaphone,
  Plus,
  Undo2,
  UploadCloud,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import {
  ActoAdjudicacion,
  AudienciaAdjudicacion,
  EstadoAdjudicacion,
  EstadoAudienciaAdjudicacion,
  EstadoDeclaratoriaDesierta,
  EstadoInformeDefinitivoProceso,
  EvidenciaFirmaOtp,
  InformeDefinitivo,
  TipoPersonaContratista,
  TipoPiezaAudiencia,
  VersionInformeDefinitivo,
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
import { fechaLarga, momentoConHora } from '../shared/fechas';
import { PanelDesierta } from './PanelDesierta';
import { useFirma } from '../shared/useFirma';
import { useDialogo } from '../shared/useDialogo';
import { faltantes, minimoCaracteres } from '../shared/InfoAyuda';

interface Props {
  procesoId: string;
  onCambio?: () => void;
}

const NUMERAL_AUDIENCIA = '7.1';
const NUMERAL_SOBRE = '7.1.1';
const NUMERAL_INFORME_DEFINITIVO = '7.2';
const NUMERAL_ACTO = '7.3';

const pesos = (valor: number | null) =>
  valor == null
    ? '—'
    : new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
      }).format(valor);

const ETIQUETA_PIEZA: Record<TipoPiezaAudiencia, string> = {
  GRABACION: 'Grabación',
  OBSERVACION: 'Observación y respuesta',
  ANEXO: 'Anexo',
};

/** Vacío es "no viene", no cero. */
/** Basta con que tenga arroba y dominio: el servidor valida el resto. */
const correoValido = (texto: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto.trim());

const aNumero = (texto: string): number | undefined => {
  const limpio = texto.trim();
  if (!limpio) return undefined;
  const numero = Number(limpio);
  return Number.isNaN(numero) ? undefined : numero;
};

/**
 * Etapa 7 · Adjudicación del proceso (EFDS-1159).
 *
 * Un solo panel para las cuatro actividades, con el mismo criterio del traslado:
 * para el usuario es un solo desenlace —audiencia, sobre económico, informe
 * definitivo y acto—, y partirlo obligaría a saltar entre pantallas para saber
 * en qué paso va.
 *
 * Lo que la pantalla insiste en decir es de dónde sale cada cosa: el informe
 * definitivo **propone** una ganadora y el acto **decide**. Cuando el acto se
 * aparta del informe, eso se ve.
 */
export function PanelAdjudicacion({ procesoId, onCambio }: Props) {
  const dialogo = useDialogo();
  const firmaAudiencia = useFirma(NUMERAL_AUDIENCIA, 'Registrar la audiencia de adjudicación');
  const firmaSobre = useFirma(NUMERAL_SOBRE, 'Abrir el sobre económico');
  const firmaInformeDefinitivo = useFirma(
    NUMERAL_INFORME_DEFINITIVO,
    'Publicar el informe definitivo',
  );
  const firmaActo = useFirma(NUMERAL_ACTO, 'Adjudicar el proceso');
  const [audiencia, setAudiencia] = useState<EstadoAudienciaAdjudicacion | null>(null);
  const [definitivo, setDefinitivo] = useState<EstadoInformeDefinitivoProceso | null>(null);
  const [acto, setActo] = useState<EstadoAdjudicacion | null>(null);
  const [desierta, setDesierta] = useState<EstadoDeclaratoriaDesierta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Audiencia
  const [celebrando, setCelebrando] = useState(false);
  const [celebradaAt, setCelebradaAt] = useState('');
  const [presididaPor, setPresididaPor] = useState('');
  const [resumen, setResumen] = useState('');
  const [actaArchivo, setActaArchivo] = useState<File | null>(null);

  // Sobre económico
  const [abriendoSobre, setAbriendoSobre] = useState(false);
  const [sobreOferta, setSobreOferta] = useState('');
  const [sobreValor, setSobreValor] = useState('');
  const [sobreEvidencia, setSobreEvidencia] = useState<File | null>(null);

  // Informe definitivo
  const [documentoDefinitivo, setDocumentoDefinitivo] = useState<File | null>(null);
  // La ganadora se decide en el definitivo (EFDS-1157).
  const [ganadoraDefinitivo, setGanadoraDefinitivo] = useState('');
  const [valorDefinitivo, setValorDefinitivo] = useState('');
  /** Sesión de QA del 04/11: anexos opcionales y por qué cambia frente al preliminar. */
  const [anexosDefinitivo, setAnexosDefinitivo] = useState<File[]>([]);
  const [cambiosDefinitivo, setCambiosDefinitivo] = useState('');
  const [enlaceDefinitivo, setEnlaceDefinitivo] = useState('');
  const [evidenciaDefinitivo, setEvidenciaDefinitivo] = useState<File | null>(null);

  // Acto
  const [adjudicando, setAdjudicando] = useState(false);
  const [adjudicatario, setAdjudicatario] = useState('');
  const [numeroActo, setNumeroActo] = useState('');
  const [fechaActo, setFechaActo] = useState('');
  const [valorAdjudicado, setValorAdjudicado] = useState('');
  const [correoContratista, setCorreoContratista] = useState('');
  const [justificacion, setJustificacion] = useState('');
  // Sin convocatoria (directa) no hay ofertas: el acto nombra al contratista.
  const [contratistaNombre, setContratistaNombre] = useState('');
  const [contratistaDocumento, setContratistaDocumento] = useState('');
  const [contratistaTipo, setContratistaTipo] = useState<TipoPersonaContratista>('NATURAL');
  const [actoArchivo, setActoArchivo] = useState<File | null>(null);
  const [medioActo, setMedioActo] = useState('');
  const [evidenciaActo, setEvidenciaActo] = useState<File | null>(null);

  const leer = () =>
    Promise.all([
      contratacionService.audienciaAdjudicacion(procesoId),
      contratacionService.informeDefinitivo(procesoId),
      contratacionService.adjudicacion(procesoId),
      contratacionService.declaratoriaDesierta(procesoId),
    ])
      .then(([a, d, ac, de]) => {
        setAudiencia(a);
        setDefinitivo(d);
        setActo(ac);
        setDesierta(de);
        setError(null);
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setCargando(false));

  useEffect(() => {
    setCargando(true);
    leer();
  }, [procesoId]);

  const conGuardado = async (accion: () => Promise<void>, exito: string) => {
    setGuardando(true);
    try {
      await accion();
      await leer();
      toast.success(exito);
      onCambio?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const celebrar = (firmaOtp?: EvidenciaFirmaOtp) =>
    conGuardado(async () => {
      await contratacionService.celebrarAudiencia(
        procesoId,
        {
          celebradaAt: new Date(celebradaAt).toISOString(),
          presididaPor: presididaPor.trim(),
          resumen,
          firma: firmaOtp,
        },
        actaArchivo as File,
      );
      setCelebrando(false);
      setCelebradaAt('');
      setPresididaPor('');
      setResumen('');
      setActaArchivo(null);
    }, 'Audiencia registrada');

  const abrirSobre = (firmaOtp?: EvidenciaFirmaOtp) =>
    conGuardado(async () => {
      await contratacionService.abrirSobreEconomico(
        procesoId,
        {
          oferenteId: sobreOferta,
          valorOfertado: aNumero(sobreValor) as number,
          firma: firmaOtp,
        },
        sobreEvidencia,
      );
      setAbriendoSobre(false);
      setSobreOferta('');
      setSobreValor('');
      setSobreEvidencia(null);
    }, 'Sobre económico abierto');

  const generarDefinitivo = async () => {
    // Actualizar deja una versión nueva en el historial: tiene que decir por qué.
    let motivo: string | undefined;
    if (definitivo?.actualizarPideMotivo) {
      const pedido = await dialogo.pedirMotivo({
        titulo: 'Actualizar el informe definitivo',
        descripcion:
          definitivo.informe?.estado === 'PUBLICADO'
            ? 'La versión publicada queda en el historial y la nueva hay que publicarla otra vez en SECOP.'
            : 'La versión anterior queda en el historial con este motivo.',
        etiqueta: 'Motivo de la actualización',
        confirmar: 'Actualizar el informe',
      });
      if (!pedido) return;
      motivo = pedido;
    }

    await conGuardado(async () => {
      await contratacionService.generarInformeDefinitivo(
        procesoId,
        documentoDefinitivo,
        motivo,
        {
          oferenteId: ganadoraDefinitivo || undefined,
          valorEvaluado: aNumero(valorDefinitivo),
          justificacionCambios: cambiosDefinitivo,
        },
        anexosDefinitivo,
      );
      setDocumentoDefinitivo(null);
      setGanadoraDefinitivo('');
      setValorDefinitivo('');
      setAnexosDefinitivo([]);
      setCambiosDefinitivo('');
    }, motivo ? 'Informe definitivo actualizado' : 'Informe definitivo generado');
  };

  const publicarDefinitivo = (firmaOtp?: EvidenciaFirmaOtp) =>
    conGuardado(async () => {
      await contratacionService.publicarInformeDefinitivo(
        procesoId,
        enlaceDefinitivo.trim(),
        evidenciaDefinitivo as File,
        firmaOtp,
      );
      setEnlaceDefinitivo('');
      setEvidenciaDefinitivo(null);
    }, 'Informe definitivo publicado');

  const adjudicar = (firmaOtp?: EvidenciaFirmaOtp) =>
    conGuardado(async () => {
      await contratacionService.adjudicar(
        procesoId,
        {
          ...(acto?.sinConvocatoria
            ? {
                contratistaNombre: contratistaNombre.trim(),
                contratistaDocumento: contratistaDocumento.trim(),
                contratistaTipo,
              }
            : { oferenteId: adjudicatario }),
          numeroActo: numeroActo.trim(),
          fechaActo,
          valorAdjudicado: aNumero(valorAdjudicado) as number,
          correoContratista: correoContratista.trim() || undefined,
          justificacion: justificacion.trim() || undefined,
          firma: firmaOtp,
        },
        actoArchivo as File,
      );
      setAdjudicando(false);
      setAdjudicatario('');
      setNumeroActo('');
      setFechaActo('');
      setValorAdjudicado('');
      setCorreoContratista('');
      setJustificacion('');
      setContratistaNombre('');
      setContratistaDocumento('');
      setActoArchivo(null);
    }, 'Proceso adjudicado');

  const publicarActo = () =>
    conGuardado(async () => {
      await contratacionService.publicarActoAdjudicacion(
        procesoId,
        { medioPublicacion: medioActo.trim() },
        evidenciaActo as File,
      );
      setMedioActo('');
      setEvidenciaActo(null);
    }, 'Acto notificado y publicado');

  const revocar = async () => {
    const motivo = await dialogo.pedirMotivo({
      titulo: 'Revocar el acto de adjudicación',
      descripcion: 'Revocar deja el proceso sin adjudicatario. El acto revocado queda en el expediente.',
      etiqueta: 'Motivo de la revocatoria',
      confirmar: 'Revocar el acto',
      tono: 'peligro',
    });
    if (!motivo) return;
    await conGuardado(
      () => contratacionService.revocarActoAdjudicacion(procesoId, motivo).then(() => undefined),
      'Acto revocado',
    );
  };

  const anularAudiencia = async () => {
    const motivo = await dialogo.pedirMotivo({
      titulo: 'Anular la audiencia de adjudicación',
      etiqueta: 'Motivo de la anulación',
      confirmar: 'Anular la audiencia',
      tono: 'peligro',
    });
    if (!motivo) return;
    await conGuardado(
      () => contratacionService.anularAudiencia(procesoId, motivo).then(() => undefined),
      'Audiencia anulada',
    );
  };

  if (cargando) {
    return (
      <Marco>
        <Titulo>Adjudicación del proceso</Titulo>
        <p className="text-[12.5px] text-slate-500 m-0">Cargando…</p>
      </Marco>
    );
  }

  if (error || !audiencia || !definitivo || !acto || !desierta) {
    return (
      <Marco>
        <Titulo>Adjudicación del proceso</Titulo>
        <Aviso tono="error" titulo="No se pudo cargar la adjudicación">
          {error ?? 'Intenta de nuevo.'}
        </Aviso>
      </Marco>
    );
  }

  const laAudiencia = audiencia.audiencia;
  const elDefinitivo = definitivo.informe;
  const elActo = acto.acto;
  const sinConvocatoria = acto.sinConvocatoria;
  const faltaAdjudicatario = sinConvocatoria
    ? !contratistaNombre.trim() || !contratistaDocumento.trim()
    : !adjudicatario;

  // El adjudicatario elegido contra el que propone el informe: la contradicción
  // se muestra mientras se llena el formulario, no después de guardar.
  const seApartaDelInforme =
    !!adjudicatario &&
    !!acto.ganadoraPropuesta &&
    adjudicatario !== acto.ganadoraPropuesta.oferenteId;

  // Declarado desierto, la etapa 7 no sigue. Se dice por qué en vez de mostrar
  // botones que el backend va a rechazar; lo único que queda vivo es la propia
  // declaratoria, que se puede publicar y revocar.
  if (desierta.declaratoria) {
    return (
      <Marco>
        <Titulo>Adjudicación del proceso</Titulo>
        <Aviso tono="aviso" titulo="El proceso se declaró desierto">
          No hay audiencia, informe definitivo ni acto que adelantar: el proceso terminó sin
          contrato. Revocar la declaratoria devuelve la etapa a donde estaba.
        </Aviso>
        <PanelDesierta procesoId={procesoId} estado={desierta} onCambio={leer} />
      </Marco>
    );
  }

  return (
    <Marco>
      <Titulo>Adjudicación del proceso</Titulo>
      {sinConvocatoria ? (
        <Ayuda>
          Esta modalidad no recibe ofertas: no hay traslado, audiencia ni informe de evaluación
          definitivo. El Ordenador del Gasto emite el acto y en él dice a quién se adjudica y por
          cuánto; el contrato de la 8.1 parte de ahí.
        </Ayuda>
      ) : (
        <Ayuda>
          Cerrado el traslado, la entidad celebra la audiencia —donde la modalidad lo exige, allí
          se abre el sobre económico—, produce el informe de evaluación definitivo y adjudica por
          acto del Ordenador del Gasto. El informe propone; el acto decide.
        </Ayuda>
      )}

      {!sinConvocatoria && !audiencia.trasladoCerrado && (
        <Pendiente
          falta="6.6"
          texto="El traslado del informe de evaluación sigue abierto: mientras corra, la evaluación todavía se puede mover."
        />
      )}

      {/* ------------------------------------------ 7.1 y 7.1.1 · audiencia --- */}

      {!sinConvocatoria && (
      <>
      {audiencia.aplica ? (
        <div className="space-y-2.5">
          <p className="text-[12.5px] font-bold text-slate-800 m-0 pt-1">
            Audiencia de adjudicación
          </p>

          {laAudiencia ? (
            <ResumenAudiencia audiencia={laAudiencia} />
          ) : (
            <p className="text-[12px] text-slate-500 m-0">
              Todavía no se ha registrado la audiencia.
            </p>
          )}

          {audiencia.puedeCelebrar &&
            (celebrando ? (
              <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
                <label className="block">
                  <span className="text-[11.5px] text-slate-500">
                    Fecha y hora en que se celebró
                  </span>
                  <input
                    type="datetime-local"
                    className={campo}
                    value={celebradaAt}
                    onChange={(e) => setCelebradaAt(e.target.value)}
                  />
                </label>
                <input
                  className={campo}
                  placeholder="Quién la presidió, tal como firma el acta"
                  value={presididaPor}
                  onChange={(e) => setPresididaPor(e.target.value)}
                />
                <textarea
                  className={`${campo} min-h-[64px]`}
                  placeholder="Resumen de lo que ocurrió (opcional)"
                  value={resumen}
                  onChange={(e) => setResumen(e.target.value)}
                />
                <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
                  <UploadCloud size={15} className="text-slate-400" />
                  <span>{actaArchivo?.name ?? 'Adjuntar el acta de la audiencia'}</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => setActaArchivo(e.target.files?.[0] ?? null)}
                  />
                </label>
                <div className="flex gap-2">
                  <Boton
                    icono={<Gavel className="w-3.5 h-3.5" />}
                    onClick={() => firmaAudiencia.conFirma(celebrar)}
                    disabled={guardando || !celebradaAt || !presididaPor.trim() || !actaArchivo}
                    falta={faltantes([!!celebradaAt, 'Indicar cuándo se celebró la audiencia'], [!!presididaPor.trim(), 'Escribir quién la presidió'], [!!actaArchivo, 'Adjuntar el acta de la audiencia'])}
                  >
                    Registrar audiencia
                  </Boton>
                  <BotonSecundario
                    icono={<X className="w-3.5 h-3.5" />}
                    onClick={() => setCelebrando(false)}
                  >
                    Cancelar
                  </BotonSecundario>
                </div>
              </div>
            ) : (
              <BotonSecundario
                icono={<Plus className="w-3.5 h-3.5" />}
                onClick={() => setCelebrando(true)}
              >
                Registrar la audiencia
              </BotonSecundario>
            ))}

          {laAudiencia && (
            <BotonSecundario
              peligro
              icono={<Undo2 className="w-3.5 h-3.5" />}
              onClick={anularAudiencia}
              disabled={guardando}
            >
              Anular la audiencia
            </BotonSecundario>
          )}

          {/* El sobre económico solo donde la matriz lo deja. */}
          {laAudiencia &&
            (audiencia.aplicaSobreEconomico ? (
              abriendoSobre ? (
                <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
                  <select
                    className={campo}
                    value={sobreOferta}
                    onChange={(e) => setSobreOferta(e.target.value)}
                  >
                    <option value="">¿De qué oferta es el sobre?</option>
                    {audiencia.ofertas.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.numero}. {o.nombre}
                      </option>
                    ))}
                  </select>
                  <input
                    className={campo}
                    placeholder="Valor que traía el sobre"
                    value={sobreValor}
                    onChange={(e) => setSobreValor(e.target.value)}
                  />
                  <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
                    <UploadCloud size={15} className="text-slate-400" />
                    <span>
                      {sobreEvidencia?.name ??
                        'Adjuntar la oferta económica del proveedor, en el formato diligenciado'}
                    </span>
                    <input
                      type="file"
                      aria-label="Oferta económica del proveedor"
                      className="hidden"
                      onChange={(e) => setSobreEvidencia(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <p className="text-[11px] text-slate-500 m-0">
                    El acta de la audiencia es la que se cargó al registrarla (7.1). No se pide video.
                  </p>
                  <div className="flex gap-2">
                    <Boton
                      icono={<Plus className="w-3.5 h-3.5" />}
                      onClick={() => firmaSobre.conFirma(abrirSobre)}
                      disabled={
                        guardando || !sobreOferta || aNumero(sobreValor) == null || !sobreEvidencia
                      }
                      falta={faltantes([!!sobreOferta, 'Elegir la oferta del proveedor'], [aNumero(sobreValor) != null, 'Escribir el valor que traía el sobre'], [!!sobreEvidencia, 'Adjuntar la evidencia del sobre'])}
                    >
                      Abrir sobre
                    </Boton>
                    <BotonSecundario
                      icono={<X className="w-3.5 h-3.5" />}
                      onClick={() => setAbriendoSobre(false)}
                    >
                      Cancelar
                    </BotonSecundario>
                  </div>
                </div>
              ) : (
                <BotonSecundario
                  icono={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => setAbriendoSobre(true)}
                >
                  Abrir un sobre económico
                </BotonSecundario>
              )
            ) : (
              <p className="text-[11.5px] text-slate-500 m-0">
                {audiencia.motivoNoAplicaSobre ??
                  'El sobre económico solo se abre en audiencia en la licitación de obra pública.'}
              </p>
            ))}
        </div>
      ) : (
        <Aviso tono="aviso" titulo="Esta modalidad no celebra audiencia de adjudicación">
          {audiencia.motivoNoAplica ?? 'La modalidad del proceso no adelanta audiencia.'}
        </Aviso>
      )}

      {/* ----------------------------------- 7.2 · informe definitivo ------- */}

      <div className="space-y-2.5">
        <p className="text-[12.5px] font-bold text-slate-800 m-0 pt-1">
          Informe de evaluación definitivo
        </p>

        {definitivo.audienciaPendiente && (
          <Pendiente
            falta="7.1"
            texto="La audiencia todavía no se ha registrado: el informe definitivo se genera después de ella."
          />
        )}

        {elDefinitivo ? (
          <ResumenDefinitivo informe={elDefinitivo} />
        ) : (
          <p className="text-[12px] text-slate-500 m-0">Todavía no se ha generado.</p>
        )}

        {definitivo.puedeGenerar && (
          <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
            <p className="text-[11.5px] text-slate-500 m-0">
              Aquí se define la oferta ganadora: la evaluación preliminar no la nombra. Toma el
              informe vigente del comité —no el que se trasladó— y resuelve qué cambió desde el
              preliminar.
              {elDefinitivo &&
                ' Se puede actualizar después de la audiencia, también ya publicado, mientras no haya acto de adjudicación: cada versión queda en el historial con su motivo.'}
            </p>
            <label className="block">
              <span className="text-[11.5px] text-slate-600">
                Oferta ganadora{' '}
                {elDefinitivo?.resultado.ganadora ? (
                  <>(se conserva {elDefinitivo.resultado.ganadora.nombre} si no eliges otra)</>
                ) : (
                  <span className="text-red-600">*</span>
                )}
              </span>
              <select
                className={campo}
                aria-label="Oferta ganadora del informe definitivo"
                value={ganadoraDefinitivo}
                onChange={(e) => setGanadoraDefinitivo(e.target.value)}
              >
                <option value="">
                  {elDefinitivo?.resultado.ganadora ? 'La misma' : 'Elige la oferta que gana…'}
                </option>
                {acto.ofertas.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.numero}. {o.nombre}
                  </option>
                ))}
              </select>
            </label>
            <input
              className={campo}
              aria-label="Valor evaluado de la ganadora"
              placeholder="Valor evaluado (en blanco, el valor ofertado)"
              value={valorDefinitivo}
              onChange={(e) => setValorDefinitivo(e.target.value)}
            />
            <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
              <UploadCloud size={15} className="text-slate-400" />
              <span>{documentoDefinitivo?.name ?? 'Adjuntar el informe definitivo'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setDocumentoDefinitivo(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
              <UploadCloud size={15} className="text-slate-400" />
              <span>
                {anexosDefinitivo.length
                  ? anexosDefinitivo.map((a) => a.name).join(', ')
                  : 'Documentos adicionales (opcional, hasta 10)'}
              </span>
              <input
                type="file"
                multiple
                className="hidden"
                aria-label="Documentos adicionales del informe definitivo"
                onChange={(e) => setAnexosDefinitivo(Array.from(e.target.files ?? []).slice(0, 10))}
              />
            </label>
            <label className="block">
              <span className="text-[11.5px] text-slate-600">
                Justificación de los cambios frente al informe preliminar
              </span>
              <textarea
                rows={2}
                className={campo}
                aria-label="Justificación de los cambios frente al informe preliminar"
                placeholder="Si cambió el proponente ganador o el valor evaluado: por ejemplo, una oferta se descartó por falta de garantías"
                value={cambiosDefinitivo}
                onChange={(e) => setCambiosDefinitivo(e.target.value)}
              />
              <span className="text-[11px] text-slate-500">
                Queda en el historial del proceso con la fecha y el usuario.
              </span>
            </label>
            <Boton
              icono={<FileText className="w-3.5 h-3.5" />}
              onClick={generarDefinitivo}
              disabled={
                guardando ||
                (!elDefinitivo && !documentoDefinitivo) ||
                (!elDefinitivo?.resultado.ganadora && !ganadoraDefinitivo)
              }
              falta={faltantes([!!elDefinitivo || !!documentoDefinitivo, 'Adjuntar el informe definitivo'], [!!elDefinitivo?.resultado.ganadora || !!ganadoraDefinitivo, 'Elegir la oferta ganadora del informe definitivo'])}
            >
              {elDefinitivo ? 'Actualizar informe definitivo' : 'Generar informe definitivo'}
            </Boton>
          </div>
        )}

        {definitivo.puedePublicar && (
          <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
            <input
              type="url"
              className={campo}
              aria-label="Enlace de la publicación en SECOP"
              placeholder="Enlace de la publicación en SECOP (https://…)"
              value={enlaceDefinitivo}
              onChange={(e) => setEnlaceDefinitivo(e.target.value)}
            />
            {enlaceDefinitivo.trim() && !esEnlace(enlaceDefinitivo) && (
              <span className="text-[11px] text-red-600">
                El enlace tiene que ser una dirección completa, con https://
              </span>
            )}
            <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
              <UploadCloud size={15} className="text-slate-400" />
              <span>{evidenciaDefinitivo?.name ?? 'Adjuntar el archivo de evidencia de la publicación'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setEvidenciaDefinitivo(e.target.files?.[0] ?? null)}
              />
            </label>
            <Boton
              icono={<Megaphone className="w-3.5 h-3.5" />}
              onClick={() => firmaInformeDefinitivo.conFirma(publicarDefinitivo)}
              disabled={guardando || !evidenciaDefinitivo || !esEnlace(enlaceDefinitivo)}
              falta={faltantes([esEnlace(enlaceDefinitivo), 'Pegar el enlace de la publicación en SECOP (https://…)'], [!!evidenciaDefinitivo, 'Adjuntar la evidencia de la publicación'])}
            >
              Publicar informe definitivo
            </Boton>
          </div>
        )}
      </div>
      </>
      )}

      {/* -------------------------------------------- 7.3 · el acto --------- */}

      <div className="space-y-2.5">
        <p className="text-[12.5px] font-bold text-slate-800 m-0 pt-1">Acto de adjudicación</p>

        {!sinConvocatoria && !acto.informeDefinitivoPublicado && (
          <Pendiente
            falta="7.2"
            texto="El informe definitivo no se ha publicado: adjudicar sin él sería firmar sobre una evaluación que todavía se puede mover."
          />
        )}

        {acto.ganadoraPropuesta && !elActo && (
          <p className="text-[12px] text-slate-600 m-0">
            El informe definitivo propone a <strong>{acto.ganadoraPropuesta.nombre}</strong>
            {acto.ganadoraPropuesta.valorEvaluado != null && (
              <> por {pesos(acto.ganadoraPropuesta.valorEvaluado)}</>
            )}
            . El acto puede apartarse de esa propuesta, pero entonces tiene que decir por qué.
          </p>
        )}

        {elActo && <ResumenActo acto={elActo} />}

        {acto.puedeAdjudicar &&
          (adjudicando ? (
            <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
              {sinConvocatoria ? (
                <>
                  <input
                    className={campo}
                    aria-label="Nombre del contratista"
                    placeholder="A quién se adjudica: nombre o razón social"
                    value={contratistaNombre}
                    onChange={(e) => setContratistaNombre(e.target.value)}
                  />
                  <input
                    className={campo}
                    aria-label="Documento del contratista"
                    placeholder="Cédula o NIT"
                    value={contratistaDocumento}
                    onChange={(e) => setContratistaDocumento(e.target.value)}
                  />
                  <select
                    className={campo}
                    aria-label="Tipo de persona del contratista"
                    value={contratistaTipo}
                    onChange={(e) => setContratistaTipo(e.target.value as TipoPersonaContratista)}
                  >
                    <option value="NATURAL">Persona natural</option>
                    <option value="JURIDICA">Persona jurídica</option>
                  </select>
                </>
              ) : (
                <select
                  className={campo}
                  value={adjudicatario}
                  onChange={(e) => setAdjudicatario(e.target.value)}
                >
                  <option value="">¿A quién se adjudica?</option>
                  {acto.ofertas.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.numero}. {o.nombre}
                    </option>
                  ))}
                </select>
              )}
              <input
                className={campo}
                placeholder="Número de la resolución"
                value={numeroActo}
                onChange={(e) => setNumeroActo(e.target.value)}
              />
              <label className="block">
                <span className="text-[11.5px] text-slate-500">Fecha de la resolución</span>
                <input
                  type="date"
                  className={campo}
                  value={fechaActo}
                  onChange={(e) => setFechaActo(e.target.value)}
                />
              </label>
              <input
                className={campo}
                placeholder="Valor por el que se adjudica"
                value={valorAdjudicado}
                onChange={(e) => setValorAdjudicado(e.target.value)}
              />
              {/* El contratista es externo y su registro vive en Click: esto es lo
                  único suyo que se pide, para poder avisarle desde aquí. */}
              <label className="block">
                <span className="text-[11.5px] text-slate-600">Correo del contratista</span>
                <input
                  type="email"
                  className={campo}
                  placeholder="Para enviarle las notificaciones del proceso"
                  value={correoContratista}
                  onChange={(e) => setCorreoContratista(e.target.value)}
                />
                {correoContratista.trim() && !correoValido(correoContratista) && (
                  <span className="text-[11px] text-red-600">No parece un correo válido</span>
                )}
                <span className="block text-[11px] text-slate-500 mt-1">
                  Al adjudicar se le envía un correo informativo. No reemplaza la notificación
                  oficial, que es el acto administrativo.
                </span>
              </label>

              {seApartaDelInforme && (
                <Aviso tono="aviso" titulo="El acto se aparta del informe definitivo">
                  El informe propone a {acto.ganadoraPropuesta?.nombre}. Adjudicar a otro es
                  legítimo —el ganador que no firma, por ejemplo— pero no puede quedar en el
                  expediente sin decir por qué.
                </Aviso>
              )}
              {seApartaDelInforme && (
                <textarea
                  className={`${campo} min-h-[64px]`}
                  placeholder="Por qué se adjudica a una oferta distinta de la que ganó la evaluación"
                  value={justificacion}
                  onChange={(e) => setJustificacion(e.target.value)}
                />
              )}

              <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
                <UploadCloud size={15} className="text-slate-400" />
                <span>{actoArchivo?.name ?? 'Adjuntar la resolución firmada'}</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => setActoArchivo(e.target.files?.[0] ?? null)}
                />
              </label>

              <div className="flex gap-2">
                <Boton
                  icono={<Award className="w-3.5 h-3.5" />}
                  onClick={() => firmaActo.conFirma(adjudicar)}
                  disabled={
                    guardando ||
                    faltaAdjudicatario ||
                    !numeroActo.trim() ||
                    !fechaActo ||
                    aNumero(valorAdjudicado) == null ||
                    !actoArchivo ||
                    (correoContratista.trim() !== '' && !correoValido(correoContratista)) ||
                    (seApartaDelInforme && justificacion.trim().length === 0)
                  }
                  falta={faltantes([!faltaAdjudicatario, sinConvocatoria ? 'Escribir el nombre y el documento del contratista' : 'Elegir a quién se adjudica'], [!!numeroActo.trim(), 'Escribir el número de la resolución'], [!!fechaActo, 'Indicar la fecha del acto'], [aNumero(valorAdjudicado) != null, 'Escribir el valor adjudicado'], [!!actoArchivo, 'Adjuntar la resolución firmada'], [correoContratista.trim() === '' || correoValido(correoContratista), 'Corregir el correo del contratista'], [!seApartaDelInforme || justificacion.trim().length > 0, 'Justificar por qué se adjudica a una oferta distinta de la que ganó la evaluación'])}
                >
                  Adjudicar
                </Boton>
                <BotonSecundario
                  icono={<X className="w-3.5 h-3.5" />}
                  onClick={() => setAdjudicando(false)}
                >
                  Cancelar
                </BotonSecundario>
              </div>
            </div>
          ) : (
            <Boton icono={<Award className="w-3.5 h-3.5" />} onClick={() => setAdjudicando(true)}>
              Adjudicar el proceso
            </Boton>
          ))}

        {elActo && !elActo.publicadoAt && (
          <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
            <input
              className={campo}
              placeholder="Dónde se publicó y cómo se notificó el acto"
              value={medioActo}
              onChange={(e) => setMedioActo(e.target.value)}
            />
            <label className="flex items-center gap-2 text-[12px] text-slate-600 cursor-pointer">
              <UploadCloud size={15} className="text-slate-400" />
              <span>{evidenciaActo?.name ?? 'Adjuntar el soporte de la publicación'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setEvidenciaActo(e.target.files?.[0] ?? null)}
              />
            </label>
            <Boton
              icono={<Megaphone className="w-3.5 h-3.5" />}
              onClick={publicarActo}
              disabled={guardando || !evidenciaActo || medioActo.trim().length < 10}
              falta={faltantes(minimoCaracteres('Escribir dónde se publicó y cómo se notificó', medioActo, 10), [!!evidenciaActo, 'Adjuntar el soporte de la publicación'])}
            >
              Notificar y publicar
            </Boton>
          </div>
        )}

        {elActo && (
          <BotonSecundario
            icono={<Undo2 className="w-3.5 h-3.5" />}
            onClick={revocar}
            disabled={guardando}
          >
            Revocar el acto
          </BotonSecundario>
        )}

        {acto.revocados.length > 0 && (
          <div className="pt-1">
            <p className="text-[11.5px] font-bold text-slate-600 m-0">Actos revocados</p>
            <ul className="list-none p-0 m-0 mt-1 space-y-1">
              {acto.revocados.map((r) => (
                <li key={r.id} className="text-[11.5px] text-slate-500">
                  {r.numeroActo} · {r.motivoRevocacion}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {/* Desierto es no recibir ofertas o que ninguna quede habilitada: sin
          convocatoria no hay ofertas que lo hagan posible. */}
      {!sinConvocatoria && (
        <PanelDesierta procesoId={procesoId} estado={desierta} onCambio={leer} />
      )}
      {firmaAudiencia.modal}
      {firmaSobre.modal}
      {firmaInformeDefinitivo.modal}
      {firmaActo.modal}
      {dialogo.elemento}
    </Marco>
  );
}

/** La audiencia con su acta, sus piezas y los sobres que se abrieron. */
function ResumenAudiencia({ audiencia }: { audiencia: AudienciaAdjudicacion }) {
  return (
    <div className="border border-gray-200 rounded-lg p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12.5px] font-bold text-slate-800 m-0">
          Celebrada el {momentoConHora(audiencia.celebradaAt)}
        </p>
        {audiencia.acta && (
          <a
            className="text-[11.5px] text-blue-700 inline-flex items-center gap-1"
            href={contratacionService.urlDescarga(audiencia.acta.archivoUrl)}
          >
            <Download size={12} /> {audiencia.acta.nombre}
          </a>
        )}
      </div>
      <p className="text-[11.5px] text-slate-500 m-0">Presidida por {audiencia.presididaPor}</p>
      {audiencia.resumen && (
        <p className="text-[12px] text-slate-600 m-0 whitespace-pre-wrap">{audiencia.resumen}</p>
      )}

      {audiencia.piezas.length > 0 && (
        <ul className="list-none p-0 m-0 mt-1 space-y-1">
          {audiencia.piezas.map((p) => (
            <li key={p.id} className="text-[11.5px] text-slate-600">
              <span className="font-bold">{ETIQUETA_PIEZA[p.tipo]}</span> · {p.descripcion}
              {p.archivoUrl && (
                <a
                  className="text-blue-700 inline-flex items-center gap-1 ml-1"
                  href={contratacionService.urlDescarga(p.archivoUrl)}
                >
                  <Download size={11} /> abrir
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      {audiencia.sobres.length > 0 && (
        <div className="mt-1.5 pt-1.5 border-t border-gray-100">
          <p className="text-[11.5px] font-bold text-slate-600 m-0">Sobres económicos</p>
          <ul className="list-none p-0 m-0 mt-1 space-y-1">
            {audiencia.sobres.map((s) => (
              <li key={s.id} className="text-[11.5px] text-slate-600">
                {s.oferta ? `${s.oferta.numero}. ${s.oferta.nombre}` : 'Oferta retirada'} ·{' '}
                {pesos(s.valorOfertado)}
                {/* Que el sobre traiga algo distinto de lo declarado es el
                    hecho por el que se abre delante de todos. */}
                {s.coincideConLoDeclarado === false && (
                  <span className="ml-1.5 inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold rounded-md border bg-amber-50 text-amber-800 border-amber-200">
                    <AlertTriangle size={11} /> No coincide con lo declarado (
                    {pesos(s.valorDeclarado)})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** El definitivo, con lo que cambió respecto de lo que se notificó. */
function ResumenDefinitivo({ informe }: { informe: InformeDefinitivo }) {
  const { cambios, resultado } = informe;

  return (
    <div className="border border-gray-200 rounded-lg p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12.5px] font-bold text-slate-800 m-0">
          Ganadora: {resultado.ganadora?.nombre ?? 'sin definir'}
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

      {cambios.cambioLaGanadora ? (
        <Aviso tono="aviso" titulo="La ganadora cambió respecto del informe trasladado">
          A los oferentes se les notificó otro resultado.
          {cambios.motivoRectificacion && <> El comité rectificó: {cambios.motivoRectificacion}</>}
        </Aviso>
      ) : cambios.huboRectificacion ? (
        <p className="text-[11.5px] text-slate-500 m-0">
          El comité rectificó su resultado después del traslado
          {cambios.motivoRectificacion ? `: ${cambios.motivoRectificacion}` : '.'}
        </p>
      ) : (
        <p className="text-[11.5px] text-slate-500 m-0">
          Sin cambios respecto del informe trasladado.
        </p>
      )}

      {informe.justificacionCambios ? (
        <p className="text-[11.5px] text-slate-700 m-0 whitespace-pre-line break-words">
          <span className="font-bold">Por qué cambia frente al preliminar:</span>{' '}
          {informe.justificacionCambios}
        </p>
      ) : null}

      {informe.anexos?.length ? (
        <div>
          <p className="text-[11.5px] font-bold text-slate-600 m-0">Documentos adicionales</p>
          <ul className="list-none p-0 m-0 mt-1 space-y-0.5">
            {informe.anexos.map((a) => (
              <li key={a.id}>
                <a
                  className="text-[11.5px] text-blue-700 inline-flex items-center gap-1"
                  href={contratacionService.urlDescarga(a.archivoUrl)}
                >
                  <Download size={12} /> {a.nombre}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {cambios.subsanacionesAceptadas.length > 0 && (
        <div>
          <p className="text-[11.5px] font-bold text-slate-600 m-0">Subsanaciones aceptadas</p>
          <ul className="list-none p-0 m-0 mt-1 space-y-0.5">
            {cambios.subsanacionesAceptadas.map((s) => (
              <li key={s.id} className="text-[11.5px] text-slate-600">
                {s.oferente} · {s.asunto}
              </li>
            ))}
          </ul>
        </div>
      )}

      {informe.publicadoAt && (
        <p className="text-[11.5px] text-slate-500 m-0">
          Publicado el {momentoConHora(informe.publicadoAt)} por {informe.publicadoPor}.
          {informe.enlacePublicacion && (
            <>
              {' '}
              <a
                className="text-blue-700"
                href={informe.enlacePublicacion}
                target="_blank"
                rel="noreferrer"
              >
                Ver en SECOP
              </a>
            </>
          )}
        </p>
      )}

      {(informe.versiones?.length ?? 0) > 1 && <HistorialDefinitivo versiones={informe.versiones!} />}
    </div>
  );
}

/** Las versiones del informe definitivo, de la más reciente a la primera (EFDS-1159). */
function HistorialDefinitivo({ versiones }: { versiones: VersionInformeDefinitivo[] }) {
  return (
    <div>
      <p className="text-[11.5px] font-bold text-slate-600 m-0">Historial de versiones</p>
      <ul className="list-none p-0 m-0 mt-1 space-y-1">
        {[...versiones].reverse().map((v) => (
          <li key={v.numero} className="text-[11.5px] text-slate-600">
            <span className="font-bold">Versión {v.numero}</span> ·{' '}
            {momentoConHora(v.generadoAt)}
            {v.generadoPor ? ` · ${v.generadoPor}` : ''}
            {v.motivo ? ` · ${v.motivo}` : ' · primera versión'}
            {v.informe && (
              <>
                {' · '}
                <a
                  className="text-blue-700"
                  href={contratacionService.urlDescarga(v.informe.archivoUrl)}
                >
                  {v.informe.nombre}
                </a>
              </>
            )}
            {v.publicadoAt && ` · publicada el ${momentoConHora(v.publicadoAt)}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Un enlace completo: es lo que prueba dónde quedó publicado. */
function esEnlace(texto: string) {
  try {
    const url = new URL(texto.trim());
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/** El acto vigente: a quién, por cuánto y con qué resolución. */
function ResumenActo({ acto }: { acto: ActoAdjudicacion }) {
  return (
    <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12.5px] font-bold text-slate-800 m-0">
          <CheckCircle2 size={13} className="inline mr-1 text-emerald-700" />
          Adjudicado a {acto.adjudicatario?.nombre ?? 'oferta retirada'}
        </p>
        {acto.acto && (
          <a
            className="text-[11.5px] text-blue-700 inline-flex items-center gap-1"
            href={contratacionService.urlDescarga(acto.acto.archivoUrl)}
          >
            <Download size={12} /> {acto.acto.nombre}
          </a>
        )}
      </div>
      <p className="text-[12px] text-slate-600 m-0">
        Resolución {acto.numeroActo} del {fechaLarga(acto.fechaActo)} ·{' '}
        {pesos(acto.valorAdjudicado)}
      </p>
      <p className="text-[11.5px] text-slate-500 m-0">
        {acto.correoContratista
          ? `Las notificaciones al contratista van a ${acto.correoContratista}.`
          : 'Sin correo del contratista: los avisos dirigidos a él no tienen a dónde llegar.'}
      </p>
      {acto.publicadoAt ? (
        <p className="text-[11.5px] text-slate-500 m-0">
          Notificado el {momentoConHora(acto.notificadoAt ?? acto.publicadoAt)} y publicado el{' '}
          {momentoConHora(acto.publicadoAt)}.
        </p>
      ) : (
        <p className="text-[11.5px] text-slate-500 m-0">
          Todavía sin notificar ni publicar.
        </p>
      )}
    </div>
  );
}
