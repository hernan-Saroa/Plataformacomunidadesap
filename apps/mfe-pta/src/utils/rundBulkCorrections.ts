import * as XLSX from 'xlsx';
import { decodeRundCsv } from './rundCsv';

type RowError = { hoja?: string; fila?: number; row?: number; columna?: string; datoErrado?: unknown };

export function correctionKey(error: RowError) {
  return `${error.hoja || 'Archivo'}::${error.fila || error.row}::${error.columna || '-'}`;
}

// Solo se proponen los dos textos conocidos. La persona que importa decide si usarlos.
export function genderSuggestions(errors: RowError[]) {
  const changes: Record<string, string> = {};
  const counts = { Masculino: 0, Femenino: 0 };
  for (const error of errors) {
    if (error?.columna !== 'GENERO' || !(error.fila || error.row)) continue;
    const match = /^ejemplo\s+(masculino|femenino)$/i.exec(String(error.datoErrado ?? '').trim());
    if (!match) continue;
    const value = match[1].toLowerCase() === 'masculino' ? 'Masculino' : 'Femenino';
    const key = correctionKey(error);
    if (key in changes) continue;
    changes[key] = value;
    counts[value]++;
  }
  return { changes, counts };
}

function correctionHeader(value: unknown) {
  const header = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '').toUpperCase();
  if (['DOCUMENTO', 'DOCUMENTODEIDENTIDAD'].includes(header)) return 'DOCUMENTOIDENTIDAD';
  if (header === 'NOMBRE') return 'NOMBRECOMPLETO';
  if (header === 'TIPOVINCULACION') return 'VINCULACION';
  if (header === 'TIPODEDICACION') return 'DEDICACION';
  if (!header.includes('SEMANA') && /^HORAS.*(?:PTA|PROGRAMABLE|ASIGNABLE)/.test(header)) return 'HORASPTA';
  return header;
}

export function correctedWorkbook(data: Uint8Array, name: string, corrections: Record<string, string>): ArrayBuffer {
  const newWb = /\.csv$/i.test(name)
    ? XLSX.read(decodeRundCsv(data), { type: 'string', raw: true })
    : XLSX.read(data, { type: 'array', cellNF: true, cellStyles: true });

  let applied = 0;
  for (const [key, newValue] of Object.entries(corrections)) {
    const [sheetName, rowStr, colName] = key.split('::');
    const rowNum = Number(rowStr);
    const ws = newWb.Sheets[sheetName] || (newWb.SheetNames.length === 1 ? newWb.Sheets[newWb.SheetNames[0]] : undefined);
    if (!ws || !Number.isInteger(rowNum) || rowNum < 2 || colName === '-') continue;
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    let colIdx = -1;
    const maxHeaderRow = Math.min(range.e.r, range.s.r + 10, rowNum - 2);
    for (let r = range.s.r; r <= maxHeaderRow && colIdx === -1; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cellAddr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[cellAddr];
        if (cell && correctionHeader(cell.v) === correctionHeader(colName)) { colIdx = c; break; }
      }
    }
    if (colIdx === -1) continue;
    const cellAddr = XLSX.utils.encode_cell({ r: rowNum - 1, c: colIdx });
    ws[cellAddr] = { t: 's', v: newValue };
    applied++;
  }
  if (!applied || applied !== Object.keys(corrections).length) {
    throw new Error('No se pudieron identificar todas las celdas. Revise las columnas del archivo.');
  }
  return XLSX.write(newWb, { type: 'array', bookType: 'xlsx' });
}
