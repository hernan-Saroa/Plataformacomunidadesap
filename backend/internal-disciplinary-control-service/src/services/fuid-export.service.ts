import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import * as path from 'path';
import * as fs from 'fs';
import { resolveFrontendBaseUrl } from '../common/url-resolver.util';
import { resolverTrdPeriodo } from './indice-electronico-export.service';

// Clasificación archivística institucional (ESAP - Control Disciplinario)
export const FUID_ENTIDAD_PRODUCTORA = 'ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA (ESAP)';
export const FUID_PERIODO_INSTITUCIONAL = 'TRD V4';
export const FUID_UNIDAD_ADMINISTRATIVA = 'DESPACHO DE LA DIRECCIÓN NACIONAL';
export const FUID_OFICINA_PRODUCTORA = 'OFICINA DE CONTROL INTERNO DISCIPLINARIO';
export const FUID_CODIGO_OFICINA = '150';
export const FUID_OBJETO = 'Inventario Archivo de Gestión';
export const FUID_CODIGO_CCDU = '250';
export const FUID_CODIGO_SERIE_TVD = '250';
export const FUID_SERIE = 'PROCESOS JURÍDICOS';
export const FUID_SUBSERIE = 'PROCESOS DISCIPLINARIOS';
export const FUID_CODIGO_SUBSERIE = '05';
export const FUID_VERSION_OFICIAL = 'VERSIÓN: 03';
export const FUID_FECHA_VERSION_OFICIAL = 'FECHA: 14/09/2026';

// Estructura oficial de la plantilla EI-FO-003 v03 (hoja "Formato")
const FIRST_DATA_ROW = 13;
const TEMPLATE_CAPACITY_ROWS = 22; // Filas 13 a 34 reservadas en la plantilla oficial v03
const TEMPLATE_PIE_START_ROW = 36; // Fila 36: ELABORADO POR / ENTREGADO POR / RECIBIDO POR
const FUID_DATA_FONT_SIZE = 10;
const FUID_DATA_COLUMNS = [
  'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K',
  'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V',
];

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

export interface FuidItemDto {
  radicado: string;
  nombreUnidadDocumental?: string;
  nombreDisciplinado?: string;
  asunto?: string;
  descriptorIdentificacion?: string;
  fechaExtremaInicial?: string; // Formato esperado: AAAA/MM/DD (o "S.F." si carece de fecha)
  fechaExtremaFinal?: string;   // Formato esperado: AAAA/MM/DD (o "S.F." si carece de fecha)
  codigoIdentificacionExpediente?: string;
  codigoDependencia?: string;
  codigoCCDU?: string;
  codigoSerieTVD?: string;
  codigoSerie?: string;
  nombreSerie?: string;
  serie?: string;
  codigoSubserie?: string;
  nombreSubserie?: string;
  subserie?: string;
  tieneSubserie?: boolean;
  trdVersion?: string;
  fechaHechos?: string;
  ubicacion?: string;
  cantidadDocumentos?: number;
  tamanoDocumentos?: string;
  tamanoBytes?: number;
  estado?: string;
  notas?: string; // Estado del expediente y observaciones adicionales
  observacionesAdicionales?: string;
  cerrado?: boolean;
}

export interface FuidHeaderDto {
  entidadProductora?: string;
  unidadAdministrativa?: string;
  oficinaProductora?: string;
  codigoOficina?: string | number;
  periodo?: string;
  objeto?: string;
  numeroTransferencia?: string;
  fechaGeneracion?: string | Date;
  elaboradoPor?: string;
  cargoElaboradoPor?: string;
  entregadoPor?: string;
  cargoEntregadoPor?: string;
  fechaEntrega?: string;
}

function normalizarClave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Formatea una fecha al formato oficial EI-FO-003 v03: AAAA/MM/DD.
 * Conforme al instructivo oficial, si el documento o expediente carece de fecha
 * válida se registra "S.F." (sin fecha).
 */
