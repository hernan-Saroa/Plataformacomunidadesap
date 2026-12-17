import { extname } from 'path';

import { carpetaDeCategoria } from '../../entities/categoria-documento.entity';

/**
 * Qué va en el .ZIP del expediente y en qué carpeta (168, MEJ-014).
 *
 * Sin base de datos ni disco: recibe lo leído y decide. Así se prueba la regla
 * —qué entra, dónde y con qué nombre— sin montar un servicio.
 */

/** Un documento del expediente, con lo que hace falta para empacarlo. */
export interface DocumentoParaPaquete {
  id: string;
  numeral: string | null;
  nombre: string;
  archivoNombreOriginal: string | null;
  archivoUrl: string | null;
}

/** El requisito que cubre un documento, si cubre alguno. */
export interface CargaDelDocumento {
  numeral: string;
  codigo: string;
  /** Otro archivo lo sustituyó: ya no es la versión vigente. */
  sustituido: boolean;
}

export interface EntradaDelPaquete {
  /** Ruta dentro del .ZIP, con su carpeta. */
  ruta: string;
  /** El nombre del archivo en disco (lo que va después de `files/`). */
  enDisco: string;
}

export const SIN_CATEGORIA = 'Sin categoría';

/** Lo que Windows y los descompresores no aceptan en un nombre. */
export function nombreSeguro(nombre: string): string {
  const limpio = nombre
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return limpio.slice(0, 150) || 'documento';
}

/**
 * Las entradas del .ZIP.
 *
 * - Solo documentos con archivo: el formulario registrado (snapshot) no es un
 *   archivo que se pueda empacar.
 * - Solo la versión vigente: el que otro archivo sustituyó como soporte de su
 *   requisito queda fuera.
 * - Carpeta: la categoría del requisito que cubre («1. ANTECEDENTES»); sin
 *   categoría, «Sin categoría/<numeral> <actividad>».
 * - Nombre: el original, precedido del numeral para que se sepa de qué
 *   actividad es; si se repite en la carpeta, «(2)», «(3)»…
 */
export function entradasDelPaquete(
  documentos: DocumentoParaPaquete[],
  cargas: Map<string, CargaDelDocumento>,
  categoriaDeRequisito: Map<string, { nombre: string; orden: number } | null>,
  nombreActividad: Map<string, string>,
  numeral?: string | null,
): EntradaDelPaquete[] {
  const entradas: EntradaDelPaquete[] = [];
  const usadas = new Set<string>();

  for (const d of documentos) {
    if (!d.archivoUrl) continue;
    if (numeral && d.numeral !== numeral) continue;
    const carga = cargas.get(d.id);
    if (carga?.sustituido) continue;

    const categoria = carga ? (categoriaDeRequisito.get(`${carga.numeral}|${carga.codigo}`) ?? null) : null;
    const carpeta = categoria
      ? nombreSeguro(carpetaDeCategoria(categoria))
      : `${SIN_CATEGORIA}/${nombreSeguro(
          d.numeral ? `${d.numeral} ${nombreActividad.get(d.numeral) ?? ''}` : 'Otros documentos',
        )}`;

    const enDisco = d.archivoUrl.split('/').pop()!;
    const original = d.archivoNombreOriginal || d.nombre;
    const extension = extname(original) ? '' : extname(enDisco);
    const base = nombreSeguro(`${d.numeral ? `${d.numeral} - ` : ''}${original}${extension}`);

    let ruta = `${carpeta}/${base}`;
    for (let n = 2; usadas.has(ruta.toLowerCase()); n++) {
      const ext = extname(base);
      ruta = `${carpeta}/${base.slice(0, base.length - ext.length)} (${n})${ext}`;
    }
    usadas.add(ruta.toLowerCase());
    entradas.push({ ruta, enDisco });
  }

  return entradas.sort((a, b) => a.ruta.localeCompare(b.ruta, 'es', { numeric: true }));
}
