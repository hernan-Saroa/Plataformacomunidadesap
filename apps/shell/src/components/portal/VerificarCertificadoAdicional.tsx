import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import { certificadosService } from '../../services/api/certificados.service';
import { ESAPLogo } from '../assets/ESAPLogo';

type Result = Awaited<ReturnType<typeof certificadosService.adicionales.verificar>>;
export function VerificarCertificadoAdicional() {
  const token = useLocation().hash.slice(1);
  const [attempt, retry] = useState(0);
  const [response, setResponse] = useState<{ token: string; result: Result | 'error' }>();
  const result = response?.token === token ? response.result : undefined;
  useEffect(() => {
    let active = true;
    // Esperar al montaje efectivo para registrar una sola consulta en StrictMode.
    const timer = window.setTimeout(async () => {
      if (!/^[\da-f-]{36}$/i.test(token)) {
        setResponse({ token, result: { valid: false } });
        return;
      }
      try {
        const result = await certificadosService.adicionales.verificar(token);
        if (active) setResponse({ token, result });
      } catch {
        if (active) setResponse({ token, result: 'error' });
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [token, attempt]);
  const valid = result && result !== 'error' && result.valid;
  return (
    <main
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '100dvh',
        padding: 20,
        background: '#f1f6fc',
        color: '#102646',
      }}
    >
      <section
        aria-live="polite"
        style={{
          width: 'min(100%,490px)',
          background: '#fff',
          border: '1px solid #dce6f4',
          padding: 'clamp(22px,5vw,40px)',
          borderRadius: 20,
          textAlign: 'center',
          boxShadow: '0 12px 48px #1737660e',
        }}
      >
        <ESAPLogo variant="color" width={192} style={{ margin: '0 auto 32px', maxWidth: '100%' }} />
        <div style={{ display: 'grid', justifyItems: 'center', gap: 14 }}>
          {!result ? (
            <Loader2 className="animate-spin" size={40} />
          ) : valid ? (
            <ShieldCheck size={52} color="#007657" />
          ) : (
            <ShieldAlert size={52} color="#a85f04" />
          )}
          <h1 style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2 }}>
            {!result
              ? 'Verificando certificado…'
              : result === 'error'
                ? 'Consulta no disponible'
                : valid
                  ? 'Certificado auténtico'
                  : 'Código sin validar'}
          </h1>
          {result === 'error' ? (
            <>
              <p>No pudimos consultar el registro. Comprueba tu conexión e intenta nuevamente.</p>
              <button
                style={{ color: '#0647ae', fontWeight: 600 }}
                onClick={() => {
                  setResponse(undefined);
                  retry(attempt + 1);
                }}
              >
                Reintentar
              </button>
            </>
          ) : result?.valid ? (
            <>
              <p>La ESAP confirma la emisión del certificado adicional con este radicado.</p>
              <div style={{ padding: 16, borderRadius: 12, background: '#f2f7ff', width: '100%' }}>
                <strong style={{ fontSize: 20 }}>{result.request_number}</strong>
                <p>
                  Expedido el{' '}
                  {new Date(result.issued_at).toLocaleDateString('es-CO', {
                    timeZone: 'America/Bogota',
                    dateStyle: 'long',
                  })}
                </p>
              </div>
              <small>
                Compara el radicado y la fecha con el documento que recibiste. El QR confirma el registro de
                emisión y no comprueba si se modificó el archivo.
              </small>
            </>
          ) : result ? (
            <p>
              El código no corresponde a un certificado adicional emitido. Escanea nuevamente el QR del
              documento original.
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
