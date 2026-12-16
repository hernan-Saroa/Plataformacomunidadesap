import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, FileCheck, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { controlInternoService } from '../../../services/api/controlInternoService';
import { fechaHoraFirma } from '../../../../../mfe-control-interno/src/components/services/firmaAuditadoPlan';

/**
 * Firma del plan de mejoramiento por el responsable del área auditada y
 * descarga del documento formalizado (EFDS-1638).
 */

const AZUL = '#2563EB';
const boton = (primario: boolean, inactivo = false): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '9px 16px',
  borderRadius: 10,
  fontSize: 12,
  fontWeight: 700,
  cursor: inactivo ? 'not-allowed' : 'pointer',
  opacity: inactivo ? 0.6 : 1,
  border: `1px solid ${primario ? AZUL : '#D1D5DB'}`,
  background: primario ? AZUL : '#FFFFFF',
  color: primario ? '#FFFFFF' : '#374151',
});

const mensajeDe = (e: unknown, porDefecto: string) =>
  e instanceof Error && e.message ? e.message : porDefecto;

interface Props {
  auditoriaId: string;
  plan: any;
  hallazgos: any[];
  onFirmado: () => Promise<void> | void;
}

export function FirmaPlanMejoramiento({ auditoriaId, plan, hallazgos, onFirmado }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const firma = plan.firmaAuditado;

  if (!firma && !plan.pendienteFirmaAuditado) return null;

  const descargar = async () => {
    setDescargando(true);
    try {
      const [{ descargarPlanMejoramientoPDF }, { transformarPlanDetalle }] = await Promise.all([
        import('../../../../../mfe-control-interno/src/components/services/planMejoramientoPDF'),
        import('../../../../../mfe-control-interno/src/components/services/usePlanMejoramientoDetalle'),
      ]);
      const nombre = descargarPlanMejoramientoPDF(
        transformarPlanDetalle({ ...plan, hallazgosAuditoria: hallazgos }),
      );
      toast.success('Plan de mejoramiento descargado', { description: nombre });
    } catch (e) {
      console.error('[FirmaPlanMejoramiento] Error al generar el PDF:', e);
      toast.error('No se pudo generar el PDF del plan');
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div
      data-testid="firma-plan"
      style={{
        background: firma ? '#ECFDF5' : '#FFFBEB',
        border: `1.5px solid ${firma ? '#6EE7B7' : '#FDE68A'}`,
        borderRadius: 12,
        padding: '14px 16px',
        marginBottom: 14,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 14,
        alignItems: 'center',
      }}
    >
      {firma ? (
        <CheckCircle2 style={{ width: 22, height: 22, color: '#047857', flexShrink: 0 }} />
      ) : (
        <FileCheck style={{ width: 22, height: 22, color: '#B45309', flexShrink: 0 }} />
      )}
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: firma ? '#065F46' : '#78350F', marginBottom: 3 }}>
          {firma ? 'Plan firmado por el área auditada' : 'Falta la firma del responsable del área'}
        </div>
        <div style={{ fontSize: 12, color: firma ? '#047857' : '#92400E', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
          {firma
            ? `${[firma.nombre, firma.cargo].filter(Boolean).join(' · ')} — ${fechaHoraFirma(firma.fechaFirma)} · Código de verificación ${firma.codigoVerificacion}`
            : 'La OCI ya aprobó el plan. Fírmelo con el código que llega a su correo para dejarlo formalizado.'}
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={descargar} disabled={descargando} style={boton(false, descargando)} data-testid="btn-descargar-plan">
          <Download style={{ width: 14, height: 14 }} />
          {firma ? 'Descargar plan firmado' : 'Descargar plan'}
        </button>
        {!firma && (
          <button type="button" onClick={() => setAbierto(true)} style={boton(true)} data-testid="btn-firmar-plan">
            <FileCheck style={{ width: 14, height: 14 }} />
            Firmar plan
          </button>
        )}
      </div>

      {abierto && (
        <ModalFirmarPlan
          auditoriaId={auditoriaId}
          plan={plan}
          onCerrar={() => setAbierto(false)}
          onFirmado={async () => {
            setAbierto(false);
            await onFirmado();
          }}
        />
      )}
    </div>
  );
}

function ModalFirmarPlan({
  auditoriaId,
  plan,
  onCerrar,
  onFirmado,
}: {
  auditoriaId: string;
  plan: any;
  onCerrar: () => void;
  onFirmado: () => Promise<void>;
}) {
  const [correo, setCorreo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [segundos, setSegundos] = useState(0);
  const [ocupado, setOcupado] = useState<'enviando' | 'firmando' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (segundos <= 0) return;
    const t = setTimeout(() => setSegundos((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [segundos]);

  const enviarCodigo = async () => {
    setOcupado('enviando');
    setError('');
    setCodigo('');
    try {
      const r = await controlInternoService.solicitarCodigoFirmaPlan(auditoriaId, plan.id);
      setCorreo(r.email);
      setSegundos(r.expiresInSeconds);
    } catch (e) {
      setError(mensajeDe(e, 'No se pudo enviar el código'));
    } finally {
      setOcupado(null);
    }
  };

  const firmar = async () => {
    setOcupado('firmando');
    setError('');
    try {
      await controlInternoService.firmarPlanAuditado(auditoriaId, plan.id, codigo);
      toast.success('Plan de mejoramiento firmado', { description: 'Ya puede descargar el documento formalizado.' });
      await onFirmado();
    } catch (e) {
      setError(mensajeDe(e, 'No se pudo firmar el plan'));
      setOcupado(null);
    }
  };

  const vencido = Boolean(correo) && segundos <= 0;
  const puedeFirmar = codigo.length === 6 && !vencido && !ocupado;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-firmar-plan"
      style={{
        position: 'fixed', inset: 0, zIndex: 10000, padding: 16,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(17, 24, 39, 0.6)',
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeFirmar) void firmar();
        }}
        style={{
          width: '100%', maxWidth: 460, maxHeight: '90vh', overflowY: 'auto',
          background: '#FFFFFF', borderRadius: 16, padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <h3 id="titulo-firmar-plan" style={{ fontSize: 17, fontWeight: 800, color: '#111827', margin: 0 }}>
              Firmar plan de mejoramiento
            </h3>
            <div style={{ fontSize: 12, color: '#6B7280', marginTop: 4 }}>{plan.codigo}</div>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onCerrar}
            disabled={ocupado === 'firmando'}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#6B7280', padding: 4 }}
          >
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: '#374151', lineHeight: 1.6, margin: '0 0 16px' }}>
          Al firmar, el área auditada acepta las acciones del plan ({plan.acciones?.length || 0}) con sus responsables y
          fechas. Quedan registrados su nombre, correo, fecha y código de verificación.
        </p>

        {correo && (
          <div style={{ marginBottom: 16 }}>
            <label htmlFor="codigo-firma-plan" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 6 }}>
              Código de 6 dígitos enviado a {correo}
            </label>
            <input
              id="codigo-firma-plan"
              data-testid="input-codigo-firma"
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6));
                setError('');
              }}
              style={{
                width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 10,
                border: `1.5px solid ${error ? '#F87171' : '#D1D5DB'}`,
                fontSize: 22, fontWeight: 800, letterSpacing: 10, textAlign: 'center', color: '#111827',
              }}
            />
            <div style={{ fontSize: 12, color: vencido ? '#B91C1C' : '#6B7280', marginTop: 6 }}>
              {vencido
                ? 'El código venció. Pida uno nuevo.'
                : `Vence en ${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`}
            </div>
          </div>
        )}

        {error && (
          <div role="alert" style={{ fontSize: 12, color: '#991B1B', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '8px 12px', marginBottom: 16 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={enviarCodigo}
            disabled={Boolean(ocupado)}
            data-testid="btn-enviar-codigo"
            style={boton(!correo, Boolean(ocupado))}
          >
            {ocupado === 'enviando' && <Loader2 className="animate-spin" style={{ width: 14, height: 14 }} />}
            {correo ? 'Enviar otro código' : 'Enviar código a mi correo'}
          </button>
          {correo && (
            <button type="submit" disabled={!puedeFirmar} data-testid="btn-confirmar-firma" style={boton(true, !puedeFirmar)}>
              {ocupado === 'firmando' && <Loader2 className="animate-spin" style={{ width: 14, height: 14 }} />}
              Firmar plan
            </button>
          )}
        </div>
      </form>
    </div>,
    document.body,
  );
}
