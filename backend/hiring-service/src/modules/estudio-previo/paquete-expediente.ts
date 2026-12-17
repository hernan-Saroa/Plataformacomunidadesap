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
export const CARPETA_TRAMITES = 'Trámites';

/** Un documento vigente de una modificación, liquidación o cierre del proceso (BUG-018). */
export interface DocumentoDeTramiteParaPaquete {
  /** «MOD-2026-0004». */
  radicado: string;
  /** «Modificación», «Liquidación», «Cierre». */
  tramite: string;
  /** El requisito que cubre o la descripción del adicional. */
  nombre: string;
  archivoNombreOriginal: string | null;
  archivoUrl: string;
}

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
 * Los soportes de los CDP del proceso (174, MEJ-017). El CDP no es un
 * requisito de la lista de chequeo: su archivo es un adjunto de la 4.2 que el
 * CDP señala, así que sin esto caía en «Sin categoría».
 */
export interface CdpsDelPaquete {
  /** El archivo que hoy respalda cada CDP expedido. */
  vigentes: Set<string>;
  /**
   * Los que ya no respaldan nada: el de un CDP anulado y el que una
   * corrección reemplazó. No son la versión vigente, así que no van.
   */
  descartados: Set<string>;
  /** La categoría marcada «guarda el CDP»; null, el CDP sigue en «Sin categoría». */
  categoria: { nombre: string; orden: number } | null;
}

export const SIN_CDPS: CdpsDelPaquete = { vigentes: new Set(), descartados: new Set(), categoria: null };

/**
 * La carpeta de un documento: la categoría del requisito que cubre, la del
 * CDP si es el soporte de uno, o «Sin categoría/<numeral> <actividad>».
 * `null` si no va: lo sustituido y los soportes de CDP que ya no respaldan.
 *
 * Es la misma regla para el .ZIP y para la vista por categorías del
 * expediente (MEJ-018): lo que se ve agrupado es lo que se descarga.
 */
export function carpetaDelDocumento(
  d: Pick<DocumentoParaPaquete, 'id' | 'numeral'>,
  cargas: Map<string, CargaDelDocumento>,
  categoriaDeRequisito: Map<string, { nombre: string; orden: number } | null>,
  nombreActividad: Map<string, string>,
  cdps: CdpsDelPaquete = SIN_CDPS,
): { carpeta: string; categoria: { nombre: string; orden: number } | null } | null {
  const carga = cargas.get(d.id);
  if (carga?.sustituido) return null;
  if (cdps.descartados.has(d.id) && !cdps.vigentes.has(d.id)) return null;

  const categoria = carga
    ? (categoriaDeRequisito.get(`${carga.numeral}|${carga.codigo}`) ?? null)
    : cdps.vigentes.has(d.id)
      ? cdps.categoria
      : null;
  if (categoria) return { carpeta: nombreSeguro(carpetaDeCategoria(categoria)), categoria };
  return {
    carpeta: `${SIN_CATEGORIA}/${nombreSeguro(
      d.numeral ? `${d.numeral} ${nombreActividad.get(d.numeral) ?? ''}` : 'Otros documentos',
    )}`,
    categoria: null,
  };
}

/**
 * Las entradas del .ZIP.
 *
 * - Solo documentos con archivo: el formulario registrado (snapshot) no es un
 *   archivo que se pueda empacar.
 * - Solo la versión vigente: el que otro archivo sustituyó como soporte de su
 *   requisito queda fuera, y también el soporte de un CDP anulado o corregido.
 * - Carpeta: la de `carpetaDelDocumento`.
 * - Nombre: el original, precedido del numeral para que se sepa de qué
 *   actividad es; si se repite en la carpeta, «(2)», «(3)»…
 * - `tramites`: lo que no es del expediente del proceso pero se descarga
 *   con él —los documentos vigentes de sus modificaciones, liquidación o
 *   cierre (BUG-018)—, cada trámite en su carpeta. Solo en la descarga
 *   completa: la de una actividad no los lleva.
 */
export function entradasDelPaquete(
  documentos: DocumentoParaPaquete[],
  cargas: Map<string, CargaDelDocumento>,
  categoriaDeRequisito: Map<string, { nombre: string; orden: number } | null>,
  nombreActividad: Map<string, string>,
  numeral?: string | null,
  cdps: CdpsDelPaquete = SIN_CDPS,
  tramites: DocumentoDeTramiteParaPaquete[] = [],
): EntradaDelPaquete[] {
  const entradas: EntradaDelPaquete[] = [];
  const usadas = new Set<string>();

  const agregar = (carpeta: string, base: string, enDisco: string) => {
    let ruta = `${carpeta}/${base}`;
    for (let n = 2; usadas.has(ruta.toLowerCase()); n++) {
      const ext = extname(base);
      ruta = `${carpeta}/${base.slice(0, base.length - ext.length)} (${n})${ext}`;
    }
    usadas.add(ruta.toLowerCase());
    entradas.push({ ruta, enDisco });
  };

  for (const d of documentos) {
    if (!d.archivoUrl) continue;
    if (numeral && d.numeral !== numeral) continue;
    const destino = carpetaDelDocumento(d, cargas, categoriaDeRequisito, nombreActividad, cdps);
    if (!destino) continue;

    const enDisco = d.archivoUrl.split('/').pop()!;
    const original = d.archivoNombreOriginal || d.nombre;
    const extension = extname(original) ? '' : extname(enDisco);
    agregar(destino.carpeta, nombreSeguro(`${d.numeral ? `${d.numeral} - ` : ''}${original}${extension}`), enDisco);
  }

  if (!numeral) {
    for (const t of tramites) {
      const enDisco = t.archivoUrl.split('/').pop()!;
      const original = t.archivoNombreOriginal || t.nombre;
      const extension = extname(original) ? '' : extname(enDisco);
      const nombre = t.nombre && t.nombre !== original ? `${t.nombre} - ${original}` : original;
      agregar(
        `${CARPETA_TRAMITES}/${nombreSeguro(`${t.radicado} - ${t.tramite}`)}`,
        nombreSeguro(`${nombre}${extension}`),
        enDisco,
      );
    }
  }

  return entradas.sort((a, b) => a.ruta.localeCompare(b.ruta, 'es', { numeric: true }));
}
