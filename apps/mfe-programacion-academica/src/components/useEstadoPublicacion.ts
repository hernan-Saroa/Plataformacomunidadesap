import { useEffect, useState } from 'react';

import { useRevisionProgramacion } from '../services/actualizacionProgramacion';
import { getEstadoPublicacion, type EstadoPublicacion } from '../services/api/catalogoApi';

/**
 * Qué se muestra y qué se ofrece según los conteos (QA-07). Una sola regla para la tarjeta del periodo y para
 * Programación General. «Publicada» son las franjas publicadas: asignar un docente no publica nada, y mientras
 * quede algo programado se puede publicar. Los permisos y los bloqueos los sigue decidiendo el servidor.
 */
export function accionesDePublicacion(p: Pick<EstadoPublicacion, 'programado' | 'publicada' | 'total'>) {
  return {
    etiqueta: p.publicada > 0 ? (p.programado > 0 ? 'Publicada en parte' : 'Publicada')
      : p.total > 0 && p.programado === 0 ? 'Sin sesiones por publicar' : null,
    ofrecePublicar: p.programado > 0 || p.total === 0,
    puedePublicar: p.programado > 0,
    ofreceRetirar: p.publicada > 0,
  };
}

/**
 * Estado de publicación del periodo (el panel «programadas / publicadas / tomadas»).
 *
 * Se vuelve a leer del servidor cada vez que cambia el periodo O que una escritura
 * de programación se confirma (`programacion`, `publicaciones`): crear, mover o
 * borrar una franja cambia los conteos. Antes solo dependía del periodo, y tras
 * crear una franja el listado decía 1 mientras el panel seguía en 0 y el botón
 * «Publicar» deshabilitado, hasta recargar la página.
 *
 * Se descartan las respuestas de un periodo anterior o de una lectura vieja.
 */
export function useEstadoPublicacion(idPeriodo: string) {
  const revision = useRevisionProgramacion('programacion', 'publicaciones');
  const [estado, setEstado] = useState<EstadoPublicacion | null>(null);

  useEffect(() => {
    if (!idPeriodo) return;
    let vigente = true;
    getEstadoPublicacion(idPeriodo)
      .then((e) => { if (vigente) setEstado(e); })
      .catch(() => { if (vigente) setEstado(null); });
    return () => { vigente = false; };
  }, [idPeriodo, revision]);

  return [estado, setEstado] as const;
}
