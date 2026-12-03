import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import * as path from 'path';
import * as fs from 'fs';
import { resolveFrontendBaseUrl } from '../common/url-resolver.util';

// Campos de clasificación archivística (TRD/TVD) del proceso "Control Disciplinario" —
// según Gestión Documental (la misma fuente que alimenta las columnas J y K del FUID EI-FO-003):
export const TRD_UNIDAD_ADMINISTRATIVA = 'DESPACHO DE LA DIRECCIÓN NACIONAL';
export const TRD_UNIDAD_PRODUCTORA = 'OFICINA DE CONTROL INTERNO DISCIPLINARIO';
export const TRD_CODIGO_DEPENDENCIA = '150';
export const TRD_CODIGO_SERIE = '250';
export const TRD_NOMBRE_SERIE = 'PROCESOS JURÍDICOS';
export const TRD_SERIE = `${TRD_CODIGO_SERIE} – ${TRD_NOMBRE_SERIE}`;
export const TRD_CODIGO_SUBSERIE = '05';
export const TRD_NOMBRE_SUBSERIE = 'PROCESOS DISCIPLINARIOS';
export const TRD_SUBSERIE = `${TRD_CODIGO_SUBSERIE} – ${TRD_NOMBRE_SUBSERIE}`;
export const TRD_CODIGO_IDENTIFICACION_EXPEDIENTE = '12_150_250_05';
export const TRD_UBICACION_SOPORTE_FISICO = 'N/A';

const FIRST_DATA_ROW = 10;
const TEMPLATE_DATA_ROWS = 20; // filas 10-29 ya vienen numeradas y con bordes en la plantilla
const RESPONSABLES_TITLE_ROW = 30;

/**
 * Resuelve la ruta a un archivo de plantilla en entornos tanto de desarrollo (src) como compilados (dist).
 */
