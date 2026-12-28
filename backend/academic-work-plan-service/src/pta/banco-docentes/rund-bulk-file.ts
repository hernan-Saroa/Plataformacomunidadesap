import { BadRequestException } from '@nestjs/common';
import { extname } from 'path';
import { decodeRundCsv, normalizeRundUpload } from './rund-text-encoding';
import * as xlsx from 'xlsx';
import { sanitizeDeepStrings, sanitizeText } from '../utils/text-sanitizer';
import { esColumnaHorasPta, RUND_COLUMNAS_CARGA } from './rund-carga-original';

export function parseRundBulkFile(file: Express.Multer.File | undefined, body?: any) {
  let rows: any[] = [];
  let periodoCargaFromFile: string | null = null;

  if (file) {
    normalizeRundUpload(file);
    const extension = extname(file.originalname || '').toLowerCase();
    if (!['.xlsx', '.xls', '.csv'].includes(extension)) {
      throw new BadRequestException('El soporte de carga masiva debe ser un archivo XLSX, XLS o CSV.');
    }
    let workbook: xlsx.WorkBook;
    try {
      workbook = extension === '.csv'
        ? xlsx.read(decodeRundCsv(file.buffer), { type: 'string', raw: true })
        : xlsx.read(file.buffer, { type: 'buffer', cellDates: true });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('El archivo de carga masiva está corrupto o no tiene un formato Excel/CSV válido.');
    }

    if (workbook.SheetNames.length === 0) {
      throw new BadRequestException('El archivo de carga masiva no contiene hojas de datos.');
    }

    // Find the correct sheet containing the data (ignoring README, DICCIONARIO, etc.)
    const sheetName = workbook.SheetNames.find(name => name.toUpperCase() === 'CARGA_DOCENTES') || workbook.SheetNames.find(name =>
      name.toUpperCase().includes('CARGA') ||
      name.toUpperCase().includes('DOCENTES') ||
      name.toUpperCase().includes('DATOS')
    ) || workbook.SheetNames[0];

    const sheet = workbook.Sheets[sheetName];
    const firstCell = sheet['!ref'] ? xlsx.utils.decode_range(sheet['!ref']).s : { r: 0, c: 0 };
    const matrix = xlsx.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null, raw: false });
    const titleText = matrix.slice(0, 2).flat().filter(Boolean).join(' ');
    const templatePeriod = workbook.Props?.Subject?.match(/^RUND - Período (20\d{2}-[12])$/)?.[1];
    const titlePeriod = titleText.match(/\b20\d{2}\s*[-_]\s*[12]\b/)?.[0];
    periodoCargaFromFile = templatePeriod ?? titlePeriod?.replace(/\s+/g, '') ?? null;

    const normalizeHeader = (value: unknown) => sanitizeText(String(value || ''))
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase();
    const canonicalHeaders = new Map(RUND_COLUMNAS_CARGA.map(header => [normalizeHeader(header), header]));
    canonicalHeaders.set('DOCUMENTO', 'DOCUMENTO_IDENTIDAD');
    canonicalHeaders.set('DOCUMENTODEIDENTIDAD', 'DOCUMENTO_IDENTIDAD');
    canonicalHeaders.set('NOMBRE', 'NOMBRE_COMPLETO');
    canonicalHeaders.set('TIPOVINCULACION', 'VINCULACION');
    const headerRowIndex = matrix.findIndex((row) => {
      const keys = new Set((row || []).map(header => canonicalHeaders.get(normalizeHeader(header))));
      return keys.has('DOCUMENTO_IDENTIDAD') && keys.has('NOMBRE_COMPLETO') && keys.has('VINCULACION');
    });

    if (headerRowIndex >= 0) {
      const headers = (matrix[headerRowIndex] || []).map((value) => {
        const name = String(value || '').trim();
        const normalized = normalizeHeader(name);
        return { name, canonical: canonicalHeaders.get(normalized), horasPta: esColumnaHorasPta(normalized) };
      });
      rows = matrix.slice(headerRowIndex + 1)
        .flatMap((row, idx) => {
          if (!row?.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')) return [];
          const worksheetRow = firstCell.r + headerRowIndex + idx + 1;
          const record: Record<string, any> = {
            __sourceRowNumber: worksheetRow + 1,
            __sourceSheet: sheetName,
          };
          headers.forEach(({ name, canonical, horasPta }, colIdx) => {
            if (!name) return;
            let value = row[colIdx] ?? null;
            if (horasPta) {
              // El formato de Excel puede redondear decimales o insertar separadores de miles.
              const cell = sheet[xlsx.utils.encode_cell({ r: worksheetRow, c: firstCell.c + colIdx })];
              if (cell?.t === 'n') value = String(cell.v);
              if (cell?.t === 'e') value = cell.w || 'Error de Excel';
            }
            record[name] = value;
            if (canonical && !(canonical in record)) record[canonical] = value;
          });
          return [record];
        });
    } else {
      rows = xlsx.utils.sheet_to_json<Record<string, any>>(sheet, { defval: null }).map((row) => ({
        ...row, __sourceRowNumber: Number(row.__rowNum__) + 1, __sourceSheet: sheetName,
      }));
    }

    rows = sanitizeDeepStrings(rows) as any[];
  } else if (body?.rows) {
    rows = Array.isArray(body.rows) ? body.rows : [];
  } else {
    return { success: false as const, message: 'Se requiere un archivo Excel o un array de rows en el body.' };
  }

  // Identificadores reservados de los ejemplos de la plantilla descargable.
  const correosEjemplo = [
    'rund.plantilla.ejemplo.1@esap.edu.co', 'rund.plantilla.ejemplo.2@esap.edu.co',
    'docente.ejemplo@example.invalid', 'docente.ejemplo.2@example.invalid',
  ];
  const documentosEjemplo = ['990000001', '990000002', '0000000000 (ejemplo)', '0000000001 (ejemplo)'];
  rows = rows.filter((row) => {
    const email = String(row?.CORREO_INSTITUCIONAL ?? row?.correoInstitucional ?? '').trim().toLowerCase();
    const documento = String(row?.DOCUMENTO_IDENTIDAD ?? row?.documentNumber ?? '').trim();
    const observaciones = String(row?.OBSERVACIONES ?? row?.observaciones ?? '').trim();
    return !correosEjemplo.includes(email)
      && !(documentosEjemplo.includes(documento) && observaciones === 'Ejemplo de plantilla RUND');
  });

  if (rows.length === 0) {
    return { success: false as const, message: 'El archivo no contiene filas de datos.' };
  }

  // Validación estructural: verificar que sea un archivo de docentes
  const sampleKeys = Object.keys(rows[0]).join(' ').toUpperCase();
  const isDocentesFile = (sampleKeys.includes('DOCUMENT') || sampleKeys.includes('IDENTIFICACI'))
    && sampleKeys.includes('NOMBRE')
    && sampleKeys.includes('VINCULACI');

  if (!isDocentesFile) {
    return {
      success: false as const,
      message: 'Archivo equivocado o estructura inválida. No se detectaron las columnas mínimas obligatorias (Documento, Nombre, Vinculación). Asegúrese de utilizar la plantilla del Banco de Docentes.'
    };
  }
  return { success: true as const, rows, periodoCargaFromFile };
}
