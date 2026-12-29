import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, FilePlus2, Loader2, Mail, Send } from 'lucide-react';
import { certificadosService } from '../../services/api/certificados.service';
import './certificadoAdicional.css';

export function AccesoCertificadoAdicional({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <div className="esap-tramite">
      <div className="esap-tramite-texto">
        <strong id="certificado-adicional-pregunta">¿Necesitas otro tipo de certificado?</strong>
        <span>Talento Humano revisará tu solicitud.</span>
      </div>
      <button
        type="button"
        className="esap-tramite-accion"
        aria-describedby="certificado-adicional-pregunta"
        disabled={disabled}
        onClick={onClick}
      >
        Iniciar solicitud <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export function SolicitarCertificadoAdicional({ onBack }: { onBack: () => void }) {
  const backButton = useRef<HTMLButtonElement>(null);
  const [document, setDocument] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [challenge, setChallenge] = useState('');
  const [validatedDocument, setValidatedDocument] = useState('');
  const [editing, setEditing] = useState(true);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ request_number: string; receipt: string }>();

  useEffect(() => {
    backButton.current?.focus({ preventScroll: true });
    backButton.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const ready = document.length >= 6 && subject.trim().length >= 5 && description.trim().length >= 20;
  async function send(resend = false) {
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      if (editing && challenge && document === validatedDocument && !resend) {
        setEditing(false);
      } else if (editing || resend) {
        const response = await certificadosService.adicionales.solicitarCodigo(document);
        setChallenge(response.challenge);
        setValidatedDocument(document);
        setEditing(false);
        setCode('');
        setWait(60);
      } else {
        setResult(
          await certificadosService.adicionales.radicar({
            challenge,
            code,
            kind: 'CERTIFICATE',
            subject: subject.trim(),
            description: description.trim(),
          }),
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo completar la solicitud. Intenta de nuevo.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (result)
    return (
      <section className="esap-adicional-publico" role="status">
        <header>
          <CheckCircle2 />
          <h2>Solicitud radicada</h2>
        </header>
        <p>
          Guarda tu número de radicado <strong>{result.request_number}</strong>.
        </p>
        <p>Talento Humano revisará tu solicitud y enviará la respuesta al correo registrado.</p>
        {result.receipt !== 'SENT' && (
          <p>No se pudo enviar la confirmación por correo. Tu solicitud ya quedó registrada.</p>
        )}
        <button type="button" className="principal" onClick={onBack}>
          Volver a Certificados Laborales
        </button>
      </section>
    );

  return (
    <>
      <button ref={backButton} type="button" className="esap-tramite-volver" disabled={busy} onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> Volver al certificado laboral
      </button>
      <form
        className="esap-adicional-publico"
        aria-busy={busy}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void send();
        }}
      >
        {!editing ? (
          <>
            <header>
              <Mail />
              <div>
                <small>Paso 2 de 2</small>
                <h2>Confirma tu solicitud</h2>
              </div>
            </header>
            <div className="resumen">
              <strong>{subject}</strong>
              <p>{description}</p>
            </div>
            <p>
              Enviamos un código al correo registrado para la cédula terminada en {document.slice(-4)}.
              Es válido durante 15 minutos.
            </p>
            <label>
              Código de validación
              <input
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                value={code}
                placeholder="6 dígitos"
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                disabled={busy}
              />
            </label>
            <div className="acciones">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(true);
                  setError('');
                  setCode('');
                }}
              >
                <ArrowLeft size={16} /> Editar solicitud
              </button>
              <button type="button" disabled={busy || wait > 0} onClick={() => void send(true)}>
                Reenviar código{wait > 0 && ` (${wait} s)`}
              </button>
            </div>
          </>
        ) : (
          <>
            <header>
              <FilePlus2 />
              <div>
                <small>Paso 1 de 2</small>
                <h2>Solicitar otro tipo de certificado</h2>
              </div>
            </header>
            <label>
              Cédula de ciudadanía
              <input
                required
                inputMode="numeric"
                placeholder="Número sin puntos ni espacios"
                value={document}
                disabled={busy}
                onChange={(e) => setDocument(e.target.value.replace(/\D/g, '').slice(0, 15))}
              />
            </label>
            <label>
              ¿Qué certificado necesitas?
              <input
                required
                placeholder="Ej. Certificado de participación en un proyecto"
                minLength={5}
                maxLength={150}
                value={subject}
                disabled={busy}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>
            <label>
              Descripción de la solicitud
              <textarea
                required
                rows={5}
                minLength={20}
                maxLength={3000}
                value={description}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Indica qué información debe incluir el certificado, el período y a quién va dirigido."
              />
              <small>Mínimo 20 caracteres · {description.length}/3000</small>
            </label>
            <p className="resumen">
              Para corregir un certificado laboral, vuelve al trámite anterior y selecciona
              «Solicitar corrección» al consultar tu certificado.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="principal" disabled={busy || !ready || (!editing && code.length !== 6)}>
          {busy ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
          {!editing
            ? 'Validar y enviar solicitud'
            : challenge && document === validatedDocument
              ? 'Continuar con el código recibido'
              : 'Enviar código de validación'}
        </button>
      </form>
    </>
  );
}