function resolveTemplateAssetPath(filename: string): string {
  const candidates = [
    path.join(__dirname, '..', '..', 'templates', 'indice-electronico', filename),
    path.join(__dirname, '..', 'templates', 'indice-electronico', filename),
    path.join(__dirname, 'templates', 'indice-electronico', filename),
    path.join(process.cwd(), 'src', 'templates', 'indice-electronico', filename),
    path.join(process.cwd(), 'dist', 'templates', 'indice-electronico', filename),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

/**
 * Limpia identificadores únicos generados por el sistema (timestamp en ms y UUID)
 * para devolver el nombre final legible del archivo.
 * Ejemplo: 1789006090889_dde3901a-80dc-434a-9e96-7cd2b5b3cd6b_Formulario.docx -> Formulario.docx
 */
export function limpiarNombreArchivo(nombre?: string | null): string {
  if (!nombre || typeof nombre !== 'string') return '';

  let limpio = nombre.trim();

  // Si contiene rutas de carpetas (ej. uploads/... o dir/...)
  if (limpio.includes('/') || limpio.includes('\\')) {
    const lastPart = limpio.split(/[/\\]/).pop();
    if (lastPart && lastPart.includes('.')) {
      limpio = lastPart;
    }
  }

  // 1. Remover prefijo completo: timestamp_uuid_ (ej. 1789006090889_dde3901a-80dc-434a-9e96-7cd2b5b3cd6b_Nombre.docx)
  limpio = limpio.replace(
    /^\d{10,}_(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{32})_/,
    '',
  );

  // 2. Remover prefijo solo uuid_ (ej. dde3901a-80dc-434a-9e96-7cd2b5b3cd6b_Nombre.docx)
  limpio = limpio.replace(
    /^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{32})_/,
    '',
  );

  // 3. Remover prefijo solo timestamp_ (ej. 1789006090889_Nombre.docx)
  limpio = limpio.replace(/^\d{10,14}_/, '');

  return limpio;
}

export interface IndiceElectronicoDocumentoDto {
  id?: string;
  descripcionPrincipal?: string;
  descripcionDetallada?: string;
  tipologiaDocumental?: string;
  anexos?: string;
  anexosLista?: string[];
  esAnexo?: boolean;
  esAdjuntoNoticia?: boolean;
  documentoPrincipalId?: string;
  documentoPrincipalNombre?: string;
  etapa?: string;
  fechaCreacion?: string;
  fechaIncorporacion?: string;
  paginaInicio?: number | string;
  paginaFinal?: number | string;
  formato?: string;
  tamanoKB?: string;
  fileSize?: number;
  archivoAcceso?: string;
  urlAcceso?: string;
  metadatos?: {
    esAutoDigital?: boolean;
    tipoAuto?: string;
    numero?: string;
    estado?: string;
    rejectionDocumentName?: string | null;
    rejectionDocumentUrl?: string | null;
    esAnexo?: boolean;
    documentoPrincipalId?: string;
    documentoPrincipalNombre?: string;
    [key: string]: any;
  };
}

export interface IndiceElectronicoExpedienteDto {
  radicado: string;
  asunto?: string;
  responsable?: string;
  periodoResponsable?: string;
  numeroExpediente?: string;
  codigoIdentificacionExpediente?: string;
  codigoDependencia?: string;
  nombreDependencia?: string;
  codigoSerie?: string;
  nombreSerie?: string;
  serie?: string;
  codigoSubserie?: string;
  nombreSubserie?: string;
  subserie?: string;
  tieneSubserie?: boolean;
  esHibrido?: boolean;
  ubicacionSoporteFisico?: string;
  trdVersion?: string;
  fechaHechos?: string;
  fechaRadicacion?: string;
  estado?: string;
}

const AUTO_TIPO_LABELS: Record<string, string> = {
  AUTO_INHIBITORIO: 'Auto Inhibitorio',
  AUTO_APERTURA_INDAGACION: 'Auto de Apertura de Indagación Previa',
  AUTO_INDAGACION_PREVIA: 'Auto de Apertura de Indagación Previa',
  AUTO_APERTURA_INVESTIGACION: 'Auto de Apertura de Investigación Disciplinaria',
  AUTO_INVESTIGACION_DISCIPLINARIA: 'Auto de Apertura de Investigación Disciplinaria',
  AUTO_FORMULACION_PLIEGO: 'Auto de Formulación de Pliego de Cargos',
  PLIEGO_CARGOS: 'Auto de Formulación de Pliego de Cargos',
  AUTO_PRUEBAS: 'Auto de Decreto de Pruebas',
  AUTO_ARCHIVO: 'Auto de Archivo Definitivo',
  AUTO_CIERRE_INVESTIGACION: 'Auto de Cierre de Investigación',
  AUTO_TRASLADO_ALEGATOS: 'Auto de Traslado para Alegatos de Conclusión',
  AUTO_FALLO: 'Fallo Disciplinario',
  AUTO_REMISION_COMPETENCIA: 'Auto de Remisión por Competencia',
  AUTO_ACUMULACION: 'Auto de Acumulación Procesal',
  AUTO_COMISION: 'Auto de Comisión',
};

function normalizarClaveTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Normaliza y elimina duplicados del campo Asunto del expediente para garantizar
 * que coincida con el Inventario del Archivo de Gestión sin registros repetidos.
 */
export function normalizarAsuntoExpediente(asunto?: string | null): string {
  if (!asunto || typeof asunto !== 'string') return '';

  let limpio = asunto.replace(/^\s*ASUNTO\s*:\s*/i, '').trim();
  if (!limpio) return '';

  // Deduplicar fragmentos repetidos por saltos de línea, punto y coma o barra vertical
  const partes = limpio
    .split(/\r?\n|\s*[;|]\s*/)
    .map((p) => p.replace(/^\s*ASUNTO\s*:\s*/i, '').trim())
    .filter(Boolean);

  const vistos = new Set<string>();
  const unicas: string[] = [];
  for (const parte of partes) {
    const clave = normalizarClaveTexto(parte);
    if (!vistos.has(clave)) {
      vistos.add(clave);
      unicas.push(parte);
    }
  }

  limpio = unicas.join(' - ');

  // Detectar duplicación exacta tipo "Texto A - Texto A" o "Texto A / Texto A"
  const subPartesGuion = limpio.split(/\s+[-–/]\s+/).map((p) => p.trim()).filter(Boolean);
  if (subPartesGuion.length > 1) {
    const vistosSub = new Set<string>();
    const unicasSub: string[] = [];
    for (const sp of subPartesGuion) {
      const clave = normalizarClaveTexto(sp);
      if (!vistosSub.has(clave)) {
        vistosSub.add(clave);
        unicasSub.push(sp);
      }
    }
    limpio = unicasSub.join(' - ');
  }

  return limpio;
}

/**
 * Normaliza la tipología documental a una denominación uniforme institucional
 * conforme al instructivo EI-FO-020 (ej. Auto, Acta, Informe, Queja, Oficio, etc.).
 */
export function normalizarTipologiaDocumental(
  tipologia?: string | null,
  descripcion?: string | null,
  metadatos?: { esAutoDigital?: boolean; esAdjuntoNoticia?: boolean; tipoAuto?: string; esAnexo?: boolean } | null,
): string {
  if (metadatos?.esAutoDigital) {
    const tipoAutoNorm = normalizarClaveTexto(metadatos.tipoAuto || '');
    if (tipoAutoNorm.includes('fallo')) return 'Fallo';
    return 'Auto';
  }

  const rawNorm = normalizarClaveTexto(String(tipologia || '').replace(/_/g, ' '));
  const descNorm = normalizarClaveTexto(String(descripcion || '').replace(/_/g, ' '));

  const clasificar = (texto: string): string | null => {
    if (!texto) return null;
    if (/\b(fallo|sancion|decision|resolucion)\b/.test(texto)) return 'Fallo';
    if (/\b(recurso|apelacion|reposicion)\b/.test(texto)) return 'Recurso';
    if (/\b(descargo|descargos|alegato|alegatos)\b/.test(texto)) return 'Descargos';
    if (/\b(auto|apertura|pliego|inhibitorio)\b/.test(texto)) return 'Auto';
    if (/\b(acta|actas|diligencia|audiencia|declaracion|testimonio)\b/.test(texto)) return 'Acta';
    if (/\b(informe|informes|reporte|concepto|evaluacion)\b/.test(texto)) return 'Informe';
    if (/\b(queja|quejas|denuncia|denuncias|noticia|peticion)\b/.test(texto)) return 'Queja';
    if (/\b(notificacion|notificaciones|edicto|aviso|citacion)\b/.test(texto)) return 'Notificación';
    if (/\b(oficio|oficios|memorando|comunicacion|remision|respuesta)\b/.test(texto)) return 'Oficio';
    if (/\b(evidencia|evidencias|prueba|pruebas|soporte|soportes)\b/.test(texto)) return 'Prueba documental';
    if (/\b(anexo|anexos|adjunto|adjuntos)\b/.test(texto)) return 'Anexo';
    return null;
  };

  // Si la tipología no es genérica, clasificar directamente por ella
  const esGenerica = !rawNorm || ['otro', 'otros', 'documento', 'documentos', 'general', 'n/a'].includes(rawNorm);
  if (!esGenerica) {
    const matchTipo = clasificar(rawNorm);
    if (matchTipo) return matchTipo;
  }

  // Inferir a partir de la descripción / nombre de archivo
  const matchDesc = clasificar(descNorm);
  if (matchDesc) return matchDesc;

  if (metadatos?.esAnexo) return 'Anexo';
  if (metadatos?.esAdjuntoNoticia) return 'Queja';

  return 'Prueba documental';
}

/**
 * Construye una descripción clara y ampliada del documento principal,
 * traduciendo códigos técnicos de autos y limpiando prefijos de archivo.
 */
export function construirDescripcionDocumento(doc: IndiceElectronicoDocumentoDto): string {
  const rawPrincipal = (doc.descripcionPrincipal || '').trim();
  let base = limpiarNombreArchivo(rawPrincipal);

  // Traducir códigos enum técnicos de autos (ej. AUTO_APERTURA_INDAGACION 001)
  const enumMatch = base.match(/^(AUTO_[A-Z_]+|PLIEGO_CARGOS)\b(.*)$/);
  if (enumMatch) {
    const label = AUTO_TIPO_LABELS[enumMatch[1]] || enumMatch[1].replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
    const resto = (enumMatch[2] || '').trim();
    base = resto ? `${label} No. ${resto.replace(/^No\.?\s*/i, '')}` : label;
  } else if (doc.metadatos?.tipoAuto && AUTO_TIPO_LABELS[doc.metadatos.tipoAuto]) {
    const label = AUTO_TIPO_LABELS[doc.metadatos.tipoAuto];
    if (!normalizarClaveTexto(base).includes(normalizarClaveTexto(label))) {
      const numero = doc.metadatos.numero ? ` No. ${doc.metadatos.numero}` : '';
      base = `${label}${numero}${base ? ` - ${base}` : ''}`;
    }
  }

  const detalle = limpiarNombreArchivo((doc.descripcionDetallada || '').trim());
  if (
    detalle &&
    detalle.toLowerCase() !== 'archivo adjunto a la noticia disciplinaria original' &&
    !normalizarClaveTexto(base).includes(normalizarClaveTexto(detalle))
  ) {
    base = base ? `${base} - ${detalle}` : detalle;
  }

  return base || 'Documento del expediente';
}

/**
 * Formatea cualquier fecha de entrada al formato oficial EI-FO-020: dd/mm/aaaa.
 */
export function formatearFechaDDMMAAAA(fecha?: string | Date | null): string {
  if (!fecha) return '';

  if (fecha instanceof Date) {
    if (isNaN(fecha.getTime())) return '';
    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const yyyy = fecha.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  const texto = String(fecha).trim();
  if (!texto) return '';

  // Ya viene en dd/mm/aaaa o d/m/aaaa
  const dmyMatch = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
  }

  // Formato ISO YYYY-MM-DD o YYYY/MM/DD (con o sin hora)
  const ymdMatch = texto.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s].*)?$/);
  if (ymdMatch) {
    return `${ymdMatch[3].padStart(2, '0')}/${ymdMatch[2].padStart(2, '0')}/${ymdMatch[1]}`;
  }

  // Formato compacto YYYYMMDD
  const compactMatch = texto.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactMatch) {
    return `${compactMatch[3]}/${compactMatch[2]}/${compactMatch[1]}`;
  }

  const parsed = new Date(texto);
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  return texto;
}