export function formatearFechaFuidAAAAMMDD(fecha?: string | Date | null): string {
  if (!fecha) return 'S.F.';

  if (fecha instanceof Date) {
    if (isNaN(fecha.getTime())) return 'S.F.';
    const yyyy = fecha.getFullYear();
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const dd = String(fecha.getDate()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd}`;
  }

  const texto = String(fecha).trim();
  if (!texto || /^s\.?f\.?$/i.test(texto) || /^n\/a$/i.test(texto)) return 'S.F.';

  // AAAA/MM/DD o AAAA-MM-DD (con o sin hora ISO)
  const ymdMatch = texto.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s].*)?$/);
  if (ymdMatch) {
    const yyyy = ymdMatch[1];
    const mm = ymdMatch[2].padStart(2, '0');
    const dd = ymdMatch[3].padStart(2, '0');
    return `${yyyy}/${mm}/${dd}`;
  }

  // DD/MM/AAAA o DD-MM-AAAA
  const dmyMatch = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return `${yyyy}/${mm}/${dd}`;
  }

  // Compacto YYYYMMDD
  const compactMatch = texto.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactMatch) {
    return `${compactMatch[1]}/${compactMatch[2]}/${compactMatch[3]}`;
  }

  const parsed = new Date(texto);
  if (!isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd}`;
  }

  return 'S.F.';
}

/**
 * Normaliza el estado/etapa del expediente disciplinario a denominaciones consistentes
 * para la columna Notas / Observaciones del FUID.
 */
export function normalizarEstadoFuid(estado?: string | null): string {
  const norm = normalizarClave(String(estado || '').replace(/_/g, ' '));
  if (!norm) return 'En trámite';
  if (norm.includes('finaliz') || norm.includes('archiv') || norm.includes('cerrad') || norm.includes('fallo') || norm.includes('segunda instancia')) {
    return 'Finalizado';
  }
  if (norm.includes('juzgam')) return 'Juzgamiento';
  if (norm.includes('investig') || norm.includes('evaluac') || norm.includes('cargos') || norm === 'en proceso') {
    return 'Investigación';
  }
  if (norm.includes('indag')) return 'Indagación';
  if (norm.includes('valorac')) return 'Valoración';
  if (norm.includes('radic')) return 'Radicada';
  return String(estado || '').trim();
}

/**
 * Construye el Descriptor de identificación (Col G) del FUID EI-FO-003 v03:
 * siempre debe consignar el consecutivo o identificador único del proceso (ej. P-051-2026),
 * sin registros vacíos.
 */
export function construirDescriptorIdentificacion(item: FuidItemDto): string {
  const radicado = String(item.radicado || '').trim();
  const rawDesc = String(item.descriptorIdentificacion || '').trim();

  // Evitar valores vacíos o antiguos formatos tipo "NED: <nombre personal>" que violan reserva
  if (radicado) {
    if (!rawDesc || /^NED\s*:/i.test(rawDesc)) {
      return radicado;
    }
    return rawDesc;
  }

  if (rawDesc && !/^NED\s*:/i.test(rawDesc)) {
    return rawDesc;
  }
  return 'S/R';
}

/**
 * Construye el Nombre de la unidad documental (Col F) con información complementaria
 * que facilite identificar el expediente, respetando las disposiciones sobre reserva
 * disciplinaria (art. 115 Ley 1952/2019) y protección de datos personales (Ley 1581/2012).
 */
