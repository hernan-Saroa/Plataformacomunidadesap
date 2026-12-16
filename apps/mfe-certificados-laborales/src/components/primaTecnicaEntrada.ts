import type * as Excel from 'xlsx';

export type EntradaPrima = { mode: 'percentage' | 'amount'; text: string };
export const entradaInicial: EntradaPrima = { mode: 'percentage', text: '' };

export function leerPrima({ mode, text }: EntradaPrima) {
  const value = text.trim();
  if (mode === 'percentage') {
    const percentage = Number(value.replace(',', '.'));
    return /^\d+(?:[.,]\d{1,2})?$/.test(value) && percentage > 0 && percentage <= 100
      ? { percentage }
      : null;
  }

  // El punto en 200.000 separa miles. Excel entrega las celdas numéricas sin formato.
  const pesos = value.replace(/^\$\s*/, '');
  const normalized = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(pesos)
    ? pesos.replace(/\./g, '')
    : pesos;
  const amount = Number(normalized.replace(',', '.'));
  return /^\d+(?:[.,]0{1,2})?$/.test(normalized) && amount > 0 && amount < 1e10
    ? { amount }
    : null;
}

export const pesosCOP = (amount: number) =>
  '$' + amount.toLocaleString('es-CO', { maximumFractionDigits: 2 });

export const MAX_PESO_PRIMAS_MB = 20;

export const columnasPrima = {
  porcentaje: 'numero_porcentajePrima',
  pesos: 'valor_primaEnPesos',
} as const;

export function crearPlantillaPrima(XLSX: typeof Excel) {
  const book = XLSX.utils.book_new();
  const headers = ['nombre_completo', 'numero_documento', columnasPrima.porcentaje, columnasPrima.pesos];
  const columns = [{ wch: 34 }, { wch: 24 }, { wch: 30 }, { wch: 26 }];
  const sheet = XLSX.utils.aoa_to_sheet([headers]);
  sheet['!cols'] = columns;
  XLSX.utils.book_append_sheet(book, sheet, 'prima_tecnica');
  // Los ejemplos quedan fuera de la hoja que se importa.
  const help = XLSX.utils.aoa_to_sheet([
    ['En prima_tecnica usa una fila por persona y completa solo una de las dos columnas de prima.'],
    ['Escribe el nombre completo y el número de documento sin puntos ni guiones.'],
    [`En ${columnasPrima.porcentaje} escribe 50 para asignar el 50 %. Omite el signo %.`],
    [`En ${columnasPrima.pesos} escribe 200000 para asignar $200.000 fijos. Usa pesos enteros sin separadores.`],
    ['El sistema calcula el porcentaje con el salario del certificado. No incluyas el salario en el archivo.'],
    [`Cada archivo admite hasta ${MAX_PESO_PRIMAS_MB} MB y 1000 personas.`],
    [],
    headers,
    ['Persona de ejemplo', '1111111111', 50],
    ['Otra persona de ejemplo', '2222222222', '', 200000],
  ]);
  help['!cols'] = columns;
  XLSX.utils.book_append_sheet(book, help, 'Ejemplos');
  return book;
}

const normalizar = (value: unknown) => String(value ?? '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export type FilaPrima = {
  rowNumber: number;
  fullName: string;
  idNumber: string;
  percentage: string;
  amount: string;
  cellErrors?: string[];
};

function abrirExcel(XLSX: typeof Excel, buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (!bytes.length) throw new Error('El archivo está vacío. Guarda la plantilla con los datos y vuelve a seleccionarla.');
  // SheetJS también interpreta texto o CSV renombrado. Admitir únicamente libros Excel.
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (!zip && !ole) throw new Error('El contenido no corresponde a un libro de Excel. Guárdalo como .xlsx o .xls.');
  try {
    return XLSX.read(buffer, { type: 'array', cellDates: true, cellNF: true, sheetStubs: true });
  } catch {
    throw new Error('No se pudo abrir el libro. Comprueba que no esté dañado o protegido con contraseña y guárdalo de nuevo como .xlsx.');
  }
}