/**
 * Normaliza el formato del archivo según instructivo EI-FO-020 (ej. ".pdf", ".docx").
 */
export function normalizarFormatoDocumento(formato?: string | null, archivoAcceso?: string | null): string {
  const raw = String(formato || '').trim();
  if (raw) {
    const cleaned = raw.replace(/^\.+/, '').toLowerCase();
    if (cleaned && cleaned.length <= 6 && /^[a-z0-9]+$/.test(cleaned)) {
      return `.${cleaned}`;
    }
  }
  const archivo = String(archivoAcceso || '').trim();
  if (archivo.includes('.')) {
    const ext = archivo.split('.').pop()?.toLowerCase() || '';
    if (ext && ext.length <= 6 && /^[a-z0-9]+$/.test(ext)) {
      return `.${ext}`;
    }
  }
  return '.pdf';
}

/**
 * Normaliza el tamaño del archivo siempre a Kilobytes según instructivo EI-FO-020 (ej. "540 KB").
 */
export function normalizarTamanoKB(tamano?: string | number | null, fileSizeBytes?: number | null): string {
  if (typeof fileSizeBytes === 'number' && fileSizeBytes > 0) {
    return `${Math.max(1, Math.round(fileSizeBytes / 1024))} KB`;
  }
  if (typeof tamano === 'number' && tamano > 0) {
    return `${Math.round(tamano)} KB`;
  }
  const raw = String(tamano || '').trim();
  if (!raw || raw.toUpperCase() === 'N/A') return '0 KB';

  const match = raw.match(/^([0-9]+(?:[.,][0-9]+)?)\s*(GB|MB|KB|BYTES|B)?$/i);
  if (match) {
    const val = parseFloat(match[1].replace(',', '.'));
    const unit = (match[2] || 'KB').toUpperCase();
    if (unit === 'GB') return `${Math.max(1, Math.round(val * 1024 * 1024))} KB`;
    if (unit === 'MB') return `${Math.max(1, Math.round(val * 1024))} KB`;
    if (unit === 'KB') return `${Math.round(val)} KB`;
    return `${Math.max(1, Math.round(val / 1024))} KB`;
  }
  return raw;
}

function esValorAnexoVacio(valor?: string | null): boolean {
  if (!valor) return true;
  const norm = normalizarClaveTexto(valor);
  return (
    !norm ||
    ['0', 'n/a', 'na', 'ninguno', 'ninguna', 'no aplica', 'sin anexos', 'pdf', 'docx', 'xlsx', 'jpg', 'png'].includes(norm)
  );
}

/**
 * Relaciona los anexos uno a uno con su documento principal y asegura que,
 * conforme al instructivo EI-FO-020, los anexos hereden la fecha de creación
 * del documento principal al cual están vinculados.
 */