export function construirNombreUnidadDocumental(item: FuidItemDto): string {
  if (item.nombreUnidadDocumental && item.nombreUnidadDocumental.trim()) {
    return item.nombreUnidadDocumental.trim();
  }

  const radicado = String(item.radicado || '').trim();
  const asuntoRaw = String(item.asunto || '')
    .replace(/^\s*ASUNTO\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Respetar reserva y protección de datos: no incluir nombres propios del disciplinado
  const asuntoSeguro =
    asuntoRaw &&
    normalizarClave(asuntoRaw) !== 'proceso disciplinario' &&
    normalizarClave(asuntoRaw) !== normalizarClave(item.nombreDisciplinado || '')
      ? asuntoRaw
      : '';

  const base = radicado
    ? `Expediente Disciplinario ${radicado}`
    : 'Expediente Disciplinario';

  if (asuntoSeguro) {
    return `${base} – ${asuntoSeguro}`;
  }

  const estado = normalizarEstadoFuid(item.estado || item.notas);
  return `${base} – Proceso Disciplinario (${estado})`;
}

/**
 * Construye el código de clasificación documental (Col C - CÓDIGO) según TRD/TVD vigente.
 */
export function construirCodigoClasificacion(
  item: FuidItemDto,
  codigoOficinaPorDefecto: string = FUID_CODIGO_OFICINA,
): string {
  if (item.codigoIdentificacionExpediente && item.codigoIdentificacionExpediente.trim()) {
    return item.codigoIdentificacionExpediente.trim();
  }

  const trd = resolverTrdPeriodo(item.fechaHechos || item.fechaExtremaInicial, item.radicado, item.trdVersion);
  const codOficina = String(item.codigoDependencia || trd.codigoDependencia || codigoOficinaPorDefecto).trim();
  const codSerie = String(item.codigoSerie || item.codigoSerieTVD || item.codigoCCDU || trd.codigoSerie || FUID_CODIGO_CCDU).trim();
  const sinSubserie =
    item.tieneSubserie === false ||
    String(item.subserie || item.codigoSubserie || '').trim().toUpperCase() === 'N/A' ||
    String(item.subserie || item.codigoSubserie || '').trim().toUpperCase() === 'NO APLICA';

  if (sinSubserie) {
    return `${codOficina}.${codSerie}`;
  }

  const codSubserie = String(item.codigoSubserie || trd.codigoSubserie || FUID_CODIGO_SUBSERIE).trim();
  return `${codOficina}.${codSerie}.${codSubserie}`;
}

/**
 * Formatea el tamaño total del expediente electrónico en MB o GB conforme al instructivo EI-FO-003 v03
 * ("Consignar en números el tamaño total del expediente, indicando la unidad de medida (MB o GB)").
 */
export function formatearTamanoFuid(tamano?: string | number | null, totalBytes?: number | null): string {
  let bytes = 0;

  if (typeof totalBytes === 'number' && totalBytes > 0) {
    bytes = totalBytes;
  } else if (typeof tamano === 'number' && tamano > 0) {
    // Se asume KB si llega número simple
    bytes = tamano * 1024;
  } else if (typeof tamano === 'string' && tamano.trim()) {
    const raw = tamano.trim();
    // Si ya viene en formato limpio tipo "1.45 MB" o "0.50 GB", respetarlo
    const yaMbGb = raw.match(/^([0-9]+(?:[.,][0-9]+)?)\s*(MB|GB)$/i);
    if (yaMbGb) {
      const val = parseFloat(yaMbGb[1].replace(',', '.'));
      return `${val.toFixed(2)} ${yaMbGb[2].toUpperCase()}`;
    }
    // Si viene como "1485 KB (1.45 MB)", extraer el valor MB o convertir KB
    const mbParen = raw.match(/\(([0-9]+(?:[.,][0-9]+)?)\s*(MB|GB)\)/i);
    if (mbParen) {
      const val = parseFloat(mbParen[1].replace(',', '.'));
      return `${val.toFixed(2)} ${mbParen[2].toUpperCase()}`;
    }
    const match = raw.match(/^([0-9]+(?:[.,][0-9]+)?)\s*(GB|MB|KB|BYTES|B)?/i);
    if (match) {
      const val = parseFloat(match[1].replace(',', '.'));
      const unit = (match[2] || 'KB').toUpperCase();
      if (unit === 'GB') bytes = val * 1024 * 1024 * 1024;
      else if (unit === 'MB') bytes = val * 1024 * 1024;
      else if (unit === 'KB') bytes = val * 1024;
      else bytes = val;
    }
  }

  if (bytes <= 0) return '0.00 MB';

  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  if (mb < 0.01) {
    return '0.01 MB';
  }
  return `${mb.toFixed(2)} MB`;
}

/**
 * Construye el texto de Notas / Observaciones (Col V:Y) garantizando que siempre refleje
 * de forma consistente el estado del expediente y cualquier observación complementaria.
 */
export function construirNotasFuid(item: FuidItemDto): string {
  const estadoNorm = normalizarEstadoFuid(item.estado || item.notas);
  const partes: string[] = [`Estado: ${estadoNorm}`];

  const notasRaw = String(item.notas || '').trim();
  const extraRaw = String(item.observacionesAdicionales || '').trim();

  // Si notas trae información adicional distinta al nombre del estado, conservarla
  if (
    notasRaw &&
    normalizarClave(notasRaw) !== normalizarClave(estadoNorm) &&
    normalizarClave(notasRaw) !== normalizarClave(`Estado: ${estadoNorm}`) &&
    !normalizarClave(notasRaw).startsWith('estado:')
  ) {
    const notasLimpio = notasRaw.replace(/^(en proceso|indagacion|valoracion|finalizado|juzgamiento|investigacion|radicada)\s*[-|:]?\s*/i, '').trim();
    if (notasLimpio && normalizarClave(notasLimpio) !== normalizarClave(estadoNorm)) {
      partes.push(notasLimpio);
    }
  }

  if (extraRaw && !partes.some((p) => normalizarClave(p).includes(normalizarClave(extraRaw)))) {
    partes.push(extraRaw);
  }

  return partes.join(' | ');
}

@Injectable()
export class FuidExportService {
  async generar(
    items: FuidItemDto[],
    header?: FuidHeaderDto,
  ): Promise<ExcelJS.Workbook> {
    const templatePath = resolveTemplateAssetPath('EI-FO-003.xlsx');
    if (!fs.existsSync(templatePath)) {
      throw new Error(`No se encontró la plantilla oficial FUID (EI-FO-003.xlsx) en ${templatePath}`);
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);

    const worksheet = workbook.getWorksheet('Formato') || workbook.worksheets[0];
    if (!worksheet) {
      throw new Error('La plantilla oficial del FUID (EI-FO-003 v03) no tiene la hoja "Formato"');
    }

    // Fecha de generación del inventario (para Año/Mes/Día en cabecera y Fecha de elaboración en pie)
    const fechaRef = header?.fechaGeneracion ? new Date(header.fechaGeneracion) : new Date();
    const fechaValida = isNaN(fechaRef.getTime()) ? new Date() : fechaRef;
    const anio = String(fechaValida.getFullYear());
    const mes = String(fechaValida.getMonth() + 1).padStart(2, '0');
    const dia = String(fechaValida.getDate()).padStart(2, '0');
    const fechaAAAAMMDD = `${anio}/${mes}/${dia}`;

    // 1. Conservar encabezado institucional oficial EI-FO-003 v03 (filas 1-3)
    // V1 = CÓDIGO: EI-FO-003, V2 = VERSIÓN: 03, V3 = FECHA: 14/09/2026 (fecha de vigencia del formato)
    worksheet.getCell('V1').value = 'CÓDIGO: EI-FO-003';
    worksheet.getCell('V2').value = FUID_VERSION_OFICIAL;
    worksheet.getCell('V3').value = FUID_FECHA_VERSION_OFICIAL;

    // 2. Cabecera del inventario (filas 5 y 6)
    const codigoOficina = String(header?.codigoOficina ?? FUID_CODIGO_OFICINA).trim();
    worksheet.getCell('D5').value = header?.entidadProductora || FUID_ENTIDAD_PRODUCTORA;
    worksheet.getCell('K5').value = header?.unidadAdministrativa || FUID_UNIDAD_ADMINISTRATIVA;
    worksheet.getCell('D6').value = header?.objeto || FUID_OBJETO;
    worksheet.getCell('K6').value = header?.oficinaProductora || FUID_OFICINA_PRODUCTORA;
    worksheet.getCell('T6').value = codigoOficina;
    worksheet.getCell('V6').value = anio;
    worksheet.getCell('W6').value = mes;
    worksheet.getCell('X6').value = dia;
    // N.T. solo aplica para transferencias primarias y secundarias (Instructivo EI-FO-003 v03)
    worksheet.getCell('Y6').value = header?.numeroTransferencia?.trim() || null;

    for (const cellId of ['D5', 'K5', 'D6', 'K6', 'T6', 'V6', 'W6', 'X6', 'Y6']) {
      const c = worksheet.getCell(cellId);
      c.font = {
        name: 'Arial',
        size: 10,
        bold: cellId === 'D5' || cellId === 'T6',
        color: { argb: 'FF000000' },
      };
      c.alignment = {
        horizontal: ['T6', 'V6', 'W6', 'X6', 'Y6'].includes(cellId) ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
    }

    // 3. Limpiar validaciones de fechas heredadas de la plantilla en H13:I34 para permitir AAAA/MM/DD y "S.F."
    const dvModel = (worksheet as any)?.dataValidations?.model;
    if (dvModel) {
      for (const addr of Object.keys(dvModel)) {
        if (/^[HI]\d+$/.test(addr)) {
          delete dvModel[addr];
        }
      }
    }

    // 4. Si hay más expedientes que las 22 filas reservadas (13 a 34), duplicar la fila 34
    const totalExpedientes = items.length;
    const extraRows = Math.max(0, totalExpedientes - TEMPLATE_CAPACITY_ROWS);
    if (extraRows > 0) {
      worksheet.duplicateRow(FIRST_DATA_ROW + TEMPLATE_CAPACITY_ROWS - 1, extraRows, true);
      // Garantizar fusión V{r}:Y{r} en filas nuevas si ExcelJS no las fusionó automáticamente
      const existingMerges = new Set(worksheet.model.merges || []);
      for (let i = 0; i < extraRows; i++) {
        const newRow = FIRST_DATA_ROW + TEMPLATE_CAPACITY_ROWS + i;
        const mergeRange = `V${newRow}:Y${newRow}`;
        if (!existingMerges.has(mergeRange)) {
          try {
            worksheet.mergeCells(mergeRange);
          } catch {
            // Ya fusionada
          }
        }
      }
    }

    const pieStartRow = TEMPLATE_PIE_START_ROW + extraRows;
    const totalDataCapacity = TEMPLATE_CAPACITY_ROWS + extraRows;

    // Limpiar formatos numéricos heredados defectuosos (yyyy-mm-dd / yyyymmdd) en todas las filas de tabla
    for (let i = 0; i < totalDataCapacity; i++) {
      const r = FIRST_DATA_ROW + i;
      worksheet.getCell(`C${r}`).numFmt = '@';
      worksheet.getCell(`H${r}`).numFmt = '@';
      worksheet.getCell(`I${r}`).numFmt = '@';
      worksheet.getCell(`J${r}`).numFmt = '@';
      worksheet.getCell(`K${r}`).numFmt = '@';
      worksheet.getCell(`T${r}`).numFmt = '@';
    }

    // 5. Diligenciar filas de detalle
    const baseUrl =
      process.env.PUBLIC_APP_URL ||
      process.env.PUBLIC_API_URL ||
      (process.env.API_GATEWAY_URL && !process.env.API_GATEWAY_URL.includes('api-gateway:')
        ? process.env.API_GATEWAY_URL
        : resolveFrontendBaseUrl());

    items.forEach((item, index) => {
      const r = FIRST_DATA_ROW + index;
      const trd = resolverTrdPeriodo(item.fechaHechos || item.fechaExtremaInicial, item.radicado, item.trdVersion);

      // Col B: No. Orden
      worksheet.getCell(`B${r}`).value = index + 1;

      // Col C: Código (oficina productora + serie + subserie según TRD/TVD)
      worksheet.getCell(`C${r}`).value = construirCodigoClasificacion(item, codigoOficina);

      // Col D: Serie documental oficial
      const codSerie = String(item.codigoSerie || item.codigoSerieTVD || item.codigoCCDU || trd.codigoSerie || FUID_CODIGO_CCDU).trim();
      let serieTexto = String(item.serie || item.nombreSerie || trd.nombreSerie || FUID_SERIE).trim();
      if (codSerie && !new RegExp(`^${codSerie.replace('.', '\\.')}\\s*[-–]`, 'i').test(serieTexto)) {
        serieTexto = `${codSerie} – ${serieTexto}`;
      }
      worksheet.getCell(`D${r}`).value = serieTexto;

      // Col E: Subserie documental oficial (o N/A si no aplica)
      const sinSubserie =
        item.tieneSubserie === false ||
        String(item.subserie || item.nombreSubserie || item.codigoSubserie || '').trim().toUpperCase() === 'N/A' ||
        String(item.subserie || item.nombreSubserie || item.codigoSubserie || '').trim().toUpperCase() === 'NO APLICA';

      let subserieTexto = 'N/A';
      if (!sinSubserie) {
        const codSubserie = String(item.codigoSubserie || trd.codigoSubserie || FUID_CODIGO_SUBSERIE).trim();
        subserieTexto = String(item.subserie || item.nombreSubserie || trd.nombreSubserie || FUID_SUBSERIE).trim();
        if (codSubserie && !new RegExp(`^${codSubserie.replace('.', '\\.')}\\s*[-–]`, 'i').test(subserieTexto)) {
          subserieTexto = `${codSubserie} – ${subserieTexto}`;
        }
      }
      worksheet.getCell(`E${r}`).value = subserieTexto;

      // Col F: Nombre de la unidad documental (con información complementaria, respetando reserva y protección de datos)
      worksheet.getCell(`F${r}`).value = construirNombreUnidadDocumental(item);

      // Col G: Descriptor de identificación (consecutivo/identificador único del proceso, ej. P-051-2026 — nunca vacío)
      worksheet.getCell(`G${r}`).value = construirDescriptorIdentificacion(item);

      // Col H / I: Fechas extremas inicial y final (AAAA/MM/DD o "S.F." si carece de fecha; aplica también a expedientes abiertos)
      const fechaInicialFmt = formatearFechaFuidAAAAMMDD(item.fechaExtremaInicial);
      const fechaFinalFmt = item.fechaExtremaFinal
        ? formatearFechaFuidAAAAMMDD(item.fechaExtremaFinal)
        : fechaInicialFmt;
      worksheet.getCell(`H${r}`).value = fechaInicialFmt;
      worksheet.getCell(`I${r}`).value = fechaFinalFmt;

      // Col J / K: Soporte Físico (vacío) / Electrónico ("X")
      worksheet.getCell(`J${r}`).value = null;
      worksheet.getCell(`K${r}`).value = 'X';

      // Col L a Q: Unidad de conservación física (vacío para expedientes electrónicos)
      for (const colLetter of ['L', 'M', 'N', 'O', 'P', 'Q']) {
        worksheet.getCell(`${colLetter}${r}`).value = null;
      }

      // Col R: Electrónico - Ubicación (URL clicable al expediente)
      const expUrl =
        item.ubicacion ||
        `${baseUrl}/control-disciplinario/expedientes?radicado=${encodeURIComponent(item.radicado)}`;
      const cellR = worksheet.getCell(`R${r}`);
      cellR.value = {
        text: expUrl,
        hyperlink: expUrl,
        tooltip: `Abrir expediente ${item.radicado}`,
      };

      // Col S: Electrónico - Cantidad de documentos electrónicos
      worksheet.getCell(`S${r}`).value = item.cantidadDocumentos ?? 0;

      // Col T: Electrónico - Tamaño de los documentos electrónicos (en MB o GB según instructivo)
      worksheet.getCell(`T${r}`).value = formatearTamanoFuid(item.tamanoDocumentos, item.tamanoBytes);

      // Col U: Consecutivo de bodega — vacío (uso exclusivo del Grupo de Administración Documental)
      worksheet.getCell(`U${r}`).value = null;

      // Col V (V:Y fusionada): Notas / Observaciones (estado del expediente consistente + notas adicionales)
      worksheet.getCell(`V${r}`).value = construirNotasFuid(item);

      // Aplicar tipografía legible y alineación consistente en toda la fila de detalle
      for (const col of FUID_DATA_COLUMNS) {
        const cell = worksheet.getCell(`${col}${r}`);
        cell.font = {
          name: 'Arial',
          size: FUID_DATA_FONT_SIZE,
          bold: col === 'B',
          color: { argb: 'FF000000' },
          underline: false,
        };
        const isCentered = ['B', 'C', 'G', 'H', 'I', 'J', 'K', 'S', 'T', 'U'].includes(col);
        cell.alignment = {
          horizontal: isCentered ? 'center' : 'left',
          vertical: 'middle',
          wrapText: true,
        };
      }

      // Ajustar altura de fila si el nombre de la unidad o notas son extensos
      const nombreLen = String(worksheet.getCell(`F${r}`).value || '').length;
      const notasLen = String(worksheet.getCell(`V${r}`).value || '').length;
      if (nombreLen > 50 || notasLen > 55) {
        worksheet.getRow(r).height = Math.max(27, Math.ceil(Math.max(nombreLen / 40, notasLen / 50)) * 15);
      }
    });

    // 6. Limpiar celdas sobrantes en filas no utilizadas (incluyendo espacios residuales como E20)
    const lastFilledRow = FIRST_DATA_ROW + totalExpedientes - 1;
    for (let r = lastFilledRow + 1; r < FIRST_DATA_ROW + totalDataCapacity; r++) {
      // Conservar numeración consecutiva de la plantilla en B o limpiar columnas de datos C..Y
      ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V'].forEach((col) => {
        const c = worksheet.getCell(`${col}${r}`);
        if (c.value !== null) {
          c.value = null;
        }
      });
    }

    // 7. Bloque de firmas / pie de página (ELABORADO POR, ENTREGADO POR, RECIBIDO POR)
    // En EI-FO-003 v03:
    //   Fila pieStartRow     (36): B36="ELABORADO POR:", D36:E36=valor | J36="ENTREGADO POR:", L36:R36=valor | S36="RECIBIDO POR", V36:Y36=vacío (Archivo Central)
    //   Fila pieStartRow + 1 (37): B37:C37="CARGO:",     D37:E37=valor | J37="CARGO:",         K37:R37=valor | S37="CARGO:",       V37:Y37=vacío
    //   Fila pieStartRow + 3 (39): B39:C39="FIRMA:",     D39:E39=vacío | J39="FIRMA:",         K39:R39=vacío | S39="FIRMA:",       V39:Y39=vacío
    //   Fila pieStartRow + 4 (40): B40:C40="FECHA:",     D40:E40=AAAA/MM/DD | J40="FECHA:",    K40:R40=valor | S40="FECHA:",       V40:Y40=vacío
    const estiloPie = {
      name: 'Arial',
      size: 10,
      color: { argb: 'FF000000' },
    };

    const cellElaboradoVal = worksheet.getCell(`D${pieStartRow}`);
    cellElaboradoVal.value = header?.elaboradoPor?.trim() || '';
    cellElaboradoVal.font = estiloPie;
    cellElaboradoVal.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    const cellCargoElaboradoVal = worksheet.getCell(`D${pieStartRow + 1}`);
    cellCargoElaboradoVal.value = header?.cargoElaboradoPor?.trim() || '';
    cellCargoElaboradoVal.font = estiloPie;
    cellCargoElaboradoVal.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    const cellFechaElaboradoVal = worksheet.getCell(`D${pieStartRow + 4}`);
    cellFechaElaboradoVal.value = fechaAAAAMMDD;
    cellFechaElaboradoVal.font = estiloPie;
    cellFechaElaboradoVal.alignment = { horizontal: 'left', vertical: 'middle' };

    if (header?.entregadoPor?.trim()) {
      const cellEntregado = worksheet.getCell(`L${pieStartRow}`);
      cellEntregado.value = header.entregadoPor.trim();
      cellEntregado.font = estiloPie;
    }
    if (header?.cargoEntregadoPor?.trim()) {
      const cellCargoEntregado = worksheet.getCell(`K${pieStartRow + 1}`);
      cellCargoEntregado.value = header.cargoEntregadoPor.trim();
      cellCargoEntregado.font = estiloPie;
    }
    if (header?.fechaEntrega) {
      const cellFechaEntrega = worksheet.getCell(`K${pieStartRow + 4}`);
      cellFechaEntrega.value = formatearFechaFuidAAAAMMDD(header.fechaEntrega);
      cellFechaEntrega.font = estiloPie;
    }

    // 8. Eliminar definiciones de tablas de las hojas auxiliares ("Tabla1" en VALIDACIÓN DE DATOS)
    // ExcelJS tiene un bug conocido al re-serializar /xl/tables/table*.xml que provoca
    // advertencia de reparación en Excel; los datos, estilos y celdas se conservan intactos.
    for (const ws of workbook.worksheets) {
      const anyWs = ws as any;
      if (anyWs.tables) {
        for (const tableName of Object.keys(anyWs.tables)) {
          delete anyWs.tables[tableName];
        }
      }
    }

    return workbook;
  }
}
