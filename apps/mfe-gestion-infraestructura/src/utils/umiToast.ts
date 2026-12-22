/**
 * Puente liviano hacia el Toaster oficial (Sonner) del Shell ESAP.
 * Permite emitir toasts con el mismo diseño corporativo de la plataforma
 * (título + descripción, esquina inferior derecha) sin duplicar dependencias
 * en Module Federation.
 */

export type UmiToastType = 'success' | 'error' | 'warning' | 'info';

export interface UmiToastPayload {
  tipo: 'ok' | 'err' | 'warn' | 'info';
  texto: string;
  titulo?: string;
}

function dispatchShellToast(type: UmiToastType, title: string, description?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('esap:toast', {
      detail: {
        type,
        title,
        description,
      },
    }),
  );
}

export const umiToast = {
  success(title: string, description?: string) {
    dispatchShellToast('success', title, description);
  },
  error(title: string, description?: string) {
    dispatchShellToast('error', title, description);
  },
  warning(title: string, description?: string) {
    dispatchShellToast('warning', title, description);
  },
  info(title: string, description?: string) {
    dispatchShellToast('info', title, description);
  },
};

export function mostrarUmiToast(payload: UmiToastPayload | null | undefined): void {
  if (!payload || !payload.texto) return;

  const type: UmiToastType =
    payload.tipo === 'err'
      ? 'error'
      : payload.tipo === 'warn'
      ? 'warning'
      : payload.tipo === 'info'
      ? 'info'
      : 'success';

  const textoLimpio = String(payload.texto).trim();
  if (payload.titulo && payload.titulo.trim()) {
    dispatchShellToast(type, payload.titulo.trim(), textoLimpio);
    return;
  }

  // Si trae formato "Título: detalle", lo divide para replicar el estilo título + subtítulo de Sonner
  const idxSep = textoLimpio.indexOf(': ');
  if (idxSep > 3 && idxSep <= 48) {
    const titulo = textoLimpio.slice(0, idxSep).trim();
    const descripcion = textoLimpio.slice(idxSep + 2).trim();
    if (descripcion) {
      dispatchShellToast(type, titulo, descripcion);
      return;
    }
  }

  const tituloDefecto =
    type === 'error'
      ? 'No se pudo completar la acción'
      : type === 'warning'
      ? 'Atención'
      : type === 'info'
      ? 'Información'
      : 'Cambios guardados exitosamente';

  dispatchShellToast(type, tituloDefecto, textoLimpio);
}