export function vincularAnexosADocumentosPrincipales(
  documentos: IndiceElectronicoDocumentoDto[],
): Array<IndiceElectronicoDocumentoDto & { descripcionResuelta: string; tipologiaResuelta: string; anexosResueltos: string; fechaCreacionResuelta: string }> {
  if (!Array.isArray(documentos) || documentos.length === 0) return [];

  const enriquecidos = documentos.map((doc, idx) => {
    const esAdjuntoNoticia = Boolean(
      doc.esAdjuntoNoticia ||
      (doc.id && String(doc.id).startsWith('adj-noticia-')) ||
      normalizarClaveTexto(doc.descripcionDetallada || '').includes('adjunto a la noticia'),
    );
    const descripcionResuelta = construirDescripcionDocumento(doc);
    const tipologiaResuelta = normalizarTipologiaDocumental(
      doc.tipologiaDocumental,
      `${descripcionResuelta} ${doc.archivoAcceso || ''}`,
      {
        esAutoDigital: doc.metadatos?.esAutoDigital,
        tipoAuto: doc.metadatos?.tipoAuto,
        esAdjuntoNoticia,
        esAnexo: Boolean(doc.esAnexo || doc.metadatos?.esAnexo),
      },
    );
    return {
      ...doc,
      _idx: idx,
      _esAdjuntoNoticia: esAdjuntoNoticia,
      descripcionResuelta,
      tipologiaResuelta,
      fechaCreacionResuelta: formatearFechaDDMMAAAA(doc.fechaCreacion || doc.fechaIncorporacion),
    };
  });

  // 1. Determinar el documento principal para los adjuntos de noticia inicial (si hay varios)
  const adjuntosNoticia = enriquecidos.filter((d) => d._esAdjuntoNoticia);
  const quejaExistente = enriquecidos.find(
    (d) => !d._esAdjuntoNoticia && d.tipologiaResuelta === 'Queja',
  );
  let principalNoticiaIdx: number | null = quejaExistente ? quejaExistente._idx : null;

  if (principalNoticiaIdx === null && adjuntosNoticia.length > 1) {
    const preferido =
      adjuntosNoticia.find((d) =>
        /\b(queja|denuncia|noticia|oficio|escrito|solicitud)\b/.test(
          normalizarClaveTexto(`${d.descripcionResuelta} ${d.archivoAcceso || ''}`),
        ),
      ) || adjuntosNoticia[0];
    principalNoticiaIdx = preferido._idx;
    // Asegurar tipología Queja en el documento principal de recepción
    if (enriquecidos[principalNoticiaIdx].tipologiaResuelta === 'Prueba documental') {
      enriquecidos[principalNoticiaIdx].tipologiaResuelta = 'Queja';
    }
  }

  // Mapa de índice principal -> lista de nombres de anexos vinculados uno a uno
  const anexosPorPrincipal = new Map<number, string[]>();
  const vinculoAPrincipal = new Map<number, number>();

  const registrarAnexo = (principalIdx: number, nombreAnexo: string) => {
    const nombreLimpio = limpiarNombreArchivo(nombreAnexo).trim();
    if (!nombreLimpio) return;
    const lista = anexosPorPrincipal.get(principalIdx) || [];
    if (!lista.some((item) => normalizarClaveTexto(item) === normalizarClaveTexto(nombreLimpio))) {
      lista.push(nombreLimpio);
      anexosPorPrincipal.set(principalIdx, lista);
    }
  };

  // 2. Identificar anexos explícitos, anexos en metadatos y adjuntos de noticia
  enriquecidos.forEach((doc) => {
    // 2a. Anexos explícitos listados en el propio documento (anexosLista, anexos string, rejectionDocumentName)
    if (Array.isArray(doc.anexosLista)) {
      doc.anexosLista.forEach((anexo) => registrarAnexo(doc._idx, anexo));
    }
    if (doc.anexos && !esValorAnexoVacio(doc.anexos)) {
      doc.anexos
        .split(/\r?\n|\s*[,;]\s*/)
        .map((s) => s.replace(/^\d+\.\s*/, '').trim())
        .filter((s) => !esValorAnexoVacio(s))
        .forEach((anexo) => registrarAnexo(doc._idx, anexo));
    }
    if (doc.metadatos?.rejectionDocumentName) {
      registrarAnexo(doc._idx, doc.metadatos.rejectionDocumentName);
    }

    // 2b. Vinculación explícita por documentoPrincipalId o documentoPrincipalNombre
    const targetId = doc.documentoPrincipalId || doc.metadatos?.documentoPrincipalId;
    const targetNombre = doc.documentoPrincipalNombre || doc.metadatos?.documentoPrincipalNombre;
    if (targetId) {
      const principal = enriquecidos.find((p) => p.id && p.id === targetId && p._idx !== doc._idx);
      if (principal) {
        vinculoAPrincipal.set(doc._idx, principal._idx);
        registrarAnexo(principal._idx, doc.descripcionResuelta);
        return;
      }
    }
    if (targetNombre) {
      const principal = enriquecidos.find(
        (p) => p._idx !== doc._idx && normalizarClaveTexto(p.descripcionResuelta).includes(normalizarClaveTexto(targetNombre)),
      );
      if (principal) {
        vinculoAPrincipal.set(doc._idx, principal._idx);
        registrarAnexo(principal._idx, doc.descripcionResuelta);
        return;
      }
    }

    // 2c. Adjuntos de noticia vinculados al documento principal de la noticia
    if (doc._esAdjuntoNoticia && principalNoticiaIdx !== null && doc._idx !== principalNoticiaIdx) {
      vinculoAPrincipal.set(doc._idx, principalNoticiaIdx);
      registrarAnexo(principalNoticiaIdx, doc.descripcionResuelta);
      return;
    }

    // 2d. Documentos marcados como anexo (por flag o por nombre/tipología "Anexo") sin targetId explícito
    const esMarcadoAnexo =
      Boolean(doc.esAnexo || doc.metadatos?.esAnexo) ||
      doc.tipologiaResuelta === 'Anexo' ||
      /^\s*(anexo|adjunto)\b/i.test(doc.descripcionResuelta);
    if (esMarcadoAnexo) {
      // Buscar el documento principal inmediatamente anterior (preferiblemente de la misma etapa)
      const candidatos = enriquecidos.filter(
        (p) => p._idx < doc._idx && !vinculoAPrincipal.has(p._idx) && !p.esAnexo && p.tipologiaResuelta !== 'Anexo',
      );
      const mismaEtapa = doc.etapa
        ? candidatos.filter((p) => p.etapa && normalizarClaveTexto(p.etapa) === normalizarClaveTexto(doc.etapa!))
        : [];
      const principal = (mismaEtapa.length > 0 ? mismaEtapa : candidatos).pop();
      if (principal) {
        vinculoAPrincipal.set(doc._idx, principal._idx);
        registrarAnexo(principal._idx, doc.descripcionResuelta);
      }
    }
  });

  // 3. Construir salida final aplicando las reglas del instructivo EI-FO-020
  return enriquecidos.map((doc) => {
    const anexosVinculados = anexosPorPrincipal.get(doc._idx) || [];
    const principalIdx = vinculoAPrincipal.get(doc._idx);

    let anexosResueltos = 'No aplica';
    let fechaCreacionResuelta = doc.fechaCreacionResuelta;

    if (principalIdx !== undefined) {
      const principal = enriquecidos[principalIdx];
      // Regla Instructivo EI-FO-020: Para documentos que cuentan con anexos, tomar la fecha del documento principal
      if (principal.fechaCreacionResuelta) {
        fechaCreacionResuelta = principal.fechaCreacionResuelta;
      }
      anexosResueltos = `Anexo de: ${principal.descripcionResuelta}`;
    } else if (anexosVinculados.length === 1) {
      anexosResueltos = `1. ${anexosVinculados[0]}`;
    } else if (anexosVinculados.length > 1) {
      anexosResueltos = anexosVinculados.map((nombre, i) => `${i + 1}. ${nombre}`).join('\n');
    }

    return {
      ...doc,
      anexosResueltos,
      fechaCreacionResuelta,
    };
  });
}

