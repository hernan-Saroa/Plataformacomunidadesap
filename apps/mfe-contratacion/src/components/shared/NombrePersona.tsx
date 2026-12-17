import { useEffect, useState } from 'react';

import { contratacionService } from '../../services/contratacionService';

/**
 * El nombre de una persona donde el expediente guardó su correo.
 *
 * Quien carga un documento, transcribe un CDP o radica un trámite queda
 * registrado con la cuenta con la que entró, que es su correo. Leer
 * «carlos.mendoza@esap.edu.co» obliga a deducir quién es; «Carlos Mendoza Ruiz»
 * lo dice. Mientras llega el nombre —o si la cuenta no tiene persona— se
 * muestra el texto tal como vino, así que nunca queda un hueco.
 *
 * Las consultas se juntan: todas las que pide una misma pantalla en el mismo
 * instante salen en una sola petición, y cada correo se pregunta una vez por
 * sesión.
 */

const nombres = new Map<string, string | null>();
const enEspera = new Map<string, Promise<string | null>>();
let lote: { correos: Set<string>; resolver: Map<string, (n: string | null) => void> } | null = null;

function pedirLote() {
  const actual = lote;
  lote = null;
  if (!actual) return;
  const correos = [...actual.correos];
  const terminar = (encontrados: Map<string, string>) => {
    for (const c of correos) {
      const nombre = encontrados.get(c) ?? null;
      nombres.set(c, nombre);
      enEspera.delete(c);
      actual.resolver.get(c)?.(nombre);
    }
  };
  Promise.resolve()
    .then(() => contratacionService.personasPorCorreo?.(correos))
    .then((filas) =>
      terminar(
        new Map(
          (Array.isArray(filas) ? filas : [])
            .filter((f) => f?.correo && f?.nombre)
            .map((f) => [f.correo.toLowerCase(), f.nombre.trim()]),
        ),
      ),
    )
    .catch(() => terminar(new Map()));
}

function nombreDe(correo: string): Promise<string | null> {
  const clave = correo.trim().toLowerCase();
  if (nombres.has(clave)) return Promise.resolve(nombres.get(clave) ?? null);
  const pendiente = enEspera.get(clave);
  if (pendiente) return pendiente;

  const promesa = new Promise<string | null>((resolver) => {
    if (!lote) {
      lote = { correos: new Set(), resolver: new Map() };
      setTimeout(pedirLote, 0);
    }
    lote.correos.add(clave);
    lote.resolver.set(clave, resolver);
  });
  enEspera.set(clave, promesa);
  return promesa;
}

const pareceCorreo = (texto: string) => /^[^\s@]+@[^\s@]+$/.test(texto.trim());

/** El nombre si ya se conoce o llega; si no, el texto como vino. */
export function useNombrePersona(texto: string | null | undefined): string | null {
  const limpio = texto?.trim() || null;
  const conocido = limpio && pareceCorreo(limpio) ? nombres.get(limpio.toLowerCase()) : undefined;
  const [nombre, setNombre] = useState<string | null>(conocido ?? null);

  useEffect(() => {
    if (!limpio || !pareceCorreo(limpio)) {
      setNombre(null);
      return;
    }
    let vigente = true;
    nombreDe(limpio).then((n) => vigente && setNombre(n));
    return () => {
      vigente = false;
    };
  }, [limpio]);

  return nombre ?? limpio;
}

/** El nombre de quien aparece por su correo; con el correo como pista al pasar el cursor. */
export function NombrePersona({ correo }: { correo: string | null | undefined }) {
  const nombre = useNombrePersona(correo);
  if (!nombre) return null;
  return <span title={correo && nombre !== correo ? correo : undefined}>{nombre}</span>;
}
