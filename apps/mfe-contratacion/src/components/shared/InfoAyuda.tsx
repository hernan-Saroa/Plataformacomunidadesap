import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

const ANCHO = 290;
const MARGEN = 8;

/**
 * El icono de información del módulo: al pasar el ratón —o al llegar con el
 * teclado— muestra una burbuja con la explicación.
 *
 * Es el único formato para la ayuda corta: por qué un botón está apagado (ver
 * `ConFaltantes`) y lo que conviene saber antes de llenar algo (requisitos para
 * radicar, cómo buscar un contrato…). La burbuja va en un portal para que no la
 * recorten los contenedores con scroll.
 */
export function InfoAyuda({
  titulo,
  children,
  etiqueta = 'Más información',
  tono = 'info',
  dentroDeBoton = false,
}: {
  titulo?: string;
  children: React.ReactNode;
  /** Lo que lee el lector de pantalla en el icono. */
  etiqueta?: string;
  /** `falta` pinta el icono en ámbar: explica por qué algo no se puede hacer todavía. */
  tono?: 'info' | 'falta';
  /** Dentro de otro botón no puede ser un botón: queda como icono, sin foco propio. */
  dentroDeBoton?: boolean;
}) {
  const id = useId();
  const ancla = useRef<HTMLSpanElement>(null);
  const burbuja = useRef<HTMLDivElement>(null);
  const [abierta, setAbierta] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; arriba: boolean; flecha: number } | null>(null);

  useLayoutEffect(() => {
    if (!abierta || !ancla.current) return;
    const colocar = () => {
      const r = ancla.current!.getBoundingClientRect();
      const alto = burbuja.current?.offsetHeight ?? 80;
      const centro = r.left + r.width / 2;
      const left = Math.min(Math.max(MARGEN, centro - ANCHO / 2), window.innerWidth - ANCHO - MARGEN);
      // Arriba del icono si cabe; si no, debajo.
      const arriba = r.top - alto - 10 > MARGEN;
      setPos({ top: arriba ? r.top - alto - 8 : r.bottom + 8, left, arriba, flecha: centro - left });
    };
    colocar();
    window.addEventListener('scroll', colocar, true);
    window.addEventListener('resize', colocar);
    return () => {
      window.removeEventListener('scroll', colocar, true);
      window.removeEventListener('resize', colocar);
    };
  }, [abierta]);

  const color = tono === 'falta' ? '#B45309' : '#64748B';
  const abrir = () => setAbierta(true);
  const cerrar = () => setAbierta(false);
  const icono = <Info className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden />;

  const disparador = dentroDeBoton ? (
    <span ref={ancla} onMouseEnter={abrir} onMouseLeave={cerrar} className="inline-flex flex-shrink-0" style={{ color, cursor: 'help' }} aria-label={etiqueta}>
      {icono}
    </span>
  ) : (
    <span ref={ancla} className="inline-flex flex-shrink-0">
      <button
        type="button"
        aria-label={etiqueta}
        aria-describedby={abierta ? id : undefined}
        onMouseEnter={abrir}
        onMouseLeave={cerrar}
        onFocus={abrir}
        onBlur={cerrar}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setAbierta((a) => !a);
        }}
        onKeyDown={(e) => e.key === 'Escape' && cerrar()}
        className="inline-flex items-center justify-center rounded-full p-0.5 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#003DA5]/30"
        style={{ color, cursor: 'help' }}
      >
        {icono}
      </button>
    </span>
  );

  return (
    <>
      {disparador}
      {abierta &&
        createPortal(
          <div
            ref={burbuja}
            id={id}
            role="tooltip"
            style={{
              position: 'fixed',
              top: pos?.top ?? -9999,
              left: pos?.left ?? -9999,
              width: ANCHO,
              zIndex: 10000,
              background: '#1E293B',
              color: '#F8FAFC',
              borderRadius: 8,
              padding: '9px 12px',
              fontSize: 11.5,
              lineHeight: 1.45,
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.25)',
              pointerEvents: 'none',
              textAlign: 'left',
              fontWeight: 400,
            }}
          >
            {titulo && <p style={{ margin: 0, marginBottom: 4, fontWeight: 700, fontSize: 12 }}>{titulo}</p>}
            <div>{children}</div>
            {pos && (
              <span
                aria-hidden
                style={{
                  position: 'absolute',
                  left: Math.min(Math.max(pos.flecha - 5, 10), ANCHO - 20),
                  [pos.arriba ? 'bottom' : 'top']: -5,
                  width: 10,
                  height: 10,
                  background: '#1E293B',
                  transform: 'rotate(45deg)',
                }}
              />
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Una lista con viñetas para dentro de la burbuja. */
export function ListaAyuda({ items }: { items: React.ReactNode[] }) {
  return (
    <ul style={{ margin: 0, paddingLeft: 16, listStyle: 'disc' }}>
      {items.map((it, i) => (
        <li key={i} style={{ marginTop: i ? 3 : 0 }}>
          {it}
        </li>
      ))}
    </ul>
  );
}

/**
 * Lo que falta para habilitar un botón, a partir de pares [se cumple, qué falta].
 * `faltantes([!!archivo, 'Cargar el acta'], [motivo.trim().length >= 10, 'Escribir el motivo (mínimo 10 caracteres)'])`
 */
export function faltantes(...reglas: [boolean, string][]): string[] {
  return reglas.filter(([cumple]) => !cumple).map(([, falta]) => falta);
}

/** «Escribir X (mínimo N caracteres, van M)», para los textos con largo mínimo. */
export function minimoCaracteres(que: string, texto: string, minimo: number): [boolean, string] {
  const n = texto.trim().length;
  return [n >= minimo, `${que} (mínimo ${minimo} caracteres${n ? `, van ${n}` : ''})`];
}

/**
 * Un botón con su icono de información al lado cuando le falta algo para
 * habilitarse. Para los botones que no son `Boton`/`BotonSecundario`, que ya
 * lo traen con la propiedad `falta`.
 */
export function ConFaltantes({
  falta,
  titulo = 'Para habilitar este botón falta:',
  ancho = false,
  children,
}: {
  falta: string | string[] | null | undefined | false;
  titulo?: string;
  /** Para los botones que ocupan todo el ancho de su columna. */
  ancho?: boolean;
  children: React.ReactNode;
}) {
  const lista = (!falta ? [] : Array.isArray(falta) ? falta : [falta]).filter(Boolean);
  // El envoltorio está siempre, con o sin icono: si apareciera y desapareciera,
  // el botón se volvería a montar y perdería el foco al habilitarse.
  return (
    <span className={ancho ? 'flex items-center gap-1.5 w-full' : 'inline-flex items-center gap-1'}>
      {children}
      {lista.length > 0 && (
        <InfoAyuda tono="falta" titulo={titulo} etiqueta={`Qué falta: ${lista.join('; ')}`}>
          {lista.length === 1 ? lista[0] : <ListaAyuda items={lista} />}
        </InfoAyuda>
      )}
    </span>
  );
}