export interface TrdPeriodoInfo {
  version: string;
  nombre: string;
  periodo: string;
  tipo: 'TRD' | 'TVD';
  codigoDependencia: string;
  nombreDependencia: string;
  codigoSerie: string;
  nombreSerie: string;
  codigoSubserie: string;
  nombreSubserie: string;
  codigoIdentificacionExpediente: string;
}

export function resolverTrdPeriodo(
  fecha?: string | Date | null,
  radicado?: string,
  versionExplicit?: string,
): TrdPeriodoInfo {
  const vUpper = (versionExplicit || '').trim().toUpperCase();
  if (vUpper.includes('V1') || vUpper.includes('TVD')) {
    return {
      version: 'TRD V1',
      nombre: 'Tabla de Valoración Documental (TVD) - Periodo 1998 a 2006',
      periodo: '1998 a 2006',
      tipo: 'TVD',
      codigoDependencia: '1101',
      nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
      codigoSerie: '75',
      nombreSerie: 'PROCESOS',
      codigoSubserie: '01',
      nombreSubserie: 'PROCESOS DISCIPLINARIOS',
      codigoIdentificacionExpediente: '1101-75-01',
    };
  }
  if (vUpper.includes('V2')) {
    return {
      version: 'TRD V2',
      nombre: 'Tabla de Retención Documental (TRD) - Periodo 2007 a 2014',
      periodo: '2007 a 2014',
      tipo: 'TRD',
      codigoDependencia: '10200',
      nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
      codigoSerie: '68',
      nombreSerie: 'PROCESOS JURÍDICOS',
      codigoSubserie: '22',
      nombreSubserie: 'PROCESOS DISCIPLINARIOS',
      codigoIdentificacionExpediente: '10200.68.22',
    };
  }
  if (vUpper.includes('V3')) {
    return {
      version: 'TRD V3',
      nombre: 'Tabla de Retención Documental (TRD) - Periodo 2015 a 2020',
      periodo: '2015 a 2020',
      tipo: 'TRD',
      codigoDependencia: '130.2',
      nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
      codigoSerie: '1330',
      nombreSerie: 'PROCESOS JURÍDICOS',
      codigoSubserie: '60',
      nombreSubserie: 'PROCESOS DISCIPLINARIOS',
      codigoIdentificacionExpediente: '130.2.1330.60',
    };
  }
  if (vUpper.includes('V4')) {
    return {
      version: 'TRD V4',
      nombre: 'Tabla de Retención Documental (TRD) - Periodo 2021 a Actualidad',
      periodo: '2021 a Actualidad',
      tipo: 'TRD',
      codigoDependencia: '150',
      nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
      codigoSerie: '250',
      nombreSerie: 'PROCESOS JURÍDICOS',
      codigoSubserie: '05',
      nombreSubserie: 'PROCESOS DISCIPLINARIOS',
      codigoIdentificacionExpediente: '12_150_250_05',
    };
  }

  // Extraer año de la fecha o radicado
  let anio: number | null = null;
  if (fecha) {
    const d = new Date(fecha);
    if (!isNaN(d.getTime())) {
      anio = d.getFullYear();
    } else {
      const match = String(fecha).match(/\b(19\d\d|20\d\d)\b/);
      if (match) anio = parseInt(match[1], 10);
    }
  }
  if (!anio && radicado) {
    const match = String(radicado).match(/-(19\d\d|20\d\d)\b/);
    if (match) anio = parseInt(match[1], 10);
  }

  if (anio) {
    if (anio <= 2006) {
      return {
        version: 'TRD V1',
        nombre: 'Tabla de Valoración Documental (TVD) - Periodo 1998 a 2006',
        periodo: '1998 a 2006',
        tipo: 'TVD',
        codigoDependencia: '1101',
        nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
        codigoSerie: '75',
        nombreSerie: 'PROCESOS',
        codigoSubserie: '01',
        nombreSubserie: 'PROCESOS DISCIPLINARIOS',
        codigoIdentificacionExpediente: '1101-75-01',
      };
    }
    if (anio >= 2007 && anio <= 2014) {
      return {
        version: 'TRD V2',
        nombre: 'Tabla de Retención Documental (TRD) - Periodo 2007 a 2014',
        periodo: '2007 a 2014',
        tipo: 'TRD',
        codigoDependencia: '10200',
        nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
        codigoSerie: '68',
        nombreSerie: 'PROCESOS JURÍDICOS',
        codigoSubserie: '22',
        nombreSubserie: 'PROCESOS DISCIPLINARIOS',
        codigoIdentificacionExpediente: '10200.68.22',
      };
    }
    if (anio >= 2015 && anio <= 2020) {
      return {
        version: 'TRD V3',
        nombre: 'Tabla de Retención Documental (TRD) - Periodo 2015 a 2020',
        periodo: '2015 a 2020',
        tipo: 'TRD',
        codigoDependencia: '130.2',
        nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
        codigoSerie: '1330',
        nombreSerie: 'PROCESOS JURÍDICOS',
        codigoSubserie: '60',
        nombreSubserie: 'PROCESOS DISCIPLINARIOS',
        codigoIdentificacionExpediente: '130.2.1330.60',
      };
    }
  }

  return {
    version: 'TRD V4',
    nombre: 'Tabla de Retención Documental (TRD) - Periodo 2021 a Actualidad',
    periodo: '2021 a Actualidad',
    tipo: 'TRD',
    codigoDependencia: '150',
    nombreDependencia: 'OFICINA DE CONTROL INTERNO DISCIPLINARIO',
    codigoSerie: '250',
    nombreSerie: 'PROCESOS JURÍDICOS',
    codigoSubserie: '05',
    nombreSubserie: 'PROCESOS DISCIPLINARIOS',
    codigoIdentificacionExpediente: '12_150_250_05',
  };
}