export function leerPlantillaPrima(XLSX: typeof Excel, buffer: ArrayBuffer) {
  const book = abrirExcel(XLSX, buffer);
  const sheets = book.SheetNames.filter(name => normalizar(name) === 'primatecnica');
  if (sheets.length > 1 || (!sheets.length && book.SheetNames.length > 1)) {
    throw new Error('Identifica una sola hoja de datos con el nombre prima_tecnica.');
  }
  const sheet = book.Sheets[sheets[0] ?? book.SheetNames[0]];
  if (!sheet?.['!ref']) throw new Error('La hoja está vacía. Usa la plantilla de carga de primas.');

  // Recorrer celdas con contenido, sin materializar filas vacías ni perder la posición original.
  const occupied = new Map<number, Map<number, Excel.CellObject>>();
  for (const address of Object.keys(sheet)) {
    if (!/^[A-Z]+\d+$/.test(address)) continue;
    const cell = sheet[address] as Excel.CellObject;
    if (!cell.f && cell.t !== 'e' && !String(cell.v ?? '').trim()) continue;
    const { r, c } = XLSX.utils.decode_cell(address);
    const line = occupied.get(r) ?? new Map<number, Excel.CellObject>();
    line.set(c, cell);
    occupied.set(r, line);
    if (occupied.size > 1001) throw new Error('El límite es de 1000 filas de datos. Divide el archivo en varios libros.');
  }
  const [header, ...data] = [...occupied.keys()].sort((a, b) => a - b);
  if (header == null) throw new Error('El libro no contiene encabezados ni datos.');
  const columns = occupied.get(header)!;
  const known = new Set<number>();
  function column(label: string, ...aliases: string[]) {
    const accepted = [label, ...aliases].map(normalizar);
    const matches = [...columns].filter(([, cell]) => !cell.f && accepted.includes(normalizar(cell.v)));
    if (matches.length > 1) throw new Error('Columna duplicada (' + label + '). Conserva una sola columna para ese dato.');
    const index = matches[0]?.[0];
    if (index != null) known.add(index);
    return index;
  }
  const name = column('nombre_completo', 'nombre');
  const id = column('numero_documento', 'cedula', 'identificacion', 'idnumber');
  const pct = column(columnasPrima.porcentaje, 'numero_primaTecnica', 'primatecnica', 'porcentaje');
  const cop = column(columnasPrima.pesos, 'valor_pesos', 'valorprimatecnica', 'valorcop');
  const missing: string[] = [];
  if (name == null) missing.push('nombre_completo');
  if (id == null) missing.push('numero_documento');
  if (pct == null && cop == null) missing.push(`${columnasPrima.porcentaje} o ${columnasPrima.pesos}`);
  if (missing.length) throw new Error('Faltan encabezados en la fila ' + (header + 1) + '. Incluye ' + missing.join(', ') + '.');
  if (!data.length) throw new Error('No se encontraron filas de datos. Completa la hoja prima_tecnica.');

  return data.map((r): FilaPrima => {
    const cells = occupied.get(r)!;
    const cellErrors: string[] = [];
    for (const c of cells.keys()) {
      if (!known.has(c)) cellErrors.push('La columna ' + XLSX.utils.encode_col(c) + ' tiene datos fuera de la plantilla. Revisa el encabezado o retírala.');
    }
    function read(c: number | undefined, field: string) {
      if (c == null) return '';
      const cell = cells.get(c);
      if (!cell) return '';
      const value = String(cell.v ?? '').trim();
      const label = field + ' (' + XLSX.utils.encode_cell({ r, c }) + ')';
      const problem = (reason: string) => {
        cellErrors.push(label + '. ' + reason);
        return '';
      };
      if (cell.f || cell.F) return problem('Copia el resultado y pégalo como valor, sin fórmula.');
      if (cell.t === 'e') return problem('Corrige el error de Excel ' + (cell.w || '') + '.');
      if (cell.t === 'd' || cell.t === 'b') return problem('No se admiten fechas ni valores lógicos.');
      if (cell.t === 'n' && (String(cell.z).includes('%') || cell.w?.includes('%'))) {
        return problem('Quita el formato de porcentaje y escribe el número. Para 50 % escribe 50.');
      }
      if (c === id && cell.t === 'n') {
        if (!Number.isSafeInteger(cell.v) || value.length > 15) {
          return problem('Escribe el documento como texto para evitar decimales o pérdida de dígitos.');
        }
        if (cell.w && /^0\d+$/.test(cell.w)) return cell.w;
      }
      if (c === cop && cell.t === 'n' && !Number.isInteger(cell.v)) {
        return problem('Usa pesos enteros. Por ejemplo, escribe 200000 sin separadores.');
      }
      return value;
    }
    return {
      rowNumber: r + 1, fullName: read(name, 'Nombre'), idNumber: read(id, 'Documento'),
      percentage: read(pct, 'Porcentaje'), amount: read(cop, 'Valor en pesos'), cellErrors,
    };
  });
}

