import JSZip from 'jszip';

/**
 * Vista previa de un .zip (Documentos de trabajo, EFDS-2508): no se puede mostrar
 * su contenido en el navegador, pero sí la lista de archivos que trae.
 */

export interface ArchivoDelZip {
  /** Ruta completa dentro del .zip, p. ej. "Soportes/acta 1.pdf" */
  ruta: string;
  nombre: string;
  /** Carpeta dentro del .zip ('' si está en la raíz) */
  carpeta: string;
  /** Tamaño sin comprimir, si el .zip lo informa */
  tamano: number | null;
  fecha: Date | null;
}

export interface ContenidoZip {
  archivos: ArchivoDelZip[];
  totalBytes: number;
}

/** ¿El documento es un .zip? Los Word/Excel/PowerPoint modernos también son zip por dentro: se descartan aparte. */
export function esArchivoZip(doc: { tipoMime?: string; nombre?: string; nombreArchivo?: string }): boolean {
  const mime = String(doc.tipoMime || '').toLowerCase();
  if (mime.includes('zip')) return true;
  return [doc.nombreArchivo, doc.nombre].some((n) => /\.zip$/i.test(String(n || '').trim()));
}

// Página de códigos 850 (la que usa el Explorador de Windows en español para los nombres sin UTF-8)
const CP850_ALTO =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';

/** Nombre de archivo del .zip: UTF-8 si lo es; si no, la página de códigos de Windows en español. */
export function decodificarNombreZip(bytes: Uint8Array | string[] | string): string {
  if (typeof bytes === 'string') return bytes;
  const datos = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes as unknown as number[]);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(datos);
  } catch {
    return Array.from(datos, (b) => (b < 0x80 ? String.fromCharCode(b) : CP850_ALTO[b - 0x80])).join('');
  }
}

/** Lee la lista de archivos del .zip (sin las carpetas), ordenada por ruta. */
export async function leerContenidoZip(datos: Blob | ArrayBuffer | Uint8Array): Promise<ContenidoZip> {
  const buffer = datos instanceof Blob ? await datos.arrayBuffer() : datos;
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { decodeFileName: decodificarNombreZip as any });
  } catch {
    throw new Error('No se pudo leer el contenido del .zip. Descárguelo para abrirlo en su equipo.');
  }

  const archivos: ArchivoDelZip[] = [];
  zip.forEach((rutaGuardada, entrada) => {
    // Compress-Archive de Windows PowerShell guarda las carpetas con "\" en vez de "/"
    const ruta = rutaGuardada.replace(/\\/g, '/');
    if (entrada.dir || ruta.endsWith('/')) return;
    const partes = ruta.split('/');
    const nombre = partes.pop() || ruta;
    // JSZip no publica el tamaño sin comprimir; lo trae en los datos internos de la entrada
    const tamano = Number((entrada as any)._data?.uncompressedSize);
    archivos.push({
      ruta,
      nombre,
      carpeta: partes.join('/'),
      tamano: Number.isFinite(tamano) ? tamano : null,
      fecha: entrada.date instanceof Date && !Number.isNaN(entrada.date.getTime()) ? entrada.date : null,
    });
  });
  archivos.sort((a, b) => a.ruta.localeCompare(b.ruta, 'es', { numeric: true }));

  return { archivos, totalBytes: archivos.reduce((s, a) => s + (a.tamano ?? 0), 0) };
}

export function tamanoLegible(bytes: number | null): string {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const unidades = ['KB', 'MB', 'GB'];
  let valor = bytes / 1024;
  let i = 0;
  while (valor >= 1000 && i < unidades.length - 1) {
    valor /= 1024;
    i++;
  }
  return `${valor.toLocaleString('es-CO', { maximumFractionDigits: 1 })} ${unidades[i]}`;
}