@Injectable()
export class IndiceElectronicoExportService {
  async generar(
    expediente: IndiceElectronicoExpedienteDto,
    documentos: IndiceElectronicoDocumentoDto[],
  ): Promise<ExcelJS.Workbook> {
    const templatePath = resolveTemplateAssetPath('EI-FO-020.xlsx');
    const logoPath = resolveTemplateAssetPath('logo-esap.png');

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);
    const worksheet = workbook.getWorksheet('Formato EI-FO-020');
    if (!worksheet) {
      throw new Error('La plantilla del Índice Electrónico (EI-FO-020) no tiene la hoja esperada');
    }

    // 1. Limpiar explícitamente celdas A1:B3 para eliminar cualquier error residual #VALC (#VALUE!)
    ['A1', 'B1', 'A2', 'B2', 'A3', 'B3'].forEach((cellAddr) => {
      const cell = worksheet.getCell(cellAddr);
      cell.value = null;
    });

    // 2. Reinsertar logo flotante sobre A1:B3
    if (fs.existsSync(logoPath)) {
      const logoImageId = workbook.addImage({
        buffer: fs.readFileSync(logoPath) as any,
        extension: 'png',
      });
      worksheet.addImage(logoImageId, 'A1:B3');
    }

    // Determinar instrumento archivístico (TRD/TVD) y periodo según fechas/radicado
    const infoPeriodo = resolverTrdPeriodo(
      expediente?.fechaHechos || expediente?.fechaRadicacion,
      expediente?.numeroExpediente || expediente?.radicado,
      expediente?.trdVersion,
    );

    const numeroExpediente = (expediente?.numeroExpediente || expediente?.radicado || '').trim();
    const codigoIdentificacion = (expediente?.codigoIdentificacionExpediente || infoPeriodo.codigoIdentificacionExpediente || TRD_CODIGO_IDENTIFICACION_EXPEDIENTE).trim();
    const instrumentoTexto = `${infoPeriodo.version} - ${infoPeriodo.tipo} (${infoPeriodo.periodo})`;

    // Fila 4 y 5: Conservar encabezado institucional exacto del formato oficial EI-FO-020 v01
    worksheet.getCell('A4').value = 'Proceso: Efectividad Institucional';
    worksheet.getCell('A5').value =
      'Documento de referencia: Procedimiento Organizar archivos de gestión EI-PT-002 y Procedimiento Realizar transferencias de documentos al archivo central EI-PT-003';

    // Bloque de identificación (A6:B6):
    // CÓDIGO IDENTIFICACIÓN EXPEDIENTE (oficial), NÚMERO DE EXPEDIENTE e INSTRUMENTO ARCHIVÍSTICO
    const cellA6 = worksheet.getCell('A6');
    cellA6.value = `CÓDIGO IDENTIFICACIÓN EXPEDIENTE: ${codigoIdentificacion}\nNÚMERO DE EXPEDIENTE: ${numeroExpediente}\nINSTRUMENTO ARCHIVÍSTICO: ${instrumentoTexto}`;
    cellA6.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    worksheet.getRow(6).height = 46;

    worksheet.getCell('C6').value = `UNIDAD ADMINISTRATIVA: ${TRD_UNIDAD_ADMINISTRATIVA}`;