export function validarFilasPrima(rows: FilaPrima[]) {
  const seen = new Map<string, number[]>();
  for (const row of rows) {
    const occurrences = seen.get(row.idNumber) ?? [];
    occurrences.push(row.rowNumber);
    seen.set(row.idNumber, occurrences);
  }
  return rows.map(row => {
    const errors = [...(row.cellErrors ?? [])];
    const invalidCell = (field: string) => row.cellErrors?.some(message => message.startsWith(field + ' ('));
    const { idNumber, percentage, amount } = row;
    const fullName = row.fullName.replace(/\s+/g, ' ').trim();
    if (!invalidCell('Nombre')) {
      if (!fullName) errors.push('El nombre completo es obligatorio.');
      else if (fullName.length > 255) errors.push('El nombre admite hasta 255 caracteres.');
      else if (!/\p{L}/u.test(fullName) || !/^[\p{L}\p{M} '.’-]+$/u.test(fullName)) {
        errors.push('Revisa el nombre completo. Debe contener letras y no admite números ni símbolos ajenos al nombre.');
      }
    }

    const occurrences = seen.get(idNumber)!;
    if (!invalidCell('Documento')) {
      if (!idNumber) errors.push('El número de documento es obligatorio.');
      else if (!/^\d{1,50}$/.test(idNumber) || /^0+$/.test(idNumber)) {
        errors.push('Escribe el documento con hasta 50 dígitos, sin puntos, guiones ni espacios. No puede ser cero.');
      } else if (occurrences.length > 1) {
        errors.push('Documento repetido en las filas ' + occurrences.slice(0, 5).join(', ') +
          (occurrences.length > 5 ? ' y otras' : '') + '. Deja una sola fila por persona.');
      }
    }

    const input = leerPrima({ mode: amount ? 'amount' : 'percentage', text: amount || percentage });
    if (percentage && amount) errors.push('Completa solo una columna de prima, porcentaje o valor en pesos.');
    else if (!percentage && !amount && !invalidCell('Porcentaje') && !invalidCell('Valor en pesos')) {
      errors.push('Falta la prima. Escribe un porcentaje o un valor en pesos.');
    }
    if (percentage && !leerPrima({ mode: 'percentage', text: percentage })) {
      errors.push('Escribe un porcentaje mayor que 0 y hasta 100, sin el signo % y con hasta dos decimales.');
    }
    if (amount && !leerPrima({ mode: 'amount', text: amount })) {
      errors.push('Escribe un monto positivo de hasta 10 cifras en pesos enteros.');
    }
    return { ...row, fullName, input, errors, isValid: errors.length === 0 && input != null };
  });
}