    // Unidad Productora con su código correspondiente:
    const codDep = (expediente?.codigoDependencia || infoPeriodo.codigoDependencia || TRD_CODIGO_DEPENDENCIA).trim();
    const nomDep = (expediente?.nombreDependencia || infoPeriodo.nombreDependencia || TRD_UNIDAD_PRODUCTORA).trim();
    worksheet.getCell('F6').value = `UNIDAD PRODUCTORA: ${codDep} – ${nomDep}`;

    // SERIE: [Código serie] – [Nombre serie]
    let serieTexto = '';
    if (expediente?.serie && expediente.serie.trim()) {
      serieTexto = expediente.serie.trim();
    } else if (expediente?.codigoSerie || expediente?.nombreSerie) {
      const cod = (expediente.codigoSerie || infoPeriodo.codigoSerie || TRD_CODIGO_SERIE).trim();
      const nom = (expediente.nombreSerie || infoPeriodo.nombreSerie || TRD_NOMBRE_SERIE).trim();
      serieTexto = cod ? `${cod} – ${nom}` : nom;
    } else {
      serieTexto = `${infoPeriodo.codigoSerie} – ${infoPeriodo.nombreSerie}`;
    }
    const cleanSerie = serieTexto.replace(/^SERIE:\s*/i, '').trim();
    worksheet.getCell('A7').value = `SERIE: ${cleanSerie}`;

    // SUBSERIE: [Código subserie] – [Nombre subserie]
    let subserieTexto = '';
    if (
      expediente?.tieneSubserie === false ||
      (expediente?.subserie &&
        (expediente.subserie.trim().toUpperCase() === 'N/A' ||
          expediente.subserie.trim().toUpperCase() === 'NO APLICA')) ||
      (expediente?.codigoSubserie &&
        (expediente.codigoSubserie.trim().toUpperCase() === 'N/A' ||
          expediente.codigoSubserie.trim().toUpperCase() === 'NO APLICA'))
    ) {
      subserieTexto = 'N/A';
    } else if (expediente?.subserie && expediente.subserie.trim()) {
      subserieTexto = expediente.subserie.trim();
    } else if (expediente?.codigoSubserie || expediente?.nombreSubserie) {
      const cod = (expediente.codigoSubserie || infoPeriodo.codigoSubserie || TRD_CODIGO_SUBSERIE).trim();
      const nom = (expediente.nombreSubserie || infoPeriodo.nombreSubserie || TRD_NOMBRE_SUBSERIE).trim();
      subserieTexto = cod ? `${cod} – ${nom}` : nom;
    } else {
      subserieTexto = `${infoPeriodo.codigoSubserie} – ${infoPeriodo.nombreSubserie}`;
    }
    const cleanSubserie = subserieTexto.replace(/^SUBSERIE:\s*/i, '').trim();
    worksheet.getCell('C7').value = cleanSubserie.toUpperCase() === 'N/A' ? 'SUBSERIE: N/A' : `SUBSERIE: ${cleanSubserie}`;

    // Expediente híbrido (100% electrónico por defecto → marca NO) y ubicación física
    worksheet.getCell('E7').value = expediente?.esHibrido
      ? 'EXPEDIENTE HÍBRIDO:\n[X] SI      [  ] NO'
      : 'EXPEDIENTE HÍBRIDO:\n[  ] SI      [X] NO';
    const ubicacionFisica = (expediente?.ubicacionSoporteFisico || TRD_UBICACION_SOPORTE_FISICO).trim();
    worksheet.getCell('F7').value = `UBICACIÓN EXPEDIENTE EN SOPORTE FÍSICO: ${ubicacionFisica}`;

    // ASUNTO: A8:B8 conserva únicamente la etiqueta oficial; C8:K8 recibe el valor limpio sin duplicados
    const asuntoLimpio = normalizarAsuntoExpediente(expediente?.asunto);
    worksheet.getCell('A8').value = 'ASUNTO:';
    const cellC8 = worksheet.getCell('C8');
    cellC8.value = asuntoLimpio;
    cellC8.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    if (asuntoLimpio.length > 90) {
      worksheet.getRow(8).height = Math.min(72, Math.max(24, Math.ceil(asuntoLimpio.length / 80) * 16));
    }

    const docsProcesados = vincularAnexosADocumentosPrincipales(documentos || []);

    const extraRows = docsProcesados.length - TEMPLATE_DATA_ROWS;
    if (extraRows > 0) {
      worksheet.duplicateRow(FIRST_DATA_ROW + TEMPLATE_DATA_ROWS - 1, extraRows, true);
    }

    // Ajustar anchos de columnas para facilitar lectura de descripciones, anexos y enlaces de acceso
    const colD = worksheet.getColumn('D');
    if (colD && (!colD.width || colD.width < 32)) {
      colD.width = 34;
    }
    const colK = worksheet.getColumn('K');
    if (colK && (!colK.width || colK.width < 52)) {
      colK.width = 55;
    }

    // Limpiar formatos numéricos defectuosos de la plantilla en las filas de tabla (yyyymmdd y "Sí";"Sí";"No")
    const totalTableRows = Math.max(TEMPLATE_DATA_ROWS, docsProcesados.length);
    for (let i = 0; i < totalTableRows; i++) {
      const rowNum = FIRST_DATA_ROW + i;
      worksheet.getCell(`E${rowNum}`).numFmt = '@';
      worksheet.getCell(`F${rowNum}`).numFmt = '@';
      worksheet.getCell(`J${rowNum}`).numFmt = '@';
    }

    const baseUrl =
      process.env.PUBLIC_APP_URL ||
      process.env.PUBLIC_API_URL ||
      (process.env.API_GATEWAY_URL && !process.env.API_GATEWAY_URL.includes('api-gateway:')
        ? process.env.API_GATEWAY_URL
        : resolveFrontendBaseUrl());

    docsProcesados.forEach((doc, index) => {
      const r = FIRST_DATA_ROW + index;
      worksheet.getCell(`A${r}`).value = index + 1;

      // Col B: DESCRIPCIÓN DEL DOCUMENTO PRINCIPAL (limpia y ampliada)
      const cellB = worksheet.getCell(`B${r}`);
      cellB.value = doc.descripcionResuelta;
      cellB.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      // Col C: TIPOLOGÍA DOCUMENTAL normalizada
      worksheet.getCell(`C${r}`).value = doc.tipologiaResuelta;

      // Col D: ANEXOS DEL DOCUMENTO PRINCIPAL (uno a uno o vínculo al principal)
      const cellD = worksheet.getCell(`D${r}`);
      cellD.value = doc.anexosResueltos;
      cellD.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      // Col E y F: FECHAS en formato oficial dd/mm/aaaa (anexos heredan fecha del documento principal)
      const fechaCreacionFmt = doc.fechaCreacionResuelta || formatearFechaDDMMAAAA(doc.fechaCreacion);
      const fechaIncorporacionFmt = formatearFechaDDMMAAAA(doc.fechaIncorporacion || doc.fechaCreacion);
      worksheet.getCell(`E${r}`).value = fechaCreacionFmt;
      worksheet.getCell(`F${r}`).value = fechaIncorporacionFmt;

      // Col G y H: IMAGEN / PÁGINA INICIO Y FINAL
      const pagIni = doc.paginaInicio ?? 1;
      const pagFin = doc.paginaFinal ?? pagIni;
      worksheet.getCell(`G${r}`).value = pagIni;
      worksheet.getCell(`H${r}`).value = pagFin;

      // Col I: FORMATO según instructivo (ej. .pdf)
      worksheet.getCell(`I${r}`).value = normalizarFormatoDocumento(doc.formato, doc.archivoAcceso);

      // Col J: TAMAÑO EN KILOBYTES (ej. 540 KB)
      worksheet.getCell(`J${r}`).value = normalizarTamanoKB(doc.tamanoKB, doc.fileSize);

      // Col K: ACCESO — enlace o vínculo (link) visible y clicable al documento electrónico
      const cellK = worksheet.getCell(`K${r}`);
      const nombreCompleto = (doc.archivoAcceso || '').trim();
      const tooltipLabel = limpiarNombreArchivo(nombreCompleto) || doc.descripcionResuelta || 'documento';

      let linkUrl = '';
      if (doc.urlAcceso && /^https?:\/\//i.test(doc.urlAcceso)) {
        linkUrl = doc.urlAcceso;
      } else if (doc.urlAcceso) {
        const cleanPath = doc.urlAcceso.startsWith('/') ? doc.urlAcceso : `/${doc.urlAcceso}`;
        linkUrl = cleanPath.startsWith('/control-disciplinario')
          ? `${baseUrl}${cleanPath}`
          : `${baseUrl}/control-disciplinario${cleanPath}`;
      } else if (nombreCompleto && /^https?:\/\//i.test(nombreCompleto)) {
        linkUrl = nombreCompleto;
      } else if (nombreCompleto) {
        linkUrl = `${baseUrl}/control-disciplinario/files/${encodeURIComponent(nombreCompleto)}`;
      }

      if (linkUrl) {
        cellK.value = {
          text: linkUrl,
          hyperlink: linkUrl,
          tooltip: `Abrir documento: ${tooltipLabel}`,
        };
        cellK.font = {
          name: 'Arial',
          size: 9,
          color: { argb: 'FF0563C1' },
          underline: true,
        };
        cellK.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      } else {
        cellK.value = tooltipLabel;
      }

      // Ajustar altura de fila si hay múltiples anexos o textos extensos
      const lineasAnexos = doc.anexosResueltos.split('\n').length;
      if (lineasAnexos > 1 || doc.descripcionResuelta.length > 60) {
        worksheet.getRow(r).height = Math.max(22, Math.max(lineasAnexos, Math.ceil(doc.descripcionResuelta.length / 55)) * 15);
      }
    });

    // Bloque de Responsables de manejar el expediente electrónico (FIRMA, NOMBRE, PERIODO)
    const responsablesTitleRow = RESPONSABLES_TITLE_ROW + Math.max(0, extraRows);
    const nombreRow = responsablesTitleRow + 2;
    const periodoRow = responsablesTitleRow + 3;

    worksheet.getCell(`B${nombreRow}`).value = expediente?.responsable || '';

    let periodoResponsable = (expediente?.periodoResponsable || '').trim();
    if (!periodoResponsable) {
      const fechaInicioExp = formatearFechaDDMMAAAA(
        expediente?.fechaRadicacion ||
        docsProcesados[0]?.fechaIncorporacion ||
        docsProcesados[0]?.fechaCreacion,
      );
      const estadoNorm = normalizarClaveTexto(expediente?.estado || '');
      const esCerrado = ['finalizado', 'archivado', 'cerrado'].includes(estadoNorm);
      if (fechaInicioExp) {
        const ultimaFechaDoc =
          docsProcesados.length > 0
            ? formatearFechaDDMMAAAA(
                docsProcesados[docsProcesados.length - 1]?.fechaIncorporacion ||
                  docsProcesados[docsProcesados.length - 1]?.fechaCreacion,
              )
            : '';
        periodoResponsable = esCerrado && ultimaFechaDoc
          ? `${fechaInicioExp} - ${ultimaFechaDoc}`
          : `${fechaInicioExp} - Actualidad`;
      } else {
        periodoResponsable = infoPeriodo.periodo;
      }
    }
    worksheet.getCell(`B${periodoRow}`).value = periodoResponsable;

    return workbook;
  }
}
